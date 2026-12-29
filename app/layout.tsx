import './globals.css';
import type { Metadata } from 'next';
import Link from '@/components/SiteLink';
import { SiteHeader } from '@/components/SiteHeader';
import { GUIDES, provinceGuideHref } from '@/lib/guides';
import { SITE_URL } from '@/lib/site';
import { ADVERTISING, validPublisher } from '@/lib/advertising';
import { PROVINCES } from '@/lib/tax/config';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  ...(validPublisher(ADVERTISING.publisherId) ? { other: { 'google-adsense-account': ADVERTISING.publisherId } } : {}),
  title: 'Canadian Tax Refund Estimator (2025–2027)',
  description:
    'Free, private tax refund estimator for 2025 to 2027, for every province and territory. Optimizes credits between spouses. Not filing software.',
};

const SITE_LINKS = [
  ['/', 'Calculator'],
  ['/rrsp-vs-tfsa', 'RRSP vs TFSA planner'],
  ['/guides', 'All tax guides'],
  ['/about', 'About'],
  ['/privacy', 'Privacy'],
  ['/disclaimer', 'Disclaimer'],
  ['/contact', 'Contact'],
] as const;

function FooterColumn({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <div>
      <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h2>
      <ul className="mt-2 space-y-1.5">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="text-sm text-slate-600 hover:text-emerald-800">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <SiteHeader />
        <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
          {children}
          <footer className="mt-12 border-t border-slate-200 pt-8">
            <div className="grid gap-8 sm:grid-cols-3">
              <FooterColumn title="Guides" links={GUIDES.map((g) => ({ href: g.href, label: g.title }))} />
              <FooterColumn
                title="Tax brackets by province"
                links={PROVINCES.map((p) => ({ href: provinceGuideHref(p.code), label: p.name }))}
              />
              <FooterColumn title="Site" links={SITE_LINKS.map(([href, label]) => ({ href, label }))} />
            </div>
            <p className="mt-8 text-xs text-slate-500">
              This is an estimate for planning, not filing software or tax advice. Results can differ from CRA or
              Revenu Québec because of missing slips, special rules and rounding. Some 2026 and 2027 figures are preliminary and will
              be updated when final amounts are published.
            </p>
          </footer>
        </div>
      </body>
    </html>
  );
}

