import type { DiscoveredModel, ModelCapabilityInfo } from '../../../shared/types.js';
import { classifyProviderError, STATUS_LABELS } from '../providerRegistry.js';
import type {
  AdapterCredentials,
  DiscoveryOutcome,
  ProbeOutcome,
  ProviderDiscoveryAdapter,
} from './types.js';

interface AnthropicModelEntry {
  id?: string;
  display_name?: string;
  created_at?: string;
  type?: string;
}

function evaluateAnthropicModel(id: string): {
  suitable: boolean;
  note: string;
  capabilities: ModelCapabilityInfo;
} {
  const lower = id.toLowerCase();
  const isDeprecated =
    /^claude-(1|2|instant)/.test(lower) ||
    /^claude-3-sonnet-20240229/.test(lower) ||
    /^claude-3-opus-20240229/.test(lower);

  const supportsVision = !isDeprecated && /^claude-(3|4|sonnet|opus|haiku)/.test(lower);
  const supportsNativePdf = !isDeprecated && /^claude-(3-5|3-7|sonnet-4|opus-4|haiku-4|3\.5|3\.7|4)/.test(lower);
  const supportsThinking = /sonnet-4|opus-4|3-7|3\.7|thinking/.test(lower);

  const capabilities: ModelCapabilityInfo = {
    text: !isDeprecated,
    vision: supportsVision,
    audio: false, // Anthropic Messages API does not accept raw audio input
    documents: supportsNativePdf ? 'native_pdf' : 'extracted_text',
    structuredJson: !isDeprecated,
    thinking: supportsThinking,
    contextWindow: null,
    outputLimit: null,
    capabilitySource: 'verified_spec',
  };

  if (isDeprecated) {
    return {
      suitable: false,
      note: 'Legacy retired Claude model — not recommended or unavailable.',
      capabilities,
    };
  }

  return {
    suitable: true,
    note: supportsNativePdf
      ? 'Supports text, vision, native PDF, and structured JSON output.'
      : 'Supports text, vision, and structured JSON output.',
    capabilities,
  };
}

function scoreAnthropicModel(id: string): number {
  const lower = id.toLowerCase();
  if (lower.includes('sonnet-4-5') || lower.includes('sonnet-4.5')) return 98;
  if (lower.includes('opus-4-5') || lower.includes('opus-4.5') || lower.includes('opus-4-1')) return 96;
  if (lower.includes('sonnet-4')) return 94;
  if (lower.includes('haiku-4-5') || lower.includes('haiku-4')) return 90;
  if (lower.includes('opus-4')) return 89;
  if (lower.includes('3-7-sonnet')) return 85;
  if (lower.includes('3-5-sonnet')) return 82;
  if (lower.includes('3-5-haiku')) return 78;
  return 60;
}

export const anthropicAdapter: ProviderDiscoveryAdapter = {
  providerId: 'anthropic',
  providerName: 'Anthropic Claude',

  async discoverModels(creds: AdapterCredentials): Promise<DiscoveryOutcome> {
    const models: DiscoveredModel[] = [];
    const seen = new Set<string>();
    let afterId: string | undefined;

    try {
      for (let page = 0; page < 5; page++) {
        const url = new URL('https://api.anthropic.com/v1/models');
        url.searchParams.set('limit', '100');
        if (afterId) url.searchParams.set('after_id', afterId);

        const res = await fetch(url.toString(), {
          method: 'GET',
          headers: {
            'x-api-key': creds.apiKey,
            'anthropic-version': '2023-06-01',
          },
          signal: AbortSignal.timeout(15000),
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          const classified = classifyProviderError({
            err: errText || `HTTP ${res.status}`,
            status: res.status,
            providerName: 'Anthropic Claude',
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

        const data = (await res.json()) as {
          data?: AnthropicModelEntry[];
          has_more?: boolean;
          last_id?: string;
        };

        for (const entry of data.data || []) {
          const id = entry.id?.trim();
          if (!id || seen.has(id)) continue;
          seen.add(id);

          const evaluation = evaluateAnthropicModel(id);
          models.push({
            id,
            displayName: entry.display_name?.trim() || id,
            description: entry.created_at ? `Released ${entry.created_at.slice(0, 10)}` : '',
            providerId: 'anthropic',
            availability: evaluation.suitable ? 'verification_required' : 'unavailable',
            statusLabel: evaluation.suitable
              ? STATUS_LABELS.verification_required
              : STATUS_LABELS.unavailable,
            statusReason: evaluation.suitable
              ? 'Listed by Anthropic Models API. Verify Messages API access before saving.'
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

        if (!data.has_more || !data.last_id) break;
        afterId = data.last_id;
      }

      models.sort((a, b) => {
        if (a.isSuitableForBriefReady !== b.isSuitableForBriefReady) {
          return a.isSuitableForBriefReady ? -1 : 1;
        }
        return scoreAnthropicModel(b.id) - scoreAnthropicModel(a.id) || a.id.localeCompare(b.id);
      });

      return {
        ok: true,
        errorCode: 'ok',
        message: `Retrieved ${models.filter((m) => m.isSuitableForBriefReady).length} compatible models from Anthropic Claude.`,
        models,
        httpStatus: 200,
      };
    } catch (err) {
      const classified = classifyProviderError({
        err,
        providerName: 'Anthropic Claude',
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

    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': creds.apiKey,
          'anthropic-version': '2023-06-01',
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
          providerName: 'Anthropic Claude',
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
        content?: Array<{ type: string; text?: string }>;
      };
      const text = (data.content || [])
        .filter((part) => part.type === 'text' && part.text)
        .map((part) => part.text!)
        .join('')
        .trim();

      if (!text) {
        return {
          ok: false,
          modelId: cleanId,
          availability: 'connection_failed',
          errorCode: 'provider_api_error',
          message: `Anthropic Claude responded for "${cleanId}", but returned empty text output.`,
          capabilities: existing?.capabilities,
          httpStatus: 502,
        };
      }

      const capabilities = existing?.capabilities ?? evaluateAnthropicModel(cleanId).capabilities;
      return {
        ok: true,
        modelId: cleanId,
        availability: 'available',
        errorCode: 'ok',
        message: `Verified "${cleanId}" via Anthropic Messages API.`,
        capabilities,
        httpStatus: 200,
      };
    } catch (err) {
      const classified = classifyProviderError({
        err,
        providerName: 'Anthropic Claude',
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
