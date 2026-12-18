import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Copy, FileText } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../ui/Toast';
import { callEdgeFunction, getSupabaseBrowserClient } from '../../../lib/supabase/client';
import type { CvRecord } from '../../../lib/supabase/types';

interface JobOption {
  id: string;
  title: string;
  company: string;
  description: string;
}

export function CoverLetterTool() {
  const { user, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const [cvs, setCvs] = useState<CvRecord[]>([]);
  const [jobs, setJobs] = useState<JobOption[]>([]);
  const [cvId, setCvId] = useState('');
  const [jobId, setJobId] = useState('');
  const [targetTitle, setTargetTitle] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [tone, setTone] = useState<'consultative' | 'formal' | 'concise'>('consultative');
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [output, setOutput] = useState<{
    subject_line: string;
    letter_markdown: string;
    verification_flags: string[];
  } | null>(null);

  useEffect(() => {
    if (!user) return;
    const supabase = getSupabaseBrowserClient();
    Promise.all([
      supabase
        .from('cvs')
        .select('*')
        .eq('user_id', user.id)
        .eq('is_deleted', false)
        .order('is_default', { ascending: false }),
      supabase
        .from('jobs')
        .select('id, title, company, description')
        .eq('is_active', true)
        .eq('posting_status', 'published')
        .order('posted_at', { ascending: false })
        .limit(40),
    ]).then(([cvRes, jobRes]) => {
      const list = (cvRes.data as CvRecord[]) || [];
      setCvs(list);
      if (list.length > 0) setCvId(list[0].id);
      setJobs((jobRes.data as JobOption[]) || []);
    });
  }, [user]);

  function handleSelectJob(id: string) {
    setJobId(id);
    const j = jobs.find((x) => x.id === id);
    if (j) {
      setTargetTitle(j.title);
      setCompanyName(j.company);
      setJobDescription(j.description);
    }
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!targetTitle.trim() || !companyName.trim()) {
      showToast('Enter both target job title and company name.', 'error');
      return;
    }

    setGenerating(true);
    const res = await callEdgeFunction<{
      coverLetter: { subject_line: string; letter_markdown: string; verification_flags: string[] };
    }>('optimise-cv', {
      method: 'POST',
      body: {
        action: 'cover_letter',
        cvId: cvId || undefined,
        jobId: jobId || undefined,
        targetTitle: targetTitle.trim(),
        companyName: companyName.trim(),
        jobDescription: jobDescription.trim(),
        tone,
      },
    });
    setGenerating(false);

    if (res.error || !res.data?.coverLetter) {
      showToast(res.error || 'Failed to generate cover letter.', 'error');
      return;
    }

    setOutput(res.data.coverLetter);
    showToast('Tailored UK cover letter drafted.', 'success');
    void refreshProfile();
  }

  async function copyLetter() {
    if (!output) return;
    await navigator.clipboard.writeText(`${output.subject_line}\n\n${output.letter_markdown}`);
    setCopied(true);
    showToast('Cover letter copied to clipboard.', 'success');
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleGenerate} className="rounded-lg border border-blue-200 bg-white p-6 space-y-4 text-xs">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block font-semibold text-slate-700">Select CV to Ground Claims</label>
            <select
              value={cvId}
              onChange={(e) => setCvId(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-blue-200 bg-white px-3 py-2"
            >
              <option value="">Use profile context only</option>
              {cvs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.original_name || c.file_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700">Pick Listed UK Job (Optional)</label>
            <select
              value={jobId}
              onChange={(e) => handleSelectJob(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-blue-200 bg-white px-3 py-2"
            >
              <option value="">Enter target company & role manually</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title} — {j.company}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block font-semibold text-slate-700">Target Job Title *</label>
            <input
              type="text"
              required
              value={targetTitle}
              onChange={(e) => setTargetTitle(e.target.value)}
              placeholder="Programme Manager"
              className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700">Company / Employer *</label>
            <input
              type="text"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. Lloyds Banking Group"
              className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700">Tone</label>
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value as 'consultative' | 'formal' | 'concise')}
              className="mt-1.5 w-full rounded-md border border-blue-200 bg-white px-3 py-2"
            >
              <option value="consultative">Consultative & Delivery-Led</option>
              <option value="formal">Formal UK Executive</option>
              <option value="concise">Concise (Short Cover Note)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block font-semibold text-slate-700">Job Description / Key Requirements</label>
          <textarea
            rows={4}
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="Paste key responsibilities so your draft highlights relevant UK delivery experience..."
            className="mt-1.5 w-full rounded-md border border-blue-200 p-3"
          />
        </div>

        <button
          type="submit"
          disabled={generating}
          className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-5 py-2.5 font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
        >
          <FileText className="h-4 w-4" />
          {generating ? 'Drafting cover letter...' : 'Generate Tailored Cover Letter'}
        </button>
      </form>

      {output && (
        <div className="rounded-lg border border-blue-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-blue-100 pb-3">
            <h3 className="text-sm font-bold text-blue-950">{output.subject_line}</h3>
            <button
              type="button"
              onClick={() => void copyLetter()}
              className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 px-3 py-1.5 text-xs font-semibold text-blue-900 hover:bg-blue-50"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-teal-700" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy text'}
            </button>
          </div>

          <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800">
            {output.letter_markdown}
          </pre>

          {output.verification_flags.length > 0 && (
            <div className="rounded-md border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950">
              <p className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
                Review before sending
              </p>
              <ul className="mt-1 list-disc pl-5">
                {output.verification_flags.map((f, idx) => (
                  <li key={idx}>{f}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
