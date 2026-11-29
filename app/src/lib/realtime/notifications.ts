import { useCallback, useEffect, useState } from 'react';
import { isSupabaseConfigured } from '../config';
import { supabase } from '../supabase';
import { useRealtimeRefresh } from './RealtimeProvider';
import { userTopic } from './types';

export interface NotificationRow {
  id: number;
  kind: string;
  payload: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export const NOTIFICATION_KIND_LABEL: Record<string, string> = {
  hito: 'Hito',
  validacion: 'Validación',
  acuerdo: 'Acuerdo',
  atraso: 'Atraso',
  firma: 'Firma',
  curso: 'Curso',
};

export function mergeNotifications(
  previous: NotificationRow[],
  incoming: NotificationRow[],
): NotificationRow[] {
  const byId = new Map<number, NotificationRow>();
  for (const row of previous) byId.set(row.id, row);
  for (const row of incoming) byId.set(row.id, row);
  return [...byId.values()].sort((a, b) => b.id - a.id);
}

export function notificationTitle(row: NotificationRow): string {
  const title = row.payload?.title ?? row.payload?.titulo;
  return typeof title === 'string' && title.trim() ? title.trim() : NOTIFICATION_KIND_LABEL[row.kind] ?? 'Notificación';
}

export function notificationBody(row: NotificationRow): string | null {
  const body = row.payload?.body ?? row.payload?.mensaje;
  return typeof body === 'string' && body.trim() ? body.trim() : null;
}

export async function fetchNotifications(userId: string): Promise<NotificationRow[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('notifications')
    .select('id, kind, payload, read_at, created_at')
    .eq('user_id', userId)
    .is('read_at', null)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return (data ?? []) as unknown as NotificationRow[];
}

export async function fetchUnreadNotificationCount(userId: string): Promise<number> {
  if (!isSupabaseConfigured || !supabase) return 0;
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('read_at', null);
  if (error) throw error;
  return count ?? 0;
}

export interface NotificationsState {
  rows: NotificationRow[];
  unread: number;
  loading: boolean;
  error: string | null;
  refresh: () => void;
}

/**
 * Notificaciones del titular (`user:{id}`). Sólo contador/lista de no leídas; no
 * marca `read_at` en F1-17. Realtime sólo invalida: se relee por PostgREST.
 */
export function useNotifications(userId: string | null): NotificationsState {
  const [rows, setRows] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);

  const refresh = useCallback(() => {
    if (!userId) {
      setRows([]);
      return;
    }
    if (!isSupabaseConfigured || !supabase) {
      setRows([]);
      return;
    }
    setLoading(true);
    void Promise.all([fetchNotifications(userId), fetchUnreadNotificationCount(userId)])
      .then(([next, unreadCount]) => {
        setRows((previous) => mergeNotifications(previous, next));
        setUnread(unreadCount);
        setError(null);
      })
      .catch(() => {
        setError('No fue posible cargar las notificaciones.');
      })
      .finally(() => setLoading(false));
  }, [userId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useRealtimeRefresh(userId ? userTopic(userId) : null, ['notification'], () => {
    refresh();
  });

  return { rows, unread, loading, error, refresh };
}
