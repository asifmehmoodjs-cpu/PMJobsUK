import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { PageMeta } from '../PageMeta';
import { FormField } from '../ui/FormField';
import { useToast } from '../ui/Toast';
import { callEdgeFunction } from '../../../lib/supabase/client';
import { PM_METHODOLOGIES, PM_SECTORS } from '../../../lib/validation/schemas';
import type { CandidateRecord, WorkPreference } from '../../../lib/supabase/types';

export function CandidateProfileView() {
  const { profile, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [phone, setPhone] = useState('');
  const [headline, setHeadline] = useState('');
  const [currentTitle, setCurrentTitle] = useState(profile?.current_title || '');
  const [yearsExp, setYearsExp] = useState(String(profile?.years_experience ?? 0));
  const [location, setLocation] = useState(profile?.location || '');
  const [postcodeArea, setPostcodeArea] = useState(profile?.postcode_area || '');
  const [workPref, setWorkPref] = useState<WorkPreference>(profile?.work_preference || 'both');
  const [salaryMin, setSalaryMin] = useState(profile?.target_salary_min ? String(profile.target_salary_min) : '');
  const [dayRateMin, setDayRateMin] = useState(profile?.target_day_rate_min ? String(profile.target_day_rate_min) : '');
  const [noticePeriod, setNoticePeriod] = useState('');
  const [rightToWorkUk, setRightToWorkUk] = useState<'yes' | 'no' | 'unset'>('unset');
  const [summary, setSummary] = useState('');
  const [sectors, setSectors] = useState<string[]>(profile?.sectors || []);
  const [methodologies, setMethodologies] = useState<string[]>(profile?.methodologies || []);
  const [visibleToEmployers, setVisibleToEmployers] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    callEdgeFunction<{ candidate: CandidateRecord | null }>('candidate-api', {
      method: 'POST',
      body: { action: 'get_dashboard_data' },
    }).then((res) => {
      const c = res.data?.candidate;
      if (!c) return;
      if (c.full_name) setFullName(c.full_name);
      if (c.phone) setPhone(c.phone);
      if (c.headline) setHeadline(c.headline);
      if (c.current_title) setCurrentTitle(c.current_title);
      if (c.years_experience !== null) setYearsExp(String(c.years_experience));
      if (c.location) setLocation(c.location);
      if (c.postcode_area) setPostcodeArea(c.postcode_area);
      setWorkPref(c.work_preference || 'both');
      if (c.salary_expectation) setSalaryMin(String(c.salary_expectation));
      if (c.day_rate_expectation) setDayRateMin(String(c.day_rate_expectation));
      if (c.notice_period) setNoticePeriod(c.notice_period);
      if (c.right_to_work_uk === true) setRightToWorkUk('yes');
      if (c.right_to_work_uk === false) setRightToWorkUk('no');
      if (c.summary) setSummary(c.summary);
      if (c.sectors?.length) setSectors(c.sectors);
      if (c.methodologies?.length) setMethodologies(c.methodologies);
      setVisibleToEmployers(Boolean(c.visible_to_employers));
    });
  }, []);

  function toggleItem(list: string[], setter: (val: string[]) => void, item: string) {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await callEdgeFunction('candidate-api', {
      method: 'POST',
      body: {
        action: 'update_candidate_profile',
        full_name: fullName.trim(),
        phone: phone.trim(),
        headline: headline.trim(),
        current_title: currentTitle.trim(),
        years_experience: Number.parseInt(yearsExp || '0', 10),
        location: location.trim(),
        postcode_area: postcodeArea.trim().toUpperCase(),
        work_preference: workPref,
        salary_expectation: salaryMin ? Number.parseInt(salaryMin, 10) : null,
        day_rate_expectation: dayRateMin ? Number.parseInt(dayRateMin, 10) : null,
        notice_period: noticePeriod.trim(),
        right_to_work_uk: rightToWorkUk === 'yes' ? true : rightToWorkUk === 'no' ? false : null,
        summary: summary.trim(),
        sectors,
        methodologies,
        visible_to_employers: visibleToEmployers,
      },
    });
    setSaving(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('Candidate profile saved.', 'success');
    await refreshProfile();
  }

  return (
    <div className="space-y-6">
      <PageMeta title="Candidate Profile — PMJobsUK" noindex />

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-blue-900 px-6 py-4 text-white">
        <div>
          <h1 className="text-xl font-bold text-white">Candidate Profile</h1>
          <p className="mt-1 text-xs text-blue-100">
            Account email: <span className="font-mono text-white">{profile?.email}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/onboarding')}
          className="rounded-md bg-white px-3.5 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
        >
          Re-run onboarding wizard
        </button>
      </div>

      <form onSubmit={handleSave} className="space-y-6 rounded-lg border border-blue-200 bg-white p-6">
        {/* Visibility Opt-In Toggle (default off) */}
        <label className="flex items-start justify-between gap-4 rounded-lg border border-blue-200 bg-blue-50/40 p-4 cursor-pointer">
          <div>
            <p className="text-xs font-bold text-blue-950">Visible to approved UK employers</p>
            <p className="mt-1 text-xs text-slate-600">
              Off by default. Leave this off if you only want to share your profile when you actively submit an application.
            </p>
          </div>
          <input
            type="checkbox"
            checked={visibleToEmployers}
            onChange={(e) => setVisibleToEmployers(e.target.checked)}
            className="mt-1 h-4 w-4 accent-blue-900"
          />
        </label>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Full name" htmlFor="prof-name">
            <input
              id="prof-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>
          <FormField label="UK Phone" htmlFor="prof-phone">
            <input
              id="prof-phone"
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>
          <FormField label="Current title" htmlFor="prof-title">
            <input
              id="prof-title"
              type="text"
              value={currentTitle}
              onChange={(e) => setCurrentTitle(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>
          <FormField label="Headline" htmlFor="prof-headline">
            <input
              id="prof-headline"
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>
          <FormField label="Years experience" htmlFor="prof-years">
            <input
              id="prof-years"
              type="number"
              min={0}
              max={60}
              value={yearsExp}
              onChange={(e) => setYearsExp(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs text-slate-900"
            />
          </FormField>
          <FormField label="Work preference" htmlFor="prof-work-pref">
            <select
              id="prof-work-pref"
              value={workPref}
              onChange={(e) => setWorkPref(e.target.value as WorkPreference)}
              className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value="perm">Permanent only</option>
              <option value="contract">Contract only</option>
              <option value="both">Permanent & Contract</option>
            </select>
          </FormField>
          <FormField label="UK Location" htmlFor="prof-loc">
            <input
              id="prof-loc"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>
          <FormField label="Postcode area" htmlFor="prof-postcode">
            <input
              id="prof-postcode"
              type="text"
              value={postcodeArea}
              onChange={(e) => setPostcodeArea(e.target.value.toUpperCase())}
              className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs text-slate-900"
            />
          </FormField>
          <FormField label="Target min salary (£/yr)" htmlFor="prof-sal">
            <input
              id="prof-sal"
              type="number"
              value={salaryMin}
              onChange={(e) => setSalaryMin(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs text-slate-900"
            />
          </FormField>
          <FormField label="Target min day rate (£/day)" htmlFor="prof-rate">
            <input
              id="prof-rate"
              type="number"
              value={dayRateMin}
              onChange={(e) => setDayRateMin(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs text-slate-900"
            />
          </FormField>
          <FormField label="Notice period" htmlFor="prof-notice">
            <input
              id="prof-notice"
              type="text"
              placeholder="Immediate / 1 month / 3 months"
              value={noticePeriod}
              onChange={(e) => setNoticePeriod(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>
          <FormField label="Right to work in the UK" htmlFor="prof-rtw">
            <select
              id="prof-rtw"
              value={rightToWorkUk}
              onChange={(e) => setRightToWorkUk(e.target.value as 'yes' | 'no' | 'unset')}
              className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value="unset">Not specified</option>
              <option value="yes">Yes — Full UK Right to Work</option>
              <option value="no">Requires sponsorship</option>
            </select>
          </FormField>
        </div>

        <FormField label="Executive summary" htmlFor="prof-summary">
          <textarea
            id="prof-summary"
            rows={3}
            maxLength={2000}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
          />
        </FormField>

        <div>
          <p className="text-xs font-medium text-slate-700">Sectors</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {PM_SECTORS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => toggleItem(sectors, setSectors, s)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                  sectors.includes(s)
                    ? 'border-teal-700 bg-teal-50 text-teal-900'
                    : 'border-blue-200 text-slate-700 hover:bg-blue-50/50'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs font-medium text-slate-700">Methodologies</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {PM_METHODOLOGIES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => toggleItem(methodologies, setMethodologies, m)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                  methodologies.includes(m)
                    ? 'border-blue-900 bg-blue-900 text-white'
                    : 'border-blue-200 text-slate-700 hover:bg-blue-50/50'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end border-t border-blue-100 pt-4">
          <button
            type="submit"
            disabled={saving}
            className="rounded-md bg-blue-900 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save profile'}
          </button>
        </div>
      </form>
    </div>
  );
}
