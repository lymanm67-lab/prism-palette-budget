import { describe, it, expect } from 'vitest';
import { toggleCompare, comparedIds, existingCompareIds } from './compareSelection';

describe('property comparison limit', () => {
  it('allows up to five and refuses a sixth', () => {
    let ids: string[] = [];
    for (const id of ['a', 'b', 'c', 'd', 'e']) ids = toggleCompare(ids, id).ids;
    expect(ids).toHaveLength(5);
    const r = toggleCompare(ids, 'f');
    expect(r.limited).toBe(true);
    expect(r.ids).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
  it('removing frees a slot', () => {
    expect(toggleCompare(['a', 'b', 'c', 'd', 'e'], 'c').ids).toEqual(['a', 'b', 'd', 'e']);
  });
  it('a deleted selection frees the fifth slot, including saved orphan ids', () => {
    const ids = existingCompareIds(['a', 'b', 'c', 'd', 'e'], ['b', 'c', 'd', 'e', 'f']);
    expect(ids).toEqual(['b', 'c', 'd', 'e']);
    expect(toggleCompare(ids, 'f')).toEqual({ ids: ['b', 'c', 'd', 'e', 'f'], limited: false });
    expect(toggleCompare(toggleCompare(ids, 'f').ids, 'g').limited).toBe(true);
  });
  it('removes all deleted ids without automatically selecting other homes', () => {
    expect(existingCompareIds(['a', 'b'], ['c', 'd'])).toEqual([]);
    expect(existingCompareIds(['a', 'b'], [])).toEqual([]);
  });
  it('shows at most five by default and drops deleted ones', () => {
    expect(comparedIds([], ['1', '2', '3', '4', '5', '6', '7'])).toHaveLength(5);
    expect(comparedIds(['x', '2'], ['1', '2'])).toEqual(['2']);
  });
});
