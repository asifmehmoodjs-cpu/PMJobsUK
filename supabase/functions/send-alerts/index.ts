import {
  buildCorsHeaders,
  getServiceSupabase,
  handleCorsPreflight,
  jsonResponse,
} from '../_shared/auth.ts';
import { verifyCronSecret } from '../_shared/crypto.ts';
import { escapeHtml, sendTemplatedEmail } from '../_shared/email.ts';

interface AlertRow {
  id: string;
  user_id: string;
  name: string;
  keywords: string;
  location: string;
  job_type: string;
  remote_type: string;
  min_salary: number | null;
  min_day_rate: number | null;
  frequency: 'instant' | 'daily' | 'weekly';
  unsubscribe_token: string;
  last_sent_at: string | null;
  profiles?: { email: string; full_name: string; is_suspended: boolean } | null;
}

interface JobRow {
  id: string;
  title: string;
  slug: string;
  company: string;
  location: string;
  region: string;
  job_type: string;
  remote_type: string;
  salary_min: number | null;
  salary_max: number | null;
  day_rate_min: number | null;
  day_rate_max: number | null;
  description: string;
  posted_at: string;
}

function isAlertDue(alert: AlertRow): boolean {
  if (!alert.last_sent_at) return true;
  const elapsedMins = (Date.now() - new Date(alert.last_sent_at).getTime()) / 60000;
  if (alert.frequency === 'instant') return elapsedMins >= 25;
  if (alert.frequency === 'daily') return elapsedMins >= 23 * 60;
  return elapsedMins >= 6.9 * 24 * 60;
}

function jobMatchesAlert(job: JobRow, alert: AlertRow): boolean {
  if (alert.job_type && alert.job_type !== 'all' && job.job_type !== alert.job_type) return false;
  if (alert.remote_type && alert.remote_type !== 'all' && job.remote_type !== alert.remote_type) return false;

  if (alert.location?.trim()) {
    const locQ = alert.location.trim().toLowerCase();
    const jobLoc = `${job.location} ${job.region}`.toLowerCase();
    if (!jobLoc.includes(locQ)) return false;
  }

  if (alert.min_salary && alert.min_salary > 0) {
    const cap = job.salary_max ?? job.salary_min ?? 0;
    if (cap > 0 && cap < alert.min_salary) return false;
    if (cap === 0 && job.job_type === 'perm') return false;
  }

  if (alert.min_day_rate && alert.min_day_rate > 0) {
    const rate = job.day_rate_max ?? job.day_rate_min ?? 0;
    if (rate > 0 && rate < alert.min_day_rate) return false;
    if (rate === 0 && job.job_type === 'contract') return false;
  }

  const kwTerms = alert.keywords
    .split(/[\s,]+/)
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length >= 2);
  if (kwTerms.length > 0) {
    const haystack = `${job.title} ${job.company} ${job.description}`.toLowerCase();
    const anyHit = kwTerms.some((term) => haystack.includes(term));
    if (!anyHit) return false;
  }

  return true;
}

function formatCompensation(job: JobRow): string {
  if (job.day_rate_min || job.day_rate_max) {
    if (job.day_rate_min && job.day_rate_max) return `£${job.day_rate_min}–£${job.day_rate_max}/day`;
    return `£${job.day_rate_max || job.day_rate_min}/day`;
  }
  if (job.salary_min || job.salary_max) {
    if (job.salary_min && job.salary_max) {
      return `£${job.salary_min.toLocaleString('en-GB')}–£${job.salary_max.toLocaleString('en-GB')}`;
    }
    return `£${(job.salary_max || job.salary_min || 0).toLocaleString('en-GB')}`;
  }
  return 'Competitive GBP';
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
    const sevenDaysAgo = new Date(Date.now() - 7 * 86400_000).toISOString();
    const siteUrl = (Deno.env.get('SITE_URL') ?? 'https://pmjobsuk.co.uk').replace(/\/+$/, '');

    const [{ data: alerts, error: alertsErr }, { data: jobs, error: jobsErr }] = await Promise.all([
      supabaseAdmin
        .from('job_alerts')
        .select('*, profiles(email, full_name, is_suspended)')
        .eq('is_active', true)
        .limit(300),
      supabaseAdmin
        .from('jobs')
        .select('id, title, slug, company, location, region, job_type, remote_type, salary_min, salary_max, day_rate_min, day_rate_max, description, posted_at')
        .eq('is_active', true)
        .eq('posting_status', 'published')
        .gt('expires_at', nowIso)
        .gte('posted_at', sevenDaysAgo)
        .order('posted_at', { ascending: false })
        .limit(150),
    ]);

    if (alertsErr || jobsErr) {
      return jsonResponse(req, { error: 'Failed to load alerts or active jobs.' }, 500);
    }

    const activeJobs = (jobs as JobRow[]) || [];
    const dueAlerts = ((alerts as unknown as AlertRow[]) || []).filter(
      (a) => a.profiles?.email && !a.profiles.is_suspended && isAlertDue(a)
    );

    let emailsSent = 0;
    let jobsLogged = 0;
    let failed = 0;

    for (const alert of dueAlerts) {
      const candidateMatches = activeJobs.filter((j) => jobMatchesAlert(j, alert));
      if (candidateMatches.length === 0) continue;

      const { data: existingLogs } = await supabaseAdmin
        .from('alert_logs')
        .select('job_id')
        .eq('alert_id', alert.id)
        .in(
          'job_id',
          candidateMatches.map((j) => j.id)
        );

      const alreadySentIds = new Set((existingLogs ?? []).map((l) => l.job_id));
      const freshJobs = candidateMatches.filter((j) => !alreadySentIds.has(j.id)).slice(0, 10);
      if (freshJobs.length === 0) continue;

      const recipientEmail = alert.profiles!.email;
      const unsubscribeUrl = `${siteUrl}/alert-unsubscribe?token=${encodeURIComponent(alert.unsubscribe_token)}`;

      const jobsHtml = freshJobs
        .map((j) => {
          const url = `${siteUrl}/jobs/${encodeURIComponent(j.slug)}`;
          return `<div style="padding:12px 0;border-bottom:1px solid #e2e8f0;"><a href="${escapeHtml(url)}" style="font-size:15px;font-weight:700;color:#1e3a8a;text-decoration:none;">${escapeHtml(j.title)}</a><p style="margin:4px 0 0;font-size:13px;color:#475569;">${escapeHtml(j.company)} · ${escapeHtml(j.location)} · ${escapeHtml(formatCompensation(j))}</p></div>`;
        })
        .join('');

      const jobsText = freshJobs
        .map((j) => `- ${j.title} (${j.company}, ${j.location}, ${formatCompensation(j)}): ${siteUrl}/jobs/${j.slug}`)
        .join('\n');

      const sendResult = await sendTemplatedEmail(supabaseAdmin, {
        to: recipientEmail,
        templateKey: 'alert_digest',
        variables: {
          candidate_name: alert.profiles?.full_name || 'there',
          alert_name: alert.name,
          job_count: String(freshJobs.length),
          jobs_html: jobsHtml,
          jobs_text: jobsText,
          unsubscribe_url: unsubscribeUrl,
        },
        rawHtmlKeys: ['jobs_html'],
      });

      const status: 'sent' | 'failed' | 'skipped' = sendResult.sent
        ? 'sent'
        : sendResult.error
        ? 'failed'
        : 'skipped';

      if (sendResult.sent) {
        emailsSent++;
      } else if (status === 'failed') {
        failed++;
      }

      if (status !== 'skipped') {
        const logRows = freshJobs.map((j) => ({
          alert_id: alert.id,
          user_id: alert.user_id,
          job_id: j.id,
          email_to: recipientEmail,
          status,
        }));
        await supabaseAdmin.from('alert_logs').upsert(logRows, { onConflict: 'alert_id,job_id' });
        jobsLogged += logRows.length;
      }

      if (sendResult.sent) {
        await supabaseAdmin
          .from('job_alerts')
          .update({ last_sent_at: new Date().toISOString() })
          .eq('id', alert.id);
      }
    }

    return jsonResponse(req, {
      ok: true,
      dueAlerts: dueAlerts.length,
      emailsSent,
      jobsLogged,
      failed,
    });
  } catch (err) {
    return jsonResponse(
      req,
      { error: err instanceof Error ? err.message : 'Alert digest run failed.' },
      500
    );
  }
});
