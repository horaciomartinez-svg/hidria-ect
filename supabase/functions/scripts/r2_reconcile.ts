/**
 * P2-01/B3 — job dry-run de reconciliación R2.
 *
 * Uso:
 *   deno run --allow-env supabase/functions/scripts/r2_reconcile.ts < input.json
 *
 * `input.json`: `{ "objects": [{"key","lastModified","sizeBytes"}], "referencedKeys": [...],
 * "now"?: ISO, "minimumAgeHours"?: number }`
 *
 * **No borra**: imprime candidatos para revisión/auditoría. El borrado operativo se hace
 * solo tras revisión humana y con el runbook docs/07 §5.8; nunca sobre objetos referenciados.
 */

import {
  findOrphanCandidates,
  type R2ListedObject,
} from "../_shared/r2_reconcile.ts";

interface Input {
  objects?: unknown;
  referencedKeys?: unknown;
  now?: unknown;
  minimumAgeHours?: unknown;
}

function fail(message: string): never {
  console.error(JSON.stringify({ error: message }));
  Deno.exit(2);
}

const raw = await new Response(Deno.stdin.readable).text();
let input: Input;
try {
  input = JSON.parse(raw) as Input;
} catch {
  fail("input_no_json");
}
if (!Array.isArray(input.objects) || !Array.isArray(input.referencedKeys)) {
  fail("input_incompleto");
}
const now = typeof input.now === "string" ? Date.parse(input.now) : Date.now();
if (!Number.isFinite(now)) fail("now_invalido");
const ageHours = typeof input.minimumAgeHours === "number"
  ? input.minimumAgeHours
  : 24;
if (!Number.isFinite(ageHours) || ageHours < 0 || ageHours > 24 * 365) {
  fail("minimumAgeHours_invalido");
}
const objects: R2ListedObject[] = [];
for (const item of input.objects) {
  if (typeof item !== "object" || item === null) continue;
  const row = item as Record<string, unknown>;
  const key = typeof row.key === "string" ? row.key : "";
  const lastModified = typeof row.lastModified === "number"
    ? row.lastModified
    : typeof row.lastModified === "string"
    ? Date.parse(row.lastModified)
    : NaN;
  const sizeBytes = typeof row.sizeBytes === "number" ? row.sizeBytes : 0;
  if (key.length === 0 || !Number.isFinite(lastModified)) continue;
  objects.push({ key, lastModified, sizeBytes });
}
const referenced = new Set(
  input.referencedKeys.filter((key): key is string => typeof key === "string"),
);
const candidates = findOrphanCandidates(objects, referenced, {
  now,
  minimumAgeMs: ageHours * 60 * 60 * 1000,
});
console.log(JSON.stringify(
  {
    dry_run: true,
    scanned: objects.length,
    referenced: referenced.size,
    candidates,
  },
  null,
  2,
));
