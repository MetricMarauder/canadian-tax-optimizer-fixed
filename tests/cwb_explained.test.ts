import { describe, it, expect } from 'vitest';
import { calculate } from '@/lib/api/calculate';

type Opts = { age?: number; employment?: number; cwbEligible?: boolean; acwbReceived?: number; hasDisabilityDTC?: boolean; cwbDisabilityEligible?: boolean };

const person = (o: Opts = {}) => ({
  age: o.age ?? 30,
  province: 'ON' as const,
  income: { employment: o.employment ?? 15000, other: 0, capitalGains: 0, eligibleDividends: 0 },
  deductions: {
    rrspContributions: 0,
    rrspDeductionLimit: 0,
    rppContributions: 0,
    unionDues: 0,
    childCareExpenses: 0,
    numChildrenUnder7: 0,
    numChildren7to16: 0,
    numChildrenDTCEligible: 0,
  },
  credits: { hasDisabilityDTC: o.hasDisabilityDTC ?? false, donations: 0, tuitionFees: 0 },
  benefits: {
    cwbEligible: o.cwbEligible ?? true,
    cwbDisabilityEligible: o.cwbDisabilityEligible ?? false,
    includeBenefitsEstimates: false,
    acwbReceived: o.acwbReceived ?? 0,
  },
  taxesWithheld: 0,
});

const single = (o: Opts = {}) =>
  calculate({ year: 2025, province: 'ON', household: { maritalStatus: 'single', claimant: 'taxpayer' }, taxpayer: person(o) } as any);

describe('Canada Workers Benefit is always explained', () => {
  it('shows the amount and how it was worked out when paid', () => {
    const r = single({ employment: 15000 }).taxpayer;
    expect(r.cwb.amount).toBe(1633);
    expect(r.cwb.reason).toContain('$15,000 of working income');
  });

  it('matches the CRA phase-out for a single person', () => {
    // 1,633 − 15% × (adjusted net income − 26,855); net income is employment minus the enhanced CPP deduction.
    const res = single({ employment: 32000 }).taxpayer;
    const ani = 32000 - res.payroll.cppEnhancedDeduction;
    expect(res.cwb.amount).toBeCloseTo(1633 - 0.15 * (ani - 26855), 0);
  });

  it('says why when income is too high', () => {
    const r = single({ employment: 40000 }).taxpayer;
    expect(r.cwb.amount).toBe(0);
    expect(r.cwb.reason).toMatch(/above the \$37,742 limit for a single person/);
  });

  it('says why when working income is too low', () => {
    const r = single({ employment: 2500 }).taxpayer;
    expect(r.cwb.amount).toBe(0);
    expect(r.cwb.reason).toContain('more than $3,000 of working income');
  });

  it('says why when too young', () => {
    const r = single({ age: 18 }).taxpayer;
    expect(r.cwb.amount).toBe(0);
    expect(r.cwb.reason).toContain('19 or older');
  });

  it('says why when the box is off', () => {
    const r = single({ cwbEligible: false }).taxpayer;
    expect(r.cwb.amount).toBe(0);
    expect(r.cwb.reason).toContain('box is off');
  });

  it('says which spouse claims it for a couple', () => {
    const res = calculate({
      year: 2025,
      province: 'ON',
      household: { maritalStatus: 'married', claimant: 'taxpayer' },
      taxpayer: person({ employment: 20000 }),
      spouse: person({ employment: 10000 }),
    } as any);
    const claims = [res.taxpayer, res.spouse!].filter((p) => p.cwb.amount > 0);
    const other = [res.taxpayer, res.spouse!].find((p) => p.cwb.amount === 0)!;
    expect(claims).toHaveLength(1);
    expect(claims[0].cwb.amount).toBe(2813);
    expect(other.cwb.reason).toContain('spouse’s return');
  });

  it('gives the income limit, not the spouse, when neither partner gets it', () => {
    const res = calculate({
      year: 2025,
      province: 'ON',
      household: { maritalStatus: 'married', claimant: 'taxpayer' },
      taxpayer: person({ employment: 25000 }),
      spouse: person({ employment: 45000 }),
    } as any);
    for (const p of [res.taxpayer, res.spouse!]) {
      expect(p.cwb.amount).toBe(0);
      expect(p.cwb.reason).not.toContain('spouse’s return');
      expect(p.cwb.reason).toContain('$49,393 limit for a family');
    }
  });
});

describe('Advance CWB payments', () => {
  it('are taken back from the refund on line 41500', () => {
    const without = single({ employment: 15000 }).taxpayer;
    const withAdvance = single({ employment: 15000, acwbReceived: 800 }).taxpayer;
    expect(withAdvance.acwbReceived).toBe(800);
    expect(withAdvance.cwb.amount).toBe(without.cwb.amount);
    expect(withAdvance.refundOrOwing).toBeCloseTo(without.refundOrOwing - 800, 2);
    const row = withAdvance.explanation.find((e) => /advanced canada workers benefit/i.test(e.name));
    expect(row?.applied).toBe(true);
    expect(row?.amountApplied).toBe(800);
  });

  it('default to none', () => {
    expect(single().taxpayer.acwbReceived).toBe(0);
  });
});


describe('2025 general Schedule 6, line by line', () => {
  const household = (a: ReturnType<typeof person>, b: ReturnType<typeof person>) => calculate({
    year: 2025, province: 'ON', household: { maritalStatus: 'married', claimant: 'taxpayer', savingsBudget: 0 },
    taxpayer: a, spouse: b,
  });
  const sum = (r: ReturnType<typeof household>) => r.taxpayer.cwb.amount + r.spouse!.cwb.amount;
  it('uses the secondary earner exemption before the 15% family phaseout', () => {
    const r = household(person({ employment: 30000 }), person({ employment: 20000 }));
    const net = 50000 - r.taxpayer.payroll.cppEnhancedDeduction - r.spouse!.payroll.cppEnhancedDeduction;
    const expected = 2813 - Math.max(0, net - 16386 - 30639) * .15;
    expect(sum(r)).toBeCloseTo(expected, 2);
    expect(r.taxpayer.cwb.reason).toContain('secondary-earner exemption $16,386');
  });
  it('caps the exemption at the lower working earner’s net income after RRSP', () => {
    const a = person({ employment: 35000 });
    const b = person({ employment: 10000 });
    b.deductions.rrspContributions = 9000;
    b.deductions.rrspDeductionLimit = 9000;
    const r = household(a,b);
    const aNet = 35000 - r.taxpayer.payroll.cppEnhancedDeduction;
    expect(sum(r)).toBeCloseTo(2813 - (aNet - 30639) * .15, 2);
    expect(r.taxpayer.cwb.reason).toContain('exemption $935');
  });
  it('uses the family rate for a single parent', () => {
    const a = person({ employment: 18000 });
    a.deductions.numChildrenUnder7 = 1;
    const r = calculate({ year: 2025, province: 'ON', household: { maritalStatus: 'single' }, taxpayer: a });
    expect(r.taxpayer.cwb.amount).toBe(2813);
  });
  it('calculates each disability supplement on its own working income', () => {
    const r = household(person({ employment: 1000, hasDisabilityDTC: true, cwbDisabilityEligible: true }),
      person({ employment: 25000, hasDisabilityDTC: true, cwbDisabilityEligible: true }));
    expect(r.taxpayer.cwb.amount).toBeLessThanOrEqual(2813);
    expect(sum(r)).toBeCloseTo(2813 + 843, 2);
  });
  it('pays both eligible spouses their own disability supplement', () => {
    const r = household(person({ employment: 20000, hasDisabilityDTC: true, cwbDisabilityEligible: true }),
      person({ employment: 10000, hasDisabilityDTC: true, cwbDisabilityEligible: true }));
    expect(sum(r)).toBe(2813 + 843 * 2);
    expect(Math.min(r.taxpayer.cwb.amount, r.spouse!.cwb.amount)).toBe(843);
  });
  it('caps line 41500 at line 45300 even if the RC210 is higher', () => {
    expect(single({ employment: 40000, acwbReceived: 800 }).taxpayer.acwbReceived).toBe(0);
    expect(single({ employment: 15000, acwbReceived: 2000 }).taxpayer.acwbReceived).toBe(1633);
  });
  it('allocates both basic RC210 amounts to the family basic claimant', () => {
    const r = household(person({ employment: 20000, acwbReceived: 500 }),person({ employment: 10000, acwbReceived: 400 }));
    expect(r.taxpayer.acwbReceived + r.spouse!.acwbReceived).toBe(900);
    expect([r.taxpayer, r.spouse!].find(x => x.cwb.amount > 0)?.acwbReceived).toBe(900);
  });
  it('uses only the eligible spouse column when the other is excluded', () => {
    const a = person({ employment: 20000 });
    const b = { ...person({ employment: 50000 }), benefits: { ...person().benefits, cwbDetails: { excluded: true } } };
    const r = household(a, b);
    expect(r.taxpayer.cwb.amount).toBe(1633);
    expect(r.spouse!.cwb.amount).toBe(0);
  });
  it('adds qualifying other working income and subtracts UCCB/RDSP from AFNI', () => {
    const a = person({ employment: 5000 });
    a.income.other = 5000;
    const r = calculate({ year: 2025, province: 'ON', household: { maritalStatus: 'single' },
      taxpayer: { ...a, benefits: { ...a.benefits, cwbDetails: { additionalWorkingIncome: 4000, uccbRdspIncome: 1000 } } } });
    expect(r.taxpayer.cwb.amount).toBe(1620);
    expect(r.taxpayer.cwb.reason).toContain('$9,000 of working income');
  });
});
