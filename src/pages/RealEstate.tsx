// Real Estate & Home Equity: property records, Mortgage Freedom, payoff plans, closing, budget, refinance, projects and projections.
import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { officialPlan, asHomePlan } from '@/lib/financialFreedom/plan';
import { EMPTY_PROFILE, type Strategy, type Scenario, type DiscoveryProfile } from '@/lib/financialFreedom/engine';
import { TargetTable } from '@/components/financial-freedom/Audit';
import { Building2, Plus, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { useHpcSheet } from '@/hooks/use-hpc';
import { RecordTable, newId, type Field } from '@/components/home-purchase/RecordTable';
import { Kpi, Section, ObjFields, Attachments, useSignedUrl, usd, monthLabel, thisMonth, COLORS } from '@/components/real-estate/shared';
import {
  EMPTY_STATE, DEFAULT_PLANS, amortize, annualView, housingPayment, equity, applyValuation, netWorth, closingSummary, runPlan, helocTransfer, simulateOption,
  splitWindfall, redirections, retirementLoanTreatment, homeBudget, netIncomeFor, sweepPlan, projectFunding, projectWealth, monthDiff, addMonths, cents,
  type REState, type Property, type PlanDef, type DebtOption,
} from '@/lib/realEstate/engine';

const TABS: [string, string][] = [['overview', 'Properties'], ['mortgage', 'Mortgage Freedom'], ['plans', 'Payoff Plans'], ['closing', 'Closing'], ['budget', 'Budget & Rules'], ['refinance', 'Refinance & HELOC'], ['projects', 'Home Projects'], ['networth', 'Net Worth'], ['reminders', 'Reminders']];
const k = (v: number) => `$${Math.round(v / 1000)}k`;
const n0 = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

const PROPERTY_FIELDS: Field[] = [
  { key: 'name', label: 'Property name' }, { key: 'address', label: 'Address', wide: true },
  { key: 'status', label: 'Status', type: 'select', options: ['Pending Closing', 'Owned', 'Archived'] }, { key: 'type', label: 'Property type', type: 'select', options: ['Single-family', 'Condo', 'Townhome', 'Multi-family', 'Land', 'Other'] }, { key: 'use', label: 'Use', type: 'select', options: ['Primary residence', 'Investment property'] },
  { key: 'purchasePrice', label: 'Purchase price', type: 'number' }, { key: 'purchaseDate', label: 'Purchase date', type: 'date' }, { key: 'closingDate', label: 'Closing date', type: 'date' },
  { key: 'yearBuilt', label: 'Year built', type: 'number' }, { key: 'sqft', label: 'Square footage', type: 'number' }, { key: 'beds', label: 'Bedrooms', type: 'number' }, { key: 'baths', label: 'Bathrooms', type: 'number' }, { key: 'garage', label: 'Garage' },
  { key: 'downPayment', label: 'Down payment', type: 'number' }, { key: 'sellerCredits', label: 'Seller-paid closing costs', type: 'number' }, { key: 'earnestMoney', label: 'Earnest money deposit', type: 'number' },
  { key: 'lender', label: 'Mortgage lender' }, { key: 'titleCompany', label: 'Title company' }, { key: 'loanType', label: 'Mortgage type', type: 'select', options: ['FHA', 'Conventional', 'VA', 'USDA', 'Other'] },
  { key: 'originalBalance', label: 'Original mortgage balance', type: 'number' }, { key: 'currentBalance', label: 'Current mortgage balance', type: 'number', hint: 'Update from your statement' },
  { key: 'rate', label: 'Interest rate %', type: 'number' }, { key: 'rateType', label: 'Rate type', type: 'select', options: ['Fixed', 'Variable'] }, { key: 'termYears', label: 'Loan term (years)', type: 'number' }, { key: 'firstPaymentDate', label: 'First payment date', type: 'date' },
  { key: 'annualTax', label: 'Property taxes / year', type: 'number' }, { key: 'monthlyInsurance', label: 'Homeowners insurance / mo', type: 'number' }, { key: 'monthlyMI', label: 'Mortgage insurance / mo', type: 'number' }, { key: 'monthlyHoa', label: 'HOA fees / mo', type: 'number' },
  { key: 'monthlyMaintenance', label: 'Maintenance reserve / mo', type: 'number' }, { key: 'appreciationPct', label: 'Estimated appreciation % / yr', type: 'number', hint: 'Illustration only' },
  { key: 'helocBalance', label: 'HELOC balance', type: 'number' }, { key: 'otherLiens', label: 'Other liens', type: 'number' },
];

function PropertyCard({ p, active, onPick }: { p: Property; active: boolean; onPick: () => void }) {
  const photo = useSignedUrl(p.photo?.path); const e = equity(p);
  return (<button type="button" onClick={onPick} aria-pressed={active} className={`text-left rounded-xl border overflow-hidden transition-colors ${active ? 'border-primary bg-primary/5' : 'border-border/50 bg-card/50 hover:bg-muted'}`}>
    {photo.data ? <img src={photo.data} alt={`Photo of ${p.name || p.address || 'property'}`} className="h-40 w-full object-cover" /> : <div className="h-40 w-full flex items-center justify-center bg-muted/40 text-xs text-muted-foreground">No photo uploaded yet</div>}
    <div className="p-3 space-y-1">
      <div className="flex items-center justify-between gap-2"><p className="font-semibold text-sm">{p.name || 'Unnamed property'}</p><Badge variant={p.status === 'Owned' ? 'default' : 'outline'}>{p.status}</Badge></div>
      <p className="text-xs text-muted-foreground">{p.address || 'Address not recorded'}</p>
      <div className="grid grid-cols-3 gap-2 pt-1 text-xs"><div><p className="text-muted-foreground">Value</p><p className="font-medium">{usd(p.marketValue)}</p></div><div><p className="text-muted-foreground">Equity</p><p className="font-medium">{usd(e.equity)}</p></div><div><p className="text-muted-foreground">Loan-to-value</p><p className="font-medium">{e.ltv === null ? 'Not recorded' : `${e.ltv}%`}</p></div></div>
    </div>
  </button>);
}

export default function RealEstate() {
  const { tab = 'overview' } = useParams(); const [params, setParams] = useSearchParams();
  const sheet = useHpcSheet<REState>('realEstate', EMPTY_STATE);
  const profSheet = useHpcSheet<DiscoveryProfile>('freedomProfile', EMPTY_PROFILE); const stratSheet = useHpcSheet<Strategy[]>('freedomStrategies', []); const scenSheet = useHpcSheet<Scenario[]>('freedomScenarios', []);
  const st = useMemo<REState>(() => { const v = sheet.value ?? EMPTY_STATE; return { ...EMPTY_STATE, ...v, budget: { ...EMPTY_STATE.budget, ...v.budget }, sweep: { ...EMPTY_STATE.sweep, ...v.sweep }, refi: { ...EMPTY_STATE.refi, ...v.refi }, projection: { ...EMPTY_STATE.projection, ...v.projection }, plans: v.plans?.length ? v.plans : DEFAULT_PLANS }; }, [sheet.value]);
  const patch = (p: Partial<REState>) => sheet.setValue((v) => ({ ...EMPTY_STATE, ...v, ...p }));
  const list = <K extends keyof REState>(key: K) => (fn: (rows: any[]) => any[]) => sheet.setValue((v) => ({ ...EMPTY_STATE, ...v, [key]: fn(((v as any)?.[key] ?? []) as any[]) }));
  const [showAll, setShowAll] = useState(false); const [annual, setAnnual] = useState(true); const [val, setVal] = useState<{ date: string; value: number | null; verified: boolean | null; source: string }>({ date: '', value: null, verified: null, source: '' });
  const [valMsg, setValMsg] = useState('');

  const visible = st.properties.filter((p) => showAll || p.status !== 'Archived');
  const home = st.properties.find((p) => p.id === params.get('home')) ?? visible[0];
  const setHome = (p: Partial<Property>) => home && patch({ properties: st.properties.map((x) => (x.id === home.id ? { ...x, ...p } : x)) });
  const setParam = (key: string, v: string) => setParams((prev) => { const n = new URLSearchParams(prev); n.set(key, v); return n; }, { replace: true });

  const month = st.budget.viewMonth || thisMonth();
  const income = st.budget.netIncome == null ? 0 : st.budget.baseMonth ? netIncomeFor(month, st.budget.netIncome, st.budget.baseMonth, st.budget.raisePct) : st.budget.netIncome;
  const budget = homeBudget(st.budget.lines, income, month);
  const h = home ? housingPayment(home) : null; const e = home ? equity(home) : null;
  // The Official plan saved in Financial Freedom leads here too, so both areas show the same payoff date.
  const official = useMemo(() => { const o = officialPlan(st, { ...EMPTY_PROFILE, ...profSheet.value }, stratSheet.value ?? [], scenSheet.value ?? []); return o && home && o.prop.id === home.id ? o : null; }, [st, profSheet.value, stratSheet.value, scenSheet.value, home]);
  const plans = useMemo(() => (home && n0(home.originalBalance) > 0 ? [...(official ? [asHomePlan(official, home, { budgetSurplus: budget.surplus, birthDate: st.birthDate || undefined })] : []), ...st.plans.map((p) => runPlan(home, p, { budgetSurplus: budget.surplus, birthDate: st.birthDate || undefined }))] : []), [home, st.plans, budget.surplus, st.birthDate, official]);
  const pickPlan = params.get('plan') ?? (official ? 'freedom' : 'conservative');
  const plan = plans.find((p) => p.key === pickPlan) ?? plans[0];
  const red = redirections(st.debts);
  const closing = home ? st.closing[home.id] ?? {} : {}; const cs = home ? closingSummary(home, closing) : null;
  const otherAssets = cents(st.projection.retirement + st.projection.liquid + st.projection.cash);
  const loanDebt = st.debts.find((d) => d.kind === 'Retirement plan loan' && !['Paid off (confirmed)', 'Forgiven (confirmed)'].includes(d.status));
  const loanAdj = loanDebt && st.retirementLoanInBalance === false ? n0(loanDebt.balance) : 0; // not in the balance: do not also count the loan as a debt
  const nw = netWorth({ assets: otherAssets, liabilities: cents(red.liabilities - loanAdj), properties: st.properties, pendingCashOut: cs ? Math.max(0, n0(closing.fromSavings)) : 0 });

  const body = (() => {
    if (sheet.loading) return <p className="text-sm text-muted-foreground">Loading…</p>;
    switch (tab) {
      case 'overview': return (<div className="space-y-4">
        {plan && home && <div className="rounded-xl border border-prism-amber/40 bg-prism-amber/10 p-4"><p className="text-xs uppercase tracking-wide text-prism-amber">Mortgage Freedom countdown</p>
          <p className="text-2xl font-bold">{Math.floor(Math.max(0, monthDiff(thisMonth(), plan.payoffMonth)) / 12)} years, {Math.max(0, monthDiff(thisMonth(), plan.payoffMonth)) % 12} months</p>
          <p className="text-sm text-muted-foreground">to a paid-off home in {monthLabel(plan.payoffMonth)} on {plan.key === 'freedom' ? `your Official Financial Freedom plan, "${plan.label}"` : `the ${plan.label} plan`}{plan.ageAtPayoff != null ? ` (age ${plan.ageAtPayoff})` : ''}. {home.status === 'Pending Closing' ? 'Projected — the purchase has not closed yet.' : ''}</p></div>}
        <Section title="Your properties" intro="Each home shows its value, loan and equity. A home that is still Pending Closing stays out of your actual net worth." action={<div className="flex gap-2"><Button variant="ghost" size="sm" onClick={() => setShowAll((s) => !s)}>{showAll ? 'Hide archived' : 'Show archived'}</Button><Button size="sm" onClick={() => { const id = newId(); patch({ properties: [...st.properties, { id, status: 'Pending Closing', valuations: [] }] }); setParam('home', id); }}><Plus className="h-4 w-4 mr-1" />Add property</Button></div>}>
          {visible.length === 0 ? <p className="text-sm text-muted-foreground">No properties yet. Add your home to start tracking its value, mortgage and equity.</p> :
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{visible.map((p) => <PropertyCard key={p.id} p={p} active={p.id === home?.id} onPick={() => setParam('home', p.id)} />)}</div>}
        </Section>
        {home && e && <>
          <div className="grid gap-3 grid-cols-2 md:grid-cols-4"><Kpi label="Current value" value={usd(home.marketValue)} sub={home.valueVerified ? 'Verified' : 'Estimate'} /><Kpi label="Mortgage balance" value={usd(e.mortgage, 2)} /><Kpi label="Home equity" value={usd(e.equity, 2)} sub={e.equityPct === null ? undefined : `${e.equityPct}% of value`} /><Kpi label="Combined loan-to-value" value={e.cltv === null ? 'Not recorded' : `${e.cltv}%`} sub="All debt secured by the home" /></div>
          <Section title={`Details — ${home.name || 'property'}`} intro="Estimates can be replaced when your Loan Estimate or Closing Disclosure arrives. Blank fields stay unknown." action={<Button variant="outline" size="sm" onClick={() => setHome({ status: home.status === 'Archived' ? 'Pending Closing' : 'Archived' })}>{home.status === 'Archived' ? 'Restore' : 'Archive'}</Button>}>
            <ObjFields fields={PROPERTY_FIELDS} value={home} onChange={(key, v) => setHome({ [key]: v } as any)} />
            <div className="mt-4"><p className="text-xs font-medium mb-1">Property photograph (your own photo only)</p>
              <Attachments folder={`${home.id}/photo`} accept="image/*" label={home.photo ? 'Replace photo' : 'Upload photo'} files={home.photo ? [home.photo] : []} onChange={(f) => setHome({ photo: f.length ? f[f.length - 1] : null })} /></div>
          </Section>
          <Section title="Valuation history" intro="Every update is kept. An unverified estimate is recorded but never replaces a verified value.">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
              <div><Label htmlFor="val-date" className="text-xs">Date</Label><Input id="val-date" type="date" value={val.date} onChange={(ev) => setVal({ ...val, date: ev.target.value })} /></div>
              <div><Label htmlFor="val-value" className="text-xs">Value</Label><Input id="val-value" type="number" value={val.value ?? ''} onChange={(ev) => setVal({ ...val, value: ev.target.value === '' ? null : +ev.target.value })} /></div>
              <div><Label htmlFor="val-ver" className="text-xs">Verified?</Label><select id="val-ver" className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm" value={val.verified === null ? '' : val.verified ? 'yes' : 'no'} onChange={(ev) => setVal({ ...val, verified: ev.target.value === '' ? null : ev.target.value === 'yes' })}><option value="">Choose</option><option value="yes">Verified (appraisal, sale)</option><option value="no">Unverified estimate</option></select></div>
              <div><Label htmlFor="val-src" className="text-xs">Source</Label><Input id="val-src" value={val.source} onChange={(ev) => setVal({ ...val, source: ev.target.value })} /></div>
              <Button size="sm" disabled={!val.date || val.value === null || val.verified === null} onClick={() => { const r = applyValuation(home, { id: newId(), date: val.date, value: val.value!, verified: !!val.verified, source: val.source }); setHome(r.property); setValMsg(r.applied ? 'Value updated.' : 'Recorded in history. Your verified value was kept.'); setVal({ date: '', value: null, verified: null, source: '' }); }}>Record valuation</Button>
            </div>
            {valMsg && <p role="status" className="text-xs text-muted-foreground mt-2">{valMsg}</p>}
            {(home.valuations ?? []).length === 0 ? <p className="text-sm text-muted-foreground mt-3">No valuations recorded yet.</p> :
              <table className="text-xs w-full mt-3"><thead><tr className="text-left text-muted-foreground"><th className="p-1">Date</th><th className="p-1">Value</th><th className="p-1">Type</th><th className="p-1">Source</th></tr></thead><tbody>{[...(home.valuations ?? [])].sort((a, b) => b.date.localeCompare(a.date)).map((v) => <tr key={v.id} className="border-t border-border/30"><td className="p-1">{v.date}</td><td className="p-1">{usd(v.value)}</td><td className="p-1">{v.verified ? 'Verified' : 'Unverified estimate'}</td><td className="p-1">{v.source || '—'}</td></tr>)}</tbody></table>}
          </Section></>}
      </div>);

      case 'mortgage': {
        if (!home || !h || !plan) return <Empty />;
        const now = thisMonth(); const paidRows = plan.rows.filter((r) => r.month < now); const interestPaid = cents(paidRows.reduce((s, r) => s + r.interest, 0));
        const principalPaid = Math.max(0, cents(n0(home.originalBalance) - n0(home.currentBalance ?? home.originalBalance))); const years = annualView(plan.rows);
        const pct = n0(home.originalBalance) > 0 ? Math.round((principalPaid / n0(home.originalBalance)) * 100) : 0;
        const trad = plans.find((p) => p.key === 'traditional') ?? plans[0];
        return (<div className="space-y-4">
          <PlanPicker plans={plans} value={plan.key} onChange={(v) => setParam('plan', v)} />
          <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
            <Kpi label="Original mortgage" value={usd(home.originalBalance, 2)} /><Kpi label="Current balance" value={usd(e!.mortgage, 2)} /><Kpi label="Principal paid" value={usd(principalPaid, 2)} /><Kpi label="Interest paid so far" value={usd(interestPaid, 2)} sub="From the schedule to date" />
            <Kpi label="Home equity" value={usd(e!.equity, 2)} sub={e!.equityPct === null ? undefined : `${e!.equityPct}%`} /><Kpi label="Remaining term" value={`${Math.floor(Math.max(0, monthDiff(now, plan.payoffMonth)) / 12)} yr ${Math.max(0, monthDiff(now, plan.payoffMonth)) % 12} mo`} /><Kpi label="Projected payoff" value={monthLabel(plan.payoffMonth)} sub={plan.ageAtPayoff != null ? `Age ${plan.ageAtPayoff}` : undefined} /><Kpi label="Interest saved" value={usd(plan.interestSaved)} sub={`${plan.monthsSaved} payments eliminated`} />
          </div>
          <Section title="Progress toward mortgage freedom"><Progress value={pct} aria-label="Share of the mortgage paid off" /><p className="text-xs text-muted-foreground mt-1">{pct}% of the original loan paid off.</p></Section>
          <Section title="What each monthly payment covers" intro="Only principal and extra principal lower the loan balance. Interest, taxes, insurance and mortgage insurance are costs.">
            <div className="grid gap-3 grid-cols-2 md:grid-cols-6"><Kpi label="Principal (1st payment)" value={usd(plan.rows[0]?.principal, 2)} /><Kpi label="Interest (1st payment)" value={usd(plan.rows[0]?.interest, 2)} /><Kpi label="Property taxes" value={usd(h.tax, 2)} /><Kpi label="Homeowners insurance" value={usd(h.insurance, 2)} /><Kpi label="Mortgage insurance" value={usd(h.mi, 2)} /><Kpi label="Total payment" value={usd(h.total, 2)} sub={`P&I ${usd(h.pi, 2)}`} /></div>
          </Section>
          <Section title="Principal versus interest by year">
            <ResponsiveContainer width="100%" height={240}><BarChart data={years}><CartesianGrid strokeOpacity={0.15} vertical={false} /><XAxis dataKey="year" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} tickFormatter={k} width={44} /><Tooltip formatter={(v: number) => usd(v)} /><Legend /><Bar dataKey="interest" name="Interest" stackId="a" fill={COLORS[2]} /><Bar dataKey="principal" name="Principal" stackId="a" fill={COLORS[1]} /><Bar dataKey="extra" name="Extra principal" stackId="a" fill={COLORS[3]} /></BarChart></ResponsiveContainer>
          </Section>
          <Section title="Traditional versus accelerated payoff">
            <ResponsiveContainer width="100%" height={240}><LineChart data={trad.yearEnd.map((y, i) => ({ year: y.year, Traditional: y.balance, [plan.key]: plan.yearEnd[i]?.balance ?? 0 }))}><CartesianGrid strokeOpacity={0.15} vertical={false} /><XAxis dataKey="year" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} tickFormatter={k} width={44} /><Tooltip formatter={(v: number) => usd(v)} /><Legend /><Line dataKey="Traditional" stroke={COLORS[0]} dot={false} />{plan.key !== 'traditional' && <Line isAnimationActive={false} dataKey={plan.key} name={planDisplayLabel(plan)} stroke={COLORS[1]} dot={false} />}</LineChart></ResponsiveContainer>
          </Section>
          <Section title="Amortization schedule" action={<Button variant="outline" size="sm" onClick={() => setAnnual((a) => !a)}>{annual ? 'Show monthly' : 'Show yearly'}</Button>}>
            <div className="max-h-96 overflow-auto"><table className="text-xs w-full tabular-nums"><thead className="sticky top-0 bg-card"><tr className="text-left text-muted-foreground"><th className="p-1">{annual ? 'Year' : 'Month'}</th><th className="p-1">Principal</th><th className="p-1">Interest</th><th className="p-1">Extra principal</th><th className="p-1">Balance</th></tr></thead>
              <tbody>{annual ? years.map((y) => <tr key={y.year} className="border-t border-border/30"><td className="p-1">{y.year}</td><td className="p-1">{usd(y.principal, 2)}</td><td className="p-1">{usd(y.interest, 2)}</td><td className="p-1">{usd(y.extra, 2)}</td><td className="p-1">{usd(y.balance, 2)}</td></tr>) :
                plan.rows.map((r) => <tr key={r.n} className="border-t border-border/30"><td className="p-1">{monthLabel(r.month)}</td><td className="p-1">{usd(r.principal, 2)}</td><td className="p-1">{usd(r.interest, 2)}</td><td className="p-1">{usd(r.extra, 2)}</td><td className="p-1">{usd(r.balance, 2)}</td></tr>)}</tbody></table></div>
          </Section>
        </div>);
      }

      case 'plans': {
        if (!home || !plans.length) return <Empty />;
        const rows: [string, (p: typeof plans[number]) => string][] = [
          ['Required payment (P&I)', (p) => usd(p.payment, 2)], ['Extra principal, monthly equivalent', (p) => usd(p.monthlyEquivalent, 2)], ['Extra principal in year 1', (p) => usd(p.year1Extra)], ['Extra principal per year (year 4 on)', (p) => usd(p.annualExtra)],
          ['Total monthly housing commitment', (p) => usd(p.housingCommitment, 2)], ['Budget surplus left', (p) => usd(p.remainingSurplus, 2)], ['Additional income needed / mo', (p) => usd(p.additionalIncomeRequired, 2)],
          ['Projected payoff', (p) => monthLabel(p.payoffMonth)], ['Years to payoff', (p) => (p.months / 12).toFixed(1)], ['Total interest', (p) => usd(p.totalInterest)], ['Interest saved', (p) => usd(p.interestSaved)], ['Age at payoff', (p) => (p.ageAtPayoff == null ? 'Not recorded' : String(p.ageAtPayoff))],
        ];
        const maxYears = Math.max(...plans.map((p) => p.yearEnd.length));
        const chart = Array.from({ length: maxYears }, (_, i) => Object.fromEntries([['year', i + 1], ...plans.map((p) => [p.key, p.yearEnd[i]?.balance ?? 0])]));
        const term = n0(home.termYears) * 12;
        return (<div className="space-y-4">
          <Section title="Financial Freedom acceleration plan" intro={official ? "Your Official Financial Freedom plan is the first column below and drives the countdown. It combines monthly, quarterly, refund and salary-raise contributions; the four plans after it are kept for comparison." : "Mark a scenario as Official in Financial Freedom and it will appear here and drive the countdown."}>
            <Button asChild variant="outline"><Link to="/financial-freedom/scenarios">View saved acceleration plan</Link></Button>
          </Section>
          <Section title="Compare ways to pay off the mortgage" intro={`Calculated from your loan, not fixed results. A "full payment" is your whole monthly payment of ${usd(h!.total, 2)}. Surplus comes from the ${monthLabel(month)} budget.`}>
            <div className="overflow-x-auto"><table className="text-xs w-full tabular-nums"><thead><tr><th className="p-1 text-left">Measure</th>{plans.map((p) => <th key={p.key} className="p-1 text-right">{planDisplayLabel(p)}</th>)}</tr></thead>
              <tbody>{rows.map(([l, f]) => <tr key={l} className="border-t border-border/30"><td className="p-1">{l}</td>{plans.map((p) => <td key={p.key} className="p-1 text-right">{f(p)}</td>)}</tr>)}</tbody></table></div>
            {plans.some((p) => p.additionalIncomeRequired > 0) && <p className="mt-2 flex items-start gap-1 text-xs text-prism-amber"><AlertTriangle className="h-4 w-4 shrink-0" />Some plans need more than your current budget surplus. The gap is shown as additional income needed; nothing is assumed to be available.</p>}
          </Section>
          <Section title="Remaining balance by year"><ResponsiveContainer width="100%" height={260}><LineChart data={chart}><CartesianGrid strokeOpacity={0.15} vertical={false} /><XAxis dataKey="year" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} tickFormatter={k} width={44} /><Tooltip formatter={(v: number) => usd(v)} /><Legend />{plans.map((p, i) => <Line isAnimationActive={false} key={p.key} dataKey={p.key} name={planDisplayLabel(p)} stroke={COLORS[i % COLORS.length]} dot={false} />)}</LineChart></ResponsiveContainer></Section>
          <Section title="Payoff targets" intro="Level extra principal needed, on top of the standard payment, to be mortgage-free by each target.">
            <TargetTable loan={{ balance: n0(home.originalBalance), ratePct: n0(home.rate), termMonths: term, start: (home.firstPaymentDate || thisMonth()).slice(0, 7) }} surplus={budget.surplus} />
          </Section>
          <Section title="Adjust each plan" intro="Extra payments per loan year (the last row repeats), a monthly extra amount, and payments redirected once another debt ends.">
            <div className="grid gap-4 lg:grid-cols-2">{st.plans.map((p) => <PlanEditor key={p.key} plan={p} onChange={(np) => patch({ plans: st.plans.map((x) => (x.key === p.key ? np : x)) })} />)}</div>
            <Button variant="ghost" size="sm" className="mt-2" onClick={() => patch({ plans: DEFAULT_PLANS })}>Reset to the standard four plans</Button>
          </Section>
        </div>);
      }

      case 'closing': {
        if (!home || !cs) return <Empty />;
        const setC = (key: string, v: any) => patch({ closing: { ...st.closing, [home.id]: { ...closing, [key]: v } } });
        const confirmed = home.status === 'Owned';
        return (<div className="space-y-4">
          <Section title="Closing worksheet" intro="Enter the figures from your Closing Disclosure. Down payment, earnest money and seller-paid costs come from the property record.">
            <ObjFields value={closing} onChange={setC} fields={[
              { key: 'closingCosts', label: 'Actual closing costs', type: 'number', hint: 'Lender, title and recording fees — an expense' }, { key: 'fhaInspectionAppraisal', label: 'FHA inspection / appraisal paid', type: 'number', hint: 'Already paid — recorded here so it is not charged again' }, { key: 'prepaids', label: 'Prepaid taxes and insurance', type: 'number', hint: 'Paid ahead — used up over time' }, { key: 'escrowDeposit', label: 'Initial escrow deposit', type: 'number', hint: 'Held for you — still your money' },
              { key: 'lenderCredit', label: 'Lender credits', type: 'number' }, { key: 'fromSavings', label: 'Cash transferred from savings', type: 'number' }, { key: 'retirementLoan', label: 'Retirement account loan proceeds', type: 'number', hint: 'Borrowed, so it adds a debt' }]} />
          </Section>
          <Section title="Before you confirm: what closing changes" intro="Loan proceeds and the seller contribution are not income. Earnest money already paid is credited once.">
            <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
              <Kpi label="Down payment" value={usd(cs.down, 2)} /><Kpi label="Earnest money already paid" value={usd(cs.earnest, 2)} sub="Credited, not deducted again" /><Kpi label="Seller credit used" value={usd(cs.sellerCreditUsed, 2)} sub={cs.unusedSellerCredit > 0 ? `${usd(cs.unusedSellerCredit, 2)} unused — not paid to you as cash` : 'Offsets costs only'} /><Kpi label="Final cash to close" value={usd(cs.cashToClose, 2)} sub={cs.charges === 0 ? 'Closing costs not recorded yet' : undefined} />
              <Kpi label="Assets" value={`${cs.assetsChange >= 0 ? '+' : ''}${usd(cs.assetsChange, 2)}`} sub="Home + escrow + prepaids − cash − earnest" /><Kpi label="Liabilities" value={`+${usd(cs.liabilitiesChange, 2)}`} sub="Mortgage incl. financed insurance, plus any retirement loan" /><Kpi label="Cash balances" value={usd(cs.cashChange, 2)} /><Kpi label="Net worth" value={usd(cs.netWorthChange, 2)} sub="Falls only by financed insurance and unreimbursed costs" />
            </div>
            {cs.gap !== 0 && <p className="mt-2 flex items-start gap-1 text-xs text-prism-amber"><AlertTriangle className="h-4 w-4 shrink-0" />{cs.gap > 0 ? `Funding is ${usd(cs.gap, 2)} short of cash to close.` : `Funding is ${usd(-cs.gap, 2)} more than cash to close.`} Adjust the savings or retirement loan amounts so they reconcile.</p>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {confirmed ? <><Badge><CheckCircle2 className="h-3 w-3 mr-1" />Closing confirmed{closing.confirmedOn ? ` ${closing.confirmedOn}` : ''}</Badge><Button variant="ghost" size="sm" onClick={() => setHome({ status: 'Pending Closing' })}>Undo confirmation</Button></> :
                <Button disabled={cs.gap !== 0 || cs.charges === 0} onClick={() => { if (!window.confirm(`Confirm closing? This marks the home as Owned and adds ${usd(home.marketValue)} of property and ${usd(home.originalBalance, 2)} of mortgage to this page's actual net worth.`)) return; const d = new Date().toISOString().slice(0, 10); patch({ properties: st.properties.map((x) => (x.id === home.id ? { ...x, status: 'Owned', closingDate: x.closingDate || d, currentBalance: x.currentBalance ?? x.originalBalance } : x)), closing: { ...st.closing, [home.id]: { ...closing, confirmedOn: d } } }); }}>Confirm closing</Button>}
              {!confirmed && <p className="text-xs text-muted-foreground">Available once costs are entered and funding matches cash to close. No money is moved — this only updates your records.</p>}
            </div>
          </Section>
        </div>);
      }

      case 'budget': {
        const sw = sweepPlan(budget.surplus, st.sweep.cushion, st.sweep.asks);
        return (<div className="space-y-4">
          <Section title="Homeownership budget (projected)" intro="A future budget, kept separate from your current budget and actual transactions. Payroll retirement and HSA contributions come out before take-home pay, so they are not listed again here.">
            <div className="grid gap-3 sm:grid-cols-4 mb-3">
              <div><Label htmlFor="b-month" className="text-xs">Month to view</Label><Input id="b-month" type="month" value={month} onChange={(ev) => patch({ budget: { ...st.budget, viewMonth: ev.target.value } })} /></div>
              <div><Label htmlFor="b-net" className="text-xs">Monthly net income</Label><Input id="b-net" type="number" value={st.budget.netIncome ?? ''} onChange={(ev) => patch({ budget: { ...st.budget, netIncome: ev.target.value === '' ? null : +ev.target.value } })} /></div>
              <div><Label htmlFor="b-base" className="text-xs">Net income confirmed as of</Label><Input id="b-base" type="month" value={st.budget.baseMonth} onChange={(ev) => patch({ budget: { ...st.budget, baseMonth: ev.target.value } })} /></div>
              <div><Label htmlFor="b-raise" className="text-xs">Raise each July %</Label><Input id="b-raise" type="number" value={st.budget.raisePct} onChange={(ev) => patch({ budget: { ...st.budget, raisePct: +ev.target.value } })} /></div>
            </div>
            <div className="grid gap-3 grid-cols-2 md:grid-cols-4"><Kpi label={`Net income, ${monthLabel(month)}`} value={usd(income, 2)} sub={income !== st.budget.netIncome ? 'Estimate with raises — subject to actual payroll' : undefined} /><Kpi label="Total expenses" value={usd(budget.total, 2)} /><Kpi label="Remaining surplus" value={usd(budget.surplus, 2)} sub={budget.surplus < 0 ? 'Over budget' : 'Give every dollar a job below'} /><Kpi label="Housing payment check" value={h ? usd(h.total, 2) : 'Not recorded'} sub="Calculated from the loan — reconcile with your Loan Estimate" /></div>
            <div className="flex flex-wrap gap-2 my-3">{Object.entries(budget.byBucket).map(([b, v]) => <Badge key={b} variant="outline">{b}: {usd(v, 2)}</Badge>)}</div>
            <RecordTable rows={st.budget.lines as any} setRows={(fn) => patch({ budget: { ...st.budget, lines: fn(st.budget.lines as any) as any } })} addLabel="Add budget line" titleKey="label" empty="No budget lines yet." fields={[
              { key: 'label', label: 'Expense' }, { key: 'amount', label: 'Monthly amount', type: 'number' }, { key: 'bucket', label: 'Bucket', type: 'select', options: ['Living', 'Debt', 'Wealth', 'Goals', 'Enjoy'] },
              { key: 'from', label: 'Starts (YYYY-MM)' }, { key: 'to', label: 'Ends (YYYY-MM)' }, { key: 'needsApproval', label: 'Needs your approval first?', type: 'bool' }, { key: 'approved', label: 'Approved?', type: 'bool' }]} />
          </Section>
          <Section title="Month-end surplus sweep (optional)" intro="A suggestion only. Nothing is transferred or paid from here — you make any payment yourself.">
            <div className="max-w-xs mb-3"><Label htmlFor="sw-c" className="text-xs">Minimum cash cushion to keep</Label><Input id="sw-c" type="number" value={st.sweep.cushion} onChange={(ev) => patch({ sweep: { ...st.sweep, cushion: +ev.target.value } })} /></div>
            <RecordTable rows={st.sweep.asks.map((a: any, i) => ({ id: a.id ?? String(i), ...a }))} setRows={(fn) => patch({ sweep: { ...st.sweep, asks: fn(st.sweep.asks.map((a: any, i) => ({ id: a.id ?? String(i), ...a }))) as any } })} addLabel="Add destination" titleKey="target" empty="No destinations chosen." fields={[{ key: 'target', label: 'Send to', type: 'select', options: ['Mortgage principal', 'SBA principal', 'Investments', 'Emergency savings', 'Home improvement goals', 'Maintenance reserves'] }, { key: 'amount', label: 'Amount', type: 'number' }]} />
            <div className="grid gap-3 grid-cols-2 md:grid-cols-3 mt-3"><Kpi label="Available after cushion" value={usd(sw.available, 2)} /><Kpi label="Requested" value={usd(sw.asked, 2)} /><Kpi label="Still unassigned" value={usd(sw.unassigned, 2)} /></div>
            {sw.warning && <div className="mt-2 text-xs text-prism-amber"><p className="flex items-start gap-1"><AlertTriangle className="h-4 w-4 shrink-0" />{sw.warning} Adjusted amounts that fit:</p><ul className="ml-5 list-disc">{sw.adjusted.map((a, i) => <li key={i}>{a.target || 'Destination'}: {usd(a.amount, 2)}</li>)}</ul></div>}
          </Section>
          <Section title="Wealth and mortgage rule for extra income" intro="How raises, refunds and fees are divided. Estimates are for planning only and are not counted as cash until received. Each dollar goes to one place.">
            <RecordTable rows={st.rules as any} setRows={list('rules')} addLabel="Add income source" titleKey="source" empty="No rules yet." fields={[{ key: 'source', label: 'Income source' }, { key: 'mortgagePct', label: 'Mortgage %', type: 'number', hint: 'The rest goes to investments' }, { key: 'projectPct', label: 'Redirect to home project %', type: 'number', hint: 'Temporary; taken first' }, { key: 'annualEstimate', label: 'Planning estimate / yr', type: 'number' }, { key: 'note', label: 'Note', type: 'textarea' }]}
              extra={(r) => { const s = splitWindfall(n0(r.annualEstimate), n0(r.mortgagePct), n0(r.projectPct)); return n0(r.annualEstimate) > 0 ? <p className="text-xs text-muted-foreground">On {usd(r.annualEstimate)}: mortgage {usd(s.mortgage, 2)}, investments {usd(s.investments, 2)}{s.project > 0 ? `, home project ${usd(s.project, 2)}` : ''}. Projected, not received.</p> : null; }} />
          </Section>
          <Section title="Debts in this plan and payment redirection" intro="A payment is freed only when the debt has actually ended. Student loans stay a liability until forgiveness is officially confirmed. These figures live in this plan only; your main Debt Payoff records are unchanged.">
            <div className="grid gap-3 grid-cols-2 md:grid-cols-3 mb-3"><Kpi label="Freed and confirmed" value={`${usd(red.confirmedMonthly, 2)} / mo`} /><Kpi label="Projected, not yet available" value={`${usd(red.projectedMonthly, 2)} / mo`} /><Kpi label="Balances still owed" value={usd(red.liabilities, 2)} /></div>
            <RecordTable rows={st.debts as any} setRows={list('debts')} addLabel="Add debt" titleKey="label" empty="No debts in this plan." fields={[
              { key: 'label', label: 'Debt' }, { key: 'kind', label: 'Type', type: 'select', options: ['Retirement plan loan', 'Student loan', 'SBA loan', 'Credit card', 'Personal loan', 'Other'] }, { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Forgiveness pending', 'Paid off (confirmed)', 'Forgiven (confirmed)'] },
              { key: 'balance', label: 'Balance (from statement)', type: 'number' }, { key: 'rate', label: 'Interest rate %', type: 'number' }, { key: 'payment', label: 'Monthly payment', type: 'number' }, { key: 'expectedEnd', label: 'Expected end (YYYY-MM)' },
              { key: 'redirectTo', label: 'When it ends, send payment to', type: 'select', options: ['Mortgage principal', 'Investments', 'Emergency savings', 'Home improvement goals', 'SBA principal'] }, { key: 'strategy', label: 'Strategy', type: 'textarea' }]} />
            <ResponsiveContainer width="100%" height={Math.max(120, st.debts.length * 44)}><BarChart layout="vertical" data={st.debts.filter((d) => d.expectedEnd).map((d) => ({ name: d.label, months: Math.max(0, monthDiff(thisMonth(), d.expectedEnd!)) }))}><CartesianGrid strokeOpacity={0.15} horizontal={false} /><XAxis type="number" tick={{ fontSize: 10 }} tickFormatter={(v: number) => `${Math.round(v / 12)} yr`} /><YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} width={110} /><Tooltip formatter={(v: number) => `${v} months to expected end`} /><Bar dataKey="months" name="Months until expected end" fill={COLORS[3]} /></BarChart></ResponsiveContainer>
            {loanDebt && <div className="mt-3 max-w-md"><Label htmlFor="rl" className="text-xs">Does your retirement account balance already include the outstanding plan loan?</Label>
              <select id="rl" className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm" value={st.retirementLoanInBalance === null ? '' : st.retirementLoanInBalance ? 'yes' : 'no'} onChange={(ev) => patch({ retirementLoanInBalance: ev.target.value === '' ? null : ev.target.value === 'yes' })}><option value="">Not confirmed</option><option value="yes">Yes — balance includes the loan</option><option value="no">No — balance already dropped by the loan</option></select>
              <p className="text-[11px] text-muted-foreground mt-1">{st.retirementLoanInBalance === false ? 'The loan is not counted again as a debt, so retirement money is not reduced twice.' : 'The loan is counted as a debt against the full balance. '}{st.retirementLoanInBalance !== null && ` Net effect on ${usd(st.projection.retirement)}: ${usd(retirementLoanTreatment(st.projection.retirement, n0(loanDebt.balance), st.retirementLoanInBalance).netWorth, 2)}.`} Interest you pay yourself is not an investment return.</p></div>}
          </Section>
        </div>);
      }

      case 'refinance': {
        if (!home || !h) return <Empty />;
        const R = st.refi; const trad = plans.find((p) => p.key === 'traditional'); const reviewRow = R.reviewYear ? trad?.rows.filter((r) => r.month <= `${R.reviewYear}-12`).pop() : undefined;
        const bal = reviewRow?.balance ?? n0(home.currentBalance ?? home.originalBalance); const remaining = reviewRow ? n0(home.termYears) * 12 - reviewRow.n : n0(home.termYears) * 12;
        const value = R.appraisal ?? n0(home.marketValue); const cap = R.capacity ?? h.pi; const ht = helocTransfer({ mortgage: bal, heloc: n0(home.helocBalance), amount: R.helocAdvance, value, maxCltvPct: R.maxCltvPct });
        const heloc = { advance: ht.applied, introRatePct: R.helocIntroPct, introMonths: R.helocIntroMonths, postRatePct: R.helocPostPct, annualFee: R.helocAnnualFee, originationFee: R.helocOrigination };
        const opts: DebtOption[] = [
          { key: 'keep', label: `Keep the ${n0(home.rate)}% ${home.loanType ?? ''} mortgage, required payment only`, balance: bal, ratePct: n0(home.rate), termMonths: remaining, capacity: 0, monthlyMI: h.mi },
          { key: 'accel', label: 'Keep it and pay extra principal directly', balance: bal, ratePct: n0(home.rate), termMonths: remaining, capacity: cap, monthlyMI: h.mi },
          { key: 'refi', label: `Refinance to conventional at ${R.refiRatePct}%`, balance: bal, ratePct: R.refiRatePct, termMonths: 360, capacity: cap, fees: R.refiFees },
          { key: 'alt', label: `Refinance at ${R.altRatePct}%`, balance: bal, ratePct: R.altRatePct, termMonths: 360, capacity: cap, fees: R.refiFees },
          { key: 'heloc', label: 'Keep it and use a HELOC advance on principal', balance: bal, ratePct: n0(home.rate), termMonths: remaining, capacity: cap, monthlyMI: h.mi, heloc },
          { key: 'both', label: `Refinance at ${R.refiRatePct}% plus HELOC`, balance: bal, ratePct: R.refiRatePct, termMonths: 360, capacity: cap, fees: R.refiFees, heloc },
        ];
        const res = opts.map((o) => ({ o, r: simulateOption(o) }));
        const setR = (key: string, v: any) => patch({ refi: { ...R, [key]: v ?? (EMPTY_STATE.refi as any)[key] } });
        return (<div className="space-y-4">
          <Section title="Refinancing and HELOC comparison" intro="Rates and approvals here are assumptions you enter, not offers. An introductory rate ends on its expiration date and is not assumed to renew; HELOC approval is not guaranteed.">
            <ObjFields value={R} onChange={setR} fields={[
              { key: 'reviewYear', label: 'Review year', hint: 'Uses the scheduled balance at the end of that year' }, { key: 'appraisal', label: 'Property appraisal', type: 'number', hint: 'Blank = current recorded value' }, { key: 'maxCltvPct', label: 'Maximum combined loan-to-value %', type: 'number' },
              { key: 'capacity', label: 'Monthly repayment capacity', type: 'number', hint: 'Principal and interest you can pay; blank = required payment' }, { key: 'refiRatePct', label: 'Refinance rate %', type: 'number' }, { key: 'altRatePct', label: 'Alternative fixed rate %', type: 'number' }, { key: 'refiFees', label: 'Refinancing fees', type: 'number' },
              { key: 'helocAdvance', label: 'HELOC advance to principal', type: 'number' }, { key: 'helocIntroPct', label: 'HELOC introductory rate %', type: 'number' }, { key: 'helocIntroMonths', label: 'Introductory months', type: 'number' }, { key: 'promoEnds', label: 'Promotional expiration date', type: 'date' }, { key: 'helocPostPct', label: 'Rate after promotion %', type: 'number' },
              { key: 'helocOrigination', label: 'HELOC fees', type: 'number' }, { key: 'helocAnnualFee', label: 'Annual maintenance fee', type: 'number' }]} />
            <div className="grid gap-3 grid-cols-2 md:grid-cols-4 mt-4"><Kpi label="Mortgage balance used" value={usd(bal, 2)} sub={reviewRow ? `Scheduled, end of ${R.reviewYear}` : 'Current balance'} /><Kpi label="Property value used" value={usd(value)} /><Kpi label="Equity" value={usd(cents(value - bal), 2)} /><Kpi label="HELOC room under the limit" value={usd(ht.availableLine, 2)} sub={ht.applied < R.helocAdvance ? `Advance limited to ${usd(ht.applied, 2)}` : undefined} /></div>
            <p className="text-xs text-muted-foreground mt-2">A HELOC advance paid onto the mortgage lowers the mortgage and raises the HELOC by the same amount: combined debt stays {usd(ht.totalAfter, 2)} and net worth does not change.</p>
          </Section>
          <Section title="Total cost of each path">
            <div className="overflow-x-auto"><table className="text-xs w-full tabular-nums"><thead><tr className="text-left text-muted-foreground"><th className="p-1">Option</th><th className="p-1 text-right">Starting debt</th><th className="p-1 text-right">Years to pay off</th><th className="p-1 text-right">Interest</th><th className="p-1 text-right">Fees</th><th className="p-1 text-right">Mortgage insurance</th><th className="p-1 text-right">Total cost</th></tr></thead>
              <tbody>{res.map(({ o, r }) => <tr key={o.key} className="border-t border-border/30"><td className="p-1">{o.label}</td><td className="p-1 text-right">{usd(r.startingDebt)}</td><td className="p-1 text-right">{r.paidOff ? (r.months / 12).toFixed(1) : 'Not paid off'}</td><td className="p-1 text-right">{usd(r.totalInterest)}</td><td className="p-1 text-right">{usd(r.fees)}</td><td className="p-1 text-right">{usd(r.miPaid)}</td><td className="p-1 text-right font-medium">{usd(r.totalCost)}</td></tr>)}</tbody></table></div>
            <p className="text-xs text-muted-foreground mt-2">Mortgage insurance savings on a refinance: {usd(cents(res[1].r.miPaid - res[2].r.miPaid))} versus keeping the current loan at the same monthly amount.</p>
          </Section>
        </div>);
      }

      case 'projects': {
        const total = st.projects.reduce((s, p) => ({ b: s.b + n0(p.budget), f: s.f + n0(p.saved) + n0(p.spent) }), { b: 0, f: 0 });
        return (<Section title="Home Freedom Plan — improvement projects" intro="Cash-funded projects. Money spent lowers cash; it does not raise the home's value. Record a separate valuation on the Properties tab if an appraisal supports one.">
          <div className="grid gap-3 grid-cols-2 md:grid-cols-3 mb-3"><Kpi label="Total budgets" value={usd(total.b)} /><Kpi label="Saved or spent" value={usd(total.f)} /><Kpi label="Still to fund" value={usd(Math.max(0, total.b - total.f))} /></div>
          <RecordTable rows={st.projects as any} setRows={list('projects')} addLabel="Add project" titleKey="name" empty="No projects yet." fields={[
            { key: 'name', label: 'Project' }, { key: 'target', label: 'Target completion' }, { key: 'status', label: 'Status', type: 'select', options: ['Planned', 'Saving', 'In progress', 'Complete', 'On hold'] },
            { key: 'budget', label: 'Estimated budget', type: 'number' }, { key: 'saved', label: 'Amount saved', type: 'number' }, { key: 'spent', label: 'Actual spending', type: 'number' }, { key: 'fundingSource', label: 'Funding source' }, { key: 'notes', label: 'Notes', type: 'textarea' }]}
            extra={(r) => { const f = projectFunding(r as any); return (<div className="space-y-2"><div className="flex items-center gap-3"><Progress value={f.pct} className="flex-1" aria-label={`${r.name || 'Project'} funding`} /><span className="text-xs tabular-nums">{f.pct}% funded · {usd(f.remaining)} to go</span></div>
              <Attachments folder={`projects/${r.id}`} kinds={['Property photo', 'Design rendering', 'Contractor estimate', 'Receipt', 'Document']} files={r.files ?? []} onChange={(files) => list('projects')((rows) => rows.map((x) => (x.id === r.id ? { ...x, files } : x)))} /></div>); }} />
        </Section>);
      }

      case 'networth': {
        if (!home || !plan) return <Empty />;
        const P = st.projection; const setP = (key: string, v: any) => patch({ projection: { ...P, [key]: v ?? 0 } });
        const proj = projectWealth(home, plan.rows, { ...P, otherDebts: st.debts, birthDate: st.birthDate || undefined, startYear: new Date().getFullYear() + (new Date().getMonth() === 11 ? 1 : 0) });
        return (<div className="space-y-4">
          <Section title="Net worth today: actual and projected" intro="Actual counts only homes that have closed. Projected adds a pending purchase as value minus mortgage — the home's full price is never counted as new wealth. Uses the accounts and debts entered in this plan; your main Net Worth page is unchanged.">
            <div className="grid gap-3 grid-cols-2 md:grid-cols-3"><Kpi label="Actual assets" value={usd(nw.actual.assets)} /><Kpi label="Actual liabilities" value={usd(nw.actual.liabilities)} /><Kpi label="Actual net worth" value={usd(nw.actual.netWorth)} /><Kpi label="Projected assets" value={usd(nw.projected.assets)} /><Kpi label="Projected liabilities" value={usd(nw.projected.liabilities)} /><Kpi label="Projected net worth" value={usd(nw.projected.netWorth)} sub="After closing" /></div>
          </Section>
          <Section title="Long-range illustration" intro="Appreciation and returns are illustrations, not guarantees. After the mortgage is paid off, principal, interest and mortgage insurance flow to investments; taxes, insurance and maintenance continue.">
            <div className="flex flex-wrap items-center gap-2 mb-3"><span className="text-xs text-muted-foreground">Home appreciation:</span>{[0, 2, 3, 5].map((a) => <Button key={a} size="sm" variant={P.appreciationPct === a ? 'default' : 'outline'} onClick={() => setP('appreciationPct', a)}>{a}%</Button>)}<PlanPicker plans={plans} value={plan.key} onChange={(v) => setParam('plan', v)} /></div>
            <ObjFields value={P} onChange={setP} fields={[{ key: 'retirement', label: 'Retirement investments today', type: 'number' }, { key: 'retirementMonthly', label: 'Retirement contributions / mo', type: 'number', hint: 'Including employer money' }, { key: 'liquid', label: 'Liquid investments today', type: 'number' }, { key: 'liquidMonthly', label: 'Liquid investing / mo', type: 'number' }, { key: 'cash', label: 'Cash and other assets today', type: 'number' }, { key: 'returnPct', label: 'Investment return % / yr', type: 'number' }, { key: 'appreciationPct', label: 'Home appreciation % / yr', type: 'number' }, { key: 'years', label: 'Years to show', type: 'number' }]} />
            <p className="text-xs text-muted-foreground mt-2">Your $4 million by age 85 retirement target is tracked in the <Link className="underline" to="/planning/investments">Investment Plan</Link>, which includes spouse, Social Security and pension figures this simple illustration leaves out.</p>
          </Section>
          <Section title="Net worth growth"><ResponsiveContainer width="100%" height={260}><LineChart data={proj}><CartesianGrid strokeOpacity={0.15} vertical={false} /><XAxis dataKey="year" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} tickFormatter={k} width={52} /><Tooltip formatter={(v: number) => usd(v)} /><Legend /><Line dataKey="netWorth" name="Total net worth" stroke={COLORS[1]} dot={false} /><Line dataKey="investable" name="Investable net worth (no home)" stroke={COLORS[3]} dot={false} /><Line dataKey="assets" name="Total assets" stroke={COLORS[0]} dot={false} /><Line dataKey="liabilities" name="Liabilities" stroke={COLORS[2]} dot={false} /></LineChart></ResponsiveContainer></Section>
          <Section title="Real estate versus investment wealth"><ResponsiveContainer width="100%" height={260}><AreaChart data={proj}><CartesianGrid strokeOpacity={0.15} vertical={false} /><XAxis dataKey="year" tick={{ fontSize: 10 }} /><YAxis tick={{ fontSize: 10 }} tickFormatter={k} width={52} /><Tooltip formatter={(v: number) => usd(v)} /><Legend /><Area dataKey="retirement" name="Retirement investments" stackId="a" stroke={COLORS[3]} fill={COLORS[3]} fillOpacity={0.4} /><Area dataKey="liquid" name="Liquid investments" stackId="a" stroke={COLORS[4]} fill={COLORS[4]} fillOpacity={0.4} /><Area dataKey="equity" name="Home equity" stackId="a" stroke={COLORS[1]} fill={COLORS[1]} fillOpacity={0.4} /></AreaChart></ResponsiveContainer></Section>
          <Section title="Every five years"><div className="overflow-x-auto"><table className="text-xs w-full tabular-nums"><thead><tr className="text-left text-muted-foreground"><th className="p-1">Year</th><th className="p-1">Age</th><th className="p-1 text-right">Home value</th><th className="p-1 text-right">Mortgage</th><th className="p-1 text-right">Home equity</th><th className="p-1 text-right">Retirement</th><th className="p-1 text-right">Liquid</th><th className="p-1 text-right">Liabilities</th><th className="p-1 text-right">Net worth</th></tr></thead>
            <tbody>{proj.filter((_, i) => i % 5 === 4 || i === 0).map((r) => <tr key={r.year} className="border-t border-border/30"><td className="p-1">{r.year}</td><td className="p-1">{r.age ?? '—'}</td><td className="p-1 text-right">{usd(r.homeValue)}</td><td className="p-1 text-right">{usd(r.mortgage)}</td><td className="p-1 text-right">{usd(r.equity)}</td><td className="p-1 text-right">{usd(r.retirement)}</td><td className="p-1 text-right">{usd(r.liquid)}</td><td className="p-1 text-right">{usd(r.liabilities)}</td><td className="p-1 text-right font-medium">{usd(r.netWorth)}</td></tr>)}</tbody></table></div></Section>
        </div>);
      }

      case 'reminders': {
        const today = new Date().toISOString().slice(0, 10);
        const next = (r: { date?: string; repeat?: string | null }) => { if (!r.date) return ''; if (r.date >= today || !r.repeat || r.repeat === 'One-time') return r.date; const step = r.repeat === 'Monthly' ? 1 : r.repeat === 'Quarterly' ? 3 : 12; let ym = r.date.slice(0, 7); const day = r.date.slice(8); while (`${ym}-${day}` < today) ym = addMonths(ym, step); return `${ym}-${day}`; };
        const upcoming = st.reminders.filter((r) => r.on !== false && r.date).map((r) => ({ ...r, next: next(r) })).filter((r) => r.next >= today).sort((a, b) => a.next.localeCompare(b.next));
        return (<div className="space-y-4">
          <Section title="Coming up" intro="Reminders appear here in the app. Turn any of them off below.">
            {upcoming.length === 0 ? <p className="text-sm text-muted-foreground">Nothing scheduled.</p> : <ul className="space-y-1">{upcoming.slice(0, 12).map((r) => <li key={r.id} className="flex items-center justify-between gap-2 rounded-md border border-border/40 px-3 py-2 text-sm"><span>{r.label || 'Reminder'}</span><span className="text-xs text-muted-foreground tabular-nums">{new Date(`${r.next}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}{r.repeat && r.repeat !== 'One-time' ? ` · ${r.repeat.toLowerCase()}` : ''}</span></li>)}</ul>}
          </Section>
          <Section title="All reminders"><RecordTable rows={st.reminders as any} setRows={list('reminders')} addLabel="Add reminder" titleKey="label" empty="No reminders yet." fields={[{ key: 'label', label: 'Reminder', wide: true }, { key: 'date', label: 'Date', type: 'date' }, { key: 'repeat', label: 'Repeats', type: 'select', options: ['One-time', 'Monthly', 'Quarterly', 'Yearly'] }, { key: 'on', label: 'Turned on?', type: 'bool' }]} /></Section>
        </div>);
      }
      default: return <p>Section not found.</p>;
    }
  })();

  return (
    <div className="container mx-auto p-4 space-y-4">
      <div className="flex items-center gap-3"><Building2 className="h-7 w-7 text-prism-amber" /><div><h1 className="text-2xl font-bold">Real Estate & Home Equity</h1><p className="text-sm text-muted-foreground">Your home, its mortgage and the path to owning it outright.</p></div></div>
      <nav aria-label="Real estate sections" className="flex gap-1 overflow-x-auto border-b border-border/50">
        {TABS.map(([key, label]) => <Link key={key} to={{ pathname: `/real-estate/${key}`, search: params.toString() }} aria-current={tab === key ? 'page' : undefined} className={`shrink-0 px-3 py-2 text-sm border-b-2 -mb-px ${tab === key ? 'border-primary text-foreground font-medium' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{label}</Link>)}
      </nav>
      {body}
    </div>
  );
}

function Empty() { return <p className="text-sm text-muted-foreground">Add a property with its mortgage details on the <Link className="underline" to="/real-estate/overview">Properties</Link> tab first.</p>; }
function planDisplayLabel(p: { key: string; label: string }) { return p.key === 'freedom' ? `Official — ${p.label}` : p.label; }
function PlanPicker({ plans, value, onChange }: { plans: { key: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  return (<label className="flex items-center gap-2 text-xs text-muted-foreground">Payoff plan<select aria-label="Payoff plan" className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={value} onChange={(ev) => onChange(ev.target.value)}>{plans.map((p) => <option key={p.key} value={p.key}>{planDisplayLabel(p)}</option>)}</select></label>);
}
function PlanEditor({ plan, onChange }: { plan: PlanDef; onChange: (p: PlanDef) => void }) {
  const setLump = (i: number, patch: Partial<PlanDef['lumps'][number]>) => onChange({ ...plan, lumps: plan.lumps.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  const setRed = (i: number, patch: Partial<PlanDef['redirects'][number]>) => onChange({ ...plan, redirects: plan.redirects.map((l, j) => (j === i ? { ...l, ...patch } : l)) });
  return (<div className="rounded-lg border border-border/50 bg-card/50 p-3 space-y-2">
    <p className="font-semibold text-sm">{plan.label}</p>{plan.note && <p className="text-xs text-muted-foreground">{plan.note}</p>}
    {plan.lumps.map((l, i) => <div key={i} className="grid grid-cols-[auto_1fr_1fr_1fr] items-center gap-2 text-xs"><span className="w-16">{i === plan.lumps.length - 1 ? `Year ${i + 1}+` : `Year ${i + 1}`}</span>
      <Input aria-label={`${plan.label} year ${i + 1} number of extra payments`} type="number" value={l.count} onChange={(ev) => setLump(i, { count: +ev.target.value })} />
      <Input aria-label={`${plan.label} year ${i + 1} amount`} type="number" value={l.amount} onChange={(ev) => setLump(i, { amount: +ev.target.value })} />
      <select aria-label={`${plan.label} year ${i + 1} unit`} className="h-9 rounded-md border border-input bg-background px-2" value={l.unit} onChange={(ev) => setLump(i, { unit: ev.target.value as any })}><option value="DOLLARS">dollars each</option><option value="PAYMENTS">full payments each</option></select></div>)}
    <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => onChange({ ...plan, lumps: [...plan.lumps, { count: 0, amount: 0, unit: 'DOLLARS' }] })}>Add year</Button>{plan.lumps.length > 0 && <Button variant="ghost" size="sm" onClick={() => onChange({ ...plan, lumps: plan.lumps.slice(0, -1) })}>Remove last year</Button>}</div>
    <div><Label htmlFor={`me-${plan.key}`} className="text-xs">Extra principal every month</Label><Input id={`me-${plan.key}`} type="number" value={plan.monthlyExtra} onChange={(ev) => onChange({ ...plan, monthlyExtra: +ev.target.value })} /></div>
    {plan.redirects.map((r, i) => <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2 text-xs">
      <Input aria-label="Redirected payment name" value={r.label} onChange={(ev) => setRed(i, { label: ev.target.value })} /><Input aria-label="Redirected amount" type="number" value={r.amount} onChange={(ev) => setRed(i, { amount: +ev.target.value })} /><Input aria-label="Starts" type="month" value={r.from} onChange={(ev) => setRed(i, { from: ev.target.value })} />
      <Button variant="ghost" size="sm" aria-label="Remove redirected payment" onClick={() => onChange({ ...plan, redirects: plan.redirects.filter((_, j) => j !== i) })}>×</Button></div>)}
    <Button variant="outline" size="sm" onClick={() => onChange({ ...plan, redirects: [...plan.redirects, { label: '', amount: 0, from: '' }] })}>Add redirected payment</Button>
    {plan.redirects.length > 0 && <p className="text-[11px] text-muted-foreground">Redirected payments are projected until the debt has actually ended.</p>}
  </div>);
}
