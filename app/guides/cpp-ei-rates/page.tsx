import type { Metadata } from 'next';
import { DataTable, GuideShell, Note } from '@/components/GuideShell';
import { money, pct } from '@/lib/guides';
import { SITE_NAME } from '@/lib/site';
import { getConfig } from '@/lib/tax/config';

export const metadata: Metadata = {
  title: `CPP and EI rates for 2025 to 2027 | ${SITE_NAME}`,
  description:
    'CPP, CPP2 and EI employee contribution rates and maximum earnings for 2025 to 2027, and how they affect your tax.',
};

function maxCpp(p: ReturnType<typeof getConfig>['payroll']) {
  const base = (p.cpp.ympe - p.cpp.basicExemption) * (p.cpp.baseRate + p.cpp.firstEnhancedRate);
  const cpp2 = (p.cpp.yampe - p.cpp.ympe) * p.cpp.cpp2Rate;
  return { base, cpp2 };
}

export default function CppEiPage() {
  const p25 = getConfig(2025).payroll;
  const p26 = getConfig(2026).payroll;
  const p27 = getConfig(2027).payroll;
  const m27 = maxCpp(p27);
  const m25 = maxCpp(p25);
  const m26 = maxCpp(p26);

  return (
    <GuideShell
      title="CPP and EI contribution rates for 2025 to 2027"
      intro={
        <p>
          If you work for an employer, Canada Pension Plan (CPP) contributions and Employment Insurance (EI) premiums
          come off every paycheque. They also lower your income tax: part as a credit, and the enhanced part of CPP
          as a deduction.
        </p>
      }
      related={['/guides/why-refund-different', '/guides/federal-tax-brackets', '/guides/basic-personal-amount']}
    >
      <h2>CPP (employee share)</h2>
      <DataTable
        head={['', '2027', '2026', '2025']}
        rows={[
          ['Maximum pensionable earnings (YMPE)', money(p27.cpp.ympe), money(p26.cpp.ympe), money(p25.cpp.ympe)],
          ['Basic exemption', money(p27.cpp.basicExemption), money(p26.cpp.basicExemption), money(p25.cpp.basicExemption)],
          [
            'Contribution rate',
            pct(p27.cpp.baseRate + p27.cpp.firstEnhancedRate),
            pct(p26.cpp.baseRate + p26.cpp.firstEnhancedRate),
            pct(p25.cpp.baseRate + p25.cpp.firstEnhancedRate),
          ],
          ['Maximum contribution', money(m27.base), money(m26.base), money(m25.base)],
          ['Second ceiling for CPP2 (YAMPE)', money(p27.cpp.yampe), money(p26.cpp.yampe), money(p25.cpp.yampe)],
          ['CPP2 rate', pct(p27.cpp.cpp2Rate), pct(p26.cpp.cpp2Rate), pct(p25.cpp.cpp2Rate)],
          ['Maximum CPP2 contribution', money(m27.cpp2), money(m26.cpp2), money(m25.cpp2)],
        ]}
      />
      <p>
        You contribute on earnings between the basic exemption and the YMPE. CPP2 is a second, smaller contribution
        on earnings between the YMPE and the higher YAMPE. Your employer matches what you pay.
      </p>

      <h2>EI premiums (employee share)</h2>
      <DataTable
        head={['', '2027', '2026', '2025']}
        rows={[
          ['Maximum insurable earnings', money(p27.ei.maxInsurableEarnings), money(p26.ei.maxInsurableEarnings), money(p25.ei.maxInsurableEarnings)],
          ['Premium rate', pct(p27.ei.rate), pct(p26.ei.rate), pct(p25.ei.rate)],
          ['Maximum premium', money(p27.ei.maxInsurableEarnings * p27.ei.rate), money(p26.ei.maxInsurableEarnings * p26.ei.rate), money(p25.ei.maxInsurableEarnings * p25.ei.rate)],
          ['Rate in Quebec', pct(p27.ei.quebecRate), pct(p26.ei.quebecRate), pct(p25.ei.quebecRate)],
        ]}
      />

      <Note>
        Quebec workers contribute to the Quebec Pension Plan (QPP) instead of CPP, at {pct(p26.qpp.baseRate + p26.qpp.firstEnhancedRate)}{' '}
        in 2026, and pay a lower EI rate because they also pay Quebec Parental Insurance Plan (QPIP) premiums of{' '}
        {pct(p26.qpip.rate)}.
      </Note>

      <h2>How they affect your tax</h2>
      <ul>
        <li>
          <strong>Base CPP and EI</strong> give you a non-refundable credit at the lowest tax rate.
        </li>
        <li>
          <strong>Enhanced CPP and CPP2</strong> are a deduction from income, which saves tax at your highest rate.
        </li>
      </ul>

      <h2>Overpaid? You may get it back</h2>
      <p>
        If you had more than one employer, each one deducts CPP and EI as if it were your only job, so you can end up
        paying more than the yearly maximum. CRA refunds the extra when you file. The calculator works out CPP and EI
        from total employment income, so it doesn&apos;t show this overpayment refund.
      </p>
    </GuideShell>
  );
}

