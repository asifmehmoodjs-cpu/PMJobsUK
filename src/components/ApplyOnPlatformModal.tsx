import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, FileText, Upload } from 'lucide-react';
import { Modal } from './ui/Modal';
import { FormField } from './ui/FormField';
import { StatusBadge } from './ui/StatusBadge';
import { useToast } from './ui/Toast';
import { uploadAndParseCandidateCv } from '../lib/cvUpload';
import { callEdgeFunction, getSupabaseBrowserClient } from '../../lib/supabase/client';
import type { CvRecord } from '../../lib/supabase/types';

interface ApplyOnPlatformModalProps {
  open: boolean;
  onClose: () => void;
  userId: string;
  job: {
    id: string;
    title: string;
    companyName: string;
    screeningQuestions?: Array<string | { question: string; required?: boolean }>;
  };
  onSubmitted?: () => void;
}

function normaliseQuestions(
  raw?: Array<string | { question: string; required?: boolean }>
): Array<{ question: string; required: boolean }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 3)
    .map((item) => {
      if (typeof item === 'string') {
        return { question: item.trim(), required: true };
      }
      return {
        question: (item?.question ?? '').trim(),
        required: item?.required !== false,
      };
    })
    .filter((q) => q.question.length > 0);
}

export function ApplyOnPlatformModal({
  open,
  onClose,
  userId,
  job,
  onSubmitted,
}: ApplyOnPlatformModalProps) {
  const { showToast } = useToast();
  const questions = normaliseQuestions(job.screeningQuestions);

  const [cvs, setCvs] = useState<CvRecord[]>([]);
  const [loadingCvs, setLoadingCvs] = useState(true);
  const [selectedCvId, setSelectedCvId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [coverNote, setCoverNote] = useState('');
  const [answers, setAnswers] = useState<string[]>([]);
  const [consentChecked, setConsentChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSubmitted(false);
    setErrorMsg(null);
    setConsentChecked(false);
    setAnswers(questions.map(() => ''));

    let cancelled = false;
    setLoadingCvs(true);
    const supabase = getSupabaseBrowserClient();

    supabase
      .from('cvs')
      .select(
        'id, file_name, original_name, mime_type, file_size_bytes, parse_status, parse_error, parse_method, parse_confidence, parsed_json, parsed_at, is_default, expires_at, created_at'
      )
      .eq('user_id', userId)
      .eq('is_deleted', false)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false })
      .then(({ data }) => {
        if (cancelled) return;
        const rows = (data as CvRecord[]) || [];
        setCvs(rows);
        const def = rows.find((c) => c.is_default) || rows[0];
        setSelectedCvId(def?.id || '');
        setLoadingCvs(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, userId]);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setUploading(true);
    const res = await uploadAndParseCandidateCv(userId, file, cvs.length === 0);
    setUploading(false);

    if (res.fatalError) {
      setErrorMsg(res.fatalError);
      return;
    }

    const supabase = getSupabaseBrowserClient();
    const { data } = await supabase
      .from('cvs')
      .select(
        'id, file_name, original_name, mime_type, file_size_bytes, parse_status, parse_error, parse_method, parse_confidence, parsed_json, parsed_at, is_default, expires_at, created_at'
      )
      .eq('user_id', userId)
      .eq('is_deleted', false)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false });

    const rows = (data as CvRecord[]) || [];
    setCvs(rows);
    if (res.cvId) {
      setSelectedCvId(res.cvId);
    }

    if (res.needsOcr) {
      showToast('CV uploaded, but it appears to be a scanned PDF. A text PDF/DOCX parses best.', 'info');
    } else if (res.parseError) {
      showToast(`CV uploaded (${res.parseError})`, 'info');
    } else {
      showToast('CV uploaded and ready for application.', 'success');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedCvId) {
      setErrorMsg('Please select an existing CV or upload a PDF/DOCX CV.');
      return;
    }

    for (let i = 0; i < questions.length; i++) {
      if (questions[i].required && !answers[i]?.trim()) {
        setErrorMsg(`Please answer screening question ${i + 1}.`);
        return;
      }
    }

    if (!consentChecked) {
      setErrorMsg('You must tick the consent box before submitting your application.');
      return;
    }

    setSubmitting(true);
    const res = await callEdgeFunction('apply-to-job', {
      method: 'POST',
      body: {
        jobId: job.id,
        cvId: selectedCvId,
        coverNote: coverNote.trim(),
        screeningAnswers: questions.map((q, idx) => ({
          question: q.question,
          answer: (answers[idx] || '').trim(),
        })),
        consentAccepted: true,
        consentVersion: 'v1',
      },
    });
    setSubmitting(false);

    if (res.error) {
      setErrorMsg(res.error);
      return;
    }

    setSubmitted(true);
    showToast('Application submitted to employer.', 'success');
    onSubmitted?.();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Apply to ${job.companyName}`}
      subtitle={job.title}
      maxWidthClass="max-w-xl"
    >
      {submitted ? (
        <div className="space-y-4 py-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-50 text-teal-700">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-blue-950">Application submitted</h3>
          <p className="text-xs leading-relaxed text-slate-600">
            Your CV and profile have been securely shared with {job.companyName}. We have also added this role to your Applications tracker.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-blue-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-blue-50"
            >
              Close
            </button>
            <Link
              to="/dashboard/applications"
              onClick={onClose}
              className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
            >
              Track application
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {errorMsg && (
            <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
              {errorMsg}
            </p>
          )}

          {/* CV Selector */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-blue-950">
                1. Choose CV (PDF or DOCX, max 5MB)
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-blue-300 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-900 hover:bg-blue-100">
                <Upload className="h-3.5 w-3.5" />
                <span>{uploading ? 'Uploading...' : 'Upload new CV'}</span>
                <input
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  disabled={uploading || submitting}
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            {loadingCvs ? (
              <div className="h-16 rounded-md border border-blue-100 bg-blue-50/40 animate-pulse" />
            ) : cvs.length === 0 ? (
              <div className="rounded-md border border-dashed border-blue-300 bg-blue-50/30 p-4 text-center text-xs text-slate-600">
                You have no stored CVs yet. Upload a PDF or DOCX above to apply.
              </div>
            ) : (
              <div className="space-y-2">
                {cvs.map((cv) => (
                  <label
                    key={cv.id}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-md border p-3 text-xs transition-colors ${
                      selectedCvId === cv.id
                        ? 'border-blue-900 bg-blue-50/60'
                        : 'border-blue-200 hover:bg-blue-50/30'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="radio"
                        name="selected_cv"
                        value={cv.id}
                        checked={selectedCvId === cv.id}
                        onChange={() => setSelectedCvId(cv.id)}
                        className="accent-blue-900"
                      />
                      <FileText className="h-4 w-4 shrink-0 text-blue-900" />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">
                          {cv.original_name || cv.file_name}
                        </p>
                        <p className="text-slate-500">
                          {(cv.file_size_bytes / 1024).toFixed(0)} KB · Uploaded{' '}
                          {new Date(cv.created_at).toLocaleDateString('en-GB')}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {cv.is_default && <StatusBadge label="Default" tone="info" />}
                      <StatusBadge
                        label={cv.parse_status}
                        tone={
                          cv.parse_status === 'parsed'
                            ? 'success'
                            : cv.parse_status === 'needs_ocr' || cv.parse_status === 'failed'
                            ? 'warning'
                            : 'neutral'
                        }
                      />
                    </div>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Cover Note */}
          <FormField
            label="2. Cover note (optional)"
            htmlFor="apply-cover-note"
            hint={`${coverNote.length} / 3000 characters`}
          >
            <textarea
              id="apply-cover-note"
              rows={4}
              maxLength={3000}
              value={coverNote}
              onChange={(e) => setCoverNote(e.target.value)}
              placeholder="Briefly highlight your relevant UK Project Management delivery experience, sector background, and availability..."
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-800 focus:outline-none"
            />
          </FormField>

          {/* Screening Questions (up to 3) */}
          {questions.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-semibold text-blue-950">3. Employer screening questions</p>
              {questions.map((q, idx) => (
                <FormField
                  key={q.question}
                  label={q.question}
                  htmlFor={`screening-q-${idx}`}
                  required={q.required}
                >
                  <textarea
                    id={`screening-q-${idx}`}
                    rows={2}
                    maxLength={1000}
                    required={q.required}
                    value={answers[idx] || ''}
                    onChange={(e) =>
                      setAnswers((prev) => {
                        const next = [...prev];
                        next[idx] = e.target.value;
                        return next;
                      })
                    }
                    className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900 focus:border-blue-800 focus:outline-none"
                  />
                </FormField>
              ))}
            </div>
          )}

          {/* Required UK GDPR Consent Checkbox */}
          <label className="flex items-start gap-2.5 rounded-md border border-blue-200 bg-blue-50/40 p-3 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-blue-900"
              required
            />
            <span className="leading-relaxed">
              I agree that PMJobsUK shares my CV and profile with{' '}
              <strong className="text-blue-950">{job.companyName}</strong> for this job.
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 border-t border-blue-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-blue-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-blue-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploading || !selectedCvId}
              className="rounded-md bg-blue-900 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
            >
              {submitting ? 'Submitting application...' : 'Submit application'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
