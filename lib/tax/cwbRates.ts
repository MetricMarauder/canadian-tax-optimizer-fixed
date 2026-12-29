import type { ProvinceCode, TaxYearConfig } from '@/lib/tax/config';

/** 2025 Schedule 6 variants: 5000, 5009 (AB), 5005 (QC), 5014 (NU).
 * Province-specific 2026 and 2027 amounts are estimates, indexed at 2% and 2.6%. */
export function cwbRates(config: TaxYearConfig, province: ProvinceCode, spouse: boolean, dependant: boolean) {
  const g = config.benefits.cwb;
  const family = spouse || dependant;
  const general = {
    base: g.workingIncomeBase, rate: g.phaseInRate, max: family ? g.familyMax : g.singleMax,
    start: family ? g.familyPhaseoutStart : g.singlePhaseoutStart, reduction: g.phaseOutRate,
    disabilityBase: g.disabilityWorkingIncomeBase, disabilityRate: g.disabilityPhaseInRate,
    disabilityMax: g.disabilityMax, disabilityStart: family ? g.disabilityFamilyStart : g.disabilitySingleStart,
    disabilityReduction: g.phaseOutRate,
  };
  const precision = province === 'QC' ? 100 : 1;
  const index = (x: number) => {
    if (config.year === 2025) return x;
    const v26 = Math.round(x * 1.02 * precision) / precision;
    return config.year === 2027 ? Math.round(v26 * 1.026 * precision) / precision : v26;
  };
  if (province === 'AB') return {
    base: 2760, rate: .21, max: index(family ? 2619 : 1750),
    start: index(family ? 32772 : 26159), reduction: .15,
    disabilityBase: 910, disabilityRate: .26, disabilityMax: index(843),
    disabilityStart: index(family ? 50232 : 37826), disabilityReduction: .15,
  };
  if (province === 'NU') return {
    base: 6000, rate: .14, max: index(family ? 2435 : 1621),
    start: index(family ? 36927 : 26832), reduction: family ? .08 : .04,
    disabilityBase: 4800, disabilityRate: .26, disabilityMax: index(936),
    disabilityStart: index(family ? 67365 : 67357), disabilityReduction: .12,
  };
  if (province === 'QC') {
    const [max, start, disabilityStart] = spouse
      ? dependant ? [3808.23, 22007.75, 41048.90] : [5943.38, 21787.19, 51504.09]
      : dependant ? [2044, 14341.56, 24561.56] : [3812.06, 14170.05, 33230.35];
    return {
      base: spouse ? 3600 : 2400, rate: dependant ? spouse ? .239 : .20 : .373,
      max: index(max), start: index(start), reduction: .20,
      disabilityBase: 1200, disabilityRate: spouse ? .20 : .40,
      disabilityMax: index(851.31), disabilityStart: index(disabilityStart), disabilityReduction: .20,
    };
  }
  return general;
}
