import { describe, expect, it } from 'vitest';
import { calculate, calculateContributionAdvice, calculateContributionSplit } from '@/lib/api/calculate';

const person = (rrsp: number, fhsa = 0, tuition = 0, withheld = 13000, donations = 0) => ({
  age: 35, income: { employment: 80000 }, taxesWithheld: withheld,
  deductions: { rrspContributions: rrsp, rrspDeductionLimit: 14400, fhsaContributions: fhsa, childCareExpenses: 0, numChildrenUnder7: 0 },
  credits: { tuitionFees: tuition, donations },
  benefits: { cwbEligible: true, includeBenefitsEstimates: true },
});
const request = (taxpayer: ReturnType<typeof person>, spouse: ReturnType<typeof person>) => ({
  year: 2026, province: 'ON', household: { maritalStatus: 'married', savingsBudget: 0 }, taxpayer, spouse,
});

describe('filing-only optimization', () => {
  it('treats an explicit zero budget as zero, even when both spouses have contribution room', () => {
    const req = request(person(6000), person(3400,6600,21000));
    const res = calculate(req);
    const a = calculateContributionAdvice(req);
    expect(a.totalAmount).toBe(0);
    expect(a.totalGain).toBe(0);
    expect(a.stoppedBy).toBe('budget');
    expect(a.suggestions).toEqual([]);
    expect(a.projection!.best).toEqual(a.projection!.current);
    expect(a.projection!.bestRefunds).toEqual(a.projection!.currentRefunds);
    expect(calculateContributionSplit(req)!.bestRefunds.combined).toBe(res.household.refundOrOwing);
    expect(res.filingOptimization!.tuition.spouse.transferable).toBe(0);
    expect(res.transferSummary!.tuitionTransferAmount).toBe(0);
    expect(res.filingOptimization!.before).toEqual(res.filingOptimization!.after);
    expect(res.filingOptimization!.after.combined).toBe(res.household.refundOrOwing);
  });

  it('rebalances an eligible existing donation on a combined refund tie without any new contribution', () => {
    const req = request(person(0,0,0,17000,1500), person(0,0,0,13000));
    const res = calculate(req);
    const f = res.filingOptimization!;
    expect(res.transferSummary!.donationsClaimant).toBe('spouse');
    expect(f.after.combined).toBe(f.before.combined);
    expect(Math.abs(f.after.taxpayer-f.after.spouse)).toBeLessThan(Math.abs(f.before.taxpayer-f.before.spouse));
    expect(f.scenariosTested).toBeGreaterThan(1);
    expect(calculateContributionAdvice(req).totalAmount).toBe(0);
    expect(req.taxpayer.credits.donations).toBe(1500);
  });

  it('compares both child-care claimants when pre-child-care income is equal', () => {
    const t = person(0,0,0,17000);
    const req = request({...t, deductions: {...t.deductions, childCareExpenses:2000, numChildrenUnder7:1}}, person(0,0,0,13000));
    const res = calculate(req);
    expect(res.transferSummary!.childCareClaimant).toBe('spouse');
    expect(res.filingOptimization!.after.combined).toBe(res.filingOptimization!.before.combined);
    expect(Math.abs(res.filingOptimization!.after.taxpayer-res.filingOptimization!.after.spouse))
      .toBeLessThan(Math.abs(res.filingOptimization!.before.taxpayer-res.filingOptimization!.before.spouse));
  });

  it('preserves the existing household contributions with no additional budget in 2027', () => {
    const req = {...request(person(6050), person(3500, 6700)), year: 2027};
    const res = calculate(req);
    const advice = calculateContributionAdvice(req);
    expect(advice.totalAmount).toBe(0);
    expect(advice.totalGain).toBe(0);
    expect(advice.suggestions).toEqual([]);
    expect(res.filingOptimization!.after.combined).toEqual(res.household.refundOrOwing);
    expect(calculateContributionSplit(req)!.bestRefunds.combined).toEqual(res.household.refundOrOwing);
    expect(req.taxpayer.deductions.rrspContributions).toBe(6050);
    expect(req.spouse.deductions.rrspContributions).toBe(3500);
    expect(req.spouse.deductions.fhsaContributions).toBe(6700);
  });

  it('still allows a positive budget and unlimited planning when explicitly requested through the API', () => {
    const single = { year:2026, province:'ON', household:{maritalStatus:'single',savingsBudget:500}, taxpayer:person(0) };
    expect(calculateContributionAdvice(single).totalAmount).toBe(500);
    expect(calculateContributionAdvice({...single, household:{maritalStatus:'single'}}).totalAmount).toBe(14400);
  });
});
