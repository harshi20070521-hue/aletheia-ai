import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AcademicPaper,
  CitationAuditEntry,
  ComparativeAnalysis,
  GraphEdge,
  GraphNode,
  HypothesisItem,
  LibraryCollection,
  LibraryItem,
  ResearchGap,
  ResearchReport,
  ResearchSession,
  UserSettings,
} from '../src/types/research.ts';
import { isMissingSchemaError, SupabaseSchemaError } from './supabaseClient.ts';

export const DEFAULT_COLLECTION_TEMPLATES: Array<{ id: string; name: string }> = [
  { id: 'col-world-models', name: 'World Models & JEPA' },
  { id: 'col-benchmarks', name: 'Reasoning Benchmarks' },
  { id: 'col-oversight', name: 'Scalable Oversight' },
];

export interface SessionSummaryRecord {
  id: string;
  question: string;
  stage: ResearchSession['stage'];
  papersCount: number;
  gapsCount: number;
  hypothesesCount: number;
  hasReport: boolean;
  createdAt: string;
  completedAt: string | null;
}

export function buildDefaultUserSettings(displayName = 'Researcher', specialization = ''): UserSettings {
  return {
    displayName,
    specialization,
    sources: {
      arxiv: true,
      openalex: true,
      semanticScholar: true,
      crossref: true,
    },
    maxPapers: 8,
    researchDepth: 'standard',
    citationFormat: 'bibtex',
    requireContradictionCheck: true,
    notifyNewCitations: true,
    reduceMotion: false,
    highLegibilitySerif: true,
  };
}

function throwIfSupabaseError(error: unknown): void {
  if (!error) return;
  if (isMissingSchemaError(error)) {
    throw new SupabaseSchemaError();
  }
  throw error;
}

type SessionListener = (session: ResearchSession) => void;

export class SessionStore {
  private listeners = new Map<string, Set<SessionListener>>();
  private abortControllers = new Map<string, AbortController>();
  private globalUsageTimestamps = new Map<string, number[]>();

  async flush(): Promise<void> {
    // Cloud PostgreSQL writes are committed per operation.
  }

  close(): void {
    for (const controller of this.abortControllers.values()) {
      controller.abort();
    }
    this.abortControllers.clear();
    this.listeners.clear();
  }

  async checkDatabaseConnectivity(client: SupabaseClient): Promise<{
    connected: boolean;
    schemaReady: boolean;
    message?: string;
  }> {
    const { error } = await client.from('profiles').select('id').limit(1);
    if (!error) {
      return { connected: true, schemaReady: true };
    }
    if (isMissingSchemaError(error)) {
      return {
        connected: true,
        schemaReady: false,
        message: 'Supabase connected, but Aletheia tables have not been created yet. Run the SQL migration.',
      };
    }
    return {
      connected: false,
      schemaReady: false,
      message: error.message || 'Unable to verify Supabase database connectivity.',
    };
  }

  async ensureUserDefaults(
    client: SupabaseClient,
    userId: string,
    fullName: string,
    email: string,
  ): Promise<void> {
    const safeName = (fullName || '').trim().slice(0, 120) || 'Researcher';

    const { error: profileErr } = await client
      .from('profiles')
      .upsert(
        {
          id: userId,
          full_name: safeName,
          email,
          display_name: safeName,
          specialization: '',
        },
        { onConflict: 'id', ignoreDuplicates: true },
      );
    throwIfSupabaseError(profileErr);

    const { error: prefErr } = await client
      .from('user_preferences')
      .upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true });
    throwIfSupabaseError(prefErr);

    const { data: existingCols, error: colsErr } = await client
      .from('library_collections')
      .select('id')
      .eq('user_id', userId)
      .limit(1);
    throwIfSupabaseError(colsErr);

    if (!existingCols || existingCols.length === 0) {
      const { error: insertColsErr } = await client
        .from('library_collections')
        .upsert(
          DEFAULT_COLLECTION_TEMPLATES.map((tpl) => ({
            id: tpl.id,
            user_id: userId,
            name: tpl.name,
          })),
          { onConflict: 'user_id,id', ignoreDuplicates: true },
        );
      throwIfSupabaseError(insertColsErr);
    }
  }

  // --- Research Sessions (strictly RLS + user_id scoped) ---

  async getUserSession(
    client: SupabaseClient,
    userId: string,
    sessionId: string,
  ): Promise<ResearchSession | undefined> {
    const { data: row, error: sessErr } = await client
      .from('research_sessions')
      .select('*')
      .eq('id', sessionId)
      .eq('user_id', userId)
      .maybeSingle();
    throwIfSupabaseError(sessErr);
    if (!row) return undefined;

    const [papersRes, reportRes, graphRes, compRes, gapsRes, hypsRes] = await Promise.all([
      client
        .from('academic_papers')
        .select('*')
        .eq('session_id', sessionId)
        .eq('user_id', userId)
        .order('position', { ascending: true }),
      client
        .from('research_reports')
        .select('*')
        .eq('session_id', sessionId)
        .eq('user_id', userId)
        .maybeSingle(),
      client
        .from('knowledge_graphs')
        .select('*')
        .eq('session_id', sessionId)
        .eq('user_id', userId)
        .maybeSingle(),
      client
        .from('study_comparisons')
        .select('*')
        .eq('session_id', sessionId)
        .eq('user_id', userId)
        .maybeSingle(),
      client
        .from('research_gaps')
        .select('*')
        .eq('session_id', sessionId)
        .eq('user_id', userId)
        .order('position', { ascending: true }),
      client
        .from('research_hypotheses')
        .select('*')
        .eq('session_id', sessionId)
        .eq('user_id', userId)
        .order('position', { ascending: true }),
    ]);

    throwIfSupabaseError(papersRes.error);
    throwIfSupabaseError(reportRes.error);
    throwIfSupabaseError(graphRes.error);
    throwIfSupabaseError(compRes.error);
    throwIfSupabaseError(gapsRes.error);
    throwIfSupabaseError(hypsRes.error);

    const citationAudit: CitationAuditEntry[] = [];
    const papers: AcademicPaper[] = (papersRes.data || []).map((p) => {
      const ext = (p.extracted_data || {}) as Record<string, unknown>;
      if (p.citation_audit && typeof p.citation_audit === 'object') {
        citationAudit.push(p.citation_audit as CitationAuditEntry);
      }
      return {
        id: String(p.paper_key),
        shortLabel: String(p.short_label || ''),
        title: String(p.title || ''),
        authors: Array.isArray(p.authors) ? (p.authors as string[]) : [],
        authorsDisplay: String(p.authors_display || ''),
        publicationDate: p.publication_date ? String(p.publication_date) : null,
        year: String(p.year || ''),
        abstract: p.abstract ? String(p.abstract) : null,
        doi: p.doi ? String(p.doi) : null,
        arxivId: p.arxiv_id ? String(p.arxiv_id) : null,
        venue: p.venue ? String(p.venue) : null,
        sourceUrl: String(p.source_url || ''),
        openAccessUrl: p.open_access_url ? String(p.open_access_url) : null,
        citationCount: typeof p.citation_count === 'number' ? p.citation_count : null,
        source: p.source as AcademicPaper['source'],
        retrievedAt: String(p.retrieved_at || row.created_at),
        evidenceAvailability: (p.evidence_availability || 'metadata_only') as AcademicPaper['evidenceAvailability'],
        fullTextAvailability: Boolean(p.full_text_availability),
        relevanceScore: typeof p.relevance_score === 'number' ? p.relevance_score : undefined,
        verificationStatus: (p.verification_status || 'Source retrieved') as AcademicPaper['verificationStatus'],
        verifiedByCrossref: typeof p.verified_by_crossref === 'boolean' ? p.verified_by_crossref : undefined,
        researchObjective: typeof ext.researchObjective === 'string' ? ext.researchObjective : null,
        methodology: typeof ext.methodology === 'string' ? ext.methodology : null,
        datasets: typeof ext.datasets === 'string' ? ext.datasets : null,
        mainFindings: typeof ext.mainFindings === 'string' ? ext.mainFindings : null,
        reportedResults: typeof ext.reportedResults === 'string' ? ext.reportedResults : null,
        limitations: typeof ext.limitations === 'string' ? ext.limitations : null,
        concepts: Array.isArray(ext.concepts) ? (ext.concepts as string[]) : [],
        evidenceExcerpt: typeof ext.evidenceExcerpt === 'string' ? ext.evidenceExcerpt : null,
      };
    });

    const report: ResearchReport | null = reportRes.data
      ? {
          title: String(reportRes.data.title),
          subtitle: String(reportRes.data.subtitle || ''),
          question: String(reportRes.data.question || row.question),
          executiveSummary: String(reportRes.data.executive_summary || ''),
          objectives: String(reportRes.data.objectives || ''),
          searchMethodology: String(reportRes.data.search_methodology || ''),
          sourcesSearched: Array.isArray(reportRes.data.sources_searched)
            ? (reportRes.data.sources_searched as string[])
            : [],
          queriesUsed: Array.isArray(reportRes.data.queries_used)
            ? (reportRes.data.queries_used as string[])
            : [],
          papersRetrievedCount: Number(reportRes.data.papers_retrieved_count || 0),
          papersAnalyzedCount: Number(reportRes.data.papers_analyzed_count || 0),
          literatureFindings: Array.isArray(reportRes.data.literature_findings)
            ? (reportRes.data.literature_findings as ResearchReport['literatureFindings'])
            : [],
          comparativeSummary: String(reportRes.data.comparative_summary || ''),
          scientificUncertainties: Array.isArray(reportRes.data.scientific_uncertainties)
            ? (reportRes.data.scientific_uncertainties as string[])
            : [],
          limitations: String(reportRes.data.limitations || ''),
          completedAt: reportRes.data.completed_at ? String(reportRes.data.completed_at) : null,
        }
      : null;

    const comparative: ComparativeAnalysis | null = compRes.data
      ? {
          sharedFindings: Array.isArray(compRes.data.shared_findings)
            ? (compRes.data.shared_findings as ComparativeAnalysis['sharedFindings'])
            : [],
          methodologicalDifferences: Array.isArray(compRes.data.methodological_differences)
            ? (compRes.data.methodological_differences as ComparativeAnalysis['methodologicalDifferences'])
            : [],
          areasOfAgreement: Array.isArray(compRes.data.areas_of_agreement)
            ? (compRes.data.areas_of_agreement as string[])
            : [],
          areasOfUncertainty: Array.isArray(compRes.data.areas_of_uncertainty)
            ? (compRes.data.areas_of_uncertainty as string[])
            : [],
          contradictions: Array.isArray(compRes.data.contradictions)
            ? (compRes.data.contradictions as ComparativeAnalysis['contradictions'])
            : [],
          commonLimitations: Array.isArray(compRes.data.common_limitations)
            ? (compRes.data.common_limitations as string[])
            : [],
          evidenceCoverageNote: String(compRes.data.evidence_coverage_note || ''),
        }
      : null;

    const gaps: ResearchGap[] = (gapsRes.data || []).map((g) => ({
      id: String(g.gap_key),
      category: String(g.category || 'Research Frontier'),
      title: String(g.title || ''),
      description: String(g.description || ''),
      whyItMatters: String(g.why_it_matters || ''),
      existingApproaches: String(g.existing_approaches || ''),
      missingEvidence: String(g.missing_evidence || ''),
      potentialDirection: String(g.potential_direction || ''),
      evidenceStrength: String(g.evidence_strength || 'Moderate'),
      supportingPaperIds: Array.isArray(g.supporting_paper_ids) ? (g.supporting_paper_ids as string[]) : [],
      supportingLabel: String(g.supporting_label || ''),
      assessmentLimitations: String(g.assessment_limitations || ''),
    }));

    const hypotheses: HypothesisItem[] = (hypsRes.data || []).map((h) => ({
      id: String(h.hypothesis_key),
      code: String(h.code || 'H-01'),
      relatedGapId: h.related_gap_id ? String(h.related_gap_id) : null,
      relatedGapTitle: h.related_gap_title ? String(h.related_gap_title) : null,
      category: String(h.category || 'Theoretical Proposal'),
      title: String(h.title || ''),
      rationale: String(h.rationale || ''),
      supportingPaperIds: Array.isArray(h.supporting_paper_ids) ? (h.supporting_paper_ids as string[]) : [],
      supportingResearch: String(h.supporting_research || ''),
      contradictoryEvidence: h.contradictory_evidence ? String(h.contradictory_evidence) : null,
      experiment: String(h.experiment || ''),
      independentVariables: String(h.independent_variables || ''),
      dependentVariables: String(h.dependent_variables || ''),
      expectedObservations: String(h.expected_observations || ''),
      evaluationMetrics: String(h.evaluation_metrics || ''),
      falsificationCriteria: String(h.falsification_criteria || ''),
      limitations: String(h.limitations || ''),
      isUnverifiedProposal: true,
    }));

    const graphNodes: GraphNode[] = Array.isArray(graphRes.data?.nodes)
      ? (graphRes.data.nodes as GraphNode[])
      : [];
    const graphEdges: GraphEdge[] = Array.isArray(graphRes.data?.edges)
      ? (graphRes.data.edges as GraphEdge[])
      : [];

    const tabsRaw = (row.tabs || {}) as Partial<ResearchSession['tabs']>;

    return {
      id: String(row.id),
      isDemo: false,
      question: String(row.question),
      stage: row.stage as ResearchSession['stage'],
      completedStages: Array.isArray(row.completed_stages)
        ? (row.completed_stages as ResearchSession['completedStages'])
        : [],
      statusMessage: String(row.status_message || ''),
      plan: (row.plan as ResearchSession['plan']) || null,
      sourceStatuses: Array.isArray(row.source_statuses)
        ? (row.source_statuses as ResearchSession['sourceStatuses'])
        : [],
      papersRetrievedCount: Number(row.papers_retrieved_count || 0),
      papers,
      evidenceClaims: Array.isArray(row.evidence_claims)
        ? (row.evidence_claims as ResearchSession['evidenceClaims'])
        : [],
      keyThemes: Array.isArray(row.key_themes) ? (row.key_themes as string[]) : [],
      insights: Array.isArray(row.insights) ? (row.insights as ResearchSession['insights']) : [],
      comparative,
      gaps,
      hypotheses,
      graphNodes,
      graphEdges,
      citationAudit,
      report,
      tabs: {
        summary: String(tabsRaw.summary || ''),
        findings: String(tabsRaw.findings || ''),
        gaps: String(tabsRaw.gaps || ''),
        hypotheses: String(tabsRaw.hypotheses || ''),
      },
      activity: Array.isArray(row.activity) ? (row.activity as ResearchSession['activity']) : [],
      error: (row.error as ResearchSession['error']) || null,
      createdAt: String(row.created_at),
      completedAt: row.completed_at ? String(row.completed_at) : null,
    };
  }

  async listUserSessions(
    client: SupabaseClient,
    userId: string,
  ): Promise<SessionSummaryRecord[]> {
    const { data: sessions, error } = await client
      .from('research_sessions')
      .select('id, question, stage, papers_retrieved_count, created_at, completed_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);
    throwIfSupabaseError(error);

    if (!sessions || sessions.length === 0) return [];
    const sessionIds = sessions.map((s) => String(s.id));

    const [papersRes, gapsRes, hypsRes, reportsRes] = await Promise.all([
      client.from('academic_papers').select('session_id').eq('user_id', userId).in('session_id', sessionIds),
      client.from('research_gaps').select('session_id').eq('user_id', userId).in('session_id', sessionIds),
      client.from('research_hypotheses').select('session_id').eq('user_id', userId).in('session_id', sessionIds),
      client.from('research_reports').select('session_id').eq('user_id', userId).in('session_id', sessionIds),
    ]);

    throwIfSupabaseError(papersRes.error);
    throwIfSupabaseError(gapsRes.error);
    throwIfSupabaseError(hypsRes.error);
    throwIfSupabaseError(reportsRes.error);

    const paperCounts = new Map<string, number>();
    for (const r of papersRes.data || []) {
      const k = String(r.session_id);
      paperCounts.set(k, (paperCounts.get(k) || 0) + 1);
    }
    const gapCounts = new Map<string, number>();
    for (const r of gapsRes.data || []) {
      const k = String(r.session_id);
      gapCounts.set(k, (gapCounts.get(k) || 0) + 1);
    }
    const hypCounts = new Map<string, number>();
    for (const r of hypsRes.data || []) {
      const k = String(r.session_id);
      hypCounts.set(k, (hypCounts.get(k) || 0) + 1);
    }
    const reportSet = new Set((reportsRes.data || []).map((r) => String(r.session_id)));

    return sessions.map((s) => {
      const id = String(s.id);
      return {
        id,
        question: String(s.question),
        stage: s.stage as ResearchSession['stage'],
        papersCount: paperCounts.get(id) ?? 0,
        gapsCount: gapCounts.get(id) ?? 0,
        hypothesesCount: hypCounts.get(id) ?? 0,
        hasReport: reportSet.has(id),
        createdAt: String(s.created_at),
        completedAt: s.completed_at ? String(s.completed_at) : null,
      };
    });
  }

  async countUserActiveSessions(client: SupabaseClient, userId: string): Promise<number> {
    const { count, error } = await client
      .from('research_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .not('stage', 'in', '("idle","completed","partially_completed","failed","cancelled")');
    throwIfSupabaseError(error);
    return Number(count || 0);
  }

  async findRecentIdenticalUserSession(
    client: SupabaseClient,
    userId: string,
    question: string,
    maxAgeMs = 15 * 60 * 1000,
  ): Promise<ResearchSession | undefined> {
    const normalized = question.trim().replace(/\s+/g, ' ').toLowerCase();
    const cutoff = new Date(Date.now() - maxAgeMs).toISOString();

    const { data, error } = await client
      .from('research_sessions')
      .select('id, question')
      .eq('user_id', userId)
      .eq('stage', 'completed')
      .gte('completed_at', cutoff)
      .order('completed_at', { ascending: false })
      .limit(20);
    throwIfSupabaseError(error);

    for (const r of data || []) {
      if (String(r.question).trim().replace(/\s+/g, ' ').toLowerCase() === normalized) {
        return this.getUserSession(client, userId, String(r.id));
      }
    }
    return undefined;
  }

  async deleteUserSession(
    client: SupabaseClient,
    userId: string,
    sessionId: string,
  ): Promise<boolean> {
    const { data, error } = await client
      .from('research_sessions')
      .delete()
      .eq('id', sessionId)
      .eq('user_id', userId)
      .select('id');
    throwIfSupabaseError(error);
    return Array.isArray(data) && data.length > 0;
  }

  async upsertSession(
    client: SupabaseClient,
    userId: string,
    session: ResearchSession,
  ): Promise<ResearchSession> {
    const { error: sessErr } = await client.from('research_sessions').upsert(
      {
        id: session.id,
        user_id: userId,
        question: session.question,
        stage: session.stage,
        completed_stages: session.completedStages,
        status_message: session.statusMessage,
        plan: session.plan,
        source_statuses: session.sourceStatuses,
        papers_retrieved_count: session.papersRetrievedCount,
        key_themes: session.keyThemes,
        insights: session.insights,
        evidence_claims: session.evidenceClaims,
        tabs: session.tabs,
        activity: session.activity,
        error: session.error,
        created_at: session.createdAt,
        completed_at: session.completedAt || null,
      },
      { onConflict: 'id' },
    );
    throwIfSupabaseError(sessErr);

    const auditByPaper = new Map<string, CitationAuditEntry>(
      (session.citationAudit || []).map((a) => [a.paperId, a]),
    );

    const childWrites: Array<PromiseLike<{ error: unknown }>> = [];

    if (session.papers.length > 0) {
      childWrites.push(
        client.from('academic_papers').upsert(
          session.papers.map((p, idx) => ({
            session_id: session.id,
            user_id: userId,
            paper_key: p.id,
            position: idx,
            short_label: p.shortLabel,
            title: p.title,
            authors: p.authors,
            authors_display: p.authorsDisplay,
            publication_date: p.publicationDate,
            year: p.year,
            abstract: p.abstract,
            doi: p.doi,
            arxiv_id: p.arxivId,
            venue: p.venue,
            source_url: p.sourceUrl,
            open_access_url: p.openAccessUrl,
            citation_count: p.citationCount,
            source: p.source,
            retrieved_at: p.retrievedAt || session.createdAt,
            evidence_availability: p.evidenceAvailability,
            full_text_availability: p.fullTextAvailability,
            relevance_score: p.relevanceScore ?? null,
            verification_status: p.verificationStatus,
            verified_by_crossref: p.verifiedByCrossref ?? null,
            extracted_data: {
              researchObjective: p.researchObjective,
              methodology: p.methodology,
              datasets: p.datasets,
              mainFindings: p.mainFindings,
              reportedResults: p.reportedResults,
              limitations: p.limitations,
              concepts: p.concepts,
              evidenceExcerpt: p.evidenceExcerpt,
            },
            citation_audit: auditByPaper.get(p.id) || null,
          })),
          { onConflict: 'session_id,paper_key' },
        ),
      );
    }

    if (session.report) {
      childWrites.push(
        client.from('research_reports').upsert(
          {
            session_id: session.id,
            user_id: userId,
            title: session.report.title,
            subtitle: session.report.subtitle,
            question: session.report.question,
            executive_summary: session.report.executiveSummary,
            objectives: session.report.objectives,
            search_methodology: session.report.searchMethodology,
            sources_searched: session.report.sourcesSearched,
            queries_used: session.report.queriesUsed,
            papers_retrieved_count: session.report.papersRetrievedCount,
            papers_analyzed_count: session.report.papersAnalyzedCount,
            literature_findings: session.report.literatureFindings,
            comparative_summary: session.report.comparativeSummary,
            scientific_uncertainties: session.report.scientificUncertainties,
            limitations: session.report.limitations,
            completed_at: session.report.completedAt || null,
          },
          { onConflict: 'session_id' },
        ),
      );
    }

    if (session.graphNodes.length > 0 || session.graphEdges.length > 0) {
      childWrites.push(
        client.from('knowledge_graphs').upsert(
          {
            session_id: session.id,
            user_id: userId,
            nodes: session.graphNodes,
            edges: session.graphEdges,
          },
          { onConflict: 'session_id' },
        ),
      );
    }

    if (session.comparative) {
      childWrites.push(
        client.from('study_comparisons').upsert(
          {
            session_id: session.id,
            user_id: userId,
            selected_paper_ids: session.papers.slice(0, 3).map((p) => p.id),
            shared_findings: session.comparative.sharedFindings,
            methodological_differences: session.comparative.methodologicalDifferences,
            areas_of_agreement: session.comparative.areasOfAgreement,
            areas_of_uncertainty: session.comparative.areasOfUncertainty,
            contradictions: session.comparative.contradictions,
            common_limitations: session.comparative.commonLimitations,
            evidence_coverage_note: session.comparative.evidenceCoverageNote,
          },
          { onConflict: 'session_id' },
        ),
      );
    }

    if (session.gaps.length > 0) {
      childWrites.push(
        client.from('research_gaps').upsert(
          session.gaps.map((g, idx) => ({
            session_id: session.id,
            user_id: userId,
            gap_key: g.id,
            position: idx,
            category: g.category,
            title: g.title,
            description: g.description,
            why_it_matters: g.whyItMatters,
            existing_approaches: g.existingApproaches,
            missing_evidence: g.missingEvidence,
            potential_direction: g.potentialDirection,
            evidence_strength: g.evidenceStrength,
            supporting_paper_ids: g.supportingPaperIds,
            supporting_label: g.supportingLabel,
            assessment_limitations: g.assessmentLimitations,
          })),
          { onConflict: 'session_id,gap_key' },
        ),
      );
    }

    if (session.hypotheses.length > 0) {
      childWrites.push(
        client.from('research_hypotheses').upsert(
          session.hypotheses.map((h, idx) => ({
            session_id: session.id,
            user_id: userId,
            hypothesis_key: h.id,
            position: idx,
            code: h.code,
            related_gap_id: h.relatedGapId,
            related_gap_title: h.relatedGapTitle,
            category: h.category,
            title: h.title,
            rationale: h.rationale,
            supporting_paper_ids: h.supportingPaperIds,
            supporting_research: h.supportingResearch,
            contradictory_evidence: h.contradictoryEvidence,
            experiment: h.experiment,
            independent_variables: h.independentVariables,
            dependent_variables: h.dependentVariables,
            expected_observations: h.expectedObservations,
            evaluation_metrics: h.evaluationMetrics,
            falsification_criteria: h.falsificationCriteria,
            limitations: h.limitations,
            is_unverified_proposal: true,
          })),
          { onConflict: 'session_id,hypothesis_key' },
        ),
      );
    }

    if (childWrites.length > 0) {
      const results = await Promise.all(childWrites);
      for (const res of results) {
        throwIfSupabaseError(res.error);
      }
    }

    this.notifySubscribers(session);
    return session;
  }

  async saveComparisonSelection(
    client: SupabaseClient,
    userId: string,
    sessionId: string,
    selectedPaperIds: string[],
  ): Promise<void> {
    const cleanIds = selectedPaperIds.slice(0, 4);
    const { error } = await client
      .from('study_comparisons')
      .upsert(
        {
          session_id: sessionId,
          user_id: userId,
          selected_paper_ids: cleanIds,
        },
        { onConflict: 'session_id' },
      );
    throwIfSupabaseError(error);
  }

  // --- SSE & Abort Coordination (process-local live run state) ---

  subscribe(sessionId: string, listener: SessionListener): () => void {
    let set = this.listeners.get(sessionId);
    if (!set) {
      set = new Set();
      this.listeners.set(sessionId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.listeners.delete(sessionId);
      }
    };
  }

  private notifySubscribers(session: ResearchSession): void {
    const set = this.listeners.get(session.id);
    if (!set) return;
    for (const listener of set) {
      try {
        listener(session);
      } catch {
        // Ignore disconnected subscriber errors
      }
    }
  }

  registerAbortController(sessionId: string): AbortController {
    const prev = this.abortControllers.get(sessionId);
    if (prev) prev.abort();
    const controller = new AbortController();
    this.abortControllers.set(sessionId, controller);
    return controller;
  }

  cancelSession(sessionId: string): boolean {
    const controller = this.abortControllers.get(sessionId);
    if (controller) {
      controller.abort();
      this.abortControllers.delete(sessionId);
      return true;
    }
    return false;
  }

  clearAbortController(sessionId: string): void {
    this.abortControllers.delete(sessionId);
  }

  // --- User Settings / Preferences (strictly RLS + user_id scoped) ---

  async getUserSettings(client: SupabaseClient, userId: string): Promise<UserSettings> {
    const [prefRes, profileRes] = await Promise.all([
      client.from('user_preferences').select('*').eq('user_id', userId).maybeSingle(),
      client.from('profiles').select('display_name, specialization').eq('id', userId).maybeSingle(),
    ]);
    throwIfSupabaseError(prefRes.error);
    throwIfSupabaseError(profileRes.error);

    const base = buildDefaultUserSettings(
      profileRes.data?.display_name ? String(profileRes.data.display_name) : 'Researcher',
      profileRes.data?.specialization ? String(profileRes.data.specialization) : '',
    );

    if (!prefRes.data) {
      return base;
    }

    const row = prefRes.data;
    const sourcesObj =
      row.sources && typeof row.sources === 'object'
        ? (row.sources as Partial<UserSettings['sources']>)
        : {};

    return {
      ...base,
      sources: {
        ...base.sources,
        ...sourcesObj,
      },
      maxPapers: Math.min(12, Math.max(4, Number(row.max_papers ?? base.maxPapers) || 8)),
      researchDepth: row.research_depth === 'deep' ? 'deep' : 'standard',
      citationFormat:
        row.citation_format === 'apa' || row.citation_format === 'ieee' ? row.citation_format : 'bibtex',
      requireContradictionCheck:
        typeof row.require_contradiction_check === 'boolean'
          ? row.require_contradiction_check
          : base.requireContradictionCheck,
      notifyNewCitations:
        typeof row.notify_new_citations === 'boolean'
          ? row.notify_new_citations
          : base.notifyNewCitations,
      reduceMotion: typeof row.reduce_motion === 'boolean' ? row.reduce_motion : base.reduceMotion,
      highLegibilitySerif:
        typeof row.high_legibility_serif === 'boolean'
          ? row.high_legibility_serif
          : base.highLegibilitySerif,
    };
  }

  async updateUserSettings(
    client: SupabaseClient,
    userId: string,
    next: Partial<UserSettings>,
  ): Promise<UserSettings> {
    const current = await this.getUserSettings(client, userId);
    const cleanedName =
      typeof next.displayName === 'string' && next.displayName.trim().length >= 2
        ? next.displayName.trim().slice(0, 80)
        : current.displayName;
    const cleanedSpec =
      typeof next.specialization === 'string'
        ? next.specialization.trim().slice(0, 140)
        : current.specialization;

    const merged: UserSettings = {
      ...current,
      ...next,
      displayName: cleanedName,
      specialization: cleanedSpec,
      sources: {
        ...current.sources,
        ...(next.sources || {}),
      },
      maxPapers: Math.min(12, Math.max(4, Number(next.maxPapers ?? current.maxPapers) || 8)),
      researchDepth: next.researchDepth === 'deep' ? 'deep' : next.researchDepth === 'standard' ? 'standard' : current.researchDepth,
      citationFormat:
        next.citationFormat === 'bibtex' || next.citationFormat === 'apa' || next.citationFormat === 'ieee'
          ? next.citationFormat
          : current.citationFormat,
    };

    const [prefRes, profileRes] = await Promise.all([
      client.from('user_preferences').upsert(
        {
          user_id: userId,
          sources: merged.sources,
          max_papers: merged.maxPapers,
          research_depth: merged.researchDepth,
          citation_format: merged.citationFormat,
          require_contradiction_check: merged.requireContradictionCheck,
          notify_new_citations: merged.notifyNewCitations,
          reduce_motion: merged.reduceMotion,
          high_legibility_serif: merged.highLegibilitySerif,
        },
        { onConflict: 'user_id' },
      ),
      client
        .from('profiles')
        .update({
          display_name: cleanedName,
          specialization: cleanedSpec,
        })
        .eq('id', userId),
    ]);

    throwIfSupabaseError(prefRes.error);
    throwIfSupabaseError(profileRes.error);
    return merged;
  }

  // --- Library & Collections (strictly RLS + user_id scoped) ---

  async getUserLibrary(
    client: SupabaseClient,
    userId: string,
  ): Promise<{ items: LibraryItem[]; collections: LibraryCollection[] }> {
    const [itemsRes, colsRes] = await Promise.all([
      client
        .from('library_items')
        .select('*')
        .eq('user_id', userId)
        .order('saved_at', { ascending: false }),
      client
        .from('library_collections')
        .select('id, name, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: true }),
    ]);

    throwIfSupabaseError(itemsRes.error);
    throwIfSupabaseError(colsRes.error);

    const collections: LibraryCollection[] = (colsRes.data || []).map((c) => ({
      id: String(c.id),
      name: String(c.name),
      createdAt: String(c.created_at),
    }));

    const items: LibraryItem[] = (itemsRes.data || []).map((row) => {
      const payload = (row.payload || {}) as Partial<LibraryItem>;
      const rawCollectionId =
        row.collection_id !== null && row.collection_id !== undefined
          ? String(row.collection_id)
          : typeof payload.collectionId === 'string'
            ? payload.collectionId
            : '';
      return {
        ...payload,
        id: String(row.id),
        kind: row.kind as LibraryItem['kind'],
        title: String(row.title),
        subtitle: String(row.subtitle || payload.subtitle || ''),
        meta: String(row.meta || payload.meta || ''),
        collectionId: rawCollectionId,
        sessionId: String(row.session_id || payload.sessionId || ''),
        savedAt: String(row.saved_at || payload.savedAt || new Date().toISOString()),
      };
    });

    return { items, collections };
  }

  async addUserLibraryItem(
    client: SupabaseClient,
    userId: string,
    item: LibraryItem,
  ): Promise<LibraryItem> {
    const { data: existingByTitle, error: findErr } = await client
      .from('library_items')
      .select('id')
      .eq('user_id', userId)
      .eq('kind', item.kind)
      .eq('title', item.title)
      .limit(1);
    throwIfSupabaseError(findErr);

    const targetId = existingByTitle?.[0]?.id ? String(existingByTitle[0].id) : item.id;
    const normalizedItem: LibraryItem = {
      ...item,
      id: targetId,
      collectionId: typeof item.collectionId === 'string' ? item.collectionId : '',
      savedAt: item.savedAt || new Date().toISOString(),
    };

    const { error: upsertErr } = await client.from('library_items').upsert(
      {
        id: normalizedItem.id,
        user_id: userId,
        kind: normalizedItem.kind,
        title: normalizedItem.title,
        subtitle: normalizedItem.subtitle || '',
        meta: normalizedItem.meta || '',
        collection_id: normalizedItem.collectionId,
        session_id: normalizedItem.sessionId || '',
        payload: normalizedItem,
        saved_at: normalizedItem.savedAt,
      },
      { onConflict: 'user_id,id' },
    );
    throwIfSupabaseError(upsertErr);

    return normalizedItem;
  }

  async removeUserLibraryItem(
    client: SupabaseClient,
    userId: string,
    id: string,
  ): Promise<boolean> {
    const { data, error } = await client
      .from('library_items')
      .delete()
      .eq('user_id', userId)
      .eq('id', id)
      .select('id');
    throwIfSupabaseError(error);
    return Array.isArray(data) && data.length > 0;
  }

  async createUserCollection(
    client: SupabaseClient,
    userId: string,
    name: string,
  ): Promise<LibraryCollection> {
    const trimmed = name.trim().slice(0, 60);
    const col: LibraryCollection = {
      id: `col-${crypto.randomBytes(5).toString('hex')}`,
      name: trimmed,
      createdAt: new Date().toISOString(),
    };
    const { error } = await client.from('library_collections').insert({
      id: col.id,
      user_id: userId,
      name: col.name,
      created_at: col.createdAt,
    });
    throwIfSupabaseError(error);
    return col;
  }

  async renameUserCollection(
    client: SupabaseClient,
    userId: string,
    id: string,
    name: string,
  ): Promise<LibraryCollection | null> {
    const trimmed = name.trim().slice(0, 60);
    const { data, error } = await client
      .from('library_collections')
      .update({ name: trimmed })
      .eq('user_id', userId)
      .eq('id', id)
      .select('id, name, created_at')
      .maybeSingle();
    throwIfSupabaseError(error);
    if (!data) return null;
    return {
      id: String(data.id),
      name: String(data.name),
      createdAt: String(data.created_at),
    };
  }

  async deleteUserCollection(
    client: SupabaseClient,
    userId: string,
    id: string,
  ): Promise<{ deleted: boolean; unassignedItemsCount: number }> {
    // Preserve all saved library items & research sessions by clearing only their collection assignment
    const { data: affectedRows, error: fetchErr } = await client
      .from('library_items')
      .select('id, payload')
      .eq('user_id', userId)
      .eq('collection_id', id);
    throwIfSupabaseError(fetchErr);

    const affected = affectedRows || [];
    if (affected.length > 0) {
      for (const row of affected) {
        const nextPayload =
          row.payload && typeof row.payload === 'object'
            ? { ...(row.payload as Record<string, unknown>), collectionId: '' }
            : { collectionId: '' };
        const { error: updErr } = await client
          .from('library_items')
          .update({ collection_id: '', payload: nextPayload })
          .eq('user_id', userId)
          .eq('id', String(row.id));
        throwIfSupabaseError(updErr);
      }
    }

    const { data: deletedRows, error: delErr } = await client
      .from('library_collections')
      .delete()
      .eq('user_id', userId)
      .eq('id', id)
      .select('id');
    throwIfSupabaseError(delErr);

    return {
      deleted: Array.isArray(deletedRows) && deletedRows.length > 0,
      unassignedItemsCount: affected.length,
    };
  }

  // --- Usage Quota Tracking (per-user in Supabase + global process guard) ---

  async recordUsageEvent(
    client: SupabaseClient,
    userId: string,
    eventType: string,
  ): Promise<void> {
    const now = Date.now();
    const list = this.globalUsageTimestamps.get(eventType) || [];
    list.push(now);
    this.globalUsageTimestamps.set(eventType, list);

    const { error } = await client.from('usage_events').insert({
      user_id: userId,
      event_type: eventType,
      created_at: new Date(now).toISOString(),
    });
    throwIfSupabaseError(error);
  }

  async countUserRecentUsageEvents(
    client: SupabaseClient,
    userId: string,
    eventType: string,
    windowMs: number,
  ): Promise<number> {
    const cutoff = new Date(Date.now() - windowMs).toISOString();
    const { count, error } = await client
      .from('usage_events')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('event_type', eventType)
      .gte('created_at', cutoff);
    throwIfSupabaseError(error);
    return Number(count || 0);
  }

  recordGlobalUsageEvent(eventType: string): void {
    const now = Date.now();
    const list = this.globalUsageTimestamps.get(eventType) || [];
    list.push(now);
    this.globalUsageTimestamps.set(eventType, list);
  }

  countGlobalRecentUsageEvents(eventType: string, windowMs: number): number {
    const now = Date.now();
    const filtered = (this.globalUsageTimestamps.get(eventType) || []).filter(
      (ts) => now - ts < windowMs,
    );
    this.globalUsageTimestamps.set(eventType, filtered);
    return filtered.length;
  }
}
