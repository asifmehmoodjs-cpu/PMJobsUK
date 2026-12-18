import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  History,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../ui/Toast';
import { buildImprovedCvDocx } from '../../lib/docxExport';
import { callEdgeFunction, getSupabaseBrowserClient } from '../../../lib/supabase/client';
import type { CvRecord, ParsedCvPayload } from '../../../lib/supabase/types';

interface CvAnalysisRow {
  id: string;
  cv_id: string | null;
  job_id: string | null;
  job_title_target: string;
  overall_score: number;
  sub_scores: { keywords: number; formatting: number; pm_impact: number; structure: number };
  missing_keywords: string[];
  missing_certifications: string[];
  quantified_check: { quantified_bullets: number; total_bullets: number; assessment: string };
  rewritten_summary: string;
  improved_bullets: Array<{ original: string; rewritten: string; rationale: string }>;
  formatting_warnings: string[];
  verification_flags: string[];
  model_used: string;
  created_at: string;
}

interface JobOption {
  id: string;
  title: string;
  company: string;
  description: string;
}

export function CvOptimiserTool() {
  const { user, profile, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [cvs, setCvs] = useState<CvRecord[]>([]);
  const [jobs, setJobs] = useState<JobOption[]>([]);
  const [history, setHistory] = useState<CvAnalysisRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedCvId, setSelectedCvId] = useState('');
  const [pastedCvText, setPastedCvText] = useState('');
  const [selectedJobId, setSelectedJobId] = useState('');
  const [jobTitleTarget, setJobTitleTarget] = useState('');
  const [jobDescriptionTarget, setJobDescriptionTarget] = useState('');

  const [running, setRunning] = useState(false);
  const [activeResult, setActiveResult] = useState<CvAnalysisRow | null>(null);
  const [compareId, setCompareId] = useState('');

  async function loadInitial() {
    if (!user) return;
    setLoading(true);
    const supabase = getSupabaseBrowserClient();
    const [cvRes, jobRes, histRes] = await Promise.all([
      supabase
        .from('cvs')
        .select('*')
        .eq('user_id', user.id)
        .eq('is_deleted', false)
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase
        .from('jobs')
        .select('id, title, company, description')
        .eq('is_active', true)
        .eq('posting_status', 'published')
        .order('posted_at', { ascending: false })
        .limit(40),
      supabase
        .from('cv_analyses')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    const cvList = (cvRes.data as CvRecord[]) || [];
    setCvs(cvList);
    if (cvList.length > 0 && !selectedCvId) {
      setSelectedCvId(cvList[0].id);
    }
    setJobs((jobRes.data as JobOption[]) || []);
    const histList = (histRes.data as CvAnalysisRow[]) || [];
    setHistory(histList);
    if (histList.length > 0 && !activeResult) {
      setActiveResult(histList[0]);
      if (histList.length > 1) setCompareId(histList[1].id);
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadInitial();
  }, [user]);

  function handleSelectJob(jobId: string) {
    setSelectedJobId(jobId);
    const found = jobs.find((j) => j.id === jobId);
    if (found) {
      setJobTitleTarget(found.title);
      setJobDescriptionTarget(found.description);
    }
  }

  async function handleRunOptimiser(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCvId && pastedCvText.trim().length < 100) {
      showToast('Select a parsed CV or paste at least 100 characters of CV text.', 'error');
      return;
    }

    setRunning(true);
    const res = await callEdgeFunction<{ analysis: CvAnalysisRow }>('optimise-cv', {
      method: 'POST',
      body: {
        action: 'optimise',
        cvId: selectedCvId || undefined,
        cvText: selectedCvId ? undefined : pastedCvText,
        jobId: selectedJobId || undefined,
        jobTitleTarget,
        jobDescriptionTarget,
      },
    });
    setRunning(false);

    if (res.error || !res.data?.analysis) {
      showToast(res.error || 'Unable to analyse CV.', 'error');
      return;
    }

    const created = res.data.analysis;
    setActiveResult(created);
    setHistory((prev) => [created, ...prev]);
    if (history.length > 0) setCompareId(history[0].id);
    showToast('ATS scorecard generated and saved to history.', 'success');
    void refreshProfile();
  }

  function handleDownloadDocx() {
    if (!activeResult) return;
    const cvObj = cvs.find((c) => c.id === (activeResult.cv_id || selectedCvId));
    const parsed = (cvObj?.parsed_json || {}) as ParsedCvPayload;
    const contactLine = [parsed.email || profile?.email, parsed.phone, parsed.location || profile?.location]
      .filter(Boolean)
      .join(' · ');

    const blob = buildImprovedCvDocx({
      fullName: parsed.full_name || profile?.full_name || 'Candidate CV',
      headline: activeResult.job_title_target || parsed.headline || profile?.current_title || 'UK Project Manager',
      contactLine,
      summary: activeResult.rewritten_summary,
      improvedBullets: activeResult.improved_bullets || [],
      employmentHistory: parsed.employment_history || [],
      skills: parsed.skills || [],
      certifications: parsed.certifications || profile?.certifications || [],
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pmjobsuk-optimised-cv-${new Date().toISOString().slice(0, 10)}.docx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const compareRow = useMemo(
    () => history.find((h) => h.id === compareId) || null,
    [history, compareId]
  );

  if (loading) {
    return <div className="h-64 animate-pulse rounded-lg border border-blue-200 bg-white" />;
  }

  return (
    <div className="space-y-6">
      {/* Form */}
      <form onSubmit={handleRunOptimiser} className="rounded-lg border border-blue-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-blue-950">Analyse CV Against UK PM Benchmarks</h2>
            <p className="text-xs text-slate-500">
              Runs strictly in UK English without inventing experience. Monthly usage: {profile?.cv_analyses_this_month ?? 0} analyses this month.
            </p>
          </div>
          <Link
            to="/dashboard/cv"
            className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-900 hover:bg-blue-50"
          >
            <Upload className="h-3.5 w-3.5" />
            Manage / Upload CVs
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
          <div>
            <label className="block font-semibold text-slate-700">1. Choose Stored CV</label>
            <select
              value={selectedCvId}
              onChange={(e) => setSelectedCvId(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs"
            >
              <option value="">Paste CV text manually below</option>
              {cvs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.original_name || c.file_name} ({c.parse_status})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700">2. Target Active UK Job (Optional)</label>
            <select
              value={selectedJobId}
              onChange={(e) => handleSelectJob(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-xs"
            >
              <option value="">General UK PM / Custom Target</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} — {j.company}
                </option>
              ))}
            </select>
          </div>
        </div>

        {!selectedCvId && (
          <div>
            <label className="block text-xs font-semibold text-slate-700">Paste CV Text</label>
            <textarea
              rows={5}
              value={pastedCvText}
              onChange={(e) => setPastedCvText(e.target.value)}
              placeholder="Paste your CV text here (min 100 characters)..."
              className="mt-1.5 w-full rounded-md border border-blue-200 p-3 text-xs"
            />
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
          <div>
            <label className="block font-semibold text-slate-700">Target Job Title</label>
            <input
              type="text"
              value={jobTitleTarget}
              onChange={(e) => setJobTitleTarget(e.target.value)}
              placeholder="e.g. Senior Digital Delivery Manager"
              className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700">Target Job Specification (Optional)</label>
            <textarea
              rows={2}
              value={jobDescriptionTarget}
              onChange={(e) => setJobDescriptionTarget(e.target.value)}
              placeholder="Paste key responsibilities or requirements..."
              className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={running}
          className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          {running ? 'Analysing CV...' : 'Run ATS & PM Scorecard'}
        </button>
      </form>

      {/* Active Scorecard */}
      {activeResult && (
        <div className="space-y-5 rounded-lg border border-blue-200 bg-white p-6">
          <div className="flex flex-col justify-between gap-4 border-b border-blue-100 pb-5 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-semibold text-teal-700">
                Target: {activeResult.job_title_target || 'General UK PM'} · Engine: {activeResult.model_used}
              </p>
              <div className="mt-1 flex items-baseline gap-3">
                <span className="font-mono text-4xl font-bold text-blue-950 tabular-nums">
                  {activeResult.overall_score}/100
                </span>
                {compareRow && compareRow.id !== activeResult.id && (
                  <span className="font-mono text-xs font-semibold text-teal-700">
                    {activeResult.overall_score - compareRow.overall_score >= 0 ? '+' : ''}
                    {activeResult.overall_score - compareRow.overall_score} vs previous ({compareRow.overall_score})
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadDocx}
              className="inline-flex items-center gap-2 rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
            >
              <Download className="h-4 w-4" />
              Download Improved CV (.docx)
            </button>
          </div>

          {/* Sub-scores */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {([
              ['Keywords', activeResult.sub_scores?.keywords ?? 0],
              ['Formatting', activeResult.sub_scores?.formatting ?? 0],
              ['PM Impact', activeResult.sub_scores?.pm_impact ?? 0],
              ['Structure', activeResult.sub_scores?.structure ?? 0],
            ] as const).map(([label, score]) => (
              <div key={label} className="rounded-md border border-blue-100 bg-blue-50/30 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-blue-950">{label}</span>
                  <span className="font-mono font-bold text-teal-800">{score}%</span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-blue-100">
                  <div className="h-full bg-teal-700" style={{ width: `${Math.min(100, Math.max(0, score))}%` }} />
                </div>
              </div>
            ))}
          </div>

          {/* Verification flags */}
          {(activeResult.verification_flags || []).length > 0 && (
            <div className="rounded-md border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-950">
              <p className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
                Verify these claims yourself
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-5">
                {activeResult.verification_flags.map((flag, i) => (
                  <li key={i}>{flag}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Missing keywords & Quantified Check */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 text-xs">
            <div className="rounded-md border border-blue-200 p-4 space-y-2">
              <h3 className="font-bold text-blue-950">Missing UK PM Keywords & Certifications</h3>
              <p className="text-slate-600">
                <strong>Keywords:</strong>{' '}
                {activeResult.missing_keywords.length > 0
                  ? activeResult.missing_keywords.join(', ')
                  : 'Strong keyword coverage detected.'}
              </p>
              <p className="text-slate-600">
                <strong>Certifications:</strong>{' '}
                {activeResult.missing_certifications.length > 0
                  ? activeResult.missing_certifications.join(', ')
                  : 'No obvious missing certifications.'}
              </p>
            </div>

            <div className="rounded-md border border-blue-200 p-4 space-y-2">
              <h3 className="font-bold text-blue-950">
                Quantified-Achievement Check ({activeResult.quantified_check?.quantified_bullets ?? 0}/
                {activeResult.quantified_check?.total_bullets ?? 0} bullets)
              </h3>
              <p className="leading-relaxed text-slate-600">
                {activeResult.quantified_check?.assessment}
              </p>
              {(activeResult.formatting_warnings || []).length > 0 && (
                <ul className="list-disc space-y-0.5 pl-4 text-slate-600">
                  {activeResult.formatting_warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Rewritten Summary */}
          <div className="rounded-md border border-blue-200 bg-blue-50/30 p-4">
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-blue-950">
              <CheckCircle2 className="h-4 w-4 text-teal-700" />
              Rewritten Professional Summary
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-800">{activeResult.rewritten_summary}</p>
          </div>

          {/* Improved Bullets */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold text-blue-950">Improved Delivery Bullets</h3>
            {(activeResult.improved_bullets || []).map((b, idx) => (
              <div key={idx} className="rounded-md border border-blue-200 p-4 text-xs space-y-1.5">
                <p className="text-slate-500">
                  <strong className="text-slate-700">Original:</strong> {b.original}
                </p>
                <p className="font-medium text-blue-950">
                  <strong className="text-teal-700">Improved:</strong> {b.rewritten}
                </p>
                <p className="text-[11px] text-slate-500">Why: {b.rationale}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* History & Comparison */}
      {history.length > 0 && (
        <div className="rounded-lg border border-blue-200 bg-white p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-blue-950">
              <History className="h-4 w-4 text-blue-900" />
              Saved CV Analysis History ({history.length})
            </h3>
            {history.length > 1 && (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500">Compare active against:</span>
                <select
                  value={compareId}
                  onChange={(e) => setCompareId(e.target.value)}
                  className="rounded border border-blue-200 bg-white px-2 py-1 text-xs"
                >
                  {history.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.overall_score}/100 — {h.job_title_target || 'General'} ({new Date(h.created_at).toLocaleDateString('en-GB')})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div className="divide-y divide-blue-100">
            {history.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => setActiveResult(h)}
                className={`flex w-full items-center justify-between py-2.5 px-3 text-left text-xs hover:bg-blue-50/40 ${
                  activeResult?.id === h.id ? 'bg-blue-50 font-semibold' : ''
                }`}
              >
                <div>
                  <span className="text-blue-950">{h.job_title_target || 'General UK PM'}</span>
                  <span className="ml-2 text-slate-500">
                    {new Date(h.created_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}
                  </span>
                </div>
                <span className="font-mono font-bold text-teal-800">{h.overall_score}/100</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
