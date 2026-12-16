import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Building2, CheckCircle2, Eye, Lock, UserCheck, Users } from 'lucide-react';
import { PageMeta } from '../components/PageMeta';
import { FormField } from '../components/ui/FormField';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useToast } from '../components/ui/Toast';
import { useAuth } from '../contexts/AuthContext';
import { callEdgeFunction } from '../../lib/supabase/client';
import type { Employer, Job } from '../../lib/supabase/types';

const FREE_WEBMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'hotmail.co.uk',
  'live.com',
  'yahoo.com',
  'yahoo.co.uk',
  'aol.com',
  'icloud.com',
]);

export function EmployerRegisterPage() {
  const { showToast } = useToast();
  const [companyName, setCompanyName] = useState('');
  const [website, setWebsite] = useState('');
  const [contactName, setContactName] = useState('');
  const [workEmail, setWorkEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [industry, setIndustry] = useState('Technology & SaaS');
  const [sizeBand, setSizeBand] = useState('50-249');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [doneState, setDoneState] = useState<{ status: string; needsVerification: boolean } | null>(null);

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const emailClean = workEmail.trim().toLowerCase();
    const domain = emailClean.split('@')[1] ?? '';
    if (FREE_WEBMAIL_DOMAINS.has(domain)) {
      setErrorMsg(
        'Please use your company work email address. Free webmail domains (Gmail, Outlook, Yahoo, Hotmail) are blocked unless overridden by an admin.'
      );
      return;
    }

    if (website.trim() && !website.trim().startsWith('https://')) {
      setErrorMsg('Company website must start with https://');
      return;
    }

    setSubmitting(true);
    const res = await callEdgeFunction<{
      employer?: { status: string };
      needsVerification?: boolean;
    }>('employer-register', {
      method: 'POST',
      skipAuth: true,
      body: {
        companyName: companyName.trim(),
        website: website.trim(),
        contactName: contactName.trim(),
        workEmail: emailClean,
        phone: phone.trim(),
        industry: industry.trim(),
        sizeBand,
        password,
      },
    });
    setSubmitting(false);

    if (res.error) {
      setErrorMsg(res.error);
      return;
    }

    showToast('Employer registration submitted.', 'success');
    setDoneState({
      status: res.data?.employer?.status || 'pending',
      needsVerification: res.data?.needsVerification !== false,
    });
  }

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-12">
      <PageMeta
        title="Employer Registration — PMJobsUK"
        description="Register your UK hiring organisation on PMJobsUK to post Project Management roles directly."
        canonicalPath="/employers/register"
      />
      <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <div className="bg-blue-900 px-8 py-5 text-white">
          <p className="text-xs font-medium text-blue-200">UK Employers & Consultancies</p>
          <h1 className="mt-1 text-xl font-bold text-white">Register an Employer Account</h1>
        </div>

        <div className="p-8">
          {doneState ? (
            <div className="space-y-4 text-center py-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-50 text-teal-700">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-bold text-blue-950">Check your work email</h2>
              <p className="text-xs leading-relaxed text-slate-600">
                We have sent a verification link to <strong className="text-blue-950">{workEmail}</strong>. Confirm your email address before signing in.
              </p>
              <p className="text-xs leading-relaxed text-slate-600">
                Account approval status: <strong className="capitalize text-blue-950">{doneState.status}</strong>. Once verified, you can sign in to complete your company profile while our UK team approves your employer account.
              </p>
              <div className="pt-2">
                <Link
                  to="/login"
                  className="inline-block rounded-md bg-blue-900 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-950"
                >
                  Go to sign in
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleRegister} className="space-y-4">
              {errorMsg && (
                <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
                  {errorMsg}
                </p>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label="Company name" htmlFor="reg-emp-company" required>
                  <input
                    id="reg-emp-company"
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Acme UK Transformation Ltd"
                    className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
                  />
                </FormField>
                <FormField label="Company website (https://)" htmlFor="reg-emp-web">
                  <input
                    id="reg-emp-web"
                    type="url"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="https://www.acme.co.uk"
                    className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
                  />
                </FormField>
                <FormField label="Your full name" htmlFor="reg-emp-contact" required>
                  <input
                    id="reg-emp-contact"
                    type="text"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
                  />
                </FormField>
                <FormField label="Work email address" htmlFor="reg-emp-email" required>
                  <input
                    id="reg-emp-email"
                    type="email"
                    required
                    value={workEmail}
                    onChange={(e) => setWorkEmail(e.target.value)}
                    placeholder="hiring@company.co.uk"
                    className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
                  />
                </FormField>
                <FormField label="UK Phone" htmlFor="reg-emp-phone" required>
                  <input
                    id="reg-emp-phone"
                    type="text"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="020 7946 0000"
                    className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
                  />
                </FormField>
                <FormField label="Industry" htmlFor="reg-emp-industry" required>
                  <input
                    id="reg-emp-industry"
                    type="text"
                    required
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
                  />
                </FormField>
                <FormField label="Company size" htmlFor="reg-emp-size" required>
                  <select
                    id="reg-emp-size"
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
                <FormField label="Password (min 8 characters)" htmlFor="reg-emp-pw" required>
                  <input
                    id="reg-emp-pw"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
                  />
                </FormField>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-blue-100 pt-4">
                <p className="text-xs text-slate-500">
                  Already registered?{' '}
                  <Link to="/login" className="font-semibold text-blue-900 hover:underline">
                    Sign in
                  </Link>
                </p>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-md bg-blue-900 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
                >
                  {submitting ? 'Registering...' : 'Create employer account'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}

interface WorkspaceOverviewPayload {
  employer: Employer;
  jobs: Array<Job & { views_count?: number }>;
  applicantStats: { totalActive: number; newCount: number };
}

export function EmployerOverviewPage() {
  const { employerMember } = useAuth();
  const [data, setData] = useState<WorkspaceOverviewPayload | null>(null);

  useEffect(() => {
    callEdgeFunction<WorkspaceOverviewPayload>('employer-api', {
      method: 'POST',
      body: { action: 'get_workspace' },
    }).then((res) => {
      if (res.data) setData(res.data);
    });
  }, []);

  const employer = data?.employer || employerMember?.employers;
  const jobs = data?.jobs || [];
  const openJobsCount = jobs.filter((j) => j.posting_status === 'published' && j.is_active).length;
  const totalViews = jobs.reduce((acc, j) => acc + (j.views_count ?? 0) + (j.apply_clicks ?? 0), 0);
  const quotaTotal = employer?.free_job_quota ?? 3;
  const quotaUsed = jobs.filter((j) =>
    ['pending_review', 'published', 'paused', 'closed'].includes(j.posting_status || '')
  ).length;
  const quotaRemaining = Math.max(0, quotaTotal - quotaUsed);

  return (
    <div className="space-y-6">
      <PageMeta title="Employer Overview — PMJobsUK" noindex />
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-blue-900 px-6 py-5 text-white">
        <div>
          <p className="text-xs font-medium text-blue-200">Employer Overview</p>
          <h1 className="mt-1 text-xl font-bold text-white">
            {employer?.name || 'Employer Workspace'}
          </h1>
          <p className="mt-1 text-xs text-blue-100">
            Free job quota: {quotaUsed} of {quotaTotal} used ({quotaRemaining} remaining).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/employer/profile"
            className="rounded-md border border-blue-400 bg-blue-950/50 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-950"
          >
            Company profile
          </Link>
          {employer?.status === 'approved' && (
            <Link
              to="/employer/jobs"
              className="rounded-md bg-white px-3.5 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
            >
              Manage jobs
            </Link>
          )}
        </div>
      </div>

      {employer?.status !== 'approved' && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <p className="font-semibold">
            Account status: <span className="capitalize">{employer?.status || 'pending'}</span>
          </p>
          <p className="mt-1">
            {employer?.status === 'rejected' && employer.rejection_reason
              ? `Reason: ${employer.rejection_reason}`
              : 'Your company profile can be updated now. Job publishing and applicant pipelines unlock once an administrator approves your organisation.'}
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-blue-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Open Jobs</span>
            <Briefcase className="h-4 w-4 text-blue-900" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-blue-950 tabular-nums">{openJobsCount}</p>
        </div>
        <div className="rounded-lg border border-blue-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>New Applicants</span>
            <UserCheck className="h-4 w-4 text-teal-700" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-blue-950 tabular-nums">
            {data?.applicantStats?.newCount ?? 0}
          </p>
        </div>
        <div className="rounded-lg border border-blue-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Views & Clicks</span>
            <Eye className="h-4 w-4 text-blue-900" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-blue-950 tabular-nums">{totalViews}</p>
        </div>
        <div className="rounded-lg border border-blue-200 bg-white p-5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Remaining Quota</span>
            <Building2 className="h-4 w-4 text-blue-900" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-blue-950 tabular-nums">{quotaRemaining}</p>
        </div>
      </div>

      {/* Talent Search Notice (Never expose candidate database) */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-blue-200 bg-white p-5">
        <div>
          <p className="text-sm font-bold text-blue-950">Direct Talent Search</p>
          <p className="mt-1 text-xs text-slate-600">
            {employer?.talent_access
              ? 'Talent access flag is enabled on your account; curated introductions will appear here as enabled by admins.'
              : 'Coming soon — direct candidate sourcing is not enabled in this release. You can review every candidate who applies directly to your vacancies.'}
          </p>
        </div>
        <StatusBadge label={employer?.talent_access ? 'Enabled' : 'Coming soon'} tone="info" />
      </div>
    </div>
  );
}

export function EmployerTeamPage() {
  const [team, setTeam] = useState<
    Array<{ id: string; member_role: string; created_at: string; profiles: { full_name: string; email: string } | null }>
  >([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    callEdgeFunction<{ team: typeof team }>('employer-api', {
      method: 'POST',
      body: { action: 'get_workspace' },
    }).then((res) => {
      if (res.data?.team) setTeam(res.data.team);
      setLoading(false);
    });
  }, []);

  return (
    <div className="space-y-5">
      <PageMeta title="Team Members — Employer Portal" noindex />
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-blue-900 px-6 py-4 text-white">
        <div>
          <h1 className="text-xl font-bold text-white">Employer Team</h1>
          <p className="mt-1 text-xs text-blue-100">
            Account owner access (multi-recruiter team invites arrive in Phase 2).
          </p>
        </div>
        <button
          type="button"
          disabled
          className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-blue-950/60 px-3 py-2 text-xs font-medium text-blue-200 opacity-70 cursor-not-allowed"
        >
          <Lock className="h-3.5 w-3.5" />
          Invite recruiter (Phase 2)
        </button>
      </div>

      <div className="rounded-lg border border-blue-200 bg-white divide-y divide-blue-100">
        {loading ? (
          <div className="p-6 text-xs text-slate-500">Loading team members...</div>
        ) : (
          team.map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-4 p-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-md bg-blue-50 text-blue-900">
                  <Users className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-blue-950">
                    {m.profiles?.full_name || 'Account Owner'}
                  </p>
                  <p className="text-xs text-slate-600">{m.profiles?.email}</p>
                </div>
              </div>
              <StatusBadge label={m.member_role} tone="info" />
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function EmployerSettingsPage() {
  const { employerMember, updatePassword } = useAuth();
  const { showToast } = useToast();
  const employer = employerMember?.employers;

  const [newPassword, setNewPassword] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  async function handlePasswordSave(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      showToast('Password must be at least 8 characters.', 'error');
      return;
    }
    setSavingPw(true);
    const res = await updatePassword(newPassword);
    setSavingPw(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setNewPassword('');
    showToast('Password updated.', 'success');
  }

  return (
    <div className="space-y-6">
      <PageMeta title="Employer Settings — PMJobsUK" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-4 text-white">
        <h1 className="text-xl font-bold text-white">Employer Settings & Plan</h1>
        <p className="mt-1 text-xs text-blue-100">
          Quota details and account security for {employer?.name || 'your company'}.
        </p>
      </div>

      <section className="rounded-lg border border-blue-200 bg-white p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-blue-950">Free Employer Quota</h2>
            <p className="mt-1 text-xs text-slate-600">
              Your account includes <span className="font-mono font-semibold">{employer?.free_job_quota ?? 3}</span> free job postings. Used:{' '}
              <span className="font-mono font-semibold">{employer?.jobs_posted_total ?? 0}</span>.
            </p>
          </div>
          <button
            type="button"
            disabled
            className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-medium text-slate-600 opacity-75 cursor-not-allowed"
          >
            <Lock className="h-3.5 w-3.5" />
            Upgrade plan (coming soon)
          </button>
        </div>
      </section>

      <section className="rounded-lg border border-blue-200 bg-white p-6">
        <h2 className="text-sm font-bold text-blue-950">Change Account Password</h2>
        <form onSubmit={handlePasswordSave} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-700">
              New password (min 8 characters)
            </label>
            <input
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
              placeholder="••••••••"
            />
          </div>
          <button
            type="submit"
            disabled={savingPw}
            className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
          >
            {savingPw ? 'Updating...' : 'Update password'}
          </button>
        </form>
      </section>
    </div>
  );
}
