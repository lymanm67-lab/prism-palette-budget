import { describe, it, expect } from 'vitest';
import { STAGES, ALL_SECTIONS, stageOf } from './stages';

describe('home purchase stages', () => {
  it('keeps every section in exactly one stage with at most seven tabs', () => {
    expect(new Set(ALL_SECTIONS).size).toBe(ALL_SECTIONS.length);
    STAGES.forEach((s) => expect(s.sections.length).toBeLessThanOrEqual(7));
  });
  it('keeps old links working by mapping them to their stage', () => {
    expect(stageOf('tracker')).toBe('find');
    expect(stageOf('scorecard')).toBe('evaluate');
    expect(stageOf('closing')).toBe('buy');
    expect(stageOf('unknown-thing')).toBe('prepare');
  });
});
