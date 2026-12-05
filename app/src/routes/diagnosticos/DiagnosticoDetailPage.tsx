import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useOnline } from '../../lib/online';
import {
  DiagnosticApiError,
  fetchDiagnostic,
  fetchHistory,
  fetchMyRole,
  reprogramMilestone,
  type DiagnosticRow,
  type ReprogramRow,
} from '../../features/diagnostics/api';
import { SemaforoBadge } from './DiagnosticosListPage';

const HITOS = ['V1', 'V2', 'V3', 'R1', 'R2', 'R3', 'R4', 'R5'];
const CAUSAS = [
  { value: 'empresa', label: 'Empresa' },
  { value: 'equipo', label: 'Equipo' },
  { value: 'externa', label: 'Externa' },
] as const;
const inputClass = 'mt-1 w-full rounded-md border border-line px-3 py-2 text-sm disabled:bg-slate-50';

export function DiagnosticoDetailPage() {
  const { diagnosticId = '' } = useParams();
  const online = useOnline();
  const [diagnostic, setDiagnostic] = useState<DiagnosticRow | null>(null);
  const [history, setHistory] = useState<ReprogramRow[]>([]);
  const [role, setRole] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    hito: 'R1',
    fechaOriginal: '',
    fechaNueva: '',
    causa: 'empresa' as 'empresa' | 'equipo' | 'externa',
    justificacion: '',
  });

  const load = useCallback(async () => {
    setError(null);
    try {
      const [diagnosticRow, historyRows, roleRow] = await Promise.all([
        fetchDiagnostic(diagnosticId),
        fetchHistory(diagnosticId),
        fetchMyRole(diagnosticId),
      ]);
      setDiagnostic(diagnosticRow);
      setHistory(historyRows);
      setRole(roleRow);
      if (diagnosticRow?.proximo_hito) {
        const date = diagnosticRow.proximo_hito.match(/(\d{4}-\d{2}-\d{2})\s*$/)?.[1] ?? '';
        if (date) setForm((current) => ({ ...current, fechaOriginal: current.fechaOriginal || date }));
      }
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : 'No fue posible cargar el diagnóstico.');
    }
  }, [diagnosticId]);

  useEffect(() => {
    void load();
  }, [load]);

  const canReprogram = role === 'coordinador';

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (!online) {
      setError('La reprogramación de hitos requiere conexión; no se encola offline.');
      return;
    }
    if (!canReprogram) {
      setError('Solo coordinación del diagnóstico puede reprogramar hitos.');
      return;
    }
    if (form.justificacion.trim().length < 20) {
      setError('La justificación debe tener al menos 20 caracteres.');
      return;
    }
    if (!form.fechaOriginal || !form.fechaNueva || form.fechaNueva < form.fechaOriginal) {
      setError('La fecha nueva debe ser válida y no anterior a la original.');
      return;
    }
    setBusy(true);
    try {
      const result = await reprogramMilestone(diagnosticId, form);
      setNotice(
        `Hito ${result.hito} reprogramado a ${result.fecha_nueva}. Semáforo: ${result.semaforo_estado ?? result.semaforo_atraso}.`,
      );
      setForm({ ...form, justificacion: '', fechaNueva: '' });
      await load();
    } catch (failure: unknown) {
      setError(failure instanceof DiagnosticApiError ? failure.message : 'No fue posible reprogramar el hito.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="diagnostico-detail-page">
      <header className="rounded-lg border border-line bg-panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono text-xs text-slate-500">{diagnostic?.folio ?? diagnosticId}</p>
            <h1 className="mt-1 text-lg font-semibold text-hidria-900">Plan y reprogramación de hitos</h1>
            <p className="mt-1 text-xs text-slate-600">
              Próximo hito: {diagnostic?.proximo_hito ?? 'sin programar'} · Fase {diagnostic?.fase_actual ?? '—'}
            </p>
          </div>
          {diagnostic && <SemaforoBadge estado={diagnostic.semaforo_estado} />}
        </div>
        {!online && (
          <p className="mt-3 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" data-testid="reprogram-offline">
            Sin conexión: la reprogramación está deshabilitada y no se encola.
          </p>
        )}
        {!canReprogram && (
          <p className="mt-3 text-xs text-slate-500" data-testid="reprogram-readonly">
            Solo el rol de coordinación del diagnóstico puede reprogramar hitos.
          </p>
        )}
      </header>

      {error && (
        <p className="rounded border border-red-200 bg-red-50 p-3 text-xs text-semaforo-crit" role="alert" data-testid="reprogram-error">
          {error}
        </p>
      )}
      {notice && (
        <p className="rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900" role="status" data-testid="reprogram-notice">
          {notice}
        </p>
      )}

      {canReprogram && (
        <section className="rounded-lg border border-line bg-panel p-4" aria-labelledby="reprogram-title">
          <h2 id="reprogram-title" className="text-sm font-semibold text-hidria-900">Reprogramar hito</h2>
          <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={(event) => void submit(event)} data-testid="reprogram-form">
            <div>
              <label htmlFor="reprogram-hito" className="block text-xs font-medium text-slate-700">Hito</label>
              <select
                id="reprogram-hito"
                value={form.hito}
                onChange={(event) => setForm({ ...form, hito: event.target.value })}
                className={inputClass}
                data-testid="reprogram-hito"
              >
                {HITOS.map((hito) => <option key={hito} value={hito}>{hito}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="reprogram-causa" className="block text-xs font-medium text-slate-700">Causa</label>
              <select
                id="reprogram-causa"
                value={form.causa}
                onChange={(event) => setForm({ ...form, causa: event.target.value as typeof form.causa })}
                className={inputClass}
                data-testid="reprogram-causa"
              >
                {CAUSAS.map((causa) => <option key={causa.value} value={causa.value}>{causa.label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="reprogram-original" className="block text-xs font-medium text-slate-700">Fecha original</label>
              <input
                id="reprogram-original"
                type="date"
                value={form.fechaOriginal}
                onChange={(event) => setForm({ ...form, fechaOriginal: event.target.value })}
                className={inputClass}
                data-testid="reprogram-original"
              />
            </div>
            <div>
              <label htmlFor="reprogram-nueva" className="block text-xs font-medium text-slate-700">Fecha nueva</label>
              <input
                id="reprogram-nueva"
                type="date"
                value={form.fechaNueva}
                onChange={(event) => setForm({ ...form, fechaNueva: event.target.value })}
                className={inputClass}
                data-testid="reprogram-nueva"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="reprogram-justificacion" className="block text-xs font-medium text-slate-700">Justificación (mín. 20 caracteres)</label>
              <textarea
                id="reprogram-justificacion"
                value={form.justificacion}
                onChange={(event) => setForm({ ...form, justificacion: event.target.value })}
                className={inputClass}
                rows={3}
                data-testid="reprogram-justificacion"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={!online || busy}
                className="rounded-md bg-hidria-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                data-testid="reprogram-submit"
              >
                {busy ? 'Reprogramando…' : 'Reprogramar hito'}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="rounded-lg border border-line bg-panel p-4" aria-labelledby="historial-title">
        <h2 id="historial-title" className="text-sm font-semibold text-hidria-900">Historial de reprogramaciones</h2>
        {history.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500" data-testid="reprogram-history-empty">Sin reprogramaciones registradas.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {history.map((row) => (
              <li key={row.id} className="rounded border border-line p-3 text-xs" data-testid="reprogram-history-row">
                <p className="font-semibold">{row.hito} · {row.fecha_original} → {row.fecha_nueva}</p>
                <p className="mt-1 text-slate-600">Causa: {row.causa} · {new Date(row.created_at).toLocaleString('es-MX')}</p>
                <p className="mt-1 text-slate-600">{row.justificacion}</p>
                <p className="mt-1 font-mono text-[10px] text-slate-400">Registró: {row.reprogramado_por.slice(0, 8)}…</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
