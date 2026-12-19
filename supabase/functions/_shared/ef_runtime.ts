/**
 * HIDRIA — wiring de runtime compartido por EF-01/EF-12 (F1-04).
 *
 * Lee `Deno.env` una sola vez por invocación fría y construye:
 * - `auth`: emisor esperado (`/auth/v1`) + JWKS (ES256/RS256; sin secreto obligatorio).
 * - `cors`: allowlist `CORS_ALLOWED_ORIGINS`.
 * - `realtime`: URL/servicio para el broadcast post-commit.
 * - `client`: cliente `service_role` (PostgREST/RPC) de `_shared/db.ts`.
 *
 * Es inyectable (`env`, `fetchImpl`) para pruebas sin Supabase.
 */

import { type AuthenticateOptions, verifyJwtWithJwks } from "./auth.ts";
import { type CorsConfig, parseAllowedOrigins } from "./cors.ts";
import {
  createServiceClient,
  type RuntimeEnv,
  type ServiceClient,
} from "./db.ts";
import { ApiError } from "./errors.ts";
import type { RealtimeConfig } from "./realtime.ts";

export interface EfRuntimeConfig {
  readonly auth: AuthenticateOptions;
  readonly cors: CorsConfig;
  readonly realtime: RealtimeConfig;
}

export interface EfRuntime {
  readonly config: EfRuntimeConfig;
  readonly client: ServiceClient;
}

function trimTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, "");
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

/** Configuración de EF-01/EF-12 a partir del entorno. Falla cerrado si falta algo. */
export function createEfRuntimeConfig(
  env: RuntimeEnv,
  fetchImpl: typeof fetch = fetch,
): EfRuntimeConfig {
  const supabaseUrl = trimTrailingSlashes(requireEnv(env, "SUPABASE_URL"));
  const serviceKey = requireEnv(env, "SUPABASE_SERVICE_ROLE_KEY");
  // SEC-PR99-01/02: en producción (SUPABASE_URL https) el auth es JWKS-only.
  // Seam local explícito: Supabase local sirve HTTP; solo con SUPABASE_URL http
  // y HIDRIA_LOCAL_HS256_JWT_SECRET (nunca en remoto) se acepta HS256 con el
  // JWT_SECRET efímero local para poder validar las EF en el runner.
  const localHs256 = supabaseUrl.startsWith("http://")
    ? env.HIDRIA_LOCAL_HS256_JWT_SECRET?.trim()
    : undefined;
  return {
    auth: {
      expectedIssuer: `${supabaseUrl}/auth/v1`,
      ...(localHs256
        ? { jwtSecret: localHs256 }
        : {
          verify: (token) =>
            verifyJwtWithJwks(
              token,
              `${supabaseUrl}/auth/v1/.well-known/jwks.json`,
              fetchImpl,
              { expectedOrigin: supabaseUrl },
            ),
        }),
    },
    cors: {
      allowedOrigins: parseAllowedOrigins(env.CORS_ALLOWED_ORIGINS),
    },
    realtime: {
      supabaseUrl,
      serviceRoleKey: serviceKey,
    },
  };
}

/** Runtime completo (config + cliente de servicio). */
export function createEfRuntime(
  env: RuntimeEnv = Deno.env.toObject(),
  fetchImpl: typeof fetch = fetch,
): EfRuntime {
  return {
    config: createEfRuntimeConfig(env, fetchImpl),
    client: createServiceClient(env, fetchImpl),
  };
}
