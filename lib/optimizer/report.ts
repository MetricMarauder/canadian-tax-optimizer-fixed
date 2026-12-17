import type { MoneyFate, OptimizerResult } from '@/lib/optimizer/types';

const $ = (n: number) => {
  const s = `$${Math.abs(Math.round(n)).toLocaleString('en-CA')}`;
  return n < -0.5 ? `-${s}` : s;
};
const pad = (s: string, w: number) => (s.length >= w ? s : s + ' '.repeat(w - s.length));
const lpad = (s: string, w: number) => (s.length >= w ? s : ' '.repeat(w - s.length) + s);

const FATE: Record<MoneyFate, string> = {
  'kept-tax-deferred': 'still yours (in RRSP, taxed when withdrawn)',
  'kept-home-account': 'still yours (in FHSA, tax-free for a first home)',
  'given-away': 'gone (given to charity)',
  'no-outlay': 'no new money needed',
};

function table(head: string[], rows: string[][], right: boolean[]): string {
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (r: string[]) => r.map((c, i) => (right[i] ? lpad(c, w[i]) : pad(c, w[i]))).join('  ');
  return [line(head), w.map((n) => '-'.repeat(n)).join('  '), ...rows.map(line)].join('\n');
}

/** Plain-text report for the terminal. */
export function formatReport(r: OptimizerResult): string {
  const out: string[] = [];
  const obj = r.objective === 'refund' ? 'refund' : 'refund + benefits';
  out.push(`REFUND OPTIMIZER — tax year ${r.year}  (maximizing ${obj}, budget ${$(r.budget)})`);
  out.push('');
  out.push(`Refund now:        ${$(r.baseline.refund)}${r.baseline.refund < 0 ? ' (owing)' : ''}   benefits paid separately: ${$(r.baseline.benefits)}`);
  out.push(`Refund optimized:  ${$(r.optimized.refund)}${r.optimized.refund < 0 ? ' (owing)' : ''}   benefits paid separately: ${$(r.optimized.benefits)}`);
  out.push('');

  out.push('BEST PLAN');
  if (!r.plan.length) {
    out.push('  Nothing to do: no strategy available within the budget improves the result.');
  } else {
    out.push(
      table(
        ['Strategy', 'Put in', 'Refund +', 'Benefits +', 'Net cash cost', 'Deadline'],
        r.plan.map((p) => [
          p.label,
          $(p.amount),
          $(p.refundGain),
          $(p.benefitsGain),
          $(p.netCashCost),
          p.deadlinePassed ? `PASSED (${p.deadline})` : p.deadline,
        ]),
        [false, true, true, true, true, false]
      )
        .split('\n')
        .map((l) => '  ' + l)
        .join('\n')
    );
    const t = r.totals;
    out.push('');
    out.push(`  Cash out of pocket now:         ${$(t.outlay)}`);
    out.push(`  Comes back as refund:           ${$(t.refundGain)}`);
    if (Math.abs(t.benefitsGain) >= 1) out.push(`  Comes back as benefits:         ${$(t.benefitsGain)}`);
    out.push(`  Net cash cost this year:        ${$(t.netCashCost)}`);
    if (t.outlayKept > 0) out.push(`    of the outlay, still yours:   ${$(t.outlayKept)} (RRSP/FHSA balance)`);
    if (t.outlayGone > 0) out.push(`    of the outlay, gone:          ${$(t.outlayGone)} (donations)`);
    out.push('');
    out.push('  Where the money goes and what to watch:');
    for (const p of r.plan) {
      out.push(`  • ${p.label}: ${FATE[p.moneyFate]}.`);
      out.push(`    ${p.caveat}`);
    }
  }
  out.push('');

  out.push('PAYBACK RATE OF EACH STRATEGY ON ITS OWN (cents back per dollar put in, from your current return)');
  for (const p of r.profiles) {
    const segs = p.segments
      .map((s) => `${$(s.from)}–${$(s.to)}: ${s.centsPerDollar.toFixed(1)}¢`)
      .join(';  ');
    out.push(`  ${p.label}${p.profileOnly ? ' [shown only; set maxDonation to include]' : ''}`);
    out.push(`    ${segs || 'no room'}`);
  }
  out.push('');

  if (r.frontier.length > 1) {
    out.push('SPEND vs RESULT (how the best result grows as you put in more cash)');
    out.push(
      table(
        ['Cash put in', 'Refund', 'Benefits', 'Net cash cost'],
        r.frontier.map((f) => [
          $(f.outlay),
          $(f.refund),
          $(f.benefits),
          $(f.outlay - (f.refund - r.baseline.refund) - (f.benefits - r.baseline.benefits)),
        ]),
        [true, true, true, true]
      )
        .split('\n')
        .map((l) => '  ' + l)
        .join('\n')
    );
    out.push('');
  }

  if (r.otherIdeas.length) {
    out.push('OTHER THINGS TO CHECK (not modelled, so no dollar figure)');
    for (const i of r.otherIdeas) out.push(`  • ${i}`);
    out.push('');
  }
  if (r.notes.length) {
    out.push('NOTES');
    for (const n of r.notes) out.push(`  • ${n}`);
    out.push('');
  }
  out.push(`(${r.evaluations} tax-engine runs. Estimate only, not tax advice.)`);
  return out.join('\n');
}
