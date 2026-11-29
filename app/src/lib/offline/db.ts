import Dexie, { type Table } from 'dexie';

/** P2-03 — tipos de la base local (Dexie/IndexedDB). Sin secretos ni datos reales. */

export type OfflineEntity = 'cat_answer' | 'logbook_draft' | 'evidence_meta';

export interface LocalDraft {
  id: string;
  entity: OfflineEntity;
  payload: Record<string, unknown>;
  /** Marca de tiempo del dispositivo (ms) para LWW. */
  updatedAt: number;
  syncedAt: number | null;
}

export type QueueStatus = 'pending' | 'error' | 'dead';

export interface QueuedOp {
  /** UUID idempotente (`client_op_id` / `Idempotency-Key`). */
  clientOpId: string;
  entity: OfflineEntity;
  payload: Record<string, unknown>;
  createdAt: number;
  attempts: number;
  nextAttemptAt: number;
  status: QueueStatus;
  lastError?: string;
}

export interface QueueCounts {
  pending: number;
  error: number;
  total: number;
}

class OfflineDb extends Dexie {
  drafts!: Table<LocalDraft, string>;
  opsQueue!: Table<QueuedOp, string>;

  constructor(name = 'hidria-offline') {
    super(name);
    this.version(1).stores({
      drafts: 'id, entity, updatedAt',
      opsQueue: 'clientOpId, status, nextAttemptAt, createdAt',
    });
  }
}

let singleton: OfflineDb | null = null;
let scopeName = "anon";

/** Aísla la base local por usuario/tenant (evita fugas entre sesiones en el mismo equipo). */
export function setOfflineScope(scope: string | null): void {
  singleton?.close();
  singleton = null;
  scopeName = scope === null || scope.trim().length === 0
    ? "anon"
    : scope.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
}

/** Borra borradores y cola al cerrar sesión (no se conservan datos de usuario). */
export async function clearOfflineData(): Promise<void> {
  const db = offlineDatabase();
  await db.drafts.clear();
  await db.opsQueue.clear();
}

/** Instancia perezosa: evita abrir IndexedDB al importar en tests/SSR. */
export function offlineDatabase(): OfflineDb {
  if (singleton === null) singleton = new OfflineDb(`hidria-offline-${scopeName}`);
  return singleton;
}
