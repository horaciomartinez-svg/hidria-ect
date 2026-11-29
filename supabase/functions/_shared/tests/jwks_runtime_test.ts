import { assert, assertEquals } from "./asserts.ts";
import { authenticate, base64UrlEncode } from "../auth.ts";
import { createEfRuntimeConfig } from "../ef_runtime.ts";
import { createRuntimeDocumentsConfig } from "../documents_runtime.ts";

const ENV = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-sintetico",
  R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  R2_ACCESS_KEY_ID: "AKIDTEST",
  R2_SECRET_ACCESS_KEY: "secret-test",
  R2_BUCKET_DOCS: "hidria-docs",
};

Deno.test("SEC-PR99-02: EF runtime sin SUPABASE_JWT_SECRET configura JWKS y no lanza", () => {
  const config = createEfRuntimeConfig(ENV);
  assert(config.auth.verify !== undefined);
  assert(config.auth.jwtSecret === undefined);
});

Deno.test("SEC-PR99-02: documents runtime sin secreto HMAC configura JWKS y no lanza", () => {
  const config = createRuntimeDocumentsConfig(ENV);
  assert(config.auth.verify !== undefined);
  assert(config.auth.jwtSecret === undefined);
});

async function esRuntimeFixture(): Promise<{ token: string; jwks: unknown }> {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey) as Record<
    string,
    unknown
  >;
  jwk.kid = "kid-runtime";
  jwk.use = "sig";
  jwk.alg = "ES256";
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(new TextEncoder().encode(JSON.stringify({
    alg: "ES256",
    typ: "JWT",
    kid: "kid-runtime",
  })));
  const payload = base64UrlEncode(new TextEncoder().encode(JSON.stringify({
    sub: "a1000000-0000-4000-8000-000000000002",
    role: "authenticated",
    aud: "authenticated",
    iss: "https://test.supabase.co/auth/v1",
    organization_id: "00000000-0000-4000-8000-000000000001",
    global_role: "equipo",
    iat: now,
    nbf: now,
    exp: now + 300,
  })));
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    pair.privateKey,
    new TextEncoder().encode(`${header}.${payload}`),
  );
  return {
    token: `${header}.${payload}.${base64UrlEncode(new Uint8Array(signature))}`,
    jwks: { keys: [jwk] },
  };
}

Deno.test("SEC-PR99-02: runtime sin secreto verifica token ES256 con JWKS (no 500)", async () => {
  const { token, jwks } = await esRuntimeFixture();
  const fetchImpl = (() =>
    Promise.resolve(
      new Response(JSON.stringify(jwks), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    )) as typeof fetch;
  const config = createEfRuntimeConfig(ENV, fetchImpl);
  const context = await authenticate(
    new Request("https://test.supabase.co/functions/v1/x", {
      headers: { authorization: `Bearer ${token}` },
    }),
    config.auth,
  );
  assertEquals(context.userId, "a1000000-0000-4000-8000-000000000002");
});
