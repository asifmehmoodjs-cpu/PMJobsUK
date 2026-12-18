import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { z } from 'https://esm.sh/zod@3.24.2';
import { type AuthProfile, HttpError } from './auth.ts';
import { sendTemplatedEmail } from './email.ts';
import { computeJobDedupeHash, makeEmployerSlug, makeJobSlug, writeAdminLog } from './admin-helpers.ts';

function assertRole(actor: AuthProfile, allowed: AuthProfile['role'][]) {
  if (!allowed.includes(actor.role)) {
    throw new HttpError(403, 'Forbidden: insufficient role permissions for this action.');
  }
}

export const AdminJobSaveSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(3).max(160),
  company: z.string().trim().min(2).max(140),
  location: z.string().trim().min(2).max(120),
  region: z.string().trim().min(2).max(80).default('UK Remote'),
  postcode_area: z.string().trim().max(12).optional().default(''),
  remote_type: z.enum(['onsite', 'hybrid', 'remote']).default('hybrid'),
  job_type: z.enum(['perm', 'contract', 'temp', 'fixed-term']).default('perm'),
  salary_min: z.number().int().nonnegative().nullable().optional(),
  salary_max: z.number().int().nonnegative().nullable().optional(),
  day_rate_min: z.number().int().nonnegative().nullable().optional(),
  day_rate_max: z.number().int().nonnegative().nullable().optional(),
  ir35_status: z.enum(['inside', 'outside', 'both', 'unknown']).default('unknown'),
  sector: z.string().trim().min(2).max(80).default('Technology & SaaS'),
  methodology_tags: z.array(z.string().max(50)).max(15).default([]),
  description: z.string().trim().min(20).max(4500),
  apply_method: z.enum(['external_url', 'on_platform']).default('on_platform'),
  apply_url: z.string().trim().max(500).optional().default(''),
  application_deadline: z.string().nullable().optional(),
  screening_questions: z.array(z.string().trim().min(3).max(260)).max(3).default([]),
  posting_status: z.enum(['draft', 'pending_review', 'published', 'paused', 'closed', 'rejected']).default('published'),
  is_active: z.boolean().default(true),
  is_featured: z.boolean().default(false),
  employer_id: z.string().uuid().nullable().optional(),
  expires_days: z.number().int().min(1).max(120).default(30),
});

export async function handleDashboardKpis(supabaseAdmin: SupabaseClient, actor: AuthProfile) {
  assertRole(actor, ['support', 'editor', 'admin', 'super_admin']);

  const now = new Date();
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 86400 * 1000).toISOString();
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 86400 * 1000).toISOString();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400 * 1000).toISOString();

  const [
    usersRes,
    newUsersRes,
    candidatesRes,
    activeJobsRes,
    jobsTodayRes,
    pendingJobsRes,
    pendingEmployersRes,
    appsWeekRes,
    alertsWeekRes,
    cvParsesRes,
    cvNeedsReviewRes,
    aiAnalysesRes,
    openReportsRes,
    recentJobsRows,
    recentAppsRows,
    recentUsersRows,
    jobsStatusRows,
  ] = await Promise.all([
    supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }),
    supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }).gte('created_at', sevenDaysAgo),
    supabaseAdmin.from('candidates').select('id', { count: 'exact', head: true }),
    supabaseAdmin
      .from('jobs')
      .select('id', { count: 'exact', head: true })
      .eq('is_active', true)
      .eq('posting_status', 'published')
      .gt('expires_at', now.toISOString()),
    supabaseAdmin.from('jobs').select('id', { count: 'exact', head: true }).gte('created_at', todayStart),
    supabaseAdmin.from('jobs').select('id', { count: 'exact', head: true }).eq('posting_status', 'pending_review'),
    supabaseAdmin.from('employers').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    supabaseAdmin.from('job_applications').select('id', { count: 'exact', head: true }).gte('created_at', sevenDaysAgo),
    supabaseAdmin.from('alert_logs').select('id', { count: 'exact', head: true }).gte('sent_at', sevenDaysAgo),
    supabaseAdmin.from('cvs').select('id', { count: 'exact', head: true }).eq('parse_status', 'parsed').eq('is_deleted', false),
    supabaseAdmin
      .from('cvs')
      .select('id', { count: 'exact', head: true })
      .eq('is_deleted', false)
      .or('parse_status.in.(needs_ocr,failed),and(parse_status.eq.parsed,parse_confidence.lt.0.75)'),
    supabaseAdmin.from('cv_analyses').select('id', { count: 'exact', head: true }).gte('created_at', thirtyDaysAgo),
    supabaseAdmin.from('reported_jobs').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    supabaseAdmin.from('jobs').select('created_at').gte('created_at', fourteenDaysAgo).limit(2000),
    supabaseAdmin.from('job_applications').select('created_at').gte('created_at', fourteenDaysAgo).limit(2000),
    supabaseAdmin.from('profiles').select('created_at').gte('created_at', fourteenDaysAgo).limit(2000),
    supabaseAdmin.from('jobs').select('posting_status').limit(3000),
  ]);

  // Build 14-day daily chart buckets
  const buckets = new Map<string, { date: string; jobsAdded: number; applications: number; signups: number }>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400 * 1000);
    const key = d.toISOString().slice(0, 10);
    buckets.set(key, { date: key, jobsAdded: 0, applications: 0, signups: 0 });
  }

  for (const r of recentJobsRows.data ?? []) {
    const k = String(r.created_at).slice(0, 10);
    const b = buckets.get(k);
    if (b) b.jobsAdded++;
  }
  for (const r of recentAppsRows.data ?? []) {
    const k = String(r.created_at).slice(0, 10);
    const b = buckets.get(k);
    if (b) b.applications++;
  }
  for (const r of recentUsersRows.data ?? []) {
    const k = String(r.created_at).slice(0, 10);
    const b = buckets.get(k);
    if (b) b.signups++;
  }

  const statusCounts: Record<string, number> = {};
  for (const j of jobsStatusRows.data ?? []) {
    const st = String(j.posting_status || 'published');
    statusCounts[st] = (statusCounts[st] || 0) + 1;
  }

  return {
    kpis: {
      totalUsers: usersRes.count ?? 0,
      newSignups7d: newUsersRes.count ?? 0,
      totalCandidates: candidatesRes.count ?? 0,
      activeJobs: activeJobsRes.count ?? 0,
      jobsAddedToday: jobsTodayRes.count ?? 0,
      pendingJobs: pendingJobsRes.count ?? 0,
      pendingEmployers: pendingEmployersRes.count ?? 0,
      applications7d: appsWeekRes.count ?? 0,
      alertEmails7d: alertsWeekRes.count ?? 0,
      cvParsesTotal: cvParsesRes.count ?? 0,
      cvParsesNeedsReview: cvNeedsReviewRes.count ?? 0,
      aiAnalyses30d: aiAnalysesRes.count ?? 0,
      openReportedJobs: openReportsRes.count ?? 0,
    },
    dailySeries: Array.from(buckets.values()),
    jobsByStatus: Object.entries(statusCounts).map(([status, count]) => ({ status, count })),
  };
}

export async function handleJobsAction(
  supabaseAdmin: SupabaseClient,
  actor: AuthProfile,
  action: string,
  payload: Record<string, unknown>
) {
  if (action === 'list_reported_jobs' || action === 'resolve_reported_job') {
    assertRole(actor, ['support', 'editor', 'admin', 'super_admin']);

    if (action === 'list_reported_jobs') {
      const statusFilter = typeof payload.status === 'string' ? payload.status : 'all';
      let query = supabaseAdmin
        .from('reported_jobs')
        .select('id, job_id, reporter_user_id, reason, details, status, reviewed_by, resolved_at, created_at, jobs(id, title, company, slug, posting_status, is_active)')
        .order('created_at', { ascending: false })
        .limit(100);
      if (statusFilter !== 'all') {
        query = query.eq('status', statusFilter);
      }
      const { data, error } = await query;
      if (error) throw new HttpError(500, 'Failed to load reported jobs.');
      return { reports: data ?? [] };
    }

    const parsed = z
      .object({
        reportId: z.string().uuid(),
        status: z.enum(['resolved', 'dismissed']),
        resolution_note: z.string().trim().max(500).default(''),
        deactivateJob: z.boolean().default(false),
      })
      .safeParse(payload);
    if (!parsed.success) throw new HttpError(400, 'Invalid report resolution payload.');

    const { data: report } = await supabaseAdmin
      .from('reported_jobs')
      .select('id, job_id')
      .eq('id', parsed.data.reportId)
      .single();
    if (!report) throw new HttpError(404, 'Reported job entry not found.');

    const { error: updErr } = await supabaseAdmin
      .from('reported_jobs')
      .update({
        status: parsed.data.status,
        reviewed_by: actor.id,
        resolved_at: new Date().toISOString(),
      })
      .eq('id', parsed.data.reportId);
    if (updErr) throw new HttpError(500, 'Failed to resolve reported job.');

    if (parsed.data.deactivateJob && report.job_id) {
      await supabaseAdmin
        .from('jobs')
        .update({ is_active: false, posting_status: 'closed' })
        .eq('id', report.job_id);
    }

    await writeAdminLog(
      supabaseAdmin,
      actor,
      'reported_job.resolve',
      'reported_job',
      parsed.data.reportId,
      `Marked report ${parsed.data.status}${parsed.data.deactivateJob ? ' & closed job' : ''}`,
      { job_id: report.job_id, note: parsed.data.resolution_note }
    );

    return { ok: true };
  }

  // All remaining job actions require editor, admin, or super_admin
  assertRole(actor, ['editor', 'admin', 'super_admin']);

  if (action === 'list_jobs') {
    const page = Math.max(1, Number(payload.page || 1));
    const pageSize = Math.min(100, Math.max(10, Number(payload.pageSize || 25)));
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const search = typeof payload.search === 'string' ? payload.search.trim() : '';
    const postingStatus = typeof payload.postingStatus === 'string' ? payload.postingStatus : 'all';
    const sourceFilter = typeof payload.sourceFilter === 'string' ? payload.sourceFilter : 'all';
    const employerId = typeof payload.employerId === 'string' ? payload.employerId : '';

    let query = supabaseAdmin
      .from('jobs')
      .select(
        'id, title, slug, company, location, region, job_type, remote_type, salary_min, salary_max, day_rate_min, day_rate_max, ir35_status, sector, methodology_tags, description, apply_url, apply_method, application_deadline, screening_questions, source_id, employer_id, posting_status, rejection_reason, is_active, is_featured, is_manual, apply_clicks, views_count, posted_at, expires_at, created_at, job_sources(name), employers(name)',
        { count: 'exact' }
      )
      .order('created_at', { ascending: false })
      .range(from, to);

    if (search) {
      query = query.or(`title.ilike.%${search}%,company.ilike.%${search}%,location.ilike.%${search}%`);
    }
    if (postingStatus !== 'all') {
      query = query.eq('posting_status', postingStatus);
    }
    if (sourceFilter === 'manual') {
      query = query.eq('is_manual', true);
    } else if (sourceFilter === 'employer') {
      query = query.not('employer_id', 'is', null);
    } else if (sourceFilter !== 'all') {
      query = query.eq('source_id', sourceFilter);
    }
    if (employerId) {
      query = query.eq('employer_id', employerId);
    }

    const { data, count, error } = await query;
    if (error) throw new HttpError(500, 'Failed to list jobs.');

    const [{ data: sources }, { data: employers }] = await Promise.all([
      supabaseAdmin.from('job_sources').select('id, name').order('name'),
      supabaseAdmin.from('employers').select('id, name').order('name').limit(200),
    ]);

    return {
      jobs: data ?? [],
      total: count ?? 0,
      page,
      pageSize,
      sources: sources ?? [],
      employers: employers ?? [],
    };
  }

  if (action === 'save_job') {
    const parsed = AdminJobSaveSchema.safeParse(payload.job);
    if (!parsed.success) {
      throw new HttpError(400, `Invalid job payload: ${parsed.error.issues[0]?.message || 'check fields'}`);
    }
    const j = parsed.data;
    if (j.apply_method === 'external_url' && (!j.apply_url || !j.apply_url.startsWith('https://'))) {
      throw new HttpError(400, 'External apply URL must start with https://');
    }

    const dedupeHash = await computeJobDedupeHash(j.title, j.company, j.location);
    const expiresAt = new Date(Date.now() + j.expires_days * 86400 * 1000).toISOString();

    if (j.id) {
      const { data: updated, error } = await supabaseAdmin
        .from('jobs')
        .update({
          title: j.title,
          company: j.company,
          location: j.location,
          region: j.region,
          postcode_area: j.postcode_area || null,
          remote_type: j.remote_type,
          job_type: j.job_type,
          salary_min: j.salary_min ?? null,
          salary_max: j.salary_max ?? null,
          day_rate_min: j.day_rate_min ?? null,
          day_rate_max: j.day_rate_max ?? null,
          ir35_status: j.ir35_status,
          sector: j.sector,
          methodology_tags: j.methodology_tags,
          description: j.description,
          apply_method: j.apply_method,
          apply_url: j.apply_method === 'external_url' ? j.apply_url : '',
          application_deadline: j.application_deadline || null,
          screening_questions: j.screening_questions,
          posting_status: j.posting_status,
          is_active: j.posting_status === 'published' ? j.is_active : false,
          is_featured: j.is_featured,
          employer_id: j.employer_id ?? null,
        })
        .eq('id', j.id)
        .select('id, title, slug')
        .single();
      if (error || !updated) throw new HttpError(500, 'Failed to update job.');

      await writeAdminLog(supabaseAdmin, actor, 'job.update', 'job', updated.id, `Updated job "${j.title}"`);
      return { job: updated };
    }

    const slug = makeJobSlug(j.title);
    const { data: inserted, error } = await supabaseAdmin
      .from('jobs')
      .insert({
        title: j.title,
        slug,
        company: j.company,
        location: j.location,
        region: j.region,
        postcode_area: j.postcode_area || null,
        remote_type: j.remote_type,
        job_type: j.job_type,
        salary_min: j.salary_min ?? null,
        salary_max: j.salary_max ?? null,
        day_rate_min: j.day_rate_min ?? null,
        day_rate_max: j.day_rate_max ?? null,
        ir35_status: j.ir35_status,
        sector: j.sector,
        methodology_tags: j.methodology_tags,
        description: j.description,
        apply_method: j.apply_method,
        apply_url: j.apply_method === 'external_url' ? j.apply_url : '',
        application_deadline: j.application_deadline || null,
        screening_questions: j.screening_questions,
        posting_status: j.posting_status,
        is_active: j.posting_status === 'published' ? j.is_active : false,
        is_featured: j.is_featured,
        is_manual: !j.employer_id,
        employer_id: j.employer_id ?? null,
        posted_by: actor.id,
        external_id: `admin-${crypto.randomUUID()}`,
        dedupe_hash: dedupeHash,
        posted_at: new Date().toISOString(),
        expires_at: expiresAt,
      })
      .select('id, title, slug')
      .single();

    if (error || !inserted) throw new HttpError(500, 'Failed to create job listing.');
    await writeAdminLog(supabaseAdmin, actor, 'job.create', 'job', inserted.id, `Created job "${j.title}"`);
    return { job: inserted };
  }

  if (action === 'bulk_job_action') {
    const parsed = z
      .object({
        jobIds: z.array(z.string().uuid()).min(1).max(100),
        operation: z.enum(['expire', 'feature', 'unfeature', 'activate', 'deactivate', 'delete']),
      })
      .safeParse(payload);
    if (!parsed.success) throw new HttpError(400, 'Invalid bulk job payload.');

    const { jobIds, operation } = parsed.data;
    if (operation === 'delete') {
      const { error } = await supabaseAdmin.from('jobs').delete().in('id', jobIds);
      if (error) throw new HttpError(500, 'Failed to delete selected jobs.');
    } else if (operation === 'expire') {
      await supabaseAdmin
        .from('jobs')
        .update({ is_active: false, posting_status: 'closed', expires_at: new Date().toISOString() })
        .in('id', jobIds);
    } else if (operation === 'feature') {
      await supabaseAdmin.from('jobs').update({ is_featured: true }).in('id', jobIds);
    } else if (operation === 'unfeature') {
      await supabaseAdmin.from('jobs').update({ is_featured: false }).in('id', jobIds);
    } else if (operation === 'activate') {
      await supabaseAdmin
        .from('jobs')
        .update({ is_active: true, posting_status: 'published' })
        .in('id', jobIds);
    } else if (operation === 'deactivate') {
      await supabaseAdmin
        .from('jobs')
        .update({ is_active: false, posting_status: 'paused' })
        .in('id', jobIds);
    }

    await writeAdminLog(
      supabaseAdmin,
      actor,
      `job.bulk_${operation}`,
      'job',
      jobIds.join(',').slice(0, 120),
      `Bulk job action ${operation} on ${jobIds.length} jobs`
    );
    return { ok: true, count: jobIds.length };
  }

  if (action === 'moderate_job') {
    const parsed = z
      .object({
        jobId: z.string().uuid(),
        decision: z.enum(['approve', 'reject']),
        reason: z.string().trim().max(500).default(''),
      })
      .safeParse(payload);
    if (!parsed.success) throw new HttpError(400, 'Invalid moderation payload.');
    if (parsed.data.decision === 'reject' && !parsed.data.reason.trim()) {
      throw new HttpError(400, 'Please provide a rejection reason.');
    }

    const { data: jobRow } = await supabaseAdmin
      .from('jobs')
      .select('id, title, slug, company, employer_id, employers(name, contact_email)')
      .eq('id', parsed.data.jobId)
      .single();
    if (!jobRow) throw new HttpError(404, 'Job not found.');

    const updates =
      parsed.data.decision === 'approve'
        ? {
            posting_status: 'published',
            is_active: true,
            rejection_reason: '',
            posted_at: new Date().toISOString(),
          }
        : {
            posting_status: 'rejected',
            is_active: false,
            rejection_reason: parsed.data.reason,
          };

    const { error: updErr } = await supabaseAdmin.from('jobs').update(updates).eq('id', jobRow.id);
    if (updErr) throw new HttpError(500, 'Failed to moderate job.');

    const emp = jobRow.employers as unknown as { name?: string; contact_email?: string } | null;
    if (emp?.contact_email) {
      const siteUrl = (Deno.env.get('SITE_URL') ?? 'https://pmjobsuk.co.uk').replace(/\/+$/, '');
      if (parsed.data.decision === 'approve') {
        await sendTemplatedEmail(supabaseAdmin, {
          to: emp.contact_email,
          templateKey: 'job_approved',
          variables: {
            job_title: jobRow.title,
            company_name: emp.name || jobRow.company,
            job_url: `${siteUrl}/jobs/${jobRow.slug}`,
          },
        });
      } else {
        await sendTemplatedEmail(supabaseAdmin, {
          to: emp.contact_email,
          templateKey: 'job_rejected',
          variables: {
            job_title: jobRow.title,
            company_name: emp.name || jobRow.company,
            reason: parsed.data.reason,
          },
        });
      }
    }

    await writeAdminLog(
      supabaseAdmin,
      actor,
      `job.${parsed.data.decision}`,
      'job',
      jobRow.id,
      `${parsed.data.decision === 'approve' ? 'Approved' : 'Rejected'} job "${jobRow.title}"`,
      { reason: parsed.data.reason }
    );
    return { ok: true };
  }

  if (action === 'import_jobs_csv') {
    const RowSchema = z.object({
      title: z.string().trim().min(3).max(160),
      company: z.string().trim().min(2).max(140),
      location: z.string().trim().min(2).max(120),
      region: z.string().trim().max(80).default('UK Remote'),
      job_type: z.enum(['perm', 'contract', 'temp', 'fixed-term']).default('perm'),
      remote_type: z.enum(['onsite', 'hybrid', 'remote']).default('hybrid'),
      salary_min: z.number().int().nonnegative().nullable().optional(),
      salary_max: z.number().int().nonnegative().nullable().optional(),
      day_rate_min: z.number().int().nonnegative().nullable().optional(),
      day_rate_max: z.number().int().nonnegative().nullable().optional(),
      sector: z.string().trim().max(80).default('Technology & SaaS'),
      description: z.string().trim().min(20).max(4500),
      apply_method: z.enum(['external_url', 'on_platform']).default('on_platform'),
      apply_url: z.string().trim().max(500).optional().default(''),
    });

    const dryRun = Boolean(payload.dryRun);
    const rows = Array.isArray(payload.rows) ? payload.rows.slice(0, 200) : [];
    const validRows: Array<z.infer<typeof RowSchema> & { dedupe_hash: string }> = [];
    const invalidRows: Array<{ index: number; reason: string }> = [];
    let duplicateCount = 0;

    for (let i = 0; i < rows.length; i++) {
      const res = RowSchema.safeParse(rows[i]);
      if (!res.success) {
        invalidRows.push({ index: i + 1, reason: res.error.issues[0]?.message || 'Invalid row' });
        continue;
      }
      if (res.data.apply_method === 'external_url' && !res.data.apply_url?.startsWith('https://')) {
        invalidRows.push({ index: i + 1, reason: 'External apply URL must start with https://' });
        continue;
      }
      const dedupe_hash = await computeJobDedupeHash(res.data.title, res.data.company, res.data.location);
      validRows.push({ ...res.data, dedupe_hash });
    }

    const hashes = validRows.map((r) => r.dedupe_hash);
    const existingSet = new Set<string>();
    if (hashes.length > 0) {
      const { data: existing } = await supabaseAdmin
        .from('jobs')
        .select('dedupe_hash')
        .in('dedupe_hash', hashes);
      for (const e of existing ?? []) existingSet.add(e.dedupe_hash);
    }

    const toInsert = validRows.filter((r) => {
      if (existingSet.has(r.dedupe_hash)) {
        duplicateCount++;
        return false;
      }
      existingSet.add(r.dedupe_hash);
      return true;
    });

    if (dryRun) {
      return {
        dryRun: true,
        validCount: toInsert.length,
        duplicateCount,
        invalidRows,
      };
    }

    let importedCount = 0;
    if (toInsert.length > 0) {
      const expiresAt = new Date(Date.now() + 30 * 86400 * 1000).toISOString();
      const inserts = toInsert.map((r) => ({
        title: r.title,
        slug: makeJobSlug(r.title),
        company: r.company,
        location: r.location,
        region: r.region || 'UK Remote',
        job_type: r.job_type,
        remote_type: r.remote_type,
        salary_min: r.salary_min ?? null,
        salary_max: r.salary_max ?? null,
        day_rate_min: r.day_rate_min ?? null,
        day_rate_max: r.day_rate_max ?? null,
        sector: r.sector || 'Technology & SaaS',
        description: r.description,
        apply_method: r.apply_method,
        apply_url: r.apply_method === 'external_url' ? r.apply_url : '',
        posting_status: 'published',
        is_active: true,
        is_manual: true,
        posted_by: actor.id,
        external_id: `csv-${crypto.randomUUID()}`,
        dedupe_hash: r.dedupe_hash,
        posted_at: new Date().toISOString(),
        expires_at: expiresAt,
      }));
      const { error } = await supabaseAdmin.from('jobs').insert(inserts);
      if (error) throw new HttpError(500, 'Failed to import CSV jobs.');
      importedCount = inserts.length;
      await writeAdminLog(supabaseAdmin, actor, 'job.csv_import', 'job', '', `Imported ${importedCount} jobs from CSV`);
    }

    return { dryRun: false, importedCount, duplicateCount, invalidRows };
  }

  throw new HttpError(400, `Unknown jobs action: ${action}`);
}

export async function handleEmployersAction(
  supabaseAdmin: SupabaseClient,
  actor: AuthProfile,
  action: string,
  payload: Record<string, unknown>
) {
  if (action === 'list_employers' || action === 'get_employer_detail') {
    assertRole(actor, ['support', 'admin', 'super_admin']);

    if (action === 'list_employers') {
      const status = typeof payload.status === 'string' ? payload.status : 'all';
      const search = typeof payload.search === 'string' ? payload.search.trim() : '';

      let query = supabaseAdmin
        .from('employers')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false })
        .limit(100);

      if (status !== 'all') query = query.eq('status', status);
      if (search) query = query.or(`name.ilike.%${search}%,contact_email.ilike.%${search}%,location.ilike.%${search}%`);

      const { data: employers, count, error } = await query;
      if (error) throw new HttpError(500, 'Failed to list employers.');

      const ids = (employers ?? []).map((e) => e.id);
      const jobCounts = new Map<string, number>();
      if (ids.length > 0) {
        const { data: jobs } = await supabaseAdmin.from('jobs').select('id, employer_id').in('employer_id', ids);
        for (const j of jobs ?? []) {
          if (j.employer_id) jobCounts.set(j.employer_id, (jobCounts.get(j.employer_id) || 0) + 1);
        }
      }

      return {
        employers: (employers ?? []).map((e) => ({
          ...e,
          active_jobs_count: jobCounts.get(e.id) || 0,
        })),
        total: count ?? 0,
      };
    }

    const employerId = z.string().uuid().parse(payload.employerId);
    const [{ data: employer }, { data: members }, { data: jobs }] = await Promise.all([
      supabaseAdmin.from('employers').select('*').eq('id', employerId).single(),
      supabaseAdmin
        .from('employer_members')
        .select('id, user_id, member_role, created_at, profiles(id, email, full_name)')
        .eq('employer_id', employerId),
      supabaseAdmin
        .from('jobs')
        .select('id, title, slug, location, job_type, posting_status, is_active, apply_method, views_count, created_at')
        .eq('employer_id', employerId)
        .order('created_at', { ascending: false }),
    ]);

    if (!employer) throw new HttpError(404, 'Employer not found.');

    const jobIds = (jobs ?? []).map((j) => j.id);
    const appCounts = new Map<string, number>();
    let applications: unknown[] = [];
    if (jobIds.length > 0) {
      const { data: apps } = await supabaseAdmin
        .from('job_applications')
        .select('id, job_id, status, created_at, candidates(full_name), jobs(title)')
        .in('job_id', jobIds)
        .order('created_at', { ascending: false })
        .limit(50);
      applications = apps ?? [];
      for (const a of apps ?? []) {
        appCounts.set(a.job_id, (appCounts.get(a.job_id) || 0) + 1);
      }
    }

    return {
      employer,
      members: members ?? [],
      jobs: (jobs ?? []).map((j) => ({ ...j, applicant_count: appCounts.get(j.id) || 0 })),
      applications,
    };
  }

  // All mutations require admin or super_admin (impersonation is never supported)
  assertRole(actor, ['admin', 'super_admin']);

  if (action === 'moderate_employer') {
    const parsed = z
      .object({
        employerId: z.string().uuid(),
        decision: z.enum(['approve', 'reject', 'suspend', 'reinstate']),
        reason: z.string().trim().max(500).default(''),
      })
      .safeParse(payload);
    if (!parsed.success) throw new HttpError(400, 'Invalid employer moderation payload.');

    const { data: emp } = await supabaseAdmin
      .from('employers')
      .select('id, name, contact_email, status')
      .eq('id', parsed.data.employerId)
      .single();
    if (!emp) throw new HttpError(404, 'Employer not found.');

    if (parsed.data.decision === 'reject' && !parsed.data.reason.trim()) {
      throw new HttpError(400, 'Please provide a rejection reason.');
    }

    const updates: Record<string, unknown> = {};
    if (parsed.data.decision === 'approve') {
      updates.status = 'approved';
      updates.approved_by = actor.id;
      updates.approved_at = new Date().toISOString();
      updates.rejection_reason = '';
    } else if (parsed.data.decision === 'reject') {
      updates.status = 'rejected';
      updates.rejection_reason = parsed.data.reason;
    } else if (parsed.data.decision === 'suspend') {
      updates.status = 'suspended';
      await supabaseAdmin
        .from('jobs')
        .update({ is_active: false, posting_status: 'paused' })
        .eq('employer_id', emp.id)
        .in('posting_status', ['published', 'pending_review']);
    } else if (parsed.data.decision === 'reinstate') {
      updates.status = 'approved';
      updates.approved_by = actor.id;
      updates.approved_at = new Date().toISOString();
    }

    const { error } = await supabaseAdmin.from('employers').update(updates).eq('id', emp.id);
    if (error) throw new HttpError(500, 'Failed to update employer status.');

    if (emp.contact_email && (parsed.data.decision === 'approve' || parsed.data.decision === 'reject')) {
      await sendTemplatedEmail(supabaseAdmin, {
        to: emp.contact_email,
        templateKey: parsed.data.decision === 'approve' ? 'employer_approved' : 'employer_rejected',
        variables: {
          company_name: emp.name,
          reason: parsed.data.reason || 'Details did not meet UK employer verification requirements.',
        },
      });
    }

    await writeAdminLog(
      supabaseAdmin,
      actor,
      `employer.${parsed.data.decision}`,
      'employer',
      emp.id,
      `${parsed.data.decision} employer "${emp.name}"`,
      { reason: parsed.data.reason }
    );
    return { ok: true };
  }

  if (action === 'update_employer_settings') {
    const parsed = z
      .object({
        employerId: z.string().uuid(),
        free_job_quota: z.number().int().min(0).max(500),
        talent_access: z.boolean(),
        notes: z.string().max(4000).default(''),
      })
      .safeParse(payload);
    if (!parsed.success) throw new HttpError(400, 'Invalid employer settings payload.');

    const { error } = await supabaseAdmin
      .from('employers')
      .update({
        free_job_quota: parsed.data.free_job_quota,
        talent_access: parsed.data.talent_access,
        notes: parsed.data.notes,
      })
      .eq('id', parsed.data.employerId);
    if (error) throw new HttpError(500, 'Failed to update employer settings.');

    await writeAdminLog(
      supabaseAdmin,
      actor,
      'employer.update_settings',
      'employer',
      parsed.data.employerId,
      `Updated quota=${parsed.data.free_job_quota}, talent_access=${parsed.data.talent_access}`
    );
    return { ok: true };
  }

  if (action === 'create_employer_manual') {
    const parsed = z
      .object({
        companyName: z.string().trim().min(2).max(140),
        website: z.string().trim().max(240).optional().default(''),
        contactName: z.string().trim().min(2).max(120),
        email: z.string().trim().email().max(160),
        phone: z.string().trim().max(40).optional().default(''),
        industry: z.string().trim().max(100).default('Technology & SaaS'),
        sizeBand: z.string().trim().max(60).default('51-250'),
        location: z.string().trim().max(120).default('London'),
        password: z.string().min(8).max(128),
        approveImmediately: z.boolean().default(true),
        free_job_quota: z.number().int().min(0).max(500).default(3),
      })
      .safeParse(payload);
    if (!parsed.success) {
      throw new HttpError(400, `Invalid employer payload: ${parsed.error.issues[0]?.message || 'check fields'}`);
    }
    const d = parsed.data;
    const cleanEmail = d.email.toLowerCase();

    const { data: createdAuth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
      email: cleanEmail,
      password: d.password,
      email_confirm: true,
      user_metadata: { full_name: d.contactName },
    });

    if (authErr || !createdAuth?.user) {
      throw new HttpError(400, authErr?.message || 'Unable to create employer auth user.');
    }

    const userId = createdAuth.user.id;
    await supabaseAdmin
      .from('profiles')
      .update({ full_name: d.contactName, role: 'employer', onboarding_completed: true })
      .eq('id', userId);

    const status = d.approveImmediately ? 'approved' : 'pending';
    const { data: employer, error: empErr } = await supabaseAdmin
      .from('employers')
      .insert({
        name: d.companyName,
        slug: makeEmployerSlug(d.companyName),
        website: d.website,
        industry: d.industry,
        size_band: d.sizeBand,
        location: d.location,
        contact_email: cleanEmail,
        contact_phone: d.phone,
        status,
        free_job_quota: d.free_job_quota,
        created_by: actor.id,
        approved_by: d.approveImmediately ? actor.id : null,
        approved_at: d.approveImmediately ? new Date().toISOString() : null,
      })
      .select('id, name, status')
      .single();

    if (empErr || !employer) {
      await supabaseAdmin.auth.admin.deleteUser(userId);
      throw new HttpError(500, 'Failed to create employer record.');
    }

    await supabaseAdmin.from('employer_members').insert({
      employer_id: employer.id,
      user_id: userId,
      member_role: 'owner',
    });

    if (d.approveImmediately) {
      await sendTemplatedEmail(supabaseAdmin, {
        to: cleanEmail,
        templateKey: 'employer_approved',
        variables: { company_name: d.companyName },
      });
    }

    await writeAdminLog(
      supabaseAdmin,
      actor,
      'employer.create_manual',
      'employer',
      employer.id,
      `Manually created employer "${d.companyName}" (${cleanEmail})`
    );

    return { employer };
  }

  throw new HttpError(400, `Unknown employer action: ${action}`);
}
