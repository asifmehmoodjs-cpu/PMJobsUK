import { useState } from 'react';
import { Download, Mail, Send, ShieldOff, Trash2 } from 'lucide-react';
import { FormField } from '../ui/FormField';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { useToast } from '../ui/Toast';
import { callEdgeFunction } from '../../../lib/supabase/client';

export interface CandidateDetailData {
  candidate: {
    id: string;
    user_id: string | null;
    full_name: string;
    email: string | null;
    phone: string;
    location: string;
    postcode_area: string;
    current_title: string;
    headline: string;
    years_experience: number | null;
    skills: string[];
    certifications: string[];
    methodologies: string[];
    sectors: string[];
    work_preference: string;
    summary: string;
    source: string;
    lawful_basis: string;
    privacy_notice_sent_at: string | null;
    retention_until: string | null;
    opted_out: boolean;
    status: string;
    tags: string[];
    admin_notes: string;
  };
  cvs: Array<{
    id: string;
    original_name: string;
    parse_status: string;
    parse_method: string | null;
    parse_confidence: number | null;
    parsed_text: string;
    is_default: boolean;
    created_at: string;
  }>;
  applications: Array<{
    id: string;
    status: string;
    source: string;
    created_at: string;
    jobs?: { title: string; company: string } | null;
  }>;
  events: Array<{
    id: string;
    event_type: string;
    to_status: string | null;
    note: string;
    created_at: string;
  }>;
  availableJobs: Array<{
    id: string;
    title: string;
    company: string;
    location: string;
  }>;
}

export function AdminCandidateDetailModal({
  detail,
  canMutate,
  onClose,
  onUpdated,
}: {
  detail: CandidateDetailData | null;
  canMutate: boolean;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const { showToast } = useToast();
  const [previewCvId, setPreviewCvId] = useState<string | null>(null);
  const [submitJobId, setSubmitJobId] = useState('');
  const [submitNote, setSubmitNote] = useState('');
  const [confirmErase, setConfirmErase] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!detail) return null;
  const c = detail.candidate;
  const blockedByGdpr = c.opted_out || c.status === 'do_not_contact';

  async function downloadCv(cvId: string, name: string) {
    const res = await callEdgeFunction<{ url: string }>('get-cv-url', {
      method: 'POST',
      body: { cvId, reason: 'Admin candidate detail view' },
    });
    if (res.error || !res.data?.url) {
      showToast(res.error || 'Failed to get signed download link.', 'error');
      return;
    }
    const a = document.createElement('a');
    a.href = res.data.url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  async function submitToJob() {
    if (!submitJobId) {
      showToast('Select a published job first.', 'error');
      return;
    }
    setBusy(true);
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: { action: 'admin_submit_to_job', candidateId: c.id, jobId: submitJobId, note: submitNote },
    });
    setBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('Candidate submitted to job.', 'success');
    setSubmitNote('');
    onUpdated();
  }

  async function sendEmail(kind: 'privacy_notice' | 'candidate_invite') {
    setBusy(true);
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: { action: 'send_candidate_email', candidateId: c.id, kind },
    });
    setBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(kind === 'privacy_notice' ? 'Privacy notice emailed.' : 'Profile claim invite emailed.', 'success');
    onUpdated();
  }

  async function markOptOut() {
    setBusy(true);
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: {
        action: 'bulk_candidate_action',
        candidateIds: [c.id],
        operation: 'mark_do_not_contact',
      },
    });
    setBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('Candidate marked opted out / do-not-contact.', 'success');
    onUpdated();
  }

  async function exportJson() {
    const res = await callEdgeFunction<{ export: unknown }>('admin-api', {
      method: 'POST',
      body: { action: 'export_candidate_json', candidateId: c.id },
    });
    if (res.error || !res.data?.export) {
      showToast(res.error || 'Failed to export JSON.', 'error');
      return;
    }
    const blob = new Blob([JSON.stringify(res.data.export, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `candidate-${c.id}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function eraseRecord() {
    setBusy(true);
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: { action: 'erase_candidate', candidateId: c.id },
    });
    setBusy(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('Candidate, CVs, and applications erased under UK GDPR.', 'success');
    setConfirmErase(false);
    onClose();
    onUpdated();
  }

  return (
    <Modal
      open={Boolean(detail)}
      onClose={onClose}
      title={c.full_name || 'Unnamed Candidate'}
      subtitle={`${c.email || 'No email'} · ${c.current_title || 'Project Manager'} · ${c.location || 'UK'}`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-6 text-xs">
        <div className="grid gap-3 rounded-md border border-blue-100 bg-blue-50/40 p-4 sm:grid-cols-4">
          <div>
            <p className="text-slate-500">Source</p>
            <p className="font-mono font-semibold text-blue-950">{c.source}</p>
          </div>
          <div>
            <p className="text-slate-500">Lawful Basis</p>
            <p className="font-mono text-slate-900">{c.lawful_basis}</p>
          </div>
          <div>
            <p className="text-slate-500">Privacy Notice Sent</p>
            <p className="text-slate-900">
              {c.privacy_notice_sent_at ? new Date(c.privacy_notice_sent_at).toLocaleDateString('en-GB') : 'Not sent'}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Retention Until</p>
            <p className="text-slate-900">
              {c.retention_until ? new Date(c.retention_until).toLocaleDateString('en-GB') : 'Unset'}
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="font-bold text-blue-950">Skills & Certifications</p>
            <p className="mt-1 text-slate-700">
              <strong>Certifications:</strong> {c.certifications?.join(', ') || 'None'}
            </p>
            <p className="mt-1 text-slate-700">
              <strong>Skills:</strong> {c.skills?.join(', ') || 'None'}
            </p>
            <p className="mt-1 text-slate-700">
              <strong>Tags:</strong> {c.tags?.join(', ') || 'None'}
            </p>
          </div>
          <div>
            <p className="font-bold text-blue-950">Summary & Notes</p>
            <p className="mt-1 text-slate-700">{c.summary || 'No summary extracted yet.'}</p>
            {c.admin_notes && (
              <p className="mt-2 rounded bg-blue-50 p-2 text-blue-950">Note: {c.admin_notes}</p>
            )}
          </div>
        </div>

        <div>
          <p className="font-bold text-blue-950">CV Documents ({detail.cvs.length})</p>
          <div className="mt-2 divide-y divide-blue-100 rounded border border-blue-200">
            {detail.cvs.length === 0 ? (
              <p className="px-3 py-3 text-slate-500">No CVs stored for this candidate.</p>
            ) : (
              detail.cvs.map((cv) => (
                <div key={cv.id} className="p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-slate-900">{cv.original_name || 'CV'}</span>
                      <span className="ml-2 text-slate-500">
                        ({cv.parse_status} {cv.parse_confidence ? `· ${Math.round(cv.parse_confidence * 100)}%` : ''})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {cv.parsed_text && (
                        <button
                          type="button"
                          onClick={() => setPreviewCvId(previewCvId === cv.id ? null : cv.id)}
                          className="rounded border border-blue-200 px-2 py-1 text-blue-900 hover:bg-blue-50"
                        >
                          {previewCvId === cv.id ? 'Hide Text' : 'Preview Text'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => downloadCv(cv.id, cv.original_name || 'cv.pdf')}
                        className="inline-flex items-center gap-1 rounded bg-blue-900 px-2.5 py-1 font-semibold text-white hover:bg-blue-800"
                      >
                        <Download className="h-3 w-3" /> Download
                      </button>
                    </div>
                  </div>
                  {previewCvId === cv.id && (
                    <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded border border-blue-100 bg-slate-50 p-3 font-sans text-[11px] text-slate-700">
                      {cv.parsed_text.slice(0, 4000)}
                    </pre>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div>
          <p className="font-bold text-blue-950">Applications & Timeline ({detail.applications.length})</p>
          <div className="mt-2 divide-y divide-blue-100 rounded border border-blue-100">
            {detail.applications.length === 0 ? (
              <p className="px-3 py-2 text-slate-500">No applications recorded.</p>
            ) : (
              detail.applications.map((a) => (
                <div key={a.id} className="flex items-center justify-between px-3 py-2">
                  <span>
                    <strong>{a.jobs?.title || 'Job'}</strong> ({a.jobs?.company || ''}) ·{' '}
                    <span className="text-slate-500">{a.source}</span>
                  </span>
                  <StatusBadge label={a.status} tone="info" />
                </div>
              ))
            )}
          </div>
        </div>

        {canMutate && (
          <div className="space-y-4 rounded-md border border-blue-200 bg-blue-50/30 p-4">
            <p className="font-bold text-blue-950">Admin Actions</p>
            {blockedByGdpr ? (
              <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-800">
                Candidate is marked opted-out / do-not-contact. Submissions, exports, and outbound emails are blocked.
              </p>
            ) : (
              <>
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <FormField label="Submit candidate to published job">
                      <select
                        value={submitJobId}
                        onChange={(e) => setSubmitJobId(e.target.value)}
                        className="w-full rounded border border-blue-200 bg-white px-2.5 py-1.5"
                      >
                        <option value="">Choose a published job...</option>
                        {detail.availableJobs.map((j) => (
                          <option key={j.id} value={j.id}>
                            {j.title} — {j.company} ({j.location})
                          </option>
                        ))}
                      </select>
                    </FormField>
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      disabled={busy || !submitJobId}
                      onClick={submitToJob}
                      className="inline-flex w-full items-center justify-center gap-1 rounded bg-blue-900 px-3 py-2 font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" /> Submit to Job
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  value={submitNote}
                  onChange={(e) => setSubmitNote(e.target.value)}
                  placeholder="Optional submission note..."
                  className="w-full rounded border border-blue-200 bg-white px-2.5 py-1.5"
                />
              </>
            )}

            <div className="flex flex-wrap gap-2 pt-2">
              {!blockedByGdpr && c.email && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => sendEmail('privacy_notice')}
                    className="inline-flex items-center gap-1 rounded border border-blue-200 bg-white px-3 py-1.5 font-medium text-blue-900 hover:bg-blue-50"
                  >
                    <Mail className="h-3.5 w-3.5" /> Send Privacy Notice
                  </button>
                  {!c.user_id && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => sendEmail('candidate_invite')}
                      className="inline-flex items-center gap-1 rounded border border-blue-200 bg-white px-3 py-1.5 font-medium text-blue-900 hover:bg-blue-50"
                    >
                      <Mail className="h-3.5 w-3.5" /> Invite to Claim Profile
                    </button>
                  )}
                </>
              )}
              {!blockedByGdpr && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={markOptOut}
                  className="inline-flex items-center gap-1 rounded border border-amber-200 bg-white px-3 py-1.5 font-medium text-amber-800 hover:bg-amber-50"
                >
                  <ShieldOff className="h-3.5 w-3.5" /> Opt-Out / DNC
                </button>
              )}
              <button
                type="button"
                onClick={exportJson}
                className="inline-flex items-center gap-1 rounded border border-blue-200 bg-white px-3 py-1.5 font-medium text-blue-900 hover:bg-blue-50"
              >
                <Download className="h-3.5 w-3.5" /> Export GDPR JSON
              </button>
              {!confirmErase ? (
                <button
                  type="button"
                  onClick={() => setConfirmErase(true)}
                  className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-3 py-1.5 font-medium text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Erase Candidate
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={eraseRecord}
                  className="inline-flex items-center gap-1 rounded bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700"
                >
                  Confirm Permanent Erasure
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
