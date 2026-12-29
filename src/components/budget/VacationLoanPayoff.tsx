import { useEffect, useState } from 'react';
import { ChevronDown, CheckCircle2 } from 'lucide-react';
import { useCurrency } from '@/hooks/use-currency';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { DEFAULT_STATE, payoff3004, type Loan2306State, type Loan3006State } from '@/lib/budgeting/vacationLoanPayoff';
import { LOAN_3004_PAYOFF } from '@/lib/budgeting/futureDebtPayments';

type State = { l2306: Loan2306State; l3006: Loan3006State };
const key = (h: string) => `vacation-loan-payoff:${h}`;

export function VacationLoanPayoff({ householdId }: { householdId: string }) {
  const { formatCurrency: f } = useCurrency();
  const [open, setOpen] = useState(false);
  const [s, setS] = useState<State>(() => {
    try { const raw = localStorage.getItem(key(householdId)); if (raw) return { ...DEFAULT_STATE, ...JSON.parse(raw) }; } catch { /* ignore */ }
    return DEFAULT_STATE;
  });
  useEffect(() => { localStorage.setItem(key(householdId), JSON.stringify(s)); }, [s, householdId]);

  const loan = s.l3006;
  const set = (p: Partial<Loan3006State>) => setS(v => ({ ...v, l3006: { ...v.l3006, ...p } }));
  const p = payoff3004(loan.quoteAmount, loan.quoteGoodThrough);

  return (
    <section className="space-y-3 border-b py-4" aria-label="Vacation loan payoff">
      <button type="button" aria-expanded={open} aria-controls="vlp-panel" onClick={() => setOpen(o => !o)} className="flex w-full items-center gap-2 text-left">
        <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${open ? '' : '-rotate-90'}`} />
        <h2 className="text-lg font-semibold">Vacation Loan Payoff</h2>
        <span className="ml-auto text-xs text-muted-foreground">{loan.lenderZero ? 'Both paid off' : '2306 paid · 3004 due January 4'}</span>
      </button>
      {open && (
        <div id="vlp-panel" className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2 self-start rounded-lg border bg-card/60 p-4 backdrop-blur">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Loan 2306</h3>
              <Badge className="gap-1"><CheckCircle2 className="h-3 w-3" />Paid Off</Badge>
            </div>
            <p className="text-sm text-muted-foreground">Balance {f(0)}. Keep the lender's payoff letter for your mortgage file.</p>
          </div>

          <div className="space-y-3 rounded-lg border bg-card/60 p-4 backdrop-blur">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Loan 3004</h3>
              {loan.lenderZero ? <Badge className="gap-1"><CheckCircle2 className="h-3 w-3" />Paid Off</Badge> : <Badge variant="secondary">Pay by January 4, 2027</Badge>}
            </div>
            <dl className="space-y-1 text-sm tabular-nums">
              <div className="flex justify-between"><dt>Balance on December 29</dt><dd>{f(LOAN_3004_PAYOFF.balance)}</dd></div>
              <div className="flex justify-between"><dt>{p.quoted ? 'Interest in lender quote' : 'Estimated interest to January 4'}</dt><dd>{f(p.interest)}</dd></div>
              <div className="flex justify-between border-t pt-1 font-medium"><dt>{p.quoted ? 'Lender payoff quote' : 'Estimated payoff'}</dt><dd>{f(p.total)}</dd></div>
            </dl>
            <p className="text-sm text-muted-foreground">Paid from salary and quarterly fees, separate from your home closing cash.</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1"><Label htmlFor="vlp-quote" className="text-xs text-muted-foreground">Lender payoff quote</Label><Input id="vlp-quote" type="number" step="0.01" value={loan.quoteAmount ?? ''} onChange={e => set({ quoteAmount: e.target.value === '' ? null : Number(e.target.value) })} /></div>
              <div className="space-y-1"><Label htmlFor="vlp-quote-date" className="text-xs text-muted-foreground">Quote good through</Label><Input id="vlp-quote-date" type="date" value={loan.quoteGoodThrough} onChange={e => set({ quoteGoodThrough: e.target.value })} /></div>
            </div>
            <label className="flex items-center gap-2 text-sm"><Switch checked={loan.lenderZero} onCheckedChange={v => set({ lenderZero: v })} />Lender confirmed $0 balance</label>
          </div>
        </div>
      )}
    </section>
  );
}
