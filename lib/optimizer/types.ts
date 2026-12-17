import type { CalculateRequest, CalculateResponse } from '@/lib/api/types';

/**
 * What the optimizer maximizes.
 * - 'refund': the refund (or minus the balance owing) on the returns.
 * - 'cash': the refund plus benefits paid separately (CCB, GST/HST credit, provincial benefits),
 *   since lowering net income can raise those too.
 */
export type Objective = 'refund' | 'cash';

export type Person = 'taxpayer' | 'spouse';

export type LeverKind = 'rrsp' | 'fhsa' | 'donation' | 'lossHarvest';

/** What happens to the money you put into a strategy. */
export type MoneyFate =
  /** Still yours, inside an RRSP. Tax is deferred, not cancelled: withdrawals are taxed later. */
  | 'kept-tax-deferred'
  /** Still yours, inside an FHSA. Tax-free if used for a qualifying first home. */
  | 'kept-home-account'
  /** Gone: given to a registered charity. */
  | 'given-away'
  /** No new money needed (e.g. selling an investment that is down to realize the loss). */
  | 'no-outlay';

/** Extra inputs the tax form doesn't collect but some strategies need. All optional. */
export type PersonStrategyInputs = {
  /** Can open/contribute to an FHSA (first-time home buyer, 18+, Canadian resident). */
  fhsaEligible?: boolean;
  /** FHSA participation room for the year, including carry-forward (default $8,000). */
  fhsaRoom?: number;
  /** Unrealized capital losses on investments in non-registered accounts that could be sold. */
  unrealizedCapitalLosses?: number;
};

export type OptimizerOptions = {
  /** Most new cash you're willing to put in (RRSP, FHSA, donations). Default 0. */
  budget?: number;
  objective?: Objective;
  /**
   * Most you'd donate to charity. Default 0: donations are money given away, so they're only
   * put in the plan if you say you'd give anyway. Their payback rate is always shown.
   */
  maxDonation?: number;
  /** Smallest dollar step the search uses. Defaults to about budget / 40, between $50 and $1,000. */
  step?: number;
  /** A dollar is only spent if it returns at least this much (default 0.5 cents). */
  minGainPerDollar?: number;
  taxpayer?: PersonStrategyInputs;
  spouse?: PersonStrategyInputs;
  /** Compute the per-strategy payback curves (default true). Turn off for batch runs. */
  profiles?: boolean;
  /**
   * Engine results to reuse across runs of the same request (e.g. one household at several
   * budgets). Only share a cache between runs with the same request, levers and objective.
   */
  cache?: Map<string, Outcome>;
  /** "Today", for deadline checks. Defaults to the current date. */
  today?: Date;
};

export type Lever = {
  id: string;
  kind: LeverKind;
  person: Person;
  label: string;
  /** Most that can go into this lever (dollars). */
  cap: number;
  /** Cash outlay per dollar of the lever (1 for contributions/donations, 0 for loss harvesting). */
  outlayPerDollar: 0 | 1;
  moneyFate: MoneyFate;
  /** True if the lever is only profiled (shown), never put in the plan. */
  profileOnly?: boolean;
  apply: (req: CalculateRequest, amount: number) => void;
};

/** Dollars put into each lever, by lever id. */
export type Plan = Record<string, number>;

export type Outcome = {
  refund: number;
  benefits: number;
  /** The objective value. */
  value: number;
  response: CalculateResponse;
};

/** How a strategy pays back on its own, from your current return. */
export type RateSegment = { from: number; to: number; centsPerDollar: number };

export type StrategyProfile = {
  leverId: string;
  label: string;
  cap: number;
  segments: RateSegment[];
  profileOnly: boolean;
};

export type PlanLine = {
  leverId: string;
  kind: LeverKind;
  person: Person;
  label: string;
  amount: number;
  outlay: number;
  refundGain: number;
  benefitsGain: number;
  /** Outlay minus everything that comes back this year. Negative means you come out ahead. */
  netCashCost: number;
  moneyFate: MoneyFate;
  deadline: string;
  deadlinePassed: boolean;
  caveat: string;
};

export type FrontierPoint = { outlay: number; refund: number; benefits: number; value: number };

export type OptimizerResult = {
  year: number;
  objective: Objective;
  budget: number;
  baseline: { refund: number; benefits: number };
  optimized: { refund: number; benefits: number };
  plan: PlanLine[];
  totals: {
    outlay: number;
    refundGain: number;
    benefitsGain: number;
    netCashCost: number;
    /** Outlay that stays yours (RRSP/FHSA). */
    outlayKept: number;
    /** Outlay that's gone (donations). */
    outlayGone: number;
  };
  /** Best value found at each spend level along the search path. */
  frontier: FrontierPoint[];
  profiles: StrategyProfile[];
  /** Ideas this engine can't put a number on, triggered by the inputs. */
  otherIdeas: string[];
  notes: string[];
  evaluations: number;
  optimizedResponse: CalculateResponse;
};
