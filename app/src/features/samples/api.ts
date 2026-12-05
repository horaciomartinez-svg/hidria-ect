import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from '../../lib/config';
import { supabase } from '../../lib/supabase';
import type {
  CustodyTransfer,
  DictamenGlobal,
  LabResult,
  LabResultInput,
  QualityParameter,
  Sample,
  SampleCreateInput,
  SampleDiagnostic,
  SampleListRow,
  TransferInput,
} from './types';

/**
 * M7 mínimo — capa de datos de muestras/custodia (F1-13a).
 *
 * INSERT directo bajo RLS (sin EF en F1-13); folio/org/estado/`ts`/auditoría server-side.
 * La UI no envía `codigo`, `organization_id`, `diagnostic_id`, `estado`, `ts` ni etapa.
 */
export type SampleErrorKind =
  | 'config'
  | 'auth'
  | 'forbidden'
  | 'conflict'
  | 'validation'
  | 'not_found'
  | 'network'
  | 'unknown';

export class SampleApiError extends Error {
  readonly kind: SampleErrorKind;
  readonly code?: string;
  readonly details?: unknown;
  readonly status?: number;

  constructor(
    kind: SampleErrorKind,
    message: string,
    options: { code?: string; details?: unknown; status?: number } = {},
  ) {
    super(message);
    this.name = 'SampleApiError';
    this.kind = kind;
    this.code = options.code;
    this.details = options.details;
    this.status = options.status;
  }
}

function postgresError(error: { code?: string; message?: string; details?: string } | null): SampleApiError {
  const code = error?.code;
  if (code === '42501' || code === 'PGRST301') {
    const repeated = (error?.message ?? '').toLowerCase().includes('ya firm');
    return new SampleApiError(
      'forbidden',
      repeated
        ? 'Ya firmaste una etapa de esta cadena; otra persona debe firmar la siguiente.'
        : 'No tienes permiso o la cadena es inmutable (RLS/guards de custodia).',
      { code, details: error?.details },
    );
  }
  if (code === '23505') {
    return new SampleApiError('conflict', 'La secuencia ya existe o el folio está duplicado.', {
      code,
      details: error?.details,
    });
  }
  if (code === '23514' || code === '23503') {
    return new SampleApiError('validation', 'Los datos de la muestra/transferencia no son válidos.', {
      code,
      details: error?.details,
    });
  }
  if (code === 'P0001' || (error?.message ?? '').includes('secuencia')) {
    return new SampleApiError(
      'conflict',
      error?.message ?? 'La secuencia de custodia no es válida.',
      { code, details: error?.details },
    );
  }
  return new SampleApiError('unknown', error?.message ?? 'No fue posible completar la operación.', {
    code,
    details: error?.details,
  });
}

function client() {
  if (!isSupabaseConfigured || !supabase) {
    throw new SampleApiError(
      'config',
      'La configuración de Supabase está incompleta en este despliegue.',
    );
  }
  return supabase;
}

const DIAGNOSTIC_COLUMNS = 'id, folio, fase_actual, companies(razon_social)';
const SAMPLE_COLUMNS =
  'id, organization_id, diagnostic_id, codigo, punto, tipo_muestra, n_simples, colecta_ts, caudal_momentaneo, preservacion, params_solicitados, norma_ref, laboratorio, acreditacion_ema, estado, dictamen_manual, dictaminado_en, dictaminado_por, created_at';
const TRANSFER_COLUMNS =
  'sample_id, secuencia, etapa, person_name, person_role, person_org, ts, firma, temperatura_recepcion, integridad_recipiente, observaciones, recorded_by';
const LAB_COLUMNS =
  'sample_id, param_code, valor, unidad, metodo, informe_document_id, dictamen, dictamen_estado, limite_aplicable, norma_ref, created_by, created_at';

interface RawDiagnostic {
  id: string;
  folio: string | null;
  fase_actual: number;
  companies: { razon_social: string } | { razon_social: string }[] | null;
}

function companyName(raw: RawDiagnostic): string | null {
  const company = Array.isArray(raw.companies) ? raw.companies[0] : raw.companies;
  return company?.razon_social ?? null;
}

async function rolesForUser(
  userId: string,
): Promise<Map<string, SampleDiagnostic['diagnosticRole']>> {
  const db = client();
  const { data, error } = await db
    .from('project_members')
    .select('diagnostic_id, role')
    .eq('user_id', userId);
  if (error) throw postgresError(error);
  const roles = new Map<string, SampleDiagnostic['diagnosticRole']>();
  for (const row of (data ?? []) as Array<{ diagnostic_id: string; role: SampleDiagnostic['diagnosticRole'] }>) {
    roles.set(row.diagnostic_id, row.role);
  }
  return roles;
}

export async function listSamples(userId: string): Promise<SampleListRow[]> {
  const db = client();
  const { data, error } = await db
    .from('diagnostics')
    .select(DIAGNOSTIC_COLUMNS)
    .order('created_at', { ascending: false });
  if (error) throw postgresError(error);
  const roles = await rolesForUser(userId);
  const diagnostics = ((data ?? []) as unknown as RawDiagnostic[]).map((row) => ({
    id: row.id,
    folio: row.folio,
    company_name: companyName(row),
    fase_actual: row.fase_actual,
    diagnosticRole: roles.get(row.id) ?? null,
  }));
  if (diagnostics.length === 0) return [];
  const ids = diagnostics.map((diagnostic) => diagnostic.id);

  const samplesResult = await db
    .from('samples')
    .select(SAMPLE_COLUMNS)
    .in('diagnostic_id', ids)
    .order('created_at', { ascending: false });
  if (samplesResult.error) throw postgresError(samplesResult.error);
  const samples = (samplesResult.data ?? []) as unknown as Sample[];
  const sampleIds = samples.map((sample) => sample.id);

  let transfers: Array<{ sample_id: string; secuencia: number }> = [];
  if (sampleIds.length > 0) {
    const transfersResult = await db
      .from('custody_transfers')
      .select('sample_id, secuencia')
      .in('sample_id', sampleIds);
    if (transfersResult.error) throw postgresError(transfersResult.error);
    transfers = (transfersResult.data ?? []) as Array<{ sample_id: string; secuencia: number }>;
  }
  return diagnostics.map((diagnostic) => ({
    ...diagnostic,
    samples: samples
      .filter((sample) => sample.diagnostic_id === diagnostic.id)
      .map((sample) => {
        const sampleTransfers = transfers.filter((transfer) => transfer.sample_id === sample.id);
        return {
          ...sample,
          transferCount: sampleTransfers.length,
          maxSequence: sampleTransfers.reduce((max, transfer) => Math.max(max, transfer.secuencia), 0),
        };
      }),
  }));
}

export async function getSampleDiagnostic(
  diagnosticId: string,
  userId: string,
): Promise<SampleDiagnostic | null> {
  const db = client();
  const { data, error } = await db
    .from('diagnostics')
    .select(DIAGNOSTIC_COLUMNS)
    .eq('id', diagnosticId)
    .maybeSingle();
  if (error) throw postgresError(error);
  if (!data) return null;
  const roles = await rolesForUser(userId);
  const row = data as unknown as RawDiagnostic;
  return {
    id: row.id,
    folio: row.folio,
    company_name: companyName(row),
    fase_actual: row.fase_actual,
    diagnosticRole: roles.get(diagnosticId) ?? null,
  };
}

export async function listQualityParameters(): Promise<QualityParameter[]> {
  const db = client();
  const { data, error } = await db
    .from('quality_parameters_catalog')
    .select('code, nombre, grupo, unidad_default')
    .order('grupo', { ascending: true })
    .order('code', { ascending: true });
  if (error) throw postgresError(error);
  return (data ?? []) as unknown as QualityParameter[];
}

export interface SampleContextData {
  sample: Sample;
  diagnostic: SampleDiagnostic;
  transfers: CustodyTransfer[];
  catalog: QualityParameter[];
  profileName: string | null;
  labResults: LabResult[];
}

async function getCurrentProfileName(userId: string): Promise<string | null> {
  const db = client();
  const { data, error } = await db
    .from('profiles')
    .select('full_name')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) return null;
  return (data as { full_name?: string } | null)?.full_name ?? null;
}

export async function getSampleContext(
  sampleId: string,
  userId: string,
): Promise<SampleContextData | null> {
  const db = client();
  const { data: sampleData, error: sampleError } = await db
    .from('samples')
    .select(SAMPLE_COLUMNS)
    .eq('id', sampleId)
    .maybeSingle();
  if (sampleError) throw postgresError(sampleError);
  if (!sampleData) return null;
  const sample = sampleData as unknown as Sample;
  const [diagnostic, transfersResult, catalog, profileName, labResult] = await Promise.all([
    getSampleDiagnostic(sample.diagnostic_id, userId),
    db
      .from('custody_transfers')
      .select(TRANSFER_COLUMNS)
      .eq('sample_id', sample.id)
      .order('secuencia', { ascending: true }),
    listQualityParameters(),
    getCurrentProfileName(userId),
    db
      .from('lab_results')
      .select(LAB_COLUMNS)
      .eq('sample_id', sample.id)
      .order('param_code', { ascending: true }),
  ]);
  if (!diagnostic) return null;
  if (transfersResult.error) throw postgresError(transfersResult.error);
  if (labResult.error) throw postgresError(labResult.error);
  return {
    sample,
    diagnostic,
    transfers: (transfersResult.data ?? []) as unknown as CustodyTransfer[],
    catalog,
    profileName,
    labResults: (labResult.data ?? []) as unknown as LabResult[],
  };
}

export async function createSample(
  diagnosticId: string,
  input: SampleCreateInput,
): Promise<Sample> {
  const db = client();
  const { data, error } = await db
    .from('samples')
    .insert({
      diagnostic_id: diagnosticId,
      punto: input.punto,
      tipo_muestra: input.tipo_muestra,
      n_simples: input.tipo_muestra === 'compuesta' ? input.n_simples : null,
      caudal_momentaneo:
        input.caudal_momentaneo && input.caudal_momentaneo.trim()
          ? Number(input.caudal_momentaneo)
          : null,
      preservacion: input.preservacion?.trim() || null,
      params_solicitados: input.params_solicitados,
      norma_ref: input.norma_ref?.trim() || null,
      laboratorio: input.laboratorio?.trim() || null,
      acreditacion_ema: input.acreditacion_ema,
    })
    .select(SAMPLE_COLUMNS)
    .single();
  if (error) throw postgresError(error);
  return data as unknown as Sample;
}

export async function addCustodyTransfer(
  sampleId: string,
  sequence: 1 | 2 | 3,
  input: TransferInput,
): Promise<void> {
  const db = client();
  const payload: Record<string, unknown> = {
    sample_id: sampleId,
    secuencia: sequence,
    integridad_recipiente: input.integridad_recipiente,
  };
  if (sequence === 3) {
    payload.temperatura_recepcion = Number(input.temperatura_recepcion);
  }
  const { error } = await db.from('custody_transfers').insert(payload);
  if (error) throw postgresError(error);
}

/* ------------------------------------------------------------------------- */
/* EF-10 — dictamen de laboratorio                                           */
/* ------------------------------------------------------------------------- */

async function accessToken(): Promise<string> {
  const db = client();
  const { data } = await db.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new SampleApiError('auth', 'Tu sesión no es válida o expiró. Vuelve a iniciar sesión.');
  }
  return token;
}

interface ErrorEnvelope {
  error?: { code?: string; message?: string; details?: unknown };
}

function efError(status: number, body: unknown): SampleApiError {
  const envelope = (body ?? {}) as ErrorEnvelope;
  const code = envelope.error?.code;
  const kind: SampleErrorKind =
    status === 401
      ? 'auth'
      : status === 403 || code === 'FORBIDDEN_ROLE' || code === 'FORBIDDEN_NOT_MEMBER'
        ? 'forbidden'
        : status === 409 || code === 'GATE_CUSTODIA' || code === 'CONFLICT_STATE'
          ? 'conflict'
          : status === 422 || (code ?? '').startsWith('VALIDATION')
            ? 'validation'
            : 'unknown';
  const fallback =
    code === 'GATE_CUSTODIA'
      ? 'La cadena de custodia no está completa (3/3) o es inválida.'
      : code === 'CONFLICT_STATE'
        ? 'La muestra ya fue dictaminada o no admite dictamen en su estado actual.'
        : 'No fue posible registrar el dictamen.';
  return new SampleApiError(kind, envelope.error?.message ?? fallback, {
    code,
    details: envelope.error?.details,
    status,
  });
}

export interface LabDictamenResponse {
  sample_id: string;
  estado: string;
  dictamen_manual: DictamenGlobal;
  dictamenes: Array<{
    param_code: string;
    dictamen: boolean | null;
    estado?: 'cumple' | 'fuera_de_norma' | 'no_aplica' | null;
    limite_aplicable?: string | number | null;
    norma_ref?: string | null;
  }>;
}

export async function emitLabDictamen(
  sampleId: string,
  resultados: LabResultInput[],
  informeDocumentId?: string | null,
): Promise<LabDictamenResponse> {
  const token = await accessToken();
  let response: Response;
  try {
    response = await fetch(
      `${SUPABASE_URL}/functions/v1/ef-10-dictamen/samples/${sampleId}/dictamen`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          'idempotency-key': globalThis.crypto?.randomUUID?.() ?? '',
        },
        body: JSON.stringify({
          ...(informeDocumentId ? { informe_document_id: informeDocumentId } : {}),
          resultados: resultados.map((row) => ({
            param_code: row.param_code,
            valor: Number(row.valor),
            unidad: row.unidad.trim(),
            metodo: row.metodo?.trim() || undefined,
          })),
        }),
      },
    );
  } catch {
    throw new SampleApiError('network', 'No fue posible contactar el servidor de HIDRIA.');
  }
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text.length > 0 ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!response.ok) throw efError(response.status, parsed);
  const data = (parsed ?? {}) as Partial<LabDictamenResponse>;
  return {
    sample_id: String(data.sample_id ?? sampleId),
    estado: String(data.estado ?? 'resultados_recibidos'),
    dictamen_manual: (data.dictamen_manual ?? 'parcial') as DictamenGlobal,
    dictamenes: Array.isArray(data.dictamenes) ? data.dictamenes : [],
  };
}
