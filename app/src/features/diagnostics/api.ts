import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from '../../lib/config';
import { supabase } from '../../lib/supabase';

export type SemaforoEstado = 'en_tiempo' | 'riesgo_atraso' | 'atrasado';
export type SemaforoColor = 'verde' | 'amarillo' | 'rojo';

export interface DiagnosticRow {
  id: string;
  folio: string;
  company_id: string;
  fase_actual: number;
  estado: string;
  proximo_hito: string | null;
  semaforo_atraso: SemaforoColor;
  semaforo_estado: SemaforoEstado;
}

export interface ReprogramRow {
  id: number;
  hito: string;
  fecha_original: string;
  fecha_nueva: string;
  causa: 'empresa' | 'equipo' | 'externa';
  justificacion: string;
  reprogramado_por: string;
  created_at: string;
}

export class DiagnosticApiError extends Error {
  readonly kind: 'config' | 'auth' | 'network' | 'validation' | 'server';
  constructor(kind: DiagnosticApiError['kind'], message: string) {
    super(message);
    this.name = 'DiagnosticApiError';
    this.kind = kind;
  }
}

function db() {
  if (!isSupabaseConfigured || !supabase) {
    throw new DiagnosticApiError('config', 'La configuración de Supabase está incompleta.');
  }
  return supabase;
}

export async function fetchDiagnostics(): Promise<DiagnosticRow[]> {
  const { data, error } = await db()
    .from('v_diagnostic_atraso')
    .select('id,folio,company_id,fase_actual,estado,proximo_hito,semaforo_atraso,semaforo_estado')
    .order('folio', { ascending: true });
  if (error) throw new DiagnosticApiError('server', error.message);
  return (data ?? []) as DiagnosticRow[];
}

export async function fetchDiagnostic(diagnosticId: string): Promise<DiagnosticRow | null> {
  const { data, error } = await db()
    .from('v_diagnostic_atraso')
    .select('id,folio,company_id,fase_actual,estado,proximo_hito,semaforo_atraso,semaforo_estado')
    .eq('id', diagnosticId)
    .maybeSingle();
  if (error) throw new DiagnosticApiError('server', error.message);
  return (data ?? null) as DiagnosticRow | null;
}

export async function fetchHistory(diagnosticId: string): Promise<ReprogramRow[]> {
  const { data, error } = await db()
    .from('milestone_reprogramming')
    .select('id,hito,fecha_original,fecha_nueva,causa,justificacion,reprogramado_por,created_at')
    .eq('diagnostic_id', diagnosticId)
    .order('created_at', { ascending: false });
  if (error) throw new DiagnosticApiError('server', error.message);
  return (data ?? []) as ReprogramRow[];
}

export async function fetchMyRole(diagnosticId: string): Promise<string | null> {
  const { data: session } = await db().auth.getSession();
  const userId = session.session?.user.id;
  if (!userId) throw new DiagnosticApiError('auth', 'Sesión no válida.');
  const { data, error } = await db()
    .from('project_members')
    .select('role')
    .eq('diagnostic_id', diagnosticId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new DiagnosticApiError('server', error.message);
  return (data?.role as string | undefined) ?? null;
}

export interface ReprogramInput {
  hito: string;
  fechaOriginal: string;
  fechaNueva: string;
  justificacion: string;
  causa: 'empresa' | 'equipo' | 'externa';
}

export interface ReprogramResult {
  hito: string;
  fecha_nueva: string;
  semaforo_atraso: string;
  semaforo_estado?: SemaforoEstado;
  reprogramaciones?: number;
}

export async function reprogramMilestone(
  diagnosticId: string,
  input: ReprogramInput,
): Promise<ReprogramResult> {
  const { data: session } = await db().auth.getSession();
  const token = session.session?.access_token;
  if (!token) throw new DiagnosticApiError('auth', 'Tu sesión expiró.');
  let response: Response;
  try {
    response = await fetch(
      `${SUPABASE_URL}/functions/v1/ef-12-reprogram-milestone/diagnostics/${diagnosticId}/reprogram-milestone`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          'idempotency-key': globalThis.crypto?.randomUUID?.() ?? '',
        },
        body: JSON.stringify({
          diagnostic_id: diagnosticId,
          hito: input.hito,
          fecha_original: input.fechaOriginal,
          fecha_nueva: input.fechaNueva,
          justificacion: input.justificacion,
          causa: input.causa,
        }),
      },
    );
  } catch {
    throw new DiagnosticApiError('network', 'No fue posible contactar el servidor.');
  }
  const text = await response.text();
  const parsed = text ? JSON.parse(text) as Record<string, unknown> : {};
  if (!response.ok) {
    const error = parsed.error as { message?: string } | undefined;
    throw new DiagnosticApiError(
      response.status >= 500 ? 'server' : 'validation',
      error?.message ?? 'No fue posible reprogramar el hito.',
    );
  }
  return parsed as unknown as ReprogramResult;
}
