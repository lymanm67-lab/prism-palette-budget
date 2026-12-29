/** Remaining Gitmeid/BetrLink fees only; enrolled creditor debts remain paid off. */
export const BETRLINK_BUSINESS_PCT = 37;

/** BetrLink fees are 63% personal / 37% business; cents always add back to the payment. */
export function betrlinkSplit(amount: number) {
  const business = Math.round(amount * BETRLINK_BUSINESS_PCT) / 100;
  return { personal: Math.round((amount - business) * 100) / 100, business };
}

export function gitmeidFeePayment(month: string): number {
  const key = month.slice(0, 7);
  if (key <= '2027-01') return 375;
  if (key <= '2027-05') return 573;
  return 0;
}

/** Confirmed Dec 29, 2026: Loan 2306 is paid off; Loan 3004's $1,700 balance is paid in full by January 4, 2027. */
export const LOAN_3004_PAYOFF = { balance: 1700, asOf: '2026-12-29', payBy: '2027-01-04' };
const LOAN_3004: Record<string, number> = { '2027-01-01': LOAN_3004_PAYOFF.balance };

export function futureDebtPayments(month: string) {
  if (month < '2027-01-01' || month > '2027-04-01') return null;
  const fee = gitmeidFeePayment(month);
  const split = betrlinkSplit(fee);
  return {
    vacation2306: 0,
    sister: 0,
    student: 390,
    betrLinkPersonal: split.personal,
    betrLinkBusiness: split.business,
    vacation3004: LOAN_3004[month] ?? 0,
  };
}

/** Confirmed payoff month for the vacation loans. */
export function scheduledPayoffLabel(name: string): string | null {
  if (/2306/.test(name)) return 'Dec 2026';
  if (/3004/.test(name)) return 'Jan 2027';
  return null;
}

/** Human-readable summary of the confirmed payoff. */
export function scheduledExtraNote(name: string): string | null {
  if (/3004/.test(name)) return '$1,700 payoff by January 4 from salary and quarterly fees';
  return null;
}

/** Estimated interest saved vs regular payments only (35.99% APR); 3004: $1,700 paid January 4 vs $228.47 a month. */
export function scheduledInterestSaved(name: string): number | null {
  if (/2306/.test(name)) return 53.3;
  if (/3004/.test(name)) return 243.15;
  return null;
}
