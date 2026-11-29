/**
 * HIDRIA — EF-07 Reporte de Diagnóstico (M9).
 *
 * Tarea `task-188` (F1-12). Contrato ADR-017 / docs/04 EF-07:
 * - `POST /ef-07-report/diagnostics/{id}/emit-report`: solo coordinador; fase/estado; matriz
 *   10/10 + R5 cerrada; PDF 1.4 server-side; PUT R2 (bucket reports); RPC `fn_emit_report`;
 *   URL GET prefirmada 900 s; idempotente si ya reportado (no regenera PDF).
 * - `GET /ef-07-report/diagnostics/{id}/report`: re-prefirma el documento existente.
 */

import {
  authenticate,
  type AuthenticateOptions,
  guardEndpoint,
  isUuid,
  type ResolveDiagnosticRole,
} from "./auth.ts";
import { buildCorsHeaders, type CorsConfig, handlePreflight } from "./cors.ts";
import type {
  CompletenessRow,
  DiagnosticRow,
  FichaRow,
  ReportDocumentRow,
  ReportStateRow,
  ReportSummaryData,
  RpcResult,
} from "./db.ts";
import { ApiError, errorResponse } from "./errors.ts";
import { readJsonObject } from "./http.ts";
import {
  broadcastRealtime,
  diagnosticTopic,
  type RealtimeConfig,
} from "./realtime.ts";
import {
  buildReportsR2Config,
  deleteObject,
  downloadObject,
  headObject,
  MAX_REPORT_BYTES,
  presignGetObject,
  putObject,
  type R2Config,
} from "./r2.ts";
import { sha256Hex, sha256HexBytes } from "./r2.ts";
import { buildReportPdf, type ReportPdfInput } from "./report_pdf.ts";

export const REPORT_GET_TTL_SECONDS = 900;

export interface ReportClient {
  readonly resolveRole: ResolveDiagnosticRole;
  readonly verifyProfile: (
    context: import("./auth.ts").AuthContext,
  ) => Promise<boolean>;
  readonly fetchDiagnostic: (
    diagnosticId: string,
  ) => Promise<DiagnosticRow | null>;
  readonly fetchLatestFicha: (
    diagnosticId: string,
    clave: string,
  ) => Promise<FichaRow | null>;
  readonly fetchCompleteness: (
    diagnosticId: string,
  ) => Promise<CompletenessRow[]>;
  readonly fetchReportState: (
    diagnosticId: string,
  ) => Promise<ReportStateRow | null>;
  readonly fetchReportDocument: (
    documentId: string,
  ) => Promise<ReportDocumentRow | null>;
  readonly fetchReportSummary: (
    diagnosticId: string,
  ) => Promise<ReportSummaryData>;
  readonly listMemberUserIds: (diagnosticId: string) => Promise<string[]>;
  readonly insertNotifications: (
    rows: Array<{
      userId: string;
      kind: string;
      payload: Record<string, unknown>;
    }>,
  ) => Promise<void>;
  readonly callRpc: <T extends RpcResult>(
    functionName: string,
    args: Record<string, unknown>,
  ) => Promise<T>;
  /** P2-01/B2: true si ya existe documents/reporte_emissions para no borrar un objeto registrado. */
  readonly isDocumentReferenced?: (
    documentId: string,
    r2Key: string,
  ) => Promise<boolean>;
}

export interface ReportConfig {
  readonly auth: AuthenticateOptions;
  readonly cors: CorsConfig;
  readonly realtime: RealtimeConfig;
  readonly r2Reports: R2Config;
}

export interface ReportDeps {
  readonly client: ReportClient;
  readonly putObject?: typeof putObject;
  readonly deleteObject?: typeof deleteObject;
  readonly presignGet?: typeof presignGetObject;
  readonly headObject?: typeof headObject;
  readonly download?: typeof downloadObject;
  readonly buildPdf?: typeof buildReportPdf;
  readonly broadcast?: typeof broadcastRealtime;
}

export type ReportAction = "emit-report" | "report";

/** `/ef-07-report/diagnostics/{id}/emit-report|report` o alias `/diagnostics/{id}/...`. */
export function matchReportRoute(
  method: string,
  pathOrUrl: string,
): { action: ReportAction; diagnosticId: string | null } | null {
  const upper = method.toUpperCase();
  if (upper !== "POST" && upper !== "GET") return null;
  const pathname = pathOrUrl.startsWith("http://") ||
      pathOrUrl.startsWith("https://")
    ? new URL(pathOrUrl).pathname
    : pathOrUrl.split("?")[0].split("#")[0];
  const segments = pathname.split("/").filter((segment) => segment.length > 0);
  const last = segments[segments.length - 1];
  const action = last === "emit-report"
    ? "emit-report"
    : last === "report"
    ? "report"
    : null;
  if (action === null) return null;
  if (upper === "POST" && action !== "emit-report") return null;
  if (upper === "GET" && action !== "report") return null;
  if (!segments.includes("diagnostics") && !segments.includes("ef-07-report")) {
    return null;
  }
  const index = segments.includes("diagnostics")
    ? segments.lastIndexOf("diagnostics")
    : segments.lastIndexOf("ef-07-report");
  if (index + 3 !== segments.length) return null;
  const candidate = segments[index + 1];
  return { action, diagnosticId: isUuid(candidate) ? candidate : null };
}

function json(
  request: Request,
  config: ReportConfig,
  body: unknown,
  status = 200,
): Response {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  for (const [name, value] of buildCorsHeaders(request, config.cors)) {
    headers.set(name, value);
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function corsHeaders(request: Request, config: ReportConfig): Headers {
  const headers = new Headers();
  for (const [name, value] of buildCorsHeaders(request, config.cors)) {
    headers.set(name, value);
  }
  return headers;
}

function matrixOf(rows: CompletenessRow[]): Array<{
  orden: number;
  nombre: string;
  verificado_en: string;
  ok: boolean;
}> {
  return rows.map((row) => ({
    orden: row.orden,
    nombre: row.nombre,
    verificado_en: row.verificadoEn,
    ok: row.ok,
  }));
}

function reporteJson(
  doc: ReportDocumentRow,
  url: string,
): Record<string, unknown> {
  return {
    document_id: doc.id,
    folio: doc.folio,
    url_prefirmada_15min: url,
    emitido_en: doc.createdAt,
  };
}

/** SEC-PR83-03: el documento debe pertenecer al diagnóstico/tenant y estar registrado. */
function assertReportDocumentBinding(
  doc: ReportDocumentRow,
  diagnosticId: string,
  organizationId: string,
): void {
  const prefix = `org/${organizationId}/diag/${diagnosticId}/`;
  if (
    doc.diagnosticId !== diagnosticId ||
    doc.organizationId !== organizationId ||
    doc.uploadStatus !== "registered" ||
    !doc.r2Key.startsWith(prefix)
  ) {
    throw new ApiError(
      "CONFLICT_STATE",
      "El documento del reporte no corresponde al diagnóstico.",
      { reason: "documento_no_valido" },
    );
  }
}

/** Handler de EF-07 con dependencias inyectables. */
/**
 * P2-01/B2 — compensa un objeto subido antes del commit de la RPC.
 * Nunca borra si ya existe `documents`/`report_emissions`; fallo de delete no oculta el
 * error original y solo se registra el hash de la key (sin key/token/credenciales).
 */
async function compensateUpload(
  deps: ReportDeps,
  config: ReportConfig,
  r2Key: string,
  documentId: string,
  organizationId: string,
  diagnosticId: string,
): Promise<void> {
  try {
    if (deps.client.isDocumentReferenced === undefined) {
      // Fail-safe: sin comprobación de referencias no se borra.
      return;
    }
    // Relectura inmediatamente antes del DELETE: si un register concurrente ganó
    // entre la comprobación y el borrado, no se toca el objeto (SEC-P2-01-11/12).
    if (await deps.client.isDocumentReferenced(documentId, r2Key)) return;
    if (await deps.client.isDocumentReferenced(documentId, r2Key)) return;
    await (deps.deleteObject ?? deleteObject)(
      config.r2Reports,
      r2Key,
      fetch,
      () => new Date(),
      { organizationId, diagnosticId },
    );
  } catch {
    try {
      const keyHash = await sha256Hex(r2Key);
      console.error(JSON.stringify({
        event: "report_orphan",
        r2_key_hash: keyHash,
      }));
    } catch {
      // La compensación es best-effort; nunca sustituye al error original.
    }
  }
}

export function createReportHandler(
  config: ReportConfig,
  deps: ReportDeps,
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const preflight = handlePreflight(request, config.cors);
    if (preflight !== null) return preflight;

    try {
      const matched = matchReportRoute(request.method, request.url);
      if (matched === null) {
        return json(request, config, {
          error: { code: "NOT_FOUND", message: "Ruta no disponible." },
        }, 404);
      }
      const context = await authenticate(request, {
        ...config.auth,
        verifyProfile: (ctx) => deps.client.verifyProfile(ctx),
      });
      const body = matched.action === "emit-report"
        ? await readJsonObject(request)
        : {};
      const diagnosticId = matched.diagnosticId ??
        (typeof body.diagnostic_id === "string" ? body.diagnostic_id : null);
      if (diagnosticId === null || !isUuid(diagnosticId)) {
        throw new ApiError(
          "VALIDATION_PARAMETRO_REQUERIDO",
          "Falta diagnostic_id (UUID) en la ruta.",
          { field: "diagnostic_id" },
        );
      }
      const state = await deps.client.fetchReportState(diagnosticId);
      if (state === null || state.organizationId !== context.organizationId) {
        throw new ApiError("FORBIDDEN_NOT_MEMBER", undefined, {
          motivo: "diagnostico_inexistente_o_sin_acceso",
        });
      }
      const endpoint = matched.action === "emit-report"
        ? "EF-07.emit-report"
        : "EF-07.report";
      const authorization = await guardEndpoint(
        context,
        endpoint,
        { diagnostic_id: diagnosticId },
        { resolveRole: deps.client.resolveRole },
      );
      void authorization;

      const matrix = await deps.client.fetchCompleteness(diagnosticId);
      const presign = deps.presignGet ?? presignGetObject;

      if (matched.action === "report") {
        if (state.estado !== "reportado" || state.reporteDocumentId === null) {
          throw new ApiError(
            "CONFLICT_STATE",
            "El reporte no está emitido.",
            { estado: state.estado },
          );
        }
        const document = await deps.client.fetchReportDocument(
          state.reporteDocumentId,
        );
        if (document === null) {
          throw new ApiError(
            "INTERNAL_ERROR",
            "El documento del reporte no está disponible.",
          );
        }
        assertReportDocumentBinding(
          document,
          diagnosticId,
          state.organizationId,
        );
        const url = await presign(
          config.r2Reports,
          document.r2Key,
          REPORT_GET_TTL_SECONDS,
        );
        return json(request, config, {
          diagnostic_id: diagnosticId,
          reporte: reporteJson(document, url),
          matriz: matrixOf(matrix),
        });
      }

      // Emisión única: ya reportado ⇒ no regenera PDF, re-prefirma el documento.
      if (state.estado === "reportado" && state.reporteDocumentId !== null) {
        const document = await deps.client.fetchReportDocument(
          state.reporteDocumentId,
        );
        if (document === null) {
          throw new ApiError(
            "INTERNAL_ERROR",
            "El documento del reporte no está disponible.",
          );
        }
        assertReportDocumentBinding(
          document,
          diagnosticId,
          state.organizationId,
        );
        const url = await presign(
          config.r2Reports,
          document.r2Key,
          REPORT_GET_TTL_SECONDS,
        );
        return json(request, config, {
          diagnostic_id: diagnosticId,
          reporte: reporteJson(document, url),
          matriz: matrixOf(matrix),
        });
      }

      if (state.estado !== "activo" || state.faseActual !== 6) {
        throw new ApiError(
          "CONFLICT_STATE",
          "El reporte requiere un diagnóstico activo en fase 6.",
          { estado: state.estado, fase_actual: state.faseActual },
        );
      }
      const emitible = matrix.length > 0 &&
        matrix.every((row) => row.reporteEmitible === true) &&
        matrix.every((row) => row.ok === true);
      if (!emitible) {
        throw new ApiError(
          "GATE_REPORTE_INCOMPLETO",
          "La matriz de completitud 10/10 no está satisfecha.",
          {
            faltantes: matrix.filter((row) => !row.ok).map((row) => row.nombre),
          },
        );
      }
      const r5 = await deps.client.fetchLatestFicha(diagnosticId, "R5");
      if (r5 === null || r5.estado !== "cerrada") {
        throw new ApiError(
          "GATE_FICHA",
          "Se requiere una ficha BIT-R5 cerrada del diagnóstico.",
          { clave: "R5" },
        );
      }

      const idempotencyKey = request.headers.get("idempotency-key");
      if (idempotencyKey !== null && !isUuid(idempotencyKey)) {
        throw new ApiError(
          "VALIDATION_IDEMPOTENCY_KEY",
          "La cabecera Idempotency-Key debe ser un UUID.",
          { header: "Idempotency-Key" },
        );
      }

      const summary = await deps.client.fetchReportSummary(diagnosticId);
      const documentId = crypto.randomUUID();
      const folio = `${state.folio}-R1`;
      const r2Key =
        `org/${state.organizationId}/diag/${diagnosticId}/${documentId}.pdf`;
      const emitidoEn = new Date().toISOString();
      const pdfInput: ReportPdfInput = {
        folio,
        diagnosticFolio: state.folio,
        diagnosticId,
        emitidoEn,
        matrix: matrix.map((row) => ({
          orden: row.orden,
          nombre: row.nombre,
          verificado_en: row.verificadoEn,
          ok: row.ok,
        })),
        summary,
      };
      const pdf = (deps.buildPdf ?? buildReportPdf)(pdfInput);
      const checksum = await sha256HexBytes(pdf);
      const upload = deps.putObject ?? putObject;
      let uploaded = false;
      let result: RpcResult;
      try {
        await upload(
          config.r2Reports,
          r2Key,
          pdf,
          "application/pdf",
        );
        uploaded = true;
        // SEC-PR83-02: verifica el objeto remoto (HEAD tamaño/MIME) y rehashea el contenido
        // descargado antes de registrar el documento; si no coincide ⇒ 422, sin RPC/documents.
        const head = await (deps.headObject ?? headObject)(
          config.r2Reports,
          r2Key,
        );
        if (
          !head.exists || head.sizeBytes !== pdf.byteLength ||
          (head.contentType !== null && head.contentType !== "application/pdf")
        ) {
          throw new ApiError(
            "VALIDATION_FILE",
            "El reporte no se verificó en el almacenamiento.",
            { reason: "objeto_no_verificado" },
          );
        }
        const downloaded = await (deps.download ?? downloadObject)(
          config.r2Reports,
          r2Key,
          MAX_REPORT_BYTES,
        );
        if (
          downloaded === null ||
          downloaded.bytes.byteLength !== pdf.byteLength ||
          await sha256HexBytes(downloaded.bytes) !== checksum
        ) {
          throw new ApiError(
            "VALIDATION_FILE",
            "El reporte no se verificó en el almacenamiento.",
            { reason: "checksum_no_coincide" },
          );
        }
        const requestHash = await sha256Hex(JSON.stringify({
          endpoint,
          diagnostic_id: diagnosticId,
          document_id: documentId,
          sha256: checksum,
          folio,
        }));
        result = await deps.client.callRpc<RpcResult>("fn_emit_report", {
          p_user_id: context.userId,
          p_diagnostic_id: diagnosticId,
          p_document_id: documentId,
          p_r2_key: r2Key,
          p_sha256: checksum,
          p_size_bytes: pdf.byteLength,
          p_folio: folio,
          p_idempotency_key: idempotencyKey,
          p_request_hash: requestHash,
        });
        if (result.ok !== true) {
          throw new ApiError(
            typeof result.code === "string" ? result.code : "INTERNAL_ERROR",
            typeof result.message === "string" ? result.message : undefined,
            result.details ?? {},
          );
        }
      } catch (error) {
        if (uploaded) {
          await compensateUpload(
            deps,
            config,
            r2Key,
            documentId,
            state.organizationId,
            diagnosticId,
          );
        }
        throw error;
      }
      const data = (result.data ?? {}) as Record<string, unknown>;
      // La RPC final (#82) devuelve `data.reporte`; se acepta `documento` por compatibilidad.
      const rawDocument =
        typeof data.reporte === "object" && data.reporte !== null
          ? data.reporte
          : data.documento;
      const documento = typeof rawDocument === "object" && rawDocument !== null
        ? rawDocument as Record<string, unknown>
        : {};
      const url = await presign(
        config.r2Reports,
        r2Key,
        REPORT_GET_TTL_SECONDS,
      );
      if (result.replayed !== true) {
        await postEmit(deps, config, diagnosticId, {
          entry_id: documentId,
          folio,
          clave: "RPT",
        });
      }
      return json(request, config, {
        diagnostic_id: diagnosticId,
        reporte: {
          document_id: typeof documento.document_id === "string"
            ? documento.document_id
            : documentId,
          folio: typeof documento.folio === "string" ? documento.folio : folio,
          url_prefirmada_15min: url,
          emitido_en: typeof documento.emitido_en === "string"
            ? documento.emitido_en
            : emitidoEn,
        },
        matriz: matrixOf(matrix),
      });
    } catch (error) {
      return errorResponse(error, {
        headers: corsHeaders(request, config),
      });
    }
  };
}

async function postEmit(
  deps: ReportDeps,
  config: ReportConfig,
  diagnosticId: string,
  info: Record<string, unknown>,
): Promise<void> {
  try {
    const members = await deps.client.listMemberUserIds(diagnosticId);
    if (members.length > 0) {
      await deps.client.insertNotifications(
        members.map((userId) => ({
          userId,
          kind: "firma",
          payload: {
            diagnostic_id: diagnosticId,
            report_emitted: true,
            ...info,
          },
        })),
      );
    }
  } catch {
    // Best-effort.
  }
  try {
    const broadcast = deps.broadcast ?? broadcastRealtime;
    await broadcast(config.realtime, [
      {
        topic: diagnosticTopic(diagnosticId),
        event: "report_emitted",
        payload: { diagnostic_id: diagnosticId, ...info },
      },
    ]);
  } catch {
    // Best-effort.
  }
}

/** Construye la config R2 de reportes desde env (runtime real). */
export function reportsR2Config(
  env: Record<string, string | undefined>,
): R2Config {
  return buildReportsR2Config(env);
}
