import { describe, it, expect } from 'vitest';
import { DEMO, project, type Strategy } from './engine';
import { reconcile, countedPayments, defaultAsOf, summarize, scheduleTable, SCHEDULE_HEADER, buildEvents, effectiveStrategies, eventImpact, eventsBetween, buildReminders, recoveryPlan, recoveryStrategy, equityProjection, contributions, reviewExtraction, auditEntries, lineOf, type ActualPayment } from './tracking';

const loan = DEMO.loan; const original = project(loan); const near = (a: number, b: number, tol = 1) => expect(Math.abs(a - b)).toBeLessThan(tol);
const monthly: Strategy = { id: 'm', name: 'Monthly extra', kind: 'MONTHLY', amount: 200, source: 'Monthly surplus', active: true };

describe('actual payments and reconciliation', () => {
  it('has no actual history before the first payment and falls back to the plan', () => {
    const r = reconcile(loan, [], [], '2026-12', [monthly]);
    expect(r.started).toBe(false); expect(r.rows).toEqual([]); expect(r.balance).toBe(213000); expect(r.interestPaid).toBe(0); expect(r.payoffMonth).toBe('2048-04'); near(r.interestAvoided, 94444, 2);
  });
  it('matches the original schedule when payments are made as scheduled', () => {
    const r = reconcile(loan, [{ id: '1', date: '2027-03-01', kind: 'REGULAR' }], [], '2027-05');
    expect(r.rows.map((x) => x.status)).toEqual(['Recorded', 'Assumed as scheduled', 'Assumed as scheduled']); expect(r.assumedMonths).toBe(2);
    expect(r.rows[0].principal).toBe(188.84); expect(r.rows[0].interest).toBe(1171.5); expect(r.balance).toBe(original.rows[2].balance); expect(r.originalLine).toBe(3);
    expect(r.monthsRemaining).toBe(357); near(r.interestAvoided, 0, 0.05); near(r.interestPaid + r.futureInterest, original.totalInterest, 0.05);
  });
  it('applies an extra payment made with the first payment and keeps paid and avoided interest apart', () => {
    const r = reconcile(loan, [{ id: '1', date: '2027-03-01', kind: 'REGULAR' }, { id: '2', date: '2027-03-01', kind: 'EXTRA', amount: 200, source: 'Monthly surplus' }], [], '2027-03');
    expect(r.rows[0].extra).toBe(200); expect(r.balance).toBe(212611.16); expect(r.interestPaid).toBe(1171.5); near(r.interestAvoided, 1232.43); expect(r.aheadBy).toBe(200); expect(r.rows[0].source).toBe('Monthly surplus');
  });
  it('counts several payments on one date but an imported duplicate only once', () => {
    const list: ActualPayment[] = [{ id: 'a', date: '2027-03-01', kind: 'EXTRA', amount: 100, source: 'Bonus' }, { id: 'b', date: '2027-03-01', kind: 'EXTRA', amount: 50, source: 'Bonus' }, { id: 'c', date: '2027-03-01', kind: 'EXTRA', amount: 100, source: 'bonus' },
      { id: 'd', date: '2027-03-02', kind: 'EXTRA', amount: 75, importKey: 'TX-9' }, { id: 'e', date: '2027-03-05', kind: 'EXTRA', amount: 75, importKey: 'tx-9' }];
    expect(countedPayments(list).duplicates).toEqual([{ id: 'c', of: 'a' }, { id: 'e', of: 'd' }]);
    expect(reconcile(loan, list, [], '2027-03').extraPaid).toBe(225);
    expect(reconcile(loan, list.map((p) => (p.id === 'c' ? { ...p, distinct: true } : p)), [], '2027-03').extraPaid).toBe(325);
  });
  it('a missed payment adds its interest to the balance', () => {
    const r = reconcile(loan, [{ id: 'x', date: '2027-04-01', kind: 'MISSED' }], [], '2027-04');
    expect(r.rows[1].status).toBe('Missed'); expect(r.balance).toBeGreaterThan(r.rows[1].opening); expect(r.interestAvoided).toBeLessThan(0);
  });
  it('a statement balance replaces the calculated one and reports the difference', () => {
    const r = reconcile(loan, [], [{ id: 's', date: '2027-04-20', balance: 212600 }], '2027-04');
    expect(r.rows[1].statementDiff).toBe(cents(212600 - original.rows[1].balance)); expect(r.balance).toBe(212600); expect(r.statementAdjustments).toBe(1);
  });
  it('never applies more than is owed, ignores future-dated payments and continues the plan from the actual balance', () => {
    expect(reconcile(loan, [{ id: '1', date: '2027-03-01', kind: 'EXTRA', amount: 999999 }], [], '2027-06').balance).toBe(0);
    const r = reconcile(loan, [{ id: 'f', date: '2027-09-01', kind: 'EXTRA', amount: 500 }], [], '2027-05', [monthly]);
    expect(r.extraPaid).toBe(0); expect(r.notYetApplied).toBe(1); near(r.aheadBy, -603.31, 0.02); expect(r.payoffMonth! >= '2048-04').toBe(true);
  });
  it('picks the month history runs through', () => {
    expect(defaultAsOf(loan, [], [], '2027-06-15')).toBe('2027-05'); expect(defaultAsOf(loan, [{ id: '1', date: '2027-06-01', kind: 'REGULAR' }], [], '2027-06-15')).toBe('2027-06');
  });
});
const cents = (n: number) => Math.round(n * 100) / 100;

describe('schedules', () => {
  it('summarizes by quarter and year without losing anything', () => {
    const q = summarize(original.rows, 'quarter'); const y = summarize(original.rows, 'year');
    expect(q[0].period).toBe('2027 Q1'); expect(q[0].payments).toBe(1); expect(q[1].payments).toBe(3); expect(y[0].payments).toBe(10);
    near(y.reduce((t, a) => t + a.interest, 0), original.totalInterest, 0.5); expect(y[y.length - 1].balance).toBe(0);
  });
  it('builds one export shape for every schedule', () => {
    const t = scheduleTable(original.rows, original.rows, { status: 'Original' }); expect(t[0].length).toBe(SCHEDULE_HEADER.length); expect(t[0][10]).toBe(1); expect(t[0][11]).toBe(359); expect(t[359][11]).toBe(0);
    expect(lineOf(original.rows, 213000)).toBe(1); expect(lineOf(original.rows, 0)).toBe(360);
  });
});

describe('payment calendar', () => {
  const quarterly: Strategy = { id: 'q', name: 'Quarterly', kind: 'QUARTERLY', amount: 1900, source: 'Household contribution', contributor: 'Kateri', active: true };
  const events = buildEvents(loan, [monthly, quarterly], {});
  it('lists required and extra payments with their details', () => {
    const first = eventsBetween(events, '2027-03', 1); expect(first.map((e) => e.kind)).toEqual(['REGULAR', 'EXTRA', 'EXTRA']);
    expect(first[0]).toMatchObject({ key: 'regular:2027-03', amount: 1360.34, type: 'Required payment', status: 'Planned', date: '2027-03-01' });
    expect(first[2]).toMatchObject({ key: 'q:2027-03', amount: 1900, member: 'Kateri', source: 'Household contribution', funding: 'OTHER' });
  });
  it('moves a payment without duplicating it and reflects it in the plan', () => {
    const moved = buildEvents(loan, [monthly, quarterly], {}, { 'q:2027-06': { movedTo: '2027-08' } });
    expect(moved.filter((e) => e.key === 'q:2027-06').length).toBe(1); expect(moved.find((e) => e.key === 'q:2027-06')).toMatchObject({ month: '2027-08', originalMonth: '2027-06', moved: true });
    expect(eventsBetween(moved, '2027-06', 1).some((e) => e.strategyId === 'q')).toBe(false);
    const before = project(loan, effectiveStrategies(events)); const after = project(loan, effectiveStrategies(moved));
    expect(before.totalInterest).toBe(project(loan, [monthly, quarterly]).totalInterest); expect(after.totalInterest).toBeGreaterThan(before.totalInterest);
  });
  it('a skipped extra payment leaves the plan, a required payment cannot be skipped, and a recorded payment settles its event', () => {
    const e = buildEvents(loan, [monthly], {}, { 'm:2027-04': { status: 'Skipped' }, 'regular:2027-04': { status: 'Skipped' } }, [{ id: 'p', date: '2027-03-03', kind: 'EXTRA', amount: 200, eventKey: 'm:2027-03' }]);
    expect(e.find((x) => x.key === 'regular:2027-04')!.status).toBe('Planned'); expect(e.find((x) => x.key === 'm:2027-03')).toMatchObject({ status: 'Paid', confirmed: true, actualDate: '2027-03-03' });
    expect(effectiveStrategies(e)[0].custom!.some((c) => c.month === '2027-04')).toBe(false);
  });
  it('measures what one planned payment is worth', () => {
    const only = buildEvents(loan, [{ id: 'o', kind: 'ONE_TIME', amount: 3000, start: '2027-03', active: true }], {}); const eff = effectiveStrategies(only);
    near(eventImpact(loan, eff, project(loan, eff).totalInterest, only.find((e) => e.key === 'o:2027-03')!), 17666, 3);
    expect(eventImpact(loan, eff, 0, only[0])).toBe(0);
  });
  it('raises the configured reminders', () => {
    const base = { events, loan, raiseMonth: 7 };
    const r = buildReminders({ ...base, today: '2027-05-26', shortfall: 'Short by $700', lastStatementMonth: '2027-03' });
    expect(r.map((x) => x.key)).toEqual(['shortfall', 'statement:2027-05', 'extra:m:2027-06', 'extra:q:2027-06']);
    expect(buildReminders({ ...base, today: '2027-06-10', prefs: { extra: false, statement: false } }).map((x) => x.key)).toEqual(['raise:2027-07']);
    expect(buildReminders({ ...base, today: '2028-01-05', prefs: { statement: false } }).some((x) => x.key === 'review:2028')).toBe(true);
    const refund = buildEvents(loan, [{ id: 'r', kind: 'ANNUAL', amount: 3000, months: [4], source: 'Tax refund', active: true }], {});
    expect(buildReminders({ events: refund, loan, today: '2027-03-02', prefs: { statement: false } }).map((x) => x.key)).toEqual(['refund:r:2027-04']);
  });
});

describe('cash flow recovery', () => {
  const debts = [{ id: 'f', label: 'Retirement plan loan', payment: 168, ended: true, endMonth: '2027-01' }, { id: 's', label: 'Student loans', payment: 390, ended: false, endMonth: '2032-12', forgiveness: true }, { id: 'b', label: 'SBA loan', payment: 296, ended: false }];
  it('releases a payment only when its debt has ended and allocates nothing without a saved choice', () => {
    const r = recoveryPlan(debts, {}, '2027-03', 80);
    expect(r.confirmedMonthly).toBe(168); expect(r.projectedMonthly).toBe(686); expect(r.unallocated).toBe(854); expect(r.byTarget).toEqual({ 'Not allocated': { confirmed: 168, projected: 686 } });
    expect(r.timeline[0]).toEqual({ month: '2027-03', confirmed: 168, projected: 0 }); expect(r.timeline.find((t) => t.month === '2032-12')!.projected).toBe(0); expect(r.timeline.find((t) => t.month === '2033-01')!.projected).toBe(390);
  });
  it('follows the saved destinations and builds one mortgage strategy per freed payment', () => {
    const r = recoveryPlan(debts, { f: 'Mortgage acceleration', s: 'Investments' }, '2027-03'); expect(r.unallocated).toBe(296); expect(r.byTarget['Mortgage acceleration']).toEqual({ confirmed: 168, projected: 0 });
    const s = recoveryStrategy(r.items.find((d) => d.id === 'f')!, 'Mortgage', '2027-03-10')!; expect(s).toMatchObject({ id: 'recovery-f', kind: 'DEBT_REDIRECT', amount: 168, start: '2027-03' });
    expect(recoveryStrategy(r.items.find((d) => d.id === 's')!, 'Mortgage', '2027-03-10')).toBeNull();
    const projected = recoveryPlan(debts, { s: 'Mortgage acceleration', b: 'Mortgage acceleration' }, '2027-03').items;
    expect(recoveryStrategy(projected.find((d) => d.id === 's')!, 'Mortgage', '2027-03-10')).toMatchObject({ start: '2033-01', name: 'Freed payment: Student loans (projected)' });
    expect(recoveryStrategy(projected.find((d) => d.id === 'b')!, 'Mortgage', '2027-03-10')).toBeNull();
  });
});

describe('equity tracker', () => {
  const e = equityProjection({ value: 233000, balance: 213000, rows: original.rows, rates: [-2, 0, 3, 5], years: 10 });
  it('separates principal reduction from appreciation', () => {
    expect(e.startEquity).toBe(20000); expect(e.startLtv).toBe(91.4); expect(e.yearly.length).toBe(11);
    for (const y of e.yearly) for (const s of y.scenarios) near(s.equity, e.startEquity + y.principalReduction + s.appreciation, 0.02);
    const flat = e.yearly[0].scenarios[1]; expect(flat.appreciation).toBe(0); expect(flat.value).toBe(233000);
    expect(e.yearly[3].scenarios[0].appreciation).toBeLessThan(0); expect(e.yearly[3].scenarios[3].equity).toBeGreaterThan(e.yearly[3].scenarios[2].equity);
  });
  it('finds when the loan reaches 80% of the value, or says it does not', () => { expect(e.milestones[0]).toBeNull(); expect(e.milestones[3]! < e.milestones[2]!).toBe(true); });
});

describe('household and documents', () => {
  it('totals planned and paid contributions by member', () => {
    const ev = eventsBetween(buildEvents(loan, [{ ...monthly, contributor: 'Lyman' }, { id: 'q', kind: 'QUARTERLY', amount: 1900, contributor: 'Kateri', source: 'Household', active: true }], {}), '2027-03', 12);
    const c = contributions(ev, [{ id: '1', date: '2027-03-01', kind: 'EXTRA', amount: 200, contributor: 'Lyman' }, { id: '2', date: '2027-03-01', kind: 'REGULAR' }, { id: '3', date: '2027-04-01', kind: 'EXTRA', amount: 50 }]);
    expect(c.list).toEqual([{ member: 'Lyman', planned: 2400, paid: 200 }, { member: 'Kateri', planned: 7600, paid: 0 }, { member: 'Not assigned', planned: 0, paid: 50 }]); expect(c.planned).toBe(10000); expect(c.paid).toBe(250);
  });
  it('shows what a document changes and never offers a blank as a change', () => {
    const rows = reviewExtraction({ loan_amount: '$213,000.00', interest_rate_pct: 6.6, term_months: null, first_payment_date: '2027-03-01T00:00:00', principal_balance: 212811.16, notes: 'x' }, { loan_amount: 213069.59, interest_rate_pct: 6.6, first_payment_date: '2027-03-01' });
    const by = Object.fromEntries(rows.map((r) => [r.key, r]));
    expect(by.loan_amount).toMatchObject({ extracted: 213000, current: 213069.59, differs: true }); expect(by.interest_rate_pct.differs).toBe(false); expect(by.term_months).toMatchObject({ found: false, differs: false });
    expect(by.first_payment_date.differs).toBe(false); expect(by.principal_balance.differs).toBe(true);
    let n = 0; const audit = auditEntries(rows.filter((r) => r.differs), { at: '2027-04-01T10:00:00Z', by: 'lyman', document: 'statement.pdf', id: () => `a${++n}` });
    expect(audit[0]).toEqual({ id: 'a1', at: '2027-04-01T10:00:00Z', by: 'lyman', document: 'statement.pdf', field: 'Loan amount', from: '213069.59', to: '213000' }); expect(audit[1].from).toBe('Not recorded');
  });
});
