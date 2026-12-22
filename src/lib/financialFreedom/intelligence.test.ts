import { describe, it, expect } from 'vitest';
import { project, exactPayment, DEMO } from './engine';
import { readinessScore, analyzeRefi, wealthImpact, reviewSchedule, runCoachTool, type CurrentLoan } from './intelligence';

const cur: CurrentLoan = { balance: 213000, ratePct: 6.6, remainingMonths: 360, payment: exactPayment(213000, 6.6, 360), start: '2027-03', value: 233000 };

describe('readiness score', () => {
  const full = { takeHome: 5000, surplus: 500, plannedExtraMonthly: 400, emergencyBalance: 27000, minReserve: 10000, debtPayments: 1500, payoffMonth: '2035-01', retireMonth: '2037-06', grossSalary: 80000, retirementContrib: 1000, employment: 'Full-time', otherIncomeMonthly: 300, raisePct: 3, hasOfficial: true, officialShortfall: 0, officialMonthly: 400 };
  it('uses the six weights from the brief and totals 100', () => {
    const r = readinessScore(full);
    expect(r.categories.map((c) => c.weight)).toEqual([25, 20, 20, 15, 10, 10]);
    expect(r.scoredWeight).toBe(100); expect(r.complete).toBe(true); expect(r.score).toBe(100); expect(r.band).toBe('Strong');
  });
  it('leaves unknown inputs out instead of scoring them as zero', () => {
    const r = readinessScore({ takeHome: 5000, surplus: 250 });
    expect(r.scoredWeight).toBe(15); expect(r.points).toBe(7.5); expect(r.score).toBe(50); expect(r.complete).toBe(false);
    expect(r.missing).toContain('Emergency savings balance, take-home pay and surplus');
    expect(readinessScore({}).score).toBeNull();
  });
  it('scores an unaffordable plan and a late payoff lower', () => {
    const r = readinessScore({ ...full, officialShortfall: 200, payoffMonth: '2039-06' });
    expect(r.categories.find((c) => c.key === 'goals')!.earned).toBe(5);
    expect(r.categories.find((c) => c.key === 'debt')!.parts[1].earned).toBe(6);
  });
});

describe('refinance, recast and HELOC analyzer', () => {
  it('shows only the current mortgage until other terms are entered', () => {
    const r = analyzeRefi(cur, {});
    expect(r.options.map((o) => o.key)).toEqual(['current']); expect(r.heloc).toBeNull();
    expect(r.options[0].totalInterest).toBeCloseTo(project(DEMO.loan).totalInterest, 0); expect(r.options[0].months).toBe(360);
  });
  it('finds the month a refinance covers its costs', () => {
    const o = analyzeRefi(cur, { refiRatePct: 5.6, refiTermYears: 30, refiCosts: 6000 }).options.find((x) => x.key === 'refi')!;
    expect(o.payment).toBeCloseTo(exactPayment(213000, 5.6, 360), 2); expect(o.paymentChange).toBeLessThan(0); expect(o.cashNeeded).toBe(6000);
    // Interest falls by about 1% of the balance a year, so $6,000 takes a little under three years to recover.
    expect(o.breakEvenMonths).toBeGreaterThan(30); expect(o.breakEvenMonths).toBeLessThan(40); expect(o.vsCurrent).toBeLessThan(0);
  });
  it('never breaks even when the new rate is not lower', () => {
    expect(analyzeRefi(cur, { refiRatePct: 6.6, refiTermYears: 30, refiCosts: 4000 }).options[1].breakEvenMonths).toBeNull();
  });
  it('a recast lowers the payment and keeps the payoff date; the same lump without a recast ends sooner', () => {
    const r = analyzeRefi(cur, { recastLump: 20000, recastFee: 250 }); const recast = r.options.find((x) => x.key === 'recast')!; const lump = r.options.find((x) => x.key === 'lump')!;
    expect(recast.payment).toBeCloseTo(exactPayment(193000, 6.6, 360), 2); expect(recast.months).toBe(360); expect(recast.cashNeeded).toBe(20250);
    expect(lump.paymentChange).toBe(0); expect(lump.months).toBeLessThan(360); expect(lump.totalInterest).toBeLessThan(recast.totalInterest);
    expect(recast.risks[0]).toMatch(/Not every lender/);
  });
  it('does not assume HELOC eligibility or that a promotional rate lasts', () => {
    const r = analyzeRefi(cur, { helocRatePct: 2.99, helocIntroMonths: 12, helocPostPct: 8.5, maxCltvPct: 85 }); const h = r.options.find((x) => x.key === 'heloc')!;
    expect(r.heloc).toEqual({ line: 198050, status: 'OVER_LIMIT' }); expect(h.risks.some((x) => /unlikely today/.test(x))).toBe(true); expect(h.paidOff).toBe(false);
    expect(h.sensitivity!.map((s) => s.bump)).toEqual([0, 1, 2, 3]); expect(h.sensitivity![3].totalInterest).toBeGreaterThan(h.sensitivity![0].totalInterest);
    expect(analyzeRefi({ ...cur, value: null }, { helocRatePct: 7 }).heloc!.status).toBe('UNKNOWN');
    expect(analyzeRefi(cur, { helocRatePct: 9, helocPayment: 1000 }).options[1].paidOff).toBe(false);
  });
  it('a variable refinance payment rises with the rate up to its cap', () => {
    const o = analyzeRefi(cur, { refiRatePct: 5, refiTermYears: 30, refiVariable: true, refiIntroMonths: 60, refiAdjustPct: 1, refiCapPct: 8 }).options[1];
    expect(o.highestPayment).toBeGreaterThan(o.payment); expect(o.months).toBe(360); expect(o.paidOff).toBe(true); expect(o.sensitivity).toHaveLength(4);
  });
});

describe('retirement and net-worth impact', () => {
  const base = project(DEMO.loan); const plan = project(DEMO.loan, DEMO.strategies.slice(0, 2), DEMO.ctx);
  const input = { baseRows: base.rows, planRows: plan.rows, payment: base.payment, balance: 213000, from: '2027-03', years: 30, value: 233000, appreciationPct: 3, retirement: 100000, retirementMonthly: 500, liquid: 0, liquidMonthly: 0, returnPct: 6.6, birthDate: '1967-06-25' };
  it('at a return equal to the loan rate both paths end level, because the same cash is spent on each', () => {
    const w = wealthImpact(input); const end = w.points[w.points.length - 1];
    expect(end.planMortgage).toBe(0); expect(end.baseMortgage).toBe(0);
    expect(Math.abs(end.difference) / end.baseNetWorth).toBeLessThan(0.01);
  });
  it('a higher return favours investing and a lower one favours the payoff plan', () => {
    const last = (r: number) => { const w = wealthImpact({ ...input, returnPct: r }); return w.points[w.points.length - 1].difference; };
    expect(last(9)).toBeLessThan(0); expect(last(4)).toBeGreaterThan(0);
  });
  it('reports the position at a retirement age', () => {
    const a = wealthImpact(input).atAge(70)!; expect(a.month).toBe('2037-06'); expect(a.planMortgage).toBeLessThan(a.baseMortgage); expect(a.baseInvested).toBeGreaterThan(a.planInvested);
    expect(wealthImpact({ ...input, birthDate: null }).atAge(70)).toBeNull();
  });
});

describe('review reminders', () => {
  it('is due today when never done, and a set number of months after it was done', () => {
    const r = reviewSchedule({ plan: '2026-11-15' }, '2026-12-22');
    expect(r.find((x) => x.key === 'plan')).toMatchObject({ due: '2027-02-15', isDue: false }); expect(r.find((x) => x.key === 'score')).toMatchObject({ due: '2026-12-22', isDue: true });
    expect(reviewSchedule({}, '2026-12-22', { off: { score: true } }).some((x) => x.key === 'score')).toBe(false);
  });
  it('brings the refinance check forward when an entered rate is well below the loan rate', () => {
    const r = reviewSchedule({ refi: '2026-10-01' }, '2026-12-22', { loanRatePct: 6.6, offeredRatePct: 5.5 }).find((x) => x.key === 'refi')!;
    expect(r.isDue).toBe(true); expect(r.detail).toMatch(/1\.10 points/);
  });
});

describe('coach calculators', () => {
  const env = { loan: DEMO.loan, strategies: DEMO.strategies.slice(0, 2), ctx: DEMO.ctx, today: '2026-12', mortgageLabel: 'Mortgage' };
  it('answers from the engine, not from stored figures', () => {
    const r = runCoachTool('payoff_target', { years: 7 }, env) as any; const check = project(DEMO.loan, [...env.strategies, { id: 'x', kind: 'MONTHLY', amount: r.extraNeededMonthlyOnTopOfCurrentPlan, active: true }], DEMO.ctx);
    expect(check.months).toBeLessThanOrEqual(84); expect(r.monthlyShortfall).toBeGreaterThan(0);
    const e = runCoachTool('extra_payment', { amount: 5000 }, env) as any; expect(e.month).toBe('2027-03'); expect(e.interestAvoided).toBeGreaterThan(0);
  });
  it('skipping two quarterly payments delays the payoff and costs interest', () => {
    const r = runCoachTool('missed_extra_payments', { count: 2, kind: 'QUARTERLY' }, env) as any;
    expect(r.monthsSkipped).toEqual(['2027-03', '2027-06']); expect(r.principalNotPaid).toBe(3800); expect(r.extraInterest).toBeGreaterThan(0); expect(r.monthsLater).toBeGreaterThanOrEqual(0);
  });
  it('checks affordability against the recorded surplus and refuses bad input', () => {
    expect((runCoachTool('afford_monthly_extra', { amount: 100 }, env) as any).affordable).toBe(false);
    expect((runCoachTool('afford_monthly_extra', { amount: 100 }, { ...env, ctx: { ...DEMO.ctx, surplus: null } }) as any).affordable).toBeNull();
    expect(runCoachTool('extra_payment', {}, env)).toHaveProperty('error'); expect(runCoachTool('move_money', {}, env)).toHaveProperty('error');
  });
});
