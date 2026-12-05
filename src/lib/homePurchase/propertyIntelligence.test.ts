import { describe, expect, it } from 'vitest';
import { daysOnMarket, priceChange, dropFrequency, saleToList, ohioAssessment, crimeComparison, climateScore, mergeIntelligence, monthsOfInventory, marketBalance, pricePerSquareFoot, percentVsMedian, concessionFrequency, taxTrend, reassessmentRisk, ownershipOverlay, environmentGaps, leverageIndex } from './propertyIntelligence';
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
  it('reads absorption as months of supply, not a raw count', () => {
    expect(monthsOfInventory(120, 40)).toBe(3);
    expect(monthsOfInventory(120, 0)).toBeNull();
    expect(monthsOfInventory(null, 40)).toBeNull();
    expect(marketBalance(2.4)?.label).toBe("Seller's market");
    expect(marketBalance(4)?.label).toBe('Balanced market');
    expect(marketBalance(8)?.label).toBe("Buyer's market");
    expect(marketBalance(null)).toBeNull();
  });
  it('compares price per square foot against the area median', () => {
    expect(pricePerSquareFoot(190000, 1600)).toBe(118.75);
    expect(pricePerSquareFoot(190000, 0)).toBeNull();
    expect(percentVsMedian(118.75, 95)).toBeCloseTo(25);
    expect(percentVsMedian(118.75, null)).toBeNull();
  });
  it('only counts concessions against a real comp sample', () => {
    expect(concessionFrequency(9, 30)).toBe(30);
    expect(concessionFrequency(31, 30)).toBeNull();
    expect(concessionFrequency(9, null)).toBeNull();
  });
  it('averages year-over-year tax movement from sourced tax years', () => {
    const taxes = [{ id: 'a', year: 2023, tax: 1400 }, { id: 'b', year: 2024, tax: 1500 }, { id: 'c', year: 2025, tax: 1600 }];
    expect(taxTrend(taxes)).toMatchObject({ from: 2023, to: 2025, years: 3, first: 1400, last: 1600 });
    expect(taxTrend([{ id: 'a', year: 2024, tax: 1500 }])).toBeNull();
  });
  it('flags a purchase price far above the county appraised total', () => {
    expect(reassessmentRisk(200000, 140000)).toMatchObject({ elevated: true, premiumPct: 42.9 });
    expect(reassessmentRisk(150000, 140000)?.elevated).toBe(false);
    expect(reassessmentRisk(200000, null)).toBeNull();
  });
  it('adds HOA and special assessments into one monthly ownership overlay', () => {
    expect(ownershipOverlay(45, 25)).toEqual({ hoa: 45, special: 25, monthly: 70, annual: 840 });
    expect(ownershipOverlay(null, null)).toBeNull();
  });
  it('lists environmental items with no recorded answer', () => {
    expect(environmentGaps([])).toContain('Radon test result');
    expect(environmentGaps([{ id: 'x', radonResult: '2.1 pCi/L', floodZone: 'X', waterTable: 'High', sewer: 'Public sewer', foundation: 'Poured concrete', basementMoisture: 'Dry', radonZone: 'Zone 1' }])).toEqual([]);
  });
  it('scores negotiation leverage only from the facts actually known', () => {
    const strong = leverageIndex({ dom: 62, medianDom: 18, priceChangePct: -8, areaDropPct: 28, saleToListPct: 96, inventoryMonths: 7, concessionPct: 40 });
    expect(strong.score).toBeGreaterThan(70);
    expect(strong.recommendation).toContain('3–6% seller closing credits');
    const weak = leverageIndex({ dom: 4, medianDom: 18, priceChangePct: 0, areaDropPct: 2, saleToListPct: 103, inventoryMonths: 1.2, concessionPct: 0 });
    expect(weak.score).toBeLessThan(25);
    expect(weak.recommendation).toContain('at or above list');
    const partial = leverageIndex({ dom: 62, medianDom: 18 });
    expect(partial.weight).toBe(25);
    expect(partial.score).toBe(100);
    expect(leverageIndex({}).score).toBeNull();
  });
});