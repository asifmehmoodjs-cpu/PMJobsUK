import { requireAuthenticatedUser } from '../_shared/auth.ts';
import { getCorsHeaders, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }

  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Method not allowed' }, 405);
  }

  try {
    const { user, supabaseAdmin } = await requireAuthenticatedUser(req);
    const body = await req.json().catch(() => ({}));

    if (body?.confirmation !== 'DELETE MY ACCOUNT') {
      return jsonResponse(req, { error: 'Confirmation phrase "DELETE MY ACCOUNT" is required.' }, 400);
    }

    // Purge any uploaded CV binaries under {user.id}/ in private 'cvs' storage bucket
    const { data: files } = await supabaseAdmin.storage.from('cvs').list(user.id, { limit: 100 });
    if (files && files.length > 0) {
      const paths = files.map((f) => `${user.id}/${f.name}`);
      await supabaseAdmin.storage.from('cvs').remove(paths);
    }

    // Delete auth user (cascades profiles & all personal records via ON DELETE CASCADE)
    const { error: deleteErr } = await supabaseAdmin.auth.admin.deleteUser(user.id);
    if (deleteErr) {
      return jsonResponse(req, { error: deleteErr.message }, 500);
    }

    return jsonResponse(req, { deleted: true, message: 'Account and all associated personal data deleted.' });
  } catch (err) {
    if (err instanceof Response) {
      const body = await err.text();
      return new Response(body, {
        status: err.status,
        headers: { 'Content-Type': 'application/json', ...getCorsHeaders(req) },
      });
    }
    return jsonResponse(req, { error: 'Failed to delete account.' }, 500);
  }
});
