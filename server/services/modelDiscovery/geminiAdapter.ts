import type { DiscoveredModel, ModelCapabilityInfo } from '../../../shared/types.js';
import { classifyProviderError, STATUS_LABELS } from '../providerRegistry.js';
import type {
  AdapterCredentials,
  DiscoveryOutcome,
  ProbeOutcome,
  ProviderDiscoveryAdapter,
} from './types.js';

interface GeminiModelEntry {
  name?: string;
  baseModelId?: string;
  displayName?: string;
  description?: string;
  supportedGenerationMethods?: string[];
  inputTokenLimit?: number;
  outputTokenLimit?: number;
  thinking?: boolean;
}

const DEPRECATED_OR_RETIRING_GEMINI_IDS = new Set([
  'gemini-1.0-pro',
  'gemini-1.0-pro-001',
  'gemini-1.0-pro-002',
  'gemini-1.0-pro-vision',
  'gemini-1.5-flash',
  'gemini-1.5-flash-latest',
  'gemini-1.5-flash-001',
  'gemini-1.5-flash-002',
  'gemini-1.5-flash-8b',
  'gemini-1.5-pro',
  'gemini-1.5-pro-latest',
  'gemini-1.5-pro-001',
  'gemini-1.5-pro-002',
  'gemini-pro',
  'gemini-pro-vision',
  'gemini-2.0-flash',
  'gemini-2.0-flash-001',
  'gemini-2.0-flash-exp',
  'gemini-2.0-flash-lite',
  'gemini-2.0-flash-lite-001',
  'gemini-2.0-pro',
  'gemini-2.0-pro-exp',
  'gemini-2.0-flash-thinking',
  'gemini-2.0-flash-thinking-exp',
  'lyria-realtime-exp',
]);

function normalizeGeminiModelId(rawName: string): string {
  return rawName.trim().replace(/^models\//, '');
}

function isDeprecatedGeminiId(id: string): boolean {
  const lower = id.toLowerCase();
  if (DEPRECATED_OR_RETIRING_GEMINI_IDS.has(lower)) return true;
  if (/^gemini-1\./.test(lower)) return true;
  if (/^gemini-2\.0-/.test(lower)) return true;
  if (lower === 'gemini-pro' || lower === 'gemini-pro-vision') return true;
  return false;
}

function evaluateGeminiSuitability(entry: GeminiModelEntry, id: string): {
  suitable: boolean;
  note: string;
  capabilities: ModelCapabilityInfo;
} {
  const lower = id.toLowerCase();
  const methods = entry.supportedGenerationMethods || [];
  const hasGenerate =
    methods.includes('generateContent') ||
    methods.includes('streamGenerateContent') ||
    methods.includes('generateAnswer') ||
    methods.length === 0;

  const isEmbedding = /embedding|aqa|text-bison|chat-bison/.test(lower);
  const isImageGen = /imagen|-image\b|nano-banana/.test(lower);
  const isVideoGen = /veo|omni-|genie/.test(lower);
  const isMusicGen = /lyria/.test(lower);
  const isTtsOnly = /-tts\b/.test(lower);
  const isLiveOnly = /-live\b|-live-/.test(lower);
  const isTranscribeOnly = /transcribe/.test(lower);
  const isDecisionOnly = /decision/.test(lower);
  const isRobotics = /robotics/.test(lower);

  const isGeminiFamily = lower.startsWith('gemini-') || lower.startsWith('learnlm-');
  const isGemma = lower.startsWith('gemma-');

  const supportsAudioInput =
    isGeminiFamily && !isEmbedding && !isImageGen && !isVideoGen && !isMusicGen && !isTtsOnly && !isDecisionOnly;
  const supportsVisionInput =
    (isGeminiFamily || lower.includes('vision')) &&
    !isEmbedding &&
    !isTtsOnly &&
    !isMusicGen &&
    !isTranscribeOnly &&
    !isDecisionOnly;
  const supportsNativePdf =
    isGeminiFamily &&
    !isEmbedding &&
    !isImageGen &&
    !isVideoGen &&
    !isMusicGen &&
    !isTtsOnly &&
    !isTranscribeOnly &&
    !isLiveOnly &&
    !isDecisionOnly;

  const baseCaps: ModelCapabilityInfo = {
    text: !isEmbedding && !isImageGen && !isVideoGen && !isMusicGen && !isTtsOnly && !isTranscribeOnly,
    vision: supportsVisionInput,
    audio: supportsAudioInput || isTranscribeOnly,
    documents: supportsNativePdf ? 'native_pdf' : 'extracted_text',
    structuredJson:
      isGeminiFamily &&
      !isEmbedding &&
      !isImageGen &&
      !isVideoGen &&
      !isMusicGen &&
      !isTtsOnly &&
      !isTranscribeOnly &&
      !isLiveOnly &&
      !isDecisionOnly,
    thinking: Boolean(entry.thinking || /helium|neon|argon|carbon|hydrogen|2\.5|3\.|thinking/.test(lower)),
    contextWindow: typeof entry.inputTokenLimit === 'number' ? entry.inputTokenLimit : null,
    outputLimit: typeof entry.outputTokenLimit === 'number' ? entry.outputTokenLimit : null,
    capabilitySource: 'provider_metadata',
  };

  if (isDeprecatedGeminiId(id)) {
    return {
      suitable: false,
      note: 'Deprecated or retiring Gemini model — excluded from selectable choices.',
      capabilities: baseCaps,
    };
  }
  if (isEmbedding) {
    return {
      suitable: false,
      note: 'Embedding/retrieval model — does not support conversational project analysis.',
      capabilities: { ...baseCaps, text: false, vision: false, audio: false, documents: 'none', structuredJson: false },
    };
  }
  if (isImageGen || isVideoGen || isMusicGen) {
    return {
      suitable: false,
      note: 'Media generation model — not suitable for text requirement compilation.',
      capabilities: { ...baseCaps, text: false, documents: 'none', structuredJson: false },
    };
  }
  if (isTtsOnly) {
    return {
      suitable: false,
      note: 'Text-to-speech model — not suitable for project requirement analysis.',
      capabilities: { ...baseCaps, text: false, vision: false, documents: 'none', structuredJson: false },
    };
  }
  if (isTranscribeOnly) {
    return {
      suitable: false,
      note: 'Dedicated audio transcription model — used automatically for voice input when available.',
      capabilities: { ...baseCaps, text: false, vision: false, audio: true, documents: 'none', structuredJson: false },
    };
  }
  if (isLiveOnly) {
    return {
      suitable: false,
      note: 'Real-time Live API streaming model — not compatible with request/response brief compilation.',
      capabilities: { ...baseCaps, structuredJson: false },
    };
  }
  if (isDecisionOnly || isRobotics) {
    return {
      suitable: false,
      note: 'Specialized model — not designed for general BriefReady requirement analysis.',
      capabilities: { ...baseCaps, structuredJson: false },
    };
  }
  if (!hasGenerate && !isGemma) {
    return {
      suitable: false,
      note: 'Does not advertise content generation support.',
      capabilities: baseCaps,
    };
  }

  return {
    suitable: true,
    note: isGemma
      ? 'Text generation model — verify availability and JSON output support.'
      : 'Suitable for BriefReady text, structured analysis, and multimodal inputs.',
    capabilities: baseCaps,
  };
}

function scoreGeminiModel(model: DiscoveredModel): number {
  const id = model.id.toLowerCase();
  if (id === 'gemini-3.5-flash-lite') return 100;
  if (id === 'gemini-4-hydrogen') return 98;
  if (id === 'gemini-3.8-flash') return 96;
  if (id === 'gemini-3.7-flash') return 94;
  if (id === 'gemini-3.6-flash') return 92;
  if (id === 'gemini-3.5-flash') return 90;
  if (id === 'gemini-helium') return 88;
  if (id === 'gemini-4-helium') return 87;
  if (id === 'gemini-4-neon') return 85;
  if (id === 'gemini-4-argon') return 83;
  if (id === 'gemini-4-carbon') return 81;
  if (id.includes('3.1-flash-lite') && !id.includes('preview')) return 79;
  if (id.includes('2.5-flash-lite')) return 76;
  if (id.includes('2.5-flash') && !id.includes('lite') && !id.includes('preview')) return 74;
  if (id.includes('2.5-pro') && !id.includes('preview')) return 72;
  if (id.startsWith('gemini-3')) return 70;
  if (id.startsWith('gemini-2.5')) return 65;
  if (id.startsWith('gemini-')) return 55;
  return 35;
}

export const geminiAdapter: ProviderDiscoveryAdapter = {
  providerId: 'gemini',
  providerName: 'Google Gemini',

  async discoverModels(creds: AdapterCredentials): Promise<DiscoveryOutcome> {
    const models: DiscoveredModel[] = [];
    const seenIds = new Set<string>();
    let pageToken: string | undefined;

    try {
      for (let page = 0; page < 5; page++) {
        const url = new URL('https://generativelanguage.googleapis.com/v1beta/models');
        url.searchParams.set('pageSize', '200');
        if (pageToken) url.searchParams.set('pageToken', pageToken);

        const res = await fetch(url.toString(), {
          method: 'GET',
          headers: {
            'x-goog-api-key': creds.apiKey,
            'User-Agent': 'aistudio-build',
          },
          signal: AbortSignal.timeout(15000),
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          const classified = classifyProviderError({
            err: errText || `HTTP ${res.status}`,
            status: res.status,
            providerName: 'Google Gemini',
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
          models?: GeminiModelEntry[];
          nextPageToken?: string;
        };

        for (const entry of data.models || []) {
          if (!entry.name) continue;
          const id = normalizeGeminiModelId(entry.name);
          if (!id || seenIds.has(id)) continue;
          seenIds.add(id);

          const evaluation = evaluateGeminiSuitability(entry, id);
          models.push({
            id,
            displayName: entry.displayName?.trim() || id,
            description: entry.description?.trim() || '',
            providerId: 'gemini',
            availability: evaluation.suitable ? 'verification_required' : 'unavailable',
            statusLabel: evaluation.suitable
              ? STATUS_LABELS.verification_required
              : STATUS_LABELS.unavailable,
            statusReason: evaluation.suitable
              ? 'Listed by Google Gemini API. Verify access before using.'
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

        if (!data.nextPageToken) break;
        pageToken = data.nextPageToken;
      }

      models.sort((a, b) => {
        if (a.isSuitableForBriefReady !== b.isSuitableForBriefReady) {
          return a.isSuitableForBriefReady ? -1 : 1;
        }
        return scoreGeminiModel(b) - scoreGeminiModel(a) || a.id.localeCompare(b.id);
      });

      return {
        ok: true,
        errorCode: 'ok',
        message: `Retrieved ${models.filter((m) => m.isSuitableForBriefReady).length} compatible models from Google Gemini.`,
        models,
        httpStatus: 200,
      };
    } catch (err) {
      const classified = classifyProviderError({
        err,
        providerName: 'Google Gemini',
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
    const cleanId = normalizeGeminiModelId(modelId);
    if (isDeprecatedGeminiId(cleanId)) {
      return {
        ok: false,
        modelId: cleanId,
        availability: 'unavailable',
        errorCode: 'model_unavailable',
        message: `Model "${cleanId}" is deprecated or retiring and is no longer supported.`,
        httpStatus: 400,
      };
    }

    try {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': creds.apiKey,
          'User-Agent': 'aistudio-build',
        },
        body: JSON.stringify({
          model: cleanId,
          input: 'Reply with exactly the word OK.',
          store: false,
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const classified = classifyProviderError({
          err: errText || `HTTP ${res.status}`,
          status: res.status,
          providerName: 'Google Gemini',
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
        output_text?: string;
        steps?: Array<{
          type?: string;
          content?: Array<{ type?: string; text?: string }>;
        }>;
      };

      const stepText = (data.steps || [])
        .filter((s) => s.type === 'model_output')
        .flatMap((s) => s.content || [])
        .filter((c) => c.type === 'text' && c.text)
        .map((c) => c.text!)
        .join('')
        .trim();
      const text = data.output_text?.trim() || stepText;

      if (!text) {
        return {
          ok: false,
          modelId: cleanId,
          availability: 'connection_failed',
          errorCode: 'provider_api_error',
          message: `Google Gemini responded for "${cleanId}", but returned empty text output.`,
          capabilities: existing?.capabilities,
          httpStatus: 502,
        };
      }

      const capabilities: ModelCapabilityInfo = existing?.capabilities ?? {
        text: true,
        vision: true,
        audio: true,
        documents: 'native_pdf',
        structuredJson: true,
        thinking: /helium|neon|argon|carbon|hydrogen|2\.5|3\./i.test(cleanId),
        contextWindow: null,
        outputLimit: null,
        capabilitySource: 'verified_spec',
      };

      return {
        ok: true,
        modelId: cleanId,
        availability: 'available',
        errorCode: 'ok',
        message: `Verified "${cleanId}" via Google Gemini Interactions API.`,
        capabilities,
        httpStatus: 200,
      };
    } catch (err) {
      const classified = classifyProviderError({
        err,
        providerName: 'Google Gemini',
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
