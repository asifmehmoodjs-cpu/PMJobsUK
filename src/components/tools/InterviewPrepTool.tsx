import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Lock,
  Search,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { EmptyState } from '../ui/EmptyState';
import { useToast } from '../ui/Toast';
import {
  callEdgeFunction,
  getSupabaseBrowserClient,
  isSupabaseClientConfigured,
} from '../../../lib/supabase/client';
import type { CvRecord, InterviewQuestion } from '../../../lib/supabase/types';

interface StarResult {
  situation: string;
  task: string;
  action: string;
  result: string;
  coaching_notes: string[];
  verification_flags: string[];
}

export function InterviewPrepTool() {
  const { user, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [questions, setQuestions] = useState<InterviewQuestion[]>([]);
  const [cvs, setCvs] = useState<CvRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [methodologyFilter, setMethodologyFilter] = useState('all');
  const [seniorityFilter, setSeniorityFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // AI STAR Builder state
  const [customQuestion, setCustomQuestion] = useState('');
  const [competency, setCompetency] = useState('Stakeholder & Delivery');
  const [selectedCvId, setSelectedCvId] = useState('');
  const [contextNotes, setContextNotes] = useState('');
  const [building, setBuilding] = useState(false);
  const [starOutput, setStarOutput] = useState<{
    result: StarResult;
    modelUsed: string;
  } | null>(null);

  useEffect(() => {
    if (!isSupabaseClientConfigured()) {
      setLoading(false);
      return;
    }
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('interview_questions')
      .select('*')
      .eq('is_active', true)
      .order('category', { ascending: true })
      .order('created_at', { ascending: true })
      .then(({ data }) => {
        const list = (data as InterviewQuestion[]) || [];
        setQuestions(list);
        if (list.length > 0) {
          setExpandedId(list[0].id);
          setCustomQuestion(list[0].question);
          setCompetency(list[0].competency || 'Stakeholder & Delivery');
        }
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!user || !isSupabaseClientConfigured()) {
      setCvs([]);
      return;
    }
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('cvs')
      .select('*')
      .eq('user_id', user.id)
      .eq('is_deleted', false)
      .order('is_default', { ascending: false })
      .then(({ data }) => {
        const list = (data as CvRecord[]) || [];
        setCvs(list);
        if (list.length > 0) setSelectedCvId(list[0].id);
      });
  }, [user]);

  const facets = useMemo(() => {
    return {
      categories: ['all', ...Array.from(new Set(questions.map((q) => q.category))).sort()],
      methodologies: ['all', ...Array.from(new Set(questions.map((q) => q.methodology))).sort()],
      seniorities: ['all', ...Array.from(new Set(questions.map((q) => q.seniority))).sort()],
    };
  }, [questions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return questions.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (methodologyFilter !== 'all' && item.methodology !== methodologyFilter) return false;
      if (seniorityFilter !== 'all' && item.seniority !== seniorityFilter) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.competency.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [questions, categoryFilter, methodologyFilter, seniorityFilter, search]);

  function loadQuestionIntoBuilder(item: InterviewQuestion) {
    setCustomQuestion(item.question);
    setCompetency(item.competency || 'Stakeholder & Delivery');
    const el = document.getElementById('star-builder-panel');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function handleBuildStar(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    if (customQuestion.trim().length < 5) {
      showToast('Enter an interview question to build a STAR outline.', 'error');
      return;
    }

    setBuilding(true);
    const res = await callEdgeFunction<{
      starOutline: StarResult;
      modelUsed: string;
    }>('optimise-cv', {
      method: 'POST',
      body: {
        action: 'star_answer',
        cvId: selectedCvId || undefined,
        question: customQuestion.trim(),
        competency: competency.trim() || 'Stakeholder & Delivery',
        contextNotes: contextNotes.trim(),
      },
    });
    setBuilding(false);

    if (res.error || !res.data?.starOutline) {
      showToast(res.error || 'Could not generate STAR outline.', 'error');
      return;
    }

    setStarOutput({
      result: res.data.starOutline,
      modelUsed: res.data.modelUsed || 'uk-star-framework',
    });
    showToast('Example STAR outline generated.', 'success');
    void refreshProfile();
  }

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-blue-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">Search Questions</label>
          <div className="relative mt-1">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="RAID, governance, recovery..."
              className="w-full rounded-md border border-blue-200 py-2 pr-3 pl-8 text-xs"
            />
          </div>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">Category</label>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="mt-1 w-full rounded-md border border-blue-200 bg-white px-2.5 py-2 text-xs"
          >
            {facets.categories.map((c) => (
              <option key={c} value={c}>
                {c === 'all' ? 'All categories' : c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">Methodology</label>
          <select
            value={methodologyFilter}
            onChange={(e) => setMethodologyFilter(e.target.value)}
            className="mt-1 w-full rounded-md border border-blue-200 bg-white px-2.5 py-2 text-xs"
          >
            {facets.methodologies.map((m) => (
              <option key={m} value={m}>
                {m === 'all' ? 'All frameworks' : m}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">Seniority</label>
          <select
            value={seniorityFilter}
            onChange={(e) => setSeniorityFilter(e.target.value)}
            className="mt-1 w-full rounded-md border border-blue-200 bg-white px-2.5 py-2 text-xs"
          >
            {facets.seniorities.map((s) => (
              <option key={s} value={s}>
                {s === 'all' ? 'All levels' : s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* UK PM Question Bank */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-blue-950">
            UK PM Interview Question Bank ({filtered.length})
          </h2>
        </div>

        {loading ? (
          <div className="h-48 animate-pulse rounded-lg border border-blue-200 bg-white" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={HelpCircle}
            title="No interview questions match your filter"
            description="Try clearing the category or methodology filter to view all UK PM interview prompts."
          />
        ) : (
          <div className="space-y-3">
            {filtered.map((q) => {
              const isOpen = expandedId === q.id;
              const star = q.sample_star_outline || {};
              return (
                <div
                  key={q.id}
                  className="overflow-hidden rounded-lg border border-blue-200 bg-white"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : q.id)}
                    className="flex w-full items-start justify-between gap-4 px-5 py-4 text-left hover:bg-blue-50/40"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-teal-700">
                        <span>{q.category}</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-blue-900">{q.methodology}</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600">{q.seniority}</span>
                      </div>
                      <p className="mt-1 text-sm font-bold text-blue-950">{q.question}</p>
                      <p className="mt-0.5 text-xs text-slate-500">Competency: {q.competency}</p>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="mt-1 h-4 w-4 shrink-0 text-blue-900" />
                    ) : (
                      <ChevronDown className="mt-1 h-4 w-4 shrink-0 text-slate-500" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="space-y-4 border-t border-blue-100 bg-blue-50/20 px-5 py-4 text-xs">
                      {(q.key_signals || []).length > 0 && (
                        <div>
                          <p className="font-bold text-blue-950">What UK Hiring Panels Listen For</p>
                          <ul className="mt-1.5 list-disc space-y-1 pl-5 text-slate-700">
                            {q.key_signals.map((sig, idx) => (
                              <li key={idx}>{sig}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {Object.keys(star).length > 0 && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {(['situation', 'task', 'action', 'result'] as const).map((part) => {
                            const val = star[part] || star[part.toUpperCase()];
                            if (!val) return null;
                            return (
                              <div
                                key={part}
                                className="rounded-md border border-blue-200 bg-white p-3"
                              >
                                <p className="font-bold uppercase tracking-wide text-teal-700">
                                  {part}
                                </p>
                                <p className="mt-1 leading-relaxed text-slate-700">{val}</p>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div>
                        <button
                          type="button"
                          onClick={() => loadQuestionIntoBuilder(q)}
                          className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-950"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          Draft My STAR Outline for This Question
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* AI STAR Outline Builder */}
      <section
        id="star-builder-panel"
        className="rounded-lg border border-blue-200 bg-white p-6 space-y-4"
      >
        <div className="border-b border-blue-100 pb-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-blue-950">
            <Sparkles className="h-4 w-4 text-teal-700" />
            STAR Answer Outline Builder
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Structure your own real project story into a UK panel-ready STAR answer grounded in your stored CV.
          </p>
        </div>

        {!user ? (
          <div className="rounded-md border border-blue-200 bg-blue-50/40 p-5 text-center text-xs">
            <Lock className="mx-auto h-5 w-5 text-blue-900" />
            <p className="mt-2 font-bold text-blue-950">Sign in to use the personalised STAR Builder</p>
            <p className="mt-1 text-slate-600">
              Free UK candidate accounts can ground STAR outlines in their uploaded CV.
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <Link
                to="/login?next=%2Ftools%2Finterview-prep"
                className="rounded-md bg-blue-900 px-4 py-2 font-semibold text-white hover:bg-blue-950"
              >
                Sign in
              </Link>
              <Link
                to="/register?next=%2Ftools%2Finterview-prep"
                className="rounded-md border border-blue-200 bg-white px-4 py-2 font-semibold text-blue-900 hover:bg-blue-50"
              >
                Create account
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleBuildStar} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-700">Interview Question *</label>
              <input
                type="text"
                required
                value={customQuestion}
                onChange={(e) => setCustomQuestion(e.target.value)}
                placeholder="Tell me about a time you recovered a failing UK programme..."
                className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block font-semibold text-slate-700">Core Competency</label>
                <input
                  type="text"
                  value={competency}
                  onChange={(e) => setCompetency(e.target.value)}
                  placeholder="e.g. Risk & RAID Governance"
                  className="mt-1.5 w-full rounded-md border border-blue-200 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700">Ground in Stored CV (Optional)</label>
                <select
                  value={selectedCvId}
                  onChange={(e) => setSelectedCvId(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-blue-200 bg-white px-3 py-2"
                >
                  <option value="">No CV attached</option>
                  {cvs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.original_name || c.file_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700">
                Your Real Project Context & Outcomes (Notes)
              </label>
              <textarea
                rows={3}
                value={contextNotes}
                onChange={(e) => setContextNotes(e.target.value)}
                placeholder="e.g. £3.2m NHS EPR migration delayed by 6 weeks due to supplier API defects; introduced daily triage..."
                className="mt-1.5 w-full rounded-md border border-blue-200 p-3"
              />
            </div>

            <button
              type="submit"
              disabled={building}
              className="inline-flex items-center gap-2 rounded-md bg-teal-700 px-5 py-2.5 font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {building ? 'Structuring STAR outline...' : 'Generate Example STAR Outline'}
            </button>
          </form>
        )}

        {starOutput && (
          <div className="mt-4 space-y-4 border-t border-blue-100 pt-4 text-xs">
            <div className="rounded-md border border-amber-200 bg-amber-50/70 p-3.5 text-amber-950">
              <p className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
                Example STAR outline only — verify and personalise with your own real delivery metrics
              </p>
              <p className="mt-1 text-[11px] text-amber-900">
                Engine: {starOutput.modelUsed}. Never cite figures, budgets, or team sizes in an interview unless you directly delivered them.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(['situation', 'task', 'action', 'result'] as const).map((k) => (
                <div key={k} className="rounded-md border border-blue-200 bg-blue-50/20 p-4">
                  <p className="font-bold uppercase tracking-wide text-blue-900">{k}</p>
                  <p className="mt-1.5 leading-relaxed text-slate-800">{starOutput.result[k]}</p>
                </div>
              ))}
            </div>

            {starOutput.result.coaching_notes.length > 0 && (
              <div className="rounded-md border border-blue-200 p-4">
                <p className="font-bold text-blue-950">Delivery Coaching Tips</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-slate-700">
                  {starOutput.result.coaching_notes.map((n, idx) => (
                    <li key={idx}>{n}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
