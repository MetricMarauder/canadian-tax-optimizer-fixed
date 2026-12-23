import type { CalculateRequest, CalculateResponse, ContributionSplit } from '@/lib/api/types';
import type { RuleItem } from '@/lib/rules/types';
import { calculateOptimizedHouseholdFromItems } from '@/lib/tax/household';
import { round2 } from '@/lib/tax/income';

/** FHSA annual participation room. Carry-forward room isn't collected, so it isn't assumed. */
export const FHSA_ANNUAL_LIMIT = 8000;

/** Trials on the first pass over the full range. */
const COARSE_POINTS = 32;
/** Refine several contenders independently rather than assuming one local maximum. */
const REFINE_STARTS = 4;
const MIN_STEP = 0.01;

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
 * largest combined refund, using separately paid benefits and balance as tie-breakers.
 * This is a hypothetical contribution plan, not a reassignment of existing receipts.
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
    // Preserve the existing FHSA split when the RRSP room can absorb the change.
    const spFhsaShare = round2(clamp(spFhsa, {
      min: Math.max(fhsaRange.min, spouseShare - rrspRange.max),
      max: Math.min(fhsaRange.max, spouseShare - rrspRange.min),
    }));
    const spRrspShare = round2(spouseShare - spFhsaShare);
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
    return { share: spouseShare, split: s, result: calculateOptimizedHouseholdFromItems(trial, items) };
  };

  const baseline = base ?? calculateOptimizedHouseholdFromItems(req, items);
  const current = {
    taxpayerRrsp: tp.deductions.rrspContributions,
    spouseRrsp: sp.deductions.rrspContributions,
    taxpayerFhsa: tpFhsa,
    spouseFhsa: spFhsa,
  };
  type Candidate = ReturnType<typeof evaluate>;
  const baselineCandidate: Candidate = { share: spRrsp + spFhsa, split: current, result: baseline };
  let best = baselineCandidate;
  const gap = (r: CalculateResponse) => round2(Math.abs(r.taxpayer.refundOrOwing - r.spouse!.refundOrOwing));
  const compare = (a: Candidate, b: Candidate) =>
    round2(b.result.household.refundOrOwing - a.result.household.refundOrOwing) ||
    round2(b.result.household.benefitsPaidSeparatelyTotal - a.result.household.benefitsPaidSeparatelyTotal) ||
    round2(gap(a.result) - gap(b.result));
  const seen = new Map<number, Candidate>();
  const consider = (share: number): Candidate => {
    const s = clamp(round2(share), spouseRange);
    const cached = seen.get(s);
    if (cached) return cached;
    const r = evaluate(s);
    seen.set(s, r);
    if (compare(r, best) < 0) best = r;
    return r;
  };

  const width = spouseRange.max - spouseRange.min;
  if (width > 0) {
    const step = width / COARSE_POINTS;
    const coarse: Candidate[] = [];
    for (let i = 0; i <= COARSE_POINTS; i++) coarse.push(consider(spouseRange.min + i * step));
    consider(baselineCandidate.share);
    // Also test the point where the two signed refunds cross (if they do). This
    // catches a balanced point in a flat maximum even when the grid straddles it.
    const difference = (c: Candidate) => c.result.taxpayer.refundOrOwing - c.result.spouse!.refundOrOwing;
    for (let i = 1; i < coarse.length; i++) {
      const left = coarse[i - 1], right = coarse[i];
      const dl = difference(left), dr = difference(right);
      if (dl * dr < 0) consider(left.share + (right.share - left.share) * dl / (dl - dr));
    }

    // Keep several separated contenders, refine each from both directions, and
    // retain the best of every evaluation including the unchanged starting point.
    const starts: Candidate[] = [];
    for (const candidate of [...seen.values()].sort(compare)) {
      if (starts.length >= REFINE_STARTS) break;
      if (starts.every(s => Math.abs(s.share - candidate.share) > step)) starts.push(candidate);
    }
    for (let center of starts) {
      for (let delta = step / 2; delta >= MIN_STEP; delta /= 2) {
        const nearby = [center, consider(center.share - delta), consider(center.share + delta)];
        center = nearby.sort(compare)[0];
      }
    }
  }

  const refunds = (r: CalculateResponse) => ({
    taxpayer: r.taxpayer.refundOrOwing,
    spouse: r.spouse!.refundOrOwing,
    combined: r.household.refundOrOwing,
    separateBenefits: r.household.benefitsPaidSeparatelyTotal,
  });
  return {
    current,
    best: best.split,
    householdGain: round2(householdCash(best.result) - householdCash(baseline)),
    refundGain: round2(best.result.household.refundOrOwing - baseline.household.refundOrOwing),
    currentRefunds: refunds(baseline),
    bestRefunds: refunds(best.result),
    scenariosTested: seen.size + 1,
    notes,
  };
}
