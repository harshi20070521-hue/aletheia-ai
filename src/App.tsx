import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AcademicPaper,
  AuthUser,
  EvidenceInspectionTarget,
  HypothesisItem,
  LibraryCollection,
  LibraryItem,
  NavRoute,
  NotificationItem,
  ResearchGap,
  ResearchReport,
  ResearchSession,
  ResearchStage,
  UserSettings,
} from './types/research';
import {
  ASSET_URLS,
  INITIAL_NOTIFICATIONS,
  createDefaultUserSettings,
  createEmptyWorkspaceSession,
} from './data/seedResearch';
import {
  ApiError,
  cancelGuestResearchRun,
  cancelResearchRun,
  claimGuestResearchSessionApi,
  createCollectionApi,
  deleteCollectionApi,
  deleteLibraryItemApi,
  deleteResearchSessionApi,
  exchangeAuthSessionApi,
  fetchAuthStatus,
  fetchGuestResearchSession,
  fetchLibraryApi,
  fetchReadiness,
  fetchResearchSession,
  fetchSessionList,
  fetchSettingsApi,
  generateGuestHypothesisApi,
  generateHypothesisApi,
  logoutUserApi,
  renameCollectionApi,
  retryGuestResearchRun,
  retryResearchRun,
  saveLibraryItemApi,
  saveSettingsApi,
  saveStudyComparisonApi,
  startGuestResearchRun,
  startResearchRun,
} from './api/client';
import type { ReadinessResponse, SessionSummaryItem } from './api/client';
import { Sidebar } from './components/Sidebar';
import { Toast } from './components/Toast';
import type { ToastMessage } from './components/Toast';
import { EvidenceDrawer } from './components/EvidenceDrawer';
import { PaperDetailDrawer } from './components/PaperDetailDrawer';
import { SaveHistoryModal } from './components/SaveHistoryModal';
import type { PublicNavSection } from './components/PublicNavbar';
import { PublicLandingView } from './views/PublicLandingView';
import { AuthView } from './views/AuthView';
import type { RecoveryContext } from './views/AuthView';
import { ResearchDashboardView } from './views/ResearchDashboardView';
import { KnowledgeGraphView } from './views/KnowledgeGraphView';
import { CompareStudiesView } from './views/CompareStudiesView';
import { ResearchGapsView } from './views/ResearchGapsView';
import { HypothesesView } from './views/HypothesesView';
import { MyLibraryView } from './views/MyLibraryView';
import { FullResearchReportView } from './views/FullResearchReportView';
import { SettingsView } from './views/SettingsView';
import { ProfileView } from './views/ProfileView';
import { ResearchHistoryView } from './views/ResearchHistoryView';

const LEGACY_KEYS = [
  'aletheia_session_v2',
  'aletheia_library_items_v2',
  'aletheia_collections_v2',
  'aletheia_settings_v2',
  'aletheia_compare_ids_v2',
];

const PENDING_GUEST_SESSION_KEY = 'aletheia_pending_guest_session_id';

function savePendingGuestSessionId(sessionId: string | null) {
  try {
    if (sessionId && sessionId.startsWith('guest-')) {
      sessionStorage.setItem(PENDING_GUEST_SESSION_KEY, sessionId);
    } else {
      sessionStorage.removeItem(PENDING_GUEST_SESSION_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

function readPendingGuestSessionId(): string | null {
  try {
    const val = sessionStorage.getItem(PENDING_GUEST_SESSION_KEY);
    return val && val.startsWith('guest-') ? val : null;
  } catch {
    return null;
  }
}

function clearLegacyUnscopedStorage(userId?: string) {
  try {
    for (const key of LEGACY_KEYS) {
      localStorage.removeItem(key);
    }
    if (userId) {
      localStorage.removeItem(`aletheia_${userId}_active_session_id`);
    }
  } catch {
    // Ignore storage access errors
  }
}

type SurfaceMode = 'landing' | 'auth' | 'workspace';

interface ParsedHashRoute {
  surface: SurfaceMode;
  landingSection: PublicNavSection;
  authMode: 'login' | 'register';
  route: NavRoute;
  sessionId: string | null;
  collectionId: string | null;
  from: 'library' | 'history' | null;
}

const ACCOUNT_ONLY_ROUTES = new Set<NavRoute>(['library', 'history', 'settings', 'profile']);

const SIMPLE_ROUTES: NavRoute[] = [
  'dashboard',
  'knowledge-graph',
  'compare',
  'gaps',
  'hypotheses',
  'library',
  'report',
  'settings',
  'profile',
  'history',
];

function parseHashLocation(): ParsedHashRoute {
  const rawHash = window.location.hash || '';
  if (!rawHash || rawHash === '#' || rawHash === '#/' || rawHash === '#/home') {
    return {
      surface: 'landing',
      landingSection: 'home',
      authMode: 'login',
      route: 'dashboard',
      sessionId: null,
      collectionId: null,
      from: null,
    };
  }

  // Avoid misinterpreting Supabase OAuth/recovery hash tokens as app routes
  if (rawHash.includes('access_token=') || rawHash.includes('error_code=')) {
    return {
      surface: 'landing',
      landingSection: 'home',
      authMode: 'login',
      route: 'dashboard',
      sessionId: null,
      collectionId: null,
      from: null,
    };
  }

  const stripped = rawHash.replace(/^#\/?/, '');
  const [pathPart, queryPart = ''] = stripped.split('?');
  const segments = pathPart.split('/').filter(Boolean);
  const params = new URLSearchParams(queryPart);
  const rawFrom = params.get('from');
  const from: 'library' | 'history' | null =
    rawFrom === 'library' || rawFrom === 'history' ? rawFrom : null;
  const querySessionId = params.get('session') ? params.get('session')!.trim() : null;

  if (segments.length === 0) {
    return {
      surface: 'landing',
      landingSection: 'home',
      authMode: 'login',
      route: 'dashboard',
      sessionId: null,
      collectionId: null,
      from: null,
    };
  }

  const first = segments[0];

  if (first === 'features' || first === 'about') {
    return {
      surface: 'landing',
      landingSection: first,
      authMode: 'login',
      route: 'dashboard',
      sessionId: null,
      collectionId: null,
      from: null,
    };
  }

  if (first === 'signin' || first === 'login') {
    return {
      surface: 'auth',
      landingSection: 'home',
      authMode: 'login',
      route: 'dashboard',
      sessionId: null,
      collectionId: null,
      from: null,
    };
  }

  if (first === 'signup' || first === 'register') {
    return {
      surface: 'auth',
      landingSection: 'home',
      authMode: 'register',
      route: 'dashboard',
      sessionId: null,
      collectionId: null,
      from: null,
    };
  }

  if (first === 'explore') {
    return {
      surface: 'workspace',
      landingSection: 'explore',
      authMode: 'login',
      route: 'dashboard',
      sessionId: querySessionId,
      collectionId: null,
      from,
    };
  }

  if (first === 'research' && segments[1]) {
    return {
      surface: 'workspace',
      landingSection: 'explore',
      authMode: 'login',
      route: 'dashboard',
      sessionId: decodeURIComponent(segments[1]),
      collectionId: null,
      from,
    };
  }

  if (first === 'library' && segments[1] === 'collection' && segments[2]) {
    return {
      surface: 'workspace',
      landingSection: 'explore',
      authMode: 'login',
      route: 'library',
      sessionId: null,
      collectionId: decodeURIComponent(segments[2]),
      from: null,
    };
  }

  if (first === 'report' && segments[1]) {
    return {
      surface: 'workspace',
      landingSection: 'explore',
      authMode: 'login',
      route: 'report',
      sessionId: decodeURIComponent(segments[1]),
      collectionId: null,
      from,
    };
  }

  if (SIMPLE_ROUTES.includes(first as NavRoute)) {
    return {
      surface: 'workspace',
      landingSection: 'explore',
      authMode: 'login',
      route: first as NavRoute,
      sessionId: querySessionId,
      collectionId: null,
      from,
    };
  }

  return {
    surface: 'landing',
    landingSection: 'home',
    authMode: 'login',
    route: 'dashboard',
    sessionId: null,
    collectionId: null,
    from: null,
  };
}

function buildHashUrl(target: {
  route: NavRoute;
  sessionId?: string | null;
  collectionId?: string | null;
  from?: 'library' | 'history' | null;
}): string {
  if (target.route === 'dashboard') {
    if (target.sessionId && target.sessionId !== 'empty-workspace') {
      const qs = target.from ? `?from=${target.from}` : '';
      return `#/research/${encodeURIComponent(target.sessionId)}${qs}`;
    }
    return '#/explore';
  }

  if (target.route === 'library') {
    if (target.collectionId) {
      return `#/library/collection/${encodeURIComponent(target.collectionId)}`;
    }
    return '#/library';
  }

  if (target.route === 'report') {
    if (target.sessionId && target.sessionId !== 'empty-workspace') {
      const qs = target.from ? `?from=${target.from}` : '';
      return `#/report/${encodeURIComponent(target.sessionId)}${qs}`;
    }
    return '#/report';
  }

  if (
    (target.route === 'knowledge-graph' ||
      target.route === 'compare' ||
      target.route === 'gaps' ||
      target.route === 'hypotheses') &&
    target.sessionId &&
    target.sessionId !== 'empty-workspace'
  ) {
    return `#/${target.route}?session=${encodeURIComponent(target.sessionId)}`;
  }

  return `#/${target.route}`;
}

interface ParsedSupabaseCallback {
  kind: 'recovery' | 'session' | 'recovery_error' | 'none';
  accessToken?: string;
  refreshToken?: string;
  tokenHash?: string;
  errorMessage?: string;
}

function parseSupabaseCallbackFromUrl(): ParsedSupabaseCallback {
  try {
    const hashRaw = window.location.hash.replace(/^#/, '');
    const hashParams = new URLSearchParams(hashRaw);
    const searchParams = new URLSearchParams(window.location.search);

    const errorCode = hashParams.get('error_code') || searchParams.get('error_code') || '';
    const errorParam = hashParams.get('error') || searchParams.get('error') || '';
    const errorDesc =
      hashParams.get('error_description') || searchParams.get('error_description') || '';

    if (errorCode || errorParam) {
      const cleanDesc = errorDesc ? errorDesc.replace(/\+/g, ' ') : '';
      return {
        kind: 'recovery_error',
        errorMessage:
          errorCode === 'otp_expired'
            ? 'This password recovery link has expired or was already used. Request a new reset link below.'
            : cleanDesc ||
              'This email link is invalid or has expired. Please request a new link below.',
      };
    }

    const hashType = (hashParams.get('type') || '').toLowerCase();
    const searchType = (searchParams.get('type') || '').toLowerCase();
    const accessToken = hashParams.get('access_token') || '';
    const refreshToken = hashParams.get('refresh_token') || '';
    const tokenHash = searchParams.get('token_hash') || '';

    if (hashType === 'recovery' && accessToken && refreshToken) {
      return { kind: 'recovery', accessToken, refreshToken };
    }
    if (searchType === 'recovery' && tokenHash) {
      return { kind: 'recovery', tokenHash };
    }
    if (accessToken && refreshToken) {
      return { kind: 'session', accessToken, refreshToken };
    }
  } catch {
    // Ignore malformed URL parameters
  }
  return { kind: 'none' };
}

const TERMINAL_STAGES = new Set<ResearchStage>([
  'completed',
  'partially_completed',
  'failed',
  'cancelled',
]);

function isStageRunning(stage: ResearchStage): boolean {
  return !TERMINAL_STAGES.has(stage) && stage !== 'idle';
}

export default function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [supabaseConfigured, setSupabaseConfigured] = useState(true);
  const [configNotice, setConfigNotice] = useState<string | null>(null);
  const [recoveryContext, setRecoveryContext] = useState<RecoveryContext | null>(null);

  const initialLoc = parseHashLocation();
  const [surfaceMode, setSurfaceMode] = useState<SurfaceMode>(initialLoc.surface);
  const [landingSection, setLandingSection] = useState<PublicNavSection>(initialLoc.landingSection);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>(initialLoc.authMode);
  const [authReturnHash, setAuthReturnHash] = useState<string>('#/explore');

  const [route, setRoute] = useState<NavRoute>(initialLoc.route);
  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(
    initialLoc.collectionId,
  );
  const [openedFrom, setOpenedFrom] = useState<'library' | 'history' | null>(initialLoc.from);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [bgImgFailed, setBgImgFailed] = useState(false);

  const [saveModalState, setSaveModalState] = useState<{
    open: boolean;
    reason?: string | null;
    desiredHash?: string;
  }>({ open: false });

  const [session, setSession] = useState<ResearchSession>(() => createEmptyWorkspaceSession());
  const [backgroundRunningSession, setBackgroundRunningSession] = useState<ResearchSession | null>(
    null,
  );
  const [recentSessions, setRecentSessions] = useState<SessionSummaryItem[]>([]);
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
  const [collections, setCollections] = useState<LibraryCollection[]>([]);
  const [settings, setSettings] = useState<UserSettings>(() => createDefaultUserSettings());
  const [selectedPaperIds, setSelectedPaperIds] = useState<string[]>([]);

  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [readiness, setReadiness] = useState<ReadinessResponse | null>(null);
  const [evidenceTarget, setEvidenceTarget] = useState<EvidenceInspectionTarget | null>(null);
  const [inspectedPaper, setInspectedPaper] = useState<{
    paper: AcademicPaper;
    libraryItemId?: string | null;
    backLabel?: string;
  } | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const streamRef = useRef<EventSource | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const viewedSessionIdRef = useRef<string>('empty-workspace');
  const runningSessionIdRef = useRef<string | null>(null);
  const sessionLoadSeqRef = useRef(0);
  const authUserRef = useRef<AuthUser | null>(null);

  viewedSessionIdRef.current = session.id;
  runningSessionIdRef.current = backgroundRunningSession?.id || null;
  authUserRef.current = authUser;

  const isRunning = isStageRunning(session.stage);
  const isViewingSavedSession = session.id !== 'empty-workspace' && session.stage !== 'idle';
  const activeGuestSessionId =
    !authUser && session.id.startsWith('guest-')
      ? session.id
      : !authUser
        ? readPendingGuestSessionId()
        : null;

  const showToast = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3600);
  }, []);

  const stopStreaming = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.close();
      streamRef.current = null;
    }
    if (pollTimerRef.current) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const resetWorkspaceToBlank = useCallback(() => {
    stopStreaming();
    setSession(createEmptyWorkspaceSession());
    setBackgroundRunningSession(null);
    setRecentSessions([]);
    setLibraryItems([]);
    setCollections([]);
    setSettings(createDefaultUserSettings());
    setSelectedPaperIds([]);
    setNotifications([]);
    setReadiness(null);
    setEvidenceTarget(null);
    setInspectedPaper(null);
    setActiveCollectionId(null);
    setOpenedFrom(null);
    setRefreshError(null);
    setMobileMenuOpen(false);
    setRoute('dashboard');
  }, [stopStreaming]);

  const pushHash = useCallback((nextHash: string, replace = false) => {
    const normalizedCurrent = window.location.hash || '#/';
    if (normalizedCurrent === nextHash) return;
    if (replace) {
      window.history.replaceState(null, '', nextHash);
    } else {
      window.location.hash = nextHash;
    }
  }, []);

  const openSaveHistoryModal = useCallback((reason?: string, desiredHash?: string) => {
    setSaveModalState({
      open: true,
      reason:
        reason ||
        'Create an account to save your queries, reports, and discoveries, and access them anytime.',
      desiredHash,
    });
  }, []);

  const openSignInScreen = useCallback(
    (mode: 'login' | 'register' = 'login', desiredReturnHash?: string) => {
      setSaveModalState({ open: false });
      setAuthInitialMode(mode);
      if (desiredReturnHash) {
        setAuthReturnHash(desiredReturnHash);
      } else if (session.id.startsWith('guest-')) {
        setAuthReturnHash('#/explore');
      }
      setSurfaceMode('auth');
      pushHash(mode === 'register' ? '#/signup' : '#/signin');
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [pushHash, session.id],
  );

  const openLandingHome = useCallback(
    (section: PublicNavSection = 'home') => {
      setMobileMenuOpen(false);
      setSaveModalState({ open: false });
      setLandingSection(section);
      setSurfaceMode('landing');
      pushHash(section === 'features' ? '#/features' : section === 'about' ? '#/about' : '#/');
      if (section === 'home') {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    },
    [pushHash],
  );

  const handleSessionExpiredIfNeeded = useCallback(
    (err: unknown): boolean => {
      if (err instanceof ApiError && err.status === 401 && authUserRef.current) {
        resetWorkspaceToBlank();
        setAuthUser(null);
        setSurfaceMode('auth');
        pushHash('#/signin', true);
        showToast('Your session has expired. Please sign in again.', 'error');
        return true;
      }
      return false;
    },
    [pushHash, resetWorkspaceToBlank, showToast],
  );

  const subscribeToSession = useCallback(
    (sessionId: string, isGuestRun = false) => {
      stopStreaming();

      const applySessionUpdate = (updated: ResearchSession) => {
        const running = isStageRunning(updated.stage);
        if (running) {
          setBackgroundRunningSession(updated);
        } else {
          setBackgroundRunningSession((prev) => (prev?.id === updated.id ? null : prev));
        }

        if (viewedSessionIdRef.current === updated.id) {
          setSession(updated);
          if (TERMINAL_STAGES.has(updated.stage) && updated.papers.length > 0) {
            setSelectedPaperIds(updated.papers.slice(0, 3).map((p) => p.id));
          }
        }

        if (TERMINAL_STAGES.has(updated.stage)) {
          stopStreaming();
          if (!isGuestRun && authUserRef.current) {
            fetchSessionList().then(setRecentSessions).catch(() => {});
            fetchReadiness().then(setReadiness).catch(() => {});
          }

          if (updated.stage === 'completed') {
            if (!isGuestRun && settings.notifyNewCitations) {
              setNotifications((prev) => [
                {
                  id: `notif-${Date.now()}`,
                  title: 'Live Research Completed',
                  detail: `${updated.papers.length} papers analyzed · ${updated.gaps.length} gaps · ${updated.hypotheses.length} proposals`,
                  time: 'Just now',
                  unread: true,
                },
                ...prev.slice(0, 6),
              ]);
            }
            showToast(`Research complete: ${updated.papers.length} papers verified`);
          } else if (updated.stage === 'partially_completed') {
            showToast(
              updated.error?.message || 'Papers retrieved, but synthesis encountered an error.',
              'error',
            );
          } else if (updated.stage === 'failed') {
            showToast(updated.error?.message || 'Research run failed.', 'error');
          } else if (updated.stage === 'cancelled') {
            showToast('Research run cancelled');
          }
        }
      };

      const startPollingFallback = () => {
        if (pollTimerRef.current) return;
        pollTimerRef.current = window.setInterval(async () => {
          try {
            const latest = isGuestRun
              ? await fetchGuestResearchSession(sessionId)
              : await fetchResearchSession(sessionId);
            applySessionUpdate(latest);
          } catch (err) {
            if (handleSessionExpiredIfNeeded(err)) {
              stopStreaming();
            }
          }
        }, 1500);
      };

      const streamUrl = isGuestRun
        ? `/api/guest/research/${encodeURIComponent(sessionId)}/stream`
        : `/api/research/${encodeURIComponent(sessionId)}/stream`;

      if (typeof EventSource !== 'undefined') {
        const es = new EventSource(streamUrl, {
          withCredentials: true,
        });
        streamRef.current = es;
        es.onmessage = (event) => {
          try {
            const parsed = JSON.parse(event.data) as ResearchSession;
            applySessionUpdate(parsed);
          } catch {
            // Ignore keepalive frames
          }
        };
        es.onerror = () => {
          es.close();
          streamRef.current = null;
          startPollingFallback();
        };
      } else {
        startPollingFallback();
      }
    },
    [handleSessionExpiredIfNeeded, settings.notifyNewCitations, showToast, stopStreaming],
  );

  const loadSpecificSessionById = useCallback(
    async (sessionId: string, options?: { silent?: boolean; forceGuest?: boolean }) => {
      const seq = ++sessionLoadSeqRef.current;
      const isGuest = options?.forceGuest || (!authUserRef.current && sessionId.startsWith('guest-'));
      try {
        const loaded = isGuest
          ? await fetchGuestResearchSession(sessionId)
          : await fetchResearchSession(sessionId);
        if (seq !== sessionLoadSeqRef.current) return null;
        setSession(loaded);
        if (loaded.papers.length > 0) {
          setSelectedPaperIds(loaded.papers.slice(0, 3).map((p) => p.id));
        } else {
          setSelectedPaperIds([]);
        }
        if (isStageRunning(loaded.stage)) {
          setBackgroundRunningSession(loaded);
          subscribeToSession(loaded.id, isGuest);
        }
        return loaded;
      } catch (err) {
        if (!handleSessionExpiredIfNeeded(err) && !options?.silent) {
          showToast(err instanceof Error ? err.message : 'Research session not found.', 'error');
        }
        return null;
      }
    },
    [handleSessionExpiredIfNeeded, showToast, subscribeToSession],
  );

  // Claim any active server-owned guest session after Email or Google authentication (zero regeneration)
  const claimPendingGuestResearchIfAny = useCallback(
    async (explicitGuestId?: string | null): Promise<ResearchSession | null> => {
      const guestId =
        explicitGuestId ||
        (viewedSessionIdRef.current.startsWith('guest-') ? viewedSessionIdRef.current : null) ||
        readPendingGuestSessionId();

      if (!guestId || !guestId.startsWith('guest-')) {
        return null;
      }

      try {
        const result = await claimGuestResearchSessionApi(guestId);
        savePendingGuestSessionId(null);
        setSession(result.session);
        if (result.session.papers.length > 0) {
          setSelectedPaperIds(result.session.papers.slice(0, 3).map((p) => p.id));
        }
        if (isStageRunning(result.session.stage)) {
          setBackgroundRunningSession(result.session);
          subscribeToSession(result.session.id, false);
        }
        fetchSessionList().then(setRecentSessions).catch(() => {});
        return result.session;
      } catch {
        // Guest session may have expired or already been cleared; clear marker gracefully
        savePendingGuestSessionId(null);
        return null;
      }
    },
    [subscribeToSession],
  );

  const loadUserWorkspace = useCallback(
    async (
      user: AuthUser,
      options?: {
        targetHashOverride?: string;
        claimedSession?: ResearchSession | null;
      },
    ) => {
      clearLegacyUnscopedStorage(user.id);
      try {
        const [readyData, libData, settingsData, sessionsData] = await Promise.all([
          fetchReadiness(),
          fetchLibraryApi(),
          fetchSettingsApi(),
          fetchSessionList(),
        ]);

        setReadiness(readyData);
        setLibraryItems(libData.items);
        setCollections(libData.collections);
        setSettings({
          ...settingsData,
          displayName: user.displayName || settingsData.displayName,
          specialization: user.specialization ?? settingsData.specialization,
        });
        setRecentSessions(sessionsData);

        if (options?.claimedSession) {
          setSurfaceMode('workspace');
          setRoute('dashboard');
          setOpenedFrom(null);
          setActiveCollectionId(null);
          setSession(options.claimedSession);
          pushHash(buildHashUrl({ route: 'dashboard', sessionId: options.claimedSession.id }), true);
          return;
        }

        if (options?.targetHashOverride) {
          pushHash(options.targetHashOverride, true);
        }

        const loc = parseHashLocation();
        if (loc.surface === 'landing') {
          setSurfaceMode('landing');
          setLandingSection(loc.landingSection);
          setSession(createEmptyWorkspaceSession());
          setSelectedPaperIds([]);
          return;
        }

        if (loc.surface === 'auth') {
          setSurfaceMode('workspace');
          setRoute('dashboard');
          setSession(createEmptyWorkspaceSession());
          setSelectedPaperIds([]);
          pushHash('#/explore', true);
          return;
        }

        setSurfaceMode('workspace');
        setRoute(loc.route);
        setActiveCollectionId(loc.collectionId);
        setOpenedFrom(loc.from);

        if (loc.sessionId) {
          const loaded = await loadSpecificSessionById(loc.sessionId, { silent: true });
          if (!loaded && loc.route === 'dashboard') {
            setSession(createEmptyWorkspaceSession());
            setSelectedPaperIds([]);
            pushHash('#/explore', true);
          }
          return;
        }

        setSession(createEmptyWorkspaceSession());
        setSelectedPaperIds([]);
      } catch (err) {
        if (!handleSessionExpiredIfNeeded(err)) {
          setSession(createEmptyWorkspaceSession());
        }
      }
    },
    [handleSessionExpiredIfNeeded, loadSpecificSessionById, pushHash],
  );

  // Synchronize React view state cleanly from URL hash (supports reload + browser Back/Forward)
  const syncFromLocation = useCallback(async () => {
    const loc = parseHashLocation();
    setRefreshError(null);

    if (loc.surface === 'landing') {
      setSurfaceMode('landing');
      setLandingSection(loc.landingSection);
      return;
    }

    if (loc.surface === 'auth') {
      if (authUserRef.current) {
        setSurfaceMode('workspace');
        setRoute('dashboard');
        pushHash('#/explore', true);
        return;
      }
      setAuthInitialMode(loc.authMode);
      setSurfaceMode('auth');
      return;
    }

    // Account-only routes require authentication
    if (!authUserRef.current && ACCOUNT_ONLY_ROUTES.has(loc.route)) {
      setSurfaceMode('workspace');
      setRoute('dashboard');
      pushHash('#/explore', true);
      openSaveHistoryModal(
        'Sign in or create an account to access your personal research library, saved history, and account preferences.',
        `#/${loc.route}`,
      );
      return;
    }

    setSurfaceMode('workspace');
    setRoute(loc.route);
    setActiveCollectionId(loc.collectionId);
    setOpenedFrom(loc.from);

    if (loc.route === 'dashboard') {
      if (!loc.sessionId) {
        sessionLoadSeqRef.current += 1;
        setSession(createEmptyWorkspaceSession());
        setSelectedPaperIds([]);
        return;
      }
      if (loc.sessionId === viewedSessionIdRef.current) {
        return;
      }
      if (backgroundRunningSession && backgroundRunningSession.id === loc.sessionId) {
        setSession(backgroundRunningSession);
        return;
      }
      const loaded = await loadSpecificSessionById(loc.sessionId);
      if (!loaded) {
        setSession(createEmptyWorkspaceSession());
        setSelectedPaperIds([]);
        pushHash('#/explore', true);
      }
      return;
    }

    if (loc.sessionId && loc.sessionId !== viewedSessionIdRef.current) {
      await loadSpecificSessionById(loc.sessionId, { silent: true });
    }
  }, [backgroundRunningSession, loadSpecificSessionById, openSaveHistoryModal, pushHash]);

  // Listen to browser Back / Forward navigation (hashchange)
  useEffect(() => {
    if (authChecking) return;
    const onHashChange = () => {
      void syncFromLocation();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [authChecking, syncFromLocation]);

  useEffect(() => {
    return () => stopStreaming();
  }, [stopStreaming]);

  // Initial auth verification & callback processing (Google OAuth PKCE, Email confirmation, Password Recovery)
  useEffect(() => {
    let active = true;
    clearLegacyUnscopedStorage();

    (async () => {
      try {
        const callback = parseSupabaseCallbackFromUrl();
        if (callback.kind !== 'none') {
          window.history.replaceState(null, '', '/');
        }

        if (callback.kind === 'recovery') {
          if (active) {
            setRecoveryContext({
              accessToken: callback.accessToken,
              refreshToken: callback.refreshToken,
              tokenHash: callback.tokenHash,
            });
            setAuthUser(null);
            setSurfaceMode('auth');
            setAuthChecking(false);
          }
          return;
        }

        if (callback.kind === 'recovery_error') {
          if (active) {
            setRecoveryContext({ errorMessage: callback.errorMessage });
            setAuthUser(null);
            setSurfaceMode('auth');
            setAuthChecking(false);
          }
          return;
        }

        if (callback.kind === 'session' && callback.accessToken && callback.refreshToken) {
          try {
            const verifiedUser = await exchangeAuthSessionApi({
              accessToken: callback.accessToken,
              refreshToken: callback.refreshToken,
              rememberMe: true,
            });
            if (!active) return;
            authUserRef.current = verifiedUser;
            setAuthUser(verifiedUser);
            const claimed = await claimPendingGuestResearchIfAny();
            await loadUserWorkspace(verifiedUser, {
              targetHashOverride: claimed ? undefined : '#/explore',
              claimedSession: claimed,
            });
            showToast(
              claimed
                ? 'Email verified and your guest research was saved to your history!'
                : 'Email verified. Welcome to Aletheia!',
            );
            return;
          } catch {
            // Fall through to standard session check
          }
        }

        const status = await fetchAuthStatus();
        if (!active) return;
        setSupabaseConfigured(status.supabaseConfigured);
        setConfigNotice(status.configError || null);

        if (status.user) {
          authUserRef.current = status.user;
          setAuthUser(status.user);
          await loadUserWorkspace(status.user);
        } else {
          authUserRef.current = null;
          setAuthUser(null);
          const loc = parseHashLocation();
          if (loc.surface === 'workspace' && ACCOUNT_ONLY_ROUTES.has(loc.route)) {
            setSurfaceMode('landing');
            setLandingSection('home');
            pushHash('#/', true);
          } else if (loc.surface === 'workspace' && loc.sessionId?.startsWith('guest-')) {
            setSurfaceMode('workspace');
            setRoute(loc.route);
            await loadSpecificSessionById(loc.sessionId, { silent: true, forceGuest: true });
          } else {
            setSurfaceMode(loc.surface);
            setLandingSection(loc.landingSection);
            setAuthInitialMode(loc.authMode);
            setRoute(loc.route);
          }
        }
      } catch {
        if (active) {
          setAuthUser(null);
          setSurfaceMode('landing');
        }
      } finally {
        if (active) setAuthChecking(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [
    claimPendingGuestResearchIfAny,
    loadSpecificSessionById,
    loadUserWorkspace,
    pushHash,
    showToast,
  ]);

  const navigate = useCallback(
    (nextRoute: NavRoute) => {
      setRefreshError(null);
      setInspectedPaper(null);

      // Protect account-only routes gracefully for guests
      if (!authUserRef.current && ACCOUNT_ONLY_ROUTES.has(nextRoute)) {
        const labelMap: Record<string, string> = {
          library: 'your Personal Research Library',
          history: 'your saved Research History',
          settings: 'account and research preferences',
          profile: 'your researcher profile',
        };
        openSaveHistoryModal(
          `Create an account or sign in to access ${labelMap[nextRoute] || 'this feature'}.`,
          `#/${nextRoute}`,
        );
        return;
      }

      setSurfaceMode('workspace');

      if (nextRoute === 'dashboard') {
        sessionLoadSeqRef.current += 1;
        setSession(createEmptyWorkspaceSession());
        setSelectedPaperIds([]);
        setOpenedFrom(null);
        setActiveCollectionId(null);
        setRoute('dashboard');
        pushHash('#/explore');
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }

      if (nextRoute === 'library') {
        setActiveCollectionId(null);
        setOpenedFrom(null);
        setRoute('library');
        pushHash('#/library');
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
      }

      const activeId = session.id !== 'empty-workspace' ? session.id : null;
      const targetHash = buildHashUrl({
        route: nextRoute,
        sessionId: activeId,
        from: nextRoute === 'report' ? openedFrom : null,
      });
      setRoute(nextRoute);
      setActiveCollectionId(null);
      pushHash(targetHash);
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [openedFrom, openSaveHistoryModal, pushHash, session.id],
  );

  const handleNewResearch = useCallback(() => {
    sessionLoadSeqRef.current += 1;
    setSession(createEmptyWorkspaceSession());
    setSelectedPaperIds([]);
    setOpenedFrom(null);
    setActiveCollectionId(null);
    setInspectedPaper(null);
    setEvidenceTarget(null);
    setRefreshError(null);
    setSurfaceMode('workspace');
    setRoute('dashboard');
    pushHash('#/explore');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pushHash]);

  const handleSelectCollection = useCallback(
    (collectionId: string | null) => {
      setActiveCollectionId(collectionId);
      setRoute('library');
      pushHash(buildHashUrl({ route: 'library', collectionId }));
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [pushHash],
  );

  const handleAuthenticated = async (user: AuthUser) => {
    if (window.location.search) {
      window.history.replaceState(null, '', '/');
    }
    const guestIdToClaim =
      (viewedSessionIdRef.current.startsWith('guest-') ? viewedSessionIdRef.current : null) ||
      readPendingGuestSessionId();

    resetWorkspaceToBlank();
    authUserRef.current = user;
    setAuthUser(user);

    const claimed = await claimPendingGuestResearchIfAny(guestIdToClaim);
    const targetHash = claimed ? undefined : authReturnHash || '#/explore';
    setAuthReturnHash('#/explore');

    await loadUserWorkspace(user, {
      targetHashOverride: targetHash,
      claimedSession: claimed,
    });

    showToast(
      claimed
        ? `Welcome, ${user.displayName}! Your research session has been saved to your history.`
        : `Welcome to Aletheia, ${user.displayName}`,
    );
  };

  const handleLogout = async () => {
    try {
      await logoutUserApi();
    } catch {
      // Clear local state cleanly even if network drops
    }
    savePendingGuestSessionId(null);
    resetWorkspaceToBlank();
    authUserRef.current = null;
    setAuthUser(null);
    setSurfaceMode('landing');
    setLandingSection('home');
    if (window.location.hash || window.location.search) {
      window.history.replaceState(null, '', '/');
    }
    showToast('Signed out securely');
  };

  const handleMarkAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  };

  const handleRefreshCurrentView = useCallback(async () => {
    if (isRefreshing || !authUserRef.current) return;
    setIsRefreshing(true);
    setRefreshError(null);
    try {
      if (route === 'history') {
        const latestSessions = await fetchSessionList();
        setRecentSessions(latestSessions);
        showToast('Research history refreshed');
      } else if (route === 'library') {
        const [libData, latestSessions] = await Promise.all([
          fetchLibraryApi(),
          fetchSessionList(),
        ]);
        setLibraryItems(libData.items);
        setCollections(libData.collections);
        setRecentSessions(latestSessions);
        showToast(activeCollectionId ? 'Collection refreshed' : 'My Library refreshed');
      } else if (
        (route === 'dashboard' || route === 'report') &&
        session.id !== 'empty-workspace'
      ) {
        const [latestSession, latestSessions] = await Promise.all([
          fetchResearchSession(session.id),
          fetchSessionList(),
        ]);
        setSession(latestSession);
        setRecentSessions(latestSessions);
        if (latestSession.papers.length > 0 && selectedPaperIds.length === 0) {
          setSelectedPaperIds(latestSession.papers.slice(0, 3).map((p) => p.id));
        }
        showToast('Saved research session refreshed');
      } else {
        const [readyData, latestSessions, libData, latestSettings] = await Promise.all([
          fetchReadiness(),
          fetchSessionList(),
          fetchLibraryApi(),
          fetchSettingsApi(),
        ]);
        setReadiness(readyData);
        setRecentSessions(latestSessions);
        setLibraryItems(libData.items);
        setCollections(libData.collections);
        setSettings((prev) => ({
          ...latestSettings,
          displayName: authUser?.displayName || prev.displayName,
          specialization: authUser?.specialization ?? prev.specialization,
        }));
        showToast('Dashboard data refreshed');
      }
    } catch (err) {
      if (!handleSessionExpiredIfNeeded(err)) {
        const message =
          err instanceof Error ? err.message : 'Unable to refresh data from Supabase right now.';
        setRefreshError(message);
        showToast(message, 'error');
      }
    } finally {
      setIsRefreshing(false);
    }
  }, [
    activeCollectionId,
    authUser?.displayName,
    authUser?.specialization,
    handleSessionExpiredIfNeeded,
    isRefreshing,
    route,
    selectedPaperIds.length,
    session.id,
    showToast,
  ]);

  const handleRunResearch = async (question: string) => {
    const isGuest = !authUserRef.current;
    try {
      setSurfaceMode('workspace');
      setRoute('dashboard');
      setOpenedFrom(null);

      if (isGuest) {
        const { sessionId, session: initial } = await startGuestResearchRun(question, settings);
        savePendingGuestSessionId(sessionId);
        setSession(initial);
        pushHash(buildHashUrl({ route: 'dashboard', sessionId }));
        if (TERMINAL_STAGES.has(initial.stage)) {
          if (initial.papers.length > 0) {
            setSelectedPaperIds(initial.papers.slice(0, 3).map((p) => p.id));
          }
          showToast('Research ready — sign in anytime to save to your history');
        } else {
          setBackgroundRunningSession(initial);
          subscribeToSession(sessionId, true);
        }
        return;
      }

      const { sessionId, session: initial } = await startResearchRun(question, settings);
      setSession(initial);
      pushHash(buildHashUrl({ route: 'dashboard', sessionId }));

      if (TERMINAL_STAGES.has(initial.stage)) {
        fetchSessionList().then(setRecentSessions).catch(() => {});
        if (initial.papers.length > 0) {
          setSelectedPaperIds(initial.papers.slice(0, 3).map((p) => p.id));
        }
        showToast('Loaded completed research result');
      } else {
        setBackgroundRunningSession(initial);
        subscribeToSession(sessionId, false);
      }
    } catch (err) {
      if (handleSessionExpiredIfNeeded(err)) return;
      if (err instanceof ApiError && err.code === 'GUEST_DAILY_LIMIT_REACHED') {
        openSaveHistoryModal(err.message);
        return;
      }
      const message = err instanceof Error ? err.message : 'Unable to start autonomous research.';
      showToast(message, 'error');
    }
  };

  const handleCancelResearch = async () => {
    if (!isRunning) return;
    const isGuestRun = !authUserRef.current || session.id.startsWith('guest-');
    try {
      const updated = isGuestRun
        ? await cancelGuestResearchRun(session.id)
        : await cancelResearchRun(session.id);
      stopStreaming();
      setBackgroundRunningSession((prev) => (prev?.id === session.id ? null : prev));
      setSession(updated);
      if (!isGuestRun) {
        fetchSessionList().then(setRecentSessions).catch(() => {});
      }
      showToast('Research run cancelled — partial results preserved');
    } catch (err) {
      if (!handleSessionExpiredIfNeeded(err)) {
        showToast(err instanceof Error ? err.message : 'Unable to cancel run.', 'error');
      }
    }
  };

  const handleRetryResearch = async () => {
    if (session.id === 'empty-workspace') {
      if (session.question) await handleRunResearch(session.question);
      return;
    }
    const isGuestRun = !authUserRef.current || session.id.startsWith('guest-');
    try {
      const { sessionId, session: initial } = isGuestRun
        ? await retryGuestResearchRun(session.id)
        : await retryResearchRun(session.id);
      if (isGuestRun) savePendingGuestSessionId(sessionId);
      setSession(initial);
      setBackgroundRunningSession(initial);
      pushHash(buildHashUrl({ route: 'dashboard', sessionId }));
      subscribeToSession(sessionId, isGuestRun);
    } catch (err) {
      if (handleSessionExpiredIfNeeded(err)) return;
      await handleRunResearch(session.question);
    }
  };

  const handleOpenSession = async (sessionId: string, from?: 'library' | 'history') => {
    const loaded = await loadSpecificSessionById(sessionId);
    if (!loaded) return;
    const origin = from || null;
    setOpenedFrom(origin);
    setActiveCollectionId(null);
    setInspectedPaper(null);
    setSurfaceMode('workspace');
    setRoute('dashboard');
    pushHash(buildHashUrl({ route: 'dashboard', sessionId: loaded.id, from: origin }));
    window.scrollTo({ top: 0, behavior: 'auto' });
    showToast('Loaded saved research session');
  };

  const handleReturnToRunningSession = () => {
    if (!backgroundRunningSession) return;
    setSession(backgroundRunningSession);
    setOpenedFrom(null);
    setSurfaceMode('workspace');
    setRoute('dashboard');
    pushHash(buildHashUrl({ route: 'dashboard', sessionId: backgroundRunningSession.id }));
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!authUserRef.current) return;
    try {
      await deleteResearchSessionApi(sessionId);
      setRecentSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (backgroundRunningSession?.id === sessionId) {
        stopStreaming();
        setBackgroundRunningSession(null);
      }
      if (session.id === sessionId) {
        setSession(createEmptyWorkspaceSession());
        setSelectedPaperIds([]);
        if (route === 'dashboard' || route === 'report') {
          pushHash('#/explore', true);
        }
      }
      fetchReadiness().then(setReadiness).catch(() => {});
      showToast('Research session deleted');
    } catch (err) {
      if (!handleSessionExpiredIfNeeded(err)) {
        showToast(err instanceof Error ? err.message : 'Unable to delete session.', 'error');
      }
    }
  };

  const handleToggleComparePaper = (paperId: string) => {
    setSelectedPaperIds((prev) => {
      const next = prev.includes(paperId)
        ? prev.filter((id) => id !== paperId)
        : [...prev, paperId].slice(0, 4);
      if (
        authUserRef.current &&
        session.id &&
        session.id !== 'empty-workspace' &&
        !session.id.startsWith('guest-') &&
        next.length > 0
      ) {
        saveStudyComparisonApi(session.id, next).catch(() => {});
      }
      return next;
    });
  };

  const handleClearComparePapers = () => {
    setSelectedPaperIds([]);
  };

  const persistLibraryItem = async (item: LibraryItem, toastText: string) => {
    if (!authUserRef.current) {
      openSaveHistoryModal(
        'Create an account or sign in to save papers, research gaps, hypotheses, and reports to your personal library.',
      );
      return;
    }
    setLibraryItems((prev) => {
      const idx = prev.findIndex(
        (existing) =>
          existing.id === item.id || (existing.kind === item.kind && existing.title === item.title),
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = item;
        return copy;
      }
      return [item, ...prev];
    });
    showToast(toastText);
    try {
      const saved = await saveLibraryItemApi(item);
      setLibraryItems((prev) => prev.map((existing) => (existing.id === item.id ? saved : existing)));
      fetchReadiness().then(setReadiness).catch(() => {});
    } catch (err) {
      if (!handleSessionExpiredIfNeeded(err)) {
        showToast(err instanceof Error ? err.message : 'Unable to save to library.', 'error');
      }
    }
  };

  const handleSavePaper = async (paper: AcademicPaper, collectionId?: string) => {
    if (!authUserRef.current) {
      openSaveHistoryModal(
        'Create an account or sign in to save academic papers to your personal library.',
      );
      return;
    }
    const item: LibraryItem = {
      id: `lib-paper-${paper.id}`,
      kind: 'paper',
      title: paper.title,
      subtitle: `${paper.authorsDisplay} · ${paper.venue || paper.source} (${paper.year})`,
      meta: paper.arxivId ? `arXiv:${paper.arxivId}` : paper.doi || paper.year,
      collectionId: collectionId !== undefined ? collectionId : collections[0]?.id || '',
      sessionId: session.id !== 'empty-workspace' ? session.id : '',
      savedAt: new Date().toISOString(),
      paper,
      paperIds: [paper.id],
    };
    await persistLibraryItem(item, `Saved "${paper.shortLabel}" to Library`);
  };

  const handleSaveGap = async (gap: ResearchGap, collectionId?: string) => {
    if (!authUserRef.current) {
      openSaveHistoryModal(
        'Create an account or sign in to bookmark research gaps to your personal library.',
      );
      return;
    }
    const item: LibraryItem = {
      id: `lib-gap-${gap.id}`,
      kind: 'gap',
      title: gap.title,
      subtitle: `${gap.category} · Evidence: ${gap.evidenceStrength}`,
      meta: gap.supportingLabel,
      collectionId: collectionId !== undefined ? collectionId : collections[0]?.id || '',
      sessionId: session.id !== 'empty-workspace' ? session.id : '',
      savedAt: new Date().toISOString(),
      gap,
      paperIds: gap.supportingPaperIds,
    };
    await persistLibraryItem(item, 'Saved research gap to Library');
  };

  const handleToggleSaveHypothesis = async (hyp: HypothesisItem) => {
    if (!authUserRef.current) {
      openSaveHistoryModal(
        'Create an account or sign in to save research hypotheses to your personal library.',
      );
      return;
    }
    const existing = libraryItems.find(
      (i) => i.kind === 'hypothesis' && (i.hypothesis?.id === hyp.id || i.title === hyp.title),
    );
    if (existing) {
      await handleRemoveLibraryItem(existing.id, `Removed ${hyp.code} from Library`);
      return;
    }
    const item: LibraryItem = {
      id: `lib-hyp-${hyp.id}`,
      kind: 'hypothesis',
      title: hyp.title,
      subtitle: `${hyp.code} · ${hyp.category}`,
      meta: 'Unverified Theoretical Proposal',
      collectionId: collections[0]?.id || '',
      sessionId: session.id !== 'empty-workspace' ? session.id : '',
      savedAt: new Date().toISOString(),
      hypothesis: hyp,
      paperIds: hyp.supportingPaperIds,
    };
    await persistLibraryItem(item, `Saved ${hyp.code} to Library`);
  };

  const handleSaveReport = async (report: ResearchReport) => {
    if (!authUserRef.current) {
      openSaveHistoryModal(
        'Create an account or sign in to save this research report and full session to your personal library.',
      );
      return;
    }
    const item: LibraryItem = {
      id: `lib-report-${session.id}`,
      kind: 'report',
      title: report.title,
      subtitle: `${session.papers.length} papers analyzed · ${session.gaps.length} gaps`,
      meta: 'Live Research Report',
      collectionId: collections[0]?.id || '',
      sessionId: session.id !== 'empty-workspace' ? session.id : '',
      savedAt: new Date().toISOString(),
      report,
    };
    await persistLibraryItem(item, 'Saved research report to Library');
  };

  const handleRemoveLibraryItem = async (itemId: string, customToast?: string) => {
    const snapshot = libraryItems;
    setLibraryItems((prev) => prev.filter((i) => i.id !== itemId));
    showToast(customToast || 'Removed item from Library');
    try {
      await deleteLibraryItemApi(itemId);
      fetchReadiness().then(setReadiness).catch(() => {});
    } catch (err) {
      setLibraryItems(snapshot);
      if (!handleSessionExpiredIfNeeded(err)) {
        showToast(err instanceof Error ? err.message : 'Unable to remove library item.', 'error');
      }
    }
  };

  const handleMoveItemCollection = async (itemId: string, collectionId: string) => {
    const existing = libraryItems.find((i) => i.id === itemId);
    if (!existing) return;
    const updatedItem: LibraryItem = { ...existing, collectionId };
    setLibraryItems((prev) => prev.map((i) => (i.id === itemId ? updatedItem : i)));
    showToast(collectionId ? 'Updated collection assignment' : 'Removed item from collection');
    try {
      await saveLibraryItemApi(updatedItem);
    } catch (err) {
      setLibraryItems((prev) => prev.map((i) => (i.id === itemId ? existing : i)));
      if (!handleSessionExpiredIfNeeded(err)) {
        showToast(
          err instanceof Error ? err.message : 'Unable to update collection assignment.',
          'error',
        );
      }
    }
  };

  const handleCreateCollection = async (name: string) => {
    const trimmed = name.trim();
    if (trimmed.length < 2) return;
    try {
      const created = await createCollectionApi(trimmed);
      setCollections((prev) => [...prev, created]);
      showToast(`Created collection "${created.name}"`);
    } catch (err) {
      if (!handleSessionExpiredIfNeeded(err)) {
        showToast(err instanceof Error ? err.message : 'Unable to create collection.', 'error');
      }
    }
  };

  const handleRenameCollection = async (id: string, name: string) => {
    const trimmed = name.trim();
    if (trimmed.length < 2) return;
    const prevCols = collections;
    setCollections((prev) => prev.map((c) => (c.id === id ? { ...c, name: trimmed } : c)));
    showToast('Collection renamed');
    try {
      await renameCollectionApi(id, trimmed);
    } catch (err) {
      setCollections(prevCols);
      if (!handleSessionExpiredIfNeeded(err)) {
        showToast(err instanceof Error ? err.message : 'Unable to rename collection.', 'error');
      }
    }
  };

  const handleDeleteCollection = async (id: string) => {
    const prevCols = collections;
    const prevItems = libraryItems;
    const targetName = collections.find((c) => c.id === id)?.name || 'Collection';

    setCollections((prev) => prev.filter((c) => c.id !== id));
    setLibraryItems((prev) =>
      prev.map((item) => (item.collectionId === id ? { ...item, collectionId: '' } : item)),
    );
    if (activeCollectionId === id) {
      setActiveCollectionId(null);
      pushHash('#/library', true);
    }

    try {
      await deleteCollectionApi(id);
      fetchReadiness().then(setReadiness).catch(() => {});
      showToast(`Deleted "${targetName}" — saved items remain in My Library`);
    } catch (err) {
      setCollections(prevCols);
      setLibraryItems(prevItems);
      if (!handleSessionExpiredIfNeeded(err)) {
        showToast(err instanceof Error ? err.message : 'Unable to delete collection.', 'error');
      }
    }
  };

  const handleGenerateHypothesis = async (gap?: ResearchGap) => {
    const isGuestRun = !authUserRef.current || session.id.startsWith('guest-');
    try {
      const newHyp = isGuestRun
        ? await generateGuestHypothesisApi({
            sessionId: session.id,
            query: session.question,
            gap,
            papers: session.papers,
            existingCount: session.hypotheses.length,
          })
        : await generateHypothesisApi({
            sessionId: session.id,
            query: session.question,
            gap,
            papers: session.papers,
            existingCount: session.hypotheses.length,
          });

      setSession((prev) => ({
        ...prev,
        hypotheses: [newHyp, ...prev.hypotheses],
      }));
      navigate('hypotheses');
      showToast(`Generated ${newHyp.code}: ${newHyp.category}`);
    } catch (err) {
      if (handleSessionExpiredIfNeeded(err)) return;
      const message = err instanceof Error ? err.message : 'Unable to generate hypothesis.';
      showToast(message, 'error');
    }
  };

  const handleSaveSettings = async (next: UserSettings) => {
    setSettings(next);
    try {
      const persisted = await saveSettingsApi(next);
      setSettings(persisted);
      setAuthUser((prev) =>
        prev
          ? {
              ...prev,
              displayName: persisted.displayName,
              specialization: persisted.specialization,
            }
          : prev,
      );
      showToast('Preferences saved to your account');
    } catch (err) {
      if (!handleSessionExpiredIfNeeded(err)) {
        showToast(err instanceof Error ? err.message : 'Unable to save settings.', 'error');
      }
    }
  };

  const handleUserProfileUpdated = (updated: AuthUser) => {
    setAuthUser(updated);
    setSettings((prev) => ({
      ...prev,
      displayName: updated.displayName,
      specialization: updated.specialization,
    }));
  };

  // Minimal initial session verification state
  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#0B0712] text-[#FFF4DF] flex flex-col items-center justify-center p-6">
        <div className="aletheia-glass-card rounded-2xl border border-[#F3D6A0]/35 px-8 py-7 text-center flex flex-col items-center gap-3">
          <span className="font-wordmark text-[44px] leading-none font-semibold text-[#F3D6A0]">
            Aletheia
          </span>
          <span className="font-body text-[13px] text-[#C5B8D6]">
            Preparing Aletheia scientific research environment...
          </span>
        </div>
      </div>
    );
  }

  // 1. Public Landing Page (default entry point before authentication, and reachable anytime via Home)
  if (surfaceMode === 'landing') {
    return (
      <>
        <PublicLandingView
          user={authUser}
          initialSection={landingSection}
          onStartResearchFromLanding={(question) => {
            void handleRunResearch(question);
          }}
          onOpenExplore={() => {
            setSurfaceMode('workspace');
            setRoute('dashboard');
            pushHash(
              session.id !== 'empty-workspace'
                ? buildHashUrl({ route: 'dashboard', sessionId: session.id })
                : '#/explore',
            );
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
          onOpenSignIn={() => openSignInScreen('login', '#/explore')}
          onRequestSaveHistory={(reason) => openSaveHistoryModal(reason, '#/history')}
          onOpenWorkspace={(targetRoute = 'dashboard') => {
            if (targetRoute === 'dashboard') {
              setSurfaceMode('workspace');
              setRoute('dashboard');
              pushHash('#/explore');
              window.scrollTo({ top: 0, behavior: 'auto' });
            } else {
              navigate(targetRoute);
            }
          }}
          onLogout={handleLogout}
        />

        <SaveHistoryModal
          open={saveModalState.open}
          reason={saveModalState.reason}
          hasActiveGuestResearch={Boolean(activeGuestSessionId)}
          onSignInSignUp={() => openSignInScreen('login', saveModalState.desiredHash || '#/explore')}
          onDismiss={() => setSaveModalState({ open: false })}
        />
        <Toast toast={toast} />
      </>
    );
  }

  // 2. Authentication Screen (Email/Password Sign In, Sign Up, Forgot Password)
  if (surfaceMode === 'auth' && !authUser) {
    return (
      <>
        <AuthView
          initialMode={authInitialMode}
          recoveryContext={recoveryContext}
          supabaseConfigured={supabaseConfigured}
          configNotice={configNotice}
          pendingGuestSessionId={activeGuestSessionId}
          onAuthenticated={handleAuthenticated}
          onRecoveryConsumed={() => setRecoveryContext(null)}
          onBackToHome={() => openLandingHome('home')}
          onBackToResearch={() => {
            setSurfaceMode('workspace');
            setRoute('dashboard');
            pushHash(
              session.id !== 'empty-workspace'
                ? buildHashUrl({ route: 'dashboard', sessionId: session.id })
                : '#/explore',
            );
          }}
        />
        <Toast toast={toast} />
      </>
    );
  }

  // 3. Research Workspace (Full feature set for authenticated users; Guest Explore Mode for visitors)
  const savedHypothesisIds = libraryItems
    .filter((i) => i.kind === 'hypothesis' && i.hypothesis)
    .map((i) => i.hypothesis!.id);

  const savedGapIds = libraryItems
    .filter((i) => i.kind === 'gap' && i.gap)
    .map((i) => i.gap!.id);

  const libraryPapers = libraryItems
    .filter((i) => i.kind === 'paper' && i.paper)
    .map((i) => i.paper!);

  const inspectedLibraryItem = inspectedPaper?.libraryItemId
    ? libraryItems.find((i) => i.id === inspectedPaper.libraryItemId) || null
    : inspectedPaper
      ? libraryItems.find(
          (i) => i.kind === 'paper' && i.paper?.id === inspectedPaper.paper.id,
        ) || null
      : null;

  const inspectedAssociatedSession = inspectedLibraryItem?.sessionId
    ? recentSessions.find((s) => s.id === inspectedLibraryItem.sessionId) || null
    : session.id !== 'empty-workspace'
      ? recentSessions.find((s) => s.id === session.id) || null
      : null;

  return (
    <div
      className={`min-h-screen flex flex-col md:flex-row bg-surface text-on-surface ${
        settings.reduceMotion ? 'reduce-motion' : ''
      } ${settings.highLegibilitySerif ? 'high-legibility-serif' : ''}`}
    >
      <Sidebar
        activeRoute={route}
        isGuest={!authUser}
        onNavigate={navigate}
        onBackToHome={() => openLandingHome('home')}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="flex-1 min-w-0 relative min-h-screen overflow-x-hidden">
        {!bgImgFailed ? (
          <img
            src={ASSET_URLS.earthSpaceBg}
            alt=""
            aria-hidden="true"
            onError={() => setBgImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-right-top pointer-events-none"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_#302541_0%,_#14121F_45%,_#0C0B13_100%)] pointer-events-none"
          />
        )}

        <div
          className={`absolute inset-0 pointer-events-none ${
            route === 'dashboard'
              ? 'bg-gradient-to-b from-surface/15 via-surface/35 to-surface/65'
              : 'bg-gradient-to-b from-surface/20 via-surface/40 to-surface/75'
          }`}
        />
        <div
          className={`absolute inset-0 pointer-events-none ${
            route === 'dashboard'
              ? 'bg-gradient-to-r from-surface/55 via-transparent to-transparent'
              : 'bg-gradient-to-r from-surface/90 via-surface/60 to-transparent'
          }`}
        />

        {route === 'dashboard' && (
          <ResearchDashboardView
            user={authUser}
            session={session}
            isRunning={isRunning}
            isViewingSavedSession={isViewingSavedSession}
            openedFrom={openedFrom}
            backgroundRunningSession={
              backgroundRunningSession
                ? {
                    id: backgroundRunningSession.id,
                    question: backgroundRunningSession.question,
                    stage: backgroundRunningSession.stage,
                  }
                : null
            }
            isRefreshing={isRefreshing}
            readiness={readiness}
            settings={settings}
            notifications={notifications}
            onRunResearch={handleRunResearch}
            onCancelResearch={handleCancelResearch}
            onRetryResearch={handleRetryResearch}
            onNewResearch={handleNewResearch}
            onRefresh={handleRefreshCurrentView}
            onReturnToRunningSession={handleReturnToRunningSession}
            onSaveReport={() => {
              if (!authUser) {
                openSaveHistoryModal(
                  'Create an account or sign in to save this research report and session to your personal history.',
                );
                return;
              }
              if (session.report) void handleSaveReport(session.report);
            }}
            onSavePaper={(paper) => handleSavePaper(paper)}
            onInspectPaper={(paper) =>
              setInspectedPaper({ paper, backLabel: 'Back to Research' })
            }
            onInspectEvidence={(target) => setEvidenceTarget(target)}
            onNotify={showToast}
            onNavigate={navigate}
            onMarkAllRead={handleMarkAllRead}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onLogout={handleLogout}
            onSignInClick={() => openSignInScreen('login', '#/explore')}
            onBackToHome={() => openLandingHome('home')}
            onRequestSaveHistory={(reason) => openSaveHistoryModal(reason, '#/explore')}
          />
        )}

        {route === 'knowledge-graph' && (
          <KnowledgeGraphView
            user={authUser}
            session={session}
            settings={settings}
            notifications={notifications}
            onInspectEvidence={(target) => setEvidenceTarget(target)}
            onNavigate={navigate}
            onMarkAllRead={handleMarkAllRead}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onLogout={handleLogout}
            onSignInClick={() => openSignInScreen('login', '#/knowledge-graph')}
            onBackToHome={() => openLandingHome('home')}
          />
        )}

        {route === 'compare' && (
          <CompareStudiesView
            user={authUser}
            session={session}
            libraryPapers={libraryPapers}
            selectedPaperIds={selectedPaperIds}
            settings={settings}
            notifications={notifications}
            onToggleComparePaper={handleToggleComparePaper}
            onClearComparePapers={handleClearComparePapers}
            onResetDefaultCompare={() =>
              setSelectedPaperIds(session.papers.slice(0, 3).map((p) => p.id))
            }
            onSavePaper={(paper) => handleSavePaper(paper)}
            onInspectEvidence={(target) => setEvidenceTarget(target)}
            onNavigate={navigate}
            onMarkAllRead={handleMarkAllRead}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onLogout={handleLogout}
            onSignInClick={() => openSignInScreen('login', '#/compare')}
            onBackToHome={() => openLandingHome('home')}
          />
        )}

        {route === 'gaps' && (
          <ResearchGapsView
            user={authUser}
            session={session}
            savedGapIds={savedGapIds}
            settings={settings}
            notifications={notifications}
            onExploreGapHypothesis={(gap) => handleGenerateHypothesis(gap)}
            onSaveGap={(gap) => handleSaveGap(gap)}
            onInspectEvidence={(target) => setEvidenceTarget(target)}
            onNavigate={navigate}
            onMarkAllRead={handleMarkAllRead}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onLogout={handleLogout}
            onSignInClick={() => openSignInScreen('login', '#/gaps')}
            onBackToHome={() => openLandingHome('home')}
          />
        )}

        {route === 'hypotheses' && (
          <HypothesesView
            user={authUser}
            session={session}
            savedHypothesisIds={savedHypothesisIds}
            settings={settings}
            notifications={notifications}
            onToggleSaveHypothesis={handleToggleSaveHypothesis}
            onGenerateHypothesis={() => handleGenerateHypothesis()}
            onInspectEvidence={(target) => setEvidenceTarget(target)}
            onCopySuccess={(msg) => showToast(msg)}
            onNavigate={navigate}
            onMarkAllRead={handleMarkAllRead}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onLogout={handleLogout}
            onSignInClick={() => openSignInScreen('login', '#/hypotheses')}
            onBackToHome={() => openLandingHome('home')}
          />
        )}

        {route === 'library' && authUser && (
          <MyLibraryView
            user={authUser}
            session={session}
            recentSessions={recentSessions}
            libraryItems={libraryItems}
            collections={collections}
            activeCollectionId={activeCollectionId}
            isRefreshing={isRefreshing}
            refreshError={refreshError}
            settings={settings}
            notifications={notifications}
            onSelectCollection={handleSelectCollection}
            onRemoveItem={(id) => handleRemoveLibraryItem(id)}
            onMoveItemCollection={handleMoveItemCollection}
            onCreateCollection={handleCreateCollection}
            onRenameCollection={handleRenameCollection}
            onDeleteCollection={handleDeleteCollection}
            onOpenSession={handleOpenSession}
            onOpenSavedPaper={(paper, item) =>
              setInspectedPaper({
                paper,
                libraryItemId: item.id,
                backLabel: activeCollectionId ? 'Back to Collection' : 'Back to Library',
              })
            }
            onNewResearch={handleNewResearch}
            onRefresh={handleRefreshCurrentView}
            onInspectEvidence={(target) => setEvidenceTarget(target)}
            onCopySuccess={showToast}
            onNavigate={navigate}
            onMarkAllRead={handleMarkAllRead}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onLogout={handleLogout}
          />
        )}

        {route === 'report' && (
          <FullResearchReportView
            session={session}
            settings={settings}
            openedFrom={openedFrom}
            isRefreshing={isRefreshing}
            onRefresh={authUser ? handleRefreshCurrentView : undefined}
            onNewResearch={handleNewResearch}
            onSaveReport={() => {
              if (!authUser) {
                openSaveHistoryModal(
                  'Create an account or sign in to save this research report to your library.',
                );
                return;
              }
              if (session.report) void handleSaveReport(session.report);
            }}
            onInspectPaper={(paper) => setInspectedPaper({ paper, backLabel: 'Back to Report' })}
            onInspectEvidence={(target) => setEvidenceTarget(target)}
            onCopySuccess={showToast}
            onNavigate={navigate}
          />
        )}

        {route === 'settings' && authUser && (
          <SettingsView
            user={authUser}
            settings={settings}
            readiness={readiness}
            notifications={notifications}
            onSaveSettings={handleSaveSettings}
            onNavigate={navigate}
            onMarkAllRead={handleMarkAllRead}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onLogout={handleLogout}
          />
        )}

        {route === 'profile' && authUser && (
          <ProfileView
            user={authUser}
            settings={settings}
            notifications={notifications}
            onUserUpdated={handleUserProfileUpdated}
            onMarkAllRead={handleMarkAllRead}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onNavigate={navigate}
            onLogout={handleLogout}
            onShowToast={showToast}
          />
        )}

        {route === 'history' && authUser && (
          <ResearchHistoryView
            user={authUser}
            activeSessionId={session.id}
            sessions={recentSessions}
            isRefreshing={isRefreshing}
            refreshError={refreshError}
            settings={settings}
            notifications={notifications}
            onOpenSession={handleOpenSession}
            onDeleteSession={handleDeleteSession}
            onNewResearch={handleNewResearch}
            onRefresh={handleRefreshCurrentView}
            onMarkAllRead={handleMarkAllRead}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onNavigate={navigate}
            onLogout={handleLogout}
          />
        )}
      </main>

      <EvidenceDrawer
        target={evidenceTarget}
        question={session.question}
        papers={session.papers}
        libraryPapers={libraryPapers}
        evidenceClaims={session.evidenceClaims}
        isDemo={session.isDemo}
        onClose={() => setEvidenceTarget(null)}
        onSavePaper={(paper) => handleSavePaper(paper)}
        onComparePaper={(paperId) => {
          if (!selectedPaperIds.includes(paperId)) {
            handleToggleComparePaper(paperId);
          }
          setEvidenceTarget(null);
          navigate('compare');
        }}
      />

      <PaperDetailDrawer
        paper={inspectedPaper?.paper || null}
        libraryItem={inspectedLibraryItem}
        collections={collections}
        associatedSession={inspectedAssociatedSession}
        citationFormat={settings.citationFormat}
        backLabel={inspectedPaper?.backLabel || 'Back to Library'}
        onClose={() => setInspectedPaper(null)}
        onCopyCitation={(msg) => showToast(msg)}
        onOpenSession={(sid) => handleOpenSession(sid, route === 'library' ? 'library' : 'history')}
        onAssignCollection={handleMoveItemCollection}
        onRemoveFromLibrary={(id) => handleRemoveLibraryItem(id)}
        onSaveToLibrary={(paper, colId) => handleSavePaper(paper, colId)}
      />

      <SaveHistoryModal
        open={saveModalState.open}
        reason={saveModalState.reason}
        hasActiveGuestResearch={Boolean(activeGuestSessionId)}
        onSignInSignUp={() => openSignInScreen('login', saveModalState.desiredHash || '#/explore')}
        onDismiss={() => setSaveModalState({ open: false })}
      />

      <Toast toast={toast} />
    </div>
  );
}
