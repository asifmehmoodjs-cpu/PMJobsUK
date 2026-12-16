import { getServiceSupabase } from '../_shared/auth.ts';
import { getCorsHeaders, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }

  if (req.method !== 'GET') {
    return jsonResponse(req, { error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseAdmin = getServiceSupabase();
    const { data, error } = await supabaseAdmin
      .from('settings')
      .select('key, value')
      .in('key', ['site_name', 'registration_enabled', 'maintenance_mode']);

    if (error) {
      return jsonResponse(req, {
        site_name: 'PMJobsUK',
        registration_enabled: true,
        maintenance_mode: false,
      });
    }

    const map = new Map<string, unknown>((data || []).map((row) => [row.key, row.value]));

    return jsonResponse(req, {
      site_name: typeof map.get('site_name') === 'string' ? map.get('site_name') : 'PMJobsUK',
      registration_enabled: map.get('registration_enabled') !== false,
      maintenance_mode: map.get('maintenance_mode') === true,
    });
  } catch (err) {
    return jsonResponse(
      req,
      { error: err instanceof Error ? err.message : 'Failed to load public configuration' },
      500
    );
  }
});
