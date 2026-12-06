import { Link, useNavigate } from 'react-router-dom';
import { STAGES, stageOf } from '@/lib/homePurchase/stages';
import { ChevronRight } from 'lucide-react';

export default function StageNav({ section, progress, doNext }: { section: string; progress: Record<string, number>; doNext?: { text: string; to: string } }) {
  const navigate = useNavigate();
  const active = stageOf(section);
  const stage = STAGES.find((s) => s.key === active)!;
  return (
    <div className="space-y-3">
      <nav aria-label="Home Purchase stages" className="hidden md:grid grid-cols-4 gap-2">
        {STAGES.map((s, i) => {
          const on = s.key === active; const pct = Math.round(progress[s.key] ?? 0);
          return (
            <Link key={s.key} to={`/home-purchase/${s.sections[0][0]}`} aria-current={on ? 'step' : undefined}
              className={`rounded-xl border p-3 transition-colors ${on ? 'border-primary bg-primary/10' : 'border-border/50 bg-card/50 hover:bg-muted'}`}>
              <div className="flex items-center gap-2"><span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${on ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>{i + 1}</span><span className="font-semibold text-sm">{s.label}</span><span className="ml-auto text-[11px] text-muted-foreground">{pct}%</span></div>
              <div className="mt-2 h-1.5 rounded-full bg-muted overflow-hidden"><div className="h-full bg-primary" style={{ width: `${pct}%` }} /></div>
            </Link>);
        })}
      </nav>
      <label className="md:hidden block text-xs text-muted-foreground">Stage
        <select aria-label="Home Purchase stage" className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground" value={active}
          onChange={(e) => { const s = STAGES.find((x) => x.key === e.target.value); if (s) navigate(`/home-purchase/${s.sections[0][0]}`); }}>
          {STAGES.map((s, i) => <option key={s.key} value={s.key}>{i + 1}. {s.label} ({Math.round(progress[s.key] ?? 0)}%)</option>)}
        </select>
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{stage.intro}</p>
        {doNext && <Link to={doNext.to} className="flex items-center gap-1 rounded-full bg-prism-amber/15 px-3 py-1 text-xs text-prism-amber hover:bg-prism-amber/25">Do next: {doNext.text}<ChevronRight className="h-3 w-3" /></Link>}
      </div>
      <nav aria-label={`${stage.label} sections`} className="flex gap-1 overflow-x-auto border-b border-border/50">
        {stage.sections.map(([k, l]) => <Link key={k} to={`/home-purchase/${k}`} aria-current={section === k ? 'page' : undefined}
          className={`shrink-0 px-3 py-2 text-sm border-b-2 -mb-px ${section === k ? 'border-primary text-foreground font-medium' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>{l}</Link>)}
      </nav>
    </div>
  );
}
