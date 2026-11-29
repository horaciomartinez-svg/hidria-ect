/**
 * P2-01/B3 — reconciliación de objetos R2 huérfanos (dry-run).
 *
 * No borra: clasifica candidatos para que un operador los revise. Un objeto es huérfano
 * solo si no está referenciado por `documents`/`report_emissions`/evidencias y supera la
 * edad mínima. La key se valida con el mismo layout que `deleteObject`.
 */

export interface R2ListedObject {
  readonly key: string;
  /** epoch ms de `lastModified`. */
  readonly lastModified: number;
  readonly sizeBytes: number;
}

export interface ReconcileOptions {
  readonly now: number;
  /** Edad mínima para no borrar objetos recién subidos (default 24 h). */
  readonly minimumAgeMs?: number;
}

const KEY_PATTERN =
  /^org\/[0-9a-f-]{36}\/diag\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.[a-z0-9]{1,10}$/i;

/** Devuelve las keys candidatas (ordenadas) sin borrar nada. */
export function findOrphanCandidates(
  objects: readonly R2ListedObject[],
  referencedKeys: ReadonlySet<string>,
  options: ReconcileOptions,
): string[] {
  const maxAge = options.minimumAgeMs ?? 24 * 60 * 60 * 1000;
  return objects
    .filter((object) => {
      if (!KEY_PATTERN.test(object.key)) return false;
      if (referencedKeys.has(object.key)) return false;
      if (!Number.isFinite(object.lastModified)) return false;
      return options.now - object.lastModified > maxAge;
    })
    .map((object) => object.key)
    .sort();
}
