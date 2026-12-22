import type {
  AiProviderId,
  ConnectionErrorCode,
  ConnectionTestResult,
  DiscoveredModel,
  ModalityRoutingStatus,
  ModelAvailabilityStatus,
  ModelCapabilityInfo,
  ModelDiscoveryResult,
  ModelVerifyResult,
} from '../../shared/types.js';
import {
  detectKeyProviderHint,
  ERROR_CODE_LABELS,
  getProviderDefinition,
  getServerProviderKey,
  sanitizeApiKeyInput,
  STATUS_LABELS,
  validateProviderBaseUrl,
} from './providerRegistry.js';
import { anthropicAdapter } from './modelDiscovery/anthropicAdapter.js';
import { compatibleAdapter } from './modelDiscovery/compatibleAdapter.js';
import { geminiAdapter } from './modelDiscovery/geminiAdapter.js';
import { openaiAdapter } from './modelDiscovery/openaiAdapter.js';
import type { ProviderDiscoveryAdapter } from './modelDiscovery/types.js';

const ADAPTERS: Record<AiProviderId, ProviderDiscoveryAdapter> = {
  gemini: geminiAdapter,
  openai: openaiAdapter,
  anthropic: anthropicAdapter,
  compatible: compatibleAdapter,
};

export function getProviderAdapter(providerId: AiProviderId): ProviderDiscoveryAdapter {
  return ADAPTERS[providerId] ?? geminiAdapter;
}

export function buildModalityRoutingStatus(params: {
  providerId: AiProviderId;
  providerName: string;
  modelId: string;
  capabilities: ModelCapabilityInfo | null;
  modelStatus: ModelAvailabilityStatus;
  hasActiveKey: boolean;
}): ModalityRoutingStatus {
  const hasGeminiAudioFallback = Boolean(getServerProviderKey('gemini'));
  const hasCaps = Boolean(params.capabilities);
  const textSupported = Boolean(params.capabilities?.text && params.hasActiveKey);
  const visionSupported = Boolean(params.capabilities?.vision && params.hasActiveKey);

  let audioStatus: ModalityRoutingStatus['audio'];
  if (params.providerId === 'gemini' && params.hasActiveKey) {
    if (!hasCaps) {
      audioStatus = {
        supported: true,
        mode: 'native_model',
        label: 'Pending verification',
        detail: 'Google Gemini supports audio transcription; verify your model to confirm access.',
      };
    } else if (params.capabilities?.audio) {
      audioStatus = {
        supported: true,
        mode: 'native_model',
        label: 'Supported (Gemini audio)',
        detail: 'Voice recordings are transcribed server-side via Google Gemini audio transcription.',
      };
    } else if (hasGeminiAudioFallback) {
      audioStatus = {
        supported: true,
        mode: 'gemini_transcription_service',
        label: 'Routed to Gemini transcription',
        detail: 'Voice recordings are handled by the server Gemini transcription service.',
      };
    } else {
      audioStatus = {
        supported: false,
        mode: 'unavailable',
        label: 'Unavailable',
        detail: 'The selected model does not report audio input support.',
      };
    }
  } else if (hasGeminiAudioFallback) {
    audioStatus = {
      supported: true,
      mode: 'gemini_transcription_service',
      label: 'Routed to Gemini transcription',
      detail: `${params.providerName} does not handle raw audio here; BriefReady routes voice recordings to the configured server Gemini transcription service.`,
    };
  } else {
    audioStatus = {
      supported: false,
      mode: 'unavailable',
      label: 'Unavailable',
      detail: `Selected model does not process audio directly, and no Google Gemini transcription key is configured on the server.`,
    };
  }

  const documentsMode =
    params.capabilities?.documents === 'native_pdf' ? 'native_and_extracted' : 'extracted_text';

  return {
    text: {
      supported: params.hasActiveKey ? (hasCaps ? textSupported : true) : false,
      label: !params.hasActiveKey
        ? 'API key required'
        : params.modelStatus === 'available'
          ? 'Verified'
          : params.modelStatus === 'verification_required'
            ? 'Pending verification'
            : STATUS_LABELS[params.modelStatus],
      detail: !params.hasActiveKey
        ? 'Configure and verify a provider API key to enable text analysis.'
        : !hasCaps
          ? 'Click Refresh Models or Test Connection to verify text and structured JSON support.'
          : params.capabilities?.structuredJson
            ? 'Supports conversational intake, requirement analysis, and structured JSON output.'
            : 'Supports text analysis; verify structured output behavior on this model.',
    },
    vision: {
      supported: hasCaps ? visionSupported : false,
      label: !params.hasActiveKey
        ? 'API key required'
        : !hasCaps
          ? 'Pending verification'
          : visionSupported
            ? params.capabilities?.capabilitySource === 'unconfirmed'
              ? 'Unconfirmed'
              : 'Supported'
            : 'Not supported',
      detail: !params.hasActiveKey
        ? 'Connect a vision-capable model to analyze images and screenshots.'
        : !hasCaps
          ? 'Click Refresh Models or Test Connection to verify whether this model supports image input.'
          : visionSupported
            ? 'Can inspect uploaded screenshots, wireframes, and visual references.'
            : params.capabilities?.capabilitySource === 'unconfirmed'
              ? 'This endpoint did not confirm image input support; BriefReady treats it as text-only.'
              : `${params.modelId || 'This model'} does not support image input. Uploaded images will be noted as text placeholders unless you switch to a vision-capable model.`,
    },
    audio: audioStatus,
    documents: {
      supported: params.hasActiveKey,
      mode: documentsMode,
      label: !hasCaps
        ? 'Server extraction'
        : documentsMode === 'native_and_extracted'
          ? 'Native PDF + extraction'
          : 'Server extraction',
      detail: !hasCaps
        ? 'DOCX/TXT/MD are extracted server-side; verify your model to confirm native PDF support.'
        : documentsMode === 'native_and_extracted'
          ? 'DOCX/TXT/MD are extracted server-side; PDFs support both text extraction and native model inspection.'
          : 'PDF, DOCX, TXT, and MD files are extracted server-side before being sent to the LLM.',
    },
  };
}

function validateCredentialsBeforeCall(params: {
  providerId: string;
  apiKey: string | null;
  baseUrl?: string;
}): {
  ok: true;
  providerId: AiProviderId;
  providerName: string;
  apiKey: string;
  baseUrl: string;
} | {
  ok: false;
  providerId: AiProviderId;
  providerName: string;
  errorCode: ConnectionErrorCode;
  message: string;
} {
  const def = getProviderDefinition(params.providerId);
  if (!def) {
    return {
      ok: false,
      providerId: 'gemini',
      providerName: params.providerId,
      errorCode: 'provider_api_error',
      message: 'Selected AI provider is not supported.',
    };
  }

  const trimmedKey = params.apiKey ? sanitizeApiKeyInput(params.apiKey) : '';
  if (!trimmedKey) {
    return {
      ok: false,
      providerId: def.id,
      providerName: def.name,
      errorCode: 'missing_api_key',
      message: `No API key is configured for ${def.name}. Enter your API key to discover and verify available models.`,
    };
  }

  const mismatchHint = detectKeyProviderHint(def.id, trimmedKey);
  if (mismatchHint) {
    return {
      ok: false,
      providerId: def.id,
      providerName: def.name,
      errorCode: 'key_mismatch',
      message: mismatchHint,
    };
  }

  let normalizedBaseUrl = def.defaultBaseUrl;
  if (def.requiresBaseUrl) {
    const check = validateProviderBaseUrl(params.baseUrl || def.defaultBaseUrl);
    if (!check.ok) {
      return {
        ok: false,
        providerId: def.id,
        providerName: def.name,
        errorCode: 'invalid_base_url',
        message: check.error,
      };
    }
    normalizedBaseUrl = check.normalized;
  }

  return {
    ok: true,
    providerId: def.id,
    providerName: def.name,
    apiKey: trimmedKey,
    baseUrl: normalizedBaseUrl,
  };
}

export async function discoverAndVerifyModels(params: {
  providerId: string;
  apiKey: string | null;
  baseUrl?: string;
  selectedModel?: string;
  maxProbes?: number;
}): Promise<ModelDiscoveryResult> {
  const checkedAt = new Date().toISOString();
  const validated = validateCredentialsBeforeCall({
    providerId: params.providerId,
    apiKey: params.apiKey,
    baseUrl: params.baseUrl,
  });

  const currentModel = (params.selectedModel || '').trim();

  if (!validated.ok) {
    return {
      ok: false,
      providerId: validated.providerId,
      providerName: validated.providerName,
      errorCode: validated.errorCode,
      message: validated.message,
      checkedAt,
      models: [],
      selectedModel: currentModel,
      selectedModelStatus: 'connection_failed',
      selectedModelWarning: null,
      verifiedCount: 0,
      unverifiedCount: 0,
      unavailableCount: 0,
      modalitySupport: buildModalityRoutingStatus({
        providerId: validated.providerId,
        providerName: validated.providerName,
        modelId: currentModel,
        capabilities: null,
        modelStatus: 'connection_failed',
        hasActiveKey: false,
      }),
    };
  }

  const adapter = getProviderAdapter(validated.providerId);
  const discovery = await adapter.discoverModels({
    apiKey: validated.apiKey,
    baseUrl: validated.baseUrl,
  });

  if (!discovery.ok) {
    return {
      ok: false,
      providerId: validated.providerId,
      providerName: validated.providerName,
      errorCode: discovery.errorCode,
      message: discovery.message,
      checkedAt,
      models: [],
      selectedModel: currentModel,
      selectedModelStatus:
        discovery.errorCode === 'invalid_api_key' || discovery.errorCode === 'insufficient_permissions'
          ? 'access_restricted'
          : 'connection_failed',
      selectedModelWarning: null,
      verifiedCount: 0,
      unverifiedCount: 0,
      unavailableCount: 0,
      modalitySupport: buildModalityRoutingStatus({
        providerId: validated.providerId,
        providerName: validated.providerName,
        modelId: currentModel,
        capabilities: null,
        modelStatus: 'connection_failed',
        hasActiveKey: true,
      }),
    };
  }

  const models = discovery.models.map((m) => ({ ...m }));
  const byId = new Map(models.map((m) => [m.id, m]));

  // Select which models to live-probe so verification is real, fast, and quota-conscious
  const maxProbes = Math.min(Math.max(params.maxProbes ?? 5, 1), 10);
  const probeTargets: string[] = [];

  if (currentModel && byId.has(currentModel) && byId.get(currentModel)!.isSuitableForBriefReady) {
    probeTargets.push(currentModel);
  } else if (currentModel && !byId.has(currentModel)) {
    // Also probe the previously selected model even if omitted from discovery so we give an exact reason
    probeTargets.push(currentModel);
  }

  for (const m of models) {
    if (probeTargets.length >= maxProbes) break;
    if (m.isSuitableForBriefReady && !probeTargets.includes(m.id)) {
      probeTargets.push(m.id);
    }
  }

  const probeState: {
    abortRemaining: boolean;
    globalError: { code: ConnectionErrorCode; message: string } | null;
    selectedProbeFailure: { status: ModelAvailabilityStatus; message: string } | null;
  } = {
    abortRemaining: false,
    globalError: null,
    selectedProbeFailure: null,
  };

  // Probe the first target (selected or top candidate) alone to catch bad keys / rate limits early
  const [firstTarget, ...restTargets] = probeTargets;
  const applyProbeResult = (targetId: string, probe: Awaited<ReturnType<typeof adapter.probeModel>>) => {
    const existing = byId.get(targetId);
    const nowIso = new Date().toISOString();
    if (existing) {
      existing.availability = probe.availability;
      existing.statusLabel = STATUS_LABELS[probe.availability];
      existing.statusReason = probe.message;
      existing.isSelectable = probe.ok && existing.isSuitableForBriefReady;
      existing.requiredOperationVerified = probe.ok;
      existing.lastVerifiedAt = nowIso;
      existing.verificationMethod = 'api_probe';
      existing.errorCode = probe.errorCode;
      if (probe.capabilities) {
        existing.capabilities = probe.capabilities;
      }
    } else if (targetId === currentModel && !probe.ok) {
      probeState.selectedProbeFailure = {
        status: probe.availability,
        message: probe.message,
      };
    }

    if (targetId === currentModel && !probe.ok) {
      probeState.selectedProbeFailure = {
        status: probe.availability,
        message: probe.message,
      };
    }

    if (probe.errorCode === 'invalid_api_key' || probe.errorCode === 'network_error') {
      probeState.abortRemaining = true;
      probeState.globalError = { code: probe.errorCode, message: probe.message };
    }
  };

  if (firstTarget) {
    const firstOutcome = await adapter.probeModel(
      { apiKey: validated.apiKey, baseUrl: validated.baseUrl },
      firstTarget,
      byId.get(firstTarget)
    );
    applyProbeResult(firstTarget, firstOutcome);
  }

  // Probe remaining top candidates in bounded batches of 3
  if (!probeState.abortRemaining && restTargets.length > 0) {
    const batchSize = 3;
    for (let i = 0; i < restTargets.length && !probeState.abortRemaining; i += batchSize) {
      const batch = restTargets.slice(i, i + batchSize);
      const results = await Promise.all(
        batch.map((id) =>
          adapter.probeModel(
            { apiKey: validated.apiKey, baseUrl: validated.baseUrl },
            id,
            byId.get(id)
          )
        )
      );
      batch.forEach((id, idx) => applyProbeResult(id, results[idx]));
    }
  }

  // Re-sort so verified Available models appear first
  models.sort((a, b) => {
    const rank = (s: ModelAvailabilityStatus): number => {
      switch (s) {
        case 'available':
          return 0;
        case 'verification_required':
          return 1;
        case 'connection_failed':
          return 2;
        case 'access_restricted':
          return 3;
        case 'unavailable':
          return 4;
      }
    };
    return rank(a.availability) - rank(b.availability);
  });

  // Never silently switch the selected model if it became unavailable!
  let selectedModelStatus: ModelAvailabilityStatus = 'verification_required';
  let selectedModelWarning: string | null = null;
  const selectedEntry = currentModel ? byId.get(currentModel) : undefined;

  if (!currentModel) {
    selectedModelStatus = 'verification_required';
  } else if (selectedEntry) {
    selectedModelStatus = selectedEntry.availability;
    if (selectedEntry.availability !== 'available') {
      selectedModelWarning =
        selectedEntry.availability === 'verification_required'
          ? `Model "${currentModel}" was listed by ${validated.providerName} but has not been verified yet. Click Verify Access or Test Connection.`
          : `Previously selected model "${currentModel}" is currently ${STATUS_LABELS[selectedEntry.availability].toLowerCase()}: ${selectedEntry.statusReason} Please choose a verified available model.`;
    }
  } else {
    selectedModelStatus = probeState.selectedProbeFailure?.status ?? 'unavailable';
    selectedModelWarning =
      probeState.selectedProbeFailure?.message ||
      `Previously selected model "${currentModel}" was not returned as available for your ${validated.providerName} API key. Please select a verified model below.`;
  }

  const verifiedCount = models.filter((m) => m.availability === 'available').length;
  const unverifiedCount = models.filter((m) => m.availability === 'verification_required').length;
  const unavailableCount = models.filter(
    (m) => m.availability === 'unavailable' || m.availability === 'access_restricted'
  ).length;

  const summaryMessage = probeState.globalError
    ? `Discovered ${models.filter((m) => m.isSuitableForBriefReady).length} candidate models, but live verification paused: ${probeState.globalError.message}`
    : verifiedCount > 0
      ? `Verified ${verifiedCount} available model${verifiedCount === 1 ? '' : 's'} for your ${validated.providerName} key (${unverifiedCount} more discovered, ${unavailableCount} unavailable or filtered).`
      : `Discovered ${models.filter((m) => m.isSuitableForBriefReady).length} models from ${validated.providerName}, but none passed live generation verification with this key.`;

  return {
    ok: !probeState.globalError || verifiedCount > 0,
    providerId: validated.providerId,
    providerName: validated.providerName,
    errorCode: probeState.globalError && verifiedCount === 0 ? probeState.globalError.code : 'ok',
    message: summaryMessage,
    checkedAt,
    models,
    selectedModel: currentModel,
    selectedModelStatus,
    selectedModelWarning,
    verifiedCount,
    unverifiedCount,
    unavailableCount,
    modalitySupport: buildModalityRoutingStatus({
      providerId: validated.providerId,
      providerName: validated.providerName,
      modelId: currentModel,
      capabilities: selectedEntry?.capabilities ?? null,
      modelStatus: selectedModelStatus,
      hasActiveKey: true,
    }),
  };
}

export async function verifySingleModel(params: {
  providerId: string;
  apiKey: string | null;
  baseUrl?: string;
  modelId: string;
  existingModel?: DiscoveredModel;
}): Promise<ModelVerifyResult> {
  const checkedAt = new Date().toISOString();
  const cleanModelId = params.modelId.trim();
  const validated = validateCredentialsBeforeCall({
    providerId: params.providerId,
    apiKey: params.apiKey,
    baseUrl: params.baseUrl,
  });

  if (!validated.ok) {
    const fallbackModel: DiscoveredModel = {
      id: cleanModelId,
      displayName: params.existingModel?.displayName || cleanModelId,
      description: params.existingModel?.description || '',
      providerId: validated.providerId,
      availability: 'connection_failed',
      statusLabel: STATUS_LABELS.connection_failed,
      statusReason: validated.message,
      isSelectable: false,
      isSuitableForBriefReady: params.existingModel?.isSuitableForBriefReady ?? true,
      suitabilityNote: params.existingModel?.suitabilityNote || '',
      requiredOperationVerified: false,
      capabilities: params.existingModel?.capabilities ?? {
        text: true,
        vision: false,
        audio: false,
        documents: 'extracted_text',
        structuredJson: true,
        thinking: false,
        contextWindow: null,
        outputLimit: null,
        capabilitySource: 'unconfirmed',
      },
      lastVerifiedAt: checkedAt,
      verificationMethod: 'api_probe',
      errorCode: validated.errorCode,
    };

    return {
      ok: false,
      errorCode: validated.errorCode,
      message: validated.message,
      checkedAt,
      model: fallbackModel,
      modalitySupport: buildModalityRoutingStatus({
        providerId: validated.providerId,
        providerName: validated.providerName,
        modelId: cleanModelId,
        capabilities: fallbackModel.capabilities,
        modelStatus: 'connection_failed',
        hasActiveKey: false,
      }),
    };
  }

  const adapter = getProviderAdapter(validated.providerId);
  const probe = await adapter.probeModel(
    { apiKey: validated.apiKey, baseUrl: validated.baseUrl },
    cleanModelId,
    params.existingModel
  );

  const capabilities: ModelCapabilityInfo = probe.capabilities ??
    params.existingModel?.capabilities ?? {
      text: true,
      vision: false,
      audio: false,
      documents: 'extracted_text',
      structuredJson: true,
      thinking: false,
      contextWindow: null,
      outputLimit: null,
      capabilitySource: 'unconfirmed',
    };

  const model: DiscoveredModel = {
    id: probe.modelId,
    displayName: params.existingModel?.displayName || probe.modelId,
    description: params.existingModel?.description || '',
    providerId: validated.providerId,
    availability: probe.availability,
    statusLabel: STATUS_LABELS[probe.availability],
    statusReason: probe.message,
    isSelectable: probe.ok,
    isSuitableForBriefReady: params.existingModel?.isSuitableForBriefReady ?? true,
    suitabilityNote:
      params.existingModel?.suitabilityNote ||
      (probe.ok ? 'Verified via live API probe.' : probe.message),
    requiredOperationVerified: probe.ok,
    capabilities,
    lastVerifiedAt: checkedAt,
    verificationMethod: 'api_probe',
    errorCode: probe.errorCode,
  };

  return {
    ok: probe.ok,
    errorCode: probe.errorCode,
    message: probe.message,
    checkedAt,
    model,
    modalitySupport: buildModalityRoutingStatus({
      providerId: validated.providerId,
      providerName: validated.providerName,
      modelId: probe.modelId,
      capabilities,
      modelStatus: probe.availability,
      hasActiveKey: true,
    }),
  };
}

export async function runConnectionTest(params: {
  providerId: string;
  apiKey: string | null;
  baseUrl?: string;
  model: string;
  existingModel?: DiscoveredModel;
}): Promise<ConnectionTestResult> {
  const testedAt = new Date().toISOString();
  const cleanModel = params.model.trim();
  const validated = validateCredentialsBeforeCall({
    providerId: params.providerId,
    apiKey: params.apiKey,
    baseUrl: params.baseUrl,
  });

  if (!validated.ok) {
    return {
      ok: false,
      errorCode: validated.errorCode,
      statusLabel: ERROR_CODE_LABELS[validated.errorCode],
      message: validated.message,
      providerName: validated.providerName,
      model: cleanModel,
      modelStatus:
        validated.errorCode === 'invalid_api_key' || validated.errorCode === 'key_mismatch'
          ? 'access_restricted'
          : 'connection_failed',
      testedAt,
      capabilities: null,
      modalitySupport: buildModalityRoutingStatus({
        providerId: validated.providerId,
        providerName: validated.providerName,
        modelId: cleanModel,
        capabilities: null,
        modelStatus: 'connection_failed',
        hasActiveKey: false,
      }),
    };
  }

  if (!cleanModel) {
    return {
      ok: false,
      errorCode: 'model_unavailable',
      statusLabel: 'Model required',
      message: `Click Refresh Models to discover available models for ${validated.providerName}, then select a verified model to test.`,
      providerName: validated.providerName,
      model: '',
      modelStatus: 'verification_required',
      testedAt,
      capabilities: null,
      modalitySupport: buildModalityRoutingStatus({
        providerId: validated.providerId,
        providerName: validated.providerName,
        modelId: '',
        capabilities: null,
        modelStatus: 'verification_required',
        hasActiveKey: true,
      }),
    };
  }

  const adapter = getProviderAdapter(validated.providerId);
  const probe = await adapter.probeModel(
    { apiKey: validated.apiKey, baseUrl: validated.baseUrl },
    cleanModel,
    params.existingModel
  );

  return {
    ok: probe.ok,
    errorCode: probe.errorCode,
    statusLabel: ERROR_CODE_LABELS[probe.errorCode],
    message: probe.ok
      ? `Connection successful. Verified "${cleanModel}" on ${validated.providerName} using live API credentials.`
      : probe.message,
    providerName: validated.providerName,
    model: cleanModel,
    modelStatus: probe.availability,
    testedAt,
    capabilities: probe.capabilities ?? null,
    modalitySupport: buildModalityRoutingStatus({
      providerId: validated.providerId,
      providerName: validated.providerName,
      modelId: cleanModel,
      capabilities: probe.capabilities ?? null,
      modelStatus: probe.availability,
      hasActiveKey: true,
    }),
  };
}
