import { useAuth } from '../../lib/auth/AuthProvider';
import {
  NOTIFICATION_KIND_LABEL,
  notificationBody,
  notificationTitle,
  useNotifications,
} from '../../lib/realtime/notifications';
import { sanitizeText, formatDateTime } from '../../features/alternatives/types';

export function NotificationBell() {
  const { claims } = useAuth();
  const { rows, unread, loading, error } = useNotifications(claims?.sub ?? null);
  const unreadRows = rows.filter((row) => row.read_at === null);

  return (
    <details className="relative" data-testid="notifications">
      <summary
        className="flex cursor-pointer list-none items-center gap-1.5 rounded-md border border-line bg-panel px-2.5 py-1.5 text-xs text-slate-700 hover:border-hidria-200"
        aria-label={`Notificaciones${unread > 0 ? `, ${unread} sin leer` : ''}`}
        data-testid="notifications-summary"
      >
        <span aria-hidden="true">🔔</span>
        <span className="hidden sm:inline">Notificaciones</span>
        {unread > 0 && (
          <span
            className="rounded-full bg-semaforo-crit px-1.5 py-0.5 text-[10px] font-semibold text-white"
            data-testid="notifications-unread"
            aria-live="polite"
          >
            {unread}
          </span>
        )}
      </summary>
      <div className="absolute right-0 z-30 mt-2 w-80 rounded-lg border border-line bg-panel p-3 shadow-card" data-testid="notifications-panel">
        <p className="text-xs font-semibold text-hidria-900">Notificaciones recientes</p>
        <p className="mt-0.5 text-[10px] text-slate-500">
          Realtime sólo refresca; el estado persistente está en Postgres. Sin marcar leída en F1-17.
        </p>
        {loading && <p className="mt-2 text-[11px] text-slate-500">Cargando…</p>}
        {error && <p className="mt-2 text-[11px] text-semaforo-crit">{error}</p>}
        {!loading && unreadRows.length === 0 && (
          <p className="mt-2 text-[11px] text-slate-500" data-testid="notifications-empty">
            Sin notificaciones sin leer.
          </p>
        )}
        <ul className="mt-2 max-h-64 space-y-1 overflow-auto">
          {unreadRows.map((row) => (
            <li key={row.id} className="rounded border border-line p-2 text-[11px]" data-testid={`notification-${row.id}`}>
              <p className="font-semibold text-slate-800">{sanitizeText(notificationTitle(row))}</p>
              <p className="mt-0.5 text-slate-500">
                {NOTIFICATION_KIND_LABEL[row.kind] ?? sanitizeText(row.kind)} ·{' '}
                {formatDateTime(row.created_at)}
              </p>
              {notificationBody(row) && (
                <p className="mt-1 text-slate-600">{sanitizeText(notificationBody(row))}</p>
              )}
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
