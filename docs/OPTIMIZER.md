# Refund optimizer

A mathematical model (no LLM) that takes the same inputs as the estimator form and finds how to
put money into tax strategies so the refund is as large as possible, then shows what each one
costs you in cash.

```bash
npm run optimize -- examples/optimizer-single.json
npm run optimize -- examples/optimizer-couple.json
npm run optimize -- my-return.json --budget 10000 --objective cash --max-donation 500
npm run optimize -- my-return.json --json > result.json
```

## Input

A normal `calculate()` request (see `lib/api/schema.ts`) plus an optional `optimizer` block.
Command-line flags override the block.

| Field | Meaning |
|---|---|
| `budget` | Most new cash you'd put in (RRSP, FHSA, donations). Default 0. |
| `objective` | `refund` (default): refund on the returns. `cash`: refund + benefits paid separately (CCB, GST/HST credit, provincial benefits). |
| `maxDonation` | Most you'd donate. Default 0, because donations are money given away; their payback rate is still shown. |
| `step` | Smallest search step in dollars (default about budget/40, $50–$1,000). |
| `minGainPerDollar` | Don't spend a dollar that returns less than this (default 0.005). |
| `taxpayer` / `spouse` | `fhsaEligible`, `fhsaRoom` (default 8000, include carry-forward), `unrealizedCapitalLosses`. |

RRSP room comes from the form: `rrspDeductionLimit − rrspContributions`. If no limit is entered,
RRSP isn't modelled.

## The model

Decision variables `x_i ≥ 0`, dollars into strategy *i*, each capped by its room `u_i`:

```
maximize   F(x) = refund(x)                      (objective "refund")
                or refund(x) + benefits(x)       (objective "cash")
subject to Σ c_i·x_i ≤ B,   0 ≤ x_i ≤ u_i
```

`c_i` is cash outlay per dollar (1 for RRSP/FHSA/donations, 0 for realizing capital losses).
`F` is evaluated exactly by this project's tax engine (`calculateOptimizedHouseholdFromItems`),
so brackets, credits, Ontario surtax/health premium, benefit clawbacks and the household
claim-transfer optimizer are all included.

`F` is piecewise linear but not concave (the donation credit rate jumps after $200; benefits phase
in and out), so plain "add the next dollar where it earns most" can stall. The solver:

1. **Zero-cash strategies** (loss harvesting): a 1-D scan for the best amount.
2. **Greedy with look-ahead**: repeatedly add the (strategy, chunk) with the best *average*
   return per dollar, trying chunks of step, 2·step, 4·step… up to the room left, so it can see
   past a kink. Ties within 0.1¢ go FHSA → RRSP → donation (where the money is best off).
   The path it traces is the spend-vs-refund frontier.
3. **Exchange polish**: move δ dollars between strategies, or fill leftover budget, while `F`
   improves, halving δ down to $10.

Each candidate is a full engine run, cached. A single filer takes about 70 runs (~1 s); a couple
about 150 runs (~15 s), because each couple run re-optimizes who claims what. On the couple example
it found the same answer as a 1,300-run brute-force grid.

## Output

- **Best plan**: each strategy's amount, refund gain, benefits gain, **net cash cost**
  (outlay − refund − benefits) and deadline. Gains are attributed in the order strategies were
  chosen, so they add up exactly to the total.
- **Cash summary**: out of pocket now, what comes back, and how much of the outlay is still yours
  (RRSP/FHSA balance) versus gone (donations).
- **Payback rate of each strategy on its own**: cents back per dollar, segment by segment.
- **Spend vs result**: the best result at each spend level.
- **Other things to check**: strategies the engine has no input for (medical expenses, pension
  splitting, spousal RRSP, employment expenses…), triggered by your inputs, with no dollar figure.

## What it doesn't do

- Every strategy that needs cash returns less than $1 per $1 this year; the plan maximizes the
  refund, it doesn't make you money. RRSP refunds are a deferral: withdrawals are taxed later.
- Doesn't model RRSP deduction carry-forward, capital-loss carry-back/forward, medical expenses,
  pension splitting, or future-year effects.
- Deadlines ignore statutory holidays. Confirm RRSP/FHSA room in CRA My Account.
- An estimate for planning, not tax advice.

Code: `lib/optimizer/` (`optimize.ts` solver, `levers.ts` strategies and deadlines,
`ideas.ts` unmodelled ideas, `report.ts` text report). Tests: `tests/optimizer.test.ts`.

## Scenarios

`npm run scenarios` runs every scenario in `private/me.json` (or a file you pass) at each budget
and prints a comparison table. Nothing is saved unless you add `--save`, which writes to
`private/results/<date>/`:

- `summary.md`: one table comparing all runs (refund now vs optimized, cash in, net cash cost,
  how much is still yours, cents back per dollar, the plan).
- `<scenario>@<budget>.md`: the full report.
- `<scenario>@<budget>.json`: the exact inputs, the plan and the optimized return, so any run can be
  reproduced or compared later.

A scenario is a `patch` deep-merged into `base` (objects merge, numbers and arrays replace).
`private/` is git-ignored, so personal figures never get committed.

## Scenario library

`npm run library` runs the optimizer over a grid of household archetypes (single renter, first-time
buyer, single parent, student, investor, retiree, three kinds of couple) × incomes ($30k–$250k) ×
all 13 provinces and territories × budgets ($0, $5k, $10k, $25k), on 4 parallel workers
(~2,650 runs) and prints the summary. Nothing is saved unless you add `--save`, which writes
`private/library/<date>/`: `summary.md` (findings and payback tables),
`all-runs.csv` (one row per run) and `runs/` (exact inputs and plan per run).

Flags: `--provinces ON,BC`, `--incomes 50000,100000`, `--budgets 0,10000`, `--objective cash`,
`--workers N`, `--out DIR`. If it's interrupted, rerun the same command: finished households are kept.

Archetype assumptions: RRSP room = 18% of employment income capped at the 2026 limit ($33,810);
tax withheld = tax payable, so refunds come from the strategies; renters pay 30% of income in rent
(max $24k). Runs for the same household share cached engine results across budgets.
