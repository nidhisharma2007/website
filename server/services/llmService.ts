import { GoogleGenAI } from '@google/genai';
import { APP_CONFIG } from '../config.js';
import {
  detectKeyProviderHint,
  getProviderDefinition,
  getServerProviderKey,
  redactSecrets,
  sanitizeApiKeyInput,
  validateProviderBaseUrl,
} from './providerRegistry.js';
import { resolveActiveAiConfig, type ResolvedAiConfig } from './settingsService.js';

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type: string; data: string }
  | { type: 'document'; mime_type: string; data: string }
  | { type: 'audio'; mime_type: string; data: string };

export class LlmServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 500, code = 'AI_ERROR') {
    super(message);
    this.name = 'LlmServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function createGeminiClient(apiKey: string, apiVersion?: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractErrorPayloadText(obj: unknown): string | null {
  if (!obj) return null;
  if (Array.isArray(obj)) {
    for (const item of obj) {
      const found = extractErrorPayloadText(item);
      if (found) return found;
    }
    return null;
  }
  if (typeof obj === 'string') {
    const t = obj.trim();
    return t || null;
  }
  if (typeof obj === 'object') {
    const parsed = obj as {
      error?: { message?: string; type?: string; details?: Array<{ reason?: string }> } | string;
      message?: string;
      detail?: string;
    };
    if (typeof parsed.error === 'object' && parsed.error?.message) {
      const reason = parsed.error.details?.find((d) => d?.reason)?.reason;
      const msg = parsed.error.message.trim();
      return reason && !msg.includes(reason) ? `${msg} (${reason})` : msg;
    }
    if (typeof parsed.error === 'string' && parsed.error.trim()) {
      return parsed.error.trim();
    }
    if (typeof parsed.message === 'string' && parsed.message.trim()) {
      return parsed.message.trim();
    }
    if (typeof parsed.detail === 'string' && parsed.detail.trim()) {
      return parsed.detail.trim();
    }
  }
  return null;
}

function extractUpstreamErrorMessage(raw: string): string {
  const trimmed = raw.trim();
  const objStart = trimmed.indexOf('{');
  const arrStart = trimmed.indexOf('[');
  const jsonStart =
    arrStart !== -1 && (objStart === -1 || arrStart < objStart) ? arrStart : objStart;
  const jsonEnd = Math.max(trimmed.lastIndexOf('}'), trimmed.lastIndexOf(']'));
  if (jsonStart !== -1 && jsonEnd > jsonStart) {
    try {
      const parsed = JSON.parse(trimmed.slice(jsonStart, jsonEnd + 1)) as unknown;
      const found = extractErrorPayloadText(parsed);
      if (found) return found;
    } catch {
      // Fallback to raw trimmed message below
    }
  }
  return trimmed;
}

function normalizeError(
  err: unknown,
  providerName: string,
  model: string,
  activeKey?: string | null
): LlmServiceError {
  if (err instanceof LlmServiceError) {
    return new LlmServiceError(redactSecrets(err.message, activeKey), err.statusCode, err.code);
  }
  const errObj = err as { status?: number; statusCode?: number; body?: unknown; error?: unknown };
  const status = errObj?.status ?? errObj?.statusCode;
  const rawMessage = err instanceof Error ? err.message : String(err);

  // @google/genai SDK errors put the real upstream JSON payload in `err.body` / `err.error`
  // while `err.message` contains an empty `httpMeta` placeholder.
  let extracted = '';
  if (errObj?.body !== undefined && errObj.body !== null) {
    const bodyStr = typeof errObj.body === 'string' ? errObj.body : JSON.stringify(errObj.body);
    extracted = extractUpstreamErrorMessage(bodyStr);
  }
  if ((!extracted || /httpMeta/i.test(extracted)) && errObj?.error !== undefined && errObj.error !== null) {
    const found = extractErrorPayloadText(errObj.error);
    if (found) extracted = found;
  }
  if (!extracted || /httpMeta/i.test(extracted)) {
    extracted = extractUpstreamErrorMessage(rawMessage);
  }
  const sanitized = redactSecrets(extracted, activeKey);

  if (/credit balance is too low|insufficient[_ ]quota|billing|payment required/i.test(sanitized)) {
    return new LlmServiceError(
      `${providerName} billing/credit issue: ${sanitized.slice(0, 260)}`,
      402,
      'BILLING_ERROR'
    );
  }
  if (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|invalid[_ ]api[_ ]key|invalid x-api-key|incorrect api key|authentication_error/i.test(
      sanitized
    )
  ) {
    const detail = sanitized && !/^HTTP\s*\d+$/i.test(sanitized) && !/httpMeta/i.test(sanitized)
      ? ` (${sanitized.slice(0, 180)})`
      : '';
    return new LlmServiceError(
      `${providerName} rejected your API key${detail}. Please double-check the key and provider in Settings.`,
      401,
      'INVALID_API_KEY'
    );
  }
  if (
    status === 429 ||
    /RESOURCE_EXHAUSTED|rate limit|quota/i.test(sanitized)
  ) {
    return new LlmServiceError(
      `${providerName} rate limit or quota reached: ${sanitized.slice(0, 220)}`,
      429,
      'RATE_LIMITED'
    );
  }
  if (
    status === 404 ||
    /NOT_FOUND|model_not_found|does not exist|not found|not_found_error/i.test(sanitized)
  ) {
    return new LlmServiceError(
      `Model "${model}" was not found or is unavailable on ${providerName}. Choose a different model in Settings.`,
      404,
      'MODEL_NOT_FOUND'
    );
  }
  if (sanitized && !/httpMeta/i.test(sanitized)) {
    return new LlmServiceError(
      `${providerName}${status ? ` (HTTP ${status})` : ''}: ${sanitized.slice(0, 320)}`,
      status && status >= 400 && status < 600 ? status : 502,
      'UPSTREAM_ERROR'
    );
  }
  return new LlmServiceError(
    `${providerName} could not complete this request${status ? ` (HTTP ${status})` : ''}. Please verify your API key, model name, and billing status.`,
    502,
    'UPSTREAM_ERROR'
  );
}

async function withRetry<T>(
  fn: () => Promise<T>,
  providerName: string,
  model: string,
  activeKey: string | null,
  maxAttempts = 2
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      const retryable = status === 500 || status === 502 || status === 503 || status === 504;
      if (!retryable || attempt === maxAttempts) break;
      await new Promise((r) => setTimeout(r, 550 * attempt));
    }
  }
  throw normalizeError(lastError, providerName, model, activeKey);
}

function cleanJsonString(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace > 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

async function callOpenAiCompatible(options: {
  baseUrl: string;
  apiKey: string;
  model: string;
  providerName: string;
  systemInstruction: string;
  input: string | ContentBlock[];
  jsonMode: boolean;
  jsonSchema?: Record<string, unknown>;
  maxTokens?: number;
}): Promise<string> {
  const urlCheck = validateProviderBaseUrl(options.baseUrl);
  if (!urlCheck.ok) {
    throw new LlmServiceError(urlCheck.error, 400, 'INVALID_BASE_URL');
  }

  const contentParts: Array<
    { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
  > = [];

  if (typeof options.input === 'string') {
    contentParts.push({ type: 'text', text: options.input });
  } else {
    for (const block of options.input) {
      if (block.type === 'text') {
        contentParts.push({ type: 'text', text: block.text });
      } else if (block.type === 'image') {
        contentParts.push({
          type: 'image_url',
          image_url: { url: `data:${block.mime_type};base64,${block.data}` },
        });
      } else if (block.type === 'document') {
        contentParts.push({
          type: 'text',
          text: `[Attached ${block.mime_type} document provided as project context.]`,
        });
      }
    }
  }

  const sysText =
    options.jsonMode && options.jsonSchema
      ? `${options.systemInstruction}\n\nIMPORTANT: Return ONLY valid JSON matching this JSON schema (no markdown fences, no commentary):\n${JSON.stringify(options.jsonSchema)}`
      : options.jsonMode
        ? `${options.systemInstruction}\n\nIMPORTANT: Return ONLY valid JSON (no markdown fences, no extra prose).`
        : options.systemInstruction;

  const usesCompletionTokens = /^(o1|o3|o4|gpt-5)/i.test(options.model.trim());
  const body: Record<string, unknown> = {
    model: options.model,
    messages: [
      { role: 'system', content: sysText },
      {
        role: 'user',
        content: contentParts.length === 1 && contentParts[0].type === 'text'
          ? contentParts[0].text
          : contentParts,
      },
    ],
    ...(options.maxTokens
      ? usesCompletionTokens
        ? { max_completion_tokens: Math.max(options.maxTokens, 64) }
        : { max_tokens: options.maxTokens }
      : {}),
  };

  if (options.jsonMode && !options.baseUrl.includes('groq.com')) {
    body.response_format = { type: 'json_object' };
  }

  const res = await fetch(`${urlCheck.normalized}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${options.apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    const err = new Error(redactSecrets(errText || `HTTP ${res.status}`, options.apiKey)) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  return data.choices?.[0]?.message?.content?.trim() || '';
}

async function callAnthropic(options: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  input: string | ContentBlock[];
  jsonMode: boolean;
  jsonSchema?: Record<string, unknown>;
  maxTokens?: number;
}): Promise<string> {
  const userContent: Array<Record<string, unknown>> = [];
  if (typeof options.input === 'string') {
    userContent.push({ type: 'text', text: options.input });
  } else {
    for (const block of options.input) {
      if (block.type === 'text') {
        userContent.push({ type: 'text', text: block.text });
      } else if (block.type === 'image') {
        userContent.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: block.mime_type,
            data: block.data,
          },
        });
      } else if (block.type === 'document' && block.mime_type === 'application/pdf') {
        userContent.push({
          type: 'document',
          source: {
            type: 'base64',
            media_type: 'application/pdf',
            data: block.data,
          },
        });
      }
    }
  }

  const sysText =
    options.jsonMode && options.jsonSchema
      ? `${options.systemInstruction}\n\nIMPORTANT: Return ONLY valid JSON matching this JSON schema (no markdown fences, no commentary):\n${JSON.stringify(options.jsonSchema)}`
      : options.jsonMode
        ? `${options.systemInstruction}\n\nIMPORTANT: Return ONLY valid JSON (no markdown fences, no commentary).`
        : options.systemInstruction;

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': options.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: options.model,
      max_tokens: options.maxTokens ?? 4096,
      system: sysText,
      messages: [{ role: 'user', content: userContent }],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    const err = new Error(redactSecrets(errText || `HTTP ${res.status}`, options.apiKey)) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }

  const data = (await res.json()) as {
    content?: Array<{ type: string; text?: string }>;
  };
  return (data.content || [])
    .filter((part) => part.type === 'text' && part.text)
    .map((part) => part.text!)
    .join('\n')
    .trim();
}

async function requireActiveConfig(): Promise<ResolvedAiConfig & { apiKey: string }> {
  const cfg = await resolveActiveAiConfig();
  if (!cfg.apiKey) {
    throw new LlmServiceError(
      'No AI provider is configured yet. Open Settings → AI & API Configuration to add your API key and connect a provider.',
      503,
      'MISSING_API_KEY'
    );
  }
  return { ...cfg, apiKey: cfg.apiKey };
}

export async function generateStructuredJson<T>(options: {
  systemInstruction: string;
  input: string | ContentBlock[];
  jsonSchema?: Record<string, unknown>;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
}): Promise<T> {
  const cfg = await requireActiveConfig();

  const responseText = await withRetry(
    async () => {
      if (cfg.providerId === 'gemini') {
        const ai = createGeminiClient(cfg.apiKey);
        const interaction = await ai.interactions.create({
          model: cfg.model,
          system_instruction: options.systemInstruction,
          input: options.input,
          store: false,
          generation_config: options.thinkingLevel
            ? { thinking_level: options.thinkingLevel }
            : undefined,
          response_format: options.jsonSchema
            ? {
                type: 'text',
                mime_type: 'application/json',
                schema: options.jsonSchema,
              }
            : {
                type: 'text',
                mime_type: 'application/json',
              },
        });
        return interaction.output_text ?? '';
      }

      if (cfg.providerId === 'anthropic') {
        return callAnthropic({
          apiKey: cfg.apiKey,
          model: cfg.model,
          systemInstruction: options.systemInstruction,
          input: options.input,
          jsonMode: true,
          jsonSchema: options.jsonSchema,
        });
      }

      return callOpenAiCompatible({
        baseUrl: cfg.baseUrl || 'https://api.openai.com/v1',
        apiKey: cfg.apiKey,
        model: cfg.model,
        providerName: cfg.providerName,
        systemInstruction: options.systemInstruction,
        input: options.input,
        jsonMode: true,
        jsonSchema: options.jsonSchema,
      });
    },
    cfg.providerName,
    cfg.model,
    cfg.apiKey
  );

  if (!responseText || !responseText.trim()) {
    throw new LlmServiceError(
      `${cfg.providerName} returned an empty response. Please try again.`,
      502,
      'EMPTY_RESPONSE'
    );
  }

  try {
    return JSON.parse(cleanJsonString(responseText)) as T;
  } catch {
    throw new LlmServiceError(
      `The response from ${cfg.providerName} (${cfg.model}) did not match the expected structured format. Try retrying or choosing another model.`,
      502,
      'INVALID_JSON'
    );
  }
}

export async function generateText(options: {
  systemInstruction: string;
  input: string | ContentBlock[];
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
}): Promise<string> {
  const cfg = await requireActiveConfig();

  const output = await withRetry(
    async () => {
      if (cfg.providerId === 'gemini') {
        const ai = createGeminiClient(cfg.apiKey);
        const interaction = await ai.interactions.create({
          model: cfg.model,
          system_instruction: options.systemInstruction,
          input: options.input,
          store: false,
          generation_config: options.thinkingLevel
            ? { thinking_level: options.thinkingLevel }
            : undefined,
        });
        return interaction.output_text ?? '';
      }

      if (cfg.providerId === 'anthropic') {
        return callAnthropic({
          apiKey: cfg.apiKey,
          model: cfg.model,
          systemInstruction: options.systemInstruction,
          input: options.input,
          jsonMode: false,
        });
      }

      return callOpenAiCompatible({
        baseUrl: cfg.baseUrl || 'https://api.openai.com/v1',
        apiKey: cfg.apiKey,
        model: cfg.model,
        providerName: cfg.providerName,
        systemInstruction: options.systemInstruction,
        input: options.input,
        jsonMode: false,
      });
    },
    cfg.providerName,
    cfg.model,
    cfg.apiKey
  );

  return output.trim();
}

export async function transcribeAudioBase64(
  base64Audio: string,
  mimeType: string
): Promise<string> {
  const cfg = await resolveActiveAiConfig();
  const geminiKey =
    cfg.providerId === 'gemini' && cfg.apiKey ? cfg.apiKey : getServerProviderKey('gemini');

  if (!geminiKey) {
    throw new LlmServiceError(
      'Voice transcription requires a Google Gemini API key. Select Google Gemini in Settings → AI & API Configuration to enable live audio transcription.',
      503,
      'MISSING_AUDIO_PROVIDER'
    );
  }

  const audioAi = createGeminiClient(geminiKey, 'v1beta');
  const normalizedMime = mimeType.split(';')[0].trim() || 'audio/webm';
  const transcript = await withRetry(
    async () => {
      const interaction = await audioAi.interactions.create({
        model: APP_CONFIG.geminiTranscribeModel,
        input: [
          {
            type: 'audio',
            data: base64Audio,
            mime_type: normalizedMime,
          },
          {
            type: 'text',
            text: 'Transcribe this audio accurately. It may contain English, Hindi, or Hinglish (code-switched Hindi and English). Preserve technical terms and product names verbatim. Return only the clean transcript text without commentary.',
          },
        ],
        store: false,
      });
      return interaction.output_text ?? '';
    },
    'Google Gemini',
    APP_CONFIG.geminiTranscribeModel,
    geminiKey
  );

  if (!transcript.trim()) {
    throw new LlmServiceError(
      'No speech could be recognized in the recording. Please try speaking closer to the microphone.',
      422,
      'EMPTY_TRANSCRIPT'
    );
  }
  return transcript.trim();
}

export async function testAiConnection(input: {
  providerId: string;
  model: string;
  baseUrl?: string;
  apiKey?: string;
}): Promise<{
  ok: boolean;
  message: string;
  providerName: string;
  model: string;
  testedAt: string;
}> {
  const testedAt = new Date().toISOString();
  const def = getProviderDefinition(input.providerId);
  if (!def) {
    return {
      ok: false,
      message: 'Selected AI provider is not supported.',
      providerName: input.providerId,
      model: input.model,
      testedAt,
    };
  }

  const trimmedModel = input.model.trim();
  if (!trimmedModel) {
    return {
      ok: false,
      message: 'Please select or enter a model name before testing.',
      providerName: def.name,
      model: '',
      testedAt,
    };
  }

  const active = await resolveActiveAiConfig();
  const suppliedKey = typeof input.apiKey === 'string' ? sanitizeApiKeyInput(input.apiKey) : '';
  const apiKeyToUse =
    suppliedKey ||
    (active.providerId === def.id ? active.apiKey : null) ||
    getServerProviderKey(def.id);

  if (!apiKeyToUse) {
    return {
      ok: false,
      message: `No API key found for ${def.name}. Enter your API key and try testing again.`,
      providerName: def.name,
      model: trimmedModel,
      testedAt,
    };
  }

  const mismatchHint = detectKeyProviderHint(def.id, apiKeyToUse);
  if (mismatchHint) {
    return {
      ok: false,
      message: mismatchHint,
      providerName: def.name,
      model: trimmedModel,
      testedAt,
    };
  }

  const baseUrl = def.requiresBaseUrl ? (input.baseUrl || def.defaultBaseUrl).trim() : def.defaultBaseUrl;

  try {
    let reply = '';
    if (def.id === 'gemini') {
      const ai = createGeminiClient(apiKeyToUse);
      const interaction = await ai.interactions.create({
        model: trimmedModel,
        input: 'Reply with exactly the word OK.',
        store: false,
      });
      reply = interaction.output_text ?? '';
    } else if (def.id === 'anthropic') {
      reply = await callAnthropic({
        apiKey: apiKeyToUse,
        model: trimmedModel,
        systemInstruction: 'Respond concisely.',
        input: 'Reply with exactly the word OK.',
        jsonMode: false,
        maxTokens: 16,
      });
    } else {
      reply = await callOpenAiCompatible({
        baseUrl: baseUrl || 'https://api.openai.com/v1',
        apiKey: apiKeyToUse,
        model: trimmedModel,
        providerName: def.name,
        systemInstruction: 'Respond concisely.',
        input: 'Reply with exactly the word OK.',
        jsonMode: false,
        maxTokens: 16,
      });
    }

    if (!reply.trim()) {
      return {
        ok: false,
        message: `${def.name} responded, but returned empty output for model "${trimmedModel}".`,
        providerName: def.name,
        model: trimmedModel,
        testedAt,
      };
    }

    return {
      ok: true,
      message: `Connected to ${def.name} using "${trimmedModel}". Credentials and model availability verified.`,
      providerName: def.name,
      model: trimmedModel,
      testedAt,
    };
  } catch (err) {
    const normalized = normalizeError(err, def.name, trimmedModel, apiKeyToUse);
    return {
      ok: false,
      message: normalized.message,
      providerName: def.name,
      model: trimmedModel,
      testedAt,
    };
  }
}
