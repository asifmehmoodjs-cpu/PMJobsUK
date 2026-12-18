import { useCallback, useEffect, useState } from 'react';
import { Download, Eye, Plus, Search, Upload, UserCheck } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { PageMeta } from '../PageMeta';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { EmptyState } from '../ui/EmptyState';
import { FormField } from '../ui/FormField';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { useToast } from '../ui/Toast';
import { parseCsvText, triggerCsvDownload } from '../../lib/csv';
import { callEdgeFunction } from '../../../lib/supabase/client';
import { AdminBulkCvPanel } from './AdminBulkCvPanel';
import { AdminCandidateDetailModal, type CandidateDetailData } from './AdminCandidateDetailModal';

interface AdminCandidateRow {
  id: string;
  user_id: string | null;
  full_name: string;
  email: string | null;
  phone: string;
  location: string;
  current_title: string;
  years_experience: number | null;
  certifications: string[];
  skills: string[];
  source: string;
  lawful_basis: string;
  privacy_notice_sent_at: string | null;
  retention_until: string | null;
  opted_out: boolean;
  status: string;
  tags: string[];
  created_at: string;
}

const EMPTY_CANDIDATE_FORM = {
  full_name: '',
  email: '',
  phone: '',
  location: 'London',
  postcode_area: '',
  current_title: '',
  years_experience: '',
  certifications: '',
  skills: '',
  work_preference: 'both' as 'perm' | 'contract' | 'both',
  source: 'admin_upload' as 'admin_upload' | 'csv_import' | 'employer_added' | 'self_signup',
  lawful_basis: 'legitimate_interest' as 'legitimate_interest' | 'consent' | 'contract',
  tags: '',
  admin_notes: '',
};

const MAPPABLE_FIELDS = [
  { key: 'full_name', label: 'Full Name *' },
  { key: 'email', label: 'Email *' },
  { key: 'phone', label: 'Phone' },
  { key: 'location', label: 'Location' },
  { key: 'current_title', label: 'Current Title' },
  { key: 'years_experience', label: 'Years Experience' },
  { key: 'certifications', label: 'Certifications' },
  { key: 'skills', label: 'Skills' },
  { key: 'work_preference', label: 'Work Preference' },
  { key: 'tags', label: 'Tags' },
];

export function AdminCandidatesView() {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const canMutate = profile?.role === 'admin' || profile?.role === 'super_admin';

  const [tab, setTab] = useState<'directory' | 'bulk_cv' | 'review'>('directory');
  const [candidates, setCandidates] = useState<AdminCandidateRow[]>([]);
  const [total, setTotal] = useState(0);
  const [reviewCount, setReviewCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [certFilter, setCertFilter] = useState('');
  const [minYears, setMinYears] = useState('');
  const [optedOutFilter, setOptedOutFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'created_at' | 'full_name' | 'years_experience'>('created_at');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkTagsInput, setBulkTagsInput] = useState('');

  // Modals
  const [detail, setDetail] = useState<CandidateDetailData | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_CANDIDATE_FORM);
  const [saving, setSaving] = useState(false);

  // CSV Import
  const [csvOpen, setCsvOpen] = useState(false);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRawRows, setCsvRawRows] = useState<Record<string, string>[]>([]);
  const [colMap, setColMap] = useState<Record<string, string>>({});
  const [csvLawfulBasis, setCsvLawfulBasis] = useState<'legitimate_interest' | 'consent' | 'contract'>('legitimate_interest');
  const [csvPreview, setCsvPreview] = useState<{
    validCount: number;
    duplicateCount: number;
    invalidRows: Array<{ index: number; reason: string }>;
  } | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);

  const loadCandidates = useCallback(async () => {
    setLoading(true);
    const res = await callEdgeFunction<{
      candidates: AdminCandidateRow[];
      total: number;
      reviewQueueCount: number;
    }>('admin-api', {
      method: 'POST',
      body: {
        action: 'list_candidates',
        page,
        pageSize: 25,
        search,
        source: sourceFilter,
        status: statusFilter,
        certification: certFilter,
        minYears,
        optedOut: optedOutFilter,
        sortBy,
        sortDir: sortBy === 'full_name' ? 'asc' : 'desc',
      },
    });
    setLoading(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setCandidates(res.data?.candidates ?? []);
    setTotal(res.data?.total ?? 0);
    setReviewCount(res.data?.reviewQueueCount ?? 0);
    setSelectedIds([]);
  }, [certFilter, minYears, optedOutFilter, page, search, showToast, sortBy, sourceFilter, statusFilter]);

  useEffect(() => {
    if (tab === 'directory') loadCandidates();
  }, [loadCandidates, tab]);

  async function openDetail(id: string) {
    const res = await callEdgeFunction<CandidateDetailData>('admin-api', {
      method: 'POST',
      body: { action: 'get_candidate_detail', candidateId: id },
    });
    if (res.error || !res.data) {
      showToast(res.error || 'Failed to load candidate.', 'error');
      return;
    }
    setDetail(res.data);
  }

  async function handleCreateCandidate() {
    setSaving(true);
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: {
        action: 'save_candidate',
        candidate: {
          full_name: form.full_name,
          email: form.email.trim() || null,
          phone: form.phone,
          location: form.location,
          postcode_area: form.postcode_area,
          current_title: form.current_title,
          years_experience: form.years_experience ? Number(form.years_experience) : null,
          certifications: form.certifications.split(',').map((s) => s.trim()).filter(Boolean),
          skills: form.skills.split(',').map((s) => s.trim()).filter(Boolean),
          work_preference: form.work_preference,
          source: form.source,
          lawful_basis: form.lawful_basis,
          tags: form.tags.split(',').map((s) => s.trim()).filter(Boolean),
          admin_notes: form.admin_notes,
        },
      },
    });
    setSaving(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('Candidate record created.', 'success');
    setAddOpen(false);
    setForm(EMPTY_CANDIDATE_FORM);
    await loadCandidates();
  }

  async function handleBulkAction(operation: 'add_tags' | 'archive' | 'mark_do_not_contact' | 'delete') {
    if (selectedIds.length === 0) return;
    const tags = bulkTagsInput.split(',').map((t) => t.trim()).filter(Boolean);
    if (operation === 'add_tags' && tags.length === 0) {
      showToast('Enter at least one tag first.', 'error');
      return;
    }
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: { action: 'bulk_candidate_action', candidateIds: selectedIds, operation, tags },
    });
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(`Applied ${operation} to ${selectedIds.length} candidate(s).`, 'success');
    setBulkTagsInput('');
    await loadCandidates();
  }

  async function handleExportCsv() {
    const res = await callEdgeFunction<{ csv: string; count: number }>('admin-api', {
      method: 'POST',
      body: { action: 'export_candidates_csv', candidateIds: selectedIds },
    });
    if (res.error || !res.data?.csv) {
      showToast(res.error || 'Export failed.', 'error');
      return;
    }
    triggerCsvDownload(`pmjobsuk-candidates-${new Date().toISOString().slice(0, 10)}.csv`, res.data.csv);
    showToast(`Exported ${res.data.count} active candidates (opted-out records excluded).`, 'success');
  }

  function mapCsvRowsForApi(rows: Record<string, string>[], mapping: Record<string, string>) {
    return rows.map((r) => {
      const getVal = (field: string) => (mapping[field] ? (r[mapping[field]] ?? '').trim() : '');
      const yrsRaw = getVal('years_experience');
      const prefRaw = getVal('work_preference').toLowerCase();
      return {
        full_name: getVal('full_name'),
        email: getVal('email'),
        phone: getVal('phone'),
        location: getVal('location'),
        current_title: getVal('current_title'),
        years_experience: yrsRaw ? Number(yrsRaw) : null,
        certifications: getVal('certifications').split(/[;|,]/).map((s) => s.trim()).filter(Boolean),
        skills: getVal('skills').split(/[;|,]/).map((s) => s.trim()).filter(Boolean),
        work_preference: prefRaw === 'perm' || prefRaw === 'contract' ? prefRaw : 'both',
        lawful_basis: csvLawfulBasis,
        tags: getVal('tags').split(/[;|,]/).map((s) => s.trim()).filter(Boolean),
      };
    });
  }

  async function handleCsvFileSelected(file: File | null) {
    if (!file) return;
    const text = await file.text();
    const { headers, rows } = parseCsvText(text);
    setCsvHeaders(headers);
    setCsvRawRows(rows);
    const autoMap: Record<string, string> = {};
    for (const f of MAPPABLE_FIELDS) {
      const match = headers.find(
        (h) => h.toLowerCase().replace(/[^a-z]/g, '') === f.key.replace(/[^a-z]/g, '')
      );
      if (match) autoMap[f.key] = match;
    }
    setColMap(autoMap);
    setCsvPreview(null);
  }

  async function runCsvDryRun() {
    setCsvBusy(true);
    const mapped = mapCsvRowsForApi(csvRawRows, colMap);
    const res = await callEdgeFunction<{
      validCount: number;
      duplicateCount: number;
      invalidRows: Array<{ index: number; reason: string }>;
    }>('admin-api', {
      method: 'POST',
      body: { action: 'csv_import_candidates', dryRun: true, rows: mapped },
    });
    setCsvBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setCsvPreview(res.data ?? null);
  }

  async function commitCsvImport() {
    setCsvBusy(true);
    const mapped = mapCsvRowsForApi(csvRawRows, colMap);
    const res = await callEdgeFunction<{ importedCount: number; duplicateCount: number }>('admin-api', {
      method: 'POST',
      body: { action: 'csv_import_candidates', dryRun: false, rows: mapped },
    });
    setCsvBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(
      `Imported ${res.data?.importedCount ?? 0} candidates (${res.data?.duplicateCount ?? 0} duplicates skipped).`,
      'success'
    );
    setCsvOpen(false);
    setCsvRawRows([]);
    setCsvPreview(null);
    await loadCandidates();
  }

  const columns: DataTableColumn<AdminCandidateRow>[] = [
    ...(canMutate
      ? [
          {
            key: 'select',
            header: '',
            render: (c: AdminCandidateRow) => (
              <input
                type="checkbox"
                checked={selectedIds.includes(c.id)}
                onChange={(e) =>
                  setSelectedIds((prev) =>
                    e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id)
                  )
                }
              />
            ),
          },
        ]
      : []),
    {
      key: 'candidate',
      header: 'Candidate',
      render: (c) => (
        <div>
          <p className="font-semibold text-blue-950">{c.full_name || 'Pending parse'}</p>
          <p className="text-slate-600">{c.email || 'No email'} · {c.location || 'UK'}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Title & Exp',
      render: (c) => (
        <div>
          <p className="text-slate-900">{c.current_title || '—'}</p>
          <p className="text-slate-500">
            {c.years_experience !== null ? `${c.years_experience} yrs` : '—'} ·{' '}
            {c.certifications?.slice(0, 2).join(', ') || 'No certs'}
          </p>
        </div>
      ),
    },
    {
      key: 'gdpr',
      header: 'Source & GDPR',
      render: (c) => (
        <div>
          <p className="font-mono text-slate-700">{c.source}</p>
          <p className="text-slate-500">{c.lawful_basis}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (c) => (
        <StatusBadge
          label={c.opted_out || c.status === 'do_not_contact' ? 'Opted Out / DNC' : c.status}
          tone={c.opted_out || c.status === 'do_not_contact' ? 'danger' : c.status === 'active' ? 'success' : 'neutral'}
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (c) => (
        <button
          type="button"
          onClick={() => openDetail(c.id)}
          className="inline-flex items-center gap-1 rounded border border-blue-200 px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-blue-50"
        >
          <Eye className="h-3.5 w-3.5" /> View
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageMeta title="Candidates & Bulk CV Upload — Admin" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-blue-200">Talent Records & UK GDPR Pipeline</p>
            <h1 className="mt-1 text-xl font-bold text-white">Candidates & CV Management</h1>
          </div>
          {canMutate && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-blue-950 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
              <button
                type="button"
                onClick={() => setCsvOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-blue-950 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Upload className="h-3.5 w-3.5" /> CSV Import
              </button>
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-white px-3.5 py-2 text-xs font-semibold text-blue-950 hover:bg-blue-50"
              >
                <Plus className="h-3.5 w-3.5" /> Add Candidate
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-blue-200 pb-2">
        <button
          type="button"
          onClick={() => setTab('directory')}
          className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
            tab === 'directory' ? 'bg-blue-900 text-white' : 'border border-blue-200 bg-white text-blue-900'
          }`}
        >
          Candidates ({total})
        </button>
        {canMutate && (
          <>
            <button
              type="button"
              onClick={() => setTab('bulk_cv')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                tab === 'bulk_cv' ? 'bg-blue-900 text-white' : 'border border-blue-200 bg-white text-blue-900'
              }`}
            >
              Bulk CV Upload
            </button>
            <button
              type="button"
              onClick={() => setTab('review')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${
                tab === 'review' ? 'bg-blue-900 text-white' : 'border border-blue-200 bg-white text-blue-900'
              }`}
            >
              Review Parsed Data ({reviewCount})
            </button>
          </>
        )}
      </div>

      {tab === 'bulk_cv' && canMutate ? (
        <AdminBulkCvPanel mode="upload" onCompleted={loadCandidates} />
      ) : tab === 'review' && canMutate ? (
        <AdminBulkCvPanel mode="review" onCompleted={loadCandidates} />
      ) : (
        <>
          <div className="grid gap-3 rounded-lg border border-blue-200 bg-white p-4 sm:grid-cols-6">
            <div className="relative sm:col-span-2">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, email, skills, certs..."
                className="w-full rounded border border-blue-200 py-1.5 pr-3 pl-9 text-xs"
              />
            </div>
            <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="rounded border border-blue-200 px-2.5 py-1.5 text-xs">
              <option value="all">All sources</option>
              <option value="self_signup">Self sign-up</option>
              <option value="admin_upload">Admin upload</option>
              <option value="csv_import">CSV import</option>
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded border border-blue-200 px-2.5 py-1.5 text-xs">
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
              <option value="do_not_contact">Do not contact</option>
            </select>
            <input
              type="text"
              value={certFilter}
              onChange={(e) => setCertFilter(e.target.value)}
              placeholder="Cert (e.g. PRINCE2)"
              className="rounded border border-blue-200 px-2.5 py-1.5 text-xs"
            />
            <div className="flex gap-2">
              <input
                type="number"
                min={0}
                value={minYears}
                onChange={(e) => setMinYears(e.target.value)}
                placeholder="Min yrs"
                className="w-20 rounded border border-blue-200 px-2 py-1.5 text-xs"
              />
              <select value={optedOutFilter} onChange={(e) => setOptedOutFilter(e.target.value)} className="flex-1 rounded border border-blue-200 px-2 py-1.5 text-xs">
                <option value="all">Opt-out: All</option>
                <option value="no">Active only</option>
                <option value="yes">Opted out</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Showing {candidates.length} of {total} candidate(s)</span>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)} className="rounded border border-blue-200 bg-white px-2.5 py-1 text-xs">
              <option value="created_at">Sort: Newest</option>
              <option value="full_name">Sort: Name A–Z</option>
              <option value="years_experience">Sort: Experience</option>
            </select>
          </div>

          {canMutate && selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-blue-900 px-4 py-2.5 text-xs text-white">
              <span>{selectedIds.length} selected</span>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={bulkTagsInput}
                  onChange={(e) => setBulkTagsInput(e.target.value)}
                  placeholder="Tags (comma-separated)"
                  className="rounded border border-blue-700 bg-blue-950 px-2 py-1 text-xs text-white placeholder:text-blue-300"
                />
                <button type="button" onClick={() => handleBulkAction('add_tags')} className="rounded bg-white px-2.5 py-1 font-semibold text-blue-950">Add Tags</button>
                <button type="button" onClick={() => handleBulkAction('archive')} className="rounded bg-blue-800 px-2.5 py-1 font-semibold text-white">Archive</button>
                <button type="button" onClick={() => handleBulkAction('mark_do_not_contact')} className="rounded bg-amber-600 px-2.5 py-1 font-semibold text-white">Mark DNC</button>
                <button type="button" onClick={() => handleBulkAction('delete')} className="rounded bg-red-600 px-2.5 py-1 font-semibold text-white">Erase Selected</button>
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
            <DataTable
              columns={columns}
              rows={candidates}
              rowKey={(c) => c.id}
              loading={loading}
              emptyState={
                <EmptyState
                  icon={UserCheck}
                  title="No candidates found"
                  description="Add candidates manually, import a CSV, or bulk upload PDF/DOCX CVs."
                />
              }
            />
          </div>
        </>
      )}

      <AdminCandidateDetailModal
        detail={detail}
        canMutate={canMutate}
        onClose={() => setDetail(null)}
        onUpdated={() => {
          loadCandidates();
          if (detail) openDetail(detail.candidate.id);
        }}
      />

      {/* Single Add Candidate Modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add Candidate Record"
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <button type="button" onClick={() => setAddOpen(false)} className="rounded border border-blue-200 px-3 py-1.5 text-xs">Cancel</button>
            <button type="button" disabled={saving} onClick={handleCreateCandidate} className="rounded bg-blue-900 px-4 py-1.5 text-xs font-semibold text-white">
              {saving ? 'Saving...' : 'Create Candidate'}
            </button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2 text-xs">
          <FormField label="Full Name" required>
            <input type="text" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="w-full rounded border border-blue-200 px-2.5 py-1.5" />
          </FormField>
          <FormField label="Email">
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full rounded border border-blue-200 px-2.5 py-1.5" />
          </FormField>
          <FormField label="Phone">
            <input type="text" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full rounded border border-blue-200 px-2.5 py-1.5" />
          </FormField>
          <FormField label="UK Location">
            <input type="text" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="w-full rounded border border-blue-200 px-2.5 py-1.5" />
          </FormField>
          <FormField label="Current Title">
            <input type="text" value={form.current_title} onChange={(e) => setForm({ ...form, current_title: e.target.value })} className="w-full rounded border border-blue-200 px-2.5 py-1.5" />
          </FormField>
          <FormField label="Years Experience">
            <input type="number" value={form.years_experience} onChange={(e) => setForm({ ...form, years_experience: e.target.value })} className="w-full rounded border border-blue-200 px-2.5 py-1.5" />
          </FormField>
          <FormField label="GDPR Lawful Basis" required>
            <select value={form.lawful_basis} onChange={(e) => setForm({ ...form, lawful_basis: e.target.value as typeof form.lawful_basis })} className="w-full rounded border border-blue-200 px-2.5 py-1.5">
              <option value="legitimate_interest">Legitimate interest</option>
              <option value="consent">Consent</option>
              <option value="contract">Contract</option>
            </select>
          </FormField>
          <FormField label="Work Preference">
            <select value={form.work_preference} onChange={(e) => setForm({ ...form, work_preference: e.target.value as typeof form.work_preference })} className="w-full rounded border border-blue-200 px-2.5 py-1.5">
              <option value="both">Both Perm & Contract</option>
              <option value="perm">Permanent</option>
              <option value="contract">Contract</option>
            </select>
          </FormField>
          <FormField label="Certifications (comma-separated)">
            <input type="text" value={form.certifications} onChange={(e) => setForm({ ...form, certifications: e.target.value })} className="w-full rounded border border-blue-200 px-2.5 py-1.5" />
          </FormField>
          <FormField label="Skills (comma-separated)">
            <input type="text" value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} className="w-full rounded border border-blue-200 px-2.5 py-1.5" />
          </FormField>
        </div>
      </Modal>

      {/* CSV Import Modal with Column Mapper & Dry-Run */}
      <Modal
        open={csvOpen}
        onClose={() => setCsvOpen(false)}
        title="Import Candidates via CSV"
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <button
              type="button"
              onClick={() =>
                triggerCsvDownload(
                  'pmjobsuk-candidates-template.csv',
                  'full_name,email,phone,location,current_title,years_experience,certifications,skills,work_preference,tags\nAlex Taylor,alex.taylor@example.co.uk,07700900123,London,Senior Programme Manager,9,PRINCE2;MSP,RAID;Governance;Stakeholder Management,both,fintech'
                )
              }
              className="rounded border border-blue-200 px-3 py-1.5 text-xs font-medium text-blue-900"
            >
              Download Template
            </button>
            {csvRawRows.length > 0 && (
              <button
                type="button"
                disabled={csvBusy}
                onClick={runCsvDryRun}
                className="rounded border border-blue-900 px-3 py-1.5 text-xs font-semibold text-blue-900"
              >
                Dry-Run Preview
              </button>
            )}
            <button
              type="button"
              disabled={!csvPreview || csvPreview.validCount === 0 || csvBusy}
              onClick={commitCsvImport}
              className="rounded bg-blue-900 px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              Import {csvPreview?.validCount ?? 0} Valid Rows
            </button>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="CSV File">
              <input type="file" accept=".csv,text/csv" onChange={(e) => handleCsvFileSelected(e.target.files?.[0] ?? null)} />
            </FormField>
            <FormField label="UK GDPR Lawful Basis">
              <select value={csvLawfulBasis} onChange={(e) => setCsvLawfulBasis(e.target.value as typeof csvLawfulBasis)} className="w-full rounded border border-blue-200 px-2.5 py-1.5">
                <option value="legitimate_interest">Legitimate interest</option>
                <option value="consent">Consent</option>
                <option value="contract">Contract</option>
              </select>
            </FormField>
          </div>

          {csvHeaders.length > 0 && (
            <div className="space-y-2 rounded border border-blue-200 p-3">
              <p className="font-bold text-blue-950">Map CSV Columns ({csvRawRows.length} rows detected)</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {MAPPABLE_FIELDS.map((f) => (
                  <div key={f.key} className="flex items-center justify-between gap-2">
                    <span className="text-slate-700">{f.label}</span>
                    <select
                      value={colMap[f.key] || ''}
                      onChange={(e) => setColMap({ ...colMap, [f.key]: e.target.value })}
                      className="w-36 rounded border border-blue-200 px-2 py-1"
                    >
                      <option value="">(skip)</option>
                      {csvHeaders.map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {csvPreview && (
            <div className="space-y-1 rounded border border-blue-200 bg-blue-50/40 p-3">
              <p className="font-bold text-blue-950">Dry-Run Report</p>
              <p className="text-teal-800">Valid new candidates: {csvPreview.validCount}</p>
              <p className="text-slate-600">Duplicates (matched by email): {csvPreview.duplicateCount}</p>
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
