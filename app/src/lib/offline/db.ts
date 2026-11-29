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

export type QueueStatus = 'pending' | 'error';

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

/** Instancia perezosa: evita abrir IndexedDB al importar en tests/SSR. */
export function offlineDatabase(): OfflineDb {
  if (singleton === null) singleton = new OfflineDb();
  return singleton;
}
