import { z } from 'https://esm.sh/zod@3.24.2';
import {
  buildCorsHeaders,
  handleCorsPreflight,
  HttpError,
  jsonResponse,
  requireAuthenticatedCaller,
} from '../_shared/auth.ts';
import { checkRateLimit } from '../_shared/crypto.ts';
import { sendTemplatedEmail } from '../_shared/email.ts';

const ApplyBodySchema = z.object({
  jobId: z.string().uuid(),
  cvId: z.string().uuid(),
  coverNote: z.string().max(3000).optional().default(''),
  screeningAnswers: z
    .array(
      z.object({
        question: z.string().min(1).max(300),
        answer: z.string().max(1000),
      })
    )
    .max(3)
    .optional()
    .default([]),
  consentAccepted: z.literal(true, {
    errorMap: () => ({ message: 'You must agree to share your CV and profile with the employer.' }),
  }),
  consentVersion: z.string().max(24).optional().default('v1'),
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
    const { user, profile, supabaseAdmin } = await requireAuthenticatedCaller(req);

    // Rate limit: 20 on-platform applications per user per day
    const limit = await checkRateLimit(supabaseAdmin, `apply:${user.id}`, 86400, 20);
    if (!limit.allowed) {
      return jsonResponse(
        req,
        { error: 'Daily application limit reached (20 applications per 24 hours).' },
        429
      );
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = ApplyBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse(
        req,
        { error: 'Invalid application submission.', details: parsed.error.flatten().fieldErrors },
        400
      );
    }

    const { jobId, cvId, coverNote, screeningAnswers, consentVersion } = parsed.data;

    // 1. Validate job eligibility
    const { data: job, error: jobErr } = await supabaseAdmin
      .from('jobs')
      .select(
        'id, title, company, location, slug, salary_min, salary_max, day_rate_min, day_rate_max, is_active, posting_status, apply_method, application_deadline, employer_id, employers(id, name, contact_email, status)'
      )
      .eq('id', jobId)
      .maybeSingle();

    if (jobErr || !job || !job.is_active || job.posting_status !== 'published') {
      return jsonResponse(req, { error: 'This job listing is no longer accepting applications.' }, 404);
    }

    if (job.apply_method !== 'on_platform') {
      return jsonResponse(
        req,
        { error: 'This role accepts applications through the external employer link only.' },
        400
      );
    }

    if (job.application_deadline && new Date(job.application_deadline).getTime() < Date.now()) {
      return jsonResponse(req, { error: 'The application deadline for this role has passed.' }, 400);
    }

    // 2. Validate CV ownership
    const { data: cvRow, error: cvErr } = await supabaseAdmin
      .from('cvs')
      .select('id, user_id, candidate_id, is_deleted, original_name, file_name')
      .eq('id', cvId)
      .maybeSingle();

    if (cvErr || !cvRow || cvRow.is_deleted) {
      return jsonResponse(req, { error: 'Selected CV could not be found.' }, 404);
    }

    let ownsCv = cvRow.user_id === user.id;

    // 3. Ensure candidate record exists for this user
    let { data: candidate } = await supabaseAdmin
      .from('candidates')
      .select('id, full_name, email')
      .eq('user_id', user.id)
      .maybeSingle();

    if (!candidate && cvRow.candidate_id) {
      const { data: linkedCand } = await supabaseAdmin
        .from('candidates')
        .select('id, full_name, email, user_id')
        .eq('id', cvRow.candidate_id)
        .maybeSingle();

      if (linkedCand && linkedCand.user_id === user.id) {
        candidate = linkedCand;
        ownsCv = true;
      }
    }

    if (!ownsCv) {
      return jsonResponse(req, { error: 'Forbidden: you may only apply with your own uploaded CV.' }, 403);
    }

    if (!candidate) {
      const { data: fullProf } = await supabaseAdmin
        .from('profiles')
        .select(
          'full_name, email, current_title, years_experience, location, postcode_area, sectors, methodologies, certifications, work_preference, target_salary_min, target_day_rate_min'
        )
        .eq('id', user.id)
        .single();

      const { data: createdCand, error: createCandErr } = await supabaseAdmin
        .from('candidates')
        .insert({
          user_id: user.id,
          full_name: fullProf?.full_name || profile.full_name || '',
          email: (fullProf?.email || profile.email || user.email || '').toLowerCase(),
          location: fullProf?.location || '',
          postcode_area: fullProf?.postcode_area || '',
          current_title: fullProf?.current_title || '',
          years_experience: fullProf?.years_experience ?? null,
          sectors: fullProf?.sectors ?? [],
          methodologies: fullProf?.methodologies ?? [],
          certifications: fullProf?.certifications ?? [],
          work_preference: fullProf?.work_preference || 'both',
          salary_expectation: fullProf?.target_salary_min ?? null,
          day_rate_expectation: fullProf?.target_day_rate_min ?? null,
          source: 'self_signup',
          lawful_basis: 'consent',
          consent_given_at: new Date().toISOString(),
          visible_to_employers: false,
          status: 'active',
          created_by: user.id,
        })
        .select('id, full_name, email')
        .single();

      if (createCandErr || !createdCand) {
        return jsonResponse(req, { error: 'Could not initialise candidate record for application.' }, 500);
      }
      candidate = createdCand;
    }

    if (!cvRow.candidate_id && candidate.id) {
      await supabaseAdmin.from('cvs').update({ candidate_id: candidate.id }).eq('id', cvRow.id);
    }

    // 4. Prevent duplicate application for same job + candidate
    const { data: existingApp } = await supabaseAdmin
      .from('job_applications')
      .select('id, status')
      .eq('job_id', job.id)
      .eq('candidate_id', candidate.id)
      .maybeSingle();

    if (existingApp) {
      return jsonResponse(
        req,
        { error: 'You have already submitted an application for this role.' },
        409
      );
    }

    const nowIso = new Date().toISOString();

    // 5. Insert job_applications
    const { data: createdApp, error: appInsertErr } = await supabaseAdmin
      .from('job_applications')
      .insert({
        job_id: job.id,
        candidate_id: candidate.id,
        user_id: user.id,
        cv_id: cvRow.id,
        status: 'new',
        cover_note: coverNote.trim(),
        screening_answers: screeningAnswers,
        consent_given_at: nowIso,
        consent_text_version: consentVersion,
        source: 'self',
        submitted_by: user.id,
        status_changed_at: nowIso,
      })
      .select('id, status, created_at')
      .single();

    if (appInsertErr || !createdApp) {
      return jsonResponse(req, { error: 'Failed to submit application.' }, 500);
    }

    // 6. Insert application_events
    await supabaseAdmin.from('application_events').insert({
      application_id: createdApp.id,
      actor_id: user.id,
      event_type: 'submitted',
      from_status: null,
      to_status: 'new',
      note: 'Submitted on PMJobsUK with explicit CV sharing consent.',
    });

    // 7. Mirror into candidate personal tracker (`applications`) as 'applied'
    const salarySummary = job.day_rate_min
      ? `£${job.day_rate_min}${job.day_rate_max ? `–£${job.day_rate_max}` : ''}/day`
      : job.salary_min
      ? `£${job.salary_min.toLocaleString('en-GB')}${job.salary_max ? `–£${job.salary_max.toLocaleString('en-GB')}` : ''}`
      : '';

    const { data: trackerRow } = await supabaseAdmin
      .from('applications')
      .select('id')
      .eq('user_id', user.id)
      .eq('job_id', job.id)
      .maybeSingle();

    if (trackerRow) {
      await supabaseAdmin
        .from('applications')
        .update({ status: 'applied', applied_at: nowIso })
        .eq('id', trackerRow.id);
    } else {
      await supabaseAdmin.from('applications').insert({
        user_id: user.id,
        job_id: job.id,
        title: job.title,
        company: job.company,
        location: job.location,
        apply_url: `/jobs/${job.slug}`,
        status: 'applied',
        salary_or_rate: salarySummary,
        applied_at: nowIso,
      });
    }

    // 8. Send notification emails (links to dashboard only — never attach CV)
    const employer = job.employers as unknown as {
      name?: string;
      contact_email?: string;
    } | null;
    const companyName = employer?.name || job.company;
    const candidateName = candidate.full_name || profile.full_name || 'Candidate';

    await sendTemplatedEmail(supabaseAdmin, {
      to: candidate.email || profile.email,
      templateKey: 'application_received',
      variables: {
        candidate_name: candidateName,
        job_title: job.title,
        company_name: companyName,
      },
    });

    if (employer?.contact_email) {
      await sendTemplatedEmail(supabaseAdmin, {
        to: employer.contact_email,
        templateKey: 'new_application',
        variables: {
          candidate_name: candidateName,
          job_title: job.title,
          company_name: companyName,
        },
      });
    }

    return jsonResponse(
      req,
      {
        application: createdApp,
        message: 'Application submitted successfully.',
      },
      201
    );
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse(req, { error: err.message }, err.status);
    }
    return jsonResponse(req, { error: 'Internal server error.' }, 500);
  }
});
