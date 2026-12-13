import React, { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FileSearch,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AcademicPaper,
  AuthUser,
  EvidenceInspectionTarget,
  NavRoute,
  NotificationItem,
  ResearchSession,
  UserSettings,
} from '../types/research';
import { PageHeader } from '../components/PageHeader';

interface CompareStudiesViewProps {
  user: AuthUser | null;
  session: ResearchSession;
  libraryPapers: AcademicPaper[];
  selectedPaperIds: string[];
  settings: UserSettings;
  notifications: NotificationItem[];
  onToggleComparePaper: (paperId: string) => void;
  onClearComparePapers: () => void;
  onResetDefaultCompare: () => void;
  onSavePaper: (paper: AcademicPaper) => void;
  onInspectEvidence: (target: EvidenceInspectionTarget) => void;
  onNavigate: (route: NavRoute) => void;
  onMarkAllRead: () => void;
  onOpenMobileMenu: () => void;
  onLogout: () => void;
  onSignInClick?: () => void;
  onBackToHome?: () => void;
}

export const CompareStudiesView: React.FC<CompareStudiesViewProps> = ({
  user,
  session,
  libraryPapers,
  selectedPaperIds,
  settings,
  notifications,
  onToggleComparePaper,
  onClearComparePapers,
  onResetDefaultCompare,
  onSavePaper,
  onInspectEvidence,
  onNavigate,
  onMarkAllRead,
  onOpenMobileMenu,
  onLogout,
  onSignInClick,
  onBackToHome,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('all');

  const allPapers = useMemo(() => {
    const merged = [...session.papers];
    libraryPapers.forEach((lp) => {
      if (!merged.some((p) => p.id === lp.id)) {
        merged.push(lp);
      }
    });
    return merged;
  }, [libraryPapers, session.papers]);

  const availableYears = useMemo(
    () => Array.from(new Set(allPapers.map((p) => p.year))).sort((a, b) => b.localeCompare(a)),
    [allPapers],
  );

  const filteredPickerPapers = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return allPapers.filter((p) => {
      const matchSource = sourceFilter === 'all' || p.source === sourceFilter;
      const matchYear = yearFilter === 'all' || p.year === yearFilter;
      const matchText =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.authorsDisplay.toLowerCase().includes(q) ||
        (p.venue || '').toLowerCase().includes(q);
      return matchSource && matchYear && matchText;
    });
  }, [allPapers, filterText, sourceFilter, yearFilter]);

  const displayPapers = selectedPaperIds
    .map((id) => allPapers.find((p) => p.id === id))
    .filter((p): p is AcademicPaper => Boolean(p));

  const contradictions = session.comparative?.contradictions || [];

  return (
    <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-8 flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Compare Studies"
        subtitle="Side-by-side methodological synthesis across retrieved studies, agreements, limitations, and contradictions."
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

      {/* Study Selector Bar */}
      <section
        aria-label="Selected studies"
        className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-4 sm:p-5 flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-label text-[12px] font-medium text-on-surface-muted mr-1 tabular-nums">
              Selected Studies ({displayPapers.length}/4):
            </span>
            {displayPapers.map((paper, idx) => (
              <button
                key={paper.id}
                type="button"
                onClick={() => onToggleComparePaper(paper.id)}
                title="Remove from comparison"
                className={`inline-flex items-center gap-2 rounded-full bg-deep-violet/80 px-3.5 py-1.5 font-label text-[12px] font-medium text-on-surface border transition-colors ${
                  idx === 2 ? 'border-secondary/50' : 'border-primary/50'
                } hover:border-error/60`}
              >
                <span>{paper.shortLabel}</span>
                <X className={`w-3.5 h-3.5 ${idx === 2 ? 'text-secondary' : 'text-primary'}`} />
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {selectedPaperIds.length > 0 && (
              <button
                type="button"
                onClick={onClearComparePapers}
                className="inline-flex items-center gap-1.5 rounded-full border border-outline bg-surface-secondary/80 px-3.5 py-2 font-label text-[12px] text-on-surface-muted hover:text-on-surface"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPickerOpen((prev) => !prev)}
              className="inline-flex items-center gap-2 rounded-full border border-primary/45 bg-surface-secondary/80 px-4 py-2 font-label text-[12px] font-medium text-on-surface hover:border-primary transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-primary" />
              <span>{pickerOpen ? 'Hide Paper Picker' : `Select Papers (${allPapers.length})`}</span>
            </button>
          </div>
        </div>

        {pickerOpen && (
          <div className="pt-3 border-t border-outline/70 flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex items-center flex-1 min-w-0 w-full sm:min-w-[220px]">
                <Search className="w-4 h-4 absolute left-3 text-primary pointer-events-none" />
                <input
                  type="search"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Search papers by title, author, or venue..."
                  className="w-full rounded-full border border-outline bg-surface-secondary/90 pl-9 pr-4 py-1.5 text-[16px] sm:text-[13px] text-on-surface"
                />
              </div>
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                aria-label="Filter by source"
                className="rounded-lg border border-outline bg-surface-secondary/90 px-3 py-1.5 text-[12px] text-on-surface"
              >
                <option value="all">All Sources</option>
                <option value="arxiv">arXiv</option>
                <option value="openalex">OpenAlex</option>
                <option value="semanticScholar">Semantic Scholar</option>
                <option value="crossref">Crossref</option>
                <option value="demo">Demo</option>
              </select>
              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                aria-label="Filter by year"
                className="rounded-lg border border-outline bg-surface-secondary/90 px-3 py-1.5 text-[12px] text-on-surface"
              >
                <option value="all">All Years</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
              {filteredPickerPapers.map((p) => {
                const selected = displayPapers.some((d) => d.id === p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onToggleComparePaper(p.id)}
                    className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                      selected
                        ? 'border-primary/60 bg-deep-violet/60 text-on-surface'
                        : 'border-outline/70 bg-surface-secondary/60 text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="block font-title text-[13px] font-semibold truncate">
                        {p.title}
                      </span>
                      <span className="block font-body text-[12px] text-on-surface-muted truncate">
                        {p.shortLabel} · {p.source} · {p.verificationStatus}
                      </span>
                    </div>
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 ${selected ? 'text-primary' : 'text-outline'}`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Shared Findings & Methodological Differences Summary */}
      {session.comparative && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-5 flex flex-col gap-2.5">
            <h2 className="font-headline text-[22px] font-semibold text-secondary">
              Shared Findings &amp; Agreement
            </h2>
            {session.comparative.sharedFindings.map((item, idx) => (
              <div key={idx} className="flex items-start justify-between gap-2 text-[13px] text-on-surface-muted">
                <p className="leading-relaxed text-on-surface">{item.summary}</p>
                <button
                  type="button"
                  onClick={() =>
                    onInspectEvidence({
                      title: 'Shared Finding',
                      kind: 'comparison',
                      explanation: item.summary,
                      paperIds: item.paperIds,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-full border border-outline px-2.5 py-0.5 font-label text-[11px] text-primary shrink-0"
                >
                  <FileSearch className="w-3 h-3" />
                  <span>Evidence</span>
                </button>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-5 flex flex-col gap-2.5">
            <h2 className="font-headline text-[22px] font-semibold text-primary">
              Methodological Differences &amp; Uncertainty
            </h2>
            {session.comparative.methodologicalDifferences.map((item, idx) => (
              <p key={idx} className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                {item.summary}
              </p>
            ))}
            {session.comparative.areasOfUncertainty[0] && (
              <p className="font-body text-[12px] text-secondary/90 border-t border-outline/60 pt-2">
                Open Uncertainty: {session.comparative.areasOfUncertainty[0]}
              </p>
            )}
          </div>
        </section>
      )}

      {/* Structured Comparison Table */}
      {displayPapers.length === 0 ? (
        <section className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-8 text-center flex flex-col items-center gap-3">
          <p className="font-headline text-[22px] font-semibold text-on-surface">
            No studies currently selected for comparison
          </p>
          <p className="font-body text-[13px] text-on-surface-muted max-w-md">
            Choose up to 4 studies using Select Papers above, or restore the top 3 ranked studies from the active research session.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 mt-1">
            <button
              type="button"
              onClick={onResetDefaultCompare}
              className="rounded-full border border-primary/50 bg-deep-violet/70 px-4 py-2 font-label text-[12px] font-medium text-on-surface hover:bg-deep-violet transition-colors"
            >
              Load Top 3 Studies
            </button>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="rounded-full border border-outline bg-surface-secondary/80 px-4 py-2 font-label text-[12px] font-medium text-on-surface-muted hover:text-on-surface transition-colors"
            >
              Open Paper Picker
            </button>
          </div>
        </section>
      ) : (
      <section
        aria-label="Comparison matrix"
        className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md overflow-hidden"
      >
        <div className="sm:hidden px-3.5 py-2 border-b border-outline/70 bg-surface-secondary/60 font-label text-[11px] text-on-surface-muted">
          Swipe horizontally to compare studies side by side
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-outline bg-surface-secondary/80">
                <th className="p-3 sm:p-5 font-label text-[12px] font-medium text-secondary w-28 sm:w-48">
                  Dimension
                </th>
                {displayPapers.map((paper) => (
                  <th
                    key={paper.id}
                    className="p-3 sm:p-5 font-title text-[14px] sm:text-[15px] font-semibold text-on-surface min-w-[200px] sm:min-w-[235px]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span>{paper.title}</span>
                    </div>
                    <span className="block font-body text-[12px] text-on-surface-muted font-normal mt-1">
                      {paper.shortLabel} · {paper.venue || paper.source}
                    </span>
                    <div className="flex items-center gap-2.5 mt-2">
                      <a
                        href={paper.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-label text-[11px] text-primary hover:underline font-normal"
                      >
                        <span>Original Paper</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => onSavePaper(paper)}
                        className="inline-flex items-center gap-1 font-label text-[11px] text-secondary hover:underline font-normal"
                      >
                        <BookmarkPlus className="w-3 h-3" />
                        <span>Save</span>
                      </button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-outline/70 font-body text-[13px] sm:text-[14px] text-on-surface-muted">
              <tr>
                <th scope="row" className="p-3 sm:p-5 font-label text-[12px] font-medium text-on-surface align-top">
                  Research Objective
                </th>
                {displayPapers.map((paper) => (
                  <td key={paper.id} className="p-3 sm:p-5 align-top leading-relaxed">
                    {paper.researchObjective || 'Not reported in retrieved abstract'}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row" className="p-3 sm:p-5 font-label text-[12px] font-medium text-on-surface align-top">
                  Methodology
                </th>
                {displayPapers.map((paper) => (
                  <td key={paper.id} className="p-3 sm:p-5 align-top leading-relaxed">
                    {paper.methodology || 'Not reported in retrieved abstract'}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row" className="p-3 sm:p-5 font-label text-[12px] font-medium text-on-surface align-top">
                  Datasets &amp; Scope
                </th>
                {displayPapers.map((paper) => (
                  <td key={paper.id} className="p-3 sm:p-5 align-top font-mono text-[12px] leading-relaxed">
                    {paper.datasets || 'Not reported in abstract'}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row" className="p-3 sm:p-5 font-label text-[12px] font-medium text-on-surface align-top">
                  Main Findings
                </th>
                {displayPapers.map((paper) => (
                  <td key={paper.id} className="p-3 sm:p-5 align-top text-on-surface leading-relaxed">
                    {paper.mainFindings || paper.abstract || 'Metadata-only record'}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row" className="p-3 sm:p-5 font-label text-[12px] font-medium text-on-surface align-top">
                  Limitations
                </th>
                {displayPapers.map((paper) => (
                  <td key={paper.id} className="p-3 sm:p-5 align-top leading-relaxed">
                    {paper.limitations || 'Not explicitly detailed in abstract'}
                  </td>
                ))}
              </tr>
              {contradictions.length > 0 && (
                <tr>
                  <th scope="row" className="p-3 sm:p-5 font-label text-[12px] font-medium text-secondary align-top">
                    Contradictions &amp; Tensions
                  </th>
                  <td className="p-3 sm:p-5 align-top" colSpan={displayPapers.length}>
                    <div className="flex flex-col gap-3">
                      {contradictions.map((c, i) => (
                        <div
                          key={i}
                          className="rounded-lg border border-secondary/35 bg-surface-secondary/75 p-3.5 sm:p-4 text-on-surface"
                        >
                          <span className="font-label text-[12px] font-medium text-secondary block mb-1">
                            {c.title}
                          </span>
                          <p className="text-[13px] leading-relaxed">{c.description}</p>
                          <p className="text-[12px] text-on-surface-muted mt-1.5">
                            Distinction: {c.distinctionNote}
                          </p>
                        </div>
                      ))}
                    </div>
                  </td>
                </tr>
              )}
              <tr>
                <th scope="row" className="p-3 sm:p-5 font-label text-[12px] font-medium text-on-surface align-top">
                  Verification &amp; Citations
                </th>
                {displayPapers.map((paper) => (
                  <td key={paper.id} className="p-3 sm:p-5 align-top font-mono text-[12px] tabular-nums">
                    <div>{paper.verificationStatus}</div>
                    <div className="text-on-surface-muted mt-1">
                      {paper.arxivId
                        ? `arXiv:${paper.arxivId}`
                        : paper.doi
                          ? `DOI:${paper.doi}`
                          : paper.source}
                      {paper.citationCount !== null
                        ? ` · ${paper.citationCount.toLocaleString()} citations`
                        : ''}
                    </div>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      )}

      {/* Expandable Source Abstracts */}
      {displayPapers.length > 0 && (
        <section aria-label="Expandable paper abstracts" className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {displayPapers.map((paper, idx) => (
            <details
              key={paper.id}
              open={idx === 0}
              className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-5 group"
            >
              <summary className="cursor-pointer font-title text-[15px] font-semibold text-on-surface flex items-center justify-between list-none">
                <span className="truncate pr-2">{paper.shortLabel} Abstract</span>
                <ChevronDown className="w-4 h-4 text-primary shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              <p className="font-body text-[13px] text-on-surface-muted mt-3 leading-relaxed">
                {paper.abstract || 'No abstract returned by upstream source (metadata-only).'}
              </p>
            </details>
          ))}
        </section>
      )}
    </div>
  );
};
