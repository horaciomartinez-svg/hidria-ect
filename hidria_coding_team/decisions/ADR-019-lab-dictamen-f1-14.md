# ADR-019 — F1-14: M7 mínimo — resultados de laboratorio y dictamen manual

**Estado:** aceptado (Lead, 2026-11-28) — base `main@15fb80f` (BD=47).
**Ámbito:** F1-14 (p6_lab). No incluye integraciones con laboratorios externos (Fase 2/F2-01).

## Contexto

`lab_results` existe (PK `sample_id,param_code`; `valor`, `unidad`, `metodo`, `informe_document_id`, `dictamen` bool); `trg_custody_gate` ya bloquea `dictamen` sin 3 transferencias firmadas. Faltan: RLS de escritura restringida, append-only/inmutabilidad, dictamen global manual, RPC transaccional, EF-10, UI y p6 real.

## Decisiones

### D1 — Modelo mínimo
- `lab_results` por parámetro: `valor`, `unidad`, `metodo`, `informe_document_id`, `dictamen boolean` (cumple/no cumple). `dictamen_manual` global por muestra se expone como `cumple|parcial|no_cumple` **derivado** (no columna nueva obligatoria): todos true → `cumple`; todos false → `no_cumple`; mixto → `parcial`.
- Se añaden columnas de trazabilidad forward-only: `lab_results.created_by uuid`, `created_at timestamptz`; `samples.dictamen_manual text check (cumple|parcial|no_cumple)`, `dictaminado_en`, `dictaminado_por`.
- p6_lab (`fn_completeness`) sigue siendo “existe `lab_results.dictamen is not null`” para el diagnóstico; el EF-10 exige además dictamen global y muestra `resultados_recibidos`.

### D2 — RLS y roles
- SELECT `lab_results`: miembros del diagnóstico (`is_diagnostic_member`).
- INSERT/UPDATE/DELETE: solo `coordinador|equipo` vía EF-10/RPC `service_role`; se eliminan policies de escritura autenticada (el cliente no inserta directo). Cross-tenant/sin membresía: 0/42501.
- `samples.estado` y `dictamen_*` solo por RPC/EF (trigger guard).

### D3 — Gate custodia y validaciones
- `trg_custody_gate` se conserva y se refuerza: 3 transferencias firmadas con hash/etapa/recepción válidas (misma condición de `p4_custodia`).
- Validaciones EF/RPC: rol coord/equipo, tenant/membresía, muestra del diagnóstico, `dictamen` y `resultados` no vacíos, parámetros ⊆ `params_solicitados` (`VALIDATION_PARAM_NO_SOLICITADO`), `norma_ref` oficial exige `acreditacion_ema=true` (`VALIDATION_LAB_NO_ACREDITADO`), valores numéricos, unidad no vacía.
- Muestra debe estar en `colectada|enviada|en_analisis` antes del dictamen; después `resultados_recibidos`.

### D4 — Inmutabilidad y auditoría
- `lab_results` append-only: INSERT una vez por `param_code` (PK); UPDATE/DELETE ⇒ 42501; corrección = nueva muestra.
- `samples.dictamen_manual/dictaminado_*` inmutables tras dictamen; segundo dictamen ⇒ 409 `CONFLICT_STATE`.
- `audit_log(action='approve')` con sample/diagnóstico, parámetros, dictamen global y hash encadenado; idempotencia `EF-10.dictamen` en la misma tx.

### D5 — RPC y EF-10
`fn_register_lab_results(p_user_id,p_sample_id,p_resultados jsonb,p_informe_document_id,p_idempotency_key,p_request_hash)` `SECURITY DEFINER service_role`-only, `search_path=public,pg_temp`, REVOKE public/anon/authenticated:
- valida todo, inserta `lab_results`, actualiza `samples` (`estado='resultados_recibidos'`, dictamen derivado, `dictaminado_en=now()`, `dictaminado_por=p_user_id`), `audit_log`/idempotencia, responde `{sample_id,estado,dictamen_manual,dictamenes:[{param_code,dictamen}]}`.
- `POST /functions/v1/ef-10-dictamen/samples/{id}/dictamen` (alias `/samples/{id}/dictamen`): auth/claims, coord/equipo, tenant/anti-enumeración, body `{resultados:[{param_code,valor,unidad,metodo,dictamen}],informe_document_id?}`, errores `GATE_CUSTODIA` 409, `VALIDATION_*` 422, `CONFLICT_STATE` 409, 403; idempotencia; post-commit `lab_results`/notificación best-effort.

### D6 — UI
- En el detalle de muestra (`/muestras/:sampleId`), sección **Laboratorio**: si custodia <3/3 ⇒ bloqueo con enlace a la cadena y “requiere conexión”; si 3/3, formulario de resultados por parámetro solicitado (valor/unidad/método/dictamen cumple/no cumple), envío vía EF-10, errores canónicos; tras dictamen, read-only con dictamen global y parámetros.
- Sin cálculo de gate/p6 en cliente; sin escritura directa de `lab_results`/`samples`.

### D7 — Pruebas
- pgTAP `190`: RLS tenant/roles, gate 2/3 vs 3/3, params no solicitados, EMA, append-only/42501, dictamen global cumple/parcial/no_cumple, inmutabilidad, audit/idempotencia, p6 true/false.
- Deno EF-10 (gate, roles, tenant, validaciones, idempotencia, errores); E2E laboratorio/dictamen.
- CI 7/7; BD=repo 48; `docs/02` intacto.

### D8 — Follow-ups
Laboratorios externos sin cuenta, carga de PDFs/informe, automatización F2-01 y NOM-151 quedan fuera de F1-14; P2/F1-16.

## Evidencia
`docs/01` §4.7, `docs/02` `lab_results`, `docs/04` EF-10, `docs/05` CUS-01…04, `main@15fb80f`.
