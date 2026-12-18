import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, ChevronLeft, ChevronRight, MapPin, Search, SlidersHorizontal } from 'lucide-react';
import { getSupabaseBrowserClient, isSupabaseClientConfigured } from '../../lib/supabase/client';
import { PM_METHODOLOGIES, PM_SECTORS } from '../../lib/validation/schemas';
import type { Job } from '../../lib/supabase/types';
import { EmptyState } from './ui/EmptyState';

const UK_REGIONS = [
  'London',
  'South East',
  'South West',
  'East of England',
  'West Midlands',
  'East Midlands',
  'North West',
  'North East',
  'Yorkshire',
  'Scotland',
  'Wales',
  'Northern Ireland',
  'UK Remote',
  'UK Wide',
];

const PAGE_SIZE = 20;

export function formatJobCompensation(job: Job): string {
  if (job.job_type === 'contract' && job.day_rate_min) {
    const maxPart = job.day_rate_max ? `–£${job.day_rate_max}` : '';
    const ir35 = job.ir35_status && job.ir35_status !== 'unknown' ? ` (${job.ir35_status} IR35)` : '';
    return `£${job.day_rate_min}${maxPart} / day${ir35}`;
  }
  if (job.salary_min) {
    const min = `£${job.salary_min.toLocaleString('en-GB')}`;
    const max = job.salary_max ? `–£${job.salary_max.toLocaleString('en-GB')}` : '+';
    return `${min}${max} / yr`;
  }
  return 'Competitive UK package';
}

function formatRelativeHours(iso: string): string {
  const diffHours = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 3600000));
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${Math.round(diffHours / 24)}d ago`;
}

interface JobBoardProps {
  initialQuery?: string;
  initialRegion?: string;
  initialRemoteType?: string;
}

export function JobBoard({
  initialQuery = '',
  initialRegion = 'all',
  initialRemoteType = 'all',
}: JobBoardProps = {}) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [sources, setSources] = useState<Array<{ id: string; name: string }>>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const [query, setQuery] = useState(initialQuery);
  const [region, setRegion] = useState(initialRegion);
  const [jobType, setJobType] = useState('all');
  const [remoteType, setRemoteType] = useState(initialRemoteType);
  const [sector, setSector] = useState('all');
  const [methodology, setMethodology] = useState('all');
  const [minSalary, setMinSalary] = useState('');
  const [minDayRate, setMinDayRate] = useState('');
  const [datePosted, setDatePosted] = useState('all');
  const [sourceId, setSourceId] = useState('all');
  const [sortBy, setSortBy] = useState<'newest' | 'relevance'>('newest');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setQuery(initialQuery);
    setRegion(initialRegion);
    setRemoteType(initialRemoteType);
    setPage(1);
  }, [initialQuery, initialRegion, initialRemoteType]);

  useEffect(() => {
    if (!isSupabaseClientConfigured()) return;
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('job_sources')
      .select('id, name')
      .eq('is_enabled', true)
      .order('name', { ascending: true })
      .then(({ data }) => {
        if (data) setSources(data as Array<{ id: string; name: string }>);
      });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    async function loadJobs() {
      if (!isSupabaseClientConfigured()) {
        try {
          const params = new URLSearchParams();
          if (query.trim()) params.set('q', query.trim());
          if (region !== 'all') params.set('region', region);
          if (jobType !== 'all') params.set('jobType', jobType);
          const res = await fetch(`/api/jobs?${params.toString()}`);
          const json = await res.json();
          if (!cancelled) {
            const list = Array.isArray(json.jobs) ? json.jobs : [];
            setJobs(list);
            setTotalCount(list.length);
            setLoading(false);
          }
        } catch {
          if (!cancelled) {
            setJobs([]);
            setTotalCount(0);
            setLoading(false);
          }
        }
        return;
      }

      try {
        const supabase = getSupabaseBrowserClient();
        const from = (page - 1) * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;

        let q = supabase
          .from('jobs')
          .select('*', { count: 'exact' })
          .eq('is_active', true)
          .eq('posting_status', 'published')
          .gt('expires_at', new Date().toISOString());

        if (region !== 'all') q = q.eq('region', region);
        if (jobType !== 'all') q = q.eq('job_type', jobType);
        if (remoteType !== 'all') q = q.eq('remote_type', remoteType);
        if (sector !== 'all') q = q.eq('sector', sector);
        if (methodology !== 'all') q = q.contains('methodology_tags', [methodology]);
        if (sourceId !== 'all') q = q.eq('source_id', sourceId);

        const parsedSal = Number.parseInt(minSalary, 10);
        if (Number.isFinite(parsedSal) && parsedSal > 0) {
          q = q.gte('salary_max', parsedSal);
        }
        const parsedRate = Number.parseInt(minDayRate, 10);
        if (Number.isFinite(parsedRate) && parsedRate > 0) {
          q = q.gte('day_rate_max', parsedRate);
        }

        if (datePosted !== 'all') {
          const days = datePosted === '24h' ? 1 : datePosted === '7d' ? 7 : datePosted === '14d' ? 14 : 30;
          const cutoff = new Date(Date.now() - days * 86400000).toISOString();
          q = q.gte('posted_at', cutoff);
        }

        if (query.trim()) {
          const safeTerm = query.trim().replace(/[,%()]/g, ' ');
          q = q.or(`title.ilike.%${safeTerm}%,company.ilike.%${safeTerm}%,location.ilike.%${safeTerm}%,description.ilike.%${safeTerm}%`);
        }

        if (sortBy === 'relevance' && query.trim()) {
          q = q.order('is_featured', { ascending: false }).order('posted_at', { ascending: false });
        } else {
          q = q.order('is_featured', { ascending: false }).order('posted_at', { ascending: false });
        }

        const { data, count, error: dbErr } = await q.range(from, to);
        if (!cancelled) {
          if (dbErr) {
            setError(dbErr.message);
            setJobs([]);
            setTotalCount(0);
          } else {
            let result = (data as Job[]) || [];
            if (sortBy === 'relevance' && query.trim()) {
              const needle = query.trim().toLowerCase();
              result = [...result].sort((a, b) => {
                const aScore = a.title.toLowerCase().includes(needle) ? 2 : 0;
                const bScore = b.title.toLowerCase().includes(needle) ? 2 : 0;
                return bScore - aScore;
              });
            }
            setJobs(result);
            setTotalCount(count ?? result.length);
          }
          setLoading(false);
        }
      } catch {
        if (!cancelled) {
          setJobs([]);
          setTotalCount(0);
          setError('Unable to load UK Project Management roles right now.');
          setLoading(false);
        }
      }
    }

    loadJobs();
    return () => {
      cancelled = true;
    };
  }, [query, region, jobType, remoteType, sector, methodology, minSalary, minDayRate, datePosted, sourceId, sortBy, page]);

  function resetFilters() {
    setQuery('');
    setRegion('all');
    setJobType('all');
    setRemoteType('all');
    setSector('all');
    setMethodology('all');
    setMinSalary('');
    setMinDayRate('');
    setDatePosted('all');
    setSourceId('all');
    setSortBy('newest');
    setPage(1);
  }

  const hasFilters =
    query !== '' ||
    region !== 'all' ||
    jobType !== 'all' ||
    remoteType !== 'all' ||
    sector !== 'all' ||
    methodology !== 'all' ||
    minSalary !== '' ||
    minDayRate !== '' ||
    datePosted !== 'all' ||
    sourceId !== 'all';

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  return (
    <div className="space-y-6">
      {/* Primary Search & Filter Bar */}
      <div className="rounded-lg border border-blue-950 bg-blue-900 p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-blue-800" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search role, company, PRINCE2, Agile, GDS..."
              className="w-full rounded-md border border-blue-200 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-950 focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <select
              aria-label="Filter by UK region"
              value={region}
              onChange={(e) => {
                setRegion(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-950 focus:outline-none"
            >
              <option value="all">All UK Regions</option>
              {UK_REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 rounded-md bg-blue-950 p-1 md:col-span-4">
            {[
              { id: 'all', label: 'All' },
              { id: 'perm', label: 'Perm' },
              { id: 'contract', label: 'Contract' },
              { id: 'fixed-term', label: 'FTC' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setJobType(tab.id);
                  setPage(1);
                }}
                className={`flex-1 whitespace-nowrap rounded px-2 py-1.5 text-xs font-medium transition-colors ${
                  jobType === tab.id
                    ? 'bg-white text-blue-900 font-semibold shadow-xs'
                    : 'text-blue-200 hover:bg-blue-800 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={() => setShowMoreFilters((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-100 hover:text-white"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>{showMoreFilters ? 'Hide advanced filters' : 'More filters (Salary, Sector, Methodology, Source)'}</span>
          </button>

          <div className="flex items-center gap-3 text-xs text-blue-100">
            <span className="font-mono tabular-nums">{totalCount} roles</span>
            <select
              aria-label="Sort jobs"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'relevance')}
              className="rounded border border-blue-800 bg-blue-950 px-2.5 py-1 text-xs text-white focus:outline-none"
            >
              <option value="newest">Sort: Newest</option>
              <option value="relevance">Sort: Relevance</option>
            </select>
          </div>
        </div>

        {showMoreFilters && (
          <div className="grid grid-cols-1 gap-3 border-t border-blue-800 pt-3 sm:grid-cols-2 lg:grid-cols-4">
            <select
              aria-label="Remote working pattern"
              value={remoteType}
              onChange={(e) => {
                setRemoteType(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value="all">Any working pattern</option>
              <option value="onsite">Onsite</option>
              <option value="hybrid">Hybrid</option>
              <option value="remote">UK Remote</option>
            </select>

            <select
              aria-label="Filter by sector"
              value={sector}
              onChange={(e) => {
                setSector(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value="all">All UK sectors</option>
              {PM_SECTORS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by methodology"
              value={methodology}
              onChange={(e) => {
                setMethodology(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value="all">All methodologies</option>
              {PM_METHODOLOGIES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>

            <select
              aria-label="Date posted"
              value={datePosted}
              onChange={(e) => {
                setDatePosted(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value="all">Any date</option>
              <option value="24h">Last 24 hours</option>
              <option value="7d">Last 7 days</option>
              <option value="14d">Last 14 days</option>
              <option value="30d">Last 30 days</option>
            </select>

            <input
              type="number"
              min={0}
              step={5000}
              value={minSalary}
              onChange={(e) => {
                setMinSalary(e.target.value);
                setPage(1);
              }}
              placeholder="Min annual salary (£)"
              className="rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-900"
            />

            <input
              type="number"
              min={0}
              step={50}
              value={minDayRate}
              onChange={(e) => {
                setMinDayRate(e.target.value);
                setPage(1);
              }}
              placeholder="Min day rate (£/day)"
              className="rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-900"
            />

            <select
              aria-label="Filter by job source"
              value={sourceId}
              onChange={(e) => {
                setSourceId(e.target.value);
                setPage(1);
              }}
              className="rounded-md border border-blue-200 bg-white px-3 py-2 text-xs text-slate-900"
            >
              <option value="all">All job sources</option>
              {sources.map((src) => (
                <option key={src.id} value={src.id}>
                  {src.name}
                </option>
              ))}
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-md border border-blue-300 bg-white px-3 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
              >
                Clear all filters
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Results List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="h-28 rounded-lg border border-blue-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No live UK Project Management roles published yet"
          description={
            hasFilters
              ? 'No active roles match your current search filters. Try clearing your filters or broadening your UK region.'
              : 'Live roles will appear here as soon as job feeds are enabled or direct UK employers publish vacancies.'
          }
          action={
            hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-md bg-blue-900 px-4 py-2 text-xs font-medium text-white hover:bg-blue-950"
              >
                Reset filters
              </button>
            )
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="divide-y divide-blue-100 overflow-hidden rounded-lg border border-blue-200 bg-white">
            {jobs.map((job) => (
              <article
                key={job.id || job.slug}
                className="flex flex-col justify-between gap-4 p-5 transition-colors hover:bg-blue-50/40 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-blue-900">{job.company}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-blue-800" />
                      {job.location}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{job.remote_type}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatRelativeHours(job.posted_at)}</span>
                    {job.apply_method === 'on_platform' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-teal-700">Apply on PMJobsUK</span>
                      </>
                    )}
                  </div>

                  <h3 className="text-base font-semibold text-slate-900">
                    <Link to={`/jobs/${job.slug}`} className="hover:text-blue-900">
                      {job.title}
                    </Link>
                  </h3>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <span className="font-mono font-semibold text-blue-950 tabular-nums">
                      {formatJobCompensation(job)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{job.sector}</span>
                    {job.methodology_tags.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{job.methodology_tags.join(' / ')}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    to={`/jobs/${job.slug}`}
                    className="whitespace-nowrap rounded-md border border-blue-900 bg-white px-3.5 py-2 text-xs font-medium text-blue-900 transition-colors hover:bg-blue-900 hover:text-white"
                  >
                    View role
                  </Link>
                </div>
              </article>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-white px-4 py-3 text-xs">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded border border-blue-200 px-3 py-1.5 font-medium text-blue-900 hover:bg-blue-50 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </button>
              <span className="font-mono text-slate-600 tabular-nums">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded border border-blue-200 px-3 py-1.5 font-medium text-blue-900 hover:bg-blue-50 disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
