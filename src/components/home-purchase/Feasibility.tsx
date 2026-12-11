// Renovation feasibility for one saved home: can the project be built on this lot? Kept apart from cost and resale value.
import { useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Plus, Trash2, Paperclip, Loader2, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useHousehold } from '@/contexts/HouseholdContext';
import { FieldInput, newId, type Field } from '@/components/home-purchase/RecordTable';
import { PROJECT_TYPES, STATUS_LABEL, newProject, markVerified, applyEdit, unknownFacts, feasibilitySummary, type FeasibilityProject } from '@/lib/homePurchase/feasibility';

export const FEASIBILITY_BUCKET = 'credit-documents';
const MAX_BYTES = 20 * 1024 * 1024;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const FIELDS: Field[] = [
  { key: 'type', label: 'Project', type: 'select', options: [...PROJECT_TYPES] },
  { key: 'lotWidthFt', label: 'Lot width (ft)', type: 'number' }, { key: 'lotDepthFt', label: 'Lot depth (ft)', type: 'number' },
  { key: 'setbackFrontFt', label: 'Front setback (ft)', type: 'number' }, { key: 'setbackSideFt', label: 'Side setback (ft)', type: 'number' }, { key: 'setbackRearFt', label: 'Rear setback (ft)', type: 'number' },
  { key: 'setbackNotes', label: 'Other setback rules', type: 'textarea' },
  { key: 'easements', label: 'Known easements', type: 'textarea' },
  { key: 'permitQuestions', label: 'Permit questions', type: 'textarea' },
  { key: 'sourceUrl', label: 'Source link', wide: true },
  { key: 'verifiedOn', label: 'Verification date', type: 'date' },
  { key: 'verificationNote', label: 'Verification note', type: 'textarea', hint: 'Who you spoke with at the local office and what they confirmed' },
];

export default function Feasibility({ homeId, projects, onChange }: { homeId: string; projects: FeasibilityProject[]; onChange: (fn: (list: FeasibilityProject[]) => FeasibilityProject[]) => void }) {
  const { household } = useHousehold();
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const target = useRef<string | null>(null);
  const edit = (id: string, patch: Partial<FeasibilityProject>) => onChange((l) => l.map((p) => (p.id === id ? applyEdit(p, patch) : p)));
  const sum = feasibilitySummary(projects);

  const upload = async (file: File) => {
    const id = target.current; if (!id || !household) return;
    if (file.size > MAX_BYTES) { toast.error('That file is over 20 MB.'); return; }
    setBusy(id);
    const path = `${household.id}/home-feasibility/${homeId}/${id}-${Date.now()}-${file.name.replace(/[^\w.\-]+/g, '_')}`;
    const { error } = await supabase.storage.from(FEASIBILITY_BUCKET).upload(path, file);
    setBusy(null);
    if (error) { toast.error(`Could not attach the document: ${error.message}`); return; }
    const old = projects.find((p) => p.id === id)?.document?.path;
    if (old) await supabase.storage.from(FEASIBILITY_BUCKET).remove([old]);
    edit(id, { document: { path, name: file.name } });
  };
  const open = async (path: string) => {
    const { data, error } = await supabase.storage.from(FEASIBILITY_BUCKET).createSignedUrl(path, 300);
    if (error || !data?.signedUrl) { toast.error('Could not open the document.'); return; }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };
  const removeDoc = async (p: FeasibilityProject) => {
    if (p.document?.path) await supabase.storage.from(FEASIBILITY_BUCKET).remove([p.document.path]);
    edit(p.id, { document: null });
  };
  const verify = (p: FeasibilityProject) => {
    const r = markVerified(p, today());
    setErrors((e) => ({ ...e, [p.id]: r.error ?? '' }));
    if (!r.error) onChange((l) => l.map((x) => (x.id === p.id ? r.project : x)));
  };
  const removeProject = async (p: FeasibilityProject) => {
    if (!window.confirm(`Remove the ${p.type || 'project'} feasibility record${p.document ? ' and its attached document' : ''}?`)) return;
    if (p.document?.path) await supabase.storage.from(FEASIBILITY_BUCKET).remove([p.document.path]);
    onChange((l) => l.filter((x) => x.id !== p.id));
  };

  return (<div className="space-y-4">
    <p className="text-sm text-muted-foreground">Can each project actually be built on this lot? Record what the zoning, building or county office says. This is separate from renovation cost and resale value — nothing here changes those numbers.</p>
    {sum.total > 0 && <p className="text-sm">{sum.verified} of {sum.total} verified with the local office; {sum.needsVerification} still need{sum.needsVerification === 1 ? 's' : ''} verification.</p>}
    <input ref={fileRef} type="file" className="hidden" aria-label="Supporting document file" accept=".pdf,.png,.jpg,.jpeg,.webp,.heic,.doc,.docx,.txt"
      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f); }} />
    {projects.map((p) => { const verified = p.status === 'VERIFIED_LOCAL_OFFICE'; const missing = unknownFacts(p); return (
      <div key={p.id} className="rounded-lg border border-border/50 bg-card/50 p-3 space-y-3" data-testid="feasibility-project">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold">{p.type || 'Project'}</p>
          <Badge className={verified ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-black'}>{STATUS_LABEL[p.status]}</Badge>
          <Button variant="ghost" size="sm" className="ml-auto" aria-label={`Delete ${p.type || 'project'} feasibility`} onClick={() => removeProject(p)}><Trash2 className="h-4 w-4" /></Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{FIELDS.map((f) => <FieldInput key={f.key} f={f} value={(p as any)[f.key]} onChange={(v) => edit(p.id, { [f.key]: v === '' ? null : v })} />)}</div>
        {p.sourceUrl && /^https?:\/\//i.test(p.sourceUrl) && <a className="inline-flex items-center gap-1 text-sm underline" href={p.sourceUrl} target="_blank" rel="noopener noreferrer">Open the source<ExternalLink className="h-3 w-3" /></a>}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {p.document ? <>
            <Paperclip className="h-4 w-4" /><button type="button" className="underline" onClick={() => open(p.document!.path)}>{p.document.name}</button>
            <Button variant="ghost" size="sm" onClick={() => removeDoc(p)}>Remove document</Button>
          </> : <span className="text-muted-foreground">No supporting document attached.</span>}
          <Button variant="outline" size="sm" disabled={busy === p.id} onClick={() => { target.current = p.id; fileRef.current?.click(); }}>
            {busy === p.id ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Paperclip className="h-4 w-4 mr-1" />}{p.document ? 'Replace document' : 'Attach supporting document'}</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {verified ? <Button variant="outline" size="sm" onClick={() => edit(p.id, { status: 'NEEDS_VERIFICATION' })}>Change back to Needs Verification</Button>
            : <Button size="sm" onClick={() => verify(p)}>Mark as Verified With Local Office</Button>}
          {errors[p.id] && !verified && <p className="text-sm text-amber-500" role="alert">{errors[p.id]}</p>}
        </div>
        {missing.length > 0 && <p className="text-xs text-muted-foreground">Not recorded yet: {missing.join(', ')}.</p>}
      </div>); })}
    <div className="flex flex-wrap gap-2">{PROJECT_TYPES.map((t) =>
      <Button key={t} variant="outline" size="sm" onClick={() => onChange((l) => [...l, newProject(newId(), t)])}><Plus className="h-4 w-4 mr-1" />{t}</Button>)}</div>
  </div>);
}
