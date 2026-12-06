import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell } from 'recharts';
const COLORS = ['#14b8a6', '#f97316', '#6366f1', '#eab308', '#ec4899'];
export type CompareDatum = { name: string; price: number | null; ppsf: number | null; payment: number | null; tax: number | null; dom: number | null; score: number | null };
const METRICS: [keyof CompareDatum, string, (v: number) => string][] = [
  ['price', 'Price', (v) => `$${Math.round(v / 1000)}k`], ['ppsf', 'Price per sq ft', (v) => `$${Math.round(v)}`], ['payment', 'Est. monthly payment', (v) => `$${Math.round(v)}`],
  ['tax', 'Annual taxes', (v) => `$${Math.round(v)}`], ['dom', 'Days on market', (v) => `${v}`], ['score', 'Score', (v) => `${v}`],
];
export default function ComparisonCharts({ data }: { data: CompareDatum[] }) {
  if (data.length < 2) return <p className="text-sm text-muted-foreground mt-3">Select at least two homes to see comparison charts.</p>;
  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {METRICS.map(([k, label, fmt]) => {
        const rows = data.map((d) => ({ name: d.name, v: d[k] as number | null }));
        const knownRows = rows.filter((r) => r.v !== null);
        return (
          <div key={k} className="rounded-lg border border-border/50 bg-card/50 p-3">
            <p className="text-xs font-medium mb-1">{label}</p>
            {knownRows.length === 0 ? <p className="text-xs text-muted-foreground py-8 text-center">Unknown for all selected homes</p> :
              <ResponsiveContainer width="100%" height={150}><BarChart data={rows}><CartesianGrid strokeOpacity={0.15} vertical={false} /><XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} tickFormatter={(n: string) => n.slice(0, 10)} /><YAxis tick={{ fontSize: 10 }} tickFormatter={fmt} width={44} /><Tooltip formatter={(v: number) => fmt(v)} /><Bar dataKey="v">{rows.map((_, i) => <Cell key={i} fill={COLORS[i % 5]} />)}</Bar></BarChart></ResponsiveContainer>}
            {knownRows.length < rows.length && <p className="text-[10px] text-muted-foreground">Missing bars = Unknown</p>}
          </div>);
      })}
    </div>
  );
}
