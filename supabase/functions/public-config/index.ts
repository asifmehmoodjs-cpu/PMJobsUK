import { buildCorsHeaders, getServiceSupabase, handleCorsPreflight, jsonResponse } from '../_shared/auth.ts';

const PUBLIC_SETTING_KEYS = ['site_name', 'registration_enabled', 'maintenance_mode'] as const;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return handleCorsPreflight(req);
  }

  const { originAllowed } = buildCorsHeaders(req);
  if (!originAllowed) {
    return jsonResponse(req, { error: 'Origin not allowed.' }, 403);
  }

  if (req.method !== 'GET') {
    return jsonResponse(req, { error: 'Method not allowed. Use GET.' }, 405);
  }

  try {
    const supabaseAdmin = getServiceSupabase();

    // Only select whitelisted public keys and explicitly exclude is_secret rows
    const { data, error } = await supabaseAdmin
      .from('settings')
      .select('key, value')
      .in('key', [...PUBLIC_SETTING_KEYS])
      .eq('is_secret', false);

    if (error) {
      return jsonResponse(req, { error: 'Failed to load public site configuration.' }, 500);
    }

    const values = new Map<string, unknown>((data ?? []).map((row) => [row.key, row.value]));

    return jsonResponse(req, {
      site_name: typeof values.get('site_name') === 'string' ? values.get('site_name') : 'PMJobsUK',
      registration_enabled: values.get('registration_enabled') !== false,
      maintenance_mode: values.get('maintenance_mode') === true,
    });
  } catch {
    return jsonResponse(req, { error: 'Internal server error.' }, 500);
  }
});
