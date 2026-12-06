import { describe, it, expect } from 'vitest';
import { haversineMiles, zoneFit, DEFAULT_ZONES } from './geo';

describe('geographic zones', () => {
  it('measures Akron to Canton at about 20 miles', () => {
    const d = haversineMiles({ lat: 41.0814, lng: -81.519 }, { lat: 40.7989, lng: -81.3784 });
    expect(d).toBeGreaterThan(19); expect(d).toBeLessThan(22);
  });
  it('places a Barberton home inside the Barberton / Norton zone', () => {
    expect(zoneFit({ lat: 41.013, lng: -81.604 }, DEFAULT_ZONES).zone?.id).toBe('barberton');
  });
  it('flags a home outside every zone', () => {
    expect(zoneFit({ lat: 39.96, lng: -82.99 }, DEFAULT_ZONES).inside).toBe(false); // Columbus
  });
  it('leaves location unknown when there are no coordinates', () => {
    expect(zoneFit({}, DEFAULT_ZONES)).toEqual({ zone: null, miles: null, inside: null });
  });
});
