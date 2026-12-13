import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ServerConfig } from './config.ts';
import { isSupabaseConfigured } from './config.ts';

export class SupabaseConfigError extends Error {
  status = 503;
  code = 'SUPABASE_NOT_CONFIGURED';

  constructor(
    message = 'Supabase authentication and database credentials (SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY) are not configured yet. Add them in Settings > Secrets.',
  ) {
    super(message);
    this.name = 'SupabaseConfigError';
  }
}

export class SupabaseSchemaError extends Error {
  status = 503;
  code = 'DATABASE_SCHEMA_NOT_INITIALIZED';

  constructor(
    message = 'Aletheia database tables are not initialized in Supabase yet. Execute the SQL migration script in your Supabase SQL Editor.',
  ) {
    super(message);
    this.name = 'SupabaseSchemaError';
  }
}

export function createSupabaseAnonClient(config: ServerConfig): SupabaseClient {
  if (!isSupabaseConfigured(config)) {
    throw new SupabaseConfigError();
  }
  return createClient(config.supabaseUrl, config.supabasePublishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
      flowType: 'implicit',
    },
  });
}

export function createSupabaseUserClient(
  config: ServerConfig,
  accessToken: string,
): SupabaseClient {
  if (!isSupabaseConfigured(config)) {
    throw new SupabaseConfigError();
  }
  return createClient(config.supabaseUrl, config.supabasePublishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
      flowType: 'implicit',
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

export function isMissingSchemaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const rec = err as { code?: unknown; message?: unknown; details?: unknown };
  const code = typeof rec.code === 'string' ? rec.code : '';
  const msg = typeof rec.message === 'string' ? rec.message : '';
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    /does not exist|could not find the table|schema cache/i.test(msg)
  );
}

export function formatSupabaseError(err: unknown): { status: number; code: string; message: string } {
  if (err instanceof SupabaseConfigError) {
    return { status: err.status, code: err.code, message: err.message };
  }
  if (err instanceof SupabaseSchemaError || isMissingSchemaError(err)) {
    return {
      status: 503,
      code: 'DATABASE_SCHEMA_NOT_INITIALIZED',
      message:
        'Aletheia database tables have not been created in Supabase yet. Run the provided SQL migration in your Supabase SQL Editor.',
    };
  }
  if (err && typeof err === 'object') {
    const rec = err as { status?: unknown; code?: unknown; message?: unknown };
    const status = typeof rec.status === 'number' && rec.status >= 400 && rec.status < 600 ? rec.status : 500;
    const rawMsg = typeof rec.message === 'string' ? rec.message : '';

    if (/row-level security|permission denied|violates row-level security/i.test(rawMsg)) {
      return {
        status: 403,
        code: 'RLS_FORBIDDEN',
        message: 'Access denied by database security policy.',
      };
    }
    if (/jwt expired|invalid jwt|invalid claim/i.test(rawMsg)) {
      return {
        status: 401,
        code: 'SESSION_EXPIRED',
        message: 'Your session has expired. Please sign in again.',
      };
    }
    if (/fetch failed|ECONNREFUSED|ENOTFOUND|network/i.test(rawMsg)) {
      return {
        status: 503,
        code: 'SUPABASE_UNREACHABLE',
        message: 'Unable to reach Supabase cloud service. Verify SUPABASE_URL and network connectivity.',
      };
    }
    if (rawMsg) {
      return {
        status,
        code: typeof rec.code === 'string' && rec.code ? rec.code : 'SUPABASE_ERROR',
        message: rawMsg,
      };
    }
  }
  return {
    status: 500,
    code: 'SUPABASE_ERROR',
    message: 'An unexpected cloud database error occurred.',
  };
}
