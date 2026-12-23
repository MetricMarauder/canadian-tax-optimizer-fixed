import type { CalculateRequest, CalculateResponse, ContributionAdvice, AdviceStep, PersonInput } from '@/lib/api/types';
import type { RuleItem } from '@/lib/rules/types';
import { DEFAULT_YEAR, getConfig, getProvince, type ProvinceCode } from '@/lib/tax/config';
import { calculateOptimizedHouseholdFromItems } from '@/lib/tax/household';
import { round2 } from '@/lib/tax/income';
import { FHSA_ANNUAL_LIMIT, householdCash, refundGap, compareRefunds } from '@/lib/tax/contributionUtils';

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

  const budget = req.household.savingsBudget ?? Infinity;
  const totalRoom = [...rooms.values()].reduce((s, r) => s + r.fhsa + r.rrsp, 0);
  const stepSize = Math.max(500, Math.ceil(Math.min(totalRoom, budget) / 40 / 500) * 500);

  const baseRes = base ?? calculateOptimizedHouseholdFromItems(req, items);
  const startCash = householdCash(baseRes);
  if (budget === 0) notes.unshift('Filing only: no additional contributions are suggested because your budget is $0.');
  const gap = refundGap;

  // Preserve the minimum marginal cash-back policy, but try multiple allocation paths
  // and compare their actual final combined refunds. A greedy step can otherwise
  // commit the entire budget to the first spouse on a marginal-rate plateau.
  function runPlan(order: Who[], step: number, refundFirst: boolean, targets?: Map<Who, number>) {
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
        const remainingTarget = targets ? (targets.get(who) ?? 0) - a.fhsa - a.rrsp : Infinity;
        const amount = round2(Math.min(step, fhsaLeft + rrspLeft, budget - spent, remainingTarget));
        if (amount < 0.01) continue;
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
            (gap(candidate.result) < gap(best.result) ||
              (gap(candidate.result) === gap(best.result) && candidate.rate > best.rate + 1e-9)))) best = candidate;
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
  plans.sort((a, b) => compareRefunds(a.result, b.result) || a.spent - b.spent);
  let winner = plans[0];
  let scenariosTested = plans.length;
  // Rebalance the NEW money over the entire feasible share interval, not just the
  // greedy paths. Both deductions have the same tax effect within each person.
  // Keep the marginal-rate policy by replaying contenders before accepting them.
  if (people.length === 2 && winner.spent > 0) {
    const tRoom = rooms.get('taxpayer')!, sRoom = rooms.get('spouse')!;
    const total = winner.spent;
    const min = round2(Math.max(0, total - tRoom.fhsa - tRoom.rrsp));
    const max = round2(Math.min(total, sRoom.fhsa + sRoom.rrsp));
    type Trial = { share: number; result: CalculateResponse };
    const trials = new Map<number, Trial>();
    const evaluate = (share: number): Trial => {
      share = Math.max(min, Math.min(max, round2(share)));
      const previous = trials.get(share);
      if (previous) return previous;
      const t = round2(total - share);
      const tFhsa = Math.min(t, tRoom.fhsa), sFhsa = Math.min(share, sRoom.fhsa);
      const trial = withExtra(withExtra(req, 'taxpayer', tFhsa, round2(t - tFhsa)),
        'spouse', sFhsa, round2(share - sFhsa));
      const out = { share, result: calculateOptimizedHouseholdFromItems(trial, items) };
      trials.set(share, out);
      return out;
    };
    const width = max - min;
    const points = 96;
    const coarse = Array.from({length: points + 1}, (_, i) => evaluate(min + width * i / points));
    evaluate(total / 2);
    evaluate(winner.added.get('spouse')!.fhsa + winner.added.get('spouse')!.rrsp);
    // Explicitly follow the signed refund crossing; tiny rounding discontinuities
    // can make the closest equal-refund split differ from the exact midpoint.
    const signedGap = (c: Trial) => c.result.taxpayer.refundOrOwing - c.result.spouse!.refundOrOwing;
    for (let i = 1; i < coarse.length; i++) {
      let left = coarse[i - 1], right = coarse[i];
      if (signedGap(left) * signedGap(right) > 0) continue;
      for (let j = 0; j < 12 && right.share - left.share > 0.01; j++) {
        const dl = signedGap(left), dr = signedGap(right);
        if (dl === 0 || dr === 0) break;
        const center = evaluate(left.share + (right.share - left.share) * dl / (dl - dr));
        if (center.share === left.share || center.share === right.share) break;
        if (signedGap(center) * dl > 0) left = center; else right = center;
      }
      const center = [left, right].sort((a,b) => gap(a.result) - gap(b.result))[0];
      for (const delta of [0.01,0.02,0.05,0.1,0.25,0.5,1,2]) {
        evaluate(center.share - delta); evaluate(center.share + delta);
      }
    }
    // Refine separated high-refund contenders (including boundaries).
    const starts: Trial[] = [];
    for (const trial of [...trials.values()].sort((a,b) => compareRefunds(a.result,b.result))) {
      if (starts.length === 4) break;
      if (starts.every(x => Math.abs(x.share - trial.share) > width / points)) starts.push(trial);
    }
    for (let center of starts) {
      for (let delta = width / points / 2; delta >= 0.01; delta /= 2) {
        center = [center, evaluate(center.share-delta), evaluate(center.share+delta)]
          .sort((a,b) => compareRefunds(a.result,b.result))[0];
      }
    }
    scenariosTested += trials.size;
    for (const trial of [...trials.values()].sort((a,b) => compareRefunds(a.result,b.result))) {
      if (compareRefunds(trial.result, winner.result) >= 0) break;
      const targets = new Map<Who, number>([['taxpayer', round2(total-trial.share)], ['spouse', trial.share]]);
      const plan = runPlan(people, stepSize, true, targets);
      if (plan.spent === total && compareRefunds(plan.result,winner.result) < 0) {
        winner = {...plan, stoppedBy: winner.stoppedBy};
        break;
      }
    }
    notes.push('New contributions were compared across both spouses’ feasible allocation range, with finer searches near the best refund and closest balance. Existing contributions stay with their owners.');
  }
  const { added, cash, spent, steps, stoppedBy } = winner;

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

  const current = {
    taxpayerRrsp: req.taxpayer.deductions.rrspContributions,
    taxpayerFhsa: req.taxpayer.deductions.fhsaContributions ?? 0,
    spouseRrsp: req.spouse?.deductions.rrspContributions ?? 0,
    spouseFhsa: req.spouse?.deductions.fhsaContributions ?? 0,
  };
  const refunds = (r: CalculateResponse) => ({
    taxpayer: r.taxpayer.refundOrOwing, spouse: r.spouse!.refundOrOwing,
    combined: r.household.refundOrOwing, separateBenefits: r.household.benefitsPaidSeparatelyTotal,
  });
  const projection = people.length === 2 ? {
    current,
    best: {
      taxpayerRrsp: round2(current.taxpayerRrsp + added.get('taxpayer')!.rrsp),
      taxpayerFhsa: round2(current.taxpayerFhsa + added.get('taxpayer')!.fhsa),
      spouseRrsp: round2(current.spouseRrsp + added.get('spouse')!.rrsp),
      spouseFhsa: round2(current.spouseFhsa + added.get('spouse')!.fhsa),
    },
    householdGain: round2(cash-startCash),
    refundGain: round2(winner.result.household.refundOrOwing-baseRes.household.refundOrOwing),
    currentRefunds: refunds(baseRes), bestRefunds: refunds(winner.result),
    scenariosTested, notes: [],
  } : undefined;

  return {
    suggestions,
    projection,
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

