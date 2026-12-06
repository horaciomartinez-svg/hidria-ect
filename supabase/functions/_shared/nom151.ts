/**
 * HIDRIA — EF-13 NOM-151: sello de tiempo y constancia sobre el reporte emitido.
 *
 * Feature flag `NOM151_ENABLED` (default false): cuando está apagado responde
 * 503 FEATURE_DISABLED sin tocar R2 ni el PSC. Encendido: verifica SHA-256 real en R2,
 * estampa vía adaptador PSC (mock determinista para tests o HTTPS con allowlist estricta),
 * sube la constancia a R2 y registra en `signatures`/`documents`/`audit` con idempotencia.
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
import { readJsonObject } from "./http.ts";

export const NOM151_ENDPOINT = "EF-13";
const ALLOWED_PROVIDERS = ["mock", "psc"] as const;

export interface Nom151Document {
  id: string;
  organizationId: string;
  diagnosticId: string | null;
  r2Key: string;
  sha256: string;
  mime: string;
  docType: string;
}

export interface Nom151Stamp {
  provider: string;
  folio: string;
  stampedAt: string;
  token: string;
  constanciaXml: string;
}

export interface Nom151Client {
  verifyProfile: (context: import("./auth.ts").AuthContext) => Promise<boolean>;
  resolveRole: ResolveDiagnosticRole;
  fetchDocument: (documentId: string) => Promise<Nom151Document | null>;
  downloadObject: (r2Key: string) => Promise<Uint8Array | null>;
  uploadConstancia: (r2Key: string, bytes: Uint8Array) => Promise<void>;
  stamp: (args: {
    provider: string;
    hash: string;
    document: Nom151Document;
  }) => Promise<Nom151Stamp>;
  register: (args: Record<string, unknown>) => Promise<RpcResult>;
  reserveIdempotency?: (
    userId: string,
    key: string,
    requestHash: string,
  ) => Promise<
    | { status: "reserved" }
    | { status: "replay"; body: Record<string, unknown> }
    | { status: "conflict" | "in_progress" | "invalid" }
  >;
  releaseIdempotency?: (userId: string, key: string) => Promise<void>;
  deleteConstancia?: (r2Key: string) => Promise<void>;
}

export interface Nom151Config {
  auth: AuthenticateOptions;
  cors: CorsConfig;
  enabled: boolean;
  provider: string;
  pscBaseUrl: string | null;
  pscAllowedHosts: readonly string[];
  pscApiKey: string | null;
  mockAllowed: boolean;
  pscFetch?: typeof fetch;
}

export interface Nom151Deps {
  client: Nom151Client;
  now?: () => Date;
  sha256?: (bytes: Uint8Array) => Promise<string>;
}

export function matchNom151Route(
  method: string,
  pathOrUrl: string,
): { documentId: string | null } | null {
  if (method.toUpperCase() !== "POST") return null;
  const pathname =
    pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")
      ? new URL(pathOrUrl).pathname
      : pathOrUrl.split("?")[0].split("#")[0];
  const segments = pathname.split("/").filter((segment) => segment.length > 0);
  if (segments.at(-1) !== "sign-nom151") return null;
  const index = segments.lastIndexOf("reports");
  if (index < 0 || index + 3 !== segments.length) return null;
  const candidate = segments[index + 1];
  return { documentId: isUuid(candidate) ? candidate : null };
}

function json(
  request: Request,
  config: Nom151Config,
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

function sha256OfString(value: string): Promise<string> {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)).then((
    digest,
  ) =>
    Array.from(new Uint8Array(digest)).map((byte) =>
      byte.toString(16).padStart(2, "0")
    ).join("")
  );
}

async function defaultSha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    bytes as unknown as BufferSource,
  );
  return Array.from(new Uint8Array(digest)).map((byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

/** Adaptador mock determinista (solo Deno tests / sandbox): sin red externa. */
export function buildMockStamp(hash: string, now: Date): Nom151Stamp {
  const stampedAt = now.toISOString();
  const folio = `NOM151-MOCK-${hash.slice(0, 12)}-${now.getTime()}`;
  const constanciaXml =
    `<ConstanciaNOM151 folio="${folio}" hash="${hash}" stampedAt="${stampedAt}" proveedor="mock"/>`;
  return {
    provider: "mock",
    folio,
    stampedAt,
    token: btoa(`mock-rfc3161:${hash}:${stampedAt}`),
    constanciaXml,
  };
}

async function stampWithPsc(
  config: Nom151Config,
  args: { provider: string; hash: string; document: Nom151Document },
): Promise<Nom151Stamp> {
  if (config.pscBaseUrl === null) {
    throw new ApiError("EXT_PSC", "PSC no configurado.");
  }
  let url: URL;
  try {
    url = new URL(`${config.pscBaseUrl.replace(/\/+$/, "")}/stamp`);
  } catch {
    throw new ApiError("EXT_PSC", "URL de PSC inválida.");
  }
  if (
    url.protocol !== "https:" || !config.pscAllowedHosts.includes(url.hostname)
  ) {
    throw new ApiError("EXT_PSC", "Endpoint de PSC fuera de la allowlist.");
  }
  let response: Response;
  try {
    response = await (config.pscFetch ?? fetch)(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(config.pscApiKey
          ? { authorization: `Bearer ${config.pscApiKey}` }
          : {}),
      },
      body: JSON.stringify({
        hash: args.hash,
        document_id: args.document.id,
        provider: args.provider,
        format: "xml+rfc3161",
      }),
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
  } catch {
    throw new ApiError("EXT_PSC", "El PSC no respondió.");
  }
  if (!response.ok) {
    throw new ApiError("EXT_PSC", "El PSC rechazó la solicitud.");
  }
  let payload: Record<string, unknown>;
  try {
    payload = await response.json() as Record<string, unknown>;
  } catch {
    throw new ApiError("EXT_PSC", "Respuesta inválida del PSC.");
  }
  const folio = payload.folio;
  const stampedAt = payload.stamped_at;
  const token = payload.token;
  const constanciaXml = payload.constancia_xml;
  if (
    typeof folio !== "string" || folio.length === 0 ||
    typeof stampedAt !== "string" || Number.isNaN(Date.parse(stampedAt)) ||
    typeof token !== "string" || typeof constanciaXml !== "string" ||
    constanciaXml.length === 0 || payload.constancia_valid !== true
  ) {
    throw new ApiError(
      "EXT_PSC",
      "Constancia del PSC incompleta o no verificada.",
    );
  }
  return { provider: args.provider, folio, stampedAt, token, constanciaXml };
}

export function createNom151Handler(
  config: Nom151Config,
  deps: Nom151Deps,
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const preflight = handlePreflight(request, config.cors);
    if (preflight !== null) return preflight;
    let releaseTarget: { userId: string; key: string } | null = null;
    try {
      const route = matchNom151Route(request.method, request.url);
      if (route === null || route.documentId === null) {
        return json(request, config, {
          error: { code: "NOT_FOUND", message: "Ruta no disponible." },
        }, 404);
      }
      if (!config.enabled) {
        throw new ApiError(
          "FEATURE_DISABLED",
          "Firma NOM-151 pendiente de activación institucional.",
        );
      }
      const context = await authenticate(request, config.auth);
      if (!(await deps.client.verifyProfile(context))) {
        throw new ApiError("AUTH_INVALID");
      }
      const document = await deps.client.fetchDocument(route.documentId);
      if (
        document === null || document.organizationId !== context.organizationId
      ) {
        throw new ApiError("FORBIDDEN_NOT_MEMBER", undefined, {
          document_id: route.documentId,
        });
      }
      await guardEndpoint(context, NOM151_ENDPOINT, {
        document_id: document.id,
      }, {
        resolveRole: deps.client.resolveRole,
        resolveDiagnosticId: () => Promise.resolve(document.diagnosticId),
      });
      if (document.docType !== "reporte" || document.diagnosticId === null) {
        throw new ApiError(
          "VALIDATION_NOM151",
          "Solo el reporte de un diagnóstico puede sellarse.",
          {
            document_id: document.id,
          },
        );
      }
      void await readJsonObject(request);
      const provider = config.provider;
      if (!(ALLOWED_PROVIDERS as readonly string[]).includes(provider)) {
        throw new ApiError("VALIDATION_NOM151", "Proveedor PSC inválido.", {
          provider,
        });
      }
      if (provider === "mock" && !config.mockAllowed) {
        throw new ApiError(
          "FEATURE_DISABLED",
          "Proveedor mock no habilitado en este entorno.",
        );
      }
      const idempotencyKey = request.headers.get("idempotency-key");
      if (idempotencyKey !== null && !isUuid(idempotencyKey)) {
        throw new ApiError(
          "VALIDATION_IDEMPOTENCY_KEY",
          "Idempotency-Key debe ser UUID.",
        );
      }

      const requestHash = await sha256OfString(JSON.stringify({
        endpoint: NOM151_ENDPOINT,
        document_id: document.id,
        provider,
        hash: document.sha256,
      }));
      if (idempotencyKey !== null && deps.client.reserveIdempotency) {
        const reservation = await deps.client.reserveIdempotency(
          context.userId,
          idempotencyKey,
          requestHash,
        );
        if (reservation.status === "replay") {
          const body = reservation.body as Record<string, unknown>;
          const data = (body.data ?? {}) as Record<string, unknown>;
          return json(request, config, {
            document_id: data.document_id ?? body.document_id ?? document.id,
            signature_id: data.signature_id,
            folio: data.folio,
            provider: data.provider,
            stamped_at: data.stamped_at,
            constancia: {
              sha256: data.constancia_sha256,
              document_id: data.document_id ?? document.id,
            },
            replayed: true,
          });
        }
        if (reservation.status !== "reserved") {
          throw new ApiError(
            "CONFLICT_STATE",
            reservation.status === "in_progress"
              ? "Solicitud de firma en curso."
              : "Idempotency-Key reutilizada con otro payload.",
          );
        }
        releaseTarget = { userId: context.userId, key: idempotencyKey };
      }

      const objectBytes = await deps.client.downloadObject(document.r2Key);
      if (objectBytes === null) {
        throw new ApiError("VALIDATION_FILE", "El reporte no existe en R2.");
      }
      const actualHash = await (deps.sha256 ?? defaultSha256)(objectBytes);
      if (actualHash !== document.sha256) {
        throw new ApiError(
          "VALIDATION_FILE",
          "El hash del reporte no coincide con el registrado.",
        );
      }

      const stamp = provider === "mock"
        ? buildMockStamp(actualHash, deps.now?.() ?? new Date())
        : await stampWithPsc(config, { provider, hash: actualHash, document });
      const constanciaBytes = new TextEncoder().encode(stamp.constanciaXml);
      const constanciaSha = await (deps.sha256 ?? defaultSha256)(
        constanciaBytes,
      );
      const constanciaKey =
        `org/${document.organizationId}/diag/${document.diagnosticId}/nom151/${document.id}-${crypto.randomUUID()}.xml`;
      await deps.client.uploadConstancia(constanciaKey, constanciaBytes);
      let result: RpcResult;
      try {
        result = await deps.client.register({
          p_user_id: context.userId,
          p_document_id: document.id,
          p_provider: stamp.provider,
          p_folio: stamp.folio,
          p_constancia_r2_key: constanciaKey,
          p_constancia_sha256: constanciaSha,
          p_stamped_at: stamp.stampedAt,
          p_token: await sha256OfString(stamp.token),
          p_idempotency_key: idempotencyKey,
          p_request_hash: requestHash,
        });
      } catch (failure) {
        await deps.client.deleteConstancia?.(constanciaKey).catch(() =>
          undefined
        );
        throw failure;
      }
      if (result.ok !== true) {
        await deps.client.deleteConstancia?.(constanciaKey).catch(() =>
          undefined
        );
        throw new ApiError(
          typeof result.code === "string" ? result.code : "INTERNAL_ERROR",
          typeof result.message === "string" ? result.message : undefined,
          result.details ?? {},
        );
      }
      const data = (result.data ?? {}) as Record<string, unknown>;
      return json(request, config, {
        document_id: document.id,
        signature_id: data.signature_id,
        folio: stamp.folio,
        provider: stamp.provider,
        stamped_at: stamp.stampedAt,
        constancia: { sha256: constanciaSha, document_id: document.id },
        replayed: result.replayed === true,
      });
    } catch (error) {
      if (releaseTarget !== null) {
        await deps.client.releaseIdempotency?.(
          releaseTarget.userId,
          releaseTarget.key,
        ).catch(() => undefined);
      }
      return errorResponse(error, {
        headers: buildCorsHeaders(request, config.cors),
      });
    }
  };
}
