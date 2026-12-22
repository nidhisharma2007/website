import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  RefreshCw,
  ShieldCheck,
  PlugZap,
  Save,
} from 'lucide-react';
import type { AiProviderDefinition, AiSettingsStatus } from '../../shared/types';
import { api } from '../lib/api';

interface AiSettingsModalProps {
  open: boolean;
  onClose: () => void;
  onStatusChange: (status: AiSettingsStatus) => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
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
  const [customModelMode, setCustomModelMode] = useState(false);
  const [baseUrl, setBaseUrl] = useState<string>('');
  const [apiKeyDraft, setApiKeyDraft] = useState<string>('');
  const [showKey, setShowKey] = useState(false);
  const [isReplacingKey, setIsReplacingKey] = useState(false);

  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    testedAt: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setIsLoading(true);
    setTestResult(null);
    setApiKeyDraft('');
    setShowKey(false);
    setIsReplacingKey(false);

    api
      .getAiSettings()
      .then((res) => {
        if (!active) return;
        setProviders(res.providers);
        setStatus(res.status);
        setProviderId(res.status.providerId);
        setModel(res.status.model);
        setBaseUrl(res.status.baseUrl || '');
        const def = res.providers.find((p) => p.id === res.status.providerId);
        setCustomModelMode(
          Boolean(def && !def.models.some((m) => m.id === res.status.model) && res.status.model)
        );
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

  if (!open) return null;

  function handleSelectProvider(nextId: string) {
    setProviderId(nextId);
    setTestResult(null);
    setApiKeyDraft('');
    setIsReplacingKey(false);
    const def = providers.find((p) => p.id === nextId);
    if (def) {
      setModel(def.models[0]?.id || '');
      setCustomModelMode(def.models.length === 0);
      setBaseUrl(def.defaultBaseUrl || '');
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
      setTestResult({ ok: res.ok, message: res.message, testedAt: res.testedAt });
      // Refresh stored status if testing existing saved credentials
      if (!apiKeyDraft.trim()) {
        const refreshed = await api.getAiSettings();
        setStatus(refreshed.status);
        setProviders(refreshed.providers);
        onStatusChange(refreshed.status);
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Connection test failed.',
        testedAt: new Date().toISOString(),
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
        testResult: testResult
          ? {
              status: testResult.ok ? 'ok' : 'error',
              message: testResult.message,
              testedAt: testResult.testedAt,
            }
          : undefined,
      });
      setProviders(res.providers);
      setStatus(res.status);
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
      onStatusChange(res.status);
      setApiKeyDraft('');
      setTestResult(null);
      setIsReplacingKey(false);
      onNotice('Saved API key removed.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not remove saved key.');
    } finally {
      setIsRemoving(false);
    }
  }

  const hasSavedKeyForSelectedProvider =
    Boolean(status?.hasSavedKey && status.providerId === providerId);
  const hasServerEnvForSelectedProvider = Boolean(activeProvider?.isConfiguredViaServerEnv);
  const showKeyInput =
    isReplacingKey || (!hasSavedKeyForSelectedProvider && !hasServerEnvForSelectedProvider) || Boolean(apiKeyDraft);

  const isSelectedProviderSaved = Boolean(status && status.providerId === providerId);
  const displayedStatus = testResult
    ? {
        kind: testResult.ok ? ('ok' as const) : ('error' as const),
        title: testResult.ok ? 'Connection verified' : 'Connection failed',
        message: testResult.message,
        time: testResult.testedAt,
      }
    : isSelectedProviderSaved && status?.needsReentry
      ? {
          kind: 'warn' as const,
          title: 'Key re-entry needed',
          message:
            status.lastTestMessage || 'Please re-enter your API key to reconnect this provider.',
          time: status.lastTestedAt,
        }
      : isSelectedProviderSaved && status?.lastTestStatus === 'ok'
        ? {
            kind: 'ok' as const,
            title: 'Connected',
            message: status.lastTestMessage || `Verified with ${status.providerName}.`,
            time: status.lastTestedAt,
          }
        : isSelectedProviderSaved && status?.lastTestStatus === 'error'
          ? {
              kind: 'error' as const,
              title: 'Connection error',
              message: status.lastTestMessage || 'Last verification check failed.',
              time: status.lastTestedAt,
            }
          : isSelectedProviderSaved && status?.configured
            ? {
                kind: 'ready' as const,
                title: status.source === 'server_env' ? 'Configured via server environment' : 'Key saved (untested)',
                message: 'Click Test Connection to verify provider connectivity and model availability.',
                time: null,
              }
            : hasServerEnvForSelectedProvider
              ? {
                  kind: 'ready' as const,
                  title: 'Configured via server environment',
                  message: 'Click Test Connection to verify connectivity, or enter your own key.',
                  time: null,
                }
              : {
                  kind: 'warn' as const,
                  title: 'Not configured',
                  message:
                    `Enter an API key for ${activeProvider?.name || 'this provider'} and click Test Connection to verify.`,
                  time: null,
                };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#061320]/60 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="AI and API Configuration"
    >
      <div
        className="bg-white rounded-2xl border border-[#E6EAF0] shadow-2xl max-w-[660px] w-full max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#EEF1F6] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-[18px] font-bold text-[#0F172A] tracking-tight">
              AI &amp; API Configuration
            </h2>
            <p className="text-[13px] text-[#64748B]">
              Choose your preferred AI provider and manage credentials securely on the server.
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
                    Applied across Request, Analysis, Evidence, Clarify, Graph, Brief, and Project Assistant.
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
                            <span className="text-[10.5px] font-semibold text-[#0369A1]">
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
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[13.5px] font-bold text-[#0F172A]">2. API Credentials</h3>
                    <p className="text-[12.5px] text-[#64748B]">
                      Encrypted at rest on the server and never exposed in browser storage.
                    </p>
                  </div>
                </div>

                {hasSavedKeyForSelectedProvider && !isReplacingKey && (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#FAFBFD] border border-[#E6EAF0]">
                    <div className="min-w-0">
                      <p className="text-[12px] text-[#64748B]">Saved API key (masked)</p>
                      <p className="text-[14px] font-mono font-semibold text-[#0F172A] mt-0.5">
                        {status?.maskedKey || '••••••••'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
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
                )}

                {hasServerEnvForSelectedProvider && !hasSavedKeyForSelectedProvider && !isReplacingKey && (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#F2FBF7] border border-[#BBF7D0]">
                    <div>
                      <p className="text-[12.5px] font-semibold text-[#047857]">
                        Using server environment credential
                      </p>
                      <p className="text-[12px] text-[#475569] mt-0.5">
                        A key for {activeProvider?.name} is already configured on the server.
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
                    Keys are sent only to the backend, never logged, and never saved in browser storage.
                  </span>
                </p>
              </section>

              {/* 3. Model Configuration */}
              <section className="space-y-3 pt-4 border-t border-[#F1F5F9]">
                <div>
                  <h3 className="text-[13.5px] font-bold text-[#0F172A]">3. Model Configuration</h3>
                  <p className="text-[12.5px] text-[#64748B]">
                    Select a model supported by {activeProvider?.name || 'your provider'}.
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

                <div className="space-y-2">
                  {activeProvider && activeProvider.models.length > 0 && !customModelMode ? (
                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Select AI model"
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                        className="flex-1 h-10 px-3 rounded-xl border border-[#CBD5E1] bg-white text-[13.5px] text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
                      >
                        {activeProvider.models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                      {activeProvider.allowCustomModel && (
                        <button
                          type="button"
                          onClick={() => setCustomModelMode(true)}
                          className="px-3 h-10 rounded-xl border border-[#E2E8F0] text-[12.5px] font-medium text-[#475569] hover:bg-[#F8FAFC] whitespace-nowrap"
                        >
                          Custom ID
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                        placeholder="Enter model ID (e.g. gpt-4o-mini)"
                        className="flex-1 h-10 px-3.5 rounded-xl border border-[#CBD5E1] bg-white text-[13.5px] text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
                      />
                      {activeProvider && activeProvider.models.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCustomModelMode(false);
                            setModel(activeProvider.models[0].id);
                          }}
                          className="px-3 h-10 rounded-xl border border-[#E2E8F0] text-[12.5px] font-medium text-[#475569] hover:bg-[#F8FAFC] whitespace-nowrap"
                        >
                          Preset list
                        </button>
                      )}
                    </div>
                  )}

                  {activeProvider && activeProvider.id !== 'gemini' && (
                    <p className="text-[11.5px] text-[#64748B]">
                      Note: Live microphone voice transcription uses Google Gemini audio support when configured.
                    </p>
                  )}
                </div>
              </section>

              {/* 4. Connection Status */}
              <section className="space-y-2.5 pt-4 border-t border-[#F1F5F9]">
                <h3 className="text-[13.5px] font-bold text-[#0F172A]">4. Connection Status</h3>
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
        <div className="px-6 py-4 border-t border-[#EEF1F6] bg-[#FAFBFD] flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isTesting || isLoading || !model.trim()}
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
            disabled={isSaving || isLoading || !model.trim()}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[13px] font-semibold disabled:opacity-50 transition-colors shadow-[0_2px_8px_rgba(14,165,233,0.22)]"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{isSaving ? 'Saving...' : 'Save Configuration'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
