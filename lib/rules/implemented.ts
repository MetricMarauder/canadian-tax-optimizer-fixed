import type { MappingFn, RuleResult, UserContext } from '@/lib/rules/types';
import { cwbRates } from '@/lib/tax/cwbRates';
import { computePayroll, formatPct, totalIncome } from '@/lib/tax/income';

const cwbDollarFormatter = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 2 });

function applied(amount: number, reasonYes: string, reasonNo: string, prong: RuleResult['prong'], kind: RuleResult['kind']): RuleResult {
  if (amount > 0) {
    return { applied: true, amount, reason: reasonYes, prong, kind };
  }
  return { applied: false, amount: 0, reason: reasonNo, prong, kind };
}

const rrspDeduction: MappingFn = (ctx) => {
  const contrib = ctx.deductions.rrspContributions;
  const limit = ctx.deductions.rrspDeductionLimit;
  const capped = limit > 0 ? Math.min(contrib, limit) : contrib;
  return applied(
    Math.max(0, capped),
    limit > 0 ? `RRSP deduction capped at limit $${limit}.` : 'RRSP deduction applied.',
    'No RRSP contributions entered.',
    'A',
    'deduction'
  );
};

const fhsaDeduction: MappingFn = (ctx) => {
  const amt = Math.max(0, ctx.deductions.fhsaContributions ?? 0);
  return applied(amt, 'FHSA deduction applied.', 'No FHSA contributions entered.', 'A', 'deduction');
};

export const IMPLEMENTED_RULES: Record<string, MappingFn> = {
  'rrsp deduction': rrspDeduction,
  'rrsp prpp deduction': rrspDeduction,
  'rrsp or prpp deduction': rrspDeduction,
  'fhsa deduction': fhsaDeduction,
  'first home savings account deduction': fhsaDeduction,
  'first home savings account fhsa deduction': fhsaDeduction,
  'first home savings account contributions': fhsaDeduction,
  'fhsa contributions': fhsaDeduction,
  'rpp deduction': (ctx) => {
    const amt = Math.max(0, ctx.deductions.rppContributions);
    return applied(amt, 'RPP deduction applied.', 'No RPP contributions entered.', 'A', 'deduction');
  },
  'union or professional dues': (ctx) => {
    const amt = Math.max(0, ctx.deductions.unionDues);
    return applied(amt, 'Union/professional dues deduction applied.', 'No union/professional dues entered.', 'A', 'deduction');
  },
  'child care expenses': (ctx) => {
    const caps = ctx.config.deductions.childCareCaps;
    const capTotal =
      ctx.deductions.numChildrenUnder7 * caps.under7 +
      ctx.deductions.numChildren7to16 * caps.age7to16 +
      ctx.deductions.numChildrenDTCEligible * caps.dtcEligible;
    const claimed = Math.max(0, ctx.deductions.childCareExpenses);
    const verified = ctx.deductions.childCareVerifiedDeduction;
    if (verified !== undefined) {
      const amount = round2(Math.min(claimed, Math.max(0, verified), ctx.maritalStatus === "single" ? capTotal : Infinity));
      return applied(amount, 'Verified T778 line 21400 deduction (special Part C/D calculation supplied by user).', 'No verified T778 deduction.', 'A', 'deduction');
    }
    if (claimed <= 0) {
      return applied(0, '', 'No child care expenses entered.', 'A', 'deduction');
    }
    if (capTotal <= 0) {
      return applied(0, '', 'Child care expenses entered, but no eligible children (enter child counts).', 'A', 'deduction');
    }
    // Line 21400 is also limited to 2/3 of the claimant's earned income.
    const earnedIncomeCap = round2(Math.max(0, ctx.income.employment + Math.min(ctx.income.other, ctx.deductions.childCareAdditionalEarnedIncome ?? 0)) * ctx.config.deductions.childCareEarnedIncomeFraction);
    const allowed = round2(Math.min(claimed, capTotal, earnedIncomeCap));
    const limitedBy =
      allowed === claimed ? '' : allowed === earnedIncomeCap ? ` (limited to 2/3 of earned income, $${earnedIncomeCap})` : ` (capped at $${capTotal} based on child counts)`;
    return applied(
      allowed,
      `Child care deduction $${allowed}${limitedBy}.`,
      'Child care deduction limited to $0 (no earned income).',
      'A',
      'deduction'
    );
  },
  'basic personal amount': (ctx) => {
    const cfg = ctx.config.federal.basicPersonalAmount;
    const netIncome = estimateNetIncome(ctx);
    const base = cfg.base;
    const min = cfg.min;
    const start = cfg.phaseoutStart;
    const end = cfg.phaseoutEnd;

    let bpa = base;
    if (netIncome >= end) bpa = min;
    else if (netIncome > start) {
      const frac = (netIncome - start) / (end - start);
      bpa = base - frac * (base - min);
    }

    const credit = round2(bpa * ctx.config.federal.lowestRate);
    return { applied: true, amount: credit, reason: `Federal BPA base $${round2(bpa)} × ${formatPct(ctx.config.federal.lowestRate)}.`, prong: 'B', kind: 'nonRefundableCredit' };
  },
  'canada employment amount': (ctx) => {
    const max = ctx.config.federal.canadaEmploymentAmountMax;
    const base = Math.min(Math.max(0, ctx.income.employment), max);
    const credit = round2(base * ctx.config.federal.lowestRate);
    return applied(credit, `Employment amount $${round2(base)} × ${formatPct(ctx.config.federal.lowestRate)}.`, 'No employment income.', 'B', 'nonRefundableCredit');
  },
  'disability amount': (ctx) => {
    const base = ctx.config.federal.disabilityAmount;
    const selfBase = ctx.credits.hasDisabilityDTC ? base : 0;
    const transferOut = Math.max(0, Math.min(selfBase, ctx.credits.disabilityTransferOutFederalBase ?? 0));
    const transferIn = Math.max(0, ctx.credits.disabilityTransferInFederalBase ?? 0);
    const totalBase = Math.max(0, selfBase - transferOut) + transferIn;
    if (totalBase <= 0) {
      return { applied: false, amount: 0, reason: 'DTC not selected / no transferable amount.', prong: 'B', kind: 'nonRefundableCredit' };
    }
    const credit = round2(totalBase * ctx.config.federal.lowestRate);
    const reason = `Federal disability amount base $${round2(totalBase)} × ${formatPct(ctx.config.federal.lowestRate)}.`;
    return { applied: true, amount: credit, reason, prong: 'B', kind: 'nonRefundableCredit' };
  },
  'donations and gifts': (ctx) => {
    const donations = Math.max(0, ctx.credits.donations);
    if (donations <= 0) {
      return { applied: false, amount: 0, reason: 'No donations entered.', prong: 'B', kind: 'nonRefundableCredit' };
    }
    const fedCredit = computeFederalDonationCredit(ctx);
    return { applied: true, amount: fedCredit, reason: `Schedule 9: ordinary gifts $${donations}, allowed $${allowableDonations(ctx)} (75% of net income limit); federal credit $${fedCredit}. Excess may carry forward subject to CRA rules.`, prong: 'B', kind: 'nonRefundableCredit' };
  },
  'tuition amount': (ctx) => {
    const tuition = Math.max(0, ctx.credits.tuitionFees);
    if (tuition <= 0) {
      return { applied: false, amount: 0, reason: 'No tuition fees entered.', prong: 'B', kind: 'nonRefundableCredit' };
    }
    const credit = round2(tuition * ctx.config.federal.lowestRate);
    return applied(
      credit,
      `Federal tuition credit $${round2(tuition)} × ${formatPct(ctx.config.federal.lowestRate)}.`,
      'No tuition fees entered.',
      'B',
      'nonRefundableCredit'
    );
  },
  'canada workers benefit': (ctx) => {
    const cfg = ctx.config.benefits.cwb;
    const own = ctx.benefits.cwbDetails;
    const partner = ctx.spouseCwbDetails;
    const hasSpouse = ctx.maritalStatus !== 'single' && !partner?.excluded;
    const hasChildren = ctx.cwbHouseholdDependant ?? own?.eligibleDependant ?? (estimateChildrenCount(ctx) > 0);
    const family = hasSpouse || hasChildren;
    const rate = cwbRates(ctx.config, ctx.province, hasSpouse, hasChildren);
    const claimBasic = ctx.benefits.cwbClaimBasic ?? ctx.benefits.cwbEligible;
    const claimDisability = ctx.benefits.cwbClaimDisability ?? ctx.benefits.cwbDisabilityEligible;
    const no = (reason: string) => applied(0, '', reason, 'C', 'refundableCreditOrBenefit');
    if (own?.excluded) return no('Excluded by the Schedule 6 eligibility conditions.');
    if (!ctx.benefits.cwbEligible && !ctx.benefits.cwbDisabilityEligible) {
      return no('Not counted, because the “Can get the Canada Workers Benefit” box is off.');
    }
    if (ctx.age < cfg.minimumAge && ctx.maritalStatus === 'single' && !hasChildren) {
      return no(`You need to be ${cfg.minimumAge} or older on December 31, or live with a spouse, common-law partner or eligible dependant.`);
    }
    // Schedule 6 Part A, lines 1–6. Additional taxable working income is already in other income.
    const work = (employment: number, detail?: typeof own) => Math.max(0, employment)
      + (detail?.additionalWorkingIncome ?? 0) + (detail?.exemptWorkingIncome ?? 0);
    const selfWork = work(ctx.income.employment, own);
    const spouseWork = hasSpouse ? work(ctx.spouseEmploymentIncome ?? 0, partner) : 0;
    const workingIncome = selfWork + spouseWork;
    // Part B, lines 7–15: exemption limited to the lower working-income earner's
    // own working income, adjusted net income, and annual exemption maximum.
    const adjusted = (net: number, d?: typeof own) => Math.max(0, net + (d?.exemptNetIncome ?? 0)
      + (d?.uccbRdspRepayments ?? 0) - (d?.uccbRdspIncome ?? 0));
    const selfNet = adjusted(estimateNetIncome(ctx, true), own);
    const spouseNet = hasSpouse ? adjusted(ctx.spouseCwbNetIncome ?? ctx.spouseNetIncome, partner) : 0;
    const exemption = hasSpouse ? Math.min(cfg.secondaryEarnerExemption,
      selfWork < spouseWork ? Math.min(selfWork, selfNet) : Math.min(spouseWork, spouseNet)) : 0;
    const ani = round2(selfNet + spouseNet - exemption);
    const dollars = (n: number) => `$${cwbDollarFormatter.format(n)}`;
    const whose = family ? 'family ' : '';
    const audit = `Schedule 6: ${dollars(workingIncome)} of ${whose}working income (line 6); adjusted net incomes ${dollars(selfNet + spouseNet)} (line 13), less secondary-earner exemption ${dollars(exemption)} (line 14) = ${dollars(ani)} adjusted ${whose}net income (line 15).`;
    const caveat = ctx.config.year === 2026 ? ' 2026 parameters are preliminary estimates.' : '';
    const withAudit = (reason: string) => `${reason} ${audit}${caveat}`;
    if (selfWork <= 0) return no(withAudit('The claimant must have working income.'));
    // Step 2: exact statutory phase-in and phase-out rates.
    const { max, start } = rate;
    const end = ctx.province === 'QC' ? round2(start + max / rate.reduction) : Math.ceil(start + max / rate.reduction);
    const workAboveBase = Math.max(0, workingIncome - rate.base);
    const uncappedBenefit = workAboveBase * rate.rate;
    const basicPhaseIn = Math.min(max, uncappedBenefit);
    const basicReduction = Math.max(0, ani - start) * rate.reduction;
    const basicEntitlement = ctx.benefits.cwbEligible
      ? round2(Math.max(0, basicPhaseIn
        - basicReduction)) : 0;
    const base = claimBasic ? basicEntitlement : 0;
    // Step 3: individual work income, individual supplement, family AFNI.
    const disabilityStart = rate.disabilityStart;
    const disabilityRate = hasSpouse && ctx.benefits.cwbDisabilityBothEligible ? rate.disabilityReduction / 2 : rate.disabilityReduction;
    const disabilityPhaseIn = Math.min(rate.disabilityMax, Math.max(0, selfWork - rate.disabilityBase) * rate.disabilityRate);
    const disability = claimDisability && ctx.benefits.cwbDisabilityEligible && ctx.credits.hasDisabilityDTC
      ? round2(Math.max(0, disabilityPhaseIn
        - Math.max(0, ani - disabilityStart) * disabilityRate)) : 0;
    const total = round2(base + disability);
    const incomeGaps: number[] = [];
    if (ctx.benefits.cwbEligible && basicPhaseIn > 0) incomeGaps.push(Math.max(0, ani - start - basicPhaseIn / rate.reduction));
    if (ctx.benefits.cwbDisabilityEligible && ctx.credits.hasDisabilityDTC && disabilityPhaseIn > 0) {
      incomeGaps.push(Math.max(0, ani - disabilityStart - disabilityPhaseIn / disabilityRate));
    }
    let reason = 'Not payable with these amounts.';
    if (!claimBasic && basicEntitlement > 0) reason = 'Basic CWB is claimed on your spouse’s return instead.';
    else if (ctx.benefits.cwbDisabilityEligible && !ctx.credits.hasDisabilityDTC) reason = 'The disability supplement requires DTC eligibility.';
    else if (workingIncome <= rate.base && ctx.benefits.cwbEligible) reason = `It needs more than ${dollars(rate.base)} of ${whose}working income.`;
    else if (ani >= end && ctx.benefits.cwbEligible) reason = `Adjusted ${whose}net income is above the ${dollars(end)} limit for ${family ? 'a family' : 'a single person'}.`;
    const basicArithmetic = ctx.benefits.cwbEligible ? 
      ` Step 2 (lines 16–19): ${whose}working income ${dollars(workingIncome)} less ${dollars(rate.base)} leaves ${dollars(round2(workAboveBase))} above the base. At ${formatPct(rate.rate)}, this gives ${dollars(round2(uncappedBenefit))} (line 20). The maximum is ${dollars(max)} (line 21). The smaller amount is ${dollars(round2(basicPhaseIn))} (line 22). Adjusted ${whose}net income ${dollars(ani)} above the ${dollars(start)} threshold amounts to ${dollars(round2(Math.max(0, ani - start)))} (lines 23–25). At ${formatPct(rate.reduction)} (line 26), the reduction is ${dollars(round2(basicReduction))} (line 27). Basic entitlement (line 28): ${dollars(basicEntitlement)}.` : '';
    const disabilityArithmetic = ctx.benefits.cwbDisabilityEligible && ctx.credits.hasDisabilityDTC ?
      ` Step 3: individual phase-in ${dollars(round2(disabilityPhaseIn))}, less ${formatPct(disabilityRate)} × adjusted net income above ${dollars(disabilityStart)}, gives ${dollars(disability)} (line 40).` : '';
    return { ...applied(total, withAudit(`Basic amount ${dollars(base)}; individual disability supplement ${dollars(disability)} (line 45300: ${dollars(total)}).`) + basicArithmetic + disabilityArithmetic,
      withAudit(reason) + basicArithmetic + disabilityArithmetic, 'C', 'refundableCreditOrBenefit'), cwbAmounts: { basic: base, disability, incomeReductionToQualify: incomeGaps.length ? Math.min(...incomeGaps) : undefined } };
  },
  'gst hst credit': (ctx) => {
    if (!ctx.benefits.includeBenefitsEstimates) {
      return { applied: false, amount: 0, reason: 'Benefit estimates disabled.', prong: 'C', kind: 'refundableCreditOrBenefit' };
    }
    if (ctx.benefits.claimHouseholdBenefits === false) {
      return { applied: false, amount: 0, reason: 'Household benefits claimed on the spouse return.', prong: 'C', kind: 'refundableCreditOrBenefit' };
    }

    const cfg = ctx.config.benefits.gstHst;
    const isFamily = ctx.maritalStatus !== 'single';
    const children = estimateChildrenCount(ctx);
    const ani = estimateAdjustedFamilyNetIncome(ctx);

    let base = cfg.baseAdult;
    if (isFamily) base += cfg.baseSpouse;

    // Use child counts we have as a proxy for “children under 19”.
    if (!isFamily && children > 0) {
      // single-parent: first child treated like “line 3” on CRA sheet
      base += cfg.baseSingleParentFirstChild;
      if (children > 1) base += (children - 1) * cfg.perChild;
    } else {
      base += children * cfg.perChild;
    }

    // Single parents receive the full supplement; the 2% phase-in is for singles without children.
    const additional = isFamily ? 0 : children > 0 ? cfg.singleAdditionalMax :
      Math.min(cfg.singleAdditionalMax, Math.max(0, ani - cfg.singleAdditionalBase) * cfg.singleAdditionalRate);

    const subtotal = (base + additional) * (cfg.enhancementFactor ?? 1);
    const reduction = Math.max(0, (ani - cfg.reductionBase) * cfg.reductionRate);
    const annual = Math.max(0, subtotal - reduction);

    return applied(
      round2(annual),
      `CGEB: base $${round2(base)} + supplement $${round2(additional)} − income reduction $${round2(reduction)}; AFNI $${round2(ani)}. Payment period July ${ctx.config.year + 1}–June ${ctx.config.year + 2}.`,
      'GST/HST credit not payable at this income / inputs.',
      'C',
      'refundableCreditOrBenefit'
    );
  },
  'gst/hst credit': (ctx) => IMPLEMENTED_RULES['gst hst credit'](ctx),
  'canada groceries and essentials benefit': (ctx) => IMPLEMENTED_RULES['gst hst credit'](ctx),
  'canada child benefit': (ctx) => {
    if (!ctx.benefits.includeBenefitsEstimates) {
      return { applied: false, amount: 0, reason: 'Benefit estimates disabled.', prong: 'C', kind: 'refundableCreditOrBenefit' };
    }
    if (ctx.benefits.claimHouseholdBenefits === false) {
      return { applied: false, amount: 0, reason: 'Household benefits claimed on the spouse return.', prong: 'C', kind: 'refundableCreditOrBenefit' };
    }
    const cfg = ctx.config.benefits.ccb;
    const { under6, older } = ctx.householdChildren ?? benefitChildCounts(ctx.deductions);
    const kids = under6 + older;
    if (kids <= 0) {
      return { applied: false, amount: 0, reason: 'No children entered.', prong: 'C', kind: 'refundableCreditOrBenefit' };
    }
    const max = under6 * cfg.under6 + older * cfg.age6to17;
    const afni = estimateAdjustedFamilyNetIncome(ctx);
    const idx = Math.min(kids, 4) - 1;
    const tier1 = Math.max(0, Math.min(afni, cfg.threshold2) - cfg.threshold1) * cfg.rates1[idx];
    const tier2 = Math.max(0, afni - cfg.threshold2) * cfg.rates2[idx];
    const annual = Math.max(0, max - tier1 - tier2);
    return applied(
      round2(annual),
      `CCB estimate: max $${round2(max)} for ${kids} child(ren) less reduction on AFNI $${round2(afni)} (annual estimate; age changes, custody and monthly eligibility are not modeled).`,
      'CCB fully reduced at this income.',
      'C',
      'refundableCreditOrBenefit'
    );
  },
};

export function normalizeKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function estimateNetIncome(ctx: UserContext, allowNegative = false): number {
  // Total income (eligible dividends grossed up) less the deductions we model, including the
  // enhanced CPP deduction (line 22215) computed from employment income.
  const income = totalIncome(ctx.config, ctx.income) - (ctx.payroll ?? computePayroll(ctx.config, ctx.income.employment, ctx.province)).cppEnhanced;
  // Deductions: only those we model in engine A
  const rrsp = IMPLEMENTED_RULES['rrsp deduction'](ctx).amount;
  const fhsa = IMPLEMENTED_RULES['fhsa deduction'](ctx).amount;
  const rpp = IMPLEMENTED_RULES['rpp deduction'](ctx).amount;
  const dues = IMPLEMENTED_RULES['union or professional dues'](ctx).amount;
  const childcare = IMPLEMENTED_RULES['child care expenses'](ctx).amount;
  const net = income - rrsp - fhsa - rpp - dues - childcare;
  return allowNegative ? net : Math.max(0, net);
}

export function estimateTaxableIncome(ctx: UserContext): number {
  // Same as net income in MVP.
  return estimateNetIncome(ctx);
}

/** Federal donation credit. The provincial part is computed in lib/tax/provincial.ts. */
/** Schedule 9 lines 5–10: ordinary receipted gifts only. Special capital and cultural gifts are not modeled. */
export function allowableDonations(ctx: UserContext): number {
  return round2(Math.min(Math.max(0, ctx.credits.donations), 0.75 * estimateNetIncome(ctx)));
}
export function computeFederalDonationCredit(ctx: UserContext): number {
  const donations = allowableDonations(ctx);
  const first = Math.min(200, donations);
  const rest = Math.max(0, donations - 200);

  // 29% above $200, but 33% on the part of the donations that comes out of income taxed at the
  // top rate (the lesser of the excess donations and taxable income over the threshold).
  const taxableIncome = estimateTaxableIncome(ctx);
  const fedCfg = ctx.config.federal.donationCredit;
  const atTopRate = Math.min(rest, Math.max(0, taxableIncome - fedCfg.topRateIncomeThreshold));
  return round2(first * fedCfg.first200Rate + atTopRate * fedCfg.over200TopRate + (rest - atTopRate) * fedCfg.over200Rate);
}

export function estimateAdjustedFamilyNetIncome(ctx: UserContext): number {
  const self = estimateNetIncome(ctx);
  const spouse = ctx.maritalStatus === 'single' ? 0 : Math.max(0, ctx.spouseNetIncome);
  const own = ctx.benefits.cwbDetails;
  const partner = ctx.spouseCwbDetails;
  return Math.max(0, self + (own?.uccbRdspRepayments ?? 0) - (own?.uccbRdspIncome ?? 0)) +
    (ctx.maritalStatus === 'single' ? 0 : Math.max(0, spouse + (partner?.uccbRdspRepayments ?? 0) - (partner?.uccbRdspIncome ?? 0)));
}

export function benefitChildCounts(d: import('@/lib/api/types').PersonDeductions) {
  const six = Math.min(d.numChildrenUnder7, d.numChildrenAge6 ?? 0);
  const dtcEligible = Math.max(0, d.numChildrenDTCEligible - (d.numChildrenDTC18Plus ?? 0));
  const dtcUnder6 = Math.min(dtcEligible, d.numChildrenDTCUnder6 ?? 0);
  return { under6: Math.max(0, d.numChildrenUnder7 - six + dtcUnder6),
    older: Math.max(0, d.numChildren7to16 + six + (d.numChildrenAge17 ?? 0) + dtcEligible - dtcUnder6) };
}
export function estimateChildrenCount(ctx: UserContext): number {
  const c = ctx.householdChildren ?? benefitChildCounts(ctx.deductions);
  return c.under6 + c.older;
}

function phaseout(max: number, income: number, start: number, end: number): number {
  if (income <= start) return max;
  if (income >= end) return 0;
  const frac = (income - start) / (end - start);
  return max * (1 - frac);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

