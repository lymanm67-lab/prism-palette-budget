import { describe, expect, it } from 'vitest';
import { alertCriteriaFrom, assessAlertListing, EMPTY_ALERT_HISTORY, excludeDismissedListings, hasListingHistory, recordListingHistory, mergeAlertListings, parseRealtorEmail, webListingToAlert } from './propertyAlerts';
import { DEFAULT_CRITERIA } from './defaults';

const sample = `New listings from your Realtor
123 Maple Street, Akron, OH 44301
$179,900 | 4 beds | 2 baths | 1,850 sqft | 2 car garage
https://www.realtor.com/realestateandhomes-detail/123-Maple-St_Akron_OH_44301_M12345
Unsubscribe: https://www.realtor.com/unsubscribe?id=private`;

describe('property alert parsing and matching', () => {
  it('keeps a deleted home excluded across web scans, realtor imports and different source URLs', () => {
    const listing = parseRealtorEmail(sample).listings[0];
    const history = recordListingHistory(EMPTY_ALERT_HISTORY, listing, 'dismissed');
    const otherSource = { ...listing, address: '123 Maple St., Akron, OH', url: 'https://www.redfin.com/home/123' };
    expect(excludeDismissedListings(mergeAlertListings([listing], [otherSource]), history)).toEqual([]);
    expect(excludeDismissedListings(parseRealtorEmail(sample).listings, history)).toEqual([]);
    expect(excludeDismissedListings([{ ...listing, address: '125 Maple Street, Akron, OH', url: 'https://example.com/125' }], history)).toHaveLength(1);
  });

  it('remembers opened homes after a refresh without hiding unviewed homes', () => {
    const listing = parseRealtorEmail(sample).listings[0];
    const saved = JSON.parse(JSON.stringify(recordListingHistory(EMPTY_ALERT_HISTORY, listing, 'viewed')));
    expect(hasListingHistory({ ...listing, url: `${listing.url}?utm_source=email` }, saved.viewed)).toBe(true);
    expect(hasListingHistory({ address: '125 Maple Street, Akron, OH', url: 'https://example.com/125' }, saved.viewed)).toBe(false);
    expect(excludeDismissedListings([listing], saved)).toHaveLength(1);
  });
  it('rejects multifamily investment properties even when numeric requirements pass', () => {
    const listing = webListingToAlert({ address: '1 Test Road', price: 180000, beds: 4, baths: 2, sqft: 1800, coveredParking: 2, propertyType: 'Duplex', url: 'https://example.com/duplex' });
    if (!listing) throw new Error('Expected listing');
    expect(assessAlertListing(listing, alertCriteriaFrom([])).isCandidate).toBe(false);
  });

  it.each(['Fixer-upper', 'Needs major repairs', 'Tenant-occupied', 'Investor special', 'Not move-in ready'])('rejects %s for a primary home', (condition) => {
    const listing = webListingToAlert({ address: '1 Test Road', price: 180000, propertyType: 'Single-family', condition, url: 'https://example.com/house' });
    if (!listing) throw new Error('Expected listing');
    expect(assessAlertListing(listing, alertCriteriaFrom([])).isCandidate).toBe(false);
  });

  it('accepts a stated move-in-ready single-family home while leaving missing condition unknown', () => {
    const listing = webListingToAlert({ address: '1 Test Road', price: 180000, beds: 4, baths: 2, sqft: 1800, coveredParking: 2, propertyType: 'Single-family', condition: 'Move-in ready', url: 'https://example.com/house' });
    if (!listing) throw new Error('Expected listing');
    expect(assessAlertListing(listing, alertCriteriaFrom([])).fullyVerified).toBe(true);
    const unknown = assessAlertListing({ ...listing, condition: undefined }, alertCriteriaFrom([]));
    expect(unknown.fullyVerified).toBe(false);
    expect(unknown.unknown).toContain('Move-in-ready condition (verify with inspection)');
  });
  it('uses the full default criteria when no saved criteria row exists', () => {
    expect(alertCriteriaFrom([])).toEqual({ maxPrice: 199999, minBeds: 4, minBaths: 2, minSqft: 1700, minParking: 2 });
  });

  it('parses a realtor email into the key listing fields and ignores unsubscribe links', () => {
    const result = parseRealtorEmail(sample, '2026-12-05T00:00:00.000Z');
    expect(result.skipped).toBe(0);
    expect(result.listings).toHaveLength(1);
    expect(result.listings[0]).toMatchObject({ address: '123 Maple Street, Akron, OH 44301', price: 179900, beds: 4, baths: 2, sqft: 1850, coveredParking: 2 });
  });

  it('rejects a home over the confirmed maximum price', () => {
    const criteria = alertCriteriaFrom(DEFAULT_CRITERIA);
    const listing = webListingToAlert({ address: '1 Test Road', price: 200001, url: 'https://example.com/home' })!;
    expect(assessAlertListing(listing, criteria).failures).toContain('Price exceeds $200,000 maximum');
  });

  it('keeps missing parking as unknown rather than inventing a pass or failure', () => {
    const listing = webListingToAlert({ address: '1 Test Road', price: 180000, beds: 4, baths: 2, sqft: 1800, url: 'https://example.com/home' })!;
    const result = assessAlertListing(listing, alertCriteriaFrom(DEFAULT_CRITERIA));
    expect(result.isCandidate).toBe(true);
    expect(result.unknown).toContain('Covered parking');
  });

  it('deduplicates tracked URLs and combines web and realtor sources', () => {
    const parsed = parseRealtorEmail(sample).listings[0];
    const web = webListingToAlert({ address: parsed.address, price: parsed.price, url: `${parsed.url}?utm_source=daily` })!;
    const merged = mergeAlertListings([parsed], [web]);
    expect(merged).toHaveLength(1);
    expect(merged[0].sources).toEqual(expect.arrayContaining(['Realtor email', 'Web scan']));
  });
});
