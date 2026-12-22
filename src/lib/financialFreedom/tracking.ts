// Financial Freedom Intelligence, Phase 3: actual payment reconciliation, payment calendar, cash flow recovery, equity tracking,
// household contributions and loan-document review. Pure and tested; nothing here moves money or changes a record on its own.
import { cents, addMonths, monthDiff } from '@/lib/realEstate/engine';
import { project, strategyAmount, countedStrategies, KIND_LABEL, type Loan, type Strategy, type IncomeContext, type ProjRow, type Projection } from './engine';
import { fundingOf, paymentFor } from './optimize';

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const norm = (s?: string | null) => (s ?? '').trim().toLowerCase();
const ymOf = (d?: string | null) => (d && /^\d{4}-\d{2}/.test(d) ? d.slice(0, 7) : '');
const nameOf = (s: Strategy) => s.name?.trim() || (s.kind ? KIND_LABEL[s.kind] : 'Extra payment');
/** Position on the original schedule: the first original line whose ending balance is at or below this balance. */
export const lineOf = (original: ProjRow[], balance: number) => { const k = original.findIndex((r) => r.balance <= balance + 0.005); return k < 0 ? original.length : k + 1; };

// ---- Actual payments and reconciliation ----
export type PaymentKind = 'REGULAR' | 'EXTRA' | 'MISSED';
export interface ActualPayment {
  id: string; /** YYYY-MM-DD the payment posted */ date?: string; kind?: PaymentKind | null; /** Principal and interest for a regular payment (blank uses the scheduled amount); extra principal for an extra payment. */ amount?: number | null;
  source?: string; contributor?: string; note?: string; /** Calendar event this payment settles. */ eventKey?: string; /** Reference from an imported statement. */ importKey?: string; distinct?: boolean | null;
}
export interface Snapshot { id: string; /** Statement date, YYYY-MM-DD */ date?: string; balance?: number | null; source?: string }
/** A payment imported or entered twice counts once: same calendar event, same import reference, or same date, type, amount and source. */
export function countedPayments(list: ActualPayment[]) {
  const seen = new Map<string, string>(); const counted: ActualPayment[] = []; const duplicates: { id: string; of: string }[] = [];
  for (const p of list) {
    if (!p.date || !p.kind) continue;
    const keys = [p.eventKey && `e:${p.eventKey}`, p.importKey && `i:${norm(p.importKey)}`, !p.distinct && `d:${p.date}|${p.kind}|${num(p.amount)}|${norm(p.source)}`].filter(Boolean) as string[];
    const first = keys.map((k) => seen.get(k)).find(Boolean);
    if (first) { duplicates.push({ id: p.id, of: first }); continue; }
    for (const k of keys) seen.set(k, p.id); counted.push(p);
  }
  return { counted, duplicates };
}
/** Strategies keep their own calendar when the projection restarts from a later balance. */
const anchored = (list: Strategy[], loanStart: string) => list.map((s) => ({ ...s, start: s.start || loanStart }));

export interface ActualRow { n: number; month: string; actualDate: string; opening: number; interest: number; principal: number; extra: number; source: string; balance: number; cumInterest: number; status: 'Recorded' | 'Assumed as scheduled' | 'Missed'; statementDiff: number | null; originalLine: number }
/**
 * Actual history through `asOf` (YYYY-MM), then the plan projected forward from the actual balance.
 * A month with no recorded regular payment is assumed paid as scheduled and labeled as such; a statement balance, when entered, replaces the calculated one.
 */
export function reconcile(loan: Loan, payments: ActualPayment[], snapshots: Snapshot[], asOf: string, strategies: Strategy[] = [], ctx: IncomeContext = {}) {
  const original = project(loan); const pay = paymentFor(loan); const r = num(loan.ratePct) / 1200; const { counted, duplicates } = countedPayments(payments);
  const monthOf = (p: ActualPayment) => { const m = ymOf(p.date); return m && m < loan.start && p.kind === 'EXTRA' ? loan.start : m; };
  const rows: ActualRow[] = []; let b = Math.max(0, num(loan.balance)); let cumI = 0; let principalPaid = 0; let extraPaid = 0; let assumed = 0; let adjustments = 0;
  const count = asOf >= loan.start ? monthDiff(loan.start, asOf) + 1 : 0;
  for (let k = 0; k < count && b > 0.005; k++) {
    const month = addMonths(loan.start, k); const here = counted.filter((p) => monthOf(p) === month); const regs = here.filter((p) => p.kind === 'REGULAR'); const extras = here.filter((p) => p.kind === 'EXTRA');
    const missed = !regs.length && here.some((p) => p.kind === 'MISSED'); const opening = b; const interest = b * r; cumI += interest;
    const paid = regs.length ? regs.reduce((t, p) => t + (p.amount == null ? pay : num(p.amount)), 0) : pay;
    const principal = missed ? -interest : Math.min(b, paid - interest); const extra = Math.min(Math.max(0, b - principal), extras.reduce((t, p) => t + Math.max(0, num(p.amount)), 0));
    b = b - principal - extra; if (b < 0.005) b = 0;
    const snap = snapshots.filter((s) => ymOf(s.date) === month && s.balance != null).sort((x, y) => (x.date! < y.date! ? 1 : -1))[0]; let diff: number | null = null;
    if (snap) { diff = cents(num(snap.balance) - b); if (Math.abs(diff) >= 0.005) adjustments++; b = Math.max(0, num(snap.balance)); }
    if (!missed) { principalPaid += principal; if (!regs.length) assumed++; } extraPaid += extra;
    rows.push({ n: k + 1, month, actualDate: regs[0]?.date ?? extras[0]?.date ?? '', opening: cents(opening), interest: cents(interest), principal: cents(principal), extra: cents(extra), source: [...new Set(extras.map((p) => p.source?.trim()).filter(Boolean))].join(', '),
      balance: cents(b), cumInterest: cents(cumI), status: missed ? 'Missed' : regs.length ? 'Recorded' : 'Assumed as scheduled', statementDiff: diff, originalLine: lineOf(original.rows, b) });
  }
  const last = rows[rows.length - 1]; const plan = project(loan, strategies, ctx);
  const forward: Projection | null = !rows.length ? plan : b > 0 ? project({ balance: b, ratePct: loan.ratePct, termMonths: loan.termMonths, start: addMonths(last.month, 1), payment: pay }, anchored(strategies, loan.start), ctx) : null;
  const futureInterest = forward?.totalInterest ?? 0; const planned = last ? plan.rows.find((x) => x.month === last.month)?.balance ?? 0 : num(loan.balance);
  return {
    rows, started: rows.length > 0, balance: cents(b), lastMonth: last?.month ?? null, interestPaid: cents(cumI), principalPaid: cents(principalPaid), extraPaid: cents(extraPaid),
    /** Projected, not yet realized: original lifetime interest less interest already paid and interest still expected. */ interestAvoided: cents(original.totalInterest - cumI - futureInterest),
    futureInterest: cents(futureInterest), payoffMonth: forward ? forward.payoffMonth : last?.month ?? null, monthsRemaining: forward ? forward.months : 0, forward,
    originalLine: lineOf(original.rows, b), originalMonths: original.months, plannedBalance: cents(planned), /** Positive when the actual balance is below the plan. */ aheadBy: cents(planned - b),
    assumedMonths: assumed, statementAdjustments: adjustments, duplicates, notYetApplied: counted.filter((p) => ymOf(p.date) > asOf).length,
  };
}
export type Reconciliation = ReturnType<typeof reconcile>;
/** The last month that can hold actual history: the latest recorded month, or last month once the loan has started. */
export function defaultAsOf(loan: Loan, payments: ActualPayment[], snapshots: Snapshot[], today: string) {
  const recorded = [...payments.map((p) => ymOf(p.date)), ...snapshots.map((s) => ymOf(s.date))].filter((m) => m && m <= today.slice(0, 7)).sort().pop() ?? '';
  const prev = addMonths(today.slice(0, 7), -1); return recorded > prev ? recorded : prev;
}

// ---- Schedules: summaries and export tables ----
export type Period = 'month' | 'quarter' | 'year';
const periodOf = (m: string, p: Period) => (p === 'year' ? m.slice(0, 4) : p === 'quarter' ? `${m.slice(0, 4)} Q${Math.ceil(Number(m.slice(5, 7)) / 3)}` : m);
export function summarize(rows: { month: string; interest: number; principal: number; extra: number; balance: number }[], period: Period) {
  const out = new Map<string, { period: string; payments: number; interest: number; principal: number; extra: number; balance: number }>();
  for (const r of rows) { const key = periodOf(r.month, period); const a = out.get(key) ?? { period: key, payments: 0, interest: 0, principal: 0, extra: 0, balance: 0 };
    a.payments++; a.interest = cents(a.interest + r.interest); a.principal = cents(a.principal + r.principal); a.extra = cents(a.extra + r.extra); a.balance = r.balance; out.set(key, a); }
  return [...out.values()];
}
export const SCHEDULE_HEADER = ['Payment', 'Scheduled month', 'Actual payment date', 'Beginning balance', 'Scheduled principal', 'Scheduled interest', 'Additional principal', 'Payment source', 'Ending balance', 'Cumulative interest', 'Equivalent original line', 'Payment months remaining', 'Status'];
/** One table shape for the original, projected and actual schedules. Actual interest and projected interest are never mixed in one table. */
export function scheduleTable(rows: (ProjRow | ActualRow)[], original: ProjRow[], o: { remainingAfter?: number; status?: string } = {}) {
  return rows.map((r, i) => [r.n, r.month, 'actualDate' in r ? r.actualDate : '', r.opening, r.principal, r.interest, r.extra, 'source' in r ? r.source : '', r.balance, r.cumInterest,
    'originalLine' in r ? r.originalLine : lineOf(original, r.balance), o.remainingAfter != null ? o.remainingAfter + (rows.length - 1 - i) : rows.length - 1 - i, 'status' in r ? r.status : o.status ?? 'Projected']);
}

// ---- Payment calendar ----
export type EventStatus = 'Planned' | 'Funded' | 'Paid' | 'Skipped';
export interface EventOverride { status?: EventStatus | null; /** YYYY-MM the payment was moved to */ movedTo?: string | null; member?: string | null }
export interface PayEvent {
  key: string; month: string; originalMonth: string; date: string; amount: number; kind: 'REGULAR' | 'EXTRA'; type: string; target: string; source: string; member: string;
  status: EventStatus; moved: boolean; actualDate: string; confirmed: boolean; strategyId: string | null; funding: string;
}
/**
 * Every payment event for the life of the plan. An event keeps one key for good, so moving it changes its month instead of creating a second event,
 * and a recorded payment settles the event it was made for.
 */
export function buildEvents(loan: Loan, strategies: Strategy[], ctx: IncomeContext, overrides: Record<string, EventOverride> = {}, payments: ActualPayment[] = [], mortgageLabel = 'Mortgage') {
  const { counted } = countedStrategies(strategies); const plan = project(loan, counted, ctx); const paid = new Map(countedPayments(payments).counted.filter((p) => p.eventKey).map((p) => [p.eventKey!, p]));
  const day = '01'; const events: PayEvent[] = [];
  const push = (key: string, month: string, e: Omit<PayEvent, 'key' | 'month' | 'originalMonth' | 'date' | 'status' | 'moved' | 'actualDate' | 'confirmed'>) => {
    const o = overrides[key] ?? {}; const settled = paid.get(key); const moved = e.kind === 'EXTRA' && !!o.movedTo && o.movedTo !== month; const at = moved ? o.movedTo! : month;
    events.push({ ...e, key, month: at, originalMonth: month, date: `${at}-${day}`, member: o.member?.trim() || e.member, moved, status: settled ? 'Paid' : e.kind === 'REGULAR' && o.status === 'Skipped' ? 'Planned' : o.status ?? 'Planned', actualDate: settled?.date ?? '', confirmed: !!settled });
  };
  for (const row of plan.rows) {
    push(`regular:${row.month}`, row.month, { amount: cents(row.principal + row.interest), kind: 'REGULAR', type: 'Required payment', target: mortgageLabel, source: 'Monthly budget', member: '', strategyId: null, funding: 'SURPLUS' });
    for (const s of counted) { const a = Math.max(0, strategyAmount(s, row.month, ctx, loan.start)); if (a > 0.004) push(`${s.id}:${row.month}`, row.month, { amount: cents(a), kind: 'EXTRA', type: nameOf(s), target: s.targetDebt?.trim() || mortgageLabel, source: s.source?.trim() || 'Monthly surplus', member: s.contributor?.trim() ?? '', strategyId: s.id, funding: fundingOf(s) }); }
  }
  return events.sort((a, b) => (a.date === b.date ? (a.kind === b.kind ? 0 : a.kind === 'REGULAR' ? -1 : 1) : a.date < b.date ? -1 : 1));
}
/** The plan as the calendar now stands: each strategy becomes its dated payments, with skipped ones left out and moved ones in their new month. */
export function effectiveStrategies(events: PayEvent[]): Strategy[] {
  const by = new Map<string, Strategy>();
  for (const e of events) { if (e.kind !== 'EXTRA' || e.status === 'Skipped' || !e.strategyId) continue;
    const s = by.get(e.strategyId) ?? { id: e.strategyId, name: e.type, kind: 'CUSTOM' as const, custom: [], source: e.source, contributor: e.member, active: true, distinct: true };
    s.custom!.push({ month: e.month, amount: e.amount }); by.set(e.strategyId, s); }
  return [...by.values()];
}
/** Lifetime interest one planned extra payment avoids, measured against the rest of the plan. */
export function eventImpact(loan: Loan, effective: Strategy[], planInterest: number, e: PayEvent) {
  if (e.kind !== 'EXTRA' || e.status === 'Skipped') return 0; let removed = false;
  const without = effective.map((s) => (s.id !== e.strategyId ? s : { ...s, custom: s.custom!.filter((c) => { if (!removed && c.month === e.month && c.amount === e.amount) { removed = true; return false; } return true; }) }));
  return cents(project(loan, without).totalInterest - planInterest);
}
export const eventsBetween = (events: PayEvent[], from: string, months: number) => { const to = addMonths(from, months - 1); return events.filter((e) => e.month >= from && e.month <= to); };

export interface ReminderPrefs { extra?: boolean; extraDays?: number | null; shortfall?: boolean; refund?: boolean; raise?: boolean; statement?: boolean; review?: boolean; reviewMonth?: number | null }
export interface ReminderItem { key: string; label: string; date: string; detail: string }
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
/** Reminders are worked out from the calendar each time; turning one off hides it, and nothing is sent anywhere. */
export function buildReminders(i: { events: PayEvent[]; today: string; prefs?: ReminderPrefs; loan: Loan; raiseMonth?: number | null; shortfall?: string | null; lastStatementMonth?: string | null }): ReminderItem[] {
  const p = i.prefs ?? {}; const on = (k: keyof ReminderPrefs) => p[k] !== false; const out: ReminderItem[] = []; const days = num(p.extraDays) || 7; const nowM = i.today.slice(0, 7);
  const open = i.events.filter((e) => e.kind === 'EXTRA' && e.status !== 'Paid' && e.status !== 'Skipped');
  if (on('extra')) for (const e of open) { const d = dayDiff(i.today, e.date); if (d >= 0 && d <= days) out.push({ key: `extra:${e.key}`, label: 'Extra principal payment due', date: e.date, detail: `${e.type}: $${e.amount.toLocaleString('en-US')} ${d === 0 ? 'today' : `in ${d} day${d === 1 ? '' : 's'}`}` }); }
  if (on('shortfall') && i.shortfall) out.push({ key: 'shortfall', label: 'Payment funding shortfall', date: i.today, detail: i.shortfall });
  if (on('refund')) { const e = open.find((x) => x.funding === 'REFUND' && x.month >= nowM && monthDiff(nowM, x.month) <= 2); if (e) out.push({ key: `refund:${e.key}`, label: 'Expected tax refund allocation', date: e.date, detail: `${e.type}: $${e.amount.toLocaleString('en-US')} is planned from your refund. Apply it only once the refund arrives.` }); }
  if (on('raise') && i.raiseMonth) { const m = Number(nowM.slice(5, 7)); const y = Number(nowM.slice(0, 4)) + (i.raiseMonth < m ? 1 : 0); const at = `${y}-${String(i.raiseMonth).padStart(2, '0')}`;
    if (monthDiff(nowM, at) <= 1) out.push({ key: `raise:${at}`, label: 'Annual raise review', date: `${at}-01`, detail: 'Enter the real take-home increase in Financial Discovery so it replaces the estimate.' }); }
  if (on('statement') && nowM > i.loan.start && (i.lastStatementMonth ?? '') < addMonths(nowM, -1)) out.push({ key: `statement:${nowM}`, label: 'Mortgage statement reconciliation', date: i.today, detail: 'Enter the principal balance from your latest statement to confirm the tracker matches your lender.' });
  if (on('review') && Number(nowM.slice(5, 7)) === (num(p.reviewMonth) || 1)) out.push({ key: `review:${nowM.slice(0, 4)}`, label: 'Annual financial plan review', date: `${nowM}-01`, detail: 'Review your strategies, scenarios and assumptions for the year.' });
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

// ---- Cash flow recovery ----
export const RECOVERY_TARGETS = ['Mortgage acceleration', 'Other debt', 'Retirement contributions', 'Investments', 'Emergency savings', 'Family goals', 'Guilt-free spending'] as const;
export interface RecoveryDebt { id: string; label: string; payment: number; /** Confirmed paid off or forgiven */ ended: boolean; /** YYYY-MM it ended or is expected to end */ endMonth?: string | null; forgiveness?: boolean }
/** A payment is released only when its debt has actually ended, and it goes nowhere until a destination is saved for it. */
export function recoveryPlan(debts: RecoveryDebt[], prefs: Record<string, string | null | undefined>, from: string, months = 120) {
  const items = debts.filter((d) => num(d.payment) > 0).map((d) => ({ ...d, payment: cents(num(d.payment)), target: prefs[d.id] || null, month: d.endMonth || null })).sort((a, b) => ((a.month ?? '9') < (b.month ?? '9') ? -1 : 1));
  const sum = (l: typeof items) => cents(l.reduce((t, d) => t + d.payment, 0));
  const byTarget: Record<string, { confirmed: number; projected: number }> = {};
  for (const d of items) { const k = d.target ?? 'Not allocated'; const a = (byTarget[k] ??= { confirmed: 0, projected: 0 }); if (d.ended) a.confirmed = cents(a.confirmed + d.payment); else a.projected = cents(a.projected + d.payment); }
  const timeline = Array.from({ length: months }, (_, k) => { const month = addMonths(from, k);
    return { month, confirmed: sum(items.filter((d) => d.ended && (!d.month || d.month <= month))), projected: sum(items.filter((d) => !d.ended && d.month && d.month < month)) }; });
  return { items, confirmedMonthly: sum(items.filter((d) => d.ended)), projectedMonthly: sum(items.filter((d) => !d.ended)), unallocated: sum(items.filter((d) => !d.target)), byTarget, timeline };
}
/** Turns a freed payment aimed at the mortgage into one payment strategy with a fixed id, so applying it twice replaces rather than doubles it. */
export function recoveryStrategy(d: { id: string; label: string; payment: number; ended: boolean; month: string | null; target: string | null }, mortgageLabel: string, today: string): Strategy | null {
  if (d.target !== 'Mortgage acceleration') return null; const start = d.ended ? (d.month && d.month > today.slice(0, 7) ? d.month : today.slice(0, 7)) : d.month ? addMonths(d.month, 1) : null;
  if (!start) return null;
  return { id: `recovery-${d.id}`, name: `Freed payment: ${d.label}${d.ended ? '' : ' (projected)'}`, kind: 'DEBT_REDIRECT', amount: d.payment, start, source: `Freed payment: ${d.label}`, targetDebt: mortgageLabel, active: true, status: 'Planned' };
}

// ---- Equity tracker ----
export const VALUE_SCENARIOS = [{ key: 'declining', label: 'Declining', pct: -2 }, { key: 'flat', label: 'Flat', pct: 0 }, { key: 'moderate', label: 'Moderate', pct: 3 }, { key: 'optimistic', label: 'Optimistic', pct: 5 }];
/** Equity = starting equity + principal reduction + appreciation, with the last two always shown apart. Value paths are assumptions, not appraisals. */
export function equityProjection(i: { value: number; balance: number; rows: { month: string; balance: number }[]; rates: number[]; years?: number }) {
  const startEquity = cents(i.value - i.balance); const limit = Math.min(i.rows.length, Math.round((i.years ?? 30) * 12));
  const at = (pct: number, k: number) => i.value * Math.pow(1 + pct / 100, (k + 1) / 12);
  const yearly: { month: string; year: number; balance: number; principalReduction: number; scenarios: { value: number; appreciation: number; equity: number; ltv: number }[] }[] = [];
  const milestones = i.rates.map(() => null as string | null);
  for (let k = 0; k < limit; k++) { const r = i.rows[k];
    i.rates.forEach((pct, j) => { const v = at(pct, k); if (!milestones[j] && v > 0 && r.balance / v <= 0.8) milestones[j] = r.month; });
    if (r.month.endsWith('-12') || k === limit - 1) yearly.push({ month: r.month, year: Number(r.month.slice(0, 4)), balance: r.balance, principalReduction: cents(i.balance - r.balance),
      scenarios: i.rates.map((pct) => { const v = at(pct, k); return { value: cents(v), appreciation: cents(v - i.value), equity: cents(v - r.balance), ltv: v > 0 ? Math.round((r.balance / v) * 1000) / 10 : 0 }; }) }); }
  return { startEquity, startLtv: i.value > 0 ? Math.round((i.balance / i.value) * 1000) / 10 : 0, yearly, /** First month the loan is at or below 80% of the home's value. */ milestones };
}

// ---- Household ----
export function contributions(events: PayEvent[], payments: ActualPayment[]) {
  const by = new Map<string, { member: string; planned: number; paid: number }>(); const get = (m: string) => { const k = m.trim() || 'Not assigned'; if (!by.has(k)) by.set(k, { member: k, planned: 0, paid: 0 }); return by.get(k)!; };
  for (const e of events) if (e.kind === 'EXTRA' && e.status !== 'Skipped') { const a = get(e.member); a.planned = cents(a.planned + e.amount); }
  for (const p of countedPayments(payments).counted) if (p.kind === 'EXTRA') { const a = get(p.contributor ?? ''); a.paid = cents(a.paid + Math.max(0, num(p.amount))); }
  const list = [...by.values()]; return { list, planned: cents(list.reduce((t, a) => t + a.planned, 0)), paid: cents(list.reduce((t, a) => t + a.paid, 0)) };
}

// ---- Loan documents: review before anything changes ----
export const DOC_FIELDS: { key: string; label: string; kind: 'money' | 'pct' | 'number' | 'date' | 'text'; applies: string }[] = [
  { key: 'loan_amount', label: 'Loan amount', kind: 'money', applies: 'Home record: original loan balance' }, { key: 'interest_rate_pct', label: 'Interest rate', kind: 'pct', applies: 'Home record: rate' },
  { key: 'term_months', label: 'Term (months)', kind: 'number', applies: 'Home record: loan term' }, { key: 'first_payment_date', label: 'First payment date', kind: 'date', applies: 'Home record: first payment date' },
  { key: 'monthly_principal_and_interest', label: 'Principal and interest payment', kind: 'money', applies: 'Verified required payment' }, { key: 'principal_balance', label: 'Principal balance on the statement', kind: 'money', applies: 'Statement balance for reconciliation' },
  { key: 'refund_amount', label: 'Tax refund', kind: 'money', applies: 'Refund estimate for the tax year' },
];
export interface DocRecordValues { loan_amount?: number | null; interest_rate_pct?: number | null; term_months?: number | null; first_payment_date?: string | null; monthly_principal_and_interest?: number | null; principal_balance?: number | null; refund_amount?: number | null }
const same = (a: unknown, b: unknown) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.005 : String(a ?? '').slice(0, 10) === String(b ?? '').slice(0, 10));
/** Compares what a document says with what is on record. Blank extracted values are never offered as changes. */
export function reviewExtraction(extracted: Record<string, unknown>, current: DocRecordValues) {
  return DOC_FIELDS.map((f) => { const raw = extracted?.[f.key]; const value = f.kind === 'date' || f.kind === 'text' ? (typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, 10) : null) : typeof raw === 'number' && Number.isFinite(raw) ? raw : typeof raw === 'string' && raw.trim() && Number.isFinite(Number(raw.replace(/[$,%\s]/g, ''))) ? Number(raw.replace(/[$,%\s]/g, '')) : null;
    const cur = (current as Record<string, unknown>)[f.key] ?? null;
    return { ...f, extracted: value, current: cur, found: value != null, differs: value != null && !same(value, cur) }; });
}
export interface AuditEntry { id: string; at: string; by: string; document: string; field: string; from: string; to: string }
export const auditEntries = (rows: { label: string; extracted: unknown; current: unknown }[], meta: { at: string; by: string; document: string; id: () => string }): AuditEntry[] =>
  rows.map((r) => ({ id: meta.id(), at: meta.at, by: meta.by, document: meta.document, field: r.label, from: r.current == null || r.current === '' ? 'Not recorded' : String(r.current), to: String(r.extracted) }));
