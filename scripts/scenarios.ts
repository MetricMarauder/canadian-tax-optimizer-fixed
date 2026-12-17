/**
 * Runs the refund optimizer over a set of scenarios and saves every result.
 *
 *   npm run scenarios                      # uses private/me.json
 *   npm run scenarios -- private/other.json
 *   npm run scenarios -- --save            # also write reports to results/<date>/
 *
 * Scenario file:
 *   {
 *     "base":      { ...calculate request..., "optimizer": { ...defaults... } },
 *     "budgets":   [0, 2000, 5000],          // optional: run every scenario at each budget
 *     "scenarios": [ { "name": "...", "note": "...", "patch": { ...deep-merged into base... },
 *                      "budgets": [...] } ]  // per-scenario budgets override the file's
 *   }
 *
 * Output goes next to the scenario file, in results/<date>/:
 *   summary.md   one table comparing every run
 *   <name>[@budget].md / .json   the full report and the exact model inputs + plan for each run
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseCalculateRequest } from '../lib/api/calculate';
import { optimizeRefund } from '../lib/optimizer/optimize';
import { formatReport } from '../lib/optimizer/report';
import type { OptimizerOptions, OptimizerResult } from '../lib/optimizer/types';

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

const cli = process.argv.slice(2);
const save = cli.includes('--save');
const file = resolve(cli.find((a) => !a.startsWith('--')) ?? 'private/me.json');
const spec: ScenarioFile = JSON.parse(readFileSync(file, 'utf8'));
const day = new Date().toISOString().slice(0, 10);
const outDir = join(dirname(file), 'results', day);
if (save) mkdirSync(outDir, { recursive: true });

type Row = { scenario: Scenario; budget: number; r: OptimizerResult; file: string };
const rows: Row[] = [];
const started = Date.now();

for (const sc of spec.scenarios) {
  const merged = merge(spec.base, sc.patch ?? {});
  const { optimizer = {}, ...request } = merged;
  const req = parseCalculateRequest(request);
  const budgets = sc.budgets ?? spec.budgets ?? [optimizer.budget ?? 0];
  for (const budget of budgets) {
    const opts: OptimizerOptions = { ...optimizer, budget };
    const t = Date.now();
    const r = optimizeRefund(req, opts);
    const name = budgets.length > 1 ? `${slug(sc.name)}@${budget}` : slug(sc.name);
    const { optimizedResponse, ...result } = r;
    if (save) writeFileSync(join(outDir, `${name}.md`), `# ${sc.name} (budget ${$(budget)})\n\n${sc.note ? sc.note + '\n\n' : ''}\`\`\`\n${formatReport(r)}\n\`\`\`\n`);
    if (save) writeFileSync(
      join(outDir, `${name}.json`),
      JSON.stringify({ scenario: sc.name, note: sc.note, budget, input: { request: req, optimizer: opts }, result, optimizedReturn: optimizedResponse }, null, 2)
    );
    rows.push({ scenario: sc, budget, r, file: name });
    if (save) console.log(`  ${sc.name} @ ${$(budget)}: refund ${$(r.baseline.refund)} → ${$(r.optimized.refund)}, net cash cost ${$(r.totals.netCashCost)}  (${((Date.now() - t) / 1000).toFixed(1)}s)`);
  }
}

const planText = (r: OptimizerResult) =>
  r.plan.length ? r.plan.map((p) => `${p.label.replace(/ \((you|your spouse|household)\)/, '')} ${$(p.amount)}`).join('; ') : '—';

const md: string[] = [];
md.push(`# Refund optimizer scenarios — ${day}`, '');
md.push(`Source: \`${file.split('/').slice(-2).join('/')}\`. Private: this folder is git-ignored.`, '');
md.push('| Scenario | Budget | Refund now | Refund optimized | + Benefits | Cash in | Net cash cost | Still yours | Gone | ¢ back per $ | Plan | Report |');
md.push('|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|---|---|');
for (const { scenario, budget, r, file: f } of rows) {
  const t = r.totals;
  // Only strategies that take cash: free ones (loss harvesting) would inflate the rate.
  const paidBack = r.plan.filter((p) => p.outlay > 0).reduce((s, p) => s + p.refundGain + p.benefitsGain, 0);
  const back = t.outlay > 0 ? `${((100 * paidBack) / t.outlay).toFixed(1)}¢` : '—';
  md.push(
    `| ${scenario.name} | ${$(budget)} | ${$(r.baseline.refund)} | ${$(r.optimized.refund)} | ${$(t.benefitsGain)} | ${$(t.outlay)} | ${$(t.netCashCost)} | ${$(t.outlayKept)} | ${$(t.outlayGone)} | ${back} | ${planText(r)} | [md](${f}.md) |`
  );
}
md.push('');
for (const sc of spec.scenarios) if (sc.note) md.push(`- **${sc.name}**: ${sc.note}`);
md.push('', 'Net cash cost = cash in − extra refund − extra benefits, this year. "Still yours" is money sitting in an RRSP/FHSA.');
if (save) {
  writeFileSync(join(outDir, 'summary.md'), md.join('\n') + '\n');
  console.log(`\n${rows.length} runs in ${((Date.now() - started) / 1000).toFixed(1)}s. Saved to ${outDir}/summary.md`);
} else {
  // Terminal view: drop the per-run report links, which only exist when saving.
  console.log(md.filter((l) => !l.startsWith('Source:')).map((l) => l.replace(/ \| \[md\]\([^)]*\) \|$/, ' |').replace(/ \| Report \|$/, ' |').replace(/\|---\|---\|$/, '|---|')).join('\n'));
}
