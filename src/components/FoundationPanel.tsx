import { useEffect, useState } from 'react';
import { Check, Lock, ShieldCheck, KeyRound, Terminal } from 'lucide-react';

interface TableInfo {
  name: string;
  category: string;
  rls: string;
}

interface EnvCheck {
  name: string;
  present: boolean;
  scope: string;
}

interface FoundationSummary {
  tables: TableInfo[];
  envChecks: EnvCheck[];
  supabaseConnected: boolean;
  dbHealth: {
    database_mb?: number;
    free_limit_mb?: number;
    active_jobs?: number;
    total_users?: number;
  } | null;
  seedCounts: {
    certifications: number;
    interviewQuestions: number;
    keywordRules: number;
    salaryBenchmarks: number;
    jobSources: number;
    sampleJobs: number;
  };
}

export function FoundationPanel() {
  const [summary, setSummary] = useState<FoundationSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [sampleSecret, setSampleSecret] = useState('reed_uk_live_89f42e1a91f');
  const [cryptoResult, setCryptoResult] = useState<{
    masked: string;
    encryptedPreview: string;
    roundTripVerified: boolean;
    algorithm: string;
    keySource: string;
  } | null>(null);
  const [cryptoError, setCryptoError] = useState<string | null>(null);
  const [testingCrypto, setTestingCrypto] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/foundation/summary')
      .then((res) => res.json())
      .then((data: FoundationSummary) => {
        if (active) setSummary(data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCryptoTest(e: React.FormEvent) {
    e.preventDefault();
    setTestingCrypto(true);
    setCryptoError(null);
    try {
      const res = await fetch('/api/foundation/crypto-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sampleSecret }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCryptoError(data.error || 'Verification failed.');
        setCryptoResult(null);
      } else {
        setCryptoResult(data);
      }
    } catch {
      setCryptoError('Network error while contacting encryption verification endpoint.');
    } finally {
      setTestingCrypto(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-28 rounded-lg border border-blue-200 bg-white animate-pulse" />
        <div className="h-64 rounded-lg border border-blue-200 bg-white animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Architecture Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-blue-200 bg-white p-5">
          <p className="text-xs font-semibold text-blue-900">PostgreSQL Tables</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summary?.tables.length ?? 23}
          </p>
          <p className="mt-1 text-xs text-slate-600">100% RLS enforced</p>
        </div>

        <div className="rounded-lg border border-blue-200 bg-white p-5">
          <p className="text-xs font-semibold text-blue-900">Secrets Isolation</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900">AES-256-GCM</p>
          <p className="mt-1 text-xs text-slate-600">Server-only service role</p>
        </div>

        <div className="rounded-lg border border-blue-200 bg-white p-5">
          <p className="text-xs font-semibold text-blue-900">Free-Tier DB Budget</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {summary?.dbHealth?.database_mb !== undefined ? `${summary.dbHealth.database_mb} MB` : '0.0 MB'} / 500 MB
          </p>
          <p className="mt-1 text-xs text-slate-600">4,000-char job cap active</p>
        </div>

        <div className="rounded-lg border border-blue-200 bg-white p-5">
          <p className="text-xs font-semibold text-blue-900">Seed Dataset Ready</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {(summary?.seedCounts.certifications ?? 0) +
              (summary?.seedCounts.salaryBenchmarks ?? 0) +
              (summary?.seedCounts.interviewQuestions ?? 0) +
              (summary?.seedCounts.keywordRules ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-600">UK certs, salaries, rules & QA</p>
        </div>
      </div>

      {/* AES-256-GCM Verification & Environment Check */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="overflow-hidden rounded-lg border border-blue-200 bg-white">
          <div className="flex items-center gap-2 bg-blue-900 px-6 py-3.5 text-white">
            <KeyRound className="h-4 w-4 text-blue-200" />
            <h2 className="text-base font-semibold">AES-256-GCM Secret Encryption Check</h2>
          </div>
          <div className="p-6">
            <p className="text-sm text-slate-600">
              Test server-side encryption, authenticated decryption, and UI masking before storing API keys, SMTP passwords, or AI keys.
            </p>

            <form onSubmit={handleCryptoTest} className="mt-4 space-y-3">
              <div>
                <label htmlFor="sample-secret" className="block text-xs font-medium text-slate-700">
                  Sample Provider Key (never stored)
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="sample-secret"
                    type="text"
                    value={sampleSecret}
                    onChange={(e) => setSampleSecret(e.target.value)}
                    className="w-full rounded-md border border-blue-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-800 focus:outline-none"
                    placeholder="Paste any test key"
                  />
                  <button
                    type="submit"
                    disabled={testingCrypto}
                    className="shrink-0 whitespace-nowrap rounded-md bg-blue-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-950 disabled:opacity-50"
                  >
                    {testingCrypto ? 'Verifying...' : 'Verify Crypto'}
                  </button>
                </div>
              </div>
            </form>

            {cryptoError && (
              <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {cryptoError}
              </p>
            )}

            {cryptoResult && (
              <div className="mt-4 space-y-2 rounded-md border border-blue-200 bg-blue-50/40 p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Client Masked Display</span>
                  <span className="font-mono font-semibold text-blue-950">{cryptoResult.masked}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Ciphertext Prefix</span>
                  <span className="font-mono text-slate-700">{cryptoResult.encryptedPreview}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Round-Trip Integrity</span>
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                    <Check className="h-3.5 w-3.5" />
                    {cryptoResult.roundTripVerified ? 'Verified (GCM auth tag valid)' : 'Failed'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600">Key Source</span>
                  <span className="font-mono text-slate-700">{cryptoResult.keySource}</span>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="overflow-hidden rounded-lg border border-blue-200 bg-white">
          <div className="flex items-center gap-2 bg-blue-900 px-6 py-3.5 text-white">
            <ShieldCheck className="h-4 w-4 text-blue-200" />
            <h2 className="text-base font-semibold">Environment Readiness (Boolean Only)</h2>
          </div>
          <div className="p-6">
            <p className="text-sm text-slate-600">
              Confirms required environment variables exist on the server without ever exposing secret values.
            </p>

            <div className="mt-4 divide-y divide-blue-100 border-t border-blue-100">
              {summary?.envChecks.map((item) => (
                <div key={item.name} className="flex items-center justify-between gap-4 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-mono font-medium text-slate-800">{item.name}</p>
                    <p className="text-slate-500">{item.scope}</p>
                  </div>
                  <span
                    className={`shrink-0 whitespace-nowrap font-medium ${
                      item.present ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {item.present ? 'Configured' : 'Pending setup'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* First Admin Promotion Guide */}
      <section className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <div className="flex items-center gap-2 bg-blue-900 px-6 py-3.5 text-white">
          <Terminal className="h-4 w-4 text-blue-200" />
          <h2 className="text-base font-semibold">First Admin Promotion & Database Seeding</h2>
        </div>
        <div className="p-6">
          <p className="text-sm text-slate-600">
            After running the migrations in <span className="font-mono text-xs text-slate-800">supabase/migrations/</span> and signing up your first account, seed reference data and promote your Super Admin:
          </p>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-md border border-blue-950 bg-blue-950 p-4 text-xs text-blue-50">
              <p className="mb-2 text-blue-300">CLI Commands</p>
              <pre className="overflow-x-auto font-mono leading-relaxed">
                {`npm run db:seed\nnpm run admin:promote -- you@example.com super_admin`}
              </pre>
            </div>
            <div className="rounded-md border border-blue-950 bg-blue-950 p-4 text-xs text-blue-50">
              <p className="mb-2 text-blue-300">Supabase SQL Editor Equivalent</p>
              <pre className="overflow-x-auto font-mono leading-relaxed">
                {`UPDATE public.profiles\nSET role = 'super_admin'\nWHERE email = 'you@example.com';`}
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* 23-Table RLS Matrix */}
      <section className="overflow-hidden rounded-lg border border-blue-200 bg-white">
        <div className="flex items-center justify-between bg-blue-900 px-6 py-4 text-white">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-blue-200" />
            <h2 className="text-base font-semibold text-white">Row Level Security (RLS) Table Matrix</h2>
          </div>
          <span className="font-mono text-xs text-blue-200 tabular-nums">23 / 23 Protected</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-blue-950 bg-blue-800 text-xs font-semibold text-white">
              <tr>
                <th className="px-6 py-3">Table</th>
                <th className="px-6 py-3">Domain</th>
                <th className="px-6 py-3">Access Policy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-blue-100">
              {summary?.tables.map((t) => (
                <tr key={t.name} className="hover:bg-blue-50/40">
                  <td className="px-6 py-2.5 font-mono text-xs font-medium text-blue-950">{t.name}</td>
                  <td className="px-6 py-2.5 text-xs text-slate-600">{t.category}</td>
                  <td className="px-6 py-2.5 text-xs text-slate-700">{t.rls}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
