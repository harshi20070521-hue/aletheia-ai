export type NavRoute =
  | 'dashboard'
  | 'knowledge-graph'
  | 'compare'
  | 'gaps'
  | 'hypotheses'
  | 'library'
  | 'report'
  | 'settings'
  | 'profile'
  | 'history';

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  displayName: string;
  specialization: string;
  hasCustomAvatar: boolean;
  avatarUrl: string | null;
  createdAt: string;
}

export type ReportTab = 'summary' | 'findings' | 'gaps' | 'hypotheses' | 'citations';

export type CitationFormat = 'bibtex' | 'apa' | 'ieee';

export type AcademicSourceId = 'arxiv' | 'openalex' | 'semanticScholar' | 'crossref';

export type ResearchStage =
  | 'idle'
  | 'planning'
  | 'searching'
  | 'retrieving_papers'
  | 'analyzing_evidence'
  | 'comparing_findings'
  | 'identifying_gaps'
  | 'generating_hypotheses'
  | 'verifying_citations'
  | 'generating_report'
  | 'completed'
  | 'partially_completed'
  | 'failed'
  | 'cancelled';

export type EvidenceBasis = 'full_text' | 'abstract' | 'metadata_only';

export type VerificationStatus =
  | 'Source retrieved'
  | 'Metadata verified'
  | 'Evidence linked'
  | 'Insufficient evidence'
  | 'Verification unavailable';

export interface SourceRetrievalStatus {
  source: AcademicSourceId;
  label: string;
  status: 'success' | 'rate_limited' | 'unavailable' | 'disabled' | 'error';
  papersFound: number;
  message?: string;
}

export interface AcademicPaper {
  id: string;
  shortLabel: string;
  title: string;
  authors: string[];
  authorsDisplay: string;
  publicationDate: string | null;
  year: string;
  abstract: string | null;
  doi: string | null;
  arxivId: string | null;
  venue: string | null;
  sourceUrl: string;
  openAccessUrl: string | null;
  citationCount: number | null;
  source: AcademicSourceId | 'demo';
  retrievedAt: string;
  evidenceAvailability: EvidenceBasis;
  fullTextAvailability: boolean;
  relevanceScore?: number;
  verificationStatus: VerificationStatus;
  verifiedByCrossref?: boolean;
  // Extracted evidence fields (null when not supported by retrieved text)
  researchObjective: string | null;
  methodology: string | null;
  datasets: string | null;
  mainFindings: string | null;
  reportedResults: string | null;
  limitations: string | null;
  concepts: string[];
  evidenceExcerpt: string | null;
}

export interface EvidenceClaim {
  id: string;
  paperId: string;
  claimText: string;
  evidenceBasis: EvidenceBasis;
  sourceExcerpt: string | null;
  aiInterpretation: string;
}

export interface ResearchPlan {
  objective: string;
  scope: string;
  keyConcepts: string[];
  subquestions: string[];
  searchQueries: string[];
  expectedEvidence: string;
  suitableSources: string[];
  limitations: string;
}

export interface ComparativeAnalysis {
  sharedFindings: Array<{ summary: string; paperIds: string[] }>;
  methodologicalDifferences: Array<{ summary: string; paperIds: string[] }>;
  areasOfAgreement: string[];
  areasOfUncertainty: string[];
  contradictions: Array<{
    title: string;
    description: string;
    paperIds: string[];
    distinctionNote: string;
  }>;
  commonLimitations: string[];
  evidenceCoverageNote: string;
}

export interface ResearchGap {
  id: string;
  category: string;
  title: string;
  description: string;
  whyItMatters: string;
  existingApproaches: string;
  missingEvidence: string;
  potentialDirection: string;
  evidenceStrength: 'High' | 'Moderate' | 'Emerging' | string;
  supportingPaperIds: string[];
  supportingLabel: string;
  assessmentLimitations: string;
}

export interface HypothesisItem {
  id: string;
  code: string;
  relatedGapId: string | null;
  relatedGapTitle: string | null;
  category: string;
  title: string;
  rationale: string;
  supportingPaperIds: string[];
  supportingResearch: string;
  contradictoryEvidence: string | null;
  experiment: string;
  independentVariables: string;
  dependentVariables: string;
  expectedObservations: string;
  evaluationMetrics: string;
  falsificationCriteria: string;
  limitations: string;
  isUnverifiedProposal: true;
}

export type GraphNodeKind =
  | 'paper'
  | 'author'
  | 'concept'
  | 'theme'
  | 'finding'
  | 'gap'
  | 'hypothesis';

export type GraphEdgeKind =
  | 'authored_by'
  | 'discusses'
  | 'supports'
  | 'related_to'
  | 'derived_from'
  | 'potential_contradiction'
  | 'cites';

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  label: string;
  title: string;
  meta: string;
  desc: string;
  x: number;
  y: number;
  paperId?: string;
  gapId?: string;
  hypothesisId?: string;
  sourceUrl?: string;
  inboundCitations: number;
  crossClusterLinks: number;
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  relation: GraphEdgeKind;
  verified: boolean; // true = structural/metadata link; false = AI-inferred conceptual link
  highlighted: boolean;
}

export interface ActivityEntry {
  id: string;
  stage: ResearchStage;
  message: string;
  timestamp: string;
  detail?: string;
}

export interface CitationAuditEntry {
  paperId: string;
  identifier: string;
  status: VerificationStatus;
  sourceUrl: string;
  matchedFields: string[];
  warnings: string[];
}

export interface ResearchReport {
  title: string;
  subtitle: string;
  question: string;
  executiveSummary: string;
  objectives: string;
  searchMethodology: string;
  sourcesSearched: string[];
  queriesUsed: string[];
  papersRetrievedCount: number;
  papersAnalyzedCount: number;
  literatureFindings: Array<{
    id: string;
    title: string;
    summary: string;
    paperIds: string[];
  }>;
  comparativeSummary: string;
  scientificUncertainties: string[];
  limitations: string;
  completedAt: string | null;
}

export interface ResearchSession {
  id: string;
  isDemo: boolean;
  question: string;
  stage: ResearchStage;
  completedStages: ResearchStage[];
  statusMessage: string;
  plan: ResearchPlan | null;
  sourceStatuses: SourceRetrievalStatus[];
  papersRetrievedCount: number;
  papers: AcademicPaper[];
  evidenceClaims: EvidenceClaim[];
  keyThemes: string[];
  insights: Array<{
    id: string;
    text: string;
    paperIds: string[];
    evidenceSummary: string;
  }>;
  comparative: ComparativeAnalysis | null;
  gaps: ResearchGap[];
  hypotheses: HypothesisItem[];
  graphNodes: GraphNode[];
  graphEdges: GraphEdge[];
  citationAudit: CitationAuditEntry[];
  report: ResearchReport | null;
  tabs: {
    summary: string;
    findings: string;
    gaps: string;
    hypotheses: string;
  };
  activity: ActivityEntry[];
  error: {
    message: string;
    code: string;
    stage: ResearchStage;
  } | null;
  createdAt: string;
  completedAt: string | null;
}

export type LibraryItemKind = 'paper' | 'finding' | 'gap' | 'hypothesis' | 'report';

export interface LibraryItem {
  id: string;
  kind: LibraryItemKind;
  title: string;
  subtitle: string;
  meta: string;
  collectionId: string;
  sessionId: string;
  savedAt: string;
  paper?: AcademicPaper;
  gap?: ResearchGap;
  hypothesis?: HypothesisItem;
  report?: ResearchReport;
  findingText?: string;
  paperIds?: string[];
}

export interface LibraryCollection {
  id: string;
  name: string;
  createdAt: string;
}

export interface UserSettings {
  displayName: string;
  specialization: string;
  sources: {
    arxiv: boolean;
    openalex: boolean;
    semanticScholar: boolean;
    crossref: boolean;
  };
  maxPapers: number;
  researchDepth: 'standard' | 'deep';
  citationFormat: CitationFormat;
  requireContradictionCheck: boolean;
  notifyNewCitations: boolean;
  reduceMotion: boolean;
  highLegibilitySerif: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  time: string;
  unread: boolean;
}

export interface EvidenceInspectionTarget {
  title: string;
  kind: 'insight' | 'finding' | 'gap' | 'hypothesis' | 'comparison' | 'paper';
  explanation: string;
  paperIds: string[];
  relatedGapTitle?: string | null;
  relatedHypothesisTitle?: string | null;
  suggestedExperiment?: string | null;
}
