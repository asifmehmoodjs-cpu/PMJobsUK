import {
  buildCorsHeaders,
  getServiceSupabase,
  handleCorsPreflight,
  jsonResponse,
} from '../_shared/auth.ts';
import { verifyCronSecret } from '../_shared/crypto.ts';
import { getSettingNumber } from '../_shared/email.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  const { originAllowed } = buildCorsHeaders(req);
  if (!originAllowed) return jsonResponse(req, { error: 'Origin not allowed.' }, 403);
  if (req.method !== 'POST') return jsonResponse(req, { error: 'Method not allowed.' }, 405);

  if (!verifyCronSecret(req)) {
    return jsonResponse(req, { error: 'Unauthorized: invalid CRON_SECRET.' }, 401);
  }

  try {
    const supabaseAdmin = getServiceSupabase();
    const nowIso = new Date().toISOString();

    const [cvRetentionDays, appRetentionMonths] = await Promise.all([
      getSettingNumber(supabaseAdmin, 'cv_retention_days', 365),
      getSettingNumber(supabaseAdmin, 'application_retention_months', 12),
    ]);

    // 1. Expire active jobs past expires_at
    const { data: expiredJobs } = await supabaseAdmin
      .from('jobs')
      .update({ is_active: false, posting_status: 'closed' })
      .eq('is_active', true)
      .lt('expires_at', nowIso)
      .select('id');

    // 2. Delete expired CVs (past expires_at OR older than cv_retention_days)
    const cvCutoffIso = new Date(Date.now() - cvRetentionDays * 86400_000).toISOString();
    const { data: expiredCvs } = await supabaseAdmin
      .from('cvs')
      .select('id, storage_path')
      .or(`expires_at.lt.${nowIso},created_at.lt.${cvCutoffIso}`)
      .limit(200);

    let cvsDeleted = 0;
    if (expiredCvs && expiredCvs.length > 0) {
      const storagePaths = expiredCvs
        .map((c) => c.storage_path)
        .filter((p): p is string => typeof p === 'string' && p.length > 0);
      if (storagePaths.length > 0) {
        await supabaseAdmin.storage.from('cvs').remove(storagePaths);
      }
      const cvIds = expiredCvs.map((c) => c.id);
      await supabaseAdmin.from('cvs').delete().in('id', cvIds);
      cvsDeleted = cvIds.length;
    }

    // 3. Enforce application_retention_months on old applications
    const appCutoffDate = new Date();
    appCutoffDate.setMonth(appCutoffDate.getMonth() - appRetentionMonths);
    const { data: removedApps } = await supabaseAdmin
      .from('job_applications')
      .delete()
      .lt('created_at', appCutoffDate.toISOString())
      .select('id');

    // 4. Purge old rate_limits (> 7 days) and fetch_logs (> 30 days)
    const rateCutoffIso = new Date(Date.now() - 7 * 86400_000).toISOString();
    const logCutoffIso = new Date(Date.now() - 30 * 86400_000).toISOString();

    await Promise.all([
      supabaseAdmin.from('rate_limits').delete().lt('window_start', rateCutoffIso),
      supabaseAdmin.from('fetch_logs').delete().lt('created_at', logCutoffIso),
    ]);

    const summary = {
      jobsExpired: (expiredJobs ?? []).length,
      cvsDeleted,
      applicationsPurged: (removedApps ?? []).length,
      cvRetentionDays,
      appRetentionMonths,
    };

    await supabaseAdmin.from('admin_logs').insert({
      actor_id: null,
      actor_email: 'system@pmjobsuk',
      actor_role: 'system',
      action: 'system.cleanup',
      entity_type: 'system',
      entity_id: '',
      summary: `Cleanup: expired ${summary.jobsExpired} jobs, removed ${summary.cvsDeleted} CVs, purged ${summary.applicationsPurged} applications.`,
      metadata: summary,
    });

    return jsonResponse(req, { ok: true, ...summary });
  } catch (err) {
    return jsonResponse(
      req,
      { error: err instanceof Error ? err.message : 'Cleanup run failed.' },
      500
    );
  }
});
