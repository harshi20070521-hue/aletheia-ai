import crypto from 'node:crypto';
import type {
  AcademicSourceId,
  ResearchSession,
  ResearchStage,
  UserSettings,
} from '../src/types/research.ts';
import type { ServerConfig } from './config.ts';
import {
  deduplicatePapers,
  executeAcademicSearch,
  rankPapers,
} from './academicTools.ts';
import { verifyCitationsAndIntegrity } from './citationVerifier.ts';
import {
  formatGeminiError,
  generateResearchPlan,
  synthesizeResearchCorpus,
} from './geminiService.ts';
import { buildKnowledgeGraph } from './graphBuilder.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SessionStore } from './sessionStore.ts';

export function validateResearchQuestion(raw: unknown): {
  valid: boolean;
  question?: string;
  error?: string;
} {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Research question must be a non-empty text string.' };
  }
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 6) {
    return { valid: false, error: 'Please enter a scientific question (at least 6 characters).' };
  }
  if (trimmed.length > 600) {
    return { valid: false, error: 'Research question exceeds 600 characters. Please focus the scope.' };
  }
  return { valid: true, question: trimmed };
}

export function createInitialSession(id: string, question: string): ResearchSession {
  const now = new Date().toISOString();
  return {
    id,
    isDemo: false,
    question,
    stage: 'planning',
    completedStages: [],
    statusMessage: 'Validating research question and designing autonomous search plan...',
    plan: null,
    sourceStatuses: [],
    papersRetrievedCount: 0,
    papers: [],
    evidenceClaims: [],
    keyThemes: [],
    insights: [],
    comparative: null,
    gaps: [],
    hypotheses: [],
    graphNodes: [],
    graphEdges: [],
    citationAudit: [],
    report: null,
    tabs: {
      summary: '',
      findings: '',
      gaps: '',
      hypotheses: '',
    },
    activity: [
      {
        id: `act-${Date.now()}-0`,
        stage: 'planning',
        message: 'Research session initialized. Identifying scientific objective and search queries...',
        timestamp: now,
      },
    ],
    error: null,
    createdAt: now,
    completedAt: null,
  };
}

function appendStage(
  session: ResearchSession,
  stage: ResearchStage,
  message: string,
  detail?: string,
): ResearchSession {
  const completedStages =
    session.stage !== stage &&
    session.stage !== 'idle' &&
    session.stage !== 'failed' &&
    session.stage !== 'cancelled' &&
    !session.completedStages.includes(session.stage)
      ? [...session.completedStages, session.stage]
      : session.completedStages;

  return {
    ...session,
    stage,
    completedStages,
    statusMessage: message,
    activity: [
      ...session.activity,
      {
        id: `act-${Date.now()}-${session.activity.length}`,
        stage,
        message,
        detail,
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

function getEnabledSourceLabels(sources: Record<AcademicSourceId, boolean>): string[] {
  const labels: string[] = [];
  if (sources.arxiv) labels.push('arXiv');
  if (sources.openalex) labels.push('OpenAlex');
  if (sources.semanticScholar) labels.push('Semantic Scholar');
  if (sources.crossref) labels.push('Crossref');
  return labels.length > 0 ? labels : ['arXiv', 'Crossref'];
}

export async function runAutonomousResearch(params: {
  sessionId?: string;
  ownerUserId?: string;
  supabaseClient?: SupabaseClient;
  persistSession?: (next: ResearchSession) => Promise<void> | void;
  question: string;
  settings: UserSettings;
  config: ServerConfig;
  store: SessionStore;
}): Promise<ResearchSession> {
  const { question, settings, config, store, ownerUserId, supabaseClient } = params;
  const sessionId = params.sessionId || `res-${crypto.randomBytes(5).toString('hex')}`;
  const controller = store.registerAbortController(sessionId);
  const signal = controller.signal;

  const persistSession = async (next: ResearchSession) => {
    if (params.persistSession) {
      await params.persistSession(next);
      return;
    }
    if (!supabaseClient || !ownerUserId) {
      throw new Error('Missing Supabase client or ownerUserId for research session persistence.');
    }
    await store.upsertSession(supabaseClient, ownerUserId, next);
  };

  const enabledSources: Record<AcademicSourceId, boolean> =
    settings.sources.arxiv ||
    settings.sources.openalex ||
    settings.sources.semanticScholar ||
    settings.sources.crossref
      ? settings.sources
      : { arxiv: true, openalex: false, semanticScholar: false, crossref: true };

  const enabledSourceLabels = getEnabledSourceLabels(enabledSources);

  let session = createInitialSession(sessionId, question);
  await persistSession(session);

  const checkCancelled = () => {
    if (signal.aborted) {
      throw new Error('RESEARCH_CANCELLED');
    }
  };

  try {
    // Stage 1: Planning
    const plan = await generateResearchPlan({
      question,
      enabledSourceLabels,
      researchDepth: settings.researchDepth,
      config,
    });
    checkCancelled();

    session = {
      ...session,
      plan,
    };
    session = appendStage(
      session,
      'searching',
      `Executing ${plan.searchQueries.length} academic search queries across ${enabledSourceLabels.join(', ')}...`,
      `Queries: ${plan.searchQueries.join(' | ')}`,
    );
    await persistSession(session);

    // Stage 2 & 3: Real Academic API Search & Paper Retrieval
    const firstPass = await executeAcademicSearch({
      queries: plan.searchQueries,
      enabledSources,
      maxPapers: settings.maxPapers,
      question,
      keyConcepts: plan.keyConcepts,
      config,
      signal,
    });
    checkCancelled();

    let combinedPapers = firstPass.papers;
    let combinedStatuses = firstPass.sourceStatuses;
    let totalRaw = firstPass.totalRawRetrieved;

    // Bounded sufficiency check: max 1 fallback refined query if < 4 unique papers retrieved
    if (combinedPapers.length < 4 && plan.keyConcepts.length > 0 && !signal.aborted) {
      const refinedQuery = plan.keyConcepts.slice(0, 3).join(' ');
      if (!plan.searchQueries.includes(refinedQuery)) {
        session = appendStage(
          session,
          'retrieving_papers',
          `Retrieved ${combinedPapers.length} unique papers; running 1 bounded refinement query "${refinedQuery}"...`,
        );
        await persistSession(session);

        const secondPass = await executeAcademicSearch({
          queries: [refinedQuery],
          enabledSources,
          maxPapers: settings.maxPapers,
          question,
          keyConcepts: plan.keyConcepts,
          config,
          signal,
        });
        checkCancelled();

        combinedPapers = rankPapers(
          deduplicatePapers([...combinedPapers, ...secondPass.papers]),
          question,
          plan.keyConcepts,
        ).slice(0, settings.maxPapers);

        totalRaw += secondPass.totalRawRetrieved;
        combinedStatuses = combinedStatuses.map((prev) => {
          const extra = secondPass.sourceStatuses.find((s) => s.source === prev.source);
          if (!extra) return prev;
          return {
            ...prev,
            status: prev.status === 'success' ? 'success' : extra.status,
            papersFound: prev.papersFound + extra.papersFound,
            message: extra.message || prev.message,
          };
        });
      }
    }

    session = {
      ...session,
      sourceStatuses: combinedStatuses,
      papersRetrievedCount: totalRaw || combinedPapers.length,
      papers: combinedPapers,
    };

    if (combinedPapers.length === 0) {
      const failureSummary = combinedStatuses
        .filter((s) => s.status !== 'disabled')
        .map((s) => `${s.label}: ${s.status}${s.message ? ` (${s.message})` : ''}`)
        .join('; ');
      session = {
        ...session,
        stage: 'failed',
        statusMessage: 'No verifiable academic papers could be retrieved from enabled sources.',
        error: {
          message: `No matching academic papers retrieved. Source status — ${failureSummary}`,
          code: 'NO_PAPERS_RETRIEVED',
          stage: 'retrieving_papers',
        },
      };
      await persistSession(session);
      store.clearAbortController(sessionId);
      return session;
    }

    const withAbstractCount = combinedPapers.filter((p) => Boolean(p.abstract)).length;
    session = appendStage(
      session,
      'analyzing_evidence',
      `Retrieved ${combinedPapers.length} unique papers (${withAbstractCount} with abstracts). Extracting grounded evidence...`,
    );
    await persistSession(session);

    // Stage 4-7: Batched Grounded Gemini Analysis, Comparison, Gaps & Hypotheses
    const synthesis = await synthesizeResearchCorpus({
      question,
      plan,
      papers: combinedPapers,
      sourceStatuses: combinedStatuses,
      requireContradictionCheck: settings.requireContradictionCheck,
      researchDepth: settings.researchDepth,
      config,
    });
    checkCancelled();

    session = appendStage(
      session,
      'comparing_findings',
      'Synthesized cross-study methodological comparison and contradiction checks.',
    );
    session = appendStage(
      session,
      'identifying_gaps',
      `Identified ${synthesis.gaps.length} evidence-linked candidate research gaps.`,
    );
    session = appendStage(
      session,
      'generating_hypotheses',
      `Formulated ${synthesis.hypotheses.length} falsifiable unverified research proposals.`,
    );
    session = appendStage(
      session,
      'verifying_citations',
      'Running programmatic citation integrity audit and DOI verification...',
    );
    await persistSession(session);

    // Stage 8: Programmatic Citation Verification
    const verified = await verifyCitationsAndIntegrity({
      papers: synthesis.papers,
      evidenceClaims: synthesis.evidenceClaims,
      gaps: synthesis.gaps,
      hypotheses: synthesis.hypotheses,
      comparative: synthesis.comparative,
      report: synthesis.report,
      config,
      signal,
      enableNetworkCrossrefCheck: enabledSources.crossref,
    });
    checkCancelled();

    // Stage 9: Knowledge Graph Construction & Final Report Packaging
    session = appendStage(
      session,
      'generating_report',
      'Constructing knowledge constellation and compiling transparent research report...',
    );

    const graph = buildKnowledgeGraph({
      papers: verified.papers,
      keyThemes: synthesis.keyThemes,
      gaps: verified.gaps,
      hypotheses: verified.hypotheses,
      comparative: verified.comparative,
    });

    const completedAt = new Date().toISOString();
    const finalReport = {
      ...verified.report,
      completedAt,
    };

    session = {
      ...session,
      stage: 'completed',
      completedStages: [
        'planning',
        'searching',
        'retrieving_papers',
        'analyzing_evidence',
        'comparing_findings',
        'identifying_gaps',
        'generating_hypotheses',
        'verifying_citations',
        'generating_report',
        'completed',
      ],
      statusMessage: `Autonomous synthesis complete across ${verified.papers.length} retrieved studies.`,
      papers: verified.papers,
      evidenceClaims: verified.evidenceClaims,
      keyThemes: synthesis.keyThemes,
      insights: synthesis.insights,
      comparative: verified.comparative,
      gaps: verified.gaps,
      hypotheses: verified.hypotheses,
      graphNodes: graph.nodes,
      graphEdges: graph.edges,
      citationAudit: verified.citationAudit,
      report: finalReport,
      tabs: synthesis.tabs,
      error: null,
      completedAt,
      activity: [
        ...session.activity,
        {
          id: `act-${Date.now()}-done`,
          stage: 'completed',
          message: `Completed research workflow: ${verified.papers.length} papers verified, ${verified.gaps.length} gaps, ${verified.hypotheses.length} hypotheses.`,
          detail: verified.warnings.length > 0 ? verified.warnings.join(' ') : undefined,
          timestamp: completedAt,
        },
      ],
    };

    await persistSession(session);
    store.clearAbortController(sessionId);
    return session;
  } catch (err) {
    store.clearAbortController(sessionId);

    if ((err instanceof Error && err.message === 'RESEARCH_CANCELLED') || signal.aborted) {
      session = {
        ...session,
        stage: 'cancelled',
        statusMessage: 'Research run cancelled by user.',
        error: null,
        activity: [
          ...session.activity,
          {
            id: `act-${Date.now()}-cancel`,
            stage: 'cancelled',
            message: 'Research run was cancelled before completion.',
            timestamp: new Date().toISOString(),
          },
        ],
      };
      await persistSession(session);
      return session;
    }

    const formatted = formatGeminiError(err);
    const hasRetrievedPapers = session.papers.length > 0;
    const failureStage: ResearchStage = hasRetrievedPapers ? 'partially_completed' : 'failed';

    session = {
      ...session,
      stage: failureStage,
      statusMessage: hasRetrievedPapers
        ? `Retrieved ${session.papers.length} papers, but AI synthesis stopped: ${formatted.message}`
        : `Research failed: ${formatted.message}`,
      error: {
        message: formatted.message,
        code: formatted.code,
        stage: session.stage,
      },
      activity: [
        ...session.activity,
        {
          id: `act-${Date.now()}-err`,
          stage: failureStage,
          message: formatted.message,
          timestamp: new Date().toISOString(),
        },
      ],
    };
    await persistSession(session);
    return session;
  }
}
