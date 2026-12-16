import { useCallback, useEffect, useState } from 'react';
import { Download, FileText, RefreshCw, ShieldCheck, Star, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { PageMeta } from '../PageMeta';
import { FormField } from '../ui/FormField';
import { StatusBadge } from '../ui/StatusBadge';
import { EmptyState } from '../ui/EmptyState';
import { useToast } from '../ui/Toast';
import { uploadAndParseCandidateCv } from '../../lib/cvUpload';
import { callEdgeFunction } from '../../../lib/supabase/client';
import { PM_METHODOLOGIES, PM_SECTORS } from '../../../lib/validation/schemas';
import type { CandidateRecord, CvRecord } from '../../../lib/supabase/types';

interface DashboardDataPayload {
  candidate: CandidateRecord | null;
  cvs: CvRecord[];
  privacySettings?: {
    aiCvParsingEnabled: boolean;
    cvRetentionDays: number;
  };
}

export function CvManagerView() {
  const { user, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [cvs, setCvs] = useState<CvRecord[]>([]);
  const [candidate, setCandidate] = useState<CandidateRecord | null>(null);
  const [aiEnabled, setAiEnabled] = useState(true);
  const [retentionDays, setRetentionDays] = useState(365);
  const [busyCvId, setBusyCvId] = useState<string | null>(null);

  // Editable candidate/parsed profile fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [postcodeArea, setPostcodeArea] = useState('');
  const [currentTitle, setCurrentTitle] = useState('');
  const [headline, setHeadline] = useState('');
  const [yearsExp, setYearsExp] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [certsText, setCertsText] = useState('');
  const [methodologies, setMethodologies] = useState<string[]>([]);
  const [sectors, setSectors] = useState<string[]>([]);
  const [summary, setSummary] = useState('');
  const [savingParsed, setSavingParsed] = useState(false);

  const hydrateCandidateForm = useCallback((cand: CandidateRecord | null, cvList: CvRecord[]) => {
    const latestParsed = cvList.find((c) => c.parse_status === 'parsed')?.parsed_json;
    setFullName(cand?.full_name || latestParsed?.full_name || '');
    setPhone(cand?.phone || latestParsed?.phone || '');
    setLocation(cand?.location || latestParsed?.location || '');
    setPostcodeArea(cand?.postcode_area || latestParsed?.postcode_area || '');
    setCurrentTitle(cand?.current_title || latestParsed?.current_title || '');
    setHeadline(cand?.headline || latestParsed?.headline || '');
    const yrs = cand?.years_experience ?? latestParsed?.years_experience ?? null;
    setYearsExp(yrs !== null && yrs !== undefined ? String(yrs) : '');
    setSkillsText((cand?.skills?.length ? cand.skills : latestParsed?.skills || []).join(', '));
    setCertsText((cand?.certifications?.length ? cand.certifications : latestParsed?.certifications || []).join(', '));
    setMethodologies(cand?.methodologies?.length ? cand.methodologies : latestParsed?.methodologies || []);
    setSectors(cand?.sectors?.length ? cand.sectors : latestParsed?.sectors || []);
    setSummary(cand?.summary || latestParsed?.summary || '');
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    const res = await callEdgeFunction<DashboardDataPayload>('candidate-api', {
      method: 'POST',
      body: { action: 'get_dashboard_data' },
    });
    if (res.data) {
      setCvs(res.data.cvs || []);
      setCandidate(res.data.candidate);
      if (res.data.privacySettings) {
        setAiEnabled(res.data.privacySettings.aiCvParsingEnabled);
        setRetentionDays(res.data.privacySettings.cvRetentionDays);
      }
      hydrateCandidateForm(res.data.candidate, res.data.cvs || []);
    } else if (res.error) {
      showToast(res.error, 'error');
    }
    setLoading(false);
  }, [hydrateCandidateForm, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function processFile(file: File) {
    if (!user) return;
    setUploading(true);
    const res = await uploadAndParseCandidateCv(user.id, file, cvs.length === 0);
    setUploading(false);

    if (res.fatalError) {
      showToast(res.fatalError, 'error');
      return;
    }

    if (res.needsOcr) {
      showToast(
        res.parseError || 'Scanned PDF detected. Please upload a text-based PDF or DOCX CV.',
        'info'
      );
    } else if (res.parseError) {
      showToast(`Uploaded, but parsing reported: ${res.parseError}`, 'error');
    } else {
      showToast('CV uploaded and parsed cleanly.', 'success');
    }

    await loadData();
    await refreshProfile();
  }

  async function handleSetDefault(cvId: string) {
    setBusyCvId(cvId);
    const res = await callEdgeFunction('candidate-api', {
      method: 'POST',
      body: { action: 'set_default_cv', cvId },
    });
    setBusyCvId(null);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('Default CV updated.', 'success');
    await loadData();
  }

  async function handleReparse(cvId: string) {
    setBusyCvId(cvId);
    const res = await callEdgeFunction<{ needs_ocr?: boolean; message?: string }>('parse-cv', {
      method: 'POST',
      body: { cvId },
    });
    setBusyCvId(null);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    if (res.data?.needs_ocr) {
      showToast(res.data.message || 'Scanned PDF detected (needs text-based PDF/DOCX).', 'info');
    } else {
      showToast('CV re-parsed and merged.', 'success');
    }
    await loadData();
  }

  async function handleDownload(cvId: string) {
    setBusyCvId(cvId);
    const res = await callEdgeFunction<{ signedUrl: string; fileName: string }>('get-cv-url', {
      method: 'POST',
      body: { cvId, reason: 'candidate_self_download' },
    });
    setBusyCvId(null);
    if (res.error || !res.data?.signedUrl) {
      showToast(res.error || 'Could not create download link.', 'error');
      return;
    }

    const a = document.createElement('a');
    a.href = res.data.signedUrl;
    a.download = res.data.fileName || 'cv';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function handleDelete(cvId: string) {
    setBusyCvId(cvId);
    const res = await callEdgeFunction('candidate-api', {
      method: 'POST',
      body: { action: 'delete_cv', cvId },
    });
    setBusyCvId(null);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('CV removed from private storage.', 'info');
    await loadData();
  }

  async function handleSaveCorrectedProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingParsed(true);
    const splitCsv = (raw: string) =>
      raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

    const res = await callEdgeFunction('candidate-api', {
      method: 'POST',
      body: {
        action: 'update_candidate_profile',
        full_name: fullName.trim(),
        phone: phone.trim(),
        location: location.trim(),
        postcode_area: postcodeArea.trim().toUpperCase(),
        current_title: currentTitle.trim(),
        headline: headline.trim(),
        years_experience: yearsExp ? Number.parseInt(yearsExp, 10) : null,
        skills: splitCsv(skillsText),
        certifications: splitCsv(certsText),
        methodologies,
        sectors,
        summary: summary.trim(),
      },
    });
    setSavingParsed(false);
    if (res.error) {
      showToast(res.error, 'error');
      return;
    }
    showToast('Candidate details saved (protected from automatic CV overwrites).', 'success');
    await loadData();
    await refreshProfile();
  }

  const parsedHistory = candidate?.parsed_profile?.employment_history || [];

  return (
    <div className="space-y-6">
      <PageMeta title="CV Manager — PMJobsUK" noindex />

      <div className="rounded-lg bg-blue-900 px-6 py-4 text-white">
        <h1 className="text-xl font-bold text-white">CV Manager & Structured Profile</h1>
        <p className="mt-1 text-xs text-blue-100">
          Upload multiple UK PM CVs, choose your default for on-platform applications, and verify extracted details.
        </p>
      </div>

      {/* Privacy Notice */}
      <div className="flex items-start gap-3 rounded-lg border border-blue-200 bg-blue-50/60 p-4 text-xs text-slate-700">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
        <div className="space-y-1 leading-relaxed">
          <p className="font-semibold text-blue-950">CV Privacy & Parsing Notice</p>
          <p>
            CV files are stored in encrypted private storage (retention: {retentionDays} days), never emailed as attachments, and only shared with employers when you explicitly submit an application.{' '}
            {aiEnabled
              ? 'AI CV parsing is currently enabled by site administrators: extracted text may be sent transiently to the configured AI provider solely to structure your profile and is never logged or used to train models.'
              : 'AI CV parsing is currently disabled; CVs are structured using local deterministic pattern matching only.'}
          </p>
        </div>
      </div>

      {/* Upload Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) void processFile(dropped);
        }}
        className={`rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
          dragActive ? 'border-teal-600 bg-teal-50/50' : 'border-blue-300 bg-white'
        }`}
      >
        <Upload className="mx-auto h-7 w-7 text-blue-900" />
        <p className="mt-2 text-sm font-semibold text-blue-950">
          {uploading ? 'Uploading and parsing CV...' : 'Drop your PDF or DOCX CV here'}
        </p>
        <p className="mt-1 text-xs text-slate-600">
          Text-based PDF or Word (.docx), max 5MB, up to 15 PDF pages. Scanned image PDFs cannot be OCR-read.
        </p>
        <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950">
          <span>{uploading ? 'Processing...' : 'Select CV file'}</span>
          <input
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            disabled={uploading}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void processFile(f);
            }}
            className="hidden"
          />
        </label>
      </div>

      {/* Stored CVs List */}
      <section className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <div className="border-b border-blue-100 bg-blue-50/40 px-5 py-3">
          <h2 className="text-sm font-bold text-blue-950">Your Stored CVs ({cvs.length})</h2>
        </div>

        {loading ? (
          <div className="p-6 text-xs text-slate-500">Loading stored CVs...</div>
        ) : cvs.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={FileText}
              title="No CVs uploaded yet"
              description="Upload a PDF or DOCX CV above so you can apply to direct UK Project Management roles in seconds."
            />
          </div>
        ) : (
          <div className="divide-y divide-blue-100">
            {cvs.map((cv) => (
              <div key={cv.id} className="p-5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-blue-950">
                        {cv.original_name || cv.file_name}
                      </span>
                      {cv.is_default && <StatusBadge label="Default CV" tone="info" />}
                      <StatusBadge
                        label={cv.parse_status === 'needs_ocr' ? 'Needs text PDF/DOCX' : cv.parse_status}
                        tone={
                          cv.parse_status === 'parsed'
                            ? 'success'
                            : cv.parse_status === 'needs_ocr' || cv.parse_status === 'failed'
                            ? 'warning'
                            : 'neutral'
                        }
                      />
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {(cv.file_size_bytes / 1024).toFixed(0)} KB · Uploaded{' '}
                      {new Date(cv.created_at).toLocaleDateString('en-GB')}
                      {cv.parse_method && ` · Method: ${cv.parse_method.replace('_', ' ')}`}
                      {cv.parse_confidence !== null && ` (${Math.round(cv.parse_confidence * 100)}% confidence)`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!cv.is_default && (
                      <button
                        type="button"
                        disabled={busyCvId === cv.id}
                        onClick={() => handleSetDefault(cv.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-blue-200 px-2.5 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-50 disabled:opacity-50"
                      >
                        <Star className="h-3.5 w-3.5" />
                        Set default
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyCvId === cv.id}
                      onClick={() => handleReparse(cv.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-blue-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-blue-50 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Re-parse
                    </button>
                    <button
                      type="button"
                      disabled={busyCvId === cv.id}
                      onClick={() => handleDownload(cv.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-blue-200 px-2.5 py-1.5 text-xs font-medium text-blue-900 hover:bg-blue-50 disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>
                    <button
                      type="button"
                      disabled={busyCvId === cv.id}
                      onClick={() => handleDelete(cv.id)}
                      className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </div>

                {cv.parse_error && (
                  <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    {cv.parse_error}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Parsed Candidate Profile Review & Correction */}
      <form
        onSubmit={handleSaveCorrectedProfile}
        className="space-y-5 rounded-lg border border-blue-200 bg-white p-6"
      >
        <div>
          <h2 className="text-sm font-bold text-blue-950">Review & Correct Extracted Profile</h2>
          <p className="mt-1 text-xs text-slate-600">
            Fields you save manually here will never be overwritten when you upload another CV later.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Full name" htmlFor="cv-prof-name">
            <input
              id="cv-prof-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>
          <FormField label="Current / Target Title" htmlFor="cv-prof-title">
            <input
              id="cv-prof-title"
              type="text"
              value={currentTitle}
              onChange={(e) => setCurrentTitle(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>
          <FormField label="UK Phone" htmlFor="cv-prof-phone">
            <input
              id="cv-prof-phone"
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Location" htmlFor="cv-prof-location">
              <input
                id="cv-prof-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
              />
            </FormField>
            <FormField label="Postcode area" htmlFor="cv-prof-postcode">
              <input
                id="cv-prof-postcode"
                type="text"
                value={postcodeArea}
                onChange={(e) => setPostcodeArea(e.target.value.toUpperCase())}
                className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs text-slate-900"
              />
            </FormField>
          </div>
          <FormField label="Headline" htmlFor="cv-prof-headline">
            <input
              id="cv-prof-headline"
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>
          <FormField label="Years experience" htmlFor="cv-prof-years">
            <input
              id="cv-prof-years"
              type="number"
              min={0}
              max={60}
              value={yearsExp}
              onChange={(e) => setYearsExp(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 font-mono text-xs text-slate-900"
            />
          </FormField>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Skills (comma-separated)" htmlFor="cv-prof-skills">
            <input
              id="cv-prof-skills"
              type="text"
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              placeholder="RAID, Stakeholder Management, Jira, Budgeting"
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>
          <FormField label="Certifications (comma-separated)" htmlFor="cv-prof-certs">
            <input
              id="cv-prof-certs"
              type="text"
              value={certsText}
              onChange={(e) => setCertsText(e.target.value)}
              placeholder="PRINCE2 Practitioner, APM PMQ"
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            />
          </FormField>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-700">Methodologies</p>
          <div className="flex flex-wrap gap-1.5">
            {PM_METHODOLOGIES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() =>
                  setMethodologies((prev) =>
                    prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]
                  )
                }
                className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                  methodologies.includes(m)
                    ? 'border-blue-900 bg-blue-900 text-white'
                    : 'border-blue-200 text-slate-700 hover:bg-blue-50'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-700">Sectors</p>
          <div className="flex flex-wrap gap-1.5">
            {PM_SECTORS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() =>
                  setSectors((prev) =>
                    prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]
                  )
                }
                className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                  sectors.includes(s)
                    ? 'border-teal-700 bg-teal-50 text-teal-900'
                    : 'border-blue-200 text-slate-700 hover:bg-blue-50'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <FormField label="Professional summary" htmlFor="cv-prof-summary">
          <textarea
            id="cv-prof-summary"
            rows={3}
            maxLength={2000}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
          />
        </FormField>

        {parsedHistory.length > 0 && (
          <div className="space-y-2 rounded-md border border-blue-100 bg-blue-50/30 p-4">
            <p className="text-xs font-semibold text-blue-950">Parsed Employment History Preview</p>
            <div className="space-y-2">
              {parsedHistory.slice(0, 4).map((role, idx) => (
                <div key={`${role.title}-${idx}`} className="text-xs text-slate-700">
                  <p className="font-semibold text-slate-900">
                    {role.title} {role.company ? `— ${role.company}` : ''}
                  </p>
                  {(role.start || role.end) && (
                    <p className="text-slate-500">
                      {role.start} {role.end ? `– ${role.end}` : ''}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end border-t border-blue-100 pt-4">
          <button
            type="submit"
            disabled={savingParsed}
            className="rounded-md bg-blue-900 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
          >
            {savingParsed ? 'Saving corrections...' : 'Save verified profile'}
          </button>
        </div>
      </form>
    </div>
  );
}
