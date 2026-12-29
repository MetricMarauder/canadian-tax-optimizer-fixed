'use client';

import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Link from '@/components/SiteLink';
import { estimateCppPension, planSavings, type SavingsPlan } from '@/lib/tax/savingsPlanner';
import { PROVINCES, SUPPORTED_YEARS, getConfig, type ProvinceCode } from '@/lib/tax/config';

function toNumber(v: string): number {
  const cleaned = v.replace(/[$,%\s]/g, '');
  if (cleaned === '') return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

const money = (n: number) => `$${Math.round(n).toLocaleString('en-CA')}`;
const pct = (r: number) => `${(r * 100).toFixed(1)}%`;

const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20';

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-slate-800">{label}</span>
      {hint && <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>}
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

function TextInput({
  value,
  onChange,
  prefix,
  suffix,
  placeholder = '0',
}: {
  value: string;
  onChange: (v: string) => void;
  prefix?: string;
  suffix?: string;
  placeholder?: string;
}) {
  return (
    <div className="relative">
      {prefix && <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">{prefix}</span>}
      <input
        className={`${inputClass} ${prefix ? 'pl-7' : ''} ${suffix ? 'pr-14' : ''}`}
        inputMode="decimal"
        type="text"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {suffix && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-400">{suffix}</span>}
    </div>
  );
}

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-5">
        <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

type Form = {
  province: ProvinceCode;
  year: number;
  age: string;
  employmentIncome: string;
  yearlySavings: string;
  rrspRoom: string;
  retirementAge: string;
  withdrawalYears: string;
  realReturn: string;
  otherRetirementIncome: string;
  cppPension: string;
  includeOas: boolean;
};

const INITIAL: Form = {
  province: 'ON',
  year: 2026,
  age: '',
  employmentIncome: '',
  yearlySavings: '',
  rrspRoom: '',
  retirementAge: '65',
  withdrawalYears: '25',
  realReturn: '4',
  otherRetirementIncome: '',
  cppPension: '',
  includeOas: true,
};

function headlineFor(plan: SavingsPlan): string {
  const r = plan.recommended;
  if (r.rrspPerYear === 0 && r.tfsaPerYear === 0) return 'Nothing to place yet';
  if (r.rrspPerYear === 0) return `Put all ${money(r.tfsaPerYear)} a year in your TFSA`;
  if (r.tfsaPerYear < 1) return `Put ${money(r.rrspPerYear)} a year in your RRSP`;
  return `Put ${money(r.rrspPerYear)} a year in your RRSP and ${money(r.tfsaPerYear)} in your TFSA`;
}

function Results({ plan, retirementAge }: { plan: SavingsPlan; retirementAge: number }) {
  const r = plan.recommended;
  const b = plan.baseline;
  const best = r.afterTaxIncome;
  const strategies = [
    ['Recommended split', plan.recommended],
    ['All in the TFSA', plan.allTfsa],
    ['RRSP up to your room, rest in the TFSA', plan.maxRrsp],
  ] as const;
  const totalBefore = b.cpp + b.oas + b.other + r.rrspWithdrawal + r.tfsaWithdrawal;
  const totalTax = b.taxOnBaseline + r.taxOnWithdrawal;
  const rows: [string, number][] = [
    [b.cppEstimated ? 'CPP (estimated)' : 'CPP', b.cpp],
    ['OAS', b.oas],
    ['Workplace pension and other income', b.other],
    ['RRSP withdrawals', r.rrspWithdrawal],
    ['TFSA withdrawals', r.tfsaWithdrawal],
  ];

  return (
    <section className="grid gap-5">
      <div className="rounded-2xl bg-emerald-700 p-6 text-white shadow-sm">
        <p className="text-sm opacity-90">Every year from now until {retirementAge}</p>
        <h2 className="mt-1 text-2xl font-bold">{headlineFor(plan)}</h2>
        {r.rrspPerYear + r.tfsaPerYear > 0 && (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Stat label="Refund and benefits from the RRSP, each year" value={money(r.refundPerYear)} />
            <Stat label={`Saved by ${retirementAge}, RRSP and TFSA`} value={money(r.rrspBalance + r.tfsaBalance)} />
            <Stat label="After-tax income a year from your savings in retirement" value={money(r.afterTaxIncome)} />
          </div>
        )}
      </div>

      {r.rrspPerYear + r.tfsaPerYear > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h3 className="text-base font-semibold text-slate-900">Your retirement income with this plan</h3>
          <p className="mt-1 text-sm text-slate-600">
            Each year of retirement, in today’s dollars. Withdrawals are spread evenly while the rest keeps growing.
          </p>
          <table className="mt-3 w-full text-sm">
            <tbody>
              {rows
                .filter(([, v]) => v > 0)
                .map(([label, v]) => (
                  <tr key={label} className="border-t border-slate-100 first:border-t-0">
                    <td className="py-2 text-slate-800">{label}</td>
                    <td className="py-2 text-right tabular-nums">{money(v)}</td>
                  </tr>
                ))}
              <tr className="border-t border-slate-200">
                <td className="py-2 text-slate-800">Tax and OAS clawback</td>
                <td className="py-2 text-right tabular-nums">−{money(totalTax)}</td>
              </tr>
              <tr className="border-t border-slate-200 font-semibold">
                <td className="py-2 text-slate-900">After tax</td>
                <td className="py-2 text-right tabular-nums">{money(totalBefore - totalTax)}</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-3 text-sm text-slate-600">
            Each RRSP dollar gets back {pct(plan.rateNow)} now and pays about {pct(plan.rateLater)} when it comes out on
            top of your other retirement income.
          </p>
        </div>
      )}

      {r.rrspPerYear + r.tfsaPerYear > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h3 className="text-base font-semibold text-slate-900">How the choices compare</h3>
          <p className="mt-1 text-sm text-slate-600">
            Extra after-tax income a year in retirement from your savings, in today’s dollars.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500">
                  <th className="py-1.5 font-medium">Plan</th>
                  <th className="py-1.5 text-right font-medium">RRSP / TFSA a year</th>
                  <th className="py-1.5 text-right font-medium">Income a year</th>
                  <th className="py-1.5 text-right font-medium" />
                </tr>
              </thead>
              <tbody>
                {strategies.map(([label, s]) => (
                  <tr key={label} className="border-t border-slate-100">
                    <td className="py-2 text-slate-800">{label}</td>
                    <td className="py-2 text-right tabular-nums text-slate-600">
                      {money(s.rrspPerYear)} / {money(s.tfsaPerYear)}
                    </td>
                    <td className="py-2 text-right tabular-nums">{money(s.afterTaxIncome)}</td>
                    <td className="py-2 pl-3 text-right text-xs tabular-nums text-slate-500">
                      {s.afterTaxIncome < best - 0.5 ? `${money(s.afterTaxIncome - best)}` : 'best'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {plan.notes.length > 0 && (
        <ul className="grid gap-1.5 text-sm text-slate-600">
          {plan.notes.map((n) => (
            <li key={n}>• {n}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/10 px-4 py-3">
      <div className="text-xs opacity-80">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}

export function RrspTfsaPlanner() {
  const [form, setForm] = useState<Form>(INITIAL);
  const [plan, setPlan] = useState<{ plan: SavingsPlan; retirementAge: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const set = <K extends keyof Form>(k: K) => (v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const ageNum = Math.round(toNumber(form.age));
  const incomeNum = toNumber(form.employmentIncome);
  const cfg = getConfig(form.year);
  const roomHint =
    incomeNum > 0
      ? String(Math.round(Math.min(cfg.retirement.rrspEarnedIncomeRate * incomeNum, cfg.retirement.rrspDollarLimit)))
      : '18% of income';
  const cppHint =
    incomeNum > 0 && ageNum >= 18 && ageNum <= 70
      ? String(Math.round(estimateCppPension(cfg, { employmentIncome: incomeNum, age: ageNum, year: form.year })))
      : 'Estimated';

  function submit() {
    setError(null);
    if (ageNum < 18 || ageNum > 70) {
      setError('Enter an age from 18 to 70.');
      return;
    }
    if (incomeNum <= 0 || toNumber(form.yearlySavings) <= 0) {
      setError('Enter your employment income and how much you save each year.');
      return;
    }
    const retirementAge = form.retirementAge.trim() === '' ? 65 : Math.round(toNumber(form.retirementAge));
    if (retirementAge < 55 || retirementAge > 71 || retirementAge <= ageNum) {
      setError('Enter a retirement age from 55 to 71 that is after your current age.');
      return;
    }
    const withdrawalYears = form.withdrawalYears.trim() === '' ? 25 : Math.round(toNumber(form.withdrawalYears));
    if (withdrawalYears < 1 || withdrawalYears > 40) {
      setError('Spread withdrawals over 1 to 40 years.');
      return;
    }
    const realReturn = (form.realReturn.trim() === '' ? 4 : toNumber(form.realReturn)) / 100;
    if (realReturn < -0.05 || realReturn > 0.15) {
      setError('Enter a yearly return after inflation from −5% to 15%.');
      return;
    }
    try {
      const result = planSavings({
        year: form.year,
        province: form.province,
        age: ageNum,
        employmentIncome: incomeNum,
        yearlySavings: toNumber(form.yearlySavings),
        rrspRoomPerYear: toNumber(form.rrspRoom),
        retirementAge,
        withdrawalYears,
        realReturn,
        otherRetirementIncome: toNumber(form.otherRetirementIncome),
        cppPension: form.cppPension.trim() === '' ? undefined : toNumber(form.cppPension),
        includeOas: form.includeOas,
      });
      setPlan({ plan: result, retirementAge });
      requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (e: any) {
      setPlan(null);
      setError(e?.message?.startsWith('[') ? 'Check the numbers you entered.' : e?.message ?? 'Something went wrong.');
    }
  }

  return (
    <main className="grid gap-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">RRSP or TFSA?</h1>
        <p className="mt-2 text-slate-600">
          See how to split what you save every year between an RRSP and a TFSA, from your income today through
          retirement, using the same tax math as the{' '}
          <Link href="/" className="font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-800">
            refund calculator
          </Link>
          . For one person; nothing you enter leaves your browser.
        </p>
      </div>

      <Card title="Today" subtitle="Your income and what you save each year">
        <Field label="Province or territory">
          <select className={inputClass} value={form.province} onChange={(e) => set('province')(e.target.value as ProvinceCode)}>
            {PROVINCES.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tax year">
          <select className={inputClass} value={form.year} onChange={(e) => set('year')(Number(e.target.value))}>
            {SUPPORTED_YEARS.map((y) => (
              <option key={y} value={y}>
                {y}
                {y === 2027 ? ' (planning estimate)' : y === 2026 ? ' (preliminary)' : ''}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Your age">
          <TextInput value={form.age} onChange={set('age')} placeholder="35" />
        </Field>
        <Field label="Employment income" hint="Before tax. Assumed to keep pace with inflation until you retire">
          <TextInput prefix="$" value={form.employmentIncome} onChange={set('employmentIncome')} />
        </Field>
        <Field label="Savings each year" hint="Take-home pay you set aside every year. Any RRSP refund is reinvested">
          <TextInput prefix="$" value={form.yearlySavings} onChange={set('yearlySavings')} />
        </Field>
        <Field label="New RRSP room each year" hint="Leave blank for 18% of income up to the limit">
          <TextInput prefix="$" value={form.rrspRoom} onChange={set('rrspRoom')} placeholder={roomHint} />
        </Field>
      </Card>

      <Card title="Retirement" subtitle="In today’s dollars">
        <Field label="Age you start withdrawing">
          <TextInput value={form.retirementAge} onChange={set('retirementAge')} placeholder="65" />
        </Field>
        <Field label="Years you’ll spread withdrawals over">
          <TextInput value={form.withdrawalYears} onChange={set('withdrawalYears')} placeholder="25" />
        </Field>
        <Field label="Yearly return after inflation">
          <TextInput suffix="%" value={form.realReturn} onChange={set('realReturn')} placeholder="4" />
        </Field>
        <Field label="Workplace pension and other income" hint="Yearly, taxable, not counting CPP, OAS or these savings">
          <TextInput prefix="$" value={form.otherRetirementIncome} onChange={set('otherRetirementIncome')} />
        </Field>
        <Field label="CPP or QPP at 65" hint="Leave blank to estimate it from your income">
          <TextInput prefix="$" value={form.cppPension} onChange={set('cppPension')} placeholder={cppHint} />
        </Field>
        <label className="flex items-center gap-2 self-end pb-2.5 text-sm text-slate-800">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
            checked={form.includeOas}
            onChange={(e) => set('includeOas')(e.target.checked)}
          />
          Include a full OAS pension
        </label>
        <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={submit}
            className="w-full rounded-xl bg-emerald-700 px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-800 focus:outline-none focus:ring-4 focus:ring-emerald-700/30 sm:w-auto"
          >
            Plan my savings
          </button>
          <span className="text-xs text-slate-500">Everything stays in your browser. Nothing is sent or saved.</span>
        </div>
        {error && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 sm:col-span-2">
            {error}
          </div>
        )}
      </Card>

      <div ref={resultsRef} className="scroll-mt-20">
        {plan && <Results plan={plan.plan} retirementAge={plan.retirementAge} />}
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm leading-relaxed text-slate-600 shadow-sm sm:p-6">
        <h2 className="text-base font-semibold text-slate-900">How this works</h2>
        <p className="mt-2">
          Both accounts grow tax-free. An RRSP gives you a deduction now and is taxed when you withdraw; a TFSA is paid
          from after-tax money and is never taxed again.
        </p>
        <p className="mt-2">
          The planner assumes you set aside the same take-home amount every year from now until you retire, at your
          current income. Every RRSP dollar you put in brings a refund, worked out with the calculator’s own engine, and
          that refund is saved too, so an RRSP dollar costs you less than a dollar. Both balances grow at the return you
          enter, then are drawn down evenly over your withdrawal years while the rest keeps growing.
        </p>
        <p className="mt-2">
          In retirement, RRSP withdrawals are taxed on top of CPP, OAS and any pension, with the federal age and pension
          credits and the OAS clawback. The planner tries every split up to your RRSP room and shows the one that leaves
          you the most to spend each year. Everything is in today’s dollars, at today’s tax rules.
        </p>
      </section>
    </main>
  );
}

