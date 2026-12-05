import { createEfRuntimeConfig } from "./ef_runtime.ts";
import { ApiError } from "./errors.ts";
import type { AulaClient, AulaConfig, AulaDeps } from "./aula_actions.ts";

function canonicalJson(value: unknown): string {
  if (
    value === null || typeof value === "boolean" || typeof value === "number" ||
    typeof value === "string"
  ) {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${
      keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
        .join(",")
    }}`;
  }
  return "null";
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value.replace(/\s+/g, ""));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(
    /=+$/,
    "",
  );
}

async function sha256Hex(value: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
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
  const badgePrivateKey = requireEnv(env, "BADGE_SIGNING_PRIVATE_KEY");
  const badgePublicKey = requireEnv(env, "BADGE_SIGNING_PUBLIC_KEY");
  const badgeKid = env.BADGE_SIGNING_KID?.trim() || "k1";
  const badgeIssuer = env.BADGE_ISSUER?.trim() ||
    "https://hidria-staging.pages.dev/issuer";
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
    verifyBadge: async (
      badge: { jsonLd: Record<string, unknown>; sha256?: string },
    ) => {
      const proof = badge.jsonLd.proof;
      if (typeof proof !== "object" || proof === null) return false;
      const proofRecord = proof as Record<string, unknown>;
      const proofValue = proofRecord.proofValue;
      if (typeof proofValue !== "string") return false;
      const unsigned = { ...badge.jsonLd };
      delete unsigned.proof;
      const canonical = canonicalJson(unsigned);
      const publicKey = await crypto.subtle.importKey(
        "spki",
        base64ToBytes(badgePublicKey) as unknown as BufferSource,
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["verify"],
      );
      const signature = base64ToBytes(
        proofValue.replace(/-/g, "+").replace(/_/g, "/"),
      );
      const valid = await crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        publicKey,
        signature as unknown as BufferSource,
        new TextEncoder().encode(canonical),
      );
      if (!valid) return false;
      if (badge.sha256) {
        const expected = await sha256Hex(canonicalJson(badge.jsonLd));
        if (expected !== badge.sha256) return false;
      }
      return true;
    },
    signBadge: async (jsonLd: Record<string, unknown>) => {
      const unsigned = { ...jsonLd };
      delete unsigned.proof;
      const privateKey = await crypto.subtle.importKey(
        "pkcs8",
        base64ToBytes(badgePrivateKey) as unknown as BufferSource,
        { name: "ECDSA", namedCurve: "P-256" },
        false,
        ["sign"],
      );
      const signature = new Uint8Array(
        await crypto.subtle.sign(
          { name: "ECDSA", hash: "SHA-256" },
          privateKey,
          new TextEncoder().encode(canonicalJson(unsigned)),
        ),
      );
      const signed = {
        ...unsigned,
        proof: {
          type: "DataIntegrityProof",
          cryptosuite: "ecdsa-jcs-2019",
          created: new Date().toISOString(),
          proofPurpose: "assertionMethod",
          verificationMethod: `${badgeIssuer}/quiz/issuer/jwks#${badgeKid}`,
          proofValue: bytesToBase64Url(signature),
        },
      };
      const digest = await sha256Hex(canonicalJson(signed));
      return { jsonLd: signed, sha256: digest };
    },
    saveBadge: async (
      badgeId: string,
      userId: string,
      jsonLd: Record<string, unknown>,
      sha256: string,
      kid: string,
    ) => {
      const payload = await requestJson(
        `${supabaseUrl}/rest/v1/rpc/fn_set_badge_signature`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            p_badge_id: badgeId,
            p_user_id: userId,
            p_json_ld: jsonLd,
            p_sha256: sha256,
            p_kid: kid,
          }),
        },
      );
      if (typeof payload !== "object" || payload === null) {
        throw new ApiError(
          "INTERNAL_ERROR",
          "No se pudo persistir la firma de la insignia.",
        );
      }
      const result = payload as Record<string, unknown>;
      if (result.ok !== true) {
        throw new ApiError(
          "INTERNAL_ERROR",
          "No se pudo persistir la firma de la insignia.",
        );
      }
    },
    deleteUnsignedBadge: async (badgeId: string, userId: string) => {
      const payload = await requestJson(
        `${supabaseUrl}/rest/v1/rpc/fn_delete_unsigned_badge`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ p_badge_id: badgeId, p_user_id: userId }),
        },
      );
      const result = payload as Record<string, unknown>;
      if (result.ok !== true) {
        throw new ApiError(
          "INTERNAL_ERROR",
          "No se pudo compensar la insignia.",
        );
      }
    },
    issuerJwks: async () => {
      const key = await crypto.subtle.importKey(
        "spki",
        base64ToBytes(badgePublicKey) as unknown as BufferSource,
        { name: "ECDSA", namedCurve: "P-256" },
        true,
        ["verify"],
      );
      const jwk = await crypto.subtle.exportKey("jwk", key);
      return { keys: [{ ...jwk, kid: badgeKid, use: "sig", alg: "ES256" }] };
    },
    fetchBadgeByFolio: async (folio) => {
      const query = `folio=eq.${encodeURIComponent(folio)}` +
        `&select=id,folio,json_ld,sha256,issued_at,signed_at,revoked_at&limit=1`;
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
        signedAt: typeof row.signed_at === "string" ? row.signed_at : null,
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
    deps: {
      client: createSupabaseAulaClient(env, fetchImpl),
      kid: env.BADGE_SIGNING_KID?.trim() || "k1",
    },
  };
}
