import type { CalculateRequest, CalculateResponse, PersonInput } from '@/lib/api/types';
import type { RuleItem } from '@/lib/rules/types';
import { calculateOptimizedHouseholdFromItems } from '@/lib/tax/household';
import { round2 } from '@/lib/tax/income';

const MAX = 3000;
const annualCwb = (r: CalculateResponse) => round2(r.taxpayer.cwb.amount + (r.spouse?.cwb.amount ?? 0));
const netCwb = (r: CalculateResponse) => round2(r.taxpayer.cwb.netAtFiling + (r.spouse?.cwb.netAtFiling ?? 0));
const remaining = (p?: PersonInput) => p ? Math.min(MAX, p.deductions.rrspDeductionLimit > 0
  ? Math.max(0, p.deductions.rrspDeductionLimit - p.deductions.rrspContributions) : MAX) : 0;

function add(p: PersonInput, n: number): PersonInput {
  return { ...p, deductions: { ...p.deductions, rrspContributions: round2(p.deductions.rrspContributions + n) } };
}

/** Check an RRSP-only what-if, independent of the user's actual contribution budget.
 * The phase-out distance is a necessary (not sufficient) condition: a deduction can
 * also reduce the secondary-earner exemption, cancelling its effect on AFNI.
 * Recalculate real returns for both allocation directions, rather than assuming a
 * dollar of RRSP always reduces AFNI by a dollar. Never mutate the actual input. */
export function cwbRrspOpportunity(req: CalculateRequest, base: CalculateResponse, items: RuleItem[]): CalculateResponse['cwbRrspOpportunity'] {
  if (annualCwb(base) > 0) return;
  const gaps = [base.taxpayer.cwb.incomeReductionToQualify, base.spouse?.cwb.incomeReductionToQualify]
    .filter((x): x is number => typeof x === 'number');
  if (!gaps.length || Math.min(...gaps) >= MAX) return;
  const spouse = req.household.maritalStatus !== 'single' ? req.spouse : undefined;
  const tRoom = remaining(req.taxpayer);
  const sRoom = remaining(spouse);
  const max = Math.floor(Math.min(MAX, tRoom + sRoom));
  if (!max) return;

  function trial(n: number) {
    const candidates = [...new Set([Math.max(0, n - sRoom), Math.min(n, tRoom)])];
    let best: { r: CalculateResponse; t: number; s: number } | undefined;
    for (const t of candidates) {
      const s = round2(n - t);
      const r = calculateOptimizedHouseholdFromItems({
        ...req, taxpayer: add(req.taxpayer, t),
        spouse: spouse ? add(spouse, s) : undefined,
      }, items);
      if (!best || annualCwb(r) > annualCwb(best.r) ||
        (annualCwb(r) === annualCwb(best.r) && netCwb(r) > netCwb(best.r))) best = { r, t, s };
    }
    return best!;
  }
  const projected = trial(max);
  if (annualCwb(projected.r) <= 0) return;
  let lo = Math.max(1, Math.floor(Math.min(...gaps))), hi = max;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (annualCwb(trial(mid).r) > 0) hi = mid;
    else lo = mid + 1;
  }
  const first = trial(lo);
  return {
    minimumRrsp: lo,
    modeledRrsp: max,
    taxpayerRrsp: round2(projected.t),
    spouseRrsp: round2(projected.s),
    annualCwb: annualCwb(projected.r),
    netCwbAtFiling: netCwb(projected.r),
    roomUnconfirmed: (Math.max(projected.t, first.t) > 0 && req.taxpayer.deductions.rrspDeductionLimit <= 0)
      || (Math.max(projected.s, first.s) > 0 && !!spouse && spouse.deductions.rrspDeductionLimit <= 0),
  };
}
