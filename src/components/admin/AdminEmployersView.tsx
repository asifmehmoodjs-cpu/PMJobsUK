import { useCallback, useEffect, useState } from 'react';
import { Building2, CheckCircle2, Eye, PauseCircle, Plus, Search, XCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { PageMeta } from '../PageMeta';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { EmptyState } from '../ui/EmptyState';
import { FormField } from '../ui/FormField';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { useToast } from '../ui/Toast';
import { callEdgeFunction } from '../../../lib/supabase/client';
import type { Employer } from '../../../lib/supabase/types';

interface AdminEmployerRow extends Employer {
  notes?: string;
  active_jobs_count?: number;
}

interface EmployerDetailPayload {
  employer: AdminEmployerRow;
  members: Array<{
    id: string;
    member_role: string;
    profiles?: { id: string; email: string; full_name: string } | null;
  }>;
  jobs: Array<{
    id: string;
    title: string;
    location: string;
    posting_status: string;
    is_active: boolean;
    applicant_count: number;
    views_count: number;
  }>;
  applications: Array<{
    id: string;
    status: string;
    created_at: string;
    candidates?: { full_name: string } | null;
    jobs?: { title: string } | null;
  }>;
}

export function AdminEmployersView() {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const canMutate = profile?.role === 'admin' || profile?.role === 'super_admin';

  const [employers, setEmployers] = useState<AdminEmployerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  // Detail modal
  const [detail, setDetail] = useState<EmployerDetailPayload | null>(null);
  const [quotaInput, setQuotaInput] = useState('3');
  const [talentAccess, setTalentAccess] = useState(false);
  const [notesInput, setNotesInput] = useState('');
  const [rejectModal, setRejectModal] = useState<AdminEmployerRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Create manual employer
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    companyName: '',
    website: '',
    contactName: '',
    email: '',
    phone: '',
    industry: 'Technology & SaaS',
    sizeBand: '51-250',
    location: 'London',
    password: '',
    approveImmediately: true,
    free_job_quota: '3',
  });
  const [busy, setBusy] = useState(false);

  const loadEmployers = useCallback(async () => {
    setLoading(true);
    const res = await callEdgeFunction<{ employers: AdminEmployerRow[] }>('admin-api', {
      method: 'POST',
      body: { action: 'list_employers', status: statusFilter, search },
    });
    setLoading(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setEmployers(res.data?.employers ?? []);
  }, [search, showToast, statusFilter]);

  useEffect(() => {
    loadEmployers();
  }, [loadEmployers]);

  async function openDetail(emp: AdminEmployerRow) {
    const res = await callEdgeFunction<EmployerDetailPayload>('admin-api', {
      method: 'POST',
      body: { action: 'get_employer_detail', employerId: emp.id },
    });
    if (res.error || !res.data) {
      showToast(res.error || 'Failed to load employer details.', 'error');
      return;
    }
    setDetail(res.data);
    setQuotaInput(String(res.data.employer.free_job_quota));
    setTalentAccess(Boolean(res.data.employer.talent_access));
    setNotesInput(res.data.employer.notes || '');
  }

  async function handleModerate(empId: string, decision: 'approve' | 'reject' | 'suspend' | 'reinstate', reason = '') {
    setBusy(true);
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: { action: 'moderate_employer', employerId: empId, decision, reason },
    });
    setBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(`Employer ${decision} action completed.`, 'success');
    setRejectModal(null);
    setRejectReason('');
    setDetail(null);
    await loadEmployers();
  }

  async function handleSaveSettings() {
    if (!detail) return;
    setBusy(true);
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: {
        action: 'update_employer_settings',
        employerId: detail.employer.id,
        free_job_quota: Number(quotaInput || 0),
        talent_access: talentAccess,
        notes: notesInput,
      },
    });
    setBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('Updated employer quota and notes.', 'success');
    await loadEmployers();
  }

  async function handleCreateEmployer() {
    setBusy(true);
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: {
        action: 'create_employer_manual',
        ...createForm,
        free_job_quota: Number(createForm.free_job_quota || 3),
      },
    });
    setBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(`Created employer account for ${createForm.companyName}.`, 'success');
    setCreateOpen(false);
    setCreateForm({
      companyName: '',
      website: '',
      contactName: '',
      email: '',
      phone: '',
      industry: 'Technology & SaaS',
      sizeBand: '51-250',
      location: 'London',
      password: '',
      approveImmediately: true,
      free_job_quota: '3',
    });
    await loadEmployers();
  }

  const columns: DataTableColumn<AdminEmployerRow>[] = [
    {
      key: 'name',
      header: 'Employer',
      render: (e) => (
        <div>
          <p className="font-semibold text-blue-950">{e.name}</p>
          <p className="text-slate-600">{e.contact_email} · {e.location || 'UK'}</p>
        </div>
      ),
    },
    {
      key: 'industry',
      header: 'Sector & Size',
      render: (e) => <span className="text-slate-600">{e.industry || '—'} · {e.size_band || '—'}</span>,
    },
    {
      key: 'quota',
      header: 'Quota Used',
      align: 'right',
      render: (e) => (
        <span className="font-mono text-slate-700 tabular-nums">
          {e.jobs_posted_total} / {e.free_job_quota}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (e) => (
        <StatusBadge
          label={e.status}
          tone={
            e.status === 'approved'
              ? 'success'
              : e.status === 'pending'
              ? 'warning'
              : 'danger'
          }
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (e) => (
        <div className="inline-flex items-center gap-2">
          <button
            type="button"
            onClick={() => openDetail(e)}
            className="inline-flex items-center gap-1 rounded border border-blue-200 px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-blue-50"
          >
            <Eye className="h-3.5 w-3.5" /> View
          </button>
          {canMutate && e.status === 'pending' && (
            <button
              type="button"
              onClick={() => handleModerate(e.id, 'approve')}
              className="rounded bg-teal-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Approve
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageMeta title="Employers — Admin" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-blue-200">Employer Governance</p>
            <h1 className="mt-1 text-xl font-bold text-white">Employer Accounts & Approvals</h1>
          </div>
          {canMutate && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-white px-3.5 py-2 text-xs font-semibold text-blue-950 hover:bg-blue-50"
            >
              <Plus className="h-3.5 w-3.5" /> Create Employer
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-blue-200 bg-white p-4">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search company name, email, location..."
            className="w-full rounded-md border border-blue-200 py-1.5 pr-3 pl-9 text-xs focus:border-blue-900 focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border border-blue-200 px-3 py-1.5 text-xs"
        >
          <option value="all">All statuses</option>
          <option value="pending">Pending approval</option>
          <option value="approved">Approved</option>
          <option value="suspended">Suspended</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <DataTable
          columns={columns}
          rows={employers}
          rowKey={(e) => e.id}
          loading={loading}
          emptyState={
            <EmptyState
              icon={Building2}
              title="No matching employers"
              description="Registered UK employers awaiting verification or actively hiring will appear here."
            />
          }
        />
      </div>

      {/* Employer Detail Modal */}
      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.employer.name || 'Employer Detail'}
        subtitle={`${detail?.employer.contact_email || ''} · Status: ${detail?.employer.status || ''}`}
        maxWidthClass="max-w-3xl"
      >
        {detail && (
          <div className="space-y-6 text-xs">
            <div className="grid gap-3 rounded-md border border-blue-100 bg-blue-50/40 p-4 sm:grid-cols-3">
              <div>
                <p className="text-slate-500">Website</p>
                <p className="truncate text-blue-900">{detail.employer.website || '—'}</p>
              </div>
              <div>
                <p className="text-slate-500">Phone</p>
                <p className="text-slate-900">{detail.employer.contact_phone || '—'}</p>
              </div>
              <div>
                <p className="text-slate-500">Jobs Posted</p>
                <p className="font-mono font-bold text-blue-950">
                  {detail.employer.jobs_posted_total} / {detail.employer.free_job_quota} quota
                </p>
              </div>
            </div>

            {canMutate && (
              <div className="flex flex-wrap gap-2">
                {detail.employer.status !== 'approved' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleModerate(detail.employer.id, detail.employer.status === 'suspended' ? 'reinstate' : 'approve')}
                    className="inline-flex items-center gap-1 rounded bg-teal-700 px-3 py-1.5 font-semibold text-white hover:bg-teal-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {detail.employer.status === 'suspended' ? 'Reinstate Employer' : 'Approve Employer'}
                  </button>
                )}
                {detail.employer.status === 'pending' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setRejectModal(detail.employer)}
                    className="inline-flex items-center gap-1 rounded border border-red-200 px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </button>
                )}
                {detail.employer.status === 'approved' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleModerate(detail.employer.id, 'suspend')}
                    className="inline-flex items-center gap-1 rounded border border-red-200 px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50"
                  >
                    <PauseCircle className="h-3.5 w-3.5" /> Suspend & Pause Jobs
                  </button>
                )}
              </div>
            )}

            {canMutate && (
              <div className="space-y-3 rounded-md border border-blue-200 p-4">
                <p className="font-bold text-blue-950">Quota, Talent Access & Admin Notes</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label="Free Job Quota">
                    <input type="number" min={0} value={quotaInput} onChange={(e) => setQuotaInput(e.target.value)} className="w-full rounded border border-blue-200 px-3 py-1.5" />
                  </FormField>
                  <div className="flex items-end pb-1.5">
                    <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                      <input type="checkbox" checked={talentAccess} onChange={(e) => setTalentAccess(e.target.checked)} />
                      Enable talent_access flag
                    </label>
                  </div>
                </div>
                <FormField label="Private Admin Notes">
                  <textarea rows={2} value={notesInput} onChange={(e) => setNotesInput(e.target.value)} className="w-full rounded border border-blue-200 px-3 py-1.5" />
                </FormField>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveSettings}
                  className="rounded bg-blue-900 px-3 py-1.5 font-semibold text-white hover:bg-blue-800"
                >
                  Save Employer Settings
                </button>
              </div>
            )}

            <div>
              <p className="font-bold text-blue-950">Team Members ({detail.members.length})</p>
              <div className="mt-2 divide-y divide-blue-100 rounded border border-blue-100">
                {detail.members.map((m) => (
                  <div key={m.id} className="flex items-center justify-between px-3 py-2">
                    <span>{m.profiles?.full_name || 'Member'} ({m.profiles?.email})</span>
                    <span className="font-mono text-blue-900">{m.member_role}</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <p className="font-bold text-blue-950">Employer Jobs (Read-only · {detail.jobs.length})</p>
              <div className="mt-2 divide-y divide-blue-100 rounded border border-blue-100">
                {detail.jobs.length === 0 ? (
                  <p className="px-3 py-3 text-slate-500">No jobs posted yet.</p>
                ) : (
                  detail.jobs.map((j) => (
                    <div key={j.id} className="flex items-center justify-between px-3 py-2">
                      <div>
                        <p className="font-semibold text-slate-900">{j.title}</p>
                        <p className="text-slate-500">{j.location} · {j.posting_status}</p>
                      </div>
                      <span className="font-mono text-blue-950">{j.applicant_count} applicants</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Reject Reason Modal */}
      <Modal
        open={Boolean(rejectModal)}
        onClose={() => setRejectModal(null)}
        title="Reject Employer Registration"
        subtitle={rejectModal?.name}
        footer={
          <>
            <button type="button" onClick={() => setRejectModal(null)} className="rounded border border-blue-200 px-3 py-1.5 text-xs">Cancel</button>
            <button
              type="button"
              onClick={() => rejectModal && handleModerate(rejectModal.id, 'reject', rejectReason)}
              className="rounded bg-red-600 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Confirm Rejection
            </button>
          </>
        }
      >
        <FormField label="Reason (emailed to contact)" required>
          <textarea rows={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} className="w-full rounded border border-blue-200 px-3 py-2 text-xs" />
        </FormField>
      </Modal>

      {/* Create Employer Manually */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Employer Account (Admin Override)"
        subtitle="Allows creating an employer account on any email domain with optional instant approval."
        maxWidthClass="max-w-xl"
        footer={
          <>
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded border border-blue-200 px-3 py-1.5 text-xs">Cancel</button>
            <button
              type="button"
              disabled={busy}
              onClick={handleCreateEmployer}
              className="rounded bg-blue-900 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {busy ? 'Creating...' : 'Create Employer'}
            </button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 text-xs">
          <FormField label="Company Name" required>
            <input type="text" value={createForm.companyName} onChange={(e) => setCreateForm({ ...createForm, companyName: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
          </FormField>
          <FormField label="Contact Full Name" required>
            <input type="text" value={createForm.contactName} onChange={(e) => setCreateForm({ ...createForm, contactName: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
          </FormField>
          <FormField label="Email Address" required>
            <input type="email" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
          </FormField>
          <FormField label="Initial Password (min 8 chars)" required>
            <input type="password" value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
          </FormField>
          <FormField label="Website (https://)">
            <input type="url" value={createForm.website} onChange={(e) => setCreateForm({ ...createForm, website: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
          </FormField>
          <FormField label="Location">
            <input type="text" value={createForm.location} onChange={(e) => setCreateForm({ ...createForm, location: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
          </FormField>
          <FormField label="Free Job Quota">
            <input type="number" min={0} value={createForm.free_job_quota} onChange={(e) => setCreateForm({ ...createForm, free_job_quota: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-1.5" />
          </FormField>
          <div className="flex items-end pb-1">
            <label className="inline-flex items-center gap-2 font-medium text-slate-800">
              <input type="checkbox" checked={createForm.approveImmediately} onChange={(e) => setCreateForm({ ...createForm, approveImmediately: e.target.checked })} />
              Approve immediately & notify
            </label>
          </div>
        </div>
      </Modal>
    </div>
  );
}
