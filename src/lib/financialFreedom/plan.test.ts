import { describe, it, expect } from 'vitest';
import { DEMO, project, exactPayment, type Strategy } from './engine';
import { amortize } from '@/lib/realEstate/engine';
import { payoffTargets, auditPlan, PAYOFF_PRESETS } from './plan';

const loan = DEMO.loan; const ctx = DEMO.ctx;

describe('one shared calculator', () => {
  it('Real Estate and Financial Freedom produce the same schedule', () => {
    const re = amortize({ balance: 213000, ratePct: 6.6, termMonths: 360, start: '2027-03', extra: () => 200 });
    const ff = project(loan, [DEMO.strategies[0]]);
    expect(re.payment).toBe(1360.34); expect(re.months).toBe(ff.months); expect(re.payoffMonth).toBe(ff.payoffMonth); expect(re.totalInterest).toBe(ff.totalInterest);
    expect(re.rows[0].interest).toBe(1171.5); expect(re.rows[0].principal).toBe(188.84);
  });
});

describe('payoff targets', () => {
  const t = payoffTargets(loan, [], {}, 8);
  const row = (k: string) => t.rows.find((r) => r.key === k)!;
  it('offers 30, 15, 10, 7 and 5 years plus a custom target', () => {
    expect(PAYOFF_PRESETS.map((p) => p.years)).toEqual([null, 15, 10, 7, 5]);
    expect(t.rows.map((r) => r.years)).toEqual([30, 15, 10, 7, 5, 8]);
  });
  it('the standard target needs nothing extra', () => { expect(row('standard').monthly).toBe(0); expect(row('standard').alreadyMet).toBe(true); expect(row('standard').calculatedMonth).toBe('2057-02'); });
  it('the monthly amount is the gap between the two level payments', () => {
    for (const k of ['conservative', 'moderate', 'aggressive', 'super']) {
      const r = row(k); expect(r.monthly).toBeCloseTo(exactPayment(213000, 6.6, r.targetMonths) - exactPayment(213000, 6.6, 360), 1);
      expect(r.months).toBe(r.targetMonths); expect(r.calculatedMonth).toBe(r.desiredMonth);
    }
    expect(row('aggressive').desiredMonth).toBe('2034-02'); expect(row('super').desiredMonth).toBe('2032-02');
  });
  it('a once-a-year amount costs more than twelve monthly amounts and still reaches the date', () => {
    const r = row('moderate'); expect(r.annualReachable).toBe(true); expect(r.annual).toBeGreaterThan(r.monthly * 12);
    const run = project(loan, [{ id: 'a', kind: 'ANNUAL', amount: r.annual, active: true }]); expect(run.months).toBeLessThanOrEqual(120);
  });
  it('counts what the current plan already pays, and separates the desired date from the calculated one', () => {
    const s = DEMO.strategies.slice(0, 4); const p = payoffTargets(loan, s, ctx); const seven = p.rows.find((r) => r.key === 'aggressive')!; const ten = p.rows.find((r) => r.key === 'moderate')!;
    expect(seven.monthly).toBeLessThan(row('aggressive').monthly);
    expect(ten.alreadyMet).toBe(true); expect(ten.monthly).toBe(0); expect(ten.calculatedMonth < ten.desiredMonth).toBe(true); expect(ten.calculatedMonth).toBe(p.current.payoffMonth);
  });
});

describe('calculation audit', () => {
  const ids = ['d-monthly', 'd-quarterly', 'd-refund', 'd-raise'];
  const a = auditPlan(loan, DEMO.strategies, ids, ctx, { asOf: '2026-12' });
  it('matches the calculator and adds up by source', () => {
    const p = project(loan, DEMO.strategies.filter((s) => ids.includes(s.id)), ctx);
    expect(a.totals.payoffMonth).toBe(p.payoffMonth); expect(a.totals.interestPaid).toBe(p.totalInterest); expect(a.totals.paymentsEliminated).toBe(360 - p.months);
    expect(a.totals.interestAvoided).toBeCloseTo(276723.58 - p.totalInterest, 1); expect(a.totals.beginningBalance).toBe(213000); expect(a.totals.endingBalance).toBe(0);
    expect(a.sources.reduce((t, s) => t + s.total, 0)).toBeCloseTo(p.totalExtra, 0); expect(a.errors).toEqual([]);
    expect(a.years.at(-1)!.cumulativeExtra).toBeCloseTo(p.totalExtra, 0); expect(a.years[0].opening).toBe(213000); expect(a.years.at(-1)!.balance).toBe(0);
  });
  it('shows each source, its frequency and next payment', () => {
    const q = a.sources.find((s) => s.id === 'd-quarterly')!; expect(q.status).toBe('INCLUDED'); expect(q.frequency).toBe('Quarterly (Mar, Jun, Sep, Dec)'); expect(q.nextMonth).toBe('2027-03'); expect(q.nextAmount).toBe(1900);
    expect(a.sources.find((s) => s.id === 'd-monthly')!.firstYear).toBe(2400);
    const raise = a.sources.find((s) => s.id === 'd-raise')!; expect(raise.nextMonth).toBe('2027-07'); expect(a.years[0].cumulativeRaise).toBeCloseTo(130.91, 2); expect(a.years[1].cumulativeRaise).toBeGreaterThan(a.years[0].cumulativeRaise);
  });
  it('flags a contribution that is switched on but left out', () => {
    const stretch = a.sources.find((s) => s.id === 'd-stretch')!; expect(stretch.status).toBe('NOT_INCLUDED'); expect(stretch.total).toBe(0);
    expect(a.warnings.some((w) => w.includes('Annual stretch contribution'))).toBe(true);
  });
  it('explains duplicates, other debts, missing amounts and switched-off entries', () => {
    const extra: Strategy[] = [
      { id: 'dup', name: 'Monthly again', kind: 'MONTHLY', amount: 200, source: 'Monthly surplus', active: true },
      { id: 'car', name: 'Car extra', kind: 'MONTHLY', amount: 50, targetDebt: 'Car loan', active: true },
      { id: 'blank', name: 'No amount', kind: 'MONTHLY', active: true }, { id: 'off', name: 'Paused', kind: 'MONTHLY', amount: 75, active: false },
      { id: 'late', name: 'Too late', kind: 'MONTHLY', amount: 100, start: '2050-01', active: true },
    ];
    const b = auditPlan(loan, [...DEMO.strategies, ...extra], [...ids, 'dup', 'car', 'blank', 'off', 'late'], ctx, { asOf: '2026-12' });
    const why = (id: string) => b.sources.find((s) => s.id === id)!;
    expect(why('dup').reason).toContain('counted once'); expect(why('car').reason).toContain('Car loan'); expect(why('blank').reason).toBe('No amount is entered');
    expect(why('late').reason).toBe('Starts after the loan is already paid off'); expect(why('off').status).toBe('OFF');
    expect(b.totals.payoffMonth).toBe(a.totals.payoffMonth); expect(b.warnings).toHaveLength(5);
  });
  it('reports calculation errors instead of a result that looks fine', () => {
    expect(auditPlan({ ...loan, payment: 500 }, [], [], {}, { asOf: '2026-12' }).errors.join(' ')).toContain('less than the interest');
    expect(auditPlan({ ...loan, ratePct: 0 }, [], [], {}, { asOf: '2026-12' }).errors.join(' ')).toContain('interest rate');
  });
});
