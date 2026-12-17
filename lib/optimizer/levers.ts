import type { CalculateRequest, PersonInput } from '@/lib/api/types';
import { FHSA_ANNUAL_LIMIT } from '@/lib/tax/contributionSplit';
import type { Lever, OptimizerOptions, Person } from '@/lib/optimizer/types';

/** Donation amount used to show the payback rate when donations aren't in the plan. */
export const DONATION_PROFILE_AMOUNT = 2000;

function personOf(req: CalculateRequest, who: Person): PersonInput {
  return who === 'taxpayer' ? req.taxpayer : (req.spouse as PersonInput);
}

const fmt = (n: number) => `$${Math.round(n).toLocaleString('en-CA')}`;

/**
 * The decision variables. Each lever maps an amount of money to a change in the tax-form
 * inputs; the tax engine does the rest.
 */
export function buildLevers(req: CalculateRequest, opts: OptimizerOptions): { levers: Lever[]; notes: string[] } {
  const levers: Lever[] = [];
  const notes: string[] = [];
  const people: Person[] =
    req.spouse && req.household.maritalStatus !== 'single' ? ['taxpayer', 'spouse'] : ['taxpayer'];

  for (const who of people) {
    const p = personOf(req, who);
    const name = who === 'taxpayer' ? 'you' : 'your spouse';
    const extra = opts[who] ?? {};

    // RRSP: room left under the deduction limit from the Notice of Assessment.
    const limit = p.deductions.rrspDeductionLimit;
    const rrspRoom = Math.max(0, limit - p.deductions.rrspContributions);
    if (limit <= 0) {
      notes.push(
        `No RRSP deduction limit entered for ${name}, so RRSP contributions weren't modelled. It's on the latest Notice of Assessment or in CRA My Account.`
      );
    } else if (rrspRoom > 0) {
      levers.push({
        id: `rrsp:${who}`,
        kind: 'rrsp',
        person: who,
        label: `RRSP contribution (${name})`,
        cap: rrspRoom,
        outlayPerDollar: 1,
        moneyFate: 'kept-tax-deferred',
        apply: (r, amt) => {
          personOf(r, who).deductions.rrspContributions += amt;
        },
      });
    }

    // FHSA: only if the person says they're eligible.
    if (extra.fhsaEligible) {
      const room = Math.max(0, (extra.fhsaRoom ?? FHSA_ANNUAL_LIMIT) - (p.deductions.fhsaContributions ?? 0));
      if (room > 0) {
        levers.push({
          id: `fhsa:${who}`,
          kind: 'fhsa',
          person: who,
          label: `FHSA contribution (${name})`,
          cap: room,
          outlayPerDollar: 1,
          moneyFate: 'kept-home-account',
          apply: (r, amt) => {
            const d = personOf(r, who).deductions;
            d.fhsaContributions = (d.fhsaContributions ?? 0) + amt;
          },
        });
      }
    }

    // Tax-loss harvesting: realized losses offset this year's capital gains. No new cash.
    const losses = Math.max(0, extra.unrealizedCapitalLosses ?? 0);
    const gains = Math.max(0, p.income.capitalGains);
    if (losses > 0 && gains > 0) {
      levers.push({
        id: `loss:${who}`,
        kind: 'lossHarvest',
        person: who,
        label: `Sell investments at a loss to offset gains (${name})`,
        cap: Math.min(losses, gains),
        outlayPerDollar: 0,
        moneyFate: 'no-outlay',
        apply: (r, amt) => {
          const inc = personOf(r, who).income;
          inc.capitalGains = Math.max(0, inc.capitalGains - amt);
        },
      });
    } else if (losses > 0) {
      notes.push(`${name === 'you' ? 'You have' : 'Your spouse has'} no capital gains entered, so realizing losses wouldn't change this year's refund (net capital losses carry back 3 years or forward indefinitely).`);
    }
  }

  // Donations: the household optimizer already pools them on whichever spouse benefits most,
  // so one lever on the taxpayer is enough.
  const maxDonation = Math.max(0, opts.maxDonation ?? 0);
  levers.push({
    id: 'donation',
    kind: 'donation',
    person: 'taxpayer',
    label: 'Charitable donations (household)',
    cap: maxDonation > 0 ? maxDonation : DONATION_PROFILE_AMOUNT,
    outlayPerDollar: 1,
    moneyFate: 'given-away',
    profileOnly: maxDonation <= 0,
    apply: (r, amt) => {
      r.taxpayer.credits.donations += amt;
    },
  });

  for (const l of levers) {
    if (l.kind !== 'donation') notes.push(`${l.label}: up to ${fmt(l.cap)} available.`);
  }
  return { levers, notes };
}

/** Applies a plan to a copy of the request. */
export function applyPlan(base: CalculateRequest, levers: Lever[], plan: Record<string, number>): CalculateRequest {
  const req = structuredClone(base);
  for (const l of levers) {
    const amt = plan[l.id] ?? 0;
    if (amt > 0) l.apply(req, amt);
  }
  return req;
}

// ---------- Deadlines ----------

const DAY = 86_400_000;
const isWeekend = (d: Date) => d.getUTCDay() === 0 || d.getUTCDay() === 6;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const nice = (d: Date) =>
  d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Last date to act for each lever kind, for tax year `year`. Ignores statutory holidays. */
export function deadlineFor(kind: Lever['kind'], year: number): { date: Date; text: string } {
  if (kind === 'rrsp') {
    // First 60 days of the next year; moved to the next business day if it lands on a weekend.
    let d = new Date(Date.UTC(year + 1, 0, 1) + 59 * DAY);
    while (isWeekend(d)) d = new Date(d.getTime() + DAY);
    return { date: d, text: nice(d) };
  }
  const dec31 = new Date(Date.UTC(year, 11, 31));
  if (kind === 'lossHarvest') {
    // Trades settle one business day later (T+1) and must settle in the year.
    let settle = dec31;
    while (isWeekend(settle)) settle = new Date(settle.getTime() - DAY);
    let trade = new Date(settle.getTime() - DAY);
    while (isWeekend(trade)) trade = new Date(trade.getTime() - DAY);
    return { date: trade, text: `${nice(trade)} (trade date)` };
  }
  return { date: dec31, text: nice(dec31) };
}

export function deadlinePassed(kind: Lever['kind'], year: number, today: Date): boolean {
  const { date } = deadlineFor(kind, year);
  return iso(today) > iso(date);
}

export const CAVEATS: Record<Lever['kind'], string> = {
  rrsp:
    'Tax is deferred, not cancelled: withdrawals are taxed as income later (ideally at a lower rate in retirement). If your rate is low this year, you can contribute now and save the deduction for a higher-income year.',
  fhsa:
    'Withdrawals for a qualifying first home are tax-free. If you never buy, you can move it to an RRSP tax-free or withdraw it as taxable income. You must open the account before contributing; room starts the year you open it.',
  donation:
    'This money is gone. A donation only makes sense if you wanted to give anyway; the credit returns less than a dollar for every dollar given. Keep official receipts from a registered charity.',
  lossHarvest:
    "Superficial loss rule: if you or your spouse buy the same investment back within 30 days before or after the sale, the loss is denied. Only losses in non-registered accounts count. The trade must settle by Dec 31 (T+1), so sell by the trade date shown; confirm cut-offs with your broker.",
};
