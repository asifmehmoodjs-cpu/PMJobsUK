import { useCallback, useEffect, useState } from 'react';
import { Download, Star, UserCheck } from 'lucide-react';
import { PageMeta } from '../PageMeta';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { EmptyState } from '../ui/EmptyState';
import { useToast } from '../ui/Toast';
import { callEdgeFunction } from '../../../lib/supabase/client';
import type { Job, JobApplicationStatus, ParsedCvEmployment } from '../../../lib/supabase/types';

type PipelineStatus = Exclude<JobApplicationStatus, 'withdrawn'>;

const STAGES: Array<{ key: PipelineStatus; label: string }> = [
  { key: 'new', label: 'New' },
  { key: 'reviewed', label: 'Reviewed' },
  { key: 'shortlisted', label: 'Shortlisted' },
  { key: 'interview', label: 'Interview' },
  { key: 'offer', label: 'Offer' },
  { key: 'hired', label: 'Hired' },
  { key: 'rejected', label: 'Rejected' },
];

interface EmployerApplicantRow {
  id: string;
  job_id: string;
  cv_id: string | null;
  status: PipelineStatus;
  cover_note: string;
  screening_answers: Array<{ question: string; answer: string }>;
  employer_notes: string;
  rating: number | null;
  created_at: string;
  jobs: { id: string; title: string; slug: string };
  cvs: { id: string; original_name: string; file_name: string } | null;
  candidates: {
    id: string;
    full_name: string;
    email: string | null;
    phone: string;
    location: string;
    postcode_area: string;
    headline: string;
    current_title: string;
    years_experience: number | null;
    skills: string[];
    certifications: string[];
    methodologies: string[];
    sectors: string[];
    notice_period: string;
    right_to_work_uk: boolean | null;
    summary: string;
    parsed_profile?: {
      employment_history?: ParsedCvEmployment[];
    };
  };
}

export function EmployerApplicantsView() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedJobId, setSelectedJobId] = useState('');
  const [apps, setApps] = useState<EmployerApplicantRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkRejecting, setBulkRejecting] = useState(false);

  // Detail modal state
  const [activeApp, setActiveApp] = useState<EmployerApplicantRow | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [ratingDraft, setRatingDraft] = useState<number | null>(null);
  const [savingDetail, setSavingDetail] = useState(false);
  const [downloadingCvId, setDownloadingCvId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [wsRes, appRes] = await Promise.all([
      callEdgeFunction<{ jobs: Job[] }>('employer-api', {
        method: 'POST',
        body: { action: 'get_workspace' },
      }),
      callEdgeFunction<{ applications: EmployerApplicantRow[] }>('employer-api', {
        method: 'POST',
        body: {
          action: 'list_applicants',
          jobId: selectedJobId || undefined,
        },
      }),
    ]);

    if (wsRes.data) setJobs(wsRes.data.jobs || []);
    if (appRes.data) setApps(appRes.data.applications || []);
    else if (appRes.error) showToast(appRes.error, 'error');

    setSelectedIds(new Set());
    setLoading(false);
  }, [selectedJobId, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function moveApplicationStatus(applicationId: string, nextStatus: PipelineStatus) {
    const res = await callEdgeFunction('employer-api', {
      method: 'POST',
      body: { action: 'update_application', applicationId, status: nextStatus },
    });
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setApps((prev) => prev.map((a) => (a.id === applicationId ? { ...a, status: nextStatus } : a)));
    if (activeApp?.id === applicationId) {
      setActiveApp((prev) => (prev ? { ...prev, status: nextStatus } : null));
    }
    showToast(`Applicant moved to ${nextStatus} (candidate notified).`, 'success');
  }

  async function handleBulkReject() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBulkRejecting(true);
    const res = await callEdgeFunction<{ updated: number }>('employer-api', {
      method: 'POST',
      body: { action: 'bulk_reject_applications', applicationIds: ids },
    });
    setBulkRejecting(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(`Rejected ${res.data?.updated ?? ids.length} applicants and sent status emails.`, 'info');
    await loadData();
  }

  async function handleDownloadCv(cvId: string, applicationId: string) {
    setDownloadingCvId(cvId);
    const res = await callEdgeFunction<{ signedUrl: string; fileName: string }>('get-cv-url', {
      method: 'POST',
      body: { cvId, applicationId, reason: 'employer_applicant_review' },
    });
    setDownloadingCvId(null);
    if (res.error || !res.data?.signedUrl) {
      showToast(res.error || 'Unable to generate CV download link.', 'error');
      return;
    }
    const a = document.createElement('a');
    a.href = res.data.signedUrl;
    a.download = res.data.fileName || 'candidate-cv';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function handleSaveNotesAndRating() {
    if (!activeApp) return;
    setSavingDetail(true);
    const res = await callEdgeFunction('employer-api', {
      method: 'POST',
      body: {
        action: 'update_application',
        applicationId: activeApp.id,
        employer_notes: notesDraft,
        rating: ratingDraft,
      },
    });
    setSavingDetail(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    setApps((prev) =>
      prev.map((a) =>
        a.id === activeApp.id ? { ...a, employer_notes: notesDraft, rating: ratingDraft } : a
      )
    );
    showToast('Evaluation notes & rating saved.', 'success');
  }

  function openDetail(app: EmployerApplicantRow) {
    setActiveApp(app);
    setNotesDraft(app.employer_notes || '');
    setRatingDraft(app.rating ?? null);
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-5">
      <PageMeta title="Applicants Pipeline — Employer Portal" noindex />

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-blue-900 px-6 py-4 text-white">
        <div>
          <h1 className="text-xl font-bold text-white">Applicants Pipeline</h1>
          <p className="mt-1 text-xs text-blue-100">
            Drag cards or use the stage selector to advance candidates. Candidate contact details and CVs are scoped to your jobs only.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter applicants by job"
            value={selectedJobId}
            onChange={(e) => setSelectedJobId(e.target.value)}
            className="rounded-md border border-blue-700 bg-blue-950 px-3 py-1.5 text-xs text-white"
          >
            <option value="">All company jobs ({jobs.length})</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </select>

          {selectedIds.size > 0 && (
            <button
              type="button"
              disabled={bulkRejecting}
              onClick={handleBulkReject}
              className="rounded-md bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
            >
              {bulkRejecting ? 'Rejecting...' : `Bulk reject (${selectedIds.size})`}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="h-52 rounded-lg border border-blue-200 bg-white animate-pulse" />
      ) : apps.length === 0 ? (
        <EmptyState
          icon={UserCheck}
          title="No applicants yet"
          description="Candidates applying via 'Apply on PMJobsUK' appear here with their parsed PM profile, screening answers, and downloadable CV."
        />
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {STAGES.map((stage) => {
            const colApps = apps.filter((a) => a.status === stage.key);
            return (
              <div
                key={stage.key}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const appId = e.dataTransfer.getData('text/plain');
                  if (appId) void moveApplicationStatus(appId, stage.key);
                }}
                className="w-72 shrink-0 rounded-lg border border-blue-200 bg-blue-50/30"
              >
                <div className="flex items-center justify-between rounded-t-lg bg-blue-900 px-3.5 py-2.5 text-white">
                  <span className="text-xs font-semibold">{stage.label}</span>
                  <span className="font-mono text-xs text-blue-200">{colApps.length}</span>
                </div>

                <div className="space-y-2.5 p-2.5 min-h-40">
                  {colApps.map((app) => (
                    <div
                      key={app.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData('text/plain', app.id)}
                      className="rounded-md border border-blue-200 bg-white p-3 space-y-2 shadow-2xs cursor-grab active:cursor-grabbing"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label className="flex items-start gap-2 min-w-0 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(app.id)}
                            onChange={() => toggleSelect(app.id)}
                            className="mt-0.5 accent-blue-900"
                          />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => openDetail(app)}
                              className="text-left text-xs font-bold text-blue-950 hover:underline"
                            >
                              {app.candidates.full_name || 'Candidate'}
                            </button>
                            <p className="truncate text-xs text-slate-600">
                              {app.candidates.current_title || app.candidates.headline || 'UK PM'}
                            </p>
                          </div>
                        </label>
                        {app.rating && (
                          <span className="inline-flex items-center gap-0.5 font-mono text-xs font-semibold text-amber-700">
                            <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                            {app.rating}
                          </span>
                        )}
                      </div>

                      <p className="truncate text-xs font-medium text-blue-900">{app.jobs.title}</p>

                      {app.candidates.certifications.length > 0 && (
                        <p className="truncate text-xs text-teal-800">
                          {app.candidates.certifications.slice(0, 2).join(', ')}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-2 border-t border-blue-100 pt-2">
                        <select
                          aria-label={`Change stage for ${app.candidates.full_name}`}
                          value={app.status}
                          onChange={(e) =>
                            moveApplicationStatus(app.id, e.target.value as PipelineStatus)
                          }
                          className="rounded border border-blue-200 bg-white px-2 py-1 text-xs text-slate-700"
                        >
                          {STAGES.map((s) => (
                            <option key={s.key} value={s.key}>
                              {s.label}
                            </option>
                          ))}
                        </select>

                        {app.cv_id && (
                          <button
                            type="button"
                            disabled={downloadingCvId === app.cv_id}
                            onClick={() => handleDownloadCv(app.cv_id!, app.id)}
                            className="inline-flex items-center gap-1 rounded border border-blue-200 px-2 py-1 text-xs font-medium text-blue-900 hover:bg-blue-50"
                          >
                            <Download className="h-3 w-3" />
                            CV
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Applicant Detail Modal */}
      <Modal
        open={Boolean(activeApp)}
        onClose={() => setActiveApp(null)}
        title={activeApp?.candidates.full_name || 'Applicant Details'}
        subtitle={activeApp ? `${activeApp.jobs.title} · Applied ${new Date(activeApp.created_at).toLocaleDateString('en-GB')}` : ''}
        maxWidthClass="max-w-2xl"
      >
        {activeApp && (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-blue-100 bg-blue-50/40 p-4">
              <div className="space-y-1">
                <p className="font-semibold text-blue-950">
                  {activeApp.candidates.current_title || 'UK Project Management Professional'}
                </p>
                <p className="text-slate-600">
                  {activeApp.candidates.location} {activeApp.candidates.postcode_area} ·{' '}
                  {activeApp.candidates.email} · {activeApp.candidates.phone || 'No phone provided'}
                </p>
              </div>
              {activeApp.cv_id && (
                <button
                  type="button"
                  disabled={downloadingCvId === activeApp.cv_id}
                  onClick={() => handleDownloadCv(activeApp.cv_id!, activeApp.id)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-950"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download CV
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-blue-100 p-3">
                <p className="font-semibold text-blue-950">Skills & Methodologies</p>
                <p className="mt-1 text-slate-700">
                  {[...activeApp.candidates.methodologies, ...activeApp.candidates.skills].join(', ') ||
                    'Not specified'}
                </p>
              </div>
              <div className="rounded-md border border-blue-100 p-3">
                <p className="font-semibold text-blue-950">Certifications & Availability</p>
                <p className="mt-1 text-slate-700">
                  {activeApp.candidates.certifications.join(', ') || 'None listed'}
                  {activeApp.candidates.notice_period && ` · Notice: ${activeApp.candidates.notice_period}`}
                </p>
              </div>
            </div>

            {activeApp.candidates.summary && (
              <div>
                <p className="font-semibold text-blue-950">Parsed Summary</p>
                <p className="mt-1 leading-relaxed text-slate-700">{activeApp.candidates.summary}</p>
              </div>
            )}

            {activeApp.cover_note && (
              <div>
                <p className="font-semibold text-blue-950">Cover Note</p>
                <p className="mt-1 whitespace-pre-line rounded-md border border-blue-100 bg-blue-50/20 p-3 leading-relaxed text-slate-700">
                  {activeApp.cover_note}
                </p>
              </div>
            )}

            {activeApp.screening_answers?.length > 0 && (
              <div className="space-y-2">
                <p className="font-semibold text-blue-950">Screening Responses</p>
                {activeApp.screening_answers.map((qa) => (
                  <div key={qa.question} className="rounded-md border border-blue-100 p-3">
                    <p className="font-medium text-slate-900">{qa.question}</p>
                    <p className="mt-1 text-slate-600">{qa.answer || 'No answer provided'}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Star Rating & Private Notes */}
            <div className="space-y-3 border-t border-blue-100 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-blue-950">Rating:</span>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRatingDraft(ratingDraft === star ? null : star)}
                      className="p-0.5"
                      aria-label={`Rate ${star} stars`}
                    >
                      <Star
                        className={`h-4 w-4 ${
                          (ratingDraft ?? 0) >= star
                            ? 'fill-amber-500 text-amber-500'
                            : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <StatusBadge label={`Stage: ${activeApp.status}`} tone="info" />
              </div>

              <div>
                <label className="block font-semibold text-blue-950">Private employer notes</label>
                <textarea
                  rows={3}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Internal interview feedback or next steps (never shown to candidate)..."
                  className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={savingDetail}
                  onClick={handleSaveNotesAndRating}
                  className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
                >
                  {savingDetail ? 'Saving...' : 'Save notes & rating'}
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
