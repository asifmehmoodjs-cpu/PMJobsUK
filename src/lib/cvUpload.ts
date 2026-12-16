import { callEdgeFunction, getSupabaseBrowserClient } from '../../lib/supabase/client';
import type { CvRecord } from '../../lib/supabase/types';

export const MAX_CV_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXT = new Set(['pdf', 'docx']);
const PDF_MIME = 'application/pdf';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export function validateCvFileClient(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED_EXT.has(ext)) {
    return 'Only PDF (.pdf) or Word (.docx) CV files are accepted.';
  }
  if (file.size === 0 || file.size > MAX_CV_SIZE_BYTES) {
    return 'CV file must be under 5MB.';
  }
  return null;
}

export async function uploadAndParseCandidateCv(
  userId: string,
  file: File,
  setAsDefault: boolean
): Promise<{
  cvId: string | null;
  parseError: string | null;
  needsOcr: boolean;
  fatalError: string | null;
}> {
  const validationErr = validateCvFileClient(file);
  if (validationErr) {
    return { cvId: null, parseError: null, needsOcr: false, fatalError: validationErr };
  }

  const ext = file.name.split('.').pop()?.toLowerCase() === 'docx' ? 'docx' : 'pdf';
  const mimeType = ext === 'docx' ? DOCX_MIME : PDF_MIME;
  const uuid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  const storagePath = `${userId}/${uuid}.${ext}`;
  const supabase = getSupabaseBrowserClient();

  const { error: uploadErr } = await supabase.storage.from('cvs').upload(storagePath, file, {
    contentType: mimeType,
    upsert: false,
  });

  if (uploadErr) {
    return {
      cvId: null,
      parseError: null,
      needsOcr: false,
      fatalError: uploadErr.message || 'Could not upload file to private CV storage.',
    };
  }

  if (setAsDefault) {
    await supabase.from('cvs').update({ is_default: false }).eq('user_id', userId);
  }

  const { data: insertedCv, error: dbErr } = await supabase
    .from('cvs')
    .insert({
      user_id: userId,
      file_name: `${uuid}.${ext}`,
      original_name: file.name.slice(0, 180),
      storage_path: storagePath,
      mime_type: mimeType,
      file_size_bytes: file.size,
      parse_status: 'pending',
      is_default: setAsDefault,
    })
    .select('id')
    .single();

  if (dbErr || !insertedCv) {
    await supabase.storage.from('cvs').remove([storagePath]);
    return {
      cvId: null,
      parseError: null,
      needsOcr: false,
      fatalError: dbErr?.message || 'Failed to register uploaded CV.',
    };
  }

  const parseRes = await callEdgeFunction<{
    cv?: Partial<CvRecord>;
    needs_ocr?: boolean;
    message?: string;
  }>('parse-cv', {
    method: 'POST',
    body: { cvId: insertedCv.id },
  });

  if (parseRes.error) {
    return {
      cvId: insertedCv.id,
      parseError: parseRes.error,
      needsOcr: false,
      fatalError: null,
    };
  }

  return {
    cvId: insertedCv.id,
    parseError: parseRes.data?.needs_ocr ? parseRes.data.message || 'Scanned PDF detected.' : null,
    needsOcr: Boolean(parseRes.data?.needs_ocr),
    fatalError: null,
  };
}
