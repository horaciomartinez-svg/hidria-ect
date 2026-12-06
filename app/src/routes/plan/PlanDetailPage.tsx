import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useOnline } from '../../lib/online';
import { fetchDiagnostic, type DiagnosticRow } from '../../features/diagnostics/api';
import { fetchAvance, fetchPlan, updatePlanItem, type PlanItemFields } from '../../features/plan/api';
import { buildGantt, planAsCsv, type GanttItem } from '../../features/plan/gantt';
import { SemaforoBadge } from '../diagnosticos/DiagnosticosListPage';

function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function PlanDetailPage() {
  const { diagnosticId = '' } = useParams();
  const online = useOnline();
  const [diagnostic, setDiagnostic] = useState<DiagnosticRow | null>(null);
  const [items, setItems] = useState<GanttItem[]>([]);
  const [avance, setAvance] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [editId, setEditId] = useState('');
  const [editFields, setEditFields] = useState<PlanItemFields>({ prioridad: 'media', indicador: null, meta: null, responsable_rol: null });
  const [editNotice, setEditNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([fetchDiagnostic(diagnosticId), fetchPlan(diagnosticId), fetchAvance(diagnosticId)])
      .then(([diag, plan, progress]) => {
        if (cancelled) return;
        setDiagnostic(diag);
        setItems(plan);
        setAvance(progress);
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(failure instanceof Error ? failure.message : 'No fue posible cargar el Gantt.');
      });
    return () => {
      cancelled = true;
    };
  }, [diagnosticId]);

  const chart = useMemo(() => buildGantt(items), [items]);
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);

  return (
    <div className="space-y-4" data-testid="plan-detail-page">
      <header className="rounded-lg border border-line bg-panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-xs text-slate-500">{diagnostic?.folio ?? diagnosticId}</p>
            <h1 className="mt-1 text-lg font-semibold text-hidria-900">Plan de Acción · Gantt</h1>
            <p className="mt-1 text-xs text-slate-600">
              {chart.start || '—'} → {chart.end || '—'} · Avance {avance}% · {items.length} acción(es)
            </p>
          </div>
          <div className="flex items-center gap-2">
            {diagnostic && <SemaforoBadge estado={diagnostic.semaforo_estado} />}
            <Link to={`/diagnosticos/${diagnosticId}`} className="text-xs font-semibold text-hidria-700 underline" data-testid="plan-reprogram-link">
              Reprogramar hito
            </Link>
          </div>
        </div>
        {!online && (
          <p className="mt-3 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" data-testid="plan-offline">
            Sin conexión: la lectura puede fallar; reprogramación y exportación deshabilitadas, sin cola offline.
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => download(`plan-${diagnostic?.folio ?? diagnosticId}.csv`, planAsCsv(items), 'text/csv;charset=utf-8')}
            disabled={!online || items.length === 0}
            className="rounded border border-line px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"
            data-testid="plan-export-csv"
          >
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => download(`plan-${diagnostic?.folio ?? diagnosticId}.json`, JSON.stringify({ diagnostic, avance, items }, null, 2), 'application/json')}
            disabled={!online || items.length === 0}
            className="rounded border border-line px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"
            data-testid="plan-export-json"
          >
            Exportar JSON
          </button>
          <Link to={`/reporte/${diagnosticId}`} className="rounded border border-line px-3 py-1.5 text-xs font-semibold text-slate-700">
            Reporte M9 / PDF
          </Link>
        </div>
      </header>

      {error && <p className="rounded border border-red-200 bg-red-50 p-3 text-xs text-semaforo-crit" role="alert">{error}</p>}

      <section className="rounded-lg border border-line bg-panel p-4" aria-labelledby="gantt-title" data-testid="plan-gantt">
        <h2 id="gantt-title" className="text-sm font-semibold text-hidria-900">Cronograma</h2>
        <p className="mt-1 text-[11px] text-slate-500">Barra gris = línea base; barra de color = fecha actual (EF-12).</p>
        <div className="mt-3 space-y-2">
          {chart.rows.map((row) => (
            <div key={row.id} className="grid grid-cols-[11rem_1fr] items-center gap-2" data-testid={`gantt-row-${row.id}`}>
              <div className="truncate text-[11px] text-slate-700" title={row.accion}>
                <span className={`mr-1 inline-block h-2 w-2 rounded-full ${row.estado === 'completada' ? 'bg-emerald-500' : row.estado === 'en_curso' ? 'bg-amber-500' : 'bg-slate-400'}`} />
                {row.accion}
              </div>
              <div className="relative h-6 rounded bg-surface" aria-hidden="true">
                <div className="absolute top-1 h-1.5 rounded bg-slate-300" style={{ left: `${row.baseLeft}%`, width: `${row.baseWidth}%` }} />
                <div
                  className={`absolute top-3 h-2.5 rounded ${row.reprogrammed ? 'bg-amber-500' : 'bg-hidria-600'}`}
                  style={{ left: `${row.currentLeft}%`, width: `${row.currentWidth}%` }}
                />
              </div>
            </div>
          ))}
          {chart.rows.length === 0 && <p className="text-xs text-slate-500" data-testid="plan-gantt-empty">Sin acciones en el plan.</p>}
        </div>
      </section>

      <section className="rounded-lg border border-line bg-panel p-4" aria-labelledby="gantt-table-title">
        <h2 id="gantt-table-title" className="text-sm font-semibold text-hidria-900">Plan en tabla (accesible)</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">Acciones del plan con dependencias y fechas</caption>
            <thead className="border-b border-line text-[11px] uppercase text-slate-500">
              <tr>
                <th scope="col" className="py-1 pr-2">Acción</th>
                <th scope="col" className="py-1 pr-2">Hito</th>
                <th scope="col" className="py-1 pr-2">Responsable</th>
                <th scope="col" className="py-1 pr-2">Prioridad</th>
                <th scope="col" className="py-1 pr-2">Indicador / meta</th>
                <th scope="col" className="py-1 pr-2">Rol</th>
                <th scope="col" className="py-1 pr-2">Base</th>
                <th scope="col" className="py-1 pr-2">Actual</th>
                <th scope="col" className="py-1 pr-2">Dependencia</th>
                <th scope="col" className="py-1">Estado</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-t border-line" data-testid={`plan-table-${item.id}`}>
                  <td className="py-1 pr-2">{item.accion}</td>
                  <td className="py-1 pr-2">{item.hito ?? '—'}</td>
                  <td className="py-1 pr-2">{item.responsable}</td>
                  <td className="py-1 pr-2">{item.prioridad ?? '—'}</td>
                  <td className="py-1 pr-2">{item.indicador ?? item.meta ?? '—'}</td>
                  <td className="py-1 pr-2">{item.responsable_rol ?? '—'}</td>
                  <td className="py-1 pr-2">{item.linea_base_inicio} → {item.linea_base_fin}</td>
                  <td className={`py-1 pr-2 ${item.fecha_reprogramada ? 'text-amber-700' : ''}`}>
                    {item.fecha_inicio_actual} → {item.fecha_fin_actual}
                  </td>
                  <td className="py-1 pr-2">
                    {item.depende_de
                      ? `${item.dependencia_tipo} ← ${byId.get(item.depende_de)?.accion ?? item.depende_de.slice(0, 8)}`
                      : '—'}
                  </td>
                  <td className="py-1">{item.estado}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="rounded-lg border border-line bg-panel p-4" aria-labelledby="plan-ficha-title" data-testid="plan-ficha-editor">
        <h2 id="plan-ficha-title" className="text-sm font-semibold text-hidria-900">Ficha de acción priorizada (TdR §12.2)</h2>
        <div className="mt-2 grid gap-2 md:grid-cols-2">
          <label className="text-xs">Acción
            <select className="mt-1 w-full rounded border border-line px-2 py-1" value={editId} onChange={(event) => {
              const id = event.target.value; setEditId(id);
              const item = items.find((row) => row.id === id);
              if (item) setEditFields({ prioridad: item.prioridad ?? 'media', indicador: item.indicador ?? null, meta: item.meta ?? null, responsable_rol: item.responsable_rol ?? null });
            }}>
              <option value="">Selecciona…</option>
              {items.map((item) => <option key={item.id} value={item.id}>{item.accion}</option>)}
            </select>
          </label>
          <label className="text-xs">Prioridad
            <select className="mt-1 w-full rounded border border-line px-2 py-1" value={editFields.prioridad} onChange={(event) => setEditFields({ ...editFields, prioridad: event.target.value as PlanItemFields['prioridad'] })}>
              <option value="alta">Alta</option><option value="media">Media</option><option value="baja">Baja</option>
            </select>
          </label>
          <label className="text-xs">Indicador
            <input className="mt-1 w-full rounded border border-line px-2 py-1" value={editFields.indicador ?? ''} onChange={(event) => setEditFields({ ...editFields, indicador: event.target.value || null })} />
          </label>
          <label className="text-xs">Meta
            <input className="mt-1 w-full rounded border border-line px-2 py-1" value={editFields.meta ?? ''} onChange={(event) => setEditFields({ ...editFields, meta: event.target.value || null })} />
          </label>
          <label className="text-xs">Responsable (rol, sin PII)
            <input className="mt-1 w-full rounded border border-line px-2 py-1" value={editFields.responsable_rol ?? ''} onChange={(event) => setEditFields({ ...editFields, responsable_rol: event.target.value || null })} />
          </label>
        </div>
        <button type="button" className="mt-3 rounded bg-crimson px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" disabled={!online || !editId} onClick={() => {
          void updatePlanItem(editId, editFields).then(() => {
            setItems((current) => current.map((row) => row.id === editId ? { ...row, ...editFields } : row));
            setEditNotice('Ficha actualizada.');
          }).catch((failure: unknown) => setError(failure instanceof Error ? failure.message : 'No fue posible actualizar la ficha.'));
        }} data-testid="plan-ficha-save">Guardar ficha</button>
        {editNotice && <p className="mt-2 text-xs text-semaforo-ok" data-testid="plan-ficha-notice">{editNotice}</p>}
      </section>

    </div>
  );
}
