import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../lib/auth/AuthProvider';
import { useOnline } from '../../lib/online';
import { useRealtimeRefresh } from '../../lib/realtime/RealtimeProvider';
import { DIAGNOSTIC_EVENTS } from '../../lib/realtime/manager';
import { diagnosticTopic } from '../../lib/realtime/types';
import {
  ReportApiError,
  emitReport,
  fetchNom151Signature,
  fetchReportHistory,
  markReportAcceptance,
  requestNom151,
  uploadReportPhoto,
  type EmitReportResult,
  type Nom151Signature,
  type ReportEmission,
} from '../../features/report/api';
import { useReportContext } from '../../features/report/hooks';
import {
  NOM_LEGEND,
  REQUIRED_PHOTOS,
  canEmit,
  canUploadPhotos,
  formatDateTime,
  missingNames,
  sanitizeText,
} from '../../features/report/types';

const inputClass = 'w-full rounded-md border border-line px-3 py-2 text-sm disabled:bg-slate-50';

function csvCell(value: string): string {
  const text = String(value);
  const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${guarded.replace(/"/g, '""')}"`;
}

export function ReportDetailPage() {
  const { diagnosticId } = useParams();
  const { claims } = useAuth();
  const online = useOnline();
  const [reloadKey, setReloadKey] = useState(0);
  const { status, data, error } = useReportContext(diagnosticId, claims?.sub, reloadKey);
  useRealtimeRefresh(
    diagnosticId ? diagnosticTopic(diagnosticId) : null,
    DIAGNOSTIC_EVENTS,
    () => setReloadKey((value) => value + 1),
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ReportApiError | null>(null);
  const [emitBusy, setEmitBusy] = useState(false);
  const [acceptanceBusy, setAcceptanceBusy] = useState<string | null>(null);
  const [emitted, setEmitted] = useState<EmitReportResult | null>(null);
  const [photoEntry, setPhotoEntry] = useState('');
  const [photoDescription, setPhotoDescription] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [history, setHistory] = useState<ReportEmission[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [nom151, setNom151] = useState<Nom151Signature | null>(null);
  const [nom151Busy, setNom151Busy] = useState(false);
  const [nom151Notice, setNom151Notice] = useState<string | null>(null);

  const diagnostic = data?.diagnostic ?? null;
  const matrix = data?.matrix ?? [];
  const reporteEmitible = data?.reporteEmitible ?? false;
  const acceptanceComplete = data?.acceptanceComplete ?? false;
  const r5Closed = (data?.r5Entries ?? []).some((entry) => entry.estado === 'cerrada');
  const reporte = emitted?.reporte ?? data?.reporte ?? null;
  const role = diagnostic?.diagnosticRole ?? null;
  const isCoordinator = canEmit(role);
  const canUpload = canUploadPhotos(role);
  const reported = diagnostic?.estado === 'reportado';
  const faltantes = actionError?.code === 'GATE_REPORTE_INCOMPLETO'
    ? (Array.isArray(actionError.details)
        ? (actionError.details as string[])
        : Array.isArray((actionError.details as { faltantes?: unknown } | undefined)?.faltantes)
          ? ((actionError.details as { faltantes: string[] }).faltantes)
          : missingNames(matrix))
    : missingNames(matrix);

  useEffect(() => {
    if (!diagnosticId) return;
    let cancelled = false;
    void fetchReportHistory(diagnosticId)
      .then((rows) => {
        if (!cancelled) {
          setHistory(rows);
          setHistoryError(null);
        }
      })
      .catch((failure: unknown) => {
        if (!cancelled) setHistoryError(failure instanceof Error ? failure.message : 'No fue posible cargar el historial.');
      });
    return () => {
      cancelled = true;
    };
  }, [diagnosticId, reloadKey]);

  useEffect(() => {
    const documentId = data?.reporte?.document_id;
    if (!documentId) {
      setNom151(null);
      return;
    }
    let cancelled = false;
    void fetchNom151Signature(documentId)
      .then((row) => {
        if (!cancelled) setNom151(row);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [data?.reporte?.document_id, reloadKey]);

  const requestNom151Signature = async () => {
    const documentId = data?.reporte?.document_id;
    if (!documentId) return;
    setNom151Busy(true);
    setNom151Notice(null);
    try {
      const result = await requestNom151(documentId);
      if (!result.ok) {
        setNom151Notice(result.message);
      } else {
        setNom151Notice(`Constancia ${result.provider === 'mock' ? 'mock/sandbox' : 'NOM-151'} emitida: ${result.folio}.`);
        setReloadKey((value) => value + 1);
      }
    } catch (failure: unknown) {
      setNom151Notice(failure instanceof Error ? failure.message : 'No fue posible solicitar la constancia.');
    } finally {
      setNom151Busy(false);
    }
  };

  const photoCount = data?.photos.length ?? 0;
  const photoEntries = data?.photoEntries ?? [];
  const matrixOk = useMemo(() => matrix.filter((row) => row.ok).length, [matrix]);
  const matrixRow = (needle: string) => matrix.find((row) => row.nombre.toLowerCase().includes(needle));
  const frameworkRows = useMemo(() => [
    {
      marco: 'NOM-001/002/003',
      estado: matrix.length === 0 ? 'Sin datos' : matrixOk === matrix.length ? 'Completo' : 'Parcial',
      evidencia: `Matriz ${matrixOk}/${matrix.length}`,
    },
    {
      marco: 'BHE / ISO 46001',
      estado: matrixRow('bhe')?.ok ? 'Validado' : 'Pendiente',
      evidencia: 'Balance R3',
    },
    {
      marco: 'IVOH',
      estado: matrixRow('ivoh')?.ok ? 'Validado' : 'Pendiente',
      evidencia: 'Factores R4',
    },
    {
      marco: 'Alternativas R4',
      estado: matrixRow('cartera')?.ok ? 'Registradas' : 'Pendientes',
      evidencia: 'Cartera M9',
    },
    {
      marco: 'ODS 6/9/12/17',
      estado: reported ? 'Reportado' : 'Pendiente',
      evidencia: 'Reporte ejecutivo',
    },
  ], [matrix, matrixOk, reported]);
  const requiredOpen = matrix.filter((row) => !row.ok);

  const submitEmit = async () => {
    if (!diagnosticId) return;
    setEmitBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const result = await emitReport(diagnosticId);
      setEmitted(result);
      setNotice(`Reporte emitido: ${result.reporte.folio}.`);
      setReloadKey((value) => value + 1);
    } catch (failure: unknown) {
      setActionError(
        failure instanceof ReportApiError
          ? failure
          : new ReportApiError('unknown', 'No fue posible emitir el reporte.'),
      );
    } finally {
      setEmitBusy(false);
    }
  };

  const uploadPhoto = async (file: File | undefined) => {
    if (!file || !diagnostic || !photoEntry) return;
    setPhotoBusy(true);
    setPhotoError(null);
    try {
      await uploadReportPhoto(diagnostic.id, photoEntry, file, photoDescription || null);
      setNotice('Foto registrada para la matriz p10.');
      setPhotoDescription('');
      setReloadKey((value) => value + 1);
    } catch (failure: unknown) {
      setPhotoError(
        failure instanceof Error ? failure.message : 'No fue posible registrar la foto.',
      );
    } finally {
      setPhotoBusy(false);
    }
  };

  if (!online) {
    return (
      <div className="rounded-lg border border-amber-300 bg-amber-50 p-5 text-amber-900" role="status">
        <p className="text-sm font-semibold">Sin conexión</p>
        <p className="mt-1 text-xs">El reporte requiere conexión para matriz/emisión; no hay emisión offline.</p>
      </div>
    );
  }
  if (status === 'loading') {
    return (
      <p className="text-sm text-slate-600" role="status">
        Cargando reporte…
      </p>
    );
  }
  if (status === 'config' || status === 'forbidden' || status === 'error' || status === 'empty' || !diagnostic) {
    return (
      <div className="rounded-lg border border-line bg-panel p-5" role="alert">
        <p className="text-sm font-semibold text-slate-900">
          {status === 'forbidden'
            ? 'No tienes permiso para ver este reporte'
            : status === 'config'
              ? 'Configuración incompleta'
              : status === 'error'
                ? 'No fue posible cargar el reporte'
                : 'Este diagnóstico no existe para ti'}
        </p>
        <p className="mt-1 text-xs text-slate-600">
          {import.meta.env.DEV
            ? error?.message
            : 'La política de seguridad por diagnóstico (RLS) o la configuración del despliegue impiden la consulta.'}
        </p>
        <Link className="mt-3 inline-block text-xs font-semibold text-hidria-700 underline" to="/reporte">
          Volver al listado
        </Link>
      </div>
    );
  }

  const emitDisabled = !isCoordinator || !reporteEmitible || !acceptanceComplete || !r5Closed || reported || emitBusy;

  return (
    <div className="mx-auto max-w-5xl" data-testid="report-detail-page">
      <Link to="/reporte" className="text-xs font-semibold text-hidria-700 underline">
        ← Volver al listado
      </Link>
      <header className="mt-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-hidria-600">
          M9 · Reporte de Diagnóstico
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-hidria-900">
          {diagnostic.company_name ?? 'Diagnóstico'}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Folio {diagnostic.folio ?? diagnostic.id.slice(0, 8)} · Fase {diagnostic.fase_actual} ·
          Estado {sanitizeText(diagnostic.estado)} · Rol: {role ?? 'sin membresía'}
        </p>
        <p className="mt-2 text-[11px] text-slate-500" data-testid="report-nom-legend">
          {NOM_LEGEND}
        </p>
      </header>

      <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="report-consolidado-title" data-testid="report-consolidado">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 id="report-consolidado-title" className="text-sm font-semibold text-hidria-900">
              Reporte consolidado por marco
            </h2>
            <p className="mt-1 text-[11px] text-slate-500">
              NOM-001/002/003 · BHE/ISO 46001 · IVOH · alternativas R4 · ODS 6/9/12/17. El PDF se emite con EF-07.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!online}
              onClick={() => {
                const rows = [['marco', 'estado', 'evidencia'], ...frameworkRows.map((row) => [row.marco, row.estado, row.evidencia])];
                const csv = rows.map((row) => row.map((value) => csvCell(String(value))).join(',')).join('\n');
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `reporte-consolidado-${diagnostic.folio ?? diagnostic.id}.csv`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="rounded border border-line px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"
              data-testid="report-export-csv"
            >
              Exportar CSV
            </button>
            <button
              type="button"
              disabled={!online}
              onClick={() => {
                const blob = new Blob([JSON.stringify({
                  diagnostic,
                  reporte,
                  matriz: matrix,
                  marcos: frameworkRows,
                }, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `reporte-consolidado-${diagnostic.folio ?? diagnostic.id}.json`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="rounded border border-line px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"
              data-testid="report-export-json"
            >
              Exportar JSON
            </button>
          </div>
        </div>
        <table className="mt-3 w-full text-left text-xs">
          <caption className="sr-only">Consolidado por marco normativo</caption>
          <thead className="border-b border-line text-[11px] uppercase text-slate-500">
            <tr><th scope="col" className="py-1 pr-2">Marco</th><th scope="col" className="py-1 pr-2">Estado</th><th scope="col" className="py-1">Evidencia</th></tr>
          </thead>
          <tbody>
            {frameworkRows.map((row) => (
              <tr key={row.marco} className="border-t border-line">
                <td className="py-1 pr-2">{row.marco}</td>
                <td className="py-1 pr-2">{row.estado}</td>
                <td className="py-1">{row.evidencia}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="report-nom151-title" data-testid="report-nom151">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 id="report-nom151-title" className="text-sm font-semibold text-hidria-900">Firma electrónica NOM-151</h2>
            <p className="mt-1 text-[11px] text-slate-500">
              Sello de tiempo y constancia de conservación vía PSC acreditado. Requiere reporte emitido.
            </p>
          </div>
          {nom151 ? (
            <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-semaforo-ok" data-testid="report-nom151-status">
              Constancia emitida
            </span>
          ) : (
            <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900" data-testid="report-nom151-status">
              Pendiente de activación institucional
            </span>
          )}
        </div>
        {nom151 ? (
          <dl className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
            <div><dt className="text-slate-500">Folio</dt><dd className="font-mono">{nom151.folio}</dd></div>
            <div><dt className="text-slate-500">Sellado</dt><dd>{nom151.stamped_at ? new Date(nom151.stamped_at).toLocaleString('es-MX') : '—'}</dd></div>
            <div><dt className="text-slate-500">Proveedor</dt><dd>{nom151.provider ?? '—'}</dd></div>
            <div className="sm:col-span-2"><dt className="text-slate-500">SHA-256 constancia</dt><dd className="break-all font-mono text-[10px]">{nom151.constancia_sha256}</dd></div>
          </dl>
        ) : (
          <button
            type="button"
            onClick={() => void requestNom151Signature()}
            disabled={!online || nom151Busy || !reporte}
            className="mt-2 rounded-md bg-hidria-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            data-testid="report-nom151-request"
          >
            {nom151Busy ? 'Solicitando…' : 'Solicitar constancia NOM-151'}
          </button>
        )}
        {nom151Notice && <p className="mt-2 text-[11px] text-slate-600" role="status" data-testid="report-nom151-notice">{nom151Notice}</p>}
      </section>

      <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="report-history-title" data-testid="report-history">
        <h2 id="report-history-title" className="text-sm font-semibold text-hidria-900">Historial de emisiones</h2>
        {historyError ? (
          <p className="mt-2 text-xs text-semaforo-crit" role="alert" data-testid="report-history-error">{historyError}</p>
        ) : history.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500" data-testid="report-history-empty">Sin emisiones registradas.</p>
        ) : (
          <ul className="mt-2 space-y-1 text-xs">
            {history.map((emission) => (
              <li key={emission.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2" data-testid="report-history-row">
                <span className="font-mono">{emission.folio}</span>
                <span className="text-slate-500">R{emission.revision} · {new Date(emission.emitido_en).toLocaleString('es-MX')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {notice && (
        <p className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-semaforo-ok" role="status" data-testid="report-notice">
          {sanitizeText(notice)}
        </p>
      )}

      <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="report-gate-title" data-testid="report-gate">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="report-gate-title" className="text-sm font-semibold text-hidria-900">
              Matriz de completitud 10/10
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {reporteEmitible
                ? 'Matriz completa: el reporte es emitible (autoridad EF-07/RPC).'
                : `Faltan ${requiredOpen.length} requisito(s); el servidor bloqueará la emisión.`}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              {matrixOk}/10 requisitos · Ficha R5: {r5Closed ? 'cerrada' : 'pendiente'} · Fotos p10:{' '}
              {photoCount}/{REQUIRED_PHOTOS}
            </p>
          </div>
          <span
            className={`rounded px-2 py-0.5 text-[11px] font-medium ${
              reporteEmitible
                ? 'bg-emerald-100 text-semaforo-ok'
                : 'bg-amber-100 text-amber-800'
            }`}
            data-testid="report-emitible-badge"
          >
            {reporteEmitible ? '10/10' : `${matrixOk}/10`}
          </span>
        </div>

        <table className="mt-3 w-full text-left text-xs" data-testid="report-matrix">
          <caption className="sr-only">Matriz de completitud del reporte</caption>
          <thead className="border-b border-line text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className="py-1 pr-2 font-medium">#</th>
              <th scope="col" className="py-1 pr-2 font-medium">Requisito</th>
              <th scope="col" className="py-1 pr-2 font-medium">Verificado en</th>
              <th scope="col" className="py-1 font-medium">Estado</th>
            </tr>
          </thead>
          <tbody>
            {matrix.map((row) => (
              <tr key={row.orden} className="border-t border-line" data-testid={`report-matrix-${row.orden}`}>
                <td className="py-1 pr-2 font-mono">{row.orden}</td>
                <td className="py-1 pr-2">{sanitizeText(row.nombre)}</td>
                <td className="py-1 pr-2">{sanitizeText(row.verificado_en)}</td>
                <td className="py-1">
                  <span className={row.ok ? 'text-semaforo-ok' : 'text-semaforo-warn'}>
                    {row.ok ? 'Cumplido' : 'Pendiente'}
                  </span>
                </td>
              </tr>
            ))}
            {matrix.length === 0 && (
              <tr><td colSpan={4} className="py-2 text-slate-500">Sin datos de matriz (RPC sin filas).</td></tr>
            )}
          </tbody>
        </table>

        {requiredOpen.length > 0 && (
          <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900" data-testid="report-missing">
            <p className="font-medium">Requisitos faltantes:</p>
            <ul className="mt-1 list-inside list-disc">
              {requiredOpen.map((row) => <li key={row.orden}>{sanitizeText(row.nombre)}</li>)}
            </ul>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <div className="mt-4 rounded-lg border border-line bg-panel p-4" data-testid="report-acceptance">
            <h2 className="text-sm font-semibold text-black-title">Checklist de aceptación TdR §2.5</h2>
            <p className="mt-1 text-xs text-gray-note">
              Condición adicional a la matriz 10/10. Marca los 13 criterios para habilitar la emisión.
            </p>
            <ul className="mt-2 space-y-1">
              {(data?.acceptanceItems ?? []).map((item) => {
                const check = data?.acceptanceChecks.find((row) => row.check_code === item.check_code);
                return (
                  <li key={item.check_code} className="flex items-center justify-between gap-2 text-xs">
                    <span>{item.orden}. {sanitizeText(item.label, 500)}</span>
                    <button
                      type="button"
                      disabled={Boolean(check) || acceptanceBusy === item.check_code || !isCoordinator}
                      onClick={() => {
                        if (!diagnosticId) return;
                        setAcceptanceBusy(item.check_code);
                        void markReportAcceptance(diagnosticId, item)
                          .then(() => setReloadKey((value) => value + 1))
                          .catch((failure: unknown) =>
                            setActionError(failure instanceof ReportApiError ? failure : new ReportApiError('unknown', 'No fue posible marcar el criterio.')),
                          )
                          .finally(() => setAcceptanceBusy(null));
                      }}
                      className="rounded border border-crimson px-2 py-1 text-[11px] font-semibold text-crimson disabled:opacity-50"
                      data-testid={`report-acceptance-${item.check_code}`}
                    >
                      {check ? 'Verificado' : 'Marcar'}
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-xs text-gray-note">
              {(data?.acceptanceChecks.length ?? 0)}/{(data?.acceptanceItems.length ?? 0)} criterios verificados
            </p>
          </div>

          {(data?.referenceSources.length ?? 0) > 0 && (
            <div className="mt-3 rounded-lg border border-line bg-beige/40 p-3" data-testid="report-sources">
              <h3 className="text-xs font-semibold text-black-title">Fuentes oficiales TdR §5.8</h3>
              <ul className="mt-1 list-inside list-disc text-[11px] text-gray-note">
                {(data?.referenceSources ?? []).map((source) => (
                  <li key={source.id}>
                    {sanitizeText(source.fuente, 120)} · {sanitizeText(source.dependencia, 120)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <button
            type="button"
            onClick={() => void submitEmit()}
            disabled={emitDisabled}
            className="rounded-md bg-hidria-700 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="report-emit"
          >
            {emitBusy ? 'Emitiendo…' : reported ? 'Reporte emitido' : 'Emitir reporte'}
          </button>
          {!isCoordinator && (
            <span className="text-[11px] text-slate-500">Sólo coordinación puede emitir.</span>
          )}
          {isCoordinator && !reporteEmitible && (
            <span className="text-[11px] text-slate-500">Completa los requisitos y las 8 fotos p10.</span>
          )}
          {isCoordinator && reporteEmitible && !r5Closed && (
            <span className="text-[11px] text-semaforo-warn">Falta la ficha BIT-R5 cerrada.</span>
          )}
        </div>
      </section>

      {actionError && (
        <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-semaforo-crit" role="alert" data-testid="report-error">
          <p>{sanitizeText(actionError.message)}</p>
          {actionError.code && <p className="mt-1 text-[11px] text-slate-500">Código: {actionError.code}</p>}
          {faltantes.length > 0 && (
            <>
              <p className="mt-1 text-xs font-medium">Requisitos faltantes:</p>
              <ul className="mt-1 list-inside list-disc text-xs" data-testid="report-error-missing">
                {faltantes.map((name) => <li key={name}>{sanitizeText(name)}</li>)}
              </ul>
            </>
          )}
          {Array.isArray((actionError.details as { criterios_pendientes?: unknown } | undefined)?.criterios_pendientes) &&
            ((actionError.details as { criterios_pendientes: string[] }).criterios_pendientes.length > 0) && (
              <>
                <p className="mt-1 text-xs font-medium">Criterios de aceptación pendientes:</p>
                <ul className="mt-1 list-inside list-disc text-xs" data-testid="report-error-criteria">
                  {(actionError.details as { criterios_pendientes: string[] }).criterios_pendientes.map((name) => (
                    <li key={name}>{sanitizeText(name)}</li>
                  ))}
                </ul>
              </>
          )}
        </div>
      )}

      <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="report-r5-title" data-testid="report-r5">
        <h2 id="report-r5-title" className="text-sm font-semibold text-hidria-900">Ficha R5</h2>
        <p className="mt-1 text-xs text-slate-600">
          Se exige al menos una ficha R5 cerrada; la autoridad es EF-07. Estado actual:{' '}
          <strong>{r5Closed ? 'cerrada' : 'pendiente'}</strong>.
        </p>
        <ul className="mt-2 text-xs">
          {(data?.r5Entries ?? []).map((entry) => (
            <li key={entry.id} className="border-t border-line py-1">
              <Link to={`/bitacora/${entry.id}`} className="font-mono text-hidria-700 underline">
                {entry.folio}
              </Link>{' '}
              · {entry.estado === 'cerrada' ? 'Cerrada' : 'Abierta'}
            </li>
          ))}
          {(data?.r5Entries ?? []).length === 0 && (
            <li className="text-slate-500">
              No hay ficha R5.{' '}
              <Link to="/bitacora" className="text-hidria-700 underline">Ir a bitácora</Link>
            </li>
          )}
        </ul>
      </section>

      <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="report-photos-title" data-testid="report-photos">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 id="report-photos-title" className="text-sm font-semibold text-hidria-900">
              Registro fotográfico (p10)
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Mínimo {REQUIRED_PHOTOS} fotos asociadas a fichas V1/V2/V3; documento vía EF-08 y folio
              server-side. Faltan {Math.max(0, REQUIRED_PHOTOS - photoCount)}.
            </p>
          </div>
          <span className="rounded bg-surface px-2 py-0.5 text-[11px] text-slate-600" data-testid="report-photo-count">
            {photoCount}/{REQUIRED_PHOTOS}
          </span>
        </div>

        <ul className="mt-2 space-y-1 text-xs">
          {(data?.photos ?? []).map((photo) => (
            <li key={photo.id} className="flex flex-wrap items-center gap-2 border-t border-line py-1" data-testid={`report-photo-${photo.id}`}>
              <span className="font-mono text-[11px] text-slate-700">{photo.folio}</span>
              <span className="text-slate-500">{photo.entry_clave} · {photo.entry_folio}</span>
              {photo.document_id ? (
                <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] text-semaforo-ok">Documento</span>
              ) : (
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">Sin documento</span>
              )}
              {photo.descripcion && <span className="text-slate-500">{sanitizeText(photo.descripcion)}</span>}
            </li>
          ))}
          {(data?.photos ?? []).length === 0 && <li className="text-slate-500">Sin fotos registradas.</li>}
        </ul>

        {canUpload && !reported && (
          <div className="mt-3 space-y-2 rounded border border-line p-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label htmlFor="report-photo-entry" className="block text-xs font-medium text-slate-700">
                  Ficha V1/V2/V3
                </label>
                <select
                  id="report-photo-entry"
                  value={photoEntry}
                  onChange={(event) => setPhotoEntry(event.target.value)}
                  className={`${inputClass} mt-1`}
                  data-testid="report-photo-entry"
                >
                  <option value="">Selecciona…</option>
                  {photoEntries.map((entry) => (
                    <option key={entry.id} value={entry.id}>{entry.clave} · {entry.folio}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="report-photo-description" className="block text-xs font-medium text-slate-700">
                  Descripción (opcional)
                </label>
                <input
                  id="report-photo-description"
                  value={photoDescription}
                  onChange={(event) => setPhotoDescription(event.target.value)}
                  className={`${inputClass} mt-1`}
                />
              </div>
            </div>
            <label
              htmlFor="report-photo-file"
              className={`inline-block cursor-pointer rounded border border-line px-3 py-1.5 text-xs font-semibold text-slate-700 ${
                photoBusy || !photoEntry ? 'pointer-events-none opacity-50' : ''
              }`}
            >
              {photoBusy ? 'Subiendo…' : 'Adjuntar foto'}
            </label>
            <input
              id="report-photo-file"
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={photoBusy || !photoEntry}
              onChange={(event) => void uploadPhoto(event.target.files?.[0])}
              data-testid="report-photo-file"
            />
            {photoEntries.length === 0 && (
              <p className="text-[11px] text-slate-500">
                No hay fichas V1/V2/V3; crea una en <Link to="/bitacora" className="underline">bitácora</Link>.
              </p>
            )}
            {photoError && (
              <p role="alert" className="text-xs text-semaforo-crit" data-testid="report-photo-error">
                {sanitizeText(photoError)}
              </p>
            )}
          </div>
        )}
        {!canUpload && (
          <p className="mt-2 text-[11px] text-slate-500">
            Sólo coordinación/equipo pueden subir fotos.
          </p>
        )}
      </section>

      {reported && (
        <section className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4" aria-labelledby="report-download-title" data-testid="report-download">
          <h2 id="report-download-title" className="text-sm font-semibold text-semaforo-ok">
            Reporte emitido
          </h2>
          {reporte ? (
            <>
              <p className="mt-1 text-xs text-slate-700">
                Folio <strong>{sanitizeText(reporte.folio)}</strong> · Emitido {formatDateTime(reporte.emitido_en)}
              </p>
              <p className="mt-1 text-[11px] text-slate-600">
                URL de descarga válida 900 s. La descarga se abre en una pestaña nueva.
              </p>
              <a
                href={reporte.url_prefirmada_15min}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-block rounded-md bg-hidria-700 px-4 py-2 text-sm font-semibold text-white hover:bg-hidria-800"
                data-testid="report-download-link"
              >
                Descargar PDF
              </a>
            </>
          ) : (
            <p className="mt-1 text-xs text-slate-700">
              {canEmit(role)
                ? 'El reporte está emitido pero no se pudo obtener la URL de descarga. Reintenta o consulta a soporte.'
                : 'El reporte está emitido. La descarga está disponible para coordinación.'}
            </p>
          )}
          {data?.reportError && canEmit(role) && (
            <p role="alert" className="mt-2 text-xs text-semaforo-crit" data-testid="report-download-error">
              {sanitizeText(data.reportError)}
            </p>
          )}
          <p className="mt-2 text-[11px] text-slate-500">{NOM_LEGEND}</p>
        </section>
      )}

      {reported && diagnostic.reporte_document_id && (
        <p className="mt-3 text-[11px] text-slate-500">
          Documento {sanitizeText(diagnostic.reporte_document_id)} · estado {sanitizeText(diagnostic.estado)}
        </p>
      )}
    </div>
  );
}
