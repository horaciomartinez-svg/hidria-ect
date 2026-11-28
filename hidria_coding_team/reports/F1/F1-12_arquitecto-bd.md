# F1-12 Fase 2 — DB/RPC Reporte (task-187)

- **Agente:** `arquitecto-bd` (02), coordina F1-12a (UI) / F1-12b (EF-07)
- **Rama:** `feat/F1-12-db-report`, base `main@6dd6a0f`
- **Migración:** `20261128120000_f1_12_report.sql`
- **BD:** `schema_migrations = 41`; forward-only; `docs/02` intacto.
- **PR:** #82.

## Migración

- `documents.folio text unique` (nullable para existentes); FK `diagnostics.reporte_document_id → documents(id)`.
- `photo_log`: RLS insert/select coord/equipo, sin UPDATE (corrección = nueva foto); guard `document_id` obligatorio, mismo diagnóstico/tenant y `upload_status='registered'`.
- `fn_emit_report` service_role-only: reusa `fn_completeness`/`fn_reporte_emitible`; coordinador/tenant/activo/fase 6; matriz 10/10 con `details.faltantes`; R5 cerrada ≥1; folio derivado `{diagnostics.folio}-R1` (no confía en `p_folio`); valida `r2_key` prefijo, SHA-256 hex 64, tamaño >0; INSERT `documents` (`folio`, `upload_status='registered'`) + UPDATE `estado='reportado'`/`reporte_document_id` + audit `sign` + idempotencia `EF-07.emit-report`; replay sin regenerar y matriz completa.
- `docs/02` intacto.

## Tests

`170_f1_12_report.sql` **plan 18**: matriz 10/10, `photo_log` 8/RLS/guard, RPT-01/02/03, folio/replay, detalles, 42501 directo, ACL/audit.
Total pgTAP **563** (545 + 18); BD=repo=41.

## Coordinación

- EF-07 consume firma y errores del ADR; UI lee `fn_completeness`, `reporte_document_id`/`documents` y URL prefirmada; no escribe DB.
- `docs/02` intacto; sin `app/**`/`functions/**`.
