import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Clock,
  ExternalLink,
  FileText,
  FolderMinus,
  FolderOpen,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  AcademicPaper,
  AuthUser,
  EvidenceInspectionTarget,
  LibraryCollection,
  LibraryItem,
  LibraryItemKind,
  NavRoute,
  NotificationItem,
  ResearchSession,
  ResearchStage,
  UserSettings,
} from '../types/research';
import type { SessionSummaryItem } from '../api/client';
import { PageHeader } from '../components/PageHeader';
import { downloadTextFile, formatCitation, generateBibtexBundle } from '../utils/citations';

interface MyLibraryViewProps {
  user: AuthUser;
  session: ResearchSession;
  recentSessions: SessionSummaryItem[];
  libraryItems: LibraryItem[];
  collections: LibraryCollection[];
  activeCollectionId: string | null;
  isRefreshing: boolean;
  refreshError?: string | null;
  settings: UserSettings;
  notifications: NotificationItem[];
  onSelectCollection: (collectionId: string | null) => void;
  onRemoveItem: (id: string) => void;
  onMoveItemCollection: (itemId: string, collectionId: string) => void;
  onCreateCollection: (name: string) => void;
  onRenameCollection: (id: string, name: string) => void;
  onDeleteCollection: (id: string) => void;
  onOpenSession: (sessionId: string, from?: 'library' | 'history') => void;
  onOpenSavedPaper: (paper: AcademicPaper, item: LibraryItem) => void;
  onNewResearch: () => void;
  onRefresh: () => void;
  onInspectEvidence: (target: EvidenceInspectionTarget) => void;
  onCopySuccess: (message: string, tone?: 'success' | 'error') => void;
  onNavigate: (route: NavRoute) => void;
  onMarkAllRead: () => void;
  onOpenMobileMenu: () => void;
  onLogout: () => void;
}

type LibraryFilter = 'all' | LibraryItemKind;

function isSafeHttpUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function getSessionStatusBadge(stage: ResearchStage): { label: string; className: string } {
  if (stage === 'completed') {
    return { label: 'Completed', className: 'border-success/45 bg-success/10 text-success' };
  }
  if (stage === 'cancelled') {
    return { label: 'Cancelled · Partial', className: 'border-error/45 bg-error/10 text-error' };
  }
  if (stage === 'failed') {
    return { label: 'Failed', className: 'border-error/45 bg-error/10 text-error' };
  }
  if (stage === 'partially_completed') {
    return { label: 'Partial', className: 'border-secondary/45 bg-secondary/10 text-secondary' };
  }
  return {
    label: stage.replace(/_/g, ' '),
    className: 'border-primary/45 bg-deep-violet/60 text-primary',
  };
}

export const MyLibraryView: React.FC<MyLibraryViewProps> = ({
  user,
  session,
  recentSessions,
  libraryItems,
  collections,
  activeCollectionId,
  isRefreshing,
  refreshError = null,
  settings,
  notifications,
  onSelectCollection,
  onRemoveItem,
  onMoveItemCollection,
  onCreateCollection,
  onRenameCollection,
  onDeleteCollection,
  onOpenSession,
  onOpenSavedPaper,
  onNewResearch,
  onRefresh,
  onInspectEvidence,
  onCopySuccess,
  onNavigate,
  onMarkAllRead,
  onOpenMobileMenu,
  onLogout,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [newCollectionName, setNewCollectionName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteColId, setConfirmDeleteColId] = useState<string | null>(null);
  const [showAddToCollection, setShowAddToCollection] = useState(false);

  const activeCollection = useMemo(
    () => (activeCollectionId ? collections.find((c) => c.id === activeCollectionId) || null : null),
    [activeCollectionId, collections],
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return libraryItems.filter((item) => {
      const matchKind = filter === 'all' || item.kind === filter;
      const matchCollection = !activeCollection || item.collectionId === activeCollection.id;
      const matchQuery =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.meta.toLowerCase().includes(q);
      return matchKind && matchCollection && matchQuery;
    });
  }, [activeCollection, filter, libraryItems, searchQuery]);

  const itemsAvailableToAdd = useMemo(() => {
    if (!activeCollection) return [];
    return libraryItems.filter((i) => i.collectionId !== activeCollection.id);
  }, [activeCollection, libraryItems]);

  const savedPapers = useMemo(
    () =>
      filteredItems
        .map((i) => i.paper)
        .filter((p): p is NonNullable<LibraryItem['paper']> => Boolean(p)),
    [filteredItems],
  );

  const handleCopyCitation = async (item: LibraryItem, index: number) => {
    if (!item.paper) return;
    const formatted = formatCitation(item.paper, settings.citationFormat, index + 1);
    try {
      await navigator.clipboard.writeText(formatted);
      onCopySuccess(`Copied ${settings.citationFormat.toUpperCase()} citation`);
    } catch {
      onCopySuccess('Citation formatted');
    }
  };

  const handleExportBibtex = () => {
    const targetPapers = savedPapers.length > 0 ? savedPapers : session.papers;
    if (targetPapers.length === 0) {
      onCopySuccess('No academic papers available to export.', 'error');
      return;
    }
    const content = generateBibtexBundle(targetPapers);
    downloadTextFile('aletheia-library.bib', content, 'application/x-bibtex;charset=utf-8');
    onCopySuccess(`Downloaded Academic References (.bib) for ${targetPapers.length} studies`);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newCollectionName.trim().length < 2) return;
    onCreateCollection(newCollectionName.trim());
    setNewCollectionName('');
  };

  const handleOpenItem = (item: LibraryItem) => {
    if (item.kind === 'paper' && item.paper) {
      onOpenSavedPaper(item.paper, item);
      return;
    }
    if (item.kind === 'report' && item.sessionId && item.sessionId !== 'empty-workspace') {
      onOpenSession(item.sessionId, 'library');
      return;
    }
    if (item.paperIds && item.paperIds.length > 0) {
      onInspectEvidence({
        title: item.title,
        kind: item.kind === 'report' ? 'finding' : item.kind,
        explanation:
          item.gap?.description ||
          item.hypothesis?.rationale ||
          item.report?.executiveSummary ||
          item.subtitle,
        paperIds: item.paperIds,
        relatedGapTitle: item.hypothesis?.relatedGapTitle || undefined,
        suggestedExperiment: item.hypothesis?.experiment,
      });
      return;
    }
    if (item.sessionId && item.sessionId !== 'empty-workspace') {
      onOpenSession(item.sessionId, 'library');
    }
  };

  const renderItemCard = (item: LibraryItem, idx: number, inCollectionView: boolean) => {
    const safePaperUrl = item.paper ? isSafeHttpUrl(item.paper.sourceUrl) : null;
    const isClickable = Boolean(
      (item.kind === 'paper' && item.paper) ||
        (item.sessionId && item.sessionId !== 'empty-workspace') ||
        (item.paperIds && item.paperIds.length > 0),
    );

    return (
      <article
        key={item.id}
        onClick={() => isClickable && handleOpenItem(item)}
        onKeyDown={(e) => {
          if (isClickable && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            handleOpenItem(item);
          }
        }}
        tabIndex={isClickable ? 0 : undefined}
        role={isClickable ? 'button' : undefined}
        aria-label={
          item.kind === 'paper'
            ? `Inspect saved paper: ${item.title}`
            : `Open saved ${item.kind}: ${item.title}`
        }
        className={`rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-4 sm:p-5 flex flex-col justify-between gap-4 transition-all ${
          isClickable
            ? 'cursor-pointer hover:border-primary/60 hover:bg-surface-glass/95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
            : ''
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 font-label text-[11px] font-medium uppercase text-primary">
              {item.kind === 'paper' ? (
                <BookOpen className="w-3.5 h-3.5 text-secondary" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-primary" />
              )}
              <span>{item.kind}</span>
            </span>
            <span className="font-mono text-[11px] text-on-surface-muted truncate">{item.meta}</span>
          </div>

          <h3 className="font-headline text-[20px] sm:text-[21px] leading-[1.25] font-semibold text-on-surface group-hover:text-secondary transition-colors">
            {item.title}
          </h3>
          <p className="font-body text-[13px] text-on-surface-muted mt-1.5">{item.subtitle}</p>

          {item.kind === 'paper' && item.paper && (
            <div className="flex flex-wrap items-center gap-2 mt-2.5 text-[11px] font-mono text-on-surface-muted">
              <span className="rounded-full border border-outline/80 bg-surface-secondary/70 px-2.5 py-0.5">
                {item.paper.evidenceAvailability === 'full_text'
                  ? 'Full-text link'
                  : item.paper.evidenceAvailability === 'abstract'
                    ? 'Abstract & metadata'
                    : 'Metadata only'}
              </span>
              {item.paper.doi && <span className="truncate max-w-[200px]">DOI: {item.paper.doi}</span>}
            </div>
          )}
        </div>

        <footer
          onClick={(e) => e.stopPropagation()}
          className="flex flex-wrap items-center justify-between pt-3 border-t border-outline/70 gap-3"
        >
          <select
            value={item.collectionId || ''}
            onChange={(e) => onMoveItemCollection(item.id, e.target.value)}
            aria-label={`Collection for ${item.title}`}
            className="rounded-lg border border-outline bg-surface-secondary/80 px-2.5 py-1.5 sm:py-1 font-label text-[13px] sm:text-[11px] text-on-surface-muted focus:border-primary focus:outline-none max-w-full sm:max-w-[180px]"
          >
            <option value="">Main Library (Unassigned)</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <div className="flex flex-wrap items-center gap-3">
            {item.kind === 'paper' && item.paper && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenSavedPaper(item.paper!, item)}
                  className="font-label text-[12px] font-medium text-secondary hover:underline"
                >
                  Open Paper
                </button>
                {safePaperUrl && (
                  <a
                    href={safePaperUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-label text-[12px] font-medium text-primary hover:underline"
                  >
                    <span>Source</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => handleCopyCitation(item, idx)}
                  className="font-label text-[12px] font-medium text-on-surface-muted hover:text-on-surface"
                >
                  Copy Citation
                </button>
              </>
            )}

            {item.kind === 'report' && item.sessionId && item.sessionId !== 'empty-workspace' && (
              <button
                type="button"
                onClick={() => onOpenSession(item.sessionId, 'library')}
                className="font-label text-[12px] font-medium text-secondary hover:underline"
              >
                Open Report
              </button>
            )}

            {item.kind !== 'paper' && item.kind !== 'report' && item.paperIds && item.paperIds.length > 0 && (
              <button
                type="button"
                onClick={() => handleOpenItem(item)}
                className="font-label text-[12px] font-medium text-secondary hover:underline"
              >
                Inspect
              </button>
            )}

            {inCollectionView && (
              <button
                type="button"
                onClick={() => onMoveItemCollection(item.id, '')}
                aria-label={`Remove ${item.title} from this collection`}
                title="Remove from collection (keeps item in Main Library)"
                className="inline-flex items-center gap-1 font-label text-[11px] text-on-surface-muted hover:text-secondary transition-colors"
              >
                <FolderMinus className="w-3.5 h-3.5" />
                <span>Unassign</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onRemoveItem(item.id)}
              aria-label={`Remove ${item.title} from Library`}
              title="Remove from Library"
              className="text-on-surface-muted hover:text-error transition-colors p-1 rounded-md hover:bg-error/10"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </footer>
      </article>
    );
  };

  // Dedicated Collection Detail View (URL: #/library/collection/<id>)
  if (activeCollection) {
    const colItemCount = libraryItems.filter((i) => i.collectionId === activeCollection.id).length;

    return (
      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-8 flex flex-col gap-5 sm:gap-6">
        <PageHeader
          title={activeCollection.name}
          subtitle={`Collection · ${colItemCount} saved ${colItemCount === 1 ? 'item' : 'items'} in your personal research archive.`}
          user={user}
          settings={settings}
          notifications={notifications}
          onMarkAllRead={onMarkAllRead}
          onOpenMobileMenu={onOpenMobileMenu}
          onNavigate={onNavigate}
          onLogout={onLogout}
          onRefresh={onRefresh}
          isRefreshing={isRefreshing}
          refreshLabel="Refresh collection items from database"
          headerActions={
            <button
              type="button"
              onClick={onNewResearch}
              className="inline-flex items-center gap-1.5 rounded-full border border-secondary/70 bg-deep-violet/75 backdrop-blur-md px-3.5 py-2 font-label text-[12px] font-medium text-on-surface hover:border-secondary hover:bg-deep-violet transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-secondary shrink-0" />
              <span>New Research</span>
            </button>
          }
        />

        {/* Collection Action Bar */}
        <section className="glass-panel rounded-xl border border-primary/30 bg-surface-glass/75 backdrop-blur-md p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setShowAddToCollection(false);
                setConfirmDeleteColId(null);
                onSelectCollection(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-secondary/60 bg-surface-secondary/80 px-3.5 py-1.5 font-label text-[12px] font-medium text-secondary hover:bg-secondary/15 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Library</span>
            </button>
            <button
              type="button"
              onClick={onNewResearch}
              className="inline-flex items-center gap-1.5 rounded-full border border-outline bg-surface-secondary/75 px-3.5 py-1.5 font-label text-[12px] text-on-surface-muted hover:text-on-surface hover:border-primary/60 transition-colors"
            >
              <span>Back to Research</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddToCollection((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/50 bg-deep-violet/65 px-3.5 py-1.5 font-label text-[12px] text-on-surface hover:bg-deep-violet transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-secondary" />
              <span>Add Saved Items</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setRenamingId(activeCollection.id);
                setRenameDraft(activeCollection.name);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-outline bg-surface-secondary/80 px-3.5 py-1.5 font-label text-[12px] text-on-surface hover:border-primary/60 transition-colors"
            >
              <Pencil className="w-3.5 h-3.5 text-primary" />
              <span>Rename</span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmDeleteColId(activeCollection.id)}
              className="inline-flex items-center gap-1.5 rounded-full border border-error/45 bg-error/10 px-3.5 py-1.5 font-label text-[12px] text-error hover:bg-error/20 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Collection</span>
            </button>
          </div>
        </section>

        {refreshError && (
          <div
            role="alert"
            className="rounded-xl border border-error/45 bg-error/10 px-4 py-3 flex items-center gap-2.5 text-[13px] text-on-surface"
          >
            <AlertCircle className="w-4 h-4 text-error shrink-0" />
            <span>{refreshError}</span>
          </div>
        )}

        {/* Inline Rename Form */}
        {renamingId === activeCollection.id && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (renameDraft.trim().length >= 2) {
                onRenameCollection(activeCollection.id, renameDraft.trim());
                setRenamingId(null);
              }
            }}
            className="rounded-xl border border-primary/45 bg-surface-glass/80 p-4 flex flex-wrap items-center gap-3"
          >
            <input
              type="text"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              placeholder="Collection name..."
              className="flex-1 min-w-0 w-full sm:min-w-[200px] rounded-lg border border-outline bg-surface-secondary px-3 py-2 text-[16px] sm:text-[13px] text-on-surface focus:border-primary focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-full bg-primary text-on-primary px-4 py-1.5 font-label text-[12px] font-semibold"
            >
              Save Name
            </button>
            <button
              type="button"
              onClick={() => setRenamingId(null)}
              className="rounded-full border border-outline px-3.5 py-1.5 font-label text-[12px] text-on-surface-muted hover:text-on-surface"
            >
              Cancel
            </button>
          </form>
        )}

        {/* Inline Delete Confirmation (Safe — never deletes underlying papers or sessions) */}
        {confirmDeleteColId === activeCollection.id && (
          <div
            role="alertdialog"
            aria-label="Confirm collection deletion"
            className="rounded-xl border border-error/50 bg-error/10 p-4 flex flex-wrap items-center justify-between gap-3"
          >
            <p className="font-body text-[13px] text-on-surface">
              Delete collection <strong className="font-semibold">“{activeCollection.name}”</strong>?
              Your saved papers, reports, and research sessions will remain safely in{' '}
              <strong>My Library</strong>.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDeleteColId(null)}
                className="rounded-full border border-outline bg-surface-secondary/80 px-3.5 py-1.5 font-label text-[12px] text-on-surface"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const idToDelete = activeCollection.id;
                  setConfirmDeleteColId(null);
                  onDeleteCollection(idToDelete);
                }}
                className="rounded-full bg-error text-on-primary px-4 py-1.5 font-label text-[12px] font-semibold hover:opacity-90"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        )}

        {/* Add Existing Library Items Panel */}
        {showAddToCollection && (
          <section className="rounded-xl border border-primary/40 bg-surface-glass/80 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-title text-[14px] font-semibold text-on-surface">
                Add Existing Library Items to “{activeCollection.name}”
              </h3>
              <button
                type="button"
                onClick={() => setShowAddToCollection(false)}
                className="font-label text-[12px] text-on-surface-muted hover:text-on-surface"
              >
                Done
              </button>
            </div>
            {itemsAvailableToAdd.length === 0 ? (
              <p className="font-body text-[13px] text-on-surface-muted">
                All of your saved library items are already in this collection (or your library is
                currently empty). Save papers or findings from a research session first.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1">
                {itemsAvailableToAdd.map((candidate) => (
                  <div
                    key={candidate.id}
                    className="rounded-lg border border-outline/70 bg-surface-secondary/75 px-3 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <span className="font-label text-[10px] uppercase text-primary block">
                        {candidate.kind}
                      </span>
                      <p className="font-body text-[13px] text-on-surface truncate">
                        {candidate.title}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onMoveItemCollection(candidate.id, activeCollection.id)}
                      className="inline-flex items-center gap-1 rounded-full border border-secondary/60 bg-secondary/15 px-3 py-1 font-label text-[11px] text-secondary hover:bg-secondary/25 shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Collection Items Grid or Empty State */}
        {filteredItems.length === 0 ? (
          <section className="rounded-xl border border-outline bg-surface-glass/65 p-10 text-center flex flex-col items-center gap-3">
            <FolderOpen className="w-9 h-9 text-secondary/75" />
            <h2 className="font-headline text-[22px] text-on-surface">
              This collection has no items yet
            </h2>
            <p className="font-body text-[13px] text-on-surface-muted max-w-md">
              Add saved papers, gaps, hypotheses, or reports from your library into “
              {activeCollection.name}”, or return to My Library.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 mt-2">
              {itemsAvailableToAdd.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAddToCollection(true)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary text-on-primary px-4 py-2 font-label text-[12px] font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Saved Items</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onSelectCollection(null)}
                className="rounded-full border border-outline bg-surface-secondary/80 px-4 py-2 font-label text-[12px] text-on-surface hover:border-primary/60"
              >
                Back to Library
              </button>
            </div>
          </section>
        ) : (
          <section aria-label="Collection items" className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {filteredItems.map((item, idx) => renderItemCard(item, idx, true))}
          </section>
        )}
      </div>
    );
  }

  // Main My Library View
  return (
    <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-8 flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="My Library"
        subtitle="Persistent archive of saved papers, gaps, hypotheses, reports, collections, and past research sessions."
        user={user}
        settings={settings}
        notifications={notifications}
        onMarkAllRead={onMarkAllRead}
        onOpenMobileMenu={onOpenMobileMenu}
        onNavigate={onNavigate}
        onLogout={onLogout}
        onRefresh={onRefresh}
        isRefreshing={isRefreshing}
        refreshLabel="Refresh library and saved sessions from database"
        headerActions={
          <button
            type="button"
            onClick={onNewResearch}
            className="inline-flex items-center gap-1.5 rounded-full border border-secondary/70 bg-deep-violet/75 backdrop-blur-md px-3.5 py-2 font-label text-[12px] font-medium text-on-surface hover:border-secondary hover:bg-deep-violet transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-secondary shrink-0" />
            <span>New Research</span>
          </button>
        }
      />

      {refreshError && (
        <div
          role="alert"
          className="rounded-xl border border-error/45 bg-error/10 px-4 py-3 flex items-center gap-2.5 text-[13px] text-on-surface"
        >
          <AlertCircle className="w-4 h-4 text-error shrink-0" />
          <span>{refreshError}</span>
        </div>
      )}

      {/* Search, Type Filter & Export */}
      <section
        aria-label="Library filters"
        className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4"
      >
        <div className="relative flex items-center flex-1 min-w-0 w-full sm:min-w-[240px] max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 text-primary pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search saved papers, gaps, hypotheses, or reports..."
            className="w-full rounded-full border border-outline bg-surface-secondary/90 pl-10 pr-4 py-2 text-[16px] sm:text-[13px] text-on-surface placeholder:text-on-surface-muted/60 focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: `All (${libraryItems.length})` },
              { id: 'paper', label: 'Papers' },
              { id: 'gap', label: 'Gaps' },
              { id: 'hypothesis', label: 'Hypotheses' },
              { id: 'report', label: 'Reports' },
            ] as Array<{ id: LibraryFilter; label: string }>
          ).map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setFilter(btn.id)}
              className={`rounded-full px-3.5 py-1.5 font-label text-[12px] font-medium transition-colors tabular-nums whitespace-nowrap ${
                filter === btn.id
                  ? 'bg-deep-violet border border-primary/50 text-on-surface'
                  : 'border border-outline bg-surface-secondary/70 text-on-surface-muted hover:text-on-surface'
              }`}
            >
              {btn.label}
            </button>
          ))}

          <button
            type="button"
            onClick={handleExportBibtex}
            className="rounded-full border border-secondary/60 bg-surface-secondary/80 px-4 py-1.5 font-label text-[12px] font-medium text-secondary hover:bg-secondary/15 transition-colors whitespace-nowrap"
          >
            Academic References (.bib)
          </button>
        </div>
      </section>

      {/* Collections Management */}
      <section aria-label="Research collections" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-headline text-[22px] font-semibold text-on-surface">
            Collections ({collections.length})
          </h2>
          <form onSubmit={handleCreateSubmit} className="flex items-center gap-2 w-full sm:w-auto">
            <input
              type="text"
              value={newCollectionName}
              onChange={(e) => setNewCollectionName(e.target.value)}
              placeholder="New collection name..."
              className="flex-1 min-w-0 sm:flex-initial rounded-full border border-outline bg-surface-secondary/90 px-3.5 py-2 sm:py-1.5 text-[16px] sm:text-[12px] text-on-surface placeholder:text-on-surface-muted/60 focus:border-primary focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/45 bg-deep-violet/70 px-3.5 py-2 sm:py-1.5 font-label text-[12px] text-on-surface hover:bg-deep-violet shrink-0"
            >
              <FolderPlus className="w-3.5 h-3.5 text-secondary" />
              <span>Create</span>
            </button>
          </form>
        </div>

        {collections.length === 0 ? (
          <div className="rounded-xl border border-outline/80 bg-surface-glass/60 p-6 text-center text-[13px] text-on-surface-muted">
            No collections yet. Create a collection above to organize your saved papers and findings.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {collections.map((col) => {
              const itemCount = libraryItems.filter((i) => i.collectionId === col.id).length;

              return (
                <div
                  key={col.id}
                  onClick={() => {
                    if (renamingId !== col.id && confirmDeleteColId !== col.id) {
                      onSelectCollection(col.id);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (
                      renamingId !== col.id &&
                      confirmDeleteColId !== col.id &&
                      (e.key === 'Enter' || e.key === ' ')
                    ) {
                      e.preventDefault();
                      onSelectCollection(col.id);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`Open collection ${col.name} (${itemCount} items)`}
                  className="rounded-xl border border-outline bg-surface-glass/75 hover:border-primary/60 hover:bg-surface-glass/95 p-4 flex flex-col justify-between gap-3 transition-all backdrop-blur-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-left flex-1 min-w-0">
                      <span className="font-label text-[11px] font-medium text-secondary block">
                        Collection · {itemCount} {itemCount === 1 ? 'item' : 'items'}
                      </span>
                      <h3 className="font-headline text-[20px] font-semibold text-on-surface mt-0.5 truncate">
                        {col.name}
                      </h3>
                    </div>
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteColId(null);
                          setRenamingId(col.id);
                          setRenameDraft(col.name);
                        }}
                        aria-label={`Rename ${col.name}`}
                        title="Rename collection"
                        className="p-1.5 rounded-lg text-on-surface-muted hover:text-on-surface hover:bg-surface-secondary/80"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(null);
                          setConfirmDeleteColId(col.id);
                        }}
                        aria-label={`Delete ${col.name}`}
                        title="Delete collection"
                        className="p-1.5 rounded-lg text-on-surface-muted hover:text-error hover:bg-error/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {renamingId === col.id ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-2 pt-2 border-t border-outline/60"
                    >
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        className="flex-1 min-w-0 rounded-lg border border-outline bg-surface-secondary px-2.5 py-1.5 sm:py-1 text-[16px] sm:text-[12px] text-on-surface"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (renameDraft.trim().length >= 2) {
                            onRenameCollection(col.id, renameDraft.trim());
                          }
                          setRenamingId(null);
                        }}
                        className="rounded-lg bg-primary px-2.5 py-1 font-label text-[11px] text-on-primary"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        className="rounded-lg border border-outline px-2 py-1 font-label text-[11px] text-on-surface-muted"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : confirmDeleteColId === col.id ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex flex-col gap-2 pt-2 border-t border-error/40"
                    >
                      <p className="font-body text-[11px] text-on-surface-muted">
                        Delete collection? Saved items stay in My Library.
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteCollection(col.id);
                            setConfirmDeleteColId(null);
                          }}
                          className="rounded-lg bg-error px-2.5 py-1 font-label text-[11px] text-on-primary"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteColId(null)}
                          className="rounded-lg border border-outline px-2.5 py-1 font-label text-[11px] text-on-surface-muted"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between pt-2 border-t border-outline/50 font-label text-[12px] text-primary">
                      <span className="inline-flex items-center gap-1.5">
                        <FolderOpen className="w-3.5 h-3.5 text-secondary" />
                        <span>Open Collection</span>
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Saved Items Grid */}
      <section aria-label="Saved items" className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {filteredItems.map((item, idx) => renderItemCard(item, idx, false))}
      </section>

      {filteredItems.length === 0 && (
        <div className="rounded-xl border border-outline bg-surface-glass/60 p-8 text-center">
          <p className="font-headline text-[20px] text-on-surface">No matching library items</p>
          <p className="font-body text-[13px] text-on-surface-muted mt-1">
            Save papers, gaps, hypotheses, or reports from any research view, or clear active
            filters.
          </p>
        </div>
      )}

      {/* Previous Research Sessions */}
      <section
        aria-label="Research sessions"
        className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-5 flex flex-col gap-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-secondary" />
            <h2 className="font-headline text-[22px] font-semibold text-on-surface">
              Research Sessions ({recentSessions.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="font-label text-[12px] text-secondary hover:underline"
          >
            Open Full History
          </button>
        </div>

        {recentSessions.length === 0 ? (
          <p className="font-body text-[13px] text-on-surface-muted">
            No live sessions archived yet. Start a research inquiry on the Research Dashboard to
            persist sessions automatically.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {recentSessions.map((s) => {
              const badge = getSessionStatusBadge(s.stage);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onOpenSession(s.id, 'library')}
                  className={`text-left rounded-lg border p-3.5 transition-colors cursor-pointer ${
                    s.id === session.id
                      ? 'border-primary/60 bg-deep-violet/60'
                      : 'border-outline/70 bg-surface-secondary/70 hover:border-primary/55 hover:bg-surface-secondary/95'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <span
                      className={`font-mono text-[10px] uppercase px-2 py-0.5 rounded-full border ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                      {s.papersCount} papers · {s.gapsCount} gaps
                    </span>
                  </div>
                  <p className="font-title text-[14px] font-semibold text-on-surface line-clamp-2">
                    {s.question}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
