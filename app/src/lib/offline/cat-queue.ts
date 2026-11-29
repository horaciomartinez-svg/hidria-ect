import { offlineDatabase } from './db';
import type { QueueStore } from './queue';
import { OfflineQueue } from './queue';
import type { QueuedOp } from './db';
import { fetchCatResponse, saveCatAnswer } from '../../features/cat/api';
import type { AnswerState } from '../../features/cat/types';
import { mergeLww, type FieldMap } from './lww';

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

function localFieldMap(payload: {
  answer: AnswerState;
  updatedAt?: number;
}, op: QueuedOp): FieldMap {
  const updatedAt = payload.updatedAt ?? op.createdAt;
  return {
    valor: { value: payload.answer.valor, updatedAt },
    no_se: { value: payload.answer.no_se, updatedAt },
    na: { value: payload.answer.na, updatedAt },
  };
}

function serverFieldMap(response: Awaited<ReturnType<typeof fetchCatResponse>>): FieldMap | null {
  if (!response) return null;
  const updatedAt = Date.parse(response.updated_at);
  return {
    valor: { value: response.valor, updatedAt },
    no_se: { value: response.no_se, updatedAt },
    na: { value: response.na, updatedAt },
  };
}

/**
 * Ejecutor de una respuesta CAT en cola.
 *
 * - Envía `client_op_id` real como `Idempotency-Key` (la PK/upsert evita duplicados).
 * - LWW por fila: si el servidor es más nuevo y difiere, dead-letter `lww_conflict`
 *   (no se pisa silenciosamente); si coincide, el op se descarta sin reescribir.
 */
export async function executeCatOp(op: QueuedOp): Promise<void> {
  const payload = op.payload as {
    diagnosticId: string;
    itemId: string;
    answer: AnswerState;
    updatedAt?: number;
  };
  const server = await fetchCatResponse(payload.diagnosticId, payload.itemId);
  if (server) {
    const local = localFieldMap(payload, op);
    const remote = serverFieldMap(server);
    if (remote) {
      const merged = mergeLww(local, remote);
      const serverWins = merged.merged.valor.value === remote.valor.value
        && merged.merged.no_se.value === remote.no_se.value
        && merged.merged.na.value === remote.na.value;
      if (merged.conflicts.length > 0 && serverWins) {
        throw new Error('lww_conflict');
      }
    }
  }
  await saveCatAnswer({
    diagnosticId: payload.diagnosticId,
    itemId: payload.itemId,
    answer: payload.answer,
    clientOpId: op.clientOpId,
  });
}

export const offlineQueue = new OfflineQueue({
  store: dexieQueueStore,
  execute: executeCatOp,
});

export interface CatAnswerInput {
  diagnosticId: string;
  itemId: string;
  answer: AnswerState;
}

/**
 * Encola la respuesta CAT (mutación no-gate). Coalesce por (diagnóstico, ítem) en
 * la cola: el `client_op_id` es estable y el payload se reemplaza por la respuesta
 * más reciente; el sync usa upsert idempotente.
 */
export async function enqueueCatAnswer(input: CatAnswerInput): Promise<string> {
  const queued = await offlineQueue.enqueue({
    clientOpId: crypto.randomUUID(),
    entity: 'cat_answer',
    payload: {
      ...input,
      operation: 'cat_answer',
      updatedAt: Date.now(),
    } as unknown as Record<string, unknown>,
  });
  return queued.clientOpId;
}

export async function flushOfflineQueue(): Promise<number> {
  const run = () => offlineQueue.flush();
  // Lock multi-pestaña cuando el navegador lo soporta (navigator.locks).
  if (typeof navigator !== 'undefined' && 'locks' in navigator) {
    return await navigator.locks.request('hidria-offline-flush', run);
  }
  return await run();
}

export async function retryDeadOps(): Promise<number> {
  return await offlineQueue.retryDead();
}

export async function offlineQueueCounts() {
  return await offlineQueue.counts();
}

export async function offlineQueueConflicts(): Promise<number> {
  const ops = await dexieQueueStore.list();
  return ops.filter((op) => op.status === 'dead' && op.lastError === 'lww_conflict').length;
}
