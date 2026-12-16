import { z } from 'https://esm.sh/zod@3.24.2';
import {
  buildCorsHeaders,
  getServiceSupabase,
  handleCorsPreflight,
  jsonResponse,
} from '../_shared/auth.ts';
import { checkRateLimit, sha256Hex } from '../_shared/crypto.ts';

const BodySchema = z.object({
  jobId: z.string().uuid(),
});

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  const { originAllowed } = buildCorsHeaders(req);
  if (!originAllowed) return jsonResponse(req, { error: 'Origin not allowed.' }, 403);
  if (req.method !== 'POST') return jsonResponse(req, { error: 'Method not allowed.' }, 405);

  try {
    const rawBody = await req.json().catch(() => null);
    const parsed = BodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse(req, { error: 'Valid jobId is required.' }, 400);
    }

    const supabaseAdmin = getServiceSupabase();

    // Derive visitor fingerprint without storing raw IP
    const ip =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('cf-connecting-ip') ||
      'anon';
    const ua = req.headers.get('user-agent') || 'browser';
    const authHeader = req.headers.get('authorization') ?? '';
    let callerId = '';
    if (authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (token) {
        const { data } = await supabaseAdmin.auth.getUser(token);
        if (data?.user?.id) callerId = data.user.id;
      }
    }

    const visitorHash = await sha256Hex(callerId || `${ip}|${ua}`);
    const burst = await checkRateLimit(supabaseAdmin, `click-burst:${visitorHash}`, 60, 20);
    if (!burst.allowed) {
      return jsonResponse(req, { error: 'Rate limit exceeded. Try again shortly.' }, 429);
    }

    const { data: job, error: jobErr } = await supabaseAdmin
      .from('jobs')
      .select('id, apply_url, apply_clicks, is_active, posting_status, expires_at')
      .eq('id', parsed.data.jobId)
      .single();

    if (jobErr || !job || !job.is_active || job.posting_status !== 'published') {
      return jsonResponse(req, { error: 'Job listing not found or inactive.' }, 404);
    }

    if (!job.apply_url || !job.apply_url.startsWith('https://')) {
      return jsonResponse(req, { error: 'Job apply URL is invalid.' }, 400);
    }

    const today = new Date().toISOString().slice(0, 10);
    const dedupeLimit = await checkRateLimit(
      supabaseAdmin,
      `click-day:${visitorHash}:${job.id}:${today}`,
      86400,
      1
    );

    if (dedupeLimit.allowed) {
      await supabaseAdmin
        .from('jobs')
        .update({ apply_clicks: (job.apply_clicks ?? 0) + 1 })
        .eq('id', job.id);
    }

    return jsonResponse(req, {
      counted: dedupeLimit.allowed,
      applyUrl: job.apply_url,
    });
  } catch {
    return jsonResponse(req, { error: 'Unable to track apply click.' }, 500);
  }
});
