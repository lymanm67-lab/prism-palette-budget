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

/** Confirmed January–April 2027 budget payments; estimates are not actual repayments.
 *  Loan 3004: regular $228.47 + $878.77 extra monthly from Jan 30 (Feb extra $750), est. payoff March. */
const LOAN_3004: Record<string, number> = {
  '2027-01-01': 1107.24,
  '2027-02-01': 978.47,
  '2027-03-01': 551.73,
  '2027-04-01': 0,
};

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

/** Payoff month implied by the confirmed extra-payment schedule (see budget rows). */
export function scheduledPayoffLabel(name: string): string | null {
  if (/2306/.test(name)) return 'Dec 2026';
  if (/3004/.test(name)) return 'Mar 2027';
  return null;
}

/** Human-readable summary of the confirmed extra payments that accelerate payoff. */
export function scheduledExtraNote(name: string): string | null {
  if (/2306/.test(name)) {
    return '+$553.00 extra Nov 30 and +$102.15 extra Dec 30 on top of the regular $155.43 payment';
  }
  if (/3004/.test(name)) {
    return '+$878.77 extra Jan 30 and +$750.00 extra Feb 28 on top of the regular $228.47 payment';
  }
  return null;
}

/** Estimated interest saved by the confirmed extra-payment schedule vs regular payments only (35.99% APR). */
export function scheduledInterestSaved(name: string): number | null {
  if (/2306/.test(name)) return 53.3;
  if (/3004/.test(name)) return 442.08;
  return null;
}
