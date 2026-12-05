import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../lib/auth/AuthProvider';
import { useOnline } from '../../lib/online';
import { useRealtimeRefresh } from '../../lib/realtime/RealtimeProvider';
import { DIAGNOSTIC_EVENTS } from '../../lib/realtime/manager';
import { diagnosticTopicForSample } from '../../lib/realtime/topics';
import { SampleApiError, addCustodyTransfer } from '../../features/samples/api';
import { useSampleContext } from '../../features/samples/hooks';
import { LaboratorySection } from './LaboratorySection';
import {
  ESTADO_LABEL,
  ETAPAS,
  ETAPA_LABEL,
  PUNTO_LABEL,
  TIPO_LABEL,
  canWrite,
  etapaForSequence,
  formatDateTime,
  isComplete,
  nextSequence,
  roleLabel,
  sanitizeText,
  validateTransferInput,
  type TransferInput,
} from '../../features/samples/types';

const inputClass = 'mt-1 w-full rounded-md border border-line px-3 py-2 text-sm disabled:bg-slate-50';

const emptyTransfer: TransferInput = {
  temperatura_recepcion: null,
  integridad_recipiente: true,
};

export function SampleDetailPage() {
  const { sampleId } = useParams();
  const { claims } = useAuth();
  const online = useOnline();
  const [reloadKey, setReloadKey] = useState(0);
  const { status, data, error } = useSampleContext(sampleId, claims?.sub, reloadKey);
  useRealtimeRefresh(
    diagnosticTopicForSample(data?.sample),
    DIAGNOSTIC_EVENTS,
    () => setReloadKey((value) => value + 1),
  );
  const [form, setForm] = useState<TransferInput>(emptyTransfer);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<SampleApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const sample = data?.sample ?? null;
  const diagnostic = data?.diagnostic ?? null;
  const transfers = data?.transfers ?? [];
  const sequence = nextSequence(transfers);
  const complete = isComplete(transfers);
  const currentUserId = claims?.sub ?? null;
  const signedByCurrent = Boolean(
    currentUserId && transfers.some((transfer) => transfer.recorded_by === currentUserId),
  );
  const writable = canWrite(diagnostic?.diagnosticRole ?? null) && !complete && !signedByCurrent;
  const signerName = data?.profileName ?? claims?.email ?? 'usuario actual';
  const signerRole = roleLabel(diagnostic?.diagnosticRole ?? null);

  const submitTransfer = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setActionError(null);
    setNotice(null);
    if (!sample || !sequence) return;
    if (!online) {
      setFormError('Las firmas/transferencias requieren conexión; no se persiste offline.');
      return;
    }
    if (signedByCurrent) {
      setFormError('Ya firmaste una etapa de esta muestra; el siguiente paso debe firmarlo otra persona.');
      return;
    }
    const validation = validateTransferInput(sequence, form);
    if (validation) {
      setFormError(validation);
      return;
    }
    setBusy(true);
    try {
      await addCustodyTransfer(sample.id, sequence, form);
      setNotice(
        `Transferencia ${sequence} (${ETAPA_LABEL[etapaForSequence(sequence)]}) firmada. El servidor derivó el firmante y el hash.`,
      );
      setForm(emptyTransfer);
      setReloadKey((value) => value + 1);
    } catch (failure: unknown) {
      setActionError(
        failure instanceof SampleApiError
          ? failure
          : new SampleApiError('unknown', 'No fue posible registrar la transferencia.'),
      );
    } finally {
      setBusy(false);
    }
  };

  if (!online) {
    return (
      <div className="rounded-lg border border-amber-300 bg-amber-50 p-5 text-amber-900" role="status">
        <p className="text-sm font-semibold">Sin conexión</p>
        <p className="mt-1 text-xs">
          Las firmas y transferencias de custodia requieren conexión; no hay cola durable ni borrador
          persistente en F1 (solo memoria del formulario). El folio y el estado se muestran cuando haya
          conexión.
        </p>
      </div>
    );
  }
  if (status === 'loading') {
    return (
      <p className="text-sm text-slate-600" role="status">
        Cargando muestra…
      </p>
    );
  }
  if (status === 'config' || status === 'forbidden' || status === 'error' || status === 'empty' || !sample || !diagnostic) {
    return (
      <div className="rounded-lg border border-line bg-panel p-5" role="alert">
        <p className="text-sm font-semibold text-slate-900">
          {status === 'forbidden'
            ? 'No tienes permiso para ver esta muestra'
            : status === 'config'
              ? 'Configuración incompleta'
              : status === 'error'
                ? 'No fue posible cargar la muestra'
                : 'Esta muestra no existe para ti'}
        </p>
        <p className="mt-1 text-xs text-slate-600">
          {import.meta.env.DEV
            ? error?.message
            : 'La política de seguridad por diagnóstico (RLS) o la configuración del despliegue impiden la consulta.'}
        </p>
        <Link className="mt-3 inline-block text-xs font-semibold text-hidria-700 underline" to="/muestras">
          Volver a muestras
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl" data-testid="sample-detail-page">
      <Link to="/muestras" className="text-xs font-semibold text-hidria-700 underline">
        ← Volver a muestras
      </Link>
      <header className="mt-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-hidria-600">
          M7 · Muestra y cadena de custodia
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-hidria-900">{sample.codigo}</h1>
        <p className="mt-1 text-sm text-slate-600">
          {diagnostic.company_name ?? 'Diagnóstico'} · {PUNTO_LABEL[sample.punto]} ·{' '}
          {TIPO_LABEL[sample.tipo_muestra]} · {ESTADO_LABEL[sample.estado]}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Colecta {formatDateTime(sample.colecta_ts)} (server) · folio/estado/org son server-side y de solo lectura.
        </p>
      </header>

      <section className="mt-4 grid gap-3 rounded-lg border border-line bg-panel p-4 text-xs sm:grid-cols-2" aria-labelledby="sample-data-title">
        <h2 id="sample-data-title" className="sr-only">Datos de la muestra</h2>
        <div>
          <p className="text-slate-500">Punto / tipo</p>
          <p className="mt-0.5 text-slate-800">{PUNTO_LABEL[sample.punto]} · {TIPO_LABEL[sample.tipo_muestra]}</p>
        </div>
        <div>
          <p className="text-slate-500">N.º simples / caudal</p>
          <p className="mt-0.5 text-slate-800">{sample.n_simples ?? '—'} · {sample.caudal_momentaneo ?? '—'}</p>
        </div>
        <div>
          <p className="text-slate-500">Laboratorio / norma / EMA</p>
          <p className="mt-0.5 text-slate-800">
            {sanitizeText(sample.laboratorio ?? '—')} · {sanitizeText(sample.norma_ref ?? '—')} ·{' '}
            {sample.acreditacion_ema ? 'Acreditado' : 'Sin EMA'}
          </p>
        </div>
        <div>
          <p className="text-slate-500">Preservación</p>
          <p className="mt-0.5 text-slate-800">{sanitizeText(sample.preservacion ?? '—')}</p>
        </div>
        <div className="sm:col-span-2">
          <p className="text-slate-500">Parámetros solicitados</p>
          <p className="mt-0.5 flex flex-wrap gap-1">
            {(sample.params_solicitados ?? []).map((code) => (
              <span key={code} className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-slate-600">{code}</span>
            ))}
          </p>
        </div>
      </section>

      <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="custody-stepper-title" data-testid="custody-stepper">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="custody-stepper-title" className="text-sm font-semibold text-hidria-900">
            Cadena de custodia
          </h2>
          <span className="rounded bg-surface px-2 py-0.5 text-[11px] text-slate-600" data-testid="custody-progress">
            {transfers.length}/3 transferencias
          </span>
        </div>
        <p className="mt-1 text-[11px] text-slate-500">
          Cada etapa la firma el usuario autenticado actual; el servidor deriva nombre, rol, institución,
          etapa y hash. Se requieren 3 usuarios distintos.
        </p>
        <ol className="mt-3 grid gap-2 sm:grid-cols-3" aria-label="Transferencias de custodia">
          {ETAPAS.map((etapa, index) => {
            const sequenceNumber = index + 1;
            const transfer = transfers.find((item) => item.secuencia === sequenceNumber);
            const isNext = !transfer && sequence === sequenceNumber;
            const signedByMe = Boolean(currentUserId && transfer?.recorded_by === currentUserId);
            return (
              <li
                key={etapa}
                className={`rounded border p-3 text-xs ${
                  transfer
                    ? 'border-emerald-200 bg-emerald-50'
                    : isNext
                      ? 'border-hidria-600 bg-panel'
                      : 'border-line bg-surface text-slate-500'
                }`}
                aria-current={isNext ? 'step' : undefined}
                data-testid={`custody-step-${sequenceNumber}`}
              >
                <p className="font-semibold">
                  {sequenceNumber}. {ETAPA_LABEL[etapa]}
                </p>
                {transfer ? (
                  <>
                    <p className="mt-1 text-slate-700">
                      {sanitizeText(transfer.person_name)} · {sanitizeText(transfer.person_role)}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Firmado {formatDateTime(transfer.ts)} · firma SHA-256 <code className="break-all font-mono text-[10px]" title={transfer.firma} data-testid={`custody-hash-${sequenceNumber}`}>{transfer.firma.slice(0, 16)}…</code>
                    </p>
                    {signedByMe && (
                      <span
                        className="mt-1 inline-block rounded bg-hidria-100 px-1.5 py-0.5 text-[10px] font-semibold text-hidria-800"
                        data-testid="custody-signed-current"
                      >
                        Ya firmaste
                      </span>
                    )}
                  </>
                ) : (
                  <p className="mt-1 text-[11px]">
                    {isNext ? 'Pendiente: firma el usuario actual.' : 'Bloqueado hasta completar el paso anterior.'}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
        {transfers.length === 3 ? (
          <p className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 p-2 text-xs text-semaforo-ok" data-testid="custody-complete">
            Custodia completa 3/3 con 3 usuarios distintos. Cadena inmutable; las correcciones requieren una
            muestra nueva.
          </p>
        ) : (
          <p className="mt-3 text-[11px] text-slate-500">
            Cada paso se habilita sólo si existe el anterior; la base de datos es la autoridad (409/42501).
          </p>
        )}
      </section>

      {notice && (
        <p className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-semaforo-ok" role="status" data-testid="custody-notice">
          {sanitizeText(notice)}
        </p>
      )}
      {actionError && (
        <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-semaforo-crit" role="alert" data-testid="custody-error">
          <p>{sanitizeText(actionError.message)}</p>
          {actionError.code && <p className="mt-1 text-[11px] text-slate-500">Código: {actionError.code}</p>}
          {actionError.code === 'CONFLICT_STATE' && (
            <p className="mt-1 text-[11px]">La secuencia no corresponde al siguiente paso; recarga e intenta de nuevo.</p>
          )}
        </div>
      )}

      {signedByCurrent && !complete && (
        <p className="mt-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900" role="status" data-testid="custody-already-signed">
          Ya firmaste una etapa de esta muestra. Para completar las 3 transferencias, otra persona debe
          firmar la siguiente; el servidor rechaza que un mismo usuario firme dos etapas.
        </p>
      )}

      {writable && sequence && online && (
        <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="custody-form-title" data-testid="custody-form">
          <h2 id="custody-form-title" className="text-sm font-semibold text-hidria-900">
            Firmar transferencia {sequence} · {ETAPA_LABEL[etapaForSequence(sequence)]}
          </h2>
          <p className="mt-1 text-[11px] text-slate-500">
            Firma como <strong data-testid="custody-signer">{sanitizeText(signerName)}</strong>{' '}
            ({signerRole}). El servidor deriva el firmante/hash y sella la hora; no se envían nombre,
            rol, organización, firma, etapa ni `ts` desde el cliente.
          </p>
          <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={(event) => void submitTransfer(event)}>
            {sequence === 3 && (
              <>
                <div>
                  <label htmlFor="custody-temp" className="block text-xs font-medium text-slate-700">Temperatura de recepción (°C)</label>
                  <input id="custody-temp" inputMode="decimal" value={form.temperatura_recepcion ?? ''} onChange={(event) => setForm({ ...form, temperatura_recepcion: event.target.value || null })} className={inputClass} data-testid="custody-temp" />
                </div>
                <div className="flex items-center gap-2 pt-5">
                  <input id="custody-integridad" type="checkbox" checked={form.integridad_recipiente} onChange={(event) => setForm({ ...form, integridad_recipiente: event.target.checked })} data-testid="custody-integridad" />
                  <label htmlFor="custody-integridad" className="text-xs text-slate-700">Integridad del recipiente</label>
                </div>
              </>
            )}
            <div className="sm:col-span-2">
              <button type="submit" disabled={busy} className="rounded-md bg-hidria-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" data-testid="custody-submit">
                {busy ? 'Firmando…' : `Firmar transferencia ${sequence}`}
              </button>
            </div>
          </form>
          {formError && (
            <p role="alert" className="mt-3 text-xs text-semaforo-crit" data-testid="custody-form-error">
              {sanitizeText(formError)}
            </p>
          )}
        </section>
      )}

      {!writable && !complete && !signedByCurrent && (
        <p className="mt-3 text-xs text-slate-500">
          Sólo coordinación/equipo pueden registrar transferencias; tu rol es de lectura.
        </p>
      )}

      <LaboratorySection
        key={`${sample.id}-${sample.dictamen_manual ?? 'open'}-${data?.labResults.length ?? 0}`}
        sample={sample}
        transfers={transfers}
        labResults={data?.labResults ?? []}
        catalog={data?.catalog ?? []}
        role={diagnostic.diagnosticRole}
        online={online}
        onChanged={() => setReloadKey((value) => value + 1)}
      />

      {transfers.length > 0 && (
        <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="custody-history-title">
          <h2 id="custody-history-title" className="text-sm font-semibold text-hidria-900">Transferencias registradas</h2>
          <ul className="mt-2 space-y-1 text-xs">
            {transfers.map((transfer) => (
              <li key={transfer.secuencia} className="border-t border-line py-1">
                <span className="font-mono">{transfer.secuencia}</span> · {ETAPA_LABEL[transfer.etapa]} ·{' '}
                {sanitizeText(transfer.person_name)} ({sanitizeText(transfer.person_role)}, {sanitizeText(transfer.person_org)}) ·{' '}
                {formatDateTime(transfer.ts)} · firma SHA-256 <code className="break-all font-mono text-[10px]" title={transfer.firma} data-testid={`custody-history-hash-${transfer.secuencia}`}>{transfer.firma.slice(0, 16)}…</code>
                {transfer.secuencia === 3 && transfer.temperatura_recepcion !== null && (
                  <span> · temp. {transfer.temperatura_recepcion} °C · integridad {transfer.integridad_recipiente ? 'sí' : 'no'}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
