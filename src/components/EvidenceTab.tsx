import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  ChevronDown,
  ChevronRight,
  Edit3,
  Check,
  X,
  ArrowRight,
  FileText,
  Maximize2,
} from 'lucide-react';
import type { ProjectSource, ProjectState, RequirementItem, RequirementStatus } from '../../shared/types';
import { api } from '../lib/api';
import { StatusLabel } from './StatusLabel';
import { ImageLightboxModal } from './VisualGallery';

interface EvidenceTabProps {
  project: ProjectState;
  initialStatusFilter: 'All' | RequirementStatus;
  focusedReqCode: string | null;
  onClearFocus: () => void;
  onProjectUpdate: (project: ProjectState) => void;
  onNavigateRequest: () => void;
  onNavigateClarify: () => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

interface TextSegment {
  text: string;
  req?: RequirementItem;
}

function getHighlightClasses(status: RequirementStatus, isSelected: boolean): string {
  if (status === 'Confirmed') {
    return isSelected
      ? 'bg-[#BBF7D0] text-[#052E16] border-b-2 border-[#16A34A] rounded-sm px-0.5 cursor-pointer font-medium'
      : 'bg-[#DCFCE7]/80 text-[#0F172A] border-b-2 border-[#16A34A] rounded-sm px-0.5 cursor-pointer hover:bg-[#BBF7D0]/80';
  }
  if (status === 'Unclear') {
    return isSelected
      ? 'bg-[#FDE68A] text-[#451A03] border-b-2 border-[#D97706] rounded-sm px-0.5 cursor-pointer font-medium'
      : 'bg-[#FEF3C7]/90 text-[#0F172A] border-b-2 border-[#D97706] rounded-sm px-0.5 cursor-pointer hover:bg-[#FDE68A]/80';
  }
  if (status === 'Excluded') {
    return isSelected
      ? 'bg-[#FECDD3] text-[#4C0519] border-b-2 border-[#E11D48] rounded-sm px-0.5 cursor-pointer font-medium'
      : 'bg-[#FFE4E6]/90 text-[#0F172A] border-b-2 border-[#E11D48] rounded-sm px-0.5 cursor-pointer hover:bg-[#FECDD3]/80';
  }
  return '';
}

function buildHighlightedSegments(
  sourceText: string,
  reqsForSource: RequirementItem[]
): TextSegment[] {
  const matches: Array<{ start: number; end: number; req: RequirementItem }> = [];
  const lowerSource = sourceText.toLowerCase();

  for (const req of reqsForSource) {
    if (!req.sourcePhrase || req.status === 'Missing') continue;
    const phrase = req.sourcePhrase.trim();
    if (phrase.length < 2) continue;
    const idx = lowerSource.indexOf(phrase.toLowerCase());
    if (idx === -1) continue;
    const end = idx + phrase.length;
    const overlaps = matches.some((m) => idx < m.end && end > m.start);
    if (!overlaps) {
      matches.push({ start: idx, end, req });
    }
  }

  matches.sort((a, b) => a.start - b.start);

  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const m of matches) {
    if (m.start > cursor) {
      segments.push({ text: sourceText.slice(cursor, m.start) });
    }
    segments.push({ text: sourceText.slice(m.start, m.end), req: m.req });
    cursor = m.end;
  }
  if (cursor < sourceText.length) {
    segments.push({ text: sourceText.slice(cursor) });
  }
  return segments;
}

export function EvidenceTab({
  project,
  initialStatusFilter,
  focusedReqCode,
  onClearFocus,
  onProjectUpdate,
  onNavigateRequest,
  onNavigateClarify,
  onError,
  onNotice,
}: EvidenceTabProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | RequirementStatus>(initialStatusFilter);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSourceId, setSelectedSourceId] = useState<string>(project.sources[0]?.id ?? '');
  const [selectedReqId, setSelectedReqId] = useState<string | null>(null);
  const [expandedReqId, setExpandedReqId] = useState<string | null>(null);
  const [editingReqId, setEditingReqId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    title: string;
    description: string;
    status: RequirementStatus;
    priority: 'High' | 'Medium' | 'Low';
    statusReason: string;
  } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [lightboxSource, setLightboxSource] = useState<ProjectSource | null>(null);

  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    setStatusFilter(initialStatusFilter);
  }, [initialStatusFilter]);

  useEffect(() => {
    if (project.sources.length > 0 && !project.sources.some((s) => s.id === selectedSourceId)) {
      setSelectedSourceId(project.sources[0].id);
    }
  }, [project.sources, selectedSourceId]);

  useEffect(() => {
    if (!focusedReqCode) return;
    const target = project.requirements.find((r) => r.code === focusedReqCode);
    if (target) {
      setStatusFilter('All');
      setSearchQuery('');
      setSelectedReqId(target.id);
      setExpandedReqId(target.id);
      if (target.sourceId) setSelectedSourceId(target.sourceId);
      window.setTimeout(() => {
        cardRefs.current.get(target.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
    }
    onClearFocus();
  }, [focusedReqCode, onClearFocus, project.requirements]);

  const counts = useMemo(
    () => ({
      All: project.requirements.length,
      Confirmed: project.requirements.filter((r) => r.status === 'Confirmed').length,
      Unclear: project.requirements.filter((r) => r.status === 'Unclear').length,
      Missing: project.requirements.filter((r) => r.status === 'Missing').length,
      Excluded: project.requirements.filter((r) => r.status === 'Excluded').length,
    }),
    [project.requirements]
  );

  const filteredRequirements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return project.requirements.filter((r) => {
      if (statusFilter !== 'All' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        (r.sourcePhrase && r.sourcePhrase.toLowerCase().includes(q)) ||
        r.category.toLowerCase().includes(q)
      );
    });
  }, [project.requirements, searchQuery, statusFilter]);

  const activeSource: ProjectSource | null = useMemo(() => {
    return project.sources.find((s) => s.id === selectedSourceId) ?? project.sources[0] ?? null;
  }, [project.sources, selectedSourceId]);

  const sourceSegments = useMemo(() => {
    if (!activeSource) return [];
    const reqsMatchingSource = project.requirements.filter(
      (r) =>
        r.status !== 'Missing' &&
        (r.sourceId === activeSource.id ||
          (r.sourcePhrase &&
            activeSource.originalText.toLowerCase().includes(r.sourcePhrase.trim().toLowerCase())))
    );
    return buildHighlightedSegments(activeSource.originalText, reqsMatchingSource);
  }, [activeSource, project.requirements]);

  const linkedTitlesForLightbox = useMemo(() => {
    if (!lightboxSource) return undefined;
    const textLower = lightboxSource.originalText.toLowerCase();
    const titles = project.requirements
      .filter(
        (r) =>
          r.sourceId === lightboxSource.id ||
          (r.sourcePhrase && textLower.includes(r.sourcePhrase.trim().toLowerCase()))
      )
      .map((r) => r.title);
    return titles.length > 0 ? titles : undefined;
  }, [lightboxSource, project.requirements]);

  if (project.requirements.length === 0) {
    return (
      <div className="max-w-[680px] mx-auto px-5 sm:px-8 py-16 text-center space-y-4">
        <p className="text-[11px] font-semibold tracking-[0.1em] uppercase text-[#0284C7]">
          Step 3 · Evidence Workspace
        </p>
        <h1 className="text-[24px] font-bold text-[#0F172A]">No requirements to validate yet</h1>
        <p className="text-[14.5px] text-[#475569] max-w-[52ch] mx-auto leading-relaxed">
          Submit your project details in <strong>Request</strong> and click{' '}
          <strong>Analyse Project</strong> to link each requirement back to your exact words.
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

  function handleSelectRequirement(req: RequirementItem) {
    setSelectedReqId(req.id);
    if (req.sourceId && project.sources.some((s) => s.id === req.sourceId)) {
      setSelectedSourceId(req.sourceId);
    } else if (req.sourcePhrase) {
      const match = project.sources.find((s) =>
        s.originalText.toLowerCase().includes(req.sourcePhrase!.trim().toLowerCase())
      );
      if (match) setSelectedSourceId(match.id);
    }
  }

  function handleClickHighlight(req: RequirementItem) {
    setStatusFilter('All');
    setSearchQuery('');
    setSelectedReqId(req.id);
    setExpandedReqId(req.id);
    window.setTimeout(() => {
      cardRefs.current.get(req.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  }

  function startEdit(req: RequirementItem) {
    setExpandedReqId(req.id);
    setEditingReqId(req.id);
    setEditDraft({
      title: req.title,
      description: req.description,
      status: req.status,
      priority: req.priority,
      statusReason: req.statusReason,
    });
  }

  async function saveEdit() {
    if (!editingReqId || !editDraft) return;
    setIsSaving(true);
    try {
      const res = await api.updateRequirement(project.id, editingReqId, editDraft);
      onProjectUpdate(res.project);
      setEditingReqId(null);
      setEditDraft(null);
      onNotice('Requirement updated across your workspace.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save requirement.');
    } finally {
      setIsSaving(false);
    }
  }

  async function quickUpdateStatus(req: RequirementItem, status: RequirementStatus, reason: string) {
    setIsSaving(true);
    try {
      const res = await api.updateRequirement(project.id, req.id, {
        status,
        statusReason: reason,
        approved: status === 'Confirmed',
      });
      onProjectUpdate(res.project);
      onNotice(`Marked "${req.title}" as ${status}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not update status.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="max-w-[1180px] mx-auto px-5 sm:px-8 py-8 space-y-6 pb-20">
      {/* Header */}
      <header className="space-y-1.5 max-w-[70ch]">
        <p className="text-[11px] font-semibold tracking-[0.1em] uppercase text-[#0284C7]">
          Step 3 · Evidence Workspace
        </p>
        <h1 className="text-[26px] sm:text-[30px] font-bold tracking-tight text-[#0F172A] leading-tight [text-wrap:balance]">
          Every requirement, traced to your exact words
        </h1>
        <p className="text-[14.5px] text-[#475569] leading-relaxed">
          Select a requirement or click any highlighted phrase in your original input to check the supporting wording.
        </p>
      </header>

      {/* Clean Two-Column Comparison Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Verbatim Original Project Information */}
        <section className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4 lg:sticky lg:top-[76px] shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[#0F172A]">Original input</h2>
            {project.sources.length > 1 && (
              <select
                aria-label="Select source"
                value={activeSource?.id ?? ''}
                onChange={(e) => setSelectedSourceId(e.target.value)}
                className="text-[12px] border border-[#CBD5E1] rounded-lg px-2 py-1 bg-[#F8FAFC] text-[#334155] max-w-[190px] focus:border-[#0284C7] focus:outline-none"
              >
                {project.sources.map((src) => (
                  <option key={src.id} value={src.id}>
                    {src.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          {activeSource ? (
            <>
              {activeSource.type === 'image' ? (
                <div className="space-y-3">
                  {/* Original visual evidence (untouched image) */}
                  <div className="bg-[#FAFBFD] border border-[#E2E8F0] rounded-xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[#0284C7]">
                        Original visual evidence
                      </span>
                      <span className="text-[11.5px] text-[#64748B] truncate max-w-[180px]">
                        {activeSource.title}
                      </span>
                    </div>
                    {activeSource.previewDataUrl ? (
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setLightboxSource(activeSource)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setLightboxSource(activeSource);
                          }
                        }}
                        aria-label={`Enlarge ${activeSource.title}`}
                        className="group relative overflow-hidden rounded-xl bg-[#E2E8F0]/50 cursor-zoom-in shadow-[0_1px_2px_rgba(15,23,42,0.06)] hover:shadow-[0_6px_18px_rgba(15,23,42,0.1)] transition-shadow duration-300"
                      >
                        <img
                          src={activeSource.previewDataUrl}
                          alt={activeSource.title}
                          className="w-full h-auto max-h-[300px] object-contain mx-auto block transition-transform duration-300 ease-out group-hover:scale-[1.02]"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#061320]/45 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200" />
                        <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/95 text-[#0F172A] text-[11.5px] font-medium shadow-sm opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>Enlarge</span>
                        </span>
                      </div>
                    ) : (
                      <p className="text-[12.5px] text-[#64748B] italic py-4 text-center">
                        Image preview unavailable for large file.
                      </p>
                    )}
                  </div>

                  {/* AI interpretation (OCR text + visual observations) */}
                  <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 max-h-[280px] overflow-y-auto panel-scroll space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                        AI interpretation
                      </span>
                      <span className="text-[11px] text-[#94A3B8]">
                        Extracted text &amp; notes
                      </span>
                    </div>
                    <p className="text-[13.5px] text-[#1E293B] leading-[1.7] whitespace-pre-wrap">
                      {sourceSegments.map((seg, i) =>
                        seg.req ? (
                          <button
                            key={i}
                            type="button"
                            onClick={() => handleClickHighlight(seg.req!)}
                            className={getHighlightClasses(
                              seg.req.status,
                              selectedReqId === seg.req.id
                            )}
                            title={`View: ${seg.req.title}`}
                          >
                            {seg.text}
                          </button>
                        ) : (
                          <React.Fragment key={i}>{seg.text}</React.Fragment>
                        )
                      )}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="bg-[#FAFBFD] border border-[#E2E8F0] rounded-xl p-4 max-h-[420px] overflow-y-auto panel-scroll space-y-3">
                  <div className="flex items-center gap-2 text-[12px] text-[#64748B]">
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-medium text-[#334155]">{activeSource.title}</span>
                  </div>
                  <p className="text-[14.5px] text-[#1E293B] leading-[1.75] whitespace-pre-wrap">
                    {sourceSegments.map((seg, i) =>
                      seg.req ? (
                        <button
                          key={i}
                          type="button"
                          onClick={() => handleClickHighlight(seg.req!)}
                          className={getHighlightClasses(
                            seg.req.status,
                            selectedReqId === seg.req.id
                          )}
                          title={`View: ${seg.req.title}`}
                        >
                          {seg.text}
                        </button>
                      ) : (
                        <React.Fragment key={i}>{seg.text}</React.Fragment>
                      )
                    )}
                  </p>
                </div>
              )}

              <div className="space-y-2 text-[12px] text-[#64748B]">
                <p className="leading-snug">
                  Original wording is never modified. Click a highlighted phrase to inspect the linked requirement.
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-[#475569]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#16A34A] inline-block" />
                    Confirmed
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#D97706] inline-block" />
                    Unclear
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-[#E11D48] inline-block" />
                    Excluded
                  </span>
                </div>
              </div>
            </>
          ) : (
            <p className="text-[13px] text-[#64748B]">No source wording available yet.</p>
          )}
        </section>

        {/* Right Column: Filtered Requirement Cards (Zero Artificial IDs) */}
        <section className="lg:col-span-7 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['All', 'Confirmed', 'Unclear', 'Missing', 'Excluded'] as const).map((status) => {
                const isActive = statusFilter === status;
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={`px-3 py-1.5 text-[12.5px] font-medium rounded-full transition-colors whitespace-nowrap tabular-nums ${
                      isActive
                        ? 'bg-[#061320] text-white'
                        : 'bg-white border border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    {status} ({counts[status]})
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search..."
                className="pl-8 pr-3 py-1.5 text-[12.5px] bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0284C7] focus:outline-none w-full sm:w-[175px]"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            {filteredRequirements.length === 0 ? (
              <div className="bg-white border border-[#E2E8F0] rounded-xl px-5 py-10 text-center text-[13.5px] text-[#64748B]">
                No requirements match this filter.
              </div>
            ) : (
              filteredRequirements.map((req) => {
                const isSelected = selectedReqId === req.id;
                const isExpanded = expandedReqId === req.id;
                const isEditing = editingReqId === req.id && editDraft;

                return (
                  <div
                    key={req.id}
                    ref={(el) => {
                      if (el) cardRefs.current.set(req.id, el);
                      else cardRefs.current.delete(req.id);
                    }}
                    className={`bg-white border rounded-xl overflow-hidden transition-all ${
                      isSelected
                        ? 'border-[#0284C7] ring-1 ring-[#0284C7]/25 shadow-sm'
                        : 'border-[#E2E8F0] hover:border-[#CBD5E1]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectRequirement(req);
                        setExpandedReqId(isExpanded ? null : req.id);
                        if (isExpanded && editingReqId === req.id) {
                          setEditingReqId(null);
                          setEditDraft(null);
                        }
                      }}
                      aria-expanded={isExpanded}
                      className="w-full text-left px-5 py-4 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <h3 className="text-[15px] font-semibold text-[#0F172A] leading-snug">
                            {req.title}
                          </h3>
                          <StatusLabel status={req.status} />
                        </div>
                        <p className="text-[13.5px] text-[#475569] leading-relaxed">
                          {req.description}
                        </p>
                        {req.status === 'Missing' ? (
                          <p className="text-[12.5px] italic text-[#64748B]">
                            No supporting source statement was provided.
                          </p>
                        ) : req.sourcePhrase ? (
                          <p className="text-[12.5px] text-[#334155] bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg px-2.5 py-1.5 inline-block max-w-full">
                            “{req.sourcePhrase}”
                          </p>
                        ) : null}
                      </div>
                      <span className="text-[#94A3B8] pt-1 shrink-0">
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="px-5 pb-4 pt-3 border-t border-[#F1F5F9] bg-[#FAFBFD] space-y-3">
                        {isEditing ? (
                          <div className="space-y-3">
                            <input
                              type="text"
                              value={editDraft.title}
                              onChange={(e) =>
                                setEditDraft({ ...editDraft, title: e.target.value })
                              }
                              className="w-full px-3 py-2 text-[13.5px] bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0284C7] focus:outline-none"
                            />
                            <textarea
                              rows={3}
                              value={editDraft.description}
                              onChange={(e) =>
                                setEditDraft({ ...editDraft, description: e.target.value })
                              }
                              className="w-full px-3 py-2 text-[13.5px] bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0284C7] focus:outline-none"
                            />
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <label className="text-[12px] text-[#475569] space-y-1">
                                <span>Status</span>
                                <select
                                  value={editDraft.status}
                                  onChange={(e) =>
                                    setEditDraft({
                                      ...editDraft,
                                      status: e.target.value as RequirementStatus,
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 text-[13px] bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0284C7] focus:outline-none"
                                >
                                  <option value="Confirmed">Confirmed</option>
                                  <option value="Unclear">Unclear</option>
                                  <option value="Missing">Missing</option>
                                  <option value="Excluded">Excluded</option>
                                </select>
                              </label>
                              <label className="text-[12px] text-[#475569] space-y-1">
                                <span>Priority</span>
                                <select
                                  value={editDraft.priority}
                                  onChange={(e) =>
                                    setEditDraft({
                                      ...editDraft,
                                      priority: e.target.value as 'High' | 'Medium' | 'Low',
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 text-[13px] bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0284C7] focus:outline-none"
                                >
                                  <option value="High">High</option>
                                  <option value="Medium">Medium</option>
                                  <option value="Low">Low</option>
                                </select>
                              </label>
                            </div>
                            <label className="block text-[12px] text-[#475569] space-y-1">
                              <span>Reason for classification</span>
                              <textarea
                                rows={2}
                                value={editDraft.statusReason}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, statusReason: e.target.value })
                                }
                                className="w-full px-3 py-1.5 text-[13px] bg-white border border-[#CBD5E1] rounded-lg focus:border-[#0284C7] focus:outline-none"
                              />
                            </label>
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => void saveEdit()}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] font-semibold rounded-lg bg-[#0284C7] text-white hover:bg-[#0369A1] disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>{isSaving ? 'Saving...' : 'Save'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingReqId(null);
                                  setEditDraft(null);
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-[12.5px] font-medium rounded-lg border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Cancel</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className="text-[13px] text-[#475569] leading-relaxed">
                              <span className="font-semibold text-[#0F172A]">Why: </span>
                              {req.statusReason}
                            </p>
                            <p className="text-[12px] text-[#64748B]">
                              {req.category}
                              <span aria-hidden="true"> · </span>
                              {req.perspective}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => startEdit(req)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium rounded-lg border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Edit</span>
                              </button>
                              {req.status !== 'Confirmed' && (
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() =>
                                    void quickUpdateStatus(
                                      req,
                                      'Confirmed',
                                      'Confirmed directly by user during evidence validation.'
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-[12px] font-medium rounded-lg border border-[#16A34A]/40 bg-white text-[#15803D] hover:bg-[#F0FDF4]"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Mark confirmed</span>
                                </button>
                              )}
                              {req.status !== 'Excluded' && (
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() =>
                                    void quickUpdateStatus(
                                      req,
                                      'Excluded',
                                      'Marked outside scope by user during evidence validation.'
                                    )
                                  }
                                  className="px-3 py-1.5 text-[12px] font-medium rounded-lg border border-[#CBD5E1] bg-white text-[#64748B] hover:text-[#BE123C] hover:border-[#FDA4AF]"
                                >
                                  Exclude
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Continue Action */}
      <div className="flex justify-end pt-3">
        <button
          type="button"
          onClick={onNavigateClarify}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0284C7] text-white text-[13.5px] font-semibold hover:bg-[#0369A1] transition-colors shadow-sm"
        >
          <span>Continue to Clarify</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
      <ImageLightboxModal
        source={lightboxSource}
        onClose={() => setLightboxSource(null)}
        linkedRequirementTitles={linkedTitlesForLightbox}
      />
    </div>
  );
}
