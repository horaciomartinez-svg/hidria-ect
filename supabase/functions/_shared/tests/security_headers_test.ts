/**
 * P2-01/B1 — cabeceras de seguridad en respuestas EF (éxito/error/preflight) y CORS.
 * Sin red.
 */

import { assert, assertEquals } from "./asserts.ts";
import {
  buildCorsHeaders,
  buildSecurityHeaders,
  handlePreflight,
  parseAllowedOrigins,
} from "../cors.ts";

const CORS = { allowedOrigins: parseAllowedOrigins("https://app.example") };

function request(origin: string | null, method = "POST"): Request {
  const headers = new Headers();
  if (origin !== null) headers.set("origin", origin);
  return new Request("https://ef.example/functions/v1/test", {
    method,
    headers,
  });
}

Deno.test("headers: toda respuesta EF incluye seguridad y no-store", () => {
  const headers = buildSecurityHeaders(request(null));
  assertEquals(headers.get("cache-control"), "no-store");
  assertEquals(headers.get("x-content-type-options"), "nosniff");
  assertEquals(headers.get("referrer-policy"), "no-referrer");
  assertEquals(headers.get("x-frame-options"), "DENY");
  assertEquals(headers.get("cross-origin-resource-policy"), "same-origin");
  assert(
    headers.get("content-security-policy")?.includes("default-src 'none'"),
  );
  assert(headers.get("permissions-policy")?.includes("camera=()"));
  assertEquals(
    headers.get("strict-transport-security"),
    "max-age=31536000; includeSubDomains",
  );
});

Deno.test("headers: HSTS solo en TLS", () => {
  const https = buildSecurityHeaders(request(null));
  assertEquals(
    https.get("strict-transport-security"),
    "max-age=31536000; includeSubDomains",
  );
  const http = buildSecurityHeaders(
    new Request("http://ef.example/functions/v1/test", { method: "POST" }),
  );
  assertEquals(http.get("strict-transport-security"), null);
});

Deno.test("CORS: origen permitido recibe ACAO y Vary; denegado no recibe ACAO", () => {
  const allowed = buildCorsHeaders(request("https://app.example"), CORS);
  assertEquals(
    allowed.get("access-control-allow-origin"),
    "https://app.example",
  );
  assertEquals(allowed.get("vary"), "Origin");
  assertEquals(
    allowed.get("access-control-allow-methods"),
    "POST, OPTIONS",
  );
  assertEquals(allowed.get("cache-control"), "no-store");

  const denied = buildCorsHeaders(request("https://evil.example"), CORS);
  assertEquals(denied.get("access-control-allow-origin"), null);
  assertEquals(denied.get("vary"), "Origin");
  assertEquals(denied.get("x-content-type-options"), "nosniff");
});

Deno.test("preflight OPTIONS ⇒ 204 con cabeceras (sin body)", () => {
  const response = handlePreflight(
    request("https://app.example", "OPTIONS"),
    CORS,
  );
  assert(response !== null);
  assertEquals(response?.status, 204);
  assertEquals(
    response?.headers.get("access-control-allow-origin"),
    "https://app.example",
  );
  assertEquals(response?.headers.get("cache-control"), "no-store");
});

Deno.test("preflight sin origen o método no OPTIONS ⇒ null/denegado", () => {
  const noOrigin = handlePreflight(request(null, "OPTIONS"), CORS);
  assertEquals(noOrigin?.status, 204);
  assertEquals(noOrigin?.headers.get("access-control-allow-origin"), null);
  const denied = handlePreflight(
    request("https://evil.example", "OPTIONS"),
    CORS,
  );
  assertEquals(denied?.status, 204);
  assertEquals(denied?.headers.get("access-control-allow-origin"), null);
});
