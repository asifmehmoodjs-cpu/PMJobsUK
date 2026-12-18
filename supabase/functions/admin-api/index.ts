import { z } from 'https://esm.sh/zod@3.24.2';
import {
  buildCorsHeaders,
  handleCorsPreflight,
  HttpError,
  jsonResponse,
  requireRole,
} from '../_shared/auth.ts';
import {
  handleDashboardKpis,
  handleEmployersAction,
  handleJobsAction,
} from '../_shared/admin-jobs-employers.ts';
import { handleCandidatesAction } from '../_shared/admin-candidates.ts';
import { handleSystemAction } from '../_shared/admin-system.ts';

const JOBS_ACTIONS = new Set([
  'list_jobs',
  'save_job',
  'bulk_job_action',
  'moderate_job',
  'import_jobs_csv',
  'list_reported_jobs',
  'resolve_reported_job',
]);

const EMPLOYER_ACTIONS = new Set([
  'list_employers',
  'get_employer_detail',
  'moderate_employer',
  'update_employer_settings',
  'create_employer_manual',
]);

const CANDIDATE_ACTIONS = new Set([
  'list_candidates',
  'get_candidate_detail',
  'save_candidate',
  'bulk_candidate_action',
  'export_candidates_csv',
  'csv_import_candidates',
  'bulk_cv_upload_url',
  'list_cv_review_queue',
  'approve_parsed_candidate',
  'admin_submit_to_job',
  'send_candidate_email',
  'export_candidate_json',
  'erase_candidate',
  'list_data_protection',
]);

const SYSTEM_ACTIONS = new Set([
  'list_applications',
  'list_keyword_rules',
  'save_keyword_rule',
  'delete_keyword_rule',
  'get_email_config',
  'save_email_template',
  'save_smtp_settings',
  'send_test_email',
  'get_ai_settings',
  'save_ai_settings',
  'test_ai_connection',
  'get_platform_settings',
  'save_platform_settings',
  'get_system_health',
  'list_admin_logs',
]);

const RouterSchema = z.object({
  action: z.string().min(1).max(80),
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
    const { profile: actor, supabaseAdmin } = await requireRole(req, [
      'support',
      'editor',
      'admin',
      'super_admin',
    ]);

    const rawBody = await req.json().catch(() => null);
    const base = RouterSchema.safeParse(rawBody);
    if (!base.success || typeof rawBody !== 'object' || rawBody === null) {
      return jsonResponse(req, { error: 'Missing or invalid admin action.' }, 400);
    }

    const payload = rawBody as Record<string, unknown>;
    const action = base.data.action;

    if (action === 'dashboard_kpis') {
      const result = await handleDashboardKpis(supabaseAdmin, actor);
      return jsonResponse(req, result);
    }

    if (JOBS_ACTIONS.has(action)) {
      const result = await handleJobsAction(supabaseAdmin, actor, action, payload);
      return jsonResponse(req, result);
    }

    if (EMPLOYER_ACTIONS.has(action)) {
      const result = await handleEmployersAction(supabaseAdmin, actor, action, payload);
      return jsonResponse(req, result);
    }

    if (CANDIDATE_ACTIONS.has(action)) {
      const result = await handleCandidatesAction(supabaseAdmin, actor, action, payload);
      return jsonResponse(req, result);
    }

    if (SYSTEM_ACTIONS.has(action)) {
      const result = await handleSystemAction(supabaseAdmin, actor, action, payload);
      return jsonResponse(req, result);
    }

    return jsonResponse(req, { error: `Unknown admin action: ${action}` }, 400);
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse(req, { error: err.message }, err.status);
    }
    const message = err instanceof Error ? err.message : 'Internal server error.';
    return jsonResponse(req, { error: message }, 500);
  }
});
