/**
 * HIDRIA — EF-06 v2: cuestionario IVOH por áreas y gate R4 (U2).
 *
 * Tres acciones:
 * - POST `/ivoh/{diagnostic_id}/save-answer`: upsert idempotente por code.
 * - GET  `/ivoh/{diagnostic_id}/factor-detail`: detalle n/m por factor.
 * - POST `/ivoh/{diagnostic_id}/validate-r4`: 44/44 + 5 checks + snapshot.
 *
 * La EF no calcula el IVOH: la autoridad es el RPC `fn_validate_ivoh_r4_v2`
 * y la vista `v_ivoh_factor_detail`. La captura nunca se encola (requiere red).
 */

import {
  authenticate,
  type AuthenticateOptions,
  type DiagnosticRole,
  guardEndpoint,
  isUuid,
  type ResolveDiagnosticRole,
} from "./auth.ts";
import { buildCorsHeaders, type CorsConfig, handlePreflight } from "./cors.ts";
import type { DiagnosticRow, RpcResult } from "./db.ts";
import { ApiError, errorResponse } from "./errors.ts";
import { readJsonObject } from "./http.ts";
import { sha256Hex } from "./r2.ts";
import { validateScores } from "./ivoh_validate.ts";

export type IvohV2Action =
  | "save-answer"
  | "factor-detail"
  | "validate-r4"
  | "score";

export interface IvohV2Client {
  readonly resolveRole: ResolveDiagnosticRole;
  readonly verifyProfile: (
    context: import("./auth.ts").AuthContext,
  ) => Promise<boolean>;
  readonly fetchDiagnostic: (
    diagnosticId: string,
  ) => Promise<DiagnosticRow | null>;
  readonly callRpc: <T extends RpcResult>(
    functionName: string,
    args: Record<string, unknown>,
  ) => Promise<T>;
}

export interface IvohV2Config {
  readonly auth: AuthenticateOptions;
  readonly cors: CorsConfig;
}

export interface IvohV2Deps {
  readonly client: IvohV2Client;
}

const CODE_PATTERN = /^P[1-6]\.[1-9][0-9]*$/;

export function matchIvohV2Route(
  method: string,
  pathOrUrl: string,
): { action: IvohV2Action; diagnosticId: string | null } | null {
  const upper = method.toUpperCase();
  const pathname = pathOrUrl.startsWith("http://") ||
      pathOrUrl.startsWith("https://")
    ? new URL(pathOrUrl).pathname
    : pathOrUrl.split("?")[0].split("#")[0];
  const segments = pathname.split("/").filter((segment) => segment.length > 0);
  const index = segments.includes("ivoh")
    ? segments.lastIndexOf("ivoh")
    : segments.lastIndexOf("ef-06-ivoh");
  if (index < 0 || index + 3 !== segments.length) return null;
  const action = segments[index + 2];
  if (action === "factor-detail" && upper === "GET") {
    return {
      action,
      diagnosticId: isUuid(segments[index + 1]) ? segments[index + 1] : null,
    };
  }
  if (
    upper === "POST" &&
    (action === "save-answer" || action === "validate-r4" || action === "score")
  ) {
    return {
      action,
      diagnosticId: isUuid(segments[index + 1]) ? segments[index + 1] : null,
    };
  }
  return null;
}

function json(
  request: Request,
  config: IvohV2Config,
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

function corsHeaders(request: Request, config: IvohV2Config): Headers {
  const headers = new Headers();
  for (const [name, value] of buildCorsHeaders(request, config.cors)) {
    headers.set(name, value);
  }
  return headers;
}

function validation(field: string, message: string): ApiError {
  return new ApiError("VALIDATION_PARAMETRO_REQUERIDO", message, { field });
}

function parseSaveAnswer(body: Record<string, unknown>): {
  code: string;
  score: number;
  evidence: string;
} {
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!CODE_PATTERN.test(code)) {
    throw validation("code", "code debe ser P1.1…P6.6.");
  }
  const score = body.score;
  if (
    typeof score !== "number" || !Number.isFinite(score) || score < 0 ||
    score > 10
  ) {
    throw validation("score", "score debe ser un número entre 0 y 10.");
  }
  const evidence = typeof body.evidence === "string"
    ? body.evidence.trim()
    : "";
  if (evidence.length === 0) {
    throw validation("evidence", "La evidencia es obligatoria.");
  }
  if (evidence.length > 2000) {
    throw validation("evidence", "La evidencia excede 2000 caracteres.");
  }
  return { code, score, evidence };
}

function rpcError(result: RpcResult): ApiError {
  return new ApiError(
    typeof result.code === "string" ? result.code : "INTERNAL_ERROR",
    typeof result.message === "string" ? result.message : undefined,
    result.details ?? {},
  );
}

export function createIvohV2Handler(
  config: IvohV2Config,
  deps: IvohV2Deps,
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const preflight = handlePreflight(request, config.cors);
    if (preflight !== null) return preflight;

    try {
      const matched = matchIvohV2Route(request.method, request.url);
      if (matched === null) {
        return json(request, config, {
          error: { code: "NOT_FOUND", message: "Ruta no disponible." },
        }, 404);
      }
      const context = await authenticate(request, {
        ...config.auth,
        verifyProfile: (ctx) => deps.client.verifyProfile(ctx),
      });
      if (matched.diagnosticId === null) {
        throw validation(
          "diagnostic_id",
          "Falta diagnostic_id (UUID) en la ruta.",
        );
      }
      const diagnosticId = matched.diagnosticId;
      const diagnostic = await deps.client.fetchDiagnostic(diagnosticId);
      if (
        diagnostic === null ||
        diagnostic.organizationId !== context.organizationId
      ) {
        throw new ApiError("FORBIDDEN_NOT_MEMBER", undefined, {
          diagnostic_id: diagnosticId,
        });
      }
      const endpoint = matched.action === "save-answer"
        ? "EF-06.save-answer"
        : matched.action === "factor-detail"
        ? "EF-06.factor-detail"
        : matched.action === "score"
        ? "EF-06.score"
        : "EF-06.validate-r4";
      await guardEndpoint(context, endpoint, { diagnostic_id: diagnosticId }, {
        resolveRole: deps.client.resolveRole,
      });

      if (matched.action === "score") {
        // Puente de compatibilidad M8 pre-U3: la app aún envía puntajes por
        // factor. U3 migrará la UI a save-answer (44 preguntas).
        const body = await readJsonObject(request);
        const scores = validateScores(body.scores);
        const idempotencyKey = request.headers.get("idempotency-key");
        if (idempotencyKey !== null && !isUuid(idempotencyKey)) {
          throw new ApiError(
            "VALIDATION_IDEMPOTENCY_KEY",
            "La cabecera Idempotency-Key debe ser un UUID.",
            { header: "Idempotency-Key" },
          );
        }
        const requestHash = await sha256Hex(JSON.stringify({
          endpoint,
          diagnostic_id: diagnosticId,
          scores,
        }));
        const result = await deps.client.callRpc<RpcResult>(
          "fn_save_ivoh_score",
          {
            p_user_id: context.userId,
            p_diagnostic_id: diagnosticId,
            p_scores: scores,
            p_idempotency_key: idempotencyKey,
            p_request_hash: requestHash,
          },
        );
        if (result.ok !== true) throw rpcError(result);
        const data = (result.data ?? {}) as Record<string, unknown>;
        return json(request, config, {
          diagnostic_id: diagnosticId,
          version_id: data.version_id ?? null,
          estado: data.estado ?? "borrador",
          factores_guardados: data.factores_guardados ?? scores.length,
          replayed: result.replayed === true,
        });
      }

      if (matched.action === "factor-detail") {
        const result = await deps.client.callRpc<RpcResult>(
          "fn_ivoh_factor_detail",
          { p_user_id: context.userId, p_diagnostic_id: diagnosticId },
        );
        if (result.ok !== true) throw rpcError(result);
        return json(request, config, result.data ?? {});
      }

      if (matched.action === "save-answer") {
        const body = await readJsonObject(request);
        const answer = parseSaveAnswer(body);
        const idempotencyKey = request.headers.get("idempotency-key");
        if (idempotencyKey !== null && !isUuid(idempotencyKey)) {
          throw new ApiError(
            "VALIDATION_IDEMPOTENCY_KEY",
            "La cabecera Idempotency-Key debe ser un UUID.",
            { header: "Idempotency-Key" },
          );
        }
        const requestHash = await sha256Hex(JSON.stringify({
          endpoint,
          diagnostic_id: diagnosticId,
          ...answer,
        }));
        const result = await deps.client.callRpc<RpcResult>(
          "fn_save_ivoh_answer",
          {
            p_user_id: context.userId,
            p_diagnostic_id: diagnosticId,
            p_code: answer.code,
            p_score: answer.score,
            p_evidence: answer.evidence,
            p_idempotency_key: idempotencyKey,
            p_request_hash: requestHash,
          },
        );
        if (result.ok !== true) throw rpcError(result);
        const data = (result.data ?? {}) as Record<string, unknown>;
        return json(request, config, {
          diagnostic_id: diagnosticId,
          code: answer.code,
          score: answer.score,
          answered: data.answered ?? null,
          total: data.total ?? 44,
          replayed: result.replayed === true,
        });
      }

      const idempotencyKey = request.headers.get("idempotency-key");
      if (idempotencyKey !== null && !isUuid(idempotencyKey)) {
        throw new ApiError(
          "VALIDATION_IDEMPOTENCY_KEY",
          "La cabecera Idempotency-Key debe ser un UUID.",
          { header: "Idempotency-Key" },
        );
      }
      const body = await readJsonObject(request);
      const ficha = typeof body.r4_logbook_id === "string" &&
          isUuid(body.r4_logbook_id)
        ? body.r4_logbook_id
        : null;
      if (ficha === null) {
        throw validation(
          "r4_logbook_id",
          "validate-r4 exige una ficha BIT-R4 cerrada (UUID).",
        );
      }
      if (body.mode !== "areas") {
        // Compatibilidad M8 pre-U3: la app anterior valida 6 factores y ficha R4.
        const requestHash = await sha256Hex(JSON.stringify({
          endpoint: "EF-06.validate-r4",
          diagnostic_id: diagnosticId,
          r4_logbook_id: ficha,
        }));
        const result = await deps.client.callRpc<RpcResult>(
          "fn_validate_ivoh_r4",
          {
            p_user_id: context.userId,
            p_diagnostic_id: diagnosticId,
            p_r4_logbook_id: ficha,
            p_idempotency_key: idempotencyKey,
            p_request_hash: requestHash,
          },
        );
        if (result.ok !== true) throw rpcError(result);
        const data = (result.data ?? {}) as Record<string, unknown>;
        return json(request, config, {
          diagnostic_id: diagnosticId,
          total: data.total ?? null,
          semaforo: data.semaforo ?? null,
          semaforo_label: data.semaforo_label ?? null,
          por_factor: Array.isArray(data.por_factor) ? data.por_factor : [],
          replayed: result.replayed === true,
        });
      }
      const requestHash = await sha256Hex(JSON.stringify({
        endpoint,
        diagnostic_id: diagnosticId,
        r4_logbook_id: ficha,
      }));
      const result = await deps.client.callRpc<RpcResult>(
        "fn_validate_ivoh_r4_v2",
        {
          p_user_id: context.userId,
          p_diagnostic_id: diagnosticId,
          p_r4_logbook_id: ficha,
          p_idempotency_key: idempotencyKey,
          p_request_hash: requestHash,
        },
      );
      if (result.ok !== true) throw rpcError(result);
      const data = (result.data ?? {}) as Record<string, unknown>;
      return json(request, config, {
        diagnostic_id: diagnosticId,
        total: data.total ?? null,
        semaforo: data.semaforo ?? null,
        semaforo_label: data.semaforo_label ?? null,
        por_factor: Array.isArray(data.por_factor) ? data.por_factor : [],
        replayed: result.replayed === true,
      });
    } catch (error) {
      return errorResponse(error, { headers: corsHeaders(request, config) });
    }
  };
}

export type { DiagnosticRole };
