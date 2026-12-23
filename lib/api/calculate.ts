import { ZodError } from 'zod';
import type { CalculateRequest, CalculateResponse, ContributionAdvice, ContributionSplit } from '@/lib/api/types';
import { CalculateRequestSchema } from '@/lib/api/schema';
import { calculateOptimizedHouseholdFromItems } from '@/lib/tax/household';
import { optimizeContributionSplit } from '@/lib/tax/contributionSplit';
import { adviseContributions } from '@/lib/tax/contributionAdvice';
import { cwbRrspOpportunity } from '@/lib/tax/cwbRrspOpportunity';
import { RULE_ITEMS } from '@/lib/rules/catalog';

/** Validates and normalizes a calculate request (throws a readable error if invalid). */
export function parseCalculateRequest(input: unknown): CalculateRequest {
  try {
    const parsed = CalculateRequestSchema.parse(input);
    // The household's province applies to both returns (residence on December 31).
    return {
      ...parsed,
      taxpayer: { ...parsed.taxpayer, province: parsed.province },
      spouse: parsed.spouse ? { ...parsed.spouse, province: parsed.province } : undefined,
    };
  } catch (e) {
    if (e instanceof ZodError) {
      const msg = e.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
      throw new Error(`Invalid input: ${msg}`);
    }
    throw e;
  }
}

/**
 * Validates a request and runs the household calculation. Runs entirely in the
 * browser, so no income data is sent to a server.
 */
export function calculate(input: unknown): CalculateResponse {
  const req = parseCalculateRequest(input);
  const result = calculateOptimizedHouseholdFromItems(req, RULE_ITEMS);
  return { ...result, cwbRrspOpportunity: cwbRrspOpportunity(req, result, RULE_ITEMS) };
}

/**
 * Projected refund and allocation after additional household RRSP and FHSA contributions, or undefined for a
 * single filer. Uses the same contribution advice calculation as the page.
 */
export function calculateContributionSplit(input: unknown): ContributionSplit | undefined {
  return optimizeContributionSplit(parseCalculateRequest(input), RULE_ITEMS);
}

/**
 * How much more to put in an FHSA or RRSP this year and who should deduct it, for single filers
 * and couples. Reruns the household calculation many times, so the page runs it in a Web Worker.
 */
export function calculateContributionAdvice(input: unknown): ContributionAdvice {
  return adviseContributions(parseCalculateRequest(input), RULE_ITEMS);
}

