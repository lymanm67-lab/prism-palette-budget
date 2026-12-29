import { describe, it, expect } from 'vitest';
import { DEFAULT_FINDER_CRITERIA as C, evaluateHome, rankHomes, paymentVerdict, monthlyPayment, finderCashToClose, compEstimate, renovationSummary, listingKey, priceDropKey } from './homeFinder';

const good = { askingPrice: 189000, sqft: 2100, beds: 3, baths: 2, coveredParking: 2, lotAcres: 0.6, usableYardAcres: 0.5, style: 'Split-level', basement: 'Full' };
const status = (h: Record<string, unknown>, key: string) => evaluateHome(h, C).checks.find((k) => k.key === key)!.status;

describe('home finder requirements', () => {
  it('fails a single-car property on parking', () => {
    expect(status({ ...good, coveredParking: 1 }, 'parking')).toBe('FAILS');
    expect(evaluateHome({ ...good, coveredParking: 1 }, C).overall).toBe('FAILS');
  });
  it('flags missing parking or yard for verification', () => {
    expect(status({ ...good, coveredParking: null }, 'parking')).toBe('VERIFY');
    expect(evaluateHome({ ...good, coveredParking: null }, C).overall).toBe('VERIFY');
    expect(evaluateHome({ ...good, usableYardAcres: null }, C).overall).toBe('VERIFY');
  });
  it('uses the $200,000 cap and the minimum sizes', () => {
    expect(status({ ...good, askingPrice: 200000 }, 'price')).toBe('MEETS');
    expect(status({ ...good, askingPrice: 200001 }, 'price')).toBe('FAILS');
    expect(status({ ...good, sqft: 1699 }, 'sqft')).toBe('FAILS');
    expect(status({ ...good, beds: 2 }, 'beds')).toBe('FAILS');
    expect(status({ ...good, baths: 1, halfBaths: 1 }, 'baths')).toBe('FAILS');
  });
  it('uses the signed contract price once a home is under contract', () => {
    expect(status({ ...good, askingPrice: 219000, offerPrice: 200000, status: 'Under contract' }, 'price')).toBe('MEETS');
    expect(status({ ...good, askingPrice: 219000, offerPrice: 200000, status: 'Discovered' }, 'price')).toBe('FAILS');
  });
  it('ranks confirmed matches ahead of homes that need verification', () => {
    const ranked = rankHomes([{ ...good, coveredParking: 1, n: 'fail' }, { ...good, coveredParking: null, n: 'verify' }, { ...good, n: 'match' }], C);
    expect(ranked.map((r) => (r.home as any).n)).toEqual(['match', 'verify', 'fail']);
  });
});

describe('home finder payment', () => {
  it('applies the $1,500 preferred and $1,750 maximum limits', () => {
    expect(paymentVerdict(1500, 1500, 1750)).toBe('WITHIN_PREFERRED');
    expect(paymentVerdict(1500.01, 1500, 1750)).toBe('WITHIN_MAX');
    expect(paymentVerdict(1750, 1500, 1750)).toBe('WITHIN_MAX');
    expect(paymentVerdict(1750.01, 1500, 1750)).toBe('ABOVE_MAX');
  });
  it('breaks the payment down and labels incomplete totals', () => {
    const p = monthlyPayment({ id: 'a', name: 'a', price: 200000, down: 20000, ratePct: 6, termYears: 30, annualTax: 2400, annualInsurance: 1200, monthlyMi: 0, hoa: 0 }, C);
    expect(p.parts.pi).toBe(1079.19); expect(p.total).toBe(1379.19); expect(p.complete).toBe(true); expect(p.capped).toBe(1179.19); expect(p.vsPreferred).toBe(-320.81);
    const q = monthlyPayment({ id: 'b', name: 'b', price: 200000, down: 20000, ratePct: 6, termYears: 30 }, C);
    expect(q.complete).toBe(false); expect(q.missing).toContain('Annual property taxes');
  });
  it('measures the limits before property tax', () => {
    const p = monthlyPayment({ id: 'c', name: 'c', price: 217000, down: 7595, financedUpfrontMi: 3595, ratePct: 6.6, termYears: 30, annualTax: 3635, annualInsurance: 2745, monthlyMi: 95.7, hoa: 0 }, C);
    expect(p.total).toBe(1987.71); expect(p.capped).toBe(1684.79); expect(p.verdict).toBe('WITHIN_MAX');
  });
  it('nets credits and earnest money out of cash to close', () => {
    expect(finderCashToClose({ id: 'a', name: 'a', down: 7000, closingCosts: 6000, prepaids: 1500, sellerCredits: 2000, earnestPaid: 1000 })).toMatchObject({ total: 11500, complete: true });
    expect(finderCashToClose({ id: 'a', name: 'a', down: 7000 }).complete).toBe(false);
  });
});

describe('home finder comps and renovation', () => {
  const comp = (price: number, sqft: number, extra = {}) => ({ id: String(price), kind: 'sold' as const, price, sqft, included: true, verified: true, ...extra });
  it('uses only selected closed sales and asks for more evidence under three', () => {
    const e = compEstimate([comp(180000, 1800), comp(200000, 2000), comp(999999, 1000, { kind: 'active' }), comp(500000, 1000, { included: false })], 2000);
    expect(e).toMatchObject({ count: 2, avgPpsf: 100, mid: 200000, needsMoreEvidence: true });
  });
  it('leaves renovation totals incomplete while costs are blank', () => {
    const r = renovationSummary({ items: [{ id: '1', name: 'Porch', cost: null }, { id: '2', name: 'Pergola', cost: 9000 }], contingency: 1000, arvLow: 220000, arvHigh: 240000 }, 190000);
    expect(r).toMatchObject({ investment: 200000, complete: false, unpriced: ['Porch'], diffLow: 20000, diffHigh: 40000 });
  });
  it('gives the same listing one key and each price drop one event', () => {
    expect(listingKey('2985 Albrecht Avenue')).toBe(listingKey('2985 albrecht ave.'));
    expect(priceDropKey('2985 Albrecht Ave', 189900)).toBe(priceDropKey('2985 Albrecht Avenue', 189900.0));
  });
});
