# Financial Freedom Intelligence

## What this adds
A new **Financial Freedom** area in the menu that answers four questions: how much you can put toward your goals, when to pay it, what it changes, and what else that money could do. It is built in the four phases your brief recommends, one phase at a time, each tested before the next starts.

## What already exists and will be reused, not duplicated
| Brief section | Already in the app | Plan |
|---|---|---|
| Mortgage record, schedule, payoff plans | Real Estate & Home Equity (489 Mineola, Pending Closing) | Financial Freedom reads the same home and loan record |
| Refinance and HELOC comparison | Real Estate, Refinance & HELOC tab | Extended with recast, break-even and rate sensitivity in Phase 4 |
| Debt snowball / avalanche | Debt Payoff page | Extended with the new methods; same debt records |
| Freed-up payments | Freed Cash and plan redirects | Cash Flow Recovery reads them; nothing reallocated without your saved choice |
| Stress test | Planning, Stress Test | New mortgage stress cases added beside it |
| Coach, document reading, household invites | Money Coach chat, paystub and statement readers, household invitations | Reused |

## Phase 1: Core foundation (built first)
1. **Central calculation engine** for loans: monthly payment, schedule, extra payments of every type in your brief (monthly, biweekly, quarterly, semiannual, annual, tax refund, alternating years, share of each raise, one-time, share of surplus, redirected debt payments, custom dates), final-payment adjustment, zero-interest loans, and a reverse calculator that finds the extra needed for a target payoff date and shows the shortfall when it is not affordable.
2. **Financial Discovery** questionnaire in five steps (income, tax refunds, mortgage, other debts, goals and reserves). Answers the app already holds are filled in for you to confirm; you can skip, save and return.
3. **Extra Payment Strategy Builder**: several strategies at once, each with name, amount or percentage, source, target debt, dates, frequency, contributor and status; pause, edit, duplicate, delete. One source cannot be counted twice (four household quarterly payments stay four).
4. **Scenario Lab**: unlimited named scenarios, the seven templates (Do Nothing to Super Aggressive, plus Custom), compare up to four, mark Official / Stretch / Contingency, export.
5. **Dashboard**: current balance, equity, projected payoff, interest saved, payoff comparison chart, principal-versus-interest chart.
6. **Montgomery Mortgage Freedom Example** as an optional demonstration, kept separate from your real records.

Phase 1 passes only when the engine reproduces your brief's benchmarks from the inputs (not stored answers): $1,360.34 payment, $1,171.50 / $188.84 first month, $276,723.58 lifetime interest, about $94,444 saved with $200 a month, and the seven demonstration scenarios through December 2033 / about $222,786.

## Phase 2: Advanced optimization
Principal Timing (pay now versus 30/60/90 days, next quarter or a custom date; amortization lines advanced; labeled as a monthly estimate until lender rules are known), Opportunity Cost Analyzer (same horizon and contributions for every option, liquid versus home equity shown apart, three assumption sets), Debt Optimizer methods, funding conflict detector with fix-from-the-warning, affordability checks, and mortgage stress tests.

## Phase 3: Tracking and collaboration
Three schedules (lender original, projected, actual), Payment Calendar with reminders and rescheduling, Cash Flow Recovery, Equity Tracker with four value scenarios, household contributions and notes, CSV / Excel / PDF exports, and loan document upload with a review-and-confirm step before anything changes.

## Phase 4: Financial intelligence
Financial Coach that answers only from the engine's results and your saved records, the 0–100 Readiness Score with visible criteria, refinance / recast / HELOC analyzer, retirement and net-worth impact, and review reminders.

## Differences between the brief and your saved records
These stay as saved unless you say otherwise:
- **Loan amount**: saved $213,069.59 (payment $1,360.79). The brief uses $213,000 ($1,360.34). The $213,000 figures are used only in the demonstration.
- **Home value**: saved $217,000 (contract price), equity $3,930.41. The brief shows a $233,000 appraisal and $20,000 equity. If $233,000 is your real appraisal, tell me and I will record it as a verified valuation.
- **Extra-income rule**: saved rule is 50% mortgage / 50% investments for raises, refunds and speaking fees. The demonstration applies 100% of raises to the mortgage. Your real plan keeps 50/50.
- **Still held until closing is confirmed**: the home and mortgage stay out of actual net worth, and the student loan, SBA and Fidelity loan stay plan-only, exactly as you confirmed on Dec 15.

## Technical details
- Route `/financial-freedom/:section`, lazy-loaded, new sidebar folder; existing `/real-estate`, `/debt-payoff` and `/planning/stress-test` routes unchanged.
- Engine: new pure module `src/lib/financialFreedom/engine.ts` built on the cents-based `amortize` / `monthlyPI` in `src/lib/realEstate/engine.ts`, extended with dated payment events and explicit date conventions; Vitest acceptance tests from brief section 24, including zero interest, overpayment, same-date payments, cancelled / rescheduled / missed payments, duplicate imports and double-count guards.
- Storage: household worksheets (`hpc_freedomProfile`, `hpc_freedomStrategies`, `hpc_freedomScenarios`) through `useHpcSheet`, matching the existing rule that new-table migrations fail; household access rules already apply. The loan is referenced from `hpc_realEstate`, never copied. If dedicated tables become possible, Phase 3 retries one migration for payment events and audit records.
- Charts with Recharts; exports with existing jspdf / export utilities.
- Phases 3–4 reuse `parse-financial-document`, `coach-chat` and household invitations; the coach receives engine output as context and performs no transactions.
- AGENTS.md gains one rule for the engine and one for storage.

## Out of scope
Copying any proprietary P.I.L.L. software or wording, moving money or making payments, and lender-specific daily accrual until a statement confirms the rules.
