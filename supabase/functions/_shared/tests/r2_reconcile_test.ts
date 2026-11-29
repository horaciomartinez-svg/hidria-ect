/**
 * P2-01/B3 — reconciliación dry-run: solo candidatos válidos, >24 h y no referenciados.
 */

import { assertEquals } from "./asserts.ts";
import { findOrphanCandidates, type R2ListedObject } from "../r2_reconcile.ts";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

function object(key: string, ageMs: number): R2ListedObject {
  return { key, lastModified: NOW - ageMs, sizeBytes: 10 };
}

const ORG = "00000000-0000-4000-8000-000000000001";
const DIAG = "d1000000-0000-4000-8000-000000000001";
const DOC = "a1000000-0000-4000-8000-000000000001";

Deno.test("reconcile: devuelve solo huérfanos >24 h con key válida", () => {
  const objects = [
    object(`org/${ORG}/diag/${DIAG}/${DOC}.pdf`, 2 * DAY),
    object(
      `org/${ORG}/diag/${DIAG}/b1000000-0000-4000-8000-000000000001.pdf`,
      2 * DAY,
    ),
    object(
      `org/${ORG}/diag/${DIAG}/c1000000-0000-4000-8000-000000000001.pdf`,
      1000,
    ),
    object("tmp/suelto.pdf", 2 * DAY),
  ];
  const referenced = new Set([
    `org/${ORG}/diag/${DIAG}/${DOC}.pdf`,
  ]);
  assertEquals(
    findOrphanCandidates(objects, referenced, { now: NOW }),
    [`org/${ORG}/diag/${DIAG}/b1000000-0000-4000-8000-000000000001.pdf`],
  );
});

Deno.test("reconcile: nunca marca referenciados ni keys fuera de layout", () => {
  const key = `org/${ORG}/diag/${DIAG}/${DOC}.pdf`;
  assertEquals(
    findOrphanCandidates([object(key, 9 * DAY)], new Set([key]), { now: NOW }),
    [],
  );
  assertEquals(
    findOrphanCandidates([object("org/x/diag/y/z.pdf", 9 * DAY)], new Set(), {
      now: NOW,
    }),
    [],
  );
});

Deno.test("reconcile: respeta minimumAgeMs configurable", () => {
  const key = `org/${ORG}/diag/${DIAG}/${DOC}.pdf`;
  assertEquals(
    findOrphanCandidates([object(key, 2 * 60 * 60 * 1000)], new Set(), {
      now: NOW,
      minimumAgeMs: 60 * 60 * 1000,
    }),
    [key],
  );
});
