import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Canadian Tax Refund Estimator (2025–2026)',
  description: 'Estimator for 2025 and 2026 personal taxes in every province and territory. Not filing software.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
          <header className="mb-8">
            <h1 className="text-3xl font-bold tracking-tight text-slate-900">Canadian Tax Refund Estimator</h1>
            <p className="mt-2 text-slate-600">
              See your 2025 or 2026 refund in a few minutes, for any province or territory.
            </p>
          </header>
          {children}
          <footer className="mt-12 border-t border-slate-200 pt-6 text-xs text-slate-500">
            This is an estimate for planning, not filing software. Results can differ from CRA or Revenu Québec because
            of missing slips, special rules and rounding. 2026 figures are preliminary and will be updated when CRA
            publishes them.
          </footer>
        </div>
      </body>
    </html>
  );
}
