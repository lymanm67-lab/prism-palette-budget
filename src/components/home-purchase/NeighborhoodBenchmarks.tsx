import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ExternalLink } from 'lucide-react';
import { RecordTable, type Field, type Row } from './RecordTable';
import { available, marketBalance, monthsOfInventory, dropFrequency, pct } from '@/lib/homePurchase/neighborhoodBenchmarks';

const usd = (n: unknown) => available(n) ? n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }) : 'Unknown';

const AKRON_AREAS = ['West Akron', 'Ellet', 'Firestone Park', 'Goodyear Heights', 'Highland Square', 'Kenmore'];

const FIELDS: Field[] = [
  { key: 'name', label: 'Neighborhood / area' },
  { key: 'zip', label: 'ZIP or boundary' },
  { key: 'medianDom', label: 'Median days on market', type: 'number' },
  { key: 'saleToListPct', label: 'Sale-to-list %', type: 'number', hint: 'Closed sale price ÷ final list price. Above 100% means homes sold above asking.' },
  { key: 'listings', label: 'Listings in report sample', type: 'number' },
  { key: 'cuts', label: 'Listings with a price cut', type: 'number' },
  { key: 'activeListings', label: 'Active listings', type: 'number' },
  { key: 'monthlyClosedSales', label: 'Closed sales per month', type: 'number' },
  { key: 'medianPricePerSqft', label: 'Median $/sq ft', type: 'number' },
  { key: 'crimeIndex', label: 'Reported-crime index (0–100)', type: 'number', hint: 'From your crime comparison: 50 = benchmark, higher = lower reported rate.' },
  { key: 'period', label: 'Report period' },
  { key: 'source', label: 'Source URL / report name' },
  { key: 'notes', label: 'Notes', type: 'textarea' },
];

export default function NeighborhoodBenchmarks({ rows, setRows }: { rows: Row[]; setRows: (fn: (r: Row[]) => Row[]) => void }) {
  const addAreas = () => setRows((rs) => {
    const missing = AKRON_AREAS.filter((name) => !rs.some((r) => String(r.name ?? '').toLowerCase() === name.toLowerCase()));
    return [...rs, ...missing.map((name) => ({ id: crypto.randomUUID(), name }))];
  });
  const named = rows.filter((r) => r.name);

  return <div className="space-y-5">
    <header>
      <h2 className="text-2xl font-bold">Neighborhood Benchmark Directory</h2>
      <p className="mt-1 text-sm text-muted-foreground">Compare the Akron areas you are actually shopping, side by side. Every number needs a source — an empty cell is unknown, not a low rating.</p>
    </header>

    <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" size="sm" onClick={addAreas}>Add the six Akron areas</Button>
      <Badge variant="outline">Sourced entries only · no licensed MLS feed</Badge>
    </div>

    <RecordTable rows={rows} setRows={setRows} fields={FIELDS} titleKey="name" addLabel="Add neighborhood"
      empty="No neighborhoods entered yet. Add the areas you are comparing, then fill in each figure from a report you can cite."
      extra={(r) => {
        const moi = monthsOfInventory(r.activeListings, r.monthlyClosedSales);
        const balance = marketBalance(moi);
        return <p className="text-sm">Price-cut share: <b>{pct(dropFrequency(r.cuts, r.listings))}</b> · Months of inventory: <b>{moi ?? 'Unknown'}</b>{balance ? <span className="text-muted-foreground"> · {balance.label}</span> : null}</p>;
      }} />

    {named.length > 0 && <Card className="border-border/50 bg-card/70">
      <CardContent className="pt-4">
        <h3 className="font-semibold">Side-by-side comparison</h3>
        <p className="text-sm text-muted-foreground mt-1">Read the raw columns before you read any summary. A neighborhood can look cheap per square foot and still be a poor resale.</p>
        <div className="overflow-x-auto mt-3">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
              {['Neighborhood', 'Median DOM', 'Sale-to-list', 'Price cuts', 'Inventory', 'Median $/sq ft', 'Crime index'].map((h) => <th key={h} className="p-2 font-medium">{h}</th>)}
            </tr></thead>
            <tbody>
              {named.map((r) => {
                const moi = monthsOfInventory(r.activeListings, r.monthlyClosedSales);
                const balance = marketBalance(moi);
                return <tr key={r.id} className="border-b border-border/50">
                  <td className="p-2 font-medium">{r.name}{r.zip ? <span className="text-xs text-muted-foreground"> · {r.zip}</span> : null}</td>
                  <td className="p-2">{available(r.medianDom) ? `${r.medianDom} days` : 'Unknown'}</td>
                  <td className="p-2">{available(r.saleToListPct) ? `${r.saleToListPct}%` : 'Unknown'}</td>
                  <td className="p-2">{pct(dropFrequency(r.cuts, r.listings))}</td>
                  <td className="p-2">{moi ?? 'Unknown'}{balance ? <span className="text-xs text-muted-foreground"> · {balance.label}</span> : null}</td>
                  <td className="p-2">{usd(r.medianPricePerSqft)}</td>
                  <td className="p-2">{available(r.crimeIndex) ? `${r.crimeIndex}/100` : 'Unknown'}</td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground mt-3">The crime index comes from your own reported-crime comparison, not an official safety rating. Review violent and property rates separately before drawing a conclusion.</p>
        <div className="flex flex-wrap gap-2 mt-3">
          <Button variant="outline" size="sm" asChild><a href="https://cde.ucr.cjis.gov/" target="_blank" rel="noreferrer">FBI Crime Data Explorer<ExternalLink className="ml-2 h-4 w-4" /></a></Button>
          <Button variant="outline" size="sm" asChild><a href="https://fiscaloffice.summitoh.net/" target="_blank" rel="noreferrer">Summit County Fiscal Office<ExternalLink className="ml-2 h-4 w-4" /></a></Button>
        </div>
      </CardContent>
    </Card>}
  </div>;
}
