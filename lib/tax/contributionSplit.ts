import type { CalculateRequest, CalculateResponse, ContributionSplit } from '@/lib/api/types';
import type { RuleItem } from '@/lib/rules/types';
import { adviseContributions } from '@/lib/tax/contributionAdvice';

export { FHSA_ANNUAL_LIMIT, householdCash } from '@/lib/tax/contributionUtils';

/** Project the recommended NEW contributions; existing receipts stay with their owners. */
export function optimizeContributionSplit(
  req: CalculateRequest,
  items: RuleItem[],
  base?: CalculateResponse
): ContributionSplit | undefined {
  if (!req.spouse || req.household.maritalStatus === 'single') return undefined;
  return adviseContributions(req, items, base).projection;
}
