import type { QueueCounts, QueuedOp } from './db';
import { canEnqueueOffline } from './gates';

/**
 * P2-03 — cola persistente de mutaciones offline.
 *
 * - Deduplica por `client_op_id` (UUID idempotente; se reenvía como Idempotency-Key).
 * - Reintenta con backoff exponencial (1 s → 5 min) al volver online.
 * - La cola **nunca** contiene gates metodológicos (`offline/gates.ts`).
 */

export interface QueueStore {
  list(): Promise<QueuedOp[]>;
  put(op: QueuedOp): Promise<void>;
  delete(clientOpId: string): Promise<void>;
}

export type QueueExecutor = (op: QueuedOp) => Promise<void>;

export interface QueueOptions {
  readonly store: QueueStore;
  readonly execute: QueueExecutor;
  readonly now?: () => number;
  readonly maxAttempts?: number;
  readonly baseDelayMs?: number;
  readonly maxDelayMs?: number;
}

export class OfflineQueue {
  private readonly store: QueueStore;
  private readonly execute: QueueExecutor;
  private readonly now: () => number;
  private readonly maxAttempts: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private flushing = false;

  constructor(options: QueueOptions) {
    this.store = options.store;
    this.execute = options.execute;
    this.now = options.now ?? (() => Date.now());
    this.maxAttempts = options.maxAttempts ?? 5;
    this.baseDelayMs = options.baseDelayMs ?? 1_000;
    this.maxDelayMs = options.maxDelayMs ?? 5 * 60_000;
  }

  /** Encola una operación; si `clientOpId` ya existe no la duplica. */
  async enqueue(input: {
    clientOpId: string;
    entity: QueuedOp['entity'];
    payload: Record<string, unknown>;
  }): Promise<QueuedOp> {
    if (input.clientOpId.trim().length === 0) {
      throw new Error('client_op_id requerido');
    }
    const operation = input.payload.operation;
    if (typeof operation === 'string' && !canEnqueueOffline(operation)) {
      throw new Error('gate_no_encolable');
    }
    const existing = await this.store.list();
    const found = existing.find((op) => op.clientOpId === input.clientOpId);
    if (found !== undefined) return found;
    // Coalesce CAT: un solo op por (diagnosticId,itemId); el upsert hace idempotente el replay.
    const itemId = input.payload.itemId;
    const diagnosticId = input.payload.diagnosticId;
    if (typeof itemId === 'string' && typeof diagnosticId === 'string') {
      const sameItem = existing.find((op) =>
        op.entity === input.entity &&
        op.payload.itemId === itemId &&
        op.payload.diagnosticId === diagnosticId &&
        op.status !== 'dead'
      );
      if (sameItem !== undefined) {
        const updated: QueuedOp = {
          ...sameItem,
          payload: input.payload,
          status: 'pending',
          attempts: 0,
          lastError: undefined,
          nextAttemptAt: this.now(),
        };
        await this.store.put(updated);
        return updated;
      }
    }
    const now = this.now();
    const op: QueuedOp = {
      clientOpId: input.clientOpId,
      entity: input.entity,
      payload: input.payload,
      createdAt: now,
      attempts: 0,
      nextAttemptAt: now,
      status: 'pending',
    };
    await this.store.put(op);
    return op;
  }

  /** Procesa las operaciones listas; devuelve cuántas se sincronizaron. */
  async flush(): Promise<number> {
    if (this.flushing) return 0;
    this.flushing = true;
    let synced = 0;
    try {
      const now = this.now();
      const ready = (await this.store.list())
        .filter((op) => op.status !== 'dead' && op.nextAttemptAt <= now)
        .sort((a, b) => a.createdAt - b.createdAt);
      for (const op of ready) {
        try {
          await this.execute(op);
          await this.store.delete(op.clientOpId);
          synced += 1;
        } catch (error) {
          const message = error instanceof Error ? error.message : 'sync_error';
          const attempts = op.attempts + 1;
          // Conflicto LWW: no reintentar contra un servidor más nuevo; dead-letter visible.
          if (message.includes('lww_conflict')) {
            await this.store.put({
              ...op,
              attempts,
              nextAttemptAt: 0,
              status: 'dead',
              lastError: 'lww_conflict',
            });
            continue;
          }
          const delay = Math.min(
            this.baseDelayMs * Math.pow(2, attempts - 1),
            this.maxDelayMs,
          );
          if (attempts >= this.maxAttempts) {
            // Dead-letter: no se borra en silencio; la UI permite reintento manual.
            await this.store.put({
              ...op,
              attempts,
              nextAttemptAt: 0,
              status: 'dead',
              lastError: 'max_attempts',
            });
            continue;
          }
          await this.store.put({
            ...op,
            attempts,
            nextAttemptAt: this.now() + delay,
            status: 'error',
            lastError: message,
          });
        }
      }
      return synced;
    } finally {
      this.flushing = false;
    }
  }

  /** Devuelve las dead-letter a pendiente para reintento manual (no automático). */
  async retryDead(): Promise<number> {
    const ops = await this.store.list();
    const dead = ops.filter((op) => op.status === 'dead');
    for (const op of dead) {
      await this.store.put({
        ...op,
        attempts: 0,
        nextAttemptAt: this.now(),
        status: 'pending',
        lastError: undefined,
      });
    }
    return dead.length;
  }

  async counts(): Promise<QueueCounts> {
    const ops = await this.store.list();
    return {
      pending: ops.filter((op) => op.status === 'pending').length,
      error: ops.filter((op) => op.status === 'error' || op.status === 'dead').length,
      total: ops.length,
    };
  }
}
