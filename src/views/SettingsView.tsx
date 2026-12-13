import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import type {
  AuthUser,
  CitationFormat,
  NavRoute,
  NotificationItem,
  UserSettings,
} from '../types/research';
import type { ReadinessResponse } from '../api/client';
import { PageHeader } from '../components/PageHeader';
import { UserAvatar } from '../components/UserAvatar';

interface SettingsViewProps {
  user: AuthUser;
  settings: UserSettings;
  readiness: ReadinessResponse | null;
  notifications: NotificationItem[];
  onSaveSettings: (next: UserSettings) => void;
  onNavigate: (route: NavRoute) => void;
  onMarkAllRead: () => void;
  onOpenMobileMenu: () => void;
  onLogout: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  settings,
  readiness,
  notifications,
  onSaveSettings,
  onNavigate,
  onMarkAllRead,
  onOpenMobileMenu,
  onLogout,
}) => {
  const [draft, setDraft] = useState<UserSettings>(settings);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(draft);
  };

  return (
    <form
      onSubmit={handleSave}
      className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-8 flex flex-col gap-5 sm:gap-6"
    >
      <PageHeader
        title="Settings"
        subtitle="Configure researcher profile, academic database sources, retrieval depth, citation format, and accessibility."
        user={user}
        settings={draft}
        notifications={notifications}
        onMarkAllRead={onMarkAllRead}
        onOpenMobileMenu={onOpenMobileMenu}
        onNavigate={onNavigate}
        onLogout={onLogout}
      />

      {/* Server & Academic API Readiness */}
      {readiness && (
        <section className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {readiness.geminiConfigured && readiness.ready ? (
              <CheckCircle2 className="w-5 h-5 text-success shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-secondary shrink-0" />
            )}
            <div>
              <h2 className="font-title text-[14px] font-semibold text-on-surface">
                System Readiness · Model: {readiness.geminiModel}
              </h2>
              <p className="font-body text-[12px] text-on-surface-muted">
                {readiness.geminiConfigured
                  ? 'Server Gemini synthesis key configured. arXiv, OpenAlex, Semantic Scholar, and Crossref tools active. Cloud persistence powered by Supabase.'
                  : 'GEMINI_API_KEY not set in server environment. Add it via Settings > Secrets to run live synthesis.'}
              </p>
            </div>
          </div>
          <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
            {readiness.persistence.sessionsCount} cloud sessions · {readiness.persistence.libraryItemsCount} library items
          </span>
        </section>
      )}

      {/* User Profile */}
      <section className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-4 sm:p-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="font-headline text-[21px] sm:text-[22px] font-semibold text-secondary">
            Researcher Profile
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="font-label text-[12px] text-primary hover:underline"
          >
            Manage Picture &amp; Password
          </button>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <UserAvatar user={{ ...user, displayName: draft.displayName || user.displayName }} size="lg" />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-[12px] font-medium text-on-surface">
                Display Name
              </span>
              <input
                type="text"
                value={draft.displayName}
                onChange={(e) => setDraft({ ...draft, displayName: e.target.value })}
                className="rounded-lg border border-outline bg-surface-secondary/90 px-3.5 py-2 text-[16px] sm:text-[14px] text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-[12px] font-medium text-on-surface">
                Affiliation / Specialization
              </span>
              <input
                type="text"
                value={draft.specialization}
                onChange={(e) => setDraft({ ...draft, specialization: e.target.value })}
                className="rounded-lg border border-outline bg-surface-secondary/90 px-3.5 py-2 text-[16px] sm:text-[14px] text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Academic Databases & Research Depth */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
        <section className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-4 sm:p-6 flex flex-col gap-4">
          <h2 className="font-headline text-[22px] font-semibold text-secondary">
            Academic Data Sources
          </h2>
          <label className="flex items-center justify-between gap-3 py-1.5 cursor-pointer">
            <span className="font-body text-[14px] text-on-surface">
              arXiv Preprints (cs.AI, cs.LG, physics, math)
            </span>
            <input
              type="checkbox"
              checked={draft.sources.arxiv}
              onChange={(e) =>
                setDraft({ ...draft, sources: { ...draft.sources, arxiv: e.target.checked } })
              }
              className="rounded border-outline bg-surface-secondary text-primary focus:ring-primary"
            />
          </label>
          <label className="flex items-center justify-between gap-3 py-1.5 cursor-pointer">
            <span className="font-body text-[14px] text-on-surface">
              OpenAlex Open Catalog
            </span>
            <input
              type="checkbox"
              checked={draft.sources.openalex}
              onChange={(e) =>
                setDraft({ ...draft, sources: { ...draft.sources, openalex: e.target.checked } })
              }
              className="rounded border-outline bg-surface-secondary text-primary focus:ring-primary"
            />
          </label>
          <label className="flex items-center justify-between gap-3 py-1.5 cursor-pointer">
            <span className="font-body text-[14px] text-on-surface">
              Semantic Scholar Citation Graph
            </span>
            <input
              type="checkbox"
              checked={draft.sources.semanticScholar}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  sources: { ...draft.sources, semanticScholar: e.target.checked },
                })
              }
              className="rounded border-outline bg-surface-secondary text-primary focus:ring-primary"
            />
          </label>
          <label className="flex items-center justify-between gap-3 py-1.5 cursor-pointer">
            <span className="font-body text-[14px] text-on-surface">
              Crossref Metadata &amp; DOI Verification
            </span>
            <input
              type="checkbox"
              checked={draft.sources.crossref}
              onChange={(e) =>
                setDraft({ ...draft, sources: { ...draft.sources, crossref: e.target.checked } })
              }
              className="rounded border-outline bg-surface-secondary text-primary focus:ring-primary"
            />
          </label>
        </section>

        <section className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-4 sm:p-6 flex flex-col gap-4">
          <h2 className="font-headline text-[21px] sm:text-[22px] font-semibold text-secondary">
            Synthesis Depth &amp; Citations
          </h2>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-[12px] font-medium text-on-surface">
              Research Depth Mode
            </span>
            <select
              value={draft.researchDepth}
              onChange={(e) =>
                setDraft({ ...draft, researchDepth: e.target.value as 'standard' | 'deep' })
              }
              className="rounded-lg border border-outline bg-surface-secondary/90 px-3.5 py-2 text-[16px] sm:text-[14px] text-on-surface focus:border-primary focus:outline-none"
            >
              <option value="standard">Standard (Fast Multi-Source Synthesis)</option>
              <option value="deep">Deep (Extended Reasoning &amp; Multi-Query)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-[12px] font-medium text-on-surface">
              Maximum Papers Per Run ({draft.maxPapers})
            </span>
            <input
              type="range"
              min={4}
              max={12}
              step={1}
              value={draft.maxPapers}
              onChange={(e) => setDraft({ ...draft, maxPapers: Number(e.target.value) })}
              className="accent-primary"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-[12px] font-medium text-on-surface">
              Default Citation Format
            </span>
            <select
              value={draft.citationFormat}
              onChange={(e) =>
                setDraft({ ...draft, citationFormat: e.target.value as CitationFormat })
              }
              className="rounded-lg border border-outline bg-surface-secondary/90 px-3.5 py-2 text-[16px] sm:text-[14px] text-on-surface focus:border-primary focus:outline-none"
            >
              <option value="bibtex">BibTeX (.bib)</option>
              <option value="apa">APA 7th Edition</option>
              <option value="ieee">IEEE Numbered</option>
            </select>
          </label>
        </section>
      </div>

      {/* Research Preferences, Notifications & Accessibility */}
      <section className="rounded-xl border border-outline bg-surface-glass/75 backdrop-blur-md p-4 sm:p-6 flex flex-col gap-4">
        <h2 className="font-headline text-[22px] font-semibold text-secondary">
          Verification &amp; Accessibility
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-center justify-between gap-3 rounded-lg border border-outline/70 bg-surface-secondary/60 p-4 cursor-pointer">
            <span className="font-body text-[13px] text-on-surface">
              Require explicit contradiction check in analysis
            </span>
            <input
              type="checkbox"
              checked={draft.requireContradictionCheck}
              onChange={(e) =>
                setDraft({ ...draft, requireContradictionCheck: e.target.checked })
              }
              className="rounded border-outline bg-surface-secondary text-primary focus:ring-primary"
            />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-lg border border-outline/70 bg-surface-secondary/60 p-4 cursor-pointer">
            <span className="font-body text-[13px] text-on-surface">
              Notify when live research sessions complete
            </span>
            <input
              type="checkbox"
              checked={draft.notifyNewCitations}
              onChange={(e) => setDraft({ ...draft, notifyNewCitations: e.target.checked })}
              className="rounded border-outline bg-surface-secondary text-primary focus:ring-primary"
            />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-lg border border-outline/70 bg-surface-secondary/60 p-4 cursor-pointer">
            <span className="font-body text-[13px] text-on-surface">
              Reduce motion &amp; subtle animations
            </span>
            <input
              type="checkbox"
              checked={draft.reduceMotion}
              onChange={(e) => setDraft({ ...draft, reduceMotion: e.target.checked })}
              className="rounded border-outline bg-surface-secondary text-primary focus:ring-primary"
            />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-lg border border-outline/70 bg-surface-secondary/60 p-4 cursor-pointer">
            <span className="font-body text-[13px] text-on-surface">
              High-legibility serif reading scale
            </span>
            <input
              type="checkbox"
              checked={draft.highLegibilitySerif}
              onChange={(e) => setDraft({ ...draft, highLegibilitySerif: e.target.checked })}
              className="rounded border-outline bg-surface-secondary text-primary focus:ring-primary"
            />
          </label>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            className="rounded-full bg-primary text-on-primary px-6 py-2.5 font-label text-[14px] font-medium hover:bg-tertiary hover:text-on-tertiary transition-colors"
          >
            Save Preferences
          </button>
        </div>
      </section>
    </form>
  );
};
