import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  ArrowRight,
  MessageSquare,
  FolderOpen,
} from 'lucide-react';
import type { ProjectState, ProjectSummaryRow, TabId } from '../../shared/types';

export const WORKFLOW_STEPS: Array<{
  id: TabId;
  num: number;
  label: string;
  subtitle: string;
}> = [
  { id: 'request', num: 1, label: 'Request', subtitle: 'Describe your project' },
  { id: 'analysis', num: 2, label: 'Analysis', subtitle: 'Understand the overview' },
  { id: 'evidence', num: 3, label: 'Evidence', subtitle: 'Verify every requirement' },
  { id: 'clarify', num: 4, label: 'Clarify', subtitle: 'Resolve gaps & questions' },
  { id: 'graph', num: 5, label: 'Graph', subtitle: 'Explore relationships' },
  { id: 'brief', num: 6, label: 'Brief', subtitle: 'Generate final document' },
];

interface WorkflowSidebarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  onGoOverview?: () => void;
  project: ProjectState | null;
  projects: ProjectSummaryRow[];
  isCreating: boolean;
  onNewChat: () => void;
  onSelectChat: (id: string) => void;
  onRenameChat: (id: string, title: string) => void;
  onDeleteChat: (id: string) => void;
}

export function getStepCompletedMap(project: ProjectState | null): Record<TabId, boolean> {
  if (!project) {
    return {
      request: false,
      analysis: false,
      evidence: false,
      clarify: false,
      graph: false,
      brief: false,
    };
  }
  const hasSources = project.sources.length > 0;
  const hasAnalysis = Boolean(project.meta.lastAnalyzedAt) || project.requirements.length > 0;
  const hasConfirmed = project.requirements.some((r) => r.status === 'Confirmed');
  const openQs = project.questions.filter((q) => q.status === 'Open').length;
  const pendingChgs = project.proposedChanges.filter((c) => c.status === 'Pending').length;
  const hasClarified =
    hasAnalysis &&
    (project.questions.some((q) => q.status === 'Answered') || (openQs === 0 && pendingChgs === 0));
  const hasGraph = project.relationships.length > 0;
  const hasBrief = Boolean(project.brief);

  return {
    request: hasSources && hasAnalysis,
    analysis: hasAnalysis,
    evidence: hasAnalysis && hasConfirmed,
    clarify: hasClarified,
    graph: hasGraph,
    brief: hasBrief,
  };
}

function formatRelativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (diffSec < 90) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return '1 day ago';
  if (diffDay < 7) return `${diffDay} days ago`;
  const diffWk = Math.floor(diffDay / 7);
  if (diffWk === 1) return '1 week ago';
  if (diffWk < 5) return `${diffWk} weeks ago`;
  return new Date(then).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function WorkflowSidebar({
  activeTab,
  onSelectTab,
  onGoOverview,
  project,
  projects,
  isCreating,
  onNewChat,
  onSelectChat,
  onRenameChat,
  onDeleteChat,
}: WorkflowSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllProjects, setShowAllProjects] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const completed = useMemo(() => getStepCompletedMap(project), [project]);
  const openQuestionsCount = project
    ? project.questions.filter((q) => q.status === 'Open').length
    : 0;
  const pendingChangesCount = project
    ? project.proposedChanges.filter((c) => c.status === 'Pending').length
    : 0;
  const clarifyNoticeCount = pendingChangesCount > 0 ? pendingChangesCount : openQuestionsCount;

  const activeFirstImage = useMemo(() => {
    return project?.sources.find((s) => s.type === 'image' && Boolean(s.previewDataUrl))
      ?.previewDataUrl;
  }, [project]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return q
      ? projects.filter(
          (p) => p.title.toLowerCase().includes(q) || (p.field && p.field.toLowerCase().includes(q))
        )
      : projects;
  }, [projects, searchQuery]);

  const displayedProjects =
    showAllProjects || searchQuery.trim() ? filteredProjects : filteredProjects.slice(0, 4);

  function submitRename(id: string) {
    const trimmed = renameDraft.trim();
    if (trimmed) onRenameChat(id, trimmed);
    setRenamingId(null);
  }

  return (
    <aside
      aria-label="BriefReady navigation"
      className="hidden lg:flex lg:flex-col w-[228px] shrink-0 h-screen sticky top-0 self-start bg-[#061320] text-white border-r border-white/[0.06] px-3 py-4 overflow-y-auto sidebar-scroll select-none"
    >
      {/* Brand Lockup — clicks back to Overview */}
      <button
        type="button"
        onClick={onGoOverview}
        className="flex items-center gap-3 px-1.5 mb-5 text-left rounded-xl py-1 hover:bg-white/[0.05] transition-colors"
        title="Back to BriefReady overview"
      >
        <div
          aria-hidden="true"
          className="w-9 h-9 rounded-xl bg-[#0EA5E9] text-white font-bold text-[18px] flex items-center justify-center shrink-0 font-display shadow-[0_4px_14px_rgba(14,165,233,0.35)]"
        >
          B
        </div>
        <div className="leading-tight min-w-0">
          <p className="text-[16px] font-bold text-white tracking-tight font-display truncate">
            BriefReady
          </p>
          <p className="text-[11px] text-slate-400 truncate mt-0.5">
            Turn ideas into clear briefs
          </p>
        </div>
      </button>

      {/* Primary New Project CTA */}
      <button
        type="button"
        disabled={isCreating}
        onClick={onNewChat}
        className="w-full h-11 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] active:scale-[0.99] text-white text-[13.5px] font-semibold flex items-center justify-center gap-2 transition-all shadow-[0_4px_14px_rgba(14,165,233,0.28)] disabled:opacity-60 mb-3.5 shrink-0"
      >
        <Plus className="w-4 h-4 stroke-[2.5]" />
        <span>New Project</span>
      </button>

      {/* Search Projects */}
      <div className="relative mb-6 shrink-0">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={searchInputRef}
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search projects..."
          aria-label="Search saved projects"
          className="w-full h-9 pl-8.5 pr-11 rounded-lg bg-[#0D2136] border border-white/[0.06] text-[12.5px] text-slate-100 placeholder:text-slate-400 focus:border-[#0EA5E9]/70 focus:outline-none transition-colors"
        />
        <span
          aria-hidden="true"
          className="hidden sm:inline-block absolute right-2.5 top-1/2 -translate-y-1/2 text-[10.5px] font-medium text-slate-400 font-mono"
        >
          ⌘K
        </span>
      </div>

      {/* Workflow Steps */}
      <div className="space-y-2 mb-6">
        <p className="px-2 text-[10.5px] font-semibold tracking-[0.09em] uppercase text-slate-400/90">
          Workflow steps
        </p>

        <nav aria-label="BriefReady workflow" className="space-y-1">
          {WORKFLOW_STEPS.map((step) => {
            const isActive = activeTab === step.id;
            const isDone = completed[step.id] && !isActive;

            return (
              <button
                key={step.id}
                type="button"
                onClick={() => onSelectTab(step.id)}
                aria-current={isActive ? 'step' : undefined}
                className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2.5 rounded-xl text-left transition-all ${
                  isActive
                    ? 'bg-[#12263A] border border-white/[0.08] text-white shadow-[0_2px_10px_rgba(0,0,0,0.2)]'
                    : 'border border-transparent text-slate-200 hover:bg-white/[0.05]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-full inline-flex items-center justify-center text-[12px] font-bold shrink-0 tabular-nums transition-colors ${
                      isActive
                        ? 'bg-[#0EA5E9] text-white shadow-[0_0_0_3px_rgba(14,165,233,0.22)]'
                        : 'bg-white text-[#061320]'
                    }`}
                  >
                    {step.num}
                  </span>
                  <span className="min-w-0 leading-tight">
                    <span
                      className={`block text-[13px] truncate ${
                        isActive ? 'font-semibold text-white' : 'font-medium text-slate-100'
                      }`}
                    >
                      {step.label}
                    </span>
                    <span className="block text-[11px] text-slate-400 truncate mt-0.5">
                      {step.subtitle}
                    </span>
                  </span>
                </span>

                <span className="shrink-0 flex items-center">
                  {isActive && step.id === 'request' ? (
                    <MessageSquare className="w-4 h-4 text-slate-400" />
                  ) : isDone ? (
                    <span
                      className="w-5 h-5 rounded-full border border-[#0EA5E9]/70 text-[#38BDF8] inline-flex items-center justify-center"
                      aria-label="Completed"
                    >
                      <Check className="w-3 h-3 stroke-[2.5]" />
                    </span>
                  ) : step.id === 'clarify' && clarifyNoticeCount > 0 ? (
                    <span
                      className={`min-w-[20px] h-5 px-1.5 rounded-full inline-flex items-center justify-center text-[10.5px] font-bold tabular-nums text-white ${
                        pendingChangesCount > 0 ? 'bg-amber-500' : 'bg-[#6D5DF6]'
                      }`}
                      title={
                        pendingChangesCount > 0
                          ? `${pendingChangesCount} proposed changes to review`
                          : `${openQuestionsCount} open questions`
                      }
                    >
                      {clarifyNoticeCount}
                    </span>
                  ) : null}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Recent Projects */}
      <div className="pt-4 mt-auto border-t border-white/[0.07] space-y-2">
        <p className="px-2 text-[10.5px] font-semibold tracking-[0.09em] uppercase text-slate-400/90">
          Recent projects
        </p>

        {displayedProjects.length === 0 ? (
          <p className="px-2 py-2 text-[12px] text-slate-400">No matching projects.</p>
        ) : (
          <div className="space-y-1">
            {displayedProjects.map((item) => {
              const isActive = item.id === project?.id;
              const isRenaming = renamingId === item.id;
              const thumbUrl = isActive ? activeFirstImage : undefined;

              if (isRenaming) {
                return (
                  <div
                    key={item.id}
                    className="px-2 py-1.5 flex items-center gap-1 bg-[#12263A] border border-[#0EA5E9] rounded-lg"
                  >
                    <input
                      autoFocus
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') submitRename(item.id);
                        if (e.key === 'Escape') setRenamingId(null);
                      }}
                      className="flex-1 min-w-0 bg-transparent text-[12px] text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => submitRename(item.id)}
                      className="p-0.5 text-[#38BDF8]"
                      aria-label="Save title"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingId(null)}
                      className="p-0.5 text-slate-400"
                      aria-label="Cancel rename"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              }

              return (
                <div
                  key={item.id}
                  onClick={() => onSelectChat(item.id)}
                  className={`group flex items-center gap-2.5 px-2 py-2 rounded-xl cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-[#12263A] text-white'
                      : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  {thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt=""
                      className="w-8 h-8 rounded-lg object-cover shrink-0 border border-white/10"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className={`w-8 h-8 rounded-lg shrink-0 inline-flex items-center justify-center text-[12px] font-bold ${
                        isActive
                          ? 'bg-[#0EA5E9]/20 text-[#38BDF8]'
                          : 'bg-[#102438] text-slate-300'
                      }`}
                    >
                      <FolderOpen className="w-4 h-4" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="text-[12.5px] font-medium truncate">
                      {item.title === 'New Chat' ? 'Untitled Project' : item.title}
                    </p>
                    <p className="text-[10.5px] text-slate-400 truncate mt-0.5 tabular-nums">
                      {formatRelativeTime(item.updatedAt)}
                    </p>
                  </div>

                  <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenamingId(item.id);
                        setRenameDraft(item.title);
                      }}
                      className="p-1 text-slate-400 hover:text-white rounded"
                      aria-label={`Rename ${item.title}`}
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteChat(item.id);
                      }}
                      className="p-1 text-slate-400 hover:text-rose-400 rounded"
                      aria-label={`Delete ${item.title}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {filteredProjects.length > 4 && !searchQuery.trim() && (
          <button
            type="button"
            onClick={() => setShowAllProjects((v) => !v)}
            className="w-full px-2 pt-1.5 flex items-center gap-1.5 text-[12px] font-medium text-slate-400 hover:text-white transition-colors"
          >
            <span>
              {showAllProjects
                ? 'Show fewer'
                : `View all projects (${filteredProjects.length})`}
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </aside>
  );
}

/** Mobile & Tablet horizontal numbered step strip */
export function MobileStepStrip({
  activeTab,
  onSelectTab,
  project,
}: {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  project: ProjectState | null;
}) {
  const completed = useMemo(() => getStepCompletedMap(project), [project]);
  const openQuestionsCount = project
    ? project.questions.filter((q) => q.status === 'Open').length
    : 0;
  const pendingChangesCount = project
    ? project.proposedChanges.filter((c) => c.status === 'Pending').length
    : 0;
  const clarifyNoticeCount = pendingChangesCount > 0 ? pendingChangesCount : openQuestionsCount;

  return (
    <nav
      aria-label="Workflow steps"
      className="lg:hidden sticky top-[60px] z-20 bg-[#061320] px-3 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
    >
      {WORKFLOW_STEPS.map((step) => {
        const isActive = activeTab === step.id;
        const isDone = completed[step.id] && !isActive;
        return (
          <button
            key={step.id}
            type="button"
            onClick={() => onSelectTab(step.id)}
            aria-current={isActive ? 'step' : undefined}
            className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl shrink-0 transition-colors ${
              isActive
                ? 'bg-[#12263A] text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <span
              className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-[11.5px] font-bold tabular-nums ${
                isActive
                  ? 'bg-[#0EA5E9] text-white'
                  : isDone
                    ? 'bg-[#0EA5E9]/20 text-[#38BDF8]'
                    : 'bg-white text-[#061320]'
              }`}
            >
              {isDone ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : step.num}
            </span>
            {isActive && (
              <span className="text-[12.5px] font-semibold whitespace-nowrap">{step.label}</span>
            )}
            {step.id === 'clarify' && clarifyNoticeCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#6D5DF6] text-white text-[10px] font-bold tabular-nums inline-flex items-center justify-center">
                {clarifyNoticeCount}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
