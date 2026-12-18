import { useCallback, useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { PageMeta } from '../PageMeta';
import { FormField } from '../ui/FormField';
import { useToast } from '../ui/Toast';
import { DEFAULT_UK_TAX_RATES, type UkTaxRates } from '../../contexts/AuthContext';
import { callEdgeFunction } from '../../../lib/supabase/client';

export function AdminSettingsView() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    site_name: 'PMJobsUK',
    logo_url: '',
    primary_color: '#1e3a8a',
    contact_email: '',
    analytics_id: '',
    cookie_banner_text: '',
    registration_enabled: true,
    maintenance_mode: false,
    employer_jobs_require_approval: true,
    employer_auto_approve: false,
    cv_retention_days: '365',
    application_retention_months: '12',
    candidate_inactive_months: '24',
    max_bulk_cv_upload: '25',
  });
  const [taxRates, setTaxRates] = useState<UkTaxRates>(DEFAULT_UK_TAX_RATES);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    const res = await callEdgeFunction<{
      settings: {
        site_name: string;
        logo_url: string;
        primary_color: string;
        contact_email: string;
        analytics_id: string;
        cookie_banner_text: string;
        registration_enabled: boolean;
        maintenance_mode: boolean;
        employer_jobs_require_approval: boolean;
        employer_auto_approve: boolean;
        cv_retention_days: number;
        application_retention_months: number;
        candidate_inactive_months: number;
        max_bulk_cv_upload: number;
        uk_tax_rates?: UkTaxRates;
      };
    }>('admin-api', {
      method: 'POST',
      body: { action: 'get_platform_settings' },
    });
    setLoading(false);
    if (res.error || !res.data?.settings) {
      showToast(res.error || 'Failed to load settings.', 'error');
      return;
    }
    const s = res.data.settings;
    setForm({
      site_name: s.site_name || 'PMJobsUK',
      logo_url: s.logo_url || '',
      primary_color: s.primary_color || '#1e3a8a',
      contact_email: s.contact_email || '',
      analytics_id: s.analytics_id || '',
      cookie_banner_text: s.cookie_banner_text || '',
      registration_enabled: Boolean(s.registration_enabled),
      maintenance_mode: Boolean(s.maintenance_mode),
      employer_jobs_require_approval: Boolean(s.employer_jobs_require_approval),
      employer_auto_approve: Boolean(s.employer_auto_approve),
      cv_retention_days: String(s.cv_retention_days || 365),
      application_retention_months: String(s.application_retention_months || 12),
      candidate_inactive_months: String(s.candidate_inactive_months || 24),
      max_bulk_cv_upload: String(s.max_bulk_cv_upload || 25),
    });
    if (s.uk_tax_rates) {
      setTaxRates({ ...DEFAULT_UK_TAX_RATES, ...s.uk_tax_rates });
    }
  }, [showToast]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  async function save() {
    setSaving(true);
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: {
        action: 'save_platform_settings',
        ...form,
        cv_retention_days: Number(form.cv_retention_days || 365),
        application_retention_months: Number(form.application_retention_months || 12),
        candidate_inactive_months: Number(form.candidate_inactive_months || 24),
        max_bulk_cv_upload: Number(form.max_bulk_cv_upload || 25),
        uk_tax_rates: taxRates,
      },
    });
    setSaving(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('Platform settings saved.', 'success');
  }

  return (
    <div className="space-y-6">
      <PageMeta title="Platform Settings — Admin" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <p className="text-xs font-medium text-blue-200">Global Configuration</p>
        <h1 className="mt-1 text-xl font-bold text-white">Platform, Moderation, Tax & Retention Settings</h1>
      </div>

      {loading ? (
        <div className="h-48 animate-pulse rounded-lg border border-blue-200 bg-white" />
      ) : (
        <div className="rounded-lg border border-blue-200 bg-white p-6 space-y-6 text-xs">
          <div>
            <h2 className="text-sm font-bold text-blue-950">Branding & Site Identity</h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <FormField label="Site Name" required>
                <input type="text" value={form.site_name} onChange={(e) => setForm({ ...form, site_name: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
              </FormField>
              <FormField label="Primary Brand Colour (Hex)">
                <input type="text" value={form.primary_color} onChange={(e) => setForm({ ...form, primary_color: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5 font-mono" />
              </FormField>
              <FormField label="Logo URL">
                <input type="url" value={form.logo_url} onChange={(e) => setForm({ ...form, logo_url: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
              </FormField>
              <FormField label="Support Contact Email">
                <input type="email" value={form.contact_email} onChange={(e) => setForm({ ...form, contact_email: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
              </FormField>
              <FormField label="Analytics Measurement ID">
                <input type="text" value={form.analytics_id} onChange={(e) => setForm({ ...form, analytics_id: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
              </FormField>
              <FormField label="Max Bulk CV Upload Batch">
                <input type="number" min={1} max={100} value={form.max_bulk_cv_upload} onChange={(e) => setForm({ ...form, max_bulk_cv_upload: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
              </FormField>
              <div className="sm:col-span-2">
                <FormField label="Cookie Banner Copy">
                  <textarea rows={2} value={form.cookie_banner_text} onChange={(e) => setForm({ ...form, cookie_banner_text: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
                </FormField>
              </div>
            </div>
          </div>

          <div className="border-t border-blue-100 pt-5">
            <h2 className="text-sm font-bold text-blue-950">Governance & Approvals</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-2 font-medium text-slate-800">
                <input type="checkbox" checked={form.registration_enabled} onChange={(e) => setForm({ ...form, registration_enabled: e.target.checked })} />
                Enable new account registrations
              </label>
              <label className="flex items-center gap-2 font-medium text-slate-800">
                <input type="checkbox" checked={form.maintenance_mode} onChange={(e) => setForm({ ...form, maintenance_mode: e.target.checked })} />
                Maintenance mode banner
              </label>
              <label className="flex items-center gap-2 font-medium text-slate-800">
                <input type="checkbox" checked={form.employer_jobs_require_approval} onChange={(e) => setForm({ ...form, employer_jobs_require_approval: e.target.checked })} />
                Require admin moderation before employer jobs go live
              </label>
              <label className="flex items-center gap-2 font-medium text-slate-800">
                <input type="checkbox" checked={form.employer_auto_approve} onChange={(e) => setForm({ ...form, employer_auto_approve: e.target.checked })} />
                Auto-approve newly registered employers
              </label>
            </div>
          </div>

          <div className="border-t border-blue-100 pt-5">
            <h2 className="text-sm font-bold text-blue-950">UK GDPR Data Retention Windows</h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-3">
              <FormField label="CV Retention (days)">
                <input type="number" min={30} value={form.cv_retention_days} onChange={(e) => setForm({ ...form, cv_retention_days: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
              </FormField>
              <FormField label="Application Retention (months)">
                <input type="number" min={1} value={form.application_retention_months} onChange={(e) => setForm({ ...form, application_retention_months: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
              </FormField>
              <FormField label="Candidate Inactivity Review (months)">
                <input type="number" min={3} value={form.candidate_inactive_months} onChange={(e) => setForm({ ...form, candidate_inactive_months: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
              </FormField>
            </div>
          </div>

          <div className="border-t border-blue-100 pt-5">
            <h2 className="text-sm font-bold text-blue-950">Day Rate & IR35 Calculator UK Tax Parameters</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Used live by the public Day Rate & IR35 Take-Home Calculator so HMRC rates can be updated each April.
            </p>
            <div className="mt-3 grid gap-4 sm:grid-cols-4">
              <FormField label="Tax Year Label">
                <input type="text" value={taxRates.tax_year} onChange={(e) => setTaxRates({ ...taxRates, tax_year: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
              </FormField>
              <FormField label="Personal Allowance (£)">
                <input type="number" value={taxRates.personal_allowance} onChange={(e) => setTaxRates({ ...taxRates, personal_allowance: Number(e.target.value) || 0 })} className="w-full rounded border border-blue-200 px-3 py-1.5 font-mono" />
              </FormField>
              <FormField label="Basic Rate Limit (£)">
                <input type="number" value={taxRates.basic_rate_limit} onChange={(e) => setTaxRates({ ...taxRates, basic_rate_limit: Number(e.target.value) || 0 })} className="w-full rounded border border-blue-200 px-3 py-1.5 font-mono" />
              </FormField>
              <FormField label="Employer NI Rate (decimal)">
                <input type="number" step="0.005" value={taxRates.employer_ni_rate} onChange={(e) => setTaxRates({ ...taxRates, employer_ni_rate: Number(e.target.value) || 0 })} className="w-full rounded border border-blue-200 px-3 py-1.5 font-mono" />
              </FormField>
              <FormField label="Corp Tax Small (decimal)">
                <input type="number" step="0.01" value={taxRates.corp_tax_small} onChange={(e) => setTaxRates({ ...taxRates, corp_tax_small: Number(e.target.value) || 0 })} className="w-full rounded border border-blue-200 px-3 py-1.5 font-mono" />
              </FormField>
              <FormField label="Dividend Basic (decimal)">
                <input type="number" step="0.0025" value={taxRates.dividend_basic} onChange={(e) => setTaxRates({ ...taxRates, dividend_basic: Number(e.target.value) || 0 })} className="w-full rounded border border-blue-200 px-3 py-1.5 font-mono" />
              </FormField>
              <FormField label="Dividend Higher (decimal)">
                <input type="number" step="0.0025" value={taxRates.dividend_higher} onChange={(e) => setTaxRates({ ...taxRates, dividend_higher: Number(e.target.value) || 0 })} className="w-full rounded border border-blue-200 px-3 py-1.5 font-mono" />
              </FormField>
              <FormField label="Umbrella Weekly Margin (£)">
                <input type="number" value={taxRates.umbrella_weekly_margin} onChange={(e) => setTaxRates({ ...taxRates, umbrella_weekly_margin: Number(e.target.value) || 0 })} className="w-full rounded border border-blue-200 px-3 py-1.5 font-mono" />
              </FormField>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={save}
            className="inline-flex items-center gap-1.5 rounded bg-blue-900 px-5 py-2 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Platform Settings'}
          </button>
        </div>
      )}
    </div>
  );
}
