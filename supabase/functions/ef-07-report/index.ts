/**
 * HIDRIA — Edge Function EF-07: Reporte de Diagnóstico (M9).
 * Contrato ADR-017/docs/04; task-188 (F1-12). Lógica en `_shared/report_handler.ts`.
 */

import { createReportHandler } from "../_shared/report_handler.ts";
import { createReportRuntime } from "../_shared/report_runtime.ts";

const runtime = createReportRuntime();

Deno.serve(createReportHandler(runtime.config, runtime.deps));
