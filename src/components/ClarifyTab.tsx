import React, { useMemo, useRef, useState } from 'react';
import {
  Copy,
  Check,
  XCircle,
  X,
  Mic,
  Square,
  Paperclip,
  Plus,
  Loader2,
  ArrowRight,
  Wand2,
  Pencil,
  ChevronDown,
  ChevronRight,
  MessageSquarePlus,
} from 'lucide-react';
import type { ImpactArea, ProjectState, QuestionPriority } from '../../shared/types';
import { api } from '../lib/api';
import { useVoiceRecorder } from '../hooks/useVoiceRecorder';
import { StatusLabel } from './StatusLabel';

interface ClarifyTabProps {
  project: ProjectState;
  onProjectUpdate: (project: ProjectState) => void;
  onFocusRequirement: (reqCode: string) => void;
  onNavigateRequest: () => void;
  onNavigateGraph: () => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

const IMPACT_AREAS: Array<'All' | ImpactArea> = [
  'All',
  'Scope',
  'Budget',
  'Timeline',
  'Features',
  'Technical',
];

export function ClarifyTab({
  project,
  onProjectUpdate,
  onFocusRequirement,
  onNavigateRequest,
  onNavigateGraph,
  onError,
  onNotice,
}: ClarifyTabProps) {
  const [statusFilter, setStatusFilter] = useState<'Open' | 'Answered' | 'All'>('Open');
  const [activeQuestionCode, setActiveQuestionCode] = useState<string | null>(null);
  const [showGeneralResponse, setShowGeneralResponse] = useState(false);
  const [responseDraft, setResponseDraft] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isGeneratingMore, setIsGeneratingMore] = useState(false);
  const [rewritingId, setRewritingId] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editQText, setEditQText] = useState('');

  const [showAddQuestion, setShowAddQuestion] = useState(false);
  const [newQText, setNewQText] = useState('');
  const [newQArea, setNewQArea] = useState<ImpactArea>('Scope');
  const [newQPriority, setNewQPriority] = useState<QuestionPriority>('Medium');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const responseBoxRef = useRef<HTMLDivElement | null>(null);

  const reqTitleMap = useMemo(
    () => new Map(project.requirements.map((r) => [r.code, r.title])),
    [project.requirements]
  );

  const voice = useVoiceRecorder({
    projectId: project.id,
    onTranscript: (text) => {
      setResponseDraft((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
      onNotice('Voice clarification transcribed into your draft.');
    },
    onError,
  });

  const pendingChanges = useMemo(
    () => project.proposedChanges.filter((c) => c.status === 'Pending'),
    [project.proposedChanges]
  );

  const resolvedChanges = useMemo(
    () => project.proposedChanges.filter((c) => c.status !== 'Pending'),
    [project.proposedChanges]
  );

  const filteredQuestions = useMemo(() => {
    const rank: Record<QuestionPriority, number> = { High: 0, Medium: 1, Low: 2 };
    return [...project.questions]
      .filter((q) => {
        if (statusFilter === 'Open') return q.status === 'Open';
        if (statusFilter === 'Answered') return q.status === 'Answered';
        return true;
      })
      .sort((a, b) => rank[a.priority] - rank[b.priority]);
  }, [project.questions, statusFilter]);

  const activeQuestion = activeQuestionCode
    ? project.questions.find((q) => q.code === activeQuestionCode) ?? null
    : null;

  const isResponseOpen = Boolean(activeQuestion) || showGeneralResponse;

  function openQuestionResponse(code: string) {
    setActiveQuestionCode(code);
    setShowGeneralResponse(false);
    setResponseDraft('');
    window.setTimeout(() => {
      responseBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  async function handleSubmitClarification() {
    const text = responseDraft.trim();
    if (!text) {
      onError('Please enter your reply before analysing it.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await api.respondClarification(project.id, {
        responseText: text,
        sourceType: 'text',
        targetQuestionCode: activeQuestionCode ?? undefined,
      });
      onProjectUpdate(res.project);
      setResponseDraft('');
      setActiveQuestionCode(null);
      setShowGeneralResponse(false);
      if (res.proposedChanges.length > 0) {
        onNotice(
          `${res.proposedChanges.length} proposed update${res.proposedChanges.length === 1 ? '' : 's'} ready for your review below.`
        );
      } else {
        onNotice('Clarification saved to your project context.');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to process clarification.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;
    setIsUploading(true);
    try {
      const res = await api.uploadFiles(project.id, files, true);
      onProjectUpdate(res.project);
      if (res.warnings?.length) {
        onError(res.warnings.join(' '));
      }
      if (res.addedSources.length > 0) {
        const combined = res.addedSources
          .map((s) => `[${s.title}]: ${s.originalText.slice(0, 3000)}`)
          .join('\n\n');
        const interpreted = await api.respondClarification(project.id, {
          responseText: combined,
          sourceType: 'text',
          targetQuestionCode: activeQuestionCode ?? undefined,
        });
        onProjectUpdate(interpreted.project);
        setActiveQuestionCode(null);
        setShowGeneralResponse(false);
        if (!res.warnings?.length) {
          onNotice('Uploaded clarification processed into proposed updates.');
        }
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setIsUploading(false);
    }
  }

  async function handleSaveQuestionEdit(qId: string) {
    const trimmed = editQText.trim();
    if (!trimmed) return;
    try {
      const res = await api.updateQuestion(project.id, qId, { question: trimmed });
      onProjectUpdate(res.project);
      setEditingQuestionId(null);
      setEditQText('');
      onNotice('Question updated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not update question.');
    }
  }

  async function handleCopySingleQuestion(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      onNotice('Question copied.');
    } catch {
      onError('Clipboard copy was blocked.');
    }
  }

  async function handleCopyAllQuestions() {
    const openQs = project.questions.filter((q) => q.status === 'Open');
    if (openQs.length === 0) {
      onNotice('No open questions to copy.');
      return;
    }
    const text = openQs
      .map((q, i) => `${i + 1}. ${q.question}\n   Why it matters: ${q.whyItMatters}`)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      onNotice(`Copied ${openQs.length} open question${openQs.length === 1 ? '' : 's'}.`);
    } catch {
      onError('Clipboard copy was blocked.');
    }
  }

  async function handleGenerateMore() {
    setIsGeneratingMore(true);
    try {
      const res = await api.generateMoreQuestions(project.id);
      onProjectUpdate(res.project);
      onNotice(`Added ${res.addedCount} new clarification question${res.addedCount === 1 ? '' : 's'}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not generate more questions.');
    } finally {
      setIsGeneratingMore(false);
    }
  }

  async function handleRewriteQuestion(qId: string) {
    setRewritingId(qId);
    try {
      const res = await api.rewriteQuestion(project.id, qId);
      onProjectUpdate(res.project);
      onNotice('Question simplified.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not simplify question.');
    } finally {
      setRewritingId(null);
    }
  }

  async function handleDismissQuestion(qId: string, nextStatus: 'Dismissed' | 'Open') {
    try {
      const res = await api.updateQuestion(project.id, qId, { status: nextStatus });
      onProjectUpdate(res.project);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not update question.');
    }
  }

  async function handleAddQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!newQText.trim()) return;
    try {
      const res = await api.addQuestion(project.id, {
        question: newQText.trim(),
        impactArea: newQArea,
        priority: newQPriority,
      });
      onProjectUpdate(res.project);
      setNewQText('');
      setShowAddQuestion(false);
      onNotice('Added question.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not add question.');
    }
  }

  async function handleResolveChange(changeId: string, decision: 'accept' | 'reject') {
    setResolvingId(changeId);
    try {
      const res = await api.resolveProposedChange(project.id, changeId, decision);
      onProjectUpdate(res.project);
      onNotice(
        decision === 'accept'
          ? `Approved and updated${res.updatedReqTitle ? `: ${res.updatedReqTitle}` : ''}.`
          : 'Proposed change rejected.'
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not resolve proposed update.');
    } finally {
      setResolvingId(null);
    }
  }

  if (project.requirements.length === 0) {
    return (
      <div className="max-w-[680px] mx-auto px-5 sm:px-8 py-16 text-center space-y-4">
        <p className="text-[11px] font-semibold tracking-[0.1em] uppercase text-[#0284C7]">
          Step 4 · Clarification Center
        </p>
        <h1 className="text-[24px] font-bold text-[#0F172A]">Nothing to clarify yet</h1>
        <p className="text-[14.5px] text-[#475569] max-w-[52ch] mx-auto leading-relaxed">
          Once you analyse your project in <strong>Request</strong>, prioritised clarification questions will appear here.
        </p>
        <button
          type="button"
          onClick={onNavigateRequest}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0284C7] text-white text-[13.5px] font-semibold hover:bg-[#0369A1]"
        >
          <span>Go to Request</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-[920px] mx-auto px-5 sm:px-8 py-8 space-y-9 pb-20">
      {/* Header */}
      <header className="space-y-1.5 max-w-[68ch]">
        <p className="text-[11px] font-semibold tracking-[0.1em] uppercase text-[#0284C7]">
          Step 4 · Clarification Center
        </p>
        <h1 className="text-[26px] sm:text-[30px] font-bold tracking-tight text-[#0F172A] leading-tight [text-wrap:balance]">
          Ask the right questions, then review every proposed change
        </h1>
        <p className="text-[14.5px] text-[#475569] leading-relaxed">
          Nothing changes until you approve it. Confirmed information is never overwritten silently.
        </p>
      </header>

      {/* Section 3 (Shown prominently when proposals exist): Review Proposed Changes */}
      {pendingChanges.length > 0 && (
        <section className="space-y-3.5">
          <div className="space-y-0.5">
            <h2 className="text-[18px] font-semibold text-[#0F172A]">
              Review proposed changes ({pendingChanges.length})
            </h2>
            <p className="text-[13px] text-[#64748B]">
              Compare existing and proposed wording before accepting or rejecting each update.
            </p>
          </div>
          <div className="space-y-3.5">
            {pendingChanges.map((change) => (
              <div
                key={change.id}
                className="bg-white border border-[#F59E0B]/70 rounded-2xl p-5 sm:p-6 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-[12px] font-semibold text-[#B45309]">
                      {change.targetReqTitle
                        ? `Update to "${change.targetReqTitle}"`
                        : 'New requirement proposed'}
                    </p>
                    <h3 className="text-[15.5px] font-semibold text-[#0F172A]">{change.summary}</h3>
                    <p className="text-[13.5px] text-[#475569] leading-relaxed">{change.rationale}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={resolvingId === change.id}
                      onClick={() => void handleResolveChange(change.id, 'accept')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-[12.5px] font-semibold rounded-lg bg-[#0284C7] text-white hover:bg-[#0369A1] disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Accept</span>
                    </button>
                    <button
                      type="button"
                      disabled={resolvingId === change.id}
                      onClick={() => void handleResolveChange(change.id, 'reject')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-medium rounded-lg border border-[#CBD5E1] text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[13px]">
                  <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3.5 space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                      Before
                    </p>
                    {change.beforeSnapshot ? (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#0F172A]">
                            {change.beforeSnapshot.title}
                          </span>
                          {change.beforeSnapshot.status && (
                            <StatusLabel status={change.beforeSnapshot.status} />
                          )}
                        </div>
                        <p className="text-[#475569] leading-relaxed">
                          {change.beforeSnapshot.description}
                        </p>
                      </>
                    ) : (
                      <p className="text-[#64748B] italic">Not yet in your requirements list.</p>
                    )}
                  </div>

                  <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl p-3.5 space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#15803D]">
                      After (proposed)
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#0F172A]">
                        {change.afterSnapshot.title}
                      </span>
                      <StatusLabel status={change.afterSnapshot.status} />
                    </div>
                    <p className="text-[#1E293B] leading-relaxed">
                      {change.afterSnapshot.description}
                    </p>
                    {change.afterSnapshot.sourcePhrase && (
                      <p className="text-[12px] text-[#334155] italic pt-1">
                        “{change.afterSnapshot.sourcePhrase}”
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Section 2: Focused Response Workspace (opens only for selected question or general reply) */}
      {isResponseOpen && (
        <section
          ref={responseBoxRef}
          className="bg-white border-2 border-[#0284C7]/40 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-[11.5px] font-semibold uppercase tracking-wide text-[#0284C7]">
                {activeQuestion ? 'Answering selected question' : 'Add clarification information'}
              </p>
              {activeQuestion ? (
                <>
                  <h2 className="text-[16px] font-semibold text-[#0F172A] leading-snug">
                    {activeQuestion.question}
                  </h2>
                  <p className="text-[13px] text-[#64748B]">{activeQuestion.whyItMatters}</p>
                </>
              ) : (
                <p className="text-[13.5px] text-[#475569]">
                  Share additional answers, decisions, documents, images, or voice notes in English, Hindi, or Hinglish.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveQuestionCode(null);
                setShowGeneralResponse(false);
                setResponseDraft('');
              }}
              className="p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-lg"
              aria-label="Close response workspace"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <textarea
            autoFocus
            rows={3}
            value={responseDraft}
            onChange={(e) => setResponseDraft(e.target.value)}
            placeholder="Write your answer here..."
            className="w-full px-3.5 py-2.5 text-[14px] border border-[#CBD5E1] rounded-xl focus:border-[#0284C7] focus:outline-none resize-y"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp,.gif,.mp3,.wav,.m4a,.ogg,.webm"
                onChange={(e) => void handleFileUpload(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium rounded-lg border border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50"
              >
                {isUploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0284C7]" />
                ) : (
                  <Paperclip className="w-3.5 h-3.5" />
                )}
                <span>{isUploading ? 'Reading...' : 'Attach file / image'}</span>
              </button>
              <button
                type="button"
                disabled={voice.isTranscribing}
                onClick={voice.toggleRecording}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium rounded-lg border ${
                  voice.isRecording
                    ? 'border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C]'
                    : 'border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC]'
                }`}
              >
                {voice.isTranscribing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0284C7]" />
                ) : voice.isRecording ? (
                  <>
                    <Square className="w-3 h-3 fill-current" />
                    <span className="font-mono tabular-nums">Stop ({voice.seconds}s)</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    <span>Voice reply</span>
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              disabled={!responseDraft.trim() || isSubmitting}
              onClick={() => void handleSubmitClarification()}
              className="inline-flex items-center gap-2 px-4 py-2 text-[13px] font-semibold rounded-lg bg-[#0284C7] text-white hover:bg-[#0369A1] disabled:opacity-40"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Preparing updates...</span>
                </>
              ) : (
                <span>Analyse reply</span>
              )}
            </button>
          </div>
        </section>
      )}

      {/* Section 1: Questions to Resolve */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-[18px] font-semibold text-[#0F172A]">Questions to resolve</h2>
            <select
              aria-label="Filter questions"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'Open' | 'Answered' | 'All')}
              className="text-[12.5px] border border-[#CBD5E1] rounded-lg px-2.5 py-1 bg-white text-[#334155]"
            >
              <option value="Open">Open</option>
              <option value="Answered">Answered</option>
              <option value="All">All</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isResponseOpen && (
              <button
                type="button"
                onClick={() => {
                  setActiveQuestionCode(null);
                  setShowGeneralResponse(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium rounded-lg border border-[#0284C7] text-[#0284C7] bg-white hover:bg-[#F0FDFA]"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span>Add info</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCopyAllQuestions()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium rounded-lg border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy all</span>
            </button>
            <button
              type="button"
              disabled={isGeneratingMore}
              onClick={() => void handleGenerateMore()}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-[12.5px] font-medium rounded-lg border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50"
            >
              {isGeneratingMore ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0284C7]" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>More</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAddQuestion((v) => !v)}
              className="px-3 py-1.5 text-[12.5px] font-medium rounded-lg border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]"
            >
              Custom
            </button>
          </div>
        </div>

        {showAddQuestion && (
          <form
            onSubmit={handleAddQuestion}
            className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3"
          >
            <input
              type="text"
              value={newQText}
              onChange={(e) => setNewQText(e.target.value)}
              placeholder="Write your clarification question..."
              className="w-full px-3 py-2 text-[13.5px] border border-[#CBD5E1] rounded-lg focus:border-[#0284C7] focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <select
                  value={newQArea}
                  onChange={(e) => setNewQArea(e.target.value as ImpactArea)}
                  className="text-[12.5px] border border-[#CBD5E1] rounded-md px-2 py-1.5 bg-white"
                >
                  {IMPACT_AREAS.filter((a) => a !== 'All').map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
                <select
                  value={newQPriority}
                  onChange={(e) => setNewQPriority(e.target.value as QuestionPriority)}
                  className="text-[12.5px] border border-[#CBD5E1] rounded-md px-2 py-1.5 bg-white"
                >
                  <option value="High">High priority</option>
                  <option value="Medium">Medium priority</option>
                  <option value="Low">Low priority</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddQuestion(false)}
                  className="px-3 py-1.5 text-[12.5px] text-[#475569] hover:text-[#0F172A]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-[12.5px] font-semibold rounded-lg bg-[#0284C7] text-white hover:bg-[#0369A1]"
                >
                  Add question
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="space-y-3">
          {filteredQuestions.length === 0 ? (
            <div className="bg-white border border-[#E2E8F0] rounded-xl px-5 py-10 text-center text-[13.5px] text-[#64748B]">
              No clarification questions in this view.
            </div>
          ) : (
            filteredQuestions.map((q) => {
              const isEditingThis = editingQuestionId === q.id;
              const isSelectedForAnswer = activeQuestionCode === q.code;
              const relatedTitles = q.relatedReqCodes
                .map((c) => ({ code: c, title: reqTitleMap.get(c) }))
                .filter((item): item is { code: string; title: string } => Boolean(item.title));

              return (
                <div
                  key={q.id}
                  className={`bg-white border rounded-2xl p-5 space-y-2.5 transition-all shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${
                    isSelectedForAnswer ? 'border-[#0284C7] ring-1 ring-[#0284C7]/25' : 'border-[#E2E8F0]'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px]">
                    <span
                      className={`font-semibold ${
                        q.priority === 'High'
                          ? 'text-[#B91C1C]'
                          : q.priority === 'Medium'
                            ? 'text-[#B45309]'
                            : 'text-[#475569]'
                      }`}
                    >
                      {q.priority} priority
                    </span>
                    <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                    <span className="text-[#64748B]">{q.impactArea}</span>
                    {q.status !== 'Open' && (
                      <>
                        <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                        <span className="text-[#15803D] font-medium">{q.status}</span>
                      </>
                    )}
                  </div>

                  {isEditingThis ? (
                    <div className="space-y-2">
                      <input
                        autoFocus
                        type="text"
                        value={editQText}
                        onChange={(e) => setEditQText(e.target.value)}
                        className="w-full px-3 py-2 text-[14px] border border-[#0284C7] rounded-lg focus:outline-none"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveQuestionEdit(q.id)}
                          className="px-3 py-1 text-[12px] font-semibold rounded-md bg-[#0284C7] text-white"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingQuestionId(null);
                            setEditQText('');
                          }}
                          className="px-3 py-1 text-[12px] text-[#475569]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <h3 className="text-[15.5px] font-semibold text-[#0F172A] leading-snug">
                        {q.question}
                      </h3>
                      <p className="text-[13.5px] text-[#475569] leading-relaxed">
                        {q.whyItMatters}
                      </p>
                    </>
                  )}

                  {relatedTitles.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-[#64748B]">
                      <span>Related:</span>
                      {relatedTitles.map((item) => (
                        <button
                          key={item.code}
                          type="button"
                          onClick={() => onFocusRequirement(item.code)}
                          className="text-[#0284C7] font-medium hover:underline"
                        >
                          {item.title}
                        </button>
                      ))}
                    </div>
                  )}

                  {q.answerText && (
                    <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-3 py-2 text-[13px] text-[#166534]">
                      <span className="font-semibold">Recorded answer: </span>
                      {q.answerText}
                    </div>
                  )}

                  {q.status === 'Open' && !isEditingThis && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openQuestionResponse(q.code)}
                        className="px-3.5 py-1.5 text-[12.5px] font-semibold rounded-lg bg-[#0284C7] text-white hover:bg-[#0369A1]"
                      >
                        Answer
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingQuestionId(q.id);
                          setEditQText(q.question);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] font-medium rounded-lg border border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC]"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopySingleQuestion(q.question)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] font-medium rounded-lg border border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC]"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </button>
                      <button
                        type="button"
                        disabled={rewritingId === q.id}
                        onClick={() => void handleRewriteQuestion(q.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] text-[#475569] hover:text-[#0F172A]"
                      >
                        {rewritingId === q.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Wand2 className="w-3 h-3" />
                        )}
                        <span>Simplify</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDismissQuestion(q.id, 'Dismissed')}
                        className="px-2 py-1.5 text-[12px] text-[#64748B] hover:text-[#B91C1C]"
                      >
                        Remove
                      </button>
                    </div>
                  )}

                  {q.status === 'Dismissed' && (
                    <button
                      type="button"
                      onClick={() => void handleDismissQuestion(q.id, 'Open')}
                      className="text-[12.5px] font-medium text-[#0284C7] hover:underline"
                    >
                      Restore question
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Section 4: Change History (Collapsed by default) */}
      {resolvedChanges.length > 0 && (
        <section className="pt-2 border-t border-[#E2E8F0] space-y-3">
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            aria-expanded={showHistory}
            className="inline-flex items-center gap-2 text-[14px] font-semibold text-[#334155] hover:text-[#0F172A]"
          >
            {showHistory ? (
              <ChevronDown className="w-4 h-4 text-[#64748B]" />
            ) : (
              <ChevronRight className="w-4 h-4 text-[#64748B]" />
            )}
            <span>Change history ({resolvedChanges.length})</span>
          </button>

          {showHistory && (
            <div className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#F1F5F9] text-[13px]">
              {resolvedChanges.map((c) => (
                <div key={c.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <span className="text-[#1E293B] truncate">{c.summary}</span>
                  <span
                    className={`font-semibold shrink-0 ${
                      c.status === 'Accepted' ? 'text-[#15803D]' : 'text-[#64748B]'
                    }`}
                  >
                    {c.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Continue Action */}
      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={onNavigateGraph}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0284C7] text-white text-[13.5px] font-semibold hover:bg-[#0369A1] transition-colors shadow-sm"
        >
          <span>Continue to Graph</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
