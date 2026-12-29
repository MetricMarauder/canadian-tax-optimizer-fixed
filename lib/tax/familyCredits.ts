import type { UserContext } from '@/lib/rules/types';
import { round2 } from './income';

/** 2025 Federal Worksheet, Schedule 5, ON428 and Worksheet ON428.
 * 2026 uses published $2,890 federal medical threshold and estimated indexed
 * values (Federal 2%, Ontario 1.9%; 2027 federal 2.6%, Ontario 2.1%).
 * Budget 2026 publishes the 2027 caregiver amounts under current law. */
export function familyCreditParameters(year: number) {
  const fed = (n: number) => year >= 2026 ? Math.round(Math.round(n * 1.02) * (year === 2027 ? 1.026 : 1)) : n;
  const on = (n: number) => year >= 2026 ? Math.round(Math.round(n * 1.019) * (year === 2027 ? 1.021 : 1)) : n;
  return {
    federalMedicalThreshold: year === 2027 ? 2965 : year === 2026 ? 2890 : 2834,
    ontarioMedicalThreshold: on(2885),
    supplementMax: fed(1504), supplementIncomeThreshold: fed(33294), supplementMinEarnings: fed(4390),
    caregiverChild: year === 2027 ? 2812 : fed(2687), caregiverAdultMax: year === 2027 ? 9001 : fed(8601), caregiverAdultThreshold: year === 2027 ? 30137 : fed(28798),
    caregiverSpouseMinimum: fed(8624),
    ontarioCaregiverMax: year === 2027 ? 6251 : on(6008), ontarioCaregiverThreshold: year === 2027 ? 27635 : on(26562),
  };
}
export function medicalBase(ctx: UserContext, netIncome: number, ontario = false) {
  const p = familyCreditParameters(ctx.config.year);
  const cap = ontario ? p.ontarioMedicalThreshold : p.federalMedicalThreshold;
  const eligible = (expenses: number, income: number) =>
    Math.max(0, expenses - Math.min(cap, Math.max(0, income) * 0.03));
  return round2(eligible(ctx.credits.medicalExpenses ?? 0, netIncome) +
    (ctx.credits.medicalOtherDependants ?? []).reduce((sum, d) => sum + eligible(d.expenses, d.netIncome), 0));
}
export function medicalSupplement(ctx: UserContext, medical: number, afni: number) {
  const p = familyCreditParameters(ctx.config.year);
  const earnings = Math.max(0, ctx.income.employment - ctx.deductions.rppContributions - ctx.deductions.unionDues) +
    Math.min(ctx.income.other, ctx.credits.medicalSupplementAdditionalEarnings ?? 0);
  if (!ctx.credits.medicalSupplementEligible || ctx.age < 18 || earnings < p.supplementMinEarnings) return 0;
  return round2(Math.max(0, Math.min(p.supplementMax, medical * 0.25) - Math.max(0, afni - p.supplementIncomeThreshold) * 0.05));
}
export function caregiverBases(ctx: UserContext, netIncome: number) {
  const p = familyCreditParameters(ctx.config.year);
  const incomes = ctx.credits.caregiverAdultNetIncomes ?? [];
  const eligible = ctx.maritalStatus === 'single' ? ctx.credits.caregiverEligibleAdultNetIncome : undefined;
  const net = Math.max(0, eligible ?? 0);
  const bpa = ctx.config.federal.basicPersonalAmount;
  // Used only when the user affirms Schedule 5 line 30400 eligibility.
  const income = netIncome;
  const bpaBase = bpa.base - Math.min(1, Math.max(0, (income - bpa.phaseoutStart) / (bpa.phaseoutEnd - bpa.phaseoutStart))) * (bpa.base - bpa.min);
  const eligibleBase = eligible === undefined ? 0 : Math.max(0, bpaBase + p.caregiverChild - net);
  const eligibleSupplement = eligible === undefined || net < p.caregiverSpouseMinimum ? 0 :
    Math.max(0, Math.min(p.caregiverAdultMax, p.caregiverAdultThreshold - net) - eligibleBase);
  const onSpouse = ctx.config.provinces.ON.spouseAmount;
  const onEligible = eligible === undefined ? 0 : Math.min(onSpouse.max, Math.max(0, onSpouse.max + onSpouse.threshold - net));
  const onSupplement = eligible === undefined ? 0 : Math.max(0, Math.min(p.ontarioCaregiverMax, p.ontarioCaregiverThreshold - net) - onEligible);
  return {
    eligibleBase, eligibleSupplement, onEligible,
    child: p.caregiverChild * (ctx.credits.caregiverInfirmChildren ?? 0),
    adult: incomes.reduce((sum, income) => sum + Math.max(0, Math.min(p.caregiverAdultMax, p.caregiverAdultThreshold - income)), 0),
    ontario: onSupplement + incomes.reduce((sum, income) => sum + Math.max(0, Math.min(p.ontarioCaregiverMax, p.ontarioCaregiverThreshold - income)), 0),
  };
}
/** Worksheet line 34990: line 33800 and Schedule 9 line 22 only. */
export function federalTopUp(year: number, regularCredits: number, firstBracketTax: number) {
  return round2(Math.max(0, regularCredits - firstBracketTax) * (year === 2025 ? 0.0345 : 0.0714));
}
