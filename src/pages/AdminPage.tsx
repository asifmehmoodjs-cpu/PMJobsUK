import { useCallback, useEffect, useState } from 'react';
import { Search, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { callEdgeFunction } from '../../lib/supabase/client';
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

const ALL_ROLES: UserRole[] = ['user', 'support', 'editor', 'admin', 'super_admin'];

export function AdminPage() {
  const { profile } = useAuth();
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const loadUsers = useCallback(async (q = '') => {
    setLoading(true);
    setError(null);
    const res = await callEdgeFunction<{ users: AdminUserRow[]; actorRole: UserRole }>('admin-users', {
      method: 'GET',
      query: q ? { q } : undefined,
    });
    setLoading(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setUsers(res.data?.users || []);
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  async function handleToggleSuspend(target: AdminUserRow) {
    setActionMsg(null);
    const res = await callEdgeFunction<{ user: AdminUserRow }>('admin-users', {
      method: 'PATCH',
      body: { userId: target.id, is_suspended: !target.is_suspended },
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
      method: 'PATCH',
      body: { userId: target.id, role: nextRole },
    });
    if (res.error) {
      setActionMsg(res.error);
      return;
    }
    setActionMsg(`Changed ${target.email} role to ${nextRole} (logged to admin_logs).`);
    await loadUsers(search);
  }

  const canSuspend = profile?.role === 'admin' || profile?.role === 'super_admin';
  const canChangeRole = profile?.role === 'super_admin';

  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-6 py-10 space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-teal-700">Server-Side Role Protected</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">PMJobsUK Admin Console</h1>
          <p className="mt-1 text-sm text-slate-600">
            Signed in as <span className="font-mono text-slate-900">{profile?.email}</span> · Role:{' '}
            <span className="font-mono font-semibold text-slate-900">{profile?.role}</span>
          </p>
        </div>
        <div className="inline-flex items-center gap-2 text-xs text-slate-600">
          <ShieldCheck className="h-4 w-4 text-teal-700" />
          <span>Verified via <span className="font-mono">admin-users</span> Edge Function</span>
        </div>
      </div>

      {/* Search Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadUsers(search);
        }}
        className="flex gap-2"
      >
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search users by email, name, or PM title..."
            className="w-full rounded-md border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
        >
          Search
        </button>
      </form>

      {actionMsg && (
        <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-800">
          {actionMsg}
        </div>
      )}

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Users Table */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-teal-700" />
            <h2 className="text-sm font-semibold text-slate-900">Registered Accounts</h2>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">{users.length} users</span>
        </div>

        {loading ? (
          <div className="p-6">
            <div className="h-32 rounded bg-slate-100 animate-pulse" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-5 py-3">User</th>
                  <th className="px-5 py-3">PM Profile</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">CV Runs</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <p className="text-xs font-semibold text-slate-900">{u.full_name || '—'}</p>
                      <p className="font-mono text-xs text-slate-600">{u.email}</p>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      {u.current_title || 'Onboarding pending'} · {u.location || 'UK'}
                    </td>
                    <td className="px-5 py-3">
                      {canChangeRole && u.id !== profile?.id ? (
                        <select
                          aria-label={`Role for ${u.email}`}
                          value={u.role}
                          onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                          className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-800"
                        >
                          {ALL_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="font-mono text-xs text-slate-800">{u.role}</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-xs">
                      <span className={u.is_suspended ? 'font-medium text-red-700' : 'font-medium text-emerald-700'}>
                        {u.is_suspended ? 'Suspended' : 'Active'}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {u.cv_analyses_this_month}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {canSuspend && u.id !== profile?.id ? (
                        <button
                          type="button"
                          onClick={() => handleToggleSuspend(u)}
                          className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {u.is_suspended ? 'Unsuspend' : 'Suspend'}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Read-only</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
