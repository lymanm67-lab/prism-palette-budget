// Financial Freedom Intelligence (Phase 2): Principal Timing, Opportunity Cost, Debt Optimizer and Plan Check.
import { useId, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertTriangle, CheckCircle2, ArrowUp, ArrowDown, Info } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { toast } from 'sonner';
import { Kpi, Section, usd, monthLabel, thisMonth, COLORS } from '@/components/real-estate/shared';
import { debtEnded, type REState } from '@/lib/realEstate/engine';
import { project, fillStrategy, KIND_LABEL, type Loan, type Strategy, type IncomeContext, type DiscoveryProfile, type runScenario } from '@/lib/financialFreedom/engine';
import {
  principalTiming, timingOptions, compareTiming, compareOptions, compareMethods, detectConflicts, stressTest, stressActive, paymentFor,
  DEFAULT_SETS, METHOD_LABEL, METHOD_HELP, type OppInput, type OppDebt, type AssumptionSet, type OptDebt, type Stress, type Conflict, type ConflictInput,
} from '@/lib/financialFreedom/optimize';

export interface Planning {
  timing: { amount?: number | null; custom?: string; plan?: string };
  opp: OppInput & { returns?: (number | null)[] };
  opt: { extra?: number | null; returnPct?: number | null; horizonYears?: number | null; order?: string[] };
  stress: Stress; stressPlan?: string;
}
export const EMPTY_PLANNING: Planning = { timing: {}, opp: { years: 10 }, opt: {}, stress: {} };
type ScenarioResult = ReturnType<typeof runScenario>;
export interface P2Props {
  demo: boolean; loan: Loan | null; mortgageLabel: string; pending: boolean; strategies: Strategy[]; mortgageStrategies: Strategy[];
  setStrategies: (fn: (list: Strategy[]) => Strategy[]) => void; ctx: IncomeContext; results: ScenarioResult[]; re: REState; prof: DiscoveryProfile;
  plan: Planning; setPlan: (fn: (p: Planning) => Planning) => void; noLoan: React.ReactNode; search: string;
}

const n0 = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const k = (v: number) => `$${Math.round(v / 1000)}k`;
const selectCls = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';
const ym = (v?: string | null) => (v && /^\d{4}-\d{2}/.test(v) ? v.slice(0, 7) : null);
const yearsText = (months: number) => `${Math.floor(months / 12)} yr ${months % 12} mo`;
const numIn = (v: string) => (v === '' ? null : +v);
function Fld({ label, hint, children }: { label: string; hint?: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return <div><Label htmlFor={id} className="text-xs">{label}</Label>{children(id)}{hint && <p className="text-[10px] text-muted-foreground mt-0.5">{hint}</p>}</div>;
}
function Num({ label, hint, value, onChange, placeholder }: { label: string; hint?: string; value: number | null | undefined; onChange: (v: number | null) => void; placeholder?: string }) {
  return <Fld label={label} hint={hint}>{(id) => <Input id={id} type="number" value={value ?? ''} placeholder={placeholder} onChange={(e) => onChange(numIn(e.target.value))} />}</Fld>;
}
const Note = ({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'info' | 'warn' | 'bad' }) => (
  <p className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${tone === 'bad' ? 'border-destructive/40 bg-destructive/10' : tone === 'warn' ? 'border-prism-amber/40 bg-prism-amber/10' : 'border-border/50 bg-muted/40'}`}>
    {tone === 'info' ? <Info className="h-4 w-4 mt-0.5 shrink-0" /> : <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />}<span>{children}</span></p>);

/** The month a payment made today would be applied: this month, or the first payment month for a loan that has not started. */
const nowMonth = (loan: Loan) => (thisMonth() > loan.start ? thisMonth() : loan.start);
function planChoices(p: P2Props) {
  const live = p.results.filter((r) => !r.scenario.archived);
  const list: { key: string; label: string; strategies: Strategy[] }[] = [{ key: 'standard', label: 'Standard schedule (no extra payments)', strategies: [] }, { key: 'active', label: 'All active payment strategies', strategies: p.mortgageStrategies }];
  for (const r of live) { const picked = p.mortgageStrategies.filter((s) => r.scenario.strategyIds.includes(s.id));
    list.push({ key: r.scenario.id, label: `${r.scenario.role ? `${r.scenario.role}: ` : ''}${r.scenario.name}`, strategies: r.need && r.need.amount > 0 ? [...picked, fillStrategy(r.scenario.fill ?? 'MONTHLY', r.need.amount)] : picked }); }
  const official = live.find((r) => r.scenario.role === 'Official')?.scenario.id;
  return { list, fallback: official ?? (p.mortgageStrategies.length ? 'active' : 'standard') };
}
function PlanSelect({ p, value, onChange, label = 'Based on' }: { p: P2Props; value?: string; onChange: (v: string) => void; label?: string }) {
  const { list, fallback } = planChoices(p); const cur = list.some((x) => x.key === value) ? value! : fallback;
  return <Fld label={label}>{(id) => <select id={id} className={selectCls} value={cur} onChange={(e) => onChange(e.target.value)}>{list.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select>}</Fld>;
}
const chosen = (p: P2Props, value?: string) => { const { list, fallback } = planChoices(p); return list.find((x) => x.key === value) ?? list.find((x) => x.key === fallback)!; };

// ---- Principal Timing ----
export function PrincipalTiming(p: P2Props) {
  const { loan, plan, setPlan } = p; const t = plan.timing ?? {}; const set = (patch: Partial<Planning['timing']>) => setPlan((x) => ({ ...x, timing: { ...x.timing, ...patch } }));
  const base = chosen(p, t.plan); const amount = n0(t.amount);
  const rows = useMemo(() => (loan && amount > 0 ? compareTiming(loan, amount, timingOptions(nowMonth(loan), t.custom), base.strategies, p.ctx) : []), [loan, amount, t.custom, base.key, JSON.stringify(base.strategies), JSON.stringify(p.ctx)]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!loan) return <>{p.noLoan}</>;
  const now = rows[0]?.result; const posting = p.prof.mortgage?.postingRules;
  return (<div className="space-y-4">
    <Section title="When should an extra payment go in?" intro="Enter money you already have and see what paying it now, later, or on a set date does to the interest you will pay.">
      <div className="grid gap-3 sm:grid-cols-3">
        <Num label="Amount available now" value={t.amount} onChange={(v) => set({ amount: v })} hint="Only money that is already in hand" />
        <Fld label="Custom payment month">{(id) => <Input id={id} type="month" value={t.custom ?? ''} onChange={(e) => set({ custom: e.target.value })} />}</Fld>
        <PlanSelect p={p} value={t.plan} onChange={(v) => set({ plan: v })} label="Measured against" />
      </div>
      <p className="text-xs text-muted-foreground mt-3"><strong>Scheduled monthly estimate.</strong> {posting ? 'Your lender\'s posting rules are noted in Financial Discovery, but this calculator' : 'Your lender\'s daily interest and payment-posting rules are not on record, so this calculator'} treats 30, 60 and 90 days as one, two and three payment months.{p.pending ? ' The loan has not started, so "now" means alongside the first payment.' : ''}</p>
    </Section>
    {!now ? <p className="text-sm text-muted-foreground">Enter an amount to see the comparison.</p> : (<>
      <Section title={`Paying ${usd(now.applied, 2)} in ${monthLabel(now.month)}`}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi label="Principal balance before this payment" value={usd(now.balanceBefore, 2)} />
          <Kpi label="This regular payment" value={`${usd(now.thisPrincipal, 2)} principal`} sub={`${usd(now.thisInterest, 2)} interest`} />
          <Kpi label="Next scheduled payment" value={`${usd(now.nextPrincipal, 2)} principal`} sub={`${usd(now.nextInterest, 2)} interest`} />
          <Kpi label="Original schedule lines advanced" value={String(now.linesAdvanced)} sub={`Those lines hold ${usd(now.upcomingPrincipal, 2)} of principal`} />
          <Kpi label="Future interest avoided" value={usd(now.interestAvoided, 2)} sub={`${usd(now.perDollar, 2)} for each extra dollar`} />
          <Kpi label="Payment months removed" value={String(now.monthsEliminated)} sub="From the end of the loan" />
          <Kpi label="Revised payoff" value={monthLabel(now.payoffMonth)} sub={`Was ${monthLabel(now.planPayoffMonth)}`} />
          <Kpi label="Cost of waiting 90 days" value={usd(rows.find((r) => r.key === 'd90')?.costOfWaiting ?? 0, 2)} sub="Interest avoided now, less in 90 days" />
        </div>
        {now.applied < amount && <p className="text-xs text-muted-foreground mt-2">Only {usd(now.applied, 2)} is still owed, so the rest is not applied.</p>}
        <p className="text-xs text-muted-foreground mt-3">Moving ahead on the schedule does not let you skip a required monthly payment. Every regular payment still falls due; the loan simply ends sooner, as long as those payments continue.</p>
      </Section>
      <Section title="Pay now or later">
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 pr-3">Option</th><th className="py-1 pr-3">Payment month</th><th className="py-1 pr-3 text-right">Lifetime interest avoided</th><th className="py-1 pr-3 text-right">Cost of waiting</th><th className="py-1 text-right">Payoff</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.key} className="border-t border-border/40"><td className="py-1.5 pr-3">{r.label}</td><td className="py-1.5 pr-3">{monthLabel(r.month)}</td><td className="py-1.5 pr-3 text-right tabular-nums">{r.result ? usd(r.result.interestAvoided) : 'Outside the loan'}</td><td className="py-1.5 pr-3 text-right tabular-nums">{r.costOfWaiting == null ? '' : r.costOfWaiting > 0 ? usd(r.costOfWaiting) : 'None'}</td><td className="py-1.5 text-right">{r.result ? monthLabel(r.result.payoffMonth) : ''}</td></tr>)}</tbody></table></div>
        <div className="h-56 mt-3"><ResponsiveContainer width="100%" height="100%"><BarChart data={rows.filter((r) => r.result).map((r) => ({ name: r.label, saved: r.result!.interestAvoided }))}><CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} /><XAxis dataKey="name" fontSize={11} /><YAxis tickFormatter={k} fontSize={11} width={48} /><Tooltip formatter={(v: number) => usd(v)} /><Bar isAnimationActive={false} dataKey="saved" name="Interest avoided" fill={COLORS[1]} /></BarChart></ResponsiveContainer></div>
      </Section>
    </>)}
  </div>);
}

// ---- Opportunity Cost ----
function debtChoices(p: P2Props): { opp: OppDebt[]; opt: OptDebt[]; start: string } {
  const { loan, re, prof } = p; const opp: OppDebt[] = []; const opt: OptDebt[] = []; const start = loan ? nowMonth(loan) : thisMonth();
  if (loan) { const bal = start > loan.start ? project(loan).rows.find((r) => r.month === start)?.opening ?? 0 : n0(loan.balance); const pay = paymentFor(loan);
    opp.push({ key: 'mortgage', label: p.mortgageLabel, balance: bal, ratePct: n0(loan.ratePct), payment: pay, mortgage: true });
    opt.push({ id: 'mortgage', label: p.mortgageLabel, balance: bal, ratePct: n0(loan.ratePct), payment: pay, secured: true, variable: !p.demo && re.properties.some((x) => x.rateType === 'Variable') }); }
  if (!p.demo) for (const d of re.debts) { if (debtEnded(d) || !(n0(d.balance) > 0)) continue; const x = prof.debtDetails?.[d.id] ?? {};
    const forgiveness = ym(x.forgivenessDate) ?? (d.status === 'Forgiveness pending' ? ym(d.expectedEnd) : null); const notes: string[] = [];
    if (d.status === 'Forgiveness pending' || x.forgivenessEligible) notes.push('Awaiting forgiveness: extra payments may only reduce the amount forgiven.');
    if (x.interestToRetirement) notes.push('Its interest is paid back into your own retirement account, so the real cost is lower than the rate shown.');
    if (x.prepaymentPenalty) notes.push('A prepayment penalty is recorded and is not included.');
    if (d.rate == null) notes.push('No rate is recorded, so it is treated as 0%.');
    opp.push({ key: d.id, label: d.label, balance: n0(d.balance), ratePct: n0(d.rate), payment: n0(d.payment), note: notes.join(' ') || undefined });
    opt.push({ id: d.id, label: d.label, balance: n0(d.balance), ratePct: n0(d.rate), payment: n0(d.payment), promoRatePct: typeof x.promoRate === 'number' ? x.promoRate : null, promoEnds: ym(x.promoEnds), forgivenessMonth: forgiveness, noPrepay: x.prepaymentPenalty === true, business: /business|sba/i.test(`${d.kind ?? ''} ${d.label}`) }); }
  return { opp, opt, start };
}
export function OpportunityCost(p: P2Props) {
  const { plan, setPlan } = p; const o = plan.opp ?? {}; const set = (patch: Partial<Planning['opp']>) => setPlan((x) => ({ ...x, opp: { ...x.opp, ...patch } }));
  const sets: AssumptionSet[] = DEFAULT_SETS.map((s, i) => ({ ...s, returnPct: o.returns?.[i] ?? s.returnPct }));
  const debts = debtChoices(p).opp; const ready = (n0(o.amount) > 0 || n0(o.monthly) > 0) && n0(o.years) > 0;
  const cmp = useMemo(() => (ready ? compareOptions(o, debts, sets) : null), [JSON.stringify(o), JSON.stringify(debts)]); // eslint-disable-line react-hooks/exhaustive-deps
  const lowReserve = p.prof.goals?.minReserve != null && p.prof.goals?.emergencyBalance != null && n0(p.prof.goals.emergencyBalance) < n0(p.prof.goals.minReserve);
  return (<div className="space-y-4">
    <Section title="What else could this money do?" intro="Every option uses the same starting amount, the same monthly contribution and the same number of years.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Num label="Amount available" value={o.amount} onChange={(v) => set({ amount: v })} />
        <Num label="Added each month" value={o.monthly} onChange={(v) => set({ monthly: v })} />
        <Num label="Years to compare" value={o.years} onChange={(v) => set({ years: v })} />
        <Num label="Savings account rate %" value={o.cashRatePct} onChange={(v) => set({ cashRatePct: v })} hint="Blank leaves out the hold-as-cash option" />
        <Num label="Investment fees % a year" value={o.feePct} onChange={(v) => set({ feePct: v })} />
        <Num label="Tax on investment gains %" value={o.taxPct} onChange={(v) => set({ taxPct: v })} />
        <Num label="Inflation % a year" value={o.inflationPct} onChange={(v) => set({ inflationPct: v })} />
        <Num label="Employer match on invested money %" value={o.matchPct} onChange={(v) => set({ matchPct: v })} hint="Only if investing it would earn a match" />
        {DEFAULT_SETS.map((s, i) => <Num key={s.key} label={`${s.label} return % a year`} value={o.returns?.[i] ?? null} placeholder={String(s.returnPct)} onChange={(v) => set({ returns: DEFAULT_SETS.map((_, j) => (j === i ? v : o.returns?.[j] ?? null)) })} />)}
      </div>
    </Section>
    {lowReserve && <Note tone="warn">Your emergency savings are below the minimum you set in Financial Discovery. Money sent to principal or a debt cannot be taken back out; the liquid options keep it within reach.</Note>}
    {!cmp ? <p className="text-sm text-muted-foreground">Enter an amount and a number of years to compare the options.</p> : (<>
      <Section title={`After ${n0(o.years)} years on ${usd(cmp.contributed)} of your money`} intro="Totals are after fees and the tax you entered. Home equity and debt reduction are shown apart from money you could spend.">
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 pr-3">Option</th><th className="py-1 pr-3">Access</th>{cmp.sets.map((s) => <th key={s.key} className="py-1 pr-3 text-right">{s.label} ({s.returnPct}%)</th>)}</tr></thead>
          <tbody>{cmp.rows.map((r) => <tr key={r.key} className="border-t border-border/40 align-top"><td className="py-1.5 pr-3">{r.label}{r.note && <p className="text-[11px] text-muted-foreground max-w-xs">{r.note}</p>}</td><td className="py-1.5 pr-3 text-xs text-muted-foreground">{r.liquidity}</td>
            {r.values.map((v, i) => <td key={i} className="py-1.5 pr-3 text-right tabular-nums">{usd(v.total)}<p className="text-[11px] text-muted-foreground">{r.kind === 'INVEST' || r.kind === 'CASH' ? `growth ${usd(v.growth)}` : `${usd(v.interestAvoided)} interest avoided${v.liquid > 0 ? ` · ${usd(v.liquid)} liquid` : ''}`}</p>{n0(o.inflationPct) > 0 && <p className="text-[11px] text-muted-foreground">{usd(v.todayDollars)} in today's dollars</p>}</td>)}</tr>)}</tbody></table></div>
        <div className="h-64 mt-3"><ResponsiveContainer width="100%" height="100%"><BarChart data={cmp.rows.map((r) => ({ name: r.label, liquid: r.values[1].liquid, locked: r.values[1].illiquid }))}><CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} /><XAxis dataKey="name" fontSize={10} interval={0} tickFormatter={(v: string) => (v.length > 22 ? `${v.slice(0, 21)}…` : v)} /><YAxis tickFormatter={k} fontSize={11} width={48} /><Tooltip formatter={(v: number) => usd(v)} /><Legend />
          <Bar isAnimationActive={false} dataKey="liquid" name="Liquid balance" stackId="a" fill={COLORS[1]} /><Bar isAnimationActive={false} dataKey="locked" name="Home equity or debt reduction" stackId="a" fill={COLORS[3]} /></BarChart></ResponsiveContainer></div>
        <p className="text-[11px] text-muted-foreground">Chart uses the {cmp.sets[1].label.toLowerCase()} assumption.</p>
      </Section>
      <Section title="How to read this">
        <ul className="list-disc pl-5 text-sm text-muted-foreground space-y-1">
          <li>For a debt, the figure is how much less you would owe than on the regular schedule: your own money plus the interest it avoided. Neither is counted twice.</li>
          <li>If a debt is cleared inside the period, the payment it frees and your monthly contribution are invested for the rest of it.</li>
          <li>Interest avoided is certain while the debt is outstanding; investment returns are not. The three return figures are assumptions, not forecasts, and investments can lose value.</li>
          <li>Home equity can only be reached by selling or borrowing against the home.</li>
        </ul>
      </Section>
    </>)}
  </div>);
}

// ---- Debt Optimizer ----
export function DebtOptimizer(p: P2Props) {
  const { plan, setPlan, ctx } = p; const o = plan.opt ?? {}; const set = (patch: Partial<Planning['opt']>) => setPlan((x) => ({ ...x, opt: { ...x.opt, ...patch } }));
  const { opt: debts, start } = debtChoices(p);
  const order = [...(o.order ?? []).filter((id) => debts.some((d) => d.id === id)), ...debts.map((d) => d.id).filter((id) => !(o.order ?? []).includes(id))];
  const extra = o.extra ?? Math.max(0, n0(ctx.surplus)); const returnPct = o.returnPct ?? 7; const years = o.horizonYears ?? 10;
  const runs = useMemo(() => (debts.length ? compareMethods(debts, extra, { start, order, investReturnPct: returnPct, horizonMonths: Math.round(years * 12) }) : []), [JSON.stringify(debts), extra, start, order.join(','), returnPct, years]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!debts.length) return <>{p.noLoan}</>;
  const move = (id: string, by: number) => { const i = order.indexOf(id); const j = i + by; if (j < 0 || j >= order.length) return; const next = [...order]; [next[i], next[j]] = [next[j], next[i]]; set({ order: next }); };
  const leastInterest = Math.min(...runs.map((r) => r.totalInterest)); const bestPosition = Math.max(...runs.map((r) => r.position));
  const flags = (d: OptDebt) => [d.secured && 'Secured', d.business && 'Business', d.variable && 'Variable rate', d.promoRatePct != null && d.promoEnds && `${d.promoRatePct}% until ${monthLabel(d.promoEnds)}`, d.forgivenessMonth && `Forgiveness expected ${monthLabel(d.forgivenessMonth)}`, d.noPrepay && 'Prepayment penalty'].filter(Boolean) as string[];
  return (<div className="space-y-4">
    <Section title="Which debt should extra money go to first?" intro="Each method gets the same money every month: all regular payments plus your extra amount. When a debt ends, its payment rolls to the next one; once everything is paid, the money is invested.">
      <div className="grid gap-3 sm:grid-cols-3">
        <Num label="Extra each month" value={o.extra} placeholder={String(Math.max(0, n0(ctx.surplus)))} onChange={(v) => set({ extra: v })} hint={ctx.surplus != null ? `Blank uses your recorded surplus of ${usd(ctx.surplus, 2)}` : 'No surplus is recorded; blank uses $0'} />
        <Num label="Investment return % a year" value={o.returnPct} placeholder="7" onChange={(v) => set({ returnPct: v })} hint="An assumption, not a forecast" />
        <Num label="Compare after (years)" value={o.horizonYears} placeholder="10" onChange={(v) => set({ horizonYears: v })} />
      </div>
    </Section>
    <Section title="Debts included" intro={p.demo ? 'The demonstration holds only the example mortgage.' : `From ${monthLabel(start)}. The mortgage and plan debts come from Real Estate & Home Equity; special terms come from Financial Discovery.`}>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 pr-3">Your order</th><th className="py-1 pr-3">Debt</th><th className="py-1 pr-3 text-right">Balance</th><th className="py-1 pr-3 text-right">Rate</th><th className="py-1 pr-3 text-right">Payment</th><th className="py-1">Special terms</th></tr></thead>
        <tbody>{order.map((id, i) => { const d = debts.find((x) => x.id === id)!; return (<tr key={id} className="border-t border-border/40"><td className="py-1 pr-3 whitespace-nowrap">{i + 1}<Button size="sm" variant="ghost" className="h-7 px-1 ml-1" aria-label={`Move ${d.label} up`} disabled={i === 0} onClick={() => move(id, -1)}><ArrowUp className="h-3.5 w-3.5" /></Button><Button size="sm" variant="ghost" className="h-7 px-1" aria-label={`Move ${d.label} down`} disabled={i === order.length - 1} onClick={() => move(id, 1)}><ArrowDown className="h-3.5 w-3.5" /></Button></td>
          <td className="py-1 pr-3">{d.label}</td><td className="py-1 pr-3 text-right tabular-nums">{usd(d.balance, 2)}</td><td className="py-1 pr-3 text-right tabular-nums">{p.re.debts.some((x) => x.id === d.id && x.rate == null) ? 'Not recorded' : `${d.ratePct}%`}</td><td className="py-1 pr-3 text-right tabular-nums">{usd(d.payment, 2)}</td><td className="py-1"><div className="flex flex-wrap gap-1">{flags(d).map((f) => <Badge key={f} variant="outline">{f}</Badge>)}</div></td></tr>); })}</tbody></table></div>
    </Section>
    <Section title="Methods compared" intro={`${usd(runs[0]?.monthlyBudget ?? 0, 2)} a month in total under every method.`}>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 pr-3">Method</th><th className="py-1 pr-3">Extra money goes to</th><th className="py-1 pr-3">Debt-free</th><th className="py-1 pr-3 text-right">Total interest</th><th className="py-1 pr-3">First payment freed</th><th className="py-1 text-right">Position after {years} yr</th></tr></thead>
        <tbody>{runs.map((r) => <tr key={r.method} className="border-t border-border/40 align-top"><td className="py-1.5 pr-3"><span className="font-medium">{METHOD_LABEL[r.method]}</span><p className="text-[11px] text-muted-foreground max-w-[16rem]">{METHOD_HELP[r.method]}</p></td>
          <td className="py-1.5 pr-3 text-xs">{r.order.length ? r.order.join(' → ') : 'Nothing: all of it is invested'}</td><td className="py-1.5 pr-3 whitespace-nowrap">{r.debtFreeMonth ? <>{monthLabel(r.debtFreeMonth)}<p className="text-[11px] text-muted-foreground">{yearsText(r.months!)}</p></> : 'Beyond 60 years'}</td>
          <td className="py-1.5 pr-3 text-right tabular-nums">{usd(r.totalInterest)}{r.totalInterest === leastInterest && <p className="text-[11px] text-prism-teal">Least interest</p>}{r.forgiven > 0 && <p className="text-[11px] text-muted-foreground">{usd(r.forgiven)} forgiven</p>}</td>
          <td className="py-1.5 pr-3 text-xs">{r.firstRelease ? `${usd(r.firstRelease.payment)} a month from ${monthLabel(r.firstRelease.month)} (${r.firstRelease.label}${r.firstRelease.forgiven ? ', forgiven' : ''})` : 'None'}</td>
          <td className="py-1.5 text-right tabular-nums">{usd(r.position)}{r.position === bestPosition && <p className="text-[11px] text-prism-teal">Strongest position</p>}<p className="text-[11px] text-muted-foreground">{usd(r.investedAtHorizon)} invested · {usd(r.remainingAtHorizon)} owed</p></td></tr>)}</tbody></table></div>
      <p className="text-xs text-muted-foreground mt-3">Position is the invested balance less the debt still owed after {years} years; it leaves out home value and your other savings. Forgiveness dates are expectations, not guarantees. Variable rates are held at today's rate, and debts with a prepayment penalty receive only their regular payment.</p>
    </Section>
  </div>);
}

// ---- Plan Check: funding conflicts, affordability and stress tests ----
export function conflictInput(p: Pick<P2Props, 'demo' | 'loan' | 'strategies' | 'ctx' | 'prof' | 're'>): ConflictInput {
  const rule = p.re.rules.find((r) => /refund/i.test(r.source ?? '')); const g = p.prof.goals ?? {};
  return { loan: p.loan, strategies: p.strategies, ctx: p.ctx, refunds: p.demo ? [] : p.prof.refundYears ?? [], refundEstimate: p.demo ? null : rule?.annualEstimate ?? null, reserve: p.demo ? {} : { balance: g.emergencyBalance ?? null, minimum: g.minReserve ?? null } };
}
const STRESS_FIELDS: { key: keyof Stress; label: string; type?: 'month'; hint?: string }[] = [
  { key: 'noRefundYear', label: 'No tax refund in year', hint: 'e.g. 2028' }, { key: 'skipQuarterlyYear', label: 'Quarterly payments missed in year' }, { key: 'raisePct', label: 'Yearly raise falls to %' },
  { key: 'contributionChangePct', label: 'Household contributions change by %', hint: 'e.g. -50 for half' }, { key: 'incomeLossPct', label: 'Take-home pay drops by %' }, { key: 'incomeLossFrom', label: 'Income drop starts', type: 'month' },
  { key: 'incomeLossMonths', label: 'Income drop lasts (months)' }, { key: 'emergencyAmount', label: 'Unexpected emergency expense' }, { key: 'emergencyMonth', label: 'Emergency month', type: 'month' },
  { key: 'housingIncrease', label: 'Property tax and insurance rise by, a month' }, { key: 'housingFrom', label: 'Higher housing costs start', type: 'month' }, { key: 'rateIncreasePct', label: 'Loan rate rises by (points)', hint: 'For variable-rate loans' },
  { key: 'projectAmount', label: 'Home improvement to fund' }, { key: 'projectMonth', label: 'Home improvement month', type: 'month' }, { key: 'retirementAge', label: 'Retire at age', hint: 'Earlier or later than planned' },
];
export function PlanCheck(p: P2Props) {
  const { loan, plan, setPlan, strategies, setStrategies, ctx, prof } = p; const s = plan.stress ?? {};
  const check = useMemo(() => detectConflicts(conflictInput(p)), [loan, strategies, JSON.stringify(ctx), prof, p.re, p.demo]); // eslint-disable-line react-hooks/exhaustive-deps
  const base = chosen(p, plan.stressPlan); const reserve = p.demo ? null : prof.goals?.emergencyBalance ?? null; const minReserve = p.demo ? null : prof.goals?.minReserve ?? null;
  const active = stressActive(s);
  const st = useMemo(() => (loan && active ? stressTest(loan, base.strategies, ctx, s, { reserve, minReserve, birthDate: p.demo ? null : p.re.birthDate || null }) : null), [loan, active, JSON.stringify(s), base.key, JSON.stringify(base.strategies), JSON.stringify(ctx), reserve, minReserve]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = (id: string) => { const x = strategies.find((y) => y.id === id); return x?.name?.trim() || (x?.kind ? KIND_LABEL[x.kind] : 'strategy'); };
  const upd = (id: string, patch: Partial<Strategy>, msg: string) => { setStrategies((list) => (list ?? []).map((x) => (x.id === id ? { ...x, ...patch } : x))); toast.success(msg); };
  const edit = { pathname: '/financial-freedom/strategies', search: p.search }; const live = p.results.filter((r) => !r.scenario.archived);
  const fixes = (c: Conflict) => {
    if (c.fix === 'DEDUPE') return (<><Button size="sm" variant="outline" onClick={() => { setStrategies((list) => (list ?? []).filter((x) => x.id !== c.strategyIds[0])); toast.success('Duplicate removed'); }}>Remove the duplicate</Button><Button size="sm" variant="ghost" onClick={() => upd(c.strategyIds[0], { distinct: true }, 'Counted as a separate payment')}>They are separate payments</Button></>);
    if (c.fix === 'PAUSE') return (<>{c.strategyIds.map((id) => <Button key={id} size="sm" variant="outline" onClick={() => upd(id, { active: false }, 'Strategy paused')}>Pause “{name(id)}”</Button>)}<Button asChild size="sm" variant="ghost"><Link to={edit}>Change the amounts</Link></Button></>);
    if (c.fix === 'DISCOVERY') return <Button asChild size="sm" variant="outline"><Link to={p.demo ? edit : { pathname: '/financial-freedom/discovery', search: `?step=${c.step}` }}>{p.demo ? 'Review strategies' : 'Update in Financial Discovery'}</Link></Button>;
    return <Button asChild size="sm" variant="outline"><Link to={edit}>Edit in Payment Strategies</Link></Button>;
  };
  return (<div className="space-y-4">
    <Section title="Funding check" intro="Runs on every payment strategy before you rely on a plan: the same money counted twice, payments larger than your surplus, lump payments due before they are saved, thin reserves and missing details.">
      {check.ok ? <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 text-prism-teal" />No funding conflicts found in what could be checked.</p> :
        <ul className="space-y-3">{check.conflicts.map((c) => <li key={c.id} className={`rounded-lg border p-3 space-y-2 ${c.severity === 'high' ? 'border-destructive/40 bg-destructive/5' : 'border-prism-amber/40 bg-prism-amber/5'}`}>
          <div className="flex flex-wrap items-center gap-2"><AlertTriangle className="h-4 w-4 shrink-0" /><p className="font-semibold text-sm">{c.title}</p>{c.amount != null && <Badge variant="outline">{usd(c.amount)}</Badge>}</div>
          <p className="text-sm">{c.message}</p><div className="flex flex-wrap gap-2">{fixes(c)}</div></li>)}</ul>}
      {check.unchecked.length > 0 && <div className="mt-3"><p className="text-xs font-medium">Not checked</p><ul className="list-disc pl-5 text-xs text-muted-foreground">{check.unchecked.map((u) => <li key={u}>{u}</li>)}</ul></div>}
    </Section>
    <Section title="Affordability" intro="The average extra payment in each scenario's first 12 months against the monthly surplus on record.">
      {live.length === 0 ? <p className="text-sm text-muted-foreground">No scenarios yet. Build them in <Link className="underline" to={{ pathname: '/financial-freedom/scenarios', search: p.search }}>Scenario Lab</Link>.</p> :
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 pr-3">Scenario</th><th className="py-1 pr-3 text-right">Extra a month</th><th className="py-1 pr-3 text-right">Surplus on record</th><th className="py-1">Result</th></tr></thead>
          <tbody>{live.map((r) => <tr key={r.scenario.id} className="border-t border-border/40"><td className="py-1.5 pr-3">{r.scenario.name}{r.scenario.role && <Badge variant="outline" className="ml-2">{r.scenario.role}</Badge>}</td><td className="py-1.5 pr-3 text-right tabular-nums">{usd(r.monthlyAverage, 2)}</td><td className="py-1.5 pr-3 text-right tabular-nums">{usd(ctx.surplus, 2)}</td>
            <td className="py-1.5">{r.shortfall == null ? 'Not checked' : r.shortfall > 0 ? <span className="text-prism-amber">Short by {usd(r.shortfall, 2)} a month</span> : <span className="text-prism-teal">Within your surplus</span>}</td></tr>)}</tbody></table>
          <p className="text-[11px] text-muted-foreground mt-2">This compares everything against the monthly surplus, including refunds and other income. The funding check above looks at each source separately.</p></div>}
    </Section>
    {loan && <Section title="Stress tests" intro="Fill in any setbacks to see what they do to the payoff date. Leave the rest blank." action={active ? <Button size="sm" variant="ghost" onClick={() => setPlan((x) => ({ ...x, stress: {} }))}>Clear</Button> : undefined}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <PlanSelect p={p} value={plan.stressPlan} onChange={(v) => setPlan((x) => ({ ...x, stressPlan: v }))} label="Plan to test" />
        {STRESS_FIELDS.map((f) => f.type === 'month'
          ? <Fld key={f.key} label={f.label} hint="Blank uses the first payment month">{(id) => <Input id={id} type="month" value={(s[f.key] as string) ?? ''} onChange={(e) => setPlan((x) => ({ ...x, stress: { ...x.stress, [f.key]: e.target.value || null } }))} />}</Fld>
          : <Num key={f.key} label={f.label} hint={f.hint} value={s[f.key] as number | null} onChange={(v) => setPlan((x) => ({ ...x, stress: { ...x.stress, [f.key]: v } }))} />)}
      </div>
      {!st ? <p className="text-sm text-muted-foreground mt-3">No setbacks entered yet.</p> : (<div className="mt-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi label="Payoff under stress" value={st.stressed.paidOff ? monthLabel(st.stressed.payoffMonth) : 'Not paid off'} sub={`Plan: ${monthLabel(st.baseline.payoffMonth)}`} />
          <Kpi label="Delay" value={st.monthsLater > 0 ? yearsText(st.monthsLater) : st.monthsLater < 0 ? `${yearsText(-st.monthsLater)} sooner` : 'None'} sub={`Extra interest ${usd(st.extraInterest)}`} />
          <Kpi label="Extra principal given up" value={usd(st.extraPrincipalLost)} sub={st.paymentChange ? `Required payment changes by ${usd(st.paymentChange, 2)}` : 'Required payments are still made'} />
          <Kpi label="Emergency reserve used" value={usd(st.reserveUsed)} sub={reserve == null ? 'No reserve is recorded' : `${usd(st.reserveLeft)} left`} />
        </div>
        {st.uncovered > 0 && <Note tone="bad">Funding shortfall: <strong>{usd(st.uncovered, 2)}</strong> is not covered by pausing extra payments or by the reserve{reserve == null ? ' (no reserve is recorded)' : ''}, starting {monthLabel(st.firstShortMonth ?? undefined)}. The required mortgage payment would be at risk.</Note>}
        {st.unrecoveredCost > 0 && <Note tone="warn">{usd(st.unrecoveredCost, 2)} of the one-time cost is never recovered from the extra payments in this plan.</Note>}
        {st.belowMinimum && <Note tone="warn">The reserve would fall below the {usd(minReserve)} minimum you set.</Note>}
        {st.retirement && <Note>At retirement in {monthLabel(st.retirement.month)} you would still owe <strong>{usd(st.retirement.stressedBalance)}</strong> on the mortgage ({usd(st.retirement.baselineBalance)} if nothing else went wrong).</Note>}
        {st.notes.map((n) => <Note key={n}>{n}</Note>)}
        <p className="text-xs text-muted-foreground">Extra payments funded from your paycheck absorb a setback first, then the emergency reserve. Lower investment returns are tested in Opportunity Cost and Debt Optimizer by changing the return figure.</p>
      </div>)}
    </Section>}
  </div>);
}
