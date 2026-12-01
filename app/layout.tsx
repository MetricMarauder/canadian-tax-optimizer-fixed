import './globals.css';
import type { Metadata } from 'next';
import Link from 'next/link';
import { SITE_NAME, SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Canadian Tax Refund Estimator (2025–2026)',
  description:
    'Free, private tax refund estimator for 2025 and 2026, for every province and territory. Optimizes credits between spouses. Not filing software.',
};

const NAV = [
  ['/guides', 'Tax guides'],
  ['/about', 'About'],
  ['/privacy', 'Privacy'],
  ['/disclaimer', 'Disclaimer'],
  ['/contact', 'Contact'],
] as const;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
          <header className="mb-8">
            <Link href="/" className="text-3xl font-bold tracking-tight text-slate-900 hover:text-emerald-800">
              {SITE_NAME}
            </Link>
            <p className="mt-2 text-slate-600">
              See your 2025 or 2026 refund in a few minutes, for any province or territory.
            </p>
          </header>
          {children}
          <footer className="mt-12 border-t border-slate-200 pt-6 text-xs text-slate-500">
            <nav className="mb-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
              <Link href="/" className="text-slate-600 hover:text-emerald-800">
                Calculator
              </Link>
              {NAV.map(([href, label]) => (
                <Link key={href} href={href} className="text-slate-600 hover:text-emerald-800">
                  {label}
                </Link>
              ))}
            </nav>
            This is an estimate for planning, not filing software or tax advice. Results can differ from CRA or Revenu
            Québec because of missing slips, special rules and rounding. 2026 figures are preliminary and will be
            updated when CRA publishes them.
          </footer>
        </div>
      </body>
    </html>
  );
}
