import { useMemo, useState } from 'react';
import { AlertTriangle, Calculator, HelpCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import type { UkTaxRates } from '../../contexts/AuthContext';

function gbp(n: number): string {
  return `£${Math.round(n).toLocaleString('en-GB')}`;
}

function calcIncomeTaxAndEmployeeNi(grossPay: number, rates: UkTaxRates) {
  // Personal allowance tapers £1 per £2 above £100,000
  const taper = grossPay > 100000 ? Math.floor((grossPay - 100000) / 2) : 0;
  const pa = Math.max(0, rates.personal_allowance - taper);

  const taxable = Math.max(0, grossPay - pa);
  const basicBand = Math.max(0, rates.basic_rate_limit - rates.personal_allowance);
  const higherBand = Math.max(0, rates.higher_rate_limit - rates.basic_rate_limit);

  const basicTax = Math.min(taxable, basicBand) * rates.basic_rate;
  const higherTax = Math.min(Math.max(0, taxable - basicBand), higherBand) * rates.higher_rate;
  const addTax = Math.max(0, taxable - basicBand - higherBand) * rates.additional_rate;
  const incomeTax = basicTax + higherTax + addTax;

  // Class 1 Employee NI
  const niBandMain = Math.max(0, rates.basic_rate_limit - rates.personal_allowance);
  const niEligible = Math.max(0, grossPay - rates.personal_allowance);
  const ni =
    Math.min(niEligible, niBandMain) * rates.employee_ni_main +
    Math.max(0, niEligible - niBandMain) * rates.employee_ni_upper;

  return { incomeTax, ni, net: Math.max(0, grossPay - incomeTax - ni) };
}

export function DayRateCalculatorTool() {
  const { publicConfig } = useAuth();
  const rates = publicConfig.uk_tax_rates;

  const [dayRate, setDayRate] = useState(550);
  const [weeksPerYear, setWeeksPerYear] = useState(46);
  const [daysPerWeek, setDaysPerWeek] = useState(5);
  const [annualExpenses, setAnnualExpenses] = useState(2500);
  const [permSalary, setPermSalary] = useState(75000);

  const breakdown = useMemo(() => {
    const grossContract = Math.max(0, dayRate) * Math.max(1, weeksPerYear) * Math.max(1, daysPerWeek);

    // 1. Outside IR35 (Limited Company: optimal £12,570 salary + retained profits drawn as dividends)
    const directorSalary = Math.min(grossContract, rates.personal_allowance);
    const ltdProfitBeforeTax = Math.max(0, grossContract - directorSalary - Math.max(0, annualExpenses));
    const corpTaxRate = ltdProfitBeforeTax > 50000 ? 0.21 : rates.corp_tax_small;
    const corpTax = ltdProfitBeforeTax * corpTaxRate;
    const availableDividends = Math.max(0, ltdProfitBeforeTax - corpTax);

    const basicRemaining = Math.max(0, rates.basic_rate_limit - directorSalary);
    const divAfterAllowance = Math.max(0, availableDividends - rates.dividend_allowance);
    const divBasicTax = Math.min(divAfterAllowance, basicRemaining) * rates.dividend_basic;
    const divHigherTax = Math.max(0, divAfterAllowance - basicRemaining) * rates.dividend_higher;
    const dividendTax = divBasicTax + divHigherTax;
    const outsideNet = directorSalary + (availableDividends - dividendTax);

    // 2. Inside IR35 (Umbrella Company: employer NI + umbrella margin deducted from assignment rate)
    const umbrellaMargin = rates.umbrella_weekly_margin * weeksPerYear;
    const rateAfterMargin = Math.max(0, grossContract - umbrellaMargin);
    // Approximate gross pay after employer NI above threshold
    const deemedSalary = Math.max(
      0,
      (rateAfterMargin + rates.employer_ni_threshold * rates.employer_ni_rate) /
        (1 + rates.employer_ni_rate)
    );
    const employerNi = Math.max(0, deemedSalary - rates.employer_ni_threshold) * rates.employer_ni_rate;
    const insidePaye = calcIncomeTaxAndEmployeeNi(deemedSalary, rates);

    // 3. Equivalent Permanent PAYE
    const permCalc = calcIncomeTaxAndEmployeeNi(Math.max(0, permSalary), rates);

    return {
      grossContract,
      outside: {
        gross: grossContract,
        expenses: annualExpenses,
        corpTax,
        dividendTax,
        netAnnual: outsideNet,
        netMonthly: outsideNet / 12,
        takeHomePct: grossContract > 0 ? Math.round((outsideNet / grossContract) * 100) : 0,
      },
      inside: {
        gross: grossContract,
        umbrellaMargin,
        employerNi,
        incomeTaxAndNi: insidePaye.incomeTax + insidePaye.ni,
        netAnnual: insidePaye.net,
        netMonthly: insidePaye.net / 12,
        takeHomePct: grossContract > 0 ? Math.round((insidePaye.net / grossContract) * 100) : 0,
      },
      perm: {
        gross: permSalary,
        incomeTaxAndNi: permCalc.incomeTax + permCalc.ni,
        netAnnual: permCalc.net,
        netMonthly: permCalc.net / 12,
        takeHomePct: permSalary > 0 ? Math.round((permCalc.net / permSalary) * 100) : 0,
      },
    };
  }, [dayRate, weeksPerYear, daysPerWeek, annualExpenses, permSalary, rates]);

  return (
    <div className="space-y-6">
      {/* Inputs */}
      <div className="rounded-lg border border-blue-200 bg-white p-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-blue-950">
            <Calculator className="h-4 w-4 text-teal-700" />
            Contract Rate & Permanent Comparison Inputs
          </h2>
          <span className="font-mono text-[11px] text-slate-500">Tax basis: {rates.tax_year}</span>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700">
              Contract Day Rate: <span className="font-mono text-blue-900">{gbp(dayRate)}/day</span>
            </label>
            <input
              type="range"
              min={250}
              max={1200}
              step={25}
              value={dayRate}
              onChange={(e) => setDayRate(Number(e.target.value))}
              className="mt-2 w-full accent-blue-900"
            />
            <input
              type="number"
              min={100}
              max={3000}
              value={dayRate}
              onChange={(e) => setDayRate(Number(e.target.value) || 0)}
              className="mt-1.5 w-full rounded border border-blue-200 px-2.5 py-1.5 font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700">
              Billable Weeks / Year: <span className="font-mono text-blue-900">{weeksPerYear} wks</span>
            </label>
            <input
              type="range"
              min={30}
              max={50}
              step={1}
              value={weeksPerYear}
              onChange={(e) => setWeeksPerYear(Number(e.target.value))}
              className="mt-2 w-full accent-blue-900"
            />
            <div className="mt-1.5 flex items-center gap-2">
              <span className="text-slate-500">Days/wk:</span>
              <input
                type="number"
                min={1}
                max={7}
                value={daysPerWeek}
                onChange={(e) => setDaysPerWeek(Math.min(7, Math.max(1, Number(e.target.value) || 5)))}
                className="w-20 rounded border border-blue-200 px-2 py-1 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700">Ltd Annual Expenses (£)</label>
            <input
              type="number"
              min={0}
              max={50000}
              step={250}
              value={annualExpenses}
              onChange={(e) => setAnnualExpenses(Math.max(0, Number(e.target.value) || 0))}
              className="mt-2 w-full rounded border border-blue-200 px-3 py-2 font-mono"
            />
            <p className="mt-1 text-[11px] text-slate-500">Accountancy, insurance, software.</p>
          </div>

          <div>
            <label className="block font-semibold text-slate-700">Equivalent Perm Salary (£)</label>
            <input
              type="number"
              min={20000}
              max={300000}
              step={2500}
              value={permSalary}
              onChange={(e) => setPermSalary(Math.max(0, Number(e.target.value) || 0))}
              className="mt-2 w-full rounded border border-blue-200 px-3 py-2 font-mono"
            />
            <p className="mt-1 text-[11px] text-slate-500">Compare against salaried UK role.</p>
          </div>
        </div>
      </div>

      {/* Comparison Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Outside IR35 */}
        <div className="flex flex-col justify-between rounded-lg border border-teal-300 bg-white p-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-teal-700">Outside IR35 (Ltd Co)</p>
            <p className="mt-2 font-mono text-3xl font-bold text-blue-950 tabular-nums">
              {gbp(breakdown.outside.netAnnual)}
              <span className="text-xs font-normal text-slate-500"> / yr est.</span>
            </p>
            <p className="mt-1 font-mono text-sm font-semibold text-teal-800">
              {gbp(breakdown.outside.netMonthly)} / month · {breakdown.outside.takeHomePct}% retained
            </p>
            <dl className="mt-4 space-y-1.5 border-t border-blue-100 pt-3 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-600">Gross company billing</dt>
                <dd className="font-mono font-medium">{gbp(breakdown.outside.gross)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Allowable business expenses</dt>
                <dd className="font-mono text-slate-700">-{gbp(breakdown.outside.expenses)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Est. Corporation Tax</dt>
                <dd className="font-mono text-slate-700">-{gbp(breakdown.outside.corpTax)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Est. Dividend Tax</dt>
                <dd className="font-mono text-slate-700">-{gbp(breakdown.outside.dividendTax)}</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Inside IR35 */}
        <div className="flex flex-col justify-between rounded-lg border border-blue-200 bg-white p-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-blue-900">Inside IR35 (Umbrella)</p>
            <p className="mt-2 font-mono text-3xl font-bold text-blue-950 tabular-nums">
              {gbp(breakdown.inside.netAnnual)}
              <span className="text-xs font-normal text-slate-500"> / yr est.</span>
            </p>
            <p className="mt-1 font-mono text-sm font-semibold text-blue-900">
              {gbp(breakdown.inside.netMonthly)} / month · {breakdown.inside.takeHomePct}% retained
            </p>
            <dl className="mt-4 space-y-1.5 border-t border-blue-100 pt-3 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-600">Assignment billing</dt>
                <dd className="font-mono font-medium">{gbp(breakdown.inside.gross)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Umbrella margin</dt>
                <dd className="font-mono text-slate-700">-{gbp(breakdown.inside.umbrellaMargin)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Est. Employer NI</dt>
                <dd className="font-mono text-slate-700">-{gbp(breakdown.inside.employerNi)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Est. Income Tax & Employee NI</dt>
                <dd className="font-mono text-slate-700">-{gbp(breakdown.inside.incomeTaxAndNi)}</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Permanent Comparison */}
        <div className="flex flex-col justify-between rounded-lg border border-blue-200 bg-white p-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-700">Permanent PAYE</p>
            <p className="mt-2 font-mono text-3xl font-bold text-blue-950 tabular-nums">
              {gbp(breakdown.perm.netAnnual)}
              <span className="text-xs font-normal text-slate-500"> / yr est.</span>
            </p>
            <p className="mt-1 font-mono text-sm font-semibold text-slate-700">
              {gbp(breakdown.perm.netMonthly)} / month · {breakdown.perm.takeHomePct}% retained
            </p>
            <dl className="mt-4 space-y-1.5 border-t border-blue-100 pt-3 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-600">Base annual salary</dt>
                <dd className="font-mono font-medium">{gbp(breakdown.perm.gross)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Est. Income Tax & NI</dt>
                <dd className="font-mono text-slate-700">-{gbp(breakdown.perm.incomeTaxAndNi)}</dd>
              </div>
              <div className="pt-2 text-[11px] leading-relaxed text-slate-500">
                Excludes employer pension match, paid holiday (25–30 days), sick pay, and bonuses typically valued at 12–20% of salary.
              </div>
            </dl>
          </div>
        </div>
      </div>

      {/* IR35 Explainer + Disclaimer */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-blue-200 bg-white p-5">
          <h3 className="flex items-center gap-2 text-xs font-bold text-blue-950">
            <HelpCircle className="h-4 w-4 text-teal-700" />
            Understanding Inside vs Outside IR35 in UK PM Contracting
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            <strong>Outside IR35</strong> applies when you operate as a genuine independent consultancy (right of substitution, control over how deliverables are executed, milestone risk). You invoice through your own Limited Company.{' '}
            <strong>Inside IR35</strong> means HMRC off-payroll rules treat the engagement as deemed employment; Employer NI, Income Tax, and Employee NI are deducted at source via an umbrella company or agency payroll.
          </p>
        </div>

        <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-5">
          <h3 className="flex items-center gap-2 text-xs font-bold text-amber-950">
            <AlertTriangle className="h-4 w-4 text-amber-700" />
            Illustrative UK Tax Estimate Disclaimer
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-amber-900">
            All figures are <strong>estimates only</strong> based on configurable {rates.tax_year} England/Wales/NI thresholds without student loans, pension salary sacrifice, or Scottish tax bands. Always consult a qualified UK contractor accountant before signing an assignment or setting dividend drawings.
          </p>
        </div>
      </div>
    </div>
  );
}
