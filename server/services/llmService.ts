import { GoogleGenAI } from '@google/genai';
import { APP_CONFIG } from '../config.js';
import {
  classifyProviderError,
  getServerProviderKey,
  redactSecrets,
  validateProviderBaseUrl,
} from './providerRegistry.js';
import { runConnectionTest } from './modelManager.js';
import {
  resolveActiveAiConfig,
  resolveCredentialsForAction,
  type ResolvedAiConfig,
} from './settingsService.js';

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
  const classified = classifyProviderError({
    err,
    providerName,
    model,
    apiKey: activeKey,
  });
  return new LlmServiceError(classified.message, classified.httpStatus, classified.errorCode.toUpperCase());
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
      const retryable = status === 500 || status === 502 || status === 504;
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

function adaptInputForCapabilities(
  input: string | ContentBlock[],
  cfg: ResolvedAiConfig
): string | ContentBlock[] {
  if (typeof input === 'string') return input;
  const visionKnownFalse = cfg.selectedModelCapabilities?.vision === false;
  if (!visionKnownFalse) return input;
  return input.map((block) =>
    block.type === 'image'
      ? {
          type: 'text',
          text: `[An image attachment was provided, but the currently selected model "${cfg.model}" does not support vision input. Choose a vision-capable model in Settings to analyze images directly.]`,
        }
      : block
  );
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
  if (!cfg.model || !cfg.model.trim()) {
    throw new LlmServiceError(
      `No model is selected for ${cfg.providerName}. Open Settings → AI & API Configuration, click Refresh Models, and select a verified available model.`,
      400,
      'MISSING_MODEL'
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
  const adaptedInput = adaptInputForCapabilities(options.input, cfg);

  const responseText = await withRetry(
    async () => {
      if (cfg.providerId === 'gemini') {
        const ai = createGeminiClient(cfg.apiKey);
        const interaction = await ai.interactions.create({
          model: cfg.model,
          system_instruction: options.systemInstruction,
          input: adaptedInput,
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
          input: adaptedInput,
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
        input: adaptedInput,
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
  const adaptedInput = adaptInputForCapabilities(options.input, cfg);

  const output = await withRetry(
    async () => {
      if (cfg.providerId === 'gemini') {
        const ai = createGeminiClient(cfg.apiKey);
        const interaction = await ai.interactions.create({
          model: cfg.model,
          system_instruction: options.systemInstruction,
          input: adaptedInput,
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
          input: adaptedInput,
          jsonMode: false,
        });
      }

      return callOpenAiCompatible({
        baseUrl: cfg.baseUrl || 'https://api.openai.com/v1',
        apiKey: cfg.apiKey,
        model: cfg.model,
        providerName: cfg.providerName,
        systemInstruction: options.systemInstruction,
        input: adaptedInput,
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
}) {
  const creds = await resolveCredentialsForAction({
    providerId: input.providerId,
    apiKey: input.apiKey,
    baseUrl: input.baseUrl,
  });
  const existingModel = creds.existingModels.find((m) => m.id === input.model.trim());
  const result = await runConnectionTest({
    providerId: input.providerId,
    apiKey: creds.apiKey,
    baseUrl: creds.baseUrl,
    model: input.model,
    existingModel,
  });
  return { result, usingSavedCredentials: creds.usingSavedCredentials };
}
