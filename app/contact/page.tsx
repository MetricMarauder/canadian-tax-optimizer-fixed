import type { Metadata } from 'next';
import { Prose } from '@/components/Prose';
import { CONTACT_EMAIL, ISSUES_URL, SITE_NAME } from '@/lib/site';

export const metadata: Metadata = {
  title: `Contact | ${SITE_NAME}`,
  description: 'Report a problem, ask a question or suggest a feature for the Canadian Tax Refund Estimator.',
};

export default function ContactPage() {
  return (
    <Prose title="Contact">
      <p>Questions, corrections and feature ideas are all welcome.</p>

      <h2>Report a problem or suggest a feature</h2>
      <p>
        <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
          Open an issue on GitHub
        </a>
        . It&apos;s the fastest way to reach us, and you can follow the fix. A free GitHub account is needed.
      </p>

      {CONTACT_EMAIL && (
        <>
          <h2>Email</h2>
          <p>
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          </p>
        </>
      )}

      <h2>Please don&apos;t send personal tax details</h2>
      <p>
        If you&apos;re reporting a wrong result, describe the situation in round numbers. Never include your SIN,
        full name, address or copies of your slips.
      </p>

      <p className="text-sm text-slate-500">
        We can&apos;t give personal tax advice. For your own situation, contact the CRA or a tax professional.
      </p>
    </Prose>
  );
}
