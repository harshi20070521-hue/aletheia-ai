import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  FileText,
  FlaskConical,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { AuthUser, NavRoute, NotificationItem, ResearchStage, UserSettings } from '../types/research';
import type { SessionSummaryItem } from '../api/client';
import { PageHeader } from '../components/PageHeader';

interface ResearchHistoryViewProps {
  user: AuthUser;
  activeSessionId: string;
  sessions: SessionSummaryItem[];
  isRefreshing: boolean;
  refreshError?: string | null;
  settings: UserSettings;
  notifications: NotificationItem[];
  onOpenSession: (sessionId: string, from?: 'library' | 'history') => void;
  onDeleteSession: (sessionId: string) => void;
  onNewResearch: () => void;
  onRefresh: () => void;
  onMarkAllRead: () => void;
  onOpenMobileMenu: () => void;
  onNavigate: (route: NavRoute) => void;
  onLogout: () => void;
}

type StageFilter = 'all' | 'completed' | 'active' | 'attention';

function getHistoryStageMeta(stage: ResearchStage): { label: string; badgeClass: string } {
  if (stage === 'completed') {
    return {
      label: 'Completed',
      badgeClass: 'border-success/45 bg-success/10 text-success',
    };
  }
  if (stage === 'cancelled') {
    return {
      label: 'Cancelled · Partial Results',
      badgeClass: 'border-error/45 bg-error/10 text-error',
    };
  }
  if (stage === 'failed') {
    return {
      label: 'Failed',
      badgeClass: 'border-error/45 bg-error/10 text-error',
    };
  }
  if (stage === 'partially_completed') {
    return {
      label: 'Partially Completed',
      badgeClass: 'border-secondary/45 bg-secondary/10 text-secondary',
    };
  }
  return {
    label: `In Progress · ${stage.replace(/_/g, ' ')}`,
    badgeClass: 'border-primary/45 bg-deep-violet/60 text-primary',
  };
}

export const ResearchHistoryView: React.FC<ResearchHistoryViewProps> = ({
  user,
  activeSessionId,
  sessions,
  isRefreshing,
  refreshError = null,
  settings,
  notifications,
  onOpenSession,
  onDeleteSession,
  onNewResearch,
  onRefresh,
  onMarkAllRead,
  onOpenMobileMenu,
  onNavigate,
  onLogout,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<StageFilter>('all');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sessions.filter((s) => {
      const matchQuery = !q || s.question.toLowerCase().includes(q) || s.id.toLowerCase().includes(q);
      if (!matchQuery) return false;
      if (stageFilter === 'completed') return s.stage === 'completed';
      if (stageFilter === 'active') {
        return !['completed', 'partially_completed', 'failed', 'cancelled', 'idle'].includes(s.stage);
      }
      if (stageFilter === 'attention') {
        return ['partially_completed', 'failed', 'cancelled'].includes(s.stage);
      }
      return true;
    });
  }, [searchQuery, sessions, stageFilter]);

  return (
    <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-8 flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Research History"
        subtitle="Your saved autonomous investigations, retrieved study counts, and compiled research reports."
        user={user}
        settings={settings}
        notifications={notifications}
        onMarkAllRead={onMarkAllRead}
        onOpenMobileMenu={onOpenMobileMenu}
        onNavigate={onNavigate}
        onLogout={onLogout}
        onRefresh={onRefresh}
        isRefreshing={isRefreshing}
        refreshLabel="Refresh research history from database"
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

      {/* Contextual Back Navigation */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onNewResearch}
          className="inline-flex items-center gap-1.5 rounded-full border border-outline bg-surface-glass/75 px-3.5 py-1.5 font-label text-[12px] font-medium text-on-surface hover:border-primary/60 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-primary" />
          <span>Back to Research</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('library')}
          className="inline-flex items-center gap-1.5 rounded-full border border-outline bg-surface-glass/75 px-3.5 py-1.5 font-label text-[12px] font-medium text-on-surface-muted hover:text-on-surface hover:border-primary/60 transition-colors"
        >
          <span>Open My Library</span>
        </button>
      </div>

      {refreshError && (
        <div
          role="alert"
          className="rounded-xl border border-error/45 bg-error/10 px-4 py-3 flex items-center gap-2.5 text-[13px] text-on-surface"
        >
          <AlertCircle className="w-4 h-4 text-error shrink-0" />
          <span>{refreshError}</span>
        </div>
      )}

      {/* Search & Status Filters */}
      <section className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div className="relative flex items-center flex-1 min-w-0 w-full sm:min-w-[240px] max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 text-primary pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search your past research questions..."
            className="w-full rounded-full border border-outline bg-surface-secondary/90 pl-10 pr-4 py-2 text-[16px] sm:text-[13px] text-on-surface placeholder:text-on-surface-muted/60 focus:border-primary focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: `All (${sessions.length})` },
              { id: 'completed', label: 'Completed' },
              { id: 'active', label: 'In Progress' },
              { id: 'attention', label: 'Cancelled / Partial / Failed' },
            ] as Array<{ id: StageFilter; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStageFilter(f.id)}
              className={`rounded-full px-3.5 py-1.5 font-label text-[12px] transition-colors ${
                stageFilter === f.id
                  ? 'bg-deep-violet border border-primary/60 text-on-surface font-medium'
                  : 'border border-outline bg-surface-secondary/70 text-on-surface-muted hover:text-on-surface'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </section>

      {filtered.length === 0 ? (
        <section className="glass-panel rounded-xl border border-outline bg-surface-glass/70 p-10 text-center flex flex-col items-center gap-3">
          <Clock className="w-8 h-8 text-secondary/80" />
          <h2 className="font-headline text-[24px] text-on-surface">
            {sessions.length === 0 ? 'No research sessions yet' : 'No matching sessions'}
          </h2>
          <p className="font-body text-[14px] text-on-surface-muted max-w-lg">
            {sessions.length === 0
              ? 'Ask your first scientific question on the Research Dashboard. Every completed or partially completed investigation is saved automatically to your personal workspace.'
              : 'Try adjusting your search keywords or stage filter.'}
          </p>
          {sessions.length === 0 && (
            <button
              type="button"
              onClick={onNewResearch}
              className="mt-2 inline-flex items-center gap-2 rounded-full bg-primary text-on-primary px-5 py-2 font-label text-[13px] font-semibold hover:bg-tertiary hover:text-on-tertiary transition-colors"
            >
              <FlaskConical className="w-4 h-4" />
              <span>Start Research Inquiry</span>
            </button>
          )}
        </section>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((s) => {
            const isCurrent = s.id === activeSessionId;
            const stageMeta = getHistoryStageMeta(s.stage);
            const dateStr = new Date(s.createdAt).toLocaleString(undefined, {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });
            return (
              <article
                key={s.id}
                onClick={() => onOpenSession(s.id, 'history')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenSession(s.id, 'history');
                  }
                }}
                tabIndex={0}
                role="button"
                aria-label={`Open research session: ${s.question}`}
                className={`glass-panel rounded-xl border p-4 sm:p-5 flex flex-col justify-between gap-4 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isCurrent
                    ? 'border-primary/70 bg-deep-violet/45'
                    : 'border-outline bg-surface-glass/75 hover:border-primary/55 hover:bg-surface-glass/90'
                }`}
              >
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`font-mono text-[11px] uppercase px-2.5 py-0.5 rounded-full border ${stageMeta.badgeClass}`}
                    >
                      {stageMeta.label}
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                      {dateStr}
                    </span>
                  </div>

                  <h2 className="font-title text-[16px] font-semibold text-on-surface leading-snug">
                    {s.question}
                  </h2>

                  <div className="flex flex-wrap items-center gap-3 font-mono text-[12px] text-on-surface-muted tabular-nums mt-1">
                    <span>{s.papersCount} papers</span>
                    <span>· {s.gapsCount} gaps</span>
                    <span>· {s.hypothesesCount} proposals</span>
                    {s.hasReport && (
                      <span className="inline-flex items-center gap-1 text-secondary">
                        <FileText className="w-3.5 h-3.5" />
                        Report ready
                      </span>
                    )}
                  </div>
                </div>

                <footer className="flex items-center justify-between gap-3 pt-3 border-t border-outline/60">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/50 bg-surface-secondary/80 px-4 py-1.5 font-label text-[12px] font-medium text-on-surface">
                    <span>{isCurrent ? 'Open Active View' : 'Open Saved Session'}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-primary" />
                  </span>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession(s.id);
                    }}
                    aria-label={`Delete research session ${s.question}`}
                    className="inline-flex items-center gap-1 font-label text-[12px] text-on-surface-muted hover:text-error transition-colors px-2 py-1 rounded-lg hover:bg-error/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </footer>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
