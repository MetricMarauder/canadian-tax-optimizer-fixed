import type { CalculateRequest, CalculateResponse } from '@/lib/api/types';

/**
 * Strategies the engine can't put a number on (no input for them), flagged when the inputs
 * suggest they may apply. Kept short and factual; no dollar figures.
 */
export function otherIdeas(req: CalculateRequest, res: CalculateResponse, year: number): string[] {
  const ideas: string[] = [];
  const tp = req.taxpayer;
  const sp = req.household.maritalStatus !== 'single' ? req.spouse : undefined;
  const people = sp ? [tp, sp] : [tp];
  const anyKids = people.some((p) => p.deductions.numChildrenUnder7 + p.deductions.numChildren7to16 > 0);

  ideas.push(
    'Medical expenses (line 33099) are not in this estimator. If you have them, they usually go further on the lower-income spouse\'s return, and you can pick any 12-month period ending in the year.'
  );

  if (people.some((p) => p.age >= 65)) {
    ideas.push(
      'Pension income splitting: at 65+, up to half of eligible pension income (e.g. RRIF or annuity income) can be moved to a spouse on Form T1032. Pension income is not an input here.'
    );
  }

  if (sp) {
    const tpInc = tp.income.employment + tp.income.other;
    const spInc = sp.income.employment + sp.income.other;
    if (Math.abs(tpInc - spInc) > 30000) {
      ideas.push(
        'Spousal RRSP: the higher earner contributes (and deducts) but the money is the lower earner\'s, so retirement withdrawals are taxed at the lower rate. Withdrawals within 3 calendar years of a contribution are taxed back to the contributor.'
      );
    }
  }

  const lowTax = [res.taxpayer, res.spouse].filter(Boolean).some((r) => r!.federal.taxAfterCredits <= 0);
  if (lowTax) {
    ideas.push(
      'Someone in the household owes no federal tax this year. RRSP contributions can be made now and the deduction claimed in a later, higher-income year; a TFSA gives no deduction but withdrawals are never taxed and don\'t affect benefits.'
    );
  }

  if (anyKids) {
    ideas.push(
      'Child benefits (CCB and provincial benefits) are based on family net income and need both spouses\' returns filed on time each year; lowering net income with RRSP or FHSA deductions can raise them (run with --objective cash to count this).'
    );
  }

  if (req.province === 'ON' && !(req.household.rentPaid ?? 0) && !(req.household.propertyTaxPaid ?? 0)) {
    ideas.push('If you rent or pay property tax in Ontario, enter it: the Ontario energy and property tax credit (Trillium benefit) depends on it.');
  }

  if (tp.income.employment > 0 || (sp?.income.employment ?? 0) > 0) {
    ideas.push(
      'Employment expenses (e.g. home office with a signed T2200 from your employer) and moving expenses for a new job 40 km+ closer are deductions this estimator does not model.'
    );
  }

  ideas.push(`Get your actual ${year} RRSP deduction limit and FHSA room from CRA My Account before acting on any of this.`);
  return ideas;
}
