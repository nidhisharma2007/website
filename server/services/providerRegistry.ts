import type { AiProviderDefinition, AiProviderId } from '../../shared/types.js';
import { APP_CONFIG } from '../config.js';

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
      description: 'Supports text, vision, PDF/document analysis, structured JSON, and voice transcription.',
      models: [
        {
          id: 'gemini-2.5-flash',
          label: 'Gemini 2.5 Flash (Recommended)',
          supportsVision: true,
          supportsAudio: true,
        },
        {
          id: 'gemini-2.5-pro',
          label: 'Gemini 2.5 Pro',
          supportsVision: true,
          supportsAudio: true,
        },
        {
          id: APP_CONFIG.geminiModel,
          label: `${APP_CONFIG.geminiModel} (Server Default)`,
          supportsVision: true,
          supportsAudio: true,
        },
      ].filter((m, idx, arr) => arr.findIndex((x) => x.id === m.id) === idx),
      allowCustomModel: true,
      requiresBaseUrl: false,
      defaultBaseUrl: '',
      keyHint: 'Starts with AIza...',
      isConfiguredViaServerEnv: Boolean(getServerEnvKey('gemini')),
    },
    {
      id: 'openai',
      name: 'OpenAI',
      description: 'Supports GPT-4o / GPT-4.1 text, vision, and structured JSON analysis.',
      models: [
        { id: 'gpt-4o-mini', label: 'GPT-4o mini (Fast)', supportsVision: true, supportsAudio: false },
        { id: 'gpt-4o', label: 'GPT-4o', supportsVision: true, supportsAudio: false },
        { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini', supportsVision: true, supportsAudio: false },
      ],
      allowCustomModel: true,
      requiresBaseUrl: false,
      defaultBaseUrl: 'https://api.openai.com/v1',
      keyHint: 'Starts with sk-...',
      isConfiguredViaServerEnv: Boolean(getServerEnvKey('openai')),
    },
    {
      id: 'anthropic',
      name: 'Anthropic Claude',
      description: 'Supports Claude Sonnet & Haiku for text, vision, and requirement reasoning.',
      models: [
        {
          id: 'claude-sonnet-4-20250514',
          label: 'Claude Sonnet 4',
          supportsVision: true,
          supportsAudio: false,
        },
        {
          id: 'claude-sonnet-4-5-20250929',
          label: 'Claude Sonnet 4.5',
          supportsVision: true,
          supportsAudio: false,
        },
        {
          id: 'claude-haiku-4-5-20251001',
          label: 'Claude Haiku 4.5 (Fast)',
          supportsVision: true,
          supportsAudio: false,
        },
      ],
      allowCustomModel: true,
      requiresBaseUrl: false,
      defaultBaseUrl: 'https://api.anthropic.com',
      keyHint: 'Starts with sk-ant-...',
      isConfiguredViaServerEnv: Boolean(getServerEnvKey('anthropic')),
    },
    {
      id: 'compatible',
      name: 'Custom OpenAI-Compatible',
      description: 'Connect OpenRouter, Groq, Together, or another HTTPS OpenAI-compatible API endpoint.',
      models: [
        { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B (Groq)', supportsVision: false, supportsAudio: false },
        { id: 'openai/gpt-4o-mini', label: 'OpenAI GPT-4o mini (OpenRouter)', supportsVision: true, supportsAudio: false },
      ],
      allowCustomModel: true,
      requiresBaseUrl: true,
      defaultBaseUrl: 'https://openrouter.ai/api/v1',
      keyHint: 'Provider API key',
      isConfiguredViaServerEnv: false,
    },
  ];
}

export function getProviderDefinition(providerId: string): AiProviderDefinition | undefined {
  return listProviderDefinitions().find((p) => p.id === providerId);
}

export function validateProviderBaseUrl(rawUrl: string): { ok: true; normalized: string } | { ok: false; error: string } {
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

  const host = parsed.hostname.toLowerCase();
  const isBlockedHost =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.startsWith('169.254.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host);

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
    .replace(/sk-ant-[0-9A-Za-z_-]{12,}/g, '[redacted]')
    .replace(/sk-[0-9A-Za-z_-]{12,}/g, '[redacted]')
    .replace(/Bearer\s+[0-9A-Za-z._~+\/-]+=*/gi, 'Bearer [redacted]');
  if (activeKey && activeKey.trim().length >= 6) {
    out = out.split(activeKey.trim()).join('[redacted]');
  }
  return out;
}
