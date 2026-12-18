import { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, Search } from 'lucide-react';
import { PageMeta } from '../PageMeta';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { EmptyState } from '../ui/EmptyState';
import { StatusBadge } from '../ui/StatusBadge';
import { useToast } from '../ui/Toast';
import { callEdgeFunction } from '../../../lib/supabase/client';

interface AdminApplicationRow {
  id: string;
  job_id: string;
  candidate_id: string;
  status: string;
  source: string;
  rating: number | null;
  created_at: string;
  status_changed_at: string;
  jobs?: { id: string; title: string; company: string; employers?: { name: string } | null } | null;
  candidates?: { id: string; full_name: string; email: string | null; location: string } | null;
  cvs?: { id: string; original_name: string } | null;
}

export function AdminApplicationsView() {
  const { showToast } = useToast();
  const [applications, setApplications] = useState<AdminApplicationRow[]>([]);
  const [jobs, setJobs] = useState<Array<{ id: string; title: string; company: string }>>([]);
  const [employers, setEmployers] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [jobId, setJobId] = useState('');
  const [employerId, setEmployerId] = useState('');

  const loadApplications = useCallback(async () => {
    setLoading(true);
    const res = await callEdgeFunction<{
      applications: AdminApplicationRow[];
      jobs: Array<{ id: string; title: string; company: string }>;
      employers: Array<{ id: string; name: string }>;
    }>('admin-api', {
      method: 'POST',
      body: {
        action: 'list_applications',
        status: statusFilter,
        jobId,
        employerId,
        search,
      },
    });
    setLoading(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setApplications(res.data?.applications ?? []);
    setJobs(res.data?.jobs ?? []);
    setEmployers(res.data?.employers ?? []);
  }, [employerId, jobId, search, showToast, statusFilter]);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  const columns: DataTableColumn<AdminApplicationRow>[] = [
    {
      key: 'candidate',
      header: 'Candidate',
      render: (a) => (
        <div>
          <p className="font-semibold text-blue-950">{a.candidates?.full_name || 'Candidate'}</p>
          <p className="text-slate-600">{a.candidates?.email || 'No email'} · {a.candidates?.location || 'UK'}</p>
        </div>
      ),
    },
    {
      key: 'job',
      header: 'Job & Employer',
      render: (a) => (
        <div>
          <p className="font-semibold text-slate-900">{a.jobs?.title || 'Job'}</p>
          <p className="text-slate-600">{a.jobs?.employers?.name || a.jobs?.company || '—'}</p>
        </div>
      ),
    },
    {
      key: 'source',
      header: 'Source & CV',
      render: (a) => (
        <div>
          <p className="font-mono text-slate-700">{a.source}</p>
          <p className="text-slate-500">{a.cvs?.original_name || 'No CV attached'}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Stage',
      render: (a) => (
        <StatusBadge
          label={a.status}
          tone={
            a.status === 'hired' || a.status === 'offer'
              ? 'success'
              : a.status === 'rejected' || a.status === 'withdrawn'
              ? 'danger'
              : 'info'
          }
        />
      ),
    },
    {
      key: 'submitted',
      header: 'Submitted',
      align: 'right',
      render: (a) => <span className="text-slate-600">{new Date(a.created_at).toLocaleDateString('en-GB')}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageMeta title="Applications — Admin" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <p className="text-xs font-medium text-blue-200">On-Platform Recruitment Pipeline</p>
        <h1 className="mt-1 text-xl font-bold text-white">All Applications ({applications.length})</h1>
      </div>

      <div className="grid gap-3 rounded-lg border border-blue-200 bg-white p-4 sm:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search candidate or job..."
            className="w-full rounded border border-blue-200 py-1.5 pr-3 pl-9 text-xs"
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded border border-blue-200 px-2.5 py-1.5 text-xs">
          <option value="all">All stages</option>
          <option value="new">New</option>
          <option value="reviewed">Reviewed</option>
          <option value="shortlisted">Shortlisted</option>
          <option value="interview">Interview</option>
          <option value="offer">Offer</option>
          <option value="hired">Hired</option>
          <option value="rejected">Rejected</option>
          <option value="withdrawn">Withdrawn</option>
        </select>
        <select value={employerId} onChange={(e) => setEmployerId(e.target.value)} className="rounded border border-blue-200 px-2.5 py-1.5 text-xs">
          <option value="">All employers</option>
          {employers.map((e) => (
            <option key={e.id} value={e.id}>{e.name}</option>
          ))}
        </select>
        <select value={jobId} onChange={(e) => setJobId(e.target.value)} className="rounded border border-blue-200 px-2.5 py-1.5 text-xs">
          <option value="">All jobs</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>{j.title} ({j.company})</option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <DataTable
          columns={columns}
          rows={applications}
          rowKey={(a) => a.id}
          loading={loading}
          emptyState={
            <EmptyState
              icon={ClipboardCheck}
              title="No matching applications"
              description="On-platform candidate applications and admin submissions will appear here."
            />
          }
        />
      </div>
    </div>
  );
}
