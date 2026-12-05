import { useState } from 'react';
import { downloadDocument } from '../../features/checklist/api';
import { SampleApiError, emitLabDictamen } from '../../features/samples/api';
import { uploadLabReport, type LabReportUpload } from '../../features/documents/labReport';
import {
  DICTAMEN_GLOBAL_LABEL,
  LAB_CAPTURE_ESTADOS,
  canCaptureLab,
  canWrite,
  formatDateTime,
  isComplete,
  isDictaminated,
  requiresEmaWarning,
  sanitizeText,
  validateLabResults,
  type LabResult,
  type LabResultInput,
  type QualityParameter,
  type Sample,
  type SampleDiagnostic,
} from '../../features/samples/types';

const inputClass = 'w-full rounded border border-line px-2 py-1 text-xs disabled:bg-slate-50';

interface Props {
  sample: Sample;
  transfers: import('../../features/samples/types').CustodyTransfer[];
  labResults: LabResult[];
  catalog: QualityParameter[];
  role: SampleDiagnostic['diagnosticRole'];
  online: boolean;
  onChanged: () => void;
}

function initialRows(
  params: string[],
  catalog: QualityParameter[],
  existing: LabResult[],
): Record<string, LabResultInput> {
  const rows: Record<string, LabResultInput> = {};
  for (const code of params) {
    const current = existing.find((row) => row.param_code === code);
    rows[code] = {
      param_code: code,
      valor: current?.valor ?? '',
      unidad: current?.unidad ?? catalog.find((item) => item.code === code)?.unidad_default ?? '',
      metodo: current?.metodo ?? null,
    };
  }
  return rows;
}

export function LaboratorySection({
  sample,
  transfers,
  labResults,
  catalog,
  role,
  online,
  onChanged,
}: Props) {
  const params = sample.params_solicitados ?? [];
  const [rows, setRows] = useState<Record<string, LabResultInput>>(() =>
    initialRows(params, catalog, labResults),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SampleApiError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [report, setReport] = useState<LabReportUpload | null>(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const custodyComplete = isComplete(transfers);
  const dictaminated = isDictaminated(sample);
  const writable = canWrite(role);
  const canCapture = canCaptureLab(sample, transfers, role);
  const emaWarning = requiresEmaWarning(sample);
  const globalLabel = sample.dictamen_manual
    ? DICTAMEN_GLOBAL_LABEL[sample.dictamen_manual]
    : null;

  const existingReportId = labResults.find((row) => row.informe_document_id)?.informe_document_id ?? null;

  const attachReport = async (file: File | null) => {
    if (!file) return;
    setReportError(null);
    if (!online) {
      setReportError('El informe requiere conexión; no se sube offline.');
      return;
    }
    setReportBusy(true);
    try {
      const uploaded = await uploadLabReport({ diagnosticId: sample.diagnostic_id, file });
      setReport(uploaded);
    } catch (failure: unknown) {
      setReportError(failure instanceof Error ? failure.message : 'No fue posible subir el informe.');
    } finally {
      setReportBusy(false);
    }
  };

  const openReport = async (documentId: string) => {
    setReportError(null);
    try {
      const link = await downloadDocument(documentId);
      window.open(link.download_url, '_blank', 'noopener,noreferrer');
    } catch (failure: unknown) {
      setReportError(failure instanceof Error ? failure.message : 'No fue posible abrir el informe.');
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setFormError(null);
    setNotice(null);
    if (!online) {
      setFormError('El dictamen requiere conexión; no se persiste offline.');
      return;
    }
    const ordered = params.map((code) => rows[code]).filter(Boolean);
    const validation = validateLabResults(params, rows);
    if (validation) {
      setFormError(validation);
      return;
    }
    setBusy(true);
    try {
      const response = await emitLabDictamen(sample.id, ordered, report?.documentId ?? null);
      setNotice(
        `Dictamen registrado: ${DICTAMEN_GLOBAL_LABEL[response.dictamen_manual]}. La muestra quedó en resultados recibidos.`,
      );
      onChanged();
    } catch (failure: unknown) {
      setError(
        failure instanceof SampleApiError
          ? failure
          : new SampleApiError('unknown', 'No fue posible registrar el dictamen.'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="mt-4 rounded-lg border border-line bg-panel p-4"
      aria-labelledby="lab-title"
      data-testid="lab-section"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="lab-title" className="text-sm font-semibold text-hidria-900">
            Laboratorio y dictamen
          </h2>
          <p className="mt-1 text-[11px] text-slate-500">
            Resultados por parámetro solicitado y dictamen global. La escritura es exclusiva de EF-10;
            la UI no escribe `lab_results` ni `samples`. p6 se resuelve en la matriz del reporte.
          </p>
        </div>
        {globalLabel && (
          <span
            className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
              sample.dictamen_manual === 'cumple'
                ? 'bg-emerald-100 text-semaforo-ok'
                : sample.dictamen_manual === 'no_cumple'
                  ? 'bg-red-100 text-semaforo-crit'
                  : 'bg-amber-100 text-amber-800'
            }`}
            data-testid="lab-global"
          >
            {globalLabel}
          </span>
        )}
      </div>

      {notice && (
        <p className="mt-3 rounded border border-emerald-200 bg-emerald-50 p-2 text-xs text-semaforo-ok" role="status" data-testid="lab-notice">
          {sanitizeText(notice)}
        </p>
      )}

      {!custodyComplete && (
        <div className="mt-3 rounded border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900" data-testid="lab-blocked">
          <p className="font-semibold">Dictamen bloqueado: la custodia no está completa (3/3).</p>
          <p className="mt-1">
            Completa las tres transferencias firmadas por usuarios distintos antes de capturar resultados.
          </p>
          <a href="#custody-stepper" className="mt-2 inline-block font-semibold text-hidria-700 underline">
            Revisar la cadena de custodia
          </a>
        </div>
      )}

      {custodyComplete && dictaminated && (
        <div className="mt-3" data-testid="lab-readonly">
          <p className="text-xs text-slate-600">
            Muestra dictaminada{sample.dictaminado_en ? ` el ${formatDateTime(sample.dictaminado_en)}` : ''}.
            El formulario es de solo lectura; un segundo dictamen devuelve 409.
          </p>
          <table className="mt-2 w-full text-left text-xs">
            <caption className="sr-only">Resultados de laboratorio dictaminados</caption>
            <thead className="border-b border-line text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="py-1 pr-2 font-medium">Parámetro</th>
                <th scope="col" className="py-1 pr-2 font-medium">Valor</th>
                <th scope="col" className="py-1 pr-2 font-medium">Unidad</th>
                <th scope="col" className="py-1 pr-2 font-medium">Método</th>
                <th scope="col" className="py-1 font-medium">Dictamen</th>
              </tr>
            </thead>
            <tbody>
              {(labResults.length > 0 ? labResults : params.map((code) => ({
                param_code: code,
                valor: '—',
                unidad: '—',
                metodo: null,
                informe_document_id: null,
                dictamen: null,
                dictamen_estado: null,
                limite_aplicable: null,
                norma_ref: null,
                sample_id: sample.id,
                created_by: null,
                created_at: '',
              }))).map((row) => (
                <tr key={row.param_code} className="border-t border-line" data-testid={`lab-result-${row.param_code}`}>
                  <td className="py-1 pr-2 font-mono">{row.param_code}</td>
                  <td className="py-1 pr-2">{sanitizeText(row.valor)}</td>
                  <td className="py-1 pr-2">{sanitizeText(row.unidad)}</td>
                  <td className="py-1 pr-2">{sanitizeText(row.metodo ?? '—')}</td>
                  <td className="py-1">
                    {row.dictamen_estado === 'cumple'
                      ? 'Cumple'
                      : row.dictamen_estado === 'fuera_de_norma'
                        ? 'Fuera de norma'
                        : row.dictamen_estado === 'no_aplica'
                          ? 'No aplica'
                          : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {custodyComplete && !dictaminated && !writable && (
        <p className="mt-3 text-xs text-slate-500" data-testid="lab-readonly-role">
          Sólo coordinación/equipo pueden registrar el dictamen; tu rol es de lectura.
        </p>
      )}

      {custodyComplete && !dictaminated && writable && !LAB_CAPTURE_ESTADOS.includes(sample.estado) && (
        <p className="mt-3 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" data-testid="lab-blocked-state">
          La muestra está en estado “{sanitizeText(sample.estado)}”; el dictamen sólo se permite en
          colectada, enviada o en análisis.
        </p>
      )}

      {emaWarning && (
        <p className="mt-3 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" role="status" data-testid="lab-ema-warning">
          La norma {sanitizeText(sample.norma_ref)} exige laboratorio con acreditación EMA; el servidor
          rechazará el dictamen con `VALIDATION_LAB_NO_ACREDITADO` si no aplica. La UI no pre-valida el gate.
        </p>
      )}

      {existingReportId && !canCapture && (
        <div className="mt-3 rounded border border-line bg-surface p-3 text-xs" data-testid="lab-report-readonly">
          <p className="font-semibold text-slate-700">Informe de laboratorio adjunto</p>
          <p className="mt-1 text-[11px] text-slate-500">Documento registrado en R2 (EF-08), lectura bajo RLS.</p>
          <button
            type="button"
            onClick={() => void openReport(existingReportId)}
            className="mt-2 font-semibold text-hidria-700 underline"
            data-testid="lab-report-download"
          >
            Descargar informe
          </button>
        </div>
      )}

      {canCapture && (
        <>
        <div className="mt-3 rounded border border-line bg-surface p-3" data-testid="lab-report">
          <p className="text-xs font-semibold text-slate-700">Informe de laboratorio (R2, EF-08)</p>
          <p className="mt-1 text-[11px] text-slate-500">
            PDF/imagen firmado por el laboratorio. Se adjunta al dictamen; el archivo nunca pasa por la EF.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              type="file"
              accept="application/pdf,image/png,image/jpeg"
              disabled={!online || reportBusy || busy}
              onChange={(event) => void attachReport(event.target.files?.[0] ?? null)}
              className="text-xs"
              data-testid="lab-report-file"
            />
            {reportBusy && <span className="text-[11px] text-slate-500">Subiendo…</span>}
            {report && (
              <span className="text-[11px] text-emerald-700" data-testid="lab-report-ready">
                Adjunto listo · {sanitizeText(report.filename)} · SHA-256 {report.sha256.slice(0, 12)}…
              </span>
            )}
            {(report?.documentId || existingReportId) && (
              <button
                type="button"
                onClick={() => void openReport(report?.documentId ?? existingReportId ?? '')}
                className="text-[11px] font-semibold text-hidria-700 underline"
                data-testid="lab-report-download"
              >
                Descargar informe
              </button>
            )}
          </div>
          {reportError && <p className="mt-1 text-[11px] text-semaforo-crit" role="alert">{reportError}</p>}
        </div>

        <form className="mt-3" onSubmit={(event) => void submit(event)} data-testid="lab-form">
          <p className="text-[11px] text-slate-500">
            Debes capturar exactamente todos los parámetros solicitados; el dictamen global se deriva en
            el servidor (todos cumple → Cumple; todos no → No cumple; mixto → Parcial).
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">Captura de resultados de laboratorio</caption>
              <thead className="border-b border-line text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="py-1 pr-2 font-medium">Parámetro</th>
                  <th scope="col" className="py-1 pr-2 font-medium">Valor</th>
                  <th scope="col" className="py-1 pr-2 font-medium">Unidad</th>
                  <th scope="col" className="py-1 pr-2 font-medium">Método (opcional)</th>
                  <th scope="col" className="py-1 font-medium">Cálculo EF-10</th>
                </tr>
              </thead>
              <tbody>
                {params.map((code) => {
                  const row = rows[code];
                  const parameter = catalog.find((item) => item.code === code);
                  return (
                    <tr key={code} className="border-t border-line">
                      <td className="py-1 pr-2">
                        <span className="font-mono">{code}</span>
                        {parameter && <span className="block text-[10px] text-slate-500">{sanitizeText(parameter.nombre)}</span>}
                      </td>
                      <td className="py-1 pr-2">
                        <label htmlFor={`lab-valor-${code}`} className="sr-only">Valor de {code}</label>
                        <input
                          id={`lab-valor-${code}`}
                          inputMode="decimal"
                          value={row.valor}
                          onChange={(event) =>
                            setRows({ ...rows, [code]: { ...row, valor: event.target.value } })
                          }
                          className={inputClass}
                          data-testid={`lab-valor-${code}`}
                        />
                      </td>
                      <td className="py-1 pr-2">
                        <label htmlFor={`lab-unidad-${code}`} className="sr-only">Unidad de {code}</label>
                        <input
                          id={`lab-unidad-${code}`}
                          value={row.unidad}
                          onChange={(event) =>
                            setRows({ ...rows, [code]: { ...row, unidad: event.target.value } })
                          }
                          className={inputClass}
                          data-testid={`lab-unidad-${code}`}
                        />
                      </td>
                      <td className="py-1 pr-2">
                        <label htmlFor={`lab-metodo-${code}`} className="sr-only">Método de {code}</label>
                        <input
                          id={`lab-metodo-${code}`}
                          value={row.metodo ?? ''}
                          onChange={(event) =>
                            setRows({ ...rows, [code]: { ...row, metodo: event.target.value || null } })
                          }
                          className={inputClass}
                          data-testid={`lab-metodo-${code}`}
                        />
                      </td>
                      <td className="py-1">
                        <span className="text-[10px] text-slate-500" data-testid={`lab-dictamen-${code}`}>
                          Automático (NOM)
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="mt-3 rounded-md bg-hidria-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            data-testid="lab-submit"
          >
            {busy ? 'Dictaminando…' : 'Registrar dictamen'}
          </button>
          {formError && (
            <p role="alert" className="mt-2 text-xs text-semaforo-crit" data-testid="lab-form-error">
              {sanitizeText(formError)}
            </p>
          )}
        </form>
        </>
      )}

      {error && (
        <div className="mt-3 rounded border border-red-200 bg-red-50 p-2 text-xs text-semaforo-crit" role="alert" data-testid="lab-error">
          <p>{sanitizeText(error.message)}</p>
          {error.code && <p className="mt-1 text-[11px] text-slate-500">Código: {error.code}</p>}
          {error.code === 'GATE_CUSTODIA' && (
            <p className="mt-1">La cadena de custodia debe estar completa (3/3) y válida.</p>
          )}
          {error.code === 'CONFLICT_STATE' && (
            <p className="mt-1">La muestra ya fue dictaminada; recarga para ver el resultado.</p>
          )}
        </div>
      )}

      {!online && (
        <p className="mt-3 text-[11px] text-slate-500">
          Sin conexión: el dictamen está deshabilitado; no se persiste un borrador offline.
        </p>
      )}
    </section>
  );
}
