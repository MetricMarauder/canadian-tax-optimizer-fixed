import { z } from 'zod';
import type { CalculateRequest } from '@/lib/api/types';
import { calculate } from '@/lib/api/calculate';
import { PROVINCE_CODES, SUPPORTED_YEARS, type ProvinceCode } from '@/lib/tax/config';
import { householdCash } from '@/lib/tax/contributionSplit';
import { round2 } from '@/lib/tax/income';

/**
 * RRSP vs TFSA planner.
 *
 * The question: for each dollar of pay you set aside this year, does it end up worth more in an
 * RRSP or a TFSA? Both grow tax-free, so the answer comes down to two rates:
 *
 * - the rate now: refund plus benefits gained by deducting that dollar this year;
 * - the rate later: tax plus benefits lost by withdrawing it (grown) in retirement.
 *
 * A dollar of pay in an RRSP is worth G × (1 − rate later) after tax at retirement. The same
 * dollar taken as pay and put in a TFSA is worth G × (1 − rate now). So the RRSP wins exactly when
 * the rate now is higher.
 *
 * Both rates come from the estimator's own calculation (`calculate()`), so brackets, credits,
 * surtaxes, low-income reductions and income-tested benefits all count. The savings are split into
 * slices; RRSP slices come off the top of this year's income, and their withdrawals stack on top of
 * the other retirement income. Everything is in today's dollars, using this year's rules, which
 * assumes brackets and benefits keep pace with inflation and the return entered is after inflation.
 */

export const SavingsPlannerInputSchema = z.object({
  year: z.coerce
    .number()
    .int()
    .refine((y) => (SUPPORTED_YEARS as readonly number[]).includes(y), {
      message: `Supported tax years: ${SUPPORTED_YEARS.join(', ')}`,
    }),
  province: z.enum(PROVINCE_CODES),
  age: z.number().int().min(18).max(71),
  /** Employment income this year, before the RRSP deduction. */
  employmentIncome: z.number().min(0),
  /** Pay to set aside this year (pre-tax dollars), split between the RRSP and TFSA. */
  amount: z.number().min(0),
  /** RRSP deduction room left this year. 0 means not entered, so no cap is applied. */
  rrspRoom: z.number().min(0).default(0),
  /** Yearly taxable income in retirement before these withdrawals (CPP, OAS, pensions, other RRSPs), today's dollars. */
  retirementIncome: z.number().min(0),
  /** Years until retirement withdrawals start. */
  yearsToRetirement: z.number().int().min(0).max(60),
  /** Yearly return after inflation, as a fraction (0.04 = 4%). */
  realReturn: z.number().min(-0.05).max(0.15),
  /** Years over which the RRSP is drawn down. */
  withdrawalYears: z.number().int().min(1).max(40),
  /** Age when withdrawing (used for age-tested rules). */
  retirementAge: z.number().int().min(50).max(100).default(65),
});

export type SavingsPlannerInput = z.input<typeof SavingsPlannerInputSchema>;
type ParsedInput = z.infer<typeof SavingsPlannerInputSchema>;

export type PlannerAccount = 'RRSP' | 'TFSA';

/** One slice of the savings, with the rates that decide where it goes. */
export type PlannerSlice = {
  /** Dollars into the savings where the slice starts and ends. */
  from: number;
  to: number;
  /** Refund plus benefits gained per dollar deducted this year. */
  rateNow: number;
  /** Tax plus benefits lost per dollar withdrawn in retirement. */
  rateLater: number;
  /** Past the RRSP room, so it can only go in the TFSA. */
  overRoom: boolean;
  account: PlannerAccount;
};

/** A run of neighbouring slices that go to the same account. */
export type PlannerBand = {
  from: number;
  to: number;
  account: PlannerAccount;
  /** Dollar-weighted averages over the band. */
  rateNow: number;
  rateLater: number;
  overRoom: boolean;
};

export type StrategyValue = {
  rrsp: number;
  tfsa: number;
  /** After-tax value at retirement, in today's dollars. */
  afterTaxValue: number;
};

export type SavingsPlan = {
  amount: number;
  rrspAmount: number;
  tfsaAmount: number;
  /** Refund plus benefits from the recommended RRSP amount this year. */
  refundNow: number;
  /** Growth factor (1 + return)^years. */
  growth: number;
  slices: PlannerSlice[];
  bands: PlannerBand[];
  recommended: StrategyValue;
  allTfsa: StrategyValue;
  allRrsp: StrategyValue;
  notes: string[];
};

/** Slice size: about 40 slices over the amount, in whole $100s, at least $250. */
export function sliceStep(amount: number): number {
  return Math.max(250, Math.ceil(amount / 40 / 100) * 100);
}

function baseRequest(input: ParsedInput, age: number): CalculateRequest {
  return {
    year: input.year,
    province: input.province as ProvinceCode,
    household: { maritalStatus: 'single', claimant: 'taxpayer' },
    taxpayer: {
      age,
      province: input.province as ProvinceCode,
      income: { employment: 0, other: 0, capitalGains: 0, eligibleDividends: 0 },
      deductions: {
        rrspContributions: 0,
        // 0 = no cap in the engine; the planner applies the room itself.
        rrspDeductionLimit: 0,
        rppContributions: 0,
        unionDues: 0,
        childCareExpenses: 0,
        numChildrenUnder7: 0,
        numChildren7to16: 0,
        numChildrenDTCEligible: 0,
      },
      credits: { hasDisabilityDTC: false, donations: 0, tuitionFees: 0 },
      benefits: { cwbEligible: true, cwbDisabilityEligible: false, includeBenefitsEstimates: true },
      taxesWithheld: 0,
    },
  };
}

/** Cash this year (refund plus benefits) after deducting `rrsp` from employment income. */
function cashNow(input: ParsedInput, rrsp: number): number {
  const req = baseRequest(input, input.age);
  req.taxpayer.income.employment = input.employmentIncome;
  req.taxpayer.deductions.rrspContributions = rrsp;
  return householdCash(calculate(req));
}

/** Cash in a retirement year (minus tax, plus benefits) with `withdrawal` on top of other income. */
function cashLater(input: ParsedInput, withdrawal: number): number {
  const req = baseRequest(input, input.retirementAge);
  req.taxpayer.income.other = input.retirementIncome + withdrawal;
  req.taxpayer.benefits.cwbEligible = false;
  return householdCash(calculate(req));
}

function value(slices: PlannerSlice[], rrspAmount: number, growth: number): StrategyValue {
  let v = 0;
  for (const s of slices) {
    const size = s.to - s.from;
    v += size * growth * (1 - (s.to <= rrspAmount ? s.rateLater : s.rateNow));
  }
  return { rrsp: rrspAmount, tfsa: round2(slices.at(-1)?.to ?? 0) - rrspAmount, afterTaxValue: round2(v) };
}

function bandsOf(slices: PlannerSlice[]): PlannerBand[] {
  const bands: PlannerBand[] = [];
  for (const s of slices) {
    const size = s.to - s.from;
    const last = bands.at(-1);
    if (last && last.account === s.account && last.overRoom === s.overRoom) {
      const lastSize = last.to - last.from;
      last.rateNow = (last.rateNow * lastSize + s.rateNow * size) / (lastSize + size);
      last.rateLater = (last.rateLater * lastSize + s.rateLater * size) / (lastSize + size);
      last.to = s.to;
    } else {
      bands.push({ from: s.from, to: s.to, account: s.account, rateNow: s.rateNow, rateLater: s.rateLater, overRoom: s.overRoom });
    }
  }
  return bands.map((b) => ({ ...b, rateNow: round4(b.rateNow), rateLater: round4(b.rateLater) }));
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Splits `amount` of this year's pay between an RRSP and a TFSA to leave the most after tax at
 * retirement. Dollars past the RRSP room go to the TFSA.
 */
export function planSavings(raw: SavingsPlannerInput): SavingsPlan {
  const input = SavingsPlannerInputSchema.parse(raw);
  const notes: string[] = [];

  let amount = input.amount;
  if (amount > input.employmentIncome) {
    amount = input.employmentIncome;
    notes.push('The amount to save is capped at your employment income.');
  }
  const room = input.rrspRoom > 0 ? Math.min(input.rrspRoom, amount) : amount;
  if (input.rrspRoom === 0 && amount > 0) {
    notes.push('No RRSP room entered, so the planner assumes all of it fits. Your room is on your latest notice of assessment.');
  }

  const growth = Math.pow(1 + input.realReturn, input.yearsToRetirement);
  // Each RRSP dollar grows by `growth` and is drawn down evenly over the withdrawal years.
  const perYear = growth / input.withdrawalYears;

  const step = sliceStep(amount);
  const edges = new Set<number>([0, amount]);
  for (let x = step; x < amount; x += step) edges.add(x);
  if (room > 0 && room < amount) edges.add(room);
  const points = [...edges].sort((a, b) => a - b);

  const now = points.map((x) => cashNow(input, x));
  // Withdrawals only matter up to the room: slices past it never go in the RRSP.
  const later = points.map((x) => (x <= room ? cashLater(input, x * perYear) : NaN));

  const slices: PlannerSlice[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const from = points[i];
    const to = points[i + 1];
    const size = to - from;
    const overRoom = from >= room;
    const rateNow = (now[i + 1] - now[i]) / size;
    const rateLater = overRoom ? 0 : (later[i] - later[i + 1]) / (size * perYear);
    slices.push({ from, to, rateNow: round4(rateNow), rateLater: round4(rateLater), overRoom, account: 'TFSA' });
  }

  // Best RRSP amount: the prefix (within the room) with the largest total advantage. Rates aren't
  // always monotone (benefit phase-outs), so every prefix is checked, not just the first crossover.
  let bestEnd = 0;
  let bestGain = 0;
  let gain = 0;
  for (const s of slices) {
    if (s.overRoom) break;
    gain += (s.rateNow - s.rateLater) * (s.to - s.from);
    if (gain > bestGain + 1e-9) {
      bestGain = gain;
      bestEnd = s.to;
    }
  }
  for (const s of slices) s.account = s.to <= bestEnd ? 'RRSP' : 'TFSA';

  const rrspAmount = bestEnd;
  if (input.retirementIncome < 25000 && rrspAmount > 0) {
    notes.push(
      'With a low retirement income, RRSP withdrawals can cut the Guaranteed Income Supplement, which this planner does not model. A TFSA may do better than shown.'
    );
  }
  notes.push(
    'Retirement-only rules (OAS and its clawback, the GIS, the age amount and the pension income amount) are not modelled. Rates use this year’s rules in today’s dollars.'
  );

  return {
    amount,
    rrspAmount,
    tfsaAmount: round2(amount - rrspAmount),
    refundNow: round2(now[points.indexOf(rrspAmount)] - now[0]),
    growth: round4(growth),
    slices,
    bands: bandsOf(slices),
    recommended: value(slices, rrspAmount, growth),
    allTfsa: value(slices, 0, growth),
    allRrsp: value(slices, room, growth),
    notes,
  };
}
