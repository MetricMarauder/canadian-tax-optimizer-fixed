import type { CalculateRequest, CalculateResponse, ContributionAdvice, AdviceStep, PersonInput } from '@/lib/api/types';
import type { RuleItem } from '@/lib/rules/types';
import { DEFAULT_YEAR, getConfig, getProvince, type ProvinceCode } from '@/lib/tax/config';
import { calculateOptimizedHouseholdFromItems } from '@/lib/tax/household';
import { round2 } from '@/lib/tax/income';
import { FHSA_ANNUAL_LIMIT, householdCash } from '@/lib/tax/contributionSplit';

/**
 * How much more to put in an FHSA or RRSP this year, and who should deduct it.
 *
 * Starts from what the household entered and tries several allocation paths, adding deductions
 * in steps and comparing the final combined refund. Within a person the FHSA
 * goes first: the deduction is the same, and FHSA money comes out tax-free for a first home.
 * It stops when room runs out, when the household's budget (if given) is used, or when the next
 * step would bring back less than the lowest tax rate, because past that point the deduction is
 * worth more carried forward to a later year.
 *
 * Donations are only a last resort: they are never suggested as a way to save tax, and a note
 * about them appears only once all FHSA and RRSP room is used.
 */

type Who = 'taxpayer' | 'spouse';
type Room = { who: Who; fhsa: number; rrsp: number; rrspEstimated: boolean };

function roomFor(p: PersonInput, year: number): Room & { who: Who } {
  const r = getConfig(year).retirement;
  const d = p.deductions;
  let rrsp: number;
  let rrspEstimated = false;
  if (d.rrspDeductionLimit > 0) {
    rrsp = Math.max(0, d.rrspDeductionLimit - d.rrspContributions);
  } else {
    rrspEstimated = true;
    const earned = Math.max(0, p.income.employment);
    rrsp = Math.max(0, Math.min(r.rrspEarnedIncomeRate * earned, r.rrspDollarLimit) - d.rrspContributions);
  }
  const fhsaHolder = d.fhsaEligible || (d.fhsaContributions ?? 0) > 0;
  const fhsa = fhsaHolder ? Math.max(0, FHSA_ANNUAL_LIMIT - (d.fhsaContributions ?? 0)) : 0;
  return { who: 'taxpayer', fhsa: round2(fhsa), rrsp: round2(rrsp), rrspEstimated };
}

function withExtra(req: CalculateRequest, who: Who, fhsa: number, rrsp: number): CalculateRequest {
  const p = who === 'taxpayer' ? req.taxpayer : req.spouse!;
  const next: PersonInput = {
    ...p,
    deductions: {
      ...p.deductions,
      fhsaContributions: round2((p.deductions.fhsaContributions ?? 0) + fhsa),
      rrspContributions: round2(p.deductions.rrspContributions + rrsp),
    },
  };
  return who === 'taxpayer' ? { ...req, taxpayer: next } : { ...req, spouse: next };
}

export function adviseContributions(req: CalculateRequest, items: RuleItem[], base?: CalculateResponse): ContributionAdvice {
  const year = req.year ?? DEFAULT_YEAR;
  const cfg = getConfig(year);
  const prov = getProvince(cfg, req.province as ProvinceCode);
  const lowestRate = cfg.federal.lowestRate + (prov.brackets[0]?.rate ?? 0);
  const floor = lowestRate - 0.005;

  const people: Who[] = req.spouse && req.household.maritalStatus !== 'single' ? ['taxpayer', 'spouse'] : ['taxpayer'];
  const rooms = new Map<Who, Room>();
  for (const who of people) {
    const p = who === 'taxpayer' ? req.taxpayer : req.spouse!;
    rooms.set(who, { ...roomFor(p, year), who });
  }
  const notes: string[] = [];
  for (const room of rooms.values()) {
    const name = room.who === 'taxpayer' ? 'your' : "your spouse's";
    if (room.rrspEstimated) {
      notes.push(
        `No RRSP deduction limit was entered, so ${name} RRSP room is estimated at 18% of employment income up to the $${cfg.retirement.rrspDollarLimit.toLocaleString('en-CA')} limit. Your notice of assessment has the real figure, which is based on last year's income.`
      );
    }
  }
  if ([...rooms.values()].some((r) => r.fhsa > 0)) {
    notes.push(
      `FHSA room assumes this year's $${FHSA_ANNUAL_LIMIT.toLocaleString('en-CA')} limit. Unused room from last year can add up to $${FHSA_ANNUAL_LIMIT.toLocaleString('en-CA')} more.`
    );
  }

  const budget = req.household.savingsBudget && req.household.savingsBudget > 0 ? req.household.savingsBudget : Infinity;
  const totalRoom = [...rooms.values()].reduce((s, r) => s + r.fhsa + r.rrsp, 0);
  const stepSize = Math.max(500, Math.ceil(Math.min(totalRoom, budget) / 40 / 500) * 500);

  const baseRes = base ?? calculateOptimizedHouseholdFromItems(req, items);
  const startCash = householdCash(baseRes);
  const gap = (r: CalculateResponse) => r.spouse
    ? round2(Math.abs(r.taxpayer.refundOrOwing - r.spouse.refundOrOwing)) : 0;

  // Preserve the minimum marginal cash-back policy, but try multiple allocation paths
  // and compare their actual final combined refunds. A greedy step can otherwise
  // commit the entire budget to the first spouse on a marginal-rate plateau.
  function runPlan(order: Who[], step: number, refundFirst: boolean) {
    const added = new Map<Who, { fhsa: number; rrsp: number }>(people.map(w => [w, { fhsa: 0, rrsp: 0 }]));
    let current = req;
    let result = baseRes;
    let cash = startCash;
    let spent = 0;
    const steps: AdviceStep[] = [];
    let stoppedBy: ContributionAdvice['stoppedBy'] = 'room';
    for (;;) {
      type Trial = { who: Who; fhsa: number; rrsp: number; cash: number; rate: number; refundRate: number; req: CalculateRequest; result: CalculateResponse };
      let best: Trial | undefined;
      let hadRoom = false;
      for (const who of order) {
        const room = rooms.get(who)!;
        const a = added.get(who)!;
        const fhsaLeft = room.fhsa - a.fhsa;
        const rrspLeft = room.rrsp - a.rrsp;
        const amount = Math.min(step, fhsaLeft + rrspLeft, budget - spent);
        if (amount < 1) continue;
        hadRoom = true;
        const fhsa = Math.min(amount, Math.max(0, fhsaLeft));
        const rrsp = amount - fhsa;
        const trial = withExtra(current, who, fhsa, rrsp);
        const trialResult = calculateOptimizedHouseholdFromItems(trial, items);
        const trialCash = householdCash(trialResult);
        const rate = (trialCash - cash) / amount;
        if (rate < floor) continue;
        const refundRate = (trialResult.household.refundOrOwing - result.household.refundOrOwing) / amount;
        const candidate = { who, fhsa, rrsp, cash: trialCash, rate, refundRate, req: trial, result: trialResult };
        const primary = (t: Trial) => refundFirst ? t.refundRate : t.rate;
        if (!best || primary(candidate) > primary(best) + 1e-9 ||
          (refundFirst && Math.abs(primary(candidate) - primary(best)) <= 1e-9 &&
            (candidate.rate > best.rate + 1e-9 ||
              (Math.abs(candidate.rate - best.rate) <= 1e-9 && gap(candidate.result) < gap(best.result))))) best = candidate;
      }
      if (!best) {
        stoppedBy = hadRoom ? 'rate' : spent >= budget - 0.5 ? 'budget' : 'room';
        break;
      }
      const a = added.get(best.who)!;
      a.fhsa = round2(a.fhsa + best.fhsa);
      a.rrsp = round2(a.rrsp + best.rrsp);
      spent = round2(spent + best.fhsa + best.rrsp);
      steps.push({
        who: best.who, fhsa: round2(best.fhsa), rrsp: round2(best.rrsp),
        gain: round2(best.cash - cash), rate: Math.round(best.rate * 10000) / 10000,
      });
      cash = best.cash;
      current = best.req;
      result = best.result;
    }
    return { added, result, cash, spent, steps, stoppedBy };
  }

  const plans = [runPlan(people, stepSize, false)];
  if (people.length > 1) {
    plans.push(runPlan([...people].reverse(), stepSize, false));
    plans.push(runPlan(people, Math.max(100, Math.round(stepSize / 2)), true));
  }
  plans.sort((a, b) =>
    round2(b.result.household.refundOrOwing - a.result.household.refundOrOwing) ||
    round2(b.result.household.benefitsPaidSeparatelyTotal - a.result.household.benefitsPaidSeparatelyTotal) ||
    round2(gap(a.result) - gap(b.result)) || a.spent - b.spent
  );
  const { added, cash, spent, steps, stoppedBy } = plans[0];

  // Group consecutive steps with about the same rate for the same person into tiers.
  const tiers: AdviceStep[] = [];
  for (const s of steps) {
    const last = tiers[tiers.length - 1];
    if (last && last.who === s.who && Math.abs(last.rate - s.rate) < 0.01) {
      const amount = last.fhsa + last.rrsp + s.fhsa + s.rrsp;
      last.fhsa = round2(last.fhsa + s.fhsa);
      last.rrsp = round2(last.rrsp + s.rrsp);
      last.gain = round2(last.gain + s.gain);
      last.rate = Math.round((last.gain / amount) * 10000) / 10000;
    } else tiers.push({ ...s });
  }

  const suggestions = people
    .map((who) => {
      const a = added.get(who)!;
      return { who, fhsa: a.fhsa, rrsp: a.rrsp };
    })
    .filter((s) => s.fhsa + s.rrsp > 0);

  if (stoppedBy === 'rate') {
    notes.push(
      `Past this point each dollar would bring back less than the lowest tax rate (${(lowestRate * 100).toFixed(2)}%). You can still contribute more and carry the deduction forward to a year with higher income.`
    );
  }

  const roomLeft = [...rooms.values()].reduce((s, r) => s + r.fhsa + r.rrsp, 0) - spent;
  const anyDonations = req.taxpayer.credits.donations > 0 || (req.spouse?.credits.donations ?? 0) > 0;
  let donationNote: string | undefined;
  if (roomLeft < 1) {
    donationNote = anyDonations
      ? 'Your FHSA and RRSP room is used. Donations you already made are claimed by whoever gets the most back, and donations over $200 a year get the higher credit rate, so pooling them on one return helps.'
      : 'Your FHSA and RRSP room is used. Giving to charity also earns a credit, but every dollar given costs more than it saves, so it only makes sense if you were going to give anyway.';
  }

  return {
    suggestions,
    tiers,
    totalAmount: round2(spent),
    totalGain: round2(cash - startCash),
    room: [...rooms.values()].map((r) => ({ who: r.who, fhsa: r.fhsa, rrsp: r.rrsp, rrspEstimated: r.rrspEstimated })),
    stoppedBy,
    lowestRate: Math.round(lowestRate * 10000) / 10000,
    notes,
    donationNote,
  };
}

