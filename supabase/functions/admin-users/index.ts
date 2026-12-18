import { z } from 'https://esm.sh/zod@3.24.2';
import {
  type AppRole,
  buildCorsHeaders,
  handleCorsPreflight,
  HttpError,
  jsonResponse,
  requireRole,
} from '../_shared/auth.ts';

const RoleSchema = z.enum(['user', 'employer', 'support', 'editor', 'admin', 'super_admin']);

const AdminActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('list'),
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(25),
    search: z.string().max(120).optional().default(''),
  }),
  z.object({
    action: z.literal('get'),
    userId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('suspend'),
    userId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('unsuspend'),
    userId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('change_role'),
    userId: z.string().uuid(),
    role: RoleSchema,
  }),
]);

const ADMIN_ALLOWED_SET_ROLES: AppRole[] = ['user', 'employer', 'support', 'editor'];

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
    const { profile: actor, supabaseAdmin } = await requireRole(req, [
      'support',
      'admin',
      'super_admin',
    ]);

    const rawBody = await req.json().catch(() => null);
    const parsed = AdminActionSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse(
        req,
        { error: 'Invalid request payload.', details: parsed.error.flatten().fieldErrors },
        400
      );
    }

    const input = parsed.data;

    // -------------------------------------------------------------------------
    // LIST USERS (support, admin, super_admin)
    // -------------------------------------------------------------------------
    if (input.action === 'list') {
      const from = (input.page - 1) * input.pageSize;
      const to = from + input.pageSize - 1;
      const term = input.search.trim();

      let query = supabaseAdmin
        .from('profiles')
        .select(
          'id, email, full_name, role, is_suspended, onboarding_completed, current_title, location, work_preference, cv_analyses_this_month, created_at',
          { count: 'exact' }
        )
        .order('created_at', { ascending: false })
        .range(from, to);

      if (term) {
        query = query.ilike('email', `%${term}%`);
      }

      const { data, count, error } = await query;
      if (error) {
        return jsonResponse(req, { error: 'Failed to list users.' }, 500);
      }

      return jsonResponse(req, {
        users: data ?? [],
        total: count ?? 0,
        page: input.page,
        pageSize: input.pageSize,
        actorRole: actor.role,
      });
    }

    // -------------------------------------------------------------------------
    // GET SINGLE USER (support, admin, super_admin)
    // -------------------------------------------------------------------------
    if (input.action === 'get') {
      const { data: target, error } = await supabaseAdmin
        .from('profiles')
        .select(
          'id, email, full_name, role, is_suspended, onboarding_completed, current_title, years_experience, sectors, methodologies, certifications, location, postcode_area, search_radius_miles, work_preference, target_salary_min, target_day_rate_min, cv_analyses_this_month, created_at, updated_at'
        )
        .eq('id', input.userId)
        .single();

      if (error || !target) {
        return jsonResponse(req, { error: 'User not found.' }, 400);
      }

      return jsonResponse(req, { user: target });
    }

    // -------------------------------------------------------------------------
    // MUTATIONS: suspend, unsuspend, change_role (admin & super_admin ONLY)
    // -------------------------------------------------------------------------
    if (actor.role === 'support') {
      return jsonResponse(req, { error: 'Forbidden: support role has read-only user access.' }, 403);
    }

    if (input.userId === actor.id) {
      return jsonResponse(req, { error: 'You cannot suspend yourself or change your own role.' }, 403);
    }

    const { data: targetUser, error: targetErr } = await supabaseAdmin
      .from('profiles')
      .select('id, email, full_name, role, is_suspended')
      .eq('id', input.userId)
      .single();

    if (targetErr || !targetUser) {
      return jsonResponse(req, { error: 'Target user not found.' }, 400);
    }

    // SUSPEND / UNSUSPEND
    if (input.action === 'suspend' || input.action === 'unsuspend') {
      const nextSuspended = input.action === 'suspend';

      if (
        actor.role === 'admin' &&
        (targetUser.role === 'admin' || targetUser.role === 'super_admin')
      ) {
        return jsonResponse(
          req,
          { error: 'Forbidden: only super_admin may suspend or unsuspend admin accounts.' },
          403
        );
      }

      if (targetUser.role === 'super_admin' && nextSuspended) {
        const { count } = await supabaseAdmin
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'super_admin')
          .eq('is_suspended', false);

        if ((count ?? 0) <= 1) {
          return jsonResponse(req, { error: 'Cannot suspend the last active super_admin.' }, 400);
        }
      }

      const { data: updated, error: updErr } = await supabaseAdmin
        .from('profiles')
        .update({ is_suspended: nextSuspended })
        .eq('id', targetUser.id)
        .select('id, email, full_name, role, is_suspended')
        .single();

      if (updErr || !updated) {
        return jsonResponse(req, { error: 'Failed to update suspension status.' }, 500);
      }

      await supabaseAdmin.from('admin_logs').insert({
        actor_id: actor.id,
        actor_email: actor.email,
        actor_role: actor.role,
        action: nextSuspended ? 'user.suspend' : 'user.unsuspend',
        entity_type: 'profile',
        entity_id: targetUser.id,
        summary: `${nextSuspended ? 'Suspended' : 'Unsuspended'} ${targetUser.email}`,
        metadata: { previous_suspended: targetUser.is_suspended, is_suspended: nextSuspended },
      });

      return jsonResponse(req, { user: updated });
    }

    // CHANGE ROLE
    if (input.action === 'change_role') {
      const targetCurrentRole = targetUser.role as AppRole;
      const nextRole = input.role as AppRole;

      // Only super_admin may grant or remove admin/super_admin
      if (actor.role !== 'super_admin') {
        if (
          targetCurrentRole === 'admin' ||
          targetCurrentRole === 'super_admin' ||
          !ADMIN_ALLOWED_SET_ROLES.includes(nextRole)
        ) {
          return jsonResponse(
            req,
            { error: 'Forbidden: only super_admin may grant or revoke admin/super_admin roles.' },
            403
          );
        }
      }

      // Never demote the last super_admin
      if (targetCurrentRole === 'super_admin' && nextRole !== 'super_admin') {
        const { count } = await supabaseAdmin
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'super_admin');

        if ((count ?? 0) <= 1) {
          return jsonResponse(req, { error: 'Cannot demote the last remaining super_admin.' }, 400);
        }
      }

      const { data: updated, error: updErr } = await supabaseAdmin
        .from('profiles')
        .update({ role: nextRole })
        .eq('id', targetUser.id)
        .select('id, email, full_name, role, is_suspended')
        .single();

      if (updErr || !updated) {
        return jsonResponse(req, { error: 'Failed to update user role.' }, 500);
      }

      await supabaseAdmin.from('admin_logs').insert({
        actor_id: actor.id,
        actor_email: actor.email,
        actor_role: actor.role,
        action: 'user.change_role',
        entity_type: 'profile',
        entity_id: targetUser.id,
        summary: `Changed ${targetUser.email} role from ${targetCurrentRole} to ${nextRole}`,
        metadata: { previous_role: targetCurrentRole, new_role: nextRole },
      });

      return jsonResponse(req, { user: updated });
    }

    return jsonResponse(req, { error: 'Unsupported action.' }, 400);
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse(req, { error: err.message }, err.status);
    }
    return jsonResponse(req, { error: 'Internal server error.' }, 500);
  }
});
