/**
 * F1-16 (PR #99) — pruebas del verificador JWKS ES256/RS256, cache y fail-closed.
 * Sin red: claves generadas en la prueba y `fetch` inyectado.
 */

import { assertEquals, assertRejects } from "./asserts.ts";
import {
  authenticate,
  base64UrlEncode,
  resetJwksCacheForTests,
  verifyJwtWithJwks as verifyJwtWithJwksRaw,
} from "../auth.ts";
import { ApiError } from "../errors.ts";

/** P2-01: `expectedOrigin` es obligatorio; las pruebas lo derivan de la URL salvo override. */
function verifyJwtWithJwks(
  token: string,
  url: string,
  fetchImpl: typeof fetch = fetch,
  options: Record<string, unknown> = {},
): ReturnType<typeof verifyJwtWithJwksRaw> {
  return verifyJwtWithJwksRaw(
    token,
    url,
    fetchImpl,
    {
      expectedOrigin: new URL(url).origin,
      ...options,
    } as Parameters<typeof verifyJwtWithJwksRaw>[3],
  );
}

const ISSUER = "https://test.supabase.co/auth/v1";
const AUD = "authenticated";
const USER_ID = "a1000000-0000-4000-8000-000000000002";

const encoder = new TextEncoder();

function claims(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const now = Math.floor(Date.now() / 1000);
  return {
    sub: USER_ID,
    role: "authenticated",
    aud: AUD,
    iss: ISSUER,
    organization_id: "00000000-0000-4000-8000-000000000001",
    global_role: "equipo",
    iat: now,
    nbf: now,
    exp: now + 300,
    ...overrides,
  };
}

function b64(value: Uint8Array): string {
  return base64UrlEncode(value);
}

async function esFixture(kid = "kid-es256"): Promise<{
  privateKey: CryptoKey;
  publicJwk: Record<string, unknown>;
}> {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const publicJwk = await crypto.subtle.exportKey(
    "jwk",
    pair.publicKey,
  ) as Record<string, unknown>;
  publicJwk.kid = kid;
  publicJwk.use = "sig";
  publicJwk.alg = "ES256";
  return {
    privateKey: pair.privateKey,
    publicJwk: publicJwk as Record<string, unknown>,
  };
}

async function rsFixture(kid = "kid-rs256"): Promise<{
  privateKey: CryptoKey;
  publicJwk: Record<string, unknown>;
}> {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const publicJwk = await crypto.subtle.exportKey(
    "jwk",
    pair.publicKey,
  ) as Record<string, unknown>;
  publicJwk.kid = kid;
  publicJwk.use = "sig";
  publicJwk.alg = "RS256";
  return {
    privateKey: pair.privateKey,
    publicJwk: publicJwk as Record<string, unknown>,
  };
}

async function signEs(
  payload: Record<string, unknown>,
  privateKey: CryptoKey,
  kid: string,
  header: Record<string, unknown> = {},
): Promise<string> {
  const h = b64(encoder.encode(JSON.stringify({
    alg: "ES256",
    typ: "JWT",
    kid,
    ...header,
  })));
  const p = b64(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    encoder.encode(`${h}.${p}`),
  );
  return `${h}.${p}.${b64(new Uint8Array(signature))}`;
}

async function signRs(
  payload: Record<string, unknown>,
  privateKey: CryptoKey,
  kid: string,
): Promise<string> {
  const h = b64(
    encoder.encode(JSON.stringify({ alg: "RS256", typ: "JWT", kid })),
  );
  const p = b64(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign(
    { name: "RSASSA-PKCS1-v1_5" },
    privateKey,
    encoder.encode(`${h}.${p}`),
  );
  return `${h}.${p}.${b64(new Uint8Array(signature))}`;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function expectAuthInvalid(fn: () => Promise<unknown>): Promise<void> {
  const error = await assertRejects(fn, ApiError);
  assertEquals((error as ApiError).code, "AUTH_INVALID");
  assertEquals((error as ApiError).status, 401);
}

Deno.test("JWKS: ES256 y RS256 válidos verifican firma", async () => {
  resetJwksCacheForTests();
  const es = await esFixture();
  const token = await signEs(claims(), es.privateKey, "kid-es256");
  const result = await verifyJwtWithJwks(
    token,
    "https://test.supabase.co/jwks-es.json",
    () => Promise.resolve(jsonResponse({ keys: [es.publicJwk] })),
  );
  assertEquals(result.sub, USER_ID);

  const rs = await rsFixture();
  const rsToken = await signRs(claims(), rs.privateKey, "kid-rs256");
  const rsResult = await verifyJwtWithJwks(
    rsToken,
    "https://test.supabase.co/jwks-rs.json",
    () => Promise.resolve(jsonResponse({ keys: [rs.publicJwk] })),
  );
  assertEquals(rsResult.sub, USER_ID);
});

Deno.test("JWKS: firma inválida, alg none/HS256 y kid ausente/desconocido ⇒ 401", async () => {
  resetJwksCacheForTests();
  const es = await esFixture();
  const other = await esFixture("kid-otro");
  const jwks = { keys: [es.publicJwk] };

  await expectAuthInvalid(async () => {
    const token = await signEs(claims(), other.privateKey, "kid-es256");
    await verifyJwtWithJwks(
      token,
      "https://test.supabase.co/jwks-invalid.json",
      () => Promise.resolve(jsonResponse(jwks)),
    );
  });

  for (const alg of ["none", "HS256"]) {
    let fetched = false;
    await expectAuthInvalid(async () => {
      const header = b64(
        encoder.encode(JSON.stringify({ alg, typ: "JWT", kid: "kid-es256" })),
      );
      const payload = b64(encoder.encode(JSON.stringify(claims())));
      await verifyJwtWithJwks(
        `${header}.${payload}.firma`,
        "https://test.supabase.co/jwks-alg.json",
        () => {
          fetched = true;
          return Promise.resolve(jsonResponse(jwks));
        },
      );
    });
    assertEquals(fetched, false);
  }

  await expectAuthInvalid(async () => {
    const token = await signEs(claims(), es.privateKey, "", {});
    await verifyJwtWithJwks(
      token,
      "https://test.supabase.co/jwks-nokid.json",
      () => Promise.resolve(jsonResponse(jwks)),
    );
  });

  await expectAuthInvalid(async () => {
    const token = await signEs(claims(), es.privateKey, "kid-desconocido");
    await verifyJwtWithJwks(
      token,
      "https://test.supabase.co/jwks-unknown.json",
      () => Promise.resolve(jsonResponse(jwks)),
    );
  });
});

Deno.test("JWKS: kty/use/alg incompatibles ⇒ 401", async () => {
  resetJwksCacheForTests();
  const es = await esFixture();
  const token = await signEs(claims(), es.privateKey, "kid-es256");
  const badKeys: Array<Record<string, unknown>> = [
    { ...es.publicJwk, kty: "RSA" },
    { ...es.publicJwk, use: "enc" },
    { ...es.publicJwk, alg: "RS256" },
  ];
  for (const [index, bad] of badKeys.entries()) {
    await expectAuthInvalid(() =>
      verifyJwtWithJwks(
        token,
        `https://test.supabase.co/jwks-bad-${index}.json`,
        () => Promise.resolve(jsonResponse({ keys: [bad] })),
      )
    );
  }
});

Deno.test("JWKS: HTTP/red/JSON inválido ⇒ 401 (no 500)", async () => {
  resetJwksCacheForTests();
  const es = await esFixture();
  const token = await signEs(claims(), es.privateKey, "kid-es256");
  const cases: Array<() => Promise<Response>> = [
    () => Promise.resolve(new Response("{}", { status: 503 })),
    () => Promise.reject(new Error("network")),
    () => Promise.resolve(new Response("no-json", { status: 200 })),
    () => Promise.resolve(jsonResponse({ keys: [] })),
  ];
  let index = 0;
  for (const fetcher of cases) {
    index += 1;
    await expectAuthInvalid(() =>
      verifyJwtWithJwks(
        token,
        `https://test.supabase.co/jwks-error-${index}.json`,
        fetcher,
      )
    );
  }
});

Deno.test("JWKS: redirect 302 no se sigue y ⇒ 401 (redirect:error)", async () => {
  resetJwksCacheForTests();
  const es = await esFixture();
  const token = await signEs(claims(), es.privateKey, "kid-es256");
  let redirectMode: RequestRedirect | undefined;
  const redirectingFetch =
    ((_url: string | URL | Request, init?: RequestInit) => {
      redirectMode = init?.redirect;
      return Promise.resolve(
        new Response(null, {
          status: 302,
          headers: { location: "https://127.0.0.1/jwks.json" },
        }),
      );
    }) as typeof fetch;
  await expectAuthInvalid(() =>
    verifyJwtWithJwks(
      token,
      "https://test.supabase.co/jwks-redirect.json",
      redirectingFetch,
    )
  );
  assertEquals(redirectMode, "error");
});

Deno.test("JWKS: cache TTL, single-flight y rotación por kid", async () => {
  resetJwksCacheForTests();
  const es = await esFixture();
  let calls = 0;
  const fetchJwks = () => {
    calls += 1;
    return Promise.resolve(jsonResponse({ keys: [es.publicJwk] }));
  };
  const token = await signEs(claims(), es.privateKey, "kid-es256");
  const url = "https://test.supabase.co/jwks-cache.json";
  await verifyJwtWithJwks(token, url, fetchJwks);
  await verifyJwtWithJwks(token, url, fetchJwks);
  assertEquals(calls, 1);

  // Single-flight: dos verificaciones concurrentes comparten un fetch.
  resetJwksCacheForTests();
  let slowCalls = 0;
  const slowFetch = () => {
    slowCalls += 1;
    return new Promise<Response>((resolve) => {
      setTimeout(() => resolve(jsonResponse({ keys: [es.publicJwk] })), 20);
    });
  };
  const urlSlow = "https://test.supabase.co/jwks-slow.json";
  await Promise.all([
    verifyJwtWithJwks(token, urlSlow, slowFetch),
    verifyJwtWithJwks(token, urlSlow, slowFetch),
  ]);
  assertEquals(slowCalls, 1);

  // Rotación: kid nuevo ⇒ refresco forzado y verifica.
  resetJwksCacheForTests();
  const old = await esFixture("kid-viejo");
  const rotated = await esFixture("kid-nuevo");
  const oldToken = await signEs(claims(), old.privateKey, "kid-viejo");
  const newToken = await signEs(claims(), rotated.privateKey, "kid-nuevo");
  let rotationCalls = 0;
  const rotationFetch = () => {
    rotationCalls += 1;
    const keys = rotationCalls === 1
      ? [old.publicJwk]
      : [old.publicJwk, rotated.publicJwk];
    return Promise.resolve(jsonResponse({ keys }));
  };
  const rotationUrl = "https://test.supabase.co/jwks-rotation.json";
  await verifyJwtWithJwks(oldToken, rotationUrl, rotationFetch);
  await verifyJwtWithJwks(newToken, rotationUrl, rotationFetch);
  assertEquals(rotationCalls, 2);
});

Deno.test("JWKS: timeout de fetch ⇒ 401 (AbortSignal)", async () => {
  resetJwksCacheForTests();
  const es = await esFixture();
  const token = await signEs(claims(), es.privateKey, "kid-es256");
  const hangingFetch = ((_url: string | URL | Request, init?: RequestInit) => {
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener(
        "abort",
        () => reject(new Error("aborted")),
      );
    });
  }) as typeof fetch;
  await expectAuthInvalid(() =>
    verifyJwtWithJwks(
      token,
      "https://test.supabase.co/jwks-timeout.json",
      hangingFetch,
      { timeoutMs: 10 },
    )
  );
});

Deno.test("JWKS: SSRF/HTTPS/origen permitido", async () => {
  const es = await esFixture();
  const token = await signEs(claims(), es.privateKey, "kid-es256");
  for (
    const url of [
      "http://test.supabase.co/jwks.json",
      "https://localhost/jwks.json",
      "https://127.0.0.1/jwks.json",
      "https://otro.example/jwks.json",
    ]
  ) {
    await expectAuthInvalid(() =>
      verifyJwtWithJwks(
        token,
        url,
        () => Promise.resolve(jsonResponse({ keys: [es.publicJwk] })),
        { expectedOrigin: "https://test.supabase.co" },
      )
    );
  }
});

Deno.test("JWKS + authenticate: exp/nbf/aud/iss se validan (401)", async () => {
  resetJwksCacheForTests();
  const es = await esFixture();
  const jwks = { keys: [es.publicJwk] };
  const verify = (token: string) =>
    verifyJwtWithJwks(
      token,
      "https://test.supabase.co/jwks-claims.json",
      () => Promise.resolve(jsonResponse(jwks)),
    );
  const request = (token: string) =>
    new Request("https://test.supabase.co/functions/v1/x", {
      headers: { authorization: `Bearer ${token}` },
    });

  const valid = await authenticate(
    request(await signEs(claims(), es.privateKey, "kid-es256")),
    {
      verify,
      expectedIssuer: ISSUER,
    },
  );
  assertEquals(valid.userId, USER_ID);

  const now = Math.floor(Date.now() / 1000);
  const invalidClaims = [
    claims({ exp: now - 120 }),
    claims({ nbf: now + 120 }),
    claims({ aud: "otra" }),
    claims({ iss: "https://evil.example/auth/v1" }),
  ];
  for (const payload of invalidClaims) {
    await expectAuthInvalid(async () => {
      const token = await signEs(payload, es.privateKey, "kid-es256");
      await authenticate(request(token), { verify, expectedIssuer: ISSUER });
    });
  }
});

Deno.test("JWKS: cap 64 KiB por Content-Length, chunked y content-type", async () => {
  resetJwksCacheForTests();
  const es = await esFixture();
  const token = await signEs(claims(), es.privateKey, "kid-es256");
  const jwks = jsonResponse({ keys: [es.publicJwk] });

  // Content-Length declarado > cap: rechazo antes de leer body.
  const oversized = new Response(jwks.body, {
    status: 200,
    headers: {
      "content-type": "application/json",
      "content-length": String(64 * 1024 + 1),
    },
  });
  await expectAuthInvalid(() =>
    verifyJwtWithJwks(
      token,
      "https://test.supabase.co/jwks-size-header.json",
      () => Promise.resolve(oversized),
    )
  );

  // Chunked sin Content-Length, body real > cap.
  const big = new Uint8Array(64 * 1024 + 1);
  big.fill(0x20);
  const chunked = new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(big.subarray(0, 32 * 1024));
        controller.enqueue(big.subarray(32 * 1024));
        controller.close();
      },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
  await expectAuthInvalid(() =>
    verifyJwtWithJwks(
      token,
      "https://test.supabase.co/jwks-size-chunked.json",
      () => Promise.resolve(chunked),
    )
  );

  // Content-Type no JSON.
  await expectAuthInvalid(() =>
    verifyJwtWithJwks(
      token,
      "https://test.supabase.co/jwks-content-type.json",
      () =>
        Promise.resolve(
          new Response(JSON.stringify({ keys: [es.publicJwk] }), {
            status: 200,
            headers: { "content-type": "text/html" },
          }),
        ),
    )
  );
});

Deno.test("JWKS: reloj inyectable, skew 0–120 e iat max age", async () => {
  resetJwksCacheForTests();
  const es = await esFixture();
  const jwks = { keys: [es.publicJwk] };
  const nowSeconds = 1_800_000_000;
  const verify = (token: string) =>
    verifyJwtWithJwks(
      token,
      "https://test.supabase.co/jwks-clock.json",
      () => Promise.resolve(jsonResponse(jwks)),
      { now: () => nowSeconds * 1000 },
    );
  const request = (token: string) =>
    new Request("https://test.supabase.co/functions/v1/x", {
      headers: { authorization: `Bearer ${token}` },
    });
  const sign = (payload: Record<string, unknown>) =>
    signEs(payload, es.privateKey, "kid-es256");
  const validBase = {
    sub: USER_ID,
    role: "authenticated",
    aud: AUD,
    iss: ISSUER,
    organization_id: "00000000-0000-4000-8000-000000000001",
    global_role: "equipo",
    iat: nowSeconds,
    nbf: nowSeconds,
    exp: nowSeconds + 300,
  };

  for (
    const payload of [
      { ...validBase, nbf: nowSeconds + 31 },
    ]
  ) {
    await expectAuthInvalid(async () => {
      await authenticate(request(await sign(payload)), {
        verify,
        expectedIssuer: ISSUER,
        now: () => nowSeconds * 1000,
      });
    });
  }

  // exp ahora-1 con skew 30 se acepta.
  const withinSkew = await authenticate(
    request(await sign({ ...validBase, exp: nowSeconds - 1 })),
    {
      verify,
      expectedIssuer: ISSUER,
      now: () => nowSeconds * 1000,
    },
  );
  assertEquals(withinSkew.userId, USER_ID);

  const accepted = await authenticate(request(await sign(validBase)), {
    verify,
    expectedIssuer: ISSUER,
    now: () => nowSeconds * 1000,
  });
  assertEquals(accepted.userId, USER_ID);

  // iat viejo (> 3600 + skew) e iat futuro.
  for (
    const payload of [
      { ...validBase, iat: nowSeconds - 3700 },
      { ...validBase, iat: nowSeconds + 120 },
    ]
  ) {
    await expectAuthInvalid(async () => {
      await authenticate(request(await sign(payload)), {
        verify,
        expectedIssuer: ISSUER,
        now: () => nowSeconds * 1000,
      });
    });
  }

  // skew fuera de rango ⇒ configuración inválida 500 saneado.
  let configError: unknown = null;
  try {
    await authenticate(request(await sign(validBase)), {
      verify,
      clockSkewSeconds: 121,
      now: () => nowSeconds * 1000,
    });
  } catch (error) {
    configError = error;
  }
  assertEquals((configError as ApiError).status, 500);
});

Deno.test("JWKS: negative cache corta y reintento tras ventana", async () => {
  resetJwksCacheForTests();
  const es = await esFixture();
  const token = await signEs(claims(), es.privateKey, "kid-es256");
  let calls = 0;
  let fail = true;
  let clock = 1_800_000_000_000;
  const fetchImpl = (() => {
    calls += 1;
    if (fail) return Promise.reject(new Error("caido"));
    return Promise.resolve(jsonResponse({ keys: [es.publicJwk] }));
  }) as typeof fetch;
  const url = "https://test.supabase.co/jwks-negative.json";
  await expectAuthInvalid(() =>
    verifyJwtWithJwks(token, url, fetchImpl, { now: () => clock })
  );
  assertEquals(calls, 1);
  // Segundo intento dentro de la ventana negativa: no vuelve a llamar a fetch.
  await expectAuthInvalid(() =>
    verifyJwtWithJwks(token, url, fetchImpl, { now: () => clock })
  );
  assertEquals(calls, 1);
  // Tras 30 s vuelve a intentar y recupera.
  fail = false;
  clock += 31_000;
  const claimsResult = await verifyJwtWithJwks(token, url, fetchImpl, {
    now: () => clock,
  });
  assertEquals(claimsResult.sub, USER_ID);
  assertEquals(calls, 2);
});
