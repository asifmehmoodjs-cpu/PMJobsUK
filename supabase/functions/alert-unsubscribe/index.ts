import { z } from 'https://esm.sh/zod@3.24.2';
import {
  buildCorsHeaders,
  getServiceSupabase,
  handleCorsPreflight,
  jsonResponse,
} from '../_shared/auth.ts';
import { escapeHtml } from '../_shared/email.ts';

const TokenSchema = z.string().trim().regex(/^[a-f0-9]{16,128}$/i, 'Invalid unsubscribe token');

function htmlPage(title: string, message: string, ok: boolean, status = 200): Response {
  const siteUrl = (Deno.env.get('SITE_URL') ?? '/').replace(/\/+$/, '');
  const html = `<!DOCTYPE html>
<html lang="en-GB">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} — PMJobsUK</title>
</head>
<body style="margin:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
  <div style="max-width:520px;margin:64px auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;overflow:hidden;">
    <div style="background:#1e3a8a;padding:20px 24px;color:#ffffff;">
      <p style="margin:0;font-size:12px;font-weight:700;color:#bfdbfe;">PMJobsUK</p>
      <h1 style="margin:6px 0 0;font-size:20px;">${escapeHtml(title)}</h1>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:${ok ? '#334155' : '#991b1b'};">${escapeHtml(message)}</p>
      <a href="${escapeHtml(siteUrl || '/')}/jobs" style="display:inline-block;background:#1e3a8a;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:10px 18px;border-radius:6px;">Browse UK PM Jobs</a>
    </div>
  </div>
</body>
</html>`;

  return new Response(html, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return handleCorsPreflight(req);
  const { originAllowed } = buildCorsHeaders(req);
  if (!originAllowed) return jsonResponse(req, { error: 'Origin not allowed.' }, 403);

  const wantsJson =
    req.method === 'POST' || (req.headers.get('accept') ?? '').includes('application/json');

  let rawToken = '';
  if (req.method === 'GET') {
    rawToken = new URL(req.url).searchParams.get('token') ?? '';
  } else if (req.method === 'POST') {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    rawToken = typeof body?.token === 'string' ? body.token : new URL(req.url).searchParams.get('token') ?? '';
  } else {
    return jsonResponse(req, { error: 'Method not allowed.' }, 405);
  }

  const parsed = TokenSchema.safeParse(rawToken);
  if (!parsed.success) {
    if (wantsJson) return jsonResponse(req, { error: 'Invalid or missing unsubscribe token.' }, 400);
    return htmlPage('Invalid Link', 'This job alert unsubscribe link is invalid or incomplete.', false, 400);
  }

  const supabaseAdmin = getServiceSupabase();
  const { data: alert } = await supabaseAdmin
    .from('job_alerts')
    .select('id, name, is_active')
    .eq('unsubscribe_token', parsed.data)
    .maybeSingle();

  if (!alert) {
    if (wantsJson) return jsonResponse(req, { error: 'Job alert not found.' }, 404);
    return htmlPage('Alert Not Found', 'We could not find a matching job alert for this unsubscribe link.', false, 404);
  }

  if (alert.is_active) {
    await supabaseAdmin.from('job_alerts').update({ is_active: false }).eq('id', alert.id);
  }

  if (wantsJson) {
    return jsonResponse(req, { ok: true, alertName: alert.name, unsubscribed: true });
  }

  return htmlPage(
    'Unsubscribed from Job Alert',
    `You have been unsubscribed from "${alert.name}". You can re-enable or manage alerts anytime from your PMJobsUK dashboard.`,
    true,
    200
  );
});
