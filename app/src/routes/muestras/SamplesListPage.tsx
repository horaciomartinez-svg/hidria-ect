import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../lib/auth/AuthProvider';
import { useOnline } from '../../lib/online';
import { useRealtimeRefresh } from '../../lib/realtime/RealtimeProvider';
import { ORG_EVENTS } from '../../lib/realtime/manager';
import { orgTopic } from '../../lib/realtime/types';
import { createSample, listQualityParameters } from '../../features/samples/api';
import { useSamplesList } from '../../features/samples/hooks';
import {
  ESTADOS,
  ESTADO_LABEL,
  PUNTOS,
  PUNTO_LABEL,
  TIPOS,
  TIPO_LABEL,
  canWrite,
  formatDate,
  sanitizeText,
  validateSampleInput,
  type Punto,
  type QualityParameter,
  type SampleEstado,
  type SampleCreateInput,
  type TipoMuestra,
} from '../../features/samples/types';

const inputClass = 'mt-1 w-full rounded-md border border-line px-3 py-2 text-sm disabled:bg-slate-50';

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
      data-sample-state={kind}
    >
      <p className="text-sm font-semibold">{title}</p>
      {detail && <p className="mt-1 text-xs leading-relaxed">{detail}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

const initialForm: SampleCreateInput = {
  punto: 'descarga_final',
  tipo_muestra: 'simple',
  n_simples: null,
  caudal_momentaneo: null,
  preservacion: null,
  params_solicitados: [],
  norma_ref: null,
  laboratorio: null,
  acreditacion_ema: false,
};

export function SamplesListPage() {
  const { claims } = useAuth();
  const online = useOnline();
  const [reloadKey, setReloadKey] = useState(0);
  useRealtimeRefresh(
    claims?.organizationId ? orgTopic(claims.organizationId) : null,
    ORG_EVENTS,
    () => setReloadKey((value) => value + 1),
  );
  const { status, data, error } = useSamplesList(claims?.sub, reloadKey);
  const [catalog, setCatalog] = useState<QualityParameter[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<SampleCreateInput>(initialForm);
  const [diagnosticId, setDiagnosticId] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [estadoFilter, setEstadoFilter] = useState<SampleEstado | ''>('');
  const [puntoFilter, setPuntoFilter] = useState<Punto | ''>('');

  useEffect(() => {
    if (!online) return;
    void listQualityParameters()
      .then(setCatalog)
      .catch((failure: unknown) => {
        setCatalogError(failure instanceof Error ? failure.message : 'No fue posible cargar el catálogo.');
      });
  }, [online]);

  const writableDiagnostics = useMemo(
    () => data.filter((row) => canWrite(row.diagnosticRole)),
    [data],
  );

  const filteredData = useMemo(
    () =>
      data
        .map((row) => ({
          ...row,
          samples: row.samples.filter(
            (sample) =>
              (!estadoFilter || sample.estado === estadoFilter) &&
              (!puntoFilter || sample.punto === puntoFilter),
          ),
        }))
        .filter((row) => row.samples.length > 0 || (!estadoFilter && !puntoFilter)),
    [data, estadoFilter, puntoFilter],
  );
  const filtersActive = estadoFilter !== '' || puntoFilter !== '';

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setNotice(null);
    if (!diagnosticId) {
      setFormError('Selecciona el diagnóstico de la muestra.');
      return;
    }
    if (!online) {
      setFormError('Las muestras requieren conexión; no se persiste un borrador offline.');
      return;
    }
    const validation = validateSampleInput(form);
    if (validation) {
      setFormError(validation);
      return;
    }
    setBusy(true);
    try {
      const created = await createSample(diagnosticId, form);
      setNotice(`Muestra ${created.codigo} creada (folio server-side).`);
      setForm(initialForm);
      setFormOpen(false);
      setReloadKey((value) => value + 1);
    } catch (failure: unknown) {
      setFormError(failure instanceof Error ? failure.message : 'No fue posible crear la muestra.');
    } finally {
      setBusy(false);
    }
  };

  if (!online) {
    return (
      <Notice
        kind="offline"
        title="Sin conexión"
        detail="La captura de muestras y firmas de custodia requiere conexión. No hay borrador persistente offline en F1 (solo memoria del formulario)."
      />
    );
  }
  if (status === 'loading') {
    return (
      <p className="text-sm text-slate-600" role="status">
        Cargando muestras…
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
        title="No tienes permiso para ver muestras"
        detail="La política de seguridad por diagnóstico (RLS) ha denegado la consulta."
      />
    );
  }
  if (status === 'error') {
    return (
      <Notice
        kind="error"
        title="No fue posible cargar las muestras"
        detail={import.meta.env.DEV ? error?.message : 'Intenta de nuevo más tarde.'}
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl" data-testid="samples-list-page">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-hidria-600">
            M7 · Muestreo y cadena de custodia
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-hidria-900">Muestras</h1>
          <p className="mt-1 text-sm text-slate-600">
            Muestras del diagnóstico con folio server-side y las 3 transferencias de custodia
            (muestreo → entrega → recepción). Las firmas son nombre escrito y requieren conexión.
          </p>
        </div>
        {writableDiagnostics.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setFormOpen(true);
              setDiagnosticId(writableDiagnostics[0].id);
              setFormError(null);
              setNotice(null);
            }}
            className="rounded-md bg-hidria-700 px-4 py-2 text-sm font-semibold text-white hover:bg-hidria-800"
            data-testid="samples-new"
          >
            Nueva muestra
          </button>
        )}
      </header>

      {notice && (
        <p className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-semaforo-ok" role="status" data-testid="samples-notice">
          {sanitizeText(notice)}
        </p>
      )}
      {catalogError && (
        <p className="mt-3 text-xs text-semaforo-crit" role="alert">{sanitizeText(catalogError)}</p>
      )}

      {formOpen && (
        <section className="mt-4 rounded-lg border border-line bg-panel p-5" aria-labelledby="sample-create-title" data-testid="sample-create-form">
          <h2 id="sample-create-title" className="text-sm font-semibold text-hidria-900">
            Nueva muestra
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            El servidor fija folio, organización, fecha de colecta y estado `planificada`; no se envían
            desde la UI. El borrador es solo memoria de este formulario.
          </p>
          <form className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(event) => void submit(event)}>
            <div>
              <label htmlFor="sample-diagnostic" className="block text-xs font-medium text-slate-700">Diagnóstico</label>
              <select
                id="sample-diagnostic"
                value={diagnosticId}
                onChange={(event) => setDiagnosticId(event.target.value)}
                className={inputClass}
                data-testid="sample-diagnostic"
              >
                {writableDiagnostics.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.company_name ?? row.folio ?? row.id.slice(0, 8)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sample-punto" className="block text-xs font-medium text-slate-700">Punto</label>
              <select
                id="sample-punto"
                value={form.punto}
                onChange={(event) => setForm({ ...form, punto: event.target.value as Punto })}
                className={inputClass}
                data-testid="sample-punto"
              >
                {PUNTOS.map((punto) => (
                  <option key={punto} value={punto}>{PUNTO_LABEL[punto]}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sample-tipo" className="block text-xs font-medium text-slate-700">Tipo de muestra</label>
              <select
                id="sample-tipo"
                value={form.tipo_muestra}
                onChange={(event) => setForm({ ...form, tipo_muestra: event.target.value as TipoMuestra, n_simples: null })}
                className={inputClass}
                data-testid="sample-tipo"
              >
                {TIPOS.map((tipo) => (
                  <option key={tipo} value={tipo}>{TIPO_LABEL[tipo]}</option>
                ))}
              </select>
            </div>
            {form.tipo_muestra === 'compuesta' && (
              <div>
                <label htmlFor="sample-nsimples" className="block text-xs font-medium text-slate-700">N.º de simples</label>
                <input
                  id="sample-nsimples"
                  type="number"
                  min="1"
                  value={form.n_simples ?? ''}
                  onChange={(event) => setForm({ ...form, n_simples: event.target.value ? Number(event.target.value) : null })}
                  className={inputClass}
                  data-testid="sample-nsimples"
                />
              </div>
            )}
            <div>
              <label htmlFor="sample-caudal" className="block text-xs font-medium text-slate-700">Caudal momentáneo (m³/s, opcional)</label>
              <input
                id="sample-caudal"
                inputMode="decimal"
                value={form.caudal_momentaneo ?? ''}
                onChange={(event) => setForm({ ...form, caudal_momentaneo: event.target.value || null })}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="sample-preservacion" className="block text-xs font-medium text-slate-700">Preservación (opcional)</label>
              <input
                id="sample-preservacion"
                value={form.preservacion ?? ''}
                onChange={(event) => setForm({ ...form, preservacion: event.target.value || null })}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="sample-norma" className="block text-xs font-medium text-slate-700">Norma de referencia</label>
              <input
                id="sample-norma"
                value={form.norma_ref ?? ''}
                onChange={(event) => setForm({ ...form, norma_ref: event.target.value || null })}
                className={inputClass}
                placeholder="NOM-001, NOM-002…"
              />
            </div>
            <div>
              <label htmlFor="sample-lab" className="block text-xs font-medium text-slate-700">Laboratorio</label>
              <input
                id="sample-lab"
                value={form.laboratorio ?? ''}
                onChange={(event) => setForm({ ...form, laboratorio: event.target.value || null })}
                className={inputClass}
              />
            </div>
            <div className="flex items-center gap-2 pt-5">
              <input
                id="sample-ema"
                type="checkbox"
                checked={form.acreditacion_ema}
                onChange={(event) => setForm({ ...form, acreditacion_ema: event.target.checked })}
                data-testid="sample-ema"
              />
              <label htmlFor="sample-ema" className="text-xs text-slate-700">Laboratorio con acreditación EMA</label>
            </div>
            <fieldset className="sm:col-span-2 lg:col-span-3">
              <legend className="text-xs font-medium text-slate-700">Parámetros solicitados (obligatorio, ≥1)</legend>
              <div className="mt-1 grid gap-1 sm:grid-cols-2 lg:grid-cols-3" data-testid="sample-params">
                {catalog.map((parameter) => {
                  const checked = form.params_solicitados.includes(parameter.code);
                  return (
                    <label key={parameter.code} className="flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        data-testid={`sample-param-${parameter.code}`}
                        checked={checked}
                        onChange={(event) =>
                          setForm({
                            ...form,
                            params_solicitados: event.target.checked
                              ? [...form.params_solicitados, parameter.code]
                              : form.params_solicitados.filter((code) => code !== parameter.code),
                          })
                        }
                      />
                      {sanitizeText(parameter.nombre)} <span className="font-mono text-[10px] text-slate-400">{parameter.code}</span>
                    </label>
                  );
                })}
                {catalog.length === 0 && <p className="text-xs text-slate-500">Catálogo no disponible.</p>}
              </div>
            </fieldset>
            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-3">
              <button
                type="submit"
                disabled={busy}
                className="rounded-md bg-hidria-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                data-testid="sample-submit"
              >
                {busy ? 'Creando…' : 'Crear muestra'}
              </button>
              <button type="button" onClick={() => setFormOpen(false)} className="rounded-md border border-line px-4 py-2 text-sm font-semibold text-slate-700">
                Cancelar
              </button>
            </div>
          </form>
          {formError && (
            <p role="alert" className="mt-3 text-xs text-semaforo-crit" data-testid="sample-form-error">
              {sanitizeText(formError)}
            </p>
          )}
        </section>
      )}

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
        <div className="mt-5 space-y-4">
          <div className="mb-3 flex flex-wrap items-end gap-3 rounded-lg border border-line bg-panel p-3" data-testid="samples-filters">
            <div>
              <label htmlFor="filter-estado" className="block text-[11px] font-medium text-slate-700">Estado</label>
              <select
                id="filter-estado"
                value={estadoFilter}
                onChange={(event) => setEstadoFilter(event.target.value as SampleEstado | '')}
                className="mt-1 rounded-md border border-line px-2 py-1 text-xs"
                data-testid="filter-estado"
              >
                <option value="">Todos</option>
                {ESTADOS.map((estado) => <option key={estado} value={estado}>{ESTADO_LABEL[estado]}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="filter-punto" className="block text-[11px] font-medium text-slate-700">Punto de muestreo</label>
              <select
                id="filter-punto"
                value={puntoFilter}
                onChange={(event) => setPuntoFilter(event.target.value as Punto | '')}
                className="mt-1 rounded-md border border-line px-2 py-1 text-xs"
                data-testid="filter-punto"
              >
                <option value="">Todos</option>
                {PUNTOS.map((punto) => <option key={punto} value={punto}>{PUNTO_LABEL[punto]}</option>)}
              </select>
            </div>
            <button
              type="button"
              onClick={() => { setEstadoFilter(''); setPuntoFilter(''); }}
              className="rounded-md border border-line px-2 py-1 text-xs font-semibold text-slate-600 disabled:opacity-40"
              disabled={!filtersActive}
              data-testid="filter-clear"
            >
              Limpiar filtros
            </button>
            <span className="text-[11px] text-slate-500" data-testid="filter-count">
              {filteredData.reduce((total, row) => total + row.samples.length, 0)} muestra(s)
            </span>
          </div>

          {filteredData.map((row) => (
            <section key={row.id} className="rounded-lg border border-line bg-panel p-4" data-testid="samples-diagnostic">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{row.company_name ?? 'Empresa sin nombre'}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Diagnóstico {row.folio ?? row.id.slice(0, 8)} · Fase {row.fase_actual} · Rol:{' '}
                    {row.diagnosticRole ?? 'sin membresía'}
                  </p>
                </div>
                <span className="text-[11px] text-slate-500">{row.samples.length} muestra(s)</span>
              </div>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {row.samples.map((sample) => (
                  <li key={sample.id} className="rounded border border-line p-3 text-xs" data-testid="sample-row">
                    <p className="font-mono font-semibold text-hidria-900">{sample.codigo}</p>
                    <p className="mt-1 text-slate-600">
                      {ESTADO_LABEL[sample.estado]} · {PUNTO_LABEL[sample.punto]} · {TIPO_LABEL[sample.tipo_muestra]}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Custodia {sample.maxSequence}/3 · {formatDate(sample.colecta_ts)}
                    </p>
                    <Link to={`/muestras/${sample.id}`} className="mt-2 inline-block font-semibold text-hidria-700 underline" data-testid="sample-open">
                      Abrir muestra
                    </Link>
                  </li>
                ))}
                {row.samples.length === 0 && (
                  <li className="text-xs text-slate-500">Sin muestras con estos filtros.</li>
                )}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
