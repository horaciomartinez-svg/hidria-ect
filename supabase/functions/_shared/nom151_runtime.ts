import { createEfRuntime } from "./ef_runtime.ts";
import { ApiError } from "./errors.ts";
import type { Nom151Client, Nom151Config, Nom151Document } from "./nom151.ts";
import {
  buildReportsR2Config,
  deleteObject,
  downloadObject,
  MAX_REPORT_BYTES,
  putObject,
  type R2Config,
} from "./r2.ts";
import type { RpcResult } from "./db.ts";

export interface Nom151Runtime {
  config: Nom151Config;
  client: Nom151Client;
}

export function createNom151Runtime(
  env: Record<string, string | undefined> = Deno.env.toObject(),
  fetchImpl: typeof fetch = fetch,
): Nom151Runtime {
  const runtime = createEfRuntime(env, fetchImpl);
  const supabaseUrl = (env.SUPABASE_URL ?? "").replace(/\/+$/, "");
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const r2Reports: R2Config = buildReportsR2Config(env);
  const headers = {
    apikey: serviceKey,
    authorization: `Bearer ${serviceKey}`,
    "content-type": "application/json",
  };
  const fetchDocument = async (
    documentId: string,
  ): Promise<Nom151Document | null> => {
    const query = `id=eq.${encodeURIComponent(documentId)}` +
      `&select=id,organization_id,diagnostic_id,r2_key,sha256,mime,doc_type&limit=1`;
    const response = await fetchImpl(
      `${supabaseUrl}/rest/v1/documents?${query}`,
      {
        method: "GET",
        headers,
      },
    );
    if (!response.ok) {
      throw new ApiError(
        "INTERNAL_ERROR",
        "No se pudo consultar el documento.",
      );
    }
    const rows = await response.json() as Array<Record<string, unknown>>;
    const row = rows[0];
    if (
      !row || typeof row.id !== "string" ||
      typeof row.organization_id !== "string" ||
      typeof row.r2_key !== "string" || typeof row.sha256 !== "string" ||
      typeof row.mime !== "string" || typeof row.doc_type !== "string"
    ) return null;
    return {
      id: row.id,
      organizationId: row.organization_id,
      diagnosticId: typeof row.diagnostic_id === "string"
        ? row.diagnostic_id
        : null,
      r2Key: row.r2_key,
      sha256: row.sha256,
      mime: row.mime,
      docType: row.doc_type,
    };
  };
  const client: Nom151Client = {
    verifyProfile: (context) => runtime.client.verifyProfile(context),
    resolveRole: runtime.client.resolveRole,
    fetchDocument,
    downloadObject: async (key) => {
      const object = await downloadObject(
        r2Reports,
        key,
        MAX_REPORT_BYTES,
        fetchImpl,
      );
      return object?.bytes ?? null;
    },
    uploadConstancia: async (key, bytes) => {
      await putObject(r2Reports, key, bytes, "application/xml", fetchImpl);
    },
    deleteConstancia: async (key) => {
      await deleteObject(r2Reports, key, {
        organizationId: key.split("/")[1] ?? "",
        diagnosticId: key.split("/")[3] ?? "",
      }, fetchImpl);
    },
    reserveIdempotency: async (userId, key, requestHash) => {
      const result = await runtime.client.callRpc<
        { ok: boolean; status?: string; body?: unknown }
      >(
        "fn_reserve_nom151",
        { p_user_id: userId, p_key: key, p_request_hash: requestHash },
      );
      const status = typeof result.status === "string"
        ? result.status
        : "invalid";
      if (
        status === "replay" && result.body && typeof result.body === "object"
      ) {
        return {
          status: "replay",
          body: result.body as Record<string, unknown>,
        };
      }
      if (
        status === "reserved" || status === "conflict" ||
        status === "in_progress"
      ) {
        return { status };
      }
      return { status: "invalid" };
    },
    releaseIdempotency: async (userId, key) => {
      await fetchImpl(`${supabaseUrl}/rest/v1/rpc/fn_release_nom151`, {
        method: "POST",
        headers,
        body: JSON.stringify({ p_user_id: userId, p_key: key }),
      });
    },
    stamp: () =>
      Promise.reject(
        new ApiError(
          "INTERNAL_ERROR",
          "Adaptador PSC no configurado en runtime.",
        ),
      ),
    register: (args) =>
      runtime.client.callRpc<RpcResult>("fn_register_nom151", args),
  };
  const enabled = (env.NOM151_ENABLED ?? "false").toLowerCase() === "true";
  return {
    config: {
      auth: runtime.config.auth,
      cors: runtime.config.cors,
      enabled,
      provider: env.PSC_PROVIDER?.trim() || "psc",
      mockAllowed: (env.NOM151_ALLOW_MOCK ?? "false").toLowerCase() === "true",
      pscBaseUrl: env.PSC_BASE_URL?.trim() || null,
      pscAllowedHosts: (env.PSC_ALLOWED_HOSTS ?? "").split(",").map((host) =>
        host.trim()
      ).filter(Boolean),
      pscApiKey: env.PSC_API_KEY?.trim() || null,
    },
    client,
  };
}
