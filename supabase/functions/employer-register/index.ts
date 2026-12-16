import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { z } from 'https://esm.sh/zod@3.24.2';
import {
  buildCorsHeaders,
  getServiceSupabase,
  handleCorsPreflight,
  jsonResponse,
} from '../_shared/auth.ts';
import { checkRateLimit } from '../_shared/crypto.ts';
import { getSettingBoolean } from '../_shared/email.ts';

const BLOCKED_FREE_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'hotmail.co.uk',
  'live.com',
  'live.co.uk',
  'msn.com',
  'yahoo.com',
  'yahoo.co.uk',
  'ymail.com',
  'aol.com',
  'icloud.com',
  'me.com',
  'protonmail.com',
  'proton.me',
]);

const RegisterSchema = z.object({
  companyName: z.string().trim().min(2).max(140),
  website: z
    .string()
    .trim()
    .max(240)
    .optional()
    .default('')
    .refine((val) => !val || val.startsWith('https://'), {
      message: 'Company website must start with https://',
    }),
  contactName: z.string().trim().min(2).max(120),
  workEmail: z.string().trim().email().max(160),
  phone: z.string().trim().min(6).max(40),
  industry: z.string().trim().min(2).max(100),
  sizeBand: z.string().trim().min(1).max(60),
  password: z.string().min(8).max(128),
});

function slugifyCompany(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const suffix = crypto.randomUUID().slice(0, 6);
  return `${base || 'uk-employer'}-${suffix}`;
}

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
    const supabaseAdmin = getServiceSupabase();

    const ip =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('cf-connecting-ip') ||
      'unknown';
    const rate = await checkRateLimit(supabaseAdmin, `emp-reg:${ip}`, 3600, 10);
    if (!rate.allowed) {
      return jsonResponse(req, { error: 'Too many registration attempts. Please try again later.' }, 429);
    }

    const regEnabled = await getSettingBoolean(supabaseAdmin, 'registration_enabled', true);
    if (!regEnabled) {
      return jsonResponse(req, { error: 'New registrations are currently disabled.' }, 403);
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = RegisterSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse(
        req,
        { error: 'Please check your registration details.', details: parsed.error.flatten().fieldErrors },
        400
      );
    }

    const input = parsed.data;
    const emailLower = input.workEmail.toLowerCase();
    const domain = emailLower.split('@')[1] ?? '';

    if (BLOCKED_FREE_DOMAINS.has(domain)) {
      return jsonResponse(
        req,
        {
          error:
            'Please register using your company work email address. Free webmail domains (Gmail, Outlook, Yahoo, Hotmail) are blocked unless added by an administrator.',
        },
        400
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const siteUrl = (Deno.env.get('SITE_URL') ?? '').replace(/\/+$/, '');

    if (!supabaseUrl || !supabaseAnonKey) {
      return jsonResponse(req, { error: 'Auth configuration unavailable on server.' }, 500);
    }

    // Use anon client signUp so Supabase Auth sends its standard email verification link
    const anonClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: signUpData, error: signUpErr } = await anonClient.auth.signUp({
      email: emailLower,
      password: input.password,
      options: {
        emailRedirectTo: siteUrl ? `${siteUrl}/login` : undefined,
        data: {
          full_name: input.contactName,
        },
      },
    });

    if (signUpErr) {
      return jsonResponse(req, { error: signUpErr.message }, 400);
    }

    const newUser = signUpData.user;
    if (!newUser || (newUser.identities && newUser.identities.length === 0)) {
      return jsonResponse(
        req,
        { error: 'An account with this email address already exists. Please sign in instead.' },
        409
      );
    }

    const autoApprove = await getSettingBoolean(supabaseAdmin, 'employer_auto_approve', false);
    const employerStatus = autoApprove ? 'approved' : 'pending';

    // Elevate newly created account to 'employer' role
    const { error: profErr } = await supabaseAdmin
      .from('profiles')
      .update({
        role: 'employer',
        full_name: input.contactName,
        onboarding_completed: true,
      })
      .eq('id', newUser.id);

    if (profErr) {
      await supabaseAdmin.auth.admin.deleteUser(newUser.id);
      return jsonResponse(req, { error: 'Failed to initialise employer profile.' }, 500);
    }

    const { data: employer, error: empErr } = await supabaseAdmin
      .from('employers')
      .insert({
        name: input.companyName,
        slug: slugifyCompany(input.companyName),
        website: input.website,
        industry: input.industry,
        size_band: input.sizeBand,
        contact_email: emailLower,
        contact_phone: input.phone,
        status: employerStatus,
        approved_at: autoApprove ? new Date().toISOString() : null,
        created_by: newUser.id,
      })
      .select('id, name, slug, status')
      .single();

    if (empErr || !employer) {
      await supabaseAdmin.auth.admin.deleteUser(newUser.id);
      return jsonResponse(req, { error: 'Failed to create employer record.' }, 500);
    }

    const { error: memErr } = await supabaseAdmin.from('employer_members').insert({
      employer_id: employer.id,
      user_id: newUser.id,
      member_role: 'owner',
    });

    if (memErr) {
      await supabaseAdmin.from('employers').delete().eq('id', employer.id);
      await supabaseAdmin.auth.admin.deleteUser(newUser.id);
      return jsonResponse(req, { error: 'Failed to link employer membership.' }, 500);
    }

    await supabaseAdmin.from('admin_logs').insert({
      actor_id: newUser.id,
      actor_email: emailLower,
      actor_role: 'employer',
      action: 'employer.registered',
      entity_type: 'employer',
      entity_id: employer.id,
      summary: `Employer ${employer.name} registered (${employerStatus})`,
      metadata: { industry: input.industry, size_band: input.sizeBand, auto_approved: autoApprove },
    });

    return jsonResponse(
      req,
      {
        registered: true,
        employer,
        needsVerification: !signUpData.session,
      },
      201
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Employer registration failed.';
    return jsonResponse(req, { error: msg }, 500);
  }
});
