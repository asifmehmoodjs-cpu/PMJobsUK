import { useEffect, useState } from 'react';
import { ExternalLink, MapPin, Search, X } from 'lucide-react';

interface JobPreview {
  title: string;
  slug: string;
  company: string;
  location: string;
  region: string;
  remote_type: 'onsite' | 'hybrid' | 'remote';
  job_type: 'perm' | 'contract' | 'temp' | 'fixed-term';
  salary_min: number | null;
  salary_max: number | null;
  day_rate_min: number | null;
  day_rate_max: number | null;
  ir35_status: string;
  sector: string;
  methodology_tags: string[];
  description: string;
  apply_url: string;
  is_featured: boolean;
  posted_at: string;
}

function formatCompensation(job: JobPreview): string {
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

export function JobBoardPreview() {
  const [jobs, setJobs] = useState<JobPreview[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('all');
  const [jobType, setJobType] = useState('all');
  const [selectedJob, setSelectedJob] = useState<JobPreview | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (region !== 'all') params.set('region', region);
    if (jobType !== 'all') params.set('jobType', jobType);

    setLoading(true);
    fetch(`/api/jobs?${params.toString()}`, { signal: controller.signal })
      .then((res) => res.json())
      .then((data) => {
        setJobs(data.jobs || []);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setJobs([]);
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [query, region, jobType]);

  return (
    <div className="space-y-6">
      {/* Search & Filter Bar */}
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search role, company, PRINCE2, Agile, GDS..."
              className="w-full rounded-md border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="md:col-span-4">
            <select
              aria-label="Filter by UK region"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
            >
              <option value="all">All UK Regions</option>
              <option value="London">London</option>
              <option value="North West">North West</option>
              <option value="South West">South West</option>
              <option value="Scotland">Scotland</option>
              <option value="UK Remote">UK Remote</option>
            </select>
          </div>

          <div className="flex items-center gap-1 rounded-md bg-slate-100 p-1 md:col-span-3">
            {[
              { id: 'all', label: 'All' },
              { id: 'perm', label: 'Perm' },
              { id: 'contract', label: 'Contract' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setJobType(tab.id)}
                className={`flex-1 whitespace-nowrap rounded px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  jobType === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Results List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="h-28 rounded-lg border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-10 text-center">
          <p className="text-sm font-medium text-slate-900">No UK Project Management roles match your filters.</p>
          <p className="mt-1 text-xs text-slate-600">Try clearing the region or switching between Permanent and Contract.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setRegion('all');
              setJobType('all');
            }}
            className="mt-4 rounded-md border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
          {jobs.map((job) => (
            <article
              key={job.slug}
              className="flex flex-col justify-between gap-4 p-5 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-medium text-slate-700">{job.company}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3 text-slate-400" />
                    {job.location}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{job.remote_type}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{formatRelativeHours(job.posted_at)}</span>
                </div>

                <h3 className="text-base font-semibold text-slate-900">
                  <button
                    type="button"
                    onClick={() => setSelectedJob(job)}
                    className="text-left hover:text-teal-700 focus:outline-none"
                  >
                    {job.title}
                  </button>
                </h3>

                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatCompensation(job)}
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
                <button
                  type="button"
                  onClick={() => setSelectedJob(job)}
                  className="whitespace-nowrap rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  View role
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Job Detail Drawer */}
      {selectedJob && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-end bg-slate-950/40"
          onClick={() => setSelectedJob(null)}
        >
          <div
            className="h-full w-full max-w-xl overflow-y-auto bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-medium text-teal-700">
                  {selectedJob.company} · {selectedJob.region}
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900">{selectedJob.title}</h2>
              </div>
              <button
                type="button"
                aria-label="Close role details"
                onClick={() => setSelectedJob(null)}
                className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
              <div>
                <p className="text-slate-500">Compensation</p>
                <p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                  {formatCompensation(selectedJob)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Location & Working Pattern</p>
                <p className="mt-1 font-medium text-slate-900 capitalize">
                  {selectedJob.location} · {selectedJob.remote_type}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Sector</p>
                <p className="mt-1 font-medium text-slate-900">{selectedJob.sector}</p>
              </div>
              <div>
                <p className="text-slate-500">Frameworks</p>
                <p className="mt-1 font-medium text-slate-900">
                  {selectedJob.methodology_tags.join(', ') || 'General PM'}
                </p>
              </div>
            </div>

            <div className="mt-6 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Role Overview</h3>
              <p className="text-sm leading-relaxed text-slate-700">{selectedJob.description}</p>
            </div>

            <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-5">
              <p className="text-xs text-slate-500">UK-only verified listing · Step 1 seed preview</p>
              <a
                href={selectedJob.apply_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800"
              >
                Apply on source
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
