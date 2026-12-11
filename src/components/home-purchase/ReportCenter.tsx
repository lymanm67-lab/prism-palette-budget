import { useState } from 'react';
import jsPDF from 'jspdf';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { FileDown, FileText, Database } from 'lucide-react';
import { redactForReport, hermesRows, toCsv, type ReportMode } from '@/lib/homePurchase/reports';

export type ReportHome = Record<string, unknown> & { id: string; name: string; verdict: string; score: number | null; payment: number | null; zone: string | null; opportunity: number | null };
const money = (v: unknown) => typeof v === 'number' ? v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }) : 'Unknown';
const show = (v: unknown) => v === null || v === undefined || v === '' ? 'Unknown' : String(v);

function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type })); const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function buildPdf(homes: ReportHome[], mode: ReportMode, title: string) {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' }); const W = doc.internal.pageSize.getWidth();
  const header = (t: string) => { doc.setFillColor(15, 23, 42); doc.rect(0, 0, W, 70, 'F'); doc.setTextColor(255); doc.setFontSize(18); doc.text(t, 40, 42); doc.setFontSize(9); doc.text(`${mode === 'shareable' ? 'SHAREABLE — personal finances removed' : 'CONFIDENTIAL — includes your finances'} · ${new Date().toLocaleDateString()}`, 40, 58); doc.setTextColor(20); };
  header(title);
  let y = 100;
  homes.forEach((h, idx) => {
    const r = redactForReport(h, mode) as ReportHome;
    if (y > 620) { doc.addPage(); header(title); y = 100; }
    doc.setFontSize(13); doc.setTextColor(13, 148, 136); doc.text(`${idx + 1}. ${h.name}`, 40, y); doc.setTextColor(20); y += 18; doc.setFontSize(10);
    const lines: [string, string][] = [['Address', show([r.address, r.city].filter(Boolean).join(', '))], ['Asking price', money(r.askingPrice)], ['Beds / baths / sq ft', `${show(r.beds)} / ${show(r.baths)} / ${show(r.sqft)}`],
      ['Lot / year built', `${show(r.lotAcres)} ac / ${show(r.yearBuilt)}`], ['Days on market', show(r.daysOnMarket)], ['Annual taxes', money(r.annualTax)], ['Search zone', show(r.zone)],
      ['Opportunity score', show(r.opportunity)], ['Scorecard', show(r.score)], ['Decision', show(r.verdict)]];
    if (mode === 'confidential') lines.push(['Est. monthly payment', money(h.payment)], ['Planned offer', money(h.offerPrice)]);
    lines.forEach(([k, v]) => { doc.setTextColor(100); doc.text(k, 50, y); doc.setTextColor(20); doc.text(v, 200, y); y += 14; });
    y += 14;
  });
  doc.setFontSize(8); doc.setTextColor(120); doc.text('Public-source estimates, not a licensed MLS report. Verify every figure before acting.', 40, 760);
  return doc;
}
export default function ReportCenter({ homes, compared }: { homes: ReportHome[]; compared: ReportHome[] }) {
  const [mode, setMode] = useState<ReportMode>('shareable');
  const [pick, setPick] = useState(homes[0]?.id ?? '');
  // Homes load after the first render (and can be deleted), so fall back to the first home instead of a stale pick.
  const one = homes.find((h) => h.id === pick) ?? homes[0];
  return (
    <div className="space-y-4">
      <Card className="border-border/50 bg-card/70 backdrop-blur"><CardHeader className="pb-2"><CardTitle className="text-lg">Report Center</CardTitle><p className="text-sm text-muted-foreground">Shareable reports remove income, credit, savings, payment estimates and offer plans so you can send them to an agent or family.</p></CardHeader>
        <CardContent className="space-y-4">
          <div role="radiogroup" aria-label="Report version" className="inline-flex rounded-lg border border-border/50 p-1">{(['shareable', 'confidential'] as const).map((m) => <button key={m} role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={`px-3 py-1 text-sm rounded-md capitalize ${mode === m ? 'bg-primary text-primary-foreground' : ''}`}>{m}</button>)}</div>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-border/50 p-3 space-y-2"><p className="font-medium text-sm flex items-center gap-1"><FileText className="h-4 w-4" />Home binder</p>
              <select aria-label="Home for binder" className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" value={one?.id ?? ''} onChange={(e) => setPick(e.target.value)}>{homes.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select>
              <Button size="sm" disabled={!one} onClick={() => one && buildPdf([one], mode, `Home binder: ${one.name}`).save(`home-binder-${mode}.pdf`)}><FileDown className="h-4 w-4 mr-1" />Download PDF</Button></div>
            <div className="rounded-lg border border-border/50 p-3 space-y-2"><p className="font-medium text-sm flex items-center gap-1"><FileText className="h-4 w-4" />Comparison report</p>
              <p className="text-xs text-muted-foreground">{compared.length} home(s) selected in Comparison.</p>
              <Button size="sm" disabled={!compared.length} onClick={() => buildPdf(compared, mode, 'Home comparison report').save(`home-comparison-${mode}.pdf`)}><FileDown className="h-4 w-4 mr-1" />Download PDF</Button></div>
            <div className="rounded-lg border border-border/50 p-3 space-y-2"><p className="font-medium text-sm flex items-center gap-1"><Database className="h-4 w-4" />Hermes export</p>
              <p className="text-xs text-muted-foreground">Listing facts only — never your finances.</p>
              <div className="flex gap-2"><Button size="sm" variant="outline" disabled={!homes.length} onClick={() => download('homes-hermes.csv', toCsv(hermesRows(homes)), 'text/csv')}>CSV</Button>
                <Button size="sm" variant="outline" disabled={!homes.length} onClick={() => download('homes-hermes.json', JSON.stringify(hermesRows(homes), null, 2), 'application/json')}>JSON</Button></div></div>
          </div>
        </CardContent></Card>
    </div>
  );
}
