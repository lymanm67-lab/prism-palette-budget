export type Observation = { id: string; [key: string]: string | number | null | undefined };
export interface PropertyIntelligence {
  listingDate?: string; marketMedianDom?: number | null;
  listingStatus?: string; closedDate?: string;
  sourceUrl?: string; retrievedAt?: string; provenance?: string;
  priceHistory?: Observation[]; sales?: Observation[]; taxes?: Observation[];
  market?: Observation[]; crime?: Observation[]; environment?: Observation[];
  climate?: { sourceUrl?: string; asOf?: string; flood?: number | null; wind?: number | null; heat?: number | null; fire?: number | null; air?: number | null; notes?: string };
  floodInsuranceMonthly?: number | null; insuranceQuoteDate?: string; commuteMinutes?: number | null;
  specialAssessmentMonthly?: number | null;
}
export const available = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;
export const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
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
    if (['priceHistory', 'sales', 'taxes', 'market', 'crime', 'environment'].includes(key) && Array.isArray(value)) {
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

// ---------- Market balance & absorption ----------
/** Months of inventory = active listings ÷ monthly closed sales. <3 seller's, 3–5 balanced, >5 buyer's. */
export function monthsOfInventory(activeListings: unknown, monthlyClosedSales: unknown) {
  if (!available(activeListings) || !available(monthlyClosedSales) || monthlyClosedSales <= 0) return null;
  return r1(activeListings / monthlyClosedSales);
}

export function marketBalance(moi: number | null) {
  if (moi === null) return null;
  if (moi < 3) return { label: "Seller's market", note: 'Few homes for the pace of sales — expect fast offers and few concessions.' };
  if (moi <= 5) return { label: 'Balanced market', note: 'Neither side has a clear advantage.' };
  return { label: "Buyer's market", note: 'Plenty of choice — price cuts and seller credits are more common.' };
}

export function pricePerSquareFoot(price: unknown, sqft: unknown) {
  return available(price) && price > 0 && available(sqft) && sqft > 0 ? r2(price / sqft) : null;
}

export function percentVsMedian(value: number | null, median: number | null) {
  return value !== null && available(median) && median > 0 ? r1((value / median - 1) * 100) : null;
}

/** Share of recent comps where the seller paid part of the buyer's closing costs. */
export function concessionFrequency(withConcessions: unknown, comps: unknown) {
  return available(withConcessions) && available(comps) && comps > 0 && withConcessions <= comps ? r1(withConcessions / comps * 100) : null;
}

// ---------- Tax trend & reassessment jump ----------
export function taxTrend(taxes: Observation[]) {
  const rows = (taxes ?? []).filter((t) => available(t.year) && available(t.tax)).sort((a, b) => Number(a.year) - Number(b.year));
  if (rows.length < 2) return null;
  const changes: number[] = [];
  for (let i = 1; i < rows.length; i++) {
    const prev = Number(rows[i - 1].tax);
    if (prev > 0) changes.push((Number(rows[i].tax) / prev - 1) * 100);
  }
  if (!changes.length) return null;
  return {
    from: Number(rows[0].year), to: Number(rows[rows.length - 1].year), years: rows.length,
    first: Number(rows[0].tax), last: Number(rows[rows.length - 1].tax),
    avgAnnualPct: r1(changes.reduce((a, b) => a + b, 0) / changes.length),
  };
}

/** Purchase price against the county appraised total — a large premium can mean a post-sale reappraisal. */
export function reassessmentRisk(purchasePrice: unknown, appraisedTotal: unknown) {
  if (!available(purchasePrice) || purchasePrice <= 0 || !available(appraisedTotal) || appraisedTotal <= 0) return null;
  const ratio = purchasePrice / appraisedTotal;
  return {
    ratio: r2(ratio), premiumPct: r1((ratio - 1) * 100), elevated: ratio > 1.15,
    note: ratio > 1.15
      ? 'Purchase price is well above the county appraised total; a post-sale reappraisal could raise future taxes and escrow.'
      : 'Purchase price is close to the county appraised total; a large reappraisal jump is less likely.',
  };
}

// ---------- HOA & special assessments ----------
export function ownershipOverlay(hoaMonthly: unknown, specialMonthly: unknown) {
  const hoa = available(hoaMonthly) ? hoaMonthly : null;
  const special = available(specialMonthly) ? specialMonthly : null;
  if (hoa === null && special === null) return null;
  const monthly = (hoa ?? 0) + (special ?? 0);
  return { hoa, special, monthly, annual: monthly * 12 };
}

// ---------- Basement / radon / environmental gaps ----------
export const ENVIRONMENT_KEYS = [
  { key: 'radonZone', label: 'Radon zone' }, { key: 'radonResult', label: 'Radon test result' },
  { key: 'floodZone', label: 'Flood zone' }, { key: 'waterTable', label: 'Water table / drainage' },
  { key: 'sewer', label: 'Sewer or septic' }, { key: 'foundation', label: 'Foundation condition' },
  { key: 'basementMoisture', label: 'Basement moisture history' },
] as const;

/** Environmental items with no recorded answer — unknown is not a clean bill of health. */
export function environmentGaps(rows: Observation[]) {
  const latest = (rows ?? [])[ (rows ?? []).length - 1 ];
  return ENVIRONMENT_KEYS.filter((k) => !latest || latest[k.key] === null || latest[k.key] === undefined || latest[k.key] === '').map((k) => k.label);
}

// ---------- Negotiation Leverage Index ----------
export type LeverageInput = {
  dom?: number | null; medianDom?: number | null;
  priceChangePct?: number | null; areaDropPct?: number | null;
  saleToListPct?: number | null; inventoryMonths?: number | null; concessionPct?: number | null;
};

/**
 * 0–100 index of buyer leverage from sourced market facts only.
 * Unknown factors are excluded and the score is normalized over what is known,
 * so a missing value never manufactures leverage in either direction.
 */
export function leverageIndex(i: LeverageInput) {
  const parts: { label: string; points: number; weight: number; note: string }[] = [];
  if (available(i.dom) && available(i.medianDom) && i.medianDom > 0) {
    parts.push({ label: 'Days on market vs area median', weight: 25, points: clamp((i.dom / i.medianDom) * 12.5, 0, 25),
      note: `${i.dom} days against a ${i.medianDom}-day area median.` });
  }
  if (finite(i.priceChangePct)) {
    parts.push({ label: 'Cut from original list price', weight: 20, points: clamp(-i.priceChangePct * 2, 0, 20),
      note: i.priceChangePct < 0 ? `List price has fallen ${Math.abs(i.priceChangePct).toFixed(1)}%.` : 'List price has not been reduced.' });
  }
  if (available(i.areaDropPct)) {
    parts.push({ label: 'Area price-cut frequency', weight: 15, points: clamp(i.areaDropPct / 30 * 15, 0, 15),
      note: `${i.areaDropPct.toFixed(1)}% of area listings took a price cut.` });
  }
  if (available(i.saleToListPct)) {
    parts.push({ label: 'Area sale-to-list ratio', weight: 20, points: clamp((100 - i.saleToListPct) * 2, 0, 20),
      note: i.saleToListPct < 100 ? `Homes closed ${r1(100 - i.saleToListPct)}% under final list.` : 'Homes closed at or above final list.' });
  }
  if (available(i.inventoryMonths)) {
    parts.push({ label: 'Months of inventory', weight: 10, points: clamp((i.inventoryMonths - 3) / 4 * 10, 0, 10),
      note: `${i.inventoryMonths} months of supply.` });
  }
  if (available(i.concessionPct)) {
    parts.push({ label: 'Seller concessions in recent comps', weight: 10, points: clamp(i.concessionPct / 50 * 10, 0, 10),
      note: `${i.concessionPct.toFixed(1)}% of comps had seller-paid closing costs.` });
  }
  const weight = parts.reduce((a, p) => a + p.weight, 0);
  const score = weight > 0 ? Math.round(parts.reduce((a, p) => a + p.points, 0) / weight * 100) : null;
  const recommendation = score === null ? 'Unknown — add sourced market data before setting an offer.'
    : score >= 70 ? 'Strong leverage: offer 3–5% under list and ask for 3–6% seller closing credits.'
    : score >= 45 ? 'Moderate leverage: offer 2–3% under list and request seller closing credits.'
    : score >= 25 ? 'Limited leverage: offer near list and ask only for inspection repairs.'
    : 'Little leverage: expect to offer at or above list with few concessions.';
  return { score, weight, parts, recommendation };
}