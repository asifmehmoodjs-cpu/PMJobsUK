import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { z } from 'https://esm.sh/zod@3.24.2';
import { type AuthProfile, HttpError } from './auth.ts';
import { getSettingNumber, sendTemplatedEmail } from './email.ts';
import { escapeCsvCell, writeAdminLog } from './admin-helpers.ts';

function assertRole(actor: AuthProfile, allowed: AuthProfile['role'][]) {
  if (!allowed.includes(actor.role)) {
    throw new HttpError(403, 'Forbidden: insufficient role permissions for this action.');
  }
}

const CandidateSaveSchema = z.object({
  id: z.string().uuid().optional(),
  full_name: z.string().trim().min(2).max(140),
  email: z.string().trim().email().max(160).nullable().optional(),
  phone: z.string().trim().max(40).default(''),
  location: z.string().trim().max(120).default(''),
  postcode_area: z.string().trim().max(12).default(''),
  headline: z.string().trim().max(200).default(''),
  current_title: z.string().trim().max(140).default(''),
  years_experience: z.number().int().min(0).max(60).nullable().optional(),
  skills: z.array(z.string().max(80)).max(50).default([]),
  certifications: z.array(z.string().max(120)).max(30).default([]),
  methodologies: z.array(z.string().max(60)).max(20).default([]),
  sectors: z.array(z.string().max(80)).max(20).default([]),
  work_preference: z.enum(['perm', 'contract', 'both']).default('both'),
  salary_expectation: z.number().int().nonnegative().nullable().optional(),
  day_rate_expectation: z.number().int().nonnegative().nullable().optional(),
  notice_period: z.string().trim().max(80).default(''),
  right_to_work_uk: z.boolean().nullable().optional(),
  summary: z.string().trim().max(3000).default(''),
  source: z.enum(['self_signup', 'admin_upload', 'csv_import', 'employer_added']).default('admin_upload'),
  lawful_basis: z.enum(['consent', 'legitimate_interest', 'contract']).default('legitimate_interest'),
  status: z.enum(['active', 'archived', 'do_not_contact']).default('active'),
  opted_out: z.boolean().default(false),
  tags: z.array(z.string().max(50)).max(25).default([]),
  admin_notes: z.string().max(4000).default(''),
  retention_days: z.number().int().min(30).max(1825).optional(),
});

export async function handleCandidatesAction(
  supabaseAdmin: SupabaseClient,
  actor: AuthProfile,
  action: string,
  payload: Record<string, unknown>
) {
  if (action === 'list_candidates' || action === 'get_candidate_detail') {
    assertRole(actor, ['support', 'admin', 'super_admin']);

    if (action === 'list_candidates') {
      const page = Math.max(1, Number(payload.page || 1));
      const pageSize = Math.min(100, Math.max(10, Number(payload.pageSize || 25)));
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;
      const search = typeof payload.search === 'string' ? payload.search.trim() : '';
      const source = typeof payload.source === 'string' ? payload.source : 'all';
      const status = typeof payload.status === 'string' ? payload.status : 'all';
      const certification = typeof payload.certification === 'string' ? payload.certification.trim() : '';
      const minYears = payload.minYears !== undefined && payload.minYears !== '' ? Number(payload.minYears) : null;
      const optedOut = typeof payload.optedOut === 'string' ? payload.optedOut : 'all';
      const sortBy = payload.sortBy === 'full_name' || payload.sortBy === 'years_experience' || payload.sortBy === 'last_activity_at'
        ? payload.sortBy
        : 'created_at';
      const sortAsc = payload.sortDir === 'asc';

      let query = supabaseAdmin
        .from('candidates')
        .select(
          'id, user_id, full_name, email, phone, location, postcode_area, current_title, headline, years_experience, skills, certifications, methodologies, sectors, work_preference, source, lawful_basis, privacy_notice_sent_at, retention_until, opted_out, status, tags, last_activity_at, created_at',
          { count: 'exact' }
        )
        .order(sortBy, { ascending: sortAsc })
        .range(from, to);

      if (search) {
        const clean = search.replace(/[%_,()]/g, ' ').trim();
        if (clean) {
          query = query.or(
            `full_name.ilike.%${clean}%,email.ilike.%${clean}%,current_title.ilike.%${clean}%,location.ilike.%${clean}%,skills.cs.{${clean}},certifications.cs.{${clean}}`
          );
        }
      }
      if (source !== 'all') query = query.eq('source', source);
      if (status !== 'all') query = query.eq('status', status);
      if (certification) query = query.contains('certifications', [certification]);
      if (minYears !== null && Number.isFinite(minYears)) query = query.gte('years_experience', minYears);
      if (optedOut === 'yes') query = query.eq('opted_out', true);
      if (optedOut === 'no') query = query.eq('opted_out', false);

      const [{ data, count, error }, { count: reviewCount }] = await Promise.all([
        query,
        supabaseAdmin
          .from('cvs')
          .select('id', { count: 'exact', head: true })
          .eq('is_deleted', false)
          .or('parse_status.in.(needs_ocr,failed),and(parse_status.eq.parsed,parse_confidence.lt.0.75)'),
      ]);

      if (error) throw new HttpError(500, 'Failed to list candidates.');
      return {
        candidates: data ?? [],
        total: count ?? 0,
        page,
        pageSize,
        reviewQueueCount: reviewCount ?? 0,
      };
    }

    const candidateId = z.string().uuid().parse(payload.candidateId);
    const [{ data: candidate }, { data: cvs }, { data: applications }, { data: publishedJobs }] = await Promise.all([
      supabaseAdmin.from('candidates').select('*').eq('id', candidateId).single(),
      supabaseAdmin
        .from('cvs')
        .select('id, original_name, file_name, mime_type, file_size_bytes, parse_status, parse_method, parse_confidence, parse_error, parsed_text, parsed_json, is_default, parsed_at, created_at')
        .eq('candidate_id', candidateId)
        .eq('is_deleted', false)
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('job_applications')
        .select('id, job_id, status, source, created_at, status_changed_at, jobs(id, title, company, slug, employers(name))')
        .eq('candidate_id', candidateId)
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('jobs')
        .select('id, title, company, location, apply_method')
        .eq('is_active', true)
        .eq('posting_status', 'published')
        .order('posted_at', { ascending: false })
        .limit(80),
    ]);

    if (!candidate) throw new HttpError(404, 'Candidate not found.');

    const appIds = (applications ?? []).map((a) => a.id);
    let events: unknown[] = [];
    if (appIds.length > 0) {
      const { data: ev } = await supabaseAdmin
        .from('application_events')
        .select('*')
        .in('application_id', appIds)
        .order('created_at', { ascending: false })
        .limit(50);
      events = ev ?? [];
    }

    return {
      candidate,
      cvs: cvs ?? [],
      applications: applications ?? [],
      events,
      availableJobs: publishedJobs ?? [],
    };
  }

  // Mutations & bulk actions require admin or super_admin
  assertRole(actor, ['admin', 'super_admin']);

  if (action === 'save_candidate') {
    const parsed = CandidateSaveSchema.safeParse(payload.candidate);
    if (!parsed.success) {
      throw new HttpError(400, `Invalid candidate data: ${parsed.error.issues[0]?.message || 'check fields'}`);
    }
    const c = parsed.data;
    const defaultRetention = await getSettingNumber(supabaseAdmin, 'cv_retention_days', 365);
    const retentionUntil = new Date(
      Date.now() + (c.retention_days ?? defaultRetention) * 86400 * 1000
    ).toISOString();

    const cleanEmail = c.email ? c.email.trim().toLowerCase() : null;
    const effectiveOptOut = c.opted_out || c.status === 'do_not_contact';
    const effectiveStatus = c.opted_out && c.status === 'active' ? 'do_not_contact' : c.status;

    if (c.id) {
      const { data: updated, error } = await supabaseAdmin
        .from('candidates')
        .update({
          full_name: c.full_name,
          email: cleanEmail,
          phone: c.phone,
          location: c.location,
          postcode_area: c.postcode_area,
          headline: c.headline,
          current_title: c.current_title,
          years_experience: c.years_experience ?? null,
          skills: c.skills,
          certifications: c.certifications,
          methodologies: c.methodologies,
          sectors: c.sectors,
          work_preference: c.work_preference,
          salary_expectation: c.salary_expectation ?? null,
          day_rate_expectation: c.day_rate_expectation ?? null,
          notice_period: c.notice_period,
          right_to_work_uk: c.right_to_work_uk ?? null,
          summary: c.summary,
          source: c.source,
          lawful_basis: c.lawful_basis,
          status: effectiveStatus,
          opted_out: effectiveOptOut,
          tags: c.tags,
          admin_notes: c.admin_notes,
          last_activity_at: new Date().toISOString(),
        })
        .eq('id', c.id)
        .select('id, full_name, email')
        .single();
      if (error || !updated) throw new HttpError(400, error?.message || 'Failed to update candidate.');

      await writeAdminLog(supabaseAdmin, actor, 'candidate.update', 'candidate', updated.id, `Updated candidate ${updated.full_name}`);
      return { candidate: updated };
    }

    const { data: inserted, error } = await supabaseAdmin
      .from('candidates')
      .insert({
        full_name: c.full_name,
        email: cleanEmail,
        phone: c.phone,
        location: c.location,
        postcode_area: c.postcode_area,
        headline: c.headline,
        current_title: c.current_title,
        years_experience: c.years_experience ?? null,
        skills: c.skills,
        certifications: c.certifications,
        methodologies: c.methodologies,
        sectors: c.sectors,
        work_preference: c.work_preference,
        salary_expectation: c.salary_expectation ?? null,
        day_rate_expectation: c.day_rate_expectation ?? null,
        notice_period: c.notice_period,
        right_to_work_uk: c.right_to_work_uk ?? null,
        summary: c.summary,
        source: c.source,
        lawful_basis: c.lawful_basis,
        status: effectiveStatus,
        opted_out: effectiveOptOut,
        tags: c.tags,
        admin_notes: c.admin_notes,
        created_by: actor.id,
        retention_until: retentionUntil,
      })
      .select('id, full_name, email')
      .single();

    if (error || !inserted) throw new HttpError(400, error?.message || 'Failed to create candidate.');
    await writeAdminLog(supabaseAdmin, actor, 'candidate.create', 'candidate', inserted.id, `Created candidate ${inserted.full_name}`);
    return { candidate: inserted };
  }

  if (action === 'bulk_candidate_action') {
    const parsed = z
      .object({
        candidateIds: z.array(z.string().uuid()).min(1).max(100),
        operation: z.enum(['add_tags', 'archive', 'mark_do_not_contact', 'delete']),
        tags: z.array(z.string().max(40)).max(10).default([]),
      })
      .safeParse(payload);
    if (!parsed.success) throw new HttpError(400, 'Invalid bulk candidate payload.');

    const { candidateIds, operation, tags } = parsed.data;
    if (operation === 'archive') {
      await supabaseAdmin.from('candidates').update({ status: 'archived' }).in('id', candidateIds);
    } else if (operation === 'mark_do_not_contact') {
      await supabaseAdmin
        .from('candidates')
        .update({ status: 'do_not_contact', opted_out: true, visible_to_employers: false })
        .in('id', candidateIds);
    } else if (operation === 'add_tags' && tags.length > 0) {
      const { data: existing } = await supabaseAdmin.from('candidates').select('id, tags').in('id', candidateIds);
      for (const row of existing ?? []) {
        const merged = Array.from(new Set([...(row.tags || []), ...tags]));
        await supabaseAdmin.from('candidates').update({ tags: merged }).eq('id', row.id);
      }
    } else if (operation === 'delete') {
      for (const id of candidateIds) {
        await eraseCandidateInternal(supabaseAdmin, actor, id);
      }
      return { ok: true, count: candidateIds.length };
    }

    await writeAdminLog(
      supabaseAdmin,
      actor,
      `candidate.bulk_${operation}`,
      'candidate',
      candidateIds.join(',').slice(0, 120),
      `Bulk candidate action ${operation} on ${candidateIds.length} records`
    );
    return { ok: true, count: candidateIds.length };
  }

  if (action === 'export_candidates_csv') {
    const ids = Array.isArray(payload.candidateIds) ? payload.candidateIds.filter((v): v is string => typeof v === 'string') : [];
    let query = supabaseAdmin
      .from('candidates')
      .select('id, full_name, email, phone, location, postcode_area, current_title, years_experience, skills, certifications, methodologies, work_preference, source, lawful_basis, status, tags, created_at')
      .eq('opted_out', false)
      .neq('status', 'do_not_contact')
      .order('created_at', { ascending: false })
      .limit(1000);

    if (ids.length > 0) query = query.in('id', ids);

    const { data, error } = await query;
    if (error) throw new HttpError(500, 'Failed to export candidates.');

    const header = [
      'Full Name',
      'Email',
      'Phone',
      'Location',
      'Postcode',
      'Current Title',
      'Years Experience',
      'Certifications',
      'Methodologies',
      'Skills',
      'Work Preference',
      'Source',
      'Lawful Basis',
      'Tags',
      'Created At',
    ].join(',');

    const lines = (data ?? []).map((c) =>
      [
        escapeCsvCell(c.full_name),
        escapeCsvCell(c.email ?? ''),
        escapeCsvCell(c.phone),
        escapeCsvCell(c.location),
        escapeCsvCell(c.postcode_area),
        escapeCsvCell(c.current_title),
        escapeCsvCell(c.years_experience ?? ''),
        escapeCsvCell((c.certifications || []).join('; ')),
        escapeCsvCell((c.methodologies || []).join('; ')),
        escapeCsvCell((c.skills || []).join('; ')),
        escapeCsvCell(c.work_preference),
        escapeCsvCell(c.source),
        escapeCsvCell(c.lawful_basis),
        escapeCsvCell((c.tags || []).join('; ')),
        escapeCsvCell(c.created_at),
      ].join(',')
    );

    await writeAdminLog(
      supabaseAdmin,
      actor,
      'candidate.export_csv',
      'candidate',
      '',
      `Exported ${lines.length} active candidates to CSV (excluded opted_out/do_not_contact)`
    );

    return { csv: [header, ...lines].join('\n'), count: lines.length };
  }

  if (action === 'csv_import_candidates') {
    const RowSchema = z.object({
      full_name: z.string().trim().min(2).max(140),
      email: z.string().trim().email().max(160),
      phone: z.string().trim().max(40).default(''),
      location: z.string().trim().max(120).default(''),
      current_title: z.string().trim().max(140).default(''),
      years_experience: z.number().int().min(0).max(60).nullable().optional(),
      certifications: z.array(z.string().max(100)).default([]),
      skills: z.array(z.string().max(80)).default([]),
      work_preference: z.enum(['perm', 'contract', 'both']).default('both'),
      lawful_basis: z.enum(['consent', 'legitimate_interest', 'contract']).default('legitimate_interest'),
      tags: z.array(z.string().max(40)).default([]),
    });

    const dryRun = Boolean(payload.dryRun);
    const rows = Array.isArray(payload.rows) ? payload.rows.slice(0, 300) : [];
    const parsedRows: Array<z.infer<typeof RowSchema>> = [];
    const invalidRows: Array<{ index: number; reason: string }> = [];

    for (let i = 0; i < rows.length; i++) {
      const res = RowSchema.safeParse(rows[i]);
      if (!res.success) {
        invalidRows.push({ index: i + 1, reason: res.error.issues[0]?.message || 'Invalid row' });
        continue;
      }
      parsedRows.push({ ...res.data, email: res.data.email.toLowerCase() });
    }

    const emails = Array.from(new Set(parsedRows.map((r) => r.email)));
    const existingEmails = new Set<string>();
    if (emails.length > 0) {
      const { data: found } = await supabaseAdmin
        .from('candidates')
        .select('email')
        .in('email', emails);
      for (const f of found ?? []) {
        if (f.email) existingEmails.add(f.email.toLowerCase());
      }
    }

    let duplicateCount = 0;
    const seenInBatch = new Set<string>();
    const toInsert = parsedRows.filter((r) => {
      if (existingEmails.has(r.email) || seenInBatch.has(r.email)) {
        duplicateCount++;
        return false;
      }
      seenInBatch.add(r.email);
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
      const retentionDays = await getSettingNumber(supabaseAdmin, 'cv_retention_days', 365);
      const retentionUntil = new Date(Date.now() + retentionDays * 86400 * 1000).toISOString();

      const { error } = await supabaseAdmin.from('candidates').insert(
        toInsert.map((r) => ({
          full_name: r.full_name,
          email: r.email,
          phone: r.phone,
          location: r.location,
          current_title: r.current_title,
          years_experience: r.years_experience ?? null,
          certifications: r.certifications,
          skills: r.skills,
          work_preference: r.work_preference,
          source: 'csv_import',
          lawful_basis: r.lawful_basis,
          tags: r.tags,
          status: 'active',
          created_by: actor.id,
          retention_until: retentionUntil,
        }))
      );
      if (error) throw new HttpError(400, error.message || 'CSV candidate import failed.');
      importedCount = toInsert.length;
      await writeAdminLog(supabaseAdmin, actor, 'candidate.csv_import', 'candidate', '', `Imported ${importedCount} candidates via CSV`);
    }

    return { dryRun: false, importedCount, duplicateCount, invalidRows };
  }

  if (action === 'bulk_cv_upload_url') {
    const maxBulk = await getSettingNumber(supabaseAdmin, 'max_bulk_cv_upload', 25);
    const parsed = z
      .object({
        files: z
          .array(
            z.object({
              fileName: z.string().trim().min(1).max(180),
              mimeType: z.string().trim().max(120),
              fileSizeBytes: z.number().int().min(1).max(5 * 1024 * 1024),
            })
          )
          .min(1)
          .max(maxBulk),
        lawful_basis: z.enum(['consent', 'legitimate_interest', 'contract']).default('legitimate_interest'),
      })
      .safeParse(payload);

    if (!parsed.success) {
      throw new HttpError(400, `Bulk upload allows 1–${maxBulk} PDF or DOCX files up to 5MB each.`);
    }

    const retentionDays = await getSettingNumber(supabaseAdmin, 'cv_retention_days', 365);
    const retentionUntil = new Date(Date.now() + retentionDays * 86400 * 1000).toISOString();

    const batch: Array<{
      fileName: string;
      cvId: string;
      candidateId: string;
      path: string;
      signedUrl: string;
      token: string;
    }> = [];

    for (const file of parsed.data.files) {
      const lower = file.fileName.toLowerCase();
      const ext = lower.endsWith('.docx') ? 'docx' : lower.endsWith('.pdf') ? 'pdf' : '';
      if (!ext) {
        throw new HttpError(400, `Unsupported file "${file.fileName}". Only PDF and DOCX are accepted.`);
      }

      const { data: cand, error: candErr } = await supabaseAdmin
        .from('candidates')
        .insert({
          full_name: '',
          email: null,
          source: 'admin_upload',
          lawful_basis: parsed.data.lawful_basis,
          status: 'active',
          created_by: actor.id,
          retention_until: retentionUntil,
        })
        .select('id')
        .single();
      if (candErr || !cand) throw new HttpError(500, 'Failed to allocate candidate record for CV upload.');

      const objectPath = `candidates/${cand.id}/${crypto.randomUUID()}.${ext}`;
      const { data: cvRow, error: cvErr } = await supabaseAdmin
        .from('cvs')
        .insert({
          candidate_id: cand.id,
          user_id: null,
          file_name: file.fileName,
          original_name: file.fileName,
          storage_path: objectPath,
          mime_type:
            ext === 'pdf'
              ? 'application/pdf'
              : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          file_size_bytes: file.fileSizeBytes,
          parse_status: 'pending',
          is_default: true,
          expires_at: retentionUntil,
        })
        .select('id')
        .single();

      if (cvErr || !cvRow) throw new HttpError(500, 'Failed to allocate CV record.');

      const { data: signed, error: signErr } = await supabaseAdmin.storage
        .from('cvs')
        .createSignedUploadUrl(objectPath);

      if (signErr || !signed) throw new HttpError(500, 'Failed to generate signed CV upload URL.');

      batch.push({
        fileName: file.fileName,
        cvId: cvRow.id,
        candidateId: cand.id,
        path: signed.path,
        signedUrl: signed.signedUrl,
        token: signed.token,
      });
    }

    await writeAdminLog(
      supabaseAdmin,
      actor,
      'candidate.bulk_cv_urls',
      'cvs',
      '',
      `Issued ${batch.length} signed admin CV upload URLs`
    );

    return { items: batch, maxBulk };
  }

  if (action === 'list_cv_review_queue') {
    const { data, error } = await supabaseAdmin
      .from('cvs')
      .select(
        'id, candidate_id, original_name, parse_status, parse_method, parse_confidence, parse_error, parsed_json, parsed_at, created_at, candidates(id, full_name, email, phone, location, current_title, years_experience, skills, certifications, summary)'
      )
      .eq('is_deleted', false)
      .or('parse_status.in.(needs_ocr,failed),and(parse_status.eq.parsed,parse_confidence.lt.0.75)')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw new HttpError(500, 'Failed to load CV review queue.');
    return { items: data ?? [] };
  }

  if (action === 'approve_parsed_candidate') {
    const parsed = z
      .object({
        cvId: z.string().uuid(),
        candidateId: z.string().uuid(),
        full_name: z.string().trim().min(1).max(140),
        email: z.string().trim().email().max(160).nullable().optional(),
        phone: z.string().trim().max(40).default(''),
        location: z.string().trim().max(120).default(''),
        current_title: z.string().trim().max(140).default(''),
        years_experience: z.number().int().min(0).max(60).nullable().optional(),
        certifications: z.array(z.string().max(100)).default([]),
        skills: z.array(z.string().max(80)).default([]),
        summary: z.string().max(2500).default(''),
      })
      .safeParse(payload);
    if (!parsed.success) throw new HttpError(400, 'Invalid parsed candidate review payload.');

    const d = parsed.data;
    const { error: candErr } = await supabaseAdmin
      .from('candidates')
      .update({
        full_name: d.full_name,
        email: d.email ? d.email.toLowerCase() : null,
        phone: d.phone,
        location: d.location,
        current_title: d.current_title,
        years_experience: d.years_experience ?? null,
        certifications: d.certifications,
        skills: d.skills,
        summary: d.summary,
        last_activity_at: new Date().toISOString(),
      })
      .eq('id', d.candidateId);
    if (candErr) throw new HttpError(400, candErr.message || 'Failed to update candidate profile.');

    await supabaseAdmin
      .from('cvs')
      .update({ parse_status: 'parsed', parse_confidence: 1.0, parse_error: '' })
      .eq('id', d.cvId);

    await writeAdminLog(supabaseAdmin, actor, 'candidate.approve_parse', 'candidate', d.candidateId, `Reviewed & approved parsed CV ${d.cvId}`);
    return { ok: true };
  }

  if (action === 'admin_submit_to_job') {
    const parsed = z
      .object({
        candidateId: z.string().uuid(),
        jobId: z.string().uuid(),
        note: z.string().trim().max(1000).default(''),
      })
      .safeParse(payload);
    if (!parsed.success) throw new HttpError(400, 'Invalid submit-to-job payload.');

    const [{ data: candidate }, { data: job }, { data: cv }] = await Promise.all([
      supabaseAdmin
        .from('candidates')
        .select('id, user_id, full_name, opted_out, status')
        .eq('id', parsed.data.candidateId)
        .single(),
      supabaseAdmin
        .from('jobs')
        .select('id, title, company, is_active, posting_status')
        .eq('id', parsed.data.jobId)
        .single(),
      supabaseAdmin
        .from('cvs')
        .select('id')
        .eq('candidate_id', parsed.data.candidateId)
        .eq('is_deleted', false)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (!candidate) throw new HttpError(404, 'Candidate not found.');
    if (candidate.opted_out || candidate.status === 'do_not_contact') {
      throw new HttpError(403, 'GDPR block: opted-out or do-not-contact candidates cannot be submitted to jobs.');
    }
    if (!job || !job.is_active || job.posting_status !== 'published') {
      throw new HttpError(400, 'Target job is not currently published.');
    }

    const { data: app, error: appErr } = await supabaseAdmin
      .from('job_applications')
      .insert({
        job_id: job.id,
        candidate_id: candidate.id,
        user_id: candidate.user_id,
        cv_id: cv?.id ?? null,
        status: 'new',
        cover_note: parsed.data.note,
        source: 'admin_submitted',
        submitted_by: actor.id,
        consent_given_at: new Date().toISOString(),
        consent_text_version: 'admin_submitted_v1',
      })
      .select('id')
      .single();

    if (appErr) {
      if (appErr.code === '23505') throw new HttpError(409, 'Candidate is already submitted to this job.');
      throw new HttpError(500, 'Failed to create job submission.');
    }

    await supabaseAdmin.from('application_events').insert({
      application_id: app.id,
      actor_id: actor.id,
      event_type: 'admin_submitted',
      to_status: 'new',
      note: parsed.data.note || 'Submitted by PMJobsUK admin',
    });

    await writeAdminLog(
      supabaseAdmin,
      actor,
      'candidate.submit_to_job',
      'job_application',
      app.id,
      `Submitted ${candidate.full_name || candidate.id} to "${job.title}"`
    );

    return { applicationId: app.id };
  }

  if (action === 'send_candidate_email') {
    const parsed = z
      .object({
        candidateId: z.string().uuid(),
        kind: z.enum(['privacy_notice', 'candidate_invite']),
      })
      .safeParse(payload);
    if (!parsed.success) throw new HttpError(400, 'Invalid email payload.');

    const { data: candidate } = await supabaseAdmin
      .from('candidates')
      .select('id, full_name, email, lawful_basis, opted_out, status')
      .eq('id', parsed.data.candidateId)
      .single();

    if (!candidate) throw new HttpError(404, 'Candidate not found.');
    if (candidate.opted_out || candidate.status === 'do_not_contact') {
      throw new HttpError(403, 'GDPR block: cannot email opted-out or do-not-contact candidates.');
    }
    if (!candidate.email) {
      throw new HttpError(400, 'Candidate has no email address on file.');
    }

    const siteUrl = (Deno.env.get('SITE_URL') ?? 'https://pmjobsuk.co.uk').replace(/\/+$/, '');
    const emailResult = await sendTemplatedEmail(supabaseAdmin, {
      to: candidate.email,
      templateKey: parsed.data.kind,
      variables: {
        candidate_name: candidate.full_name || 'Candidate',
        lawful_basis: candidate.lawful_basis || 'legitimate_interest',
        register_url: `${siteUrl}/register?email=${encodeURIComponent(candidate.email)}`,
      },
    });

    if (!emailResult.sent) {
      throw new HttpError(400, emailResult.error || emailResult.skippedReason || 'Email was not sent (check SMTP settings).');
    }

    if (parsed.data.kind === 'privacy_notice') {
      await supabaseAdmin
        .from('candidates')
        .update({ privacy_notice_sent_at: new Date().toISOString() })
        .eq('id', candidate.id);
    }

    await writeAdminLog(
      supabaseAdmin,
      actor,
      `candidate.send_${parsed.data.kind}`,
      'candidate',
      candidate.id,
      `Sent ${parsed.data.kind} email to candidate ${candidate.id}`
    );

    return { ok: true };
  }

  if (action === 'export_candidate_json') {
    const candidateId = z.string().uuid().parse(payload.candidateId);
    const [{ data: candidate }, { data: cvs }, { data: apps }] = await Promise.all([
      supabaseAdmin.from('candidates').select('*').eq('id', candidateId).single(),
      supabaseAdmin.from('cvs').select('*').eq('candidate_id', candidateId),
      supabaseAdmin.from('job_applications').select('*').eq('candidate_id', candidateId),
    ]);
    if (!candidate) throw new HttpError(404, 'Candidate not found.');

    await writeAdminLog(supabaseAdmin, actor, 'candidate.gdpr_export', 'candidate', candidateId, `Admin GDPR JSON export for ${candidateId}`);
    return { export: { exportedAt: new Date().toISOString(), candidate, cvs: cvs ?? [], job_applications: apps ?? [] } };
  }

  if (action === 'erase_candidate') {
    const candidateId = z.string().uuid().parse(payload.candidateId);
    await eraseCandidateInternal(supabaseAdmin, actor, candidateId);
    return { ok: true };
  }

  if (action === 'list_data_protection') {
    const nowIso = new Date().toISOString();
    const { data, error } = await supabaseAdmin
      .from('candidates')
      .select('id, full_name, email, source, lawful_basis, privacy_notice_sent_at, retention_until, last_activity_at, opted_out, status, created_at')
      .or(`retention_until.lt.${nowIso},privacy_notice_sent_at.is.null`)
      .order('created_at', { ascending: true })
      .limit(200);

    if (error) throw new HttpError(500, 'Failed to load data protection queue.');
    return { records: data ?? [] };
  }

  throw new HttpError(400, `Unknown candidate action: ${action}`);
}

async function eraseCandidateInternal(
  supabaseAdmin: SupabaseClient,
  actor: AuthProfile,
  candidateId: string
) {
  const { data: cvs } = await supabaseAdmin
    .from('cvs')
    .select('id, storage_path')
    .eq('candidate_id', candidateId);

  const paths = (cvs ?? []).map((c) => c.storage_path).filter(Boolean);
  if (paths.length > 0) {
    await supabaseAdmin.storage.from('cvs').remove(paths);
  }

  await supabaseAdmin.from('job_applications').delete().eq('candidate_id', candidateId);
  await supabaseAdmin.from('cvs').delete().eq('candidate_id', candidateId);
  const { error } = await supabaseAdmin.from('candidates').delete().eq('id', candidateId);
  if (error) throw new HttpError(500, 'Failed to erase candidate record.');

  await writeAdminLog(
    supabaseAdmin,
    actor,
    'candidate.gdpr_erase',
    'candidate',
    candidateId,
    `Erased candidate ${candidateId} and ${paths.length} CV file(s) under UK GDPR`
  );
}
