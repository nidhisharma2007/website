import type { DiscoveredModel, ModelCapabilityInfo } from '../../../shared/types.js';
import { classifyProviderError, STATUS_LABELS } from '../providerRegistry.js';
import type {
  AdapterCredentials,
  DiscoveryOutcome,
  ProbeOutcome,
  ProviderDiscoveryAdapter,
} from './types.js';

interface OpenAiModelEntry {
  id?: string;
  created?: number;
  owned_by?: string;
}

function evaluateOpenAiModel(id: string): {
  suitable: boolean;
  note: string;
  capabilities: ModelCapabilityInfo;
} {
  const lower = id.toLowerCase();

  const isNonChat =
    /^(text-embedding|embedding|whisper|tts-|dall-e|omni-moderation|text-moderation|babbage|davinci|curie|ada|gpt-image|sora|gpt-realtime|gpt-4o-realtime|gpt-4o-transcribe|gpt-4o-mini-transcribe|gpt-4o-mini-tts|chatgpt-image|computer-use)/.test(
      lower
    ) ||
    /-(embedding|moderation|realtime|transcribe|tts)\b/.test(lower) ||
    lower.includes('audio-preview') ||
    lower.includes('codex');

  const isDeprecatedLegacy =
    /^gpt-3\.5-turbo-(0301|0613|1106|instruct)/.test(lower) ||
    /^gpt-4-(0314|0613|32k|vision-preview)/.test(lower);

  const supportsVision =
    !isNonChat &&
    !isDeprecatedLegacy &&
    /^(gpt-4o|gpt-4\.1|gpt-4\.5|gpt-5|o1|o3|o4|chatgpt-4o)/.test(lower) &&
    !lower.startsWith('o1-mini') &&
    !lower.startsWith('o1-preview') &&
    !lower.startsWith('o3-mini');

  const supportsThinking = /^(o1|o3|o4|gpt-5)/.test(lower);
  const supportsStructured =
    !isNonChat && !isDeprecatedLegacy && /^(gpt-4o|gpt-4\.1|gpt-4\.5|gpt-5|o1|o3|o4|gpt-4-turbo)/.test(lower);

  const capabilities: ModelCapabilityInfo = {
    text: !isNonChat && !isDeprecatedLegacy,
    vision: supportsVision,
    audio: false, // Standard /chat/completions in BriefReady does not use native audio input for OpenAI
    documents: 'extracted_text',
    structuredJson: supportsStructured,
    thinking: supportsThinking,
    contextWindow: null,
    outputLimit: null,
    capabilitySource: 'verified_spec',
  };

  if (isDeprecatedLegacy) {
    return {
      suitable: false,
      note: 'Legacy model snapshot — superseded by newer OpenAI models.',
      capabilities,
    };
  }
  if (isNonChat) {
    return {
      suitable: false,
      note: 'Non-chat model (embeddings, audio, image, moderation, or realtime) — not usable for BriefReady text analysis.',
      capabilities: { ...capabilities, text: false, vision: false, documents: 'none', structuredJson: false },
    };
  }

  return {
    suitable: true,
    note: supportsVision
      ? 'Supports text, structured JSON, and image analysis.'
      : 'Text-only model — image attachments require a vision-capable model.',
    capabilities,
  };
}

function scoreOpenAiModel(id: string): number {
  const lower = id.toLowerCase();
  // Prefer clean aliases over dated snapshots
  const datedPenalty = /\d{4}-\d{2}-\d{2}/.test(lower) ? -12 : 0;
  if (lower === 'gpt-4.1') return 98;
  if (lower === 'gpt-4.1-mini') return 96;
  if (lower === 'gpt-4o') return 95;
  if (lower === 'gpt-4o-mini') return 94;
  if (lower === 'gpt-5') return 97;
  if (lower === 'gpt-5-mini') return 95;
  if (lower.startsWith('gpt-5')) return 90 + datedPenalty;
  if (lower.startsWith('gpt-4.1')) return 88 + datedPenalty;
  if (lower.startsWith('gpt-4o')) return 85 + datedPenalty;
  if (lower.startsWith('o4-mini')) return 83 + datedPenalty;
  if (lower.startsWith('o3')) return 82 + datedPenalty;
  if (lower.startsWith('o1')) return 78 + datedPenalty;
  if (lower.startsWith('gpt-4-turbo')) return 72 + datedPenalty;
  if (lower.startsWith('gpt-4')) return 65 + datedPenalty;
  if (lower.startsWith('gpt-3.5')) return 45 + datedPenalty;
  return 30 + datedPenalty;
}

export const openaiAdapter: ProviderDiscoveryAdapter = {
  providerId: 'openai',
  providerName: 'OpenAI',

  async discoverModels(creds: AdapterCredentials): Promise<DiscoveryOutcome> {
    try {
      const res = await fetch('https://api.openai.com/v1/models', {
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
          providerName: 'OpenAI',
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

      const data = (await res.json()) as { data?: OpenAiModelEntry[] };
      const models: DiscoveredModel[] = [];
      const seen = new Set<string>();

      for (const entry of data.data || []) {
        const id = entry.id?.trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);

        const evaluation = evaluateOpenAiModel(id);
        models.push({
          id,
          displayName: id,
          description: entry.owned_by ? `Owned by ${entry.owned_by}` : '',
          providerId: 'openai',
          availability: evaluation.suitable ? 'verification_required' : 'unavailable',
          statusLabel: evaluation.suitable
            ? STATUS_LABELS.verification_required
            : STATUS_LABELS.unavailable,
          statusReason: evaluation.suitable
            ? 'Listed in your OpenAI account. Verify chat completion access before saving.'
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
        return scoreOpenAiModel(b.id) - scoreOpenAiModel(a.id) || a.id.localeCompare(b.id);
      });

      return {
        ok: true,
        errorCode: 'ok',
        message: `Retrieved ${models.filter((m) => m.isSuitableForBriefReady).length} compatible models from OpenAI.`,
        models,
        httpStatus: 200,
      };
    } catch (err) {
      const classified = classifyProviderError({
        err,
        providerName: 'OpenAI',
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
    const cleanId = modelId.trim();
    const usesCompletionTokens = /^(o1|o3|o4|gpt-5)/i.test(cleanId);

    try {
      const body: Record<string, unknown> = {
        model: cleanId,
        messages: [{ role: 'user', content: 'Reply with exactly the word OK.' }],
        ...(usesCompletionTokens ? { max_completion_tokens: 16 } : { max_tokens: 16 }),
      };

      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${creds.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const classified = classifyProviderError({
          err: errText || `HTTP ${res.status}`,
          status: res.status,
          providerName: 'OpenAI',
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
          message: `OpenAI responded for "${cleanId}", but returned empty text output.`,
          capabilities: existing?.capabilities,
          httpStatus: 502,
        };
      }

      const evaluated = existing?.capabilities ?? evaluateOpenAiModel(cleanId).capabilities;
      return {
        ok: true,
        modelId: cleanId,
        availability: 'available',
        errorCode: 'ok',
        message: `Verified "${cleanId}" via OpenAI Chat Completions API.`,
        capabilities: evaluated,
        httpStatus: 200,
      };
    } catch (err) {
      const classified = classifyProviderError({
        err,
        providerName: 'OpenAI',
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
