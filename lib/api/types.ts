import type { ProvinceCode } from '@/lib/tax/config';

/** Two-letter province/territory code (e.g. 'ON', 'BC', 'QC'). */
export type Province = ProvinceCode;

export type MaritalStatus = 'single' | 'married' | 'commonlaw';

/** Jurisdiction of a catalog row (the Excel catalog covers Federal + Ontario). */
export type Jurisdiction = 'Federal' | 'Ontario';

export type PersonIncome = {
  employment: number;
  other: number;
  capitalGains: number;
  eligibleDividends: number;
};

export type PersonDeductions = {
  rrspContributions: number;
  rrspDeductionLimit: number;
  fhsaContributions?: number; // add FHSA
  /** Has an FHSA or can open one (first-time home buyer). */
  fhsaEligible?: boolean;
  rppContributions: number;
  unionDues: number;
  childCareExpenses: number;
  numChildrenUnder7: number;
  numChildren7to16: number;
  numChildrenDTCEligible: number;
  numChildrenAge6?: number; // subset of non-DTC children under 7
  numChildrenAge17?: number; // additional, benefit-only
  numChildrenDTCUnder6?: number; // subset of DTC children
  numChildrenDTC18Plus?: number; // subset of DTC dependants, excluded from CCB
  childCareAdditionalEarnedIncome?: number; // eligible income already included in other income
  childCareVerifiedDeduction?: number; // completed T778 line 21400 for exceptional cases

};

export type PersonCredits = {
  hasDisabilityDTC: boolean;
  donations: number;
  tuitionFees: number;
  medicalExpenses?: number; // eligible net, unreimbursed family expenses claimed here
  medicalOtherDependants?: { netIncome: number; expenses: number }[];
  medicalSupplementEligible?: boolean; // confirms full-year residency and eligibility
  medicalSupplementAdditionalEarnings?: number;
  caregiverAdultNetIncomes?: number[]; // eligible other adult dependants claimed by this person only
  caregiverInfirmChildren?: number;
  caregiverSpouse?: boolean;
  caregiverEligibleAdultNetIncome?: number; // eligible single-filer adult dependant, Schedule 5

};

export type CwbDetails = {
  excluded?: boolean;
  eligibleDependant?: boolean;
  additionalWorkingIncome?: number;
  exemptWorkingIncome?: number;
  exemptNetIncome?: number;
  uccbRdspRepayments?: number;
  uccbRdspIncome?: number;
};
export type PersonBenefits = {
  cwbEligible: boolean;
  cwbDisabilityEligible: boolean;
  includeBenefitsEstimates: boolean;
  /** Advance CWB payments received during the year (RC210 slip). Added back on line 41500. */
  acwbReceived?: number; // RC210 box 10
  acwbDisabilityReceived?: number; // RC210 box 11
  cwbDetails?: CwbDetails;
};

/** Totals from non-Québec T4s for employment-only return reconciliation. */
export type PayrollSlipTotals = {
  cpp?: number;
  cpp2?: number;
  ei?: number;
  pensionableEarnings?: number;
  insurableEarnings?: number;
};

export type PersonInput = {
  age: number;
  province: Province;
  income: PersonIncome;
  deductions: PersonDeductions;
  credits: PersonCredits;
  benefits: PersonBenefits;
  taxesWithheld: number;
  payrollSlips?: PayrollSlipTotals;
};

export type IndividualRequest = {
  year?: number;
  housing?: { rentPaid: number; propertyTaxPaid: number; northernOntario: boolean };
  province: Province;
  age: number;
  maritalStatus: MaritalStatus;
  spouseNetIncome?: number;
  income: PersonIncome;
  deductions: PersonDeductions;
  credits: PersonCredits;
  benefits: PersonBenefits;
  taxesWithheld: number;
  payrollSlips?: PayrollSlipTotals;
};

export type HouseholdSettings = {
  maritalStatus: MaritalStatus;
  /**
   * Who will claim spouse amount + transfers (MVP: affects only explanations + future logic)
   * Keep this now so we don’t paint ourselves into a corner.
   */
  claimant: 'taxpayer' | 'spouse';
  /**
   * Optional: if you later implement tuition transfer / pension splitting, etc.
   * For now this is informational / placeholder.
   */
  tuitionTransferAmount?: number;
  /** Rent paid for the household's principal residence (OEPTC, B.C. renter's credit, Manitoba renters credit). */
  rentPaid?: number;
  /** Most the household could put in RRSPs and FHSAs this year, on top of what's entered. 0 = no additional contributions; omitted = unlimited planning. */
  savingsBudget?: number;
  /** Property tax paid for the household's principal residence (OEPTC). */
  propertyTaxPaid?: number;
  /** Lived in Northern Ontario on December 31 (Northern Ontario energy credit). */
  northernOntario?: boolean;
};

export type CalculateRequest = {
  /** Tax year (defaults to 2025). */
  year?: number;
  province: Province;
  household: HouseholdSettings;
  taxpayer: PersonInput;
  spouse?: PersonInput;
};

export type AppliedItem = {
  id?: string;
  name: string;
  amount: number;
  lineForm?: string;
  /** 'Federal' or the province/territory name. */
  jurisdiction: string;
  mechanism?: string;
  prong?: 'A' | 'B' | 'C';
};

export type JurisdictionBreakdown = {
  taxableIncome: number;
  taxBeforeCredits: number;
  nonRefundableCreditsTotal: number;
  creditsApplied: AppliedItem[];
  /**
   * Final tax for the jurisdiction. For Ontario this includes the surtax and Ontario Health
   * Premium and is net of the Ontario tax reduction.
   */
  taxAfterCredits: number;
  /** Dividend tax credit (included in creditsApplied / nonRefundableCreditsTotal). */
  dividendTaxCredit?: number;
  /** Provincial only: surtax (Ontario). */
  surtax?: number;
  /** Provincial only: low-income tax reduction (e.g. ON428 line 80, BC tax reduction). */
  taxReduction?: number;
  /** Provincial only: Ontario LIFT credit. */
  lift?: number;
  /** Provincial only: health premium (Ontario). */
  healthPremium?: number;
  /** Federal only: Quebec abatement (16.5% of basic federal tax). */
  quebecAbatement?: number;
};

export type ProvincialBreakdown = JurisdictionBreakdown & {
  province: Province;
  name: string;
  /** Limitations/estimates that apply to this province's calculation. */
  notes: string[];
};

export type TaxBreakdown = JurisdictionBreakdown;

export type ExplanationRow = {
  id: string;
  name: string;
  jurisdiction: Jurisdiction;
  mechanism: string;
  refundable?: boolean;
  lineForm?: string;
  applied: boolean;
  amountApplied?: number;
  reason: string;
};

export type ExplanationItem = ExplanationRow;

export type PayrollSummary = {
  /** CPP, or QPP for Quebec residents. */
  cppContributions: number;
  cppEnhancedDeduction: number;
  eiPremiums: number;
  /** Quebec parental insurance plan premiums (Quebec only). */
  qpipPremiums: number;
  cppOverpayment: number;
  eiOverpayment: number;
};

export type ReturnResult = {
  /** Refund (+) or balance owing (−) on the return itself. Excludes benefits paid separately. */
  refundOrOwing: number;
  taxesWithheld: number;
  taxPayableTotal: number;
  refundableCreditsAndBenefitsTotal: number;
  deductionsApplied: AppliedItem[];
  refundableCreditsAndBenefitsApplied: AppliedItem[];
  /** Estimated benefits paid separately after assessment (GST/HST credit, OSTC). */
  benefitsPaidSeparatelyTotal: number;
  benefitsPaidSeparately: AppliedItem[];
  /** Canada Workers Benefit on this return, with why it is or isn't paid. */
  cwb: {
    amount: number;
    reason: string;
    basicAmount: number;
    disabilityAmount: number;
    advanceReported: number;
    advanceApplied: number;
    netAtFiling: number;
    incomeReductionToQualify?: number;
  };
  /** Capped RC210 reconciliation added to tax on line 41500 (not the raw slip amount). */
  acwbReceived: number;
  /** Employee CPP/EI estimated from employment income. */
  payroll: PayrollSummary;
  federal: JurisdictionBreakdown;
  provincial: ProvincialBreakdown;
  explanation: ExplanationRow[];
};

export type ContributionAmounts = {
  taxpayerRrsp: number;
  spouseRrsp: number;
  taxpayerFhsa: number;
  spouseFhsa: number;
};

/** Signed refund amounts for a household scenario. */
export type ContributionRefunds = {
  taxpayer: number;
  spouse: number;
  combined: number;
  separateBenefits: number;
};

export type ContributionSplit = {
  current: ContributionAmounts;
  best: ContributionAmounts;
  /** Extra refund plus benefits from the additional contributions. */
  householdGain: number;
  /** Change in signed combined refund, excluding separately paid benefits. */
  refundGain: number;
  currentRefunds: ContributionRefunds;
  bestRefunds: ContributionRefunds;
  scenariosTested: number;
  notes: string[];
};

export type CalculateResponse = {
  household: {
    refundOrOwing: number;
    taxesWithheldTotal: number;
    taxPayableTotal: number;
    refundableCreditsAndBenefitsTotal: number;
    benefitsPaidSeparatelyTotal: number;
  };
  year: number;
  province: Province;
  taxpayer: ReturnResult;
  spouse?: ReturnResult;
  /** Hypothetical RRSP-only CWB eligibility opportunity; never applied to the actual refund. */
  cwbRrspOpportunity?: {
    minimumRrsp: number;
    modeledRrsp: number;
    taxpayerRrsp: number;
    spouseRrsp: number;
    annualCwb: number;
    netCwbAtFiling: number;
    roomUnconfirmed: boolean;
  };
  /** Compare legally eligible filing arrangements without spending any more money. */
  filingOptimization?: {
    before: ContributionRefunds;
    after: ContributionRefunds;
    scenariosTested: number;
    tuition: { taxpayer: { reported: number; transferable: number }; spouse: { reported: number; transferable: number } };
  };
  transferSummary?: {
    tuitionTransferAmount: number;
    tuitionFederalCreditTransferred: number;
    tuitionProvincialCreditTransferred: number;
    tuitionTransferFromTaxpayer: number;
    tuitionTransferFromSpouse: number;
    tuitionNetTo: 'taxpayer' | 'spouse' | null;
    tuitionNetAmount: number;
    personalAmountClaimant: 'taxpayer' | 'spouse' | null;
    personalAmountFederalCredit: number;
    personalAmountProvincialCredit: number;
    donationsClaimant: 'taxpayer' | 'spouse' | null;
    childCareClaimant: 'taxpayer' | 'spouse' | null;
    disabilityTransferFrom: 'taxpayer' | 'spouse' | null;
    disabilityTransferFederalBase: number;
    disabilityTransferProvincialBase: number;
    benefitClaimant: 'taxpayer' | 'spouse' | null;
    cwbClaimant: 'taxpayer' | 'spouse' | null;
  };
};

/** One step (or a tier of steps at about the same rate) of the contribution advice. */
export type AdviceStep = {
  who: 'taxpayer' | 'spouse';
  fhsa: number;
  rrsp: number;
  /** Extra refund plus benefits from this step. */
  gain: number;
  /** gain per dollar contributed. */
  rate: number;
};

/** How much more to put in an FHSA or RRSP this year, and who should deduct it. */
export type ContributionAdvice = {
  /** Projected returns after the recommended additional contributions. */
  projection?: ContributionSplit;
  suggestions: { who: 'taxpayer' | 'spouse'; fhsa: number; rrsp: number }[];
  tiers: AdviceStep[];
  totalAmount: number;
  totalGain: number;
  room: { who: 'taxpayer' | 'spouse'; fhsa: number; rrsp: number; rrspEstimated: boolean }[];
  /** Why the suggestion stops: room used, budget used, or the next dollar would save less than the lowest tax rate. */
  stoppedBy: 'room' | 'budget' | 'rate';
  lowestRate: number;
  notes: string[];
  /** Shown only once all FHSA and RRSP room is used: donations are a last resort. */
  donationNote?: string;
};

