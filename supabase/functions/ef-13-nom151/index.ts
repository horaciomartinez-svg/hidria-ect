/**
 * HIDRIA — EF-13: firma electrónica NOM-151 del reporte emitido.
 * Contrato docs/04 §EF-13; lógica en `_shared/nom151.ts`. Flag `NOM151_ENABLED`.
 */

import { createNom151Handler } from "../_shared/nom151.ts";
import { createNom151Runtime } from "../_shared/nom151_runtime.ts";

const runtime = createNom151Runtime();

Deno.serve(createNom151Handler(runtime.config, { client: runtime.client }));
