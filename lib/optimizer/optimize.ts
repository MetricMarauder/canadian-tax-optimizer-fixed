import type { CalculateRequest } from '@/lib/api/types';
import type { RuleItem } from '@/lib/rules/types';
import { RULE_ITEMS } from '@/lib/rules/catalog';
import { DEFAULT_YEAR } from '@/lib/tax/config';
import { calculateOptimizedHouseholdFromItems } from '@/lib/tax/household';
import { round2 } from '@/lib/tax/income';
import { CAVEATS, applyPlan, buildLevers, deadlineFor, deadlinePassed } from '@/lib/optimizer/levers';
import { otherIdeas } from '@/lib/optimizer/ideas';
import type {
  FrontierPoint,
  Lever,
  Objective,
  OptimizerOptions,
  OptimizerResult,
  Outcome,
  Plan,
  PlanLine,
  RateSegment,
  StrategyProfile,
} from '@/lib/optimizer/types';

/*
 * The model
 * ---------
 * Decision variables: x_i >= 0, dollars put into lever i (RRSP, FHSA, donations, loss harvesting),
 * each capped at u_i (contribution room, losses available, donation ceiling).
 *
 *   maximize   F(x) = refund(x)            (objective 'refund')
 *                   or refund(x) + benefits(x)  (objective 'cash')
 *   subject to sum_i c_i x_i <= B,  0 <= x_i <= u_i
 *
 * where c_i is cash outlay per dollar (1 for contributions/donations, 0 for loss harvesting)
 * and F is evaluated exactly by the project's tax engine (brackets, credits, surtax, clawbacks,
 * household claim transfers). F is piecewise linear but not concave (e.g. the donation credit rate
 * jumps after $200, benefits phase out), so a pure marginal greedy can stall. The search is:
 *
 *  1. Zero-outlay levers: pick the amount that maximizes F (a 1-D scan).
 *  2. Greedy with look-ahead: repeatedly add the (lever, chunk) with the best average return per
 *     dollar, trying chunks step, 2*step, 4*step, ... up to the room left. Looking ahead past a
 *     kink lets it see through non-concave parts. The path traced is the spend-vs-refund frontier.
 *  3. Exchange polish: move delta dollars between levers (and fill any slack) while F improves,
 *     shrinking delta down to $10.
 *
 * Every candidate is a full engine run, cached by plan.
 */

type Evaluator = ((plan: Plan) => Outcome) & { count: () => number };

function makeEvaluator(
  base: CalculateRequest,
  levers: Lever[],
  objective: Objective,
  items: RuleItem[],
  cache: Map<string, Outcome> = new Map()
): Evaluator {
  let runs = 0;
  const fn = (plan: Plan): Outcome => {
    const key = objective + '|' + levers.map((l) => `${l.id}=${Math.round(plan[l.id] ?? 0)}`).join(',');
    const hit = cache.get(key);
    if (hit) return hit;
    runs++;
    const res = calculateOptimizedHouseholdFromItems(applyPlan(base, levers, plan), items);
    const refund = res.household.refundOrOwing;
    const benefits = res.household.benefitsPaidSeparatelyTotal;
    const out: Outcome = { refund, benefits, value: objective === 'refund' ? refund : refund + benefits, response: res };
    cache.set(key, out);
    return out;
  };
  return Object.assign(fn, { count: () => runs });
}

/** Rates within this much (dollars per dollar) count as a tie. */
const TIE = 0.001;
/** Tie-break order: where the money ends up better off for you. */
const PREF: Record<Lever['kind'], number> = { lossHarvest: 0, fhsa: 1, rrsp: 2, donation: 3 };

const outlayOf = (plan: Plan, levers: Lever[]) =>
  levers.reduce((s, l) => s + l.outlayPerDollar * (plan[l.id] ?? 0), 0);

function defaultStep(budget: number): number {
  const raw = Math.round(budget / 40 / 50) * 50;
  return Math.min(1000, Math.max(50, raw));
}

/** Payback curve of one lever on its own, from the starting plan. */
function profileLever(evaluate: Evaluator, start: Plan, lever: Lever): StrategyProfile {
  const base0 = start[lever.id] ?? 0;
  const room = lever.cap - base0;
  const pts = new Set<number>([0, room]);
  for (let k = 1; k < 8; k++) pts.add(Math.round((room * k) / 8));
  if (lever.kind === 'donation' && room > 200) pts.add(200);
  const xs = [...pts].filter((x) => x >= 0 && x <= room).sort((a, b) => a - b);
  const vals = xs.map((x) => evaluate({ ...start, [lever.id]: base0 + x }).value);
  const segs: RateSegment[] = [];
  for (let i = 1; i < xs.length; i++) {
    const dx = xs[i] - xs[i - 1];
    if (dx <= 0) continue;
    const rate = (100 * (vals[i] - vals[i - 1])) / dx;
    const last = segs[segs.length - 1];
    if (last && Math.abs(last.centsPerDollar - rate) < 0.5) {
      // merge similar rates, re-deriving the average over the merged span
      const from = last.from;
      const vFrom = vals[xs.indexOf(from)];
      last.to = xs[i];
      last.centsPerDollar = (100 * (vals[i] - vFrom)) / (xs[i] - from);
    } else {
      segs.push({ from: xs[i - 1], to: xs[i], centsPerDollar: rate });
    }
  }
  for (const s of segs) s.centsPerDollar = Math.round(s.centsPerDollar * 10) / 10;
  return { leverId: lever.id, label: lever.label, cap: lever.cap, segments: segs, profileOnly: !!lever.profileOnly };
}

export function optimizeRefund(
  req: CalculateRequest,
  opts: OptimizerOptions = {},
  items: RuleItem[] = RULE_ITEMS
): OptimizerResult {
  const year = req.year ?? DEFAULT_YEAR;
  const objective: Objective = opts.objective ?? 'refund';
  const budget = Math.max(0, opts.budget ?? 0);
  const minGain = opts.minGainPerDollar ?? 0.005;
  const today = opts.today ?? new Date();
  const step = Math.max(10, opts.step ?? defaultStep(budget));

  const { levers, notes } = buildLevers(req, opts);
  const evaluate = makeEvaluator(req, levers, objective, items, opts.cache);
  const active = levers.filter((l) => !l.profileOnly);
  const free = active.filter((l) => l.outlayPerDollar === 0);
  const paid = active.filter((l) => l.outlayPerDollar > 0);
  const kindOf = (id: string) => levers.find((l) => l.id === id)!.kind;

  const plan: Plan = {};
  const baseline = evaluate(plan);
  const order: string[] = [];

  // 1. Zero-outlay levers: 1-D scan, then refine.
  for (const l of free) {
    let bestX = 0;
    let bestV = evaluate(plan).value;
    const xs = Array.from({ length: 17 }, (_, k) => Math.round((l.cap * k) / 16));
    for (const x of xs) {
      const v = evaluate({ ...plan, [l.id]: x }).value;
      if (v > bestV + 0.005) [bestX, bestV] = [x, v];
    }
    for (let d = l.cap / 32; d >= 10; d /= 2) {
      for (const x of [bestX - d, bestX + d].map(Math.round)) {
        if (x < 0 || x > l.cap) continue;
        const v = evaluate({ ...plan, [l.id]: x }).value;
        if (v > bestV + 0.005) [bestX, bestV] = [x, v];
      }
    }
    if (bestX > 0) {
      plan[l.id] = bestX;
      order.push(l.id);
    }
  }

  // 2. Greedy with look-ahead.
  const frontier: FrontierPoint[] = [];
  const pushFrontier = () => {
    const o = evaluate(plan);
    frontier.push({ outlay: round2(outlayOf(plan, levers)), refund: o.refund, benefits: o.benefits, value: o.value });
  };
  pushFrontier();
  for (let guard = 0; guard < 500; guard++) {
    const spent = outlayOf(plan, levers);
    const left = budget - spent;
    if (left < 1) break;
    const cur = evaluate(plan).value;
    let best: { id: string; chunk: number; ratio: number } | null = null;
    for (const l of paid) {
      const room = Math.min(l.cap - (plan[l.id] ?? 0), left);
      if (room < 1) continue;
      const chunks = new Set<number>();
      for (let c = step; c < room; c *= 2) chunks.add(Math.round(c));
      chunks.add(Math.round(room));
      for (const c of chunks) {
        const ratio = (evaluate({ ...plan, [l.id]: (plan[l.id] ?? 0) + c }).value - cur) / c;
        // Prefer a higher rate. Within 0.1 cent, prefer the lever where the money is better off
        // (FHSA before RRSP before donations), then the bigger chunk (a linear stretch).
        const tied = best && Math.abs(ratio - best.ratio) <= TIE;
        if (
          !best ||
          ratio > best.ratio + TIE ||
          (tied && PREF[l.kind] < PREF[kindOf(best.id)]) ||
          (tied && PREF[l.kind] === PREF[kindOf(best.id)] && c > best.chunk)
        ) {
          best = { id: l.id, chunk: c, ratio };
        }
      }
    }
    if (!best || best.ratio < minGain) break;
    plan[best.id] = (plan[best.id] ?? 0) + best.chunk;
    if (!order.includes(best.id)) order.push(best.id);
    pushFrontier();
  }

  // 3. Exchange polish.
  const paidIds = paid.map((l) => l.id);
  const capOf = (id: string) => paid.find((l) => l.id === id)!.cap;
  for (let delta = step * 4; delta >= 10; delta = Math.floor(delta / 2)) {
    for (let guard = 0, improved = true; improved && guard < 200; guard++) {
      improved = false;
      const cur = evaluate(plan).value;
      const slack = budget - outlayOf(plan, levers);
      const moves: Plan[] = [];
      for (const i of paidIds) {
        const xi = plan[i] ?? 0;
        if (xi + delta <= capOf(i) && slack >= delta) moves.push({ ...plan, [i]: xi + delta });
        if (xi >= delta) moves.push({ ...plan, [i]: xi - delta }); // in case spending hurts
        for (const j of paidIds) {
          if (i === j || (plan[j] ?? 0) < delta || xi + delta > capOf(i)) continue;
          moves.push({ ...plan, [i]: xi + delta, [j]: (plan[j] ?? 0) - delta });
        }
      }
      for (const m of moves) {
        const gain = evaluate(m).value - cur;
        const addedOutlay = outlayOf(m, levers) - outlayOf(plan, levers);
        // Adding money must clear the minimum return; shuffling or removing just has to help.
        const ok = addedOutlay > 0 ? gain / addedOutlay >= minGain : gain > 0.005;
        if (ok) {
          Object.assign(plan, m);
          for (const k of Object.keys(m)) if (m[k] > 0 && !order.includes(k)) order.push(k);
          improved = true;
          break;
        }
      }
    }
  }
  for (const k of Object.keys(plan)) if (plan[k] <= 0) delete plan[k];

  // Attribution: add strategies one at a time, in the order the search picked them,
  // so the per-strategy gains add up exactly to the total.
  const lines: PlanLine[] = [];
  let partial: Plan = {};
  let prev = baseline;
  for (const id of order.filter((id) => (plan[id] ?? 0) > 0)) {
    const l = levers.find((x) => x.id === id)!;
    partial = { ...partial, [id]: plan[id] };
    const o = evaluate(partial);
    const outlay = l.outlayPerDollar * plan[id];
    const refundGain = round2(o.refund - prev.refund);
    const benefitsGain = round2(o.benefits - prev.benefits);
    const dl = deadlineFor(l.kind, year);
    lines.push({
      leverId: id,
      kind: l.kind,
      person: l.person,
      label: l.label,
      amount: round2(plan[id]),
      outlay: round2(outlay),
      refundGain,
      benefitsGain,
      netCashCost: round2(outlay - refundGain - benefitsGain),
      moneyFate: l.moneyFate,
      deadline: dl.text,
      deadlinePassed: deadlinePassed(l.kind, year, today),
      caveat: CAVEATS[l.kind],
    });
    prev = o;
  }

  const final = evaluate(plan);
  const finalOutlay = round2(outlayOf(plan, levers));
  if (frontier[frontier.length - 1].outlay === finalOutlay) frontier.pop();
  frontier.push({ outlay: finalOutlay, refund: final.refund, benefits: final.benefits, value: final.value });
  const sum = (f: (p: PlanLine) => number) => round2(lines.reduce((s, p) => s + f(p), 0));
  const totals = {
    outlay: sum((p) => p.outlay),
    refundGain: round2(final.refund - baseline.refund),
    benefitsGain: round2(final.benefits - baseline.benefits),
    netCashCost: 0,
    outlayKept: sum((p) => (p.moneyFate.startsWith('kept') ? p.outlay : 0)),
    outlayGone: sum((p) => (p.moneyFate === 'given-away' ? p.outlay : 0)),
  };
  totals.netCashCost = round2(totals.outlay - totals.refundGain - totals.benefitsGain);

  // Payback curves for every lever on its own, from today's return.
  const profiles = opts.profiles === false ? [] : levers.map((l) => profileLever(evaluate, {}, l));

  if (budget <= 0 && paid.length) notes.push('Budget is $0, so only strategies that need no new cash were considered. Pass a budget to see contribution strategies.');
  if (lines.some((l) => l.deadlinePassed)) {
    notes.push(`Some deadlines for ${year} have passed; those lines are what-ifs for next year, not actions you can still take.`);
  }

  return {
    year,
    objective,
    budget,
    baseline: { refund: baseline.refund, benefits: baseline.benefits },
    optimized: { refund: final.refund, benefits: final.benefits },
    plan: lines,
    totals,
    frontier: thinFrontier(frontier),
    profiles,
    otherIdeas: otherIdeas(req, final.response, year),
    notes,
    evaluations: evaluate.count(),
    optimizedResponse: final.response,
  };
}

/** Keeps the frontier readable: the corners where the payback rate changes. */
function thinFrontier(pts: FrontierPoint[]): FrontierPoint[] {
  if (pts.length <= 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1];
    const b = pts[i];
    const c = pts[i + 1];
    const r1 = (b.value - a.value) / Math.max(1, b.outlay - a.outlay);
    const r2 = (c.value - b.value) / Math.max(1, c.outlay - b.outlay);
    if (Math.abs(r1 - r2) > 0.005) out.push(b);
  }
  out.push(pts[pts.length - 1]);
  return out;
}
