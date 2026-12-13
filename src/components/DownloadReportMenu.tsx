import React, { useEffect, useRef, useState } from 'react';
import { BookMarked, ChevronDown, Download, FileText, Loader2 } from 'lucide-react';
import type { ResearchSession, UserSettings } from '../types/research';
import { downloadGuestResearchExportApi, downloadResearchExportApi } from '../api/client';
import {
  downloadTextFile,
  generateBibtexBundle,
  generateMarkdownReport,
} from '../utils/citations';

interface DownloadReportMenuProps {
  session: ResearchSession;
  citationFormat: UserSettings['citationFormat'];
  onNotify: (message: string, tone?: 'success' | 'error') => void;
  disabled?: boolean;
  align?: 'left' | 'right';
}

export const DownloadReportMenu: React.FC<DownloadReportMenuProps> = ({
  session,
  citationFormat,
  onNotify,
  disabled = false,
  align = 'right',
}) => {
  const [open, setOpen] = useState(false);
  const [downloading, setDownloading] = useState<'markdown' | 'bibtex' | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const hasContent = Boolean(
    session.report || session.papers.length > 0 || session.tabs.summary || session.question,
  );
  const hasCitations = session.papers.length > 0;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleDownload = async (format: 'markdown' | 'bibtex') => {
    if (format === 'bibtex' && !hasCitations) {
      onNotify('No academic references are available in this research session yet.', 'error');
      setOpen(false);
      return;
    }

    setDownloading(format);
    try {
      if (session.id && session.id !== 'empty-workspace' && !session.isDemo) {
        try {
          const exported = session.id.startsWith('guest-')
            ? await downloadGuestResearchExportApi(session.id, format, citationFormat)
            : await downloadResearchExportApi(session.id, format, citationFormat);
          downloadTextFile(exported.filename, exported.content, exported.contentType);
          onNotify(
            format === 'markdown'
              ? 'Downloaded Research Report (.md)'
              : 'Downloaded Academic References (.bib)',
          );
          setOpen(false);
          return;
        } catch {
          // Fall back cleanly to client-side formatting of the already-loaded owned session
        }
      }

      if (format === 'markdown') {
        const md = generateMarkdownReport(session, citationFormat);
        downloadTextFile('aletheia-research-report.md', md, 'text/markdown;charset=utf-8');
        onNotify('Downloaded Research Report (.md)');
      } else {
        const bib = generateBibtexBundle(session.papers);
        downloadTextFile('aletheia-citations.bib', bib, 'application/x-bibtex;charset=utf-8');
        onNotify('Downloaded Academic References (.bib)');
      }
      setOpen(false);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to prepare download right now.',
        'error',
      );
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        disabled={disabled || !hasContent || downloading !== null}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Download research report or academic references"
        className="inline-flex items-center gap-1.5 rounded-full border border-secondary/65 bg-surface-secondary/80 px-3.5 py-2 font-label text-[12px] font-medium text-on-surface hover:border-secondary hover:bg-secondary/15 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {downloading ? (
          <Loader2 className="w-3.5 h-3.5 text-secondary animate-spin" />
        ) : (
          <Download className="w-3.5 h-3.5 text-secondary" />
        )}
        <span>Download</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-on-surface-muted transition-transform ${
            open ? 'rotate-180 text-secondary' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Download formats"
          className={`absolute ${
            align === 'right' ? 'left-0 sm:left-auto sm:right-0' : 'left-0'
          } mt-2 w-60 max-w-[calc(100vw-2rem)] rounded-xl border border-outline bg-surface-secondary/95 backdrop-blur-xl shadow-2xl p-1.5 z-50`}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => handleDownload('markdown')}
            disabled={downloading !== null}
            className="w-full flex items-start gap-2.5 px-3 py-2.5 rounded-lg text-left hover:bg-surface-glass/75 transition-colors disabled:opacity-50"
          >
            <FileText className="w-4 h-4 text-secondary mt-0.5 shrink-0" />
            <div className="min-w-0">
              <span className="block font-label text-[13px] font-medium text-on-surface">
                Research Report (.md)
              </span>
              <span className="block font-body text-[11px] text-on-surface-muted">
                Complete synthesis in Markdown
              </span>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleDownload('bibtex')}
            disabled={!hasCitations || downloading !== null}
            className="w-full flex items-start gap-2.5 px-3 py-2.5 rounded-lg text-left hover:bg-surface-glass/75 transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <BookMarked className="w-4 h-4 text-primary mt-0.5 shrink-0" />
            <div className="min-w-0">
              <span className="block font-label text-[13px] font-medium text-on-surface">
                Academic References (.bib)
              </span>
              <span className="block font-body text-[11px] text-on-surface-muted">
                {hasCitations
                  ? `BibTeX citations (${session.papers.length} papers)`
                  : 'No references available yet'}
              </span>
            </div>
          </button>
        </div>
      )}
    </div>
  );
};
