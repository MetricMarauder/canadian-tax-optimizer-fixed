import { describe, expect, it } from 'vitest';
import { calculate } from '@/lib/api/calculate';
import { getConfig } from '@/lib/tax/config';
import { reconcileEmploymentPayroll } from '@/lib/tax/payrollReturn';

const cfg = getConfig(2026);
const person = (payrollSlips?: object) => ({
  age: 40,
  income: { employment: 80000 },
  deductions: {},
  credits: {},
  benefits: { includeBenefitsEstimates: false },
  taxesWithheld: 14000,
  payrollSlips,
});

describe('T4 payroll reconciliation', () => {
  it('adds only the excess to the individual and household returns', () => {
    const input = { year: 2026, province: 'ON', household: { maritalStatus: 'married', savingsBudget: 0 }, spouse: person() };
    const normal = calculate({ ...input, taxpayer: person() });
    const actual = calculate({
      ...input,
      taxpayer: person({ cpp: 4530.45, cpp2: 266, ei: 1223.07, pensionableEarnings: 80000, insurableEarnings: 80000 }),
    });
    expect(actual.taxpayer.payroll).toMatchObject({
      cppOverpayment: 350,
      eiOverpayment: 100,
      cppEnhancedDeduction: 927,
      eiPremiums: 1123.07,
    });
    expect(actual.taxpayer.taxPayableTotal).toBe(normal.taxpayer.taxPayableTotal);
    expect(actual.taxpayer.refundableCreditsAndBenefitsApplied).toEqual(expect.arrayContaining([
      expect.objectContaining({ lineForm: 'Line 44800', amount: 350 }),
      expect.objectContaining({ lineForm: 'Line 45000', amount: 100 }),
    ]));
    expect(actual.taxpayer.refundOrOwing - normal.taxpayer.refundOrOwing).toBeCloseTo(450, 2);
    expect(actual.household.refundOrOwing - normal.household.refundOrOwing).toBeCloseTo(450, 2);
    expect(actual.spouse?.refundOrOwing).toBe(normal.spouse?.refundOrOwing);
    expect(actual.household.taxesWithheldTotal).toBe(normal.household.taxesWithheldTotal);
    expect(actual.taxpayer.refundOrOwing).toBeCloseTo(actual.taxpayer.taxesWithheld - actual.taxpayer.federal.taxAfterCredits - actual.taxpayer.provincial.taxAfterCredits - actual.taxpayer.acwbReceived + actual.taxpayer.refundableCreditsAndBenefitsTotal, 2);
    expect(actual.taxpayer.refundableCreditsAndBenefitsTotal - normal.taxpayer.refundableCreditsAndBenefitsTotal).toBeCloseTo(450, 2);
  });

  it('uses actual enhanced CPP for both spouses in the 2025 Schedule 6 phaseout', () => {
    const a = { ...person(), income: { employment: 30000 }, benefits: { cwbEligible: true, includeBenefitsEstimates: false } };
    const b = { ...person(), income: { employment: 20000 }, benefits: { cwbEligible: true, includeBenefitsEstimates: false } };
    const input = { year: 2025, province: 'ON', household: { maritalStatus: 'married', savingsBudget: 0 }, taxpayer: a };
    const normal = calculate({ ...input, spouse: b });
    const actual = calculate({ ...input, spouse: { ...b, payrollSlips: {
      cpp: 595, cpp2: 0, pensionableEarnings: 13500,
    } } });
    const cwb = (r: typeof actual) => r.taxpayer.cwb.amount + r.spouse!.cwb.amount;
    expect(normal.spouse!.payroll.cppEnhancedDeduction).toBe(165);
    expect(actual.spouse!.payroll.cppEnhancedDeduction).toBe(100);
    expect(cwb(actual)).toBeCloseTo(2813 - (50000 - 265 - 100 - 16386 - 30639) * .15, 2);
    expect(cwb(normal) - cwb(actual)).toBeCloseTo(9.75, 2);
  });

  it('uses the other spouse’s actual CPP deduction in ON479-A family income', () => {
    const a = { ...person(), income: { employment: 35000 } };
    const b = { ...person(), income: { employment: 29000 },
      deductions: { numChildrenUnder7: 1, childCareExpenses: 8000 } };
    const input = { year: 2025, province: 'ON', household: { maritalStatus: 'married', savingsBudget: 0 }, spouse: b };
    const normal = calculate({ ...input, taxpayer: a });
    const actual = calculate({ ...input, taxpayer: { ...a, payrollSlips: {
      cpp: 0, cpp2: 0, pensionableEarnings: 0,
    } } });
    const care = (r: typeof actual) => [...r.taxpayer.refundableCreditsAndBenefitsApplied, ...r.spouse!.refundableCreditsAndBenefitsApplied]
      .filter(x => /CARE/.test(x.name)).reduce((sum, x) => sum + x.amount, 0);
    // Income before childcare: $63,430 estimated, $63,745 reconciled.
    expect(care(normal)).toBe(8000 * .49);
    expect(care(actual)).toBe(8000 * .47);
  });

  it('keeps salary-based CPP when either box is missing and still reconciles EI', () => {
    for (const partial of [{ cpp2: 266 }, { cpp: 4530.45 }]) {
      expect(reconcileEmploymentPayroll(cfg, 'ON', 40, 80000, { ...partial, ei: 1223.07 })).toMatchObject({
        cppTotal: 4446.45, cppEnhanced: 927, cppOverpayment: 0, eiOverpayment: 100, cppReconciled: false, eiReconciled: true,
      });
    }
    expect(reconcileEmploymentPayroll(cfg, 'ON', 40, 80000, { cpp: 0, cpp2: 0 })).toMatchObject({
      cppTotal: 0, cppEnhanced: 0, cppOverpayment: 0,
    });
  });

  it('nets the first-tier CPP overpayment against a CPP2 shortfall', () => {
    const result = reconcileEmploymentPayroll(cfg, 'ON', 40, 80000, { cpp: 4300.45, cpp2: 0 });
    expect(result.cppOverpayment).toBe(0);
    expect(result.cppBase).toBe(3519.45);
    expect(result.cppEnhanced).toBe(781);
  });

  it('uses actual underpaid premiums rather than claiming a full estimated credit', () => {
    const result = reconcileEmploymentPayroll(cfg, 'ON', 40, 80000, { cpp: 595, cpp2: 0, ei: 0 });
    expect(result).toMatchObject({ cppBase: 495, cppEnhanced: 100, ei: 0, cppOverpayment: 0, eiOverpayment: 0 });
  });

  it('uses the supplied insurable/pensionable amounts and handles the EI low-income rules', () => {
    const result = reconcileEmploymentPayroll(cfg, 'ON', 40, 80000, {
      cpp: 100, cpp2: 0, pensionableEarnings: 1000, ei: 32.62, insurableEarnings: 2001,
    });
    expect(result).toMatchObject({ cppOverpayment: 100, eiOverpayment: 31.62, ei: 1 });
    expect(reconcileEmploymentPayroll(cfg, 'ON', 40, 1900, { ei: 31 }).eiOverpayment).toBe(31);
    expect(reconcileEmploymentPayroll(cfg, 'ON', 40, 80000, { ei: 1124.07 }).eiOverpayment).toBe(0);
  });

  it('does not infer overpayments from salary, recalculate Québec slips, or apply unprorated CPP at age 18', () => {
    expect(reconcileEmploymentPayroll(cfg, 'ON', 40, 80000)).toMatchObject({
      cppTotal: 4446.45, ei: 1123.07, cppOverpayment: 0, eiOverpayment: 0,
    });
    expect(reconcileEmploymentPayroll(cfg, 'QC', 40, 80000, { cpp: 6000, ei: 1500 })).toMatchObject({
      cppOverpayment: 0, eiOverpayment: 0,
    });
    expect(reconcileEmploymentPayroll(cfg, 'ON', 18, 80000, { cpp: 6000 }).cppOverpayment).toBe(0);
  });
});
