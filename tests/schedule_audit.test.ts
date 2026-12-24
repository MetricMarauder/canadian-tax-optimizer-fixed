import { describe, it, expect } from 'vitest';
import { calculateTax } from '@/lib/tax/calculate';
import { calculate } from '@/lib/api/calculate';
import type { PersonInput } from '@/lib/api/types';

const p = (employment = 0, other = 0): PersonInput => ({
  age: 35, province: 'ON', income: {employment, other, capitalGains: 0, eligibleDividends: 0},
  deductions: {rrspContributions: 0, rrspDeductionLimit: 0, fhsaContributions: 0, rppContributions: 0, unionDues: 0, childCareExpenses: 0, numChildrenUnder7: 0, numChildren7to16: 0, numChildrenDTCEligible: 0},
  credits: {hasDisabilityDTC: false, donations: 0, tuitionFees: 0},
  benefits: {cwbEligible: false, cwbDisabilityEligible: false, includeBenefitsEstimates: true}, taxesWithheld: 0,
});
const amt = (list: {name: string; amount: number}[], re: RegExp) => list.find(x => re.test(x.name))?.amount ?? 0;
const single = (person: PersonInput, year = 2025) => calculateTax(person, 'single', 0, {year});
describe('2025 CRA worksheet regression cases', () => {
  it('ON479-A: adds childcare back before applying CARE table; independent of separate benefit estimates', () => {
    const a = p(50000, 15465); // net before care 65k, CPP enhanced $465
    a.deductions.numChildrenUnder7 = 1; a.deductions.childCareExpenses = 8000;
    a.benefits.includeBenefitsEstimates = false;
    const r = single(a);
    expect(amt(r.refundableCreditsAndBenefitsApplied, /CARE/)).toBe(3760); // 65k -> 47% × 8k
  });
  it('ON428 lines 63–71: surtax before Ontario dividend credit', () => {
    const a = p(0, 120000); a.income.eligibleDividends = 10000;
    const r = single(a);
    // TI 133800; Ontario bracket tax 2670.743 + 4839.3435 + 3127.59 = 10637.6765
    const tax = 52886*.0505 + (105775-52886)*.0915 + (133800-105775)*.1116;
    const basic = Math.round(tax*100)/100 - Math.round(12747*.0505*100)/100;
    const surtax = (basic-5710)*.2 + (basic-7307)*.36;
    expect(r.provincial.surtax).toBeCloseTo(Math.round(surtax*100)/100,2);
    expect(r.provincial.taxAfterCredits).toBeCloseTo(basic + Math.round(surtax*100)/100 - 1380 + 750, 2);
  });
  it('Schedule 9 ordinary gifts limit applies to both federal and provincial credit', () => {
    const a = p(0,10000); a.credits.donations = 10000;
    const r = single(a);
    expect(amt(r.federal.creditsApplied,/donations/i)).toBe(29+7300*.29);
    expect(amt(r.provincial.creditsApplied,/donations/i)).toBeCloseTo(10.1+7300*.1116,2);
  });
  it('Federal Worksheet line 34990 includes only regular and first-$200 donation credits', () => {
    const a = p(0,100000); a.credits.tuitionFees = 60000; a.credits.donations = 1000;
    const r = single(a);
    const expected = (Math.round(16129*.145*100)/100 + 60000*.145 + 29 - 8319.38)*.0345;
    expect(amt(r.federal.creditsApplied,/top-up/)).toBeCloseTo(Math.round(expected*100)/100,2);
  });
  it('CGEB official chart: single at $20k gets $613.72; single parent under $11,564 gets $1124', () => {
    expect(amt(single(p(0,20000)).benefitsPaidSeparately,/groceries|GST/i)).toBe(613.72);
    const a = p(0,10000); a.deductions.numChildrenUnder7 = 1;
    expect(amt(single(a).benefitsPaidSeparately,/groceries|GST/i)).toBe(1124);
  });
  it('CCB age 6 and 17 receive older band, not under-6 rate; household children counted regardless of claimant', () => {
    const a = p(); a.deductions.numChildrenUnder7 = 1; a.deductions.numChildrenAge6 = 1;
    const b = p(); b.deductions.numChildrenAge17 = 1;
    const r = calculate({year: 2025, province: 'ON', household:{maritalStatus:'married',claimant:'taxpayer',savingsBudget:0}, taxpayer:a,spouse:b});
    expect(amt([...r.taxpayer.benefitsPaidSeparately,...r.spouse!.benefitsPaidSeparately], /child benefit/i)).toBe(13766);
  });
  it('Senior OEPTC includes the senior property add-on and family threshold', () => {
    const a = p(0,40000); a.age = 64;
    const r = calculateTax(a,'single',0,{year:2025,housing:{rentPaid:12000,propertyTaxPaid:0,northernOntario:false}});
    expect(amt(r.benefitsPaidSeparately,/energy and property/)).toBe(290+240+617-(40000-36309)*.02);
  });
  it('T778 includes additional eligible earned income; verified special-case amount respected', () => {
    const a = p(6000, 6000); a.deductions.numChildrenUnder7 = 1; a.deductions.childCareExpenses = 8000;
    a.deductions.childCareAdditionalEarnedIncome = 6000;
    expect(amt(single(a).deductionsApplied,/child care/i)).toBe(8000);
    a.deductions.childCareAdditionalEarnedIncome = 0; a.deductions.childCareVerifiedDeduction = 5000;
    expect(amt(single(a).deductionsApplied,/child care/i)).toBe(5000);
  });
  it('medical lines 33200, 58769 and 45200: threshold, rate, supplement and family reduction', () => {
    const a = p(20000, 0); a.credits.medicalExpenses = 7000; a.credits.medicalSupplementEligible = true;
    const r = single(a);
    // net income 19,835, threshold 595.05, eligible 6404.95; cap $1504
    expect(amt(r.federal.creditsApplied,/medical expenses/i)).toBeCloseTo(928.72,2);
    expect(amt(r.provincial.creditsApplied,/medical expenses/i)).toBeCloseTo(323.45,2);
    expect(amt(r.refundableCreditsAndBenefitsApplied,/medical expense supplement/i)).toBe(1504);
    const b = p(0,20000);
    const coupled = calculate({year:2025,province:'ON',household:{maritalStatus:'married',claimant:'taxpayer',savingsBudget:0},taxpayer:a,spouse:b});
    expect(amt(coupled.taxpayer.refundableCreditsAndBenefitsApplied,/medical expense supplement/i)).toBeCloseTo(1504-(39835-33294)*.05,2);
  });
  it('Schedule 5 caregiver adult and child phaseout, ON428 adult caregiver credit', () => {
    const a = p(60000); a.credits.caregiverAdultNetIncomes = [25000]; a.credits.caregiverInfirmChildren = 1;
    const r = single(a);
    expect(amt(r.federal.creditsApplied,/other infirm adult/)).toBeCloseTo(3798*.145,2);
    expect(amt(r.federal.creditsApplied,/infirm children/)).toBeCloseTo(2687*.145,2);
    expect(amt(r.provincial.creditsApplied,/caregiver/)).toBeCloseTo(1562*.0505,2);
  });
  it('2026 medical federal threshold $2,890; 14% rate, projected 2026 top-up', () => {
    const a = p(0,100000); a.credits.medicalExpenses = 5000;
    expect(amt(single(a,2026).federal.creditsApplied,/medical expenses/i)).toBe(295.4);
  });
});
