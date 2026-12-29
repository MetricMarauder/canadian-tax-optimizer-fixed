import type { Metadata } from 'next';
import Link from '@/components/SiteLink';
import { DataTable, GuideShell, Note } from '@/components/GuideShell';
import { money, pct } from '@/lib/guides';
import { SITE_NAME } from '@/lib/site';
import { getConfig } from '@/lib/tax/config';

export const metadata: Metadata = {
  title: `Canada Workers Benefit: amounts and eligibility | ${SITE_NAME}`,
  description:
    'Canada Workers Benefit maximum amounts, income ranges and disability supplement for 2025 to 2027, and who qualifies.',
};

export default function CwbPage() {
  const c25 = getConfig(2025).benefits.cwb;
  const c26 = getConfig(2026).benefits.cwb;
  const c27 = getConfig(2027).benefits.cwb;

  return (
    <GuideShell
      title="Canada Workers Benefit: amounts and eligibility"
      intro={
        <p>
          The Canada Workers Benefit (CWB) is a refundable tax credit for people working on a low income. Because
          it&apos;s refundable, you get it even if you owe no tax: up to <strong>{money(c25.singleMax)}</strong> for a
          single person and <strong>{money(c25.familyMax)}</strong> for a family for 2025.
        </p>
      }
      related={['/guides/why-refund-different', '/guides/basic-personal-amount', '/guides/cpp-ei-rates']}
    >
      <h2>Amounts</h2>
      <DataTable
        head={['', '2025', '2026 (estimate)', '2027 (current-law estimate)']}
        rows={[
          ['Maximum, single', money(c25.singleMax), money(c26.singleMax), money(c27.singleMax)],
          ['Starts going down at (single)', money(c25.singlePhaseoutStart), money(c26.singlePhaseoutStart), money(c27.singlePhaseoutStart)],
          ['Reaches zero at (single)', money(c25.singlePhaseoutEnd), money(c26.singlePhaseoutEnd), money(c27.singlePhaseoutEnd)],
          ['Maximum, family', money(c25.familyMax), money(c26.familyMax), money(c27.familyMax)],
          ['Starts going down at (family)', money(c25.familyPhaseoutStart), money(c26.familyPhaseoutStart), money(c27.familyPhaseoutStart)],
          ['Reaches zero at (family)', money(c25.familyPhaseoutEnd), money(c26.familyPhaseoutEnd), money(c27.familyPhaseoutEnd)],
          ['Disability supplement, maximum', money(c25.disabilityMax), money(c26.disabilityMax), money(c27.disabilityMax)],
        ]}
      />
      <Note>
        2026 figures and some 2027 amounts remain estimates. The 2027 basic amounts reflect current law as described in Budget 2026. Proposed Build Canada Workers Benefit enhancements are not included. Alberta, Quebec and Nunavut set their
        own CWB amounts, so the general figures above differ from their province-specific calculations.
      </Note>

      <h2>How it&apos;s calculated</h2>
      <p>
        The benefit builds up at {pct(c25.phaseInRate)} of working income above {money(c25.workingIncomeBase)} until
        it reaches the maximum. Schedule 6 adjusts each person's net income for UCCB, RDSP and elected exempt income. For eligible couples, the secondary earner exemption is limited to the lower working-income earner’s working income, adjusted net income and the annual maximum ({money(c25.secondaryEarnerExemption)} in 2025). Once adjusted family net income passes the threshold
        above, it&apos;s reduced by {pct(c25.phaseOutRate)} of the extra income until it reaches zero. RRSP and FHSA
        deductions lower that net income, which can increase your CWB.
      </p>

      <p><a href="https://www.canada.ca/en/revenue-agency/services/forms-publications/forms/5000-s6.html">Official CRA Schedule 6 (general federal form)</a></p>
      <h2>Who qualifies</h2>
      <ul>
        <li>You&apos;re a resident of Canada for the whole year and have working income.</li>
        <li>
          You&apos;re {c25.minimumAge} or older on December 31, or you live with your spouse or your child.
        </li>
        <li>
          You weren&apos;t a full-time student for more than 13 weeks of the year, unless you have an eligible
          dependant.
        </li>
        <li>You weren&apos;t in prison for 90 days or more during the year.</li>
      </ul>
      <p>
        Only one spouse claims the family amount. If both spouses qualify for the disability supplement, both can get
        it.
      </p>

      <h2>When it&apos;s paid</h2>
      <p>
        You claim the CWB on your tax return (line 45300) and eligible advance payments are reconciled on line 41500, capped at the current CWB claim. If you got it the year before, CRA
        also pays part of the previous year's entitlement in advance during the year. The actual RC210 slip amounts, not an assumed half of the current year's benefit, determine the adjustment.
      </p>
      <p>
        The <Link href="/">calculator</Link> includes the CWB in your refund and, for couples, picks the spouse who
        should claim it.
      </p>
    </GuideShell>
  );
}

