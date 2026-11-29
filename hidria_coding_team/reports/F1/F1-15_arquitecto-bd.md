# F1-15 Fase 2 — DB/RLS/RPC alternativas R4 (task-229)

- **Agente:** `arquitecto-bd` (02)
- **Rama:** `feat/F1-15-db-alternativas`, base `main@d4d832a`/ADR-020 `ef37db1`
- **Migración:** `20261201000000_f1_15_alternatives.sql`
- **BD:** `schema_migrations = 50`; forward-only; `docs/02` intacto.
- **PR:** #96.

## Entregado

- `alternatives.validado_por` FK profiles, `validado_en`; backfill `validado_en=created_at` (sin inventar actor).
- RLS: SELECT membresía; INSERT/UPDATE/DELETE coord/equipo; trigger 42501 para validación directa, filas validadas y cartera validada.
- `fn_validate_alternatives_r4` authenticated coordinador: lock, BHE R3 vigente, ficha R4 cerrada, ≥1 alternativa, todas verificado_v3, validación atómica, audit approve/idempotencia, replay.
- `p9_alternativas` = ≥1 y todas `validado_r4`.
- Tests `200_f1_15_alternatives.sql` plan 16: RLS/roles, validación, inmutabilidad 42501, p9, audit/ACL, cross-tenant.
- BD=repo=50; CI 7/7.
