import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, FileText, Wrench } from 'lucide-react';
import { JobBoard } from '../components/JobBoard';
import { PageMeta } from '../components/PageMeta';
import { EmptyState } from '../components/ui/EmptyState';
import { getSupabaseBrowserClient, isSupabaseClientConfigured } from '../../lib/supabase/client';
import type { ToolRegistryItem } from '../../lib/supabase/types';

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

export function ToolsHubPage() {
  const [tools, setTools] = useState<ToolRegistryItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseClientConfigured()) {
      setLoading(false);
      return;
    }
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('tools')
      .select('*')
      .eq('is_enabled', true)
      .in('audience', ['public', 'both'])
      .order('sort_order', { ascending: true })
      .then(({ data }) => {
        setTools((data as ToolRegistryItem[]) || []);
        setLoading(false);
      });
  }, []);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
      <PageMeta
        title="Free UK PM Career Tools"
        description="Salary checker, UK day-rate and IR35 calculator, and PM certification explorer."
        canonicalPath="/tools"
      />
      <div className="mb-8 rounded-lg bg-blue-900 px-6 py-6 text-white">
        <p className="text-xs font-medium text-blue-200">Career Resources</p>
        <h1 className="mt-1 text-2xl font-bold text-white">UK PM Career Toolkit</h1>
        <p className="mt-1.5 text-sm text-blue-100">
          Practical UK salary benchmarks, IR35 day-rate estimates, and certification guides.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-36 rounded-lg border border-blue-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : tools.length === 0 ? (
        <EmptyState
          icon={Wrench}
          title="Career tools will appear here once enabled"
          description="Public tools from the tools registry are displayed here once schema additions are applied."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {tools.map((tool) => (
            <Link
              key={tool.id}
              to={tool.route_path || `/tools/${tool.slug}`}
              className="rounded-lg border border-blue-200 bg-white p-6 transition-colors hover:border-blue-900"
            >
              <h2 className="text-base font-semibold text-blue-950">{tool.name}</h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">{tool.description}</p>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}

export function BlogIndexPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
      <PageMeta
        title="UK PM Career Blog"
        description="Guidance on UK project delivery, PRINCE2, APM ChPP, IR35 contracting, and PMO leadership."
        canonicalPath="/blog"
      />
      <div className="mb-8 rounded-lg bg-blue-900 px-6 py-6 text-white">
        <p className="text-xs font-medium text-blue-200">Editorial</p>
        <h1 className="mt-1 text-2xl font-bold text-white">PMJobsUK Career Blog</h1>
      </div>
      <EmptyState
        icon={FileText}
        title="No published articles yet"
        description="UK Project Management guides, interview insights, and contracting articles published from the CMS will appear here."
      />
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
