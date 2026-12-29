// Pure, tested math for the Home Purchase Command Center.
// Unknown inputs are null — never treated as zero.

export type Num = number | null | undefined;
export const known = (v: Num): v is number => typeof v === 'number' && Number.isFinite(v);
const r2 = (n: number) => Math.round(n * 100) / 100;

export interface MortgageInput {
  price: number;
  downPct: number;            // e.g. 3.5
  ratePct: number;            // e.g. 7
  termYears: number;
  upfrontMiPct: number;       // FHA UFMIP 1.75 (financed)
  annualMiPct: number;        // FHA MIP 0.55
  annualTax: number;
  monthlyInsurance: number;
  monthlyFlood?: number;
  monthlyHoa?: number;
  monthlySpecial?: number;
  grossMonthlyIncome?: number;
  otherMonthlyDebt?: number;
  ceiling?: number;
}

export function monthlyPI(principal: number, ratePct: number, termYears: number) {
  const n = termYears * 12;
  const i = ratePct / 100 / 12;
  if (principal <= 0) return 0;
  if (i === 0) return principal / n;
  return (principal * i) / (1 - Math.pow(1 + i, -n));
}

export function calcMortgage(m: MortgageInput) {
  const down = r2(m.price * (m.downPct / 100));
  const baseLoan = r2(m.price - down);
  const upfrontFee = r2(baseLoan * (m.upfrontMiPct / 100));
  const totalLoan = r2(baseLoan + upfrontFee);
  const pi = r2(monthlyPI(totalLoan, m.ratePct, m.termYears));
  const tax = r2(m.annualTax / 12);
  const mi = r2((baseLoan * (m.annualMiPct / 100)) / 12);
  const other = (m.monthlyFlood ?? 0) + (m.monthlyHoa ?? 0) + (m.monthlySpecial ?? 0);
  const housing = r2(pi + tax + m.monthlyInsurance + mi + other);
  const totalInterest = r2(pi * m.termYears * 12 - totalLoan);
  const gross = m.grossMonthlyIncome ?? 0;
  return {
    down, baseLoan, upfrontFee, totalLoan, pi, tax, insurance: m.monthlyInsurance, mi, other, housing, totalInterest,
    ltv: m.price > 0 ? r2((baseLoan / m.price) * 100) : 0,
    frontEnd: gross > 0 ? r2((housing / gross) * 100) : null,
    backEnd: gross > 0 ? r2(((housing + (m.otherMonthlyDebt ?? 0)) / gross) * 100) : null,
    headroom: known(m.ceiling) ? r2(m.ceiling - housing) : null,
  };
}

export function amortization(principal: number, ratePct: number, termYears: number) {
  const pmt = monthlyPI(principal, ratePct, termYears);
  const i = ratePct / 100 / 12;
  let bal = principal;
  const years: { year: number; interest: number; principal: number; balance: number }[] = [];
  for (let y = 1; y <= termYears; y++) {
    let int = 0, pr = 0;
    for (let k = 0; k < 12; k++) {
      const ii = bal * i; const pp = Math.min(pmt - ii, bal);
      int += ii; pr += pp; bal -= pp;
    }
    years.push({ year: y, interest: r2(int), principal: r2(pr), balance: r2(Math.max(bal, 0)) });
  }
  return years;
}

/** Highest price whose total monthly housing payment stays at or under `ceiling`. Tax scales with price via taxRatePct. */
export function maxAffordablePrice(base: Omit<MortgageInput, 'price' | 'annualTax'> & { taxRatePct: number }, ceiling: number) {
  let lo = 0, hi = 2_000_000;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    const h = calcMortgage({ ...base, price: mid, annualTax: mid * base.taxRatePct / 100 }).housing;
    if (h <= ceiling) lo = mid; else hi = mid;
  }
  return Math.floor(lo / 100) * 100;
}

export function paymentBand(payment: number, preferred: number, ceiling: number): 'green' | 'amber' | 'red' {
  if (payment <= preferred) return 'green';
  if (payment <= ceiling) return 'amber';
  return 'red';
}

// ---------- Scorecard ----------
export const SCORE_CATEGORIES = [
  { key: 'affordability', label: 'Affordability', weight: 30 },
  { key: 'neighborhood', label: 'Neighborhood and resale', weight: 15 },
  { key: 'condition', label: 'Condition and repairs', weight: 20 },
  { key: 'taxes', label: 'Taxes and insurance', weight: 10 },
  { key: 'layout', label: 'Layout and home style', weight: 15 },
  { key: 'commute', label: 'Commute and access', weight: 10 },
] as const;

export function scoreProperty(scores: Record<string, Num>, weights: Record<string, number>) {
  const totalWeight = Object.values(weights).reduce((a, b) => a + b, 0);
  let points = 0, knownWeight = 0, missing = 0;
  for (const c of SCORE_CATEGORIES) {
    const s = scores[c.key]; const w = weights[c.key] ?? 0;
    if (known(s)) { points += (s * w) / 100; knownWeight += w; } else missing++;
  }
  const verified = missing === 0 && totalWeight === 100;
  const preliminary = knownWeight > 0 ? r2((points / knownWeight) * 100) : null;
  return { weightsValid: totalWeight === 100, verified, score: verified ? r2(points) : null, preliminary, missing };
}

export function interpretScore(s: number) {
  if (s >= 95) return 'Exceptional opportunity';
  if (s >= 90) return 'Excellent candidate';
  if (s >= 85) return 'Strong candidate';
  if (s >= 75) return 'Conditional candidate';
  if (s >= 65) return 'Low-priority candidate';
  return 'Walk away or archive';
}

// ---------- Gates & decision ----------
export type GateStatus = 'PASS' | 'FAIL' | 'UNKNOWN';
export const cmp = (ok: boolean | null | undefined): GateStatus => (ok === true ? 'PASS' : ok === false ? 'FAIL' : 'UNKNOWN');

export interface GateInput {
  price: Num; maxPrice: number;
  payment: Num; ceiling: number;
  coveredParking: Num;
  yardUsable: boolean | null;
  conditionOk: boolean | null;
  estimatedValue: Num;
  cashToClose: Num; availableCash: Num; emergencyTarget: number;
  titleInsuranceOk: boolean | null;
  expansionRequired: boolean; expansionOk: boolean | null;
}

export function evaluateGates(g: GateInput) {
  const gates: { key: string; label: string; status: GateStatus }[] = [
    { key: 'price', label: 'Purchase price below limit', status: known(g.price) ? cmp(g.price <= g.maxPrice) : 'UNKNOWN' },
    { key: 'payment', label: 'Mortgage at or below ceiling', status: known(g.payment) ? cmp(g.payment <= g.ceiling) : 'UNKNOWN' },
    { key: 'parking', label: 'Covered parking for 2+ vehicles', status: known(g.coveredParking) ? cmp(g.coveredParking >= 2) : 'UNKNOWN' },
    { key: 'yard', label: 'Substantial usable yard', status: cmp(g.yardUsable) },
    { key: 'condition', label: 'Acceptable structural & mechanical condition', status: cmp(g.conditionOk) },
    { key: 'valuation', label: 'Supported market valuation', status: known(g.estimatedValue) && known(g.price) ? cmp(g.estimatedValue >= g.price) : 'UNKNOWN' },
    { key: 'cash', label: 'Sufficient cash to close', status: known(g.cashToClose) && known(g.availableCash) ? cmp(g.availableCash >= g.cashToClose) : 'UNKNOWN' },
    { key: 'reserves', label: 'Emergency reserve after closing', status: known(g.cashToClose) && known(g.availableCash) ? cmp(g.availableCash - g.cashToClose >= g.emergencyTarget) : 'UNKNOWN' },
    { key: 'title', label: 'Acceptable title & insurance', status: cmp(g.titleInsuranceOk) },
  ];
  if (g.expansionRequired) gates.push({ key: 'expansion', label: 'Expansion feasible', status: cmp(g.expansionOk) });
  return gates;
}

export function decide(gates: { status: GateStatus }[], score: Num, threshold: number): 'GO' | 'HOLD' | 'WALK AWAY' {
  if (gates.some((g) => g.status === 'FAIL')) return 'WALK AWAY';
  if (gates.some((g) => g.status === 'UNKNOWN')) return 'HOLD';
  if (!known(score) || score < threshold) return 'HOLD';
  return 'GO';
}

// ---------- Offer ----------
export function maxOffer(limits: Record<string, Num>) {
  const entries = Object.entries(limits);
  const vals = entries.filter(([, v]) => known(v)) as [string, number][];
  if (vals.length === 0) return { amount: null, provisional: true, limitedBy: null };
  const [limitedBy, amount] = vals.reduce((a, b) => (b[1] < a[1] ? b : a));
  return { amount, provisional: vals.length < entries.length, limitedBy };
}

// ---------- Comps ----------
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export function compStats(comps: { price: Num; sqft: Num; adjustment?: Num }[], subjectSqft: Num) {
  const valid = comps.filter((c) => known(c.price) && known(c.sqft) && (c.sqft as number) > 0) as { price: number; sqft: number; adjustment?: Num }[];
  if (valid.length === 0) return null;
  const prices = valid.map((c) => c.price + (known(c.adjustment) ? c.adjustment : 0));
  const ppsf = valid.map((c, i) => prices[i] / c.sqft);
  const medPpsf = median(ppsf);
  const est = known(subjectSqft) ? medPpsf * subjectSqft : median(prices);
  return {
    count: valid.length,
    medianPrice: r2(median(prices)), avgPrice: r2(prices.reduce((a, b) => a + b, 0) / prices.length),
    medianPpsf: r2(medPpsf), avgPpsf: r2(ppsf.reduce((a, b) => a + b, 0) / ppsf.length),
    low: Math.round(est * 0.95), mid: Math.round(est), high: Math.round(est * 1.05),
    confidence: valid.length >= 6 ? 'High' : valid.length >= 3 ? 'Moderate' : 'Low',
  };
}

// ---------- Cash to close ----------
export interface ClosingEstimate {
  loanAmount: number; ratePct: number; prepaidDays: number;
  quotedTotal: number; quotedListedTotal: number;
  financedCosts: number; downPayment: number; deposit: number; fundsForBorrower: number;
  sellerCredits: number; otherCredits: number; appraisalPaid: number;
  items: { name: string; group: string; amount: number | null; interest?: boolean }[];
}
// Keep the document's unexplained difference visible; never manufacture a fee to balance it.
export function closingEstimate(e: ClosingEstimate) {
  const dailyInterest = e.loanAmount * e.ratePct / 100 / 365;
  const prepaidInterest = r2(dailyInterest * e.prepaidDays);
  const items = e.items.map((item) => ({ ...item, amount: item.interest ? prepaidInterest : item.amount }));
  const groups = Object.fromEntries('ABCDEFGH'.split('').map((g) => [g, r2(items.filter((i) => i.group === g).reduce((s, i) => s + (i.amount ?? 0), 0))]));
  const listedTotal = r2(Object.values(groups).reduce((s, n) => s + n, 0));
  const unexplained = r2(e.quotedTotal - e.quotedListedTotal);
  const total = r2(listedTotal + unexplained);
  const cash = r2(total - e.financedCosts + e.downPayment - e.deposit - e.fundsForBorrower - e.sellerCredits - e.otherCredits);
  return { dailyInterest: r2(dailyInterest), prepaidInterest, items, groups, listedTotal, unexplained, total, cash };
}

export type CostTiming = 'before' | 'closing' | 'post' | 'reserve';
export interface CostItem { name: string; estimated?: Num; quoted?: Num; actual?: Num; paid?: Num; timing: CostTiming; credit?: boolean; }
export const costAmount = (c: CostItem): number => (known(c.actual) ? c.actual : known(c.quoted) ? c.quoted : known(c.estimated) ? c.estimated : 0);

export function cashToClose(items: CostItem[], availableCash: number) {
  let spentBefore = 0, dueAtClosing = 0, post = 0, reserves = 0, credits = 0;
  for (const c of items) {
    const amt = costAmount(c);
    if (c.credit) { credits += amt; continue; }
    const paid = known(c.paid) ? Math.min(c.paid, amt) : 0;
    if (c.timing === 'post') post += amt;
    else if (c.timing === 'reserve') reserves += amt;
    else { spentBefore += paid; dueAtClosing += amt - paid; } // paid amounts (earnest money, appraisal) are not counted again at closing
  }
  dueAtClosing = Math.max(0, dueAtClosing - credits);
  const acquisition = spentBefore + dueAtClosing;
  const totalRequired = acquisition + post + reserves;
  return {
    spentBefore: r2(spentBefore), dueAtClosing: r2(dueAtClosing), credits: r2(credits),
    acquisition: r2(acquisition), post: r2(post), reserves: r2(reserves), totalRequired: r2(totalRequired),
    available: r2(availableCash), surplus: r2(availableCash + spentBefore - totalRequired),
  };
}

export function buydownBreakEven(cost: number, monthlySavings: number) {
  return monthlySavings > 0 ? Math.ceil(cost / monthlySavings) : null;
}
