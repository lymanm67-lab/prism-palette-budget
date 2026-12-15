import { describe, it, expect } from 'vitest';
import { monthlyPI, amortize, housingPayment, equity, applyValuation, netWorth, closingSummary, DEFAULT_PLANS, runPlan, extraForTarget, helocTransfer, simulateOption, splitWindfall, redirections, retirementLoanTreatment, retirementLoanPayment, homeBudget, netIncomeFor, sweepPlan, projectFunding, projectWealth, type Property, type PlanDebt } from './engine';

const home: Property = { id: 'h', status: 'Pending Closing', purchasePrice: 217000, marketValue: 217000, downPayment: 7595, earnestMoney: 1000, sellerCredits: 9000, originalBalance: 213069.59, currentBalance: 213069.59, rate: 6.6, termYears: 30, firstPaymentDate: '2027-03-01', closingDate: '2027-01-08', annualTax: 3635, monthlyInsurance: 175, monthlyMI: 95.7 };

describe('mortgage math', () => {
  it('computes principal and interest from the amortization formula', () => {
    expect(monthlyPI(213069.59, 6.6, 360)).toBeCloseTo(1360.79, 1);
    expect(housingPayment(home).total).toBeCloseTo(1934.41, 0);
  });
  it('only principal reduces the balance and interest is an expense', () => {
    const a = amortize({ balance: 213069.59, ratePct: 6.6, termMonths: 360, start: '2027-03' });
    expect(a.rows[0].interest).toBe(1171.88);
    expect(a.rows[0].balance).toBeCloseTo(213069.59 - a.rows[0].principal, 2);
    expect(a.rows.at(-1)!.balance).toBe(0); expect(a.months).toBe(360);
  });
  it('extra principal shortens the loan and saves interest', () => {
    const plans = DEFAULT_PLANS.map((p) => runPlan(home, p, { budgetSurplus: 486.59, birthDate: '1967-06-25' }));
    expect(plans[0].months).toBe(360); expect(plans[0].interestSaved).toBe(0);
    expect(plans[1].months).toBeLessThan(plans[0].months); expect(plans[3].months).toBeLessThan(plans[1].months);
    expect(plans[1].interestSaved).toBeGreaterThan(0); expect(plans[1].year1Extra).toBe(3000);
    expect(plans[1].additionalIncomeRequired).toBeGreaterThan(0);
  });
  it('finds the extra payment for a target payoff', () => {
    const x = extraForTarget(213069.59, 6.6, 360, 10);
    const a = amortize({ balance: 213069.59, ratePct: 6.6, termMonths: 360, start: '2027-03', extra: () => x });
    expect(a.months).toBeLessThanOrEqual(120); expect(a.months).toBeGreaterThanOrEqual(119);
  });
});

describe('net worth reconciliation', () => {
  it('starts with $3,930.41 of equity (1.81%), not the full home value', () => {
    const e = equity(home); expect(e.equity).toBe(3930.41); expect(e.equityPct).toBe(1.81); expect(e.ltv).toBeCloseTo(98.19, 2);
  });
  it('keeps a pending purchase out of actual net worth', () => {
    const n = netWorth({ assets: 100000, liabilities: 20000, properties: [home] });
    expect(n.actual.netWorth).toBe(80000); expect(n.projected.netWorth).toBe(83930.41);
    expect(netWorth({ assets: 100000, liabilities: 20000, properties: [{ ...home, status: 'Owned' }] }).actual.netWorth).toBe(83930.41);
  });
  it('closing: no income, earnest counted once, seller credit only offsets costs', () => {
    const c = closingSummary(home, { closingCosts: 6000, prepaids: 1500, escrowDeposit: 1200, fromSavings: 0, retirementLoan: 6295 });
    expect(c.sellerCreditUsed).toBe(8700); expect(c.unusedSellerCredit).toBe(300);
    expect(c.cashToClose).toBe(6595); expect(c.gap).toBe(300); expect(c.incomeRecognized).toBe(0);
    const d = closingSummary(home, { closingCosts: 12000, prepaids: 0, escrowDeposit: 0, fromSavings: 9595, retirementLoan: 0 });
    expect(d.cashToClose).toBe(9595); expect(d.gap).toBe(0);
    // Net worth falls only by financed mortgage insurance and unreimbursed closing costs.
    expect(d.netWorthChange).toBe(-(3664.59 + 3000));
  });
  it('an unverified estimate never overwrites a verified value', () => {
    const v = applyValuation({ ...home, valueVerified: true }, { id: '1', date: '2028-01-01', value: 250000, verified: false });
    expect(v.applied).toBe(false); expect(v.property.marketValue).toBe(217000); expect(v.property.valuations).toHaveLength(1);
    expect(applyValuation(home, { id: '2', date: '2028-01-01', value: 225000, verified: true }).property.marketValue).toBe(225000);
  });
  it('a HELOC advance moves debt without creating wealth', () => {
    const t = helocTransfer({ mortgage: 150000, heloc: 0, amount: 20000, value: 250000, maxCltvPct: 85 });
    expect(t.applied).toBe(20000); expect(t.totalAfter).toBe(t.totalBefore); expect(t.netWorthChange).toBe(0);
    expect(helocTransfer({ mortgage: 213069.59, heloc: 0, amount: 20000, value: 217000, maxCltvPct: 85 }).applied).toBe(0);
  });
  it('compares refinancing on total interest and fees', () => {
    const keep = simulateOption({ key: 'a', label: 'Keep', balance: 200000, ratePct: 6.6, termMonths: 324, capacity: 1500, monthlyMI: 95.7 });
    const refi = simulateOption({ key: 'b', label: 'Refi', balance: 200000, ratePct: 5, termMonths: 360, capacity: 1500, fees: 5000 });
    expect(refi.totalInterest).toBeLessThan(keep.totalInterest); expect(refi.fees).toBe(5000); expect(keep.paidOff && refi.paidOff).toBe(true);
  });
  it('does not double count the retirement plan loan', () => {
    expect(retirementLoanTreatment(139445.85, 8300, true).netWorth).toBe(131145.85);
    expect(retirementLoanTreatment(131145.85, 8300, false).netWorth).toBe(131145.85);
    const p = retirementLoanPayment(8300, 8, 168); expect(p.selfPaidInterest).toBe(55.33); expect(p.principalRestored).toBe(112.67); expect(p.investmentReturn).toBe(0);
  });
  it('appreciation raises equity on paper without cash income', () => {
    const a = amortize({ balance: 213069.59, ratePct: 6.6, termMonths: 360, start: '2027-03' });
    const base = { retirement: 0, retirementMonthly: 0, liquid: 0, liquidMonthly: 0, returnPct: 0, years: 5, otherDebts: [], startYear: 2027 };
    const flat = projectWealth(home, a.rows, { ...base, appreciationPct: 0 }); const up = projectWealth(home, a.rows, { ...base, appreciationPct: 3 });
    expect(up[4].equity).toBeGreaterThan(flat[4].equity); expect(up[4].liquid).toBe(0); expect(flat[4].homeValue).toBe(217000);
  });
});

describe('rules, redirection and budget', () => {
  const debts: PlanDebt[] = [
    { id: 'f', label: 'Fidelity loan', balance: 8300, payment: 168, status: 'Active' },
    { id: 's', label: 'Student loans', balance: 107000, payment: 390, status: 'Forgiveness pending' },
    { id: 'b', label: 'SBA loan', balance: 58000, payment: 296, status: 'Active' },
  ];
  it('keeps student loans as a liability until forgiveness is confirmed', () => {
    const r = redirections(debts); expect(r.confirmedMonthly).toBe(0); expect(r.projectedMonthly).toBe(854); expect(r.liabilities).toBe(173300);
  });
  it('frees a payment only when the debt has ended', () => {
    const r = redirections(debts.map((d) => (d.id === 'f' ? { ...d, status: 'Paid off (confirmed)' as const } : d)));
    expect(r.confirmedMonthly).toBe(168); expect(r.projectedMonthly).toBe(686);
  });
  it('splits extra income 50/50 without assigning a dollar twice', () => {
    expect(splitWindfall(5501.01, 50)).toEqual({ mortgage: 2750.51, investments: 2750.5, project: 0 });
    const s = splitWindfall(6000, 50, 40); expect(s.project + s.mortgage + s.investments).toBe(6000); expect(s.project).toBe(2400);
  });
  it('reconciles the March 2027 budget to take-home pay', () => {
    const amounts = [1934.41, 390, 296, 250.18, 168, 158.35, 150, 65, 25, 25, 14.99, 400];
    const b = homeBudget(amounts.map((amount, i) => ({ id: String(i), label: 'x', amount })), 4363.52, '2027-03');
    expect(b.total).toBe(3876.93); expect(b.surplus).toBe(486.59);
    const step = homeBudget([{ id: 'a', label: 'Reserve', amount: 150, to: '2029-12' }, { id: 'b', label: 'Reserve', amount: 250, from: '2030-01', needsApproval: true }], 4363.52, '2030-02');
    expect(step.total).toBe(0);
    expect(netIncomeFor('2027-03', 4363.52, '2026-09', 3)).toBe(4363.52); expect(netIncomeFor('2027-07', 4363.52, '2026-09', 3)).toBe(4494.43);
  });
  it('warns and scales the surplus sweep instead of overdrawing', () => {
    const s = sweepPlan(486.59, 200, [{ target: 'Mortgage principal', amount: 300 }, { target: 'Investments', amount: 100 }]);
    expect(s.ok).toBe(false); expect(s.adjusted.reduce((t, a) => t + a.amount, 0)).toBeCloseTo(286.59, 2);
    expect(sweepPlan(486.59, 200, [{ target: 'Mortgage principal', amount: 100 }]).unassigned).toBe(186.59);
  });
  it('project spending reduces cash and never adds home value', () => {
    const f = projectFunding({ id: 'p', budget: 6000, saved: 1000, spent: 500 });
    expect(f.remaining).toBe(4500); expect(f.pct).toBe(25); expect(f.cashReduction).toBe(500); expect(f.valueIncrease).toBe(0);
  });
});
