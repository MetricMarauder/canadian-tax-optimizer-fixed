/**
 * Scenario library: runs the contribution plan (the website's FHSA/RRSP advice plus selling at a
 * loss) over a grid of household types × incomes × provinces × budgets, in parallel.
 *
 *   npm run library                                   # full grid, all provinces, 4 workers
 *   npm run library -- --provinces ON,BC --incomes 50000,100000 --budgets 0,10000 --workers 2
 *   npm run library -- --save                         # keep files (otherwise only printed)
 *
 * Budgets are household.savingsBudget; 0 means no limit (all FHSA and RRSP room).
 *
 * Output with --save: private/library/<date>/
 *   summary.md     findings + payback tables per household type
 *   all-runs.csv   one row per run (open in a spreadsheet)
 *   runs/<type>/<prov>-<income>@<budget>.json   exact inputs + full plan
 *
 * Assumptions for generated profiles (they are archetypes, not anyone's real return):
 * - RRSP room = 18% of employment income, capped at the 2026 dollar limit ($33,810), no carry-forward.
 * - Tax withheld is set equal to tax payable, so the starting refund is ~0 and every dollar of
 *   refund in the results comes from the strategies (plus refundable credits).
 * - Renters pay 30% of household income in rent, up to $24,000.
 */
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { parseCalculateRequest } from '../lib/api/calculate';
import { planContributions, type PlanOptions } from '../lib/advice/plan';
import { calculateOptimizedHouseholdFromItems } from '../lib/tax/household';
import { RULE_ITEMS } from '../lib/rules/catalog';
import { PROVINCES } from '../lib/tax/config';
import type { CalculateRequest } from '../lib/api/types';

const RRSP_DOLLAR_LIMIT_2026 = 33810;
const YEAR = 2026;

// ---------- args ----------
const argv = process.argv.slice(2);
const arg = (k: string) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const nums = (k: string, d: number[]) => (arg(k) ? arg(k)!.split(',').map(Number) : d);
const provinces = arg('provinces') ? arg('provinces')!.split(',') : PROVINCES.map((p) => p.code);
const incomes = nums('incomes', [30000, 50000, 75000, 100000, 150000, 250000]);
// 0 = no limit, so it sorts last.
const budgets = nums('budgets', [5000, 10000, 25000, 0]).sort((a, b) => (a || Infinity) - (b || Infinity));
const workers = Number(arg('workers') ?? 4);
const day = new Date().toISOString().slice(0, 10);
const save = argv.includes('--save');
// Without --save, work in a temp folder that's deleted at the end and print the summary.
const outDir = resolve(arg('out') ?? (save ? join('private', 'library', day) : join(tmpdir(), `tax-library-${process.ppid}-${Date.now()}`)));
const shard = arg('shard');

// ---------- household archetypes ----------
type P = Record<string, any>;
const person = (o: { age?: number; emp?: number; other?: number; gains?: number; kidsU7?: number; kids7?: number; childCare?: number; tuition?: number; rrspRoom?: number; fhsa?: boolean }): P => ({
  age: o.age ?? 35,
  income: { employment: o.emp ?? 0, other: o.other ?? 0, capitalGains: o.gains ?? 0, eligibleDividends: 0 },
  deductions: {
    rrspContributions: 0,
    rrspDeductionLimit: o.rrspRoom ?? Math.min(RRSP_DOLLAR_LIMIT_2026, Math.round(0.18 * (o.emp ?? 0))),
    fhsaContributions: 0, fhsaEligible: o.fhsa ?? false, rppContributions: 0, unionDues: 0,
    childCareExpenses: o.childCare ?? 0,
    numChildrenUnder7: o.kidsU7 ?? 0, numChildren7to16: o.kids7 ?? 0, numChildrenDTCEligible: 0,
  },
  credits: { hasDisabilityDTC: false, donations: 0, tuitionFees: o.tuition ?? 0 },
  benefits: { cwbEligible: true, cwbDisabilityEligible: false, includeBenefitsEstimates: true },
  taxesWithheld: 0,
});
const rent = (t: number) => Math.min(24000, Math.round(0.3 * t));

type Archetype = {
  id: string;
  label: string;
  incomes?: (t: number) => boolean;
  build: (t: number) => { household: P; taxpayer: P; spouse?: P; plan?: PlanOptions };
};
const ARCHETYPES: Archetype[] = [
  { id: 'single', label: 'Single renter', build: (t) => ({ household: { maritalStatus: 'single', rentPaid: rent(t) }, taxpayer: person({ age: 32, emp: t }) }) },
  {
    id: 'single-first-home', label: 'Single first-time home buyer (FHSA)',
    build: (t) => ({ household: { maritalStatus: 'single', rentPaid: rent(t) }, taxpayer: person({ age: 30, emp: t, fhsa: true }) }),
  },
  {
    id: 'single-parent', label: 'Single parent, 1 child under 7',
    build: (t) => ({ household: { maritalStatus: 'single', rentPaid: rent(t) }, taxpayer: person({ age: 34, emp: t, kidsU7: 1, childCare: 8000 }) }),
  },
  {
    id: 'student', label: 'Student working, $8k tuition', incomes: (t) => t <= 75000,
    build: (t) => ({ household: { maritalStatus: 'single', rentPaid: rent(t) }, taxpayer: person({ age: 24, emp: t, tuition: 8000 }) }),
  },
  {
    id: 'investor', label: 'Single with investments (20% gains, losses to harvest)',
    build: (t) => ({
      household: { maritalStatus: 'single' },
      taxpayer: person({ age: 45, emp: 0.8 * t, gains: 0.2 * t }),
      plan: { unrealizedCapitalLosses: { taxpayer: 0.1 * t } },
    }),
  },
  {
    id: 'senior', label: 'Retiree 67, pension income, $10k RRSP room',
    build: (t) => ({ household: { maritalStatus: 'single' }, taxpayer: person({ age: 67, other: t, rrspRoom: 10000 }) }),
  },
  {
    id: 'couple-dual', label: 'Couple, two incomes 60/40, no kids',
    build: (t) => ({ household: { maritalStatus: 'married', rentPaid: rent(t) }, taxpayer: person({ emp: 0.6 * t }), spouse: person({ emp: 0.4 * t }) }),
  },
  {
    id: 'couple-one-earner-kids', label: 'Couple, one earner, 2 kids',
    build: (t) => ({ household: { maritalStatus: 'married' }, taxpayer: person({ emp: t, kidsU7: 1, kids7: 1 }), spouse: person({}) }),
  },
  {
    id: 'couple-dual-kids', label: 'Couple, two incomes 60/40, 2 kids, $10k child care',
    build: (t) => ({
      household: { maritalStatus: 'married' },
      taxpayer: person({ emp: 0.6 * t, kidsU7: 1, kids7: 1 }),
      spouse: person({ emp: 0.4 * t, childCare: 10000 }),
    }),
  },
];

type Job = { type: Archetype; province: string; income: number };
const jobs: Job[] = [];
for (const type of ARCHETYPES)
  for (const province of provinces)
    for (const income of incomes) if (!type.incomes || type.incomes(income)) jobs.push({ type, province, income });

/** Request with tax withheld set to tax payable, so the starting refund is ~0. */
function buildRequest(job: Job): { req: CalculateRequest; plan: PlanOptions } {
  const { plan = {}, ...rest } = job.type.build(job.income);
  const req = parseCalculateRequest({ year: YEAR, province: job.province, ...rest });
  const res = calculateOptimizedHouseholdFromItems(req, RULE_ITEMS);
  req.taxpayer.taxesWithheld = Math.max(0, Math.round(res.taxpayer.taxPayableTotal));
  if (req.spouse && res.spouse) req.spouse.taxesWithheld = Math.max(0, Math.round(res.spouse.taxPayableTotal));
  return { req, plan };
}

type Row = {
  type: string; label: string; province: string; income: number; budget: number;
  refundBase: number; benefitsBase: number; refundAfter: number; benefitsAfter: number;
  outlay: number; refundGain: number; benefitsGain: number; costAfterRefund: number;
  centsPerDollar: number | null; freeGain: number; plan: string;
  /** Cents back per dollar on the first contribution step. */
  firstStepRate: number | null; stoppedBy: string; seconds: number;
};

const WHAT = { fhsa: 'fhsa', rrsp: 'rrsp', lossHarvest: 'loss' } as const;

function runJob(job: Job): Row[] {
  const { req, plan } = buildRequest(job);
  const rows: Row[] = [];
  for (const budget of budgets) {
    const t = Date.now();
    const input = { ...req, household: { ...req.household, savingsBudget: budget === 0 ? undefined : budget } };
    const r = planContributions(input, plan);
    const dir = join(outDir, 'runs', job.type.id);
    if (save) mkdirSync(dir, { recursive: true });
    if (save) writeFileSync(
      join(dir, `${job.province}-${job.income}@${budget}.json`),
      JSON.stringify({ archetype: job.type.label, province: job.province, income: job.income, budget, input: { request: input, plan }, result: r }, null, 1)
    );
    const paid = r.steps.filter((s) => s.outlay > 0);
    const paidGain = paid.reduce((a, s) => a + s.cashBack, 0);
    const by = new Map<string, number>();
    for (const s of r.steps) {
      const k = `${WHAT[s.kind]}${s.who === 'spouse' ? '(spouse)' : ''}`;
      by.set(k, (by.get(k) ?? 0) + s.amount);
    }
    rows.push({
      type: job.type.id, label: job.type.label, province: job.province, income: job.income, budget,
      refundBase: r.before.refund, benefitsBase: r.before.benefits, refundAfter: r.after.refund, benefitsAfter: r.after.benefits,
      outlay: r.totals.outlay,
      refundGain: Math.round((r.after.refund - r.before.refund) * 100) / 100,
      benefitsGain: Math.round((r.after.benefits - r.before.benefits) * 100) / 100,
      costAfterRefund: r.totals.costAfterRefund,
      centsPerDollar: r.totals.outlay > 0 ? Math.round((1000 * paidGain) / r.totals.outlay) / 10 : null,
      freeGain: Math.round(r.steps.filter((s) => s.outlay === 0).reduce((a, s) => a + s.cashBack, 0) * 100) / 100,
      plan: [...by].map(([k, v]) => `${k} ${Math.round(v)}`).join('; '),
      firstStepRate: paid[0] ? Math.round(paid[0].rate * 1000) / 10 : null,
      stoppedBy: r.advice.stoppedBy,
      seconds: (Date.now() - t) / 1000,
    });
  }
  return rows;
}

/** Rows from a shard file, skipping a half-written last line if the run was interrupted. */
function readRows(file: string): Row[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((l) => {
    try { return [JSON.parse(l) as Row]; } catch { return []; }
  });
}

// ---------- worker ----------
if (shard) {
  const [i, n] = shard.split('/').map(Number);
  const file = join(outDir, 'shards', `${i}.jsonl`);
  // Resume: a household counts as done only if all its budgets are saved.
  const count = new Map<string, number>();
  for (const r of readRows(file)) count.set(`${r.type}|${r.province}|${r.income}`, (count.get(`${r.type}|${r.province}|${r.income}`) ?? 0) + 1);
  jobs.forEach((job, k) => {
    if (k % n !== i || (count.get(`${job.type.id}|${job.province}|${job.income}`) ?? 0) >= budgets.length) return;
    appendFileSync(file, runJob(job).map((r) => JSON.stringify(r)).join('\n') + '\n'); // one write per household
  });
  process.exit(0);
}

// ---------- launcher ----------
mkdirSync(join(outDir, 'shards'), { recursive: true });
console.log(`${jobs.length} households × ${budgets.length} budgets = ${jobs.length * budgets.length} runs, ${workers} workers${save ? ` → ${outDir}` : ''}`);
const started = Date.now();
const skip = ['--shard', '--workers', '--out']; // --save is passed through so workers know too
const passthrough = argv.filter((_, k) => !skip.includes(argv[k]) && !skip.includes(argv[k - 1]));
const children = Array.from({ length: workers }, (_, i) =>
  new Promise<number>((res) => {
    const bin = resolve('node_modules', '.bin', process.platform === 'win32' ? 'vite-node.cmd' : 'vite-node');
    const c = spawn(bin, ['--config', 'vitest.config.ts', 'scripts/library.ts', ...passthrough, '--out', outDir, '--shard', `${i}/${workers}`], { stdio: 'inherit' });
    c.on('exit', (code) => res(code ?? 1));
  })
);
const timer = setInterval(() => {
  const n = readdirSync(join(outDir, 'shards')).reduce((s, f) => s + readRows(join(outDir, 'shards', f)).length, 0);
  console.log(`  ${n}/${jobs.length * budgets.length} runs done (${Math.round((Date.now() - started) / 1000)}s)`);
}, 30000);
const codes = await Promise.all(children);
clearInterval(timer);
if (codes.some((c) => c !== 0)) {
  console.error('A worker failed; rerun the same command to resume (finished households are kept).');
  process.exit(1);
}

// Merge shards; a household rerun after an interruption overwrites its earlier partial rows.
const byKey = new Map<string, Row>();
for (const f of readdirSync(join(outDir, 'shards'))) for (const r of readRows(join(outDir, 'shards', f))) byKey.set(`${r.type}|${r.province}|${r.income}|${r.budget}`, r);
const rows: Row[] = [...byKey.values()];
const typeOrder = ARCHETYPES.map((a) => a.id);
rows.sort((a, b) => typeOrder.indexOf(a.type) - typeOrder.indexOf(b.type) || a.province.localeCompare(b.province) || a.income - b.income || a.budget - b.budget);

// CSV
const cols = Object.keys(rows[0]) as (keyof Row)[];
const csvCell = (v: unknown) => (v === null ? '' : typeof v === 'string' && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : String(v));
if (save) writeFileSync(join(outDir, 'all-runs.csv'), [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n') + '\n');

// Summary
const $ = (n: number) => `${n < -0.5 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-CA')}`;
const k = (n: number) => (n > 0 ? `$${n / 1000}k` : 'no limit');
const ref = budgets.includes(10000) ? 10000 : budgets[budgets.length - 1];
const atRef = ref > 0 ? `a ${k(ref)} budget` : 'no budget limit';
const at = rows.filter((r) => r.budget === ref && r.centsPerDollar !== null);
const md: string[] = [];
md.push(`# Contribution plan — scenario library (${YEAR}, ${day})`, '');
md.push(`Maximizing refund + benefits paid separately. ${ARCHETYPES.length} household types × ${incomes.length} incomes × ${provinces.length} provinces × budgets ${budgets.map(k).join(', ')} = ${rows.length} runs. Private, git-ignored.`, '');
md.push('Generated archetypes, not real returns: RRSP room = 18% of employment income (max $33,810); tax withheld = tax payable, so refunds shown come from the strategies; renters pay 30% of income in rent (max $24k). Full data: `all-runs.csv`; each run\'s exact inputs and plan: `runs/`.', '');

md.push('## Findings', '');
const sortedAt = [...at].sort((a, b) => (b.centsPerDollar ?? 0) - (a.centsPerDollar ?? 0));
const desc = (r: Row) => `${r.label}, ${r.province}, ${k(r.income)}`;
md.push(`- **Best payback with ${atRef}:** ${sortedAt.slice(0, 5).map((r) => `${desc(r)} → ${r.centsPerDollar}¢`).join('; ')}.`);
md.push(`- **Worst payback with ${atRef}:** ${sortedAt.slice(-5).reverse().map((r) => `${desc(r)} → ${r.centsPerDollar}¢`).join('; ')}.`);
const free = rows.filter((r) => r.budget === budgets[0] && r.freeGain > 0);
if (free.length) {
  const f = [...free].sort((a, b) => b.freeGain - a.freeGain);
  md.push(`- **Free money (no cash needed):** ${free.length} cases gain from selling investments at a loss; largest ${desc(f[0])} → ${$(f[0].freeGain)}.`);
}
const benefitHeavy = at.filter((r) => r.benefitsGain > 0.25 * (r.refundGain + r.benefitsGain) && r.benefitsGain > 100);
if (benefitHeavy.length) md.push(`- **Benefits matter:** in ${benefitHeavy.length} cases with ${atRef}, over a quarter of the cash back comes from higher benefits (CCB, GST/HST credit, provincial), e.g. ${benefitHeavy.slice(0, 3).map(desc).join('; ')}.`);
const zero = rows.filter((r) => r.budget === ref && r.outlay === 0 && r.type !== 'investor');
if (zero.length) md.push(`- **Not worth contributing for the refund:** ${zero.length} cases with ${atRef} where no contribution brought back the lowest tax rate (little or no tax to reduce), e.g. ${zero.slice(0, 3).map(desc).join('; ')}. A TFSA or carrying the RRSP deduction forward is the better move there.`);
const byProv = provinces.map((p) => {
  const xs = at.filter((r) => r.province === p && r.type === 'single' && r.income === 100000);
  return { p, v: xs[0]?.centsPerDollar ?? null };
}).filter((x) => x.v !== null).sort((a, b) => b.v! - a.v!);
if (byProv.length > 1) md.push(`- **Province matters:** single renter at $100k, ${k(ref)} in: ${byProv.map((x) => `${x.p} ${x.v}¢`).join(', ')}.`);
md.push(`- Every strategy that needs cash returned less than $1 per $1 (max ${sortedAt[0]?.centsPerDollar}¢); the RRSP and FHSA money stays yours.`);
md.push('');

for (const a of ARCHETYPES) {
  const rs = at.filter((r) => r.type === a.id);
  if (!rs.length) continue;
  md.push(`## ${a.label}`, '', `Cents back per dollar with ${atRef} (blank: nothing worth doing).`, '');
  const inc = incomes.filter((i) => !a.incomes || a.incomes(i));
  md.push(`| Income | ${provinces.join(' | ')} |`, `|--:|${provinces.map(() => '--:').join('|')}|`);
  for (const i of inc) md.push(`| ${k(i)} | ${provinces.map((p) => { const r = rows.find((x) => x.type === a.id && x.province === p && x.income === i && x.budget === ref); return r?.centsPerDollar != null ? `${r.centsPerDollar}` : ''; }).join(' | ')} |`);
  const on = provinces.includes('ON') ? 'ON' : provinces[0];
  md.push('', `Best plan in ${on} by budget:`, '');
  md.push(`| Income | ${budgets.map(k).join(' | ')} |`, `|--:|${budgets.map(() => '---').join('|')}|`);
  for (const i of inc) md.push(`| ${k(i)} | ${budgets.map((b) => { const r = rows.find((x) => x.type === a.id && x.province === on && x.income === i && x.budget === b); return r ? (r.plan ? `${r.plan} → +${$(r.refundGain + r.benefitsGain)}, cost ${$(r.costAfterRefund)}` : '—') : ''; }).join(' | ')} |`);
  md.push('');
}
if (save) {
  writeFileSync(join(outDir, 'summary.md'), md.join('\n') + '\n');
  rmSync(join(outDir, 'shards'), { recursive: true, force: true });
  console.log(`Done: ${rows.length} runs in ${Math.round((Date.now() - started) / 1000)}s → ${join(outDir, 'summary.md')}`);
} else {
  rmSync(outDir, { recursive: true, force: true });
  console.log('\n' + md.join('\n'));
  console.log(`(${rows.length} runs in ${Math.round((Date.now() - started) / 1000)}s; nothing saved — add --save to keep files)`);
}

