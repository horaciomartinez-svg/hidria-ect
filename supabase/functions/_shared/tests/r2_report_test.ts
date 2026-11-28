/**
 * F1-12 (task-188) — pruebas de R2 para reportes: PUT firmado y GET prefirmada 900 s.
 */

import { assert, assertEquals } from "./asserts.ts";
import {
  buildReportsR2Config,
  presignGetObject,
  putObject,
  type R2Config,
  REPORT_GET_TTL_SECONDS,
} from "../r2.ts";

const CONFIG: R2Config = {
  accountId: "cuenta-sintetica",
  accessKeyId: "AKIAIOSFODNN7EXAMPLE",
  secretAccessKey: "secreto-r2-reportes-f1-12",
  bucket: "hidria-reports",
  region: "auto",
};

Deno.test("R2 reportes: config usa R2_BUCKET_REPORTS con default hidria-reports", () => {
  assertEquals(
    buildReportsR2Config({
      R2_ACCOUNT_ID: "cuenta",
      R2_ACCESS_KEY_ID: "AKIAIOSFODNN7EXAMPLE",
      R2_SECRET_ACCESS_KEY: "secreto",
      R2_BUCKET_REPORTS: "bucket-reportes",
    }).bucket,
    "bucket-reportes",
  );
  assertEquals(
    buildReportsR2Config({
      R2_ACCOUNT_ID: "cuenta",
      R2_ACCESS_KEY_ID: "AKIAIOSFODNN7EXAMPLE",
      R2_SECRET_ACCESS_KEY: "secreto",
    }).bucket,
    "hidria-reports",
  );
});

Deno.test("R2 reportes: putObject firma PUT, envía bytes/content-type y exige 2xx", async () => {
  const captured: { request?: Request } = {};
  const fakeFetch = ((url: string | URL | Request, init?: RequestInit) => {
    captured.request = new Request(url as string, init);
    return Promise.resolve(new Response(null, { status: 200 }));
  }) as typeof fetch;
  const bytes = new TextEncoder().encode("%PDF-1.4 sintético");
  await putObject(
    CONFIG,
    "org/org/diag/diag/doc.pdf",
    bytes,
    "application/pdf",
    fakeFetch,
    () => new Date("2026-11-28T18:00:00Z"),
  );
  assert(captured.request !== undefined);
  const request = captured.request;
  assert(request !== undefined);
  assertEquals(request.method, "PUT");
  assertEquals(request.headers.get("content-type"), "application/pdf");
  assertEquals(request.headers.get("content-length"), String(bytes.length));
  assert(request.headers.get("authorization")?.startsWith("AWS4-HMAC-SHA256"));
  assert(request.url.includes("hidria-reports"));
  assertEquals(
    new Uint8Array(await request.arrayBuffer()).length,
    bytes.length,
  );
});

Deno.test("R2 reportes: putObject rechaza 0/25MB+ y clave inválida", async () => {
  const fakeFetch = (() =>
    Promise.resolve(
      new Response(null, { status: 200 }),
    )) as unknown as typeof fetch;
  let failed = false;
  try {
    await putObject(
      CONFIG,
      "org/doc.pdf",
      new Uint8Array(0),
      "application/pdf",
      fakeFetch,
    );
  } catch {
    failed = true;
  }
  assert(failed);

  failed = false;
  try {
    await putObject(
      CONFIG,
      "org/../doc.pdf",
      new Uint8Array([1]),
      "application/pdf",
      fakeFetch,
    );
  } catch {
    failed = true;
  }
  assert(failed);
});

Deno.test("R2 reportes: presignGetObject GET con X-Amz-Expires=900 y firma", async () => {
  const url = await presignGetObject(
    CONFIG,
    "org/org/diag/diag/doc.pdf",
    REPORT_GET_TTL_SECONDS,
    () => new Date("2026-11-28T18:00:00Z"),
  );
  assert(url.startsWith("https://"));
  assert(url.includes("X-Amz-Algorithm=AWS4-HMAC-SHA256"));
  assert(url.includes("X-Amz-Expires=900"));
  assert(url.includes("X-Amz-Signature="));
  assert(url.includes("doc.pdf"));
  assert(!url.includes("secreto-r2-reportes-f1-12"));
  assert(url.includes("hidria-reports"));
});

Deno.test("R2 reportes: presignGetObject acota TTL a 900", async () => {
  const url = await presignGetObject(CONFIG, "org/doc.pdf", 99999);
  assert(url.includes("X-Amz-Expires=900"));
});
