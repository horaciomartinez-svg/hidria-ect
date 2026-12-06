/** F3-02 — contrato EF-13 NOM-151 (flag, hash, rol, idempotencia). */
import { assertEquals } from "./asserts.ts";
import {
  createNom151Handler,
  type Nom151Client,
  type Nom151Config,
} from "../nom151.ts";
import type { RpcResult } from "../db.ts";
import {
  DIAG_ID,
  ISSUER,
  makeRequest,
  ORG_ID,
  SERVICE_KEY,
  TEST_SECRET,
  USER_EQUIPO,
} from "./ef_fakes.ts";

const DOC_ID = "d1000000-0000-4000-8000-0000000000aa";
const R2_KEY = `org/${ORG_ID}/diag/${DIAG_ID}/${DOC_ID}.pdf`;
const HASH = "a".repeat(64);

function config(enabled: boolean): Nom151Config {
  return {
    auth: { jwtSecret: TEST_SECRET, expectedIssuer: ISSUER },
    cors: { allowedOrigins: ["https://app.example"] },
    enabled,
    provider: "mock",
    pscBaseUrl: null,
    pscAllowedHosts: [],
    pscApiKey: null,
    mockAllowed: true,
  };
}

interface Recorded {
  downloaded: string[];
  uploaded: string[];
  registered: Array<Record<string, unknown>>;
  fetched: number;
  deleted: string[];
  released: string[];
}

function client(options: {
  role?: string;
  hash?: string;
  rpc?: RpcResult;
} = {}): { client: Nom151Client; recorded: Recorded } {
  const recorded: Recorded = {
    downloaded: [],
    uploaded: [],
    registered: [],
    fetched: 0,
    deleted: [],
    released: [],
  };
  return {
    recorded,
    client: {
      verifyProfile: () => Promise.resolve(true),
      resolveRole: () =>
        Promise.resolve((options.role ?? "coordinador") as "coordinador"),
      fetchDocument: () => {
        recorded.fetched += 1;
        return Promise.resolve({
          id: DOC_ID,
          organizationId: ORG_ID,
          diagnosticId: DIAG_ID,
          r2Key: R2_KEY,
          sha256: HASH,
          mime: "application/pdf",
          docType: "reporte",
        });
      },
      downloadObject: (key) => {
        recorded.downloaded.push(key);
        return Promise.resolve(new TextEncoder().encode("reporte"));
      },
      uploadConstancia: (key) => {
        recorded.uploaded.push(key);
        return Promise.resolve();
      },
      stamp: () => Promise.reject(new Error("no usado")),
      register: (args) => {
        recorded.registered.push(args);
        return Promise.resolve(
          options.rpc ?? {
            ok: true,
            data: { signature_id: "s1" },
          } as RpcResult,
        );
      },
      deleteConstancia: (key) => {
        recorded.deleted.push(key);
        return Promise.resolve();
      },
      releaseIdempotency: (_userId, key) => {
        recorded.released.push(key);
        return Promise.resolve();
      },
    },
  };
}

async function call(
  enabled: boolean,
  fake: ReturnType<typeof client>,
  options: {
    idempotency?: string;
    token?: string | null;
    body?: Record<string, unknown>;
  } = {},
): Promise<{ response: Response; payload: Record<string, unknown> }> {
  const handler = createNom151Handler(config(enabled), {
    client: fake.client,
    sha256: () => Promise.resolve(HASH),
    now: () => new Date("2026-12-05T18:00:00Z"),
  });
  const response = await handler(
    await makeRequest(
      options.body ?? {},
      {
        path: `/reports/${DOC_ID}/sign-nom151`,
        token: options.token ?? undefined,
        idempotencyKey: options.idempotency,
      },
      "/reports/x/sign-nom151",
    ),
  );
  return {
    response,
    payload: await response.json() as Record<string, unknown>,
  };
}

Deno.test("EF-13 flag off: 503 FEATURE_DISABLED sin R2/PSC/BD", async () => {
  const fake = client();
  const { response, payload } = await call(false, fake);
  assertEquals(response.status, 503);
  assertEquals((payload.error as { code: string }).code, "FEATURE_DISABLED");
  assertEquals(fake.recorded.fetched, 0);
  assertEquals(fake.recorded.downloaded.length, 0);
  assertEquals(fake.recorded.uploaded.length, 0);
  assertEquals(fake.recorded.registered.length, 0);
});

Deno.test("EF-13 flag on mock: verifica SHA-256, sube constancia y registra", async () => {
  const fake = client();
  const { response, payload } = await call(true, fake);
  assertEquals(response.status, 200);
  assertEquals(payload.provider, "mock");
  assertEquals(typeof payload.folio, "string");
  assertEquals(fake.recorded.downloaded, [R2_KEY]);
  assertEquals(fake.recorded.uploaded.length, 1);
  assertEquals(fake.recorded.registered.length, 1);
  assertEquals(fake.recorded.registered[0].p_document_id, DOC_ID);
  assertEquals(fake.recorded.registered[0].p_constancia_sha256, HASH);
});

Deno.test("EF-13: hash de R2 distinto ⇒ 422 sin registrar", async () => {
  const fake = client();
  const handler = createNom151Handler(config(true), {
    client: fake.client,
    sha256: () => Promise.resolve("b".repeat(64)),
  });
  const response = await handler(
    await makeRequest({}, {
      path: `/reports/${DOC_ID}/sign-nom151`,
      token: undefined,
    }, "/reports/x/sign-nom151"),
  );
  assertEquals(response.status, 422);
  assertEquals(fake.recorded.uploaded.length, 0);
  assertEquals(fake.recorded.registered.length, 0);
});

Deno.test("EF-13: rol no autorizado ⇒ 403", async () => {
  const fake = client({ role: "equipo" });
  const { response } = await call(true, fake);
  assertEquals(response.status, 403);
  assertEquals(fake.recorded.registered.length, 0);
});

Deno.test("EF-13: Idempotency-Key se envía a la RPC y replay se refleja", async () => {
  const fake = client({
    rpc: { ok: true, replayed: true, data: { signature_id: "s1" } },
  });
  const { response, payload } = await call(true, fake, {
    idempotency: "a1000000-0000-4000-8000-000000000001",
  });
  assertEquals(response.status, 200);
  assertEquals(payload.replayed, true);
  assertEquals(
    fake.recorded.registered[0].p_idempotency_key,
    "a1000000-0000-4000-8000-000000000001",
  );
  assertEquals(USER_EQUIPO.length > 0, true);
  assertEquals(SERVICE_KEY.length > 0, true);
});

Deno.test("EF-13: provider del body se ignora (server-side)", async () => {
  const fake = client();
  const { response, payload } = await call(true, fake, {
    body: { psc_provider: "psc" },
  });
  assertEquals(response.status, 200);
  assertEquals(payload.provider, "mock");
  assertEquals(fake.recorded.fetched, 1);
});

Deno.test("EF-13: mock no permitido ⇒ FEATURE_DISABLED", async () => {
  const fake = client();
  const handler = createNom151Handler({ ...config(true), mockAllowed: false }, {
    client: fake.client,
    sha256: () => Promise.resolve(HASH),
  });
  const response = await handler(
    await makeRequest({}, {
      path: `/reports/${DOC_ID}/sign-nom151`,
    }, "/reports/x/sign-nom151"),
  );
  assertEquals(response.status, 503);
  assertEquals(fake.recorded.uploaded.length, 0);
});

Deno.test("EF-13: PSC 302/redirect ⇒ EXT_PSC sin subir constancia", async () => {
  const fake = client();
  const pscFetch = (() =>
    Promise.resolve(
      new Response("", {
        status: 302,
        headers: { location: "http://127.0.0.1/" },
      }),
    )) as typeof fetch;
  const handler = createNom151Handler({
    ...config(true),
    provider: "psc",
    pscBaseUrl: "https://psc.example",
    pscAllowedHosts: ["psc.example"],
    pscFetch,
  }, { client: fake.client, sha256: () => Promise.resolve(HASH) });
  const response = await handler(
    await makeRequest({}, {
      path: `/reports/${DOC_ID}/sign-nom151`,
    }, "/reports/x/sign-nom151"),
  );
  assertEquals(response.status, 502);
  assertEquals(fake.recorded.uploaded.length, 0);
  assertEquals(fake.recorded.registered.length, 0);
});

Deno.test("EF-13: replay por api_idempotency no repite R2/PSC", async () => {
  const fake = client();
  fake.client.reserveIdempotency = () =>
    Promise.resolve({
      status: "replay" as const,
      body: {
        ok: true,
        data: {
          document_id: DOC_ID,
          signature_id: "s-prev",
          folio: "NOM151-PREV",
          provider: "mock",
          stamped_at: "2026-12-05T18:00:00Z",
          constancia_sha256: "c".repeat(64),
        },
      },
    });
  const { payload } = await call(true, fake, {
    idempotency: "a1000000-0000-4000-8000-000000000002",
  });
  assertEquals(payload.replayed, true);
  assertEquals(payload.folio, "NOM151-PREV");
  assertEquals(fake.recorded.downloaded.length, 0);
  assertEquals(fake.recorded.registered.length, 0);
});

Deno.test("EF-13: ok:false de la RPC compensa constancia R2", async () => {
  const fake = client({
    rpc: { ok: false, code: "CONFLICT_STATE", message: "ya existe" },
  });
  const { response } = await call(true, fake);
  assertEquals(response.status, 409);
  assertEquals(fake.recorded.uploaded.length, 1);
  assertEquals(fake.recorded.deleted.length, 1);
  assertEquals(fake.recorded.deleted[0].includes("/nom151/"), true);
});

Deno.test("EF-13: fallo tras reservar libera idempotencia", async () => {
  const fake = client({
    rpc: { ok: false, code: "CONFLICT_STATE", message: "conflicto" },
  });
  fake.client.reserveIdempotency = () =>
    Promise.resolve({ status: "reserved" });
  const { response } = await call(true, fake, {
    idempotency: "a1000000-0000-4000-8000-000000000003",
  });
  assertEquals(response.status, 409);
  assertEquals(fake.recorded.released.length, 1);
  assertEquals(fake.recorded.deleted.length, 1);
});
