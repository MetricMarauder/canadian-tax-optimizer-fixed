import Link from '@/components/SiteLink';
import type { ReactNode } from 'react';
import { GuideAdvertisement } from '@/components/GuideAdvertisement';
import { GUIDES, GUIDES_UPDATED, money, pct, type GuideLink } from '@/lib/guides';
import type { Bracket } from '@/lib/tax/config';

/** Layout for every guide: breadcrumb, title, body, calculator prompt and related guides. */
export function GuideShell({
  title,
  intro,
  children,
  related = [],
}: {
  title: string;
  intro: ReactNode;
  children: ReactNode;
  related?: string[];
}) {
  const relatedLinks = related
    .map((href) => GUIDES.find((g) => g.href === href))
    .filter((g): g is GuideLink => !!g);

  return (
    <article className="grid gap-6">
      <nav className="text-sm text-slate-500">
        <Link href="/guides" className="hover:text-emerald-800">
          Guides
        </Link>
        <span className="mx-2">/</span>
        <span className="text-slate-700">{title}</span>
      </nav>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
        <p className="mt-1 text-sm text-slate-500">Updated {GUIDES_UPDATED}</p>
        <div className="mt-4 text-lg leading-relaxed text-slate-700">{intro}</div>
        <div className="mt-6 space-y-4 leading-relaxed text-slate-700 [&_a]:font-medium [&_a]:text-emerald-700 [&_a]:underline [&_a]:underline-offset-2 hover:[&_a]:text-emerald-800 [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-slate-900 [&_h3]:mt-6 [&_h3]:font-semibold [&_h3]:text-slate-900 [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5">
          {children}
        </div>
      </div>

      <GuideAdvertisement />

      <div className="rounded-2xl bg-emerald-700 p-6 text-white shadow-sm">
        <h2 className="text-lg font-semibold">See what this means for your refund</h2>
        <p className="mt-1 text-sm opacity-90">
          Free and private: everything is calculated in your browser. Couples get credits split automatically.
        </p>
        <Link
          href="/"
          className="mt-4 inline-block rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
        >
          Estimate my refund
        </Link>
      </div>

      {relatedLinks.length > 0 && (
        <div>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Related guides</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {relatedLinks.map((g) => (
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
        </div>
      )}
    </article>
  );
}

/** Tax brackets as "income range → rate" rows. */
export function BracketTable({ brackets, caption }: { brackets: Bracket[]; caption?: string }) {
  let from = 0;
  const rows = brackets.map((b) => {
    const label =
      b.upTo === null ? `Over ${money(from)}` : from === 0 ? `Up to ${money(b.upTo)}` : `${money(from)} to ${money(b.upTo)}`;
    if (b.upTo !== null) from = b.upTo;
    return { label, rate: pct(b.rate) };
  });
  return <DataTable caption={caption} head={['Taxable income', 'Rate']} rows={rows.map((r) => [r.label, r.rate])} />;
}

export function DataTable({ caption, head, rows }: { caption?: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full text-sm">
        {caption && <caption className="bg-slate-50 px-3 py-2 text-left font-semibold text-slate-800">{caption}</caption>}
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-left text-slate-600">
            {head.map((h, i) => (
              <th key={h} className={`px-3 py-2 font-medium ${i > 0 ? 'text-right' : ''}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-slate-100 last:border-0">
              {r.map((c, j) => (
                <td key={j} className={`px-3 py-2 ${j > 0 ? 'text-right tabular-nums' : 'text-slate-800'}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{children}</div>;
}

