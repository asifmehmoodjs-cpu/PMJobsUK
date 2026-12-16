import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import {
  ArrowLeft,
  Bookmark,
  Building2,
  Calendar,
  ExternalLink,
  Flag,
  MapPin,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { PageMeta } from '../components/PageMeta';
import { EmptyState } from '../components/ui/EmptyState';
import { FormField } from '../components/ui/FormField';
import { Modal } from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';
import { formatJobCompensation } from '../components/JobBoard';
import {
  callEdgeFunction,
  getSiteUrl,
  getSupabaseBrowserClient,
  isSupabaseClientConfigured,
} from '../../lib/supabase/client';
import type { Employer, Job } from '../../lib/supabase/types';

interface JobDetailRecord extends Job {
  job_sources?: {
    name: string;
    slug: string;
    attribution_url: string;
    logo_url: string;
  } | null;
  employers?: Partial<Employer> | null;
}

const REPORT_REASONS = [
  { value: 'non_uk', label: 'Not a UK role' },
  { value: 'expired', label: 'Role has expired / closed' },
  { value: 'spam', label: 'Spam or misleading listing' },
  { value: 'inaccurate_salary', label: 'Inaccurate salary / day rate' },
  { value: 'duplicate', label: 'Duplicate listing' },
  { value: 'other', label: 'Other issue' },
] as const;

export function JobDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [job, setJob] = useState<JobDetailRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSaved, setIsSaved] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<string>('expired');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [applyModalOpen, setApplyModalOpen] = useState(false);

  useEffect(() => {
    if (!slug || !isSupabaseClientConfigured()) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    const supabase = getSupabaseBrowserClient();

    supabase
      .from('jobs')
      .select(
        '*, job_sources(name, slug, attribution_url, logo_url), employers(id, name, slug, website, logo_url, description, industry, size_band, location)'
      )
      .eq('slug', slug)
      .eq('is_active', true)
      .eq('posting_status', 'published')
      .maybeSingle()
      .then(async ({ data }) => {
        if (cancelled) return;
        const found = (data as unknown as JobDetailRecord) || null;
        setJob(found);
        setLoading(false);

        if (found && user) {
          const { data: savedRow } = await supabase
            .from('saved_jobs')
            .select('id')
            .eq('user_id', user.id)
            .eq('job_id', found.id)
            .maybeSingle();
          if (!cancelled) setIsSaved(Boolean(savedRow));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [slug, user]);

  async function handleToggleSave() {
    if (!user) {
      navigate('/login', { state: { from: `/jobs/${slug}` } });
      return;
    }
    if (!job) return;
    const supabase = getSupabaseBrowserClient();

    if (isSaved) {
      await supabase.from('saved_jobs').delete().eq('user_id', user.id).eq('job_id', job.id);
      setIsSaved(false);
      showToast('Removed from Saved Jobs.', 'info');
    } else {
      const { error } = await supabase.from('saved_jobs').insert({ user_id: user.id, job_id: job.id });
      if (error) {
        showToast(error.message, 'error');
      } else {
        setIsSaved(true);
        showToast('Job saved to your dashboard.', 'success');
      }
    }
  }

  async function handleSubmitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      navigate('/login', { state: { from: `/jobs/${slug}` } });
      return;
    }
    if (!job) return;
    setSubmittingReport(true);
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.from('reported_jobs').insert({
      job_id: job.id,
      reporter_user_id: user.id,
      reason: reportReason,
      details: reportDetails.trim(),
    });
    setSubmittingReport(false);
    if (error) {
      showToast(error.message, 'error');
      return;
    }
    setReportOpen(false);
    setReportDetails('');
    showToast('Thank you — our moderation team will review this listing.', 'success');
  }

  function handleTrackExternalClick() {
    if (!job) return;
    void callEdgeFunction('track-apply-click', {
      method: 'POST',
      body: { jobId: job.id },
      skipAuth: !user,
    });
  }

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
        <div className="h-64 rounded-lg border border-blue-200 bg-white animate-pulse" />
      </main>
    );
  }

  if (!job) {
    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-14">
        <PageMeta title="Job Not Found" noindex />
        <EmptyState
          icon={MapPin}
          title="Job listing unavailable"
          description="This UK Project Management vacancy has expired, closed, or could not be found."
          action={
            <Link
              to="/jobs"
              className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
            >
              Browse active UK PM jobs
            </Link>
          }
        />
      </main>
    );
  }

  const isOnPlatform = job.apply_method === 'on_platform';
  const safeExternalUrl = job.apply_url?.startsWith('https://') ? job.apply_url : null;

  const jobPostingJsonLd = {
    '@context': 'https://schema.org/',
    '@type': 'JobPosting',
    title: job.title,
    description: job.description,
    datePosted: job.posted_at,
    validThrough: job.application_deadline || job.expires_at,
    employmentType: job.job_type === 'contract' ? 'CONTRACTOR' : 'FULL_TIME',
    hiringOrganization: {
      '@type': 'Organization',
      name: job.employers?.name || job.company,
      sameAs: job.employers?.website || undefined,
    },
    jobLocationType: job.remote_type === 'remote' ? 'TELECOMMUTE' : undefined,
    jobLocation: {
      '@type': 'Place',
      address: {
        '@type': 'PostalAddress',
        addressLocality: job.location,
        addressRegion: job.region,
        addressCountry: 'GB',
      },
    },
    baseSalary:
      job.salary_min || job.day_rate_min
        ? {
            '@type': 'MonetaryAmount',
            currency: 'GBP',
            value: {
              '@type': 'QuantitativeValue',
              minValue: job.salary_min || job.day_rate_min,
              maxValue: job.salary_max || job.day_rate_max || undefined,
              unitText: job.job_type === 'contract' && job.day_rate_min ? 'DAY' : 'YEAR',
            },
          }
        : undefined,
    url: `${getSiteUrl()}/jobs/${job.slug}`,
  };

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8 space-y-6">
      <PageMeta
        title={`${job.title} — ${job.company}`}
        description={job.description.slice(0, 155)}
        canonicalPath={`/jobs/${job.slug}`}
      />
      <Helmet>
        <script type="application/ld+json">{JSON.stringify(jobPostingJsonLd)}</script>
      </Helmet>

      <Link
        to="/jobs"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-900 hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to UK PM jobs
      </Link>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main Job Details */}
        <article className="lg:col-span-2 overflow-hidden rounded-lg border border-blue-200 bg-white">
          <div className="bg-blue-900 px-6 py-6 text-white">
            <p className="text-xs font-medium text-blue-200">
              {job.employers?.name || job.company} · {job.region}
            </p>
            <h1 className="mt-1.5 text-2xl font-bold text-white">{job.title}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-blue-100">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                {job.location}
              </span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{job.remote_type}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{job.job_type}</span>
              {job.application_deadline && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    Closes {new Date(job.application_deadline).toLocaleDateString('en-GB')}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="p-6 space-y-6">
            <div className="grid grid-cols-2 gap-4 rounded-lg border border-blue-100 bg-blue-50/40 p-4 text-xs sm:grid-cols-3">
              <div>
                <p className="text-slate-500">Compensation</p>
                <p className="mt-1 font-mono font-semibold text-blue-950 tabular-nums">
                  {formatJobCompensation(job)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Sector</p>
                <p className="mt-1 font-medium text-slate-900">{job.sector}</p>
              </div>
              <div>
                <p className="text-slate-500">Methodologies</p>
                <p className="mt-1 font-medium text-slate-900">
                  {job.methodology_tags.join(', ') || 'General PM'}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-blue-950">Role Specification</h2>
              <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {job.description}
              </p>
            </div>
          </div>
        </article>

        {/* Action & Attribution Sidebar */}
        <aside className="space-y-5">
          <div className="rounded-lg border border-blue-200 bg-white p-5 space-y-3">
            {isOnPlatform ? (
              <button
                type="button"
                onClick={() => {
                  if (!user) {
                    navigate('/login', { state: { from: `/jobs/${slug}` } });
                    return;
                  }
                  setApplyModalOpen(true);
                }}
                className="w-full rounded-md bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-950"
              >
                Apply on PMJobsUK
              </button>
            ) : safeExternalUrl ? (
              <a
                href={safeExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleTrackExternalClick}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-950"
              >
                <span>Apply on source</span>
                <ExternalLink className="h-4 w-4" />
              </a>
            ) : (
              <p className="text-xs text-red-700">External apply link is unavailable.</p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleToggleSave}
                className={`inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors ${
                  isSaved
                    ? 'border-teal-600 bg-teal-50 text-teal-800'
                    : 'border-blue-200 text-blue-900 hover:bg-blue-50'
                }`}
              >
                <Bookmark className="h-3.5 w-3.5" />
                <span>{isSaved ? 'Saved' : 'Save job'}</span>
              </button>

              <button
                type="button"
                onClick={() => setReportOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-blue-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-blue-50"
              >
                <Flag className="h-3.5 w-3.5" />
                <span>Report</span>
              </button>
            </div>
          </div>

          {job.employers ? (
            <div className="rounded-lg border border-blue-200 bg-white p-5 space-y-2">
              <div className="flex items-center gap-2.5">
                {job.employers.logo_url ? (
                  <img
                    src={job.employers.logo_url}
                    alt={job.employers.name || job.company}
                    className="h-10 w-10 rounded border border-blue-100 object-contain"
                  />
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded border border-blue-100 bg-blue-50 text-blue-900">
                    <Building2 className="h-5 w-5" />
                  </div>
                )}
                <div>
                  <p className="text-xs font-semibold text-blue-950">{job.employers.name}</p>
                  <p className="text-xs text-slate-500">
                    {job.employers.industry || 'UK Employer'} · {job.employers.size_band || 'Verified'}
                  </p>
                </div>
              </div>
              {job.employers.description && (
                <p className="text-xs leading-relaxed text-slate-600">{job.employers.description}</p>
              )}
              {job.employers.website && job.employers.website.startsWith('https://') && (
                <a
                  href={job.employers.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block text-xs font-medium text-blue-900 hover:underline"
                >
                  Visit employer website
                </a>
              )}
            </div>
          ) : job.job_sources ? (
            <div className="rounded-lg border border-blue-200 bg-white p-5 space-y-2">
              <p className="text-xs font-semibold text-blue-950">Source Attribution</p>
              <div className="flex items-center gap-2.5">
                {job.job_sources.logo_url && (
                  <img
                    src={job.job_sources.logo_url}
                    alt={job.job_sources.name}
                    className="h-6 max-w-20 object-contain"
                  />
                )}
                <span className="text-xs text-slate-700">Indexed from {job.job_sources.name}</span>
              </div>
              {job.job_sources.attribution_url?.startsWith('https://') && (
                <a
                  href={job.job_sources.attribution_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block text-xs font-medium text-blue-900 hover:underline"
                >
                  {job.job_sources.name}
                </a>
              )}
            </div>
          ) : null}
        </aside>
      </div>

      {/* Report Modal */}
      <Modal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        title="Report Job Listing"
        subtitle={job.title}
      >
        <form onSubmit={handleSubmitReport} className="space-y-4">
          <FormField label="Reason" htmlFor="report-reason" required>
            <select
              id="report-reason"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
            >
              {REPORT_REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </FormField>

          <FormField label="Additional details (optional)" htmlFor="report-details">
            <textarea
              id="report-details"
              rows={3}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              className="w-full rounded-md border border-blue-200 px-3 py-2 text-xs text-slate-900"
              placeholder="Explain why this listing should be reviewed..."
            />
          </FormField>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReportOpen(false)}
              className="rounded-md border border-blue-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-blue-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingReport}
              className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950 disabled:opacity-60"
            >
              {submittingReport ? 'Submitting...' : 'Submit report'}
            </button>
          </div>
        </form>
      </Modal>

      {/* On-platform Apply Modal placeholder until P3 apply-to-job */}
      <Modal
        open={applyModalOpen}
        onClose={() => setApplyModalOpen(false)}
        title={`Apply to ${job.employers?.name || job.company}`}
        subtitle={job.title}
      >
        <p className="text-xs leading-relaxed text-slate-600">
          On-platform CV selection, screening questions, and explicit employer sharing consent will activate in Phase 3 alongside the CV Manager pipeline.
        </p>
      </Modal>
    </main>
  );
}
