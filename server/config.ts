import 'dotenv/config';

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  appUrl: string;
  geminiApiKey: string;
  geminiModel: string;
  supabaseUrl: string;
  supabasePublishableKey: string;
  openAlexApiKey: string;
  semanticScholarApiKey: string;
  crossrefMailto: string;
  maxBodyBytes: string;
  requestTimeoutMs: number;
  searchCacheTtlMs: number;
  maxDailyResearchPerUser: number;
  maxGlobalDailyResearch: number;
  maxConcurrentResearchPerUser: number;
  maxDailyResearchPerGuest: number;
  maxConcurrentResearchPerGuest: number;
}

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

function looksLikeApiKey(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  return (
    /^AIza[0-9A-Za-z_-]{15,}$/.test(v) ||
    /^AQ\.[0-9A-Za-z_-]{15,}$/.test(v) ||
    /^sk-[0-9A-Za-z_-]{15,}$/.test(v)
  );
}

function isPlaceholder(value: string): boolean {
  const v = value.trim();
  if (!v) return true;
  return (
    v === 'MY_GEMINI_API_KEY' ||
    v === 'MY_APP_URL' ||
    v === 'MY_SUPABASE_URL' ||
    v === 'MY_SUPABASE_PUBLISHABLE_KEY' ||
    /^(your|replace|example|placeholder)/i.test(v)
  );
}

function sanitizeModelName(rawModel: string | undefined): string {
  const trimmed = (rawModel || '').trim();
  if (!trimmed || looksLikeApiKey(trimmed)) {
    return DEFAULT_GEMINI_MODEL;
  }
  if (!/^(models\/)?gemini-[a-z0-9.-]+$/i.test(trimmed)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return trimmed.replace(/^models\//i, '');
}

function sanitizeSupabaseUrl(rawUrl: string | undefined): string {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed || isPlaceholder(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

export function loadConfig(): ServerConfig {
  const nodeEnv = (process.env.NODE_ENV || 'development').trim();
  const isProduction = nodeEnv === 'production';

  // Enforce GEMINI_API_KEY strictly as the credential variable (never recover keys from GEMINI_MODEL)
  const rawGeminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const geminiApiKey = !isPlaceholder(rawGeminiKey) ? rawGeminiKey : '';

  const rawModelEnv = (process.env.GEMINI_MODEL || '').trim();
  if (looksLikeApiKey(rawModelEnv)) {
    console.warn(
      '[security] GEMINI_MODEL appears to contain an API key rather than a model identifier. Ignoring credential in GEMINI_MODEL; configure GEMINI_API_KEY instead and rotate the exposed key.',
    );
  }

  const supabaseUrl = sanitizeSupabaseUrl(process.env.SUPABASE_URL || process.env.PUBLIC_SUPABASE_URL);
  const rawPubKey = (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY || '').trim();
  const supabasePublishableKey = !isPlaceholder(rawPubKey) ? rawPubKey : '';

  const rawAppUrl = (process.env.APP_URL || '').trim();
  const appUrl = !isPlaceholder(rawAppUrl) ? rawAppUrl.replace(/\/+$/, '') : '';

  return {
    port: Number(process.env.PORT) || 3000,
    nodeEnv,
    isProduction,
    appUrl,
    geminiApiKey,
    geminiModel: sanitizeModelName(rawModelEnv),
    supabaseUrl,
    supabasePublishableKey,
    openAlexApiKey: (process.env.OPENALEX_API_KEY || '').trim(),
    semanticScholarApiKey: (process.env.SEMANTIC_SCHOLAR_API_KEY || '').trim(),
    crossrefMailto: (process.env.CROSSREF_MAILTO || 'research@aletheia.science').trim(),
    maxBodyBytes: '3mb',
    requestTimeoutMs: 14000,
    searchCacheTtlMs: 10 * 60 * 1000,
    maxDailyResearchPerUser: Math.max(1, Number(process.env.MAX_DAILY_RESEARCH_PER_USER) || 15),
    maxGlobalDailyResearch: Math.max(5, Number(process.env.MAX_GLOBAL_DAILY_RESEARCH) || 120),
    maxConcurrentResearchPerUser: Math.max(1, Number(process.env.MAX_CONCURRENT_RESEARCH) || 2),
    maxDailyResearchPerGuest: Math.max(2, Number(process.env.MAX_DAILY_RESEARCH_PER_GUEST) || 8),
    maxConcurrentResearchPerGuest: Math.max(1, Number(process.env.MAX_CONCURRENT_RESEARCH_PER_GUEST) || 1),
  };
}

export function isGeminiConfigured(config: ServerConfig): boolean {
  return Boolean(config.geminiApiKey && config.geminiApiKey.length > 10);
}

export function isSupabaseConfigured(config: ServerConfig): boolean {
  return Boolean(config.supabaseUrl && config.supabasePublishableKey && config.supabasePublishableKey.length > 12);
}
