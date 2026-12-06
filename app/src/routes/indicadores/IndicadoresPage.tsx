import { useEffect, useState } from 'react';
import { useOnline } from '../../lib/online';
import { dashboardAsCsv, fetchM13Dashboard, type M13Dashboard } from '../../features/m13/api';

function download(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}

function Metric({ label, value, testId }: { label: string; value: string | number; testId?: string }) {
  return (
    <div className="rounded border border-line bg-surface p-3">
      <dt className="text-[11px] uppercase text-slate-500">{label}</dt>
      <dd className="mt-1 text-lg font-semibold text-hidria-900" data-testid={testId}>{value}</dd>
    </div>
  );
}

export function IndicadoresPage() {
  const online = useOnline();
  const [dashboard, setDashboard] = useState<M13Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchM13Dashboard(3)
      .then(setDashboard)
      .catch((failure: unknown) => setError(failure instanceof Error ? failure.message : 'No fue posible cargar indicadores.'));
  }, []);

  return (
    <div className="space-y-4" data-testid="indicadores-page">
      <header className="rounded-lg border border-line bg-panel p-5">
        <h1 className="text-lg font-semibold text-hidria-900">Tablero institucional agregado</h1>
        <p className="mt-1 text-xs text-slate-600">
          CAP-01…04 · solo agregados anonimizados con k ≥ 3; sin razón social, RFC, IDs ni coordenadas.
        </p>
        {!online && (
          <p className="mt-2 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" data-testid="indicadores-offline">
            Sin conexión: los indicadores pueden no actualizarse; exportación deshabilitada.
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!online || !dashboard}
            onClick={() => dashboard && download('m13-indicadores.csv', dashboardAsCsv(dashboard), 'text/csv;charset=utf-8')}
            className="rounded border border-line px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"
            data-testid="indicadores-export-csv"
          >
            Exportar CSV
          </button>
          <button
            type="button"
            disabled={!online || !dashboard}
            onClick={() => dashboard && download('m13-indicadores.json', JSON.stringify(dashboard, null, 2), 'application/json')}
            className="rounded border border-line px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"
            data-testid="indicadores-export-json"
          >
            Exportar JSON
          </button>
        </div>
      </header>

      {error && <p className="rounded border border-red-200 bg-red-50 p-3 text-xs text-semaforo-crit" role="alert" data-testid="indicadores-error">{error}</p>}

      {dashboard && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Indicadores CAP">
            <dl className="rounded-lg border border-line bg-panel p-4" data-testid="cap-01">
              <h2 className="text-sm font-semibold text-hidria-900">CAP-01 · Cobertura</h2>
              <div className="mt-2 space-y-2">
                <Metric label="Diagnósticos" value={dashboard.diagnosticos_totales} testId="cap01-total" />
                <Metric label="Reportados" value={dashboard.diagnosticos_reportados} testId="cap01-reportados" />
                <Metric label="Grupos visibles" value={dashboard.cap01.length} />
              </div>
            </dl>
            <dl className="rounded-lg border border-line bg-panel p-4" data-testid="cap-02">
              <h2 className="text-sm font-semibold text-hidria-900">CAP-02 · Impacto hídrico</h2>
              {dashboard.cap02.suprimido ? (
                <p className="mt-2 text-xs text-amber-800">Suprimido por k-anonimato (k={dashboard.k}).</p>
              ) : (
                <div className="mt-2 space-y-2">
                  <Metric label="Caudal evaluado (LPS)" value={dashboard.cap02.caudal_evaluado_lps ?? 0} testId="cap02-caudal" />
                  <Metric label="Reúso potencial (m³/año)" value={dashboard.cap02.volumen_reuso_m3_anio ?? 0} testId="cap02-reuso" />
                  <Metric label="Brecha BHE (%)" value={dashboard.cap02.brecha_bhe_pct ?? '—'} />
                </div>
              )}
            </dl>
            <dl className="rounded-lg border border-line bg-panel p-4" data-testid="cap-03">
              <h2 className="text-sm font-semibold text-hidria-900">CAP-03 · Cumplimiento</h2>
              {dashboard.cap03.suprimido ? (
                <p className="mt-2 text-xs text-amber-800">Suprimido por k-anonimato (k={dashboard.k}).</p>
              ) : (
                <div className="mt-2 space-y-2">
                  <Metric label="Conformidad NOM (%)" value={dashboard.cap03.tasa_conformidad_pct ?? '—'} testId="cap03-conformidad" />
                  <Metric label="Fuera de norma" value={dashboard.cap03.parametros_no_conformes ?? 0} testId="cap03-fuera" />
                  <Metric label="Alternativas R4" value={dashboard.cap03.alternativas_r4_validadas ?? 0} />
                </div>
              )}
            </dl>
            <dl className="rounded-lg border border-line bg-panel p-4" data-testid="cap-04">
              <h2 className="text-sm font-semibold text-hidria-900">CAP-04 · Academia</h2>
              {dashboard.cap04.suprimido ? (
                <p className="mt-2 text-xs text-amber-800">Suprimido por k-anonimato (k={dashboard.k}).</p>
              ) : (
                <div className="mt-2 space-y-2">
                  <Metric label="Aula aprobados" value={dashboard.cap04.quiz_aprobados ?? 0} testId="cap04-aula" />
                  <Metric label="Insignias OB3" value={dashboard.cap04.insignias_ob3_emitidas ?? 0} testId="cap04-badges" />
                  <Metric label="Constancias NOM-151" value={dashboard.cap04.constancias_nom151 ?? 0} />
                </div>
              )}
            </dl>
          </section>

          <section className="rounded-lg border border-line bg-panel p-4" aria-labelledby="cap01-detail-title" data-testid="cap01-detail">
            <h2 id="cap01-detail-title" className="text-sm font-semibold text-hidria-900">CAP-01 · Cobertura por corredor/sector</h2>
            {dashboard.cap01.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">Sin grupos con k ≥ {dashboard.k}.</p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <caption className="sr-only">Cobertura agregada por municipio y sector</caption>
                  <thead className="border-b border-line text-[11px] uppercase text-slate-500">
                    <tr>
                      <th scope="col" className="py-1 pr-2">Municipio/corredor</th>
                      <th scope="col" className="py-1 pr-2">Sector</th>
                      <th scope="col" className="py-1 pr-2">Diagnósticos</th>
                      <th scope="col" className="py-1 pr-2">Reportados</th>
                      <th scope="col" className="py-1 pr-2">Días cierre</th>
                      <th scope="col" className="py-1">IVOH/BHE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.cap01.map((row) => (
                      <tr key={`${row.municipio}-${row.sector}`} className="border-t border-line" data-testid="cap01-row">
                        <td className="py-1 pr-2">{row.municipio}</td>
                        <td className="py-1 pr-2">{row.sector}</td>
                        <td className="py-1 pr-2">{row.diagnosticos}</td>
                        <td className="py-1 pr-2">{row.reportados}</td>
                        <td className="py-1 pr-2">{row.dias_cierre_prom ?? '—'}</td>
                        <td className="py-1">{row.ivoh_prom ?? '—'} / {row.brecha_prom ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
