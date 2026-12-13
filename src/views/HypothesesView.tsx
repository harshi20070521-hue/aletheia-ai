import React, { useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  BookmarkPlus,
  Download,
  FileSearch,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type {
  AuthUser,
  EvidenceInspectionTarget,
  HypothesisItem,
  NavRoute,
  NotificationItem,
  ResearchSession,
  UserSettings,
} from '../types/research';
import { PageHeader } from '../components/PageHeader';
import { downloadTextFile, generateHypothesisMarkdown } from '../utils/citations';

interface HypothesesViewProps {
  user: AuthUser | null;
  session: ResearchSession;
  savedHypothesisIds: string[];
  settings: UserSettings;
  notifications: NotificationItem[];
  onToggleSaveHypothesis: (hypothesis: HypothesisItem) => void;
  onGenerateHypothesis: () => Promise<void>;
  onInspectEvidence: (target: EvidenceInspectionTarget) => void;
  onCopySuccess: (message: string) => void;
  onNavigate: (route: NavRoute) => void;
  onMarkAllRead: () => void;
  onOpenMobileMenu: () => void;
  onLogout: () => void;
  onSignInClick?: () => void;
  onBackToHome?: () => void;
}

export const HypothesesView: React.FC<HypothesesViewProps> = ({
  user,
  session,
  savedHypothesisIds,
  settings,
  notifications,
  onToggleSaveHypothesis,
  onGenerateHypothesis,
  onInspectEvidence,
  onCopySuccess,
  onNavigate,
  onMarkAllRead,
  onOpenMobileMenu,
  onLogout,
  onSignInClick,
  onBackToHome,
}) => {
  const [isGenerating, setIsGenerating] = useState(false);

  const handleGenerate = async () => {
    setIsGenerating(true);
    try {
      await onGenerateHypothesis();
    } finally {
      setIsGenerating(false);
    }
  };

  const handleExportHypothesis = (hyp: HypothesisItem) => {
    const md = generateHypothesisMarkdown(hyp);
    downloadTextFile(`aletheia-${hyp.code.toLowerCase()}.md`, md, 'text/markdown;charset=utf-8');
    onCopySuccess(`Exported ${hyp.code} proposal as Markdown`);
  };

  return (
    <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-8 flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Hypotheses"
        subtitle="Falsifiable scientific proposals derived from retrieved evidence, methodological tensions, and identified gaps."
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

      {/* Epistemic Disclaimer Banner + Generate Alternative */}
      <div className="rounded-xl border border-secondary/45 bg-deep-violet/45 backdrop-blur-md px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-secondary mt-0.5 shrink-0" />
          <p className="font-body text-[13px] text-on-surface leading-snug">
            <strong className="text-secondary font-medium">Unverified Research Proposals:</strong>{' '}
            Proposals below are AI-generated candidates designed for controlled empirical testing—they
            are not established scientific discoveries.
          </p>
        </div>

        <button
          type="button"
          disabled={isGenerating}
          onClick={handleGenerate}
          className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-2 rounded-full border border-primary/50 bg-surface-secondary/80 px-4 py-2 font-label text-[12px] font-medium text-on-surface hover:border-primary hover:bg-deep-violet/80 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
        >
          {isGenerating ? (
            <Loader2 className="w-3.5 h-3.5 text-primary animate-spin" />
          ) : (
            <Sparkles className="w-3.5 h-3.5 text-secondary" />
          )}
          <span>{isGenerating ? 'Synthesizing...' : 'Generate Alternative Hypothesis'}</span>
        </button>
      </div>

      {/* Hypothesis Cards */}
      {session.hypotheses.length === 0 ? (
        <div className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-8 text-center flex flex-col items-center gap-3">
          <p className="font-headline text-[22px] font-semibold text-on-surface">
            No hypotheses synthesized yet
          </p>
          <p className="font-body text-[13px] text-on-surface-muted max-w-md">
            Generate a new falsifiable proposal grounded in the retrieved papers, or run a full research inquiry from the dashboard.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {session.hypotheses.map((hyp) => {
            const isSaved = savedHypothesisIds.includes(hyp.id);

            return (
              <article
                key={hyp.id}
                className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-4 sm:p-6 flex flex-col gap-4 sm:gap-5"
              >
                <header className="flex flex-wrap items-start justify-between gap-3.5 sm:gap-4 border-b border-outline/70 pb-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <span
                        role="status"
                        className="inline-flex items-center gap-1.5 rounded-full bg-secondary/15 border border-secondary/40 px-3 py-1 text-secondary font-label text-[11px] sm:text-[12px] font-medium"
                      >
                        AI-Generated Unverified Proposal · {hyp.code}
                      </span>
                      <span className="font-label text-[12px] font-medium text-primary">
                        {hyp.category}
                      </span>
                      {hyp.relatedGapTitle && (
                        <span className="font-body text-[12px] text-on-surface-muted">
                          Addresses: {hyp.relatedGapTitle}
                        </span>
                      )}
                    </div>
                    <h2 className="font-headline text-[22px] sm:text-[26px] lg:text-[28px] leading-[1.2] font-semibold text-on-surface break-words">
                      {hyp.title}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onInspectEvidence({
                          title: `${hyp.code}: ${hyp.title}`,
                          kind: 'hypothesis',
                          explanation: hyp.rationale,
                          paperIds: hyp.supportingPaperIds,
                          relatedGapTitle: hyp.relatedGapTitle,
                          suggestedExperiment: hyp.experiment,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-full border border-outline bg-surface-secondary/80 px-3.5 py-2 font-label text-[12px] font-medium text-primary hover:border-primary/60"
                    >
                      <FileSearch className="w-3.5 h-3.5" />
                      <span>View Evidence</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleExportHypothesis(hyp)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-outline bg-surface-secondary/80 px-3.5 py-2 font-label text-[12px] font-medium text-on-surface hover:border-primary/60"
                    >
                      <Download className="w-3.5 h-3.5 text-secondary" />
                      <span>Export</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleSaveHypothesis(hyp)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 font-label text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                        isSaved
                          ? 'border-secondary/60 bg-secondary/15 text-secondary'
                          : 'border-outline bg-surface-secondary/80 text-on-surface hover:border-primary/60'
                      }`}
                    >
                      {isSaved ? <BookmarkCheck className="w-4 h-4" /> : <BookmarkPlus className="w-4 h-4" />}
                      <span>{isSaved ? 'Saved' : 'Save Hypothesis'}</span>
                    </button>
                  </div>
                </header>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="rounded-lg border border-outline/70 bg-surface-secondary/65 p-4">
                    <h3 className="font-label text-[12px] font-medium text-primary mb-1.5">
                      Scientific Rationale
                    </h3>
                    <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                      {hyp.rationale}
                    </p>
                  </div>
                  <div className="rounded-lg border border-outline/70 bg-surface-secondary/65 p-4">
                    <h3 className="font-label text-[12px] font-medium text-on-surface mb-1.5">
                      Supporting Literature
                    </h3>
                    <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                      {hyp.supportingResearch}
                    </p>
                  </div>
                  <div className="rounded-lg border border-outline/70 bg-surface-secondary/65 p-4">
                    <h3 className="font-label text-[12px] font-medium text-error mb-1.5">
                      Counter-Evidence &amp; Risks
                    </h3>
                    <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                      {hyp.contradictoryEvidence || 'No direct contradiction logged in retrieved set.'}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border border-primary/30 bg-deep-violet/35 p-4 flex flex-col gap-3">
                  <div>
                    <h3 className="font-label text-[12px] font-medium text-secondary mb-1">
                      Suggested Experimental Design
                    </h3>
                    <p className="font-body text-[13px] text-on-surface leading-relaxed">
                      {hyp.experiment}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-outline/50 text-[12px]">
                    <div>
                      <span className="font-label text-primary block">Independent Variables</span>
                      <span className="text-on-surface-muted">{hyp.independentVariables}</span>
                    </div>
                    <div>
                      <span className="font-label text-primary block">Dependent Variables</span>
                      <span className="text-on-surface-muted">{hyp.dependentVariables}</span>
                    </div>
                    <div>
                      <span className="font-label text-secondary block">Evaluation Metrics</span>
                      <span className="text-on-surface-muted">{hyp.evaluationMetrics}</span>
                    </div>
                    <div>
                      <span className="font-label text-error block">Falsification Criteria</span>
                      <span className="text-on-surface-muted">{hyp.falsificationCriteria}</span>
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border border-outline/70 bg-surface-secondary/50 p-3.5 text-[12px] text-on-surface-muted">
                  <strong className="text-on-surface font-medium">Expected Observations &amp; Limitations:</strong>{' '}
                  {hyp.expectedObservations} · Limitations: {hyp.limitations}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
