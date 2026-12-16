import { describe, it, expect } from 'vitest';
import { planSavings, sliceStep, type SavingsPlannerInput } from '@/lib/tax/savingsPlanner';

const base: SavingsPlannerInput = {
  year: 2025,
  province: 'ON',
  age: 40,
  employmentIncome: 80000,
  amount: 10000,
  rrspRoom: 0,
  retirementIncome: 40000,
  yearsToRetirement: 0,
  realReturn: 0,
  withdrawalYears: 1,
};

describe('RRSP vs TFSA planner', () => {
  it('uses the estimator’s marginal rates for each slice', () => {
    const plan = planSavings(base);
    const first = plan.slices[0];
    // $80k in Ontario: 20.5% federal + 9.15% Ontario.
    expect(first.rateNow).toBeCloseTo(0.2965, 3);
    // $40k of retirement income in Ontario: 14.5% federal (2025 blended) + 5.05% Ontario.
    expect(first.rateLater).toBeCloseTo(0.1955, 3);
    expect(first.account).toBe('RRSP');
  });

  it('puts everything in the RRSP when the rate now is clearly higher', () => {
    const plan = planSavings({ ...base, employmentIncome: 160000, retirementIncome: 35000, withdrawalYears: 20 });
    expect(plan.rrspAmount).toBe(10000);
    expect(plan.tfsaAmount).toBe(0);
    expect(plan.bands).toHaveLength(1);
    expect(plan.bands[0].account).toBe('RRSP');
    expect(plan.refundNow).toBeGreaterThan(4000);
  });

  it('puts everything in the TFSA when the rate later is higher', () => {
    const plan = planSavings({ ...base, employmentIncome: 45000, amount: 5000, retirementIncome: 120000 });
    expect(plan.rrspAmount).toBe(0);
    expect(plan.tfsaAmount).toBe(5000);
    expect(plan.slices.every((s) => s.account === 'TFSA')).toBe(true);
    expect(plan.refundNow).toBe(0);
  });

  it('splits at the crossover when a big contribution drops income into a lower bracket', () => {
    // Deducting $60k from $110k drops income through the 29.65% band into the 20.05% band, while
    // withdrawing it in one year on top of $40k pushes into higher bands.
    const plan = planSavings({ ...base, employmentIncome: 110000, amount: 60000, retirementIncome: 40000 });
    expect(plan.rrspAmount).toBeGreaterThan(0);
    expect(plan.rrspAmount).toBeLessThan(60000);
    expect(plan.bands[0].account).toBe('RRSP');
    expect(plan.bands.at(-1)!.account).toBe('TFSA');
  });

  it('caps the RRSP at the room entered and sends the rest to the TFSA', () => {
    const plan = planSavings({ ...base, employmentIncome: 150000, amount: 20000, rrspRoom: 7000, retirementIncome: 30000, withdrawalYears: 25 });
    expect(plan.rrspAmount).toBe(7000);
    expect(plan.tfsaAmount).toBe(13000);
    const over = plan.slices.filter((s) => s.overRoom);
    expect(over.length).toBeGreaterThan(0);
    expect(over.every((s) => s.from >= 7000 && s.account === 'TFSA')).toBe(true);
    expect(plan.allRrsp.rrsp).toBe(7000);
  });

  it('never does worse than all-RRSP or all-TFSA', () => {
    for (const employmentIncome of [30000, 60000, 95000, 140000]) {
      for (const retirementIncome of [20000, 50000, 90000]) {
        const plan = planSavings({ ...base, employmentIncome, retirementIncome, amount: 15000, withdrawalYears: 10 });
        expect(plan.recommended.afterTaxValue).toBeGreaterThanOrEqual(plan.allTfsa.afterTaxValue - 0.01);
        expect(plan.recommended.afterTaxValue).toBeGreaterThanOrEqual(plan.allRrsp.afterTaxValue - 0.01);
      }
    }
  });

  it('grows both accounts by the same factor, so growth alone does not change the pick when spread out', () => {
    const flat = planSavings({ ...base, employmentIncome: 120000, retirementIncome: 30000, withdrawalYears: 25 });
    const grown = planSavings({ ...base, employmentIncome: 120000, retirementIncome: 30000, withdrawalYears: 25, yearsToRetirement: 20, realReturn: 0.03 });
    expect(grown.growth).toBeCloseTo(Math.pow(1.03, 20), 3);
    expect(grown.rrspAmount).toBe(flat.rrspAmount);
    expect(grown.allTfsa.afterTaxValue).toBeCloseTo(flat.allTfsa.afterTaxValue * grown.growth, -1);
  });

  it('counts benefit changes, not only tax, in the rate now', () => {
    // At $52k in Ontario the tax-only rate is 19.55% (14.5% federal + 5.05% Ontario), but income-tested
    // benefits are phasing out, so an RRSP deduction also raises them and the rate now is higher.
    const plan = planSavings({ ...base, employmentIncome: 52000, amount: 2000 });
    expect(plan.slices[0].rateNow).toBeGreaterThan(0.21);
  });

  it('works in every province for both years', () => {
    for (const province of ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'] as const) {
      for (const year of [2025, 2026]) {
        const plan = planSavings({ ...base, province, year, withdrawalYears: 20 });
        expect(plan.rrspAmount + plan.tfsaAmount).toBeCloseTo(10000, 2);
        for (const s of plan.slices) {
          expect(s.rateNow).toBeGreaterThan(0.1);
          expect(s.rateNow).toBeLessThan(0.6);
        }
      }
    }
  });

  it('handles nothing to save, and caps the amount at income', () => {
    const none = planSavings({ ...base, amount: 0 });
    expect(none.slices).toHaveLength(0);
    expect(none.rrspAmount).toBe(0);
    const capped = planSavings({ ...base, employmentIncome: 5000, amount: 9000 });
    expect(capped.amount).toBe(5000);
    expect(capped.notes.some((n) => n.includes('capped'))).toBe(true);
  });

  it('rejects bad input', () => {
    expect(() => planSavings({ ...base, amount: -1 })).toThrow();
    expect(() => planSavings({ ...base, year: 2019 })).toThrow();
    expect(() => planSavings({ ...base, province: 'XX' as never })).toThrow();
  });

  it('sizes slices at about 40 per amount, at least $250', () => {
    expect(sliceStep(5000)).toBe(250);
    expect(sliceStep(40000)).toBe(1000);
    expect(sliceStep(100000)).toBe(2500);
  });
});
