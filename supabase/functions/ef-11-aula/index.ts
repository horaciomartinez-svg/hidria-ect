/**
 * HIDRIA — Edge Function EF-11: Aula MD-OHI (M12).
 * Contrato docs/04 §EF-11 + TD-7. Lógica en `_shared/aula_actions.ts`.
 */

import { createAulaHandler } from "../_shared/aula_actions.ts";
import { createAulaRuntime } from "../_shared/aula_runtime.ts";

const runtime = createAulaRuntime();

Deno.serve(createAulaHandler(runtime.config, runtime.deps));
