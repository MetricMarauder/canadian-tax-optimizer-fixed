import type { Metadata } from 'next';
import Link from '@/components/SiteLink';
import { BracketTable, GuideShell, Note } from '@/components/GuideShell';
import { money, pct } from '@/lib/guides';
import { SITE_NAME } from '@/lib/site';
import { getConfig } from '@/lib/tax/config';

export const metadata: Metadata = {
  title: `Federal tax brackets 2025 to 2027 | ${SITE_NAME}`,
  description:
    'Canada’s federal income tax brackets and rates for 2025 to 2027, the basic personal amount, and a worked example.',
};

export default function FederalBracketsPage() {
  const c25 = getConfig(2025).federal;
  const c26 = getConfig(2026).federal;
  const c27 = getConfig(2027).federal;
  const b = c26.brackets;

  // Worked example: $80,000 of taxable income in 2026, before credits.
  const income = 80000;
  const first = b[0].upTo!;
  const exampleTax = first * b[0].rate + (income - first) * b[1].rate;

  return (
    <GuideShell
      title="Federal tax brackets for 2025 to 2027"
      intro={
        <p>
          Everyone in Canada pays federal income tax on the same brackets, plus tax to their province or territory.
          For 2026 the federal rates run from <strong>{pct(b[0].rate)}</strong> to{' '}
          <strong>{pct(b[b.length - 1].rate)}</strong>.
        </p>
      }
      related={['/guides/basic-personal-amount', '/guides/cpp-ei-rates', '/guides/why-refund-different']}
    >
      <div className="grid gap-4 md:grid-cols-3">
        <BracketTable brackets={c27.brackets} caption="2027 federal brackets" />
        <BracketTable brackets={c26.brackets} caption="2026 federal brackets" />
        <BracketTable brackets={c25.brackets} caption="2025 federal brackets" />
      </div>
      <Note>
        The lowest federal rate dropped from 15% to 14% on July 1, 2025. Because the cut came mid-year, the 2025 rate
        works out to {pct(c25.lowestRate)} for the whole year. 2026 is the first full year at {pct(c26.lowestRate)}.
      </Note>

      <h2>How brackets work</h2>
      <p>
        Each rate applies only to the slice of income inside its bracket. Earning more never lowers your after-tax
        income: only the dollars above a threshold are taxed at the higher rate.
      </p>
      <p>
        For example, on {money(income)} of taxable income in 2026, the first {money(first)} is taxed at{' '}
        {pct(b[0].rate)} and the remaining {money(income - first)} at {pct(b[1].rate)}. That&apos;s about{' '}
        {money(exampleTax)} of federal tax before credits, and non-refundable credits then reduce it.
      </p>

      <h2>Basic personal amount</h2>
      <p>
        The federal basic personal amount for 2026 is <strong>{money(c26.basicPersonalAmount.base)}</strong> (
        {money(c25.basicPersonalAmount.base)} in 2025). It gives everyone a credit worth {pct(c26.lowestRate)} of
        that amount. For higher incomes it shrinks gradually, starting at {money(c26.basicPersonalAmount.phaseoutStart)}{' '}
        and reaching {money(c26.basicPersonalAmount.min)} once income passes{' '}
        {money(c26.basicPersonalAmount.phaseoutEnd)}.
      </p>

      <p>For 2027, the published federal basic personal amount is {money(c27.basicPersonalAmount.base)}, reducing to {money(c27.basicPersonalAmount.min)} for high incomes.</p>
      <h2>Taxable income vs total income</h2>
      <p>
        Brackets apply to <em>taxable</em> income: total income minus deductions such as RRSP and FHSA contributions,
        union dues and child care expenses. That&apos;s why a deduction saves you tax at your highest bracket rate,
        while a credit (such as the basic personal amount) is usually worth the lowest rate.
      </p>
      <p>
        Provincial tax is calculated separately, on its own brackets. See your{' '}
        <Link href="/guides">province&apos;s brackets</Link>.
      </p>
    </GuideShell>
  );
}

