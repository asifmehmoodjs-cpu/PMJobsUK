import { z } from 'https://esm.sh/zod@3.24.2';
import {
  buildCorsHeaders,
  handleCorsPreflight,
  HttpError,
  jsonResponse,
  requireAuthenticatedCaller,
} from '../_shared/auth.ts';

const GetCvUrlSchema = z.object({
  cvId: z.string().uuid(),
  applicationId: z.string().uuid().optional(),
  reason: z.string().max(160).optional().default('download'),
});

const STAFF_ROLES = new Set(['support', 'editor', 'admin', 'super_admin']);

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
    const parsed = GetCvUrlSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse(req, { error: 'A valid cvId UUID is required.' }, 400);
    }

    const { cvId, applicationId, reason } = parsed.data;

    const { data: cvRow, error: cvErr } = await supabaseAdmin
      .from('cvs')
      .select('id, user_id, candidate_id, storage_path, file_name, original_name, is_deleted')
      .eq('id', cvId)
      .maybeSingle();

    if (cvErr || !cvRow || cvRow.is_deleted || !cvRow.storage_path) {
      return jsonResponse(req, { error: 'CV file not found or has been removed.' }, 404);
    }

    let authorized = false;
    let verifiedApplicationId: string | null = applicationId ?? null;
    let accessorRole: string = profile.role;

    // 1. Candidate Owner
    if (cvRow.user_id && cvRow.user_id === user.id) {
      authorized = true;
      accessorRole = 'owner';
    } else if (cvRow.candidate_id) {
      const { data: ownCandidate } = await supabaseAdmin
        .from('candidates')
        .select('id')
        .eq('id', cvRow.candidate_id)
        .eq('user_id', user.id)
        .maybeSingle();
      if (ownCandidate) {
        authorized = true;
        accessorRole = 'owner';
      }
    }

    // 2. Staff
    if (!authorized && STAFF_ROLES.has(profile.role)) {
      authorized = true;
    }

    // 3. Approved Employer Member with an active application for their company's job
    if (!authorized) {
      const { data: memberships } = await supabaseAdmin
        .from('employer_members')
        .select('employer_id, employers!inner(id, status)')
        .eq('user_id', user.id);

      const approvedEmployerIds = (memberships ?? [])
        .filter((m) => {
          const emp = m.employers as unknown as { status?: string } | null;
          return emp?.status === 'approved';
        })
        .map((m) => m.employer_id as string);

      if (approvedEmployerIds.length > 0) {
        let appQuery = supabaseAdmin
          .from('job_applications')
          .select('id, status, jobs!inner(id, employer_id)')
          .eq('cv_id', cvId)
          .neq('status', 'withdrawn')
          .in('jobs.employer_id', approvedEmployerIds)
          .limit(1);

        if (applicationId) {
          appQuery = appQuery.eq('id', applicationId);
        }

        const { data: appMatch } = await appQuery.maybeSingle();
        if (appMatch) {
          authorized = true;
          verifiedApplicationId = appMatch.id as string;
          accessorRole = 'employer';
        }
      }
    }

    if (!authorized) {
      return jsonResponse(req, { error: 'Forbidden: you are not authorised to access this CV.' }, 403);
    }

    const downloadFilename = (cvRow.original_name || cvRow.file_name || 'candidate-cv').replace(
      /[^a-zA-Z0-9._-]/g,
      '_'
    );

    const { data: signed, error: signErr } = await supabaseAdmin.storage
      .from('cvs')
      .createSignedUrl(cvRow.storage_path, 120, { download: downloadFilename });

    if (signErr || !signed?.signedUrl) {
      return jsonResponse(req, { error: 'Failed to generate secure CV download link.' }, 500);
    }

    await supabaseAdmin.from('cv_access_logs').insert({
      application_id: verifiedApplicationId,
      candidate_id: cvRow.candidate_id,
      cv_id: cvRow.id,
      accessed_by: user.id,
      accessor_role: accessorRole,
      reason: reason.slice(0, 160),
    });

    return jsonResponse(req, {
      signedUrl: signed.signedUrl,
      expiresInSeconds: 120,
      fileName: downloadFilename,
    });
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse(req, { error: err.message }, err.status);
    }
    return jsonResponse(req, { error: 'Internal server error.' }, 500);
  }
});
