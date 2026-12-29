import { describe, it, expect } from 'vitest';
import {
  accumulationFactor,
  estimateCppPension,
  payoutRate,
  planSavings,
  type SavingsPlannerInput,
} from '@/lib/tax/savingsPlanner';
import { getConfig } from '@/lib/tax/config';

const base: SavingsPlannerInput = {
  year: 2025,
  province: 'ON',
  age: 35,
  employmentIncome: 80000,
  yearlySavings: 10000,
  retirementAge: 65,
  withdrawalYears: 25,
  realReturn: 0.04,
};

describe('RRSP vs TFSA planner: projection math', () => {
  it('grows a yearly saving to retirement', () => {
    expect(accumulationFactor(0, 30)).toBe(30);
    // Saved at the start of each year: 1.04 × (1.04^30 − 1) / 0.04.
    expect(accumulationFactor(0.04, 30)).toBeCloseTo(58.3283, 3);
  });

  it('keeps the balance growing while it is drawn down', () => {
    expect(payoutRate(0, 25)).toBeCloseTo(0.04, 10);
    const p = payoutRate(0.04, 25);
    // More than 1/25 a year, because the rest keeps earning 4%.
    expect(p).toBeCloseTo(0.061548, 5);
    // Withdrawing p at the start of each year empties exactly 1.
    let balance = 1;
    for (let i = 0; i < 25; i++) balance = (balance - p) * 1.04;
    expect(Math.abs(balance)).toBeLessThan(1e-9);
  });

  it('estimates CPP from current earnings, with the enhancement phased in from 2019', () => {
    const cfg = getConfig(2025);
    // 35 in 2025: 36 enhanced years by 65, so 90% of the enhancement.
    // 25% × 71,300 + 0.9 × (8.33% × 71,300 + 33.33% × (80,000 − 71,300)).
    expect(estimateCppPension(cfg, { employmentIncome: 80000, age: 35, year: 2025 })).toBeCloseTo(25780.1, 1);
    // 64 in 2025: only 7 enhanced years. Earnings above the YAMPE don't count.
    const older = estimateCppPension(cfg, { employmentIncome: 200000, age: 64, year: 2025 });
    expect(older).toBeCloseTo(0.25 * 71300 + (7 / 40) * (0.0833 * 71300 + 0.3333 * 9900), 1);
    // Half the YMPE earns half the pension.
    expect(estimateCppPension(cfg, { employmentIncome: 35650, age: 64, year: 2025 })).toBeCloseTo(
      0.25 * 35650 + (7 / 40) * 0.0833 * 35650,
      1
    );
  });
});

describe('RRSP vs TFSA planner: recommendations', () => {
  it('spends exactly the yearly take-home savings: RRSP minus its refund, plus the TFSA', () => {
    for (const employmentIncome of [40000, 80000, 150000]) {
      const plan = planSavings({ ...base, employmentIncome });
      for (const s of [plan.recommended, plan.allTfsa, plan.maxRrsp]) {
        expect(s.rrspPerYear - s.refundPerYear + s.tfsaPerYear).toBeCloseTo(10000, 0);
      }
    }
  });

  it('projects both balances from yearly savings at today’s income', () => {
    const plan = planSavings(base);
    expect(plan.yearsOfSaving).toBe(30);
    expect(plan.allTfsa.tfsaBalance).toBeCloseTo(10000 * accumulationFactor(0.04, 30), 0);
    expect(plan.allTfsa.tfsaWithdrawal).toBeCloseTo(plan.allTfsa.tfsaBalance * payoutRate(0.04, 25), 0);
    // All in the TFSA: nothing taxed on the way out.
    expect(plan.allTfsa.afterTaxIncome).toBeCloseTo(plan.allTfsa.tfsaWithdrawal, 2);
  });

  it('never does worse than all-TFSA or the most RRSP', () => {
    for (const employmentIncome of [30000, 60000, 95000, 140000]) {
      for (const otherRetirementIncome of [0, 30000, 70000]) {
        const plan = planSavings({ ...base, employmentIncome, otherRetirementIncome, yearlySavings: 12000 });
        expect(plan.recommended.afterTaxIncome).toBeGreaterThanOrEqual(plan.allTfsa.afterTaxIncome - 0.01);
        expect(plan.recommended.afterTaxIncome).toBeGreaterThanOrEqual(plan.maxRrsp.afterTaxIncome - 0.01);
      }
    }
  });

  it('uses current income: a higher income makes the RRSP worth more now', () => {
    const lower = planSavings({ ...base, employmentIncome: 60000 });
    const higher = planSavings({ ...base, employmentIncome: 130000 });
    expect(higher.rateNow).toBeGreaterThan(lower.rateNow);
    expect(higher.recommended.rrspPerYear).toBeGreaterThan(lower.recommended.rrspPerYear);
  });

  it('uses retirement income: a big workplace pension pushes savings to the TFSA', () => {
    const noPension = planSavings({ ...base, employmentIncome: 120000, yearlySavings: 20000 });
    const pension = planSavings({ ...base, employmentIncome: 120000, yearlySavings: 20000, otherRetirementIncome: 70000 });
    expect(pension.rateLater).toBeGreaterThan(noPension.rateLater);
    expect(pension.recommended.rrspPerYear).toBeLessThan(noPension.recommended.rrspPerYear);
  });

  it('taxes RRSP withdrawals on top of CPP and OAS, not from zero', () => {
    const plan = planSavings(base);
    expect(plan.baseline.cpp).toBeCloseTo(25780.1, 1);
    expect(plan.baseline.oas).toBeCloseTo(8881.08, 2);
    // Withdrawals stacked on ~$35k of CPP and OAS are taxed well above the lowest bracket.
    expect(plan.maxRrsp.taxOnWithdrawal / plan.maxRrsp.rrspWithdrawal).toBeGreaterThan(0.25);
    // With no CPP, OAS or pension the same withdrawals are taxed less.
    const bare = planSavings({ ...base, cppPension: 0, includeOas: false });
    expect(bare.maxRrsp.rrspWithdrawal).toBeCloseTo(plan.maxRrsp.rrspWithdrawal, 2);
    expect(bare.maxRrsp.taxOnWithdrawal).toBeLessThan(plan.maxRrsp.taxOnWithdrawal);
  });

  it('counts the OAS clawback on large withdrawals', () => {
    const input = { ...base, employmentIncome: 150000, yearlySavings: 25000, otherRetirementIncome: 60000 };
    const withOas = planSavings(input);
    const withoutOas = planSavings({ ...input, includeOas: false });
    // Same withdrawals; with OAS, part of each dollar above the threshold is clawed back.
    expect(withOas.maxRrsp.rrspWithdrawal).toBeCloseTo(withoutOas.maxRrsp.rrspWithdrawal, 2);
    expect(withOas.maxRrsp.taxOnWithdrawal).toBeGreaterThan(withoutOas.maxRrsp.taxOnWithdrawal + 5000);
  });

  it('applies the federal age amount in retirement', () => {
    // $17k of CPP plus OAS: the age amount wipes out most federal tax.
    const plan = planSavings({ ...base, cppPension: 17000 });
    expect(plan.baseline.taxOnBaseline).toBeLessThan(1500);
  });

  it('caps the RRSP at the yearly room', () => {
    const defaultRoom = planSavings({ ...base, employmentIncome: 250000, yearlySavings: 60000 });
    expect(defaultRoom.rrspRoomPerYear).toBe(32490);
    expect(defaultRoom.maxRrsp.rrspPerYear).toBeLessThanOrEqual(32490);
    const entered = planSavings({ ...base, employmentIncome: 150000, yearlySavings: 25000, rrspRoomPerYear: 5000 });
    expect(entered.rrspRoomPerYear).toBe(5000);
    expect(entered.maxRrsp.rrspPerYear).toBe(5000);
    expect(entered.recommended.rrspPerYear).toBeLessThanOrEqual(5000);
  });

  it('adds notes for the TFSA limit, low retirement income and early retirement', () => {
    const big = planSavings({ ...base, employmentIncome: 150000, yearlySavings: 40000, otherRetirementIncome: 60000 });
    expect(big.notes.some((n) => n.includes('TFSA limit'))).toBe(true);
    const low = planSavings({ ...base, employmentIncome: 30000, yearlySavings: 2000, includeOas: false });
    expect(low.notes.some((n) => n.includes('Guaranteed Income Supplement'))).toBe(true);
    const early = planSavings({ ...base, retirementAge: 60 });
    expect(early.notes.some((n) => n.includes('before 65'))).toBe(true);
  });

  it('works in every province for both years', () => {
    for (const province of ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'] as const) {
      for (const year of [2025, 2026, 2027]) {
        const plan = planSavings({ ...base, province, year });
        const s = plan.recommended;
        expect(s.rrspPerYear - s.refundPerYear + s.tfsaPerYear).toBeCloseTo(10000, 0);
        expect(plan.rateNow).toBeGreaterThan(0.15);
        expect(plan.rateNow).toBeLessThan(0.6);
        expect(plan.rateLater).toBeGreaterThan(0.1);
        expect(plan.rateLater).toBeLessThan(0.7);
      }
    }
  });

  it('handles nothing to save', () => {
    const plan = planSavings({ ...base, yearlySavings: 0 });
    expect(plan.recommended.rrspPerYear).toBe(0);
    expect(plan.recommended.afterTaxIncome).toBe(0);
  });

  it('rejects bad input', () => {
    expect(() => planSavings({ ...base, yearlySavings: -1 })).toThrow();
    expect(() => planSavings({ ...base, year: 2019 })).toThrow();
    expect(() => planSavings({ ...base, retirementAge: 35 })).toThrow();
    expect(() => planSavings({ ...base, province: 'XX' as never })).toThrow();
  });
});

