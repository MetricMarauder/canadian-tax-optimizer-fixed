import { describe, expect, it } from 'vitest';
import type { CalculateRequest, PersonInput } from '@/lib/api/types';
import { RULE_ITEMS } from '@/lib/rules/catalog';
import { calculateOptimizedHouseholdFromItems } from '@/lib/tax/household';
import { householdCash, optimizeContributionSplit } from '@/lib/tax/contributionSplit';

function person(employment: number, deductions: Partial<PersonInput['deductions']>): PersonInput {
  return {
    age: 35,
    province: 'ON',
    income: { employment, other: 0, capitalGains: 0, eligibleDividends: 0 },
    deductions: {
      rrspContributions: 0,
      rrspDeductionLimit: 0,
      fhsaContributions: 0,
      rppContributions: 0,
      unionDues: 0,
      childCareExpenses: 0,
      numChildrenUnder7: 0,
      numChildren7to16: 0,
      numChildrenDTCEligible: 0,
      ...deductions,
    },
    credits: { hasDisabilityDTC: false, donations: 0, tuitionFees: 0 },
    benefits: { cwbEligible: false, cwbDisabilityEligible: false, includeBenefitsEstimates: false },
    taxesWithheld: 0,
  };
}

function household(tp: PersonInput, sp: PersonInput): CalculateRequest {
  return {
    year: 2026,
    province: 'ON',
    household: { maritalStatus: 'married', claimant: 'taxpayer' },
    taxpayer: tp,
    spouse: sp,
  };
}

function cashFor(req: CalculateRequest, best: NonNullable<ReturnType<typeof optimizeContributionSplit>>['best']) {
  const applied: CalculateRequest = {
    ...req,
    taxpayer: { ...req.taxpayer, deductions: { ...req.taxpayer.deductions, rrspContributions: best.taxpayerRrsp, fhsaContributions: best.taxpayerFhsa } },
    spouse: { ...req.spouse!, deductions: { ...req.spouse!.deductions, rrspContributions: best.spouseRrsp, fhsaContributions: best.spouseFhsa } },
  };
  return householdCash(calculateOptimizedHouseholdFromItems(applied, RULE_ITEMS));
}

describe('RRSP/FHSA split optimizer', () => {
  it('moves RRSP deductions to the higher earner when they have room', () => {
    const req = household(
      person(40000, { rrspContributions: 0, rrspDeductionLimit: 20000 }),
      person(180000, { rrspContributions: 0, rrspDeductionLimit: 30000 })
    );
    req.taxpayer.deductions.rrspContributions = 10000; // low earner contributes
    const out = optimizeContributionSplit(req, RULE_ITEMS)!;
    expect(out.best.spouseRrsp).toBe(10000);
    expect(out.best.taxpayerRrsp).toBe(0);
    expect(out.householdGain).toBeGreaterThan(1000);
    // The reported gain is what the household actually gets with the suggested split.
    const base = householdCash(calculateOptimizedHouseholdFromItems(req, RULE_ITEMS));
    expect(cashFor(req, out.best) - base).toBeCloseTo(out.householdGain, 1);
  });

  it('never exceeds a spouse\'s RRSP deduction limit and keeps the total', () => {
    const req = household(
      person(40000, { rrspContributions: 15000, rrspDeductionLimit: 20000 }),
      person(180000, { rrspContributions: 0, rrspDeductionLimit: 6000 })
    );
    const out = optimizeContributionSplit(req, RULE_ITEMS)!;
    expect(out.best.spouseRrsp).toBeLessThanOrEqual(6000);
    expect(out.best.spouseRrsp + out.best.taxpayerRrsp).toBeCloseTo(15000, 2);
  });

  it('does not move RRSP to a spouse with no limit entered', () => {
    const req = household(
      person(40000, { rrspContributions: 10000, rrspDeductionLimit: 20000 }),
      person(180000, {})
    );
    const out = optimizeContributionSplit(req, RULE_ITEMS)!;
    expect(out.best.spouseRrsp).toBe(0);
    expect(out.householdGain).toBe(0);
  });

  it('moves FHSA only when both spouses contribute, within the annual limit', () => {
    const one = optimizeContributionSplit(
      household(person(40000, { fhsaContributions: 8000 }), person(180000, {})),
      RULE_ITEMS
    )!;
    expect(one.best.spouseFhsa).toBe(0);
    expect(one.notes.join(' ')).toMatch(/only one spouse/);

    const both = optimizeContributionSplit(
      household(person(40000, { fhsaContributions: 8000 }), person(180000, { fhsaContributions: 4000 })),
      RULE_ITEMS
    )!;
    expect(both.best.spouseFhsa).toBe(8000);
    expect(both.best.taxpayerFhsa).toBe(4000);
    expect(both.householdGain).toBeGreaterThan(0);
  });

  it('reports no change when the current split is already best', () => {
    const req = household(
      person(40000, { rrspDeductionLimit: 20000 }),
      person(180000, { rrspContributions: 10000, rrspDeductionLimit: 30000 })
    );
    const out = optimizeContributionSplit(req, RULE_ITEMS)!;
    expect(out.householdGain).toBe(0);
    expect(out.best).toEqual(out.current);
  });

  it('returns nothing for a single filer and runs fast enough for the browser', () => {
    const single: CalculateRequest = {
      province: 'ON',
      household: { maritalStatus: 'single', claimant: 'taxpayer' },
      taxpayer: person(60000, { rrspContributions: 5000 }),
    };
    expect(optimizeContributionSplit(single, RULE_ITEMS)).toBeUndefined();

    const big = household(
      person(60000, { rrspContributions: 30000, rrspDeductionLimit: 32000, fhsaContributions: 8000 }),
      person(120000, { rrspContributions: 20000, rrspDeductionLimit: 32000, fhsaContributions: 8000 })
    );
    const t0 = performance.now();
    optimizeContributionSplit(big, RULE_ITEMS);
    expect(performance.now() - t0).toBeLessThan(3000);
  });
});


describe('multi-start contribution allocation', () => {
  it('balances equal-rate deductions instead of choosing the first spouse on a refund tie', () => {
    const req = household(
      person(100000, { rrspContributions: 0, rrspDeductionLimit: 10000 }),
      person(100000, { rrspContributions: 4000, rrspDeductionLimit: 10000 })
    );
    req.taxpayer.taxesWithheld = req.spouse!.taxesWithheld = 20000;
    const out = optimizeContributionSplit(req, RULE_ITEMS)!;
    expect(out.scenariosTested).toBeGreaterThan(32);
    expect(out.bestRefunds.combined).toBeGreaterThanOrEqual(out.currentRefunds.combined);
    expect(Math.abs(out.bestRefunds.taxpayer - out.bestRefunds.spouse)).toBeLessThan(5);
    expect(out.best.taxpayerRrsp + out.best.spouseRrsp).toBeCloseTo(4000, 2);
    expect(out.refundGain).toBeCloseTo(out.bestRefunds.combined - out.currentRefunds.combined, 2);
  });

  it('does not sacrifice a higher combined refund merely to make two individual amounts match', () => {
    const req = household(
      person(40000, { rrspContributions: 10000, rrspDeductionLimit: 20000 }),
      person(180000, { rrspDeductionLimit: 30000 })
    );
    const baseline = calculateOptimizedHouseholdFromItems(req, RULE_ITEMS);
    const out = optimizeContributionSplit(req, RULE_ITEMS)!;
    expect(out.best.spouseRrsp).toBe(10000);
    expect(out.bestRefunds.combined).toBeGreaterThan(baseline.household.refundOrOwing);
    expect(out.bestRefunds.combined).toBeCloseTo(out.bestRefunds.taxpayer + out.bestRefunds.spouse, 2);
  });

  it('keeps an exact fractional boundary rather than rounding an allocation over the cap', () => {
    const req = household(
      person(40000, { rrspContributions: 7500.55, rrspDeductionLimit: 10000 }),
      person(180000, { rrspDeductionLimit: 3456.78 })
    );
    const out = optimizeContributionSplit(req, RULE_ITEMS)!;
    expect(out.best.spouseRrsp).toBe(3456.78);
    expect(out.best.taxpayerRrsp + out.best.spouseRrsp).toBeCloseTo(7500.55, 2);
  });
});
