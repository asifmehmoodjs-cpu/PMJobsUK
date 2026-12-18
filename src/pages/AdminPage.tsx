import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  Briefcase,
  Building2,
  ClipboardCheck,
  Database,
  Download,
  Eye,
  FileCheck2,
  Mail,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { PageMeta } from '../components/PageMeta';
import { DataTable, type DataTableColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useToast } from '../components/ui/Toast';
import { escapeCsvValue, triggerCsvDownload } from '../lib/csv';
import { callEdgeFunction, isSupabaseClientConfigured } from '../../lib/supabase/client';
import type { UserRole } from '../../lib/supabase/types';

interface AdminUserRow {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_suspended: boolean;
  onboarding_completed: boolean;
  current_title: string | null;
  years_experience?: number | null;
  sectors?: string[];
  methodologies?: string[];
  certifications?: string[];
  location: string | null;
  postcode_area?: string | null;
  work_preference: string;
  cv_analyses_this_month: number;
  created_at: string;
}

interface HealthCheckResult {
  ok: boolean;
  service: string;
  supabaseConfigured: boolean;
  encryptionKeyConfigured: boolean;
}

interface DashboardKpis {
  totalUsers: number;
  newSignups7d: number;
  totalCandidates: number;
  activeJobs: number;
  jobsAddedToday: number;
  pendingJobs: number;
  pendingEmployers: number;
  applications7d: number;
  alertEmails7d: number;
  cvParsesTotal: number;
  cvParsesNeedsReview: number;
  aiAnalyses30d: number;
  openReportedJobs: number;
}

interface DailySeriesPoint {
  date: string;
  jobsAdded: number;
  applications: number;
  signups: number;
}

interface SystemHealthPayload {
  database: {
    database_bytes: number;
    database_mb: number;
    free_limit_mb: number;
    active_jobs: number;
    expired_jobs: number;
    total_users: number;
  } | null;
  storage: {
    cvsCount: number;
    cvsBytes: number;
    mediaCount: number;
    mediaBytes: number;
  };
  cronStatus: Array<{
    name: string;
    lastRunAt: string | null;
    status: string;
    detail: string;
  }>;
  envPresence: Array<{ name: string; present: boolean }>;
  recentErrors: Array<{
    id: string;
    source_id: string;
    level: string;
    message: string;
    created_at: string;
  }>;
}

const ALL_ROLES: UserRole[] = ['user', 'employer', 'support', 'editor', 'admin', 'super_admin'];

export function AdminOverviewPage() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [kpis, setKpis] = useState<DashboardKpis | null>(null);
  const [series, setSeries] = useState<DailySeriesPoint[]>([]);
  const [jobsByStatus, setJobsByStatus] = useState<Array<{ status: string; count: number }>>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    callEdgeFunction<{
      kpis: DashboardKpis;
      dailySeries: DailySeriesPoint[];
      jobsByStatus: Array<{ status: string; count: number }>;
    }>('admin-api', {
      method: 'POST',
      body: { action: 'dashboard_kpis' },
    })
      .then((res) => {
        if (!active) return;
        setLoading(false);
        if (res.error) {
          setError(res.error);
          return;
        }
        setKpis(res.data?.kpis ?? null);
        setSeries(res.data?.dailySeries ?? []);
        setJobsByStatus(res.data?.jobsByStatus ?? []);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const maxBar = Math.max(
    1,
    ...series.map((s) => Math.max(s.jobsAdded, s.applications, s.signups))
  );

  const cards = kpis
    ? [
        { label: 'Registered Users', value: kpis.totalUsers, sub: `+${kpis.newSignups7d} last 7d`, icon: Users, to: '/admin/users' },
        { label: 'Candidate Records', value: kpis.totalCandidates, sub: `${kpis.cvParsesNeedsReview} CV reviews queued`, icon: UserCheck, to: '/admin/candidates' },
        { label: 'Active UK Jobs', value: kpis.activeJobs, sub: `+${kpis.jobsAddedToday} added today`, icon: Briefcase, to: '/admin/jobs' },
        { label: 'Pending Employers', value: kpis.pendingEmployers, sub: `${kpis.pendingJobs} jobs awaiting review`, icon: Building2, to: '/admin/employers' },
        { label: 'Applications (7d)', value: kpis.applications7d, sub: `${kpis.openReportedJobs} open job reports`, icon: ClipboardCheck, to: '/admin/applications' },
        { label: 'Alert Emails (7d)', value: kpis.alertEmails7d, sub: 'SMTP digest dispatches', icon: Mail, to: '/admin/email' },
        { label: 'Parsed CVs', value: kpis.cvParsesTotal, sub: `${kpis.cvParsesNeedsReview} low confidence / OCR`, icon: FileCheck2, to: '/admin/candidates' },
        { label: 'AI CV Analyses (30d)', value: kpis.aiAnalyses30d, sub: 'Optimiser & scorer runs', icon: Sparkles, to: '/admin/ai' },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageMeta title="Admin Dashboard" noindex />
      <div className="flex flex-col justify-between gap-4 rounded-lg bg-blue-900 px-6 py-6 text-white sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-blue-200">Operations Console</p>
          <h1 className="mt-1 text-2xl font-bold text-white">PMJobsUK Admin Dashboard</h1>
          <p className="mt-1 text-sm text-blue-100">
            Signed in as <span className="font-mono text-white">{profile?.email}</span> · Role:{' '}
            <span className="font-mono font-semibold text-white">{profile?.role}</span>
          </p>
        </div>
        <div className="inline-flex items-center gap-2 text-xs text-blue-200">
          <ShieldCheck className="h-4 w-4 text-teal-300" />
          <span>Server-verified role enforcement</span>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="h-28 animate-pulse rounded-lg border border-blue-200 bg-white" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {cards.map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.label}
                  to={card.to}
                  className="group rounded-lg border border-blue-200 bg-white p-5 transition-colors hover:border-blue-800"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-600">{card.label}</span>
                    <Icon className="h-4 w-4 text-teal-700" />
                  </div>
                  <p className="mt-2 font-mono text-2xl font-bold text-blue-950 tabular-nums">
                    {card.value.toLocaleString()}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 group-hover:text-blue-900">{card.sub}</p>
                </Link>
              );
            })}
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-lg border border-blue-200 bg-white p-6 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-blue-950">14-Day Platform Activity</h2>
                  <p className="text-xs text-slate-500">Daily jobs added, on-platform applications, and sign-ups</p>
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-blue-900" /> Jobs
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-teal-600" /> Applications
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-blue-300" /> Sign-ups
                  </span>
                </div>
              </div>

              <div className="mt-6 flex h-44 items-end gap-1.5 border-b border-blue-100 pb-2">
                {series.map((pt) => (
                  <div key={pt.date} className="flex flex-1 flex-col items-center gap-1">
                    <div className="flex h-36 w-full items-end justify-center gap-0.5">
                      <div
                        title={`${pt.date}: ${pt.jobsAdded} jobs`}
                        className="w-2 rounded-t bg-blue-900"
                        style={{ height: `${Math.max(4, Math.round((pt.jobsAdded / maxBar) * 100))}%` }}
                      />
                      <div
                        title={`${pt.date}: ${pt.applications} applications`}
                        className="w-2 rounded-t bg-teal-600"
                        style={{ height: `${Math.max(4, Math.round((pt.applications / maxBar) * 100))}%` }}
                      />
                      <div
                        title={`${pt.date}: ${pt.signups} sign-ups`}
                        className="w-2 rounded-t bg-blue-300"
                        style={{ height: `${Math.max(4, Math.round((pt.signups / maxBar) * 100))}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-400 tabular-nums">{pt.date.slice(5)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-blue-200 bg-white p-6">
              <h2 className="text-sm font-bold text-blue-950">Jobs by Posting Status</h2>
              <p className="mt-1 text-xs text-slate-500">Live inventory distribution</p>
              <div className="mt-4 space-y-3">
                {jobsByStatus.length === 0 ? (
                  <p className="text-xs text-slate-500">No jobs recorded yet.</p>
                ) : (
                  jobsByStatus.map((row) => {
                    const total = jobsByStatus.reduce((sum, r) => sum + r.count, 0) || 1;
                    const pct = Math.round((row.count / total) * 100);
                    return (
                      <div key={row.status} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700">{row.status}</span>
                          <span className="font-mono text-blue-950 tabular-nums">
                            {row.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-blue-50">
                          <div className="h-full rounded-full bg-blue-900" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function AdminUsersPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [search, setSearch] = useState(searchParams.get('q') || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewedUser, setViewedUser] = useState<AdminUserRow | null>(null);

  const loadUsers = useCallback(async (q = '') => {
    setLoading(true);
    setError(null);
    const res = await callEdgeFunction<{ users: AdminUserRow[]; actorRole: UserRole }>('admin-users', {
      method: 'POST',
      body: { action: 'list', page: 1, pageSize: 100, search: q },
    });
    setLoading(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setUsers(res.data?.users || []);
  }, []);

  useEffect(() => {
    loadUsers(searchParams.get('q') || '');
  }, [loadUsers, searchParams]);

  async function handleViewUser(target: AdminUserRow) {
    const res = await callEdgeFunction<{ user: AdminUserRow }>('admin-users', {
      method: 'POST',
      body: { action: 'get', userId: target.id },
    });
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setViewedUser(res.data?.user ?? target);
  }

  async function handleToggleSuspend(target: AdminUserRow) {
    const res = await callEdgeFunction<{ user: AdminUserRow }>('admin-users', {
      method: 'POST',
      body: {
        action: target.is_suspended ? 'unsuspend' : 'suspend',
        userId: target.id,
      },
    });
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(`Updated ${target.email} (${!target.is_suspended ? 'suspended' : 'reactivated'}).`, 'success');
    await loadUsers(search);
  }

  async function handleRoleChange(target: AdminUserRow, nextRole: UserRole) {
    const res = await callEdgeFunction<{ user: AdminUserRow }>('admin-users', {
      method: 'POST',
      body: { action: 'change_role', userId: target.id, role: nextRole },
    });
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(`Changed ${target.email} role to ${nextRole}.`, 'success');
    await loadUsers(search);
  }

  function handleExportCsv() {
    const header = ['Full Name', 'Email', 'Role', 'Status', 'Title', 'Location', 'Work Preference', 'CV Runs', 'Created'].join(',');
    const lines = users.map((u) =>
      [
        escapeCsvValue(u.full_name),
        escapeCsvValue(u.email),
        escapeCsvValue(u.role),
        escapeCsvValue(u.is_suspended ? 'suspended' : 'active'),
        escapeCsvValue(u.current_title || ''),
        escapeCsvValue(u.location || ''),
        escapeCsvValue(u.work_preference),
        escapeCsvValue(u.cv_analyses_this_month),
        escapeCsvValue(u.created_at),
      ].join(',')
    );
    triggerCsvDownload(`pmjobsuk-users-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...lines].join('\n'));
  }

  const canSuspend = profile?.role === 'admin' || profile?.role === 'super_admin';
  const canChangeRole = profile?.role === 'admin' || profile?.role === 'super_admin';

  const columns: DataTableColumn<AdminUserRow>[] = [
    {
      key: 'user',
      header: 'User',
      render: (u) => (
        <div>
          <p className="font-semibold text-slate-900">{u.full_name || '—'}</p>
          <p className="font-mono text-slate-600">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'profile',
      header: 'PM Profile',
      render: (u) => (
        <span className="text-slate-600">
          {u.current_title || 'Onboarding pending'} · {u.location || 'UK'}
        </span>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (u) =>
        canChangeRole &&
        u.id !== profile?.id &&
        (profile?.role === 'super_admin' || (u.role !== 'admin' && u.role !== 'super_admin')) ? (
          <select
            aria-label={`Role for ${u.email}`}
            value={u.role}
            onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
            className="rounded border border-blue-300 bg-white px-2 py-1 font-mono text-xs text-blue-950 focus:border-blue-800 focus:outline-none"
          >
            {(profile?.role === 'super_admin'
              ? ALL_ROLES
              : (['user', 'employer', 'support', 'editor'] as UserRole[])
            ).map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        ) : (
          <span className="font-mono text-blue-950">{u.role}</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (u) => (
        <StatusBadge
          label={u.is_suspended ? 'Suspended' : 'Active'}
          tone={u.is_suspended ? 'danger' : 'success'}
        />
      ),
    },
    {
      key: 'cvRuns',
      header: 'CV Runs',
      align: 'right',
      render: (u) => <span className="font-mono text-slate-700 tabular-nums">{u.cv_analyses_this_month}</span>,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (u) => (
        <div className="inline-flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleViewUser(u)}
            className="inline-flex items-center gap-1 rounded border border-blue-200 px-2 py-1 text-xs font-medium text-blue-900 hover:bg-blue-50"
          >
            <Eye className="h-3.5 w-3.5" /> View
          </button>
          {canSuspend && u.id !== profile?.id && (profile?.role === 'super_admin' || (u.role !== 'admin' && u.role !== 'super_admin')) ? (
            <button
              type="button"
              onClick={() => handleToggleSuspend(u)}
              className="rounded border border-blue-300 px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-blue-50"
            >
              {u.is_suspended ? 'Unsuspend' : 'Suspend'}
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageMeta title="Users — Admin" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-blue-200">Identity & Access Control</p>
            <h1 className="mt-1 text-xl font-bold text-white">Registered Accounts</h1>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-blue-200 tabular-nums">{users.length} users</span>
            {canSuspend && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-blue-950 hover:bg-blue-50"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
            )}
          </div>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadUsers(search);
        }}
        className="flex gap-2 rounded-lg border border-blue-950 bg-blue-900 p-3"
      >
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-blue-800" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search users by email..."
            className="w-full rounded-md border border-blue-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-blue-950 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="rounded-md bg-white px-4 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
        >
          Search
        </button>
      </form>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <DataTable
          columns={columns}
          rows={users}
          rowKey={(u) => u.id}
          loading={loading}
          emptyState={
            <EmptyState
              icon={Users}
              title="No matching user accounts"
              description="No user accounts matched your search query."
            />
          }
        />
      </div>

      <Modal
        open={Boolean(viewedUser)}
        onClose={() => setViewedUser(null)}
        title={viewedUser?.full_name || viewedUser?.email || 'User Account'}
        subtitle={viewedUser?.email}
      >
        {viewedUser && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-md border border-blue-100 bg-blue-50/40 p-4">
              <div>
                <p className="text-slate-500">Role</p>
                <p className="font-mono font-semibold text-blue-950">{viewedUser.role}</p>
              </div>
              <div>
                <p className="text-slate-500">Account Status</p>
                <p className="font-semibold text-slate-900">{viewedUser.is_suspended ? 'Suspended' : 'Active'}</p>
              </div>
              <div>
                <p className="text-slate-500">Current Title</p>
                <p className="text-slate-900">{viewedUser.current_title || 'Not set'}</p>
              </div>
              <div>
                <p className="text-slate-500">Location</p>
                <p className="text-slate-900">{viewedUser.location || 'UK'} {viewedUser.postcode_area || ''}</p>
              </div>
              <div>
                <p className="text-slate-500">Work Preference</p>
                <p className="text-slate-900">{viewedUser.work_preference}</p>
              </div>
              <div>
                <p className="text-slate-500">Created</p>
                <p className="text-slate-900">{new Date(viewedUser.created_at).toLocaleDateString('en-GB')}</p>
              </div>
            </div>
            {(viewedUser.certifications?.length ?? 0) > 0 && (
              <div>
                <p className="font-semibold text-blue-950">Certifications</p>
                <p className="mt-1 text-slate-700">{viewedUser.certifications?.join(', ')}</p>
              </div>
            )}
            {(viewedUser.methodologies?.length ?? 0) > 0 && (
              <div>
                <p className="font-semibold text-blue-950">Methodologies</p>
                <p className="mt-1 text-slate-700">{viewedUser.methodologies?.join(', ')}</p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export function AdminSystemHealthPage() {
  const [health, setHealth] = useState<HealthCheckResult | null>(null);
  const [sysHealth, setSysHealth] = useState<SystemHealthPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch('/api/health').then((r) => r.json()).catch(() => null),
      callEdgeFunction<SystemHealthPayload>('admin-api', {
        method: 'POST',
        body: { action: 'get_system_health' },
      }),
    ])
      .then(([apiHealth, edgeRes]) => {
        setHealth(apiHealth as HealthCheckResult | null);
        if (!edgeRes.error && edgeRes.data) {
          setSysHealth(edgeRes.data);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const dbMb = Number(sysHealth?.database?.database_mb ?? 0);
  const freeLimitMb = Number(sysHealth?.database?.free_limit_mb ?? 500);
  const dbPct = Math.min(100, Math.round((dbMb / freeLimitMb) * 100));

  const checks = [
    { name: 'VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY', present: isSupabaseClientConfigured() },
    { name: 'Server Supabase Admin Connection', present: Boolean(health?.supabaseConfigured) },
    { name: 'ENCRYPTION_KEY (Server Node)', present: Boolean(health?.encryptionKeyConfigured) },
    ...(sysHealth?.envPresence ?? []).map((e) => ({ name: `Edge Secret: ${e.name}`, present: e.present })),
  ];

  return (
    <div className="space-y-6">
      <PageMeta title="System Health — Admin" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <p className="text-xs font-medium text-blue-200">Runtime Diagnostics</p>
        <h1 className="mt-1 text-xl font-bold text-white">System Health & Capacity</h1>
        <p className="mt-1 text-xs text-blue-100">
          Database capacity, cron run telemetry, storage footprint, and secret presence checks (values are never exposed).
        </p>
      </div>

      {loading ? (
        <div className="h-40 animate-pulse rounded-lg border border-blue-200 bg-white" />
      ) : (
        <>
          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-lg border border-blue-200 bg-white p-6">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-bold text-blue-950">
                  <Database className="h-4 w-4 text-teal-700" /> Postgres Capacity (Supabase Free Tier)
                </h2>
                <span className="font-mono text-xs font-semibold text-blue-950 tabular-nums">
                  {dbMb.toFixed(1)} MB / {freeLimitMb} MB
                </span>
              </div>
              <div className="mt-3 h-3 overflow-hidden rounded-full bg-blue-50">
                <div
                  className={`h-full rounded-full ${dbPct > 80 ? 'bg-red-600' : 'bg-teal-600'}`}
                  style={{ width: `${Math.max(2, dbPct)}%` }}
                />
              </div>
              {sysHealth?.database && (
                <div className="mt-4 grid grid-cols-3 gap-3 text-xs">
                  <div className="rounded border border-blue-100 p-2.5">
                    <p className="text-slate-500">Active Jobs</p>
                    <p className="font-mono font-bold text-blue-950">{sysHealth.database.active_jobs}</p>
                  </div>
                  <div className="rounded border border-blue-100 p-2.5">
                    <p className="text-slate-500">Expired Jobs</p>
                    <p className="font-mono font-bold text-blue-950">{sysHealth.database.expired_jobs}</p>
                  </div>
                  <div className="rounded border border-blue-100 p-2.5">
                    <p className="text-slate-500">Total Users</p>
                    <p className="font-mono font-bold text-blue-950">{sysHealth.database.total_users}</p>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-lg border border-blue-200 bg-white p-6">
              <h2 className="text-sm font-bold text-blue-950">Storage Footprint</h2>
              <div className="mt-4 grid grid-cols-2 gap-4 text-xs">
                <div className="rounded border border-blue-100 bg-blue-50/30 p-4">
                  <p className="text-slate-500">Private CVs Bucket</p>
                  <p className="mt-1 font-mono text-lg font-bold text-blue-950">
                    {((sysHealth?.storage.cvsBytes ?? 0) / (1024 * 1024)).toFixed(2)} MB
                  </p>
                  <p className="mt-1 text-slate-600">{sysHealth?.storage.cvsCount ?? 0} stored CVs</p>
                </div>
                <div className="rounded border border-blue-100 bg-blue-50/30 p-4">
                  <p className="text-slate-500">Public Site Media</p>
                  <p className="mt-1 font-mono text-lg font-bold text-blue-950">
                    {((sysHealth?.storage.mediaBytes ?? 0) / (1024 * 1024)).toFixed(2)} MB
                  </p>
                  <p className="mt-1 text-slate-600">{sysHealth?.storage.mediaCount ?? 0} media assets</p>
                </div>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
            <div className="border-b border-blue-100 bg-blue-50/50 px-6 py-3 text-xs font-semibold text-blue-950">
              Scheduled Cron Jobs
            </div>
            <div className="divide-y divide-blue-100">
              {(sysHealth?.cronStatus ?? []).map((cron) => (
                <div key={cron.name} className="flex flex-wrap items-center justify-between gap-2 px-6 py-3.5 text-xs">
                  <div>
                    <p className="font-mono font-semibold text-blue-950">{cron.name}</p>
                    <p className="text-slate-500">{cron.detail}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-slate-500">
                      {cron.lastRunAt ? new Date(cron.lastRunAt).toLocaleString('en-GB') : 'Never run'}
                    </span>
                    <StatusBadge
                      label={cron.status}
                      tone={cron.status === 'success' || cron.status === 'parsed' ? 'success' : 'neutral'}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
            <div className="flex items-center gap-2 border-b border-blue-100 bg-blue-50/50 px-6 py-3 text-xs font-semibold text-blue-950">
              <Activity className="h-4 w-4 text-blue-900" />
              <span>Environment Checks (Presence Only)</span>
            </div>
            <div className="divide-y divide-blue-100">
              {checks.map((item) => (
                <div key={item.name} className="flex items-center justify-between px-6 py-3 text-xs">
                  <span className="font-mono text-slate-800">{item.name}</span>
                  <StatusBadge
                    label={item.present ? 'Present' : 'Missing'}
                    tone={item.present ? 'success' : 'warning'}
                  />
                </div>
              ))}
            </div>
          </div>

          {(sysHealth?.recentErrors?.length ?? 0) > 0 && (
            <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
              <div className="border-b border-blue-100 bg-blue-50/50 px-6 py-3 text-xs font-semibold text-blue-950">
                Recent Ingestion Errors
              </div>
              <div className="divide-y divide-blue-100">
                {sysHealth?.recentErrors.map((errRow) => (
                  <div key={errRow.id} className="px-6 py-3 text-xs">
                    <div className="flex items-center justify-between text-slate-500">
                      <span className="font-mono text-red-700">{errRow.level}</span>
                      <span>{new Date(errRow.created_at).toLocaleString('en-GB')}</span>
                    </div>
                    <p className="mt-1 text-slate-800">{errRow.message}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function AdminModulePlaceholder({ title, phase }: { title: string; phase: string }) {
  return (
    <div className="space-y-6">
      <PageMeta title={`${title} — Admin`} noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <p className="text-xs font-medium text-blue-200">Admin Module</p>
        <h1 className="mt-1 text-xl font-bold text-white">{title}</h1>
      </div>
      <EmptyState
        icon={ShieldCheck}
        title={`${title} module scheduled for ${phase}`}
        description="This admin workspace is wired into the role-protected admin shell and will connect to its server endpoints in that phase."
      />
    </div>
  );
}
