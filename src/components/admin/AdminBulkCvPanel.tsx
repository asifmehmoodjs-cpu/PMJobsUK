import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download, FileUp, Loader2, RefreshCw } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState';
import { FormField } from '../ui/FormField';
import { StatusBadge } from '../ui/StatusBadge';
import { useToast } from '../ui/Toast';
import { callEdgeFunction, getSupabaseBrowserClient } from '../../../lib/supabase/client';

interface UploadQueueRow {
  localId: string;
  file: File;
  status: 'queued' | 'uploading' | 'parsing' | 'parsed' | 'needs_ocr' | 'failed';
  cvId?: string;
  candidateId?: string;
  confidence?: number;
  message?: string;
}

interface ReviewQueueItem {
  id: string;
  candidate_id: string;
  original_name: string;
  parse_status: string;
  parse_method: string | null;
  parse_confidence: number | null;
  parse_error: string;
  candidates?: {
    id: string;
    full_name: string;
    email: string | null;
    phone: string;
    location: string;
    current_title: string;
    years_experience: number | null;
    skills: string[];
    certifications: string[];
    summary: string;
  } | null;
}

export function AdminBulkCvPanel({
  mode,
  onCompleted,
}: {
  mode: 'upload' | 'review';
  onCompleted: () => void;
}) {
  const { showToast } = useToast();
  const [lawfulBasis, setLawfulBasis] = useState<'legitimate_interest' | 'consent' | 'contract'>(
    'legitimate_interest'
  );
  const [queue, setQueue] = useState<UploadQueueRow[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const [reviewItems, setReviewItems] = useState<ReviewQueueItem[]>([]);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [editing, setEditing] = useState<Record<string, {
    full_name: string;
    email: string;
    phone: string;
    location: string;
    current_title: string;
    years_experience: string;
    certifications: string;
    skills: string;
    summary: string;
  }>>({});

  const loadReviewQueue = useCallback(async () => {
    setReviewLoading(true);
    const res = await callEdgeFunction<{ items: ReviewQueueItem[] }>('admin-api', {
      method: 'POST',
      body: { action: 'list_cv_review_queue' },
    });
    setReviewLoading(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    const items = res.data?.items ?? [];
    setReviewItems(items);
    const init: typeof editing = {};
    for (const item of items) {
      const c = item.candidates;
      init[item.id] = {
        full_name: c?.full_name || '',
        email: c?.email || '',
        phone: c?.phone || '',
        location: c?.location || '',
        current_title: c?.current_title || '',
        years_experience: c?.years_experience !== null && c?.years_experience !== undefined ? String(c.years_experience) : '',
        certifications: (c?.certifications || []).join(', '),
        skills: (c?.skills || []).join(', '),
        summary: c?.summary || '',
      };
    }
    setEditing(init);
  }, [showToast]);

  useEffect(() => {
    if (mode === 'review') {
      loadReviewQueue();
    }
  }, [loadReviewQueue, mode]);

  function addFiles(files: FileList | null) {
    if (!files) return;
    const valid: UploadQueueRow[] = [];
    for (const file of Array.from(files)) {
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.pdf') && !lower.endsWith('.docx')) {
        showToast(`Skipped "${file.name}": only PDF and DOCX are accepted.`, 'error');
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        showToast(`Skipped "${file.name}": exceeds 5MB limit.`, 'error');
        continue;
      }
      valid.push({
        localId: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        status: 'queued',
      });
    }
    setQueue((prev) => [...prev, ...valid]);
  }

  async function startBulkUpload() {
    const queued = queue.filter((q) => q.status === 'queued');
    if (queued.length === 0) return;

    setUploading(true);
    const urlRes = await callEdgeFunction<{
      items: Array<{
        fileName: string;
        cvId: string;
        candidateId: string;
        path: string;
        token: string;
      }>;
    }>('admin-api', {
      method: 'POST',
      body: {
        action: 'bulk_cv_upload_url',
        lawful_basis: lawfulBasis,
        files: queued.map((q) => ({
          fileName: q.file.name,
          mimeType: q.file.type || 'application/octet-stream',
          fileSizeBytes: q.file.size,
        })),
      },
    });

    if (urlRes.error || !urlRes.data?.items) {
      setUploading(false);
      showToast(urlRes.error || 'Failed to allocate signed upload URLs.', 'error');
      return;
    }

    const supabase = getSupabaseBrowserClient();
    const allocated = urlRes.data.items;

    for (let i = 0; i < queued.length; i++) {
      const item = queued[i];
      const alloc = allocated[i];
      if (!alloc) continue;

      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? { ...q, status: 'uploading', cvId: alloc.cvId, candidateId: alloc.candidateId }
            : q
        )
      );

      const { error: upErr } = await supabase.storage
        .from('cvs')
        .uploadToSignedUrl(alloc.path, alloc.token, item.file);

      if (upErr) {
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? { ...q, status: 'failed', message: upErr.message }
              : q
          )
        );
        continue;
      }

      setQueue((prev) =>
        prev.map((q) => (q.localId === item.localId ? { ...q, status: 'parsing' } : q))
      );

      const parseRes = await callEdgeFunction<{
        cv?: { parse_status: string; parse_confidence?: number; candidate_id?: string };
        needs_ocr?: boolean;
        message?: string;
      }>('parse-cv', {
        method: 'POST',
        body: { cvId: alloc.cvId },
      });

      if (parseRes.error) {
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? { ...q, status: 'failed', message: parseRes.error || 'Parse failed' }
              : q
          )
        );
      } else if (parseRes.data?.needs_ocr || parseRes.data?.cv?.parse_status === 'needs_ocr') {
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? { ...q, status: 'needs_ocr', message: parseRes.data?.message || 'Scanned PDF requires text layer' }
              : q
          )
        );
      } else {
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? {
                  ...q,
                  status: 'parsed',
                  confidence: Number(parseRes.data?.cv?.parse_confidence ?? 0.8),
                  candidateId: parseRes.data?.cv?.candidate_id || alloc.candidateId,
                }
              : q
          )
        );
      }
    }

    setUploading(false);
    showToast('Bulk CV upload & parse batch finished.', 'success');
    onCompleted();
  }

  async function handleDownloadCv(cvId: string, filename: string) {
    const res = await callEdgeFunction<{ url: string }>('get-cv-url', {
      method: 'POST',
      body: { cvId, reason: 'Admin review queue verification' },
    });
    if (res.error || !res.data?.url) {
      showToast(res.error || 'Unable to generate signed CV URL.', 'error');
      return;
    }
    const a = document.createElement('a');
    a.href = res.data.url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  async function handleApproveReview(item: ReviewQueueItem) {
    const ed = editing[item.id];
    if (!ed || !ed.full_name.trim()) {
      showToast('Candidate full name is required before approving.', 'error');
      return;
    }
    const res = await callEdgeFunction('admin-api', {
      method: 'POST',
      body: {
        action: 'approve_parsed_candidate',
        cvId: item.id,
        candidateId: item.candidate_id,
        full_name: ed.full_name,
        email: ed.email.trim() || null,
        phone: ed.phone,
        location: ed.location,
        current_title: ed.current_title,
        years_experience: ed.years_experience ? Number(ed.years_experience) : null,
        certifications: ed.certifications.split(',').map((s) => s.trim()).filter(Boolean),
        skills: ed.skills.split(',').map((s) => s.trim()).filter(Boolean),
        summary: ed.summary,
      },
    });
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast(`Approved parsed profile for ${ed.full_name}.`, 'success');
    await loadReviewQueue();
    onCompleted();
  }

  if (mode === 'upload') {
    const queuedCount = queue.filter((q) => q.status === 'queued').length;
    return (
      <div className="space-y-6">
        <div className="rounded-lg border border-blue-200 bg-white p-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="UK GDPR Lawful Basis for Uploaded CVs" required>
              <select
                value={lawfulBasis}
                onChange={(e) => setLawfulBasis(e.target.value as typeof lawfulBasis)}
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
              >
                <option value="legitimate_interest">Legitimate interest</option>
                <option value="consent">Consent</option>
                <option value="contract">Contract</option>
              </select>
            </FormField>
            <div className="flex items-end justify-end gap-2">
              <button
                type="button"
                disabled={uploading || queuedCount === 0}
                onClick={startBulkUpload}
                className="inline-flex items-center gap-2 rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
                Upload & Parse {queuedCount} File(s)
              </button>
            </div>
          </div>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              addFiles(e.dataTransfer.files);
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-10 text-center transition-colors ${
              dragActive ? 'border-blue-900 bg-blue-50' : 'border-blue-200 bg-blue-50/30 hover:bg-blue-50/60'
            }`}
          >
            <FileUp className="h-8 w-8 text-blue-900" />
            <p className="mt-3 text-sm font-semibold text-blue-950">
              Drag and drop PDF or DOCX CVs here, or click to browse
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Max 5MB per file. Files are stored privately under candidates/ and automatically parsed & deduplicated.
            </p>
            <input
              type="file"
              multiple
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={(e) => addFiles(e.target.files)}
              className="hidden"
            />
          </label>
        </div>

        {queue.length > 0 && (
          <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
            <div className="flex items-center justify-between border-b border-blue-100 bg-blue-50/50 px-5 py-3 text-xs font-semibold text-blue-950">
              <span>Batch Queue ({queue.length})</span>
              {!uploading && (
                <button type="button" onClick={() => setQueue([])} className="text-blue-900 hover:underline">
                  Clear Completed
                </button>
              )}
            </div>
            <div className="divide-y divide-blue-100">
              {queue.map((q) => (
                <div key={q.localId} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">{q.file.name}</p>
                    <p className="text-slate-500">
                      {(q.file.size / 1024).toFixed(0)} KB {q.message ? `· ${q.message}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {q.confidence !== undefined && (
                      <span className="font-mono text-slate-600">
                        Conf: {Math.round(q.confidence * 100)}%
                      </span>
                    )}
                    <StatusBadge
                      label={q.status}
                      tone={
                        q.status === 'parsed'
                          ? 'success'
                          : q.status === 'needs_ocr'
                          ? 'warning'
                          : q.status === 'failed'
                          ? 'danger'
                          : 'info'
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-600">
          Review low-confidence parses (&lt; 75%), scanned PDFs requiring manual entry, or failed parses.
        </p>
        <button
          type="button"
          onClick={loadReviewQueue}
          className="inline-flex items-center gap-1.5 rounded border border-blue-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-900"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Queue
        </button>
      </div>

      {reviewLoading ? (
        <div className="h-32 animate-pulse rounded-lg border border-blue-200 bg-white" />
      ) : reviewItems.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="Review queue is empty"
          description="All uploaded CVs have been parsed with high confidence or approved."
        />
      ) : (
        <div className="space-y-4">
          {reviewItems.map((item) => {
            const ed = editing[item.id];
            if (!ed) return null;
            return (
              <div key={item.id} className="rounded-lg border border-blue-200 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 pb-3">
                  <div>
                    <p className="text-sm font-bold text-blue-950">{item.original_name || 'CV Document'}</p>
                    <p className="text-xs text-slate-500">
                      Method: {item.parse_method || 'n/a'} · Confidence:{' '}
                      {item.parse_confidence !== null ? `${Math.round(item.parse_confidence * 100)}%` : '0%'}
                      {item.parse_error ? ` · ${item.parse_error}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      label={item.parse_status}
                      tone={item.parse_status === 'parsed' ? 'warning' : 'danger'}
                    />
                    <button
                      type="button"
                      onClick={() => handleDownloadCv(item.id, item.original_name)}
                      className="inline-flex items-center gap-1 rounded border border-blue-200 px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-blue-50"
                    >
                      <Download className="h-3.5 w-3.5" /> Download CV
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3 text-xs">
                  <FormField label="Full Name" required>
                    <input
                      type="text"
                      value={ed.full_name}
                      onChange={(e) =>
                        setEditing({ ...editing, [item.id]: { ...ed, full_name: e.target.value } })
                      }
                      className="w-full rounded border border-blue-200 px-2.5 py-1.5"
                    />
                  </FormField>
                  <FormField label="Email">
                    <input
                      type="email"
                      value={ed.email}
                      onChange={(e) =>
                        setEditing({ ...editing, [item.id]: { ...ed, email: e.target.value } })
                      }
                      className="w-full rounded border border-blue-200 px-2.5 py-1.5"
                    />
                  </FormField>
                  <FormField label="Phone">
                    <input
                      type="text"
                      value={ed.phone}
                      onChange={(e) =>
                        setEditing({ ...editing, [item.id]: { ...ed, phone: e.target.value } })
                      }
                      className="w-full rounded border border-blue-200 px-2.5 py-1.5"
                    />
                  </FormField>
                  <FormField label="Location">
                    <input
                      type="text"
                      value={ed.location}
                      onChange={(e) =>
                        setEditing({ ...editing, [item.id]: { ...ed, location: e.target.value } })
                      }
                      className="w-full rounded border border-blue-200 px-2.5 py-1.5"
                    />
                  </FormField>
                  <FormField label="Current Title">
                    <input
                      type="text"
                      value={ed.current_title}
                      onChange={(e) =>
                        setEditing({ ...editing, [item.id]: { ...ed, current_title: e.target.value } })
                      }
                      className="w-full rounded border border-blue-200 px-2.5 py-1.5"
                    />
                  </FormField>
                  <FormField label="Years Experience">
                    <input
                      type="number"
                      value={ed.years_experience}
                      onChange={(e) =>
                        setEditing({ ...editing, [item.id]: { ...ed, years_experience: e.target.value } })
                      }
                      className="w-full rounded border border-blue-200 px-2.5 py-1.5"
                    />
                  </FormField>
                  <FormField label="Certifications (comma-separated)">
                    <input
                      type="text"
                      value={ed.certifications}
                      onChange={(e) =>
                        setEditing({ ...editing, [item.id]: { ...ed, certifications: e.target.value } })
                      }
                      className="w-full rounded border border-blue-200 px-2.5 py-1.5"
                    />
                  </FormField>
                  <div className="sm:col-span-2">
                    <FormField label="Skills (comma-separated)">
                      <input
                        type="text"
                        value={ed.skills}
                        onChange={(e) =>
                          setEditing({ ...editing, [item.id]: { ...ed, skills: e.target.value } })
                        }
                        className="w-full rounded border border-blue-200 px-2.5 py-1.5"
                      />
                    </FormField>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => handleApproveReview(item)}
                    className="inline-flex items-center gap-1.5 rounded bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Save & Approve Profile
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
