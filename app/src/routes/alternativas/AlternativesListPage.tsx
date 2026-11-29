import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../lib/auth/AuthProvider';
import { useOnline } from '../../lib/online';
import { useRealtimeRefresh } from '../../lib/realtime/RealtimeProvider';
import { ORG_EVENTS } from '../../lib/realtime/manager';
import { orgTopic } from '../../lib/realtime/types';
import { useAlternativeDiagnostics } from '../../features/alternatives/hooks';
import { roleLabel, sanitizeText } from '../../features/alternatives/types';

function Notice({
  kind,
  title,
  detail,
  action,
}: {
  kind: 'offline' | 'forbidden' | 'error' | 'config' | 'empty';
  title: string;
  detail?: string;
  action?: React.ReactNode;
}) {
  const tone =
    kind === 'offline'
      ? 'border-amber-300 bg-amber-50 text-amber-900'
      : kind === 'forbidden' || kind === 'config'
        ? 'border-red-200 bg-red-50 text-semaforo-crit'
        : 'border-line bg-panel text-slate-700';
  return (
    <div
      className={`rounded-lg border p-5 ${tone}`}
      role={kind === 'error' || kind === 'forbidden' || kind === 'config' ? 'alert' : 'status'}
      aria-live="polite"
      data-alternatives-state={kind}
    >
      <p className="text-sm font-semibold">{title}</p>
      {detail && <p className="mt-1 text-xs leading-relaxed">{detail}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function AlternativesListPage() {
  const { claims } = useAuth();
  const online = useOnline();
  const [reloadKey, setReloadKey] = useState(0);
  const { status, data, error } = useAlternativeDiagnostics(claims?.sub, reloadKey);
  useRealtimeRefresh(
    claims?.organizationId ? orgTopic(claims.organizationId) : null,
    ORG_EVENTS,
    () => setReloadKey((value) => value + 1),
  );

  if (!online) {
    return (
      <Notice
        kind="offline"
        title="Sin conexión"
        detail="La cartera de alternativas y la validación R4 requieren conexión; no hay persistencia offline en F1."
      />
    );
  }
  if (status === 'loading') {
    return (
      <p className="text-sm text-slate-600" role="status">
        Cargando diagnósticos…
      </p>
    );
  }
  if (status === 'config') {
    return (
      <Notice
        kind="config"
        title="Configuración incompleta"
        detail="Este despliegue no tiene configurada la conexión a Supabase."
      />
    );
  }
  if (status === 'forbidden') {
    return (
      <Notice
        kind="forbidden"
        title="No tienes permiso para ver alternativas"
        detail="La política de seguridad por diagnóstico (RLS) ha denegado la consulta."
      />
    );
  }
  if (status === 'error') {
    return (
      <Notice
        kind="error"
        title="No fue posible cargar los diagnósticos"
        detail={import.meta.env.DEV ? error?.message : 'Intenta de nuevo más tarde.'}
      />
    );
  }

  return (
    <div className="mx-auto max-w-5xl" data-testid="alternatives-list-page">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-hidria-600">
          M9 · Cartera y Plan de Acción
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-hidria-900">Alternativas</h1>
        <p className="mt-1 text-sm text-slate-600">
          Cartera de alternativas por diagnóstico (jerarquía, factores IVOH e impactos) y validación
          R4 de la cartera completa. Coordinación/equipo capturan; sólo coordinación valida.
        </p>
      </header>

      {status === 'empty' ? (
        <div className="mt-5">
          <Notice
            kind="empty"
            title="Sin diagnósticos visibles"
            detail="No eres miembro de ningún diagnóstico o aún no hay expedientes."
            action={
              <Link className="text-xs font-semibold text-hidria-700 underline" to="/kanban">
                Ir al tablero de diagnósticos
              </Link>
            }
          />
        </div>
      ) : (
        <ul className="mt-5 space-y-3">
          {data.map((row) => (
            <li key={row.id} className="rounded-lg border border-line bg-panel p-4" data-testid="alternatives-diagnostic">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {row.company_name ?? 'Empresa sin nombre'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Diagnóstico {sanitizeText(row.folio ?? row.id.slice(0, 8))} · Fase {row.fase_actual} ·
                    Estado {sanitizeText(row.estado)} · Rol: {roleLabel(row.diagnosticRole)}
                  </p>
                </div>
                <Link
                  to={`/alternativas/${row.id}`}
                  className="rounded-md bg-hidria-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-hidria-800"
                  data-testid="alternatives-open"
                >
                  Ver cartera
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
