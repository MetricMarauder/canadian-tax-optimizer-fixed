/**
 * Refund optimizer CLI.
 *
 *   npm run optimize -- examples/optimizer-single.json
 *   npm run optimize -- my-return.json --budget 10000 --objective cash --max-donation 1000
 *   npm run optimize -- my-return.json --json > result.json
 *
 * The input file is a normal calculate() request (same fields as the web form) plus an optional
 * "optimizer" block; command-line flags override that block.
 */
import { readFileSync } from 'node:fs';
import { parseCalculateRequest } from '../lib/api/calculate';
import { optimizeRefund } from '../lib/optimizer/optimize';
import { formatReport } from '../lib/optimizer/report';
import type { OptimizerOptions } from '../lib/optimizer/types';

function usage(msg?: string): never {
  if (msg) console.error(`Error: ${msg}\n`);
  console.error(
    'Usage: npm run optimize -- <input.json> [--budget N] [--objective refund|cash] [--max-donation N] [--step N] [--json]'
  );
  process.exit(1);
}

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && !/^\d/.test(a));
if (!file) usage('no input file given');

let raw: Record<string, unknown>;
try {
  raw = JSON.parse(readFileSync(file, 'utf8'));
} catch (e) {
  usage(`could not read ${file}: ${(e as Error).message}`);
}
const { optimizer = {}, ...request } = raw as { optimizer?: OptimizerOptions };
const opts: OptimizerOptions = { ...(optimizer as OptimizerOptions) };

const num = (flag: string) => {
  const i = args.indexOf(flag);
  if (i < 0) return undefined;
  const v = Number(args[i + 1]);
  if (!Number.isFinite(v) || v < 0) usage(`${flag} needs a non-negative number`);
  return v;
};
opts.budget = num('--budget') ?? opts.budget;
opts.maxDonation = num('--max-donation') ?? opts.maxDonation;
opts.step = num('--step') ?? opts.step;
const oi = args.indexOf('--objective');
if (oi >= 0) {
  const o = args[oi + 1];
  if (o !== 'refund' && o !== 'cash') usage('--objective must be refund or cash');
  opts.objective = o;
}

let req;
try {
  req = parseCalculateRequest(request);
} catch (e) {
  usage((e as Error).message);
}

const result = optimizeRefund(req, opts);
if (args.includes('--json')) {
  const { optimizedResponse, ...rest } = result;
  console.log(JSON.stringify(rest, null, 2));
} else {
  console.log(formatReport(result));
}
