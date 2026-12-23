import { describe, expect, it } from 'vitest';
import { calculate } from '@/lib/api/calculate';

const p = (employment: number, limit = 10000, acwbReceived = 0) => ({
  age: 35, income: { employment }, deductions: { rrspDeductionLimit: limit },
  credits: {}, benefits: { cwbEligible: true, includeBenefitsEstimates: false, acwbReceived }
});
const single = (employment: number, limit = 10000, advance = 0, province = 'ON') => calculate({
  year: 2025, province, household: { maritalStatus: 'single', savingsBudget: 0 },
  taxpayer: p(employment, limit, advance)
});
const couple = (a: ReturnType<typeof p>, b: ReturnType<typeof p>) => calculate({
  year: 2025, province: 'ON', household: { maritalStatus: 'married', savingsBudget: 0 },
  taxpayer: a, spouse: b
});

describe('CWB filing payment and RRSP threshold', () => {
  it('separates full entitlement, actual RC210, and net at filing', () => {
    const { taxpayer } = single(18000, 10000, 700);
    expect(taxpayer.cwb).toMatchObject({ amount: 1633, basicAmount: 1633, disabilityAmount: 0, advanceReported: 700, advanceApplied: 700, netAtFiling: 933 });
    expect(taxpayer.refundOrOwing).toBeCloseTo(single(18000).taxpayer.refundOrOwing - 700, 2);
    expect(single(18000,10000,2000).taxpayer.cwb).toMatchObject({ amount: 1633, advanceReported: 2000, advanceApplied: 1633, netAtFiling: 0 });
  });
  it('never automatically subtracts 50% of the current entitlement', () => {
    expect(single(18000).taxpayer.cwb).toMatchObject({ amount: 1633, advanceReported: 0, advanceApplied: 0, netAtFiling: 1633 });
  });
  it('finds a near-threshold opportunity without modifying the $0 budget baseline', () => {
    const r = single(39000);
    const o = r.cwbRrspOpportunity!;
    expect(r.taxpayer.cwb.amount).toBe(0);
    expect(o.minimumRrsp).toBe(904);
    expect(o.modeledRrsp).toBe(3000);
    expect(o.annualCwb).toBeCloseTo(314.50, 2);
    expect(o.netCwbAtFiling).toBe(o.annualCwb);
    expect(r.taxpayer.deductionsApplied.some(d => /RRSP/i.test(d.name) && d.amount > 0)).toBe(false);
  });
  it('does not show if out of reach, already entitled, or confirmed room is insufficient', () => {
    expect(single(50000).cwbRrspOpportunity).toBeUndefined();
    expect(single(18000).cwbRrspOpportunity).toBeUndefined();
    expect(single(39000, 500).cwbRrspOpportunity).toBeUndefined();
  });
  it('marks missing CRA RRSP room as unconfirmed and reports only net filing payment after advances', () => {
    const r = single(39000, 0, 500);
    expect(r.cwbRrspOpportunity).toMatchObject({ roomUnconfirmed: true, netCwbAtFiling: 0 });
  });
  it('does not mistake the lower earner’s fully exempt net income for an effective RRSP deduction', () => {
    const r = couple(p(51000, 0), p(10000, 3000));
    expect(r.taxpayer.cwb.amount + r.spouse!.cwb.amount).toBe(0);
    expect(r.cwbRrspOpportunity).toMatchObject({ taxpayerRrsp: 3000, spouseRrsp: 0, roomUnconfirmed: true });
    const noRoom = couple({...p(51000, 1000), deductions: { rrspDeductionLimit: 1000, rrspContributions: 1000 }} as any, p(10000, 3000));
    expect(noRoom.cwbRrspOpportunity).toBeUndefined();
  });
  it('applies the distinct 2025 provincial Schedule 6 rates', () => {
    expect(single(15000,10000,0,'AB').taxpayer.cwb.amount).toBe(1750);
    expect(single(15000,10000,0,'NU').taxpayer.cwb.amount).toBe(1260);
    // Quebec single: cap 3812.06, income 15000 less enhanced QPP 115, then 20% above 14170.05.
    const r = single(15000,10000,0,'QC').taxpayer;
    const expected = 3812.06 - (15000 - r.payroll.cppEnhancedDeduction - 14170.05) * .20;
    expect(r.cwb.amount).toBeCloseTo(expected, 2);
  });
  it('explains a partial $215 family entitlement rather than displaying the maximum', () => {
    const a = { ...p(40000), deductions: { rrspDeductionLimit: 10000, rrspContributions: 75 } };
    const r = couple(a, p(25000));
    const winner = [r.taxpayer, r.spouse!].find(x => x.cwb.basicAmount > 0)!;
    expect(winner.cwb.amount).toBe(215);
    for (const value of ['$16,740 (line 20)', '$2,813 (line 21)', '$2,813 (line 22)', '$17,320 (lines 23–25)']) {
      expect(winner.cwb.reason).toContain(value);
    }
    expect(winner.cwb.reason).toContain('line 27');
    expect(winner.cwb.reason).toContain('$2,598');
  });
  it('places the basic credit with the sole eligible DTC claimant', () => {
    const a = p(20000);
    const b = { ...p(10000), credits: { hasDisabilityDTC: true }, benefits: { ...p(10000).benefits, cwbDisabilityEligible: true } };
    const r = couple(a,b);
    expect(r.transferSummary?.cwbClaimant).toBe('spouse');
    expect(r.spouse?.cwb.basicAmount).toBe(2813);
    expect(r.spouse?.cwb.disabilityAmount).toBe(843);
  });
});
