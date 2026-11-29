/**
 * P2-01/B1 — `deleteObject` R2: SigV4 DELETE, idempotencia 404 y clave validada.
 * Sin red.
 */

import { assertEquals } from "./asserts.ts";
import { ApiError } from "../errors.ts";
import { deleteObject, type R2Config } from "../r2.ts";

const CONFIG: R2Config = {
  accountId: "cuenta-sintetica",
  accessKeyId: "AKIAIOSFODNN7EXAMPLE",
  secretAccessKey: "secreto-r2-sintetico-p2-01",
  bucket: "hidria-reports",
  region: "auto",
};

const FIXED_NOW = () => new Date("2026-11-29T12:00:00Z");
const SCOPE = {
  organizationId: "00000000-0000-4000-8000-000000000001",
  diagnosticId: "d1000000-0000-4000-8000-000000000001",
};

interface Call {
  url: string;
  init: RequestInit;
}

function fakeFetch(status: number): { fetchImpl: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetchImpl = ((input: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: typeof input === "string" ? input : input.toString(),
      init: init ?? {},
    });
    return Promise.resolve(new Response(null, { status }));
  }) as typeof fetch;
  return { fetchImpl, calls };
}

Deno.test("deleteObject: firma DELETE y devuelve deleted", async () => {
  const { fetchImpl, calls } = fakeFetch(204);
  const result = await deleteObject(
    CONFIG,
    "org/00000000-0000-4000-8000-000000000001/diag/d1000000-0000-4000-8000-000000000001/a1000000-0000-4000-8000-000000000001.pdf",
    SCOPE,
    fetchImpl,
    FIXED_NOW,
  );
  assertEquals(result, "deleted");
  assertEquals(calls.length, 1);
  assertEquals(calls[0].init.method, "DELETE");
  const headers = new Headers(calls[0].init.headers);
  assertEquals(
    headers.get("authorization")?.startsWith("AWS4-HMAC-SHA256 Credential="),
    true,
  );
  assertEquals(
    calls[0].url.includes(
      "hidria-reports/org/00000000-0000-4000-8000-000000000001/diag/d1000000-0000-4000-8000-000000000001/a1000000-0000-4000-8000-000000000001.pdf",
    ),
    true,
  );
});

Deno.test("deleteObject: 404 es idempotente (not_found)", async () => {
  const { fetchImpl } = fakeFetch(404);
  assertEquals(
    await deleteObject(
      CONFIG,
      "org/00000000-0000-4000-8000-000000000001/diag/d1000000-0000-4000-8000-000000000001/a1000000-0000-4000-8000-000000000001.pdf",
      SCOPE,
      fetchImpl,
      FIXED_NOW,
    ),
    "not_found",
  );
});

Deno.test("deleteObject: error R2 ⇒ INTERNAL_ERROR saneado", async () => {
  const { fetchImpl } = fakeFetch(500);
  const error = await (async () => {
    try {
      await deleteObject(
        CONFIG,
        "org/00000000-0000-4000-8000-000000000001/diag/d1000000-0000-4000-8000-000000000001/a1000000-0000-4000-8000-000000000001.pdf",
        SCOPE,
        fetchImpl,
        FIXED_NOW,
      );
      return null;
    } catch (caught) {
      return caught;
    }
  })();
  assertEquals(error instanceof ApiError, true);
  assertEquals((error as ApiError).code, "INTERNAL_ERROR");
  assertEquals((error as ApiError).message.includes("compensar"), true);
  assertEquals((error as ApiError).message.includes("a1000000"), false);
});

Deno.test("deleteObject: clave inválida no llama a la red", async () => {
  const { fetchImpl, calls } = fakeFetch(204);
  for (
    const key of [
      "",
      "../otro.pdf",
      "org//x.pdf",
      "org\\x.pdf",
    ]
  ) {
    let caught: unknown = null;
    try {
      await deleteObject(CONFIG, key, SCOPE, fetchImpl, FIXED_NOW);
    } catch (error) {
      caught = error;
    }
    assertEquals(caught instanceof ApiError, true);
    assertEquals((caught as ApiError).code, "INTERNAL_ERROR");
  }
  assertEquals(calls.length, 0);
});

Deno.test("deleteObject: key de otro tenant con scope ⇒ error sin red", async () => {
  const { fetchImpl, calls } = fakeFetch(204);
  let caught: unknown = null;
  try {
    await deleteObject(
      CONFIG,
      "org/99999999-9999-4999-8999-999999999999/diag/d1000000-0000-4000-8000-000000000001/a1000000-0000-4000-8000-000000000001.pdf",
      SCOPE,
      fetchImpl,
      FIXED_NOW,
    );
  } catch (error) {
    caught = error;
  }
  assertEquals(caught instanceof ApiError, true);
  assertEquals((caught as ApiError).code, "INTERNAL_ERROR");
  assertEquals(calls.length, 0);
});
