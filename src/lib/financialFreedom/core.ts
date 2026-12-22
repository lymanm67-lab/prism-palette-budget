// The one mortgage calculator. Real Estate and Financial Freedom both run their schedules through runSchedule, so every page agrees.
// Balances are carried at full precision and rounded to cents only for display.
export const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const addMonths = (ym: string, k: number) => {
  const [y, m] = ym.split('-').map(Number); const t = y * 12 + (m - 1) + k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
export const monthDiff = (a: string, b: string) => { const [ay, am] = a.split('-').map(Number); const [by, bm] = b.split('-').map(Number); return (by - ay) * 12 + (bm - am); };
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Unrounded level payment: P × r / (1 − (1 + r)^−n). */
export function exactPayment(balance: number, ratePct: number, months: number) {
  if (balance <= 0 || months <= 0) return 0; const r = ratePct / 1200;
  return r === 0 ? balance / months : (balance * r) / (1 - Math.pow(1 + r, -months));
}

export interface ScheduleRow { n: number; month: string; opening: number; interest: number; principal: number; extra: number; balance: number; cumInterest: number; missed?: boolean }
export interface ScheduleInput {
  balance: number; ratePct: number; termMonths: number; /** First payment month, YYYY-MM */ start: string;
  /** Verified required P&I; when blank it is calculated. */ payment?: number | null; missed?: string[];
  /** Extra principal asked for in a month. `room` is the most that can still be applied; anything above it is not paid. */
  extra?: (n: number, month: string, room: number) => number;
}
/**
 * Month-by-month schedule (scheduled monthly estimate). Only principal and extra principal reduce the balance;
 * extra payments never exceed what is still owed, and the last payment is trimmed so nothing is overpaid.
 */
export function runSchedule(o: ScheduleInput) {
  const r = num(o.ratePct) / 1200; const term = Math.max(0, Math.round(num(o.termMonths)));
  const verified = num(o.payment) > 0; const pay = verified ? num(o.payment) : exactPayment(num(o.balance), num(o.ratePct), term);
  const rows: ScheduleRow[] = []; let b = Math.max(0, num(o.balance)); let cumI = 0; let totalExtra = 0; let negAm = false;
  const cap = verified ? 720 : term;
  for (let n = 1; b > 0.005 && n <= cap; n++) {
    const month = addMonths(o.start, n - 1); const opening = b; const interest = b * r; cumI += interest;
    const missed = !!o.missed?.includes(month);
    let principal = missed ? -interest : Math.min(b, pay - interest);
    if (!missed && !verified && n === term) principal = b;
    if (principal < 0) negAm = true;
    const room = Math.max(0, b - principal);
    const extra = missed || !o.extra ? 0 : Math.min(room, Math.max(0, num(o.extra(n, month, room))));
    b = b - principal - extra; if (b < 0.005) b = 0; totalExtra += extra;
    rows.push({ n, month, opening: cents(opening), interest: cents(interest), principal: cents(principal), extra: cents(extra), balance: cents(b), cumInterest: cents(cumI), ...(missed ? { missed } : {}) });
  }
  const principalPaid = num(o.balance) - b;
  return {
    payment: cents(pay), rows, months: rows.length, payoffMonth: rows.length ? rows[rows.length - 1].month : o.start, paidOff: b === 0,
    totalInterest: cents(cumI), totalExtra: cents(totalExtra), totalPaid: cents(cumI + principalPaid), endingBalance: cents(b), negativeAmortization: negAm,
  };
}
