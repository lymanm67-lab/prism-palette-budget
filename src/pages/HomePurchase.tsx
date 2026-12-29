import { useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Home, AlertTriangle, CheckCircle2, HelpCircle, XCircle, Printer, Search, Loader2 } from 'lucide-react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { toggleCompare, comparedIds, existingCompareIds, MAX_COMPARE } from '@/lib/homePurchase/compareSelection';
import { applyPropertyAutofill } from '@/lib/homePurchase/propertyAutofill';
import { ResponsiveContainer, ScatterChart, Scatter, XAxis, YAxis, Tooltip, CartesianGrid, LineChart, Line, BarChart, Bar, ReferenceLine } from 'recharts';
import { useHpcSheet } from '@/hooks/use-hpc';
import { DEFAULT_GUARDRAILS, DEFAULT_CRITERIA, DEFAULT_COSTS, PIPELINE, REJECT_REASONS, CLOSING_STEPS, EDUCATION_SESSIONS, type Guardrails, type Criterion } from '@/lib/homePurchase/defaults';
import { calcMortgage, monthlyPI, amortization, maxAffordablePrice, paymentBand, SCORE_CATEGORIES, scoreProperty, interpretScore, evaluateGates, decide, maxOffer, compStats, cashToClose, costAmount, closingEstimate, buydownBreakEven, known, type ClosingEstimate, type CostItem, type GateStatus } from '@/lib/homePurchase/engine';
import { RecordTable, FieldInput, newId, type Field, type Row } from '@/components/home-purchase/RecordTable';
import PropertyAlerts from '@/components/home-purchase/PropertyAlerts';
import PropertyIntelligence from '@/components/home-purchase/PropertyIntelligence';
import NeighborhoodBenchmarks from '@/components/home-purchase/NeighborhoodBenchmarks';
import type { AlertListing } from '@/lib/homePurchase/propertyAlerts';
import HomeFinder from '@/components/home-purchase/HomeFinder';
import StageNav from '@/components/home-purchase/StageNav';
import ZonesMap from '@/components/home-purchase/ZonesMap';
import ComparisonCharts from '@/components/home-purchase/ComparisonCharts';
import SiteVisit, { type Visit } from '@/components/home-purchase/SiteVisit';
import ReportCenter, { type ReportHome } from '@/components/home-purchase/ReportCenter';
import { DEFAULT_ZONES, zoneFit, type Zone } from '@/lib/homePurchase/geo';
import { opportunityScore } from '@/lib/homePurchase/opportunityScore';
import { beforeTax, contractHome, contractSummary, repairIsOpen } from '@/lib/homePurchase/contract';
import { EMPTY_STATE, type Property, type REState } from '@/lib/realEstate/engine';
import { crimeComparison } from '@/lib/homePurchase/propertyIntelligence';

const usd = (n: number | null | undefined, d = 0) => (known(n) ? n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: d, minimumFractionDigits: d }) : 'Unknown');
const daysUntil = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000);


const PROPERTY_FIELDS: Field[] = [
  { key: 'address', label: 'Street address', hint: 'Include city and state for an exact match' }, { key: 'city', label: 'City, state, ZIP' }, { key: 'nickname', label: 'Nickname' },
  { key: 'county', label: 'County / township' }, { key: 'mls', label: 'MLS number' }, { key: 'listingUrl', label: 'Listing URL' },
  { key: 'status', label: 'Pipeline status', type: 'select', options: PIPELINE }, { key: 'rejectReason', label: 'Rejection reason', type: 'select', options: REJECT_REASONS },
  { key: 'askingPrice', label: 'Current asking price', type: 'number' }, { key: 'originalPrice', label: 'Original asking price', type: 'number' },
  { key: 'offerPrice', label: 'Planned / negotiated price', type: 'number' }, { key: 'sellerPurchasePrice', label: 'Reported seller purchase price', type: 'number' },
  { key: 'daysOnMarket', label: 'Days on market', type: 'number' }, { key: 'yearBuilt', label: 'Year built', type: 'number' },
  { key: 'style', label: 'Style', type: 'select', options: ['Ranch', 'Split-level', 'Bi-level', 'Two-story', 'Cape Cod', 'Other'] },
  { key: 'beds', label: 'Bedrooms', type: 'number' }, { key: 'baths', label: 'Full baths', type: 'number' }, { key: 'halfBaths', label: 'Half baths', type: 'number' },
  { key: 'sqft', label: 'Total living area (sq ft)', type: 'number' }, { key: 'basementSqft', label: 'Finished basement (sq ft)', type: 'number' },
  { key: 'lotAcres', label: 'Lot (acres)', type: 'number' }, { key: 'coveredParking', label: 'Covered parking (garage + carport)', type: 'number' },
  { key: 'basement', label: 'Basement type', type: 'select', options: ['Full', 'Partial', 'Crawl', 'Slab', 'Walk-out'] },
  { key: 'roofAge', label: 'Roof age (yrs)', type: 'number' }, { key: 'hvacAge', label: 'HVAC age (yrs)', type: 'number' },
  { key: 'annualTax', label: 'Annual property taxes', type: 'number' }, { key: 'hoa', label: 'HOA $/mo', type: 'number' },
  { key: 'insuranceMonthly', label: 'Insurance $/mo (quote)', type: 'number' }, { key: 'floodZone', label: 'Flood zone' },
  { key: 'sewer', label: 'Sewer / septic', type: 'select', options: ['Public sewer', 'Septic'] }, { key: 'zoning', label: 'Zoning' },
  { key: 'yardUsable', label: 'Substantial usable yard?', type: 'bool' }, { key: 'conditionOk', label: 'Structure & mechanicals acceptable?', type: 'bool', hint: 'Answer after inspection' },
  { key: 'titleOk', label: 'Title & insurance acceptable?', type: 'bool' }, { key: 'expansionOk', label: 'Expansion feasible?', type: 'bool' },
  { key: 'estValue', label: 'Estimated market value', type: 'number', hint: 'From Valuation and Comps' },
  { key: 'officePotential', label: 'Office / studio potential', type: 'bool' }, { key: 'verifiedOn', label: 'Last verified', type: 'date' },
  { key: 'notes', label: 'Personal notes', type: 'textarea' },
];

function GateIcon({ s }: { s: GateStatus }) {
  if (s === 'PASS') return <CheckCircle2 className="h-4 w-4 text-emerald-500" />;
  if (s === 'FAIL') return <XCircle className="h-4 w-4 text-red-500" />;
  return <HelpCircle className="h-4 w-4 text-amber-500" />;
}
const verdictClass = (v: string) => (v === 'GO' ? 'bg-emerald-600' : v === 'HOLD' ? 'bg-amber-500' : 'bg-red-600');

function Section({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <Card className="border-border/50 bg-card/70 backdrop-blur">
      <CardHeader className="pb-2"><CardTitle className="text-lg">{title}</CardTitle>{intro && <p className="text-sm text-muted-foreground">{intro}</p>}</CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="rounded-lg border border-border/50 bg-card/50 p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p><p className="text-lg font-bold">{value}</p>{sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}</div>;
}

export default function HomePurchase() {
  const { section = 'command' } = useParams();
  const g = useHpcSheet<Guardrails>('guardrails', DEFAULT_GUARDRAILS);
  const crit = useHpcSheet<Criterion[]>('criteria', DEFAULT_CRITERIA);
  const weights = useHpcSheet<Record<string, number>>('weights', Object.fromEntries(SCORE_CATEGORIES.map((c) => [c.key, c.weight])));
  const props = useHpcSheet<Row[]>('properties', []);
  const neighborhoods = useHpcSheet<Row[]>('neighborhoods', []);
  const comps = useHpcSheet<Row[]>('comps', []);
  const offers = useHpcSheet<Row>('offer', { id: 'offer' });
  const ladder = useHpcSheet<Row[]>('negotiation', []);
  const inspections = useHpcSheet<Row[]>('inspections', []);
  const costs = useHpcSheet<Row[]>('costs', DEFAULT_COSTS.map((c) => ({ id: newId(), ...c })));
  const cashQuote = useHpcSheet<ClosingEstimate | null>('cashEstimate', null);
  const lenders = useHpcSheet<Row[]>('lenders', [{ id: newId(), name: 'Neighbors Bank', program: 'FHA 30-yr fixed', rate: 7, notes: 'Preapproval $215,000 (12/4/2026). Not final approval; rate not locked.' }]);
  const expansion = useHpcSheet<Row[]>('expansion', []);
  const education = useHpcSheet<Record<string, { done: boolean; notes: string }>>('education', {});
  const closing = useHpcSheet<Row[]>('closing', CLOSING_STEPS.map((name) => ({ id: newId(), name, due: '', done: false })));
  const docs = useHpcSheet<Row[]>('documents', []);
  const post = useHpcSheet<Row[]>('post', []);
  const zones = useHpcSheet<Zone[]>('zones', DEFAULT_ZONES);
  const visits = useHpcSheet<Record<string, Visit>>('siteVisits', {});
  // The home under contract comes from Real Estate; Home Purchase never keeps a second copy of the loan.
  const realEstate = useHpcSheet<REState>('realEstate', EMPTY_STATE);
  const contract = contractHome(realEstate.value?.properties);
  const [selected, setSelected] = useState<string | null>(null);
  const comparison = useHpcSheet<string[]>('comparison', []);
  // Old saved selections may contain deleted homes; they must not consume slots.
  const compareSel = props.loading ? comparison.value : existingCompareIds(comparison.value, props.value.map((p) => p.id));
  const setCompareSel = comparison.setValue;
  const [compareMsg, setCompareMsg] = useState('');
  const onToggleCompare = (id: string) => { const r = toggleCompare(compareSel, id); setCompareSel(r.ids); setCompareMsg(r.limited ? `You can compare up to ${MAX_COMPARE} properties. Remove one first.` : ''); };
  const [lookups, setLookups] = useState<Record<string, { busy: boolean; message: string }>>({});
  const lookupRequests = useRef(new Map<string, string>());

  const G = g.value;
  const maxPrice = Number(crit.value.find((c) => c.key === 'maxPrice')?.value) || 199999;
  const expansionRequired = !!crit.value.find((c) => c.key === 'expansion' && c.enabled);
  const costSummary = useMemo(() => cashToClose(costs.value.map((c) => c as unknown as CostItem), G.fundCurrent ?? 0), [costs.value, G.fundCurrent]);

  const quotedCash = cashQuote.value ? closingEstimate(cashQuote.value).cash : null;
  const deal = contract ? contractSummary(contract, { ceiling: G.ceilingMortgage, grossMonthly: G.grossMonthly, otherMonthlyDebt: G.otherMonthlyDebt, cashToClose: quotedCash, cashAvailable: G.fundCurrent,
    openRepairs: inspections.value.filter(repairIsOpen).length, rateLocked: lenders.value.some((l) => l.name === contract.lender && known(l.lockDays)) }) : null;
  const isContract = (p: Row) => !!contract && p.realEstateId === contract.id;
  const analyze = (p: Row) => {
    const price = known(p.offerPrice) ? p.offerPrice : known(p.askingPrice) ? p.askingPrice : null;
    const planned = known(price) ? calcMortgage({ price, downPct: G.downPct, ratePct: G.quotedRate, termYears: G.termYears, upfrontMiPct: G.upfrontMiPct, annualMiPct: G.annualMiPct,
      annualTax: known(p.annualTax) ? p.annualTax : price * G.taxRatePct / 100, monthlyInsurance: known(p.insuranceMonthly) ? p.insuranceMonthly : G.monthlyInsurance,
      monthlyHoa: p.hoa ?? 0, grossMonthlyIncome: G.grossMonthly, otherMonthlyDebt: G.otherMonthlyDebt, ceiling: G.ceilingMortgage }) : null;
    const m = planned && deal && isContract(p) ? { ...planned, housing: deal.payment, } : planned;
    const capPayment = m ? (isContract(p) && deal ? deal.cappedPayment : beforeTax(m.housing, m.tax)) : null; // ceiling excludes property tax
    const estCash = isContract(p) && known(quotedCash) ? quotedCash : m ? m.down + (known(price) ? price * 0.03 : 0) : null; // planning estimate: down + ~3% closing costs
    const gates = evaluateGates({ price, maxPrice, payment: capPayment, ceiling: G.ceilingMortgage, coveredParking: p.coveredParking, yardUsable: p.yardUsable ?? null,
      conditionOk: p.conditionOk ?? null, estimatedValue: p.estValue, cashToClose: estCash, availableCash: G.fundCurrent, emergencyTarget: G.emergencyTarget,
      titleInsuranceOk: p.titleOk ?? null, expansionRequired, expansionOk: p.expansionOk ?? null });
    const sc = scoreProperty(p.scores ?? {}, weights.value);
    return { price, m, capPayment, gates, sc, estCash, verdict: decide(gates, sc.score, G.scoreThreshold) };
  };
  const active = props.value.filter((p) => !['Rejected', 'Archived'].includes(p.status));
  const analyses = active.map((p) => ({ p, a: analyze(p) }));
  const compareIds = comparedIds(compareSel, analyses.map(({ p }) => p.id));
  const current = props.value.find((p) => p.id === selected) ?? props.value[0];
  const opportunityOf = (p: Row) => {
    const f = zoneFit(p, zones.value); const a = analyze(p);
    const crime = p.intelligence?.crime?.[0] && p.intelligence?.crime?.[1] ? crimeComparison(p.intelligence.crime[0], p.intelligence.crime[1]) : null;
    return { fit: f, ...opportunityScore({ insideZone: f.inside, milesFromCenter: f.miles, zoneRadius: f.zone?.radiusMiles ?? null, price: a.price, maxPrice,
      originalPrice: known(p.originalPrice) ? p.originalPrice : null, daysOnMarket: known(p.daysOnMarket) ? p.daysOnMarket : null,
      floodScore: typeof p.intelligence?.climate?.flood === 'number' ? p.intelligence.climate.flood : null, safetyIndex: typeof (crime as any)?.index === 'number' ? (crime as any).index : null }) };
  };
  const reportHome = (p: Row): ReportHome => { const a = analyze(p); const o = opportunityOf(p); return { ...p, name: p.nickname || p.address || 'Unnamed', verdict: a.verdict, score: a.sc.score ?? a.sc.preliminary, payment: a.m?.housing ?? null, zone: o.fit.zone?.name ?? null, opportunity: o.score }; };
  const setProps = props.setValue as (fn: (r: Row[]) => Row[]) => void;
  const lookupProperty = async (property: Row, retry = false) => {
    const address = [property.address, property.city].filter(Boolean).join(', ').trim();
    if (address.length < 5 || !/\d/.test(address)) return;
    if (lookupRequests.current.get(property.id) === address && !retry) return;
    if (lookups[property.id]?.busy) return;
    lookupRequests.current.set(property.id, address);
    setLookups((old) => ({ ...old, [property.id]: { busy: true, message: 'Finding public property details…' } }));
    try {
      const { data, error } = await supabase.functions.invoke('home-property-intelligence', { body: { address } });
      if (error) {
        const text = error instanceof FunctionsHttpError ? await error.context.text() : error.message;
        let message = text;
        try { message = JSON.parse(text).error || text; } catch { /* plain error */ }
        throw new Error(message);
      }
      if (!data?.intelligence) throw new Error(data?.error || 'No matching public details found.');
      setProps((rows) => rows.map((row) => {
        // Ignore late responses if this address changed or the property was removed.
        if (row.id !== property.id || row.address !== property.address || row.city !== property.city) return row;
        return { ...row, ...applyPropertyAutofill(row, data.property ?? {}, data.intelligence), id: row.id };
      }));
      setLookups((old) => ({ ...old, [property.id]: { busy: false, message: 'Public details filled. Missing facts remain Unknown; review the source before relying on them.' } }));
    } catch (error) {
      lookupRequests.current.delete(property.id);
      setLookups((old) => ({ ...old, [property.id]: { busy: false, message: error instanceof Error ? error.message : 'Property lookup failed. Your entries are unchanged.' } }));
    }
  };
  const addAlertToTracker = (listing: AlertListing) => {
    const duplicate = props.value.some((property) =>
      (listing.url && property.listingUrl === listing.url) ||
      (listing.address && String(property.address ?? '').toLowerCase() === listing.address.toLowerCase()));
    if (duplicate) return false;
    setProps((rows) => [...rows, {
      id: newId(), nickname: listing.address, address: listing.address, listingUrl: listing.url,
      status: 'Discovered', askingPrice: listing.price, beds: listing.beds ?? null, baths: listing.baths ?? null,
      sqft: listing.sqft ?? null, coveredParking: listing.coveredParking ?? null, lotAcres: listing.lotAcres ?? null,
      style: listing.style ?? null, notes: `Added from ${listing.sources.join(' + ')}. Verify all listing details before making a decision.`,
    }]);
    return true;
  };
  const fm = { downPct: G.downPct, ratePct: G.quotedRate, termYears: G.termYears, upfrontMiPct: G.upfrontMiPct, annualMiPct: G.annualMiPct, monthlyInsurance: G.monthlyInsurance };
  // The ceiling covers loan and insurance, not property tax, so tax is left out of these searches.
  const maxAtCeiling = maxAffordablePrice({ ...fm, taxRatePct: 0 }, G.ceilingMortgage);
  const maxAtPreferred = maxAffordablePrice({ ...fm, taxRatePct: 0 }, G.preferredMortgage);
  const fundPct = known(G.fundCurrent) ? Math.min(100, (G.fundCurrent / G.fundPreferred) * 100) : 0;

  const PropertyPicker = () => props.value.length === 0 ? <p className="text-sm text-muted-foreground">Add a property in the <Link className="underline" to="/home-purchase/tracker">Property Tracker</Link> first.</p> : (
    <div className="flex flex-wrap items-center gap-2 mb-3"><Label className="text-xs">Property</Label>
      <select className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={current?.id} onChange={(e) => setSelected(e.target.value)}>
        {props.value.map((p) => <option key={p.id} value={p.id}>{p.nickname || p.address || 'Unnamed property'}</option>)}
      </select></div>
  );

  const frac = (n: number, d: number) => (d ? (n / d) * 100 : 0);
  const stageProgress = {
    prepare: frac(EDUCATION_SESSIONS.filter((x) => education.value[x.title]?.done).length + (G.preapproval ? 1 : 0) + (lenders.value.length >= 3 ? 1 : 0), EDUCATION_SESSIONS.length + 2),
    find: deal ? 100 : frac((props.value.length ? 1 : 0) + (compareIds.length >= 2 ? 1 : 0) + (props.value.some((p) => known(p.lat)) ? 1 : 0), 3),
    evaluate: frac(analyses.filter((x) => x.a.sc.score !== null).length, analyses.length),
    buy: frac(closing.value.filter((c) => c.done).length, closing.value.length),
  };
  const doNext = deal && closing.value.some((c) => !c.done) ? { text: 'finish your closing checklist', to: '/home-purchase/closing' } : !props.value.length ? { text: 'add your first home', to: '/home-purchase/tracker' }
    : compareIds.length < 2 ? { text: 'compare two or more homes', to: '/home-purchase/comparison' }
    : !analyses.some((x) => x.a.sc.score !== null) ? { text: 'score your top home', to: '/home-purchase/scorecard' } : { text: 'plan your offer', to: '/home-purchase/offer' };

  const body = (() => {
    switch (section) {
      case 'command': {
        const scored = analyses.map((x) => x.a.sc.score ?? x.a.sc.preliminary).filter(known);
        const qualifying = analyses.filter((x) => x.a.verdict !== 'WALK AWAY');
        const narrative = [
          `You pay ${usd(G.rent)} rent today. Your preferred mortgage is ${usd(G.preferredMortgage)} and your hard ceiling is ${usd(G.ceilingMortgage)} a month.`,
          `At a ${G.quotedRate}% quoted rate (estimate — not locked) with ${G.downPct}% down, that ceiling supports a price of about ${usd(maxAtCeiling)}; your preferred payment supports about ${usd(maxAtPreferred)}.`,
          known(G.fundCurrent) ? `Your purchasing fund is ${usd(G.fundCurrent)}, ${fundPct.toFixed(0)}% of the ${usd(G.fundPreferred)} goal.` : `Your current purchasing fund balance hasn't been entered yet, so cash-to-close checks show Unknown.`,
          `Preapproval (${usd(G.preapproval)}, ${G.lender}) expires in ${daysUntil(G.preapprovalExpires)} days; target closing is in ${daysUntil(G.targetClosing)} days. Preapproval is not final approval.`,
          contract && deal ? `${contract.name || contract.address} is under contract at ${usd(contract.purchasePrice)}. The loan and insurance come to ${usd(deal.cappedPayment, 2)} a month, ${deal.overCeiling > 0 ? `${usd(deal.overCeiling, 2)} above` : 'within'} your ${usd(G.ceilingMortgage)} ceiling. Property tax brings the full payment to ${usd(deal.payment, 2)}.` : props.value.length ? `${qualifying.length} of ${active.length} active properties have no failed must-have gate.` : 'No properties tracked yet — add your first one in the Property Tracker.',
          G.qualifyingScore < G.targetScore ? `Your qualifying mortgage score is ${G.qualifyingScore}; reaching ${G.targetScore} would improve pricing.` : 'Your qualifying score meets your target.',
        ];
        const rateLine = [4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9].map((r) => ({ rate: r, price: maxAffordablePrice({ ...fm, ratePct: r, taxRatePct: 0 }, G.ceilingMortgage) }));
        const attention: [string, string][] = !deal ? [] : [
          ...(deal.overCeiling > 0 ? [[`Loan and insurance are ${usd(deal.overCeiling, 2)} a month above your ${usd(G.ceilingMortgage)} ceiling`, 'guardrails'] as [string, string]] : []),
          ...(deal.cashGap === null ? [['Enter the cash you have available to check it covers closing', 'guardrails'] as [string, string]] : deal.cashGap > 0 ? [[`You are ${usd(deal.cashGap, 2)} short of the cash to close`, 'cash'] as [string, string]] : []),
          ...(deal.openRepairs ? [[`${deal.openRepairs} appraisal or inspection item(s) still open`, 'inspections'] as [string, string]] : []),
          ...(!deal.rateLocked ? [['No rate lock is recorded with your lender', 'lenders'] as [string, string]] : []),
        ];
        return (<div className="space-y-4">
          {contract && deal && <Section title={`Under contract: ${contract.address || contract.name}`} intro={contract.closingDate ? `Target closing ${new Date(`${contract.closingDate}T12:00:00`).toLocaleDateString('en-US', { dateStyle: 'long' })}. Loan details come from Real Estate.` : 'Loan details come from Real Estate.'}>
            <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
              <Kpi label="Contract price" value={usd(contract.purchasePrice)} sub={`Appraised ${usd(contract.marketValue)}`} /><Kpi label="Loan" value={usd(contract.originalBalance)} sub={`${contract.loanType ?? ''} ${contract.rate}% · ${contract.termYears} years`} />
              <Kpi label="Full monthly payment" value={usd(deal.payment, 2)} sub={`${usd(deal.cappedPayment, 2)} before property tax · ceiling ${usd(G.ceilingMortgage)}`} /><Kpi label="Est. cash to close" value={usd(quotedCash, 2)} sub="From Cash-to-Close" />
            </div>
            {attention.length > 0 && <div className="mt-4"><p className="text-sm font-semibold">Before you close</p><ul className="mt-1 space-y-1">{attention.map(([t, to]) => <li key={t} className="flex items-start gap-2 text-sm"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" /><Link className="underline underline-offset-2" to={`/home-purchase/${to}`}>{t}</Link></li>)}</ul></div>}
          </Section>}
          <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
            <Kpi label="Current rent" value={usd(G.rent)} /><Kpi label="Preferred cap" value={usd(G.preferredMortgage)} /><Kpi label="Absolute cap" value={usd(G.ceilingMortgage)} />
            <Kpi label="Preapproval" value={usd(G.preapproval)} sub={`${G.lender} · ${daysUntil(G.preapprovalExpires)} days left`} />
            <Kpi label="Quoted rate" value={`${G.quotedRate}%`} sub="Estimate, not locked" /><Kpi label="Qualifying score" value={String(G.qualifyingScore)} sub={`Equifax ${G.lenderEquifax} · target ${G.targetScore}`} />
            <Kpi label="Purchasing fund" value={usd(G.fundCurrent)} sub={`Goal ${usd(G.fundPreferred)}`} /><Kpi label="Still needed" value={known(G.fundCurrent) ? usd(Math.max(0, G.fundPreferred - G.fundCurrent)) : 'Unknown'} />
            <Kpi label="Days to target closing" value={String(daysUntil(G.targetClosing))} /><Kpi label="Tracked properties" value={String(props.value.length)} />
            <Kpi label="Without failed gates" value={String(qualifying.length)} /><Kpi label="Best score" value={scored.length ? Math.max(...scored).toFixed(1) : '—'} sub={scored.length ? `Average ${(scored.reduce((a, b) => a + b, 0) / scored.length).toFixed(1)}` : undefined} />
            <Kpi label="Max price at ceiling" value={usd(maxAtCeiling)} /><Kpi label="Max price at preferred" value={usd(maxAtPreferred)} />
            <Kpi label="Lowest est. mortgage" value={analyses.length ? usd(Math.min(...analyses.map((x) => x.a.m?.housing ?? Infinity))) : '—'} />
            <Kpi label="Largest lot" value={analyses.some((x) => known(x.p.lotAcres)) ? `${Math.max(...analyses.map((x) => x.p.lotAcres ?? 0))} ac` : '—'} />
          </div>
          <Section title="Where you stand"><div className="space-y-1.5 text-sm">{narrative.map((t, i) => <p key={i}>{t}</p>)}</div><p className="text-[11px] text-muted-foreground mt-2">Figures marked estimate come from planning assumptions; verify with your lender.</p></Section>
          <div className="grid gap-4 md:grid-cols-2">
            <Section title="Home savings progress"><Progress value={fundPct} /><p className="text-xs text-muted-foreground mt-2">{usd(G.fundCurrent)} of {usd(G.fundPreferred)} (minimum {usd(G.fundMinimum)})</p></Section>
            <Section title="Rent vs projected ownership">
              <ResponsiveContainer width="100%" height={160}><BarChart data={[{ n: 'Rent', v: G.rent }, { n: 'Preferred', v: G.preferredMortgage }, { n: 'Ceiling', v: G.ceilingMortgage }, ...(deal ? [{ n: 'This home', v: deal.payment }] : [])]}><XAxis dataKey="n" /><YAxis /><Tooltip formatter={(v: number) => usd(v)} /><Bar dataKey="v" fill="hsl(var(--primary))" /></BarChart></ResponsiveContainer>
            </Section>
            <Section title="Mortgage rate vs purchasing power" intro="Highest price at your ceiling, before property tax">
              <ResponsiveContainer width="100%" height={180}><LineChart data={rateLine}><CartesianGrid strokeOpacity={0.15} /><XAxis dataKey="rate" unit="%" /><YAxis tickFormatter={(v) => `$${Math.round(v / 1000)}k`} /><Tooltip formatter={(v: number) => usd(v)} /><Line dataKey="price" stroke="#f97316" strokeWidth={2} /></LineChart></ResponsiveContainer>
            </Section>
            <Section title="Price vs living space">
              {analyses.length ? <ResponsiveContainer width="100%" height={180}><ScatterChart><CartesianGrid strokeOpacity={0.15} /><XAxis dataKey="sqft" name="Sq ft" /><YAxis dataKey="price" name="Price" tickFormatter={(v) => `$${Math.round(v / 1000)}k`} /><Tooltip /><Scatter data={analyses.map((x) => ({ sqft: x.p.sqft, price: x.a.price }))} fill="#14b8a6" /></ScatterChart></ResponsiveContainer> : <p className="text-sm text-muted-foreground">Add properties to see this chart.</p>}
            </Section>
          </div>
        </div>);
      }
      case 'guardrails': {
        const set = (k: keyof Guardrails, v: any) => g.setValue((p) => ({ ...p, [k]: v }));
        const fields: [keyof Guardrails, string, string?][] = [
          ['grossMonthly', 'Monthly gross income'], ['netMonthly', 'Monthly net income'], ['rent', 'Current rent'], ['preferredMortgage', 'Preferred monthly mortgage'], ['ceilingMortgage', 'Absolute mortgage ceiling (before property tax)'],
          ['preapproval', 'Preapproval amount'], ['lender', 'Preapproval lender', 'text'], ['preapprovalDate', 'Preapproval date', 'date'], ['preapprovalExpires', 'Preapproval expires', 'date'],
          ['quotedRate', 'Quoted rate %'], ['consumerScores', 'Consumer credit scores', 'text'], ['lenderEquifax', 'Lender Equifax score'], ['qualifyingScore', 'Qualifying mortgage score'], ['targetScore', 'Target score'],
          ['otherMonthlyDebt', 'Other monthly debt payments'], ['raisePct', 'Annual raise %'], ['fundCurrent', 'Purchasing fund balance today'], ['fundPreferred', 'Preferred purchasing fund'], ['fundMinimum', 'Minimum purchasing fund'],
          ['emergencyTarget', 'Emergency reserve target'], ['repairReserve', 'Immediate repair reserve'], ['targetClosing', 'Target closing', 'date'],
          ['downPct', 'Down payment %'], ['upfrontMiPct', 'Upfront mortgage insurance %'], ['annualMiPct', 'Annual mortgage insurance %'], ['monthlyInsurance', 'Homeowners insurance $/mo'], ['taxRatePct', 'Property tax % (when unknown)'], ['scoreThreshold', 'GO score threshold'],
        ];
        return (<div className="space-y-4">
          <Section title="Financial guardrails" intro="Your starting values are filled in. Verify and update anything that changes. Consumer scores differ from the lender's mortgage scores.">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map(([k, label, t]) => <FieldInput key={k} f={{ key: k, label, type: (t as any) ?? 'number' }} value={G[k]} onChange={(v) => set(k, v)} />)}
            </div>
          </Section>
          <Section title="Property requirements" intro="Must-haves are gates: a high score never overrides a failed must-have.">
            <div className="space-y-2">{crit.value.map((c, i) => (
              <div key={c.key} className="grid grid-cols-[auto_1fr_auto_10rem] items-center gap-2 text-sm">
                <input type="checkbox" aria-label={`Use ${c.label}`} checked={c.enabled} onChange={(e) => crit.setValue((cs) => cs.map((x, j) => (j === i ? { ...x, enabled: e.target.checked } : x)))} />
                <span>{c.label}</span>
                <button className={`text-[11px] rounded px-2 py-0.5 ${c.mandatory ? 'bg-red-500/15 text-red-400' : 'bg-muted text-muted-foreground'}`} onClick={() => crit.setValue((cs) => cs.map((x, j) => (j === i ? { ...x, mandatory: !x.mandatory } : x)))}>{c.mandatory ? 'Must-have' : 'Preferred'}</button>
                <Input aria-label={`${c.label} threshold`} value={c.value} onChange={(e) => crit.setValue((cs) => cs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
              </div>))}</div>
          </Section>
        </div>);
      }
      case 'zones':
        return <ZonesMap zones={zones.value} setZones={zones.setValue as any} properties={props.value} onUpdate={(id, patch) => setProps((rows) => rows.map((row) => row.id === id ? { ...row, ...patch } : row))} />;
      case 'opportunity': {
        if (!current) return <Section title="Opportunity Score"><PropertyPicker /></Section>;
        const o = opportunityOf(current);
        return (<Section title="Geographic opportunity score" intro="Averages only the factors we know. Unknown factors lower confidence instead of the score.">
          <PropertyPicker />
          <div className="flex flex-wrap items-end gap-6 mb-4"><div><p className="text-4xl font-bold">{o.score ?? '—'}</p><p className="text-sm">{o.label}</p></div>
            <div className="flex-1 min-w-[10rem]"><p className="text-xs text-muted-foreground mb-1">Confidence {o.confidence}%</p><Progress value={o.confidence} /></div></div>
          <div className="space-y-2">{o.factors.map((f) => <div key={f.key} className="grid grid-cols-[9rem_1fr_3rem] items-center gap-2 text-sm"><span>{f.label}</span>
            {f.score === null ? <span className="text-xs text-muted-foreground">Unknown — {f.note}</span> : <div><div className="h-2 rounded-full bg-muted overflow-hidden"><div className="h-full bg-teal-500" style={{ width: `${f.score}%` }} /></div><p className="text-[11px] text-muted-foreground">{f.note}</p></div>}
            <span className="text-right">{f.score ?? '—'}</span></div>)}</div>
          {o.fit.zone && <p className="text-xs text-muted-foreground mt-3">{o.fit.miles} mi from the {o.fit.zone.name} center ({o.fit.inside ? 'inside' : 'outside'} its {o.fit.zone.radiusMiles}-mile radius).</p>}
        </Section>);
      }
      case 'visit': {
        if (!current) return <Section title="On-site Visit"><PropertyPicker /></Section>;
        return (<div className="space-y-3"><PropertyPicker /><SiteVisit property={current} visit={visits.value[current.id] ?? { answers: {}, notes: '' }}
          setVisit={(v) => visits.setValue((all) => ({ ...all, [current.id]: v }))}
          onSendToScorecard={(sc) => setProps((rs) => rs.map((r) => (r.id === current.id ? { ...r, scores: { ...(r.scores ?? {}), ...sc } } : r)))} /></div>);
      }
      case 'alerts':
        return <PropertyAlerts criteria={crit.value} onAdd={addAlertToTracker} />;
      case 'intelligence':
        return <PropertyIntelligence properties={props.value} selectedId={current?.id} onSelect={setSelected} onUpdate={(id, patch) => setProps((rows) => rows.map((row) => row.id === id ? { ...row, ...patch } : row))} />;
      case 'neighborhoods':
        return <NeighborhoodBenchmarks rows={neighborhoods.value} setRows={neighborhoods.setValue} />;
      case 'finder': return <HomeFinder rows={props.value} setRows={setProps} G={G} compareSel={compareSel} onToggleCompare={onToggleCompare} compareMsg={compareMsg} />;
      case 'tracker':
        return (<Section title="Property Tracker & pipeline" intro="Leave anything you don't know blank — it stays Unknown, never zero. Change the pipeline status to move a property along.">
          <div className="flex gap-2 overflow-x-auto pb-3 mb-3">
            {PIPELINE.map((s) => { const n = props.value.filter((p) => (p.status ?? 'Discovered') === s).length; return <div key={s} className={`shrink-0 rounded-md border px-2 py-1 text-[11px] ${n ? 'border-primary/50 bg-primary/10' : 'border-border/40 text-muted-foreground'}`}>{s} · {n}</div>; })}
          </div>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm"><span>{compareSel.length}/{MAX_COMPARE} selected to compare</span><Button asChild size="sm" disabled={!compareSel.length}><Link to="/home-purchase/comparison">Compare selected</Link></Button>{compareMsg && <span role="alert" className="text-amber-500">{compareMsg}</span>}</div>
          <RecordTable rows={props.value} setRows={(fn) => {
            const rs = props.value;
            const next = fn(rs).map((r) => {
            const prev = rs.find((x) => x.id === r.id);
            if (prev && prev.status !== r.status) return { ...r, statusHistory: [...(r.statusHistory ?? []), { status: r.status, at: new Date().toISOString() }] };
            return r.status ? r : { ...r, status: 'Discovered' };
            });
            props.setValue(next);
            const retained = existingCompareIds(comparison.value, next.map((r) => r.id));
            if (retained.length !== comparison.value.length) {
              setCompareSel(retained);
              setCompareMsg('');
            }
          }} fields={PROPERTY_FIELDS} addLabel="Add property" titleKey="address" empty="No properties yet."
            onFieldBlur={(row, field) => { if (field === 'address' || field === 'city') void lookupProperty(row); }}
            extra={(r) => { const a = analyze(r); const unverified = !r.verifiedOn; return (<div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge className={verdictClass(a.verdict)}>{a.verdict}</Badge><span>Est. payment {usd(a.m?.housing)}</span>
              <Button variant="outline" size="sm" disabled={lookups[r.id]?.busy || !r.address} onClick={() => void lookupProperty(r, true)}>{lookups[r.id]?.busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Search className="mr-1 h-4 w-4" />}Refresh property details</Button>
              {lookups[r.id] && <p role="status" className="w-full text-muted-foreground">{lookups[r.id].message}</p>}
              {r.intelligence?.sourceUrl && <a className="text-primary underline" href={r.intelligence.sourceUrl} target="_blank" rel="noreferrer">Public source</a>}
              <Button variant={compareSel.includes(r.id) ? 'default' : 'outline'} size="sm" aria-pressed={compareSel.includes(r.id)} onClick={() => onToggleCompare(r.id)}>{compareSel.includes(r.id) ? 'In comparison' : 'Add to compare'}</Button>
              <Link className="text-primary underline" to="/home-purchase/intelligence" onClick={() => setSelected(r.id)}>Market, history & risk details</Link>
              {unverified && <span className="flex items-center gap-1 text-amber-500"><AlertTriangle className="h-3 w-3" />Details not verified</span>}
              {(r.statusHistory ?? []).length > 0 && <span className="text-muted-foreground">History: {(r.statusHistory as any[]).map((h) => `${h.status} (${new Date(h.at).toLocaleDateString()})`).join(' → ')}</span>}
            </div>); }} />
        </Section>);
      case 'comparison':
        return (<Section title="Property Comparison" intro="Side by side, with must-have gates and the GO / HOLD / WALK AWAY decision.">
          {analyses.length > 0 && <div className="mb-3 flex flex-wrap gap-2" aria-label="Choose properties to compare">{analyses.map(({ p }) => { const on = compareIds.includes(p.id); return <Button key={p.id} size="sm" variant={on ? 'default' : 'outline'} aria-pressed={on} onClick={() => { if (!compareSel.length) { setCompareSel(compareIds); const r = toggleCompare(compareIds, p.id); setCompareSel(r.ids); setCompareMsg(r.limited ? `You can compare up to ${MAX_COMPARE} properties. Remove one first.` : ''); } else onToggleCompare(p.id); }}>{p.nickname || p.address || 'Unnamed'}</Button>; })}<span className="self-center text-xs text-muted-foreground">{compareIds.length}/{MAX_COMPARE} shown</span>{compareMsg && <span role="alert" className="self-center text-xs text-amber-500">{compareMsg}</span>}</div>}
          {analyses.length === 0 ? <p className="text-sm text-muted-foreground">Add properties first.</p> : <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-muted-foreground"><th className="p-2">Property</th><th>Price</th><th>Payment</th><th>Sq ft</th><th>Lot</th><th>Parking</th><th>Score</th><th>Gates</th><th>Decision</th></tr></thead>
            <tbody>{analyses.filter(({ p }) => compareIds.includes(p.id)).map(({ p, a }) => (<tr key={p.id} className="border-t border-border/40">
              <td className="p-2 font-medium">{p.nickname || p.address || 'Unnamed'}</td><td>{usd(a.price)}</td>
              <td className={a.m ? { green: 'text-emerald-500', amber: 'text-amber-500', red: 'text-red-500' }[paymentBand(a.capPayment ?? a.m.housing, G.preferredMortgage, G.ceilingMortgage)] : ''}>{usd(a.m?.housing)}</td>
              <td>{p.sqft ?? '?'}</td><td>{p.lotAcres ?? '?'}</td><td>{p.coveredParking ?? '?'}</td>
              <td>{a.sc.score ?? (a.sc.preliminary !== null ? `${a.sc.preliminary} (prelim)` : '—')}</td>
              <td><div className="flex gap-0.5">{a.gates.map((gt) => <span key={gt.key} title={`${gt.label}: ${gt.status}`}><GateIcon s={gt.status} /></span>)}</div></td>
              <td><Badge className={verdictClass(a.verdict)}>{a.verdict}</Badge></td></tr>))}</tbody></table></div>}
          <ComparisonCharts data={analyses.filter(({ p }) => compareIds.includes(p.id)).map(({ p, a }) => ({ name: p.nickname || p.address || 'Unnamed', price: a.price, ppsf: known(a.price) && known(p.sqft) && p.sqft > 0 ? a.price / p.sqft : null, payment: a.m?.housing ?? null, tax: known(p.annualTax) ? p.annualTax : null, dom: known(p.daysOnMarket) ? p.daysOnMarket : null, score: a.sc.score ?? a.sc.preliminary }))} />
        </Section>);
      case 'scorecard': {
        if (!current) return <Section title="Property Scorecard"><PropertyPicker /></Section>;
        const a = analyze(current);
        const totalW = Object.values(weights.value).reduce((x, y) => x + y, 0);
        const setScore = (k: string, v: number | null) => setProps((rs) => rs.map((r) => (r.id === current.id ? { ...r, scores: { ...(r.scores ?? {}), [k]: v } } : r)));
        return (<div className="space-y-4"><Section title="Weighted 100-point scorecard" intro="Score each area 0–100. Weighted points = score × weight ÷ 100. The final score appears only when every area is scored.">
          <PropertyPicker />
          <div className="space-y-2">{SCORE_CATEGORIES.map((c) => (<div key={c.key} className="grid grid-cols-[1fr_6rem_6rem_5rem] gap-2 items-center text-sm">
            <span>{c.label}</span>
            <Input aria-label={`${c.label} weight`} type="number" value={weights.value[c.key]} onChange={(e) => weights.setValue((w) => ({ ...w, [c.key]: +e.target.value }))} />
            <Input aria-label={`${c.label} score`} type="number" min={0} max={100} placeholder="Score" value={current.scores?.[c.key] ?? ''} onChange={(e) => setScore(c.key, e.target.value === '' ? null : Math.max(0, Math.min(100, +e.target.value)))} />
            <span className="text-right">{known(current.scores?.[c.key]) ? ((current.scores[c.key] * weights.value[c.key]) / 100).toFixed(1) : '—'}</span></div>))}</div>
          {totalW !== 100 && <p className="text-xs text-red-500 mt-2">Weights add up to {totalW}%; they must total 100%.</p>}
          <div className="mt-3 text-sm">{a.sc.score !== null ? <p><b>{a.sc.score}</b> — {interpretScore(a.sc.score)}</p> : <p>Preliminary: {a.sc.preliminary ?? '—'} ({a.sc.missing} area(s) not scored yet)</p>}</div>
        </Section>
        <Section title="Must-have gates & decision"><div className="space-y-1 text-sm">{a.gates.map((gt) => <div key={gt.key} className="flex items-center gap-2"><GateIcon s={gt.status} />{gt.label}<span className="ml-auto text-xs text-muted-foreground">{gt.status}</span></div>)}</div>
          <div className="mt-3"><Badge className={`${verdictClass(a.verdict)} text-base`}>{a.verdict}</Badge></div></Section></div>);
      }
      case 'mortgage': return <MortgageLab key={JSON.stringify([G, contract?.id, quotedCash])} G={G} contract={contract} payment={deal?.payment ?? null} quotedCash={quotedCash} />;
      case 'valuation': {
        const subj = current;
        const stats = compStats(comps.value.map((c) => ({ price: c.price, sqft: c.sqft, adjustment: c.adjustment })), subj?.sqft);
        return (<div className="space-y-4"><Section title="Comparable sales" intro="Enter closed sales only — asking prices are not comps. Aim for six.">
          <RecordTable rows={comps.value} setRows={comps.setValue as any} addLabel="Add comparable" titleKey="address" empty="No comparables yet." fields={[
            { key: 'address', label: 'Address' }, { key: 'distance', label: 'Distance (mi)', type: 'number' }, { key: 'closedDate', label: 'Closed date', type: 'date' },
            { key: 'price', label: 'Closed sale price', type: 'number' }, { key: 'sqft', label: 'Living area (sq ft)', type: 'number' }, { key: 'lotAcres', label: 'Lot (acres)', type: 'number' },
            { key: 'garage', label: 'Garage capacity', type: 'number' }, { key: 'yearBuilt', label: 'Year built', type: 'number' }, { key: 'condition', label: 'Condition', type: 'select', options: ['Poor', 'Fair', 'Average', 'Good', 'Updated'] },
            { key: 'adjustment', label: 'Valuation adjustment ($)', type: 'number', hint: '+ if comp is worse than subject, − if better' }, { key: 'source', label: 'Data source' }]} />
        </Section>
        <Section title="Estimated value"><PropertyPicker />{subj && isContract(subj) && contract?.valueVerified && <p className="mb-3 text-sm">Appraised value: <b>{usd(contract.marketValue)}</b>. This is the figure your lender uses. The range below is only a rough price-per-square-foot check.</p>}{stats ? (<div className="grid gap-3 grid-cols-2 md:grid-cols-4">
          <Kpi label="Median sale" value={usd(stats.medianPrice)} /><Kpi label="Average sale" value={usd(stats.avgPrice)} /><Kpi label="Median $/sq ft" value={usd(stats.medianPpsf, 2)} /><Kpi label="Confidence" value={stats.confidence} sub={`${stats.count} comps`} />
          <Kpi label="Value range" value={`${usd(stats.low)} – ${usd(stats.high)}`} /><Kpi label="Asking vs value" value={subj && known(subj.askingPrice) ? usd(subj.askingPrice - stats.mid) : 'Unknown'} />
          <Kpi label="Seller's past price" value={usd(subj?.sellerPurchasePrice)} sub="Shown separately — not a value estimate" />
          {subj && !isContract(subj) && <Button size="sm" variant="outline" onClick={() => setProps((rs) => rs.map((r) => (r.id === subj.id ? { ...r, estValue: stats.mid } : r)))}>Use {usd(stats.mid)} as estimated value</Button>}
        </div>) : <p className="text-sm text-muted-foreground">Add comps with price and square footage.</p>}</Section></div>);
      }
      case 'offer': {
        const o = offers.value; const set = (k: string, v: any) => offers.setValue((p) => ({ ...p, [k]: v }));
        const asking = o.asking ?? current?.askingPrice;
        const mo = maxOffer({ 'Payment-supported price': maxAtCeiling, 'Comparable-sale value': o.compValue ?? current?.estValue, 'Condition-adjusted value': known(o.compValue ?? current?.estValue) && known(o.repairs) ? (o.compValue ?? current?.estValue) - (o.repairsInComps ? 0 : o.repairs) : null,
          'Cash-supported price': known(G.fundCurrent) ? Math.floor((G.fundCurrent - G.emergencyTarget) / (G.downPct / 100 + 0.03)) : null, 'Your purchase ceiling': maxPrice, 'Lender preapproval': G.preapproval });
        const pay = (p: number) => calcMortgage({ ...fm, price: p, annualTax: p * G.taxRatePct / 100 }).housing;
        const offerPay = known(o.opening) ? pay(o.opening) : null; const askPay = known(asking) ? pay(asking) : null;
        const buydownSave = known(o.target) ? pay(o.target) - calcMortgage({ ...fm, ratePct: G.quotedRate - 1, price: o.target, annualTax: o.target * G.taxRatePct / 100 }).housing : null;
        return (<div className="space-y-4"><Section title="Strategic Offer Analyzer" intro="Offers are never raised automatically. Your private maximum stays off seller-facing reports.">
          <PropertyPicker />
          {current && isContract(current) && <p className="mb-3 rounded-md border border-primary/40 bg-primary/10 p-3 text-sm">Your {usd(contract?.purchasePrice)} contract is already signed. The maximum below reflects your payment and cash limits, including keeping your emergency reserve. It is not a new offer to make.</p>}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{([['asking', 'Current asking price'], ['compValue', 'Estimated market value'], ['repairs', 'Documented repairs'], ['opening', 'Opening offer'], ['preferred', 'Preferred settlement'], ['target', 'Target purchase price'], ['privateMax', 'Private maximum (confidential)'], ['sellerCredit', 'Seller closing-cost contribution'], ['earnest', 'Earnest money']] as const).map(([k, l]) =>
            <FieldInput key={k} f={{ key: k, label: l, type: 'number' }} value={o[k] ?? (k === 'asking' ? current?.askingPrice : k === 'compValue' ? current?.estValue : undefined)} onChange={(v) => set(k, v)} />)}
            <FieldInput f={{ key: 'repairsInComps', label: 'Repairs already reflected in comps?', type: 'bool' }} value={o.repairsInComps} onChange={(v) => set('repairsInComps', v)} />
          </div>
          <div className="grid gap-3 grid-cols-2 md:grid-cols-4 mt-4">
            <Kpi label="Recommended max offer" value={usd(mo.amount)} sub={`${mo.provisional ? 'Provisional — ' : ''}limited by ${mo.limitedBy ?? '—'}`} />
            <Kpi label="Discount from asking" value={known(asking) && known(o.opening) ? `${usd(asking - o.opening)} (${(((asking - o.opening) / asking) * 100).toFixed(1)}%)` : 'Unknown'} />
            <Kpi label="Monthly savings vs asking" value={known(offerPay) && known(askPay) ? usd(askPay - offerPay) : 'Unknown'} sub={known(offerPay) && known(askPay) ? `${usd((askPay - offerPay) * 12)}/yr` : undefined} />
            <Kpi label="Seller proceeds before expenses" value={known(o.opening) ? usd(o.opening - (o.sellerCredit ?? 0)) : 'Unknown'} sub="Seller costs and profit are unknown unless documented" />
            <Kpi label="1% seller buydown saves" value={known(buydownSave) ? `${usd(buydownSave)}/mo` : 'Unknown'} sub={known(buydownSave) && known(o.target) ? `Break-even ~${buydownBreakEven(o.target * 0.965 * 0.04, buydownSave)} months (est. 4 pts)` : undefined} />
            <Kpi label="Seller credit limit (FHA 6%)" value={known(o.target) ? usd(o.target * 0.06) : 'Unknown'} sub="Credits must match real closing costs; not cash, not down payment" />
          </div></Section></div>);
      }
      case 'negotiation':
        return (<Section title="Negotiation ladder" intro="Record each step. Mark a revised offer as submitted only when you have actually sent it.">
          <RecordTable rows={ladder.value} setRows={ladder.setValue as any} addLabel="Add step" titleKey="stage" empty="No offers recorded yet." fields={[
            { key: 'stage', label: 'Stage', type: 'select', options: ['Opening offer', 'First counteroffer', 'Second counteroffer', 'Preferred settlement', 'Upper settlement target', 'Private walk-away ceiling', 'Accepted contract'] },
            { key: 'amount', label: 'Amount', type: 'number' }, { key: 'party', label: 'From', type: 'select', options: ['Buyer', 'Seller'] }, { key: 'date', label: 'Date', type: 'date' },
            { key: 'submitted', label: 'Actually submitted?', type: 'bool' }, { key: 'terms', label: 'Terms / concessions', type: 'textarea' }]} />
        </Section>);
      case 'inspections':
        return (<Section title="Inspections and repairs" intro="Log every finding with its cost range and who will fix it.">
          <RecordTable rows={inspections.value} setRows={inspections.setValue as any} addLabel="Add finding" titleKey="item" empty="No inspection findings yet." fields={[
            { key: 'item', label: 'Finding' }, { key: 'system', label: 'System', type: 'select', options: ['Foundation', 'Roof', 'HVAC', 'Electrical', 'Plumbing', 'Basement moisture', 'Sewer', 'Garage', 'Pool', 'Other'] },
            { key: 'severity', label: 'Severity', type: 'select', options: ['Safety', 'Major', 'Moderate', 'Minor', 'Monitor'] }, { key: 'costLow', label: 'Cost low', type: 'number' }, { key: 'costHigh', label: 'Cost high', type: 'number' },
            { key: 'responsible', label: 'Who fixes', type: 'select', options: ['Seller', 'Buyer', 'Credit at closing', 'Negotiating'] }, { key: 'status', label: 'Status', type: 'select', options: ['Open', 'Requested', 'Agreed', 'Completed', 'Verified'] }, { key: 'notes', label: 'Notes', type: 'textarea' }]} />
          {(() => { const priced = inspections.value.filter((r) => known(r.costLow) || known(r.costHigh)); const missing = inspections.value.length - priced.length; return <p className="text-sm mt-3">
            {priced.length ? `Total repair range: ${usd(priced.reduce((n, r) => n + (r.costLow ?? r.costHigh ?? 0), 0))} – ${usd(priced.reduce((n, r) => n + (r.costHigh ?? r.costLow ?? 0), 0))}. ` : inspections.value.length ? 'No separate repair costs entered yet. ' : ''}{missing > 0 && `${missing} finding(s) still need a cost.`}
          </p>; })()}
        </Section>);
      case 'cash': {
        if (cashQuote.loading) return <p>Loading closing estimate…</p>;
        if (cashQuote.value) {
          const e = cashQuote.value, c = closingEstimate(e);
          const fields = [
            ['loanAmount', 'Loan amount'], ['ratePct', 'Interest rate %'], ['prepaidDays', 'Prepaid interest days'],
            ['financedCosts', 'Closing costs financed'], ['downPayment', 'Down payment / funds from borrower'],
            ['deposit', 'Deposit credit'], ['fundsForBorrower', 'Funds for borrower'], ['sellerCredits', 'Seller credits'], ['otherCredits', 'Adjustments and other credits'],
          ] as const;
          const headings: Record<string, string> = { A: 'Origination Charges', B: 'Services You Cannot Shop For', C: 'Services You Can Shop For', E: 'Taxes and Other Government Fees', F: 'Prepaids', G: 'Initial Escrow Payment at Closing', H: 'Other' };
          return <div className="space-y-4">
            <Section title="Estimated cash to close" intro="Your supplied closing quote, recalculated using your confirmed rate. This is a planning estimate, not a final Closing Disclosure.">
              <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
                <Kpi label="Estimated cash to close" value={usd(c.cash, 2)} />
                <Kpi label="Recalculated closing costs (J)" value={usd(c.total, 2)} />
                <Kpi label="Prepaid interest" value={usd(c.prepaidInterest, 2)} sub={`${usd(c.dailyInterest, 2)}/day displayed · ${e.prepaidDays} days at ${e.ratePct}% · full precision used`} />
                <Kpi label="Deposit credited once" value={usd(e.deposit, 2)} sub="Uses the deposit in your closing quote" />
              </div>
              {c.unexplained !== 0 ? <p className="mt-3 text-sm text-prism-amber">The listed fees total {usd(c.listedTotal, 2)} after recalculation. Your quoted total includes an unexplained {usd(c.unexplained, 2)} difference, retained in this estimate—not assigned to an invented fee. Ask the lender to reconcile it.</p> : <p className="mt-3 text-sm text-muted-foreground">All listed fees reconcile to the quoted total before the interest adjustment. Discount points are included as a separate origination charge; their amount still needs lender confirmation at your chosen rate.</p>}
              <p className="mt-2 text-sm text-muted-foreground">The {usd(e.appraisalPaid, 2)} appraisal was already paid. It is not deducted again because your supplied cash-to-close breakdown does not identify a separate paid-before-closing credit. Confirm its treatment with the lender. Blank mortgage-insurance and property-tax prepaid fields remain unknown; lender credits were not specified.</p>
              <div className="grid gap-3 md:grid-cols-3 mt-4">{fields.map(([key, label]) => <div key={key}><Label htmlFor={`cash-${key}`}>{label}</Label><Input id={`cash-${key}`} type="number" step="any" value={e[key]} onChange={ev => { if (ev.target.value !== '') cashQuote.setValue({ ...e, [key]: +ev.target.value }); }} /></div>)}</div>
            </Section>
            {Object.entries(headings).map(([group, title]) => <Section key={group} title={`${group}. ${title}`}>
              <table className="w-full text-sm"><thead><tr className="text-left text-muted-foreground"><th>Item</th><th className="text-right">Amount</th></tr></thead><tbody>{c.items.filter(i => i.group === group).map(i => <tr key={i.name} className="border-t border-border/30"><td className="py-2">{i.name}</td><td className="text-right">{i.interest ? usd(i.amount, 2) : <Input aria-label={`${i.name} amount`} className="ml-auto h-8 w-28" type="number" step="any" value={i.amount ?? ''} onChange={ev => cashQuote.setValue({ ...e, items: e.items.map(item => item.name === i.name ? { ...item, amount: ev.target.value === '' ? null : +ev.target.value } : item) })} />}</td></tr>)}</tbody></table>
              <p className="mt-2 text-right font-semibold">Subtotal: {usd(c.groups[group], 2)}</p>
            </Section>)}
            <Section title="Calculating Cash to Close">
              <dl className="space-y-2 text-sm">{[
                ['D. Total listed loan costs (A + B + C)', c.groups.A + c.groups.B + c.groups.C],
                ['I. Total listed other costs (E + F + G + H)', c.groups.E + c.groups.F + c.groups.G + c.groups.H],
                ...(c.unexplained !== 0 ? [['Unexplained difference in original quote', c.unexplained]] : []), ['J. Recalculated total closing costs', c.total],
                ['Closing costs financed', -e.financedCosts], ['Down payment / funds from borrower', e.downPayment], ['Deposit', -e.deposit],
                ['Funds for borrower', -e.fundsForBorrower], ['Seller credits', -e.sellerCredits], ['Adjustments and other credits', -e.otherCredits], ['Estimated cash to close', c.cash],
              ].map(([label, value]) => <div key={label} className="flex justify-between gap-3"><dt>{label}</dt><dd className="font-semibold">{usd(value as number, 2)}</dd></div>)}</dl>
            </Section>
          </div>;
        }
        const upd = (id: string, k: string, v: any) => costs.setValue((rs) => rs.map((r) => (r.id === id ? { ...r, [k]: v } : r)));
        const groups: [string, string][] = [['before', 'Paid before closing'], ['closing', 'Due at closing'], ['post', 'Right after closing'], ['reserve', 'Reserves to keep']];
        return (<div className="space-y-4"><div className="grid gap-3 grid-cols-2 md:grid-cols-4">
          <Kpi label="Spent before closing" value={usd(costSummary.spentBefore)} /><Kpi label="Remaining due at closing" value={usd(costSummary.dueAtClosing)} sub={`after ${usd(costSummary.credits)} credits`} />
          <Kpi label="Total acquisition" value={usd(costSummary.acquisition)} /><Kpi label="Total incl. reserves" value={usd(costSummary.totalRequired)} />
          <Kpi label="Available cash" value={usd(G.fundCurrent)} sub="Purchasing fund (Guardrails)" /><Kpi label={costSummary.surplus >= 0 ? 'Surplus' : 'Shortfall'} value={known(G.fundCurrent) ? usd(costSummary.surplus) : 'Unknown'} />
        </div>
        {groups.map(([t, label]) => (<Section key={t} title={label} intro={t === 'before' ? 'Amounts paid here are not counted again at closing.' : undefined}>
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-muted-foreground"><th className="p-1">Item</th><th>Estimated</th><th>Quoted</th><th>Actual</th><th>Paid</th><th>Using</th></tr></thead><tbody>
            {costs.value.filter((c) => c.timing === t).map((c) => (<tr key={c.id} className="border-t border-border/30"><td className="p-1">{c.name}{c.credit && <Badge variant="outline" className="ml-1 text-[10px]">credit</Badge>}</td>
              {['estimated', 'quoted', 'actual', 'paid'].map((k) => <td key={k} className="p-1"><Input aria-label={`${c.name} ${k}`} className="h-8 w-24" type="number" value={c[k] ?? ''} onChange={(e) => upd(c.id, k, e.target.value === '' ? null : +e.target.value)} /></td>)}
              <td className="p-1">{usd(costAmount(c as any))}</td></tr>))}</tbody></table></div></Section>))}</div>);
      }
      case 'lenders':
        return (<Section title="Lender comparison" intro="Get Loan Estimates the same day so they're comparable. Compare APR, points and credits — not just the rate.">
          <RecordTable rows={lenders.value} setRows={lenders.setValue as any} addLabel="Add lender" titleKey="name" empty="No lenders yet." fields={[
            { key: 'name', label: 'Lender' }, { key: 'program', label: 'Program' }, { key: 'rate', label: 'Rate %', type: 'number' }, { key: 'apr', label: 'APR %', type: 'number' },
            { key: 'points', label: 'Points ($)', type: 'number' }, { key: 'originationFees', label: 'Origination & lender fees', type: 'number' }, { key: 'lenderCredit', label: 'Lender credit', type: 'number' },
            { key: 'lockDays', label: 'Rate lock (days)', type: 'number' }, { key: 'leDate', label: 'Loan Estimate date', type: 'date' }, { key: 'notes', label: 'Notes', type: 'textarea' }]}
            extra={(r) => known(r.rate) ? <p className="text-xs">Est. P&I on {contract ? `your ${usd(contract.originalBalance)} loan` : usd(G.preapproval)}: {usd(contract ? monthlyPI(contract.originalBalance ?? 0, r.rate, contract.termYears ?? 30) : calcMortgage({ ...fm, ratePct: r.rate, price: G.preapproval, annualTax: 0, monthlyInsurance: 0, annualMiPct: 0 }).pi, contract ? 2 : 0)}/mo · Up-front cost {usd((r.points ?? 0) + (r.originationFees ?? 0) - (r.lenderCredit ?? 0))}</p> : null} />
        </Section>);
      case 'expansion':
        return (<Section title="Expansion Planner" intro="Plan additions, garages, studios or ADUs. Check zoning and permits before counting on any of them.">
          <RecordTable rows={expansion.value} setRows={expansion.setValue as any} addLabel="Add project" titleKey="project" empty="No expansion ideas yet." fields={[
            { key: 'project', label: 'Project' }, { key: 'type', label: 'Type', type: 'select', options: ['Garage', 'Addition', 'Podcast studio', 'Office', 'Workshop', 'First-floor suite', 'Finished basement', 'ADU', 'Other'] },
            { key: 'sqft', label: 'Size (sq ft)', type: 'number' }, { key: 'costLow', label: 'Cost low', type: 'number' }, { key: 'costHigh', label: 'Cost high', type: 'number' },
            { key: 'zoningOk', label: 'Zoning / setbacks verified?', type: 'bool' }, { key: 'year', label: 'Target year', type: 'number' }, { key: 'funding', label: 'Funding source' }, { key: 'notes', label: 'Notes', type: 'textarea' }]} />
        </Section>);
      case 'education':
        return (<div className="grid gap-4 md:grid-cols-2">{EDUCATION_SESSIONS.map((s) => { const st = education.value[s.title] ?? { done: false, notes: '' }; return (
          <Section key={s.title} title={s.title}><ul className="list-disc pl-5 text-sm space-y-1">{s.points.map((p) => <li key={p}>{p}</li>)}</ul>
            <label className="flex items-center gap-2 text-sm mt-3"><input type="checkbox" checked={st.done} onChange={(e) => education.setValue((v) => ({ ...v, [s.title]: { ...st, done: e.target.checked } }))} />Session completed</label>
            <textarea aria-label={`${s.title} notes`} placeholder="Counseling notes, answers and action items" className="w-full mt-2 min-h-[70px] rounded-md border border-input bg-background px-2 py-1 text-sm" value={st.notes} onChange={(e) => education.setValue((v) => ({ ...v, [s.title]: { ...st, notes: e.target.value } }))} />
            {s.title.startsWith('Session 2') && <Link className="text-xs underline" to="/budgets/actual">Open Budget vs Actual for your real spending</Link>}
          </Section>); })}</div>);
      case 'closing': {
        const upd = (id: string, k: string, v: any) => closing.setValue((rs) => rs.map((r) => (r.id === id ? { ...r, [k]: v } : r)));
        return (<Section title="Closing checklist & deadlines" intro="Set due dates; overdue and upcoming items are highlighted.">
          <div className="space-y-1.5">{closing.value.map((c) => { const d = c.due ? daysUntil(c.due) : null; return (
            <div key={c.id} className="grid grid-cols-[auto_1fr_10rem_6rem] gap-2 items-center text-sm">
              <input type="checkbox" aria-label={`${c.name} done`} checked={!!c.done} onChange={(e) => upd(c.id, 'done', e.target.checked)} />
              <span className={c.done ? 'line-through text-muted-foreground' : ''}>{c.name}</span>
              <Input aria-label={`${c.name} due date`} type="date" className="h-8" value={c.due ?? ''} onChange={(e) => upd(c.id, 'due', e.target.value)} />
              <span className={`text-xs ${!c.done && d !== null && d < 0 ? 'text-red-500' : !c.done && d !== null && d <= 7 ? 'text-amber-500' : 'text-muted-foreground'}`}>{c.done ? 'Done' : d === null ? '' : d < 0 ? `${-d}d overdue` : `in ${d}d`}</span>
            </div>); })}</div>
          <Progress className="mt-3" value={(closing.value.filter((c) => c.done).length / Math.max(1, closing.value.length)) * 100} />
        </Section>);
      }
      case 'documents':
        return (<Section title="Document Vault" intro="Track every document: preapproval letter, Loan Estimates, inspection reports, appraisal, title, insurance and the Closing Disclosure. Add a link to where each file is stored.">
          <RecordTable rows={docs.value} setRows={docs.setValue as any} addLabel="Add document" titleKey="name" empty="No documents yet." fields={[
            { key: 'name', label: 'Document' }, { key: 'category', label: 'Category', type: 'select', options: ['Preapproval', 'Loan Estimate', 'Inspection', 'Appraisal', 'Title', 'Insurance', 'Contract', 'Closing Disclosure', 'Education certificate', 'Other'] },
            { key: 'date', label: 'Date', type: 'date' }, { key: 'link', label: 'File link', wide: true }, { key: 'notes', label: 'Notes', type: 'textarea' }]} />
        </Section>);
      case 'readiness': {
        const items: [string, boolean | null][] = [
          ['Preapproval current', daysUntil(G.preapprovalExpires) > 0], ['Qualifying score at target', G.qualifyingScore >= G.targetScore],
          ['Purchasing fund at minimum', known(G.fundCurrent) ? G.fundCurrent >= G.fundMinimum : null], ['Purchasing fund at preferred goal', known(G.fundCurrent) ? G.fundCurrent >= G.fundPreferred : null],
          deal ? [`Total debt-to-income at or under 43% with this home (${deal.backEnd ?? '—'}%)`, known(deal.backEnd) ? deal.backEnd <= 43 : null] : ['Back-end DTI under 43% at ceiling', ((G.ceilingMortgage + G.otherMonthlyDebt) / G.grossMonthly) * 100 <= 43], ['Homebuyer education complete', EDUCATION_SESSIONS.every((s) => education.value[s.title]?.done)],
          ['At least three lenders compared', lenders.value.length >= 3],
          ...(deal ? [['Cash available covers cash to close', deal.cashGap === null ? null : deal.cashGap === 0], ['Loan and insurance are within your ceiling (before property tax)', deal.overCeiling === 0], ['Appraisal and inspection items resolved', inspections.value.length ? deal.openRepairs === 0 : null], ['Interest rate locked', deal.rateLocked]] as [string, boolean | null][] : []),
        ];
        const pct = (items.filter(([, ok]) => ok === true).length / items.length) * 100;
        return (<Section title="Homeownership readiness" intro="Each check comes from your saved data. Unknown means it hasn't been entered.">
          <Progress value={pct} /><p className="text-sm mt-1 mb-3">{pct.toFixed(0)}% ready</p>
          <div className="space-y-1 text-sm">{items.map(([l, ok]) => <div key={l} className="flex items-center gap-2"><GateIcon s={ok === true ? 'PASS' : ok === false ? 'FAIL' : 'UNKNOWN'} />{l}</div>)}</div>
        </Section>);
      }
      case 'reports':
        return <ReportCenter homes={props.value.map(reportHome)} compared={analyses.filter(({ p }) => compareIds.includes(p.id)).map(({ p }) => reportHome(p))} />;
      case 'post':
        return (<Section title="Post-purchase management" intro="After closing: maintenance schedule, warranties, tax escrow changes and improvements.">
          <RecordTable rows={post.value} setRows={post.setValue as any} addLabel="Add item" titleKey="task" empty="Nothing yet — this fills in after you buy." fields={[
            { key: 'task', label: 'Task / item' }, { key: 'type', label: 'Type', type: 'select', options: ['Maintenance', 'Warranty', 'Improvement', 'Tax / escrow', 'Insurance', 'Utility'] },
            { key: 'due', label: 'Due', type: 'date' }, { key: 'cost', label: 'Cost', type: 'number' }, { key: 'recurring', label: 'Repeats', type: 'select', options: ['Monthly', 'Quarterly', 'Yearly', 'One-time'] }, { key: 'notes', label: 'Notes', type: 'textarea' }]} />
        </Section>);
      default: return <p>Section not found.</p>;
    }
  })();

  return (
    <div className="container mx-auto p-4 space-y-4">
      <div className="flex items-center gap-3"><Home className="h-7 w-7 text-prism-amber" /><div><h1 className="text-2xl font-bold">Home Purchase</h1><p className="text-sm text-muted-foreground">Research, evaluate, negotiate and buy without breaking your plan.</p></div></div>
      <StageNav section={section} progress={stageProgress} doNext={doNext} />
      {g.loading ? <p className="text-sm text-muted-foreground">Loading…</p> : body}
    </div>
  );
}

function MortgageLab({ G, contract, payment, quotedCash }: { G: Guardrails; contract: Property | null; payment: number | null; quotedCash: number | null }) {
  const start = contract?.purchasePrice ?? G.preapproval;
  const [s, setS] = useState({ price: start, downPct: G.downPct, rate: G.quotedRate, term: G.termYears, ufmip: G.upfrontMiPct, mi: G.annualMiPct, tax: contract?.annualTax ?? Math.round(start * G.taxRatePct / 100), ins: contract?.monthlyInsurance ?? G.monthlyInsurance, flood: 0, hoa: 0, dpa: 0, sellerCredit: contract?.sellerCredits ?? 0 });
  const set = (k: keyof typeof s, v: number) => setS((p) => ({ ...p, [k]: v }));
  const m = calcMortgage({ price: s.price, downPct: s.downPct, ratePct: s.rate, termYears: s.term, upfrontMiPct: s.ufmip, annualMiPct: s.mi, annualTax: s.tax, monthlyInsurance: s.ins, monthlyFlood: s.flood, monthlyHoa: s.hoa, grossMonthlyIncome: G.grossMonthly, otherMonthlyDebt: G.otherMonthlyDebt, ceiling: G.ceilingMortgage });
  const cash = Math.max(0, m.down + s.price * 0.03 - s.dpa - s.sellerCredit);
  const amort = amortization(m.totalLoan, s.rate, s.term);
  const rates = [4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9];
  const downs = [3, 3.5, 5, 10, 20];
  return (<div className="space-y-4">
    <Section title="Mortgage Affordability Lab" intro={contract ? `Starts with ${contract.address || 'your home under contract'}: ${usd(start)}, ${G.downPct}% down at ${G.quotedRate}%. Your confirmed loan gives a ${usd(payment, 2)} payment; results here can differ by a few cents or dollars. Change any number to test it.` : `Starts with your FHA planning scenario (${G.termYears}-yr, ${G.downPct}% down, ${G.quotedRate}%, ${G.upfrontMiPct}% upfront and ${G.annualMiPct}% yearly mortgage insurance, ${usd(G.monthlyInsurance)}/mo insurance). These are estimates — confirm with your lender.`}>
      <div className="grid gap-3 grid-cols-2 md:grid-cols-4">{([['price', 'Purchase price'], ['downPct', 'Down %'], ['rate', 'Rate %'], ['term', 'Term (yrs)'], ['ufmip', 'Upfront MI %'], ['mi', 'Annual MI %'], ['tax', 'Property tax / yr'], ['ins', 'Insurance / mo'], ['flood', 'Flood / mo'], ['hoa', 'HOA / mo'], ['dpa', 'Down payment assistance'], ['sellerCredit', 'Seller-paid costs']] as const).map(([k, l]) =>
        <div key={k}><Label htmlFor={`ml-${k}`} className="text-xs">{l}</Label><Input id={`ml-${k}`} type="number" value={s[k]} onChange={(e) => set(k, +e.target.value)} /></div>)}</div>
      <div className="grid gap-3 grid-cols-2 md:grid-cols-4 mt-4">
        <Kpi label="Down payment" value={usd(m.down)} /><Kpi label="Base loan" value={usd(m.baseLoan)} /><Kpi label="Financed upfront fee" value={usd(m.upfrontFee)} /><Kpi label="Total loan" value={usd(m.totalLoan)} />
        <Kpi label="Principal & interest" value={usd(m.pi, 2)} /><Kpi label="Taxes / mo" value={usd(m.tax, 2)} /><Kpi label="Mortgage insurance / mo" value={usd(m.mi, 2)} />
        <Kpi label="Total housing payment" value={usd(m.housing, 2)} sub={{ green: 'At or under preferred before tax', amber: 'Above preferred, within ceiling before tax', red: 'Above your ceiling before tax' }[paymentBand(beforeTax(m.housing, m.tax), G.preferredMortgage, G.ceilingMortgage)]} />
        <Kpi label="Headroom to ceiling" value={usd(G.ceilingMortgage - beforeTax(m.housing, m.tax), 2)} sub="Before property tax" /><Kpi label="Loan-to-value" value={`${m.ltv}%`} /><Kpi label="Front-end ratio" value={`${m.frontEnd}%`} /><Kpi label="Back-end DTI" value={`${m.backEnd}%`} />
        <Kpi label="Total interest" value={usd(m.totalInterest)} />{contract && known(quotedCash) && s.price === start ? <Kpi label="Est. cash to close" value={usd(quotedCash, 2)} sub="From your Loan Estimate on Cash-to-Close" /> : <Kpi label="Est. cash to close" value={usd(cash)} sub="Down + ~3% closing, less credits/assistance" />}
      </div>
    </Section>
    <Section title="Purchasing power matrix" intro={`Highest price where the loan and insurance, before property tax, stay at or under your ${usd(G.ceilingMortgage)} ceiling. Green = also within ${usd(G.preferredMortgage)} preferred.`}>
      <div className="overflow-x-auto"><table className="text-xs w-full"><thead><tr><th className="p-1 text-left">Rate</th>{downs.map((d) => <th key={d} className="p-1">{d}% down</th>)}</tr></thead>
        <tbody>{rates.map((r) => (<tr key={r} className="border-t border-border/30"><td className="p-1 font-medium">{r}%</td>{downs.map((d) => {
          const base = { downPct: d, ratePct: r, termYears: s.term, upfrontMiPct: d >= 20 ? 0 : s.ufmip, annualMiPct: d >= 20 ? 0 : s.mi, monthlyInsurance: s.ins, taxRatePct: 0 };
          const p = maxAffordablePrice(base, G.ceilingMortgage); const pp = maxAffordablePrice(base, G.preferredMortgage);
          return <td key={d} className="p-1 text-center"><span className="text-emerald-500">{usd(pp)}</span><br /><span className="text-amber-500">{usd(p)}</span></td>; })}</tr>))}</tbody></table></div>
      <p className="text-[11px] text-muted-foreground mt-2">Top number: preferred payment. Bottom: absolute ceiling. Does not assume a future refinance.</p>
    </Section>
    <Section title="Amortization (yearly)"><ResponsiveContainer width="100%" height={200}><LineChart data={amort}><CartesianGrid strokeOpacity={0.15} /><XAxis dataKey="year" /><YAxis tickFormatter={(v) => `$${Math.round(v / 1000)}k`} /><Tooltip formatter={(v: number) => usd(v)} /><Line dataKey="balance" stroke="#14b8a6" dot={false} /><Line dataKey="interest" stroke="#f97316" dot={false} /></LineChart></ResponsiveContainer></Section>
  </div>);
}
