import { caregiverBases, medicalBase, medicalSupplement, federalTopUp } from "@/lib/tax/familyCredits";
import { taxFromBrackets } from '@/lib/tax/brackets';
import { DEFAULT_YEAR, getConfig, getProvince, type ProvinceCode } from '@/lib/tax/config';
import { reconcileEmploymentPayroll } from '@/lib/tax/payrollReturn';
import { formatPct, grossedUpEligibleDividends, round2, totalIncome } from '@/lib/tax/income';
import { computeProvincial } from '@/lib/tax/provincial';
import type {
  AppliedItem,
  ExplanationItem,
  IndividualRequest,
  MaritalStatus,
  PersonInput,
  ReturnResult,
  TaxBreakdown,
} from '@/lib/api/types';
import type { RuleItem, UserContext } from '@/lib/rules/types';
import { RULE_ITEMS } from '@/lib/rules/catalog';
import { PROVINCIAL_PLACEHOLDER, runRules } from '@/lib/rules/engine';
import { estimateChildrenCount, estimateNetIncome, estimateAdjustedFamilyNetIncome, normalizeKey, allowableDonations } from '@/lib/rules/implemented';

export const EXCEL_PATH = 'ontario_federal_tax_credits_2025.xlsx';

export type CalculationOverrides = {
  /** Tax year (defaults to 2025). */
  year?: number;
  /** Spouse's employment income, for family working-income tests. */
  spouseEmploymentIncome?: number;
  spouseCwbDetails?: UserContext["spouseCwbDetails"];
  spouseCwbNetIncome?: number;
  cwbHouseholdDependant?: boolean;
  householdChildren?: UserContext['householdChildren'];
  spouseAge?: number;
  spouseChildCareDeduction?: number;
  acwbBasicAllocated?: number;
  /** Household housing costs (given to the spouse who claims household benefits). */
  housing?: UserContext['housing'];
  credits?: Pick<
    UserContext['credits'],
    | 'disabilityTransferInFederalBase'
    | 'disabilityTransferOutFederalBase'
    | 'disabilityTransferInProvincialBase'
    | 'disabilityTransferOutProvincialBase'
  >;
  benefits?: Pick<
    UserContext['benefits'],
    'cwbClaimBasic' | 'cwbClaimDisability' | 'cwbDisabilityBothEligible' | 'claimHouseholdBenefits' | 'claimCareCredit'
  >;
  /** Credits computed outside the rules engine (e.g. the household spouse amount). */
  extraCredits?: {
    federal?: AppliedItem[];
    provincial?: AppliedItem[];
  };
  /**
   * Dependants claimed for the provincial low-income tax reduction. Defaults to the person's own
   * child counts; the household optimizer assigns them to one spouse.
   */
  taxReductionDependants?: number;
};

export function calculate(req: IndividualRequest): ReturnResult {
  const items = RULE_ITEMS;
  return calculateFromItems(req, items);
}

export function calculateFromItems(req: IndividualRequest, items: RuleItem[]): ReturnResult {
  const person: PersonInput = {
    age: req.age,
    province: req.province,
    income: req.income,
    deductions: req.deductions,
    credits: req.credits,
    benefits: req.benefits,
    taxesWithheld: req.taxesWithheld,
    payrollSlips: req.payrollSlips,
  };

  return calculateTaxFromItems(person, req.maritalStatus, req.spouseNetIncome ?? 0, items, {
    year: req.year,
    housing: req.housing,
  });
}

export function calculateTax(
  person: PersonInput,
  maritalStatus: MaritalStatus,
  spouseNetIncome = 0,
  overrides?: CalculationOverrides
): ReturnResult {
  const items = RULE_ITEMS;
  return calculateTaxFromItems(person, maritalStatus, spouseNetIncome, items, overrides);
}

export function buildContext(
  person: PersonInput,
  maritalStatus: MaritalStatus,
  spouseNetIncome: number,
  overrides?: CalculationOverrides
): UserContext & { payroll: ReturnType<typeof reconcileEmploymentPayroll> } {
  const config = getConfig(overrides?.year ?? DEFAULT_YEAR);
  const province = (person.province ?? 'ON') as ProvinceCode;
  const payroll = reconcileEmploymentPayroll(config, province, person.age, person.income.employment, person.payrollSlips);
  return {
    config,
    province,
    payroll,
    age: person.age,
    maritalStatus,
    spouseNetIncome,
    spouseEmploymentIncome: overrides?.spouseEmploymentIncome,
    spouseCwbDetails: overrides?.spouseCwbDetails,
    spouseCwbNetIncome: overrides?.spouseCwbNetIncome,
    cwbHouseholdDependant: overrides?.cwbHouseholdDependant,
    householdChildren: overrides?.householdChildren,
    spouseAge: overrides?.spouseAge,
    spouseChildCareDeduction: overrides?.spouseChildCareDeduction,
    housing: overrides?.housing,
    income: person.income,
    deductions: {
      ...person.deductions,
      fhsaContributions: person.deductions.fhsaContributions ?? 0,
    },
    credits: {
      ...person.credits,
      ...overrides?.credits,
    },
    benefits: {
      ...person.benefits,
      ...overrides?.benefits,
    },
  };
}

export function calculateTaxFromItems(
  person: PersonInput,
  maritalStatus: MaritalStatus,
  spouseNetIncome: number,
  items: RuleItem[],
  overrides?: CalculationOverrides
): ReturnResult {
  const ctx = buildContext(person, maritalStatus, spouseNetIncome, overrides);
  const cfg = ctx.config;
  const prov = getProvince(cfg, ctx.province);
  const isQuebec = ctx.province === 'QC';

  const engine = runRules(items, ctx);
  const explanation = engine.explanation;
  const fedRate = cfg.federal.lowestRate;


  // --- Income & deductions ---------------------------------------------------------------
  const payroll = ctx.payroll;
  const cppSource = payroll.cppReconciled ? 'reconciled from T4 totals' : 'estimated from employment income';
  const eiSource = payroll.eiReconciled ? 'reconciled from T4 totals' : 'estimated from employment income';
  const deductionsApplied: AppliedItem[] = [...engine.deductionsApplied];
  if (payroll.cppEnhanced > 0) {
    deductionsApplied.push({
      name: `Deduction for ${isQuebec ? 'QPP' : 'CPP'} enhanced contributions on employment income${payroll.cppReconciled ? '' : ' (estimated)'}`,
      amount: payroll.cppEnhanced,
      lineForm: 'Line 22215',
      jurisdiction: 'Federal',
      mechanism: 'Deduction',
    });
  }
  annotate(explanation, 'deduction for cpp qpp enhanced contributions on employment income', 'Federal', payroll.cppEnhanced,
    `Enhanced contributions (first and second additional), ${cppSource}.`);

  const deductionsTotal = sum(deductionsApplied.map((d) => d.amount));
  const taxableIncome = round2(Math.max(0, totalIncome(cfg, person.income) - deductionsTotal));
  const netIncome = taxableIncome; // no line-25000+ deductions are modelled
  const grossedUpDividends = grossedUpEligibleDividends(cfg, person.income);

  // --- Federal -----------------------------------------------------------------------------
  const federalCredits: AppliedItem[] = engine.federalNonRefundableCredits
    .filter((c) => c.amount > 0)
    .map((c) => ({ name: c.name, amount: c.amount, lineForm: c.lineForm, jurisdiction: 'Federal' }));
  const pensionPlan = isQuebec ? 'QPP' : 'CPP';
  pushCredit(federalCredits, `${pensionPlan} contributions through employment${payroll.cppReconciled ? '' : ' (estimated)'}`, 'Line 30800', payroll.cppBase * fedRate);
  pushCredit(federalCredits, `Employment insurance premiums through employment${payroll.eiReconciled ? '' : ' (estimated)'}`, 'Line 31200', payroll.ei * fedRate);
  pushCredit(federalCredits, 'QPIP premiums through employment (estimated)', 'Line 31205', payroll.qpip * fedRate);
  annotate(explanation, 'cpp qpp contributions through employment', 'Federal', payroll.cppBase * fedRate,
    `Base ${pensionPlan} $${payroll.cppBase} × ${formatPct(fedRate)} (${cppSource}).`);
  annotate(explanation, 'employment insurance premiums through employment', 'Federal', payroll.ei * fedRate,
    `EI premiums $${payroll.ei} × ${formatPct(fedRate)} (${eiSource}).`);
  for (const extra of overrides?.extraCredits?.federal ?? []) federalCredits.push(extra);

  const medical = medicalBase(ctx, netIncome);
  const caregivers = caregiverBases(ctx, netIncome);
  const medCredit = round2(medical * fedRate);
  pushCredit(federalCredits, 'Medical expenses', 'Line 33200', medCredit);
  annotate(explanation, 'eligible medical expenses', 'Federal', medCredit, `Eligible expense base after the lesser of 3% of net income and annual threshold: $${medical} × ${formatPct(fedRate)}.`);
  pushCredit(federalCredits, 'Amount for eligible infirm adult dependant', 'Line 30400', caregivers.eligibleBase * fedRate);
  pushCredit(federalCredits, 'Canada caregiver amount for eligible adult dependant', 'Line 30425', caregivers.eligibleSupplement * fedRate);
  pushCredit(federalCredits, 'Canada caregiver amount for other infirm adult dependants', 'Line 30450', caregivers.adult * fedRate);
  pushCredit(federalCredits, 'Canada caregiver amount for infirm children under 18', 'Line 30500', caregivers.child * fedRate);
  for (const line of ['30400', '30425', '30450', '30500']) {
    const amount = round2(sum(federalCredits.filter(c => c.lineForm === 'Line ' + line).map(c => c.amount)));
    if (amount > 0) for (const row of explanation.filter(r => r.jurisdiction === 'Federal' && r.lineForm?.includes(line))) {
      row.applied = true; row.amountApplied = amount; row.reason = 'Schedule 5 calculation for eligible dependant/spouse, multiplied by the federal credit rate.';
    }
  }
  // Federal Worksheet, line 34990: exclude higher-rate donations and dividend credit.
  const donationsCredit = federalCredits.find(c => /donations and gifts/i.test(c.name))?.amount ?? 0;
  const first200 = Math.min(200, allowableDonations(ctx)) * fedRate;
  const line33800 = sum(federalCredits.map(c => c.amount)) - donationsCredit;
  const topUp = federalTopUp(cfg.year, line33800 + first200, round2((cfg.federal.brackets[0].upTo ?? 0) * fedRate));
  pushCredit(federalCredits, 'Federal top-up tax credit', 'Line 34990', topUp);
  const federalDtc = round2(grossedUpDividends * cfg.federal.dividendTaxCredit.eligibleRate);
  pushCredit(federalCredits, 'Federal dividend tax credit (eligible dividends)', 'Line 40425', federalDtc);
  annotate(explanation, 'federal dividend tax credit', 'Federal', federalDtc,
    `Grossed-up eligible dividends $${grossedUpDividends} × ${formatPct(cfg.federal.dividendTaxCredit.eligibleRate)}.`);

  const fedBefore = taxFromBrackets(taxableIncome, cfg.federal.brackets);
  const fedCreditsTotal = round2(sum(federalCredits.map((c) => c.amount)));
  const basicFederalTax = Math.max(0, round2(fedBefore - fedCreditsTotal));
  const quebecAbatement = isQuebec ? round2(basicFederalTax * cfg.federal.quebecAbatement) : 0;
  const fedAfter = round2(basicFederalTax - quebecAbatement);

  // --- Provincial ----------------------------------------------------------------------------
  const childCareDeduction = deductionsApplied.find((d) => /child care/i.test(d.name))?.amount ?? 0;
  const afni = round2(estimateAdjustedFamilyNetIncome(ctx));
  const provincial = computeProvincial({
    ctx,
    prov,
    taxableIncome,
    netIncome,
    afni,
    payroll,
    grossedUpDividends,
    childCareDeduction,
    extraCredits: overrides?.extraCredits?.provincial ?? [],
    taxReductionDependants: overrides?.taxReductionDependants ?? (estimateChildrenCount(ctx) + (ctx.deductions.numChildrenDTC18Plus ?? 0)),
  });
  annotateProvincialRows(explanation, ctx.province, prov.name, provincial.annotations);

  // --- Totals --------------------------------------------------------------------------------
  const refundableApplied = [...engine.refundableCreditsAndBenefitsApplied, ...provincial.refundable];
  const supplement = medicalSupplement(ctx, medical, afni);
  if (supplement > 0) refundableApplied.push({name: 'Refundable medical expense supplement', amount: supplement, lineForm: 'Line 45200', jurisdiction: 'Federal'});
  annotate(explanation, 'refundable medical expense supplement', 'Federal', supplement, `Federal Worksheet: eligible medical base $${medical}, 25% subject to maximum, reduced by 5% of AFNI above the annual threshold; AFNI $${afni}.`);
  pushCredit(refundableApplied, 'CPP overpayment', 'Line 44800', payroll.cppOverpayment);
  pushCredit(refundableApplied, 'EI premium overpayment', 'Line 45000', payroll.eiOverpayment);
  const benefitsApplied = [...engine.benefitsPaidSeparately, ...provincial.benefits];
  const refundableTotal = round2(sum(refundableApplied.map((r) => r.amount)));
  const benefitsPaidSeparatelyTotal = round2(sum(benefitsApplied.map((r) => r.amount)));
  // Advance CWB payments were already paid during the year, so the return adds them back (line 41500)
  // while the full CWB is claimed on line 45300.
  const acwbReported = Math.max(0, overrides?.acwbBasicAllocated ?? person.benefits.acwbReceived ?? 0) + Math.max(0, person.benefits.acwbDisabilityReceived ?? 0);
  const cwbRow = explanation.find((r) => /^canada workers benefit/i.test(r.name));
  const cwbAmount = round2(cwbRow?.applied ? cwbRow.amountApplied ?? 0 : 0);
  const acwbReceived = round2(Math.min(acwbReported, cwbAmount)); // Schedule 6 line 49
  const cwb = {
    amount: cwbAmount, reason: cwbRow?.reason ?? '',
    basicAmount: engine.cwbAmounts?.basic ?? 0,
    disabilityAmount: engine.cwbAmounts?.disability ?? 0,
    advanceReported: round2(acwbReported),
    advanceApplied: acwbReceived,
    netAtFiling: round2(cwbAmount - acwbReceived),
    incomeReductionToQualify: engine.cwbAmounts?.incomeReductionToQualify,
  };
  const acwbRow = explanation.find((r) => /^advanced canada workers benefit/i.test(r.name));
  if (acwbRow) {
    acwbRow.applied = acwbReceived > 0;
    acwbRow.amountApplied = acwbReceived;
    acwbRow.reason =
      acwbReceived > 0
        ? `Advance payments of $${acwbReceived} already received are added back, since the full CWB is claimed on line 45300.`
        : acwbReported > 0 ? 'RC210 advances reported, but line 49 is capped at zero CWB entitlement.' : 'No advance payments entered.';
  }
  const taxPayableTotal = round2(fedAfter + provincial.taxPayable + acwbReceived);
  const refundOrOwing = round2(person.taxesWithheld - taxPayableTotal + refundableTotal);

  const federal: TaxBreakdown = {
    taxableIncome,
    taxBeforeCredits: fedBefore,
    creditsApplied: federalCredits,
    nonRefundableCreditsTotal: fedCreditsTotal,
    taxAfterCredits: fedAfter,
    dividendTaxCredit: federalDtc,
    ...(isQuebec ? { quebecAbatement } : {}),
  };

  return {
    refundOrOwing,
    taxesWithheld: person.taxesWithheld,
    taxPayableTotal,
    refundableCreditsAndBenefitsTotal: refundableTotal,
    benefitsPaidSeparatelyTotal,
    benefitsPaidSeparately: benefitsApplied,
    cwb,
    acwbReceived,
    payroll: {
      cppContributions: payroll.cppTotal,
      cppEnhancedDeduction: payroll.cppEnhanced,
      eiPremiums: payroll.ei,
      qpipPremiums: payroll.qpip,
      cppOverpayment: payroll.cppOverpayment,
      eiOverpayment: payroll.eiOverpayment,
    },
    federal,
    provincial: {
      province: ctx.province,
      name: prov.name,
      notes: prov.notes ?? [],
      taxableIncome: provincial.taxableIncome,
      taxBeforeCredits: provincial.taxBeforeCredits,
      creditsApplied: provincial.credits,
      nonRefundableCreditsTotal: provincial.nonRefundableCreditsTotal,
      taxAfterCredits: provincial.taxPayable,
      dividendTaxCredit: provincial.dividendTaxCredit,
      surtax: provincial.surtax,
      taxReduction: provincial.taxReduction,
      lift: provincial.lift,
      healthPremium: provincial.healthPremium,
    },
    deductionsApplied,
    refundableCreditsAndBenefitsApplied: refundableApplied,
    explanation,
  };
}

function pushCredit(list: AppliedItem[], name: string, lineForm: string, amount: number) {
  const rounded = round2(amount);
  if (rounded > 0) list.push({ name, amount: rounded, lineForm, jurisdiction: 'Federal' });
}

/**
 * Items computed outside the rules engine still show up in "Explain my result" against the
 * matching catalog row (when the Excel catalog contains one).
 */
function annotate(
  explanation: ExplanationItem[],
  normalizedName: string,
  jurisdiction: 'Federal' | 'Ontario' | undefined,
  amount: number,
  reason: string
) {
  const rounded = round2(Math.max(0, amount));
  for (const row of explanation) {
    if (normalizeKey(row.name) !== normalizedName) continue;
    if (jurisdiction && row.jurisdiction !== jurisdiction) continue;
    row.applied = rounded > 0;
    row.amountApplied = rounded;
    row.reason = rounded > 0 ? reason : `Not applicable for these inputs. ${reason}`;
  }
}

/** Fills in the catalog's provincial (Ontario) rows from the provincial calculation. */
function annotateProvincialRows(
  explanation: ExplanationItem[],
  province: ProvinceCode,
  provinceName: string,
  annotations: { key: string; amount: number; reason: string }[]
) {
  for (const row of explanation) {
    if (row.reason !== PROVINCIAL_PLACEHOLDER) continue;
    if (province !== 'ON') {
      row.applied = false;
      row.amountApplied = 0;
      row.reason = `Ontario-only item — not applicable for ${provinceName}. ${provinceName} amounts are shown in the provincial breakdown.`;
      continue;
    }
    const key = normalizeKey(row.name);
    const match = annotations.find((a) => a.key === key);
    if (match) {
      row.applied = match.amount > 0;
      row.amountApplied = match.amount;
      row.reason =
        match.amount > 0 || /claimed on the spouse|disabled/i.test(match.reason)
          ? match.reason
          : `Not applicable for these inputs. ${match.reason}`;
    } else if (key.includes('tuition')) {
      row.reason = 'Ontario has no tuition credit for current-year fees (eliminated in 2017); pre-2017 carryforwards are not modelled.';
    } else {
      row.reason = 'Not yet modelled for Ontario.';
    }
  }
}

function sum(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0);
}

