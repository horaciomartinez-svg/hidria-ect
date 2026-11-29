# F1-17 — Cierre Realtime (canales diagnostic/org/user)

**Estado:** cerrado (código + verificación RT) — base `main@c8ad67b` (+ fix #103); BD=repo=**50**.
**Fecha:** 2026-11-29.

## Merges

| PR | Squash | Contenido |
|---|---|---|
| #100 | `b22d017` | ADR-021 cliente Realtime |
| #101 | `b311c1a` | pgTAP `210`: policies/publicaciones/RLS, cross-tenant/invitado, plan39 |
| #102 | `c8ad67b` | UI Realtime: provider/ref-count/cleanup/backoff/inactividad, notificaciones, hooks, Vitest 9, E2E 117+6 |
| #103 | pendiente | Fix `_shared/realtime.ts`: broadcast privado requiere `private:true` (hallazgo RT-01) |

## Métricas

- pgTAP `210` plan **39** (policies SELECT/authenticated, topics, helpers, publicaciones, notifications RLS, anon/guest/cross-tenant, UUID malformado).
- Deno: **+4** tests del broadcaster privado; suite `_shared` verde.
- Unit UI: **9/9** (Vitest+jsdom, `RealtimeClientLike` fake).
- E2E UI: **117 passed + 6 skipped**.
- CI 7/7 en #101/#102; BD=repo=50; `docs/02` intacto; sin secretos.

## Implementación

- Canales privados `diagnostic:{uuid}`, `org:{uuid}`, `user:{uuid}`; `channel(topic,{config:{private:true}})` + `setAuth(access_token)`.
- `RealtimeProvider` único; ref-count por topic; `removeChannel` al llegar a 0; cleanup al desmontar/cambiar diagnóstico/logout.
- Reconexión online con backoff 1→2→5→10→30 s, idempotente; inactividad 10 min cierra diagnostic/org y conserva user; offline/sin config no suscribe.
- Notificaciones: broadcast + `postgres_changes` INSERT filtrado por `user_id=eq.{uid}`, dedupe por id, contador exacto y lista; sin marcar leída.
- Vistas: shell (org/user), Samples/Report/Alternatives (org), SampleDetail/ReportDetail (diagnostic); solo invalidación/relectura.
- **Hallazgo RT-01:** el broadcast HTTP de las EF no entregaba a canales privados sin `private:true`; corregido en `_shared/realtime.ts` y cubierto por test Deno.

## Verificación RT-01/02 en staging

- **RT-01:** join privado `ok`; broadcast con `private:true` recibido (`phase_changed`); sin flag no se recibe.
- **RT-02:** join a diagnóstico ajeno ⇒ `Unauthorized` (RLS Realtime), sin eventos.
- Evidencia: `reports/qa/F1-17_realtime_staging.md`.

## Follow-ups

| Severidad | Follow-up |
|---|---|
| Media | `api_rate_limit`/WAF diferido a P2/Fase Piloto. |
| Media | Playwright no mockea WebSocket; RT real se valida por script staging (documentado). |
| Baja | Least privilege de topics org/diagnostic para observador: revisar en F1-18/P2. |
| Baja | Vitest no corre en el job CI Cliente; ejecutarlo en CI como follow-up. |
| Baja | Kanban M11 completo y presencia fuera de alcance. |

## Evidencia

`decisions/ADR-021-realtime-cliente-f1-17.md`, `reports/F1/F1-17_spec.md`, `reports/qa/F1-17_test_plan.md`, `reports/qa/F1-17_realtime_staging.md`, `reports/F1/F1-17_arquitecto-bd.md`, `reports/F1/F1-17_dev-frontend.md`, `reports/reviews/PR-100/101/102_spec.md`, `reports/security/PR-101/102_security.md`, `reports/qa/PR-101/102_qa.md`, `qa/trazabilidad.md`.
