/**
 * HIDRIA — EF-10 dictamen de laboratorio (M7).
 *
 * Tarea `task-215` (F1-14). Contrato ADR-019 (D5/D9–D11):
 * `POST /ef-10-dictamen/samples/{id}/dictamen` (alias `/samples/{id}/dictamen`).
 * Auth/claims, coord/equipo, tenant/anti-enumeración; valida la forma del body y
 * llama la RPC `fn_register_lab_results` (service_role) que aplica gate de custodia,
 * params exactos, EMA, append-only, idempotencia y auditoría. La EF no escribe
 * `lab_results`/`samples` directamente.
 */

import {
  authenticate,
  type AuthenticateOptions,
  guardEndpoint,
  isUuid,
  type ResolveDiagnosticRole,
} from "./auth.ts";
import { buildCorsHeaders, type CorsConfig, handlePreflight } from "./cors.ts";
import type { RpcResult, SampleDictamenRow } from "./db.ts";
import { ApiError, errorResponse } from "./errors.ts";
import { readJsonObject } from "./http.ts";
import {
  broadcastRealtime,
  diagnosticTopic,
  type RealtimeConfig,
} from "./realtime.ts";
import { sha256Hex } from "./r2.ts";

export const DICTAMEN_ENDPOINT = "EF-10.dictamen";

export interface LabResultadoInput {
  readonly param_code: string;
  readonly valor: number;
  readonly unidad: string;
  readonly metodo: string | null;
  readonly dictamen?: boolean;
}

export interface LabClient {
  readonly resolveRole: ResolveDiagnosticRole;
  readonly verifyProfile: (
    context: import("./auth.ts").AuthContext,
  ) => Promise<boolean>;
  readonly fetchSampleForDictamen: (
    sampleId: string,
  ) => Promise<SampleDictamenRow | null>;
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
}

export interface LabConfig {
  readonly auth: AuthenticateOptions;
  readonly cors: CorsConfig;
  readonly realtime: RealtimeConfig;
}

export interface LabDeps {
  readonly client: LabClient;
  readonly broadcast?: typeof broadcastRealtime;
}

/** `/ef-10-dictamen/samples/{id}/dictamen` o alias `/samples/{id}/dictamen`. */
export function matchDictamenRoute(
  method: string,
  pathOrUrl: string,
): { sampleId: string | null } | null {
  if (method.toUpperCase() !== "POST") return null;
  const pathname = pathOrUrl.startsWith("http://") ||
      pathOrUrl.startsWith("https://")
    ? new URL(pathOrUrl).pathname
    : pathOrUrl.split("?")[0].split("#")[0];
  const segments = pathname.split("/").filter((segment) => segment.length > 0);
  const last = segments[segments.length - 1];
  if (last !== "dictamen") return null;
  if (!segments.includes("samples") && !segments.includes("ef-10-dictamen")) {
    return null;
  }
  const index = segments.includes("samples")
    ? segments.lastIndexOf("samples")
    : segments.lastIndexOf("ef-10-dictamen");
  if (index + 3 !== segments.length) return null;
  const candidate = segments[index + 1];
  return { sampleId: isUuid(candidate) ? candidate : null };
}

function validateResultados(raw: unknown): LabResultadoInput[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 50) {
    throw new ApiError(
      "VALIDATION_RESULTADOS",
      "resultados debe ser un arreglo no vacío (máx. 50).",
      { field: "resultados" },
    );
  }
  const seen = new Set<string>();
  const result: LabResultadoInput[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null) {
      throw new ApiError("VALIDATION_RESULTADOS", "Resultado inválido.");
    }
    const row = entry as Record<string, unknown>;
    const code = typeof row.param_code === "string"
      ? row.param_code.trim()
      : "";
    if (code.length === 0 || code.length > 40) {
      throw new ApiError(
        "VALIDATION_RESULTADOS",
        "param_code es obligatorio.",
        { field: "param_code" },
      );
    }
    if (seen.has(code)) {
      throw new ApiError(
        "VALIDATION_RESULTADOS",
        "param_code duplicado.",
        { field: "param_code" },
      );
    }
    seen.add(code);
    const valor = row.valor;
    if (typeof valor !== "number" || !Number.isFinite(valor)) {
      throw new ApiError(
        "VALIDATION_RESULTADOS",
        "valor debe ser numérico.",
        { field: "valor", param_code: code },
      );
    }
    const unidad = typeof row.unidad === "string" ? row.unidad.trim() : "";
    if (unidad.length === 0 || unidad.length > 40) {
      throw new ApiError(
        "VALIDATION_RESULTADOS",
        "unidad es obligatoria.",
        { field: "unidad", param_code: code },
      );
    }
    const metodo = row.metodo === undefined || row.metodo === null
      ? null
      : (typeof row.metodo === "string" ? row.metodo.trim() : "");
    if (metodo !== null && metodo.length > 200) {
      throw new ApiError(
        "VALIDATION_RESULTADOS",
        "metodo excede 200 caracteres.",
        { field: "metodo", param_code: code },
      );
    }
    if (row.dictamen !== undefined && typeof row.dictamen !== "boolean") {
      throw new ApiError(
        "VALIDATION_RESULTADOS",
        "dictamen debe ser boolean si se envía.",
        { field: "dictamen", param_code: code },
      );
    }
    result.push({
      param_code: code,
      valor,
      unidad,
      metodo: metodo === null || metodo.length === 0 ? null : metodo,
      ...(typeof row.dictamen === "boolean" ? { dictamen: row.dictamen } : {}),
    });
  }
  return result.sort((left, right) =>
    left.param_code.localeCompare(right.param_code)
  );
}

function json(
  request: Request,
  config: LabConfig,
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

function corsHeaders(request: Request, config: LabConfig): Headers {
  const headers = new Headers();
  for (const [name, value] of buildCorsHeaders(request, config.cors)) {
    headers.set(name, value);
  }
  return headers;
}

/** Handler de EF-10 con dependencias inyectables. */
export function createLabHandler(
  config: LabConfig,
  deps: LabDeps,
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const preflight = handlePreflight(request, config.cors);
    if (preflight !== null) return preflight;

    try {
      const matched = matchDictamenRoute(request.method, request.url);
      if (matched === null) {
        return json(request, config, {
          error: { code: "NOT_FOUND", message: "Ruta no disponible." },
        }, 404);
      }
      const context = await authenticate(request, {
        ...config.auth,
        verifyProfile: (ctx) => deps.client.verifyProfile(ctx),
      });
      const body = await readJsonObject(request);
      const sampleId = matched.sampleId ??
        (typeof body.sample_id === "string" ? body.sample_id : null);
      if (sampleId === null || !isUuid(sampleId)) {
        throw new ApiError(
          "VALIDATION_PARAMETRO_REQUERIDO",
          "Falta sample_id (UUID) en la ruta.",
          { field: "sample_id" },
        );
      }
      const sample = await deps.client.fetchSampleForDictamen(sampleId);
      if (sample === null || sample.organizationId !== context.organizationId) {
        // Anti-enumeración: muestra inexistente y otro tenant comparten 403.
        throw new ApiError("FORBIDDEN_NOT_MEMBER", undefined, {
          motivo: "muestra_inexistente_o_sin_acceso",
        });
      }
      const authorization = await guardEndpoint(
        context,
        DICTAMEN_ENDPOINT,
        { sample_id: sampleId },
        {
          resolveRole: deps.client.resolveRole,
          resolveDiagnosticId: () => Promise.resolve(sample.diagnosticId),
        },
      );
      void authorization;

      const resultados = validateResultados(body.resultados);
      let informeDocumentId: string | null = null;
      if (body.informe_document_id !== undefined) {
        if (
          typeof body.informe_document_id !== "string" ||
          !isUuid(body.informe_document_id)
        ) {
          throw new ApiError(
            "VALIDATION_PARAMETRO_REQUERIDO",
            "informe_document_id debe ser un UUID.",
            { field: "informe_document_id" },
          );
        }
        informeDocumentId = body.informe_document_id;
      }
      const idempotencyKey = request.headers.get("idempotency-key");
      if (idempotencyKey !== null && !isUuid(idempotencyKey)) {
        throw new ApiError(
          "VALIDATION_IDEMPOTENCY_KEY",
          "La cabecera Idempotency-Key debe ser un UUID.",
          { header: "Idempotency-Key" },
        );
      }
      const requestHash = await sha256Hex(JSON.stringify({
        endpoint: DICTAMEN_ENDPOINT,
        sample_id: sampleId,
        resultados,
        informe_document_id: informeDocumentId,
      }));

      const result = await deps.client.callRpc<RpcResult>(
        "fn_register_lab_results",
        {
          p_user_id: context.userId,
          p_sample_id: sampleId,
          p_resultados: resultados.map((row) => ({
            param_code: row.param_code,
            valor: row.valor,
            unidad: row.unidad,
            metodo: row.metodo,
            ...(row.dictamen === undefined ? {} : { dictamen: row.dictamen }),
          })),
          p_informe_document_id: informeDocumentId,
          p_idempotency_key: idempotencyKey,
          p_request_hash: requestHash,
        },
      );
      if (result.ok !== true) {
        throw new ApiError(
          typeof result.code === "string" ? result.code : "INTERNAL_ERROR",
          typeof result.message === "string" ? result.message : undefined,
          result.details ?? {},
        );
      }
      const data = (result.data ?? {}) as Record<string, unknown>;
      if (result.replayed !== true) {
        await postCommit(deps, config, sample.diagnosticId, {
          sample_id: sampleId,
          codigo: sample.codigo,
          dictamen_manual: typeof data.dictamen_manual === "string"
            ? data.dictamen_manual
            : null,
        });
      }
      return json(request, config, {
        sample_id: sampleId,
        estado: typeof data.estado === "string"
          ? data.estado
          : "resultados_recibidos",
        dictamen_manual: typeof data.dictamen_manual === "string"
          ? data.dictamen_manual
          : null,
        dictamenes: Array.isArray(data.dictamenes) ? data.dictamenes : [],
      });
    } catch (error) {
      return errorResponse(error, {
        headers: corsHeaders(request, config),
      });
    }
  };
}

async function postCommit(
  deps: LabDeps,
  config: LabConfig,
  diagnosticId: string,
  info: Record<string, unknown>,
): Promise<void> {
  try {
    const members = await deps.client.listMemberUserIds(diagnosticId);
    if (members.length > 0) {
      await deps.client.insertNotifications(
        members.map((userId) => ({
          userId,
          kind: "validacion",
          payload: {
            diagnostic_id: diagnosticId,
            lab_results: true,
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
        event: "lab_results",
        payload: { diagnostic_id: diagnosticId, ...info },
      },
    ]);
  } catch {
    // Best-effort.
  }
}
