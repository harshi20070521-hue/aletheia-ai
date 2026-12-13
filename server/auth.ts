import type { NextFunction, Request, Response } from 'express';
import type { SupabaseClient, User as SupabaseAuthUser } from '@supabase/supabase-js';
import type { ServerConfig } from './config.ts';
import { isSupabaseConfigured } from './config.ts';
import type { SessionStore } from './sessionStore.ts';
import {
  createSupabaseAnonClient,
  createSupabaseUserClient,
  formatSupabaseError,
  isMissingSchemaError,
  SupabaseSchemaError,
} from './supabaseClient.ts';

export const ACCESS_COOKIE_NAME = 'aletheia_sb_access';
export const REFRESH_COOKIE_NAME = 'aletheia_sb_refresh';
export const REMEMBER_COOKIE_NAME = 'aletheia_sb_rm';
export const GUEST_COOKIE_NAME = 'aletheia_guest_id';

const REMEMBER_ME_MAX_AGE_SEC = 14 * 24 * 60 * 60; // 14 days
const GUEST_COOKIE_MAX_AGE_SEC = 24 * 60 * 60; // 24 hours
const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB
const AVATAR_BUCKET = 'avatars';

export interface PublicAuthUser {
  id: string;
  fullName: string;
  email: string;
  displayName: string;
  specialization: string;
  hasCustomAvatar: boolean;
  avatarUrl: string | null;
  createdAt: string;
}

export interface SupabaseTokenBundle {
  accessToken: string;
  refreshToken: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: PublicAuthUser;
  authAccessToken?: string;
  supabaseClient?: SupabaseClient;
}

interface ProfileRow {
  id: string;
  full_name: string;
  email: string;
  display_name: string;
  specialization: string;
  avatar_path: string | null;
  avatar_mime: string | null;
  avatar_updated_at: string | null;
  created_at: string;
}

export function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export function validateEmail(raw: unknown): {
  valid: boolean;
  normalized: string;
  display: string;
  error?: string;
} {
  if (typeof raw !== 'string') {
    return { valid: false, normalized: '', display: '', error: 'Please enter a valid email address.' };
  }
  const display = raw.trim();
  const normalized = display.toLowerCase();
  if (!display || display.length > 254) {
    return { valid: false, normalized: '', display: '', error: 'Please enter a valid email address.' };
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (!emailRegex.test(normalized)) {
    return { valid: false, normalized: '', display: '', error: 'Please enter a valid email address.' };
  }
  return { valid: true, normalized, display };
}

export function validateFullName(raw: unknown): { valid: boolean; value: string; error?: string } {
  if (typeof raw !== 'string') {
    return { valid: false, value: '', error: 'Please enter your full name.' };
  }
  const value = raw.trim().replace(/\s+/g, ' ');
  if (value.length < 2 || value.length > 80) {
    return {
      valid: false,
      value: '',
      error: 'Full name must be between 2 and 80 characters.',
    };
  }
  return { valid: true, value };
}

export function validatePasswordStrength(raw: unknown): { valid: boolean; error?: string } {
  if (typeof raw !== 'string') {
    return { valid: false, error: 'Password is required.' };
  }
  if (raw.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (raw.length > 72) {
    return { valid: false, error: 'Password must not exceed 72 characters.' };
  }
  const hasLetter = /[a-zA-Z]/.test(raw);
  const hasDigitOrSymbol = /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(raw);
  if (!hasLetter || !hasDigitOrSymbol) {
    return {
      valid: false,
      error: 'Password must include both letters and at least one number or symbol.',
    };
  }
  return { valid: true };
}

export function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const forwarded = req.get('x-forwarded-proto');
  if (forwarded) {
    const first = forwarded.split(',')[0].trim().toLowerCase();
    if (first === 'https') return true;
  }
  return false;
}

function buildCookieString(params: {
  name: string;
  value: string;
  rememberMe: boolean;
  secure: boolean;
  clear?: boolean;
}): string {
  const { name, value, rememberMe, secure, clear } = params;
  const parts: string[] = [
    `${name}=${clear ? '' : encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
  ];

  if (clear) {
    parts.push('Max-Age=0');
  } else if (rememberMe) {
    parts.push(`Max-Age=${REMEMBER_ME_MAX_AGE_SEC}`);
  }

  if (secure) {
    parts.push('Secure');
    parts.push('SameSite=None');
    parts.push('Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  return parts.join('; ');
}

export function appendSetCookieHeader(res: Response, cookies: string[]): void {
  const existing = res.getHeader('Set-Cookie');
  const existingList = Array.isArray(existing)
    ? existing.map(String)
    : typeof existing === 'string'
      ? [existing]
      : [];
  res.setHeader('Set-Cookie', [...existingList, ...cookies]);
}

export function setAuthCookies(
  res: Response,
  params: {
    tokens: SupabaseTokenBundle;
    rememberMe: boolean;
    secure: boolean;
  },
): void {
  const { tokens, rememberMe, secure } = params;
  appendSetCookieHeader(res, [
    buildCookieString({ name: ACCESS_COOKIE_NAME, value: tokens.accessToken, rememberMe, secure }),
    buildCookieString({ name: REFRESH_COOKIE_NAME, value: tokens.refreshToken, rememberMe, secure }),
    buildCookieString({ name: REMEMBER_COOKIE_NAME, value: rememberMe ? '1' : '0', rememberMe, secure }),
  ]);
}

export function clearAuthCookies(res: Response, secure: boolean): void {
  appendSetCookieHeader(res, [
    buildCookieString({ name: ACCESS_COOKIE_NAME, value: '', rememberMe: false, secure, clear: true }),
    buildCookieString({ name: REFRESH_COOKIE_NAME, value: '', rememberMe: false, secure, clear: true }),
    buildCookieString({ name: REMEMBER_COOKIE_NAME, value: '', rememberMe: false, secure, clear: true }),
  ]);
}

export function setGuestCookie(res: Response, guestToken: string, secure: boolean): void {
  const parts = [
    `${GUEST_COOKIE_NAME}=${encodeURIComponent(guestToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${GUEST_COOKIE_MAX_AGE_SEC}`,
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  appendSetCookieHeader(res, [parts.join('; ')]);
}

export function setNoStoreHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
}

export function sniffRasterImage(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (bytes.length < 12 || bytes.length > MAX_AVATAR_BYTES) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

function extensionForMime(mime: 'image/jpeg' | 'image/png' | 'image/webp'): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

function extractNameFromSupabaseUser(sbUser: SupabaseAuthUser): string {
  const meta = (sbUser.user_metadata || {}) as Record<string, unknown>;
  const rawFull = typeof meta.full_name === 'string' ? meta.full_name.trim() : '';
  if (rawFull.length >= 2) return rawFull.slice(0, 80);
  const rawName = typeof meta.name === 'string' ? meta.name.trim() : '';
  if (rawName.length >= 2) return rawName.slice(0, 80);
  const emailPrefix = (sbUser.email || '').split('@')[0]?.trim() || '';
  if (emailPrefix.length >= 2) return emailPrefix.slice(0, 80);
  return 'Researcher';
}

function mapSupabaseAuthError(err: { message?: string; status?: number; code?: string }): {
  status: number;
  code: string;
  error: string;
} {
  const msg = (err.message || '').trim();
  const lower = msg.toLowerCase();

  if (lower.includes('invalid login credentials') || lower.includes('invalid credentials')) {
    return { status: 401, code: 'INVALID_CREDENTIALS', error: 'Invalid email or password.' };
  }
  if (lower.includes('email not confirmed')) {
    return {
      status: 403,
      code: 'EMAIL_NOT_CONFIRMED',
      error: 'Please verify your email address using the confirmation link sent to your inbox before signing in.',
    };
  }
  if (lower.includes('user already registered') || lower.includes('already exists')) {
    return {
      status: 409,
      code: 'EMAIL_EXISTS',
      error: 'An account with this email address already exists.',
    };
  }
  if (lower.includes('rate limit') || err.status === 429) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      error: 'Too many authentication requests. Please wait a moment and try again.',
    };
  }
  if (lower.includes('expired') || lower.includes('invalid') && lower.includes('otp')) {
    return {
      status: 400,
      code: 'INVALID_RESET_TOKEN',
      error: 'Your password reset link or code is invalid or has expired. Please request a new one.',
    };
  }
  if (lower.includes('same password') || lower.includes('different from the old')) {
    return {
      status: 400,
      code: 'PASSWORD_UNCHANGED',
      error: 'New password must be different from your current password.',
    };
  }
  return {
    status: err.status && err.status >= 400 && err.status < 600 ? err.status : 400,
    code: err.code || 'AUTH_ERROR',
    error: msg || 'Authentication failed.',
  };
}

export class AuthService {
  private readonly store: SessionStore;
  private readonly config: ServerConfig;

  constructor(store: SessionStore, config: ServerConfig) {
    this.store = store;
    this.config = config;
  }

  private buildPublicUser(sbUser: SupabaseAuthUser, profile: ProfileRow | null): PublicAuthUser {
    const fallbackName = extractNameFromSupabaseUser(sbUser);
    const hasCustomAvatar = Boolean(profile?.avatar_path);
    const version = profile?.avatar_updated_at
      ? encodeURIComponent(profile.avatar_updated_at)
      : '1';
    return {
      id: sbUser.id,
      fullName: profile?.full_name || fallbackName,
      email: profile?.email || sbUser.email || '',
      displayName: profile?.display_name || profile?.full_name || fallbackName,
      specialization: profile?.specialization || '',
      hasCustomAvatar,
      avatarUrl: hasCustomAvatar ? `/api/profile/avatar?v=${version}` : null,
      createdAt: profile?.created_at || sbUser.created_at || new Date().toISOString(),
    };
  }

  async loadOrBootstrapProfile(
    client: SupabaseClient,
    sbUser: SupabaseAuthUser,
  ): Promise<PublicAuthUser> {
    const { data, error } = await client
      .from('profiles')
      .select('*')
      .eq('id', sbUser.id)
      .maybeSingle();

    if (error) {
      if (isMissingSchemaError(error)) {
        throw new SupabaseSchemaError();
      }
      throw error;
    }

    if (data) {
      return this.buildPublicUser(sbUser, data as ProfileRow);
    }

    // Fallback bootstrap in case user signed up before trigger or trigger didn't run
    const fullName = extractNameFromSupabaseUser(sbUser);
    await this.store.ensureUserDefaults(client, sbUser.id, fullName, sbUser.email || '');

    const { data: created, error: retryErr } = await client
      .from('profiles')
      .select('*')
      .eq('id', sbUser.id)
      .maybeSingle();
    if (retryErr) {
      if (isMissingSchemaError(retryErr)) throw new SupabaseSchemaError();
      throw retryErr;
    }

    return this.buildPublicUser(sbUser, (created as ProfileRow | null) || null);
  }

  async registerUser(params: {
    fullName: string;
    email: string;
    password: string;
    confirmPassword: string;
    redirectBaseUrl?: string;
  }): Promise<
    | {
        ok: true;
        user: PublicAuthUser | null;
        tokens: SupabaseTokenBundle | null;
        emailConfirmationRequired: boolean;
        message?: string;
      }
    | { ok: false; status: number; code: string; error: string }
  > {
    if (!isSupabaseConfigured(this.config)) {
      return {
        ok: false,
        status: 503,
        code: 'SUPABASE_NOT_CONFIGURED',
        error: 'Supabase is not configured. Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in Settings > Secrets.',
      };
    }

    const nameCheck = validateFullName(params.fullName);
    if (!nameCheck.valid) {
      return { ok: false, status: 400, code: 'INVALID_NAME', error: nameCheck.error || 'Invalid name.' };
    }

    const emailCheck = validateEmail(params.email);
    if (!emailCheck.valid) {
      return { ok: false, status: 400, code: 'INVALID_EMAIL', error: emailCheck.error || 'Invalid email.' };
    }

    const passCheck = validatePasswordStrength(params.password);
    if (!passCheck.valid) {
      return { ok: false, status: 400, code: 'WEAK_PASSWORD', error: passCheck.error || 'Weak password.' };
    }

    if (params.password !== params.confirmPassword) {
      return { ok: false, status: 400, code: 'PASSWORD_MISMATCH', error: 'Passwords do not match.' };
    }

    const anonClient = createSupabaseAnonClient(this.config);
    const emailRedirectTo = this.config.appUrl || params.redirectBaseUrl || undefined;

    const { data, error } = await anonClient.auth.signUp({
      email: emailCheck.normalized,
      password: params.password,
      options: {
        data: {
          full_name: nameCheck.value,
          display_name: nameCheck.value,
        },
        ...(emailRedirectTo ? { emailRedirectTo } : {}),
      },
    });

    if (error) {
      return { ok: false, ...mapSupabaseAuthError(error) };
    }

    if (!data.user) {
      return {
        ok: false,
        status: 500,
        code: 'REGISTER_FAILED',
        error: 'Unable to create account with Supabase Auth.',
      };
    }

    // Supabase returns empty identities array when email is already registered (with confirm email enabled)
    if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        ok: false,
        status: 409,
        code: 'EMAIL_EXISTS',
        error: 'An account with this email address already exists.',
      };
    }

    if (!data.session) {
      return {
        ok: true,
        user: null,
        tokens: null,
        emailConfirmationRequired: true,
        message:
          'Account created! Please check your email inbox and click the verification link before signing in.',
      };
    }

    const tokens: SupabaseTokenBundle = {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
    };
    const userClient = createSupabaseUserClient(this.config, tokens.accessToken);
    try {
      const publicUser = await this.loadOrBootstrapProfile(userClient, data.user);
      return {
        ok: true,
        user: publicUser,
        tokens,
        emailConfirmationRequired: false,
      };
    } catch (err) {
      const formatted = formatSupabaseError(err);
      return {
        ok: false,
        status: formatted.status,
        code: formatted.code,
        error: formatted.message,
      };
    }
  }

  async authenticateCredentials(params: {
    email: string;
    password: string;
  }): Promise<
    | { ok: true; user: PublicAuthUser; tokens: SupabaseTokenBundle }
    | { ok: false; status: number; code: string; error: string }
  > {
    if (!isSupabaseConfigured(this.config)) {
      return {
        ok: false,
        status: 503,
        code: 'SUPABASE_NOT_CONFIGURED',
        error: 'Supabase is not configured. Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in Settings > Secrets.',
      };
    }

    const emailNormalized = normalizeEmail(params.email);
    const password = typeof params.password === 'string' ? params.password : '';
    if (!emailNormalized || !password) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_CREDENTIALS',
        error: 'Invalid email or password.',
      };
    }

    const anonClient = createSupabaseAnonClient(this.config);
    const { data, error } = await anonClient.auth.signInWithPassword({
      email: emailNormalized,
      password,
    });

    if (error || !data.session || !data.user) {
      return {
        ok: false,
        ...mapSupabaseAuthError(error || { message: 'Invalid login credentials' }),
      };
    }

    const tokens: SupabaseTokenBundle = {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
    };
    const userClient = createSupabaseUserClient(this.config, tokens.accessToken);
    try {
      const publicUser = await this.loadOrBootstrapProfile(userClient, data.user);
      return { ok: true, user: publicUser, tokens };
    } catch (err) {
      const formatted = formatSupabaseError(err);
      return { ok: false, status: formatted.status, code: formatted.code, error: formatted.message };
    }
  }

  async exchangeTokens(params: {
    accessToken: string;
    refreshToken: string;
  }): Promise<
    | { ok: true; user: PublicAuthUser; tokens: SupabaseTokenBundle }
    | { ok: false; status: number; code: string; error: string }
  > {
    if (!isSupabaseConfigured(this.config)) {
      return {
        ok: false,
        status: 503,
        code: 'SUPABASE_NOT_CONFIGURED',
        error: 'Supabase is not configured.',
      };
    }
    const accessToken = params.accessToken.trim();
    const refreshToken = params.refreshToken.trim();
    if (!accessToken) {
      return { ok: false, status: 400, code: 'INVALID_TOKEN', error: 'Missing session access token.' };
    }

    const anonClient = createSupabaseAnonClient(this.config);
    const { data: userRes, error: userErr } = await anonClient.auth.getUser(accessToken);
    if (userErr || !userRes.user) {
      return { ok: false, status: 401, code: 'SESSION_EXPIRED', error: 'Invalid or expired verification link.' };
    }

    const userClient = createSupabaseUserClient(this.config, accessToken);
    try {
      const publicUser = await this.loadOrBootstrapProfile(userClient, userRes.user);
      return {
        ok: true,
        user: publicUser,
        tokens: { accessToken, refreshToken },
      };
    } catch (err) {
      const formatted = formatSupabaseError(err);
      return { ok: false, status: formatted.status, code: formatted.code, error: formatted.message };
    }
  }

  async resolveSessionFromTokens(params: {
    accessToken?: string;
    refreshToken?: string;
  }): Promise<{
    user: PublicAuthUser;
    accessToken: string;
    supabaseClient: SupabaseClient;
    refreshedTokens?: SupabaseTokenBundle;
  } | null> {
    if (!isSupabaseConfigured(this.config)) return null;

    const accessToken = (params.accessToken || '').trim();
    const refreshToken = (params.refreshToken || '').trim();
    if (!accessToken && !refreshToken) return null;

    const anonClient = createSupabaseAnonClient(this.config);

    if (accessToken) {
      const { data, error } = await anonClient.auth.getUser(accessToken);
      if (!error && data.user) {
        const userClient = createSupabaseUserClient(this.config, accessToken);
        const publicUser = await this.loadOrBootstrapProfile(userClient, data.user);
        return {
          user: publicUser,
          accessToken,
          supabaseClient: userClient,
        };
      }
    }

    if (refreshToken) {
      const { data: refreshed, error: refreshErr } = await anonClient.auth.refreshSession({
        refresh_token: refreshToken,
      });
      if (!refreshErr && refreshed.session && refreshed.user) {
        const nextTokens: SupabaseTokenBundle = {
          accessToken: refreshed.session.access_token,
          refreshToken: refreshed.session.refresh_token,
        };
        const userClient = createSupabaseUserClient(this.config, nextTokens.accessToken);
        const publicUser = await this.loadOrBootstrapProfile(userClient, refreshed.user);
        return {
          user: publicUser,
          accessToken: nextTokens.accessToken,
          supabaseClient: userClient,
          refreshedTokens: nextTokens,
        };
      }
    }

    return null;
  }

  async logoutSession(accessToken?: string): Promise<void> {
    if (!accessToken || !isSupabaseConfigured(this.config)) return;
    try {
      const base = this.config.supabaseUrl.replace(/\/+$/, '');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        await fetch(`${base}/auth/v1/logout?scope=local`, {
          method: 'POST',
          headers: {
            apikey: this.config.supabasePublishableKey,
            Authorization: `Bearer ${accessToken}`,
          },
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Always clear cookies even if remote token was already expired
    }
  }

  async sendPasswordResetEmail(params: {
    email: string;
    requestBaseUrl: string;
  }): Promise<{ ok: true; message: string } | { ok: false; status: number; code: string; error: string }> {
    if (!isSupabaseConfigured(this.config)) {
      return {
        ok: false,
        status: 503,
        code: 'SUPABASE_NOT_CONFIGURED',
        error: 'Supabase is not configured. Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in Settings > Secrets.',
      };
    }

    const emailCheck = validateEmail(params.email);
    if (!emailCheck.valid) {
      return { ok: false, status: 400, code: 'INVALID_EMAIL', error: emailCheck.error || 'Invalid email.' };
    }

    const candidateRedirect = (this.config.appUrl || params.requestBaseUrl || '').trim().replace(/\/+$/, '');
    const isLocalhostUrl = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(candidateRedirect);
    const redirectTo =
      candidateRedirect && !(this.config.isProduction && isLocalhostUrl)
        ? candidateRedirect
        : undefined;

    const anonClient = createSupabaseAnonClient(this.config);
    const { error } = await anonClient.auth.resetPasswordForEmail(
      emailCheck.normalized,
      redirectTo ? { redirectTo } : undefined,
    );

    if (error) {
      return { ok: false, ...mapSupabaseAuthError(error) };
    }

    return {
      ok: true,
      message:
        'If an account matches this email address, Supabase has sent password reset instructions to your inbox.',
    };
  }

  async resetPasswordWithRecovery(params: {
    accessToken?: string;
    refreshToken?: string;
    tokenHash?: string;
    email?: string;
    otpCode?: string;
    newPassword: string;
    confirmNewPassword: string;
  }): Promise<{ ok: true } | { ok: false; status: number; code: string; error: string }> {
    if (!isSupabaseConfigured(this.config)) {
      return {
        ok: false,
        status: 503,
        code: 'SUPABASE_NOT_CONFIGURED',
        error: 'Supabase is not configured.',
      };
    }

    const strength = validatePasswordStrength(params.newPassword);
    if (!strength.valid) {
      return { ok: false, status: 400, code: 'WEAK_PASSWORD', error: strength.error || 'Weak password.' };
    }
    if (params.newPassword !== params.confirmNewPassword) {
      return { ok: false, status: 400, code: 'PASSWORD_MISMATCH', error: 'Passwords do not match.' };
    }

    const client = createSupabaseAnonClient(this.config);

    if (params.accessToken && params.refreshToken) {
      const { error: sessErr } = await client.auth.setSession({
        access_token: params.accessToken.trim(),
        refresh_token: params.refreshToken.trim(),
      });
      if (sessErr) {
        return { ok: false, ...mapSupabaseAuthError(sessErr) };
      }
    } else if (params.tokenHash) {
      const { error: otpErr } = await client.auth.verifyOtp({
        token_hash: params.tokenHash.trim(),
        type: 'recovery',
      });
      if (otpErr) {
        return { ok: false, ...mapSupabaseAuthError(otpErr) };
      }
    } else if (params.email && params.otpCode) {
      const emailCheck = validateEmail(params.email);
      if (!emailCheck.valid) {
        return { ok: false, status: 400, code: 'INVALID_EMAIL', error: 'Enter the email address for this reset code.' };
      }
      const { error: otpErr } = await client.auth.verifyOtp({
        email: emailCheck.normalized,
        token: params.otpCode.trim(),
        type: 'recovery',
      });
      if (otpErr) {
        return { ok: false, ...mapSupabaseAuthError(otpErr) };
      }
    } else {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_RESET_TOKEN',
        error: 'Missing password recovery link credentials or reset code.',
      };
    }

    const { error: updateErr } = await client.auth.updateUser({
      password: params.newPassword,
    });
    if (updateErr) {
      return { ok: false, ...mapSupabaseAuthError(updateErr) };
    }

    await client.auth.signOut({ scope: 'global' }).catch(() => {});
    return { ok: true };
  }

  async changePassword(params: {
    userEmail: string;
    currentPassword: string;
    newPassword: string;
    confirmNewPassword: string;
  }): Promise<
    | { ok: true; tokens?: SupabaseTokenBundle }
    | { ok: false; status: number; code: string; error: string }
  > {
    if (!isSupabaseConfigured(this.config)) {
      return { ok: false, status: 503, code: 'SUPABASE_NOT_CONFIGURED', error: 'Supabase is not configured.' };
    }

    if (!params.currentPassword) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_CURRENT_PASSWORD',
        error: 'Current password is incorrect.',
      };
    }

    const strength = validatePasswordStrength(params.newPassword);
    if (!strength.valid) {
      return { ok: false, status: 400, code: 'WEAK_PASSWORD', error: strength.error || 'Weak password.' };
    }
    if (params.newPassword !== params.confirmNewPassword) {
      return { ok: false, status: 400, code: 'PASSWORD_MISMATCH', error: 'New passwords do not match.' };
    }
    if (params.newPassword === params.currentPassword) {
      return {
        ok: false,
        status: 400,
        code: 'PASSWORD_UNCHANGED',
        error: 'New password must be different from your current password.',
      };
    }

    // Re-authenticate with current password before changing password
    const client = createSupabaseAnonClient(this.config);
    const { data: verifyData, error: verifyErr } = await client.auth.signInWithPassword({
      email: params.userEmail,
      password: params.currentPassword,
    });

    if (verifyErr || !verifyData.session) {
      return {
        ok: false,
        status: 401,
        code: 'INVALID_CURRENT_PASSWORD',
        error: 'Current password is incorrect.',
      };
    }

    const { error: updateErr } = await client.auth.updateUser({
      password: params.newPassword,
    });
    if (updateErr) {
      return { ok: false, ...mapSupabaseAuthError(updateErr) };
    }

    // Sign in cleanly with new password to obtain a fresh session token
    const freshClient = createSupabaseAnonClient(this.config);
    const { data: freshData } = await freshClient.auth.signInWithPassword({
      email: params.userEmail,
      password: params.newPassword,
    });

    return {
      ok: true,
      tokens: freshData.session
        ? {
            accessToken: freshData.session.access_token,
            refreshToken: freshData.session.refresh_token,
          }
        : undefined,
    };
  }

  // --- Profile & Supabase Storage Avatar Management (strictly RLS-enforced) ---

  async getUserProfile(client: SupabaseClient, userId: string): Promise<PublicAuthUser | null> {
    const { data, error } = await client
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    if (error) {
      if (isMissingSchemaError(error)) throw new SupabaseSchemaError();
      throw error;
    }
    if (!data) return null;
    const row = data as ProfileRow;
    const hasCustomAvatar = Boolean(row.avatar_path);
    const version = row.avatar_updated_at ? encodeURIComponent(row.avatar_updated_at) : '1';
    return {
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      displayName: row.display_name || row.full_name,
      specialization: row.specialization || '',
      hasCustomAvatar,
      avatarUrl: hasCustomAvatar ? `/api/profile/avatar?v=${version}` : null,
      createdAt: row.created_at,
    };
  }

  async updateProfile(
    client: SupabaseClient,
    params: {
      userId: string;
      displayName?: string;
      specialization?: string;
    },
  ): Promise<{ ok: true; user: PublicAuthUser } | { ok: false; status: number; error: string }> {
    const current = await this.getUserProfile(client, params.userId);
    if (!current) {
      return { ok: false, status: 404, error: 'Account not found.' };
    }

    let nextDisplayName = current.displayName;
    if (typeof params.displayName === 'string') {
      const check = validateFullName(params.displayName);
      if (!check.valid) {
        return { ok: false, status: 400, error: check.error || 'Invalid display name.' };
      }
      nextDisplayName = check.value;
    }

    const nextSpec =
      typeof params.specialization === 'string'
        ? params.specialization.trim().slice(0, 140)
        : current.specialization;

    const { error } = await client
      .from('profiles')
      .update({
        display_name: nextDisplayName,
        specialization: nextSpec,
      })
      .eq('id', params.userId);

    if (error) {
      const formatted = formatSupabaseError(error);
      return { ok: false, status: formatted.status, error: formatted.message };
    }

    const updated = await this.getUserProfile(client, params.userId);
    if (!updated) {
      return { ok: false, status: 404, error: 'Account not found.' };
    }
    return { ok: true, user: updated };
  }

  async saveUserAvatar(
    client: SupabaseClient,
    userId: string,
    bytes: Uint8Array,
  ): Promise<{ ok: true; user: PublicAuthUser } | { ok: false; status: number; error: string }> {
    const mime = sniffRasterImage(bytes);
    if (!mime) {
      return {
        ok: false,
        status: 400,
        error: 'Please upload a valid JPEG, PNG, or WebP image under 2 MB.',
      };
    }

    const { data: currentRow } = await client
      .from('profiles')
      .select('avatar_path')
      .eq('id', userId)
      .maybeSingle();

    const ext = extensionForMime(mime);
    const objectPath = `${userId}/avatar.${ext}`;

    // Remove previous object if extension changed
    if (currentRow?.avatar_path && currentRow.avatar_path !== objectPath) {
      await client.storage.from(AVATAR_BUCKET).remove([String(currentRow.avatar_path)]).catch(() => {});
    }

    const { error: uploadErr } = await client.storage.from(AVATAR_BUCKET).upload(objectPath, bytes, {
      contentType: mime,
      upsert: true,
      cacheControl: '3600',
    });

    if (uploadErr) {
      return {
        ok: false,
        status: 500,
        error: uploadErr.message || 'Unable to upload profile picture to Supabase Storage.',
      };
    }

    const now = new Date().toISOString();
    const { error: updateErr } = await client
      .from('profiles')
      .update({
        avatar_path: objectPath,
        avatar_mime: mime,
        avatar_updated_at: now,
      })
      .eq('id', userId);

    if (updateErr) {
      const formatted = formatSupabaseError(updateErr);
      return { ok: false, status: formatted.status, error: formatted.message };
    }

    const updated = await this.getUserProfile(client, userId);
    if (!updated) {
      return { ok: false, status: 404, error: 'Account not found.' };
    }
    return { ok: true, user: updated };
  }

  async getUserAvatarBytes(
    client: SupabaseClient,
    userId: string,
  ): Promise<{ mime: string; bytes: Uint8Array } | null> {
    const { data: row, error } = await client
      .from('profiles')
      .select('avatar_path, avatar_mime')
      .eq('id', userId)
      .maybeSingle();

    if (error || !row?.avatar_path) return null;

    const { data: blob, error: dlErr } = await client.storage
      .from(AVATAR_BUCKET)
      .download(String(row.avatar_path));

    if (dlErr || !blob) return null;

    const arrayBuf = await blob.arrayBuffer();
    return {
      mime: String(row.avatar_mime || blob.type || 'image/jpeg'),
      bytes: new Uint8Array(arrayBuf),
    };
  }

  async removeUserAvatar(client: SupabaseClient, userId: string): Promise<PublicAuthUser | null> {
    const { data: row } = await client
      .from('profiles')
      .select('avatar_path')
      .eq('id', userId)
      .maybeSingle();

    if (row?.avatar_path) {
      await client.storage.from(AVATAR_BUCKET).remove([String(row.avatar_path)]).catch(() => {});
    }

    await client
      .from('profiles')
      .update({
        avatar_path: null,
        avatar_mime: null,
        avatar_updated_at: null,
      })
      .eq('id', userId);

    return this.getUserProfile(client, userId);
  }
}

export function extractTokensFromRequest(req: Request): {
  accessToken: string;
  refreshToken: string;
  rememberMe: boolean;
} {
  const authHeader = req.get('authorization') || '';
  const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const cookieAccess =
    typeof req.cookies?.[ACCESS_COOKIE_NAME] === 'string' ? req.cookies[ACCESS_COOKIE_NAME] : '';
  const cookieRefresh =
    typeof req.cookies?.[REFRESH_COOKIE_NAME] === 'string' ? req.cookies[REFRESH_COOKIE_NAME] : '';
  const rememberFlag = req.cookies?.[REMEMBER_COOKIE_NAME] === '1';

  return {
    accessToken: bearerMatch ? bearerMatch[1].trim() : cookieAccess,
    refreshToken: bearerMatch ? '' : cookieRefresh,
    rememberMe: rememberFlag,
  };
}

export function createCsrfOriginGuard(config: ServerConfig) {
  let configuredOriginHost = '';
  if (config.appUrl) {
    try {
      configuredOriginHost = new URL(config.appUrl).host.toLowerCase();
    } catch {
      configuredOriginHost = '';
    }
  }

  return (req: Request, res: Response, next: NextFunction) => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      next();
      return;
    }

    const originHeader = req.get('origin');
    if (originHeader) {
      let originHost = '';
      try {
        originHost = new URL(originHeader).host.toLowerCase();
      } catch {
        res.status(403).json({ error: 'Invalid request origin.', code: 'CSRF_ORIGIN_INVALID' });
        return;
      }

      const requestHosts = new Set<string>();
      const forwardedHost = req.get('x-forwarded-host');
      if (forwardedHost) requestHosts.add(forwardedHost.split(',')[0].trim().toLowerCase());
      const host = req.get('host');
      if (host) requestHosts.add(host.toLowerCase());
      if (configuredOriginHost) requestHosts.add(configuredOriginHost);

      if (!requestHosts.has(originHost)) {
        res.status(403).json({ error: 'Cross-origin mutation rejected.', code: 'CSRF_ORIGIN_MISMATCH' });
        return;
      }
    }

    next();
  };
}

export function createRequireAuthMiddleware(authService: AuthService, config: ServerConfig) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    setNoStoreHeaders(res);

    if (!isSupabaseConfigured(config)) {
      res.status(503).json({
        error:
          'Supabase authentication is not configured yet. Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in Settings > Secrets.',
        code: 'SUPABASE_NOT_CONFIGURED',
      });
      return;
    }

    const { accessToken, refreshToken, rememberMe } = extractTokensFromRequest(req);
    if (!accessToken && !refreshToken) {
      res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHENTICATED' });
      return;
    }

    try {
      const resolved = await authService.resolveSessionFromTokens({ accessToken, refreshToken });
      if (!resolved) {
        clearAuthCookies(res, isSecureRequest(req));
        res.status(401).json({ error: 'Session is invalid or has expired.', code: 'SESSION_EXPIRED' });
        return;
      }

      if (resolved.refreshedTokens) {
        setAuthCookies(res, {
          tokens: resolved.refreshedTokens,
          rememberMe,
          secure: isSecureRequest(req),
        });
      }

      req.authUser = resolved.user;
      req.authAccessToken = resolved.accessToken;
      req.supabaseClient = resolved.supabaseClient;
      next();
    } catch (err) {
      const formatted = formatSupabaseError(err);
      res.status(formatted.status).json({ error: formatted.message, code: formatted.code });
    }
  };
}
