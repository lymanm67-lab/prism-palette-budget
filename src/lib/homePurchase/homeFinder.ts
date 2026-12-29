// Home Finder: pure requirement, payment, cash-to-close, comp and renovation math. Unknown = null, never guessed.
type Num = number | null | undefined;
const known = (v: Num): v is number => typeof v === 'number' && Number.isFinite(v);
const cents = (v: number) => Math.round(v * 100);
const r2 = (v: number) => Math.round(v * 100) / 100;

export const DEFAULT_FINDER_CRITERIA = {
  searchArea: 'Akron, Canton and surrounding communities', radiusMiles: 30,
  maxPrice: 200000, minSqft: 1700, preferSqft: 2000, minBeds: 3, minBaths: 2, minCovered: 2,
  preferYardAcres: 0.25, bonusYardAcres: 0.5, preferredPayment: 1500, maxPayment: 1750,
};
export type FinderCriteria = typeof DEFAULT_FINDER_CRITERIA;
export const REVIEW_STATUSES = ['New', 'Shortlisted', 'Tour Scheduled', 'Passed', 'Offer Considered'] as const;

export type ReqStatus = 'MEETS' | 'FAILS' | 'VERIFY';
export const REQ_LABEL: Record<ReqStatus, string> = { MEETS: 'Meets', FAILS: 'Does Not Meet', VERIFY: 'Needs Verification' };
export interface FinderHome {
  askingPrice?: Num; sqft?: Num; beds?: Num; baths?: Num; halfBaths?: Num; coveredParking?: Num;
  lotAcres?: Num; usableYardAcres?: Num; style?: string | null; basement?: string | null;
  [key: string]: unknown;
}
export interface ReqCheck { key: string; label: string; status: ReqStatus; reason: string; preference?: boolean }

const atLeast = (v: Num, min: number, unit: string): [ReqStatus, string] =>
  !known(v) ? ['VERIFY', `Not entered yet — needs at least ${min} ${unit}`]
    : v >= min ? ['MEETS', `${v} ${unit} (needs ${min}+)`] : ['FAILS', `${v} ${unit} is under the ${min} minimum`];

export function evaluateHome(h: FinderHome, c: FinderCriteria) {
  const checks: ReqCheck[] = [];
  const add = (key: string, label: string, [status, reason]: [ReqStatus, string], preference = false) => checks.push({ key, label, status, reason, preference });
  // A signed contract price replaces the listing's asking price.
  const signed = h.status === 'Under contract' && known(h.offerPrice as Num); const price = signed ? (h.offerPrice as number) : h.askingPrice; const kind = signed ? ' contract price' : '';
  add('price', 'Asking price', !known(price) ? ['VERIFY', 'Asking price not entered yet']
    : cents(price) <= cents(c.maxPrice) ? ['MEETS', `$${price.toLocaleString()}${kind} is within your $${c.maxPrice.toLocaleString()} cap`]
      : ['FAILS', `$${price.toLocaleString()}${kind} is over your $${c.maxPrice.toLocaleString()} cap`]);
  add('sqft', 'Finished living area', atLeast(h.sqft, c.minSqft, 'sq ft'));
  add('beds', 'Bedrooms', atLeast(h.beds, c.minBeds, 'bedrooms'));
  const baths = known(h.baths) ? h.baths + (known(h.halfBaths) ? h.halfBaths * 0.5 : 0) : null;
  add('baths', 'Bathrooms', atLeast(baths, c.minBaths, 'bathrooms'));
  add('parking', 'Covered parking', !known(h.coveredParking) ? ['VERIFY', `Covered parking not confirmed — needs room for ${c.minCovered} vehicles`]
    : h.coveredParking >= c.minCovered ? ['MEETS', `${h.coveredParking} covered spaces`]
      : ['FAILS', `Only ${h.coveredParking} covered space${h.coveredParking === 1 ? '' : 's'}; needs ${c.minCovered}`]);
  add('yard', 'Usable yard', !known(h.usableYardAcres)
    ? ['VERIFY', known(h.lotAcres) ? `Recorded lot is ${h.lotAcres} acres, but usable yard size is not confirmed` : 'Yard size not entered yet']
    : h.usableYardAcres >= c.bonusYardAcres ? ['MEETS', `${h.usableYardAcres} usable acres — ${c.bonusYardAcres}+ bonus`]
      : h.usableYardAcres >= c.preferYardAcres ? ['MEETS', `${h.usableYardAcres} usable acres (prefers ${c.preferYardAcres}+)`]
        : ['FAILS', `${h.usableYardAcres} usable acres is under the ${c.preferYardAcres} preference`], true);
  const split = /split|bi-?level/i.test(h.style ?? ''); const hasBasement = /full|partial|walk/i.test(h.basement ?? '');
  add('layout', 'Split-level or basement', split ? ['MEETS', `${h.style} layout`] : hasBasement ? ['MEETS', `${h.basement} basement`]
    : h.style && h.basement ? ['FAILS', `${h.style} with ${h.basement.toLowerCase()} foundation`] : ['VERIFY', 'Style or basement type not entered yet'], true);

  const required = checks.filter((k) => !k.preference);
  const yard = checks.find((k) => k.key === 'yard')!;
  const overall: ReqStatus = required.some((k) => k.status === 'FAILS') ? 'FAILS'
    : required.some((k) => k.status === 'VERIFY') || yard.status === 'VERIFY' ? 'VERIFY' : 'MEETS';
  let preference = 0;
  if (known(h.sqft) && h.sqft >= c.preferSqft) preference += 1;
  if (known(h.usableYardAcres) && h.usableYardAcres >= c.preferYardAcres) preference += h.usableYardAcres >= c.bonusYardAcres ? 2 : 1;
  if (checks.find((k) => k.key === 'layout')!.status === 'MEETS') preference += 1;
  return { checks, overall, preference };
}

const RANK: Record<ReqStatus, number> = { MEETS: 0, VERIFY: 1, FAILS: 2 };
/** Confirmed matches first, then homes that need verification, then homes that fall short. */
export function rankHomes<T extends FinderHome>(homes: T[], c: FinderCriteria) {
  return homes.map((home) => ({ home, result: evaluateHome(home, c) })).sort((a, b) =>
    RANK[a.result.overall] - RANK[b.result.overall] || b.result.preference - a.result.preference
    || (a.home.askingPrice ?? Infinity) - (b.home.askingPrice ?? Infinity));
}

// ---------- Payment ----------
export interface PaymentScenario {
  id: string; name: string;
  price?: Num; down?: Num; ratePct?: Num; termYears?: Num; annualTax?: Num; annualInsurance?: Num;
  monthlyMi?: Num; financedUpfrontMi?: Num; hoa?: Num;
  closingCosts?: Num; prepaids?: Num; sellerCredits?: Num; earnestPaid?: Num;
}
export type PaymentVerdict = 'WITHIN_PREFERRED' | 'WITHIN_MAX' | 'ABOVE_MAX';
export const VERDICT_LABEL: Record<PaymentVerdict, string> = {
  WITHIN_PREFERRED: 'Within Preferred Budget', WITHIN_MAX: 'Above Preferred Budget but Within Maximum', ABOVE_MAX: 'Above Maximum',
};
export function paymentVerdict(total: number, preferred: number, max: number): PaymentVerdict {
  return cents(total) <= cents(preferred) ? 'WITHIN_PREFERRED' : cents(total) <= cents(max) ? 'WITHIN_MAX' : 'ABOVE_MAX';
}
function missingOf(s: object, fields: [string, string][]) { return fields.filter(([k]) => !known((s as any)[k])).map(([, l]) => l); }

export function monthlyPayment(s: PaymentScenario, c: Pick<FinderCriteria, 'preferredPayment' | 'maxPayment'>) {
  const missing = missingOf(s, [['price', 'Purchase price'], ['down', 'Down payment'], ['ratePct', 'Interest rate'], ['termYears', 'Loan term'],
    ['annualTax', 'Annual property taxes'], ['annualInsurance', 'Homeowners insurance'], ['monthlyMi', 'Monthly mortgage insurance'], ['hoa', 'HOA dues']]);
  const loanKnown = known(s.price) && known(s.down) && known(s.ratePct) && known(s.termYears) && s.termYears > 0;
  const loan = loanKnown ? Math.max(0, s.price! - s.down!) + (known(s.financedUpfrontMi) ? s.financedUpfrontMi : 0) : null;
  let pi: number | null = null;
  if (loan !== null) { const i = s.ratePct! / 1200; const n = s.termYears! * 12; pi = r2(i === 0 ? loan / n : (loan * i) / (1 - Math.pow(1 + i, -n))); }
  const parts = { pi, tax: known(s.annualTax) ? r2(s.annualTax / 12) : null, insurance: known(s.annualInsurance) ? r2(s.annualInsurance / 12) : null,
    mi: known(s.monthlyMi) ? s.monthlyMi : null, hoa: known(s.hoa) ? s.hoa : null };
  const total = r2(Object.values(parts).reduce<number>((a, v) => a + (v ?? 0), 0));
  const capped = r2(total - (parts.tax ?? 0)); // household limits cover loan and insurance, not property tax
  const complete = missing.length === 0;
  return { loan, parts, total, capped, complete, missing, verdict: pi === null ? null : paymentVerdict(capped, c.preferredPayment, c.maxPayment),
    vsPreferred: r2(capped - c.preferredPayment), vsMax: r2(capped - c.maxPayment) };
}

export function finderCashToClose(s: PaymentScenario) {
  const missing = missingOf(s, [['down', 'Down payment'], ['closingCosts', 'Closing costs'], ['prepaids', 'Prepaids'], ['sellerCredits', 'Seller credits'], ['earnestPaid', 'Earnest money already paid']]);
  const n = (v: Num) => (known(v) ? v : 0);
  return { total: r2(n(s.down) + n(s.closingCosts) + n(s.prepaids) - n(s.sellerCredits) - n(s.earnestPaid)), complete: missing.length === 0, missing };
}

// ---------- Comparable sales ----------
export interface Comp {
  id: string; kind: 'sold' | 'active'; address?: string; price?: Num; saleDate?: string | null; distance?: Num; sqft?: Num;
  beds?: Num; baths?: Num; parking?: Num; lotAcres?: Num; condition?: string | null; source?: string | null;
  verified?: boolean; included?: boolean; afterRepair?: boolean; retrievedOn?: string | null;
}
export const pricePerSqft = (c: Pick<Comp, 'price' | 'sqft'>) => (known(c.price) && known(c.sqft) && c.sqft > 0 ? r2(c.price / c.sqft) : null);
export const MIN_COMPS = 3;
/** Value indicated by the selected closed sales only; active listings never count. */
export function compEstimate(comps: Comp[], subjectSqft: Num, afterRepair = false) {
  const used = comps.filter((c) => c.kind === 'sold' && c.included && !!c.afterRepair === afterRepair && pricePerSqft(c) !== null);
  const ppsf = used.map((c) => pricePerSqft(c)!).sort((a, b) => a - b);
  const avg = ppsf.length ? r2(ppsf.reduce((a, b) => a + b, 0) / ppsf.length) : null;
  const value = (v: number | null) => (v !== null && known(subjectSqft) ? Math.round(v * subjectSqft) : null);
  return { count: used.length, unverified: used.filter((c) => !c.verified).length, avgPpsf: avg, low: value(ppsf[0] ?? null), mid: value(avg), high: value(ppsf[ppsf.length - 1] ?? null),
    needsMoreEvidence: used.length < MIN_COMPS };
}

// ---------- After-repair scenario ----------
export interface Renovation { items: { id: string; name: string; cost?: Num }[]; contingency?: Num; arvLow?: Num; arvHigh?: Num }
export function renovationSummary(r: Renovation, purchasePrice: Num) {
  const unpriced = r.items.filter((i) => !known(i.cost)).map((i) => i.name || 'Unnamed item');
  const repairs = r2(r.items.reduce((a, i) => a + (known(i.cost) ? i.cost : 0), 0));
  const complete = known(purchasePrice) && unpriced.length === 0 && known(r.contingency);
  const investment = known(purchasePrice) ? r2(purchasePrice + repairs + (known(r.contingency) ? r.contingency : 0)) : null;
  const diff = (v: Num) => (investment !== null && known(v) ? r2(v - investment) : null);
  return { repairs, unpriced, complete, investment, diffLow: diff(r.arvLow), diffHigh: diff(r.arvHigh) };
}

// ---------- Listing identity (dedupe matches / one alert per price drop) ----------
export const listingKey = (address?: string | null) => (address ?? '').toLowerCase().replace(/\b(avenue|ave)\b/g, 'ave').replace(/\b(street|st)\b/g, 'st').replace(/[^a-z0-9]/g, '');
export const priceDropKey = (address: string, newPrice: number) => `${listingKey(address)}@${cents(newPrice)}`;
