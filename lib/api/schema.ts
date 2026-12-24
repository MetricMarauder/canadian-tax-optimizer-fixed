import { z } from 'zod';
import { PROVINCE_CODES, PROVINCES, SUPPORTED_YEARS } from '@/lib/tax/config';

/** Accepts a two-letter code ('ON') or a full name ('Ontario'), case-insensitive. */
const ProvinceSchema = z.preprocess((v) => {
  if (typeof v !== 'string') return v;
  const t = v.trim();
  const byName = PROVINCES.find((p) => p.name.toLowerCase() === t.toLowerCase());
  return byName ? byName.code : t.toUpperCase();
}, z.enum(PROVINCE_CODES));

const YearSchema = z.coerce
  .number()
  .int()
  .refine((y) => (SUPPORTED_YEARS as readonly number[]).includes(y), {
    message: `Supported tax years: ${SUPPORTED_YEARS.join(', ')}`,
  });

const PersonIncomeSchema = z.object({
  employment: z.number().min(0).default(0),
  other: z.number().min(0).default(0),
  capitalGains: z.number().min(0).default(0),
  eligibleDividends: z.number().min(0).default(0),
});

const PersonDeductionsSchema = z.object({
  rrspContributions: z.number().min(0).default(0),
  rrspDeductionLimit: z.number().min(0).default(0),
  fhsaContributions: z.number().min(0).default(0),
  /** Has an FHSA or can open one (first-time home buyer). Lets the optimizer suggest FHSA amounts. */
  fhsaEligible: z.boolean().default(false),
  rppContributions: z.number().min(0).default(0),
  unionDues: z.number().min(0).default(0),
  childCareExpenses: z.number().min(0).default(0),
  numChildrenUnder7: z.number().int().min(0).default(0),
  numChildren7to16: z.number().int().min(0).default(0),
  numChildrenDTCEligible: z.number().int().min(0).default(0),
  numChildrenAge6: z.number().int().min(0).optional(),
  numChildrenAge17: z.number().int().min(0).optional(),
  numChildrenDTCUnder6: z.number().int().min(0).optional(),
  numChildrenDTC18Plus: z.number().int().min(0).optional(),
  childCareAdditionalEarnedIncome: z.number().min(0).optional(),
  childCareVerifiedDeduction: z.number().min(0).optional(),
});

const PersonCreditsSchema = z.object({
  hasDisabilityDTC: z.boolean().default(false),
  donations: z.number().min(0).default(0),
  tuitionFees: z.number().min(0).default(0),
  medicalExpenses: z.number().min(0).optional(),
  medicalOtherDependants: z.array(z.object({netIncome: z.number().min(0), expenses: z.number().min(0)})).optional(),
  medicalSupplementEligible: z.boolean().optional(),
  medicalSupplementAdditionalEarnings: z.number().min(0).optional(),
  caregiverAdultNetIncomes: z.array(z.number().min(0)).optional(),
  caregiverInfirmChildren: z.number().int().min(0).optional(),
  caregiverSpouse: z.boolean().optional(),
  caregiverEligibleAdultNetIncome: z.number().min(0).optional(),
});

const PersonBenefitsSchema = z.object({
  cwbEligible: z.boolean().default(false),
  cwbDisabilityEligible: z.boolean().default(false),
  includeBenefitsEstimates: z.boolean().default(true),
  /** Advance CWB payments received during the year (RC210 slip). Added back on line 41500. */
  acwbReceived: z.number().min(0).default(0),
  acwbDisabilityReceived: z.number().min(0).default(0),
  cwbDetails: z.object({
    excluded: z.boolean().optional(),
    eligibleDependant: z.boolean().optional(),
    additionalWorkingIncome: z.number().min(0).optional(),
    exemptWorkingIncome: z.number().min(0).optional(),
    exemptNetIncome: z.number().optional(),
    uccbRdspRepayments: z.number().min(0).optional(),
    uccbRdspIncome: z.number().min(0).optional(),
  }).optional(),
});

const PersonInputSchema = z.object({
  age: z.number().int().min(0).max(120),
  province: ProvinceSchema.optional(),
  income: PersonIncomeSchema,
  deductions: PersonDeductionsSchema,
  credits: PersonCreditsSchema,
  benefits: PersonBenefitsSchema,
  taxesWithheld: z.number().min(0).default(0),
  payrollSlips: z.object({
    cpp: z.number().finite().nonnegative().optional(),
    cpp2: z.number().finite().nonnegative().optional(),
    ei: z.number().finite().nonnegative().optional(),
    pensionableEarnings: z.number().finite().nonnegative().optional(),
    insurableEarnings: z.number().finite().nonnegative().optional(),
  }).optional(),
});

const HouseholdSettingsSchema = z.object({
  maritalStatus: z.enum(['single', 'married', 'commonlaw']),
  claimant: z.enum(['taxpayer', 'spouse']).default('taxpayer'),
  tuitionTransferAmount: z.number().min(0).default(0),
  rentPaid: z.number().min(0).default(0),
  propertyTaxPaid: z.number().min(0).default(0),
  northernOntario: z.boolean().default(false),
  /** Most the household could put in RRSPs and FHSAs this year, on top of what's entered. 0 = no additional contributions; omitted = unlimited planning. */
  savingsBudget: z.number().min(0).optional(),
});

export const CalculateRequestSchema = z.object({
  year: YearSchema.default(2025),
  province: ProvinceSchema,
  household: HouseholdSettingsSchema,
  taxpayer: PersonInputSchema,
  spouse: PersonInputSchema.optional(),
});

export type CalculateRequestParsed = z.infer<typeof CalculateRequestSchema>;

