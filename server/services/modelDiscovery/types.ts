import type {
  AiProviderId,
  ConnectionErrorCode,
  DiscoveredModel,
  ModelAvailabilityStatus,
  ModelCapabilityInfo,
} from '../../../shared/types.js';

export interface AdapterCredentials {
  apiKey: string;
  baseUrl?: string;
}

export interface DiscoveryOutcome {
  ok: boolean;
  errorCode: ConnectionErrorCode;
  message: string;
  models: DiscoveredModel[];
  httpStatus: number;
}

export interface ProbeOutcome {
  ok: boolean;
  modelId: string;
  availability: ModelAvailabilityStatus;
  errorCode: ConnectionErrorCode;
  message: string;
  capabilities?: ModelCapabilityInfo;
  httpStatus: number;
}

export interface ProviderDiscoveryAdapter {
  readonly providerId: AiProviderId;
  readonly providerName: string;
  discoverModels(creds: AdapterCredentials): Promise<DiscoveryOutcome>;
  probeModel(creds: AdapterCredentials, modelId: string, existing?: DiscoveredModel): Promise<ProbeOutcome>;
}
