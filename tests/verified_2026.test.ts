import { describe, expect, it } from 'vitest';
import { calculate } from '@/lib/api/calculate';
import { getConfig } from '@/lib/tax/config';

function run(province: 'ON' | 'QC', employment: number, children = 0) {
  return calculate({
    year: 2026,
    province,
    household: { maritalStatus: 'single' },
    taxpayer: {
      age: 35,
      income: { employment },
      deductions: { numChildrenUnder7: children },
      credits: {},
      benefits: { cwbEligible: province === 'ON', includeBenefitsEstimates: true },
      taxesWithheld: 1500,
    },
  });
}

describe('published figures used for the 2026 return', () => {
  it('uses the standard 2026 CWB and the July 2027 CGEB without a second uplift', () => {
    const result = run('ON', 25_000);
    expect(result.taxpayer.cwb?.amount).toBe(1665);
    expect(result.taxpayer.benefitsPaidSeparately).toContainEqual(
      expect.objectContaining({ name: 'GST/HST credit', amount: 697 }),
    );
    expect(result.household.refundOrOwing).toBe(2127.47);
  });

  it('uses published child benefits and pays the Quebec single-parent supplement once', () => {
    const result = run('QC', 30_000, 2);
    expect(result.taxpayer.benefitsPaidSeparately).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'GST/HST credit', amount: 1394 }),
      expect.objectContaining({ name: 'Canada child benefit (CCB)', amount: 16_738 }),
      expect.objectContaining({ name: 'Quebec solidarity tax credit', amount: 1469 }),
      expect.objectContaining({ name: 'Quebec family allowance', amount: 7441 }),
    ]));
  });

  it('includes the full CGEB single-parent supplement below the single-adult phase-in threshold', () => {
    expect(run('ON', 10_000, 1).taxpayer.benefitsPaidSeparately).toContainEqual(
      expect.objectContaining({ name: 'GST/HST credit', amount: 1154 }),
    );
  });

  it('uses the published CCB reduction above the second threshold', () => {
    const result = run('ON', 100_000, 1);
    const taxable = result.taxpayer.federal.taxableIncome;
    expect(taxable).toBeGreaterThan(85_001);
    expect(result.taxpayer.benefitsPaidSeparately).toContainEqual(
      expect.objectContaining({
        name: 'Canada child benefit (CCB)',
        amount: Math.round((8369 - 3204 - (taxable - 85_001) * 0.032) * 100) / 100,
      }),
    );
  });

  it('keeps the published B.C. renter threshold and uses the annual P.E.I. bracket', () => {
    const { provinces } = getConfig(2026);
    expect(provinces.BC.benefits.find((b) => b.id === 'bc_renter')?.threshold).toBe(66_189);
    expect(provinces.PE.brackets.slice(-3)).toEqual([
      { upTo: 142_520, rate: 0.1762 },
      { upTo: 200_000, rate: 0.19 },
      { upTo: null, rate: 0.2 },
    ]);
  });
});
