import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
  Trash2,
  RefreshCw,
  ShieldCheck,
  PlugZap,
  Save,
  ChevronDown,
  ChevronRight,
  FileText,
  Image as ImageIcon,
  Mic,
  MessageSquare,
  Lock,
  Ban,
  Search,
  Sparkles,
} from 'lucide-react';
import type {
  AiProviderDefinition,
  AiSettingsStatus,
  ConnectionErrorCode,
  ConnectionTestResult,
  DiscoveredModel,
  ModalityRoutingStatus,
  ModelAvailabilityStatus,
  ModelCapabilityInfo,
} from '../../shared/types';
import { api } from '../lib/api';

interface AiSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onStatusChange: (status: AiSettingsStatus) => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

const STATUS_META: Record<
  ModelAvailabilityStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  available: {
    label: 'Available',
    badgeClass: 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]',
    dotClass: 'bg-[#10B981]',
  },
  unavailable: {
    label: 'Unavailable',
    badgeClass: 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]',
    dotClass: 'bg-[#EF4444]',
  },
  access_restricted: {
    label: 'Access restricted',
    badgeClass: 'bg-[#FFF7ED] border-[#FED7AA] text-[#C2410C]',
    dotClass: 'bg-[#F97316]',
  },
  connection_failed: {
    label: 'Connection failed',
    badgeClass: 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]',
    dotClass: 'bg-[#EF4444]',
  },
  verification_required: {
    label: 'Verification required',
    badgeClass: 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]',
    dotClass: 'bg-[#F59E0B]',
  },
};

function CapabilityBadge({ label, supported }: { label: string; supported: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium ${
        supported
          ? 'bg-[#F0F9FF] border-[#BAE6FD] text-[#0369A1]'
          : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#94A3B8] line-through'
      }`}
    >
      {label}
    </span>
  );
}

function StatusTag({ status }: { status: ModelAvailabilityStatus }) {
  const meta = STATUS_META[status] ?? STATUS_META.verification_required;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
      <span>{meta.label}</span>
    </span>
  );
}

function formatContextWindow(tokens: number | null): string | null {
  if (!tokens || tokens <= 0) return null;
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(tokens % 1_000_000 === 0 ? 0 : 1)}M ctx`;
  if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}K ctx`;
  return `${tokens} ctx`;
}

export function AiSettingsModal({
  open,
  onClose,
  onStatusChange,
  onNotice,
  onError,
}: AiSettingsModalProps) {
  const [providers, setProviders] = useState<AiProviderDefinition[]>([]);
  const [status, setStatus] = useState<AiSettingsStatus | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const [providerId, setProviderId] = useState<string>('gemini');
  const [model, setModel] = useState<string>('');
  const [baseUrl, setBaseUrl] = useState<string>('');
  const [apiKeyDraft, setApiKeyDraft] = useState<string>('');
  const [showKey, setShowKey] = useState(false);
  const [isReplacingKey, setIsReplacingKey] = useState(false);

  const [discoveredModels, setDiscoveredModels] = useState<DiscoveredModel[]>([]);
  const [lastDiscoveryAt, setLastDiscoveryAt] = useState<string | null>(null);
  const [discoveryNotice, setDiscoveryNotice] = useState<{
    ok: boolean;
    message: string;
    errorCode: ConnectionErrorCode;
    checkedAt: string;
  } | null>(null);
  const [selectedModelWarning, setSelectedModelWarning] = useState<string | null>(null);
  const [modalitySupport, setModalitySupport] = useState<ModalityRoutingStatus | null>(null);
  const [modelFilter, setModelFilter] = useState('');
  const [customModelDraft, setCustomModelDraft] = useState('');
  const [showOtherModels, setShowOtherModels] = useState(false);
  const [showUnavailableModels, setShowUnavailableModels] = useState(false);

  const [isRefreshingModels, setIsRefreshingModels] = useState(false);
  const [verifyingModelId, setVerifyingModelId] = useState<string | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setIsLoading(true);
    setTestResult(null);
    setDiscoveryNotice(null);
    setApiKeyDraft('');
    setShowKey(false);
    setIsReplacingKey(false);
    setCustomModelDraft('');
    setModelFilter('');
    setShowOtherModels(false);
    setShowUnavailableModels(false);

    api
      .getAiSettings()
      .then((res) => {
        if (!active) return;
        setProviders(res.providers);
        setStatus(res.status);
        setProviderId(res.status.providerId);
        setModel(res.status.model);
        setBaseUrl(res.status.baseUrl || '');
        setDiscoveredModels(res.status.discoveredModels || []);
        setLastDiscoveryAt(res.status.lastDiscoveryAt);
        setSelectedModelWarning(res.status.selectedModelUnavailableWarning);
        setModalitySupport(res.status.modalitySupport);
        onStatusChange(res.status);
      })
      .catch((err) => {
        if (active) onError(err instanceof Error ? err.message : 'Could not load AI settings.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, onError, onStatusChange]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, open]);

  const activeProvider = useMemo(
    () => providers.find((p) => p.id === providerId) ?? providers[0] ?? null,
    [providerId, providers]
  );

  const isSelectedProviderSaved = Boolean(status && status.providerId === providerId);
  const hasSavedKeyForSelectedProvider = Boolean(status?.hasSavedKey && isSelectedProviderSaved);
  const hasServerEnvForSelectedProvider = Boolean(activeProvider?.isConfiguredViaServerEnv);
  const hasUsableCredential =
    Boolean(apiKeyDraft.trim()) || hasSavedKeyForSelectedProvider || hasServerEnvForSelectedProvider;

  const filteredQuery = modelFilter.trim().toLowerCase();

  const availableModels = useMemo(
    () =>
      discoveredModels.filter(
        (m) =>
          m.providerId === providerId &&
          m.availability === 'available' &&
          m.isSelectable &&
          (!filteredQuery ||
            m.id.toLowerCase().includes(filteredQuery) ||
            m.displayName.toLowerCase().includes(filteredQuery))
      ),
    [discoveredModels, providerId, filteredQuery]
  );

  const unverifiedModels = useMemo(
    () =>
      discoveredModels.filter(
        (m) =>
          m.providerId === providerId &&
          m.availability === 'verification_required' &&
          m.isSuitableForBriefReady &&
          (!filteredQuery ||
            m.id.toLowerCase().includes(filteredQuery) ||
            m.displayName.toLowerCase().includes(filteredQuery))
      ),
    [discoveredModels, providerId, filteredQuery]
  );

  const unavailableModels = useMemo(
    () =>
      discoveredModels.filter(
        (m) =>
          m.providerId === providerId &&
          (m.availability === 'unavailable' ||
            m.availability === 'access_restricted' ||
            m.availability === 'connection_failed') &&
          (!filteredQuery ||
            m.id.toLowerCase().includes(filteredQuery) ||
            m.displayName.toLowerCase().includes(filteredQuery))
      ),
    [discoveredModels, providerId, filteredQuery]
  );

  const selectedModelRecord = useMemo(
    () => discoveredModels.find((m) => m.providerId === providerId && m.id === model) ?? null,
    [discoveredModels, providerId, model]
  );

  const selectedModelStatus: ModelAvailabilityStatus = useMemo(() => {
    if (testResult && testResult.model === model) return testResult.modelStatus;
    if (selectedModelRecord) return selectedModelRecord.availability;
    if (isSelectedProviderSaved && status?.model === model) return status.selectedModelStatus;
    return 'verification_required';
  }, [testResult, model, selectedModelRecord, isSelectedProviderSaved, status]);

  const selectedCapabilities: ModelCapabilityInfo | null =
    (testResult && testResult.model === model ? testResult.capabilities : null) ??
    selectedModelRecord?.capabilities ??
    (isSelectedProviderSaved && status?.model === model ? status.selectedModelCapabilities : null);

  if (!open) return null;

  function handleSelectProvider(nextId: string) {
    if (nextId === providerId) return;
    setProviderId(nextId);
    setTestResult(null);
    setDiscoveryNotice(null);
    setApiKeyDraft('');
    setIsReplacingKey(false);
    setCustomModelDraft('');
    setModelFilter('');
    setShowOtherModels(false);
    setShowUnavailableModels(false);

    const def = providers.find((p) => p.id === nextId);
    if (status && status.providerId === nextId) {
      setModel(status.model);
      setBaseUrl(status.baseUrl || def?.defaultBaseUrl || '');
      setDiscoveredModels(status.discoveredModels || []);
      setLastDiscoveryAt(status.lastDiscoveryAt);
      setSelectedModelWarning(status.selectedModelUnavailableWarning);
      setModalitySupport(status.modalitySupport);
    } else {
      setModel('');
      setBaseUrl(def?.defaultBaseUrl || '');
      setDiscoveredModels([]);
      setLastDiscoveryAt(null);
      setSelectedModelWarning(null);
      setModalitySupport(null);
    }
  }

  function handleSelectVerifiedModel(nextModelId: string) {
    setModel(nextModelId);
    setSelectedModelWarning(null);
    setTestResult(null);
  }

  async function handleRefreshModels() {
    if (!activeProvider) return;
    setIsRefreshingModels(true);
    setDiscoveryNotice(null);
    setSelectedModelWarning(null);
    try {
      const res = await api.refreshAiModels({
        providerId: activeProvider.id,
        baseUrl: activeProvider.requiresBaseUrl ? baseUrl.trim() : undefined,
        apiKey: apiKeyDraft.trim() || undefined,
        selectedModel: model.trim() || undefined,
        maxProbes: 5,
      });

      setDiscoveryNotice({
        ok: res.ok,
        message: res.message,
        errorCode: res.errorCode,
        checkedAt: res.checkedAt,
      });
      setLastDiscoveryAt(res.checkedAt);
      setModalitySupport(res.modalitySupport);

      if (res.models.length > 0) {
        setDiscoveredModels(res.models);
        // Expand unverified list automatically if none were verified yet so user can pick one to verify
        if (res.verifiedCount === 0 && res.unverifiedCount > 0) {
          setShowOtherModels(true);
        }
      }

      if (res.selectedModelWarning) {
        setSelectedModelWarning(res.selectedModelWarning);
      }

      // Sync persisted status when using saved/env credentials
      if (!apiKeyDraft.trim() && isSelectedProviderSaved) {
        const refreshed = await api.getAiSettings();
        setStatus(refreshed.status);
        setProviders(refreshed.providers);
        onStatusChange(refreshed.status);
      }
    } catch (err) {
      setDiscoveryNotice({
        ok: false,
        message: err instanceof Error ? err.message : 'Model discovery failed.',
        errorCode: 'network_error',
        checkedAt: new Date().toISOString(),
      });
    } finally {
      setIsRefreshingModels(false);
    }
  }

  async function handleVerifyModel(targetModelId: string, selectIfVerified = false) {
    if (!activeProvider || !targetModelId.trim()) return;
    const cleanId = targetModelId.trim();
    setVerifyingModelId(cleanId);
    try {
      const res = await api.verifyAiModel({
        providerId: activeProvider.id,
        modelId: cleanId,
        baseUrl: activeProvider.requiresBaseUrl ? baseUrl.trim() : undefined,
        apiKey: apiKeyDraft.trim() || undefined,
      });

      setDiscoveredModels((prev) => {
        const idx = prev.findIndex((m) => m.id === res.model.id && m.providerId === res.model.providerId);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = res.model;
          return next;
        }
        return [res.model, ...prev];
      });

      if (res.ok && selectIfVerified) {
        setModel(res.model.id);
        setSelectedModelWarning(null);
        setModalitySupport(res.modalitySupport);
        setCustomModelDraft('');
        onNotice(`Verified and selected "${res.model.displayName}".`);
      } else if (res.ok) {
        if (model === res.model.id) {
          setSelectedModelWarning(null);
          setModalitySupport(res.modalitySupport);
        }
        onNotice(`"${res.model.displayName}" is available and ready to use.`);
      } else {
        if (model === res.model.id) {
          setSelectedModelWarning(res.message);
          setModalitySupport(res.modalitySupport);
        }
        onError(res.message);
      }

      if (!apiKeyDraft.trim() && isSelectedProviderSaved) {
        const refreshed = await api.getAiSettings();
        setStatus(refreshed.status);
        setProviders(refreshed.providers);
        onStatusChange(refreshed.status);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Model verification failed.');
    } finally {
      setVerifyingModelId(null);
    }
  }

  async function handleTestConnection() {
    if (!activeProvider) return;
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await api.testAiConnection({
        providerId: activeProvider.id,
        model: model.trim(),
        baseUrl: activeProvider.requiresBaseUrl ? baseUrl.trim() : undefined,
        apiKey: apiKeyDraft.trim() || undefined,
      });
      setTestResult(res);
      setModalitySupport(res.modalitySupport);

      if (res.model) {
        setDiscoveredModels((prev) => {
          const idx = prev.findIndex((m) => m.id === res.model && m.providerId === activeProvider.id);
          if (idx >= 0) {
            const next = [...prev];
            next[idx] = {
              ...next[idx],
              availability: res.modelStatus,
              statusLabel: STATUS_META[res.modelStatus].label,
              statusReason: res.message,
              isSelectable: res.ok && next[idx].isSuitableForBriefReady,
              requiredOperationVerified: res.ok,
              lastVerifiedAt: res.testedAt,
              verificationMethod: 'api_probe',
              errorCode: res.errorCode,
              ...(res.capabilities ? { capabilities: res.capabilities } : {}),
            };
            return next;
          }
          if (res.capabilities) {
            return [
              {
                id: res.model,
                displayName: res.model,
                description: '',
                providerId: activeProvider.id,
                availability: res.modelStatus,
                statusLabel: STATUS_META[res.modelStatus].label,
                statusReason: res.message,
                isSelectable: res.ok,
                isSuitableForBriefReady: true,
                suitabilityNote: res.ok ? 'Verified via live connection test.' : res.message,
                requiredOperationVerified: res.ok,
                capabilities: res.capabilities,
                lastVerifiedAt: res.testedAt,
                verificationMethod: 'api_probe',
                errorCode: res.errorCode,
              },
              ...prev,
            ];
          }
          return prev;
        });
      }

      if (res.ok) {
        setSelectedModelWarning(null);
      } else if (res.model) {
        setSelectedModelWarning(res.message);
      }

      if (!apiKeyDraft.trim() && isSelectedProviderSaved) {
        const refreshed = await api.getAiSettings();
        setStatus(refreshed.status);
        setProviders(refreshed.providers);
        onStatusChange(refreshed.status);
      }
    } catch (err) {
      setTestResult({
        ok: false,
        errorCode: 'network_error',
        statusLabel: 'Network or service error',
        message: err instanceof Error ? err.message : 'Connection test failed.',
        providerName: activeProvider.name,
        model: model.trim(),
        modelStatus: 'connection_failed',
        testedAt: new Date().toISOString(),
        capabilities: null,
        modalitySupport:
          modalitySupport ?? {
            text: { supported: false, label: 'Connection failed', detail: 'Unable to reach provider.' },
            vision: { supported: false, label: 'Unavailable', detail: 'Verify connection first.' },
            audio: { supported: false, mode: 'unavailable', label: 'Unavailable', detail: 'Verify connection first.' },
            documents: { supported: false, mode: 'extracted_text', label: 'Server extraction', detail: 'Documents are extracted server-side.' },
          },
      });
    } finally {
      setIsTesting(false);
    }
  }

  async function handleSave() {
    if (!activeProvider) return;
    setIsSaving(true);
    try {
      const res = await api.saveAiSettings({
        providerId: activeProvider.id,
        model: model.trim(),
        baseUrl: activeProvider.requiresBaseUrl ? baseUrl.trim() : undefined,
        apiKey: apiKeyDraft.trim() || undefined,
        discoveredModels: discoveredModels.filter((m) => m.providerId === activeProvider.id),
        discoveryMeta: discoveryNotice
          ? {
              status: discoveryNotice.ok ? 'ok' : 'error',
              message: discoveryNotice.message,
              checkedAt: discoveryNotice.checkedAt,
              errorCode: discoveryNotice.errorCode,
            }
          : undefined,
        testResult: testResult
          ? {
              status: testResult.ok ? 'ok' : 'error',
              errorCode: testResult.errorCode,
              modelStatus: testResult.modelStatus,
              message: testResult.message,
              testedAt: testResult.testedAt,
            }
          : undefined,
      });
      setProviders(res.providers);
      setStatus(res.status);
      setDiscoveredModels(res.status.discoveredModels || []);
      setLastDiscoveryAt(res.status.lastDiscoveryAt);
      setSelectedModelWarning(res.status.selectedModelUnavailableWarning);
      setModalitySupport(res.status.modalitySupport);
      onStatusChange(res.status);
      setApiKeyDraft('');
      setShowKey(false);
      setIsReplacingKey(false);
      onNotice(`Saved ${res.status.providerName} configuration.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not save AI configuration.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRemoveKey() {
    setIsRemoving(true);
    try {
      const res = await api.removeAiKey();
      setProviders(res.providers);
      setStatus(res.status);
      setDiscoveredModels(res.status.discoveredModels || []);
      setLastDiscoveryAt(res.status.lastDiscoveryAt);
      setSelectedModelWarning(res.status.selectedModelUnavailableWarning);
      setModalitySupport(res.status.modalitySupport);
      setModel(res.status.model);
      onStatusChange(res.status);
      setApiKeyDraft('');
      setTestResult(null);
      setDiscoveryNotice(null);
      setIsReplacingKey(false);
      onNotice('Saved API key removed.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not remove saved key.');
    } finally {
      setIsRemoving(false);
    }
  }

  const showKeyInput =
    isReplacingKey ||
    (!hasSavedKeyForSelectedProvider && !hasServerEnvForSelectedProvider) ||
    Boolean(apiKeyDraft);

  const displayedStatus = testResult
    ? {
        kind: testResult.ok ? ('ok' as const) : ('error' as const),
        title: testResult.statusLabel,
        message: testResult.message,
        time: testResult.testedAt,
      }
    : isSelectedProviderSaved && status?.needsReentry
      ? {
          kind: 'warn' as const,
          title: 'Key re-entry required',
          message:
            status.lastTestMessage || 'Please re-enter your API key to reconnect this provider.',
          time: status.lastTestedAt,
        }
      : isSelectedProviderSaved && status?.lastTestStatus === 'ok'
        ? {
            kind: 'ok' as const,
            title: 'Connection successful',
            message: status.lastTestMessage || `Verified with ${status.providerName}.`,
            time: status.lastTestedAt,
          }
        : isSelectedProviderSaved && status?.lastTestStatus === 'error'
          ? {
              kind: 'error' as const,
              title: status.lastTestErrorCode === 'rate_limit'
                ? 'Rate limit reached'
                : status.lastTestErrorCode === 'invalid_api_key'
                  ? 'Invalid API key'
                  : status.lastTestErrorCode === 'insufficient_permissions'
                    ? 'Insufficient permissions'
                    : status.lastTestErrorCode === 'model_unavailable'
                      ? 'Model unavailable'
                      : 'Connection failed',
              message: status.lastTestMessage || 'Last verification check failed.',
              time: status.lastTestedAt,
            }
          : hasUsableCredential
            ? {
                kind: 'ready' as const,
                title: 'Verification required',
                message:
                  'Click Refresh Models to discover live accessible models, then Test Connection to verify the selected model.',
                time: null,
              }
            : {
                kind: 'warn' as const,
                title: 'Not configured',
                message: `Enter an API key for ${activeProvider?.name || 'this provider'} to discover available models and verify access.`,
                time: null,
              };

  const activeContextLabel = formatContextWindow(selectedCapabilities?.contextWindow ?? null);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#061320]/60 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="AI and API Configuration"
    >
      <div
        className="bg-white rounded-2xl border border-[#E6EAF0] shadow-2xl max-w-[740px] w-full max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#EEF1F6] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-[18px] font-bold text-[#0F172A] tracking-tight">
              AI &amp; API Configuration
            </h2>
            <p className="text-[13px] text-[#64748B]">
              Dynamically discover and verify accessible models directly from your provider.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9]"
            aria-label="Close Settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto panel-scroll p-6 space-y-6">
          {isLoading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-[13.5px] text-[#64748B]">
              <Loader2 className="w-4 h-4 animate-spin text-[#0284C7]" />
              <span>Loading provider settings...</span>
            </div>
          ) : (
            <>
              {/* 1. AI Provider */}
              <section className="space-y-3">
                <div>
                  <h3 className="text-[13.5px] font-bold text-[#0F172A]">1. AI Provider</h3>
                  <p className="text-[12.5px] text-[#64748B]">
                    Provider-specific discovery runs on the server and checks actual account access.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {providers.map((p) => {
                    const selected = p.id === providerId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectProvider(p.id)}
                        className={`text-left p-3.5 rounded-xl border transition-all ${
                          selected
                            ? 'border-[#0284C7] bg-[#F0F9FF] ring-1 ring-[#0284C7]/20'
                            : 'border-[#E6EAF0] bg-white hover:border-[#CBD5E1]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13.5px] font-semibold text-[#0F172A]">
                            {p.name}
                          </span>
                          {p.isConfiguredViaServerEnv && (
                            <span className="text-[10.5px] font-semibold text-[#047857]">
                              Server ready
                            </span>
                          )}
                        </div>
                        <p className="text-[11.5px] text-[#64748B] leading-snug mt-1">
                          {p.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 2. API Credentials */}
              <section className="space-y-3 pt-4 border-t border-[#F1F5F9]">
                <div>
                  <h3 className="text-[13.5px] font-bold text-[#0F172A]">2. API Credentials</h3>
                  <p className="text-[12.5px] text-[#64748B]">
                    Credentials are encrypted at rest on the server and never returned to the browser.
                  </p>
                </div>

                {activeProvider?.requiresBaseUrl && (
                  <div className="space-y-1">
                    <label htmlFor="ai-base-url" className="text-[12.5px] font-medium text-[#334155]">
                      HTTPS API Base URL
                    </label>
                    <input
                      id="ai-base-url"
                      type="url"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder={activeProvider.defaultBaseUrl || 'https://api.example.com/v1'}
                      className="w-full h-10 px-3.5 rounded-xl border border-[#CBD5E1] bg-white text-[13.5px] text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
                    />
                  </div>
                )}

                {hasSavedKeyForSelectedProvider && !isReplacingKey && (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#FAFBFD] border border-[#E6EAF0]">
                      <div className="min-w-0">
                        <p className="text-[12px] text-[#64748B]">
                          Saved API key (masked{hasServerEnvForSelectedProvider ? ' · overrides default server key' : ''})
                        </p>
                        <p className="text-[14px] font-mono font-semibold text-[#0F172A] mt-0.5">
                          {status?.maskedKey || '••••••••'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {hasServerEnvForSelectedProvider && (
                          <button
                            type="button"
                            disabled={isRemoving}
                            onClick={() => void handleRemoveKey()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] hover:bg-[#E0F2FE] text-[12px] font-semibold text-[#0369A1] disabled:opacity-50"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>{isRemoving ? 'Switching...' : 'Use default key'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsReplacingKey(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[12px] font-medium text-[#0F172A]"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Replace key</span>
                        </button>
                        <button
                          type="button"
                          disabled={isRemoving}
                          onClick={() => void handleRemoveKey()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#FECACA] bg-white hover:bg-[#FEF2F2] text-[12px] font-medium text-[#B91C1C] disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{isRemoving ? 'Removing...' : 'Remove'}</span>
                        </button>
                      </div>
                    </div>

                    {hasServerEnvForSelectedProvider &&
                      (status?.lastTestErrorCode === 'invalid_api_key' ||
                        discoveryNotice?.errorCode === 'invalid_api_key' ||
                        testResult?.errorCode === 'invalid_api_key') && (
                        <div className="rounded-xl px-3.5 py-2.5 border bg-[#FEF2F2] border-[#FECACA] text-[#991B1B] text-[12px] flex flex-wrap items-center justify-between gap-2">
                          <span>
                            Your saved custom key was rejected by {activeProvider?.name}. You can
                            switch back to the built-in server key right away.
                          </span>
                          <button
                            type="button"
                            disabled={isRemoving}
                            onClick={() => void handleRemoveKey()}
                            className="px-2.5 py-1 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[11.5px] font-semibold shrink-0 disabled:opacity-50"
                          >
                            Switch to default key
                          </button>
                        </div>
                      )}
                  </div>
                )}

                {hasServerEnvForSelectedProvider &&
                  !hasSavedKeyForSelectedProvider &&
                  !isReplacingKey && (
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#F2FBF7] border border-[#BBF7D0]">
                      <div>
                        <p className="text-[12.5px] font-semibold text-[#047857]">
                          Using server environment credential
                        </p>
                        <p className="text-[12px] text-[#475569] mt-0.5">
                          A server-side key for {activeProvider?.name} is configured.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsReplacingKey(true)}
                        className="px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[12px] font-medium text-[#0F172A] whitespace-nowrap"
                      >
                        Use my own key
                      </button>
                    </div>
                  )}

                {showKeyInput && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label htmlFor="ai-api-key" className="text-[12.5px] font-medium text-[#334155]">
                        {isReplacingKey ? 'Enter new API key' : 'Enter API key'}
                      </label>
                      {isReplacingKey && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsReplacingKey(false);
                            setApiKeyDraft('');
                            setShowKey(false);
                          }}
                          className="text-[12px] text-[#64748B] hover:text-[#0F172A]"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="ai-api-key"
                        type={showKey ? 'text' : 'password'}
                        value={apiKeyDraft}
                        onChange={(e) => setApiKeyDraft(e.target.value)}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder={activeProvider?.keyHint || 'Paste your API key'}
                        className="w-full h-10 pl-3.5 pr-10 rounded-xl border border-[#CBD5E1] bg-white text-[13.5px] font-mono text-[#0F172A] placeholder:font-sans placeholder:text-[#94A3B8] focus:border-[#0284C7] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((v) => !v)}
                        aria-label={showKey ? 'Hide API key' : 'Show API key'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#0F172A]"
                      >
                        {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                <p className="flex items-start gap-2 text-[11.5px] text-[#64748B] leading-snug">
                  <ShieldCheck className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
                  <span>
                    Keys are sent only to the backend, redacted from errors/logs, and never stored
                    in localStorage or sessionStorage.
                  </span>
                </p>
              </section>

              {/* 3. Dynamic Model Selection & Availability */}
              <section className="space-y-3.5 pt-4 border-t border-[#F1F5F9]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-[13.5px] font-bold text-[#0F172A]">
                      3. Model Availability &amp; Selection
                    </h3>
                    <p className="text-[12.5px] text-[#64748B]">
                      Only models verified with your {activeProvider?.name || 'provider'} API key
                      appear as normal selectable choices.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isRefreshingModels || !hasUsableCredential}
                    onClick={() => void handleRefreshModels()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#0284C7]/30 bg-[#F0F9FF] hover:bg-[#E0F2FE] text-[12.5px] font-semibold text-[#0369A1] disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    {isRefreshingModels ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>{isRefreshingModels ? 'Verifying...' : 'Refresh Models'}</span>
                  </button>
                </div>

                {/* Discovery feedback banner */}
                {discoveryNotice && (
                  <div
                    className={`rounded-xl px-3.5 py-2.5 border text-[12.5px] flex items-start gap-2.5 ${
                      discoveryNotice.ok
                        ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                        : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                    }`}
                  >
                    {discoveryNotice.ok ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                    )}
                    <div className="min-w-0">
                      <p className="font-medium leading-snug">{discoveryNotice.message}</p>
                      <p className="text-[11px] opacity-75 mt-0.5 tabular-nums">
                        Checked {new Date(discoveryNotice.checkedAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                )}

                {/* Previously selected model became unavailable alert */}
                {selectedModelWarning && (
                  <div className="rounded-xl px-4 py-3 border bg-[#FFFBEB] border-[#FDE68A] text-[#92400E] flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[12.5px] font-semibold">Action required</p>
                      <p className="text-[12px] leading-relaxed">{selectedModelWarning}</p>
                    </div>
                  </div>
                )}

                {/* Selected model summary card */}
                <div className="rounded-xl border border-[#E6EAF0] bg-[#FAFBFD] p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                        {activeProvider?.name || 'Provider'} · Selected model
                      </p>
                      <p className="text-[15px] font-bold text-[#0F172A] mt-0.5 break-all">
                        {selectedModelRecord?.displayName || model || 'No model selected'}
                      </p>
                      {model && selectedModelRecord?.displayName && selectedModelRecord.displayName !== model && (
                        <p className="text-[11.5px] font-mono text-[#64748B] mt-0.5">{model}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusTag status={model ? selectedModelStatus : 'verification_required'} />
                      {model && selectedModelStatus !== 'available' && hasUsableCredential && (
                        <button
                          type="button"
                          disabled={verifyingModelId === model}
                          onClick={() => void handleVerifyModel(model, true)}
                          className="px-2.5 py-1 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[11.5px] font-semibold text-[#0F172A] disabled:opacity-50"
                        >
                          {verifyingModelId === model ? 'Checking...' : 'Verify'}
                        </button>
                      )}
                    </div>
                  </div>

                  {selectedCapabilities ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <CapabilityBadge label="Text" supported={selectedCapabilities.text} />
                      <CapabilityBadge label="Vision" supported={selectedCapabilities.vision} />
                      <CapabilityBadge label="Audio" supported={selectedCapabilities.audio} />
                      <CapabilityBadge
                        label={
                          selectedCapabilities.documents === 'native_pdf'
                            ? 'Native PDF'
                            : 'Extracted Docs'
                        }
                        supported={selectedCapabilities.documents !== 'none'}
                      />
                      <CapabilityBadge
                        label="Structured JSON"
                        supported={selectedCapabilities.structuredJson}
                      />
                      {selectedCapabilities.thinking && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border bg-[#F5F3FF] border-[#DDD6FE] text-[#6D28D9] text-[11px] font-medium">
                          <Sparkles className="w-3 h-3" />
                          Reasoning
                        </span>
                      )}
                      {activeContextLabel && (
                        <span className="px-2 py-0.5 rounded-md bg-white border border-[#E2E8F0] text-[11px] font-mono text-[#475569]">
                          {activeContextLabel}
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="text-[12px] text-[#64748B]">
                      {model
                        ? 'Model capabilities will be verified when you click Refresh Models or Test Connection.'
                        : 'Click Refresh Models to retrieve models accessible with your API key.'}
                    </p>
                  )}

                  {(selectedModelRecord?.lastVerifiedAt || lastDiscoveryAt) && (
                    <p className="text-[11px] text-[#64748B] tabular-nums">
                      {selectedModelRecord?.lastVerifiedAt
                        ? `Last verified ${new Date(selectedModelRecord.lastVerifiedAt).toLocaleString()}`
                        : `Model list checked ${new Date(lastDiscoveryAt!).toLocaleString()}`}
                    </p>
                  )}
                </div>

                {/* Search filter when multiple models exist */}
                {discoveredModels.filter((m) => m.providerId === providerId).length > 5 && (
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={modelFilter}
                      onChange={(e) => setModelFilter(e.target.value)}
                      placeholder="Filter discovered models by name or ID..."
                      className="w-full h-9 pl-9 pr-3 rounded-xl border border-[#E2E8F0] bg-white text-[12.5px] text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0284C7] focus:outline-none"
                    />
                  </div>
                )}

                {/* Selectable Verified Models ONLY */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-[12px] font-semibold text-[#334155]">
                      Verified Available Models ({availableModels.length})
                    </p>
                  </div>

                  {availableModels.length > 0 ? (
                    <div className="grid grid-cols-1 gap-2 max-h-[220px] overflow-y-auto panel-scroll pr-0.5">
                      {availableModels.map((m) => {
                        const isSelected = m.id === model;
                        const ctx = formatContextWindow(m.capabilities.contextWindow);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => handleSelectVerifiedModel(m.id)}
                            className={`text-left px-3.5 py-2.5 rounded-xl border transition-all ${
                              isSelected
                                ? 'border-[#0284C7] bg-[#F0F9FF] ring-1 ring-[#0284C7]/20'
                                : 'border-[#E6EAF0] bg-white hover:border-[#94A3B8]'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0">
                                <span className="text-[13px] font-semibold text-[#0F172A]">
                                  {m.displayName}
                                </span>
                                {m.displayName !== m.id && (
                                  <span className="ml-2 text-[11px] font-mono text-[#64748B]">
                                    {m.id}
                                  </span>
                                )}
                              </div>
                              <StatusTag status={m.availability} />
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                              <CapabilityBadge label="Text" supported={m.capabilities.text} />
                              <CapabilityBadge label="Vision" supported={m.capabilities.vision} />
                              <CapabilityBadge label="Audio" supported={m.capabilities.audio} />
                              <CapabilityBadge
                                label={
                                  m.capabilities.documents === 'native_pdf'
                                    ? 'Native PDF'
                                    : 'Extracted Docs'
                                }
                                supported={m.capabilities.documents !== 'none'}
                              />
                              {ctx && (
                                <span className="text-[10.5px] font-mono text-[#64748B] ml-1">
                                  {ctx}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#FAFBFD] px-4 py-4 text-center space-y-1">
                      <p className="text-[12.5px] font-medium text-[#334155]">
                        No verified models loaded yet
                      </p>
                      <p className="text-[11.5px] text-[#64748B]">
                        {hasUsableCredential
                          ? 'Click Refresh Models to query the provider API and verify which models your key can access.'
                          : 'Enter an API key above, then click Refresh Models to discover available models.'}
                      </p>
                    </div>
                  )}
                </div>

                {/* Expandable Unverified Discovered Models */}
                {unverifiedModels.length > 0 && (
                  <div className="border border-[#E6EAF0] rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowOtherModels((v) => !v)}
                      className="w-full px-3.5 py-2.5 bg-[#FAFBFD] hover:bg-[#F1F5F9] flex items-center justify-between text-left"
                    >
                      <span className="text-[12px] font-semibold text-[#475569]">
                        Other discovered models requiring verification ({unverifiedModels.length})
                      </span>
                      {showOtherModels ? (
                        <ChevronDown className="w-4 h-4 text-[#64748B]" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-[#64748B]" />
                      )}
                    </button>
                    {showOtherModels && (
                      <div className="divide-y divide-[#F1F5F9] max-h-[200px] overflow-y-auto panel-scroll bg-white">
                        {unverifiedModels.map((m) => (
                          <div
                            key={m.id}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-[12.5px] font-medium text-[#0F172A] truncate">
                                {m.displayName}
                              </p>
                              <p className="text-[11px] font-mono text-[#64748B] truncate">
                                {m.id}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={verifyingModelId === m.id || !hasUsableCredential}
                              onClick={() => void handleVerifyModel(m.id, true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F0F9FF] hover:border-[#0284C7]/40 text-[11.5px] font-semibold text-[#0369A1] disabled:opacity-50 shrink-0"
                            >
                              {verifyingModelId === m.id && (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              )}
                              <span>Verify Access</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Expandable Unavailable / Filtered / Restricted Models (non-selectable diagnostics) */}
                {unavailableModels.length > 0 && (
                  <div className="border border-[#E6EAF0] rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowUnavailableModels((v) => !v)}
                      className="w-full px-3.5 py-2.5 bg-[#FAFBFD] hover:bg-[#F1F5F9] flex items-center justify-between text-left"
                    >
                      <span className="text-[12px] font-semibold text-[#64748B]">
                        Unavailable or unsupported models excluded ({unavailableModels.length})
                      </span>
                      {showUnavailableModels ? (
                        <ChevronDown className="w-4 h-4 text-[#64748B]" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-[#64748B]" />
                      )}
                    </button>
                    {showUnavailableModels && (
                      <div className="divide-y divide-[#F1F5F9] max-h-[180px] overflow-y-auto panel-scroll bg-white">
                        {unavailableModels.map((m) => (
                          <div
                            key={m.id}
                            className="px-3.5 py-2 flex items-start justify-between gap-3 opacity-80"
                          >
                            <div className="min-w-0">
                              <p className="text-[12px] font-medium text-[#475569] flex items-center gap-1.5">
                                {m.availability === 'access_restricted' ? (
                                  <Lock className="w-3 h-3 text-[#C2410C] shrink-0" />
                                ) : (
                                  <Ban className="w-3 h-3 text-[#94A3B8] shrink-0" />
                                )}
                                <span className="truncate">{m.id}</span>
                              </p>
                              <p className="text-[11px] text-[#64748B] mt-0.5 leading-snug">
                                {m.statusReason}
                              </p>
                            </div>
                            <StatusTag status={m.availability} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Verify specific custom model ID */}
                {activeProvider?.allowCustomModel && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={customModelDraft}
                      onChange={(e) => setCustomModelDraft(e.target.value)}
                      placeholder="Verify a specific model ID from provider docs..."
                      className="flex-1 h-9 px-3 rounded-xl border border-[#E2E8F0] bg-white text-[12.5px] font-mono text-[#0F172A] placeholder:font-sans placeholder:text-[#94A3B8] focus:border-[#0284C7] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={
                        !customModelDraft.trim() ||
                        verifyingModelId === customModelDraft.trim() ||
                        !hasUsableCredential
                      }
                      onClick={() => void handleVerifyModel(customModelDraft.trim(), true)}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[12px] font-semibold text-[#0F172A] disabled:opacity-50 whitespace-nowrap"
                    >
                      {verifyingModelId === customModelDraft.trim() && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0284C7]" />
                      )}
                      <span>Verify &amp; Select</span>
                    </button>
                  </div>
                )}
              </section>

              {/* 4. Multimodal Capability Matching */}
              {modalitySupport && (
                <section className="space-y-2.5 pt-4 border-t border-[#F1F5F9]">
                  <div>
                    <h3 className="text-[13.5px] font-bold text-[#0F172A]">
                      4. Multimodal Capability Matching
                    </h3>
                    <p className="text-[12.5px] text-[#64748B]">
                      How BriefReady routes each input type with your selected provider and model.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {[
                      { icon: MessageSquare, title: 'Text & Analysis', ...modalitySupport.text },
                      { icon: ImageIcon, title: 'Vision (Images)', ...modalitySupport.vision },
                      { icon: Mic, title: 'Audio (Voice)', ...modalitySupport.audio },
                      { icon: FileText, title: 'Documents', ...modalitySupport.documents },
                    ].map((item) => {
                      const Icon = item.icon;
                      return (
                        <div
                          key={item.title}
                          className={`rounded-xl p-3 border ${
                            item.supported
                              ? 'bg-[#FAFBFD] border-[#E6EAF0]'
                              : 'bg-[#FFFBEB]/60 border-[#FDE68A]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#0F172A]">
                              <Icon className="w-3.5 h-3.5 text-[#0284C7]" />
                              {item.title}
                            </span>
                            <span
                              className={`text-[10.5px] font-semibold ${
                                item.supported ? 'text-[#047857]' : 'text-[#B45309]'
                              }`}
                            >
                              {item.label}
                            </span>
                          </div>
                          <p className="text-[11.5px] text-[#64748B] leading-snug mt-1">
                            {item.detail}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 5. Connection Status */}
              <section className="space-y-2.5 pt-4 border-t border-[#F1F5F9]">
                <h3 className="text-[13.5px] font-bold text-[#0F172A]">5. Connection Status</h3>
                <div
                  className={`rounded-xl p-4 border flex items-start gap-3 ${
                    displayedStatus.kind === 'ok'
                      ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                      : displayedStatus.kind === 'error'
                        ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                        : displayedStatus.kind === 'warn'
                          ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                          : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#334155]'
                  }`}
                >
                  {displayedStatus.kind === 'ok' ? (
                    <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-[#059669]" />
                  ) : displayedStatus.kind === 'error' ? (
                    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#DC2626]" />
                  ) : (
                    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 opacity-80" />
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[13px] font-semibold">{displayedStatus.title}</p>
                    <p className="text-[12.5px] leading-relaxed">{displayedStatus.message}</p>
                    {displayedStatus.time && (
                      <p className="text-[11px] opacity-75 tabular-nums pt-0.5">
                        Checked {new Date(displayedStatus.time).toLocaleString()}
                      </p>
                    )}
                  </div>
                </div>
              </section>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-[#EEF1F6] bg-[#FAFBFD] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <p className="text-[11.5px] text-[#64748B] hidden sm:block">
            {activeProvider?.documentationNote}
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2.5 ml-auto">
            <button
              type="button"
              disabled={isTesting || isLoading || !hasUsableCredential}
              onClick={() => void handleTestConnection()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-[13px] font-semibold text-[#0F172A] disabled:opacity-50 transition-colors"
            >
              {isTesting ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#0284C7]" />
              ) : (
                <PlugZap className="w-4 h-4 text-[#0284C7]" />
              )}
              <span>{isTesting ? 'Testing...' : 'Test Connection'}</span>
            </button>

            <button
              type="button"
              disabled={isSaving || isLoading}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[13px] font-semibold disabled:opacity-50 transition-colors shadow-[0_2px_8px_rgba(14,165,233,0.22)]"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{isSaving ? 'Saving...' : 'Save Configuration'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
