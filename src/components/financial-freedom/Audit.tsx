// Financial Freedom: calculation audit and payoff targets. Display only — every figure comes from src/lib/financialFreedom/plan.ts.
import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Kpi, Section, usd, monthLabel, thisMonth } from '@/components/real-estate/shared';
import { fillStrategy, type Loan, type Strategy, type IncomeContext } from '@/lib/financialFreedom/engine';
import { auditPlan, payoffTargets } from '@/lib/financialFreedom/plan';
import type { P2Props } from './Phase2';

const selectCls = 'h-9 rounded-md border border-input bg-background px-2 text-sm';
const yearsText = (months: number) => `${Math.floor(months / 12)} yr ${months % 12} mo`;
const Flag = ({ tone, children }: { tone: 'warn' | 'bad' | 'ok'; children: React.ReactNode }) => (
  <p className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${tone === 'bad' ? 'border-destructive/40 bg-destructive/10' : tone === 'warn' ? 'border-prism-amber/40 bg-prism-amber/10' : 'border-prism-teal/40 bg-prism-teal/10'}`}>
    {tone === 'ok' ? <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" /> : <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />}<span>{children}</span></p>);

/** The plans a page can be based on: each saved scenario, or every switched-on strategy. */
function useChoices(p: P2Props) {
  const live = p.results.filter((r) => !r.scenario.archived);
  const list = [...live.map((r) => ({ key: r.scenario.id, label: `${r.scenario.role ? `${r.scenario.role}: ` : ''}${r.scenario.name || 'Scenario'}`, ids: r.scenario.strategyIds, fill: r.need && r.need.amount > 0 ? fillStrategy(r.scenario.fill ?? 'MONTHLY', r.need.amount) : null })),
    { key: 'active', label: 'All switched-on payment strategies', ids: p.mortgageStrategies.map((s) => s.id), fill: null as Strategy | null }];
  const fallback = live.find((r) => r.scenario.role === 'Official')?.scenario.id ?? 'active';
  return { list, fallback };
}

export function CalculationAudit(p: P2Props) {
  const { list, fallback } = useChoices(p); const [pick, setPick] = useState(''); const id = useId();
  const choice = list.find((c) => c.key === pick) ?? list.find((c) => c.key === fallback)!;
  const a = useMemo(() => (p.loan ? auditPlan(p.loan, p.strategies, choice.ids, p.ctx, { asOf: thisMonth(), mortgageLabel: p.mortgageLabel, fill: choice.fill }) : null),
    [p.loan, p.strategies, choice.key, choice.fill?.amount, JSON.stringify(choice.ids), JSON.stringify(p.ctx), p.mortgageLabel]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p.loan || !a) return <>{p.noLoan}</>;
  const t = a.totals; const raiseUsed = a.sources.some((s) => s.status === 'INCLUDED' && s.frequency === 'Share of each raise');
  return (<div className="space-y-4">
    <div className="flex flex-wrap items-center gap-2"><Label htmlFor={id} className="text-xs text-muted-foreground">Plan being checked</Label>
      <select id={id} className={selectCls} value={choice.key} onChange={(e) => setPick(e.target.value)}>{list.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></div>
    {p.pending && <p className="rounded-md border border-border/50 bg-muted/40 px-3 py-2 text-sm">This home is <strong>Pending Closing</strong>, so every figure here is a projection from the planned loan. None of these payments has been made.</p>}
    {a.errors.map((e) => <Flag key={e} tone="bad"><strong>Calculation problem:</strong> {e}</Flag>)}
    {a.warnings.map((w) => <Flag key={w} tone="warn"><strong>Not in the calculation —</strong> {w}</Flag>)}
    {!a.errors.length && !a.warnings.length && <Flag tone="ok">Every switched-on contribution is included in this calculation, and the schedule adds up month by month.</Flag>}

    <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
      <Kpi label="Beginning principal balance" value={usd(t.beginningBalance, 2)} /><Kpi label="Ending principal balance" value={usd(t.endingBalance, 2)} sub={a.plan.paidOff ? 'Paid in full' : 'Not paid off'} />
      <Kpi label="Required principal and interest" value={usd(t.payment, 2)} sub={t.verifiedPayment ? 'From your statement' : 'Calculated from the loan'} /><Kpi label="Total extra principal" value={usd(t.totalExtra, 2)} />
      <Kpi label="Total interest paid" value={usd(t.interestPaid, 2)} sub={`Standard schedule: ${usd(t.standardInterest, 2)}`} /><Kpi label="Total interest avoided" value={usd(t.interestAvoided, 2)} />
      <Kpi label="Projected payoff" value={monthLabel(t.payoffMonth)} sub={`${t.payments} payments (${yearsText(t.payments)})`} /><Kpi label="Payments eliminated" value={String(t.paymentsEliminated)} sub={`Standard schedule ends ${monthLabel(t.standardPayoffMonth)}`} />
    </div>

    <Section title="Contribution sources" intro="Every payment strategy on record, what it adds, and whether the calculator used it. Change them in Payment Strategies or Scenario Lab.">
      {a.sources.length === 0 ? <p className="text-sm text-muted-foreground">No payment strategies yet. Add them in <Link className="underline" to={{ pathname: '/financial-freedom/strategies', search: p.search }}>Payment Strategies</Link>.</p> : (
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 pr-3">Source</th><th className="py-1 pr-3">Amount</th><th className="py-1 pr-3">How often</th><th className="py-1 pr-3">Next scheduled payment</th><th className="py-1 pr-3 text-right">First 12 months</th><th className="py-1 pr-3 text-right">Whole plan</th><th className="py-1">In the calculation?</th></tr></thead>
          <tbody>{a.sources.map((s) => <tr key={s.id} className="border-t border-border/40 align-top"><td className="py-1.5 pr-3">{s.name}{s.source && s.source !== s.name && <span className="block text-[11px] text-muted-foreground">{s.source}</span>}</td><td className="py-1.5 pr-3">{s.terms}</td><td className="py-1.5 pr-3">{s.frequency}</td>
            <td className="py-1.5 pr-3">{s.nextMonth ? `${monthLabel(s.nextMonth)} · ${usd(s.nextAmount, 2)}` : 'None'}</td><td className="py-1.5 pr-3 text-right tabular-nums">{usd(s.firstYear, 2)}</td><td className="py-1.5 pr-3 text-right tabular-nums">{usd(s.total, 2)}</td>
            <td className="py-1.5">{s.status === 'INCLUDED' ? <Badge variant="outline" className="border-prism-teal/50">Included</Badge> : s.status === 'OFF' ? <Badge variant="outline">{s.reason}</Badge> : <><Badge variant="destructive">Left out</Badge><span className="block text-[11px] text-muted-foreground mt-0.5">{s.reason}</span></>}</td></tr>)}</tbody></table></div>)}
      <p className="text-[11px] text-muted-foreground mt-2">Payments are shown in the month they are scheduled. A payment larger than what is still owed is trimmed in the final month.</p>
    </Section>

    <Section title="Year by year" intro="Contributions for each year and running totals, with the balance at the start and end of each year.">
      <div className="overflow-x-auto"><table className="w-full text-sm tabular-nums"><thead><tr className="text-xs text-muted-foreground"><th className="py-1 pr-3 text-left">Year</th><th className="py-1 pr-3 text-right">Beginning balance</th><th className="py-1 pr-3 text-right">Scheduled principal</th><th className="py-1 pr-3 text-right">Interest</th><th className="py-1 pr-3 text-right">Extra principal</th><th className="py-1 pr-3 text-right">Extra, running total</th><th className="py-1 pr-3 text-right">Raises so far / month</th><th className="py-1 text-right">Ending balance</th></tr></thead>
        <tbody>{a.years.map((y) => <tr key={y.year} className="border-t border-border/40"><td className="py-1.5 pr-3">{y.year}</td><td className="py-1.5 pr-3 text-right">{usd(y.opening, 2)}</td><td className="py-1.5 pr-3 text-right">{usd(y.principal, 2)}</td><td className="py-1.5 pr-3 text-right">{usd(y.interest, 2)}</td><td className="py-1.5 pr-3 text-right">{usd(y.extra, 2)}</td><td className="py-1.5 pr-3 text-right">{usd(y.cumulativeExtra, 2)}</td><td className="py-1.5 pr-3 text-right">{usd(y.cumulativeRaise, 2)}</td><td className="py-1.5 text-right">{usd(y.balance, 2)}</td></tr>)}</tbody></table></div>
      <p className="text-[11px] text-muted-foreground mt-2">"Raises so far" is the after-tax monthly pay increase added up since the first payment{raiseUsed ? '' : '; this plan does not send any of it to the mortgage'}. Future raises are estimates until you enter the actual amounts in Financial Discovery.</p>
    </Section>
  </div>);
}

/** Extra principal needed for each payoff target. Shared by Financial Freedom and Real Estate. */
const NONE: Strategy[] = [];
export function TargetTable({ loan, strategies = NONE, ctx = {}, surplus }: { loan: Loan; strategies?: Strategy[]; ctx?: IncomeContext; surplus?: number | null }) {
  const [custom, setCustom] = useState<number | null>(null); const id = useId();
  const t = useMemo(() => payoffTargets(loan, strategies, ctx, custom), [JSON.stringify(loan), strategies, JSON.stringify(ctx), custom]); // eslint-disable-line react-hooks/exhaustive-deps
  return (<div className="space-y-3">
    <div className="flex flex-wrap items-end gap-2"><div><Label htmlFor={id} className="text-xs">Your own target, in years</Label><Input id={id} type="number" min={1} max={40} step={0.5} className="w-40" value={custom ?? ''} placeholder="For example 8" onChange={(e) => setCustom(e.target.value === '' ? null : Math.min(40, Math.max(0, +e.target.value)))} /></div></div>
    <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 pr-3">Target</th><th className="py-1 pr-3">Desired payoff</th><th className="py-1 pr-3 text-right">Extra every month</th><th className="py-1 pr-3 text-right">or once a year</th><th className="py-1 pr-3">Calculated payoff</th><th className="py-1 pr-3 text-right">Interest avoided</th>{surplus != null && <th className="py-1">Fits your surplus?</th>}</tr></thead>
      <tbody>{t.rows.map((r) => <tr key={r.key} className="border-t border-border/40"><td className="py-1.5 pr-3 font-medium">{r.label} <span className="font-normal text-muted-foreground">· {r.years} years</span></td><td className="py-1.5 pr-3">{monthLabel(r.desiredMonth)}</td>
        <td className="py-1.5 pr-3 text-right tabular-nums">{!r.reachable ? 'Cannot be reached' : r.alreadyMet ? 'Nothing more' : usd(r.monthly, 2)}</td><td className="py-1.5 pr-3 text-right tabular-nums">{!r.annualReachable ? 'Cannot be reached' : r.alreadyMet ? 'Nothing more' : usd(r.annual, 2)}</td>
        <td className="py-1.5 pr-3">{r.reachable ? <>{monthLabel(r.calculatedMonth)}{r.calculatedMonth < r.desiredMonth && <span className="block text-[11px] text-muted-foreground">{yearsText(r.months)} — sooner than the target</span>}</> : 'Not reached'}</td>
        <td className="py-1.5 pr-3 text-right tabular-nums">{usd(r.interestAvoided)}</td>
        {surplus != null && <td className="py-1.5 text-xs">{r.alreadyMet ? 'Yes' : r.monthly > surplus ? <span className="text-prism-amber">{usd(r.monthly - surplus, 2)} more a month needed</span> : 'Within current surplus'}</td>}</tr>)}</tbody></table></div>
    <p className="text-[11px] text-muted-foreground">The desired payoff is the date you are aiming for. The calculated payoff is when the loan actually ends with that extra monthly amount. The yearly amount is paid each December.</p>
  </div>);
}

export function PayoffTargets(p: P2Props) {
  const { list, fallback } = useChoices(p); const [pick, setPick] = useState(''); const id = useId();
  const key = pick || (fallback === 'active' && !p.mortgageStrategies.length ? 'standard' : fallback); const choice = list.find((c) => c.key === key);
  const strategies = useMemo(() => { if (!choice) return [] as Strategy[]; const picked = p.mortgageStrategies.filter((s) => choice.ids.includes(s.id)); return choice.fill ? [...picked, choice.fill] : picked; },
    [choice?.key, choice?.fill?.amount, p.mortgageStrategies]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p.loan) return <>{p.noLoan}</>;
  return (<div className="space-y-4">
    <Section title="Payoff targets" intro="How much more principal each target needs, on top of the plan you pick. Nothing here is saved or scheduled — build a scenario in Scenario Lab to keep one.">
      <div className="flex flex-wrap items-center gap-2 mb-3"><Label htmlFor={id} className="text-xs text-muted-foreground">On top of</Label>
        <select id={id} className={selectCls} value={key} onChange={(e) => setPick(e.target.value)}><option value="standard">The standard payment only</option>{list.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></div>
      <TargetTable loan={p.loan} strategies={strategies} ctx={p.ctx} surplus={key === 'standard' ? p.ctx.surplus ?? null : undefined} />
      {key !== 'standard' && <p className="text-[11px] text-muted-foreground mt-2">Affordability is checked against your monthly surplus only when the comparison starts from the standard payment, because your plan already uses part of it.</p>}
    </Section>
  </div>);
}
