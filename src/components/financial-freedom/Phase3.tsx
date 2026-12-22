// Financial Freedom Intelligence (Phase 3): schedules and actual payments, payment calendar, cash flow recovery, equity tracker, household and loan documents.
import { useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertTriangle, Bell, ChevronLeft, ChevronRight, Download, FileText, Info, Loader2, Trash2, Upload } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useHousehold } from '@/contexts/HouseholdContext';
import { RecordTable, newId } from '@/components/home-purchase/RecordTable';
import { Kpi, Section, usd, monthLabel, thisMonth, COLORS, RE_BUCKET } from '@/components/real-estate/shared';
import { addMonths, debtEnded, ageAt, type Property, type REState } from '@/lib/realEstate/engine';
import { project, fillStrategy, type Strategy, type DiscoveryProfile } from '@/lib/financialFreedom/engine';
import { detectConflicts } from '@/lib/financialFreedom/optimize';
import {
  reconcile, defaultAsOf, summarize, scheduleTable, SCHEDULE_HEADER, buildEvents, effectiveStrategies, eventImpact, eventsBetween, buildReminders, recoveryPlan, recoveryStrategy, equityProjection, contributions, reviewExtraction, auditEntries,
  RECOVERY_TARGETS, VALUE_SCENARIOS, DOC_FIELDS, type ActualPayment, type PaymentKind, type Snapshot, type EventOverride, type EventStatus, type ReminderPrefs, type Period, type AuditEntry, type RecoveryDebt, type PayEvent,
} from '@/lib/financialFreedom/tracking';
import { exportTable, type ExportFormat } from '@/lib/financialFreedom/exports';
import { conflictInput, type P2Props } from './Phase2';

export interface HNote { id: string; at: string; by: string; kind: 'Note' | 'Proposed change'; text: string; status?: 'Open' | 'Agreed' | 'Declined' }
export interface DocRecord { id: string; path: string; name: string; type: string; uploadedAt: string; by: string; extracted?: Record<string, any>; reviewedAt?: string }
export interface Tracking {
  payments: (Omit<ActualPayment, 'kind'> & { type?: string })[]; snapshots: Snapshot[]; overrides: Record<string, EventOverride>; reminders: ReminderPrefs; recovery: Record<string, string>;
  rates?: (number | null)[]; notes: HNote[]; docs: DocRecord[]; audit: AuditEntry[]; plan?: string; asOf?: string;
}
export const EMPTY_TRACKING: Tracking = { payments: [], snapshots: [], overrides: {}, reminders: {}, recovery: {}, notes: [], docs: [], audit: [] };
export interface P3Props extends P2Props { tracking: Tracking; setTracking: (fn: (t: Tracking) => Tracking) => void; prop: Property | null; setRe: (fn: (r: REState) => REState) => void; setProf: (fn: (p: DiscoveryProfile) => DiscoveryProfile) => void; user: string }

const n0 = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const k = (v: number) => `$${Math.round(v / 1000)}k`;
const selectCls = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dateLabel = (d?: string) => (d ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const yearsText = (months: number) => `${Math.floor(months / 12)} yr ${months % 12} mo`;
const PAY_TYPES: Record<string, PaymentKind> = { 'Regular payment': 'REGULAR', 'Extra principal': 'EXTRA', 'Missed payment': 'MISSED' };
export const toPayments = (t: Tracking): ActualPayment[] => (t.payments ?? []).map((p) => ({ ...p, kind: PAY_TYPES[p.type ?? ''] ?? null }));
function Fld({ label, hint, children }: { label: string; hint?: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return <div><Label htmlFor={id} className="text-xs">{label}</Label>{children(id)}{hint && <p className="text-[10px] text-muted-foreground mt-0.5">{hint}</p>}</div>;
}
const Note = ({ children, tone = 'info' }: { children: React.ReactNode; tone?: 'info' | 'warn' }) => (
  <p className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${tone === 'warn' ? 'border-prism-amber/40 bg-prism-amber/10' : 'border-border/50 bg-muted/40'}`}>{tone === 'info' ? <Info className="h-4 w-4 mt-0.5 shrink-0" /> : <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />}<span>{children}</span></p>);
const Th = ({ children, right }: { children?: React.ReactNode; right?: boolean }) => <th className={`py-1 pr-3 font-normal ${right ? 'text-right' : ''}`}>{children}</th>;
const Td = ({ children, right }: { children?: React.ReactNode; right?: boolean }) => <td className={`py-1.5 pr-3 ${right ? 'text-right tabular-nums' : ''}`}>{children}</td>;
function Exports({ onExport }: { onExport: (f: ExportFormat) => Promise<void> | void }) {
  const [busy, setBusy] = useState(false); const run = async (f: ExportFormat) => { setBusy(true); try { await onExport(f); } catch (e: any) { toast.error(`Could not create the file: ${e.message ?? e}`); } setBusy(false); };
  return <div className="flex flex-wrap gap-1">{(['csv', 'xlsx', 'pdf'] as ExportFormat[]).map((f) => <Button key={f} size="sm" variant="outline" disabled={busy} onClick={() => run(f)}><Download className="h-4 w-4 mr-1" />{f === 'csv' ? 'CSV' : f === 'xlsx' ? 'Excel' : 'PDF'}</Button>)}</div>;
}

/** The plan every Phase 3 tool follows: the Official scenario when one is chosen, otherwise all active strategies, with calendar changes applied. */
export function usePlan(p: P3Props) {
  const { loan, tracking, mortgageStrategies, results, ctx, mortgageLabel } = p;
  return useMemo(() => {
    const live = results.filter((r) => !r.scenario.archived); const choices = [{ key: 'active', label: 'All active payment strategies', strategies: mortgageStrategies }, ...live.map((r) => { const picked = mortgageStrategies.filter((s) => r.scenario.strategyIds.includes(s.id));
      return { key: r.scenario.id, label: `${r.scenario.role ? `${r.scenario.role}: ` : ''}${r.scenario.name}`, strategies: r.need && r.need.amount > 0 ? [...picked, fillStrategy(r.scenario.fill ?? 'MONTHLY', r.need.amount)] : picked }; })];
    const chosen = choices.find((c) => c.key === tracking.plan) ?? choices.find((c) => c.key === live.find((r) => r.scenario.role === 'Official')?.scenario.id) ?? choices[0];
    if (!loan) return { choices, chosen, payments: [] as ActualPayment[], events: [] as PayEvent[], effective: [] as Strategy[], planned: null, original: null };
    const payments = toPayments(tracking); const events = buildEvents(loan, chosen.strategies, ctx, tracking.overrides ?? {}, payments, mortgageLabel); const effective = effectiveStrategies(events);
    return { choices, chosen, payments, events, effective, planned: project(loan, effective), original: project(loan) };
  }, [loan, tracking.plan, tracking.overrides, tracking.payments, mortgageStrategies, results, JSON.stringify(ctx), mortgageLabel]); // eslint-disable-line react-hooks/exhaustive-deps
}
function PlanPicker({ p, plan }: { p: P3Props; plan: ReturnType<typeof usePlan> }) {
  return <Fld label="Plan followed">{(id) => <select id={id} className={selectCls} value={plan.chosen.key} onChange={(e) => p.setTracking((t) => ({ ...t, plan: e.target.value }))}>{plan.choices.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>}</Fld>;
}
const useParam = (key: string, fallback: string) => { const [params, setParams] = useSearchParams(); return [params.get(key) ?? fallback, (v: string) => setParams((q) => { const n = new URLSearchParams(q); if (v === fallback) n.delete(key); else n.set(key, v); return n; }, { replace: true })] as const; };

// ---- Schedules & actual payments ----
export function Schedules(p: P3Props) {
  const { loan, tracking, setTracking } = p; const plan = usePlan(p); const [view, setView] = useParam('schedule', 'projected'); const [period, setPeriod] = useParam('period', 'year');
  const asOf = loan ? tracking.asOf || defaultAsOf(loan, plan.payments, tracking.snapshots ?? [], today()) : '';
  const rec = useMemo(() => (loan ? reconcile(loan, plan.payments, tracking.snapshots ?? [], asOf, plan.effective) : null), [loan, plan.payments, tracking.snapshots, asOf, plan.effective]);
  if (!loan || !rec || !plan.original || !plan.planned) return <>{p.noLoan}</>;
  const sets = { original: { label: 'Original lender schedule', rows: plan.original.rows as any[], status: 'Original schedule' }, projected: { label: 'Projected accelerated schedule', rows: plan.planned.rows as any[], status: 'Projected' }, actual: { label: 'Actual payments and reconciliation', rows: rec.rows as any[], status: '' } };
  const cur = sets[view as keyof typeof sets] ?? sets.projected; const sum = summarize(cur.rows, period as Period);
  const span = Math.max(24, rec.rows.length + 12); const actualMap = new Map(rec.rows.map((r) => [r.month, r.balance])); const planMap = new Map(plan.planned.rows.map((r) => [r.month, r.balance]));
  const chart = plan.original.rows.slice(0, span).map((r) => ({ month: r.month, original: r.balance, projected: planMap.get(r.month) ?? 0, ...(actualMap.has(r.month) ? { actual: actualMap.get(r.month) } : {}) }));
  const doExport = (f: ExportFormat) => exportTable(f, `financial-freedom-${view}-schedule`, `${p.mortgageLabel}: ${cur.label}`, [
    `Loan ${usd(loan.balance, 2)} at ${loan.ratePct}% · first payment ${monthLabel(loan.start)} · created ${dateLabel(today())}`,
    view === 'actual' ? `Actual interest paid through ${monthLabel(rec.lastMonth ?? undefined)}: ${usd(rec.interestPaid, 2)}. Months without a recorded payment are assumed paid as scheduled.` : `Projected interest: ${usd(cur.rows[cur.rows.length - 1]?.cumInterest ?? 0, 2)}. A projection, not a guarantee; scheduled monthly estimate.`,
    view === 'projected' ? `Projected interest avoided against the original schedule: ${usd(plan.original.totalInterest - plan.planned.totalInterest, 2)} (${plan.chosen.label}).` : view === 'actual' ? `Projected interest still to be avoided if the plan continues: ${usd(rec.interestAvoided, 2)}. This is a projection, not interest already saved.` : 'No extra payments.',
  ], SCHEDULE_HEADER, scheduleTable(cur.rows, plan.original.rows, { status: cur.status, remainingAfter: view === 'actual' ? rec.monthsRemaining : undefined }));
  const setPayments = (fn: (r: any[]) => any[]) => setTracking((t) => ({ ...t, payments: fn(t.payments ?? []) as any })); const setSnaps = (fn: (r: any[]) => any[]) => setTracking((t) => ({ ...t, snapshots: fn(t.snapshots ?? []) as any }));
  return (<div className="space-y-4">
    <Section title="Where the loan stands" intro="Interest already paid and interest a plan is expected to avoid are kept apart: the first is history, the second is a projection.">
      <div className="grid gap-3 sm:grid-cols-3 mb-3"><PlanPicker p={p} plan={plan} /><Fld label="History runs through" hint="Blank uses the latest recorded month">{(id) => <Input id={id} type="month" value={tracking.asOf ?? ''} onChange={(e) => setTracking((t) => ({ ...t, asOf: e.target.value }))} />}</Fld></div>
      {!rec.started && <Note>The first payment is due in {monthLabel(loan.start)}, so there is no payment history yet. Figures below are the plan; actual payments start counting once that month arrives.</Note>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mt-3">
        <Kpi label={rec.started ? `Principal balance, ${monthLabel(rec.lastMonth!)}` : 'Principal balance'} value={usd(rec.balance, 2)} sub={rec.started ? (Math.abs(rec.aheadBy) < 0.01 ? 'On plan' : rec.aheadBy > 0 ? `${usd(rec.aheadBy, 2)} ahead of plan` : `${usd(-rec.aheadBy, 2)} behind plan`) : 'Loan not started'} />
        <Kpi label="Interest paid to date" value={usd(rec.interestPaid, 2)} sub={`Principal ${usd(rec.principalPaid, 2)} · extra ${usd(rec.extraPaid, 2)}`} />
        <Kpi label="Projected interest avoided" value={usd(rec.interestAvoided)} sub="If the plan continues; not yet realized" />
        <Kpi label="Revised payoff" value={monthLabel(rec.payoffMonth ?? undefined)} sub={`${rec.monthsRemaining} payments left · original line ${rec.originalLine} of ${rec.originalMonths}`} />
      </div>
      {rec.assumedMonths > 0 && <p className="text-xs text-muted-foreground mt-2">{rec.assumedMonths} {rec.assumedMonths === 1 ? 'month has' : 'months have'} no recorded regular payment and {rec.assumedMonths === 1 ? 'is' : 'are'} assumed paid as scheduled.</p>}
      {rec.notYetApplied > 0 && <p className="text-xs text-muted-foreground mt-1">{rec.notYetApplied} recorded {rec.notYetApplied === 1 ? 'payment is' : 'payments are'} dated after {monthLabel(asOf)} and not counted yet.</p>}
    </Section>
    <Section title="Actual versus projected" intro="Remaining balance on the original schedule, on your plan, and as actually paid.">
      <div className="h-64"><ResponsiveContainer width="100%" height="100%"><LineChart data={chart}><CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} /><XAxis dataKey="month" fontSize={10} minTickGap={30} /><YAxis tickFormatter={k} fontSize={11} width={48} domain={['auto', 'auto']} /><Tooltip formatter={(v: number) => usd(v, 2)} /><Legend />
        <Line isAnimationActive={false} dataKey="original" name="Original schedule" stroke={COLORS[0]} dot={false} strokeWidth={2} /><Line isAnimationActive={false} dataKey="projected" name="Projected plan" stroke={COLORS[1]} dot={false} strokeWidth={2} /><Line isAnimationActive={false} dataKey="actual" name="Actual" stroke={COLORS[2]} dot={{ r: 2 }} strokeWidth={2} /></LineChart></ResponsiveContainer></div>
    </Section>
    <Section title="Schedules" action={<Exports onExport={doExport} />} intro="Exports hold every monthly line of the schedule shown.">
      <div className="flex flex-wrap items-end gap-3 mb-3">
        <div role="group" aria-label="Schedule" className="flex gap-1">{(Object.keys(sets) as (keyof typeof sets)[]).map((key) => <Button key={key} size="sm" variant={view === key ? 'default' : 'outline'} aria-pressed={view === key} onClick={() => setView(key)}>{sets[key].label}</Button>)}</div>
        <div className="w-40"><Fld label="Show by">{(id) => <select id={id} className={selectCls} value={period} onChange={(e) => setPeriod(e.target.value)}><option value="month">Month</option><option value="quarter">Quarter</option><option value="year">Year</option></select>}</Fld></div>
      </div>
      {sum.length === 0 ? <p className="text-sm text-muted-foreground">Nothing to show yet.</p> : <div className="overflow-x-auto max-h-[28rem] overflow-y-auto"><table className="w-full text-sm"><thead className="sticky top-0 bg-card"><tr className="text-left text-xs text-muted-foreground"><Th>Period</Th><Th right>Payments</Th><Th right>Principal</Th><Th right>Interest</Th><Th right>Extra principal</Th><Th right>Ending balance</Th></tr></thead>
        <tbody>{sum.map((r) => <tr key={r.period} className="border-t border-border/40"><Td>{period === 'month' ? monthLabel(r.period) : r.period}</Td><Td right>{r.payments}</Td><Td right>{usd(r.principal, 2)}</Td><Td right>{usd(r.interest, 2)}</Td><Td right>{usd(r.extra, 2)}</Td><Td right>{usd(r.balance, 2)}</Td></tr>)}</tbody></table></div>}
    </Section>
    <Section title="Payments made" intro="Record what actually posted. A payment marked paid in the Payment Calendar appears here too.">
      {rec.duplicates.length > 0 && <div className="mb-3 space-y-2">{rec.duplicates.map((d) => <Note key={d.id} tone="warn">A payment looks like it was entered twice and is counted once. <Button size="sm" variant="outline" className="ml-2 h-7" onClick={() => setPayments((l) => l.map((x) => (x.id === d.id ? { ...x, distinct: true, importKey: '' } : x)))}>They are separate payments</Button> <Button size="sm" variant="ghost" className="h-7" onClick={() => setPayments((l) => l.filter((x) => x.id !== d.id))}>Remove the duplicate</Button></Note>)}</div>}
      <RecordTable rows={(tracking.payments ?? []) as any} setRows={setPayments} addLabel="Record a payment" titleKey="type" empty="No payments recorded yet." fields={[
        { key: 'date', label: 'Date posted', type: 'date' }, { key: 'type', label: 'Type', type: 'select', options: Object.keys(PAY_TYPES) }, { key: 'amount', label: 'Amount', type: 'number', hint: 'Regular: principal and interest only, blank uses the scheduled amount. Extra: the principal-only amount.' },
        { key: 'source', label: 'Payment source' }, { key: 'contributor', label: 'Paid by' }, { key: 'importKey', label: 'Statement reference', hint: 'Stops the same statement line being counted twice' }, { key: 'note', label: 'Note', type: 'textarea' }]} />
    </Section>
    <Section title="Statement balances" intro="Enter the principal balance from a lender statement. It replaces the calculated balance for that month and shows any difference.">
      {rec.rows.filter((r) => r.statementDiff != null && Math.abs(r.statementDiff) >= 0.005).map((r) => <p key={r.month} className="text-xs mb-2">{monthLabel(r.month)}: the statement is {usd(Math.abs(r.statementDiff!), 2)} {r.statementDiff! > 0 ? 'higher' : 'lower'} than calculated. The statement balance is used from that month on.</p>)}
      <RecordTable rows={(tracking.snapshots ?? []) as any} setRows={setSnaps} addLabel="Add statement balance" titleKey="date" empty="No statement balances yet." fields={[{ key: 'date', label: 'Statement date', type: 'date' }, { key: 'balance', label: 'Principal balance', type: 'number' }, { key: 'source', label: 'Source' }]} />
    </Section>
  </div>);
}

// ---- Payment Calendar ----
const SPANS: Record<string, number> = { month: 1, quarter: 3, year: 12 };
const REMINDERS: [keyof ReminderPrefs, string][] = [['extra', 'Extra principal payment coming due'], ['shortfall', 'Payment funding shortfall'], ['refund', 'Expected tax refund allocation'], ['raise', 'Annual raise review'], ['statement', 'Mortgage statement reconciliation'], ['review', 'Annual financial plan review']];
export function PaymentCalendar(p: P3Props) {
  const { loan, tracking, setTracking, ctx } = p; const plan = usePlan(p); const [view, setView] = useParam('view', 'quarter');
  const first = loan ? (thisMonth() > loan.start ? thisMonth() : loan.start) : thisMonth(); const [from, setFrom] = useParam('from', first); const span = SPANS[view] ?? 3;
  const shown = useMemo(() => eventsBetween(plan.events, from, span), [plan.events, from, span]);
  const impacts = useMemo(() => (loan && plan.planned ? new Map(shown.filter((e) => e.kind === 'EXTRA').map((e) => [e.key, eventImpact(loan, plan.effective, plan.planned!.totalInterest, e)])) : new Map<string, number>()), [loan, shown, plan.effective, plan.planned]);
  const check = useMemo(() => detectConflicts(conflictInput(p)).conflicts.find((c) => c.kind === 'UNFUNDED_PAYMENT' || c.kind === 'PAYMENTS_EXCEED_SURPLUS'), [loan, p.strategies, JSON.stringify(ctx), p.prof, p.re, p.demo]); // eslint-disable-line react-hooks/exhaustive-deps
  const reminders = useMemo(() => (loan ? buildReminders({ events: plan.events, today: today(), prefs: tracking.reminders, loan, raiseMonth: ctx.raiseMonth ?? 7, shortfall: check?.message ?? null, lastStatementMonth: (tracking.snapshots ?? []).map((s) => (s.date ?? '').slice(0, 7)).sort().pop() ?? null }) : []), [loan, plan.events, tracking.reminders, tracking.snapshots, ctx.raiseMonth, check]);
  if (!loan) return <>{p.noLoan}</>;
  const over = (key: string, patch: EventOverride) => setTracking((t) => ({ ...t, overrides: { ...t.overrides, [key]: { ...t.overrides?.[key], ...patch } } }));
  const markPaid = (e: PayEvent) => { setTracking((t) => ({ ...t, payments: [...(t.payments ?? []).filter((x) => x.eventKey !== e.key), { id: newId(), date: today(), type: e.kind === 'REGULAR' ? 'Regular payment' : 'Extra principal', amount: e.kind === 'REGULAR' ? null : e.amount, source: e.source, contributor: e.member, eventKey: e.key }] })); toast.success('Recorded as paid today. Change the date under Schedules if it posted on another day.'); };
  const undoPaid = (e: PayEvent) => setTracking((t) => ({ ...t, payments: (t.payments ?? []).filter((x) => x.eventKey !== e.key) }));
  const months = [...new Set(shown.map((e) => e.month))]; const extraTotal = shown.filter((e) => e.kind === 'EXTRA' && e.status !== 'Skipped').reduce((t, e) => t + e.amount, 0);
  return (<div className="space-y-4">
    <Section title="Reminders" intro="Shown here whenever one applies. Nothing is sent by email or text.">
      {reminders.length === 0 ? <p className="text-sm text-muted-foreground">Nothing needs attention right now.</p> : <ul className="space-y-2">{reminders.map((r) => <li key={r.key} className="flex items-start gap-2 rounded-md border border-prism-amber/40 bg-prism-amber/10 px-3 py-2 text-sm"><Bell className="h-4 w-4 mt-0.5 shrink-0" /><span><strong>{r.label}</strong> · {dateLabel(r.date)}<br /><span className="text-muted-foreground">{r.detail}</span></span></li>)}</ul>}
      <fieldset className="mt-3"><legend className="text-xs font-medium mb-1">Remind me about</legend><div className="flex flex-wrap gap-x-4 gap-y-1">{REMINDERS.map(([key, label]) => <label key={key} className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={tracking.reminders?.[key] !== false} onChange={(e) => setTracking((t) => ({ ...t, reminders: { ...t.reminders, [key]: e.target.checked } }))} />{label}</label>)}</div></fieldset>
      <div className="mt-2 w-56"><Fld label="Days ahead for extra payments">{(id) => <Input id={id} type="number" placeholder="7" value={tracking.reminders?.extraDays ?? ''} onChange={(e) => setTracking((t) => ({ ...t, reminders: { ...t.reminders, extraDays: e.target.value === '' ? null : +e.target.value } }))} />}</Fld></div>
    </Section>
    <Section title="Payment calendar" intro="Required payments and every planned extra payment. Moving a payment changes its month; it is never added twice.">
      <div className="flex flex-wrap items-end gap-3 mb-3">
        <div role="group" aria-label="Calendar view" className="flex gap-1">{Object.keys(SPANS).map((v) => <Button key={v} size="sm" variant={view === v ? 'default' : 'outline'} aria-pressed={view === v} onClick={() => setView(v)}>{v === 'month' ? 'Month' : v === 'quarter' ? 'Quarter' : 'Year'}</Button>)}</div>
        <div className="flex items-center gap-1"><Button size="sm" variant="outline" aria-label="Earlier" onClick={() => setFrom(addMonths(from, -span))}><ChevronLeft className="h-4 w-4" /></Button><span className="text-sm px-2">{monthLabel(from)}{span > 1 ? ` – ${monthLabel(addMonths(from, span - 1))}` : ''}</span><Button size="sm" variant="outline" aria-label="Later" onClick={() => setFrom(addMonths(from, span))}><ChevronRight className="h-4 w-4" /></Button></div>
        <div className="w-64"><PlanPicker p={p} plan={plan} /></div>
      </div>
      {shown.length === 0 ? <p className="text-sm text-muted-foreground">No payments fall in this period.</p> : months.map((m) => (<div key={m} className="mb-4"><h3 className="text-sm font-semibold mb-1">{monthLabel(m)}</h3>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><Th>Due</Th><Th>Payment</Th><Th right>Amount</Th><Th>Target</Th><Th>Funding source</Th><Th>Responsible</Th><Th>Status</Th><Th right>Projected impact</Th><Th>Actions</Th></tr></thead>
          <tbody>{shown.filter((e) => e.month === m).map((e) => <tr key={e.key} className={`border-t border-border/40 align-top ${e.status === 'Skipped' ? 'opacity-60' : ''}`}>
            <Td>{dateLabel(e.date)}{e.moved && <p className="text-[11px] text-muted-foreground">Moved from {monthLabel(e.originalMonth)}</p>}</Td><Td>{e.type}</Td><Td right>{usd(e.amount, 2)}</Td><Td>{e.target}</Td><Td>{e.source}</Td><Td>{e.member || 'Not assigned'}</Td>
            <Td>{e.status === 'Paid' ? <><Badge>Paid</Badge><p className="text-[11px] text-muted-foreground">Confirmed {dateLabel(e.actualDate)}</p></> : e.kind === 'REGULAR' ? <Badge variant="outline">Due</Badge> :
              <select aria-label={`Status of ${e.type}, ${monthLabel(e.originalMonth)}`} className="h-8 rounded-md border border-input bg-background px-1 text-xs" value={e.status} onChange={(ev) => over(e.key, { status: ev.target.value as EventStatus })}><option>Planned</option><option>Funded</option><option>Skipped</option></select>}</Td>
            <Td right>{e.kind === 'EXTRA' ? (e.status === 'Skipped' ? 'None' : `${usd(impacts.get(e.key) ?? 0)} interest avoided`) : 'Required'}</Td>
            <Td><div className="flex flex-wrap items-center gap-1">{e.status === 'Paid' ? <Button size="sm" variant="ghost" className="h-7" onClick={() => undoPaid(e)}>Undo</Button> : e.status !== 'Skipped' && (e.month <= thisMonth() ? <Button size="sm" variant="outline" className="h-7" onClick={() => markPaid(e)}>Mark paid</Button> : <span className="text-[11px] text-muted-foreground">Not due yet</span>)}
              {e.kind === 'EXTRA' && e.status !== 'Paid' && <label className="flex items-center gap-1 text-[11px] text-muted-foreground">Move to<input type="month" aria-label={`Move ${e.type}, ${monthLabel(e.originalMonth)}`} className="h-7 rounded-md border border-input bg-background px-1 text-xs" value={e.moved ? e.month : ''} onChange={(ev) => over(e.key, { movedTo: ev.target.value || null })} /></label>}</div></Td></tr>)}</tbody></table></div></div>))}
      <p className="text-xs text-muted-foreground">Extra principal planned in this period: {usd(extraTotal, 2)}. Due dates use the first of the month until your lender's due date is on record. A payment can be marked paid once its month arrives and it has posted.</p>
    </Section>
  </div>);
}

// ---- Cash Flow Recovery ----
const FROM_RECORD: Record<string, string> = { 'Mortgage principal': 'Mortgage acceleration', Investments: 'Investments', 'Emergency savings': 'Emergency savings', 'Home improvement goals': 'Family goals', 'SBA principal': 'Other debt' };
const DEMO_DEBTS: RecoveryDebt[] = [{ id: 'demo-retirement', label: 'Retirement plan loan', payment: 168, ended: false, endMonth: '2031-12' }, { id: 'demo-student', label: 'Student loans', payment: 390, ended: false, endMonth: '2032-12', forgiveness: true }, { id: 'demo-sba', label: 'SBA loan', payment: 296, ended: false }];
export function CashFlowRecovery(p: P3Props) {
  const { loan, re, tracking, setTracking, strategies, setStrategies, mortgageLabel } = p;
  const debts: RecoveryDebt[] = p.demo ? DEMO_DEBTS : re.debts.map((d) => ({ id: d.id, label: d.label, payment: n0(d.payment), ended: debtEnded(d), endMonth: d.expectedEnd ? d.expectedEnd.slice(0, 7) : null, forgiveness: d.status === 'Forgiveness pending' || d.status === 'Forgiven (confirmed)' }));
  const fromRecord = (id: string) => (p.demo ? null : FROM_RECORD[re.debts.find((d) => d.id === id)?.redirectTo ?? ''] ?? null);
  const prefs = Object.fromEntries(debts.map((d) => [d.id, tracking.recovery?.[d.id] || fromRecord(d.id)])); const start = loan && loan.start > thisMonth() ? loan.start : thisMonth();
  const r = recoveryPlan(debts, prefs, start, 120); const yearly = r.timeline.filter((t, i) => t.month.endsWith('-12') || i === r.timeline.length - 1).map((t) => ({ year: t.month.slice(0, 4), confirmed: t.confirmed, projected: t.projected }));
  if (!debts.length) return <Section title="Cash flow recovery"><p className="text-sm text-muted-foreground">No other debts are on record. Add plan debts in <Link className="underline" to="/real-estate/budget">Real Estate &amp; Home Equity</Link> and their payments will appear here as they end.</p></Section>;
  return (<div className="space-y-4">
    <Section title="Payments your debts will free up" intro="When a debt is paid off or its forgiveness is confirmed, its payment becomes available. Nothing is redirected until you choose where it goes.">
      <div className="grid gap-3 sm:grid-cols-3"><Kpi label="Released now" value={`${usd(r.confirmedMonthly, 2)} a month`} sub="From debts confirmed as ended" /><Kpi label="Expected later" value={`${usd(r.projectedMonthly, 2)} a month`} sub="A projection until each debt ends" /><Kpi label="No destination chosen" value={`${usd(r.unallocated, 2)} a month`} /></div>
      {p.demo && <p className="text-xs text-muted-foreground mt-2">Example debts and dates for the demonstration only.</p>}
    </Section>
    <Section title="Where each freed payment goes">
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><Th>Debt</Th><Th right>Monthly payment</Th><Th>Released</Th><Th>Send it to</Th><Th>In your plan</Th></tr></thead>
        <tbody>{r.items.map((d) => { const s = loan ? recoveryStrategy(d, mortgageLabel, today()) : null; const added = strategies.some((x) => x.id === `recovery-${d.id}`); const saved = tracking.recovery?.[d.id];
          return (<tr key={d.id} className="border-t border-border/40 align-top"><Td>{d.label}</Td><Td right>{usd(d.payment, 2)}</Td>
            <Td>{d.ended ? <Badge>Released{d.month ? ` ${monthLabel(d.month)}` : ''}</Badge> : d.month ? <>{d.forgiveness ? 'Forgiveness expected ' : 'Expected '}{monthLabel(d.month)}<p className="text-[11px] text-muted-foreground">Not counted until confirmed</p></> : 'End date not recorded'}</Td>
            <Td><select aria-label={`Destination for ${d.label}`} className="h-8 rounded-md border border-input bg-background px-1 text-xs" value={d.target ?? ''} onChange={(e) => setTracking((t) => ({ ...t, recovery: { ...t.recovery, [d.id]: e.target.value } }))}><option value="">Not chosen</option>{RECOVERY_TARGETS.map((t) => <option key={t}>{t}</option>)}</select>{!saved && d.target && <p className="text-[11px] text-muted-foreground">From your home record</p>}</Td>
            <Td>{d.target !== 'Mortgage acceleration' ? <span className="text-xs text-muted-foreground">{d.target ? 'Tracked here only' : 'Choose a destination'}</span> : !s ? <span className="text-xs text-muted-foreground">Needs an end date</span> :
              added ? <div className="flex items-center gap-1"><Badge variant="outline">Added from {monthLabel(s.start)}</Badge><Button size="sm" variant="ghost" className="h-7" onClick={() => setStrategies((l) => (l ?? []).filter((x) => x.id !== s.id))}>Remove</Button></div> :
              <Button size="sm" variant="outline" className="h-7" onClick={() => { setStrategies((l) => [...(l ?? []).filter((x) => x.id !== s.id), s]); toast.success('Added to Payment Strategies'); }}>Add to Payment Strategies from {monthLabel(s.start)}</Button>}</Td></tr>); })}</tbody></table></div>
      <p className="text-xs text-muted-foreground mt-3">A freed payment added to the mortgage becomes one payment strategy, so it is never counted twice. Payments from debts that have not ended yet are projections.</p>
    </Section>
    <Section title="Cash flow recovery timeline" intro="Monthly cash released at each year end.">
      <div className="h-56"><ResponsiveContainer width="100%" height="100%"><BarChart data={yearly}><CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} /><XAxis dataKey="year" fontSize={11} /><YAxis tickFormatter={(v: number) => `$${v}`} fontSize={11} width={48} /><Tooltip formatter={(v: number) => usd(v, 2)} /><Legend />
        <Bar isAnimationActive={false} dataKey="confirmed" name="Released (confirmed)" stackId="a" fill={COLORS[1]} /><Bar isAnimationActive={false} dataKey="projected" name="Expected (projection)" stackId="a" fill={COLORS[3]} /></BarChart></ResponsiveContainer></div>
      <div className="overflow-x-auto mt-3"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><Th>Destination</Th><Th right>Released now</Th><Th right>Expected later</Th></tr></thead>
        <tbody>{Object.entries(r.byTarget).map(([t, v]) => <tr key={t} className="border-t border-border/40"><Td>{t}</Td><Td right>{usd(v.confirmed, 2)}</Td><Td right>{usd(v.projected, 2)}</Td></tr>)}</tbody></table></div>
    </Section>
  </div>);
}

// ---- Equity Tracker ----
export function EquityTracker(p: P3Props) {
  const { loan, prop, tracking, setTracking, re } = p; const plan = usePlan(p); const [scenario, setScenario] = useParam('value', 'moderate');
  const asOf = loan ? tracking.asOf || defaultAsOf(loan, plan.payments, tracking.snapshots ?? [], today()) : '';
  const rec = useMemo(() => (loan ? reconcile(loan, plan.payments, tracking.snapshots ?? [], asOf, plan.effective) : null), [loan, plan.payments, tracking.snapshots, asOf, plan.effective]);
  if (!loan || !rec) return <>{p.noLoan}</>;
  const value = p.demo ? 233000 : n0(prop?.marketValue) || n0(prop?.purchasePrice); const price = p.demo ? 217000 : n0(prop?.purchasePrice);
  const rates = VALUE_SCENARIOS.map((s, i) => tracking.rates?.[i] ?? (s.key === 'moderate' && !p.demo && prop?.appreciationPct != null ? n0(prop.appreciationPct) : s.pct));
  const eq = equityProjection({ value, balance: rec.balance, rows: rec.forward?.rows ?? [], rates, years: 30 }); const si = Math.max(0, VALUE_SCENARIOS.findIndex((s) => s.key === scenario));
  const age = !p.demo && re.birthDate && rec.payoffMonth ? ageAt(re.birthDate, rec.payoffMonth) : null;
  const bars = eq.yearly.map((y) => ({ year: y.year, start: eq.startEquity, principal: y.principalReduction, appreciation: y.scenarios[si].appreciation }));
  const lines = eq.yearly.map((y) => ({ year: y.year, ...Object.fromEntries(VALUE_SCENARIOS.map((s, i) => [s.key, y.scenarios[i].equity])) }));
  return (<div className="space-y-4">
    {p.pending && <Note>This home is <strong>Pending Closing</strong>. Its value and mortgage stay out of your actual net worth until closing is confirmed in Real Estate &amp; Home Equity, which keeps the one record for both.</Note>}
    <Section title="Mortgage and home equity">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Purchase price" value={usd(price)} /><Kpi label="Home value used" value={usd(value)} sub={p.demo ? 'Appraised value in the example' : prop?.valueVerified ? 'Verified value' : 'Estimate'} />
        <Kpi label="Mortgage balance" value={usd(rec.balance, 2)} sub={rec.started ? `Through ${monthLabel(rec.lastMonth!)}` : 'Loan not started'} /><Kpi label="Home equity" value={usd(eq.startEquity, 2)} sub={`Loan-to-value ${eq.startLtv}%`} />
        <Kpi label="Principal paid to date" value={usd(rec.principalPaid, 2)} sub={`Plus ${usd(rec.extraPaid, 2)} extra principal`} /><Kpi label="Interest paid to date" value={usd(rec.interestPaid, 2)} sub="Actual, not projected" />
        <Kpi label="Projected interest avoided" value={usd(rec.interestAvoided)} sub={plan.chosen.label} /><Kpi label="Mortgage-free" value={monthLabel(rec.payoffMonth ?? undefined)} sub={age != null ? `At age ${age}` : `${yearsText(rec.monthsRemaining)} from ${rec.started ? 'now' : 'the first payment'}`} />
      </div>
    </Section>
    <Section title="Home value scenarios" intro="Yearly change in the home's value under each scenario. These are assumptions, not appraisals; a home can lose value.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{VALUE_SCENARIOS.map((s, i) => <Fld key={s.key} label={`${s.label} % a year`} hint={eq.milestones[i] ? `80% loan-to-value in ${monthLabel(eq.milestones[i]!)}` : '80% loan-to-value not reached'}>{(id) => <Input id={id} type="number" placeholder={String(rates[i])} value={tracking.rates?.[i] ?? ''} onChange={(e) => setTracking((t) => ({ ...t, rates: VALUE_SCENARIOS.map((_, j) => (j === i ? (e.target.value === '' ? null : +e.target.value) : t.rates?.[j] ?? null)) }))} />}</Fld>)}</div>
    </Section>
    <Section title="Where equity comes from" intro="Equity you start with, equity you build by paying down principal, and equity from a change in the home's value are shown apart."
      action={<div className="w-44"><Fld label="Value scenario">{(id) => <select id={id} className={selectCls} value={VALUE_SCENARIOS[si].key} onChange={(e) => setScenario(e.target.value)}>{VALUE_SCENARIOS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>}</Fld></div>}>
      <div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={bars} stackOffset="sign"><CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} /><XAxis dataKey="year" fontSize={11} /><YAxis tickFormatter={k} fontSize={11} width={48} /><Tooltip formatter={(v: number) => usd(v)} /><Legend />
        <Bar isAnimationActive={false} dataKey="start" name="Starting equity" stackId="a" fill={COLORS[0]} /><Bar isAnimationActive={false} dataKey="principal" name="Principal reduction" stackId="a" fill={COLORS[1]} /><Bar isAnimationActive={false} dataKey="appreciation" name="Change in home value" stackId="a" fill={COLORS[2]} /></BarChart></ResponsiveContainer></div>
    </Section>
    <Section title="Equity under each scenario">
      <div className="h-64"><ResponsiveContainer width="100%" height="100%"><LineChart data={lines}><CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} /><XAxis dataKey="year" fontSize={11} /><YAxis tickFormatter={k} fontSize={11} width={48} /><Tooltip formatter={(v: number) => usd(v)} /><Legend />
        {VALUE_SCENARIOS.map((s, i) => <Line key={s.key} isAnimationActive={false} dataKey={s.key} name={`${s.label} (${rates[i]}%)`} stroke={COLORS[(i + 1) % COLORS.length]} dot={false} strokeWidth={2} />)}</LineChart></ResponsiveContainer></div>
      <div className="overflow-x-auto max-h-80 overflow-y-auto mt-3"><table className="w-full text-sm"><thead className="sticky top-0 bg-card"><tr className="text-left text-xs text-muted-foreground"><Th>Year end</Th><Th right>Mortgage balance</Th><Th right>Principal reduction</Th>{VALUE_SCENARIOS.map((s) => <Th key={s.key} right>{s.label} equity</Th>)}</tr></thead>
        <tbody>{eq.yearly.map((y) => <tr key={y.month} className="border-t border-border/40"><Td>{y.year}</Td><Td right>{usd(y.balance)}</Td><Td right>{usd(y.principalReduction)}</Td>{y.scenarios.map((s, i) => <Td key={i} right>{usd(s.equity)}<span className="text-[11px] text-muted-foreground"> · {s.ltv}%</span></Td>)}</tr>)}</tbody></table></div>
    </Section>
  </div>);
}

// ---- Household ----
export function HouseholdPlanning(p: P3Props) {
  const { loan, tracking, setTracking, results, user } = p; const plan = usePlan(p); const [text, setText] = useState(''); const [kind, setKind] = useState<HNote['kind']>('Note'); const noteId = useId();
  const from = loan ? (thisMonth() > loan.start ? thisMonth() : loan.start) : thisMonth(); const c = useMemo(() => contributions(eventsBetween(plan.events, from, 12), plan.payments), [plan.events, plan.payments, from]);
  const roles = results.filter((r) => !r.scenario.archived && r.scenario.role); const notes = [...(tracking.notes ?? [])].sort((a, b) => (a.at < b.at ? 1 : -1));
  const add = () => { if (!text.trim()) return; setTracking((t) => ({ ...t, notes: [...(t.notes ?? []), { id: newId(), at: new Date().toISOString(), by: user, kind, text: text.trim(), ...(kind === 'Proposed change' ? { status: 'Open' as const } : {}) }] })); setText(''); };
  const report = (f: ExportFormat) => exportTable(f, 'household-review', 'Household review: Financial Freedom', [`Created ${dateLabel(today())} · ${plan.chosen.label}`, ...roles.map((r) => `${r.scenario.role}: ${r.scenario.name}, payoff ${monthLabel(r.result.payoffMonth)}, interest saved ${usd(r.interestSaved)}`), `Extra principal planned for the 12 months from ${monthLabel(from)}: ${usd(c.planned, 2)}. Paid so far: ${usd(c.paid, 2)}.`, ...notes.map((n) => `${n.kind}${n.status ? ` (${n.status})` : ''}, ${dateLabel(n.at)}, ${n.by}: ${n.text}`)], ['Household member', 'Planned, next 12 months', 'Paid to date'], c.list.map((a) => [a.member, a.planned, a.paid]));
  return (<div className="space-y-4">
    <Note>Everything in Financial Freedom is shared with the members of your household and with no one else. There is no private area on these pages, so keep anything personal out of the notes.</Note>
    <Section title="Household contributions" intro={`Extra principal each person is down for in the 12 months from ${monthLabel(from)}, and what has been paid.`} action={<Exports onExport={report} />}>
      {c.list.length === 0 ? <p className="text-sm text-muted-foreground">No extra payments are planned yet. Name a household contributor on each entry in <Link className="underline" to={{ pathname: '/financial-freedom/strategies', search: p.search }}>Payment Strategies</Link>.</p> : (<>
        <div className="h-52"><ResponsiveContainer width="100%" height="100%"><BarChart data={c.list}><CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} /><XAxis dataKey="member" fontSize={11} /><YAxis tickFormatter={k} fontSize={11} width={48} /><Tooltip formatter={(v: number) => usd(v, 2)} /><Legend /><Bar isAnimationActive={false} dataKey="planned" name="Planned" fill={COLORS[1]} /><Bar isAnimationActive={false} dataKey="paid" name="Paid" fill={COLORS[2]} /></BarChart></ResponsiveContainer></div>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><Th>Household member</Th><Th right>Planned</Th><Th right>Paid to date</Th></tr></thead>
          <tbody>{c.list.map((a) => <tr key={a.member} className="border-t border-border/40"><Td>{a.member}</Td><Td right>{usd(a.planned, 2)}</Td><Td right>{usd(a.paid, 2)}</Td></tr>)}<tr className="border-t border-border/60 font-medium"><Td>Household total</Td><Td right>{usd(c.planned, 2)}</Td><Td right>{usd(c.paid, 2)}</Td></tr></tbody></table></div></>)}
    </Section>
    <Section title="Shared commitments and milestones">
      {roles.length === 0 ? <p className="text-sm text-muted-foreground">No official, stretch or contingency plan is chosen yet. Choose them in <Link className="underline" to={{ pathname: '/financial-freedom/scenarios', search: p.search }}>Scenario Lab</Link>.</p> :
        <ul className="space-y-1 text-sm">{roles.map((r) => <li key={r.scenario.id}><Badge variant="outline" className="mr-2">{r.scenario.role}</Badge>{r.scenario.name}: mortgage-free {monthLabel(r.result.payoffMonth)}, {usd(r.interestSaved)} less interest</li>)}</ul>}
    </Section>
    <Section title="Notes and proposed changes" intro="Leave a note for each other, or propose a change to the plan for the household to agree or decline.">
      <div className="flex flex-wrap items-end gap-2"><div className="w-44"><Fld label="Type">{(id) => <select id={id} className={selectCls} value={kind} onChange={(e) => setKind(e.target.value as HNote['kind'])}><option>Note</option><option>Proposed change</option></select>}</Fld></div>
        <div className="flex-1 min-w-[14rem]"><Label htmlFor={noteId} className="text-xs">Message</Label><Input id={noteId} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} /></div><Button size="sm" onClick={add} disabled={!text.trim()}>Add</Button></div>
      {notes.length === 0 ? <p className="text-sm text-muted-foreground mt-3">No notes yet.</p> : <ul className="mt-3 space-y-2">{notes.map((n) => <li key={n.id} className="rounded-lg border border-border/50 bg-card/50 p-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-muted-foreground">{n.kind} · {n.by} · {dateLabel(n.at)}</span><div className="flex items-center gap-1">
          {n.kind === 'Proposed change' && <select aria-label="Decision" className="h-7 rounded-md border border-input bg-background px-1 text-xs" value={n.status ?? 'Open'} onChange={(e) => setTracking((t) => ({ ...t, notes: (t.notes ?? []).map((x) => (x.id === n.id ? { ...x, status: e.target.value as HNote['status'] } : x)) }))}><option>Open</option><option>Agreed</option><option>Declined</option></select>}
          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" aria-label="Delete note" onClick={() => setTracking((t) => ({ ...t, notes: (t.notes ?? []).filter((x) => x.id !== n.id) }))}><Trash2 className="h-3.5 w-3.5" /></Button></div></div>
        <p className="mt-1">{n.text}</p></li>)}</ul>}
      <p className="text-xs text-muted-foreground mt-3">Agreeing a proposal records the decision only; make the change itself in Payment Strategies or Scenario Lab.</p>
    </Section>
  </div>);
}

// ---- Loan documents ----
const DOC_TYPES = ['Mortgage statement', 'Loan Estimate', 'Closing Disclosure', 'Loan statement', 'Amortization schedule', 'Tax refund documentation', 'Refinance proposal'];
export function LoanDocuments(p: P3Props) {
  const { household } = useHousehold(); const { tracking, setTracking, prop, prof, setRe, setProf, user } = p; const ref = useRef<HTMLInputElement>(null);
  const [type, setType] = useState(DOC_TYPES[0]); const [busy, setBusy] = useState<string | null>(null); const [picked, setPicked] = useState<Record<string, boolean>>({}); const typeId = useId();
  if (p.demo) return <Section title="Loan documents"><p className="text-sm text-muted-foreground">Documents are not part of the demonstration. Leave the demonstration to add your own.</p></Section>;
  const docs = tracking.docs ?? []; const setDoc = (id: string, patch: Partial<DocRecord>) => setTracking((t) => ({ ...t, docs: (t.docs ?? []).map((d) => (d.id === id ? { ...d, ...patch } : d)) }));
  const upload = async (file: File) => { if (!household) return; if (file.size > 20 * 1024 * 1024) { toast.error('That file is over 20 MB.'); return; } setBusy('upload');
    const path = `${household.id}/financial-freedom/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`; const { error } = await supabase.storage.from(RE_BUCKET).upload(path, file); setBusy(null);
    if (error) { toast.error(`Could not save the document: ${error.message}`); return; }
    setTracking((t) => ({ ...t, docs: [...(t.docs ?? []), { id: newId(), path, name: file.name, type, uploadedAt: new Date().toISOString(), by: user }] })); toast.success('Document saved privately. Read it or enter its figures below.'); };
  const open = async (d: DocRecord) => { const { data, error } = await supabase.storage.from(RE_BUCKET).createSignedUrl(d.path, 300); if (error || !data?.signedUrl) { toast.error('Could not open the document.'); return; } window.open(data.signedUrl, '_blank', 'noopener,noreferrer'); };
  const read = async (d: DocRecord) => { setBusy(d.id); try {
    const { data: blob, error } = await supabase.storage.from(RE_BUCKET).download(d.path); if (error || !blob) throw new Error(error?.message ?? 'Could not load the document');
    const b64 = await new Promise<string>((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] ?? ''); fr.onerror = () => rej(new Error('Could not read the file')); fr.readAsDataURL(blob); });
    const { data, error: fnError } = await supabase.functions.invoke('parse-financial-document', { body: { doc_type: 'loan', file_data: b64, mime_type: blob.type || (d.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png') } });
    if (fnError || !data?.extracted) throw new Error(fnError?.message ?? data?.error ?? 'Nothing could be read');
    setDoc(d.id, { extracted: { ...data.extracted }, reviewedAt: undefined }); toast.success('Document read. Check every figure before confirming.');
  } catch (e: any) { toast.error(`Could not read the document: ${e.message ?? e}. You can type the figures in instead.`); } setBusy(null); };
  const remove = async (d: DocRecord) => { if (!window.confirm('Remove this document? The audit trail is kept.')) return; await supabase.storage.from(RE_BUCKET).remove([d.path]); setTracking((t) => ({ ...t, docs: (t.docs ?? []).filter((x) => x.id !== d.id) })); };
  const current = (d: DocRecord) => { const yr = n0(d.extracted?.refund_year) || null; return {
    loan_amount: prop?.originalBalance ?? null, interest_rate_pct: prop?.rate ?? null, term_months: prop?.termYears != null ? n0(prop.termYears) * 12 : null, first_payment_date: prop?.firstPaymentDate ?? null,
    monthly_principal_and_interest: prof.mortgage?.verifiedPayment ?? null, principal_balance: [...(tracking.snapshots ?? [])].filter((s) => s.balance != null).sort((a, b) => ((a.date ?? '') < (b.date ?? '') ? 1 : -1))[0]?.balance ?? null,
    refund_amount: yr ? (prof.refundYears ?? []).find((r) => n0(r.year) === yr)?.amount ?? null : null }; };
  const confirm = (d: DocRecord) => { const rows = reviewExtraction(d.extracted ?? {}, current(d)).filter((r) => r.differs && picked[`${d.id}:${r.key}`] !== false); if (!rows.length) return; const at = new Date().toISOString(); const x = d.extracted ?? {};
    const get = (key: string) => rows.find((r) => r.key === key)?.extracted as any; const homePatch: Partial<Property> = {};
    if (get('loan_amount') != null) { homePatch.originalBalance = get('loan_amount'); if (prop && n0(prop.currentBalance) === n0(prop.originalBalance)) homePatch.currentBalance = get('loan_amount'); }
    if (get('interest_rate_pct') != null) homePatch.rate = get('interest_rate_pct'); if (get('term_months') != null) homePatch.termYears = get('term_months') / 12; if (get('first_payment_date') != null) homePatch.firstPaymentDate = get('first_payment_date');
    if (Object.keys(homePatch).length && prop) setRe((r) => ({ ...r, properties: r.properties.map((h) => (h.id === prop.id ? { ...h, ...homePatch } : h)) }));
    if (get('monthly_principal_and_interest') != null) setProf((q) => ({ ...q, mortgage: { ...q.mortgage, verifiedPayment: get('monthly_principal_and_interest') } }));
    const refundYear = n0(x.refund_year); if (get('refund_amount') != null && refundYear) setProf((q) => ({ ...q, refundYears: [...(q.refundYears ?? []).filter((r) => n0(r.year) !== refundYear), { ...(q.refundYears ?? []).find((r) => n0(r.year) === refundYear), id: (q.refundYears ?? []).find((r) => n0(r.year) === refundYear)?.id ?? newId(), year: refundYear, amount: get('refund_amount') }] }));
    const snapDate = typeof x.statement_date === 'string' && x.statement_date ? x.statement_date.slice(0, 10) : today();
    setTracking((t) => ({ ...t, snapshots: get('principal_balance') != null ? [...(t.snapshots ?? []).filter((s) => s.date !== snapDate), { id: newId(), date: snapDate, balance: get('principal_balance'), source: d.name }] : t.snapshots,
      audit: [...(t.audit ?? []), ...auditEntries(rows, { at, by: user, document: d.name, id: newId })], docs: (t.docs ?? []).map((y) => (y.id === d.id ? { ...y, reviewedAt: at } : y)) }));
    toast.success(`${rows.length} ${rows.length === 1 ? 'change' : 'changes'} applied. The previous values are kept in the audit trail.`); };
  const fmt = (v: unknown, kindOf: string) => (v == null || v === '' ? 'Not recorded' : kindOf === 'money' ? usd(v as number, 2) : kindOf === 'pct' ? `${v}%` : String(v));
  return (<div className="space-y-4">
    <Section title="Loan documents" intro="Upload a mortgage statement, Loan Estimate, Closing Disclosure, loan statement, amortization schedule, tax refund paperwork or refinance proposal. Nothing on record changes until you review and confirm it.">
      <div className="flex flex-wrap items-end gap-2"><div className="w-60"><Label htmlFor={typeId} className="text-xs">Document type</Label><select id={typeId} className={selectCls} value={type} onChange={(e) => setType(e.target.value)}>{DOC_TYPES.map((t) => <option key={t}>{t}</option>)}</select></div>
        <Button size="sm" variant="outline" disabled={busy === 'upload'} onClick={() => ref.current?.click()}>{busy === 'upload' ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Upload className="h-4 w-4 mr-1" />}Upload document</Button>
        <input ref={ref} type="file" accept="application/pdf,image/*" className="hidden" aria-label="Choose a document" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f); }} /></div>
      <p className="text-xs text-muted-foreground mt-2">Documents are stored privately for your household. Reading one sends it to the app's document reader to pull out the figures; you can skip that and type them in.</p>
    </Section>
    {docs.length === 0 && <p className="text-sm text-muted-foreground">No documents yet.</p>}
    {docs.map((d) => { const x = d.extracted; const rows = x ? reviewExtraction(x, current(d)) : []; const changes = rows.filter((r) => r.differs); const chosen = changes.filter((r) => picked[`${d.id}:${r.key}`] !== false);
      const setX = (key: string, v: any) => setDoc(d.id, { extracted: { ...(d.extracted ?? {}), [key]: v }, reviewedAt: undefined });
      return (<Section key={d.id} title={d.name} intro={`${d.type} · added ${dateLabel(d.uploadedAt)} by ${d.by}${d.reviewedAt ? ` · reviewed ${dateLabel(d.reviewedAt)}` : ''}`} action={<div className="flex gap-1">
        <Button size="sm" variant="ghost" onClick={() => open(d)}><FileText className="h-4 w-4 mr-1" />Open</Button><Button size="sm" variant="outline" disabled={busy === d.id} onClick={() => read(d)}>{busy === d.id && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}{x ? 'Read again' : 'Read document'}</Button>
        {!x && <Button size="sm" variant="ghost" onClick={() => setDoc(d.id, { extracted: {} })}>Enter figures by hand</Button>}<Button size="sm" variant="ghost" aria-label={`Remove ${d.name}`} onClick={() => remove(d)}><Trash2 className="h-4 w-4" /></Button></div>}>
        {!x ? <p className="text-sm text-muted-foreground">Not read yet.</p> : (<>
          {x.notes && <p className="text-xs text-muted-foreground mb-2">Reader's note: {String(x.notes)}</p>}
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><Th>Apply</Th><Th>Field</Th><Th>The document says</Th><Th>On record now</Th><Th>Would update</Th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.key} className="border-t border-border/40"><Td>{r.differs ? <input type="checkbox" aria-label={`Apply ${r.label}`} checked={picked[`${d.id}:${r.key}`] !== false} onChange={(e) => setPicked((s) => ({ ...s, [`${d.id}:${r.key}`]: e.target.checked }))} /> : null}</Td><Td>{r.label}</Td>
              <Td><Input aria-label={`${r.label} from the document`} className="h-8 max-w-[11rem]" type={r.kind === 'date' ? 'date' : 'number'} value={(r.extracted as any) ?? ''} onChange={(e) => setX(r.key, e.target.value === '' ? null : r.kind === 'date' ? e.target.value : +e.target.value)} /></Td>
              <Td>{fmt(r.current, r.kind)}</Td><Td>{!r.found ? <span className="text-xs text-muted-foreground">Not in the document</span> : r.differs ? <span className="text-xs">{r.applies}</span> : <span className="text-xs text-prism-teal">Matches your record</span>}</Td></tr>)}</tbody></table></div>
          <div className="grid gap-3 sm:grid-cols-3 mt-3"><Fld label="Statement date" hint="Used for the statement balance">{(id) => <Input id={id} type="date" value={typeof x.statement_date === 'string' ? x.statement_date.slice(0, 10) : ''} onChange={(e) => setX('statement_date', e.target.value || null)} />}</Fld>
            <Fld label="Year the refund is received" hint="Needed to apply a tax refund">{(id) => <Input id={id} type="number" value={x.refund_year ?? ''} onChange={(e) => setX('refund_year', e.target.value === '' ? null : +e.target.value)} />}</Fld></div>
          <div className="mt-3 flex flex-wrap items-center gap-2"><Button size="sm" disabled={!chosen.length} onClick={() => confirm(d)}>Confirm {chosen.length || ''} selected {chosen.length === 1 ? 'change' : 'changes'}</Button><span className="text-xs text-muted-foreground">{changes.length === 0 ? 'Nothing differs from your records.' : 'Loan figures update your one home record; no second loan is created.'}</span></div></>)}
      </Section>); })}
    <Section title="Audit trail" intro="Every confirmed change, with the value it replaced.">
      {(tracking.audit ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No changes confirmed yet.</p> : <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><Th>When</Th><Th>By</Th><Th>Document</Th><Th>Field</Th><Th>Was</Th><Th>Now</Th></tr></thead>
        <tbody>{[...(tracking.audit ?? [])].reverse().map((a) => <tr key={a.id} className="border-t border-border/40"><Td>{dateLabel(a.at)}</Td><Td>{a.by}</Td><Td>{a.document}</Td><Td>{a.field}</Td><Td>{a.from}</Td><Td>{a.to}</Td></tr>)}</tbody></table></div>}
    </Section>
  </div>);
}
