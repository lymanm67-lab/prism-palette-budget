// Financial Freedom Intelligence, Phase 2: principal timing, opportunity cost, debt optimizer, funding conflict detector and stress tests.
// Pure and tested. Everything is a scheduled monthly estimate built on the central loan engine; nothing here moves money.
import { cents, addMonths } from '@/lib/realEstate/engine';
import { project, exactPayment, strategyAmount, countedStrategies, isLive, parseList, KIND_LABEL, type Loan, type Strategy, type IncomeContext } from './engine';

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const norm = (s?: string | null) => (s ?? '').trim().toLowerCase();
const yearOf = (ym: string) => Number(ym.slice(0, 4));
const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const nameOf = (s: Strategy) => s.name?.trim() || (s.kind ? KIND_LABEL[s.kind] : 'Unnamed strategy');
/** Monthly rate equivalent to an annual return, so a lump sum compounds to exactly (1 + r)^years. */
const monthlyRate = (annualPct: number) => Math.pow(1 + annualPct / 100, 1 / 12) - 1;

// ---- Principal timing ----
/** Payment months, ignoring a final residue under a dollar left by rounding. */
const paidMonths = (rows: { opening: number }[]) => rows.filter((r) => r.opening >= 1).length;
const timingStrategy = (amount: number, month: string): Strategy => ({ id: '__timing', name: 'One-time extra principal', kind: 'ONE_TIME', amount, start: month, active: true, distinct: true });
/**
 * What one extra principal payment made alongside the regular payment in `month` changes.
 * Advancing amortization lines never removes a required monthly payment; it shortens the end of the loan.
 */
export function principalTiming(loan: Loan, amount: number, month: string, strategies: Strategy[] = [], ctx: IncomeContext = {}) {
  const plan = project(loan, strategies, ctx); const i = plan.rows.findIndex((r) => r.month === month);
  if (i < 0 || !(amount > 0)) return null;
  const after = project(loan, [...strategies, timingStrategy(amount, month)], ctx); const original = project(loan);
  const row = plan.rows[i]; const next = plan.rows[i + 1]; const applied = cents(after.rows[i].extra - row.extra);
  const line = (bal: number) => { const k = original.rows.findIndex((r) => r.balance <= bal + 0.005); return k < 0 ? original.rows.length : k + 1; };
  const from = line(row.balance); const to = line(after.rows[i].balance);
  const interestAvoided = cents(plan.totalInterest - after.totalInterest);
  return {
    month, applied, balanceBefore: row.opening, thisPrincipal: row.principal, thisInterest: row.interest,
    nextPrincipal: next?.principal ?? 0, nextInterest: next?.interest ?? 0,
    linesAdvanced: to - from, upcomingPrincipal: cents(original.rows.slice(from, to).reduce((t, r) => t + r.principal, 0)),
    monthsEliminated: paidMonths(plan.rows) - paidMonths(after.rows), interestAvoided, perDollar: applied > 0 ? Math.round((interestAvoided / applied) * 100) / 100 : 0,
    payoffMonth: after.payoffMonth, planPayoffMonth: plan.payoffMonth,
  };
}
/** Pay now, a month or more later, on the next quarterly date, or on a custom month. Days are counted as whole payment months. */
export function timingOptions(now: string, custom?: string | null) {
  const m = Number(now.slice(5, 7)); const toQuarter = 3 - (m % 3);
  const list = [{ key: 'now', label: 'Pay now', month: now }, { key: 'd30', label: 'In 30 days', month: addMonths(now, 1) }, { key: 'd60', label: 'In 60 days', month: addMonths(now, 2) }, { key: 'd90', label: 'In 90 days', month: addMonths(now, 3) },
    { key: 'quarter', label: 'Next quarterly date', month: addMonths(now, toQuarter) }];
  if (custom && /^\d{4}-\d{2}$/.test(custom)) list.push({ key: 'custom', label: 'Custom date', month: custom });
  return list;
}
export function compareTiming(loan: Loan, amount: number, options: { key: string; label: string; month: string }[], strategies: Strategy[] = [], ctx: IncomeContext = {}) {
  const rows = options.map((o) => ({ ...o, result: principalTiming(loan, amount, o.month, strategies, ctx) }));
  const best = Math.max(0, ...rows.map((r) => r.result?.interestAvoided ?? 0));
  return rows.map((r) => ({ ...r, costOfWaiting: r.result ? cents(best - r.result.interestAvoided) : null }));
}

// ---- Opportunity cost ----
export interface OppInput { amount?: number | null; monthly?: number | null; years?: number | null; feePct?: number | null; taxPct?: number | null; inflationPct?: number | null; matchPct?: number | null; cashRatePct?: number | null }
export interface OppDebt { key: string; label: string; balance: number; ratePct: number; payment: number; mortgage?: boolean; note?: string }
export interface AssumptionSet { key: string; label: string; returnPct: number }
/** Illustrative return assumptions, editable by the user. They are not forecasts. */
export const DEFAULT_SETS: AssumptionSet[] = [{ key: 'conservative', label: 'Conservative', returnPct: 4 }, { key: 'moderate', label: 'Moderate', returnPct: 7 }, { key: 'optimistic', label: 'Optimistic', returnPct: 9 }];
export interface OppValue { total: number; liquid: number; illiquid: number; interestAvoided: number; growth: number; todayDollars: number; payoffMonths: number | null }

function pack(liquid: number, liquidBasis: number, illiquid: number, interestAvoided: number, i: OppInput, payoffMonths: number | null = null): OppValue {
  const gain = Math.max(0, liquid - liquidBasis); const afterTax = liquid - (gain * num(i.taxPct)) / 100; const total = afterTax + illiquid;
  return { total: cents(total), liquid: cents(afterTax), illiquid: cents(illiquid), interestAvoided: cents(interestAvoided), growth: cents(afterTax - liquidBasis), todayDollars: cents(total / Math.pow(1 + num(i.inflationPct) / 100, num(i.years))), payoffMonths };
}
/** Investing: fees reduce the return, gains are taxed at the entered rate, and any employer match is added to each contribution. */
export function investValue(i: OppInput, returnPct: number, withMatch = true): OppValue {
  const months = Math.round(num(i.years) * 12); const r = monthlyRate(returnPct - num(i.feePct)); const k = 1 + (withMatch ? num(i.matchPct) : 0) / 100;
  let b = num(i.amount) * k; for (let t = 0; t < months; t++) b = b * (1 + r) + num(i.monthly) * k;
  return pack(b, (num(i.amount) + num(i.monthly) * months) * k, 0, 0, i);
}
/**
 * Paying a debt down instead. Both paths spend the same cash every month: the regular payment plus the same contribution.
 * Once the debt is gone, the freed payment and the contribution are invested, so nothing is counted twice.
 */
export function debtValue(d: OppDebt, i: OppInput, returnPct: number): OppValue {
  const months = Math.round(num(i.years) * 12); const r = num(d.ratePct) / 1200; const ri = monthlyRate(returnPct - num(i.feePct));
  let b0 = Math.max(0, num(d.balance)); let b1 = b0; let int0 = 0; let int1 = 0; let payoff: number | null = null;
  const lump = Math.min(b1, num(i.amount)); b1 -= lump; let inv = num(i.amount) - lump; let basis = inv;
  for (let t = 1; t <= months; t++) {
    const a0 = b0 * r; const a1 = b1 * r; int0 += a0; int1 += a1;
    const p0 = Math.min(num(d.payment), b0 + a0); b0 = b0 + a0 - p0;
    const avail = p0 + num(i.monthly); const p1 = Math.min(avail, b1 + a1); b1 = b1 + a1 - p1;
    inv = inv * (1 + ri) + (avail - p1); basis += avail - p1;
    if (b1 <= 0.005 && payoff == null) payoff = t;
  }
  return pack(inv, basis, b0 - b1, int0 - int1, i, payoff);
}
export interface OppRow { key: string; label: string; kind: 'INVEST' | 'MORTGAGE' | 'DEBT' | 'CASH'; liquidity: string; note?: string; values: OppValue[] }
/** Every option uses the same horizon and the same contributions. Liquid balances and home equity are reported apart. */
export function compareOptions(i: OppInput, debts: OppDebt[], sets: AssumptionSet[] = DEFAULT_SETS) {
  const months = Math.round(num(i.years) * 12); const contributed = cents(num(i.amount) + num(i.monthly) * months);
  const rows: OppRow[] = [{ key: 'invest', label: num(i.matchPct) > 0 ? `Invest it (with ${num(i.matchPct)}% employer match)` : 'Invest it', kind: 'INVEST', liquidity: 'Liquid, value can fall', values: sets.map((s) => investValue(i, s.returnPct)) }];
  for (const d of debts) if (num(d.balance) > 0) rows.push({ key: d.key, label: d.mortgage ? `Extra principal on ${d.label}` : `Pay down ${d.label}`, kind: d.mortgage ? 'MORTGAGE' : 'DEBT', liquidity: d.mortgage ? 'Home equity, not liquid' : 'Debt reduction, not liquid', note: d.note, values: sets.map((s) => debtValue(d, i, s.returnPct)) });
  if (i.cashRatePct != null) rows.push({ key: 'cash', label: 'Hold it as cash', kind: 'CASH', liquidity: 'Liquid, stable', values: sets.map(() => investValue({ ...i, feePct: 0 }, num(i.cashRatePct), false)) });
  return { months, contributed, sets, rows };
}

// ---- Debt optimizer ----
export type DebtMethod = 'SNOWBALL' | 'AVALANCHE' | 'CASHFLOW' | 'MARGINAL' | 'OPPORTUNITY' | 'CUSTOM';
export const METHOD_LABEL: Record<DebtMethod, string> = { SNOWBALL: 'Debt snowball', AVALANCHE: 'Debt avalanche', CASHFLOW: 'Cash flow recovery', MARGINAL: 'Highest interest savings', OPPORTUNITY: 'Opportunity cost', CUSTOM: 'Your own order' };
export const METHOD_HELP: Record<DebtMethod, string> = {
  SNOWBALL: 'Smallest balance first.', AVALANCHE: 'Highest current rate first.', CASHFLOW: 'Whichever frees a monthly payment soonest.',
  MARGINAL: 'Highest lasting rate first; looks past promotional rates and does not prepay debts awaiting forgiveness.', OPPORTUNITY: 'Only speeds up debts that cost more than the investment return; the rest is invested. Debts awaiting forgiveness are not prepaid.', CUSTOM: 'The order you set.',
};
export interface OptDebt {
  id: string; label: string; balance: number; ratePct: number; payment: number; promoRatePct?: number | null; /** YYYY-MM, last promotional month */ promoEnds?: string | null;
  /** YYYY-MM the remaining balance is expected to be forgiven. An expectation, not a guarantee. */ forgivenessMonth?: string | null; noPrepay?: boolean; secured?: boolean; variable?: boolean; business?: boolean;
}
export interface OptOptions { start: string; order?: string[]; investReturnPct?: number; horizonMonths?: number }
export function optimizeDebts(debts: OptDebt[], extra: number, method: DebtMethod, o: OptOptions) {
  const list = debts.filter((d) => num(d.balance) > 0).map((d) => ({ ...d, bal: num(d.balance), done: null as string | null }));
  const horizon = Math.max(1, Math.round(o.horizonMonths ?? 120)); const ri = monthlyRate(num(o.investReturnPct)); const budget = list.reduce((t, d) => t + num(d.payment), 0) + Math.max(0, extra);
  const rateAt = (d: OptDebt, month: string) => (d.promoRatePct != null && d.promoEnds && month <= d.promoEnds ? num(d.promoRatePct) : num(d.ratePct));
  const score = (d: (typeof list)[number], month: string) => {
    switch (method) {
      case 'SNOWBALL': return -d.bal;
      case 'AVALANCHE': return rateAt(d, month);
      case 'CASHFLOW': return num(d.payment) / d.bal;
      case 'CUSTOM': { const k = (o.order ?? []).indexOf(d.id); return k < 0 ? -1e9 : -k; }
      default: return num(d.ratePct);
    }
  };
  const smart = method === 'MARGINAL' || method === 'OPPORTUNITY';
  let inv = 0; let interest = 0; let forgiven = 0; let debtFree: string | null = null; let months = 0; let snap: { invested: number; remaining: number } | null = null;
  const releases: { month: string; label: string; payment: number; forgiven: boolean }[] = []; let firstOrder: string[] | null = null;
  const close = (d: (typeof list)[number], month: string, wasForgiven: boolean) => { d.bal = 0; d.done = month; releases.push({ month, label: d.label, payment: cents(num(d.payment)), forgiven: wasForgiven }); };
  for (let t = 0; t < 720; t++) {
    const month = addMonths(o.start, t); let pool = budget;
    for (const d of list) if (d.bal > 0 && d.forgivenessMonth && month >= d.forgivenessMonth) { forgiven += d.bal; close(d, month, true); }
    for (const d of list) if (d.bal > 0) { const a = (d.bal * rateAt(d, month)) / 1200; interest += a; d.bal += a; const p = Math.min(num(d.payment), d.bal); d.bal -= p; pool -= p; }
    const targets = list.filter((d) => d.bal > 0.005 && !d.noPrepay && (!smart || !d.forgivenessMonth) && (method !== 'OPPORTUNITY' || score(d, month) > num(o.investReturnPct))).sort((a, b) => score(b, month) - score(a, month));
    if (!firstOrder) firstOrder = targets.map((d) => d.label);
    for (const d of targets) { if (pool <= 0) break; const p = Math.min(pool, d.bal); d.bal -= p; pool -= p; }
    for (const d of list) if (!d.done && d.bal <= 0.005) close(d, month, false);
    inv = inv * (1 + ri) + Math.max(0, pool);
    const open = list.some((d) => d.bal > 0);
    if (!open && !debtFree) { debtFree = month; months = t + 1; }
    if (t + 1 === horizon) snap = { invested: inv, remaining: list.reduce((s, d) => s + d.bal, 0) };
    if (!open && snap) break;
  }
  const s = snap ?? { invested: inv, remaining: list.reduce((t, d) => t + d.bal, 0) };
  return {
    method, debtFreeMonth: debtFree, months: debtFree ? months : null, totalInterest: cents(interest), forgiven: cents(forgiven), monthlyBudget: cents(budget),
    investedAtHorizon: cents(s.invested), remainingAtHorizon: cents(s.remaining), /** Invested balance less debt still owed at the horizon. */ position: cents(s.invested - s.remaining),
    releases, order: firstOrder ?? [], firstRelease: releases[0] ?? null,
  };
}
export type OptResult = ReturnType<typeof optimizeDebts>;
export const compareMethods = (debts: OptDebt[], extra: number, o: OptOptions) =>
  (Object.keys(METHOD_LABEL) as DebtMethod[]).filter((m) => m !== 'CUSTOM' || (o.order?.length ?? 0) > 0).map((m) => optimizeDebts(debts, extra, m, o));

// ---- Funding conflict detector ----
export type Funding = 'SURPLUS' | 'REFUND' | 'RAISE' | 'REDIRECT' | 'OTHER';
/** Where a strategy's money comes from. A blank source is treated as the monthly surplus. */
export function fundingOf(s: Strategy): Funding {
  if (s.kind === 'RAISE_SHARE') return 'RAISE'; if (s.kind === 'SURPLUS_PCT') return 'SURPLUS'; if (s.kind === 'DEBT_REDIRECT') return 'REDIRECT';
  const src = norm(s.source);
  if (/refund|tax return/.test(src)) return 'REFUND'; if (/raise|salary increase/.test(src)) return 'RAISE';
  return !src || /surplus|budget|paycheck|take-home|take home/.test(src) ? 'SURPLUS' : 'OTHER';
}
export type ConflictKind = 'DUPLICATE' | 'REFUND_OVERALLOCATED' | 'PAYMENTS_EXCEED_SURPLUS' | 'UNFUNDED_PAYMENT' | 'NEGATIVE_CASH_FLOW' | 'MULTIPLE_GOALS' | 'LOW_RESERVE' | 'OPTIMISTIC_RAISE' | 'MISSING_DETAILS';
export type ConflictFix = 'DEDUPE' | 'PAUSE' | 'EDIT' | 'DISCOVERY';
export interface Conflict { id: string; kind: ConflictKind; severity: 'high' | 'medium'; title: string; message: string; amount?: number; year?: number; strategyIds: string[]; fix: ConflictFix; step?: string }
export interface RefundPlan { year?: number | null; amount?: number | null; toMortgage?: boolean | null; otherGoal?: string }
export interface ConflictInput {
  loan: Loan | null; strategies: Strategy[]; ctx: IncomeContext; refunds?: RefundPlan[]; /** Planning estimate used for years without their own entry. */ refundEstimate?: number | null;
  reserve?: { balance?: number | null; minimum?: number | null }; /** Calendar years checked, starting with the first payment year. */ years?: number; /** Raise assumptions above this are flagged. */ maxRaisePct?: number;
}
export function detectConflicts(i: ConflictInput) {
  const out: Conflict[] = []; const unchecked: string[] = []; const all = i.strategies; const { counted, duplicates } = countedStrategies(all);
  const start = i.loan?.start ?? counted.map((s) => s.start).filter(Boolean).sort()[0] ?? null; const span = i.years ?? 3;
  const add = (c: Omit<Conflict, 'id'>) => out.push({ ...c, id: `${c.kind}:${c.year ?? ''}:${c.strategyIds.join(',')}` });

  if (!i.loan) add({ kind: 'MISSING_DETAILS', severity: 'high', title: 'Loan terms are missing', message: 'There is no loan balance, rate, term and first payment date on record, so payoff dates cannot be projected.', strategyIds: [], fix: 'DISCOVERY', step: 'mortgage' });
  for (const s of all) {
    if (s.active === false || s.status === 'Canceled' || s.status === 'Postponed') continue; const missing: string[] = [];
    if (!s.kind) missing.push('a payment type');
    else if (s.kind === 'RAISE_SHARE' || s.kind === 'SURPLUS_PCT') { if (!(num(s.pct) > 0)) missing.push('a percentage'); }
    else if (s.kind === 'CUSTOM') { if (!(s.custom ?? []).length || (s.custom ?? []).some((c) => !c.month || !(num(c.amount) > 0))) missing.push('a month and amount for every payment date'); }
    else { if (!(num(s.amount) > 0)) missing.push('an amount'); if (s.kind === 'ONE_TIME' && !s.start) missing.push('a payment month'); if (s.kind === 'ALTERNATING_ANNUAL' && s.altAmount == null) missing.push('the alternate-year amount'); }
    if (s.kind === 'RAISE_SHARE' && i.ctx.takeHome == null) missing.push('your take-home pay (in Financial Discovery)');
    if (missing.length) add({ kind: 'MISSING_DETAILS', severity: 'medium', title: `${nameOf(s)} is incomplete`, message: `It needs ${missing.join(' and ')} before it can be counted correctly.`, strategyIds: [s.id], fix: 'EDIT' });
  }
  for (const d of duplicates) { const dup = all.find((s) => s.id === d.id)!; const first = all.find((s) => s.id === d.of)!; const contributors = norm(dup.contributor) !== norm(first.contributor);
    add({ kind: 'DUPLICATE', severity: 'high', title: fundingOf(dup) === 'REFUND' ? 'Tax refund entered twice' : contributors ? 'Household contribution entered twice' : 'Payment entered twice',
      message: `"${nameOf(dup)}" and "${nameOf(first)}" use the same funding source, amount and schedule${contributors ? ' under different household members' : ''}. It is counted once until you confirm they are separate payments.`, strategyIds: [d.id, d.of], fix: 'DEDUPE' }); }

  if (start) {
    const y0 = yearOf(start); const monthsOf = (y: number) => Array.from({ length: 12 }, (_, k) => `${y}-${String(k + 1).padStart(2, '0')}`).filter((m) => m >= start);
    const amountIn = (s: Strategy, y: number) => monthsOf(y).reduce((t, m) => t + Math.max(0, strategyAmount(s, m, i.ctx, start)), 0);
    // Tax refunds: planned uses against the refund expected for that year.
    const refundUsers = counted.filter((s) => fundingOf(s) === 'REFUND');
    if (refundUsers.length) { let checked = false;
      for (let y = y0; y < y0 + span; y++) {
        const entry = (i.refunds ?? []).find((r) => num(r.year) === y); const available = entry?.amount != null ? num(entry.amount) : i.refundEstimate != null ? num(i.refundEstimate) : null;
        if (available == null) continue; checked = true;
        const uses = refundUsers.map((s) => ({ s, a: amountIn(s, y) })).filter((u) => u.a > 0); const elsewhere = entry && entry.toMortgage === false ? num(entry.amount) : 0;
        const total = uses.reduce((t, u) => t + u.a, 0) + elsewhere; const excess = cents(total - available);
        if (excess > 0.5 && uses.length) { const goals = [...uses.map((u) => `"${nameOf(u.s)}"`), ...(elsewhere ? [entry?.otherGoal?.trim() || 'another goal'] : [])];
          add({ kind: 'REFUND_OVERALLOCATED', severity: 'high', year: y, amount: excess, title: `${y} tax refund is assigned more than once`, strategyIds: uses.map((u) => u.s.id), fix: 'PAUSE',
            message: `Your expected ${money(available)} tax refund for ${y} is assigned to ${goals.join(' and ')}. Planned allocations exceed the refund by ${money(excess)}.` }); }
      }
      if (!checked) unchecked.push('Tax refunds: no expected refund amount is recorded, so refund-funded payments are not checked.');
    }
    // Monthly surplus: yearly total, then month-by-month so a lump payment is not due before it has been set aside.
    const surplusUsers = counted.filter((s) => fundingOf(s) === 'SURPLUS');
    if (i.ctx.surplus == null) { if (surplusUsers.length) unchecked.push('Monthly surplus: none is recorded, so affordability is not checked.'); }
    else if (num(i.ctx.surplus) < 0) add({ kind: 'NEGATIVE_CASH_FLOW', severity: 'high', amount: cents(-num(i.ctx.surplus)), title: 'Monthly cash flow is negative', message: `Your recorded budget is ${money(-num(i.ctx.surplus))} a month short before any extra payment. Extra principal should wait until the budget balances.`, strategyIds: surplusUsers.map((s) => s.id), fix: 'DISCOVERY', step: 'income' });
    else if (surplusUsers.length) { const surplus = num(i.ctx.surplus); let flaggedYear: number | null = null;
      for (let y = y0; y < y0 + span && flaggedYear == null; y++) { const months = monthsOf(y); const planned = surplusUsers.reduce((t, s) => t + amountIn(s, y), 0); const excess = cents(planned - surplus * months.length);
        if (excess > 0.5) { flaggedYear = y; add({ kind: 'PAYMENTS_EXCEED_SURPLUS', severity: 'high', year: y, amount: excess, title: 'Planned payments exceed your monthly surplus', strategyIds: surplusUsers.filter((s) => amountIn(s, y) > 0).map((s) => s.id), fix: 'PAUSE',
          message: `In ${y}, payments funded from your monthly surplus total ${money(planned)}, which is ${money(excess)} more than the ${money(surplus * months.length)} your recorded surplus of ${money(surplus)} a month provides.` }); } }
      if (flaggedYear == null) { let cash = 0;
        for (let k = 0; k < span * 12; k++) { const m = addMonths(start, k); const due = surplusUsers.map((s) => ({ s, a: Math.max(0, strategyAmount(s, m, i.ctx, start)) })).filter((u) => u.a > 0); cash += surplus - due.reduce((t, u) => t + u.a, 0);
          if (cash < -0.5) { const biggest = due.sort((a, b) => b.a - a.a)[0]; add({ kind: 'UNFUNDED_PAYMENT', severity: 'medium', year: yearOf(m), amount: cents(-cash), title: 'A payment is due before it is saved up', strategyIds: biggest ? [biggest.s.id] : [], fix: 'EDIT',
            message: `By ${m}, payments funded from your surplus are ${money(-cash)} ahead of what the surplus has set aside${biggest ? `, mainly "${nameOf(biggest.s)}"` : ''}. Move the payment later or start setting money aside sooner.` }); break; } } }
    }
    // One named source feeding more than one goal, where no available amount is known.
    const bySource = new Map<string, Strategy[]>(); for (const s of counted) if (fundingOf(s) === 'OTHER') bySource.set(norm(s.source), [...(bySource.get(norm(s.source)) ?? []), s]);
    for (const [, group] of bySource) { const goals = new Set(group.map((s) => norm(s.targetDebt)));
      if (goals.size > 1) add({ kind: 'MULTIPLE_GOALS', severity: 'medium', title: `"${group[0].source!.trim()}" funds more than one goal`, message: `${group.map((s) => `"${nameOf(s)}"`).join(' and ')} draw on the same source for different goals. Confirm it can cover both; no available amount is recorded for it.`, strategyIds: group.map((s) => s.id), fix: 'EDIT' });
      else unchecked.push(`"${group[0].source!.trim()}": no available amount is recorded, so payments from it are not checked.`); }
  }
  const raiseUsers = counted.filter((s) => fundingOf(s) === 'RAISE'); const limit = i.maxRaisePct ?? 5;
  if (raiseUsers.length && num(i.ctx.raisePct) > limit) add({ kind: 'OPTIMISTIC_RAISE', severity: 'medium', title: 'Raise assumption looks optimistic', message: `The plan assumes a ${num(i.ctx.raisePct)}% raise every year. Raises above ${limit}% a year are unusual to sustain; a smaller figure gives a safer payoff date.`, strategyIds: raiseUsers.map((s) => s.id), fix: 'DISCOVERY', step: 'income' });
  if (counted.length) { const bal = i.reserve?.balance; const min = i.reserve?.minimum;
    if (bal == null || min == null) unchecked.push('Emergency reserve: add your balance and minimum reserve in Financial Discovery to check it.');
    else if (num(bal) < num(min)) add({ kind: 'LOW_RESERVE', severity: 'high', amount: cents(num(min) - num(bal)), title: 'Emergency reserve is below your minimum', message: `Your emergency savings of ${money(num(bal))} are ${money(num(min) - num(bal))} under the ${money(num(min))} minimum you set. Build the reserve before sending extra money to principal.`, strategyIds: [], fix: 'DISCOVERY', step: 'goals' }); }
  return { conflicts: out, unchecked: [...new Set(unchecked)], ok: out.length === 0 };
}

// ---- Stress tests ----
export interface Stress {
  noRefundYear?: number | null; raisePct?: number | null; incomeLossPct?: number | null; incomeLossFrom?: string | null; incomeLossMonths?: number | null;
  emergencyAmount?: number | null; emergencyMonth?: string | null; housingIncrease?: number | null; housingFrom?: string | null; skipQuarterlyYear?: number | null;
  contributionChangePct?: number | null; rateIncreasePct?: number | null; projectAmount?: number | null; projectMonth?: string | null; retirementAge?: number | null;
}
export const stressActive = (s: Stress) => Object.values(s).some((v) => v != null && v !== '' && v !== 0);
const isHousehold = (s: Strategy) => !!norm(s.contributor) || /household|partner|spouse/.test(norm(s.source));
const skipYear = (s: Strategy, y: number): Strategy => ({ ...s, skipYears: [...parseList(s.skipYears), y], custom: s.custom?.filter((c) => yearOf(c.month) !== y) });
/**
 * Re-runs a plan under stress. Extra payments funded from the paycheck absorb an income or cost shock first;
 * what they cannot absorb is drawn from the emergency reserve, and anything beyond that is reported as uncovered.
 */
export function stressTest(loan: Loan, strategies: Strategy[], ctx: IncomeContext, s: Stress, o: { reserve?: number | null; minReserve?: number | null; birthDate?: string | null } = {}) {
  const baseline = project(loan, strategies, ctx); const notes: string[] = [];
  let list = countedStrategies(strategies).counted;
  if (s.noRefundYear) list = list.map((x) => (fundingOf(x) === 'REFUND' ? skipYear(x, num(s.noRefundYear)) : x));
  if (s.skipQuarterlyYear) list = list.map((x) => (x.kind === 'QUARTERLY' ? skipYear(x, num(s.skipQuarterlyYear)) : x));
  if (s.contributionChangePct != null && s.contributionChangePct !== 0) { const k = Math.max(0, 1 + num(s.contributionChangePct) / 100); if (!list.some(isHousehold)) notes.push('No strategy names a household contributor, so the contribution change has nothing to apply to.');
    list = list.map((x) => (isHousehold(x) ? { ...x, amount: x.amount == null ? x.amount : num(x.amount) * k, altAmount: x.altAmount == null ? x.altAmount : num(x.altAmount) * k, pct: x.pct == null ? x.pct : num(x.pct) * k, custom: x.custom?.map((c) => ({ ...c, amount: c.amount * k })) } : x)); }
  const ctx2: IncomeContext = s.raisePct != null ? { ...ctx, raisePct: s.raisePct, actualRaises: undefined } : ctx;
  const loan2: Loan = num(s.rateIncreasePct) ? { ...loan, ratePct: num(loan.ratePct) + num(s.rateIncreasePct), payment: null } : loan;
  if (num(s.rateIncreasePct)) notes.push('The higher rate is applied from the first payment with the payment recalculated. A fixed-rate loan would not change.');
  if (num(s.incomeLossPct) && ctx.takeHome == null) notes.push('Take-home pay is not recorded, so the income reduction could not be applied.');
  const lossFrom = s.incomeLossFrom || loan.start; const lossTo = addMonths(lossFrom, Math.max(1, num(s.incomeLossMonths) || 1) - 1);
  let reserve = Math.max(0, num(o.reserve)); let reserveUsed = 0; let uncovered = 0; let carry = 0; let firstShort: string | null = null; let lost = 0;
  const custom: { month: string; amount: number }[] = [];
  for (let k = 0; k < Math.max(0, Math.round(num(loan.termMonths))); k++) {
    const month = addMonths(loan.start, k); let paycheck = 0; let other = 0;
    for (const x of list) { const a = Math.max(0, strategyAmount(x, month, ctx2, loan.start)); if (fundingOf(x) === 'REFUND' || fundingOf(x) === 'OTHER') other += a; else paycheck += a; }
    let hit = (num(s.incomeLossPct) && month >= lossFrom && month <= lossTo ? (num(ctx.takeHome) * num(s.incomeLossPct)) / 100 : 0) + (num(s.housingIncrease) && month >= (s.housingFrom || loan.start) ? num(s.housingIncrease) : 0);
    if (num(s.emergencyAmount) && month === (s.emergencyMonth || loan.start)) { const fromReserve = Math.min(reserve, num(s.emergencyAmount)); reserve -= fromReserve; reserveUsed += fromReserve; carry += num(s.emergencyAmount) - fromReserve; }
    if (num(s.projectAmount) && month === (s.projectMonth || loan.start)) carry += num(s.projectAmount);
    const absorbed = Math.min(hit, paycheck); hit -= absorbed; paycheck -= absorbed;
    if (hit > 0) { const draw = Math.min(reserve, hit); reserve -= draw; reserveUsed += draw; if (hit - draw > 0.005) { uncovered += hit - draw; firstShort ??= month; } }
    const repay = Math.min(carry, paycheck); carry -= repay; paycheck -= repay; lost += absorbed + repay;
    if (paycheck + other > 0) custom.push({ month, amount: paycheck + other });
  }
  const stressed = project(loan2, custom.length ? [{ id: '__stress', name: 'Plan under stress', kind: 'CUSTOM', custom, active: true }] : [], {});
  const retire = o.birthDate && num(s.retirementAge) > 0 ? `${Number(o.birthDate.slice(0, 4)) + num(s.retirementAge)}-${o.birthDate.slice(5, 7)}` : null;
  const balanceAt = (p: ReturnType<typeof project>, m: string) => (m < loan.start ? num(loan.balance) : p.rows.find((r) => r.month === m)?.balance ?? 0);
  if (num(s.retirementAge) > 0 && !o.birthDate) notes.push('A birth date is not on record, so the balance at retirement could not be worked out.');
  return {
    baseline: { payoffMonth: baseline.payoffMonth, months: baseline.months, totalInterest: baseline.totalInterest, payment: baseline.payment },
    stressed: { payoffMonth: stressed.payoffMonth, months: stressed.months, totalInterest: stressed.totalInterest, payment: stressed.payment, paidOff: stressed.paidOff },
    monthsLater: stressed.months - baseline.months, extraInterest: cents(stressed.totalInterest - baseline.totalInterest), paymentChange: cents(stressed.payment - baseline.payment),
    extraPrincipalLost: cents(lost), reserveUsed: cents(reserveUsed), reserveLeft: cents(reserve), belowMinimum: o.minReserve != null && reserveUsed > 0 && reserve < num(o.minReserve),
    uncovered: cents(uncovered), firstShortMonth: firstShort, unrecoveredCost: cents(carry),
    retirement: retire ? { month: retire, baselineBalance: balanceAt(baseline, retire), stressedBalance: balanceAt(stressed, retire) } : null, notes,
  };
}
export const paymentFor = (loan: Loan) => (num(loan.payment) > 0 ? num(loan.payment) : exactPayment(num(loan.balance), num(loan.ratePct), Math.round(num(loan.termMonths))));
