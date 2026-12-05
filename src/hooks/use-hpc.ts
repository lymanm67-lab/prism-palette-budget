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
      const { data, error } = await supabase.from('hp_worksheets' as any).select('id,data').eq('household_id', household!.id).eq('worksheet_type', type).is('deleted_at', null).limit(1).maybeSingle();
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
      const existing = qc.getQueryData<any>(['hpc', household.id, type]);
      if (existing?.id) {
        const { error } = await supabase.from('hp_worksheets' as any).update({ data: { value: v } } as any).eq('id', existing.id);
        if (error) throw error;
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
