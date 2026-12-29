import { describe, expect, it } from 'vitest';
import { getConfig, SUPPORTED_YEARS } from '@/lib/tax/config';
import { familyCreditParameters } from '@/lib/tax/familyCredits';
import { taxFromBrackets } from '@/lib/tax/brackets';
import { calculate } from '@/lib/api/calculate';

describe('December 2026 official tax updates', () => {
  const cfg = getConfig(2027);
  it('uses the CRA T4127 federal thresholds and credit amounts', () => {
    expect(SUPPORTED_YEARS).toContain(2027);
    expect(cfg.federal.brackets.map(b => b.upTo)).toEqual([60044, 120088, 186157, 265203, null]);
    expect(cfg.federal.basicPersonalAmount).toEqual({ base: 16879, min: 15214, phaseoutStart: 186157, phaseoutEnd: 265203 });
    expect(cfg.federal.canadaEmploymentAmountMax).toBe(1540);
    expect(taxFromBrackets(80000, cfg.federal.brackets)).toBeCloseTo(12497.14, 2);
  });
  it('uses published payroll maxima, including the announced CPP rate reduction', () => {
    const {cpp, qpp, ei, qpip} = cfg.payroll;
    expect((cpp.ympe - cpp.basicExemption) * (cpp.baseRate + cpp.firstEnhancedRate)).toBeCloseTo(4209, 2);
    expect((cpp.yampe - cpp.ympe) * cpp.cpp2Rate).toBeCloseTo(428, 2);
    expect((cpp.ympe - cpp.basicExemption) * (qpp.baseRate + qpp.firstEnhancedRate)).toBeCloseTo(4611.60, 2);
    expect(ei.maxInsurableEarnings * ei.rate).toBeCloseTo(1161.12, 2);
    expect(ei.maxInsurableEarnings * ei.quebecRate).toBeCloseTo(913.32, 2);
    expect(qpip.maxInsurableEarnings * qpip.rate).toBeCloseTo(455.80, 2);
  });
  it('matches published Ontario and Alberta brackets, credit amounts, and Ontario surtax', () => {
    expect(cfg.provinces.ON.brackets.map(b => b.upTo)).toEqual([55023, 110049, 150000, 220000, null]);
    expect(cfg.provinces.ON.basicPersonalAmount).toEqual({base: 13261});
    expect(cfg.provinces.ON.spouseAmount).toEqual({max: 11261, threshold: 1126});
    expect(cfg.provinces.ON.surtax).toEqual([{threshold: 5940, rate: .2}, {threshold: 7603, rate: .36}]);
    expect(cfg.provinces.AB.brackets[0].upTo).toBe(62424);
    expect(cfg.provinces.AB.disabilityAmount).toBe(17915);
    expect(cfg.provinces.NS.disabilityAmount).toBe(7341);
    expect(cfg.provinces.QC.basicPersonalAmount).toEqual({base: 19549});
    expect(getConfig(2026).provinces.PE.brackets[3].upTo).toBe(142520);
  });
  it('uses published limits and current-law 2027 CWB and caregiver amounts', () => {
    expect(cfg.retirement.rrspDollarLimit).toBe(35390);
    expect(cfg.retirement.tfsaAnnualLimit).toBe(7500);
    expect(cfg.retirement.ageAmount.max).toBe(9448);
    expect(cfg.benefits.cwb.singleMax).toBe(1709);
    expect(cfg.benefits.cwb.familyMax).toBe(2943);
    expect(cfg.benefits.cwb.familyPhaseoutStart).toBe(32064);
    expect(familyCreditParameters(2027)).toMatchObject({ caregiverChild: 2812, caregiverAdultMax: 9001, caregiverAdultThreshold: 30137, ontarioCaregiverMax: 6251, ontarioCaregiverThreshold: 27635 });
  });
  it('uses Quebec published 2027 benefits with 2026 base income', () => {
    const q = getConfig(2026).provinces.QC.quebec!;
    expect(q.familyAllowance).toMatchObject({twoParentMax:3165, twoParentMin:1259, singleParentMax:4276, singleParentMin:1703, coupleThreshold:62169, singleParentThreshold:45328});
    expect(q.solidarity).toMatchObject({qstBasic:374, housingCouple:935, threshold:44555});
    expect(cfg.provinces.QC.quebec!.workerDeductionMax).toBe(1495);
  });
  it('applies Quebec single-parent family allowance supplement once per family', () => {
    const result = calculate({
      year: 2026, province: 'QC', household: {maritalStatus: 'single', savingsBudget: 0},
      taxpayer: {age: 35, income: {employment: 10000},
        deductions: {numChildrenUnder7: 2}, credits: {},
        benefits: {includeBenefitsEstimates: true}, taxesWithheld: 0},
    });
    const amount = result.taxpayer.benefitsPaidSeparately.find(b => /family allowance/i.test(b.name))?.amount;
    expect(amount).toBe(3165 * 2 + 1111);
  });
});
