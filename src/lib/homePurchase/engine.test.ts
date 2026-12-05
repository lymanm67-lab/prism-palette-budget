import { describe, it, expect } from 'vitest';
import { calcMortgage, scoreProperty, evaluateGates, decide, maxOffer, cashToClose, compStats, maxAffordablePrice } from './engine';

const fha = { downPct: 3.5, ratePct: 7, termYears: 30, upfrontMiPct: 1.75, annualMiPct: 0.55, monthlyInsurance: 125 };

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
