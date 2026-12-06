import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { Row } from './RecordTable';

export const VISIT_QUESTIONS: { key: string; text: string; area: 'condition' | 'neighborhood' | 'layout' }[] = [
  { key: 'roof', text: 'Roof, gutters and siding look sound', area: 'condition' }, { key: 'water', text: 'No water stains, musty smell or basement moisture', area: 'condition' },
  { key: 'mech', text: 'Furnace, water heater and electrical panel look maintained', area: 'condition' }, { key: 'windows', text: 'Windows and doors open, close and seal', area: 'condition' },
  { key: 'street', text: 'Street feels quiet and well kept', area: 'neighborhood' }, { key: 'neighbors', text: 'Neighboring homes are cared for', area: 'neighborhood' },
  { key: 'noise', text: 'Acceptable traffic, train or airport noise', area: 'neighborhood' }, { key: 'flow', text: 'Layout works for daily life', area: 'layout' },
  { key: 'storage', text: 'Enough storage and garage space', area: 'layout' }, { key: 'light', text: 'Good natural light', area: 'layout' },
];
export type Visit = { answers: Record<string, number>; notes: string; date?: string };
export function visitAreaScores(v: Visit) {
  const out: Record<string, number | null> = {};
  for (const area of ['condition', 'neighborhood', 'layout']) {
    const vals = VISIT_QUESTIONS.filter((q) => q.area === area).map((q) => v.answers[q.key]).filter((n) => typeof n === 'number');
    out[area] = vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 20) : null;
  }
  return out;
}
export default function SiteVisit({ property, visit, setVisit, onSendToScorecard }: { property: Row; visit: Visit; setVisit: (v: Visit) => void; onSendToScorecard: (scores: Record<string, number>) => void }) {
  const areas = visitAreaScores(visit);
  const ready = Object.fromEntries(Object.entries(areas).filter(([, s]) => s !== null)) as Record<string, number>;
  return (
    <Card className="border-border/50 bg-card/70 backdrop-blur">
      <CardHeader className="pb-2"><CardTitle className="text-lg">On-site visit · {property.nickname || property.address}</CardTitle><p className="text-sm text-muted-foreground">Rate each 1 (poor) to 5 (great) while you walk through. Skip anything you couldn't check.</p></CardHeader>
      <CardContent className="space-y-2">
        {VISIT_QUESTIONS.map((q) => <div key={q.key} className="flex flex-wrap items-center gap-2 text-sm border-b border-border/30 py-1.5">
          <span className="flex-1 min-w-[12rem]">{q.text}</span>
          <div role="radiogroup" aria-label={q.text} className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} role="radio" aria-checked={visit.answers[q.key] === n}
            onClick={() => setVisit({ ...visit, date: visit.date ?? new Date().toISOString().slice(0, 10), answers: { ...visit.answers, [q.key]: n } })}
            className={`h-8 w-8 rounded-md border text-xs ${visit.answers[q.key] === n ? 'bg-primary text-primary-foreground border-primary' : 'border-border/50 hover:bg-muted'}`}>{n}</button>)}</div>
        </div>)}
        <Textarea aria-label="Visit notes" placeholder="Notes, smells, sounds, questions for the seller…" value={visit.notes} onChange={(e) => setVisit({ ...visit, notes: e.target.value })} />
        <div className="flex flex-wrap items-center gap-3 pt-2 text-sm">
          {Object.entries(areas).map(([a, s]) => <span key={a} className="rounded-md bg-muted px-2 py-1 capitalize">{a}: {s ?? '—'}</span>)}
          <Button size="sm" disabled={!Object.keys(ready).length} onClick={() => onSendToScorecard(ready)}>Send to Scorecard</Button>
        </div>
      </CardContent>
    </Card>
  );
}
