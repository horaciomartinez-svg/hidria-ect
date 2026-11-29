import type { QueueCounts, QueuedOp } from './db';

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
    const existing = await this.store.list();
    const found = existing.find((op) => op.clientOpId === input.clientOpId);
    if (found !== undefined) return found;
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
        .filter((op) => op.nextAttemptAt <= now)
        .sort((a, b) => a.createdAt - b.createdAt);
      for (const op of ready) {
        try {
          await this.execute(op);
          await this.store.delete(op.clientOpId);
          synced += 1;
        } catch (error) {
          const attempts = op.attempts + 1;
          const delay = Math.min(
            this.baseDelayMs * Math.pow(2, attempts - 1),
            this.maxDelayMs,
          );
          if (attempts >= this.maxAttempts) {
            await this.store.delete(op.clientOpId);
            continue;
          }
          await this.store.put({
            ...op,
            attempts,
            nextAttemptAt: this.now() + delay,
            status: 'error',
            lastError: error instanceof Error ? error.message : 'sync_error',
          });
        }
      }
      return synced;
    } finally {
      this.flushing = false;
    }
  }

  async counts(): Promise<QueueCounts> {
    const ops = await this.store.list();
    return {
      pending: ops.filter((op) => op.status === 'pending').length,
      error: ops.filter((op) => op.status === 'error').length,
      total: ops.length,
    };
  }
}
