'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type {
  AppliedItem,
  CalculateRequest,
  CalculateResponse,
  ContributionAdvice,
  ContributionSplit,
  MaritalStatus,
  ReturnResult,
} from '@/lib/api/types';
import Link from 'next/link';
import { GuideLinks } from '@/components/GuideLinks';
import { calculate } from '@/lib/api/calculate';
import { provinceGuideHref } from '@/lib/guides';
import { DEFAULT_YEAR, PROVINCES, SUPPORTED_YEARS, type ProvinceCode } from '@/lib/tax/config';

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

function toNumber(v: string): number {
  const cleaned = (v ?? '').replace(/[$,\s]/g, '');
  if (cleaned === '') return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

const money = (n: number) =>
  `$${Math.round(n).toLocaleString('en-CA')}`;
const exactMoney = (n: number) => new Intl.NumberFormat('en-CA', {
  style: 'currency', currency: 'CAD', minimumFractionDigits: 2, maximumFractionDigits: 2,
}).format(n);
const signedRefund = (n: number) => n < 0 ? `−${exactMoney(-n)} (owing)` : exactMoney(n);

function who(person: 'taxpayer' | 'spouse' | null | undefined): string {
  return person === 'spouse' ? 'your spouse' : 'you';
}

// ---------------------------------------------------------------------------------------------
// Form building blocks
// ---------------------------------------------------------------------------------------------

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

function MoneyInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">$</span>
      <input
        className={`${inputClass} pl-7`}
        inputMode="decimal"
        type="text"
        placeholder="0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function CountInput({ value, onChange, placeholder = '0' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <input
      className={inputClass}
      inputMode="numeric"
      type="text"
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-white p-3 hover:border-slate-300">
      <input
        type="checkbox"
        className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 accent-emerald-700"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="border-t border-slate-100 pt-5 first:border-t-0 first:pt-0">
      <legend className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</legend>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function Card({ step, title, subtitle, children }: { step?: number; title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-5 flex items-start gap-3">
        {step !== undefined && (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-700 text-sm font-semibold text-white">
            {step}
          </span>
        )}
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      <div className="grid gap-5">{children}</div>
    </section>
  );
}

function SubmitButton({ loading, onClick }: { loading: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="w-full rounded-xl bg-emerald-700 px-6 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-800 focus:outline-none focus:ring-4 focus:ring-emerald-700/30 disabled:opacity-60 sm:w-auto"
    >
      {loading ? 'Calculating…' : 'Calculate my refund'}
    </button>
  );
}

// ---------------------------------------------------------------------------------------------
// Form state
// ---------------------------------------------------------------------------------------------

type PersonForm = {
  age: string;
  employmentIncome: string;
  otherIncome: string;
  capitalGains: string;
  eligibleDividends: string;
  taxesWithheld: string;
  t4Cpp: string;
  t4Cpp2: string;
  t4Ei: string;
  t4CppEarnings: string;
  t4EiEarnings: string;

  rrspContributions: string;
  rrspDeductionLimit: string;
  fhsaContributions: string;
  fhsaEligible: boolean;
  rppContributions: string;
  unionDues: string;

  childCareExpenses: string;
  numChildrenUnder7: string;
  numChildren7to16: string;
  numChildrenDTCEligible: string;
  numChildrenAge6: string;
  numChildrenAge17: string;
  numChildrenDTCUnder6: string;
  numChildrenDTC18Plus: string;
  childCareAdditionalEarnedIncome: string;
  childCareVerifiedDeduction: string;
  medicalExpenses: string;
  medicalOtherDependants: string;
  medicalSupplementEligible: boolean;
  medicalSupplementAdditionalEarnings: string;
  caregiverInfirmChildren: string;
  caregiverAdultNetIncomes: string;
  caregiverSpouse: boolean;
  caregiverEligibleAdultNetIncome: string;

  donations: string;
  tuitionFees: string;
  hasDisabilityDTC: boolean;
  cwbEligible: boolean;
  cwbDisabilityEligible: boolean;
  acwbReceived: string;
  acwbDisabilityReceived: string;
  cwbExcluded: boolean;
  cwbAdditionalDependant: boolean;
  cwbWorkingOther: string;
  cwbExemptWorking: string;
  cwbExemptNet: string;
  cwbRepayments: string;
  cwbExcludedIncome: string;
  includeBenefitsEstimates: boolean;
};

type HouseholdForm = {
  province: ProvinceCode;
  year: number;
  maritalStatus: MaritalStatus;
  rentPaid: string;
  propertyTaxPaid: string;
  northernOntario: boolean;
  savingsBudget: string;
};

const emptyPerson = (): PersonForm => ({
  age: '',
  employmentIncome: '',
  otherIncome: '',
  capitalGains: '',
  eligibleDividends: '',
  taxesWithheld: '',
  t4Cpp: '',
  t4Cpp2: '',
  t4Ei: '',
  t4CppEarnings: '',
  t4EiEarnings: '',
  rrspContributions: '',
  rrspDeductionLimit: '',
  fhsaContributions: '',
  fhsaEligible: false,
  rppContributions: '',
  unionDues: '',
  childCareExpenses: '',
  numChildrenUnder7: '',
  numChildren7to16: '',
  numChildrenDTCEligible: '',
  numChildrenAge6: '',
  numChildrenAge17: '',
  numChildrenDTCUnder6: '',
  numChildrenDTC18Plus: '',
  childCareAdditionalEarnedIncome: '',
  childCareVerifiedDeduction: '',
  medicalExpenses: '',
  medicalOtherDependants: '',
  medicalSupplementEligible: false,
  medicalSupplementAdditionalEarnings: '',
  caregiverInfirmChildren: '',
  caregiverAdultNetIncomes: '',
  caregiverSpouse: false,
  caregiverEligibleAdultNetIncome: '',
  donations: '',
  tuitionFees: '',
  hasDisabilityDTC: false,
  cwbEligible: true,
  cwbDisabilityEligible: false,
  acwbReceived: '',
  acwbDisabilityReceived: '',
  cwbExcluded: false,
  cwbAdditionalDependant: false,
  cwbWorkingOther: '',
  cwbExemptWorking: '',
  cwbExemptNet: '',
  cwbRepayments: '',
  cwbExcludedIncome: '',
  includeBenefitsEstimates: true,
});

function optionalMoney(v: string | undefined) {
  return v?.trim() ? toNumber(v) : undefined;
}

const payrollFields = [
  ['t4Cpp', 'CPP paid (box 16)'],
  ['t4Cpp2', 'CPP2 paid (box 16A)'],
  ['t4Ei', 'EI premiums paid (box 18)'],
  ['t4CppEarnings', 'CPP pensionable earnings (box 26)'],
  ['t4EiEarnings', 'EI insurable earnings (box 24)'],
] as const;

function personToInput(p: PersonForm, province: ProvinceCode) {
  return {
    age: toNumber(p.age),
    province,
    income: {
      employment: toNumber(p.employmentIncome),
      other: toNumber(p.otherIncome),
      capitalGains: toNumber(p.capitalGains),
      eligibleDividends: toNumber(p.eligibleDividends),
    },
    deductions: {
      rrspContributions: toNumber(p.rrspContributions),
      rrspDeductionLimit: toNumber(p.rrspDeductionLimit),
      fhsaContributions: toNumber(p.fhsaContributions),
      fhsaEligible: p.fhsaEligible,
      rppContributions: toNumber(p.rppContributions),
      unionDues: toNumber(p.unionDues),
      childCareExpenses: toNumber(p.childCareExpenses),
      numChildrenUnder7: toNumber(p.numChildrenUnder7),
      numChildren7to16: toNumber(p.numChildren7to16),
      numChildrenDTCEligible: toNumber(p.numChildrenDTCEligible),
      numChildrenAge6: toNumber(p.numChildrenAge6),
      numChildrenAge17: toNumber(p.numChildrenAge17),
      numChildrenDTCUnder6: toNumber(p.numChildrenDTCUnder6),
      numChildrenDTC18Plus: toNumber(p.numChildrenDTC18Plus),
      childCareAdditionalEarnedIncome: toNumber(p.childCareAdditionalEarnedIncome),
      childCareVerifiedDeduction: p.childCareVerifiedDeduction?.trim() ? toNumber(p.childCareVerifiedDeduction) : undefined,
    },
    credits: {
      hasDisabilityDTC: p.hasDisabilityDTC,
      donations: toNumber(p.donations),
      tuitionFees: toNumber(p.tuitionFees),
      medicalExpenses: toNumber(p.medicalExpenses),
      medicalOtherDependants: (p.medicalOtherDependants ?? '').split(';').filter(v => v.trim()).map(v => {
        const [netIncome, expenses] = v.split(':');
        if (expenses === undefined || !netIncome.trim() || !expenses.trim() || !Number.isFinite(Number(netIncome)) || !Number.isFinite(Number(expenses))) return {netIncome: NaN, expenses: NaN};
        return {netIncome: Number(netIncome), expenses: Number(expenses)};
      }),
      medicalSupplementEligible: p.medicalSupplementEligible ?? false,
      medicalSupplementAdditionalEarnings: toNumber(p.medicalSupplementAdditionalEarnings),
      caregiverInfirmChildren: toNumber(p.caregiverInfirmChildren),
      caregiverAdultNetIncomes: (p.caregiverAdultNetIncomes ?? '').split(';').filter(v => v.trim()).map(v => Number(v)),
      caregiverSpouse: p.caregiverSpouse ?? false,
      caregiverEligibleAdultNetIncome: p.caregiverEligibleAdultNetIncome?.trim() ? toNumber(p.caregiverEligibleAdultNetIncome) : undefined,
    },
    benefits: {
      cwbEligible: p.cwbEligible,
      cwbDisabilityEligible: p.cwbDisabilityEligible,
      acwbReceived: toNumber(p.acwbReceived),
      acwbDisabilityReceived: toNumber(p.acwbDisabilityReceived),
      cwbDetails: {
        excluded: p.cwbExcluded,
        eligibleDependant: p.cwbAdditionalDependant || undefined,
        additionalWorkingIncome: toNumber(p.cwbWorkingOther),
        exemptWorkingIncome: toNumber(p.cwbExemptWorking),
        exemptNetIncome: toNumber(p.cwbExemptNet),
        uccbRdspRepayments: toNumber(p.cwbRepayments),
        uccbRdspIncome: toNumber(p.cwbExcludedIncome),
      },
      includeBenefitsEstimates: p.includeBenefitsEstimates,
    },
    taxesWithheld: toNumber(p.taxesWithheld),
    ...(province !== 'QC' && payrollFields.some(([key]) => p[key]?.trim()) ? {
      payrollSlips: {
        cpp: optionalMoney(p.t4Cpp),
        cpp2: optionalMoney(p.t4Cpp2),
        ei: optionalMoney(p.t4Ei),
        pensionableEarnings: optionalMoney(p.t4CppEarnings),
        insurableEarnings: optionalMoney(p.t4EiEarnings),
      },
    } : {}),
  };
}

function PersonFields({
  person,
  setPerson,
  isSpouse,
  province,
}: {
  person: PersonForm;
  setPerson: React.Dispatch<React.SetStateAction<PersonForm>>;
  isSpouse: boolean;
  province: ProvinceCode;
}) {
  const text = (key: keyof PersonForm) => (v: string) => setPerson((s) => ({ ...s, [key]: v }));
  const bool = (key: keyof PersonForm) => (v: boolean) => setPerson((s) => ({ ...s, [key]: v }));
  const your = isSpouse ? 'Their' : 'Your';

  return (
    <>
      <Group title="Income">
        <Field label="Age on December 31">
          <CountInput value={person.age} onChange={text('age')} placeholder="e.g. 35" />
        </Field>
        <Field label="Employment income" hint="T4 box 14. CPP and EI are worked out from this.">
          <MoneyInput value={person.employmentIncome} onChange={text('employmentIncome')} />
        </Field>
        <Field label="Income tax already deducted" hint="T4 box 22 (not CPP or EI)">
          <MoneyInput value={person.taxesWithheld} onChange={text('taxesWithheld')} />
        </Field>
        {province !== 'QC' && (
          <details className="col-span-full rounded-lg border border-slate-200 p-3">
            <summary className="cursor-pointer text-sm font-medium text-slate-800">CPP and EI from T4 slips (optional)</summary>
            <p className="mt-2 text-xs text-slate-600">
              Enter totals from every T4 to estimate overpayments. Enter both CPP boxes if either applies; use 0 if one
              is blank on all slips. For earnings, add box 14 from any slip whose box 24 or 26 is blank.
              Use for full-year employment only, with no Québec slips or CPP elections.
              CPP reconciliation is supported for ages 19 to 69. If either CPP total is missing, the estimate still uses salary for CPP.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {payrollFields.map(([key, label]) => (
                <Field key={key} label={label}>
                  <MoneyInput value={person[key] ?? ''} onChange={text(key)} />
                </Field>
              ))}
            </div>
          </details>
        )}
        <Field label="Other income" hint="Interest, EI benefits, other taxable income">
          <MoneyInput value={person.otherIncome} onChange={text('otherIncome')} />
        </Field>
        <Field label="Capital gains" hint="Total gains before the inclusion rate">
          <MoneyInput value={person.capitalGains} onChange={text('capitalGains')} />
        </Field>
        <Field label="Eligible dividends" hint="Actual amount received, before gross-up">
          <MoneyInput value={person.eligibleDividends} onChange={text('eligibleDividends')} />
        </Field>
      </Group>

      <Group title="Savings and deductions">
        <Field label="RRSP contributions">
          <MoneyInput value={person.rrspContributions} onChange={text('rrspContributions')} />
        </Field>
        <Field label="RRSP deduction limit" hint={`${your} limit from the latest CRA notice of assessment (optional)`}>
          <MoneyInput value={person.rrspDeductionLimit} onChange={text('rrspDeductionLimit')} />
        </Field>
        <Field label="FHSA contributions" hint="First Home Savings Account">
          <MoneyInput value={person.fhsaContributions} onChange={text('fhsaContributions')} />
        </Field>
        <Toggle
          label="First-time home buyer"
          hint="Has an FHSA or could open one, so we can suggest FHSA amounts"
          checked={person.fhsaEligible}
          onChange={bool('fhsaEligible')}
        />
        <Field label="Pension plan (RPP) contributions" hint="T4 box 20">
          <MoneyInput value={person.rppContributions} onChange={text('rppContributions')} />
        </Field>
        <Field label="Union or professional dues" hint="T4 box 44">
          <MoneyInput value={person.unionDues} onChange={text('unionDues')} />
        </Field>
      </Group>

      <Group title="Children">
        <Field label="Children under 7 (excluding DTC children)">
          <CountInput value={person.numChildrenUnder7} onChange={text('numChildrenUnder7')} />
        </Field>
        <Field label="Children aged 7 to 16 (excluding DTC children)">
          <CountInput value={person.numChildren7to16} onChange={text('numChildren7to16')} />
        </Field>
        <Field label="Children with the disability tax credit">
          <CountInput value={person.numChildrenDTCEligible} onChange={text('numChildrenDTCEligible')} />
        </Field>
        <Field label="Of children under 7, how many are age 6?" hint="For the CCB age band">
          <CountInput value={person.numChildrenAge6 ?? ''} onChange={text('numChildrenAge6')} />
        </Field>
        <Field label="Additional children age 17 (excluding DTC children)">
          <CountInput value={person.numChildrenAge17 ?? ''} onChange={text('numChildrenAge17')} />
        </Field>
        <Field label="Of DTC children, how many are under 6?">
          <CountInput value={person.numChildrenDTCUnder6 ?? ''} onChange={text('numChildrenDTCUnder6')} />
        </Field>
        <Field label="Of DTC dependants, how many are age 18 or older?">
          <CountInput value={person.numChildrenDTC18Plus ?? ''} onChange={text('numChildrenDTC18Plus')} />
        </Field>
        <Field label="Child care expenses" hint="Eligible costs after any reimbursements and camp/boarding weekly limits">
          <MoneyInput value={person.childCareExpenses} onChange={text('childCareExpenses')} />
        </Field>
      </Group>

      <Group title="Special child care calculations">
        <Field label="Other T778 earned income" hint="Eligible non-employment earned income already entered in Other income">
          <MoneyInput value={person.childCareAdditionalEarnedIncome ?? ''} onChange={text('childCareAdditionalEarnedIncome')} />
        </Field>
        <Field label="Verified T778 deduction (optional)" hint="For special Part C/D cases or split claims only: completed line 21400 for this person. Enter each spouse's own eligible expenses and verified deduction; blank uses standard calculation.">
          <MoneyInput value={person.childCareVerifiedDeduction ?? ''} onChange={text('childCareVerifiedDeduction')} />
        </Field>
      </Group>
      <Group title="Medical and caregiver credits">
        <Field label="Eligible medical expenses" hint="Unreimbursed family expenses (self, spouse and children under 18) claimed on this return only">
          <MoneyInput value={person.medicalExpenses ?? ''} onChange={text('medicalExpenses')} />
        </Field>
        <Field label="Other medical dependants" hint="Each dependant's net income:eligible unreimbursed expenses, separated by semicolons. Example: 12000:4000">
          <input className={inputClass} value={person.medicalOtherDependants ?? ''} onChange={e => text('medicalOtherDependants')(e.target.value)} />
        </Field>
        <Toggle label="Eligible for refundable medical expense supplement" hint="Full-year Canadian resident; income and age tests applied automatically." checked={person.medicalSupplementEligible ?? false} onChange={bool('medicalSupplementEligible')} />
        <Field label="Other eligible medical supplement earnings" hint="Already entered in Other income">
          <MoneyInput value={person.medicalSupplementAdditionalEarnings ?? ''} onChange={text('medicalSupplementAdditionalEarnings')} />
        </Field>
        <Field label="Eligible infirm children under 18 (caregiver credit)" hint="Claim each child only once, if CRA caregiver conditions are met">
          <CountInput value={person.caregiverInfirmChildren ?? ''} onChange={text('caregiverInfirmChildren')} />
        </Field>
        <Field label="Other eligible infirm adult dependants' net incomes" hint="Separate amounts with semicolons. Exclude spouse and eligible dependant claimed separately; no duplicate claims.">
          <input className={inputClass} value={person.caregiverAdultNetIncomes ?? ''} onChange={e => text('caregiverAdultNetIncomes')(e.target.value)} />
        </Field>
        <Toggle label="Support an eligible infirm spouse" hint="Schedule 5 caregiver eligibility, distinct from DTC approval." checked={person.caregiverSpouse ?? false} onChange={bool('caregiverSpouse')} />
        <Field label="Eligible infirm adult dependant's net income (single filer)" hint="Only if eligible for line 30400; leave blank otherwise. Enter 0 if no income.">
          <MoneyInput value={person.caregiverEligibleAdultNetIncome ?? ''} onChange={text('caregiverEligibleAdultNetIncome')} />
        </Field>
      </Group>

      <Group title="Credits">
        <Field label="Charitable donations">
          <MoneyInput value={person.donations} onChange={text('donations')} />
        </Field>
        <Field label="Current-year tuition fees" hint="Eligible current-year amount from T2202; carry-forward tuition is not modeled">
          <MoneyInput value={person.tuitionFees} onChange={text('tuitionFees')} />
        </Field>
        <Toggle
          label="Approved for the disability tax credit"
          checked={person.hasDisabilityDTC}
          onChange={bool('hasDisabilityDTC')}
        />
        <Toggle
          label="Can get the Canada Workers Benefit"
          hint="Enable the basic claim. Age, working income and adjusted family net income are checked automatically; report any Schedule 6 exclusions below."
          checked={person.cwbEligible}
          onChange={bool('cwbEligible')}
        />
        <Toggle
          label="Can get the CWB disability supplement"
          hint="Requires approval for the disability tax credit; each eligible spouse claims their own supplement."
          checked={person.cwbDisabilityEligible}
          onChange={bool('cwbDisabilityEligible')}
        />
        <details className="rounded-lg border border-slate-200 bg-white p-3">
          <summary className="cursor-pointer text-sm font-semibold text-slate-800">Schedule 6 — additional CWB inputs</summary>
          <div className="mt-3 space-y-3">
            <Toggle label="Excluded under Schedule 6" hint="Select if not resident in Canada all year, a full-time student over 13 weeks without an eligible dependant, incarcerated 90+ days, or exempt as a diplomat (or related person). An excluded spouse is not an eligible spouse for CWB." checked={person.cwbExcluded} onChange={bool('cwbExcluded')} />
            <Toggle label="Additional eligible dependant not counted above" hint="For example, an eligible child aged 17–18 who lives with you and is not eligible for CWB." checked={person.cwbAdditionalDependant} onChange={bool('cwbAdditionalDependant')} />
            <Field label="Other qualifying working income (lines 2–3)" hint="Taxable scholarships/grants and positive self-employment income; also include taxable amounts in Other income above.">
              <MoneyInput value={person.cwbWorkingOther} onChange={text('cwbWorkingOther')} />
            </Field>
            <Field label="Elected tax-exempt working income (line 4)" hint="Only if electing to include exempt income; enter applicable amounts for both spouses.">
              <MoneyInput value={person.cwbExemptWorking} onChange={text('cwbExemptWorking')} />
            </Field>
            <Field label="Elected net tax-exempt income (line 8)" hint="Required if electing to include exempt working income.">
              <MoneyInput value={person.cwbExemptNet} onChange={text('cwbExemptNet')} />
            </Field>
            <Field label="UCCB / RDSP repayments (line 9)" hint="Schedule 6 adjustment to net income.">
              <MoneyInput value={person.cwbRepayments} onChange={text('cwbRepayments')} />
            </Field>
            <Field label="UCCB / RDSP income (line 11)" hint="Also include taxable amounts in Other income above.">
              <MoneyInput value={person.cwbExcludedIncome} onChange={text('cwbExcludedIncome')} />
            </Field>
          </div>
        </details>
        <Field label="Basic advance CWB (RC210 box 10)" hint="Enter your slip amount even if not currently eligible. Couples report the combined basic advances on the basic claimant's return.">
          <MoneyInput value={person.acwbReceived} onChange={text('acwbReceived')} />
        </Field>
        <Field label="Disability advance CWB (RC210 box 11)" hint="Enter your own disability supplement advances.">
          <MoneyInput value={person.acwbDisabilityReceived} onChange={text('acwbDisabilityReceived')} />
        </Field>
        <Toggle
          label="Include benefits paid during the year"
          hint="GST/HST credit, Canada child benefit, provincial benefits"
          checked={person.includeBenefitsEstimates}
          onChange={bool('includeBenefitsEstimates')}
        />
      </Group>
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------------------------

/** Only items that actually reduce tax, cut income, or pay money. */
function applicable(items: AppliedItem[]): AppliedItem[] {
  return items.filter((i) => i.amount >= 0.5);
}

function ItemList({ title, caption, items }: { title: string; caption: string; items: AppliedItem[] }) {
  if (items.length === 0) return null;
  const total = items.reduce((s, i) => s + i.amount, 0);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="text-sm font-semibold text-slate-800">{title}</h4>
        <span className="text-sm font-semibold text-slate-800">{money(total)}</span>
      </div>
      <p className="text-xs text-slate-500">{caption}</p>
      <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
        {items.map((i, idx) => (
          <li key={`${i.name}-${idx}`} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
            <span className="text-slate-700">
              {i.name}
              {i.jurisdiction !== 'Federal' && <span className="ml-1 text-xs text-slate-400">· {i.jurisdiction}</span>}
            </span>
            <span className="shrink-0 font-medium tabular-nums text-slate-900">{money(i.amount)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Use the same signed amounts as the calculation, not independently rounded whole dollars. */
function RefundReconciliation({ r }: { r: ReturnResult }) {
  const rows = [
    { label: 'Income tax already withheld', amount: r.taxesWithheld, sign: '+' },
    { label: 'Net federal tax after credits', amount: r.federal.taxAfterCredits, sign: '−' },
    { label: `Net ${r.provincial.name} tax after credits`, amount: r.provincial.taxAfterCredits, sign: '−' },
    ...(r.acwbReceived > 0 ? [{ label: 'Advance CWB already received', amount: r.acwbReceived, sign: '−' }] : []),
    { label: 'Other refundable credits on this return', amount: Math.round((r.refundableCreditsAndBenefitsTotal - r.payroll.cppOverpayment - r.payroll.eiOverpayment)*100)/100, sign: '+' },
    ...(r.payroll.cppOverpayment > 0 ? [{ label: 'CPP overpayment (line 44800)', amount: r.payroll.cppOverpayment, sign: '+' }] : []),
    ...(r.payroll.eiOverpayment > 0 ? [{ label: 'EI premium overpayment (line 45000)', amount: r.payroll.eiOverpayment, sign: '+' }] : []),
  ];
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <h4 className="text-sm font-semibold text-slate-800">How your refund is calculated</h4>
      <dl className="mt-3 space-y-2 text-sm">
        {rows.map(row => (
          <div key={row.label} className="flex items-baseline justify-between gap-3">
            <dt className="text-slate-700">{row.label}</dt>
            <dd className="shrink-0 font-medium tabular-nums text-slate-900">{row.sign} {exactMoney(row.amount)}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-3 border-t border-slate-300 pt-3 font-semibold">
          <dt className="text-slate-800">= {r.refundOrOwing < 0 ? 'Balance owing' : 'Refund'}</dt>
          <dd className={`shrink-0 tabular-nums ${r.refundOrOwing < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{r.refundOrOwing < 0 ? '−' : ''}{exactMoney(Math.abs(r.refundOrOwing))}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-slate-600">
        Net tax payable: {exactMoney(r.taxPayableTotal)}. Deductions and non-refundable credits are already included in net tax; they are not subtracted again.
      </p>
      {r.benefitsPaidSeparatelyTotal > 0 && <p className="mt-1 text-xs text-slate-600">
        {exactMoney(r.benefitsPaidSeparatelyTotal)} in separately paid benefits is not part of this refund.
      </p>}
    </div>
  );
}

function PersonResult({ title, r }: { title: string; r: ReturnResult }) {
  const deductions = applicable(r.deductionsApplied);
  const credits = applicable([...r.federal.creditsApplied, ...r.provincial.creditsApplied]);
  const extras: AppliedItem[] = [];
  if (r.provincial.lift) extras.push({ name: 'Ontario LIFT credit', amount: r.provincial.lift, jurisdiction: r.provincial.name });
  if (r.provincial.taxReduction) {
    extras.push({ name: 'Low-income tax reduction', amount: r.provincial.taxReduction, jurisdiction: r.provincial.name });
  }
  const refundable = applicable(r.refundableCreditsAndBenefitsApplied);
  const benefits = applicable(r.benefitsPaidSeparately);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-base font-semibold text-slate-900">{title}</h3>
        <span className={`text-sm font-semibold ${r.refundOrOwing >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
          {r.refundOrOwing >= 0 ? `Refund ${exactMoney(r.refundOrOwing)}` : `Owes ${exactMoney(-r.refundOrOwing)}`}
        </span>
      </div>
      <div className="mt-4 grid gap-5">
        <RefundReconciliation r={r} />
        <ItemList title="Deductions" caption="Lower taxable income" items={deductions} />
        <ItemList title="Tax credits" caption="Lower tax owed" items={[...credits, ...applicable(extras)]} />
        <ItemList title="Refundable credits" caption="Paid even if no tax is owed" items={refundable} />
        <ItemList title="Benefits paid separately" caption="Paid by CRA from July, not part of the refund" items={benefits} />
        <CwbSummary r={r} />
      </div>
    </div>
  );
}

/** The Canada Workers Benefit always gets a line, with the reason when it is $0. */
function CwbSummary({ r }: { r: ReturnResult }) {
  const c = r.cwb;
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-medium text-slate-800">Canada Workers Benefit — annual entitlement (line 45300)</span>
        <span className="shrink-0 font-semibold tabular-nums text-slate-900">{exactMoney(c.amount)}</span>
      </div>
      {c.reason && <p className="mt-1 text-xs text-slate-600">{c.reason}</p>}
      <dl className="mt-2 space-y-1 border-t border-slate-200 pt-2">
        <div className="flex justify-between gap-3"><dt>Basic CWB</dt><dd className="tabular-nums">{exactMoney(c.basicAmount)}</dd></div>
        <div className="flex justify-between gap-3"><dt>Disability supplement</dt><dd className="tabular-nums">{exactMoney(c.disabilityAmount)}</dd></div>
        <div className="flex justify-between gap-3"><dt>RC210 advances reported</dt><dd className="tabular-nums">{exactMoney(c.advanceReported)}</dd></div>
        <div className="flex justify-between gap-3"><dt>Advance adjustment (line 41500)</dt><dd className="tabular-nums text-rose-700">−{exactMoney(c.advanceApplied)}</dd></div>
        <div className="flex justify-between gap-3 border-t border-slate-200 pt-2 font-semibold"><dt>CWB remaining on this return</dt><dd className="tabular-nums text-emerald-800">{exactMoney(c.netAtFiling)}</dd></div>
      </dl>
      {c.advanceReported > c.advanceApplied && <p className="mt-1 text-xs text-slate-600">Excess advances are not repaid; the adjustment is capped at current entitlement.</p>}
      {c.advanceReported === 0 && <p className="mt-1 text-xs text-slate-600">No RC210 advances entered. Prior-year advances are not estimated or automatically deducted.</p>}
    </div>
  );
}

function CwbRrspCard({ result }: { result: CalculateResponse }) {
  const o = result.cwbRrspOpportunity;
  if (!o) return null;
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950">
      <h3 className="text-base font-semibold">CWB eligibility within $3,000 of RRSP deductions</h3>
      <p className="mt-1">A hypothetical additional deductible RRSP contribution of about <strong>{exactMoney(o.minimumRrsp)}</strong> would first unlock CWB. At that threshold the benefit may be only a few cents.</p>
      <dl className="mt-3 space-y-1">
        <div className="flex justify-between gap-3"><dt>Additional RRSP tested</dt><dd className="font-medium tabular-nums">{exactMoney(o.modeledRrsp)}</dd></div>
        {result.spouse && <div className="flex justify-between gap-3"><dt>Tested allocation (you / spouse)</dt><dd className="tabular-nums">{exactMoney(o.taxpayerRrsp)} / {exactMoney(o.spouseRrsp)}</dd></div>}
        <div className="flex justify-between gap-3"><dt>Projected annual CWB</dt><dd className="font-medium tabular-nums">{exactMoney(o.annualCwb)}</dd></div>
        <div className="flex justify-between gap-3"><dt>Projected CWB remaining on return after RC210</dt><dd className="font-semibold tabular-nums">{exactMoney(o.netCwbAtFiling)}</dd></div>
      </dl>
      <p className="mt-3 text-xs">This is a what-if only. No contribution is assumed in your current refund or made on your behalf. {o.roomUnconfirmed ? 'RRSP room is unconfirmed; check your CRA notice of assessment before relying on this estimate.' : 'Uses the RRSP deduction limits entered.'} {result.year === 2026 ? '2026 CWB parameters are preliminary.' : ''}</p>
    </div>
  );
}

function transferLines(t: NonNullable<CalculateResponse['transferSummary']>): string[] {
  const lines: string[] = [];
  if (t.tuitionNetTo && t.tuitionNetAmount > 0) {
    const from = t.tuitionNetTo === 'taxpayer' ? 'your spouse' : 'you';
    lines.push(`${exactMoney(t.tuitionNetAmount)} of eligible current-year tuition transfers from ${from} to ${who(t.tuitionNetTo)} (Schedule 11 and Schedule 2 / line 32600).`);
  }
  if (t.personalAmountClaimant) lines.push(`The spouse amount is claimed by ${who(t.personalAmountClaimant)}.`);
  if (t.donationsClaimant) lines.push(`Donations are claimed by ${who(t.donationsClaimant)}.`);
  if (t.childCareClaimant) lines.push(`Child care is claimed by ${who(t.childCareClaimant)}.`);
  if (t.disabilityTransferFrom) {
    const to = t.disabilityTransferFrom === 'taxpayer' ? 'spouse' : 'taxpayer';
    lines.push(`The disability amount moves from ${who(t.disabilityTransferFrom)} to ${who(to)}.`);
  }
  if (t.cwbClaimant) lines.push(`The basic Canada Workers Benefit is claimed by ${who(t.cwbClaimant)}.`);
  return lines;
}

type Status = 'idle' | 'running' | 'done' | 'error';

function whoLabel(who: 'taxpayer' | 'spouse', couple: boolean): string {
  if (!couple) return 'You';
  return who === 'taxpayer' ? 'You' : 'Your spouse';
}

function accountsText(fhsa: number, rrsp: number, own: string): string {
  const parts: string[] = [];
  if (fhsa >= 0.5) parts.push(`${exactMoney(fhsa)} in ${own} FHSA`);
  if (rrsp >= 0.5) parts.push(`${exactMoney(rrsp)} in ${own} RRSP`);
  return parts.join(' and ');
}

/** Always shown after a calculation: how much more to put in an FHSA or RRSP, and who deducts it. */
function AdviceCard({ status, advice, couple }: { status: Status; advice: ContributionAdvice | null; couple: boolean }) {
  if (status === 'idle') return null;
  if (status === 'running') {
    return <p className="text-sm text-slate-500">Working out how much more to put in an RRSP or FHSA…</p>;
  }
  if (status === 'error' || !advice) {
    return <p className="text-sm text-slate-500">The RRSP and FHSA suggestions couldn't be worked out for these inputs.</p>;
  }
  const hasRoom = advice.room.some((r) => r.fhsa + r.rrsp >= 1);
  const pct = (r: number) => `${(r * 100).toFixed(1)}%`;
  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
      <h3 className="text-base font-semibold text-emerald-900">
        {advice.totalAmount >= 1
          ? `Get about ${money(advice.totalGain)} more back by putting ${money(advice.totalAmount)} more in ${couple ? 'RRSPs or FHSAs' : 'an RRSP or FHSA'}`
          : hasRoom
            ? 'More RRSP or FHSA deductions wouldn’t raise your refund this year'
            : 'No RRSP or FHSA room left to use this year'}
      </h3>
      {advice.suggestions.length > 0 && (
        <ul className="mt-3 grid gap-1.5 text-sm text-emerald-950">
          {advice.suggestions.map((s) => (
            <li key={s.who}>
              <span className="font-semibold">{whoLabel(s.who, couple)}:</span>{' '}
              {accountsText(s.fhsa, s.rrsp, s.who === 'taxpayer' ? 'your' : 'their')}
            </li>
          ))}
        </ul>
      )}
      {advice.totalAmount >= 1 && (
        <p className="mt-2 text-xs text-emerald-900">
          That’s about {pct(advice.totalGain / advice.totalAmount)} back on each dollar, counting refund and benefits.
          FHSA comes first when you can open one: the deduction is the same, and the money comes out tax-free for a first
          home. {advice.stoppedBy === 'budget' ? 'This uses the most you said you could put in.' : ''}
        </p>
      )}
      {advice.tiers.length > 1 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-medium text-emerald-900">Dollar by dollar</summary>
          <table className="mt-2 w-full">
            <thead>
              <tr className="text-left text-emerald-800">
                {couple && <th className="py-1 font-medium">Who</th>}
                <th className="py-1 font-medium">Amount</th>
                <th className="py-1 text-right font-medium">Back</th>
                <th className="py-1 text-right font-medium">Per dollar</th>
              </tr>
            </thead>
            <tbody>
              {advice.tiers.map((t, i) => (
                <tr key={i} className="border-t border-emerald-100">
                  {couple && <td className="py-1.5">{whoLabel(t.who, couple)}</td>}
                  <td className="py-1.5">{accountsText(t.fhsa, t.rrsp, t.who === 'taxpayer' ? 'your' : 'their')}</td>
                  <td className="py-1.5 text-right tabular-nums">{money(t.gain)}</td>
                  <td className="py-1.5 text-right tabular-nums">{pct(t.rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
      {(advice.notes.length > 0 || advice.donationNote) && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-emerald-900">
          {advice.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
          {advice.donationNote && <li>{advice.donationNote}</li>}
        </ul>
      )}
    </div>
  );
}

const SPLIT_ROWS = [
  ['Your RRSP', 'taxpayerRrsp'],
  ["Spouse's RRSP", 'spouseRrsp'],
  ['Your FHSA', 'taxpayerFhsa'],
  ["Spouse's FHSA", 'spouseFhsa'],
] as const;

function SplitCard({ status, split }: { status: 'idle' | 'running' | 'done' | 'error'; split: ContributionSplit | null }) {
  if (status === 'idle') return null;
  if (status === 'error') return <p role="alert" className="text-sm text-rose-700">Could not compare contribution allocations. Your entered return is still shown below.</p>;
  if (status === 'running') {
    return <p role="status" className="text-sm text-slate-500">Comparing multiple eligible RRSP/FHSA contribution allocations…</p>;
  }
  if (!split) return null;
  const changed = SPLIT_ROWS.some(([, k]) => split.current[k] !== split.best[k]);
  const rows = SPLIT_ROWS.filter(([, k]) => split.current[k] > 0 || split.best[k] > 0);
  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
      <h3 className="text-base font-semibold text-emerald-900">Household refund optimization — with new contributions</h3>
      <p className="mt-1 text-sm text-emerald-800">
        Compared {split.scenariosTested} contribution scenarios. {split.refundGain > 0
          ? `Recommended new contributions increase the combined refund by ${exactMoney(split.refundGain)}.`
          : changed ? 'The recommended new contributions leave the same combined refund.'
          : 'No additional contributions are recommended under the entered room, budget and marginal-rate policy.'}
      </p>
      <table className="mt-3 w-full text-sm">
        <thead>
          <tr className="text-left text-emerald-800">
            <th scope="col" className="py-1 font-medium">Refund / owing</th>
            <th scope="col" className="py-1 text-right font-medium">As entered</th>
            <th scope="col" className="py-1 text-right font-medium">After new contributions</th>
          </tr>
        </thead>
        <tbody>
          {(['taxpayer', 'spouse', 'combined', 'separateBenefits'] as const).map(key => (
            <tr key={key} className="border-t border-emerald-200">
              <th scope="row" className={`py-1.5 text-left text-emerald-900 ${key === 'combined' ? 'font-semibold' : 'font-normal'}`}>
                {{ taxpayer: 'You', spouse: 'Your spouse', combined: 'Combined refund', separateBenefits: 'Separate benefits' }[key]}
              </th>
              <td className="py-1.5 text-right tabular-nums">{signedRefund(split.currentRefunds[key])}</td>
              <td className="py-1.5 text-right font-semibold tabular-nums">{signedRefund(split.bestRefunds[key])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-sm text-emerald-900">
        Individual refund gap: {exactMoney(Math.abs(split.currentRefunds.taxpayer - split.currentRefunds.spouse))} → {exactMoney(Math.abs(split.bestRefunds.taxpayer - split.bestRefunds.spouse))}.
        We minimize the gap among the highest combined refunds found, not at the expense of the household refund.
      </p>
      {changed && rows.length > 0 && (
        <table className="mt-4 w-full text-sm">
          <thead><tr className="text-left text-emerald-800">
            <th scope="col" className="py-1 font-medium">Contribution allocation</th>
            <th scope="col" className="py-1 text-right font-medium">As entered</th>
            <th scope="col" className="py-1 text-right font-medium">After new contributions</th>
          </tr></thead>
          <tbody>{rows.map(([label, key]) => (
            <tr key={key} className="border-t border-emerald-200">
              <th scope="row" className="py-1.5 text-left font-normal text-emerald-900">{label}</th>
              <td className="py-1.5 text-right tabular-nums">{exactMoney(split.current[key])}</td>
              <td className="py-1.5 text-right font-semibold tabular-nums">{exactMoney(split.best[key])}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <p className="mt-3 text-xs text-emerald-800">
        Only additional contributions are allocated here. RRSP deductions belong to the contributor and FHSA deductions belong to the account holder; already-made contributions cannot be reassigned. Individual refunds can differ because of withholding and personal credits.
      </p>
      {split.notes.map(note => <p key={note} className="mt-1 text-xs text-emerald-800">{note}</p>)}
    </div>
  );
}

function FilingCard({ result }: { result: CalculateResponse }) {
  const filing = result.filingOptimization;
  if (!filing || !result.transferSummary) return null;
  const { before, after, tuition } = filing;
  const gap = (r: typeof before) => Math.abs(r.taxpayer - r.spouse);
  const gain = after.combined - before.combined;
  const gapImproved = gap(before) - gap(after) > 0.005;
  const transfers = transferLines(result.transferSummary);
  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
      <h3 className="text-base font-semibold text-emerald-900">Tax return rebalancing — no new contributions</h3>
      <p className="mt-1 text-sm text-emerald-800">
        Compared {filing.scenariosTested} distinct supported filing arrangements, using only your existing income, deductions and credits.
        {gain > 0.005 ? ` Combined refund improves by ${exactMoney(gain)}.`
          : gapImproved ? ' The individual refund gap is reduced without reducing the combined refund.'
          : ' No tested legal claim change improves the combined refund or makes an equally valuable refund more balanced.'}
      </p>
      <table className="mt-3 w-full text-sm">
        <thead><tr className="text-left text-emerald-800">
          <th scope="col" className="py-1 font-medium">Refund / owing</th>
          <th scope="col" className="py-1 text-right font-medium">Before optimization</th>
          <th scope="col" className="py-1 text-right font-medium">Optimized returns</th>
        </tr></thead>
        <tbody>
          {(['taxpayer', 'spouse', 'combined'] as const).map(key => (
            <tr key={key} className="border-t border-emerald-200">
              <th scope="row" className="py-1.5 text-left font-medium text-emerald-900">{{ taxpayer:'You', spouse:'Your spouse', combined:'Combined refund' }[key]}</th>
              <td className="py-1.5 text-right tabular-nums">{signedRefund(before[key])}</td>
              <td className="py-1.5 text-right font-semibold tabular-nums">{signedRefund(after[key])}</td>
            </tr>
          ))}
          <tr className="border-t border-emerald-200"><th scope="row" className="py-1.5 text-left font-medium text-emerald-900">Individual refund gap</th><td className="py-1.5 text-right tabular-nums">{exactMoney(gap(before))}</td><td className="py-1.5 text-right font-semibold tabular-nums">{exactMoney(gap(after))}</td></tr>
        </tbody>
      </table>
      <p className="mt-3 text-sm font-semibold text-emerald-900">Claims on the optimized returns</p>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-emerald-900">
        {transfers.length ? transfers.map(line => <li key={line}>{line}</li>) : <li>No transferable or shared claim changes were selected.</li>}
        {(['taxpayer', 'spouse'] as const).filter(k => tuition[k].reported > 0).map(k => <li key={k}>
          {k === 'taxpayer' ? 'Your' : 'Your spouse’s'} reported tuition: {exactMoney(tuition[k].reported)}; estimated eligible transfer limit: {exactMoney(tuition[k].transferable)}. {tuition[k].transferable === 0 ? 'The student needs their own tuition claim first; no amount can transfer under the modeled Schedule 11 limit.' : 'Only eligible unused current-year tuition can transfer.'}
        </li>)}
        <li>Already-made RRSP and FHSA contributions and withholding stay with their owners. No extra money is required.</li>
      </ul>
      <p className="mt-2 text-xs text-emerald-800">Only supported, entered claims are modeled. Refund balance is a tie-breaker, not a reason to give up a household refund. Separate benefits are not part of the tax refund.</p>
    </div>
  );
}

function Results({
  result,
  split,
  splitStatus,
  advice,
  adviceStatus,
}: {
  result: CalculateResponse;
  split: ContributionSplit | null;
  splitStatus: 'idle' | 'running' | 'done' | 'error';
  advice: ContributionAdvice | null;
  adviceStatus: Status;
}) {
  const h = result.household;
  const refund = h.refundOrOwing >= 0;
  const notes = result.taxpayer.provincial.notes;

  return (
    <section className="grid gap-5">
      <div
        className={`rounded-2xl p-6 text-white shadow-sm ${refund ? 'bg-emerald-700' : 'bg-rose-700'}`}
      >
        <p className="text-sm font-medium opacity-90">
          {result.spouse ? 'Your household' : 'You'} {refund ? 'should get back' : 'should owe'} about
        </p>
        <p className="mt-1 text-4xl font-bold tabular-nums">{exactMoney(Math.abs(h.refundOrOwing))}</p>
        <p className="mt-2 text-sm opacity-90">
          {result.year} tax year · {result.taxpayer.provincial.name} ·{' '}
          <Link href={provinceGuideHref(result.province)} className="underline underline-offset-2 hover:opacity-100">
            See {result.taxpayer.provincial.name} tax brackets
          </Link>
        </p>
        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <Stat label="Tax already deducted" value={money(h.taxesWithheldTotal)} />
          <Stat label="Total tax" value={money(h.taxPayableTotal)} />
          <Stat label="Benefits paid separately" value={money(h.benefitsPaidSeparatelyTotal)} />
        </div>
      </div>

      <FilingCard result={result} />
      <CwbRrspCard result={result} />

      <AdviceCard status={adviceStatus} advice={advice} couple={!!result.spouse} />

      <SplitCard status={splitStatus} split={split} />

      <div className={`grid gap-5 ${result.spouse ? 'lg:grid-cols-2' : ''}`}>
        <PersonResult title={result.spouse ? 'You' : 'Your return'} r={result.taxpayer} />
        {result.spouse && <PersonResult title="Your spouse" r={result.spouse} />}
      </div>

      {notes.length > 0 && (
        <details className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm">
          <summary className="cursor-pointer font-medium text-slate-800">What this estimate leaves out</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </details>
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

// ---------------------------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------------------------

export default function HomePage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CalculateResponse | null>(null);
  const [advice, setAdvice] = useState<ContributionAdvice | null>(null);
  const [adviceStatus, setAdviceStatus] = useState<Status>('idle');
  const adviceWorker = useRef<Worker | null>(null);
  const adviceRequestId = useRef(0);

  useEffect(() => {
    const worker = new Worker(new URL('../lib/workers/contributionAdvice.worker.ts', import.meta.url));
    worker.onmessage = (e: MessageEvent<{ id: number; advice?: ContributionAdvice; error?: string }>) => {
      if (e.data.id !== adviceRequestId.current) return; // a newer calculation replaced this one
      setAdvice(e.data.advice ?? null);
      setAdviceStatus(e.data.error ? 'error' : 'done');
    };
    adviceWorker.current = worker;
    return () => worker.terminate();
  }, []);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  const [household, setHousehold] = useState<HouseholdForm>({
    province: 'ON',
    year: DEFAULT_YEAR,
    maritalStatus: 'single',
    rentPaid: '',
    propertyTaxPaid: '',
    northernOntario: false,
    savingsBudget: '',
  });
  const [taxpayer, setTaxpayer] = useState<PersonForm>(() => emptyPerson());
  const [spouse, setSpouse] = useState<PersonForm>(() => emptyPerson());
  const hasSpouse = household.maritalStatus !== 'single';

  const request: CalculateRequest = useMemo(() => {
    const base: CalculateRequest = {
      year: household.year,
      province: household.province,
      household: {
        maritalStatus: household.maritalStatus,
        claimant: 'taxpayer',
        rentPaid: toNumber(household.rentPaid),
        propertyTaxPaid: toNumber(household.propertyTaxPaid),
        northernOntario: household.northernOntario,
        savingsBudget: toNumber(household.savingsBudget),
      },
      taxpayer: personToInput(taxpayer, household.province),
    };
    if (hasSpouse) base.spouse = personToInput(spouse, household.province);
    return base;
  }, [household, taxpayer, spouse, hasSpouse]);

  function submit() {
    setError(null);
    if (toNumber(taxpayer.age) <= 0 || (hasSpouse && toNumber(spouse.age) <= 0)) {
      setError(hasSpouse ? 'Enter both ages to calculate.' : 'Enter your age to calculate.');
      return;
    }
    adviceRequestId.current += 1;
    setLoading(true);
    setAdvice(null);
    setAdviceStatus('idle');
    try {
      const res = calculate(request);
      setResult(res);
      if (adviceWorker.current && (request.household.savingsBudget ?? 0) > 0) {
        setAdviceStatus('running');
        adviceWorker.current.postMessage({ id: adviceRequestId.current, request });
      }
      requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (e: any) {
      setResult(null);
      setError(e?.message ?? 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }

  const setH = <K extends keyof HouseholdForm>(key: K, v: HouseholdForm[K]) => setHousehold((s) => ({ ...s, [key]: v }));

  const errorBox = error && (
    <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
      {error}
    </div>
  );

  return (
    <main className="grid gap-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Estimate your tax refund</h1>
        <p className="mt-2 text-slate-600">
          For 2025 or 2026, in any province or territory. Takes a few minutes; nothing you enter leaves your browser.{' '}
          <Link href="/guides" className="font-medium text-emerald-700 underline underline-offset-2 hover:text-emerald-800">
            Browse tax guides
          </Link>
        </p>
      </div>

      <Card step={1} title="Your household" subtitle="Where you lived on December 31 and who you file with">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Province or territory">
            <select className={inputClass} value={household.province} onChange={(e) => setH('province', e.target.value as ProvinceCode)}>
              {PROVINCES.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tax year">
            <select className={inputClass} value={household.year} onChange={(e) => setH('year', Number(e.target.value))}>
              {SUPPORTED_YEARS.map((y) => (
                <option key={y} value={y}>
                  {y}
                  {y === 2026 ? ' (preliminary, filed in 2027)' : ''}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div>
          <span className="block text-sm font-medium text-slate-800">Marital status</span>
          <div className="mt-1.5 inline-flex rounded-lg border border-slate-300 bg-slate-50 p-1" role="radiogroup">
            {(
              [
                ['single', 'Single'],
                ['married', 'Married'],
                ['commonlaw', 'Common-law'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={household.maritalStatus === value}
                onClick={() => setH('maritalStatus', value)}
                className={`rounded-md px-4 py-1.5 text-sm font-medium transition ${
                  household.maritalStatus === value ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Rent paid this year" hint="For your main home, household total">
            <MoneyInput value={household.rentPaid} onChange={(v) => setH('rentPaid', v)} />
          </Field>
          <Field label="Property tax paid this year" hint="If you own your home">
            <MoneyInput value={household.propertyTaxPaid} onChange={(v) => setH('propertyTaxPaid', v)} />
          </Field>
          <Field
            label="Additional RRSP/FHSA budget (optional)"
            hint="Leave blank or enter $0 to optimize only existing tax return claims. Enter a positive amount only to model new contributions."
          >
            <MoneyInput value={household.savingsBudget} onChange={(v) => setH('savingsBudget', v)} />
          </Field>
          {household.province === 'ON' && (
            <Toggle
              label="Lived in Northern Ontario"
              hint="For the Northern Ontario energy credit"
              checked={household.northernOntario}
              onChange={(v) => setH('northernOntario', v)}
            />
          )}
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center">
          <SubmitButton loading={loading} onClick={submit} />
          <span className="text-xs text-slate-500">Everything stays in your browser. Nothing is sent or saved.</span>
        </div>
        {errorBox}
      </Card>

      <Card step={2} title={hasSpouse ? 'You' : 'Your income and claims'} subtitle="Leave anything that doesn't apply blank">
        <PersonFields person={taxpayer} setPerson={setTaxpayer} isSpouse={false} province={household.province} />
      </Card>

      {hasSpouse && (
        <Card
          step={3}
          title="Your spouse or partner"
          subtitle="We compare eligible existing claims to maximize the combined refund and minimize the gap on ties"
        >
          <PersonFields person={spouse} setPerson={setSpouse} isSpouse province={household.province} />
        </Card>
      )}

      <div className="grid gap-3">
        <div className="flex justify-center">
          <SubmitButton loading={loading} onClick={submit} />
        </div>
        {errorBox}
      </div>

      <div ref={resultsRef} className="scroll-mt-20">
        {result && (
          <Results result={result} split={advice?.projection ?? null} splitStatus={result.spouse ? adviceStatus : 'idle'} advice={advice} adviceStatus={adviceStatus} />
        )}
      </div>

      <GuideLinks />
    </main>
  );
}

