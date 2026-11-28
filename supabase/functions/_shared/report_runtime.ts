/**
 * HIDRIA — wiring de runtime de EF-07 (`reporte`, task-188).
 */

import { createEfRuntime } from "./ef_runtime.ts";
import {
  type ReportClient,
  type ReportConfig,
  type ReportDeps,
} from "./report_handler.ts";
import { buildReportsR2Config } from "./r2.ts";

export interface ReportRuntime {
  readonly config: ReportConfig;
  readonly deps: ReportDeps;
}

export function createReportRuntime(
  env: Record<string, string | undefined> = Deno.env.toObject(),
  fetchImpl: typeof fetch = fetch,
): ReportRuntime {
  const runtime = createEfRuntime(env, fetchImpl);
  return {
    config: {
      auth: runtime.config.auth,
      cors: runtime.config.cors,
      realtime: runtime.config.realtime,
      r2Reports: buildReportsR2Config(env),
    },
    deps: { client: runtime.client as unknown as ReportClient },
  };
}
