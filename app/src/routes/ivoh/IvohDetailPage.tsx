import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../../lib/auth/AuthProvider';
import { useOnline } from '../../lib/online';
import {
  IvohApiError,
  markIvohCheck,
  saveIvohAnswer,
  validateIvohAreas,
} from '../../features/ivoh/api';
import { useIvohAreasContext } from '../../features/ivoh/hooks';
import {
  FACTOR_CODES,
  IVOH_CHECK_CODES,
  IVOH_CHECK_LABELS,
  answerComplete,
  formatScore,
  sanitizeText,
  scoreRangeLabel,
  validScore,
  type FactorCode,
  type IvohAnswerDraft,
  type IvohCheckCode,
  type IvohQuestion,
} from '../../features/ivoh/types';

const inputClass =
  'w-full rounded-md border border-line bg-panel px-3 py-2 text-sm text-ink disabled:bg-beige';

const RUBRIC_LEVELS = [
  { key: 'rubrica_02', label: '0–2 · Incipiente', tone: 'border-semaforo-crit/40 bg-red-50' },
  { key: 'rubrica_35', label: '3–5 · Básico', tone: 'border-semaforo-warn/40 bg-amber-50' },
  { key: 'rubrica_68', label: '6–8 · Consolidado', tone: 'border-semaforo-ok/40 bg-emerald-50' },
  { key: 'rubrica_910', label: '9–10 · Referente', tone: 'border-blue-alt/30 bg-blue-50' },
] as const;

/** Acordeón de rúbrica de cuatro niveles (exportado para Vitest). */
export function RubricAccordion({ question }: { question: IvohQuestion }) {
  return (
    <details className="mt-2 rounded-md border border-gold/50 bg-beige/60" data-testid={`ivoh-rubric-${question.code}`}>
      <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-crimson">
        Ver rúbrica de cuatro niveles
      </summary>
      <div className="grid gap-2 px-3 pb-3 text-xs leading-relaxed text-ink sm:grid-cols-2">
        {RUBRIC_LEVELS.map((level) => (
          <div key={level.key} className={`rounded border p-2 ${level.tone}`}>
            <p className="font-semibold text-black-title">{level.label}</p>
            <p className="mt-1">{sanitizeText(question[level.key], 1000)}</p>
          </div>
        ))}
      </div>
    </details>
  );
}

function RadialChart({
  values,
  label,
}: {
  values: Array<{ factor: FactorCode; puntaje: number }>;
  label: string;
}) {
  const size = 240;
  const center = size / 2;
  const radius = 82;
  const angleFor = (index: number): number => -Math.PI / 2 + (index * 2 * Math.PI) / FACTOR_CODES.length;
  const point = (index: number, value: number): { x: number; y: number } => {
    const ratio = Math.max(0, Math.min(10, value)) / 10;
    const angle = angleFor(index);
    return { x: center + Math.cos(angle) * radius * ratio, y: center + Math.sin(angle) * radius * ratio };
  };
  const points = FACTOR_CODES.map((factor, index) =>
    point(index, values.find((entry) => entry.factor === factor)?.puntaje ?? 0),
  );
  const polygon = points.map((entry) => `${entry.x.toFixed(1)},${entry.y.toFixed(1)}`).join(' ');

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="h-64 w-64" role="img" aria-label={label} data-testid="ivoh-radial">
      <title>Radial del IVOH por factor</title>
      {[0.25, 0.5, 0.75, 1].map((ratio) => (
        <circle key={ratio} cx={center} cy={center} r={radius * ratio} fill="none" stroke="#D5AB7C" strokeWidth="0.75" />
      ))}
      {FACTOR_CODES.map((factor, index) => {
        const outer = point(index, 10);
        return (
          <g key={factor}>
            <line x1={center} y1={center} x2={outer.x} y2={outer.y} stroke="#D5AB7C" strokeWidth="0.75" />
            <text x={outer.x} y={outer.y - 6} textAnchor="middle" className="fill-gray-note text-[9px]">
              {factor}
            </text>
          </g>
        );
      })}
      <polygon points={polygon} fill="rgba(166,35,55,0.18)" stroke="#A62337" strokeWidth="1.5" />
      <circle cx={center} cy={center} r="2" fill="#A62337" />
    </svg>
  );
}

export function IvohDetailPage() {
  const { diagnosticId } = useParams();
  const { claims } = useAuth();
  const online = useOnline();
  const [reloadKey, setReloadKey] = useState(0);
  const { status, data, error } = useIvohAreasContext(diagnosticId, claims?.sub, reloadKey);
  const [activeFactor, setActiveFactor] = useState<FactorCode>('F1');
  const [drafts, setDrafts] = useState<Record<string, IvohAnswerDraft>>({});
  const [busyQuestion, setBusyQuestion] = useState<string | null>(null);
  const [busyCheck, setBusyCheck] = useState<IvohCheckCode | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [questionError, setQuestionError] = useState<string | null>(null);
  const [validateError, setValidateError] = useState<IvohApiError | null>(null);
  const [validateBusy, setValidateBusy] = useState(false);
  const [fichaId, setFichaId] = useState('');

  const diagnostic = data?.diagnostic ?? null;
  const validated = data?.validated ?? false;
  const writable = diagnostic?.diagnosticRole === 'coordinador' || diagnostic?.diagnosticRole === 'equipo';
  const captureAllowed = Boolean(writable && data?.bheReady && !validated);
  const readOnly = !writable || validated;

  const questionsByFactor = useMemo(() => {
    const map = new Map<FactorCode, IvohQuestion[]>();
    for (const factor of FACTOR_CODES) map.set(factor, []);
    for (const question of data?.questions ?? []) {
      map.get(question.factor)?.push(question);
    }
    for (const list of map.values()) list.sort((a, b) => a.orden - b.orden);
    return map;
  }, [data?.questions]);

  const savedByQuestion = useMemo(
    () => new Map((data?.answers ?? []).map((answer) => [answer.question_id, answer])),
    [data?.answers],
  );

  useEffect(() => {
    if (!data) return;
    const next: Record<string, IvohAnswerDraft> = {};
    for (const question of data.questions) {
      const saved = savedByQuestion.get(question.id);
      next[question.id] = {
        score: saved ? String(saved.score) : '',
        evidence: saved?.evidence ?? '',
      };
    }
    setDrafts(next);
    setFichaId((current) => current || data.r4Entries[0]?.id || '');
  }, [data, savedByQuestion]);

  const answeredCount = (data?.questions ?? []).filter((question) => savedByQuestion.has(question.id)).length;
  const checkedCodes = new Set((data?.checks ?? []).map((check) => check.check_code));
  const checkedCount = IVOH_CHECK_CODES.filter((code) => checkedCodes.has(code)).length;
  const allChecks = checkedCount === 5;
  const canValidate = !validated && writable && Boolean(data?.bheReady) && answeredCount === 44 && allChecks && Boolean(fichaId);

  const detailByFactor = useMemo(
    () => new Map((data?.detail.factores ?? []).map((factor) => [factor.factor_code, factor])),
    [data?.detail.factores],
  );
  const factorQuestions = questionsByFactor.get(activeFactor) ?? [];
  const factorAnswered = factorQuestions.filter((question) => {
    const saved = savedByQuestion.get(question.id);
    return saved !== undefined && answerComplete({ score: String(saved.score), evidence: saved.evidence });
  }).length;

  const setDraft = (questionId: string, next: IvohAnswerDraft) => {
    setDrafts((previous) => ({ ...previous, [questionId]: next }));
    setQuestionError(null);
  };

  const persistAnswer = async (question: IvohQuestion) => {
    if (!diagnosticId || !captureAllowed) return;
    const draft = drafts[question.id] ?? { score: '', evidence: '' };
    if (!validScore(draft.score)) {
      setQuestionError('El puntaje debe estar entre 0 y 10.');
      return;
    }
    if (draft.evidence.trim().length === 0) {
      setQuestionError('La evidencia es obligatoria junto con el puntaje.');
      return;
    }
    if (draft.evidence.trim().length > 2000) {
      setQuestionError('La evidencia no debe exceder 2000 caracteres.');
      return;
    }
    setBusyQuestion(question.id);
    setQuestionError(null);
    try {
      await saveIvohAnswer(diagnosticId, question.code, Number(draft.score), draft.evidence);
      setNotice(`Respuesta ${question.code} guardada.`);
      setReloadKey((value) => value + 1);
    } catch (failure: unknown) {
      setQuestionError(failure instanceof IvohApiError ? failure.message : 'No fue posible guardar la respuesta.');
    } finally {
      setBusyQuestion(null);
    }
  };

  const toggleCheck = async (code: IvohCheckCode) => {
    if (!diagnosticId || readOnly) return;
    setBusyCheck(code);
    try {
      await markIvohCheck(diagnosticId, code);
      setNotice(`Verificación registrada: ${IVOH_CHECK_LABELS[code]}.`);
      setReloadKey((value) => value + 1);
    } catch (failure: unknown) {
      setQuestionError(failure instanceof IvohApiError ? failure.message : 'No fue posible registrar la verificación.');
    } finally {
      setBusyCheck(null);
    }
  };

  const submitValidate = async () => {
    if (!diagnosticId || !canValidate) return;
    setValidateBusy(true);
    setValidateError(null);
    try {
      const result = await validateIvohAreas(diagnosticId, fichaId);
      setNotice(`IVOH validado en R4: ${formatScore(result.total)} · ${result.semaforo_label}.`);
      setReloadKey((value) => value + 1);
    } catch (failure: unknown) {
      setValidateError(
        failure instanceof IvohApiError ? failure : new IvohApiError('unknown', 'No fue posible validar R4.'),
      );
    } finally {
      setValidateBusy(false);
    }
  };

  if (!online) {
    return (
      <div className="rounded-lg border border-gold bg-beige p-5 text-ink" role="status">
        <p className="font-semibold">Sin conexión</p>
        <p className="mt-1 text-sm">El cuestionario IVOH requiere conexión; no se encola (igual que CAT).</p>
      </div>
    );
  }
  if (status === 'loading') return <p className="text-sm text-gray-note" role="status">Cargando cuestionario IVOH…</p>;
  if (status !== 'ready' || !diagnostic || !data) {
    return (
      <div className="rounded-lg border border-line bg-panel p-5" role="alert">
        <p className="font-semibold text-black-title">
          {status === 'forbidden' ? 'No tienes permiso para ver este IVOH' : 'No fue posible cargar el cuestionario'}
        </p>
        <p className="mt-1 text-sm text-gray-note">
          {import.meta.env.DEV ? error?.message : 'Revisa la membresía del diagnóstico y la conexión.'}
        </p>
        <Link className="mt-3 inline-block text-sm font-semibold text-crimson underline" to="/ivoh">
          Volver al listado
        </Link>
      </div>
    );
  }

  const score = data.score;
  const radialValues = score?.serie_factores
    ? FACTOR_CODES.flatMap((factor) => {
        const value = Number(score.serie_factores?.[factor]);
        return Number.isFinite(value) ? [{ factor, puntaje: value }] : [];
      })
    : [];

  return (
    <div className="mx-auto max-w-6xl text-ink" data-testid="ivoh-detail-page">
      <Link to="/ivoh" className="text-sm font-semibold text-crimson underline">← Volver al listado</Link>
      <header className="mt-3 border-b-2 border-gold pb-3">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-crimson">M8 · Cuestionario IVOH por áreas</p>
        <h1 className="mt-1 font-display text-2xl font-bold text-crimson">{diagnostic.company_name ?? 'Diagnóstico'}</h1>
        <p className="mt-1 text-sm text-gray-note">
          Folio {diagnostic.folio ?? diagnostic.id.slice(0, 8)} · Fase {diagnostic.fase_actual} · Rol{' '}
          {diagnostic.diagnosticRole ?? 'sin membresía'}
        </p>
      </header>

      <section className="mt-4 grid gap-3 md:grid-cols-3" data-testid="ivoh-gates">
        <div className={`rounded-md border p-3 ${data.bheReady ? 'border-semaforo-ok/40 bg-emerald-50' : 'border-semaforo-warn/50 bg-amber-50'}`}>
          <p className="text-xs font-semibold text-black-title">Gate BHE R3</p>
          <p className="mt-1 text-sm">{data.bheReady ? 'BHE validado en R3.' : 'Falta BHE validado en R3.'}</p>
        </div>
        <div className={`rounded-md border p-3 ${data.r4Entries.length > 0 ? 'border-semaforo-ok/40 bg-emerald-50' : 'border-semaforo-warn/50 bg-amber-50'}`}>
          <p className="text-xs font-semibold text-black-title">Ficha BIT-R4 cerrada</p>
          <p className="mt-1 text-sm">{data.r4Entries.length > 0 ? `${data.r4Entries.length} ficha(s) disponible(s).` : 'Sin ficha R4 cerrada.'}</p>
        </div>
        <div className={`rounded-md border p-3 ${validated ? 'border-semaforo-ok/40 bg-emerald-50' : 'border-gold bg-beige'}`}>
          <p className="text-xs font-semibold text-black-title">Estado</p>
          <p className="mt-1 text-sm">{validated ? 'IVOH validado · solo lectura' : 'Captura en borrador'}</p>
        </div>
      </section>

      {notice && <p className="mt-4 rounded-md border border-semaforo-ok/40 bg-emerald-50 p-3 text-sm" role="status" data-testid="ivoh-notice">{sanitizeText(notice)}</p>}
      {questionError && <p className="mt-3 rounded-md border border-semaforo-crit/40 bg-red-50 p-3 text-sm text-semaforo-crit" role="alert" data-testid="ivoh-error">{sanitizeText(questionError)}</p>}

      <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="ivoh-progress">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="ivoh-progress" className="font-display text-lg font-bold text-black-title">Progreso del cuestionario</h2>
          <p className="text-sm font-semibold text-crimson" data-testid="ivoh-global-progress">{answeredCount}/44 respuestas</p>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-beige" role="progressbar" aria-valuemin={0} aria-valuemax={44} aria-valuenow={answeredCount}>
          <div className="h-full bg-crimson transition-[width]" style={{ width: `${(answeredCount / 44) * 100}%` }} />
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-[16rem_1fr]">
          <div>
            <p className="text-xs uppercase tracking-wide text-gray-note">IVOH {validated ? 'oficial' : 'estimado al validar R4'}</p>
            <p className="mt-1 font-display text-4xl font-bold text-crimson" data-testid="ivoh-total">{formatScore(validated ? score?.ivoh : data.detail.ivoh)}</p>
            <p className="mt-2 text-sm">
              <span className={`inline-block rounded px-2 py-0.5 font-semibold ${
                score?.semaforo === 'verde' ? 'bg-emerald-100 text-emerald-900'
                  : score?.semaforo === 'amarillo' ? 'bg-amber-100 text-amber-900'
                    : score?.semaforo === 'rojo' ? 'bg-red-100 text-red-900'
                      : 'bg-beige text-gray-note'
              }`} data-testid="ivoh-semaforo">
                {score?.semaforo_label ?? (validated ? 'Sin dato' : 'Pendiente de R4')}
              </span>
            </p>
            <p className="mt-2 text-xs text-gray-note">{validated ? 'Snapshot inmutable del acta R4.' : 'El IVOH definitivo lo calcula el servidor al validar.'}</p>
          </div>
          <div className="flex items-center justify-center">
            {validated && radialValues.length === 6 ? (
              <RadialChart values={radialValues} label={`IVOH ${formatScore(score?.ivoh)}`} />
            ) : (
              <p className="max-w-sm text-center text-sm text-gray-note" data-testid="ivoh-radial-pending">El radial se publica cuando el servidor valida los 6 factores en R4.</p>
            )}
          </div>
        </div>
      </section>

      <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="ivoh-factor-tabs">
        <h2 id="ivoh-factor-tabs" className="font-display text-lg font-bold text-black-title">Factores F1–F6</h2>
        <div className="mt-2 flex flex-wrap gap-2" role="tablist">
          {FACTOR_CODES.map((factor) => {
            const detail = detailByFactor.get(factor);
            return (
              <button key={factor} type="button" role="tab" aria-selected={activeFactor === factor} onClick={() => setActiveFactor(factor)}
                className={`rounded-md border px-3 py-2 text-sm font-semibold ${activeFactor === factor ? 'border-crimson bg-crimson text-white' : 'border-gold bg-beige text-ink'}`}
                data-testid={`ivoh-tab-${factor}`}>
                {factor} · {detail?.preguntas_calificadas ?? 0}/{detail?.preguntas_totales ?? 0}
                {detail?.calificacion !== null && detail?.calificacion !== undefined ? ` · ${formatScore(detail.calificacion)}` : ''}
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-gray-note">{activeFactor} · {detailByFactor.get(activeFactor)?.factor_nombre ?? ''} · {factorAnswered}/{factorQuestions.length} preguntas</p>
          <div className="flex gap-2">
            <button type="button" className="rounded border border-gold px-3 py-1 text-xs font-semibold text-crimson disabled:opacity-40"
              disabled={FACTOR_CODES.indexOf(activeFactor) === 0}
              onClick={() => setActiveFactor(FACTOR_CODES[Math.max(0, FACTOR_CODES.indexOf(activeFactor) - 1)])}>← Factor anterior</button>
            <button type="button" className="rounded border border-gold px-3 py-1 text-xs font-semibold text-crimson disabled:opacity-40"
              disabled={FACTOR_CODES.indexOf(activeFactor) === FACTOR_CODES.length - 1}
              onClick={() => setActiveFactor(FACTOR_CODES[Math.min(FACTOR_CODES.length - 1, FACTOR_CODES.indexOf(activeFactor) + 1)])}>Factor siguiente →</button>
          </div>
        </div>

        {!data.bheReady && <p className="mt-3 rounded-md border border-semaforo-warn/50 bg-amber-50 p-3 text-sm" role="status">La captura está bloqueada hasta que exista un BHE validado en R3.</p>}

        <div className="mt-3 space-y-4">
          {factorQuestions.map((question) => {
            const draft = drafts[question.id] ?? { score: '', evidence: '' };
            const saved = savedByQuestion.get(question.id);
            const disabled = readOnly || !captureAllowed || busyQuestion === question.id;
            return (
              <article key={question.id} className="rounded-lg border border-line bg-panel p-4" data-testid={`ivoh-question-${question.code}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="max-w-3xl font-display text-sm font-semibold text-black-title">{question.code} · {sanitizeText(question.texto, 1000)}</h3>
                  <span className="rounded bg-beige px-2 py-0.5 text-xs font-medium text-gray-note">{saved ? `Guardada ${formatScore(saved.score)}` : 'Sin captura'}</span>
                </div>
                <RubricAccordion question={question} />
                <div className="mt-3 grid gap-3 md:grid-cols-[10rem_1fr]">
                  <div>
                    <label htmlFor={`score-${question.id}`} className="block text-xs font-semibold text-black-title">Puntaje (0–10)</label>
                    <select id={`score-${question.id}`} value={draft.score} disabled={disabled}
                      onChange={(event) => setDraft(question.id, { ...draft, score: event.target.value })}
                      className={`${inputClass} mt-1`} data-testid={`ivoh-score-${question.code}`}>
                      <option value="">Selecciona…</option>
                      {Array.from({ length: 21 }, (_, index) => (index * 0.5).toFixed(1)).map((value) => (
                        <option key={value} value={value}>{value} · {scoreRangeLabel(value)}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`evidence-${question.id}`} className="block text-xs font-semibold text-black-title">Evidencia / referencia (obligatoria)</label>
                    <textarea id={`evidence-${question.id}`} rows={3} maxLength={2000} value={draft.evidence} disabled={disabled}
                      onChange={(event) => setDraft(question.id, { ...draft, evidence: event.target.value })}
                      placeholder="Documento, medición u observación que permite localizar la evidencia."
                      className={`${inputClass} mt-1`} data-testid={`ivoh-evidence-${question.code}`} />
                    <p className="mt-1 text-[11px] text-gray-note">{draft.evidence.length}/2000 · No captures datos personales; sólo la referencia verificable.</p>
                  </div>
                </div>
                {!readOnly && (
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => void persistAnswer(question)} disabled={disabled || !answerComplete(draft)}
                      className="rounded-md bg-crimson px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" data-testid={`ivoh-save-${question.code}`}>
                      {busyQuestion === question.id ? 'Guardando…' : 'Guardar puntaje y evidencia'}
                    </button>
                    {!answerComplete(draft) && <span className="text-xs text-gray-note">Puntaje y evidencia se guardan juntos.</span>}
                  </div>
                )}
                {readOnly && saved && <p className="mt-2 rounded bg-beige p-2 text-xs text-ink" data-testid={`ivoh-readonly-${question.code}`}>Evidencia registrada: {sanitizeText(saved.evidence, 2000)}</p>}
              </article>
            );
          })}
        </div>
      </section>

      <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="ivoh-checklist">
        <h2 id="ivoh-checklist" className="font-display text-lg font-bold text-black-title">Checklist de coherencia R4 ({checkedCount}/5)</h2>
        <p className="mt-1 text-sm text-gray-note">Verificaciones de la Tabla 12 que no son automatizables. Cada marca registra usuario y timestamp.</p>
        <ul className="mt-3 space-y-2">
          {IVOH_CHECK_CODES.map((code) => {
            const check = data.checks.find((row) => row.check_code === code);
            return (
              <li key={code} className="flex flex-wrap items-center justify-between gap-2 rounded border border-gold/60 bg-beige/50 p-3">
                <div>
                  <p className="text-sm font-semibold text-black-title">{IVOH_CHECK_LABELS[code]}</p>
                  <p className="text-xs text-gray-note">{check ? `Registrada por ${check.checked_by.slice(0, 8)}… · ${new Date(check.checked_at).toLocaleString('es-MX')}` : 'Pendiente'}</p>
                </div>
                <button type="button" disabled={readOnly || Boolean(check) || busyCheck === code} onClick={() => void toggleCheck(code)}
                  className="rounded border border-crimson px-3 py-1.5 text-xs font-semibold text-crimson disabled:opacity-50" data-testid={`ivoh-check-${code}`}>
                  {check ? 'Verificada' : busyCheck === code ? 'Registrando…' : 'Marcar verificación'}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {!validated && (
        <section className="mt-4 rounded-lg border border-line bg-panel p-4" aria-labelledby="ivoh-validate">
          <h2 id="ivoh-validate" className="font-display text-lg font-bold text-black-title">Validar IVOH en R4</h2>
          <p className="mt-1 text-sm text-gray-note">Requiere 44/44 respuestas con evidencia, las 5 verificaciones y una ficha BIT-R4 cerrada. El servidor calcula el IVOH y bloquea la edición.</p>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div className="min-w-0">
              <label htmlFor="ivoh-ficha" className="block text-xs font-semibold text-black-title">Ficha BIT-R4 cerrada</label>
              {data.r4Entries.length > 0 ? (
                <select id="ivoh-ficha" value={fichaId} onChange={(event) => setFichaId(event.target.value)}
                  className={`${inputClass} mt-1 w-80 max-w-full`} data-testid="ivoh-ficha">
                  <option value="">Selecciona una ficha…</option>
                  {data.r4Entries.map((entry) => <option key={entry.id} value={entry.id}>{entry.folio ?? entry.id.slice(0, 8)} · {entry.fecha ?? 'sin fecha'}</option>)}
                </select>
              ) : <p className="mt-1 text-sm text-amber-800">No hay ficha R4 cerrada; ciérrala en M10 antes de validar.</p>}
            </div>
            <button type="button" onClick={() => void submitValidate()} disabled={!canValidate || validateBusy}
              className="rounded-md bg-crimson px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" data-testid="ivoh-validate-submit">
              {validateBusy ? 'Validando…' : 'Validar IVOH'}
            </button>
          </div>
          <p className="mt-2 text-xs text-gray-note" data-testid="ivoh-validate-requirements">{answeredCount}/44 respuestas · {checkedCount}/5 verificaciones · {fichaId ? 'ficha seleccionada' : 'ficha pendiente'}</p>
          {validateError && <p className="mt-2 text-sm text-semaforo-crit" role="alert" data-testid="ivoh-validate-error">{sanitizeText(validateError.message)}</p>}
        </section>
      )}

      {validated && score && (
        <section className="mt-4 rounded-lg border border-semaforo-ok/40 bg-emerald-50 p-4" data-testid="ivoh-post-r4">
          <h2 className="font-display text-lg font-bold text-black-title">Acta R4 inmutable</h2>
          <p className="mt-1 text-sm">IVOH {formatScore(score.ivoh)} · {score.semaforo_label} · {answeredCount}/44 respuestas con evidencia.</p>
          <p className="mt-1 text-xs text-gray-note">La edición está bloqueada; la trazabilidad pregunta → rúbrica → evidencia permanece visible.</p>
        </section>
      )}
    </div>
  );
}
