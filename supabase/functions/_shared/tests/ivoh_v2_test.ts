/**
 * U2 — pruebas de contrato EF-06 v2 (save-answer, factor-detail, validate-r4).
 * Sin red: JWT sintético y RPC inyectado.
 */

import { assertEquals } from "./asserts.ts";
import type { DiagnosticRole } from "../auth.ts";
import type { DiagnosticRow, RpcResult } from "../db.ts";
import {
  createIvohV2Handler,
  type IvohV2Client,
  type IvohV2Config,
} from "../ivoh_v2.ts";
import {
  DIAG_ID,
  ISSUER,
  makeRequest,
  ORG_ID,
  TEST_SECRET,
} from "./ef_fakes.ts";

const CONFIG: IvohV2Config = {
  auth: { jwtSecret: TEST_SECRET, expectedIssuer: ISSUER },
  cors: { allowedOrigins: ["https://app.example"] },
};

interface Recorded {
  rpcCalls: Array<{ fn: string; args: Record<string, unknown> }>;
}

interface FakeOptions {
  role?: DiagnosticRole | null;
  diagnostic?: Partial<DiagnosticRow> | null;
  rpc?: RpcResult;
}

function makeFake(options: FakeOptions = {}): {
  deps: { client: IvohV2Client };
  recorded: Recorded;
} {
  const recorded: Recorded = { rpcCalls: [] };
  const diagnostic: DiagnosticRow | null = options.diagnostic === null
    ? null
    : {
      id: DIAG_ID,
      organizationId: ORG_ID,
      companyId: null,
      folio: "MDOHI-2026-001",
      faseActual: 5,
      estado: "activo",
      catEstado: "validado_r2",
      proximoHito: null,
      semaforoAtraso: "verde",
      avancePct: 75,
      fechaInicio: "2026-11-01",
      ...(options.diagnostic ?? {}),
    };
  const client: IvohV2Client = {
    resolveRole: () =>
      Promise.resolve(
        options.role !== undefined ? options.role : "coordinador",
      ),
    verifyProfile: () => Promise.resolve(true),
    fetchDiagnostic: () => Promise.resolve(diagnostic),
    callRpc: <T extends RpcResult>(
      fn: string,
      args: Record<string, unknown>,
    ): Promise<T> => {
      recorded.rpcCalls.push({ fn, args });
      return Promise.resolve(
        (options.rpc ?? {
          ok: true,
          data: { answered: 1, total: 44 },
        }) as T,
      );
    },
  };
  return { deps: { client }, recorded };
}

async function call(
  action: "save-answer" | "factor-detail" | "validate-r4" | "score",
  body: Record<string, unknown> = {},
  fake: FakeOptions = {},
  requestOptions: Parameters<typeof makeRequest>[1] = {},
): Promise<{
  response: Response;
  payload: Record<string, unknown>;
  recorded: Recorded;
}> {
  const { deps, recorded } = makeFake(fake);
  const handler = createIvohV2Handler(CONFIG, deps);
  const method = action === "factor-detail" ? "GET" : "POST";
  const response = await handler(
    await makeRequest(
      body,
      { ...requestOptions, method },
      `/ivoh/${DIAG_ID}/${action}`,
    ),
  );
  const payload = await response.json() as Record<string, unknown>;
  return { response, payload, recorded };
}

Deno.test("save-answer: upsert correcto llama al RPC", async () => {
  const { response, payload, recorded } = await call("save-answer", {
    code: "P1.1",
    score: 7,
    evidence: "Medidor calibrado 12TAM123456/08",
  });
  assertEquals(response.status, 200);
  assertEquals(payload.code, "P1.1");
  assertEquals(payload.answered, 1);
  assertEquals(recorded.rpcCalls[0].fn, "fn_save_ivoh_answer");
  assertEquals(recorded.rpcCalls[0].args.p_code, "P1.1");
  assertEquals(recorded.rpcCalls[0].args.p_score, 7);
  assertEquals(
    recorded.rpcCalls[0].args.p_evidence,
    "Medidor calibrado 12TAM123456/08",
  );
});

Deno.test("save-answer: puntaje 11 rechazado sin RPC", async () => {
  const { response, payload, recorded } = await call("save-answer", {
    code: "P1.1",
    score: 11,
    evidence: "Evidencia",
  });
  assertEquals(response.status, 422);
  assertEquals(
    (payload.error as Record<string, unknown>).code,
    "VALIDATION_PARAMETRO_REQUERIDO",
  );
  assertEquals(recorded.rpcCalls.length, 0);
});

Deno.test("save-answer: evidencia vacía rechazada", async () => {
  const { response, payload } = await call("save-answer", {
    code: "P1.1",
    score: 5,
    evidence: "   ",
  });
  assertEquals(response.status, 422);
  assertEquals(
    (payload.error as Record<string, unknown>).code,
    "VALIDATION_PARAMETRO_REQUERIDO",
  );
});

Deno.test("save-answer: código inválido rechazado", async () => {
  const { response } = await call("save-answer", {
    code: "P7.1",
    score: 5,
    evidence: "Evidencia",
  });
  assertEquals(response.status, 422);
});

Deno.test("save-answer: idempotencia devuelve replayed", async () => {
  const { payload } = await call(
    "save-answer",
    { code: "P1.1", score: 7, evidence: "Evidencia" },
    { rpc: { ok: true, replayed: true, data: { answered: 1, total: 44 } } },
    { idempotencyKey: "d1000000-0000-4000-8000-000000000001" },
  );
  assertEquals(payload.replayed, true);
});

Deno.test("factor-detail: GET devuelve factores y total", async () => {
  const { response, payload, recorded } = await call("factor-detail", {}, {
    rpc: {
      ok: true,
      data: {
        diagnostic_id: DIAG_ID,
        factores: [{ factor_code: "F1", calificacion: 6 }],
        ivoh: 6,
        respondidas: 7,
        total: 44,
      },
    },
  });
  assertEquals(response.status, 200);
  assertEquals(payload.ivoh, 6);
  assertEquals(recorded.rpcCalls[0].fn, "fn_ivoh_factor_detail");
});

Deno.test("factor-detail: empresa puede leer", async () => {
  const { response } = await call("factor-detail", {}, {
    role: "empresa",
    rpc: { ok: true, data: { factores: [] } },
  });
  assertEquals(response.status, 200);
});

Deno.test("validate-r4: éxito devuelve el snapshot 5.8", async () => {
  const { response, payload, recorded } = await call("validate-r4", {
    r4_logbook_id: "fa100000-0000-4000-8000-000000000004",
    mode: "areas",
  }, {
    rpc: {
      ok: true,
      data: {
        diagnostic_id: DIAG_ID,
        total: 5.8,
        semaforo: "amarillo",
        semaforo_label: "En desarrollo",
        por_factor: [],
      },
    },
  });
  assertEquals(response.status, 200);
  assertEquals(payload.total, 5.8);
  assertEquals(payload.semaforo, "amarillo");
  assertEquals(recorded.rpcCalls[0].fn, "fn_validate_ivoh_r4_v2");
});

Deno.test("validate-r4: rol empresa rechazado", async () => {
  const { response, recorded } = await call("validate-r4", {}, {
    role: "empresa",
  });
  assertEquals(response.status, 403);
  assertEquals(recorded.rpcCalls.length, 0);
});

Deno.test("validate-r4: captura 43/44 devuelve error del RPC", async () => {
  const { response, payload } = await call("validate-r4", {
    r4_logbook_id: "fa100000-0000-4000-8000-000000000004",
    mode: "areas",
  }, {
    rpc: {
      ok: false,
      code: "VALIDATION_IVOH_INCOMPLETO",
      message: "Se requieren 44/44",
      details: { answered: 43, total: 44 },
    },
  });
  assertEquals(response.status, 422);
  assertEquals((payload.error as Record<string, unknown>).details, {
    answered: 43,
    total: 44,
  });
});

Deno.test("validate-r4: checklist incompleto devuelve error", async () => {
  const { response } = await call("validate-r4", {
    r4_logbook_id: "fa100000-0000-4000-8000-000000000004",
    mode: "areas",
  }, {
    rpc: {
      ok: false,
      code: "VALIDATION_IVOH_CHECKLIST",
      message: "Faltan verificaciones",
    },
  });
  assertEquals(response.status, 422);
});

Deno.test("validate-r4: tenant distinto devuelve 403", async () => {
  const { response, recorded } = await call("validate-r4", {}, {
    diagnostic: { organizationId: "00000000-0000-4000-8000-000000000099" },
  });
  assertEquals(response.status, 403);
  assertEquals(recorded.rpcCalls.length, 0);
});

Deno.test("save-answer: Idempotency-Key inválida rechazada", async () => {
  const { response } = await call(
    "save-answer",
    { code: "P1.1", score: 7, evidence: "Evidencia" },
    {},
    { idempotencyKey: "no-es-uuid" },
  );
  assertEquals(response.status, 422);
});

Deno.test("ruta desconocida devuelve 404", async () => {
  const handler = createIvohV2Handler(CONFIG, makeFake().deps);
  const response = await handler(
    await makeRequest({}, {}, `/ivoh/${DIAG_ID}/no-existe`),
  );
  assertEquals(response.status, 404);
});

Deno.test("compat score: acción legacy llama fn_save_ivoh_score", async () => {
  const { response, payload, recorded } = await call("score", {
    scores: [{
      factor_code: "F1",
      puntaje: 6,
      justificacion: "Compat M8",
      evidencia: [{ tipo: "documento", ref: "doc-1" }],
    }],
  }, {
    rpc: { ok: true, data: { factores_guardados: 1, estado: "borrador" } },
  });
  assertEquals(response.status, 200);
  assertEquals(payload.factores_guardados, 1);
  assertEquals(recorded.rpcCalls[0].fn, "fn_save_ivoh_score");
});

Deno.test("compat validate: ficha R4 usa flujo legacy", async () => {
  const { response, payload, recorded } = await call("validate-r4", {
    r4_logbook_id: "fa100000-0000-4000-8000-000000000004",
  }, {
    rpc: {
      ok: true,
      data: { total: 7, semaforo: "amarillo", semaforo_label: "En desarrollo" },
    },
  });
  assertEquals(response.status, 200);
  assertEquals(payload.total, 7);
  assertEquals(recorded.rpcCalls[0].fn, "fn_validate_ivoh_r4");
});
