import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import type { Express, Request, Response } from 'express';
import type {
  AcademicPaper,
  LibraryItem,
  ResearchGap,
  ResearchSession,
  UserSettings,
} from './src/types/research.ts';
import {
  AuthService,
  clearAuthCookies,
  createCsrfOriginGuard,
  createRequireAuthMiddleware,
  extractTokensFromRequest,
  GUEST_COOKIE_NAME,
  isSecureRequest,
  setAuthCookies,
  setGuestCookie,
  setNoStoreHeaders,
} from './server/auth.ts';
import type { AuthenticatedRequest } from './server/auth.ts';
import {
  isGeminiConfigured,
  isSupabaseConfigured,
  loadConfig,
} from './server/config.ts';
import type { ServerConfig } from './server/config.ts';
import {
  formatGeminiError,
  generateTargetedHypothesis,
  getActiveGeminiModel,
  runGeminiSmokeTest,
} from './server/geminiService.ts';
import { GuestSessionStore } from './server/guestStore.ts';
import {
  createInitialSession,
  runAutonomousResearch,
  validateResearchQuestion,
} from './server/orchestrator.ts';
import { SessionStore } from './server/sessionStore.ts';
import { formatSupabaseError } from './server/supabaseClient.ts';
import { generateBibtexBundle, generateMarkdownReport } from './src/utils/citations.ts';
import { createDefaultUserSettings } from './src/data/seedResearch.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TERMINAL_STAGES = new Set(['completed', 'partially_completed', 'failed', 'cancelled']);
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export interface AletheiaServerContext {
  app: Express;
  config: ServerConfig;
  store: SessionStore;
  guestStore: GuestSessionStore;
  authService: AuthService;
}

export function createApiApp(customConfig?: ServerConfig): AletheiaServerContext {
  const config = customConfig || loadConfig();
  const store = new SessionStore();
  const guestStore = new GuestSessionStore();
  const authService = new AuthService(store, config);
  const requireAuth = createRequireAuthMiddleware(authService, config);

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(cookieParser());
  app.use(express.json({ limit: config.maxBodyBytes }));

  // CSRF Origin Guard on mutating API routes
  app.use('/api', createCsrfOriginGuard(config));

  // Sliding-window in-memory rate limiter for auth brute-force & endpoint burst protection
  const rateBuckets = new Map<string, number[]>();
  function checkRateLimit(key: string, maxRequests = 24, windowMs = 5 * 60 * 1000): boolean {
    const now = Date.now();
    const history = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (history.length >= maxRequests) {
      rateBuckets.set(key, history);
      return false;
    }
    history.push(now);
    rateBuckets.set(key, history);
    return true;
  }

  function handleRouteError(res: Response, err: unknown, fallbackMessage = 'Request failed.'): void {
    const formatted = formatSupabaseError(err);
    res.status(formatted.status).json({
      error: formatted.message || fallbackMessage,
      code: formatted.code,
    });
  }

  async function resolveOwnedSession(
    req: AuthenticatedRequest,
    res: Response,
    sessionId: string,
  ): Promise<ResearchSession | null> {
    const userId = req.authUser!.id;
    const client = req.supabaseClient!;
    try {
      const session = await store.getUserSession(client, userId, sessionId);
      if (!session) {
        res.status(404).json({ error: 'Research session not found.', code: 'SESSION_NOT_FOUND' });
        return null;
      }
      return session;
    } catch (err) {
      handleRouteError(res, err, 'Unable to load research session.');
      return null;
    }
  }

  function getRequestBaseUrl(req: Request): string {
    const forwardedHost = (req.get('x-forwarded-host') || '').split(',')[0].trim();
    const rawOrigin = (req.get('origin') || '').trim();
    if (rawOrigin) {
      try {
        const parsedOrigin = new URL(rawOrigin);
        if (parsedOrigin.protocol === 'https:' || parsedOrigin.protocol === 'http:') {
          return parsedOrigin.origin;
        }
      } catch {
        // Ignore malformed Origin header
      }
    }
    const proto = isSecureRequest(req) ? 'https' : 'http';
    const host = forwardedHost || (req.get('host') || '').trim();
    if (!host) return '';
    return `${proto}://${host}`;
  }

  // 1. Public Health Check (no credentials exposed)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'aletheia-research-agent',
      supabaseConfigured: isSupabaseConfigured(config),
      geminiConfigured: isGeminiConfigured(config),
      timestamp: new Date().toISOString(),
    });
  });

  // 2. Authentication Endpoints (Supabase Auth + HttpOnly Cookies / Bearer Token)
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const clientIp = req.ip || 'local';
    if (!checkRateLimit(`auth-register:${clientIp}`, 12, 15 * 60 * 1000)) {
      res.status(429).json({
        error: 'Too many registration attempts. Please try again shortly.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    try {
      const { fullName, email, password, confirmPassword, rememberMe = true } = req.body ?? {};
      const result = await authService.registerUser({
        fullName: String(fullName ?? ''),
        email: String(email ?? ''),
        password: String(password ?? ''),
        confirmPassword: String(confirmPassword ?? ''),
        redirectBaseUrl: getRequestBaseUrl(req),
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error, code: result.code });
        return;
      }

      if (result.emailConfirmationRequired || !result.tokens || !result.user) {
        res.status(201).json({
          authenticated: false,
          emailConfirmationRequired: true,
          user: null,
          message:
            result.message ||
            'Account created! Please confirm your email address before signing in.',
        });
        return;
      }

      setAuthCookies(res, {
        tokens: result.tokens,
        rememberMe: Boolean(rememberMe),
        secure: isSecureRequest(req),
      });

      res.status(201).json({
        authenticated: true,
        emailConfirmationRequired: false,
        user: result.user,
      });
    } catch (err) {
      handleRouteError(res, err, 'Unable to complete registration.');
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const clientIp = req.ip || 'local';
    const emailHint = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (
      !checkRateLimit(`auth-login-ip:${clientIp}`, 20, 15 * 60 * 1000) ||
      (emailHint && !checkRateLimit(`auth-login-acct:${emailHint}`, 10, 15 * 60 * 1000))
    ) {
      res.status(429).json({
        error: 'Too many sign-in attempts. Please wait a few minutes before retrying.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    try {
      const { email, password, rememberMe = false } = req.body ?? {};
      const authResult = await authService.authenticateCredentials({
        email: String(email ?? ''),
        password: String(password ?? ''),
      });

      if (!authResult.ok) {
        res.status(authResult.status).json({ error: authResult.error, code: authResult.code });
        return;
      }

      setAuthCookies(res, {
        tokens: authResult.tokens,
        rememberMe: Boolean(rememberMe),
        secure: isSecureRequest(req),
      });

      res.json({
        authenticated: true,
        user: authResult.user,
      });
    } catch (err) {
      handleRouteError(res, err, 'Unable to sign in right now.');
    }
  });

  // Exchange Supabase email-confirmation redirect tokens into HttpOnly cookies
  app.post('/api/auth/session/exchange', async (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    try {
      const { accessToken, refreshToken, rememberMe = true } = req.body ?? {};
      const result = await authService.exchangeTokens({
        accessToken: String(accessToken ?? ''),
        refreshToken: String(refreshToken ?? ''),
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error, code: result.code });
        return;
      }

      setAuthCookies(res, {
        tokens: result.tokens,
        rememberMe: Boolean(rememberMe),
        secure: isSecureRequest(req),
      });

      res.json({
        authenticated: true,
        user: result.user,
      });
    } catch (err) {
      handleRouteError(res, err, 'Unable to verify email confirmation session.');
    }
  });

  app.post('/api/auth/logout', async (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const { accessToken } = extractTokensFromRequest(req);
    await authService.logoutSession(accessToken);
    clearAuthCookies(res, isSecureRequest(req));
    res.json({ ok: true, authenticated: false });
  });

  app.get('/api/auth/me', async (req: Request, res: Response) => {
    setNoStoreHeaders(res);

    if (!isSupabaseConfigured(config)) {
      res.status(503).json({
        authenticated: false,
        supabaseConfigured: false,
        user: null,
        code: 'SUPABASE_NOT_CONFIGURED',
        error:
          'Supabase authentication is not configured yet. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in Settings > Secrets.',
      });
      return;
    }

    const { accessToken, refreshToken, rememberMe } = extractTokensFromRequest(req);
    if (!accessToken && !refreshToken) {
      res.status(401).json({
        authenticated: false,
        supabaseConfigured: true,
        user: null,
        code: 'UNAUTHENTICATED',
      });
      return;
    }

    try {
      const resolved = await authService.resolveSessionFromTokens({ accessToken, refreshToken });
      if (!resolved) {
        clearAuthCookies(res, isSecureRequest(req));
        res.status(401).json({
          authenticated: false,
          supabaseConfigured: true,
          user: null,
          code: 'SESSION_EXPIRED',
        });
        return;
      }

      if (resolved.refreshedTokens) {
        setAuthCookies(res, {
          tokens: resolved.refreshedTokens,
          rememberMe,
          secure: isSecureRequest(req),
        });
      }

      res.json({
        authenticated: true,
        supabaseConfigured: true,
        user: resolved.user,
      });
    } catch (err) {
      const formatted = formatSupabaseError(err);
      res.status(formatted.status).json({
        authenticated: false,
        supabaseConfigured: true,
        user: null,
        code: formatted.code,
        error: formatted.message,
      });
    }
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { currentPassword, newPassword, confirmNewPassword } = req.body ?? {};
      const result = await authService.changePassword({
        userEmail: req.authUser!.email,
        currentPassword: String(currentPassword ?? ''),
        newPassword: String(newPassword ?? ''),
        confirmNewPassword: String(confirmNewPassword ?? ''),
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error, code: result.code });
        return;
      }

      if (result.tokens) {
        const { rememberMe } = extractTokensFromRequest(req);
        setAuthCookies(res, {
          tokens: result.tokens,
          rememberMe,
          secure: isSecureRequest(req),
        });
      }

      res.json({ ok: true, message: 'Password updated successfully.' });
    } catch (err) {
      handleRouteError(res, err, 'Unable to update password.');
    }
  });

  app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const clientIp = req.ip || 'local';
    if (!checkRateLimit(`auth-forgot:${clientIp}`, 10, 15 * 60 * 1000)) {
      res.status(429).json({
        error: 'Too many password reset requests. Please try again later.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
      const result = await authService.sendPasswordResetEmail({
        email,
        requestBaseUrl: getRequestBaseUrl(req),
      });
      if (!result.ok) {
        res.status(result.status).json({
          ok: false,
          error: result.error,
          code: result.code,
        });
        return;
      }
      res.json({
        ok: true,
        message: result.message,
      });
    } catch (err) {
      handleRouteError(res, err, 'Unable to send password reset email.');
    }
  });

  app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const clientIp = req.ip || 'local';
    if (!checkRateLimit(`auth-reset:${clientIp}`, 10, 15 * 60 * 1000)) {
      res.status(429).json({
        error: 'Too many reset attempts. Please try again later.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    try {
      const {
        accessToken,
        refreshToken,
        tokenHash,
        email,
        token,
        otpCode,
        newPassword,
        confirmNewPassword,
      } = req.body ?? {};

      const result = await authService.resetPasswordWithRecovery({
        accessToken: typeof accessToken === 'string' ? accessToken : undefined,
        refreshToken: typeof refreshToken === 'string' ? refreshToken : undefined,
        tokenHash: typeof tokenHash === 'string' ? tokenHash : undefined,
        email: typeof email === 'string' ? email : undefined,
        otpCode: typeof otpCode === 'string' ? otpCode : typeof token === 'string' ? token : undefined,
        newPassword: String(newPassword ?? ''),
        confirmNewPassword: String(confirmNewPassword ?? ''),
      });

      if (!result.ok) {
        res.status(result.status).json({ error: result.error, code: result.code });
        return;
      }

      clearAuthCookies(res, isSecureRequest(req));
      res.json({ ok: true, message: 'Your password has been reset. You can now sign in.' });
    } catch (err) {
      handleRouteError(res, err, 'Unable to reset password.');
    }
  });

  // 3. Profile & Supabase Storage Avatar Management (strictly authenticated owner + RLS)
  app.get('/api/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const profile = await authService.getUserProfile(req.supabaseClient!, req.authUser!.id);
      if (!profile) {
        res.status(404).json({ error: 'Profile not found.' });
        return;
      }
      res.json({ user: profile });
    } catch (err) {
      handleRouteError(res, err, 'Unable to load profile.');
    }
  });

  app.patch('/api/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { displayName, specialization } = req.body ?? {};
      const result = await authService.updateProfile(req.supabaseClient!, {
        userId: req.authUser!.id,
        displayName: typeof displayName === 'string' ? displayName : undefined,
        specialization: typeof specialization === 'string' ? specialization : undefined,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ user: result.user });
    } catch (err) {
      handleRouteError(res, err, 'Unable to update profile.');
    }
  });

  app.post('/api/profile/avatar', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawData =
        typeof req.body?.dataUrl === 'string'
          ? req.body.dataUrl
          : typeof req.body?.dataBase64 === 'string'
            ? req.body.dataBase64
            : '';

      if (!rawData) {
        res.status(400).json({ error: 'Please select a JPEG, PNG, or WebP image file.' });
        return;
      }

      const cleanedBase64 = rawData.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/i, '').trim();
      if (!cleanedBase64) {
        res.status(400).json({ error: 'Invalid image payload.' });
        return;
      }

      let bytes: Buffer;
      try {
        bytes = Buffer.from(cleanedBase64, 'base64');
      } catch {
        res.status(400).json({ error: 'Invalid base64 image data.' });
        return;
      }

      const result = await authService.saveUserAvatar(
        req.supabaseClient!,
        req.authUser!.id,
        new Uint8Array(bytes),
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ user: result.user });
    } catch (err) {
      handleRouteError(res, err, 'Unable to upload avatar.');
    }
  });

  app.get('/api/profile/avatar', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const avatar = await authService.getUserAvatarBytes(req.supabaseClient!, req.authUser!.id);
      if (!avatar) {
        res.status(404).json({ error: 'No custom avatar uploaded.' });
        return;
      }
      res.setHeader('Content-Type', avatar.mime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(Buffer.from(avatar.bytes));
    } catch (err) {
      handleRouteError(res, err, 'Unable to fetch profile avatar.');
    }
  });

  app.delete('/api/profile/avatar', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const updated = await authService.removeUserAvatar(req.supabaseClient!, req.authUser!.id);
      if (!updated) {
        res.status(404).json({ error: 'Profile not found.' });
        return;
      }
      res.json({ user: updated });
    } catch (err) {
      handleRouteError(res, err, 'Unable to remove profile avatar.');
    }
  });

  // 4. Readiness & Diagnostics (authenticated; smoke test disabled in production)
  app.get('/api/readiness', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.authUser!.id;
      const client = req.supabaseClient!;
      const geminiReady = isGeminiConfigured(config);

      const [dbStatus, libraryData, userSessions, usedToday] = await Promise.all([
        store.checkDatabaseConnectivity(client),
        store.getUserLibrary(client, userId),
        store.listUserSessions(client, userId),
        store.countUserRecentUsageEvents(client, userId, 'research_start', ONE_DAY_MS),
      ]);

      res.json({
        ready: dbStatus.connected && dbStatus.schemaReady,
        supabaseConfigured: isSupabaseConfigured(config),
        database: dbStatus,
        geminiConfigured: geminiReady,
        geminiModel: getActiveGeminiModel(config.geminiModel),
        quotas: {
          dailyUserLimit: config.maxDailyResearchPerUser,
          dailyUserUsed: usedToday,
          dailyUserRemaining: Math.max(0, config.maxDailyResearchPerUser - usedToday),
        },
        academicSources: {
          arxiv: { available: true, authRequired: false },
          crossref: { available: true, politeMailto: Boolean(config.crossrefMailto) },
          openalex: { available: true, apiKeyConfigured: Boolean(config.openAlexApiKey) },
          semanticScholar: {
            available: true,
            apiKeyConfigured: Boolean(config.semanticScholarApiKey),
          },
        },
        persistence: {
          provider: 'supabase-cloud',
          sessionsCount: userSessions.length,
          libraryItemsCount: libraryData.items.length,
          collectionsCount: libraryData.collections.length,
        },
      });
    } catch (err) {
      handleRouteError(res, err, 'Unable to check system readiness.');
    }
  });

  app.get('/api/gemini/smoke', requireAuth, async (_req: AuthenticatedRequest, res: Response) => {
    if (config.isProduction) {
      res.status(404).json({ error: 'Not available in production mode.', code: 'NOT_FOUND' });
      return;
    }
    try {
      const result = await runGeminiSmokeTest(config);
      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({
        ok: false,
        error: formatted.message,
        code: formatted.code,
      });
    }
  });

  // 5. Autonomous Research Sessions (Authenticated + RLS + Quota Protected + Owner Isolated)
  const handleStartResearch = async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.authUser!.id;
    const client = req.supabaseClient!;

    if (!checkRateLimit(`research:${userId}`, 12, 5 * 60 * 1000)) {
      res.status(429).json({
        error: 'Too many research runs started recently. Please wait a few minutes.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    try {
      const body = req.body ?? {};
      const rawQuestion = body.question ?? body.query;
      const validation = validateResearchQuestion(rawQuestion);
      if (!validation.valid || !validation.question) {
        res.status(400).json({
          error: validation.error || 'Please provide a valid research question.',
          code: 'INVALID_QUESTION',
        });
        return;
      }

      // Reuse recent identical completed session by the same user unless explicitly forced
      if (!body.forceNew) {
        const reusable = await store.findRecentIdenticalUserSession(
          client,
          userId,
          validation.question,
        );
        if (reusable) {
          res.status(200).json({
            sessionId: reusable.id,
            session: reusable,
            reusedRecent: true,
          });
          return;
        }
      }

      if (!isGeminiConfigured(config)) {
        res.status(400).json({
          error:
            'GEMINI_API_KEY is not configured on the server. Configure it in server Secrets to execute live autonomous research.',
          code: 'MISSING_API_KEY',
        });
        return;
      }

      const [activeCount, userDailyRuns] = await Promise.all([
        store.countUserActiveSessions(client, userId),
        store.countUserRecentUsageEvents(client, userId, 'research_start', ONE_DAY_MS),
      ]);

      if (activeCount >= config.maxConcurrentResearchPerUser) {
        res.status(429).json({
          error: `You already have ${config.maxConcurrentResearchPerUser} active research runs in progress. Wait for one to finish or cancel it first.`,
          code: 'CONCURRENT_LIMIT_REACHED',
        });
        return;
      }

      if (userDailyRuns >= config.maxDailyResearchPerUser) {
        res.status(429).json({
          error: `Daily research quota reached (${config.maxDailyResearchPerUser} runs per 24h). Please revisit earlier results or try again later.`,
          code: 'USER_DAILY_QUOTA_REACHED',
        });
        return;
      }

      const globalDailyRuns = store.countGlobalRecentUsageEvents('research_start', ONE_DAY_MS);
      if (globalDailyRuns >= config.maxGlobalDailyResearch) {
        res.status(429).json({
          error: 'Platform daily research capacity reached. Please try again later.',
          code: 'GLOBAL_QUOTA_REACHED',
        });
        return;
      }

      const baseSettings = await store.getUserSettings(client, userId);
      const overrideSettings = body.settings as Partial<UserSettings> | undefined;
      const effectiveSettings: UserSettings = overrideSettings
        ? {
            ...baseSettings,
            ...overrideSettings,
            sources: {
              ...baseSettings.sources,
              ...(overrideSettings.sources || {}),
            },
            maxPapers: Math.min(
              12,
              Math.max(4, Number(overrideSettings.maxPapers ?? baseSettings.maxPapers) || 8),
            ),
          }
        : baseSettings;

      await store.recordUsageEvent(client, userId, 'research_start');

      const sessionId = `res-${crypto.randomBytes(5).toString('hex')}`;
      const initial = createInitialSession(sessionId, validation.question);
      await store.upsertSession(client, userId, initial);

      const runPromise = runAutonomousResearch({
        sessionId,
        ownerUserId: userId,
        supabaseClient: client,
        question: validation.question,
        settings: effectiveSettings,
        config,
        store,
      });

      if (req.query.sync === 'true') {
        const completed = await runPromise;
        res.status(completed.stage === 'failed' ? 502 : 200).json({
          sessionId: completed.id,
          session: completed,
        });
        return;
      }

      runPromise.catch(() => {
        // Errors are captured inside the session record by runAutonomousResearch
      });

      res.status(202).json({
        sessionId,
        session: initial,
      });
    } catch (err) {
      handleRouteError(res, err, 'Unable to start autonomous research.');
    }
  };

  app.post('/api/research/start', requireAuth, handleStartResearch);
  app.post('/api/research', requireAuth, handleStartResearch);

  app.get('/api/sessions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const sessions = await store.listUserSessions(req.supabaseClient!, req.authUser!.id);
      res.json({ sessions });
    } catch (err) {
      handleRouteError(res, err, 'Unable to load research history.');
    }
  });

  app.get('/api/research/:id/status', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const session = await resolveOwnedSession(req, res, req.params.id);
    if (!session) return;
    res.json({
      id: session.id,
      stage: session.stage,
      completedStages: session.completedStages,
      statusMessage: session.statusMessage,
      activity: session.activity,
      papersRetrievedCount: session.papersRetrievedCount,
      sourceStatuses: session.sourceStatuses,
      error: session.error,
    });
  });

  app.get('/api/research/:id/stream', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const session = await resolveOwnedSession(req, res, req.params.id);
    if (!session) return;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: unknown) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    sendEvent(session);
    if (TERMINAL_STAGES.has(session.stage)) {
      res.end();
      return;
    }

    const heartbeat = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 15000);

    const unsubscribe = store.subscribe(session.id, (updated) => {
      sendEvent(updated);
      if (TERMINAL_STAGES.has(updated.stage)) {
        clearInterval(heartbeat);
        unsubscribe();
        res.end();
      }
    });

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  app.get('/api/research/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const session = await resolveOwnedSession(req, res, req.params.id);
    if (!session) return;
    res.json({ session });
  });

  app.delete('/api/research/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const session = await resolveOwnedSession(req, res, req.params.id);
    if (!session) return;
    try {
      store.cancelSession(session.id);
      const deleted = await store.deleteUserSession(
        req.supabaseClient!,
        req.authUser!.id,
        session.id,
      );
      res.json({ deleted });
    } catch (err) {
      handleRouteError(res, err, 'Unable to delete research session.');
    }
  });

  app.post('/api/research/:id/cancel', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const session = await resolveOwnedSession(req, res, req.params.id);
    if (!session) return;
    try {
      const cancelled = store.cancelSession(session.id);
      if (!cancelled && !TERMINAL_STAGES.has(session.stage)) {
        await store.upsertSession(req.supabaseClient!, req.authUser!.id, {
          ...session,
          stage: 'cancelled',
          statusMessage: 'Research run cancelled by user.',
        });
      }
      const updated = await store.getUserSession(
        req.supabaseClient!,
        req.authUser!.id,
        session.id,
      );
      res.json({
        cancelled: true,
        session: updated,
      });
    } catch (err) {
      handleRouteError(res, err, 'Unable to cancel research run.');
    }
  });

  app.post('/api/research/:id/retry', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.authUser!.id;
    const client = req.supabaseClient!;
    const prev = await resolveOwnedSession(req, res, req.params.id);
    if (!prev) return;

    try {
      if (!isGeminiConfigured(config)) {
        res.status(400).json({
          error: 'GEMINI_API_KEY is not configured on the server.',
          code: 'MISSING_API_KEY',
        });
        return;
      }

      const [activeCount, userDailyRuns] = await Promise.all([
        store.countUserActiveSessions(client, userId),
        store.countUserRecentUsageEvents(client, userId, 'research_start', ONE_DAY_MS),
      ]);

      if (activeCount >= config.maxConcurrentResearchPerUser) {
        res.status(429).json({
          error: 'Concurrent research limit reached.',
          code: 'CONCURRENT_LIMIT_REACHED',
        });
        return;
      }

      if (userDailyRuns >= config.maxDailyResearchPerUser) {
        res.status(429).json({
          error: 'Daily research quota reached.',
          code: 'USER_DAILY_QUOTA_REACHED',
        });
        return;
      }

      const userSettings = await store.getUserSettings(client, userId);
      await store.recordUsageEvent(client, userId, 'research_start');

      const newSessionId = `res-${crypto.randomBytes(5).toString('hex')}`;
      const initial = createInitialSession(newSessionId, prev.question);
      await store.upsertSession(client, userId, initial);

      runAutonomousResearch({
        sessionId: newSessionId,
        ownerUserId: userId,
        supabaseClient: client,
        question: prev.question,
        settings: userSettings,
        config,
        store,
      }).catch(() => {});

      res.status(202).json({
        sessionId: newSessionId,
        session: initial,
      });
    } catch (err) {
      handleRouteError(res, err, 'Unable to retry research run.');
    }
  });

  app.get('/api/research/:id/papers', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const session = await resolveOwnedSession(req, res, req.params.id);
    if (!session) return;
    res.json({ papers: session.papers, sourceStatuses: session.sourceStatuses });
  });

  app.get('/api/research/:id/graph', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const session = await resolveOwnedSession(req, res, req.params.id);
    if (!session) return;
    res.json({ nodes: session.graphNodes, edges: session.graphEdges });
  });

  app.get('/api/research/:id/gaps', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const session = await resolveOwnedSession(req, res, req.params.id);
    if (!session) return;
    res.json({ gaps: session.gaps });
  });

  app.get('/api/research/:id/hypotheses', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const session = await resolveOwnedSession(req, res, req.params.id);
    if (!session) return;
    res.json({ hypotheses: session.hypotheses });
  });

  app.get('/api/research/:id/report', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const session = await resolveOwnedSession(req, res, req.params.id);
    if (!session) return;
    res.json({
      report: session.report,
      papers: session.papers,
      citationAudit: session.citationAudit,
    });
  });

  // Owner-verified server-side report & citation export endpoint
  app.get('/api/research/:id/export', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const session = await resolveOwnedSession(req, res, req.params.id);
    if (!session) return;

    const format = String(req.query.format || 'markdown').toLowerCase();
    const safeId = session.id.replace(/[^a-zA-Z0-9_-]/g, '');

    if (format === 'bibtex') {
      const bibtex = generateBibtexBundle(session.papers);
      res.setHeader('Content-Type', 'application/x-bibtex; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="aletheia-${safeId}.bib"`);
      res.send(bibtex);
      return;
    }

    const citationStyle =
      req.query.citationStyle === 'apa' || req.query.citationStyle === 'ieee'
        ? req.query.citationStyle
        : 'bibtex';
    const markdown = generateMarkdownReport(session, citationStyle);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="aletheia-${safeId}.md"`);
    res.send(markdown);
  });

  // 6. Multi-paper comparison (scoped strictly to authenticated user's session & library)
  app.post('/api/papers/compare', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.authUser!.id;
    const client = req.supabaseClient!;
    const { sessionId, paperIds = [] } = req.body ?? {};
    let session: ResearchSession | null = null;
    if (sessionId) {
      session = await resolveOwnedSession(req, res, String(sessionId));
      if (!session) return;
    }

    try {
      const library = await store.getUserLibrary(client, userId);
      const libraryPapers = library.items
        .map((i) => i.paper)
        .filter((p): p is AcademicPaper => Boolean(p));

      const pool = [...(session?.papers || []), ...libraryPapers];
      const idSet = new Set(Array.isArray(paperIds) ? paperIds.map(String) : []);
      const selected = pool.filter(
        (p, idx, arr) => idSet.has(p.id) && arr.findIndex((x) => x.id === p.id) === idx,
      );

      if (selected.length === 0) {
        res
          .status(400)
          .json({ error: 'Select at least one valid paper to compare.', code: 'NO_PAPERS_SELECTED' });
        return;
      }

      if (session) {
        await store
          .saveComparisonSelection(
            client,
            userId,
            session.id,
            selected.map((p) => p.id),
          )
          .catch(() => {});
      }

      const withAbstract = selected.filter((p) => Boolean(p.abstract)).length;
      res.json({
        papers: selected,
        comparative: session?.comparative || null,
        coverageSummary: `${selected.length} selected (${withAbstract} with abstracts, ${selected.length - withAbstract} metadata-only).`,
      });
    } catch (err) {
      handleRouteError(res, err, 'Unable to compare studies.');
    }
  });

  // 7. Targeted Hypothesis Generation (owner-scoped + RLS + quota-protected)
  app.post('/api/hypotheses/generate', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const userId = req.authUser!.id;
    const client = req.supabaseClient!;

    if (!checkRateLimit(`hypothesis:${userId}`, 20, 5 * 60 * 1000)) {
      res.status(429).json({
        error: 'Hypothesis rate limit reached. Please wait a moment.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    try {
      const { sessionId, query, gap, gapTitle, gapDescription, papers = [], existingCount = 0 } =
        req.body ?? {};

      let storedSession: ResearchSession | null = null;
      if (
        sessionId &&
        String(sessionId) !== 'empty-workspace' &&
        String(sessionId) !== 'demo-session-agi'
      ) {
        storedSession = await resolveOwnedSession(req, res, String(sessionId));
        if (!storedSession) return;
      }

      const contextPapers: AcademicPaper[] =
        storedSession && storedSession.papers.length > 0
          ? storedSession.papers
          : Array.isArray(papers)
            ? (papers as AcademicPaper[])
            : [];

      const targetGap: ResearchGap | null =
        (gap as ResearchGap | undefined) ||
        storedSession?.gaps.find((g) => g.title === gapTitle) ||
        (gapTitle
          ? {
              id: 'gap-ctx',
              category: 'Research Frontier',
              title: String(gapTitle),
              description: String(gapDescription || ''),
              whyItMatters: '',
              existingApproaches: '',
              missingEvidence: String(gapDescription || ''),
              potentialDirection: '',
              evidenceStrength: 'Moderate',
              supportingPaperIds: contextPapers.slice(0, 2).map((p) => p.id),
              supportingLabel: '',
              assessmentLimitations: '',
            }
          : null);

      const currentSettings = await store.getUserSettings(client, userId);
      const hypothesis = await generateTargetedHypothesis({
        question: String(storedSession?.question || query || 'Artificial General Intelligence'),
        papers: contextPapers,
        gap: targetGap,
        existingHypothesesCount: storedSession
          ? storedSession.hypotheses.length
          : Number(existingCount) || 0,
        researchDepth: currentSettings.researchDepth,
        config,
      });

      if (storedSession) {
        await store.upsertSession(client, userId, {
          ...storedSession,
          hypotheses: [hypothesis, ...storedSession.hypotheses],
        });
      }

      res.json({ hypothesis });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  // 8. Persistent User-Scoped Library & Collections (Supabase PostgreSQL + RLS)
  app.get('/api/library', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const data = await store.getUserLibrary(req.supabaseClient!, req.authUser!.id);
      res.json(data);
    } catch (err) {
      handleRouteError(res, err, 'Unable to load library.');
    }
  });

  app.post('/api/library', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const item = req.body as LibraryItem | undefined;
      if (!item || !item.id || !item.kind || !item.title) {
        res.status(400).json({ error: 'Invalid library item payload.', code: 'INVALID_LIBRARY_ITEM' });
        return;
      }
      const saved = await store.addUserLibraryItem(req.supabaseClient!, req.authUser!.id, {
        ...item,
        savedAt: item.savedAt || new Date().toISOString(),
      });
      res.status(201).json({ item: saved });
    } catch (err) {
      handleRouteError(res, err, 'Unable to save library item.');
    }
  });

  app.delete('/api/library/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const removed = await store.removeUserLibraryItem(
        req.supabaseClient!,
        req.authUser!.id,
        req.params.id,
      );
      if (!removed) {
        res.status(404).json({ error: 'Library item not found.', removed: false });
        return;
      }
      res.json({ removed });
    } catch (err) {
      handleRouteError(res, err, 'Unable to remove library item.');
    }
  });

  app.post(
    '/api/library/collections',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
        if (name.length < 2) {
          res.status(400).json({ error: 'Collection name must be at least 2 characters.' });
          return;
        }
        const collection = await store.createUserCollection(
          req.supabaseClient!,
          req.authUser!.id,
          name,
        );
        res.status(201).json({ collection });
      } catch (err) {
        handleRouteError(res, err, 'Unable to create collection.');
      }
    },
  );

  app.patch(
    '/api/library/collections/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
        if (name.length < 2) {
          res.status(400).json({ error: 'Collection name must be at least 2 characters.' });
          return;
        }
        const collection = await store.renameUserCollection(
          req.supabaseClient!,
          req.authUser!.id,
          req.params.id,
          name,
        );
        if (!collection) {
          res.status(404).json({ error: 'Collection not found.' });
          return;
        }
        res.json({ collection });
      } catch (err) {
        handleRouteError(res, err, 'Unable to rename collection.');
      }
    },
  );

  app.delete(
    '/api/library/collections/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const result = await store.deleteUserCollection(
          req.supabaseClient!,
          req.authUser!.id,
          req.params.id,
        );
        if (!result.deleted) {
          res.status(404).json({ error: 'Collection not found.', deleted: false });
          return;
        }
        res.json(result);
      } catch (err) {
        handleRouteError(res, err, 'Unable to delete collection.');
      }
    },
  );

  // 9. Persistent User-Scoped Settings / Preferences
  app.get('/api/settings', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const settings = await store.getUserSettings(req.supabaseClient!, req.authUser!.id);
      res.json({ settings });
    } catch (err) {
      handleRouteError(res, err, 'Unable to load settings.');
    }
  });

  app.put('/api/settings', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const next = req.body as Partial<UserSettings> | undefined;
      if (!next || typeof next !== 'object') {
        res.status(400).json({ error: 'Invalid settings payload.' });
        return;
      }
      const updated = await store.updateUserSettings(req.supabaseClient!, req.authUser!.id, next);
      res.json({ settings: updated });
    } catch (err) {
      handleRouteError(res, err, 'Unable to save settings.');
    }
  });

  // 10. Isolated Guest Research Endpoints (temporary server-validated ownership; never exposes Supabase private data)
  const getGuestTokenFromReq = (req: Request): string =>
    typeof req.cookies?.[GUEST_COOKIE_NAME] === 'string' ? req.cookies[GUEST_COOKIE_NAME].trim() : '';

  const ensureGuestToken = (req: Request, res: Response): string => {
    const existing = getGuestTokenFromReq(req);
    if (existing && /^[a-f0-9]{32,128}$/i.test(existing)) {
      return existing;
    }
    const created = guestStore.generateGuestToken();
    setGuestCookie(res, created, isSecureRequest(req));
    return created;
  };

  const resolveOwnedGuestSession = (
    req: Request,
    res: Response,
    sessionId: string,
  ): ResearchSession | null => {
    const token = getGuestTokenFromReq(req);
    const session = guestStore.getOwnedGuestSession(token, sessionId);
    if (!session) {
      res.status(404).json({
        error: 'Guest research session not found or expired.',
        code: 'GUEST_SESSION_NOT_FOUND',
      });
      return null;
    }
    return session;
  };

  app.post('/api/guest/research/start', async (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const clientIp = req.ip || 'local';
    const guestToken = ensureGuestToken(req, res);

    if (
      !checkRateLimit(`guest-research-ip:${clientIp}`, 10, 10 * 60 * 1000) ||
      !checkRateLimit(`guest-research-tok:${guestToken.slice(0, 16)}`, 6, 5 * 60 * 1000)
    ) {
      res.status(429).json({
        error: 'Too many guest research runs started recently. Please wait a few minutes or sign in.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    try {
      const body = req.body ?? {};
      const rawQuestion = body.question ?? body.query;
      const validation = validateResearchQuestion(rawQuestion);
      if (!validation.valid || !validation.question) {
        res.status(400).json({
          error: validation.error || 'Please provide a valid research question.',
          code: 'INVALID_QUESTION',
        });
        return;
      }

      if (!body.forceNew) {
        const reusable = guestStore.findRecentIdenticalGuestSession(guestToken, validation.question);
        if (reusable) {
          res.status(200).json({
            sessionId: reusable.id,
            session: reusable,
            reusedRecent: true,
          });
          return;
        }
      }

      const activeGuestRuns = guestStore.countGuestActiveSessions(guestToken);
      if (activeGuestRuns >= config.maxConcurrentResearchPerGuest) {
        res.status(429).json({
          error:
            'A guest research session is already running. Wait for it to finish or cancel it before starting another.',
          code: 'CONCURRENT_LIMIT_REACHED',
        });
        return;
      }

      const guestDailyRuns = guestStore.countGuestDailyUsage(guestToken, clientIp);
      if (guestDailyRuns >= config.maxDailyResearchPerGuest) {
        res.status(429).json({
          error: `Guest research allowance reached (${config.maxDailyResearchPerGuest} runs per 24h). Sign in for an expanded personal workspace quota.`,
          code: 'GUEST_QUOTA_REACHED',
        });
        return;
      }

      const globalDailyRuns = store.countGlobalRecentUsageEvents('research_start', ONE_DAY_MS);
      if (globalDailyRuns >= config.maxGlobalDailyResearch) {
        res.status(429).json({
          error: 'Platform daily research capacity reached. Please try again later.',
          code: 'GLOBAL_QUOTA_REACHED',
        });
        return;
      }

      if (!isGeminiConfigured(config)) {
        res.status(400).json({
          error:
            'GEMINI_API_KEY is not configured on the server. Configure it in server Secrets to execute live autonomous research.',
          code: 'MISSING_API_KEY',
        });
        return;
      }

      const defaultGuestSettings = createDefaultUserSettings('Guest Researcher');
      const overrideSettings = body.settings as Partial<UserSettings> | undefined;
      const effectiveSettings: UserSettings = overrideSettings
        ? {
            ...defaultGuestSettings,
            ...overrideSettings,
            sources: {
              ...defaultGuestSettings.sources,
              ...(overrideSettings.sources || {}),
            },
            maxPapers: Math.min(
              10,
              Math.max(4, Number(overrideSettings.maxPapers ?? defaultGuestSettings.maxPapers) || 8),
            ),
          }
        : defaultGuestSettings;

      store.recordGlobalUsageEvent('research_start');
      guestStore.recordGuestUsage(guestToken, clientIp);

      const sessionId = `guest-${crypto.randomBytes(6).toString('hex')}`;
      const initial = createInitialSession(sessionId, validation.question);
      guestStore.upsertGuestSession(guestToken, initial);

      runAutonomousResearch({
        sessionId,
        persistSession: (next) => {
          guestStore.upsertGuestSession(guestToken, next);
        },
        question: validation.question,
        settings: effectiveSettings,
        config,
        store,
      }).catch(() => {
        // Errors are captured inside the guest session record by runAutonomousResearch
      });

      res.status(202).json({
        sessionId,
        session: initial,
      });
    } catch (err) {
      handleRouteError(res, err, 'Unable to start guest research.');
    }
  });

  app.get('/api/guest/research/:id', (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const session = resolveOwnedGuestSession(req, res, req.params.id);
    if (!session) return;
    res.json({ session });
  });

  app.get('/api/guest/research/:id/stream', (req: Request, res: Response) => {
    const session = resolveOwnedGuestSession(req, res, req.params.id);
    if (!session) return;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: unknown) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    sendEvent(session);
    if (TERMINAL_STAGES.has(session.stage)) {
      res.end();
      return;
    }

    const heartbeat = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 15000);

    const unsubscribe = guestStore.subscribe(session.id, (updated) => {
      sendEvent(updated);
      if (TERMINAL_STAGES.has(updated.stage)) {
        clearInterval(heartbeat);
        unsubscribe();
        res.end();
      }
    });

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  app.post('/api/guest/research/:id/cancel', (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const guestToken = getGuestTokenFromReq(req);
    const session = resolveOwnedGuestSession(req, res, req.params.id);
    if (!session) return;

    const cancelled = store.cancelSession(session.id);
    if (!cancelled && !TERMINAL_STAGES.has(session.stage)) {
      guestStore.upsertGuestSession(guestToken, {
        ...session,
        stage: 'cancelled',
        statusMessage: 'Research run cancelled by visitor. Partial findings were preserved.',
      });
    }
    const updated = guestStore.getOwnedGuestSession(guestToken, session.id) || session;
    res.json({ cancelled: true, session: updated });
  });

  app.post('/api/guest/research/:id/retry', async (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const clientIp = req.ip || 'local';
    const guestToken = getGuestTokenFromReq(req);
    const prev = resolveOwnedGuestSession(req, res, req.params.id);
    if (!prev) return;

    if (guestStore.countGuestActiveSessions(guestToken) >= config.maxConcurrentResearchPerGuest) {
      res.status(429).json({
        error: 'A guest research run is already in progress.',
        code: 'CONCURRENT_LIMIT_REACHED',
      });
      return;
    }

    if (guestStore.countGuestDailyUsage(guestToken, clientIp) >= config.maxDailyResearchPerGuest) {
      res.status(429).json({
        error: 'Guest research allowance reached. Sign in to continue with a personal account.',
        code: 'GUEST_QUOTA_REACHED',
      });
      return;
    }

    if (store.countGlobalRecentUsageEvents('research_start', ONE_DAY_MS) >= config.maxGlobalDailyResearch) {
      res.status(429).json({
        error: 'Platform daily research capacity reached. Please try again later.',
        code: 'GLOBAL_QUOTA_REACHED',
      });
      return;
    }

    if (!isGeminiConfigured(config)) {
      res.status(400).json({
        error: 'GEMINI_API_KEY is not configured on the server.',
        code: 'MISSING_API_KEY',
      });
      return;
    }

    store.recordGlobalUsageEvent('research_start');
    guestStore.recordGuestUsage(guestToken, clientIp);

    const newSessionId = `guest-${crypto.randomBytes(6).toString('hex')}`;
    const initial = createInitialSession(newSessionId, prev.question);
    guestStore.upsertGuestSession(guestToken, initial);

    runAutonomousResearch({
      sessionId: newSessionId,
      persistSession: (next) => {
        guestStore.upsertGuestSession(guestToken, next);
      },
      question: prev.question,
      settings: createDefaultUserSettings('Guest Researcher'),
      config,
      store,
    }).catch(() => {});

    res.status(202).json({
      sessionId: newSessionId,
      session: initial,
    });
  });

  app.get('/api/guest/research/:id/export', (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const session = resolveOwnedGuestSession(req, res, req.params.id);
    if (!session) return;

    const format = String(req.query.format || 'markdown').toLowerCase();
    const safeId = session.id.replace(/[^a-zA-Z0-9_-]/g, '');

    if (format === 'bibtex') {
      const bibtex = generateBibtexBundle(session.papers);
      res.setHeader('Content-Type', 'application/x-bibtex; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="aletheia-${safeId}.bib"`);
      res.send(bibtex);
      return;
    }

    const citationStyle =
      req.query.citationStyle === 'apa' || req.query.citationStyle === 'ieee'
        ? req.query.citationStyle
        : 'bibtex';
    const markdown = generateMarkdownReport(session, citationStyle);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="aletheia-${safeId}.md"`);
    res.send(markdown);
  });

  app.post('/api/guest/hypotheses/generate', async (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const clientIp = req.ip || 'local';
    const guestToken = getGuestTokenFromReq(req);
    if (!checkRateLimit(`guest-hyp:${clientIp}`, 10, 10 * 60 * 1000)) {
      res.status(429).json({
        error: 'Guest hypothesis rate limit reached. Please wait a moment or sign in.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    const { sessionId, gap, gapTitle, gapDescription } = req.body ?? {};
    const guestSession = resolveOwnedGuestSession(req, res, String(sessionId || ''));
    if (!guestSession) return;

    try {
      const targetGap: ResearchGap | null =
        (gap as ResearchGap | undefined) ||
        guestSession.gaps.find((g) => g.title === gapTitle) ||
        (gapTitle
          ? {
              id: 'gap-ctx',
              category: 'Research Frontier',
              title: String(gapTitle),
              description: String(gapDescription || ''),
              whyItMatters: '',
              existingApproaches: '',
              missingEvidence: String(gapDescription || ''),
              potentialDirection: '',
              evidenceStrength: 'Moderate',
              supportingPaperIds: guestSession.papers.slice(0, 2).map((p) => p.id),
              supportingLabel: '',
              assessmentLimitations: '',
            }
          : null);

      const hypothesis = await generateTargetedHypothesis({
        question: guestSession.question,
        papers: guestSession.papers,
        gap: targetGap,
        existingHypothesesCount: guestSession.hypotheses.length,
        researchDepth: 'standard',
        config,
      });

      guestStore.upsertGuestSession(guestToken, {
        ...guestSession,
        hypotheses: [hypothesis, ...guestSession.hypotheses],
      });

      res.json({ hypothesis });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  });

  // Server-validated promotion of a temporary guest session into an authenticated user's Supabase account
  // Zero Gemini calls, zero regeneration, duplicate-import safe, strict guest-cookie ownership check
  app.post(
    '/api/guest/research/:id/claim',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const userId = req.authUser!.id;
      const client = req.supabaseClient!;
      const guestToken = getGuestTokenFromReq(req);
      const guestSessionId = req.params.id;

      const guestSession = guestStore.getOwnedGuestSession(guestToken, guestSessionId);
      if (!guestSession) {
        res.status(404).json({
          error: 'Guest research session not found, expired, or not owned by this browser session.',
          code: 'GUEST_SESSION_NOT_FOUND',
        });
        return;
      }

      try {
        const existingClaimId = guestStore.getClaimedSessionIdForUser(
          guestToken,
          guestSessionId,
          userId,
        );
        if (existingClaimId) {
          const alreadySaved = await store.getUserSession(client, userId, existingClaimId);
          if (alreadySaved) {
            res.json({
              sessionId: alreadySaved.id,
              session: alreadySaved,
              alreadyClaimed: true,
            });
            return;
          }
        }

        const promotedId = `res-${crypto.randomBytes(5).toString('hex')}`;
        const promotedSession: ResearchSession = {
          ...guestSession,
          id: promotedId,
          isDemo: false,
        };

        await store.upsertSession(client, userId, promotedSession);
        guestStore.markClaimedByUser(guestToken, guestSessionId, userId, promotedId);

        res.status(201).json({
          sessionId: promotedId,
          session: promotedSession,
          alreadyClaimed: false,
        });
      } catch (err) {
        handleRouteError(res, err, 'Unable to save guest research to your account.');
      }
    },
  );

  // Return JSON 404 for unknown API endpoints
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
  });

  return { app, config, store, guestStore, authService };
}

async function startServer() {
  const { app, config } = createApiApp();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(`Aletheia server running at http://0.0.0.0:${config.port}`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  startServer();
}
