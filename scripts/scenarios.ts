/**
 * Runs the contribution plan over a set of scenarios and prints (or saves) a comparison.
 *
 *   npm run scenarios                      # uses private/me.json
 *   npm run scenarios -- private/other.json
 *   npm run scenarios -- --save            # also write reports to results/<date>/
 *
 * Scenario file:
 *   {
 *     "base":      { ...calculate request..., "plan": { "unrealizedCapitalLosses": {...} } },
 *     "budgets":   [0, 5000, 10000],         // optional: household.savingsBudget, 0 = no limit
 *     "scenarios": [ { "name": "...", "note": "...", "patch": { ...deep-merged into base... },
 *                      "budgets": [...] } ]  // per-scenario budgets override the file's
 *   }
 *
 * With --save, output goes next to the scenario file, in results/<date>/:
 *   summary.md   one table comparing every run
 *   <name>[@budget].md / .json   the full report, and the exact inputs and plan for each run
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseCalculateRequest } from '../lib/api/calculate';
import { planContributions, type ContributionPlan } from '../lib/advice/plan';
import { formatPlan } from '../lib/advice/report';

type Json = Record<string, any>;
type Scenario = { name: string; note?: string; patch?: Json; budgets?: number[] };
type ScenarioFile = { base: Json; budgets?: number[]; scenarios: Scenario[] };

const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);

/** Deep merge: objects merge key by key; anything else (numbers, arrays, null) replaces. */
function merge(a: Json, b: Json): Json {
  const out: Json = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = isObj(v) && isObj(a[k]) ? merge(a[k], v) : v;
  return out;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const $ = (n: number) => `${n < -0.5 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-CA')}`;
const budgetText = (b: number) => (b > 0 ? $(b) : 'no limit');

const cli = process.argv.slice(2);
const save = cli.includes('--save');
const file = resolve(cli.find((a) => !a.startsWith('--')) ?? 'private/me.json');
const spec: ScenarioFile = JSON.parse(readFileSync(file, 'utf8'));
const day = new Date().toISOString().slice(0, 10);
const outDir = join(dirname(file), 'results', day);
if (save) mkdirSync(outDir, { recursive: true });

type Row = { scenario: Scenario; budget: number; r: ContributionPlan; file: string };
const rows: Row[] = [];
const started = Date.now();

for (const sc of spec.scenarios) {
  const { plan = {}, ...request } = merge(spec.base, sc.patch ?? {});
  const budgets = sc.budgets ?? spec.budgets ?? [request.household?.savingsBudget ?? 0];
  for (const budget of budgets) {
    const req = parseCalculateRequest(merge(request, { household: { savingsBudget: budget === 0 ? undefined : budget } }));
    const t = Date.now();
    const r = planContributions(req, plan);
    const name = budgets.length > 1 ? `${slug(sc.name)}@${budget}` : slug(sc.name);
    if (save) {
      writeFileSync(join(outDir, `${name}.md`), `# ${sc.name} (budget ${budgetText(budget)})\n\n${sc.note ? sc.note + '\n\n' : ''}\`\`\`\n${formatPlan(r)}\n\`\`\`\n`);
      writeFileSync(join(outDir, `${name}.json`), JSON.stringify({ scenario: sc.name, note: sc.note, budget, input: { request: req, plan }, result: r }, null, 2));
      console.log(`  ${sc.name} @ ${budgetText(budget)}: refund ${$(r.before.refund)} → ${$(r.after.refund)}, cost after refund ${$(r.totals.costAfterRefund)}  (${((Date.now() - t) / 1000).toFixed(1)}s)`);
    }
    rows.push({ scenario: sc, budget, r, file: name });
  }
}

const WHAT = { fhsa: 'FHSA', rrsp: 'RRSP', lossHarvest: 'sell at a loss' } as const;
const planText = (r: ContributionPlan) => {
  if (!r.steps.length) return '—';
  const by = new Map<string, number>();
  for (const s of r.steps) {
    const k = `${WHAT[s.kind]}${s.who === 'spouse' ? ' (spouse)' : ''}`;
    by.set(k, (by.get(k) ?? 0) + s.amount);
  }
  return [...by].map(([k, v]) => `${k} ${$(v)}`).join('; ');
};

const md: string[] = [];
md.push(`# Contribution plan scenarios — ${day}`, '');
md.push(`Source: \`${file.split('/').slice(-2).join('/')}\`. Private: this folder is git-ignored.`, '');
md.push('| Scenario | Budget | Refund now | Refund after | Benefits + | Cash in | Comes back | Cost after refund | ¢ back per $ | Plan | Report |');
md.push('|---|--:|--:|--:|--:|--:|--:|--:|--:|---|---|');
for (const { scenario, budget, r, file: f } of rows) {
  const t = r.totals;
  // Only steps that take cash: selling at a loss is free and would inflate the rate.
  const paidBack = r.steps.filter((s) => s.outlay > 0).reduce((a, s) => a + s.cashBack, 0);
  const back = t.outlay > 0 ? `${((100 * paidBack) / t.outlay).toFixed(1)}¢` : '—';
  md.push(
    `| ${scenario.name} | ${budgetText(budget)} | ${$(r.before.refund)} | ${$(r.after.refund)} | ${$(r.after.benefits - r.before.benefits)} | ${$(t.outlay)} | ${$(t.cashBack)} | ${$(t.costAfterRefund)} | ${back} | ${planText(r)} | [md](${f}.md) |`
  );
}
md.push('');
for (const sc of spec.scenarios) if (sc.note) md.push(`- **${sc.name}**: ${sc.note}`);
md.push('', 'Cost after refund = cash in − extra refund − extra benefits, this year. The RRSP and FHSA money is still yours.');
if (save) {
  writeFileSync(join(outDir, 'summary.md'), md.join('\n') + '\n');
  console.log(`\n${rows.length} runs in ${((Date.now() - started) / 1000).toFixed(1)}s. Saved to ${outDir}/summary.md`);
} else {
  // Terminal view: drop the per-run report links, which only exist when saving.
  console.log(
    md
      .filter((l) => !l.startsWith('Source:'))
      .map((l) => l.replace(/ \| \[md\]\([^)]*\) \|$/, ' |').replace(/ \| Report \|$/, ' |').replace(/\|---\|---\|$/, '|---|'))
      .join('\n')
  );
}

