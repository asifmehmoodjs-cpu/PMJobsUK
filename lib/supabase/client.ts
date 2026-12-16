import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let browserClient: SupabaseClient | null = null;

export function getPublicSupabaseConfig(): { url: string; anonKey: string } {
  const url =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) || '';

  const anonKey =
    (typeof import.meta !== 'undefined' &&
      (import.meta.env?.VITE_SUPABASE_ANON_KEY || import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY)) ||
    '';

  return { url: url.trim(), anonKey: anonKey.trim() };
}

export function isSupabaseClientConfigured(): boolean {
  const { url, anonKey } = getPublicSupabaseConfig();
  return Boolean(url && anonKey);
}

export function getSiteUrl(): string {
  const envUrl = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_SITE_URL : '';
  if (envUrl && envUrl.trim()) return envUrl.trim().replace(/\/+$/, '');
  if (typeof window !== 'undefined') return window.location.origin;
  return 'http://localhost:3000';
}

/**
 * Browser/publishable Supabase client (RLS enforced).
 * Has NO access to api_credentials, settings, or privileged mutations.
 */
export function getSupabaseBrowserClient(): SupabaseClient {
  if (browserClient) return browserClient;

  const { url, anonKey } = getPublicSupabaseConfig();
  if (!url || !anonKey) {
    throw new Error(
      'Supabase client is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
    );
  }

  browserClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return browserClient;
}

/**
 * Calls a deployed Supabase Edge Function with the active user's Bearer JWT.
 */
export async function callEdgeFunction<T = unknown>(
  functionName: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    query?: Record<string, string>;
    accessToken?: string;
    skipAuth?: boolean;
  } = {}
): Promise<{ data: T | null; error: string | null; status: number }> {
  const { url, anonKey } = getPublicSupabaseConfig();
  if (!url || !anonKey) {
    return { data: null, error: 'Supabase environment variables are not configured.', status: 503 };
  }

  try {
    let token = options.accessToken;
    if (!token && !options.skipAuth) {
      const client = getSupabaseBrowserClient();
      const { data } = await client.auth.getSession();
      token = data.session?.access_token;
    }

    const endpoint = new URL(`${url.replace(/\/+$/, '')}/functions/v1/${functionName}`);
    if (options.query) {
      for (const [k, v] of Object.entries(options.query)) {
        endpoint.searchParams.set(k, v);
      }
    }

    const headers: Record<string, string> = {
      apikey: anonKey,
      'Content-Type': 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(endpoint.toString(), {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }

    if (!res.ok) {
      let errMsg = `Edge Function ${functionName} returned HTTP ${res.status}`;
      if (parsed !== null && typeof parsed === 'object' && 'error' in parsed) {
        const rawErr = (parsed as { error?: unknown }).error;
        if (typeof rawErr === 'string' && rawErr.trim()) {
          errMsg = rawErr;
        }
      }
      return { data: null, error: errMsg, status: res.status };
    }

    return { data: parsed as T, error: null, status: res.status };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : `Unable to reach Edge Function ${functionName}.`;
    return { data: null, error: message, status: 0 };
  }
}
