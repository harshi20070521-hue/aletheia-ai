import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

interface StoredAuthUser {
  id: string;
  email: string;
  password: string;
  user_metadata: Record<string, unknown>;
  created_at: string;
}

interface StoredToken {
  accessToken: string;
  refreshToken: string;
  userId: string;
  revoked: boolean;
}

interface StoredObject {
  contentType: string;
  bytes: Buffer;
}

type Row = Record<string, unknown>;

const TABLES = [
  'profiles',
  'user_preferences',
  'research_sessions',
  'academic_papers',
  'research_reports',
  'knowledge_graphs',
  'study_comparisons',
  'research_gaps',
  'research_hypotheses',
  'library_collections',
  'library_items',
  'usage_events',
] as const;

export interface SupabaseTestFixture {
  url: string;
  publishableKey: string;
  setSchemaReady: (ready: boolean) => void;
  setRequireEmailConfirm: (requireConfirm: boolean) => void;
  issueRecoveryCode: (email: string) => string | null;
  getLastRecoverRedirectTo: () => string | null;
  close: () => Promise<void>;
}

/**
 * Local in-memory HTTP test fixture implementing Supabase Auth, PostgREST (with RLS),
 * and Supabase Storage (with folder-owner RLS) so the real @supabase/supabase-js SDK
 * and Express routes can be verified deterministically without live cloud credentials.
 */
export async function startSupabaseTestFixture(): Promise<SupabaseTestFixture> {
  const publishableKey = 'sb_publishable_local_test_fixture_key_0123456789';
  const usersById = new Map<string, StoredAuthUser>();
  const usersByEmail = new Map<string, StoredAuthUser>();
  const tokensByAccess = new Map<string, StoredToken>();
  const tokensByRefresh = new Map<string, StoredToken>();
  const recoveryCodes = new Map<string, { email: string; userId: string }>();
  const tables = new Map<string, Row[]>();
  const storageObjects = new Map<string, StoredObject>();

  for (const t of TABLES) {
    tables.set(t, []);
  }

  let schemaReady = true;
  let requireEmailConfirm = false;
  let lastRecoverRedirectTo: string | null = null;

  function makeSession(user: StoredAuthUser) {
    const accessToken = `sb_access_${crypto.randomBytes(16).toString('hex')}`;
    const refreshToken = `sb_refresh_${crypto.randomBytes(16).toString('hex')}`;
    const entry: StoredToken = { accessToken, refreshToken, userId: user.id, revoked: false };
    tokensByAccess.set(accessToken, entry);
    tokensByRefresh.set(refreshToken, entry);
    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: 'bearer',
      expires_in: 3600,
      user: publicUserPayload(user),
    };
  }

  function publicUserPayload(user: StoredAuthUser) {
    return {
      id: user.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: user.email,
      created_at: user.created_at,
      user_metadata: user.user_metadata,
      identities: [{ id: user.id, provider: 'email' }],
    };
  }

  function triggerNewUserDefaults(user: StoredAuthUser) {
    if (!schemaReady) return;
    const now = new Date().toISOString();
    const fullName = String(user.user_metadata.full_name || 'Researcher');
    tables.get('profiles')!.push({
      id: user.id,
      full_name: fullName,
      email: user.email,
      display_name: fullName,
      specialization: '',
      avatar_path: null,
      avatar_mime: null,
      avatar_updated_at: null,
      created_at: now,
      updated_at: now,
    });
    tables.get('user_preferences')!.push({
      user_id: user.id,
      sources: { arxiv: true, openalex: true, semanticScholar: true, crossref: true },
      max_papers: 8,
      research_depth: 'standard',
      citation_format: 'bibtex',
      require_contradiction_check: true,
      notify_new_citations: true,
      reduce_motion: false,
      high_legibility_serif: true,
      created_at: now,
      updated_at: now,
    });
    const cols = tables.get('library_collections')!;
    for (const [id, name] of [
      ['col-world-models', 'World Models & JEPA'],
      ['col-benchmarks', 'Reasoning Benchmarks'],
      ['col-oversight', 'Scalable Oversight'],
    ]) {
      cols.push({ id, user_id: user.id, name, created_at: now, updated_at: now });
    }
  }

  function getCallerUser(req: http.IncomingMessage): StoredAuthUser | null {
    const auth = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (!match) return null;
    const token = match[1].trim();
    const tok = tokensByAccess.get(token);
    if (!tok || tok.revoked) return null;
    return usersById.get(tok.userId) || null;
  }

  async function readBody(req: http.IncomingMessage): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }

  function sendJson(res: http.ServerResponse, status: number, body: unknown, extraHeaders: Record<string, string> = {}) {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      ...extraHeaders,
    });
    res.end(JSON.stringify(body));
  }

  function applyFilters(rows: Row[], params: URLSearchParams): Row[] {
    let out = [...rows];
    for (const [key, val] of params.entries()) {
      if (key === 'select' || key === 'order' || key === 'limit' || key === 'on_conflict') continue;
      if (val.startsWith('eq.')) {
        const expected = val.slice(3);
        out = out.filter((r) => String(r[key] ?? '') === expected);
      } else if (val.startsWith('gte.')) {
        const expected = val.slice(4);
        out = out.filter((r) => String(r[key] ?? '') >= expected);
      } else if (val.startsWith('in.(') && val.endsWith(')')) {
        const list = val
          .slice(4, -1)
          .split(',')
          .map((s) => s.replace(/^"|"$/g, ''));
        const set = new Set(list);
        out = out.filter((r) => set.has(String(r[key] ?? '')));
      } else if (val.startsWith('not.in.(') && val.endsWith(')')) {
        const list = val
          .slice(8, -1)
          .split(',')
          .map((s) => s.replace(/^"|"$/g, ''));
        const set = new Set(list);
        out = out.filter((r) => !set.has(String(r[key] ?? '')));
      }
    }

    const orderParam = params.get('order');
    if (orderParam) {
      const [col, dir] = orderParam.split('.');
      const desc = dir === 'desc';
      out.sort((a, b) => {
        const av = a[col];
        const bv = b[col];
        if (typeof av === 'number' && typeof bv === 'number') {
          return desc ? bv - av : av - bv;
        }
        return desc
          ? String(bv ?? '').localeCompare(String(av ?? ''))
          : String(av ?? '').localeCompare(String(bv ?? ''));
      });
    }

    const limitParam = params.get('limit');
    if (limitParam) {
      const lim = Number(limitParam);
      if (Number.isFinite(lim) && lim >= 0) {
        out = out.slice(0, lim);
      }
    }
    return out;
  }

  function ownerColumnForTable(table: string): string {
    return table === 'profiles' ? 'id' : 'user_id';
  }

  function conflictColsForTable(table: string, onConflictParam: string | null): string[] {
    if (onConflictParam) return onConflictParam.split(',').map((s) => s.trim());
    if (table === 'profiles' || table === 'research_sessions') return ['id'];
    if (table === 'user_preferences') return ['user_id'];
    if (table === 'research_reports' || table === 'knowledge_graphs' || table === 'study_comparisons') {
      return ['session_id'];
    }
    if (table === 'library_collections' || table === 'library_items') return ['user_id', 'id'];
    return ['id'];
  }

  const server = http.createServer(async (req, res) => {
    const parsed = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = parsed.pathname;
    const method = (req.method || 'GET').toUpperCase();

    // --- 1. Supabase Auth Routes ---
    if (pathname.startsWith('/auth/v1/')) {
      const rawBuf = await readBody(req);
      const body = rawBuf.length > 0 ? (JSON.parse(rawBuf.toString('utf8')) as Record<string, unknown>) : {};

      if (pathname === '/auth/v1/signup' && method === 'POST') {
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        const existing = usersByEmail.get(email);
        if (existing) {
          sendJson(res, 400, { msg: 'User already registered', error_code: 'user_already_exists' });
          return;
        }
        const user: StoredAuthUser = {
          id: crypto.randomUUID(),
          email,
          password,
          user_metadata: (body.data as Record<string, unknown>) || {},
          created_at: new Date().toISOString(),
        };
        usersById.set(user.id, user);
        usersByEmail.set(email, user);
        triggerNewUserDefaults(user);

        if (requireEmailConfirm) {
          sendJson(res, 200, { user: publicUserPayload(user), session: null });
          return;
        }
        sendJson(res, 200, makeSession(user));
        return;
      }

      if (pathname === '/auth/v1/token' && method === 'POST') {
        const grantType = parsed.searchParams.get('grant_type');
        if (grantType === 'password') {
          const email = String(body.email || '').trim().toLowerCase();
          const password = String(body.password || '');
          const user = usersByEmail.get(email);
          if (!user || user.password !== password) {
            sendJson(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
            return;
          }
          sendJson(res, 200, makeSession(user));
          return;
        }
        if (grantType === 'refresh_token') {
          const rt = String(body.refresh_token || '');
          const existing = tokensByRefresh.get(rt);
          if (!existing || existing.revoked) {
            sendJson(res, 400, { error: 'invalid_grant', error_description: 'Invalid Refresh Token' });
            return;
          }
          const user = usersById.get(existing.userId);
          if (!user) {
            sendJson(res, 400, { error: 'invalid_grant', error_description: 'User not found' });
            return;
          }
          existing.revoked = true;
          sendJson(res, 200, makeSession(user));
          return;
        }
      }

      if (pathname === '/auth/v1/user') {
        const caller = getCallerUser(req);
        if (!caller) {
          sendJson(res, 401, { msg: 'Invalid JWT', error: 'unauthorized' });
          return;
        }
        if (method === 'GET') {
          sendJson(res, 200, publicUserPayload(caller));
          return;
        }
        if (method === 'PUT') {
          if (typeof body.password === 'string' && body.password) {
            caller.password = body.password;
          }
          sendJson(res, 200, publicUserPayload(caller));
          return;
        }
      }

      if (pathname === '/auth/v1/logout' && method === 'POST') {
        const auth = req.headers.authorization || '';
        const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
        const tok = match ? tokensByAccess.get(match[1].trim()) : undefined;
        if (tok) {
          const scope = parsed.searchParams.get('scope');
          if (scope === 'global') {
            for (const entry of tokensByAccess.values()) {
              if (entry.userId === tok.userId) entry.revoked = true;
            }
          } else {
            tok.revoked = true;
          }
        }
        res.writeHead(204);
        res.end();
        return;
      }

      if (pathname === '/auth/v1/recover' && method === 'POST') {
        const email = String(body.email || '').trim().toLowerCase();
        lastRecoverRedirectTo =
          parsed.searchParams.get('redirect_to') ??
          (typeof body.redirect_to === 'string' ? body.redirect_to : null);
        const user = usersByEmail.get(email);
        if (user) {
          const code = '482910';
          recoveryCodes.set(code, { email, userId: user.id });
        }
        sendJson(res, 200, {});
        return;
      }

      if (pathname === '/auth/v1/verify' && method === 'POST') {
        const token = String(body.token || body.token_hash || '');
        const email = String(body.email || '').trim().toLowerCase();
        const found = recoveryCodes.get(token);
        if (!found || (email && found.email !== email)) {
          sendJson(res, 400, { msg: 'Token has expired or is invalid', error_code: 'otp_expired' });
          return;
        }
        recoveryCodes.delete(token);
        const user = usersById.get(found.userId)!;
        sendJson(res, 200, makeSession(user));
        return;
      }

      sendJson(res, 404, { msg: `Unhandled auth route ${method} ${pathname}` });
      return;
    }

    // --- 2. Supabase PostgREST Routes (strict RLS enforcement) ---
    if (pathname.startsWith('/rest/v1/')) {
      if (!schemaReady) {
        sendJson(res, 404, {
          code: 'PGRST205',
          message: "Could not find the table in the schema cache",
        });
        return;
      }

      const caller = getCallerUser(req);
      if (!caller) {
        sendJson(res, 401, { code: '42501', message: 'permission denied' });
        return;
      }

      const table = pathname.replace('/rest/v1/', '');
      const rows = tables.get(table);
      if (!rows) {
        sendJson(res, 404, { code: 'PGRST205', message: `Table ${table} does not exist` });
        return;
      }

      const ownerCol = ownerColumnForTable(table);
      const rawBuf = await readBody(req);
      const acceptHeader = String(req.headers.accept || '');
      const preferHeader = String(req.headers.prefer || '');
      const wantsSingleObject = acceptHeader.includes('application/vnd.pgrst.object+json');
      const wantsCount = preferHeader.includes('count=exact');

      // RLS visibility: caller ONLY sees their own rows
      const ownRows = rows.filter((r) => String(r[ownerCol]) === caller.id);

      if (method === 'GET' || method === 'HEAD') {
        const filtered = applyFilters(ownRows, parsed.searchParams);
        const headers: Record<string, string> = {};
        if (wantsCount) {
          headers['Content-Range'] = `0-${Math.max(0, filtered.length - 1)}/${filtered.length}`;
        }
        if (method === 'HEAD') {
          res.writeHead(200, headers);
          res.end();
          return;
        }
        if (wantsSingleObject) {
          if (filtered.length === 0) {
            sendJson(res, 406, { code: 'PGRST116', message: 'The result contains 0 rows' });
            return;
          }
          sendJson(res, 200, filtered[0], headers);
          return;
        }
        sendJson(res, 200, filtered, headers);
        return;
      }

      if (method === 'POST') {
        const parsedBody = rawBuf.length > 0 ? JSON.parse(rawBuf.toString('utf8')) : {};
        const incoming: Row[] = Array.isArray(parsedBody) ? parsedBody : [parsedBody];
        const isUpsert = preferHeader.includes('resolution=merge-duplicates') || preferHeader.includes('resolution=ignore-duplicates');
        const ignoreDups = preferHeader.includes('resolution=ignore-duplicates');
        const conflictCols = conflictColsForTable(table, parsed.searchParams.get('on_conflict'));
        const saved: Row[] = [];

        for (const item of incoming) {
          // RLS WITH CHECK enforcement
          if (String(item[ownerCol]) !== caller.id) {
            sendJson(res, 403, { code: '42501', message: 'new row violates row-level security policy' });
            return;
          }
          const matchIdx = rows.findIndex((existing) =>
            conflictCols.every((c) => String(existing[c] ?? '') === String(item[c] ?? '')),
          );
          if (matchIdx >= 0) {
            if (String(rows[matchIdx][ownerCol]) !== caller.id) {
              sendJson(res, 403, { code: '42501', message: 'new row violates row-level security policy' });
              return;
            }
            if (!isUpsert) {
              sendJson(res, 409, { code: '23505', message: 'duplicate key value violates unique constraint' });
              return;
            }
            if (!ignoreDups) {
              rows[matchIdx] = { ...rows[matchIdx], ...item };
            }
            saved.push(rows[matchIdx]);
          } else {
            const now = new Date().toISOString();
            const record: Row = { created_at: now, updated_at: now, ...item };
            rows.push(record);
            saved.push(record);
          }
        }

        if (wantsSingleObject) {
          sendJson(res, 201, saved[0]);
          return;
        }
        sendJson(res, 201, saved);
        return;
      }

      if (method === 'PATCH') {
        const patch = rawBuf.length > 0 ? (JSON.parse(rawBuf.toString('utf8')) as Row) : {};
        const matched = applyFilters(ownRows, parsed.searchParams);
        const updated: Row[] = [];
        for (const row of matched) {
          Object.assign(row, patch, { updated_at: new Date().toISOString() });
          updated.push(row);
        }
        if (wantsSingleObject) {
          if (updated.length === 0) {
            sendJson(res, 406, { code: 'PGRST116', message: 'The result contains 0 rows' });
            return;
          }
          sendJson(res, 200, updated[0]);
          return;
        }
        sendJson(res, 200, updated);
        return;
      }

      if (method === 'DELETE') {
        const matched = applyFilters(ownRows, parsed.searchParams);
        const matchSet = new Set(matched);
        const remaining = rows.filter((r) => !matchSet.has(r));
        tables.set(table, remaining);

        // Cascade delete child rows when deleting research_sessions
        if (table === 'research_sessions' && matched.length > 0) {
          const deletedIds = new Set(matched.map((m) => String(m.id)));
          for (const child of [
            'academic_papers',
            'research_reports',
            'knowledge_graphs',
            'study_comparisons',
            'research_gaps',
            'research_hypotheses',
          ]) {
            const childRows = tables.get(child)!;
            tables.set(
              child,
              childRows.filter((r) => !deletedIds.has(String(r.session_id))),
            );
          }
        }

        sendJson(res, 200, matched);
        return;
      }
    }

    // --- 3. Supabase Storage Routes (strict folder-owner RLS) ---
    if (pathname.startsWith('/storage/v1/object/')) {
      const caller = getCallerUser(req);
      if (!caller) {
        sendJson(res, 401, { statusCode: '401', error: 'Unauthorized', message: 'Unauthorized' });
        return;
      }

      const rest = pathname.replace('/storage/v1/object/', '');

      // Batch remove: DELETE /storage/v1/object/avatars { prefixes: [...] }
      if (method === 'DELETE' && rest === 'avatars') {
        const rawBuf = await readBody(req);
        const body = rawBuf.length > 0 ? (JSON.parse(rawBuf.toString('utf8')) as { prefixes?: string[] }) : {};
        for (const p of body.prefixes || []) {
          if (!p.startsWith(`${caller.id}/`)) {
            sendJson(res, 403, { statusCode: '403', error: 'Forbidden', message: 'Storage RLS denied' });
            return;
          }
          storageObjects.delete(p);
        }
        sendJson(res, 200, []);
        return;
      }

      if (!rest.startsWith('avatars/')) {
        sendJson(res, 404, { statusCode: '404', error: 'NotFound', message: 'Bucket not found' });
        return;
      }

      const objectPath = decodeURIComponent(rest.slice('avatars/'.length));
      if (!objectPath.startsWith(`${caller.id}/`)) {
        sendJson(res, 403, { statusCode: '403', error: 'Forbidden', message: 'Storage RLS denied' });
        return;
      }

      if (method === 'POST' || method === 'PUT') {
        const rawBuf = await readBody(req);
        const contentType = String(req.headers['content-type'] || 'application/octet-stream');
        storageObjects.set(objectPath, { contentType, bytes: rawBuf });
        sendJson(res, 200, { Key: `avatars/${objectPath}` });
        return;
      }

      if (method === 'GET') {
        const obj = storageObjects.get(objectPath);
        if (!obj) {
          sendJson(res, 404, { statusCode: '404', error: 'NotFound', message: 'Object not found' });
          return;
        }
        res.writeHead(200, { 'Content-Type': obj.contentType });
        res.end(obj.bytes);
        return;
      }
    }

    sendJson(res, 404, { error: `Unhandled fixture path ${method} ${pathname}` });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${addr.port}`,
    publishableKey,
    setSchemaReady: (ready: boolean) => {
      schemaReady = ready;
    },
    setRequireEmailConfirm: (requireConfirm: boolean) => {
      requireEmailConfirm = requireConfirm;
    },
    issueRecoveryCode: (email: string) => {
      const user = usersByEmail.get(email.trim().toLowerCase());
      if (!user) return null;
      const code = '482910';
      recoveryCodes.set(code, { email: user.email, userId: user.id });
      return code;
    },
    getLastRecoverRedirectTo: () => lastRecoverRedirectTo,
    close: async () => {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
