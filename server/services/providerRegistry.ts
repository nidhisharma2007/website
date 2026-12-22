import type {
  AiProviderDefinition,
  AiProviderId,
  ConnectionErrorCode,
  ModelAvailabilityStatus,
} from '../../shared/types.js';

export const STATUS_LABELS: Record<ModelAvailabilityStatus, string> = {
  available: 'Available',
  unavailable: 'Unavailable',
  access_restricted: 'Access restricted',
  connection_failed: 'Connection failed',
  verification_required: 'Verification required',
};

export const ERROR_CODE_LABELS: Record<ConnectionErrorCode, string> = {
  ok: 'Connection successful',
  invalid_api_key: 'Invalid API key',
  insufficient_permissions: 'Insufficient permissions',
  model_unavailable: 'Model unavailable',
  provider_api_error: 'Provider API error',
  rate_limit: 'Rate limit reached',
  network_error: 'Network or service error',
  missing_api_key: 'API key required',
  key_mismatch: 'Key mismatch',
  invalid_base_url: 'Invalid API base URL',
};

function getServerEnvKey(providerId: AiProviderId): string | null {
  let raw: string | undefined;
  switch (providerId) {
    case 'gemini':
      raw = process.env.GEMINI_API_KEY;
      if (raw && raw.trim() && raw !== 'MY_GEMINI_API_KEY') return raw.trim();
      return null;
    case 'openai':
      raw = process.env.OPENAI_API_KEY;
      if (raw && raw.trim() && raw !== 'MY_OPENAI_API_KEY') return raw.trim();
      return null;
    case 'anthropic':
      raw = process.env.ANTHROPIC_API_KEY;
      if (raw && raw.trim() && raw !== 'MY_ANTHROPIC_API_KEY') return raw.trim();
      return null;
    default:
      return null;
  }
}

export function getServerProviderKey(providerId: AiProviderId): string | null {
  return getServerEnvKey(providerId);
}

export function listProviderDefinitions(): AiProviderDefinition[] {
  return [
    {
      id: 'gemini',
      name: 'Google Gemini',
      description:
        'Discovers live account models from the official Gemini API. Supports text, vision, PDF, structured JSON, and voice transcription.',
      allowCustomModel: true,
      requiresBaseUrl: false,
      defaultBaseUrl: '',
      keyHint: 'Starts with AIza... or AQ....',
      isConfiguredViaServerEnv: Boolean(getServerEnvKey('gemini')),
      discoverySupported: true,
      documentationNote: 'Uses the official Gemini Models API (v1beta) and Interactions API.',
    },
    {
      id: 'openai',
      name: 'OpenAI',
      description:
        'Discovers accessible models from OpenAI /v1/models and verifies chat completion access with your key.',
      allowCustomModel: true,
      requiresBaseUrl: false,
      defaultBaseUrl: 'https://api.openai.com/v1',
      keyHint: 'Starts with sk-...',
      isConfiguredViaServerEnv: Boolean(getServerEnvKey('openai')),
      discoverySupported: true,
      documentationNote: 'Uses OpenAI Models API and Chat Completions API.',
    },
    {
      id: 'anthropic',
      name: 'Anthropic Claude',
      description:
        'Discovers available Claude models from Anthropic /v1/models and verifies Messages API access with your key.',
      allowCustomModel: true,
      requiresBaseUrl: false,
      defaultBaseUrl: 'https://api.anthropic.com',
      keyHint: 'Starts with sk-ant-...',
      isConfiguredViaServerEnv: Boolean(getServerEnvKey('anthropic')),
      discoverySupported: true,
      documentationNote: 'Uses Anthropic Models API and Messages API.',
    },
    {
      id: 'compatible',
      name: 'Custom OpenAI-Compatible',
      description:
        'Connect OpenRouter, Groq, Together, or another HTTPS OpenAI-compatible API endpoint with dynamic /models discovery.',
      allowCustomModel: true,
      requiresBaseUrl: true,
      defaultBaseUrl: 'https://openrouter.ai/api/v1',
      keyHint: 'Provider API key',
      isConfiguredViaServerEnv: false,
      discoverySupported: true,
      documentationNote: 'Queries <baseUrl>/models and verifies <baseUrl>/chat/completions.',
    },
  ];
}

export function getProviderDefinition(providerId: string): AiProviderDefinition | undefined {
  return listProviderDefinitions().find((p) => p.id === providerId);
}

export function validateProviderBaseUrl(
  rawUrl: string
): { ok: true; normalized: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { ok: false, error: 'Please provide an HTTPS API base URL for this provider.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'The API base URL is not a valid URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'API base URL must use HTTPS for credential security.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Embedded credentials in the API base URL are not permitted.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isBlockedHost =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '::' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.startsWith('127.') ||
    host.startsWith('169.254.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('100.64.') ||
    host.startsWith('0.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80:') ||
    host.startsWith('::ffff:');

  if (isBlockedHost) {
    return { ok: false, error: 'Private, loopback, or link-local API URLs are not permitted.' };
  }

  return { ok: true, normalized: trimmed };
}

export function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (!trimmed) return '••••••••';
  if (trimmed.length <= 8) return '••••••••';
  return `••••••••${trimmed.slice(-4)}`;
}

export function sanitizeApiKeyInput(rawKey: string): string {
  return rawKey.trim().replace(/^["'`]+|["'`]+$/g, '').trim();
}

export function detectKeyProviderHint(providerId: AiProviderId, rawKey: string): string | null {
  const k = sanitizeApiKeyInput(rawKey);
  if (!k) return null;
  if (providerId === 'anthropic' && k.startsWith('AIza')) {
    return 'This looks like a Google Gemini key (starts with AIza), not an Anthropic key (starts with sk-ant-). Switch the provider to Google Gemini.';
  }
  if (providerId === 'anthropic' && k.startsWith('sk-') && !k.startsWith('sk-ant-')) {
    return 'This looks like an OpenAI or compatible key (starts with sk-), not an Anthropic key (starts with sk-ant-). Check the selected provider.';
  }
  if (providerId === 'openai' && k.startsWith('sk-ant-')) {
    return 'This looks like an Anthropic Claude key (starts with sk-ant-). Switch the provider to Anthropic Claude.';
  }
  if (providerId === 'openai' && k.startsWith('AIza')) {
    return 'This looks like a Google Gemini key (starts with AIza). Switch the provider to Google Gemini.';
  }
  if (providerId === 'gemini' && k.startsWith('sk-ant-')) {
    return 'This looks like an Anthropic Claude key (starts with sk-ant-). Switch the provider to Anthropic Claude.';
  }
  if (providerId === 'gemini' && k.startsWith('sk-') && !k.startsWith('sk-ant-')) {
    return 'This looks like an OpenAI or compatible key (starts with sk-). Switch the provider to OpenAI or Custom OpenAI-Compatible.';
  }
  return null;
}

export function redactSecrets(text: string, activeKey?: string | null): string {
  let out = text
    .replace(/AIza[0-9A-Za-z_-]{12,}/g, '[redacted]')
    .replace(/AQ\.[0-9A-Za-z._-]{16,}/g, '[redacted]')
    .replace(/sk-ant-[0-9A-Za-z_-]{12,}/g, '[redacted]')
    .replace(/sk-[0-9A-Za-z_-]{12,}/g, '[redacted]')
    .replace(/x-goog-api-key['"]?\s*[:=]\s*['"]?[^\s'",}]+/gi, 'x-goog-api-key: [redacted]')
    .replace(/x-api-key['"]?\s*[:=]\s*['"]?[^\s'",}]+/gi, 'x-api-key: [redacted]')
    .replace(/Bearer\s+[0-9A-Za-z._~+\/-]+=*/gi, 'Bearer [redacted]')
    .replace(/([?&]key=)[^&\s]+/gi, '$1[redacted]');
  if (activeKey && activeKey.trim().length >= 6) {
    out = out.split(activeKey.trim()).join('[redacted]');
  }
  return out;
}

export function extractErrorMessageFromJson(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const objStart = trimmed.indexOf('{');
  const arrStart = trimmed.indexOf('[');
  const jsonStart =
    arrStart !== -1 && (objStart === -1 || arrStart < objStart) ? arrStart : objStart;
  const jsonEnd = Math.max(trimmed.lastIndexOf('}'), trimmed.lastIndexOf(']'));
  if (jsonStart !== -1 && jsonEnd > jsonStart) {
    try {
      const parsed = JSON.parse(trimmed.slice(jsonStart, jsonEnd + 1)) as unknown;
      const found = extractPayloadText(parsed);
      if (found) return found;
    } catch {
      // ignore parse failure and return trimmed raw
    }
  }
  return trimmed;
}

function extractPayloadText(obj: unknown): string | null {
  if (!obj) return null;
  if (Array.isArray(obj)) {
    for (const item of obj) {
      const found = extractPayloadText(item);
      if (found) return found;
    }
    return null;
  }
  if (typeof obj === 'string') {
    return obj.trim() || null;
  }
  if (typeof obj === 'object') {
    const rec = obj as {
      error?: { message?: string; details?: Array<{ reason?: string }> } | string;
      message?: string;
      detail?: string;
    };
    if (typeof rec.error === 'object' && rec.error?.message) {
      const reason = rec.error.details?.find((d) => d?.reason)?.reason;
      const msg = rec.error.message.trim();
      return reason && !msg.includes(reason) ? `${msg} (${reason})` : msg;
    }
    if (typeof rec.error === 'string' && rec.error.trim()) return rec.error.trim();
    if (typeof rec.message === 'string' && rec.message.trim()) return rec.message.trim();
    if (typeof rec.detail === 'string' && rec.detail.trim()) return rec.detail.trim();
  }
  return null;
}

export function classifyProviderError(params: {
  err: unknown;
  status?: number;
  providerName: string;
  model?: string;
  apiKey?: string | null;
}): {
  errorCode: ConnectionErrorCode;
  availability: ModelAvailabilityStatus;
  message: string;
  httpStatus: number;
} {
  const errObj = params.err as {
    status?: number;
    statusCode?: number;
    name?: string;
    code?: string;
    body?: unknown;
    error?: unknown;
    message?: string;
  };
  const status = params.status ?? errObj?.status ?? errObj?.statusCode;

  let extracted = '';
  if (errObj?.body !== undefined && errObj.body !== null) {
    const bodyStr = typeof errObj.body === 'string' ? errObj.body : JSON.stringify(errObj.body);
    extracted = extractErrorMessageFromJson(bodyStr);
  }
  if ((!extracted || /httpMeta/i.test(extracted)) && errObj?.error !== undefined && errObj.error !== null) {
    const found = extractPayloadText(errObj.error);
    if (found) extracted = found;
  }
  if (!extracted || /httpMeta/i.test(extracted)) {
    const rawMsg =
      typeof params.err === 'string'
        ? params.err
        : errObj?.message
          ? String(errObj.message)
          : String(params.err ?? '');
    extracted = extractErrorMessageFromJson(rawMsg);
  }

  const sanitized = redactSecrets(extracted, params.apiKey).slice(0, 320);

  // Network / timeout detection
  const isNetwork =
    errObj?.name === 'AbortError' ||
    errObj?.name === 'TimeoutError' ||
    errObj?.code === 'ENOTFOUND' ||
    errObj?.code === 'ECONNREFUSED' ||
    errObj?.code === 'ECONNRESET' ||
    errObj?.code === 'ETIMEDOUT' ||
    /fetch failed|network error|ECONNREFUSED|ENOTFOUND|timed out|aborted|socket hang up/i.test(
      sanitized
    );

  if (isNetwork) {
    return {
      errorCode: 'network_error',
      availability: 'connection_failed',
      message: `Unable to reach ${params.providerName}. Check your network connection or try again shortly.`,
      httpStatus: 503,
    };
  }

  // Invalid API key vs insufficient permissions
  if (
    status === 401 ||
    /API_KEY_INVALID|API key not valid|invalid[_ ]api[_ ]key|invalid x-api-key|incorrect api key|authentication_error|unauthenticated/i.test(
      sanitized
    )
  ) {
    return {
      errorCode: 'invalid_api_key',
      availability: 'access_restricted',
      message: `${params.providerName} rejected the API key. Double-check that the key is valid, active, and copied completely (or switch to the default server key if available).`,
      httpStatus: 401,
    };
  }

  if (
    status === 403 ||
    /PERMISSION_DENIED|insufficient[_ ]permissions|not authorized|forbidden|does not have access|permission_error/i.test(
      sanitized
    )
  ) {
    const detail = sanitized && !/^HTTP\s*\d+$/i.test(sanitized) ? ` (${sanitized.slice(0, 180)})` : '';
    return {
      errorCode: 'insufficient_permissions',
      availability: 'access_restricted',
      message: params.model
        ? `Your API key does not have permission to use "${params.model}" on ${params.providerName}${detail}.`
        : `Your API key lacks sufficient permissions on ${params.providerName}${detail}.`,
      httpStatus: 403,
    };
  }

  // Rate limit or billing/quota
  if (
    status === 429 ||
    /RESOURCE_EXHAUSTED|rate[_ ]limit|too many requests|quota|insufficient[_ ]quota|credit balance is too low|billing/i.test(
      sanitized
    )
  ) {
    const isQuota = /insufficient[_ ]quota|credit balance|billing|quota/i.test(sanitized);
    return {
      errorCode: 'rate_limit',
      availability: 'connection_failed',
      message: isQuota
        ? `${params.providerName} quota or billing limit reached: ${sanitized.slice(0, 200)}`
        : `${params.providerName} rate limit reached. Please wait a moment and retry.`,
      httpStatus: 429,
    };
  }

  // Model unavailable / deprecated / unsupported operation
  if (
    status === 404 ||
    /NOT_FOUND|model_not_found|does not exist|not found|deprecated|retired|decommissioned|no longer supported|not supported for/i.test(
      sanitized
    )
  ) {
    return {
      errorCode: 'model_unavailable',
      availability: 'unavailable',
      message: params.model
        ? `Model "${params.model}" is unavailable or unsupported for this API operation on ${params.providerName}.`
        : `The requested ${params.providerName} endpoint or model was not found.`,
      httpStatus: 404,
    };
  }

  // Unsupported parameter/operation (400 mentioning model or unsupported)
  if (
    status === 400 &&
    params.model &&
    /unsupported|not supported|cannot be used|invalid model|model .* does not support/i.test(sanitized)
  ) {
    return {
      errorCode: 'model_unavailable',
      availability: 'unavailable',
      message: `Model "${params.model}" does not support the required BriefReady API operation (${sanitized.slice(0, 180)}).`,
      httpStatus: 400,
    };
  }

  return {
    errorCode: 'provider_api_error',
    availability: 'connection_failed',
    message:
      sanitized && !/httpMeta/i.test(sanitized)
        ? `${params.providerName}${status ? ` (HTTP ${status})` : ''}: ${sanitized.slice(0, 240)}`
        : `${params.providerName} returned an API error${status ? ` (HTTP ${status})` : ''}. Please verify the model and try again.`,
    httpStatus: status && status >= 400 && status < 600 ? status : 502,
  };
}
