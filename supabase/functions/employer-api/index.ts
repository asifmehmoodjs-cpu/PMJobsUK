import { z } from 'https://esm.sh/zod@3.24.2';
import {
  buildCorsHeaders,
  handleCorsPreflight,
  HttpError,
  jsonResponse,
  requireAuthenticatedCaller,
} from '../_shared/auth.ts';
import { sha256Hex } from '../_shared/crypto.ts';
import { getSettingBoolean, sendTemplatedEmail } from '../_shared/email.ts';

const APPLICATION_STATUSES = [
  'new',
  'reviewed',
  'shortlisted',
  'interview',
  'offer',
  'hired',
  'rejected',
] as const;

const JobPayloadSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(3).max(160),
  location: z.string().trim().min(2).max(120),
  region: z.string().trim().min(2).max(80).default('UK Remote'),
  postcode_area: z.string().trim().max(10).optional().default(''),
  remote_type: z.enum(['onsite', 'hybrid', 'remote']).default('hybrid'),
  job_type: z.enum(['perm', 'contract', 'temp', 'fixed-term']).default('perm'),
  salary_min: z.number().int().nonnegative().nullable().optional(),
  salary_max: z.number().int().nonnegative().nullable().optional(),
  day_rate_min: z.number().int().nonnegative().nullable().optional(),
  day_rate_max: z.number().int().nonnegative().nullable().optional(),
  ir35_status: z.enum(['inside', 'outside', 'both', 'unknown']).default('unknown'),
  sector: z.string().trim().min(2).max(80).default('Technology & SaaS'),
  methodology_tags: z.array(z.string().max(50)).max(15).default([]),
  description: z.string().trim().min(30).max(4500),
  apply_method: z.enum(['on_platform', 'external_url']).default('on_platform'),
  apply_url: z.string().trim().max(500).optional().default(''),
  application_deadline: z.string().nullable().optional(),
  screening_questions: z.array(z.string().trim().min(3).max(260)).max(3).default([]),
  submitForReview: z.boolean().default(false),
});

const EmployerActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('get_workspace') }),
  z.object({
    action: z.literal('update_company_profile'),
    name: z.string().trim().min(2).max(140),
    website: z
      .string()
      .trim()
      .max(240)
      .optional()
      .default('')
      .refine((v) => !v || v.startsWith('https://'), {
        message: 'Website must start with https://',
      }),
    description: z.string().trim().max(2500).optional().default(''),
    industry: z.string().trim().min(2).max(100),
    size_band: z.string().trim().min(1).max(60),
    location: z.string().trim().max(120).optional().default(''),
    contact_email: z.string().trim().email().max(160),
    contact_phone: z.string().trim().max(40).optional().default(''),
  }),
  z.object({
    action: z.literal('upload_logo'),
    fileName: z.string().trim().min(1).max(140),
    base64Data: z.string().min(10).max(3_200_000),
  }),
  z.object({
    action: z.literal('save_job'),
    job: JobPayloadSchema,
  }),
  z.object({
    action: z.literal('duplicate_job'),
    jobId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('change_job_status'),
    jobId: z.string().uuid(),
    statusAction: z.enum(['pause', 'reopen', 'close', 'submit']),
  }),
  z.object({
    action: z.literal('list_applicants'),
    jobId: z.string().uuid().optional(),
  }),
  z.object({
    action: z.literal('update_application'),
    applicationId: z.string().uuid(),
    status: z.enum(APPLICATION_STATUSES).optional(),
    employer_notes: z.string().max(4000).optional(),
    rating: z.number().int().min(1).max(5).nullable().optional(),
  }),
  z.object({
    action: z.literal('bulk_reject_applications'),
    applicationIds: z.array(z.string().uuid()).min(1).max(50),
    note: z.string().max(500).optional().default(''),
  }),
]);

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.includes(',') ? b64.split(',')[1] : b64;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function detectImageMagicBytes(bytes: Uint8Array): { ext: string; mime: string } | null {
  if (bytes.length < 12 || bytes.byteLength > 2 * 1024 * 1024) return null;
  // JPEG
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' };
  }
  // WEBP (RIFF....WEBP)
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function makeJobSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  const rand = crypto.randomUUID().slice(0, 6);
  return `${base || 'pm-role'}-${rand}`;
}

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
    const { user, profile, supabaseAdmin } = await requireAuthenticatedCaller(req);

    const rawBody = await req.json().catch(() => null);
    const parsed = EmployerActionSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse(
        req,
        { error: 'Invalid request payload.', details: parsed.error.flatten().fieldErrors },
        400
      );
    }

    const { data: membership, error: memErr } = await supabaseAdmin
      .from('employer_members')
      .select('id, employer_id, member_role, employers(*)')
      .eq('user_id', user.id)
      .maybeSingle();

    if (memErr || !membership || !membership.employers) {
      return jsonResponse(req, { error: 'Forbidden: employer membership required.' }, 403);
    }

    const employer = membership.employers as unknown as {
      id: string;
      name: string;
      slug: string;
      website: string;
      logo_url: string;
      description: string;
      industry: string;
      size_band: string;
      location: string;
      contact_email: string;
      contact_phone: string;
      status: 'pending' | 'approved' | 'suspended' | 'rejected';
      rejection_reason: string;
      free_job_quota: number;
      jobs_posted_total: number;
      talent_access: boolean;
    };

    const input = parsed.data;
    const requireApproval = await getSettingBoolean(
      supabaseAdmin,
      'employer_jobs_require_approval',
      true
    );

    if (input.action === 'get_workspace') {
      const [{ data: jobs }, { data: team }, { data: appCounts }] = await Promise.all([
        supabaseAdmin
          .from('jobs')
          .select(
            'id, title, slug, location, region, postcode_area, remote_type, job_type, salary_min, salary_max, day_rate_min, day_rate_max, ir35_status, sector, methodology_tags, description, apply_method, apply_url, posting_status, application_deadline, screening_questions, views_count, apply_clicks, rejection_reason, is_active, posted_at, expires_at, created_at'
          )
          .eq('employer_id', employer.id)
          .order('created_at', { ascending: false }),
        supabaseAdmin
          .from('employer_members')
          .select('id, member_role, created_at, profiles(id, full_name, email)')
          .eq('employer_id', employer.id),
        supabaseAdmin
          .from('job_applications')
          .select('id, job_id, status, jobs!inner(employer_id)')
          .eq('jobs.employer_id', employer.id)
          .neq('status', 'withdrawn'),
      ]);

      return jsonResponse(req, {
        employer,
        memberRole: membership.member_role,
        jobs: jobs ?? [],
        team: team ?? [],
        applicantStats: {
          totalActive: (appCounts ?? []).length,
          newCount: (appCounts ?? []).filter((a) => a.status === 'new').length,
        },
        settings: {
          employerJobsRequireApproval: requireApproval,
        },
      });
    }

    if (employer.status === 'suspended' || employer.status === 'rejected') {
      return jsonResponse(
        req,
        { error: `Employer account is ${employer.status} and cannot perform modifications.` },
        403
      );
    }

    // Company profile & logo allowed for both pending and approved owners
    if (input.action === 'update_company_profile') {
      if (membership.member_role !== 'owner') {
        return jsonResponse(req, { error: 'Only the company owner may update profile details.' }, 403);
      }

      const { data: updatedEmp, error: updErr } = await supabaseAdmin
        .from('employers')
        .update({
          name: input.name,
          website: input.website,
          description: input.description,
          industry: input.industry,
          size_band: input.sizeBand,
          location: input.location,
          contact_email: input.contact_email.toLowerCase(),
          contact_phone: input.contact_phone,
        })
        .eq('id', employer.id)
        .select('*')
        .single();

      if (updErr || !updatedEmp) {
        return jsonResponse(req, { error: 'Failed to update company profile.' }, 500);
      }

      await supabaseAdmin.from('admin_logs').insert({
        actor_id: user.id,
        actor_email: profile.email,
        actor_role: profile.role,
        action: 'employer.profile_updated',
        entity_type: 'employer',
        entity_id: employer.id,
        summary: `Updated company profile for ${updatedEmp.name}`,
      });

      return jsonResponse(req, { employer: updatedEmp });
    }

    if (input.action === 'upload_logo') {
      if (membership.member_role !== 'owner') {
        return jsonResponse(req, { error: 'Only the company owner may update the logo.' }, 403);
      }

      const bytes = base64ToBytes(input.base64Data);
      const detected = detectImageMagicBytes(bytes);
      if (!detected) {
        return jsonResponse(
          req,
          { error: 'Logo must be a valid JPG, PNG, or WebP image under 2MB.' },
          400
        );
      }

      const storagePath = `employers/${employer.id}/${crypto.randomUUID()}.${detected.ext}`;
      const { error: upErr } = await supabaseAdmin.storage
        .from('site-media')
        .upload(storagePath, bytes, { contentType: detected.mime, upsert: true });

      if (upErr) {
        return jsonResponse(req, { error: 'Failed to upload logo image.' }, 500);
      }

      const { data: pubUrlData } = supabaseAdmin.storage
        .from('site-media')
        .getPublicUrl(storagePath);

      const logoUrl = pubUrlData.publicUrl;
      await supabaseAdmin.from('employers').update({ logo_url: logoUrl }).eq('id', employer.id);

      await supabaseAdmin.from('admin_logs').insert({
        actor_id: user.id,
        actor_email: profile.email,
        actor_role: profile.role,
        action: 'employer.logo_uploaded',
        entity_type: 'employer',
        entity_id: employer.id,
        summary: `Uploaded company logo for ${employer.name}`,
      });

      return jsonResponse(req, { logo_url: logoUrl });
    }

    // All remaining actions strictly require an APPROVED employer
    if (employer.status !== 'approved') {
      return jsonResponse(
        req,
        { error: 'Your employer account must be approved before managing jobs or applicants.' },
        403
      );
    }

    // Helper to count quota-consuming jobs for this employer
    async function countQuotaUsed(): Promise<number> {
      const { count } = await supabaseAdmin
        .from('jobs')
        .select('id', { count: 'exact', head: true })
        .eq('employer_id', employer.id)
        .in('posting_status', ['pending_review', 'published', 'paused', 'closed']);
      return count ?? 0;
    }

    if (input.action === 'save_job') {
      const j = input.job;

      if (j.apply_method === 'external_url' && (!j.apply_url || !j.apply_url.startsWith('https://'))) {
        return jsonResponse(
          req,
          { error: 'External apply method requires a valid https:// apply URL.' },
          400
        );
      }

      const siteUrl = (Deno.env.get('SITE_URL') ?? 'https://pmjobsuk.co.uk').replace(/\/+$/, '');

      if (j.id) {
        const { data: existingJob } = await supabaseAdmin
          .from('jobs')
          .select('id, employer_id, slug, posting_status')
          .eq('id', j.id)
          .maybeSingle();

        if (!existingJob || existingJob.employer_id !== employer.id) {
          return jsonResponse(req, { error: 'Job not found for your company.' }, 404);
        }

        const wasUnquoted =
          existingJob.posting_status === 'draft' || existingJob.posting_status === 'rejected';
        let nextStatus = existingJob.posting_status as string;
        let isActive = nextStatus === 'published';

        if (j.submitForReview) {
          if (wasUnquoted) {
            const used = await countQuotaUsed();
            if (used >= employer.free_job_quota) {
              return jsonResponse(
                req,
                {
                  error: `Free job quota reached (${used}/${employer.free_job_quota}). Upgrade plans are coming soon.`,
                },
                403
              );
            }
          }
          nextStatus = requireApproval ? 'pending_review' : 'published';
          isActive = !requireApproval;
        } else if (wasUnquoted) {
          nextStatus = 'draft';
          isActive = false;
        }

        const resolvedApplyUrl =
          j.apply_method === 'external_url'
            ? j.apply_url
            : `${siteUrl}/jobs/${existingJob.slug}`;

        const { data: updatedJob, error: updErr } = await supabaseAdmin
          .from('jobs')
          .update({
            title: j.title,
            company: employer.name,
            location: j.location,
            region: j.region,
            postcode_area: j.postcode_area.toUpperCase(),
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
            apply_url: resolvedApplyUrl,
            application_deadline: j.application_deadline || null,
            screening_questions: j.screening_questions,
            posting_status: nextStatus,
            is_active: isActive,
            rejection_reason: j.submitForReview ? '' : undefined,
          })
          .eq('id', existingJob.id)
          .select('*')
          .single();

        if (updErr || !updatedJob) {
          return jsonResponse(req, { error: 'Failed to update job posting.' }, 500);
        }

        if (j.submitForReview && wasUnquoted) {
          const used = await countQuotaUsed();
          await supabaseAdmin
            .from('employers')
            .update({ jobs_posted_total: used })
            .eq('id', employer.id);
        }

        await supabaseAdmin.from('admin_logs').insert({
          actor_id: user.id,
          actor_email: profile.email,
          actor_role: profile.role,
          action: 'employer.job_updated',
          entity_type: 'job',
          entity_id: updatedJob.id,
          summary: `Updated job "${updatedJob.title}" (${nextStatus})`,
        });

        return jsonResponse(req, { job: updatedJob });
      }

      // Creating a brand-new job
      let initialStatus: string = 'draft';
      let isActive = false;

      if (j.submitForReview) {
        const used = await countQuotaUsed();
        if (used >= employer.free_job_quota) {
          return jsonResponse(
            req,
            {
              error: `Free job quota reached (${used}/${employer.free_job_quota}). Upgrade plans are coming soon.`,
            },
            403
          );
        }
        initialStatus = requireApproval ? 'pending_review' : 'published';
        isActive = !requireApproval;
      }

      const slug = makeJobSlug(j.title);
      const externalId = `emp-${crypto.randomUUID()}`;
      const dedupeHash = await sha256Hex(`${employer.id}:${j.title}:${j.location}:${externalId}`);
      const resolvedApplyUrl =
        j.apply_method === 'external_url' ? j.apply_url : `${siteUrl}/jobs/${slug}`;

      const { data: createdJob, error: insErr } = await supabaseAdmin
        .from('jobs')
        .insert({
          title: j.title,
          slug,
          company: employer.name,
          location: j.location,
          region: j.region,
          postcode_area: j.postcode_area.toUpperCase(),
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
          apply_url: resolvedApplyUrl,
          application_deadline: j.application_deadline || null,
          screening_questions: j.screening_questions,
          employer_id: employer.id,
          posted_by: user.id,
          posting_status: initialStatus,
          external_id: externalId,
          dedupe_hash: dedupeHash,
          is_active: isActive,
          is_manual: true,
        })
        .select('*')
        .single();

      if (insErr || !createdJob) {
        return jsonResponse(req, { error: 'Failed to create job posting.' }, 500);
      }

      if (j.submitForReview) {
        const used = await countQuotaUsed();
        await supabaseAdmin
          .from('employers')
          .update({ jobs_posted_total: used })
          .eq('id', employer.id);
      }

      await supabaseAdmin.from('admin_logs').insert({
        actor_id: user.id,
        actor_email: profile.email,
        actor_role: profile.role,
        action: 'employer.job_created',
        entity_type: 'job',
        entity_id: createdJob.id,
        summary: `Created job "${createdJob.title}" (${initialStatus})`,
      });

      return jsonResponse(req, { job: createdJob }, 201);
    }

    if (input.action === 'duplicate_job') {
      const { data: src } = await supabaseAdmin
        .from('jobs')
        .select('*')
        .eq('id', input.jobId)
        .eq('employer_id', employer.id)
        .maybeSingle();

      if (!src) {
        return jsonResponse(req, { error: 'Source job not found.' }, 404);
      }

      const newTitle = `${src.title} (Copy)`.slice(0, 160);
      const slug = makeJobSlug(newTitle);
      const externalId = `emp-${crypto.randomUUID()}`;
      const dedupeHash = await sha256Hex(`${employer.id}:${newTitle}:${externalId}`);

      const { data: copyJob, error: copyErr } = await supabaseAdmin
        .from('jobs')
        .insert({
          title: newTitle,
          slug,
          company: employer.name,
          location: src.location,
          region: src.region,
          postcode_area: src.postcode_area,
          remote_type: src.remote_type,
          job_type: src.job_type,
          salary_min: src.salary_min,
          salary_max: src.salary_max,
          day_rate_min: src.day_rate_min,
          day_rate_max: src.day_rate_max,
          ir35_status: src.ir35_status,
          sector: src.sector,
          methodology_tags: src.methodology_tags,
          description: src.description,
          apply_method: src.apply_method,
          apply_url:
            src.apply_method === 'external_url'
              ? src.apply_url
              : `${(Deno.env.get('SITE_URL') ?? 'https://pmjobsuk.co.uk').replace(/\/+$/, '')}/jobs/${slug}`,
          screening_questions: src.screening_questions,
          employer_id: employer.id,
          posted_by: user.id,
          posting_status: 'draft',
          external_id: externalId,
          dedupe_hash: dedupeHash,
          is_active: false,
          is_manual: true,
        })
        .select('*')
        .single();

      if (copyErr || !copyJob) {
        return jsonResponse(req, { error: 'Failed to duplicate job.' }, 500);
      }

      return jsonResponse(req, { job: copyJob }, 201);
    }

    if (input.action === 'change_job_status') {
      const { data: jobRow } = await supabaseAdmin
        .from('jobs')
        .select('id, title, employer_id, posting_status')
        .eq('id', input.jobId)
        .eq('employer_id', employer.id)
        .maybeSingle();

      if (!jobRow) {
        return jsonResponse(req, { error: 'Job not found for your company.' }, 404);
      }

      let nextStatus = jobRow.posting_status as string;
      let isActive = false;
      let incrementQuota = false;

      if (input.statusAction === 'pause') {
        nextStatus = 'paused';
        isActive = false;
      } else if (input.statusAction === 'close') {
        nextStatus = 'closed';
        isActive = false;
      } else if (input.statusAction === 'reopen') {
        if (jobRow.posting_status !== 'paused' && jobRow.posting_status !== 'closed') {
          return jsonResponse(req, { error: 'Only paused or closed jobs can be reopened.' }, 400);
        }
        nextStatus = 'published';
        isActive = true;
      } else if (input.statusAction === 'submit') {
        const wasUnquoted =
          jobRow.posting_status === 'draft' || jobRow.posting_status === 'rejected';
        if (wasUnquoted) {
          const used = await countQuotaUsed();
          if (used >= employer.free_job_quota) {
            return jsonResponse(
              req,
              { error: `Free job quota reached (${used}/${employer.free_job_quota}).` },
              403
            );
          }
          incrementQuota = true;
        }
        nextStatus = requireApproval ? 'pending_review' : 'published';
        isActive = !requireApproval;
      }

      await supabaseAdmin
        .from('jobs')
        .update({ posting_status: nextStatus, is_active: isActive })
        .eq('id', jobRow.id);

      if (incrementQuota) {
        const used = await countQuotaUsed();
        await supabaseAdmin
          .from('employers')
          .update({ jobs_posted_total: used })
          .eq('id', employer.id);
      }

      await supabaseAdmin.from('admin_logs').insert({
        actor_id: user.id,
        actor_email: profile.email,
        actor_role: profile.role,
        action: `employer.job_${input.statusAction}`,
        entity_type: 'job',
        entity_id: jobRow.id,
        summary: `Changed job "${jobRow.title}" status to ${nextStatus}`,
      });

      return jsonResponse(req, { posting_status: nextStatus, is_active: isActive });
    }

    if (input.action === 'list_applicants') {
      let query = supabaseAdmin
        .from('job_applications')
        .select(
          'id, job_id, cv_id, status, cover_note, screening_answers, employer_notes, rating, viewed_at, status_changed_at, created_at, jobs!inner(id, title, slug, employer_id), cvs(id, original_name, file_name, parse_status), candidates!inner(id, full_name, email, phone, location, postcode_area, headline, current_title, years_experience, skills, certifications, methodologies, sectors, notice_period, right_to_work_uk, summary, parsed_profile)'
        )
        .eq('jobs.employer_id', employer.id)
        .neq('status', 'withdrawn')
        .order('created_at', { ascending: false });

      if (input.jobId) {
        query = query.eq('job_id', input.jobId);
      }

      const { data: apps, error: appsErr } = await query;
      if (appsErr) {
        return jsonResponse(req, { error: 'Failed to load applicants.' }, 500);
      }

      return jsonResponse(req, { applications: apps ?? [] });
    }

    if (input.action === 'update_application') {
      const { data: appRow } = await supabaseAdmin
        .from('job_applications')
        .select(
          'id, status, viewed_at, jobs!inner(id, title, employer_id), candidates!inner(id, full_name, email)'
        )
        .eq('id', input.applicationId)
        .eq('jobs.employer_id', employer.id)
        .maybeSingle();

      if (!appRow) {
        return jsonResponse(req, { error: 'Application not found for your company.' }, 404);
      }

      if (appRow.status === 'withdrawn') {
        return jsonResponse(req, { error: 'Withdrawn applications cannot be modified.' }, 400);
      }

      const updates: Record<string, unknown> = {};
      if (!appRow.viewed_at) updates.viewed_at = new Date().toISOString();
      if (input.employer_notes !== undefined) updates.employer_notes = input.employer_notes;
      if (input.rating !== undefined) updates.rating = input.rating;

      const statusChanged = input.status !== undefined && input.status !== appRow.status;
      if (statusChanged && input.status) {
        updates.status = input.status;
        updates.status_changed_at = new Date().toISOString();
      }

      const { data: updatedApp, error: updErr } = await supabaseAdmin
        .from('job_applications')
        .update(updates)
        .eq('id', appRow.id)
        .select('id, status, employer_notes, rating, viewed_at, status_changed_at')
        .single();

      if (updErr || !updatedApp) {
        return jsonResponse(req, { error: 'Failed to update application.' }, 500);
      }

      if (statusChanged && input.status) {
        await supabaseAdmin.from('application_events').insert({
          application_id: appRow.id,
          actor_id: user.id,
          event_type: 'status_changed',
          from_status: appRow.status,
          to_status: input.status,
          note: `Status updated by ${employer.name}`,
        });

        const cand = appRow.candidates as unknown as { full_name?: string; email?: string } | null;
        const jobInfo = appRow.jobs as unknown as { title?: string } | null;

        if (cand?.email) {
          await sendTemplatedEmail(supabaseAdmin, {
            to: cand.email,
            templateKey: 'application_status',
            variables: {
              candidate_name: cand.full_name || 'Candidate',
              job_title: jobInfo?.title || 'PM Role',
              company_name: employer.name,
              new_status: input.status,
            },
          });
        }
      }

      return jsonResponse(req, { application: updatedApp });
    }

    if (input.action === 'bulk_reject_applications') {
      const { data: rows } = await supabaseAdmin
        .from('job_applications')
        .select('id, status, jobs!inner(id, title, employer_id), candidates!inner(full_name, email)')
        .in('id', input.applicationIds)
        .eq('jobs.employer_id', employer.id);

      const eligible = (rows ?? []).filter(
        (r) => r.status !== 'withdrawn' && r.status !== 'rejected' && r.status !== 'hired'
      );

      if (eligible.length === 0) {
        return jsonResponse(req, { updated: 0 });
      }

      const nowIso = new Date().toISOString();
      const ids = eligible.map((r) => r.id);

      await supabaseAdmin
        .from('job_applications')
        .update({ status: 'rejected', status_changed_at: nowIso })
        .in('id', ids);

      await supabaseAdmin.from('application_events').insert(
        eligible.map((r) => ({
          application_id: r.id,
          actor_id: user.id,
          event_type: 'bulk_rejected',
          from_status: r.status,
          to_status: 'rejected',
          note: input.note || `Rejected by ${employer.name}`,
        }))
      );

      for (const r of eligible) {
        const cand = r.candidates as unknown as { full_name?: string; email?: string } | null;
        const jobInfo = r.jobs as unknown as { title?: string } | null;
        if (cand?.email) {
          await sendTemplatedEmail(supabaseAdmin, {
            to: cand.email,
            templateKey: 'application_status',
            variables: {
              candidate_name: cand.full_name || 'Candidate',
              job_title: jobInfo?.title || 'PM Role',
              company_name: employer.name,
              new_status: 'rejected',
            },
          });
        }
      }

      await supabaseAdmin.from('admin_logs').insert({
        actor_id: user.id,
        actor_email: profile.email,
        actor_role: profile.role,
        action: 'employer.bulk_reject',
        entity_type: 'employer',
        entity_id: employer.id,
        summary: `Bulk rejected ${eligible.length} applications`,
      });

      return jsonResponse(req, { updated: eligible.length });
    }

    return jsonResponse(req, { error: 'Unsupported action.' }, 400);
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse(req, { error: err.message }, err.status);
    }
    return jsonResponse(req, { error: 'Internal server error.' }, 500);
  }
});
