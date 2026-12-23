import { describe, it, expect } from 'vitest';
import { calculate, calculateContributionAdvice } from '@/lib/api/calculate';
import { householdCash } from '@/lib/tax/contributionSplit';

type P = { age?: number; employment?: number; withheld?: number; fhsaEligible?: boolean; rrsp?: number; rrspLimit?: number; donations?: number };

const person = (o: P = {}) => ({
  age: o.age ?? 35,
  income: { employment: o.employment ?? 80000 },
  deductions: { fhsaEligible: o.fhsaEligible ?? false, rrspContributions: o.rrsp ?? 0, rrspDeductionLimit: o.rrspLimit ?? 0 },
  credits: { donations: o.donations ?? 0 },
  benefits: { cwbEligible: true },
  taxesWithheld: o.withheld ?? 15000,
});

const single = (o: P = {}, savingsBudget: number | undefined = undefined) => ({
  year: 2025,
  province: 'ON',
  household: { maritalStatus: 'single', savingsBudget },
  taxpayer: person(o),
});

function applySuggestions(req: any, advice: ReturnType<typeof calculateContributionAdvice>) {
  const next = JSON.parse(JSON.stringify(req));
  for (const s of advice.suggestions) {
    const p = s.who === 'taxpayer' ? next.taxpayer : next.spouse;
    p.deductions.rrspContributions = (p.deductions.rrspContributions ?? 0) + s.rrsp;
    p.deductions.fhsaContributions = (p.deductions.fhsaContributions ?? 0) + s.fhsa;
  }
  return next;
}

describe('RRSP and FHSA suggestions', () => {
  it('run for a single filer and use estimated RRSP room', () => {
    const a = calculateContributionAdvice(single());
    // 18% of $80,000.
    expect(a.room[0].rrsp).toBe(14400);
    expect(a.room[0].rrspEstimated).toBe(true);
    expect(a.suggestions).toEqual([{ who: 'taxpayer', fhsa: 0, rrsp: 14400 }]);
    expect(a.totalGain).toBeGreaterThan(14400 * 0.29);
    expect(a.notes.some((n) => n.includes('notice of assessment'))).toBe(true);
  });

  it('report a gain that matches the calculator', () => {
    const req = single();
    const a = calculateContributionAdvice(req);
    const gain = householdCash(calculate(applySuggestions(req, a))) - householdCash(calculate(req));
    expect(a.totalGain).toBeCloseTo(gain, 1);
  });

  it('fill the FHSA before the RRSP', () => {
    const a = calculateContributionAdvice(single({ fhsaEligible: true }, 6000));
    expect(a.suggestions[0].fhsa).toBe(6000);
    expect(a.suggestions[0].rrsp).toBe(0);
    expect(a.stoppedBy).toBe('budget');
  });

  it('use the RRSP deduction limit when entered', () => {
    const a = calculateContributionAdvice(single({ rrsp: 4000, rrspLimit: 10000 }));
    expect(a.room[0].rrsp).toBe(6000);
    expect(a.room[0].rrspEstimated).toBe(false);
    expect(a.totalAmount).toBeLessThanOrEqual(6000);
  });

  it('stop once a dollar saves less than the lowest tax rate', () => {
    const a = calculateContributionAdvice(single({ employment: 20000, withheld: 1500 }));
    for (const t of a.tiers) expect(t.rate).toBeGreaterThanOrEqual(a.lowestRate - 0.005);
    if (a.totalAmount < a.room[0].rrsp) expect(a.stoppedBy).toBe('rate');
  });

  it('split between spouses and match the calculator for a couple', () => {
    const req = {
      year: 2025,
      province: 'ON',
      household: { maritalStatus: 'married' },
      taxpayer: person({ employment: 25000, withheld: 2500 }),
      spouse: person({ employment: 45000, withheld: 6000 }),
    };
    const a = calculateContributionAdvice(req);
    expect(a.room.map((r) => r.rrsp)).toEqual([4500, 8100]);
    expect(a.suggestions.length).toBeGreaterThan(0);
    const gain = householdCash(calculate(applySuggestions(req, a))) - householdCash(calculate(req));
    expect(a.totalGain).toBeCloseTo(gain, 1);
  });

  it('mention donations only once the room is used', () => {
    const withBudget = calculateContributionAdvice(single({ donations: 500 }, 3000));
    expect(withBudget.donationNote).toBeUndefined();
    const full = calculateContributionAdvice(single({ donations: 500 }));
    expect(full.totalAmount).toBe(14400);
    expect(full.donationNote).toContain('Donations you already made');
  });
});


it('compares opposite and finer-grained contribution paths without sacrificing household refund', () => {
  const req = {
    year: 2026, province: 'ON', household: { maritalStatus: 'married', savingsBudget: 4000 },
    taxpayer: person({ employment: 100000, withheld: 20000, rrspLimit: 10000 }),
    spouse: person({ employment: 100000, withheld: 20000, rrspLimit: 10000 }),
  };
  const advice = calculateContributionAdvice(req);
  const result = calculate(applySuggestions(req, advice));
  const allOnSpouse = calculate({ ...req, spouse: person({ employment: 100000, withheld: 20000, rrspLimit: 10000, rrsp: 4000 }) });
  const allOnTaxpayer = calculate({ ...req, taxpayer: person({ employment: 100000, withheld: 20000, rrspLimit: 10000, rrsp: 4000 }) });
  expect(result.household.refundOrOwing).toBeGreaterThanOrEqual(Math.max(allOnSpouse.household.refundOrOwing, allOnTaxpayer.household.refundOrOwing));
  expect(advice.totalAmount).toBe(4000);
  expect(Math.abs(result.taxpayer.refundOrOwing - result.spouse!.refundOrOwing)).toBeLessThan(2);
}, 30000);
