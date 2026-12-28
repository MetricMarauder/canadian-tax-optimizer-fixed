import type { Metadata } from 'next';
import Link from '@/components/SiteLink';
import { DataTable, GuideShell, Note } from '@/components/GuideShell';
import { SITE_NAME } from '@/lib/site';
import { FHSA_ANNUAL_LIMIT } from '@/lib/tax/contributionSplit';
import { money } from '@/lib/guides';

export const metadata: Metadata = {
  title: `FHSA vs RRSP for your first home | ${SITE_NAME}`,
  description:
    'First Home Savings Account and RRSP compared: contribution limits, deductions, withdrawals, and using both to buy one home.',
};

export default function FhsaVsRrspPage() {
  const lifetime = FHSA_ANNUAL_LIMIT * 5;
  return (
    <GuideShell
      title="FHSA vs RRSP for your first home"
      intro={
        <p>
          Both accounts give you a tax deduction when you put money in. The difference is what happens when you take it
          out for a home: an FHSA withdrawal is tax-free and never has to be paid back, while money borrowed from your
          RRSP has to be repaid.
        </p>
      }
      related={['/guides/spousal-rrsp', '/guides/federal-tax-brackets', '/guides/why-refund-different']}
    >
      <DataTable
        head={['', 'FHSA', 'RRSP (Home Buyers’ Plan)']}
        rows={[
          ['Contributions deductible?', 'Yes', 'Yes'],
          ['Yearly limit', `${money(FHSA_ANNUAL_LIMIT)}`, '18% of last year’s earned income, up to the yearly maximum'],
          ['Lifetime limit', money(lifetime), 'None'],
          ['Unused room carries forward', `Up to ${money(FHSA_ANNUAL_LIMIT)}`, 'Yes, all of it'],
          ['Home withdrawal', 'Tax-free, no repayment', 'Up to $60,000, repaid over 15 years'],
          ['First 60 days of the year count for last year?', 'No', 'Yes'],
        ]}
      />

      <h2>FHSA basics</h2>
      <ul>
        <li>
          You must be a Canadian resident, at least 18, and a first-time home buyer: you (and your spouse) haven&apos;t
          lived in a home either of you owned in the current year or the previous four calendar years.
        </li>
        <li>
          Room only starts building once you open an account. Opening one early, even with a small deposit, starts the
          clock.
        </li>
        <li>
          You can carry forward up to {money(FHSA_ANNUAL_LIMIT)} of unused room, so the most you can contribute in one
          year is {money(FHSA_ANNUAL_LIMIT * 2)}.
        </li>
        <li>
          If you don&apos;t buy a home, you can move the money to your RRSP tax-free without using RRSP room. The
          account must close after 15 years, or by the end of the year you turn 71.
        </li>
      </ul>

      <h2>Which should you use first?</h2>
      <p>
        For a first home, the FHSA usually wins: you get the same kind of deduction as an RRSP, and the withdrawal is
        tax-free with no repayment. Many buyers fill the FHSA first, then use the RRSP Home Buyers&apos; Plan for more.
      </p>
      <p>
        You can use <strong>both</strong> for the same home. A couple who are both first-time buyers can each have an
        FHSA and each use the Home Buyers&apos; Plan.
      </p>

      <Note>
        FHSA and RRSP contributions don&apos;t have to be deducted in the year you make them. If your income is
        unusually low this year, carrying the deduction forward to a higher-income year can save more tax.
      </Note>

      <h2>Couples</h2>
      <p>
        Each spouse has their own FHSA and their own limit; there&apos;s no spousal FHSA. If you both contribute, the{' '}
        <Link href="/">calculator</Link> checks whether shifting how much each of you deducts would raise your
        combined refund.
      </p>
    </GuideShell>
  );
}

