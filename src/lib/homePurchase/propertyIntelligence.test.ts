import { describe, expect, it } from 'vitest';
import { daysOnMarket, priceChange, dropFrequency, saleToList, ohioAssessment, crimeComparison, climateScore, mergeIntelligence } from './propertyIntelligence';
describe('property intelligence', () => {
  it('measures days from the listing date, not scan date', () => {
    expect(daysOnMarket('2026-11-05', new Date('2026-12-05T20:33:00Z'))).toBe(30);
    expect(daysOnMarket('2026-02-30')).toBeNull();
  });
  it('compares current and original list prices', () => expect(priceChange(200000, 190000)).toBeCloseTo(-5));
  it('stops sold-property calendar duration at closing, not today', () => {
    expect(daysOnMarket('2025-12-19', new Date('2026-06-09T00:00:00Z'))).toBe(172);
  });
  it('shows 23 percent price drops only from a real denominator', () => {
    expect(dropFrequency(23, 100)).toBe(23);
    expect(dropFrequency(23, null)).toBeNull();
    expect(dropFrequency(101, 100)).toBeNull();
  });
  it('uses final list price for sale to list', () => expect(saleToList(194800, 200000)).toBeCloseTo(97.4));
  it('separates Ohio appraisal from 35 percent taxable assessment', () => {
    expect(ohioAssessment(40000, 160000)).toEqual({ appraisal: 200000, assessed: 70000 });
    expect(ohioAssessment(null, 160000)).toBeNull();
  });
  it('normalizes crimes per 1000 and rejects mismatched periods', () => {
    const local = { id: 'l', start: '2025-01-01', end: '2025-12-31', definition: 'UCR', population: 10000, violent: 20, property: 80 };
    const benchmark = { ...local, id: 'b', population: 20000, violent: 80, property: 320 };
    expect(crimeComparison(local, benchmark)).toEqual({ violent: 2, property: 8, benchmarkRate: 20, differencePct: -50, index: 67 });
    expect(crimeComparison(local, { ...benchmark, end: '2024-12-31' })).toBeNull();
  });
  it('accepts only published 1 to 10 climate factors', () => {
    expect(climateScore(10)).toBe(10); expect(climateScore(0)).toBeNull(); expect(climateScore(11)).toBeNull(); expect(climateScore(null)).toBeNull();
  });
  it('does not erase known data when public sources omit it', () => {
    expect(mergeIntelligence({ marketMedianDom: 18, climate: { flood: 3 } }, { marketMedianDom: null, climate: { flood: null, heat: 5 } })).toEqual({ marketMedianDom: 18, climate: { flood: 3, heat: 5 } });
  });
});