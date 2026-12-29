import type { Metadata } from 'next';
import Link from '@/components/SiteLink';
import { Prose } from '@/components/Prose';
import { SITE_NAME } from '@/lib/site';

export const metadata: Metadata = {
  title: `About | ${SITE_NAME}`,
  description:
    'A free, private tax refund estimator for every Canadian province and territory, with household optimization for couples.',
};

export default function AboutPage() {
  return (
    <Prose title="About this estimator">
      <p>
        The Canadian Tax Refund Estimator is a free tool that shows roughly what you&apos;ll get back, or owe, when
        you file your taxes. It covers every province and territory for the 2025 to 2027 tax years.
      </p>

      <h2>What it does</h2>
      <ul>
        <li>Works out federal and provincial or territorial tax, including CPP or QPP and EI from your employment income.</li>
        <li>Applies common deductions and credits, such as RRSP, FHSA, tuition, donations, child care and disability.</li>
        <li>Estimates benefits paid during the year, such as the GST/HST credit, Canada child benefit and provincial benefits.</li>
        <li>
          For couples, decides who should claim each transferable credit, and checks whether moving RRSP or FHSA
          deductions between spouses would increase your combined refund.
        </li>
      </ul>

      <h2>Private by design</h2>
      <p>
        All calculations happen in your browser. Your numbers are never sent anywhere. See the{' '}
        <Link href="/privacy">privacy policy</Link>.
      </p>

      <h2>Where the numbers come from</h2>
      <p>
        Tax brackets, credit amounts and benefit rules come from the Canada Revenue Agency, Revenu Québec, Finance
        Canada, and provincial and territorial budgets and finance ministry pages, and are cross-checked against
        published tax tables. 2026 and 2027 values that governments haven&apos;t confirmed yet are marked as estimates and
        updated when final figures come out.
      </p>
      <p>
        The calculator is open source. You can review how every number is worked out on{' '}
        <a href="https://github.com/MetricMarauder/canadian-tax-optimizer-fixed" target="_blank" rel="noopener noreferrer">
          GitHub
        </a>
        .
      </p>

      <h2>Limits</h2>
      <p>
        It&apos;s an estimate, not filing software. Some situations, like self-employment, pension income splitting
        and medical expenses, aren&apos;t covered yet. Read the <Link href="/disclaimer">disclaimer</Link> before
        relying on a result.
      </p>

      <h2>Feedback</h2>
      <p>
        Spotted a mistake or want a feature? <Link href="/contact">Get in touch</Link>.
      </p>
    </Prose>
  );
}

