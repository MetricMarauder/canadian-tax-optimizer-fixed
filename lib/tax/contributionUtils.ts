import type { CalculateResponse } from '@/lib/api/types';
import { round2 } from '@/lib/tax/income';

export const FHSA_ANNUAL_LIMIT = 8000;
export function householdCash(res: CalculateResponse): number {
  return res.household.refundOrOwing + res.household.benefitsPaidSeparatelyTotal;
}
export function refundGap(res: CalculateResponse): number {
  return res.spouse ? round2(Math.abs(res.taxpayer.refundOrOwing - res.spouse.refundOrOwing)) : 0;
}
/** Signed refund first, individual refund balance second, separate benefits third. */
export function compareRefunds(a: CalculateResponse, b: CalculateResponse): number {
  return round2(b.household.refundOrOwing - a.household.refundOrOwing) ||
    round2(refundGap(a) - refundGap(b)) ||
    round2(b.household.benefitsPaidSeparatelyTotal - a.household.benefitsPaidSeparatelyTotal);
}
