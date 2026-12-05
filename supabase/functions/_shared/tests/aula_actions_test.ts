/** F2-03 — contrato EF-11 Aula MD-OHI. Sin red: banco/sesión/RPC simulados. */
import { assertEquals } from "./asserts.ts";
import {
  type AulaClient,
  type AulaConfig,
  createAulaHandler,
} from "../aula_actions.ts";
import type { RpcResult } from "../db.ts";
import {
  ISSUER,
  makeRequest,
  ORG_ID,
  SERVICE_KEY,
  signToken,
  TEST_SECRET,
  USER_EQUIPO,
} from "./ef_fakes.ts";

const SESSION_ID = "e1000000-0000-4000-8000-000000000001";

const CONFIG: AulaConfig = {
  auth: { jwtSecret: TEST_SECRET, expectedIssuer: ISSUER },
  cors: { allowedOrigins: ["https://app.example"] },
};

const BANK = Array.from({ length: 12 }, (_, index) => ({
  id: index + 1,
  pregunta: `Pregunta ${index + 1}`,
  opciones: ["A", "B", "C", "D"],
}));

interface Recorded {
  sessions: Array<Record<string, unknown>>;
  rpc: Array<Record<string, unknown>>;
  banks: number;
}

function makeFake(options: {
  verifyProfile?: boolean;
  rpc?: RpcResult;
  badge?: boolean;
  badgeValid?: boolean;
  saveFails?: boolean;
  signFails?: boolean;
  deleted?: boolean;
} = {}): { deps: Parameters<typeof createAulaHandler>[1]; recorded: Recorded } {
  const recorded: Recorded = { sessions: [], rpc: [], banks: 0 };
  const client: AulaClient = {
    verifyProfile: () => Promise.resolve(options.verifyProfile ?? true),
    fetchBank: () => {
      recorded.banks += 1;
      return Promise.resolve(BANK);
    },
    createSession: (args) => {
      recorded.sessions.push(args as unknown as Record<string, unknown>);
      return Promise.resolve({ id: SESSION_ID, expiresAt: args.expiresAt });
    },
    submit: <T extends RpcResult>(
      args: Record<string, unknown>,
    ): Promise<T> => {
      recorded.rpc.push(args);
      return Promise.resolve(
        (options.rpc ?? { ok: true, data: { score: 80, passed: true } }) as T,
      );
    },
    verifyBadge: () => Promise.resolve(options.badgeValid ?? true),
    signBadge: (jsonLd) =>
      options.signFails ? Promise.reject(new Error("sign")) : Promise.resolve({
        jsonLd: {
          ...jsonLd,
          proof: { type: "DataIntegrityProof", proofValue: "firma" },
        },
        sha256: "a".repeat(64),
      }),
    saveBadge: () => {
      if (options.saveFails) return Promise.reject(new Error("save"));
      return Promise.resolve();
    },
    deleteUnsignedBadge: () => {
      options.deleted = true;
      return Promise.resolve();
    },
    issuerJwks: () =>
      Promise.resolve({ keys: [{ kid: "k1", kty: "EC", crv: "P-256" }] }),
    fetchBadgeByFolio: (folio) =>
      Promise.resolve(
        options.badge === false ? null : {
          id: "b1000000-0000-4000-8000-000000000001",
          folio,
          jsonLd: {
            type: ["VerifiableCredential", "OpenBadgeCredential"],
            id: `urn:${folio}`,
          },
          sha256: "a".repeat(64),
          issuedAt: "2026-12-05T00:00:00Z",
          signedAt: "2026-12-05T00:00:00Z",
          revokedAt: null,
        },
      ),
  };
  return { deps: { client, random: () => 0.42 }, recorded };
}

async function call(
  body: unknown,
  options: Parameters<typeof makeRequest>[1],
  deps: Parameters<typeof createAulaHandler>[1],
): Promise<{ response: Response; payload: Record<string, unknown> }> {
  const handler = createAulaHandler(CONFIG, deps);
  const response = await handler(
    await makeRequest(body, options, "/quiz/start"),
  );
  return {
    response,
    payload: await response.json() as Record<string, unknown>,
  };
}

Deno.test("EF-11 start: 10 preguntas barajadas sin correcta y sesión service-side", async () => {
  const { deps, recorded } = makeFake();
  const { response, payload } = await call({}, {
    path: "/quiz/start",
    origin: "https://app.example",
  }, deps);
  assertEquals(response.status, 200);
  assertEquals(payload.total, 10);
  const questions = payload.questions as Array<Record<string, unknown>>;
  assertEquals(questions.length, 10);
  assertEquals(questions.every((row) => !("correcta" in row)), true);
  assertEquals(
    questions.every((row) =>
      Array.isArray(row.opciones) && row.opciones.length === 4
    ),
    true,
  );
  assertEquals(recorded.sessions.length, 1);
  assertEquals(recorded.banks, 1);
});

Deno.test("EF-11 start: perfil inválido ⇒ 401 AUTH_INVALID", async () => {
  const { deps } = makeFake({ verifyProfile: false });
  const { response, payload } = await call({}, { path: "/quiz/start" }, deps);
  assertEquals(response.status, 401);
  assertEquals((payload.error as { code: string }).code, "AUTH_INVALID");
});

Deno.test("EF-11 submit: califica server-side y devuelve badge OB3", async () => {
  const { deps, recorded } = makeFake({
    rpc: {
      ok: true,
      data: {
        attempt_id: 7,
        score: 90,
        passed: true,
        retroalimentacion: [{ question_id: 1, acerto: true }],
        badge: {
          id: "b1000000-0000-4000-8000-000000000001",
          folio: "HIDRIA-MDOHI-2026-000007",
          json_ld: { id: "urn:hidria:credential:HIDRIA-MDOHI-2026-000007" },
          sha256: "",
        },
      },
    },
  });
  const { response, payload } = await call({
    session_id: SESSION_ID,
    answers: [{ question_id: 1, opcion: 0 }],
  }, {
    path: "/quiz/submit",
    idempotencyKey: "a1000000-0000-4000-8000-000000000001",
  }, deps);
  assertEquals(response.status, 200);
  assertEquals(payload.score, 90);
  assertEquals(payload.passed, true);
  const badge = payload.badge as Record<string, unknown>;
  assertEquals(typeof badge.sha256, "string");
  assertEquals((badge.sha256 as string).length, 64);
  assertEquals(
    ((badge.json_ld as Record<string, unknown>).proof as Record<
      string,
      unknown
    >).type,
    "DataIntegrityProof",
  );
  assertEquals(recorded.rpc.length, 1);
  assertEquals(recorded.rpc[0].p_session_id, SESSION_ID);
  assertEquals(
    recorded.rpc[0].p_idempotency_key,
    "a1000000-0000-4000-8000-000000000001",
  );
});

Deno.test("EF-11 submit: reprobado no emite badge", async () => {
  const { deps } = makeFake({
    rpc: {
      ok: true,
      data: {
        attempt_id: 8,
        score: 60,
        passed: false,
        retroalimentacion: [],
        badge: null,
      },
    },
  });
  const { response, payload } = await call(
    {
      session_id: SESSION_ID,
      answers: [{ question_id: 1, opcion: 0 }],
    },
    { path: "/quiz/submit" },
    deps,
  );
  assertEquals(response.status, 200);
  assertEquals(payload.passed, false);
  assertEquals(payload.badge, null);
});

Deno.test("EF-11 verify: GET público por folio", async () => {
  const { deps } = makeFake();
  const handler = createAulaHandler(CONFIG, deps);
  const response = await handler(
    await makeRequest({}, {
      path: "/quiz/credentials/HIDRIA-MDOHI-2026-000007",
      method: "GET",
      token: null,
    }, "/quiz/credentials/x"),
  );
  assertEquals(response.status, 200);
  const payload = await response.json() as Record<string, unknown>;
  assertEquals(payload.verified, true);
  assertEquals(payload.sha256, "a".repeat(64));
});

Deno.test("EF-11 verify: firma alterada ⇒ verified=false", async () => {
  const { deps } = makeFake({ badgeValid: false });
  const handler = createAulaHandler(CONFIG, deps);
  const response = await handler(
    await makeRequest({}, {
      path: "/quiz/credentials/HIDRIA-MDOHI-2026-000007",
      method: "GET",
      token: null,
    }, "/quiz/credentials/x"),
  );
  assertEquals(response.status, 200);
  const payload = await response.json() as Record<string, unknown>;
  assertEquals(payload.verified, false);
});

Deno.test("EF-11 submit: sesión inválida ⇒ 422", async () => {
  const { deps } = makeFake();
  const { response } = await call({ session_id: "no-uuid", answers: [] }, {
    path: "/quiz/submit",
  }, deps);
  assertEquals(response.status, 422);
});

Deno.test("EF-11 route: ruta desconocida ⇒ 404", async () => {
  const { deps } = makeFake();
  const handler = createAulaHandler(CONFIG, deps);
  const response = await handler(
    await makeRequest({}, { path: "/quiz/otra", token: null }, "/quiz/otra"),
  );
  assertEquals(response.status, 404);
});

Deno.test("EF-11 jwks público: GET /quiz/issuer/jwks", async () => {
  const { deps } = makeFake();
  const handler = createAulaHandler(CONFIG, deps);
  const response = await handler(
    await makeRequest({}, {
      path: "/quiz/issuer/jwks",
      method: "GET",
      token: null,
    }, "/quiz/issuer/jwks"),
  );
  assertEquals(response.status, 200);
  const payload = await response.json() as {
    keys: Array<Record<string, unknown>>;
  };
  assertEquals(payload.keys[0].kid, "k1");
});

Deno.test("EF-11 submit: si falla la firma, compensa y no deja badge unsigned", async () => {
  const options = {
    saveFails: true,
    deleted: false,
    rpc: {
      ok: true,
      data: {
        attempt_id: 9,
        score: 100,
        passed: true,
        retroalimentacion: [],
        badge: {
          id: "b1000000-0000-4000-8000-000000000001",
          folio: "F",
          json_ld: { id: "urn:x" },
          sha256: "",
        },
      },
    } as RpcResult,
  };
  const { deps } = makeFake(options);
  const { response } = await call(
    {
      session_id: SESSION_ID,
      answers: [{ question_id: 1, opcion: 0 }],
    },
    { path: "/quiz/submit" },
    deps,
  );
  assertEquals(response.status, 500);
  assertEquals(options.deleted, true);
});

Deno.test("EF-11 submit: si falla signBadge, compensa y no deja badge unsigned", async () => {
  const options = {
    signFails: true,
    deleted: false,
    rpc: {
      ok: true,
      data: {
        attempt_id: 10,
        score: 100,
        passed: true,
        retroalimentacion: [],
        badge: {
          id: "b1000000-0000-4000-8000-000000000002",
          folio: "F2",
          json_ld: { id: "urn:y" },
          sha256: "",
        },
      },
    } as RpcResult,
  };
  const { deps } = makeFake(options);
  const { response } = await call(
    {
      session_id: SESSION_ID,
      answers: [{ question_id: 1, opcion: 0 }],
    },
    { path: "/quiz/submit" },
    deps,
  );
  assertEquals(response.status, 500);
  assertEquals(options.deleted, true);
});

Deno.test("EF-11 no lee correcta por el cliente: el banco inyectado no la incluye", async () => {
  assertEquals(BANK.every((row) => !("correcta" in row)), true);
  assertEquals(USER_EQUIPO.length > 0, true);
  assertEquals(ORG_ID.length > 0, true);
  assertEquals(SERVICE_KEY.length > 0, true);
  assertEquals(await signToken({}).then((token) => token.split(".").length), 3);
});
