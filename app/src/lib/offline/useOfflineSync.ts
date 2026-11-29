import { useCallback, useEffect, useRef, useState } from 'react';
import {
  flushOfflineQueue,
  offlineQueueConflicts,
  offlineQueueCounts,
  retryDeadOps,
} from './cat-queue';
import type { QueueCounts } from './db';
import { clearOfflineData, purgeExpiredOfflineData } from './db';

/**
 * P2-03 — estado visible de la cola offline y sincronización al recuperar conexión.
 *
 * - Auto-sync no reentrante (ref + lock multi-pestaña en `flushOfflineQueue`).
 * - Purga TTL al refrescar; dead-letters no se reintentan solas (requieren acción).
 * - Sólo mutaciones no-gate; los gates quedan bloqueados por `offline/gates.ts`.
 */
export function useOfflineSync(online: boolean): {
  counts: QueueCounts;
  conflicts: number;
  syncing: boolean;
  flush: () => Promise<void>;
  refresh: () => Promise<void>;
  retryDead: () => Promise<void>;
  clearLocal: () => Promise<void>;
} {
  const [counts, setCounts] = useState<QueueCounts>({
    pending: 0,
    error: 0,
    total: 0,
  });
  const [conflicts, setConflicts] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);

  const refresh = useCallback(async () => {
    try {
      await purgeExpiredOfflineData();
      setCounts(await offlineQueueCounts());
      setConflicts(await offlineQueueConflicts());
    } catch {
      // IndexedDB no disponible: no se promete persistencia.
    }
  }, []);

  const flush = useCallback(async () => {
    if (!online || syncingRef.current) return;
    syncingRef.current = true;
    setSyncing(true);
    try {
      await flushOfflineQueue();
    } finally {
      syncingRef.current = false;
      setSyncing(false);
      await refresh();
    }
  }, [online, refresh]);

  const retryDead = useCallback(async () => {
    try {
      await retryDeadOps();
    } finally {
      await refresh();
    }
  }, [refresh]);

  const clearLocal = useCallback(async () => {
    try {
      await clearOfflineData();
    } finally {
      await refresh();
    }
  }, [refresh]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
      void flush();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [refresh, flush]);

  useEffect(() => {
    if (!online) return;
    void flush();
  }, [online, flush]);

  return { counts, conflicts, syncing, flush, refresh, retryDead, clearLocal };
}
