import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AiProviderDefinition,
  AiProviderId,
  AiSettingsStatus,
  ConnectionErrorCode,
  ConnectionTestResult,
  DiscoveredModel,
  ModelAvailabilityStatus,
  ModelCapabilityInfo,
  ModelDiscoveryResult,
  ModelVerifyResult,
} from '../../shared/types.js';
import { APP_CONFIG } from '../config.js';
import {
  clearStoredAiKey,
  getStoredAiSettings,
  saveStoredAiSettings,
  updateAiSettingsTestResult,
  updateAiVerificationJson,
} from '../db.js';
import { buildModalityRoutingStatus } from './modelManager.js';
import {
  getProviderDefinition,
  getServerProviderKey,
  listProviderDefinitions,
  maskApiKey,
  sanitizeApiKeyInput,
  STATUS_LABELS,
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

export interface StoredVerificationSnapshot {
  providerId: AiProviderId;
  lastDiscoveryAt: string | null;
  lastDiscoveryStatus: 'never' | 'ok' | 'error';
  lastDiscoveryMessage: string | null;
  lastDiscoveryErrorCode: ConnectionErrorCode | null;
  lastTestErrorCode: ConnectionErrorCode | null;
  selectedModelStatus: ModelAvailabilityStatus;
  selectedModelReason: string | null;
  selectedModelWarning: string | null;
  discoveredModels: DiscoveredModel[];
}

function createEmptySnapshot(providerId: AiProviderId): StoredVerificationSnapshot {
  return {
    providerId,
    lastDiscoveryAt: null,
    lastDiscoveryStatus: 'never',
    lastDiscoveryMessage: null,
    lastDiscoveryErrorCode: null,
    lastTestErrorCode: null,
    selectedModelStatus: 'verification_required',
    selectedModelReason: null,
    selectedModelWarning: null,
    discoveredModels: [],
  };
}

export function parseVerificationSnapshot(
  rawJson: string | null,
  expectedProviderId: AiProviderId
): StoredVerificationSnapshot {
  if (!rawJson) return createEmptySnapshot(expectedProviderId);
  try {
    const parsed = JSON.parse(rawJson) as Partial<StoredVerificationSnapshot>;
    if (parsed.providerId && parsed.providerId !== expectedProviderId) {
      return createEmptySnapshot(expectedProviderId);
    }
    const discoveredModels = Array.isArray(parsed.discoveredModels)
      ? parsed.discoveredModels
      : [];
    const allowedStatuses = new Set<ModelAvailabilityStatus>([
      'available',
      'unavailable',
      'access_restricted',
      'connection_failed',
      'verification_required',
    ]);
    const selectedModelStatus: ModelAvailabilityStatus =
      parsed.selectedModelStatus && allowedStatuses.has(parsed.selectedModelStatus)
        ? parsed.selectedModelStatus
        : 'verification_required';

    return {
      providerId: expectedProviderId,
      lastDiscoveryAt: parsed.lastDiscoveryAt ?? null,
      lastDiscoveryStatus:
        parsed.lastDiscoveryStatus === 'ok' || parsed.lastDiscoveryStatus === 'error'
          ? parsed.lastDiscoveryStatus
          : 'never',
      lastDiscoveryMessage: parsed.lastDiscoveryMessage ?? null,
      lastDiscoveryErrorCode: parsed.lastDiscoveryErrorCode ?? null,
      lastTestErrorCode: parsed.lastTestErrorCode ?? null,
      selectedModelStatus,
      selectedModelReason: parsed.selectedModelReason ?? null,
      selectedModelWarning: parsed.selectedModelWarning ?? null,
      discoveredModels,
    };
  } catch {
    return createEmptySnapshot(expectedProviderId);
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
  snapshot: StoredVerificationSnapshot;
  selectedModelCapabilities: ModelCapabilityInfo | null;
}

function getDefaultServerModel(providerId: AiProviderId): string {
  // Only used as an initial unverified default when a server env key is already present;
  // it is always marked "verification_required" until verified by the backend.
  if (providerId === 'gemini' && getServerProviderKey('gemini')) {
    return APP_CONFIG.geminiModel;
  }
  return '';
}

export async function resolveActiveAiConfig(): Promise<ResolvedAiConfig> {
  const stored = await getStoredAiSettings();
  const providers = listProviderDefinitions();

  if (stored) {
    const def = getProviderDefinition(stored.providerId) ?? providers[0];
    const providerId = def.id;
    const baseUrl = def.requiresBaseUrl ? stored.baseUrl || def.defaultBaseUrl : def.defaultBaseUrl;
    const snapshot = parseVerificationSnapshot(stored.verificationJson, providerId);
    const model = stored.model || '';
    const matchedModel = model ? snapshot.discoveredModels.find((m) => m.id === model) : undefined;

    if (stored.encryptedApiKey && stored.keyIv && stored.keyTag) {
      const decrypted = decryptSecret(stored.encryptedApiKey, stored.keyIv, stored.keyTag);
      if (decrypted) {
        return {
          providerId,
          providerName: def.name,
          model,
          baseUrl,
          apiKey: decrypted,
          source: 'user',
          maskedKey: stored.maskedKey || maskApiKey(decrypted),
          hasSavedKey: true,
          needsReentry: false,
          lastTestStatus: stored.lastTestStatus,
          lastTestMessage: stored.lastTestMessage,
          lastTestedAt: stored.lastTestedAt,
          snapshot,
          selectedModelCapabilities: matchedModel?.capabilities ?? null,
        };
      }
      const serverKey = getServerProviderKey(providerId);
      return {
        providerId,
        providerName: def.name,
        model,
        baseUrl,
        apiKey: serverKey,
        source: serverKey ? 'server_env' : 'none',
        maskedKey: null,
        hasSavedKey: false,
        needsReentry: true,
        lastTestStatus: serverKey ? stored.lastTestStatus : 'untested',
        lastTestMessage: 'Please re-enter your API key to reconnect after server restart.',
        lastTestedAt: stored.lastTestedAt,
        snapshot: createEmptySnapshot(providerId),
        selectedModelCapabilities: null,
      };
    }

    const serverKey = getServerProviderKey(providerId);
    return {
      providerId,
      providerName: def.name,
      model: model || (serverKey ? getDefaultServerModel(providerId) : ''),
      baseUrl,
      apiKey: serverKey,
      source: serverKey ? 'server_env' : 'none',
      maskedKey: serverKey ? 'Server environment key' : null,
      hasSavedKey: false,
      needsReentry: false,
      lastTestStatus: stored.lastTestStatus,
      lastTestMessage: stored.lastTestMessage,
      lastTestedAt: stored.lastTestedAt,
      snapshot,
      selectedModelCapabilities: matchedModel?.capabilities ?? null,
    };
  }

  const firstEnvProvider = providers.find((p) => p.isConfiguredViaServerEnv) ?? providers[0];
  const envKey = getServerProviderKey(firstEnvProvider.id);
  return {
    providerId: firstEnvProvider.id,
    providerName: firstEnvProvider.name,
    model: envKey ? getDefaultServerModel(firstEnvProvider.id) : '',
    baseUrl: firstEnvProvider.defaultBaseUrl,
    apiKey: envKey,
    source: envKey ? 'server_env' : 'none',
    maskedKey: envKey ? 'Server environment key' : null,
    hasSavedKey: false,
    needsReentry: false,
    lastTestStatus: 'untested',
    lastTestMessage: null,
    lastTestedAt: null,
    snapshot: createEmptySnapshot(firstEnvProvider.id),
    selectedModelCapabilities: null,
  };
}

export async function resolveCredentialsForAction(params: {
  providerId: string;
  apiKey?: string;
  baseUrl?: string;
}): Promise<{
  apiKey: string | null;
  baseUrl: string;
  usingSavedCredentials: boolean;
  existingModels: DiscoveredModel[];
}> {
  const def = getProviderDefinition(params.providerId);
  const active = await resolveActiveAiConfig();
  const suppliedKey = typeof params.apiKey === 'string' ? sanitizeApiKeyInput(params.apiKey) : '';
  const baseUrl = def?.requiresBaseUrl
    ? (params.baseUrl || (active.providerId === def.id ? active.baseUrl : def.defaultBaseUrl)).trim()
    : def?.defaultBaseUrl || '';

  if (suppliedKey) {
    return {
      apiKey: suppliedKey,
      baseUrl,
      usingSavedCredentials: false,
      existingModels: [],
    };
  }

  if (active.providerId === params.providerId && active.apiKey) {
    return {
      apiKey: active.apiKey,
      baseUrl,
      usingSavedCredentials: true,
      existingModels: active.snapshot.discoveredModels,
    };
  }

  const envKey = def ? getServerProviderKey(def.id) : null;
  return {
    apiKey: envKey,
    baseUrl,
    usingSavedCredentials: Boolean(envKey && active.providerId === params.providerId),
    existingModels: active.providerId === params.providerId ? active.snapshot.discoveredModels : [],
  };
}

export async function getAiSettingsPayload(): Promise<{
  providers: AiProviderDefinition[];
  status: AiSettingsStatus;
}> {
  const providers = listProviderDefinitions();
  const resolved = await resolveActiveAiConfig();
  const matched = resolved.model
    ? resolved.snapshot.discoveredModels.find((m) => m.id === resolved.model)
    : undefined;

  const selectedModelStatus: ModelAvailabilityStatus = !resolved.apiKey
    ? 'verification_required'
    : matched
      ? matched.availability
      : resolved.snapshot.selectedModelStatus;

  const modalitySupport = buildModalityRoutingStatus({
    providerId: resolved.providerId,
    providerName: resolved.providerName,
    modelId: resolved.model,
    capabilities: matched?.capabilities ?? resolved.selectedModelCapabilities,
    modelStatus: selectedModelStatus,
    hasActiveKey: Boolean(resolved.apiKey),
  });

  const verifiedModelCount = resolved.snapshot.discoveredModels.filter(
    (m) => m.availability === 'available'
  ).length;

  return {
    providers,
    status: {
      configured: Boolean(resolved.apiKey),
      source: resolved.source,
      providerId: resolved.providerId,
      providerName: resolved.providerName,
      model: resolved.model,
      selectedModelDisplayName: matched?.displayName ?? (resolved.model || null),
      selectedModelStatus,
      selectedModelReason: matched?.statusReason ?? resolved.snapshot.selectedModelReason,
      selectedModelCapabilities: matched?.capabilities ?? resolved.selectedModelCapabilities,
      selectedModelUnavailableWarning: resolved.snapshot.selectedModelWarning,
      baseUrl: resolved.baseUrl,
      maskedKey: resolved.maskedKey,
      hasSavedKey: resolved.hasSavedKey,
      lastTestStatus: resolved.lastTestStatus,
      lastTestErrorCode: resolved.snapshot.lastTestErrorCode,
      lastTestMessage: resolved.lastTestMessage,
      lastTestedAt: resolved.lastTestedAt,
      lastDiscoveryAt: resolved.snapshot.lastDiscoveryAt,
      lastDiscoveryStatus: resolved.snapshot.lastDiscoveryStatus,
      lastDiscoveryMessage: resolved.snapshot.lastDiscoveryMessage,
      lastDiscoveryErrorCode: resolved.snapshot.lastDiscoveryErrorCode,
      verifiedModelCount,
      discoveredModels: resolved.snapshot.discoveredModels,
      modalitySupport,
      needsReentry: resolved.needsReentry,
    },
  };
}

export async function saveAiSettingsConfiguration(input: {
  providerId: string;
  model: string;
  baseUrl?: string;
  apiKey?: string;
  discoveredModels?: DiscoveredModel[];
  discoveryMeta?: {
    status: 'ok' | 'error';
    message: string;
    checkedAt: string;
    errorCode?: ConnectionErrorCode;
  };
  testResult?: {
    status: 'ok' | 'error';
    errorCode?: ConnectionErrorCode;
    modelStatus?: ModelAvailabilityStatus;
    message: string;
    testedAt: string;
  };
}): Promise<{ providers: AiProviderDefinition[]; status: AiSettingsStatus }> {
  const def = getProviderDefinition(input.providerId);
  if (!def) {
    throw new Error('Selected AI provider is not supported.');
  }

  const trimmedModel = input.model.trim();
  if (trimmedModel.length > 160) {
    throw new Error('The model identifier is too long.');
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
  const switchingProvider = Boolean(existing && existing.providerId !== def.id);
  const replacingKey = Boolean(trimmedKey);

  if (replacingKey) {
    if (trimmedKey.length < 10) {
      throw new Error('The API key looks too short. Please paste the full credential from your provider.');
    }
    const enc = encryptSecret(trimmedKey);
    encryptedApiKey = enc.ciphertext;
    keyIv = enc.iv;
    keyTag = enc.tag;
    maskedKey = maskApiKey(trimmedKey);
  } else if (switchingProvider) {
    // Switching provider without entering a new key must NEVER carry over the old provider's key
    encryptedApiKey = null;
    keyIv = null;
    keyTag = null;
    maskedKey = null;
  }

  const existingSnapshot =
    switchingProvider || (replacingKey && !input.discoveredModels)
      ? createEmptySnapshot(def.id)
      : parseVerificationSnapshot(existing?.verificationJson ?? null, def.id);

  // Use newly supplied discovery results if provided (e.g., user refreshed models with a draft key and now clicked Save)
  const discoveredModels = Array.isArray(input.discoveredModels)
    ? input.discoveredModels.filter((m) => m.providerId === def.id)
    : existingSnapshot.discoveredModels;

  const matched = trimmedModel ? discoveredModels.find((m) => m.id === trimmedModel) : undefined;

  let selectedModelStatus: ModelAvailabilityStatus =
    input.testResult?.modelStatus ??
    matched?.availability ??
    (existing?.model === trimmedModel && !replacingKey && !switchingProvider
      ? existingSnapshot.selectedModelStatus
      : 'verification_required');

  if (!trimmedModel) {
    selectedModelStatus = 'verification_required';
  }

  const selectedModelWarning =
    trimmedModel &&
    (selectedModelStatus === 'unavailable' ||
      selectedModelStatus === 'access_restricted' ||
      selectedModelStatus === 'connection_failed')
      ? `Selected model "${trimmedModel}" is currently ${STATUS_LABELS[selectedModelStatus].toLowerCase()}. Please verify or select an available model.`
      : null;

  const nextSnapshot: StoredVerificationSnapshot = {
    providerId: def.id,
    lastDiscoveryAt: input.discoveryMeta?.checkedAt ?? existingSnapshot.lastDiscoveryAt,
    lastDiscoveryStatus: input.discoveryMeta?.status ?? existingSnapshot.lastDiscoveryStatus,
    lastDiscoveryMessage: input.discoveryMeta?.message ?? existingSnapshot.lastDiscoveryMessage,
    lastDiscoveryErrorCode: input.discoveryMeta?.errorCode ?? existingSnapshot.lastDiscoveryErrorCode,
    lastTestErrorCode:
      input.testResult?.errorCode ??
      (replacingKey || switchingProvider ? null : existingSnapshot.lastTestErrorCode),
    selectedModelStatus,
    selectedModelReason:
      input.testResult?.message ??
      matched?.statusReason ??
      (existing?.model === trimmedModel && !replacingKey && !switchingProvider
        ? existingSnapshot.selectedModelReason
        : null),
    selectedModelWarning,
    discoveredModels,
  };

  const nextTestStatus =
    input.testResult?.status ??
    (replacingKey || switchingProvider ? 'untested' : existing?.lastTestStatus ?? 'untested');
  const nextTestMessage =
    input.testResult?.message ??
    (replacingKey || switchingProvider ? null : existing?.lastTestMessage ?? null);
  const nextTestedAt =
    input.testResult?.testedAt ??
    (replacingKey || switchingProvider ? null : existing?.lastTestedAt ?? null);

  await saveStoredAiSettings({
    providerId: def.id,
    model: trimmedModel,
    baseUrl,
    encryptedApiKey,
    keyIv,
    keyTag,
    maskedKey,
    lastTestStatus: nextTestStatus,
    lastTestMessage: nextTestMessage,
    lastTestedAt: nextTestedAt,
    verificationJson: JSON.stringify(nextSnapshot),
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

export async function persistDiscoveryResult(result: ModelDiscoveryResult): Promise<void> {
  const existing = await getStoredAiSettings();
  if (!existing || existing.providerId !== result.providerId) return;

  const prevSnapshot = parseVerificationSnapshot(existing.verificationJson, result.providerId);
  const nextSnapshot: StoredVerificationSnapshot = {
    ...prevSnapshot,
    providerId: result.providerId,
    lastDiscoveryAt: result.checkedAt,
    lastDiscoveryStatus: result.ok ? 'ok' : 'error',
    lastDiscoveryMessage: result.message,
    lastDiscoveryErrorCode: result.errorCode,
    // Keep existing model list on transient discovery failure instead of wiping it
    discoveredModels: result.ok ? result.models : prevSnapshot.discoveredModels,
    selectedModelStatus: result.ok ? result.selectedModelStatus : prevSnapshot.selectedModelStatus,
    selectedModelWarning: result.ok ? result.selectedModelWarning : prevSnapshot.selectedModelWarning,
    selectedModelReason: result.ok
      ? result.selectedModelWarning || result.message
      : prevSnapshot.selectedModelReason,
  };

  await updateAiVerificationJson(JSON.stringify(nextSnapshot));
}

export async function persistVerifiedModel(result: ModelVerifyResult): Promise<void> {
  const existing = await getStoredAiSettings();
  if (!existing || existing.providerId !== result.model.providerId) return;

  const snapshot = parseVerificationSnapshot(existing.verificationJson, result.model.providerId);
  const idx = snapshot.discoveredModels.findIndex((m) => m.id === result.model.id);
  const nextModels = [...snapshot.discoveredModels];
  if (idx >= 0) {
    nextModels[idx] = result.model;
  } else {
    nextModels.unshift(result.model);
  }

  const isSelected = existing.model === result.model.id;
  const nextSnapshot: StoredVerificationSnapshot = {
    ...snapshot,
    discoveredModels: nextModels,
    selectedModelStatus: isSelected ? result.model.availability : snapshot.selectedModelStatus,
    selectedModelReason: isSelected ? result.model.statusReason : snapshot.selectedModelReason,
    selectedModelWarning:
      isSelected && result.model.availability !== 'available'
        ? `Model "${result.model.id}" is ${STATUS_LABELS[result.model.availability].toLowerCase()}: ${result.model.statusReason}`
        : isSelected
          ? null
          : snapshot.selectedModelWarning,
  };

  await updateAiVerificationJson(JSON.stringify(nextSnapshot));
}

export async function recordAiTestResult(result: ConnectionTestResult): Promise<void> {
  const existing = await getStoredAiSettings();
  if (!existing) return;

  const def = getProviderDefinition(existing.providerId);
  if (!def) return;

  const snapshot = parseVerificationSnapshot(existing.verificationJson, def.id);
  const nextModels = [...snapshot.discoveredModels];
  if (result.model) {
    const idx = nextModels.findIndex((m) => m.id === result.model);
    if (idx >= 0) {
      nextModels[idx] = {
        ...nextModels[idx],
        availability: result.modelStatus,
        statusLabel: STATUS_LABELS[result.modelStatus],
        statusReason: result.message,
        isSelectable: result.ok && nextModels[idx].isSuitableForBriefReady,
        requiredOperationVerified: result.ok,
        lastVerifiedAt: result.testedAt,
        verificationMethod: 'api_probe',
        errorCode: result.errorCode,
        ...(result.capabilities ? { capabilities: result.capabilities } : {}),
      };
    } else if (result.capabilities) {
      nextModels.unshift({
        id: result.model,
        displayName: result.model,
        description: '',
        providerId: def.id,
        availability: result.modelStatus,
        statusLabel: STATUS_LABELS[result.modelStatus],
        statusReason: result.message,
        isSelectable: result.ok,
        isSuitableForBriefReady: true,
        suitabilityNote: result.ok ? 'Verified via live connection test.' : result.message,
        requiredOperationVerified: result.ok,
        capabilities: result.capabilities,
        lastVerifiedAt: result.testedAt,
        verificationMethod: 'api_probe',
        errorCode: result.errorCode,
      });
    }
  }

  const isSelected = existing.model === result.model;
  const nextSnapshot: StoredVerificationSnapshot = {
    ...snapshot,
    lastTestErrorCode: result.errorCode,
    discoveredModels: nextModels,
    selectedModelStatus: isSelected ? result.modelStatus : snapshot.selectedModelStatus,
    selectedModelReason: isSelected ? result.message : snapshot.selectedModelReason,
    selectedModelWarning:
      isSelected && result.modelStatus !== 'available'
        ? `Model "${result.model}" is ${STATUS_LABELS[result.modelStatus].toLowerCase()}: ${result.message}`
        : isSelected
          ? null
          : snapshot.selectedModelWarning,
  };

  await updateAiSettingsTestResult(
    result.ok ? 'ok' : 'error',
    result.message,
    result.testedAt,
    JSON.stringify(nextSnapshot)
  );
}
