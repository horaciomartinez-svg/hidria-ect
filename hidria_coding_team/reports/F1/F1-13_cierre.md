# F1-13 — Cierre M7 mínimo: muestras y cadena de custodia

**Estado:** cerrado (código + documentación) — base `main@f07c7d7`; BD=repo=**47**.
**Fecha:** 2026-11-28.

## Merges

| PR | Squash | Contenido |
|---|---|---|
| #86 | `8e8348b` | ADR-018 muestras/custodia mínima (Fase 1) |
| #87 | `901141a` | DB/RLS/triggers: folio server-side, secuencia 1→2→3, append-only 42501, firma personal `recorded_by` FK/NOT NULL + hash SHA-256, 3 usuarios distintos, p4/gate, audit |
| #88 | `f07c7d7` | UI `/muestras`: alta mínima, stepper 3 transferencias, «Firma como», bloqueo por `recorded_by`, read-only 3/3 |
| #89 | pendiente | Docs contrato muestras/custodia + CUS + reporte |

## Métricas

- pgTAP `180_f1_13_custody.sql` plan **60**; ejecución remota autorizada en BD sintética: **60/60**, `ok 60 - dictamen 3/3`.
- Suites heredadas `040` 15/15 y `170` 25/25 (fixtures de custodia con actores explícitos).
- Deno: **262/262** (sin EF nueva).
- E2E UI: **96 passed + 6 skipped** (10 M7).
- CI 7/7 en #87/#88 (incluye E2E real M1); BD=repo=47; `docs/02` intacto; sin secretos.

## Decisiones implementadas (ADR-018)

- Muestra: `codigo` server-side `{diagnostics.folio}-Mnn`, org/diag/`colecta_ts`/estado server; params ⊆ catálogo; `n_simples` solo compuesta.
- Custodia: exactamente 3 filas, secuencia 1→2→3 (`muestreo→entrega→recepcion`), sin huecos/duplicados; `ts` server; recepción con temperatura e integridad.
- Firma personal: cada etapa la firma un usuario autenticado en su sesión; `recorded_by=auth.uid()` NOT NULL/FK, persona/rol/org derivados, `firma=sha256(...)` server, `unique(sample_id,recorded_by)` ⇒ 3 usuarios distintos; mismo usuario en 2ª etapa ⇒ 42501.
- Append-only: UPDATE/DELETE 42501; corrección = muestra nueva; audit `create`/`sign` con `prev_hash` encadenado.
- `p4_custodia`/`trg_custody_gate`: 3 `recorded_by` distintos, firma hex-64, secuencias/etapas y recepción válida.
- Sin EF en F1-13; EF-10/dictamen queda para F1-14.

## Follow-ups no bloqueantes

1. **F1-14/EF-10:** laboratorio/dictamen; externos sin cuenta de plataforma quedan fuera de F1-13.
2. **Backfill legacy:** `recorded_by NOT NULL` requiere datos productivos sin filas legacy null (remoto sintético limpio).
3. **Actor de servicio:** puede declarar un miembro de confianza; auditado.
4. **Temperatura/integridad** son datos declarados (no verificación física).
5. `photo_log`/R2/NOM-151 y endurecimientos siguen en P2/F1-16.

## Evidencia

`decisions/ADR-018-custody-samples-f1-13.md`, `reports/F1/F1-13_spec.md`, `reports/qa/F1-13_test_plan.md`, `reports/F1/F1-13_arquitecto-bd.md`, `reports/F1/F1-13_dev-frontend.md`, `reports/qa/F1-13_remote_pgtap.log`, `reports/reviews/PR-87/88_spec.md`, `reports/security/PR-87/88_security.md`, `reports/qa/PR-87/88_qa.md`, `qa/trazabilidad.md`.
