import type { ContributionPlan, PlanStep } from '@/lib/advice/plan';

const $ = (n: number) => {
  const s = `$${Math.abs(Math.round(n)).toLocaleString('en-CA')}`;
  return n < -0.5 ? `-${s}` : s;
};
const pad = (s: string, w: number, right: boolean) =>
  s.length >= w ? s : right ? ' '.repeat(w - s.length) + s : s + ' '.repeat(w - s.length);

function table(head: string[], rows: string[][], right: boolean[]): string[] {
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (r: string[]) => ('  ' + r.map((c, i) => pad(c, w[i], right[i])).join('  ')).trimEnd();
  return [line(head), '  ' + w.map((n) => '-'.repeat(n)).join('  '), ...rows.map(line)];
}

const WHAT: Record<PlanStep['kind'], string> = { fhsa: 'FHSA', rrsp: 'RRSP', lossHarvest: 'Sell at a loss' };
const label = (s: PlanStep) => `${WHAT[s.kind]} (${s.who === 'taxpayer' ? 'you' : 'spouse'})`;

/** Plain-text report for the terminal. */
export function formatPlan(p: ContributionPlan): string {
  const out: string[] = [];
  const budget = p.advice.stoppedBy === 'budget' ? ' (budget used)' : '';
  out.push(`CONTRIBUTION PLAN — tax year ${p.year}`, '');
  out.push(`Now:         refund ${$(p.before.refund)}   benefits paid separately ${$(p.before.benefits)}`);
  out.push(`After plan:  refund ${$(p.after.refund)}   benefits paid separately ${$(p.after.benefits)}`, '');

  if (!p.steps.length) {
    out.push('Nothing to do: no step brings back at least the lowest tax rate.');
  } else {
    out.push('STEPS, in the order they were chosen (best payback first)');
    out.push(
      ...table(
        ['Step', 'Amount', 'Comes back', '¢ per $', 'Cost after refund', 'Deadline'],
        p.steps.map((s) => [
          label(s),
          $(s.amount),
          $(s.cashBack),
          (s.rate * 100).toFixed(1),
          $(s.costAfterRefund),
          s.deadlinePassed ? `PASSED (${s.deadline})` : s.deadline,
        ]),
        [false, true, true, true, true, false]
      )
    );
    out.push('');
    out.push(`  Cash put in:          ${$(p.totals.outlay)}${budget}`);
    out.push(`  Comes back:           ${$(p.totals.cashBack)} (refund and benefits)`);
    out.push(`  Cost after refund:    ${$(p.totals.costAfterRefund)}; the RRSP and FHSA money is still yours`);
    out.push('');
    out.push('WHAT TO WATCH');
    for (const kind of ['lossHarvest', 'fhsa', 'rrsp'] as const) {
      const s = p.steps.find((x) => x.kind === kind);
      if (s) out.push(`  • ${WHAT[kind]}: ${s.warning}`);
    }
  }
  out.push('');
  if (p.notes.length) {
    out.push('NOTES');
    for (const n of p.notes) out.push(`  • ${n}`);
    out.push('');
  }
  out.push('Estimate only, not tax advice. Confirm RRSP and FHSA room in CRA My Account.');
  return out.join('\n');
}
