'use client';

import Link from '@/components/SiteLink';
import { usePathname } from 'next/navigation';
import { SITE_NAME } from '@/lib/site';

const LINKS = [
  { href: '/', label: 'Calculator', active: (p: string) => p === '/' },
  { href: '/rrsp-vs-tfsa', label: 'RRSP vs TFSA', active: (p: string) => p.startsWith('/rrsp-vs-tfsa') },
  { href: '/guides', label: 'Tax guides', active: (p: string) => p.startsWith('/guides') },
];

/** Sticky top bar with the main destinations, highlighting the current one. */
export function SiteHeader() {
  const pathname = usePathname() ?? '/';
  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex min-w-0 items-center gap-2 font-semibold text-slate-900 hover:text-emerald-800">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-700 text-sm font-bold text-white">
            $
          </span>
          <span className="truncate text-sm sm:text-base">{SITE_NAME}</span>
        </Link>
        <nav className="flex shrink-0 items-center gap-1 rounded-xl bg-slate-100 p-1">
          {LINKS.map((l) => {
            const on = l.active(pathname);
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={on ? 'page' : undefined}
                className={`rounded-lg whitespace-nowrap px-2.5 py-1.5 text-sm font-medium sm:px-3 transition ${
                  on ? 'bg-white text-emerald-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}

