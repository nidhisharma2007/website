import type { DiscoveredModel, ModelCapabilityInfo } from '../../../shared/types.js';
import {
  classifyProviderError,
  STATUS_LABELS,
  validateProviderBaseUrl,
} from '../providerRegistry.js';
import type {
  AdapterCredentials,
  DiscoveryOutcome,
  ProbeOutcome,
  ProviderDiscoveryAdapter,
} from './types.js';

interface CompatibleModelEntry {
  id?: string;
  name?: string;
  description?: string;
  context_length?: number;
  max_completion_tokens?: number;
  architecture?: {
    input_modalities?: string[];
    modality?: string;
  };
}

function evaluateCompatibleModel(entry: CompatibleModelEntry, id: string): {
  suitable: boolean;
  note: string;
  capabilities: ModelCapabilityInfo;
} {
  const lower = id.toLowerCase();
  const isNonChat = /(embed|whisper|tts|moderation|rerank|dall-e|imagen|stable-diffusion|flux)/.test(lower);

  const inputMods = entry.architecture?.input_modalities;
  const modalityStr = entry.architecture?.modality?.toLowerCase() || '';
  const hasMetadata = Array.isArray(inputMods) || Boolean(modalityStr);

  const visionFromMeta =
    (Array.isArray(inputMods) && inputMods.includes('image')) ||
    modalityStr.includes('image->');
  const audioFromMeta =
    (Array.isArray(inputMods) && inputMods.includes('audio')) ||
    modalityStr.includes('audio->');

  // Conservative: never assume vision or audio on custom compatible endpoints without metadata
  const capabilities: ModelCapabilityInfo = {
    text: !isNonChat,
    vision: hasMetadata ? visionFromMeta : false,
    audio: hasMetadata ? audioFromMeta : false,
    documents: 'extracted_text',
    structuredJson: !isNonChat,
    thinking: /r1|reasoner|thinking|o1|o3|o4/.test(lower),
    contextWindow: typeof entry.context_length === 'number' ? entry.context_length : null,
    outputLimit: typeof entry.max_completion_tokens === 'number' ? entry.max_completion_tokens : null,
    capabilitySource: hasMetadata ? 'provider_metadata' : 'unconfirmed',
  };

  if (isNonChat) {
    return {
      suitable: false,
      note: 'Appears to be an embedding, audio, moderation, or image generation model.',
      capabilities: { ...capabilities, text: false, vision: false, documents: 'none', structuredJson: false },
    };
  }

  return {
    suitable: true,
    note: hasMetadata
      ? 'Capabilities read from endpoint metadata.'
      : 'Custom endpoint did not report modality metadata — text-only assumed until confirmed.',
    capabilities,
  };
}

export const compatibleAdapter: ProviderDiscoveryAdapter = {
  providerId: 'compatible',
  providerName: 'Custom OpenAI-Compatible',

  async discoverModels(creds: AdapterCredentials): Promise<DiscoveryOutcome> {
    const urlCheck = validateProviderBaseUrl(creds.baseUrl || '');
    if (!urlCheck.ok) {
      return {
        ok: false,
        errorCode: 'invalid_base_url',
        message: urlCheck.error,
        models: [],
        httpStatus: 400,
      };
    }

    try {
      const res = await fetch(`${urlCheck.normalized}/models`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${creds.apiKey}`,
        },
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const classified = classifyProviderError({
          err: errText || `HTTP ${res.status}`,
          status: res.status,
          providerName: 'Custom OpenAI-Compatible',
          apiKey: creds.apiKey,
        });
        return {
          ok: false,
          errorCode: classified.errorCode,
          message: classified.message,
          models: [],
          httpStatus: classified.httpStatus,
        };
      }

      const payload = (await res.json()) as {
        data?: CompatibleModelEntry[];
        models?: CompatibleModelEntry[];
      };
      const entries = Array.isArray(payload.data)
        ? payload.data
        : Array.isArray(payload.models)
          ? payload.models
          : [];

      const models: DiscoveredModel[] = [];
      const seen = new Set<string>();

      for (const entry of entries) {
        const id = entry.id?.trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);

        const evaluation = evaluateCompatibleModel(entry, id);
        models.push({
          id,
          displayName: entry.name?.trim() || id,
          description: entry.description?.trim() || '',
          providerId: 'compatible',
          availability: evaluation.suitable ? 'verification_required' : 'unavailable',
          statusLabel: evaluation.suitable
            ? STATUS_LABELS.verification_required
            : STATUS_LABELS.unavailable,
          statusReason: evaluation.suitable
            ? 'Listed by custom endpoint. Verify chat completion access before saving.'
            : evaluation.note,
          isSelectable: false,
          isSuitableForBriefReady: evaluation.suitable,
          suitabilityNote: evaluation.note,
          requiredOperationVerified: false,
          capabilities: evaluation.capabilities,
          lastVerifiedAt: null,
          verificationMethod: evaluation.suitable ? 'discovery_only' : 'filtered_out',
        });
      }

      models.sort((a, b) => {
        if (a.isSuitableForBriefReady !== b.isSuitableForBriefReady) {
          return a.isSuitableForBriefReady ? -1 : 1;
        }
        return a.id.localeCompare(b.id);
      });

      return {
        ok: true,
        errorCode: 'ok',
        message: `Retrieved ${models.filter((m) => m.isSuitableForBriefReady).length} compatible models from the custom endpoint.`,
        models,
        httpStatus: 200,
      };
    } catch (err) {
      const classified = classifyProviderError({
        err,
        providerName: 'Custom OpenAI-Compatible',
        apiKey: creds.apiKey,
      });
      return {
        ok: false,
        errorCode: classified.errorCode,
        message: classified.message,
        models: [],
        httpStatus: classified.httpStatus,
      };
    }
  },

  async probeModel(
    creds: AdapterCredentials,
    modelId: string,
    existing?: DiscoveredModel
  ): Promise<ProbeOutcome> {
    const urlCheck = validateProviderBaseUrl(creds.baseUrl || '');
    if (!urlCheck.ok) {
      return {
        ok: false,
        modelId,
        availability: 'connection_failed',
        errorCode: 'invalid_base_url',
        message: urlCheck.error,
        httpStatus: 400,
      };
    }
    const cleanId = modelId.trim();

    try {
      const res = await fetch(`${urlCheck.normalized}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${creds.apiKey}`,
        },
        body: JSON.stringify({
          model: cleanId,
          max_tokens: 16,
          messages: [{ role: 'user', content: 'Reply with exactly the word OK.' }],
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const classified = classifyProviderError({
          err: errText || `HTTP ${res.status}`,
          status: res.status,
          providerName: 'Custom OpenAI-Compatible',
          model: cleanId,
          apiKey: creds.apiKey,
        });
        return {
          ok: false,
          modelId: cleanId,
          availability: classified.availability,
          errorCode: classified.errorCode,
          message: classified.message,
          capabilities: existing?.capabilities,
          httpStatus: classified.httpStatus,
        };
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
      };
      const text = data.choices?.[0]?.message?.content?.trim() || '';
      if (!text) {
        return {
          ok: false,
          modelId: cleanId,
          availability: 'connection_failed',
          errorCode: 'provider_api_error',
          message: `Endpoint responded for "${cleanId}", but returned empty output.`,
          capabilities: existing?.capabilities,
          httpStatus: 502,
        };
      }

      return {
        ok: true,
        modelId: cleanId,
        availability: 'available',
        errorCode: 'ok',
        message: `Verified "${cleanId}" via Chat Completions API.`,
        capabilities: existing?.capabilities ?? {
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
        httpStatus: 200,
      };
    } catch (err) {
      const classified = classifyProviderError({
        err,
        providerName: 'Custom OpenAI-Compatible',
        model: cleanId,
        apiKey: creds.apiKey,
      });
      return {
        ok: false,
        modelId: cleanId,
        availability: classified.availability,
        errorCode: classified.errorCode,
        message: classified.message,
        capabilities: existing?.capabilities,
        httpStatus: classified.httpStatus,
      };
    }
  },
};
