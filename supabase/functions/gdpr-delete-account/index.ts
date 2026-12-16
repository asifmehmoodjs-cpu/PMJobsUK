import { z } from 'https://esm.sh/zod@3.24.2';
import {
  buildCorsHeaders,
  handleCorsPreflight,
  HttpError,
  jsonResponse,
  requireAuthenticatedCaller,
} from '../_shared/auth.ts';

const DeleteBodySchema = z.object({
  confirm: z.literal('DELETE'),
});

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return handleCorsPreflight(req);
  }

  const { originAllowed } = buildCorsHeaders(req);
  if (!originAllowed) {
    return jsonResponse(req, { error: 'Origin not allowed.' }, 403);
  }

  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Method not allowed. Use POST.' }, 405);
  }

  try {
    const { user, supabaseAdmin } = await requireAuthenticatedCaller(req);

    const rawBody = await req.json().catch(() => null);
    const parsed = DeleteBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse(req, { error: 'Request body must be { "confirm": "DELETE" }.' }, 400);
    }

    // Prevent deleting the last remaining super_admin account
    const { data: callerProfile } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (callerProfile?.role === 'super_admin') {
      const { count } = await supabaseAdmin
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'super_admin');

      if ((count ?? 0) <= 1) {
        return jsonResponse(req, { error: 'Cannot delete the last remaining super_admin account.' }, 400);
      }
    }

    // Delete all CV objects inside the caller's private folder cvs/{user.id}/
    let offset = 0;
    const batchSize = 100;
    while (true) {
      const { data: files, error: listErr } = await supabaseAdmin.storage
        .from('cvs')
        .list(user.id, { limit: batchSize, offset });

      if (listErr) {
        return jsonResponse(req, { error: 'Failed to list CV storage files prior to deletion.' }, 500);
      }
      if (!files || files.length === 0) break;

      const paths = files.map((f) => `${user.id}/${f.name}`);
      const { error: removeErr } = await supabaseAdmin.storage.from('cvs').remove(paths);
      if (removeErr) {
        return jsonResponse(req, { error: 'Failed to remove CV storage files.' }, 500);
      }

      if (files.length < batchSize) break;
      offset += batchSize;
    }

    // Delete auth user (cascade removes profiles and user-owned table rows)
    const { error: deleteErr } = await supabaseAdmin.auth.admin.deleteUser(user.id);
    if (deleteErr) {
      return jsonResponse(req, { error: 'Failed to delete user account.' }, 500);
    }

    // Write audit row with NO personal data beyond user id
    await supabaseAdmin.from('admin_logs').insert({
      actor_id: null,
      actor_email: 'deleted-user',
      actor_role: 'user',
      action: 'account_deleted',
      entity_type: 'profile',
      entity_id: user.id,
      summary: `Account ${user.id} deleted via GDPR self-service`,
      metadata: { user_id: user.id },
    });

    return jsonResponse(req, { deleted: true, user_id: user.id });
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse(req, { error: err.message }, err.status);
    }
    return jsonResponse(req, { error: 'Internal server error.' }, 500);
  }
});
