/** HIDRIA — wiring de runtime EF-06 v2 (U2). */

import { createEfRuntime } from "./ef_runtime.ts";
import type { IvohV2Client, IvohV2Config, IvohV2Deps } from "./ivoh_v2.ts";

export interface IvohV2Runtime {
  readonly config: IvohV2Config;
  readonly deps: IvohV2Deps;
}

export function createIvohV2Runtime(
  env: Record<string, string | undefined> = Deno.env.toObject(),
  fetchImpl: typeof fetch = fetch,
): IvohV2Runtime {
  const runtime = createEfRuntime(env, fetchImpl);
  return {
    config: { auth: runtime.config.auth, cors: runtime.config.cors },
    deps: { client: runtime.client as unknown as IvohV2Client },
  };
}
