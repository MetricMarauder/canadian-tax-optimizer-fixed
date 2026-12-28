import type { Metadata } from 'next';
import Link from '@/components/SiteLink';
import { GuideShell } from '@/components/GuideShell';
import { SITE_NAME } from '@/lib/site';

export const metadata: Metadata = {
  title: `Why your tax refund is different than expected | ${SITE_NAME}`,
  description:
    'The common reasons a Canadian tax refund comes in lower than expected, or a balance owing shows up, and how to fix them for next year.',
};

export default function WhyRefundDifferentPage() {
  return (
    <GuideShell
      title="Why your refund is different from what you expected"
      intro={
        <p>
          A refund isn&apos;t a bonus. It&apos;s the difference between the tax taken off your pay during the year and
          the tax you actually owe. When the two don&apos;t line up, these are the usual reasons.
        </p>
      }
      related={['/guides/cpp-ei-rates', '/guides/federal-tax-brackets', '/guides/canada-workers-benefit']}
    >
      <h2>Not enough tax was taken off your pay</h2>
      <ul>
        <li>
          <strong>More than one job.</strong> Each employer deducts tax as if it were your only job, and each one gives
          you the basic personal amount. Together, too little tax comes off.
        </li>
        <li>
          <strong>Income with no tax withheld.</strong> Interest, capital gains, rental or self-employment income and
          some benefits usually have little or no tax taken off.
        </li>
        <li>
          <strong>Your TD1 form.</strong> If you claimed credits on your TD1 that you don&apos;t actually qualify
          for, too little tax is deducted all year.
        </li>
      </ul>

      <h2>Something changed</h2>
      <ul>
        <li>
          <strong>A raise or bonus</strong> pushed part of your income into a higher bracket.
        </li>
        <li>
          <strong>Fewer deductions</strong>: you put less into your RRSP or FHSA than last year.
        </li>
        <li>
          <strong>Your spouse earned more</strong>, which can reduce the spouse amount, the GST/HST credit and other
          income-tested benefits.
        </li>
        <li>
          <strong>Withdrawals</strong> from an RRSP: the tax taken off when you withdraw is often less than the tax
          you end up owing on it.
        </li>
      </ul>

      <h2>It&apos;s there, just not in the refund</h2>
      <ul>
        <li>
          <strong>Benefits are paid separately.</strong> The GST/HST credit, the Canada child benefit and most
          provincial benefits arrive as separate payments during the year, not in your refund.
        </li>
        <li>
          <strong>Money owed to the government.</strong> CRA can keep some or all of a refund to cover a balance from
          an earlier year or other government debts.
        </li>
      </ul>

      <h2>You might get more back</h2>
      <ul>
        <li>
          <strong>Overpaid CPP or EI.</strong> With two or more employers, you may have paid more than the yearly
          maximum. CRA refunds it. See <Link href="/guides/cpp-ei-rates">CPP and EI rates</Link>.
        </li>
        <li>
          <strong>Credits you missed</strong>, such as tuition, donations, medical expenses or the Canada Workers
          Benefit.
        </li>
        <li>
          <strong>Couples:</strong> who claims what matters. Pooling donations, transferring tuition and choosing who
          deducts RRSP contributions can all increase your combined refund.
        </li>
      </ul>

      <h2>Check before you file</h2>
      <p>
        The <Link href="/">calculator</Link> estimates your refund from your slips in a few minutes and shows which
        credits apply. If the result surprises you, it&apos;s worth checking for missing slips before you file.
      </p>
    </GuideShell>
  );
}

