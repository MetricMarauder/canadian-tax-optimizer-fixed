import { z } from 'zod';
import type { CalculateRequest, CalculateResponse } from '@/lib/api/types';
import { calculate } from '@/lib/api/calculate';
import { getConfig, PROVINCE_CODES, SUPPORTED_YEARS, type ProvinceCode, type TaxYearConfig } from '@/lib/tax/config';
import { householdCash } from '@/lib/tax/contributionSplit';
import { round2 } from '@/lib/tax/income';

/**
 * RRSP vs TFSA planner.
 *
 * Projects a working life at today's income to retirement and through it, all in today's dollars
 * (so brackets and benefits are assumed to keep pace with inflation and the return is after
 * inflation):
 *
 * 1. Working years: every year until retirement you set aside the same take-home amount. An RRSP
 *    contribution R costs R minus the refund and benefits it brings (from `calculate()` at your
 *    income); whatever take-home money is left goes to the TFSA. RRSP contributions are capped at
 *    your yearly room (18% of income up to the dollar limit, unless you enter your own).
 * 2. Retirement income: CPP/QPP is estimated from your current earnings, plus OAS and any workplace
 *    pension you enter.
 * 3. Retirement years: both balances keep growing while you draw them down in equal yearly amounts
 *    over the withdrawal years. RRSP/RRIF withdrawals are taxed on top of your other retirement
 *    income (with the federal age amount, pension income amount and OAS clawback); TFSA
 *    withdrawals aren't taxed.
 *
 * The planner tries every RRSP amount from zero up to the most you could put in, and picks the one
 * that leaves the most after-tax income in retirement.
 */

export const SavingsPlannerInputSchema = z
  .object({
    year: z.coerce
      .number()
      .int()
      .refine((y) => (SUPPORTED_YEARS as readonly number[]).includes(y), {
        message: `Supported tax years: ${SUPPORTED_YEARS.join(', ')}`,
      }),
    province: z.enum(PROVINCE_CODES),
    age: z.number().int().min(18).max(70),
    /** Employment income today. Assumed to stay at this level (in today's dollars) until retirement. */
    employmentIncome: z.number().min(0),
    /** Take-home pay set aside every year until retirement, split between the RRSP and TFSA. */
    yearlySavings: z.number().min(0),
    /** RRSP room each year. 0 = 18% of income up to the yearly dollar limit. */
    rrspRoomPerYear: z.number().min(0).default(0),
    /** Age when withdrawals start. */
    retirementAge: z.number().int().min(55).max(71).default(65),
    /** Years over which both accounts are drawn down. */
    withdrawalYears: z.number().int().min(1).max(40).default(25),
    /** Yearly return after inflation, as a fraction (0.04 = 4%). */
    realReturn: z.number().min(-0.05).max(0.15),
    /** Workplace pension and other taxable retirement income, yearly, today's dollars. */
    otherRetirementIncome: z.number().min(0).default(0),
    /** CPP/QPP at 65, yearly. Leave out to estimate it from employment income. */
    cppPension: z.number().min(0).optional(),
    /** Count a full OAS pension in retirement. */
    includeOas: z.boolean().default(true),
  })
  .refine((v) => v.retirementAge > v.age, { message: 'Retirement age must be after your current age', path: ['retirementAge'] });

export type SavingsPlannerInput = z.input<typeof SavingsPlannerInputSchema>;
type ParsedInput = z.infer<typeof SavingsPlannerInputSchema>;

export type Strategy = {
  /** RRSP contribution each year (pre-tax dollars). */
  rrspPerYear: number;
  /** TFSA contribution each year. */
  tfsaPerYear: number;
  /** Refund plus benefits each year from the RRSP contribution. */
  refundPerYear: number;
  /** Balances when withdrawals start, today's dollars. */
  rrspBalance: number;
  tfsaBalance: number;
  /** Yearly withdrawals in retirement. */
  rrspWithdrawal: number;
  tfsaWithdrawal: number;
  /** Tax, clawback and lost benefits each retirement year caused by the RRSP withdrawal. */
  taxOnWithdrawal: number;
  /** After-tax income from these savings each retirement year. */
  afterTaxIncome: number;
};

export type RetirementBaseline = {
  cpp: number;
  /** True when CPP/QPP was estimated rather than entered. */
  cppEstimated: boolean;
  oas: number;
  other: number;
  /** Tax minus benefits on that income alone (positive = you pay). */
  taxOnBaseline: number;
};

export type SavingsPlan = {
  yearsOfSaving: number;
  rrspRoomPerYear: number;
  /** Value at retirement of one dollar saved every year. */
  accumulationFactor: number;
  /** Yearly withdrawal per dollar of balance at retirement. */
  payoutRate: number;
  baseline: RetirementBaseline;
  recommended: Strategy;
  allTfsa: Strategy;
  maxRrsp: Strategy;
  /** Refund plus benefits per RRSP dollar, for the recommended amount (or the first $1,000 if none). */
  rateNow: number;
  /** Tax, clawback and lost benefits per RRSP dollar withdrawn, for the recommended amount (or the first $1,000 if none). */
  rateLater: number;
  /** After-tax retirement income for each RRSP amount tried. */
  curve: { rrspPerYear: number; afterTaxIncome: number }[];
  notes: string[];
};

/**
 * CPP/QPP pension at 65 in today's dollars, assuming a full career at current earnings: 25% of
 * earnings up to the YMPE, plus the post-2019 enhancement in proportion to the years contributed
 * since 2019 (or since 18, if later) out of 40.
 */
export function estimateCppPension(
  cfg: TaxYearConfig,
  input: { employmentIncome: number; age: number; year: number }
): number {
  const { ympe, yampe } = cfg.payroll.cpp;
  const p = cfg.retirement.cppPension;
  const e = input.employmentIncome;
  const upToYmpe = Math.min(e, ympe);
  const ympeToYampe = Math.max(0, Math.min(e, yampe) - ympe);
  const startYear = Math.max(p.enhancementStartYear, input.year - (input.age - 18));
  const yearAt65 = input.year + (65 - input.age);
  const enhancedYears = Math.min(p.fullEnhancementYears, Math.max(0, yearAt65 - startYear));
  const phaseIn = enhancedYears / p.fullEnhancementYears;
  return round2(p.baseRate * upToYmpe + phaseIn * (p.enhancedFirstRate * upToYmpe + p.enhancedSecondRate * ympeToYampe));
}

function emptyRequest(input: ParsedInput, age: number): CalculateRequest {
  const province = input.province as ProvinceCode;
  return {
    year: input.year,
    province,
    household: { maritalStatus: 'single', claimant: 'taxpayer' },
    taxpayer: {
      age,
      province,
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

/** Value at retirement of 1 saved at the start of each of n years, growing at g. */
export function accumulationFactor(g: number, n: number): number {
  if (Math.abs(g) < 1e-12) return n;
  return ((1 + g) * (Math.pow(1 + g, n) - 1)) / g;
}

/** Equal yearly withdrawal (at the start of each year) that empties a balance of 1 over n years while it keeps growing at g. */
export function payoutRate(g: number, n: number): number {
  if (Math.abs(g) < 1e-12) return 1 / n;
  return g / ((1 + g) * (1 - Math.pow(1 + g, -n)));
}

function memo(fn: (x: number) => number): (x: number) => number {
  const cache = new Map<number, number>();
  return (x) => {
    const key = Math.round(x * 100);
    let v = cache.get(key);
    if (v === undefined) {
      v = fn(x);
      cache.set(key, v);
    }
    return v;
  };
}

export function planSavings(raw: SavingsPlannerInput): SavingsPlan {
  const input = SavingsPlannerInputSchema.parse(raw);
  const cfg = getConfig(input.year);
  const r = cfg.retirement;
  const notes: string[] = [];

  // ---- Working years: refund and take-home cost of an RRSP contribution at today's income ------
  const cashNow = memo((rrsp) => {
    const req = emptyRequest(input, input.age);
    req.taxpayer.income.employment = input.employmentIncome;
    req.taxpayer.deductions.rrspContributions = rrsp;
    return householdCash(calculate(req));
  });
  const refund = (rrsp: number) => cashNow(rrsp) - cashNow(0);
  const takeHomeCost = (rrsp: number) => rrsp - refund(rrsp);

  const defaultRoom = Math.min(r.rrspEarnedIncomeRate * input.employmentIncome, r.rrspDollarLimit);
  const room = round2(Math.min(input.rrspRoomPerYear > 0 ? input.rrspRoomPerYear : defaultRoom, input.employmentIncome));
  if (input.rrspRoomPerYear === 0 && input.employmentIncome > 0) {
    notes.push(
      `RRSP room is taken as 18% of your income up to the ${input.year} limit, about $${Math.round(room).toLocaleString('en-CA')} a year. A workplace pension lowers it; your notice of assessment has your figure.`
    );
  }

  // Most RRSP a year: the contribution whose take-home cost uses all the savings, capped by room.
  let maxRrsp = room;
  if (takeHomeCost(room) > input.yearlySavings) {
    let lo = 0;
    let hi = room;
    for (let i = 0; i < 40 && hi - lo > 0.5; i++) {
      const mid = (lo + hi) / 2;
      if (takeHomeCost(mid) <= input.yearlySavings) lo = mid;
      else hi = mid;
    }
    maxRrsp = Math.floor(lo);
  }

  const yearsOfSaving = input.retirementAge - input.age;
  const accum = accumulationFactor(input.realReturn, yearsOfSaving);
  const payout = payoutRate(input.realReturn, input.withdrawalYears);

  // ---- Retirement: income from CPP/QPP, OAS and pensions, plus the RRSP withdrawal --------------
  const cppEstimated = input.cppPension === undefined;
  const cpp = cppEstimated ? estimateCppPension(cfg, input) : (input.cppPension as number);
  const oas = input.includeOas ? r.oas.annualMax : 0;
  const other = input.otherRetirementIncome;
  const retiredAge = Math.max(65, input.retirementAge);
  const abatement = input.province === 'QC' ? cfg.federal.quebecAbatement : 0;

  /** Benefits minus tax in a retirement year with `withdrawal` from the RRSP on top of other income. */
  const cashLater = memo((withdrawal) => {
    const net = cpp + oas + other + withdrawal;
    const req = emptyRequest(input, retiredAge);
    req.taxpayer.income.other = net;
    req.taxpayer.benefits.cwbEligible = false;
    const res: CalculateResponse = calculate(req);
    // Federal credits for 65+ that the estimator's engine doesn't apply: the age amount (reduced by
    // 15% of net income over the threshold) and the pension income amount (RRIF withdrawals and
    // workplace pensions). Both are non-refundable, so they can't cut federal tax below zero.
    const ageAmount = Math.max(0, r.ageAmount.max - r.ageAmount.rate * Math.max(0, net - r.ageAmount.threshold));
    const pensionAmount = Math.min(r.pensionIncomeAmount, withdrawal + other);
    const credit = cfg.federal.lowestRate * (ageAmount + pensionAmount);
    const fedAfter = res.taxpayer.federal.taxAfterCredits;
    const usable = Math.min(credit, fedAfter / (1 - abatement)) * (1 - abatement);
    const oasClawback = Math.min(oas, r.oas.recoveryRate * Math.max(0, net - r.oas.recoveryThreshold));
    return householdCash(res) + usable - oasClawback;
  });
  const baselineCash = cashLater(0);

  const strategy = (rrspPerYear: number): Strategy => {
    const tfsaPerYear = Math.max(0, input.yearlySavings - takeHomeCost(rrspPerYear));
    const rrspBalance = rrspPerYear * accum;
    const tfsaBalance = tfsaPerYear * accum;
    const rrspWithdrawal = rrspBalance * payout;
    const tfsaWithdrawal = tfsaBalance * payout;
    const taxOnWithdrawal = baselineCash - cashLater(rrspWithdrawal);
    return {
      rrspPerYear: round2(rrspPerYear),
      tfsaPerYear: round2(tfsaPerYear),
      refundPerYear: round2(refund(rrspPerYear)),
      rrspBalance: round2(rrspBalance),
      tfsaBalance: round2(tfsaBalance),
      rrspWithdrawal: round2(rrspWithdrawal),
      tfsaWithdrawal: round2(tfsaWithdrawal),
      taxOnWithdrawal: round2(taxOnWithdrawal),
      afterTaxIncome: round2(rrspWithdrawal - taxOnWithdrawal + tfsaWithdrawal),
    };
  };

  // ---- Search every RRSP amount from 0 to the most possible -------------------------------------
  const POINTS = 40;
  const tried = new Map<number, Strategy>();
  const tryAt = (x: number): Strategy => {
    const key = Math.round(Math.min(maxRrsp, Math.max(0, x)));
    let s = tried.get(key);
    if (!s) {
      s = strategy(key);
      tried.set(key, s);
    }
    return s;
  };
  for (let i = 0; i <= POINTS; i++) tryAt((maxRrsp * i) / POINTS);
  const bestOf = () =>
    [...tried.values()].reduce((best, s) => (s.afterTaxIncome > best.afterTaxIncome + 0.005 ? s : best));
  let best = bestOf();
  const step = maxRrsp / POINTS;
  for (let i = -8; i <= 8; i++) tryAt(best.rrspPerYear + (step * i) / 8);
  best = bestOf();

  const allTfsa = tryAt(0);
  const max = tryAt(maxRrsp);
  // Prefer the simpler plan when a split gains less than $1 a year.
  if (best.afterTaxIncome - allTfsa.afterTaxIncome < 1) best = allTfsa;
  else if (best.afterTaxIncome - max.afterTaxIncome < 1) best = max;

  const firstSlice = Math.max(1, Math.min(1000, maxRrsp));
  const rateNow = best.rrspPerYear > 0 ? best.refundPerYear / best.rrspPerYear : refund(firstSlice) / firstSlice;
  const firstWithdrawal = firstSlice * accum * payout;
  const rateLater =
    best.rrspWithdrawal > 0
      ? best.taxOnWithdrawal / best.rrspWithdrawal
      : (baselineCash - cashLater(firstWithdrawal)) / firstWithdrawal;

  // ---- Notes -------------------------------------------------------------------------------------
  if (best.tfsaPerYear > r.tfsaAnnualLimit) {
    notes.push(
      `This puts more than the $${r.tfsaAnnualLimit.toLocaleString('en-CA')} yearly TFSA limit in your TFSA. That works only with unused room carried forward; beyond it the money would go in a taxable account, which isn't modelled.`
    );
  }
  if (input.retirementAge < 65) {
    notes.push('Withdrawals before 65 are taxed here as if CPP and OAS had already started, which overstates your income in those years.');
  }
  if (cpp + oas + other < 25000) {
    notes.push(
      'With a low retirement income you may get the Guaranteed Income Supplement, which RRSP withdrawals reduce. It is not modelled, so a TFSA likely does better than shown.'
    );
  }
  if (cppEstimated) {
    notes.push('CPP is estimated from your current earnings, assuming a full career at that level and payments from 65. My Service Canada Account has your own estimate.');
  }
  notes.push('Federal age and pension credits and the OAS clawback are included; provincial age and pension credits, a spouse and pension splitting are not.');

  const curve = [...tried.values()]
    .sort((a, b) => a.rrspPerYear - b.rrspPerYear)
    .map((s) => ({ rrspPerYear: s.rrspPerYear, afterTaxIncome: s.afterTaxIncome }));

  return {
    yearsOfSaving,
    rrspRoomPerYear: room,
    accumulationFactor: Math.round(accum * 10000) / 10000,
    payoutRate: Math.round(payout * 1e6) / 1e6,
    baseline: { cpp, cppEstimated, oas, other, taxOnBaseline: round2(-baselineCash) },
    recommended: best,
    allTfsa,
    maxRrsp: max,
    rateNow: Math.round(rateNow * 10000) / 10000,
    rateLater: Math.round(rateLater * 10000) / 10000,
    curve,
    notes,
  };
}
