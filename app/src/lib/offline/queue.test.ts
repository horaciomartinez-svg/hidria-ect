import { describe, expect, it } from 'vitest';
import { OfflineQueue, type QueueExecutor, type QueueStore } from './queue';
import type { QueuedOp } from './db';

function memoryStore(): QueueStore & { ops: Map<string, QueuedOp> } {
  const ops = new Map<string, QueuedOp>();
  return {
    ops,
    async list() {
      return Array.from(ops.values());
    },
    async put(op) {
      ops.set(op.clientOpId, op);
    },
    async delete(id) {
      ops.delete(id);
    },
  };
}

function setup(execute: QueueExecutor, now: () => number = () => 1_000) {
  const store = memoryStore();
  const queue = new OfflineQueue({
    store,
    execute,
    now,
    maxAttempts: 3,
    baseDelayMs: 1_000,
    maxDelayMs: 60_000,
  });
  return { store, queue };
}

describe('OfflineQueue (P2-03)', () => {
  it('encola con client_op_id y deduplica', async () => {
    const { store, queue } = setup(async () => {});
    const first = await queue.enqueue({
      clientOpId: 'op-1',
      entity: 'cat_answer',
      payload: { a: 1 },
    });
    const second = await queue.enqueue({
      clientOpId: 'op-1',
      entity: 'cat_answer',
      payload: { a: 2 },
    });
    expect(first.clientOpId).toBe('op-1');
    expect(second.payload).toEqual({ a: 1 });
    expect(store.ops.size).toBe(1);
  });

  it('flush ejecuta, elimina y cuenta', async () => {
    const seen: string[] = [];
    const { queue, store } = setup(async (op) => {
      seen.push(op.clientOpId);
    });
    await queue.enqueue({ clientOpId: 'a', entity: 'cat_answer', payload: {} });
    await queue.enqueue({ clientOpId: 'b', entity: 'evidence_meta', payload: {} });
    expect(await queue.flush()).toBe(2);
    expect(seen).toEqual(['a', 'b']);
    expect(store.ops.size).toBe(0);
    expect(await queue.counts()).toEqual({ pending: 0, error: 0, total: 0 });
  });

  it('fallo aplica backoff exponencial y estado error', async () => {
    let now = 1_000;
    const { queue, store } = setup(async () => {
      throw new Error('network');
    }, () => now);
    await queue.enqueue({ clientOpId: 'x', entity: 'cat_answer', payload: {} });
    expect(await queue.flush()).toBe(0);
    const failed = store.ops.get('x');
    expect(failed?.attempts).toBe(1);
    expect(failed?.status).toBe('error');
    expect(failed?.nextAttemptAt).toBe(2_000);
    // Aún no está listo para reintentar.
    expect(await queue.flush()).toBe(0);
    now = 2_000;
    await queue.flush();
    expect(store.ops.get('x')?.attempts).toBe(2);
    expect(store.ops.get('x')?.nextAttemptAt).toBe(4_000);
  });

  it('tras maxAttempts pasa a dead-letter (no borra en silencio)', async () => {
    let now = 1_000;
    const { queue, store } = setup(async () => {
      throw new Error('down');
    }, () => now);
    await queue.enqueue({ clientOpId: 'z', entity: 'cat_answer', payload: {} });
    for (let i = 0; i < 3; i += 1) {
      now += 60_000;
      await queue.flush();
    }
    expect(store.ops.get('z')?.status).toBe('dead');
  });

  it('dead-letter no se reejecuta en flush posteriores; reintento manual', async () => {
    let now = 1_000;
    let calls = 0;
    const { queue, store } = setup(async () => {
      calls += 1;
      throw new Error('down');
    }, () => now);
    await queue.enqueue({ clientOpId: 'dead-1', entity: 'cat_answer', payload: {} });
    for (let i = 0; i < 3; i += 1) {
      now += 60_000;
      await queue.flush();
    }
    expect(store.ops.get('dead-1')?.status).toBe('dead');
    const callsAfterDead = calls;
    await queue.flush();
    expect(calls).toBe(callsAfterDead);
    expect(await queue.retryDead()).toBe(1);
    expect(store.ops.get('dead-1')?.status).toBe('pending');
    now += 1;
    await queue.flush();
    expect(calls).toBeGreaterThan(callsAfterDead);
  });

  it('coalesce respuestas CAT por (diagnosticId,itemId) conservando la última', async () => {
    const { queue, store } = setup(async () => {});
    const first = await queue.enqueue({
      clientOpId: 'first',
      entity: 'cat_answer',
      payload: { diagnosticId: 'd1', itemId: 'i1', answer: { valor: 'A' } },
    });
    const second = await queue.enqueue({
      clientOpId: 'second',
      entity: 'cat_answer',
      payload: { diagnosticId: 'd1', itemId: 'i1', answer: { valor: 'B' } },
    });
    expect(second.clientOpId).toBe(first.clientOpId);
    expect(store.ops.size).toBe(1);
    expect(store.ops.get('first')?.payload.answer).toEqual({ valor: 'B' });
  });

  it('rechaza gate no encolable', async () => {
    const { queue } = setup(async () => {});
    await expect(
      queue.enqueue({
        clientOpId: 'gate-1',
        entity: 'cat_answer',
        payload: { operation: 'EF-04 cat/submit' },
      }),
    ).rejects.toThrow('gate_no_encolable');
  });

  it('rechaza client_op_id vacío', async () => {
    const { queue } = setup(async () => {});
    await expect(
      queue.enqueue({ clientOpId: ' ', entity: 'cat_answer', payload: {} }),
    ).rejects.toThrow('client_op_id');
  });
});
