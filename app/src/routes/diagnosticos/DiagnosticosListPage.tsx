import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchDiagnostics, type DiagnosticRow } from '../../features/diagnostics/api';

export const SEMAFORO_LABEL: Record<string, string> = {
  en_tiempo: 'En tiempo',
  riesgo_atraso: 'Riesgo de atraso',
  atrasado: 'Atrasado',
};

export const SEMAFORO_TONE: Record<string, string> = {
  en_tiempo: 'bg-emerald-100 text-semaforo-ok',
  riesgo_atraso: 'bg-amber-100 text-amber-900',
  atrasado: 'bg-red-100 text-semaforo-crit',
};

export function SemaforoBadge({ estado }: { estado: string }) {
  return (
    <span
      className={`rounded px-2 py-0.5 text-[11px] font-semibold ${SEMAFORO_TONE[estado] ?? 'bg-slate-100 text-slate-700'}`}
      data-testid="semaforo-badge"
    >
      {SEMAFORO_LABEL[estado] ?? estado}
    </span>
  );
}

export function DiagnosticosListPage() {
  const [rows, setRows] = useState<DiagnosticRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchDiagnostics()
      .then((data) => {
        if (!cancelled) setRows(data);
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(failure instanceof Error ? failure.message : 'No fue posible cargar diagnósticos.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-4" data-testid="diagnosticos-page">
      <header className="rounded-lg border border-line bg-panel p-5">
        <h1 className="text-lg font-semibold text-hidria-900">Diagnósticos y plan</h1>
        <p className="mt-1 text-xs text-slate-600">
          Semáforo de atraso calculado en servidor a partir del próximo hito. Reprogramación solo para coordinación.
        </p>
      </header>
      {error && (
        <p className="rounded border border-red-200 bg-red-50 p-3 text-xs text-semaforo-crit" role="alert">
          {error}
        </p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((row) => (
          <li key={row.id} className="rounded-lg border border-line bg-panel p-4" data-testid="diagnostico-row">
            <div className="flex items-start justify-between gap-2">
              <p className="font-mono text-xs font-semibold text-hidria-900">{row.folio}</p>
              <SemaforoBadge estado={row.semaforo_estado} />
            </div>
            <p className="mt-2 text-xs text-slate-600">Fase {row.fase_actual} · {row.estado}</p>
            <p className="mt-1 text-[11px] text-slate-500">Próximo hito: {row.proximo_hito ?? 'sin programar'}</p>
            <Link
              to={`/diagnosticos/${row.id}`}
              className="mt-2 inline-block text-xs font-semibold text-hidria-700 underline"
              data-testid="diagnostico-open"
            >
              Ver plan y reprogramaciones
            </Link>
          </li>
        ))}
        {rows.length === 0 && !error && <li className="text-xs text-slate-500">No hay diagnósticos visibles.</li>}
      </ul>
    </div>
  );
}
