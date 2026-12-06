import { isSupabaseConfigured } from '../../lib/config';
import { supabase } from '../../lib/supabase';

export type { GanttItem } from './gantt';

export class PlanApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlanApiError';
  }
}

function client() {
  if (!isSupabaseConfigured || !supabase) {
    throw new PlanApiError('La configuración de Supabase está incompleta.');
  }
  return supabase;
}

export async function fetchPlan(
  diagnosticId: string,
): Promise<import('./gantt').GanttItem[]> {
  const { data, error } = await client()
    .from('v_action_plan_gantt')
    .select('id,accion,responsable,estado,orden,hito,prioridad,indicador,meta,responsable_rol,dependencia_tipo,depende_de,linea_base_inicio,linea_base_fin,fecha_inicio_actual,fecha_fin_actual,fecha_reprogramada')
    .eq('diagnostic_id', diagnosticId)
    .order('orden', { ascending: true });
  if (error) throw new PlanApiError(error.message);
  return (data ?? []) as import('./gantt').GanttItem[];
}

export async function fetchAvance(diagnosticId: string): Promise<number> {
  const { data, error } = await client().rpc('fn_avance_plan', {
    p_diagnostic_id: diagnosticId,
  });
  if (error) throw new PlanApiError(error.message);
  const value = Number(data);
  return Number.isFinite(value) ? value : 0;
}
