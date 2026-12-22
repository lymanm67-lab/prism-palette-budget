// Financial Freedom: shared plan inputs, payoff targets and the calculation audit. Pure and tested; everything runs on the shared calculator.
import { cents, addMonths } from './core';
import { homeBudget, netIncomeFor, housingPayment, annualView, ageAt, type REState, type Property } from '@/lib/realEstate/engine';
import {
  project, requiredExtra, fillStrategy, runScenario, countedStrategies, strategyAmount, raiseIncrease, annualSummary, parseList, KIND_LABEL,
  type Loan, type Strategy, type IncomeContext, type Scenario, type DiscoveryProfile,
} from './engine';

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The loan and income figures every Financial Freedom and Real Estate page starts from. Nothing is assumed when a figure is missing. */
export function planInputs(re: REState, prof: DiscoveryProfile) {
  const prop = re.properties.find((p) => p.status !== 'Archived' && num(p.originalBalance) > 0) ?? null;
  const loan: Loan | null = prop && num(prop.termYears) > 0 && prop.firstPaymentDate
    ? { balance: num(prop.originalBalance), ratePct: num(prop.rate), termMonths: num(prop.termYears) * 12, start: prop.firstPaymentDate.slice(0, 7), payment: num(prof.mortgage?.verifiedPayment) || null } : null;
  const recordSurplus = loan && re.budget.netIncome != null && re.budget.baseMonth ? homeBudget(re.budget.lines, netIncomeFor(loan.start, re.budget.netIncome, re.budget.baseMonth, re.budget.raisePct), loan.start).surplus : null;
  const actualRaises = Object.fromEntries(((prof.income?.actualRaises ?? []) as { year?: number; amount?: number }[]).filter((r) => r.year && typeof r.amount === 'number').map((r) => [String(r.year), r.amount as number]));
  const ctx: IncomeContext = { takeHome: prof.income?.takeHome ?? re.budget.netIncome, raisePct: prof.income?.raisePct ?? re.budget.raisePct, raiseMonth: prof.income?.raiseMonth ?? 7, surplus: prof.income?.surplus ?? recordSurplus, actualRaises, grossSalary: prof.income?.grossSalary ?? null, netFactorPct: prof.income?.netFactorPct ?? null };
  return { prop, loan, ctx, recordSurplus, mortgageLabel: prop?.name || 'Mortgage' };
}

/** The saved Official scenario, calculated — or null when none is marked Official. */
export function officialPlan(re: REState, prof: DiscoveryProfile, strategies: Strategy[], scenarios: Scenario[]) {
  const { prop, loan, ctx, mortgageLabel } = planInputs(re, prof); const sc = scenarios.find((s) => s.role === 'Official' && !s.archived);
  if (!prop || !loan || !sc) return null;
  return { prop, ...runScenario(loan, sc, strategies.filter((s) => !s.targetDebt || s.targetDebt === mortgageLabel), ctx) };
}
/** Shapes a calculated scenario like a Real Estate payoff plan so the same cards, charts and schedule can show it. */
export function asHomePlan(r: NonNullable<ReturnType<typeof officialPlan>>, home: Property, o: { budgetSurplus: number; birthDate?: string }) {
  const h = housingPayment(home); const years = annualView(r.result.rows); const steady = years[Math.min(3, years.length - 1)]?.extra ?? 0;
  const monthlyEquivalent = cents(steady / 12); const remainingSurplus = cents(o.budgetSurplus - monthlyEquivalent);
  return {
    key: 'freedom', label: r.scenario.name || 'Financial Freedom plan', payment: r.result.payment, fullPayment: h.total, year1Extra: years[0]?.extra ?? 0, annualExtra: steady, monthlyEquivalent,
    housingCommitment: cents(h.total + monthlyEquivalent), remainingSurplus, additionalIncomeRequired: Math.max(0, cents(-remainingSurplus)),
    yearEnd: years.map((y) => ({ year: y.year, balance: y.balance })), months: r.result.months, payoffMonth: r.result.payoffMonth, totalInterest: r.result.totalInterest,
    interestSaved: r.interestSaved, monthsSaved: r.monthsSaved, ageAtPayoff: ageAt(o.birthDate, r.result.payoffMonth), rows: r.result.rows,
  };
}

// ---- Payoff targets ----
export const PAYOFF_PRESETS: { key: string; label: string; years: number | null }[] = [
  { key: 'standard', label: 'Standard', years: null }, { key: 'conservative', label: 'Conservative', years: 15 }, { key: 'moderate', label: 'Moderate', years: 10 },
  { key: 'aggressive', label: 'Aggressive', years: 7 }, { key: 'super', label: 'Super Aggressive', years: 5 },
];
/**
 * For each target, the level extra principal needed (every month, or once a year) on top of the given strategies.
 * The desired date is the target itself; the calculated date is when the loan actually ends with that monthly amount.
 */
export function payoffTargets(loan: Loan, strategies: Strategy[] = [], ctx: IncomeContext = {}, customYears?: number | null) {
  const base = project(loan); const current = project(loan, strategies, ctx);
  const list = [...PAYOFF_PRESETS, ...(num(customYears) > 0 ? [{ key: 'custom', label: 'Custom', years: num(customYears) }] : [])];
  const rows = list.map((p) => {
    const years = p.years ?? loan.termMonths / 12; const targetMonths = Math.max(1, Math.round(years * 12));
    const monthly = requiredExtra(loan, targetMonths, 'MONTHLY', strategies, ctx); const annual = requiredExtra(loan, targetMonths, 'ANNUAL', strategies, ctx);
    const run = monthly.amount > 0 ? project(loan, [...strategies, fillStrategy('MONTHLY', monthly.amount)], ctx) : current;
    return {
      key: p.key, label: p.label, years, targetMonths, desiredMonth: addMonths(loan.start, targetMonths - 1),
      monthly: monthly.amount, annual: annual.amount, reachable: monthly.reachable, annualReachable: annual.reachable, alreadyMet: monthly.reachable && monthly.amount === 0,
      calculatedMonth: run.payoffMonth, months: run.months, totalInterest: run.totalInterest, interestAvoided: cents(base.totalInterest - run.totalInterest),
    };
  });
  return { rows, current: { months: current.months, payoffMonth: current.payoffMonth, paidOff: current.paidOff, totalExtra: current.totalExtra } };
}

// ---- Calculation audit ----
export type AuditStatus = 'INCLUDED' | 'NOT_INCLUDED' | 'OFF';
export interface AuditSource { id: string; name: string; source: string; frequency: string; terms: string; status: AuditStatus; reason?: string; nextMonth: string | null; nextAmount: number; firstYear: number; total: number }
const money = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
function describe(s: Strategy) {
  const months = parseList(s.months).filter((m) => m >= 1 && m <= 12).map((m) => MONTHS[m - 1]).join(', ');
  const frequency = s.kind ? `${KIND_LABEL[s.kind]}${months && ['QUARTERLY', 'SEMIANNUAL', 'ANNUAL', 'ALTERNATING_ANNUAL'].includes(s.kind) ? ` (${months})` : ''}` : 'Not chosen';
  const terms = s.kind === 'ALTERNATING_ANNUAL' ? `${money(num(s.amount))} then ${money(num(s.altAmount))}` : s.kind === 'RAISE_SHARE' ? `${num(s.pct)}% of each raise, added up year after year`
    : s.kind === 'SURPLUS_PCT' ? `${num(s.pct)}% of monthly surplus` : s.kind === 'CUSTOM' ? `${(s.custom ?? []).length} dated payments` : s.kind === 'BIWEEKLY' ? `${money(num(s.amount))} every two weeks` : money(num(s.amount));
  return { frequency, terms: num(s.growthPct) ? `${terms}, growing ${num(s.growthPct)}% a year` : terms };
}
/** Shows exactly what the calculator used: every source, what it added, and anything switched on that was left out. */
export function auditPlan(loan: Loan, all: Strategy[], includedIds: string[], ctx: IncomeContext, o: { asOf: string; mortgageLabel?: string; fill?: Strategy | null }) {
  const everything = o.fill ? [...all, o.fill] : all; const ids = new Set(o.fill ? [...includedIds, o.fill.id] : includedIds);
  const forMortgage = (s: Strategy) => !s.targetDebt || s.targetDebt === (o.mortgageLabel ?? 'Mortgage');
  const included = everything.filter((s) => ids.has(s.id) && forMortgage(s));
  const { counted, duplicates } = countedStrategies(included); const dup = new Map(duplicates.map((d) => [d.id, d.of]));
  const plan = project(loan, included, ctx); const base = project(loan);
  const tally = new Map<string, { total: number; firstYear: number; nextMonth: string | null; nextAmount: number }>(counted.map((s) => [s.id, { total: 0, firstYear: 0, nextMonth: null, nextAmount: 0 }]));
  let applied = 0;
  for (const row of plan.rows) {
    const parts = counted.map((s) => [s, Math.max(0, strategyAmount(s, row.month, ctx, loan.start))] as const).filter(([, a]) => a > 0);
    const asked = parts.reduce((t, [, a]) => t + a, 0); const scale = asked > row.extra + 0.006 ? row.extra / asked : 1; // scaled down only in the final month, when less is owed than was planned
    for (const [s, a] of parts) {
      const t = tally.get(s.id)!; const x = a * scale; t.total += x; applied += x; if (row.n <= 12) t.firstYear += x;
      if (!t.nextMonth && row.month >= o.asOf && x > 0) { t.nextMonth = row.month; t.nextAmount = cents(x); }
    }
  }
  const nameOf = (id: string) => { const s = everything.find((x) => x.id === id); return s?.name?.trim() || s?.source?.trim() || 'another entry'; };
  const sources: AuditSource[] = everything.map((s) => {
    const t = tally.get(s.id); const d = describe(s);
    const row = { id: s.id, name: s.name?.trim() || s.source?.trim() || (s.kind ? KIND_LABEL[s.kind] : 'Unnamed payment'), source: s.source?.trim() || '', ...d, nextMonth: t?.nextMonth ?? null, nextAmount: t?.nextAmount ?? 0, firstYear: cents(t?.firstYear ?? 0), total: cents(t?.total ?? 0) };
    const off = s.active === false ? 'Turned off' : s.status === 'Canceled' || s.status === 'Postponed' ? s.status : null;
    if (off) return { ...row, status: 'OFF' as const, reason: off };
    let reason: string | undefined;
    if (!s.kind) reason = 'No payment schedule is chosen';
    else if (!forMortgage(s)) reason = `Aimed at ${s.targetDebt}, so it is not part of the mortgage calculation`;
    else if (!ids.has(s.id)) reason = 'Switched on, but not selected in this plan';
    else if (dup.has(s.id)) reason = `Same source, amount and schedule as "${nameOf(dup.get(s.id)!)}", so it is counted once`;
    else if (!(row.total > 0)) {
      const start = s.start || loan.start;
      reason = start > plan.payoffMonth ? 'Starts after the loan is already paid off' : s.end && s.end < loan.start ? 'Ends before the first loan payment'
        : s.kind === 'RAISE_SHARE' ? (!(num(s.pct) > 0) ? 'No share of the raise is entered' : !(num(ctx.raisePct) > 0) && !Object.keys(ctx.actualRaises ?? {}).length ? 'No raise is on record' : !(num(ctx.takeHome) > 0 || num(ctx.grossSalary) > 0) ? 'No pay is on record to work a raise out from' : 'No raise falls inside the loan')
        : s.kind === 'SURPLUS_PCT' ? (!(num(s.pct) > 0) ? 'No share of the surplus is entered' : 'No monthly surplus is on record')
        : s.kind === 'CUSTOM' ? 'None of its dates fall inside the loan' : !(num(s.amount) > 0) ? 'No amount is entered' : 'Adds nothing on this schedule';
    }
    return reason ? { ...row, status: 'NOT_INCLUDED' as const, reason } : { ...row, status: 'INCLUDED' as const };
  });

  let cum = 0;
  const years = annualSummary(plan.rows).map((y) => {
    const rows = plan.rows.filter((r) => r.month.startsWith(`${y.year}-`)); cum = cents(cum + y.extra);
    return { year: y.year, opening: rows[0].opening, principal: y.principal, interest: y.interest, extra: y.extra, cumulativeExtra: cum, cumulativeRaise: cents(raiseIncrease(ctx, loan.start, rows[rows.length - 1].month)), balance: y.balance };
  });

  const errors: string[] = [];
  if (!(num(loan.balance) > 0)) errors.push('The loan amount is missing.');
  if (!(num(loan.termMonths) > 0)) errors.push('The loan term is missing.');
  if (!/^\d{4}-\d{2}$/.test(loan.start ?? '')) errors.push('The first payment date is missing.');
  if (!(num(loan.ratePct) > 0)) errors.push('The interest rate is missing or zero, so no interest is calculated.');
  if (plan.negativeAmortization) errors.push('The required payment is less than the interest in at least one month, so the balance grows.');
  if (num(loan.balance) > 0 && !plan.paidOff) errors.push('The loan is not paid off by the end of the schedule.');
  if (plan.rows.some((r) => Math.abs(r.opening - r.principal - r.extra - r.balance) > 0.02)) errors.push('A month does not add up: opening balance less principal does not equal the closing balance.');
  if (Math.abs(applied - plan.totalExtra) > 0.01 * plan.rows.length + 0.05) errors.push('Extra payments by source do not add up to the total extra principal.');
  const warnings = sources.filter((s) => s.status === 'NOT_INCLUDED').map((s) => `${s.name}: ${s.reason}.`);

  return {
    sources, years, warnings, errors, plan, base,
    totals: {
      beginningBalance: cents(num(loan.balance)), endingBalance: plan.endingBalance, payment: plan.payment, verifiedPayment: num(loan.payment) > 0,
      totalExtra: plan.totalExtra, interestPaid: plan.totalInterest, interestAvoided: cents(base.totalInterest - plan.totalInterest), standardInterest: base.totalInterest,
      payoffMonth: plan.payoffMonth, standardPayoffMonth: base.payoffMonth, payments: plan.months, standardPayments: base.months, paymentsEliminated: base.months - plan.months,
    },
  };
}
export type Audit = ReturnType<typeof auditPlan>;
