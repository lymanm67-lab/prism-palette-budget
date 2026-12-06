import type { Criterion } from './defaults';
export { EMPTY_ALERT_HISTORY, excludeDismissedListings, hasListingHistory, recordListingHistory } from '../../../supabase/functions/_shared/property-alert-history';
export type { AlertHistory } from '../../../supabase/functions/_shared/property-alert-history';

export interface AlertSettings {
  enabled: boolean;
  location: string;
}

export interface AlertListing {
  id: string;
  zoneName?: string | null;
  address: string;
  price: number | null;
  beds?: number;
  baths?: number;
  sqft?: number;
  coveredParking?: number;
  lotAcres?: number;
  style?: string;
  propertyType?: string;
  condition?: string;
  description?: string;
  url: string;
  sources: string[];
  firstSeen: string;
  lastSeen: string;
  notes?: string;
}

export interface AlertRun {
  at: string;
  source: 'daily-web' | 'manual-web' | 'realtor-email';
  found: number;
  candidates: number;
  message?: string;
}

export interface AlertResults {
  listings: AlertListing[];
  runs: AlertRun[];
  lastRunAt?: string;
  sourceUrls?: Record<string, string>;
}

export interface AlertCriteria {
  maxPrice: number;
  minBeds: number;
  minBaths: number;
  minSqft: number;
  minParking: number;
}

export const DEFAULT_ALERT_SETTINGS: AlertSettings = { enabled: true, location: 'Akron, OH' };
export const EMPTY_ALERT_RESULTS: AlertResults = { listings: [], runs: [] };

const numberFromCriterion = (criteria: Criterion[], key: string, fallback: number) => {
  const configured = criteria.find((c) => c.key === key);
  if (!configured) return fallback;
  if (!configured.enabled) return 0;
  const criterion = configured;
  const value = Number(criterion.value.replace(/[^0-9.]/g, ''));
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

export function alertCriteriaFrom(criteria: Criterion[]): AlertCriteria {
  return {
    maxPrice: numberFromCriterion(criteria, 'maxPrice', 199999),
    minBeds: numberFromCriterion(criteria, 'beds', 4),
    minBaths: numberFromCriterion(criteria, 'baths', 2),
    minSqft: numberFromCriterion(criteria, 'minSqft', 1700),
    minParking: numberFromCriterion(criteria, 'parking', 2),
  };
}

export function normalizeListingUrl(value: string) {
  try {
    const url = new URL(value);
    [...url.searchParams.keys()].forEach((key) => {
      if (/^(utm_|fbclid$|gclid$|mc_)/i.test(key)) url.searchParams.delete(key);
    });
    url.hash = '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return value.trim().replace(/[)\]>.,;]+$/, '');
  }
}

function stableId(value: string) {
  let hash = 5381;
  for (let i = 0; i < value.length; i++) hash = ((hash << 5) + hash) ^ value.charCodeAt(i);
  return `home-${(hash >>> 0).toString(36)}`;
}

const optionalNumber = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export function webListingToAlert(listing: Record<string, unknown>, at = new Date().toISOString()): AlertListing | null {
  const address = String(listing.address ?? '').trim();
  const url = normalizeListingUrl(String(listing.url ?? '').trim());
  const price = optionalNumber(listing.price);
  if (!address || !url || !price) return null;
  return {
    id: stableId(url), address, url, price,
    beds: optionalNumber(listing.beds), baths: optionalNumber(listing.baths), sqft: optionalNumber(listing.sqft),
    coveredParking: optionalNumber(listing.coveredParking), lotAcres: optionalNumber(listing.lotAcres),
    style: listing.style ? String(listing.style) : undefined,
    propertyType: listing.propertyType ? String(listing.propertyType) : undefined,
    condition: listing.condition ? String(listing.condition) : undefined,
    description: listing.description ? String(listing.description) : undefined,
    sources: ['Web scan'], firstSeen: at, lastSeen: at,
  };
}

const ADDRESS_LINE = /^\d{1,6}\s+[A-Za-z0-9.'-]+(?:\s+[A-Za-z0-9.'-]+){0,6}\s+(?:Street|St\.?|Road|Rd\.?|Avenue|Ave\.?|Drive|Dr\.?|Lane|Ln\.?|Boulevard|Blvd\.?|Court|Ct\.?|Circle|Cir\.?|Place|Pl\.?|Terrace|Ter\.?|Way|Trail|Trl\.?|Parkway|Pkwy\.?)\b/i;

function lastMatch(text: string, regex: RegExp) {
  return [...text.matchAll(regex)].at(-1);
}
const numericMatch = (match: RegExpMatchArray | undefined) => match ? Number(match[1].replace(/,/g, '')) : undefined;

export function parseRealtorEmail(text: string, at = new Date().toISOString()) {
  const urls = [...text.matchAll(/https?:\/\/[^\s<>]+/gi)]
    .map((match) => ({ raw: match[0], index: match.index ?? 0 }))
    .filter(({ raw }) => !/unsubscribe|preferences|privacy|logo|facebook|instagram|twitter/i.test(raw));
  const listings: AlertListing[] = [];
  let skipped = 0;

  urls.forEach(({ raw, index }) => {
    const url = normalizeListingUrl(raw);
    if (!/^https?:\/\//i.test(url)) return;
    const context = text.slice(Math.max(0, index - 700), Math.min(text.length, index + raw.length + 120));
    const address = context.split(/\r?\n/).map((line) => line.trim()).filter((line) => ADDRESS_LINE.test(line)).at(-1)?.replace(/\s*\|\s*.*$/, '').trim();
    const price = numericMatch(lastMatch(context, /\$\s*([\d,]+(?:\.\d{1,2})?)/g));
    if (!address || !price) { skipped++; return; }
    listings.push({
      id: stableId(url), address, url, price,
      beds: numericMatch(lastMatch(context, /(\d+(?:\.\d+)?)\s*(?:beds?|br|bedrooms?)\b/gi)),
      baths: numericMatch(lastMatch(context, /(\d+(?:\.\d+)?)\s*(?:baths?|ba|bathrooms?)\b/gi)),
      sqft: numericMatch(lastMatch(context, /([\d,]+)\s*(?:sq\.?\s*ft\.?|sqft|square feet)\b/gi)),
      coveredParking: numericMatch(lastMatch(context, /(\d+)\s*[-\s]*(?:car\s+)?(?:garage|carport|covered parking)\b/gi)),
      sources: ['Realtor email'], firstSeen: at, lastSeen: at,
      notes: context.replace(/\s+/g, ' ').trim().slice(0, 500),
    });
  });

  return { listings: mergeAlertListings(listings), skipped };
}

export function mergeAlertListings(...groups: AlertListing[][]) {
  const byKey = new Map<string, AlertListing>();
  for (const listing of groups.flat()) {
    const key = normalizeListingUrl(listing.url) || listing.address.toLowerCase().replace(/\s+/g, ' ').trim();
    const old = byKey.get(key);
    if (!old) { byKey.set(key, listing); continue; }
    const merged = { ...old } as AlertListing;
    Object.entries(listing).forEach(([field, value]) => {
      if (value !== undefined && value !== null && value !== '') (merged as unknown as Record<string, unknown>)[field] = value;
    });
    merged.id = old.id;
    merged.sources = [...new Set([...old.sources, ...listing.sources])];
    merged.firstSeen = old.firstSeen < listing.firstSeen ? old.firstSeen : listing.firstSeen;
    merged.lastSeen = old.lastSeen > listing.lastSeen ? old.lastSeen : listing.lastSeen;
    byKey.set(key, merged);
  }
  return [...byKey.values()].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
}

const money = (value: number) => `$${Math.round(value).toLocaleString('en-US')}`;

export function assessAlertListing(listing: AlertListing, criteria: AlertCriteria) {
  const failures: string[] = [];
  const unknown: string[] = [];
  const text = [listing.propertyType, listing.condition, listing.description, listing.notes, listing.style].filter(Boolean).join(' ');
  if (/\b(multi[- ]?family|duplex|triplex|fourplex|condo(?:minium)?|townho(?:me|use)|apartment|commercial)\b/i.test(text)) {
    failures.push('Not a single-family home');
  } else if (!/\b(single[- ]family|detached)\b/i.test(text)) unknown.push('Single-family property type');
  if (/\b(fixer[- ]?upper|needs (?:major |extensive )?(?:repairs?|rehab|renovation)|handyman(?: special)?|investor(?:s)? (?:special|only)|tenant[- ]occupied|cash[- ]only|not (?:move[- ]in[- ]ready|habitable))\b/i.test(text)) {
    failures.push('Not move-in ready for a primary home');
  } else if (!/\b(move[- ]in[- ]ready|turn[- ]?key)\b/i.test(text)) unknown.push('Move-in-ready condition (verify with inspection)');
  if (criteria.maxPrice) {
    if (listing.price === null) unknown.push('Price');
    else if (listing.price > criteria.maxPrice) failures.push(`Price exceeds ${money(criteria.maxPrice)} maximum`);
  }
  const numericChecks = [
    { minimum: criteria.minBeds, value: listing.beds, label: 'Bedrooms' },
    { minimum: criteria.minBaths, value: listing.baths, label: 'Bathrooms' },
    { minimum: criteria.minSqft, value: listing.sqft, label: 'Living area' },
    { minimum: criteria.minParking, value: listing.coveredParking, label: 'Covered parking' },
  ];
  numericChecks.forEach(({ minimum, value, label }) => {
    if (!minimum) return;
    if (value === undefined) unknown.push(label);
    else if (value < minimum) failures.push(`${label} below ${minimum.toLocaleString()} minimum`);
  });
  return { isCandidate: failures.length === 0, fullyVerified: failures.length === 0 && unknown.length === 0, failures, unknown };
}
