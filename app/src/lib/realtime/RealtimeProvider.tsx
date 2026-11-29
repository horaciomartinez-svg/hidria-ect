import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { isSupabaseConfigured } from '../config';
import { supabase } from '../supabase';
import { RealtimeManager } from './manager';
import type { RealtimeClientLike, RealtimeHandler } from './types';

interface RealtimeContextValue {
  manager: RealtimeManager | null;
}

const RealtimeContext = createContext<RealtimeContextValue>({ manager: null });

export interface RealtimeProviderProps {
  children: ReactNode;
  userId: string | null;
  accessToken: string | null;
  online: boolean;
  /** Inyectable en pruebas unitarias; en producción se usa el cliente Supabase. */
  client?: RealtimeClientLike | null;
}

/**
 * Un único provider por shell (ADR-021/B2). El gestor no abre canales hasta que
 * `setAuth` termina (token listo) y el estado online está resuelto; los hooks
 * pueden suscribirse antes: el manager conserva refs y crea el canal al estar ready.
 */
export function RealtimeProvider({
  children,
  userId,
  accessToken,
  online,
  client,
}: RealtimeProviderProps) {
  const realClient =
    client ??
    (isSupabaseConfigured && supabase
      ? (supabase as unknown as RealtimeClientLike)
      : null);

  const manager = useMemo(() => {
    if (!realClient) return null;
    return new RealtimeManager({ client: realClient, userId, online });
  }, [realClient, userId, online]);

  useEffect(() => {
    if (!manager) return;
    manager.setOnline(online);
  }, [manager, online]);

  useEffect(() => {
    if (!manager || !realClient) return;
    let cancelled = false;
    manager.setReady(false);
    const prepare = async () => {
      try {
        const result = realClient.setAuth(accessToken);
        if (result && typeof (result as Promise<unknown>).then === 'function') {
          await (result as Promise<unknown>);
        }
      } catch {
        /* setAuth puede fallar sin sesión; se libera ready para no bloquear la UI */
      } finally {
        if (!cancelled) {
          manager.setOnline(online);
          manager.setReady(true);
        }
      }
    };
    void prepare();
    return () => {
      cancelled = true;
    };
  }, [manager, realClient, accessToken, online]);

  useEffect(() => {
    return () => {
      manager?.destroy();
    };
  }, [manager]);

  return <RealtimeContext.Provider value={{ manager }}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): RealtimeContextValue {
  return useContext(RealtimeContext);
}

/**
 * Suscribe la vista a un topic y ejecuta `onEvent` sólo para los eventos indicados.
 * No escribe estado ni usa el payload como verdad: el callback debe releer por PostgREST.
 */
export function useRealtimeRefresh(
  topic: string | null,
  events: readonly string[],
  onEvent: RealtimeHandler,
): void {
  const { manager } = useRealtime();
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;
  const eventsKey = events.join('|');

  useEffect(() => {
    if (!manager || !topic) return;
    const selected = eventsKey === '' ? [] : eventsKey.split('|');
    return manager.subscribe(topic, selected, (event) => {
      handlerRef.current(event);
    });
  }, [manager, topic, eventsKey]);
}
