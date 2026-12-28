import type { Metadata } from 'next';
import Link from '@/components/SiteLink';
import { GuideShell, Note } from '@/components/GuideShell';
import { SITE_NAME } from '@/lib/site';

export const metadata: Metadata = {
  title: `Spousal RRSP: which spouse should contribute? | ${SITE_NAME}`,
  description:
    'How a spousal RRSP works, who gets the deduction, the three-year withdrawal rule, and how couples decide who should contribute.',
};

export default function SpousalRrspPage() {
  return (
    <GuideShell
      title="Spousal RRSP: which spouse should contribute?"
      intro={
        <p>
          A spousal RRSP lets one spouse put money into an RRSP owned by the other. The contributor gets the tax
          deduction now, and the money is taxed in the other spouse&apos;s hands when it&apos;s taken out later. For
          couples with different incomes, that can mean a bigger refund today and less tax in retirement.
        </p>
      }
      related={['/guides/fhsa-vs-rrsp', '/guides/federal-tax-brackets', '/guides/donations-couples']}
    >
      <h2>How it works</h2>
      <ul>
        <li>
          <strong>The contributor</strong> (usually the higher earner) makes the deposit and claims the deduction.
          It uses <em>their</em> RRSP deduction limit, not their spouse&apos;s.
        </li>
        <li>
          <strong>The spouse</strong> (the annuitant) owns the account. Withdrawals are normally taxed as their
          income.
        </li>
        <li>
          Contributing to a spousal RRSP doesn&apos;t use up the spouse&apos;s own RRSP room. They can still
          contribute to their own RRSP.
        </li>
        <li>
          Contributions made in the first 60 days of a year can be deducted on the previous year&apos;s return, just
          like a regular RRSP.
        </li>
      </ul>

      <h2>Who should contribute?</h2>
      <p>
        An RRSP deduction saves tax at the contributor&apos;s highest tax rate. So when one spouse earns a lot more,
        it usually pays for that spouse to claim the deduction, whether the money goes into their own RRSP or a
        spousal one.
      </p>
      <p>
        The spousal part matters for later. If most retirement savings sit with the higher earner, their withdrawals
        stack on top of their pension income and get taxed at a higher rate. Putting some savings in the lower
        earner&apos;s name evens out retirement income so more of it is taxed at lower rates.
      </p>
      <p>
        It&apos;s not always that simple. Deductions also change income-tested credits and benefits, like the Canada
        Workers Benefit or the GST/HST credit. The{' '}
        <Link href="/">calculator</Link> checks every split of your household&apos;s RRSP and FHSA deductions, within each
        person&apos;s limit, and tells you if a different split would increase your combined refund.
      </p>

      <h2>The three-year rule</h2>
      <p>
        If the spouse withdraws money from a spousal RRSP, and the contributor made spousal contributions in that
        year or either of the two previous calendar years, the withdrawal is taxed back to the contributor, up to the
        amount of those recent contributions. This stops couples from contributing at a high rate and withdrawing
        right away at a low one.
      </p>
      <Note>
        The rule counts calendar years, not 36 months. A contribution made in December counts as a full year, so plan
        withdrawals around it. There are exceptions, for example when a couple separates or the contributor dies.
      </Note>

      <h2>Other things to know</h2>
      <ul>
        <li>
          You can keep contributing to a spousal RRSP until the end of the year your spouse turns 71, even if
          you&apos;re older.
        </li>
        <li>
          Once you&apos;re both 65, eligible pension income can be split on your tax returns anyway. A spousal RRSP is
          still useful before 65, and for flexibility in how much income each of you draws.
        </li>
        <li>
          Check your RRSP deduction limit on your latest CRA notice of assessment, or in CRA My Account, before
          contributing.
        </li>
      </ul>
    </GuideShell>
  );
}

