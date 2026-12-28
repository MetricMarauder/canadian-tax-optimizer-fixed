import type { Metadata } from 'next';
import Link from '@/components/SiteLink';
import { GUIDES, provinceGuideHref } from '@/lib/guides';
import { SITE_NAME } from '@/lib/site';
import { PROVINCES } from '@/lib/tax/config';

export const metadata: Metadata = {
  title: `Canadian tax guides | ${SITE_NAME}`,
  description:
    'Plain-language guides to Canadian income tax: brackets for every province, RRSP and FHSA strategy for couples, credits and benefits.',
};

export default function GuidesPage() {
  return (
    <div className="grid gap-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Tax guides</h1>
        <p className="mt-2 text-slate-600">
          Short, plain-language explanations of how Canadian income tax works, using the same figures as the
          calculator.
        </p>
      </div>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Guides</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {GUIDES.map((g) => (
            <Link
              key={g.href}
              href={g.href}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-emerald-300"
            >
              <div className="font-medium text-slate-900">{g.title}</div>
              <div className="mt-1 text-sm text-slate-500">{g.description}</div>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">
          Tax brackets by province and territory
        </h2>
        <div className="grid gap-2 sm:grid-cols-3">
          {PROVINCES.map((p) => (
            <Link
              key={p.code}
              href={provinceGuideHref(p.code)}
              className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 shadow-sm hover:border-emerald-300"
            >
              {p.name}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

