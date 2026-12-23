// Financial Freedom Intelligence: dashboard, Financial Discovery, payment strategies, Scenario Lab (Phase 1) and the Phase 2 optimization tools.
import { useId, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Compass, AlertTriangle, CheckCircle2, Copy, Pause, Play, Trash2, Plus, Download, Archive } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { toast } from 'sonner';
import { useHpcSheet } from '@/hooks/use-hpc';
import { RecordTable, newId, type Field } from '@/components/home-purchase/RecordTable';
import { Kpi, Section, ObjFields, usd, monthLabel, COLORS } from '@/components/real-estate/shared';
import { EMPTY_STATE, equity, type REState } from '@/lib/realEstate/engine';
import {
  project, runScenario, annualSummary, countedStrategies, strategyAmount, setRole, discoveryProgress, refundStrategy, parseList,
  DEMO, EMPTY_PROFILE, DISCOVERY_STEPS, KIND_LABEL, STRATEGY_STATUSES, SCENARIO_TEMPLATES, MAX_COMPARE,
  type Loan, type Strategy, type StrategyKind, type Scenario, type ScenarioRole, type DiscoveryProfile, type IncomeContext, type FillMode,
} from '@/lib/financialFreedom/engine';
import { detectConflicts } from '@/lib/financialFreedom/optimize';
import { planInputs } from '@/lib/financialFreedom/plan';
import { CalculationAudit, PayoffTargets } from '@/components/financial-freedom/Audit';
import { Schedules, PaymentCalendar, CashFlowRecovery, EquityTracker, HouseholdPlanning, LoanDocuments, EMPTY_TRACKING, type Tracking, type P3Props } from '@/components/financial-freedom/Phase3';
import { useAuth } from '@/contexts/AuthContext';
import { ReadinessScore, RefinanceAnalyzer, WealthImpact, FinancialCoach, EMPTY_INTEL, type Intel, type P4Props } from '@/components/financial-freedom/Phase4';
import { reviewSchedule } from '@/lib/financialFreedom/intelligence';
import { FreedomOutlook, MilestoneTracker, ForgivenessTracker, FreedomTimeline, RedirectionScenarios, AfterMortgage, type MsProps } from '@/components/financial-freedom/Milestones';
import { EMPTY_MILESTONES, demoMilestones, type MilestoneState } from '@/lib/financialFreedom/milestones';
import { PrincipalTiming, OpportunityCost, DebtOptimizer, PlanCheck, conflictInput, EMPTY_PLANNING, type Planning, type P2Props } from '@/components/financial-freedom/Phase2';

const TABS: [string, string][] = [['dashboard', 'Dashboard'], ['discovery', 'Financial Discovery'], ['strategies', 'Payment Strategies'], ['scenarios', 'Scenario Lab'], ['targets', 'Payoff Targets'], ['audit', 'Calculation Audit'], ['timing', 'Principal Timing'], ['opportunity', 'Opportunity Cost'], ['debts', 'Debt Optimizer'], ['check', 'Plan Check'],
  ['schedules', 'Schedules & Payments'], ['calendar', 'Payment Calendar'], ['recovery', 'Cash Flow Recovery'], ['equity', 'Equity Tracker'], ['household', 'Household'], ['documents', 'Loan Documents'],
  ['readiness', 'Readiness Score'], ['refinance', 'Refinance & HELOC'], ['impact', 'Retirement & Net Worth'], ['coach', 'Financial Coach'],
  ['outlook', 'Freedom Outlook'], ['milestones', 'Milestones'], ['forgiveness', 'Student Loan Forgiveness'], ['timeline', 'Freedom Timeline'], ['redirect', 'Redirection Scenarios'], ['after', 'After the Mortgage']];
const GROUPS: [string, string[]][] = [['Plan', ['dashboard', 'discovery', 'strategies', 'scenarios', 'targets', 'audit']], ['Optimize', ['timing', 'opportunity', 'debts', 'check']], ['Track', ['schedules', 'calendar', 'recovery', 'equity', 'household', 'documents']], ['Decide', ['readiness', 'refinance', 'impact', 'coach']], ['Future', ['outlook', 'milestones', 'forgiveness', 'timeline', 'redirect', 'after']]];
const n0 = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const k = (v: number) => `$${Math.round(v / 1000)}k`;
const selectCls = 'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';
const yearsText = (months: number) => `${Math.floor(months / 12)} yr ${months % 12} mo`;
function download(name: string, rows: (string | number | null | undefined)[][]) {
  const esc = (v: unknown) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}
function Fld({ label, hint, children }: { label: string; hint?: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return <div><Label htmlFor={id} className="text-xs">{label}</Label>{children(id)}{hint && <p className="text-[10px] text-muted-foreground mt-0.5">{hint}</p>}</div>;
}
const numIn = (v: string) => (v === '' ? null : +v);

const INCOME_FIELDS: Field[] = [
  { key: 'grossSalary', label: 'Annual gross salary', type: 'number' }, { key: 'takeHome', label: 'Monthly take-home pay', type: 'number' },
  { key: 'payFrequency', label: 'Pay frequency', type: 'select', options: ['Weekly', 'Every two weeks', 'Twice a month', 'Monthly'] }, { key: 'employment', label: 'Employment status', type: 'select', options: ['Full-time', 'Part-time', 'Self-employed', 'Retired', 'Other'] },
  { key: 'raisePct', label: 'Expected yearly raise %', type: 'number' }, { key: 'netFactorPct', label: 'Share of a raise you take home %', type: 'number', hint: 'For example 77. With gross salary entered, raises are worked out from gross pay' }, { key: 'raiseMonth', label: 'Month raises take effect (1–12)', type: 'number' },
  { key: 'raiseSharePct', label: 'Share of each raise for your goals %', type: 'number', hint: '0, 25, 50, 75, 100 or your own figure' },
  { key: 'bonus', label: 'Bonus income / year', type: 'number' }, { key: 'consulting', label: 'Consulting income / year', type: 'number' }, { key: 'businessNet', label: 'Business income after expenses and taxes / year', type: 'number' },
  { key: 'partner', label: 'Spouse or partner contribution / month', type: 'number' }, { key: 'otherIncome', label: 'Other recurring income / month', type: 'number' },
  { key: 'surplus', label: 'Monthly surplus after commitments', type: 'number' }, { key: 'retirementAge', label: 'Anticipated retirement age', type: 'number' }, { key: 'incomeChanges', label: 'Expected income changes', type: 'textarea' },
];
const REFUND_FIELDS: Field[] = [
  { key: 'lastFederal', label: 'Federal refund last year', type: 'number' }, { key: 'lastState', label: 'State refund last year', type: 'number' },
  { key: 'usual', label: 'Do you usually…', type: 'select', options: ['Receive a refund', 'Owe additional tax', 'It varies'] }, { key: 'refundMonth', label: 'Month you expect it (1–12)', type: 'number' },
  { key: 'model', label: 'Refund pattern', type: 'select', options: ['Fixed yearly refund', 'Alternating yearly amounts', 'Increasing yearly estimates', 'Custom year by year', 'One-time refund', 'No expected refund', 'Expected tax owed'] },
  { key: 'pctToDebt', label: 'Share going to debt repayment %', type: 'number' }, { key: 'otherGoal', label: 'Other goal for the rest' }, { key: 'changes', label: 'Expected changes to your tax situation', type: 'textarea' },
];
const MORTGAGE_FIELDS: Field[] = [
  { key: 'situation', label: 'You are…', type: 'select', options: ['Purchasing a home', 'Managing an existing mortgage', 'Refinancing an existing mortgage', 'Evaluating a future mortgage'] },
  { key: 'verifiedPayment', label: 'Required principal and interest from your statement', type: 'number', hint: 'When entered, projections use this instead of the calculated payment' },
  { key: 'lenderCredits', label: 'Lender credits', type: 'number' }, { key: 'closingCosts', label: 'Estimated closing costs', type: 'number' },
  { key: 'prepaymentRestrictions', label: 'Prepayment restrictions' }, { key: 'postingRules', label: 'How the lender posts payments and calculates interest', type: 'textarea' },
];
const DEBT_DETAIL_FIELDS: Field[] = [
  { key: 'promoRate', label: 'Promotional rate %', type: 'number' }, { key: 'promoEnds', label: 'Promotional rate ends', type: 'date' }, { key: 'fees', label: 'Fees', type: 'number' },
  { key: 'forgivenessEligible', label: 'Eligible for forgiveness?', type: 'bool' }, { key: 'forgivenessDate', label: 'Anticipated forgiveness date', type: 'date' }, { key: 'employerAssistance', label: 'Employer repayment assistance?', type: 'bool' },
  { key: 'interestToRetirement', label: 'Interest credited to your retirement account?', type: 'bool' }, { key: 'prepaymentPenalty', label: 'Prepayment penalty?', type: 'bool' }, { key: 'conditions', label: 'Special repayment conditions', type: 'textarea' },
];
const GOAL_FIELDS: Field[] = [
  { key: 'targetDebtPayoff', label: 'Target debt payoff date', type: 'date' }, { key: 'targetMortgagePayoff', label: 'Target mortgage payoff date', type: 'date' }, { key: 'retirementAge', label: 'Desired retirement age', type: 'number' },
  { key: 'targetNetWorth', label: 'Target net worth', type: 'number' }, { key: 'emergencyBalance', label: 'Emergency savings balance', type: 'number' }, { key: 'minReserve', label: 'Minimum emergency reserve', type: 'number' },
  { key: 'homeImprovementBudget', label: 'Home improvement budget', type: 'number' }, { key: 'travelBudget', label: 'Travel budget / year', type: 'number' }, { key: 'retirementContrib', label: 'Retirement contributions / month', type: 'number' },
  { key: 'investFunds', label: 'Available investment funds', type: 'number' }, { key: 'riskTolerance', label: 'Risk tolerance', type: 'select', options: ['Conservative', 'Moderate', 'Growth'] }, { key: 'maxExtraMonthly', label: 'Most you can add each month', type: 'number' },
  { key: 'majorPurchases', label: 'Planned major purchases', type: 'textarea' },
];

export default function FinancialFreedom() {
  const { section } = useParams(); const tab = TABS.some(([key]) => key === section) ? section! : 'dashboard';
  const [params, setParams] = useSearchParams(); const demo = params.get('demo') === '1';
  const setParam = (key: string, v: string | null) => setParams((p) => { const n = new URLSearchParams(p); if (v == null || v === '') n.delete(key); else n.set(key, v); return n; }, { replace: true });
  const reSheet = useHpcSheet<REState>('realEstate', EMPTY_STATE); const re: REState = { ...EMPTY_STATE, ...reSheet.value };
  const profSheet = useHpcSheet<DiscoveryProfile>('freedomProfile', EMPTY_PROFILE); const prof: DiscoveryProfile = { ...EMPTY_PROFILE, ...profSheet.value };
  const stratSheet = useHpcSheet<Strategy[]>('freedomStrategies', []); const scenSheet = useHpcSheet<Scenario[]>('freedomScenarios', []);
  const planSheet = useHpcSheet<Planning>('freedomPlanning', EMPTY_PLANNING); const [demoPlan, setDemoPlan] = useState<Planning>(EMPTY_PLANNING);
  const planning: Planning = { ...EMPTY_PLANNING, ...(demo ? demoPlan : planSheet.value) }; const setPlanning = (fn: (p: Planning) => Planning) => (demo ? setDemoPlan : planSheet.setValue)((p) => fn({ ...EMPTY_PLANNING, ...p }));
  const { user } = useAuth(); const trackSheet = useHpcSheet<Tracking>('freedomTracking', EMPTY_TRACKING); const [demoTrack, setDemoTrack] = useState<Tracking>(EMPTY_TRACKING);
  const tracking: Tracking = { ...EMPTY_TRACKING, ...(demo ? demoTrack : trackSheet.value) }; const setTracking = (fn: (t: Tracking) => Tracking) => (demo ? setDemoTrack : trackSheet.setValue)((t) => fn({ ...EMPTY_TRACKING, ...t }));
  const intelSheet = useHpcSheet<Intel>('freedomIntel', EMPTY_INTEL); const [demoIntel, setDemoIntel] = useState<Intel>(EMPTY_INTEL);
  const intel: Intel = { ...EMPTY_INTEL, ...(demo ? demoIntel : intelSheet.value) }; const setIntel = (fn: (i: Intel) => Intel) => (demo ? setDemoIntel : intelSheet.setValue)((i) => fn({ ...EMPTY_INTEL, ...i }));
  const msSheet = useHpcSheet<MilestoneState>('freedomMilestones', EMPTY_MILESTONES); const [demoMs, setDemoMs] = useState<MilestoneState>(demoMilestones);
  const ms: MilestoneState = { ...EMPTY_MILESTONES, ...(demo ? demoMs : msSheet.value) }; const setMs = (fn: (m: MilestoneState) => MilestoneState) => (demo ? setDemoMs : msSheet.setValue)((m) => fn({ ...EMPTY_MILESTONES, ...m }));
  const [demoStrats, setDemoStrats] = useState<Strategy[]>(DEMO.strategies); const [demoScens, setDemoScens] = useState<Scenario[]>(DEMO.scenarios);
  const strategies = demo ? demoStrats : stratSheet.value ?? []; const setStrategies = demo ? setDemoStrats : stratSheet.setValue;
  const scenarios = demo ? demoScens : scenSheet.value ?? []; const setScenarios = demo ? setDemoScens : scenSheet.setValue;
  const loading = reSheet.loading || profSheet.loading || stratSheet.loading || scenSheet.loading || planSheet.loading || trackSheet.loading || intelSheet.loading || msSheet.loading;

  const inputs = useMemo(() => planInputs(re, prof), [reSheet.value, profSheet.value]); // eslint-disable-line react-hooks/exhaustive-deps
  const prop = inputs.prop; const recordSurplus = demo ? null : inputs.recordSurplus; const mortgageLabel = demo ? 'Mortgage' : inputs.mortgageLabel;
  const loan: Loan | null = demo ? DEMO.loan : inputs.loan; const ctx: IncomeContext = demo ? DEMO.ctx : inputs.ctx;
  const forMortgage = (s: Strategy) => !s.targetDebt || s.targetDebt === mortgageLabel;
  const mortgageStrategies = strategies.filter(forMortgage);
  const base = useMemo(() => (loan ? project(loan) : null), [loan]);
  const results = useMemo(() => (loan && base ? scenarios.map((sc) => runScenario(loan, sc, mortgageStrategies, ctx, base)) : []), [loan, base, scenarios, strategies, JSON.stringify(ctx), mortgageLabel]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = results.filter((r) => !r.scenario.archived);
  const byRole = (role: ScenarioRole) => live.find((r) => r.scenario.role === role);
  const dupes = countedStrategies(mortgageStrategies).duplicates;
  const eq = demo ? { value: DEMO.appraisedValue, mortgage: DEMO.loan.balance, equity: DEMO.appraisedValue - DEMO.loan.balance, ltv: (DEMO.loan.balance / DEMO.appraisedValue) * 100 } : prop ? equity(prop) : null;

  const noLoan = (<Section title="No mortgage on record yet"><p className="text-sm text-muted-foreground">Add your home and its loan in <Link className="underline" to="/real-estate/overview">Real Estate &amp; Home Equity</Link> and it will appear here. Or <button type="button" className="underline" onClick={() => setParam('demo', '1')}>open the demonstration</button> to see how the tools work.</p></Section>);

  const p2: P2Props = { demo, loan, mortgageLabel, pending: !demo && prop?.status === 'Pending Closing', strategies, mortgageStrategies, setStrategies: setStrategies as P2Props['setStrategies'], ctx, results, re, prof, plan: planning, setPlan: setPlanning, noLoan, search: params.toString() };
  const p3: P3Props = { ...p2, tracking, setTracking, prop: demo ? null : prop, setRe: (fn) => reSheet.setValue((r) => fn({ ...EMPTY_STATE, ...r })), setProf: (fn) => profSheet.setValue((q) => fn({ ...EMPTY_PROFILE, ...q })), user: user?.email ?? 'Household member' };
  const p4: P4Props = { ...p3, intel, setIntel };
  const p5: MsProps = { ...p3, ms, setMs };
  const reviewsDue = loan ? reviewSchedule(intel.reviews ?? {}, new Date().toISOString().slice(0, 10), { off: intel.reviewsOff, loanRatePct: loan.ratePct, offeredRatePct: intel.refi?.refiRatePct ?? null }).filter((r) => r.isDue).length : 0;
  const conflicts = useMemo(() => detectConflicts(conflictInput(p2)).conflicts, [loan, strategies, JSON.stringify(ctx), profSheet.value, reSheet.value, demo]); // eslint-disable-line react-hooks/exhaustive-deps

  const body = (() => {
    if (loading) return <p className="text-sm text-muted-foreground">Loading your records…</p>;
    switch (tab) {
      case 'dashboard': {
        if (!loan || !base) return noLoan;
        const official = byRole('Official'); const main = official?.result ?? base; const progress = discoveryProgress(prof);
        const shown = [byRole('Official'), byRole('Stretch'), byRole('Contingency')].filter(Boolean) as typeof live;
        const maps = shown.map((r) => new Map(annualSummary(r.result.rows).map((y) => [y.year, y.balance])));
        const lineData = annualSummary(base.rows).map((y) => ({ year: y.year, base: y.balance, ...Object.fromEntries(maps.map((m, i) => [`s${i}`, m.get(y.year) ?? 0])) }));
        return (<div className="space-y-4">
          {!demo && prop?.status === 'Pending Closing' && <p className="rounded-md border border-border/50 bg-muted/40 px-3 py-2 text-sm">This home is <strong>Pending Closing</strong>. Everything here is a projection from the planned loan and is not part of your actual net worth until closing is confirmed.</p>}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Kpi label={demo || prop?.status !== 'Pending Closing' ? 'Current mortgage' : 'Planned mortgage'} value={usd(eq?.mortgage ?? loan.balance, 2)} sub={`${loan.ratePct}% · payment ${usd(base.payment, 2)}`} />
            <Kpi label="Home value" value={usd(eq?.value)} sub={demo ? 'Appraised value in the example' : prop?.valueVerified ? 'Verified value' : 'Estimate'} />
            <Kpi label="Home equity" value={usd(eq?.equity, 2)} sub={eq?.ltv != null ? `Loan-to-value ${eq.ltv.toFixed(1)}%` : undefined} />
            <Kpi label="Projected payoff" value={monthLabel(main.payoffMonth)} sub={official ? `Official plan: ${official.scenario.name}` : 'Standard schedule — no official plan chosen'} />
            <Kpi label="Projected interest savings" value={usd(official?.interestSaved ?? 0)} sub={official ? `${yearsText(official.monthsSaved)} sooner` : 'Choose an official plan in Scenario Lab'} />
          </div>
          {conflicts.length > 0 && <p className="flex items-start gap-2 rounded-md border border-prism-amber/40 bg-prism-amber/10 px-3 py-2 text-sm"><AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" /><span>The funding check found {conflicts.length} {conflicts.length === 1 ? 'item' : 'items'} to review before relying on these projections. <Link className="underline" to={{ pathname: '/financial-freedom/check', search: params.toString() }}>Open Plan Check</Link></span></p>}
          {(ms.milestones ?? []).length > 0 && <p className="rounded-md border border-border/50 bg-muted/40 px-3 py-2 text-sm">{ms.milestones.length} future {ms.milestones.length === 1 ? 'milestone is' : 'milestones are'} being tracked. <Link className="underline" to={{ pathname: '/financial-freedom/outlook', search: params.toString() }}>Open Freedom Outlook</Link></p>}
          {reviewsDue > 0 && <p className="rounded-md border border-border/50 bg-muted/40 px-3 py-2 text-sm">{reviewsDue} review {reviewsDue === 1 ? 'reminder is' : 'reminders are'} due. <Link className="underline" to={{ pathname: '/financial-freedom/readiness', search: params.toString() }}>Open Readiness Score</Link></p>}
          {!demo && <Section title="Financial Discovery" intro="Your answers set the income, raise and surplus figures used in every projection." action={<Button asChild size="sm" variant="outline"><Link to="/financial-freedom/discovery">{progress.done === progress.total ? 'Review answers' : progress.done ? 'Continue' : 'Start'}</Link></Button>}>
            <div className="flex items-center gap-3"><Progress value={progress.pct} className="h-2" aria-label="Discovery progress" /><span className="text-xs text-muted-foreground shrink-0">{progress.done} of {progress.total} steps</span></div></Section>}
          <Section title="Mortgage payoff comparison" intro={shown.length ? 'Remaining balance at each year end for the standard schedule and your chosen plans.' : 'Standard schedule. Mark scenarios as Official, Stretch or Contingency in Scenario Lab to compare them here.'}>
            <div className="h-72"><ResponsiveContainer width="100%" height="100%"><LineChart data={lineData}><CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} /><XAxis dataKey="year" fontSize={11} /><YAxis tickFormatter={k} fontSize={11} width={48} /><Tooltip formatter={(v: number) => usd(v)} /><Legend />
              <Line isAnimationActive={false} type="monotone" dataKey="base" name="Standard schedule" stroke={COLORS[0]} dot={false} strokeWidth={2} />
              {shown.map((r, i) => <Line key={r.scenario.id} isAnimationActive={false} type="monotone" dataKey={`s${i}`} name={`${r.scenario.role}: ${r.scenario.name}`} stroke={COLORS[i + 1]} dot={false} strokeWidth={2} />)}
            </LineChart></ResponsiveContainer></div>
          </Section>
          <Section title="Principal versus interest" intro={`Where each year's payments go${official ? ` under ${official.scenario.name}` : ' on the standard schedule'}. Escrow and insurance are not included.`}>
            <div className="h-72"><ResponsiveContainer width="100%" height="100%"><BarChart data={annualSummary(main.rows)}><CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} /><XAxis dataKey="year" fontSize={11} /><YAxis tickFormatter={k} fontSize={11} width={48} /><Tooltip formatter={(v: number) => usd(v)} /><Legend />
              <Bar isAnimationActive={false} dataKey="interest" name="Interest" stackId="a" fill={COLORS[2]} /><Bar isAnimationActive={false} dataKey="principal" name="Scheduled principal" stackId="a" fill={COLORS[1]} /><Bar isAnimationActive={false} dataKey="extra" name="Extra principal" stackId="a" fill={COLORS[3]} />
            </BarChart></ResponsiveContainer></div>
          </Section>
          <ResultsTable rows={live} baseInterest={base.totalInterest} />
          <p className="text-xs text-muted-foreground">Projections are scheduled monthly estimates, not guarantees. Extra principal never replaces a required monthly payment, and future raises and refunds are not cash until received.</p>
        </div>);
      }
      case 'discovery': {
        if (demo) return <Section title="Financial Discovery"><p className="text-sm text-muted-foreground">The demonstration uses fixed example answers. <button type="button" className="underline" onClick={() => setParam('demo', null)}>Leave the demonstration</button> to answer for your own household.</p></Section>;
        const step = DISCOVERY_STEPS.some(([key]) => key === params.get('step')) ? params.get('step')! : discoveryProgress(prof).next ?? 'income';
        const patch = (part: keyof DiscoveryProfile, key: string, v: any) => profSheet.setValue((p) => ({ ...EMPTY_PROFILE, ...p, [part]: { ...((p as any)?.[part] ?? {}), [key]: v } }));
        const mark = (kind: 'confirmed' | 'skipped') => { profSheet.setValue((p) => ({ ...EMPTY_PROFILE, ...p, confirmed: { ...p?.confirmed, [step]: kind === 'confirmed' }, skipped: { ...p?.skipped, [step]: kind === 'skipped' } })); const i = DISCOVERY_STEPS.findIndex(([key]) => key === step); if (DISCOVERY_STEPS[i + 1]) setParam('step', DISCOVERY_STEPS[i + 1][0]); toast.success(kind === 'confirmed' ? 'Step confirmed' : 'Skipped for now'); };
        const refundRule = re.rules.find((r) => /refund/i.test(r.source ?? '')); const raiseRule = re.rules.find((r) => /salary|raise/i.test(r.source ?? ''));
        const content = (() => {
          if (step === 'income') return (<>
            <OnRecord items={[re.budget.netIncome != null && `take-home ${usd(re.budget.netIncome, 2)} a month`, re.budget.raisePct != null && `${re.budget.raisePct}% raise each July`, recordSurplus != null && `budget surplus ${usd(recordSurplus, 2)} a month from ${monthLabel(loan?.start)}`, raiseRule?.mortgagePct != null && `saved rule: ${raiseRule.mortgagePct}% of raises to the mortgage`]} />
            <ObjFields fields={INCOME_FIELDS} value={prof.income} onChange={(key, v) => patch('income', key, v)} />
            <div className="mt-4"><p className="text-sm font-medium mb-1">Actual take-home increases</p><p className="text-xs text-muted-foreground mb-2">Once a raise shows on your paystub, enter the real monthly increase and it replaces the estimate for that year.</p>
              <RecordTable rows={(prof.income?.actualRaises ?? []) as any} setRows={(fn) => patch('income', 'actualRaises', fn((prof.income?.actualRaises ?? []) as any))} addLabel="Add actual raise" titleKey="year" empty="No actual raises recorded." fields={[{ key: 'year', label: 'Year', type: 'number' }, { key: 'amount', label: 'Monthly take-home increase', type: 'number' }]} /></div>
          </>);
          if (step === 'refunds') { const planned = refundStrategy(prof.refundYears ?? [], n0(prof.refunds?.refundMonth) || 4, n0(prof.refunds?.pctToDebt)); return (<>
            <OnRecord items={[refundRule?.annualEstimate != null && `planning estimate ${usd(refundRule.annualEstimate)} a year`, refundRule?.mortgagePct != null && `saved rule: ${refundRule.mortgagePct}% of refunds to the mortgage`]} />
            <p className="text-xs text-muted-foreground mb-3">Past refunds are a starting point you can edit, not a prediction.</p>
            <ObjFields fields={REFUND_FIELDS} value={prof.refunds} onChange={(key, v) => patch('refunds', key, v)} />
            <div className="mt-4"><p className="text-sm font-medium mb-2">Year-by-year estimates</p>
              <RecordTable rows={(prof.refundYears ?? []) as any} setRows={(fn) => profSheet.setValue((p) => ({ ...EMPTY_PROFILE, ...p, refundYears: fn((p?.refundYears ?? []) as any) as any }))} addLabel="Add year" titleKey="year" empty="No yearly estimates yet." fields={[{ key: 'year', label: 'Year', type: 'number' }, { key: 'amount', label: 'Expected refund', type: 'number' }, { key: 'toMortgage', label: 'Apply to mortgage principal?', type: 'bool', hint: 'Unknown counts as yes' }, { key: 'otherGoal', label: 'Other goal it funds' }]} />
              <Button className="mt-3" size="sm" variant="outline" disabled={!planned} onClick={() => { stratSheet.setValue((list) => [...(list ?? []).filter((s) => s.id !== 'discovery-refunds'), { ...planned!, id: 'discovery-refunds', targetDebt: mortgageLabel }]); toast.success('Refund payments added to Payment Strategies'); }}>Add these refunds to Payment Strategies</Button>
              <p className="text-[11px] text-muted-foreground mt-1">Adds one entry with a dated payment for each mortgage year, replacing the one added before, so a refund is never counted twice.</p></div>
          </>); }
          if (step === 'mortgage') return (<>
            {prop ? <div className="mb-3 space-y-2"><p className="text-sm">From your home record — <Link className="underline" to="/real-estate/overview">edit it in Real Estate &amp; Home Equity</Link>:</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><Kpi label={prop.name || 'Home'} value={usd(prop.purchasePrice)} sub={`Purchase price · ${prop.status}`} /><Kpi label={`${prop.loanType ?? 'Loan'} · ${prop.rateType ?? 'rate type not recorded'}`} value={usd(prop.originalBalance, 2)} sub={`${n0(prop.rate)}% for ${n0(prop.termYears)} years`} /><Kpi label="First payment" value={monthLabel(loan?.start)} sub={base ? `Principal and interest ${usd(base.payment, 2)}` : undefined} /><Kpi label="Down payment" value={usd(prop.downPayment)} sub={`Earnest money ${usd(prop.earnestMoney)} · seller-paid ${usd(prop.sellerCredits)}`} /></div>
              <p className="text-xs text-muted-foreground">Earnest money and seller-paid costs are never treated as principal reductions.{prop.rateType === 'Variable' ? ' This loan has a variable rate; projections hold today’s rate and are estimates only.' : ''}</p></div>
              : <p className="text-sm text-muted-foreground mb-3">No home on record. Add it in <Link className="underline" to="/real-estate/overview">Real Estate &amp; Home Equity</Link> so there is one record for the loan.</p>}
            <ObjFields fields={MORTGAGE_FIELDS} value={prof.mortgage} onChange={(key, v) => patch('mortgage', key, v)} />
          </>);
          if (step === 'debts') return (<>
            <p className="text-sm mb-3">These come from your plan debts in <Link className="underline" to="/real-estate/budget">Real Estate &amp; Home Equity</Link>; your day-to-day debts stay on <Link className="underline" to="/debt-payoff">Debt Payoff</Link>. Add the details that affect strategy here.</p>
            {re.debts.length === 0 && <p className="text-sm text-muted-foreground">No plan debts recorded.</p>}
            <div className="space-y-3">{re.debts.map((d) => <div key={d.id} className="rounded-lg border border-border/50 bg-card/50 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold text-sm">{d.label}</p><span className="text-xs text-muted-foreground">{usd(d.balance)} · {d.rate != null ? `${d.rate}%` : 'rate not recorded'} · {usd(d.payment)} a month · {d.status ?? 'status not recorded'}</span></div>
              <ObjFields fields={DEBT_DETAIL_FIELDS} value={prof.debtDetails?.[d.id] ?? {}} onChange={(key, v) => profSheet.setValue((p) => ({ ...EMPTY_PROFILE, ...p, debtDetails: { ...p?.debtDetails, [d.id]: { ...p?.debtDetails?.[d.id], [key]: v } } }))} /></div>)}</div>
          </>);
          return (<><ObjFields fields={GOAL_FIELDS} value={prof.goals} onChange={(key, v) => patch('goals', key, v)} /><p className="text-xs text-muted-foreground mt-3">Your official commitment, stretch goal and contingency plan are chosen in <Link className="underline" to="/financial-freedom/scenarios">Scenario Lab</Link>.</p></>);
        })();
        return (<div className="space-y-4">
          <nav aria-label="Discovery steps" className="flex flex-wrap gap-2">{DISCOVERY_STEPS.map(([key, label], i) => <button key={key} type="button" onClick={() => setParam('step', key)} aria-current={step === key ? 'step' : undefined} className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs ${step === key ? 'border-primary bg-primary/10 text-foreground' : 'border-border/50 text-muted-foreground hover:text-foreground'}`}>{prof.confirmed?.[key] ? <CheckCircle2 className="h-3.5 w-3.5 text-prism-teal" /> : <span>{i + 1}</span>}{label}{prof.skipped?.[key] && <span className="text-[10px]">(skipped)</span>}</button>)}</nav>
          <Section title={DISCOVERY_STEPS.find(([key]) => key === step)![1]} intro="Answers save as you type. Leave anything you don't know blank.">
            {content}
            <div className="mt-4 flex flex-wrap gap-2"><Button size="sm" onClick={() => mark('confirmed')}>Confirm this step</Button><Button size="sm" variant="ghost" onClick={() => mark('skipped')}>Skip for now</Button></div>
          </Section>
        </div>);
      }
      case 'strategies': {
        const targets = [mortgageLabel, ...(demo ? [] : re.debts.map((d) => d.label))];
        const upd = (id: string, patch: Partial<Strategy>) => setStrategies((list) => (list ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)));
        const start = loan?.start ?? ''; const firstYear = (s: Strategy) => (loan ? Array.from({ length: 12 }, (_, i) => strategyAmount(s, addM(start, i), ctx, start)).reduce((a, b) => a + b, 0) : 0);
        const counted = countedStrategies(mortgageStrategies).counted; const total = counted.reduce((t, s) => t + firstYear(s), 0);
        return (<div className="space-y-4">
          <Section title="Extra payment strategies" intro="Run as many as you like at once. Each one is counted a single time, and only while it is active.">
            <div className="grid gap-3 sm:grid-cols-3"><Kpi label="Active strategies for the mortgage" value={String(counted.length)} /><Kpi label="Planned extra principal, first 12 months" value={usd(total)} sub={`About ${usd(total / 12)} a month`} /><Kpi label="Monthly surplus on record" value={usd(ctx.surplus, 2)} sub={ctx.surplus != null && total / 12 > n0(ctx.surplus) ? `Plans are ${usd(total / 12 - n0(ctx.surplus))} a month above this` : undefined} /></div>
          </Section>
          {strategies.length === 0 && <p className="text-sm text-muted-foreground">No payment strategies yet.</p>}
          {strategies.map((s) => { const dupe = dupes.find((d) => d.id === s.id); const kind = s.kind as StrategyKind | undefined; const paused = s.active === false; const has = (...ks: StrategyKind[]) => !!kind && ks.includes(kind);
            return (<div key={s.id} className={`rounded-xl border p-4 space-y-3 ${paused ? 'border-border/40 opacity-70' : 'border-border/50'} bg-card/60`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-sm">{s.name || 'New strategy'}</p>{paused && <Badge variant="outline">Paused</Badge>}{dupe && <Badge variant="outline" className="border-prism-amber/50 text-prism-amber">Looks like a duplicate — not counted</Badge>}{!forMortgage(s) && <Badge variant="outline">Not in mortgage projections</Badge>}</div>
                <div className="flex gap-1">
                  {dupe && <Button size="sm" variant="outline" onClick={() => upd(s.id, { distinct: true })}>Count separately</Button>}
                  <Button size="sm" variant="ghost" onClick={() => upd(s.id, { active: paused })}>{paused ? <Play className="h-4 w-4 mr-1" /> : <Pause className="h-4 w-4 mr-1" />}{paused ? 'Resume' : 'Pause'}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setStrategies((list) => { const i = list.findIndex((x) => x.id === s.id); const copy = { ...s, id: newId(), name: `${s.name || 'Strategy'} (copy)`, distinct: true }; return [...list.slice(0, i + 1), copy, ...list.slice(i + 1)]; })}><Copy className="h-4 w-4 mr-1" />Duplicate</Button>
                  <Button size="sm" variant="ghost" aria-label={`Delete ${s.name || 'strategy'}`} onClick={() => { if (window.confirm('Delete this payment strategy?')) { setStrategies((list) => list.filter((x) => x.id !== s.id)); setScenarios((list) => (list ?? []).map((sc) => ({ ...sc, strategyIds: sc.strategyIds.filter((id) => id !== s.id) }))); } }}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Fld label="Strategy name">{(id) => <Input id={id} value={s.name ?? ''} onChange={(e) => upd(s.id, { name: e.target.value })} />}</Fld>
                <Fld label="Payment type">{(id) => <select id={id} className={selectCls} value={kind ?? ''} onChange={(e) => upd(s.id, { kind: (e.target.value || null) as StrategyKind | null })}><option value="">Choose…</option>{(Object.keys(KIND_LABEL) as StrategyKind[]).map((key) => <option key={key} value={key}>{KIND_LABEL[key]}</option>)}</select>}</Fld>
                {!has('RAISE_SHARE', 'SURPLUS_PCT', 'CUSTOM') && <Fld label={has('ALTERNATING_ANNUAL') ? 'Amount, first year' : 'Amount'}>{(id) => <Input id={id} type="number" value={s.amount ?? ''} onChange={(e) => upd(s.id, { amount: numIn(e.target.value) })} />}</Fld>}
                {has('ALTERNATING_ANNUAL') && <Fld label="Amount, alternate year">{(id) => <Input id={id} type="number" value={s.altAmount ?? ''} onChange={(e) => upd(s.id, { altAmount: numIn(e.target.value) })} />}</Fld>}
                {has('RAISE_SHARE', 'SURPLUS_PCT') && <Fld label={has('RAISE_SHARE') ? 'Share of each raise %' : 'Share of monthly surplus %'}>{(id) => <Input id={id} type="number" value={s.pct ?? ''} onChange={(e) => upd(s.id, { pct: numIn(e.target.value) })} />}</Fld>}
                {has('QUARTERLY', 'SEMIANNUAL', 'ANNUAL', 'ALTERNATING_ANNUAL') && <Fld label="Payment months" hint="Month numbers, e.g. 3, 6, 9, 12. Blank uses the usual months.">{(id) => <Input id={id} value={Array.isArray(s.months) ? s.months.join(', ') : s.months ?? ''} onChange={(e) => upd(s.id, { months: e.target.value })} />}</Fld>}
                <Fld label="Funding source" hint="Used to stop the same money being counted twice">{(id) => <Input id={id} value={s.source ?? ''} onChange={(e) => upd(s.id, { source: e.target.value })} />}</Fld>
                <Fld label="Target debt">{(id) => <select id={id} className={selectCls} value={s.targetDebt ?? ''} onChange={(e) => upd(s.id, { targetDebt: e.target.value })}><option value="">{mortgageLabel}</option>{targets.slice(1).map((t) => <option key={t} value={t}>{t}</option>)}</select>}</Fld>
                <Fld label={has('ONE_TIME') ? 'Payment month' : 'Start month'} hint={has('ONE_TIME') ? undefined : 'Blank starts with the first loan payment'}>{(id) => <Input id={id} type="month" value={s.start ?? ''} onChange={(e) => upd(s.id, { start: e.target.value })} />}</Fld>
                {!has('ONE_TIME', 'CUSTOM') && <Fld label="End month">{(id) => <Input id={id} type="month" value={s.end ?? ''} onChange={(e) => upd(s.id, { end: e.target.value })} />}</Fld>}
                {has('MONTHLY', 'BIWEEKLY', 'QUARTERLY', 'SEMIANNUAL', 'ANNUAL', 'ALTERNATING_ANNUAL', 'DEBT_REDIRECT') && <Fld label="Yearly growth %">{(id) => <Input id={id} type="number" value={s.growthPct ?? ''} onChange={(e) => upd(s.id, { growthPct: numIn(e.target.value) })} />}</Fld>}
                {!has('ONE_TIME', 'CUSTOM') && <Fld label="Years to skip" hint="Years this money funds another goal, e.g. 2028, 2030">{(id) => <Input id={id} value={Array.isArray(s.skipYears) ? s.skipYears.join(', ') : s.skipYears ?? ''} onChange={(e) => upd(s.id, { skipYears: e.target.value })} />}</Fld>}
                <Fld label="Household contributor">{(id) => <Input id={id} value={s.contributor ?? ''} onChange={(e) => upd(s.id, { contributor: e.target.value })} />}</Fld>
                <Fld label="Status">{(id) => <select id={id} className={selectCls} value={s.status ?? 'Planned'} onChange={(e) => upd(s.id, { status: e.target.value })}>{STRATEGY_STATUSES.map((x) => <option key={x} value={x}>{x}</option>)}</select>}</Fld>
              </div>
              {has('CUSTOM') && <div className="space-y-2"><p className="text-xs font-medium">Payment dates</p>
                {(s.custom ?? []).map((c, i) => <div key={i} className="flex items-center gap-2"><Input aria-label={`Payment ${i + 1} month`} type="month" className="max-w-[11rem]" value={c.month} onChange={(e) => upd(s.id, { custom: (s.custom ?? []).map((x, j) => (j === i ? { ...x, month: e.target.value } : x)) })} /><Input aria-label={`Payment ${i + 1} amount`} type="number" className="max-w-[9rem]" value={c.amount || ''} onChange={(e) => upd(s.id, { custom: (s.custom ?? []).map((x, j) => (j === i ? { ...x, amount: +e.target.value } : x)) })} /><Button size="sm" variant="ghost" aria-label={`Remove payment ${i + 1}`} onClick={() => upd(s.id, { custom: (s.custom ?? []).filter((_, j) => j !== i) })}>×</Button></div>)}
                <Button size="sm" variant="outline" onClick={() => upd(s.id, { custom: [...(s.custom ?? []), { month: '', amount: 0 }] })}>Add payment date</Button></div>}
              {kind && loan && forMortgage(s) && <p className="text-xs text-muted-foreground">First 12 months: <span className="text-foreground tabular-nums">{usd(firstYear(s), 2)}</span>{has('BIWEEKLY') ? ' · 26 payments a year, spread evenly by month' : ''}{has('RAISE_SHARE') ? ' · projected from expected raises, not money on hand' : ''}{s.status === 'Postponed' || s.status === 'Canceled' ? ' · not counted while postponed or canceled' : ''}</p>}
            </div>); })}
          <Button variant="outline" size="sm" onClick={() => setStrategies((list) => [...(list ?? []), { id: newId(), kind: 'MONTHLY', active: true, status: 'Planned' }])}><Plus className="h-4 w-4 mr-1" />Add payment strategy</Button>
        </div>);
      }
      case 'scenarios': {
        if (!loan || !base) return noLoan;
        const showArchived = params.get('archived') === '1'; const list = results.filter((r) => showArchived || !r.scenario.archived);
        const picked = (params.get('cmp') ?? '').split(',').filter((id) => live.some((r) => r.scenario.id === id));
        const cmpIds = picked.length ? picked : live.slice(0, MAX_COMPARE).map((r) => r.scenario.id); const cmp = live.filter((r) => cmpIds.includes(r.scenario.id));
        const toggleCmp = (id: string) => { if (cmpIds.includes(id)) setParam('cmp', cmpIds.filter((x) => x !== id).join(',') || null); else if (cmpIds.length >= MAX_COMPARE) toast.error(`You can compare up to ${MAX_COMPARE} scenarios. Remove one first.`); else setParam('cmp', [...cmpIds, id].join(',')); };
        const upd = (id: string, patch: Partial<Scenario>) => setScenarios((l) => (l ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)));
        const liveIds = mortgageStrategies.filter((s) => s.active !== false).map((s) => s.id);
        const maps = cmp.map((r) => new Map(annualSummary(r.result.rows).map((y) => [y.year, y.balance])));
        const lineData = annualSummary(base.rows).map((y) => ({ year: y.year, ...Object.fromEntries(maps.map((m, i) => [`s${i}`, m.get(y.year) ?? 0])) }));
        return (<div className="space-y-4">
          <Section title="Start from a template" intro="Each template sets a payoff target. The calculator works out the extra payment needed on top of the strategies you include, and shows the gap when it is more than your surplus.">
            <div className="flex flex-wrap gap-2">{SCENARIO_TEMPLATES.map((t) => <Button key={t.key} size="sm" variant="outline" onClick={() => setScenarios((l) => [...(l ?? []), { id: newId(), name: t.label, template: t.key, targetYears: t.years, fill: 'MONTHLY', strategyIds: t.key === 'nothing' ? [] : liveIds }])}><Plus className="h-3.5 w-3.5 mr-1" />{t.label}{t.years ? ` · ${t.years} yr` : ''}</Button>)}</div>
          </Section>
          {cmp.length > 0 && <Section title={`Comparison (${cmp.length} of ${MAX_COMPARE})`} action={<Button size="sm" variant="outline" onClick={() => download('financial-freedom-scenarios.csv', [['Scenario', 'Role', 'Payoff month', 'Payments', 'Total interest', 'Interest saved', 'Months sooner', 'Extra principal first 12 months', 'Extra needed per payment', 'Monthly shortfall', 'Archived'], ...results.map((r) => [r.scenario.name, r.scenario.role ?? '', r.result.payoffMonth, r.result.months, r.result.totalInterest, r.interestSaved, r.monthsSaved, r.firstYearExtra, r.need?.amount ?? '', r.shortfall ?? '', r.scenario.archived ? 'yes' : ''])])}><Download className="h-4 w-4 mr-1" />Export all results</Button>}>
            <div className="h-64"><ResponsiveContainer width="100%" height="100%"><LineChart data={lineData}><CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} /><XAxis dataKey="year" fontSize={11} /><YAxis tickFormatter={k} fontSize={11} width={48} /><Tooltip formatter={(v: number) => usd(v)} /><Legend />
              {cmp.map((r, i) => <Line key={r.scenario.id} isAnimationActive={false} type="monotone" dataKey={`s${i}`} name={r.scenario.name} stroke={COLORS[i % COLORS.length]} dot={false} strokeWidth={2} />)}</LineChart></ResponsiveContainer></div>
            <ResultsTable rows={cmp} baseInterest={base.totalInterest} bare />
          </Section>}
          <div className="flex items-center justify-between"><h2 className="text-base font-semibold">Scenarios</h2><label className="flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={showArchived} onChange={(e) => setParam('archived', e.target.checked ? '1' : null)} />Show archived</label></div>
          {list.length === 0 && <p className="text-sm text-muted-foreground">No scenarios yet. Pick a template above.</p>}
          {list.map((r) => { const sc = r.scenario; return (<div key={sc.id} className={`rounded-xl border border-border/50 bg-card/60 p-4 space-y-3 ${sc.archived ? 'opacity-70' : ''}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-sm">{sc.name || 'Scenario'}</p>{sc.role && <Badge>{sc.role}</Badge>}{sc.archived && <Badge variant="outline">Archived</Badge>}</div>
              <div className="flex flex-wrap gap-1">
                {!sc.archived && <label className="flex items-center gap-1.5 px-2 text-xs"><input type="checkbox" checked={cmpIds.includes(sc.id)} onChange={() => toggleCmp(sc.id)} />Compare</label>}
                <Button size="sm" variant="ghost" onClick={() => download(`${(sc.name || 'scenario').replace(/[^\w-]+/g, '-').toLowerCase()}-schedule.csv`, [['Payment', 'Month', 'Opening balance', 'Interest', 'Scheduled principal', 'Extra principal', 'Ending balance', 'Cumulative interest'], ...r.result.rows.map((x) => [x.n, x.month, x.opening, x.interest, x.principal, x.extra, x.balance, x.cumInterest])])}><Download className="h-4 w-4 mr-1" />Schedule</Button>
                <Button size="sm" variant="ghost" onClick={() => setScenarios((l) => [...l, { ...sc, id: newId(), name: `${sc.name} (copy)`, role: null, archived: false }])}><Copy className="h-4 w-4 mr-1" />Duplicate</Button>
                <Button size="sm" variant="ghost" onClick={() => upd(sc.id, { archived: !sc.archived, ...(sc.archived ? {} : { role: null }) })}><Archive className="h-4 w-4 mr-1" />{sc.archived ? 'Restore' : 'Archive'}</Button>
                <Button size="sm" variant="ghost" aria-label={`Delete ${sc.name}`} onClick={() => { if (window.confirm('Delete this scenario?')) setScenarios((l) => l.filter((x) => x.id !== sc.id)); }}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Fld label="Scenario name">{(id) => <Input id={id} value={sc.name} onChange={(e) => upd(sc.id, { name: e.target.value })} />}</Fld>
              <Fld label="Pay off within (years)" hint="Blank uses only the strategies below">{(id) => <Input id={id} type="number" value={sc.targetYears ?? ''} onChange={(e) => upd(sc.id, { targetYears: numIn(e.target.value) })} />}</Fld>
              <Fld label="Make up the difference">{(id) => <select id={id} className={selectCls} value={sc.fill ?? 'MONTHLY'} onChange={(e) => upd(sc.id, { fill: e.target.value as FillMode })}><option value="MONTHLY">Every month</option><option value="QUARTERLY">Every quarter</option><option value="ANNUAL">Once a year</option></select>}</Fld>
              <Fld label="This scenario is my…">{(id) => <select id={id} className={selectCls} value={sc.role ?? ''} disabled={sc.archived} onChange={(e) => setScenarios((l) => setRole(l ?? [], sc.id, (e.target.value || null) as ScenarioRole | null))}><option value="">Not chosen</option><option value="Official">Official commitment</option><option value="Stretch">Stretch goal</option><option value="Contingency">Contingency plan</option></select>}</Fld>
            </div>
            <fieldset><legend className="text-xs font-medium mb-1">Payment strategies included</legend>
              {mortgageStrategies.length === 0 ? <p className="text-xs text-muted-foreground">None yet — add them under <Link className="underline" to={{ pathname: '/financial-freedom/strategies', search: params.toString() }}>Payment Strategies</Link>.</p> :
                <div className="flex flex-wrap gap-x-4 gap-y-1">{mortgageStrategies.map((s) => <label key={s.id} className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={sc.strategyIds.includes(s.id)} onChange={(e) => upd(sc.id, { strategyIds: e.target.checked ? [...sc.strategyIds, s.id] : sc.strategyIds.filter((x) => x !== s.id) })} />{s.name || KIND_LABEL[s.kind as StrategyKind] || 'Strategy'}{s.active === false ? ' (paused)' : ''}</label>)}</div>}
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi label="Projected payoff" value={r.result.paidOff ? monthLabel(r.result.payoffMonth) : 'Not paid off'} sub={`${r.result.months} payments · ${yearsText(r.result.months)}`} />
              <Kpi label="Interest saved" value={usd(r.interestSaved)} sub={`${yearsText(Math.max(0, r.monthsSaved))} sooner`} />
              <Kpi label="Extra principal, first 12 months" value={usd(r.firstYearExtra)} sub={`About ${usd(r.monthlyAverage)} a month`} />
              <Kpi label="Extra needed for the target" value={r.need ? usd(r.need.amount, 2) : 'No target set'} sub={r.need ? (r.need.amount === 0 ? 'Already met by your strategies' : `${sc.fill === 'QUARTERLY' ? 'each quarter' : sc.fill === 'ANNUAL' ? 'each year' : 'each month'} · ${usd(r.need.monthlyEquivalent, 2)} a month`) : undefined} />
            </div>
            {r.unreachable && <p className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm"><AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />This target cannot be reached with level payments on this schedule.</p>}
            {!!r.shortfall && r.shortfall > 0 && <p className="flex items-start gap-2 rounded-md border border-prism-amber/40 bg-prism-amber/10 px-3 py-2 text-sm"><AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" /><span>Shortfall: this plan needs about <strong>{usd(r.shortfall, 2)}</strong> a month more than the {usd(ctx.surplus, 2)} monthly surplus on record. It is shown for comparison, not as an affordable plan.</span></p>}
            {r.shortfall == null && r.firstYearExtra > 0 && <p className="text-xs text-muted-foreground">No monthly surplus is recorded, so affordability is not checked. Add it in Financial Discovery.</p>}
          </div>); })}
        </div>);
      }
      case 'targets': return <PayoffTargets {...p2} />;
      case 'audit': return <CalculationAudit {...p2} />;
      case 'timing': return <PrincipalTiming {...p2} />;
      case 'opportunity': return <OpportunityCost {...p2} />;
      case 'debts': return <DebtOptimizer {...p2} />;
      case 'check': return <PlanCheck {...p2} />;
      case 'schedules': return <Schedules {...p3} />;
      case 'calendar': return <PaymentCalendar {...p3} />;
      case 'recovery': return <CashFlowRecovery {...p3} />;
      case 'equity': return <EquityTracker {...p3} />;
      case 'household': return <HouseholdPlanning {...p3} />;
      case 'documents': return <LoanDocuments {...p3} />;
      case 'readiness': return <ReadinessScore {...p4} />;
      case 'refinance': return <RefinanceAnalyzer {...p4} />;
      case 'impact': return <WealthImpact {...p4} />;
      case 'coach': return <FinancialCoach {...p4} />;
      case 'outlook': return <FreedomOutlook {...p5} />;
      case 'milestones': return <MilestoneTracker {...p5} />;
      case 'forgiveness': return <ForgivenessTracker {...p5} />;
      case 'timeline': return <FreedomTimeline {...p5} />;
      case 'redirect': return <RedirectionScenarios {...p5} />;
      case 'after': return <AfterMortgage {...p5} />;
      default: return null;
    }
  })();

  return (
    <div className="container mx-auto p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><Compass className="h-7 w-7 text-prism-teal" /><div><h1 className="text-2xl font-bold">Financial Freedom</h1><p className="text-sm text-muted-foreground">How much to put toward your goals, when to pay it, and what it changes.</p></div></div>
        <Button size="sm" variant={demo ? 'default' : 'outline'} onClick={() => setParam('demo', demo ? null : '1')}>{demo ? 'Leave demonstration' : 'View demonstration'}</Button>
      </div>
      {demo && <p className="rounded-md border border-prism-teal/40 bg-prism-teal/10 px-3 py-2 text-sm"><strong>{DEMO.name}.</strong> Example inputs only — every result is calculated live, and changes you make here are not saved or mixed with your own records.</p>}
      <nav aria-label="Financial Freedom sections" className="space-y-1 border-b border-border/50 pb-1">
        {GROUPS.map(([group, keys]) => <div key={group} className="flex items-center gap-1 overflow-x-auto"><span className="w-16 shrink-0 text-[10px] uppercase tracking-wide text-muted-foreground">{group}</span>
          {TABS.filter(([key]) => keys.includes(key)).map(([key, label]) => <Link key={key} to={{ pathname: `/financial-freedom/${key}`, search: demo ? '?demo=1' : '' }} aria-current={tab === key ? 'page' : undefined} className={`shrink-0 rounded-md px-2.5 py-1.5 text-sm ${tab === key ? 'bg-primary/10 text-foreground font-medium' : 'text-muted-foreground hover:text-foreground'}`}>{label}</Link>)}</div>)}
      </nav>
      {body}
    </div>
  );
}

const addM = (ym: string, n: number) => { const [y, m] = ym.split('-').map(Number); const t = y * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
function OnRecord({ items }: { items: (string | false | null | undefined)[] }) {
  const list = items.filter(Boolean) as string[]; if (!list.length) return null;
  return <p className="mb-3 rounded-md border border-border/50 bg-muted/40 px-3 py-2 text-xs">Already on record: {list.join('; ')}. Blank answers below use these figures; type a new value to replace one.</p>;
}
function ResultsTable({ rows, baseInterest, bare }: { rows: ReturnType<typeof runScenario>[]; baseInterest: number; bare?: boolean }) {
  const table = rows.length === 0 ? <p className="text-sm text-muted-foreground">No scenarios yet. Build them in <Link className="underline" to="/financial-freedom/scenarios">Scenario Lab</Link>.</p> : (
    <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1 pr-3">Scenario</th><th className="py-1 pr-3">Payoff</th><th className="py-1 pr-3 text-right">Total interest</th><th className="py-1 pr-3 text-right">Interest saved</th><th className="py-1 pr-3 text-right">Extra, first 12 months</th><th className="py-1 text-right">Monthly shortfall</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.scenario.id} className="border-t border-border/40"><td className="py-1.5 pr-3">{r.scenario.name}{r.scenario.role && <Badge variant="outline" className="ml-2">{r.scenario.role}</Badge>}</td><td className="py-1.5 pr-3">{r.result.paidOff ? monthLabel(r.result.payoffMonth) : 'Not paid off'}</td><td className="py-1.5 pr-3 text-right tabular-nums">{usd(r.result.totalInterest)}</td><td className="py-1.5 pr-3 text-right tabular-nums">{usd(r.interestSaved)}</td><td className="py-1.5 pr-3 text-right tabular-nums">{usd(r.firstYearExtra)}</td><td className="py-1.5 text-right tabular-nums">{r.shortfall == null ? 'Not checked' : r.shortfall > 0 ? usd(r.shortfall) : 'None'}</td></tr>)}</tbody></table>
      <p className="text-[11px] text-muted-foreground mt-2">Standard schedule interest: {usd(baseInterest)}.</p></div>);
  return bare ? <div className="mt-3">{table}</div> : <Section title="Your scenarios">{table}</Section>;
}
