import { useCallback, useEffect, useRef, useState } from 'react';
import { flushOfflineQueue, offlineQueueCounts } from './cat-queue';
import type { QueueCounts } from './db';

/**
 * P2-03 — estado visible de la cola offline y sincronización al recuperar conexión.
 * Solo mutaciones no-gate; los gates quedan bloqueados por `offline/gates.ts`.
 */
export function useOfflineSync(online: boolean): {
  counts: QueueCounts;
  syncing: boolean;
  flush: () => Promise<void>;
  refresh: () => Promise<void>;
} {
  const [counts, setCounts] = useState<QueueCounts>({
    pending: 0,
    error: 0,
    total: 0,
  });
  const [syncing, setSyncing] = useState(false);
  const syncingRef = useRef(false);

  const refresh = useCallback(async () => {
    try {
      setCounts(await offlineQueueCounts());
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

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (!online) return;
    void flush();
  }, [online, flush]);

  return { counts, syncing, flush, refresh };
}
