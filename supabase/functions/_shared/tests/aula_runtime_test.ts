/** F2-03 — verificación ES256 real de EF-11 y firma de insignia. */
import { assertEquals } from "./asserts.ts";
import { createSupabaseAulaClient } from "../aula_runtime.ts";

function bytesToBase64(bytes: ArrayBuffer): string {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function makeEnv(): Promise<Record<string, string>> {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  ) as CryptoKeyPair;
  const pkcs8 = await crypto.subtle.exportKey("pkcs8", pair.privateKey);
  const spki = await crypto.subtle.exportKey("spki", pair.publicKey);
  return {
    SUPABASE_URL: "https://test.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-key-sintetica",
    BADGE_SIGNING_PRIVATE_KEY: bytesToBase64(pkcs8),
    BADGE_SIGNING_PUBLIC_KEY: bytesToBase64(spki),
    BADGE_SIGNING_KID: "k1",
    BADGE_ISSUER: "https://issuer.example",
  };
}

const UNSIGNED = {
  id: "urn:hidria:credential:HIDRIA-MDOHI-2026-abcdef123456",
  validFrom: "2026-12-05T18:00:00+00:00",
  credentialSubject: {
    id: "urn:hidria:subject:abc",
    achievement: { id: "urn:hidria:achievement:taller-md-ohi" },
  },
  evidence: [{ id: "urn:hidria:evidence:def" }],
};

Deno.test("aula runtime: signBadge/verifyBadge ES256 real y tamper", async () => {
  const env = await makeEnv();
  const client = createSupabaseAulaClient(env);
  const signed = await client.signBadge(UNSIGNED);
  assertEquals(
    await client.verifyBadge({ jsonLd: signed.jsonLd, sha256: signed.sha256 }),
    true,
  );

  const tampered = structuredClone(signed.jsonLd);
  (tampered.credentialSubject as Record<string, unknown>).id =
    "urn:hidria:subject:otro";
  assertEquals(
    await client.verifyBadge({ jsonLd: tampered, sha256: signed.sha256 }),
    false,
  );
  assertEquals(
    await client.verifyBadge({ jsonLd: signed.jsonLd, sha256: "b".repeat(64) }),
    false,
  );
});

Deno.test("aula runtime: submit inyecta key/kid de firma a la RPC", async () => {
  const env = await makeEnv();
  let captured: Record<string, unknown> = {};
  const fakeFetch = (async (_url: string, init?: RequestInit) => {
    await Promise.resolve();
    captured = JSON.parse(String(init?.body ?? "{}")) as Record<
      string,
      unknown
    >;
    return new Response(JSON.stringify({ ok: true, data: {} }), {
      status: 200,
    });
  }) as unknown as typeof fetch;
  const client = createSupabaseAulaClient(env, fakeFetch);
  await client.submit({ p_user_id: "u", p_session_id: "s", p_answers: [] });
  assertEquals(captured.p_badge_key, env.BADGE_SIGNING_PRIVATE_KEY);
  assertEquals(captured.p_badge_kid, "k1");
});
