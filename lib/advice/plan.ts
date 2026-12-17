import type { CalculateRequest, CalculateResponse, ContributionAdvice } from '@/lib/api/types';
import type { RuleItem } from '@/lib/rules/types';
import { RULE_ITEMS } from '@/lib/rules/catalog';
import { DEFAULT_YEAR } from '@/lib/tax/config';
import { calculateOptimizedHouseholdFromItems } from '@/lib/tax/household';
import { round2 } from '@/lib/tax/income';
import { adviseContributions } from '@/lib/tax/contributionAdvice';
import { householdCash } from '@/lib/tax/contributionSplit';
import { WARNINGS, deadlineFor, deadlinePassed, type StepKind } from '@/lib/advice/deadlines';

/**
 * A step-by-step plan for the command-line tools, built on the website's contribution advice
 * (`adviseContributions`, which decides how much to put in an FHSA or RRSP and who deducts it).
 * It adds:
 *  - selling investments at a loss to offset this year's capital gains (no new cash needed),
 *    done first because it changes what the contributions are worth;
 *  - for every step, the deadline, a warning, and what it costs you after the refund and
 *    benefits come back.
 */

type Who = 'taxpayer' | 'spouse';

export type PlanOptions = {
  /** Unrealized capital losses in non-registered accounts that could be sold, by person. */
  unrealizedCapitalLosses?: Partial<Record<Who, number>>;
  /** "Today", for deadline checks. Defaults to the current date. */
  today?: Date;
};

export type PlanStep = {
  who: Who;
  kind: StepKind;
  /** Dollars contributed, or capital losses realized. */
  amount: number;
  /** New cash needed (0 for selling at a loss). */
  outlay: number;
  /** Extra refund plus benefits paid separately. */
  cashBack: number;
  /** outlay − cashBack: what the step costs after the refund. Negative means you come out ahead. */
  costAfterRefund: number;
  /** cashBack per dollar of amount. */
  rate: number;
  deadline: string;
  deadlinePassed: boolean;
  warning: string;
};

export type ContributionPlan = {
  year: number;
  before: { refund: number; benefits: number };
  after: { refund: number; benefits: number };
  steps: PlanStep[];
  totals: { outlay: number; cashBack: number; costAfterRefund: number };
  /** The website's advice, run after any loss selling. */
  advice: ContributionAdvice;
  notes: string[];
};

const personOf = (req: CalculateRequest, who: Who) => (who === 'taxpayer' ? req.taxpayer : req.spouse!);

function withLossesRealized(req: CalculateRequest, who: Who, amount: number): CalculateRequest {
  const p = personOf(req, who);
  const next = { ...p, income: { ...p.income, capitalGains: Math.max(0, p.income.capitalGains - amount) } };
  return who === 'taxpayer' ? { ...req, taxpayer: next } : { ...req, spouse: next };
}

/** Best amount of losses to realize for one person: a scan, then a finer search around the best. */
function bestLossAmount(req: CalculateRequest, who: Who, cap: number, items: RuleItem[], startCash: number) {
  const cash = new Map<number, number>();
  const at = (x: number) => {
    if (!cash.has(x)) cash.set(x, householdCash(calculateOptimizedHouseholdFromItems(withLossesRealized(req, who, x), items)));
    return cash.get(x)!;
  };
  let bestX = 0;
  let bestV = startCash;
  for (let k = 1; k <= 16; k++) {
    const x = Math.round((cap * k) / 16);
    if (at(x) > bestV + 0.005) [bestX, bestV] = [x, at(x)];
  }
  for (let d = cap / 32; d >= 10; d /= 2) {
    for (const x of [bestX - d, bestX + d].map(Math.round)) {
      if (x > 0 && x <= cap && at(x) > bestV + 0.005) [bestX, bestV] = [x, at(x)];
    }
  }
  return { amount: bestX, cash: bestV };
}

function step(who: Who, kind: StepKind, amount: number, outlay: number, cashBack: number, year: number, today: Date): PlanStep {
  return {
    who,
    kind,
    amount: round2(amount),
    outlay: round2(outlay),
    cashBack: round2(cashBack),
    costAfterRefund: round2(outlay - cashBack),
    rate: amount > 0 ? Math.round((cashBack / amount) * 10000) / 10000 : 0,
    deadline: deadlineFor(kind, year).text,
    deadlinePassed: deadlinePassed(kind, year, today),
    warning: WARNINGS[kind],
  };
}

export function planContributions(req: CalculateRequest, opts: PlanOptions = {}, items: RuleItem[] = RULE_ITEMS): ContributionPlan {
  const year = req.year ?? DEFAULT_YEAR;
  const today = opts.today ?? new Date();
  const people: Who[] = req.spouse && req.household.maritalStatus !== 'single' ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const notes: string[] = [];
  const steps: PlanStep[] = [];

  const before: CalculateResponse = calculateOptimizedHouseholdFromItems(req, items);
  let current = req;
  let currentRes = before;
  let cash = householdCash(before);

  // 1. Selling at a loss needs no cash, so it goes first.
  for (const who of people) {
    const losses = Math.max(0, opts.unrealizedCapitalLosses?.[who] ?? 0);
    if (losses <= 0) continue;
    const gains = Math.max(0, personOf(current, who).income.capitalGains);
    const name = who === 'taxpayer' ? 'You have' : 'Your spouse has';
    if (gains <= 0) {
      notes.push(`${name} no capital gains entered, so selling at a loss wouldn't change this year's refund. Net capital losses carry back 3 years or forward indefinitely.`);
      continue;
    }
    const best = bestLossAmount(current, who, Math.min(losses, gains), items, cash);
    if (best.amount <= 0) continue;
    steps.push(step(who, 'lossHarvest', best.amount, 0, best.cash - cash, year, today));
    current = withLossesRealized(current, who, best.amount);
    cash = best.cash;
    currentRes = calculateOptimizedHouseholdFromItems(current, items);
  }

  // 2. The website's FHSA/RRSP advice. A tier can hold both accounts; it's one deduction at one
  //    rate, so its cash back is split between them by amount.
  const advice = adviseContributions(current, items, currentRes);
  //    Back-to-back tiers for the same person and account become one step (advice.tiers keeps
  //    the finer detail).
  const add = (who: Who, kind: StepKind, amount: number, cashBack: number) => {
    const last = steps[steps.length - 1];
    if (last && last.who === who && last.kind === kind) {
      steps[steps.length - 1] = step(who, kind, last.amount + amount, last.outlay + amount, last.cashBack + cashBack, year, today);
    } else steps.push(step(who, kind, amount, amount, cashBack, year, today));
  };
  for (const t of advice.tiers) {
    const amount = t.fhsa + t.rrsp;
    if (t.fhsa > 0) add(t.who, 'fhsa', t.fhsa, (t.gain * t.fhsa) / amount);
    if (t.rrsp > 0) add(t.who, 'rrsp', t.rrsp, (t.gain * t.rrsp) / amount);
  }
  notes.push(...advice.notes);
  if (advice.donationNote) notes.push(advice.donationNote);
  if (steps.some((s) => s.deadlinePassed)) {
    notes.push(`Some deadlines for ${year} have passed; those steps are what-ifs, not actions you can still take.`);
  }

  // The household's return with every step applied.
  let final = current;
  for (const s of advice.suggestions) {
    const p = personOf(final, s.who);
    const next = {
      ...p,
      deductions: {
        ...p.deductions,
        fhsaContributions: round2((p.deductions.fhsaContributions ?? 0) + s.fhsa),
        rrspContributions: round2(p.deductions.rrspContributions + s.rrsp),
      },
    };
    final = s.who === 'taxpayer' ? { ...final, taxpayer: next } : { ...final, spouse: next };
  }
  const after = advice.suggestions.length ? calculateOptimizedHouseholdFromItems(final, items) : currentRes;

  const sum = (f: (s: PlanStep) => number) => round2(steps.reduce((a, s) => a + f(s), 0));
  return {
    year,
    before: { refund: before.household.refundOrOwing, benefits: before.household.benefitsPaidSeparatelyTotal },
    after: { refund: after.household.refundOrOwing, benefits: after.household.benefitsPaidSeparatelyTotal },
    steps,
    totals: { outlay: sum((s) => s.outlay), cashBack: sum((s) => s.cashBack), costAfterRefund: sum((s) => s.costAfterRefund) },
    advice,
    notes,
  };
}
