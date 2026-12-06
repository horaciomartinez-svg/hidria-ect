/**
 * HIDRIA — acceso a datos desde Edge Functions con `service_role` (PostgREST/RPC).
 *
 * Tarea `task-95` (F1-04). Todo es inyectable (`env`, `fetchImpl`) para probarse sin red:
 * - `fn_diag_role` (RPC M-06, solo `service_role`) ⇒ rol de diagnóstico.
 * - `profiles` ⇒ `verifyProfile` (SEC-PR8-01: perfil inexistente o tenant distinto ⇒ 401).
 * - lecturas de gates TD-1 (checklist, CAT, IIH, BHE, IVOH y ficha de respaldo).
 * - `project_members` ⇒ destinatarios de notificaciones `kind='hito'`.
 * - RPC transaccionales `fn_advance_phase`/`fn_reprogram_milestone` (task-94).
 *
 * `service_role` solo vive aquí; nunca se devuelve en respuestas ni errores.
 */

import type { AuthContext, DiagnosticRole } from "./auth.ts";
import { DIAGNOSTIC_ROLES } from "./auth.ts";
import { ApiError } from "./errors.ts";
import { GATE_MESSAGES, type GateCode } from "./guards.ts";

export type RuntimeEnv = Record<string, string | undefined>;

export interface DiagnosticRow {
  id: string;
  organizationId: string;
  companyId: string | null;
  folio: string;
  faseActual: number;
  estado: string;
  catEstado: string;
  proximoHito: string | null;
  semaforoAtraso: string;
  avancePct: number | null;
  fechaInicio: string;
}

export interface FichaRow {
  id: string;
  clave: string;
  estado: string;
  folio: string | null;
}

export interface BalanceGateRow {
  estado: string;
  maxBrechaPct: number | null;
}

export interface IihStats {
  total: number;
  unverified: number;
}

/** Resultado de las RPC transaccionales (task-94). */
export interface RpcResult {
  ok: boolean;
  replayed?: boolean;
  code?: string;
  message?: string;
  details?: Record<string, unknown>;
  data?: Record<string, unknown>;
  audit_ref?: string;
}

/** Última reprogramación del historial `milestone_reprogramming` para un hito. */
export interface ChecklistItemRow {
  id: string;
  diagnosticId: string;
  itemCode: string;
  estado: string;
  documentId: string | null;
  solicitudNota: string | null;
}

export interface DocumentScopeRow {
  id: string;
  diagnosticId: string | null;
  organizationId: string;
}

/** Ficha de bitácora para EF-02 (submit-review/sign/close). */
export interface LogbookEntryRow {
  id: string;
  diagnosticId: string;
  organizationId: string;
  clave: string;
  folio: string;
  estado: string;
  version: number;
  fecha: string | null;
  horarioInicio: string | null;
}

/** F1-12: fila de la matriz de completitud (fn_completeness). */
export interface CompletenessRow {
  orden: number;
  nombre: string;
  verificadoEn: string;
  ok: boolean;
  reporteEmitible: boolean;
}

/** F1-12: estado del diagnóstico relevante para el reporte. */
export interface ReportStateRow {
  id: string;
  organizationId: string;
  companyId: string | null;
  folio: string;
  faseActual: number;
  estado: string;
  catEstado: string;
  brechaPct: number | null;
  reporteDocumentId: string | null;
}

/** F1-12: documento de reporte emitido. */
export interface ReportDocumentRow {
  id: string;
  diagnosticId: string | null;
  organizationId: string;
  folio: string | null;
  createdAt: string;
  sha256: string;
  sizeBytes: number;
  r2Key: string;
  mime: string;
  title: string;
  uploadStatus: string;
}

/** F1-12: resumen de datos para el PDF (valores server-side, sin cálculos cliente). */
export interface ReportSummaryData {
  companyName: string;
  organizationName: string;
  periodo: string;
  catEstado: string;
  iihTotal: number;
  iihVerificados: number;
  bheEstado: string;
  brechaPct: number | null;
  muestras: number;
  custodiaCompleta: number;
  resultadosLab: number;
  ivohTotal: number | null;
  ivohSemaforo: string | null;
  bitacorasCerradas: number;
  alternativasValidadas: number;
  nom?: Array<{
    paramCode: string;
    estado: string;
    limite: number | null;
    norma: string | null;
  }>;
  custodias?: Array<{ sampleId: string; secuencia: number; firma: string }>;
  planAcciones?: number;
  planCompletadas?: number;
  avancePlan?: number;
  semaforoAtraso?: string;
  reprogramaciones?: number;
}

/** Muestra para EF-10 (dictamen de laboratorio). */
export interface SampleDictamenRow {
  id: string;
  diagnosticId: string;
  organizationId: string;
  codigo: string;
  estado: string;
  paramsSolicitados: string[];
  normaRef: string | null;
  acreditacionEma: boolean;
  dictamenManual: string | null;
}

/** Balance hídrico para EF-05 (validate-r3). */
export interface WaterBalanceRow {
  id: string;
  diagnosticId: string;
  organizationId: string;
  estado: string;
  version: number;
  periodoAnio: number | null;
}

/** Documento para importación EF-09 (incluye la clave R2 interna, nunca expuesta). */
export interface DocumentImportRow {
  id: string;
  diagnosticId: string | null;
  organizationId: string;
  r2Key: string;
  sha256: string;
  mime: string;
  sizeBytes: number;
  uploadStatus: string;
}

export interface CatItemRow {
  id: string;
  codigo: string;
  seccion: string;
  tipo: string;
  admiteEvidencia: boolean;
  condicion: Record<string, unknown> | null;
}

export interface CatResponseRow {
  itemId: string;
  valor: unknown;
  noSe: boolean;
  na: boolean;
  documentId: string | null;
  resueltaEnCampo: boolean;
}

export interface ReprogrammingRow {
  fechaOriginal: string;
  fechaNueva: string;
  causa: string;
  reparaciones?: number;
}

export interface ServiceClient {
  resolveRole(
    userId: string,
    diagnosticId: string,
  ): Promise<DiagnosticRole | null>;
  verifyProfile(context: AuthContext): Promise<boolean>;
  fetchDiagnostic(diagnosticId: string): Promise<DiagnosticRow | null>;
  fetchChecklistItem(
    diagnosticId: string,
    itemCode: string,
  ): Promise<{ estado: string } | null>;
  fetchIihStats(diagnosticId: string): Promise<IihStats>;
  fetchBalance(diagnosticId: string): Promise<BalanceGateRow | null>;
  fetchIvohValidatedCount(diagnosticId: string): Promise<number>;
  fetchLatestFicha(
    diagnosticId: string,
    clave: string,
  ): Promise<FichaRow | null>;
  fetchLastReprogramming(
    diagnosticId: string,
    hito: string,
  ): Promise<ReprogrammingRow | null>;
  listMemberUserIds(diagnosticId: string): Promise<string[]>;
  /** F1-06b: ítem de checklist por id (EF-03). */
  fetchChecklistItemById?(itemId: string): Promise<ChecklistItemRow | null>;
  /** F1-06b: documento por id para validar la ligadura (EF-03). */
  fetchDocumentById?(documentId: string): Promise<DocumentScopeRow | null>;
  /** F1-08b: documento con metadatos internos para importar XLSX (EF-09). */
  fetchDocumentForImport?(
    documentId: string,
  ): Promise<DocumentImportRow | null>;
  /** F1-09: balance hídrico por id (EF-05 validate-r3). */
  fetchWaterBalance?(balanceId: string): Promise<WaterBalanceRow | null>;
  /** F1-11: ficha de bitácora por id (EF-02). */
  fetchLogbookEntryForEf02?(entryId: string): Promise<LogbookEntryRow | null>;
  /** F1-14: muestra para EF-10 (tenant/estado/params/norma). */
  fetchSampleForDictamen?(sampleId: string): Promise<SampleDictamenRow | null>;
  /** F1-12: matriz de completitud (fn_completeness) para EF-07. */
  fetchCompleteness?(diagnosticId: string): Promise<CompletenessRow[]>;
  /** F1-12: estado del diagnóstico para EF-07. */
  fetchReportState?(diagnosticId: string): Promise<ReportStateRow | null>;
  /** F1-12: documento de reporte emitido. */
  fetchReportDocument?(
    documentId: string,
  ): Promise<ReportDocumentRow | null>;
  /** F1-12: resumen de datos para el PDF del reporte. */
  fetchReportSummary?(diagnosticId: string): Promise<ReportSummaryData>;
  /** U4: etiquetas de aceptación pendientes (TdR §2.5). */
  fetchAcceptancePending?(diagnosticId: string): Promise<string[]>;
  /** P2-01: true si documents/report_emissions ya referencian el objeto (no compensar). */
  isDocumentReferenced?(
    documentId: string,
    r2Key: string,
  ): Promise<boolean>;
  /** F1-06b: usuarios de un rol del diagnóstico (notificación a empresa). */
  listRoleUserIds?(diagnosticId: string, role: string): Promise<string[]>;
  /** F1-07b: ítems del banco CAT A1-v1. */
  fetchCatItems?(version: string): Promise<CatItemRow[]>;
  /** F1-07b: respuestas del CAT del diagnóstico. */
  fetchCatResponses?(diagnosticId: string): Promise<CatResponseRow[]>;
  /** F1-07b: ficha de bitácora por id (validación R2). */
  fetchLogbookEntryById?(entryId: string): Promise<
    | {
      id: string;
      diagnosticId: string;
      clave: string;
      estado: string;
    }
    | null
  >;
  insertNotifications(
    rows: Array<
      { userId: string; kind: string; payload: Record<string, unknown> }
    >,
  ): Promise<void>;
  callRpc<T extends RpcResult>(
    functionName: string,
    args: Record<string, unknown>,
  ): Promise<T>;
}

interface ClientConfig {
  supabaseUrl: string;
  serviceKey: string;
}

function requireEnv(env: RuntimeEnv, name: string): string {
  const value = env[name];
  if (value === undefined || value.length === 0) {
    throw new ApiError(
      "INTERNAL_ERROR",
      "Configuración de la función incompleta.",
    );
  }
  return value;
}

function trimTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, "");
}

/** Mapea `P0001 Gate Fx…` del trigger a su código canónico `GATE_*`. */
export function mapTriggerGateError(
  message: string,
): { code: GateCode; message: string } | null {
  const match = /^Gate F([2-6]):/.exec(message);
  if (match === null) return null;
  const codeByPhase: Record<string, GateCode> = {
    "2": "GATE_CHECKLIST_R1",
    "3": "GATE_CAT_R2",
    "4": "GATE_IIH_V1",
    "5": "GATE_BHE_R3",
    "6": "GATE_IVOH_R4",
  };
  const code = codeByPhase[match[1]];
  if (code === undefined) return null;
  return { code, message: GATE_MESSAGES[code] };
}

/**
 * Crea el cliente de servicio. Falla cerrado (500) sin `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`.
 */
export function createServiceClient(
  env: RuntimeEnv,
  fetchImpl: typeof fetch = fetch,
): ServiceClient {
  const config: ClientConfig = {
    supabaseUrl: trimTrailingSlashes(requireEnv(env, "SUPABASE_URL")),
    serviceKey: requireEnv(env, "SUPABASE_SERVICE_ROLE_KEY"),
  };
  const headers = (): Record<string, string> => ({
    apikey: config.serviceKey,
    authorization: `Bearer ${config.serviceKey}`,
    "content-type": "application/json",
  });

  const request = async (
    pathAndQuery: string,
    init: RequestInit,
  ): Promise<unknown> => {
    let response: Response;
    try {
      response = await fetchImpl(`${config.supabaseUrl}${pathAndQuery}`, {
        ...init,
        headers: { ...headers(), ...(init.headers ?? {}) },
      });
    } catch {
      throw new ApiError(
        "INTERNAL_ERROR",
        "No se pudo consultar la base de datos.",
      );
    }
    if (!response.ok) {
      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }
      const record =
        (typeof body === "object" && body !== null ? body : {}) as Record<
          string,
          unknown
        >;
      const dbMessage = typeof record.message === "string"
        ? record.message
        : "";
      const triggerGate = mapTriggerGateError(dbMessage);
      if (triggerGate !== null) {
        throw new ApiError(triggerGate.code, triggerGate.message, {
          trigger: true,
        });
      }
      throw new ApiError(
        "INTERNAL_ERROR",
        "No se pudo consultar la base de datos.",
      );
    }
    try {
      return await response.json();
    } catch {
      return null;
    }
  };

  const select = async <T>(pathAndQuery: string): Promise<T[]> => {
    const payload = await request(pathAndQuery, { method: "GET" });
    return Array.isArray(payload) ? payload as T[] : [];
  };

  const resolveRole = async (
    userId: string,
    diagnosticId: string,
  ): Promise<DiagnosticRole | null> => {
    const payload = await request("/rest/v1/rpc/fn_diag_role", {
      method: "POST",
      body: JSON.stringify({
        p_user_id: userId,
        p_diagnostic_id: diagnosticId,
      }),
    });
    if (
      typeof payload === "string" &&
      (DIAGNOSTIC_ROLES as readonly string[]).includes(payload)
    ) {
      return payload as DiagnosticRole;
    }
    return null;
  };

  const verifyProfile = async (context: AuthContext): Promise<boolean> => {
    const rows = await select<{ organization_id: string }>(
      `/rest/v1/profiles?user_id=eq.${encodeURIComponent(context.userId)}` +
        `&select=organization_id&limit=1`,
    );
    if (rows.length === 0) return false;
    return rows[0].organization_id === context.organizationId;
  };

  const fetchDiagnostic = async (
    diagnosticId: string,
  ): Promise<DiagnosticRow | null> => {
    const rows = await select<Record<string, unknown>>(
      `/rest/v1/diagnostics?id=eq.${encodeURIComponent(diagnosticId)}` +
        "&select=id,organization_id,company_id,folio,fase_actual,estado," +
        "cat_estado,proximo_hito,semaforo_atraso,avance_pct,fecha_inicio&limit=1",
    );
    if (rows.length === 0) return null;
    const row = rows[0];
    if (
      typeof row.id !== "string" || typeof row.organization_id !== "string" ||
      typeof row.folio !== "string" || typeof row.fase_actual !== "number" ||
      typeof row.estado !== "string"
    ) {
      return null;
    }
    return {
      id: row.id,
      organizationId: row.organization_id,
      companyId: typeof row.company_id === "string" ? row.company_id : null,
      folio: row.folio,
      faseActual: row.fase_actual,
      estado: row.estado,
      catEstado: typeof row.cat_estado === "string"
        ? row.cat_estado
        : "no_enviado",
      proximoHito: typeof row.proximo_hito === "string"
        ? row.proximo_hito
        : null,
      semaforoAtraso: typeof row.semaforo_atraso === "string"
        ? row.semaforo_atraso
        : "verde",
      avancePct: typeof row.avance_pct === "number" ? row.avance_pct : null,
      fechaInicio: typeof row.fecha_inicio === "string" ? row.fecha_inicio : "",
    };
  };

  const fetchChecklistItem = async (
    diagnosticId: string,
    itemCode: string,
  ): Promise<{ estado: string } | null> => {
    const rows = await select<{ estado: string }>(
      `/rest/v1/document_checklist_items?diagnostic_id=eq.${
        encodeURIComponent(diagnosticId)
      }&item_code=eq.${encodeURIComponent(itemCode)}&select=estado&limit=1`,
    );
    return rows.length === 0 ? null : { estado: rows[0].estado };
  };

  const fetchIihStats = async (diagnosticId: string): Promise<IihStats> => {
    const rows = await select<{ verificado_v1: boolean }>(
      `/rest/v1/iih_assets?diagnostic_id=eq.${
        encodeURIComponent(diagnosticId)
      }&select=verificado_v1`,
    );
    return {
      total: rows.length,
      unverified: rows.filter((row) => row.verificado_v1 !== true).length,
    };
  };

  const fetchBalance = async (
    diagnosticId: string,
  ): Promise<BalanceGateRow | null> => {
    const balances = await select<{ id: string; estado: string }>(
      `/rest/v1/water_balances?diagnostic_id=eq.${
        encodeURIComponent(diagnosticId)
      }&select=id,estado&order=version.desc&limit=1`,
    );
    if (balances.length === 0) return null;
    const months = await select<{ brecha_pct: number | null }>(
      `/rest/v1/v_bhe_monthly?diagnostic_id=eq.${
        encodeURIComponent(diagnosticId)
      }&select=brecha_pct`,
    );
    const values = months
      .map((row) => row.brecha_pct)
      .filter((value): value is number => typeof value === "number");
    return {
      estado: balances[0].estado,
      maxBrechaPct: values.length === 0 ? null : Math.max(...values),
    };
  };

  const fetchIvohValidatedCount = async (
    diagnosticId: string,
  ): Promise<number> => {
    const rows = await select<{ factor_code: string }>(
      `/rest/v1/ivoh_evaluations?diagnostic_id=eq.${
        encodeURIComponent(diagnosticId)
      }&estado=eq.validado_r4&select=factor_code`,
    );
    return rows.length;
  };

  const fetchLatestFicha = async (
    diagnosticId: string,
    clave: string,
  ): Promise<FichaRow | null> => {
    const rows = await select<Record<string, unknown>>(
      `/rest/v1/logbook_entries?diagnostic_id=eq.${
        encodeURIComponent(diagnosticId)
      }&clave=eq.${encodeURIComponent(clave)}` +
        "&estado=eq.cerrada&select=id,clave,estado,folio&order=fecha.desc,horario_inicio.desc&limit=1",
    );
    if (rows.length === 0) return null;
    const row = rows[0];
    if (typeof row.id !== "string" || typeof row.estado !== "string") {
      return null;
    }
    return {
      id: row.id,
      clave: typeof row.clave === "string" ? row.clave : clave,
      estado: row.estado,
      folio: typeof row.folio === "string" ? row.folio : null,
    };
  };

  const fetchLastReprogramming = async (
    diagnosticId: string,
    hito: string,
  ): Promise<ReprogrammingRow | null> => {
    const rows = await select<Record<string, unknown>>(
      `/rest/v1/milestone_reprogramming?diagnostic_id=eq.${
        encodeURIComponent(diagnosticId)
      }&hito=eq.${encodeURIComponent(hito)}` +
        "&select=fecha_original,fecha_nueva,causa&order=created_at.desc&limit=1",
    );
    if (rows.length === 0) return null;
    const row = rows[0];
    if (
      typeof row.fecha_original !== "string" ||
      typeof row.fecha_nueva !== "string"
    ) {
      return null;
    }
    return {
      fechaOriginal: row.fecha_original,
      fechaNueva: row.fecha_nueva,
      causa: typeof row.causa === "string" ? row.causa : "externa",
    };
  };

  const fetchChecklistItemById = async (
    itemId: string,
  ): Promise<ChecklistItemRow | null> => {
    const rows = await select<Record<string, unknown>>(
      `/rest/v1/document_checklist_items?id=eq.${encodeURIComponent(itemId)}` +
        "&select=id,diagnostic_id,item_code,estado,document_id,solicitud_nota" +
        "&limit=1",
    );
    if (rows.length === 0) return null;
    const row = rows[0];
    if (
      typeof row.id !== "string" || typeof row.diagnostic_id !== "string" ||
      typeof row.item_code !== "string" || typeof row.estado !== "string"
    ) {
      return null;
    }
    return {
      id: row.id,
      diagnosticId: row.diagnostic_id,
      itemCode: row.item_code,
      estado: row.estado,
      documentId: typeof row.document_id === "string" ? row.document_id : null,
      solicitudNota: typeof row.solicitud_nota === "string"
        ? row.solicitud_nota
        : null,
    };
  };

  const fetchDocumentById = async (
    documentId: string,
  ): Promise<DocumentScopeRow | null> => {
    const rows = await select<Record<string, unknown>>(
      `/rest/v1/documents?id=eq.${encodeURIComponent(documentId)}` +
        "&select=id,diagnostic_id,organization_id&limit=1",
    );
    if (rows.length === 0) return null;
    const row = rows[0];
    if (
      typeof row.id !== "string" || typeof row.organization_id !== "string"
    ) {
      return null;
    }
    return {
      id: row.id,
      diagnosticId: typeof row.diagnostic_id === "string"
        ? row.diagnostic_id
        : null,
      organizationId: row.organization_id,
    };
  };

  const listRoleUserIds = async (
    diagnosticId: string,
    role: string,
  ): Promise<string[]> => {
    const rows = await select<{ user_id: string }>(
      `/rest/v1/project_members?diagnostic_id=eq.${
        encodeURIComponent(diagnosticId)
      }&role=eq.${encodeURIComponent(role)}&select=user_id`,
    );
    return rows
      .map((row) => row.user_id)
      .filter((value): value is string => typeof value === "string");
  };

  const fetchCatItems = async (version: string): Promise<CatItemRow[]> => {
    const rows = await select<Record<string, unknown>>(
      `/rest/v1/cat_items?version=eq.${encodeURIComponent(version)}` +
        "&select=id,codigo,seccion,tipo,admite_evidencia,condicion" +
        "&order=orden.asc",
    );
    return rows
      .map((row): CatItemRow | null => {
        if (
          typeof row.id !== "string" || typeof row.codigo !== "string" ||
          typeof row.seccion !== "string" || typeof row.tipo !== "string"
        ) {
          return null;
        }
        return {
          id: row.id,
          codigo: row.codigo,
          seccion: row.seccion,
          tipo: row.tipo,
          admiteEvidencia: row.admite_evidencia === true,
          condicion: typeof row.condicion === "object" && row.condicion !== null
            ? row.condicion as Record<string, unknown>
            : null,
        };
      })
      .filter((row): row is CatItemRow => row !== null);
  };

  const fetchCatResponses = async (
    diagnosticId: string,
  ): Promise<CatResponseRow[]> => {
    const rows = await select<Record<string, unknown>>(
      `/rest/v1/cat_responses?diagnostic_id=eq.${
        encodeURIComponent(diagnosticId)
      }&select=item_id,valor,no_se,na,document_id,resuelta_en_campo`,
    );
    return rows
      .map((row): CatResponseRow | null => {
        if (typeof row.item_id !== "string") return null;
        return {
          itemId: row.item_id,
          valor: row.valor,
          noSe: row.no_se === true,
          na: row.na === true,
          documentId: typeof row.document_id === "string"
            ? row.document_id
            : null,
          resueltaEnCampo: row.resuelta_en_campo === true,
        };
      })
      .filter((row): row is CatResponseRow => row !== null);
  };

  const fetchLogbookEntryById = async (
    entryId: string,
  ): Promise<
    { id: string; diagnosticId: string; clave: string; estado: string } | null
  > => {
    const rows = await select<Record<string, unknown>>(
      `/rest/v1/logbook_entries?id=eq.${encodeURIComponent(entryId)}` +
        "&select=id,diagnostic_id,clave,estado&limit=1",
    );
    if (rows.length === 0) return null;
    const row = rows[0];
    if (
      typeof row.id !== "string" || typeof row.diagnostic_id !== "string" ||
      typeof row.clave !== "string" || typeof row.estado !== "string"
    ) {
      return null;
    }
    return {
      id: row.id,
      diagnosticId: row.diagnostic_id,
      clave: row.clave,
      estado: row.estado,
    };
  };

  const fetchWaterBalance = async (
    balanceId: string,
  ): Promise<WaterBalanceRow | null> => {
    const rows = await select<Record<string, unknown>>(
      `/rest/v1/water_balances?id=eq.${encodeURIComponent(balanceId)}` +
        "&select=id,diagnostic_id,organization_id,estado,version,periodo_anio&limit=1",
    );
    if (rows.length === 0) return null;
    const row = rows[0];
    if (
      typeof row.id !== "string" || typeof row.diagnostic_id !== "string" ||
      typeof row.organization_id !== "string" || typeof row.estado !== "string"
    ) {
      return null;
    }
    return {
      id: row.id,
      diagnosticId: row.diagnostic_id,
      organizationId: row.organization_id,
      estado: row.estado,
      version: typeof row.version === "number" ? row.version : 1,
      periodoAnio: typeof row.periodo_anio === "number"
        ? row.periodo_anio
        : null,
    };
  };

  const fetchCompleteness = async (
    diagnosticId: string,
  ): Promise<CompletenessRow[]> => {
    const payload = await request("/rest/v1/rpc/fn_completeness", {
      method: "POST",
      body: JSON.stringify({ p_diagnostic_id: diagnosticId }),
    });
    if (!Array.isArray(payload)) return [];
    return payload
      .map((row): CompletenessRow | null => {
        if (typeof row !== "object" || row === null) return null;
        const value = row as Record<string, unknown>;
        if (
          typeof value.orden !== "number" || typeof value.nombre !== "string" ||
          typeof value.verificado_en !== "string"
        ) {
          return null;
        }
        return {
          orden: value.orden,
          nombre: value.nombre,
          verificadoEn: value.verificado_en,
          ok: value.ok === true,
          reporteEmitible: value.reporte_emitible === true,
        };
      })
      .filter((row): row is CompletenessRow => row !== null)
      .sort((left, right) => left.orden - right.orden);
  };

  const fetchAcceptancePending = async (
    diagnosticId: string,
  ): Promise<string[]> => {
    const items = await select<Record<string, unknown>>(
      "/rest/v1/report_acceptance_items?select=check_code,label&order=orden",
    );
    const checks = await select<Record<string, unknown>>(
      `/rest/v1/report_acceptance_checks?diagnostic_id=eq.${
        encodeURIComponent(diagnosticId)
      }&select=check_code`,
    );
    if (items.length !== 13) {
      return ["Catálogo de aceptación incompleto o no disponible"];
    }
    const done = new Set(checks.map((row) => String(row.check_code)));
    return items
      .filter((row) => !done.has(String(row.check_code)))
      .map((row) => String(row.label));
  };

  const fetchReportState = async (
    diagnosticId: string,
  ): Promise<ReportStateRow | null> => {
    const rows = await select<Record<string, unknown>>(
      `/rest/v1/diagnostics?id=eq.${encodeURIComponent(diagnosticId)}` +
        "&select=id,organization_id,company_id,folio,fase_actual,estado,cat_estado,brecha_pct,reporte_document_id&limit=1",
    );
    if (rows.length === 0) return null;
    const row = rows[0];
    if (
      typeof row.id !== "string" || typeof row.organization_id !== "string" ||
      typeof row.folio !== "string" || typeof row.estado !== "string"
    ) {
      return null;
    }
    return {
      id: row.id,
      organizationId: row.organization_id,
      companyId: typeof row.company_id === "string" ? row.company_id : null,
      folio: row.folio,
      faseActual: typeof row.fase_actual === "number" ? row.fase_actual : 0,
      estado: row.estado,
      catEstado: typeof row.cat_estado === "string" ? row.cat_estado : "—",
      brechaPct: typeof row.brecha_pct === "number" ? row.brecha_pct : null,
      reporteDocumentId: typeof row.reporte_document_id === "string"
        ? row.reporte_document_id
        : null,
    };
  };

  const fetchReportDocument = async (
    documentId: string,
  ): Promise<ReportDocumentRow | null> => {
    const rows = await select<Record<string, unknown>>(
      `/rest/v1/documents?id=eq.${encodeURIComponent(documentId)}` +
        "&select=id,diagnostic_id,organization_id,upload_status,folio,created_at,sha256,size_bytes,r2_key,mime,title&limit=1",
    );
    if (rows.length === 0) return null;
    const row = rows[0];
    if (
      typeof row.id !== "string" || typeof row.sha256 !== "string" ||
      typeof row.r2_key !== "string" || typeof row.mime !== "string"
    ) {
      return null;
    }
    return {
      id: row.id,
      diagnosticId: typeof row.diagnostic_id === "string"
        ? row.diagnostic_id
        : null,
      organizationId: typeof row.organization_id === "string"
        ? row.organization_id
        : "",
      uploadStatus: typeof row.upload_status === "string"
        ? row.upload_status
        : "registered",
      folio: typeof row.folio === "string" ? row.folio : null,
      createdAt: typeof row.created_at === "string"
        ? row.created_at
        : new Date(0).toISOString(),
      sha256: row.sha256,
      sizeBytes: typeof row.size_bytes === "number" ? row.size_bytes : 0,
      r2Key: row.r2_key,
      mime: row.mime,
      title: typeof row.title === "string" ? row.title : "Reporte",
    };
  };

  const isDocumentReferenced = async (
    documentId: string,
    r2Key: string,
  ): Promise<boolean> => {
    const documents = await select<Record<string, unknown>>(
      `/rest/v1/documents?or=(id.eq.${encodeURIComponent(documentId)},` +
        `r2_key.eq.${encodeURIComponent(r2Key)})&select=id&limit=1`,
    );
    if (documents.length > 0) return true;
    // SEC-P2-01-11: cualquier referencia viva impide borrar el objeto.
    const encoded = encodeURIComponent(documentId);
    const [emissions, logbookEvidence, photos, diagnostics] = await Promise.all(
      [
        select<Record<string, unknown>>(
          `/rest/v1/report_emissions?document_id=eq.${encoded}&select=id&limit=1`,
        ),
        select<Record<string, unknown>>(
          `/rest/v1/logbook_evidence?document_id=eq.${encoded}&select=id&limit=1`,
        ),
        select<Record<string, unknown>>(
          `/rest/v1/photo_log?document_id=eq.${encoded}&select=id&limit=1`,
        ),
        select<Record<string, unknown>>(
          `/rest/v1/diagnostics?reporte_document_id=eq.${encoded}&select=id&limit=1`,
        ),
      ],
    );
    return emissions.length > 0 || logbookEvidence.length > 0 ||
      photos.length > 0 || diagnostics.length > 0;
  };

  const fetchReportSummary = async (
    diagnosticId: string,
  ): Promise<ReportSummaryData> => {
    const fallback: ReportSummaryData = {
      companyName: "—",
      organizationName: "—",
      periodo: "—",
      catEstado: "—",
      iihTotal: 0,
      iihVerificados: 0,
      bheEstado: "—",
      brechaPct: null,
      muestras: 0,
      custodiaCompleta: 0,
      resultadosLab: 0,
      ivohTotal: null,
      ivohSemaforo: null,
      bitacorasCerradas: 0,
      alternativasValidadas: 0,
      nom: [],
      custodias: [],
      planAcciones: 0,
      planCompletadas: 0,
      avancePlan: 0,
      semaforoAtraso: "en_tiempo",
      reprogramaciones: 0,
    };
    try {
      const [
        diagnostics,
        iih,
        samples,
        ivoh,
        logbooks,
        alternatives,
      ] = await Promise.all([
        select<Record<string, unknown>>(
          `/rest/v1/diagnostics?id=eq.${encodeURIComponent(diagnosticId)}` +
            "&select=company_id,organization_id,cat_estado,brecha_pct,fecha_inicio,semaforo_atraso,proximo_hito&limit=1",
        ),
        select<Record<string, unknown>>(
          `/rest/v1/iih_assets?diagnostic_id=eq.${
            encodeURIComponent(diagnosticId)
          }&select=verificado_v1`,
        ),
        select<Record<string, unknown>>(
          `/rest/v1/samples?diagnostic_id=eq.${
            encodeURIComponent(diagnosticId)
          }&select=id`,
        ),
        select<Record<string, unknown>>(
          `/rest/v1/v_ivoh_score?diagnostic_id=eq.${
            encodeURIComponent(diagnosticId)
          }&select=ivoh,semaforo&limit=1`,
        ),
        select<Record<string, unknown>>(
          `/rest/v1/logbook_entries?diagnostic_id=eq.${
            encodeURIComponent(diagnosticId)
          }&select=clave,estado`,
        ),
        select<Record<string, unknown>>(
          `/rest/v1/alternatives?diagnostic_id=eq.${
            encodeURIComponent(diagnosticId)
          }&select=validado_r4`,
        ),
      ]);
      const diagnostic = diagnostics[0] ?? {};
      const companyId = typeof diagnostic.company_id === "string"
        ? diagnostic.company_id
        : null;
      const organizationId = typeof diagnostic.organization_id === "string"
        ? diagnostic.organization_id
        : null;
      const [plans, reprogramming] = await Promise.all([
        select<Record<string, unknown>>(
          `/rest/v1/action_plans?diagnostic_id=eq.${
            encodeURIComponent(diagnosticId)
          }&select=id`,
        ),
        select<Record<string, unknown>>(
          `/rest/v1/milestone_reprogramming?diagnostic_id=eq.${
            encodeURIComponent(diagnosticId)
          }&select=id`,
        ),
      ]);
      // SEC-PR83-01: las hijas de muestras se consultan SOLO por los sample_id del diagnóstico.
      const sampleIdValues = new Set(
        samples.map((row) => row.id).filter((value): value is string =>
          typeof value === "string"
        ),
      );
      const sampleFilter = sampleIdValues.size === 0
        ? null
        : `&sample_id=in.(${
          Array.from(sampleIdValues).map((id) => encodeURIComponent(id)).join(
            ",",
          )
        })`;
      const [companies, organizations, water, custody, lab] = await Promise.all(
        [
          companyId === null
            ? Promise.resolve([])
            : select<Record<string, unknown>>(
              `/rest/v1/companies?id=eq.${
                encodeURIComponent(companyId)
              }&select=name&limit=1`,
            ),
          organizationId === null
            ? Promise.resolve([])
            : select<Record<string, unknown>>(
              `/rest/v1/organizations?id=eq.${
                encodeURIComponent(organizationId)
              }&select=nombre&limit=1`,
            ),
          select<Record<string, unknown>>(
            `/rest/v1/water_balances?diagnostic_id=eq.${
              encodeURIComponent(diagnosticId)
            }&select=estado&limit=1`,
          ),
          sampleFilter === null
            ? Promise.resolve([])
            : select<Record<string, unknown>>(
              `/rest/v1/custody_transfers?select=sample_id,secuencia,firma${sampleFilter}`,
            ),
          sampleFilter === null
            ? Promise.resolve([])
            : select<Record<string, unknown>>(
              `/rest/v1/lab_results?select=id,dictamen,param_code,limite_aplicable,norma_ref,dictamen_estado,sample_id${sampleFilter}`,
            ),
        ],
      );
      const custodyBySample = new Map<string, number>();
      for (const row of custody) {
        if (
          typeof row.sample_id !== "string" || typeof row.firma !== "string"
        ) continue;
        if (row.firma.trim().length === 0) continue;
        if (!sampleIdValues.has(row.sample_id)) continue;
        custodyBySample.set(
          row.sample_id,
          (custodyBySample.get(row.sample_id) ?? 0) + 1,
        );
      }
      const labCount = lab.filter((row) =>
        typeof row.sample_id === "string" &&
        sampleIdValues.has(row.sample_id) &&
        typeof row.dictamen === "string" && row.dictamen.trim().length > 0
      ).length;
      const closedLogbooks = logbooks.filter((row) =>
        row.estado === "cerrada"
      ).length;
      const ivohRow = ivoh[0];
      const fechaInicio = typeof diagnostic.fecha_inicio === "string"
        ? diagnostic.fecha_inicio
        : "";
      const planIds = plans.flatMap((row) =>
        typeof row.id === "string" ? [row.id] : []
      );
      const planItems = planIds.length === 0
        ? []
        : await select<Record<string, unknown>>(
          `/rest/v1/action_plan_items?plan_id=in.(${
            planIds.map((id) => encodeURIComponent(id)).join(",")
          })&select=estado`,
        );
      const nom = lab.flatMap((row) => {
        if (
          typeof row.sample_id !== "string" ||
          !sampleIdValues.has(row.sample_id)
        ) return [];
        if (typeof row.param_code !== "string") return [];
        return [{
          paramCode: row.param_code,
          estado: typeof row.dictamen_estado === "string"
            ? row.dictamen_estado
            : "no_aplica",
          limite: typeof row.limite_aplicable === "number"
            ? row.limite_aplicable
            : null,
          norma: typeof row.norma_ref === "string" ? row.norma_ref : null,
        }];
      });
      const custodias = custody.flatMap((row) => {
        if (
          typeof row.sample_id !== "string" ||
          !sampleIdValues.has(row.sample_id)
        ) return [];
        if (
          typeof row.firma !== "string" || row.firma.trim().length === 0
        ) return [];
        return [{
          sampleId: row.sample_id,
          secuencia: typeof row.secuencia === "number" ? row.secuencia : 0,
          firma: row.firma,
        }];
      });
      const planCompletadas = planItems.filter((row) =>
        row.estado === "completada"
      ).length;
      const planActivas =
        planItems.filter((row) => row.estado !== "cancelada").length;
      const avancePlan = planActivas === 0
        ? 0
        : Math.round((planCompletadas * 1000) / planActivas) / 10;
      return {
        companyName: typeof companies[0]?.name === "string"
          ? companies[0].name
          : "—",
        organizationName: typeof organizations[0]?.nombre === "string"
          ? organizations[0].nombre
          : "—",
        periodo: fechaInicio.length >= 4 ? fechaInicio.slice(0, 4) : "—",
        catEstado: typeof diagnostic.cat_estado === "string"
          ? diagnostic.cat_estado
          : "—",
        iihTotal: iih.length,
        iihVerificados: iih.filter((row) => row.verificado_v1 === true).length,
        bheEstado: typeof water[0]?.estado === "string" ? water[0].estado : "—",
        brechaPct: typeof diagnostic.brecha_pct === "number"
          ? diagnostic.brecha_pct
          : null,
        muestras: sampleIdValues.size,
        custodiaCompleta:
          Array.from(custodyBySample.values()).filter((count) => count >= 3)
            .length,
        resultadosLab: labCount,
        ivohTotal: typeof ivohRow?.ivoh === "number" ? ivohRow.ivoh : null,
        ivohSemaforo: typeof ivohRow?.semaforo === "string"
          ? ivohRow.semaforo
          : null,
        bitacorasCerradas: closedLogbooks,
        alternativasValidadas:
          alternatives.filter((row) => row.validado_r4 === true).length,
        nom,
        custodias,
        planAcciones: planItems.length,
        planCompletadas,
        avancePlan,
        semaforoAtraso: typeof diagnostic.semaforo_atraso === "string"
          ? diagnostic.semaforo_atraso
          : "verde",
        reprogramaciones: reprogramming.length,
      };
    } catch {
      return fallback;
    }
  };

  const fetchSampleForDictamen = async (
    sampleId: string,
  ): Promise<SampleDictamenRow | null> => {
    const rows = await select<Record<string, unknown>>(
      `/rest/v1/samples?id=eq.${encodeURIComponent(sampleId)}` +
        "&select=id,diagnostic_id,organization_id,codigo,estado,params_solicitados,norma_ref,acreditacion_ema,dictamen_manual&limit=1",
    );
    if (rows.length === 0) return null;
    const row = rows[0];
    if (
      typeof row.id !== "string" || typeof row.diagnostic_id !== "string" ||
      typeof row.organization_id !== "string" ||
      typeof row.estado !== "string" ||
      !Array.isArray(row.params_solicitados)
    ) {
      return null;
    }
    return {
      id: row.id,
      diagnosticId: row.diagnostic_id,
      organizationId: row.organization_id,
      codigo: typeof row.codigo === "string" ? row.codigo : "",
      estado: row.estado,
      paramsSolicitados: row.params_solicitados.filter(
        (value): value is string => typeof value === "string",
      ),
      normaRef: typeof row.norma_ref === "string" ? row.norma_ref : null,
      acreditacionEma: row.acreditacion_ema === true,
      dictamenManual: typeof row.dictamen_manual === "string"
        ? row.dictamen_manual
        : null,
    };
  };

  const fetchLogbookEntryForEf02 = async (
    entryId: string,
  ): Promise<LogbookEntryRow | null> => {
    const rows = await select<Record<string, unknown>>(
      `/rest/v1/logbook_entries?id=eq.${encodeURIComponent(entryId)}` +
        "&select=id,diagnostic_id,organization_id,clave,folio,estado,version,fecha,horario_inicio" +
        "&limit=1",
    );
    if (rows.length === 0) return null;
    const row = rows[0];
    if (
      typeof row.id !== "string" || typeof row.diagnostic_id !== "string" ||
      typeof row.organization_id !== "string" ||
      typeof row.clave !== "string" || typeof row.folio !== "string" ||
      typeof row.estado !== "string"
    ) {
      return null;
    }
    return {
      id: row.id,
      diagnosticId: row.diagnostic_id,
      organizationId: row.organization_id,
      clave: row.clave,
      folio: row.folio,
      estado: row.estado,
      version: typeof row.version === "number" ? row.version : 1,
      fecha: typeof row.fecha === "string" ? row.fecha : null,
      horarioInicio: typeof row.horario_inicio === "string"
        ? row.horario_inicio
        : null,
    };
  };

  const fetchDocumentForImport = async (
    documentId: string,
  ): Promise<DocumentImportRow | null> => {
    const rows = await select<Record<string, unknown>>(
      `/rest/v1/documents?id=eq.${encodeURIComponent(documentId)}` +
        "&select=id,diagnostic_id,organization_id,r2_key,sha256,mime,size_bytes,upload_status" +
        "&limit=1",
    );
    if (rows.length === 0) return null;
    const row = rows[0];
    if (
      typeof row.id !== "string" || typeof row.organization_id !== "string" ||
      typeof row.r2_key !== "string" || typeof row.sha256 !== "string" ||
      typeof row.mime !== "string" || typeof row.size_bytes !== "number"
    ) {
      return null;
    }
    return {
      id: row.id,
      diagnosticId: typeof row.diagnostic_id === "string"
        ? row.diagnostic_id
        : null,
      organizationId: row.organization_id,
      r2Key: row.r2_key,
      sha256: row.sha256,
      mime: row.mime,
      sizeBytes: row.size_bytes,
      uploadStatus: typeof row.upload_status === "string"
        ? row.upload_status
        : "registered",
    };
  };

  const listMemberUserIds = async (
    diagnosticId: string,
  ): Promise<string[]> => {
    const rows = await select<{ user_id: string }>(
      `/rest/v1/project_members?diagnostic_id=eq.${
        encodeURIComponent(diagnosticId)
      }&select=user_id`,
    );
    return rows
      .map((row) => row.user_id)
      .filter((value): value is string => typeof value === "string");
  };

  const insertNotifications = async (
    rows: Array<{
      userId: string;
      kind: string;
      payload: Record<string, unknown>;
    }>,
  ): Promise<void> => {
    if (rows.length === 0) return;
    await request("/rest/v1/notifications", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify(
        rows.map((row) => ({
          user_id: row.userId,
          kind: row.kind,
          payload: row.payload,
        })),
      ),
    });
  };

  const callRpc = async <T extends RpcResult>(
    functionName: string,
    args: Record<string, unknown>,
  ): Promise<T> => {
    const payload = await request(`/rest/v1/rpc/${functionName}`, {
      method: "POST",
      body: JSON.stringify(args),
    });
    if (typeof payload !== "object" || payload === null) {
      throw new ApiError(
        "INTERNAL_ERROR",
        "Respuesta inválida de la base de datos.",
      );
    }
    return payload as T;
  };

  return {
    resolveRole,
    verifyProfile,
    fetchDiagnostic,
    fetchChecklistItem,
    fetchIihStats,
    fetchBalance,
    fetchIvohValidatedCount,
    fetchLatestFicha,
    fetchLastReprogramming,
    listMemberUserIds,
    fetchChecklistItemById,
    fetchDocumentById,
    fetchDocumentForImport,
    fetchWaterBalance,
    fetchSampleForDictamen,
    fetchCompleteness,
    fetchReportState,
    fetchReportDocument,
    fetchReportSummary,
    fetchAcceptancePending,
    isDocumentReferenced,
    fetchLogbookEntryForEf02,
    listRoleUserIds,
    fetchCatItems,
    fetchCatResponses,
    fetchLogbookEntryById,
    insertNotifications,
    callRpc,
  };
}
