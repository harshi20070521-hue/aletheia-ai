import type {
  AcademicPaper,
  CitationFormat,
  HypothesisItem,
  ResearchSession,
} from '../types/research';

export function makeBibtexKey(paper: AcademicPaper): string {
  const firstAuthor = (paper.authors[0] || 'author').trim().split(' ').pop() || 'author';
  const cleanAuthor = firstAuthor.toLowerCase().replace(/[^a-z]/g, '') || 'author';
  const word =
    paper.title
      .toLowerCase()
      .replace(/[^a-z\s]/g, '')
      .split(/\s+/)
      .find((w) => w.length > 3) || 'study';
  return `${cleanAuthor}${paper.year}${word}`;
}

export function formatCitation(paper: AcademicPaper, format: CitationFormat, index = 1): string {
  const venue = paper.venue || paper.source;
  const idRef = paper.doi
    ? `DOI: ${paper.doi}`
    : paper.arxivId
      ? `arXiv:${paper.arxivId}`
      : paper.sourceUrl;

  if (format === 'bibtex') {
    const key = makeBibtexKey(paper);
    return [
      `@article{${key},`,
      `  title={${paper.title}},`,
      `  author={${paper.authorsDisplay}},`,
      `  journal={${venue}},`,
      `  year={${paper.year}},`,
      paper.doi ? `  doi={${paper.doi}},` : `  note={${idRef}},`,
      `  url={${paper.sourceUrl}}`,
      `}`,
    ].join('\n');
  }

  if (format === 'apa') {
    return `${paper.authorsDisplay} (${paper.year}). ${paper.title}. ${venue}. ${idRef}. ${paper.sourceUrl}`;
  }

  return `[${index}] ${paper.authorsDisplay}, "${paper.title}," ${venue}, ${paper.year}. [${idRef}]. Available: ${paper.sourceUrl}`;
}

export function generateBibtexBundle(papers: AcademicPaper[]): string {
  return papers.map((p) => formatCitation(p, 'bibtex')).join('\n\n');
}

export function generateMarkdownReport(session: ResearchSession, citationFormat: CitationFormat): string {
  const report = session.report;
  const title = report?.title || `Research Synthesis: ${session.question}`;
  const findings = (report?.literatureFindings || [])
    .map((f) => `### ${f.title}\n${f.summary}`)
    .join('\n\n');

  const gaps = session.gaps
    .map(
      (g, i) =>
        `${i + 1}. **${g.title}** (${g.category} · Evidence: ${g.evidenceStrength})\n   - Description: ${g.description}\n   - Missing Evidence: ${g.missingEvidence}\n   - Suggested Direction: ${g.potentialDirection}\n   - Supporting: ${g.supportingLabel}`,
    )
    .join('\n\n');

  const hypotheses = session.hypotheses
    .map(
      (h) =>
        `### ${h.code}: ${h.title} *(AI-Generated Unverified Proposal)*\n- **Rationale:** ${h.rationale}\n- **Suggested Experiment:** ${h.experiment}\n- **Falsification Criteria:** ${h.falsificationCriteria}\n- **Limitations:** ${h.limitations}`,
    )
    .join('\n\n');

  const refs = session.papers
    .map((p, idx) => `${idx + 1}. ${formatCitation(p, citationFormat, idx + 1)} (${p.verificationStatus})`)
    .join('\n');

  return [
    `# ${title}`,
    '',
    `**Research Question:** ${session.question}`,
    `**Mode:** ${session.isDemo ? 'Demonstration Baseline' : 'Live Autonomous Research'}`,
    `**Sources Searched:** ${(report?.sourcesSearched || []).join(', ')}`,
    `**Queries Used:** ${(report?.queriesUsed || []).join(' | ')}`,
    `**Papers Retrieved / Analyzed:** ${session.papersRetrievedCount} / ${session.papers.length}`,
    `**Completed:** ${session.completedAt || 'In progress'}`,
    '',
    '## 1. Executive Summary',
    report?.executiveSummary || session.tabs.summary,
    '',
    '## 2. Search Methodology',
    report?.searchMethodology || 'Autonomous multi-source retrieval and evidence extraction.',
    '',
    '## 3. Literature Review & Findings',
    findings || 'No literature findings synthesized.',
    '',
    '## 4. Comparative Analysis & Uncertainties',
    report?.comparativeSummary || '',
    '',
    '## 5. Potential Research Gaps',
    gaps || 'No research gaps isolated.',
    '',
    '## 6. Proposed Hypotheses (Unverified)',
    hypotheses || 'No hypotheses generated.',
    '',
    '## 7. Limitations',
    report?.limitations || '',
    '',
    '## 8. Verified References',
    refs || 'No verified references.',
  ].join('\n');
}

export function generateHypothesisMarkdown(h: HypothesisItem): string {
  return [
    `# ${h.code}: ${h.title}`,
    `> **Status:** AI-Generated Unverified Scientific Proposal (${h.category})`,
    '',
    `## Scientific Rationale\n${h.rationale}`,
    '',
    `## Supporting Literature\n${h.supportingResearch}`,
    '',
    `## Contradictory Evidence\n${h.contradictoryEvidence || 'None explicitly isolated in analyzed corpus.'}`,
    '',
    `## Suggested Experiment\n${h.experiment}`,
    `- **Independent Variables:** ${h.independentVariables}`,
    `- **Dependent Variables:** ${h.dependentVariables}`,
    `- **Expected Observations:** ${h.expectedObservations}`,
    `- **Evaluation Metrics:** ${h.evaluationMetrics}`,
    `- **Falsification Criteria:** ${h.falsificationCriteria}`,
    '',
    `## Limitations\n${h.limitations}`,
  ].join('\n');
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8',
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
