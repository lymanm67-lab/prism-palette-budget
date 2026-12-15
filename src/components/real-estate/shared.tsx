import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Paperclip, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useHousehold } from '@/contexts/HouseholdContext';
import { FieldInput, type Field } from '@/components/home-purchase/RecordTable';

export const RE_BUCKET = 'credit-documents';
export const usd = (n: number | null | undefined, d = 0) => (typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: d, minimumFractionDigits: d }) : 'Not recorded');
export const monthLabel = (ym?: string) => { if (!ym) return 'Not recorded'; const [y, m] = ym.split('-').map(Number); return new Date(y, (m || 1) - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }); };
export const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const COLORS = ['#94a3b8', '#14b8a6', '#f97316', '#6366f1', '#eab308', '#ec4899'];

export function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (<div className="rounded-lg border border-border/50 bg-card/50 p-3"><p className="text-[11px] text-muted-foreground">{label}</p><p className="text-lg font-semibold tabular-nums">{value}</p>{sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}</div>);
}
export function Section({ title, intro, children, action }: { title: string; intro?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (<Card className="border-border/50 bg-card/60 backdrop-blur"><CardHeader className="pb-2"><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle className="text-base">{title}</CardTitle>{action}</div>{intro && <p className="text-sm text-muted-foreground">{intro}</p>}</CardHeader><CardContent>{children}</CardContent></Card>);
}
export function ObjFields({ fields, value, onChange }: { fields: Field[]; value: Record<string, any>; onChange: (key: string, v: any) => void }) {
  return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{fields.map((f) => <FieldInput key={f.key} f={f} value={value?.[f.key]} onChange={(v) => onChange(f.key, v)} />)}</div>;
}
export function useSignedUrl(path?: string | null) {
  return useQuery({ queryKey: ['re-signed', path], enabled: !!path, staleTime: 50 * 60 * 1000, queryFn: async () => {
    const { data, error } = await supabase.storage.from(RE_BUCKET).createSignedUrl(path!, 3600); if (error) throw error; return data.signedUrl; } });
}
export type FileRef = { path: string; name: string; kind?: string };
/** Private household files (photos, estimates, receipts). Returns the new list through onChange. */
export function Attachments({ folder, files, onChange, kinds, accept, label = 'Attach file' }: { folder: string; files: FileRef[]; onChange: (f: FileRef[]) => void; kinds?: string[]; accept?: string; label?: string }) {
  const { household } = useHousehold(); const ref = useRef<HTMLInputElement>(null); const [busy, setBusy] = useState(false); const [kind, setKind] = useState(kinds?.[0] ?? '');
  const upload = async (file: File) => {
    if (!household) return; if (file.size > 20 * 1024 * 1024) { toast.error('That file is over 20 MB.'); return; }
    setBusy(true);
    const path = `${household.id}/real-estate/${folder}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
    const { error } = await supabase.storage.from(RE_BUCKET).upload(path, file); setBusy(false);
    if (error) { toast.error(`Could not attach the file: ${error.message}`); return; }
    onChange([...files, { path, name: file.name, kind }]);
  };
  const open = async (path: string) => { const { data, error } = await supabase.storage.from(RE_BUCKET).createSignedUrl(path, 300); if (error || !data?.signedUrl) { toast.error('Could not open the file.'); return; } window.open(data.signedUrl, '_blank', 'noopener,noreferrer'); };
  const remove = async (f: FileRef) => { await supabase.storage.from(RE_BUCKET).remove([f.path]); onChange(files.filter((x) => x.path !== f.path)); };
  return (<div className="space-y-2">
    {files.length > 0 && <ul className="space-y-1">{files.map((f) => <li key={f.path} className="flex items-center gap-2 text-xs"><button type="button" className="underline text-left truncate" onClick={() => open(f.path)}>{f.kind ? `${f.kind}: ` : ''}{f.name}</button><Button variant="ghost" size="sm" className="h-6 w-6 p-0" aria-label={`Remove ${f.name}`} onClick={() => remove(f)}><X className="h-3 w-3" /></Button></li>)}</ul>}
    <div className="flex flex-wrap items-center gap-2">
      {kinds && <select aria-label="File type" className="h-8 rounded-md border border-input bg-background px-2 text-xs" value={kind} onChange={(e) => setKind(e.target.value)}>{kinds.map((k) => <option key={k}>{k}</option>)}</select>}
      <Button variant="outline" size="sm" disabled={busy} onClick={() => ref.current?.click()}>{busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Paperclip className="h-4 w-4 mr-1" />}{label}</Button>
      <input ref={ref} type="file" accept={accept} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f); }} />
    </div>
  </div>);
}
