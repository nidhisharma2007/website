import React, { useMemo, useState } from 'react';
import {
  FileDown,
  Copy,
  Edit3,
  Check,
  X,
  RefreshCw,
  Loader2,
  ArrowRight,
  MessageSquareText,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import type { BriefSection, ProjectState } from '../../shared/types';
import { api } from '../lib/api';
import { MarkdownLite } from './MarkdownLite';
import { VisualGallery, getVisualSources } from './VisualGallery';

interface BriefTabProps {
  project: ProjectState;
  onProjectUpdate: (project: ProjectState) => void;
  onNavigateRequest: () => void;
  onNavigateClarify: () => void;
  onOpenAssistantWithPrompt: (prompt: string) => void;
  onFocusRequirement: (reqCode: string) => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

const SUGGESTED_BRIEF_PROMPT =
  'Generate a complete professional project brief using my original project information, validated requirements and approved clarifications. Include the project overview, objectives, scope, features, functional and non-functional requirements, deliverables, technical details, dependencies and pending information.';

export function BriefTab({
  project,
  onProjectUpdate,
  onNavigateRequest,
  onNavigateClarify,
  onOpenAssistantWithPrompt,
  onFocusRequirement,
  onError,
  onNotice,
}: BriefTabProps) {
  const [briefInstruction, setBriefInstruction] = useState(SUGGESTED_BRIEF_PROMPT);
  const [isGenerating, setIsGenerating] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [regeneratingKey, setRegeneratingKey] = useState<string | null>(null);
  const [showChecklist, setShowChecklist] = useState(false);
  const [showExclusions, setShowExclusions] = useState(false);
  const [showOpenQuestions, setShowOpenQuestions] = useState(false);

  const visualImages = useMemo(() => getVisualSources(project.sources), [project.sources]);

  const linkedTitlesBySourceId = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const img of visualImages) {
      const textLower = img.originalText.toLowerCase();
      const matches = project.requirements
        .filter(
          (r) =>
            r.sourceId === img.id ||
            (r.sourcePhrase && textLower.includes(r.sourcePhrase.trim().toLowerCase()))
        )
        .map((r) => r.title);
      if (matches.length > 0) map.set(img.id, matches);
    }
    return map;
  }, [project.requirements, visualImages]);

  async function handleGenerate() {
    setIsGenerating(true);
    try {
      const prompt = briefInstruction.trim() || SUGGESTED_BRIEF_PROMPT;
      const res = await api.generateBrief(project.id, prompt);
      onProjectUpdate(res.project);
      onNotice('Project brief generated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to generate project brief.');
    } finally {
      setIsGenerating(false);
    }
  }

  function startEdit(section: BriefSection) {
    setEditingKey(section.key);
    setEditContent(section.content);
  }

  async function saveSection(key: string) {
    setIsSaving(true);
    try {
      const res = await api.updateBriefSection(project.id, key, editContent);
      onProjectUpdate(res.project);
      setEditingKey(null);
      onNotice('Section saved.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not save section.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRegenerateSection(section: BriefSection) {
    setRegeneratingKey(section.key);
    try {
      const res = await api.regenerateBriefSection(project.id, section.key);
      onProjectUpdate(res.project);
      onNotice(`Refreshed "${section.title}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not regenerate section.');
    } finally {
      setRegeneratingKey(null);
    }
  }

  async function handleToggleCheck(itemId: string, nextChecked: boolean) {
    try {
      const res = await api.toggleChecklistItem(project.id, itemId, nextChecked);
      onProjectUpdate(res.project);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not update checklist.');
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      onNotice(label);
    } catch {
      onError('Clipboard copy was blocked by the browser.');
    }
  }

  async function copyFullBrief() {
    if (!project.brief) return;
    const text = [
      project.brief.title,
      project.meta.field ? `Project type: ${project.meta.field}` : '',
      '',
      ...project.brief.sections.map((s) => `${s.title}\n${s.content}\n`),
      'Confirmed Deliverables Checklist',
      ...project.brief.deliverablesChecklist.map(
        (d) => `- [${d.checked ? 'x' : ' '}] ${d.label}${d.reqTitle ? ` (${d.reqTitle})` : ''}`
      ),
    ]
      .filter((l, i, arr) => l !== '' || arr[i - 1] !== '')
      .join('\n');
    await copyText(text, 'Copied complete project brief.');
  }

  // Initial Empty State matching prompt requirements
  if (!project.brief) {
    const canGenerate = project.requirements.length > 0;
    return (
      <div className="max-w-[780px] mx-auto px-5 sm:px-8 py-12 space-y-6">
        <p className="text-[11px] font-semibold tracking-[0.1em] uppercase text-[#0284C7]">
          Step 6 · Project Brief
        </p>

        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-7 sm:p-10 space-y-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="space-y-2">
            <h1 className="text-[28px] font-bold tracking-tight text-[#0F172A] leading-tight [text-wrap:balance]">
              Your project brief is ready to be created.
            </h1>
            <p className="text-[15px] text-[#475569] leading-relaxed max-w-[60ch]">
              Only confirmed information is written as agreed scope. Any missing or open items are clearly marked as pending.
            </p>
          </div>

          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="brief-prompt"
                className="text-[12px] font-semibold text-[#475569]"
              >
                Suggested instruction (customisable)
              </label>
              {briefInstruction !== SUGGESTED_BRIEF_PROMPT && (
                <button
                  type="button"
                  onClick={() => setBriefInstruction(SUGGESTED_BRIEF_PROMPT)}
                  className="text-[12px] font-medium text-[#0284C7] hover:underline"
                >
                  Reset
                </button>
              )}
            </div>
            <textarea
              id="brief-prompt"
              rows={4}
              value={briefInstruction}
              onChange={(e) => setBriefInstruction(e.target.value)}
              className="w-full resize-y bg-white border border-[#CBD5E1] rounded-lg px-3.5 py-2.5 text-[14px] text-[#0F172A] leading-relaxed focus:border-[#0284C7] focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    briefInstruction.trim() || SUGGESTED_BRIEF_PROMPT,
                    'Suggested prompt copied.'
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium rounded-lg border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onOpenAssistantWithPrompt(briefInstruction.trim() || SUGGESTED_BRIEF_PROMPT)
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-medium rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F1F5F9]"
              >
                <MessageSquareText className="w-3.5 h-3.5 text-[#0284C7]" />
                <span>Open in Project Assistant</span>
              </button>
            </div>
          </div>

          <div>
            {canGenerate ? (
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => void handleGenerate()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0284C7] text-white text-[13.5px] font-semibold hover:bg-[#0369A1] disabled:opacity-50"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Generating project brief...</span>
                  </>
                ) : (
                  <>
                    <span>Generate Project Brief</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={onNavigateRequest}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0284C7] text-white text-[13.5px] font-semibold hover:bg-[#0369A1]"
              >
                <span>Start in Request</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const completedCount = project.brief.deliverablesChecklist.filter((i) => i.checked).length;
  const excludedReqs = project.requirements.filter((r) => r.status === 'Excluded');
  const openQuestions = project.questions.filter((q) => q.status === 'Open');

  return (
    <div className="max-w-[1180px] mx-auto px-5 sm:px-8 py-8 space-y-6 pb-24">
      {/* Header & Document Actions */}
      <header className="space-y-4">
        <div className="space-y-1.5 max-w-[72ch]">
          <p className="text-[11px] font-semibold tracking-[0.1em] uppercase text-[#0284C7]">
            Step 6 · Project Brief
          </p>
          <h1 className="text-[26px] sm:text-[30px] font-bold tracking-tight text-[#0F172A] leading-tight [text-wrap:balance]">
            {project.brief.title}
          </h1>
          <p className="text-[14px] text-[#475569] leading-relaxed">
            Only confirmed information is written as agreed scope; everything else is clearly marked pending. Your manual edits are preserved.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void copyFullBrief()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold rounded-lg bg-[#0284C7] text-white hover:bg-[#0369A1]"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy brief</span>
          </button>
          <button
            type="button"
            disabled={isGenerating}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium rounded-lg border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50"
          >
            {isGenerating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0284C7]" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Regenerate all</span>
          </button>
          <a
            href={api.getExportUrl(project.id, 'docx')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Export DOCX</span>
          </a>
          <a
            href={api.getExportUrl(project.id, 'pdf')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-semibold rounded-lg bg-[#061320] text-white hover:bg-[#163046]"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </a>
        </div>
      </header>

      {/* Two-Column Document + Side Summary Rail (matching reference screenshot) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Continuous Document Sheet */}
        <article className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-2xl shadow-[0_2px_12px_rgba(15,23,42,0.04)] overflow-hidden">
          <div className="divide-y divide-[#E6EAF0]">
            {project.brief.sections.map((section, idx) => {
              const isEditing = editingKey === section.key;
              const isRegenerating = regeneratingKey === section.key;
              return (
                <section key={section.id} className="px-6 sm:px-9 py-6 sm:py-7 space-y-3">
                  <div className="space-y-0.5">
                    <h2 className="text-[17px] font-bold text-[#0F172A] tracking-tight">
                      {idx + 1}. {section.title}
                    </h2>
                    {section.hasAssumptionsOrPending && (
                      <p className="text-[12px] text-[#B45309]">
                        Contains pending items awaiting confirmation
                      </p>
                    )}
                  </div>

                {isEditing ? (
                  <div className="space-y-2.5">
                    <textarea
                      rows={6}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-[14px] leading-relaxed border border-[#0284C7] rounded-lg focus:outline-none resize-y"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void saveSection(section.key)}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 text-[12.5px] font-semibold rounded-lg bg-[#0284C7] text-white hover:bg-[#0369A1] disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{isSaving ? 'Saving...' : 'Save section'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingKey(null)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-[12.5px] font-medium rounded-lg border border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC]"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Cancel</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <MarkdownLite
                      content={section.content}
                      className="text-[14.5px] text-[#334155] leading-relaxed"
                    />
                    <div className="pt-2 flex flex-wrap items-center gap-2 border-t border-[#F1F5F9]">
                      <button
                        type="button"
                        onClick={() => startEdit(section)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium rounded-md border border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC]"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(`${section.title}\n${section.content}`, `Copied "${section.title}".`)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium rounded-md border border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC]"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </button>
                      <button
                        type="button"
                        disabled={isRegenerating}
                        onClick={() => void handleRegenerateSection(section)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium rounded-md border border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50"
                      >
                        {isRegenerating ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[#0284C7]" />
                        ) : (
                          <RefreshCw className="w-3 h-3" />
                        )}
                        <span>Regenerate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenAssistantWithPrompt(
                            `Please rewrite the "${section.title}" section to make it clearer, sharper, and ready to share with stakeholders.`
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] font-medium text-[#0284C7] hover:underline"
                      >
                        <MessageSquareText className="w-3 h-3" />
                        <span>Ask AI to rewrite</span>
                      </button>
                    </div>
                  </>
                )}
              </section>
            );
          })}
          </div>

          {visualImages.length > 0 && (
            <section className="px-6 sm:px-9 py-6 sm:py-7 border-t border-[#E6EAF0] bg-[#FAFBFD] space-y-4">
              <div className="space-y-0.5">
                <h2 className="text-[16px] font-semibold text-[#0F172A]">
                  Visual supporting material
                </h2>
                <p className="text-[13px] text-[#64748B]">
                  {visualImages.length === 1
                    ? '1 uploaded visual reference attached to this brief.'
                    : `${visualImages.length} uploaded visual references attached to this brief.`}{' '}
                  Click any image to enlarge and review its extracted notes.
                </p>
              </div>
              <VisualGallery
                images={visualImages}
                columnsClass="columns-1 sm:columns-2 gap-4"
                linkedTitlesBySourceId={linkedTitlesBySourceId}
              />
            </section>
          )}
        </article>

        {/* Collapsible Secondary Rail */}
        <aside className="lg:col-span-4 space-y-3 lg:sticky lg:top-[76px]">
          {/* Confirmed Deliverables Checklist (Collapsible) */}
          <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <button
              type="button"
              onClick={() => setShowChecklist((v) => !v)}
              aria-expanded={showChecklist}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#FAFBFD] transition-colors"
            >
              <div className="space-y-0.5">
                <h2 className="text-[14px] font-semibold text-[#0F172A]">
                  Deliverables checklist
                </h2>
                <p className="text-[12px] text-[#64748B] tabular-nums">
                  {completedCount} of {project.brief.deliverablesChecklist.length} checked
                </p>
              </div>
              {showChecklist ? (
                <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#64748B] shrink-0" />
              )}
            </button>

            {showChecklist && (
              <div className="px-5 pb-4 pt-2 border-t border-[#F1F5F9]">
                {project.brief.deliverablesChecklist.length === 0 ? (
                  <p className="text-[12.5px] text-[#64748B] italic">
                    No confirmed deliverables listed.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {project.brief.deliverablesChecklist.map((item) => (
                      <label
                        key={item.id}
                        className="flex items-start gap-2.5 cursor-pointer text-[13px] leading-snug"
                      >
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={(e) => void handleToggleCheck(item.id, e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-[#CBD5E1] accent-[#0284C7]"
                        />
                        <span
                          className={
                            item.checked ? 'line-through text-[#94A3B8]' : 'text-[#1E293B]'
                          }
                        >
                          {item.label}
                          {item.reqTitle && item.reqCode && (
                            <>
                              {' '}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  onFocusRequirement(item.reqCode!);
                                }}
                                className="text-[11.5px] text-[#0284C7] hover:underline"
                              >
                                (view source)
                              </button>
                            </>
                          )}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Explicit Exclusions (Collapsible) */}
          <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <button
              type="button"
              onClick={() => setShowExclusions((v) => !v)}
              aria-expanded={showExclusions}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#FAFBFD] transition-colors"
            >
              <div className="space-y-0.5">
                <h2 className="text-[14px] font-semibold text-[#0F172A]">Explicit exclusions</h2>
                <p className="text-[12px] text-[#64748B] tabular-nums">
                  {excludedReqs.length === 0
                    ? 'None recorded'
                    : `${excludedReqs.length} item${excludedReqs.length === 1 ? '' : 's'}`}
                </p>
              </div>
              {showExclusions ? (
                <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#64748B] shrink-0" />
              )}
            </button>
            {showExclusions && (
              <div className="px-5 pb-4 pt-2 border-t border-[#F1F5F9]">
                {excludedReqs.length === 0 ? (
                  <p className="text-[12.5px] text-[#64748B] italic">No explicit exclusions.</p>
                ) : (
                  <ul className="space-y-1.5 text-[13px] text-[#475569] list-disc pl-4 marker:text-[#E11D48]">
                    {excludedReqs.map((req) => (
                      <li key={req.id}>{req.title}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Open Questions (Collapsible) */}
          <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <button
              type="button"
              onClick={() => setShowOpenQuestions((v) => !v)}
              aria-expanded={showOpenQuestions}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#FAFBFD] transition-colors"
            >
              <div className="space-y-0.5">
                <h2 className="text-[14px] font-semibold text-[#0F172A]">Open questions</h2>
                <p className="text-[12px] text-[#64748B] tabular-nums">
                  {openQuestions.length === 0
                    ? 'All resolved'
                    : `${openQuestions.length} awaiting answer`}
                </p>
              </div>
              {showOpenQuestions ? (
                <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#64748B] shrink-0" />
              )}
            </button>
            {showOpenQuestions && (
              <div className="px-5 pb-4 pt-2 border-t border-[#F1F5F9] space-y-2.5">
                {openQuestions.length === 0 ? (
                  <p className="text-[12.5px] text-[#64748B] italic">
                    No open questions remaining.
                  </p>
                ) : (
                  <>
                    <ol className="space-y-2 text-[13px] text-[#0284C7] list-decimal pl-4">
                      {openQuestions.slice(0, 6).map((q) => (
                        <li key={q.id}>
                          <button
                            type="button"
                            onClick={onNavigateClarify}
                            className="text-left hover:underline leading-snug"
                          >
                            {q.question}
                          </button>
                        </li>
                      ))}
                    </ol>
                    <button
                      type="button"
                      onClick={onNavigateClarify}
                      className="text-[12px] font-semibold text-[#0284C7] hover:underline"
                    >
                      Open Clarify →
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
