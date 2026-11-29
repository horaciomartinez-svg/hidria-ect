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
  organizationId: string | null;
  accessToken: string | null;
  online: boolean;
  /** Inyectable en pruebas unitarias; en producción se usa el cliente Supabase. */
  client?: RealtimeClientLike | null;
}

/**
 * Un único provider por shell (ADR-021). No crea canales si no hay cliente,
 * sesión/claims u online; el gestor mantiene ref-count, inactividad y reconexión.
 */
export function RealtimeProvider({
  children,
  userId,
  organizationId,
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
    return new RealtimeManager({
      client: realClient,
      userId,
      log: (message) => {
        if (import.meta.env.DEV) console.info(message);
      },
    });
  }, [realClient, userId]);

  useEffect(() => {
    if (!manager) return;
    manager.setOnline(online);
  }, [manager, online]);

  useEffect(() => {
    if (!realClient) return;
    try {
      const result = realClient.setAuth(accessToken);
      if (result && typeof (result as Promise<unknown>).catch === 'function') {
        void (result as Promise<unknown>).catch(() => {});
      }
    } catch {
      /* setAuth puede fallar sin sesión; el provider no rompe la UI */
    }
  }, [realClient, accessToken]);

  useEffect(() => {
    return () => {
      manager?.destroy();
    };
  }, [manager]);

  // organizationId forma parte del contrato del shell aunque los canales org se
  // suscriben desde las vistas que los consumen; evita quedar sin provider si cambia.
  useEffect(() => {
    void organizationId;
  }, [organizationId]);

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
