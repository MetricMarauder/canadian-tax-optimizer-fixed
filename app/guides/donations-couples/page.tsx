import type { Metadata } from 'next';
import Link from '@/components/SiteLink';
import { DataTable, GuideShell, Note } from '@/components/GuideShell';
import { money, pct } from '@/lib/guides';
import { SITE_NAME } from '@/lib/site';
import { getConfig } from '@/lib/tax/config';

export const metadata: Metadata = {
  title: `Claiming charitable donations as a couple | ${SITE_NAME}`,
  description:
    'Why pooling both spouses’ donations on one return gets a bigger tax credit, how the $200 threshold works, and carrying donations forward.',
};

export default function DonationsCouplesPage() {
  const d = getConfig(2026).federal.donationCredit;
  const credit = (amt: number) => Math.min(amt, 200) * d.first200Rate + Math.max(0, amt - 200) * d.over200Rate;
  const each = 300;
  const separate = credit(each) * 2;
  const pooled = credit(each * 2);

  return (
    <GuideShell
      title="Claiming charitable donations as a couple"
      intro={
        <p>
          Spouses and common-law partners can combine their donation receipts and claim them on one return. Because
          the credit is much bigger on donations over $200, pooling them almost always gets you more back.
        </p>
      }
      related={['/guides/tuition-transfer', '/guides/spousal-rrsp', '/guides/federal-tax-brackets']}
    >
      <h2>How the federal donation credit works (2026)</h2>
      <ul>
        <li>
          The first $200 of donations gets a credit of <strong>{pct(d.first200Rate)}</strong>.
        </li>
        <li>
          Everything above $200 gets <strong>{pct(d.over200Rate)}</strong>, or {pct(d.over200TopRate)} on the part
          that matches income above {money(d.topRateIncomeThreshold)}.
        </li>
        <li>Provinces and territories add their own donation credit on top, with their own rates.</li>
      </ul>

      <h2>Why pooling helps</h2>
      <p>
        Claimed separately, each spouse&apos;s first $200 only gets the low rate. Claimed together, only one $200 gets
        the low rate, and everything else gets the higher one.
      </p>
      <DataTable
        caption={`Example: each spouse gives ${money(each)} (federal credit, 2026)`}
        head={['', 'Federal credit']}
        rows={[
          ['Claimed separately', money(separate)],
          ['Pooled on one return', money(pooled)],
          ['Extra from pooling', money(pooled - separate)],
        ]}
      />

      <h2>Which spouse should claim?</h2>
      <p>
        Usually it barely matters, because both spouses get the same federal rates. It starts to matter when one
        spouse has too little tax to use the whole credit (it&apos;s non-refundable), or when one has income in the
        top bracket and qualifies for the {pct(d.over200TopRate)} rate. The <Link href="/">calculator</Link> picks
        the spouse who gets the most from it.
      </p>

      <Note>
        You can carry donations forward for up to five years. Saving up a few small years and claiming them together
        gets more of your donations over the $200 threshold. The yearly claim is generally limited to 75% of net
        income.
      </Note>
    </GuideShell>
  );
}

