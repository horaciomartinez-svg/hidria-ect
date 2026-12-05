import { createEfRuntimeConfig } from "./ef_runtime.ts";
import { ApiError } from "./errors.ts";
import type { AulaClient, AulaConfig, AulaDeps } from "./aula_actions.ts";

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)),
  );
  return Array.from(digest).map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export interface AulaRuntime {
  readonly config: AulaConfig;
  readonly deps: AulaDeps;
}

function requireEnv(
  env: Record<string, string | undefined>,
  name: string,
): string {
  const value = env[name];
  if (value === undefined || value.length === 0) {
    throw new ApiError(
      "INTERNAL_ERROR",
      "Configuración de la función incompleta.",
    );
  }
  return value;
}

export function createSupabaseAulaClient(
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch = fetch,
): AulaClient {
  const supabaseUrl = requireEnv(env, "SUPABASE_URL").replace(/\/+$/, "");
  const serviceKey = requireEnv(env, "SUPABASE_SERVICE_ROLE_KEY");
  const badgeKey = requireEnv(env, "BADGE_SIGNING_KEY");
  const badgeKid = env.BADGE_SIGNING_KID?.trim() || "k1";
  const headers = {
    apikey: serviceKey,
    authorization: `Bearer ${serviceKey}`,
    "content-type": "application/json",
  } as Record<string, string>;

  async function requestJson(url: string, init: RequestInit): Promise<unknown> {
    let response: Response;
    try {
      response = await fetchImpl(url, init);
    } catch {
      throw new ApiError(
        "INTERNAL_ERROR",
        "No se pudo consultar la base de datos.",
      );
    }
    if (!response.ok) {
      throw new ApiError(
        "INTERNAL_ERROR",
        "No se pudo consultar la base de datos.",
      );
    }
    try {
      return await response.json();
    } catch {
      throw new ApiError(
        "INTERNAL_ERROR",
        "Respuesta inválida de la base de datos.",
      );
    }
  }

  return {
    verifyProfile: async (context) => {
      const query = `user_id=eq.${encodeURIComponent(context.userId)}` +
        `&select=user_id,organization_id&limit=1`;
      const payload = await requestJson(
        `${supabaseUrl}/rest/v1/profiles?${query}`,
        {
          method: "GET",
          headers,
        },
      );
      if (!Array.isArray(payload) || payload.length === 0) return false;
      const row = payload[0] as Record<string, unknown>;
      return row.user_id === context.userId &&
        row.organization_id === context.organizationId;
    },
    fetchBank: async () => {
      const query = "select=id,pregunta,opciones&order=id.asc";
      const payload = await requestJson(
        `${supabaseUrl}/rest/v1/quiz_questions?${query}`,
        {
          method: "GET",
          headers,
        },
      );
      if (!Array.isArray(payload)) {
        throw new ApiError("INTERNAL_ERROR", "Banco de preguntas inválido.");
      }
      const bank = payload.flatMap((row) => {
        if (typeof row !== "object" || row === null) return [];
        const record = row as Record<string, unknown>;
        if (
          !Number.isInteger(record.id) || typeof record.pregunta !== "string" ||
          !Array.isArray(record.opciones)
        ) return [];
        const opciones = record.opciones.filter((item): item is string =>
          typeof item === "string"
        );
        if (opciones.length < 2) return [];
        return [{
          id: record.id as number,
          pregunta: record.pregunta,
          opciones,
        }];
      });
      return bank;
    },
    createSession: async (args) => {
      const body = {
        user_id: args.userId,
        seed: args.seed,
        question_ids: args.questionIds,
        option_orders: args.optionOrders,
        expires_at: args.expiresAt,
      };
      const payload = await requestJson(
        `${supabaseUrl}/rest/v1/quiz_sessions`,
        {
          method: "POST",
          headers: { ...headers, Prefer: "return=representation" },
          body: JSON.stringify(body),
        },
      );
      if (!Array.isArray(payload) || payload.length === 0) {
        throw new ApiError(
          "INTERNAL_ERROR",
          "No se pudo crear la sesión de examen.",
        );
      }
      const row = payload[0] as Record<string, unknown>;
      if (typeof row.id !== "string" || typeof row.expires_at !== "string") {
        throw new ApiError("INTERNAL_ERROR", "Sesión de examen inválida.");
      }
      return { id: row.id, expiresAt: row.expires_at };
    },
    submit: async (args) => {
      const payload = await requestJson(
        `${supabaseUrl}/rest/v1/rpc/fn_submit_quiz`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            ...args,
            p_badge_key: badgeKey,
            p_badge_kid: badgeKid,
          }),
        },
      );
      if (typeof payload !== "object" || payload === null) {
        throw new ApiError(
          "INTERNAL_ERROR",
          "Respuesta inválida de calificación.",
        );
      }
      return payload as never;
    },
    verifyBadge: async (badge: { jsonLd: Record<string, unknown> }) => {
      const proof = badge.jsonLd.proof;
      if (typeof proof !== "object" || proof === null) return false;
      const proofRecord = proof as Record<string, unknown>;
      const proofValue = proofRecord.proofValue;
      if (typeof proofValue !== "string") return false;
      const subject = badge.jsonLd.credentialSubject as
        | Record<string, unknown>
        | undefined;
      const achievement = subject?.achievement as
        | Record<string, unknown>
        | undefined;
      const evidence = Array.isArray(badge.jsonLd.evidence)
        ? badge.jsonLd.evidence[0] as Record<string, unknown> | undefined
        : undefined;
      const credentialId = badge.jsonLd.id;
      const folio = typeof credentialId === "string"
        ? credentialId.replace(/^urn:hidria:credential:/, "")
        : "";
      const validFrom = badge.jsonLd.validFrom;
      if (
        !subject || typeof subject.id !== "string" ||
        !achievement || typeof achievement.id !== "string" ||
        !evidence || typeof evidence.id !== "string" ||
        typeof validFrom !== "string"
      ) return false;
      const canonical = [
        folio,
        subject.id,
        achievement.id,
        evidence.id,
        validFrom,
      ].join("|");
      const expected = await hmacSha256Hex(badgeKey, canonical);
      if (expected.length !== proofValue.length) return false;
      let diff = 0;
      for (let i = 0; i < expected.length; i += 1) {
        diff |= expected.charCodeAt(i) ^ proofValue.charCodeAt(i);
      }
      return diff === 0;
    },
    fetchBadgeByFolio: async (folio) => {
      const query = `folio=eq.${encodeURIComponent(folio)}` +
        `&select=id,folio,json_ld,sha256,issued_at,revoked_at&limit=1`;
      const payload = await requestJson(
        `${supabaseUrl}/rest/v1/open_badges?${query}`,
        {
          method: "GET",
          headers,
        },
      );
      if (!Array.isArray(payload) || payload.length === 0) return null;
      const row = payload[0] as Record<string, unknown>;
      if (
        typeof row.id !== "string" || typeof row.folio !== "string" ||
        typeof row.sha256 !== "string" || typeof row.json_ld !== "object" ||
        row.json_ld === null
      ) return null;
      return {
        id: row.id,
        folio: row.folio,
        jsonLd: row.json_ld as Record<string, unknown>,
        sha256: row.sha256,
        issuedAt: typeof row.issued_at === "string" ? row.issued_at : "",
        revokedAt: typeof row.revoked_at === "string" ? row.revoked_at : null,
      };
    },
  };
}

export function createAulaRuntime(
  env: Record<string, string | undefined> = Deno.env.toObject(),
  fetchImpl: typeof fetch = fetch,
): AulaRuntime {
  const ef = createEfRuntimeConfig(env, fetchImpl);
  return {
    config: { auth: ef.auth, cors: ef.cors },
    deps: { client: createSupabaseAulaClient(env, fetchImpl) },
  };
}
