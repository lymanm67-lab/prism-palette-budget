import { describe, it, expect } from 'vitest';
import { project, type Strategy, type Loan, type IncomeContext } from './engine';
import {
  splitAllocations, maxFor, setAllocation, milestoneFlows, stacked, flowStrategies, withoutMilestoneCopies, overlapWarnings, mortgageImpact, pslfPlan, resolveMilestones, milestonesFromDebts,
  forecast, runOutlook, compareRedirection, explainStress, defaultStress, afterMortgage, milestoneReminders, startOf, demoMilestones, DEMO_MILESTONE_DEBTS, type Milestone, type OutlookArgs, type Allocation,
} from './milestones';

// The brief's Montgomery Home Freedom test. Inputs only: every figure below is calculated.
const loan: Loan = { balance: 213000, ratePct: 6.6, termMonths: 360, start: '2027-03' };
const ctx: IncomeContext = { grossSalary: 70000, netFactorPct: 77, raisePct: 3, raiseMonth: 7 };
const plan = (refund: Strategy): Strategy[] => [
  { id: 'm', kind: 'MONTHLY', amount: 200, source: 'Monthly extra', active: true }, { id: 'l', kind: 'ONE_TIME', amount: 1100, start: '2027-03', source: 'March lump sum', active: true },
  { id: 'q', kind: 'QUARTERLY', amount: 1900, months: [2, 5, 8, 11], source: 'Quarterly', active: true }, refund, { id: 'r', kind: 'RAISE_SHARE', pct: 100, source: 'Salary raises', active: true }];
const everyApril: Strategy = { id: 'f', kind: 'ANNUAL', amount: 6000, months: [4], source: 'Tax refund', active: true };
const alternating: Strategy = { id: 'f', kind: 'ALTERNATING_ANNUAL', amount: 3000, altAmount: 6000, months: [4], source: 'Tax refund', start: '2027-03', active: true };
const TODAY = '2026-12-23'; const to = (destination: string, value = 100): Allocation[] => [{ id: destination, destination, mode: 'PCT', value }];
const student = (o: Partial<Milestone> = {}): Milestone => ({ id: 'sl', name: 'Student loan forgiveness', category: 'Public Service Loan Forgiveness (PSLF)', expected: '2032-05', obligation: 390, released: 390, status: 'Planned', allocations: to('Mortgage principal'), ...o });
const retirementLoan: Milestone = { id: 'rl', name: 'Retirement loan payoff', category: 'Retirement loan payoff', expected: '2031-12', released: 168, status: 'Planned', linkedDebtId: 'd1', allocations: to('Mortgage principal') };
const args = (strategies: Strategy[], milestones: Milestone[], o: Partial<OutlookArgs> = {}): OutlookArgs => ({ loan, strategies, ctx, milestones, from: '2027-01', months: 240, homeValue: 233000, appreciationPct: 3, retirement: 180000, retirementMonthly: 0, savings: 2600, savingsMonthly: 0, returnPct: 6,
  debts: [{ id: 's', label: 'Student loans', balance: 107000, payment: 390, end: '2032-12' }, { id: 'd1', label: 'Retirement loan', balance: 8300, ratePct: 8, payment: 168, end: '2031-12' }], ...o });

describe('regression: Montgomery Home Freedom plan with the student loan milestone', () => {
  const pslf = { required: 120, completed: 55, payment: 390, restart: '2027-01', milestoneId: 'sl' }; const p = pslfPlan(pslf, TODAY);
  const ms = resolveMilestones([student({ expected: null })], pslf, TODAY); const base = plan(everyApril);
  it('the baseline is unchanged: February 2034, 84 payments, about $221,494 avoided', () => {
    const b = project(loan, base, ctx); expect(b.payment).toBe(1360.34); expect(b.payoffMonth).toBe('2034-02'); expect(b.months).toBe(84);
    expect(Math.abs(project(loan).totalInterest - b.totalInterest - 221494)).toBeLessThan(5);
  });
  it('65 remaining payments from January 2027 finish in May 2032 and cash is redirected from June 2032', () => { expect(p.remaining).toBe(65); expect(p.eligibility).toBe('2032-05'); expect(p.redirect).toBe('2032-06'); expect(startOf(ms[0])).toBe('2032-06'); });
  it('$390 a month to the mortgage: November 2033, 81 payments, about $221,897 avoided, about $403 more, $6,630 redirected, 3 months sooner', () => {
    const i = mortgageImpact(loan, base, ctx, milestoneFlows(ms));
    expect(i.after.payoffMonth).toBe('2033-11'); expect(i.after.months).toBe(81); expect(Math.floor(i.after.months / 12)).toBe(6); expect(i.after.months % 12).toBe(9);
    expect(Math.abs(i.interestAvoided - 221897)).toBeLessThan(5); expect(Math.abs(i.additionalAvoided - 403)).toBeLessThan(5); expect(i.redirected).toBe(6630); expect(i.monthsSooner).toBe(3);
    expect(i.before.payoffMonth).toBe('2034-02'); expect(i.monthlyBoost).toBe(390); expect(i.perDollar).toBeGreaterThan(0); expect(i.position?.month).toBe('2032-06'); expect(i.position!.originalLine).toBeGreaterThan(i.position!.payment);
  });
  it('a three-month approval delay starts in September 2032 and pays off in December 2033', () => {
    expect(p.delays.find((d) => d.delay === 3)?.redirect).toBe('2032-09');
    expect(runOutlook(args(base, ms), { stress: { delayMonths: 3 } }).impact.after.payoffMonth).toBe('2033-12');
  });
  it('the saved alternating refunds with December 2032 forgiveness start in January 2033 and still shorten the loan', () => {
    const own = resolveMilestones([student({ expected: null })], { payment: 390, approval: '2032-12', milestoneId: 'sl' }, TODAY); const i = mortgageImpact(loan, plan(alternating), ctx, milestoneFlows(own));
    expect(startOf(own[0])).toBe('2033-01'); expect(i.before.payoffMonth).toBe('2034-05'); expect(i.before.months).toBe(87); expect(i.after.months).toBeLessThan(87); expect(i.redirected % 390).toBe(0); expect(i.additionalAvoided).toBeGreaterThan(0);
  });
});

describe('allocations', () => {
  it('splits by percentage: 100% is $390; 50/30/20 is $195, $117 and $78', () => {
    expect(splitAllocations(390, to('Mortgage principal')).parts[0].amount).toBe(390);
    const s = splitAllocations(390, [{ id: 'a', destination: 'Mortgage principal', mode: 'PCT', value: 50 }, { id: 'b', destination: 'Retirement investments', mode: 'PCT', value: 30 }, { id: 'c', destination: 'General savings', mode: 'PCT', value: 20 }]);
    expect(s.parts.map((x) => x.amount)).toEqual([195, 117, 78]); expect(s.unallocated).toBe(0); expect(s.over).toBe(false);
  });
  it('mixes dollars and percentages and reports what is left', () => { const s = splitAllocations(390, [{ id: 'a', destination: 'Emergency savings', mode: 'USD', value: 90 }, { id: 'b', destination: 'Mortgage principal', mode: 'PCT', value: 50 }]); expect(s.parts.map((x) => x.amount)).toEqual([90, 195]); expect(s.unallocated).toBe(105); });
  it('never assigns more than 100% of the cash', () => {
    const over = [{ id: 'a', destination: 'Mortgage principal', mode: 'PCT' as const, value: 80 }, { id: 'b', destination: 'Retirement investments', mode: 'PCT' as const, value: 50 }]; const s = splitAllocations(390, over);
    expect(s.over).toBe(true); expect(s.allocated).toBe(390); expect(s.parts[1].amount).toBe(78);
    expect(maxFor(390, over, 'b')).toBe(20); const fixed = setAllocation(390, over, 'b', { value: 50 }); expect(fixed.trimmed).toBe(true); expect(fixed.allocations[1].value).toBe(20);
    expect(setAllocation(390, [{ id: 'a', destination: 'Mortgage principal', mode: 'USD', value: 100 }], 'a', { value: 500 }).allocations[0].value).toBe(390);
  });
});

describe('stacking and double counting', () => {
  const flows = milestoneFlows([student({ expected: '2032-12' }), retirementLoan]);
  it('two milestones stack to $558 a month, $6,696 a year, each from its own date', () => {
    expect(flows.map((f) => f.start)).toEqual(['2032-01', '2033-01']); expect(stacked(flows).monthly).toBe(558); expect(stacked(flows).annual).toBe(6696); expect(stacked(flows, '2032-06').monthly).toBe(168);
    const fc = forecast({ from: '2031-11', months: 20, mortgageRows: project(loan).rows, payment: 1360.34, homeValue: 0, appreciationPct: 0, debts: [], flows, retirement: 0, retirementMonthly: 0, savings: 0, savingsMonthly: 0, returnPct: 0 });
    expect(fc.at('2031-12')?.released).toBe(0); expect(fc.at('2032-01')?.released).toBe(168); expect(fc.at('2033-01')?.released).toBe(558);
  });
  it('milestone payments are added to the existing strategies, each exactly once', () => {
    const s = flowStrategies(flows); expect(s.map((x) => x.id)).toEqual(['milestone-rl', 'milestone-sl']);
    const base = plan(alternating); const once = project(loan, [...base, ...s], ctx); const twice = project(loan, [...withoutMilestoneCopies([...base, ...s], [student(), retirementLoan]).base, ...s], ctx);
    expect(twice.totalInterest).toBe(once.totalInterest); expect(once.totalExtra).toBeGreaterThan(project(loan, base, ctx).totalExtra - 10000);
  });
  it("a debt's freed payment already in Payment Strategies is replaced, not added again", () => {
    const copy: Strategy = { id: 'recovery-d1', kind: 'DEBT_REDIRECT', amount: 168, start: '2032-01', source: 'Freed payment: Retirement loan', active: true };
    const r = withoutMilestoneCopies([...plan(alternating), copy], [retirementLoan]); expect(r.removed.map((x) => x.id)).toEqual(['recovery-d1']); expect(r.base).toHaveLength(5);
  });
  it('warns when a raise or refund milestone repeats a payment strategy', () => {
    const w = overlapWarnings([{ id: 'x', name: 'July raise', category: 'Salary increase', released: 130, expected: '2027-07', allocations: to('Mortgage principal') }, { id: 'y', category: 'Tax refund', released: 6000, oneTime: true, expected: '2028-04', allocations: to('General savings') }], plan(alternating));
    expect(w.map((x) => x.id)).toEqual(['x']);
  });
  it('a milestone with no date or no amount adds nothing, and a one-time amount lands once', () => {
    expect(milestoneFlows([{ id: 'a', released: 100 }, { id: 'b', expected: '2030-01' }])).toHaveLength(0);
    const bonus = milestoneFlows([{ id: 'c', category: 'Promotion or bonus', oneTime: true, released: 5000, expected: '2029-03', allocations: to('Mortgage principal') }]); expect(bonus[0].start).toBe('2029-03');
    const i = mortgageImpact(loan, [], {}, bonus); expect(i.redirected).toBe(5000); expect(i.after.rows.filter((r) => r.extra > 0).map((r) => r.month)).toEqual(['2029-03']); expect(i.monthlyBoost).toBe(0);
  });
});

describe('student loan forgiveness', () => {
  it('keeps the payment count, approval and confirmation apart', () => {
    const p = pslfPlan({ required: 120, completed: 55, payment: 390, restart: '2027-01', approval: '2032-12' }, TODAY);
    expect(p.eligibility).toBe('2032-05'); expect(p.approval).toBe('2032-12'); expect(p.redirect).toBe('2033-01'); expect(p.status).toBe('Estimated'); expect(p.confirmed).toBe(false); expect(p.stillToPay).toBe(72 * 390);
    expect(p.delays.map((d) => d.redirect)).toEqual(['2033-01', '2033-02', '2033-04', '2033-07', '2034-01']);
  });
  it('a projected date is not a confirmed elimination of the debt', () => {
    const m = resolveMilestones([student()], { payment: 390, approval: '2032-12', milestoneId: 'sl' }, TODAY)[0]; expect(m.status).toBe('Planned');
    expect(milestoneFlows([m], { include: 'confirmed' })).toHaveLength(0); expect(milestoneFlows([m])[0].confirmed).toBe(false);
    const done = resolveMilestones([student()], { payment: 390, approval: '2032-12', confirmedOn: '2032-10-14', milestoneId: 'sl' }, TODAY)[0];
    expect(done.status).toBe('Confirmed'); expect(startOf(done, 12)).toBe('2032-11'); expect(milestoneFlows([done], { include: 'confirmed' })).toHaveLength(1);
  });
  it('says so when there is not enough to estimate a date', () => { const p = pslfPlan({ payment: 390 }, TODAY); expect(p.approval).toBeNull(); expect(p.status).toBe('Not enough information'); expect(p.remaining).toBeNull(); });
  it('builds milestones from the debts on record without inventing anything', () => {
    const made = milestonesFromDebts(DEMO_MILESTONE_DEBTS, []); expect(made.added.map((m) => m.category)).toEqual(['Public Service Loan Forgiveness (PSLF)', 'Retirement loan payoff']);
    expect(made.added[0].expected).toBeNull(); expect(made.added[0].confidence).toBeNull(); expect(made.added[1].allocations?.[0].destination).toBe('Mortgage principal'); expect(made.pslf?.milestoneId).toBe(made.added[0].id);
    expect(milestonesFromDebts(DEMO_MILESTONE_DEBTS, made.added).added).toHaveLength(0);
  });
});

describe('forecast, scenarios and sensitivity', () => {
  const ms = [student({ expected: '2032-12' }), retirementLoan]; const a = args(plan(alternating), ms); const expected = runOutlook(a);
  it('every released dollar is accounted for and net worth adds up', () => {
    const fc = expected.fc; const sum = Object.values(fc.totals).reduce((t, v) => t + v, 0); const freed = fc.points.reduce((t, x) => t + (x.month > fc.payoffMonth! ? 1360.34 : 0), 0);
    expect(Math.abs(sum - fc.releasedTotal - freed)).toBeLessThan(0.05);
    for (const x of fc.yearly) expect(Math.abs(x.homeValue - x.mortgage - x.otherDebt + x.retirement + x.invested + x.savings - x.netWorth)).toBeLessThan(0.05);
    expect(fc.at('2033-01')?.otherDebt).toBe(0); expect(fc.debtFreeMonth).toBe(expected.impact.after.payoffMonth); expect(fc.markers.map((m) => m.kind)).toContain('payoff');
  });
  it('after payoff the freed payment follows the chosen destinations', () => {
    const spent = runOutlook({ ...a, after: to('Travel') }).fc.last!; const invested = expected.fc.last!; expect(spent.invested).toBe(0); expect(invested.invested).toBeGreaterThan(100000); expect(spent.available).toBeGreaterThan(1360);
  });
  it('compares the same cash over the same period under each split', () => {
    const c = compareRedirection(a); const by = (k: string) => c.find((r) => r.key === k)!;
    expect(new Set(c.map((r) => r.released)).size).toBe(1); expect(by('A').payoffMonth).toBe(expected.impact.before.payoffMonth); expect(by('C').months).toBeLessThan(by('B').months + 1); expect(by('C').months).toBeLessThan(by('A').months);
    expect(by('D').retirement).toBeGreaterThan(by('A').retirement); expect(by('D').payoffMonth).toBe(by('A').payoffMonth); expect(by('F').payoffMonth).toBe(by('C').payoffMonth);
    expect(by('E').savings).toBeGreaterThan(by('A').savings); expect(c.filter((r) => r.best)).toHaveLength(1); expect(c.every((r) => r.opportunityCost >= 0)).toBe(true); expect(by('A').available).toBe(558);
  });
  it('orders the optimistic, expected and conservative projections and explains each change', () => {
    const d = defaultStress(ctx); const up = runOutlook(a, { stress: d.optimistic }); const down = runOutlook(a, { stress: d.conservative });
    expect(up.impact.after.months).toBeLessThanOrEqual(expected.impact.after.months); expect(down.impact.after.months).toBeGreaterThan(expected.impact.after.months);
    const why = explainStress(a, d.conservative, expected); expect(why).toHaveLength(3); expect(why.every((w) => w.months > 0 && /later/.test(w.text))).toBe(true);
    expect(explainStress(a, { raisePct: 0 }, expected)[0].label).toBe('Salary increases suspended');
  });
  it('an income gap pauses extra payments and an unexpected bill comes out of savings', () => {
    const gap = runOutlook(a, { stress: { incomeLossMonths: 6, incomeLossStart: '2029-01' } }); expect(gap.impact.after.rows.filter((r) => r.month >= '2029-01' && r.month <= '2029-06').every((r) => r.extra === 0)).toBe(true); expect(gap.impact.after.months).toBeGreaterThan(expected.impact.after.months);
    const bill = runOutlook(a, { stress: { expense: 2000, expenseMonth: '2028-05' } }); expect(bill.fc.at('2028-05')!.savings).toBe(600); expect(bill.impact.after.months).toBe(expected.impact.after.months);
  });
  it('the demonstration reproduces the brief from its inputs', () => { const d = demoMilestones(); const r = runOutlook(args(plan(everyApril), resolveMilestones(d.milestones.slice(0, 1), d.pslf, TODAY))); expect(r.impact.after.payoffMonth).toBe('2033-11'); });
});

describe('after the mortgage and reminders', () => {
  it('releases only principal and interest and projects 5, 10, 15 and 20 years', () => {
    const r = afterMortgage({ payment: 1360.34, continuing: 573.62, allocations: [{ id: 'a', destination: 'Retirement investments', mode: 'PCT', value: 60 }, { id: 'b', destination: 'Travel', mode: 'PCT', value: 20 }], returnPct: 6 });
    expect(r.released).toBe(1360.34); expect(r.continuing).toBe(573.62); expect(r.unallocated).toBe(272.07); expect(r.rows.map((x) => x.years)).toEqual([5, 10, 15, 20]);
    expect(r.rows[0].contributed).toBe(cents2(816.2 * 60)); expect(r.rows[1].invested).toBeGreaterThan(r.rows[1].contributed); expect(r.rows[3].ifAllInvested).toBeGreaterThan(r.rows[3].total);
  });
  it('warns 90 days ahead, flags a passed date and points out confirmed cash with no destination', () => {
    const r = milestoneReminders({ today: '2032-09-02', milestones: [student({ expected: '2032-12' }), { id: 'late', name: 'Car loan', category: 'Automobile loan payoff', expected: '2032-03', released: 300 }, { id: 'ok', name: 'Card', category: 'Credit card payoff', status: 'Confirmed', actual: '2032-08', released: 120 }], raiseMonth: 7, raisePct: 3 });
    const up = r.find((x) => x.kind === 'upcoming')!; expect(up.detail).toBe('This obligation is projected to end in 90 days. Redirecting the available $390 per month toward your mortgage could accelerate your payoff date.');
    expect(r.map((x) => x.kind).sort()).toEqual(['available', 'missed', 'upcoming']);
    expect(milestoneReminders({ today: '2032-09-02', milestones: [student({ expected: '2032-12' })], off: { upcoming: true } })).toHaveLength(0);
    expect(milestoneReminders({ today: '2032-09-02', milestones: [student({ expected: '2032-12' })], leadDays: 30 })).toHaveLength(0);
  });
  it('reminds about certification and the application without treating either as approval', () => {
    const r = milestoneReminders({ today: '2032-04-10', milestones: [], pslf: { required: 120, completed: 119, restart: '2027-01', payment: 390, certDue: '2032-05-01' } });
    expect(r.map((x) => x.kind).sort()).toEqual(['application', 'certification']); expect(r.find((x) => x.kind === 'application')!.detail).toMatch(/stays on record until approval is confirmed/);
  });
});
const cents2 = (n: number) => Math.round(n * 100) / 100;
