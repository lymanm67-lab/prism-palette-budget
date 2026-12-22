// Financial Freedom Intelligence: central loan projection engine. Pure and tested.
// Balances are carried at full precision and rounded to cents only for display, so totals match the standard amortization formula.
import { cents, addMonths, monthDiff } from '@/lib/realEstate/engine';

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const yearOf = (ym: string) => Number(ym.slice(0, 4));
const monthOf = (ym: string) => Number(ym.slice(5, 7));
const norm = (s?: string | null) => (s ?? '').trim().toLowerCase();

export interface Loan { balance: number; ratePct: number; termMonths: number; /** First payment month, YYYY-MM */ start: string; /** Verified required P&I; when blank it is calculated. */ payment?: number | null }

export type StrategyKind = 'MONTHLY' | 'BIWEEKLY' | 'QUARTERLY' | 'SEMIANNUAL' | 'ANNUAL' | 'ALTERNATING_ANNUAL' | 'ONE_TIME' | 'RAISE_SHARE' | 'SURPLUS_PCT' | 'DEBT_REDIRECT' | 'CUSTOM';
export const KIND_LABEL: Record<StrategyKind, string> = {
  MONTHLY: 'Monthly', BIWEEKLY: 'Every two weeks', QUARTERLY: 'Quarterly', SEMIANNUAL: 'Twice a year', ANNUAL: 'Once a year', ALTERNATING_ANNUAL: 'Alternating yearly amounts',
  ONE_TIME: 'One-time payment', RAISE_SHARE: 'Share of each raise', SURPLUS_PCT: 'Share of monthly surplus', DEBT_REDIRECT: 'Redirected debt payment', CUSTOM: 'Custom dates',
};
export const STRATEGY_STATUSES = ['Planned', 'Funded', 'Paid', 'Postponed', 'Canceled'] as const;
export interface Strategy {
  id: string; name?: string; kind?: StrategyKind | null; amount?: number | null; /** Second amount for alternating years. */ altAmount?: number | null; pct?: number | null;
  source?: string; targetDebt?: string; start?: string; end?: string; /** Calendar months (1–12) the payment is made in. */ months?: number[] | string | null;
  /** Yearly growth of the amount, in percent. */ growthPct?: number | null; contributor?: string; active?: boolean | null; status?: string | null;
  /** Years in which this payment goes to another goal instead. */ skipYears?: number[] | string | null; custom?: { month: string; amount: number }[];
  /** Set when two entries with the same source and schedule really are separate payments. */ distinct?: boolean | null; notes?: string;
}
export interface IncomeContext { takeHome?: number | null; raisePct?: number | null; /** 1–12 */ raiseMonth?: number | null; surplus?: number | null; /** Actual monthly take-home increase by year, replacing the estimate. */ actualRaises?: Record<string, number>;
  /** When both are recorded, a raise is worked out as gross salary × raise % × the share taken home, instead of from take-home pay. */ grossSalary?: number | null; netFactorPct?: number | null }

export const parseList = (v: number[] | string | null | undefined): number[] =>
  Array.isArray(v) ? v.filter((n) => Number.isFinite(n)) : typeof v === 'string' ? v.split(/[\s,;]+/).map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
const DEFAULT_MONTHS: Partial<Record<StrategyKind, number[]>> = { QUARTERLY: [3, 6, 9, 12], SEMIANNUAL: [6, 12], ANNUAL: [12], ALTERNATING_ANNUAL: [4] };

/** Unrounded level payment: P × r / (1 − (1 + r)^−n). */
export function exactPayment(balance: number, ratePct: number, months: number) {
  if (balance <= 0 || months <= 0) return 0; const r = ratePct / 1200;
  return r === 0 ? balance / months : (balance * r) / (1 - Math.pow(1 + r, -months));
}
export const isLive = (s: Strategy) => s.active !== false && s.status !== 'Canceled' && s.status !== 'Postponed' && !!s.kind;

/** Cumulative monthly take-home increase from raises between `from` and `month` (inclusive). An estimate unless actual raises are entered. */
export function raiseIncrease(ctx: IncomeContext, from: string, month: string) {
  const rm = num(ctx.raiseMonth) || 7; let income = num(ctx.grossSalary) > 0 && num(ctx.netFactorPct) > 0 ? (num(ctx.grossSalary) * num(ctx.netFactorPct)) / 1200 : num(ctx.takeHome); let total = 0;
  for (let y = yearOf(from); y <= yearOf(month); y++) {
    const at = `${y}-${String(rm).padStart(2, '0')}`; if (at < from || at > month) continue;
    const actual = ctx.actualRaises?.[String(y)];
    const inc = typeof actual === 'number' && Number.isFinite(actual) ? actual : (income * num(ctx.raisePct)) / 100;
    income += inc; total += inc;
  }
  return total;
}

/** Extra principal one strategy contributes in a month. Future income is a projection, never cash on hand. */
export function strategyAmount(s: Strategy, month: string, ctx: IncomeContext, loanStart: string): number {
  if (!isLive(s)) return 0;
  const start = s.start || loanStart; if (month < start || (s.end && month > s.end)) return 0;
  if (parseList(s.skipYears).includes(yearOf(month))) return 0;
  const years = Math.floor(monthDiff(start, month) / 12); const grow = Math.pow(1 + num(s.growthPct) / 100, years);
  const amount = num(s.amount) * grow; const m = monthOf(month);
  const months = parseList(s.months).length ? parseList(s.months) : DEFAULT_MONTHS[s.kind!] ?? [];
  switch (s.kind) {
    case 'MONTHLY': case 'DEBT_REDIRECT': return amount;
    case 'BIWEEKLY': return (amount * 26) / 12;
    case 'QUARTERLY': case 'SEMIANNUAL': case 'ANNUAL': return months.includes(m) ? amount : 0;
    case 'ALTERNATING_ANNUAL': return months.includes(m) ? ((yearOf(month) - yearOf(start)) % 2 === 0 ? amount : num(s.altAmount) * grow) : 0;
    case 'ONE_TIME': return month === start ? num(s.amount) : 0;
    case 'RAISE_SHARE': return (raiseIncrease(ctx, start, month) * num(s.pct)) / 100;
    case 'SURPLUS_PCT': return (Math.max(0, num(ctx.surplus)) * num(s.pct)) / 100;
    case 'CUSTOM': return (s.custom ?? []).filter((c) => c.month === month).reduce((t, c) => t + num(c.amount), 0);
    default: return 0;
  }
}

/** Same funding source, schedule, amount and target entered twice counts once, whoever the contributor is. */
export function countedStrategies(list: Strategy[]) {
  const seen = new Map<string, string>(); const counted: Strategy[] = []; const duplicates: { id: string; of: string }[] = [];
  for (const s of list) {
    if (!isLive(s)) continue;
    if (!norm(s.source) || s.distinct) { counted.push(s); continue; }
    const key = [norm(s.source), s.kind, norm(s.targetDebt), num(s.amount), num(s.altAmount), num(s.pct), parseList(s.months).join('.'), s.start ?? '', s.end ?? ''].join('|');
    const first = seen.get(key);
    if (first) duplicates.push({ id: s.id, of: first }); else { seen.set(key, s.id); counted.push(s); }
  }
  return { counted, duplicates };
}

export interface ProjRow { n: number; month: string; opening: number; interest: number; principal: number; extra: number; balance: number; cumInterest: number; missed?: boolean }
/**
 * Month-by-month projection (scheduled monthly estimate). Only principal and extra principal reduce the balance;
 * extra payments never exceed what is still owed, and the last payment is trimmed so nothing is overpaid.
 */
export function project(loan: Loan, strategies: Strategy[] = [], ctx: IncomeContext = {}, opts: { missed?: string[] } = {}) {
  const r = num(loan.ratePct) / 1200; const term = Math.max(0, Math.round(num(loan.termMonths)));
  const verified = num(loan.payment) > 0; const pay = verified ? num(loan.payment) : exactPayment(num(loan.balance), num(loan.ratePct), term);
  const { counted, duplicates } = countedStrategies(strategies);
  const rows: ProjRow[] = []; let b = Math.max(0, num(loan.balance)); let cumI = 0; let totalExtra = 0; let negAm = false;
  const bySource: Record<string, number> = {}; const cap = verified ? 720 : term;
  for (let n = 1; b > 0.005 && n <= cap; n++) {
    const month = addMonths(loan.start, n - 1); const opening = b; const interest = b * r; cumI += interest;
    const missed = !!opts.missed?.includes(month);
    let principal = missed ? -interest : Math.min(b, pay - interest);
    if (!missed && !verified && n === term) principal = b;
    if (principal < 0) negAm = true;
    const room = Math.max(0, b - principal); let extra = 0;
    if (!missed) {
      const parts = counted.map((s) => [s, Math.max(0, strategyAmount(s, month, ctx, loan.start))] as const).filter(([, a]) => a > 0);
      const asked = parts.reduce((t, [, a]) => t + a, 0); extra = Math.min(room, asked); const scale = asked > 0 ? extra / asked : 0;
      for (const [s, a] of parts) { const k = s.source?.trim() || s.name?.trim() || KIND_LABEL[s.kind!]; bySource[k] = (bySource[k] ?? 0) + a * scale; }
    }
    b = b - principal - extra; if (b < 0.005) b = 0; totalExtra += extra;
    rows.push({ n, month, opening: cents(opening), interest: cents(interest), principal: cents(principal), extra: cents(extra), balance: cents(b), cumInterest: cents(cumI), ...(missed ? { missed } : {}) });
  }
  const principalPaid = num(loan.balance) - b;
  return {
    payment: cents(pay), rows, months: rows.length, payoffMonth: rows.length ? rows[rows.length - 1].month : loan.start, paidOff: b === 0,
    totalInterest: cents(cumI), totalExtra: cents(totalExtra), totalPaid: cents(cumI + principalPaid), endingBalance: cents(b), negativeAmortization: negAm, duplicates,
    bySource: Object.fromEntries(Object.entries(bySource).map(([k, v]) => [k, cents(v)])),
  };
}
export type Projection = ReturnType<typeof project>;
export const savings = (base: Projection, plan: Projection) => ({ interestSaved: cents(base.totalInterest - plan.totalInterest), monthsSaved: base.months - plan.months });

export function annualSummary(rows: ProjRow[]) {
  const out = new Map<number, { year: number; interest: number; principal: number; extra: number; balance: number }>();
  for (const r of rows) { const y = yearOf(r.month); const a = out.get(y) ?? { year: y, interest: 0, principal: 0, extra: 0, balance: 0 }; a.interest = cents(a.interest + r.interest); a.principal = cents(a.principal + r.principal); a.extra = cents(a.extra + r.extra); a.balance = r.balance; out.set(y, a); }
  return [...out.values()];
}

export type FillMode = 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';
const PER_YEAR: Record<FillMode, number> = { MONTHLY: 12, QUARTERLY: 4, ANNUAL: 1 };
export const fillStrategy = (mode: FillMode, amount: number): Strategy => ({ id: '__fill', name: 'Amount needed to reach the target', kind: mode, amount, source: 'Additional contribution needed', active: true });
/** Reverse calculator: the level extra payment, on top of the given strategies, that clears the loan within `targetMonths`. */
export function requiredExtra(loan: Loan, targetMonths: number, mode: FillMode, strategies: Strategy[] = [], ctx: IncomeContext = {}) {
  const run = (x: number) => project(loan, x > 0 ? [...strategies, fillStrategy(mode, x)] : strategies, ctx);
  const done = (p: Projection) => p.paidOff && p.months <= targetMonths;
  if (targetMonths <= 0 || num(loan.balance) <= 0) return { amount: 0, perYear: 0, monthlyEquivalent: 0, reachable: false };
  if (done(run(0))) return { amount: 0, perYear: 0, monthlyEquivalent: 0, reachable: true };
  let lo = 0; let hi = num(loan.balance);
  if (!done(run(hi))) return { amount: cents(hi), perYear: cents(hi * PER_YEAR[mode]), monthlyEquivalent: cents((hi * PER_YEAR[mode]) / 12), reachable: false };
  for (let i = 0; i < 60 && hi - lo > 0.004; i++) { const mid = (lo + hi) / 2; if (done(run(mid))) hi = mid; else lo = mid; }
  const amount = Math.ceil(hi * 100) / 100;
  return { amount, perYear: cents(amount * PER_YEAR[mode]), monthlyEquivalent: cents((amount * PER_YEAR[mode]) / 12), reachable: true };
}

// ---- Scenarios ----
export type ScenarioRole = 'Official' | 'Stretch' | 'Contingency';
export interface Scenario { id: string; name: string; template?: string; targetYears?: number | null; fill?: FillMode; strategyIds: string[]; role?: ScenarioRole | null; archived?: boolean; notes?: string }
export const SCENARIO_TEMPLATES: { key: string; label: string; years: number | null }[] = [
  { key: 'nothing', label: 'Do Nothing', years: null }, { key: 'conservative', label: 'Conservative', years: 15 }, { key: 'moderate', label: 'Moderate', years: 10 }, { key: 'committed', label: 'Committed', years: 9 },
  { key: 'aggressive', label: 'Aggressive', years: 7 }, { key: 'super', label: 'Super Aggressive', years: 5 }, { key: 'custom', label: 'Custom', years: null },
];
/** Only one scenario can hold each of Official, Stretch and Contingency. */
export const setRole = (list: Scenario[], id: string, role: ScenarioRole | null): Scenario[] =>
  list.map((s) => (s.id === id ? { ...s, role } : role && s.role === role ? { ...s, role: null } : s));
export const MAX_COMPARE = 4;

export function runScenario(loan: Loan, sc: Scenario, strategies: Strategy[], ctx: IncomeContext, base?: Projection) {
  const picked = strategies.filter((s) => sc.strategyIds.includes(s.id));
  const need = sc.targetYears && sc.targetYears > 0 ? requiredExtra(loan, Math.round(sc.targetYears * 12), sc.fill ?? 'MONTHLY', picked, ctx) : null;
  const all = need && need.amount > 0 ? [...picked, fillStrategy(sc.fill ?? 'MONTHLY', need.amount)] : picked;
  const result = project(loan, all, ctx); const b = base ?? project(loan);
  const firstYearExtra = cents(result.rows.slice(0, 12).reduce((t, r) => t + r.extra, 0)); const monthlyAverage = cents(firstYearExtra / 12);
  const available = ctx.surplus == null ? null : Math.max(0, num(ctx.surplus));
  return {
    scenario: sc, result, need, ...savings(b, result), firstYearExtra, monthlyAverage,
    /** How much the first year's extra payments exceed the monthly surplus on record; null when no surplus is recorded. */
    shortfall: available == null ? null : Math.max(0, cents(monthlyAverage - available)),
    unreachable: !!need && !need.reachable,
  };
}

// ---- Optional demonstration (inputs only; every result is calculated) ----
export const DEMO = {
  name: 'Montgomery Mortgage Freedom Example', purchasePrice: 217000, appraisedValue: 233000,
  loan: { balance: 213000, ratePct: 6.6, termMonths: 360, start: '2027-03' } as Loan,
  ctx: { takeHome: 4363.52, raisePct: 3, raiseMonth: 7, surplus: 400 } as IncomeContext,
  strategies: [
    { id: 'd-monthly', name: 'Monthly extra principal', kind: 'MONTHLY', amount: 200, source: 'Monthly surplus', active: true, status: 'Planned' },
    { id: 'd-quarterly', name: 'Combined quarterly payments', kind: 'QUARTERLY', amount: 1900, months: [3, 6, 9, 12], source: 'Household quarterly contribution', contributor: 'Household', active: true, status: 'Planned' },
    { id: 'd-refund', name: 'Alternating tax refunds', kind: 'ALTERNATING_ANNUAL', amount: 3000, altAmount: 6000, months: [4], source: 'Tax refund', active: true, status: 'Planned' },
    { id: 'd-raise', name: '100% of annual raises', kind: 'RAISE_SHARE', pct: 100, source: 'Salary increases', active: true, status: 'Planned' },
    { id: 'd-stretch', name: 'Annual stretch contribution', kind: 'ANNUAL', amount: 3000, months: [12], source: 'Stretch contribution', active: true, status: 'Planned' },
  ] as Strategy[],
  scenarios: [
    { id: 's1', name: 'Traditional mortgage', strategyIds: [] },
    { id: 's2', name: '$200 monthly only', strategyIds: ['d-monthly'] },
    { id: 's3', name: 'Four quarterly payments only', strategyIds: ['d-quarterly'] },
    { id: 's4', name: 'Monthly and quarterly payments', strategyIds: ['d-monthly', 'd-quarterly'], role: 'Contingency' },
    { id: 's5', name: 'Add alternating tax refunds', strategyIds: ['d-monthly', 'd-quarterly', 'd-refund'] },
    { id: 's6', name: 'Add 100% of annual raises', strategyIds: ['d-monthly', 'd-quarterly', 'd-refund', 'd-raise'], role: 'Official' },
    { id: 's7', name: 'Add $3,000 annual stretch payment', strategyIds: ['d-monthly', 'd-quarterly', 'd-refund', 'd-raise', 'd-stretch'], role: 'Stretch' },
  ] as Scenario[],
};

// ---- Financial Discovery ----
export const DISCOVERY_STEPS: [string, string][] = [['income', 'Income & employment'], ['refunds', 'Tax refunds'], ['mortgage', 'Mortgage'], ['debts', 'Other debts'], ['goals', 'Goals & reserves']];
export interface RefundYear { id: string; year?: number | null; amount?: number | null; toMortgage?: boolean | null; otherGoal?: string }
export interface DiscoveryProfile {
  income: Record<string, any>; refunds: Record<string, any>; refundYears: RefundYear[]; mortgage: Record<string, any>; debtDetails: Record<string, Record<string, any>>; goals: Record<string, any>;
  confirmed: Record<string, boolean>; skipped: Record<string, boolean>;
}
export const EMPTY_PROFILE: DiscoveryProfile = { income: {}, refunds: {}, refundYears: [], mortgage: {}, debtDetails: {}, goals: {}, confirmed: {}, skipped: {} };
export const discoveryProgress = (p: DiscoveryProfile) => {
  const done = DISCOVERY_STEPS.filter(([k]) => p.confirmed?.[k] || p.skipped?.[k]).length;
  return { done, total: DISCOVERY_STEPS.length, pct: Math.round((done / DISCOVERY_STEPS.length) * 100), next: DISCOVERY_STEPS.find(([k]) => !p.confirmed?.[k] && !p.skipped?.[k])?.[0] ?? null };
};
/** Year-by-year refunds marked for the mortgage become dated payments; refunds sent to another goal are left out. */
export function refundStrategy(years: RefundYear[], refundMonth: number, pctToDebt: number): Strategy | null {
  const custom = years.filter((y) => y.toMortgage !== false && num(y.year) > 0 && num(y.amount) > 0)
    .map((y) => ({ month: `${y.year}-${String(refundMonth || 4).padStart(2, '0')}`, amount: cents((num(y.amount) * (pctToDebt > 0 ? pctToDebt : 100)) / 100) }));
  return custom.length ? { id: '__refunds', name: 'Planned tax refunds', kind: 'CUSTOM', custom, source: 'Tax refund', active: true, status: 'Planned' } : null;
}
