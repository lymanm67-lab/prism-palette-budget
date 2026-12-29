// The home under contract lives in Real Estate (hpc_realEstate). Home Purchase reads it from there,
// so the price, loan and payment can never differ between the two areas.
import { equity, housingPayment, type Property } from '@/lib/realEstate/engine';
import { known, type Num } from './engine';

export function contractHome(properties: Property[] | undefined) {
  return (properties ?? []).find((p) => p.status === 'Pending Closing') ?? null;
}
export const beforeTax = (housing: number, tax: number) => Math.round((housing - tax) * 100) / 100;
export interface ContractInput { ceiling: number; grossMonthly: number; otherMonthlyDebt: number; cashToClose: Num; cashAvailable: Num; openRepairs: number; rateLocked: boolean }
export function contractSummary(home: Property, i: ContractInput) {
  const h = housingPayment(home);
  const payment = h.total;
  // Household rule: the ceiling covers the loan and insurance; property tax is escrowed separately.
  const cappedPayment = beforeTax(payment, h.tax);
  const overCeiling = Math.max(0, Math.round((cappedPayment - i.ceiling) * 100) / 100);
  const cashGap = known(i.cashToClose) && known(i.cashAvailable) ? Math.max(0, Math.round((i.cashToClose - i.cashAvailable) * 100) / 100) : null;
  const e = equity(home);
  return {
    payment, cappedPayment, overCeiling, cashGap, equity: e.equity, equityPct: e.equityPct,
    backEnd: i.grossMonthly > 0 ? Math.round(((payment + i.otherMonthlyDebt) / i.grossMonthly) * 1000) / 10 : null,
    openRepairs: i.openRepairs, rateLocked: i.rateLocked,
  };
}
export const repairIsOpen = (r: { status?: string | null; [key: string]: unknown }) => r.status !== 'Completed' && r.status !== 'Verified';
