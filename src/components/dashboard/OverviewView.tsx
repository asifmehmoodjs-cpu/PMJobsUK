import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Bookmark, Briefcase, CheckCircle2, Eye, EyeOff, FileText, Kanban } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { PageMeta } from '../PageMeta';
import { StatusBadge } from '../ui/StatusBadge';
import { EmptyState } from '../ui/EmptyState';
import { formatJobCompensation } from '../JobBoard';
import { callEdgeFunction, getSupabaseBrowserClient } from '../../../lib/supabase/client';
import type { CandidateRecord, CvRecord, Job, JobApplicationRecord } from '../../../lib/supabase/types';

interface DashboardDataPayload {
  candidate: CandidateRecord | null;
  cvs: CvRecord[];
  jobApplications: JobApplicationRecord[];
}

export function OverviewView() {
  const { user, profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [candidate, setCandidate] = useState<CandidateRecord | null>(null);
  const [cvs, setCvs] = useState<CvRecord[]>([]);
  const [applications, setApplications] = useState<JobApplicationRecord[]>([]);
  const [savedCount, setSavedCount] = useState(0);
  const [matchingJobs, setMatchingJobs] = useState<Job[]>([]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const supabase = getSupabaseBrowserClient();

    Promise.all([
      callEdgeFunction<DashboardDataPayload>('candidate-api', {
        method: 'POST',
        body: { action: 'get_dashboard_data' },
      }),
      supabase.from('saved_jobs').select('id', { count: 'exact', head: true }).eq('user_id', user.id),
      supabase
        .from('jobs')
        .select('*')
        .eq('is_active', true)
        .eq('posting_status', 'published')
        .order('posted_at', { ascending: false })
        .limit(6),
    ]).then(([dashRes, savedRes, jobsRes]) => {
      if (cancelled) return;
      if (dashRes.data) {
        setCandidate(dashRes.data.candidate);
        setCvs(dashRes.data.cvs || []);
        setApplications(dashRes.data.jobApplications || []);
      }
      setSavedCount(savedRes.count ?? 0);
      setMatchingJobs((jobsRes.data as Job[]) || []);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [user]);

  const checklist = [
    { label: 'Full name & PM title', done: Boolean((candidate?.full_name || profile?.full_name) && (candidate?.current_title || profile?.current_title)) },
    { label: 'UK location & work preference', done: Boolean(candidate?.location || profile?.location) },
    { label: 'Methodologies & sectors', done: Boolean((profile?.methodologies?.length ?? 0) > 0 && (profile?.sectors?.length ?? 0) > 0) },
    { label: 'Uploaded PDF or DOCX CV', done: cvs.length > 0 },
    { label: 'Target salary or day rate', done: Boolean(candidate?.salary_expectation || candidate?.day_rate_expectation || profile?.target_salary_min || profile?.target_day_rate_min) },
  ];
  const completedCount = checklist.filter((c) => c.done).length;
  const completenessPct = Math.round((completedCount / checklist.length) * 100);

  return (
    <div className="space-y-6">
      <PageMeta title="Candidate Overview — PMJobsUK" noindex />

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg bg-blue-900 px-6 py-5 text-white">
        <div>
          <h1 className="text-xl font-bold text-white">
            Welcome back, {candidate?.full_name || profile?.full_name || 'PM Candidate'}
          </h1>
          <p className="mt-1 text-xs text-blue-100">
            {candidate?.current_title || profile?.current_title || 'UK Project Management Professional'} ·{' '}
            {candidate?.location || profile?.location || 'United Kingdom'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/dashboard/cv"
            className="rounded-md bg-white px-3.5 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
          >
            {cvs.length > 0 ? 'Manage CVs' : 'Upload CV'}
          </Link>
          <Link
            to="/dashboard/jobs"
            className="rounded-md border border-blue-400 bg-blue-950/60 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-950"
          >
            Browse UK jobs
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-lg border border-blue-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>On-Platform Apps</span>
            <Kanban className="h-4 w-4 text-blue-900" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-blue-950 tabular-nums">
            {applications.filter((a) => a.status !== 'withdrawn').length}
          </p>
        </div>
        <div className="rounded-lg border border-blue-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Saved Jobs</span>
            <Bookmark className="h-4 w-4 text-blue-900" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-blue-950 tabular-nums">{savedCount}</p>
        </div>
        <div className="rounded-lg border border-blue-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Stored CVs</span>
            <FileText className="h-4 w-4 text-blue-900" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-blue-950 tabular-nums">{cvs.length}</p>
        </div>
        <div className="rounded-lg border border-blue-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span>Employer Visibility</span>
            {candidate?.visible_to_employers ? (
              <Eye className="h-4 w-4 text-teal-700" />
            ) : (
              <EyeOff className="h-4 w-4 text-slate-500" />
            )}
          </div>
          <p className="mt-2 text-sm font-semibold text-blue-950">
            {candidate?.visible_to_employers ? 'Opted in' : 'Hidden (default)'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Profile Completeness */}
        <section className="rounded-lg border border-blue-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-blue-950">Profile Completeness</h2>
            <span className="font-mono text-xs font-bold text-teal-700">{completenessPct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-blue-100">
            <div
              className="h-full bg-teal-600 transition-all"
              style={{ width: `${completenessPct}%` }}
            />
          </div>
          <ul className="space-y-2">
            {checklist.map((item) => (
              <li key={item.label} className="flex items-center gap-2 text-xs">
                <CheckCircle2
                  className={`h-4 w-4 shrink-0 ${
                    item.done ? 'text-teal-600' : 'text-slate-300'
                  }`}
                />
                <span className={item.done ? 'text-slate-700' : 'text-slate-500 font-medium'}>
                  {item.label}
                </span>
              </li>
            ))}
          </ul>
          <Link
            to="/dashboard/profile"
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-900 hover:underline"
          >
            Update profile details <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </section>

        {/* Recent Applications */}
        <section className="lg:col-span-2 rounded-lg border border-blue-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-blue-100 bg-blue-50/40 px-5 py-3">
            <h2 className="text-sm font-bold text-blue-950">Recent On-Platform Applications</h2>
            <Link to="/dashboard/applications" className="text-xs font-medium text-blue-900 hover:underline">
              Open tracker
            </Link>
          </div>
          {loading ? (
            <div className="p-6 text-xs text-slate-500">Loading applications...</div>
          ) : applications.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Briefcase}
                title="No direct applications yet"
                description="Roles marked 'Apply on PMJobsUK' let you submit your CV directly and track employer updates here."
              />
            </div>
          ) : (
            <div className="divide-y divide-blue-100">
              {applications.slice(0, 5).map((app) => (
                <div key={app.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
                  <div className="min-w-0">
                    <Link
                      to={app.jobs?.slug ? `/jobs/${app.jobs.slug}` : '/dashboard/applications'}
                      className="truncate text-sm font-semibold text-blue-950 hover:underline"
                    >
                      {app.jobs?.title || 'PM Vacancy'}
                    </Link>
                    <p className="text-xs text-slate-600">
                      {app.jobs?.employers?.name || app.jobs?.company} · Applied{' '}
                      {new Date(app.created_at).toLocaleDateString('en-GB')}
                    </p>
                  </div>
                  <StatusBadge
                    label={app.status}
                    tone={
                      app.status === 'offer' || app.status === 'hired'
                        ? 'success'
                        : app.status === 'rejected' || app.status === 'withdrawn'
                        ? 'danger'
                        : app.status === 'shortlisted' || app.status === 'interview'
                        ? 'info'
                        : 'neutral'
                    }
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Latest UK PM Roles */}
      <section className="rounded-lg border border-blue-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-blue-100 bg-blue-50/40 px-5 py-3">
          <h2 className="text-sm font-bold text-blue-950">Latest UK Project Management Opportunities</h2>
          <Link to="/dashboard/jobs" className="text-xs font-medium text-blue-900 hover:underline">
            Filter all jobs
          </Link>
        </div>
        {loading ? (
          <div className="p-6 text-xs text-slate-500">Loading matching UK PM roles...</div>
        ) : matchingJobs.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={Briefcase}
              title="No active UK jobs indexed yet"
              description="Once job sources or approved UK employers publish roles, matching opportunities will appear here."
            />
          </div>
        ) : (
          <div className="divide-y divide-blue-100">
            {matchingJobs.map((job) => (
              <div key={job.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 hover:bg-blue-50/30">
                <div className="min-w-0">
                  <Link to={`/jobs/${job.slug}`} className="text-sm font-semibold text-blue-950 hover:underline">
                    {job.title}
                  </Link>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {job.company} · {job.location} ({job.region}) · <span className="capitalize">{job.job_type}</span>
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs font-semibold text-blue-900">
                    {formatJobCompensation(job)}
                  </span>
                  <Link
                    to={`/jobs/${job.slug}`}
                    className="rounded-md bg-blue-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-950"
                  >
                    View role
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
