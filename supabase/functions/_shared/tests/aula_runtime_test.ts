/** F2-03 — verificación HMAC real de EF-11 (canonicalización compartida). */
import { assertEquals } from "./asserts.ts";
import { createSupabaseAulaClient } from "../aula_runtime.ts";

const ENV = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-key-sintetica",
  BADGE_SIGNING_KEY: "badge-key-sintetica-de-32-o-mas-caracteres",
  BADGE_SIGNING_KID: "k1",
};

async function hmac(secret: string, message: string): Promise<string> {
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

const FOLIO = "HIDRIA-MDOHI-2026-abcdef123456";
const SUBJECT = "urn:hidria:subject:abc";
const ACHIEVEMENT = "urn:hidria:achievement:taller-md-ohi";
const EVIDENCE = "urn:hidria:evidence:def";
const VALID_FROM = "2026-12-05T18:00:00+00:00";

async function badge(proofValue: string): Promise<Record<string, unknown>> {
  await Promise.resolve();
  return {
    id: `urn:hidria:credential:${FOLIO}`,
    validFrom: VALID_FROM,
    credentialSubject: { id: SUBJECT, achievement: { id: ACHIEVEMENT } },
    evidence: [{ id: EVIDENCE }],
    proof: { proofValue, cryptosuite: "hmac-sha256" },
  };
}

Deno.test("aula runtime: verifyBadge acepta HMAC canónico y rechaza manipulación", async () => {
  const client = createSupabaseAulaClient(ENV);
  const canonical = [FOLIO, SUBJECT, ACHIEVEMENT, EVIDENCE, VALID_FROM].join(
    "|",
  );
  const proof = await hmac(ENV.BADGE_SIGNING_KEY, canonical);
  assertEquals(await client.verifyBadge({ jsonLd: await badge(proof) }), true);
  const tampered = await badge(proof);
  (tampered.credentialSubject as Record<string, unknown>).id =
    "urn:hidria:subject:otro";
  assertEquals(await client.verifyBadge({ jsonLd: tampered }), false);
  assertEquals(
    await client.verifyBadge({ jsonLd: await badge("0".repeat(64)) }),
    false,
  );
});

Deno.test("aula runtime: submit inyecta key/kid de firma a la RPC", async () => {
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
  }) as typeof fetch;
  const client = createSupabaseAulaClient(ENV, fakeFetch);
  await client.submit({ p_user_id: "u", p_session_id: "s", p_answers: [] });
  assertEquals(captured.p_badge_key, ENV.BADGE_SIGNING_KEY);
  assertEquals(captured.p_badge_kid, "k1");
});
