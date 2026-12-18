import { useCallback, useEffect, useState } from 'react';
import { Briefcase, CheckCircle2, Download, Flag, Plus, Search, Upload, XCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { PageMeta } from '../PageMeta';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { EmptyState } from '../ui/EmptyState';
import { FormField } from '../ui/FormField';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { useToast } from '../ui/Toast';
import { escapeCsvValue, parseCsvText, triggerCsvDownload } from '../../lib/csv';
import { callEdgeFunction } from '../../../lib/supabase/client';
import type { Ir35Status, JobApplyMethod, JobPostingStatus, JobType, RemoteType } from '../../../lib/supabase/types';

interface AdminJobRow {
  id: string;
  title: string;
  slug: string;
  company: string;
  location: string;
  region: string;
  postcode_area: string | null;
  job_type: JobType;
  remote_type: RemoteType;
  salary_min: number | null;
  salary_max: number | null;
  day_rate_min: number | null;
  day_rate_max: number | null;
  ir35_status: Ir35Status | null;
  sector: string;
  methodology_tags: string[];
  description: string;
  apply_url: string;
  apply_method: JobApplyMethod;
  application_deadline: string | null;
  screening_questions: string[];
  posting_status: JobPostingStatus;
  rejection_reason: string;
  is_active: boolean;
  is_featured: boolean;
  is_manual: boolean;
  apply_clicks: number;
  views_count: number;
  posted_at: string;
  expires_at: string;
  job_sources?: { name: string } | null;
  employers?: { name: string } | null;
}

interface ReportedJobRow {
  id: string;
  job_id: string;
  reporter_user_id: string | null;
  reason: string;
  details: string;
  status: string;
  resolved_at: string | null;
  created_at: string;
  jobs?: {
    id: string;
    title: string;
    company: string;
    slug: string;
    posting_status: string;
    is_active: boolean;
  } | null;
}

const UK_REGIONS = [
  'London',
  'South East',
  'South West',
  'East of England',
  'West Midlands',
  'East Midlands',
  'North West',
  'North East',
  'Yorkshire & Humber',
  'Scotland',
  'Wales',
  'Northern Ireland',
  'UK Remote',
];

const EMPTY_JOB_FORM = {
  id: '',
  title: '',
  company: '',
  location: 'London',
  region: 'London',
  postcode_area: '',
  remote_type: 'hybrid' as RemoteType,
  job_type: 'perm' as JobType,
  salary_min: '',
  salary_max: '',
  day_rate_min: '',
  day_rate_max: '',
  ir35_status: 'unknown' as Ir35Status,
  sector: 'Technology & SaaS',
  methodology_tags: 'Agile, PRINCE2',
  description: '',
  apply_method: 'on_platform' as JobApplyMethod,
  apply_url: '',
  application_deadline: '',
  screening_q1: '',
  screening_q2: '',
  screening_q3: '',
  posting_status: 'published' as JobPostingStatus,
  is_active: true,
  is_featured: false,
  expires_days: '30',
};

export function AdminJobsView() {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const isSupportOnly = profile?.role === 'support';

  const [tab, setTab] = useState<'all' | 'moderation' | 'reported'>(isSupportOnly ? 'reported' : 'all');
  const [jobs, setJobs] = useState<AdminJobRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [sources, setSources] = useState<Array<{ id: string; name: string }>>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  // Modals
  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_JOB_FORM);
  const [savingJob, setSavingJob] = useState(false);

  const [rejectTarget, setRejectTarget] = useState<AdminJobRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Reported Jobs
  const [reports, setReports] = useState<ReportedJobRow[]>([]);
  const [resolveTarget, setResolveTarget] = useState<ReportedJobRow | null>(null);
  const [resolveNote, setResolveNote] = useState('');
  const [resolveDeactivate, setResolveDeactivate] = useState(false);

  // CSV Import
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvRows, setCsvRows] = useState<Record<string, unknown>[]>([]);
  const [csvPreview, setCsvPreview] = useState<{
    validCount: number;
    duplicateCount: number;
    invalidRows: Array<{ index: number; reason: string }>;
  } | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);

  const loadJobs = useCallback(async () => {
    if (isSupportOnly) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const effectiveStatus = tab === 'moderation' ? 'pending_review' : statusFilter;
    const res = await callEdgeFunction<{
      jobs: AdminJobRow[];
      total: number;
      sources: Array<{ id: string; name: string }>;
    }>('admin-api', {
      method: 'POST',
      body: {
        action: 'list_jobs',
        page,
        pageSize: 25,
        search,
        postingStatus: effectiveStatus,
        sourceFilter,
      },
    });
    setLoading(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setJobs(res.data?.jobs ?? []);
    setTotal(res.data?.total ?? 0);
    setSources(res.data?.sources ?? []);
    setSelectedIds([]);
  }, [isSupportOnly, page, search, showToast, sourceFilter, statusFilter, tab]);

  const loadReports = useCallback(async () => {
    setLoading(true);
    const res = await callEdgeFunction<{ reports: ReportedJobRow[] }>('admin-api', {
      method: 'POST',
      body: { action: 'list_reported_jobs', status: 'all' },
    });
    setLoading(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setReports(res.data?.reports ?? []);
  }, [showToast]);

  useEffect(() => {
    if (tab === 'reported') {
      loadReports();
    } else {
      loadJobs();
    }
  }, [loadJobs, loadReports, tab]);

  function openNewJobModal() {
    setForm(EMPTY_JOB_FORM);
    setJobModalOpen(true);
  }

  function openEditJobModal(job: AdminJobRow) {
    const qs = Array.isArray(job.screening_questions) ? job.screening_questions : [];
    setForm({
      id: job.id,
      title: job.title,
      company: job.company,
      location: job.location,
      region: job.region || 'UK Remote',
      postcode_area: job.postcode_area || '',
      remote_type: job.remote_type,
      job_type: job.job_type,
      salary_min: job.salary_min ? String(job.salary_min) : '',
      salary_max: job.salary_max ? String(job.salary_max) : '',
      day_rate_min: job.day_rate_min ? String(job.day_rate_min) : '',
      day_rate_max: job.day_rate_max ? String(job.day_rate_max) : '',
      ir35_status: job.ir35_status || 'unknown',
      sector: job.sector || 'Technology & SaaS',
      methodology_tags: (job.methodology_tags || []).join(', '),
      description: job.description,
      apply_method: job.apply_method || 'external_url',
      apply_url: job.apply_url || '',
      application_deadline: job.application_deadline ? job.application_deadline.slice(0, 10) : '',
      screening_q1: qs[0] || '',
      screening_q2: qs[1] || '',
      screening_q3: qs[2] || '',
      posting_status: job.posting_status || 'published',
      is_active: job.is_active,
      is_featured: job.is_featured,
      expires_days: '30',
    });
    setJobModalOpen(true);
  }

  async function handleSaveJob() {
    setSavingJob(true);
    const screening = [form.screening_q1, form.screening_q2, form.screening_q3]
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: {
        action: 'save_job',
        job: {
          ...(form.id ? { id: form.id } : {}),
          title: form.title,
          company: form.company,
          location: form.location,
          region: form.region,
          postcode_area: form.postcode_area,
          remote_type: form.remote_type,
          job_type: form.job_type,
          salary_min: form.salary_min ? Number(form.salary_min) : null,
          salary_max: form.salary_max ? Number(form.salary_max) : null,
          day_rate_min: form.day_rate_min ? Number(form.day_rate_min) : null,
          day_rate_max: form.day_rate_max ? Number(form.day_rate_max) : null,
          ir35_status: form.ir35_status,
          sector: form.sector,
          methodology_tags: form.methodology_tags.split(',').map((t) => t.trim()).filter(Boolean),
          description: form.description,
          apply_method: form.apply_method,
          apply_url: form.apply_url,
          application_deadline: form.application_deadline ? `${form.application_deadline}T23:59:59Z` : null,
          screening_questions: screening,
          posting_status: form.posting_status,
          is_active: form.is_active,
          is_featured: form.is_featured,
          expires_days: Number(form.expires_days || 30),
        },
      },
    });
    setSavingJob(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(form.id ? 'Job updated.' : 'Job created.', 'success');
    setJobModalOpen(false);
    await loadJobs();
  }

  async function handleBulkOp(operation: 'expire' | 'feature' | 'unfeature' | 'activate' | 'deactivate' | 'delete') {
    if (selectedIds.length === 0) return;
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: { action: 'bulk_job_action', jobIds: selectedIds, operation },
    });
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(`Applied "${operation}" to ${selectedIds.length} job(s).`, 'success');
    await loadJobs();
  }

  async function handleModerate(job: AdminJobRow, decision: 'approve' | 'reject', reason = '') {
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: { action: 'moderate_job', jobId: job.id, decision, reason },
    });
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(decision === 'approve' ? `Published "${job.title}".` : `Rejected "${job.title}".`, 'success');
    setRejectTarget(null);
    setRejectReason('');
    await loadJobs();
  }

  async function handleResolveReport(status: 'resolved' | 'dismissed') {
    if (!resolveTarget) return;
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: {
        action: 'resolve_reported_job',
        reportId: resolveTarget.id,
        status,
        resolution_note: resolveNote,
        deactivateJob: resolveDeactivate,
      },
    });
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(`Marked report ${status}.`, 'success');
    setResolveTarget(null);
    setResolveNote('');
    setResolveDeactivate(false);
    await loadReports();
  }

  function handleExportJobsCsv() {
    const header = ['Title', 'Company', 'Location', 'Region', 'Type', 'Status', 'Apply Method', 'Featured', 'Clicks', 'Posted'].join(',');
    const lines = jobs.map((j) =>
      [
        escapeCsvValue(j.title),
        escapeCsvValue(j.company),
        escapeCsvValue(j.location),
        escapeCsvValue(j.region),
        escapeCsvValue(j.job_type),
        escapeCsvValue(j.posting_status),
        escapeCsvValue(j.apply_method),
        escapeCsvValue(j.is_featured ? 'Yes' : 'No'),
        escapeCsvValue(j.apply_clicks),
        escapeCsvValue(j.posted_at),
      ].join(',')
    );
    triggerCsvDownload(`pmjobsuk-jobs-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...lines].join('\n'));
  }

  async function handleCsvFile(file: File | null) {
    if (!file) return;
    const text = await file.text();
    const { rows } = parseCsvText(text);
    const mapped = rows.map((r) => ({
      title: r.title || r.Title || '',
      company: r.company || r.Company || '',
      location: r.location || r.Location || '',
      region: r.region || r.Region || 'UK Remote',
      job_type: (r.job_type || r.Type || 'perm').toLowerCase(),
      remote_type: (r.remote_type || 'hybrid').toLowerCase(),
      salary_min: r.salary_min ? Number(r.salary_min) : null,
      salary_max: r.salary_max ? Number(r.salary_max) : null,
      day_rate_min: r.day_rate_min ? Number(r.day_rate_min) : null,
      day_rate_max: r.day_rate_max ? Number(r.day_rate_max) : null,
      sector: r.sector || 'Technology & SaaS',
      description: r.description || r.Description || '',
      apply_method: r.apply_method || (r.apply_url ? 'external_url' : 'on_platform'),
      apply_url: r.apply_url || '',
    }));
    setCsvRows(mapped);
    setCsvBusy(true);
    const res = await callEdgeFunction<{
      validCount: number;
      duplicateCount: number;
      invalidRows: Array<{ index: number; reason: string }>;
    }>('admin-api', {
      method: 'POST',
      body: { action: 'import_jobs_csv', dryRun: true, rows: mapped },
    });
    setCsvBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setCsvPreview(res.data ?? null);
  }

  async function handleCommitCsvImport() {
    setCsvBusy(true);
    const res = await callEdgeFunction<{ importedCount: number }>('admin-api', {
      method: 'POST',
      body: { action: 'import_jobs_csv', dryRun: false, rows: csvRows },
    });
    setCsvBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(`Imported ${res.data?.importedCount ?? 0} job(s).`, 'success');
    setCsvOpen(false);
    setCsvRows([]);
    setCsvPreview(null);
    await loadJobs();
  }

  const jobColumns: DataTableColumn<AdminJobRow>[] = [
    {
      key: 'select',
      header: '',
      render: (j) => (
        <input
          type="checkbox"
          aria-label={`Select ${j.title}`}
          checked={selectedIds.includes(j.id)}
          onChange={(e) =>
            setSelectedIds((prev) => (e.target.checked ? [...prev, j.id] : prev.filter((id) => id !== j.id)))
          }
        />
      ),
    },
    {
      key: 'job',
      header: 'Vacancy',
      render: (j) => (
        <div>
          <p className="font-semibold text-blue-950">
            {j.title} {j.is_featured && <span className="ml-1 text-teal-700">★ Featured</span>}
          </p>
          <p className="text-slate-600">
            {j.company} · {j.location} ({j.job_type})
          </p>
        </div>
      ),
    },
    {
      key: 'source',
      header: 'Origin',
      render: (j) => (
        <span className="text-slate-700">
          {j.employers?.name || j.job_sources?.name || (j.is_manual ? 'Admin manual' : 'Feed')}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (j) => (
        <StatusBadge
          label={j.posting_status}
          tone={
            j.posting_status === 'published' && j.is_active
              ? 'success'
              : j.posting_status === 'pending_review'
              ? 'warning'
              : j.posting_status === 'rejected'
              ? 'danger'
              : 'neutral'
          }
        />
      ),
    },
    {
      key: 'clicks',
      header: 'Clicks / Views',
      align: 'right',
      render: (j) => (
        <span className="font-mono text-slate-700 tabular-nums">
          {j.apply_clicks} / {j.views_count}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (j) => (
        <div className="inline-flex items-center gap-2">
          {j.posting_status === 'pending_review' && (
            <>
              <button
                type="button"
                onClick={() => handleModerate(j, 'approve')}
                className="inline-flex items-center gap-1 rounded bg-teal-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Approve
              </button>
              <button
                type="button"
                onClick={() => setRejectTarget(j)}
                className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                <XCircle className="h-3.5 w-3.5" /> Reject
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => openEditJobModal(j)}
            className="rounded border border-blue-200 px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-blue-50"
          >
            Edit
          </button>
        </div>
      ),
    },
  ];

  const reportColumns: DataTableColumn<ReportedJobRow>[] = [
    {
      key: 'job',
      header: 'Reported Job',
      render: (r) => (
        <div>
          <p className="font-semibold text-blue-950">{r.jobs?.title || r.job_id}</p>
          <p className="text-slate-600">{r.jobs?.company || 'Unknown'}</p>
        </div>
      ),
    },
    {
      key: 'reason',
      header: 'Reason',
      render: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.reason}</p>
          {r.details && <p className="max-w-md truncate text-slate-500">{r.details}</p>}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <StatusBadge
          label={r.status}
          tone={r.status === 'open' ? 'warning' : r.status === 'resolved' ? 'success' : 'neutral'}
        />
      ),
    },
    {
      key: 'created',
      header: 'Reported',
      render: (r) => <span className="text-slate-600">{new Date(r.created_at).toLocaleDateString('en-GB')}</span>,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) =>
        r.status === 'open' ? (
          <button
            type="button"
            onClick={() => setResolveTarget(r)}
            className="rounded bg-blue-900 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-800"
          >
            Review & Resolve
          </button>
        ) : (
          <span className="text-xs text-slate-500">
            {r.resolved_at ? new Date(r.resolved_at).toLocaleDateString('en-GB') : 'Closed'}
          </span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageMeta title="Jobs & Reports — Admin" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-blue-200">Job Inventory & Moderation</p>
            <h1 className="mt-1 text-xl font-bold text-white">UK PM Jobs & Reports</h1>
          </div>
          {!isSupportOnly && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCsvOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-blue-950 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Upload className="h-3.5 w-3.5" /> CSV Import
              </button>
              <button
                type="button"
                onClick={handleExportJobsCsv}
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-blue-950 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
              <button
                type="button"
                onClick={openNewJobModal}
                className="inline-flex items-center gap-1.5 rounded-md bg-white px-3.5 py-2 text-xs font-semibold text-blue-950 hover:bg-blue-50"
              >
                <Plus className="h-3.5 w-3.5" /> Add Job
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-blue-200 pb-2">
        {!isSupportOnly && (
          <>
            <button
              type="button"
              onClick={() => setTab('all')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                tab === 'all' ? 'bg-blue-900 text-white' : 'bg-white text-blue-900 border border-blue-200'
              }`}
            >
              All Jobs ({total})
            </button>
            <button
              type="button"
              onClick={() => setTab('moderation')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                tab === 'moderation' ? 'bg-blue-900 text-white' : 'bg-white text-blue-900 border border-blue-200'
              }`}
            >
              Moderation Queue
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setTab('reported')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
            tab === 'reported' ? 'bg-blue-900 text-white' : 'bg-white text-blue-900 border border-blue-200'
          }`}
        >
          <Flag className="h-3.5 w-3.5" /> Reported Jobs
        </button>
      </div>

      {tab !== 'reported' ? (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-blue-200 bg-white p-4">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search title, company, location..."
                className="w-full rounded-md border border-blue-200 py-1.5 pr-3 pl-9 text-xs focus:border-blue-900 focus:outline-none"
              />
            </div>
            {tab === 'all' && (
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-md border border-blue-200 px-3 py-1.5 text-xs"
              >
                <option value="all">All statuses</option>
                <option value="published">Published</option>
                <option value="pending_review">Pending review</option>
                <option value="draft">Draft</option>
                <option value="paused">Paused</option>
                <option value="closed">Closed</option>
                <option value="rejected">Rejected</option>
              </select>
            )}
            <select
              value={sourceFilter}
              onChange={(e) => {
                setSourceFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-blue-200 px-3 py-1.5 text-xs"
            >
              <option value="all">All origins</option>
              <option value="manual">Admin manual</option>
              <option value="employer">Direct employers</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  Feed: {s.name}
                </option>
              ))}
            </select>
          </div>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-blue-900 bg-blue-900 px-4 py-2.5 text-xs text-white">
              <span>{selectedIds.length} selected</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => handleBulkOp('feature')} className="rounded bg-white px-2.5 py-1 font-semibold text-blue-950">Feature</button>
                <button type="button" onClick={() => handleBulkOp('unfeature')} className="rounded bg-blue-800 px-2.5 py-1 font-semibold text-white">Unfeature</button>
                <button type="button" onClick={() => handleBulkOp('activate')} className="rounded bg-teal-600 px-2.5 py-1 font-semibold text-white">Activate</button>
                <button type="button" onClick={() => handleBulkOp('expire')} className="rounded bg-amber-600 px-2.5 py-1 font-semibold text-white">Expire</button>
                <button type="button" onClick={() => handleBulkOp('delete')} className="rounded bg-red-600 px-2.5 py-1 font-semibold text-white">Delete</button>
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
            <DataTable
              columns={jobColumns}
              rows={jobs}
              rowKey={(j) => j.id}
              loading={loading}
              emptyState={
                <EmptyState
                  icon={Briefcase}
                  title={tab === 'moderation' ? 'No jobs awaiting moderation' : 'No matching jobs'}
                  description="Adjust your filters or add a new UK Project Management role."
                />
              }
            />
          </div>

          {total > 25 && (
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {page} of {Math.ceil(total / 25)} ({total} total)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded border border-blue-200 bg-white px-3 py-1 disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page * 25 >= total}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded border border-blue-200 bg-white px-3 py-1 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
          <DataTable
            columns={reportColumns}
            rows={reports}
            rowKey={(r) => r.id}
            loading={loading}
            emptyState={
              <EmptyState
                icon={Flag}
                title="No reported jobs"
                description="Candidate reports on job listings will appear here for review."
              />
            }
          />
        </div>
      )}

      {/* Add / Edit Job Modal */}
      <Modal
        open={jobModalOpen}
        onClose={() => setJobModalOpen(false)}
        title={form.id ? 'Edit Job Listing' : 'Add Manual Job Listing'}
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <button type="button" onClick={() => setJobModalOpen(false)} className="rounded border border-blue-200 px-4 py-2 text-xs font-medium text-slate-700">
              Cancel
            </button>
            <button
              type="button"
              disabled={savingJob}
              onClick={handleSaveJob}
              className="rounded bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {savingJob ? 'Saving...' : 'Save Job'}
            </button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Job Title" required>
            <input type="text" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-2 text-xs" />
          </FormField>
          <FormField label="Company" required>
            <input type="text" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-2 text-xs" />
          </FormField>
          <FormField label="UK Location" required>
            <input type="text" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-2 text-xs" />
          </FormField>
          <FormField label="UK Region">
            <select value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-2 text-xs">
              {UK_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </FormField>
          <FormField label="Contract Type">
            <select value={form.job_type} onChange={(e) => setForm({ ...form, job_type: e.target.value as JobType })} className="w-full rounded border border-blue-200 px-3 py-2 text-xs">
              <option value="perm">Permanent</option>
              <option value="contract">Contract</option>
              <option value="fixed-term">Fixed-term</option>
              <option value="temp">Temporary</option>
            </select>
          </FormField>
          <FormField label="Work Mode">
            <select value={form.remote_type} onChange={(e) => setForm({ ...form, remote_type: e.target.value as RemoteType })} className="w-full rounded border border-blue-200 px-3 py-2 text-xs">
              <option value="hybrid">Hybrid</option>
              <option value="onsite">Onsite</option>
              <option value="remote">UK Remote</option>
            </select>
          </FormField>
          <FormField label="Salary Min (£)">
            <input type="number" value={form.salary_min} onChange={(e) => setForm({ ...form, salary_min: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-2 text-xs" />
          </FormField>
          <FormField label="Salary Max (£)">
            <input type="number" value={form.salary_max} onChange={(e) => setForm({ ...form, salary_max: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-2 text-xs" />
          </FormField>
          <FormField label="Day Rate Min (£)">
            <input type="number" value={form.day_rate_min} onChange={(e) => setForm({ ...form, day_rate_min: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-2 text-xs" />
          </FormField>
          <FormField label="Day Rate Max (£)">
            <input type="number" value={form.day_rate_max} onChange={(e) => setForm({ ...form, day_rate_max: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-2 text-xs" />
          </FormField>
          <FormField label="Apply Method">
            <select value={form.apply_method} onChange={(e) => setForm({ ...form, apply_method: e.target.value as JobApplyMethod })} className="w-full rounded border border-blue-200 px-3 py-2 text-xs">
              <option value="on_platform">Apply on PMJobsUK</option>
              <option value="external_url">External HTTPS URL</option>
            </select>
          </FormField>
          <FormField label="Posting Status">
            <select value={form.posting_status} onChange={(e) => setForm({ ...form, posting_status: e.target.value as JobPostingStatus })} className="w-full rounded border border-blue-200 px-3 py-2 text-xs">
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="pending_review">Pending review</option>
              <option value="paused">Paused</option>
              <option value="closed">Closed</option>
            </select>
          </FormField>
          {form.apply_method === 'external_url' && (
            <div className="sm:col-span-2">
              <FormField label="External Apply URL (https://)" required>
                <input type="url" value={form.apply_url} onChange={(e) => setForm({ ...form, apply_url: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-2 text-xs" />
              </FormField>
            </div>
          )}
          <FormField label="Sector">
            <input type="text" value={form.sector} onChange={(e) => setForm({ ...form, sector: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-2 text-xs" />
          </FormField>
          <FormField label="Methodologies (comma-separated)">
            <input type="text" value={form.methodology_tags} onChange={(e) => setForm({ ...form, methodology_tags: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-2 text-xs" />
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="Description (max 4,500 chars)" required>
              <textarea rows={5} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded border border-blue-200 px-3 py-2 text-xs" />
            </FormField>
          </div>
          <div className="flex items-center gap-4 sm:col-span-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
              <input type="checkbox" checked={form.is_featured} onChange={(e) => setForm({ ...form, is_featured: e.target.checked })} />
              Feature this job
            </label>
          </div>
        </div>
      </Modal>

      {/* Reject Job Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Reject Job Listing"
        subtitle={rejectTarget?.title}
        footer={
          <>
            <button type="button" onClick={() => setRejectTarget(null)} className="rounded border border-blue-200 px-3 py-1.5 text-xs">Cancel</button>
            <button
              type="button"
              onClick={() => rejectTarget && handleModerate(rejectTarget, 'reject', rejectReason)}
              className="rounded bg-red-600 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Confirm Rejection
            </button>
          </>
        }
      >
        <FormField label="Reason sent to employer" required>
          <textarea
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Explain why the listing could not be published..."
            className="w-full rounded border border-blue-200 px-3 py-2 text-xs"
          />
        </FormField>
      </Modal>

      {/* Resolve Reported Job Modal */}
      <Modal
        open={Boolean(resolveTarget)}
        onClose={() => setResolveTarget(null)}
        title="Review Reported Job"
        subtitle={resolveTarget?.jobs?.title}
        footer={
          <>
            <button type="button" onClick={() => handleResolveReport('dismissed')} className="rounded border border-blue-200 px-3 py-1.5 text-xs font-medium text-slate-700">
              Dismiss Report
            </button>
            <button type="button" onClick={() => handleResolveReport('resolved')} className="rounded bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white">
              Mark Resolved
            </button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="rounded border border-blue-100 bg-blue-50/40 p-3">
            <p className="font-semibold text-blue-950">{resolveTarget?.reason}</p>
            <p className="mt-1 text-slate-700">{resolveTarget?.details || 'No additional details.'}</p>
          </div>
          <FormField label="Resolution Note">
            <textarea rows={3} value={resolveNote} onChange={(e) => setResolveNote(e.target.value)} className="w-full rounded border border-blue-200 px-3 py-2 text-xs" />
          </FormField>
          <label className="inline-flex items-center gap-2 font-medium text-slate-800">
            <input type="checkbox" checked={resolveDeactivate} onChange={(e) => setResolveDeactivate(e.target.checked)} />
            Close and hide the reported job listing immediately
          </label>
        </div>
      </Modal>

      {/* CSV Import Modal */}
      <Modal
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        title="Import Jobs via CSV"
        footer={
          <>
            <button
              type="button"
              onClick={() =>
                triggerCsvDownload(
                  'pmjobsuk-jobs-template.csv',
                  'title,company,location,region,job_type,remote_type,salary_min,salary_max,sector,description,apply_method,apply_url\nSenior IT Project Manager,Acme UK Ltd,London,London,perm,hybrid,75000,85000,Technology & SaaS,"Lead enterprise cloud delivery across UK retail banking programmes.",on_platform,'
                )
              }
              className="rounded border border-blue-200 px-3 py-1.5 text-xs font-medium text-blue-900"
            >
              Download Template CSV
            </button>
            <button
              type="button"
              disabled={!csvPreview || csvPreview.validCount === 0 || csvBusy}
              onClick={handleCommitCsvImport}
              className="rounded bg-blue-900 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {csvBusy ? 'Working...' : `Import ${csvPreview?.validCount ?? 0} Jobs`}
            </button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <FormField label="Select CSV file">
            <input type="file" accept=".csv,text/csv" onChange={(e) => handleCsvFile(e.target.files?.[0] ?? null)} className="block w-full text-xs" />
          </FormField>
          {csvPreview && (
            <div className="space-y-2 rounded border border-blue-200 bg-blue-50/40 p-3">
              <p className="font-semibold text-blue-950">Dry-Run Validation Preview</p>
              <p className="text-teal-800">Valid new jobs: {csvPreview.validCount}</p>
              <p className="text-slate-600">Duplicates skipped: {csvPreview.duplicateCount}</p>
              <p className="text-red-700">Invalid rows: {csvPreview.invalidRows.length}</p>
              {csvPreview.invalidRows.slice(0, 5).map((inv) => (
                <p key={inv.index} className="text-red-600">Row {inv.index}: {inv.reason}</p>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
