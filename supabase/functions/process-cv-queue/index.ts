import {
  buildCorsHeaders,
  getServiceSupabase,
  handleCorsPreflight,
  jsonResponse,
} from '../_shared/auth.ts';
import { verifyCronSecret } from '../_shared/crypto.ts';
import { parseCvDocument, upsertCandidateFromParsedCv } from '../_shared/cv-parser.ts';

const BATCH_LIMIT = 5;

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return handleCorsPreflight(req);
  }

  const { originAllowed } = buildCorsHeaders(req);
  if (!originAllowed) {
    return jsonResponse(req, { error: 'Origin not allowed.' }, 403);
  }

  if (req.method !== 'POST' && req.method !== 'GET') {
    return jsonResponse(req, { error: 'Method not allowed.' }, 405);
  }

  if (!verifyCronSecret(req)) {
    return jsonResponse(req, { error: 'Unauthorized: valid CRON_SECRET required.' }, 401);
  }

  const supabaseAdmin = getServiceSupabase();

  const { data: pendingRows, error } = await supabaseAdmin
    .from('cvs')
    .select('id, user_id, candidate_id, storage_path')
    .eq('parse_status', 'pending')
    .eq('is_deleted', false)
    .not('storage_path', 'is', null)
    .order('created_at', { ascending: true })
    .limit(BATCH_LIMIT);

  if (error) {
    return jsonResponse(req, { error: 'Failed to query pending CVs.' }, 500);
  }

  const results: Array<{ id: string; status: string; error?: string }> = [];

  for (const row of pendingRows ?? []) {
    try {
      await supabaseAdmin
        .from('cvs')
        .update({ parse_status: 'processing', parse_error: '' })
        .eq('id', row.id);

      const { data: blob, error: dlErr } = await supabaseAdmin.storage
        .from('cvs')
        .download(row.storage_path);

      if (dlErr || !blob) {
        throw new Error('Could not download CV file from private storage.');
      }

      const bytes = new Uint8Array(await blob.arrayBuffer());
      const parsedResult = await parseCvDocument(supabaseAdmin, bytes);

      if (parsedResult.parseStatus === 'needs_ocr') {
        await supabaseAdmin
          .from('cvs')
          .update({
            parsed_text: parsedResult.rawText,
            parse_status: 'needs_ocr',
            parse_method: parsedResult.parseMethod,
            parse_confidence: 0,
            parse_error: parsedResult.parseError,
            parsed_at: new Date().toISOString(),
          })
          .eq('id', row.id);

        results.push({ id: row.id, status: 'needs_ocr' });
        continue;
      }

      const candidateId = parsedResult.parsedData
        ? await upsertCandidateFromParsedCv(supabaseAdmin, {
            cvRow: {
              id: row.id,
              user_id: row.user_id,
              candidate_id: row.candidate_id,
            },
            parsed: parsedResult.parsedData,
            sourceOverride: row.user_id ? 'self_signup' : 'admin_upload',
            actorId: row.user_id ?? null,
          })
        : row.candidate_id;

      await supabaseAdmin
        .from('cvs')
        .update({
          candidate_id: candidateId,
          parsed_text: parsedResult.rawText,
          parsed_json: parsedResult.parsedData ?? {},
          parse_status: 'parsed',
          parse_method: parsedResult.parseMethod,
          parse_confidence: parsedResult.parseConfidence,
          parse_error: '',
          parsed_at: new Date().toISOString(),
        })
        .eq('id', row.id);

      results.push({ id: row.id, status: 'parsed' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Queue processing failed.';
      await supabaseAdmin
        .from('cvs')
        .update({ parse_status: 'failed', parse_error: msg.slice(0, 300) })
        .eq('id', row.id);
      results.push({ id: row.id, status: 'failed', error: msg.slice(0, 120) });
    }
  }

  return jsonResponse(req, {
    processed: results.length,
    results,
  });
});
