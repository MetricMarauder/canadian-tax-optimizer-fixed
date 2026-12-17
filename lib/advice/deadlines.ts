/** What a step puts money into. */
export type StepKind = 'fhsa' | 'rrsp' | 'lossHarvest';

const DAY = 86_400_000;
const isWeekend = (d: Date) => d.getUTCDay() === 0 || d.getUTCDay() === 6;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const nice = (d: Date) =>
  d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Last day to act for tax year `year`. Ignores statutory holidays. */
export function deadlineFor(kind: StepKind, year: number): { date: Date; text: string } {
  if (kind === 'rrsp') {
    // First 60 days of the next year, moved to the next business day if it lands on a weekend.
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

export function deadlinePassed(kind: StepKind, year: number, today: Date): boolean {
  return iso(today) > iso(deadlineFor(kind, year).date);
}

/** What happens to the money, and what to watch. */
export const WARNINGS: Record<StepKind, string> = {
  rrsp:
    'Still yours, in the RRSP. Tax is deferred, not cancelled: withdrawals are taxed as income later. If your rate is low this year, you can contribute now and claim the deduction in a higher-income year.',
  fhsa:
    'Still yours, in the FHSA. Withdrawals for a qualifying first home are tax-free; if you never buy, it can move to an RRSP tax-free. Open the account before contributing: room starts the year you open it.',
  lossHarvest:
    'No new money needed. Superficial loss rule: if you or your spouse buy the same investment back within 30 days before or after the sale, the loss is denied. Only losses in non-registered accounts count. Sell by the trade date shown so it settles by Dec 31; confirm cut-offs with your broker.',
};
