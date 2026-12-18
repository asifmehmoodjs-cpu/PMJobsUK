import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Award, Search } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState';
import { getSupabaseBrowserClient, isSupabaseClientConfigured } from '../../../lib/supabase/client';
import type { Certification } from '../../../lib/supabase/types';

export function CertificationExplorerTool() {
  const [certs, setCerts] = useState<Certification[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseClientConfigured()) {
      setLoading(false);
      return;
    }
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('certifications')
      .select('*')
      .eq('is_active', true)
      .order('category', { ascending: true })
      .order('name', { ascending: true })
      .then(({ data }) => {
        setCerts((data as Certification[]) || []);
        setLoading(false);
      });
  }, []);

  const categories = useMemo(
    () => ['all', ...Array.from(new Set(certs.map((c) => c.category))).sort()],
    [certs]
  );

  const bySlug = useMemo(
    () =>
      certs.reduce<Record<string, Certification>>((acc, c) => {
        acc[c.slug] = c;
        return acc;
      }, {}),
    [certs]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return certs.filter((c) => {
      if (category !== 'all' && c.category !== category) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.provider.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
      );
    });
  }, [certs, category, search]);

  if (loading) {
    return <div className="h-64 animate-pulse rounded-lg border border-blue-200 bg-white" />;
  }

  if (certs.length === 0) {
    return (
      <EmptyState
        icon={Award}
        title="No certifications loaded"
        description="Active UK Project Management certifications from the database appear here."
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Filter bar */}
      <div className="flex flex-col justify-between gap-3 rounded-lg border border-blue-200 bg-white p-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-md border px-3 py-1.5 text-xs font-semibold ${
                category === cat
                  ? 'border-blue-900 bg-blue-900 text-white'
                  : 'border-blue-200 bg-white text-blue-900 hover:bg-blue-50'
              }`}
            >
              {cat === 'all' ? 'All credentials' : cat}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search PRINCE2, APM, MSP..."
            className="w-full rounded-md border border-blue-200 py-2 pr-3 pl-8 text-xs"
          />
        </div>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((cert) => {
          const nextCert = cert.recommended_next_slug ? bySlug[cert.recommended_next_slug] : null;
          const isHighlighted = selectedSlug === cert.slug;
          return (
            <div
              key={cert.id}
              id={`cert-${cert.slug}`}
              className={`flex flex-col justify-between rounded-lg border p-5 transition-colors ${
                isHighlighted
                  ? 'border-teal-600 bg-teal-50/30'
                  : 'border-blue-200 bg-white'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                  <span className="text-teal-700">{cert.provider}</span>
                  <span className="text-slate-500">{cert.level}</span>
                </div>
                <h3 className="mt-1.5 text-sm font-bold text-blue-950">{cert.name}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{cert.description}</p>
              </div>

              <div className="mt-4 space-y-2.5 border-t border-blue-100 pt-3 text-xs">
                <div className="flex items-center justify-between text-[11px] text-slate-600">
                  <span>
                    Est. UK cost:{' '}
                    <strong className="font-mono text-blue-950">
                      {cert.typical_cost_gbp ? `£${cert.typical_cost_gbp.toLocaleString('en-GB')}` : 'Varies'}
                    </strong>
                  </span>
                  <span>
                    Renewal:{' '}
                    <strong className="text-blue-950">
                      {cert.renewal_years ? `Every ${cert.renewal_years} yrs` : 'Lifetime / CPD'}
                    </strong>
                  </span>
                </div>

                {nextCert && (
                  <button
                    type="button"
                    onClick={() => {
                      setCategory('all');
                      setSearch('');
                      setSelectedSlug(nextCert.slug);
                      document.getElementById(`cert-${nextCert.slug}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }}
                    className="flex w-full items-center justify-between rounded border border-blue-200 bg-blue-50/50 px-3 py-1.5 text-left text-[11px] font-semibold text-blue-900 hover:bg-blue-100"
                  >
                    <span>Next step: {nextCert.name}</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                  </button>
                )}

                <Link
                  to={`/pm-certifications/${encodeURIComponent(cert.slug)}`}
                  className="inline-block text-[11px] font-semibold text-teal-700 hover:underline"
                >
                  View guide & matching UK jobs →
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
