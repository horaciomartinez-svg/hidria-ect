# F1-13 Fase 2 — DB/RLS muestras y custodia (task-203)

- **Agente:** `arquitecto-bd` (02)
- **Rama:** `feat/F1-13-db-custody`, base `main@7729fea`
- **Migración:** `20261130120000_f1_13_custody.sql`
- **BD:** `schema_migrations = 42`; forward-only; `docs/02` intacto.
- **PR:** #87.

## Entregado

- `trg_sample_guard`: folio server `{diagnostics.folio}-Mnn` con advisory lock, org/diag/colecta/estado server, folio org/diag inmutables, rol/membresía 42501; validación autenticada de `params_solicitados`/`n_simples`.
- `trg_custody_sequence`: 1→2→3, etapas fijas, sin huecos/duplicados, firma/ts/recepción; estados `colectada`/`enviada` por trigger.
- `trg_custody_immutable`: UPDATE/DELETE 42501 para autenticado; append-only; fixtures postgres conservan compatibilidad.
- RLS: SELECT membresía; INSERT coord/equipo; UPDATE muestra coord/equipo; transferencias sin UPDATE/DELETE efectivos (trigger 42501); DELETE muestra con hijos bloqueado.
- Audit: `create` para muestra, `sign`+`kind='custody'` para transferencias (acciones permitidas por CHECK).
- `v_diagnostic_completeness.p4_custodia`: 3 firmadas, secuencias exactas `{1,2,3}` y etapas; `trg_custody_gate` conservado.

## Tests

`180_f1_13_custody.sql` plan 17: folio, RLS/roles, secuencia, inmutabilidad, p4, audit, gate, tenant. CI 7/7.
BD=repo=42.
