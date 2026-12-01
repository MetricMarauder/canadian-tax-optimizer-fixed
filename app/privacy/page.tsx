import type { Metadata } from 'next';
import Link from 'next/link';
import { Prose } from '@/components/Prose';
import { POLICIES_UPDATED, SITE_NAME } from '@/lib/site';

export const metadata: Metadata = {
  title: `Privacy policy | ${SITE_NAME}`,
  description: 'How the Canadian Tax Refund Estimator handles your information. Your tax inputs never leave your browser.',
};

export default function PrivacyPage() {
  return (
    <Prose title="Privacy policy" updated={POLICIES_UPDATED}>
      <p>
        The short version: <strong>the numbers you enter into the calculator never leave your device.</strong> We
        don&apos;t ask for your name, SIN or email, and we don&apos;t store your tax information anywhere.
      </p>

      <h2>Your tax information</h2>
      <p>
        The calculator runs entirely in your web browser. Your income, deductions and other inputs are processed on
        your own device and are never sent to us or anyone else. When you close or reload the page, they are gone.
      </p>

      <h2>Information collected automatically</h2>
      <p>
        The site is hosted on Cloudflare. Like any web host, Cloudflare processes basic technical information when
        you visit, such as your IP address, browser type and the pages requested, to deliver the site and protect it
        from abuse. See{' '}
        <a href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noopener noreferrer">
          Cloudflare&apos;s privacy policy
        </a>
        .
      </p>
      <p>
        We may use privacy-friendly analytics (such as Cloudflare Web Analytics) to count visits. It does not use
        cookies and does not track you across other websites.
      </p>

      <h2>Cookies and advertising</h2>
      <p>The site does not currently set any cookies.</p>
      <p>
        We plan to show ads to keep the site free. If we do, advertising partners such as Google may use cookies to
        show ads based on your visits to this and other websites. Before that happens, we will update this policy,
        name the partners involved, and ask for your consent where the law requires it. You will be able to opt out
        of personalized ads through{' '}
        <a href="https://adssettings.google.com/" target="_blank" rel="noopener noreferrer">
          Google&apos;s ad settings
        </a>{' '}
        or{' '}
        <a href="https://youradchoices.ca/" target="_blank" rel="noopener noreferrer">
          YourAdChoices.ca
        </a>
        .
      </p>

      <h2>Links to other websites</h2>
      <p>
        Some pages link to other websites, such as the CRA. Their privacy practices are their own, so check their
        policies.
      </p>

      <h2>Children</h2>
      <p>This site is meant for adults filing Canadian taxes and is not directed at children under 13.</p>

      <h2>Your rights</h2>
      <p>
        Because we don&apos;t collect personal information through the calculator, there is usually nothing for us to
        access, correct or delete. If you have a question or concern about privacy, including under Canada&apos;s
        PIPEDA or Quebec&apos;s Law 25, please <Link href="/contact">contact us</Link>.
      </p>

      <h2>Changes to this policy</h2>
      <p>If this policy changes, we will update the date at the top of this page.</p>
    </Prose>
  );
}
