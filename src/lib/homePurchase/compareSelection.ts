export const MAX_COMPARE = 5;

/** Keep explicit selections only for properties still in the tracker. */
export function existingCompareIds(selected: string[], available: string[]): string[] {
  const existing = new Set(available);
  return selected.filter((id) => existing.has(id));
}

/** Toggle a property in the comparison list; never exceeds MAX_COMPARE. */
export function toggleCompare(ids: string[], id: string, max = MAX_COMPARE): { ids: string[]; limited: boolean } {
  if (ids.includes(id)) return { ids: ids.filter((x) => x !== id), limited: false };
  if (ids.length >= max) return { ids, limited: true };
  return { ids: [...ids, id], limited: false };
}

/** Selected ids that still exist, capped; with no selection, the first five properties. */
export function comparedIds(selected: string[], available: string[], max = MAX_COMPARE): string[] {
  const valid = existingCompareIds(selected, available);
  return (valid.length ? valid : available).slice(0, max);
}
