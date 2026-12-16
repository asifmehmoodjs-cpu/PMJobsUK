import {
  buildCorsHeaders,
  getServiceSupabase,
  handleCorsPreflight,
  jsonResponse,
} from '../_shared/auth.ts';
import { verifyCronSecret } from '../_shared/crypto.ts';
import {
  ingestSingleSource,
  type JobSourceRow,
  type KeywordRuleRow,
} from '../_shared/job-ingestion.ts';

function isSourceDue(source: JobSourceRow): boolean {
  if (!source.is_enabled || source.schedule === 'manual' || source.adapter_type === 'manual') {
    return false;
  }
  if (!source.last_run_at) return true;
  const elapsedMinutes = (Date.now() - new Date(source.last_run_at).getTime()) / 60000;
  if (source.schedule === 'hourly') return elapsedMinutes >= 55;
  if (source.schedule === '3-hourly') return elapsedMinutes >= 170;
  return elapsedMinutes >= 23 * 60;
}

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

    // Auto-expire jobs past expires_at
    await supabaseAdmin
      .from('jobs')
      .update({ is_active: false, posting_status: 'closed' })
      .eq('is_active', true)
      .lt('expires_at', nowIso);

    const [{ data: sources }, { data: rules }] = await Promise.all([
      supabaseAdmin
        .from('job_sources')
        .select('*')
        .eq('is_enabled', true)
        .order('last_run_at', { ascending: true, nullsFirst: true }),
      supabaseAdmin
        .from('keyword_rules')
        .select('rule_type, pattern, is_regex, is_active')
        .eq('is_active', true),
    ]);

    const dueSources = ((sources as JobSourceRow[]) || []).filter(isSourceDue).slice(0, 3);
    const activeRules = (rules as KeywordRuleRow[]) || [];
    const results: Array<Record<string, unknown>> = [];

    for (const src of dueSources) {
      const summary = await ingestSingleSource(supabaseAdmin, src, activeRules);
      results.push({ source: src.slug, ...summary });
    }

    return jsonResponse(req, {
      ok: true,
      processedSources: results.length,
      results,
    });
  } catch (err) {
    return jsonResponse(
      req,
      { error: err instanceof Error ? err.message : 'Job ingestion run failed.' },
      500
    );
  }
});
