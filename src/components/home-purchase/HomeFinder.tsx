// Home Finder: shortlist the household's tracked homes against must-haves, payment limits and comparable sales.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CheckCircle2, XCircle, HelpCircle, Plus, Trash2, Copy, Loader2, ExternalLink } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useHpcSheet } from '@/hooks/use-hpc';
import { FieldInput, newId, type Field, type Row } from '@/components/home-purchase/RecordTable';
import { MAX_COMPARE } from '@/lib/homePurchase/compareSelection';
import type { Guardrails } from '@/lib/homePurchase/defaults';
import {
  DEFAULT_FINDER_CRITERIA, REVIEW_STATUSES, REQ_LABEL, VERDICT_LABEL, MIN_COMPS, evaluateHome, rankHomes, monthlyPayment, finderCashToClose,
  compEstimate, pricePerSqft, renovationSummary, listingKey,
  type FinderCriteria, type PaymentScenario, type Comp, type Renovation, type ReqStatus, type PaymentVerdict,
} from '@/lib/homePurchase/homeFinder';
import Feasibility, { FEASIBILITY_BUCKET } from '@/components/home-purchase/Feasibility';
import type { FeasibilityProject } from '@/lib/homePurchase/feasibility';

type Provider = { value: number | null; low: number | null; high: number | null; source: string; retrievedOn: string };
interface FinderState {
  criteria: FinderCriteria; review: Record<string, string>; scenarios: Record<string, PaymentScenario[]>;
  comps: Record<string, Comp[]>; reno: Record<string, Renovation>; provider: Record<string, Provider>;
}
const EMPTY: FinderState = { criteria: DEFAULT_FINDER_CRITERIA, review: {}, scenarios: {}, comps: {}, reno: {}, provider: {} };
const EMPTY_RENO: Renovation = { items: [] };
const SAMPLE = '2985 Albrecht Avenue';
const SAMPLE_ITEMS = ['Enclosed front porch', 'Pergola with hot tub', 'Outdoor kitchen'];

const usd = (n: number | null | undefined, d = 0) => (typeof n === 'number' && Number.isFinite(n)
  ? n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: d, minimumFractionDigits: d }) : '—');
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${usd(Math.abs(n), 2)}`;
const reqClass: Record<ReqStatus, string> = { MEETS: 'bg-emerald-600 text-white', VERIFY: 'bg-amber-500 text-black', FAILS: 'bg-red-600 text-white' };
const overallLabel: Record<ReqStatus, string> = { MEETS: 'Confirmed match', VERIFY: 'Needs verification', FAILS: 'Does not meet' };
const verdictClass: Record<PaymentVerdict, string> = { WITHIN_PREFERRED: 'bg-emerald-600 text-white', WITHIN_MAX: 'bg-amber-500 text-black', ABOVE_MAX: 'bg-red-600 text-white' };
const ReqIcon = ({ s }: { s: ReqStatus }) => s === 'MEETS' ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" /> : s === 'FAILS' ? <XCircle className="h-4 w-4 shrink-0 text-red-500" /> : <HelpCircle className="h-4 w-4 shrink-0 text-amber-500" />;
const title = (p: Row) => p.nickname || p.address || p.listingUrl || 'Unnamed home';
const selectClass = 'h-9 rounded-md border border-input bg-background px-2 text-sm';

const CRITERIA_FIELDS: Field[] = [
  { key: 'searchArea', label: 'Search area' }, { key: 'radiusMiles', label: 'Search radius (miles)', type: 'number' },
  { key: 'maxPrice', label: 'Asking price cap ($)', type: 'number' }, { key: 'minSqft', label: 'Minimum living area (sq ft)', type: 'number' },
  { key: 'preferSqft', label: 'Preferred living area (sq ft)', type: 'number' }, { key: 'minBeds', label: 'Minimum bedrooms', type: 'number' },
  { key: 'minBaths', label: 'Minimum bathrooms', type: 'number' }, { key: 'minCovered', label: 'Covered parking spaces', type: 'number' },
  { key: 'preferYardAcres', label: 'Preferred usable yard (acres)', type: 'number' }, { key: 'bonusYardAcres', label: 'Bonus usable yard (acres)', type: 'number' },
  { key: 'preferredPayment', label: 'Preferred monthly payment, before tax ($)', type: 'number' }, { key: 'maxPayment', label: 'Maximum monthly payment, before tax ($)', type: 'number' },
];
const HOME_FIELDS: Field[] = [
  { key: 'address', label: 'Street address' }, { key: 'city', label: 'City, state, ZIP' }, { key: 'listingUrl', label: 'Listing link' },
  { key: 'askingPrice', label: 'Asking price', type: 'number' }, { key: 'sqft', label: 'Finished living area (sq ft)', type: 'number' },
  { key: 'beds', label: 'Bedrooms', type: 'number' }, { key: 'baths', label: 'Full baths', type: 'number' }, { key: 'halfBaths', label: 'Half baths', type: 'number' },
  { key: 'coveredParking', label: 'Covered parking spaces', type: 'number', hint: 'Garage plus covered carport' },
  { key: 'lotAcres', label: 'Recorded lot size (acres)', type: 'number' }, { key: 'usableYardAcres', label: 'Usable yard (acres)', type: 'number', hint: 'Your own estimate after seeing it' },
  { key: 'style', label: 'Style', type: 'select', options: ['Ranch', 'Split-level', 'Bi-level', 'Two-story', 'Cape Cod', 'Other'] },
  { key: 'basement', label: 'Basement type', type: 'select', options: ['Full', 'Partial', 'Crawl', 'Slab', 'Walk-out'] },
  { key: 'annualTax', label: 'Annual property taxes', type: 'number' }, { key: 'hoa', label: 'HOA $/mo', type: 'number' }, { key: 'notes', label: 'Notes', type: 'textarea' },
];
const PAYMENT_FIELDS: Field[] = [
  { key: 'price', label: 'Purchase price', type: 'number' }, { key: 'down', label: 'Down payment ($)', type: 'number' }, { key: 'ratePct', label: 'Interest rate (%)', type: 'number' },
  { key: 'termYears', label: 'Term (years)', type: 'number' }, { key: 'annualTax', label: 'Annual property taxes', type: 'number' },
  { key: 'annualInsurance', label: 'Homeowners insurance (per year)', type: 'number' }, { key: 'monthlyMi', label: 'Mortgage insurance (per month)', type: 'number' },
  { key: 'financedUpfrontMi', label: 'Financed upfront mortgage insurance', type: 'number', hint: 'Added to the loan; leave blank if none' }, { key: 'hoa', label: 'HOA dues (per month)', type: 'number' },
];
const CASH_FIELDS: Field[] = [
  { key: 'closingCosts', label: 'Closing costs', type: 'number' }, { key: 'prepaids', label: 'Prepaids', type: 'number' },
  { key: 'sellerCredits', label: 'Seller credits', type: 'number' }, { key: 'earnestPaid', label: 'Earnest money already paid', type: 'number' },
];
const COMP_FIELDS: Field[] = [
  { key: 'address', label: 'Address' }, { key: 'price', label: 'Price', type: 'number' }, { key: 'saleDate', label: 'Date', type: 'date' },
  { key: 'distance', label: 'Distance (miles)', type: 'number' }, { key: 'sqft', label: 'Living area (sq ft)', type: 'number' }, { key: 'beds', label: 'Beds', type: 'number' },
  { key: 'baths', label: 'Baths', type: 'number' }, { key: 'parking', label: 'Covered parking', type: 'number' }, { key: 'lotAcres', label: 'Lot (acres)', type: 'number' },
  { key: 'condition', label: 'Condition' }, { key: 'source', label: 'Source' },
];

function Panel({ title: t, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return <Card className="border-border/50 bg-card/70 backdrop-blur"><CardHeader className="pb-2"><CardTitle className="text-lg">{t}</CardTitle>{intro && <p className="text-sm text-muted-foreground">{intro}</p>}</CardHeader><CardContent>{children}</CardContent></Card>;
}
function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="rounded-lg border border-border/50 bg-card/50 p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p><p className="text-lg font-bold">{value}</p>{sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}</div>;
}
function Grid({ fields, value, onChange }: { fields: Field[]; value: Record<string, any>; onChange: (k: string, v: any) => void }) {
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{fields.map((f) => <FieldInput key={f.key} f={f} value={value[f.key]} onChange={(v) => onChange(f.key, v)} />)}</div>;
}

export default function HomeFinder({ rows, setRows, G, compareSel, onToggleCompare, compareMsg }: {
  rows: Row[]; setRows: (fn: (r: Row[]) => Row[]) => void; G: Guardrails; compareSel: string[]; onToggleCompare: (id: string) => void; compareMsg: string;
}) {
  const sheet = useHpcSheet<FinderState>('finder', EMPTY);
  // Feasibility is its own worksheet so it never mixes with renovation cost or resale estimates.
  const feas = useHpcSheet<Record<string, FeasibilityProject[]>>('feasibility', {});
  const setFeas = (id: string, fn: (l: FeasibilityProject[]) => FeasibilityProject[]) => feas.setValue((prev) => ({ ...(prev ?? {}), [id]: fn(prev?.[id] ?? []) }));
  const S: FinderState = { ...EMPTY, ...sheet.value, criteria: { ...DEFAULT_FINDER_CRITERIA, ...sheet.value?.criteria } };
  const patch = (fn: (s: FinderState) => Partial<FinderState>) => sheet.setValue((prev) => { const cur = { ...EMPTY, ...prev }; return { ...cur, ...fn(cur) }; });
  const C = S.criteria;
  const [params, setParams] = useSearchParams();
  const setParam = (k: string, v: string) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const q = params.get('q') ?? ''; const priceMax = params.get('max') ?? ''; const statusFilter = params.get('status') ?? ''; const selectedId = params.get('home');
  const [entry, setEntry] = useState('');
  const [lookup, setLookup] = useState<{ busy: boolean; message: string }>({ busy: false, message: '' });
  const rentcast = useQuery({ queryKey: ['home-finder-comps-status'], staleTime: 300000, queryFn: async () => {
    const { data, error } = await supabase.functions.invoke('home-finder-comps', { body: { check: true } });
    return !error && data?.configured === true;
  } });

  const reviewOf = (id: string) => S.review[id] ?? 'New';
  const ranked = rankHomes(rows, C).filter(({ home }) => {
    const text = `${home.address ?? ''} ${home.city ?? ''} ${home.nickname ?? ''}`.toLowerCase();
    return (!q || text.includes(q.toLowerCase())) && (!priceMax || (typeof home.askingPrice === 'number' && home.askingPrice <= +priceMax)) && (!statusFilter || reviewOf(home.id) === statusFilter);
  });
  const current = rows.find((r) => r.id === selectedId) ?? null;
  const updateHome = (id: string, k: string, v: any) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [k]: v } : r)));

  const addHome = (text: string, sample = false) => {
    const value = text.trim(); if (!value) return;
    const isUrl = /^https?:\/\//i.test(value); const id = newId();
    setRows((rs) => [...rs, { id, status: 'Discovered', ...(isUrl ? { listingUrl: value } : { address: value }) }]);
    if (sample) patch((s) => ({ reno: { ...s.reno, [id]: { items: SAMPLE_ITEMS.map((name) => ({ id: newId(), name, cost: null })) } } }));
    setEntry(''); setParam('home', id);
  };
  const removeHome = (id: string) => {
    setRows((rs) => rs.filter((r) => r.id !== id));
    const drop = <T,>(m: Record<string, T>) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== id));
    patch((s) => ({ review: drop(s.review), scenarios: drop(s.scenarios), comps: drop(s.comps), reno: drop(s.reno), provider: drop(s.provider) }));
    const docs = (feas.value?.[id] ?? []).map((p) => p.document?.path).filter(Boolean) as string[];
    if (docs.length) void supabase.storage.from(FEASIBILITY_BUCKET).remove(docs);
    if (feas.value?.[id]) feas.setValue((prev) => drop(prev ?? {}));
  };
  const hasSample = rows.some((r) => listingKey(r.address) === listingKey(SAMPLE));

  // ----- Selected home helpers -----
  const scenarios = current ? S.scenarios[current.id] ?? [] : [];
  const [scenarioId, setScenarioId] = useState<string | null>(null);
  const scenario = scenarios.find((s) => s.id === scenarioId) ?? scenarios[0] ?? null;
  const setScenarios = (id: string, fn: (list: PaymentScenario[]) => PaymentScenario[]) => patch((s) => ({ scenarios: { ...s.scenarios, [id]: fn(s.scenarios[id] ?? []) } }));
  const startScenario = (p: Row) => {
    const price = typeof p.askingPrice === 'number' ? p.askingPrice : null;
    const down = price !== null ? Math.round(price * G.downPct) / 100 : null; const base = price !== null && down !== null ? price - down : null;
    const sc: PaymentScenario = { id: newId(), name: 'Asking price', price, down, ratePct: G.quotedRate, termYears: G.termYears,
      annualTax: typeof p.annualTax === 'number' ? p.annualTax : null, annualInsurance: typeof p.insuranceMonthly === 'number' ? p.insuranceMonthly * 12 : null,
      monthlyMi: base !== null ? Math.round((base * G.annualMiPct) / 12) / 100 : null, financedUpfrontMi: base !== null ? Math.round(base * G.upfrontMiPct) / 100 : null,
      hoa: typeof p.hoa === 'number' ? p.hoa : null };
    setScenarios(p.id, (l) => [...l, sc]); setScenarioId(sc.id);
  };
  const comps = current ? S.comps[current.id] ?? [] : [];
  const setComps = (id: string, fn: (list: Comp[]) => Comp[]) => patch((s) => ({ comps: { ...s.comps, [id]: fn(s.comps[id] ?? []) } }));
  const reno = current ? S.reno[current.id] ?? EMPTY_RENO : EMPTY_RENO;
  const setReno = (id: string, fn: (r: Renovation) => Renovation) => patch((s) => ({ reno: { ...s.reno, [id]: fn(s.reno[id] ?? EMPTY_RENO) } }));

  const fetchComps = async (p: Row) => {
    const address = [p.address, p.city].filter(Boolean).join(', ');
    if (address.length < 5) { setLookup({ busy: false, message: 'Enter the street address first.' }); return; }
    setLookup({ busy: true, message: '' });
    const { data, error } = await supabase.functions.invoke('home-finder-comps', { body: { address } });
    if (error || data?.error) { setLookup({ busy: false, message: data?.error ?? 'The lookup did not complete. Your manual comps are unchanged.' }); return; }
    const found: Comp[] = (data.comps ?? []).map((c: any) => ({ id: newId(), kind: /^active$/i.test(c.listingStatus ?? '') ? 'active' : 'sold', address: c.address, price: c.price, saleDate: c.date,
      distance: c.distance, sqft: c.sqft, beds: c.beds, baths: c.baths, lotAcres: c.lotAcres, condition: 'Listing record — sale price not confirmed', source: data.source, retrievedOn: data.retrievedOn, verified: false, included: false }));
    setComps(p.id, (list) => { const have = new Set(list.map((c) => listingKey(c.address))); return [...list, ...found.filter((c) => c.address && !have.has(listingKey(c.address)))]; });
    patch((s) => ({ provider: { ...s.provider, [p.id]: { ...data.providerEstimate, source: data.source, retrievedOn: data.retrievedOn } } }));
    setLookup({ busy: false, message: found.length < MIN_COMPS ? `Only ${found.length} comparable${found.length === 1 ? '' : 's'} returned — this estimate needs more evidence. Add verified sales by hand.` : `${found.length} comparables retrieved. Tick the ones to include.` });
  };

  const paymentFor = (id: string) => { const s = (S.scenarios[id] ?? [])[0]; return s ? monthlyPayment(s, C) : null; };
  const compared = compareSel.map((id) => rows.find((r) => r.id === id)).filter(Boolean) as Row[];

  const CompList = ({ kind, label, empty }: { kind: Comp['kind']; label: string; empty: string }) => {
    if (!current) return null;
    const list = comps.filter((c) => c.kind === kind);
    return (<div className="space-y-2">
      <h3 className="text-sm font-semibold">{label}</h3>
      {list.length === 0 && <p className="text-sm text-muted-foreground">{empty}</p>}
      {list.map((c) => { const ppsf = pricePerSqft(c); const set = (k: string, v: any) => setComps(current.id, (l) => l.map((x) => (x.id === c.id ? { ...x, [k]: v } : x))); return (
        <div key={c.id} className="rounded-lg border border-border/50 bg-card/50 p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium">{c.address || 'New entry'}</p>
            <Badge variant="outline">{ppsf !== null ? `${usd(ppsf, 2)} / sq ft` : 'Price per sq ft unknown'}</Badge>
            <Badge className={c.verified ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-black'}>{c.verified ? 'Verified price' : 'Unverified price'}</Badge>
            {c.retrievedOn && <span className="text-[11px] text-muted-foreground">{c.source}, retrieved {c.retrievedOn}</span>}
            <Button variant="ghost" size="sm" className="ml-auto" aria-label={`Delete ${c.address || 'entry'}`} onClick={() => setComps(current.id, (l) => l.filter((x) => x.id !== c.id))}><Trash2 className="h-4 w-4" /></Button>
          </div>
          <Grid fields={COMP_FIELDS} value={c} onChange={set} />
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={!!c.verified} onChange={(e) => set('verified', e.target.checked)} />A source confirms the recorded price</label>
            {kind === 'sold' && <label className="flex items-center gap-2"><input type="checkbox" checked={!!c.included} onChange={(e) => set('included', e.target.checked)} />Include in my estimate</label>}
            {kind === 'sold' && <label className="flex items-center gap-2"><input type="checkbox" checked={!!c.afterRepair} onChange={(e) => set('afterRepair', e.target.checked)} />Reflects the finished (after-repair) condition</label>}
          </div>
        </div>); })}
      <Button variant="outline" size="sm" onClick={() => setComps(current.id, (l) => [...l, { id: newId(), kind, included: kind === 'sold', verified: false }])}><Plus className="h-4 w-4 mr-1" />Add {kind === 'sold' ? 'a closed sale' : 'an active listing'}</Button>
    </div>);
  };

  const detail = current && (() => {
    const result = evaluateHome(current, C);
    const pay = scenario ? monthlyPayment(scenario, C) : null; const cash = scenario ? finderCashToClose(scenario) : null;
    const now = compEstimate(comps, current.sqft, false); const after = compEstimate(comps, current.sqft, true);
    const basis = scenario?.price ?? current.askingPrice ?? null; const rs = renovationSummary(reno, basis);
    const provider = S.provider[current.id];
    return (
      <Panel title={title(current)} intro="Enter or correct anything by hand. Blank means unknown — nothing is guessed.">
        <Tabs defaultValue="facts">
          <TabsList className="flex flex-wrap h-auto"><TabsTrigger value="facts">Facts & fit</TabsTrigger><TabsTrigger value="payment">Payment & cash</TabsTrigger><TabsTrigger value="comps">Comparable sales</TabsTrigger><TabsTrigger value="reno">After-repair</TabsTrigger><TabsTrigger value="feasibility">Feasibility</TabsTrigger></TabsList>

          <TabsContent value="facts" className="space-y-4">
            <Grid fields={HOME_FIELDS} value={current} onChange={(k, v) => updateHome(current.id, k, v)} />
            {current.listingUrl && <a className="inline-flex items-center gap-1 text-sm underline" href={current.listingUrl} target="_blank" rel="noopener noreferrer">Open the original listing<ExternalLink className="h-3 w-3" /></a>}
            <ul className="space-y-1">{result.checks.map((k) => <li key={k.key} className="flex items-start gap-2 text-sm"><ReqIcon s={k.status} /><span><span className="font-medium">{k.label}{k.preference ? ' (preference)' : ''}: {REQ_LABEL[k.status]}</span> — {k.reason}</span></li>)}</ul>
          </TabsContent>

          <TabsContent value="payment" className="space-y-4">
            {!scenario ? <div className="space-y-2"><p className="text-sm text-muted-foreground">Start with the asking price and your saved loan settings ({G.downPct}% down, {G.quotedRate}%, {G.termYears} years). Every number stays editable.</p><Button size="sm" onClick={() => startScenario(current)}>Start a payment scenario</Button></div> : <>
              <div className="flex flex-wrap items-center gap-2">
                {scenarios.map((s) => <Button key={s.id} size="sm" variant={s.id === scenario.id ? 'default' : 'outline'} onClick={() => setScenarioId(s.id)}>{s.name || 'Scenario'}</Button>)}
                <Button size="sm" variant="ghost" onClick={() => { const copy = { ...scenario, id: newId(), name: `${scenario.name} (copy)` }; setScenarios(current.id, (l) => [...l, copy]); setScenarioId(copy.id); }}><Copy className="h-4 w-4 mr-1" />Copy as new scenario</Button>
                {scenarios.length > 1 && <Button size="sm" variant="ghost" onClick={() => { setScenarios(current.id, (l) => l.filter((s) => s.id !== scenario.id)); setScenarioId(null); }}><Trash2 className="h-4 w-4 mr-1" />Delete this scenario</Button>}
              </div>
              {(() => { const set = (k: string, v: any) => setScenarios(current.id, (l) => l.map((s) => (s.id === scenario.id ? { ...s, [k]: v } : s))); return <>
                <div className="max-w-xs"><Label htmlFor="scenario-name" className="text-xs">Scenario name</Label><Input id="scenario-name" value={scenario.name} onChange={(e) => set('name', e.target.value)} /></div>
                <Grid fields={PAYMENT_FIELDS} value={scenario} onChange={set} />
                {pay && <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {pay.verdict ? <Badge className={verdictClass[pay.verdict]}>{VERDICT_LABEL[pay.verdict]}</Badge> : <Badge variant="outline">Enter price, down payment, rate and term</Badge>}
                    {!pay.complete && <Badge className="bg-amber-500 text-black">Incomplete total</Badge>}
                  </div>
                  <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
                    <Stat label={pay.complete ? 'Total monthly payment' : 'Monthly payment so far'} value={usd(pay.total, 2)} sub={`Loan amount ${usd(pay.loan)}`} />
                    <Stat label={`Versus ${usd(C.preferredPayment)} preferred`} value={signed(pay.vsPreferred)} sub="Before property tax" /><Stat label={`Versus ${usd(C.maxPayment)} maximum`} value={signed(pay.vsMax)} sub="Before property tax" />
                    <Stat label="Principal & interest" value={usd(pay.parts.pi, 2)} /><Stat label="Property taxes" value={usd(pay.parts.tax, 2)} /><Stat label="Homeowners insurance" value={usd(pay.parts.insurance, 2)} />
                    <Stat label="Mortgage insurance" value={usd(pay.parts.mi, 2)} /><Stat label="HOA dues" value={usd(pay.parts.hoa, 2)} />
                  </div>
                  {!pay.complete && <p className="text-sm text-amber-500">Still missing: {pay.missing.join(', ')}.</p>}
                </div>}
                <h3 className="text-sm font-semibold pt-2">Cash to close</h3>
                <Grid fields={CASH_FIELDS} value={scenario} onChange={set} />
                {cash && <div className="flex flex-wrap items-center gap-3"><Stat label={cash.complete ? 'Estimated cash to close' : 'Cash to close so far'} value={usd(cash.total, 2)} sub="Down payment + closing costs + prepaids − seller credits − earnest money paid" />
                  {!cash.complete && <p className="text-sm text-amber-500">Incomplete — still missing: {cash.missing.join(', ')}.</p>}</div>}
              </>; })()}
            </>}
          </TabsContent>

          <TabsContent value="comps" className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              <Stat label="My comp estimate — current condition" value={now.mid !== null ? usd(now.mid) : '—'} sub={now.count ? `${now.count} selected sale${now.count === 1 ? '' : 's'} at ${usd(now.avgPpsf, 2)}/sq ft; range ${usd(now.low)}–${usd(now.high)}${now.unverified ? `; ${now.unverified} unverified` : ''}` : 'Select closed sales below'} />
              <Stat label="My comp estimate — after repair" value={after.mid !== null ? usd(after.mid) : '—'} sub={after.count ? `${after.count} finished-condition sale${after.count === 1 ? '' : 's'}; range ${usd(after.low)}–${usd(after.high)}` : 'Mark sales that reflect the finished condition'} />
              <Stat label="Provider Estimate" value={provider?.value != null ? usd(provider.value) : '—'} sub={provider ? `${provider.source} automated estimate, retrieved ${provider.retrievedOn}; range ${usd(provider.low)}–${usd(provider.high)}` : 'None retrieved'} />
            </div>
            {now.needsMoreEvidence && <p className="text-sm text-amber-500">Needs more evidence: fewer than {MIN_COMPS} selected closed sales with a price and living area{typeof current.sqft !== 'number' ? ', and this home’s living area is blank' : ''}.</p>}
            {typeof current.askingPrice === 'number' && now.mid !== null && <p className="text-sm">Asking price is {signed(current.askingPrice - now.mid)} against your current-condition estimate.</p>}
            <div className="flex flex-wrap items-center gap-2">
              {rentcast.data ? <Button size="sm" disabled={lookup.busy} onClick={() => fetchComps(current)}>{lookup.busy && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Get Comparable Sales</Button>
                : <p className="text-sm text-muted-foreground">Automatic lookups are off until a RentCast key is added. Everything here works with manual entry.</p>}
              {lookup.message && <p className="text-sm">{lookup.message}</p>}
            </div>
            {CompList({ kind: 'sold', label: 'Closed sales', empty: 'No closed sales entered yet.' })}
            {CompList({ kind: 'active', label: 'Active listings (not used in estimates)', empty: 'No active listings entered yet.' })}
          </TabsContent>

          <TabsContent value="reno" className="space-y-4">
            <div className="space-y-2">{reno.items.map((it) => { const set = (k: string, v: any) => setReno(current.id, (r) => ({ ...r, items: r.items.map((x) => (x.id === it.id ? { ...x, [k]: v } : x)) })); return (
              <div key={it.id} className="flex flex-wrap items-end gap-2">
                <div className="grow min-w-[12rem]"><Label htmlFor={`reno-n-${it.id}`} className="text-xs">Renovation item</Label><Input id={`reno-n-${it.id}`} value={it.name} onChange={(e) => set('name', e.target.value)} /></div>
                <div className="w-40"><Label htmlFor={`reno-c-${it.id}`} className="text-xs">Cost</Label><Input id={`reno-c-${it.id}`} type="number" placeholder="Unknown" value={it.cost ?? ''} onChange={(e) => set('cost', e.target.value === '' ? null : +e.target.value)} /></div>
                <Button variant="ghost" size="sm" aria-label={`Delete ${it.name || 'item'}`} onClick={() => setReno(current.id, (r) => ({ ...r, items: r.items.filter((x) => x.id !== it.id) }))}><Trash2 className="h-4 w-4" /></Button>
              </div>); })}
              <Button variant="outline" size="sm" onClick={() => setReno(current.id, (r) => ({ ...r, items: [...r.items, { id: newId(), name: '', cost: null }] }))}><Plus className="h-4 w-4 mr-1" />Add renovation item</Button>
            </div>
            <Grid fields={[{ key: 'contingency', label: 'Contingency ($)', type: 'number' }, { key: 'arvLow', label: 'After-repair value — low', type: 'number' }, { key: 'arvHigh', label: 'After-repair value — high', type: 'number' }]}
              value={reno} onChange={(k, v) => setReno(current.id, (r) => ({ ...r, [k]: v }))} />
            <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
              <Stat label="Itemized renovation" value={usd(rs.repairs)} /><Stat label={rs.complete ? 'Total investment' : 'Total investment so far'} value={usd(rs.investment)} />
              <Stat label="Low value minus investment" value={rs.diffLow !== null ? signed(rs.diffLow) : '—'} /><Stat label="High value minus investment" value={rs.diffHigh !== null ? signed(rs.diffHigh) : '—'} />
            </div>
            {rs.unpriced.length > 0 && <p className="text-sm text-amber-500">Incomplete — no cost yet for: {rs.unpriced.join(', ')}.</p>}
            <ul className="text-xs text-muted-foreground list-disc pl-5 space-y-0.5">
              <li>Purchase price: {basis != null ? `${usd(basis)} from ${scenario ? `the “${scenario.name}” payment scenario` : 'the asking price'}` : 'not entered yet'}.</li>
              <li>Total investment = purchase price + itemized renovation + contingency. Closing and holding costs are not included.</li>
              <li>After-repair value range is your own estimate{after.count ? `; your ${after.count} finished-condition comp${after.count === 1 ? '' : 's'} indicate ${usd(after.low)}–${usd(after.high)}` : '; no finished-condition comps selected yet'}.</li>
            </ul>
          </TabsContent>

          <TabsContent value="feasibility">
            <Feasibility homeId={current.id} projects={feas.value?.[current.id] ?? []} onChange={(fn) => setFeas(current.id, fn)} />
          </TabsContent>
        </Tabs>
      </Panel>);
  })();

  return (<div className="space-y-4">
    <Panel title="Home Finder" intro="Three questions for every home: does it meet your requirements, does the payment fit, and do recent sales support the price? Shared with your household.">
      <details><summary className="cursor-pointer text-sm font-medium">My requirements — under {usd(C.maxPrice)}, {C.minSqft}+ sq ft, {C.minBeds}+ bed, {C.minBaths}+ bath, {C.minCovered} covered spaces, within {C.radiusMiles} miles</summary>
        <div className="pt-3"><Grid fields={CRITERIA_FIELDS} value={C} onChange={(k, v) => { if (v !== null && v !== '') patch((s) => ({ criteria: { ...DEFAULT_FINDER_CRITERIA, ...s.criteria, [k]: v } })); }} /></div>
      </details>
      <form className="flex flex-wrap items-end gap-2 mt-4" onSubmit={(e) => { e.preventDefault(); addHome(entry); }}>
        <div className="grow min-w-[16rem]"><Label htmlFor="finder-add" className="text-xs">Add a home by address or listing link</Label><Input id="finder-add" value={entry} onChange={(e) => setEntry(e.target.value)} placeholder="123 Main St, Akron, OH or https://…" /></div>
        <Button type="submit" size="sm"><Plus className="h-4 w-4 mr-1" />Add home</Button>
        {!hasSample && <Button type="button" size="sm" variant="outline" onClick={() => addHome(SAMPLE, true)}>Add {SAMPLE} as a sample</Button>}
      </form>
    </Panel>

    <Panel title="My shortlist" intro="Confirmed matches come first, then homes that still need parking, yard or other facts verified.">
      <div className="grid gap-3 sm:grid-cols-3 mb-3">
        <div><Label htmlFor="finder-q" className="text-xs">Location</Label><Input id="finder-q" value={q} onChange={(e) => setParam('q', e.target.value)} placeholder="City, street or nickname" /></div>
        <div><Label htmlFor="finder-max" className="text-xs">Price up to</Label><Input id="finder-max" type="number" value={priceMax} onChange={(e) => setParam('max', e.target.value)} placeholder="Any" /></div>
        <div><Label htmlFor="finder-status" className="text-xs">Review status</Label><select id="finder-status" className={`w-full ${selectClass}`} value={statusFilter} onChange={(e) => setParam('status', e.target.value)}><option value="">All</option>{REVIEW_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></div>
      </div>
      {compareMsg && <p className="text-sm text-amber-500 mb-2">{compareMsg}</p>}
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">No homes saved yet. Add one above.</p> : ranked.length === 0 ? <p className="text-sm text-muted-foreground">No saved homes match these filters.</p> : (
        <ul className="space-y-2">{ranked.map(({ home, result }) => { const failing = result.checks.filter((k) => k.status !== 'MEETS'); return (
          <li key={home.id} className={`rounded-lg border p-3 ${home.id === current?.id ? 'border-primary' : 'border-border/50'} bg-card/50`}>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="text-left font-semibold underline-offset-2 hover:underline" onClick={() => setParam('home', home.id)}>{title(home)}</button>
              <Badge className={reqClass[result.overall]}>{overallLabel[result.overall]}</Badge>
              <span className="text-sm text-muted-foreground">{typeof home.askingPrice === 'number' ? usd(home.askingPrice) : 'Price not entered'}</span>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <select aria-label={`Review status for ${title(home)}`} className={selectClass} value={reviewOf(home.id)} onChange={(e) => patch((s) => ({ review: { ...s.review, [home.id]: e.target.value } }))}>{REVIEW_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
                <Button size="sm" variant={compareSel.includes(home.id) ? 'default' : 'outline'} onClick={() => onToggleCompare(home.id)}>{compareSel.includes(home.id) ? 'Comparing' : 'Compare'}</Button>
                <Button size="sm" variant="ghost" aria-label={`Delete ${title(home)}`} onClick={() => { if (window.confirm(`Remove ${title(home)} from your saved homes? This also removes it from the Tracker.`)) removeHome(home.id); }}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">{(failing.length ? failing : result.checks).map((k) => <li key={k.key} className="flex items-start gap-2 text-xs"><ReqIcon s={k.status} /><span>{k.label}: {k.reason}</span></li>)}</ul>
          </li>); })}</ul>)}
    </Panel>

    {detail}

    {compared.length > 0 && <Panel title={`Side-by-side comparison (${compared.length}/${MAX_COMPARE})`} intro="Payment uses each home’s first saved scenario.">
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className="p-2 text-left">&nbsp;</th>{compared.map((p) => <th key={p.id} className="p-2 text-left">{title(p)}</th>)}</tr></thead>
        <tbody>
          {([['Overall', (p: Row) => overallLabel[evaluateHome(p, C).overall]], ['Review status', (p: Row) => reviewOf(p.id)], ['Asking price', (p: Row) => usd(p.askingPrice)],
            ['Monthly payment', (p: Row) => { const m = paymentFor(p.id); return m ? `${usd(m.total, 2)}${m.complete ? '' : ' (incomplete)'}` : '—'; }],
            ['Budget result', (p: Row) => { const m = paymentFor(p.id); return m?.verdict ? VERDICT_LABEL[m.verdict] : '—'; }],
            ['Comp estimate', (p: Row) => usd(compEstimate(S.comps[p.id] ?? [], p.sqft).mid)]] as [string, (p: Row) => string][]).map(([label, fn]) =>
            <tr key={label} className="border-t border-border/30"><td className="p-2 font-medium">{label}</td>{compared.map((p) => <td key={p.id} className="p-2">{fn(p)}</td>)}</tr>)}
          {evaluateHome({}, C).checks.map((k) => <tr key={k.key} className="border-t border-border/30"><td className="p-2 font-medium">{k.label}</td>{compared.map((p) => { const c = evaluateHome(p, C).checks.find((x) => x.key === k.key)!; return <td key={p.id} className="p-2"><span className="flex items-start gap-1"><ReqIcon s={c.status} />{REQ_LABEL[c.status]}</span></td>; })}</tr>)}
        </tbody></table></div>
    </Panel>}
  </div>);
}
