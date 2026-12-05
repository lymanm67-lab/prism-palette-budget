import { calcMortgage, type MortgageInput } from '@/lib/homePurchase/engine';
import { LOAN_DTI_LIMITS } from './loan-dti-limits';
import { gitmeidFeePayment } from '@/lib/budgeting/futureDebtPayments';

interface ReadinessDebt {
  name: string;
  balance: number;
  minimum_payment: number;
  deleted_at?: string | null;
  deferred_until?: string | null;
}

/** Current contractual payments, not living expenses. Deferred student loans still count for FHA. */
export function mortgageDebtPayments(debts: ReadinessDebt[], month: string) {
  const seen = new Set<string>();
  return debts.reduce((total, debt) => {
    if (debt.deleted_at || Number(debt.balance) <= 0) return total;
    const loan = /vacation.*?(2306|3004|3006)/i.exec(debt.name)?.[1];
    // The legacy Upgrade and unprefixed vacation rows describe the same loans.
    if (loan) {
      const key = `${loan === '3004' ? '3006' : loan}:${Number(debt.balance)}`;
      if (seen.has(key)) return total;
      seen.add(key);
    }
    if (/betrlink|gitmeid/i.test(debt.name)) {
      if (seen.has('gitmeid')) return total;
      seen.add('gitmeid');
      return total + gitmeidFeePayment(month);
    }
    const payment = Math.max(0, Number(debt.minimum_payment) || 0);
    // FHA uses the reported payment when positive; otherwise 0.5% of balance.
    return total + (/student|nelnet/i.test(debt.name) && payment === 0
      ? Number(debt.balance) * 0.005 : payment);
  }, 0);
}

export function mortgageReadiness(savings: number, mortgage: MortgageInput, debtPayments: number) {
  const estimate = calcMortgage({ ...mortgage, otherMonthlyDebt: debtPayments });
  const dti = estimate.backEnd;
  const { backEndPct, backEndStretchPct } = LOAN_DTI_LIMITS.fha;
  // Standard-guideline compliance earns full readiness, not a fictitious 0%-DTI requirement.
  const dtiPct = dti === null ? 0 : Math.max(0, Math.min(100,
    100 * (backEndStretchPct - dti) / (backEndStretchPct - backEndPct)));
  return {
    downTarget: estimate.down,
    downPct: estimate.down > 0 ? Math.max(0, Math.min(100, savings / estimate.down * 100)) : 0,
    housing: estimate.housing,
    debtPayments,
    dti,
    dtiPct,
  };
}