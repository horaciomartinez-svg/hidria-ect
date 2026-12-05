/**
 * F1-14 (task-215) — pruebas de contrato EF-10 `samples/{id}/dictamen`.
 * Sin red: muestra y RPC inyectadas; JWT sintético.
 */

import { assertEquals } from "./asserts.ts";
import type { DiagnosticRole } from "../auth.ts";
import {
  createLabHandler,
  type LabClient,
  type LabConfig,
} from "../lab_actions.ts";
import type { RpcResult, SampleDictamenRow } from "../db.ts";
import type { RealtimeMessage } from "../realtime.ts";
import {
  DIAG_ID,
  ISSUER,
  makeRequest,
  ORG_ID,
  OTHER_ORG_ID,
  SERVICE_KEY,
  TEST_SECRET,
  USER_EQUIPO,
} from "./ef_fakes.ts";

const SAMPLE_ID = "5a100000-0000-4000-8000-000000000001";
const INFORME_ID = "d1000000-0000-4000-8000-000000000001";

const CONFIG: LabConfig = {
  auth: { jwtSecret: TEST_SECRET, expectedIssuer: ISSUER },
  cors: { allowedOrigins: ["https://app.example"] },
  realtime: {
    supabaseUrl: "https://test.supabase.co",
    serviceRoleKey: SERVICE_KEY,
  },
};

const RESULTADOS = [
  {
    param_code: "PH",
    valor: 7.1,
    unidad: "u.pH",
    metodo: "Potenciometría",
    dictamen: true,
  },
  {
    param_code: "SST",
    valor: 45,
    unidad: "mg/L",
    dictamen: false,
  },
];

interface Recorded {
  rpcCalls: Array<{ fn: string; args: Record<string, unknown> }>;
  notifications: Array<{ userId: string; kind: string }>;
  broadcast: ReadonlyArray<RealtimeMessage>;
}

interface FakeOptions {
  role?: DiagnosticRole | null;
  verifyProfile?: boolean;
  sample?: Partial<SampleDictamenRow> | null;
  rpc?: RpcResult;
}

function makeFake(options: FakeOptions = {}): {
  deps: Parameters<typeof createLabHandler>[1];
  recorded: Recorded;
} {
  const recorded: Recorded = { rpcCalls: [], notifications: [], broadcast: [] };
  const sample: SampleDictamenRow | null = options.sample === null ? null : {
    id: SAMPLE_ID,
    diagnosticId: DIAG_ID,
    organizationId: ORG_ID,
    codigo: "MDOHI-2026-001-M01",
    estado: "en_analisis",
    paramsSolicitados: ["PH", "SST"],
    normaRef: "NOM-001",
    acreditacionEma: true,
    dictamenManual: null,
    ...(options.sample ?? {}),
  };
  const client: LabClient = {
    resolveRole: () =>
      Promise.resolve(
        (options.role !== undefined ? options.role : "coordinador") as
          | DiagnosticRole
          | null,
      ),
    verifyProfile: () => Promise.resolve(options.verifyProfile ?? true),
    fetchSampleForDictamen: () => Promise.resolve(sample),
    listMemberUserIds: () => Promise.resolve([USER_EQUIPO]),
    insertNotifications: (rows) => {
      recorded.notifications = rows.map((row) => ({
        userId: row.userId,
        kind: row.kind,
      }));
      return Promise.resolve();
    },
    callRpc: <T extends RpcResult>(
      fn: string,
      args: Record<string, unknown>,
    ): Promise<T> => {
      recorded.rpcCalls.push({ fn, args });
      return Promise.resolve((options.rpc ?? { ok: true }) as T);
    },
  };
  return {
    deps: {
      client,
      broadcast: ((_config, messages: readonly RealtimeMessage[]) => {
        recorded.broadcast = messages;
        return Promise.resolve(true);
      }) as typeof import("../realtime.ts").broadcastRealtime,
    },
    recorded,
  };
}

async function call(
  body: Record<string, unknown>,
  options: Parameters<typeof makeRequest>[1] = {},
  fake: FakeOptions = {},
  path = `/ef-10-dictamen/samples/${SAMPLE_ID}/dictamen`,
): Promise<{
  response: Response;
  payload: Record<string, unknown>;
  recorded: Recorded;
}> {
  const { deps, recorded } = makeFake(fake);
  const handler = createLabHandler(CONFIG, deps);
  const response = await handler(await makeRequest(body, options, path));
  const payload = await response.json() as Record<string, unknown>;
  return { response, payload, recorded };
}

function errorOf(payload: Record<string, unknown>): {
  code: string;
  details?: Record<string, unknown>;
} {
  return payload.error as { code: string; details?: Record<string, unknown> };
}

Deno.test("EF-10 200: args RPC, respuesta de dictamen y post-commit", async () => {
  const { response, payload, recorded } = await call(
    { resultados: RESULTADOS },
    { origin: "https://app.example" },
    {
      rpc: {
        ok: true,
        data: {
          sample_id: SAMPLE_ID,
          estado: "resultados_recibidos",
          dictamen_manual: "parcial",
          dictamenes: [
            { param_code: "PH", dictamen: true },
            { param_code: "SST", dictamen: false },
          ],
        },
      },
    },
  );
  assertEquals(response.status, 200);
  assertEquals(payload, {
    sample_id: SAMPLE_ID,
    estado: "resultados_recibidos",
    dictamen_manual: "parcial",
    dictamenes: [
      { param_code: "PH", dictamen: true },
      { param_code: "SST", dictamen: false },
    ],
  });
  assertEquals(recorded.rpcCalls[0].fn, "fn_register_lab_results");
  const args = recorded.rpcCalls[0].args;
  assertEquals(args.p_user_id, USER_EQUIPO);
  assertEquals(args.p_sample_id, SAMPLE_ID);
  assertEquals(args.p_informe_document_id, null);
  const rows = args.p_resultados as Array<{ param_code: string }>;
  assertEquals(rows.map((row) => row.param_code), ["PH", "SST"]);
  assertEquals(recorded.notifications.length, 1);
  assertEquals(recorded.broadcast[0].event, "lab_results");
});

Deno.test("EF-10 F2-01: omite dictamen y el cálculo queda en la RPC", async () => {
  const { response, payload, recorded } = await call(
    {
      resultados: [
        { param_code: "PH", valor: 7.1, unidad: "u.pH" },
        { param_code: "SST", valor: 20, unidad: "mg/L", metodo: "SM" },
      ],
    },
    { origin: "https://app.example" },
    {
      rpc: {
        ok: true,
        data: {
          estado: "resultados_recibidos",
          dictamen_manual: "cumple",
          dictamenes: [
            { param_code: "PH", dictamen: true, estado: "cumple" },
            { param_code: "SST", dictamen: true, estado: "cumple" },
          ],
        },
      },
    },
  );
  assertEquals(response.status, 200);
  assertEquals(payload.dictamen_manual, "cumple");
  const rows = recorded.rpcCalls[0].args.p_resultados as Array<
    Record<string, unknown>
  >;
  assertEquals(rows[0].dictamen, undefined);
  assertEquals(rows[1].dictamen, undefined);
});

Deno.test("EF-10: alias /samples/{id}/dictamen y informe válido", async () => {
  const { response, recorded } = await call(
    { resultados: RESULTADOS, informe_document_id: INFORME_ID },
    {},
    {
      rpc: {
        ok: true,
        data: { estado: "resultados_recibidos", dictamen_manual: "parcial" },
      },
    },
    `/samples/${SAMPLE_ID}/dictamen`,
  );
  assertEquals(response.status, 200);
  assertEquals(
    recorded.rpcCalls[0].args.p_informe_document_id,
    INFORME_ID,
  );
});

Deno.test("EF-10 422: body inválido (resultados, duplicados, tipos, informe)", async () => {
  const invalid: Array<Record<string, unknown>> = [
    {},
    { resultados: [] },
    { resultados: [RESULTADOS[0], { ...RESULTADOS[0], valor: 1 }] },
    { resultados: [{ ...RESULTADOS[0], valor: "7" }] },
    { resultados: [{ ...RESULTADOS[0], unidad: "" }] },
    { resultados: [{ ...RESULTADOS[0], dictamen: "si" }] },
    { resultados: RESULTADOS, informe_document_id: "no-uuid" },
  ];
  for (const body of invalid) {
    const { response, payload, recorded } = await call(body);
    assertEquals(response.status, 422);
    assertEquals(
      errorOf(payload).code.startsWith("VALIDATION_"),
      true,
    );
    assertEquals(recorded.rpcCalls.length, 0);
  }
});

Deno.test("EF-10 403/401: observador, no miembro, otro tenant, inexistente y sin token", async () => {
  const observador = await call({ resultados: RESULTADOS }, {}, {
    role: "observador",
  });
  assertEquals(observador.response.status, 403);
  assertEquals(errorOf(observador.payload).code, "FORBIDDEN_ROLE");

  const nonMember = await call({ resultados: RESULTADOS }, {}, { role: null });
  assertEquals(nonMember.response.status, 403);

  const otherTenant = await call({ resultados: RESULTADOS }, {}, {
    sample: { organizationId: OTHER_ORG_ID },
  });
  assertEquals(otherTenant.response.status, 403);

  const nonExistent = await call({ resultados: RESULTADOS }, {}, {
    sample: null,
  });
  assertEquals(nonExistent.response.status, 403);

  const noToken = await call({ resultados: RESULTADOS }, { token: null });
  assertEquals(noToken.response.status, 401);
});

Deno.test("EF-10 409/422: gate, params, EMA y conflicto de la RPC", async () => {
  const cases: Array<[string, number]> = [
    ["GATE_CUSTODIA", 409],
    ["VALIDATION_PARAM_NO_SOLICITADO", 422],
    ["VALIDATION_LAB_NO_ACREDITADO", 422],
    ["CONFLICT_STATE", 409],
  ];
  for (const [code, status] of cases) {
    const { response, payload } = await call({ resultados: RESULTADOS }, {}, {
      rpc: { ok: false, code, details: { motivo: code } },
    });
    assertEquals(response.status, status);
    assertEquals(errorOf(payload).code, code);
  }
});

Deno.test("EF-10 422: Idempotency-Key inválida; replay sin post-commit", async () => {
  const invalid = await call({ resultados: RESULTADOS }, {
    idempotencyKey: "no-uuid",
  });
  assertEquals(invalid.response.status, 422);
  assertEquals(
    errorOf(invalid.payload).code,
    "VALIDATION_IDEMPOTENCY_KEY",
  );

  const replay = await call({ resultados: RESULTADOS }, {}, {
    rpc: {
      ok: true,
      replayed: true,
      data: {
        estado: "resultados_recibidos",
        dictamen_manual: "parcial",
        dictamenes: [],
      },
    },
  });
  assertEquals(replay.response.status, 200);
  assertEquals(replay.recorded.notifications.length, 0);
  assertEquals(replay.recorded.broadcast.length, 0);
});

Deno.test("EF-10: CORS preflight y ruta desconocida", async () => {
  const { deps } = makeFake();
  const handler = createLabHandler(CONFIG, deps);
  const preflight = await handler(
    await makeRequest(null, {
      method: "OPTIONS",
      origin: "https://app.example",
    }, `/ef-10-dictamen/samples/${SAMPLE_ID}/dictamen`),
  );
  assertEquals(preflight.status, 204);
  assertEquals(
    preflight.headers.get("access-control-allow-origin"),
    "https://app.example",
  );

  const notFound = await handler(
    await makeRequest({}, {}, "/ef-10-dictamen/otra"),
  );
  assertEquals(notFound.status, 404);
});
