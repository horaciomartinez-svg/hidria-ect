import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../features/cat/api', () => ({
  saveCatAnswer: vi.fn(),
  fetchCatResponse: vi.fn(),
}));

import { fetchCatResponse, saveCatAnswer } from '../../features/cat/api';
import {
  enqueueCatAnswer,
  flushOfflineQueue,
  offlineQueueConflicts,
  offlineQueueCounts,
} from './cat-queue';
import {
  clearOfflineData,
  offlineDatabase,
  purgeExpiredOfflineData,
  setOfflineScope,
} from './db';

const saveMock = vi.mocked(saveCatAnswer);
const fetchMock = vi.mocked(fetchCatResponse);

function answer(valor: string) {
  return { valor, no_se: false, na: false };
}

beforeEach(async () => {
  saveMock.mockReset();
  fetchMock.mockReset();
  saveMock.mockResolvedValue({
    item_id: 'i1',
    valor: 'ok',
    no_se: false,
    na: false,
    document_id: null,
    updated_at: new Date().toISOString(),
  });
  fetchMock.mockResolvedValue(null);
  setOfflineScope(`org_${Math.random().toString(16).slice(2)}`);
  await clearOfflineData();
});

describe('cat-queue (P2-03)', () => {
  it('coalesce por ítem, hace un solo upsert con la última respuesta y client_op_id', async () => {
    const first = await enqueueCatAnswer({
      diagnosticId: 'd1',
      itemId: 'i1',
      answer: answer('A'),
    });
    const second = await enqueueCatAnswer({
      diagnosticId: 'd1',
      itemId: 'i1',
      answer: answer('B'),
    });
    expect(second).toBe(first);
    expect((await offlineQueueCounts()).total).toBe(1);
    expect(await flushOfflineQueue()).toBe(1);
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(saveMock).toHaveBeenCalledWith({
      diagnosticId: 'd1',
      itemId: 'i1',
      answer: answer('B'),
      clientOpId: first,
    });
    expect((await offlineQueueCounts()).total).toBe(0);
  });

  it('LWW: servidor más nuevo y distinto produce dead-letter lww_conflict sin pisar', async () => {
    fetchMock.mockResolvedValue({
      item_id: 'i1',
      valor: 'server',
      no_se: false,
      na: false,
      document_id: null,
      updated_at: new Date(Date.now() + 60_000).toISOString(),
    });
    await enqueueCatAnswer({ diagnosticId: 'd1', itemId: 'i1', answer: answer('local') });
    expect(await flushOfflineQueue()).toBe(0);
    expect(saveMock).not.toHaveBeenCalled();
    expect(await offlineQueueConflicts()).toBe(1);
    expect((await offlineQueueCounts()).pending).toBe(0);
  });

  it('aísla la IndexedDB por usuario/org (cross-user)', async () => {
    setOfflineScope('orgA_userA');
    await enqueueCatAnswer({ diagnosticId: 'd1', itemId: 'i1', answer: answer('A') });
    expect((await offlineQueueCounts()).total).toBe(1);

    setOfflineScope('orgB_userB');
    expect((await offlineQueueCounts()).total).toBe(0);

    setOfflineScope('orgA_userA');
    expect((await offlineQueueCounts()).total).toBe(1);
    await clearOfflineData();
  });

  it('purga TTL de borradores y operaciones viejas', async () => {
    const now = Date.now();
    await offlineDatabase().drafts.put({
      id: 'draft-old',
      entity: 'cat_answer',
      payload: { answer: 'x' },
      updatedAt: now - 30 * 24 * 60 * 60 * 1000,
      syncedAt: null,
    });
    await clearOfflineData();
    await offlineDatabase().drafts.put({
      id: 'draft-old',
      entity: 'cat_answer',
      payload: { answer: 'x' },
      updatedAt: now - 30 * 24 * 60 * 60 * 1000,
      syncedAt: null,
    });
    await purgeExpiredOfflineData(now);
    expect(await offlineDatabase().drafts.count()).toBe(0);
  });
});
