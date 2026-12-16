import { createClient, type SupabaseClient, type User } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export type AppRole = 'user' | 'support' | 'editor' | 'admin' | 'super_admin';

export interface AuthProfile {
  id: string;
  email: string;
  full_name: string;
  role: AppRole;
  is_suspended: boolean;
}

export function getServiceSupabase(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Edge Function secrets.');
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function requireAuthenticatedUser(req: Request): Promise<{
  user: User;
  profile: AuthProfile;
  supabaseAdmin: SupabaseClient;
}> {
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new Response(JSON.stringify({ error: 'Authentication required.' }), { status: 401 });
  }

  const jwt = authHeader.slice('Bearer '.length).trim();
  if (!jwt) {
    throw new Response(JSON.stringify({ error: 'Missing bearer token.' }), { status: 401 });
  }

  const supabaseAdmin = getServiceSupabase();
  const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(jwt);
  if (userErr || !userData?.user) {
    throw new Response(JSON.stringify({ error: 'Invalid or expired session.' }), { status: 401 });
  }

  const { data: profile, error: profErr } = await supabaseAdmin
    .from('profiles')
    .select('id, email, full_name, role, is_suspended')
    .eq('id', userData.user.id)
    .single();

  if (profErr || !profile) {
    throw new Response(JSON.stringify({ error: 'User profile not found.' }), { status: 404 });
  }

  if (profile.is_suspended) {
    throw new Response(JSON.stringify({ error: 'This account has been suspended.' }), { status: 403 });
  }

  return {
    user: userData.user,
    profile: profile as AuthProfile,
    supabaseAdmin,
  };
}

export async function requireAdminRole(
  req: Request,
  allowedRoles: AppRole[] = ['support', 'editor', 'admin', 'super_admin']
) {
  const ctx = await requireAuthenticatedUser(req);
  if (!allowedRoles.includes(ctx.profile.role)) {
    throw new Response(JSON.stringify({ error: 'Forbidden: insufficient role permissions.' }), {
      status: 403,
    });
  }
  return ctx;
}
