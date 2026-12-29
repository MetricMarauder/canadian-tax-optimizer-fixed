import type { Metadata } from 'next';
import Link from '@/components/SiteLink';
import { Prose } from '@/components/Prose';
import { POLICIES_UPDATED, SITE_NAME } from '@/lib/site';

export const metadata: Metadata = {
  title: `Disclaimer | ${SITE_NAME}`,
  description: 'The Canadian Tax Refund Estimator gives estimates for planning only. It is not tax advice or filing software.',
};

export default function DisclaimerPage() {
  return (
    <Prose title="Disclaimer" updated={POLICIES_UPDATED}>
      <p>
        <strong>This site gives estimates for planning only. It is not tax, legal or financial advice, and it is not
        filing software.</strong>
      </p>

      <h2>Estimates, not your actual result</h2>
      <p>
        Your real refund or balance owing is set by the Canada Revenue Agency (and Revenu Québec for Quebec residents)
        when they assess your return. It can differ from this estimate because of:
      </p>
      <ul>
        <li>slips or income you didn&apos;t enter</li>
        <li>credits and situations the calculator doesn&apos;t cover yet (listed under &ldquo;What this estimate leaves out&rdquo; in your results)</li>
        <li>CPP and EI worked out from your income rather than taken from your slips</li>
        <li>rounding, and changes to tax rules</li>
      </ul>
      <p>
        Some 2026 and 2027 figures are preliminary. Some rates and amounts are estimated until governments publish final values,
        and we update them when they do.
      </p>

      <h2>Benefits</h2>
      <p>
        Benefit amounts, such as the GST/HST credit, Canada child benefit and provincial benefits, are estimates. They
        are set by CRA after you file and are paid separately from your refund.
      </p>

      <h2>Suggestions</h2>
      <p>
        Suggestions such as how to split RRSP or FHSA deductions between spouses are general calculations based on
        what you entered. Check them against your own situation, your contribution room on your CRA notice of
        assessment, and current CRA rules before acting.
      </p>

      <h2>Get professional advice for important decisions</h2>
      <p>
        For anything significant, talk to a qualified tax professional, or check directly with the{' '}
        <a href="https://www.canada.ca/en/revenue-agency.html" target="_blank" rel="noopener noreferrer">
          CRA
        </a>
        .
      </p>

      <h2>No warranty</h2>
      <p>
        We work to keep the calculations accurate, but the site is provided &ldquo;as is&rdquo; without any warranty.
        We are not responsible for decisions made based on its results.
      </p>

      <h2>Links and partners</h2>
      <p>
        We may link to other websites, and some links may be affiliate links that pay us a commission at no cost to
        you. These never change how the calculator works out your estimate.
      </p>

      <p>
        Found something that looks wrong? Please <Link href="/contact">let us know</Link>.
      </p>
    </Prose>
  );
}

