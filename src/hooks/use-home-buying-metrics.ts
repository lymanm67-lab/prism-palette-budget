import { useMemo } from 'react';
import { useAccounts } from './use-finance-data';
import { useCreditAccounts } from './use-credit-accounts';
import { useSafeToSpend } from './use-safe-to-spend';
import { useFinancialProfile } from './use-financial-profile';
import { useHouseholdDebts } from './use-household-debts';
import { useQuery } from '@tanstack/react-query';
import { useHousehold } from '@/contexts/HouseholdContext';
import { supabase } from '@/integrations/supabase/client';
import { DEFAULT_GUARDRAILS, type Guardrails } from '@/lib/homePurchase/defaults';
import { mortgageDebtPayments, mortgageReadiness } from '@/lib/home-buying/readiness';

export interface HomeBuyingMetric {
  label: string;
  value: string;
  pct: number;
  color: string;
  raw: number;
  detail?: string;
}

/**
 * Derives the 4 readiness hero metrics from real household data:
 * - Down Payment: liquid cash vs saved FHA price/down-payment requirement
 * - Credit: inverse of revolving utilization (lower util = higher score proxy)
 * - DTI: proposed all-in housing + current contractual debts / applicant gross pay
 * - Emergency Fund: months of obligations covered by liquid savings (target 6mo)
 */
export function useHomeBuyingMetrics(overrideEmergencyFund?: number | null) {
  const { data: accounts } = useAccounts();
  const { accounts: creditAccounts } = useCreditAccounts();
  const sts = useSafeToSpend('personal');
  const { profile } = useFinancialProfile();
  const { data: debts } = useHouseholdDebts();
  const { household } = useHousehold();
  const { data: savedGuardrails } = useQuery({
    queryKey: ['hpc', household?.id, 'hpc_guardrails'],
    enabled: !!household,
    queryFn: async () => {
      if (!household) return null;
      const { data, error } = await supabase.from('hp_worksheets').select('id,data')
        .eq('household_id', household.id).eq('worksheet_type', 'hpc_guardrails')
        .is('deleted_at', null).order('updated_at', { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data as unknown as { id: string; data: { value: Partial<Guardrails> } } | null;
    },
  });

  return useMemo<HomeBuyingMetric[]>(() => {
    // Down Payment — savings + checking surplus
    const savings = (accounts || [])
      .filter((a: any) => {
        const t = (a.account_type || '').toLowerCase();
        return !a.deleted_at && (t === 'depository' || t === 'savings' || t === 'checking');
      })
      .reduce((s: number, a: any) => s + Number(a.balance ?? 0), 0);
    const g = { ...DEFAULT_GUARDRAILS, ...savedGuardrails?.data?.value };
    const month = new Date().toISOString().slice(0, 7);
    const income = Number(profile.primaryIncome.replace(/[$,]/g, '')) || g.grossMonthly;
    const debtPayments = debts === undefined ? null : mortgageDebtPayments(debts, month);
    const readiness = mortgageReadiness(savings, {
      price: g.preapproval, downPct: g.downPct, ratePct: g.quotedRate, termYears: g.termYears,
      upfrontMiPct: g.upfrontMiPct, annualMiPct: g.annualMiPct,
      annualTax: g.preapproval * g.taxRatePct / 100, monthlyInsurance: g.monthlyInsurance,
      grossMonthlyIncome: income,
    }, debtPayments ?? 0);
    const usd = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

    // Credit — prefer user-entered FICO from Financial Profile; fall back to utilization proxy
    const enteredFico = parseInt(profile.creditScore) || 0;
    const revolving = (creditAccounts || []).filter(
      (a) => (a.account_type || '').toLowerCase().includes('revolv') || (a.credit_limit ?? 0) > 0
    );
    const totalLimit = revolving.reduce((s, a) => s + Number(a.credit_limit || 0), 0);
    const totalBal = revolving.reduce((s, a) => s + Number(a.balance || 0), 0);
    const util = totalLimit > 0 ? (totalBal / totalLimit) * 100 : 0;
    // Score proxy: 850 if 0% util, 550 at 100%+ util
    const proxyScore = totalLimit > 0 ? Math.max(550, Math.round(850 - util * 3)) : 0;
    const scoreProxy = enteredFico > 0 ? enteredFico : proxyScore;
    const creditPct = scoreProxy > 0 ? Math.min(100, Math.max(0, ((scoreProxy - 550) / 300) * 100)) : 0;

    // Living obligations are used only for emergency reserves, never mortgage DTI.
    const obligations = sts.monthlyObligations || 0;
    const dti = debtPayments === null ? null : readiness.dti;

    // Emergency Fund — months covered. Use user-provided override when set.
    const efBalance = overrideEmergencyFund != null && overrideEmergencyFund > 0 ? overrideEmergencyFund : savings;
    const monthsCovered = obligations > 0 ? efBalance / obligations : 0;
    const efPct = Math.min(100, (monthsCovered / 6) * 100);

    return [
      {
        label: 'Down Payment',
        value: usd(savings),
        detail: `${g.downPct}% down · target ${usd(readiness.downTarget)} on ${usd(g.preapproval)}; closing costs separate`,
        pct: readiness.downPct,
        color: 'prism-teal',
        raw: savings,
      },
      {
        label: 'Credit',
        value: scoreProxy > 0 ? `${scoreProxy}` : '—',
        pct: creditPct,
        color: 'prism-amber',
        raw: scoreProxy,
      },
      {
        label: 'DTI',
        value: dti !== null ? `${dti.toFixed(1)}%` : '—',
        detail: debtPayments === null ? 'Awaiting debt records' : `Est. housing ${usd(readiness.housing)} + debts ${usd(debtPayments)} / gross ${usd(income)}. Deferred student payment and SBA included; lender must verify. FHA guideline 43%; not approval.`,
        pct: dti !== null ? readiness.dtiPct : 0,
        color: 'prism-indigo',
        raw: dti ?? 0,
      },
      {
        label: 'Emergency Fund',
        value: obligations > 0 ? `${monthsCovered.toFixed(1)}mo` : '—',
        pct: efPct,
        color: 'prism-orange',
        raw: monthsCovered,
      },
    ];
  }, [accounts, creditAccounts, debts, savedGuardrails, sts.monthlyObligations, profile.creditScore, profile.primaryIncome, overrideEmergencyFund]);
}
