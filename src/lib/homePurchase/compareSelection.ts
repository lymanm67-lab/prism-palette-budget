export const MAX_COMPARE = 5;

/** Toggle a property in the comparison list; never exceeds MAX_COMPARE. */
export function toggleCompare(ids: string[], id: string, max = MAX_COMPARE): { ids: string[]; limited: boolean } {
  if (ids.includes(id)) return { ids: ids.filter((x) => x !== id), limited: false };
  if (ids.length >= max) return { ids, limited: true };
  return { ids: [...ids, id], limited: false };
}

/** Selected ids that still exist, capped; with no selection, the first five properties. */
export function comparedIds(selected: string[], available: string[], max = MAX_COMPARE): string[] {
  const valid = selected.filter((id) => available.includes(id));
  return (valid.length ? valid : available).slice(0, max);
}
