/**
 * F1-12 (task-188) — SEC-PR83-01: el resumen del reporte filtra laboratorio/custodia
 * por los sample_id del diagnóstico (no cross-tenant).
 */

import { assert, assertEquals } from "./asserts.ts";
import { createServiceClient } from "../db.ts";

const DIAG_ID = "d1000000-0000-4000-8000-000000000001";
const ORG_ID = "a1000000-0000-4000-8000-000000000001";

function jsonFetch(
  handler: (url: string) => unknown,
): typeof fetch {
  return ((input: string | URL | Request) => {
    const url = typeof input === "string" ? input : input.toString();
    return Promise.resolve(
      new Response(JSON.stringify(handler(url)), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  }) as typeof fetch;
}

Deno.test("SEC-PR83-01: lab_results/custody filtrados por sample_id del diagnóstico", async () => {
  const urls: string[] = [];
  const fetchImpl = jsonFetch((url) => {
    urls.push(url);
    const path = new URL(url).pathname;
    if (path.endsWith("/rest/v1/diagnostics")) {
      return [{
        company_id: null,
        organization_id: ORG_ID,
        cat_estado: "validado_r2",
        brecha_pct: 5,
        fecha_inicio: "2026-01-01",
      }];
    }
    if (path.endsWith("/rest/v1/iih_assets")) return [];
    if (path.endsWith("/rest/v1/samples")) return [{ id: "s1" }];
    if (path.endsWith("/rest/v1/v_ivoh_score")) return [];
    if (path.endsWith("/rest/v1/logbook_entries")) return [];
    if (path.endsWith("/rest/v1/alternatives")) return [];
    if (path.endsWith("/rest/v1/action_plans")) return [];
    if (path.endsWith("/rest/v1/milestone_reprogramming")) return [];
    if (path.endsWith("/rest/v1/action_plan_items")) return [];
    if (path.endsWith("/rest/v1/water_balances")) return [];
    if (path.endsWith("/rest/v1/companies")) return [];
    if (path.endsWith("/rest/v1/organizations")) return [];
    if (path.endsWith("/rest/v1/custody_transfers")) {
      return [
        { sample_id: "s1", firma: "firma-1" },
        { sample_id: "s1", firma: "firma-2" },
        { sample_id: "s1", firma: "firma-3" },
        { sample_id: "s2", firma: "firma-ajena" },
      ];
    }
    if (path.endsWith("/rest/v1/lab_results")) {
      return [
        { id: "l1", dictamen: "conforme", sample_id: "s1" },
        { id: "l2", dictamen: "conforme-ajeno", sample_id: "s2" },
      ];
    }
    throw new Error("URL inesperada: " + url);
  });
  const client = createServiceClient({
    SUPABASE_URL: "https://test.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
  }, fetchImpl);
  const summary = await client.fetchReportSummary!(DIAG_ID);
  assertEquals(summary.muestras, 1);
  assertEquals(summary.resultadosLab, 1);
  assertEquals(summary.custodiaCompleta, 1);

  const labUrl = urls.find((url) => url.includes("/lab_results"));
  const custodyUrl = urls.find((url) => url.includes("/custody_transfers"));
  assert(labUrl !== undefined && custodyUrl !== undefined);
  assert(labUrl.includes("sample_id=in.(s1)"));
  assert(custodyUrl.includes("sample_id=in.(s1)"));
  assert(!labUrl.includes("s2"));
});
