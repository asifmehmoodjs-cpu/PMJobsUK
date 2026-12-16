import { requireAdminRole, type AppRole } from '../_shared/auth.ts';
import { getCorsHeaders, jsonResponse } from '../_shared/cors.ts';

const VALID_ROLES: AppRole[] = ['user', 'support', 'editor', 'admin', 'super_admin'];

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }

  try {
    // Every request checks profiles.role server-side
    const { profile: actor, supabaseAdmin } = await requireAdminRole(req, [
      'support',
      'editor',
      'admin',
      'super_admin',
    ]);

    if (req.method === 'GET') {
      const url = new URL(req.url);
      const q = (url.searchParams.get('q') || '').trim();

      let query = supabaseAdmin
        .from('profiles')
        .select(
          'id, email, full_name, role, is_suspended, onboarding_completed, current_title, location, work_preference, cv_analyses_this_month, created_at'
        )
        .order('created_at', { ascending: false })
        .limit(100);

      if (q) {
        query = query.or(`email.ilike.%${q}%,full_name.ilike.%${q}%,current_title.ilike.%${q}%`);
      }

      const { data, error } = await query;
      if (error) {
        return jsonResponse(req, { error: error.message }, 500);
      }

      return jsonResponse(req, { users: data || [], actorRole: actor.role });
    }

    if (req.method === 'PATCH') {
      if (actor.role !== 'admin' && actor.role !== 'super_admin') {
        return jsonResponse(req, { error: 'Only admin or super_admin may modify user status or roles.' }, 403);
      }

      const body = await req.json().catch(() => ({}));
      const targetUserId = String(body?.userId || '').trim();
      if (!targetUserId) {
        return jsonResponse(req, { error: 'userId is required.' }, 400);
      }

      const updates: Record<string, unknown> = {};
      const actions: string[] = [];

      if (typeof body.is_suspended === 'boolean') {
        if (targetUserId === actor.id && body.is_suspended) {
          return jsonResponse(req, { error: 'You cannot suspend your own account.' }, 400);
        }
        updates.is_suspended = body.is_suspended;
        actions.push(body.is_suspended ? 'user.suspend' : 'user.unsuspend');
      }

      if (typeof body.role === 'string') {
        if (actor.role !== 'super_admin') {
          return jsonResponse(req, { error: 'Only super_admin can change user roles.' }, 403);
        }
        if (!VALID_ROLES.includes(body.role as AppRole)) {
          return jsonResponse(req, { error: 'Invalid role specified.' }, 400);
        }
        if (targetUserId === actor.id && body.role !== 'super_admin') {
          return jsonResponse(req, { error: 'Cannot demote your own super_admin account.' }, 400);
        }
        updates.role = body.role;
        actions.push(`user.role:${body.role}`);
      }

      if (Object.keys(updates).length === 0) {
        return jsonResponse(req, { error: 'No valid update fields provided.' }, 400);
      }

      const { data: updated, error: updateErr } = await supabaseAdmin
        .from('profiles')
        .update(updates)
        .eq('id', targetUserId)
        .select('id, email, full_name, role, is_suspended')
        .single();

      if (updateErr) {
        return jsonResponse(req, { error: updateErr.message }, 500);
      }

      await supabaseAdmin.from('admin_logs').insert({
        actor_id: actor.id,
        actor_email: actor.email,
        actor_role: actor.role,
        action: actions.join(','),
        entity_type: 'profile',
        entity_id: targetUserId,
        summary: `Updated ${updated.email}: ${actions.join(', ')}`,
        metadata: updates,
      });

      return jsonResponse(req, { user: updated });
    }

    return jsonResponse(req, { error: 'Method not allowed' }, 405);
  } catch (err) {
    if (err instanceof Response) {
      const body = await err.text();
      return new Response(body, {
        status: err.status,
        headers: { 'Content-Type': 'application/json', ...getCorsHeaders(req) },
      });
    }
    return jsonResponse(req, { error: 'Admin user operation failed.' }, 500);
  }
});
