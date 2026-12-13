import type {
  AcademicPaper,
  AuthUser,
  HypothesisItem,
  LibraryCollection,
  LibraryItem,
  ResearchGap,
  ResearchSession,
  UserSettings,
} from '../types/research';

export interface ReadinessResponse {
  ready: boolean;
  supabaseConfigured?: boolean;
  database?: {
    connected: boolean;
    schemaReady: boolean;
    message?: string;
  };
  geminiConfigured: boolean;
  geminiModel: string;
  quotas?: {
    dailyUserLimit: number;
    dailyUserUsed: number;
    dailyUserRemaining: number;
  };
  academicSources: Record<string, { available: boolean; apiKeyConfigured?: boolean }>;
  persistence: {
    provider?: string;
    sessionsCount: number;
    libraryItemsCount: number;
    collectionsCount: number;
  };
}

export interface SessionSummaryItem {
  id: string;
  question: string;
  stage: ResearchSession['stage'];
  papersCount: number;
  gapsCount: number;
  hypothesesCount: number;
  hasReport?: boolean;
  createdAt: string;
  completedAt: string | null;
}

export interface AuthStatusResult {
  user: AuthUser | null;
  supabaseConfigured: boolean;
  configError?: string;
}

export interface RegisterResult {
  user: AuthUser | null;
  emailConfirmationRequired: boolean;
  message?: string;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }
  return fetch(input, {
    ...init,
    credentials: 'include',
    headers,
  });
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    throw new ApiError(`Unexpected response from server (${res.status}).`, res.status);
  }
  if (!res.ok) {
    throw new ApiError(
      String(data.error || `Request failed with HTTP ${res.status}.`),
      res.status,
      typeof data.code === 'string' ? data.code : undefined,
    );
  }
  return data as unknown as T;
}

// --- Authentication & Profile (Supabase Auth + Supabase Storage) ---

export async function fetchAuthStatus(): Promise<AuthStatusResult> {
  const res = await apiFetch('/api/auth/me');
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    return { user: null, supabaseConfigured: true };
  }

  if (res.status === 503 && data.code === 'SUPABASE_NOT_CONFIGURED') {
    return {
      user: null,
      supabaseConfigured: false,
      configError:
        typeof data.error === 'string'
          ? data.error
          : 'Configure SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in Settings > Secrets to enable authentication.',
    };
  }

  if (res.status === 503 && data.code === 'DATABASE_SCHEMA_NOT_INITIALIZED') {
    return {
      user: null,
      supabaseConfigured: true,
      configError:
        typeof data.error === 'string'
          ? data.error
          : 'Run the Aletheia SQL migration in your Supabase SQL Editor to initialize tables.',
    };
  }

  if (res.status === 401 || !res.ok) {
    return {
      user: null,
      supabaseConfigured: data.supabaseConfigured !== false,
    };
  }

  return {
    user: data.authenticated ? (data.user as AuthUser | null) : null,
    supabaseConfigured: true,
  };
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  const status = await fetchAuthStatus();
  return status.user;
}

export async function registerUserApi(params: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  rememberMe: boolean;
}): Promise<RegisterResult> {
  const res = await apiFetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<{
    authenticated: boolean;
    emailConfirmationRequired?: boolean;
    user: AuthUser | null;
    message?: string;
  }>(res);
  return {
    user: data.authenticated ? data.user : null,
    emailConfirmationRequired: Boolean(data.emailConfirmationRequired),
    message: data.message,
  };
}

export async function loginUserApi(params: {
  email: string;
  password: string;
  rememberMe: boolean;
}): Promise<AuthUser> {
  const res = await apiFetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<{ user: AuthUser }>(res);
  return data.user;
}

export async function exchangeAuthSessionApi(params: {
  accessToken: string;
  refreshToken: string;
  rememberMe?: boolean;
}): Promise<AuthUser> {
  const res = await apiFetch('/api/auth/session/exchange', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<{ user: AuthUser }>(res);
  return data.user;
}

export async function logoutUserApi(): Promise<void> {
  const res = await apiFetch('/api/auth/logout', { method: 'POST' });
  await parseJsonOrThrow<{ ok: boolean }>(res);
}

export async function forgotPasswordApi(email: string): Promise<{
  ok: boolean;
  message: string;
}> {
  const res = await apiFetch('/api/auth/forgot-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  const data = await parseJsonOrThrow<{ ok: boolean; message: string }>(res);
  return {
    ok: Boolean(data.ok),
    message: data.message || 'Check your email for password reset instructions.',
  };
}

export async function resetPasswordApi(params: {
  accessToken?: string;
  refreshToken?: string;
  tokenHash?: string;
  email?: string;
  otpCode?: string;
  newPassword: string;
  confirmNewPassword: string;
}): Promise<string> {
  const res = await apiFetch('/api/auth/reset-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<{ message: string }>(res);
  return data.message;
}

export async function changePasswordApi(params: {
  currentPassword: string;
  newPassword: string;
  confirmNewPassword: string;
}): Promise<string> {
  const res = await apiFetch('/api/auth/change-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<{ message: string }>(res);
  return data.message;
}

export async function updateProfileApi(params: {
  displayName?: string;
  specialization?: string;
}): Promise<AuthUser> {
  const res = await apiFetch('/api/profile', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<{ user: AuthUser }>(res);
  return data.user;
}

export async function uploadAvatarApi(dataUrl: string): Promise<AuthUser> {
  const res = await apiFetch('/api/profile/avatar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl }),
  });
  const data = await parseJsonOrThrow<{ user: AuthUser }>(res);
  return data.user;
}

export async function deleteAvatarApi(): Promise<AuthUser> {
  const res = await apiFetch('/api/profile/avatar', { method: 'DELETE' });
  const data = await parseJsonOrThrow<{ user: AuthUser }>(res);
  return data.user;
}

// --- Research & Workspace ---

export async function fetchReadiness(): Promise<ReadinessResponse> {
  const res = await apiFetch('/api/readiness');
  return parseJsonOrThrow<ReadinessResponse>(res);
}

export async function startResearchRun(
  question: string,
  settings: UserSettings,
): Promise<{ sessionId: string; session: ResearchSession }> {
  const res = await apiFetch('/api/research/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, settings }),
  });
  return parseJsonOrThrow<{ sessionId: string; session: ResearchSession }>(res);
}

export async function fetchResearchSession(sessionId: string): Promise<ResearchSession> {
  const res = await apiFetch(`/api/research/${encodeURIComponent(sessionId)}`);
  const data = await parseJsonOrThrow<{ session: ResearchSession }>(res);
  return data.session;
}

export async function deleteResearchSessionApi(sessionId: string): Promise<void> {
  const res = await apiFetch(`/api/research/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
  await parseJsonOrThrow<{ deleted: boolean }>(res);
}

export async function cancelResearchRun(sessionId: string): Promise<ResearchSession> {
  const res = await apiFetch(`/api/research/${encodeURIComponent(sessionId)}/cancel`, {
    method: 'POST',
  });
  const data = await parseJsonOrThrow<{ session: ResearchSession }>(res);
  return data.session;
}

export async function retryResearchRun(
  sessionId: string,
): Promise<{ sessionId: string; session: ResearchSession }> {
  const res = await apiFetch(`/api/research/${encodeURIComponent(sessionId)}/retry`, {
    method: 'POST',
  });
  return parseJsonOrThrow<{ sessionId: string; session: ResearchSession }>(res);
}

export async function fetchSessionList(): Promise<SessionSummaryItem[]> {
  const res = await apiFetch('/api/sessions');
  const data = await parseJsonOrThrow<{ sessions: SessionSummaryItem[] }>(res);
  return data.sessions;
}

export async function saveStudyComparisonApi(
  sessionId: string,
  paperIds: string[],
): Promise<void> {
  const res = await apiFetch('/api/papers/compare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, paperIds }),
  });
  await parseJsonOrThrow<unknown>(res);
}

export async function generateHypothesisApi(params: {
  sessionId: string;
  query: string;
  gap?: ResearchGap;
  papers: AcademicPaper[];
  existingCount: number;
}): Promise<HypothesisItem> {
  const res = await apiFetch('/api/hypotheses/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<{ hypothesis: HypothesisItem }>(res);
  return data.hypothesis;
}

export async function fetchLibraryApi(): Promise<{
  items: LibraryItem[];
  collections: LibraryCollection[];
}> {
  const res = await apiFetch('/api/library');
  return parseJsonOrThrow<{ items: LibraryItem[]; collections: LibraryCollection[] }>(res);
}

export async function saveLibraryItemApi(item: LibraryItem): Promise<LibraryItem> {
  const res = await apiFetch('/api/library', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(item),
  });
  const data = await parseJsonOrThrow<{ item: LibraryItem }>(res);
  return data.item;
}

export async function deleteLibraryItemApi(id: string): Promise<void> {
  const res = await apiFetch(`/api/library/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  await parseJsonOrThrow<{ removed: boolean }>(res);
}

export async function createCollectionApi(name: string): Promise<LibraryCollection> {
  const res = await apiFetch('/api/library/collections', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  const data = await parseJsonOrThrow<{ collection: LibraryCollection }>(res);
  return data.collection;
}

export async function renameCollectionApi(id: string, name: string): Promise<LibraryCollection> {
  const res = await apiFetch(`/api/library/collections/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  const data = await parseJsonOrThrow<{ collection: LibraryCollection }>(res);
  return data.collection;
}

export async function deleteCollectionApi(
  id: string,
): Promise<{ deleted: boolean; unassignedItemsCount: number }> {
  const res = await apiFetch(`/api/library/collections/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return parseJsonOrThrow<{ deleted: boolean; unassignedItemsCount: number }>(res);
}

export async function downloadResearchExportApi(
  sessionId: string,
  format: 'markdown' | 'bibtex',
  citationFormat: 'bibtex' | 'apa' | 'ieee' = 'bibtex',
): Promise<{ content: string; filename: string; contentType: string }> {
  const params = new URLSearchParams({ format, citationFormat });
  const res = await apiFetch(`/api/research/${encodeURIComponent(sessionId)}/export?${params.toString()}`);
  if (!res.ok) {
    const text = await res.text();
    let msg = `Unable to download ${format} export (${res.status}).`;
    try {
      const parsed = JSON.parse(text) as { error?: string; code?: string };
      if (parsed.error) msg = parsed.error;
      throw new ApiError(msg, res.status, parsed.code);
    } catch (err) {
      if (err instanceof ApiError) throw err;
      throw new ApiError(msg, res.status);
    }
  }
  const content = await res.text();
  const contentType =
    res.headers.get('content-type') ||
    (format === 'bibtex' ? 'application/x-bibtex;charset=utf-8' : 'text/markdown;charset=utf-8');
  const filename =
    format === 'bibtex' ? 'aletheia-citations.bib' : 'aletheia-research-report.md';
  return { content, filename, contentType };
}

export async function fetchSettingsApi(): Promise<UserSettings> {
  const res = await apiFetch('/api/settings');
  const data = await parseJsonOrThrow<{ settings: UserSettings }>(res);
  return data.settings;
}

export async function saveSettingsApi(settings: UserSettings): Promise<UserSettings> {
  const res = await apiFetch('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
  const data = await parseJsonOrThrow<{ settings: UserSettings }>(res);
  return data.settings;
}

// --- Ephemeral Guest Research & Post-Auth Claim ---

export async function startGuestResearchRun(
  question: string,
  settings?: Partial<UserSettings>,
): Promise<{
  sessionId: string;
  session: ResearchSession;
  guestAllowance?: { dailyLimit: number; dailyRemaining: number };
}> {
  const res = await apiFetch('/api/guest/research/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, settings }),
  });
  return parseJsonOrThrow<{
    sessionId: string;
    session: ResearchSession;
    guestAllowance?: { dailyLimit: number; dailyRemaining: number };
  }>(res);
}

export async function fetchGuestResearchSession(sessionId: string): Promise<ResearchSession> {
  const res = await apiFetch(`/api/guest/research/${encodeURIComponent(sessionId)}`);
  const data = await parseJsonOrThrow<{ session: ResearchSession }>(res);
  return data.session;
}

export async function cancelGuestResearchRun(sessionId: string): Promise<ResearchSession> {
  const res = await apiFetch(`/api/guest/research/${encodeURIComponent(sessionId)}/cancel`, {
    method: 'POST',
  });
  const data = await parseJsonOrThrow<{ session: ResearchSession }>(res);
  return data.session;
}

export async function retryGuestResearchRun(
  sessionId: string,
): Promise<{ sessionId: string; session: ResearchSession }> {
  const res = await apiFetch(`/api/guest/research/${encodeURIComponent(sessionId)}/retry`, {
    method: 'POST',
  });
  return parseJsonOrThrow<{ sessionId: string; session: ResearchSession }>(res);
}

export async function generateGuestHypothesisApi(params: {
  sessionId: string;
  query: string;
  gap?: ResearchGap;
  papers: AcademicPaper[];
  existingCount: number;
}): Promise<HypothesisItem> {
  const res = await apiFetch('/api/guest/hypotheses/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<{ hypothesis: HypothesisItem }>(res);
  return data.hypothesis;
}

export async function downloadGuestResearchExportApi(
  sessionId: string,
  format: 'markdown' | 'bibtex',
  citationFormat: 'bibtex' | 'apa' | 'ieee' = 'bibtex',
): Promise<{ content: string; filename: string; contentType: string }> {
  const params = new URLSearchParams({ format, citationFormat });
  const res = await apiFetch(
    `/api/guest/research/${encodeURIComponent(sessionId)}/export?${params.toString()}`,
  );
  if (!res.ok) {
    const text = await res.text();
    let msg = `Unable to download ${format} export (${res.status}).`;
    try {
      const parsed = JSON.parse(text) as { error?: string; code?: string };
      if (parsed.error) msg = parsed.error;
      throw new ApiError(msg, res.status, parsed.code);
    } catch (err) {
      if (err instanceof ApiError) throw err;
      throw new ApiError(msg, res.status);
    }
  }
  const content = await res.text();
  const contentType =
    res.headers.get('content-type') ||
    (format === 'bibtex' ? 'application/x-bibtex;charset=utf-8' : 'text/markdown;charset=utf-8');
  const filename =
    format === 'bibtex' ? 'aletheia-citations.bib' : 'aletheia-research-report.md';
  return { content, filename, contentType };
}

export async function claimGuestResearchSessionApi(guestSessionId: string): Promise<{
  sessionId: string;
  session: ResearchSession;
  alreadyClaimed: boolean;
}> {
  const res = await apiFetch(`/api/guest/research/${encodeURIComponent(guestSessionId)}/claim`, {
    method: 'POST',
  });
  return parseJsonOrThrow<{
    sessionId: string;
    session: ResearchSession;
    alreadyClaimed: boolean;
  }>(res);
}

