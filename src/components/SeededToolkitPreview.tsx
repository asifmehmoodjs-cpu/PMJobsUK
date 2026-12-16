import { useEffect, useState } from 'react';
import { Award, HelpCircle, PoundSterling } from 'lucide-react';

interface SalaryRow {
  role_title: string;
  seniority: string;
  region: string;
  sector: string;
  employment_type: 'perm' | 'contract';
  percentile_25: number;
  median: number;
  percentile_75: number;
  day_rate_min: number | null;
  day_rate_max: number | null;
}

interface CertRow {
  slug: string;
  name: string;
  provider: string;
  level: string;
  typical_cost_gbp: number | null;
  renewal_years: number | null;
  description: string;
}

interface QuestionRow {
  slug: string;
  question: string;
  category: string;
  methodology: string;
  competency: string;
  key_signals: string[];
}

export function SeededToolkitPreview() {
  const [subTab, setSubTab] = useState<'salaries' | 'certs' | 'interview'>('salaries');
  const [salaryData, setSalaryData] = useState<SalaryRow[]>([]);
  const [certifications, setCertifications] = useState<CertRow[]>([]);
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/toolkit/seed')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setSalaryData(data.salaryData || []);
        setCertifications(data.certifications || []);
        setQuestions(data.interviewQuestions || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <div className="h-64 rounded-lg border border-blue-200 bg-white animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-blue-700 p-1">
        <button
          type="button"
          onClick={() => setSubTab('salaries')}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
            subTab === 'salaries'
              ? 'bg-white text-blue-800 font-semibold shadow-xs'
              : 'text-blue-100 hover:bg-blue-600 hover:text-white'
          }`}
        >
          <PoundSterling className="h-3.5 w-3.5" />
          UK Salary & Day-Rate Seed
        </button>
        <button
          type="button"
          onClick={() => setSubTab('certs')}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
            subTab === 'certs'
              ? 'bg-white text-blue-800 font-semibold shadow-xs'
              : 'text-blue-100 hover:bg-blue-600 hover:text-white'
          }`}
        >
          <Award className="h-3.5 w-3.5" />
          UK PM Certifications
        </button>
        <button
          type="button"
          onClick={() => setSubTab('interview')}
          className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-medium transition-colors ${
            subTab === 'interview'
              ? 'bg-white text-blue-800 font-semibold shadow-xs'
              : 'text-blue-100 hover:bg-blue-600 hover:text-white'
          }`}
        >
          <HelpCircle className="h-3.5 w-3.5" />
          Interview Bank
        </button>
      </div>

      {subTab === 'salaries' && (
        <div className="overflow-hidden rounded-lg border border-blue-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-blue-800 bg-blue-700 text-xs font-semibold text-white">
                <tr>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Region</th>
                  <th className="px-5 py-3">Sector</th>
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3 text-right">25th %</th>
                  <th className="px-5 py-3 text-right">Median</th>
                  <th className="px-5 py-3 text-right">75th % / Day Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-blue-100">
                {salaryData.map((row, i) => (
                  <tr key={`${row.role_title}-${row.region}-${i}`} className="hover:bg-blue-50/50">
                    <td className="px-5 py-3 text-xs font-semibold text-slate-900">
                      {row.role_title} · <span className="font-normal text-slate-500">{row.seniority}</span>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-700">{row.region}</td>
                    <td className="px-5 py-3 text-xs text-slate-600">{row.sector}</td>
                    <td className="px-5 py-3 text-xs capitalize text-slate-700">{row.employment_type}</td>
                    <td className="px-5 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                      £{row.percentile_25.toLocaleString('en-GB')}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs font-semibold text-blue-800 tabular-nums">
                      £{row.median.toLocaleString('en-GB')}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {row.day_rate_min
                        ? `£${row.day_rate_min}–£${row.day_rate_max}/d`
                        : `£${row.percentile_75.toLocaleString('en-GB')}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'certs' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {certifications.map((cert) => (
            <div key={cert.slug} className="overflow-hidden rounded-lg border border-blue-200 bg-white">
              <div className="flex items-center justify-between gap-2 bg-blue-700 px-5 py-2.5 text-xs text-blue-100">
                <span className="font-medium text-white">{cert.provider}</span>
                <span className="font-mono tabular-nums">
                  {cert.typical_cost_gbp ? `~£${cert.typical_cost_gbp}` : 'Varies'} ·{' '}
                  {cert.renewal_years ? `Renew ${cert.renewal_years}y` : 'Lifetime'}
                </span>
              </div>
              <div className="p-5">
                <h3 className="text-sm font-semibold text-slate-900">{cert.name}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{cert.description}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {subTab === 'interview' && (
        <div className="divide-y divide-blue-100 overflow-hidden rounded-lg border border-blue-200 bg-white">
          <div className="bg-blue-700 px-5 py-3 text-xs font-semibold text-white">
            UK PM STAR Competency Questions
          </div>
          {questions.map((q) => (
            <div key={q.slug} className="p-5 hover:bg-blue-50/40">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-semibold text-blue-700">{q.category}</span>
                <span aria-hidden="true">·</span>
                <span>{q.methodology}</span>
                <span aria-hidden="true">·</span>
                <span>{q.competency}</span>
              </div>
              <p className="mt-1.5 text-sm font-semibold text-slate-900">{q.question}</p>
              <p className="mt-2 text-xs text-slate-600">
                Key signals: {q.key_signals.join(' · ')}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
