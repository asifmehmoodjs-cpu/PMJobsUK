import { createClient, type SupabaseClient, type User } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export type AppRole = 'user' | 'employer' | 'support' | 'editor' | 'admin' | 'super_admin';

export interface AuthProfile {
  id: string;
  email: string;
  full_name: string;
  role: AppRole;
  is_suspended: boolean;
}

/**
 * Strict CORS allowlist driven exclusively by the ALLOWED_ORIGINS secret (comma-separated).
 * Never emits "*".
 */
export function buildCorsHeaders(req: Request): { headers: Record<string, string>; originAllowed: boolean } {
  const origin = req.headers.get('origin')?.trim() ?? '';
  const rawAllowed = Deno.env.get('ALLOWED_ORIGINS') ?? '';
  const allowlist = rawAllowed
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (!origin) {
    // Non-browser caller (e.g. curl or server-to-server)
    return {
      headers: {
        'Vary': 'Origin',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      },
      originAllowed: true,
    };
  }

  const normalizedOrigin = origin.replace(/\/+$/, '');
  const originAllowed = allowlist.includes(normalizedOrigin);

  if (!originAllowed) {
    return {
      headers: { 'Vary': 'Origin' },
      originAllowed: false,
    };
  }

  return {
    headers: {
      'Access-Control-Allow-Origin': normalizedOrigin,
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    },
    originAllowed: true,
  };
}

export function handleCorsPreflight(req: Request): Response {
  const { headers, originAllowed } = buildCorsHeaders(req);
  if (!originAllowed) {
    return new Response(JSON.stringify({ error: 'Origin not allowed by CORS policy.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
    });
  }
  return new Response(null, { status: 204, headers });
}

export function jsonResponse(req: Request, body: unknown, status = 200): Response {
  const { headers, originAllowed } = buildCorsHeaders(req);
  if (!originAllowed) {
    return new Response(JSON.stringify({ error: 'Origin not allowed by CORS policy.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
    });
  }
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...headers,
    },
  });
}

export function getServiceSupabase(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Edge Function environment.');
  }
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/**
 * Validates the Authorization Bearer JWT via supabase.auth.getUser(token),
 * loads the caller's role from profiles on the server, and refuses suspended users.
 */
export async function requireAuthenticatedCaller(req: Request): Promise<{
  user: User;
  profile: AuthProfile;
  supabaseAdmin: SupabaseClient;
}> {
  const authHeader = req.headers.get('authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new HttpError(401, 'Missing or malformed Authorization Bearer token.');
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    throw new HttpError(401, 'Bearer token is empty.');
  }

  const supabaseAdmin = getServiceSupabase();
  const { data: userData, error: authErr } = await supabaseAdmin.auth.getUser(token);
  if (authErr || !userData?.user) {
    throw new HttpError(401, 'Invalid or expired authentication token.');
  }

  const { data: profile, error: profErr } = await supabaseAdmin
    .from('profiles')
    .select('id, email, full_name, role, is_suspended')
    .eq('id', userData.user.id)
    .single();

  if (profErr || !profile) {
    throw new HttpError(403, 'Caller profile not found.');
  }

  if (profile.is_suspended) {
    throw new HttpError(403, 'Your account is suspended and cannot perform this action.');
  }

  return {
    user: userData.user,
    profile: profile as AuthProfile,
    supabaseAdmin,
  };
}

export async function requireRole(req: Request, allowedRoles: AppRole[]) {
  const ctx = await requireAuthenticatedCaller(req);
  if (!allowedRoles.includes(ctx.profile.role)) {
    throw new HttpError(403, 'Forbidden: insufficient role permissions.');
  }
  return ctx;
}
