import { useEffect, useState } from 'react';
import { Building2, Upload } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { PageMeta } from '../PageMeta';
import { FormField } from '../ui/FormField';
import { useToast } from '../ui/Toast';
import { callEdgeFunction } from '../../../lib/supabase/client';
import type { Employer } from '../../../lib/supabase/types';

export function EmployerProfileView() {
  const { refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [website, setWebsite] = useState('');
  const [industry, setIndustry] = useState('');
  const [sizeBand, setSizeBand] = useState('50-249');
  const [location, setLocation] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [description, setDescription] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  useEffect(() => {
    callEdgeFunction<{ employer: Employer }>('employer-api', {
      method: 'POST',
      body: { action: 'get_workspace' },
    }).then((res) => {
      const emp = res.data?.employer;
      if (emp) {
        setName(emp.name);
        setWebsite(emp.website || '');
        setIndustry(emp.industry || '');
        setSizeBand(emp.size_band || '50-249');
        setLocation(emp.location || '');
        setContactEmail(emp.contact_email || '');
        setContactPhone(emp.contact_phone || '');
        setDescription(emp.description || '');
        setLogoUrl(emp.logo_url || '');
      }
      setLoading(false);
    });
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await callEdgeFunction('employer-api', {
      method: 'POST',
      body: {
        action: 'update_company_profile',
        name: name.trim(),
        website: website.trim(),
        industry: industry.trim(),
        size_band: sizeBand,
        location: location.trim(),
        contact_email: contactEmail.trim(),
        contact_phone: contactPhone.trim(),
        description: description.trim(),
      },
    });
    setSaving(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('Company profile saved.', 'success');
    await refreshProfile();
  }

  async function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('Logo image must be under 2MB.', 'error');
      return;
    }

    setUploadingLogo(true);
    const reader = new FileReader();
    reader.onload = async () => {
      const base64Data = typeof reader.result === 'string' ? reader.result : '';
      const res = await callEdgeFunction<{ logo_url: string }>('employer-api', {
        method: 'POST',
        body: {
          action: 'upload_logo',
          fileName: file.name,
          base64Data,
        },
      });
      setUploadingLogo(false);
      if (res.error || !res.data?.logo_url) {
        showToast(res.error || 'Failed to upload logo.', 'error');
        return;
      }
      setLogoUrl(res.data.logo_url);
      showToast('Company logo updated.', 'success');
      await refreshProfile();
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="space-y-6">
      <PageMeta title="Company Profile — Employer Portal" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-4 text-white">
        <h1 className="text-xl font-bold text-white">Company Profile</h1>
        <p className="mt-1 text-xs text-blue-100">
          Displayed alongside your UK Project Management vacancies.
        </p>
      </div>

      {loading ? (
        <div className="h-48 rounded-lg border border-blue-200 bg-white animate-pulse" />
      ) : (
        <form onSubmit={handleSave} className="space-y-5 rounded-lg border border-blue-200 bg-white p-6">
          {/* Logo Upload */}
          <div className="flex flex-wrap items-center gap-4 border-b border-blue-100 pb-5">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={name}
                className="h-14 w-14 rounded-lg border border-blue-200 object-contain bg-white"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-900">
                <Building2 className="h-6 w-6" />
              </div>
            )}
            <div className="space-y-1">
              <p className="text-xs font-semibold text-blue-950">Organisation Logo</p>
              <p className="text-xs text-slate-500">JPG, PNG, or WebP (max 2MB).</p>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-100">
                <Upload className="h-3.5 w-3.5" />
                <span>{uploadingLogo ? 'Uploading...' : 'Upload logo'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploadingLogo}
                  onChange={handleLogoChange}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Company name" htmlFor="emp-prof-name" required>
              <input
                id="emp-prof-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
              />
            </FormField>
            <FormField label="Website (https://)" htmlFor="emp-prof-web">
              <input
                id="emp-prof-web"
                type="url"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://www.company.co.uk"
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
              />
            </FormField>
            <FormField label="Industry" htmlFor="emp-prof-ind" required>
              <input
                id="emp-prof-ind"
                type="text"
                required
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
              />
            </FormField>
            <FormField label="Company size" htmlFor="emp-prof-size" required>
              <select
                id="emp-prof-size"
                value={sizeBand}
                onChange={(e) => setSizeBand(e.target.value)}
                className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="1-49">1–49 employees</option>
                <option value="50-249">50–249 employees</option>
                <option value="250-999">250–999 employees</option>
                <option value="1000+">1,000+ employees</option>
              </select>
            </FormField>
            <FormField label="UK Headquarters" htmlFor="emp-prof-loc">
              <input
                id="emp-prof-loc"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="London, UK"
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
              />
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Contact email" htmlFor="emp-prof-email" required>
                <input
                  id="emp-prof-email"
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
                />
              </FormField>
              <FormField label="Contact phone" htmlFor="emp-prof-phone">
                <input
                  id="emp-prof-phone"
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
                />
              </FormField>
            </div>
          </div>

          <FormField label="Company description" htmlFor="emp-prof-desc">
            <textarea
              id="emp-prof-desc"
              rows={4}
              maxLength={2500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>

          <div className="flex justify-end border-t border-blue-100 pt-4">
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-blue-900 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save company profile'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
