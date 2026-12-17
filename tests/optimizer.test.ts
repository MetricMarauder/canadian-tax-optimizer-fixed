import { describe, it, expect } from 'vitest';
import { parseCalculateRequest } from '@/lib/api/calculate';
import { optimizeRefund } from '@/lib/optimizer/optimize';
import { buildLevers, applyPlan, deadlineFor } from '@/lib/optimizer/levers';
import { formatReport } from '@/lib/optimizer/report';
import { calculateOptimizedHouseholdFromItems } from '@/lib/tax/household';
import { RULE_ITEMS } from '@/lib/rules/catalog';
import type { OptimizerOptions } from '@/lib/optimizer/types';

function person(employment: number, withheld: number, over: Record<string, any> = {}) {
  return {
    age: 35,
    income: { employment, other: 0, capitalGains: 0, eligibleDividends: 0, ...(over.income ?? {}) },
    deductions: {
      rrspContributions: 0, rrspDeductionLimit: 0, fhsaContributions: 0, rppContributions: 0, unionDues: 0,
      childCareExpenses: 0, numChildrenUnder7: 0, numChildren7to16: 0, numChildrenDTCEligible: 0,
      ...(over.deductions ?? {}),
    },
    credits: { hasDisabilityDTC: false, donations: 0, tuitionFees: 0, ...(over.credits ?? {}) },
    benefits: { cwbEligible: false, cwbDisabilityEligible: false, includeBenefitsEstimates: true },
    taxesWithheld: withheld,
  };
}

const single = (over: Record<string, any> = {}) =>
  parseCalculateRequest({ year: 2026, province: 'ON', household: { maritalStatus: 'single' }, taxpayer: person(95000, 22000, over) });

describe('refund optimizer', () => {
  it('RRSP payback at $95k in Ontario (2026) equals the combined marginal rate, 20.5% + 9.15%', () => {
    const r = optimizeRefund(single({ deductions: { rrspDeductionLimit: 5000 } }), { budget: 5000 });
    const rrsp = r.profiles.find((p) => p.leverId === 'rrsp:taxpayer')!;
    expect(rrsp.segments).toHaveLength(1);
    expect(rrsp.segments[0].centsPerDollar).toBeCloseTo(29.65, 0);
    expect(r.totals.refundGain).toBeCloseTo(5000 * 0.2965, -1);
    expect(r.totals.netCashCost).toBeCloseTo(r.totals.outlay - r.totals.refundGain - r.totals.benefitsGain, 2);
  });

  it('skips RRSP with a note when no deduction limit is entered', () => {
    const r = optimizeRefund(single(), { budget: 5000 });
    expect(r.plan.find((p) => p.kind === 'rrsp')).toBeUndefined();
    expect(r.notes.join(' ')).toMatch(/No RRSP deduction limit/);
  });

  it('never puts donations in the plan unless maxDonation is set, but still shows their rate', () => {
    const r = optimizeRefund(single({ deductions: { rrspDeductionLimit: 1000 } }), { budget: 5000 });
    expect(r.plan.find((p) => p.kind === 'donation')).toBeUndefined();
    const d = r.profiles.find((p) => p.leverId === 'donation')!;
    expect(d.profileOnly).toBe(true);
    // first $200 at the low rate (14% + 5.05%), the rest at 29% + 11.16%
    expect(d.segments[0].centsPerDollar).toBeCloseTo(19.05, 0);
    expect(d.segments[1].centsPerDollar).toBeCloseTo(40.16, 0);
  });

  it('respects the budget and every cap', () => {
    const req = single({ deductions: { rrspDeductionLimit: 6000 }, income: { capitalGains: 3000 } });
    const opts: OptimizerOptions = {
      budget: 9000,
      maxDonation: 1500,
      taxpayer: { fhsaEligible: true, unrealizedCapitalLosses: 10000 },
    };
    const r = optimizeRefund(req, opts);
    expect(r.totals.outlay).toBeLessThanOrEqual(9000 + 0.01);
    const amt = (k: string) => r.plan.find((p) => p.kind === k)?.amount ?? 0;
    expect(amt('rrsp')).toBeLessThanOrEqual(6000);
    expect(amt('fhsa')).toBeLessThanOrEqual(8000);
    expect(amt('donation')).toBeLessThanOrEqual(1500);
    expect(amt('lossHarvest')).toBe(3000); // capped at the gains; costs no cash
    expect(r.plan.find((p) => p.kind === 'lossHarvest')!.outlay).toBe(0);
    // per-line gains add up to the total
    expect(r.plan.reduce((s, p) => s + p.refundGain, 0)).toBeCloseTo(r.totals.refundGain, 0);
    expect(r.optimized.refund).toBeGreaterThan(r.baseline.refund);
  });

  it('prefers the FHSA over the RRSP when they pay back the same', () => {
    const r = optimizeRefund(single({ deductions: { rrspDeductionLimit: 20000 } }), {
      budget: 6000,
      taxpayer: { fhsaEligible: true },
    });
    expect(r.plan.map((p) => p.kind)).toEqual(['fhsa']);
  });

  it('matches or beats an exhaustive grid search (couple, cash objective)', () => {
    const req = parseCalculateRequest({
      year: 2026,
      province: 'ON',
      household: { maritalStatus: 'married' },
      taxpayer: person(110000, 26000, { deductions: { rrspDeductionLimit: 6000, numChildrenUnder7: 1 } }),
      spouse: person(40000, 5000, { deductions: { rrspDeductionLimit: 6000 } }),
    });
    const opts: OptimizerOptions = { budget: 6000, objective: 'cash', maxDonation: 2000, step: 250 };
    const r = optimizeRefund(req, opts);
    const value = r.optimized.refund + r.optimized.benefits;

    const { levers } = buildLevers(req, opts);
    let best = -Infinity;
    for (let a = 0; a <= 6000; a += 1000)
      for (let b = 0; a + b <= 6000; b += 1000)
        for (let d = 0; a + b + d <= 6000 && d <= 2000; d += 1000) {
          const res = calculateOptimizedHouseholdFromItems(
            applyPlan(req, levers, { 'rrsp:taxpayer': a, 'rrsp:spouse': b, donation: d }),
            RULE_ITEMS
          );
          best = Math.max(best, res.household.refundOrOwing + res.household.benefitsPaidSeparatelyTotal);
        }
    expect(value).toBeGreaterThanOrEqual(best - 1);
  }, 120_000);

  it('works out deadlines, moving weekend dates', () => {
    expect(deadlineFor('rrsp', 2026).date.toISOString().slice(0, 10)).toBe('2027-03-01');
    expect(deadlineFor('rrsp', 2025).date.toISOString().slice(0, 10)).toBe('2026-03-02'); // Mar 1, 2026 is a Sunday
    expect(deadlineFor('fhsa', 2026).date.toISOString().slice(0, 10)).toBe('2026-12-31');
    expect(deadlineFor('lossHarvest', 2026).date.toISOString().slice(0, 10)).toBe('2026-12-30');
  });

  it('flags passed deadlines and renders a report', () => {
    const req = { ...single({ deductions: { rrspDeductionLimit: 3000 } }), year: 2025 };
    const r = optimizeRefund(req, { budget: 3000, today: new Date('2026-12-05') });
    expect(r.plan[0].deadlinePassed).toBe(true);
    const text = formatReport(r);
    expect(text).toMatch(/BEST PLAN/);
    expect(text).toMatch(/PASSED/);
  });

  it('with a $0 budget only uses strategies that need no cash', () => {
    const req = single({ deductions: { rrspDeductionLimit: 5000 }, income: { capitalGains: 2000 } });
    const r = optimizeRefund(req, { budget: 0, taxpayer: { unrealizedCapitalLosses: 5000 } });
    expect(r.plan.map((p) => p.kind)).toEqual(['lossHarvest']);
    expect(r.totals.outlay).toBe(0);
    expect(r.totals.netCashCost).toBeLessThan(0);
  });
});
