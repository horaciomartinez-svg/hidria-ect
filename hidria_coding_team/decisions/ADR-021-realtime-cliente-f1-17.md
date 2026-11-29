# ADR-021 — F1-17: Cliente Realtime (canales diagnostic/org/user)

**Estado:** aceptado (Lead, 2026-11-29) — base `main@473df7e` (BD=50).
**Complementa:** ADR-006 (Realtime es Fase 1; Postgres es la única fuente de verdad).

## Contexto

La BD ya tiene `M-05`: `supabase_realtime` publica `notifications`, `diagnostics`, `document_checklist_items`, `samples`, `logbook_entries`; `realtime.messages` tiene las políticas `hidria_rt_diagnostic_read`, `hidria_rt_org_read`, `hidria_rt_user_read`. Las EF ya emiten `phase_changed`, `checklist_updated`, `cat_validated`, `bhe_validated`, `logbook_closed`, `ivoh_validated`, `report_emitted`, `lab_results`, `kanban_refresh` y notificaciones. Falta el cliente: suscripción por ruta, refresco reactivo, notificaciones y ciclo de vida limpio.

## Decisiones

### D1 — Canales y contrato
- `diagnostic:{uuid}`: broadcast privado; eventos de docs/04 §7; solo miembros (`is_diagnostic_member`).
- `org:{uuid}`: broadcast privado `kanban_refresh`; solo miembros del tenant (`is_tenant_member`).
- `user:{uuid}`: broadcast `notification` + `postgres_changes` INSERT en `notifications`; solo el titular.
- Ningún payload es autoridad: el cliente relee por PostgREST/RLS. Realtime solo invalida/refresca.

### D2 — Gestor de suscripciones
- `app/src/lib/realtime/`: `RealtimeProvider` (uno por shell), helpers `diagnosticTopic/orgTopic/userTopic`, hook `useRealtimeRefresh(topic, events, onEvent)`.
- **Ref-count por topic**: varias vistas comparten un solo `supabase.channel`; se cierra al llegar a 0 y al desmontar/cambiar de diagnóstico.
- **Reconexión:** al volver `online` se re-suscribe con backoff; sin duplicar listeners ni estado. **Inactividad:** tras 10 min sin uso de canales de diagnóstico/org se cierran (techo de conexiones); `user` permanece para notificaciones.
- **Offline-first:** si no hay red o Realtime no está configurado, no se suscribe; las vistas siguen con Dexie/LWW y refresco manual; ningún evento escribe en Dexie como verdad.
- Sin `service_role`; el cliente usa la sesión anon+JWT.

### D3 — Integración UI
- Shell: indicador de notificaciones (`user:{id}`) con contador no leídas y lista; se actualiza por `notification` (broadcast) y `postgres_changes`.
- Vistas de expediente (p. ej. alternativas/muestras/reporte): `useRealtimeRefresh` sobre `diagnostic:{id}` para invalidar queries al recibir eventos; sin duplicar estado ni romper LWW.
- Kanban M11 (cuando exista su vista) usará `org:{organizationId}` `kanban_refresh`; F1-17 deja el hook y una vista mínima de diagnóstico activo para RT-01.

### D4 — Pruebas
- pgTAP `210`: policies `hidria_rt_*` existen y usan `is_diagnostic_member`/`is_tenant_member`/`auth.uid()`; cross-tenant e invitado rechazados por las funciones helper.
- Unit TS: ref-count, cleanup, reconexión, filtros de eventos, no suscripción offline/sin config.
- Playwright: suscripción/recepción/limpieza con canal mockeado (sin red) + regresión.
- **RT-01/02 real en staging:** WebSocket con JWT de coordinador se une a su `diagnostic:{id}` y recibe `phase_changed`; usuario sin membresía no puede unirse; broadcast con `service_role` solo en script de verificación (nunca en cliente).

### D5 — Fuera de alcance
Kanban completo M11, presencia, historial de notificaciones y rate limit de Realtime quedan fuera; no se toca `docs/02`.



### D6 — Precisiones de implementación/UI
- **Runner unit TS:** se añade **Vitest** (devDependency + `test:unit` en `app/`) con `jsdom`; CI Cliente seguirá con lint/typecheck/build; el job no se altera en F1-17.
- **Inyección para pruebas:** `RealtimeClientLike` (interfaz con `channel`, `removeChannel`, `setAuth`) inyectable en `RealtimeProvider`; tests Vitest usan un fake; Playwright cubre UI/indicador/offline y la verificación RT-01/02 real va por script WebSocket de staging (no se mockea WebSocket en E2E).
- **Notificaciones:** contador + lista de no leídas; sin “marcar leída” en F1-17 (follow-up). Se deduplica por `notifications.id` entre broadcast y `postgres_changes`; se muestran `kind`/`title`/`body` leídos de la fila (no del payload como verdad).
- **Inactividad:** un solo timer global reiniciado por cualquier hook diagnostic/org; a los 10 min se cierran esos topics; `user:{id}` permanece. Al montar un diagnóstico se reinicia.
- **Reconexión:** backoff 1→2→5→10→30 s (techo 30 s) al volver online; `setAuth` al refrescar token/cambio de sesión; un canal por topic con N listeners (ref-count).
- **Vistas F1-17:** shell (`org` + `user`, indicador), `SamplesListPage`, `ReportListPage`, `AlternativesListPage` (org refresh) y `SampleDetailPage`/`ReportDetailPage` (`diagnostic:{id}`). Kanban M11 completo fuera de alcance.
- **Sin claims/offline:** sin `organization_id`/`user_id` o sin Supabase configurado no se suscribe; se muestra “Realtime no disponible” sin romper vistas; payloads solo invalidan.

## Evidencia
`docs/04` §7, `docs/05` RT-01/02, ADR-006, migración `20261108010300_f1_00_realtime.sql`, `_shared/realtime.ts`, `_shared/advance_phase.ts`.
