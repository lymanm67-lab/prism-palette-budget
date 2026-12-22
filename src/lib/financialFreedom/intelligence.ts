// Financial Freedom Intelligence, Phase 4: readiness score, refinance / recast / HELOC analyzer, retirement and net-worth impact,
// review reminders and the calculators the Financial Coach is allowed to quote. Pure and tested; nothing here moves money.
import { cents, addMonths, monthDiff } from '@/lib/realEstate/engine';
import { project, requiredExtra, strategyAmount, countedStrategies, exactPayment, type Loan, type Strategy, type IncomeContext, type ProjRow } from './engine';
import { principalTiming, compareTiming, timingOptions, compareOptions, paymentFor } from './optimize';

const has = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const num = (v: unknown) => (has(v) ? v : 0);
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const monthlyRate = (annualPct: number) => Math.pow(1 + annualPct / 100, 1 / 12) - 1;

// ---- Readiness score ----
export interface ReadinessInput {
  takeHome?: number | null; surplus?: number | null; /** Average monthly extra payments planned for the first year. */ plannedExtraMonthly?: number | null;
  emergencyBalance?: number | null; minReserve?: number | null; /** Required monthly debt payments, mortgage principal and interest included. */ debtPayments?: number | null;
  payoffMonth?: string | null; retireMonth?: string | null; grossSalary?: number | null; retirementContrib?: number | null;
  employment?: string | null; otherIncomeMonthly?: number | null; raisePct?: number | null; hasOfficial?: boolean; officialShortfall?: number | null; officialMonthly?: number | null;
}
export interface ReadinessPart { label: string; max: number; /** null when the inputs it needs are not recorded. */ earned: number | null; detail: string; needs?: string }
export interface ReadinessCategory { key: string; label: string; weight: number; earned: number; scored: number; parts: ReadinessPart[] }
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const part = (label: string, max: number, ratio: number | null, detail: string, needs?: string): ReadinessPart => ({ label, max, earned: ratio == null ? null : Math.round(clamp(ratio) * max * 10) / 10, detail: ratio == null ? 'Not scored' : detail, ...(ratio == null && needs ? { needs } : {}) });
const EMPLOYMENT: Record<string, number> = { 'Full-time': 1, Retired: 5 / 6, 'Part-time': 0.5, 'Self-employed': 0.5, Other: 1 / 3 };
export const READINESS_BANDS: [number, string][] = [[80, 'Strong'], [60, 'On track'], [40, 'Building'], [0, 'Early']];
/**
 * Educational 0–100 score with visible criteria. A part whose inputs are missing is left out rather than scored as zero,
 * so unknowns lower how complete the score is, never the score itself. Not a credit score or a lending decision.
 */
export function readinessScore(i: ReadinessInput) {
  const income = has(i.takeHome) && i.takeHome > 0 ? i.takeHome : null; const surplus = has(i.surplus) ? i.surplus : null;
  const spending = income != null && surplus != null ? Math.max(1, income - surplus) : null; const planned = has(i.plannedExtraMonthly) ? i.plannedExtraMonthly : null;
  const months = spending != null && has(i.emergencyBalance) ? i.emergencyBalance / spending : null;
  const debtRatio = income != null && has(i.debtPayments) ? i.debtPayments / income : null;
  const late = i.payoffMonth && i.retireMonth ? Math.max(0, monthDiff(i.retireMonth, i.payoffMonth)) / 12 : null;
  const saveRate = has(i.grossSalary) && i.grossSalary > 0 && has(i.retirementContrib) ? (i.retirementContrib * 12) / i.grossSalary : null;
  const afford = !i.hasOfficial || !has(i.officialShortfall) ? null : i.officialShortfall <= 0 ? 1 : 1 - i.officialShortfall / Math.max(i.officialShortfall, num(i.officialMonthly));
  const groups: [string, string, ReadinessPart[]][] = [
    ['cashflow', 'Cash flow stability', [
      part('Monthly surplus as a share of take-home pay', 15, income != null && surplus != null ? surplus / income / 0.1 : null, `${income != null && surplus != null ? pct(surplus / income) : ''} of take-home is left over; full marks at 10%.`, 'Take-home pay and monthly surplus'),
      part('Planned extra payments fit inside the surplus', 10, planned == null || surplus == null ? null : planned <= 0 ? 1 : Math.max(0, surplus) / planned, planned != null && planned <= 0 ? 'No extra payments are planned beyond the surplus.' : `Surplus covers ${pct(clamp(Math.max(0, num(surplus)) / Math.max(1, num(planned))))} of the planned extra payments.`, 'Monthly surplus'),
    ]],
    ['reserves', 'Emergency reserves', [
      part('Months of spending held in reserve', 15, months == null ? null : months / 6, `${months?.toFixed(1)} months of spending saved; full marks at 6 months.`, 'Emergency savings balance, take-home pay and surplus'),
      part('Reserve at or above your own minimum', 5, has(i.emergencyBalance) && has(i.minReserve) && i.minReserve > 0 ? i.emergencyBalance / i.minReserve : null, 'Compared with the minimum reserve you set.', 'Emergency savings balance and minimum reserve'),
    ]],
    ['debt', 'Debt management', [
      part('Required debt payments as a share of take-home pay', 12, debtRatio == null ? null : (0.55 - debtRatio) / 0.25, `${debtRatio != null ? pct(debtRatio) : ''} of take-home goes to required debt payments; full marks at 30% or less, none at 55%.`, 'Take-home pay'),
      part('Mortgage paid off by your retirement date', 8, late == null ? null : 1 - late / 8, late === 0 ? 'The plan pays the mortgage off before retirement.' : `The plan pays off ${late?.toFixed(1)} years after retirement; one point is lost per year.`, 'Birth date and retirement age'),
    ]],
    ['retirement', 'Retirement preparation', [
      part('Retirement savings rate', 15, saveRate == null ? null : saveRate / 0.15, `${saveRate != null ? pct(saveRate) : ''} of gross pay is saved for retirement; full marks at 15%.`, 'Gross salary and monthly retirement contributions'),
    ]],
    ['income', 'Income stability', [
      part('Employment status', 6, i.employment ? EMPLOYMENT[i.employment] ?? 1 / 3 : null, `${i.employment}.`, 'Employment status'),
      part('More than one source of income', 2, has(i.otherIncomeMonthly) ? (i.otherIncomeMonthly > 0 ? 1 : 0) : null, num(i.otherIncomeMonthly) > 0 ? 'A second income source is recorded.' : 'One income source is recorded.', 'Other income (enter 0 if none)'),
      part('Raise assumption at or under 5% a year', 2, has(i.raisePct) ? (i.raisePct <= 5 ? 1 : 0) : null, `Plans assume a ${i.raisePct}% yearly raise.`, 'Expected yearly raise'),
    ]],
    ['goals', 'Financial goal affordability', [
      part('Official plan is affordable from your surplus', 10, afford, num(i.officialShortfall) <= 0 ? 'The official plan fits inside the monthly surplus.' : `The official plan needs $${num(i.officialShortfall).toFixed(2)} a month more than the surplus.`, i.hasOfficial ? 'Monthly surplus' : 'An official plan chosen in Scenario Lab'),
    ]],
  ];
  const categories: ReadinessCategory[] = groups.map(([key, label, parts]) => ({ key, label, parts, weight: parts.reduce((t, p) => t + p.max, 0), earned: Math.round(parts.reduce((t, p) => t + (p.earned ?? 0), 0) * 10) / 10, scored: parts.reduce((t, p) => t + (p.earned == null ? 0 : p.max), 0) }));
  const points = Math.round(categories.reduce((t, c) => t + c.earned, 0) * 10) / 10; const scoredWeight = categories.reduce((t, c) => t + c.scored, 0);
  const score = scoredWeight > 0 ? Math.round((points / scoredWeight) * 100) : null;
  return { categories, points, scoredWeight, score, complete: scoredWeight === 100, band: score == null ? null : READINESS_BANDS.find(([min]) => score >= min)![1], missing: [...new Set(categories.flatMap((c) => c.parts.filter((p) => p.earned == null && p.needs).map((p) => p.needs!)))] };
}

// ---- Refinance, recast and HELOC analyzer ----
export interface CurrentLoan { balance: number; ratePct: number; remainingMonths: number; payment: number; /** Next payment month, YYYY-MM */ start: string; value?: number | null }
export interface RefiInputs {
  refiRatePct?: number | null; refiTermYears?: number | null; refiCosts?: number | null; refiFinanced?: boolean | null; refiVariable?: boolean | null; refiIntroMonths?: number | null; refiAdjustPct?: number | null; refiCapPct?: number | null;
  shortRatePct?: number | null; shortTermYears?: number | null; shortCosts?: number | null; prepayPenalty?: number | null;
  recastLump?: number | null; recastFee?: number | null; recastOffered?: boolean | null;
  helocRatePct?: number | null; helocIntroMonths?: number | null; helocPostPct?: number | null; helocAdjustPct?: number | null; helocCapPct?: number | null; helocFees?: number | null; helocPayment?: number | null; maxCltvPct?: number | null;
  extraMonthly?: number | null;
}
interface Run { months: number; payoffMonth: string; totalInterest: number; firstPayment: number; maxPayment: number; paidOff: boolean; cum: number[]; balances: number[] }
/** One loan paid month by month. A level payment is recalculated over the remaining term whenever the rate changes; a fixed payment never falls below the interest due. */
function runLoan(o: { balance: number; start: string; rate: (n: number) => number; term?: number; fixed?: number; extra?: number }): Run {
  let b = Math.max(0, o.balance); let cumI = 0; let pay = 0; let last = NaN; let first = 0; let max = 0; const cum: number[] = []; const balances: number[] = []; const cap = o.term ?? 720;
  for (let n = 1; b > 0.005 && n <= cap; n++) {
    const rate = o.rate(n); const interest = (b * rate) / 1200; cumI += interest;
    if (o.term && rate !== last) { pay = exactPayment(b, rate, o.term - n + 1); last = rate; }
    const due = o.term ? (n === o.term ? b + interest : pay) : Math.max(num(o.fixed), interest); const paid = Math.min(b + interest, due + num(o.extra));
    b = b + interest - paid; if (b < 0.005) b = 0; if (n === 1) first = due; max = Math.max(max, due); cum.push(cumI); balances.push(b);
  }
  return { months: cum.length, payoffMonth: addMonths(o.start, Math.max(0, cum.length - 1)), totalInterest: cents(cumI), firstPayment: cents(first), maxPayment: cents(max), paidOff: b === 0, cum, balances };
}
export interface RefiOption {
  key: string; label: string; payment: number; paymentChange: number; highestPayment: number; months: number; payoffMonth: string; paidOff: boolean; totalInterest: number; costs: number; cashNeeded: number; totalCost: number; vsCurrent: number;
  /** First month the interest saved covers the costs; null when it never does. */ breakEvenMonths: number | null; balanceIn5Years: number; risks: string[]; sensitivity?: { bump: number; totalInterest: number; months: number; highestPayment: number; paidOff: boolean }[];
}
export const RATE_BUMPS = [0, 1, 2, 3];
/** Side-by-side options from the same balance and month. An option appears only when its own terms are entered; nothing is assumed about eligibility or promotional rates lasting. */
export function analyzeRefi(cur: CurrentLoan, i: RefiInputs) {
  const fixed = () => cur.ratePct; const base = runLoan({ balance: cur.balance, start: cur.start, rate: fixed, fixed: cur.payment });
  const at = (r: Run, n: number) => (n <= r.cum.length ? r.cum[n - 1] : r.cum[r.cum.length - 1] ?? 0);
  const pack = (key: string, label: string, r: Run, costs: number, cash: number, risks: string[], sensitivity?: RefiOption['sensitivity']): RefiOption => {
    let be: number | null = null; if (key !== 'current') for (let n = 1; n <= Math.max(base.months, r.months); n++) if (at(base, n) - at(r, n) - costs >= 0) { be = n; break; }
    return { key, label, payment: r.firstPayment, paymentChange: cents(r.firstPayment - cur.payment) + 0, highestPayment: r.maxPayment, months: r.months, payoffMonth: r.payoffMonth, paidOff: r.paidOff, totalInterest: r.totalInterest, costs: cents(costs), cashNeeded: cents(cash),
      totalCost: cents(r.totalInterest + costs), vsCurrent: cents(r.totalInterest + costs - base.totalInterest), breakEvenMonths: key === 'current' ? null : be, balanceIn5Years: cents(r.balances[59] ?? 0), risks, ...(sensitivity ? { sensitivity } : {}) };
  };
  const options: RefiOption[] = [pack('current', 'Keep the current mortgage', base, 0, 0, [])]; const penalty = num(i.prepayPenalty);
  const refi = (key: string, label: string, ratePct: number, years: number, costs: number, variable: boolean) => {
    const term = Math.round(years * 12); const financed = !!i.refiFinanced; const balance = cur.balance + (financed ? costs + penalty : 0); const intro = Math.max(0, Math.round(num(i.refiIntroMonths)));
    const rate = (bump: number) => (n: number) => (!variable || n <= intro ? ratePct : Math.min(has(i.refiCapPct) ? i.refiCapPct : Infinity, ratePct + bump + num(i.refiAdjustPct) * (Math.floor((n - intro - 1) / 12) + 1)));
    const r = runLoan({ balance, start: cur.start, rate: rate(0), term }); const risks: string[] = [];
    if (term > cur.remainingMonths) risks.push(`Restarts the clock: ${term} payments instead of the ${cur.remainingMonths} you have left.`);
    if (variable) risks.push('Variable rate: the payment can rise after the fixed period. See the rate sensitivity table.');
    if (financed) risks.push('Costs are added to the loan, so you pay interest on them.');
    if (penalty) risks.push('Includes the prepayment penalty on your current loan.');
    if (r.firstPayment > cur.payment) risks.push('The required payment is higher than today. Check it against your monthly surplus.');
    options.push(pack(key, label, r, costs + penalty, financed ? 0 : costs + penalty, risks, variable ? RATE_BUMPS.map((bump) => { const x = runLoan({ balance, start: cur.start, rate: rate(bump), term }); return { bump, totalInterest: x.totalInterest, months: x.months, highestPayment: x.maxPayment, paidOff: x.paidOff }; }) : undefined));
  };
  if (has(i.refiRatePct) && num(i.refiTermYears) > 0) refi('refi', `Refinance at ${i.refiRatePct}% for ${i.refiTermYears} years`, i.refiRatePct, num(i.refiTermYears), num(i.refiCosts), !!i.refiVariable);
  if (has(i.shortRatePct) && num(i.shortTermYears) > 0) refi('short', `Shorter-term refinance at ${i.shortRatePct}% for ${i.shortTermYears} years`, i.shortRatePct, num(i.shortTermYears), num(i.shortCosts), false);
  if (num(i.recastLump) > 0) {
    const lump = Math.min(cur.balance, num(i.recastLump));
    options.push(pack('recast', 'Recast after a lump sum', runLoan({ balance: cur.balance - lump, start: cur.start, rate: fixed, term: cur.remainingMonths }), num(i.recastFee), lump + num(i.recastFee),
      [i.recastOffered ? 'Lowers the required payment; the payoff date does not move unless you keep paying the old amount.' : 'Not every lender or loan type allows a recast. Confirm with your lender before relying on this.', 'The lump sum becomes home equity and is no longer available as cash.']));
    options.push(pack('lump', 'Same lump sum as extra principal, no recast', runLoan({ balance: cur.balance - lump, start: cur.start, rate: fixed, fixed: cur.payment }), 0, lump, ['The required payment stays the same; the loan ends sooner.', 'The lump sum becomes home equity and is no longer available as cash.']));
  }
  let heloc: { line: number | null; status: 'UNKNOWN' | 'OVER_LIMIT' | 'WITHIN_LIMIT' } | null = null;
  if (has(i.helocRatePct)) {
    const intro = Math.max(0, Math.round(num(i.helocIntroMonths))); const post = has(i.helocPostPct) ? i.helocPostPct : i.helocRatePct; const pay = num(i.helocPayment) > 0 ? num(i.helocPayment) : cur.payment;
    const rate = (bump: number) => (n: number) => (n <= intro ? i.helocRatePct! : Math.min(has(i.helocCapPct) ? i.helocCapPct : Infinity, post + bump + num(i.helocAdjustPct) * Math.floor((n - intro - 1) / 12)));
    const r = runLoan({ balance: cur.balance, start: cur.start, rate: rate(0), fixed: pay }); const line = has(cur.value) && cur.value > 0 && has(i.maxCltvPct) ? cents((cur.value * i.maxCltvPct) / 100) : null;
    heloc = { line, status: line == null ? 'UNKNOWN' : cur.balance > line ? 'OVER_LIMIT' : 'WITHIN_LIMIT' };
    const risks = ['Eligibility is not assumed. Approval depends on the lender, your credit and an appraisal.', 'The rate is variable, and a promotional rate may not be offered or may end early.', 'Only interest is usually required each month. The balance falls only if you keep paying more.'];
    if (heloc.status === 'OVER_LIMIT') risks.unshift(`Your balance is above ${i.maxCltvPct}% of the home's value ($${line!.toLocaleString('en-US')}), so a line this size is unlikely today.`);
    if (heloc.status === 'UNKNOWN') risks.unshift('The line size could not be checked: enter the home value and the lender\'s maximum loan-to-value.');
    if (!r.paidOff) risks.unshift('At this monthly amount the balance is never paid off.');
    options.push(pack('heloc', `First-position HELOC at ${i.helocRatePct}%${intro ? ` for ${intro} months, then ${post}%` : ''}`, r, num(i.helocFees) + penalty, num(i.helocFees) + penalty, risks,
      RATE_BUMPS.map((bump) => { const x = runLoan({ balance: cur.balance, start: cur.start, rate: rate(bump), fixed: pay }); return { bump, totalInterest: x.totalInterest, months: x.months, highestPayment: x.maxPayment, paidOff: x.paidOff }; })));
  }
  if (num(i.extraMonthly) > 0) options.push(pack('accelerate', `Keep the mortgage and add $${num(i.extraMonthly).toLocaleString('en-US')} a month`, runLoan({ balance: cur.balance, start: cur.start, rate: fixed, fixed: cur.payment, extra: num(i.extraMonthly) }), 0, 0, ['No fees or approval needed, and you can stop at any time.', 'Monthly cash flow is lower while you pay extra.']));
  return { options, heloc };
}

// ---- Retirement and net-worth impact ----
export interface WealthInput {
  baseRows: ProjRow[]; planRows: ProjRow[]; payment: number; balance: number; /** First month projected, YYYY-MM */ from: string; years: number; value: number; appreciationPct: number;
  retirement: number; retirementMonthly: number; liquid: number; liquidMonthly: number; returnPct: number; birthDate?: string | null;
}
export interface WealthPoint { month: string; homeValue: number; baseMortgage: number; planMortgage: number; baseInvested: number; planInvested: number; savings: number; baseNetWorth: number; planNetWorth: number; difference: number }
/**
 * Standard schedule versus the chosen plan with the same cash leaving the household every month. On the standard path the plan's extra payments are invested instead;
 * on either path the regular payment is invested once that loan is gone. Extra payments are not assumed to continue after the plan's payoff. Conditional illustration, not a forecast.
 */
export function wealthImpact(i: WealthInput) {
  const base = new Map(i.baseRows.map((r) => [r.month, r])); const plan = new Map(i.planRows.map((r) => [r.month, r])); const first = i.baseRows[0]?.month ?? i.from;
  const balanceAt = (rows: Map<string, ProjRow>, m: string) => (m < first ? i.balance : rows.get(m)?.balance ?? 0);
  const ri = monthlyRate(i.returnPct); const ra = monthlyRate(i.appreciationPct); let inv0 = 0; let inv1 = 0; let savings = num(i.retirement) + num(i.liquid); let value = num(i.value); const points: WealthPoint[] = [];
  for (let k = 0; k < Math.round(i.years * 12); k++) {
    const month = addMonths(i.from, k); const started = month >= first; const b = base.get(month); const p = plan.get(month); const extra = p?.extra ?? 0;
    inv0 = inv0 * (1 + ri) + extra + (started && !b ? i.payment : 0); inv1 = inv1 * (1 + ri) + (started && !p ? i.payment : 0);
    savings = savings * (1 + ri) + num(i.retirementMonthly) + num(i.liquidMonthly); value *= 1 + ra;
    const m0 = balanceAt(base, month); const m1 = balanceAt(plan, month); const n0 = value - m0 + inv0 + savings; const n1 = value - m1 + inv1 + savings;
    points.push({ month, homeValue: cents(value), baseMortgage: cents(m0), planMortgage: cents(m1), baseInvested: cents(inv0), planInvested: cents(inv1), savings: cents(savings), baseNetWorth: cents(n0), planNetWorth: cents(n1), difference: cents(n1 - n0) });
  }
  const yearly = points.filter((x, k) => x.month.endsWith('-12') || k === points.length - 1).map((x) => ({ ...x, year: Number(x.month.slice(0, 4)) }));
  const at = (month: string) => points.find((x) => x.month === month) ?? null;
  const atAge = (age: number) => { if (!i.birthDate) return null; const month = `${Number(i.birthDate.slice(0, 4)) + age}-${i.birthDate.slice(5, 7)}`; const x = at(month); return x ? { age, ...x, baseMortgageFree: x.baseMortgage === 0, planMortgageFree: x.planMortgage === 0 } : null; };
  return { points, yearly, at, atAge };
}

// ---- Review reminders ----
export const REVIEW_ITEMS: { key: string; label: string; months: number; detail: string; to: string }[] = [
  { key: 'plan', label: 'Plan review', months: 3, detail: 'Check your official, stretch and contingency plans against what you actually paid.', to: 'scenarios' },
  { key: 'score', label: 'Readiness score review', months: 6, detail: 'Update the answers behind the score and save a new reading.', to: 'readiness' },
  { key: 'discovery', label: 'Financial Discovery answers', months: 12, detail: 'Confirm income, raise, refund and reserve figures are still right.', to: 'discovery' },
  { key: 'assumptions', label: 'Return and home-value assumptions', months: 12, detail: 'Look again at the investment return and appreciation rates used in projections.', to: 'impact' },
  { key: 'refi', label: 'Refinance check', months: 12, detail: 'Compare today\'s offered rates with your loan.', to: 'refinance' },
];
/** Each review is due a fixed number of months after it was last marked done, or today if it never was. Nothing is sent anywhere. */
export function reviewSchedule(last: Record<string, string | undefined>, today: string, o: { off?: Record<string, boolean | undefined>; loanRatePct?: number | null; offeredRatePct?: number | null } = {}) {
  const gap = has(o.loanRatePct) && has(o.offeredRatePct) ? cents(o.loanRatePct - o.offeredRatePct) : null;
  return REVIEW_ITEMS.filter((r) => !o.off?.[r.key]).map((r) => {
    const done = last[r.key]; let due = done ? `${addMonths(done.slice(0, 7), r.months)}-${done.slice(8, 10) || '01'}` : today; let detail = r.detail;
    if (r.key === 'refi' && gap != null && gap >= 0.75 && (!done || done < today)) { if (due > today) due = today; detail = `The rate you entered is ${gap.toFixed(2)} points below your loan's. Worth comparing the full costs.`; }
    return { ...r, detail, lastDone: done ?? null, due, isDue: due <= today };
  }).sort((a, b) => (a.due < b.due ? -1 : 1));
}

// ---- Calculators the Financial Coach may quote ----
export interface CoachEnv { loan: Loan; strategies: Strategy[]; ctx: IncomeContext; /** YYYY-MM */ today: string; mortgageLabel: string; wealth?: () => unknown }
export const COACH_TOOLS = [
  { name: 'extra_payment', description: 'Effect of one extra principal payment on the mortgage: interest avoided, months removed, new payoff month.', parameters: { type: 'object', properties: { amount: { type: 'number', description: 'Dollars' }, month: { type: 'string', description: 'YYYY-MM; omit for the earliest possible month' } }, required: ['amount'] } },
  { name: 'payoff_target', description: 'Level extra monthly payment needed to pay the mortgage off within a number of years, and whether the recorded surplus covers it.', parameters: { type: 'object', properties: { years: { type: 'number' } }, required: ['years'] } },
  { name: 'compare_timing', description: 'Paying an extra amount now versus 30, 60, 90 days later or on the next quarterly date.', parameters: { type: 'object', properties: { amount: { type: 'number' } }, required: ['amount'] } },
  { name: 'missed_extra_payments', description: 'Effect of skipping the next N planned extra payments of a kind (QUARTERLY, ANNUAL or ANY).', parameters: { type: 'object', properties: { count: { type: 'number' }, kind: { type: 'string', enum: ['QUARTERLY', 'ANNUAL', 'ANY'] } }, required: ['count'] } },
  { name: 'opportunity_cost', description: 'Value after N years of investing an amount versus putting it on the mortgage, at 4%, 7% and 9% returns. Use for purchases too: this is what the money could have become.', parameters: { type: 'object', properties: { amount: { type: 'number' }, years: { type: 'number' } }, required: ['amount'] } },
  { name: 'afford_monthly_extra', description: 'Whether an added monthly extra principal amount fits inside the recorded surplus, and what it changes.', parameters: { type: 'object', properties: { amount: { type: 'number' } }, required: ['amount'] } },
  { name: 'retirement_impact', description: 'Projected net worth, investments and mortgage balance at the retirement age, standard schedule versus the current plan.', parameters: { type: 'object', properties: {} } },
] as const;
const NOTE = 'Scheduled monthly estimate from the saved loan terms. A projection, not a guarantee.';
/** Runs one calculator with the central engine. The coach quotes these results; it never works out balances or savings itself. */
export function runCoachTool(name: string, args: Record<string, unknown>, e: CoachEnv): Record<string, unknown> {
  const amount = num(args.amount); const now = e.today > e.loan.start ? e.today : e.loan.start; const plan = project(e.loan, e.strategies, e.ctx);
  const planned = cents(plan.rows.slice(0, 12).reduce((t, r) => t + r.extra, 0) / 12); const surplus = has(e.ctx.surplus) ? e.ctx.surplus : null;
  const need = (ok: boolean, what: string) => (ok ? null : { error: `Missing or invalid input: ${what}.` });
  switch (name) {
    case 'extra_payment': { const bad = need(amount > 0, 'amount'); if (bad) return bad; const month = typeof args.month === 'string' && /^\d{4}-\d{2}$/.test(args.month) && args.month >= e.loan.start ? args.month : now;
      const r = principalTiming(e.loan, amount, month, e.strategies, e.ctx); return r ? { ...r, note: NOTE } : { error: 'That month is outside the loan schedule.' }; }
    case 'payoff_target': { const years = num(args.years); const bad = need(years > 0, 'years'); if (bad) return bad; const r = requiredExtra(e.loan, Math.round(years * 12), 'MONTHLY', e.strategies, e.ctx);
      return { years, extraNeededMonthlyOnTopOfCurrentPlan: r.amount, reachable: r.reachable, alreadyPlannedMonthlyAverage: planned, monthlySurplusOnRecord: surplus, monthlyShortfall: surplus == null ? null : Math.max(0, cents(planned + r.amount - surplus)), note: NOTE }; }
    case 'compare_timing': { const bad = need(amount > 0, 'amount'); if (bad) return bad;
      return { amount, options: compareTiming(e.loan, amount, timingOptions(now), e.strategies, e.ctx).map((o) => ({ option: o.label, month: o.month, interestAvoided: o.result?.interestAvoided ?? null, payoffMonth: o.result?.payoffMonth ?? null, costOfWaiting: o.costOfWaiting })), note: `${NOTE} Days are counted as whole payment months.` }; }
    case 'missed_extra_payments': { const count = Math.round(num(args.count)); const bad = need(count > 0, 'count'); if (bad) return bad; const kind = args.kind === 'QUARTERLY' || args.kind === 'ANNUAL' ? args.kind : 'ANY';
      const live = countedStrategies(e.strategies).counted; const hit = live.filter((s) => kind === 'ANY' || s.kind === kind || (kind === 'ANNUAL' && s.kind === 'ALTERNATING_ANNUAL')); if (!hit.length) return { error: `No active ${kind === 'ANY' ? '' : `${kind.toLowerCase()} `}extra payment strategy is on record.` };
      const custom: { month: string; amount: number }[] = []; let skipped = 0; let lost = 0; const months: string[] = [];
      for (let k = 0; k < e.loan.termMonths; k++) { const month = addMonths(e.loan.start, k); const a = hit.reduce((t, s) => t + Math.max(0, strategyAmount(s, month, e.ctx, e.loan.start)), 0); if (a <= 0) continue;
        if (month >= now && skipped < count) { skipped++; lost += a; months.push(month); } else custom.push({ month, amount: a }); }
      const after = project(e.loan, [...live.filter((s) => !hit.includes(s)), { id: '__kept', name: 'Remaining payments', kind: 'CUSTOM', custom, active: true }], e.ctx);
      return { paymentsSkipped: skipped, monthsSkipped: months, principalNotPaid: cents(lost), payoffMonthBefore: plan.payoffMonth, payoffMonthAfter: after.payoffMonth, monthsLater: after.months - plan.months, extraInterest: cents(after.totalInterest - plan.totalInterest), note: `${NOTE} Required monthly payments are assumed to be made.` }; }
    case 'opportunity_cost': { const bad = need(amount > 0, 'amount'); if (bad) return bad; const years = num(args.years) > 0 ? num(args.years) : 10;
      const c = compareOptions({ amount, years }, [{ key: 'mortgage', label: e.mortgageLabel, balance: e.loan.balance, ratePct: e.loan.ratePct, payment: paymentFor(e.loan), mortgage: true }]);
      return { amount, years, returnsCompared: c.sets.map((s) => `${s.label} ${s.returnPct}%`), options: c.rows.map((r) => ({ option: r.label, liquidity: r.liquidity, valueByReturn: r.values.map((v) => v.total), interestAvoided: r.values[0].interestAvoided })), note: 'Returns are illustrative assumptions, not forecasts. Investments can lose value; home equity is not liquid.' }; }
    case 'afford_monthly_extra': { const bad = need(amount > 0, 'amount'); if (bad) return bad; const after = project(e.loan, [...e.strategies, { id: '__more', name: 'Added monthly extra', kind: 'MONTHLY', amount, start: now, active: true, distinct: true }], e.ctx);
      return { amount, monthlySurplusOnRecord: surplus, alreadyPlannedMonthlyAverage: planned, roomLeft: surplus == null ? null : cents(surplus - planned), affordable: surplus == null ? null : planned + amount <= surplus + 0.005, payoffMonthBefore: plan.payoffMonth, payoffMonthAfter: after.payoffMonth, interestSaved: cents(plan.totalInterest - after.totalInterest), note: surplus == null ? 'No monthly surplus is recorded, so affordability could not be checked.' : NOTE }; }
    case 'retirement_impact': return e.wealth ? { result: e.wealth(), note: 'Conditional illustration using the saved return and appreciation assumptions. Not a forecast.' } : { error: 'Retirement inputs are not on record.' };
    default: return { error: `Unknown calculator: ${name}` };
  }
}
