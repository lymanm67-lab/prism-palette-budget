import { describe, it, expect } from 'vitest';
import { opportunityScore } from './opportunityScore';

const empty = { insideZone: null, milesFromCenter: null, zoneRadius: null, price: null, maxPrice: null, originalPrice: null, daysOnMarket: null, floodScore: null, safetyIndex: null };
describe('opportunity score', () => {
  it('returns no score and zero confidence when nothing is known', () => {
    const r = opportunityScore(empty);
    expect(r.score).toBeNull(); expect(r.confidence).toBe(0);
  });
  it('unknown factors lower confidence, not the score', () => {
    const r = opportunityScore({ ...empty, insideZone: true, milesFromCenter: 0, zoneRadius: 10 });
    expect(r.score).toBe(100); expect(r.confidence).toBe(17);
  });
  it('scores a home outside every zone low on zone fit', () => {
    expect(opportunityScore({ ...empty, insideZone: false }).factors[0].score).toBe(10);
  });
});
