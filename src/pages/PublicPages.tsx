import { Link } from 'react-router-dom';
import { Briefcase } from 'lucide-react';
import { JobBoard } from '../components/JobBoard';
import { PageMeta } from '../components/PageMeta';
import { EmptyState } from '../components/ui/EmptyState';

export function HomePage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
      <PageMeta
        title="PMJobsUK — UK Project Management Jobs & Career Toolkit"
        canonicalPath="/"
      />
      <div className="mb-8 rounded-lg bg-blue-900 px-6 py-7 text-white">
        <p className="text-xs font-medium text-blue-200">
          United Kingdom · Project, Programme & Delivery Management
        </p>
        <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl text-balance">
          UK Project Management roles, built for delivery leaders.
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-blue-100">
          Search permanent and contract UK openings across London, Manchester, Bristol, Edinburgh, and remote UK teams.
        </p>
      </div>
      <JobBoard />
    </main>
  );
}

export function JobsPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
      <PageMeta
        title="UK Project Management Jobs"
        description="Browse active permanent and contract Project Manager, Programme Manager, PMO, and Delivery Manager jobs across the UK."
        canonicalPath="/jobs"
      />
      <div className="mb-6 rounded-lg bg-blue-900 px-6 py-6 text-white">
        <p className="text-xs font-medium text-blue-200">Live UK Listings</p>
        <h1 className="mt-1 text-2xl font-bold text-white">UK Project Management Jobs</h1>
      </div>
      <JobBoard />
    </main>
  );
}

export function NotFoundPage() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-16">
      <PageMeta title="Page Not Found" noindex />
      <EmptyState
        icon={Briefcase}
        title="Page not found"
        description="The page you requested could not be found on PMJobsUK."
        action={
          <Link
            to="/jobs"
            className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
          >
            Browse UK PM Jobs
          </Link>
        }
      />
    </main>
  );
}
