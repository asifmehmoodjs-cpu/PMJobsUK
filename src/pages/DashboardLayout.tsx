import { useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import {
  Bell,
  Bookmark,
  Briefcase,
  Download,
  FileText,
  Kanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  User as UserIcon,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ADMIN_ROLES } from '../components/RouteGuards';
import { JobBoard } from '../components/JobBoard';
import { PageMeta } from '../components/PageMeta';
import { EmptyState } from '../components/ui/EmptyState';
import { OverviewView } from '../components/dashboard/OverviewView';
import { CvManagerView } from '../components/dashboard/CvManagerView';
import { ApplicationsView } from '../components/dashboard/ApplicationsView';
import { CandidateProfileView } from '../components/dashboard/CandidateProfileView';
import { callEdgeFunction, getPublicSupabaseConfig, getSupabaseBrowserClient } from '../../lib/supabase/client';
import type { ToolRegistryItem } from '../../lib/supabase/types';

const SIDEBAR_ITEMS = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/dashboard/jobs', label: 'Recommended Jobs', icon: Briefcase, end: false },
  { to: '/dashboard/saved', label: 'Saved Jobs', icon: Bookmark, end: false },
  { to: '/dashboard/applications', label: 'My Applications', icon: Kanban, end: false },
  { to: '/dashboard/cv', label: 'CV Manager', icon: FileText, end: false },
  { to: '/dashboard/optimiser', label: 'CV Optimiser', icon: Sparkles, end: false },
  { to: '/dashboard/alerts', label: 'Job Alerts', icon: Bell, end: false },
  { to: '/dashboard/tools', label: 'Career Tools', icon: Wrench, end: false },
  { to: '/dashboard/profile', label: 'Profile', icon: UserIcon, end: false },
  { to: '/dashboard/settings', label: 'Settings', icon: Settings, end: false },
];

function SavedJobsView() {
  const { user } = useAuth();
  const [rows, setRows] = useState<
    Array<{
      id: string;
      created_at: string;
      jobs: { title: string; slug: string; company: string; location: string; apply_url: string } | null;
    }>
  >([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('saved_jobs')
      .select('id, created_at, jobs(title, slug, company, location, apply_url)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        setRows((data as unknown as typeof rows) || []);
        setLoading(false);
      });
  }, [user]);

  async function removeSaved(id: string) {
    const supabase = getSupabaseBrowserClient();
    await supabase.from('saved_jobs').delete().eq('id', id);
    setRows((prev) => prev.filter((r) => r.id !== id));
  }

  return (
    <div className="space-y-4">
      <PageMeta title="Saved Jobs — PMJobsUK" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-4 text-white">
        <h1 className="text-xl font-bold text-white">Saved Jobs</h1>
        <p className="mt-1 text-xs text-blue-100">Roles bookmarked to your private UK candidate shortlist.</p>
      </div>
      {loading ? (
        <div className="h-32 rounded-lg border border-blue-200 bg-white animate-pulse" />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title="No saved roles yet"
          description="Save roles from the UK Job Board to review or apply later."
          action={
            <Link
              to="/dashboard/jobs"
              className="rounded-md bg-blue-900 px-4 py-2 text-xs font-medium text-white hover:bg-blue-950"
            >
              Browse UK jobs
            </Link>
          }
        />
      ) : (
        <div className="divide-y divide-blue-100 rounded-lg border border-blue-200 bg-white">
          {rows.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-4 p-4 hover:bg-blue-50/40">
              <div>
                <Link
                  to={r.jobs?.slug ? `/jobs/${r.jobs.slug}` : '/dashboard/jobs'}
                  className="text-sm font-semibold text-blue-950 hover:underline"
                >
                  {r.jobs?.title || 'Saved Listing'}
                </Link>
                <p className="text-xs text-slate-600">
                  {r.jobs?.company} · {r.jobs?.location}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {r.jobs?.slug && (
                  <Link
                    to={`/jobs/${r.jobs.slug}`}
                    className="rounded-md bg-blue-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-950"
                  >
                    View role
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => removeSaved(r.id)}
                  className="rounded-md border border-blue-300 px-3 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-50"
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function CandidateToolsView() {
  const [tools, setTools] = useState<ToolRegistryItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('tools')
      .select('*')
      .eq('is_enabled', true)
      .in('audience', ['candidate', 'both'])
      .order('sort_order', { ascending: true })
      .then(({ data }) => {
        setTools((data as ToolRegistryItem[]) || []);
        setLoading(false);
      });
  }, []);

  return (
    <div className="space-y-5">
      <PageMeta title="Candidate Career Tools — PMJobsUK" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-4 text-white">
        <h1 className="text-xl font-bold text-white">Candidate PM Career Tools</h1>
        <p className="mt-1 text-xs text-blue-100">
          Tools registered for signed-in UK Project Management candidates.
        </p>
      </div>

      {loading ? (
        <div className="h-32 rounded-lg border border-blue-200 bg-white animate-pulse" />
      ) : tools.length === 0 ? (
        <EmptyState
          icon={Wrench}
          title="No candidate tools currently enabled"
          description="Explore public UK salary and certification tools while candidate tools are configured."
          action={
            <Link
              to="/tools"
              className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
            >
              Open public tools hub
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {tools.map((tool) => (
            <div
              key={tool.id}
              className="flex flex-col justify-between rounded-lg border border-blue-200 bg-white p-5 space-y-3"
            >
              <div>
                <h2 className="text-sm font-bold text-blue-950">{tool.name}</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{tool.description}</p>
              </div>
              <div>
                <Link
                  to={tool.route_path}
                  className="inline-block rounded-md bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-950"
                >
                  Open tool
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AlertsShell() {
  const { user } = useAuth();
  const [alerts, setAlerts] = useState<
    Array<{ id: string; name: string; keywords: string; frequency: string; is_active: boolean }>
  >([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('job_alerts')
      .select('id, name, keywords, frequency, is_active')
      .eq('user_id', user.id)
      .then(({ data }) => {
        setAlerts(data || []);
        setLoading(false);
      });
  }, [user]);

  return (
    <div className="space-y-4">
      <PageMeta title="Job Alerts — PMJobsUK" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-4 text-white">
        <h1 className="text-xl font-bold text-white">Job Alerts</h1>
        <p className="mt-1 text-xs text-blue-100">Instant, daily, or weekly UK PM role email digests.</p>
      </div>
      {loading ? (
        <div className="h-32 rounded-lg border border-blue-200 bg-white animate-pulse" />
      ) : alerts.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="No job alerts configured"
          description="Custom email job alerts and digest schedules activate in Phase 7."
        />
      ) : (
        <div className="divide-y divide-blue-100 rounded-lg border border-blue-200 bg-white">
          {alerts.map((a) => (
            <div key={a.id} className="flex items-center justify-between p-4 text-sm hover:bg-blue-50/40">
              <div>
                <p className="font-semibold text-slate-900">{a.name}</p>
                <p className="text-xs text-slate-600">{a.keywords}</p>
              </div>
              <span className="font-mono text-xs font-medium capitalize text-blue-900">
                {a.frequency} · {a.is_active ? 'Active' : 'Paused'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function CvOptimiserShell() {
  const { profile } = useAuth();
  return (
    <div className="space-y-6">
      <PageMeta title="CV Optimiser — PMJobsUK" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-4 text-white">
        <h1 className="text-xl font-bold text-white">CV Optimiser</h1>
        <p className="mt-1 text-xs text-blue-100">
          ATS scoring, keyword gap check, and UK PM achievement bullet coaching.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-blue-200 bg-white p-5">
          <p className="text-xs font-semibold text-blue-900">Monthly AI Analyses Used</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {profile?.cv_analyses_this_month ?? 0} / 15
          </p>
          <p className="mt-1 text-xs text-slate-600">Scorecards & target job comparison arrive in Phase 7.</p>
        </div>
        <div className="rounded-lg border border-blue-200 bg-white p-5 space-y-2">
          <p className="text-xs font-semibold text-blue-900">Upload & Parse Your CV First</p>
          <p className="text-xs text-slate-600">
            Store your PDF or DOCX CVs in CV Manager now so they are ready for both direct job applications and ATS optimisation.
          </p>
          <Link
            to="/dashboard/cv"
            className="inline-block rounded-md bg-blue-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-950"
          >
            Go to CV Manager
          </Link>
        </div>
      </div>
    </div>
  );
}

function SettingsView() {
  const { updatePassword, signOut } = useAuth();
  const navigate = useNavigate();

  const [newPassword, setNewPassword] = useState('');
  const [pwFeedback, setPwFeedback] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [deletePhrase, setDeletePhrase] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handlePasswordChange(e: React.FormEvent) {
    e.preventDefault();
    setPwFeedback(null);
    if (newPassword.length < 8) {
      setPwFeedback('Password must be at least 8 characters.');
      return;
    }
    const res = await updatePassword(newPassword);
    setPwFeedback(res.error ? res.error : 'Password updated.');
    if (!res.error) setNewPassword('');
  }

  async function handleGdprExport() {
    setExportError(null);
    setExporting(true);
    try {
      const { url, anonKey } = getPublicSupabaseConfig();
      const supabase = getSupabaseBrowserClient();
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error('Active session required.');

      const res = await fetch(`${url.replace(/\/+$/, '')}/functions/v1/gdpr-export`, {
        method: 'GET',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${token}`,
        },
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `Export failed (${res.status})`);
      }

      const blob = await res.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = 'pmjobsuk-gdpr-data-export.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(downloadUrl);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to export data.');
    } finally {
      setExporting(false);
    }
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setDeleteError(null);
    if (deletePhrase !== 'DELETE') {
      setDeleteError('Type DELETE exactly to confirm.');
      return;
    }

    setDeleting(true);
    const res = await callEdgeFunction('gdpr-delete-account', {
      method: 'POST',
      body: { confirm: 'DELETE' },
    });
    setDeleting(false);

    if (res.error) {
      setDeleteError(res.error);
      return;
    }

    await signOut();
    navigate('/', { replace: true });
  }

  return (
    <div className="space-y-6">
      <PageMeta title="Account Settings & UK GDPR — PMJobsUK" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-4 text-white">
        <h1 className="text-xl font-bold text-white">Account Settings & UK GDPR</h1>
        <p className="mt-1 text-xs text-blue-100">
          Manage your password, export your personal data, or permanently delete your account.
        </p>
      </div>

      {/* Password Update */}
      <section className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <div className="bg-blue-900 px-6 py-3 text-white">
          <h2 className="text-sm font-semibold">Change Password</h2>
        </div>
        <div className="p-6">
          <form onSubmit={handlePasswordChange} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-700">New password (min 8 characters)</label>
              <input
                type="password"
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 text-sm text-slate-900 focus:border-blue-800 focus:outline-none"
                placeholder="••••••••"
              />
            </div>
            <button
              type="submit"
              className="whitespace-nowrap rounded-md bg-blue-900 px-4 py-2 text-xs font-medium text-white hover:bg-blue-950"
            >
              Update password
            </button>
          </form>
          {pwFeedback && <p className="mt-2 text-xs text-slate-700">{pwFeedback}</p>}
        </div>
      </section>

      {/* UK GDPR Data Export */}
      <section className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <div className="bg-blue-900 px-6 py-3 text-white">
          <h2 className="text-sm font-semibold">UK GDPR Data Export</h2>
        </div>
        <div className="p-6">
          <p className="text-xs text-slate-600">
            Download a portable JSON archive containing your profile, saved jobs, applications, CV analyses, alerts, and certifications.
          </p>
          {exportError && <p className="mt-2 text-xs text-red-700">{exportError}</p>}
          <button
            type="button"
            disabled={exporting}
            onClick={handleGdprExport}
            className="mt-4 inline-flex items-center gap-2 rounded-md bg-blue-900 px-4 py-2 text-xs font-medium text-white hover:bg-blue-950 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? 'Preparing archive...' : 'Download my data (JSON)'}
          </button>
        </div>
      </section>

      {/* UK GDPR Account Deletion */}
      <section className="rounded-lg border border-red-200 bg-white p-6">
        <h2 className="text-sm font-semibold text-red-900">Delete Account Permanently</h2>
        <p className="mt-1 text-xs text-slate-600">
          This permanently removes your login, profile, saved jobs, applications, alerts, and private CV storage files. This cannot be undone.
        </p>
        {deleteError && <p className="mt-2 text-xs text-red-700">{deleteError}</p>}
        <form onSubmit={handleDeleteAccount} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-700">
              Type <span className="font-mono font-semibold">DELETE</span> to confirm
            </label>
            <input
              type="text"
              value={deletePhrase}
              onChange={(e) => setDeletePhrase(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-red-600 focus:outline-none"
              placeholder="DELETE"
            />
          </div>
          <button
            type="submit"
            disabled={deleting}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-red-700 px-4 py-2 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {deleting ? 'Deleting...' : 'Delete account'}
          </button>
        </form>
      </section>
    </div>
  );
}

export function DashboardLayout() {
  const { profile, signOut } = useAuth();
  const navigate = useNavigate();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const isAdminStaff = Boolean(profile && ADMIN_ROLES.includes(profile.role));

  async function handleSignOut() {
    await signOut();
    navigate('/', { replace: true });
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col md:flex-row">
      {/* Mobile Sidebar Bar */}
      <div className="flex items-center justify-between border-b border-blue-950 bg-blue-950 px-6 py-3 text-white md:hidden">
        <span className="text-xs font-semibold text-white">Candidate Dashboard</span>
        <button
          type="button"
          onClick={() => setMobileNavOpen(!mobileNavOpen)}
          className="rounded-md border border-blue-800 p-1.5 text-white hover:bg-blue-900"
        >
          {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {/* Sidebar */}
      <aside
        className={`${
          mobileNavOpen ? 'block' : 'hidden'
        } w-full shrink-0 border-b border-blue-950 bg-blue-950 p-4 text-white md:block md:w-64 md:border-r md:border-b-0`}
      >
        <div className="mb-4 border-b border-blue-800 pb-4">
          <p className="truncate text-sm font-semibold text-white">
            {profile?.full_name || 'UK PM Member'}
          </p>
          <p className="truncate text-xs text-blue-200">
            {profile?.current_title || profile?.email}
          </p>
        </div>

        <nav className="space-y-1">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileNavOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-white text-blue-950 font-semibold shadow-xs'
                      : 'text-blue-100 hover:bg-blue-900 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="mt-6 space-y-1 border-t border-blue-800 pt-4">
          {isAdminStaff && (
            <Link
              to="/admin"
              className="flex items-center gap-2.5 rounded-md px-3 py-2 text-xs font-medium text-blue-100 hover:bg-blue-900 hover:text-white"
            >
              <Shield className="h-4 w-4 shrink-0" />
              <span>Admin Console</span>
            </Link>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium text-blue-100 hover:bg-blue-900 hover:text-white"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="min-w-0 flex-1 p-6 lg:p-8">
        <Routes>
          <Route index element={<OverviewView />} />
          <Route
            path="jobs"
            element={
              <div className="space-y-5">
                <PageMeta title="Recommended UK PM Jobs — Dashboard" noindex />
                <div className="rounded-lg bg-blue-900 px-6 py-4 text-white">
                  <h1 className="text-xl font-bold text-white">Recommended UK PM Roles</h1>
                  <p className="mt-1 text-xs text-blue-200">
                    Tailored to {profile?.location || 'UK'} · {profile?.work_preference || 'perm & contract'}
                  </p>
                </div>
                <JobBoard />
              </div>
            }
          />
          <Route path="saved" element={<SavedJobsView />} />
          <Route path="applications" element={<ApplicationsView />} />
          <Route path="cv" element={<CvManagerView />} />
          <Route path="optimiser" element={<CvOptimiserShell />} />
          <Route path="alerts" element={<AlertsShell />} />
          <Route path="tools" element={<CandidateToolsView />} />
          <Route path="profile" element={<CandidateProfileView />} />
          <Route path="settings" element={<SettingsView />} />
        </Routes>
      </div>
    </div>
  );
}
