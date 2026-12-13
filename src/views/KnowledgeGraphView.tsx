import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  FileSearch,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import type {
  AuthUser,
  EvidenceInspectionTarget,
  GraphEdgeKind,
  GraphNode,
  GraphNodeKind,
  NavRoute,
  NotificationItem,
  ResearchSession,
  UserSettings,
} from '../types/research';
import { PageHeader } from '../components/PageHeader';

interface KnowledgeGraphViewProps {
  user: AuthUser | null;
  session: ResearchSession;
  settings: UserSettings;
  notifications: NotificationItem[];
  onInspectEvidence: (target: EvidenceInspectionTarget) => void;
  onNavigate: (route: NavRoute) => void;
  onMarkAllRead: () => void;
  onOpenMobileMenu: () => void;
  onLogout: () => void;
  onSignInClick?: () => void;
  onBackToHome?: () => void;
}

type KindFilter = 'all' | GraphNodeKind;
type RelationFilter = 'all' | 'verified' | 'inferred' | GraphEdgeKind;

function getNodeColor(kind: GraphNodeKind): string {
  switch (kind) {
    case 'concept':
    case 'theme':
      return '#E5C49A';
    case 'paper':
      return '#B794F4';
    case 'author':
      return '#9D65F5';
    case 'gap':
      return '#E07A86';
    case 'hypothesis':
      return '#7EC4A7';
    default:
      return '#B794F4';
  }
}

export const KnowledgeGraphView: React.FC<KnowledgeGraphViewProps> = ({
  user,
  session,
  settings,
  notifications,
  onInspectEvidence,
  onNavigate,
  onMarkAllRead,
  onOpenMobileMenu,
  onLogout,
  onSignInClick,
  onBackToHome,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [relationFilter, setRelationFilter] = useState<RelationFilter>('all');
  const [selectedNodeId, setSelectedNodeId] = useState<string>(session.graphNodes[0]?.id || '');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const nodesMap = useMemo(() => {
    const map = new Map<string, GraphNode>();
    session.graphNodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [session.graphNodes]);

  const selectedNode = nodesMap.get(selectedNodeId) || session.graphNodes[0];

  const isNodeMatched = (node: GraphNode): boolean => {
    const matchesKind =
      kindFilter === 'all' ||
      node.kind === kindFilter ||
      (kindFilter === 'concept' && node.kind === 'theme');
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      node.title.toLowerCase().includes(q) ||
      node.label.toLowerCase().includes(q) ||
      node.meta.toLowerCase().includes(q) ||
      node.desc.toLowerCase().includes(q);
    return matchesKind && matchesSearch;
  };

  const visibleEdges = useMemo(() => {
    return session.graphEdges.filter((edge) => {
      if (relationFilter === 'verified') return edge.verified;
      if (relationFilter === 'inferred') return !edge.verified;
      if (relationFilter !== 'all') return edge.relation === relationFilter;
      return true;
    });
  }, [relationFilter, session.graphEdges]);

  const relatedPapers = useMemo(() => {
    if (selectedNode?.paperId) {
      const exact = session.papers.find((p) => p.id === selectedNode.paperId);
      if (exact) return [exact, ...session.papers.filter((p) => p.id !== exact.id).slice(0, 2)];
    }
    const qWords = (selectedNode?.title || '')
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 3);
    const scored = session.papers.map((paper) => {
      const hay = `${paper.title} ${paper.authorsDisplay} ${paper.abstract || ''} ${paper.mainFindings || ''}`.toLowerCase();
      const score = qWords.reduce((acc, w) => (hay.includes(w) ? acc + 1 : acc), 0);
      return { paper, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 3).map((s) => s.paper);
  }, [selectedNode, session.papers]);

  const uniqueAuthorsCount = useMemo(() => {
    const set = new Set<string>();
    session.papers.forEach((p) => p.authors.forEach((a) => set.add(a)));
    return set.size;
  }, [session.papers]);

  const handleZoomIn = () => setZoom((z) => Math.min(1.6, +(z + 0.15).toFixed(2)));
  const handleZoomOut = () => setZoom((z) => Math.max(0.65, +(z - 0.15).toFixed(2)));
  const handleFitScreen = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  return (
    <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-8 flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Knowledge Graph"
        subtitle={`Interactive scientific constellation mapping ${session.papers.length} papers, ${uniqueAuthorsCount} researchers, ${session.keyThemes.length} themes, ${session.gaps.length} gaps, and ${session.hypotheses.length} hypotheses.`}
        user={user}
        settings={settings}
        notifications={notifications}
        onMarkAllRead={onMarkAllRead}
        onOpenMobileMenu={onOpenMobileMenu}
        onNavigate={onNavigate}
        onLogout={onLogout}
        onSignInClick={onSignInClick}
        onBackToHome={onBackToHome}
      />

      {/* Search, Node Type Filter & Relation Filter */}
      <section
        aria-label="Graph controls"
        className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-3.5 sm:p-4 flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="relative flex items-center flex-1 min-w-0 w-full sm:min-w-[240px] max-w-md">
            <Search className="w-4 h-4 absolute left-3.5 text-primary pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter nodes by paper, author, concept, gap, or hypothesis..."
              className="w-full rounded-full border border-outline bg-surface-secondary/90 pl-10 pr-4 py-2 text-[16px] sm:text-[13px] text-on-surface placeholder:text-on-surface-muted/60 focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'All Nodes' },
                { id: 'concept', label: 'Concepts' },
                { id: 'paper', label: 'Papers' },
                { id: 'author', label: 'Authors' },
                { id: 'gap', label: 'Gaps' },
                { id: 'hypothesis', label: 'Hypotheses' },
              ] as Array<{ id: KindFilter; label: string }>
            ).map((btn) => {
              const active = kindFilter === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setKindFilter(btn.id)}
                  className={`rounded-full px-3 py-1.5 font-label text-[12px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-deep-violet border border-primary/50 text-on-surface'
                      : 'border border-outline bg-surface-secondary/70 text-on-surface-muted hover:text-on-surface'
                  }`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline/60 text-[12px]">
          <div className="flex flex-wrap items-center gap-3 text-on-surface-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-5 h-0.5 bg-success inline-block" /> Verified Structural Link
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-5 border-t border-dashed border-primary inline-block" /> AI-Inferred Conceptual Link
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <label htmlFor="edge-filter" className="font-label text-on-surface-muted">
              Edges:
            </label>
            <select
              id="edge-filter"
              value={relationFilter}
              onChange={(e) => setRelationFilter(e.target.value as RelationFilter)}
              className="max-w-full rounded-lg border border-outline bg-surface-secondary/90 px-3 py-1.5 sm:py-1 font-label text-[14px] sm:text-[12px] text-on-surface"
            >
              <option value="all">All Relations ({session.graphEdges.length})</option>
              <option value="verified">Verified Metadata Links Only</option>
              <option value="inferred">AI-Inferred Links Only</option>
              <option value="potential_contradiction">Potential Contradictions</option>
              <option value="derived_from">Gap Derivations</option>
            </select>
          </div>
        </div>
      </section>

      {/* Constellation Canvas + Selected Node Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Interactive SVG Constellation with Pan + Zoom */}
        <section
          aria-label="Citation and concept network"
          className="xl:col-span-8 rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md relative min-h-[360px] sm:min-h-[540px] overflow-hidden flex flex-col"
        >
          <div className="absolute top-2.5 left-2.5 right-2.5 sm:right-auto sm:top-4 sm:left-4 z-10 flex flex-wrap items-center gap-2 sm:gap-3 rounded-xl sm:rounded-full border border-outline bg-surface-secondary/85 px-3 sm:px-4 py-1.5 backdrop-blur-md">
            <span className="inline-flex items-center gap-1.5 font-label text-[11px] text-on-surface-muted">
              <span className="w-2.5 h-2.5 rounded-full bg-secondary" /> Concept
            </span>
            <span className="inline-flex items-center gap-1.5 font-label text-[11px] text-on-surface-muted">
              <span className="w-2.5 h-2.5 rounded-full bg-primary" /> Paper
            </span>
            <span className="inline-flex items-center gap-1.5 font-label text-[11px] text-on-surface-muted">
              <span className="w-2.5 h-2.5 rounded-full bg-tertiary" /> Author
            </span>
            <span className="inline-flex items-center gap-1.5 font-label text-[11px] text-on-surface-muted">
              <span className="w-2.5 h-2.5 rounded-full bg-error" /> Gap
            </span>
            <span className="inline-flex items-center gap-1.5 font-label text-[11px] text-on-surface-muted">
              <span className="w-2.5 h-2.5 rounded-full bg-success" /> Hypothesis
            </span>
          </div>

          {/* Pan & Zoom Controls */}
          <div className="absolute bottom-2.5 right-2.5 sm:bottom-4 sm:right-4 z-10 flex items-center gap-1 rounded-full border border-outline bg-surface-secondary/85 p-1 backdrop-blur-md">
            <button
              type="button"
              onClick={handleZoomIn}
              aria-label="Zoom in"
              className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-muted hover:text-on-surface hover:bg-deep-violet/70 transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>
            <span className="font-mono text-[12px] text-on-surface px-1.5 tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={handleZoomOut}
              aria-label="Zoom out"
              className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-muted hover:text-on-surface hover:bg-deep-violet/70 transition-colors"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleFitScreen}
              aria-label="Fit graph to screen"
              title="Fit to screen"
              className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-muted hover:text-on-surface hover:bg-deep-violet/70 transition-colors"
            >
              {zoom !== 1 || pan.x !== 0 || pan.y !== 0 ? (
                <RotateCcw className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {session.graphNodes.length === 0 ? (
            <div className="flex-1 flex items-center justify-center p-6 sm:p-10 text-center text-on-surface-muted">
              Graph nodes will appear once papers and themes are analyzed.
            </div>
          ) : (
            <svg
              viewBox="0 0 800 540"
              className="w-full h-[360px] sm:h-[540px] touch-none select-none cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).tagName === 'svg') {
                  dragStartRef.current = {
                    x: e.clientX,
                    y: e.clientY,
                    panX: pan.x,
                    panY: pan.y,
                  };
                }
              }}
              onPointerMove={(e) => {
                if (!dragStartRef.current) return;
                const dx = e.clientX - dragStartRef.current.x;
                const dy = e.clientY - dragStartRef.current.y;
                setPan({
                  x: dragStartRef.current.panX + dx,
                  y: dragStartRef.current.panY + dy,
                });
              }}
              onPointerUp={() => {
                dragStartRef.current = null;
              }}
              onPointerLeave={() => {
                dragStartRef.current = null;
              }}
            >
              <defs>
                <radialGradient id="nodeGlowViolet" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#9D65F5" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#9D65F5" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="nodeGlowGold" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#E5C49A" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#E5C49A" stopOpacity="0" />
                </radialGradient>
              </defs>

              <g
                transform={`translate(${400 * (1 - zoom) + pan.x} ${270 * (1 - zoom) + pan.y}) scale(${zoom})`}
              >
                {/* Edges */}
                {visibleEdges.map((edge) => {
                  const source = nodesMap.get(edge.from);
                  const target = nodesMap.get(edge.to);
                  if (!source || !target) return null;
                  const touchesSelected =
                    edge.from === selectedNode?.id || edge.to === selectedNode?.id;
                  const isContradiction = edge.relation === 'potential_contradiction';
                  return (
                    <line
                      key={edge.id}
                      x1={source.x}
                      y1={source.y}
                      x2={target.x}
                      y2={target.y}
                      stroke={
                        isContradiction
                          ? '#E07A86'
                          : edge.verified
                            ? '#7EC4A7'
                            : touchesSelected || edge.highlighted
                              ? '#B794F4'
                              : '#393047'
                      }
                      strokeOpacity={touchesSelected ? 0.9 : 0.6}
                      strokeWidth={touchesSelected ? 2 : 1.3}
                      strokeDasharray={edge.verified ? undefined : '4 3'}
                    />
                  );
                })}

                {/* Nodes */}
                {session.graphNodes.map((node) => {
                  const matched = isNodeMatched(node);
                  const isSelected = node.id === selectedNode?.id;
                  const isAuthor = node.kind === 'author';
                  const strokeColor = getNodeColor(node.kind);

                  return (
                    <g
                      key={node.id}
                      onClick={() => setSelectedNodeId(node.id)}
                      role="button"
                      tabIndex={0}
                      aria-label={node.title}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedNodeId(node.id);
                        }
                      }}
                      style={{ opacity: matched ? 1 : 0.2 }}
                      className="cursor-pointer transition-opacity duration-150 focus:outline-none"
                    >
                      {!isAuthor && (
                        <circle
                          cx={node.x}
                          cy={node.y}
                          r={isSelected ? 34 : 24}
                          fill={
                            node.kind === 'concept' || node.kind === 'theme'
                              ? 'url(#nodeGlowGold)'
                              : 'url(#nodeGlowViolet)'
                          }
                        />
                      )}
                      <circle
                        cx={node.x}
                        cy={node.y}
                        r={isAuthor ? 8 : isSelected ? 14 : 10}
                        fill={isAuthor ? '#9D65F5' : '#1C192B'}
                        stroke={isSelected ? '#F0E4D5' : strokeColor}
                        strokeWidth={isSelected ? 2.4 : 2}
                      />
                      <text
                        x={node.x}
                        y={isAuthor && node.y < 140 ? node.y - 16 : node.y + (isSelected ? 30 : 27)}
                        textAnchor="middle"
                        fill={isSelected ? '#F0E4D5' : '#B8B3C5'}
                        fontSize={isSelected ? 12 : 11}
                        fontWeight={isSelected ? 600 : 400}
                        fontFamily="Plus Jakarta Sans, sans-serif"
                      >
                        {node.label}
                      </text>
                    </g>
                  );
                })}
              </g>
            </svg>
          )}
        </section>

        {/* Selected Node Information Panel */}
        <aside
          aria-label="Selected node details"
          className="xl:col-span-4 rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-4 sm:p-6 flex flex-col justify-between gap-5"
        >
          {selectedNode ? (
            <div className="flex flex-col gap-5">
              <div>
                <span className="font-label text-[12px] font-medium text-secondary block mb-1">
                  {selectedNode.meta}
                </span>
                <h2 className="font-headline text-[22px] sm:text-[26px] leading-[1.2] font-semibold text-on-surface break-words">
                  {selectedNode.title}
                </h2>
                <p className="font-body text-[14px] text-on-surface-muted mt-2 leading-relaxed">
                  {selectedNode.desc}
                </p>

                <div className="flex flex-wrap items-center gap-2 mt-3">
                  {selectedNode.sourceUrl && (
                    <a
                      href={selectedNode.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full border border-outline bg-surface-secondary/80 px-3 py-1 font-label text-[11px] text-primary hover:border-primary/60"
                    >
                      <span>Original Record</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onInspectEvidence({
                        title: selectedNode.title,
                        kind: selectedNode.kind === 'gap' ? 'gap' : selectedNode.kind === 'hypothesis' ? 'hypothesis' : 'paper',
                        explanation: selectedNode.desc,
                        paperIds: selectedNode.paperId ? [selectedNode.paperId] : relatedPapers.map((p) => p.id),
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-full border border-primary/45 bg-deep-violet/60 px-3 py-1 font-label text-[11px] text-on-surface hover:bg-deep-violet"
                  >
                    <FileSearch className="w-3 h-3 text-secondary" />
                    <span>View Evidence</span>
                  </button>
                </div>
              </div>

              <div className="border-t border-outline/70 pt-4">
                <h3 className="font-title text-[15px] font-semibold text-on-surface mb-3">
                  Linked Studies
                </h3>
                <ul className="flex flex-col gap-2.5">
                  {relatedPapers.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => onNavigate('compare')}
                        className="w-full text-left rounded-lg border border-outline/80 bg-surface-secondary/70 hover:border-primary/50 p-3 transition-colors"
                      >
                        <span className="block font-title text-[14px] font-semibold text-on-surface">
                          {p.title}
                        </span>
                        <span className="block font-body text-[13px] text-on-surface-muted mt-0.5 tabular-nums">
                          {p.shortLabel} · {p.citationCount !== null ? `Cited by ${p.citationCount.toLocaleString()}` : p.verificationStatus}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="border-t border-outline/70 pt-4 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-outline/70 bg-surface-secondary/60 p-3">
                  <span className="block font-display text-[28px] font-semibold text-primary tabular-nums leading-none">
                    {selectedNode.inboundCitations.toLocaleString()}
                  </span>
                  <span className="block font-body text-[12px] text-on-surface-muted mt-1">
                    Reported Citations
                  </span>
                </div>
                <div className="rounded-lg border border-outline/70 bg-surface-secondary/60 p-3">
                  <span className="block font-display text-[28px] font-semibold text-secondary tabular-nums leading-none">
                    {selectedNode.crossClusterLinks}
                  </span>
                  <span className="block font-body text-[12px] text-on-surface-muted mt-1">
                    Cross-Cluster Links
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <p className="font-body text-[14px] text-on-surface-muted">Select a node to inspect.</p>
          )}

          <button
            type="button"
            onClick={() => onNavigate('compare')}
            className="inline-flex items-center justify-center gap-2 rounded-full border border-secondary/70 bg-surface-secondary/80 text-secondary px-5 py-2.5 font-label text-[13px] font-medium hover:bg-secondary/15 transition-colors whitespace-nowrap"
          >
            <span>Compare Linked Studies</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </aside>
      </div>
    </div>
  );
};
