import { z } from 'https://esm.sh/zod@3.24.2';
import {
  buildCorsHeaders,
  handleCorsPreflight,
  HttpError,
  jsonResponse,
  requireAuthenticatedCaller,
} from '../_shared/auth.ts';
import { getSettingBoolean, getSettingNumber } from '../_shared/email.ts';

const EmploymentEntrySchema = z.object({
  title: z.string().max(160).default(''),
  company: z.string().max(160).default(''),
  start: z.string().max(40).default(''),
  end: z.string().max(40).default(''),
  bullets: z.array(z.string().max(500)).max(15).default([]),
});

const EducationEntrySchema = z.object({
  institution: z.string().max(160).default(''),
  qualification: z.string().max(200).default(''),
  year: z.string().max(30).default(''),
});

const CandidateActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('get_dashboard_data'),
  }),
  z.object({
    action: z.literal('set_default_cv'),
    cvId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('delete_cv'),
    cvId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('withdraw_application'),
    applicationId: z.string().uuid(),
  }),
  z.object({
    action: z.literal('update_candidate_profile'),
    full_name: z.string().max(140).optional(),
    phone: z.string().max(40).optional(),
    location: z.string().max(120).optional(),
    postcode_area: z.string().max(12).optional(),
    headline: z.string().max(200).optional(),
    current_title: z.string().max(140).optional(),
    years_experience: z.number().int().min(0).max(60).nullable().optional(),
    skills: z.array(z.string().max(80)).max(50).optional(),
    certifications: z.array(z.string().max(120)).max(30).optional(),
    methodologies: z.array(z.string().max(60)).max(20).optional(),
    sectors: z.array(z.string().max(80)).max(20).optional(),
    work_preference: z.enum(['perm', 'contract', 'both']).optional(),
    salary_expectation: z.number().int().min(0).nullable().optional(),
    day_rate_expectation: z.number().int().min(0).nullable().optional(),
    notice_period: z.string().max(60).optional(),
    right_to_work_uk: z.boolean().nullable().optional(),
    summary: z.string().max(2000).optional(),
    visible_to_employers: z.boolean().optional(),
    employment_history: z.array(EmploymentEntrySchema).max(20).optional(),
    education: z.array(EducationEntrySchema).max(15).optional(),
  }),
]);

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
    const parsed = CandidateActionSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse(
        req,
        { error: 'Invalid request payload.', details: parsed.error.flatten().fieldErrors },
        400
      );
    }

    const input = parsed.data;

    // Ensure candidate record exists or look it up
    let { data: candidate } = await supabaseAdmin
      .from('candidates')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();

    if (input.action === 'get_dashboard_data') {
      const [{ data: cvs }, { data: apps }, aiParsingEnabled, cvRetentionDays] = await Promise.all([
        supabaseAdmin
          .from('cvs')
          .select(
            'id, file_name, original_name, mime_type, file_size_bytes, parse_status, parse_error, parse_method, parse_confidence, parsed_json, parsed_at, is_default, expires_at, created_at'
          )
          .eq('user_id', user.id)
          .eq('is_deleted', false)
          .order('is_default', { ascending: false })
          .order('created_at', { ascending: false }),
        supabaseAdmin
          .from('job_applications')
          .select(
            'id, job_id, cv_id, status, cover_note, screening_answers, consent_given_at, status_changed_at, created_at, jobs(id, title, slug, company, location, region, job_type, employers(name)), cvs(original_name, file_name)'
          )
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        getSettingBoolean(supabaseAdmin, 'ai_cv_parsing_enabled', true),
        getSettingNumber(supabaseAdmin, 'cv_retention_days', 365),
      ]);

      return jsonResponse(req, {
        candidate: candidate ?? null,
        cvs: cvs ?? [],
        jobApplications: apps ?? [],
        privacySettings: {
          aiCvParsingEnabled: aiParsingEnabled,
          cvRetentionDays,
        },
      });
    }

    if (input.action === 'set_default_cv') {
      const { data: targetCv } = await supabaseAdmin
        .from('cvs')
        .select('id, user_id, is_deleted')
        .eq('id', input.cvId)
        .maybeSingle();

      if (!targetCv || targetCv.is_deleted || targetCv.user_id !== user.id) {
        return jsonResponse(req, { error: 'CV not found.' }, 404);
      }

      await supabaseAdmin.from('cvs').update({ is_default: false }).eq('user_id', user.id);
      await supabaseAdmin.from('cvs').update({ is_default: true }).eq('id', input.cvId);

      return jsonResponse(req, { updated: true, defaultCvId: input.cvId });
    }

    if (input.action === 'delete_cv') {
      const { data: targetCv } = await supabaseAdmin
        .from('cvs')
        .select('id, user_id, storage_path, is_default')
        .eq('id', input.cvId)
        .maybeSingle();

      if (!targetCv || targetCv.user_id !== user.id) {
        return jsonResponse(req, { error: 'CV not found.' }, 404);
      }

      if (targetCv.storage_path) {
        await supabaseAdmin.storage.from('cvs').remove([targetCv.storage_path]);
      }

      await supabaseAdmin.from('cvs').delete().eq('id', targetCv.id);

      if (targetCv.is_default) {
        const { data: newest } = await supabaseAdmin
          .from('cvs')
          .select('id')
          .eq('user_id', user.id)
          .eq('is_deleted', false)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (newest) {
          await supabaseAdmin.from('cvs').update({ is_default: true }).eq('id', newest.id);
        }
      }

      return jsonResponse(req, { deleted: true });
    }

    if (input.action === 'withdraw_application') {
      const { data: appRow } = await supabaseAdmin
        .from('job_applications')
        .select('id, user_id, status')
        .eq('id', input.applicationId)
        .maybeSingle();

      if (!appRow || appRow.user_id !== user.id) {
        return jsonResponse(req, { error: 'Application not found.' }, 404);
      }

      if (appRow.status === 'withdrawn') {
        return jsonResponse(req, { error: 'Application is already withdrawn.' }, 400);
      }

      if (appRow.status === 'hired') {
        return jsonResponse(req, { error: 'Hired applications cannot be withdrawn.' }, 400);
      }

      const nowIso = new Date().toISOString();
      await supabaseAdmin
        .from('job_applications')
        .update({ status: 'withdrawn', status_changed_at: nowIso })
        .eq('id', appRow.id);

      await supabaseAdmin.from('application_events').insert({
        application_id: appRow.id,
        actor_id: user.id,
        event_type: 'withdrawn',
        from_status: appRow.status,
        to_status: 'withdrawn',
        note: 'Withdrawn by candidate; employer CV access revoked.',
      });

      return jsonResponse(req, { withdrawn: true, applicationId: appRow.id });
    }

    if (input.action === 'update_candidate_profile') {
      const { action: _action, employment_history, education, ...fields } = input;
      const editedFieldNames = Object.keys(fields);
      if (employment_history !== undefined) editedFieldNames.push('employment_history');
      if (education !== undefined) editedFieldNames.push('education');

      if (!candidate) {
        const { data: prof } = await supabaseAdmin
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .single();

        const { data: created, error: createErr } = await supabaseAdmin
          .from('candidates')
          .insert({
            user_id: user.id,
            email: (prof?.email || profile.email || '').toLowerCase(),
            full_name: fields.full_name ?? prof?.full_name ?? '',
            phone: fields.phone ?? '',
            location: fields.location ?? prof?.location ?? '',
            postcode_area: (fields.postcode_area ?? prof?.postcode_area ?? '').toUpperCase(),
            headline: fields.headline ?? '',
            current_title: fields.current_title ?? prof?.current_title ?? '',
            years_experience: fields.years_experience ?? prof?.years_experience ?? null,
            skills: fields.skills ?? [],
            certifications: fields.certifications ?? prof?.certifications ?? [],
            methodologies: fields.methodologies ?? prof?.methodologies ?? [],
            sectors: fields.sectors ?? prof?.sectors ?? [],
            work_preference: fields.work_preference ?? prof?.work_preference ?? 'both',
            salary_expectation: fields.salary_expectation ?? prof?.target_salary_min ?? null,
            day_rate_expectation: fields.day_rate_expectation ?? prof?.target_day_rate_min ?? null,
            notice_period: fields.notice_period ?? '',
            right_to_work_uk: fields.right_to_work_uk ?? null,
            summary: fields.summary ?? '',
            visible_to_employers: fields.visible_to_employers ?? false,
            parsed_profile: {
              employment_history: employment_history ?? [],
              education: education ?? [],
              manually_edited_fields: editedFieldNames,
            },
            source: 'self_signup',
            lawful_basis: 'consent',
            consent_given_at: new Date().toISOString(),
            created_by: user.id,
          })
          .select('*')
          .single();

        if (createErr || !created) {
          return jsonResponse(req, { error: 'Failed to create candidate profile.' }, 500);
        }
        candidate = created;
      } else {
        const currentParsedProfile =
          candidate.parsed_profile && typeof candidate.parsed_profile === 'object'
            ? (candidate.parsed_profile as Record<string, unknown>)
            : {};
        const prevEdited = Array.isArray(currentParsedProfile.manually_edited_fields)
          ? currentParsedProfile.manually_edited_fields.map(String)
          : [];
        const mergedEdited = Array.from(new Set([...prevEdited, ...editedFieldNames]));

        const updatePayload: Record<string, unknown> = {
          last_activity_at: new Date().toISOString(),
          parsed_profile: {
            ...currentParsedProfile,
            employment_history:
              employment_history !== undefined
                ? employment_history
                : currentParsedProfile.employment_history ?? [],
            education:
              education !== undefined ? education : currentParsedProfile.education ?? [],
            manually_edited_fields: mergedEdited,
          },
        };

        for (const [k, v] of Object.entries(fields)) {
          if (v !== undefined) {
            updatePayload[k] = k === 'postcode_area' && typeof v === 'string' ? v.toUpperCase() : v;
          }
        }

        const { data: updated, error: updErr } = await supabaseAdmin
          .from('candidates')
          .update(updatePayload)
          .eq('id', candidate.id)
          .select('*')
          .single();

        if (updErr || !updated) {
          return jsonResponse(req, { error: 'Failed to update candidate profile.' }, 500);
        }
        candidate = updated;
      }

      // Sync shared fields back to profiles table for consistency
      const profileSync: Record<string, unknown> = {};
      if (fields.full_name !== undefined) profileSync.full_name = fields.full_name;
      if (fields.current_title !== undefined) profileSync.current_title = fields.current_title;
      if (fields.years_experience !== undefined) profileSync.years_experience = fields.years_experience;
      if (fields.location !== undefined) profileSync.location = fields.location;
      if (fields.postcode_area !== undefined) profileSync.postcode_area = fields.postcode_area.toUpperCase();
      if (fields.work_preference !== undefined) profileSync.work_preference = fields.work_preference;
      if (fields.salary_expectation !== undefined) profileSync.target_salary_min = fields.salary_expectation;
      if (fields.day_rate_expectation !== undefined) profileSync.target_day_rate_min = fields.day_rate_expectation;
      if (fields.sectors !== undefined) profileSync.sectors = fields.sectors;
      if (fields.methodologies !== undefined) profileSync.methodologies = fields.methodologies;
      if (fields.certifications !== undefined) profileSync.certifications = fields.certifications;

      if (Object.keys(profileSync).length > 0) {
        await supabaseAdmin.from('profiles').update(profileSync).eq('id', user.id);
      }

      return jsonResponse(req, { candidate });
    }

    return jsonResponse(req, { error: 'Unsupported action.' }, 400);
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse(req, { error: err.message }, err.status);
    }
    return jsonResponse(req, { error: 'Internal server error.' }, 500);
  }
});
