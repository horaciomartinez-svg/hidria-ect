import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from '../../lib/config';
import { supabase } from '../../lib/supabase';
import { uploadEvidenceDocument } from '../logbook/api';
import { canEmit } from './types';
import type {
  CompletenessRow,
  LogbookEntryMin,
  PhotoRow,
  ReportDiagnostic,
  ReporteMeta,
  ReportAcceptanceItem,
  ReportAcceptanceCheck,
  ReferenceSource,
} from './types';
import { acceptanceComplete as acceptanceIsComplete } from './types';

/**
 * M9 — capa de datos del Reporte (F1-12a).
 *
 * Matriz: RPC `fn_completeness` (authenticated); emisión/descarga: EF-07; fotos p10: EF-08 +
 * INSERT en `photo_log` bajo RLS. La UI no calcula el gate ni escribe `diagnostics`/`documents`.
 */
export type ReportErrorKind =
  | 'config'
  | 'auth'
  | 'forbidden'
  | 'conflict'
  | 'validation'
  | 'not_found'
  | 'network'
  | 'unknown';

export class ReportApiError extends Error {
  readonly kind: ReportErrorKind;
  readonly code?: string;
  readonly details?: unknown;
  readonly status?: number;

  constructor(
    kind: ReportErrorKind,
    message: string,
    options: { code?: string; details?: unknown; status?: number } = {},
  ) {
    super(message);
    this.name = 'ReportApiError';
    this.kind = kind;
    this.code = options.code;
    this.details = options.details;
    this.status = options.status;
  }
}

interface ErrorEnvelope {
  error?: { code?: string; message?: string; details?: unknown; ref?: string };
}

function kindForStatus(status: number, code?: string): ReportErrorKind {
  if (status === 401 || code === 'AUTH_INVALID') return 'auth';
  if (status === 403 || code === 'FORBIDDEN_ROLE' || code === 'FORBIDDEN_NOT_MEMBER') return 'forbidden';
  if (status === 404 || code === 'NOT_FOUND') return 'not_found';
  if (
    status === 409 ||
    code === 'CONFLICT_STATE' ||
    code === 'GATE_REPORTE_INCOMPLETO' ||
    code === 'GATE_FICHA' ||
    code === 'GATE_REPORTE'
  ) {
    return 'conflict';
  }
  if (status === 422 || (code ?? '').startsWith('VALIDATION')) return 'validation';
  return 'unknown';
}

function efError(status: number, body: unknown): ReportApiError {
  const envelope = (body ?? {}) as ErrorEnvelope;
  const code = envelope.error?.code;
  const fallback =
    code === 'GATE_REPORTE_INCOMPLETO'
      ? 'La matriz de completitud no está en 10/10.'
      : code === 'GATE_FICHA'
        ? 'Falta la ficha BIT-R5 cerrada.'
        : code === 'CONFLICT_STATE'
          ? 'El diagnóstico no está en un estado emitible o ya fue reportado.'
          : 'No fue posible completar la operación del reporte.';
  return new ReportApiError(kindForStatus(status, code), envelope.error?.message ?? fallback, {
    code,
    details: envelope.error?.details,
    status,
  });
}

function postgresError(error: { code?: string; message?: string } | null): ReportApiError {
  const code = error?.code;
  if (code === '42501' || code === 'PGRST301') {
    return new ReportApiError(
      'forbidden',
      'No tienes permiso sobre esta sección (RLS/guard por membresía/rol).',
      { code },
    );
  }
  return new ReportApiError('unknown', 'No fue posible cargar el reporte.', { code });
}

function client() {
  if (!isSupabaseConfigured || !supabase) {
    throw new ReportApiError(
      'config',
      'La configuración de Supabase está incompleta en este despliegue.',
    );
  }
  return supabase;
}

const DIAGNOSTIC_COLUMNS =
  'id, folio, fase_actual, estado, reporte_document_id, companies(razon_social)';

interface RawDiagnostic {
  id: string;
  folio: string | null;
  fase_actual: number;
  estado: string;
  reporte_document_id: string | null;
  companies: { razon_social: string } | { razon_social: string }[] | null;
}

function companyName(raw: RawDiagnostic): string | null {
  const company = Array.isArray(raw.companies) ? raw.companies[0] : raw.companies;
  return company?.razon_social ?? null;
}

async function rolesForUser(
  userId: string,
): Promise<Map<string, ReportDiagnostic['diagnosticRole']>> {
  const db = client();
  const { data, error } = await db
    .from('project_members')
    .select('diagnostic_id, role')
    .eq('user_id', userId);
  if (error) throw postgresError(error);
  const roles = new Map<string, ReportDiagnostic['diagnosticRole']>();
  for (const row of (data ?? []) as Array<{ diagnostic_id: string; role: ReportDiagnostic['diagnosticRole'] }>) {
    roles.set(row.diagnostic_id, row.role);
  }
  return roles;
}

function mapDiagnostic(raw: RawDiagnostic, role: ReportDiagnostic['diagnosticRole']): ReportDiagnostic {
  return {
    id: raw.id,
    folio: raw.folio,
    company_name: companyName(raw),
    fase_actual: raw.fase_actual,
    estado: raw.estado,
    reporte_document_id: raw.reporte_document_id,
    diagnosticRole: role,
  };
}

export async function listReportDiagnostics(userId: string): Promise<ReportDiagnostic[]> {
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

export async function getReportDiagnostic(
  diagnosticId: string,
  userId: string,
): Promise<ReportDiagnostic | null> {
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

export interface ReportContextData {
  diagnostic: ReportDiagnostic;
  matrix: CompletenessRow[];
  reporteEmitible: boolean;
  r5Entries: LogbookEntryMin[];
  photoEntries: LogbookEntryMin[];
  photos: PhotoRow[];
  reporte: ReporteMeta | null;
  reportError: string | null;
  acceptanceItems: ReportAcceptanceItem[];
  acceptanceChecks: ReportAcceptanceCheck[];
  acceptanceComplete: boolean;
  referenceSources: ReferenceSource[];
}

async function fetchMatrix(diagnosticId: string): Promise<CompletenessRow[]> {
  const db = client();
  const { data, error } = await db.rpc('fn_completeness', { p_diagnostic_id: diagnosticId });
  if (error) throw postgresError(error);
  return (Array.isArray(data) ? data : []) as CompletenessRow[];
}

async function fetchReportMeta(diagnosticId: string): Promise<ReporteMeta | null> {
  const token = await accessToken();
  let response: Response;
  try {
    response = await fetch(
      `${SUPABASE_URL}/functions/v1/ef-07-report/diagnostics/${diagnosticId}/report`,
      {
        method: 'GET',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          authorization: `Bearer ${token}`,
        },
      },
    );
  } catch {
    throw new ReportApiError('network', 'No fue posible contactar el servidor de HIDRIA.');
  }
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text.length > 0 ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!response.ok) throw efError(response.status, parsed);
  const data = (parsed ?? {}) as Record<string, unknown>;
  const candidate = (
    (data.reporte as Record<string, unknown> | undefined) ??
    (data.documento as Record<string, unknown> | undefined) ??
    (data.data as Record<string, unknown> | undefined)?.reporte ??
    data
  ) as Record<string, unknown>;
  if (!candidate || typeof candidate.document_id !== 'string') return null;
  return {
    document_id: String(candidate.document_id),
    folio: String(candidate.folio ?? ''),
    url_prefirmada_15min: String(candidate.url_prefirmada_15min ?? ''),
    emitido_en: String(candidate.emitido_en ?? ''),
    sha256: (candidate.sha256 as string | null | undefined) ?? null,
    size_bytes: (candidate.size_bytes as number | null | undefined) ?? null,
  };
}

export async function getReportContext(
  diagnosticId: string,
  userId: string,
): Promise<ReportContextData | null> {
  const db = client();
  const diagnostic = await getReportDiagnostic(diagnosticId, userId);
  if (!diagnostic) return null;

  const [matrix, entriesResult, photosResult, acceptanceItemsResult, acceptanceChecksResult, sourcesResult] = await Promise.all([
    fetchMatrix(diagnosticId),
    db
      .from('logbook_entries')
      .select('id, clave, folio, estado')
      .eq('diagnostic_id', diagnosticId)
      .in('clave', ['V1', 'V2', 'V3', 'R5'])
      .order('clave', { ascending: true }),
    db
      .from('photo_log')
      .select('id, entry_id, folio, document_id, asset_folio, descripcion')
      .order('id', { ascending: true }),
    db.from('report_acceptance_items').select('check_code,label,orden').order('orden', { ascending: true }),
    db
      .from('report_acceptance_checks')
      .select('check_code,label,checked_by,checked_at,note')
      .eq('diagnostic_id', diagnosticId),
    db.from('reference_sources').select('id,fuente,dependencia,url,seccion_tdr,uso_recomendado').order('id', { ascending: true }),
  ]);
  if (entriesResult.error) throw postgresError(entriesResult.error);
  if (photosResult.error) throw postgresError(photosResult.error);
  if (acceptanceItemsResult.error) throw postgresError(acceptanceItemsResult.error);
  if (acceptanceChecksResult.error) throw postgresError(acceptanceChecksResult.error);
  if (sourcesResult.error) throw postgresError(sourcesResult.error);

  const entries = (entriesResult.data ?? []) as LogbookEntryMin[];
  const entryMap = new Map(entries.map((entry) => [entry.id, entry]));
  const photoRows = (photosResult.data ?? []) as Array<Omit<PhotoRow, 'entry_clave' | 'entry_folio'>>;
  const photos: PhotoRow[] = photoRows
    .filter((photo) => entryMap.has(photo.entry_id))
    .map((photo) => ({
      ...photo,
      entry_clave: entryMap.get(photo.entry_id)?.clave ?? null,
      entry_folio: entryMap.get(photo.entry_id)?.folio ?? null,
    }));

  let reporte: ReporteMeta | null = null;
  let reportError: string | null = null;
  if (diagnostic.estado === 'reportado' && canEmit(diagnostic.diagnosticRole)) {
    try {
      reporte = await fetchReportMeta(diagnosticId);
    } catch (error: unknown) {
      reportError = error instanceof Error ? error.message : 'No fue posible obtener la descarga.';
    }
  }

  const acceptanceItems = (acceptanceItemsResult.data ?? []) as ReportAcceptanceItem[];
  const acceptanceChecks = (acceptanceChecksResult.data ?? []) as ReportAcceptanceCheck[];
  const acceptanceComplete = acceptanceIsComplete(acceptanceItems, acceptanceChecks);

  return {
    diagnostic,
    matrix,
    reporteEmitible: matrix.some((row) => row.reporte_emitible === true),
    acceptanceItems,
    acceptanceChecks,
    acceptanceComplete,
    referenceSources: (sourcesResult.data ?? []) as ReferenceSource[],
    r5Entries: entries.filter((entry) => entry.clave === 'R5'),
    photoEntries: entries.filter((entry) => entry.clave !== 'R5'),
    photos,
    reporte,
    reportError,
  };
}

/* ------------------------------------------------------------------------- */
/* EF-07 emisión / descarga                                                  */
/* ------------------------------------------------------------------------- */

async function accessToken(): Promise<string> {
  const db = client();
  const { data } = await db.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new ReportApiError('auth', 'Tu sesión no es válida o expiró. Vuelve a iniciar sesión.');
  }
  return token;
}

export interface Nom151Signature {
  id: string;
  provider: string | null;
  folio: string | null;
  stamped_at: string | null;
  constancia_sha256: string | null;
  status: string;
}

export async function fetchNom151Signature(documentId: string): Promise<Nom151Signature | null> {
  const { data, error } = await client()
    .from('signatures')
    .select('id,psc_provider,folio,stamped_at,constancia_sha256,status')
    .eq('document_id', documentId)
    .not('folio', 'is', null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    id: data.id as string,
    provider: (data.psc_provider as string | null) ?? null,
    folio: (data.folio as string | null) ?? null,
    stamped_at: (data.stamped_at as string | null) ?? null,
    constancia_sha256: (data.constancia_sha256 as string | null) ?? null,
    status: data.status as string,
  };
}

export async function requestNom151(documentId: string): Promise<
  { ok: true; folio: string; stamped_at: string; provider: string } |
  { ok: false; disabled: boolean; message: string }
> {
  const token = await accessToken();
  let response: Response;
  try {
    response = await fetch(
      `${SUPABASE_URL}/functions/v1/ef-13-nom151/reports/${documentId}/sign-nom151`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          'idempotency-key': globalThis.crypto?.randomUUID?.() ?? '',
        },
        body: JSON.stringify({}),
      },
    );
  } catch {
    throw new ReportApiError('network', 'No fue posible contactar el servidor de firma.');
  }
  const text = await response.text();
  const parsed = text ? JSON.parse(text) as Record<string, unknown> : {};
  if (response.status === 503) {
    return {
      ok: false,
      disabled: true,
      message: 'Firma NOM-151 pendiente de activación institucional.',
    };
  }
  if (!response.ok) {
    const error = parsed.error as { message?: string } | undefined;
    throw new ReportApiError(
      response.status >= 500 ? 'unknown' : 'validation',
      error?.message ?? 'No fue posible firmar el reporte.',
    );
  }
  return {
    ok: true,
    folio: String(parsed.folio ?? ''),
    stamped_at: String(parsed.stamped_at ?? ''),
    provider: String(parsed.provider ?? ''),
  };
}

export interface ReportEmission {
  id: string;
  revision: number;
  folio: string;
  document_id: string | null;
  emitido_en: string;
}

export async function fetchReportHistory(diagnosticId: string): Promise<ReportEmission[]> {
  const { data, error } = await client()
    .from('report_emissions')
    .select('id,revision,folio,document_id,emitido_en')
    .eq('diagnostic_id', diagnosticId)
    .order('revision', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as ReportEmission[];
}

export interface EmitReportResult {
  diagnostic_id: string;
  reporte: ReporteMeta;
  matriz: CompletenessRow[];
  faltantes?: string[];
}

export async function emitReport(diagnosticId: string): Promise<EmitReportResult> {
  const token = await accessToken();
  let response: Response;
  try {
    response = await fetch(
      `${SUPABASE_URL}/functions/v1/ef-07-report/diagnostics/${diagnosticId}/emit-report`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          'idempotency-key': globalThis.crypto?.randomUUID?.() ?? '',
        },
        body: '{}',
      },
    );
  } catch {
    throw new ReportApiError('network', 'No fue posible contactar el servidor de HIDRIA. Revisa tu conexión.');
  }
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text.length > 0 ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!response.ok) throw efError(response.status, parsed);
  const data = (parsed ?? {}) as Record<string, unknown>;
  const reporteRaw =
    (data.reporte as Record<string, unknown> | undefined) ??
    (data.documento as Record<string, unknown> | undefined) ??
    {};
  const reporte: ReporteMeta = {
    document_id: String(reporteRaw.document_id ?? ''),
    folio: String(reporteRaw.folio ?? ''),
    url_prefirmada_15min: String(reporteRaw.url_prefirmada_15min ?? reporteRaw.url_prefirmada ?? ''),
    emitido_en: String(reporteRaw.emitido_en ?? ''),
    sha256: (reporteRaw.sha256 as string | null | undefined) ?? null,
    size_bytes: (reporteRaw.size_bytes as number | null | undefined) ?? null,
  };
  return {
    diagnostic_id: String(data.diagnostic_id ?? diagnosticId),
    reporte,
    matriz: (Array.isArray(data.matriz) ? data.matriz : []) as CompletenessRow[],
    faltantes: Array.isArray(data.faltantes) ? (data.faltantes as string[]) : undefined,
  };
}

export async function markReportAcceptance(
  diagnosticId: string,
  item: ReportAcceptanceItem,
): Promise<void> {
  const { error } = await client().from('report_acceptance_checks').upsert(
    {
      diagnostic_id: diagnosticId,
      check_code: item.check_code,
      label: item.label,
      note: null,
    },
    { onConflict: 'diagnostic_id,check_code' },
  );
  if (error) throw postgresError(error);
}

/* ------------------------------------------------------------------------- */
/* Fotos p10 (EF-08 + photo_log bajo RLS)                                    */
/* ------------------------------------------------------------------------- */

export async function uploadReportPhoto(
  diagnosticId: string,
  entryId: string,
  file: File,
  descripcion: string | null,
): Promise<void> {
  const documentId = await uploadEvidenceDocument(diagnosticId, file);
  const db = client();
  const { error } = await db.from('photo_log').insert({
    entry_id: entryId,
    document_id: documentId,
    descripcion: descripcion?.trim() || null,
  });
  if (error) throw postgresError(error);
}
