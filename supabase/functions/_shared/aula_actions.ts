/**
 * HIDRIA — EF-11 Aula MD-OHI: examen server-side + insignia Open Badges 3.0.
 *
 * - `POST /quiz/start`: crea sesión, baraja preguntas y opciones, nunca envía `correcta`.
 * - `POST /quiz/submit`: califica 100 % server-side vía `fn_submit_quiz`.
 * - `GET /quiz/credentials/{folio}`: verificación pública del OB3 (sin datos personales extra).
 */

import {
  authenticate,
  type AuthenticateOptions,
  guardEndpoint,
  isUuid,
  type ResolveDiagnosticRole,
} from "./auth.ts";
import { buildCorsHeaders, type CorsConfig, handlePreflight } from "./cors.ts";
import type { RpcResult } from "./db.ts";
import { ApiError, errorResponse } from "./errors.ts";
import { sha256Hex } from "./r2.ts";

export const AULA_ENDPOINT = "EF-11";
export const EXAM_QUESTIONS = 10;
export const EXAM_MINUTES = 30;

export interface BankQuestion {
  readonly id: number;
  readonly pregunta: string;
  readonly opciones: readonly string[];
}

export interface AulaClient {
  readonly verifyProfile: (
    context: import("./auth.ts").AuthContext,
  ) => Promise<boolean>;
  readonly fetchBank: () => Promise<BankQuestion[]>;
  readonly createSession: (args: {
    userId: string;
    seed: string;
    questionIds: number[];
    optionOrders: Record<string, number[]>;
    expiresAt: string;
  }) => Promise<{ id: string; expiresAt: string }>;
  readonly submit: <T extends RpcResult>(
    args: Record<string, unknown>,
  ) => Promise<T>;
  readonly verifyBadge: (
    badge: { jsonLd: Record<string, unknown>; sha256?: string },
  ) => Promise<boolean>;
  readonly signBadge: (jsonLd: Record<string, unknown>) => Promise<{
    jsonLd: Record<string, unknown>;
    sha256: string;
  }>;
  readonly saveBadge: (
    badgeId: string,
    userId: string,
    jsonLd: Record<string, unknown>,
    sha256: string,
    kid: string,
  ) => Promise<void>;
  readonly deleteUnsignedBadge: (
    badgeId: string,
    userId: string,
  ) => Promise<void>;
  readonly issuerJwks: () => Promise<Record<string, unknown>>;
  readonly fetchBadgeByFolio: (folio: string) => Promise<
    {
      id: string;
      folio: string;
      jsonLd: Record<string, unknown>;
      sha256: string;
      issuedAt: string;
      signedAt: string | null;
      revokedAt: string | null;
    } | null
  >;
}

export interface AulaConfig {
  readonly auth: AuthenticateOptions;
  readonly cors: CorsConfig;
}

export interface AulaDeps {
  readonly client: AulaClient;
  readonly now?: () => Date;
  readonly random?: () => number;
  readonly kid?: string;
}

type Route =
  | { kind: "start" }
  | { kind: "jwks" }
  | { kind: "submit" }
  | { kind: "verify"; folio: string };

export function matchAulaRoute(
  method: string,
  pathOrUrl: string,
): Route | null {
  const pathname =
    pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")
      ? new URL(pathOrUrl).pathname
      : pathOrUrl.split("?")[0].split("#")[0];
  const segments = pathname.split("/").filter((segment) => segment.length > 0);
  if (method.toUpperCase() === "POST" && segments.at(-1) === "start") {
    return { kind: "start" };
  }
  if (method.toUpperCase() === "POST" && segments.at(-1) === "submit") {
    return { kind: "submit" };
  }
  if (method.toUpperCase() === "GET" && segments.at(-1) === "jwks") {
    return { kind: "jwks" };
  }
  const marker = segments.lastIndexOf("credentials");
  if (
    method.toUpperCase() === "GET" && marker >= 0 &&
    marker + 2 === segments.length
  ) {
    return { kind: "verify", folio: decodeURIComponent(segments[marker + 1]) };
  }
  return null;
}

function json(
  request: Request,
  config: AulaConfig,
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

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("application/json")) {
    throw new ApiError("VALIDATION_JSON", "El cuerpo debe ser JSON.");
  }
  try {
    const parsed = await request.json();
    if (
      typeof parsed !== "object" || parsed === null || Array.isArray(parsed)
    ) throw new Error();
    return parsed as Record<string, unknown>;
  } catch {
    throw new ApiError("VALIDATION_JSON", "JSON inválido.");
  }
}

async function authorize(
  request: Request,
  config: AulaConfig,
  deps: AulaDeps,
): Promise<import("./auth.ts").AuthContext> {
  const context = await authenticate(request, config.auth);
  if (!(await deps.client.verifyProfile(context))) {
    throw new ApiError("AUTH_INVALID");
  }
  await guardEndpoint(context, AULA_ENDPOINT, {}, {
    resolveRole: (() => Promise.resolve(null)) as ResolveDiagnosticRole,
  });
  return context;
}

async function handleStart(
  request: Request,
  config: AulaConfig,
  deps: AulaDeps,
): Promise<Response> {
  const context = await authorize(request, config, deps);
  const bank = await deps.client.fetchBank();
  if (bank.length < EXAM_QUESTIONS) {
    throw new ApiError("INTERNAL_ERROR", "Banco de preguntas insuficiente.");
  }
  const random = deps.random ?? (() => {
    const values = new Uint32Array(1);
    crypto.getRandomValues(values);
    return values[0] / 0x1_0000_0000;
  });
  const selected = shuffle(bank, random).slice(0, EXAM_QUESTIONS);
  const optionOrders: Record<string, number[]> = {};
  const questions = selected.map((question) => {
    const order = shuffle(question.opciones.map((_, index) => index), random);
    optionOrders[String(question.id)] = order;
    return {
      id: question.id,
      pregunta: question.pregunta,
      opciones: order.map((index) => question.opciones[index]),
    };
  });
  const now = deps.now?.() ?? new Date();
  const expiresAt = new Date(now.getTime() + EXAM_MINUTES * 60_000)
    .toISOString();
  const seed = crypto.randomUUID();
  const session = await deps.client.createSession({
    userId: context.userId,
    seed,
    questionIds: questions.map((question) => question.id),
    optionOrders,
    expiresAt,
  });
  return json(request, config, {
    session_id: session.id,
    expires_at: session.expiresAt,
    total: questions.length,
    questions,
  });
}

async function handleSubmit(
  request: Request,
  config: AulaConfig,
  deps: AulaDeps,
): Promise<Response> {
  const context = await authorize(request, config, deps);
  const body = await readJson(request);
  const sessionId = body.session_id;
  if (typeof sessionId !== "string" || !isUuid(sessionId)) {
    throw new ApiError("VALIDATION_ANSWERS", "session_id debe ser un UUID.", {
      field: "session_id",
    });
  }
  const answers = body.answers;
  if (!Array.isArray(answers) || answers.length === 0) {
    throw new ApiError("VALIDATION_ANSWERS", "answers es obligatorio.", {
      field: "answers",
    });
  }
  for (const answer of answers) {
    if (typeof answer !== "object" || answer === null) {
      throw new ApiError("VALIDATION_ANSWERS", "Respuesta inválida.");
    }
    const row = answer as Record<string, unknown>;
    if (!Number.isInteger(row.question_id) || !Number.isInteger(row.opcion)) {
      throw new ApiError("VALIDATION_ANSWERS", "question_id/opcion inválidos.");
    }
  }
  const idempotencyKey = request.headers.get("idempotency-key");
  if (idempotencyKey !== null && !isUuid(idempotencyKey)) {
    throw new ApiError(
      "VALIDATION_IDEMPOTENCY_KEY",
      "Idempotency-Key debe ser UUID.",
      {
        header: "Idempotency-Key",
      },
    );
  }
  const requestHash = await sha256Hex(JSON.stringify({
    endpoint: AULA_ENDPOINT,
    session_id: sessionId,
    answers,
  }));
  const result = await deps.client.submit<RpcResult>({
    p_user_id: context.userId,
    p_session_id: sessionId,
    p_answers: answers,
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
  const data = { ...(result.data ?? {}) } as Record<string, unknown>;
  const badge = data.badge as Record<string, unknown> | null | undefined;
  if (
    badge && typeof badge.id === "string" &&
    typeof badge.json_ld === "object" && badge.json_ld !== null
  ) {
    try {
      const signed = await deps.client.signBadge(
        badge.json_ld as Record<string, unknown>,
      );
      await deps.client.saveBadge(
        badge.id,
        context.userId,
        signed.jsonLd,
        signed.sha256,
        deps.kid ?? "k1",
      );
      data.badge = { ...badge, json_ld: signed.jsonLd, sha256: signed.sha256 };
    } catch (failure) {
      await deps.client.deleteUnsignedBadge(badge.id, context.userId).catch(
        () => undefined,
      );
      throw failure;
    }
  }
  return json(request, config, data);
}

const VERIFY_WINDOW_MS = 60_000;
const VERIFY_MAX_PER_WINDOW = 30;
const verifyHits = new Map<string, { count: number; resetAt: number }>();

function enforceVerifyRateLimit(request: Request): void {
  const key = request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const now = Date.now();
  const current = verifyHits.get(key);
  if (current === undefined || current.resetAt <= now) {
    verifyHits.set(key, { count: 1, resetAt: now + VERIFY_WINDOW_MS });
    return;
  }
  if (current.count >= VERIFY_MAX_PER_WINDOW) throw new ApiError("RATE_LIMIT");
  current.count += 1;
}

async function handleVerify(
  request: Request,
  config: AulaConfig,
  deps: AulaDeps,
  folio: string,
): Promise<Response> {
  enforceVerifyRateLimit(request);
  if (folio.length < 6 || folio.length > 120) {
    throw new ApiError("VALIDATION_PARAMETRO_REQUERIDO", "Folio inválido.", {
      field: "folio",
    });
  }
  const badge = await deps.client.fetchBadgeByFolio(folio);
  if (badge === null) {
    throw new ApiError("NOT_FOUND", "Credencial no encontrada.");
  }
  const signatureValid = badge.signedAt !== null &&
    await deps.client.verifyBadge({
      jsonLd: badge.jsonLd,
      sha256: badge.sha256,
    });
  return json(request, config, {
    verified: badge.revokedAt === null && signatureValid,
    revoked_at: badge.revokedAt,
    sha256: badge.sha256,
    issued_at: badge.issuedAt,
    credential: badge.jsonLd,
  });
}

export function createAulaHandler(
  config: AulaConfig,
  deps: AulaDeps,
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const preflight = handlePreflight(request, config.cors);
    if (preflight !== null) return preflight;
    try {
      const route = matchAulaRoute(request.method, request.url);
      if (route === null) {
        return json(request, config, {
          error: {
            code: "NOT_FOUND",
            message: "Ruta no disponible en esta función.",
          },
        }, 404);
      }
      if (route.kind === "start") {
        return await handleStart(request, config, deps);
      }
      if (route.kind === "submit") {
        return await handleSubmit(request, config, deps);
      }
      if (route.kind === "verify") {
        return await handleVerify(request, config, deps, route.folio);
      }
      if (route.kind === "jwks") {
        return json(request, config, await deps.client.issuerJwks());
      }
      return json(request, config, {
        error: { code: "NOT_FOUND", message: "Ruta no disponible." },
      }, 404);
    } catch (error) {
      return errorResponse(error, {
        headers: buildCorsHeaders(request, config.cors),
      });
    }
  };
}
