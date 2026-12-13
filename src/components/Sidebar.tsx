import React, { useState } from 'react';
import {
  ArrowRight,
  ArrowLeftRight,
  Home,
  Lightbulb,
  Lock,
  BookOpen,
  Network,
  Radar,
  Search,
  Settings,
  X,
} from 'lucide-react';
import type { NavRoute } from '../types/research';
import { ASSET_URLS } from '../data/seedResearch';

interface SidebarProps {
  activeRoute: NavRoute;
  isGuest?: boolean;
  onNavigate: (route: NavRoute) => void;
  onBackToHome?: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  route: NavRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PRIMARY_NAV: NavItem[] = [
  { route: 'dashboard', label: 'Research', icon: Search },
  { route: 'knowledge-graph', label: 'Knowledge Graph', icon: Network },
  { route: 'compare', label: 'Compare Studies', icon: ArrowLeftRight },
  { route: 'gaps', label: 'Research Gaps', icon: Radar },
  { route: 'hypotheses', label: 'Hypotheses', icon: Lightbulb },
  { route: 'library', label: 'My Library', icon: BookOpen },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeRoute,
  isGuest = false,
  onNavigate,
  onBackToHome,
  mobileOpen,
  onCloseMobile,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const isResearchSection = activeRoute === 'dashboard' || activeRoute === 'report';

  const handleNav = (route: NavRoute) => {
    onNavigate(route);
    onCloseMobile();
  };

  return (
    <>
      {/* Persistent Tablet & Laptop Left Sidebar */}
      <aside
        aria-label="Primary sidebar"
        className="hidden md:flex md:flex-col md:w-[240px] lg:w-[21%] lg:min-w-[290px] lg:max-w-[335px] md:shrink-0 md:sticky md:top-0 md:h-screen relative border-r border-outline/80 bg-surface-secondary overflow-hidden z-30"
      >
        {!imgFailed ? (
          <img
            src={ASSET_URLS.sidebarLibrary}
            alt=""
            aria-hidden="true"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-left-bottom pointer-events-none"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-deep-violet/70 via-surface-secondary to-surface pointer-events-none"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-surface/45 to-surface/80 pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-to-b from-surface/65 via-surface/25 to-transparent pointer-events-none" />

        <div className="relative z-10 flex flex-col flex-1 py-5 lg:py-7 justify-between">
          <div className="flex flex-col gap-5 lg:gap-7">
            <button
              type="button"
              onClick={() => handleNav('dashboard')}
              className="flex flex-col items-center text-center px-4 lg:px-6 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
            >
              <svg className="w-20 lg:w-24 h-7 lg:h-8 text-secondary mb-0.5" viewBox="0 0 120 36" fill="none" aria-hidden="true">
                <path d="M16 30C34 10 74 6 104 20" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                <path
                  d="M84 4L86.2 10.2L92.5 12.5L86.2 14.8L84 21L81.8 14.8L75.5 12.5L81.8 10.2L84 4Z"
                  fill="currentColor"
                />
              </svg>
              <span className="font-wordmark text-[42px] lg:text-[54px] xl:text-[62px] leading-[1.05] tracking-[-0.5px] font-semibold text-secondary">
                Aletheia
              </span>
              <span className="font-body text-[13px] lg:text-[14px] text-on-surface/90 leading-snug mt-1">
                Research Agent for
                <br />
                AGI &amp; Beyond
              </span>
            </button>

            <nav aria-label="Primary navigation" className="flex flex-col gap-1">
              {PRIMARY_NAV.map((item) => {
                const Icon = item.icon;
                const active =
                  item.route === 'dashboard' ? isResearchSection : activeRoute === item.route;

                if (active) {
                  return (
                    <button
                      key={item.route}
                      type="button"
                      onClick={() => handleNav(item.route)}
                      aria-current="page"
                      className="w-full text-left flex items-center justify-between gap-2.5 pl-5 lg:pl-9 pr-4 lg:pr-5 py-2.5 lg:py-3 bg-gradient-to-r from-deep-violet/90 via-tertiary/30 to-primary/25 border-y border-primary/45 border-r-2 border-r-on-surface/90 text-on-surface shadow-lg shadow-tertiary/20 backdrop-blur-md transition-colors duration-150"
                    >
                      <span className="flex items-center gap-3 lg:gap-3.5 whitespace-nowrap">
                        <Icon className="w-[18px] h-[18px] lg:w-5 lg:h-5 text-primary shrink-0" />
                        <span className="font-label text-[15px] lg:text-[17px] font-medium whitespace-nowrap">
                          {item.label}
                        </span>
                      </span>
                      <ArrowRight className="w-4 h-4 text-on-surface/90 shrink-0" />
                    </button>
                  );
                }

                return (
                  <button
                    key={item.route}
                    type="button"
                    onClick={() => handleNav(item.route)}
                    className="w-full text-left flex items-center justify-between gap-2 pl-5 lg:pl-9 pr-4 lg:pr-5 py-2 lg:py-2.5 text-on-surface/80 hover:text-on-surface hover:bg-surface-glass/45 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="flex items-center gap-3 lg:gap-3.5 whitespace-nowrap">
                      <Icon className="w-[18px] h-[18px] lg:w-5 lg:h-5 shrink-0" />
                      <span className="font-label text-[15px] lg:text-[17px] font-normal whitespace-nowrap">
                        {item.label}
                      </span>
                    </span>
                    {isGuest && item.route === 'library' && (
                      <Lock className="w-3.5 h-3.5 text-secondary/75 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="mt-auto pb-8 lg:pb-12 pl-5 lg:pl-9 pr-4 lg:pr-5 flex flex-col gap-1.5">
            {onBackToHome && (
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onBackToHome();
                }}
                className="inline-flex items-center gap-2.5 lg:gap-3 px-3.5 lg:px-4 py-2 rounded-lg text-on-surface/80 hover:text-on-surface hover:bg-surface-glass/55 backdrop-blur-sm transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Home className="w-[18px] h-[18px] lg:w-5 lg:h-5 text-secondary shrink-0" />
                <span className="font-label text-[15px] lg:text-[16px] font-normal">Home</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleNav('settings')}
              aria-current={activeRoute === 'settings' ? 'page' : undefined}
              className={`inline-flex items-center gap-2.5 lg:gap-3 px-3.5 lg:px-4 py-2 lg:py-2.5 rounded-lg backdrop-blur-sm transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                activeRoute === 'settings'
                  ? 'bg-gradient-to-r from-deep-violet/90 via-tertiary/30 to-primary/25 border border-primary/45 text-on-surface shadow-lg shadow-tertiary/20'
                  : 'text-on-surface/85 hover:text-on-surface hover:bg-surface-glass/55'
              }`}
            >
              <Settings className={`w-[18px] h-[18px] lg:w-5 lg:h-5 shrink-0 ${activeRoute === 'settings' ? 'text-primary' : ''}`} />
              <span className={`font-label text-[15px] lg:text-[17px] ${activeRoute === 'settings' ? 'font-medium' : 'font-normal'}`}>
                Settings
              </span>
              {isGuest && (
                <Lock className="w-3.5 h-3.5 text-secondary/75 shrink-0 ml-1" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Phone-Only Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-surface/80 backdrop-blur-sm"
          />
          <div className="relative w-72 max-w-[84vw] h-[100dvh] overflow-y-auto bg-surface-secondary border-r border-outline p-5 flex flex-col gap-5 z-10">
            <div className="flex items-center justify-between">
              <span className="font-display text-[28px] font-semibold text-secondary">Aletheia</span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation"
                className="w-11 h-11 rounded-lg border border-outline flex items-center justify-center text-on-surface hover:bg-surface-glass"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav aria-label="Mobile navigation" className="flex flex-col gap-1.5 flex-1">
              {PRIMARY_NAV.map((item) => {
                const Icon = item.icon;
                const active =
                  item.route === 'dashboard' ? isResearchSection : activeRoute === item.route;
                return (
                  <button
                    key={item.route}
                    type="button"
                    onClick={() => handleNav(item.route)}
                    className={`w-full text-left flex items-center justify-between gap-3 px-4 py-3 min-h-[44px] rounded-lg font-label text-[14px] transition-colors ${
                      active
                        ? 'bg-deep-violet text-on-surface border border-primary/40'
                        : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-glass/50'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {isGuest && item.route === 'library' && (
                      <Lock className="w-3.5 h-3.5 text-secondary/75 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                );
              })}

              {onBackToHome && (
                <button
                  type="button"
                  onClick={() => {
                    onCloseMobile();
                    onBackToHome();
                  }}
                  className="w-full text-left flex items-center gap-3 px-4 py-3 min-h-[44px] rounded-lg font-label text-[14px] text-secondary hover:bg-surface-glass/50"
                >
                  <Home className="w-4 h-4 shrink-0" />
                  <span>Back to Home</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleNav('settings')}
                className={`mt-auto w-full text-left flex items-center justify-between gap-3 px-4 py-3 min-h-[44px] rounded-lg font-label text-[14px] border-t border-outline pt-4 ${
                  activeRoute === 'settings'
                    ? 'bg-deep-violet text-on-surface'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Settings className="w-4 h-4 shrink-0" />
                  <span>Settings</span>
                </span>
                {isGuest && (
                  <Lock className="w-3.5 h-3.5 text-secondary/75 shrink-0" aria-hidden="true" />
                )}
              </button>
            </nav>
          </div>
        </div>
      )}
    </>
  );
};
