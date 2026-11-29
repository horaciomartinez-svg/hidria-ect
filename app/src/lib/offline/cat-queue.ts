import { offlineDatabase } from './db';
import type { QueueStore } from './queue';
import { OfflineQueue } from './queue';
import type { QueuedOp } from './db';
import { saveCatAnswer } from '../../features/cat/api';
import type { AnswerState } from '../../features/cat/types';

/** Adaptador Dexie para la cola persistente. */
export const dexieQueueStore: QueueStore = {
  async list() {
    return await offlineDatabase().opsQueue.toArray();
  },
  async put(op: QueuedOp) {
    await offlineDatabase().opsQueue.put(op);
  },
  async delete(clientOpId: string) {
    await offlineDatabase().opsQueue.delete(clientOpId);
  },
};

/** Ejecutor de una respuesta CAT en cola (mismo contrato que EF/PostgREST online). */
async function executeCatOp(op: QueuedOp): Promise<void> {
  const payload = op.payload as {
    diagnosticId: string;
    itemId: string;
    answer: AnswerState;
    exists: boolean;
  };
  await saveCatAnswer(payload);
}

export const offlineQueue = new OfflineQueue({
  store: dexieQueueStore,
  execute: executeCatOp,
});

export interface CatAnswerInput {
  diagnosticId: string;
  itemId: string;
  answer: AnswerState;
  exists: boolean;
}

/**
 * Guarda el borrador local y encola la respuesta CAT (mutación no-gate).
 * El `client_op_id` es el UUID idempotente que viaja como Idempotency-Key al sincronizar.
 */
export async function enqueueCatAnswer(input: CatAnswerInput): Promise<string> {
  const clientOpId = crypto.randomUUID();
  const now = Date.now();
  await offlineDatabase().drafts.put({
    id: clientOpId,
    entity: 'cat_answer',
    payload: input as unknown as Record<string, unknown>,
    updatedAt: now,
    syncedAt: null,
  });
  await offlineQueue.enqueue({
    clientOpId,
    entity: 'cat_answer',
    payload: input as unknown as Record<string, unknown>,
  });
  return clientOpId;
}

export async function flushOfflineQueue(): Promise<number> {
  return await offlineQueue.flush();
}

export async function offlineQueueCounts() {
  return await offlineQueue.counts();
}
