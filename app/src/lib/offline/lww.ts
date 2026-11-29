/**
 * P2-03 — Last-Write-Wins **por campo**.
 *
 * Cada campo lleva su propia marca de tiempo (ms, reloj del dispositivo). En empate gana
 * el valor local (determinista, visible como conflicto). El merge nunca pisa en silencio
 * un campo con timestamp mayor del servidor.
 */

export interface FieldStamp<T = unknown> {
  value: T;
  updatedAt: number;
}

export type FieldMap = Record<string, FieldStamp>;

export interface LwwResult {
  merged: FieldMap;
  /** Campos donde local y servidor difieren y ambos tienen timestamp. */
  conflicts: string[];
}

export function mergeLww(local: FieldMap, server: FieldMap): LwwResult {
  const merged: FieldMap = { ...server };
  const conflicts: string[] = [];
  for (const [field, localStamp] of Object.entries(local)) {
    const serverStamp = server[field];
    if (serverStamp === undefined) {
      merged[field] = localStamp;
      continue;
    }
    if (localStamp.updatedAt > serverStamp.updatedAt) {
      merged[field] = localStamp;
      if (JSON.stringify(localStamp.value) !== JSON.stringify(serverStamp.value)) {
        conflicts.push(field);
      }
    } else if (localStamp.updatedAt === serverStamp.updatedAt) {
      // Empate: gana local de forma determinista y se marca si difiere.
      merged[field] = localStamp;
      if (JSON.stringify(localStamp.value) !== JSON.stringify(serverStamp.value)) {
        conflicts.push(field);
      }
    }
  }
  return { merged, conflicts };
}
