# F1-17 Fase 2 — Realtime DB/RLS (task-243)

- **Agente:** `arquitecto-bd` (02)
- **Rama:** `feat/F1-17-realtime`, base `main@473df7e`/ADR-021 `f0d6d7e`
- **Migración:** ninguna; **M-05 ya existe** (`20261108010300_f1_00_realtime.sql`).
- **BD:** `schema_migrations = 50`; `docs/02` intacto.
- **PR:** #101.

## Verificación

- `supabase_realtime` publica `notifications`, `diagnostics`, `document_checklist_items`, `samples`, `logbook_entries`.
- Policies `hidria_rt_diagnostic_read`, `hidria_rt_org_read`, `hidria_rt_user_read`: SELECT, rol `authenticated`, topics `diagnostic:%`/`org:%`/`user:%`, helpers `is_diagnostic_member`/`is_tenant_member`/`auth.uid`; sin anon.
- `notifications` SELECT/UPDATE propio (`notif_own`/`notif_mark_read`) para `postgres_changes`; UI F1-17 no marca leída.
- `realtime.messages` RLS habilitada; no se recreó M-05.
- Helpers fail-closed member/cross-tenant/anon.

## Tests

`210_f1_17_realtime.sql` plan 22: policies (nombre/comando/roles/topic/helper), publicaciones, member/cross-tenant/anon, RLS `realtime.messages`.
BD=repo=50; CI 7/7. Sin migración nueva.
