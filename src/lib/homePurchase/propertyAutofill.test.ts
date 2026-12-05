import { describe, expect, it } from 'vitest';
import { applyPropertyAutofill } from './propertyAutofill';

describe('address property autofill', () => {
  it('fills source facts without inventing unavailable details or inspection decisions', () => {
    const r = applyPropertyAutofill({ id: 'home' }, { beds: 4, sqft: 1700, roofAge: null, conditionOk: true }, { sourceUrl: 'https://www.realtor.com/home' });
    expect(r.beds).toBe(4);
    expect(r.sqft).toBe(1700);
    expect(r.roofAge).toBeUndefined();
    expect(r.conditionOk).toBeUndefined();
    expect(r.intelligence?.sourceUrl).toBe('https://www.realtor.com/home');
  });
  it('preserves manual edits and pipeline status while refreshing imported values', () => {
    const r = applyPropertyAutofill({ askingPrice: 180000, beds: 3, status: 'Offer submitted', autofilledValues: { askingPrice: 190000, beds: 3 } }, { askingPrice: 175000, beds: 4, status: 'Discovered' }, {});
    expect(r.askingPrice).toBe(180000);
    expect(r.beds).toBe(4);
    expect(r.status).toBe('Offer submitted');
  });
  it('does not present a sold price as an active asking price', () => {
    expect(applyPropertyAutofill({ askingPrice: 190000 }, { askingPrice: null }, { listingStatus: 'Sold' }).askingPrice).toBeNull();
  });
});