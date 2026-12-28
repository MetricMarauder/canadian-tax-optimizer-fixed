import type { Metadata } from 'next';
import Link from '@/components/SiteLink';
import { Prose } from '@/components/Prose';
import { POLICIES_UPDATED, SITE_NAME } from '@/lib/site';
import { adsEnabled } from '@/lib/advertising';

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
      {adsEnabled() ? (
        <>
          <p>We use optional Google AdSense advertising on educational tax guides. The calculator and RRSP/TFSA planner do not load advertising scripts. No tax inputs are sent to advertising partners.</p>
          <p>If you allow guide advertising, Google and its advertising partners may use cookies, IP addresses, device information and information about guide visits to serve and measure ads, including personalization depending on your settings. See <a href="https://policies.google.com/technologies/partner-sites">how Google uses information from partner sites</a>.</p>
          <p>You can decline guide advertising or disable it on any guide. Your site-level choice is stored for the browser session. You can also manage Google advertising preferences at <a href="https://adssettings.google.com/">Google ad settings</a> and use the privacy controls provided by Google where applicable.</p>
        </>
      ) : (
        <p>Advertising is currently disabled. We do not load advertising scripts or set advertising cookies. Before enabling optional ads on educational guides, we will disclose the advertising partners and offer privacy choices. Calculator inputs will remain on your device.</p>
      )}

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

