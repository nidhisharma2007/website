import React, { useEffect, useMemo, useRef, useState } from 'react';
import cytoscape, { type Core, type ElementDefinition } from 'cytoscape';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  RefreshCw,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import type { RequirementItem, RequirementRelationship } from '../../shared/types';
import { getStatusHex, StatusLabel } from './StatusLabel';

interface RelationshipMapProps {
  requirements: RequirementItem[];
  relationships: RequirementRelationship[];
  selectedReqCode: string | null;
  onSelectRequirement: (reqCode: string) => void;
  onOpenInEvidence?: (reqCode: string) => void;
  onRefreshMap: () => void;
  isRefreshing: boolean;
}

type EdgeFilter = 'all' | 'conflicts' | 'source' | 'proposed';
type LayoutName = 'cose' | 'breadthfirst' | 'concentric';

export function RelationshipMap({
  requirements,
  relationships,
  selectedReqCode,
  onSelectRequirement,
  onOpenInEvidence,
  onRefreshMap,
  isRefreshing,
}: RelationshipMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const onSelectRequirementRef = useRef(onSelectRequirement);
  onSelectRequirementRef.current = onSelectRequirement;

  const [edgeFilter, setEdgeFilter] = useState<EdgeFilter>('all');
  const [layoutName, setLayoutName] = useState<LayoutName>('cose');
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const titleByCode = useMemo(
    () => new Map(requirements.map((r) => [r.code, r.title])),
    [requirements]
  );

  const filteredRelationships = useMemo(() => {
    return relationships.filter((rel) => {
      if (edgeFilter === 'conflicts') return rel.isConflict;
      if (edgeFilter === 'source') return rel.evidenceBasis === 'Source-backed';
      if (edgeFilter === 'proposed') return rel.evidenceBasis === 'AI-proposed';
      return true;
    });
  }, [edgeFilter, relationships]);

  // Display only genuinely connected requirements so Missing/unrelated items never clutter the graph
  const visibleRequirements = useMemo(() => {
    const connected = new Set<string>();
    for (const rel of filteredRelationships) {
      connected.add(rel.sourceReqCode);
      connected.add(rel.targetReqCode);
    }
    return connected.size > 0
      ? requirements.filter((r) => connected.has(r.code))
      : [];
  }, [filteredRelationships, requirements]);

  const conflictCount = useMemo(
    () => relationships.filter((r) => r.isConflict).length,
    [relationships]
  );

  const selectedEdge = useMemo(
    () => relationships.find((r) => r.id === selectedEdgeId) ?? null,
    [relationships, selectedEdgeId]
  );

  const selectedReq = useMemo(
    () => requirements.find((r) => r.code === selectedReqCode) ?? null,
    [requirements, selectedReqCode]
  );

  useEffect(() => {
    if (!containerRef.current || visibleRequirements.length === 0) return;

    const reqCodes = new Set(visibleRequirements.map((r) => r.code));
    const elements: ElementDefinition[] = [];

    // Pure natural-language labels on nodes — zero technical codes!
    for (const req of visibleRequirements) {
      const displayLabel = req.title.length > 36 ? `${req.title.slice(0, 34)}…` : req.title;
      elements.push({
        data: {
          id: req.code,
          label: displayLabel,
          status: req.status,
          borderColor: getStatusHex(req.status),
        },
      });
    }

    for (const rel of filteredRelationships) {
      if (!reqCodes.has(rel.sourceReqCode) || !reqCodes.has(rel.targetReqCode)) continue;
      elements.push({
        data: {
          id: rel.id,
          source: rel.sourceReqCode,
          target: rel.targetReqCode,
          label: rel.label,
          isConflict: rel.isConflict ? 'yes' : 'no',
          evidenceBasis: rel.evidenceBasis,
          type: rel.type,
        },
      });
    }

    if (cyRef.current) {
      cyRef.current.destroy();
      cyRef.current = null;
    }

    const cy = cytoscape({
      container: containerRef.current,
      elements,
      wheelSensitivity: 0.25,
      minZoom: 0.35,
      maxZoom: 2.2,
      style: [
        {
          selector: 'node',
          style: {
            'shape': 'round-rectangle',
            'width': 184,
            'height': 56,
            'background-color': '#FFFFFF',
            'border-width': 2,
            'border-color': 'data(borderColor)',
            'label': 'data(label)',
            'text-wrap': 'wrap',
            'text-max-width': '164px',
            'text-valign': 'center',
            'text-halign': 'center',
            'font-family': 'Plus Jakarta Sans, system-ui, sans-serif',
            'font-size': 11,
            'font-weight': 600,
            'color': '#0F172A',
            'line-height': 1.28,
            'padding': '8px',
            'transition-property': 'opacity, border-color, background-color',
            'transition-duration': 180,
          },
        },
        {
          selector: 'node:selected',
          style: {
            'background-color': '#F0FDFA',
            'border-width': 3,
            'border-color': '#0284C7',
          },
        },
        {
          selector: 'node.dimmed',
          style: {
            'opacity': 0.22,
          },
        },
        {
          selector: 'edge',
          style: {
            'width': 1.8,
            'curve-style': 'bezier',
            'target-arrow-shape': 'triangle',
            'target-arrow-color': '#64748B',
            'line-color': '#64748B',
            'arrow-scale': 0.85,
            'label': 'data(label)',
            'font-family': 'Public Sans, system-ui, sans-serif',
            'font-size': 10,
            'color': '#334155',
            'text-background-color': '#FFFFFF',
            'text-background-opacity': 0.94,
            'text-background-padding': '2px',
            'text-rotation': 'autorotate',
            'transition-property': 'opacity, line-color, width',
            'transition-duration': 180,
          },
        },
        {
          selector: 'edge[evidenceBasis = "AI-proposed"]',
          style: {
            'line-style': 'dashed',
            'line-dash-pattern': [6, 4],
            'line-color': '#6B7280',
            'target-arrow-color': '#6B7280',
          },
        },
        {
          selector: 'edge[isConflict = "yes"]',
          style: {
            'width': 2.5,
            'line-color': '#C2410C',
            'target-arrow-color': '#C2410C',
            'line-style': 'dashed',
            'line-dash-pattern': [5, 3],
            'color': '#9A3412',
            'font-weight': 600,
          },
        },
        {
          selector: 'edge:selected',
          style: {
            'width': 3,
            'line-color': '#0284C7',
            'target-arrow-color': '#0284C7',
          },
        },
        {
          selector: 'edge.dimmed',
          style: {
            'opacity': 0.16,
          },
        },
      ],
      layout:
        layoutName === 'breadthfirst'
          ? { name: 'breadthfirst', directed: true, padding: 44, spacingFactor: 1.38 }
          : layoutName === 'concentric'
            ? { name: 'concentric', padding: 44, minNodeSpacing: 64 }
            : {
                name: 'cose',
                animate: false,
                padding: 46,
                nodeRepulsion: () => 13500,
                idealEdgeLength: () => 205,
                edgeElasticity: () => 120,
              },
    });

    cy.on('tap', 'node', (evt) => {
      const id = evt.target.id();
      setSelectedEdgeId(null);
      onSelectRequirementRef.current(id);
    });

    cy.on('tap', 'edge', (evt) => {
      setSelectedEdgeId(evt.target.id());
    });

    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        setSelectedEdgeId(null);
        cy.elements().removeClass('dimmed');
      }
    });

    cy.on('mouseover', 'node, edge', () => {
      if (containerRef.current) containerRef.current.style.cursor = 'pointer';
    });
    cy.on('mouseout', 'node, edge', () => {
      if (containerRef.current) containerRef.current.style.cursor = 'grab';
    });

    cy.fit(undefined, 42);
    cyRef.current = cy;

    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [filteredRelationships, layoutName, visibleRequirements]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;

    cy.elements().removeClass('dimmed');
    cy.nodes().unselect();
    cy.edges().unselect();

    if (selectedEdgeId) {
      const edge = cy.$id(selectedEdgeId);
      if (edge.length > 0) {
        edge.select();
        const connected = edge.connectedNodes().union(edge);
        cy.elements().difference(connected).addClass('dimmed');
      }
      return;
    }

    if (selectedReqCode) {
      const target = cy.$id(selectedReqCode);
      if (target.length > 0) {
        target.select();
        const neighborhood = target.closedNeighborhood();
        cy.elements().difference(neighborhood).addClass('dimmed');
      }
    }
  }, [selectedReqCode, selectedEdgeId, filteredRelationships, layoutName]);

  const connectedEdgesForReq = useMemo(() => {
    if (!selectedReqCode) return [];
    return relationships.filter(
      (r) => r.sourceReqCode === selectedReqCode || r.targetReqCode === selectedReqCode
    );
  }, [relationships, selectedReqCode]);

  return (
    <div className="bg-white border border-[#E2E6EC] rounded-xl overflow-hidden">
      {/* Toolbar */}
      <div className="px-4 py-3 border-b border-[#EEF1F5] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg">
          {(
            [
              { id: 'all', label: `All (${relationships.length})` },
              { id: 'conflicts', label: `Conflicts (${conflictCount})` },
              { id: 'source', label: 'Evidence-backed' },
              { id: 'proposed', label: 'Suggested' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setEdgeFilter(tab.id)}
              className={`px-2.5 py-1 text-[12px] font-medium rounded-md whitespace-nowrap transition-colors ${
                edgeFilter === tab.id
                  ? 'bg-white text-[#0F172A] shadow-sm'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Graph layout"
            value={layoutName}
            onChange={(e) => setLayoutName(e.target.value as LayoutName)}
            className="text-[12px] border border-[#D1D5DB] rounded-md px-2 py-1.5 bg-white text-[#374151] focus:border-[#0284C7] focus:outline-none"
          >
            <option value="cose">Force Layout</option>
            <option value="breadthfirst">Flow Layout</option>
            <option value="concentric">Ring Layout</option>
          </select>
          <button
            type="button"
            onClick={() => cyRef.current?.zoom(cyRef.current.zoom() * 1.2)}
            className="p-1.5 border border-[#D1D5DB] rounded-md text-[#374151] hover:bg-[#F3F4F6]"
            title="Zoom in"
            aria-label="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => cyRef.current?.zoom(cyRef.current.zoom() * 0.82)}
            className="p-1.5 border border-[#D1D5DB] rounded-md text-[#374151] hover:bg-[#F3F4F6]"
            title="Zoom out"
            aria-label="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => cyRef.current?.fit(undefined, 38)}
            className="p-1.5 border border-[#D1D5DB] rounded-md text-[#374151] hover:bg-[#F3F4F6]"
            title="Fit to screen"
            aria-label="Fit to screen"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={isRefreshing}
            onClick={onRefreshMap}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-[#D1D5DB] rounded-md text-[12px] font-medium text-[#374151] hover:bg-[#F3F4F6] disabled:opacity-50 whitespace-nowrap"
          >
            {isRefreshing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0284C7]" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Reset layout</span>
          </button>
        </div>
      </div>

      {/* Canvas + Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_290px]">
        <div className="relative bg-[#FAFBFB] min-h-[420px] h-[450px]">
          <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
          {filteredRelationships.length === 0 && (
            <div className="pointer-events-none absolute top-3 left-3 bg-white/95 border border-[#E2E6EC] rounded-lg px-3 py-1.5 text-[12px] text-[#4B5563]">
              No connections match this filter.
            </div>
          )}
        </div>

        <div className="border-t xl:border-t-0 xl:border-l border-[#EEF1F5] p-4 flex flex-col justify-between gap-4 bg-white">
          <div className="space-y-3">
            <h4 className="text-[12.5px] font-semibold text-[#0F172A]">
              {selectedEdge
                ? 'Connection Details'
                : selectedReq
                  ? 'Selected Requirement'
                  : 'Inspect Connections'}
            </h4>

            {selectedEdge ? (
              <div className="space-y-2.5 text-[12.5px]">
                <p className="text-[12px] text-[#0F172A] leading-snug">
                  <span className="font-medium">
                    {titleByCode.get(selectedEdge.sourceReqCode) || 'Requirement'}
                  </span>{' '}
                  <span aria-hidden="true" className="text-[#6B7280]">→</span>{' '}
                  <span className="font-medium">
                    {titleByCode.get(selectedEdge.targetReqCode) || 'Requirement'}
                  </span>
                </p>
                <p className="font-semibold text-[#0284C7]">{selectedEdge.label}</p>
                {selectedEdge.isConflict && (
                  <p className="inline-flex items-center gap-1.5 text-[#9A3412] font-medium">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>Potential conflict</span>
                  </p>
                )}
                <p className="text-[12px] text-[#6B7280]">
                  Basis:{' '}
                  <span className="text-[#111827] font-medium">
                    {selectedEdge.evidenceBasis === 'Source-backed'
                      ? 'Supported by your input'
                      : 'Suggested for verification'}
                  </span>
                </p>
                <div className="pt-2 border-t border-[#EEF1F5] space-y-2">
                  <div>
                    <p className="text-[11px] font-medium text-[#6B7280]">Why they connect</p>
                    <p className="text-[#374151] leading-relaxed mt-0.5">{selectedEdge.explanation}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-[#6B7280]">Impact if changed</p>
                    <p className="text-[#374151] leading-relaxed mt-0.5">{selectedEdge.changeImpact}</p>
                  </div>
                </div>
              </div>
            ) : selectedReq ? (
              <div className="space-y-2.5 text-[12.5px]">
                <div className="flex items-center justify-between gap-2">
                  <StatusLabel status={selectedReq.status} />
                  <span className="text-[11.5px] text-[#6B7280]">{selectedReq.category}</span>
                </div>
                <p className="font-semibold text-[#0F172A] leading-snug">{selectedReq.title}</p>
                <p className="text-[#4B5563] leading-relaxed">{selectedReq.description}</p>
                {onOpenInEvidence && (
                  <button
                    type="button"
                    onClick={() => onOpenInEvidence(selectedReq.code)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#0284C7] text-[#0284C7] bg-white hover:bg-[#F0FDFA] text-[12px] font-medium"
                  >
                    <span>Open in Evidence</span>
                  </button>
                )}
                {connectedEdgesForReq.length > 0 && (
                  <div className="pt-2 border-t border-[#EEF1F5] space-y-1.5">
                    <p className="text-[11px] font-medium text-[#6B7280]">
                      Connected items ({connectedEdgesForReq.length})
                    </p>
                    {connectedEdgesForReq.slice(0, 5).map((e) => {
                      const otherCode =
                        e.sourceReqCode === selectedReqCode ? e.targetReqCode : e.sourceReqCode;
                      return (
                        <button
                          key={e.id}
                          type="button"
                          onClick={() => setSelectedEdgeId(e.id)}
                          className="w-full text-left text-[12px] text-[#374151] hover:text-[#0284C7] py-0.5 truncate"
                        >
                          {e.label} · {titleByCode.get(otherCode) || 'Requirement'}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[12.5px] text-[#6B7280] leading-relaxed">
                Click any requirement or labelled connection to see why items depend on each other and what changes downstream.
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-[#EEF1F5] text-[11.5px] text-[#4B5563] space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-5 h-0.5 bg-[#64748B] inline-block" />
              <span>Evidence-backed link</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-5 border-t-2 border-dashed border-[#6B7280] inline-block" />
              <span>Suggested (verify)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-5 border-t-2 border-dashed border-[#C2410C] inline-block" />
              <span>Potential conflict</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
