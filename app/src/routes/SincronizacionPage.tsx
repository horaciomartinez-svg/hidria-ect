import { useOnline } from '../lib/online';
import { useOfflineSync } from '../lib/offline/useOfflineSync';

/**
 * Estado de sincronización offline (F1-02).
 *
 * Muestra el contrato que regirá la cola (`docs/04` §6) sin simular operaciones: la
 * cola Dexie y el motor LWW se habilitan en las tareas de captura offline (M4/M6/M10).
 * Regla dura visible: los gates EF-01…EF-07, EF-10 y EF-12 **nunca** se encolan.
 */
export function SincronizacionPage() {
  const online = useOnline();
  const { counts, conflicts, syncing, flush, retryDead, clearLocal } = useOfflineSync(online);

  return (
    <div className="mx-auto max-w-4xl">
      <p className="text-xs font-semibold uppercase tracking-widest text-hidria-600">
        Transversal · Offline-first
      </p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-hidria-900">
        Estado de sincronización
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-700">
        La captura no-gate se guarda primero en IndexedDB (Dexie) y se sincroniza con
        <code>client_op_id</code> idempotente. Las validaciones de la metodología requieren
        conexión y **no** se encolan; los borradores locales se aíslan por usuario y se
        purgan al cerrar sesión.
      </p>

      <dl className="mt-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-line bg-panel p-4">
          <dt className="text-xs uppercase tracking-wide text-slate-500">Conectividad</dt>
          <dd
            className={`mt-1 text-sm font-semibold ${online ? 'text-semaforo-ok' : 'text-semaforo-warn'}`}
            data-connection={online ? 'online' : 'offline'}
          >
            {online ? 'En línea' : 'Sin conexión'}
          </dd>
        </div>
        <div className="rounded-lg border border-line bg-panel p-4">
          <dt className="text-xs uppercase tracking-wide text-slate-500">Operaciones en cola</dt>
          <dd
            className="mt-1 text-sm font-semibold text-slate-800"
            data-testid="offline-queue-count"
          >
            {counts.total === 0
              ? 'Sin operaciones pendientes'
              : `${counts.pending} pendientes · ${counts.error} con error`}
          </dd>
          <dd className="mt-1 text-[11px] text-slate-500">
            Cola persistente IndexedDB (Dexie) con <code>client_op_id</code> idempotente y
            reintentos con backoff al recuperar conexión.{' '}
            <button
              type="button"
              className="underline disabled:opacity-50"
              disabled={!online || syncing || counts.total === 0}
              onClick={() => void flush()}
              data-testid="offline-sync-now"
            >
              {syncing ? 'Sincronizando…' : 'Sincronizar ahora'}
            </button>
          </dd>
        </div>
        <div className="rounded-lg border border-line bg-panel p-4">
          <dt className="text-xs uppercase tracking-wide text-slate-500">Conflictos por campo</dt>
          <dd
            className="mt-1 text-sm font-semibold text-slate-800"
            data-testid="offline-lww-status"
          >
            {conflicts > 0 ? `LWW por campo · ${conflicts} conflicto(s)` : 'LWW por campo activo'}
          </dd>
          <dd className="mt-1 text-[11px] text-slate-500">
            Cada campo conserva su marca de tiempo; gana el mayor y un empate se marca como
            conflicto visible. Nunca se pisa en silencio. Los conflictos quedan como dead-letter
            y requieren reintento manual.
          </dd>
          {counts.error > 0 && (
            <button
              type="button"
              className="mt-2 block text-[11px] underline"
              onClick={() => void retryDead()}
              data-testid="offline-retry-dead"
            >
              Reintentar operaciones con error
            </button>
          )}
        </div>
      </dl>

      <button
        type="button"
        className="mt-4 rounded-md border border-line px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        onClick={() => {
          if (window.confirm('¿Borrar todos los borradores y la cola de este dispositivo?')) {
            void clearLocal();
          }
        }}
        data-testid="offline-clear"
      >
        Borrar datos locales de este dispositivo
      </button>

      <section className="mt-8 rounded-lg border border-line bg-panel p-5" aria-labelledby="gates-titulo">
        <h2 id="gates-titulo" className="text-sm font-semibold text-hidria-900">
          Operaciones que requieren conexión (no encolables)
        </h2>
        <ul className="mt-2 grid gap-1 font-mono text-[11px] text-slate-600 sm:grid-cols-2">
          <li>EF-01 diagnostics/advance-phase</li>
          <li>EF-02 logbook/close</li>
          <li>EF-03 checklist/transition</li>
          <li>EF-04 cat/submit · validate-r2</li>
          <li>EF-05 balances/validate-r3</li>
          <li>EF-06 ivoh/score · validate-r4</li>
          <li>EF-07 diagnostics/emit-report</li>
          <li>EF-10 samples/dictamen</li>
          <li>EF-12 diagnostics/reprogram-milestone</li>
        </ul>
        <p className="mt-3 text-xs leading-relaxed text-slate-600">
          Un gate validado sin conexión sería indistinguible de un gate forzado
          (<code>docs/04</code> §6.4; TEAM.md §5 y §15).
        </p>
      </section>
    </div>
  );
}
