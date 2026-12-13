import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CheckCheck,
  ChevronDown,
  History,
  Home,
  KeyRound,
  LogOut,
  Menu,
  RefreshCw,
  Settings as SettingsIcon,
  User as UserIcon,
  UserPen,
} from 'lucide-react';
import type { AuthUser, NavRoute, NotificationItem, UserSettings } from '../types/research';
import { UserAvatar } from './UserAvatar';

interface PageHeaderProps {
  title: string;
  subtitle: string;
  variant?: 'hero' | 'standard';
  user: AuthUser | null;
  settings: UserSettings;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  onOpenMobileMenu: () => void;
  onNavigate: (route: NavRoute) => void;
  onLogout: () => void;
  onSignInClick?: () => void;
  onBackToHome?: () => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  refreshLabel?: string;
  headerActions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  variant = 'standard',
  user,
  notifications,
  onMarkAllRead,
  onOpenMobileMenu,
  onNavigate,
  onLogout,
  onSignInClick,
  onBackToHome,
  onRefresh,
  isRefreshing = false,
  refreshLabel = 'Refresh data',
  headerActions,
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const actionsRef = useRef<HTMLDivElement | null>(null);

  const unreadCount = notifications.filter((n) => n.unread).length;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (actionsRef.current && !actionsRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifOpen(false);
        setProfileMenuOpen(false);
      }
    };
    if (notifOpen || profileMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [notifOpen, profileMenuOpen]);

  const handleMenuNavigate = (route: NavRoute, hashAnchor?: string) => {
    setProfileMenuOpen(false);
    onNavigate(route);
    if (hashAnchor) {
      window.setTimeout(() => {
        document.getElementById(hashAnchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  };

  return (
    <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4 relative z-20">
      <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation"
          className="md:hidden mt-0.5 inline-flex items-center justify-center w-11 h-11 rounded-lg border border-outline bg-surface-glass/80 text-on-surface hover:border-primary/60 transition-colors shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h1
            className={`font-display text-on-surface text-balance ${
              variant === 'hero'
                ? 'text-[28px] sm:text-[36px] md:text-[40px] lg:text-[52px] leading-[1.12] tracking-[-0.5px] font-semibold'
                : 'text-[24px] sm:text-[28px] md:text-[32px] lg:text-[38px] leading-[1.15] tracking-[-0.25px] font-semibold'
            }`}
          >
            {title}
          </h1>
          <p
            className={`font-body mt-1 text-pretty ${
              variant === 'hero'
                ? 'text-[14px] sm:text-[15px] lg:text-[16px] text-on-surface max-w-xl leading-[1.52] sm:leading-[1.6]'
                : 'text-[13.5px] sm:text-[14px] text-on-surface-muted leading-[1.5] sm:leading-[1.55]'
            }`}
          >
            {subtitle}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-2.5 shrink-0 sm:pt-1" ref={actionsRef}>
        {headerActions}

        {onBackToHome && (
          <button
            type="button"
            onClick={onBackToHome}
            aria-label="Return to Aletheia Home"
            title="Return to Aletheia Home"
            className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-surface-glass/75 backdrop-blur-md px-3 sm:px-3.5 py-2 min-h-[40px] font-label text-[12px] font-medium text-on-surface/85 hover:text-on-surface hover:border-primary/55 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Home className="w-3.5 h-3.5 text-secondary shrink-0" />
            <span>Home</span>
          </button>
        )}

        {onRefresh && user && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label={refreshLabel}
            title={isRefreshing ? 'Refreshing...' : refreshLabel}
            className="inline-flex items-center justify-center w-10 h-10 rounded-full border border-primary/25 bg-surface-glass/75 backdrop-blur-md text-on-surface/80 hover:text-on-surface hover:border-primary/55 disabled:opacity-55 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <RefreshCw className={`w-[18px] h-[18px] ${isRefreshing ? 'animate-spin text-secondary' : ''}`} />
          </button>
        )}

        {!user ? (
          <button
            type="button"
            onClick={onSignInClick}
            className="inline-flex items-center gap-2 rounded-full border border-secondary/55 bg-deep-violet/80 hover:bg-deep-violet px-3.5 sm:px-4 py-2 min-h-[40px] font-label text-[13px] font-semibold text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap"
          >
            <UserIcon className="w-4 h-4 text-secondary shrink-0" />
            <span>Sign In</span>
          </button>
        ) : (
          <>
        {/* Notifications Bell */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((prev) => !prev);
              setProfileMenuOpen(false);
            }}
            aria-label="Notifications"
            aria-expanded={notifOpen}
            className="relative inline-flex items-center justify-center w-10 h-10 rounded-full border border-primary/25 bg-surface-glass/75 backdrop-blur-md text-on-surface/85 hover:text-on-surface hover:border-primary/55 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span
                aria-label={`${unreadCount} unread notifications`}
                className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-secondary"
              />
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-[min(20rem,calc(100vw-1.5rem))] rounded-xl border border-outline bg-surface-secondary/95 backdrop-blur-xl shadow-2xl p-4 z-50">
              <div className="flex items-center justify-between pb-3 border-b border-outline/70">
                <span className="font-title text-[14px] font-semibold text-on-surface">
                  Research Alerts
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="inline-flex items-center gap-1 font-label text-[12px] text-primary hover:text-secondary transition-colors"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Mark read</span>
                  </button>
                )}
              </div>
              {notifications.length === 0 ? (
                <p className="font-body text-[12px] text-on-surface-muted py-4 text-center">
                  No alerts yet. Completed live research runs will notify you here.
                </p>
              ) : (
                <ul className="divide-y divide-outline/60 max-h-72 overflow-y-auto mt-1">
                  {notifications.map((n) => (
                    <li key={n.id} className="py-2.5 flex flex-col gap-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-label text-[13px] ${
                            n.unread ? 'text-on-surface font-semibold' : 'text-on-surface-muted'
                          }`}
                        >
                          {n.title}
                        </span>
                        <span className="font-mono text-[11px] text-on-surface-muted shrink-0 tabular-nums">
                          {n.time}
                        </span>
                      </div>
                      <p className="font-body text-[12px] text-on-surface-muted leading-snug">
                        {n.detail}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* User Profile Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileMenuOpen((prev) => !prev);
              setNotifOpen(false);
            }}
            aria-label={`Account menu for ${user.displayName}`}
            aria-haspopup="menu"
            aria-expanded={profileMenuOpen}
            className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-surface-glass/75 backdrop-blur-md pl-0.5 pr-2 py-0.5 hover:border-secondary/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <UserAvatar user={user} size="md" />
            <ChevronDown
              className={`w-3.5 h-3.5 text-on-surface-muted transition-transform ${
                profileMenuOpen ? 'rotate-180 text-secondary' : ''
              }`}
            />
          </button>

          {profileMenuOpen && (
            <div
              role="menu"
              aria-label="User account actions"
              className="absolute right-0 mt-2 w-[min(16rem,calc(100vw-1.5rem))] rounded-xl border border-outline bg-surface-secondary/95 backdrop-blur-xl shadow-2xl p-2 z-50"
            >
              <div className="flex items-center gap-3 px-3 py-2.5 border-b border-outline/70 mb-1.5">
                <UserAvatar user={user} size="md" />
                <div className="min-w-0">
                  <p className="font-title text-[14px] font-semibold text-on-surface truncate">
                    {user.displayName}
                  </p>
                  <p className="font-body text-[12px] text-on-surface-muted truncate">
                    {user.email}
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="menuitem"
                onClick={() => handleMenuNavigate('profile')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-label text-[13px] text-on-surface/90 hover:text-on-surface hover:bg-surface-glass/70 transition-colors text-left"
              >
                <UserIcon className="w-4 h-4 text-primary shrink-0" />
                <span>Profile Settings</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => handleMenuNavigate('profile', 'profile-edit-section')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-label text-[13px] text-on-surface/90 hover:text-on-surface hover:bg-surface-glass/70 transition-colors text-left"
              >
                <UserPen className="w-4 h-4 text-secondary shrink-0" />
                <span>Edit Profile &amp; Photo</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => handleMenuNavigate('history')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-label text-[13px] text-on-surface/90 hover:text-on-surface hover:bg-surface-glass/70 transition-colors text-left"
              >
                <History className="w-4 h-4 text-primary shrink-0" />
                <span>Research History</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => handleMenuNavigate('settings')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-label text-[13px] text-on-surface/90 hover:text-on-surface hover:bg-surface-glass/70 transition-colors text-left"
              >
                <SettingsIcon className="w-4 h-4 text-primary shrink-0" />
                <span>Account Settings</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => handleMenuNavigate('profile', 'security-password-section')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-label text-[13px] text-on-surface/90 hover:text-on-surface hover:bg-surface-glass/70 transition-colors text-left"
              >
                <KeyRound className="w-4 h-4 text-secondary shrink-0" />
                <span>Change Password</span>
              </button>

              <div className="border-t border-outline/70 mt-1.5 pt-1.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    onLogout();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-label text-[13px] text-error hover:bg-error/15 transition-colors text-left"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>Log Out</span>
                </button>
              </div>
            </div>
          )}
        </div>
          </>
        )}
      </div>
    </header>
  );
};
