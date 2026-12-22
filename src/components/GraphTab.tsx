import React, { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { ProjectState } from '../../shared/types';
import { api } from '../lib/api';
import { RelationshipMap } from './RelationshipMap';

interface GraphTabProps {
  project: ProjectState;
  onProjectUpdate: (project: ProjectState) => void;
  onOpenInEvidence: (reqCode: string) => void;
  onNavigateRequest: () => void;
  onNavigateBrief: () => void;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function GraphTab({
  project,
  onProjectUpdate,
  onOpenInEvidence,
  onNavigateRequest,
  onNavigateBrief,
  onError,
  onNotice,
}: GraphTabProps) {
  const [selectedReqCode, setSelectedReqCode] = useState<string | null>(
    project.relationships[0]?.sourceReqCode ?? null
  );
  const [isRefreshing, setIsRefreshing] = useState(false);

  const reqTitleMap = useMemo(
    () => new Map(project.requirements.map((r) => [r.code, r.title])),
    [project.requirements]
  );

  async function handleRefreshMap() {
    setIsRefreshing(true);
    try {
      const res = await api.refreshRelationships(project.id);
      onProjectUpdate(res.project);
      onNotice('Relationship graph updated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update graph.');
    } finally {
      setIsRefreshing(false);
    }
  }

  if (project.requirements.length === 0) {
    return (
      <div className="max-w-[680px] mx-auto px-5 sm:px-8 py-16 text-center space-y-4">
        <p className="text-[11px] font-semibold tracking-[0.1em] uppercase text-[#0284C7]">
          Step 5 · Relationship Graph
        </p>
        <h1 className="text-[24px] font-bold text-[#0F172A]">No relationships to show yet</h1>
        <p className="text-[14.5px] text-[#475569] max-w-[52ch] mx-auto leading-relaxed">
          Analyse your project in <strong>Request</strong> first to visualise how requirements and dependencies connect.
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
    <div className="max-w-[1180px] mx-auto px-5 sm:px-8 py-8 space-y-8 pb-20">
      {/* Header */}
      <header className="space-y-1.5 max-w-[70ch]">
        <p className="text-[11px] font-semibold tracking-[0.1em] uppercase text-[#0284C7]">
          Step 5 · Relationship Graph
        </p>
        <h1 className="text-[26px] sm:text-[30px] font-bold tracking-tight text-[#0F172A] leading-tight [text-wrap:balance]">
          How requirements and dependencies connect
        </h1>
        <p className="text-[14.5px] text-[#475569] leading-relaxed">
          Solid links are supported by what you shared; dashed links are suggested relationships to verify. Click any item to inspect its impact.
        </p>
      </header>

      {/* Main Graph Workspace or Honest Empty State */}
      {project.relationships.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-10 text-center space-y-3">
          <h2 className="text-[18px] font-semibold text-[#0F172A]">
            No strong connections identified yet
          </h2>
          <p className="text-[14px] text-[#475569] max-w-[54ch] mx-auto leading-relaxed">
            BriefReady avoids inventing artificial links. If you add more details or clarify items, you can refresh the graph to check for genuine dependencies or conflicts.
          </p>
          <button
            type="button"
            disabled={isRefreshing}
            onClick={() => void handleRefreshMap()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#CBD5E1] bg-white text-[13px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-50"
          >
            <span>{isRefreshing ? 'Checking connections...' : 'Check for connections'}</span>
          </button>
        </div>
      ) : (
        <>
          <RelationshipMap
            requirements={project.requirements}
            relationships={project.relationships}
            selectedReqCode={selectedReqCode}
            onSelectRequirement={(code) => setSelectedReqCode(code)}
            onOpenInEvidence={onOpenInEvidence}
            onRefreshMap={() => void handleRefreshMap()}
            isRefreshing={isRefreshing}
          />

          {/* Clean Accessible Text Table (Zero Technical Codes) */}
          <section className="space-y-2.5">
            <div>
              <h2 className="text-[16px] font-semibold text-[#0F172A]">
                Text summary of connections
              </h2>
              <p className="text-[13px] text-[#64748B]">
                The same relationships in plain language for quick scanning and accessibility.
              </p>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-x-auto">
              <table className="w-full text-left text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] text-[12px] font-semibold">
                    <th className="py-3 px-4">From</th>
                    <th className="py-3 px-4">Relationship</th>
                    <th className="py-3 px-4">To</th>
                    <th className="py-3 px-4">Basis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {project.relationships.map((rel) => {
                    const fromTitle = reqTitleMap.get(rel.sourceReqCode) || 'Requirement';
                    const toTitle = reqTitleMap.get(rel.targetReqCode) || 'Requirement';
                    return (
                      <tr key={rel.id} className="hover:bg-[#FAFBFD]">
                        <td className="py-3 px-4 font-medium text-[#0F172A]">{fromTitle}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-medium ${
                              rel.isConflict ? 'text-[#C2410C]' : 'text-[#0284C7]'
                            }`}
                          >
                            {rel.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-medium text-[#0F172A]">{toTitle}</td>
                        <td className="py-3 px-4 text-[#64748B] whitespace-nowrap">
                          {rel.evidenceBasis === 'Source-backed'
                            ? 'Source-backed'
                            : 'Suggested (verify)'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Continue Action */}
      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={onNavigateBrief}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0284C7] text-white text-[13.5px] font-semibold hover:bg-[#0369A1] transition-colors shadow-sm"
        >
          <span>Continue to Brief</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
