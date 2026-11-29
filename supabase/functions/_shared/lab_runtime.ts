/**
 * HIDRIA — wiring de runtime de EF-10 (`dictamen`, task-215).
 */

import { createEfRuntime } from "./ef_runtime.ts";
import type { LabClient, LabConfig, LabDeps } from "./lab_actions.ts";

export interface LabRuntime {
  readonly config: LabConfig;
  readonly deps: LabDeps;
}

export function createLabRuntime(
  env: Record<string, string | undefined> = Deno.env.toObject(),
  fetchImpl: typeof fetch = fetch,
): LabRuntime {
  const runtime = createEfRuntime(env, fetchImpl);
  return {
    config: {
      auth: runtime.config.auth,
      cors: runtime.config.cors,
      realtime: runtime.config.realtime,
    },
    deps: { client: runtime.client as unknown as LabClient },
  };
}
