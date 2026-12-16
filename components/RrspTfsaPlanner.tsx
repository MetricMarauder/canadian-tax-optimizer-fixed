'use client';

import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { planSavings, type PlannerBand, type SavingsPlan } from '@/lib/tax/savingsPlanner';
import { DEFAULT_YEAR, PROVINCES, SUPPORTED_YEARS, type ProvinceCode } from '@/lib/tax/config';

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
  amount: string;
  rrspRoom: string;
  retirementIncome: string;
  yearsToRetirement: string;
  realReturn: string;
  withdrawalYears: string;
};

const INITIAL: Form = {
  province: 'ON',
  year: DEFAULT_YEAR,
  age: '',
  employmentIncome: '',
  amount: '',
  rrspRoom: '',
  retirementIncome: '',
  yearsToRetirement: '',
  realReturn: '4',
  withdrawalYears: '25',
};

function bandLabel(b: PlannerBand, i: number): string {
  const range = `${money(b.from)} to ${money(b.to)}`;
  return i === 0 ? `First ${money(b.to)}` : range;
}

function Results({ plan }: { plan: SavingsPlan }) {
  const headline =
    plan.amount === 0
      ? 'Nothing to place yet'
      : plan.rrspAmount === plan.amount
        ? `Put all ${money(plan.amount)} in your RRSP`
        : plan.rrspAmount === 0
          ? `Put all ${money(plan.amount)} in your TFSA`
          : `Put ${money(plan.rrspAmount)} in your RRSP and ${money(plan.tfsaAmount)} in your TFSA`;
  const best = plan.recommended.afterTaxValue;
  const strategies = [
    ['Recommended split', plan.recommended],
    ['All in the TFSA', plan.allTfsa],
    ['RRSP up to your room, rest in the TFSA', plan.allRrsp],
  ] as const;

  return (
    <section className="grid gap-5">
      <div className="rounded-2xl bg-emerald-700 p-6 text-white shadow-sm">
        <p className="text-sm opacity-90">Where each dollar does more</p>
        <h2 className="mt-1 text-2xl font-bold">{headline}</h2>
        {plan.amount > 0 && (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Stat label="Into your RRSP" value={money(plan.rrspAmount)} />
            <Stat label="Into your TFSA" value={money(plan.tfsaAmount)} />
            <Stat label="Refund and benefits from the RRSP this year" value={money(plan.refundNow)} />
          </div>
        )}
      </div>

      {plan.bands.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h3 className="text-base font-semibold text-slate-900">Dollar by dollar</h3>
          <p className="mt-1 text-sm text-slate-600">
            An RRSP dollar saves tax at your rate now and is taxed at your rate later. A TFSA dollar is taxed now and
            never again. Whichever rate is higher decides.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500">
                  <th className="py-1.5 font-medium">Savings</th>
                  <th className="py-1.5 text-right font-medium">Rate now</th>
                  <th className="py-1.5 text-right font-medium">Rate later</th>
                  <th className="py-1.5 text-right font-medium">Goes to</th>
                </tr>
              </thead>
              <tbody>
                {plan.bands.map((b, i) => (
                  <tr key={b.from} className="border-t border-slate-100">
                    <td className="py-2 text-slate-800">{bandLabel(b, i)}</td>
                    <td className="py-2 text-right tabular-nums">{pct(b.rateNow)}</td>
                    <td className="py-2 text-right tabular-nums">{b.overRoom ? 'No RRSP room' : pct(b.rateLater)}</td>
                    <td className={`py-2 text-right font-semibold ${b.account === 'RRSP' ? 'text-emerald-800' : 'text-sky-800'}`}>
                      {b.account}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Rates include income-tested benefits and credits, not only tax brackets, so they can differ from the bracket
            rate.
          </p>
        </div>
      )}

      {plan.amount > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h3 className="text-base font-semibold text-slate-900">What it’s worth at retirement</h3>
          <p className="mt-1 text-sm text-slate-600">After tax, in today’s dollars, if the money grows by {pct(plan.growth - 1)} in total.</p>
          <table className="mt-3 w-full text-sm">
            <tbody>
              {strategies.map(([label, s]) => (
                <tr key={label} className="border-t border-slate-100 first:border-t-0">
                  <td className="py-2 text-slate-800">{label}</td>
                  <td className="py-2 text-right tabular-nums">{money(s.afterTaxValue)}</td>
                  <td className="py-2 text-right text-xs tabular-nums text-slate-500">
                    {s.afterTaxValue < best - 0.5 ? `${money(s.afterTaxValue - best)}` : 'best'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
  const [plan, setPlan] = useState<SavingsPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const set = <K extends keyof Form>(k: K) => (v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  function submit() {
    setError(null);
    const age = toNumber(form.age);
    if (age < 18 || age > 71) {
      setError('Enter an age from 18 to 71 (RRSPs close at the end of the year you turn 71).');
      return;
    }
    if (toNumber(form.employmentIncome) <= 0 || toNumber(form.amount) <= 0) {
      setError('Enter your employment income and how much you plan to save.');
      return;
    }
    const yearsToRetirement = form.yearsToRetirement.trim() === '' ? Math.max(0, 65 - age) : Math.round(toNumber(form.yearsToRetirement));
    try {
      const result = planSavings({
        year: form.year,
        province: form.province,
        age: Math.round(age),
        employmentIncome: toNumber(form.employmentIncome),
        amount: toNumber(form.amount),
        rrspRoom: toNumber(form.rrspRoom),
        retirementIncome: toNumber(form.retirementIncome),
        yearsToRetirement,
        realReturn: toNumber(form.realReturn) / 100,
        withdrawalYears: Math.max(1, Math.round(toNumber(form.withdrawalYears))),
        retirementAge: Math.max(50, Math.round(age + yearsToRetirement)),
      });
      setPlan(result);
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
          See where each dollar you save this year does more, using the same tax math as the{' '}
          <Link href="/" className="font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-800">
            refund calculator
          </Link>
          . For one person; nothing you enter leaves your browser.
        </p>
      </div>

      <Card title="This year" subtitle="Your income and what you plan to save">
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
                {y === 2026 ? ' (preliminary)' : ''}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Your age">
          <TextInput value={form.age} onChange={set('age')} placeholder="35" />
        </Field>
        <Field label="Employment income" hint="Before tax and before any RRSP deduction">
          <TextInput prefix="$" value={form.employmentIncome} onChange={set('employmentIncome')} />
        </Field>
        <Field label="Amount to save" hint="Pre-tax pay you want to put away this year">
          <TextInput prefix="$" value={form.amount} onChange={set('amount')} />
        </Field>
        <Field label="RRSP room left" hint="From your notice of assessment. Leave blank if unsure">
          <TextInput prefix="$" value={form.rrspRoom} onChange={set('rrspRoom')} />
        </Field>
      </Card>

      <Card title="Retirement" subtitle="In today’s dollars">
        <Field label="Yearly income in retirement" hint="CPP, OAS, pensions and other RRSP withdrawals you expect">
          <TextInput prefix="$" value={form.retirementIncome} onChange={set('retirementIncome')} />
        </Field>
        <Field label="Years until you start withdrawing" hint="Leave blank to use age 65">
          <TextInput value={form.yearsToRetirement} onChange={set('yearsToRetirement')} placeholder={form.age ? String(Math.max(0, 65 - toNumber(form.age))) : '30'} />
        </Field>
        <Field label="Yearly return after inflation">
          <TextInput suffix="%" value={form.realReturn} onChange={set('realReturn')} placeholder="4" />
        </Field>
        <Field label="Years you’ll spread RRSP withdrawals over">
          <TextInput value={form.withdrawalYears} onChange={set('withdrawalYears')} placeholder="25" />
        </Field>
        <div className="flex flex-col gap-3 sm:col-span-2 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={submit}
            className="w-full rounded-xl bg-emerald-700 px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-800 focus:outline-none focus:ring-4 focus:ring-emerald-700/30 sm:w-auto"
          >
            Compare RRSP and TFSA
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
        {plan && <Results plan={plan} />}
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm leading-relaxed text-slate-600 shadow-sm sm:p-6">
        <h2 className="text-base font-semibold text-slate-900">How this works</h2>
        <p className="mt-2">
          Both accounts grow tax-free. An RRSP gives you a deduction now and is taxed when you withdraw; a TFSA is paid
          from after-tax money and is never taxed again. So a dollar does more in the RRSP when your rate now is higher
          than your rate later, and more in the TFSA when it isn’t.
        </p>
        <p className="mt-2">
          The planner works out both rates with the calculator’s own engine, a slice of your savings at a time. The rate
          now is the refund plus any extra benefits from deducting that slice. The rate later is the tax plus any
          benefits lost from withdrawing it, spread over your withdrawal years, on top of your other retirement income.
          Big contributions can drop you into a lower bracket, and big withdrawals can push you into a higher one, so
          the best answer is sometimes a split.
        </p>
      </section>
    </main>
  );
}
