# Updating tax years

Every parameter (federal, payroll, benefits and all 13 provinces/territories) is defined in
`scripts/generate-config.py`, which writes `lib/tax/config/<year>.json`. Don't edit the JSON by hand.

## Status of the 2026 tax year (checked December 21, 2026)

Use the tax year for the return and the payment period for benefits. The 2026 return
is generally the basis for the July 2027–June 2028 federal benefit period.

| Verified item | Period | Official source |
|---|---|---|
| Standard federal CWB basic and disability amounts | 2026 return | [CRA indexation table, 2026 column](https://www.canada.ca/en/revenue-agency/services/tax/individuals/frequently-asked-questions-individuals/adjustment-personal-income-tax-benefit-amounts.html). The optimizer still does not model the distinct rules for AB, QC and NU or the secondary-earner exemption. |
| Regular CGEB and CCB amounts and thresholds | July 2027–June 2028 | [CRA indexation table, 2027 column](https://www.canada.ca/en/revenue-agency/services/tax/individuals/frequently-asked-questions-individuals/adjustment-personal-income-tax-benefit-amounts.html); the CGEB figures already include the temporary 25% increase. [Finance Canada](https://budget.canada.ca/2026/report-rapport/tm-mf-en.html) describes the single-parent supplement separately from the adult-rate first-child amount. |
| Quebec Solidarity and Family Allowance | July 2027–June 2028 and calendar 2027, respectively | [Québec Ministry of Finance, tables 3–4](https://cdn-contenu.quebec.ca/cdn-contenu/adm/min/finances/publications-adm/parametres/AUTFR_RegimeImpot2027.pdf) and [Retraite Québec](https://www.retraitequebec.gouv.qc.ca/en/benefits-amounts-key-data). The single-parent Family Allowance supplement is per family, not per child. |
| B.C. renter’s tax credit threshold ($66,189); unchanged | 2026 return | [Government of B.C.](https://www2.gov.bc.ca/gov/content/taxes/income-taxes/personal/credits/renters-tax-credit) |
| P.E.I. upper bracket threshold ($142,520) and annual top rate (20%) | 2026 return | [Government of P.E.I.](https://www.princeedwardisland.ca/en/information/finance-and-affordability/provincial-personal-income-tax); the 21% July payroll rate is for withholding only. |

Other July 2027 provincial benefits, the NB/NS/NL low-income tax reductions, and
Ontario CARE still use provisional values where final figures were not verified.
Search the generator for `estimate`. Published amounts do not remove the calculator’s
eligibility and payment-timing approximations.

CRA usually releases the final 2026 T1 forms in January 2027, and NETFILE for the 2026 tax year is
expected to open in late February 2027 (the 2025 season opened February 23, 2026). The filing deadline
is April 30, 2027.

## Adding a new year (e.g. 2027)

1. In `scripts/generate-config.py`, add `config_2027()` (copy `config_2026()` and update values), and add
   it to `main()`.
2. Run `python3 scripts/generate-config.py`.
3. In `lib/tax/config/index.ts`, import `2027.json`, add `2027` to `SUPPORTED_YEARS` and `CONFIGS`.
4. Add a published-table check for the new year in `tests/provinces.test.ts`.
5. `npm test` and `npm run build`.

## Checklist of parameters per year

- **Federal**: brackets, lowest rate, BPA (base/min/phase-out), Canada employment amount, disability amount,
  donation top-rate threshold.
- **Payroll**: CPP YMPE/YAMPE/rates, QPP rates, EI max insurable earnings and rates (incl. Quebec), QPIP.
- **Benefits**: CWB, CGEB (GST/HST credit), CCB.
- **Each province/territory**: brackets, credit rate, BPA, spouse amount and threshold, disability amount,
  donation rates, dividend tax credit rate, surtax (ON), health premium (ON), low-income tax reduction, benefits.
- **Quebec**: living-alone amount, deduction for workers, work premium, solidarity credit, family allowance.
- **Retirement** (RRSP vs TFSA planner only): federal age amount and threshold, OAS maximum (ages 65 to 74,
  October to December quarter × 12) and recovery threshold, RRSP dollar limit, TFSA limit. CPP rates and the
  pension income amount rarely change.

Good sources: CRA "Indexation adjustment for personal income tax and benefit amounts", CRA payroll
deductions formulas (T4127), KPMG and RCGT annual tax tables, TaxTips.ca, and each province's finance site.
