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
      expect(p.cwb.reason).toContain('$49,392 limit for a family');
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
