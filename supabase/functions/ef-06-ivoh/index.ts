/**
 * HIDRIA — Edge Function EF-06 v2: cuestionario IVOH por áreas (U2).
 * Acciones: save-answer, factor-detail y validate-r4.
 */

import { createIvohV2Handler } from "../_shared/ivoh_v2.ts";
import { createIvohV2Runtime } from "../_shared/ivoh_v2_runtime.ts";

const runtime = createIvohV2Runtime();

Deno.serve(createIvohV2Handler(runtime.config, runtime.deps));
