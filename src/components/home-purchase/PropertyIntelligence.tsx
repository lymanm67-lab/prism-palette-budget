import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { toast } from 'sonner';
import { ChevronDown, ExternalLink, Loader2, Search, Shield, CloudRain, History, TrendingDown, Scale, Droplets, Building2 } from 'lucide-react';
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip } from 'recharts';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FieldInput, RecordTable, type Field, type Row } from './RecordTable';
import { available, daysOnMarket, priceChange, dropFrequency, saleToList, ohioAssessment, crimeComparison, climateScore, mergeIntelligence, monthsOfInventory, marketBalance, pricePerSquareFoot, percentVsMedian, concessionFrequency, taxTrend, reassessmentRisk, ownershipOverlay, environmentGaps, leverageIndex, type PropertyIntelligence as Intelligence, type Observation } from '@/lib/homePurchase/propertyIntelligence';

const usd = (n: unknown) => available(n) ? n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }) : 'Unknown';
const pct = (n: number | null) => n === null ? 'Unknown' : `${n.toFixed(1)}%`;
const safeLink = (url: unknown) => typeof url === 'string' && /^https:\/\//i.test(url) ? url : undefined;
const sourceFields: Field[] = [{ key: 'source', label: 'Source URL / report name', hint: 'Realtor MLS report, county auditor, police report or published market report.' }];
const numeric = (key: string, label: string, hint?: string): Field => ({ key, label, type: 'number', hint });
const date = (key: string, label: string): Field => ({ key, label, type: 'date' });
function Metric({ label, value, note }: { label: string; value: string; note?: string }) {
  return <div className="min-w-0 border-l-2 border-primary/60 pl-3 py-1"><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-semibold break-words">{value}</p>{note && <p className="text-xs text-muted-foreground mt-1">{note}</p>}</div>;
}
function Group({ title, icon: Icon, children, open = false }: { title: string; icon: typeof History; children: React.ReactNode; open?: boolean }) {
  return <details open={open || undefined} className="group border-t border-border py-4"><summary className="flex cursor-pointer list-none items-center gap-2 font-semibold"><Icon className="h-5 w-5 text-prism-teal" />{title}<ChevronDown className="ml-auto h-5 w-5 transition-transform group-open:rotate-180" /></summary><div className="pt-4 space-y-4">{children}</div></details>;
}

export default function PropertyIntelligence({ properties, selectedId, onSelect, onUpdate }: {
  properties: Row[]; selectedId?: string; onSelect: (id: string) => void; onUpdate: (id: string, patch: Partial<Row>) => void;
}) {
  const property = properties.find((p) => p.id === selectedId) ?? properties[0];
  const [fetching, setFetching] = useState(false);
  const [lookupUrl, setLookupUrl] = useState('');
  const [benchmarkId, setBenchmarkId] = useState('');
  if (!property) return <div className="py-8"><h2 className="text-xl font-semibold">Property Intelligence</h2><p className="mt-2 text-muted-foreground">Add a home to your Property Tracker to review its market, history and risks.</p><Button asChild variant="outline" className="mt-4"><Link to="/home-purchase/tracker">Open Property Tracker</Link></Button></div>;
  const data: Intelligence = property.intelligence ?? {};
  const update = (patch: Partial<Intelligence>) => onUpdate(property.id, { intelligence: { ...data, ...patch } });
  const set = (key: keyof Intelligence, value: unknown) => update({ [key]: value });
  const sold = data.listingStatus === 'Sold';
  const dom = (sold ? (data.closedDate ? daysOnMarket(data.listingDate, new Date(`${data.closedDate}T00:00:00Z`)) : null) : daysOnMarket(data.listingDate)) ?? (available(property.daysOnMarket) ? property.daysOnMarket : null);
  const change = priceChange(property.originalPrice, property.askingPrice);
  const histories = (data.priceHistory ?? []).filter((r) => available(r.price) && r.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const crimes = data.crime ?? [];
  const local = crimes[0];
  const benchmark = crimes.find((r) => r.id === benchmarkId) ?? crimes[1];
  const comparison = local && benchmark ? crimeComparison(local, benchmark) : null;
  const marketRows = (data.market ?? []) as Row[];
  const marketRow = [...marketRows].sort((a, b) => String(a.end ?? a.start ?? '').localeCompare(String(b.end ?? b.start ?? ''))).pop() ?? null;
  const inventory = marketRow ? monthsOfInventory(marketRow.activeListings, marketRow.monthlyClosedSales) : null;
  const balance = marketBalance(inventory);
  const concessions = marketRow ? concessionFrequency(marketRow.compsWithConcessions, marketRow.compsTotal) : null;
  const perSqft = pricePerSquareFoot(property.askingPrice, property.sqft);
  const perSqftVsMedian = percentVsMedian(perSqft, marketRow?.medianPricePerSqft ?? null);
  const leverage = leverageIndex({ dom, medianDom: data.marketMedianDom, priceChangePct: change,
    areaDropPct: marketRow ? dropFrequency(marketRow.cuts, marketRow.listings) : null,
    saleToListPct: marketRow?.saleToListPct ?? null, inventoryMonths: inventory, concessionPct: concessions });
  const taxRows = (data.taxes ?? []) as Row[];
  const trend = taxTrend(taxRows as Observation[]);
  const latestTax = [...taxRows].sort((a, b) => Number(a.year ?? 0) - Number(b.year ?? 0)).pop() ?? null;
  const appraisal = latestTax ? ohioAssessment(latestTax.land, latestTax.improvements) : null;
  const offerPrice = available(property.offerPrice) ? property.offerPrice : property.askingPrice;
  const jump = reassessmentRisk(offerPrice, appraisal?.appraisal);
  const overlay = ownershipOverlay(property.hoa, data.specialAssessmentMonthly);
  const gaps = environmentGaps((data.environment ?? []) as Observation[]);
  const editRows = (key: 'priceHistory' | 'sales' | 'taxes' | 'market' | 'crime' | 'environment', fn: (rows: Row[]) => Row[]) => set(key, fn((data[key] ?? []) as Row[]));
  const fetchDetails = async () => {
    const url = lookupUrl.trim() || property.listingUrl;
    if (!safeLink(url)) { toast.error('Enter a secure public property or county-record URL.'); return; }
    setFetching(true);
    try {
      const { data: response, error } = await supabase.functions.invoke('home-property-intelligence', { body: { url, address: property.address } });
      if (error) throw new Error(error instanceof FunctionsHttpError ? await error.context.text() : error.message);
      if (response?.error) throw new Error(`${response.error}${response.details ? `: ${response.details}` : ''}`);
      if (!response?.intelligence) throw new Error('The source returned no property details.');
      const patch: Partial<Row> = { intelligence: mergeIntelligence(data, response.intelligence) };
      for (const key of ['askingPrice', 'originalPrice', 'daysOnMarket', 'annualTax']) if (available(response.property?.[key])) patch[key] = response.property[key];
      onUpdate(property.id, patch);
      toast.success('Public details added. Review the source and confirm before relying on them.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not retrieve property details.'); }
    finally { setFetching(false); }
  };
  return <div className="space-y-5">
    <header><h2 className="text-2xl font-bold">Property Intelligence</h2><p className="mt-1 text-sm text-muted-foreground">Market leverage, ownership costs and reported risks for each home. Missing information is unknown—not a clean bill of health.</p></header>
    <div className="grid gap-3 sm:grid-cols-2"><div><Label htmlFor="intelligence-property">Property</Label><select id="intelligence-property" className="h-10 w-full rounded-md border border-input bg-background px-3" value={property.id} onChange={(e) => { onSelect(e.target.value); setLookupUrl(''); setBenchmarkId(''); }}>{properties.map((p) => <option key={p.id} value={p.id}>{p.nickname || p.address || 'Unnamed home'}</option>)}</select></div><div><Label htmlFor="intelligence-url">Public property / county-record link</Label><Input id="intelligence-url" placeholder={property.listingUrl || 'https://…'} value={lookupUrl} onChange={(e) => setLookupUrl(e.target.value)} /></div></div>
    <div className="flex flex-wrap items-center gap-3"><Button disabled={fetching} onClick={fetchDetails}>{fetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}{fetching ? 'Retrieving details…' : 'Fetch public details'}</Button><Badge variant="outline">Public-source extraction · needs verification</Badge></div>
    <p className="text-sm text-muted-foreground">No licensed MLS or First Street feed is connected. Public pages may expose sale/tax history or First Street factors; blocked and unpublished values remain unknown. Regional statistics and reported crimes require sourced reports below.</p>
    {data.sourceUrl && <p className="text-xs text-muted-foreground">Last retrieval: {data.retrievedAt ? new Date(data.retrievedAt).toLocaleString() : 'Unknown'} · <a className="text-primary underline break-all" href={safeLink(data.sourceUrl)} target="_blank" rel="noreferrer">Source</a> · {data.provenance}</p>}
    {data.listingStatus && <Badge variant="outline">Public listing status: {data.listingStatus}{data.closedDate ? ` · Closed ${data.closedDate}` : ''}</Badge>}
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4"><Metric label="Current list price" value={sold ? 'Sold—not active' : usd(property.askingPrice)} /><Metric label="Original list price" value={usd(property.originalPrice)} /><Metric label={sold ? 'Listing to closing' : 'Days on market'} value={dom === null ? 'Unknown' : `${dom} days`} note={sold ? 'Calendar duration; MLS active days may differ' : available(data.marketMedianDom) ? `Area median: ${data.marketMedianDom} days` : 'Area median unknown'} /><Metric label="Change from original list" value={sold ? 'Not active' : pct(change)} note={sold ? 'See closed sale-to-list below' : change === null ? undefined : change < 0 ? 'Below original asking price' : change > 0 ? 'Above original asking price' : 'No change'} /></div>
    <Group title="Market & price history" icon={TrendingDown} open>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><FieldInput f={date('listingDate', 'Original listing date')} value={data.listingDate} onChange={(v) => set('listingDate', v)} /><FieldInput f={numeric('marketMedianDom', 'Area median days on market')} value={data.marketMedianDom} onChange={(v) => set('marketMedianDom', v)} />{(['askingPrice', 'originalPrice'] as const).map((key) => <FieldInput key={key} f={numeric(key, key === 'askingPrice' ? 'Current list price' : 'Original list price')} value={property[key]} onChange={(v) => onUpdate(property.id, { [key]: v })} />)}</div>
      <RecordTable rows={(data.priceHistory ?? []) as Row[]} setRows={(fn) => editRows('priceHistory', fn)} fields={[date('date', 'Price change date'), numeric('price', 'List price on date'), ...sourceFields]} titleKey="date" addLabel="Add dated price" empty="No dated list-price history yet." />
      {histories.length > 1 && <div className="h-48"><ResponsiveContainer width="100%" height="100%"><LineChart data={histories}><XAxis dataKey="date" /><YAxis tickFormatter={(n) => `$${n / 1000}k`} /><Tooltip formatter={(n: number) => usd(n)} contentStyle={{ background: 'hsl(var(--popover))', color: 'hsl(var(--popover-foreground))', borderColor: 'hsl(var(--border))' }} /><Line dataKey="price" stroke="hsl(var(--primary))" strokeWidth={2} /></LineChart></ResponsiveContainer></div>}
      <h3 className="font-semibold">Area price cuts: month, quarter & year</h3><p className="text-sm text-muted-foreground">Use a report's actual period, geography and listing count. A percentage such as 23% is an example, not an Akron statistic. Sale-to-list uses closed sale price ÷ final list price; above 100% means above asking.</p>
      <RecordTable rows={(data.market ?? []) as Row[]} setRows={(fn) => editRows('market', fn)} titleKey="area" addLabel="Add market period" empty="No sourced regional market statistics yet." fields={[{ key: 'area', label: 'Area / ZIP and property type' }, { key: 'period', label: 'Period', type: 'select', options: ['Past month', 'Past quarter', 'Past year'] }, date('start', 'Period start'), date('end', 'Period end'), numeric('listings', 'Listings in report sample'), numeric('cuts', 'Listings with a price cut'), numeric('saleToListPct', 'Published sale-to-list %'), numeric('closedCount', 'Closed sales in sample'), numeric('medianDom', 'Median days on market'), numeric('activeListings', 'Active listings in area'), numeric('monthlyClosedSales', 'Closed sales per month'), numeric('compsWithConcessions', 'Comps with seller-paid closing costs'), numeric('compsTotal', 'Comps reviewed'), numeric('medianPricePerSqft', 'Area median $/sq ft'), ...sourceFields]} extra={(r) => <p className="text-sm">Price-cut share: <b>{pct(dropFrequency(r.cuts, r.listings))}</b> · Sale-to-list: <b>{available(r.saleToListPct) ? pct(r.saleToListPct) : 'Unknown'}</b> · Months of inventory: <b>{monthsOfInventory(r.activeListings, r.monthlyClosedSales) ?? 'Unknown'}</b> · Seller concessions: <b>{pct(concessionFrequency(r.compsWithConcessions, r.compsTotal))}</b></p>} />
    </Group>
    <Group title="Sale & property tax history" icon={History}>
      <p className="text-sm text-muted-foreground">Recorded sale price is what a buyer paid, not today's value. County transfers may include non-arm's-length or nominal sales; confirm with your realtor. Land and improvements below are appraised market values. Ohio taxable assessed value is generally 35% of that total—not the annual tax bill.</p>
      <RecordTable rows={(data.sales ?? []) as Row[]} setRows={(fn) => editRows('sales', fn)} titleKey="date" addLabel="Add sale / transfer" empty="No sourced sale history yet." fields={[date('date', 'Sale / transfer date'), numeric('price', 'Recorded sale price'), numeric('finalList', 'Final list price before sale'), { key: 'type', label: 'Transfer / sale type' }, ...sourceFields]} extra={(r) => <p className="text-sm">Sale-to-list: {pct(saleToList(r.price, r.finalList))}</p>} />
      <RecordTable rows={(data.taxes ?? []) as Row[]} setRows={(fn) => editRows('taxes', fn)} titleKey="year" addLabel="Add tax year" empty="No sourced tax history yet." fields={[numeric('year', 'Tax year'), numeric('tax', 'Annual property tax', 'Annual bill, not monthly escrow. Confirm taxes billed versus paid.'), numeric('land', 'Land appraised value', 'County value of the parcel without buildings.'), numeric('improvements', 'Building / additions appraised value', 'County value of structures and recorded improvements.'), numeric('reportedAssessed', 'County reported taxable assessment', 'Keep the official figure; exemptions and record definitions may differ.'), ...sourceFields]} extra={(r) => { const a = ohioAssessment(r.land, r.improvements); return <p className="text-sm">Land + buildings = appraised total <b>{usd(a?.appraisal)}</b> · Ohio 35% assessment estimate <b>{usd(a?.assessed)}</b> · Monthly tax equivalent {available(r.tax) ? usd(r.tax / 12) : 'Unknown'}</p>; }} />
      {trend && <div className="grid grid-cols-2 lg:grid-cols-4 gap-4"><Metric label="Tax trend" value={`${trend.avgAnnualPct > 0 ? '+' : ''}${trend.avgAnnualPct}% / yr`} note={`Average change across ${trend.years} sourced tax years (${trend.from}–${trend.to}).`} /><Metric label="First / last bill" value={`${usd(trend.first)} → ${usd(trend.last)}`} note={`Yearly tax moved ${usd(Math.abs(trend.last - trend.first))} over the period.`} /><Metric label="Purchase vs county appraisal" value={jump ? `${jump.premiumPct > 0 ? '+' : ''}${jump.premiumPct}%` : 'Unknown'} note={jump?.note} /><Metric label="Reassessment jump risk" value={jump ? (jump.elevated ? 'Elevated' : 'Low') : 'Unknown'} note={jump ? `Purchase price ÷ county appraised total = ${jump.ratio}.` : 'Add land and building values to a tax year.'} /></div>}
      <p className="text-sm text-muted-foreground">Reappraisals, levies, exemptions and special assessments can change escrow. A purchase does not automatically reset Ohio taxes to 35% of its sale price. Ask the county and lender for a post-purchase estimate.</p>
      <Button variant="outline" asChild><a href="https://fiscaloffice.summitoh.net/" target="_blank" rel="noreferrer">Summit County Fiscal Office<ExternalLink className="ml-2 h-4 w-4" /></a></Button>
    </Group>
    <Group title="Reported crime & area comparisons" icon={Shield}>
      <p className="text-sm text-muted-foreground">Enter the property's area first, then comparable areas using the same dates and offense definitions. Choose similar population size, density and reporting coverage—not demographics. Reported incidents are not predictions of personal safety; underreporting and agency coverage affect comparisons.</p>
      <RecordTable rows={crimes as Row[]} setRows={(fn) => editRows('crime', fn)} titleKey="area" addLabel="Add reported-crime area" empty="No official crime reports entered. Safety is unknown." fields={[{ key: 'area', label: 'Area / reporting jurisdiction' }, date('start', 'Reporting start'), date('end', 'Reporting end'), { key: 'definition', label: 'Offense definition / reporting system', hint: 'Same definition for both areas, e.g. FBI UCR violent + property.' }, numeric('population', 'Population covered'), numeric('violent', 'Reported violent crimes'), numeric('property', 'Reported property crimes'), { key: 'types', label: 'Crime types / counts', type: 'textarea', hint: 'Examples: assault, robbery, burglary, theft, vehicle theft; cite report counts.' }, ...sourceFields]} />
      {crimes.length > 1 && <div><Label htmlFor="crime-benchmark">Comparison area</Label><select id="crime-benchmark" className="h-10 w-full rounded-md border border-input bg-background px-3" value={benchmark?.id} onChange={(e) => setBenchmarkId(e.target.value)}>{crimes.slice(1).map((r) => <option key={r.id} value={r.id}>{r.area || 'Comparison area'}</option>)}</select></div>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4"><Metric label="Relative reported-crime index" value={comparison?.index === null || !comparison ? 'Unknown' : `${comparison.index}/100`} note="50 = benchmark; higher = lower reported rate. Not an official safety rating." /><Metric label="Violent crimes / 1,000" value={comparison ? comparison.violent.toFixed(2) : 'Unknown'} /><Metric label="Property crimes / 1,000" value={comparison ? comparison.property.toFixed(2) : 'Unknown'} /><Metric label="Total rate vs benchmark" value={pct(comparison?.differencePct ?? null)} /></div>
      {local && benchmark && !comparison && <p className="text-sm text-destructive">Comparison unavailable: check matching periods, offense definitions, population and both crime counts.</p>}
      <p className="text-xs text-muted-foreground">Index = 100 × benchmark rate ÷ (benchmark rate + local rate). Review raw violent and property rates separately; this is an educational comparison, not a guarantee or a neighborhood recommendation.</p>
      <Button asChild variant="outline"><a href="https://cde.ucr.cjis.gov/" target="_blank" rel="noreferrer">FBI Crime Data Explorer<ExternalLink className="ml-2 h-4 w-4" /></a></Button>
    </Group>
    <Group title="First Street climate assessment & insurance" icon={CloudRain}>
      <p className="text-sm text-muted-foreground">Only published First Street / Risk Factor scores belong here. These modeled 1–10 factors are not insurance quotes, FEMA designations or guarantees. No private First Street feed is connected.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{(['flood', 'wind', 'heat', 'fire', 'air'] as const).map((key) => <div key={key}><FieldInput f={numeric(key, `${key === 'fire' ? 'Wildfire' : key[0].toUpperCase() + key.slice(1)} Factor (1–10)`)} value={data.climate?.[key]} onChange={(v) => update({ climate: { ...data.climate, [key]: v } })} /><p className="text-xs text-muted-foreground mt-1">{climateScore(data.climate?.[key]) === null ? 'Unknown — requires a published integer from 1 to 10' : `Published factor: ${climateScore(data.climate?.[key])}/10`}</p></div>)}<FieldInput f={date('asOf', 'Climate report date')} value={data.climate?.asOf} onChange={(v) => update({ climate: { ...data.climate, asOf: v } })} /><FieldInput f={{ key: 'sourceUrl', label: 'First Street report / attribution URL' }} value={data.climate?.sourceUrl} onChange={(v) => update({ climate: { ...data.climate, sourceUrl: v } })} /><FieldInput f={{ key: 'notes', label: 'Climate horizon, mitigation & insurance notes', type: 'textarea' }} value={data.climate?.notes} onChange={(v) => update({ climate: { ...data.climate, notes: v } })} /></div>
      <p className="text-sm text-muted-foreground">Flood and wind can affect premiums and deductibles; heat affects cooling demand; wildfire and air quality affect exposure. FHA flood-insurance requirements depend on lender review and FEMA flood-zone rules—not a First Street score alone.</p>
      <div className="flex flex-wrap gap-2"><Button variant="outline" asChild><a href={safeLink(data.climate?.sourceUrl) || 'https://firststreet.org/'} target="_blank" rel="noreferrer">First Street report<ExternalLink className="ml-2 h-4 w-4" /></a></Button><Button variant="outline" asChild><a href="https://msc.fema.gov/portal/home" target="_blank" rel="noreferrer">FEMA flood map<ExternalLink className="ml-2 h-4 w-4" /></a></Button></div>
      <div className="grid gap-3 sm:grid-cols-2"><FieldInput f={numeric('floodInsuranceMonthly', 'Quoted flood insurance $/month')} value={data.floodInsuranceMonthly} onChange={(v) => set('floodInsuranceMonthly', v)} /><FieldInput f={date('insuranceQuoteDate', 'Insurance quote date')} value={data.insuranceQuoteDate} onChange={(v) => set('insuranceQuoteDate', v)} /></div>
    </Group>
    <Group title="Market balance, concessions & negotiation leverage" icon={Scale}>
      <p className="text-sm text-muted-foreground">Absorption, concessions and price-cut history come from the most recent sourced market period you entered above. FHA allows seller closing credits up to 6% of the purchase price; your lender must confirm what a specific loan will accept.</p>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Metric label="Months of inventory" value={inventory === null ? 'Unknown' : `${inventory} months`} note={balance ? `${balance.label} — ${balance.note}` : 'Add active listings and monthly closed sales to a market period.'} />
        <Metric label="Seller concessions in comps" value={pct(concessions)} note="Share of recent comps where the seller paid part of closing costs." />
        <Metric label="Price per square foot" value={perSqft === null ? 'Unknown' : usd(perSqft)} note={available(property.sqft) ? `On ${property.sqft} sq ft of living area.` : 'Add the home’s living area.'} />
        <Metric label="vs area median $/sq ft" value={pct(perSqftVsMedian)} note={perSqftVsMedian === null ? 'Add the area median in a market period.' : perSqftVsMedian > 0 ? 'Priced above the area median.' : 'Priced below the area median.'} />
      </div>
      <h3 className="font-semibold">Negotiation Leverage Index</h3>
      <p className="text-sm text-muted-foreground">0–100 from the sourced facts you entered. Unknown factors are left out rather than guessed, so a thin record shows as a small known-weight score — not as leverage.</p>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Metric label="Leverage index" value={leverage.score === null ? 'Unknown' : `${leverage.score}/100`} note={`Built from ${leverage.weight} of 100 points of known market facts.`} />
        <div className="col-span-2 lg:col-span-3 min-w-0 border-l-2 border-primary/60 pl-3 py-1"><p className="text-xs text-muted-foreground">What the index suggests</p><p className="text-sm font-semibold mt-1">{leverage.recommendation}</p></div>
      </div>
      {leverage.parts.length > 0 && <ul className="space-y-1.5 text-sm">{leverage.parts.map((p) => <li key={p.label} className="flex flex-wrap items-center gap-2"><Badge variant="outline">{Math.round(p.points)} / {p.weight}</Badge><span className="font-medium">{p.label}</span><span className="text-muted-foreground">{p.note}</span></li>)}</ul>}
      <p className="text-xs text-muted-foreground">A planning aid built from your own sourced entries — not a guarantee a seller will accept any offer.</p>
    </Group>
    <Group title="Basement, radon & environmental risk" icon={Droplets}>
      <p className="text-sm text-muted-foreground">Record what an inspection, report or county page actually says. Summit County averages high indoor radon and much of Akron sits on older combined sewer infrastructure — a missing answer is unknown, not clear.</p>
      <RecordTable rows={(data.environment ?? []) as Row[]} setRows={(fn) => editRows('environment', fn)} titleKey="area" addLabel="Add environmental record" empty="No environmental records entered. Radon, flood and drainage status are unknown." fields={[{ key: 'area', label: 'Area / source reference' }, { key: 'radonZone', label: 'Radon zone', type: 'select', options: ['Zone 1', 'Zone 2', 'Zone 3', 'Not published'] }, { key: 'radonResult', label: 'Radon test result', hint: 'Test value and units with the test date, e.g. 2.1 pCi/L (10/2026).' }, { key: 'floodZone', label: 'Flood zone', hint: 'FEMA designation such as X, AE, or “outside mapped area”.' }, { key: 'waterTable', label: 'Water table / drainage' }, { key: 'sewer', label: 'Sewer or septic', type: 'select', options: ['Public sewer', 'Septic', 'Unknown'] }, { key: 'foundation', label: 'Foundation condition' }, { key: 'basementMoisture', label: 'Basement moisture history' }, ...sourceFields]} />
      {gaps.length > 0 && <p className="text-sm text-destructive">Still unknown: {gaps.join(', ')}.</p>}
      <div className="flex flex-wrap gap-2"><Button variant="outline" asChild><a href="https://www.epa.gov/radon" target="_blank" rel="noreferrer">EPA radon maps<ExternalLink className="ml-2 h-4 w-4" /></a></Button><Button variant="outline" asChild><a href="https://msc.fema.gov/portal/home" target="_blank" rel="noreferrer">FEMA flood map<ExternalLink className="ml-2 h-4 w-4" /></a></Button></div>
    </Group>
    <Group title="HOA & special assessments" icon={Building2}>
      <p className="text-sm text-muted-foreground">Dues and special assessments are not mortgage principal and interest, but they raise your true monthly housing cost and can affect debt-to-income. Confirm amounts in writing with the seller, the association and your lender.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <FieldInput f={numeric('hoa', 'HOA $/month')} value={property.hoa} onChange={(v) => onUpdate(property.id, { hoa: v })} />
        <FieldInput f={numeric('specialAssessmentMonthly', 'Special assessment $/month')} value={data.specialAssessmentMonthly} onChange={(v) => set('specialAssessmentMonthly', v)} />
      </div>
      <div className="grid grid-cols-2 gap-4"><Metric label="Monthly ownership overlay" value={overlay ? usd(overlay.monthly) : 'Unknown'} note={overlay ? `HOA ${usd(overlay.hoa)} + special assessment ${usd(overlay.special)}` : 'Enter dues or assessments above.'} /><Metric label="Annual ownership overlay" value={overlay ? usd(overlay.annual) : 'Unknown'} note="Add this to your monthly housing cost when you test the payment." /></div>
    </Group>
    <div className="border-t border-border pt-4"><h3 className="font-semibold">Other costs & deal checks</h3><p className="text-sm text-muted-foreground mt-1">Pair these findings with inspections, roof/HVAC age, sewer condition, HOA rules, special assessments, title, utility costs and FHA appraisal repairs before an offer. Carry verified tax and insurance quotes into your Mortgage Lab.</p><div className="flex flex-wrap gap-2 mt-3">{[['inspections', 'Inspections & Repairs'], ['mortgage', 'Mortgage Lab'], ['offer', 'Offer Strategy']] .map(([path, label]) => <Button asChild key={path} variant="outline" size="sm"><Link to={`/home-purchase/${path}`}>{label}</Link></Button>)}</div></div>
  </div>;
}