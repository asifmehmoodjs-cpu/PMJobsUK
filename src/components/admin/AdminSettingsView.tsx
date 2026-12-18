import { useCallback, useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { PageMeta } from '../PageMeta';
import { FormField } from '../ui/FormField';
import { useToast } from '../ui/Toast';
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
        <h1 className="mt-1 text-xl font-bold text-white">Platform, Moderation & Retention Settings</h1>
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
