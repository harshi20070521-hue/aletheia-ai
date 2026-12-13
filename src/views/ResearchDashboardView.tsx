import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  BookmarkPlus,
  BrainCircuit,
  Check,
  Clock,
  Compass,
  Copy,
  Crosshair,
  ExternalLink,
  FileSearch,
  FileText,
  FlaskConical,
  Layers,
  Lightbulb,
  Loader2,
  Network,
  Plus,
  Quote,
  Radar,
  RotateCcw,
  Send,
  Sparkles,
  Square,
} from 'lucide-react';
import type {
  AcademicPaper,
  AuthUser,
  EvidenceInspectionTarget,
  NavRoute,
  NotificationItem,
  ReportTab,
  ResearchSession,
  ResearchStage,
  UserSettings,
} from '../types/research';
import type { ReadinessResponse } from '../api/client';
import { ASSET_URLS, EXPLORE_SUGGESTED_QUESTIONS } from '../data/seedResearch';
import { PageHeader } from '../components/PageHeader';
import { DownloadReportMenu } from '../components/DownloadReportMenu';
import { formatCitation } from '../utils/citations';

interface BackgroundRunSummary {
  id: string;
  question: string;
  stage: ResearchStage;
}

interface ResearchDashboardViewProps {
  user: AuthUser | null;
  session: ResearchSession;
  isRunning: boolean;
  isViewingSavedSession: boolean;
  openedFrom: 'library' | 'history' | null;
  backgroundRunningSession?: BackgroundRunSummary | null;
  isRefreshing: boolean;
  readiness: ReadinessResponse | null;
  settings: UserSettings;
  notifications: NotificationItem[];
  onRunResearch: (query: string) => void;
  onCancelResearch: () => void;
  onRetryResearch: () => void;
  onNewResearch: () => void;
  onRefresh: () => void;
  onReturnToRunningSession?: () => void;
  onSaveReport: () => void;
  onSavePaper: (paper: AcademicPaper) => void;
  onInspectPaper: (paper: AcademicPaper) => void;
  onInspectEvidence: (target: EvidenceInspectionTarget) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
  onNavigate: (route: NavRoute) => void;
  onMarkAllRead: () => void;
  onOpenMobileMenu: () => void;
  onLogout: () => void;
  onSignInClick?: () => void;
  onBackToHome?: () => void;
  onRequestSaveHistory?: (reason?: string) => void;
}

const AGENT_PIPELINE: Array<{
  label: string;
  stages: ResearchStage[];
}> = [
  { label: 'Planning research scope & queries', stages: ['planning'] },
  { label: 'Searching real academic APIs', stages: ['searching', 'retrieving_papers'] },
  { label: 'Analyzing & comparing evidence', stages: ['analyzing_evidence', 'comparing_findings'] },
  { label: 'Discovering gaps & hypotheses', stages: ['identifying_gaps', 'generating_hypotheses'] },
  { label: 'Verifying citations & report', stages: ['verifying_citations', 'generating_report'] },
];

const SUGGESTED_QUERIES = EXPLORE_SUGGESTED_QUESTIONS;

function computeStageIndex(stage: ResearchStage, completedStages: ResearchStage[]): number {
  if (stage === 'completed') return AGENT_PIPELINE.length;
  for (let i = 0; i < AGENT_PIPELINE.length; i += 1) {
    if (AGENT_PIPELINE[i].stages.includes(stage)) return i;
  }
  const doneCount = AGENT_PIPELINE.filter((step) =>
    step.stages.some((st) => completedStages.includes(st)),
  ).length;
  return doneCount;
}

function isSafeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function getStageBadgeMeta(stage: ResearchStage): { label: string; className: string } {
  switch (stage) {
    case 'completed':
      return {
        label: 'Completed',
        className: 'border-success/45 bg-success/10 text-success',
      };
    case 'cancelled':
      return {
        label: 'Cancelled · Partial Results',
        className: 'border-error/45 bg-error/10 text-error',
      };
    case 'partially_completed':
      return {
        label: 'Partially Completed',
        className: 'border-secondary/45 bg-secondary/10 text-secondary',
      };
    case 'failed':
      return {
        label: 'Failed',
        className: 'border-error/45 bg-error/10 text-error',
      };
    case 'idle':
      return {
        label: 'Fresh Workspace',
        className: 'border-outline bg-surface-secondary/70 text-on-surface-muted',
      };
    default:
      return {
        label: `In Progress · ${stage.replace(/_/g, ' ')}`,
        className: 'border-primary/50 bg-deep-violet/60 text-primary',
      };
  }
}

export const ResearchDashboardView: React.FC<ResearchDashboardViewProps> = ({
  user,
  session,
  isRunning,
  isViewingSavedSession,
  openedFrom,
  backgroundRunningSession = null,
  isRefreshing,
  readiness,
  settings,
  notifications,
  onRunResearch,
  onCancelResearch,
  onRetryResearch,
  onNewResearch,
  onRefresh,
  onReturnToRunningSession,
  onSaveReport,
  onSavePaper,
  onInspectPaper,
  onInspectEvidence,
  onNotify,
  onNavigate,
  onMarkAllRead,
  onOpenMobileMenu,
  onLogout,
  onSignInClick,
  onBackToHome,
  onRequestSaveHistory,
}) => {
  const [queryInput, setQueryInput] = useState(session.question);
  const [activeTab, setActiveTab] = useState<ReportTab>('summary');
  const [showPrompts, setShowPrompts] = useState(!user && session.stage === 'idle');
  const [brainImgFailed, setBrainImgFailed] = useState(false);

  useEffect(() => {
    setQueryInput(session.question);
    setActiveTab('summary');
    if (session.stage === 'idle' && !user) {
      setShowPrompts(true);
    }
  }, [session.id, session.question, session.stage, user]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!queryInput.trim() || isRunning) return;
    setShowPrompts(false);
    onRunResearch(queryInput.trim());
  };

  const handleSelectPrompt = (prompt: string) => {
    setQueryInput(prompt);
    setShowPrompts(false);
    onRunResearch(prompt);
  };

  const handleCopyCitations = async () => {
    if (session.papers.length === 0) {
      onNotify('No citations available in this research session yet.', 'error');
      return;
    }
    const formatted = session.papers
      .map((p, idx) => formatCitation(p, settings.citationFormat, idx + 1))
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(formatted);
      onNotify(
        `Copied ${session.papers.length} citations (${settings.citationFormat.toUpperCase()})`,
      );
    } catch {
      onNotify('Citations prepared for clipboard');
    }
  };

  const activeStageIndex = computeStageIndex(session.stage, session.completedStages);
  const stageBadge = getStageBadgeMeta(session.stage);

  const agentStatusLabel = isRunning
    ? session.stage.replace(/_/g, ' ')
    : session.isDemo
      ? 'Demonstration Baseline'
      : session.stage === 'completed'
        ? 'Live Synthesis Complete'
        : session.stage === 'partially_completed'
          ? 'Partial Retrieval'
          : session.stage === 'cancelled'
            ? 'Cancelled (Partial Results Saved)'
            : session.stage === 'failed'
              ? 'Attention Required'
              : 'Ready';

  const report = session.report;
  const reportTitle =
    report?.title ||
    (session.question
      ? `Research Inquiry: ${session.question}`
      : 'Start a scientific inquiry to generate a synthesis monograph');
  const recentLogs = session.activity.slice(-3);
  const hasLoadedSession = session.id !== 'empty-workspace' && session.stage !== 'idle';

  const createdDateStr = session.createdAt
    ? new Date(session.createdAt).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const completedDateStr = session.completedAt
    ? new Date(session.completedAt).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 flex flex-col gap-4 sm:gap-5">
      <PageHeader
        title="Ask. Explore. Discover."
        subtitle="An autonomous research agent to explore, analyze and advance research in Artificial General Intelligence (AGI)."
        variant="hero"
        user={user}
        settings={settings}
        notifications={notifications}
        onMarkAllRead={onMarkAllRead}
        onOpenMobileMenu={onOpenMobileMenu}
        onNavigate={onNavigate}
        onLogout={onLogout}
        onSignInClick={onSignInClick}
        onBackToHome={onBackToHome}
        onRefresh={onRefresh}
        isRefreshing={isRefreshing}
        refreshLabel={
          hasLoadedSession
            ? 'Refresh saved research session from database'
            : 'Refresh research dashboard data'
        }
        headerActions={
          <div className="flex items-center gap-2">
            {!user && hasLoadedSession && onRequestSaveHistory && (
              <button
                type="button"
                onClick={() =>
                  onRequestSaveHistory(
                    'Create an account or sign in to save this research session, report, and citations to your personal history.',
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-primary/55 bg-deep-violet/80 backdrop-blur-md px-3.5 py-2 font-label text-[12px] font-medium text-on-surface hover:border-secondary hover:bg-deep-violet transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-secondary shrink-0" />
                <span>Save to History</span>
              </button>
            )}
            {hasLoadedSession && (
              <button
                type="button"
                onClick={onNewResearch}
                className="inline-flex items-center gap-1.5 rounded-full border border-secondary/70 bg-deep-violet/75 backdrop-blur-md px-3.5 py-2 font-label text-[12px] font-medium text-on-surface hover:border-secondary hover:bg-deep-violet transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Plus className="w-3.5 h-3.5 text-secondary shrink-0" />
                <span>New Research</span>
              </button>
            )}
          </div>
        }
      />

      {/* Background Active Research Notice (when user navigated away from an active run safely) */}
      {backgroundRunningSession && backgroundRunningSession.id !== session.id && (
        <div
          role="status"
          className="glass-panel rounded-xl border border-primary/45 bg-deep-violet/55 backdrop-blur-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Loader2 className="w-4 h-4 text-secondary animate-spin shrink-0" />
            <p className="font-body text-[13px] text-on-surface truncate">
              <strong className="font-medium text-secondary">Active research in progress:</strong>{' '}
              {backgroundRunningSession.question}
            </p>
          </div>
          {onReturnToRunningSession && (
            <button
              type="button"
              onClick={onReturnToRunningSession}
              className="inline-flex items-center gap-1.5 rounded-full border border-secondary/65 bg-surface-secondary/80 px-3.5 py-1.5 font-label text-[12px] font-medium text-secondary hover:bg-secondary/15 transition-colors shrink-0"
            >
              <span>View Active Run</span>
            </button>
          )}
        </div>
      )}

      {/* Contextual Saved Session Navigation Bar (when inspecting any saved/completed/cancelled session) */}
      {isViewingSavedSession && hasLoadedSession && (
        <section
          aria-label="Saved research session controls"
          className="glass-panel rounded-xl border border-primary/30 bg-surface-glass/65 backdrop-blur-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onNewResearch}
              className="inline-flex items-center gap-1.5 rounded-full border border-outline bg-surface-secondary/80 px-3 py-1.5 font-label text-[12px] font-medium text-on-surface hover:border-primary/60 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-primary" />
              <span>Back to Research</span>
            </button>

            {openedFrom === 'library' && (
              <button
                type="button"
                onClick={() => onNavigate('library')}
                className="inline-flex items-center gap-1.5 rounded-full border border-secondary/50 bg-surface-secondary/80 px-3 py-1.5 font-label text-[12px] font-medium text-secondary hover:bg-secondary/15 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Library</span>
              </button>
            )}

            {openedFrom === 'history' && (
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="inline-flex items-center gap-1.5 rounded-full border border-secondary/50 bg-surface-secondary/80 px-3 py-1.5 font-label text-[12px] font-medium text-secondary hover:bg-secondary/15 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to History</span>
              </button>
            )}

            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase ${stageBadge.className}`}
            >
              {stageBadge.label}
            </span>

            {createdDateStr && (
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-on-surface-muted tabular-nums">
                <Clock className="w-3 h-3 text-secondary" />
                <span>Created {createdDateStr}</span>
                {completedDateStr && session.stage === 'completed' && (
                  <span> · Completed {completedDateStr}</span>
                )}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onNewResearch}
            className="inline-flex items-center gap-1.5 rounded-full border border-primary/55 bg-deep-violet/70 px-3.5 py-1.5 font-label text-[12px] font-medium text-on-surface hover:bg-deep-violet transition-colors shrink-0"
          >
            <Plus className="w-3.5 h-3.5 text-secondary" />
            <span>New Research</span>
          </button>
        </section>
      )}

      {/* Wide Research Input Card */}
      <section
        aria-label="Research query"
        className="glass-panel rounded-xl border border-primary/25 bg-surface-glass/55 backdrop-blur-xl p-3.5 sm:p-4 lg:p-5"
      >
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2.5 sm:gap-3 rounded-2xl sm:rounded-full border border-primary/30 bg-surface-secondary/75 px-3.5 sm:px-5 py-2 sm:py-2.5 focus-within:border-primary/80 focus-within:ring-1 focus-within:ring-primary/50 transition-colors"
        >
          <FlaskConical className="w-5 h-5 text-on-surface/80 shrink-0" />
          <input
            type="text"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder="Ask a scientific research question..."
            aria-label="Research question"
            className="min-w-0 w-full bg-transparent border-0 text-[16px] text-on-surface placeholder:text-on-surface-muted/65 focus:ring-0 focus:outline-none p-0"
          />
          {isRunning ? (
            <button
              type="button"
              onClick={onCancelResearch}
              aria-label="Cancel research run"
              title="Cancel active run"
              className="inline-flex items-center gap-1.5 rounded-full border border-error/50 bg-error/15 px-3 py-2 min-h-[40px] font-label text-[12px] text-error hover:bg-error/25 shrink-0 transition-colors"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Cancel</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!queryInput.trim()}
              aria-label="Submit research question"
              className="inline-flex items-center justify-center w-10 h-10 sm:w-9 sm:h-9 rounded-full text-primary hover:bg-primary/15 disabled:opacity-45 shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Send className="w-5 h-5" />
            </button>
          )}
        </form>

        {/* Four Compact Action Buttons + Session Mode Indicator */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 mt-3 sm:mt-3.5">
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setShowPrompts((prev) => !prev)}
              className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full border border-primary/25 bg-surface-secondary/65 text-on-surface px-3 sm:px-4 py-1.5 min-h-[38px] backdrop-blur-md transition-colors duration-150 hover:border-primary/65 hover:bg-deep-violet/70 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-4 h-4 text-secondary shrink-0" />
              <span className="font-label text-[13px] sm:text-[14px] font-medium">Explore Papers</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('compare')}
              className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full border border-primary/25 bg-surface-secondary/65 text-on-surface px-3 sm:px-4 py-1.5 min-h-[38px] backdrop-blur-md transition-colors duration-150 hover:border-primary/65 hover:bg-deep-violet/70 whitespace-nowrap shrink-0"
            >
              <Layers className="w-4 h-4 text-primary shrink-0" />
              <span className="font-label text-[13px] sm:text-[14px] font-medium">Compare Findings</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('gaps')}
              className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full border border-primary/25 bg-surface-secondary/65 text-on-surface px-3 sm:px-4 py-1.5 min-h-[38px] backdrop-blur-md transition-colors duration-150 hover:border-primary/65 hover:bg-deep-violet/70 whitespace-nowrap shrink-0"
            >
              <Radar className="w-4 h-4 text-primary shrink-0" />
              <span className="font-label text-[13px] sm:text-[14px] font-medium">Find Gaps</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('hypotheses')}
              className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full border border-primary/25 bg-surface-secondary/65 text-on-surface px-3 sm:px-4 py-1.5 min-h-[38px] backdrop-blur-md transition-colors duration-150 hover:border-secondary/65 hover:bg-deep-violet/70 whitespace-nowrap shrink-0"
            >
              <Lightbulb className="w-4 h-4 text-secondary shrink-0" />
              <span className="font-label text-[13px] sm:text-[14px] font-medium">Suggest Next Steps</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-[12px] font-label text-on-surface-muted">
            <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 ${stageBadge.className}`}>
              {session.stage === 'idle'
                ? user
                  ? 'Personal Workspace'
                  : 'Guest Explore Mode'
                : stageBadge.label}
            </span>
          </div>
        </div>

        {showPrompts && (
          <div className="mt-3 pt-3 border-t border-outline/60 flex flex-wrap gap-2">
            {SUGGESTED_QUERIES.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleSelectPrompt(q)}
                className="text-left rounded-lg border border-outline/80 bg-surface-secondary/75 hover:border-primary/60 hover:bg-deep-violet/60 px-3 py-1.5 font-body text-[12px] text-on-surface-muted hover:text-on-surface transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        {readiness && !readiness.geminiConfigured && (
          <div className="mt-3 rounded-lg border border-secondary/40 bg-secondary/10 px-4 py-2 flex items-center justify-between gap-3 text-[12px] text-on-surface">
            <span>
              <strong className="text-secondary font-medium">Gemini Key Required for Live Synthesis:</strong>{' '}
              Academic search (arXiv &amp; Crossref) is ready; add <code className="font-mono">GEMINI_API_KEY</code> in Secrets to run live reasoning.
            </span>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="font-label text-secondary hover:underline shrink-0"
            >
              Check Readiness
            </button>
          </div>
        )}

        {session.stage === 'cancelled' && (
          <div
            role="status"
            className="mt-3 rounded-lg border border-secondary/45 bg-secondary/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 text-[13px] text-on-surface">
              <AlertCircle className="w-4 h-4 text-secondary shrink-0" />
              <span>
                This research run was cancelled before completion. All genuine partial results
                collected prior to cancellation are preserved below without fabrication.
              </span>
            </div>
            <button
              type="button"
              onClick={onRetryResearch}
              className="inline-flex items-center gap-1.5 rounded-full border border-secondary/60 px-3 py-1 font-label text-[12px] text-secondary hover:bg-secondary/15 transition-colors shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Run Again</span>
            </button>
          </div>
        )}

        {session.error && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-error/45 bg-error/10 px-4 py-2.5 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 text-[13px] text-on-surface">
              <AlertCircle className="w-4 h-4 text-error shrink-0" />
              <span>{session.error.message}</span>
            </div>
            <button
              type="button"
              onClick={onRetryResearch}
              className="inline-flex items-center gap-1.5 rounded-full border border-error/50 px-3 py-1 font-label text-[12px] text-on-surface hover:bg-error/20 transition-colors shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        )}
      </section>

      {/* Middle Split Grid: Aletheia Agent Centerpiece (7 cols) + Snapshot & Insights (5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Aletheia Agent Card */}
        <section
          aria-label="Aletheia Agent activity"
          className="xl:col-span-7 glass-panel rounded-xl border border-primary/25 bg-surface-glass/55 backdrop-blur-xl p-4 sm:p-6 flex flex-col justify-between gap-4 overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <BrainCircuit className="w-6 h-6 text-primary shrink-0" />
              <h2 className="font-headline text-[24px] sm:text-[28px] leading-[1.2] font-semibold text-on-surface">
                Aletheia Agent
              </h2>
              <span className="font-body text-[13px] sm:text-[14px] text-on-surface-muted sm:ml-1 capitalize">
                {agentStatusLabel}
              </span>
            </div>
            {session.sourceStatuses.length > 0 && (
              <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                {session.sourceStatuses
                  .filter((s) => s.status !== 'disabled')
                  .map((s) => `${s.label}:${s.papersFound}`)
                  .join(' · ')}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center flex-1">
            {/* Left Half: Live Stage Progress Tracker */}
            <div className="md:col-span-5 relative py-1 sm:py-2">
              <div className="absolute left-3 top-5 bottom-5 w-px bg-primary/30" aria-hidden="true" />
              <ol className="relative flex flex-col justify-between gap-3.5 sm:gap-5">
                {AGENT_PIPELINE.map((step, idx) => {
                  const isDone = idx < activeStageIndex || session.stage === 'completed';
                  const isActive = isRunning && idx === activeStageIndex;

                  return (
                    <li key={step.label} className="flex items-center gap-3 sm:gap-3.5">
                      {isDone ? (
                        <span className="relative z-10 w-6 h-6 rounded-full bg-primary flex items-center justify-center shrink-0">
                          <Check className="w-3.5 h-3.5 text-on-primary stroke-[2.75]" />
                        </span>
                      ) : isActive ? (
                        <span className="relative z-10 w-6 h-6 rounded-full bg-surface-secondary border-2 border-primary flex items-center justify-center shrink-0 agent-active-ring">
                          <span className="w-2 h-2 rounded-full bg-on-surface" />
                        </span>
                      ) : (
                        <span className="relative z-10 w-6 h-6 rounded-full bg-surface-secondary border border-outline shrink-0" />
                      )}
                      <span
                        className={`font-body text-[13.5px] sm:text-[14px] ${
                          isDone
                            ? 'text-on-surface'
                            : isActive
                              ? 'text-on-surface font-medium'
                              : 'text-on-surface-muted'
                        }`}
                      >
                        {step.label}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>

            {/* Right Half: Large Luminous 3D Neural Brain */}
            <div className="md:col-span-7 relative flex items-center justify-center">
              {!brainImgFailed ? (
                <img
                  src={ASSET_URLS.neuralBrain3d}
                  alt="Three-dimensional neural brain visualization with violet and champagne-gold connections and orbital rings"
                  onError={() => setBrainImgFailed(true)}
                  className={`w-full h-48 sm:h-72 lg:h-88 object-contain mix-blend-lighten brain-blend sm:scale-105 transition-transform duration-500 ${
                    isRunning ? 'scale-105 sm:scale-110' : ''
                  }`}
                />
              ) : (
                <div className="w-full h-48 sm:h-72 lg:h-88 flex items-center justify-center">
                  <div className="w-40 h-40 sm:w-56 sm:h-56 rounded-full border border-primary/40 bg-gradient-to-br from-deep-violet/60 via-surface-glass to-surface flex items-center justify-center shadow-2xl">
                    <BrainCircuit className="w-16 h-16 sm:w-24 sm:h-24 text-secondary/85" />
                  </div>
                </div>
              )}
            </div>
          </div>

          {recentLogs.length > 0 && (
            <div className="border-t border-outline/60 pt-3 flex flex-col gap-1">
              {recentLogs.map((entry) => (
                <p key={entry.id} className="font-mono text-[11px] text-on-surface-muted truncate">
                  <span className="text-primary">[{entry.stage}]</span> {entry.message}
                </p>
              ))}
            </div>
          )}
        </section>

        {/* Right Column: Research Snapshot + Key Insights */}
        <div className="xl:col-span-5 flex flex-col gap-4 sm:gap-5">
          {/* Research Snapshot (computed strictly from retrieved/analyzed entities) */}
          <section className="glass-panel rounded-xl border border-primary/25 bg-surface-glass/55 backdrop-blur-xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-3.5 sm:mb-4">
              <div className="flex items-center gap-2.5">
                <Compass className="w-5 h-5 text-secondary shrink-0" />
                <h2 className="font-headline text-[24px] sm:text-[28px] leading-[1.2] font-semibold text-on-surface">
                  Research Snapshot
                </h2>
              </div>
              <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                {session.papersRetrievedCount} retrieved
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 sm:gap-x-6 gap-y-4">
              <div className="flex items-start gap-2.5 sm:gap-3">
                <FileText className="w-5 h-5 sm:w-6 sm:h-6 text-primary mt-1 shrink-0" />
                <div>
                  <span className="block font-display text-[30px] sm:text-[38px] font-semibold text-on-surface tabular-nums leading-none">
                    {session.papers.length}
                  </span>
                  <span className="block font-body text-[12.5px] sm:text-[13px] text-on-surface-muted mt-1">
                    Papers Analyzed
                  </span>
                </div>
              </div>
              <div className="flex items-start gap-2.5 sm:gap-3">
                <Layers className="w-5 h-5 sm:w-6 sm:h-6 text-primary mt-1 shrink-0" />
                <div>
                  <span className="block font-display text-[30px] sm:text-[38px] font-semibold text-on-surface tabular-nums leading-none">
                    {session.keyThemes.length}
                  </span>
                  <span className="block font-body text-[12.5px] sm:text-[13px] text-on-surface-muted mt-1">
                    Key Themes
                  </span>
                </div>
              </div>
              <div className="flex items-start gap-2.5 sm:gap-3">
                <Network className="w-5 h-5 sm:w-6 sm:h-6 text-primary mt-1 shrink-0" />
                <div>
                  <span className="block font-display text-[30px] sm:text-[38px] font-semibold text-on-surface tabular-nums leading-none">
                    {session.gaps.length}
                  </span>
                  <span className="block font-body text-[12.5px] sm:text-[13px] text-on-surface-muted mt-1">
                    Research Gaps
                  </span>
                </div>
              </div>
              <div className="flex items-start gap-2.5 sm:gap-3">
                <Lightbulb className="w-5 h-5 sm:w-6 sm:h-6 text-secondary mt-1 shrink-0" />
                <div>
                  <span className="block font-display text-[30px] sm:text-[38px] font-semibold text-on-surface tabular-nums leading-none">
                    {session.hypotheses.length}
                  </span>
                  <span className="block font-body text-[12.5px] sm:text-[13px] text-on-surface-muted mt-1">
                    New Hypotheses
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Key Insights with Evidence Traceability */}
          <section className="glass-panel rounded-xl border border-primary/25 bg-surface-glass/55 backdrop-blur-xl p-4 sm:p-5 flex-1">
            <div className="flex items-center gap-2.5 mb-3 sm:mb-3.5">
              <Crosshair className="w-5 h-5 text-secondary shrink-0" />
              <h2 className="font-headline text-[24px] sm:text-[28px] leading-[1.2] font-semibold text-on-surface">
                Key Insights
              </h2>
            </div>
            {session.insights.length === 0 ? (
              <p className="font-body text-[13px] text-on-surface-muted">
                {isRunning
                  ? 'Extracting evidence-linked insights from retrieved abstracts...'
                  : 'No insights synthesized yet for this query.'}
              </p>
            ) : (
              <ul className="flex flex-col gap-3">
                {session.insights.map((insight) => (
                  <li key={insight.id} className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5">
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-on-surface/80 mt-2 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="font-body text-[14px] text-on-surface/90 leading-snug">
                        {insight.text}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onInspectEvidence({
                          title: insight.text,
                          kind: 'insight',
                          explanation: insight.evidenceSummary,
                          paperIds: insight.paperIds,
                        })
                      }
                      title="View supporting papers and source excerpts"
                      className="inline-flex items-center gap-1 rounded-full border border-outline bg-surface-secondary/75 px-2.5 py-0.5 font-label text-[11px] text-primary hover:border-primary/60 shrink-0"
                    >
                      <FileSearch className="w-3 h-3" />
                      <span>Evidence</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Bottom Wide Complete Research Report Card (Full report integrated directly; no redundant View Full Report button) */}
      <section
        aria-label="Research Report"
        className="glass-panel rounded-xl border border-primary/25 bg-surface-glass/55 backdrop-blur-xl p-4 sm:p-6"
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4">
          <div className="flex items-start gap-3 min-w-0">
            <FileText className="w-6 h-6 text-secondary mt-0.5 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-headline text-[24px] sm:text-[28px] font-semibold text-on-surface leading-tight">
                Research Report
              </h2>
              <p className="font-body text-[14px] text-on-surface/85 mt-0.5 text-pretty">
                {reportTitle}
              </p>
              {report?.subtitle && (
                <p className="font-body text-[12px] text-on-surface-muted mt-1">
                  {report.subtitle}
                </p>
              )}
            </div>
          </div>

          {/* Unified Export & Citation Controls */}
          {hasLoadedSession && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyCitations}
                disabled={session.papers.length === 0}
                className="inline-flex items-center gap-1.5 rounded-full border border-outline bg-surface-secondary/80 px-3.5 py-2 font-label text-[12px] font-medium text-on-surface hover:border-primary/60 disabled:opacity-45 transition-colors whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5 text-primary" />
                <span>Copy Citations</span>
              </button>

              <DownloadReportMenu
                session={session}
                citationFormat={settings.citationFormat}
                onNotify={onNotify}
              />

              {report && (
                <button
                  type="button"
                  onClick={onSaveReport}
                  className="inline-flex items-center gap-1.5 rounded-full border border-primary/45 bg-deep-violet/60 px-3.5 py-2 font-label text-[12px] font-medium text-on-surface hover:bg-deep-violet transition-colors whitespace-nowrap"
                >
                  <BookmarkPlus className="w-3.5 h-3.5 text-secondary" />
                  <span>Save Report</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Horizontal Tab Bar */}
        <div
          role="tablist"
          aria-label="Research report sections"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 items-center rounded-lg border border-outline/80 bg-surface-secondary/60 p-1 gap-1"
        >
          {(
            [
              { id: 'summary', label: 'Summary', icon: FileText },
              { id: 'findings', label: 'Findings', icon: BarChart3 },
              { id: 'gaps', label: `Research Gaps (${session.gaps.length})`, icon: Layers },
              { id: 'hypotheses', label: `Hypotheses (${session.hypotheses.length})`, icon: Lightbulb },
              { id: 'citations', label: `Citations (${session.papers.length})`, icon: Quote },
            ] as Array<{ id: ReportTab; label: string; icon: React.ComponentType<{ className?: string }> }>
          ).map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center justify-center gap-1.5 sm:gap-2 rounded-sm px-2 sm:px-3 py-2.5 min-h-[40px] transition-colors duration-150 min-w-0 ${
                  selected
                    ? 'bg-deep-violet/90 border border-primary/50 text-on-surface shadow-sm shadow-tertiary/20'
                    : 'border border-transparent text-on-surface-muted hover:text-on-surface'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${selected ? 'text-primary' : ''}`} />
                <span className="font-label text-[12px] sm:text-[14px] font-medium tabular-nums truncate">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Integrated Complete Report Content */}
        <div className="mt-5 text-[14px] text-on-surface-muted leading-relaxed">
          {activeTab === 'summary' && (
            <div className="flex flex-col gap-5">
              <div>
                <h3 className="font-headline text-[20px] font-semibold text-secondary mb-2">
                  Executive Summary
                </h3>
                <p className="reading-prose font-body text-[15px] text-on-surface/95 leading-relaxed max-w-5xl text-pretty">
                  {report?.executiveSummary || session.tabs.summary || session.statusMessage}
                </p>
              </div>

              {report?.objectives && (
                <div>
                  <h4 className="font-label text-[12px] uppercase tracking-wider text-primary mb-1">
                    Research Objectives
                  </h4>
                  <p className="font-body text-[14px] text-on-surface-muted max-w-5xl">
                    {report.objectives}
                  </p>
                </div>
              )}

              {report && (
                <div className="rounded-xl border border-outline/70 bg-surface-secondary/55 p-4 flex flex-col gap-3">
                  <div>
                    <h4 className="font-label text-[12px] uppercase tracking-wider text-secondary mb-1">
                      Search Methodology &amp; Coverage
                    </h4>
                    <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                      {report.searchMethodology}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
                    <div className="rounded-lg border border-outline/60 bg-surface/45 p-3">
                      <span className="font-label text-primary block mb-1">Sources Searched</span>
                      <span className="text-on-surface-muted">
                        {report.sourcesSearched.join(' · ') || 'Academic indices'}
                      </span>
                    </div>
                    <div className="rounded-lg border border-outline/60 bg-surface/45 p-3">
                      <span className="font-label text-secondary block mb-1">Queries Executed</span>
                      <span className="font-mono text-on-surface-muted break-words">
                        {report.queriesUsed.join(' | ') || session.question}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {report && (report.scientificUncertainties.length > 0 || report.limitations) && (
                <div className="rounded-xl border border-secondary/35 bg-secondary/10 p-4 flex flex-col gap-2 text-[13px]">
                  <span className="font-label text-[11px] uppercase tracking-wider text-secondary">
                    Scientific Uncertainties &amp; Evidence Limitations
                  </span>
                  {report.scientificUncertainties.length > 0 && (
                    <ul className="list-disc pl-5 flex flex-col gap-1 text-on-surface/90">
                      {report.scientificUncertainties.map((u, idx) => (
                        <li key={idx}>{u}</li>
                      ))}
                    </ul>
                  )}
                  {report.limitations && (
                    <p className="text-on-surface-muted leading-relaxed">{report.limitations}</p>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'findings' && (
            <div className="flex flex-col gap-5">
              {session.tabs.findings && (
                <p className="max-w-5xl text-pretty text-on-surface/90">{session.tabs.findings}</p>
              )}

              {report && report.literatureFindings.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {report.literatureFindings.map((item) => (
                    <article
                      key={item.id}
                      className="rounded-xl border border-outline/70 bg-surface-secondary/60 p-4 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <h3 className="font-title text-[15px] font-semibold text-on-surface mb-1.5">
                          {item.title}
                        </h3>
                        <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                          {item.summary}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onInspectEvidence({
                            title: item.title,
                            kind: 'finding',
                            explanation: item.summary,
                            paperIds: item.paperIds,
                          })
                        }
                        className="self-start inline-flex items-center gap-1 font-label text-[11px] text-primary hover:underline"
                      >
                        <FileSearch className="w-3.5 h-3.5" />
                        <span>Inspect Supporting Papers ({item.paperIds.length})</span>
                      </button>
                    </article>
                  ))}
                </div>
              ) : (
                !session.tabs.findings && (
                  <p className="text-on-surface-muted">
                    Findings will populate after evidence analysis.
                  </p>
                )
              )}

              {report?.comparativeSummary && (
                <div className="rounded-xl border border-outline/70 bg-surface-secondary/50 p-4">
                  <span className="font-label text-[11px] uppercase tracking-wider text-secondary block mb-1">
                    Comparative Synthesis
                  </span>
                  <p className="font-body text-[13px] text-on-surface/90 leading-relaxed">
                    {report.comparativeSummary}
                  </p>
                </div>
              )}
            </div>
          )}

          {activeTab === 'gaps' && (
            <div className="flex flex-col gap-4">
              {session.gaps.length > 0 && (
                <p className="rounded-lg border border-secondary/35 bg-secondary/10 px-3.5 py-2 font-body text-[12px] text-on-surface-muted">
                  <strong className="text-secondary font-medium">Scientific Scope Note:</strong>{' '}
                  Candidate research gaps represent underexplored areas within the retrieved
                  research corpus and do not claim that no relevant work exists anywhere in science.
                </p>
              )}

              {session.gaps.length === 0 ? (
                <p className="max-w-5xl text-pretty">
                  {session.tabs.gaps || 'Research gaps will populate after gap identification.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {session.gaps.map((g) => (
                    <article
                      key={g.id}
                      className="rounded-xl border border-outline/75 bg-surface-secondary/60 p-4 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-label text-[11px] text-primary uppercase">
                            {g.category}
                          </span>
                          <span className="font-mono text-[11px] text-secondary">
                            Evidence: {g.evidenceStrength}
                          </span>
                        </div>
                        <h3 className="font-title text-[15px] font-semibold text-on-surface">
                          {g.title}
                        </h3>
                        <p className="font-body text-[13px] text-on-surface-muted mt-1.5 leading-relaxed">
                          {g.description}
                        </p>
                        {g.missingEvidence && (
                          <p className="font-body text-[12px] text-on-surface/80 mt-2">
                            <strong className="text-secondary font-medium">Missing Evidence:</strong>{' '}
                            {g.missingEvidence}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline/60">
                        <span className="font-mono text-[11px] text-on-surface-muted truncate">
                          {g.supportingLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onInspectEvidence({
                              title: g.title,
                              kind: 'gap',
                              explanation: g.description,
                              paperIds: g.supportingPaperIds,
                            })
                          }
                          className="inline-flex items-center gap-1 font-label text-[11px] text-primary hover:underline shrink-0"
                        >
                          <FileSearch className="w-3.5 h-3.5" />
                          <span>Evidence</span>
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'hypotheses' && (
            <div className="flex flex-col gap-4">
              {session.hypotheses.length > 0 && (
                <p className="rounded-lg border border-secondary/35 bg-secondary/10 px-3.5 py-2 font-body text-[12px] text-on-surface-muted">
                  <strong className="text-secondary font-medium">
                    AI-Generated Unverified Scientific Proposals:
                  </strong>{' '}
                  These hypotheses are candidate proposals designed for controlled empirical testing
                  and are not established scientific discoveries.
                </p>
              )}

              {session.hypotheses.length === 0 ? (
                <p className="max-w-5xl text-pretty">
                  {session.tabs.hypotheses || 'Falsifiable hypotheses will populate after synthesis.'}
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {session.hypotheses.map((h) => (
                    <article
                      key={h.id}
                      className="rounded-xl border border-secondary/35 bg-deep-violet/30 p-4 flex flex-col gap-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-label text-[11px] text-secondary uppercase">
                          Unverified Proposal · {h.code} · {h.category}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onInspectEvidence({
                              title: h.title,
                              kind: 'hypothesis',
                              explanation: h.rationale,
                              paperIds: h.supportingPaperIds,
                              relatedGapTitle: h.relatedGapTitle || undefined,
                              suggestedExperiment: h.experiment,
                            })
                          }
                          className="inline-flex items-center gap-1 font-label text-[11px] text-primary hover:underline"
                        >
                          <FileSearch className="w-3.5 h-3.5" />
                          <span>Inspect Evidence</span>
                        </button>
                      </div>
                      <h3 className="font-title text-[15px] font-semibold text-on-surface">
                        {h.title}
                      </h3>
                      <p className="font-body text-[13px] text-on-surface/90 leading-relaxed">
                        {h.rationale}
                      </p>
                      {h.experiment && (
                        <p className="font-body text-[12px] text-on-surface-muted">
                          <strong className="text-on-surface font-medium">Proposed Validation:</strong>{' '}
                          {h.experiment}
                        </p>
                      )}
                      {h.falsificationCriteria && (
                        <p className="font-body text-[12px] text-on-surface-muted">
                          <strong className="text-secondary font-medium">
                            Falsification Criteria:
                          </strong>{' '}
                          {h.falsificationCriteria}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'citations' && (
            <div>
              {session.papers.length === 0 ? (
                <p className="font-mono text-[12px] text-on-surface-muted">
                  No retrieved citations yet.
                </p>
              ) : (
                <ol className="flex flex-col gap-3">
                  {session.papers.map((p, idx) => {
                    const safeUrl = isSafeHttpUrl(p.sourceUrl);
                    return (
                      <li
                        key={p.id}
                        className="rounded-xl border border-outline/65 bg-surface-secondary/55 hover:border-primary/45 p-3.5 flex flex-col gap-2 transition-colors"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onInspectPaper(p)}
                            className="text-left font-title text-[14px] font-semibold text-on-surface hover:text-secondary transition-colors cursor-pointer"
                          >
                            [{idx + 1}] {p.title}
                          </button>
                          <span className="font-mono text-[11px] text-success shrink-0">
                            {p.verificationStatus}
                          </span>
                        </div>
                        <p className="font-body text-[12px] text-on-surface-muted">
                          {p.authorsDisplay} ({p.year}) · {p.venue || p.source}
                          {p.arxivId ? ` · arXiv:${p.arxivId}` : ''}
                          {p.doi ? ` · DOI:${p.doi}` : ''}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 text-[12px] pt-1">
                          <button
                            type="button"
                            onClick={() => onInspectPaper(p)}
                            className="font-label text-secondary hover:underline"
                          >
                            Paper Details
                          </button>
                          {safeUrl && (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-label text-primary hover:underline"
                            >
                              <span>Original Source</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => onSavePaper(p)}
                            className="inline-flex items-center gap-1 font-label text-on-surface-muted hover:text-on-surface"
                          >
                            <BookmarkPlus className="w-3.5 h-3.5 text-secondary" />
                            <span>Save to Library</span>
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
