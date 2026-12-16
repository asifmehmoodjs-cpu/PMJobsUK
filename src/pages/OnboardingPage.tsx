import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { PM_METHODOLOGIES, PM_SECTORS } from '../../lib/validation/schemas';
import type { WorkPreference } from '../../lib/supabase/types';

const CERT_OPTIONS = [
  'PRINCE2 Foundation',
  'PRINCE2 Practitioner',
  'APM PFQ',
  'APM PMQ',
  'APM ChPP',
  'MSP Practitioner',
  'PMP',
  'PSM I',
  'AgilePM Practitioner',
  'SAFe Agilist',
];

export function OnboardingPage() {
  const { profile, updateProfileDetails } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [currentTitle, setCurrentTitle] = useState(profile?.current_title || 'Project Manager');
  const [yearsExp, setYearsExp] = useState<number>(profile?.years_experience ?? 5);
  const [sectors, setSectors] = useState<string[]>(profile?.sectors ?? []);
  const [methodologies, setMethodologies] = useState<string[]>(profile?.methodologies ?? ['PRINCE2', 'Agile']);
  const [certifications, setCertifications] = useState<string[]>(profile?.certifications ?? []);
  const [location, setLocation] = useState(profile?.location || 'London');
  const [postcodeArea, setPostcodeArea] = useState(profile?.postcode_area || '');
  const [radiusMiles, setRadiusMiles] = useState<number>(profile?.search_radius_miles ?? 25);
  const [workPreference, setWorkPreference] = useState<WorkPreference>(profile?.work_preference || 'both');
  const [targetSalary, setTargetSalary] = useState<string>(
    profile?.target_salary_min ? String(profile.target_salary_min) : '65000'
  );
  const [targetDayRate, setTargetDayRate] = useState<string>(
    profile?.target_day_rate_min ? String(profile.target_day_rate_min) : '550'
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleArrayItem(list: string[], setList: (v: string[]) => void, item: string) {
    setList(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  }

  async function handleComplete() {
    setError(null);
    setSaving(true);
    const res = await updateProfileDetails({
      full_name: fullName,
      current_title: currentTitle,
      years_experience: yearsExp,
      sectors,
      methodologies,
      certifications,
      location,
      postcode_area: postcodeArea,
      search_radius_miles: radiusMiles,
      work_preference: workPreference,
      target_salary_min:
        workPreference !== 'contract' && targetSalary ? Number.parseInt(targetSalary, 10) : null,
      target_day_rate_min:
        workPreference !== 'perm' && targetDayRate ? Number.parseInt(targetDayRate, 10) : null,
      onboarding_completed: true,
    });
    setSaving(false);

    if (res.error) {
      setError(res.error);
      return;
    }
    navigate('/dashboard', { replace: true });
  }

  return (
    <div className="mx-auto max-w-2xl px-6 py-12">
      <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <div className="flex items-center justify-between bg-blue-900 px-8 py-5 text-white">
          <div>
            <p className="text-xs font-medium text-blue-100">UK PM Profile Setup</p>
            <h1 className="mt-1 text-xl font-bold text-white">Tailor PMJobsUK to your career</h1>
          </div>
          <span className="font-mono text-xs font-medium text-blue-100 tabular-nums">
            Step {step} of 4
          </span>
        </div>

        <div className="p-8">
          {/* Step Progress Line */}
          <div className="grid grid-cols-4 gap-2">
            {[1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className={`h-1.5 rounded-full transition-colors ${
                  idx <= step ? 'bg-blue-900' : 'bg-blue-100'
                }`}
              />
            ))}
          </div>

          {error && (
            <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </p>
          )}

          <div className="mt-6 space-y-5">
            {step === 1 && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Full name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-800 focus:outline-none"
                    placeholder="Alex Taylor"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Current or target job title</label>
                  <input
                    type="text"
                    value={currentTitle}
                    onChange={(e) => setCurrentTitle(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-800 focus:outline-none"
                    placeholder="Senior Project Manager, Delivery Manager, PMO Lead..."
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Years of UK / project delivery experience
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={yearsExp}
                    onChange={(e) => setYearsExp(Math.max(0, Number.parseInt(e.target.value || '0', 10)))}
                    className="mt-1.5 w-32 rounded-md border border-blue-200 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-800 focus:outline-none"
                  />
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div>
                  <p className="text-xs font-medium text-slate-700">Primary UK Sectors</p>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {PM_SECTORS.map((sector) => {
                      const active = sectors.includes(sector);
                      return (
                        <button
                          key={sector}
                          type="button"
                          onClick={() => toggleArrayItem(sectors, setSectors, sector)}
                          className={`flex items-center justify-between rounded-md border px-3 py-2 text-left text-xs font-medium transition-colors ${
                            active
                              ? 'border-blue-900 bg-blue-50 text-blue-900'
                              : 'border-blue-200 bg-white text-slate-700 hover:bg-blue-50/50'
                          }`}
                        >
                          <span>{sector}</span>
                          {active && <Check className="h-3.5 w-3.5 text-blue-900" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-700">Delivery Methodologies</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {PM_METHODOLOGIES.map((method) => {
                      const active = methodologies.includes(method);
                      return (
                        <button
                          key={method}
                          type="button"
                          onClick={() => toggleArrayItem(methodologies, setMethodologies, method)}
                          className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                            active
                              ? 'border-blue-900 bg-blue-900 text-white'
                              : 'border-blue-200 bg-white text-slate-700 hover:bg-blue-50/50'
                          }`}
                        >
                          {method}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <div>
                  <p className="text-xs font-medium text-slate-700">Current Certifications</p>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {CERT_OPTIONS.map((cert) => {
                      const active = certifications.includes(cert);
                      return (
                        <button
                          key={cert}
                          type="button"
                          onClick={() => toggleArrayItem(certifications, setCertifications, cert)}
                          className={`flex items-center justify-between rounded-md border px-3 py-2 text-left text-xs font-medium transition-colors ${
                            active
                              ? 'border-blue-900 bg-blue-50 text-blue-900'
                              : 'border-blue-200 bg-white text-slate-700 hover:bg-blue-50/50'
                          }`}
                        >
                          <span>{cert}</span>
                          {active && <Check className="h-3.5 w-3.5 text-blue-900" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700">UK City / Location</label>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-800 focus:outline-none"
                      placeholder="London, Manchester, Edinburgh..."
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Postcode Area</label>
                    <input
                      type="text"
                      maxLength={8}
                      value={postcodeArea}
                      onChange={(e) => setPostcodeArea(e.target.value.toUpperCase())}
                      className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-800 focus:outline-none"
                      placeholder="EC2N"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700">Search radius (miles)</label>
                  <select
                    value={radiusMiles}
                    onChange={(e) => setRadiusMiles(Number.parseInt(e.target.value, 10))}
                    className="mt-1.5 w-48 rounded-md border border-blue-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-800 focus:outline-none"
                  >
                    <option value={10}>Within 10 miles</option>
                    <option value={25}>Within 25 miles</option>
                    <option value={50}>Within 50 miles</option>
                    <option value={100}>Within 100 miles</option>
                    <option value={250}>UK Wide / Remote</option>
                  </select>
                </div>
              </>
            )}

            {step === 4 && (
              <>
                <div>
                  <p className="text-xs font-medium text-slate-700">Preferred Engagement Type</p>
                  <div className="mt-2 grid grid-cols-3 gap-2 rounded-md bg-blue-900 p-1">
                    {[
                      { id: 'perm' as const, label: 'Permanent' },
                      { id: 'contract' as const, label: 'Contract' },
                      { id: 'both' as const, label: 'Both' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setWorkPreference(opt.id)}
                        className={`rounded px-3 py-2 text-xs font-medium transition-colors ${
                          workPreference === opt.id
                            ? 'bg-white text-blue-900 font-semibold shadow-xs'
                            : 'text-blue-100 hover:bg-blue-800 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {workPreference !== 'contract' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Target minimum salary (£ / year)
                      </label>
                      <input
                        type="number"
                        min={20000}
                        step={1000}
                        value={targetSalary}
                        onChange={(e) => setTargetSalary(e.target.value)}
                        className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-800 focus:outline-none"
                      />
                    </div>
                  )}

                  {workPreference !== 'perm' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700">
                        Target minimum day rate (£ / day)
                      </label>
                      <input
                        type="number"
                        min={150}
                        step={25}
                        value={targetDayRate}
                        onChange={(e) => setTargetDayRate(e.target.value)}
                        className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-blue-800 focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="mt-8 flex items-center justify-between border-t border-blue-100 pt-5">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep(step - 1)}
                className="inline-flex items-center gap-1 rounded-md border border-blue-300 px-4 py-2 text-xs font-medium text-blue-900 hover:bg-blue-50"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Back
              </button>
            ) : (
              <span />
            )}

            {step < 4 ? (
              <button
                type="button"
                onClick={() => setStep(step + 1)}
                className="inline-flex items-center gap-1 rounded-md bg-blue-900 px-4 py-2 text-xs font-medium text-white hover:bg-blue-950"
              >
                Continue
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={handleComplete}
                className="rounded-md bg-blue-900 px-5 py-2 text-xs font-medium text-white hover:bg-blue-950 disabled:opacity-50"
              >
                {saving ? 'Saving profile...' : 'Finish setup'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
