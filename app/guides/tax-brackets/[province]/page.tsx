import type { Metadata } from 'next';
import Link from '@/components/SiteLink';
import { notFound } from 'next/navigation';
import { BracketTable, GuideShell, Note } from '@/components/GuideShell';
import { money, pct, provinceFromSlug, provinceSlug } from '@/lib/guides';
import { SITE_NAME } from '@/lib/site';
import { getConfig, getProvince, PROVINCES, type ProvinceCode, type ProvinceConfig } from '@/lib/tax/config';

export const dynamicParams = false;

export function generateStaticParams() {
  return PROVINCES.map((p) => ({ province: provinceSlug(p.code) }));
}

function load(slug: string) {
  const code = provinceFromSlug(slug);
  if (!code) return undefined;
  const y25 = getConfig(2025);
  const y26 = getConfig(2026);
  const y27 = getConfig(2027);
  return { code, y25, y26, y27, p27: getProvince(y27, code), p25: getProvince(y25, code), p26: getProvince(y26, code) };
}

type Props = { params: Promise<{ province: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { province } = await params;
  const d = load(province);
  if (!d) return {};
  return {
    title: `${d.p26.name} tax brackets 2025 to 2027 | ${SITE_NAME}`,
    description: `${d.p26.name} income tax rates and brackets for 2025 to 2027, the basic personal amount, and the credits and benefits that apply.`,
  };
}

function bpa(p: ProvinceConfig, federalBase: number): string {
  const b = p.basicPersonalAmount as { base?: number; followsFederal?: boolean };
  return b.followsFederal ? `${money(federalBase)} (matches the federal amount)` : money(b.base ?? 0);
}

export default async function ProvinceBracketsPage({ params }: Props) {
  const { province } = await params;
  const d = load(province);
  if (!d) notFound();
  const { code, y25, y26, y27, p25, p26, p27 } = d;
  const name = p26.name;
  const top26 = p26.brackets[p26.brackets.length - 1].rate;
  const isQC = code === 'QC';
  const isON = code === 'ON';
  const benefits = p26.benefits.map((b) => b.name);

  return (
    <GuideShell
      title={`${name} tax brackets for 2025 to 2027`}
      intro={
        <p>
          {name} taxes income at rates from <strong>{pct(p26.lowestRate)}</strong> to <strong>{pct(top26)}</strong> in
          2026, on top of federal tax. Here are the brackets for all three years and the main credits that apply in {name}.
        </p>
      }
      related={['/guides/federal-tax-brackets', '/guides/basic-personal-amount', '/guides/why-refund-different']}
    >
      <h2>{name} brackets</h2>
      <p>
        Each rate applies only to the income inside its range. Moving into a higher bracket never reduces your
        take-home pay; only the extra dollars are taxed at the higher rate.
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        <BracketTable brackets={p27.brackets} caption="2027" />
        <BracketTable brackets={p26.brackets} caption="2026" />
        <BracketTable brackets={p25.brackets} caption="2025" />
      </div>
      {isQC && (
        <Note>
          Quebec residents file a separate provincial return with Revenu Québec. They also get a 16.5% reduction
          (the Quebec abatement) on their basic federal tax.
        </Note>
      )}

      <h2>Basic personal amount</h2>
      <p>
        The basic personal amount is the income you can earn before {name} tax applies. It&apos;s{' '}
        <strong>{bpa(p27, y27.federal.basicPersonalAmount.base)}</strong> for 2027, {bpa(p26, y26.federal.basicPersonalAmount.base)} for 2026 and{' '}
        {bpa(p25, y25.federal.basicPersonalAmount.base)} for 2025. See how this compares in the{' '}
        <Link href="/guides/basic-personal-amount">basic personal amount by province</Link> table.
      </p>

      {isON && p26.surtax && p26.healthPremium && (
        <>
          <h2>Ontario surtax and health premium</h2>
          <p>Ontario adds two extra charges that most provinces don&apos;t have:</p>
          <ul>
            <li>
              <strong>Surtax:</strong> if your basic Ontario tax is over {money(p26.surtax[0].threshold)}, you pay an
              extra {pct(p26.surtax[0].rate)} of the amount above that, plus another {pct(p26.surtax[1].rate)} above{' '}
              {money(p26.surtax[1].threshold)} (2026 thresholds; 2027 thresholds are {money(p27.surtax![0].threshold)} and {money(p27.surtax![1].threshold)}). This makes Ontario&apos;s top rates higher than the
              brackets alone suggest.
            </li>
            <li>
              <strong>Ontario Health Premium:</strong> starts once taxable income passes{' '}
              {money(p26.healthPremium[0].from)} and rises to a maximum of{' '}
              {money(p26.healthPremium[p26.healthPremium.length - 1].max)} a year.
            </li>
          </ul>
          {p26.lift && (
            <p>
              Lower-income workers can get up to {money(p26.lift.max)} back through the Low-income Individuals and
              Families Tax (LIFT) credit, which is reduced once income passes {money(p26.lift.individualThreshold)}{' '}
              (or {money(p26.lift.familyThreshold)} for a couple).
            </p>
          )}
        </>
      )}

      {benefits.length > 0 && (
        <>
          <h2>{name} credits and benefits the calculator includes</h2>
          <ul>
            {benefits.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </>
      )}

      {p26.notes.length > 0 && (
        <>
          <h2>Estimates and limits for {name}</h2>
          <ul>
            {p26.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </>
      )}

      <h2>Other provinces and territories</h2>
      <p className="flex flex-wrap gap-x-4 gap-y-1">
        {PROVINCES.filter((p) => p.code !== code).map((p) => (
          <Link key={p.code} href={`/guides/tax-brackets/${provinceSlug(p.code as ProvinceCode)}`}>
            {p.name}
          </Link>
        ))}
      </p>
    </GuideShell>
  );
}

