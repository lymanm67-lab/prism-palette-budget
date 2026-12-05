export type Observation = { id: string; [key: string]: string | number | null | undefined };
export interface PropertyIntelligence {
  listingDate?: string; marketMedianDom?: number | null;
  listingStatus?: string; closedDate?: string;
  sourceUrl?: string; retrievedAt?: string; provenance?: string;
  priceHistory?: Observation[]; sales?: Observation[]; taxes?: Observation[];
  market?: Observation[]; crime?: Observation[];
  climate?: { sourceUrl?: string; asOf?: string; flood?: number | null; wind?: number | null; heat?: number | null; fire?: number | null; air?: number | null; notes?: string };
  floodInsuranceMonthly?: number | null; insuranceQuoteDate?: string; commuteMinutes?: number | null;
}
export const available = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
export function daysOnMarket(date?: string, now = new Date()): number | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const start = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== date) return null;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return start.getTime() > today ? null : Math.floor((today - start.getTime()) / 86400000);
}
export function priceChange(original: unknown, current: unknown) {
  return available(original) && original > 0 && available(current) ? (current / original - 1) * 100 : null;
}
export function dropFrequency(cuts: unknown, listings: unknown) {
  return available(cuts) && available(listings) && listings > 0 && cuts <= listings ? cuts / listings * 100 : null;
}
export function saleToList(sale: unknown, finalList: unknown) {
  return available(sale) && sale > 0 && available(finalList) && finalList > 0 ? sale / finalList * 100 : null;
}
export function ohioAssessment(land: unknown, improvements: unknown) {
  if (!available(land) || !available(improvements)) return null;
  const appraisal = land + improvements;
  return { appraisal, assessed: Math.round(appraisal * 0.35 * 100) / 100 };
}
export function crimeComparison(local: Observation, benchmark: Observation) {
  // Compare matching reporting periods and category definitions, never demographics.
  if (!local.start || !local.end || local.start !== benchmark.start || local.end !== benchmark.end ||
    !local.definition || local.definition !== benchmark.definition) return null;
  if (![local.violent, local.property, benchmark.violent, benchmark.property, local.population, benchmark.population].every(available) ||
    Number(local.population) <= 0 || Number(benchmark.population) <= 0) return null;
  const violent = Number(local.violent) / Number(local.population) * 1000;
  const property = Number(local.property) / Number(local.population) * 1000;
  const reference = (Number(benchmark.violent) + Number(benchmark.property)) / Number(benchmark.population) * 1000;
  const total = violent + property;
  return { violent, property, benchmarkRate: reference,
    differencePct: reference > 0 ? (total / reference - 1) * 100 : null,
    // 50 = same reported rate, higher = lower reported rate. Not a personal-safety prediction.
    index: reference > 0 ? Math.round(100 * reference / (reference + total)) : null };
}
export function climateScore(value: unknown) {
  return available(value) && Number.isInteger(value) && value >= 1 && value <= 10 ? value : null;
}
export function mergeIntelligence(old: PropertyIntelligence, incoming: PropertyIntelligence): PropertyIntelligence {
  const result = { ...old };
  for (const [key, value] of Object.entries(incoming)) {
    if (value === null || value === undefined || value === '') continue;
    if (['priceHistory', 'sales', 'taxes', 'market', 'crime'].includes(key) && Array.isArray(value)) {
      const previous = (old as Record<string, unknown>)[key];
      const rows = Array.isArray(previous) ? [...previous] : [];
      for (const row of value) {
        if (!rows.some((r) => r.date === row.date && r.year === row.year && r.price === row.price && r.source === row.source)) rows.push(row);
      }
      (result as Record<string, unknown>)[key] = rows;
    } else if (key === 'climate' && typeof value === 'object') {
      result.climate = { ...old.climate, ...Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null && v !== undefined)) };
    } else (result as Record<string, unknown>)[key] = value;
  }
  return result;
}