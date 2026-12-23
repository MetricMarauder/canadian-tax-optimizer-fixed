import { describe, it, expect } from 'vitest';
import type { CalculateRequest } from '@/lib/api/types';
import type { RuleItem } from '@/lib/rules/types';
import { getConfig as _gc } from '@/lib/tax/config';
const taxConfig = _gc(2025);
import { calculateOptimizedHouseholdFromItems } from '@/lib/tax/household';

function mk(id: string, name: string, jurisdiction: 'Federal' | 'Ontario', mechanism: string): RuleItem {
  return {
    id,
    name,
    jurisdiction,
    mechanism,
    impact: '',
    refundableFlag: /Refundable|Benefit/i.test(mechanism),
    lineForm: '',
    eligibilitySummary: '',
    calcSummary: '',
    spousalTransfer: '',
    carryforward: '',
    notes: '',
    sourceUrls: [],
  };
}

describe('household optimizer', () => {
  it('reassigns donations to the spouse that maximizes household result', () => {
    const items: RuleItem[] = [
      mk('1', 'Basic personal amount', 'Federal', 'Non-refundable credit'),
      mk('2', 'Ontario basic personal amount', 'Ontario', 'Non-refundable credit'),
      mk('3', 'Donations and gifts', 'Federal', 'Non-refundable credit'),
    ];

    const req: CalculateRequest = {
      province: 'ON',
      household: { maritalStatus: 'married', claimant: 'taxpayer' },
      taxpayer: {
        age: 40,
        province: 'ON',
        income: { employment: 95000, other: 0, capitalGains: 0, eligibleDividends: 0 },
        deductions: {
          rrspContributions: 0,
          rrspDeductionLimit: 0,
          fhsaContributions: 0,
          rppContributions: 0,
          unionDues: 0,
          childCareExpenses: 0,
          numChildrenUnder7: 0,
          numChildren7to16: 0,
          numChildrenDTCEligible: 0,
        },
        credits: { hasDisabilityDTC: false, donations: 0, tuitionFees: 0 },
        benefits: { cwbEligible: false, cwbDisabilityEligible: false, includeBenefitsEstimates: false },
        taxesWithheld: 0,
      },
      spouse: {
        age: 38,
        province: 'ON',
        income: { employment: 0, other: 0, capitalGains: 0, eligibleDividends: 0 },
        deductions: {
          rrspContributions: 0,
          rrspDeductionLimit: 0,
          fhsaContributions: 0,
          rppContributions: 0,
          unionDues: 0,
          childCareExpenses: 0,
          numChildrenUnder7: 0,
          numChildren7to16: 0,
          numChildrenDTCEligible: 0,
        },
        credits: { hasDisabilityDTC: false, donations: 2000, tuitionFees: 0 },
        benefits: { cwbEligible: false, cwbDisabilityEligible: false, includeBenefitsEstimates: false },
        taxesWithheld: 0,
      },
    };

    const res = calculateOptimizedHouseholdFromItems(req, items);
    expect(res.transferSummary?.donationsClaimant).toBe('taxpayer');
    expect(res.taxpayer.federal.nonRefundableCreditsTotal).toBeGreaterThan(0);
  });

  it('chooses a single CWB claimant to avoid double-claiming family CWB', () => {
    const items: RuleItem[] = [mk('1', 'Canada workers benefit', 'Federal', 'Refundable credit')];

    const req: CalculateRequest = {
      province: 'ON',
      household: { maritalStatus: 'married', claimant: 'taxpayer' },
      taxpayer: {
        age: 30,
        province: 'ON',
        income: { employment: 10000, other: 0, capitalGains: 0, eligibleDividends: 0 },
        deductions: {
          rrspContributions: 0,
          rrspDeductionLimit: 0,
          fhsaContributions: 0,
          rppContributions: 0,
          unionDues: 0,
          childCareExpenses: 0,
          numChildrenUnder7: 0,
          numChildren7to16: 0,
          numChildrenDTCEligible: 0,
        },
        credits: { hasDisabilityDTC: false, donations: 0, tuitionFees: 0 },
        benefits: { cwbEligible: true, cwbDisabilityEligible: false, includeBenefitsEstimates: false },
        taxesWithheld: 0,
      },
      spouse: {
        age: 29,
        province: 'ON',
        income: { employment: 10000, other: 0, capitalGains: 0, eligibleDividends: 0 },
        deductions: {
          rrspContributions: 0,
          rrspDeductionLimit: 0,
          fhsaContributions: 0,
          rppContributions: 0,
          unionDues: 0,
          childCareExpenses: 0,
          numChildrenUnder7: 0,
          numChildren7to16: 0,
          numChildrenDTCEligible: 0,
        },
        credits: { hasDisabilityDTC: false, donations: 0, tuitionFees: 0 },
        benefits: { cwbEligible: true, cwbDisabilityEligible: false, includeBenefitsEstimates: false },
        taxesWithheld: 0,
      },
    };

    const res = calculateOptimizedHouseholdFromItems(req, items);
    expect(res.transferSummary?.cwbClaimant).toBeTruthy();

    const taxpayerHasCwb = res.taxpayer.refundableCreditsAndBenefitsTotal > 0;
    const spouseHasCwb = (res.spouse?.refundableCreditsAndBenefitsTotal ?? 0) > 0;
    expect(taxpayerHasCwb).not.toBe(spouseHasCwb);
  });

  it('caps tuition transfer amount at 5000 and reports transferred credits', () => {
    const items: RuleItem[] = [
      mk('1', 'Basic personal amount', 'Federal', 'Non-refundable credit'),
      mk('2', 'Ontario basic personal amount', 'Ontario', 'Non-refundable credit'),
      mk('3', 'Tuition amount', 'Federal', 'Non-refundable credit'),
      mk('4', 'Ontario tuition amount', 'Ontario', 'Non-refundable credit'),
    ];

    const req: CalculateRequest = {
      province: 'ON',
      household: { maritalStatus: 'married', claimant: 'taxpayer' },
      taxpayer: {
        age: 45,
        province: 'ON',
        income: { employment: 120000, other: 0, capitalGains: 0, eligibleDividends: 0 },
        deductions: {
          rrspContributions: 0,
          rrspDeductionLimit: 0,
          fhsaContributions: 0,
          rppContributions: 0,
          unionDues: 0,
          childCareExpenses: 0,
          numChildrenUnder7: 0,
          numChildren7to16: 0,
          numChildrenDTCEligible: 0,
        },
        credits: { hasDisabilityDTC: false, donations: 0, tuitionFees: 0 },
        benefits: { cwbEligible: false, cwbDisabilityEligible: false, includeBenefitsEstimates: false },
        taxesWithheld: 0,
      },
      spouse: {
        age: 23,
        province: 'ON',
        income: { employment: 0, other: 0, capitalGains: 0, eligibleDividends: 0 },
        deductions: {
          rrspContributions: 0,
          rrspDeductionLimit: 0,
          fhsaContributions: 0,
          rppContributions: 0,
          unionDues: 0,
          childCareExpenses: 0,
          numChildrenUnder7: 0,
          numChildren7to16: 0,
          numChildrenDTCEligible: 0,
        },
        credits: { hasDisabilityDTC: false, donations: 0, tuitionFees: 25000 },
        benefits: { cwbEligible: false, cwbDisabilityEligible: false, includeBenefitsEstimates: false },
        taxesWithheld: 0,
      },
    };

    const res = calculateOptimizedHouseholdFromItems(req, items);
    expect(res.transferSummary?.tuitionTransferAmount).toBe(5000);
    expect(res.transferSummary?.tuitionFederalCreditTransferred).toBe(
      Math.round(5000 * taxConfig.federal.lowestRate * 100) / 100
    );
    // Ontario has no current-year tuition credit, so nothing transfers provincially.
    expect(res.transferSummary?.tuitionProvincialCreditTransferred).toBe(0);
  });

  it('limits tuition transfer to the donor’s unused credit amount', () => {
    const items: RuleItem[] = [
      mk('1', 'Basic personal amount', 'Federal', 'Non-refundable credit'),
      mk('2', 'Ontario basic personal amount', 'Ontario', 'Non-refundable credit'),
      mk('3', 'Canada employment amount', 'Federal', 'Non-refundable credit'),
      mk('4', 'Tuition amount', 'Federal', 'Non-refundable credit'),
      mk('5', 'Ontario tuition amount', 'Ontario', 'Non-refundable credit'),
    ];

    const req: CalculateRequest = {
      province: 'ON',
      household: { maritalStatus: 'married', claimant: 'taxpayer' },
      taxpayer: {
        age: 45,
        province: 'ON',
        income: { employment: 120000, other: 0, capitalGains: 0, eligibleDividends: 0 },
        deductions: {
          rrspContributions: 0,
          rrspDeductionLimit: 0,
          fhsaContributions: 0,
          rppContributions: 0,
          unionDues: 0,
          childCareExpenses: 0,
          numChildrenUnder7: 0,
          numChildren7to16: 0,
          numChildrenDTCEligible: 0,
        },
        credits: { hasDisabilityDTC: false, donations: 0, tuitionFees: 0 },
        benefits: { cwbEligible: false, cwbDisabilityEligible: false, includeBenefitsEstimates: false },
        taxesWithheld: 0,
      },
      spouse: {
        age: 23,
        province: 'ON',
        income: { employment: 20000, other: 0, capitalGains: 0, eligibleDividends: 0 },
        deductions: {
          rrspContributions: 0,
          rrspDeductionLimit: 0,
          fhsaContributions: 0,
          rppContributions: 0,
          unionDues: 0,
          childCareExpenses: 0,
          numChildrenUnder7: 0,
          numChildren7to16: 0,
          numChildrenDTCEligible: 0,
        },
        credits: { hasDisabilityDTC: false, donations: 0, tuitionFees: 5000 },
        benefits: { cwbEligible: false, cwbDisabilityEligible: false, includeBenefitsEstimates: false },
        taxesWithheld: 0,
      },
    };

    const res = calculateOptimizedHouseholdFromItems(req, items);
    expect(res.transferSummary?.tuitionTransferAmount).toBeGreaterThan(0);
    expect(res.transferSummary?.tuitionTransferAmount).toBeLessThan(5000);
  });

  it('limits disability transfer to the donor’s unused disability amount', () => {
    const items: RuleItem[] = [
      mk('1', 'Basic personal amount', 'Federal', 'Non-refundable credit'),
      mk('2', 'Ontario basic personal amount', 'Ontario', 'Non-refundable credit'),
      mk('3', 'Canada employment amount', 'Federal', 'Non-refundable credit'),
      mk('4', 'Disability amount', 'Federal', 'Non-refundable credit'),
      mk('5', 'Ontario disability amount', 'Ontario', 'Non-refundable credit'),
    ];

    const req: CalculateRequest = {
      province: 'ON',
      household: { maritalStatus: 'married', claimant: 'taxpayer' },
      taxpayer: {
        age: 45,
        province: 'ON',
        income: { employment: 120000, other: 0, capitalGains: 0, eligibleDividends: 0 },
        deductions: {
          rrspContributions: 0,
          rrspDeductionLimit: 0,
          fhsaContributions: 0,
          rppContributions: 0,
          unionDues: 0,
          childCareExpenses: 0,
          numChildrenUnder7: 0,
          numChildren7to16: 0,
          numChildrenDTCEligible: 0,
        },
        credits: { hasDisabilityDTC: false, donations: 0, tuitionFees: 0 },
        benefits: { cwbEligible: false, cwbDisabilityEligible: false, includeBenefitsEstimates: false },
        taxesWithheld: 0,
      },
      spouse: {
        age: 42,
        province: 'ON',
        income: { employment: 22000, other: 0, capitalGains: 0, eligibleDividends: 0 },
        deductions: {
          rrspContributions: 0,
          rrspDeductionLimit: 0,
          fhsaContributions: 0,
          rppContributions: 0,
          unionDues: 0,
          childCareExpenses: 0,
          numChildrenUnder7: 0,
          numChildren7to16: 0,
          numChildrenDTCEligible: 0,
        },
        credits: { hasDisabilityDTC: true, donations: 0, tuitionFees: 0 },
        benefits: { cwbEligible: false, cwbDisabilityEligible: false, includeBenefitsEstimates: false },
        taxesWithheld: 0,
      },
    };

    const res = calculateOptimizedHouseholdFromItems(req, items);
    expect(res.transferSummary?.disabilityTransferFrom).toBe('spouse');
    expect(res.transferSummary?.disabilityTransferFederalBase).toBeGreaterThan(0);
    expect(res.transferSummary?.disabilityTransferFederalBase).toBeLessThan(taxConfig.federal.disabilityAmount);
    expect(res.transferSummary?.disabilityTransferProvincialBase).toBeGreaterThan(0);
    expect(res.transferSummary?.disabilityTransferProvincialBase).toBeLessThan(taxConfig.provinces.ON.disabilityAmount);
  });

  it('claims unused spousal personal amount on the better-earning spouse return', () => {
    const items: RuleItem[] = [
      mk('1', 'Basic personal amount', 'Federal', 'Non-refundable credit'),
      mk('2', 'Ontario basic personal amount', 'Ontario', 'Non-refundable credit'),
    ];

    const req: CalculateRequest = {
      province: 'ON',
      household: { maritalStatus: 'married', claimant: 'taxpayer' },
      taxpayer: {
        age: 44,
        province: 'ON',
        income: { employment: 90000, other: 0, capitalGains: 0, eligibleDividends: 0 },
        deductions: {
          rrspContributions: 0,
          rrspDeductionLimit: 0,
          fhsaContributions: 0,
          rppContributions: 0,
          unionDues: 0,
          childCareExpenses: 0,
          numChildrenUnder7: 0,
          numChildren7to16: 0,
          numChildrenDTCEligible: 0,
        },
        credits: { hasDisabilityDTC: false, donations: 0, tuitionFees: 0 },
        benefits: { cwbEligible: false, cwbDisabilityEligible: false, includeBenefitsEstimates: false },
        taxesWithheld: 0,
      },
      spouse: {
        age: 41,
        province: 'ON',
        income: { employment: 0, other: 0, capitalGains: 0, eligibleDividends: 0 },
        deductions: {
          rrspContributions: 0,
          rrspDeductionLimit: 0,
          fhsaContributions: 0,
          rppContributions: 0,
          unionDues: 0,
          childCareExpenses: 0,
          numChildrenUnder7: 0,
          numChildren7to16: 0,
          numChildrenDTCEligible: 0,
        },
        credits: { hasDisabilityDTC: false, donations: 0, tuitionFees: 0 },
        benefits: { cwbEligible: false, cwbDisabilityEligible: false, includeBenefitsEstimates: false },
        taxesWithheld: 0,
      },
    };

    const res = calculateOptimizedHouseholdFromItems(req, items);
    expect(res.transferSummary?.personalAmountClaimant).toBe('taxpayer');
    expect(res.transferSummary?.personalAmountFederalCredit).toBeGreaterThan(0);
    expect(res.transferSummary?.personalAmountProvincialCredit).toBeGreaterThan(0);
    expect(
      res.taxpayer.federal.creditsApplied.some((c) => c.name.includes('Spouse or common-law partner amount'))
    ).toBe(true);
    expect(
      res.taxpayer.provincial.creditsApplied.some((c) => c.name.includes('Spouse or common-law partner amount (Ontario'))
    ).toBe(true);
  });
});


describe('refund balancing and ownership', () => {
  function person(employment: number, withholding: number, tuitionFees = 0, donations = 0) {
    return {
      age: 35, province: 'ON' as const, income: { employment, other: 0, capitalGains: 0, eligibleDividends: 0 },
      deductions: { rrspContributions: 0, rrspDeductionLimit: 0, rppContributions: 0, unionDues: 0,
        childCareExpenses: 0, numChildrenUnder7: 0, numChildren7to16: 0, numChildrenDTCEligible: 0 },
      credits: { hasDisabilityDTC: false, tuitionFees, donations },
      benefits: { cwbEligible: false, cwbDisabilityEligible: false, includeBenefitsEstimates: false },
      taxesWithheld: withholding,
    };
  }
  const items = [
    mk('1', 'Basic personal amount', 'Federal', 'Non-refundable credit'),
    mk('2', 'Ontario basic personal amount', 'Ontario', 'Non-refundable credit'),
    mk('3', 'Donations and gifts', 'Federal', 'Non-refundable credit'),
    mk('4', 'Tuition amount', 'Federal', 'Non-refundable credit'),
  ];
  it('assigns a tied donation claim to the spouse with the smaller refund, regardless of starting claimant', () => {
    for (const claimant of ['taxpayer', 'spouse'] as const) {
      const req: CalculateRequest = {
        year: 2025, province: 'ON', household: { maritalStatus: 'married', claimant },
        taxpayer: person(90000, 17000, 0, 1500), spouse: person(90000, 13000),
      };
      const res = calculateOptimizedHouseholdFromItems(req, items);
      expect(res.transferSummary?.donationsClaimant).toBe('spouse');
      expect(res.household.refundOrOwing).toBeCloseTo(res.taxpayer.refundOrOwing + res.spouse!.refundOrOwing, 2);
      for (const p of [res.taxpayer, res.spouse!]) {
        expect(p.refundOrOwing).toBeCloseTo(p.taxesWithheld - p.federal.taxAfterCredits -
          p.provincial.taxAfterCredits - p.acwbReceived + p.refundableCreditsAndBenefitsTotal, 2);
      }
    }
  });
  it('does not transfer tuition when the student already needs at least $5,000 of their current-year tuition', () => {
    const req: CalculateRequest = {
      year: 2025, province: 'ON', household: { maritalStatus: 'married', claimant: 'taxpayer' },
      taxpayer: person(100000, 20000), spouse: person(45000, 6000, 50000),
    };
    const res = calculateOptimizedHouseholdFromItems(req, items);
    expect(res.transferSummary?.tuitionTransferAmount).toBe(0);
  });
});
