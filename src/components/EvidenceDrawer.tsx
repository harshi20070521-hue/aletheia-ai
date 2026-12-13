import React, { useEffect } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  ExternalLink,
  FileSearch,
  FlaskConical,
  Link2,
  Quote,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  AcademicPaper,
  EvidenceClaim,
  EvidenceInspectionTarget,
} from '../types/research';

interface EvidenceDrawerProps {
  target: EvidenceInspectionTarget | null;
  question: string;
  papers: AcademicPaper[];
  libraryPapers?: AcademicPaper[];
  evidenceClaims: EvidenceClaim[];
  isDemo: boolean;
  onClose: () => void;
  onSavePaper: (paper: AcademicPaper) => void;
  onComparePaper: (paperId: string) => void;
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

export const EvidenceDrawer: React.FC<EvidenceDrawerProps> = ({
  target,
  question,
  papers,
  libraryPapers = [],
  evidenceClaims,
  isDemo,
  onClose,
  onSavePaper,
  onComparePaper,
}) => {
  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, target]);

  if (!target) return null;

  const allKnownPapers = [...papers];
  for (const lp of libraryPapers) {
    if (!allKnownPapers.some((p) => p.id === lp.id)) {
      allKnownPapers.push(lp);
    }
  }

  const matchedPapers = target.paperIds
    .map((id) => allKnownPapers.find((p) => p.id === id))
    .filter((p): p is AcademicPaper => Boolean(p));

  const fallbackPapers = matchedPapers.length > 0 ? matchedPapers : papers.slice(0, 2);
  const matchingClaims = evidenceClaims.filter((c) =>
    fallbackPapers.some((p) => p.id === c.paperId),
  );

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Evidence traceability inspector"
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-surface/75 backdrop-blur-sm"
      />
      <aside className="relative z-10 w-full max-w-2xl h-full overflow-y-auto bg-surface-secondary border-l border-outline shadow-2xl p-4 sm:p-6 lg:p-7 flex flex-col gap-4 sm:gap-5">
        <header className="flex items-start justify-between gap-3 sm:gap-4 border-b border-outline/80 pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-deep-violet/70 px-3 py-0.5 font-label text-[11px] font-medium text-primary capitalize">
                <FileSearch className="w-3.5 h-3.5" />
                <span>Evidence Traceability · {target.kind}</span>
              </span>
              {isDemo && (
                <span className="inline-flex items-center rounded-full border border-secondary/45 bg-secondary/10 px-2.5 py-0.5 font-label text-[11px] text-secondary">
                  Demonstration Record
                </span>
              )}
            </div>
            <h2 className="font-headline text-[21px] sm:text-[24px] leading-snug font-semibold text-on-surface break-words">
              {target.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close evidence inspector"
            className="w-10 h-10 rounded-full border border-outline flex items-center justify-center text-on-surface-muted hover:text-on-surface hover:border-primary/60 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Traceability Chain Step 1: Research Question */}
        <section className="rounded-xl border border-outline/80 bg-surface-glass/60 p-4">
          <span className="font-label text-[11px] font-medium text-secondary uppercase tracking-wider block mb-1">
            1. Active Research Question
          </span>
          <p className="font-body text-[13px] text-on-surface leading-relaxed">{question}</p>
        </section>

        {/* Traceability Chain Step 2: AI Synthesis vs Direct Evidence */}
        <section className="rounded-xl border border-primary/35 bg-deep-violet/35 p-4 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-primary shrink-0" />
            <span className="font-label text-[11px] font-medium text-primary uppercase tracking-wider">
              2. AI Synthesis (Derived from Retrieved Literature)
            </span>
          </div>
          <p className="font-body text-[14px] text-on-surface leading-relaxed">
            {target.explanation}
          </p>
        </section>

        {/* Traceability Chain Step 3: Supporting Source Papers & Direct Excerpts */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-[11px] font-medium text-secondary uppercase tracking-wider">
              3. Grounded Source Papers &amp; Direct Excerpts ({fallbackPapers.length})
            </span>
          </div>

          {fallbackPapers.length === 0 ? (
            <div className="rounded-xl border border-outline bg-surface-glass/50 p-4 text-[13px] text-on-surface-muted">
              No direct paper link was recorded for this claim. Inspect the Citations section in the
              Research Report for corpus-level evidence.
            </div>
          ) : (
            fallbackPapers.map((paper) => {
              const safeSource = isSafeHttpUrl(paper.sourceUrl);
              const safePdf = isSafeHttpUrl(paper.openAccessUrl);
              const excerpt = paper.evidenceExcerpt || paper.abstract;

              return (
                <article
                  key={paper.id}
                  className="rounded-xl border border-outline bg-surface-glass/75 p-4 flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="inline-flex items-center gap-1 font-label text-[11px] text-success">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{paper.verificationStatus}</span>
                        </span>
                        <span className="font-mono text-[11px] text-on-surface-muted">
                          {paper.arxivId
                            ? `arXiv:${paper.arxivId}`
                            : paper.doi
                              ? `DOI:${paper.doi}`
                              : paper.venue || paper.source}
                        </span>
                      </div>
                      <h3 className="font-title text-[15px] font-semibold text-on-surface leading-snug">
                        {paper.title}
                      </h3>
                      <p className="font-body text-[12px] text-on-surface-muted mt-0.5">
                        {paper.authorsDisplay} · {paper.year} ·{' '}
                        {paper.evidenceAvailability === 'abstract'
                          ? 'Abstract Verified'
                          : paper.evidenceAvailability === 'full_text'
                            ? 'Full Text'
                            : 'Metadata Only'}
                      </p>
                    </div>
                  </div>

                  {excerpt ? (
                    <blockquote className="rounded-lg border border-outline/70 bg-surface-secondary/75 p-3 flex gap-2.5">
                      <Quote className="w-4 h-4 text-secondary shrink-0 mt-0.5" />
                      <div>
                        <span className="font-label text-[10px] uppercase tracking-wider text-secondary block mb-1">
                          Direct Source Excerpt
                        </span>
                        <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                          “{excerpt}”
                        </p>
                      </div>
                    </blockquote>
                  ) : (
                    <p className="font-body text-[12px] text-on-surface-muted italic">
                      Metadata-only record: abstract text was not provided by upstream source.
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline/60">
                    <div className="flex flex-wrap items-center gap-3">
                      {safeSource && (
                        <a
                          href={safeSource}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-label text-[12px] text-primary hover:underline"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>Original Record</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {safePdf && (
                        <a
                          href={safePdf}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-label text-[12px] text-secondary hover:underline"
                        >
                          <span>Open Access PDF</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onComparePaper(paper.id)}
                        className="rounded-full border border-outline bg-surface-secondary/80 px-3 py-1 font-label text-[11px] text-on-surface hover:border-primary/60 transition-colors"
                      >
                        Compare
                      </button>
                      <button
                        type="button"
                        onClick={() => onSavePaper(paper)}
                        className="inline-flex items-center gap-1 rounded-full border border-primary/45 bg-deep-violet/60 px-3 py-1 font-label text-[11px] text-on-surface hover:bg-deep-violet transition-colors"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5 text-secondary" />
                        <span>Save</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>

        {/* Traceability Chain Step 4: Linked Extracted Claims */}
        {matchingClaims.length > 0 && (
          <section className="flex flex-col gap-2">
            <span className="font-label text-[11px] font-medium text-on-surface-muted uppercase tracking-wider">
              4. Linked Extracted Claims ({matchingClaims.length})
            </span>
            {matchingClaims.slice(0, 3).map((claim) => (
              <div
                key={claim.id}
                className="rounded-lg border border-outline/70 bg-surface-secondary/65 p-3 text-[12px]"
              >
                <p className="font-body text-on-surface font-medium">{claim.claimText}</p>
                <p className="font-body text-on-surface-muted mt-1">
                  Interpretation: {claim.aiInterpretation}
                </p>
              </div>
            ))}
          </section>
        )}

        {/* Traceability Chain Step 5: Downstream Gap / Experiment */}
        {(target.relatedGapTitle || target.suggestedExperiment) && (
          <section className="rounded-xl border border-secondary/40 bg-surface-glass/65 p-4 flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-secondary shrink-0" />
              <span className="font-label text-[11px] font-medium text-secondary uppercase tracking-wider">
                5. Downstream Gap &amp; Proposed Validation
              </span>
            </div>
            {target.relatedGapTitle && (
              <p className="font-body text-[13px] text-on-surface">
                <strong className="text-secondary font-medium">Related Gap:</strong>{' '}
                {target.relatedGapTitle}
              </p>
            )}
            {target.suggestedExperiment && (
              <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                <strong className="text-on-surface font-medium">Proposed Experiment:</strong>{' '}
                {target.suggestedExperiment}
              </p>
            )}
          </section>
        )}
      </aside>
    </div>
  );
};
