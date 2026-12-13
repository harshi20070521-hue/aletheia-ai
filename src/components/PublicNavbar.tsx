import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  Compass,
  History,
  Home,
  Info,
  LogOut,
  Menu,
  Search,
  Settings,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { AuthUser, NavRoute } from '../types/research';
import { AletheiaBrand } from './AletheiaBrand';
import { UserAvatar } from './UserAvatar';

export type PublicNavSection = 'home' | 'explore' | 'features' | 'about';

interface PublicNavbarProps {
  activeSection: PublicNavSection;
  user: AuthUser | null;
  onSelectSection: (section: PublicNavSection) => void;
  onOpenSignIn: () => void;
  onOpenWorkspace: (route?: NavRoute) => void;
  onLogout: () => void;
}

const CENTER_LINKS: Array<{
  id: PublicNavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'features', label: 'Features', icon: Sparkles },
  { id: 'about', label: 'About', icon: Info },
];

export const PublicNavbar: React.FC<PublicNavbarProps> = ({
  activeSection,
  user,
  onSelectSection,
  onOpenSignIn,
  onOpenWorkspace,
  onLogout,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [mobileMenuOpen]);

  const handleLinkClick = (section: PublicNavSection) => {
    setMobileMenuOpen(false);
    onSelectSection(section);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#43246B]/55 bg-[#0B0712]/85 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-[60px] md:h-[72px] flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Official Aletheia Brand */}
        <button
          type="button"
          onClick={() => handleLinkClick('home')}
          aria-label="Aletheia Home"
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] rounded-lg py-1 shrink-0"
        >
          <AletheiaBrand size="md" />
        </button>

        {/* Center: Primary Navigation */}
        <nav aria-label="Primary website navigation" className="hidden md:flex items-center gap-1.5">
          {CENTER_LINKS.map((link) => {
            const Icon = link.icon;
            const active = activeSection === link.id;
            return (
              <button
                key={link.id}
                type="button"
                onClick={() => handleLinkClick(link.id)}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 font-label text-[14px] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6] ${
                  active
                    ? 'bg-[#2B174A]/90 border border-[#8B5CF6]/55 text-[#FFF4DF] shadow-[0_0_20px_rgba(139,92,246,0.28)] font-medium'
                    : 'border border-transparent text-[#C5B8D6] hover:text-[#FFF4DF] hover:bg-[#1C1030]/70'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-[#C4B5FD]' : 'text-[#C5B8D6]/75'}`} />
                <span>{link.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right: Sign In (guest) OR Authenticated Profile Menu */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {!user ? (
            <button
              type="button"
              onClick={onOpenSignIn}
              className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full border border-[#C4B5FD]/40 bg-[#1C1030]/75 hover:bg-[#2B174A]/90 hover:border-[#F3D6A0]/65 px-3 sm:px-5 py-2 min-h-[40px] font-label text-[13px] sm:text-[14px] font-medium text-[#FFF4DF] whitespace-nowrap transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
            >
              <UserIcon className="w-4 h-4 text-[#F3D6A0] shrink-0" />
              <span>Sign In</span>
            </button>
          ) : (
            <div className="relative flex items-center gap-2" ref={menuRef}>
              <button
                type="button"
                onClick={() => onOpenWorkspace('dashboard')}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#F3D6A0]/45 bg-[#1C1030]/80 hover:bg-[#2B174A] px-3.5 py-1.5 font-label text-[13px] font-medium text-[#F3D6A0] transition-colors"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Workspace</span>
              </button>

              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                aria-label={`Account menu for ${user.displayName}`}
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#8B5CF6]/45 bg-[#1C1030]/85 pl-0.5 pr-2.5 py-0.5 hover:border-[#F3D6A0]/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
              >
                <UserAvatar user={user} size="sm" />
                <span className="hidden sm:inline font-label text-[13px] text-[#FFF4DF] max-w-[110px] truncate">
                  {user.displayName}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#C5B8D6] transition-transform ${
                    profileMenuOpen ? 'rotate-180 text-[#F3D6A0]' : ''
                  }`}
                />
              </button>

              {profileMenuOpen && (
                <div
                  role="menu"
                  aria-label="Account navigation"
                  className="absolute right-0 top-full mt-2 w-[min(16rem,calc(100vw-1.5rem))] rounded-xl border border-[#43246B] bg-[#130A22]/96 backdrop-blur-xl shadow-2xl p-2 z-50"
                >
                  <div className="flex items-center gap-3 px-3 py-2.5 border-b border-[#43246B]/70 mb-1.5">
                    <UserAvatar user={user} size="md" />
                    <div className="min-w-0">
                      <p className="font-title text-[14px] font-semibold text-[#FFF4DF] truncate">
                        {user.displayName}
                      </p>
                      <p className="font-body text-[12px] text-[#C5B8D6] truncate">{user.email}</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onOpenWorkspace('dashboard');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-label text-[13px] text-[#FFF4DF]/90 hover:bg-[#2B174A]/70 transition-colors text-left"
                  >
                    <Search className="w-4 h-4 text-[#C4B5FD]" />
                    <span>Open Research Workspace</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onOpenWorkspace('history');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-label text-[13px] text-[#FFF4DF]/90 hover:bg-[#2B174A]/70 transition-colors text-left"
                  >
                    <History className="w-4 h-4 text-[#C4B5FD]" />
                    <span>Research History</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onOpenWorkspace('library');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-label text-[13px] text-[#FFF4DF]/90 hover:bg-[#2B174A]/70 transition-colors text-left"
                  >
                    <BookOpen className="w-4 h-4 text-[#F3D6A0]" />
                    <span>My Library</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onOpenWorkspace('profile');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-label text-[13px] text-[#FFF4DF]/90 hover:bg-[#2B174A]/70 transition-colors text-left"
                  >
                    <UserIcon className="w-4 h-4 text-[#C4B5FD]" />
                    <span>Profile Settings</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onOpenWorkspace('settings');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-label text-[13px] text-[#FFF4DF]/90 hover:bg-[#2B174A]/70 transition-colors text-left"
                  >
                    <Settings className="w-4 h-4 text-[#F3D6A0]" />
                    <span>Account Settings</span>
                  </button>

                  <div className="border-t border-[#43246B]/70 mt-1.5 pt-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        onLogout();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg font-label text-[13px] text-error hover:bg-error/15 transition-colors text-left"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Mobile Hamburger */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-full border border-[#43246B] bg-[#1C1030]/80 text-[#FFF4DF] shrink-0"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Navigation */}
      {mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-[#43246B]/60 bg-[#0B0712]/96 backdrop-blur-xl px-4 py-3 flex flex-col gap-1.5 max-h-[calc(100dvh-60px)] overflow-y-auto"
        >
          {CENTER_LINKS.map((link) => {
            const Icon = link.icon;
            const active = activeSection === link.id;
            return (
              <button
                key={link.id}
                type="button"
                onClick={() => handleLinkClick(link.id)}
                className={`w-full flex items-center gap-3 px-4 py-3 min-h-[44px] rounded-xl font-label text-[14px] text-left transition-colors ${
                  active
                    ? 'bg-[#2B174A] text-[#FFF4DF] border border-[#8B5CF6]/50'
                    : 'text-[#C5B8D6] hover:text-[#FFF4DF] hover:bg-[#1C1030]/70'
                }`}
              >
                <Icon className="w-4 h-4 text-[#C4B5FD] shrink-0" />
                <span>{link.label}</span>
              </button>
            );
          })}
          {user ? (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenWorkspace('dashboard');
              }}
              className="w-full flex items-center gap-3 px-4 py-3 min-h-[44px] rounded-xl font-label text-[14px] text-left text-[#F3D6A0] bg-[#1C1030]/80 border border-[#F3D6A0]/35 mt-1"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span>Open Research Workspace</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenSignIn();
              }}
              className="w-full flex items-center gap-3 px-4 py-3 min-h-[44px] rounded-xl font-label text-[14px] text-left text-[#F3D6A0] bg-[#1C1030]/80 border border-[#F3D6A0]/35 mt-1"
            >
              <UserIcon className="w-4 h-4 shrink-0" />
              <span>Sign In / Create Account</span>
            </button>
          )}
        </nav>
      )}
    </header>
  );
};
