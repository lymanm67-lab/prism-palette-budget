// Financial Freedom Intelligence (Phase 4): Readiness Score with review reminders, Refinance / Recast / HELOC analyzer, Retirement & Net Worth impact and the Financial Coach.
import { useMemo, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { AlertTriangle, CheckCircle2, Info, Loader2, Send } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import type { Field } from '@/components/home-purchase/RecordTable';
import { Kpi, Section, ObjFields, usd, monthLabel, thisMonth, COLORS } from '@/components/real-estate/shared';
import { addMonths, debtEnded } from '@/lib/realEstate/engine';
import { detectConflicts, paymentFor, DEFAULT_SETS } from '@/lib/financialFreedom/optimize';
import { reconcile, defaultAsOf, recoveryPlan } from '@/lib/financialFreedom/tracking';
import { readinessScore, analyzeRefi, wealthImpact, reviewSchedule, runCoachTool, COACH_TOOLS, RATE_BUMPS, type RefiInputs, type CurrentLoan, type ReadinessInput } from '@/lib/financialFreedom/intelligence';
import { conflictInput } from './Phase2';
import { usePlan, type P3Props } from './Phase3';

export interface Intel {
  refi: RefiInputs; wealth: { retireAge?: number | null; years?: number | null; returnPct?: number | null; appreciationPct?: number | null };
  reviews: Record<string, string>; reviewsOff: Record<string, boolean>; scores: { date: string; score: number; scored: number }[];
}
export const EMPTY_INTEL: Intel = { refi: {}, wealth: {}, reviews: {}, reviewsOff: {}, scores: [] };
export interface P4Props extends P3Props { intel: Intel; setIntel: (fn: (i: Intel) => Intel) => void }

const n0 = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const has = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const k = (v: number) => `$${Math.round(v / 1000)}k`;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dateLabel = (d?: string | null) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const yearsText = (months: number) => `${Math.floor(months / 12)} yr ${months % 12} mo`;
const Note = ({ children }: { children: React.ReactNode }) => <p className="flex items-start gap-2 rounded-md border border-border/50 bg-muted/40 px-3 py-2 text-sm"><Info className="h-4 w-4 mt-0.5 shrink-0" /><span>{children}</span></p>;
const th = 'py-1 pr-3 text-left text-xs font-normal text-muted-foreground'; const td = 'py-1.5 pr-3 tabular-nums';

/** Everything Phase 4 reads, worked out once from the saved records and the engine. */
export function useIntel(p: P4Props) {
  const { loan, demo, prof, re, ctx, results, tracking, prop, intel } = p; const plan = usePlan(p);
  return useMemo(() => {
    if (!loan || !plan.original || !plan.planned) return null;
    const asOf = tracking.asOf || defaultAsOf(loan, plan.payments, tracking.snapshots ?? [], today()); const rec = reconcile(loan, plan.payments, tracking.snapshots ?? [], asOf, plan.effective);
    const live = results.filter((r) => !r.scenario.archived); const official = live.find((r) => r.scenario.role === 'Official') ?? null;
    const g = demo ? {} : prof.goals ?? {}; const inc = demo ? {} : prof.income ?? {}; const debts = demo ? [] : re.debts.filter((d) => !debtEnded(d));
    const retireAge = intel.wealth.retireAge ?? g.retirementAge ?? inc.retirementAge ?? null; const birth = demo ? null : re.birthDate || null;
    const retireMonth = birth && has(retireAge) ? `${Number(birth.slice(0, 4)) + retireAge}-${birth.slice(5, 7)}` : null;
    const others = ['partner', 'otherIncome'].filter((x) => has(inc[x])).map((x) => inc[x] as number).concat(['bonus', 'consulting', 'businessNet'].filter((x) => has(inc[x])).map((x) => (inc[x] as number) / 12));
    const plannedExtraMonthly = Math.round((plan.planned.rows.slice(0, 12).reduce((t, r) => t + r.extra, 0) / 12) * 100) / 100;
    const input: ReadinessInput = {
      takeHome: ctx.takeHome ?? null, surplus: ctx.surplus ?? null, plannedExtraMonthly, emergencyBalance: g.emergencyBalance ?? null, minReserve: g.minReserve ?? null,
      debtPayments: paymentFor(loan) + debts.reduce((t, d) => t + n0(d.payment), 0), payoffMonth: plan.planned.payoffMonth, retireMonth, grossSalary: inc.grossSalary ?? null, retirementContrib: g.retirementContrib ?? null,
      employment: inc.employment ?? null, otherIncomeMonthly: others.length ? others.reduce((a, b) => a + b, 0) : null, raisePct: ctx.raisePct ?? null, hasOfficial: !!official, officialShortfall: official?.shortfall ?? null, officialMonthly: official?.monthlyAverage ?? null,
    };
    const value = demo ? 233000 : n0(prop?.marketValue) || n0(prop?.purchasePrice); const started = rec.started && rec.balance > 0 && rec.lastMonth;
    const start = started ? addMonths(rec.lastMonth!, 1) : loan.start;
    const current: CurrentLoan = { balance: started ? rec.balance : loan.balance, ratePct: loan.ratePct, remainingMonths: Math.max(1, loan.termMonths - (started ? rec.rows.length : 0)), payment: paymentFor(loan), start, value: value || null };
    const proj = demo ? { retirement: 0, retirementMonthly: 0, liquid: 0, liquidMonthly: 0, returnPct: 7, appreciationPct: 3 } : re.projection;
    const from = thisMonth() > loan.start ? thisMonth() : loan.start; const years = Math.min(40, Math.max(5, n0(intel.wealth.years) || 30));
    const wealthAt = (returnPct: number) => wealthImpact({ baseRows: plan.original!.rows, planRows: plan.planned!.rows, payment: paymentFor(loan), balance: loan.balance, from, years, value, appreciationPct: intel.wealth.appreciationPct ?? n0(proj.appreciationPct),
      retirement: n0(proj.retirement), retirementMonthly: n0(proj.retirementMonthly), liquid: n0(proj.liquid), liquidMonthly: n0(proj.liquidMonthly), returnPct, birthDate: birth });
    const returnPct = intel.wealth.returnPct ?? n0(proj.returnPct);
    return { plan, rec, live, official, input, score: readinessScore(input), current, value, retireAge: has(retireAge) ? retireAge : null, retireMonth, birth, wealthAt, wealth: wealthAt(returnPct), returnPct, proj, from, years, debts, plannedExtraMonthly };
  }, [loan, plan, demo, prof, re, JSON.stringify(ctx), results, tracking.asOf, tracking.snapshots, prop, intel.wealth]); // eslint-disable-line react-hooks/exhaustive-deps
}

// ---- Readiness Score and review reminders ----
export function ReadinessScore(p: P4Props) {
  const x = useIntel(p); const { intel, setIntel, loan } = p;
  if (!loan || !x) return <>{p.noLoan}</>;
  const s = x.score; const reviews = reviewSchedule(intel.reviews ?? {}, today(), { loanRatePct: loan.ratePct, offeredRatePct: intel.refi?.refiRatePct ?? null });
  const off = Object.keys(intel.reviewsOff ?? {}).filter((key) => intel.reviewsOff[key]); const history = [...(intel.scores ?? [])].sort((a, b) => (a.date < b.date ? 1 : -1));
  const save = () => { if (s.score == null) return; setIntel((i) => ({ ...i, scores: [...(i.scores ?? []).filter((r) => r.date !== today()), { date: today(), score: s.score!, scored: s.scoredWeight }], reviews: { ...i.reviews, score: today() } })); toast.success('Today\'s score saved'); };
  return (<div className="space-y-4">
    <Note>An educational score built only from the figures on this page. It is not a credit score, a lending decision or professional advice.</Note>
    <Section title="Financial Freedom Readiness Score" intro="Six areas, 100 points. Each line shows what earns the points and the figure it used." action={<Button size="sm" variant="outline" disabled={s.score == null} onClick={save}>Save today's score</Button>}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi label="Readiness score" value={s.score == null ? 'Not scored yet' : `${s.score} / 100`} sub={s.band ? `${s.band}${s.complete ? '' : ' · based on the parts that could be scored'}` : 'Add your figures in Financial Discovery'} />
        <Kpi label="Points earned" value={`${s.points} of ${s.scoredWeight}`} sub={s.complete ? 'Every part is scored' : `${100 - s.scoredWeight} points are not scored yet`} />
        <Kpi label="Last saved reading" value={history[0] ? `${history[0].score} / 100` : 'None saved'} sub={history[0] ? dateLabel(history[0].date) : 'Save a reading to track change over time'} />
      </div>
      {!s.complete && <p className="mt-3 flex items-start gap-2 rounded-md border border-prism-amber/40 bg-prism-amber/10 px-3 py-2 text-sm"><AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" /><span>Missing figures are left out, not counted as zero. To score every part, add: {s.missing.join('; ')}. {!p.demo && <Link className="underline" to="/financial-freedom/discovery">Open Financial Discovery</Link>}</span></p>}
    </Section>
    {s.categories.map((c) => <Section key={c.key} title={`${c.label} · ${c.earned} of ${c.weight}`}>
      <Progress value={(c.earned / c.weight) * 100} className="h-2 mb-3" aria-label={`${c.label} points`} />
      <ul className="space-y-2">{c.parts.map((part) => <li key={part.label} className="flex flex-wrap items-start justify-between gap-2 text-sm"><div><p>{part.label}</p><p className="text-xs text-muted-foreground">{part.earned == null ? `Not scored. Needs: ${part.needs}.` : part.detail}</p></div><span className="tabular-nums shrink-0">{part.earned == null ? `– / ${part.max}` : `${part.earned} / ${part.max}`}</span></li>)}</ul>
    </Section>)}
    {history.length > 1 && <Section title="Saved readings"><ul className="text-sm space-y-1">{history.map((h) => <li key={h.date} className="flex justify-between"><span>{dateLabel(h.date)}</span><span className="tabular-nums">{h.score} / 100 <span className="text-xs text-muted-foreground">({h.scored} points scored)</span></span></li>)}</ul></Section>}
    <Section title="Review reminders" intro="Regular check-ins so the plan stays true. They appear here and on the dashboard; nothing is sent by email or text.">
      <ul className="space-y-2">{reviews.map((r) => <li key={r.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 bg-card/50 p-3">
        <div className="min-w-0"><p className="text-sm font-medium flex items-center gap-2">{r.label}{r.isDue ? <Badge variant="outline" className="border-prism-amber/50 text-prism-amber">Due</Badge> : <Badge variant="outline">Due {dateLabel(r.due)}</Badge>}</p><p className="text-xs text-muted-foreground">{r.detail} {r.lastDone ? `Last done ${dateLabel(r.lastDone)}.` : 'Not done yet.'} Every {r.months} months.</p></div>
        <div className="flex gap-1"><Button asChild size="sm" variant="ghost"><Link to={{ pathname: `/financial-freedom/${r.to}`, search: p.search }}>Open</Link></Button><Button size="sm" variant="outline" onClick={() => { setIntel((i) => ({ ...i, reviews: { ...i.reviews, [r.key]: today() } })); toast.success('Marked as reviewed today'); }}><CheckCircle2 className="h-4 w-4 mr-1" />Mark reviewed</Button><Button size="sm" variant="ghost" onClick={() => setIntel((i) => ({ ...i, reviewsOff: { ...i.reviewsOff, [r.key]: true } }))}>Turn off</Button></div></li>)}</ul>
      {off.length > 0 && <p className="mt-3 text-xs text-muted-foreground">{off.length} reminder{off.length === 1 ? ' is' : 's are'} turned off. <button type="button" className="underline" onClick={() => setIntel((i) => ({ ...i, reviewsOff: {} }))}>Turn all back on</button></p>}
    </Section>
  </div>);
}

// ---- Refinance, recast and HELOC analyzer ----
const REFI_FIELDS: Field[] = [
  { key: 'refiRatePct', label: 'Refinance rate %', type: 'number' }, { key: 'refiTermYears', label: 'New term (years)', type: 'number' }, { key: 'refiCosts', label: 'Closing costs and fees', type: 'number' },
  { key: 'refiFinanced', label: 'Add the costs to the new loan?', type: 'bool' }, { key: 'refiVariable', label: 'Variable rate?', type: 'bool' }, { key: 'refiIntroMonths', label: 'Months before the rate can change', type: 'number' },
  { key: 'refiAdjustPct', label: 'Assumed rise each year after that (points)', type: 'number' }, { key: 'refiCapPct', label: 'Highest rate allowed %', type: 'number' }, { key: 'prepayPenalty', label: 'Prepayment penalty on your current loan', type: 'number' },
];
const SHORT_FIELDS: Field[] = [{ key: 'shortRatePct', label: 'Shorter-term rate %', type: 'number' }, { key: 'shortTermYears', label: 'Term (years)', type: 'number', hint: 'For example 15 or 20' }, { key: 'shortCosts', label: 'Closing costs and fees', type: 'number' }];
const RECAST_FIELDS: Field[] = [{ key: 'recastLump', label: 'Lump sum toward principal', type: 'number' }, { key: 'recastFee', label: 'Recast fee', type: 'number' }, { key: 'recastOffered', label: 'Has your lender confirmed it offers a recast?', type: 'bool' }];
const HELOC_FIELDS: Field[] = [
  { key: 'helocRatePct', label: 'Starting rate %', type: 'number', hint: 'A promotional rate, if one is offered' }, { key: 'helocIntroMonths', label: 'Months the starting rate lasts', type: 'number' }, { key: 'helocPostPct', label: 'Rate afterwards %', type: 'number' },
  { key: 'helocAdjustPct', label: 'Assumed rise each later year (points)', type: 'number' }, { key: 'helocCapPct', label: 'Highest rate allowed %', type: 'number' }, { key: 'helocFees', label: 'Fees', type: 'number' },
  { key: 'helocPayment', label: 'What you would pay each month', type: 'number', hint: 'Blank uses your current payment' }, { key: 'maxCltvPct', label: 'Lender\'s maximum loan-to-value %', type: 'number' },
];
export function RefinanceAnalyzer(p: P4Props) {
  const x = useIntel(p); const { intel, setIntel, re, loan } = p; const i = intel.refi ?? {};
  const out = useMemo(() => (x ? analyzeRefi(x.current, i) : null), [x?.current, JSON.stringify(i)]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!loan || !x || !out) return <>{p.noLoan}</>;
  const set = (key: string, v: any) => setIntel((s) => ({ ...s, refi: { ...s.refi, [key]: v } })); const cur = out.options[0]; const others = out.options.slice(1); const surplus = p.ctx.surplus;
  const fromRecord = () => { const r = re.refi; setIntel((s) => ({ ...s, refi: { ...s.refi, refiRatePct: r.refiRatePct, refiTermYears: s.refi?.refiTermYears ?? 30, refiCosts: r.refiFees, helocRatePct: r.helocIntroPct, helocIntroMonths: r.helocIntroMonths, helocPostPct: r.helocPostPct, helocFees: n0(r.helocOrigination) + n0(r.helocAnnualFee), maxCltvPct: r.maxCltvPct } })); toast.success('Copied from Real Estate & Home Equity'); };
  return (<div className="space-y-4">
    {p.pending && <Note>Your home is <strong>Pending Closing</strong>, so this compares options against the planned loan from its first payment in {monthLabel(loan.start)}.</Note>}
    <Section title="Your mortgage today" intro="Every option starts from this balance and month, so the comparison is like for like.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Kpi label="Balance compared" value={usd(x.current.balance, 2)} sub={`${x.current.ratePct}% · from ${monthLabel(x.current.start)}`} /><Kpi label="Required payment" value={usd(x.current.payment, 2)} sub="Principal and interest only" /><Kpi label="Payments left" value={String(cur.months)} sub={`Payoff ${monthLabel(cur.payoffMonth)}`} /><Kpi label="Interest still to pay" value={usd(cur.totalInterest)} sub="If nothing changes" /></div>
    </Section>
    <Section title="Options to compare" intro="Fill in only the options you have real quotes for. An option appears in the comparison once its rate or amount is entered." action={!p.demo && <Button size="sm" variant="outline" onClick={fromRecord}>Use the figures saved in Real Estate</Button>}>
      <div className="space-y-4">
        <div><p className="text-sm font-medium mb-2">Refinance</p><ObjFields fields={REFI_FIELDS} value={i} onChange={set} /></div>
        <div><p className="text-sm font-medium mb-2">Shorter-term refinance</p><ObjFields fields={SHORT_FIELDS} value={i} onChange={set} /></div>
        <div><p className="text-sm font-medium mb-2">Recast</p><ObjFields fields={RECAST_FIELDS} value={i} onChange={set} /></div>
        <div><p className="text-sm font-medium mb-2">First-position HELOC</p><ObjFields fields={HELOC_FIELDS} value={i} onChange={set} /></div>
        <div><p className="text-sm font-medium mb-2">Keep the mortgage and pay extra</p><ObjFields fields={[{ key: 'extraMonthly', label: 'Extra principal each month', type: 'number' }]} value={i} onChange={set} /></div>
      </div>
    </Section>
    <Section title="Side-by-side comparison" intro="Total borrowing cost is interest plus fees. Break-even is the first month the interest saved covers the costs.">
      {others.length === 0 ? <p className="text-sm text-muted-foreground">Enter the terms of at least one option above to compare it with your current mortgage.</p> : (
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Option</th><th className={`${th} text-right`}>Payment</th><th className={`${th} text-right`}>Monthly change</th><th className={`${th} text-right`}>Cash needed</th><th className={th}>Payoff</th><th className={`${th} text-right`}>Balance in 5 years</th><th className={`${th} text-right`}>Total borrowing cost</th><th className={`${th} text-right`}>Versus today</th><th className={th}>Break-even</th></tr></thead>
          <tbody>{out.options.map((o) => <tr key={o.key} className="border-t border-border/40"><td className="py-1.5 pr-3">{o.label}</td><td className={`${td} text-right`}>{usd(o.payment, 2)}{o.highestPayment > o.payment + 0.005 && <span className="block text-[10px] text-muted-foreground">up to {usd(o.highestPayment, 2)}</span>}</td>
            <td className={`${td} text-right`}>{o.key === 'current' ? '' : o.key === 'accelerate' ? `+${usd(n0(i.extraMonthly), 2)}` : `${o.paymentChange > 0 ? '+' : ''}${usd(o.paymentChange, 2)}`}</td><td className={`${td} text-right`}>{o.cashNeeded ? usd(o.cashNeeded) : 'None'}</td>
            <td className={td}>{o.paidOff ? monthLabel(o.payoffMonth) : 'Never paid off'}</td><td className={`${td} text-right`}>{usd(o.balanceIn5Years)}</td><td className={`${td} text-right`}>{o.paidOff ? usd(o.totalCost) : 'Not paid off'}</td>
            <td className={`${td} text-right`}>{o.key === 'current' || !o.paidOff ? '' : `${o.vsCurrent > 0 ? '+' : ''}${usd(o.vsCurrent)}`}</td><td className={td}>{o.key === 'current' ? '' : o.breakEvenMonths == null ? 'Never' : o.breakEvenMonths <= 1 && !o.costs ? 'Right away' : yearsText(o.breakEvenMonths)}</td></tr>)}</tbody></table></div>)}
      {has(surplus) && others.some((o) => o.paymentChange > surplus) && <p className="mt-3 flex items-start gap-2 rounded-md border border-prism-amber/40 bg-prism-amber/10 px-3 py-2 text-sm"><AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" /><span>At least one option raises the required payment by more than the {usd(surplus, 2)} monthly surplus on record.</span></p>}
    </Section>
    {others.filter((o) => o.risks.length || o.sensitivity).map((o) => <Section key={o.key} title={o.label}>
      <p className="text-xs font-medium mb-1">Things to weigh</p><ul className="list-disc pl-5 text-sm space-y-1">{o.risks.map((r) => <li key={r}>{r}</li>)}</ul>
      {o.sensitivity && <div className="mt-3 overflow-x-auto"><p className="text-xs font-medium mb-1">If rates rise after the starting period</p><table className="w-full text-sm"><thead><tr><th className={th}>Rate rise</th><th className={`${th} text-right`}>Total interest</th><th className={`${th} text-right`}>Highest payment</th><th className={th}>Time to pay off</th></tr></thead>
        <tbody>{o.sensitivity.map((sv) => <tr key={sv.bump} className="border-t border-border/40"><td className="py-1.5 pr-3">{sv.bump === 0 ? 'As entered' : `+${sv.bump} point${sv.bump === 1 ? '' : 's'}`}</td><td className={`${td} text-right`}>{sv.paidOff ? usd(sv.totalInterest) : 'Not paid off'}</td><td className={`${td} text-right`}>{usd(sv.highestPayment, 2)}</td><td className={td}>{sv.paidOff ? yearsText(sv.months) : 'Never at this payment'}</td></tr>)}</tbody></table></div>}
      {o.key === 'heloc' && out.heloc && <p className="mt-2 text-xs text-muted-foreground">{out.heloc.line == null ? 'Line size not checked.' : `At ${i.maxCltvPct}% of ${usd(x.value)} a lender would allow about ${usd(out.heloc.line)} in total against the home. Your balance is ${usd(x.current.balance)}.`} This is not an approval or a quote.</p>}
    </Section>)}
    <p className="text-xs text-muted-foreground">Scheduled monthly estimates from the terms you entered. Mortgage insurance, taxes and escrow are not included; ask each lender how the new loan would change them. Rate rises tested: {RATE_BUMPS.slice(1).map((b) => `+${b}`).join(', ')} points.</p>
  </div>);
}

// ---- Retirement and net-worth impact ----
export function WealthImpact(p: P4Props) {
  const x = useIntel(p); const { intel, setIntel, loan } = p;
  if (!loan || !x) return <>{p.noLoan}</>;
  const w = x.wealth; const set = (key: string, v: any) => setIntel((s) => ({ ...s, wealth: { ...s.wealth, [key]: v } })); const end = w.points[w.points.length - 1];
  const ages = x.retireAge != null ? [x.retireAge - 3, x.retireAge, x.retireAge + 3].map((a) => w.atAge(a)).filter(Boolean) as NonNullable<ReturnType<typeof w.atAge>>[] : [];
  const sets = DEFAULT_SETS.map((s) => { const r = x.wealthAt(s.returnPct); return { ...s, retire: x.retireMonth ? r.at(x.retireMonth) : null, end: r.points[r.points.length - 1] }; });
  const same = x.plan.planned!.totalExtra <= 0;
  return (<div className="space-y-4">
    <Note>A conditional illustration, not a forecast. Both paths spend the same cash every month: on the standard schedule the plan's extra payments are invested instead, and on either path the regular payment is invested once that loan is gone. Extra payments are not assumed to continue after payoff.{p.pending ? ' Your home is Pending Closing and stays out of your actual net worth until closing is confirmed.' : ''}</Note>
    <Section title="Assumptions" intro={p.demo ? 'Example figures.' : 'Starting balances and contributions come from the Net Worth tab in Real Estate & Home Equity. Change the rates here to test them.'} action={!p.demo && <Button asChild size="sm" variant="outline"><Link to="/real-estate/networth">Edit starting balances</Link></Button>}>
      <ObjFields fields={[{ key: 'returnPct', label: 'Investment return % a year', type: 'number', hint: `Blank uses ${n0(x.proj.returnPct)}%` }, { key: 'appreciationPct', label: 'Home value change % a year', type: 'number', hint: `Blank uses ${n0(x.proj.appreciationPct)}%` }, { key: 'retireAge', label: 'Retirement age', type: 'number', hint: x.birth ? undefined : 'Needs a birth date on record to place it on the timeline' }, { key: 'years', label: 'Years to project', type: 'number', hint: 'Blank uses 30' }]} value={intel.wealth ?? {}} onChange={set} />
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Kpi label="Plan followed" value={x.plan.chosen.label} sub={`Payoff ${monthLabel(x.plan.planned!.payoffMonth)}`} /><Kpi label="Retirement and savings today" value={usd(n0(x.proj.retirement) + n0(x.proj.liquid))} sub={`Adding ${usd(n0(x.proj.retirementMonthly) + n0(x.proj.liquidMonthly))} a month`} /><Kpi label="Home value used" value={usd(x.value)} /><Kpi label={`Net worth difference in ${end.month.slice(0, 4)}`} value={`${end.difference >= 0 ? '+' : ''}${usd(end.difference)}`} sub={`Plan versus standard at ${x.returnPct}% return`} /></div>
      {same && <p className="mt-3 text-sm text-muted-foreground">The plan followed has no extra payments, so both paths are the same. Choose an official plan in <Link className="underline" to={{ pathname: '/financial-freedom/scenarios', search: p.search }}>Scenario Lab</Link>.</p>}
    </Section>
    <Section title="Projected net worth" intro="Home equity, the invested difference, and your retirement and savings balances together.">
      <div className="h-72"><ResponsiveContainer width="100%" height="100%"><LineChart data={w.yearly}><CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} /><XAxis dataKey="year" fontSize={11} /><YAxis tickFormatter={k} fontSize={11} width={56} /><Tooltip formatter={(v: number) => usd(v)} /><Legend />
        <Line isAnimationActive={false} type="monotone" dataKey="baseNetWorth" name="Standard schedule, invest the difference" stroke={COLORS[0]} dot={false} strokeWidth={2} /><Line isAnimationActive={false} type="monotone" dataKey="planNetWorth" name="Your payoff plan" stroke={COLORS[1]} dot={false} strokeWidth={2} /></LineChart></ResponsiveContainer></div>
    </Section>
    <Section title="At retirement" intro="Earlier, on time and later. Home equity is not cash you can spend without selling or borrowing.">
      {ages.length === 0 ? <p className="text-sm text-muted-foreground">{x.birth ? 'Enter a retirement age above.' : 'A birth date is not on record, so retirement cannot be placed on the timeline. Add it in Real Estate & Home Equity.'}</p> : (
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Retire at</th><th className={th}>Path</th><th className={`${th} text-right`}>Mortgage left</th><th className={`${th} text-right`}>Invested difference</th><th className={`${th} text-right`}>Retirement and savings</th><th className={`${th} text-right`}>Home equity</th><th className={`${th} text-right`}>Net worth</th></tr></thead>
          <tbody>{ages.flatMap((a) => [
            <tr key={`${a.age}b`} className="border-t border-border/40"><td className="py-1.5 pr-3" rowSpan={2}>Age {a.age}<span className="block text-xs text-muted-foreground">{monthLabel(a.month)}</span></td><td className="py-1.5 pr-3">Standard</td><td className={`${td} text-right`}>{usd(a.baseMortgage)}</td><td className={`${td} text-right`}>{usd(a.baseInvested)}</td><td className={`${td} text-right`}>{usd(a.savings)}</td><td className={`${td} text-right`}>{usd(a.homeValue - a.baseMortgage)}</td><td className={`${td} text-right`}>{usd(a.baseNetWorth)}</td></tr>,
            <tr key={`${a.age}p`}><td className="py-1.5 pr-3">Payoff plan</td><td className={`${td} text-right`}>{a.planMortgageFree ? 'Paid off' : usd(a.planMortgage)}</td><td className={`${td} text-right`}>{usd(a.planInvested)}</td><td className={`${td} text-right`}>{usd(a.savings)}</td><td className={`${td} text-right`}>{usd(a.homeValue - a.planMortgage)}</td><td className={`${td} text-right`}>{usd(a.planNetWorth)}</td></tr>])}</tbody></table></div>)}
    </Section>
    <Section title="How much the answer depends on returns" intro="The same comparison at three return assumptions. A positive figure means the payoff plan ends ahead.">
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Return assumption</th>{x.retireMonth && <th className={`${th} text-right`}>Difference at retirement</th>}<th className={`${th} text-right`}>Difference in {end.month.slice(0, 4)}</th></tr></thead>
        <tbody>{sets.map((s) => <tr key={s.key} className="border-t border-border/40"><td className="py-1.5 pr-3">{s.label} · {s.returnPct}%</td>{x.retireMonth && <td className={`${td} text-right`}>{s.retire ? `${s.retire.difference >= 0 ? '+' : ''}${usd(s.retire.difference)}` : 'Outside the years projected'}</td>}<td className={`${td} text-right`}>{s.end.difference >= 0 ? '+' : ''}{usd(s.end.difference)}</td></tr>)}</tbody></table></div>
      <p className="mt-2 text-xs text-muted-foreground">Returns are illustrative, before tax and fees, and investments can lose value. Paying a {loan.ratePct}% loan is a certain saving; an investment return is not.</p>
    </Section>
  </div>);
}

// ---- Financial Coach ----
interface Msg { role: 'user' | 'assistant'; content: string; used?: string[] }
const QUESTIONS = ['What happens if I apply $5,000 toward my mortgage today?', 'How much extra principal is needed to pay off my mortgage in seven years?', 'Should I make my next quarterly payment now or wait?', 'What happens if I miss two quarterly payments?', 'What is the opportunity cost of a $10,000 home improvement?', 'Can I afford to add $100 a month in extra principal?', 'How does my retirement picture change if I pay off the mortgage early?', 'How much cash flow is freed when my other loans end?'];
const TOOL_LABEL: Record<string, string> = { extra_payment: 'Extra payment calculator', payoff_target: 'Payoff target calculator', compare_timing: 'Principal timing', missed_extra_payments: 'Missed payment test', opportunity_cost: 'Opportunity cost', afford_monthly_extra: 'Affordability check', retirement_impact: 'Retirement impact' };
// The conversation lives in memory outside the component, so a reload of the page's records while the coach is answering cannot drop it. It is never saved.
let chat: { mode: string; messages: Msg[]; busy: boolean } = { mode: '', messages: [], busy: false }; const chatListeners = new Set<() => void>();
const setChat = (patch: Partial<typeof chat>) => { chat = { ...chat, ...patch }; chatListeners.forEach((l) => l()); };
const subscribeChat = (l: () => void) => { chatListeners.add(l); return () => { chatListeners.delete(l); }; };
export function FinancialCoach(p: P4Props) {
  const x = useIntel(p); const { loan, ctx, re, demo, prof } = p; const [text, setText] = useState(''); const state = useSyncExternalStore(subscribeChat, () => chat);
  const mode = demo ? 'demo' : 'own'; const messages = state.mode === mode ? state.messages : []; const busy = state.busy; const setMessages = (m: Msg[]) => setChat({ mode, messages: m });
  const facts = useMemo(() => {
    if (!loan || !x) return null; const g = demo ? {} : prof.goals ?? {}; const base = x.plan.original!; const planned = x.plan.planned!;
    const recovery = recoveryPlan(x.debts.map((d) => ({ id: d.id, label: d.label, payment: n0(d.payment), ended: false, endMonth: d.expectedEnd ? d.expectedEnd.slice(0, 7) : null })), {}, x.from, 12);
    const retire = x.retireMonth ? x.wealth.at(x.retireMonth) : null;
    return {
      today: today(), demonstration: demo, homeStatus: demo ? 'Example' : p.prop?.status ?? null,
      mortgage: { name: p.mortgageLabel, originalBalance: loan.balance, ratePct: loan.ratePct, termMonths: loan.termMonths, firstPaymentMonth: loan.start, requiredPrincipalAndInterest: base.payment, standardPayoffMonth: base.payoffMonth, standardLifetimeInterest: base.totalInterest },
      home: { value: x.value || null, equity: x.value ? x.value - x.current.balance : null },
      planFollowed: { name: x.plan.chosen.label, payoffMonth: planned.payoffMonth, lifetimeInterest: planned.totalInterest, projectedInterestSavedVsStandard: Math.round((base.totalInterest - planned.totalInterest) * 100) / 100, monthsSooner: base.months - planned.months, averageExtraPerMonthFirstYear: x.plannedExtraMonthly },
      scenarios: x.live.map((r) => ({ name: r.scenario.name, role: r.scenario.role ?? null, payoffMonth: r.result.payoffMonth, interestSaved: r.interestSaved, monthlyShortfallVsSurplus: r.shortfall })),
      paymentStrategies: p.mortgageStrategies.map((s) => ({ name: s.name ?? null, type: s.kind ?? null, amount: s.amount ?? null, sharePct: s.pct ?? null, source: s.source ?? null, active: s.active !== false, status: s.status ?? null })),
      actualPayments: x.rec.started ? { throughMonth: x.rec.lastMonth, balance: x.rec.balance, actualInterestPaid: x.rec.interestPaid, extraPrincipalPaid: x.rec.extraPaid, projectedInterestAvoided: x.rec.interestAvoided, aheadOfPlanBy: x.rec.aheadBy, monthsAssumedPaidAsScheduled: x.rec.assumedMonths } : { note: 'No payment month has passed yet, so there is no actual history and no interest has been avoided yet.' },
      income: { monthlyTakeHome: ctx.takeHome ?? null, expectedRaisePct: ctx.raisePct ?? null, raiseMonth: ctx.raiseMonth ?? null, monthlySurplus: ctx.surplus ?? null },
      reserves: { emergencySavings: g.emergencyBalance ?? null, minimumReserve: g.minReserve ?? null },
      otherDebts: x.debts.map((d) => ({ name: d.label, balance: d.balance ?? null, ratePct: d.rate ?? null, monthlyPayment: d.payment ?? null, status: d.status, expectedEnd: d.expectedEnd ?? null })),
      cashFlowFreedWhenOtherDebtsEnd: { monthlyTotal: recovery.projectedMonthly, items: recovery.items.map((d) => ({ name: d.label, monthly: d.payment, expectedEnd: d.month })), note: 'Projected only. A payment is freed when its debt has actually ended.' },
      fundingConflicts: detectConflicts(conflictInput(p)).conflicts.map((c) => ({ title: c.title, detail: c.message })),
      readiness: { score: x.score.score, band: x.score.band, pointsScored: x.score.scoredWeight, areas: x.score.categories.map((c) => ({ area: c.label, earned: c.earned, outOf: c.weight })), note: 'Educational score, not a credit score.' },
      retirement: { age: x.retireAge, month: x.retireMonth, assumedReturnPct: x.returnPct, atRetirement: retire ? { mortgageLeftStandard: retire.baseMortgage, mortgageLeftPlan: retire.planMortgage, netWorthStandard: retire.baseNetWorth, netWorthPlan: retire.planNetWorth } : null },
      notOnRecord: [...x.score.missing, ...(x.birth ? [] : ['Birth date (Real Estate & Home Equity)']), ...(x.retireAge == null ? ['Retirement age (Financial Discovery, Goals & reserves)'] : [])],
    };
  }, [loan, x, demo, prof, ctx, re]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!loan || !x || !facts) return <>{p.noLoan}</>;
  const call = async (body: Record<string, unknown>) => { const { data, error } = await supabase.functions.invoke('financial-freedom-coach', { body }); if (error) { let msg = 'The coach could not answer just now.'; try { const j = await (error as any).context?.json?.(); if (typeof j?.error === 'string') msg = j.error; } catch { /* keep default */ } throw new Error(msg); } return data as { text: string; calls: { name: string; args: Record<string, unknown> }[] }; };
  const ask = async (q: string) => {
    const question = q.trim(); if (!question || chat.busy) return; setChat({ busy: true }); setText('');
    const history = [...messages, { role: 'user' as const, content: question }]; setMessages(history);
    try {
      const payload = { messages: history.map((m) => ({ role: m.role, content: m.content })), facts: JSON.stringify(facts) };
      let out = await call({ ...payload, tools: COACH_TOOLS }); let used: string[] = [];
      if (out.calls?.length) {
        const env = { loan, strategies: x.plan.chosen.strategies, ctx, today: thisMonth(), mortgageLabel: p.mortgageLabel, wealth: () => facts.retirement };
        const results = out.calls.map((c) => ({ name: c.name, args: c.args, output: runCoachTool(c.name, c.args, env) })); used = [...new Set(results.map((r) => TOOL_LABEL[r.name] ?? r.name))];
        out = await call({ ...payload, results });
      }
      setMessages([...history, { role: 'assistant', content: out.text?.trim() || 'I could not work that out from the figures on record.', used }]);
    } catch (e) { setMessages(messages); setText(question); toast.error(e instanceof Error ? e.message : 'The coach could not answer just now.'); }
    finally { setChat({ busy: false }); }
  };
  return (<div className="space-y-4">
    <Note>The coach explains your saved figures and the results of this page's calculators. It cannot move money, make payments or change your records, and its answers are education, not professional advice. Questions are sent to an AI service together with the Financial Freedom figures shown on these tabs.</Note>
    <Section title="Financial Coach" intro={`Answers use ${x.plan.chosen.label.toLowerCase()} and the figures on record${demo ? ' in the demonstration' : ''}. This conversation is not saved.`} action={messages.length > 0 && <Button size="sm" variant="ghost" onClick={() => setMessages([])}>Clear</Button>}>
      {messages.length === 0 && <div className="mb-3"><p className="text-xs text-muted-foreground mb-2">Try one of these:</p><div className="flex flex-wrap gap-2">{QUESTIONS.map((q) => <button key={q} type="button" disabled={busy} onClick={() => ask(q)} className="rounded-full border border-border/50 px-3 py-1.5 text-xs text-left text-muted-foreground hover:text-foreground">{q}</button>)}</div></div>}
      <div className="space-y-3" aria-live="polite">{messages.map((m, i) => <div key={i} className={`rounded-lg border px-3 py-2 text-sm ${m.role === 'user' ? 'border-primary/30 bg-primary/5 ml-6' : 'border-border/50 bg-card/50 mr-6'}`}>
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">{m.role === 'user' ? 'You' : 'Coach'}</p>
        {m.role === 'user' ? <p>{m.content}</p> : <div className="prose prose-sm dark:prose-invert max-w-none"><ReactMarkdown>{m.content}</ReactMarkdown></div>}
        {m.used && m.used.length > 0 && <p className="mt-2 text-[11px] text-muted-foreground">Calculated with: {m.used.join(', ')}</p>}</div>)}
        {busy && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Working it out from your figures…</p>}</div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(text); }}><Input aria-label="Ask the Financial Coach" placeholder="Ask about your mortgage, payoff plan or trade-offs" value={text} onChange={(e) => setText(e.target.value)} disabled={busy} maxLength={2000} /><Button type="submit" disabled={busy || !text.trim()}><Send className="h-4 w-4 mr-1" />Ask</Button></form>
      {facts.notOnRecord.length > 0 && <p className="mt-3 text-xs text-muted-foreground">Not on record, so the coach cannot use it: {facts.notOnRecord.join('; ')}.</p>}
    </Section>
  </div>);
}
