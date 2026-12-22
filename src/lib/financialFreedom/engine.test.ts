import { describe, it, expect } from 'vitest';
import { project, savings, requiredExtra, runScenario, countedStrategies, strategyAmount, raiseIncrease, setRole, refundStrategy, discoveryProgress, annualSummary, DEMO, EMPTY_PROFILE, type Strategy, type Loan } from './engine';

const loan = DEMO.loan; const base = project(loan);
const by = (id: string) => DEMO.scenarios.find((s) => s.id === id)!;
const run = (id: string) => runScenario(loan, by(id), DEMO.strategies, DEMO.ctx, base);

describe('acceptance: $213,000, 30 years, 6.6%', () => {
  it('matches the standard amortization figures', () => {
    expect(base.payment).toBe(1360.34);
    expect(base.rows[0].interest).toBe(1171.5);
    expect(base.rows[0].principal).toBe(188.84);
    expect(base.rows[1].principal).toBe(189.88);
    expect(base.totalInterest).toBeCloseTo(276723.58, 1);
    expect(base.totalPaid).toBeCloseTo(489723.58, 1);
    expect(base.months).toBe(360); expect(base.payoffMonth).toBe('2057-02'); expect(base.endingBalance).toBe(0);
    expect(DEMO.appraisedValue - loan.balance).toBe(20000);
  });
  it('one-time extra principal with the first payment', () => {
    const one = (amount: number) => savings(base, project(loan, [{ id: 'x', kind: 'ONE_TIME', amount, start: '2027-03' }])).interestSaved;
    expect(Math.abs(one(200) - 1232.43)).toBeLessThan(1);
    expect(Math.abs(one(189.88) - 1170.46)).toBeLessThan(1);
  });
  it('paying $3,000 sooner saves more than paying it later', () => {
    const at = (m: string) => savings(base, project(loan, [{ id: 'x', kind: 'ONE_TIME', amount: 3000, start: m }])).interestSaved;
    const expected: [string, number][] = [['2027-03', 17666], ['2027-04', 17557], ['2027-05', 17450], ['2027-06', 17342], ['2028-03', 16399]];
    for (const [m, v] of expected) expect(Math.abs(at(m) - v)).toBeLessThan(3);
  });
  it('reproduces the seven demonstration scenarios from their inputs', () => {
    const expected: [string, string, number][] = [['s1', '2057-02', 0], ['s2', '2048-04', 94444], ['s3', '2040-07', 168658], ['s4', '2038-09', 185028], ['s5', '2036-04', 205792], ['s6', '2034-05', 217622], ['s7', '2033-12', 222786]];
    for (const [id, payoff, saved] of expected) { const r = run(id); expect(r.result.payoffMonth).toBe(payoff); expect(Math.abs(r.interestSaved - saved)).toBeLessThan(5); }
    expect(run('s2').result.months).toBe(254);
  });
});

describe('engine rules', () => {
  it('handles zero interest and zero extra payments', () => {
    const z = project({ balance: 12000, ratePct: 0, termMonths: 24, start: '2027-01' });
    expect(z.payment).toBe(500); expect(z.totalInterest).toBe(0); expect(z.months).toBe(24); expect(z.endingBalance).toBe(0);
    expect(project(loan, []).totalInterest).toBe(base.totalInterest);
  });
  it('never applies more extra principal than is owed', () => {
    const p = project({ balance: 5000, ratePct: 6, termMonths: 60, start: '2027-01' }, [{ id: 'x', kind: 'ONE_TIME', amount: 99999, start: '2027-01' }]);
    expect(p.months).toBe(1); expect(p.endingBalance).toBe(0); expect(p.totalExtra).toBeLessThan(5000); expect(p.totalPaid).toBeCloseTo(5025, 2);
  });
  it('adds several payments that fall in the same month', () => {
    const p = project(loan, [{ id: 'a', kind: 'ONE_TIME', amount: 500, start: '2027-06' }, { id: 'b', kind: 'ONE_TIME', amount: 700, start: '2027-06' }]);
    expect(p.rows[3].extra).toBe(1200);
  });
  it('ignores canceled, postponed and paused payments, and moves a rescheduled one without duplicating it', () => {
    const s: Strategy = { id: 'a', kind: 'ONE_TIME', amount: 1000, start: '2027-06' };
    for (const off of [{ status: 'Canceled' }, { status: 'Postponed' }, { active: false }]) expect(project(loan, [{ ...s, ...off }]).totalExtra).toBe(0);
    const moved = project(loan, [{ ...s, start: '2027-09' }]);
    expect(moved.totalExtra).toBe(1000); expect(moved.rows[3].extra).toBe(0); expect(moved.rows[6].extra).toBe(1000);
  });
  it('a missed payment leaves interest unpaid and delays payoff', () => {
    const p = project({ ...loan, payment: 1360.34 }, [], {}, { missed: ['2027-06'] });
    expect(p.rows[3].missed).toBe(true); expect(p.rows[3].balance).toBeGreaterThan(p.rows[2].balance); expect(p.negativeAmortization).toBe(true); expect(p.months).toBeGreaterThan(360);
  });
  it('uses a verified required payment when one is given', () => {
    const p = project({ balance: 100000, ratePct: 6, termMonths: 360, start: '2027-01', payment: 900 });
    expect(p.payment).toBe(900); expect(p.months).toBeLessThan(360); expect(p.endingBalance).toBe(0);
  });
  it('counts a household payment entered twice only once', () => {
    const q: Strategy = { id: 'l', kind: 'QUARTERLY', amount: 1900, source: 'Household quarterly contribution', contributor: 'Lyman' };
    const twice = [q, { ...q, id: 'k', contributor: 'Kateri' }];
    expect(countedStrategies(twice).counted).toHaveLength(1); expect(countedStrategies(twice).duplicates).toEqual([{ id: 'k', of: 'l' }]);
    expect(project(loan, twice).totalInterest).toBe(project(loan, [q]).totalInterest);
    expect(countedStrategies([q, { ...q, id: 'k', distinct: true }]).counted).toHaveLength(2);
  });
  it('projects raises only from the raise month and accepts actual increases', () => {
    expect(raiseIncrease(DEMO.ctx, '2027-03', '2027-06')).toBe(0);
    expect(raiseIncrease(DEMO.ctx, '2027-03', '2027-07')).toBeCloseTo(130.91, 2);
    expect(raiseIncrease(DEMO.ctx, '2027-03', '2028-07')).toBeCloseTo(265.74, 2);
    expect(raiseIncrease({ ...DEMO.ctx, actualRaises: { '2027': 90 } }, '2027-03', '2027-12')).toBe(90);
    expect(strategyAmount({ id: 'r', kind: 'RAISE_SHARE', pct: 50 }, '2027-08', DEMO.ctx, '2027-03')).toBeCloseTo(65.45, 2);
  });
  it('supports biweekly, growth, skipped years and surplus shares', () => {
    expect(strategyAmount({ id: 'b', kind: 'BIWEEKLY', amount: 100 }, '2027-05', {}, '2027-03')).toBeCloseTo(216.67, 2);
    expect(strategyAmount({ id: 'g', kind: 'MONTHLY', amount: 100, growthPct: 10 }, '2028-03', {}, '2027-03')).toBeCloseTo(110, 6);
    expect(strategyAmount({ id: 'a', kind: 'ANNUAL', amount: 3000, months: '4', skipYears: '2028' }, '2028-04', {}, '2027-03')).toBe(0);
    expect(strategyAmount({ id: 's', kind: 'SURPLUS_PCT', pct: 50 }, '2027-05', { surplus: 400 }, '2027-03')).toBe(200);
    expect(strategyAmount({ id: 's', kind: 'SURPLUS_PCT', pct: 50 }, '2027-05', { surplus: -50 }, '2027-03')).toBe(0);
  });
});

describe('reverse calculator and scenarios', () => {
  it('finds the level extra payment for a target payoff', () => {
    const need = requiredExtra(loan, 84, 'MONTHLY');
    expect(need.reachable).toBe(true);
    const p = project(loan, [{ id: 'f', kind: 'MONTHLY', amount: need.amount }]);
    expect(p.months).toBeLessThanOrEqual(84);
    expect(project(loan, [{ id: 'f', kind: 'MONTHLY', amount: need.amount - 5 }]).months).toBeGreaterThan(84);
    expect(requiredExtra(loan, 360, 'MONTHLY').amount).toBe(0);
  });
  it('shows the shortfall instead of an unrealistic plan', () => {
    const r = runScenario(loan, { id: 'a', name: 'Aggressive', targetYears: 7, strategyIds: [] }, [], { surplus: 400 }, base);
    expect(r.result.months).toBeLessThanOrEqual(84); expect(r.shortfall).toBeGreaterThan(1000);
    expect(runScenario(loan, { id: 'n', name: 'Do Nothing', strategyIds: [] }, [], {}, base).shortfall).toBeNull();
  });
  it('keeps one Official, one Stretch and one Contingency', () => {
    const out = setRole(DEMO.scenarios, 's2', 'Official');
    expect(out.filter((s) => s.role === 'Official').map((s) => s.id)).toEqual(['s2']); expect(out.find((s) => s.id === 's7')!.role).toBe('Stretch');
  });
  it('summarises by calendar year', () => {
    const y = annualSummary(base.rows); expect(y[0].year).toBe(2027); expect(y[y.length - 1].balance).toBe(0);
  });
});

describe('discovery', () => {
  it('tracks progress and builds dated refund payments only for mortgage years', () => {
    expect(discoveryProgress(EMPTY_PROFILE)).toMatchObject({ done: 0, pct: 0, next: 'income' });
    expect(discoveryProgress({ ...EMPTY_PROFILE, confirmed: { income: true }, skipped: { refunds: true } })).toMatchObject({ done: 2, next: 'mortgage' });
    const s = refundStrategy([{ id: '1', year: 2027, amount: 3000 }, { id: '2', year: 2028, amount: 6000, toMortgage: false }, { id: '3', year: 2029, amount: 3000 }], 4, 50)!;
    expect(s.custom).toEqual([{ month: '2027-04', amount: 1500 }, { month: '2029-04', amount: 1500 }]);
    expect(refundStrategy([], 4, 100)).toBeNull();
  });
});
