import { describe, it, expect } from 'vitest';
import { DEMO, project, type Strategy } from './engine';
import { principalTiming, timingOptions, compareTiming, investValue, debtValue, compareOptions, optimizeDebts, compareMethods, detectConflicts, fundingOf, stressTest, paymentFor, type OptDebt } from './optimize';

const loan = DEMO.loan; const near = (a: number, b: number, tol = 1) => expect(Math.abs(a - b)).toBeLessThan(tol);
const mortgage = { key: 'm', label: 'Mortgage', balance: 213000, ratePct: 6.6, payment: paymentFor(loan), mortgage: true };

describe('principal timing', () => {
  it('advances one amortization line for the next scheduled principal', () => {
    const t = principalTiming(loan, 189.88, '2027-03')!;
    expect(t.thisPrincipal).toBe(188.84); expect(t.thisInterest).toBe(1171.5); expect(t.nextPrincipal).toBe(189.88);
    expect(t.linesAdvanced).toBe(1); expect(t.upcomingPrincipal).toBe(189.88); expect(t.monthsEliminated).toBe(1); near(t.interestAvoided, 1170.46);
  });
  it('shows the cost of waiting on a $3,000 payment', () => {
    const rows = compareTiming(loan, 3000, [...timingOptions('2027-03'), { key: 'custom', label: 'Custom', month: '2028-03' }]);
    const by = Object.fromEntries(rows.map((r) => [r.month, r]));
    near(by['2027-03'].result!.interestAvoided, 17666, 3); near(by['2027-04'].result!.interestAvoided, 17557, 3); near(by['2027-05'].result!.interestAvoided, 17450, 3);
    near(by['2027-06'].result!.interestAvoided, 17342, 3); near(by['2028-03'].result!.interestAvoided, 16399, 3);
    expect(by['2027-03'].costOfWaiting).toBe(0); near(by['2028-03'].costOfWaiting!, 1267, 5);
    expect(rows.find((r) => r.key === 'quarter')!.month).toBe('2027-06');
  });
  it('never applies more than is owed and ignores months outside the loan', () => {
    expect(principalTiming(loan, 500000, '2027-03')!.applied).toBeLessThan(213000);
    expect(principalTiming(loan, 1000, '2026-01')).toBeNull(); expect(principalTiming(loan, 0, '2027-03')).toBeNull();
  });
});

describe('opportunity cost: $5,000 over ten years', () => {
  const i = { amount: 5000, years: 10 };
  it('matches the illustrative figures', () => {
    near(investValue(i, 4).total, 7401); near(investValue(i, 7).total, 9836); near(investValue(i, 9).total, 11837);
    const eq = debtValue(mortgage, i, 7); near(eq.illiquid, 9656, 2); expect(eq.liquid).toBe(0); near(eq.interestAvoided, 4656, 2);
  });
  it('uses the same contributions for every option and keeps equity apart from liquid money', () => {
    const c = compareOptions({ amount: 5000, monthly: 100, years: 10, cashRatePct: 2 }, [mortgage]);
    expect(c.contributed).toBe(17000); expect(c.rows.map((r) => r.kind)).toEqual(['INVEST', 'MORTGAGE', 'CASH']);
    const m = c.rows[1].values[0]; expect(m.liquid).toBe(0); expect(m.illiquid).toBeGreaterThan(17000);
  });
  it('invests the freed payment once a debt is cleared, without counting the contribution twice', () => {
    const small = { key: 'd', label: 'Loan', balance: 3000, ratePct: 10, payment: 150 };
    const v = debtValue(small, { amount: 3000, years: 2 }, 0);
    expect(v.payoffMonths).toBe(1); expect(v.liquid).toBeCloseTo(v.total, 2);
    // Baseline pays the same $150 until its own payoff, so the freed payments equal the principal plus the interest avoided.
    near(v.total, 3000 + v.interestAvoided, 0.05);
  });
  it('applies fees, taxes on gains, employer match and inflation', () => {
    expect(investValue({ ...i, feePct: 1 }, 5).total).toBeCloseTo(investValue(i, 4).total, 2);
    near(investValue({ ...i, taxPct: 20 }, 4).total, 5000 + 2401.22 * 0.8); near(investValue({ ...i, matchPct: 50 }, 4).total, 7401.22 * 1.5);
    near(investValue({ ...i, inflationPct: 4 }, 4).todayDollars, 5000);
  });
});

describe('debt optimizer', () => {
  const debts: OptDebt[] = [
    { id: 'a', label: 'Card', balance: 2000, ratePct: 22, payment: 60 }, { id: 'b', label: 'Car', balance: 9000, ratePct: 5, payment: 300 },
    { id: 'c', label: 'Small loan', balance: 800, ratePct: 9, payment: 40 },
  ]; const o = { start: '2027-03', investReturnPct: 6, horizonMonths: 60 };
  it('orders debts by each method', () => {
    expect(optimizeDebts(debts, 200, 'SNOWBALL', o).order).toEqual(['Small loan', 'Card', 'Car']);
    expect(optimizeDebts(debts, 200, 'AVALANCHE', o).order).toEqual(['Card', 'Small loan', 'Car']);
    expect(optimizeDebts(debts, 200, 'CASHFLOW', o).order[0]).toBe('Small loan');
    expect(optimizeDebts(debts, 200, 'CUSTOM', { ...o, order: ['b', 'a', 'c'] }).order).toEqual(['Car', 'Card', 'Small loan']);
    expect(optimizeDebts(debts, 200, 'OPPORTUNITY', o).order).toEqual(['Card', 'Small loan']);
  });
  it('avalanche never costs more interest than snowball, and every method spends the same each month', () => {
    const all = compareMethods(debts, 200, o); const get = (m: string) => all.find((r) => r.method === m)!;
    expect(get('AVALANCHE').totalInterest).toBeLessThanOrEqual(get('SNOWBALL').totalInterest);
    expect(new Set(all.map((r) => r.monthlyBudget)).size).toBe(1); expect(all.some((r) => r.method === 'CUSTOM')).toBe(false);
    expect(get('SNOWBALL').debtFreeMonth).toBeTruthy(); expect(get('SNOWBALL').firstRelease!.label).toBe('Small loan');
  });
  it('rolls freed payments forward and invests once debt-free', () => {
    const r = optimizeDebts(debts, 200, 'AVALANCHE', o); expect(r.remainingAtHorizon).toBe(0); expect(r.investedAtHorizon).toBeGreaterThan(0); expect(r.position).toBe(r.investedAtHorizon);
  });
  it('handles forgiveness, promotional rates and prepayment restrictions', () => {
    const special: OptDebt[] = [{ id: 's', label: 'Student loan', balance: 50000, ratePct: 7, payment: 300, forgivenessMonth: '2029-03' }, { id: 'p', label: 'Promo card', balance: 3000, ratePct: 24, promoRatePct: 0, promoEnds: '2027-12', payment: 50 }, { id: 'r', label: 'Restricted', balance: 1000, ratePct: 30, payment: 50, noPrepay: true }];
    const marginal = optimizeDebts(special, 300, 'MARGINAL', o); expect(marginal.order).toEqual(['Promo card']);
    expect(optimizeDebts(special, 300, 'AVALANCHE', o).order[0]).toBe('Student loan');
    expect(marginal.forgiven).toBeGreaterThan(0); expect(marginal.releases.find((x) => x.label === 'Student loan')!.forgiven).toBe(true);
    expect(marginal.forgiven).toBeGreaterThan(optimizeDebts(special, 300, 'AVALANCHE', o).forgiven);
  });
  it('charges no interest at 0%', () => { expect(optimizeDebts([{ id: 'z', label: 'Zero', balance: 1200, ratePct: 0, payment: 100 }], 0, 'SNOWBALL', o).totalInterest).toBe(0); });
});

describe('funding conflict detector', () => {
  const refund: Strategy = { id: 'r', name: 'Refund to mortgage', kind: 'ANNUAL', amount: 3000, months: [4], source: 'Tax refund', active: true };
  const base = { loan, ctx: { takeHome: 4363.52, raisePct: 3, surplus: 400 }, reserve: { balance: 8000, minimum: 5000 } };
  it('flags a refund assigned to the mortgage and to another goal', () => {
    const r = detectConflicts({ ...base, strategies: [refund], refunds: [{ year: 2027, amount: 3000, toMortgage: false, otherGoal: 'a home improvement project' }] });
    const c = r.conflicts.find((x) => x.kind === 'REFUND_OVERALLOCATED')!;
    expect(c.amount).toBe(3000); expect(c.year).toBe(2027); expect(c.message).toContain('a home improvement project'); expect(c.message).toContain('exceed the refund by $3,000'); expect(c.fix).toBe('PAUSE');
  });
  it('passes a plan that fits and says what it could not check', () => {
    const ok = detectConflicts({ ...base, strategies: [refund, { id: 'm', kind: 'MONTHLY', amount: 200, active: true }], refundEstimate: 3000 });
    expect(ok.ok).toBe(true);
    expect(detectConflicts({ ...base, strategies: [refund] }).unchecked.join(' ')).toContain('Tax refunds');
  });
  it('flags duplicates, including the same contribution under two household members', () => {
    const a: Strategy = { id: 'a', kind: 'QUARTERLY', amount: 950, source: 'Household contribution', contributor: 'Lyman', active: true };
    const c = detectConflicts({ ...base, strategies: [a, { ...a, id: 'b', contributor: 'Kateri' }] }).conflicts.find((x) => x.kind === 'DUPLICATE')!;
    expect(c.title).toBe('Household contribution entered twice'); expect(c.strategyIds).toEqual(['b', 'a']); expect(c.fix).toBe('DEDUPE');
  });
  it('flags payments above the surplus and lump payments due before they are saved', () => {
    const over = detectConflicts({ ...base, strategies: [{ id: 'm', kind: 'MONTHLY', amount: 500, active: true }] }).conflicts[0];
    expect(over.kind).toBe('PAYMENTS_EXCEED_SURPLUS'); expect(over.amount).toBe(1000); // 10 months of 2027 at $100 over
    const early = detectConflicts({ ...base, strategies: [{ id: 'q', kind: 'ONE_TIME', amount: 1500, start: '2027-04', active: true }] }).conflicts[0];
    expect(early.kind).toBe('UNFUNDED_PAYMENT'); expect(early.amount).toBe(700);
  });
  it('flags negative cash flow, a low reserve, optimistic raises and missing details', () => {
    const kinds = (i: any) => detectConflicts(i).conflicts.map((c) => c.kind);
    expect(kinds({ ...base, ctx: { surplus: -50 }, strategies: [{ id: 'm', kind: 'MONTHLY', amount: 100, active: true }] })).toContain('NEGATIVE_CASH_FLOW');
    expect(kinds({ ...base, reserve: { balance: 900, minimum: 7000 }, strategies: [refund], refundEstimate: 3000 })).toEqual(['LOW_RESERVE']);
    expect(kinds({ ...base, ctx: { ...base.ctx, raisePct: 8 }, strategies: [{ id: 'x', kind: 'RAISE_SHARE', pct: 50, active: true }] })).toContain('OPTIMISTIC_RAISE');
    expect(kinds({ ...base, loan: null, strategies: [{ id: 'x', kind: 'ONE_TIME', active: true }] })).toEqual(['MISSING_DETAILS', 'MISSING_DETAILS']);
    expect(kinds({ ...base, strategies: [{ id: 'x', kind: 'MONTHLY', active: false }] })).toEqual([]);
  });
  it('flags one named source funding two goals', () => {
    const r = detectConflicts({ ...base, strategies: [{ id: 'a', kind: 'ANNUAL', amount: 1000, source: 'Bonus', active: true }, { id: 'b', kind: 'ANNUAL', amount: 1000, source: 'bonus', targetDebt: 'Student loans', active: true, distinct: true }] });
    expect(r.conflicts.map((c) => c.kind)).toEqual(['MULTIPLE_GOALS']);
  });
  it('classifies funding sources', () => {
    expect(fundingOf({ id: '1', kind: 'MONTHLY' })).toBe('SURPLUS'); expect(fundingOf({ id: '1', kind: 'ANNUAL', source: 'Federal tax refund' })).toBe('REFUND');
    expect(fundingOf({ id: '1', kind: 'RAISE_SHARE' })).toBe('RAISE'); expect(fundingOf({ id: '1', kind: 'QUARTERLY', source: 'Household quarterly contribution' })).toBe('OTHER');
  });
});

describe('stress tests', () => {
  const all = DEMO.strategies; const ctx = DEMO.ctx; const plan = project(loan, all, ctx);
  it('changes nothing when no stress is applied', () => {
    const r = stressTest(loan, all, ctx, {}); expect(r.stressed.payoffMonth).toBe(plan.payoffMonth); expect(r.extraInterest).toBe(0); expect(r.monthsLater).toBe(0);
  });
  it('a year without a refund or with missed quarterly payments delays payoff', () => {
    const noRefund = stressTest(loan, all, ctx, { noRefundYear: 2028 }); expect(noRefund.extraInterest).toBeGreaterThan(0); expect(noRefund.monthsLater).toBeGreaterThanOrEqual(0);
    const missed = stressTest(loan, all, ctx, { skipQuarterlyYear: 2028 }); expect(missed.extraInterest).toBeGreaterThan(noRefund.extraInterest);
  });
  it('lower raises and smaller household contributions slow the plan', () => {
    expect(stressTest(loan, all, ctx, { raisePct: 1 }).monthsLater).toBeGreaterThan(0);
    expect(stressTest(loan, all, ctx, { contributionChangePct: -50 }).monthsLater).toBeGreaterThan(0);
  });
  it('an income drop is absorbed by extra payments, then the reserve, then reported as uncovered', () => {
    const s: Strategy[] = [{ id: 'm', kind: 'MONTHLY', amount: 200, active: true }];
    const r = stressTest(loan, s, ctx, { incomeLossPct: 50, incomeLossFrom: '2027-06', incomeLossMonths: 3 }, { reserve: 5000, minReserve: 1000 });
    // 50% of $4,363.52 is $2,181.76 a month: $200 comes from the extra payment, $1,981.76 from the reserve, for three months.
    expect(r.extraPrincipalLost).toBe(600); expect(r.reserveUsed).toBe(5000); near(r.uncovered, 945.28, 0.02); expect(r.firstShortMonth).toBe('2027-08'); expect(r.belowMinimum).toBe(true);
  });
  it('an emergency uses the reserve first and pauses extra payments until the rest is covered', () => {
    const s: Strategy[] = [{ id: 'm', kind: 'MONTHLY', amount: 200, active: true }];
    const r = stressTest(loan, s, ctx, { emergencyAmount: 3000, emergencyMonth: '2027-05' }, { reserve: 2000 });
    expect(r.reserveUsed).toBe(2000); expect(r.extraPrincipalLost).toBe(1000); expect(r.unrecoveredCost).toBe(0); expect(r.uncovered).toBe(0); expect(r.extraInterest).toBeGreaterThan(0);
  });
  it('a higher rate raises the payment, and retirement timing reports the balance still owed', () => {
    const r = stressTest(loan, all, ctx, { rateIncreasePct: 1, retirementAge: 62 }, { birthDate: '1967-06-25' });
    expect(r.paymentChange).toBeGreaterThan(0); expect(r.retirement!.month).toBe('2029-06'); expect(r.retirement!.stressedBalance).toBeGreaterThan(r.retirement!.baselineBalance);
    expect(stressTest(loan, all, ctx, { retirementAge: 62 }).notes.join(' ')).toContain('birth date');
  });
});
