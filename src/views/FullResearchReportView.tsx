import React from 'react';
import {
  ArrowLeft,
  BookmarkPlus,
  Copy,
  ExternalLink,
  FileSearch,
  Plus,
  RefreshCw,
} from 'lucide-react';
import type {
  AcademicPaper,
  EvidenceInspectionTarget,
  NavRoute,
  ResearchSession,
  UserSettings,
} from '../types/research';
import { formatCitation } from '../utils/citations';
import { DownloadReportMenu } from '../components/DownloadReportMenu';

interface FullResearchReportViewProps {
  session: ResearchSession;
  settings: UserSettings;
  openedFrom?: 'library' | 'history' | null;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  onNewResearch?: () => void;
  onSaveReport: () => void;
  onInspectPaper?: (paper: AcademicPaper) => void;
  onInspectEvidence: (target: EvidenceInspectionTarget) => void;
  onCopySuccess: (message: string, tone?: 'success' | 'error') => void;
  onNavigate: (route: NavRoute) => void;
}

const TOC_SECTIONS = [
  { id: 'sec-summary', label: '1. Executive Summary' },
  { id: 'sec-methodology', label: '2. Search Methodology' },
  { id: 'sec-findings', label: '3. Literature Findings' },
  { id: 'sec-gaps-hypotheses', label: '4. Gaps & Unverified Proposals' },
  { id: 'sec-limitations', label: '5. Uncertainties & Limitations' },
  { id: 'sec-citations', label: '6. Verified Citations' },
];

export const FullResearchReportView: React.FC<FullResearchReportViewProps> = ({
  session,
  settings,
  openedFrom = null,
  isRefreshing = false,
  onRefresh,
  onNewResearch,
  onSaveReport,
  onInspectPaper,
  onInspectEvidence,
  onCopySuccess,
  onNavigate,
}) => {
  const report = session.report;

  const handleCopyCitations = async () => {
    if (session.papers.length === 0) {
      onCopySuccess('No citations available in current session', 'error');
      return;
    }
    const formatted = session.papers
      .map((p, idx) => formatCitation(p, settings.citationFormat, idx + 1))
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(formatted);
      onCopySuccess(
        `Copied ${session.papers.length} citations (${settings.citationFormat.toUpperCase()})`,
      );
    } catch {
      onCopySuccess('Citations prepared');
    }
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: settings.reduceMotion ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-8 flex flex-col gap-5 sm:gap-7">
      {/* Contextual Report Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 border-b border-outline/70 pb-4 sm:pb-5">
        <div className="flex flex-wrap items-center gap-3">
          {openedFrom === 'library' && (
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="inline-flex items-center gap-1.5 rounded-full border border-outline bg-surface-glass/75 px-3.5 py-1.5 font-label text-[12px] font-medium text-on-surface hover:border-primary/60 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-secondary" />
              <span>Back to Library</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="inline-flex items-center gap-1.5 font-label text-[13px] font-medium text-on-surface-muted hover:text-on-surface transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Research</span>
          </button>
          {onNewResearch && (
            <button
              type="button"
              onClick={onNewResearch}
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/45 bg-deep-violet/60 px-3.5 py-1.5 font-label text-[12px] font-medium text-on-surface hover:bg-deep-violet transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-secondary" />
              <span>New Research</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label="Refresh saved report from database"
              title="Refresh saved report"
              className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-outline bg-surface-glass/75 text-on-surface-muted hover:text-on-surface hover:border-primary/60 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-secondary' : ''}`} />
            </button>
          )}

          <button
            type="button"
            onClick={handleCopyCitations}
            className="inline-flex items-center gap-1.5 rounded-full border border-outline bg-surface-glass/75 px-3.5 py-2 font-label text-[12px] font-medium text-on-surface hover:border-primary/60 whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5 text-primary" />
            <span>Copy Citations</span>
          </button>

          <DownloadReportMenu
            session={session}
            citationFormat={settings.citationFormat}
            onNotify={onCopySuccess}
          />

          {report && (
            <button
              type="button"
              onClick={onSaveReport}
              className="inline-flex items-center gap-1.5 rounded-full border border-secondary/75 bg-surface-secondary/80 px-4 py-2 font-label text-[12px] font-medium text-secondary hover:bg-secondary/15 whitespace-nowrap"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>Save Report</span>
            </button>
          )}
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Table of Contents */}
        <aside className="lg:col-span-3 rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-4 lg:sticky lg:top-6 print:hidden">
          <span className="font-label text-[11px] font-medium uppercase tracking-wider text-secondary block mb-3">
            Table of Contents
          </span>
          <nav aria-label="Report sections" className="flex flex-col gap-1.5">
            {TOC_SECTIONS.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => scrollToSection(sec.id)}
                className="text-left font-body text-[13px] text-on-surface-muted hover:text-on-surface py-1 px-2 rounded-lg hover:bg-surface-secondary/70 transition-colors"
              >
                {sec.label}
              </button>
            ))}
          </nav>
        </aside>

        {/* Publication-Grade Manuscript */}
        <article className="lg:col-span-9 rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-4 sm:p-7 lg:p-10 flex flex-col gap-6 sm:gap-8">
          <header className="border-b border-outline/70 pb-5 sm:pb-7">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="font-label text-[12px] font-medium text-secondary">
                {report?.subtitle || 'Autonomous Research Synthesis'}
              </span>
              <span className="font-mono text-[11px] text-on-surface-muted">
                · {session.isDemo ? 'Demonstration Mode' : 'Live Research Session'}
              </span>
            </div>
            <h1 className="font-display text-[26px] sm:text-[32px] lg:text-[46px] leading-[1.14] sm:leading-[1.12] tracking-[-0.5px] font-semibold text-on-surface text-balance break-words">
              {report?.title || session.question}
            </h1>
            <p className="font-body text-[13px] text-on-surface-muted mt-3 tabular-nums">
              {session.papersRetrievedCount} retrieved records · {session.papers.length} analyzed ·{' '}
              {session.gaps.length} candidate gaps · {session.hypotheses.length} unverified proposals
            </p>
          </header>

          <section id="sec-summary" className="flex flex-col gap-3 scroll-mt-6">
            <h2 className="font-headline text-[22px] sm:text-[26px] font-semibold text-secondary">
              1. Executive Summary
            </h2>
            <p className="reading-prose font-body text-[15px] sm:text-[16px] text-on-surface leading-relaxed max-w-prose text-pretty">
              {report?.executiveSummary || session.tabs.summary}
            </p>
          </section>

          <section id="sec-methodology" className="flex flex-col gap-3 scroll-mt-6">
            <h2 className="font-headline text-[22px] sm:text-[26px] font-semibold text-secondary">
              2. Search Methodology &amp; Coverage
            </h2>
            <p className="reading-prose font-body text-[14px] text-on-surface-muted leading-relaxed max-w-prose text-pretty">
              {report?.searchMethodology || 'Multi-source retrieval and citation verification.'}
            </p>
            {report && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12px]">
                <div className="rounded-lg border border-outline/70 bg-surface-secondary/65 p-3.5">
                  <span className="font-label text-primary block mb-1">Sources Searched</span>
                  <span className="text-on-surface-muted break-words">
                    {report.sourcesSearched.join(' · ') || 'Academic indices'}
                  </span>
                </div>
                <div className="rounded-lg border border-outline/70 bg-surface-secondary/65 p-3.5">
                  <span className="font-label text-secondary block mb-1">Queries Executed</span>
                  <span className="font-mono text-on-surface-muted break-words">
                    {report.queriesUsed.join(' | ')}
                  </span>
                </div>
              </div>
            )}
          </section>

          <section id="sec-findings" className="flex flex-col gap-3 scroll-mt-6">
            <h2 className="font-headline text-[22px] sm:text-[26px] font-semibold text-secondary">
              3. Literature Review &amp; Comparative Findings
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(report?.literatureFindings || []).map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-outline/70 bg-surface-secondary/65 p-5 flex flex-col justify-between gap-3"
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
                    <FileSearch className="w-3 h-3" />
                    <span>Inspect Supporting Papers ({item.paperIds.length})</span>
                  </button>
                </div>
              ))}
            </div>
            {report?.comparativeSummary && (
              <p className="font-body text-[14px] text-on-surface-muted leading-relaxed mt-2">
                {report.comparativeSummary}
              </p>
            )}
          </section>

          <section id="sec-gaps-hypotheses" className="flex flex-col gap-3 scroll-mt-6">
            <h2 className="font-headline text-[22px] sm:text-[26px] font-semibold text-secondary">
              4. Candidate Research Gaps &amp; Unverified Proposals
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {session.gaps.map((g) => (
                <div key={g.id} className="rounded-lg border border-outline/70 bg-surface-secondary/60 p-4">
                  <span className="font-label text-[11px] text-primary">{g.category}</span>
                  <h3 className="font-title text-[14px] font-semibold text-on-surface mt-0.5">{g.title}</h3>
                  <p className="font-body text-[12px] text-on-surface-muted mt-1">{g.description}</p>
                </div>
              ))}
            </div>
            {session.hypotheses.length > 0 && (
              <div className="flex flex-col gap-2 mt-2">
                {session.hypotheses.map((h) => (
                  <div key={h.id} className="rounded-lg border border-secondary/35 bg-deep-violet/30 p-4">
                    <span className="font-label text-[11px] text-secondary">
                      Unverified Proposal · {h.code}
                    </span>
                    <h3 className="font-title text-[14px] font-semibold text-on-surface mt-0.5">{h.title}</h3>
                    <p className="font-body text-[12px] text-on-surface-muted mt-1">{h.experiment}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section id="sec-limitations" className="flex flex-col gap-3 scroll-mt-6">
            <h2 className="font-headline text-[22px] sm:text-[26px] font-semibold text-secondary">
              5. Scientific Uncertainties &amp; Limitations
            </h2>
            {report?.scientificUncertainties && report.scientificUncertainties.length > 0 && (
              <ul className="list-disc pl-5 flex flex-col gap-1 text-[13px] text-on-surface-muted">
                {report.scientificUncertainties.map((u, idx) => (
                  <li key={idx}>{u}</li>
                ))}
              </ul>
            )}
            <p className="reading-prose font-body text-[14px] text-on-surface-muted leading-relaxed max-w-prose">
              {report?.limitations ||
                'Evaluated primarily on retrieved abstracts and citation metadata.'}
            </p>
          </section>

          <section id="sec-citations" className="border-t border-outline/70 pt-6 flex flex-col gap-3 scroll-mt-6">
            <h2 className="font-headline text-[20px] sm:text-[22px] font-semibold text-on-surface">
              6. Verified Citations ({session.papers.length})
            </h2>
            <ol className="flex flex-col gap-3 font-mono text-[12px] text-on-surface-muted leading-relaxed">
              {session.papers.map((p, idx) => (
                <li
                  key={p.id}
                  className="rounded-lg border border-outline/60 bg-surface-secondary/50 p-3 flex flex-col gap-1.5 break-words"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {onInspectPaper ? (
                      <button
                        type="button"
                        onClick={() => onInspectPaper(p)}
                        className="text-left text-on-surface hover:text-primary transition-colors break-words"
                      >
                        [{idx + 1}] {p.authorsDisplay} ({p.year}). {p.title}.
                      </button>
                    ) : (
                      <span className="text-on-surface break-words">
                        [{idx + 1}] {p.authorsDisplay} ({p.year}). {p.title}.
                      </span>
                    )}
                    <span className="text-success text-[11px]">{p.verificationStatus}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] break-all">
                    <span>{p.venue || p.source}</span>
                    {p.arxivId && <span>arXiv:{p.arxivId}</span>}
                    {p.doi && <span>DOI:{p.doi}</span>}
                    <a
                      href={p.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      <span>Source Link</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        onInspectEvidence({
                          title: p.title,
                          kind: 'paper',
                          explanation: p.mainFindings || p.abstract || 'Retrieved academic record.',
                          paperIds: [p.id],
                        })
                      }
                      className="text-secondary hover:underline"
                    >
                      Inspect Excerpt
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </article>
      </div>
    </div>
  );
};
