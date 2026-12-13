import type {
  AcademicPaper,
  CitationAuditEntry,
  ComparativeAnalysis,
  EvidenceClaim,
  HypothesisItem,
  ResearchGap,
  ResearchReport,
} from '../src/types/research.ts';
import type { ServerConfig } from './config.ts';
import { sanitizeSafeUrl, verifyDoiWithCrossref } from './academicTools.ts';

const DOI_REGEX = /^10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+$/;
const ARXIV_REGEX = /^(\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+(?:\.[A-Z]{2})?\/\d{7}(?:v\d+)?)$/i;

export interface VerificationResult {
  papers: AcademicPaper[];
  citationAudit: CitationAuditEntry[];
  evidenceClaims: EvidenceClaim[];
  gaps: ResearchGap[];
  hypotheses: HypothesisItem[];
  comparative: ComparativeAnalysis;
  report: ResearchReport;
  warnings: string[];
}

export async function verifyCitationsAndIntegrity(params: {
  papers: AcademicPaper[];
  evidenceClaims: EvidenceClaim[];
  gaps: ResearchGap[];
  hypotheses: HypothesisItem[];
  comparative: ComparativeAnalysis;
  report: ResearchReport;
  config: ServerConfig;
  signal?: AbortSignal;
  enableNetworkCrossrefCheck?: boolean;
}): Promise<VerificationResult> {
  const {
    papers,
    evidenceClaims,
    gaps,
    hypotheses,
    comparative,
    report,
    config,
    signal,
    enableNetworkCrossrefCheck = true,
  } = params;

  const warnings: string[] = [];
  const validPaperIds = new Set(papers.map((p) => p.id));
  const claimedPaperIds = new Set<string>();

  for (const c of evidenceClaims) {
    if (validPaperIds.has(c.paperId)) claimedPaperIds.add(c.paperId);
  }
  for (const g of gaps) {
    for (const pid of g.supportingPaperIds) {
      if (validPaperIds.has(pid)) claimedPaperIds.add(pid);
    }
  }
  for (const h of hypotheses) {
    for (const pid of h.supportingPaperIds) {
      if (validPaperIds.has(pid)) claimedPaperIds.add(pid);
    }
  }

  // Optional bounded DOI verification against Crossref for up to 3 unverified DOI papers
  let crossrefChecksUsed = 0;
  const verifiedPapers: AcademicPaper[] = [];
  const citationAudit: CitationAuditEntry[] = [];

  for (const paper of papers) {
    const matchedFields: string[] = [];
    const paperWarnings: string[] = [];

    if (paper.title && paper.title.length > 3) matchedFields.push('title');
    if (paper.authors.length > 0 && paper.authors[0] !== 'Unknown Author') matchedFields.push('authors');
    if (paper.year && paper.year !== 'n.d.') matchedFields.push('year');
    if (paper.abstract) matchedFields.push('abstract');

    const safeSourceUrl = sanitizeSafeUrl(paper.sourceUrl);
    const hasValidDoi = Boolean(paper.doi && DOI_REGEX.test(paper.doi));
    const hasValidArxiv = Boolean(paper.arxivId && ARXIV_REGEX.test(paper.arxivId));

    if (paper.doi && !hasValidDoi) {
      paperWarnings.push(`Malformed DOI stripped/flagged: ${paper.doi}`);
    }
    if (paper.arxivId && !hasValidArxiv) {
      paperWarnings.push(`Non-standard arXiv identifier: ${paper.arxivId}`);
    }
    if (!safeSourceUrl) {
      paperWarnings.push('Missing verifiable source URL.');
    }

    let verifiedByCrossref = Boolean(paper.verifiedByCrossref);
    let updatedCitationCount = paper.citationCount;

    if (
      enableNetworkCrossrefCheck &&
      hasValidDoi &&
      paper.doi &&
      !verifiedByCrossref &&
      crossrefChecksUsed < 3 &&
      !signal?.aborted
    ) {
      crossrefChecksUsed += 1;
      const check = await verifyDoiWithCrossref(paper.doi, config, signal);
      if (check.verified) {
        verifiedByCrossref = true;
        matchedFields.push('crossref_doi');
        if (updatedCitationCount === null && typeof check.citationCount === 'number') {
          updatedCitationCount = check.citationCount;
        }
      } else {
        paperWarnings.push('DOI could not be cross-confirmed via Crossref within timeout.');
      }
    }

    if (verifiedByCrossref && !matchedFields.includes('crossref_doi')) {
      matchedFields.push('crossref_doi');
    }
    if (hasValidArxiv) matchedFields.push('arxiv_id');

    let verificationStatus = paper.verificationStatus;
    if (!paper.abstract && !paper.evidenceExcerpt) {
      verificationStatus = 'Insufficient evidence';
      paperWarnings.push('Metadata-only record: abstract unavailable for claim extraction.');
    } else if (!safeSourceUrl && !hasValidDoi && !hasValidArxiv) {
      verificationStatus = 'Verification unavailable';
    } else if (claimedPaperIds.has(paper.id) && (hasValidDoi || hasValidArxiv || verifiedByCrossref)) {
      verificationStatus = 'Evidence linked';
    } else if (hasValidDoi || hasValidArxiv || verifiedByCrossref) {
      verificationStatus = 'Metadata verified';
    } else {
      verificationStatus = 'Source retrieved';
    }

    const updatedPaper: AcademicPaper = {
      ...paper,
      sourceUrl: safeSourceUrl || paper.sourceUrl,
      openAccessUrl: sanitizeSafeUrl(paper.openAccessUrl) || null,
      citationCount: updatedCitationCount,
      verifiedByCrossref,
      verificationStatus,
    };
    verifiedPapers.push(updatedPaper);

    citationAudit.push({
      paperId: paper.id,
      identifier: paper.arxivId
        ? `arXiv:${paper.arxivId}`
        : paper.doi
          ? `DOI:${paper.doi}`
          : paper.venue || paper.id,
      status: verificationStatus,
      sourceUrl: updatedPaper.sourceUrl,
      matchedFields,
      warnings: paperWarnings,
    });
  }

  // Filter claims, gaps, hypotheses, comparative findings to strictly valid paper IDs
  const cleanClaims = evidenceClaims.filter((c) => {
    const ok = validPaperIds.has(c.paperId);
    if (!ok) warnings.push(`Dropped evidence claim referencing unknown paper ID "${c.paperId}".`);
    return ok;
  });

  const paperMap = new Map(verifiedPapers.map((p) => [p.id, p]));

  const cleanGaps = gaps.map((g) => {
    const validIds = g.supportingPaperIds.filter((id) => validPaperIds.has(id));
    if (validIds.length !== g.supportingPaperIds.length) {
      warnings.push(`Pruned invalid paper citation from gap "${g.title}".`);
    }
    const label =
      validIds.length > 0
        ? validIds.map((id) => paperMap.get(id)?.shortLabel).filter(Boolean).join(', ')
        : 'Insufficient direct paper link';
    return {
      ...g,
      supportingPaperIds: validIds,
      supportingLabel: label,
    };
  });

  const cleanHypotheses = hypotheses.map((h) => {
    const validIds = h.supportingPaperIds.filter((id) => validPaperIds.has(id));
    return {
      ...h,
      supportingPaperIds: validIds,
      isUnverifiedProposal: true as const,
    };
  });

  const cleanComparative: ComparativeAnalysis = {
    ...comparative,
    sharedFindings: comparative.sharedFindings.map((item) => ({
      ...item,
      paperIds: item.paperIds.filter((id) => validPaperIds.has(id)),
    })),
    methodologicalDifferences: comparative.methodologicalDifferences.map((item) => ({
      ...item,
      paperIds: item.paperIds.filter((id) => validPaperIds.has(id)),
    })),
    contradictions: comparative.contradictions.map((c) => ({
      ...c,
      paperIds: c.paperIds.filter((id) => validPaperIds.has(id)),
    })),
  };

  const cleanReport: ResearchReport = {
    ...report,
    papersRetrievedCount: verifiedPapers.length,
    papersAnalyzedCount: verifiedPapers.filter((p) => Boolean(p.abstract)).length || verifiedPapers.length,
    literatureFindings: report.literatureFindings.map((f) => ({
      ...f,
      paperIds: f.paperIds.filter((id) => validPaperIds.has(id)),
    })),
  };

  return {
    papers: verifiedPapers,
    citationAudit,
    evidenceClaims: cleanClaims,
    gaps: cleanGaps,
    hypotheses: cleanHypotheses,
    comparative: cleanComparative,
    report: cleanReport,
    warnings,
  };
}
