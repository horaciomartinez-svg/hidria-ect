# F1-17a — UI Cliente Realtime y notificaciones (dev-frontend-pwa)

| Campo | Valor |
|---|---|
| **Tarea** | `task-244` — F1-17a (UI Realtime) |
| **Agente** | `dev-frontend-pwa` (04) |
| **Rama** | `feature/F1-17a-realtime-ui` |
| **Base** | `main` = `473df7e`; ADR-021 `f0d6d7e` |
| **Alcance** | Provider único, topics `diagnostic/org/user`, ref-count/cleanup, reconexión online, inactividad 10 min, notificaciones del titular, `useRealtimeRefresh` en vistas, Vitest + Playwright UI |
| **Conclusión** | **VERDE local** — `lint` 0 · `typecheck` 0 · `build` 0 · **unit 9/9** · E2E **117 passed + 6 skipped** (2 casos RT); CI 7/7 en el PR |

---

## 1. Resumen

- **`app/src/lib/realtime/`**:
  - `RealtimeProvider` único por shell; canales privados (`config.private=true`) y `setAuth`
    con el access token (se actualiza al cambiar sesión/token).
  - `RealtimeManager`: un canal por topic con N listeners (ref-count), cierre a 0, topics
    `diagnostic:{id}` / `org:{org}` / `user:{id}`; eventos de docs/04 §7.
  - **Offline:** no crea canales; al volver online re-suscribe con backoff **1→2→5→10→30 s**.
  - **Inactividad:** timer global de 10 min; cierra canales diagnostic/org y conserva `user`.
  - **Cleanup:** al desmontar/cambiar diagnóstico o cerrar sesión; sin listeners huérfanos.
  - Los payloads **sólo invalidan**; no escriben Dexie ni se usan como verdad.
- **Notificaciones `user:{id}`:** broadcast `notification` + `postgres_changes` INSERT filtrado por
  `user_id`; dedupe por `notifications.id`; contador/lista de no leídas en el shell (sin “marcar
  leída” en F1-17). Se muestra `kind/title/body` de la fila, no del payload como verdad.
- **Vistas integradas:** shell (`org`+`user`), `SamplesListPage`, `ReportListPage`,
  `AlternativesListPage` (`org`→refresh) y `SampleDetailPage`/`ReportDetailPage`
  (`diagnostic:{id}`→refresh). Kanban M11 completo queda fuera.
- **Pruebas:** Vitest + jsdom con fake `RealtimeClientLike`; Playwright verifica indicador/lista,
  offline y que el shell no se rompe sin WebSocket; **no se mockea WebSocket** (RT-01/02 real por
  script de staging).
- **Seguridad/estado:** sin `service_role`, sin escritura directa en Realtime/Dexie, sin marcar
  leídas; sin claims/org/offline no se suscribe y la UI sigue funcionando.

## 2. Contrato y coordinación

- **ADR-021** (`f0d6d7e`, base `473df7e`): D1–D6 — canales privados, ref-count, reconexión,
  inactividad, notificaciones, Vitest/jsdom, fake inyectable, vistas exactas, sin marcar leída.
- **Policies Realtime** (`hidria_rt_*`) y publicación de tablas ya existen en `main`; la UI asume
  RLS y no calcula permisos. RT-01/02 real queda para staging.
- **Sin `supabase/**`/`docs/**`** en este PR; SW/manifest intactos; CI Cliente no se altera
  (unit tests locales con `npm run test:unit`).

## 3. Archivos

- `app/src/lib/realtime/types.ts` — `RealtimeClientLike`, topics/eventos y contrato.
- `app/src/lib/realtime/manager.ts` — ref-count, canales privados, backoff, inactividad.
- `app/src/lib/realtime/RealtimeProvider.tsx` — provider único + `useRealtimeRefresh`.
- `app/src/lib/realtime/notifications.ts` — fetch/merge/dedupe y hook de notificaciones.
- `app/src/lib/realtime/manager.test.ts` — 9 tests unitarios (Vitest, incluye ready/topic B1/B2/B4).
- `app/src/components/layout/NotificationBell.tsx` — contador/lista.
- `app/src/components/layout/AppShell.tsx` — bell + suscripción org; cleanup de sesión.
- `app/src/routes/{muestras,reporte,alternativas}/**` — `useRealtimeRefresh` en listas/detalles.
- `app/src/App.tsx` — `RealtimeProvider` bajo `AuthProvider`.
- `app/vitest.config.ts`, `app/package.json`, `package.json` — Vitest/jsdom + `test:unit`.
- `tests/e2e/realtime.spec.ts` — 2 casos UI; `tests/e2e/shell.spec.ts` ajustado al menú de sesión.
- Este reporte.

## 4. Evidencia (local, Chrome)

```
npm run lint       → eslint src ..................................... EXIT 0
npm run typecheck  → tsc --noEmit && tsc -p tsconfig.sw.json --noEmit  EXIT 0
npm run build      → … vite build ................................... EXIT 0
                     PWA v2.0.0 · injectManifest · precache 11 entries (861.80 KiB)
npm run test:unit  → Vitest 9 passed ................................ EXIT 0
npm run test:e2e   → 117 passed + 6 skipped (incluye 2 casos RT) ..... EXIT 0
```

## 5. E2E (UI-level)

`tests/e2e/realtime.spec.ts`:

| # | Caso | Resultado |
|---|---|---|
| 1 | indicador/contador y lista de notificaciones del titular | OK |
| 2 | offline: shell y notificaciones no se rompen | OK |

**No cubierto:** WebSocket real/RT-01/02 (script de staging con JWT y `service_role` sólo en
verificación), canales reales en E2E (prohibido mockear WebSocket) y Kanban M11 completo.

## 6. Pendientes / coordinación

1. **RT-01/02 reales en staging** con dos clientes/JWT y usuario sin membresía; no ejecutable en CI.
2. **CI:** `test:unit` se ejecuta localmente; ADR-021 mantiene el job Cliente sin cambios. Si QA
   quiere incorporarlo al CI, es una decisión de pipeline (fuera de este PR).
3. **Fuera de F1-17:** marcar leída (`read_at`), historial completo, Kanban M11, presencia y rate
   limit de Realtime.
4. **Spec/seguridad/QA** sobre el PR (CI 7/7): sin `supabase/**`/`docs/**`, sin `service_role`, sin
   datos reales; payloads sólo invalidan.

*Reporte de `dev-frontend-pwa` para F1-17a (task-244).*
