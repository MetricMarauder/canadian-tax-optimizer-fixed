/**
 * Contribution plan from the command line, using the website's FHSA/RRSP advice plus selling at
 * a loss, with a deadline, a warning and the cost after the refund for each step.
 *
 *   npm run optimize -- examples/plan-single.json
 *   npm run optimize -- my-return.json --budget 10000
 *   npm run optimize -- my-return.json --json > result.json
 *
 * The input file is a normal calculate() request (same fields as the web form; the budget is
 * household.savingsBudget, 0 = no limit) plus an optional "plan" block:
 *   "plan": { "unrealizedCapitalLosses": { "taxpayer": 4000, "spouse": 0 } }
 */
import { readFileSync } from 'node:fs';
import { parseCalculateRequest } from '../lib/api/calculate';
import { planContributions, type PlanOptions } from '../lib/advice/plan';
import { formatPlan } from '../lib/advice/report';

function usage(msg?: string): never {
  if (msg) console.error(`Error: ${msg}\n`);
  console.error('Usage: npm run optimize -- <input.json> [--budget N] [--json]');
  process.exit(1);
}

const args = process.argv.slice(2);
const file = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--budget');
if (!file) usage('no input file given');

let raw: Record<string, any>;
try {
  raw = JSON.parse(readFileSync(file, 'utf8'));
} catch (e) {
  usage(`could not read ${file}: ${(e as Error).message}`);
}
const { plan = {}, ...request } = raw as { plan?: PlanOptions } & Record<string, any>;

const bi = args.indexOf('--budget');
if (bi >= 0) {
  const v = Number(args[bi + 1]);
  if (!Number.isFinite(v) || v < 0) usage('--budget needs a non-negative number (0 = no limit)');
  request.household = { ...(request.household ?? {}), savingsBudget: v === 0 ? undefined : v };
}

let req;
try {
  req = parseCalculateRequest(request);
} catch (e) {
  usage((e as Error).message);
}

const result = planContributions(req, plan);
console.log(args.includes('--json') ? JSON.stringify(result, null, 2) : formatPlan(result));

