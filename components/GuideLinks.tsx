import Link from '@/components/SiteLink';
import { GUIDES, provinceGuideHref } from '@/lib/guides';
import { PROVINCES } from '@/lib/tax/config';

/** Guides featured on the calculator page, in order. */
const FEATURED = [
  '/guides/spousal-rrsp',
  '/guides/fhsa-vs-rrsp',
  '/guides/why-refund-different',
  '/guides/federal-tax-brackets',
  '/guides/donations-couples',
  '/guides/canada-workers-benefit',
];

/** "Tax guides" section for the calculator page: featured guides plus every province. */
export function GuideLinks() {
  const featured = FEATURED.map((h) => GUIDES.find((g) => g.href === h)!).filter(Boolean);
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-900">Tax guides</h2>
        <Link href="/guides" className="text-sm font-medium text-emerald-700 hover:text-emerald-800">
          See all guides →
        </Link>
      </div>
      <p className="mt-1 text-sm text-slate-500">Plain-language explanations, using the same figures as the calculator.</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {featured.map((g) => (
          <Link
            key={g.href}
            href={g.href}
            className="group rounded-xl border border-slate-200 p-4 transition hover:border-emerald-300 hover:bg-emerald-50/40"
          >
            <div className="font-medium text-slate-900 group-hover:text-emerald-800">{g.title}</div>
            <div className="mt-1 text-sm text-slate-500">{g.description}</div>
          </Link>
        ))}
      </div>

      <h3 className="mt-6 text-xs font-semibold uppercase tracking-wide text-slate-500">Tax brackets by province</h3>
      <div className="mt-2 flex flex-wrap gap-2">
        {PROVINCES.map((p) => (
          <Link
            key={p.code}
            href={provinceGuideHref(p.code)}
            className="rounded-full border border-slate-200 px-3 py-1 text-sm text-slate-700 transition hover:border-emerald-300 hover:text-emerald-800"
          >
            {p.name}
          </Link>
        ))}
      </div>
    </section>
  );
}

