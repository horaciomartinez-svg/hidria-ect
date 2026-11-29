# F1-14 Fase 2 — DB/RLS/RPC laboratorio y dictamen (task-214)

- **Agente:** `arquitecto-bd` (02)
- **Rama:** `feat/F1-14-db-lab`, base `main@15fb80f`/ADR-019 `2d4c995`
- **Migración:** `20261130180000_f1_14_lab.sql`
- **BD:** `schema_migrations = 48`; forward-only; `docs/02` intacto.
- **PR:** #91.

## Entregado

- `lab_results.id uuid` + FK `quality_parameters.lab_result_id`; `created_by/created_at`.
- `samples.dictamen_manual check (cumple|parcial|no_cumple)`, `dictaminado_en/por` FK profiles.
- `lab_results` append-only: trigger 42501 para autenticado; RLS solo SELECT (se eliminan INSERT/UPDATE/DELETE; UPDATE/DELETE permitidos solo para que el trigger eleve 42501).
- `fn_register_lab_results` service_role-only: lock muestra, idempotencia `EF-10.dictamen`, gate F1-13/GATE_CUSTODIA, params exactos, EMA NOM-001/002/003, informe registered, estados, dictamen global, propagación `quality_parameters`, audit `approve`.
- p6 intacto; `docs/02` intacto.

## Tests

`190_f1_14_lab.sql` plan 22: gate 2/3, RPC/estado/dictamen, p6, append-only 42501, RLS/ACL, params, idempotencia, audit.
BD=repo=48; CI 7/7.
