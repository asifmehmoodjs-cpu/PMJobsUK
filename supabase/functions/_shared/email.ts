import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts';
import { checkRateLimit, decryptSecret } from './crypto.ts';

export interface SmtpConfig {
  configured: boolean;
  host: string;
  port: number;
  user: string;
  password: string;
  fromName: string;
  fromEmail: string;
}

export function escapeHtml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderTemplateString(
  template: string,
  variables: Record<string, string>,
  escapeValues: boolean,
  rawHtmlKeys: Set<string>
): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    const val = variables[key] ?? '';
    if (!escapeValues || rawHtmlKeys.has(key)) {
      return val;
    }
    return escapeHtml(val);
  });
}

function readJsonString(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return String(value);
  return '';
}

export async function loadSmtpConfig(supabaseAdmin: SupabaseClient): Promise<SmtpConfig> {
  const keys = [
    'smtp_host',
    'smtp_port',
    'smtp_user',
    'smtp_password',
    'smtp_from_name',
    'smtp_from_email',
    'smtp_config',
  ];

  const { data } = await supabaseAdmin
    .from('settings')
    .select('key, value, is_secret, encrypted_value')
    .in('key', keys);

  const map = new Map<
    string,
    { value: unknown; is_secret: boolean; encrypted_value: string | null }
  >((data ?? []).map((r) => [r.key, r]));

  const combined = map.get('smtp_config')?.value;
  const combinedObj =
    combined && typeof combined === 'object' && !Array.isArray(combined)
      ? (combined as Record<string, unknown>)
      : {};

  const host =
    readJsonString(map.get('smtp_host')?.value) || readJsonString(combinedObj.host);
  const portRaw =
    readJsonString(map.get('smtp_port')?.value) || readJsonString(combinedObj.port) || '587';
  const port = Number.parseInt(portRaw, 10) || 587;
  const user =
    readJsonString(map.get('smtp_user')?.value) || readJsonString(combinedObj.user);
  const fromName =
    readJsonString(map.get('smtp_from_name')?.value) ||
    readJsonString(combinedObj.from_name) ||
    'PMJobsUK';
  const fromEmail =
    readJsonString(map.get('smtp_from_email')?.value) ||
    readJsonString(combinedObj.from_email) ||
    user;

  let password = '';
  const pwRow = map.get('smtp_password');
  if (pwRow?.encrypted_value) {
    try {
      password = await decryptSecret(pwRow.encrypted_value);
    } catch {
      password = '';
    }
  } else if (!pwRow?.is_secret && typeof pwRow?.value === 'string') {
    password = pwRow.value;
  }

  const configured = Boolean(host && port > 0 && user && password && fromEmail);
  return {
    configured,
    host,
    port,
    user,
    password,
    fromName,
    fromEmail,
  };
}

export async function getSettingNumber(
  supabaseAdmin: SupabaseClient,
  key: string,
  fallback: number
): Promise<number> {
  const { data } = await supabaseAdmin
    .from('settings')
    .select('value')
    .eq('key', key)
    .maybeSingle();

  if (!data) return fallback;
  if (typeof data.value === 'number' && Number.isFinite(data.value)) return data.value;
  if (typeof data.value === 'string') {
    const parsed = Number(data.value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export async function getSettingBoolean(
  supabaseAdmin: SupabaseClient,
  key: string,
  fallback: boolean
): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from('settings')
    .select('value')
    .eq('key', key)
    .maybeSingle();

  if (!data) return fallback;
  if (typeof data.value === 'boolean') return data.value;
  if (typeof data.value === 'string') return data.value === 'true';
  return fallback;
}

export interface SendEmailResult {
  sent: boolean;
  skippedReason?: string;
  error?: string;
}

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function sendRawEmail(
  supabaseAdmin: SupabaseClient,
  params: {
    to: string;
    subject: string;
    html: string;
    text: string;
    skipDailyLimit?: boolean;
  }
): Promise<SendEmailResult> {
  const recipient = params.to.trim().toLowerCase();
  if (!SIMPLE_EMAIL_REGEX.test(recipient)) {
    return { sent: false, skippedReason: 'invalid_recipient' };
  }

  const smtp = await loadSmtpConfig(supabaseAdmin);
  if (!smtp.configured) {
    return { sent: false, skippedReason: 'smtp_not_configured' };
  }

  if (!params.skipDailyLimit) {
    const dailyLimit = await getSettingNumber(supabaseAdmin, 'daily_email_limit', 250);
    const limitCheck = await checkRateLimit(supabaseAdmin, 'email:daily', 86400, dailyLimit);
    if (!limitCheck.allowed) {
      await supabaseAdmin.from('admin_logs').insert({
        actor_id: null,
        actor_email: 'system@pmjobsuk',
        actor_role: 'system',
        action: 'email.rate_limited',
        entity_type: 'email',
        entity_id: '',
        summary: `Daily email limit (${dailyLimit}) reached; skipped send to ${recipient}`,
        metadata: { subject: params.subject },
      });
      return { sent: false, skippedReason: 'daily_email_limit_reached' };
    }
  }

  const client = new SMTPClient({
    connection: {
      hostname: smtp.host,
      port: smtp.port,
      tls: smtp.port === 465,
      auth: {
        username: smtp.user,
        password: smtp.password,
      },
    },
  });

  try {
    await client.send({
      from: `${smtp.fromName} <${smtp.fromEmail}>`,
      to: recipient,
      subject: params.subject,
      content: params.text,
      html: params.html,
    });
    return { sent: true };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'SMTP delivery failed';
    await supabaseAdmin.from('admin_logs').insert({
      actor_id: null,
      actor_email: 'system@pmjobsuk',
      actor_role: 'system',
      action: 'email.delivery_failed',
      entity_type: 'email',
      entity_id: '',
      summary: `Email send failed for ${recipient}: ${errMsg.slice(0, 180)}`,
      metadata: { subject: params.subject },
    });
    return { sent: false, error: errMsg };
  } finally {
    try {
      await client.close();
    } catch {
      // Ignore socket close error
    }
  }
}

export async function sendTemplatedEmail(
  supabaseAdmin: SupabaseClient,
  params: {
    to: string;
    templateKey: string;
    variables: Record<string, string>;
    rawHtmlKeys?: string[];
  }
): Promise<SendEmailResult> {
  const { data: tpl, error } = await supabaseAdmin
    .from('email_templates')
    .select('subject, html_body, text_body, is_active')
    .eq('template_key', params.templateKey)
    .maybeSingle();

  if (error || !tpl || !tpl.is_active) {
    return { sent: false, skippedReason: 'template_inactive_or_missing' };
  }

  const rawSet = new Set(params.rawHtmlKeys ?? []);
  const siteUrl = (Deno.env.get('SITE_URL') ?? 'https://pmjobsuk.co.uk').replace(/\/+$/, '');
  const mergedVars: Record<string, string> = {
    site_url: siteUrl,
    ...params.variables,
  };

  const subject = renderTemplateString(tpl.subject, mergedVars, false, new Set());
  const text = renderTemplateString(tpl.text_body, mergedVars, false, new Set());
  const html = renderTemplateString(tpl.html_body, mergedVars, true, rawSet);

  return await sendRawEmail(supabaseAdmin, {
    to: params.to,
    subject,
    html,
    text,
  });
}
