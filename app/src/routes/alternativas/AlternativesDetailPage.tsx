import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../lib/auth/AuthProvider';
import { useOnline } from '../../lib/online';
import {
  AlternativeApiError,
  createAlternative,
  deleteAlternative,
  updateAlternative,
  validateAlternativesR4,
} from '../../features/alternatives/api';
import { useAlternativesContext } from '../../features/alternatives/hooks';
import {
  FACTORES,
  JERARQUIAS,
  JERARQUIA_LABEL,
  PRIORIDADES,
  PRIORIDAD_LABEL,
  allVerified,
  alternativeToInput,
  canEdit,
  canValidate,
  emptyAlternative,
  formatDateTime,
  isPortfolioValidated,
  roleLabel,
  sanitizeText,
  validateAlternative,
  type Alternative,
  type AlternativeInput,
  type Jerarquia,
  type Prioridad,
} from '../../features/alternatives/types';

const inputClass = 'mt-1 w-full rounded-md border border-line px-3 py-2 text-sm disabled:bg-slate-50';

function NoticeBox({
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
      data-alternatives-state={kind}
    >
      <p className="text-sm font-semibold">{title}</p>
      {detail && <p className="mt-1 text-xs leading-relaxed">{detail}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function AlternativesDetailPage() {
  const { diagnosticId } = useParams();
  const { claims } = useAuth();
  const online = useOnline();
  const [reloadKey, setReloadKey] = useState(0);
  const { status, data, error } = useAlternativesContext(diagnosticId, claims?.sub, reloadKey);
  const [form, setForm] = useState<AlternativeInput>(emptyAlternative());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<AlternativeApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Alternative | null>(null);
  const [busy, setBusy] = useState(false);
  const [validateBusy, setValidateBusy] = useState(false);

  const diagnostic = data?.diagnostic ?? null;
  const alternatives = data?.alternatives ?? [];
  const gates = data?.gates ?? { bheEstado: null, fichaR4: null };
  const validated = isPortfolioValidated(alternatives);
  const editable = diagnostic ? canEdit(diagnostic.diagnosticRole, alternatives) : false;
  const validator = diagnostic ? canValidate(diagnostic.diagnosticRole) : false;
  const bheOk = gates.bheEstado === 'validado_r3';
  const fichaOk = Boolean(gates.fichaR4);
  const verifiedOk = allVerified(alternatives);
  const validatorRow = alternatives.find((alternative) => alternative.validado_r4) ?? null;

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyAlternative());
    setFormOpen(true);
    setFormError(null);
    setActionError(null);
    setNotice(null);
  };

  const openEdit = (alternative: Alternative) => {
    setEditingId(alternative.id);
    setForm(alternativeToInput(alternative));
    setFormOpen(true);
    setFormError(null);
    setActionError(null);
    setNotice(null);
  };

  const submitForm = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setActionError(null);
    setNotice(null);
    if (!diagnostic) return;
    if (!online) {
      setFormError('La cartera requiere conexión; no se persiste un borrador offline.');
      return;
    }
    const validation = validateAlternative(form);
    if (validation) {
      setFormError(validation);
      return;
    }
    setBusy(true);
    try {
      if (editingId) {
        await updateAlternative(editingId, form);
        setNotice('Alternativa actualizada.');
      } else {
        await createAlternative(diagnostic.id, form);
        setNotice('Alternativa agregada a la cartera.');
      }
      setFormOpen(false);
      setEditingId(null);
      setForm(emptyAlternative());
      setReloadKey((value) => value + 1);
    } catch (failure: unknown) {
      setActionError(
        failure instanceof AlternativeApiError
          ? failure
          : new AlternativeApiError('unknown', 'No fue posible guardar la alternativa.'),
      );
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      await deleteAlternative(deleteTarget.id);
      setDeleteTarget(null);
      setNotice('Alternativa eliminada del borrador.');
      setReloadKey((value) => value + 1);
    } catch (failure: unknown) {
      setActionError(
        failure instanceof AlternativeApiError
          ? failure
          : new AlternativeApiError('unknown', 'No fue posible eliminar la alternativa.'),
      );
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const submitValidate = async () => {
    if (!diagnostic) return;
    setValidateBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const result = await validateAlternativesR4(diagnostic.id);
      setNotice(
        result.replayed
          ? 'La cartera ya estaba validada en R4.'
          : `Cartera validada en R4: ${result.validadas} alternativa(s).`,
      );
      setReloadKey((value) => value + 1);
    } catch (failure: unknown) {
      setActionError(
        failure instanceof AlternativeApiError
          ? failure
          : new AlternativeApiError('unknown', 'No fue posible validar la cartera R4.'),
      );
    } finally {
      setValidateBusy(false);
    }
  };

  if (!online) {
    return (
      <NoticeBox
        kind="offline"
        title="Sin conexión"
        detail="El CRUD de alternativas y la validación R4 requieren conexión; no hay persistencia offline en F1."
      />
    );
  }
  if (status === 'loading') {
    return (
      <p className="text-sm text-slate-600" role="status">
        Cargando cartera…
      </p>
    );
  }
  if (status === 'config' || status === 'forbidden' || status === 'error' || status === 'empty' || !diagnostic) {
    return (
      <div className="rounded-lg border border-line bg-panel p-5" role="alert">
        <p className="text-sm font-semibold text-slate-900">
          {status === 'forbidden'
            ? 'No tienes permiso para ver esta cartera'
            : status === 'config'
              ? 'Configuración incompleta'
              : status === 'error'
                ? 'No fue posible cargar la cartera'
                : 'Este diagnóstico no existe para ti'}
        </p>
        <p className="mt-1 text-xs text-slate-600">
          {import.meta.env.DEV
            ? error?.message
            : 'La política de seguridad por diagnóstico (RLS) o la configuración del despliegue impiden la consulta.'}
        </p>
        <Link className="mt-3 inline-block text-xs font-semibold text-hidria-700 underline" to="/alternativas">
          Volver a alternativas
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl" data-testid="alternatives-detail-page">
      <Link to="/alternativas" className="text-xs font-semibold text-hidria-700 underline">
        ← Volver a alternativas
      </Link>
      <header className="mt-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-hidria-600">
          M9 · Cartera de alternativas
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-hidria-900">
          {diagnostic.company_name ?? 'Diagnóstico'}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Folio {sanitizeText(diagnostic.folio ?? diagnostic.id.slice(0, 8))} · Fase{' '}
          {diagnostic.fase_actual} · Estado {sanitizeText(diagnostic.estado)} · Rol:{' '}
          {roleLabel(diagnostic.diagnosticRole)}
        </p>
      </header>

      {notice && (
        <p className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-semaforo-ok" role="status" data-testid="alternatives-notice">
          {sanitizeText(notice)}
        </p>
      )}
      {actionError && (
        <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-semaforo-crit" role="alert" data-testid="alternatives-error">
          <p>{sanitizeText(actionError.message)}</p>
          {actionError.code && <p className="mt-1 text-[11px] text-slate-500">Código: {actionError.code}</p>}
          {actionError.code === 'GATE_BHE_R3' && (
            <p className="mt-1 text-[11px]">
              Completa el BHE validado R3 en{' '}
              <Link to={`/bhe/${diagnostic.id}`} className="underline">BHE</Link>.
            </p>
          )}
          {actionError.code === 'GATE_FICHA' && (
            <p className="mt-1 text-[11px]">
              Cierra la ficha R4 en{' '}
              <Link to="/bitacora" className="underline">bitácora</Link>.
            </p>
          )}
        </div>
      )}

      <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="alternatives-status-title" data-testid="alternatives-status">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 id="alternatives-status-title" className="text-sm font-semibold text-hidria-900">
              Estado de la cartera
            </h2>
            <p className="mt-1 text-[11px] text-slate-500">
              {alternatives.length} alternativa(s) ·{' '}
              {validated ? 'validada en R4' : 'borrador'} · Verificadas V3:{' '}
              {verifiedOk ? 'todas' : 'pendientes'} · p9 lo resuelve DB/EF-07.
            </p>
          </div>
          <span
            className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
              validated ? 'bg-emerald-100 text-semaforo-ok' : 'bg-amber-100 text-amber-800'
            }`}
            data-testid="alternatives-portfolio-state"
          >
            {validated ? 'Validada R4' : 'Borrador'}
          </span>
        </div>

        <div className="mt-3 grid gap-2 text-xs sm:grid-cols-3" data-testid="alternatives-gates">
          <div className={`rounded border p-2 ${bheOk ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
            <p className="font-medium">BHE validado R3</p>
            <p className="mt-0.5 text-[11px]">{bheOk ? 'Cumplido' : gates.bheEstado ? `Estado: ${sanitizeText(gates.bheEstado)}` : 'Sin BHE'}</p>
            {!bheOk && <Link to={`/bhe/${diagnostic.id}`} className="mt-1 inline-block text-[11px] underline">Ir al BHE</Link>}
          </div>
          <div className={`rounded border p-2 ${fichaOk ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
            <p className="font-medium">Ficha BIT-R4 cerrada</p>
            <p className="mt-0.5 text-[11px]">{fichaOk ? gates.fichaR4?.folio : 'Pendiente'}</p>
            {!fichaOk && <Link to="/bitacora" className="mt-1 inline-block text-[11px] underline">Ir a bitácora</Link>}
          </div>
          <div className={`rounded border p-2 ${verifiedOk ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
            <p className="font-medium">Todas verificadas V3</p>
            <p className="mt-0.5 text-[11px]">{verifiedOk ? 'Cumplido' : 'Pendiente'}</p>
          </div>
        </div>
        <p className="mt-2 text-[11px] text-slate-500">
          Estos indicadores son informativos; la RPC valida los gates y devuelve 409/422 canónicos.
        </p>
      </section>

      <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="alternatives-table-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="alternatives-table-title" className="text-sm font-semibold text-hidria-900">
            Cartera
          </h2>
          {editable && (
            <button type="button" onClick={openCreate} className="rounded-md bg-hidria-700 px-4 py-2 text-sm font-semibold text-white hover:bg-hidria-800" data-testid="alternative-new">
              Nueva alternativa
            </button>
          )}
        </div>

        {alternatives.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500" data-testid="alternatives-empty">
            Aún no hay alternativas. {editable ? 'Agrega la primera para iniciar la cartera.' : ''}
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs" data-testid="alternatives-table">
              <caption className="sr-only">Cartera de alternativas del diagnóstico</caption>
              <thead className="border-b border-line text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="py-1 pr-2 font-medium">Jerarquía</th>
                  <th scope="col" className="py-1 pr-2 font-medium">Descripción</th>
                  <th scope="col" className="py-1 pr-2 font-medium">Factores</th>
                  <th scope="col" className="py-1 pr-2 font-medium">Ahorro m³/año</th>
                  <th scope="col" className="py-1 pr-2 font-medium">CAPEX / OPEX</th>
                  <th scope="col" className="py-1 pr-2 font-medium">Prioridad</th>
                  <th scope="col" className="py-1 pr-2 font-medium">V3 / R4</th>
                  {editable && <th scope="col" className="py-1 font-medium">Acciones</th>}
                </tr>
              </thead>
              <tbody>
                {alternatives.map((alternative) => (
                  <tr key={alternative.id} className="border-t border-line align-top" data-testid={`alternative-row-${alternative.id}`}>
                    <td className="py-1 pr-2">{JERARQUIA_LABEL[alternative.jerarquia]}</td>
                    <td className="py-1 pr-2">{sanitizeText(alternative.descripcion)}</td>
                    <td className="py-1 pr-2 font-mono text-[10px]">{(alternative.factores_mejora ?? []).join(' · ')}</td>
                    <td className="py-1 pr-2">{alternative.ahorro_m3_anio ?? '—'}</td>
                    <td className="py-1 pr-2">{alternative.capex ?? '—'} / {alternative.opex ?? '—'}</td>
                    <td className="py-1 pr-2">{PRIORIDAD_LABEL[alternative.prioridad]}</td>
                    <td className="py-1 pr-2">
                      {alternative.verificado_v3 ? 'V3 ✓' : 'V3 —'} / {alternative.validado_r4 ? 'R4 ✓' : 'R4 —'}
                    </td>
                    {editable && (
                      <td className="py-1">
                        <button type="button" onClick={() => openEdit(alternative)} className="mr-2 text-[11px] font-semibold text-hidria-700 underline" data-testid={`alternative-edit-${alternative.id}`}>
                          Editar
                        </button>
                        <button type="button" onClick={() => setDeleteTarget(alternative)} className="text-[11px] font-semibold text-semaforo-crit underline" data-testid={`alternative-delete-${alternative.id}`}>
                          Eliminar
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {validated && validatorRow && (
          <p className="mt-3 text-[11px] text-slate-500" data-testid="alternatives-validated-meta">
            Validada en R4 por {sanitizeText(validatorRow.validado_por ?? '—')} el{' '}
            {formatDateTime(validatorRow.validado_en)}. La cartera es de solo lectura.
          </p>
        )}
      </section>

      {validator && !validated && (
        <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="alternatives-validate-title" data-testid="alternatives-validate-panel">
          <h2 id="alternatives-validate-title" className="text-sm font-semibold text-hidria-900">
            Validar cartera R4
          </h2>
          <p className="mt-1 text-[11px] text-slate-500">
            Sólo coordinación. La RPC valida BHE R3, ficha BIT-R4, todas verificadas V3 y ≥1 alternativa;
            devuelve 409/422 canónicos si falta algo. Esta UI no calcula el gate.
          </p>
          <button
            type="button"
            onClick={() => void submitValidate()}
            disabled={validateBusy}
            className="mt-3 rounded-md bg-hidria-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            data-testid="alternatives-validate"
          >
            {validateBusy ? 'Validando…' : 'Validar R4'}
          </button>
        </section>
      )}

      {!editable && !validated && (
        <p className="mt-3 text-xs text-slate-500" data-testid="alternatives-readonly-role">
          Tu rol es de lectura para esta cartera; coordinación/equipo pueden capturarla.
        </p>
      )}

      {deleteTarget && (
        <section className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4" role="alertdialog" aria-labelledby="alternatives-delete-title" data-testid="alternatives-delete-confirm">
          <h2 id="alternatives-delete-title" className="text-sm font-semibold text-semaforo-crit">
            ¿Eliminar esta alternativa del borrador?
          </h2>
          <p className="mt-1 text-xs text-slate-700">{sanitizeText(deleteTarget.descripcion)}</p>
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => void confirmDelete()} disabled={busy} className="rounded-md bg-semaforo-crit px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50" data-testid="alternatives-delete-confirm-button">
              Eliminar
            </button>
            <button type="button" onClick={() => setDeleteTarget(null)} className="rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-slate-700">
              Cancelar
            </button>
          </div>
        </section>
      )}

      {formOpen && editable && (
        <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="alternative-form-title" data-testid="alternative-form">
          <h2 id="alternative-form-title" className="text-sm font-semibold text-hidria-900">
            {editingId ? 'Editar alternativa' : 'Nueva alternativa'}
          </h2>
          <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={(event) => void submitForm(event)}>
            <div>
              <label htmlFor="alternative-jerarquia" className="block text-xs font-medium text-slate-700">Jerarquía</label>
              <select
                id="alternative-jerarquia"
                value={form.jerarquia}
                onChange={(event) => setForm({ ...form, jerarquia: Number(event.target.value) as Jerarquia })}
                className={inputClass}
                data-testid="alternative-jerarquia"
              >
                {JERARQUIAS.map((value) => (
                  <option key={value} value={value}>{value} · {JERARQUIA_LABEL[value]}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="alternative-prioridad" className="block text-xs font-medium text-slate-700">Prioridad</label>
              <select
                id="alternative-prioridad"
                value={form.prioridad}
                onChange={(event) => setForm({ ...form, prioridad: event.target.value as Prioridad })}
                className={inputClass}
                data-testid="alternative-prioridad"
              >
                {PRIORIDADES.map((value) => (
                  <option key={value} value={value}>{PRIORIDAD_LABEL[value]}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="alternative-descripcion" className="block text-xs font-medium text-slate-700">Descripción</label>
              <textarea
                id="alternative-descripcion"
                rows={2}
                value={form.descripcion}
                onChange={(event) => setForm({ ...form, descripcion: event.target.value })}
                className={inputClass}
                data-testid="alternative-descripcion"
              />
            </div>
            <fieldset className="sm:col-span-2">
              <legend className="text-xs font-medium text-slate-700">Factores de mejora (≥1)</legend>
              <div className="mt-1 flex flex-wrap gap-3 text-xs text-slate-700" data-testid="alternative-factores">
                {FACTORES.map((factor) => {
                  const checked = form.factores_mejora.includes(factor);
                  return (
                    <label key={factor} className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(event) =>
                          setForm({
                            ...form,
                            factores_mejora: event.target.checked
                              ? [...form.factores_mejora, factor]
                              : form.factores_mejora.filter((item) => item !== factor),
                          })
                        }
                        data-testid={`alternative-factor-${factor}`}
                      />
                      {factor}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            {[
              ['ahorro_m3_anio', 'Ahorro m³/año', 'alternative-ahorro-m3'],
              ['ahorro_financiero', 'Ahorro financiero', 'alternative-ahorro-fin'],
              ['capex', 'CAPEX', 'alternative-capex'],
              ['opex', 'OPEX', 'alternative-opex'],
              ['retorno_simple', 'Retorno simple (opcional)', 'alternative-retorno'],
            ].map(([field, label, testId]) => (
              <div key={field}>
                <label htmlFor={testId} className="block text-xs font-medium text-slate-700">{label}</label>
                <input
                  id={testId}
                  inputMode="decimal"
                  value={(form[field as keyof AlternativeInput] as string | null) ?? ''}
                  onChange={(event) => setForm({ ...form, [field]: event.target.value || null })}
                  className={inputClass}
                  data-testid={testId}
                />
              </div>
            ))}
            <div className="flex items-center gap-2 pt-5 sm:col-span-2">
              <input
                id="alternative-verificado"
                type="checkbox"
                checked={form.verificado_v3}
                onChange={(event) => setForm({ ...form, verificado_v3: event.target.checked })}
                data-testid="alternative-verificado"
              />
              <label htmlFor="alternative-verificado" className="text-xs text-slate-700">
                Alternativa verificada V3 (obligatorio para validar R4)
              </label>
            </div>
            <div className="flex gap-2 sm:col-span-2">
              <button type="submit" disabled={busy} className="rounded-md bg-hidria-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" data-testid="alternative-submit">
                {busy ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Agregar alternativa'}
              </button>
              <button type="button" onClick={() => setFormOpen(false)} className="rounded-md border border-line px-4 py-2 text-sm font-semibold text-slate-700">
                Cancelar
              </button>
            </div>
          </form>
          {formError && (
            <p role="alert" className="mt-3 text-xs text-semaforo-crit" data-testid="alternative-form-error">
              {sanitizeText(formError)}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
