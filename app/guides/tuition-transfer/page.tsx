import type { Metadata } from 'next';
import Link from '@/components/SiteLink';
import { GuideShell, Note } from '@/components/GuideShell';
import { money, pct } from '@/lib/guides';
import { SITE_NAME } from '@/lib/site';
import { getConfig } from '@/lib/tax/config';

export const metadata: Metadata = {
  title: `Transferring tuition credits to a spouse or parent | ${SITE_NAME}`,
  description:
    'How students transfer up to $5,000 of tuition to a spouse, parent or grandparent, and when carrying it forward is better.',
};

const MAX = 5000;

export default function TuitionTransferPage() {
  const rate = getConfig(2026).federal.lowestRate;
  return (
    <GuideShell
      title="Transferring tuition credits to a spouse or parent"
      intro={
        <p>
          Students often have more tuition credits than they can use, because their income is low. Up to{' '}
          {money(MAX)} of the current year&apos;s federal tuition amount can be transferred to someone who can use it,
          which saves up to <strong>{money(MAX * rate)}</strong> of federal tax in 2026.
        </p>
      }
      related={['/guides/donations-couples', '/guides/basic-personal-amount', '/guides/why-refund-different']}
    >
      <h2>Who can receive it</h2>
      <ul>
        <li>The student&apos;s spouse or common-law partner, or</li>
        <li>a parent or grandparent of the student or of the student&apos;s spouse.</li>
      </ul>
      <p>If the student has a spouse who claims the transfer, it can&apos;t also go to a parent.</p>

      <h2>How much can be transferred</h2>
      <ol>
        <li>The student first uses their tuition amount to bring their own tax down to zero.</li>
        <li>
          From what&apos;s left of <em>this year&apos;s</em> tuition, up to {money(MAX)} can be transferred.
        </li>
        <li>Anything still left carries forward for the student to use in a future year.</li>
      </ol>
      <p>
        The student signs the transfer section of their T2202 slip, and both people report it on their returns. The
        transferred amount is worth {pct(rate)} of its value in federal tax for 2026.
      </p>

      <Note>
        Tuition carried forward from earlier years can&apos;t be transferred: only the student can use it. Some
        provinces, including Ontario, no longer have their own tuition credit, so the transfer may only reduce federal
        tax.
      </Note>

      <h2>Transfer now, or carry forward?</h2>
      <p>
        Transferring gets a refund this year. Carrying forward keeps the full credit for the student, which can be
        worth more once they&apos;re working and paying tax at a higher rate. If the student expects a well-paid job
        soon, carrying forward can make sense; if the family needs the money now, transferring usually wins.
      </p>
      <p>
        For couples, the <Link href="/">calculator</Link> works out how much tuition to move between you to get the
        biggest combined refund.
      </p>
    </GuideShell>
  );
}

