import { z } from 'https://esm.sh/zod@3.24.2';
import {
  buildCorsHeaders,
  getServiceSupabase,
  handleCorsPreflight,
  HttpError,
  jsonResponse,
  requireAuthenticatedCaller,
} from '../_shared/auth.ts';
import { checkRateLimit } from '../_shared/crypto.ts';
import { parseCvDocument, upsertCandidateFromParsedCv } from '../_shared/cv-parser.ts';

const ParseCvBodySchema = z.object({
  cvId: z.string().uuid(),
});

const STAFF_PARSE_ROLES = new Set(['editor', 'admin', 'super_admin']);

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

  let cvIdForError = '';

  try {
    const { user, profile, supabaseAdmin } = await requireAuthenticatedCaller(req);

    const rawBody = await req.json().catch(() => null);
    const parsedBody = ParseCvBodySchema.safeParse(rawBody);
    if (!parsedBody.success) {
      return jsonResponse(req, { error: 'A valid cvId UUID is required.' }, 400);
    }

    const cvId = parsedBody.data.cvId;

    const isStaff = STAFF_PARSE_ROLES.has(profile.role);
    if (!isStaff) {
      const limit = await checkRateLimit(supabaseAdmin, `parse-cv:${user.id}`, 3600, 20);
      if (!limit.allowed) {
        return jsonResponse(req, { error: 'Hourly CV parsing limit reached. Please try again shortly.' }, 429);
      }
    }

    const { data: cvRow, error: cvErr } = await supabaseAdmin
      .from('cvs')
      .select('id, user_id, candidate_id, storage_path, file_size_bytes, is_deleted')
      .eq('id', cvId)
      .maybeSingle();

    if (cvErr || !cvRow || cvRow.is_deleted) {
      return jsonResponse(req, { error: 'CV record not found.' }, 404);
    }

    if (!isStaff && cvRow.user_id !== user.id) {
      return jsonResponse(req, { error: 'Forbidden: you do not own this CV.' }, 403);
    }

    if (!cvRow.storage_path) {
      return jsonResponse(req, { error: 'CV file path is missing.' }, 400);
    }

    cvIdForError = cvId;

    await supabaseAdmin
      .from('cvs')
      .update({ parse_status: 'processing', parse_error: '' })
      .eq('id', cvId);

    const { data: fileBlob, error: dlErr } = await supabaseAdmin.storage
      .from('cvs')
      .download(cvRow.storage_path);

    if (dlErr || !fileBlob) {
      await supabaseAdmin
        .from('cvs')
        .update({ parse_status: 'failed', parse_error: 'Unable to download CV binary from private storage.' })
        .eq('id', cvId);
      return jsonResponse(req, { error: 'Failed to retrieve CV file from storage.' }, 500);
    }

    const bytes = new Uint8Array(await fileBlob.arrayBuffer());
    const result = await parseCvDocument(supabaseAdmin, bytes);

    if (result.parseStatus === 'needs_ocr') {
      const { data: updated } = await supabaseAdmin
        .from('cvs')
        .update({
          parsed_text: result.rawText,
          parse_status: 'needs_ocr',
          parse_method: result.parseMethod,
          parse_confidence: 0,
          parse_error: result.parseError,
          parsed_at: new Date().toISOString(),
        })
        .eq('id', cvId)
        .select('id, parse_status, parse_method, parse_confidence, parse_error, parsed_at, candidate_id')
        .single();

      return jsonResponse(req, {
        cv: updated,
        needs_ocr: true,
        message: result.parseError,
      });
    }

    const candidateId = result.parsedData
      ? await upsertCandidateFromParsedCv(supabaseAdmin, {
          cvRow: {
            id: cvRow.id,
            user_id: cvRow.user_id,
            candidate_id: cvRow.candidate_id,
          },
          parsed: result.parsedData,
          sourceOverride: cvRow.user_id ? 'self_signup' : 'admin_upload',
          actorId: user.id,
        })
      : cvRow.candidate_id;

    const { data: updatedCv, error: updErr } = await supabaseAdmin
      .from('cvs')
      .update({
        candidate_id: candidateId,
        parsed_text: result.rawText,
        parsed_json: result.parsedData ?? {},
        parse_status: 'parsed',
        parse_method: result.parseMethod,
        parse_confidence: result.parseConfidence,
        parse_error: '',
        parsed_at: new Date().toISOString(),
      })
      .eq('id', cvId)
      .select('id, candidate_id, parse_status, parse_method, parse_confidence, parsed_json, parsed_at')
      .single();

    if (updErr) {
      return jsonResponse(req, { error: 'Failed to save parsed CV output.' }, 500);
    }

    return jsonResponse(req, {
      cv: updatedCv,
      candidate_id: candidateId,
    });
  } catch (err) {
    if (err instanceof HttpError) {
      return jsonResponse(req, { error: err.message }, err.status);
    }
    const msg = err instanceof Error ? err.message : 'CV parsing failed.';
    if (cvIdForError) {
      try {
        const supabaseAdmin = getServiceSupabase();
        await supabaseAdmin
          .from('cvs')
          .update({ parse_status: 'failed', parse_error: msg.slice(0, 300) })
          .eq('id', cvIdForError);
      } catch {
        // Ignore secondary update error
      }
    }
    return jsonResponse(req, { error: msg }, 400);
  }
});
