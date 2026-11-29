import { assert } from "./asserts.ts";
import { createEfRuntimeConfig } from "../ef_runtime.ts";
import { createRuntimeDocumentsConfig } from "../documents_runtime.ts";

const ENV = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-sintetico",
  R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  R2_ACCESS_KEY_ID: "AKIDTEST",
  R2_SECRET_ACCESS_KEY: "secret-test",
  R2_BUCKET_DOCS: "hidria-docs",
};

Deno.test("SEC-PR99-02: EF runtime sin SUPABASE_JWT_SECRET configura JWKS y no lanza", () => {
  const config = createEfRuntimeConfig(ENV);
  assert(config.auth.verify !== undefined);
  assert(config.auth.jwtSecret === undefined);
});

Deno.test("SEC-PR99-02: documents runtime sin secreto HMAC configura JWKS y no lanza", () => {
  const config = createRuntimeDocumentsConfig(ENV);
  assert(config.auth.verify !== undefined);
  assert(config.auth.jwtSecret === undefined);
});
