import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { Plus, Trash2 } from 'lucide-react';

export type Field = { key: string; label: string; type?: 'text' | 'number' | 'date' | 'select' | 'bool' | 'textarea'; options?: string[]; hint?: string; wide?: boolean };
export type Row = Record<string, any> & { id: string };
export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

export function FieldInput({ f, value, onChange, onBlur }: { f: Field; value: any; onChange: (v: any) => void; onBlur?: () => void }) {
  const id = `f-${f.key}-${Math.random().toString(36).slice(2, 7)}`;
  return (
    <div className={f.wide || f.type === 'textarea' ? 'sm:col-span-2 lg:col-span-3' : ''}>
      <Label htmlFor={id} className="text-xs">{f.label}</Label>
      {f.type === 'select' ? (
        <select id={id} className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">Unknown</option>
          {typeof value === 'string' && value && !f.options?.includes(value) && <option value={value}>{value}</option>}
          {(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : f.type === 'bool' ? (
        <select id={id} className="w-full h-9 rounded-md border border-input bg-background px-2 text-sm" value={value === true ? 'yes' : value === false ? 'no' : ''} onChange={(e) => onChange(e.target.value === 'yes' ? true : e.target.value === 'no' ? false : null)}>
          <option value="">Unknown</option><option value="yes">Yes</option><option value="no">No</option>
        </select>
      ) : f.type === 'textarea' ? (
        <textarea id={id} className="w-full min-h-[60px] rounded-md border border-input bg-background px-2 py-1 text-sm" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input id={id} onBlur={onBlur} type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'} placeholder={f.type === 'number' ? 'Unknown' : ''} value={value ?? ''}
          onChange={(e) => onChange(f.type === 'number' ? (e.target.value === '' ? null : +e.target.value) : e.target.value)} />
      )}
      {f.hint && <p className="text-[10px] text-muted-foreground mt-0.5">{f.hint}</p>}
    </div>
  );
}

export function RecordTable({ rows, setRows, fields, addLabel, titleKey, empty, extra, onFieldBlur }: {
  rows: Row[]; setRows: (fn: (r: Row[]) => Row[]) => void; fields: Field[]; addLabel: string; titleKey: string; empty: string;
  extra?: (r: Row) => React.ReactNode;
  onFieldBlur?: (row: Row, field: string) => void;
}) {
  const update = (id: string, key: string, v: any) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [key]: v } : r)));
  return (
    <div className="space-y-3">
      {rows.length === 0 && <p className="text-sm text-muted-foreground">{empty}</p>}
      {rows.map((r, i) => (
        <Card key={r.id} className="border-border/50 bg-card/60">
          <CardContent className="pt-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-sm">{r[titleKey] || `Item ${i + 1}`}</p>
              <Button variant="ghost" size="sm" aria-label="Delete" onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}><Trash2 className="h-4 w-4" /></Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map((f) => <FieldInput key={f.key} f={f} value={r[f.key]} onChange={(v) => update(r.id, f.key, v)} onBlur={() => onFieldBlur?.(r, f.key)} />)}
            </div>
            {extra?.(r)}
          </CardContent>
        </Card>
      ))}
      <Button variant="outline" size="sm" onClick={() => setRows((rs) => [...rs, { id: newId() }])}><Plus className="h-4 w-4 mr-1" />{addLabel}</Button>
    </div>
  );
}
