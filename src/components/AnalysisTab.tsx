import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  HelpCircle,
  AlertCircle,
  Ban,
  AlertTriangle,
  MessageSquare,
  ArrowRight,
  RefreshCw,
  Loader2,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import type { ProjectState, RequirementStatus } from '../../shared/types';
import { VisualGallery, getVisualSources } from './VisualGallery';

interface AnalysisTabProps {
  project: ProjectState;
  isReanalyzing: boolean;
  onReanalyze: () => void;
  onNavigateRequest: () => void;
  onNavigateEvidence: (statusFilter?: 'All' | RequirementStatus) => void;
  onNavigateClarify: () => void;
  onNavigateGraph: () => void;
}

export function AnalysisTab({
  project,
  isReanalyzing,
  onReanalyze,
  onNavigateRequest,
  onNavigateEvidence,
  onNavigateClarify,
  onNavigateGraph,
}: AnalysisTabProps) {
  const [showContextDetails, setShowContextDetails] = useState(false);
  const counts = useMemo(() => {
    const confirmed = project.requirements.filter((r) => r.status === 'Confirmed').length;
    const unclear = project.requirements.filter((r) => r.status === 'Unclear').length;
    const missing = project.requirements.filter((r) => r.status === 'Missing').length;
    const excluded = project.requirements.filter((r) => r.status === 'Excluded').length;
    const conflicts = project.relationships.filter((rel) => rel.isConflict).length;
    const openQuestions = project.questions.filter((q) => q.status === 'Open').length;
    return { confirmed, unclear, missing, excluded, conflicts, openQuestions };
  }, [project.questions, project.relationships, project.requirements]);

  if (project.requirements.length === 0) {
    return (
      <div className="max-w-[680px] mx-auto px-5 sm:px-8 py-16 text-center space-y-4">
        <p className="text-[11px] font-semibold tracking-[0.1em] uppercase text-[#0284C7]">
          Step 2 · Analysis Overview
        </p>
        <h1 className="text-[24px] font-bold text-[#0F172A]">Nothing analysed yet</h1>
        <p className="text-[14.5px] text-[#475569] max-w-[52ch] mx-auto leading-relaxed">
          Share your project conversation and files in <strong>Request</strong>, then click{' '}
          <strong>Analyse Project</strong> to see a clear overview of what BriefReady understood.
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

  const narrative = (project.meta.understoodNarrative || '').trim() || project.meta.summary;
  const summaryCards = [
    {
      label: 'Confirmed',
      count: counts.confirmed,
      note: 'Stated clearly in your words',
      icon: CheckCircle2,
      color: 'text-[#15803D]',
      borderClass: 'border-t-2 border-t-[#16A34A]',
      onClick: () => onNavigateEvidence('Confirmed'),
    },
    {
      label: 'Unclear',
      count: counts.unclear,
      note: 'Mentioned, but needs clarity',
      icon: HelpCircle,
      color: 'text-[#B45309]',
      borderClass: 'border-t-2 border-t-[#D97706]',
      onClick: () => onNavigateEvidence('Unclear'),
    },
    {
      label: 'Missing',
      count: counts.missing,
      note: 'Important details not provided',
      icon: AlertCircle,
      color: 'text-[#475569]',
      borderClass: 'border-t-2 border-t-dashed border-t-[#64748B]',
      onClick: () => onNavigateEvidence('Missing'),
    },
    {
      label: 'Excluded',
      count: counts.excluded,
      note: 'Explicitly out of scope',
      icon: Ban,
      color: 'text-[#BE123C]',
      borderClass: 'border-t-2 border-t-[#E11D48]',
      onClick: () => onNavigateEvidence('Excluded'),
    },
    {
      label: 'Conflicts',
      count: counts.conflicts,
      note: 'Flagged for your decision',
      icon: AlertTriangle,
      color: 'text-[#C2410C]',
      borderClass: 'border-t-2 border-t-[#EA580C]',
      onClick: onNavigateGraph,
    },
    {
      label: 'Open questions',
      count: counts.openQuestions,
      note: 'Prioritised by impact',
      icon: MessageSquare,
      color: 'text-[#4338CA]',
      borderClass: 'border-t-2 border-t-[#6366F1]',
      onClick: onNavigateClarify,
    },
  ];

  const sourceCount = project.sources.length;
  const attachmentCount = project.sources.filter(
    (s) => s.type === 'document' || s.type === 'image' || s.type === 'audio'
  ).length;
  const visualImages = getVisualSources(project.sources);
  const linkedTitlesBySourceId = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const req of project.requirements) {
      if (!req.sourceId) continue;
      const list = map.get(req.sourceId) || [];
      list.push(req.title);
      map.set(req.sourceId, list);
    }
    return map;
  }, [project.requirements]);

  return (
    <div className="max-w-[1040px] mx-auto px-5 sm:px-8 py-8 space-y-8 pb-20">
      {/* Page Heading */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-[68ch]">
          <p className="text-[11px] font-semibold tracking-[0.1em] uppercase text-[#0284C7]">
            Step 2 · Analysis Overview
          </p>
          <h1 className="text-[26px] sm:text-[30px] font-bold tracking-tight text-[#0F172A] leading-tight [text-wrap:balance]">
            What your project settles — and what it doesn’t
          </h1>
          <p className="text-[14.5px] text-[#475569] leading-relaxed">
            {project.requirements.length} requirements organised for{' '}
            <span className="font-medium text-[#0F172A]">
              {project.meta.field || 'your project'}
            </span>
            . Open Evidence to inspect each supporting phrase.
          </p>
        </div>
        <button
          type="button"
          disabled={isReanalyzing}
          onClick={onReanalyze}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12.5px] font-medium rounded-lg border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-50 shrink-0 self-start sm:self-auto"
        >
          {isReanalyzing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0284C7]" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          <span>Re-analyse</span>
        </button>
      </header>

      {/* Section 1: Project Understanding */}
      <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-7 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <h2 className="text-[15px] font-semibold text-[#0284C7]">Project Understanding</h2>
        <p className="text-[15.5px] text-[#1E293B] leading-relaxed max-w-[74ch] whitespace-pre-line">
          {narrative}
        </p>
        {project.meta.objectives.length > 0 && (
          <div className="pt-2 space-y-1.5">
            <p className="text-[12.5px] font-semibold text-[#0F172A]">Main objectives</p>
            <ul className="space-y-1 text-[14px] text-[#334155] list-disc pl-5 marker:text-[#0284C7]">
              {project.meta.objectives.map((obj, idx) => (
                <li key={idx}>{obj}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Section 2: Compact Requirement Summary Cards (click to navigate) */}
      <section aria-label="Requirement summary" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className={`bg-white border border-[#E2E8F0] ${card.borderClass} rounded-xl p-4 text-left hover:shadow-md hover:border-[#CBD5E1] transition-all flex flex-col justify-between gap-2.5 group`}
            >
              <span className={`inline-flex items-center gap-1.5 text-[12px] font-semibold ${card.color}`}>
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{card.label}</span>
              </span>
              <span className="text-[30px] font-bold tracking-tight text-[#0F172A] leading-none font-display tabular-nums">
                {card.count}
              </span>
              <span className="text-[11.5px] text-[#64748B] leading-snug group-hover:text-[#334155]">
                {card.note}
              </span>
            </button>
          );
        })}
      </section>

      {/* Optional Visual References Masonry Gallery (strictly real user-uploaded images only) */}
      {visualImages.length > 0 && (
        <section className="space-y-3.5">
          <div className="space-y-0.5">
            <h2 className="text-[17px] font-semibold text-[#0F172A]">Visual references</h2>
            <p className="text-[13px] text-[#64748B]">
              Uploaded screenshots, sketches, diagrams, and reference images. Click any image to view details.
            </p>
          </div>
          <VisualGallery
            images={visualImages}
            columnsClass="columns-1 sm:columns-2 lg:columns-3 gap-4"
            linkedTitlesBySourceId={linkedTitlesBySourceId}
          />
        </section>
      )}

      {/* Secondary Project Context (Collapsed by default so Analysis stays focused) */}
      <section className="border-t border-[#E2E8F0] pt-5">
        <button
          type="button"
          onClick={() => setShowContextDetails((v) => !v)}
          aria-expanded={showContextDetails}
          className="w-full flex items-center justify-between gap-4 py-2 text-left group"
        >
          <div>
            <h2 className="text-[15.5px] font-semibold text-[#0F172A] group-hover:text-[#0284C7] transition-colors">
              Project context &amp; details
            </h2>
            <p className="text-[13px] text-[#64748B] mt-0.5">
              Project classification, detected languages, and inputs analysed.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#0284C7] shrink-0">
            <span>{showContextDetails ? 'Hide details' : 'Show details'}</span>
            {showContextDetails ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
          </span>
        </button>

        {showContextDetails && (
          <div className="pt-4 bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-4 mt-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <dl className="divide-y divide-[#F1F5F9] text-[13.5px]">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#64748B] shrink-0">Project type</dt>
                <dd className="text-[#0F172A] font-medium text-right">
                  {project.meta.field || 'General project'}
                </dd>
              </div>
              {project.meta.projectNature && (
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-[#64748B] shrink-0">Nature</dt>
                  <dd className="text-[#0F172A] font-medium text-right">
                    {project.meta.projectNature}
                  </dd>
                </div>
              )}
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#64748B] shrink-0">Languages</dt>
                <dd className="text-[#0F172A] font-medium text-right">
                  {project.meta.languageProfile || 'English'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#64748B] shrink-0">Inputs shared</dt>
                <dd className="text-[#0F172A] font-medium text-right tabular-nums">
                  {sourceCount} {sourceCount === 1 ? 'note' : 'notes'}
                  {attachmentCount > 0 && ` (${attachmentCount} attached)`}
                </dd>
              </div>
              {project.meta.lastAnalyzedAt && (
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-[#64748B] shrink-0">Last analysed</dt>
                  <dd className="text-[#0F172A] font-medium text-right tabular-nums">
                    {new Date(project.meta.lastAnalyzedAt).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </dd>
                </div>
              )}
            </dl>

            {project.meta.duplicatesConsolidatedNote && (
              <p className="pt-2 text-[12.5px] text-[#64748B] leading-relaxed border-t border-[#F1F5F9]">
                {project.meta.duplicatesConsolidatedNote}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Continue Action */}
      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={() => onNavigateEvidence('All')}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0284C7] text-white text-[13.5px] font-semibold hover:bg-[#0369A1] transition-colors shadow-sm"
        >
          <span>Continue to Evidence</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
