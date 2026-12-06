// Report redaction and export. Shareable reports never include income, credit, savings or offer limits.
export const PRIVATE_FIELDS = ['offerPrice', 'maxOffer', 'grossMonthly', 'netMonthly', 'fundCurrent', 'consumerScores', 'qualifyingScore', 'lenderEquifax', 'otherMonthlyDebt', 'notes', 'rejectReason', 'payment', 'dti'] as const;
export type ReportMode = 'confidential' | 'shareable';
export function redactForReport<T extends Record<string, unknown>>(row: T, mode: ReportMode): Partial<T> {
  if (mode === 'confidential') return { ...row };
  return Object.fromEntries(Object.entries(row).filter(([k]) => !(PRIVATE_FIELDS as readonly string[]).includes(k))) as Partial<T>;
}
export const HERMES_FIELDS = ['address', 'city', 'zone', 'status', 'askingPrice', 'beds', 'baths', 'sqft', 'lotAcres', 'yearBuilt', 'daysOnMarket', 'annualTax', 'listingUrl', 'lat', 'lng'] as const;
export function hermesRows(rows: Record<string, unknown>[]) {
  return rows.map((r) => Object.fromEntries(HERMES_FIELDS.map((k) => [k, r[k] ?? null])));
}
export function toCsv(rows: Record<string, unknown>[]) {
  const esc = (v: unknown) => v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  return [HERMES_FIELDS.join(','), ...rows.map((r) => HERMES_FIELDS.map((k) => esc(r[k])).join(','))].join('\n');
}
