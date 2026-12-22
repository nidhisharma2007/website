export type TabId = 'request' | 'analysis' | 'evidence' | 'clarify' | 'graph' | 'brief';

export type RequirementStatus = 'Confirmed' | 'Unclear' | 'Missing' | 'Excluded';

export type QuestionPriority = 'High' | 'Medium' | 'Low';

export type ImpactArea =
  | 'Scope'
  | 'Budget'
  | 'Timeline'
  | 'Features'
  | 'Technical'
  | 'Design'
  | 'Marketing'
  | 'Operations';

export type SourceType = 'text' | 'voice' | 'audio' | 'document' | 'image';

export interface ProjectSource {
  id: string;
  projectId: string;
  type: SourceType;
  title: string;
  mimeType: string;
  sizeBytes: number;
  originalText: string;
  extractedSummary: string;
  languageDetected: string;
  isClarification: boolean;
  previewDataUrl?: string; // Safe thumbnail preview for image attachments only
  createdAt: string;
}

export interface RolePerspective {
  roleName: string;
  domain: string;
  focusSummary: string;
  keyConcerns: string[];
  alwaysIncluded?: boolean;
}

export interface CrossContextInsight {
  id: string;
  title: string;
  connectedFields: string[];
  explanation: string;
  impact: string;
  riskLevel: 'High' | 'Medium' | 'Low';
}

export interface AttentionItem {
  id: string;
  kind: 'Missing information' | 'Contradiction' | 'Unresolved decision' | 'Critical dependency';
  title: string;
  explanation: string;
  severity: QuestionPriority;
  relatedReqCodes: string[];
}

export interface RequirementItem {
  id: string;
  projectId: string;
  code: string; // Internal linking key only — never displayed in user-facing UI
  title: string;
  description: string;
  category: string;
  perspective: string;
  status: RequirementStatus;
  priority: QuestionPriority;
  statusReason: string;
  sourceId: string | null;
  sourceTitle: string | null;
  sourcePhrase: string | null;
  isAssumption: boolean;
  approved: boolean;
  updatedAt: string;
}

export type RelationshipType =
  | 'depends_on'
  | 'enables'
  | 'impacts'
  | 'conflicts_with'
  | 'shares_data_with';

export interface RequirementRelationship {
  id: string;
  projectId: string;
  sourceReqCode: string; // Internal key
  targetReqCode: string; // Internal key
  type: RelationshipType;
  label: string;
  explanation: string;
  changeImpact: string;
  isConflict: boolean;
  evidenceBasis: 'Source-backed' | 'AI-proposed';
}

export interface ClarificationQuestion {
  id: string;
  projectId: string;
  code: string; // Internal key only — never displayed in user-facing UI
  question: string;
  whyItMatters: string;
  impactArea: ImpactArea;
  priority: QuestionPriority;
  relatedReqCodes: string[];
  status: 'Open' | 'Answered' | 'Dismissed';
  answerText: string | null;
  createdAt: string;
}

export type ProposedChangeAction = 'add' | 'modify' | 'clarify' | 'exclude' | 'status_change';

export interface ProposedChange {
  id: string;
  projectId: string;
  action: ProposedChangeAction;
  targetReqCode: string | null; // Internal key
  targetReqTitle?: string | null; // Natural-language label for UI
  summary: string;
  rationale: string;
  sourceNote: string;
  beforeSnapshot: {
    title?: string;
    description?: string;
    status?: RequirementStatus;
    category?: string;
    priority?: QuestionPriority;
    statusReason?: string;
    sourcePhrase?: string | null;
  } | null;
  afterSnapshot: {
    title: string;
    description: string;
    status: RequirementStatus;
    category: string;
    priority: QuestionPriority;
    perspective?: string;
    statusReason: string;
    sourcePhrase?: string | null;
    isAssumption?: boolean;
  };
  status: 'Pending' | 'Accepted' | 'Rejected';
  createdAt: string;
}

export type BriefSectionKey =
  | 'overview'
  | 'background_problem'
  | 'objectives'
  | 'target_audience'
  | 'scope'
  | 'functional_requirements'
  | 'non_functional_requirements'
  | 'features'
  | 'deliverables'
  | 'technical_requirements'
  | 'dependencies_constraints'
  | 'budget_timeline'
  | 'pending_information';

export interface BriefSection {
  id: string;
  key: BriefSectionKey;
  title: string;
  content: string;
  hasAssumptionsOrPending: boolean;
  updatedAt: string;
}

export interface DeliverableCheckItem {
  id: string;
  label: string;
  reqCode: string | null;
  reqTitle?: string | null;
  checked: boolean;
  perspective: string;
}

export interface ProjectBrief {
  projectId: string;
  title: string;
  generatedAt: string;
  updatedAt: string;
  sections: BriefSection[];
  deliverablesChecklist: DeliverableCheckItem[];
}

export interface ChatAttachmentRef {
  sourceId: string;
  name: string;
  type: SourceType;
  mimeType: string;
  sizeBytes: number;
  previewDataUrl?: string;
}

export interface ChatMessage {
  id: string;
  projectId: string;
  role: 'user' | 'assistant';
  content: string;
  activeTab: TabId;
  channel?: 'request' | 'assistant';
  attachments?: ChatAttachmentRef[];
  proposedChangeIds?: string[];
  referencedReqCodes?: string[];
  language?: string;
  createdAt: string;
}

export interface ProjectComponent {
  id: string;
  name: string;
  whatItDoes: string;
  purpose: string;
  userInputNote: string;
}

export interface ProjectSummaryMeta {
  title: string;
  titleManuallyRenamed?: boolean;
  summary: string;
  understoodNarrative?: string;
  projectComponents?: ProjectComponent[];
  field: string;
  projectNature: string;
  objectives: string[];
  languageProfile: string;
  roles: RolePerspective[];
  crossContextInsights: CrossContextInsight[];
  attentionItems?: AttentionItem[];
  duplicatesConsolidatedNote: string;
  lastAnalyzedAt: string | null;
}

export interface ProjectSummaryRow {
  id: string;
  title: string;
  field: string;
  requirementCount: number;
  confirmedCount: number;
  openQuestionCount: number;
  pendingChangeCount: number;
  hasBrief: boolean;
  updatedAt: string;
  createdAt: string;
}

export interface ProjectState {
  id: string;
  meta: ProjectSummaryMeta;
  sources: ProjectSource[];
  requirements: RequirementItem[];
  relationships: RequirementRelationship[];
  questions: ClarificationQuestion[];
  proposedChanges: ProposedChange[];
  brief: ProjectBrief | null;
  messages: ChatMessage[]; // Shared assistant conversation
  requestMessages?: ChatMessage[]; // Conversational Request tab stream
  createdAt: string;
  updatedAt: string;
}

export type AiProviderId = 'gemini' | 'openai' | 'anthropic' | 'compatible';

export type ModelAvailabilityStatus =
  | 'available'
  | 'unavailable'
  | 'access_restricted'
  | 'connection_failed'
  | 'verification_required';

export type ConnectionErrorCode =
  | 'ok'
  | 'invalid_api_key'
  | 'insufficient_permissions'
  | 'model_unavailable'
  | 'provider_api_error'
  | 'rate_limit'
  | 'network_error'
  | 'missing_api_key'
  | 'key_mismatch'
  | 'invalid_base_url';

export interface ModelCapabilityInfo {
  text: boolean;
  vision: boolean;
  audio: boolean;
  documents: 'native_pdf' | 'extracted_text' | 'none';
  structuredJson: boolean;
  thinking: boolean;
  contextWindow: number | null;
  outputLimit: number | null;
  capabilitySource: 'provider_metadata' | 'verified_spec' | 'unconfirmed';
}

export interface DiscoveredModel {
  id: string;
  displayName: string;
  description: string;
  providerId: AiProviderId;
  availability: ModelAvailabilityStatus;
  statusLabel: string;
  statusReason: string;
  isSelectable: boolean;
  isSuitableForBriefReady: boolean;
  suitabilityNote: string;
  requiredOperationVerified: boolean;
  capabilities: ModelCapabilityInfo;
  lastVerifiedAt: string | null;
  verificationMethod: 'api_probe' | 'discovery_only' | 'filtered_out';
  errorCode?: ConnectionErrorCode;
}

export interface ModalityRoutingStatus {
  text: { supported: boolean; label: string; detail: string };
  vision: { supported: boolean; label: string; detail: string };
  audio: {
    supported: boolean;
    mode: 'native_model' | 'gemini_transcription_service' | 'unavailable';
    label: string;
    detail: string;
  };
  documents: {
    supported: boolean;
    mode: 'native_and_extracted' | 'extracted_text';
    label: string;
    detail: string;
  };
}

export interface AiProviderDefinition {
  id: AiProviderId;
  name: string;
  description: string;
  allowCustomModel: boolean;
  requiresBaseUrl: boolean;
  defaultBaseUrl: string;
  keyHint: string;
  isConfiguredViaServerEnv: boolean;
  discoverySupported: boolean;
  documentationNote: string;
}

export interface AiSettingsStatus {
  configured: boolean;
  source: 'user' | 'server_env' | 'none';
  providerId: AiProviderId;
  providerName: string;
  model: string;
  selectedModelDisplayName: string | null;
  selectedModelStatus: ModelAvailabilityStatus;
  selectedModelReason: string | null;
  selectedModelCapabilities: ModelCapabilityInfo | null;
  selectedModelUnavailableWarning: string | null;
  baseUrl: string;
  maskedKey: string | null;
  hasSavedKey: boolean;
  lastTestStatus: 'untested' | 'ok' | 'error';
  lastTestErrorCode: ConnectionErrorCode | null;
  lastTestMessage: string | null;
  lastTestedAt: string | null;
  lastDiscoveryAt: string | null;
  lastDiscoveryStatus: 'never' | 'ok' | 'error';
  lastDiscoveryMessage: string | null;
  lastDiscoveryErrorCode: ConnectionErrorCode | null;
  verifiedModelCount: number;
  discoveredModels: DiscoveredModel[];
  modalitySupport: ModalityRoutingStatus;
  needsReentry: boolean;
}

export interface ModelDiscoveryResult {
  ok: boolean;
  providerId: AiProviderId;
  providerName: string;
  errorCode: ConnectionErrorCode;
  message: string;
  checkedAt: string;
  models: DiscoveredModel[];
  selectedModel: string;
  selectedModelStatus: ModelAvailabilityStatus;
  selectedModelWarning: string | null;
  verifiedCount: number;
  unverifiedCount: number;
  unavailableCount: number;
  modalitySupport: ModalityRoutingStatus;
}

export interface ModelVerifyResult {
  ok: boolean;
  errorCode: ConnectionErrorCode;
  message: string;
  checkedAt: string;
  model: DiscoveredModel;
  modalitySupport: ModalityRoutingStatus;
}

export interface ConnectionTestResult {
  ok: boolean;
  errorCode: ConnectionErrorCode;
  statusLabel: string;
  message: string;
  providerName: string;
  model: string;
  modelStatus: ModelAvailabilityStatus;
  testedAt: string;
  capabilities: ModelCapabilityInfo | null;
  modalitySupport: ModalityRoutingStatus;
}


