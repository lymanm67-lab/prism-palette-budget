// Future Financial Milestones and cash-flow redirection. Pure and tested.
// A milestone releases cash from a date; allocations say where each released dollar goes. Mortgage dollars run through the shared
// calculator on top of the existing payment strategies, so nothing is counted twice. Projected dates are never confirmed events.
import { cents, addMonths, monthDiff } from './core';
import { project, countedStrategies, strategyAmount, type Loan, type Strategy, type IncomeContext } from './engine';

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const has = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const ym = (d?: string | null) => (d && /^\d{4}-\d{2}/.test(d) ? d.slice(0, 7) : null);

export const MILESTONE_CATEGORIES = [
  'Student loan forgiveness', 'Public Service Loan Forgiveness (PSLF)', 'Automobile loan payoff', 'Personal loan payoff', 'Retirement loan payoff', 'Credit card payoff', 'Business loan payoff',
  'Debt settlement completion', 'Salary increase', 'Promotion or bonus', 'Social Security benefits', 'Pension income', 'Tax refund', 'Insurance obligation ends', 'Retirement contribution change',
  'Rental income', 'Business or consulting income', 'Other recurring obligation',
] as const;
/** New money arriving starts in its own month; a payment that ends frees its cash the month after. */
const INCOME = new Set(['Salary increase', 'Promotion or bonus', 'Social Security benefits', 'Pension income', 'Tax refund', 'Rental income', 'Business or consulting income']);
const FORGIVENESS = new Set(['Student loan forgiveness', 'Public Service Loan Forgiveness (PSLF)', 'Debt settlement completion']);
export const isForgiveness = (category?: string | null) => FORGIVENESS.has(category ?? '');

export type Bucket = 'MORTGAGE' | 'DEBT' | 'RETIREMENT' | 'INVESTED' | 'SAVINGS' | 'SPENT';
export const BUCKET_LABEL: Record<Bucket, string> = { MORTGAGE: 'Mortgage principal', DEBT: 'Other debt', RETIREMENT: 'Retirement and HSA', INVESTED: 'Other investments', SAVINGS: 'Savings and set-aside goals', SPENT: 'Spending or not assigned' };
export const DESTINATIONS = ['Mortgage principal', 'Other outstanding debt', 'Retirement investments', 'Emergency savings', 'Health Savings Account', 'Home improvement projects', 'Business investments', 'Vacation savings', 'General savings', 'Discretionary spending', 'Custom goal'] as const;
export const AFTER_DESTINATIONS = ['Retirement investments', 'Brokerage investments', 'Savings', 'Home improvements', 'Travel', 'Business development', 'Charitable giving', 'Legacy and estate planning'] as const;
const BUCKETS: Record<string, Bucket> = {
  'Mortgage principal': 'MORTGAGE', 'Other outstanding debt': 'DEBT', 'Retirement investments': 'RETIREMENT', 'Health Savings Account': 'RETIREMENT',
  'Business investments': 'INVESTED', 'Brokerage investments': 'INVESTED', 'Business development': 'INVESTED', 'Legacy and estate planning': 'INVESTED',
  'Emergency savings': 'SAVINGS', 'Vacation savings': 'SAVINGS', 'General savings': 'SAVINGS', Savings: 'SAVINGS', 'Home improvement projects': 'SAVINGS', 'Home improvements': 'SAVINGS', 'Custom goal': 'SAVINGS',
  'Discretionary spending': 'SPENT', Travel: 'SPENT', 'Charitable giving': 'SPENT',
};
export const bucketOf = (destination?: string | null): Bucket => BUCKETS[destination ?? ''] ?? 'SPENT';

export interface Allocation { id: string; destination?: string | null; /** Name of a custom goal */ custom?: string; mode?: 'PCT' | 'USD' | null; value?: number | null }
export interface FileRef { path: string; name: string; kind?: string }
export interface Milestone {
  id: string; name?: string; category?: string | null; /** Household, or the person it belongs to */ owner?: string;
  /** Expected completion month, YYYY-MM */ expected?: string | null; balance?: number | null; obligation?: number | null; released?: number | null;
  /** 0–100 */ confidence?: number | null; oneTime?: boolean | null; status?: 'Planned' | 'Confirmed' | null; /** Actual completion month */ actual?: string | null;
  /** Month the cash is first available, when it differs from the month after completion */ redirectFrom?: string | null;
  linkedDebtId?: string | null; allocations?: Allocation[]; files?: FileRef[]; notes?: string;
}
export const releasedOf = (m: Milestone) => (has(m.released) ? Math.max(0, m.released) : Math.max(0, num(m.obligation)));
export const isConfirmed = (m: Milestone) => m.status === 'Confirmed';

/** First month the released cash can be used. Delays apply only to milestones that are not confirmed. */
export function startOf(m: Milestone, delay = 0): string | null {
  const date = ym(isConfirmed(m) && m.actual ? m.actual : m.expected); const set = ym(m.redirectFrom);
  const base = set ?? (date ? (m.oneTime || INCOME.has(m.category ?? '') ? date : addMonths(date, 1)) : null);
  return base && !isConfirmed(m) && delay > 0 ? addMonths(base, delay) : base;
}

// ---- Allocations ----
export interface Part { id: string; destination: string; label: string; bucket: Bucket; amount: number; pct: number }
/** Splits released cash across destinations. Each row is cut back to what is left, so a dollar can never be assigned twice. */
export function splitAllocations(released: number, allocations: Allocation[] = []) {
  const total = Math.max(0, num(released)); let left = total; let asked = 0; const parts: Part[] = [];
  for (const a of allocations) {
    if (!a.destination || !(num(a.value) > 0)) continue;
    const want = a.mode === 'USD' ? num(a.value) : (total * num(a.value)) / 100; asked += want;
    const amount = cents(Math.min(want, left)); left = Math.max(0, left - amount); if (!(amount > 0)) continue;
    parts.push({ id: a.id, destination: a.destination, label: a.destination === 'Custom goal' && a.custom?.trim() ? a.custom.trim() : a.destination, bucket: bucketOf(a.destination), amount, pct: total > 0 ? cents((amount / total) * 100) : 0 });
  }
  const allocated = cents(parts.reduce((t, x) => t + x.amount, 0));
  return { parts, allocated, unallocated: cents(total - allocated), pct: total > 0 ? cents((allocated / total) * 100) : 0, over: asked > total + 0.005 };
}
/** The most one row may hold given the others: its own share plus whatever is still unassigned. */
export function maxFor(released: number, allocations: Allocation[], id: string) {
  const total = Math.max(0, num(released)); const others = splitAllocations(total, allocations.filter((a) => a.id !== id)).allocated; const room = Math.max(0, cents(total - others));
  const row = allocations.find((a) => a.id === id); return row?.mode === 'USD' ? room : total > 0 ? Math.floor((room / total) * 10000) / 100 : 0;
}
/** Sets one row, cut back to the room left, so a milestone never exceeds 100% of its cash. */
export function setAllocation(released: number, allocations: Allocation[], id: string, patch: Partial<Allocation>) {
  const next = allocations.map((a) => (a.id === id ? { ...a, ...patch } : a)); const row = next.find((a) => a.id === id); if (!row || !has(row.value)) return { allocations: next, trimmed: false };
  const max = maxFor(released, next, id); if (row.value <= max + 1e-9) return { allocations: next, trimmed: false };
  return { allocations: next.map((a) => (a.id === id ? { ...a, value: max } : a)), trimmed: true };
}

// ---- Flows ----
export interface Flow { id: string; name: string; category: string; start: string; oneTime: boolean; released: number; confirmed: boolean; confidence: number | null; parts: Part[]; unallocated: number; mortgage: number }
export interface FlowOptions { /** Months of delay for forgiveness milestones that are not confirmed */ delay?: number; /** 'confirmed' leaves projected milestones out */ include?: 'all' | 'confirmed'; override?: (m: Milestone) => Allocation[] | null | undefined }
/** Every milestone with a date and an amount becomes a cash flow with its own start and split. */
export function milestoneFlows(list: Milestone[], o: FlowOptions = {}): Flow[] {
  const out: Flow[] = [];
  for (const m of list) {
    if (o.include === 'confirmed' && !isConfirmed(m)) continue;
    const start = startOf(m, isForgiveness(m.category) ? num(o.delay) : 0); const released = releasedOf(m); if (!start || !(released > 0)) continue;
    const s = splitAllocations(released, o.override?.(m) ?? m.allocations ?? []);
    out.push({ id: m.id, name: m.name?.trim() || m.category || 'Milestone', category: m.category ?? '', start, oneTime: !!m.oneTime, released: cents(released), confirmed: isConfirmed(m), confidence: has(m.confidence) ? m.confidence : null,
      parts: s.parts, unallocated: s.unallocated, mortgage: cents(s.parts.filter((x) => x.bucket === 'MORTGAGE').reduce((t, x) => t + x.amount, 0)) });
  }
  return out.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}
export const flowActive = (f: Flow, month: string) => (f.oneTime ? month === f.start : month >= f.start);
/** Recurring released cash stacked across milestones: now confirmed, still projected, and its yearly equivalent. */
export function stacked(flows: Flow[], month?: string) {
  const live = flows.filter((f) => !f.oneTime && (!month || f.start <= month)); const sum = (l: Flow[]) => cents(l.reduce((t, f) => t + f.released, 0));
  const monthly = sum(live); const byDestination: Record<string, number> = {};
  for (const f of live) { for (const x of f.parts) byDestination[x.label] = cents((byDestination[x.label] ?? 0) + x.amount); if (f.unallocated > 0) byDestination['Not assigned'] = cents((byDestination['Not assigned'] ?? 0) + f.unallocated); }
  return { monthly, annual: cents(monthly * 12), confirmed: sum(live.filter((f) => f.confirmed)), projected: sum(live.filter((f) => !f.confirmed)), unallocated: cents(live.reduce((t, f) => t + f.unallocated, 0)), byDestination };
}

const sourceOf = (f: Flow) => `Milestone: ${f.name}`;
/** The mortgage share of each flow as one payment strategy with a fixed id, added on top of the existing strategies. */
export function flowStrategies(flows: Flow[], mortgageLabel = 'Mortgage', bump = 0): Strategy[] {
  return flows.filter((f) => f.mortgage > 0).map((f) => ({ id: `milestone-${f.id}`, name: sourceOf(f), kind: f.oneTime ? 'ONE_TIME' : 'DEBT_REDIRECT', amount: f.mortgage + (f.oneTime ? 0 : bump), start: f.start, source: sourceOf(f), targetDebt: mortgageLabel, active: true, status: 'Planned', distinct: true }));
}
/** Removes earlier copies of the same money — a milestone already added as a strategy, or its debt's freed payment — so it is counted once. */
export function withoutMilestoneCopies(strategies: Strategy[], milestones: Milestone[]) {
  const linked = new Set(milestones.filter((m) => m.linkedDebtId).map((m) => `recovery-${m.linkedDebtId}`));
  const removed = strategies.filter((s) => s.id.startsWith('milestone-') || linked.has(s.id));
  return { base: strategies.filter((s) => !removed.includes(s)), removed };
}
/** Milestones that may repeat money a payment strategy already counts (raises and refunds sent to the mortgage). */
export function overlapWarnings(milestones: Milestone[], strategies: Strategy[]) {
  const live = strategies.filter((s) => s.active !== false && s.status !== 'Canceled' && s.status !== 'Postponed'); const out: { id: string; text: string }[] = [];
  for (const m of milestones) {
    if (!splitAllocations(releasedOf(m), m.allocations).parts.some((x) => x.bucket === 'MORTGAGE')) continue;
    const name = m.name?.trim() || m.category || 'This milestone';
    if (m.category === 'Salary increase' && live.some((s) => s.kind === 'RAISE_SHARE')) out.push({ id: m.id, text: `${name} sends a raise to the mortgage, and a payment strategy already sends a share of each raise there. Check that the same raise is not counted twice.` });
    if (m.category === 'Tax refund' && live.some((s) => /refund/i.test(`${s.source ?? ''} ${s.name ?? ''}`))) out.push({ id: m.id, text: `${name} sends a tax refund to the mortgage, and a payment strategy already does. Check that the same refund is not counted twice.` });
  }
  return out;
}

// ---- Mortgage impact ----
const lineOf = (rows: { balance: number }[], balance: number) => { const k = rows.findIndex((r) => r.balance <= balance + 0.005); return k < 0 ? rows.length : k + 1; };
/** Before and after on the shared calculator. Milestone dollars are added to the existing strategies, never in place of them. */
export function mortgageImpact(loan: Loan, base: Strategy[], ctx: IncomeContext, flows: Flow[], mortgageLabel = 'Mortgage', opts: { paused?: (month: string) => boolean } = {}) {
  const ms = flowStrategies(flows, mortgageLabel); const standard = project(loan); const before = project(loan, base, ctx, opts); const after = project(loan, [...base, ...ms], ctx, opts);
  // Existing strategies are counted first and milestone dollars last, so in the final month only cash the loan still needed counts as redirected.
  const counted = countedStrategies(base).counted; const ask = (list: Strategy[], month: string) => list.reduce((t, s) => t + Math.max(0, strategyAmount(s, month, ctx, loan.start)), 0);
  const from = (p: typeof after, list: Strategy[]) => cents(p.rows.reduce((t, r) => t + Math.min(ask(list, r.month), Math.max(0, r.extra - ask(counted, r.month))), 0));
  const redirected = from(after, ms);
  let marginalPerDollar: number | null = null;
  if (redirected > 0 && ms.some((s) => s.kind === 'DEBT_REDIRECT')) { const more = project(loan, [...base, ...flowStrategies(flows, mortgageLabel, 10)], ctx, opts); const d = from(more, flowStrategies(flows, mortgageLabel, 10)) - redirected; marginalPerDollar = d > 0 ? cents((after.totalInterest - more.totalInterest) / d) : null; }
  const first = ms.map((s) => s.start!).sort()[0] ?? null; const row = first ? after.rows.find((r) => r.month === first) : null;
  return {
    standard, before, after, strategies: ms, redirected, firstMonth: first,
    monthlyBoost: cents(ms.filter((s) => s.kind === 'DEBT_REDIRECT').reduce((t, s) => t + num(s.amount), 0)),
    interestAvoided: cents(standard.totalInterest - after.totalInterest), interestAvoidedBefore: cents(standard.totalInterest - before.totalInterest), additionalAvoided: cents(before.totalInterest - after.totalInterest),
    monthsSooner: before.months - after.months, paymentsEliminated: standard.months - after.months,
    perDollar: redirected > 0 ? cents((before.totalInterest - after.totalInterest) / redirected) : null, marginalPerDollar,
    /** Where the balance sits on the original schedule when the first redirected dollar posts. */
    position: row ? { month: row.month, payment: row.n, balance: row.opening, originalLine: lineOf(standard.rows, row.opening), of: standard.months } : null,
  };
}
export type MortgageImpact = ReturnType<typeof mortgageImpact>;

// ---- Student loan forgiveness ----
export interface Pslf {
  balance?: number | null; required?: number | null; completed?: number | null; payment?: number | null; /** Month payments restart, YYYY-MM */ restart?: string | null;
  /** Month the last qualifying payment is expected, when entered by hand */ eligibility?: string | null; /** Month approval is expected, when entered by hand */ approval?: string | null;
  /** Month cash is first redirected, when entered by hand */ redirect?: string | null; /** Date forgiveness was officially confirmed */ confirmedOn?: string | null;
  /** Next employment certification due, YYYY-MM-DD */ certDue?: string | null; milestoneId?: string | null;
}
export const PSLF_DELAYS = [0, 1, 3, 6, 12];
/** Reaching the payment count is not approval, and approval is not confirmed until a confirmation date is recorded. */
export function pslfPlan(p: Pslf, today: string) {
  const now = today.slice(0, 7); const remaining = has(p.required) && has(p.completed) ? Math.max(0, p.required - p.completed) : null;
  const first = ym(p.restart) && ym(p.restart)! > now ? ym(p.restart)! : now;
  const counted = remaining == null ? null : remaining === 0 ? now : addMonths(first, remaining - 1);
  const eligibility = ym(p.eligibility) ?? counted; const confirmed = !!ym(p.confirmedOn);
  const approvalBase = confirmed ? ym(p.confirmedOn)! : ym(p.approval) ?? eligibility;
  const at = (delay: number) => { const approval = approvalBase ? (confirmed ? approvalBase : addMonths(approvalBase, delay)) : null;
    const redirect = ym(p.redirect) ? (confirmed ? ym(p.redirect)! : addMonths(ym(p.redirect)!, delay)) : approval ? addMonths(approval, 1) : null; return { delay, approval, redirect }; };
  const main = at(0); const paymentsLeft = main.approval && main.approval >= first ? monthDiff(first, main.approval) + 1 : main.approval ? 0 : null;
  return {
    remaining, eligibility, eligibilityFrom: ym(p.eligibility) ? 'entered' : counted ? 'counted' : null, approval: main.approval, redirect: main.redirect, confirmed,
    /** A projected date is an estimate until official confirmation is recorded. */ status: confirmed ? 'Confirmed' : main.approval ? 'Estimated' : 'Not enough information',
    paymentsLeft, stillToPay: paymentsLeft != null && has(p.payment) ? cents(paymentsLeft * p.payment) : null, payment: has(p.payment) ? p.payment : null,
    delays: confirmed ? [main] : PSLF_DELAYS.map(at),
  };
}
/** The forgiveness tracker owns its milestone's dates and amount, so the two never disagree. */
export function resolveMilestones(list: Milestone[], pslf: Pslf | null | undefined, today: string): Milestone[] {
  if (!pslf?.milestoneId) return list; const plan = pslfPlan(pslf, today);
  return list.map((m) => (m.id !== pslf.milestoneId ? m : { ...m, expected: plan.approval ?? m.expected, redirectFrom: plan.redirect ?? m.redirectFrom, released: has(pslf.payment) ? pslf.payment : m.released, obligation: has(pslf.payment) ? pslf.payment : m.obligation,
    balance: has(pslf.balance) ? pslf.balance : m.balance, status: plan.confirmed ? 'Confirmed' : 'Planned', actual: plan.confirmed ? ym(pslf.confirmedOn) : null }));
}

// ---- Bringing in debts already on record ----
export interface RecordDebt { id: string; label: string; kind?: string; balance?: number | null; rate?: number | null; payment?: number | null; status?: string; expectedEnd?: string; redirectTo?: string | null; strategy?: string }
const REDIRECT: Record<string, string> = { 'Mortgage principal': 'Mortgage principal', Investments: 'Retirement investments', 'Emergency savings': 'Emergency savings', 'Home improvement goals': 'Home improvement projects', 'SBA principal': 'Other outstanding debt' };
const categoryFor = (d: RecordDebt) => { const t = `${d.kind ?? ''} ${d.label}`; const forgive = /forgiv/i.test(d.status ?? '');
  return /student/i.test(t) ? (/public service|pslf/i.test(`${d.strategy ?? ''} ${t}`) ? 'Public Service Loan Forgiveness (PSLF)' : forgive ? 'Student loan forgiveness' : 'Personal loan payoff') : /retirement|401|403|457/i.test(t) ? 'Retirement loan payoff'
    : /sba|business/i.test(t) ? 'Business loan payoff' : /auto|car|vehicle/i.test(t) ? 'Automobile loan payoff' : /card/i.test(t) ? 'Credit card payoff' : /settle/i.test(t) ? 'Debt settlement completion' : 'Personal loan payoff'; };
/** One milestone per recorded debt that has none yet, using the end date, payment and destination already saved with the debt. */
export function milestonesFromDebts(debts: RecordDebt[], existing: Milestone[], pslf: Pslf = {}) {
  const linked = new Set(existing.map((m) => m.linkedDebtId).filter(Boolean)); let nextPslf: Pslf | null = null;
  const added: Milestone[] = debts.filter((d) => !linked.has(d.id)).map((d) => {
    const category = categoryFor(d); const ended = /confirmed/i.test(d.status ?? ''); const dest = REDIRECT[d.redirectTo ?? ''];
    const m: Milestone = { id: `ms-${d.id}`, name: `${d.label} ${isForgiveness(category) ? 'forgiveness' : 'payoff'}`, category, owner: 'Household', expected: ym(d.expectedEnd), balance: d.balance ?? null, obligation: d.payment ?? null, released: d.payment ?? null,
      confidence: null, status: ended ? 'Confirmed' : 'Planned', actual: ended ? ym(d.expectedEnd) : null, linkedDebtId: d.id, allocations: dest ? [{ id: `a-${d.id}`, destination: dest, mode: 'PCT', value: 100 }] : [], files: [] };
    if (category === 'Public Service Loan Forgiveness (PSLF)' && !pslf.milestoneId && !nextPslf) nextPslf = { ...pslf, balance: pslf.balance ?? d.balance ?? null, payment: pslf.payment ?? d.payment ?? null, approval: pslf.approval ?? ym(d.expectedEnd), milestoneId: m.id };
    return m;
  });
  return { added, pslf: nextPslf as Pslf | null };
}

// ---- Forecast ----
export interface ForecastDebt { id: string; label: string; student?: boolean; balance: number; ratePct?: number | null; payment: number; /** Last month owed, YYYY-MM */ end?: string | null }
export interface ForecastInput {
  /** First month shown, YYYY-MM */ from: string; months: number; loanStart?: string | null; loanBalance?: number; mortgageRows: { month: string; balance: number }[]; /** Required principal and interest */ payment: number;
  homeValue: number; appreciationPct: number; debts: ForecastDebt[]; flows: Flow[];
  retirement: number; retirementMonthly: number; savings: number; savingsMonthly: number; returnPct: number; savingsPct?: number | null;
  /** Where the mortgage payment goes once the loan is gone. Empty means it is invested. */ after?: Allocation[]; /** Extra money leaving savings in a month (an unexpected bill, rising costs). */ draws?: (month: string, k: number) => number;
}
export interface ForecastPoint { month: string; mortgage: number; /** All debts other than the mortgage */ otherDebt: number; /** The student-loan part of otherDebt */ studentDebt: number; /** Paid into retirement this month, redirected cash included */ toRetirement: number; homeValue: number; equity: number; retirement: number; invested: number; savings: number; netWorth: number; released: number; available: number; freed: number }
const monthly = (pct: number) => Math.pow(1 + num(pct) / 100, 1 / 12) - 1;
/**
 * Month-by-month household forecast. Mortgage balances come from the schedule already calculated; released cash goes only where it was
 * assigned, and unassigned cash is treated as spent. Returns are assumptions, not guarantees.
 */
export function forecast(i: ForecastInput) {
  const rows = new Map(i.mortgageRows.map((r) => [r.month, r.balance])); const hasLoan = i.mortgageRows.length > 0; const payoff = hasLoan ? i.mortgageRows[i.mortgageRows.length - 1].month : null;
  const first = i.loanStart ?? i.mortgageRows[0]?.month ?? i.from; const ri = monthly(i.returnPct); const rs = monthly(num(i.savingsPct)); const ra = monthly(i.appreciationPct);
  const debts = i.debts.map((d) => ({ ...d, b: Math.max(0, num(d.balance)), r: num(d.ratePct) / 1200 }));
  let retirement = num(i.retirement); let invested = 0; let savings = num(i.savings); let value = num(i.homeValue); const points: ForecastPoint[] = [];
  const totals: Record<Bucket, number> = { MORTGAGE: 0, DEBT: 0, RETIREMENT: 0, INVESTED: 0, SAVINGS: 0, SPENT: 0 }; let releasedTotal = 0; let debtFreeMonth: string | null = null;
  for (let k = 0; k < i.months; k++) {
    const month = addMonths(i.from, k); const gone = !hasLoan || (payoff != null && month > payoff); const closing = gone || month === payoff; // the last payment is covered by the regular payment and existing extras
    const mortgage = !hasLoan ? 0 : month < first ? num(i.loanBalance) : rows.get(month) ?? 0;
    for (const d of debts) { if (d.b <= 0) continue; if (d.end && month > d.end) d.b = 0; else d.b = Math.max(0, d.b * (1 + d.r) - num(d.payment)); }
    const add: Record<Bucket, number> = { MORTGAGE: 0, DEBT: 0, RETIREMENT: 0, INVESTED: 0, SAVINGS: 0, SPENT: 0 }; let released = 0; let freed = hasLoan && gone ? num(i.payment) : 0;
    for (const f of i.flows) { if (!flowActive(f, month)) continue; released += f.released; add.SPENT += f.unallocated;
      for (const x of f.parts) { if (x.bucket === 'MORTGAGE' && closing) freed += x.amount; else add[x.bucket] += x.amount; } }
    if (freed > 0) { const s = i.after?.length ? splitAllocations(freed, i.after) : null; if (!s) add.INVESTED += freed; else { for (const x of s.parts) add[x.bucket === 'MORTGAGE' ? 'SPENT' : x.bucket] += x.amount; add.SPENT += s.unallocated; } }
    if (add.DEBT > 0) { let left = add.DEBT; for (const d of [...debts].sort((a, b) => b.r - a.r)) { if (left <= 0) break; const pay = Math.min(left, d.b); d.b -= pay; left -= pay; } add.DEBT -= left; add.SPENT += left; }
    retirement = retirement * (1 + ri) + num(i.retirementMonthly) + add.RETIREMENT; invested = invested * (1 + ri) + add.INVESTED;
    savings = savings * (1 + rs) + num(i.savingsMonthly) + add.SAVINGS - Math.max(0, num(i.draws?.(month, k))); if (k > 0) value *= 1 + ra;
    for (const b of Object.keys(add) as Bucket[]) totals[b] += add[b]; releasedTotal += released;
    const other = debts.reduce((t, d) => t + d.b, 0); if (!debtFreeMonth && mortgage <= 0.005 && other <= 0.005 && month >= first) debtFreeMonth = month;
    points.push({ month, mortgage: cents(mortgage), otherDebt: cents(other), studentDebt: cents(debts.filter((d) => d.student).reduce((t, d) => t + d.b, 0)), toRetirement: cents(num(i.retirementMonthly) + add.RETIREMENT), homeValue: cents(value), equity: cents(value - mortgage), retirement: cents(retirement), invested: cents(invested), savings: cents(savings),
      netWorth: cents(value - mortgage - other + retirement + invested + savings), released: cents(released), available: cents(add.SPENT), freed: cents(freed) });
  }
  const yearly = points.filter((x, k) => x.month.endsWith('-12') || k === points.length - 1).map((x) => ({ ...x, year: Number(x.month.slice(0, 4)) }));
  const debtEnds = i.debts.filter((d) => d.end && num(d.balance) > 0).map((d) => ({ month: d.end!, label: `${d.label} ends`, kind: 'debt' as const }));
  const markers = [...i.flows.map((f) => ({ month: f.start, label: `${f.name}: ${f.oneTime ? 'one-time' : 'monthly'} $${f.released.toLocaleString('en-US')}`, kind: (f.confirmed ? 'confirmed' : 'milestone') as 'confirmed' | 'milestone' })), ...debtEnds,
    ...(payoff ? [{ month: payoff, label: 'Mortgage paid off', kind: 'payoff' as const }] : [])].filter((m) => m.month >= i.from && m.month <= addMonths(i.from, i.months - 1)).sort((a, b) => (a.month < b.month ? -1 : 1));
  const last = points[points.length - 1] ?? null;
  return { points, yearly, markers, last, payoffMonth: payoff, debtFreeMonth, releasedTotal: cents(releasedTotal), totals: Object.fromEntries((Object.keys(totals) as Bucket[]).map((b) => [b, cents(totals[b])])) as Record<Bucket, number>, at: (month: string) => points.find((x) => x.month === month) ?? null };
}
export type Forecast = ReturnType<typeof forecast>;

// ---- Stress and scenarios ----
export interface Stress {
  /** Months forgiveness is delayed */ delayMonths?: number | null; /** Yearly raise %, replacing the planned figure; 0 suspends raises */ raisePct?: number | null; /** Share of planned tax refunds received, in percent */ refundSharePct?: number | null;
  /** One unexpected bill paid from savings */ expense?: number | null; expenseMonth?: string | null; /** Months without extra payments, from a start month */ incomeLossMonths?: number | null; incomeLossStart?: string | null;
  /** Yearly rise in living costs not covered by raises, paid from savings */ inflationPct?: number | null; monthlyExpenses?: number | null;
}
const scaleRefund = (s: Strategy, share: number): Strategy => (/refund/i.test(`${s.source ?? ''} ${s.name ?? ''}`) ? { ...s, amount: has(s.amount) ? s.amount * share : s.amount, altAmount: has(s.altAmount) ? s.altAmount * share : s.altAmount, custom: s.custom?.map((c) => ({ ...c, amount: c.amount * share })) } : s);
export interface OutlookArgs extends Omit<ForecastInput, 'mortgageRows' | 'payment' | 'flows' | 'loanStart' | 'loanBalance' | 'draws'> { loan: Loan; strategies: Strategy[]; ctx: IncomeContext; milestones: Milestone[]; mortgageLabel?: string; include?: 'all' | 'confirmed' }
/** One run of everything: flows, the mortgage before and after, and the household forecast, with optional changes to test. */
export function runOutlook(a: OutlookArgs, o: { stress?: Stress; override?: FlowOptions['override'] } = {}) {
  const s = o.stress ?? {}; const share = has(s.refundSharePct) ? Math.max(0, s.refundSharePct) / 100 : 1;
  const strategies = share === 1 ? a.strategies : a.strategies.map((x) => scaleRefund(x, share)); const ctx = has(s.raisePct) ? { ...a.ctx, raisePct: s.raisePct, actualRaises: {} } : a.ctx;
  const lossEnd = ym(s.incomeLossStart) && num(s.incomeLossMonths) > 0 ? addMonths(ym(s.incomeLossStart)!, num(s.incomeLossMonths) - 1) : null;
  const paused = lossEnd ? (m: string) => m >= ym(s.incomeLossStart)! && m <= lossEnd : undefined;
  const flows = milestoneFlows(a.milestones, { delay: num(s.delayMonths), include: a.include, override: o.override }).filter((f) => !paused || !f.oneTime || !paused(f.start));
  const impact = mortgageImpact(a.loan, strategies, ctx, flows, a.mortgageLabel, { paused });
  const draws = (month: string, k: number) => (ym(s.expenseMonth) === month ? num(s.expense) : 0) + (num(s.inflationPct) > 0 && num(s.monthlyExpenses) > 0 ? num(s.monthlyExpenses) * (Math.pow(1 + num(s.inflationPct) / 100, k / 12) - 1) : 0);
  const fc = forecast({ ...a, loanStart: a.loan.start, loanBalance: a.loan.balance, mortgageRows: impact.after.rows, payment: impact.after.payment, flows, draws });
  return { flows, impact, fc };
}
export type Outlook = ReturnType<typeof runOutlook>;

const all = (destination: string, value = 100): Allocation[] => [{ id: 'x', destination, mode: 'PCT', value }];
export const REDIRECT_SCENARIOS: { key: string; label: string; detail: string; allocations: Allocation[] | null }[] = [
  { key: 'A', label: 'A · No redirection', detail: 'Released cash is spent', allocations: [] },
  { key: 'B', label: 'B · 50% to the mortgage', detail: 'The other half is spent', allocations: all('Mortgage principal', 50) },
  { key: 'C', label: 'C · 100% to the mortgage', detail: 'Every released dollar', allocations: all('Mortgage principal') },
  { key: 'D', label: 'D · 100% to retirement', detail: 'Every released dollar', allocations: all('Retirement investments') },
  { key: 'E', label: 'E · Split three ways', detail: '50% mortgage, 30% retirement, 20% savings', allocations: [{ id: 'm', destination: 'Mortgage principal', mode: 'PCT', value: 50 }, { id: 'r', destination: 'Retirement investments', mode: 'PCT', value: 30 }, { id: 's', destination: 'General savings', mode: 'PCT', value: 20 }] },
  { key: 'F', label: 'F · Your saved split', detail: 'The destinations chosen on each milestone', allocations: null },
];
/** The same released cash over the same period under each split, so the comparison is like for like. */
export function compareRedirection(a: OutlookArgs) {
  const rows = REDIRECT_SCENARIOS.map((sc) => {
    const r = runOutlook(a, sc.allocations ? { override: () => sc.allocations } : {}); const last = r.fc.last;
    return { key: sc.key, label: sc.label, detail: sc.detail, payoffMonth: r.impact.after.payoffMonth, months: r.impact.after.months, debtFreeMonth: r.fc.debtFreeMonth, interestAvoided: r.impact.interestAvoided,
      retirement: last?.retirement ?? 0, savings: cents((last?.savings ?? 0) + (last?.invested ?? 0)), netWorth: last?.netWorth ?? 0, available: last?.available ?? 0, released: r.fc.releasedTotal, totals: r.fc.totals };
  });
  const best = Math.max(...rows.map((r) => r.netWorth)); const base = rows[0];
  return rows.map((r) => ({ ...r, /** Cash on hand compared with spending the money */ liquidity: cents(r.savings - base.savings), /** Net worth given up against the strongest option */ opportunityCost: cents(best - r.netWorth), best: r.netWorth === best }));
}

export const STRESS_FIELDS: { key: keyof Stress; label: string; kind: 'number' | 'month' }[] = [
  { key: 'delayMonths', label: 'Forgiveness delayed (months)', kind: 'number' }, { key: 'raisePct', label: 'Yearly raise %', kind: 'number' }, { key: 'refundSharePct', label: 'Share of tax refunds received %', kind: 'number' },
  { key: 'expense', label: 'Unexpected expense', kind: 'number' }, { key: 'expenseMonth', label: 'Month of that expense', kind: 'month' }, { key: 'incomeLossMonths', label: 'Months without extra payments', kind: 'number' },
  { key: 'incomeLossStart', label: 'Income gap starts', kind: 'month' }, { key: 'inflationPct', label: 'Living costs rising % a year', kind: 'number' }, { key: 'monthlyExpenses', label: 'Monthly living costs', kind: 'number' },
];
const monthsWord = (n: number) => `${Math.abs(n)} ${Math.abs(n) === 1 ? 'month' : 'months'}`;
/** Each change is run on its own against the expected plan, so its effect on the freedom date is not blended with the others. */
export function explainStress(a: OutlookArgs, s: Stress, expected: Outlook) {
  const single: [string, Stress][] = [];
  if (num(s.delayMonths) > 0) single.push([`Forgiveness delayed ${monthsWord(num(s.delayMonths))}`, { delayMonths: s.delayMonths }]);
  if (has(s.raisePct) && s.raisePct !== num(a.ctx.raisePct)) single.push([s.raisePct === 0 ? 'Salary increases suspended' : `Raises of ${s.raisePct}% instead of ${num(a.ctx.raisePct)}%`, { raisePct: s.raisePct }]);
  if (has(s.refundSharePct) && s.refundSharePct !== 100) single.push([`Tax refunds at ${s.refundSharePct}% of plan`, { refundSharePct: s.refundSharePct }]);
  if (num(s.expense) > 0 && ym(s.expenseMonth)) single.push([`Unexpected expense of $${num(s.expense).toLocaleString('en-US')}`, { expense: s.expense, expenseMonth: s.expenseMonth }]);
  if (num(s.incomeLossMonths) > 0 && ym(s.incomeLossStart)) single.push([`${monthsWord(num(s.incomeLossMonths))} without extra payments`, { incomeLossMonths: s.incomeLossMonths, incomeLossStart: s.incomeLossStart }]);
  if (num(s.inflationPct) > 0 && num(s.monthlyExpenses) > 0) single.push([`Living costs rising ${s.inflationPct}% a year`, { inflationPct: s.inflationPct, monthlyExpenses: s.monthlyExpenses }]);
  return single.map(([label, stress]) => { const r = runOutlook(a, { stress }); const months = r.impact.after.months - expected.impact.after.months; const netWorth = cents((r.fc.last?.netWorth ?? 0) - (expected.fc.last?.netWorth ?? 0));
    return { label, months, payoffMonth: r.impact.after.payoffMonth, netWorth, text: `${label}: mortgage freedom ${months === 0 ? 'does not move' : `moves ${monthsWord(months)} ${months > 0 ? 'later' : 'sooner'}`}${netWorth ? `, and projected net worth is ${netWorth < 0 ? 'lower' : 'higher'} by $${Math.abs(Math.round(netWorth)).toLocaleString('en-US')}` : ''}.` }; });
}

// ---- After the mortgage ----
export const AFTER_YEARS = [5, 10, 15, 20];
/** What the freed principal-and-interest payment could grow to. Taxes, insurance, maintenance and utilities continue and are not released. */
export function afterMortgage(i: { payment: number; continuing: number; allocations: Allocation[]; returnPct: number; savingsPct?: number | null }) {
  const s = splitAllocations(i.payment, i.allocations); const ri = monthly(i.returnPct); const rs = monthly(num(i.savingsPct));
  const grow = (amount: number, r: number, months: number) => (r === 0 ? amount * months : amount * ((Math.pow(1 + r, months) - 1) / r));
  const parts = s.parts.map((x) => ({ ...x, grows: x.bucket === 'RETIREMENT' || x.bucket === 'INVESTED', kept: x.bucket !== 'SPENT' }));
  const rows = AFTER_YEARS.map((years) => { const n = years * 12; const invested = parts.filter((x) => x.grows).reduce((t, x) => t + grow(x.amount, ri, n), 0); const saved = parts.filter((x) => x.kept && !x.grows).reduce((t, x) => t + grow(x.amount, rs, n), 0);
    return { years, contributed: cents(parts.filter((x) => x.kept).reduce((t, x) => t + x.amount, 0) * n), invested: cents(invested), saved: cents(saved), total: cents(invested + saved), ifAllInvested: cents(grow(num(i.payment), ri, n)) }; });
  return { released: cents(num(i.payment)), continuing: cents(num(i.continuing)), parts, unallocated: s.unallocated, rows };
}

// ---- Reminders ----
export const REMINDER_KINDS: [string, string][] = [['upcoming', 'Upcoming milestones'], ['final', 'Final scheduled debt payments'], ['certification', 'Student loan certification deadlines'], ['application', 'Forgiveness application dates'],
  ['raise', 'Salary increase dates'], ['available', 'Cash available to redirect'], ['missed', 'Missed or delayed milestones'], ['progress', 'Progress toward debt-free']];
export interface MilestoneReminder { key: string; kind: string; label: string; date: string; detail: string }
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b.slice(0, 10)}T12:00:00Z`) - Date.parse(`${a.slice(0, 10)}T12:00:00Z`)) / 86400000);
const usd0 = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
/** Reminders only describe what is coming. Nothing here moves money. */
export function milestoneReminders(i: { milestones: Milestone[]; pslf?: Pslf | null; today: string; leadDays?: number | null; off?: Record<string, boolean | undefined>; raiseMonth?: number | null; raisePct?: number | null; debtFreeMonth?: string | null; debtPaidPct?: number | null }): MilestoneReminder[] {
  const lead = num(i.leadDays) > 0 ? num(i.leadDays) : 90; const on = (k: string) => !i.off?.[k]; const now = i.today.slice(0, 7); const out: MilestoneReminder[] = [];
  const within = (date: string) => { const d = daysBetween(i.today, date); return d >= 0 && d <= lead ? d : null; };
  for (const m of i.milestones) {
    const name = m.name?.trim() || m.category || 'Milestone'; const cash = releasedOf(m); const split = splitAllocations(cash, m.allocations); const start = startOf(m); const end = ym(m.expected);
    if (!isConfirmed(m) && end) {
      const d = within(`${end}-01`); const debt = !INCOME.has(m.category ?? '') && !m.oneTime;
      const to = split.parts[0]; const hint = cash > 0 ? (to ? ` Redirecting the available ${usd0(cash)}${m.oneTime ? '' : ' per month'} toward ${to.bucket === 'MORTGAGE' ? 'your mortgage could accelerate your payoff date' : `${to.label.toLowerCase()} is in your plan`}.` : ` ${usd0(cash)}${m.oneTime ? '' : ' per month'} will be available and has no destination yet.`) : '';
      if (d != null && on('upcoming')) out.push({ key: `upcoming-${m.id}`, kind: 'upcoming', label: name, date: `${end}-01`, detail: `${debt ? 'This obligation is projected to end' : 'This is expected'} in ${d} days.${hint}` });
      if (d != null && debt && on('final') && !isForgiveness(m.category)) out.push({ key: `final-${m.id}`, kind: 'final', label: `Final payment: ${name}`, date: `${end}-01`, detail: `The last scheduled payment${num(m.obligation) > 0 ? ` of ${usd0(num(m.obligation))}` : ''} is due in ${monthLabel(end)}.` });
      if (end < now && on('missed')) out.push({ key: `missed-${m.id}`, kind: 'missed', label: `${name} has passed its date`, date: `${end}-01`, detail: `It was expected in ${monthLabel(end)} and is not confirmed. Confirm it with the actual date, or move the expected date.` });
    }
    if (isConfirmed(m) && cash > 0 && split.unallocated > 0 && start && start <= addMonths(now, 3) && on('available')) out.push({ key: `available-${m.id}`, kind: 'available', label: `${usd0(split.unallocated)}${m.oneTime ? '' : ' a month'} is ready to redirect`, date: `${start}-01`, detail: `${name} is confirmed and this cash has no destination yet. Nothing moves until you choose one.` });
  }
  if (i.pslf && !ym(i.pslf.confirmedOn)) { const p = pslfPlan(i.pslf, i.today);
    if (i.pslf.certDue && on('certification')) { const d = daysBetween(i.today, i.pslf.certDue); if (d <= lead) out.push({ key: 'certification', kind: 'certification', label: 'Student loan employment certification', date: i.pslf.certDue, detail: d < 0 ? `This was due ${-d} days ago.` : `Due in ${d} days. Certifying employment keeps qualifying payments counted.` }); }
    if (p.eligibility && on('application')) { const d = within(`${p.eligibility}-01`); if (d != null || p.eligibility <= now) out.push({ key: 'application', kind: 'application', label: 'Forgiveness application', date: `${p.eligibility}-01`, detail: d != null ? `The last qualifying payment is expected in ${d} days. Apply once it posts; the debt stays on record until approval is confirmed.` : 'The required payment count should now be reached. Apply; the debt stays on record until approval is confirmed, so record the confirmation date when it arrives.' }); }
  }
  if (num(i.raisePct) > 0 && on('raise')) { const rm = num(i.raiseMonth) || 7; const y = Number(now.slice(0, 4)); const next = [`${y}-${String(rm).padStart(2, '0')}-01`, `${y + 1}-${String(rm).padStart(2, '0')}-01`].find((d) => daysBetween(i.today, d) >= 0)!; const d = within(next);
    if (d != null) out.push({ key: `raise-${next}`, kind: 'raise', label: 'Salary increase takes effect', date: next, detail: `A ${num(i.raisePct)}% raise is expected in ${d} days. Once it shows on a paystub, enter the real increase so it replaces the estimate.` }); }
  if (on('progress') && (i.debtFreeMonth || has(i.debtPaidPct))) out.push({ key: 'progress', kind: 'progress', label: 'Progress toward debt-free', date: i.today.slice(0, 10), detail: `${has(i.debtPaidPct) ? `${Math.round(i.debtPaidPct)}% of the starting debt is paid. ` : ''}${i.debtFreeMonth ? `Projected debt-free month: ${monthLabel(i.debtFreeMonth)}.` : 'A debt-free month is not inside the projection yet.'}` });
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}
function monthLabel(m: string) { const [y, mo] = m.split('-').map(Number); return `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][mo - 1]} ${y}`; }

// ---- Saved state and the optional demonstration (inputs only) ----
export interface MilestoneState {
  milestones: Milestone[]; pslf: Pslf; after: Allocation[]; assumptions: { returnPct?: number | null; appreciationPct?: number | null; savingsPct?: number | null; retireAge?: number | null };
  stress: { optimistic: Stress; conservative: Stress }; reminders: { leadDays?: number | null; off: Record<string, boolean> }; /** Leave projected milestones out of every figure */ confirmedOnly?: boolean;
}
export const EMPTY_MILESTONES: MilestoneState = { milestones: [], pslf: {}, after: [], assumptions: {}, stress: { optimistic: {}, conservative: {} }, reminders: { off: {} } };
export const DEMO_MILESTONE_DEBTS: RecordDebt[] = [
  { id: 'demo-student', label: 'Student loans', kind: 'Student loan', balance: 107000, payment: 390, status: 'Forgiveness pending', strategy: 'Public Service Loan Forgiveness', redirectTo: 'Mortgage principal' },
  { id: 'demo-retirement', label: 'Retirement plan loan', kind: 'Retirement plan loan', balance: 8300, rate: 8, payment: 168, status: 'Active', expectedEnd: '2031-12', redirectTo: 'Mortgage principal' },
];
export const demoMilestones = (): MilestoneState => { const made = milestonesFromDebts(DEMO_MILESTONE_DEBTS, []);
  return { ...EMPTY_MILESTONES, milestones: made.added, pslf: { ...made.pslf, required: 120, completed: 55, restart: '2027-01' } }; };
/** Starting points for the three projections; every figure can be changed. */
export const defaultStress = (ctx: IncomeContext): { optimistic: Stress; conservative: Stress } => ({
  optimistic: { delayMonths: 0, raisePct: num(ctx.raisePct) + 1, refundSharePct: 100 }, conservative: { delayMonths: 12, raisePct: cents(num(ctx.raisePct) / 2), refundSharePct: 50 },
});
