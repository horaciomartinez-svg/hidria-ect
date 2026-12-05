import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchDiagnostics, type DiagnosticRow } from '../../features/diagnostics/api';
import { SemaforoBadge } from '../diagnosticos/DiagnosticosListPage';

export function PlanListPage() {
  const [rows, setRows] = useState<DiagnosticRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchDiagnostics()
      .then(setRows)
      .catch((failure: unknown) => setError(failure instanceof Error ? failure.message : 'No fue posible cargar planes.'));
  }, []);

  return (
    <div className="space-y-4" data-testid="plan-list-page">
      <header className="rounded-lg border border-line bg-panel p-5">
        <h1 className="text-lg font-semibold text-hidria-900">Plan de Acción · Gantt</h1>
        <p className="mt-1 text-xs text-slate-600">
          Línea base y fechas reprogramadas (EF-12), dependencias FS/SS y avance calculado.
        </p>
      </header>
      {error && <p className="rounded border border-red-200 bg-red-50 p-3 text-xs text-semaforo-crit" role="alert">{error}</p>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((row) => (
          <li key={row.id} className="rounded-lg border border-line bg-panel p-4" data-testid="plan-diagnostic-row">
            <div className="flex items-start justify-between gap-2">
              <p className="font-mono text-xs font-semibold">{row.folio}</p>
              <SemaforoBadge estado={row.semaforo_estado} />
            </div>
            <p className="mt-1 text-[11px] text-slate-500">Próximo hito: {row.proximo_hito ?? 'sin programar'}</p>
            <Link to={`/plan/${row.id}`} className="mt-2 inline-block text-xs font-semibold text-hidria-700 underline" data-testid="plan-open">
              Abrir Gantt
            </Link>
          </li>
        ))}
        {rows.length === 0 && !error && <li className="text-xs text-slate-500">No hay planes visibles.</li>}
      </ul>
    </div>
  );
}
