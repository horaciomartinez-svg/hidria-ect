# F1-12 — Cierre M9 Reporte de Diagnóstico + EF-07

**Estado:** cerrado (código + documentación) — base `main@8020343`; BD=repo=**41**.
**Fecha:** 2026-11-28.

## Merges

| PR | Squash | Contenido |
|---|---|---|
| #81 | `6dd6a0f` | ADR-017 reporte/folio `-R1`/R2/PDF/photo_log |
| #82 | `02504c2` | DB/RPC: `documents.folio`, `reporte_document_id`, `photo_log` p10, `fn_emit_report` service_role-only, BD=41 |
| #83 | `9a03e83` | EF-07 emit/get: PDF 1.4/WinAnsi, R2 SigV4 + verificación/rehash, GET 900 s, idempotencia |
| #84 | `8020343` | UI `/reporte`: matriz/`fn_completeness`, R5, fotos p10, emisión, descarga, read-only |
| #85 | pendiente | Docs contrato EF-07 + este reporte |

## Métricas

- pgTAP: `170_f1_12_report.sql` plan **25** (RPT-01/02/03, matriz/faltantes, folio UNIQUE, replay/conflicto, photo_log registered, RLS/ACL/42501, fase/estado).
- Deno: **262/262** (20 nuevas EF-07/PDF/R2).
- E2E UI: **86 passed + 6 skipped** (8 M9).
- CI 7/7 en #82/#83/#84; BD=repo=41; `docs/02` intacto; sin secretos.

## Decisiones implementadas (ADR-017)

- Matriz 10/10 reutilizando `fn_completeness`/`fn_reporte_emitible`; R5 cerrada; solo coordinador, fase 6/activo.
- `GATE_REPORTE_INCOMPLETO` con `details.faltantes`; `GATE_FICHA` defensivo (no observable por `p7`); `CONFLICT_STATE` estado/documento/idempotencia.
- Folio `{diagnostics.folio}-R1` persistido en `documents.folio` UNIQUE; `documents` reporte/`restringido_nda`/sha256/`registered`; `diagnostics.estado='reportado'` y `reporte_document_id` por RPC.
- PDF 1.4 server-side con portada/matriz/resumen/leyenda «referencia NOM-151 en proceso»; R2 `hidria-reports`, key server-side, HEAD/tamaño/MIME + descarga/rehash (cap 25 MB) antes de la RPC; GET prefirmado 900 s.
- Idempotencia `EF-07.emit-report`: si ya reportado no regenera PDF; devuelve documento y URL fresca. NOM-151 real queda EF-13/fase 3 (501).
- `photo_log` mínimo p10: RLS coord/equipo, `document_id` obligatorio del mismo diagnóstico/tenant/`registered`, `photo_folio`, sin UPDATE.

## Follow-ups no bloqueantes

1. **R2 orphan:** objeto subido antes de la RPC puede quedar huérfano si la tx falla; job de limpieza/reconciliación.
2. **NOM-151:** sello real y constancia `folio_nom151` en fase 3 (EF-13).
3. **Re-emisión/versionado** R2 fuera de F1-12 (una emisión idempotente `-R1`).
4. **photo_log:** `entry_id` no restringido en DB a V1/V2/V3 (UI lo limita); sanitize de descripción; edición/reemplazo solo nueva foto.
5. **E2E/R2:** E2E M9 mockea EF/R2; sin E2E real de PDF/R2 (staging E3).
6. Endurecimientos transversales y `api_rate_limit`; follow-ups F1-05–F1-11.

## Evidencia

`decisions/ADR-017-report-ef07-f1-12.md`, `reports/F1/F1-12_spec.md`, `reports/qa/F1-12_test_plan.md`, `reports/F1/F1-12_arquitecto-bd.md`, `reports/F1/F1-12_ef.md`, `reports/F1/F1-12_dev-frontend.md`, `reports/reviews/PR-82/83/84_spec.md`, `reports/security/PR-82/83/84_security.md`, `reports/qa/PR-82/83/84_qa.md`, `qa/trazabilidad.md`.
