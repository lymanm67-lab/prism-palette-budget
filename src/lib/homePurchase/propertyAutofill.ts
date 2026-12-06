import { mergeIntelligence, type PropertyIntelligence } from './propertyIntelligence';

export const AUTOFILL_FIELDS = ['city', 'county', 'mls', 'listingUrl', 'askingPrice', 'originalPrice', 'sellerPurchasePrice', 'daysOnMarket', 'yearBuilt', 'style', 'beds', 'baths', 'halfBaths', 'sqft', 'basementSqft', 'lotAcres', 'coveredParking', 'basement', 'roofAge', 'hvacAge', 'annualTax', 'hoa', 'floodZone', 'sewer', 'zoning', 'lat', 'lng'] as const;

type Property = Record<string, unknown> & { intelligence?: PropertyIntelligence; autofilledValues?: Record<string, unknown> };
/** Only source facts fill blanks; edited values and personal decisions are never overwritten. */
export function applyPropertyAutofill(existing: Property, incoming: Property, intelligence: PropertyIntelligence) {
  const next: Property = { ...existing };
  const filled = { ...existing.autofilledValues };
  for (const key of AUTOFILL_FIELDS) {
    const value = incoming[key];
    const old = existing[key];
    const editable = old === null || old === undefined || old === '' || (key in filled && old === filled[key]);
    if (!editable) continue;
    if (value !== null && value !== undefined && value !== '') {
      next[key] = value;
      filled[key] = value;
    } else if (key in filled) {
      next[key] = null;
      delete filled[key];
    }
  }
  // A sold/off-market source must not leave an old asking price as an active listing price.
  if (['Sold', 'Off market'].includes(intelligence.listingStatus ?? '')) next.askingPrice = null;
  next.autofilledValues = filled;
  next.intelligence = mergeIntelligence(existing.intelligence ?? {}, intelligence);
  return next;
}