import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ArrowLeft, ArrowRight, Award, BarChart3, Calculator, MapPin } from 'lucide-react';
import { PageMeta } from '../components/PageMeta';
import { JobBoard } from '../components/JobBoard';
import { EmptyState } from '../components/ui/EmptyState';
import {
  getSiteUrl,
  getSupabaseBrowserClient,
  isSupabaseClientConfigured,
} from '../../lib/supabase/client';
import type { Certification, SalaryBenchmark } from '../../lib/supabase/types';

function slugToTitle(slug: string): string {
  const special: Record<string, string> = {
    'pmo': 'PMO',
    'uk': 'UK',
    'it': 'IT',
    'prince2': 'PRINCE2',
    'apm': 'APM',
    'pmp': 'PMP',
    'msp': 'MSP',
  };
  return slug
    .split('-')
    .filter(Boolean)
    .map((part) => special[part.toLowerCase()] || part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

const CITY_REGION_MAP: Record<string, { label: string; region: string; remoteType?: string }> = {
  london: { label: 'London', region: 'London' },
  manchester: { label: 'Manchester', region: 'North West' },
  liverpool: { label: 'Liverpool', region: 'North West' },
  birmingham: { label: 'Birmingham', region: 'West Midlands' },
  edinburgh: { label: 'Edinburgh', region: 'Scotland' },
  glasgow: { label: 'Glasgow', region: 'Scotland' },
  bristol: { label: 'Bristol', region: 'South West' },
  leeds: { label: 'Leeds', region: 'Yorkshire' },
  sheffield: { label: 'Sheffield', region: 'Yorkshire' },
  cardiff: { label: 'Cardiff', region: 'Wales' },
  belfast: { label: 'Belfast', region: 'Northern Ireland' },
  newcastle: { label: 'Newcastle', region: 'North East' },
  cambridge: { label: 'Cambridge', region: 'East of England' },
  reading: { label: 'Reading', region: 'South East' },
  'uk-remote': { label: 'UK Remote', region: 'all', remoteType: 'remote' },
  remote: { label: 'UK Remote', region: 'all', remoteType: 'remote' },
};

function resolveCityInfo(citySlug: string) {
  const key = citySlug.trim().toLowerCase();
  if (CITY_REGION_MAP[key]) return CITY_REGION_MAP[key];
  const label = slugToTitle(key);
  return { label, region: 'all' };
}

export function RoleCityJobsPage() {
  const { role = 'project-manager', city = 'london' } = useParams<{ role: string; city: string }>();
  const roleLabel = slugToTitle(role);
  const cityInfo = resolveCityInfo(city);
  const siteUrl = getSiteUrl();
  const canonicalPath = `/jobs/${encodeURIComponent(role.toLowerCase())}/${encodeURIComponent(city.toLowerCase())}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `${roleLabel} Jobs in ${cityInfo.label}`,
    description: `Live permanent and contract ${roleLabel} vacancies in ${cityInfo.label}, United Kingdom.`,
    url: `${siteUrl}${canonicalPath}`,
  };

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8 space-y-6">
      <PageMeta
        title={`${roleLabel} Jobs in ${cityInfo.label}`}
        description={`Browse active UK permanent and contract ${roleLabel} vacancies in ${cityInfo.label}. Filter by GBP salary, IR35 day rate, and working pattern.`}
        canonicalPath={canonicalPath}
      />
      <Helmet>
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      </Helmet>

      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500">
        <Link to="/" className="hover:text-blue-900">Home</Link>
        <span>/</span>
        <Link to="/jobs" className="hover:text-blue-900">UK PM Jobs</Link>
        <span>/</span>
        <span className="font-medium text-blue-950">{roleLabel} in {cityInfo.label}</span>
      </nav>

      <div className="rounded-lg bg-blue-900 px-6 py-6 text-white">
        <div className="flex items-center gap-2 text-xs font-medium text-blue-200">
          <MapPin className="h-3.5 w-3.5" />
          <span>United Kingdom · {cityInfo.label}</span>
        </div>
        <h1 className="mt-1.5 text-2xl font-bold text-white">
          {roleLabel} Jobs in {cityInfo.label}
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm text-blue-100">
          Live {roleLabel} openings across {cityInfo.label} — including permanent salaries (GBP) and Inside/Outside IR35 contracts.
        </p>
        <div className="mt-4 flex flex-wrap gap-3 text-xs">
          <Link
            to={`/project-manager-salary/${encodeURIComponent(city.toLowerCase())}`}
            className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-blue-950/60 px-3 py-1.5 font-semibold text-blue-100 hover:bg-blue-950"
          >
            <BarChart3 className="h-3.5 w-3.5 text-teal-400" />
            {cityInfo.label} PM Salary Guide
          </Link>
          <Link
            to="/tools/day-rate-calculator"
            className="inline-flex items-center gap-1.5 rounded-md border border-blue-700 bg-blue-950/60 px-3 py-1.5 font-semibold text-blue-100 hover:bg-blue-950"
          >
            <Calculator className="h-3.5 w-3.5 text-teal-400" />
            IR35 Day Rate Calculator
          </Link>
        </div>
      </div>

      <JobBoard
        initialQuery={roleLabel}
        initialRegion={cityInfo.region}
        initialRemoteType={cityInfo.remoteType || 'all'}
      />
    </main>
  );
}

export function CitySalaryPage() {
  const { city = 'london' } = useParams<{ city: string }>();
  const cityInfo = resolveCityInfo(city);
  const canonicalPath = `/project-manager-salary/${encodeURIComponent(city.toLowerCase())}`;

  const [rows, setRows] = useState<SalaryBenchmark[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseClientConfigured()) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('salary_data')
      .select('*')
      .order('seniority', { ascending: true })
      .then(({ data }) => {
        if (cancelled) return;
        const all = (data as SalaryBenchmark[]) || [];
        const targetRegion = cityInfo.region !== 'all' ? cityInfo.region.toLowerCase() : cityInfo.label.toLowerCase();
        const cityMatches = all.filter(
          (r) =>
            r.region.toLowerCase().includes(targetRegion) ||
            r.region.toLowerCase().includes(cityInfo.label.toLowerCase())
        );
        setRows(cityMatches.length > 0 ? cityMatches : all);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cityInfo.label, cityInfo.region]);

  const stats = useMemo(() => {
    if (rows.length === 0) return null;
    const median = Math.round(rows.reduce((s, r) => s + r.median, 0) / rows.length);
    const p25 = Math.round(rows.reduce((s, r) => s + r.percentile_25, 0) / rows.length);
    const p75 = Math.round(rows.reduce((s, r) => s + r.percentile_75, 0) / rows.length);
    return { p25, median, p75 };
  }, [rows]);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8 space-y-6">
      <PageMeta
        title={`Project Manager Salary in ${cityInfo.label} (UK GBP Guide)`}
        description={`Indicative ${cityInfo.label} Project Manager and Programme Manager salaries in GBP, P25–P75 percentiles, and typical UK contractor day rates.`}
        canonicalPath={canonicalPath}
      />

      <Link to="/tools/salary-checker" className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-900 hover:underline">
        <ArrowLeft className="h-3.5 w-3.5" />
        Interactive UK Salary Checker
      </Link>

      <div className="rounded-lg bg-blue-900 px-6 py-6 text-white">
        <p className="text-xs font-medium text-blue-200">UK Market Compensation Guide</p>
        <h1 className="mt-1 text-2xl font-bold text-white">
          Project Manager Salary & Day Rates — {cityInfo.label}
        </h1>
        <p className="mt-1.5 text-sm text-blue-100">
          Benchmarking permanent base pay and contract day rates across {cityInfo.label} and surrounding UK regions.
        </p>
      </div>

      {loading ? (
        <div className="h-48 animate-pulse rounded-lg border border-blue-200 bg-white" />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title={`No benchmarks seeded for ${cityInfo.label}`}
          description="Use the interactive Salary Checker or browse live UK PM roles to see current advertised packages."
        />
      ) : (
        <>
          {stats && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-lg border border-blue-200 bg-white p-5">
                <p className="text-xs text-slate-500">Lower Quartile (P25)</p>
                <p className="mt-1 font-mono text-2xl font-bold text-blue-950">£{stats.p25.toLocaleString('en-GB')}</p>
              </div>
              <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-5">
                <p className="text-xs font-semibold text-teal-800">{cityInfo.label} Benchmark Median</p>
                <p className="mt-1 font-mono text-2xl font-bold text-teal-900">£{stats.median.toLocaleString('en-GB')}</p>
              </div>
              <div className="rounded-lg border border-blue-200 bg-white p-5">
                <p className="text-xs text-slate-500">Upper Quartile (P75)</p>
                <p className="mt-1 font-mono text-2xl font-bold text-blue-950">£{stats.p75.toLocaleString('en-GB')}</p>
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-blue-900 text-white">
                  <tr>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Seniority</th>
                    <th className="px-4 py-3">Region</th>
                    <th className="px-4 py-3">Sector</th>
                    <th className="px-4 py-3 text-right">Median (GBP)</th>
                    <th className="px-4 py-3 text-right">Day Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-blue-100">
                  {rows.map((r) => (
                    <tr key={r.id} className="hover:bg-blue-50/40">
                      <td className="px-4 py-3 font-semibold text-blue-950">{r.role_title}</td>
                      <td className="px-4 py-3">{r.seniority}</td>
                      <td className="px-4 py-3">{r.region}</td>
                      <td className="px-4 py-3">{r.sector}</td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-teal-800">
                        £{r.median.toLocaleString('en-GB')}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-700">
                        {r.day_rate_min && r.day_rate_max ? `£${r.day_rate_min}–£${r.day_rate_max}/d` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              to={`/jobs/project-manager/${encodeURIComponent(city.toLowerCase())}`}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
            >
              Browse Project Manager Jobs in {cityInfo.label}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              to="/tools/day-rate-calculator"
              className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-white px-4 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-50"
            >
              Estimate Take-Home Pay (IR35)
            </Link>
          </div>
        </>
      )}
    </main>
  );
}

export function CertificationDetailSeoPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const [cert, setCert] = useState<Certification | null>(null);
  const [nextCert, setNextCert] = useState<Certification | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug || !isSupabaseClientConfigured()) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('certifications')
      .select('*')
      .eq('slug', slug.toLowerCase())
      .eq('is_active', true)
      .maybeSingle()
      .then(async ({ data }) => {
        if (cancelled) return;
        const found = (data as Certification | null) || null;
        setCert(found);
        if (found?.recommended_next_slug) {
          const { data: nextData } = await supabase
            .from('certifications')
            .select('*')
            .eq('slug', found.recommended_next_slug)
            .eq('is_active', true)
            .maybeSingle();
          if (!cancelled) setNextCert((nextData as Certification | null) || null);
        } else {
          setNextCert(null);
        }
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <div className="h-56 animate-pulse rounded-lg border border-blue-200 bg-white" />
      </main>
    );
  }

  if (!cert) {
    return (
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-14">
        <PageMeta title="Certification Guide Not Found" noindex />
        <EmptyState
          icon={Award}
          title="Certification guide not found"
          description="Explore all UK Project Management qualifications in our Certification Explorer."
          action={
            <Link
              to="/tools/certification-explorer"
              className="rounded-md bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-950"
            >
              Open Certification Explorer
            </Link>
          }
        />
      </main>
    );
  }

  const canonicalPath = `/pm-certifications/${encodeURIComponent(cert.slug)}`;
  const siteUrl = getSiteUrl();
  const credentialJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'EducationalOccupationalCredential',
    name: cert.name,
    description: cert.description,
    credentialCategory: cert.level,
    recognizedBy: {
      '@type': 'Organization',
      name: cert.provider,
    },
    url: `${siteUrl}${canonicalPath}`,
  };

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8 space-y-6">
      <PageMeta
        title={`${cert.name} (${cert.provider}) — UK PM Certification Guide`}
        description={cert.description.slice(0, 155)}
        canonicalPath={canonicalPath}
      />
      <Helmet>
        <script type="application/ld+json">{JSON.stringify(credentialJsonLd)}</script>
      </Helmet>

      <Link
        to="/tools/certification-explorer"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-900 hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All UK PM Certifications
      </Link>

      <div className="rounded-lg bg-blue-900 px-6 py-6 text-white">
        <p className="text-xs font-medium text-blue-200">
          {cert.provider} · {cert.category} · {cert.level}
        </p>
        <h1 className="mt-1 text-2xl font-bold text-white">{cert.name}</h1>
        <p className="mt-2 max-w-3xl text-sm text-blue-100">{cert.description}</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-blue-200 bg-white p-5">
          <p className="text-xs text-slate-500">Typical UK Exam & Training Cost</p>
          <p className="mt-1 font-mono text-2xl font-bold text-blue-950">
            {cert.typical_cost_gbp ? `£${cert.typical_cost_gbp.toLocaleString('en-GB')}` : 'Varies by provider'}
          </p>
        </div>
        <div className="rounded-lg border border-blue-200 bg-white p-5">
          <p className="text-xs text-slate-500">Renewal / Recertification</p>
          <p className="mt-1 font-mono text-xl font-bold text-blue-950">
            {cert.renewal_years ? `Every ${cert.renewal_years} years` : 'Lifetime / CPD points'}
          </p>
        </div>
        <div className="rounded-lg border border-blue-200 bg-white p-5 flex flex-col justify-between">
          <p className="text-xs text-slate-500">Recommended Progression</p>
          {nextCert ? (
            <Link
              to={`/pm-certifications/${encodeURIComponent(nextCert.slug)}`}
              className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-teal-700 hover:underline"
            >
              <span>{nextCert.name}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          ) : (
            <Link
              to="/dashboard/tools/certifications"
              className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-blue-900 hover:underline"
            >
              <span>Track expiry in dashboard</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>

      <section className="space-y-4">
        <h2 className="text-base font-bold text-blue-950">Live UK Jobs Mentioning {cert.name}</h2>
        <JobBoard initialQuery={cert.name.split(' ')[0]} />
      </section>
    </main>
  );
}
