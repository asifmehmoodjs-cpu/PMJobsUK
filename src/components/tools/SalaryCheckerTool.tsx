import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Info, PoundSterling } from 'lucide-react';
import { EmptyState } from '../ui/EmptyState';
import { getSupabaseBrowserClient, isSupabaseClientConfigured } from '../../../lib/supabase/client';
import type { SalaryBenchmark } from '../../../lib/supabase/types';

function formatGbp(val: number): string {
  return `£${Math.round(val).toLocaleString('en-GB')}`;
}

export function SalaryCheckerTool() {
  const [rows, setRows] = useState<SalaryBenchmark[]>([]);
  const [loading, setLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState('all');
  const [seniorityFilter, setSeniorityFilter] = useState('all');
  const [regionFilter, setRegionFilter] = useState('all');
  const [sectorFilter, setSectorFilter] = useState('all');
  const [empType, setEmpType] = useState<'all' | 'perm' | 'contract'>('all');

  useEffect(() => {
    if (!isSupabaseClientConfigured()) {
      setLoading(false);
      return;
    }
    const supabase = getSupabaseBrowserClient();
    supabase
      .from('salary_data')
      .select('*')
      .order('role_title', { ascending: true })
      .then(({ data }) => {
        setRows((data as SalaryBenchmark[]) || []);
        setLoading(false);
      });
  }, []);

  const options = useMemo(() => {
    const roles = Array.from(new Set(rows.map((r) => r.role_title))).sort();
    const seniorities = Array.from(new Set(rows.map((r) => r.seniority)));
    const regions = Array.from(new Set(rows.map((r) => r.region))).sort();
    const sectors = Array.from(new Set(rows.map((r) => r.sector))).sort();
    return { roles, seniorities, regions, sectors };
  }, [rows]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (roleFilter !== 'all' && r.role_title !== roleFilter) return false;
      if (seniorityFilter !== 'all' && r.seniority !== seniorityFilter) return false;
      if (regionFilter !== 'all' && r.region !== regionFilter) return false;
      if (sectorFilter !== 'all' && r.sector !== sectorFilter) return false;
      if (empType !== 'all' && r.employment_type !== empType) return false;
      return true;
    });
  }, [rows, roleFilter, seniorityFilter, regionFilter, sectorFilter, empType]);

  const summary = useMemo(() => {
    if (filtered.length === 0) return null;
    const p25 = filtered.reduce((s, r) => s + r.percentile_25, 0) / filtered.length;
    const median = filtered.reduce((s, r) => s + r.median, 0) / filtered.length;
    const p75 = filtered.reduce((s, r) => s + r.percentile_75, 0) / filtered.length;
    const sample = filtered.reduce((s, r) => s + r.sample_size, 0);
    const rateRows = filtered.filter((r) => r.day_rate_min || r.day_rate_max);
    const avgMinRate = rateRows.length
      ? rateRows.reduce((s, r) => s + (r.day_rate_min || 0), 0) / rateRows.length
      : null;
    const avgMaxRate = rateRows.length
      ? rateRows.reduce((s, r) => s + (r.day_rate_max || 0), 0) / rateRows.length
      : null;
    return { p25, median, p75, sample, avgMinRate, avgMaxRate };
  }, [filtered]);

  if (loading) {
    return <div className="h-64 animate-pulse rounded-lg border border-blue-200 bg-white" />;
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={BarChart3}
        title="No salary benchmarks loaded yet"
        description="Seed UK PM salary benchmarks in salary_data to enable interactive regional and sector comparisons."
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-blue-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600">Role</label>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="mt-1 w-full rounded-md border border-blue-200 bg-white px-2.5 py-2 text-xs text-slate-900"
          >
            <option value="all">All PM roles</option>
            {options.roles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600">Seniority</label>
          <select
            value={seniorityFilter}
            onChange={(e) => setSeniorityFilter(e.target.value)}
            className="mt-1 w-full rounded-md border border-blue-200 bg-white px-2.5 py-2 text-xs text-slate-900"
          >
            <option value="all">All levels</option>
            {options.seniorities.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600">UK Region</label>
          <select
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="mt-1 w-full rounded-md border border-blue-200 bg-white px-2.5 py-2 text-xs text-slate-900"
          >
            <option value="all">All UK regions</option>
            {options.regions.map((reg) => (
              <option key={reg} value={reg}>
                {reg}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600">Sector</label>
          <select
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            className="mt-1 w-full rounded-md border border-blue-200 bg-white px-2.5 py-2 text-xs text-slate-900"
          >
            <option value="all">All sectors</option>
            {options.sectors.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600">Engagement</label>
          <select
            value={empType}
            onChange={(e) => setEmpType(e.target.value as 'all' | 'perm' | 'contract')}
            className="mt-1 w-full rounded-md border border-blue-200 bg-white px-2.5 py-2 text-xs text-slate-900"
          >
            <option value="all">Perm & Contract</option>
            <option value="perm">Permanent (Annual)</option>
            <option value="contract">Contract (Annualised / Day Rate)</option>
          </select>
        </div>
      </div>

      {/* Summary KPIs */}
      {summary ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-blue-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Lower Quartile (P25)</p>
            <p className="mt-1 font-mono text-2xl font-bold text-blue-950 tabular-nums">
              {formatGbp(summary.p25)}
            </p>
          </div>
          <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-5">
            <p className="text-xs font-semibold text-teal-800">UK Market Median</p>
            <p className="mt-1 font-mono text-2xl font-bold text-teal-900 tabular-nums">
              {formatGbp(summary.median)}
            </p>
          </div>
          <div className="rounded-lg border border-blue-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Upper Quartile (P75)</p>
            <p className="mt-1 font-mono text-2xl font-bold text-blue-950 tabular-nums">
              {formatGbp(summary.p75)}
            </p>
          </div>
          <div className="rounded-lg border border-blue-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">Typical Day Rate</p>
            <p className="mt-1 font-mono text-xl font-bold text-blue-950 tabular-nums">
              {summary.avgMinRate && summary.avgMaxRate
                ? `${formatGbp(summary.avgMinRate)}–${formatGbp(summary.avgMaxRate)}`
                : 'Perm Focus'}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">Sample size: {summary.sample} datapoints</p>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-blue-200 bg-white p-6 text-center text-xs text-slate-600">
          No benchmarks match that exact filter combination. Try broadening the region or sector filter.
        </div>
      )}

      {/* Detailed table */}
      {filtered.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 px-5 py-3.5">
            <h2 className="text-sm font-bold text-blue-950">Matching UK Benchmark Breakdown</h2>
            <Link
              to={`/jobs${roleFilter !== 'all' ? `?q=${encodeURIComponent(roleFilter)}` : ''}`}
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              Browse live {roleFilter === 'all' ? 'UK PM' : roleFilter} jobs →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-blue-900 text-white">
                <tr>
                  <th className="px-4 py-3 font-semibold">Role</th>
                  <th className="px-4 py-3 font-semibold">Seniority</th>
                  <th className="px-4 py-3 font-semibold">Region</th>
                  <th className="px-4 py-3 font-semibold">Sector</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 text-right font-semibold">P25 – P75 (Median)</th>
                  <th className="px-4 py-3 text-right font-semibold">Day Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-blue-100">
                {filtered.map((r) => (
                  <tr key={r.id} className="hover:bg-blue-50/40">
                    <td className="px-4 py-3 font-semibold text-blue-950">{r.role_title}</td>
                    <td className="px-4 py-3 text-slate-700">{r.seniority}</td>
                    <td className="px-4 py-3 text-slate-700">{r.region}</td>
                    <td className="px-4 py-3 text-slate-700">{r.sector}</td>
                    <td className="px-4 py-3 capitalize text-slate-600">{r.employment_type}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-800 tabular-nums">
                      {formatGbp(r.percentile_25)} – {formatGbp(r.percentile_75)}{' '}
                      <span className="font-bold text-teal-800">({formatGbp(r.median)})</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                      {r.day_rate_min && r.day_rate_max
                        ? `${formatGbp(r.day_rate_min)}–${formatGbp(r.day_rate_max)}/d`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Indicative Data Note */}
      <div className="flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50/40 p-4 text-xs text-slate-700">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-900" />
        <p>
          <strong>Indicative UK benchmark data:</strong> Ranges combine UK market benchmarks across permanent
          base salaries (GBP) and contract equivalents. Actual packages vary with security clearance (SC/DV),
          bonus structure, pension contribution, and IR35 determination.{' '}
          <Link to="/tools/day-rate-calculator" className="font-semibold text-teal-700 hover:underline">
            <PoundSterling className="mr-0.5 inline h-3 w-3" />
            Compare Inside vs Outside IR35 take-home
          </Link>
        </p>
      </div>
    </div>
  );
}
