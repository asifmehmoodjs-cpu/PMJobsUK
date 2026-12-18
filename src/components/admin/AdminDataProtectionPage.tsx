import { useCallback, useEffect, useState } from 'react';
import { Mail, ShieldAlert, Trash2 } from 'lucide-react';
import { PageMeta } from '../PageMeta';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { EmptyState } from '../ui/EmptyState';
import { StatusBadge } from '../ui/StatusBadge';
import { useToast } from '../ui/Toast';
import { callEdgeFunction } from '../../../lib/supabase/client';

interface DataProtectionRow {
  id: string;
  full_name: string;
  email: string | null;
  source: string;
  lawful_basis: string;
  privacy_notice_sent_at: string | null;
  retention_until: string | null;
  last_activity_at: string;
  opted_out: boolean;
  status: string;
  created_at: string;
}

export function AdminDataProtectionPage() {
  const { showToast } = useToast();
  const [records, setRecords] = useState<DataProtectionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    const res = await callEdgeFunction<{ records: DataProtectionRow[] }>('admin-api', {
      method: 'POST',
      body: { action: 'list_data_protection' },
    });
    setLoading(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setRecords(res.data?.records ?? []);
  }, [showToast]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  async function sendNotice(row: DataProtectionRow) {
    setBusyId(row.id);
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: { action: 'send_candidate_email', candidateId: row.id, kind: 'privacy_notice' },
    });
    setBusyId(null);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(`Sent UK GDPR privacy notice to ${row.full_name || row.email}.`, 'success');
    await loadRecords();
  }

  async function eraseCandidate(row: DataProtectionRow) {
    setBusyId(row.id);
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: { action: 'erase_candidate', candidateId: row.id },
    });
    setBusyId(null);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('Candidate record, CVs, and applications erased.', 'success');
    await loadRecords();
  }

  const nowMs = Date.now();
  const columns: DataTableColumn<DataProtectionRow>[] = [
    {
      key: 'candidate',
      header: 'Candidate',
      render: (r) => (
        <div>
          <p className="font-semibold text-blue-950">{r.full_name || 'Unnamed candidate'}</p>
          <p className="text-slate-600">{r.email || 'No email'} · {r.source}</p>
        </div>
      ),
    },
    {
      key: 'basis',
      header: 'Lawful Basis',
      render: (r) => <span className="font-mono text-slate-700">{r.lawful_basis}</span>,
    },
    {
      key: 'trigger',
      header: 'Compliance Flag',
      render: (r) => {
        const pastRetention = r.retention_until && new Date(r.retention_until).getTime() < nowMs;
        return (
          <div className="flex flex-wrap gap-1.5">
            {pastRetention && <StatusBadge label="Past retention_until" tone="danger" />}
            {!r.privacy_notice_sent_at && <StatusBadge label="No privacy notice" tone="warning" />}
            {(r.opted_out || r.status === 'do_not_contact') && <StatusBadge label="Opted out" tone="neutral" />}
          </div>
        );
      },
    },
    {
      key: 'retention',
      header: 'Retention Date',
      render: (r) => (
        <span className="text-slate-600">
          {r.retention_until ? new Date(r.retention_until).toLocaleDateString('en-GB') : '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-2">
          {!r.privacy_notice_sent_at && r.email && !r.opted_out && r.status !== 'do_not_contact' && (
            <button
              type="button"
              disabled={busyId === r.id}
              onClick={() => sendNotice(r)}
              className="inline-flex items-center gap-1 rounded border border-blue-200 px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-blue-50"
            >
              <Mail className="h-3.5 w-3.5" /> Send Privacy Notice
            </button>
          )}
          <button
            type="button"
            disabled={busyId === r.id}
            onClick={() => eraseCandidate(r)}
            className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" /> Erase
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageMeta title="Data Protection — Admin" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <p className="text-xs font-medium text-blue-200">UK GDPR Compliance Queue</p>
        <h1 className="mt-1 text-xl font-bold text-white">Data Protection & Retention Review</h1>
        <p className="mt-1 text-xs text-blue-100">
          Candidate records past their retention window or awaiting an initial UK GDPR privacy notice.
        </p>
      </div>

      <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <DataTable
          columns={columns}
          rows={records}
          rowKey={(r) => r.id}
          loading={loading}
          emptyState={
            <EmptyState
              icon={ShieldAlert}
              title="All candidate records are compliant"
              description="No records are past their retention date or missing a sent privacy notice."
            />
          }
        />
      </div>
    </div>
  );
}
