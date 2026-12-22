import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  Loader2,
  Plus,
  RotateCcw,
  Settings,
  Sparkles,
  X,
  Box,
  Check,
} from 'lucide-react';
import type {
  AiSettingsStatus,
  ProjectState,
  ProjectSummaryRow,
  RequirementStatus,
  TabId,
} from '../shared/types';
import { api } from './lib/api';
import { WorkflowSidebar, MobileStepStrip, WORKFLOW_STEPS } from './components/WorkflowSidebar';
import { OverviewLanding } from './components/OverviewLanding';
import { RequestTab } from './components/RequestTab';
import { AnalysisTab } from './components/AnalysisTab';
import { EvidenceTab } from './components/EvidenceTab';
import { ClarifyTab } from './components/ClarifyTab';
import { GraphTab } from './components/GraphTab';
import { BriefTab } from './components/BriefTab';
import { ProjectChatbot } from './components/ProjectChatbot';
import { QuickGuideModal } from './components/QuickGuideModal';
import { AiSettingsModal } from './components/AiSettingsModal';

const VALID_TABS: TabId[] = ['request', 'analysis', 'evidence', 'clarify', 'graph', 'brief'];

function parseRouteFromHash(): { viewMode: 'overview' | 'workspace'; tab: TabId } {
  if (typeof window === 'undefined') return { viewMode: 'overview', tab: 'request' };
  const raw = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
  if (raw.startsWith('workspace')) {
    const parts = raw.split('/');
    const candidate = parts[1] as TabId | undefined;
    if (candidate && VALID_TABS.includes(candidate)) {
      return { viewMode: 'workspace', tab: candidate };
    }
    return { viewMode: 'workspace', tab: 'request' };
  }
  return { viewMode: 'overview', tab: 'request' };
}

function buildHash(viewMode: 'overview' | 'workspace', tab: TabId): string {
  return viewMode === 'overview' ? '#/' : `#/workspace/${tab}`;
}

export default function App() {
  const initialRoute = parseRouteFromHash();
  const [viewMode, setViewMode] = useState<'overview' | 'workspace'>(initialRoute.viewMode);
  const [projects, setProjects] = useState<ProjectSummaryRow[]>([]);
  const [activeProject, setActiveProject] = useState<ProjectState | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>(initialRoute.tab);
  const [evidenceFilter, setEvidenceFilter] = useState<'All' | RequirementStatus>('All');
  const [focusedReqCode, setFocusedReqCode] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [isSendingHero, setIsSendingHero] = useState(false);
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  const [assistantPrefill, setAssistantPrefill] = useState<string | null>(null);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiSettingsStatus | null>(null);
  const [isProjectMenuOpen, setIsProjectMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ kind: 'error' | 'notice'; text: string } | null>(null);

  const projectMenuRef = useRef<HTMLDivElement | null>(null);

  const showError = useCallback((text: string) => {
    setToast({ kind: 'error', text });
  }, []);

  const showNotice = useCallback((text: string) => {
    setToast({ kind: 'notice', text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!isProjectMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (!projectMenuRef.current?.contains(e.target as Node)) {
        setIsProjectMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [isProjectMenuOpen]);

  const refreshProjectList = useCallback(async () => {
    const res = await api.listProjects();
    setProjects(res.projects);
    return res.projects;
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const list = await api.listProjects();
        if (!mounted) return;
        setProjects(list.projects);
        void api
          .getAiSettings()
          .then((res) => {
            if (mounted) setAiStatus(res.status);
          })
          .catch(() => {});
        if (list.projects.length > 0) {
          const loaded = await api.getProject(list.projects[0].id);
          if (!mounted) return;
          setActiveProject(loaded.project);
        } else {
          const created = await api.createProject();
          if (!mounted) return;
          setActiveProject(created.project);
          await refreshProjectList();
        }
      } catch (err) {
        if (mounted) {
          showError(err instanceof Error ? err.message : 'Unable to connect to BriefReady server.');
        }
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [refreshProjectList, showError]);

  const handleProjectUpdate = useCallback(
    (updated: ProjectState) => {
      setActiveProject(updated);
      void refreshProjectList().catch(() => {});
    },
    [refreshProjectList]
  );

  // Sync browser Back/Forward with viewMode & activeTab without reloading state
  useEffect(() => {
    const onPopState = () => {
      const next = parseRouteFromHash();
      setViewMode(next.viewMode);
      if (next.viewMode === 'workspace') {
        setActiveTab(next.tab);
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('popstate', onPopState);
    if (!window.location.hash) {
      window.history.replaceState(null, '', buildHash(viewMode, activeTab));
    }
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const navigateTo = useCallback((nextView: 'overview' | 'workspace', nextTab?: TabId) => {
    const targetTab = nextTab ?? activeTab;
    const nextHash = buildHash(nextView, targetTab);
    setViewMode(nextView);
    if (nextTab) setActiveTab(nextTab);
    if (window.location.hash !== nextHash) {
      window.history.pushState({ viewMode: nextView, tab: targetTab }, '', nextHash);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeTab]);

  const handleOpenStage = useCallback(
    (tab: TabId) => {
      navigateTo('workspace', tab);
    },
    [navigateTo]
  );

  const handleGoHome = useCallback(() => {
    navigateTo('overview');
  }, [navigateTo]);

  async function handleNewProject(openWorkspace = true) {
    setIsCreating(true);
    setIsProjectMenuOpen(false);
    try {
      const created = await api.createProject();
      setActiveProject(created.project);
      setEvidenceFilter('All');
      setFocusedReqCode(null);
      if (openWorkspace) {
        navigateTo('workspace', 'request');
      } else {
        setActiveTab('request');
      }
      await refreshProjectList();
      showNotice('Started a new project.');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not start a new project.');
    } finally {
      setIsCreating(false);
    }
  }

  async function handleSendHeroMessage(text: string) {
    setIsSendingHero(true);
    try {
      let target = activeProject;
      if (!target) {
        const created = await api.createProject();
        target = created.project;
        setActiveProject(target);
        await refreshProjectList();
      }
      const res = await api.sendRequestMessage(target.id, {
        text,
        sourceType: 'text',
        attachments: [],
      });
      handleProjectUpdate(res.project);
      setEvidenceFilter('All');
      setFocusedReqCode(null);
      navigateTo('workspace', 'request');
      showNotice('Message added to Request — click Analyse Project when ready.');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not send your message.');
    } finally {
      setIsSendingHero(false);
    }
  }

  async function handleSelectProject(projectId: string) {
    setIsProjectMenuOpen(false);
    if (activeProject?.id === projectId) {
      navigateTo('workspace', activeTab);
      return;
    }
    setIsLoading(true);
    try {
      const loaded = await api.getProject(projectId);
      setActiveProject(loaded.project);
      setEvidenceFilter('All');
      setFocusedReqCode(null);
      navigateTo('workspace', 'request');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not open project.');
    } finally {
      setIsLoading(false);
    }
  }

  async function handleRenameProject(projectId: string, title: string) {
    try {
      const res = await api.renameProject(projectId, title);
      if (activeProject?.id === projectId) {
        setActiveProject(res.project);
      }
      await refreshProjectList();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not rename project.');
    }
  }

  async function handleDeleteProject(projectId: string) {
    try {
      await api.deleteProject(projectId);
      const remaining = await refreshProjectList();
      if (activeProject?.id === projectId) {
        if (remaining.length > 0) {
          const next = await api.getProject(remaining[0].id);
          setActiveProject(next.project);
          setActiveTab('request');
        } else {
          await handleNewProject();
        }
      }
      showNotice('Project deleted.');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not delete project.');
    }
  }

  async function handleReanalyze() {
    if (!activeProject || isReanalyzing) return;
    setIsReanalyzing(true);
    try {
      const res = await api.analyzeProject(activeProject.id);
      handleProjectUpdate(res.project);
      showNotice('Project analysis refreshed.');
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Could not re-analyse project.');
    } finally {
      setIsReanalyzing(false);
    }
  }

  const handleSelectProjectWrapper = (id: string) => {
    void handleSelectProject(id);
  };

  const handleOpenEvidence = useCallback(
    (filter: 'All' | RequirementStatus = 'All') => {
      setEvidenceFilter(filter);
      navigateTo('workspace', 'evidence');
    },
    [navigateTo]
  );

  const handleFocusRequirement = useCallback(
    (reqCode: string) => {
      setEvidenceFilter('All');
      setFocusedReqCode(reqCode);
      navigateTo('workspace', 'evidence');
    },
    [navigateTo]
  );

  const handleOpenAssistantWithPrompt = useCallback((prompt: string) => {
    setAssistantPrefill(prompt);
    setIsAssistantOpen(true);
  }, []);

  const displayProjectTitle =
    activeProject?.meta.title && activeProject.meta.title !== 'New Chat'
      ? activeProject.meta.title
      : 'Untitled Project';

  if (viewMode === 'overview') {
    return (
      <div className="min-h-screen flex flex-col bg-[#061320] text-[#0F172A]">
        {/* Crisp 3-Zone Sticky Overview Navigation */}
        <header className="sticky top-0 z-40 h-[68px] bg-[#061320]/95 backdrop-blur-md border-b border-white/[0.08]">
          <div className="max-w-[1320px] h-full mx-auto px-6 lg:px-10 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="flex items-center gap-3 text-left shrink-0"
            >
              <div className="w-9 h-9 rounded-xl bg-[#0EA5E9] text-white font-bold text-[17px] flex items-center justify-center font-display shadow-[0_4px_14px_rgba(14,165,233,0.35)]">
                B
              </div>
              <span className="text-[17px] font-bold tracking-tight text-white font-display">
                BriefReady
              </span>
            </button>

            <nav className="hidden md:flex items-center gap-7 text-[14px] font-medium text-slate-300">
              <button
                type="button"
                onClick={() => document.getElementById('gallery')?.scrollIntoView({ behavior: 'smooth' })}
                className="hover:text-white transition-colors whitespace-nowrap"
              >
                Gallery
              </button>
              <button
                type="button"
                onClick={() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' })}
                className="hover:text-white transition-colors whitespace-nowrap"
              >
                How it works
              </button>
              <button
                type="button"
                onClick={() => handleOpenStage(activeTab)}
                className="hover:text-white transition-colors whitespace-nowrap"
              >
                Workspace
              </button>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                className="hover:text-white transition-colors whitespace-nowrap"
              >
                Settings
              </button>
            </nav>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors"
                aria-label="AI & API Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleOpenStage('request')}
                className="inline-flex items-center justify-center h-10 px-4 sm:px-5 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[13.5px] font-semibold transition-colors whitespace-nowrap"
              >
                Start a Project
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1">
          <OverviewLanding
            activeProject={activeProject}
            aiStatus={aiStatus}
            isSendingHero={isSendingHero}
            onStartProject={() => handleOpenStage('request')}
            onOpenStage={handleOpenStage}
            onSendHeroMessage={handleSendHeroMessage}
            onOpenSettings={() => setIsSettingsOpen(true)}
            onOpenGuide={() => setIsGuideOpen(true)}
          />
        </main>

        <QuickGuideModal open={isGuideOpen} onClose={() => setIsGuideOpen(false)} />
        <AiSettingsModal
          open={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          onStatusChange={setAiStatus}
          onNotice={showNotice}
          onError={showError}
        />

        {toast && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] sm:max-w-[500px]">
            <div
              className={`px-4 py-2.5 rounded-xl border shadow-lg flex items-center gap-3 text-[13px] ${
                toast.kind === 'error'
                  ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                  : 'bg-[#061320] border-white/15 text-white'
              }`}
            >
              <span className="leading-snug">{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="opacity-70 hover:opacity-100 shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const activeStageLabel =
    WORKFLOW_STEPS.find((s) => s.id === activeTab)?.label ?? 'Request';

  return (
    <div className="min-h-screen flex bg-[#F7F9FC] text-[#0F172A]">
      {/* Column 1: Persistent Compact Dark Midnight-Navy Sidebar */}
      <WorkflowSidebar
        activeTab={activeTab}
        onSelectTab={handleOpenStage}
        onGoOverview={handleGoHome}
        project={activeProject}
        projects={projects}
        isCreating={isCreating}
        onNewChat={() => void handleNewProject()}
        onSelectChat={handleSelectProjectWrapper}
        onRenameChat={(id, title) => void handleRenameProject(id, title)}
        onDeleteChat={(id) => void handleDeleteProject(id)}
      />

      {/* Right Shell: Clean 3-Zone Workspace Header + Main Stage */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-[60px] bg-white border-b border-[#E6EAF0] px-4 sm:px-6 grid grid-cols-[minmax(0,1fr)_auto_auto] lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 shrink-0">
          {/* Left: Logo (mobile) + Back to Home + Breadcrumb */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleGoHome}
              className="lg:hidden w-8 h-8 rounded-lg bg-[#0EA5E9] text-white font-bold text-[15px] flex items-center justify-center shrink-0 font-display"
              title="Back to BriefReady home"
              aria-label="Back to BriefReady home"
            >
              B
            </button>

            <button
              type="button"
              onClick={handleGoHome}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[13px] font-semibold text-[#0F172A] hover:bg-[#F1F5F9] transition-colors shrink-0 whitespace-nowrap"
              title="Back to Home"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#0284C7]" />
              <span className="hidden sm:inline">Back to Home</span>
            </button>

            <nav
              aria-label="Breadcrumb"
              className="hidden xl:flex items-center gap-1.5 text-[12.5px] text-[#64748B] min-w-0 pl-2 border-l border-[#E2E8F0]"
            >
              <button
                type="button"
                onClick={handleGoHome}
                className="hover:text-[#0284C7] transition-colors whitespace-nowrap"
              >
                Home
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-[#CBD5E1] shrink-0" />
              <button
                type="button"
                onClick={() => handleOpenStage('request')}
                className="hover:text-[#0284C7] transition-colors whitespace-nowrap"
              >
                Workspace
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-[#CBD5E1] shrink-0" />
              <span className="font-semibold text-[#0F172A] truncate">{activeStageLabel}</span>
            </nav>
          </div>

          {/* Centre: Active Project Switcher */}
          <div className="relative flex justify-center min-w-0" ref={projectMenuRef}>
            <button
              type="button"
              onClick={() => setIsProjectMenuOpen((v) => !v)}
              aria-expanded={isProjectMenuOpen}
              className="inline-flex items-center gap-2 py-1.5 px-2.5 rounded-lg hover:bg-[#F1F5F9] transition-colors max-w-[190px] sm:max-w-[280px] lg:max-w-[320px]"
            >
              <Box className="w-4 h-4 text-[#64748B] shrink-0 hidden sm:block" />
              <span className="text-[13.5px] font-semibold text-[#0F172A] truncate">
                {displayProjectTitle}
              </span>
              <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" />
            </button>

            {isProjectMenuOpen && (
              <div className="absolute left-1/2 -translate-x-1/2 top-full mt-1.5 w-[270px] bg-white border border-[#E2E8F0] rounded-xl shadow-lg py-1.5 z-40">
                <p className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#94A3B8]">
                  Switch project
                </p>
                <div className="max-h-[240px] overflow-y-auto panel-scroll">
                  {projects.map((p) => {
                    const isCurrent = p.id === activeProject?.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => void handleSelectProject(p.id)}
                        className={`w-full px-3 py-2 text-left text-[13px] flex items-center justify-between gap-2 hover:bg-[#F8FAFC] ${
                          isCurrent ? 'text-[#0284C7] font-semibold' : 'text-[#334155]'
                        }`}
                      >
                        <span className="truncate">
                          {p.title === 'New Chat' ? 'Untitled Project' : p.title}
                        </span>
                        {isCurrent && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-1 pt-1 border-t border-[#F1F5F9] px-1.5">
                  <button
                    type="button"
                    disabled={isCreating}
                    onClick={() => void handleNewProject()}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left text-[13px] font-medium text-[#0284C7] hover:bg-[#EFF8FF] flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Project</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right: Clean Utilities */}
          <div className="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className={`hidden md:inline-flex items-center px-3 py-1 rounded-full border text-[12px] font-semibold whitespace-nowrap transition-colors ${
                aiStatus?.configured && aiStatus.selectedModelStatus === 'available'
                  ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857] hover:bg-[#D1FAE5]'
                  : aiStatus?.configured &&
                      (aiStatus.selectedModelStatus === 'unavailable' ||
                        aiStatus.selectedModelStatus === 'access_restricted' ||
                        aiStatus.selectedModelStatus === 'connection_failed')
                    ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C] hover:bg-[#FEE2E2]'
                    : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E] hover:bg-[#FEF3C7]'
              }`}
              title="Open AI & API Configuration"
            >
              {aiStatus === null
                ? 'Checking AI...'
                : !aiStatus.configured
                  ? 'AI Setup'
                  : aiStatus.selectedModelStatus === 'available'
                    ? aiStatus.providerName
                    : aiStatus.selectedModelStatus === 'unavailable'
                      ? 'Model unavailable'
                      : aiStatus.selectedModelStatus === 'access_restricted'
                        ? 'Access restricted'
                        : aiStatus.selectedModelStatus === 'connection_failed'
                          ? 'Connection failed'
                          : `Verify · ${aiStatus.providerName}`}
            </button>

            <button
              type="button"
              onClick={() => setIsGuideOpen(true)}
              className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors"
              aria-label="Quick guide"
              title="Quick guide"
            >
              <HelpCircle className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors"
              aria-label="AI & API Settings"
              title="AI & API Settings"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={isCreating}
              onClick={() => void handleNewProject()}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors disabled:opacity-50"
              aria-label="Start a new project"
              title="Start a new project"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Mobile / Tablet Step Bar */}
        <MobileStepStrip
          activeTab={activeTab}
          onSelectTab={handleOpenStage}
          project={activeProject}
        />

        {/* Workspace Row: Active Stage + Right Project Assistant Panel */}
        <div className="flex-1 flex min-w-0">
          <main className="flex-1 min-w-0">
            {isLoading || !activeProject ? (
              <div className="flex items-center justify-center py-28 text-[14px] text-[#475569] gap-2.5">
                <Loader2 className="w-4 h-4 animate-spin text-[#0284C7]" />
                <span>Loading workspace...</span>
              </div>
            ) : activeTab === 'request' ? (
              <RequestTab
                key={activeProject.id}
                project={activeProject}
                onProjectUpdate={handleProjectUpdate}
                onNavigateAnalysis={() => handleOpenStage('analysis')}
                onOpenGuide={() => setIsGuideOpen(true)}
                onError={showError}
                onNotice={showNotice}
              />
            ) : activeTab === 'analysis' ? (
              <AnalysisTab
                key={activeProject.id}
                project={activeProject}
                isReanalyzing={isReanalyzing}
                onReanalyze={() => void handleReanalyze()}
                onNavigateRequest={() => handleOpenStage('request')}
                onNavigateEvidence={handleOpenEvidence}
                onNavigateClarify={() => handleOpenStage('clarify')}
                onNavigateGraph={() => handleOpenStage('graph')}
              />
            ) : activeTab === 'evidence' ? (
              <EvidenceTab
                key={activeProject.id}
                project={activeProject}
                initialStatusFilter={evidenceFilter}
                focusedReqCode={focusedReqCode}
                onClearFocus={() => setFocusedReqCode(null)}
                onProjectUpdate={handleProjectUpdate}
                onNavigateRequest={() => handleOpenStage('request')}
                onNavigateClarify={() => handleOpenStage('clarify')}
                onError={showError}
                onNotice={showNotice}
              />
            ) : activeTab === 'clarify' ? (
              <ClarifyTab
                key={activeProject.id}
                project={activeProject}
                onProjectUpdate={handleProjectUpdate}
                onFocusRequirement={handleFocusRequirement}
                onNavigateRequest={() => handleOpenStage('request')}
                onNavigateGraph={() => handleOpenStage('graph')}
                onError={showError}
                onNotice={showNotice}
              />
            ) : activeTab === 'graph' ? (
              <GraphTab
                key={activeProject.id}
                project={activeProject}
                onProjectUpdate={handleProjectUpdate}
                onOpenInEvidence={handleFocusRequirement}
                onNavigateRequest={() => handleOpenStage('request')}
                onNavigateBrief={() => handleOpenStage('brief')}
                onError={showError}
                onNotice={showNotice}
              />
            ) : (
              <BriefTab
                key={activeProject.id}
                project={activeProject}
                onProjectUpdate={handleProjectUpdate}
                onNavigateRequest={() => handleOpenStage('request')}
                onNavigateClarify={() => handleOpenStage('clarify')}
                onOpenAssistantWithPrompt={handleOpenAssistantWithPrompt}
                onFocusRequirement={handleFocusRequirement}
                onError={showError}
                onNotice={showNotice}
              />
            )}
          </main>

          {/* Column 3: Contextual Project Assistant */}
          {activeProject && isAssistantOpen && (
            <ProjectChatbot
              key={activeProject.id}
              project={activeProject}
              activeTab={activeTab}
              prefillMessage={assistantPrefill}
              onClearPrefill={() => setAssistantPrefill(null)}
              onClose={() => setIsAssistantOpen(false)}
              onOpenGuide={() => setIsGuideOpen(true)}
              onProjectUpdate={handleProjectUpdate}
              onNavigateTab={handleOpenStage}
              onFocusRequirement={handleFocusRequirement}
              onError={showError}
              onNotice={showNotice}
            />
          )}
        </div>
      </div>

      {/* Floating Bottom-Right Assistant Launcher (when collapsed) */}
      {activeProject && !isAssistantOpen && (
        <button
          type="button"
          onClick={() => setIsAssistantOpen(true)}
          aria-label="Open Project Assistant"
          title="Open Project Assistant"
          className="fixed bottom-6 right-6 z-40 w-13 h-13 rounded-full bg-gradient-to-br from-[#6366F1] to-[#7C3AED] hover:from-[#4F46E5] hover:to-[#6D28D9] text-white shadow-[0_8px_24px_rgba(99,102,241,0.42)] flex items-center justify-center transition-transform hover:scale-105 active:scale-95"
        >
          <Sparkles className="w-5 h-5" />
        </button>
      )}

      {/* Quick Guide Modal */}
      <QuickGuideModal open={isGuideOpen} onClose={() => setIsGuideOpen(false)} />

      {/* AI Provider & API Credentials Settings Modal */}
      <AiSettingsModal
        open={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onStatusChange={setAiStatus}
        onNotice={showNotice}
        onError={showError}
      />

      {/* Toast Feedback */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-[92vw] sm:max-w-[500px]">
          <div
            className={`px-4 py-2.5 rounded-xl border shadow-lg flex items-center gap-3 text-[13px] ${
              toast.kind === 'error'
                ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                : 'bg-[#061320] border-[#061320] text-white'
            }`}
          >
            <span className="leading-snug">{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="opacity-70 hover:opacity-100 shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
