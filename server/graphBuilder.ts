import type {
  AcademicPaper,
  ComparativeAnalysis,
  GraphEdge,
  GraphNode,
  HypothesisItem,
  ResearchGap,
} from '../src/types/research.ts';

export function buildKnowledgeGraph(params: {
  papers: AcademicPaper[];
  keyThemes: string[];
  gaps: ResearchGap[];
  hypotheses: HypothesisItem[];
  comparative: ComparativeAnalysis | null;
}): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const { papers, keyThemes, gaps, hypotheses, comparative } = params;
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const edgeKeys = new Set<string>();

  const addEdge = (
    from: string,
    to: string,
    relation: GraphEdge['relation'],
    verified: boolean,
    highlighted = false,
  ) => {
    const key = `${from}->${to}:${relation}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({
      id: `ge-${edges.length + 1}`,
      from,
      to,
      relation,
      verified,
      highlighted,
    });
  };

  // 1. Center theme/concept nodes (up to 3)
  const themes = keyThemes.slice(0, 3);
  const themeCoords = [
    { x: 400, y: 260 },
    { x: 290, y: 175 },
    { x: 510, y: 175 },
  ];
  const themeNodeIds: string[] = [];

  themes.forEach((theme, idx) => {
    const id = `node-concept-${idx + 1}`;
    const pos = themeCoords[idx] || { x: 400, y: 260 };
    themeNodeIds.push(id);
    nodes.push({
      id,
      kind: idx === 0 ? 'concept' : 'theme',
      label: theme.length > 24 ? `${theme.slice(0, 22)}...` : theme,
      title: theme,
      meta: `${idx === 0 ? 'Core Concept' : 'Research Theme'} · Synthesized Cluster`,
      desc: `Conceptual cluster extracted across retrieved literature addressing ${theme}.`,
      x: pos.x,
      y: pos.y,
      inboundCitations: papers.length,
      crossClusterLinks: 2,
    });
  });

  // 2. Paper nodes arranged cleanly around an orbital ring (up to 6)
  const visiblePapers = papers.slice(0, 6);
  const paperNodeMap = new Map<string, string>();
  const ringRadiusX = 245;
  const ringRadiusY = 145;

  visiblePapers.forEach((paper, idx) => {
    const angle = (idx / Math.max(visiblePapers.length, 1)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.round(400 + Math.cos(angle) * ringRadiusX);
    const y = Math.round(265 + Math.sin(angle) * ringRadiusY);
    const nodeId = `node-paper-${idx + 1}`;
    paperNodeMap.set(paper.id, nodeId);

    nodes.push({
      id: nodeId,
      kind: 'paper',
      label: paper.shortLabel,
      title: paper.title,
      meta: `Paper · ${paper.venue || paper.source} (${paper.year})`,
      desc: paper.mainFindings || paper.abstract || 'Retrieved academic record.',
      x,
      y,
      paperId: paper.id,
      sourceUrl: paper.sourceUrl,
      inboundCitations: paper.citationCount ?? 0,
      crossClusterLinks: Math.max(1, paper.concepts.length),
    });

    // Connect paper -> primary concept (AI-inferred conceptual link)
    if (themeNodeIds[0]) {
      const matchedConceptIdx = themes.findIndex((t) =>
        paper.concepts.some((c) => c.toLowerCase().includes(t.toLowerCase().split(' ')[0] || '')),
      );
      const targetThemeId = themeNodeIds[matchedConceptIdx >= 0 ? matchedConceptIdx : idx % themeNodeIds.length];
      addEdge(nodeId, targetThemeId, 'discusses', false, idx < 2);
    }
  });

  // 3. Lead author nodes for top 3 papers (verified metadata authorship links)
  visiblePapers.slice(0, 3).forEach((paper, idx) => {
    const pNodeId = paperNodeMap.get(paper.id);
    const pNode = nodes.find((n) => n.id === pNodeId);
    if (!pNode || !paper.authors[0]) return;

    const aNodeId = `node-author-${idx + 1}`;
    const offsetX = pNode.x < 400 ? -85 : 85;
    const offsetY = pNode.y < 260 ? -38 : 38;

    nodes.push({
      id: aNodeId,
      kind: 'author',
      label: paper.authors[0].length > 18 ? `${paper.authors[0].slice(0, 16)}...` : paper.authors[0],
      title: paper.authors[0],
      meta: `Lead Author · ${paper.shortLabel}`,
      desc: `Authored "${paper.title}" (${paper.year}).`,
      x: Math.max(65, Math.min(735, pNode.x + offsetX)),
      y: Math.max(55, Math.min(485, pNode.y + offsetY)),
      paperId: paper.id,
      sourceUrl: paper.sourceUrl,
      inboundCitations: paper.citationCount ?? 0,
      crossClusterLinks: 1,
    });

    addEdge(pNode.id, aNodeId, 'authored_by', true, false);
  });

  // 4. Top 2 Gaps (AI-inferred derived_from edges)
  gaps.slice(0, 2).forEach((gap, idx) => {
    const gNodeId = `node-gap-${idx + 1}`;
    nodes.push({
      id: gNodeId,
      kind: 'gap',
      label: gap.title.length > 26 ? `Gap: ${gap.title.slice(0, 22)}...` : `Gap: ${gap.title}`,
      title: gap.title,
      meta: `Research Gap · ${gap.evidenceStrength} Evidence`,
      desc: gap.description,
      x: idx === 0 ? 165 : 635,
      y: 78,
      gapId: gap.id,
      inboundCitations: gap.supportingPaperIds.length,
      crossClusterLinks: Math.max(1, gap.supportingPaperIds.length),
    });

    const linkedPapers = gap.supportingPaperIds
      .map((pid) => paperNodeMap.get(pid))
      .filter((id): id is string => Boolean(id));
    if (linkedPapers.length > 0) {
      linkedPapers.slice(0, 2).forEach((pid) => addEdge(gNodeId, pid, 'derived_from', false, false));
    } else if (themeNodeIds[0]) {
      addEdge(gNodeId, themeNodeIds[0], 'derived_from', false, false);
    }
  });

  // 5. Top Hypothesis (AI-inferred supports/related_to edges)
  if (hypotheses[0]) {
    const hyp = hypotheses[0];
    const hNodeId = 'node-hyp-1';
    nodes.push({
      id: hNodeId,
      kind: 'hypothesis',
      label: `${hyp.code}: ${hyp.title.slice(0, 20)}...`,
      title: `${hyp.code}: ${hyp.title}`,
      meta: `Unverified Proposal · ${hyp.category}`,
      desc: hyp.rationale,
      x: 400,
      y: 468,
      hypothesisId: hyp.id,
      inboundCitations: hyp.supportingPaperIds.length,
      crossClusterLinks: 2,
    });

    const gapNode = nodes.find((n) => n.kind === 'gap');
    if (gapNode) {
      addEdge(hNodeId, gapNode.id, 'related_to', false, true);
    }
    hyp.supportingPaperIds.slice(0, 2).forEach((pid) => {
      const target = paperNodeMap.get(pid);
      if (target) addEdge(target, hNodeId, 'supports', false, false);
    });
  }

  // 6. Contradiction edge between papers if present
  if (comparative?.contradictions?.[0] && comparative.contradictions[0].paperIds.length >= 2) {
    const p1 = paperNodeMap.get(comparative.contradictions[0].paperIds[0]);
    const p2 = paperNodeMap.get(comparative.contradictions[0].paperIds[1]);
    if (p1 && p2 && p1 !== p2) {
      addEdge(p1, p2, 'potential_contradiction', false, true);
    }
  }

  return { nodes, edges };
}
