import { buildCorsHeaders, getServiceSupabase, handleCorsPreflight, jsonResponse } from '../_shared/auth.ts';

const PUBLIC_SETTING_KEYS = ['site_name', 'registration_enabled', 'maintenance_mode', 'uk_tax_rates'] as const;

const DEFAULT_UK_TAX_RATES = {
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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return handleCorsPreflight(req);
  }

  const { originAllowed } = buildCorsHeaders(req);
  if (!originAllowed) {
    return jsonResponse(req, { error: 'Origin not allowed.' }, 403);
  }

  if (req.method !== 'GET') {
    return jsonResponse(req, { error: 'Method not allowed. Use GET.' }, 405);
  }

  try {
    const supabaseAdmin = getServiceSupabase();

    // Only select whitelisted public keys and explicitly exclude is_secret rows
    const { data, error } = await supabaseAdmin
      .from('settings')
      .select('key, value')
      .in('key', [...PUBLIC_SETTING_KEYS])
      .eq('is_secret', false);

    if (error) {
      return jsonResponse(req, { error: 'Failed to load public site configuration.' }, 500);
    }

    const values = new Map<string, unknown>((data ?? []).map((row) => [row.key, row.value]));
    const rawTax = values.get('uk_tax_rates');
    const ukTaxRates =
      rawTax && typeof rawTax === 'object' && !Array.isArray(rawTax)
        ? { ...DEFAULT_UK_TAX_RATES, ...(rawTax as Record<string, unknown>) }
        : DEFAULT_UK_TAX_RATES;

    return jsonResponse(req, {
      site_name: typeof values.get('site_name') === 'string' ? values.get('site_name') : 'PMJobsUK',
      registration_enabled: values.get('registration_enabled') !== false,
      maintenance_mode: values.get('maintenance_mode') === true,
      uk_tax_rates: ukTaxRates,
    });
  } catch {
    return jsonResponse(req, { error: 'Internal server error.' }, 500);
  }
});
