import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import { createApiApp } from '../server.ts';
import { isGeminiConfigured, isSupabaseConfigured, loadConfig } from '../server/config.ts';
import { createSupabaseUserClient } from '../server/supabaseClient.ts';
import { DEMO_SESSION } from '../src/data/seedResearch.ts';
import { startSupabaseTestFixture } from './supabaseFixture.ts';

class CookieJarFetch {
  private readonly baseUrl: string;
  private cookies = new Map<string, string>();

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  getCookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  getCookie(name: string): string | undefined {
    return this.cookies.get(name);
  }

  async request(
    urlPath: string,
    init: RequestInit = {},
  ): Promise<{
    status: number;
    headers: Headers;
    setCookies: string[];
    bodyText: string;
    json: <T>() => T;
  }> {
    const headers = new Headers(init.headers);
    const cookieStr = this.getCookieHeader();
    if (cookieStr) {
      headers.set('Cookie', cookieStr);
    }
    const res = await fetch(`${this.baseUrl}${urlPath}`, {
      ...init,
      headers,
    });

    const setCookies =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : res.headers.get('set-cookie')
          ? [res.headers.get('set-cookie')!]
          : [];

    for (const sc of setCookies) {
      const pair = sc.split(';')[0];
      const eqIdx = pair.indexOf('=');
      if (eqIdx > 0) {
        const name = pair.slice(0, eqIdx).trim();
        const val = pair.slice(eqIdx + 1).trim();
        if (!val || /Max-Age=0/i.test(sc)) {
          this.cookies.delete(name);
        } else {
          this.cookies.set(name, val);
        }
      }
    }

    const bodyText = await res.text();
    return {
      status: res.status,
      headers: res.headers,
      setCookies,
      bodyText,
      json: <T>() => JSON.parse(bodyText) as T,
    };
  }
}

async function startEphemeralServer(
  overrides: Partial<ReturnType<typeof loadConfig>> = {},
) {
  const cfg = {
    ...loadConfig(),
    geminiApiKey: '', // Keep empty in auth/isolation tests so zero Gemini credits are touched
    ...overrides,
  };
  const ctx = createApiApp(cfg);
  const server = http.createServer(ctx.app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    cfg,
    ctx,
    baseUrl,
    close: async () => {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      ctx.store.close();
    },
  };
}

// 1x1 valid PNG bytes
const VALID_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('Aletheia Supabase Auth, RLS Cloud Persistence & Security Suite (Local Test Fixture)', () => {
  it('enforces GEMINI_API_KEY and SUPABASE config boundaries strictly without legacy SESSION_SECRET or ALETHEIA_DATA_DIR', () => {
    const prevKey = process.env.GEMINI_API_KEY;
    const prevModel = process.env.GEMINI_MODEL;
    const prevSbUrl = process.env.SUPABASE_URL;
    const prevSbKey = process.env.SUPABASE_PUBLISHABLE_KEY;
    const prevPubSbUrl = process.env.PUBLIC_SUPABASE_URL;
    const prevPubSbKey = process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    try {
      delete process.env.GEMINI_API_KEY;
      process.env.GEMINI_MODEL = 'AIzaSyFakeKeyPlacedInWrongVar123456';
      process.env.SUPABASE_URL = '';
      process.env.SUPABASE_PUBLISHABLE_KEY = '';
      process.env.PUBLIC_SUPABASE_URL = '';
      process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY = '';

      const cfg = loadConfig();
      assert.equal(isGeminiConfigured(cfg), false);
      assert.equal(cfg.geminiApiKey, '');
      assert.equal(cfg.geminiModel, 'gemini-4-hydrogen');
      assert.equal(isSupabaseConfigured(cfg), false);
      assert.equal('sessionSecret' in cfg, false);
      assert.equal('dataDir' in cfg, false);

      // Verify PUBLIC_SUPABASE_* aliases also resolve cleanly
      process.env.PUBLIC_SUPABASE_URL = 'https://example-project.supabase.co';
      process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test_key_123456';
      const aliasCfg = loadConfig();
      assert.equal(isSupabaseConfigured(aliasCfg), true);
      assert.equal(aliasCfg.supabaseUrl, 'https://example-project.supabase.co');
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
      else delete process.env.GEMINI_API_KEY;
      if (prevModel !== undefined) process.env.GEMINI_MODEL = prevModel;
      else delete process.env.GEMINI_MODEL;
      if (prevSbUrl !== undefined) process.env.SUPABASE_URL = prevSbUrl;
      else delete process.env.SUPABASE_URL;
      if (prevSbKey !== undefined) process.env.SUPABASE_PUBLISHABLE_KEY = prevSbKey;
      else delete process.env.SUPABASE_PUBLISHABLE_KEY;
      if (prevPubSbUrl !== undefined) process.env.PUBLIC_SUPABASE_URL = prevPubSbUrl;
      else delete process.env.PUBLIC_SUPABASE_URL;
      if (prevPubSbKey !== undefined) process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY = prevPubSbKey;
      else delete process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    }
  });

  it('reports SUPABASE_NOT_CONFIGURED cleanly when Supabase env vars are absent', async () => {
    const srv = await startEphemeralServer({
      supabaseUrl: '',
      supabasePublishableKey: '',
    });
    try {
      const anon = new CookieJarFetch(srv.baseUrl);
      const health = await anon.request('/api/health');
      assert.equal(health.status, 200);
      assert.equal(health.json<{ supabaseConfigured: boolean }>().supabaseConfigured, false);

      const me = await anon.request('/api/auth/me');
      assert.equal(me.status, 503);
      assert.equal(me.json<{ code: string }>().code, 'SUPABASE_NOT_CONFIGURED');
    } finally {
      await srv.close();
    }
  });

  it('rejects unauthenticated requests across all private endpoints', async () => {
    const fixture = await startSupabaseTestFixture();
    const srv = await startEphemeralServer({
      supabaseUrl: fixture.url,
      supabasePublishableKey: fixture.publishableKey,
    });
    try {
      const anon = new CookieJarFetch(srv.baseUrl);
      const health = await anon.request('/api/health');
      assert.equal(health.status, 200);
      assert.equal(health.json<{ supabaseConfigured: boolean }>().supabaseConfigured, true);

      const protectedGets = [
        '/api/auth/me',
        '/api/readiness',
        '/api/sessions',
        '/api/library',
        '/api/settings',
        '/api/profile',
        '/api/profile/avatar',
        '/api/gemini/smoke',
        '/api/research/nonexistent',
        '/api/research/nonexistent/status',
        '/api/research/nonexistent/stream',
        '/api/research/nonexistent/export',
      ];

      for (const route of protectedGets) {
        const res = await anon.request(route);
        assert.equal(res.status, 401, `Expected 401 on GET ${route}, got ${res.status}`);
      }

      const startRes = await anon.request('/api/research/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'What limits AGI generalization?' }),
      });
      assert.equal(startRes.status, 401);

      const libPost = await anon.request('/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'x', kind: 'paper', title: 'Test' }),
      });
      assert.equal(libPost.status, 401);
    } finally {
      await srv.close();
      await fixture.close();
    }
  });

  it('verifies Supabase registration, login, RLS multi-user isolation, Storage avatars, password reset, logout, and persistence across server restarts', async () => {
    const fixture = await startSupabaseTestFixture();
    const srv1 = await startEphemeralServer({
      supabaseUrl: fixture.url,
      supabasePublishableKey: fixture.publishableKey,
    });

    try {
      const clientA = new CookieJarFetch(srv1.baseUrl);
      const clientB = new CookieJarFetch(srv1.baseUrl);

      // 1. Validation checks on registration
      const badEmail = await clientA.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Alice Researcher',
          email: 'not-an-email',
          password: 'Password1!',
          confirmPassword: 'Password1!',
        }),
      });
      assert.equal(badEmail.status, 400);

      const weakPass = await clientA.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Alice Researcher',
          email: 'alice@example.edu',
          password: 'short',
          confirmPassword: 'short',
        }),
      });
      assert.equal(weakPass.status, 400);

      const mismatchPass = await clientA.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Alice Researcher',
          email: 'alice@example.edu',
          password: 'Password123!',
          confirmPassword: 'Password456!',
        }),
      });
      assert.equal(mismatchPass.status, 400);

      // 2. Register Account A (Remember Me = true -> Max-Age set)
      const regA = await clientA.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Alice Researcher',
          email: 'Alice@Example.edu',
          password: 'Password123!',
          confirmPassword: 'Password123!',
          rememberMe: true,
        }),
      });
      assert.equal(regA.status, 201);
      const userA = regA.json<{ authenticated: boolean; user: { id: string; displayName: string; email: string } }>().user;
      assert.equal(userA.displayName, 'Alice Researcher');
      assert.ok(clientA.getCookie('aletheia_sb_access'));
      assert.ok(regA.setCookies.some((c) => c.includes('Max-Age=')));

      // Duplicate email rejected
      const dupReg = await clientB.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Duplicate Alice',
          email: 'alice@example.edu',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        }),
      });
      assert.equal(dupReg.status, 409);

      // Verify readiness reports Supabase cloud persistence
      const readyA = await clientA.request('/api/readiness');
      assert.equal(readyA.status, 200);
      assert.equal(readyA.json<{ ready: boolean; persistence: { provider: string } }>().ready, true);
      assert.equal(readyA.json<{ persistence: { provider: string } }>().persistence.provider, 'supabase-cloud');

      // 3. Persist Account A full research session (normalized tables), library item, collection, preferences, and Storage avatar
      const accessTokenA = decodeURIComponent(clientA.getCookie('aletheia_sb_access')!);
      const sbClientA = createSupabaseUserClient(srv1.cfg, accessTokenA);
      await srv1.ctx.store.upsertSession(sbClientA, userA.id, {
        ...DEMO_SESSION,
        id: 'res-alice-only',
        isDemo: false,
        question: 'Alice Private AGI Inquiry',
      });

      // Verify owner-verified report export works for Account A
      const exportA = await clientA.request('/api/research/res-alice-only/export?format=markdown');
      assert.equal(exportA.status, 200);
      assert.ok(exportA.bodyText.includes('AGI: Current Progress'));

      const libSaveA = await clientA.request('/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'lib-alice-1',
          kind: 'paper',
          title: 'Alice Saved Study',
          subtitle: 'Alice (2026)',
          meta: 'arXiv:2601.00001',
          collectionId: 'col-world-models',
          sessionId: 'res-alice-only',
          paper: DEMO_SESSION.papers[0],
        }),
      });
      assert.equal(libSaveA.status, 201);

      const colA = await clientA.request('/api/library/collections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Alice Private Cluster' }),
      });
      assert.equal(colA.status, 201);

      const settingsA = await clientA.request('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maxPapers: 11, researchDepth: 'deep', citationFormat: 'apa' }),
      });
      assert.equal(settingsA.status, 200);

      // Reject bogus non-image avatar
      const badAvatar = await clientA.request('/api/profile/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataUrl: 'data:image/svg+xml;base64,' + Buffer.from('<svg></svg>').toString('base64'),
        }),
      });
      assert.equal(badAvatar.status, 400);

      // Upload valid PNG avatar to Supabase Storage
      const goodAvatar = await clientA.request('/api/profile/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl: `data:image/png;base64,${VALID_PNG_BASE64}` }),
      });
      assert.equal(goodAvatar.status, 200);
      assert.equal(goodAvatar.json<{ user: { hasCustomAvatar: boolean } }>().user.hasCustomAvatar, true);

      const avatarBytes = await clientA.request('/api/profile/avatar');
      assert.equal(avatarBytes.status, 200);
      assert.equal(avatarBytes.headers.get('content-type'), 'image/png');

      // 4. Register Account B (Remember Me = false -> session cookie without Max-Age) & verify strict RLS isolation
      const regB = await clientB.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Harshitha B',
          email: 'harshitha@example.edu',
          password: 'SecretPass2026!',
          confirmPassword: 'SecretPass2026!',
          rememberMe: false,
        }),
      });
      assert.equal(regB.status, 201);
      assert.ok(!regB.setCookies.some((c) => c.includes('Max-Age=')));

      const sessionsB = await clientB.request('/api/sessions');
      assert.equal(sessionsB.json<{ sessions: unknown[] }>().sessions.length, 0);

      const libraryB = await clientB.request('/api/library');
      assert.equal(libraryB.json<{ items: unknown[] }>().items.length, 0);
      assert.ok(
        !libraryB
          .json<{ collections: Array<{ name: string }> }>()
          .collections.some((c) => c.name === 'Alice Private Cluster'),
      );

      // Account B cannot see or access any of Account A's sessions, streams, or exports
      const crossPaths = [
        '/api/research/res-alice-only',
        '/api/research/res-alice-only/status',
        '/api/research/res-alice-only/stream',
        '/api/research/res-alice-only/papers',
        '/api/research/res-alice-only/graph',
        '/api/research/res-alice-only/gaps',
        '/api/research/res-alice-only/hypotheses',
        '/api/research/res-alice-only/report',
        '/api/research/res-alice-only/export',
      ];
      for (const p of crossPaths) {
        const res = await clientB.request(p);
        assert.ok(res.status === 403 || res.status === 404, `Expected 403/404 cross-user on ${p}, got ${res.status}`);
      }

      const crossDelete = await clientB.request('/api/research/res-alice-only', { method: 'DELETE' });
      assert.ok(crossDelete.status === 403 || crossDelete.status === 404);

      const crossCompare = await clientB.request('/api/papers/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: 'res-alice-only', paperIds: ['demo-arc-agi-2'] }),
      });
      assert.ok(crossCompare.status === 403 || crossCompare.status === 404);

      // 5. Forgot password + Recovery code password reset via Supabase Auth
      const forgotRes = await clientB.request('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'harshitha@example.edu' }),
      });
      assert.equal(forgotRes.status, 200);

      const otpCode = fixture.issueRecoveryCode('harshitha@example.edu');
      assert.ok(otpCode);

      const resetApply = await clientB.request('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'harshitha@example.edu',
          otpCode,
          newPassword: 'ResetPassword99!',
          confirmNewPassword: 'ResetPassword99!',
        }),
      });
      assert.equal(resetApply.status, 200);

      // Old password rejected, new password accepted
      const badLogin = await clientB.request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'harshitha@example.edu', password: 'SecretPass2026!' }),
      });
      assert.equal(badLogin.status, 401);

      const goodLogin = await clientB.request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'harshitha@example.edu', password: 'ResetPassword99!' }),
      });
      assert.equal(goodLogin.status, 200);

      // 6. Avatar removal + Logout revokes Account A token cleanly
      const delAvatar = await clientA.request('/api/profile/avatar', { method: 'DELETE' });
      assert.equal(delAvatar.status, 200);
      assert.equal(delAvatar.json<{ user: { hasCustomAvatar: boolean } }>().user.hasCustomAvatar, false);

      const savedCookieHeaderA = clientA.getCookieHeader();
      const logoutA = await clientA.request('/api/auth/logout', { method: 'POST' });
      assert.equal(logoutA.status, 200);

      // Replaying revoked access cookie must return 401
      const replayRes = await fetch(`${srv1.baseUrl}/api/auth/me`, {
        headers: { Cookie: savedCookieHeaderA.split(';')[0] },
      });
      assert.equal(replayRes.status, 401);
    } finally {
      await srv1.close();
    }

    // 7. Start a brand-new stateless Express server instance against the same Supabase fixture & verify full persistence
    const srv2 = await startEphemeralServer({
      supabaseUrl: fixture.url,
      supabasePublishableKey: fixture.publishableKey,
    });
    try {
      const clientARestart = new CookieJarFetch(srv2.baseUrl);
      const reloginA = await clientARestart.request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'alice@example.edu',
          password: 'Password123!',
          rememberMe: true,
        }),
      });
      assert.equal(reloginA.status, 200);
      assert.ok(reloginA.setCookies.some((c) => c.includes('Max-Age=')));

      const sessionsAfterRestart = await clientARestart.request('/api/sessions');
      const summaries = sessionsAfterRestart.json<{
        sessions: Array<{ id: string; papersCount: number; gapsCount: number; hypothesesCount: number; hasReport: boolean }>;
      }>().sessions;
      assert.equal(summaries[0].id, 'res-alice-only');
      assert.equal(summaries[0].papersCount, DEMO_SESSION.papers.length);
      assert.equal(summaries[0].gapsCount, DEMO_SESSION.gaps.length);
      assert.equal(summaries[0].hypothesesCount, DEMO_SESSION.hypotheses.length);
      assert.equal(summaries[0].hasReport, true);

      const fullSession = await clientARestart.request('/api/research/res-alice-only');
      const loaded = fullSession.json<{ session: typeof DEMO_SESSION }>().session;
      assert.equal(loaded.papers.length, DEMO_SESSION.papers.length);
      assert.equal(loaded.graphNodes.length, DEMO_SESSION.graphNodes.length);
      assert.equal(loaded.report?.title, DEMO_SESSION.report?.title);

      const libraryAfterRestart = await clientARestart.request('/api/library');
      assert.equal(libraryAfterRestart.json<{ items: Array<{ id: string }> }>().items.length, 1);

      const settingsAfterRestart = await clientARestart.request('/api/settings');
      assert.equal(
        settingsAfterRestart.json<{ settings: { maxPapers: number; citationFormat: string } }>().settings.maxPapers,
        11,
      );
      assert.equal(
        settingsAfterRestart.json<{ settings: { citationFormat: string } }>().settings.citationFormat,
        'apa',
      );
    } finally {
      await srv2.close();
      await fixture.close();
    }
  });

  it('handles Supabase email confirmation mode and missing SQL migration errors gracefully', async () => {
    const fixture = await startSupabaseTestFixture();
    fixture.setRequireEmailConfirm(true);
    const srv = await startEphemeralServer({
      supabaseUrl: fixture.url,
      supabasePublishableKey: fixture.publishableKey,
    });
    try {
      const client = new CookieJarFetch(srv.baseUrl);
      const reg = await client.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Pending Confirm User',
          email: 'confirm@example.edu',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        }),
      });
      assert.equal(reg.status, 201);
      assert.equal(reg.json<{ emailConfirmationRequired: boolean }>().emailConfirmationRequired, true);

      // Simulate missing SQL migration tables
      fixture.setSchemaReady(false);
      const loginNoSchema = await client.request('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'confirm@example.edu',
          password: 'Password123!',
        }),
      });
      assert.equal(loginNoSchema.status, 503);
      assert.equal(loginNoSchema.json<{ code: string }>().code, 'DATABASE_SCHEMA_NOT_INITIALIZED');
    } finally {
      await srv.close();
      await fixture.close();
    }
  });

  it('verifies collection deletion preserves saved papers, enforces cross-user isolation, supports BibTeX/Markdown exports, and retrieves completed/cancelled sessions without Gemini calls', async () => {
    const fixture = await startSupabaseTestFixture();
    const srv = await startEphemeralServer({
      supabaseUrl: fixture.url,
      supabasePublishableKey: fixture.publishableKey,
      geminiApiKey: '', // Guarantees zero Gemini calls on open/refresh/export
    });

    try {
      const alice = new CookieJarFetch(srv.baseUrl);
      const bob = new CookieJarFetch(srv.baseUrl);

      // Register Alice and Bob
      const regAlice = await alice.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Alice Researcher',
          email: 'alice.collections@example.edu',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        }),
      });
      assert.equal(regAlice.status, 201);
      const aliceId = regAlice.json<{ user: { id: string } }>().user.id;

      const regBob = await bob.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Bob Researcher',
          email: 'bob.collections@example.edu',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        }),
      });
      assert.equal(regBob.status, 201);

      // Persist a completed session and a cancelled partial session for Alice
      const accessTokenAlice = decodeURIComponent(alice.getCookie('aletheia_sb_access')!);
      const sbAlice = createSupabaseUserClient(srv.cfg, accessTokenAlice);

      await srv.ctx.store.upsertSession(sbAlice, aliceId, {
        ...DEMO_SESSION,
        id: 'res-alice-completed',
        isDemo: false,
        stage: 'completed',
        question: 'World models vs autoregressive reasoning',
      });

      await srv.ctx.store.upsertSession(sbAlice, aliceId, {
        ...DEMO_SESSION,
        id: 'res-alice-cancelled',
        isDemo: false,
        stage: 'cancelled',
        completedStages: ['planning', 'searching'],
        question: 'Partial cancelled AGI survey',
        papers: DEMO_SESSION.papers.slice(0, 2),
        papersRetrievedCount: 2,
        gaps: [],
        hypotheses: [],
        report: null,
        error: {
          message: 'Research cancelled by user. Partial findings were preserved.',
          code: 'CANCELLED',
          stage: 'analyzing_evidence',
        },
      });

      // Opening and refreshing both sessions works with empty geminiApiKey (zero regeneration)
      const openCompleted = await alice.request('/api/research/res-alice-completed');
      assert.equal(openCompleted.status, 200);
      assert.equal(
        openCompleted.json<{ session: { stage: string; papers: unknown[] } }>().session.stage,
        'completed',
      );

      const openCancelled = await alice.request('/api/research/res-alice-cancelled');
      assert.equal(openCancelled.status, 200);
      const cancelledData = openCancelled.json<{
        session: { stage: string; papers: unknown[]; gaps: unknown[]; report: unknown };
      }>().session;
      assert.equal(cancelledData.stage, 'cancelled');
      assert.equal(cancelledData.papers.length, 2);
      assert.equal(cancelledData.gaps.length, 0);
      assert.equal(cancelledData.report, null);

      // Export Markdown and BibTeX (owner succeeds, Bob denied, anon denied)
      const mdExport = await alice.request('/api/research/res-alice-completed/export?format=markdown');
      assert.equal(mdExport.status, 200);
      assert.ok(mdExport.headers.get('content-disposition')?.includes('.md'));
      assert.ok(mdExport.bodyText.includes('## 1. Executive Summary'));
      assert.ok(mdExport.bodyText.includes('## 8. Verified References'));

      const bibExport = await alice.request('/api/research/res-alice-completed/export?format=bibtex');
      assert.equal(bibExport.status, 200);
      assert.ok(bibExport.headers.get('content-disposition')?.includes('.bib'));
      assert.ok(bibExport.bodyText.includes('@article{'));

      const bobBibExport = await bob.request('/api/research/res-alice-completed/export?format=bibtex');
      assert.equal(bobBibExport.status, 404);

      // Create collection, add saved paper, verify Bob cannot delete Alice's collection
      const createdCol = await alice.request('/api/library/collections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Temporary Reading Cluster' }),
      });
      assert.equal(createdCol.status, 201);
      const colId = createdCol.json<{ collection: { id: string } }>().collection.id;

      const savedPaper = await alice.request('/api/library', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: 'lib-paper-keep-me',
          kind: 'paper',
          title: DEMO_SESSION.papers[0].title,
          subtitle: DEMO_SESSION.papers[0].authorsDisplay,
          meta: '2025',
          collectionId: colId,
          sessionId: 'res-alice-completed',
          paper: DEMO_SESSION.papers[0],
        }),
      });
      assert.equal(savedPaper.status, 201);

      // Unauthenticated collection delete rejected
      const anonColDel = await new CookieJarFetch(srv.baseUrl).request(
        `/api/library/collections/${encodeURIComponent(colId)}`,
        { method: 'DELETE' },
      );
      assert.equal(anonColDel.status, 401);

      // Cross-user collection delete rejected
      const bobColDel = await bob.request(`/api/library/collections/${encodeURIComponent(colId)}`, {
        method: 'DELETE',
      });
      assert.equal(bobColDel.status, 404);

      // Owner deletes collection -> collection removed, saved paper preserved with empty collectionId
      const aliceColDel = await alice.request(`/api/library/collections/${encodeURIComponent(colId)}`, {
        method: 'DELETE',
      });
      assert.equal(aliceColDel.status, 200);

      const libAfterDelete = await alice.request('/api/library');
      assert.equal(libAfterDelete.status, 200);
      const libPayload = libAfterDelete.json<{
        collections: Array<{ id: string }>;
        items: Array<{ id: string; collectionId: string; paper?: { title: string } }>;
      }>();
      assert.ok(!libPayload.collections.some((c) => c.id === colId));
      const keptPaper = libPayload.items.find((i) => i.id === 'lib-paper-keep-me');
      assert.ok(keptPaper, 'Saved paper must survive collection deletion');
      assert.equal(keptPaper.collectionId, '');
      assert.equal(keptPaper.paper?.title, DEMO_SESSION.papers[0].title);
    } finally {
      await srv.close();
      await fixture.close();
    }
  });

  it('never hardcodes localhost in production password reset redirects and prefers APP_URL or forwarded proxy host', async () => {
    const fixture = await startSupabaseTestFixture();

    try {
      // Case 1: Production with no APP_URL and local Host header -> must NOT send localhost redirect_to
      const srvNoUrl = await startEphemeralServer({
        supabaseUrl: fixture.url,
        supabasePublishableKey: fixture.publishableKey,
        isProduction: true,
        appUrl: '',
      });
      try {
        const client = new CookieJarFetch(srvNoUrl.baseUrl);
        const res = await client.request('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'nobody@example.edu' }),
        });
        assert.equal(res.status, 200);
        assert.equal(fixture.getLastRecoverRedirectTo(), null);

        // Cross-origin forged Origin header is rejected by CSRF protection
        const forged = await client.request('/api/auth/forgot-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://evil-attacker.example.com',
          },
          body: JSON.stringify({ email: 'nobody@example.edu' }),
        });
        assert.equal(forged.status, 403);

        // Matching reverse-proxy headers + Origin resolve cleanly to deployed public origin
        const resWithProxy = await client.request('/api/auth/forgot-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-Proto': 'https',
            'X-Forwarded-Host': 'aletheia-research.example.com',
            Origin: 'https://aletheia-research.example.com',
          },
          body: JSON.stringify({ email: 'nobody@example.edu' }),
        });
        assert.equal(resWithProxy.status, 200);
        assert.equal(fixture.getLastRecoverRedirectTo(), 'https://aletheia-research.example.com');
      } finally {
        await srvNoUrl.close();
      }

      // Case 2: Production with explicit APP_URL -> always uses APP_URL
      const srvAppUrl = await startEphemeralServer({
        supabaseUrl: fixture.url,
        supabasePublishableKey: fixture.publishableKey,
        isProduction: true,
        appUrl: 'https://aletheia.example.org/',
      });
      try {
        const client = new CookieJarFetch(srvAppUrl.baseUrl);
        const res = await client.request('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'nobody@example.edu' }),
        });
        assert.equal(res.status, 200);
        assert.equal(fixture.getLastRecoverRedirectTo(), 'https://aletheia.example.org');
      } finally {
        await srvAppUrl.close();
      }
    } finally {
      await fixture.close();
    }
  });

  it('enforces guest research cookie ownership isolation, daily quota, export access, and server-validated post-auth claim with zero Gemini calls and duplicate prevention', async () => {
    const fixture = await startSupabaseTestFixture();
    const srv = await startEphemeralServer({
      supabaseUrl: fixture.url,
      supabasePublishableKey: fixture.publishableKey,
      geminiApiKey: '', // Zero Gemini quota touched
      maxDailyResearchPerGuest: 2,
    });

    try {
      const guestA = new CookieJarFetch(srv.baseUrl);
      const guestB = new CookieJarFetch(srv.baseUrl);

      // 1. Validation: short question rejected
      const badQ = await guestA.request('/api/guest/research/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'hi' }),
      });
      assert.equal(badQ.status, 400);

      // 2. Seed an ephemeral guest session owned by Guest A (deterministic, zero external calls)
      const guestAToken = 'guest_token_a_0123456789abcdef0123456789abcdef';
      const guestSessionId = 'guest-a1b2c3d4e5f6';
      srv.ctx.guestStore.upsertGuestSession(guestAToken, {
        ...DEMO_SESSION,
        id: guestSessionId,
        isDemo: false,
        stage: 'completed',
        question: 'How can AGI benefit healthcare?',
      });
      srv.ctx.guestStore.recordGuestUsage(guestAToken, '127.0.0.1');

      // Set Guest A cookie directly via Cookie header for owner requests
      const ownerHeaders = { Cookie: `aletheia_guest_id=${encodeURIComponent(guestAToken)}` };

      // Guest A can read and export their own guest session
      const readA = await fetch(`${srv.baseUrl}/api/guest/research/${guestSessionId}`, {
        headers: ownerHeaders,
      });
      assert.equal(readA.status, 200);
      const readABody = (await readA.json()) as { session: { id: string; papers: unknown[] } };
      assert.equal(readABody.session.id, guestSessionId);
      assert.equal(readABody.session.papers.length, DEMO_SESSION.papers.length);

      const exportMdA = await fetch(
        `${srv.baseUrl}/api/guest/research/${guestSessionId}/export?format=markdown`,
        { headers: ownerHeaders },
      );
      assert.equal(exportMdA.status, 200);
      assert.ok((await exportMdA.text()).includes('## 1. Executive Summary'));

      const exportBibA = await fetch(
        `${srv.baseUrl}/api/guest/research/${guestSessionId}/export?format=bibtex`,
        { headers: ownerHeaders },
      );
      assert.equal(exportBibA.status, 200);
      assert.ok((await exportBibA.text()).includes('@article{'));

      // Guest B (no cookie or different guest cookie) CANNOT read, cancel, or export Guest A's session
      const readB = await guestB.request(`/api/guest/research/${guestSessionId}`);
      assert.equal(readB.status, 404);

      const exportB = await guestB.request(
        `/api/guest/research/${guestSessionId}/export?format=markdown`,
      );
      assert.equal(exportB.status, 404);

      // Guest A STILL cannot access any authenticated private endpoints (all 401)
      const guestToPrivate = await fetch(`${srv.baseUrl}/api/sessions`, { headers: ownerHeaders });
      assert.equal(guestToPrivate.status, 401);

      // Unauthenticated claim MUST return 401
      const anonClaim = await fetch(`${srv.baseUrl}/api/guest/research/${guestSessionId}/claim`, {
        method: 'POST',
        headers: ownerHeaders,
      });
      assert.equal(anonClaim.status, 401);

      // 3. Register an authenticated user WITHOUT Guest A's cookie -> claim returns 404
      const otherUser = new CookieJarFetch(srv.baseUrl);
      const regOther = await otherUser.request('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: 'Other User',
          email: 'other.guest.test@example.edu',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        }),
      });
      assert.equal(regOther.status, 201);

      const wrongClaim = await otherUser.request(`/api/guest/research/${guestSessionId}/claim`, {
        method: 'POST',
      });
      assert.equal(wrongClaim.status, 404);

      // 4. Register Owner User WITH Guest A's cookie -> claim promotes session directly into Supabase with zero Gemini calls
      const ownerUser = new CookieJarFetch(srv.baseUrl);
      const regOwner = await ownerUser.request('/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `aletheia_guest_id=${encodeURIComponent(guestAToken)}`,
        },
        body: JSON.stringify({
          fullName: 'Guest Promoter',
          email: 'promoter@example.edu',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        }),
      });
      assert.equal(regOwner.status, 201);

      const claim1 = await fetch(`${srv.baseUrl}/api/guest/research/${guestSessionId}/claim`, {
        method: 'POST',
        headers: {
          Cookie: `${ownerUser.getCookieHeader()}; aletheia_guest_id=${encodeURIComponent(guestAToken)}`,
        },
      });
      assert.equal(claim1.status, 201);
      const claim1Data = (await claim1.json()) as {
        sessionId: string;
        alreadyClaimed: boolean;
        session: { id: string; question: string; papers: unknown[] };
      };
      assert.equal(claim1Data.alreadyClaimed, false);
      assert.ok(claim1Data.sessionId.startsWith('res-'));
      assert.equal(claim1Data.session.question, 'How can AGI benefit healthcare?');
      assert.equal(claim1Data.session.papers.length, DEMO_SESSION.papers.length);

      // Re-claiming the same guest session prevents duplicate imports
      const claim2 = await fetch(`${srv.baseUrl}/api/guest/research/${guestSessionId}/claim`, {
        method: 'POST',
        headers: {
          Cookie: `${ownerUser.getCookieHeader()}; aletheia_guest_id=${encodeURIComponent(guestAToken)}`,
        },
      });
      assert.equal(claim2.status, 200);
      const claim2Data = (await claim2.json()) as { sessionId: string; alreadyClaimed: boolean };
      assert.equal(claim2Data.alreadyClaimed, true);
      assert.equal(claim2Data.sessionId, claim1Data.sessionId);

      // Verify exactly 1 session persisted in Owner's Supabase history and 0 in Other User's history
      const ownerSessions = await ownerUser.request('/api/sessions');
      assert.equal(ownerSessions.status, 200);
      assert.equal(ownerSessions.json<{ sessions: unknown[] }>().sessions.length, 1);

      const otherSessions = await otherUser.request('/api/sessions');
      assert.equal(otherSessions.status, 200);
      assert.equal(otherSessions.json<{ sessions: unknown[] }>().sessions.length, 0);

      // 5. Verify daily guest quota enforcement (limit = 2; 1 already recorded above -> 1 more -> 3rd returns 429)
      srv.ctx.guestStore.upsertGuestSession(guestAToken, {
        ...DEMO_SESSION,
        id: 'guest-b2c3d4e5f601',
        isDemo: false,
        stage: 'completed',
        question: 'Second guest inquiry today',
      });
      srv.ctx.guestStore.recordGuestUsage(guestAToken, '127.0.0.1');
      const thirdStart = await fetch(`${srv.baseUrl}/api/guest/research/start`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...ownerHeaders,
        },
        body: JSON.stringify({ question: 'Third guest research question exceeding daily cap' }),
      });
      assert.equal(thirdStart.status, 429);
      const quotaErr = (await thirdStart.json()) as { code: string };
      assert.equal(quotaErr.code, 'GUEST_QUOTA_REACHED');
    } finally {
      await srv.close();
      await fixture.close();
    }
  });

  it('confirms obsolete Google OAuth endpoints have been completely removed', async () => {
    const fixture = await startSupabaseTestFixture();
    const srv = await startEphemeralServer({
      supabaseUrl: fixture.url,
      supabasePublishableKey: fixture.publishableKey,
    });

    try {
      const initRes = await fetch(`${srv.baseUrl}/api/auth/oauth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(initRes.status, 404);

      const cbRes = await fetch(`${srv.baseUrl}/api/auth/oauth/callback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'unused' }),
      });
      assert.equal(cbRes.status, 404);
    } finally {
      await srv.close();
      await fixture.close();
    }
  });
});


