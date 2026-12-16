import {
  buildCorsHeaders,
  handleCorsPreflight,
  HttpError,
  jsonResponse,
  requireAuthenticatedCaller,
} from '../_shared/auth.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return handleCorsPreflight(req);
  }

  const { originAllowed } = buildCorsHeaders(req);
  if (!originAllowed) {
    return jsonResponse(req, { error: 'Origin not allowed.' }, 403);
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return jsonResponse(req, { error: 'Method not allowed. Use GET or POST.' }, 405);
  }

  try {
    const { user, supabaseAdmin } = await requireAuthenticatedCaller(req);

    const [
      profileRes,
      cvsRes,
      analysesRes,
      savedJobsRes,
      applicationsRes,
      alertsRes,
      userCertsRes,
    ] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select(
          'id, email, full_name, role, onboarding_completed, current_title, years_experience, sectors, methodologies, certifications, location, postcode_area, search_radius_miles, work_preference, target_salary_min, target_day_rate_min, created_at, updated_at'
        )
        .eq('id', user.id)
        .single(),
      supabaseAdmin
        .from('cvs')
        .select('id, file_name, mime_type, file_size_bytes, is_deleted, expires_at, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('cv_analyses')
        .select(
          'id, cv_id, job_id, job_title_target, overall_score, sub_scores, missing_keywords, missing_certifications, quantified_check, rewritten_summary, improved_bullets, formatting_warnings, verification_flags, created_at'
        )
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('saved_jobs')
        .select('id, job_id, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('applications')
        .select('id, job_id, title, company, location, apply_url, status, salary_or_rate, notes, follow_up_date, applied_at, created_at, updated_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('job_alerts')
        .select('id, name, keywords, location, radius_miles, job_type, remote_type, min_salary, min_day_rate, frequency, is_active, last_sent_at, created_at, updated_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      supabaseAdmin
        .from('user_certifications')
        .select('id, certification_id, custom_name, credential_id, obtained_at, expires_at, reminder_days_before, status, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
    ]);

    const firstError =
      profileRes.error ||
      cvsRes.error ||
      analysesRes.error ||
      savedJobsRes.error ||
      applicationsRes.error ||
      alertsRes.error ||
      userCertsRes.error;

    if (firstError) {
      return jsonResponse(req, { error: 'Failed to compile personal data export.' }, 500);
    }

    return jsonResponse(req, {
      exported_at: new Date().toISOString(),
      uk_gdpr_basis: 'UK GDPR Article 15 / Article 20 Personal Data Export',
      profile: profileRes.data,
      cvs: cvsRes.data ?? [],
      cv_analyses: analysesRes.data ?? [],
      saved_jobs: savedJobsRes.data ?? [],
      applications: applicationsRes.data ?? [],
      job_alerts: alertsRes.data ?? [],
      user_certifications: userCertsRes.data ?? [],
    });
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse(req, { error: err.message }, err.status);
    }
    return jsonResponse(req, { error: 'Internal server error.' }, 500);
  }
});
