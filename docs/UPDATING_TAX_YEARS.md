# Updating tax years

Every parameter (federal, payroll, benefits and all 13 provinces/territories) is defined in
`scripts/generate-config.py`, which writes `lib/tax/config/<year>.json`. Don't edit the JSON by hand.

## Status (December 29, 2026)

The calculator supports 2025, 2026 and 2027, with 2026 selected by default on the
website. The 2027 planning year uses the CRA's January 2027 T4127 payroll tables
and TD1 credits, Quebec's published parameters, and the published RRSP/TFSA limits.
T4127 includes the announced CPP base rate reduction for 2027.

Published sources:
- [CRA T4127, 124th edition, tables 8.1–8.8](https://www.canada.ca/en/revenue-agency/services/forms-publications/payroll/t4127-payroll-deductions-formulas/t4127-jan/t4127-jan-payroll-deductions-formulas-computer-programs.html)
- [2027 TD1 and provincial forms](https://www.canada.ca/en/revenue-agency/services/forms-publications/td1-personal-tax-credits-returns/td1-forms-pay-received-on-january-1-later.html)
- [Registered plan limits and YMPE/YAMPE](https://www.canada.ca/en/revenue-agency/services/tax/registered-plans-administrators/pspa/mp-rrsp-dpsp-tfsa-limits-ympe.html)
- [Quebec 2027 tax parameters, tables 3 and 4](https://cdn-contenu.quebec.ca/cdn-contenu/adm/min/finances/publications-adm/parametres/AUTEN_IncomeTax2027.pdf)
- [Budget 2026 tax measures, current-law 2027 CWB and caregiver values](https://budget.canada.ca/2026/report-rapport/tm-mf-en.html)
- [CRA CGEB payment amounts and supplement announcement](https://www.canada.ca/en/revenue-agency/services/child-family-benefits/canada-groceries-essentials-benefit/how-much.html)
- [PEI 2026/future annual tax brackets](https://www.princeedwardisland.ca/en/information/finance-and-affordability/provincial-personal-income-tax)

2026 updates include corrected PEI bracket, published 2027 Quebec family allowance
and solidarity amounts, federal July 2027 benefit projections updated using 2.6%
indexation and Ontario July 2027 benefit projections using 2.1%. The 2027
one-time CGEB supplement is disclosed separately and excluded from annual
entitlement totals until precise entitlement and payment mechanics are verified.

Still provisional:
- 2026 Schedule 6 CWB and 2027 province-specific CWB, disability and secondary-earner amounts pending final forms.
- CGEB, CCB and Ontario benefits based on 2026 returns are projected pending payment tables. Most 2028 benefit amounts are carried forward, with no assumption about future indexing.
- Provincial reductions, Ontario CARE, medical and remaining credits await the applicable return schedules. OAS for 2027 is the published January–March amount annualized, not the actual full-year amount.
- Budget 2026's proposed Build Canada Workers Benefit enhancements/advance payment phase-out and refundable caregiver credit have not been applied. Confirm enactment and final amounts before adding them.
- Quebec remains a simplified TP-1 calculation.

For each year update the generator, regenerate JSON, verify with independent
published tables, run the tests and production build. Keep prior tax years selectable.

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

