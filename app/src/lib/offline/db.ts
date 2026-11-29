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

/** TTL de datos locales: no se conservan borradores/ops indefinidamente. */
export const OFFLINE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** TTL de dead-letters: se conservan para diagnóstico, no para reintento automático. */
export const OFFLINE_DEAD_TTL_MS = 14 * 24 * 60 * 60 * 1000;

/** Nombre de IndexedDB aislado por usuario/org; función pura para pruebas. */
export function offlineDatabaseName(scope: string | null): string {
  const normalized =
    scope === null || scope.trim().length === 0
      ? 'anon'
      : scope.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
  return `hidria-offline-${normalized}`;
}

let singleton: OfflineDb | null = null;
let scopeName = 'anon';

/** Aísla la base local por usuario/tenant (evita fugas entre sesiones en el mismo equipo). */
export function setOfflineScope(scope: string | null): void {
  singleton?.close();
  singleton = null;
  scopeName = offlineDatabaseName(scope).slice('hidria-offline-'.length);
}

/** Borra borradores y cola al cerrar sesión (no se conservan datos de usuario). */
export async function clearOfflineData(): Promise<void> {
  const db = offlineDatabase();
  await db.drafts.clear();
  await db.opsQueue.clear();
}

/**
 * Purga TTL: borradores y operaciones viejas; dead-letters antiguos. Se ejecuta al
 * abrir/refrescar la cola para reducir la ventana de PII en IndexedDB.
 */
export async function purgeExpiredOfflineData(now: number = Date.now()): Promise<void> {
  const db = offlineDatabase();
  const draftCutoff = now - OFFLINE_TTL_MS;
  const deadCutoff = now - OFFLINE_DEAD_TTL_MS;
  await db.drafts.filter((draft) => draft.updatedAt < draftCutoff).delete();
  await db.opsQueue
    .filter((op) =>
      op.status === 'dead' ? op.createdAt < deadCutoff : op.createdAt < draftCutoff,
    )
    .delete();
}

/** Instancia perezosa: evita abrir IndexedDB al importar en tests/SSR. */
export function offlineDatabase(): OfflineDb {
  if (singleton === null) singleton = new OfflineDb(offlineDatabaseName(scopeName));
  return singleton;
}
