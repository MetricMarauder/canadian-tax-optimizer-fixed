# Contribution plan (command line)

The website suggests how much more to put in an FHSA or RRSP and who should deduct it
(`lib/tax/contributionAdvice.ts`). The command-line tools run that same advice and add:

- **Selling at a loss**: realizing capital losses in non-registered accounts to offset this year's
  capital gains. It needs no cash, so it's done first.
- **For every step**: the deadline, what happens to the money and what to watch, and what the step
  costs after the refund and benefits come back.
- **Batch tools**: `scenarios` (your own what-ifs side by side) and `library` (a grid of household
  types, incomes, provinces and budgets).

```bash
npm run optimize -- examples/plan-single.json
npm run optimize -- examples/plan-couple.json
npm run optimize -- my-return.json --budget 10000
npm run optimize -- my-return.json --json > result.json
```

## Input

A normal `calculate()` request (see `lib/api/schema.ts`), the same fields as the web form:

| Field | Meaning |
|---|---|
| `household.savingsBudget` | Most new cash to put in RRSPs and FHSAs. Explicit 0 = no new contributions; omit for unlimited planning. CLI `--budget 0` retains the legacy unlimited convention. |
| `deductions.rrspDeductionLimit` | RRSP room. If 0, it's estimated at 18% of employment income (with a note). |
| `deductions.fhsaEligible` | Has an FHSA or can open one. FHSA room assumes this year's $8,000. |

plus an optional `plan` block for what the form doesn't collect:

```json
"plan": { "unrealizedCapitalLosses": { "taxpayer": 4000, "spouse": 0 } }
```

## How it decides

1. **Selling at a loss**, per person, when they have both losses and gains: the amount (up to the
   smaller of the two) that brings back the most refund plus benefits, found by a scan and a finer
   search.
2. **FHSA and RRSP**: `adviseContributions`, exactly as on the website. For couples it compares
   both spouse orders and a finer-grained refund-first path to establish a contribution amount, then scans the full feasible allocation interval for that amount, including boundaries and refund crossings. Within a person the FHSA goes first.
   Each candidate respects the room, budget and minimum marginal cash-back rate policy. The winner
   has the largest combined signed refund; the refund gap and separately paid benefits are
   tie-breakers, in that order.
3. **Donations** are never suggested as a way to save tax; a note mentions them once all room is used.

Back-to-back advice tiers for the same person and account are shown as one step (`advice.tiers` in
the `--json` output keeps the detail). When a tier holds both FHSA and RRSP money, its cash back is
split between them by amount: it's one deduction at one rate.

## Output

- **Steps**, in the order chosen: amount, what comes back (refund plus benefits paid separately),
  cents per dollar, **cost after refund** (cash in minus what comes back; negative means you come
  out ahead), and the **deadline** (`PASSED` once it's gone):
  - FHSA: December 31 of the tax year.
  - RRSP: the 60th day of the next year, moved to Monday if it falls on a weekend.
  - Selling at a loss: the trade date, one business day before the last business day of the year,
    so the trade settles in the year (T+1).
- **What to watch** for each kind of step (RRSP tax is deferred, FHSA rules, the superficial loss rule).
- **Notes** from the advice (estimated room, budget, where it stopped).

## Scenarios

`npm run scenarios` runs every scenario in `private/me.json` (or a file you pass) at each budget and
prints a comparison table:

```json
{
  "base": { "...calculate request...": "", "plan": { "unrealizedCapitalLosses": { "taxpayer": 4000 } } },
  "budgets": [5000, 0],
  "scenarios": [{ "name": "as is", "patch": {} }, { "name": "no FHSA", "patch": { "taxpayer": { "deductions": { "fhsaEligible": false } } } }]
}
```

A scenario's `patch` is deep-merged into `base` (objects merge, numbers and arrays replace).
`--save` writes `results/<date>/` next to the file: `summary.md`, and for each run the report (`.md`)
and the exact inputs and plan (`.json`). `private/` is git-ignored, so personal figures never get
committed.

## Scenario library

`npm run library` runs the plan over household archetypes (single renter, first-time buyer, single
parent, student, investor, retiree, three kinds of couple) × incomes ($30k–$250k) × all 13 provinces
and territories × budgets ($5k, $10k, $25k, no limit), on 4 parallel workers, and prints the summary.
`--save` writes `private/library/<date>/`: `summary.md`, `all-runs.csv` and `runs/`.

Flags: `--provinces ON,BC`, `--incomes 50000,100000`, `--budgets 5000,0`, `--workers N`, `--out DIR`.
If it's interrupted, rerun the same command: finished households are kept.

Archetype assumptions: RRSP room = 18% of employment income capped at the 2026 limit ($33,810);
tax withheld = tax payable, so refunds come from the plan; renters pay 30% of income in rent (max $24k).

## What it doesn't do

- Every step that needs cash brings back less than $1 per $1 this year. RRSP refunds are a deferral:
  withdrawals are taxed later.
- Doesn't model RRSP deduction carry-forward, capital-loss carry-back or carry-forward, unused FHSA
  room from last year, or future years.
- Deadlines ignore statutory holidays. Confirm RRSP and FHSA room in CRA My Account.
- An estimate for planning, not tax advice.

Code: `lib/advice/` (`plan.ts`, `deadlines.ts`, `report.ts`). Tests: `tests/advice_plan.test.ts`.


## Household refund comparison

The tax calculation jointly compares eligible donation, benefit, CWB and spousal-amount
claimants together with unused tuition/disability transfer options. It selects the highest
combined signed refund (an amount owing reduces it), then the smaller difference between returns,
then higher separate benefits.

The website defaults to filing-only (blank or zero additional budget). It compares eligible existing claim arrangements, displays both signed refunds and the refund gap before and after optimization, and explains estimated tuition transfer limits. A positive additional budget opts into contribution planning. The website shows projected refunds after the recommended **additional** RRSP/FHSA contributions beside the as-entered returns, including both refund gaps. Existing contributions remain with their owners. Only unused eligible tuition can transfer within the remaining Schedule 11 limit. The numerical allocation search covers the permitted interval and refines multiple contenders and refund crossings; it is bounded, not an exhaustive cent-by-cent proof of the optimum. The total contribution amount is established by the marginal-rate and budget policy before rebalancing.

### Canada Workers Benefit — Schedule 6

The 2025 general federal Schedule 6 is the reference for the CWB calculation:
https://www.canada.ca/content/dam/cra-arc/formspubs/pbg/5000-s6/5000-s6-25e.pdf

Working income includes both eligible spouses' earnings and any entered additional
qualifying/exempt amounts. Adjusted net income includes the Schedule 6 UCCB/RDSP
and optional exempt-income adjustments. Line 14 subtracts the lesser of the lower
working-income earner's working income, adjusted net income and $16,386 in 2025.
The basic phase-out uses the exact statutory rate; each DTC-eligible person claims
their own disability supplement using their own working income. RC210 box 10
amounts are combined on the basic claimant's return, box 11 amounts remain
individual, and line 41500 is capped at that return's line 45300.

The additional fields supplement the simplified T1 model: taxable working income
and UCCB/RDSP income must also be included in ordinary income, and unmodeled
deductions or other tax complexities can still affect line 23600. 2026 amounts are indexed estimates; Alberta, Quebec and Nunavut use their respective 2025 Schedule 6 rates and estimated 2026 indexed amounts.


The CWB result separately displays line 45300, the total RC210 advances reported,
the capped line 41500 adjustment, and the net effect on the return. Advances
received in the year are based on the prior year's entitlement; they are not
automatically inferred as half of the current year's benefit.

The optional RRSP proximity indicator recalculates the return under hypothetical
additional deductions of at most $3,000. It evaluates both spouse allocation
directions, checks the secondary-earner exemption, uses known deduction limits,
and marks missing room as unconfirmed. It never alters the baseline refund or
the spending budget.
