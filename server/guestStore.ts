import crypto from 'node:crypto';
import type { ResearchSession } from '../src/types/research.ts';

const GUEST_SESSION_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_STORED_GUEST_SESSIONS = 300;
const TERMINAL_STAGES = new Set(['completed', 'partially_completed', 'failed', 'cancelled']);

interface GuestSessionRecord {
  session: ResearchSession;
  guestTokenHash: string;
  createdAtMs: number;
  updatedAtMs: number;
  claimedByUserIds: Map<string, string>; // userId -> promotedSessionId
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function safeHashEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Ephemeral server-side store for unauthenticated guest research sessions.
 * Strictly isolated from Supabase user tables and bound to a 256-bit HttpOnly
 * guest token cookie so guests can explore Aletheia and later claim their
 * server-verified session into an authenticated account without regeneration.
 */
export class GuestSessionStore {
  private readonly records = new Map<string, GuestSessionRecord>();
  private readonly subscribers = new Map<string, Set<(session: ResearchSession) => void>>();
  private readonly guestDailyUsage = new Map<string, number[]>();

  generateGuestToken(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [id, rec] of this.records.entries()) {
      if (now - rec.updatedAtMs > GUEST_SESSION_TTL_MS) {
        this.records.delete(id);
        this.subscribers.delete(id);
      }
    }
    if (this.records.size > MAX_STORED_GUEST_SESSIONS) {
      const sorted = Array.from(this.records.entries()).sort(
        (a, b) => a[1].updatedAtMs - b[1].updatedAtMs,
      );
      const excess = this.records.size - MAX_STORED_GUEST_SESSIONS;
      for (let i = 0; i < excess; i += 1) {
        const [evictId] = sorted[i];
        this.records.delete(evictId);
        this.subscribers.delete(evictId);
      }
    }
  }

  upsertGuestSession(guestToken: string, session: ResearchSession): void {
    this.pruneExpired();
    const tokenHash = hashToken(guestToken);
    const now = Date.now();
    const existing = this.records.get(session.id);

    if (existing) {
      existing.session = session;
      existing.updatedAtMs = now;
    } else {
      this.records.set(session.id, {
        session,
        guestTokenHash: tokenHash,
        createdAtMs: now,
        updatedAtMs: now,
        claimedByUserIds: new Map(),
      });
    }

    const subs = this.subscribers.get(session.id);
    if (subs) {
      for (const cb of subs) {
        try {
          cb(session);
        } catch {
          // Ignore broken SSE listeners
        }
      }
    }
  }

  getOwnedGuestSession(guestToken: string, sessionId: string): ResearchSession | null {
    if (!guestToken || !sessionId) return null;
    this.pruneExpired();
    const rec = this.records.get(sessionId);
    if (!rec) return null;
    if (!safeHashEqual(rec.guestTokenHash, hashToken(guestToken))) {
      return null;
    }
    return rec.session;
  }

  findRecentIdenticalGuestSession(
    guestToken: string,
    question: string,
    withinMs = 20 * 60 * 1000,
  ): ResearchSession | null {
    if (!guestToken) return null;
    this.pruneExpired();
    const tokenHash = hashToken(guestToken);
    const normalized = question.trim().toLowerCase();
    const cutoff = Date.now() - withinMs;

    for (const rec of this.records.values()) {
      if (
        safeHashEqual(rec.guestTokenHash, tokenHash) &&
        rec.session.stage === 'completed' &&
        rec.updatedAtMs >= cutoff &&
        rec.session.question.trim().toLowerCase() === normalized
      ) {
        return rec.session;
      }
    }
    return null;
  }

  countGuestActiveSessions(guestToken: string): number {
    if (!guestToken) return 0;
    this.pruneExpired();
    const tokenHash = hashToken(guestToken);
    let active = 0;
    for (const rec of this.records.values()) {
      if (
        safeHashEqual(rec.guestTokenHash, tokenHash) &&
        !TERMINAL_STAGES.has(rec.session.stage) &&
        rec.session.stage !== 'idle'
      ) {
        active += 1;
      }
    }
    return active;
  }

  recordGuestUsage(guestToken: string, clientIp: string): void {
    const now = Date.now();
    const windowMs = 24 * 60 * 60 * 1000;
    for (const key of [`tok:${hashToken(guestToken)}`, `ip:${clientIp}`]) {
      const list = (this.guestDailyUsage.get(key) || []).filter((ts) => now - ts < windowMs);
      list.push(now);
      this.guestDailyUsage.set(key, list);
    }
  }

  countGuestDailyUsage(guestToken: string, clientIp: string): number {
    const now = Date.now();
    const windowMs = 24 * 60 * 60 * 1000;
    const tokKey = `tok:${hashToken(guestToken)}`;
    const ipKey = `ip:${clientIp}`;
    const tokList = (this.guestDailyUsage.get(tokKey) || []).filter((ts) => now - ts < windowMs);
    const ipList = (this.guestDailyUsage.get(ipKey) || []).filter((ts) => now - ts < windowMs);
    this.guestDailyUsage.set(tokKey, tokList);
    this.guestDailyUsage.set(ipKey, ipList);
    return Math.max(tokList.length, ipList.length);
  }

  getClaimedSessionIdForUser(guestToken: string, guestSessionId: string, userId: string): string | null {
    const rec = this.records.get(guestSessionId);
    if (!rec || !safeHashEqual(rec.guestTokenHash, hashToken(guestToken))) {
      return null;
    }
    return rec.claimedByUserIds.get(userId) || null;
  }

  markClaimedByUser(
    guestToken: string,
    guestSessionId: string,
    userId: string,
    promotedSessionId: string,
  ): void {
    const rec = this.records.get(guestSessionId);
    if (!rec || !safeHashEqual(rec.guestTokenHash, hashToken(guestToken))) {
      return;
    }
    rec.claimedByUserIds.set(userId, promotedSessionId);
  }

  subscribe(sessionId: string, cb: (session: ResearchSession) => void): () => void {
    let set = this.subscribers.get(sessionId);
    if (!set) {
      set = new Set();
      this.subscribers.set(sessionId, set);
    }
    set.add(cb);
    return () => {
      set?.delete(cb);
      if (set && set.size === 0) {
        this.subscribers.delete(sessionId);
      }
    };
  }

  clear(): void {
    this.records.clear();
    this.subscribers.clear();
    this.guestDailyUsage.clear();
  }
}
