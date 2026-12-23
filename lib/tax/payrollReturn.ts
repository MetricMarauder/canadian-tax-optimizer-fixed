import type { PayrollSlipTotals } from '@/lib/api/types';
import type { ProvinceCode, TaxYearConfig } from '@/lib/tax/config';
import { computePayroll, round2, type PayrollContributions } from '@/lib/tax/income';

export type EmploymentPayrollReturn = PayrollContributions & {
  cppOverpayment: number;
  eiOverpayment: number;
  cppReconciled: boolean;
  eiReconciled: boolean;
};

/**
 * CRA Schedule 8 Part 3 and T2204, for full-year employment-only returns
 * outside Québec. The tax-year rates and ceilings come from the existing config.
 * No reconciliation from salary alone: multiple employers can deduct different totals.
 */
export function reconcileEmploymentPayroll(
  cfg: TaxYearConfig,
  province: ProvinceCode,
  age: number,
  employmentIncome: number,
  slips?: PayrollSlipTotals,
): EmploymentPayrollReturn {
  const estimate = computePayroll(cfg, employmentIncome, province);
  const result = { ...estimate, cppOverpayment: 0, eiOverpayment: 0, cppReconciled: false, eiReconciled: false };
  if (!slips || province === 'QC') return result;

  // Ages 18 and 70 can need a prorated Schedule 8. The model does not handle it
  // or voluntary elections to start/stop contributions.
  if (age >= 19 && age <= 69 && slips.cpp !== undefined && slips.cpp2 !== undefined) {
    result.cppReconciled = true;
    const required = computePayroll(cfg, slips.pensionableEarnings ?? employmentIncome, province);
    const { baseRate, firstEnhancedRate, cpp2Rate, ympe, yampe } = cfg.payroll.cpp;
    const requiredSecond = round2(Math.max(0, Math.min(slips.pensionableEarnings ?? employmentIncome, yampe) - ympe) * cpp2Rate);
    const requiredFirst = round2(required.cppEnhanced - requiredSecond);
    const actualFirstAndBase = round2(slips.cpp);
    const actualBase = round2(actualFirstAndBase * (baseRate / (baseRate + firstEnhancedRate)));
    const actualFirst = round2(actualFirstAndBase - actualBase);
    const actualSecond = round2(slips.cpp2);
    result.cppTotal = round2(actualFirstAndBase + actualSecond);
    result.cppOverpayment = Math.max(0, round2(result.cppTotal - required.cppTotal));

    if (result.cppOverpayment > 0) {
      result.cppBase = required.cppBase;
      result.cppEnhanced = required.cppEnhanced;
    } else {
      // Schedule 8 Part 3b: apply excess within one component to deficits in
      // another before determining the base credit and enhanced deduction.
      const baseDelta = round2(actualBase - required.cppBase);
      const firstDelta = round2(actualFirst - requiredFirst);
      const secondDelta = round2(actualSecond - requiredSecond);
      const baseFromFirst = Math.min(Math.max(0, -baseDelta), Math.max(0, firstDelta));
      const baseFromSecond = Math.min(Math.max(0, -baseDelta - baseFromFirst), Math.max(0, secondDelta));
      const firstFromBase = Math.min(Math.max(0, -firstDelta), Math.max(0, baseDelta));
      const firstFromSecond = Math.min(Math.max(0, -firstDelta - firstFromBase), Math.max(0, secondDelta - baseFromSecond));
      const secondFromOthers = Math.min(Math.max(0, -secondDelta), Math.max(0, baseDelta + firstDelta));
      result.cppBase = round2(Math.min(actualBase, required.cppBase) + baseFromFirst + baseFromSecond);
      result.cppEnhanced = round2(
        Math.min(actualFirst, requiredFirst) + firstFromBase + firstFromSecond +
        Math.min(actualSecond, requiredSecond) + secondFromOthers,
      );
    }
  }

  if (slips.ei !== undefined) {
    result.eiReconciled = true;
    const paid = round2(slips.ei);
    const earnings = Math.min(slips.insurableEarnings ?? employmentIncome, cfg.payroll.ei.maxInsurableEarnings);
    const required = round2(earnings * cfg.payroll.ei.rate);
    // T2204 caps recognized premiums by earnings above $2,000 as well as
    // the annual required premium, including the narrow band just above $2,000.
    result.ei = Math.min(paid, required, round2(Math.max(0, earnings - 2000)));
    const excess = round2(paid - result.ei);
    result.eiOverpayment = excess > 1 ? excess : 0;
  }

  return result;
}
