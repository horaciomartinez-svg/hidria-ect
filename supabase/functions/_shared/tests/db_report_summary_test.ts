/** F3-01 — integración de fetchReportSummary (mapeo real NOM/custodia/plan). */
import { assertEquals } from "./asserts.ts";
import { createServiceClient } from "../db.ts";

const DIAG_ID = "d1000000-0000-4000-8000-000000000001";
const ORG_ID = "00000000-0000-4000-8000-000000000001";
const SAMPLE_ID = "s1000000-0000-4000-8000-000000000001";

const RESPONSES: Array<[string, unknown]> = [
  ["diagnostics?", [{
    company_id: "c1000000-0000-4000-8000-000000000001",
    organization_id: ORG_ID,
    cat_estado: "validado_r2",
    brecha_pct: 4.2,
    fecha_inicio: "2026-01-01",
    semaforo_atraso: "amarillo",
    proximo_hito: "R1 · 2026-02-01",
  }]],
  ["iih_assets?", [{ verificado_v1: true }, { verificado_v1: false }]],
  ["samples?", [{ id: SAMPLE_ID }]],
  ["v_ivoh_score?", [{ ivoh: 7.1, semaforo: "amarillo" }]],
  ["logbook_entries?", [{ clave: "R1", estado: "cerrada" }, {
    clave: "R2",
    estado: "abierta",
  }]],
  ["alternatives?", [{ validado_r4: true }]],
  ["action_plans?", [{ id: "plan-1" }]],
  ["milestone_reprogramming?", [{ id: 1 }, { id: 2 }]],
  ["companies?", [{ name: "Empresa" }]],
  ["organizations?", [{ nombre: "SRHDS" }]],
  ["water_balances?", [{ estado: "validado_r3" }]],
  ["custody_transfers?", [
    { sample_id: SAMPLE_ID, secuencia: 1, firma: "a".repeat(64) },
    { sample_id: SAMPLE_ID, secuencia: 2, firma: "b".repeat(64) },
    { sample_id: SAMPLE_ID, secuencia: 3, firma: "c".repeat(64) },
  ]],
  ["lab_results?", [{
    id: "lr-1",
    dictamen: "cumple",
    param_code: "SST",
    limite_aplicable: 40,
    norma_ref: "NOM-001",
    dictamen_estado: "cumple",
    sample_id: SAMPLE_ID,
  }]],
  ["action_plan_items?", [{ estado: "completada" }, { estado: "pendiente" }]],
];

function fakeFetch(): typeof fetch {
  return ((input: RequestInfo | URL) => {
    const url = String(input);
    const entry = RESPONSES.find(([needle]) => url.includes(needle));
    const body = entry === undefined ? [] : entry[1];
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
  }) as typeof fetch;
}

Deno.test("fetchReportSummary mapea NOM, custodia y plan reales", async () => {
  const client = createServiceClient({
    SUPABASE_URL: "https://test.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-key-sintetica",
  }, fakeFetch());
  const summary = await client.fetchReportSummary!(DIAG_ID);
  assertEquals(summary.nom!.length, 1);
  assertEquals(summary.nom![0].paramCode, "SST");
  assertEquals(summary.nom![0].estado, "cumple");
  assertEquals(summary.custodias!.length, 3);
  assertEquals(summary.custodiaCompleta, 1);
  assertEquals(summary.planAcciones, 2);
  assertEquals(summary.planCompletadas, 1);
  assertEquals(summary.avancePlan, 50);
  assertEquals(summary.semaforoAtraso, "amarillo");
  assertEquals(summary.reprogramaciones, 2);
  assertEquals(summary.resultadosLab, 1);
});
