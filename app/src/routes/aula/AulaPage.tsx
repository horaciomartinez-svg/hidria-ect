import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useOnline } from '../../lib/online';
import {
  AulaApiError,
  fetchModules,
  fetchMyBadges,
  startQuiz,
  submitQuiz,
  type BadgeRow,
  type CourseModule,
  type QuizResult,
  type QuizSession,
} from '../../features/aula/api';

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60).toString().padStart(2, '0');
  const seconds = (total % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

export function AulaPage() {
  const online = useOnline();
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [badges, setBadges] = useState<BadgeRow[]>([]);
  const [quiz, setQuiz] = useState<QuizSession | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [result, setResult] = useState<QuizResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let cancelled = false;
    void Promise.allSettled([fetchModules(), fetchMyBadges()]).then((results) => {
      if (cancelled) return;
      if (results[0].status === 'fulfilled') setModules(results[0].value);
      else setError(results[0].reason instanceof Error ? results[0].reason.message : 'No fue posible cargar el Aula.');
      if (results[1].status === 'fulfilled') setBadges(results[1].value);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!quiz) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [quiz]);

  const remaining = quiz ? Date.parse(quiz.expires_at) - now : 0;
  const expired = quiz !== null && remaining <= 0;
  const allAnswered = quiz !== null && quiz.questions.every((question) => answers[question.id] !== undefined);
  const progress = quiz ? Object.keys(answers).length : 0;

  const begin = async () => {
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      const session = await startQuiz();
      setQuiz(session);
      setAnswers({});
      setNow(Date.now());
    } catch (failure: unknown) {
      setError(failure instanceof AulaApiError ? failure.message : 'No fue posible iniciar el examen.');
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    if (!quiz || !allAnswered) return;
    setBusy(true);
    setError(null);
    try {
      const graded = await submitQuiz(
        quiz.session_id,
        quiz.questions.map((question) => ({
          question_id: question.id,
          opcion: answers[question.id],
        })),
      );
      setResult(graded);
      setQuiz(null);
      const refreshed = await fetchMyBadges().catch(() => []);
      setBadges(refreshed);
    } catch (failure: unknown) {
      setError(failure instanceof AulaApiError ? failure.message : 'No fue posible calificar el examen.');
    } finally {
      setBusy(false);
    }
  };

  const correctById = useMemo(() => {
    const map = new Map<number, boolean>();
    for (const row of result?.retroalimentacion ?? []) map.set(row.question_id, row.acerto);
    return map;
  }, [result]);

  return (
    <div className="space-y-4" data-testid="aula-page">
      <header className="rounded-lg border border-line bg-panel p-5">
        <h1 className="text-lg font-semibold text-hidria-900">Aula MD-OHI</h1>
        <p className="mt-1 text-xs text-slate-600">
          Taller MD-OHI: 8 módulos, examen final calificado en servidor (≥ 80) e insignia Open Badges 3.0.
        </p>
        {!online && (
          <p className="mt-3 rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" data-testid="aula-offline">
            Sin conexión: el examen y su envío están deshabilitados. No se persiste un intento offline.
          </p>
        )}
      </header>

      {error && (
        <p className="rounded border border-red-200 bg-red-50 p-3 text-xs text-semaforo-crit" role="alert" data-testid="aula-error">
          {error}
        </p>
      )}

      <section className="rounded-lg border border-line bg-panel p-4" aria-labelledby="aula-modules">
        <h2 id="aula-modules" className="text-sm font-semibold text-hidria-900">Módulos formativos</h2>
        <ol className="mt-2 space-y-2">
          {modules.map((module) => (
            <li key={module.orden} className="rounded border border-line p-3 text-xs" data-testid={`aula-module-${module.orden}`}>
              <p className="font-semibold text-slate-900">{module.orden}. {module.titulo}</p>
              <p className="mt-1 text-[11px] text-slate-500">
                Material: {module.materiales.length > 0 ? module.materiales.join(', ') : 'sin materiales registrados'}
              </p>
            </li>
          ))}
          {modules.length === 0 && <li className="text-xs text-slate-500">Cargando módulos…</li>}
        </ol>
      </section>

      {!quiz && !result && (
        <section className="rounded-lg border border-line bg-panel p-4" data-testid="aula-exam-intro">
          <h2 className="text-sm font-semibold text-hidria-900">Examen final</h2>
          <p className="mt-1 text-xs text-slate-600">
            10 preguntas, 30 minutos, opciones barajadas y calificación en servidor. Aprobación ≥ 80.
          </p>
          <button
            type="button"
            onClick={() => void begin()}
            disabled={!online || busy}
            className="mt-3 rounded-md bg-hidria-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            data-testid="aula-start"
          >
            {busy ? 'Iniciando…' : 'Comenzar examen'}
          </button>
        </section>
      )}

      {quiz && (
        <section className="rounded-lg border border-line bg-panel p-4" data-testid="aula-exam">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-hidria-900">Examen en curso</h2>
            <span className={`text-xs font-mono ${expired ? 'text-semaforo-crit' : 'text-slate-600'}`} data-testid="aula-timer">
              {formatRemaining(remaining)}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500" data-testid="aula-progress">
            {progress}/{quiz.questions.length} respondidas
          </p>
          <ol className="mt-3 space-y-3">
            {quiz.questions.map((question, index) => (
              <li key={question.id} className="rounded border border-line p-3" data-testid={`aula-question-${question.id}`}>
                <p className="text-xs font-semibold text-slate-900">{index + 1}. {question.pregunta}</p>
                <div className="mt-2 space-y-1">
                  {question.opciones.map((option, optionIndex) => (
                    <label key={`${question.id}-${optionIndex}`} className="flex items-start gap-2 text-xs text-slate-700">
                      <input
                        type="radio"
                        name={`q-${question.id}`}
                        checked={answers[question.id] === optionIndex}
                        onChange={() => setAnswers({ ...answers, [question.id]: optionIndex })}
                        disabled={expired || busy}
                        data-testid={`aula-option-${question.id}-${optionIndex}`}
                      />
                      <span>{option}</span>
                    </label>
                  ))}
                </div>
              </li>
            ))}
          </ol>
          <button
            type="button"
            onClick={() => void finish()}
            disabled={!online || busy || !allAnswered || expired}
            className="mt-3 rounded-md bg-hidria-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            data-testid="aula-submit"
          >
            {busy ? 'Calificando…' : 'Enviar examen'}
          </button>
          {expired && <p className="mt-2 text-xs text-semaforo-crit">El tiempo expiró; inicia un nuevo intento.</p>}
        </section>
      )}

      {result && (
        <section className="rounded-lg border border-line bg-panel p-4" data-testid="aula-result">
          <h2 className="text-sm font-semibold text-hidria-900">Resultado</h2>
          <p className={`mt-1 text-sm font-semibold ${result.passed ? 'text-semaforo-ok' : 'text-semaforo-crit'}`} data-testid="aula-result-global">
            {result.passed ? 'Aprobado' : 'No aprobado'} · {result.score}/100
          </p>
          <ul className="mt-2 space-y-1 text-xs">
            {result.retroalimentacion.map((row) => (
              <li key={row.question_id} className="border-t border-line py-1" data-testid={`aula-feedback-${row.question_id}`}>
                <span className={correctById.get(row.question_id) ? 'text-semaforo-ok' : 'text-semaforo-crit'}>
                  {correctById.get(row.question_id) ? 'Correcta' : 'Incorrecta'}
                </span>
                {row.retroalimentacion ? ` · ${row.retroalimentacion}` : ''}
              </li>
            ))}
          </ul>
          {result.badge && (
            <div className="mt-3 rounded border border-emerald-200 bg-emerald-50 p-3 text-xs" data-testid="aula-badge">
              <p className="font-semibold text-emerald-900">Insignia Open Badges 3.0 emitida</p>
              <p className="mt-1 font-mono text-[11px]">{result.badge.folio}</p>
              <p className="mt-1 break-all font-mono text-[10px] text-slate-600">SHA-256 {result.badge.sha256}</p>
              <Link to={`/verificar/${result.badge.folio}`} className="mt-2 inline-block font-semibold text-hidria-700 underline">
                Verificar credencial
              </Link>
            </div>
          )}
          <button
            type="button"
            onClick={() => setResult(null)}
            className="mt-3 rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-slate-700"
            data-testid="aula-retry"
          >
            Volver al Aula
          </button>
        </section>
      )}

      <section className="rounded-lg border border-line bg-panel p-4" aria-labelledby="aula-badges">
        <h2 id="aula-badges" className="text-sm font-semibold text-hidria-900">Mis insignias</h2>
        {badges.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500" data-testid="aula-badges-empty">Aún no tienes insignias.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {badges.map((badge) => (
              <li key={badge.id} className="rounded border border-line p-3 text-xs" data-testid="aula-badge-row">
                <p className="font-semibold">{badge.achievement}</p>
                <p className="font-mono text-[11px] text-slate-600">{badge.folio}</p>
                <p className="text-[10px] text-slate-500">Emitida {new Date(badge.issued_at).toLocaleDateString('es-MX')}</p>
                <Link to={`/verificar/${badge.folio}`} className="mt-1 inline-block font-semibold text-hidria-700 underline">
                  Verificar
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
