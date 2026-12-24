import type { EmploymentPayrollReturn } from '@/lib/tax/payrollReturn';
import type { Jurisdiction, CwbDetails } from '@/lib/api/types';
import type { ProvinceCode, TaxYearConfig } from '@/lib/tax/config';

export type RuleItem = {
  id: string;
  name: string;
  jurisdiction: Jurisdiction;
  mechanism: string;
  impact: string;
  refundableFlag: boolean;
  lineForm?: string;
  eligibilitySummary: string;
  calcSummary: string;
  spousalTransfer: string;
  carryforward: string;
  notes: string;
  sourceUrls: string[];
};

export type UserContext = {
  /** Parameters for the selected tax year. */
  config: TaxYearConfig;
  province: ProvinceCode;
  age: number;
  payroll?: EmploymentPayrollReturn;
  maritalStatus: 'single' | 'married' | 'commonlaw';
  spouseNetIncome: number;
  /** Housing costs for the year, given to the household member who claims household benefits. */
  housing?: HousingInput;
  /** Spouse's employment income (for family working-income tests such as CWB, ACFB, QC work premium). */
  spouseEmploymentIncome?: number;
  spouseCwbDetails?: CwbDetails;
  spouseCwbNetIncome?: number;
  cwbHouseholdDependant?: boolean;
  householdChildren?: { under6: number; older: number };
  spouseAge?: number;
  spouseChildCareDeduction?: number;
  income: {
    employment: number;
    other: number;
    capitalGains: number;
    eligibleDividends: number;
  };
  deductions: {
    rrspContributions: number;
    rrspDeductionLimit: number;
    fhsaContributions: number;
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
  credits: {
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

    disabilityTransferInFederalBase?: number;
    disabilityTransferOutFederalBase?: number;
    disabilityTransferInProvincialBase?: number;
    disabilityTransferOutProvincialBase?: number;
  };
  benefits: {
    cwbEligible: boolean;
    cwbDetails?: CwbDetails;
    cwbDisabilityEligible: boolean;
    includeBenefitsEstimates: boolean;
    cwbClaimBasic?: boolean;
    cwbClaimDisability?: boolean;
    cwbDisabilityBothEligible?: boolean;
    /** Household benefits paid separately (CGEB, CCB, provincial benefits) are claimed by one spouse. */
    claimHouseholdBenefits?: boolean;
    claimCareCredit?: boolean;
  };
};

export type HousingInput = {
  /** Rent paid for the principal residence during the year. */
  rentPaid: number;
  /** Property tax paid for the principal residence during the year. */
  propertyTaxPaid: number;
  /** Lived in Northern Ontario on December 31 (Northern Ontario energy credit). */
  northernOntario: boolean;
};

export type RuleResult = {
  applied: boolean;
  amount: number;
  reason: string;
  cwbAmounts?: { basic: number; disability: number; incomeReductionToQualify?: number };
  // A: deduction, B: credit, C: benefit/transfer
  prong: 'A' | 'B' | 'C';
  kind: 'deduction' | 'nonRefundableCredit' | 'refundableCreditOrBenefit';
};

export type MappingFn = (ctx: UserContext, params?: any) => RuleResult;

export type RuleMapping = {
  name: string;
  prong: 'A' | 'B' | 'C';
  kind: 'deduction' | 'nonRefundableCredit' | 'refundableCreditOrBenefit';
  jurisdiction: 'Federal' | 'Ontario' | 'Both';
  requiredInputs: string[];
  params: Record<string, any>;
};

