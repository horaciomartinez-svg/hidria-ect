import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../lib/auth/AuthProvider';
import { useOnline } from '../../lib/online';
import { useRealtimeRefresh } from '../../lib/realtime/RealtimeProvider';
import { ORG_EVENTS } from '../../lib/realtime/manager';
import { orgTopic } from '../../lib/realtime/types';
import { useReportList } from '../../features/report/hooks';
import { canEmit, sanitizeText } from '../../features/report/types';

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
      data-report-state={kind}
    >
      <p className="text-sm font-semibold">{title}</p>
      {detail && <p className="mt-1 text-xs leading-relaxed">{detail}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function ReportListPage() {
  const { claims } = useAuth();
  const online = useOnline();
  const [reloadKey, setReloadKey] = useState(0);
  const { status, data, error } = useReportList(claims?.sub, reloadKey);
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
        detail="El reporte requiere conexión para consultar la matriz y emitir. No se promete emisión offline."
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
        title="No tienes permiso para ver reportes"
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
    <div className="mx-auto max-w-5xl" data-testid="report-list-page">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-hidria-600">
          M9 · Reporte y Plan de Acción
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-hidria-900">Reporte</h1>
        <p className="mt-1 text-sm text-slate-600">
          Matriz de completitud 10/10, fotos p10, ficha R5 y emisión del Reporte de Diagnóstico
          (folio -R1) por EF-07. El servidor decide el gate; la UI no lo calcula.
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
            <li key={row.id} className="rounded-lg border border-line bg-panel p-4" data-testid="report-diagnostic-row">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    {row.company_name ?? 'Empresa sin nombre'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Diagnóstico {row.folio ?? row.id.slice(0, 8)} · Fase {row.fase_actual} · Estado{' '}
                    {sanitizeText(row.estado)} · Rol: {row.diagnosticRole ?? 'sin membresía'}
                  </p>
                  <p className="mt-2 text-xs text-slate-600">
                    {row.estado === 'reportado' ? (
                      <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] text-semaforo-ok" data-testid="report-emitted-badge">
                        Reporte emitido
                      </span>
                    ) : (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                        Pendiente de emisión
                      </span>
                    )}
                    {canEmit(row.diagnosticRole) && row.estado !== 'reportado' && (
                      <span className="ml-2 text-[11px] text-slate-500">Puedes emitir como coordinador.</span>
                    )}
                  </p>
                </div>
                <Link
                  to={`/reporte/${row.id}`}
                  className="rounded-md bg-hidria-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-hidria-800"
                  data-testid="report-open"
                >
                  {row.estado === 'reportado' ? 'Ver reporte' : 'Ver matriz'}
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
