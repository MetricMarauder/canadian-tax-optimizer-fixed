import type { Metadata } from 'next';
import Link from '@/components/SiteLink';
import { DataTable, GuideShell } from '@/components/GuideShell';
import { money, pct, provinceGuideHref } from '@/lib/guides';
import { SITE_NAME } from '@/lib/site';
import { getConfig, getProvince, PROVINCES, type ProvinceConfig, type TaxYearConfig } from '@/lib/tax/config';

export const metadata: Metadata = {
  title: `Basic personal amount by province 2025 to 2027 | ${SITE_NAME}`,
  description:
    'The basic personal amount for every Canadian province and territory in 2025 to 2027, plus the federal amount.',
};

function bpa(cfg: TaxYearConfig, p: ProvinceConfig): number {
  const b = p.basicPersonalAmount as { base?: number; followsFederal?: boolean };
  return b.followsFederal ? cfg.federal.basicPersonalAmount.base : b.base ?? 0;
}

export default function BpaPage() {
  const c25 = getConfig(2025);
  const c26 = getConfig(2026);
  const c27 = getConfig(2027);
  const rows = PROVINCES.map((p) => {
    const a = getProvince(c26, p.code);
    return { code: p.code, name: p.name, v27: bpa(c27, getProvince(c27, p.code)), v26: bpa(c26, a), v25: bpa(c25, getProvince(c25, p.code)), rate: a.lowestRate };
  }).sort((x, y) => y.v26 - x.v26);
  const highest = rows[0];
  const lowest = rows[rows.length - 1];

  return (
    <GuideShell
      title="Basic personal amount by province (2025 to 2027)"
      intro={
        <p>
          The basic personal amount lets you earn a set amount of income before tax applies. There&apos;s a federal
          amount, and each province and territory sets its own. For 2026 it ranges from {money(lowest.v26)} in{' '}
          {lowest.name} to {money(highest.v26)} in {highest.name}.
        </p>
      }
      related={['/guides/federal-tax-brackets', '/guides/why-refund-different', '/guides/cpp-ei-rates']}
    >
      <DataTable
        head={['', '2027', '2026', '2025', 'Lowest rate (2026)']}
        rows={[
          [
            'Federal',
            money(c27.federal.basicPersonalAmount.base),
            money(c26.federal.basicPersonalAmount.base),
            money(c25.federal.basicPersonalAmount.base),
            pct(c26.federal.lowestRate),
          ],
          ...rows.map((r) => [r.name, money(r.v27), money(r.v26), money(r.v25), pct(r.rate)]),
        ]}
      />

      <h2>What it&apos;s worth</h2>
      <p>
        The basic personal amount is a non-refundable credit, worth the lowest tax rate times the amount. For 2026 the
        federal amount saves up to {money(c26.federal.basicPersonalAmount.base * c26.federal.lowestRate)} of federal
        tax. A province&apos;s amount works the same way, using its own lowest rate from the table above.
      </p>
      <p>
        Because it&apos;s non-refundable, it can reduce your tax to zero but won&apos;t pay you anything beyond that.
        If one spouse has little or no income, the other can often claim the <em>spouse or common-law partner
        amount</em> instead, which the calculator works out for couples automatically.
      </p>

      <h2>Higher incomes</h2>
      <p>
        The federal amount shrinks for high earners, from {money(c26.federal.basicPersonalAmount.base)} down to{' '}
        {money(c26.federal.basicPersonalAmount.min)} between {money(c26.federal.basicPersonalAmount.phaseoutStart)} and{' '}
        {money(c26.federal.basicPersonalAmount.phaseoutEnd)} of net income in 2026. Some provinces have their own
        reductions too.
      </p>

      <h2>Brackets for your province</h2>
      <p className="flex flex-wrap gap-x-4 gap-y-1">
        {PROVINCES.map((p) => (
          <Link key={p.code} href={provinceGuideHref(p.code)}>
            {p.name}
          </Link>
        ))}
      </p>
    </GuideShell>
  );
}

