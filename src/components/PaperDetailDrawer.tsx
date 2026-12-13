import React, { useEffect } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  BookmarkPlus,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  History,
  Link2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AcademicPaper,
  LibraryCollection,
  LibraryItem,
  UserSettings,
} from '../types/research';
import type { SessionSummaryItem } from '../api/client';
import { formatCitation } from '../utils/citations';

interface PaperDetailDrawerProps {
  paper: AcademicPaper | null;
  libraryItem?: LibraryItem | null;
  collections: LibraryCollection[];
  associatedSession?: SessionSummaryItem | null;
  citationFormat: UserSettings['citationFormat'];
  backLabel?: string;
  onClose: () => void;
  onCopyCitation: (formatted: string) => void;
  onOpenSession?: (sessionId: string) => void;
  onAssignCollection?: (itemId: string, collectionId: string) => void;
  onRemoveFromLibrary?: (itemId: string) => void;
  onSaveToLibrary?: (paper: AcademicPaper, collectionId?: string) => void;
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

export const PaperDetailDrawer: React.FC<PaperDetailDrawerProps> = ({
  paper,
  libraryItem = null,
  collections,
  associatedSession = null,
  citationFormat,
  backLabel = 'Back to Library',
  onClose,
  onCopyCitation,
  onOpenSession,
  onAssignCollection,
  onRemoveFromLibrary,
  onSaveToLibrary,
}) => {
  useEffect(() => {
    if (!paper) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, paper]);

  if (!paper) return null;

  const safeSourceUrl = isSafeHttpUrl(paper.sourceUrl);
  const safeOpenAccessUrl = isSafeHttpUrl(paper.openAccessUrl);
  const distinctFullTextUrl =
    safeOpenAccessUrl && safeOpenAccessUrl !== safeSourceUrl ? safeOpenAccessUrl : null;
  const formattedCitation = formatCitation(paper, citationFormat, 1);
  const sessionId = libraryItem?.sessionId || associatedSession?.id || '';

  const availabilityLabel =
    paper.evidenceAvailability === 'full_text'
      ? 'Full Text Link Available'
      : paper.evidenceAvailability === 'abstract'
        ? 'Abstract & Metadata Only'
        : 'Metadata Only';

  const availabilityNotice =
    paper.evidenceAvailability === 'full_text'
      ? 'A full-text or open-access link was provided by the upstream academic index. Open the external link below to read the complete paper.'
      : paper.evidenceAvailability === 'abstract'
        ? 'Only the abstract and bibliographic metadata were retrieved from the upstream academic API. Full-text content is not stored in Aletheia; use the original source link to read the full publication.'
        : 'Only bibliographic metadata was returned by the upstream academic API (no abstract or full text was provided). Use the original source link below to inspect the publisher record.';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formattedCitation);
      onCopyCitation(`Copied ${citationFormat.toUpperCase()} citation`);
    } catch {
      onCopyCitation('Citation copied');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Paper details: ${paper.title}`}
    >
      <div onClick={onClose} className="fixed inset-0 bg-surface/75 backdrop-blur-sm" />

      <aside className="relative z-10 w-full max-w-2xl h-full overflow-y-auto bg-surface-secondary border-l border-outline shadow-2xl p-4 sm:p-7 flex flex-col gap-4 sm:gap-5">
        {/* Top bar */}
        <header className="flex items-start justify-between gap-3 sm:gap-4 border-b border-outline/80 pb-4">
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 font-label text-[12px] text-on-surface-muted hover:text-on-surface mb-2.5 sm:mb-3 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{backLabel}</span>
            </button>

            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-success/40 bg-success/10 px-2.5 py-0.5 font-label text-[11px] text-success">
                <CheckCircle2 className="w-3 h-3" />
                <span>{paper.verificationStatus || 'Source retrieved'}</span>
              </span>
              <span className="inline-flex items-center rounded-full border border-secondary/40 bg-secondary/10 px-2.5 py-0.5 font-label text-[11px] text-secondary">
                {availabilityLabel}
              </span>
              {paper.source && (
                <span className="font-mono text-[11px] text-on-surface-muted uppercase">
                  {paper.source}
                </span>
              )}
            </div>

            <h2 className="font-headline text-[21px] sm:text-[26px] leading-snug font-semibold text-on-surface text-balance break-words">
              {paper.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close paper details"
            className="w-10 h-10 rounded-full border border-outline flex items-center justify-center text-on-surface-muted hover:text-on-surface hover:border-primary/60 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Quick Action Row */}
        <div className="flex flex-wrap items-center gap-2.5">
          {safeSourceUrl && (
            <a
              href={safeSourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-primary text-on-primary px-4 py-2 font-label text-[12px] font-semibold hover:bg-tertiary hover:text-on-tertiary transition-colors"
            >
              <span>Open Original Paper</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}

          {distinctFullTextUrl && (
            <a
              href={distinctFullTextUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-secondary/70 bg-secondary/15 px-4 py-2 font-label text-[12px] font-medium text-secondary hover:bg-secondary/25 transition-colors"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Open Full Text</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-full border border-outline bg-surface-glass/75 px-3.5 py-2 font-label text-[12px] font-medium text-on-surface hover:border-primary/60 transition-colors"
          >
            <Copy className="w-3.5 h-3.5 text-primary" />
            <span>Copy Citation</span>
          </button>

          {!libraryItem && onSaveToLibrary && (
            <button
              type="button"
              onClick={() => onSaveToLibrary(paper, collections[0]?.id || '')}
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/50 bg-deep-violet/60 px-3.5 py-2 font-label text-[12px] font-medium text-on-surface hover:bg-deep-violet transition-colors"
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-secondary" />
              <span>Save to Library</span>
            </button>
          )}
        </div>

        {/* Bibliographic Metadata */}
        <section className="rounded-xl border border-outline/80 bg-surface-glass/65 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-[13px]">
          <div className="sm:col-span-2">
            <span className="font-label text-[11px] uppercase tracking-wider text-secondary block mb-0.5">
              Authors
            </span>
            <p className="font-body text-on-surface">
              {paper.authors && paper.authors.length > 0
                ? paper.authors.join(', ')
                : paper.authorsDisplay || 'Authors not listed in source metadata'}
            </p>
          </div>

          <div>
            <span className="font-label text-[11px] uppercase tracking-wider text-secondary block mb-0.5">
              Publication Year
            </span>
            <p className="font-mono text-on-surface">
              {paper.publicationDate || paper.year || 'Unavailable'}
            </p>
          </div>

          <div>
            <span className="font-label text-[11px] uppercase tracking-wider text-secondary block mb-0.5">
              Publication Source / Venue
            </span>
            <p className="font-body text-on-surface">
              {paper.venue || paper.source || 'Academic index'}
            </p>
          </div>

          <div>
            <span className="font-label text-[11px] uppercase tracking-wider text-secondary block mb-0.5">
              DOI
            </span>
            <p className="font-mono text-[12px] text-on-surface break-all">
              {paper.doi || 'Not provided'}
            </p>
          </div>

          <div>
            <span className="font-label text-[11px] uppercase tracking-wider text-secondary block mb-0.5">
              Identifier &amp; Citations
            </span>
            <p className="font-mono text-[12px] text-on-surface">
              {[
                paper.arxivId ? `arXiv:${paper.arxivId}` : null,
                typeof paper.citationCount === 'number' ? `${paper.citationCount} citations` : null,
              ]
                .filter(Boolean)
                .join(' · ') || 'No additional identifier'}
            </p>
          </div>
        </section>

        {/* Evidence Availability Limitation Notice */}
        <section className="rounded-xl border border-secondary/35 bg-secondary/10 px-4 py-3 flex items-start gap-2.5 text-[12px] text-on-surface-muted leading-relaxed">
          <AlertCircle className="w-4 h-4 text-secondary shrink-0 mt-0.5" />
          <span>{availabilityNotice}</span>
        </section>

        {/* Abstract */}
        <section className="rounded-xl border border-outline/80 bg-surface-glass/65 p-4 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-primary shrink-0" />
            <h3 className="font-label text-[12px] font-semibold uppercase tracking-wider text-primary">
              Abstract
            </h3>
          </div>
          {paper.abstract ? (
            <p className="font-body text-[14px] text-on-surface/95 leading-relaxed whitespace-pre-line">
              {paper.abstract}
            </p>
          ) : (
            <p className="font-body text-[13px] text-on-surface-muted italic">
              No abstract was provided by the upstream academic source for this record.
            </p>
          )}
        </section>

        {/* Extracted Research Findings (Only if genuinely present) */}
        {(paper.mainFindings || paper.methodology || paper.limitations || paper.researchObjective) && (
          <section className="rounded-xl border border-primary/35 bg-deep-violet/30 p-4 flex flex-col gap-3">
            <h3 className="font-label text-[12px] font-semibold uppercase tracking-wider text-secondary">
              Extracted Study Notes (From Retrieved Metadata/Abstract)
            </h3>
            {paper.researchObjective && (
              <div>
                <span className="font-label text-[11px] text-on-surface-muted block">
                  Research Objective
                </span>
                <p className="font-body text-[13px] text-on-surface leading-relaxed">
                  {paper.researchObjective}
                </p>
              </div>
            )}
            {paper.mainFindings && (
              <div>
                <span className="font-label text-[11px] text-on-surface-muted block">
                  Relevant Findings
                </span>
                <p className="font-body text-[13px] text-on-surface leading-relaxed">
                  {paper.mainFindings}
                </p>
              </div>
            )}
            {paper.methodology && (
              <div>
                <span className="font-label text-[11px] text-on-surface-muted block">
                  Methodology
                </span>
                <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                  {paper.methodology}
                </p>
              </div>
            )}
            {paper.limitations && (
              <div>
                <span className="font-label text-[11px] text-on-surface-muted block">
                  Reported Limitations
                </span>
                <p className="font-body text-[13px] text-on-surface-muted leading-relaxed">
                  {paper.limitations}
                </p>
              </div>
            )}
          </section>
        )}

        {/* Associated Research Session */}
        {sessionId && sessionId !== 'empty-workspace' && onOpenSession && (
          <section className="rounded-xl border border-outline/80 bg-surface-glass/65 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <span className="font-label text-[11px] uppercase tracking-wider text-secondary flex items-center gap-1.5 mb-0.5">
                <History className="w-3.5 h-3.5" />
                <span>Associated Research Session</span>
              </span>
              <p className="font-body text-[13px] text-on-surface truncate">
                {associatedSession?.question || `Saved Research Session (${sessionId})`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSession(sessionId);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/50 bg-deep-violet/60 px-3.5 py-1.5 font-label text-[12px] text-on-surface hover:bg-deep-violet transition-colors shrink-0"
            >
              <span>Open Session</span>
              <Link2 className="w-3.5 h-3.5 text-primary" />
            </button>
          </section>
        )}

        {/* Citation Preview */}
        <section className="rounded-xl border border-outline/80 bg-surface-glass/65 p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-[11px] uppercase tracking-wider text-secondary">
              Citation ({citationFormat.toUpperCase()})
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 font-label text-[11px] text-primary hover:underline"
            >
              <Copy className="w-3 h-3" />
              <span>Copy</span>
            </button>
          </div>
          <pre className="font-mono text-[11px] text-on-surface-muted bg-surface/65 border border-outline/60 rounded-lg p-3 overflow-x-auto whitespace-pre-wrap break-words">
            {formattedCitation}
          </pre>
        </section>

        {/* Collection Assignment & Library Removal */}
        {libraryItem && (
          <footer className="mt-auto pt-4 border-t border-outline/80 flex flex-wrap items-center justify-between gap-3">
            {onAssignCollection && (
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <FolderOpen className="w-4 h-4 text-primary shrink-0" />
                <label htmlFor="paper-drawer-collection" className="sr-only">
                  Collection assignment
                </label>
                <select
                  id="paper-drawer-collection"
                  value={libraryItem.collectionId || ''}
                  onChange={(e) => onAssignCollection(libraryItem.id, e.target.value)}
                  className="flex-1 sm:flex-none max-w-full rounded-lg border border-outline bg-surface-glass/90 px-3 py-2 font-label text-[12px] text-on-surface focus:border-primary focus:outline-none"
                >
                  <option value="">Unassigned (Main Library)</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-center gap-2.5 ml-auto">
              {onRemoveFromLibrary && (
                <button
                  type="button"
                  onClick={() => {
                    onRemoveFromLibrary(libraryItem.id);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-error/45 bg-error/10 px-3.5 py-1.5 font-label text-[12px] text-error hover:bg-error/20 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove from Library</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-outline bg-surface-glass/80 px-4 py-1.5 font-label text-[12px] text-on-surface hover:border-primary/60 transition-colors"
              >
                Close
              </button>
            </div>
          </footer>
        )}
      </aside>
    </div>
  );
};
