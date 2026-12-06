export interface ListingIdentity { address: string; url: string }
export interface AlertHistory { dismissed: string[]; viewed: string[] }
export const EMPTY_ALERT_HISTORY: AlertHistory = { dismissed: [], viewed: [] };

export function listingHistoryKeys(listing: ListingIdentity): string[] {
  const keys: string[] = [];
  if (listing.address.trim()) {
    const address = listing.address.toLowerCase().replace(/\b\d{5}(?:-\d{4})?\b/g, '')
      .replace(/\b(street|avenue|road|drive|lane|boulevard|court|place|terrace|parkway)\b/g,
        (word) => ({ street: 'st', avenue: 'ave', road: 'rd', drive: 'dr', lane: 'ln', boulevard: 'blvd', court: 'ct', place: 'pl', terrace: 'ter', parkway: 'pkwy' }[word] ?? word))
      .replace(/[.,]/g, '').replace(/\s+/g, ' ').trim();
    keys.push(`address:${address}`);
  }
  try {
    const url = new URL(listing.url);
    [...url.searchParams.keys()].forEach((key) => {
      if (/^(utm_|fbclid$|gclid$|mc_)/i.test(key)) url.searchParams.delete(key);
    });
    url.hash = '';
    keys.push(`url:${url.toString().replace(/\/$/, '')}`);
  } catch { /* Address identity still applies when a URL is unavailable. */ }
  return keys;
}

export function hasListingHistory(listing: ListingIdentity, keys: string[] = []): boolean {
  return listingHistoryKeys(listing).some((key) => keys.includes(key));
}

export function recordListingHistory(history: AlertHistory, listing: ListingIdentity, action: keyof AlertHistory): AlertHistory {
  return { ...history, [action]: [...new Set([...(history[action] ?? []), ...listingHistoryKeys(listing)])] };
}

export function excludeDismissedListings<T extends ListingIdentity>(listings: T[], history: AlertHistory): T[] {
  return listings.filter((listing) => !hasListingHistory(listing, history.dismissed));
}