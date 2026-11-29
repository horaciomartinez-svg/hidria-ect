# F1-14 — Cierre M7 mínimo: laboratorio y dictamen manual

**Estado:** cerrado (código + documentación) — base `main@14629f3`; BD=repo=**49**.
**Fecha:** 2026-11-29.

## Merges

| PR | Squash | Contenido |
|---|---|---|
| #90 | `19c4c36` | ADR-019 laboratorio/dictamen manual (Fase 1) |
| #91 | `cae79f3` | DB/RLS/RPC: `lab_results`, `samples.dictamen_*`, `fn_register_lab_results` service_role-only, gate/params/EMA, append-only, propagación, audit |
| #92 | `d431291` | EF-10 dictamen: ruta/catálogo, body validado, RPC real, idempotencia/errores/post-commit |
| #93 | `14629f3` | UI Laboratorio en `/muestras/:sampleId` |
| #94 | pendiente | Docs EF-10/laboratorio + este reporte |

## Métricas

- pgTAP `190_f1_14_lab.sql` plan **35** (gate, params/EMA, dictamen global, append-only/42501, guard samples, audit/idempotencia, RLS cross-tenant, p6).
- Deno: **269/269** (7 nuevas EF-10).
- E2E UI: **105 passed + 6 skipped** (9 M7 Lab + muestras).
- CI 7/7 en #91/#92/#93; BD=repo=49; `docs/02` intacto; sin secretos.

## Decisiones implementadas (ADR-019)

- `lab_results` por parámetro: `valor`, `unidad`, `metodo`, `informe_document_id`, `dictamen` bool; `id` UUID, `created_by/created_at`; append-only (UPDATE/DELETE 42501); RLS solo SELECT.
- Dictamen global `samples.dictamen_manual` (`cumple|parcial|no_cumple`) persistido por RPC, `dictaminado_en/por`; guard 42501 directo.
- Gate custodia F1-13 exacto (3 `recorded_by` distintos, hash, recepción) → `GATE_CUSTODIA`; parámetros exactos; EMA para NOM-001/002/003; `informe_document_id` registered; estados `colectada|enviada|en_analisis` → `resultados_recibidos`.
- RPC `fn_register_lab_results` service_role-only atómica: lock, idempotencia `EF-10.dictamen`, propagación `quality_parameters` del balance `validado_r3`, audit `approve`.
- EF-10 `POST /ef-10-dictamen/samples/{id}/dictamen` + alias; solo coord/equipo, tenant/anti-enumeración; UI bloquea <3/3 y es read-only tras dictamen.
- `p6_lab` mantiene “existe `lab_results.dictamen is not null`”.

## Follow-ups no bloqueantes

1. **F1-15** (alternativas R4/p9) siguiente; después F1-16 staging.
2. Laboratorios externos sin cuenta, carga de PDFs/informe y automatización F2-01 fuera de F1-14.
3. Append-only service_role (rol EF) podría UPDATE/DELETE; mitigación futura por rol dedicado.
4. Dictamen global cuenta todos los `lab_results` (incluye históricos si hubiera); no en F1-14.
5. `audit_log` solo en `samples`; hash validado pero no recálculo completo; E2E mock.
6. `api_rate_limit`, NOM-151, R2 y datos reales en F1-16/E4.

## Evidencia

`decisions/ADR-019-lab-dictamen-f1-14.md`, `reports/F1/F1-14_spec.md`, `reports/qa/F1-14_test_plan.md`, `reports/F1/F1-14_arquitecto-bd.md`, `reports/F1/F1-14_ef.md`, `reports/F1/F1-14_dev-frontend.md`, `reports/reviews/PR-91/92/93_spec.md`, `reports/security/PR-91/92/93_security.md`, `reports/qa/PR-91/92/93_qa.md`, `qa/trazabilidad.md`.
