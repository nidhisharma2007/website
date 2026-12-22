import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  FileSearch,
  FileText,
  GitBranch,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Loader2,
  MessageSquare,
  Mic,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { AiSettingsStatus, ProjectState, TabId } from '../../shared/types';
import { WORKFLOW_STEPS } from './WorkflowSidebar';

interface OverviewLandingProps {
  activeProject: ProjectState | null;
  aiStatus: AiSettingsStatus | null;
  isSendingHero: boolean;
  onStartProject: () => void;
  onOpenStage: (tab: TabId) => void;
  onSendHeroMessage: (text: string) => Promise<void>;
  onOpenSettings: () => void;
  onOpenGuide: () => void;
}

const STARTER_PROMPTS = [
  'Modern 5-page website with WhatsApp contact and booking form',
  'Mobile app for local grocery delivery with live order tracking',
  'Rebrand identity and pitch deck for a sustainable packaging startup',
];

interface GalleryItem {
  title: string;
  subtitle: string;
  src: string;
  alt: string;
  aspectClass: string;
}

const PROJECT_CATEGORIES: GalleryItem[] = [
  {
    title: 'Website Design',
    subtitle: 'Editorial marketing sites, portfolios, and booking journeys',
    src: '/src/assets/images/cat_web_design_1797881893550.jpg',
    alt: 'Minimalist studio desk with silver laptop displaying abstract navy and cyan geometry',
    aspectClass: 'aspect-[4/3]',
  },
  {
    title: 'Mobile Applications',
    subtitle: 'iOS and Android product concepts, flows, and screen scopes',
    src: '/src/assets/images/cat_mobile_app_1797881893820.jpg',
    alt: 'Matte black smartphone resting on warm travertine stone with abstract blue gradient screen',
    aspectClass: 'aspect-[3/4]',
  },
  {
    title: 'Business Platforms',
    subtitle: 'Internal portals, client systems, and workflow architecture',
    src: '/src/assets/images/cat_business_platform_1797881893965.jpg',
    alt: 'Bright architectural creative-technology office and glass conference room',
    aspectClass: 'aspect-[4/3]',
  },
  {
    title: 'Architecture and Interior Design',
    subtitle: 'Spatial briefs, material palettes, lighting, and room schedules',
    src: '/src/assets/images/gallery_architecture_1797880858056.jpg',
    alt: 'Sunlit concrete and timber architecture studio with wooden scale model and floor plan',
    aspectClass: 'aspect-[3/4]',
  },
  {
    title: 'Branding and Identity',
    subtitle: 'Visual direction, color systems, stationery, and tone of voice',
    src: '/src/assets/images/cat_branding_identity_1797881894499.jpg',
    alt: 'Overhead flat-lay of blank tactile cotton paper cards, navy linen notebook, and travertine swatch',
    aspectClass: 'aspect-square',
  },
  {
    title: 'UI/UX Design',
    subtitle: 'User journeys, wireframes, design systems, and accessibility',
    src: '/src/assets/images/cat_uiux_design_1797881895366.jpg',
    alt: 'Overhead view of designer sketchbook with minimal pencil wireframe boxes and color chips',
    aspectClass: 'aspect-[4/3]',
  },
  {
    title: 'Presentations and Creative Design',
    subtitle: 'Investor decks, launch narratives, and editorial storyboards',
    src: '/src/assets/images/cat_presentations_design_1797881940101.jpg',
    alt: 'Open navy cloth-bound presentation folio on limestone beside rolled cotton paper and brass ruler',
    aspectClass: 'aspect-[4/5]',
  },
  {
    title: 'AI and Data Projects',
    subtitle: 'Pipelines, automation goals, evaluation criteria, and safeguards',
    src: '/src/assets/images/cat_ai_data_1797881895441.jpg',
    alt: 'Optical glass prisms refracting electric cyan light beams on dark slate',
    aspectClass: 'aspect-[16/9]',
  },
];

const STAGE_DETAILS: Record<
  TabId,
  {
    headline: string;
    description: string;
    highlights: string[];
    ctaLabel: string;
    accent: string;
  }
> = {
  request: {
    headline: 'Start a natural, multimodal conversation',
    description:
      'Describe your project in plain English, Hindi, or Hinglish. Mix typed notes, voice recordings, reference screenshots, sketches, and PDF or DOCX documents in one running thread.',
    highlights: [
      'Preserves your original wording and files unchanged',
      'Organizes visual references in a clean masonry gallery',
      'Accepts gradual updates as new client details arrive',
    ],
    ctaLabel: 'Open Request workspace',
    accent: '#0EA5E9',
  },
  analysis: {
    headline: 'See what is settled — and what is missing',
    description:
      'BriefReady activates the specialist perspectives relevant to your project and separates confirmed requirements from vague language, missing information, and explicit exclusions.',
    highlights: [
      'Adaptive perspectives chosen for each unique project',
      'Clear counts for Confirmed, Unclear, Missing, and Excluded items',
      'Surfaces conflicts and risks before work starts',
    ],
    ctaLabel: 'Open Analysis workspace',
    accent: '#06B6D4',
  },
  evidence: {
    headline: 'Trace every requirement back to its source',
    description:
      'Inspect every requirement alongside the exact quote, uploaded document, or visual reference it came from. Edit wording, confirm items with notes, or remove non-requirements.',
    highlights: [
      'Original source wording stays intact as auditable evidence',
      'Separates visual uploads from AI interpretation',
      'Filter by Confirmed, Unclear, Missing, or Excluded',
    ],
    ctaLabel: 'Open Evidence workspace',
    accent: '#0D9488',
  },
  clarify: {
    headline: 'Ask the right questions, approve every change',
    description:
      'Review prioritized clarification questions ordered by scope, cost, and timeline impact. Paste client replies and inspect every proposed update before approving it.',
    highlights: [
      'Nothing overwrites confirmed scope without your approval',
      'Copy clean question lists ready for email or WhatsApp',
      'Supports direct follow-up replies in the same flow',
    ],
    ctaLabel: 'Open Clarify workspace',
    accent: '#6366F1',
  },
  graph: {
    headline: 'Explore how scope, questions, and conflicts connect',
    description:
      'See dependencies visually so a change to page count, budget, or deadline immediately highlights what else needs review — backed by an accessible table view.',
    highlights: [
      'Click any node to focus its connected neighborhood',
      'Distinguishes rule-based links from suggested relationships',
      'Includes an impact summary and table alternative',
    ],
    ctaLabel: 'Open Graph workspace',
    accent: '#0284C7',
  },
  brief: {
    headline: 'Compile and export a structured project brief',
    description:
      'Generate an editable, professional project brief where only confirmed information is presented as agreed scope and open items remain clearly marked for decision.',
    highlights: [
      'Edit every section directly while preserving your changes',
      'Includes visual supporting material and open questions',
      'Copy or export cleanly as DOCX or printable PDF',
    ],
    ctaLabel: 'Open Brief workspace',
    accent: '#0EA5E9',
  },
};

function StageIcon({ tab, className }: { tab: TabId; className?: string }) {
  switch (tab) {
    case 'request':
      return <MessageSquare className={className} />;
    case 'analysis':
      return <Layers className={className} />;
    case 'evidence':
      return <FileSearch className={className} />;
    case 'clarify':
      return <HelpCircle className={className} />;
    case 'graph':
      return <GitBranch className={className} />;
    case 'brief':
      return <FileText className={className} />;
  }
}

export function OverviewLanding({
  activeProject,
  aiStatus,
  isSendingHero,
  onStartProject,
  onOpenStage,
  onSendHeroMessage,
  onOpenSettings,
  onOpenGuide,
}: OverviewLandingProps) {
  const [heroInput, setHeroInput] = useState('');
  const [activeFlowStage, setActiveFlowStage] = useState<TabId>('request');
  const [demoTab, setDemoTab] = useState<TabId>('request');

  const stats = useMemo(() => {
    if (!activeProject) {
      return {
        hasAnalysis: false,
        confirmed: 0,
        unclear: 0,
        missing: 0,
        excluded: 0,
        openQuestions: 0,
        conflicts: 0,
        sources: 0,
        visualSources: 0,
        totalReqs: 0,
      };
    }
    const reqs = activeProject.requirements;
    return {
      hasAnalysis: reqs.length > 0 || Boolean(activeProject.meta.lastAnalyzedAt),
      confirmed: reqs.filter((r) => r.status === 'Confirmed').length,
      unclear: reqs.filter((r) => r.status === 'Unclear').length,
      missing: reqs.filter((r) => r.status === 'Missing').length,
      excluded: reqs.filter((r) => r.status === 'Excluded').length,
      openQuestions: activeProject.questions.filter((q) => q.status === 'Open').length,
      conflicts: activeProject.relationships.filter((r) => r.isConflict).length,
      sources: activeProject.sources.length,
      visualSources: activeProject.sources.filter((s) => s.type === 'image').length,
      totalReqs: reqs.length,
    };
  }, [activeProject]);

  async function handleHeroSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = heroInput.trim();
    if (!trimmed || isSendingHero) return;
    await onSendHeroMessage(trimmed);
    setHeroInput('');
  }

  const selectedStageDetail = STAGE_DETAILS[activeFlowStage];
  const activeStageMeta = WORKFLOW_STEPS.find((s) => s.id === activeFlowStage)!;

  return (
    <div className="bg-white text-[#0F172A]">
      {/* SECTION A — INTERACTIVE HERO */}
      <section className="relative overflow-hidden bg-[#061320] text-white br-grid-dark">
        {/* Subtle radial electric-blue glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 right-0 w-[620px] h-[620px] rounded-full bg-[radial-gradient(circle,rgba(14,165,233,0.22)_0%,rgba(6,182,212,0.08)_38%,transparent_72%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-40 -left-24 w-[480px] h-[480px] rounded-full bg-[radial-gradient(circle,rgba(99,102,241,0.14)_0%,transparent_70%)]"
        />

        <div className="relative max-w-[1320px] mx-auto px-6 lg:px-10 pt-14 pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            {/* Left Copy Column */}
            <div className="lg:col-span-6 space-y-7 animate-fade-up">
              <div className="inline-flex items-center gap-2 text-[12px] font-semibold tracking-[0.12em] uppercase text-[#38BDF8]">
                <span className="w-2 h-2 rounded-full bg-[#06B6D4]" aria-hidden="true" />
                <span>BriefReady · The Adaptive Requirement Compiler</span>
              </div>

              <h1 className="text-[40px] sm:text-[52px] lg:text-[58px] font-extrabold leading-[1.06] tracking-[-0.03em] text-white text-balance">
                Your project idea deserves more than a vague brief.
              </h1>

              <p className="text-[17px] sm:text-[18px] leading-[1.6] text-slate-300 max-w-[540px]">
                Meet BriefReady — the multimodal AI workspace that understands your ideas,
                identifies missing information, and transforms conversations into complete,
                evidence-linked project briefs.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <button
                  type="button"
                  onClick={onStartProject}
                  className="inline-flex items-center gap-2 h-12 px-6 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[15px] font-semibold transition-colors shadow-[0_8px_24px_rgba(14,165,233,0.32)]"
                >
                  <span>Start a Project</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' })}
                  className="inline-flex items-center gap-2 h-12 px-6 rounded-xl border border-white/20 text-white hover:bg-white/[0.07] text-[15px] font-semibold transition-colors"
                >
                  <span>Explore How It Works</span>
                </button>
              </div>

              <div className="pt-4 border-t border-white/10 grid grid-cols-3 gap-5 max-w-[460px]">
                <div>
                  <p className="text-[22px] font-bold text-white tabular-nums">6 Stages</p>
                  <p className="text-[12.5px] text-slate-400">Guided from note to brief</p>
                </div>
                <div>
                  <p className="text-[22px] font-bold text-white">Multimodal</p>
                  <p className="text-[12.5px] text-slate-400">Text, voice, docs & images</p>
                </div>
                <div>
                  <p className="text-[22px] font-bold text-white">Evidence</p>
                  <p className="text-[12.5px] text-slate-400">Every claim traced to source</p>
                </div>
              </div>
            </div>

            {/* Right Interactive BriefReady Chatbot Composer Preview */}
            <div className="lg:col-span-6">
              <div className="rounded-3xl bg-[#0D1E31] border border-white/10 shadow-[0_32px_80px_rgba(2,6,23,0.55)] overflow-hidden">
                {/* Composer Chrome */}
                <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#0EA5E9] text-white font-bold text-[16px] flex items-center justify-center shrink-0 font-display">
                      B
                    </div>
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-white truncate">
                        BriefReady Conversation
                      </p>
                      <p className="text-[12px] text-slate-400 truncate">
                        {!aiStatus?.configured
                          ? 'Configure AI provider in Settings when ready'
                          : aiStatus.selectedModelStatus === 'available'
                            ? `Verified · ${aiStatus.providerName} (${aiStatus.selectedModelDisplayName || aiStatus.model})`
                            : aiStatus.selectedModelStatus === 'unavailable'
                              ? `Model unavailable · Check Settings`
                              : aiStatus.selectedModelStatus === 'access_restricted'
                                ? `Access restricted · Check Settings`
                                : aiStatus.selectedModelStatus === 'connection_failed'
                                  ? `Connection failed · Check Settings`
                                  : `Verification required · ${aiStatus.providerName}`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenStage('request')}
                    className="text-[12px] font-semibold text-[#38BDF8] hover:text-white inline-flex items-center gap-1 shrink-0 transition-colors"
                  >
                    <span>Open workspace</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Live Starter Conversation */}
                <div className="p-5 sm:p-6 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-7 h-7 rounded-lg bg-[#0EA5E9]/20 text-[#38BDF8] flex items-center justify-center shrink-0 mt-0.5">
                      <Sparkles className="w-3.5 h-3.5" />
                    </div>
                    <div className="rounded-2xl rounded-tl-md bg-white/[0.06] border border-white/[0.08] px-4 py-3 text-[13.5px] leading-relaxed text-slate-100">
                      Tell me what you want to build — paste a rough client message, share a
                      concept, or jump straight into the workspace to add voice notes, documents,
                      and visual references.
                    </div>
                  </div>

                  {/* Starter Idea Shortcuts */}
                  <div className="space-y-2 pt-1">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-slate-400">
                      Or start with a prompt
                    </p>
                    <div className="flex flex-col gap-2">
                      {STARTER_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => setHeroInput(prompt)}
                          className="text-left px-3.5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-[#0EA5E9]/15 border border-white/[0.08] hover:border-[#0EA5E9]/40 text-[13px] text-slate-200 transition-colors flex items-center justify-between gap-2"
                        >
                          <span className="line-clamp-1">{prompt}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Real Functional Message Form */}
                  <form onSubmit={(e) => void handleHeroSubmit(e)} className="pt-2">
                    <div className="rounded-2xl bg-[#061320] border border-white/15 focus-within:border-[#0EA5E9] p-2.5 transition-colors">
                      <textarea
                        rows={3}
                        value={heroInput}
                        onChange={(e) => setHeroInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            void handleHeroSubmit(e);
                          }
                        }}
                        placeholder="Describe your project idea, budget, timeline, or goals..."
                        aria-label="Describe your project idea"
                        className="w-full resize-none bg-transparent text-[14px] text-white placeholder:text-slate-400 px-2 py-1 focus:outline-none leading-relaxed"
                      />
                      <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.08]">
                        <div className="flex items-center gap-1.5 text-[12px] text-slate-400">
                          <button
                            type="button"
                            onClick={() => onOpenStage('request')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-white/[0.07] hover:text-white transition-colors"
                          >
                            <Mic className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Voice</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenStage('request')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-white/[0.07] hover:text-white transition-colors"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Files</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenStage('request')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-white/[0.07] hover:text-white transition-colors"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Images</span>
                          </button>
                        </div>

                        <button
                          type="submit"
                          disabled={!heroInput.trim() || isSendingHero}
                          className="inline-flex items-center gap-2 h-9 px-4 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] disabled:opacity-45 text-white text-[13px] font-semibold transition-colors shrink-0"
                        >
                          {isSendingHero ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Starting...</span>
                            </>
                          ) : (
                            <>
                              <span>Start conversation</span>
                              <Send className="w-3.5 h-3.5" />
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION B — VISUAL PROJECT GALLERY (Masonry) */}
      <section id="gallery" className="py-20 lg:py-24 bg-white">
        <div className="max-w-[1320px] mx-auto px-6 lg:px-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-12">
            <div className="max-w-[680px]">
              <p className="text-[12px] font-semibold tracking-[0.12em] uppercase text-[#0284C7] mb-3">
                What you can bring
              </p>
              <h2 className="text-[32px] sm:text-[42px] font-extrabold tracking-[-0.025em] leading-[1.1] text-[#0F172A] text-balance">
                Every discipline, understood from the ground up
              </h2>
            </div>
            <p className="text-[14.5px] leading-relaxed text-[#475569] max-w-[380px]">
              Example project categories BriefReady can understand — not pre-built templates or
              saved client work. Upload your own references inside Request.
            </p>
          </div>

          <div className="columns-1 sm:columns-2 lg:columns-4 gap-6 space-y-6">
            {PROJECT_CATEGORIES.map((item) => (
              <article
                key={item.title}
                role="button"
                tabIndex={0}
                onClick={onStartProject}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onStartProject();
                  }
                }}
                className="group break-inside-avoid cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9] focus-visible:ring-offset-2 rounded-2xl"
              >
                <div
                  className={`relative w-full ${item.aspectClass} rounded-2xl overflow-hidden bg-[#EEF2F6] shadow-[0_2px_10px_rgba(15,23,42,0.05)] transition-all duration-300 group-hover:-translate-y-0.5 group-hover:shadow-[0_14px_32px_rgba(15,23,42,0.1)]`}
                >
                  <img
                    src={item.src}
                    alt={item.alt}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.035]"
                  />
                </div>
                <div className="pt-3.5 px-0.5 flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-bold text-[#0F172A] group-hover:text-[#0284C7] transition-colors leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-[13px] text-[#64748B] leading-relaxed mt-0.5">
                      {item.subtitle}
                    </p>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-[#0284C7] shrink-0 mt-0.5 transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION C — HOW BRIEFREADY WORKS */}
      <section id="how-it-works" className="py-20 lg:py-24 bg-[#F7F9FC] border-y border-[#E6EAF0]">
        <div className="max-w-[1320px] mx-auto px-6 lg:px-10">
          <div className="max-w-[700px] mb-12">
            <p className="text-[12px] font-semibold tracking-[0.12em] uppercase text-[#0284C7] mb-3">
              How BriefReady works
            </p>
            <h2 className="text-[32px] sm:text-[42px] font-extrabold tracking-[-0.025em] leading-[1.1] text-[#0F172A] text-balance">
              Six connected stages. One continuous conversation.
            </h2>
            <p className="text-[16px] text-[#475569] mt-4 leading-relaxed">
              Select any stage below to see how BriefReady moves your project from raw ideas to an
              editable brief — or open that stage directly.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
            {WORKFLOW_STEPS.map((step) => {
              const selected = activeFlowStage === step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setActiveFlowStage(step.id)}
                  className={`text-left p-4 rounded-2xl border transition-all ${
                    selected
                      ? 'bg-[#061320] border-[#061320] text-white shadow-[0_12px_30px_rgba(6,19,32,0.18)]'
                      : 'bg-white border-[#E2E8F0] text-[#0F172A] hover:border-[#0EA5E9]/60'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <span
                      className={`w-7 h-7 rounded-full text-[12px] font-bold inline-flex items-center justify-center tabular-nums ${
                        selected ? 'bg-[#0EA5E9] text-white' : 'bg-[#EFF8FF] text-[#0284C7]'
                      }`}
                    >
                      {step.num}
                    </span>
                    <StageIcon
                      tab={step.id}
                      className={`w-4 h-4 ${selected ? 'text-[#38BDF8]' : 'text-slate-400'}`}
                    />
                  </div>
                  <p className="text-[14.5px] font-bold">{step.label}</p>
                  <p
                    className={`text-[12px] mt-1 leading-snug ${
                      selected ? 'text-slate-300' : 'text-[#64748B]'
                    }`}
                  >
                    {step.subtitle}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Interactive Stage Detail Panel */}
          <div className="rounded-3xl bg-white border border-[#E2E8F0] p-7 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.1em] text-[#0284C7]">
                <span>Step {activeStageMeta.num}</span>
                <span aria-hidden="true">·</span>
                <span>{activeStageMeta.label}</span>
              </div>
              <h3 className="text-[26px] sm:text-[32px] font-extrabold tracking-[-0.02em] leading-[1.15] text-[#0F172A]">
                {selectedStageDetail.headline}
              </h3>
              <p className="text-[15.5px] leading-relaxed text-[#475569] max-w-[580px]">
                {selectedStageDetail.description}
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => onOpenStage(activeFlowStage)}
                  className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-[14px] font-semibold transition-colors"
                >
                  <span>{selectedStageDetail.ctaLabel}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3">
              {selectedStageDetail.highlights.map((point) => (
                <div
                  key={point}
                  className="flex items-start gap-3 p-4 rounded-2xl bg-[#F7F9FC] border border-[#E6EAF0]"
                >
                  <CheckCircle2
                    className="w-5 h-5 shrink-0 mt-0.5"
                    style={{ color: selectedStageDetail.accent }}
                  />
                  <p className="text-[14px] font-medium text-[#1E293B] leading-snug">{point}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION D — MULTIMODAL AI EXPERIENCE */}
      <section className="py-20 lg:py-24 bg-white">
        <div className="max-w-[1320px] mx-auto px-6 lg:px-10">
          <div className="max-w-[680px] mb-12">
            <p className="text-[12px] font-semibold tracking-[0.12em] uppercase text-[#0D9488] mb-3">
              Multimodal input
            </p>
            <h2 className="text-[32px] sm:text-[42px] font-extrabold tracking-[-0.025em] leading-[1.1] text-[#0F172A] text-balance">
              Share context however it arrives
            </h2>
            <p className="text-[16px] text-[#475569] mt-4 leading-relaxed">
              Real projects rarely come in one neat document. Combine messages, spoken notes,
              files, and reference images inside one connected Request thread.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {/* Text */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-[#FAFBFD] p-5 flex flex-col justify-between gap-6">
              <div className="rounded-xl bg-white border border-[#E6EAF0] p-4 space-y-2.5">
                <div className="ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-[#EFF8FF] border border-[#BAE6FD] px-3 py-2 text-[12px] text-[#0F172A]">
                  Need a 5-page site with WhatsApp inquiries, budget ₹25,000.
                </div>
                <div className="max-w-[88%] rounded-2xl rounded-tl-sm bg-[#F1F5F9] px-3 py-2 text-[12px] text-[#334155]">
                  Got it — I’ll keep your wording intact and flag missing details.
                </div>
              </div>
              <div>
                <div className="inline-flex items-center gap-2 text-[#0284C7] text-[13px] font-semibold mb-1.5">
                  <MessageSquare className="w-4 h-4" />
                  <span>Text conversation</span>
                </div>
                <p className="text-[13.5px] text-[#475569] leading-relaxed">
                  Paste emails, chat threads, or write gradually in English, Hindi, or Hinglish.
                </p>
              </div>
            </div>

            {/* Voice */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-[#FAFBFD] p-5 flex flex-col justify-between gap-6">
              <div className="rounded-xl bg-white border border-[#E6EAF0] p-4 flex flex-col items-center justify-center gap-3 min-h-[126px]">
                <div className="flex items-end gap-1 h-10" aria-hidden="true">
                  {[14, 28, 22, 36, 18, 32, 24, 38, 20, 30, 16, 26].map((h, i) => (
                    <span
                      key={i}
                      className="w-1.5 rounded-full bg-gradient-to-t from-[#0284C7] to-[#06B6D4]"
                      style={{ height: `${h}px` }}
                    />
                  ))}
                </div>
                <p className="text-[11.5px] font-medium text-[#64748B]">
                  Speak naturally · transcribed into Request
                </p>
              </div>
              <div>
                <div className="inline-flex items-center gap-2 text-[#0D9488] text-[13px] font-semibold mb-1.5">
                  <Mic className="w-4 h-4" />
                  <span>Voice interaction</span>
                </div>
                <p className="text-[13.5px] text-[#475569] leading-relaxed">
                  Record voice notes directly in your browser or upload audio memos for review.
                </p>
              </div>
            </div>

            {/* Documents */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-[#FAFBFD] p-5 flex flex-col justify-between gap-6">
              <div className="rounded-xl bg-white border border-[#E6EAF0] p-4 space-y-2.5 min-h-[126px] flex flex-col justify-center">
                {['Requirements_notes.docx', 'Scope_reference.pdf', 'Client_outline.txt'].map(
                  (name) => (
                    <div
                      key={name}
                      className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[#F7F9FC] border border-[#E6EAF0]"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#6366F1] shrink-0" />
                      <span className="text-[12px] font-medium text-[#334155] truncate">
                        {name}
                      </span>
                    </div>
                  )
                )}
              </div>
              <div>
                <div className="inline-flex items-center gap-2 text-[#6366F1] text-[13px] font-semibold mb-1.5">
                  <Upload className="w-4 h-4" />
                  <span>Document uploads</span>
                </div>
                <p className="text-[13.5px] text-[#475569] leading-relaxed">
                  Extract text cleanly from PDF, DOCX, and TXT files alongside your chat history.
                </p>
              </div>
            </div>

            {/* Images */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-[#FAFBFD] p-5 flex flex-col justify-between gap-6">
              <div className="rounded-xl bg-white border border-[#E6EAF0] p-3 grid grid-cols-2 gap-2 min-h-[126px]">
                <img
                  src="/src/assets/images/cat_web_design_1797881893550.jpg"
                  alt="Clean website studio reference photograph"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-24 rounded-lg object-cover"
                />
                <img
                  src="/src/assets/images/cat_uiux_design_1797881895366.jpg"
                  alt="Clean wireframe sketch reference photograph"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-24 rounded-lg object-cover"
                />
              </div>
              <div>
                <div className="inline-flex items-center gap-2 text-[#0284C7] text-[13px] font-semibold mb-1.5">
                  <ImageIcon className="w-4 h-4" />
                  <span>Image understanding</span>
                </div>
                <p className="text-[13.5px] text-[#475569] leading-relaxed">
                  Attach screenshots, sketches, diagrams, or photos and compare them to requirements.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION E — INTELLIGENT PROJECT UNDERSTANDING (Live or Honest Prompt) */}
      <section className="py-20 lg:py-24 bg-[#061320] text-white br-grid-dark">
        <div className="max-w-[1320px] mx-auto px-6 lg:px-10">
          {stats.hasAnalysis && activeProject ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
              <div className="lg:col-span-5 space-y-5">
                <p className="text-[12px] font-semibold tracking-[0.12em] uppercase text-[#38BDF8]">
                  Live from your active project
                </p>
                <h2 className="text-[32px] sm:text-[40px] font-extrabold tracking-[-0.025em] leading-[1.1] text-white text-balance">
                  {activeProject.meta.title === 'New Chat'
                    ? 'Current project analysis'
                    : activeProject.meta.title}
                </h2>
                <p className="text-[15.5px] leading-relaxed text-slate-300">
                  {activeProject.meta.understoodNarrative ||
                    activeProject.meta.summary ||
                    'Your active project has structured requirements ready to inspect in Analysis and Evidence.'}
                </p>
                <div className="flex flex-wrap gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => onOpenStage('analysis')}
                    className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[14px] font-semibold transition-colors"
                  >
                    <span>Open full Analysis</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenStage('brief')}
                    className="inline-flex items-center gap-2 h-11 px-5 rounded-xl border border-white/20 text-white hover:bg-white/[0.08] text-[14px] font-semibold transition-colors"
                  >
                    <span>View Brief</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-4">
                {[
                  { label: 'Confirmed', value: stats.confirmed, tone: 'text-[#34D399]' },
                  { label: 'Unclear', value: stats.unclear, tone: 'text-amber-300' },
                  { label: 'Missing', value: stats.missing, tone: 'text-[#38BDF8]' },
                  { label: 'Open questions', value: stats.openQuestions, tone: 'text-indigo-300' },
                  { label: 'Conflicts', value: stats.conflicts, tone: 'text-rose-300' },
                  { label: 'Sources linked', value: stats.sources, tone: 'text-slate-200' },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="rounded-2xl bg-white/[0.05] border border-white/10 p-5"
                  >
                    <p className={`text-[34px] font-extrabold tabular-nums ${metric.tone}`}>
                      {metric.value}
                    </p>
                    <p className="text-[13px] text-slate-300 mt-1">{metric.label}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              <div className="lg:col-span-5 space-y-5">
                <p className="text-[12px] font-semibold tracking-[0.12em] uppercase text-[#38BDF8]">
                  Clarity without guesswork
                </p>
                <h2 className="text-[32px] sm:text-[40px] font-extrabold tracking-[-0.025em] leading-[1.1] text-white text-balance">
                  Never turn an assumption into agreed scope
                </h2>
                <p className="text-[15.5px] leading-relaxed text-slate-300">
                  Once you analyze your own project, this section automatically reflects your real
                  counts, objectives, and open questions. Here is how BriefReady structures what you
                  share.
                </p>
                <button
                  type="button"
                  onClick={onStartProject}
                  className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[14px] font-semibold transition-colors"
                >
                  <span>Try with your own project</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  {
                    label: 'Confirmed',
                    desc: 'Explicitly stated in your message, voice note, or attached document.',
                    color: 'border-[#16A34A]/40 bg-[#16A34A]/10 text-[#4ADE80]',
                  },
                  {
                    label: 'Unclear',
                    desc: 'Mentioned with vague wording like “modern” or “ASAP” that needs specifics.',
                    color: 'border-amber-400/40 bg-amber-400/10 text-amber-300',
                  },
                  {
                    label: 'Missing',
                    desc: 'Essential details not mentioned yet — turned into prioritized questions.',
                    color: 'border-[#0EA5E9]/40 bg-[#0EA5E9]/10 text-[#38BDF8]',
                  },
                  {
                    label: 'Excluded',
                    desc: 'Things explicitly ruled out so scope stays tight and documented.',
                    color: 'border-rose-400/40 bg-rose-400/10 text-rose-300',
                  },
                ].map((bucket) => (
                  <div
                    key={bucket.label}
                    className={`rounded-2xl border p-5 ${bucket.color}`}
                  >
                    <p className="text-[15px] font-bold text-white">{bucket.label}</p>
                    <p className="text-[13.5px] leading-relaxed text-slate-200/90 mt-2">
                      {bucket.desc}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* SECTION F — INTERACTIVE PRODUCT DEMONSTRATION */}
      <section className="py-20 lg:py-24 bg-[#F7F9FC] border-b border-[#E6EAF0]">
        <div className="max-w-[1320px] mx-auto px-6 lg:px-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div>
              <p className="text-[12px] font-semibold tracking-[0.12em] uppercase text-[#0284C7] mb-3">
                Inside the workspace
              </p>
              <h2 className="text-[32px] sm:text-[40px] font-extrabold tracking-[-0.025em] leading-[1.1] text-[#0F172A]">
                Switch seamlessly across every view
              </h2>
            </div>

            <div className="flex flex-wrap gap-1.5 bg-white border border-[#E2E8F0] p-1.5 rounded-2xl">
              {WORKFLOW_STEPS.map((step) => (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setDemoTab(step.id)}
                  className={`px-3.5 py-2 rounded-xl text-[13px] font-semibold transition-colors ${
                    demoTab === step.id
                      ? 'bg-[#061320] text-white'
                      : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9]'
                  }`}
                >
                  {step.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-3xl bg-white border border-[#E2E8F0] shadow-[0_12px_40px_rgba(15,23,42,0.05)] overflow-hidden">
            {/* Window Header */}
            <div className="px-6 py-4 bg-[#061320] text-white flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-[#0EA5E9] text-white font-bold text-[13px] flex items-center justify-center shrink-0">
                  B
                </div>
                <span className="text-[13.5px] font-semibold truncate">
                  {WORKFLOW_STEPS.find((s) => s.id === demoTab)?.label} —{' '}
                  {activeProject?.meta.title === 'New Chat'
                    ? 'Ready for your project'
                    : activeProject?.meta.title || 'Workspace'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onOpenStage(demoTab)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[12.5px] font-semibold transition-colors shrink-0"
              >
                <span>Open live stage</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Live Tab Preview Body */}
            <div className="p-6 sm:p-8 min-h-[260px] flex flex-col justify-between gap-6">
              {demoTab === 'request' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-3">
                    <p className="text-[12px] font-semibold uppercase tracking-wide text-[#0284C7]">
                      Conversation thread
                    </p>
                    {activeProject &&
                    (activeProject.requestMessages ?? activeProject.messages).length > 0 ? (
                      <div className="space-y-2.5">
                        {(activeProject.requestMessages ?? activeProject.messages)
                          .slice(-3)
                          .map((m) => (
                            <div
                              key={m.id}
                              className={`rounded-2xl px-4 py-3 text-[13.5px] leading-relaxed ${
                                m.role === 'user'
                                  ? 'bg-[#EFF8FF] border border-[#BAE6FD] text-[#0F172A]'
                                  : 'bg-[#F7F9FC] border border-[#E6EAF0] text-[#334155]'
                              }`}
                            >
                              {m.content}
                            </div>
                          ))}
                      </div>
                    ) : (
                      <div className="rounded-2xl bg-[#F7F9FC] border border-dashed border-[#CBD5E1] p-6 text-[14px] text-[#475569]">
                        No messages yet. Start typing in the hero above or open Request to add text,
                        voice notes, files, and visual references.
                      </div>
                    )}
                  </div>
                  <div className="rounded-2xl bg-[#F7F9FC] border border-[#E6EAF0] p-5 flex flex-col justify-between">
                    <div className="space-y-2">
                      <p className="text-[14px] font-bold text-[#0F172A]">Attached inputs</p>
                      <p className="text-[13.5px] text-[#475569]">
                        {stats.sources} source item{stats.sources === 1 ? '' : 's'} saved
                        {stats.visualSources > 0
                          ? ` (${stats.visualSources} visual reference${stats.visualSources === 1 ? '' : 's'})`
                          : ''}
                        .
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenStage('request')}
                      className="mt-4 inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#0284C7] hover:underline"
                    >
                      <span>Add project details</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {demoTab === 'analysis' && (
                <div className="space-y-5">
                  <p className="text-[15px] text-[#475569] max-w-[680px]">
                    {stats.hasAnalysis
                      ? `Identified ${stats.totalReqs} requirements across ${activeProject?.meta.roles.length ?? 0} active perspectives.`
                      : 'Run Analysis on a project inside Request to generate perspectives, status counts, and a clear project summary.'}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {[
                      ['Confirmed', stats.confirmed],
                      ['Unclear', stats.unclear],
                      ['Missing', stats.missing],
                      ['Open questions', stats.openQuestions],
                    ].map(([label, val]) => (
                      <div
                        key={String(label)}
                        className="rounded-2xl bg-[#F7F9FC] border border-[#E6EAF0] p-4"
                      >
                        <p className="text-[28px] font-extrabold text-[#0F172A] tabular-nums">
                          {val}
                        </p>
                        <p className="text-[12.5px] text-[#64748B] mt-0.5">{label}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {demoTab === 'evidence' && (
                <div className="space-y-4">
                  <p className="text-[15px] text-[#475569]">
                    Every extracted requirement links directly to the exact wording, file, or image
                    that supports it.
                  </p>
                  {activeProject && activeProject.requirements.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {activeProject.requirements.slice(0, 4).map((req) => (
                        <div
                          key={req.code}
                          className="rounded-2xl border border-[#E6EAF0] bg-[#FAFBFD] p-4"
                        >
                          <p className="text-[12px] font-semibold text-[#0284C7]">{req.status}</p>
                          <p className="text-[14.5px] font-bold text-[#0F172A] mt-1">
                            {req.title}
                          </p>
                          <p className="text-[12.5px] text-[#64748B] mt-1 line-clamp-2">
                            {req.sourcePhrase
                              ? `“${req.sourcePhrase}”`
                              : 'Not stated yet — marked for clarification.'}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-[#F7F9FC] border border-dashed border-[#CBD5E1] p-6 text-[14px] text-[#475569]">
                      Analyze a request first to trace every requirement back to its source words
                      and visual uploads.
                    </div>
                  )}
                </div>
              )}

              {demoTab === 'clarify' && (
                <div className="space-y-4">
                  <p className="text-[15px] text-[#475569]">
                    Prioritized questions focus on scope, budget, and timeline risks. Client
                    replies become reviewable proposed changes before anything is updated.
                  </p>
                  {activeProject && activeProject.questions.length > 0 ? (
                    <div className="space-y-2.5">
                      {activeProject.questions.slice(0, 3).map((q) => (
                        <div
                          key={q.code}
                          className="rounded-2xl border border-[#E6EAF0] bg-[#FAFBFD] p-4 flex items-center justify-between gap-4"
                        >
                          <p className="text-[14px] font-medium text-[#0F172A]">{q.question}</p>
                          <span className="text-[12px] font-semibold text-[#6366F1] shrink-0">
                            {q.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-[#F7F9FC] border border-dashed border-[#CBD5E1] p-6 text-[14px] text-[#475569]">
                      No clarification questions yet. Analyze your project to uncover missing
                      decisions automatically.
                    </div>
                  )}
                </div>
              )}

              {demoTab === 'graph' && (
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                  <div className="space-y-2 max-w-[620px]">
                    <p className="text-[16px] font-bold text-[#0F172A]">
                      {activeProject && activeProject.relationships.length > 0
                        ? `${activeProject.relationships.length} relationship links mapped`
                        : 'Interactive dependency and impact map'}
                    </p>
                    <p className="text-[14.5px] text-[#475569] leading-relaxed">
                      Click any requirement, question, or conflict to isolate its connected
                      neighborhood and see downstream impacts on cost, scope, and timeline.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenStage('graph')}
                    className="inline-flex items-center gap-2 h-11 px-5 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#F1F5F9] text-[14px] font-semibold text-[#0F172A] shrink-0"
                  >
                    <GitBranch className="w-4 h-4 text-[#0284C7]" />
                    <span>Explore Graph</span>
                  </button>
                </div>
              )}

              {demoTab === 'brief' && (
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
                  <div className="space-y-2 max-w-[620px]">
                    <p className="text-[16px] font-bold text-[#0F172A]">
                      {activeProject?.brief
                        ? 'Your editable brief is compiled and ready'
                        : 'Clean, editable project brief with honest scope status'}
                    </p>
                    <p className="text-[14.5px] text-[#475569] leading-relaxed">
                      Only confirmed items appear as agreed scope; unresolved questions remain
                      clearly labeled. Export directly to DOCX or printable PDF.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenStage('brief')}
                    className="inline-flex items-center gap-2 h-11 px-5 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white text-[14px] font-semibold shrink-0"
                  >
                    <FileText className="w-4 h-4" />
                    <span>Open Brief</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION G — FINAL CALL TO ACTION */}
      <section className="relative overflow-hidden bg-[#061320] text-white py-20 lg:py-28">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(14,165,233,0.18),transparent_65%)]"
        />
        <div className="relative max-w-[820px] mx-auto px-6 text-center space-y-6">
          <p className="text-[12px] font-semibold tracking-[0.14em] uppercase text-[#38BDF8]">
            Ready when you are
          </p>
          <h2 className="text-[36px] sm:text-[50px] font-extrabold tracking-[-0.03em] leading-[1.08] text-white text-balance">
            Bring your ideas. Leave with clarity.
          </h2>
          <p className="text-[17px] text-slate-300 leading-relaxed max-w-[580px] mx-auto">
            Start a real conversation with BriefReady, bring your voice notes and visual references,
            and compile a project brief your team can act on immediately.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3.5">
            <button
              type="button"
              onClick={onStartProject}
              className="inline-flex items-center gap-2 h-12 px-7 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-[15px] font-semibold transition-colors shadow-[0_8px_28px_rgba(14,165,233,0.34)]"
            >
              <span>Start Building Your Project Brief</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-2 h-12 px-6 rounded-xl border border-white/20 text-white hover:bg-white/[0.08] text-[15px] font-semibold transition-colors"
            >
              <Settings className="w-4 h-4" />
              <span>AI Settings</span>
            </button>
          </div>
        </div>
      </section>

      {/* Minimal Quiet Footer */}
      <footer className="bg-[#040D16] border-t border-white/[0.07] text-slate-400">
        <div className="max-w-[1320px] mx-auto px-6 lg:px-10 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#0EA5E9] text-white font-bold text-[14px] flex items-center justify-center font-display">
              B
            </div>
            <div>
              <p className="text-[14px] font-bold text-white leading-tight">BriefReady</p>
              <p className="text-[11.5px] text-slate-400">The Adaptive Requirement Compiler</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-[13px]">
            <button
              type="button"
              onClick={() => onOpenStage('request')}
              className="hover:text-white transition-colors"
            >
              Workspace
            </button>
            <button
              type="button"
              onClick={onOpenGuide}
              className="hover:text-white transition-colors"
            >
              Quick guide
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="hover:text-white transition-colors"
            >
              AI settings
            </button>
            <span className="inline-flex items-center gap-1.5 text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Keys encrypted at rest</span>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
