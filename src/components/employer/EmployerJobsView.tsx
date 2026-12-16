import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Copy, Edit3, Lock, Pause, Play, Plus, Send, XCircle } from 'lucide-react';
import { PageMeta } from '../PageMeta';
import { FormField } from '../ui/FormField';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { EmptyState } from '../ui/EmptyState';
import { useToast } from '../ui/Toast';
import { callEdgeFunction } from '../../../lib/supabase/client';
import { PM_METHODOLOGIES, PM_SECTORS, UK_REGIONS } from '../../../lib/validation/schemas';
import type { Employer, Ir35Status, Job, JobApplyMethod, JobType, RemoteType } from '../../../lib/supabase/types';

interface WorkspacePayload {
  employer: Employer;
  jobs: Array<
    Job & {
      rejection_reason?: string;
      views_count?: number;
    }
  >;
  settings: {
    employerJobsRequireApproval: boolean;
  };
}

interface JobFormState {
  id?: string;
  title: string;
  location: string;
  region: string;
  postcode_area: string;
  remote_type: RemoteType;
  job_type: JobType;
  salary_min: string;
  salary_max: string;
  day_rate_min: string;
  day_rate_max: string;
  ir35_status: Ir35Status;
  sector: string;
  methodology_tags: string[];
  description: string;
  apply_method: JobApplyMethod;
  apply_url: string;
  application_deadline: string;
  screening_questions: string[];
}

const EMPTY_FORM: JobFormState = {
  title: '',
  location: 'London',
  region: 'London',
  postcode_area: '',
  remote_type: 'hybrid',
  job_type: 'perm',
  salary_min: '',
  salary_max: '',
  day_rate_min: '',
  day_rate_max: '',
  ir35_status: 'unknown',
  sector: 'Technology & SaaS',
  methodology_tags: [],
  description: '',
  apply_method: 'on_platform',
  apply_url: '',
  application_deadline: '',
  screening_questions: [],
};

export function EmployerJobsView() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [employer, setEmployer] = useState<Employer | null>(null);
  const [jobs, setJobs] = useState<WorkspacePayload['jobs']>([]);
  const [requireApproval, setRequireApproval] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<JobFormState>(EMPTY_FORM);
  const [newQuestion, setNewQuestion] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    const res = await callEdgeFunction<WorkspacePayload>('employer-api', {
      method: 'POST',
      body: { action: 'get_workspace' },
    });
    if (res.data) {
      setEmployer(res.data.employer);
      setJobs(res.data.jobs || []);
      setRequireApproval(res.data.settings?.employerJobsRequireApproval !== false);
    } else if (res.error) {
      showToast(res.error, 'error');
    }
    setLoading(false);
  }, [showToast]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  const quotaTotal = employer?.free_job_quota ?? 3;
  const quotaUsed = jobs.filter((j) =>
    ['pending_review', 'published', 'paused', 'closed'].includes(j.posting_status || '')
  ).length;
  const quotaRemaining = Math.max(0, quotaTotal - quotaUsed);

  function openNewJobModal() {
    setForm(EMPTY_FORM);
    setNewQuestion('');
    setModalOpen(true);
  }

  function openEditJobModal(j: WorkspacePayload['jobs'][number]) {
    const qs = Array.isArray(j.screening_questions)
      ? j.screening_questions
          .map((q) => (typeof q === 'string' ? q : q.question))
          .filter(Boolean)
          .slice(0, 3)
      : [];

    setForm({
      id: j.id,
      title: j.title,
      location: j.location,
      region: j.region,
      postcode_area: j.postcode_area || '',
      remote_type: j.remote_type,
      job_type: j.job_type,
      salary_min: j.salary_min ? String(j.salary_min) : '',
      salary_max: j.salary_max ? String(j.salary_max) : '',
      day_rate_min: j.day_rate_min ? String(j.day_rate_min) : '',
      day_rate_max: j.day_rate_max ? String(j.day_rate_max) : '',
      ir35_status: j.ir35_status || 'unknown',
      sector: j.sector || 'Technology & SaaS',
      methodology_tags: j.methodology_tags || [],
      description: j.description || '',
      apply_method: j.apply_method || 'on_platform',
      apply_url: j.apply_method === 'external_url' ? j.apply_url : '',
      application_deadline: j.application_deadline ? j.application_deadline.slice(0, 10) : '',
      screening_questions: qs,
    });
    setNewQuestion('');
    setModalOpen(true);
  }

  async function handleSaveJob(submitForReview: boolean) {
    setSaving(true);
    const parseIntOrNull = (val: string) =>
      val.trim() ? Number.parseInt(val.trim(), 10) : null;

    const res = await callEdgeFunction('employer-api', {
      method: 'POST',
      body: {
        action: 'save_job',
        job: {
          id: form.id,
          title: form.title.trim(),
          location: form.location.trim(),
          region: form.region,
          postcode_area: form.postcode_area.trim().toUpperCase(),
          remote_type: form.remote_type,
          job_type: form.job_type,
          salary_min: parseIntOrNull(form.salary_min),
          salary_max: parseIntOrNull(form.salary_max),
          day_rate_min: parseIntOrNull(form.day_rate_min),
          day_rate_max: parseIntOrNull(form.day_rate_max),
          ir35_status: form.ir35_status,
          sector: form.sector,
          methodology_tags: form.methodology_tags,
          description: form.description.trim(),
          apply_method: form.apply_method,
          apply_url: form.apply_method === 'external_url' ? form.apply_url.trim() : '',
          application_deadline: form.application_deadline
            ? new Date(`${form.application_deadline}T23:59:59Z`).toISOString()
            : null,
          screening_questions: form.screening_questions,
          submitForReview,
        },
      },
    });
    setSaving(false);

    if (res.error) {
      showToast(res.error, 'error');
      return;
    }

    showToast(
      submitForReview
        ? requireApproval
          ? 'Job submitted for admin moderation.'
          : 'Job published live.'
        : 'Job saved as draft.',
      'success'
    );
    setModalOpen(false);
    await loadWorkspace();
  }

  async function handleDuplicate(jobId: string) {
    setBusyJobId(jobId);
    const res = await callEdgeFunction('employer-api', {
      method: 'POST',
      body: { action: 'duplicate_job', jobId },
    });
    setBusyJobId(null);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('Job duplicated as draft.', 'success');
    await loadWorkspace();
  }

  async function handleStatusChange(jobId: string, statusAction: 'pause' | 'reopen' | 'close' | 'submit') {
    setBusyJobId(jobId);
    const res = await callEdgeFunction('employer-api', {
      method: 'POST',
      body: { action: 'change_job_status', jobId, statusAction },
    });
    setBusyJobId(null);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('Job status updated.', 'success');
    await loadWorkspace();
  }

  return (
    <div className="space-y-6">
      <PageMeta title="Manage Jobs — Employer Portal" noindex />

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-blue-900 px-6 py-4 text-white">
        <div>
          <h1 className="text-xl font-bold text-white">Manage UK PM Vacancies</h1>
          <p className="mt-1 text-xs text-blue-100">
            Free quota used: <span className="font-mono font-semibold">{quotaUsed} / {quotaTotal}</span> ({quotaRemaining} remaining)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled
            title="Paid plans coming soon"
            className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-blue-950/60 px-3 py-2 text-xs font-medium text-blue-200 opacity-70 cursor-not-allowed"
          >
            <Lock className="h-3.5 w-3.5" />
            Upgrade plan (coming soon)
          </button>
          <button
            type="button"
            onClick={openNewJobModal}
            className="inline-flex items-center gap-1.5 rounded-md bg-white px-3.5 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Post UK PM job
          </button>
        </div>
      </div>

      {loading ? (
        <div className="h-44 rounded-lg border border-blue-200 bg-white animate-pulse" />
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No jobs posted yet"
          description="Create your first UK Project Management vacancy as a draft or submit it for review."
          action={
            <button
              type="button"
              onClick={openNewJobModal}
              className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
            >
              Create job posting
            </button>
          }
        />
      ) : (
        <div className="divide-y divide-blue-100 rounded-lg border border-blue-200 bg-white">
          {jobs.map((job) => {
            const st = job.posting_status || 'draft';
            const tone =
              st === 'published'
                ? 'success'
                : st === 'pending_review'
                ? 'info'
                : st === 'rejected'
                ? 'danger'
                : 'neutral';

            return (
              <div key={job.id} className="p-5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {st === 'published' ? (
                        <Link
                          to={`/jobs/${job.slug}`}
                          className="text-sm font-bold text-blue-950 hover:underline"
                        >
                          {job.title}
                        </Link>
                      ) : (
                        <span className="text-sm font-bold text-blue-950">{job.title}</span>
                      )}
                      <StatusBadge label={st.replace('_', ' ')} tone={tone} />
                      <StatusBadge
                        label={job.apply_method === 'external_url' ? 'External URL' : 'Apply on PMJobsUK'}
                        tone="info"
                      />
                    </div>
                    <p className="text-xs text-slate-600">
                      {job.location} ({job.region}) · <span className="capitalize">{job.job_type}</span> ·{' '}
                      <span className="capitalize">{job.remote_type}</span> · Clicks: {job.apply_clicks}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditJobModal(job)}
                      className="inline-flex items-center gap-1 rounded-md border border-blue-200 px-2.5 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={busyJobId === job.id}
                      onClick={() => handleDuplicate(job.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-blue-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-blue-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Duplicate
                    </button>
                    {(st === 'draft' || st === 'rejected') && (
                      <button
                        type="button"
                        disabled={busyJobId === job.id}
                        onClick={() => handleStatusChange(job.id, 'submit')}
                        className="inline-flex items-center gap-1 rounded-md bg-blue-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-950"
                      >
                        <Send className="h-3.5 w-3.5" />
                        {requireApproval ? 'Submit' : 'Publish'}
                      </button>
                    )}
                    {st === 'published' && (
                      <button
                        type="button"
                        disabled={busyJobId === job.id}
                        onClick={() => handleStatusChange(job.id, 'pause')}
                        className="inline-flex items-center gap-1 rounded-md border border-amber-300 px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-50"
                      >
                        <Pause className="h-3.5 w-3.5" />
                        Pause
                      </button>
                    )}
                    {st === 'paused' && (
                      <button
                        type="button"
                        disabled={busyJobId === job.id}
                        onClick={() => handleStatusChange(job.id, 'reopen')}
                        className="inline-flex items-center gap-1 rounded-md border border-teal-300 px-2.5 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Reopen
                      </button>
                    )}
                    {(st === 'published' || st === 'paused') && (
                      <button
                        type="button"
                        disabled={busyJobId === job.id}
                        onClick={() => handleStatusChange(job.id, 'close')}
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Close
                      </button>
                    )}
                  </div>
                </div>

                {st === 'rejected' && job.rejection_reason && (
                  <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    Moderation feedback: {job.rejection_reason}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Job Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={form.id ? 'Edit UK PM Vacancy' : 'Create UK PM Vacancy'}
        subtitle={
          requireApproval
            ? 'Submitted vacancies go live after UK moderation approval.'
            : 'Submitted vacancies publish immediately.'
        }
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          <FormField label="Job title" htmlFor="emp-job-title" required>
            <input
              id="emp-job-title"
              type="text"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Senior Programme Manager — Payments Transformation"
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField label="UK City / Location" htmlFor="emp-job-loc" required>
              <input
                id="emp-job-loc"
                type="text"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
              />
            </FormField>
            <FormField label="UK Region" htmlFor="emp-job-region">
              <select
                id="emp-job-region"
                value={form.region}
                onChange={(e) => setForm({ ...form, region: e.target.value })}
                className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-900"
              >
                {UK_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Postcode area" htmlFor="emp-job-pc">
              <input
                id="emp-job-pc"
                type="text"
                value={form.postcode_area}
                onChange={(e) => setForm({ ...form, postcode_area: e.target.value.toUpperCase() })}
                placeholder="EC2N"
                className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs text-slate-900"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField label="Engagement type" htmlFor="emp-job-type">
              <select
                id="emp-job-type"
                value={form.job_type}
                onChange={(e) => setForm({ ...form, job_type: e.target.value as JobType })}
                className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="perm">Permanent</option>
                <option value="contract">Contract</option>
                <option value="fixed-term">Fixed-term</option>
                <option value="temp">Temporary</option>
              </select>
            </FormField>
            <FormField label="Remote model" htmlFor="emp-job-remote">
              <select
                id="emp-job-remote"
                value={form.remote_type}
                onChange={(e) => setForm({ ...form, remote_type: e.target.value as RemoteType })}
                className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="hybrid">Hybrid</option>
                <option value="onsite">On-site</option>
                <option value="remote">UK Remote</option>
              </select>
            </FormField>
            <FormField label="Sector" htmlFor="emp-job-sector">
              <select
                id="emp-job-sector"
                value={form.sector}
                onChange={(e) => setForm({ ...form, sector: e.target.value })}
                className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-900"
              >
                {PM_SECTORS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <FormField label="Salary min (£)" htmlFor="emp-sal-min">
              <input
                id="emp-sal-min"
                type="number"
                value={form.salary_min}
                onChange={(e) => setForm({ ...form, salary_min: e.target.value })}
                className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs"
              />
            </FormField>
            <FormField label="Salary max (£)" htmlFor="emp-sal-max">
              <input
                id="emp-sal-max"
                type="number"
                value={form.salary_max}
                onChange={(e) => setForm({ ...form, salary_max: e.target.value })}
                className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs"
              />
            </FormField>
            <FormField label="Day rate min (£)" htmlFor="emp-rate-min">
              <input
                id="emp-rate-min"
                type="number"
                value={form.day_rate_min}
                onChange={(e) => setForm({ ...form, day_rate_min: e.target.value })}
                className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs"
              />
            </FormField>
            <FormField label="Day rate max (£)" htmlFor="emp-rate-max">
              <input
                id="emp-rate-max"
                type="number"
                value={form.day_rate_max}
                onChange={(e) => setForm({ ...form, day_rate_max: e.target.value })}
                className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs"
              />
            </FormField>
            <FormField label="IR35 Status" htmlFor="emp-ir35">
              <select
                id="emp-ir35"
                value={form.ir35_status}
                onChange={(e) => setForm({ ...form, ir35_status: e.target.value as Ir35Status })}
                className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs"
              >
                <option value="unknown">Not stated</option>
                <option value="outside">Outside IR35</option>
                <option value="inside">Inside IR35</option>
                <option value="both">Either</option>
              </select>
            </FormField>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-700">Methodologies</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {PM_METHODOLOGIES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      methodology_tags: prev.methodology_tags.includes(m)
                        ? prev.methodology_tags.filter((x) => x !== m)
                        : [...prev.methodology_tags, m],
                    }))
                  }
                  className={`rounded-md border px-2 py-1 text-xs font-medium ${
                    form.methodology_tags.includes(m)
                      ? 'border-blue-900 bg-blue-900 text-white'
                      : 'border-blue-200 text-slate-700 hover:bg-blue-50'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField label="Application method" htmlFor="emp-apply-method">
              <select
                id="emp-apply-method"
                value={form.apply_method}
                onChange={(e) => setForm({ ...form, apply_method: e.target.value as JobApplyMethod })}
                className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs"
              >
                <option value="on_platform">Apply on PMJobsUK (collect CVs in portal)</option>
                <option value="external_url">External ATS / Careers URL (https://)</option>
              </select>
            </FormField>
            <FormField label="Closing date (optional)" htmlFor="emp-deadline">
              <input
                id="emp-deadline"
                type="date"
                value={form.application_deadline}
                onChange={(e) => setForm({ ...form, application_deadline: e.target.value })}
                className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs"
              />
            </FormField>
          </div>

          {form.apply_method === 'external_url' && (
            <FormField label="External apply URL (https://)" htmlFor="emp-apply-url" required>
              <input
                id="emp-apply-url"
                type="url"
                value={form.apply_url}
                onChange={(e) => setForm({ ...form, apply_url: e.target.value })}
                placeholder="https://careers.yourcompany.co.uk/jobs/pm-123"
                className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs"
              />
            </FormField>
          )}

          {form.apply_method === 'on_platform' && (
            <div className="space-y-2 rounded-md border border-blue-100 bg-blue-50/40 p-3">
              <p className="text-xs font-semibold text-blue-950">
                Screening questions (optional, max 3)
              </p>
              {form.screening_questions.map((q, idx) => (
                <div key={`${q}-${idx}`} className="flex items-center justify-between gap-2 rounded bg-white px-3 py-1.5 text-xs border border-blue-200">
                  <span>{q}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        screening_questions: prev.screening_questions.filter((_, i) => i !== idx),
                      }))
                    }
                    className="text-red-700 hover:underline"
                  >
                    Remove
                  </button>
                </div>
              ))}
              {form.screening_questions.length < 3 && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newQuestion}
                    onChange={(e) => setNewQuestion(e.target.value)}
                    placeholder="e.g. Do you hold valid SC security clearance?"
                    className="flex-1 rounded-md border border-blue-200 bg-white px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newQuestion.trim()) return;
                      setForm((prev) => ({
                        ...prev,
                        screening_questions: [...prev.screening_questions, newQuestion.trim()],
                      }));
                      setNewQuestion('');
                    }}
                    className="rounded-md border border-blue-300 bg-white px-3 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-50"
                  >
                    Add
                  </button>
                </div>
              )}
            </div>
          )}

          <FormField
            label="Role specification"
            htmlFor="emp-job-desc"
            required
            hint={`${form.description.length} / 4500 characters`}
          >
            <textarea
              id="emp-job-desc"
              rows={6}
              maxLength={4500}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>

          <div className="flex flex-wrap justify-end gap-2 border-t border-blue-100 pt-4">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-md border border-blue-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-blue-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveJob(false)}
              className="rounded-md border border-blue-900 px-4 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50 disabled:opacity-50"
            >
              Save draft
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveJob(true)}
              className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
            >
              {saving ? 'Saving...' : requireApproval ? 'Submit for review' : 'Publish live'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
