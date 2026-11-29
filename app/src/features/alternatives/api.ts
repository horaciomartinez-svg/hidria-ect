import { isSupabaseConfigured } from '../../lib/config';
import { supabase } from '../../lib/supabase';
import type {
  Alternative,
  AlternativeDiagnostic,
  AlternativeInput,
  AlternativesContext,
  GateInfo,
} from './types';

/**
 * M9 mínimo — alternativas (F1-15a).
 *
 * CRUD PostgREST bajo RLS; validación R4 por RPC authenticated (sólo coordinador).
 * La UI nunca envía `validado_r4/validado_por/validado_en` ni calcula el gate/p9.
 */
export type AlternativeErrorKind =
  | 'config'
  | 'auth'
  | 'forbidden'
  | 'conflict'
  | 'validation'
  | 'not_found'
  | 'network'
  | 'unknown';

export class AlternativeApiError extends Error {
  readonly kind: AlternativeErrorKind;
  readonly code?: string;
  readonly details?: unknown;
  readonly status?: number;

  constructor(
    kind: AlternativeErrorKind,
    message: string,
    options: { code?: string; details?: unknown; status?: number } = {},
  ) {
    super(message);
    this.name = 'AlternativeApiError';
    this.kind = kind;
    this.code = options.code;
    this.details = options.details;
    this.status = options.status;
  }
}

function client() {
  if (!isSupabaseConfigured || !supabase) {
    throw new AlternativeApiError(
      'config',
      'La configuración de Supabase está incompleta en este despliegue.',
    );
  }
  return supabase;
}

function postgresError(error: { code?: string; message?: string; details?: string } | null): AlternativeApiError {
  const code = error?.code;
  if (code === '42501' || code === 'PGRST301') {
    return new AlternativeApiError(
      'forbidden',
      'La cartera está validada o no tienes permiso para modificarla (RLS/guards).',
      { code, details: error?.details },
    );
  }
  if (code === '23505') {
    return new AlternativeApiError('conflict', 'La alternativa ya existe o entra en conflicto.', {
      code,
      details: error?.details,
    });
  }
  if (code === '23514' || code === '23503' || code === '22P02') {
    return new AlternativeApiError('validation', 'Los datos de la alternativa no son válidos.', {
      code,
      details: error?.details,
    });
  }
  return new AlternativeApiError('unknown', error?.message ?? 'No fue posible completar la operación.', {
    code,
    details: error?.details,
  });
}

const DIAGNOSTIC_COLUMNS = 'id, folio, fase_actual, estado, companies(razon_social)';
const ALTERNATIVE_COLUMNS =
  'id, diagnostic_id, jerarquia, descripcion, factores_mejora, ahorro_m3_anio, ahorro_financiero, capex, opex, retorno_simple, prioridad, verificado_v3, validado_r4, validado_por, validado_en, created_at';

interface RawDiagnostic {
  id: string;
  folio: string | null;
  fase_actual: number;
  estado: string;
  companies: { razon_social: string } | { razon_social: string }[] | null;
}

function companyName(raw: RawDiagnostic): string | null {
  const company = Array.isArray(raw.companies) ? raw.companies[0] : raw.companies;
  return company?.razon_social ?? null;
}

async function rolesForUser(
  userId: string,
): Promise<Map<string, AlternativeDiagnostic['diagnosticRole']>> {
  const db = client();
  const { data, error } = await db
    .from('project_members')
    .select('diagnostic_id, role')
    .eq('user_id', userId);
  if (error) throw postgresError(error);
  const roles = new Map<string, AlternativeDiagnostic['diagnosticRole']>();
  for (const row of (data ?? []) as Array<{ diagnostic_id: string; role: AlternativeDiagnostic['diagnosticRole'] }>) {
    roles.set(row.diagnostic_id, row.role);
  }
  return roles;
}

function mapDiagnostic(
  raw: RawDiagnostic,
  role: AlternativeDiagnostic['diagnosticRole'],
): AlternativeDiagnostic {
  return {
    id: raw.id,
    folio: raw.folio,
    company_name: companyName(raw),
    fase_actual: raw.fase_actual,
    estado: raw.estado,
    diagnosticRole: role,
  };
}

export async function listAlternativeDiagnostics(userId: string): Promise<AlternativeDiagnostic[]> {
  const db = client();
  const { data, error } = await db
    .from('diagnostics')
    .select(DIAGNOSTIC_COLUMNS)
    .order('created_at', { ascending: false });
  if (error) throw postgresError(error);
  const roles = await rolesForUser(userId);
  return ((data ?? []) as unknown as RawDiagnostic[]).map((row) =>
    mapDiagnostic(row, roles.get(row.id) ?? null),
  );
}

async function getDiagnostic(
  diagnosticId: string,
  userId: string,
): Promise<AlternativeDiagnostic | null> {
  const db = client();
  const { data, error } = await db
    .from('diagnostics')
    .select(DIAGNOSTIC_COLUMNS)
    .eq('id', diagnosticId)
    .maybeSingle();
  if (error) throw postgresError(error);
  if (!data) return null;
  const roles = await rolesForUser(userId);
  return mapDiagnostic(data as unknown as RawDiagnostic, roles.get(diagnosticId) ?? null);
}

async function getGates(diagnosticId: string): Promise<GateInfo> {
  const db = client();
  const [bheResult, fichaResult] = await Promise.all([
    db
      .from('water_balances')
      .select('estado, version')
      .eq('diagnostic_id', diagnosticId)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle(),
    db
      .from('logbook_entries')
      .select('id, folio, estado')
      .eq('diagnostic_id', diagnosticId)
      .eq('clave', 'R4')
      .eq('estado', 'cerrada')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle(),
  ]);
  if (bheResult.error) throw postgresError(bheResult.error);
  if (fichaResult.error) throw postgresError(fichaResult.error);
  const bhe = bheResult.data as { estado?: string } | null;
  const ficha = fichaResult.data as { id: string; folio: string; estado: string } | null;
  return {
    bheEstado: bhe?.estado ?? null,
    fichaR4: ficha ?? null,
  };
}

export async function getAlternativesContext(
  diagnosticId: string,
  userId: string,
): Promise<AlternativesContext | null> {
  const db = client();
  const diagnostic = await getDiagnostic(diagnosticId, userId);
  if (!diagnostic) return null;
  const [alternativesResult, gates] = await Promise.all([
    db
      .from('alternatives')
      .select(ALTERNATIVE_COLUMNS)
      .eq('diagnostic_id', diagnosticId)
      .order('jerarquia', { ascending: true })
      .order('created_at', { ascending: true }),
    getGates(diagnosticId),
  ]);
  if (alternativesResult.error) throw postgresError(alternativesResult.error);
  return {
    diagnostic,
    alternatives: (alternativesResult.data ?? []) as unknown as Alternative[],
    gates,
  };
}

function payloadFromInput(input: AlternativeInput): Record<string, unknown> {
  return {
    jerarquia: input.jerarquia,
    descripcion: input.descripcion.trim(),
    factores_mejora: input.factores_mejora,
    ahorro_m3_anio: input.ahorro_m3_anio?.trim() ? Number(input.ahorro_m3_anio) : null,
    ahorro_financiero: input.ahorro_financiero?.trim() ? Number(input.ahorro_financiero) : null,
    capex: input.capex?.trim() ? Number(input.capex) : null,
    opex: input.opex?.trim() ? Number(input.opex) : null,
    retorno_simple: input.retorno_simple?.trim() ? Number(input.retorno_simple) : null,
    prioridad: input.prioridad,
    verificado_v3: input.verificado_v3,
  };
}

export async function createAlternative(
  diagnosticId: string,
  input: AlternativeInput,
): Promise<void> {
  const db = client();
  const { error } = await db
    .from('alternatives')
    .insert({ diagnostic_id: diagnosticId, ...payloadFromInput(input) });
  if (error) throw postgresError(error);
}

export async function updateAlternative(
  alternativeId: string,
  input: AlternativeInput,
): Promise<void> {
  const db = client();
  const { error } = await db.from('alternatives').update(payloadFromInput(input)).eq('id', alternativeId);
  if (error) throw postgresError(error);
}

export async function deleteAlternative(alternativeId: string): Promise<void> {
  const db = client();
  const { error } = await db.from('alternatives').delete().eq('id', alternativeId);
  if (error) throw postgresError(error);
}

export interface ValidateR4Result {
  diagnostic_id: string;
  validadas: number;
  validado_en: string;
  replayed: boolean;
}

interface RpcEnvelope {
  ok?: boolean;
  replayed?: boolean;
  code?: string;
  message?: string;
  data?: { diagnostic_id?: string; validadas?: number; validado_en?: string };
}

function statusForCode(code?: string): number {
  if (code === 'FORBIDDEN_ROLE' || code === 'FORBIDDEN_NOT_MEMBER') return 403;
  if ((code ?? '').startsWith('VALIDATION')) return 422;
  if (code === 'CONFLICT_STATE' || code === 'GATE_BHE_R3' || code === 'GATE_FICHA') return 409;
  return 409;
}

function rpcError(status: number, envelope: RpcEnvelope | null, fallback: string): AlternativeApiError {
  const code = envelope?.code;
  const kind: AlternativeErrorKind =
    status === 401
      ? 'auth'
      : status === 403 || code === 'FORBIDDEN_ROLE'
        ? 'forbidden'
        : status === 409 || code === 'CONFLICT_STATE' || code === 'GATE_BHE_R3' || code === 'GATE_FICHA'
          ? 'conflict'
          : status === 422 || (code ?? '').startsWith('VALIDATION')
            ? 'validation'
            : 'unknown';
  return new AlternativeApiError(
    kind,
    envelope?.message ?? fallback,
    { code, status },
  );
}

export async function validateAlternativesR4(diagnosticId: string): Promise<ValidateR4Result> {
  const db = client();
  const idempotencyKey =
    globalThis.crypto?.randomUUID?.() ?? `f115-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const { data, error } = await db.rpc('fn_validate_alternatives_r4', {
    p_diagnostic_id: diagnosticId,
    p_idempotency_key: idempotencyKey,
    p_request_hash: null,
  });
  if (error) {
    throw rpcError(
      statusForCode(error.code),
      { code: error.code, message: error.message },
      error.message ?? 'No fue posible validar la cartera R4.',
    );
  }
  const envelope = (data ?? null) as RpcEnvelope | null;
  if (!envelope || envelope.ok !== true) {
    throw rpcError(
      statusForCode(envelope?.code),
      envelope,
      'La validación R4 no está disponible para esta cartera.',
    );
  }
  const result = envelope.data ?? {};
  return {
    diagnostic_id: String(result.diagnostic_id ?? diagnosticId),
    validadas: Number(result.validadas ?? 0),
    validado_en: String(result.validado_en ?? ''),
    replayed: Boolean(envelope.replayed),
  };
}
