import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity, Search, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { PageMeta } from '../components/PageMeta';
import { DataTable, type DataTableColumn } from '../components/ui/DataTable';
import { EmptyState } from '../components/ui/EmptyState';
import { StatusBadge } from '../components/ui/StatusBadge';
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
  location: string | null;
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

const ALL_ROLES: UserRole[] = ['user', 'employer', 'support', 'editor', 'admin', 'super_admin'];

export function AdminOverviewPage() {
  const { profile } = useAuth();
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

      <EmptyState
        icon={ShieldCheck}
        title="Admin workspace shell ready"
        description="Use the grouped sidebar to manage Users and view System Health. Job Sources, Employer Approvals, Candidate Bulk CV Upload, CMS Pages, and Audit Logs activate across Phases 2–7."
      />
    </div>
  );
}

export function AdminUsersPage() {
  const { profile } = useAuth();
  const [searchParams] = useSearchParams();
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [search, setSearch] = useState(searchParams.get('q') || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadUsers = useCallback(async (q = '') => {
    setLoading(true);
    setError(null);
    const res = await callEdgeFunction<{ users: AdminUserRow[]; actorRole: UserRole }>('admin-users', {
      method: 'POST',
      body: { action: 'list', page: 1, pageSize: 50, search: q },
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

  async function handleToggleSuspend(target: AdminUserRow) {
    setActionMsg(null);
    const res = await callEdgeFunction<{ user: AdminUserRow }>('admin-users', {
      method: 'POST',
      body: {
        action: target.is_suspended ? 'unsuspend' : 'suspend',
        userId: target.id,
      },
    });
    if (res.error) {
      setActionMsg(res.error);
      return;
    }
    setActionMsg(`Updated ${target.email} (${!target.is_suspended ? 'suspended' : 'reactivated'}).`);
    await loadUsers(search);
  }

  async function handleRoleChange(target: AdminUserRow, nextRole: UserRole) {
    setActionMsg(null);
    const res = await callEdgeFunction<{ user: AdminUserRow }>('admin-users', {
      method: 'POST',
      body: { action: 'change_role', userId: target.id, role: nextRole },
    });
    if (res.error) {
      setActionMsg(res.error);
      return;
    }
    setActionMsg(`Changed ${target.email} role to ${nextRole} (logged to admin_logs).`);
    await loadUsers(search);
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
      render: (u) =>
        canSuspend && u.id !== profile?.id ? (
          <button
            type="button"
            onClick={() => handleToggleSuspend(u)}
            className="rounded border border-blue-300 px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-blue-50"
          >
            {u.is_suspended ? 'Unsuspend' : 'Suspend'}
          </button>
        ) : (
          <span className="text-slate-400">Read-only</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageMeta title="Users — Admin" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-blue-200">Identity & Access Control</p>
            <h1 className="mt-1 text-xl font-bold text-white">Registered Accounts</h1>
          </div>
          <span className="font-mono text-xs text-blue-200 tabular-nums">{users.length} users</span>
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
            placeholder="Search users by email, name, or PM title..."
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

      {actionMsg && (
        <div className="rounded-md border border-blue-200 bg-white px-4 py-3 text-xs font-medium text-blue-950">
          {actionMsg}
        </div>
      )}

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
    </div>
  );
}

export function AdminSystemHealthPage() {
  const [health, setHealth] = useState<HealthCheckResult | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/health')
      .then((res) => res.json())
      .then((data) => setHealth(data as HealthCheckResult))
      .catch(() => setHealth(null))
      .finally(() => setLoading(false));
  }, []);

  const checks = [
    { name: 'VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY', present: isSupabaseClientConfigured() },
    { name: 'Server Supabase Admin Connection', present: Boolean(health?.supabaseConfigured) },
    { name: 'ENCRYPTION_KEY (Server AES-256-GCM)', present: Boolean(health?.encryptionKeyConfigured) },
  ];

  return (
    <div className="space-y-6">
      <PageMeta title="System Health — Admin" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <p className="text-xs font-medium text-blue-200">Runtime Diagnostics</p>
        <h1 className="mt-1 text-xl font-bold text-white">System Health & Environment Readiness</h1>
        <p className="mt-1 text-xs text-blue-100">
          Reports present/missing configuration status only. Secret values are never exposed.
        </p>
      </div>

      <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <div className="border-b border-blue-100 bg-blue-50/50 px-6 py-3 flex items-center gap-2 text-xs font-semibold text-blue-950">
          <Activity className="h-4 w-4 text-blue-900" />
          <span>Environment Checks</span>
        </div>
        {loading ? (
          <div className="p-6">
            <div className="h-24 rounded bg-blue-50 animate-pulse" />
          </div>
        ) : (
          <div className="divide-y divide-blue-100">
            {checks.map((item) => (
              <div key={item.name} className="flex items-center justify-between px-6 py-4 text-xs">
                <span className="font-mono text-slate-800">{item.name}</span>
                <StatusBadge
                  label={item.present ? 'Present' : 'Missing'}
                  tone={item.present ? 'success' : 'warning'}
                />
              </div>
            ))}
          </div>
        )}
      </div>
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
