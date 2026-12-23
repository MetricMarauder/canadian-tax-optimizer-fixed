import { describe, it, expect } from 'vitest';
import { calculateContributionAdvice, parseCalculateRequest } from '@/lib/api/calculate';
import { planContributions } from '@/lib/advice/plan';
import { deadlineFor, deadlinePassed } from '@/lib/advice/deadlines';
import { formatPlan } from '@/lib/advice/report';

type P = { employment?: number; gains?: number; withheld?: number; fhsaEligible?: boolean; rrspLimit?: number };

const person = (o: P = {}) => ({
  age: 35,
  income: { employment: o.employment ?? 80000, capitalGains: o.gains ?? 0 },
  deductions: { fhsaEligible: o.fhsaEligible ?? false, rrspDeductionLimit: o.rrspLimit ?? 0 },
  credits: {},
  benefits: { cwbEligible: true },
  taxesWithheld: o.withheld ?? 15000,
});

const single = (o: P = {}, savingsBudget: number | undefined = undefined) => ({
  year: 2026,
  province: 'ON',
  household: { maritalStatus: 'single', savingsBudget },
  taxpayer: person(o),
});

const couple = (a: P, b: P, savingsBudget: number | undefined = undefined) => ({
  year: 2026,
  province: 'ON',
  household: { maritalStatus: 'married', savingsBudget },
  taxpayer: person(a),
  spouse: person(b),
});

const today = new Date('2026-12-16T12:00:00Z');

describe('contribution plan', () => {
  it('matches the website advice when there are no losses to sell', () => {
    const input = couple({ employment: 25000, withheld: 3137, fhsaEligible: true, rrspLimit: 4500 }, { employment: 45000, withheld: 5243, fhsaEligible: true, rrspLimit: 8100 }, 20000);
    const plan = planContributions(parseCalculateRequest(input), { today });
    const advice = calculateContributionAdvice(input);
    expect(plan.totals.outlay).toBe(advice.totalAmount);
    expect(plan.totals.cashBack).toBeCloseTo(advice.totalGain, 1);
    const after = plan.after.refund + plan.after.benefits - plan.before.refund - plan.before.benefits;
    expect(after).toBeCloseTo(advice.totalGain, 1);
  });

  it('gives each step its cost after the refund, and the steps add up to the totals', () => {
    const plan = planContributions(parseCalculateRequest(single({ fhsaEligible: true, rrspLimit: 6000 }, 10000)), { today });
    for (const s of plan.steps) expect(s.costAfterRefund).toBeCloseTo(s.outlay - s.cashBack, 2);
    expect(plan.totals.costAfterRefund).toBeCloseTo(plan.totals.outlay - plan.totals.cashBack, 2);
    // FHSA goes before RRSP for the same person.
    expect(plan.steps.map((s) => s.kind)).toEqual(['fhsa', 'rrsp']);
    expect(plan.steps[0].amount).toBe(8000);
  });

  it('merges back-to-back tiers for the same person and account', () => {
    const plan = planContributions(parseCalculateRequest(single({ rrspLimit: 14400 })), { today });
    expect(plan.advice.tiers.length).toBeGreaterThanOrEqual(1);
    expect(plan.steps).toHaveLength(1);
    expect(plan.steps[0].amount).toBe(14400);
  });

  it('sells at a loss first, up to the gains, with no cash needed', () => {
    const plan = planContributions(parseCalculateRequest(single({ gains: 6000, rrspLimit: 5000 }, 5000)), {
      unrealizedCapitalLosses: { taxpayer: 10000 },
      today,
    });
    const loss = plan.steps[0];
    expect(loss.kind).toBe('lossHarvest');
    expect(loss.amount).toBe(6000);
    expect(loss.outlay).toBe(0);
    expect(loss.cashBack).toBeGreaterThan(0);
    expect(loss.costAfterRefund).toBeCloseTo(-loss.cashBack, 2);
    // Half of a capital gain is taxable: about 29.65% of $3,000 at $80k in Ontario.
    expect(loss.cashBack).toBeCloseTo(3000 * 0.2965, -1);
    expect(plan.steps.filter((s) => s.outlay > 0).reduce((a, s) => a + s.outlay, 0)).toBe(5000);
  });

  it('notes losses that cannot help this year', () => {
    const plan = planContributions(parseCalculateRequest(single()), { unrealizedCapitalLosses: { taxpayer: 5000 }, today });
    expect(plan.steps.find((s) => s.kind === 'lossHarvest')).toBeUndefined();
    expect(plan.notes.join(' ')).toMatch(/no capital gains entered/);
  });

  it('has the right deadlines for 2026', () => {
    expect(deadlineFor('rrsp', 2026).text).toBe('Mar 1, 2027');
    expect(deadlineFor('fhsa', 2026).text).toBe('Dec 31, 2026');
    // Dec 31, 2026 is a Thursday, so a trade on Wednesday Dec 30 settles in time (T+1).
    expect(deadlineFor('lossHarvest', 2026).text).toBe('Dec 30, 2026 (trade date)');
    // Mar 1, 2026 is a Sunday, so the 2025 RRSP deadline moves to Monday.
    expect(deadlineFor('rrsp', 2025).text).toBe('Mar 2, 2026');
    expect(deadlinePassed('fhsa', 2026, today)).toBe(false);
    expect(deadlinePassed('fhsa', 2026, new Date('2027-01-05'))).toBe(true);
    expect(deadlinePassed('rrsp', 2026, new Date('2027-01-05'))).toBe(false);
  });

  it('prints a report with each step and what to watch', () => {
    const text = formatPlan(planContributions(parseCalculateRequest(single({ gains: 2000, fhsaEligible: true, rrspLimit: 3000 }, 5000)), { unrealizedCapitalLosses: { taxpayer: 2000 }, today }));
    expect(text).toMatch(/Sell at a loss \(you\)/);
    expect(text).toMatch(/FHSA \(you\)/);
    expect(text).toMatch(/Cost after refund/);
    expect(text).toMatch(/Superficial loss rule/);
  });
});

