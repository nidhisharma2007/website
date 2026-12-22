import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { AiProviderDefinition, AiProviderId, AiSettingsStatus } from '../../shared/types.js';
import { APP_CONFIG } from '../config.js';
import {
  clearStoredAiKey,
  getStoredAiSettings,
  saveStoredAiSettings,
  updateAiSettingsTestResult,
} from '../db.js';
import {
  getProviderDefinition,
  getServerProviderKey,
  listProviderDefinitions,
  maskApiKey,
  sanitizeApiKeyInput,
  validateProviderBaseUrl,
} from './providerRegistry.js';

const LOCAL_KEY_FILE = path.join(APP_CONFIG.dataDir, '.briefready.key');
let cachedFallbackKey: Buffer | null = null;

function getEncryptionKey(): Buffer {
  const envSecret = process.env.BRIEFREADY_ENCRYPTION_KEY;
  if (envSecret && envSecret.trim().length > 0 && envSecret !== 'MY_ENCRYPTION_SECRET') {
    return crypto.createHash('sha256').update(envSecret.trim()).digest();
  }
  if (cachedFallbackKey) return cachedFallbackKey;

  try {
    if (!fs.existsSync(APP_CONFIG.dataDir)) {
      fs.mkdirSync(APP_CONFIG.dataDir, { recursive: true });
    }
    if (fs.existsSync(LOCAL_KEY_FILE)) {
      const hex = fs.readFileSync(LOCAL_KEY_FILE, 'utf8').trim();
      if (/^[0-9a-f]{64}$/i.test(hex)) {
        cachedFallbackKey = Buffer.from(hex, 'hex');
        return cachedFallbackKey;
      }
    }
    const generated = crypto.randomBytes(32);
    fs.writeFileSync(LOCAL_KEY_FILE, generated.toString('hex'), { mode: 0o600 });
    cachedFallbackKey = generated;
    return generated;
  } catch {
    cachedFallbackKey = crypto.randomBytes(32);
    return cachedFallbackKey;
  }
}

function encryptSecret(plaintext: string): { ciphertext: string; iv: string; tag: string } {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
  };
}

function decryptSecret(ciphertext: string, ivBase64: string, tagBase64: string): string | null {
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getEncryptionKey(),
      Buffer.from(ivBase64, 'base64')
    );
    decipher.setAuthTag(Buffer.from(tagBase64, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(ciphertext, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export interface ResolvedAiConfig {
  providerId: AiProviderId;
  providerName: string;
  model: string;
  baseUrl: string;
  apiKey: string | null;
  source: 'user' | 'server_env' | 'none';
  maskedKey: string | null;
  hasSavedKey: boolean;
  needsReentry: boolean;
  lastTestStatus: 'untested' | 'ok' | 'error';
  lastTestMessage: string | null;
  lastTestedAt: string | null;
}

export async function resolveActiveAiConfig(): Promise<ResolvedAiConfig> {
  const stored = await getStoredAiSettings();
  const providers = listProviderDefinitions();

  if (stored) {
    const def = getProviderDefinition(stored.providerId) ?? providers[0];
    const providerId = def.id;
    const baseUrl = def.requiresBaseUrl ? stored.baseUrl || def.defaultBaseUrl : def.defaultBaseUrl;

    if (stored.encryptedApiKey && stored.keyIv && stored.keyTag) {
      const decrypted = decryptSecret(stored.encryptedApiKey, stored.keyIv, stored.keyTag);
      if (decrypted) {
        return {
          providerId,
          providerName: def.name,
          model: stored.model || def.models[0]?.id || '',
          baseUrl,
          apiKey: decrypted,
          source: 'user',
          maskedKey: stored.maskedKey || maskApiKey(decrypted),
          hasSavedKey: true,
          needsReentry: false,
          lastTestStatus: stored.lastTestStatus,
          lastTestMessage: stored.lastTestMessage,
          lastTestedAt: stored.lastTestedAt,
        };
      }
      // Encrypted key couldn't be decrypted (e.g., server restarted with ephemeral key)
      const serverKey = getServerProviderKey(providerId);
      return {
        providerId,
        providerName: def.name,
        model: stored.model || def.models[0]?.id || '',
        baseUrl,
        apiKey: serverKey,
        source: serverKey ? 'server_env' : 'none',
        maskedKey: null,
        hasSavedKey: false,
        needsReentry: true,
        lastTestStatus: serverKey ? stored.lastTestStatus : 'untested',
        lastTestMessage: 'Please re-enter your API key to reconnect after server restart.',
        lastTestedAt: stored.lastTestedAt,
      };
    }

    const serverKey = getServerProviderKey(providerId);
    return {
      providerId,
      providerName: def.name,
      model: stored.model || def.models[0]?.id || '',
      baseUrl,
      apiKey: serverKey,
      source: serverKey ? 'server_env' : 'none',
      maskedKey: serverKey ? 'Server environment key' : null,
      hasSavedKey: false,
      needsReentry: false,
      lastTestStatus: stored.lastTestStatus,
      lastTestMessage: stored.lastTestMessage,
      lastTestedAt: stored.lastTestedAt,
    };
  }

  // Default fallback to whichever provider has a server environment key configured
  const firstEnvProvider = providers.find((p) => p.isConfiguredViaServerEnv) ?? providers[0];
  const envKey = getServerProviderKey(firstEnvProvider.id);
  return {
    providerId: firstEnvProvider.id,
    providerName: firstEnvProvider.name,
    model: firstEnvProvider.models[0]?.id || '',
    baseUrl: firstEnvProvider.defaultBaseUrl,
    apiKey: envKey,
    source: envKey ? 'server_env' : 'none',
    maskedKey: envKey ? 'Server environment key' : null,
    hasSavedKey: false,
    needsReentry: false,
    lastTestStatus: 'untested',
    lastTestMessage: null,
    lastTestedAt: null,
  };
}

export async function getAiSettingsPayload(): Promise<{
  providers: AiProviderDefinition[];
  status: AiSettingsStatus;
}> {
  const providers = listProviderDefinitions();
  const resolved = await resolveActiveAiConfig();
  return {
    providers,
    status: {
      configured: Boolean(resolved.apiKey),
      source: resolved.source,
      providerId: resolved.providerId,
      providerName: resolved.providerName,
      model: resolved.model,
      baseUrl: resolved.baseUrl,
      maskedKey: resolved.maskedKey,
      hasSavedKey: resolved.hasSavedKey,
      lastTestStatus: resolved.lastTestStatus,
      lastTestMessage: resolved.lastTestMessage,
      lastTestedAt: resolved.lastTestedAt,
      needsReentry: resolved.needsReentry,
    },
  };
}

export async function saveAiSettingsConfiguration(input: {
  providerId: string;
  model: string;
  baseUrl?: string;
  apiKey?: string;
  testResult?: { status: 'ok' | 'error'; message: string; testedAt: string };
}): Promise<{ providers: AiProviderDefinition[]; status: AiSettingsStatus }> {
  const def = getProviderDefinition(input.providerId);
  if (!def) {
    throw new Error('Selected AI provider is not supported.');
  }

  const trimmedModel = input.model.trim();
  if (!trimmedModel || trimmedModel.length > 120) {
    throw new Error('Please select or enter a valid model name.');
  }

  let baseUrl = def.defaultBaseUrl;
  if (def.requiresBaseUrl) {
    const check = validateProviderBaseUrl(input.baseUrl || '');
    if (!check.ok) throw new Error(check.error);
    baseUrl = check.normalized;
  }

  const existing = await getStoredAiSettings();
  let encryptedApiKey = existing?.encryptedApiKey ?? null;
  let keyIv = existing?.keyIv ?? null;
  let keyTag = existing?.keyTag ?? null;
  let maskedKey = existing?.maskedKey ?? null;

  const trimmedKey = typeof input.apiKey === 'string' ? sanitizeApiKeyInput(input.apiKey) : '';
  if (trimmedKey) {
    if (trimmedKey.length < 10) {
      throw new Error('The API key looks too short. Please paste the full credential from your provider.');
    }
    const enc = encryptSecret(trimmedKey);
    encryptedApiKey = enc.ciphertext;
    keyIv = enc.iv;
    keyTag = enc.tag;
    maskedKey = maskApiKey(trimmedKey);
  } else if (existing && existing.providerId !== def.id) {
    // Switching provider without entering a new key must NOT carry over the old provider's key
    encryptedApiKey = null;
    keyIv = null;
    keyTag = null;
    maskedKey = null;
  }

  const switchingProvider = Boolean(existing && existing.providerId !== def.id);
  await saveStoredAiSettings({
    providerId: def.id,
    model: trimmedModel,
    baseUrl,
    encryptedApiKey,
    keyIv,
    keyTag,
    maskedKey,
    lastTestStatus:
      input.testResult?.status ?? (trimmedKey || switchingProvider ? 'untested' : existing?.lastTestStatus ?? 'untested'),
    lastTestMessage:
      input.testResult?.message ?? (trimmedKey || switchingProvider ? null : existing?.lastTestMessage ?? null),
    lastTestedAt:
      input.testResult?.testedAt ?? (trimmedKey || switchingProvider ? null : existing?.lastTestedAt ?? null),
  });

  return getAiSettingsPayload();
}

export async function removeSavedAiKey(): Promise<{
  providers: AiProviderDefinition[];
  status: AiSettingsStatus;
}> {
  await clearStoredAiKey();
  return getAiSettingsPayload();
}

export async function recordAiTestResult(
  status: 'ok' | 'error',
  message: string,
  testedAt: string
): Promise<void> {
  const existing = await getStoredAiSettings();
  if (!existing) return;
  await updateAiSettingsTestResult(status, message, testedAt);
}
