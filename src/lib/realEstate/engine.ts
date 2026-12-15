// Real Estate & Home Equity: pure, tested money math. Amounts are rounded to cents at every step.
export const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
export const addMonths = (ym: string, k: number) => {
  const [y, m] = ym.split('-').map(Number); const t = y * 12 + (m - 1) + k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
export const monthDiff = (a: string, b: string) => { const [ay, am] = a.split('-').map(Number); const [by, bm] = b.split('-').map(Number); return (by - ay) * 12 + (bm - am); };

export type PropertyStatus = 'Pending Closing' | 'Owned' | 'Archived';
export interface Valuation { id: string; date: string; value: number; verified: boolean; source?: string; note?: string }
export interface Property {
  id: string; name?: string; address?: string; photo?: { path: string; name: string } | null;
  type?: string | null; use?: string | null; status: PropertyStatus;
  purchasePrice?: number | null; marketValue?: number | null; valueVerified?: boolean;
  purchaseDate?: string; closingDate?: string; yearBuilt?: number | null; sqft?: number | null; beds?: number | null; baths?: number | null; garage?: string;
  downPayment?: number | null; sellerCredits?: number | null; earnestMoney?: number | null;
  lender?: string; titleCompany?: string; loanType?: string | null;
  originalBalance?: number | null; currentBalance?: number | null; rate?: number | null; rateType?: string | null; termYears?: number | null; firstPaymentDate?: string;
  annualTax?: number | null; monthlyInsurance?: number | null; monthlyMI?: number | null; monthlyHoa?: number | null; monthlyMaintenance?: number | null;
  appreciationPct?: number | null; helocBalance?: number | null; otherLiens?: number | null;
  valuations?: Valuation[];
}

export function monthlyPI(balance: number, ratePct: number, months: number) {
  if (balance <= 0 || months <= 0) return 0;
  const r = ratePct / 1200;
  return cents(r === 0 ? balance / months : (balance * r) / (1 - Math.pow(1 + r, -months)));
}

export interface AmortRow { n: number; month: string; interest: number; principal: number; extra: number; balance: number }
/** Month-by-month schedule. Only principal and extra principal reduce the balance; interest is an expense. */
export function amortize(o: { balance: number; ratePct: number; termMonths: number; start: string; extra?: (n: number, year: number, month: string) => number }) {
  const r = o.ratePct / 1200; const payment = monthlyPI(o.balance, o.ratePct, o.termMonths);
  const rows: AmortRow[] = []; let b = cents(o.balance); let totalInterest = 0; let totalExtra = 0;
  for (let n = 1; b > 0.004 && n <= o.termMonths; n++) {
    const month = addMonths(o.start, n - 1);
    const interest = cents(b * r);
    const principal = n === o.termMonths ? b : Math.min(b, cents(payment - interest));
    const extra = Math.min(cents(b - principal), Math.max(0, cents(o.extra?.(n, Math.ceil(n / 12), month) ?? 0)));
    b = cents(b - principal - extra); totalInterest = cents(totalInterest + interest); totalExtra = cents(totalExtra + extra);
    rows.push({ n, month, interest, principal, extra, balance: b });
  }
  return { payment, rows, totalInterest, totalExtra, months: rows.length, payoffMonth: rows.length ? rows[rows.length - 1].month : o.start };
}
export function annualView(rows: AmortRow[]) {
  const out: { year: number; interest: number; principal: number; extra: number; balance: number }[] = [];
  for (const r of rows) {
    const y = Math.ceil(r.n / 12); const a = out[y - 1] ?? (out[y - 1] = { year: y, interest: 0, principal: 0, extra: 0, balance: 0 });
    a.interest = cents(a.interest + r.interest); a.principal = cents(a.principal + r.principal); a.extra = cents(a.extra + r.extra); a.balance = r.balance;
  }
  return out;
}

export function housingPayment(p: Property) {
  const pi = monthlyPI(num(p.originalBalance), num(p.rate), num(p.termYears) * 12);
  const tax = cents(num(p.annualTax) / 12); const insurance = num(p.monthlyInsurance); const mi = num(p.monthlyMI); const hoa = num(p.monthlyHoa);
  return { pi, tax, insurance, mi, hoa, total: cents(pi + tax + insurance + mi + hoa), afterPayoff: cents(tax + insurance + hoa) };
}

export function equity(p: Property) {
  const value = num(p.marketValue); const mortgage = num(p.currentBalance ?? p.originalBalance); const secured = cents(mortgage + num(p.helocBalance) + num(p.otherLiens));
  const eq = cents(value - secured);
  return { value, mortgage, secured, equity: eq, equityPct: value > 0 ? cents((eq / value) * 100) : null, ltv: value > 0 ? cents((mortgage / value) * 100) : null, cltv: value > 0 ? cents((secured / value) * 100) : null };
}

/** Records every valuation, but an unverified estimate never replaces a verified value. */
export function applyValuation(p: Property, v: Valuation): { property: Property; applied: boolean } {
  const valuations = [...(p.valuations ?? []), v];
  if (p.valueVerified && !v.verified) return { property: { ...p, valuations }, applied: false };
  return { property: { ...p, valuations, marketValue: v.value, valueVerified: v.verified }, applied: true };
}

/** Actual net worth counts only closed (Owned) homes; pending homes appear only in the projected view. */
export function netWorth(o: { assets: number; liabilities: number; properties: Property[]; pendingCashOut?: number }) {
  const add = (list: Property[]) => list.reduce((s, p) => { const e = equity(p); return { a: cents(s.a + e.value), l: cents(s.l + e.secured) }; }, { a: 0, l: 0 });
  const owned = add(o.properties.filter((p) => p.status === 'Owned')); const pending = add(o.properties.filter((p) => p.status === 'Pending Closing'));
  const actual = { assets: cents(o.assets + owned.a), liabilities: cents(o.liabilities + owned.l), netWorth: 0 };
  actual.netWorth = cents(actual.assets - actual.liabilities);
  const projected = { assets: cents(actual.assets + pending.a - num(o.pendingCashOut)), liabilities: cents(actual.liabilities + pending.l), netWorth: 0 };
  projected.netWorth = cents(projected.assets - projected.liabilities);
  return { actual, projected };
}

// ---- Closing ----
export interface Closing { closingCosts?: number | null; prepaids?: number | null; escrowDeposit?: number | null; lenderCredit?: number | null; fromSavings?: number | null; retirementLoan?: number | null; financedMI?: number | null; confirmedOn?: string | null }
/** Loan proceeds and seller credits are never income; earnest money is credited once, not deducted again. */
export function closingSummary(p: Property, c: Closing) {
  const down = num(p.downPayment); const earnest = num(p.earnestMoney); const charges = cents(num(c.closingCosts) + num(c.prepaids) + num(c.escrowDeposit));
  const sellerCreditUsed = Math.min(num(p.sellerCredits), charges); const unusedSellerCredit = cents(num(p.sellerCredits) - sellerCreditUsed);
  const cashToClose = cents(down + charges - sellerCreditUsed - num(c.lenderCredit) - earnest);
  const funded = cents(num(c.fromSavings) + num(c.retirementLoan)); const loan = num(p.originalBalance);
  const assetsChange = cents(num(p.marketValue ?? p.purchasePrice) + num(c.escrowDeposit) + num(c.prepaids) - earnest - num(c.fromSavings));
  const liabilitiesChange = cents(loan + num(c.retirementLoan));
  return {
    down, earnest, charges, sellerCreditUsed, unusedSellerCredit, cashToClose, funded, gap: cents(cashToClose - funded),
    cashChange: cents(-num(c.fromSavings)), assetsChange, liabilitiesChange, netWorthChange: cents(assetsChange - liabilitiesChange), incomeRecognized: 0,
  };
}

// ---- Payoff plans ----
export interface PlanDef {
  key: string; label: string; note?: string;
  /** Extra lump payments per loan year; the last entry repeats. unit PAYMENTS = full monthly housing payment each. */
  lumps: { count: number; amount: number; unit: 'DOLLARS' | 'PAYMENTS' }[];
  monthlyExtra: number;
  redirects: { label: string; amount: number; from: string }[];
}
export const DEFAULT_PLANS: PlanDef[] = [
  { key: 'traditional', label: 'Traditional', note: 'Standard schedule, no extra principal.', lumps: [], monthlyExtra: 0, redirects: [] },
  { key: 'conservative', label: 'Conservative', note: 'Graduated extra payments, then six extra full payments a year.', lumps: [{ count: 2, amount: 1500, unit: 'DOLLARS' }, { count: 4, amount: 1500, unit: 'DOLLARS' }, { count: 6, amount: 1500, unit: 'DOLLARS' }, { count: 6, amount: 1, unit: 'PAYMENTS' }], monthlyExtra: 0, redirects: [] },
  { key: 'moderate', label: 'Moderate', note: 'Conservative plus monthly surplus and freed-up debt payments.', lumps: [{ count: 2, amount: 1500, unit: 'DOLLARS' }, { count: 4, amount: 1500, unit: 'DOLLARS' }, { count: 6, amount: 1500, unit: 'DOLLARS' }, { count: 6, amount: 1, unit: 'PAYMENTS' }], monthlyExtra: 0, redirects: [] },
  { key: 'aggressive', label: 'Aggressive', note: 'Nine extra full payments a year from year four, plus surplus, business income and freed-up payments.', lumps: [{ count: 2, amount: 1500, unit: 'DOLLARS' }, { count: 4, amount: 1500, unit: 'DOLLARS' }, { count: 6, amount: 1500, unit: 'DOLLARS' }, { count: 9, amount: 1, unit: 'PAYMENTS' }], monthlyExtra: 0, redirects: [] },
];
const lumpMonths = (count: number) => new Set(Array.from({ length: Math.min(12, Math.max(0, count)) }, (_, i) => Math.round((12 * (i + 1)) / Math.min(12, count))));
export function planExtra(plan: PlanDef, fullPayment: number) {
  return (n: number, year: number, month: string) => {
    let x = num(plan.monthlyExtra);
    const l = plan.lumps.length ? plan.lumps[Math.min(year - 1, plan.lumps.length - 1)] : null;
    if (l && lumpMonths(l.count).has(((n - 1) % 12) + 1)) x += l.unit === 'PAYMENTS' ? l.amount * fullPayment : l.amount;
    for (const r of plan.redirects) if (r.from && month >= r.from) x += num(r.amount);
    return cents(x);
  };
}
export const ageAt = (birthDate: string | undefined, month: string) => {
  if (!birthDate) return null; const [by, bm] = birthDate.split('-').map(Number); const [y, m] = month.split('-').map(Number);
  return y - by - (m < bm ? 1 : 0);
};
export function runPlan(p: Property, plan: PlanDef, ctx: { budgetSurplus: number; birthDate?: string; start?: string }) {
  const h = housingPayment(p); const start = (p.firstPaymentDate || ctx.start || '2027-03').slice(0, 7); const term = num(p.termYears) * 12;
  const base = amortize({ balance: num(p.originalBalance), ratePct: num(p.rate), termMonths: term, start });
  const a = amortize({ balance: num(p.originalBalance), ratePct: num(p.rate), termMonths: term, start, extra: planExtra(plan, h.total) });
  const years = annualView(a.rows); const steady = years[Math.min(3, years.length - 1)]?.extra ?? 0;
  const monthlyEquivalent = cents(steady / 12); const remainingSurplus = cents(ctx.budgetSurplus - monthlyEquivalent);
  return {
    key: plan.key, label: plan.label, payment: h.pi, fullPayment: h.total, year1Extra: years[0]?.extra ?? 0, annualExtra: steady, monthlyEquivalent,
    housingCommitment: cents(h.total + monthlyEquivalent), remainingSurplus, additionalIncomeRequired: Math.max(0, cents(-remainingSurplus)),
    yearEnd: years.map((y) => ({ year: y.year, balance: y.balance })), months: a.months, payoffMonth: a.payoffMonth, totalInterest: a.totalInterest,
    interestSaved: cents(base.totalInterest - a.totalInterest), monthsSaved: base.months - a.months, ageAtPayoff: ageAt(ctx.birthDate, a.payoffMonth), rows: a.rows,
  };
}
/** Level extra principal each month needed to be mortgage-free in `years`. */
export function extraForTarget(balance: number, ratePct: number, termMonths: number, years: number) {
  return Math.max(0, cents(monthlyPI(balance, ratePct, years * 12) - monthlyPI(balance, ratePct, termMonths)));
}

// ---- HELOC and refinancing ----
/** Moving HELOC money onto the mortgage swaps one debt for another: total debt and net worth do not change. */
export function helocTransfer(o: { mortgage: number; heloc: number; amount: number; value: number; maxCltvPct: number }) {
  const line = Math.max(0, cents((o.value * o.maxCltvPct) / 100 - o.mortgage - o.heloc));
  const applied = Math.max(0, Math.min(o.amount, o.mortgage, line));
  const mortgage = cents(o.mortgage - applied); const heloc = cents(o.heloc + applied);
  return { applied, availableLine: line, mortgage, heloc, totalBefore: cents(o.mortgage + o.heloc), totalAfter: cents(mortgage + heloc), netWorthChange: 0 };
}
export interface DebtOption {
  key: string; label: string; balance: number; ratePct: number; termMonths: number; fees?: number; monthlyMI?: number; capacity: number;
  heloc?: { advance: number; introRatePct: number; introMonths: number; postRatePct: number; annualFee?: number; originationFee?: number; earlyTermFee?: number };
}
export function simulateOption(o: DebtOption) {
  const adv = Math.min(num(o.heloc?.advance), o.balance); let mb = cents(o.balance - adv); let hb = cents(adv);
  const pay = monthlyPI(o.balance, o.ratePct, o.termMonths); const r = o.ratePct / 1200;
  let mi = 0, hi = 0, miPaid = 0, n = 0, helocMonths = 0;
  while ((mb > 0.004 || hb > 0.004) && n < 720) {
    n++;
    const mInt = cents(mb * r); const hRate = o.heloc ? (n <= o.heloc.introMonths ? o.heloc.introRatePct : o.heloc.postRatePct) / 1200 : 0; const hInt = cents(hb * hRate);
    const budget = Math.max(num(o.capacity), (mb > 0 ? pay : 0) + hInt);
    let left = budget; mi = cents(mi + mInt); hi = cents(hi + hInt);
    if (mb > 0) { const princ = Math.min(mb, Math.max(0, cents(pay - mInt))); mb = cents(mb - princ); left = cents(left - mInt - princ); miPaid = cents(miPaid + num(o.monthlyMI)); }
    if (hb > 0) { helocMonths = n; left = cents(left - hInt); const princ = Math.min(hb, Math.max(0, left)); hb = cents(hb - princ); left = cents(left - princ); }
    if (left > 0 && mb > 0) mb = cents(mb - Math.min(mb, left));
  }
  const fees = cents(num(o.fees) + num(o.heloc?.originationFee) + num(o.heloc?.annualFee) * Math.ceil(helocMonths / 12));
  return { months: n, mortgageInterest: mi, helocInterest: hi, totalInterest: cents(mi + hi), fees, miPaid, totalCost: cents(mi + hi + fees + miPaid), startingDebt: cents(o.balance), paidOff: mb <= 0.004 && hb <= 0.004 };
}

// ---- Rules, redirection, retirement loan ----
/** Splits extra income in cents so the parts always add back to the amount; no dollar is assigned twice. */
export function splitWindfall(amount: number, mortgagePct: number, projectPct = 0) {
  const total = Math.round(Math.max(0, amount) * 100); const project = Math.round((total * Math.min(100, Math.max(0, projectPct))) / 100);
  const rest = total - project; const mortgage = Math.round((rest * Math.min(100, Math.max(0, mortgagePct))) / 100);
  return { mortgage: mortgage / 100, investments: (rest - mortgage) / 100, project: project / 100 };
}
export type DebtStatus = 'Active' | 'Forgiveness pending' | 'Paid off (confirmed)' | 'Forgiven (confirmed)';
export interface PlanDebt { id: string; label: string; kind?: string; balance?: number | null; rate?: number | null; payment?: number | null; status: DebtStatus; expectedEnd?: string; redirectTo?: string | null; strategy?: string }
export const debtEnded = (d: PlanDebt) => d.status === 'Paid off (confirmed)' || d.status === 'Forgiven (confirmed)';
/** A payment is freed only when its debt has actually ended; a pending forgiveness keeps the liability on the books. */
export function redirections(debts: PlanDebt[]) {
  const confirmed = debts.filter(debtEnded); const projected = debts.filter((d) => !debtEnded(d));
  const sum = (l: PlanDebt[]) => cents(l.reduce((s, d) => s + num(d.payment), 0));
  return { confirmed, projected, confirmedMonthly: sum(confirmed), projectedMonthly: sum(projected), liabilities: cents(projected.reduce((s, d) => s + num(d.balance), 0)) };
}
/** If the account balance already includes the loan receivable, count the loan as a liability; if not, counting it again would double-deduct. */
export function retirementLoanTreatment(accountBalance: number, loanBalance: number, balanceIncludesLoan: boolean) {
  return { assets: cents(accountBalance), liability: balanceIncludesLoan ? cents(loanBalance) : 0, netWorth: cents(accountBalance - (balanceIncludesLoan ? loanBalance : 0)) };
}
/** Self-paid interest goes back into the account but is not an investment return. */
export function retirementLoanPayment(balance: number, ratePct: number, payment: number, fee = 0) {
  const interest = Math.min(cents((balance * ratePct) / 1200), Math.max(0, payment - fee)); const principal = Math.min(balance, cents(payment - fee - interest));
  return { principalRestored: principal, selfPaidInterest: interest, adminFee: fee, investmentReturn: 0 };
}

// ---- Budget and sweep ----
export interface BudgetLine { id: string; label: string; amount?: number | null; bucket?: string | null; from?: string; to?: string; needsApproval?: boolean; approved?: boolean }
export const lineActive = (l: BudgetLine, month: string) => (!l.from || month >= l.from) && (!l.to || month <= l.to) && (!l.needsApproval || !!l.approved);
/** Estimate only: applies the yearly raise every July after the month the net pay was confirmed. */
export function netIncomeFor(month: string, base: number, baseMonth: string, raisePct: number) {
  let raises = 0; for (let m = addMonths(baseMonth, 1); m <= month; m = addMonths(m, 1)) if (m.endsWith('-07')) raises++;
  return cents(base * Math.pow(1 + raisePct / 100, raises));
}
export function homeBudget(lines: BudgetLine[], netIncome: number, month: string) {
  const active = lines.filter((l) => lineActive(l, month)); const total = cents(active.reduce((s, l) => s + num(l.amount), 0));
  const byBucket: Record<string, number> = {}; for (const l of active) byBucket[l.bucket || 'Unassigned'] = cents((byBucket[l.bucket || 'Unassigned'] ?? 0) + num(l.amount));
  return { active, total, surplus: cents(netIncome - total), byBucket };
}
/** Suggests where month-end surplus could go. It never moves money; over-asks are scaled down to what is safely available. */
export function sweepPlan(surplus: number, cushion: number, asks: { target: string; amount: number }[]) {
  const available = Math.max(0, cents(surplus - cushion)); const asked = cents(asks.reduce((s, a) => s + Math.max(0, num(a.amount)), 0));
  if (asked <= available) return { available, asked, ok: true, warning: null as string | null, adjusted: asks.map((a) => ({ ...a, amount: Math.max(0, num(a.amount)) })), unassigned: cents(available - asked) };
  let left = Math.round(available * 100);
  const adjusted = asks.map((a, i) => { const c = i === asks.length - 1 ? left : Math.min(left, Math.floor((Math.max(0, num(a.amount)) / asked) * available * 100)); left -= c; return { ...a, amount: c / 100 }; });
  return { available, asked, ok: false, warning: `These amounts are ${cents(asked - available).toFixed(2)} more than you can send after keeping your cash cushion.`, adjusted, unassigned: 0 };
}

// ---- Home projects ----
export interface HomeProject { id: string; name?: string; target?: string; budget?: number | null; saved?: number | null; spent?: number | null; fundingSource?: string; status?: string | null; notes?: string; files?: { path: string; name: string; kind: string }[] }
export function projectFunding(p: HomeProject) {
  const budget = num(p.budget); const funded = cents(num(p.saved) + num(p.spent));
  return { remaining: Math.max(0, cents(budget - funded)), pct: budget > 0 ? Math.min(100, Math.round((funded / budget) * 100)) : 0, cashReduction: num(p.spent), valueIncrease: 0 };
}

// ---- Long-range projection (illustration, not a forecast) ----
export interface ProjectionInput { retirement: number; retirementMonthly: number; liquid: number; liquidMonthly: number; returnPct: number; appreciationPct: number; years: number; otherDebts: PlanDebt[]; birthDate?: string; startYear: number }
export function projectWealth(p: Property, rows: AmortRow[], i: ProjectionInput) {
  const h = housingPayment(p); const start = rows[0]?.month ?? `${i.startYear}-01`; const byMonth = new Map(rows.map((r) => [r.month, r.balance]));
  const payoff = rows.length ? rows[rows.length - 1].month : start; const closing = (p.closingDate || start).slice(0, 7);
  let ret = i.retirement, liq = i.liquid, value = num(p.marketValue); const debts = i.otherDebts.filter((d) => !debtEnded(d)).map((d) => ({ b: num(d.balance), r: num(d.rate) / 1200, pay: num(d.payment), end: d.expectedEnd }));
  const out: { year: number; age: number | null; homeValue: number; mortgage: number; equity: number; retirement: number; liquid: number; liabilities: number; assets: number; netWorth: number; investable: number }[] = [];
  const mr = i.returnPct / 1200; const ar = i.appreciationPct / 1200;
  for (let y = 0; y < i.years; y++) {
    let month = '';
    for (let m = 0; m < 12; m++) {
      month = `${i.startYear + y}-${String(m + 1).padStart(2, '0')}`;
      ret = ret * (1 + mr) + i.retirementMonthly; liq = liq * (1 + mr) + i.liquidMonthly + (month > payoff ? h.pi + h.mi : 0);
      if (month > closing) value *= 1 + ar;
      for (const d of debts) { if (d.b <= 0) continue; if (d.end && month > d.end) { d.b = 0; continue; } d.b = Math.max(0, d.b * (1 + d.r) - d.pay); }
    }
    const owned = month >= closing; const mortgage = !owned ? 0 : month > payoff ? 0 : byMonth.get(month) ?? num(p.originalBalance);
    const homeValue = owned ? cents(value) : 0; const other = cents(debts.reduce((s, d) => s + d.b, 0));
    const assets = cents(ret + liq + homeValue); const liabilities = cents(mortgage + other);
    out.push({ year: i.startYear + y, age: ageAt(i.birthDate, month), homeValue, mortgage, equity: cents(homeValue - mortgage), retirement: cents(ret), liquid: cents(liq), liabilities, assets, netWorth: cents(assets - liabilities), investable: cents(ret + liq - other) });
  }
  return out;
}

// ---- Saved state ----
export interface Reminder { id: string; label?: string; date?: string; repeat?: string | null; on?: boolean | null }
export interface WindfallRule { id: string; source?: string; mortgagePct?: number | null; projectPct?: number | null; annualEstimate?: number | null; note?: string }
export interface REState {
  properties: Property[]; closing: Record<string, Closing>; plans: PlanDef[]; debts: PlanDebt[]; rules: WindfallRule[];
  budget: { netIncome: number | null; baseMonth: string; raisePct: number; viewMonth: string; lines: BudgetLine[] };
  sweep: { cushion: number; asks: { target: string; amount: number }[] };
  refi: { appraisal: number | null; maxCltvPct: number; capacity: number | null; reviewYear: string; refiRatePct: number; refiFees: number; altRatePct: number; helocAdvance: number; helocIntroPct: number; helocIntroMonths: number; helocPostPct: number; helocAnnualFee: number; helocOrigination: number; promoEnds: string };
  projects: HomeProject[]; reminders: Reminder[];
  projection: { retirement: number; retirementMonthly: number; liquid: number; liquidMonthly: number; cash: number; returnPct: number; appreciationPct: number; years: number };
  retirementLoanInBalance: boolean | null; birthDate: string;
}
export const EMPTY_STATE: REState = {
  properties: [], closing: {}, plans: DEFAULT_PLANS, debts: [], rules: [],
  budget: { netIncome: null, baseMonth: '', raisePct: 3, viewMonth: '', lines: [] },
  sweep: { cushion: 500, asks: [] },
  refi: { appraisal: null, maxCltvPct: 85, capacity: null, reviewYear: '', refiRatePct: 5, refiFees: 0, altRatePct: 5.5, helocAdvance: 0, helocIntroPct: 2.99, helocIntroMonths: 12, helocPostPct: 8.5, helocAnnualFee: 0, helocOrigination: 0, promoEnds: '' },
  projects: [], reminders: [],
  projection: { retirement: 0, retirementMonthly: 0, liquid: 0, liquidMonthly: 0, cash: 0, returnPct: 6, appreciationPct: 3, years: 30 },
  retirementLoanInBalance: null, birthDate: '',
};
