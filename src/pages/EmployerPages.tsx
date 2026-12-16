import { Link } from 'react-router-dom';
import { Briefcase, Building2, UserCheck } from 'lucide-react';
import { PageMeta } from '../components/PageMeta';
import { EmptyState } from '../components/ui/EmptyState';
import { useAuth } from '../contexts/AuthContext';

export function EmployerRegisterPage() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-6 py-12">
      <PageMeta
        title="Employer Registration"
        description="Register your UK hiring organisation on PMJobsUK to post Project Management roles directly."
        canonicalPath="/employers/register"
      />
      <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <div className="bg-blue-900 px-8 py-5 text-white">
          <p className="text-xs font-medium text-blue-200">UK Employers & Consultancies</p>
          <h1 className="mt-1 text-xl font-bold text-white">Register an Employer Account</h1>
        </div>
        <div className="p-8 space-y-4">
          <EmptyState
            icon={Building2}
            title="Employer onboarding opens after schema & server setup"
            description="Once the Phase 1 database additions are applied and Phase 4 employer registration is enabled, you will be able to register with your work email, verify your company, and manage UK PM roles here."
            action={
              <Link
                to="/login"
                className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
              >
                Existing user sign in
              </Link>
            }
          />
        </div>
      </div>
    </main>
  );
}

export function EmployerOverviewPage() {
  const { employerMember } = useAuth();
  const employer = employerMember?.employers;

  return (
    <div className="space-y-6">
      <PageMeta title="Employer Portal" noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-5 text-white">
        <p className="text-xs font-medium text-blue-200">Employer Overview</p>
        <h1 className="mt-1 text-xl font-bold text-white">
          {employer?.name || 'Employer Workspace'}
        </h1>
        <p className="mt-1 text-xs text-blue-100">
          Free job quota: {employer?.jobs_posted_total ?? 0} of {employer?.free_job_quota ?? 3} used.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-blue-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Account Status</p>
          <p className="mt-1 text-lg font-bold capitalize text-blue-950">
            {employer?.status || 'pending'}
          </p>
        </div>
        <div className="rounded-lg border border-blue-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Remaining Free Quota</p>
          <p className="mt-1 font-mono text-lg font-bold text-blue-950 tabular-nums">
            {Math.max(0, (employer?.free_job_quota ?? 3) - (employer?.jobs_posted_total ?? 0))}
          </p>
        </div>
        <div className="rounded-lg border border-blue-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Talent Search</p>
          <p className="mt-1 text-sm font-semibold text-slate-700">
            {employer?.talent_access ? 'Enabled' : 'Coming soon'}
          </p>
        </div>
      </div>
    </div>
  );
}

export function EmployerSectionPage({ title, description }: { title: string; description: string }) {
  return (
    <div className="space-y-5">
      <PageMeta title={`${title} — Employer Portal`} noindex />
      <div className="rounded-lg bg-blue-900 px-6 py-4 text-white">
        <h1 className="text-xl font-bold text-white">{title}</h1>
        <p className="mt-1 text-xs text-blue-200">{description}</p>
      </div>
      <EmptyState
        icon={title.includes('Applicant') ? UserCheck : Briefcase}
        title={`${title} workspace ready`}
        description="Employer workflows for job management, pipeline kanban, and company settings will activate here in Phase 4."
      />
    </div>
  );
}
