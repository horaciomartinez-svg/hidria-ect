/**
 * HIDRIA — Edge Function EF-10: dictamen de laboratorio (M7).
 * Contrato ADR-019/docs/04; task-215 (F1-14). Lógica en `_shared/lab_actions.ts`.
 */

import { createLabHandler } from "../_shared/lab_actions.ts";
import { createLabRuntime } from "../_shared/lab_runtime.ts";

const runtime = createLabRuntime();

Deno.serve(createLabHandler(runtime.config, runtime.deps));
