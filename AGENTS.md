# Project Architecture Rules
- Property comparison selections use the household's hpc_comparison worksheet through useHpcSheet; reconcile ids against existing tracker rows for counts/toggles and persist pruning on tracker deletion, so missing homes never consume slots after navigation or reload.
- Property-alert dismissal/view history lives separately in the household's hpc_alertHistory worksheet; frontend and scheduled scans share address/URL identity helpers so refreshed results cannot erase review decisions.
- Property Tracker address entry uses authenticated public-source lookup and the tested propertyAutofill merge; preserve manual edits and pipeline decisions, ignore stale responses, and leave unavailable facts unknown.
- Home-buying readiness uses the pure tested readiness engine with saved FHA guardrails, applicant gross pay and deduplicated outstanding contractual debts (deferred student loans included); living expenses never enter mortgage DTI and SBA exclusion requires lender confirmation.
- Estimated fixed-term debt repayment schedules use the shared debt amortization engine with planned prior payments and monthly interest; budgets store the resulting payments, never mark estimated repayments as actual payments.
- Confirmed future debt overrides live in the tested futureDebtPayments module; use them for the affected months without changing current balances or marking planned payments actual.
- Gitmeid/BetrLink fee projections and calendars use gitmeidFeePayment in futureDebtPayments; monthly fees replace separate lump-sum reserves and never reopen paid-off creditor debts.
- Five-Bucket budget funding is saved as prefixed personal wealth budget rows using one bulk upsert; linked projections replace surplus with those saved totals and disable extra payroll reductions/consulting, so allocations are not counted twice.
- Monthly bucket balancing uses monthlyBalance's cents-based expense-first waterfall and a household/month-guarded replacement upsert; confirmed carryover is a distinct budget income row, never a bank transaction.
- Budget bucket growth uses the pure cents-based growth module, saved monthly funding and explicit repeated-month assumptions; unknown opening balances show added funding rather than invented account balances.

- Net-pay allocation excludes withheld payroll, internal transfer categories, reimbursed groceries and HSA-covered medical costs before purpose overrides, preventing false cash-shortfall warnings.
- Business investment transfers stay in allocated wealth totals but are separated from operating funding labels; matching Owner Draw rows move business surplus into Personal without creating combined income.

- Monthly Budget vs Actual classification lives in `src/lib/budgeting/budgetActual.ts`; reuse it across reports so the seven paycheck-tree areas remain consistent.
- Name-encoded expense shares use namedBudgetActualShares on both budget pages before refund netting; report inclusion uses monthly planned category IDs, including zero-dollar plans, to prevent grouping from admitting unplanned spending.
- Month-end close uses the combined Budget vs Actual category totals and classified income; internal transfers never reduce household leftover cash, preventing divergent closeout deficits.
- Budget expense warning badges and the glance list share the combined expense-only selector in budgetActual; bucket funding is separate spending-independent allocation, so counts cannot drift.
- Akron application fields use one PDF-point coordinate registry for browser entry and pdf-lib exports over the original template, preventing layout drift.
- Akron application answers and signatures stay in component memory; only explicit device-file draft downloads/imports may save and restore them. Never store them in browser storage or transmit them online, because they include SSNs and financial declarations.
- Retirement What-If Lab uses the pure engine in src/lib/retirement/whatIf.ts and stateTax.ts with in-memory inputs only, so experiments never change saved plans.
- Owner-draw/owner-capital income counts as expected income via isExpectedIncome in Budgets' Available-for-Savings math, so business surplus moved to Personal shows immediately; the business Owner Draw expense zeroes the business side without double counting.
- Budgets and Debt Payoff render the same VacationLoanPayoff component and pure tested vacationLoanPayoff engine (simple daily APR/365 estimates, lender quotes override); inputs share household-keyed browser storage until a database table is added, keeping both entry points consistent without altering debt records.

- The Wealth Lens math lives in pure tested engines under src/lib/wealthLens; inputs stay in page memory and save only as explicit device-file downloads/imports until a per-user database table exists, so persona answers stay private.
- Wealth Lens computes in real purchasing-power dollars and converts display amounts with the shared futureDollars helper at each amount's year, so inflation is never applied twice.
- Home Purchase Command Center (/home-purchase/:section) math lives in the pure tested src/lib/homePurchase/engine.ts; data saves per module as hp_worksheets rows (worksheet_type "hpc_<module>") because new-table migrations currently fail; unknown values stay null and a failed must-have gate always means WALK AWAY.
- The hp_worksheets hook reads the newest surviving row per module and, on save, updates that row and soft-deletes any extras, so a cold query cache can never create a duplicate row that hides the real data.
- Property intelligence is stored with each tracked property's worksheet record and calculated in propertyIntelligence.ts; public extraction preserves missing values, cites sources and never claims licensed MLS/First Street access or official safety ratings.
- Home Purchase navigation groups the unchanged /home-purchase/:section routes into four stages in src/lib/homePurchase/stages.ts; add new sections there so old links and stage tabs stay in sync.
- HomeIQ search zones save as the hpc_zones worksheet; distance/zone math is pure in geo.ts and home coordinates come only from the Census geocoder (never guessed). The daily scan searches up to five active zones per household and tags listings with their zone.
- Opportunity scores average only known factors (opportunityScore.ts); unknowns lower confidence, never the score.
- Shareable reports and Hermes exports go through reports.ts redaction/whitelists so income, credit, savings, payments and offer plans never leave in a shareable file.
- Home Finder (/home-purchase/finder) reuses the Tracker's homes and shared comparison list; its criteria, review status, payment scenarios, comps and renovation data save in the hpc_finder worksheet and all math is the pure tested homeFinder.ts, so there is never a second home list or a second payment rule.
- RentCast is called only from the home-finder-comps function with the RENTCAST_API_KEY secret; without the key it reports not configured and Home Finder stays fully manual. Provider estimates and listing-record prices stay labeled unverified and separate from comp-based estimates.
