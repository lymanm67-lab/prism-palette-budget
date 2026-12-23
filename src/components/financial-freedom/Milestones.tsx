// Financial Freedom: Future Financial Milestones and cash-flow redirection — outlook, milestone tracker, student loan forgiveness,
// timeline, redirection scenarios with sensitivity, and life after the mortgage. Every figure comes from the tested milestones engine.
import { useId, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertTriangle, Bell, CheckCircle2, Download, Info, Plus, Trash2 } from 'lucide-react';
import { ResponsiveContainer, ComposedChart, BarChart, Line, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend, ReferenceLine } from 'recharts';
import { toast } from 'sonner';
import { newId } from '@/components/home-purchase/RecordTable';
import { Kpi, Section, Attachments, usd, monthLabel, thisMonth, COLORS } from '@/components/real-estate/shared';
import { housingPayment, debtEnded, addMonths } from '@/lib/realEstate/engine';
import { DEMO, raiseIncrease } from '@/lib/financialFreedom/engine';
import { exportTable, type ExportFormat } from '@/lib/financialFreedom/exports';
import {
  runOutlook, compareRedirection, explainStress, defaultStress, afterMortgage, milestoneReminders, pslfPlan, resolveMilestones, milestonesFromDebts, withoutMilestoneCopies, overlapWarnings,
  splitAllocations, setAllocation, stacked, releasedOf, startOf, isConfirmed, isForgiveness,
  MILESTONE_CATEGORIES, DESTINATIONS, AFTER_DESTINATIONS, STRESS_FIELDS, REMINDER_KINDS, BUCKET_LABEL, DEMO_MILESTONE_DEBTS,
  type MilestoneState, type Milestone, type Allocation, type Pslf, type Stress, type OutlookArgs, type RecordDebt, type Bucket,
} from '@/lib/financialFreedom/milestones';
import { usePlan, type P3Props } from './Phase3';

export interface MsProps extends P3Props { ms: MilestoneState; setMs: (fn: (m: MilestoneState) => MilestoneState) => void }

const n0 = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const has = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const numIn = (v: string) => (v === '' ? null : +v);
const k = (v: number) => (Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : `$${Math.round(v / 1000)}k`);
const selectCls = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dateLabel = (d?: string | null) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const yearsText = (months: number) => `${Math.floor(months / 12)} yr ${months % 12} mo`;
const th = 'py-1 pr-3 text-left text-xs font-normal text-muted-foreground'; const thr = `${th} text-right`; const td = 'py-1.5 pr-3'; const tdr = `${td} text-right tabular-nums`;
function Fld({ label, hint, children }: { label: string; hint?: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return <div><Label htmlFor={id} className="text-xs">{label}</Label>{children(id)}{hint && <p className="text-[10px] text-muted-foreground mt-0.5">{hint}</p>}</div>;
}
const Note = ({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'info' | 'warn' }) => (
  <p className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${tone === 'warn' ? 'border-prism-amber/40 bg-prism-amber/10' : 'border-border/50 bg-muted/40'}`}>{tone === 'info' ? <Info className="h-4 w-4 mt-0.5 shrink-0" /> : <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />}<span>{children}</span></p>);
function Exports({ onExport }: { onExport: (f: ExportFormat) => Promise<void> | void }) {
  const [busy, setBusy] = useState(false); const run = async (f: ExportFormat) => { setBusy(true); try { await onExport(f); } catch (e: any) { toast.error(`Could not create the file: ${e.message ?? e}`); } setBusy(false); };
  return <div className="flex flex-wrap gap-1">{(['csv', 'xlsx', 'pdf'] as ExportFormat[]).map((f) => <Button key={f} size="sm" variant="outline" disabled={busy} onClick={() => run(f)}><Download className="h-4 w-4 mr-1" />{f === 'csv' ? 'CSV' : f === 'xlsx' ? 'Excel' : 'PDF'}</Button>)}</div>;
}
const useParam = (key: string, fallback: string) => { const [params, setParams] = useSearchParams(); return [params.get(key) ?? fallback, (v: string) => setParams((q) => { const n = new URLSearchParams(q); if (v === fallback) n.delete(key); else n.set(key, v); return n; }, { replace: true })] as const; };
const HORIZON = 360;

/** Everything the milestone pages read, worked out once from the saved records. */
export function useMilestones(p: MsProps) {
  const { loan, demo, re, prof, ctx, ms, mortgageLabel, prop } = p; const plan = usePlan(p);
  return useMemo(() => {
    const now = today(); const from = thisMonth(); const milestones = resolveMilestones(ms.milestones ?? [], ms.pslf, now);
    const records: RecordDebt[] = demo ? DEMO_MILESTONE_DEBTS : re.debts; const copies = withoutMilestoneCopies(plan.chosen.strategies, milestones);
    const proj = re.projection; const returnPct = ms.assumptions?.returnPct ?? n0(proj.returnPct); const appreciationPct = ms.assumptions?.appreciationPct ?? n0(proj.appreciationPct);
    const birth = demo ? null : re.birthDate || null; const retireAge = ms.assumptions?.retireAge ?? prof.goals?.retirementAge ?? prof.income?.retirementAge ?? null;
    const retireMonth = birth && has(retireAge) ? `${Number(birth.slice(0, 4)) + retireAge}-${birth.slice(5, 7)}` : null;
    const endOf = (d: RecordDebt) => milestones.find((m) => m.linkedDebtId === d.id)?.expected ?? (d.expectedEnd ? d.expectedEnd.slice(0, 7) : null);
    const debts = records.filter((d) => !/confirmed/i.test(d.status ?? '') && n0(d.balance) > 0).map((d) => ({ id: d.id, label: d.label, student: /student/i.test(`${d.kind ?? ''} ${d.label}`), balance: n0(d.balance), ratePct: d.rate ?? null, payment: n0(d.payment), end: endOf(d) }));
    const args: OutlookArgs | null = loan ? { loan, strategies: copies.base, ctx, milestones, mortgageLabel, include: ms.confirmedOnly ? 'confirmed' : 'all', from, months: HORIZON,
      homeValue: demo ? DEMO.appraisedValue : n0(prop?.marketValue), appreciationPct, debts, retirement: demo ? 0 : n0(proj.retirement), retirementMonthly: demo ? 0 : n0(proj.retirementMonthly),
      savings: demo ? 0 : n0(proj.liquid) + n0(proj.cash), savingsMonthly: demo ? 0 : n0(proj.liquidMonthly), returnPct, savingsPct: ms.assumptions?.savingsPct ?? 0, after: ms.after ?? [] } : null;
    const outlook = args ? runOutlook(args) : null; const none = args ? runOutlook(args, { override: () => [] }) : null;
    const missing = records.filter((d) => !milestones.some((m) => m.linkedDebtId === d.id));
    return { now, from, plan, milestones, records, missing, copies, args, outlook, none, returnPct, appreciationPct, birth, retireAge: has(retireAge) ? retireAge : null, retireMonth, pslf: pslfPlan(ms.pslf ?? {}, now), stack: stacked(outlook?.flows ?? []), overlaps: overlapWarnings(milestones, copies.base) };
  }, [loan, demo, re, prof, JSON.stringify(ctx), ms, mortgageLabel, prop, plan]); // eslint-disable-line react-hooks/exhaustive-deps
}
type MsData = ReturnType<typeof useMilestones>;

const Pending = ({ p }: { p: MsProps }) => (p.pending ? <Note>This home is <strong>Pending Closing</strong>. Everything here is a projection from the planned loan and is not part of your actual net worth until closing is confirmed.</Note> : null);
const Estimates = ({ x }: { x: MsData }) => <p className="text-xs text-muted-foreground">Investment growth of {x.returnPct}% a year and home value change of {x.appreciationPct}% a year are assumptions, not guaranteed outcomes. Milestones marked Planned are estimates until you confirm them. Nothing here moves money.</p>;

function AllocEditor({ released, value, onChange, destinations, unit }: { released: number; value: Allocation[]; onChange: (a: Allocation[]) => void; destinations: readonly string[]; unit: string }) {
  const s = splitAllocations(released, value);
  const set = (id: string, patch: Partial<Allocation>) => { const r = setAllocation(released, value, id, patch); if (r.trimmed) toast.message('Cut back so the total stays within 100% of this cash.'); onChange(r.allocations); };
  return (<div className="space-y-2">
    {value.map((a, i) => (<div key={a.id} className="flex flex-wrap items-center gap-2">
      <select aria-label={`Destination ${i + 1}`} className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={a.destination ?? ''} onChange={(e) => set(a.id, { destination: e.target.value || null })}><option value="">Choose a destination…</option>{destinations.map((d) => <option key={d}>{d}</option>)}</select>
      {a.destination === 'Custom goal' && <Input aria-label={`Custom goal name ${i + 1}`} className="h-9 w-40" placeholder="Goal name" value={a.custom ?? ''} onChange={(e) => set(a.id, { custom: e.target.value })} />}
      <Input aria-label={`Amount for destination ${i + 1}`} type="number" min={0} className="h-9 w-24" value={a.value ?? ''} onChange={(e) => set(a.id, { value: numIn(e.target.value) })} />
      <select aria-label={`Unit for destination ${i + 1}`} className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={a.mode ?? 'PCT'} onChange={(e) => set(a.id, { mode: e.target.value as 'PCT' | 'USD' })}><option value="PCT">%</option><option value="USD">$</option></select>
      <span className="text-xs text-muted-foreground tabular-nums">{usd(s.parts.find((x) => x.id === a.id)?.amount ?? 0, 2)} {unit}</span>
      <Button size="sm" variant="ghost" aria-label={`Remove destination ${i + 1}`} onClick={() => onChange(value.filter((x) => x.id !== a.id))}>×</Button>
    </div>))}
    <div className="flex flex-wrap items-center gap-3"><Button size="sm" variant="outline" disabled={released > 0 && s.unallocated <= 0} onClick={() => onChange([...value, { id: newId(), mode: 'PCT', value: null }])}><Plus className="h-3.5 w-3.5 mr-1" />Add destination</Button>
      <span className="text-xs text-muted-foreground">{released > 0 ? <>{s.pct}% assigned · <span className={s.unallocated > 0 ? 'text-prism-amber' : ''}>{usd(s.unallocated, 2)} {unit} not assigned</span></> : 'Enter the cash released to split it.'}</span></div>
  </div>);
}

function OutlookChart({ x, years, from }: { x: MsData; years: number; from?: string }) {
  const fc = x.outlook!.fc; const start = from ?? x.from; const end = addMonths(start, years * 12 - 1);
  const data = fc.yearly.filter((y) => y.month >= start && y.month <= (end > fc.last!.month ? fc.last!.month : end) || (y.month.slice(0, 4) === end.slice(0, 4) && y.month >= start)).map((y) => ({ ...y, other: Math.round(y.otherDebt - y.studentDebt), liquid: y.savings + y.invested }));
  const marks = fc.markers.filter((m) => m.month >= start && m.month <= end);
  return (<div className="h-80"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={data}><CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} /><XAxis dataKey="year" fontSize={11} /><YAxis yAxisId="l" tickFormatter={k} fontSize={11} width={52} /><YAxis yAxisId="r" orientation="right" tickFormatter={(v: number) => `$${v}`} fontSize={11} width={48} /><Tooltip formatter={(v: number) => usd(v)} /><Legend />
    <Bar yAxisId="r" isAnimationActive={false} dataKey="released" name="Cash released / month" fill={COLORS[4]} fillOpacity={0.45} />
    <Line yAxisId="l" isAnimationActive={false} type="monotone" dataKey="mortgage" name="Mortgage" stroke={COLORS[2]} dot={false} strokeWidth={2} />
    <Line yAxisId="l" isAnimationActive={false} type="monotone" dataKey="studentDebt" name="Student loans" stroke={COLORS[5]} dot={false} strokeWidth={2} />
    <Line yAxisId="l" isAnimationActive={false} type="monotone" dataKey="other" name="Other debts" stroke={COLORS[0]} dot={false} strokeWidth={2} />
    <Line yAxisId="l" isAnimationActive={false} type="monotone" dataKey="equity" name="Home equity" stroke={COLORS[3]} dot={false} strokeWidth={2} />
    <Line yAxisId="l" isAnimationActive={false} type="monotone" dataKey="retirement" name="Retirement" stroke="#38bdf8" dot={false} strokeWidth={2} />
    <Line yAxisId="l" isAnimationActive={false} type="monotone" dataKey="liquid" name="Savings and investments" stroke="#a3e635" dot={false} strokeWidth={2} />
    <Line yAxisId="l" isAnimationActive={false} type="monotone" dataKey="netWorth" name="Projected net worth" stroke={COLORS[1]} dot={false} strokeWidth={3} />
    {marks.map((m, i) => <ReferenceLine key={`${m.month}-${i}`} yAxisId="l" x={Number(m.month.slice(0, 4))} stroke={m.kind === 'payoff' ? COLORS[1] : COLORS[4]} strokeDasharray="4 3" />)}
  </ComposedChart></ResponsiveContainer></div>);
}
const MarkerList = ({ marks }: { marks: { month: string; label: string; kind: string }[] }) => (marks.length === 0 ? <p className="text-sm text-muted-foreground">No milestones fall inside this view.</p> :
  <ul className="grid gap-1.5 sm:grid-cols-2">{marks.map((m, i) => <li key={i} className="flex items-start gap-2 text-sm"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${m.kind === 'payoff' ? 'bg-prism-teal' : m.kind === 'debt' ? 'bg-muted-foreground' : 'bg-prism-amber'}`} /><span><span className="font-medium">{monthLabel(m.month)}</span> — {m.label}{m.kind === 'milestone' ? ' (projected)' : m.kind === 'confirmed' ? ' (confirmed)' : ''}</span></li>)}</ul>);

// ---- Freedom Outlook ----
export function FreedomOutlook(p: MsProps) {
  const x = useMilestones(p); const { ms, setMs } = p;
  if (!p.loan || !x.outlook || !x.none) return <>{p.noLoan}</>;
  const { impact, fc } = x.outlook; const at = (x.retireMonth && fc.at(x.retireMonth)) || fc.at(addMonths(x.from, 239)) || fc.last!; const atLabel = x.retireMonth && fc.at(x.retireMonth) ? `at age ${x.retireAge}, ${monthLabel(at.month)}` : `in ${monthLabel(at.month)}`;
  const debtNow = fc.points[0] ? fc.points[0].mortgage + fc.points[0].otherDebt : 0; const debtAt = (m: string) => { const pt = fc.at(m); return pt ? pt.mortgage + pt.otherDebt : 0; };
  const target = n0(p.prof.goals?.targetNetWorth); const nowWorth = fc.points[0]?.netWorth ?? 0;
  const reminders = milestoneReminders({ milestones: x.milestones, pslf: ms.pslf, today: x.now, leadDays: ms.reminders?.leadDays, off: ms.reminders?.off, raiseMonth: p.ctx.raiseMonth, raisePct: p.ctx.raisePct, debtFreeMonth: fc.debtFreeMonth });
  const upcoming = x.milestones.filter((m) => !isConfirmed(m) && startOf(m)).sort((a, b) => (startOf(a)! < startOf(b)! ? -1 : 1)).slice(0, 5);
  const doExport = (f: ExportFormat) => exportTable(f, 'financial-freedom-outlook', 'Financial Freedom outlook', [
    `Mortgage freedom: ${monthLabel(impact.after.payoffMonth)} (${impact.after.months} payments). Without milestones: ${monthLabel(impact.before.payoffMonth)}.`, `Debt-free: ${fc.debtFreeMonth ? monthLabel(fc.debtFreeMonth) : 'beyond 30 years'}. Interest avoided against the standard schedule: ${usd(impact.interestAvoided)}.`,
    ...x.outlook!.flows.map((f) => `${f.name}: ${usd(f.released, 2)}${f.oneTime ? ' once' : ' a month'} from ${monthLabel(f.start)} (${f.confirmed ? 'confirmed' : 'projected'}) — ${f.parts.map((q) => `${usd(q.amount, 2)} to ${q.label}`).join(', ') || 'no destination chosen'}${f.unallocated > 0 && f.parts.length ? `, ${usd(f.unallocated, 2)} not assigned` : ''}.`),
    `Assumptions: investments grow ${x.returnPct}% a year and the home value changes ${x.appreciationPct}% a year. These are not guaranteed. Planned milestones are estimates until confirmed.`,
  ], ['Year', 'Mortgage', 'Student loans', 'Other debts', 'Cash released / month', 'Home equity', 'Retirement', 'Savings and investments', 'Projected net worth'], fc.yearly.map((y) => [y.year, y.mortgage, y.studentDebt, Math.round((y.otherDebt - y.studentDebt) * 100) / 100, y.released, y.equity, y.retirement, Math.round((y.savings + y.invested) * 100) / 100, y.netWorth]));
  return (<div className="space-y-4">
    <Pending p={p} />
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Kpi label="Projected mortgage freedom" value={monthLabel(impact.after.payoffMonth)} sub={impact.monthsSooner > 0 ? `${impact.monthsSooner} ${impact.monthsSooner === 1 ? 'month' : 'months'} sooner than ${monthLabel(impact.before.payoffMonth)} without milestones` : `${impact.after.months} payments · ${x.plan.chosen.label}`} />
      <Kpi label="Projected debt-free date" value={fc.debtFreeMonth ? monthLabel(fc.debtFreeMonth) : 'Beyond 30 years'} sub={fc.debtFreeMonth ? 'Mortgage and every recorded debt at zero' : 'A recorded debt has no end date'} />
      <Kpi label="Monthly cash available now" value={usd(p.ctx.surplus, 2)} sub="Surplus on record after commitments" />
      <Kpi label="Future monthly cash released" value={usd(x.stack.monthly, 2)} sub={`${usd(x.stack.confirmed, 2)} confirmed · ${usd(x.stack.projected, 2)} projected`} />
      <Kpi label="Cumulative interest avoided" value={usd(impact.interestAvoided)} sub={impact.additionalAvoided > 0 ? `${usd(impact.additionalAvoided)} of it from milestones` : 'Against the standard 30-year schedule'} />
      <Kpi label="Projected retirement assets" value={usd(at.retirement)} sub={atLabel} />
      <Kpi label="Projected net worth" value={usd(at.netWorth)} sub={atLabel} />
      <Kpi label="Progress toward financial independence" value={target > 0 ? `${Math.max(0, Math.min(100, Math.round((nowWorth / target) * 100)))}%` : 'Not scored'} sub={target > 0 ? `${usd(nowWorth)} of your ${usd(target)} target` : 'Add a target net worth in Financial Discovery'} />
    </div>
    <Section title="Upcoming milestones" action={<Button asChild size="sm" variant="outline"><Link to={{ pathname: '/financial-freedom/milestones', search: p.search }}>Manage milestones</Link></Button>}>
      {upcoming.length === 0 ? <p className="text-sm text-muted-foreground">No dated milestones yet. Add them under Milestones.</p> :
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Milestone</th><th className={th}>Expected</th><th className={th}>Cash available from</th><th className={thr}>Cash released</th><th className={th}>Going to</th></tr></thead>
          <tbody>{upcoming.map((m) => { const s = splitAllocations(releasedOf(m), m.allocations); return (<tr key={m.id} className="border-t border-border/40"><td className={td}>{m.name || m.category}<Badge variant="outline" className="ml-2">Projected</Badge></td><td className={td}>{monthLabel(m.expected ?? undefined)}</td><td className={td}>{monthLabel(startOf(m)!)}</td><td className={tdr}>{usd(releasedOf(m), 2)}{m.oneTime ? ' once' : ' / mo'}</td><td className={td}>{s.parts.map((q) => `${q.label} ${usd(q.amount, 2)}`).join(', ') || <span className="text-prism-amber">No destination chosen</span>}</td></tr>); })}</tbody></table></div>}
    </Section>
    <Section title="Debt falling, wealth rising" intro="The next 15 years. Dashed lines mark the year an obligation ends or the mortgage is paid off." action={<Exports onExport={doExport} />}>
      <OutlookChart x={x} years={15} />
      <div className="mt-3"><MarkerList marks={fc.markers.filter((m) => m.month <= addMonths(x.from, 179))} /></div>
      <div className="grid gap-3 sm:grid-cols-3 mt-3">{[5, 10, 15].map((y) => { const m = addMonths(x.from, y * 12 - 1); const left = debtAt(m); return <Kpi key={y} label={`Debt left in ${y} years`} value={usd(left)} sub={debtNow > 0 ? `${Math.round((1 - left / debtNow) * 100)}% of today's ${usd(debtNow)} gone` : undefined} />; })}</div>
    </Section>
    <Section title="Reminders" intro="Shown here when they come due. They describe what is coming; nothing is ever moved or paid for you.">
      {reminders.length === 0 ? <p className="text-sm text-muted-foreground">Nothing is due inside your reminder window.</p> :
        <ul className="space-y-2">{reminders.map((r) => <li key={r.key} className="flex items-start gap-2 rounded-md border border-border/50 bg-card/50 px-3 py-2 text-sm"><Bell className="h-4 w-4 mt-0.5 shrink-0 text-prism-amber" /><span><span className="font-medium">{r.label}</span> · {dateLabel(r.date)}<br /><span className="text-muted-foreground">{r.detail}</span></span></li>)}</ul>}
      <div className="mt-3 grid gap-3 sm:grid-cols-[10rem_1fr]">
        <Fld label="Remind me this many days ahead" hint="Blank uses 90">{(id) => <Input id={id} type="number" min={1} value={ms.reminders?.leadDays ?? ''} onChange={(e) => setMs((s) => ({ ...s, reminders: { ...s.reminders, off: s.reminders?.off ?? {}, leadDays: numIn(e.target.value) } }))} />}</Fld>
        <fieldset><legend className="text-xs font-medium mb-1">Remind me about</legend><div className="flex flex-wrap gap-x-4 gap-y-1">{REMINDER_KINDS.map(([key, label]) => <label key={key} className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={!ms.reminders?.off?.[key]} onChange={(e) => setMs((s) => ({ ...s, reminders: { ...s.reminders, off: { ...s.reminders?.off, [key]: !e.target.checked } } }))} />{label}</label>)}</div></fieldset>
      </div>
    </Section>
    <Estimates x={x} />
  </div>);
}

// ---- Milestone tracker ----
export function MilestoneTracker(p: MsProps) {
  const x = useMilestones(p); const { ms, setMs } = p; const raw = ms.milestones ?? [];
  const upd = (id: string, patch: Partial<Milestone>) => setMs((s) => ({ ...s, milestones: (s.milestones ?? []).map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
  const bring = () => { const made = milestonesFromDebts(x.records, raw, ms.pslf ?? {}); setMs((s) => ({ ...s, milestones: [...(s.milestones ?? []), ...made.added], pslf: made.pslf ?? s.pslf })); toast.success(`${made.added.length} ${made.added.length === 1 ? 'milestone' : 'milestones'} added from your recorded debts`); };
  const i = x.outlook?.impact; const horizon = addMonths(x.from, 119); const withPt = x.outlook?.fc.at(horizon); const nonePt = x.none?.fc.at(horizon);
  const eqMonth = i?.after.payoffMonth; const eqWith = eqMonth ? x.outlook?.fc.at(eqMonth) : null; const eqNone = eqMonth ? x.none?.fc.at(eqMonth) : null;
  return (<div className="space-y-4">
    <Pending p={p} />
    <Section title="Future financial milestones" intro="A milestone is a date when a payment ends or new money starts. Each one releases cash, and you decide where every dollar of it goes."
      action={<div className="flex flex-wrap gap-2">{x.missing.length > 0 && <Button size="sm" variant="outline" onClick={bring}>Bring in {x.missing.length} recorded {x.missing.length === 1 ? 'debt' : 'debts'}</Button>}<Button size="sm" onClick={() => setMs((s) => ({ ...s, milestones: [...(s.milestones ?? []), { id: newId(), status: 'Planned', owner: 'Household', allocations: [], files: [] }] }))}><Plus className="h-4 w-4 mr-1" />Add milestone</Button></div>}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Kpi label="Combined cash released" value={`${usd(x.stack.monthly, 2)} a month`} sub={`${usd(x.stack.annual, 2)} a year once every milestone has happened`} /><Kpi label="Confirmed" value={`${usd(x.stack.confirmed, 2)} a month`} sub="Milestones that have happened" /><Kpi label="Projected" value={`${usd(x.stack.projected, 2)} a month`} sub="Estimates until confirmed" /><Kpi label="No destination chosen" value={`${usd(x.stack.unallocated, 2)} a month`} sub="Treated as spending money" /></div>
      <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={!!ms.confirmedOnly} onChange={(e) => setMs((s) => ({ ...s, confirmedOnly: e.target.checked }))} />Count confirmed milestones only in every figure</label>
    </Section>
    {x.overlaps.map((w) => <Note key={w.id} tone="warn">{w.text}</Note>)}
    {x.copies.removed.length > 0 && <Note>{x.copies.removed.map((s) => s.name || s.source).join(', ')} {x.copies.removed.length === 1 ? 'is' : 'are'} already in Payment Strategies for the same money. Here it is counted once, through its milestone.</Note>}
    {raw.length === 0 && <p className="text-sm text-muted-foreground">No milestones yet.{x.missing.length > 0 ? ' Bring in your recorded debts to start with their end dates and payments.' : ''}</p>}
    {raw.map((saved) => { const m = x.milestones.find((r) => r.id === saved.id) ?? saved; const linked = !!ms.pslf?.milestoneId && ms.pslf.milestoneId === m.id; const cash = releasedOf(m); const start = startOf(m); const debt = x.records.find((d) => d.id === m.linkedDebtId);
      return (<div key={m.id} className="rounded-xl border border-border/50 bg-card/60 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-sm">{m.name || 'New milestone'}</p>{isConfirmed(m) ? <Badge><CheckCircle2 className="h-3 w-3 mr-1" />Confirmed</Badge> : <Badge variant="outline">Planned — an estimate</Badge>}{start && cash > 0 ? <span className="text-xs text-muted-foreground">{usd(cash, 2)}{m.oneTime ? ' once in ' : ' a month from '}{monthLabel(start)}</span> : <span className="text-xs text-prism-amber">Needs a date and an amount to be counted</span>}</div>
          <Button size="sm" variant="ghost" aria-label={`Delete ${m.name || 'milestone'}`} onClick={() => { if (window.confirm('Delete this milestone?')) setMs((s) => ({ ...s, milestones: (s.milestones ?? []).filter((r) => r.id !== m.id), pslf: s.pslf?.milestoneId === m.id ? { ...s.pslf, milestoneId: null } : s.pslf })); }}><Trash2 className="h-4 w-4" /></Button>
        </div>
        {linked && <Note>Dates, payment and status for this milestone come from the <Link className="underline" to={{ pathname: '/financial-freedom/forgiveness', search: p.search }}>Student Loan Forgiveness</Link> tab, so the two always agree.</Note>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Fld label="Milestone name">{(id) => <Input id={id} value={saved.name ?? ''} onChange={(e) => upd(m.id, { name: e.target.value })} />}</Fld>
          <Fld label="Category">{(id) => <select id={id} className={selectCls} value={saved.category ?? ''} onChange={(e) => upd(m.id, { category: e.target.value || null })}><option value="">Choose…</option>{MILESTONE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>}</Fld>
          <Fld label="Whose goal" hint="Household, or a person's name">{(id) => <Input id={id} value={saved.owner ?? ''} onChange={(e) => upd(m.id, { owner: e.target.value })} />}</Fld>
          <Fld label="Expected completion">{(id) => <Input id={id} type="month" disabled={linked} value={m.expected ?? ''} onChange={(e) => upd(m.id, { expected: e.target.value || null })} />}</Fld>
          <Fld label="Outstanding balance" hint="If it applies">{(id) => <Input id={id} type="number" disabled={linked} value={m.balance ?? ''} onChange={(e) => upd(m.id, { balance: numIn(e.target.value) })} />}</Fld>
          <Fld label="Current monthly obligation">{(id) => <Input id={id} type="number" disabled={linked} value={m.obligation ?? ''} onChange={(e) => upd(m.id, { obligation: numIn(e.target.value) })} />}</Fld>
          <Fld label={m.oneTime ? 'Cash released (one time)' : 'Monthly cash released'} hint="Blank uses the monthly obligation">{(id) => <Input id={id} type="number" disabled={linked} value={m.released ?? ''} onChange={(e) => upd(m.id, { released: numIn(e.target.value) })} />}</Fld>
          <Fld label="Confidence %" hint="How likely you think it is. For your reference; it does not change the figures">{(id) => <Input id={id} type="number" min={0} max={100} value={saved.confidence ?? ''} onChange={(e) => upd(m.id, { confidence: numIn(e.target.value) })} />}</Fld>
          <Fld label="Cash flow">{(id) => <select id={id} className={selectCls} value={saved.oneTime ? 'once' : 'recurring'} onChange={(e) => upd(m.id, { oneTime: e.target.value === 'once' })}><option value="recurring">Recurring every month</option><option value="once">One time</option></select>}</Fld>
          <Fld label="Status">{(id) => <select id={id} className={selectCls} disabled={linked} value={m.status ?? 'Planned'} onChange={(e) => upd(m.id, { status: e.target.value as Milestone['status'] })}><option>Planned</option><option>Confirmed</option></select>}</Fld>
          <Fld label="Actual completion" hint="Fill in when it has really happened">{(id) => <Input id={id} type="month" disabled={linked} value={m.actual ?? ''} onChange={(e) => upd(m.id, { actual: e.target.value || null })} />}</Fld>
          <Fld label="Cash available from" hint={m.oneTime ? 'Blank uses the completion month' : 'Blank uses the month after completion (the same month for new income)'}>{(id) => <Input id={id} type="month" disabled={linked} value={m.redirectFrom ?? ''} onChange={(e) => upd(m.id, { redirectFrom: e.target.value || null })} />}</Fld>
        </div>
        {debt && <p className="text-xs text-muted-foreground">Linked to your recorded debt “{debt.label}” ({debt.status}{debtEnded(debt as any) ? '' : ' — still a debt on your records'}).</p>}
        <div><p className="text-xs font-medium mb-1">Where the released cash goes</p><AllocEditor released={cash} value={saved.allocations ?? []} destinations={DESTINATIONS} unit={m.oneTime ? '' : 'a month'} onChange={(a) => upd(m.id, { allocations: a })} /></div>
        <Fld label="Notes">{(id) => <Input id={id} value={saved.notes ?? ''} onChange={(e) => upd(m.id, { notes: e.target.value })} />}</Fld>
        {!p.demo && <div><p className="text-xs font-medium mb-1">Supporting documents</p><Attachments folder={`milestones/${m.id}`} files={saved.files ?? []} onChange={(f) => upd(m.id, { files: f })} label="Attach document" /></div>}
      </div>); })}
    {x.outlook && x.outlook.flows.length > 0 && <Section title="Where every redirected dollar comes from and goes" intro="One row per destination. Dollars with no destination are treated as spending money and never counted as savings.">
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Comes from</th><th className={th}>Available from</th><th className={th}>Goes to</th><th className={thr}>Amount</th><th className={thr}>Share</th><th className={th}>Status</th></tr></thead>
        <tbody>{x.outlook.flows.flatMap((f) => [...f.parts.map((q) => ({ f, label: q.label, amount: q.amount, pct: q.pct })), ...(f.unallocated > 0 ? [{ f, label: 'Not assigned', amount: f.unallocated, pct: Math.round((f.unallocated / f.released) * 10000) / 100 }] : [])]).map((r, n) => <tr key={n} className="border-t border-border/40"><td className={td}>{r.f.name}</td><td className={td}>{monthLabel(r.f.start)}</td><td className={td}>{r.label}</td><td className={tdr}>{usd(r.amount, 2)}{r.f.oneTime ? ' once' : ' / mo'}</td><td className={tdr}>{r.pct}%</td><td className={td}>{r.f.confirmed ? 'Confirmed' : 'Projected'}</td></tr>)}</tbody></table></div>
      <div className="overflow-x-auto mt-3"><table className="w-full text-sm"><thead><tr><th className={th}>Over the next 30 years</th>{(Object.keys(BUCKET_LABEL) as Bucket[]).map((b) => <th key={b} className={thr}>{BUCKET_LABEL[b]}</th>)}</tr></thead>
        <tbody><tr className="border-t border-border/40"><td className={td}>Released cash and freed mortgage payments</td>{(Object.keys(BUCKET_LABEL) as Bucket[]).map((b) => <td key={b} className={tdr}>{usd(b === 'MORTGAGE' ? i?.redirected ?? 0 : x.outlook!.fc.totals[b])}</td>)}</tr></tbody></table></div>
    </Section>}
    {p.loan && i && <Section title="What this does to the mortgage" intro={`Milestone dollars are added on top of ${x.plan.chosen.label}. Your saved plan itself is not changed.`}>
      {i.redirected <= 0 ? <p className="text-sm text-muted-foreground">No released cash is aimed at the mortgage inside the life of the loan, so the payoff date is unchanged at {monthLabel(i.before.payoffMonth)}.</p> : (<>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Kpi label="Mortgage payoff" value={monthLabel(i.after.payoffMonth)} sub={`${i.monthsSooner} ${i.monthsSooner === 1 ? 'month' : 'months'} sooner than ${monthLabel(i.before.payoffMonth)}`} /><Kpi label="Additional interest avoided" value={usd(i.additionalAvoided, 2)} sub={`Total avoided ${usd(i.interestAvoided)}`} /><Kpi label="Cash actually redirected" value={usd(i.redirected, 2)} sub={`${usd(i.monthlyBoost, 2)} more principal each month`} /><Kpi label="Saved per redirected dollar" value={i.perDollar != null ? `${Math.round(i.perDollar * 100)}¢` : 'Not available'} sub={i.marginalPerDollar != null ? `The next dollar would save about ${Math.round(i.marginalPerDollar * 100)}¢` : undefined} /></div>
        <div className="overflow-x-auto mt-3"><table className="w-full text-sm"><thead><tr><th className={th} /><th className={thr}>Without milestones</th><th className={thr}>With milestones</th></tr></thead><tbody>
          {([['Payoff date', monthLabel(i.before.payoffMonth), monthLabel(i.after.payoffMonth)], ['Loan term', `${i.before.months} payments (${yearsText(i.before.months)})`, `${i.after.months} payments (${yearsText(i.after.months)})`], ['Total interest paid', usd(i.before.totalInterest, 2), usd(i.after.totalInterest, 2)],
            ['Interest avoided against the standard schedule', usd(i.interestAvoidedBefore, 2), usd(i.interestAvoided, 2)], ['Payment months eliminated', String(i.standard.months - i.before.months), String(i.paymentsEliminated)],
            ...(eqWith && eqNone ? [[`Home equity in ${monthLabel(eqMonth)}`, usd(eqNone.equity), usd(eqWith.equity)]] : []), ...(withPt && nonePt ? [[`Projected net worth in ${monthLabel(horizon)}`, usd(nonePt.netWorth), usd(withPt.netWorth)]] : [])] as string[][]).map((r) => <tr key={r[0]} className="border-t border-border/40"><td className={td}>{r[0]}</td><td className={tdr}>{r[1]}</td><td className={tdr}>{r[2]}</td></tr>)}</tbody></table></div>
        {i.position && <p className="text-xs text-muted-foreground mt-2">When the first redirected dollar posts in {monthLabel(i.position.month)}, it is payment {i.position.payment} and the balance of {usd(i.position.balance, 2)} sits where payment {i.position.originalLine} of {i.position.of} would be on the original schedule.</p>}
      </>)}
    </Section>}
    <p className="text-xs text-muted-foreground">Freed debt payments can also be added to your saved plan from <Link className="underline" to={{ pathname: '/financial-freedom/recovery', search: p.search }}>Cash Flow Recovery</Link>; when they are, this page counts that money once.</p>
  </div>);
}

// ---- Student loan forgiveness ----
export function ForgivenessTracker(p: MsProps) {
  const x = useMilestones(p); const { ms, setMs } = p; const f: Pslf = ms.pslf ?? {}; const plan = x.pslf;
  const set = (patch: Partial<Pslf>) => setMs((s) => ({ ...s, pslf: { ...s.pslf, ...patch } }));
  const linked = x.milestones.find((m) => m.id === f.milestoneId);
  const delays = useMemo(() => (x.args && linked ? plan.delays.map((d) => ({ ...d, payoff: runOutlook(x.args!, { stress: { delayMonths: d.delay } }).impact.after })) : []), [x.args, linked, plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const track = () => { const id = newId(); setMs((s) => ({ ...s, milestones: [...(s.milestones ?? []), { id, name: 'Student loan forgiveness', category: 'Public Service Loan Forgiveness (PSLF)', owner: 'Household', status: 'Planned', allocations: [], files: [] }], pslf: { ...s.pslf, milestoneId: id } })); toast.success('Added to your milestones'); };
  const num = (key: keyof Pslf, label: string, hint?: string) => <Fld label={label} hint={hint}>{(id) => <Input id={id} type="number" value={(f[key] as number | null | undefined) ?? ''} onChange={(e) => set({ [key]: numIn(e.target.value) } as Partial<Pslf>)} />}</Fld>;
  const date = (key: keyof Pslf, label: string, type: 'month' | 'date', hint?: string) => <Fld label={label} hint={hint}>{(id) => <Input id={id} type={type} value={(f[key] as string | null | undefined) ?? ''} onChange={(e) => set({ [key]: e.target.value || null } as Partial<Pslf>)} />}</Fld>;
  return (<div className="space-y-4">
    <Section title="Public Service Loan Forgiveness tracker" intro="Reaching the required payment count, receiving approval and having forgiveness confirmed are three different moments. Only a confirmation date removes the debt from the plan.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {num('balance', 'Current student loan balance')}{num('required', 'Required qualifying payments', 'For example 120')}{num('completed', 'Completed qualifying payments')}
        <Fld label="Remaining qualifying payments">{(id) => <Input id={id} readOnly value={plan.remaining ?? ''} placeholder="Enter required and completed" />}</Fld>
        {num('payment', 'Current monthly payment')}{date('restart', 'Repayment restarts', 'month')}
        {date('eligibility', 'Expected eligibility (last qualifying payment)', 'month', plan.eligibilityFrom === 'counted' ? `Blank uses ${monthLabel(plan.eligibility!)}, counted from the payments left` : 'Blank is counted from the payments left')}
        {date('approval', 'Expected forgiveness approval', 'month', 'Blank uses the eligibility month')}
        {date('redirect', 'Cash redirected from', 'month', 'Blank uses the month after approval')}{date('confirmedOn', 'Forgiveness officially confirmed on', 'date', 'Leave blank until you have it in writing')}{date('certDue', 'Next employment certification due', 'date')}
      </div>
    </Section>
    <div className="grid gap-3 sm:grid-cols-2">
      <Section title="Estimated forgiveness">
        {plan.confirmed ? <p className="text-sm text-muted-foreground">Replaced by the confirmed date.</p> : plan.approval ? (<div className="grid gap-3 sm:grid-cols-2"><Kpi label="Payment count reached" value={plan.eligibility ? monthLabel(plan.eligibility) : 'Not counted'} sub={plan.remaining != null ? `${plan.remaining} payments left` : 'Payment counts not entered'} /><Kpi label="Approval expected" value={monthLabel(plan.approval)} sub="An estimate, not a decision" /><Kpi label="Cash could be redirected from" value={monthLabel(plan.redirect!)} sub={plan.payment != null ? `${usd(plan.payment, 2)} a month` : 'Payment not entered'} /><Kpi label="Still to pay before then" value={plan.stillToPay != null ? usd(plan.stillToPay) : 'Not available'} sub={plan.paymentsLeft != null ? `${plan.paymentsLeft} monthly payments` : undefined} /></div>)
          : <p className="text-sm text-muted-foreground">Enter the payment counts with a restart date, or an expected approval month, to estimate a date.</p>}
      </Section>
      <Section title="Confirmed forgiveness">
        {plan.confirmed ? <div className="grid gap-3 sm:grid-cols-2"><Kpi label="Confirmed" value={dateLabel(f.confirmedOn)} /><Kpi label="Cash redirected from" value={monthLabel(plan.redirect!)} sub={plan.payment != null ? `${usd(plan.payment, 2)} a month` : undefined} /></div>
          : <p className="text-sm text-muted-foreground">Not confirmed. The loan stays a debt in every projection{has(f.balance) ? ` at ${usd(f.balance)}` : ''}, and its payment is shown as projected cash only. Record the confirmation date above when official approval arrives.</p>}
        {plan.confirmed && !p.demo && <p className="text-xs text-muted-foreground mt-2">Also mark the loan as forgiven in <Link className="underline" to="/real-estate/budget">Real Estate &amp; Home Equity</Link> so it leaves your recorded debts.</p>}
      </Section>
    </div>
    {!linked ? <Section title="Track this as a milestone"><p className="text-sm text-muted-foreground mb-2">Add it to your milestones to choose where the freed payment goes and see what it does to the mortgage.</p><Button size="sm" onClick={track}>Add to milestones</Button></Section> : !plan.confirmed && (
      <Section title="If approval is delayed" intro={`What a later approval does to the mortgage payoff, with ${splitAllocations(releasedOf(linked), linked.allocations).parts.map((q) => `${usd(q.amount, 2)} to ${q.label}`).join(', ') || 'no destination chosen yet'}.`}>
        {delays.length === 0 ? <p className="text-sm text-muted-foreground">{p.loan ? 'Enter enough above to estimate an approval date.' : 'Add a mortgage to see the effect.'}</p> :
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Approval delay</th><th className={th}>Approval</th><th className={th}>Cash redirected from</th><th className={th}>Mortgage payoff</th><th className={thr}>Payments</th><th className={thr}>Against no delay</th></tr></thead>
            <tbody>{delays.map((d) => <tr key={d.delay} className="border-t border-border/40"><td className={td}>{d.delay === 0 ? 'None' : `${d.delay} ${d.delay === 1 ? 'month' : 'months'}`}</td><td className={td}>{monthLabel(d.approval!)}</td><td className={td}>{monthLabel(d.redirect!)}</td><td className={td}>{monthLabel(d.payoff.payoffMonth)}</td><td className={tdr}>{d.payoff.months}</td><td className={tdr}>{d.payoff.months - delays[0].payoff.months === 0 ? 'Same' : `${d.payoff.months - delays[0].payoff.months} mo later`}</td></tr>)}</tbody></table></div>}
        <p className="text-xs text-muted-foreground mt-2">Change the destinations under <Link className="underline" to={{ pathname: '/financial-freedom/milestones', search: p.search }}>Milestones</Link>.</p>
      </Section>)}
  </div>);
}

// ---- Financial freedom timeline ----
const VIEWS: [string, string][] = [['5', '5 years'], ['7', '7 years'], ['10', '10 years'], ['15', '15 years'], ['20', '20 years'], ['retire', 'To retirement age'], ['custom', 'Custom dates']];
export function FreedomTimeline(p: MsProps) {
  const x = useMilestones(p); const [view, setView] = useParam('view', '10'); const [cFrom, setCFrom] = useParam('from', ''); const [cTo, setCTo] = useParam('to', '');
  if (!p.loan || !x.outlook) return <>{p.noLoan}</>;
  const fc = x.outlook.fc; const last = fc.last!.month; const monthsBetween = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7)) + 1;
  const start = view === 'custom' && cFrom && cFrom >= x.from && cFrom <= last ? cFrom : x.from;
  const end = view === 'custom' ? (cTo && cTo > start ? (cTo > last ? last : cTo) : addMonths(start, 119)) : view === 'retire' ? (x.retireMonth && x.retireMonth > start ? (x.retireMonth > last ? last : x.retireMonth) : addMonths(start, 119)) : addMonths(start, Number(view) * 12 - 1);
  const years = Math.max(1, Math.ceil(monthsBetween(start, end) / 12)); const rows = fc.yearly.filter((y) => y.month >= start && y.month <= end); const marks = fc.markers.filter((m) => m.month >= start && m.month <= end);
  const rm = n0(p.ctx.raiseMonth) || 7; const raises = n0(p.ctx.raisePct) > 0 ? Array.from({ length: years + 1 }, (_, n) => `${Number(start.slice(0, 4)) + n}-${String(rm).padStart(2, '0')}`).filter((m) => m >= start && m <= end && m >= p.loan!.start) : [];
  return (<div className="space-y-4">
    <Pending p={p} />
    <Section title="Financial freedom timeline" intro="Debts falling, cash being released and wealth building, year by year.">
      <div className="flex flex-wrap items-end gap-3 mb-3">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Timeline view">{VIEWS.map(([key, label]) => <Button key={key} size="sm" variant={view === key ? 'default' : 'outline'} onClick={() => setView(key)}>{label}</Button>)}</div>
        {view === 'custom' && <><Fld label="From">{(id) => <Input id={id} type="month" className="w-40" min={x.from} max={last} value={cFrom} onChange={(e) => setCFrom(e.target.value)} />}</Fld><Fld label="To">{(id) => <Input id={id} type="month" className="w-40" min={x.from} max={last} value={cTo} onChange={(e) => setCTo(e.target.value)} />}</Fld></>}
      </div>
      {view === 'retire' && !x.retireMonth && <Note tone="warn">{x.birth ? 'A retirement age is not on record, so this shows 10 years. Add it under Redirection Scenarios.' : 'A birth date is not on record, so this shows 10 years. Add it in Real Estate & Home Equity.'}</Note>}
      <OutlookChart x={x} years={years} from={start} />
      <p className="text-xs text-muted-foreground mt-1">{monthLabel(start)} to {monthLabel(end)}{view === 'retire' && x.retireMonth ? ` — age ${x.retireAge}` : ''}. Projections run 30 years at most.</p>
    </Section>
    <Section title="Milestone markers" intro="When obligations disappear and available cash increases."><MarkerList marks={marks} />
      {raises.length > 0 && <p className="text-sm mt-3"><span className="font-medium">Salary increases:</span> {n0(p.ctx.raisePct)}% expected each {new Date(2000, rm - 1, 1).toLocaleDateString('en-US', { month: 'long' })} — about {usd(raiseIncrease(p.ctx, raises[0], raises[0]), 2)} more take-home a month in {raises[0].slice(0, 4)}, {usd(raiseIncrease(p.ctx, raises[0], raises[raises.length - 1]), 2)} a month in total by {raises[raises.length - 1].slice(0, 4)}. An estimate until each raise shows on a paystub.</p>}
    </Section>
    <Section title="Year by year">
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className={th}>Year end</th><th className={thr}>Mortgage</th><th className={thr}>Student loans</th><th className={thr}>Other debts</th><th className={thr}>Cash released / mo</th><th className={thr}>Into retirement / mo</th><th className={thr}>Retirement</th><th className={thr}>Savings and investments</th><th className={thr}>Home equity</th><th className={thr}>Net worth</th></tr></thead>
        <tbody>{rows.map((y) => <tr key={y.month} className="border-t border-border/40"><td className={td}>{y.year}</td><td className={tdr}>{usd(y.mortgage)}</td><td className={tdr}>{usd(y.studentDebt)}</td><td className={tdr}>{usd(y.otherDebt - y.studentDebt)}</td><td className={tdr}>{usd(y.released)}</td><td className={tdr}>{usd(y.toRetirement)}</td><td className={tdr}>{usd(y.retirement)}</td><td className={tdr}>{usd(y.savings + y.invested)}</td><td className={tdr}>{usd(y.equity)}</td><td className={tdr}>{usd(y.netWorth)}</td></tr>)}</tbody></table></div>
    </Section>
    <Estimates x={x} />
  </div>);
}

// ---- Redirection scenarios and sensitivity ----
export function RedirectionScenarios(p: MsProps) {
  const x = useMilestones(p); const { ms, setMs } = p; const [span, setSpan] = useParam('span', '10');
  const months = span === 'retire' && x.retireMonth && x.retireMonth > x.from ? Math.min(HORIZON, (Number(x.retireMonth.slice(0, 4)) - Number(x.from.slice(0, 4))) * 12 + Number(x.retireMonth.slice(5, 7)) - Number(x.from.slice(5, 7)) + 1) : (Number(span) || 10) * 12;
  const args = useMemo(() => (x.args ? { ...x.args, months } : null), [x.args, months]);
  const rows = useMemo(() => (args ? compareRedirection(args) : []), [args]);
  const defaults = defaultStress(p.ctx); const stress = { optimistic: { ...defaults.optimistic, ...ms.stress?.optimistic }, conservative: { ...defaults.conservative, ...ms.stress?.conservative } };
  const sens = useMemo(() => { if (!args) return null; const expected = runOutlook(args);
    return { expected, cols: (['optimistic', 'conservative'] as const).map((key) => ({ key, run: runOutlook(args, { stress: stress[key] }), why: explainStress(args, stress[key], expected) })) }; }, [args, JSON.stringify(stress)]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p.loan || !args || !sens) return <>{p.noLoan}</>;
  const setStress = (key: 'optimistic' | 'conservative', field: keyof Stress, v: string | number | null) => setMs((s) => ({ ...s, stress: { optimistic: s.stress?.optimistic ?? {}, conservative: s.stress?.conservative ?? {}, [key]: { ...s.stress?.[key], [field]: v } } }));
  const setA = (key: string, v: number | null) => setMs((s) => ({ ...s, assumptions: { ...s.assumptions, [key]: v } }));
  const endLabel = monthLabel(addMonths(x.from, months - 1)); const runs = [{ label: 'Optimistic', run: sens.cols[0].run }, { label: 'Expected', run: sens.expected }, { label: 'Conservative', run: sens.cols[1].run }];
  return (<div className="space-y-4">
    <Section title="Assumptions" intro="Used by every milestone projection. Returns are assumptions, never guaranteed outcomes.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Fld label="Investment return % a year" hint={`Blank uses ${n0(p.re.projection.returnPct)}% from your records`}>{(id) => <Input id={id} type="number" value={ms.assumptions?.returnPct ?? ''} onChange={(e) => setA('returnPct', numIn(e.target.value))} />}</Fld>
        <Fld label="Home value change % a year" hint={`Blank uses ${n0(p.re.projection.appreciationPct)}%`}>{(id) => <Input id={id} type="number" value={ms.assumptions?.appreciationPct ?? ''} onChange={(e) => setA('appreciationPct', numIn(e.target.value))} />}</Fld>
        <Fld label="Savings interest % a year" hint="Blank uses 0%">{(id) => <Input id={id} type="number" value={ms.assumptions?.savingsPct ?? ''} onChange={(e) => setA('savingsPct', numIn(e.target.value))} />}</Fld>
        <Fld label="Retirement age" hint={x.retireAge != null && ms.assumptions?.retireAge == null ? `Blank uses ${x.retireAge} from Financial Discovery` : 'Changing it moves the retirement view'}>{(id) => <Input id={id} type="number" value={ms.assumptions?.retireAge ?? ''} onChange={(e) => setA('retireAge', numIn(e.target.value))} />}</Fld>
      </div>
    </Section>
    <Section title="Compare where the released cash could go" intro={`The same released cash under each split, measured in ${endLabel}. Unassigned cash is treated as spent; once the mortgage is gone its payment follows your After the Mortgage choices.`}
      action={<div className="flex flex-wrap gap-1" role="group" aria-label="Comparison period">{[['5', '5 yr'], ['10', '10 yr'], ['15', '15 yr'], ['20', '20 yr'], ...(x.retireMonth ? [['retire', 'Retirement']] : [])].map(([key, label]) => <Button key={key} size="sm" variant={span === key ? 'default' : 'outline'} onClick={() => setSpan(key)}>{label}</Button>)}</div>}>
      {rows[0]?.released === 0 && <Note tone="warn">No milestone releases cash inside this period, so every option is the same. Add milestones or choose a longer period.</Note>}
      <div className="h-56"><ResponsiveContainer width="100%" height="100%"><BarChart data={rows.map((r) => ({ name: r.key, 'Net worth': r.netWorth, Retirement: r.retirement, 'Savings and investments': r.savings }))}><CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} /><XAxis dataKey="name" fontSize={11} /><YAxis tickFormatter={k} fontSize={11} width={52} /><Tooltip formatter={(v: number) => usd(v)} /><Legend />
        <Bar isAnimationActive={false} dataKey="Net worth" fill={COLORS[1]} /><Bar isAnimationActive={false} dataKey="Retirement" fill="#38bdf8" /><Bar isAnimationActive={false} dataKey="Savings and investments" fill={COLORS[3]} /></BarChart></ResponsiveContainer></div>
      <div className="overflow-x-auto mt-3"><table className="w-full text-sm"><thead><tr><th className={th}>Option</th><th className={th}>Mortgage payoff</th><th className={th}>Debt-free</th><th className={thr}>Interest avoided</th><th className={thr}>Retirement</th><th className={thr}>Savings and investments</th><th className={thr}>Net worth</th><th className={thr}>Spending cash / mo</th><th className={thr}>Liquidity against A</th><th className={thr}>Opportunity cost</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key} className="border-t border-border/40 align-top"><td className={td}><span className="font-medium">{r.label}</span>{r.best && <Badge className="ml-2">Highest net worth</Badge>}<p className="text-[11px] text-muted-foreground">{r.detail}</p></td><td className={td}>{monthLabel(r.payoffMonth)}</td><td className={td}>{r.debtFreeMonth ? monthLabel(r.debtFreeMonth) : 'After this period'}</td><td className={tdr}>{usd(r.interestAvoided)}</td><td className={tdr}>{usd(r.retirement)}</td><td className={tdr}>{usd(r.savings)}</td><td className={tdr}>{usd(r.netWorth)}</td><td className={tdr}>{usd(r.available)}</td><td className={tdr}>{usd(r.liquidity)}</td><td className={tdr}>{r.opportunityCost > 0 ? usd(r.opportunityCost) : 'None'}</td></tr>)}</tbody></table></div>
      <p className="text-xs text-muted-foreground mt-2">Opportunity cost is the projected net worth given up against the strongest option at a {x.returnPct}% assumed return; a lower return favours the mortgage, whose saving is certain. Liquidity is money you could reach without selling the home.</p>
    </Section>
    <Section title="What if things go differently" intro="Three projections of your saved split. Change any figure; each change is also run on its own so you can see what it does.">
      <div className="grid gap-4 lg:grid-cols-2">{sens.cols.map((c) => (<div key={c.key} className="rounded-lg border border-border/50 bg-card/50 p-3 space-y-2"><p className="text-sm font-semibold capitalize">{c.key}</p>
        <div className="grid gap-2 sm:grid-cols-2">{STRESS_FIELDS.map((fd) => <Fld key={fd.key} label={fd.label}>{(id) => fd.key === 'delayMonths' ? <select id={id} className={selectCls} value={String(stress[c.key].delayMonths ?? 0)} onChange={(e) => setStress(c.key, 'delayMonths', +e.target.value)}>{[0, 1, 3, 6, 12].map((d) => <option key={d} value={d}>{d === 0 ? 'No delay' : `${d} ${d === 1 ? 'month' : 'months'}`}</option>)}</select>
          : <Input id={id} type={fd.kind} value={(stress[c.key][fd.key] as any) ?? ''} onChange={(e) => setStress(c.key, fd.key, fd.kind === 'number' ? numIn(e.target.value) : e.target.value || null)} />}</Fld>)}</div>
        {c.why.length === 0 ? <p className="text-xs text-muted-foreground">Nothing differs from the expected plan.</p> : <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-1">{c.why.map((w) => <li key={w.label}>{w.text}</li>)}</ul>}
      </div>))}</div>
      <div className="overflow-x-auto mt-3"><table className="w-full text-sm"><thead><tr><th className={th} />{runs.map((r) => <th key={r.label} className={thr}>{r.label}</th>)}</tr></thead><tbody>
        {([['Mortgage freedom', (r: typeof sens.expected) => monthLabel(r.impact.after.payoffMonth)], ['Debt-free', (r: typeof sens.expected) => (r.fc.debtFreeMonth ? monthLabel(r.fc.debtFreeMonth) : 'After this period')], ['Interest avoided', (r: typeof sens.expected) => usd(r.impact.interestAvoided)],
          [`Retirement in ${endLabel}`, (r: typeof sens.expected) => usd(r.fc.last?.retirement)], [`Savings and investments in ${endLabel}`, (r: typeof sens.expected) => usd((r.fc.last?.savings ?? 0) + (r.fc.last?.invested ?? 0))], [`Net worth in ${endLabel}`, (r: typeof sens.expected) => usd(r.fc.last?.netWorth)]] as [string, (r: typeof sens.expected) => string][])
          .map(([label, fn]) => <tr key={label} className="border-t border-border/40"><td className={td}>{label}</td>{runs.map((r) => <td key={r.label} className={tdr}>{fn(r.run)}</td>)}</tr>)}</tbody></table></div>
      <p className="text-xs text-muted-foreground mt-2">A forgiveness delay moves only forgiveness milestones that are not confirmed. An income gap pauses extra payments, not the required payment. Unexpected bills and rising costs are paid from savings.</p>
    </Section>
  </div>);
}

// ---- After the mortgage ----
export function AfterMortgage(p: MsProps) {
  const x = useMilestones(p); const { ms, setMs } = p;
  if (!p.loan || !x.outlook) return <>{p.noLoan}</>;
  const h = !p.demo && p.prop ? housingPayment(p.prop) : null; const pi = x.outlook.impact.after.payment; const cont = h ? [['Property taxes', h.tax], ['Homeowners insurance', h.insurance], ['Homeowners association', h.hoa], ['Maintenance', n0((p.prop as any)?.monthlyMaintenance)]].filter(([, v]) => n0(v) > 0) as [string, number][] : [];
  const continuing = cont.reduce((t, [, v]) => t + v, 0); const r = afterMortgage({ payment: pi, continuing, allocations: ms.after ?? [], returnPct: x.returnPct, savingsPct: ms.assumptions?.savingsPct });
  const payoff = x.outlook.impact.after.payoffMonth;
  return (<div className="space-y-4">
    <Section title="When the mortgage reaches zero" intro={`Projected for ${monthLabel(payoff)}. Only the principal-and-interest payment is released; the costs of owning the home carry on.`}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Kpi label="Released every month" value={usd(r.released, 2)} sub={`Principal and interest, from ${monthLabel(addMonths(payoff, 1))}`} /><Kpi label="A year" value={usd(r.released * 12)} /><Kpi label="Continuing home costs" value={h ? `${usd(continuing, 2)} a month` : 'Not recorded'} sub={cont.map(([l, v]) => `${l} ${usd(v, 2)}`).join(' · ') || (p.demo ? 'Not part of the demonstration' : undefined)} /><Kpi label="Mortgage insurance" value={h && h.mi > 0 ? `${usd(h.mi, 2)} a month` : 'None recorded'} sub={h && h.mi > 0 ? 'Ends with the loan, or earlier if your lender removes it' : undefined} /></div>
      <p className="text-xs text-muted-foreground mt-2">Utilities also continue and are part of your regular budget. Extra payments you were making are not assumed to carry on after payoff.</p>
    </Section>
    <Section title="Where the freed payment goes" intro="Split it by percentage or dollars. Until you choose, the projections elsewhere assume it is invested.">
      <AllocEditor released={r.released} value={ms.after ?? []} destinations={AFTER_DESTINATIONS} unit="a month" onChange={(a) => setMs((s) => ({ ...s, after: a }))} />
    </Section>
    <Section title="Wealth it could build" intro={`Invested dollars grow at an assumed ${x.returnPct}% a year; savings at ${n0(ms.assumptions?.savingsPct)}%. Travel and giving are spent, not accumulated.`}>
      {(ms.after ?? []).length === 0 && <Note>No destinations chosen yet, so only the “if all of it were invested” column has figures.</Note>}
      <div className="overflow-x-auto mt-2"><table className="w-full text-sm"><thead><tr><th className={th}>Years after payoff</th><th className={thr}>You put in</th><th className={thr}>Investments</th><th className={thr}>Savings and goals</th><th className={thr}>Total built</th><th className={thr}>If all of it were invested</th></tr></thead>
        <tbody>{r.rows.map((y) => <tr key={y.years} className="border-t border-border/40"><td className={td}>{y.years} years · {monthLabel(addMonths(payoff, y.years * 12))}</td><td className={tdr}>{usd(y.contributed)}</td><td className={tdr}>{usd(y.invested)}</td><td className={tdr}>{usd(y.saved)}</td><td className={tdr}>{usd(y.total)}</td><td className={tdr}>{usd(y.ifAllInvested)}</td></tr>)}</tbody></table></div>
      <p className="text-xs text-muted-foreground mt-2">Assumed returns are not guaranteed. This is an illustration to compare choices, not a forecast.</p>
    </Section>
  </div>);
}
