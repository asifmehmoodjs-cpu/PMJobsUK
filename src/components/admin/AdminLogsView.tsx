import { useCallback, useEffect, useState } from 'react';
import { ScrollText, Search } from 'lucide-react';
import { PageMeta } from '../PageMeta';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { EmptyState } from '../ui/EmptyState';
import { StatusBadge } from '../ui/StatusBadge';
import { useToast } from '../ui/Toast';
import { callEdgeFunction } from '../../../lib/supabase/client';

interface AdminLogRow {
  id: string;
  actor_email: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  created_at: string;
}

export function AdminLogsView() {
  const { showToast } = useToast();
  const [logs, setLogs] = useState<AdminLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    const res = await callEdgeFunction<{ logs: AdminLogRow[]; total: number }>('admin-api', {
      method: 'POST',
      body: { action: 'list_admin_logs', page, pageSize: 40, search, actorRole: roleFilter },
    });
    setLoading(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setLogs(res.data?.logs ?? []);
    setTotal(res.data?.total ?? 0);
  }, [page, roleFilter, search, showToast]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const columns: DataTableColumn<AdminLogRow>[] = [
    {
      key: 'actor',
      header: 'Actor',
      render: (l) => (
        <div>
          <p className="font-mono text-slate-900">{l.actor_email || 'system'}</p>
          <p className="font-mono text-blue-900">{l.actor_role}</p>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (l) => <StatusBadge label={l.action} tone="info" />,
    },
    {
      key: 'summary',
      header: 'Summary',
      render: (l) => (
        <div>
          <p className="text-slate-900">{l.summary}</p>
          <p className="font-mono text-slate-400">
            {l.entity_type} {l.entity_id ? `· ${l.entity_id.slice(0, 12)}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'time',
      header: 'Timestamp',
      align: 'right',
      render: (l) => <span className="text-slate-600">{new Date(l.created_at).toLocaleString('en-GB')}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageMeta title="Audit Log — Admin" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <p className="text-xs font-medium text-blue-200">Immutable Governance Trail</p>
        <h1 className="mt-1 text-xl font-bold text-white">Admin & Security Audit Log ({total})</h1>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-blue-200 bg-white p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by action, actor email, or summary..."
            className="w-full rounded border border-blue-200 py-1.5 pr-3 pl-9 text-xs"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          className="rounded border border-blue-200 px-3 py-1.5 text-xs"
        >
          <option value="all">All actor roles</option>
          <option value="super_admin">super_admin</option>
          <option value="admin">admin</option>
          <option value="editor">editor</option>
          <option value="support">support</option>
          <option value="employer">employer</option>
          <option value="system">system</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <DataTable
          columns={columns}
          rows={logs}
          rowKey={(l) => l.id}
          loading={loading}
          emptyState={
            <EmptyState
              icon={ScrollText}
              title="No audit events match this filter"
              description="Privileged mutations across users, employers, jobs, candidates, and settings appear here."
            />
          }
        />
      </div>

      {total > 40 && (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>Page {page} of {Math.ceil(total / 40)}</span>
          <div className="flex gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded border border-blue-200 bg-white px-3 py-1 disabled:opacity-50">Previous</button>
            <button type="button" disabled={page * 40 >= total} onClick={() => setPage((p) => p + 1)} className="rounded border border-blue-200 bg-white px-3 py-1 disabled:opacity-50">Next</button>
          </div>
        </div>
      )}
    </div>
  );
}
