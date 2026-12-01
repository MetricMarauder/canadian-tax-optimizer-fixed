import type { CalculateRequest, CalculateResponse, ContributionSplit } from '@/lib/api/types';
import type { RuleItem } from '@/lib/rules/types';
import { calculateOptimizedHouseholdFromItems } from '@/lib/tax/household';
import { round2 } from '@/lib/tax/income';

/** FHSA annual participation room. Carry-forward room isn't collected, so it isn't assumed. */
export const FHSA_ANNUAL_LIMIT = 8000;

/** Trials on the first pass over the full range. */
const COARSE_POINTS = 16;
/** Refinement stops once the step is this small (dollars). */
const MIN_STEP = 10;

type Range = { min: number; max: number };

/** Cash to the household: refund (or minus owing) plus benefits paid separately. */
export function householdCash(res: CalculateResponse): number {
  return res.household.refundOrOwing + res.household.benefitsPaidSeparatelyTotal;
}

/**
 * Range for the spouse's share of a household total, given each person's own cap.
 * The taxpayer takes the rest, so the spouse must take at least `total - taxpayerCap`.
 */
function shareRange(total: number, taxpayerCap: number, spouseCap: number): Range {
  return { min: Math.max(0, total - taxpayerCap), max: Math.min(total, spouseCap) };
}

function clamp(v: number, r: Range): number {
  return Math.min(r.max, Math.max(r.min, v));
}

/**
 * Finds the split of the household's RRSP and FHSA deductions between spouses that leaves the
 * most cash in the household (refund plus benefits).
 *
 * The household's total RRSP and FHSA amounts stay the same; only who deducts them moves.
 * RRSP: each person can deduct up to their own deduction limit (a spousal RRSP lets either
 * spouse fund the other's plan, but the deduction always uses the contributor's limit). If no
 * limit is entered, the person's own contribution is used as the cap.
 * FHSA: each person has their own account. Amounts move only when both spouses contribute, up
 * to the larger of their own contribution and the $8,000 annual limit.
 *
 * RRSP and FHSA deductions both reduce net income the same way, so the search is over the
 * spouse's combined deduction, which is then split back into RRSP and FHSA within the caps.
 */
export function optimizeContributionSplit(
  req: CalculateRequest,
  items: RuleItem[],
  base?: CalculateResponse
): ContributionSplit | undefined {
  const tp = req.taxpayer;
  const sp = req.spouse;
  if (!sp || req.household.maritalStatus === 'single') return undefined;

  const notes: string[] = [];
  const rrspCap = (p: typeof tp, who: string) => {
    if (p.deductions.rrspDeductionLimit > 0) return p.deductions.rrspDeductionLimit;
    if (p.deductions.rrspContributions > 0) {
      notes.push(`No RRSP deduction limit entered for the ${who}, so their RRSP deduction is capped at what they entered.`);
    }
    return p.deductions.rrspContributions;
  };
  // Only what each person can actually deduct counts toward the total being split.
  const tpRrsp = Math.min(tp.deductions.rrspContributions, rrspCap(tp, 'taxpayer'));
  const spRrsp = Math.min(sp.deductions.rrspContributions, rrspCap(sp, 'spouse'));
  const rrspTotal = tpRrsp + spRrsp;
  const rrspRange = shareRange(
    rrspTotal,
    Math.max(tpRrsp, tp.deductions.rrspDeductionLimit),
    Math.max(spRrsp, sp.deductions.rrspDeductionLimit)
  );

  const tpFhsa = tp.deductions.fhsaContributions ?? 0;
  const spFhsa = sp.deductions.fhsaContributions ?? 0;
  const fhsaTotal = tpFhsa + spFhsa;
  const bothFhsa = tpFhsa > 0 && spFhsa > 0;
  const fhsaRange = bothFhsa
    ? shareRange(fhsaTotal, Math.max(tpFhsa, FHSA_ANNUAL_LIMIT), Math.max(spFhsa, FHSA_ANNUAL_LIMIT))
    : { min: spFhsa, max: spFhsa };
  if (fhsaTotal > 0 && !bothFhsa) {
    notes.push('FHSA amounts stay put: only one spouse contributes, and each FHSA belongs to its holder.');
  }
  if (bothFhsa) {
    notes.push(`FHSA room assumes the $${FHSA_ANNUAL_LIMIT.toLocaleString()} annual limit; carry-forward room may allow more.`);
  }

  const spouseRange: Range = { min: rrspRange.min + fhsaRange.min, max: rrspRange.max + fhsaRange.max };

  const splitFor = (spouseShare: number) => {
    const spRrspShare = clamp(spouseShare - fhsaRange.min, rrspRange);
    const spFhsaShare = clamp(spouseShare - spRrspShare, fhsaRange);
    return {
      taxpayerRrsp: round2(rrspTotal - spRrspShare),
      spouseRrsp: round2(spRrspShare),
      taxpayerFhsa: round2(fhsaTotal - spFhsaShare),
      spouseFhsa: round2(spFhsaShare),
    };
  };

  const evaluate = (spouseShare: number) => {
    const s = splitFor(spouseShare);
    const trial: CalculateRequest = {
      ...req,
      taxpayer: {
        ...tp,
        deductions: { ...tp.deductions, rrspContributions: s.taxpayerRrsp, fhsaContributions: s.taxpayerFhsa },
      },
      spouse: {
        ...sp,
        deductions: { ...sp.deductions, rrspContributions: s.spouseRrsp, fhsaContributions: s.spouseFhsa },
      },
    };
    return { split: s, cash: householdCash(calculateOptimizedHouseholdFromItems(trial, items)) };
  };

  const baseline = base ?? calculateOptimizedHouseholdFromItems(req, items);
  const current = {
    taxpayerRrsp: tp.deductions.rrspContributions,
    spouseRrsp: sp.deductions.rrspContributions,
    taxpayerFhsa: tpFhsa,
    spouseFhsa: spFhsa,
  };
  const currentCash = householdCash(baseline);

  if (spouseRange.max - spouseRange.min < 1) {
    return { current, best: current, householdGain: 0, notes };
  }

  // Each trial reruns the full household optimizer, so keep trials few: a coarse grid over the
  // whole range, then halve the step around the best point down to $10 (about 35 trials).
  // Ties keep the earlier candidate, so results are stable.
  let best = { share: spouseRange.min, cash: -Infinity, split: current };
  const seen = new Set<number>();
  const consider = (share: number) => {
    const s = Math.round(clamp(share, spouseRange));
    if (seen.has(s)) return;
    seen.add(s);
    const r = evaluate(s);
    if (r.cash > best.cash + 0.005) best = { share: s, cash: r.cash, split: r.split };
  };
  const width = spouseRange.max - spouseRange.min;
  let step = width / COARSE_POINTS;
  for (let i = 0; i <= COARSE_POINTS; i++) consider(spouseRange.min + i * step);
  consider(current.spouseRrsp + current.spouseFhsa);
  while (step > MIN_STEP) {
    step /= 2;
    const center = best.share;
    consider(center - step);
    consider(center + step);
  }

  const gain = round2(best.cash - currentCash);
  if (gain < 1) {
    return { current, best: current, householdGain: 0, notes };
  }
  return { current, best: best.split, householdGain: gain, notes };
}
