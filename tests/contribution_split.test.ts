import { describe, expect, it } from 'vitest';
import { calculate, calculateContributionAdvice, calculateContributionSplit } from '@/lib/api/calculate';

const person = (rrsp: number, rrspLimit: number, fhsa = 0, tuition = 0, unionDues = 0) => ({
  age: 35, income: { employment: 80000 }, taxesWithheld: 13000,
  deductions: { rrspContributions: rrsp, rrspDeductionLimit: rrspLimit, fhsaContributions: fhsa, unionDues },
  credits: { tuitionFees: tuition }, benefits: { cwbEligible: true, includeBenefitsEstimates: true },
});
const household = (taxpayer: ReturnType<typeof person>, spouse: ReturnType<typeof person>, savingsBudget = 4000) => ({
  year: 2026, province: 'ON', household: { maritalStatus: 'married', savingsBudget }, taxpayer, spouse,
});

describe('additional contribution allocation and projected refunds', () => {
  it('never reallocates existing RRSP or FHSA receipts when there is no remaining room', () => {
    const req = household(person(6000,6000,8000), person(3400,3400,8000,21000,600));
    const out = calculateContributionSplit(req)!;
    expect(out.best).toEqual(out.current);
    expect(out.bestRefunds).toEqual(out.currentRefunds);
    expect(out.refundGain).toBe(0);
  });

  it('compares the feasible interval and finds a nearly equal signed refund without sacrificing cents', () => {
    const req = household(person(0,14400),person(0,14400));
    const out = calculateContributionSplit(req)!;
    expect(out.scenariosTested).toBeGreaterThan(96);
    expect(out.best.taxpayerRrsp + out.best.spouseRrsp).toBeCloseTo(4000,2);
    expect(Math.abs(out.bestRefunds.taxpayer-out.bestRefunds.spouse)).toBeLessThan(2);
    for (const amount of [0,1750,2000,2250,4000]) {
      const r = calculate(household(person(amount,14400),person(4000-amount,14400)));
      expect(out.bestRefunds.combined).toBeGreaterThanOrEqual(r.household.refundOrOwing);
    }
  }, 30000);

  it('preserves the asymmetric household contributions and tuition ownership, and respects caps', () => {
    const req = household(person(6000,14400), person(3400,14400,6600,21000,600));
    const advice = calculateContributionAdvice(req);
    const out = advice.projection!;
    expect(out.current).toEqual({ taxpayerRrsp:6000, spouseRrsp:3400, taxpayerFhsa:0, spouseFhsa:6600 });
    expect(out.best.taxpayerRrsp).toBeGreaterThanOrEqual(6000);
    expect(out.best.taxpayerRrsp).toBeLessThanOrEqual(14400);
    expect(out.best.spouseRrsp).toBeGreaterThanOrEqual(3400);
    expect(out.best.spouseRrsp).toBeLessThanOrEqual(14400);
    expect(out.best.spouseFhsa).toBeGreaterThanOrEqual(6600);
    expect(out.best.spouseFhsa).toBeLessThanOrEqual(8000);
    expect(out.best.taxpayerFhsa).toBe(0);
    const applied = calculate({
      ...req,
      taxpayer: person(out.best.taxpayerRrsp,14400,out.best.taxpayerFhsa),
      spouse: person(out.best.spouseRrsp,14400,out.best.spouseFhsa,21000,600),
    });
    expect(out.bestRefunds.combined).toBe(applied.household.refundOrOwing);
    expect(out.bestRefunds.taxpayer).toBe(applied.taxpayer.refundOrOwing);
    expect(out.bestRefunds.spouse).toBe(applied.spouse!.refundOrOwing);
    expect(Math.abs(out.bestRefunds.taxpayer-out.bestRefunds.spouse))
      .toBeLessThan(Math.abs(out.currentRefunds.taxpayer-out.currentRefunds.spouse));
    expect(advice.totalAmount).toBe(4000);
  }, 30000);

  it('does not return a household allocation for a single filer', () => {
    expect(calculateContributionSplit({ ...household(person(0,14400),person(0,14400)), household:{maritalStatus:'single'}, spouse:undefined })).toBeUndefined();
  });
});
