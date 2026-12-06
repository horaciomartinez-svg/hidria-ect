/**
 * F1-12 (task-188) — pruebas de contrato EF-07 emit-report y GET report.
 * Sin red: R2/PDF/RPC inyectados; JWT sintético.
 */

import { assertEquals } from "./asserts.ts";
import type { DiagnosticRole } from "../auth.ts";
import type {
  CompletenessRow,
  DiagnosticRow,
  FichaRow,
  ReportDocumentRow,
  ReportStateRow,
  ReportSummaryData,
  RpcResult,
} from "../db.ts";
import {
  createReportHandler,
  type ReportClient,
  type ReportConfig,
} from "../report_handler.ts";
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

const DOC_ID = "d1000000-0000-4000-8000-000000000001";
const OTHER_DIAG = "c1000000-0000-4000-8000-000000000002";
const REPORT_KEY = `org/${ORG_ID}/diag/${DIAG_ID}/${DOC_ID}.pdf`;
const URL_PREFIRMADA =
  "https://r2.example/hidria-reports/doc.pdf?X-Amz-Signature=x";
const PDF_BYTES = new TextEncoder().encode("%PDF-1.4\n%%EOF\n");

const CONFIG: ReportConfig = {
  auth: { jwtSecret: TEST_SECRET, expectedIssuer: ISSUER },
  cors: { allowedOrigins: ["https://app.example"] },
  realtime: {
    supabaseUrl: "https://test.supabase.co",
    serviceRoleKey: SERVICE_KEY,
  },
  r2Reports: {
    accountId: "cuenta",
    accessKeyId: "AKIAIOSFODNN7EXAMPLE",
    secretAccessKey: "secreto-r2-reportes",
    bucket: "hidria-reports",
    region: "auto",
  },
};

function matrix(ok = true): CompletenessRow[] {
  return Array.from({ length: 10 }, (_, index) => ({
    orden: index + 1,
    nombre: `Requisito ${index + 1}`,
    verificadoEn: index % 2 === 0 ? "R1" : "R2",
    ok: index < 9 ? true : ok,
    reporteEmitible: index < 9 ? true : ok,
  }));
}

const SUMMARY: ReportSummaryData = {
  companyName: "Empresa Sintética",
  organizationName: "SRHDS",
  periodo: "2026",
  catEstado: "validado_r2",
  iihTotal: 10,
  iihVerificados: 10,
  bheEstado: "validado_r3",
  brechaPct: 7.2,
  muestras: 3,
  custodiaCompleta: 1,
  resultadosLab: 4,
  ivohTotal: 7.2,
  ivohSemaforo: "amarillo",
  bitacorasCerradas: 8,
  alternativasValidadas: 3,
};

interface Recorded {
  rpcCalls: Array<{ fn: string; args: Record<string, unknown> }>;
  notifications: Array<{ userId: string; kind: string }>;
  uploads: Array<{ key: string; bytes: Uint8Array; contentType: string }>;
  presigns: Array<{ key: string; ttl: number }>;
  deletes: string[];
  broadcast: ReadonlyArray<RealtimeMessage>;
}

interface FakeOptions {
  role?: DiagnosticRole | null;
  verifyProfile?: boolean;
  state?: Partial<ReportStateRow> | null;
  matrix?: CompletenessRow[];
  r5?: Partial<FichaRow> | null;
  document?: Partial<ReportDocumentRow> | null;
  rpc?: RpcResult;
  verify?: "ok" | "missing" | "mismatch";
  referenced?: boolean;
  referencedSequence?: boolean[];
  acceptancePending?: string[];
}

function makeDeps(options: FakeOptions = {}): {
  deps: Parameters<typeof createReportHandler>[1];
  recorded: Recorded;
} {
  const recorded: Recorded = {
    rpcCalls: [],
    notifications: [],
    uploads: [],
    presigns: [],
    deletes: [],
    broadcast: [],
  };
  const state: ReportStateRow | null = options.state === null ? null : {
    id: DIAG_ID,
    organizationId: ORG_ID,
    companyId: null,
    folio: "MDOHI-2026-001",
    faseActual: 6,
    estado: "activo",
    catEstado: "validado_r2",
    brechaPct: 7.2,
    reporteDocumentId: null,
    ...(options.state ?? {}),
  };
  const document: ReportDocumentRow | null = options.document === null
    ? null
    : {
      id: DOC_ID,
      diagnosticId: DIAG_ID,
      organizationId: ORG_ID,
      uploadStatus: "registered",
      folio: "MDOHI-2026-001-R1",
      createdAt: "2026-11-28T18:00:00Z",
      sha256: "a".repeat(64),
      sizeBytes: PDF_BYTES.length,
      r2Key: REPORT_KEY,
      mime: "application/pdf",
      title: "Reporte de Diagnóstico",
      ...(options.document ?? {}),
    };
  const client: ReportClient = {
    resolveRole: () => Promise.resolve(options.role ?? "coordinador"),
    verifyProfile: () => Promise.resolve(options.verifyProfile ?? true),
    fetchDiagnostic: () =>
      Promise.resolve({
        id: DIAG_ID,
        organizationId: ORG_ID,
        companyId: null,
        folio: "MDOHI-2026-001",
        faseActual: 6,
        estado: "activo",
        catEstado: "validado_r2",
        proximoHito: null,
        semaforoAtraso: "verde",
        avancePct: 100,
        fechaInicio: "2026-01-01",
      } as DiagnosticRow),
    fetchLatestFicha: () =>
      Promise.resolve(
        options.r5 === null ? null : {
          id: "f",
          clave: "R5",
          estado: "cerrada",
          folio: "BIT-R5-01",
          ...(options.r5 ?? {}),
        },
      ),
    fetchCompleteness: () => Promise.resolve(options.matrix ?? matrix()),
    fetchReportState: () => Promise.resolve(state),
    fetchReportDocument: () => Promise.resolve(document),
    fetchReportSummary: () => Promise.resolve(SUMMARY),
    fetchAcceptancePending: () =>
      Promise.resolve(options.acceptancePending ?? []),
    isDocumentReferenced: (() => {
      let calls = 0;
      return () => {
        const sequence = options.referencedSequence;
        if (sequence !== undefined && sequence.length > 0) {
          const value = sequence[Math.min(calls, sequence.length - 1)];
          calls += 1;
          return Promise.resolve(value);
        }
        return Promise.resolve(options.referenced ?? false);
      };
    })(),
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
      return Promise.resolve((options.rpc ?? { ok: true, data: {} }) as T);
    },
  };
  return {
    deps: {
      client,
      buildPdf: () => PDF_BYTES,
      putObject: (_config, key, bytes, contentType) => {
        recorded.uploads.push({ key, bytes, contentType });
        return Promise.resolve();
      },
      presignGet: (_config, key, ttl) => {
        recorded.presigns.push({ key, ttl: ttl ?? 900 });
        return Promise.resolve(URL_PREFIRMADA);
      },
      headObject: () =>
        Promise.resolve(
          options.verify === "missing"
            ? { exists: false, sizeBytes: null, contentType: null }
            : {
              exists: true,
              sizeBytes: options.verify === "mismatch"
                ? PDF_BYTES.length - 1
                : PDF_BYTES.length,
              contentType: "application/pdf",
            },
        ),
      download: () =>
        Promise.resolve({
          bytes: options.verify === "mismatch"
            ? new Uint8Array([...PDF_BYTES, 0x01])
            : PDF_BYTES,
          contentType: "application/pdf",
        }),
      broadcast: ((_config, messages: readonly RealtimeMessage[]) => {
        recorded.broadcast = messages;
        return Promise.resolve(true);
      }) as typeof import("../realtime.ts").broadcastRealtime,
    },
    recorded,
  };
}

async function call(
  route: "emit-report" | "report",
  options: Parameters<typeof makeRequest>[1] = {},
  fake: FakeOptions = {},
): Promise<{
  response: Response;
  payload: Record<string, unknown>;
  recorded: Recorded;
}> {
  const { deps, recorded } = makeDeps(fake);
  const handler = createReportHandler(CONFIG, deps);
  const path = `/ef-07-report/diagnostics/${DIAG_ID}/${route}`;
  const response = await handler(
    route === "report"
      ? await makeRequest(null, { ...options, method: "GET" }, path)
      : await makeRequest({}, options, path),
  );
  const payload = await response.json() as Record<string, unknown>;
  return { response, payload, recorded };
}

function errorOf(payload: Record<string, unknown>): {
  code: string;
  details?: Record<string, unknown>;
} {
  return payload.error as { code: string; details?: Record<string, unknown> };
}

Deno.test("EF-07 emit 200: PDF, PUT R2, RPC, URL 900 s, matriz y post-commit", async () => {
  const { response, payload, recorded } = await call("emit-report", {
    origin: "https://app.example",
    idempotencyKey: "11111111-1111-4111-8111-111111111111",
  }, {
    rpc: {
      ok: true,
      data: {
        reporte: {
          document_id: DOC_ID,
          folio: "MDOHI-2026-001-R1",
          emitido_en: "2026-11-28T18:00:00Z",
        },
      },
    },
  });
  assertEquals(response.status, 200);
  assertEquals(payload.diagnostic_id, DIAG_ID);
  const reporte = payload.reporte as Record<string, unknown>;
  assertEquals(reporte.document_id, DOC_ID);
  assertEquals(reporte.folio, "MDOHI-2026-001-R1");
  assertEquals(reporte.url_prefirmada_15min, URL_PREFIRMADA);
  const matriz = payload.matriz as Array<{ ok: boolean }>;
  assertEquals(matriz.length, 10);
  assertEquals(recorded.uploads.length, 1);
  assertEquals(recorded.uploads[0].contentType, "application/pdf");
  assertEquals(recorded.presigns[0].ttl, 900);
  assertEquals(recorded.rpcCalls[0].fn, "fn_emit_report");
  assertEquals(recorded.rpcCalls[0].args.p_user_id, USER_EQUIPO);
  assertEquals(recorded.notifications.length, 1);
  assertEquals(recorded.notifications[0].kind, "firma");
  assertEquals(recorded.broadcast[0].event, "report_emitted");
});

Deno.test("EF-07 emit idempotente: ya reportado no regenera PDF/R2/RPC y re-prefirma", async () => {
  const { response, payload, recorded } = await call("emit-report", {}, {
    state: { estado: "reportado", reporteDocumentId: DOC_ID },
  });
  assertEquals(response.status, 200);
  assertEquals(recorded.uploads.length, 0);
  assertEquals(recorded.rpcCalls.length, 0);
  assertEquals(recorded.presigns.length, 1);
  assertEquals(
    (payload.reporte as Record<string, unknown>).url_prefirmada_15min,
    URL_PREFIRMADA,
  );
});

Deno.test("EF-07 GET report: reportado devuelve metadatos + URL fresca; no reportado ⇒ CONFLICT_STATE", async () => {
  const ok = await call("report", {}, {
    state: { estado: "reportado", reporteDocumentId: DOC_ID },
  });
  assertEquals(ok.response.status, 200);
  assertEquals(
    (ok.payload.reporte as Record<string, unknown>).url_prefirmada_15min,
    URL_PREFIRMADA,
  );
  assertEquals(ok.recorded.presigns.length, 1);

  const conflict = await call("report", {}, {
    state: { estado: "activo", reporteDocumentId: null },
  });
  assertEquals(conflict.response.status, 409);
  assertEquals(errorOf(conflict.payload).code, "CONFLICT_STATE");
});

Deno.test("EF-07 emit 409: matriz incompleta con details.faltantes (sin R2)", async () => {
  const { response, payload, recorded } = await call("emit-report", {}, {
    matrix: matrix(false),
  });
  assertEquals(response.status, 409);
  assertEquals(
    errorOf(payload).code,
    "GATE_REPORTE_INCOMPLETO",
  );
  const faltantes = errorOf(payload).details?.faltantes as string[];
  assertEquals(faltantes, ["Requisito 10"]);
  assertEquals(recorded.uploads.length, 0);
  assertEquals(recorded.rpcCalls.length, 1);
  assertEquals(recorded.rpcCalls[0].fn, "fn_audit_write");
});

Deno.test("EF-07 emit 409: R5 ausente y fase/estado inválidos", async () => {
  const noR5 = await call("emit-report", {}, { r5: null });
  assertEquals(noR5.response.status, 409);
  assertEquals(errorOf(noR5.payload).code, "GATE_FICHA");

  const fase = await call("emit-report", {}, {
    state: { faseActual: 5, estado: "activo" },
  });
  assertEquals(fase.response.status, 409);
  assertEquals(errorOf(fase.payload).code, "CONFLICT_STATE");

  const estado = await call("emit-report", {}, {
    state: { faseActual: 6, estado: "borrador" },
  });
  assertEquals(estado.response.status, 409);
});

Deno.test("EF-07 403/401: equipo, observador, otro tenant, inexistente y sin token", async () => {
  const equipo = await call("emit-report", {}, { role: "equipo" });
  assertEquals(equipo.response.status, 403);
  assertEquals(errorOf(equipo.payload).code, "FORBIDDEN_ROLE");

  const observador = await call("emit-report", {}, { role: "observador" });
  assertEquals(observador.response.status, 403);

  const otherTenant = await call("report", {}, {
    state: { organizationId: OTHER_ORG_ID },
  });
  assertEquals(otherTenant.response.status, 403);

  const nonExistent = await call("emit-report", {}, { state: null });
  assertEquals(nonExistent.response.status, 403);

  const noToken = await call("emit-report", { token: null });
  assertEquals(noToken.response.status, 401);
});

Deno.test("EF-07 409/422: conflicto de RPC e Idempotency-Key inválida", async () => {
  const conflict = await call("emit-report", {}, {
    rpc: { ok: false, code: "CONFLICT_STATE", details: { motivo: "x" } },
  });
  assertEquals(conflict.response.status, 409);
  assertEquals(errorOf(conflict.payload).code, "CONFLICT_STATE");

  const invalid = await call("emit-report", { idempotencyKey: "no-uuid" });
  assertEquals(invalid.response.status, 422);
  assertEquals(
    errorOf(invalid.payload).code,
    "VALIDATION_IDEMPOTENCY_KEY",
  );
});

Deno.test("EF-07 422: objeto R2 faltante o corrupto no llama RPC (SEC-PR83-02)", async () => {
  for (const verify of ["missing", "mismatch"] as const) {
    const { response, payload, recorded } = await call("emit-report", {}, {
      verify,
    });
    assertEquals(response.status, 422);
    assertEquals(errorOf(payload).code, "VALIDATION_FILE");
    assertEquals(recorded.rpcCalls.length, 0);
    assertEquals(recorded.uploads.length, 1);
  }
});

Deno.test("EF-07 GET 409: documento de otro diagnóstico no se prefirma (SEC-PR83-03)", async () => {
  const { response, payload, recorded } = await call("report", {}, {
    state: { estado: "reportado", reporteDocumentId: DOC_ID },
    document: { diagnosticId: OTHER_DIAG },
  });
  assertEquals(response.status, 409);
  assertEquals(errorOf(payload).code, "CONFLICT_STATE");
  assertEquals(recorded.presigns.length, 0);
});

Deno.test("EF-07 emit 409: reporteEmitible AND exige todos los ok (m1)", async () => {
  const rows = matrix().map((row, index) =>
    index === 9 ? { ...row, reporteEmitible: true, ok: false } : row
  );
  const { response, payload, recorded } = await call("emit-report", {}, {
    matrix: rows,
  });
  assertEquals(response.status, 409);
  assertEquals(errorOf(payload).code, "GATE_REPORTE_INCOMPLETO");
  assertEquals(recorded.uploads.length, 0);
});

Deno.test("EF-07 U4: checklist de aceptación incompleto bloquea la emisión", async () => {
  const { deps, recorded } = makeDeps({ acceptancePending: ["Anexos I–V"] });
  const handler = createReportHandler(CONFIG, deps);
  const response = await handler(
    await makeRequest({}, {
      method: "POST",
      path: `/ef-07-report/diagnostics/${DIAG_ID}/emit-report`,
    }),
  );
  assertEquals(response.status, 409);
  const payload = await response.json();
  assertEquals(errorOf(payload).code, "GATE_REPORTE_INCOMPLETO");
  assertEquals(
    errorOf(payload).details?.criterios_pendientes,
    ["Anexos I–V"],
  );
  assertEquals(recorded.uploads.length, 0);
});

Deno.test("EF-07 P2-01: no compensa automáticamente tras HEAD/RPC fallidos (reconciliación B3)", async () => {
  const missing = await call("emit-report", {}, { verify: "missing" });
  assertEquals(missing.response.status, 422);
  assertEquals(missing.recorded.deletes.length, 0);

  const rpcFail = await call("emit-report", {}, {
    rpc: { ok: false, code: "CONFLICT_STATE" },
  });
  assertEquals(rpcFail.response.status, 409);
  assertEquals(rpcFail.recorded.deletes.length, 0);

  const success = await call("emit-report", {}, {});
  assertEquals(success.response.status, 200);
  assertEquals(success.recorded.deletes.length, 0);
});

Deno.test("EF-07 P2-01: register concurrente gana entre check y delete ⇒ no borra", async () => {
  const { response, recorded } = await call("emit-report", {}, {
    verify: "missing",
    // Primera relectura false; la segunda (justo antes del DELETE) ya ve la fila.
    referencedSequence: [false, true],
  });
  assertEquals(response.status, 422);
  assertEquals(recorded.deletes.length, 0);
});

Deno.test("EF-07 P2-01: no borra si documents/reporte_emissions ya referencia", async () => {
  const { response, recorded } = await call("emit-report", {}, {
    verify: "missing",
    referenced: true,
  });
  assertEquals(response.status, 422);
  assertEquals(recorded.deletes.length, 0);
});

Deno.test("EF-07: CORS preflight y ruta desconocida", async () => {
  const { deps } = makeDeps();
  const handler = createReportHandler(CONFIG, deps);
  const preflight = await handler(
    await makeRequest(null, {
      method: "OPTIONS",
      origin: "https://app.example",
    }, `/ef-07-report/diagnostics/${DIAG_ID}/emit-report`),
  );
  assertEquals(preflight.status, 204);
  assertEquals(
    preflight.headers.get("access-control-allow-origin"),
    "https://app.example",
  );

  const notFound = await handler(
    await makeRequest({}, {}, "/ef-07-report/otra"),
  );
  assertEquals(notFound.status, 404);
});
