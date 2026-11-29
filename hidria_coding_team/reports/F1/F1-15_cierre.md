# F1-15 — Cierre M9 mínimo: cartera de alternativas validada R4

**Estado:** cerrado (código + documentación) — base `main@7064237`; BD=repo=**50**.
**Fecha:** 2026-11-29.

## Merges

| PR | Squash | Contenido |
|---|---|---|
| #95 | `e7bfb2f` | ADR-020 cartera de alternativas validada R4 (Fase 1) |
| #96 | `989dea2` | DB/RLS/RPC: `alternatives.validado_*`, `fn_validate_alternatives_r4`, policies/guards, p9 |
| #97 | `7064237` | UI `/alternativas`: CRUD borrador, Validar R4, read-only, errores |
| #98 | pendiente | Docs contrato alternativas/R4 + este reporte |

## Métricas

- pgTAP `200_f1_15_alternatives.sql` plan **22**; ejecución remota autorizada en BD sintética: **22/22**, 0 fallos (`reports/qa/F1-15_remote_pgtap.log`).
- Deno: **269/269** (sin EF nueva).
- E2E UI: **114 passed + 6 skipped** (10 ALT).
- CI 7/7 en #96/#97; BD=repo=50; `docs/02` intacto; sin secretos.

## Decisiones implementadas (ADR-020)

- `alternatives` por diagnóstico con jerarquía 1–5, descripción, factores F1–F6, ahorros/capex/opex/retorno, prioridad, `verificado_v3`, `validado_r4/por/en`.
- CRUD solo `coordinador|equipo` y solo en borrador; cartera validada inmutable (42501); DELETE solo borrador.
- Validación R4 **solo coordinador** vía RPC `fn_validate_alternatives_r4` (authenticated, SECURITY DEFINER): BHE `validado_r3` vigente, ficha `R4` cerrada, ≥1 alternativa, todas con F1–F6 válidos y `verificado_v3`; audit/idempotencia.
- `p9_alternativas` = ≥1 alternativa y **todas** validadas; `v_diagnostic_completeness` 10/10 real con p4/p6/p9.
- UI con gates informativos, read-only tras validar, errores 403/409/422, sin cálculo de p9 ni escritura directa.

## Follow-ups no bloqueantes

1. **F1-16** staging siguiente; datos reales requieren E2/E4.
2. `verificado_v3` sigue siendo campo capturado por la UI; autoridad server-side pendiente (V3).
3. `p_request_hash` null en UI F1-15; idempotencia depende de la clave.
4. Read-only muestra `validado_por` UUID sin join a `profiles.full_name` (fallback).
5. `getGates` UI toma la última versión de `water_balances` sin filtrar `validado_r3` (informativo; RPC es autoridad).
6. E2E mockea RPC/PostgREST; la DB se cubre con pgTAP/remoto.

## Evidencia

`decisions/ADR-020-alternativas-r4-f1-15.md`, `reports/F1/F1-15_spec.md`, `reports/qa/F1-15_test_plan.md`, `reports/qa/F1-15_remote_pgtap.log`, `reports/F1/F1-15_arquitecto-bd.md`, `reports/F1/F1-15_dev-frontend.md`, `reports/reviews/PR-96/97_spec.md`, `reports/security/PR-96/97_security.md`, `reports/qa/PR-96/97_qa.md`, `qa/trazabilidad.md`.
