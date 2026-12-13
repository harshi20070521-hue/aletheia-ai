import React, { useMemo, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  FileSearch,
  Info,
  Loader2,
  Search,
} from 'lucide-react';
import type {
  AuthUser,
  EvidenceInspectionTarget,
  NavRoute,
  NotificationItem,
  ResearchGap,
  ResearchSession,
  UserSettings,
} from '../types/research';
import { PageHeader } from '../components/PageHeader';

interface ResearchGapsViewProps {
  user: AuthUser | null;
  session: ResearchSession;
  savedGapIds: string[];
  settings: UserSettings;
  notifications: NotificationItem[];
  onExploreGapHypothesis: (gap: ResearchGap) => Promise<void>;
  onSaveGap: (gap: ResearchGap) => void;
  onInspectEvidence: (target: EvidenceInspectionTarget) => void;
  onNavigate: (route: NavRoute) => void;
  onMarkAllRead: () => void;
  onOpenMobileMenu: () => void;
  onLogout: () => void;
  onSignInClick?: () => void;
  onBackToHome?: () => void;
}

export const ResearchGapsView: React.FC<ResearchGapsViewProps> = ({
  user,
  session,
  savedGapIds,
  settings,
  notifications,
  onExploreGapHypothesis,
  onSaveGap,
  onInspectEvidence,
  onNavigate,
  onMarkAllRead,
  onOpenMobileMenu,
  onLogout,
  onSignInClick,
  onBackToHome,
}) => {
  const [generatingGapId, setGeneratingGapId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [strengthFilter, setStrengthFilter] = useState('all');

  const filteredGaps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return session.gaps.filter((gap) => {
      const matchStrength =
        strengthFilter === 'all' || gap.evidenceStrength.toLowerCase() === strengthFilter;
      const matchQuery =
        !q ||
        gap.title.toLowerCase().includes(q) ||
        gap.category.toLowerCase().includes(q) ||
        gap.description.toLowerCase().includes(q) ||
        gap.missingEvidence.toLowerCase().includes(q);
      return matchStrength && matchQuery;
    });
  }, [searchQuery, session.gaps, strengthFilter]);

  const handleExplore = async (gap: ResearchGap) => {
    setGeneratingGapId(gap.id);
    try {
      await onExploreGapHypothesis(gap);
    } finally {
      setGeneratingGapId(null);
    }
  };

  return (
    <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-8 flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Research Gaps"
        subtitle={`${session.gaps.length} candidate open questions distilled from ${session.papers.length} retrieved studies.`}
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

      {/* Epistemic Notice */}
      <div className="rounded-xl border border-secondary/40 bg-surface-glass/70 backdrop-blur-md px-4 sm:px-5 py-3.5 flex items-center gap-3">
        <Info className="w-5 h-5 text-secondary shrink-0" />
        <p className="font-body text-[13px] text-on-surface-muted leading-snug">
          <strong className="text-secondary font-medium">Epistemic Distinction:</strong> Candidate
          research gaps represent under-explored territory within the retrieved corpus—never claims
          that no work exists anywhere in science.
        </p>
      </div>

      {/* Filter Bar */}
      <section
        aria-label="Filter research gaps"
        className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4"
      >
        <div className="relative flex items-center flex-1 min-w-0 w-full sm:min-w-[240px] max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 text-primary pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter gaps by topic, missing evidence, or category..."
            className="w-full rounded-full border border-outline bg-surface-secondary/90 pl-10 pr-4 py-2 text-[16px] sm:text-[13px] text-on-surface placeholder:text-on-surface-muted/60 focus:border-primary focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'high', 'moderate', 'emerging'] as const).map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => setStrengthFilter(level)}
              className={`rounded-full px-3.5 py-1.5 font-label text-[12px] font-medium capitalize transition-colors ${
                strengthFilter === level
                  ? 'bg-deep-violet border border-primary/50 text-on-surface'
                  : 'border border-outline bg-surface-secondary/70 text-on-surface-muted hover:text-on-surface'
              }`}
            >
              {level === 'all' ? 'All Strengths' : `${level} Evidence`}
            </button>
          ))}
        </div>
      </section>

      {/* Research Gap Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {filteredGaps.map((gap, idx) => {
          const isSecondary = idx % 2 === 1;
          const isBusy = generatingGapId === gap.id;
          const isSaved = savedGapIds.includes(gap.id);

          return (
            <article
              key={gap.id}
              className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-4 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5"
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span
                    className={`inline-flex items-center rounded-full bg-deep-violet px-3 py-1 font-label text-[11px] font-medium border ${
                      isSecondary
                        ? 'border-secondary/40 text-secondary'
                        : 'border-primary/40 text-primary'
                    }`}
                  >
                    {gap.category}
                  </span>
                  <span
                    className={`font-label text-[11px] font-medium tabular-nums ${
                      isSecondary ? 'text-primary' : 'text-secondary'
                    }`}
                  >
                    Evidence Strength: {gap.evidenceStrength} ({gap.supportingPaperIds.length} papers)
                  </span>
                </div>

                <h2 className="font-headline text-[20px] sm:text-[22px] leading-[1.25] font-semibold text-on-surface break-words">
                  {gap.title}
                </h2>
                <p className="font-body text-[14px] text-on-surface-muted leading-relaxed">
                  {gap.description}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="rounded-lg border border-outline/70 bg-surface-secondary/65 p-3">
                    <span className="font-label text-[11px] font-medium text-on-surface block mb-1">
                      Missing Evidence
                    </span>
                    <span className="font-body text-[13px] text-on-surface-muted leading-snug block">
                      {gap.missingEvidence}
                    </span>
                  </div>
                  <div className="rounded-lg border border-outline/70 bg-surface-secondary/65 p-3">
                    <span className="font-label text-[11px] font-medium text-secondary block mb-1">
                      Suggested Direction
                    </span>
                    <span className="font-body text-[13px] text-on-surface-muted leading-snug block">
                      {gap.potentialDirection}
                    </span>
                  </div>
                </div>

                <details className="rounded-lg border border-outline/60 bg-surface-secondary/45 px-3.5 py-2.5 group">
                  <summary className="cursor-pointer font-label text-[12px] text-on-surface-muted hover:text-on-surface flex items-center justify-between list-none">
                    <span>Why It Matters &amp; Assessment Scope</span>
                    <ChevronDown className="w-4 h-4 text-primary transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="mt-2.5 flex flex-col gap-2 text-[12px] text-on-surface-muted leading-relaxed">
                    <p>
                      <strong className="text-on-surface font-medium">Why it matters:</strong>{' '}
                      {gap.whyItMatters}
                    </p>
                    <p>
                      <strong className="text-on-surface font-medium">Existing approaches:</strong>{' '}
                      {gap.existingApproaches}
                    </p>
                    <p>
                      <strong className="text-secondary font-medium">Scope limit:</strong>{' '}
                      {gap.assessmentLimitations}
                    </p>
                  </div>
                </details>
              </div>

              <footer className="flex flex-wrap items-center justify-between pt-3 border-t border-outline/70 gap-3">
                <span className="font-mono text-[11px] text-on-surface-muted truncate">
                  Supporting: {gap.supportingLabel}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onInspectEvidence({
                        title: gap.title,
                        kind: 'gap',
                        explanation: `${gap.description} Missing: ${gap.missingEvidence}`,
                        paperIds: gap.supportingPaperIds,
                        relatedGapTitle: gap.title,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-full border border-outline bg-surface-secondary/75 px-3 py-1 font-label text-[11px] text-primary hover:border-primary/60"
                  >
                    <FileSearch className="w-3 h-3" />
                    <span>View Evidence</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSaveGap(gap)}
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 font-label text-[11px] transition-colors ${
                      isSaved
                        ? 'border-secondary/60 bg-secondary/15 text-secondary'
                        : 'border-outline bg-surface-secondary/75 text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {isSaved ? <BookmarkCheck className="w-3 h-3" /> : <BookmarkPlus className="w-3 h-3" />}
                    <span>{isSaved ? 'Saved' : 'Save Gap'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(generatingGapId)}
                    onClick={() => handleExplore(gap)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-primary/45 bg-deep-violet/60 px-3 py-1 font-label text-[11px] font-medium text-on-surface hover:bg-deep-violet disabled:opacity-50 transition-colors"
                  >
                    {isBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>{isBusy ? 'Generating...' : 'Generate Hypothesis'}</span>
                  </button>
                </div>
              </footer>
            </article>
          );
        })}
      </div>

      {filteredGaps.length === 0 && (
        <div className="rounded-xl border border-outline bg-surface-glass/60 p-8 text-center text-on-surface-muted">
          No research gaps match the current filter.
        </div>
      )}
    </div>
  );
};
