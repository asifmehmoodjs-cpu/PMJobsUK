import { z } from 'https://esm.sh/zod@3.24.2';
import {
  buildCorsHeaders,
  handleCorsPreflight,
  HttpError,
  jsonResponse,
  requireRole,
} from '../_shared/auth.ts';
import { writeAdminLog } from '../_shared/admin-helpers.ts';

const MAX_MEDIA_BYTES = 2 * 1024 * 1024;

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
  if (bytes.length < 12 || bytes.byteLength > MAX_MEDIA_BYTES) return null;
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

const ActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('list'),
    search: z.string().max(120).optional().default(''),
  }),
  z.object({
    action: z.literal('upload'),
    fileName: z.string().trim().min(1).max(160),
    altText: z.string().trim().max(240).optional().default(''),
    base64Data: z.string().min(16).max(3_200_000),
  }),
  z.object({
    action: z.literal('update_alt'),
    id: z.string().uuid(),
    altText: z.string().trim().max(240),
  }),
  z.object({
    action: z.literal('check_usage'),
    id: z.string().uuid(),
  }),
  z.object({
    action: z.literal('delete'),
    id: z.string().uuid(),
  }),
]);

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  const { originAllowed } = buildCorsHeaders(req);
  if (!originAllowed) return jsonResponse(req, { error: 'Origin not allowed.' }, 403);
  if (req.method !== 'POST') return jsonResponse(req, { error: 'Method not allowed. Use POST.' }, 405);

  try {
    const { profile: actor, supabaseAdmin } = await requireRole(req, ['editor', 'admin', 'super_admin']);
    const raw = await req.json().catch(() => null);
    const parsed = ActionSchema.safeParse(raw);
    if (!parsed.success) {
      return jsonResponse(req, { error: 'Invalid media request payload.' }, 400);
    }

    const input = parsed.data;

    if (input.action === 'list') {
      let query = supabaseAdmin.from('media_assets').select('*').order('created_at', { ascending: false }).limit(200);
      const q = input.search.trim();
      if (q) {
        query = query.or(`file_name.ilike.%${q}%,alt_text.ilike.%${q}%`);
      }
      const { data, error } = await query;
      if (error) throw new HttpError(500, 'Failed to list media assets.');
      return jsonResponse(req, { assets: data ?? [] });
    }

    if (input.action === 'upload') {
      let bytes: Uint8Array;
      try {
        bytes = base64ToBytes(input.base64Data);
      } catch {
        throw new HttpError(400, 'Invalid base64 image payload.');
      }

      if (bytes.byteLength > MAX_MEDIA_BYTES) {
        throw new HttpError(400, 'Image exceeds the 2MB limit.');
      }

      const detected = detectImageMagicBytes(bytes);
      if (!detected) {
        throw new HttpError(400, 'Invalid image file. Only genuine JPG, PNG, and WebP files up to 2MB are allowed.');
      }

      const safeBase = input.fileName
        .replace(/\.[^.]+$/, '')
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .slice(0, 48) || 'image';
      const storagePath = `cms/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeBase}.${detected.ext}`;

      const { error: upErr } = await supabaseAdmin.storage
        .from('site-media')
        .upload(storagePath, bytes, { contentType: detected.mime, upsert: false });

      if (upErr) {
        throw new HttpError(500, 'Failed to upload image to site-media storage.');
      }

      const { data: pub } = supabaseAdmin.storage.from('site-media').getPublicUrl(storagePath);
      const publicUrl = pub.publicUrl;

      const { data: asset, error: insErr } = await supabaseAdmin
        .from('media_assets')
        .insert({
          file_name: input.fileName,
          storage_path: storagePath,
          public_url: publicUrl,
          mime_type: detected.mime,
          size_bytes: bytes.byteLength,
          alt_text: input.altText,
          uploaded_by: actor.id,
        })
        .select('*')
        .single();

      if (insErr || !asset) {
        await supabaseAdmin.storage.from('site-media').remove([storagePath]);
        throw new HttpError(500, 'Failed to record media metadata.');
      }

      await writeAdminLog(supabaseAdmin, actor, 'media.upload', 'media_asset', asset.id, `Uploaded media "${input.fileName}"`);
      return jsonResponse(req, { asset });
    }

    if (input.action === 'update_alt') {
      const { data: asset, error } = await supabaseAdmin
        .from('media_assets')
        .update({ alt_text: input.altText })
        .eq('id', input.id)
        .select('*')
        .single();
      if (error || !asset) throw new HttpError(404, 'Media asset not found.');
      await writeAdminLog(supabaseAdmin, actor, 'media.update_alt', 'media_asset', asset.id, `Updated alt text for "${asset.file_name}"`);
      return jsonResponse(req, { asset });
    }

    if (input.action === 'check_usage') {
      const { data: asset } = await supabaseAdmin
        .from('media_assets')
        .select('id, public_url')
        .eq('id', input.id)
        .single();
      if (!asset) throw new HttpError(404, 'Media asset not found.');

      const url = asset.public_url;
      const [{ data: pages }, { data: posts }] = await Promise.all([
        supabaseAdmin.from('pages').select('id, title, slug, og_image_url, content').limit(500),
        supabaseAdmin.from('posts').select('id, title, slug, cover_image_url, body_markdown').limit(500),
      ]);

      const usedIn: Array<{ type: string; title: string; slug: string }> = [];
      for (const p of pages ?? []) {
        const md = typeof (p.content as Record<string, unknown>)?.markdown === 'string'
          ? String((p.content as Record<string, unknown>).markdown)
          : '';
        if (p.og_image_url === url || md.includes(url)) {
          usedIn.push({ type: 'page', title: p.title, slug: p.slug });
        }
      }
      for (const post of posts ?? []) {
        if (post.cover_image_url === url || (post.body_markdown || '').includes(url)) {
          usedIn.push({ type: 'post', title: post.title, slug: post.slug });
        }
      }
      return jsonResponse(req, { usedIn });
    }

    if (input.action === 'delete') {
      const { data: asset } = await supabaseAdmin
        .from('media_assets')
        .select('id, file_name, storage_path')
        .eq('id', input.id)
        .single();
      if (!asset) throw new HttpError(404, 'Media asset not found.');

      await supabaseAdmin.storage.from('site-media').remove([asset.storage_path]);
      const { error } = await supabaseAdmin.from('media_assets').delete().eq('id', asset.id);
      if (error) throw new HttpError(500, 'Failed to delete media record.');

      await writeAdminLog(supabaseAdmin, actor, 'media.delete', 'media_asset', asset.id, `Deleted media "${asset.file_name}"`);
      return jsonResponse(req, { ok: true });
    }

    return jsonResponse(req, { error: 'Unsupported action.' }, 400);
  } catch (err) {
    if (err instanceof HttpError) return jsonResponse(req, { error: err.message }, err.status);
    return jsonResponse(req, { error: err instanceof Error ? err.message : 'Internal server error.' }, 500);
  }
});
