import { describe, it, expect } from 'vitest';
import { calcMortgage, scoreProperty, evaluateGates, decide, maxOffer, cashToClose, closingEstimate, compStats, maxAffordablePrice, type ClosingEstimate } from './engine';

const fha = { downPct: 3.5, ratePct: 7, termYears: 30, upfrontMiPct: 1.75, annualMiPct: 0.55, monthlyInsurance: 125 };
const quote: ClosingEstimate = {
  loanAmount: 213000, ratePct: 6.6, prepaidDays: 24, quotedTotal: 19366, quotedListedTotal: 14970,
  financedCosts: 3664, downPayment: 7595, deposit: 1000, fundsForBorrower: 0, sellerCredits: 9000, otherCredits: 3219, appraisalPaid: 700,
  items: [1750, 495, 780, 700, 85, 3665, 260, 60, 40, 856, 300, 150, 196, 869, 1627, 1051, 407, 938, 741].map((amount, i) => ({ name: `Fee ${i}`, amount, group: 'A', interest: i === 15 })),
};
describe('provided closing estimate', () => {
  it('reconciles the December 22 PDF including points, re-inspection and updated insurance and credits', () => {
    const updated = { ...quote, quotedTotal: 20963, quotedListedTotal: 20963, otherCredits: 4012,
      items: quote.items.map((i, n) => n === 14 ? { ...i, amount: 2745 } : n === 16 ? { ...i, amount: 686 } : i).concat([
        { name: 'Discount points (2.063%)', group: 'A', amount: 4396, interest: false },
        { name: 'Appraisal Re-Inspection Fee', group: 'B', amount: 200, interest: false },
      ]) };
    const result = closingEstimate(updated);
    expect(result.unexplained).toBe(0);
    expect(result.total).toBe(20836.36);
    expect(result.cash).toBe(10755.36);
  });
  it('uses 6.6% on $213,000 for 24 days without rounding daily interest first', () => {
    expect(closingEstimate(quote).dailyInterest).toBe(38.52);
    expect(closingEstimate(quote).prepaidInterest).toBe(924.36);
  });
  it('recalculates the quoted total and cash to close, crediting the deposit once', () => {
    const result = closingEstimate(quote);
    expect(result.total).toBe(19239.36);
    expect(result.cash).toBe(9951.36);
    // The quoted cash-to-close breakdown does not show a separate appraisal-paid deduction.
    expect(closingEstimate({ ...quote, appraisalPaid: 0 }).cash).toBe(result.cash);
  });
  it('preserves the unitemized difference, leaves blanks unknown and responds to edited fees', () => {
    expect(closingEstimate(quote).unexplained).toBe(4396);
    const edited = { ...quote, items: [...quote.items, { name: 'Unknown lender credits', group: 'H', amount: null }, { name: 'Additional confirmed fee', group: 'H', amount: 100 }] };
    expect(closingEstimate(edited).cash).toBe(10051.36);
    expect(closingEstimate(edited).items.find(i => i.name === 'Unknown lender credits')?.amount).toBeNull();
  });
});

describe('home purchase engine', () => {
  it('FHA $215k: 3.5% down, 1.75% UFMIP financed', () => {
    const m = calcMortgage({ ...fha, price: 215000, annualTax: 2000 });
    expect(m.down).toBe(7525);
    expect(m.baseLoan).toBe(207475);
    expect(m.upfrontFee).toBe(3630.81);
    expect(m.totalLoan).toBe(211105.81);
    expect(m.pi).toBeCloseTo(1404.49, 1);
    expect(m.ltv).toBe(96.5);
  });
  it('max affordable price keeps payment at the ceiling', () => {
    const p = maxAffordablePrice({ ...fha, taxRatePct: 1.6 }, 1750);
    const h = calcMortgage({ ...fha, price: p, annualTax: p * 0.016 }).housing;
    expect(h).toBeLessThanOrEqual(1750);
    expect(calcMortgage({ ...fha, price: p + 1000, annualTax: (p + 1000) * 0.016 }).housing).toBeGreaterThan(1750);
  });
  it('weighted score uses score x weight / 100, final only when complete', () => {
    const w = { affordability: 30, neighborhood: 15, condition: 20, taxes: 10, layout: 15, commute: 10 };
    const all = { affordability: 90, neighborhood: 80, condition: 70, taxes: 100, layout: 90, commute: 80 };
    expect(scoreProperty(all, w).score).toBe(84.5);
    expect(scoreProperty({ ...all, commute: null }, w).score).toBeNull();
  });
  it('a failed gate means walk away even with a high score', () => {
    const gates = evaluateGates({ price: 210000, maxPrice: 199999, payment: 1500, ceiling: 1750, coveredParking: 2, yardUsable: true, conditionOk: true, estimatedValue: 220000, cashToClose: 10000, availableCash: 30000, emergencyTarget: 10000, titleInsuranceOk: true, expansionRequired: false, expansionOk: null });
    expect(decide(gates, 99, 85)).toBe('WALK AWAY');
  });
  it('unknown gate means hold', () => {
    const gates = evaluateGates({ price: 180000, maxPrice: 199999, payment: 1500, ceiling: 1750, coveredParking: null, yardUsable: true, conditionOk: true, estimatedValue: 190000, cashToClose: 10000, availableCash: 30000, emergencyTarget: 10000, titleInsuranceOk: true, expansionRequired: false, expansionOk: null });
    expect(decide(gates, 92, 85)).toBe('HOLD');
  });
  it('max offer is the lowest known limit, provisional when one is unknown', () => {
    expect(maxOffer({ payment: 190000, comps: 175000, ceiling: 199999, cash: null })).toEqual({ amount: 175000, provisional: true, limitedBy: 'comps' });
  });
  it('earnest money paid before closing is not counted twice', () => {
    const t = cashToClose([
      { name: 'Down payment', estimated: 7525, timing: 'closing' },
      { name: 'Earnest money', estimated: 1000, paid: 1000, timing: 'before' },
      { name: 'Seller credit', estimated: 3000, timing: 'closing', credit: true },
    ], 30000);
    expect(t.dueAtClosing).toBe(4525);
    expect(t.acquisition).toBe(5525);
  });
  it('comp stats ignore incomplete comps', () => {
    const s = compStats([{ price: 180000, sqft: 2000 }, { price: 200000, sqft: 2000 }, { price: null, sqft: 1800 }], 2000)!;
    expect(s.count).toBe(2);
    expect(s.mid).toBe(190000);
  });
});
