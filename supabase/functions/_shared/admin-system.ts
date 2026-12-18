import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { z } from 'https://esm.sh/zod@3.24.2';
import { type AuthProfile, HttpError } from './auth.ts';
import { decryptSecret } from './crypto.ts';
import { getSettingBoolean, getSettingNumber, sendRawEmail } from './email.ts';
import { getSettingsMap, upsertSetting, writeAdminLog } from './admin-helpers.ts';

function assertRole(actor: AuthProfile, allowed: AuthProfile['role'][]) {
  if (!allowed.includes(actor.role)) {
    throw new HttpError(403, 'Forbidden: insufficient role permissions for this action.');
  }
}

export async function handleSystemAction(
  supabaseAdmin: SupabaseClient,
  actor: AuthProfile,
  action: string,
  payload: Record<string, unknown>
) {
  if (action === 'list_applications') {
    assertRole(actor, ['support', 'admin', 'super_admin']);
    const status = typeof payload.status === 'string' ? payload.status : 'all';
    const jobId = typeof payload.jobId === 'string' ? payload.jobId : '';
    const employerId = typeof payload.employerId === 'string' ? payload.employerId : '';
    const search = typeof payload.search === 'string' ? payload.search.trim().toLowerCase() : '';

    let query = supabaseAdmin
      .from('job_applications')
      .select(
        'id, job_id, candidate_id, cv_id, status, source, rating, cover_note, status_changed_at, created_at, jobs(id, title, company, slug, employer_id, employers(id, name)), candidates(id, full_name, email, location, current_title), cvs(id, original_name)'
      )
      .order('created_at', { ascending: false })
      .limit(200);

    if (status !== 'all') query = query.eq('status', status);
    if (jobId) query = query.eq('job_id', jobId);

    const [{ data, error }, { data: jobs }, { data: employers }] = await Promise.all([
      query,
      supabaseAdmin.from('jobs').select('id, title, company').order('created_at', { ascending: false }).limit(100),
      supabaseAdmin.from('employers').select('id, name').order('name').limit(100),
    ]);

    if (error) throw new HttpError(500, 'Failed to load applications.');

    const filtered = (data ?? []).filter((row) => {
      const jobObj = row.jobs as unknown as { title?: string; company?: string; employer_id?: string | null } | null;
      const candObj = row.candidates as unknown as { full_name?: string; email?: string } | null;
      if (employerId && jobObj?.employer_id !== employerId) return false;
      if (search) {
        const hay = `${jobObj?.title || ''} ${jobObj?.company || ''} ${candObj?.full_name || ''} ${candObj?.email || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    return {
      applications: filtered,
      jobs: jobs ?? [],
      employers: employers ?? [],
    };
  }

  if (action === 'list_keyword_rules' || action === 'save_keyword_rule' || action === 'delete_keyword_rule') {
    assertRole(actor, ['editor', 'admin', 'super_admin']);

    if (action === 'list_keyword_rules') {
      const { data, error } = await supabaseAdmin
        .from('keyword_rules')
        .select('*')
        .order('rule_type')
        .order('pattern');
      if (error) throw new HttpError(500, 'Failed to load keyword rules.');
      return { rules: data ?? [] };
    }

    if (action === 'save_keyword_rule') {
      const parsed = z
        .object({
          id: z.string().uuid().optional(),
          rule_type: z.enum(['whitelist', 'blacklist', 'uk_location_include', 'uk_location_exclude']),
          pattern: z.string().trim().min(1).max(160),
          is_regex: z.boolean().default(false),
          category: z.string().trim().max(80).default(''),
          is_active: z.boolean().default(true),
          notes: z.string().trim().max(300).default(''),
        })
        .safeParse(payload.rule);
      if (!parsed.success) throw new HttpError(400, 'Invalid keyword rule payload.');
      const r = parsed.data;
      if (r.is_regex) {
        try {
          new RegExp(r.pattern, 'i');
        } catch {
          throw new HttpError(400, 'Invalid regular expression pattern.');
        }
      }

      if (r.id) {
        const { data: updated, error } = await supabaseAdmin
          .from('keyword_rules')
          .update({
            rule_type: r.rule_type,
            pattern: r.pattern,
            is_regex: r.is_regex,
            category: r.category,
            is_active: r.is_active,
            notes: r.notes,
          })
          .eq('id', r.id)
          .select('*')
          .single();
        if (error || !updated) throw new HttpError(500, 'Failed to update keyword rule.');
        await writeAdminLog(supabaseAdmin, actor, 'keyword_rule.update', 'keyword_rule', updated.id, `Updated ${r.rule_type}: ${r.pattern}`);
        return { rule: updated };
      }

      const { data: inserted, error } = await supabaseAdmin
        .from('keyword_rules')
        .insert({
          rule_type: r.rule_type,
          pattern: r.pattern,
          is_regex: r.is_regex,
          category: r.category,
          is_active: r.is_active,
          notes: r.notes,
        })
        .select('*')
        .single();
      if (error || !inserted) throw new HttpError(500, 'Failed to create keyword rule.');
      await writeAdminLog(supabaseAdmin, actor, 'keyword_rule.create', 'keyword_rule', inserted.id, `Created ${r.rule_type}: ${r.pattern}`);
      return { rule: inserted };
    }

    const ruleId = z.string().uuid().parse(payload.ruleId);
    const { error } = await supabaseAdmin.from('keyword_rules').delete().eq('id', ruleId);
    if (error) throw new HttpError(500, 'Failed to delete keyword rule.');
    await writeAdminLog(supabaseAdmin, actor, 'keyword_rule.delete', 'keyword_rule', ruleId, `Deleted keyword rule ${ruleId}`);
    return { ok: true };
  }

  if (action === 'get_email_config') {
    assertRole(actor, ['editor', 'admin', 'super_admin']);
    const isAdmin = actor.role === 'admin' || actor.role === 'super_admin';

    const { data: templates, error } = await supabaseAdmin
      .from('email_templates')
      .select('id, template_key, subject, html_body, text_body, variables, is_active, updated_at')
      .order('template_key');
    if (error) throw new HttpError(500, 'Failed to load email templates.');

    const dailyLimit = await getSettingNumber(supabaseAdmin, 'daily_email_limit', 250);
    let smtp: Record<string, unknown> | null = null;

    if (isAdmin) {
      const map = await getSettingsMap(supabaseAdmin, [
        'smtp_host',
        'smtp_port',
        'smtp_user',
        'smtp_password',
        'smtp_from_name',
        'smtp_from_email',
      ]);
      const pwRow = map.get('smtp_password');
      smtp = {
        host: String(map.get('smtp_host')?.value ?? ''),
        port: Number(map.get('smtp_port')?.value ?? 587) || 587,
        user: String(map.get('smtp_user')?.value ?? ''),
        from_name: String(map.get('smtp_from_name')?.value ?? 'PMJobsUK'),
        from_email: String(map.get('smtp_from_email')?.value ?? ''),
        password_masked: pwRow?.masked_preview || '',
        has_password: Boolean(pwRow?.encrypted_value),
        daily_email_limit: dailyLimit,
      };
    }

    return {
      templates: templates ?? [],
      daily_email_limit: dailyLimit,
      smtp,
    };
  }

  if (action === 'save_email_template') {
    assertRole(actor, ['editor', 'admin', 'super_admin']);
    const parsed = z
      .object({
        id: z.string().uuid(),
        subject: z.string().trim().min(2).max(200),
        html_body: z.string().trim().min(10).max(40000),
        text_body: z.string().trim().min(5).max(15000),
        is_active: z.boolean(),
      })
      .safeParse(payload);
    if (!parsed.success) throw new HttpError(400, 'Invalid email template payload.');

    const { data: updated, error } = await supabaseAdmin
      .from('email_templates')
      .update({
        subject: parsed.data.subject,
        html_body: parsed.data.html_body,
        text_body: parsed.data.text_body,
        is_active: parsed.data.is_active,
        updated_by: actor.id,
      })
      .eq('id', parsed.data.id)
      .select('id, template_key, subject, html_body, text_body, variables, is_active, updated_at')
      .single();

    if (error || !updated) throw new HttpError(500, 'Failed to save email template.');
    await writeAdminLog(
      supabaseAdmin,
      actor,
      'email_template.update',
      'email_template',
      updated.id,
      `Updated email template "${updated.template_key}"`
    );
    return { template: updated };
  }

  if (action === 'save_smtp_settings') {
    assertRole(actor, ['admin', 'super_admin']);
    const parsed = z
      .object({
        host: z.string().trim().min(2).max(200),
        port: z.number().int().min(1).max(65535),
        user: z.string().trim().min(1).max(200),
        password: z.string().max(300).optional().default(''),
        from_name: z.string().trim().min(1).max(120),
        from_email: z.string().trim().email().max(200),
        daily_email_limit: z.number().int().min(1).max(10000).default(250),
      })
      .safeParse(payload);
    if (!parsed.success) {
      throw new HttpError(400, `Invalid SMTP settings: ${parsed.error.issues[0]?.message || 'check fields'}`);
    }
    const d = parsed.data;

    await Promise.all([
      upsertSetting(supabaseAdmin, { key: 'smtp_host', value: d.host, updatedBy: actor.id }),
      upsertSetting(supabaseAdmin, { key: 'smtp_port', value: d.port, updatedBy: actor.id }),
      upsertSetting(supabaseAdmin, { key: 'smtp_user', value: d.user, updatedBy: actor.id }),
      upsertSetting(supabaseAdmin, { key: 'smtp_from_name', value: d.from_name, updatedBy: actor.id }),
      upsertSetting(supabaseAdmin, { key: 'smtp_from_email', value: d.from_email, updatedBy: actor.id }),
      upsertSetting(supabaseAdmin, { key: 'daily_email_limit', value: d.daily_email_limit, updatedBy: actor.id }),
    ]);

    if (d.password.trim()) {
      await upsertSetting(supabaseAdmin, {
        key: 'smtp_password',
        value: null,
        isSecret: true,
        secretPlaintext: d.password.trim(),
        description: 'Encrypted SMTP password for outbound transactional emails.',
        updatedBy: actor.id,
      });
    }

    await writeAdminLog(supabaseAdmin, actor, 'settings.smtp_update', 'settings', 'smtp', `Updated SMTP host=${d.host}, daily_limit=${d.daily_email_limit}`);
    return { ok: true };
  }

  if (action === 'send_test_email') {
    assertRole(actor, ['admin', 'super_admin']);
    const to = z.string().trim().email().parse(payload.to);
    const result = await sendRawEmail(supabaseAdmin, {
      to,
      subject: 'PMJobsUK SMTP Configuration Test',
      html: `<div style="font-family:Arial,sans-serif;padding:24px;color:#0f172a;"><h2 style="color:#1e3a8a;">PMJobsUK Test Email</h2><p>Your outbound SMTP configuration is working properly.</p><p style="font-size:12px;color:#64748b;">Triggered by ${actor.email} at ${new Date().toISOString()}</p></div>`,
      text: `PMJobsUK SMTP Test Email. Triggered by ${actor.email} at ${new Date().toISOString()}`,
      skipDailyLimit: true,
    });

    if (!result.sent) {
      throw new HttpError(400, result.error || result.skippedReason || 'Test email failed.');
    }
    await writeAdminLog(supabaseAdmin, actor, 'email.test_sent', 'email', '', `Sent SMTP test email to ${to}`);
    return { ok: true };
  }

  if (action === 'get_ai_settings') {
    assertRole(actor, ['admin', 'super_admin']);
    const keys = [
      'ai_endpoint',
      'ai_model',
      'ai_api_key',
      'ai_cv_parsing_enabled',
      'ai_monthly_cap_per_user',
      'ai_cv_parser_prompt',
      'ai_cv_optimiser_prompt',
      'ai_cover_letter_prompt',
      'ai_star_builder_prompt',
    ];
    const [map, { data: usageRows }] = await Promise.all([
      getSettingsMap(supabaseAdmin, keys),
      supabaseAdmin
        .from('cv_analyses')
        .select('id, user_id, job_title_target, overall_score, model_used, created_at')
        .order('created_at', { ascending: false })
        .limit(25),
    ]);

    const keyRow = map.get('ai_api_key');
    return {
      settings: {
        ai_endpoint: String(map.get('ai_endpoint')?.value ?? 'https://api.openai.com/v1'),
        ai_model: String(map.get('ai_model')?.value ?? 'gpt-4o-mini'),
        ai_api_key_masked: keyRow?.masked_preview || '',
        has_api_key: Boolean(keyRow?.encrypted_value),
        ai_cv_parsing_enabled: await getSettingBoolean(supabaseAdmin, 'ai_cv_parsing_enabled', true),
        ai_monthly_cap_per_user: Number(map.get('ai_monthly_cap_per_user')?.value ?? 10) || 10,
        ai_cv_parser_prompt: String(map.get('ai_cv_parser_prompt')?.value ?? ''),
        ai_cv_optimiser_prompt: String(map.get('ai_cv_optimiser_prompt')?.value ?? ''),
        ai_cover_letter_prompt: String(map.get('ai_cover_letter_prompt')?.value ?? ''),
        ai_star_builder_prompt: String(map.get('ai_star_builder_prompt')?.value ?? ''),
      },
      usage: (usageRows ?? []).map((u) => ({
        id: u.id,
        user_id: u.user_id,
        target_role: u.job_title_target || 'General UK PM',
        overall_score: u.overall_score,
        model_used: u.model_used,
        created_at: u.created_at,
      })),
    };
  }

  if (action === 'save_ai_settings') {
    assertRole(actor, ['admin', 'super_admin']);
    const parsed = z
      .object({
        ai_endpoint: z
          .string()
          .trim()
          .max(300)
          .refine((v) => !v || v.startsWith('https://'), { message: 'AI endpoint must start with https://' }),
        ai_model: z.string().trim().min(1).max(120),
        ai_api_key: z.string().max(400).optional().default(''),
        ai_cv_parsing_enabled: z.boolean(),
        ai_monthly_cap_per_user: z.number().int().min(1).max(500),
        ai_cv_parser_prompt: z.string().max(8000).default(''),
        ai_cv_optimiser_prompt: z.string().max(8000).default(''),
        ai_cover_letter_prompt: z.string().max(8000).default(''),
        ai_star_builder_prompt: z.string().max(8000).default(''),
      })
      .safeParse(payload);
    if (!parsed.success) {
      throw new HttpError(400, `Invalid AI settings: ${parsed.error.issues[0]?.message || 'check fields'}`);
    }
    const d = parsed.data;

    await Promise.all([
      upsertSetting(supabaseAdmin, { key: 'ai_endpoint', value: d.ai_endpoint.replace(/\/+$/, ''), updatedBy: actor.id }),
      upsertSetting(supabaseAdmin, { key: 'ai_model', value: d.ai_model, updatedBy: actor.id }),
      upsertSetting(supabaseAdmin, { key: 'ai_cv_parsing_enabled', value: d.ai_cv_parsing_enabled, updatedBy: actor.id }),
      upsertSetting(supabaseAdmin, { key: 'ai_monthly_cap_per_user', value: d.ai_monthly_cap_per_user, updatedBy: actor.id }),
      upsertSetting(supabaseAdmin, { key: 'ai_cv_parser_prompt', value: d.ai_cv_parser_prompt, updatedBy: actor.id }),
      upsertSetting(supabaseAdmin, { key: 'ai_cv_optimiser_prompt', value: d.ai_cv_optimiser_prompt, updatedBy: actor.id }),
      upsertSetting(supabaseAdmin, { key: 'ai_cover_letter_prompt', value: d.ai_cover_letter_prompt, updatedBy: actor.id }),
      upsertSetting(supabaseAdmin, { key: 'ai_star_builder_prompt', value: d.ai_star_builder_prompt, updatedBy: actor.id }),
    ]);

    if (d.ai_api_key.trim()) {
      await upsertSetting(supabaseAdmin, {
        key: 'ai_api_key',
        value: null,
        isSecret: true,
        secretPlaintext: d.ai_api_key.trim(),
        description: 'Encrypted API key for OpenAI-compatible AI provider.',
        updatedBy: actor.id,
      });
    }

    await writeAdminLog(supabaseAdmin, actor, 'settings.ai_update', 'settings', 'ai', `Updated AI settings (model=${d.ai_model}, cv_parsing=${d.ai_cv_parsing_enabled})`);
    return { ok: true };
  }

  if (action === 'test_ai_connection') {
    assertRole(actor, ['admin', 'super_admin']);
    const map = await getSettingsMap(supabaseAdmin, ['ai_endpoint', 'ai_model', 'ai_api_key']);
    const endpoint = (
      (typeof payload.ai_endpoint === 'string' && payload.ai_endpoint.trim()) ||
      String(map.get('ai_endpoint')?.value ?? '')
    )
      .trim()
      .replace(/\/+$/, '');
    const model = (
      (typeof payload.ai_model === 'string' && payload.ai_model.trim()) ||
      String(map.get('ai_model')?.value ?? 'gpt-4o-mini')
    ).trim();

    let apiKey = typeof payload.ai_api_key === 'string' ? payload.ai_api_key.trim() : '';
    if (!apiKey && map.get('ai_api_key')?.encrypted_value) {
      apiKey = await decryptSecret(map.get('ai_api_key')!.encrypted_value!);
    }

    if (!endpoint.startsWith('https://') || !apiKey) {
      throw new HttpError(400, 'Provide an HTTPS endpoint and valid API key before testing.');
    }

    const url = endpoint.endsWith('/chat/completions') ? endpoint : `${endpoint}/chat/completions`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          max_tokens: 16,
          messages: [{ role: 'user', content: 'Respond with OK.' }],
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new HttpError(400, `AI provider returned HTTP ${res.status}: ${text.slice(0, 180)}`);
      }
      const data = await res.json();
      const reply = String(data?.choices?.[0]?.message?.content ?? 'OK').trim();
      return { ok: true, message: `Connected to ${model} (${reply.slice(0, 40)})` };
    } finally {
      clearTimeout(timer);
    }
  }

  if (action === 'get_platform_settings') {
    assertRole(actor, ['admin', 'super_admin']);
    const keys = [
      'site_name',
      'logo_url',
      'primary_color',
      'contact_email',
      'analytics_id',
      'cookie_banner_text',
      'registration_enabled',
      'maintenance_mode',
      'employer_jobs_require_approval',
      'employer_auto_approve',
      'cv_retention_days',
      'application_retention_months',
      'candidate_inactive_months',
      'max_bulk_cv_upload',
      'uk_tax_rates',
    ];
    const map = await getSettingsMap(supabaseAdmin, keys);
    const defaultTaxRates = {
      tax_year: '2025/26 (Estimate)',
      personal_allowance: 12570,
      basic_rate_limit: 50270,
      higher_rate_limit: 125140,
      basic_rate: 0.2,
      higher_rate: 0.4,
      additional_rate: 0.45,
      employee_ni_main: 0.08,
      employee_ni_upper: 0.02,
      employer_ni_rate: 0.15,
      employer_ni_threshold: 5000,
      corp_tax_small: 0.19,
      dividend_allowance: 500,
      dividend_basic: 0.0875,
      dividend_higher: 0.3375,
      umbrella_weekly_margin: 25,
    };
    const rawTax = map.get('uk_tax_rates')?.value;
    const ukTaxRates =
      rawTax && typeof rawTax === 'object' ? { ...defaultTaxRates, ...(rawTax as Record<string, unknown>) } : defaultTaxRates;

    return {
      settings: {
        site_name: String(map.get('site_name')?.value ?? 'PMJobsUK'),
        logo_url: String(map.get('logo_url')?.value ?? ''),
        primary_color: String(map.get('primary_color')?.value ?? '#1e3a8a'),
        contact_email: String(map.get('contact_email')?.value ?? ''),
        analytics_id: String(map.get('analytics_id')?.value ?? ''),
        cookie_banner_text: String(map.get('cookie_banner_text')?.value ?? ''),
        registration_enabled: map.get('registration_enabled')?.value !== false,
        maintenance_mode: map.get('maintenance_mode')?.value === true,
        employer_jobs_require_approval: map.get('employer_jobs_require_approval')?.value !== false,
        employer_auto_approve: map.get('employer_auto_approve')?.value === true,
        cv_retention_days: Number(map.get('cv_retention_days')?.value ?? 365) || 365,
        application_retention_months: Number(map.get('application_retention_months')?.value ?? 12) || 12,
        candidate_inactive_months: Number(map.get('candidate_inactive_months')?.value ?? 24) || 24,
        max_bulk_cv_upload: Number(map.get('max_bulk_cv_upload')?.value ?? 25) || 25,
        uk_tax_rates: ukTaxRates,
      },
    };
  }

  if (action === 'save_platform_settings') {
    assertRole(actor, ['admin', 'super_admin']);
    const parsed = z
      .object({
        site_name: z.string().trim().min(2).max(100),
        logo_url: z.string().trim().max(400).default(''),
        primary_color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default('#1e3a8a'),
        contact_email: z.string().trim().max(160).default(''),
        analytics_id: z.string().trim().max(80).default(''),
        cookie_banner_text: z.string().trim().max(600).default(''),
        registration_enabled: z.boolean(),
        maintenance_mode: z.boolean(),
        employer_jobs_require_approval: z.boolean(),
        employer_auto_approve: z.boolean(),
        cv_retention_days: z.number().int().min(30).max(1825),
        application_retention_months: z.number().int().min(1).max(60),
        candidate_inactive_months: z.number().int().min(3).max(60),
        max_bulk_cv_upload: z.number().int().min(1).max(100),
        uk_tax_rates: z
          .object({
            tax_year: z.string().trim().min(2).max(40),
            personal_allowance: z.number().min(0).max(50000),
            basic_rate_limit: z.number().min(10000).max(200000),
            higher_rate_limit: z.number().min(50000).max(500000),
            basic_rate: z.number().min(0).max(1),
            higher_rate: z.number().min(0).max(1),
            additional_rate: z.number().min(0).max(1),
            employee_ni_main: z.number().min(0).max(1),
            employee_ni_upper: z.number().min(0).max(1),
            employer_ni_rate: z.number().min(0).max(1),
            employer_ni_threshold: z.number().min(0).max(50000),
            corp_tax_small: z.number().min(0).max(1),
            dividend_allowance: z.number().min(0).max(20000),
            dividend_basic: z.number().min(0).max(1),
            dividend_higher: z.number().min(0).max(1),
            umbrella_weekly_margin: z.number().min(0).max(500),
          })
          .optional(),
      })
      .safeParse(payload);
    if (!parsed.success) {
      throw new HttpError(400, `Invalid platform settings: ${parsed.error.issues[0]?.message || 'check fields'}`);
    }
    const d = parsed.data;
    await Promise.all(
      Object.entries(d)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => upsertSetting(supabaseAdmin, { key, value, updatedBy: actor.id }))
    );

    await writeAdminLog(supabaseAdmin, actor, 'settings.platform_update', 'settings', 'platform', 'Updated platform settings');
    return { ok: true };
  }

  if (action === 'get_system_health') {
    assertRole(actor, ['admin', 'super_admin']);
    const [
      dbHealthRes,
      latestFetchRun,
      latestAlert,
      latestCvParse,
      latestCertReminder,
      latestCleanup,
      recentErrors,
      cvsBytesRes,
      mediaBytesRes,
    ] = await Promise.all([
      supabaseAdmin.rpc('get_database_health'),
      supabaseAdmin
        .from('fetch_runs')
        .select('id, status, started_at, completed_at, new_count, error_count')
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from('alert_logs')
        .select('sent_at, status')
        .order('sent_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from('cvs')
        .select('parsed_at, parse_status')
        .not('parsed_at', 'is', null)
        .order('parsed_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from('user_certifications')
        .select('reminder_sent_at')
        .not('reminder_sent_at', 'is', null)
        .order('reminder_sent_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from('admin_logs')
        .select('created_at, summary')
        .eq('action', 'system.cleanup')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from('fetch_logs')
        .select('id, source_id, level, message, created_at')
        .eq('level', 'error')
        .order('created_at', { ascending: false })
        .limit(15),
      supabaseAdmin.from('cvs').select('file_size_bytes').eq('is_deleted', false).limit(5000),
      supabaseAdmin.from('media_assets').select('size_bytes').limit(2000),
    ]);

    const cvStorageBytes = (cvsBytesRes.data ?? []).reduce((sum, r) => sum + Number(r.file_size_bytes || 0), 0);
    const mediaStorageBytes = (mediaBytesRes.data ?? []).reduce((sum, r) => sum + Number(r.size_bytes || 0), 0);

    return {
      database: dbHealthRes.data ?? null,
      storage: {
        cvsCount: (cvsBytesRes.data ?? []).length,
        cvsBytes: cvStorageBytes,
        mediaCount: (mediaBytesRes.data ?? []).length,
        mediaBytes: mediaStorageBytes,
      },
      cronStatus: [
        {
          name: 'fetch-jobs',
          lastRunAt: latestFetchRun.data?.started_at ?? null,
          status: latestFetchRun.data?.status ?? 'not_run_yet',
          detail: latestFetchRun.data ? `New: ${latestFetchRun.data.new_count}, Errors: ${latestFetchRun.data.error_count}` : 'No runs recorded',
        },
        {
          name: 'process-cv-queue',
          lastRunAt: latestCvParse.data?.parsed_at ?? null,
          status: latestCvParse.data?.parse_status ?? 'not_run_yet',
          detail: latestCvParse.data ? `Latest parse: ${latestCvParse.data.parse_status}` : 'No parsed CVs recorded',
        },
        {
          name: 'send-alerts',
          lastRunAt: latestAlert.data?.sent_at ?? null,
          status: latestAlert.data?.status ?? 'not_run_yet',
          detail: latestAlert.data ? `Latest alert status: ${latestAlert.data.status}` : 'No alert sends recorded',
        },
        {
          name: 'cert-reminders',
          lastRunAt: latestCertReminder.data?.reminder_sent_at ?? null,
          status: latestCertReminder.data?.reminder_sent_at ? 'completed' : 'not_run_yet',
          detail: latestCertReminder.data?.reminder_sent_at
            ? `Last reminder sent ${latestCertReminder.data.reminder_sent_at.slice(0, 10)}`
            : 'No certificate reminders sent yet',
        },
        {
          name: 'cleanup',
          lastRunAt: latestCleanup.data?.created_at ?? null,
          status: latestCleanup.data ? 'completed' : 'not_run_yet',
          detail: latestCleanup.data?.summary || 'No scheduled retention cleanup recorded yet',
        },
      ],
      envPresence: [
        { name: 'SUPABASE_URL', present: Boolean(Deno.env.get('SUPABASE_URL')) },
        { name: 'SUPABASE_SERVICE_ROLE_KEY', present: Boolean(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) },
        { name: 'ENCRYPTION_KEY', present: Boolean(Deno.env.get('ENCRYPTION_KEY')) },
        { name: 'CRON_SECRET', present: Boolean(Deno.env.get('CRON_SECRET')) },
        { name: 'ALLOWED_ORIGINS', present: Boolean(Deno.env.get('ALLOWED_ORIGINS')) },
        { name: 'SITE_URL', present: Boolean(Deno.env.get('SITE_URL')) },
      ],
      recentErrors: recentErrors.data ?? [],
    };
  }

  if (action === 'list_admin_logs') {
    assertRole(actor, ['support', 'editor', 'admin', 'super_admin']);
    const page = Math.max(1, Number(payload.page || 1));
    const pageSize = Math.min(100, Math.max(10, Number(payload.pageSize || 40)));
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const search = typeof payload.search === 'string' ? payload.search.trim() : '';
    const actorRole = typeof payload.actorRole === 'string' ? payload.actorRole : 'all';

    let query = supabaseAdmin
      .from('admin_logs')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (actorRole !== 'all') query = query.eq('actor_role', actorRole);
    if (search) {
      query = query.or(`action.ilike.%${search}%,summary.ilike.%${search}%,actor_email.ilike.%${search}%`);
    }

    const { data, count, error } = await query;
    if (error) throw new HttpError(500, 'Failed to load audit logs.');
    return { logs: data ?? [], total: count ?? 0, page, pageSize };
  }

  throw new HttpError(400, `Unknown system action: ${action}`);
}
