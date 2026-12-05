// Home Purchase Command Center storage: one hp_worksheets row per module (worksheet_type "hpc_<module>").
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useHousehold } from '@/contexts/HouseholdContext';
import { toast } from 'sonner';

async function ensureProject(householdId: string): Promise<string> {
  const { data } = await supabase.from('hp_projects' as any).select('id').eq('household_id', householdId).is('deleted_at', null).order('created_at').limit(1).maybeSingle();
  if (data) return (data as any).id;
  const { data: created, error } = await supabase.from('hp_projects' as any).insert({ household_id: householdId, name: 'Home Purchase', start_date: new Date().toISOString().slice(0, 10), target_close_date: '2027-10-31', status: 'active' } as any).select('id').single();
  if (error) throw error;
  return (created as any).id;
}

export function useHpcSheet<T>(module: string, initial: T) {
  const { household } = useHousehold();
  const qc = useQueryClient();
  const type = `hpc_${module}`;
  const q = useQuery({
    queryKey: ['hpc', household?.id, type],
    enabled: !!household,
    queryFn: async () => {
      const { data, error } = await supabase.from('hp_worksheets' as any).select('id,data').eq('household_id', household!.id).eq('worksheet_type', type).is('deleted_at', null).order('updated_at', { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data as unknown as { id: string; data: { value: T } } | null;
    },
  });
  const [value, setLocal] = useState<T>(initial);
  const loaded = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    if (q.isSuccess && !loaded.current) {
      loaded.current = true;
      if (q.data?.data?.value !== undefined) setLocal(q.data.data.value);
    }
  }, [q.isSuccess, q.data]);

  const persist = async (v: T) => {
    if (!household) return;
    try {
      // Look in the database, not just the query cache: a cold cache used to insert a second
      // row for the same module, and the reader could then pick up the empty one.
      const { data: found, error: findError } = await supabase.from('hp_worksheets' as any)
        .select('id').eq('household_id', household.id).eq('worksheet_type', type).is('deleted_at', null)
        .order('updated_at', { ascending: false });
      if (findError) throw findError;
      const rows = (found ?? []) as unknown as { id: string }[];
      if (rows.length) {
        const [keep, ...dupes] = rows;
        const { error } = await supabase.from('hp_worksheets' as any)
          .update({ data: { value: v }, updated_at: new Date().toISOString() } as any).eq('id', keep.id);
        if (error) throw error;
        if (dupes.length) {
          const { error: dupeError } = await supabase.from('hp_worksheets' as any)
            .update({ deleted_at: new Date().toISOString() } as any).in('id', dupes.map((r) => r.id));
          if (dupeError) throw dupeError;
        }
        qc.setQueryData(['hpc', household.id, type], { id: keep.id, data: { value: v } });
      } else {
        const project_id = await ensureProject(household.id);
        const { data, error } = await supabase.from('hp_worksheets' as any).insert({ household_id: household.id, project_id, worksheet_type: type, data: { value: v } } as any).select('id,data').single();
        if (error) throw error;
        qc.setQueryData(['hpc', household.id, type], data);
      }
    } catch (e: any) { toast.error(`Could not save: ${e.message ?? e}`); }
  };

  const setValue = (next: T | ((p: T) => T)) => {
    setLocal((prev) => {
      const v = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => persist(v), 700);
      return v;
    });
  };
  return { value, setValue, loading: q.isLoading };
}
