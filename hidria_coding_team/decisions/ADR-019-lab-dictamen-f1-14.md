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



## Adenda 2026-11-28 — cierres UI/contrato

### D9 — Precisión de MVP
- **Resultados requeridos:** el cuerpo debe incluir **exactamente todos** los `params_solicitados` de la muestra (uno por parámetro, sin duplicados); faltante o extra ⇒ 422 `VALIDATION_PARAM_NO_SOLICITADO`/`VALIDATION_RESULTADOS`. La UI pinta una fila por parámetro solicitado.
- **Campos:** `param_code` (del catálogo), `valor` numérico, `unidad` no vacía (default `quality_parameters_catalog.unidad_default` si aplica), `metodo` opcional, `dictamen` boolean obligatorio. `informe_document_id` opcional en contrato pero **la UI no lo captura en F1-14** (PDF/informe = follow-up).
- **Dictamen global:** se deriva server-side (todos true `cumple`, todos false `no_cumple`, mixto `parcial`) y se persiste en `samples.dictamen_manual`; la UI lo lee de la respuesta o de `samples`, nunca lo recalcula como autoridad.
- **Read-only:** si `samples.dictamen_manual` no es null o `estado='resultados_recibidos'`, la UI oculta el formulario y muestra el dictamen; un segundo envío devuelve 409 `CONFLICT_STATE`.
- **Gate/estado:** UI bloquea el formulario si la muestra no tiene 3/3 transferencias válidas; no pre-valida EMA/norma, muestra el error canónico `VALIDATION_LAB_NO_ACREDITADO` del servidor. Estados de captura permitidos: `colectada|enviada|en_analisis`; tras dictamen `resultados_recibidos`.
- **Contrato EF-10:** `POST /functions/v1/ef-10-dictamen/samples/{sample_id}/dictamen` (alias `/samples/{id}/dictamen`); body `{resultados:[{param_code,valor,unidad,metodo?,dictamen}],informe_document_id?}`; respuesta `{sample_id,estado,dictamen_manual,dictamenes:[{param_code,dictamen}]}`; `Idempotency-Key` opcional; errores `GATE_CUSTODIA` 409, `VALIDATION_PARAM_NO_SOLICITADO`/`VALIDATION_LAB_NO_ACREDITADO`/`VALIDATION_*` 422, `CONFLICT_STATE` 409, 403/401.
- **UI/UX:** reutiliza el detalle de muestra; unidades default del catálogo; sin escritura directa a `lab_results`/`samples`; offline deshabilita el formulario sin prometer persistencia. `p6` solo se muestra; la autoridad es DB/EF-07.



### D10 — Cierres B1–B9 (contrato DB/RPC)
- **B1 autoridad única:** `samples.dictamen_manual` es **columna persistida** calculada por la RPC en la misma tx (todos true `cumple`, todos false `no_cumple`, mixto `parcial`); la UI/respuesta la leen; no se recalcula fuera.
- **B2 RLS:** eliminar policies INSERT/UPDATE/DELETE de `lab_results`; SELECT solo membresía. Trigger `trg_lab_results_append_only` bloquea INSERT autenticado y UPDATE/DELETE ⇒ 42501; única vía de escritura es la RPC `fn_register_lab_results` (`service_role`).
- **B3 gate exacto:** la RPC reutiliza la condición de `p4_custodia` de F1-13 (3 `recorded_by` distintos, `firma` hex-64, secuencias/etapas, recepción temp/integridad); si falla ⇒ `GATE_CUSTODIA` 409 (mapear P0001 del trigger). No copiar un count simple.
- **B4 RPC atómica:** `FOR UPDATE` de la muestra; idempotencia `EF-10.dictamen` con hash de request; valida actor coord/equipo + membresía, estado `colectada|enviada|en_analisis`, resultados no vacíos y exactamente todos los `params_solicitados` sin duplicados, `param_code` del catálogo, `unidad` no vacía, `informe_document_id` (si viene) del mismo diagnóstico/tenant y `upload_status='registered'`, EMA si `norma_ref` oficial (`NOM-001/002/003`); dictamen previo/duplicado ⇒ `CONFLICT_STATE`/42501.
- **B5 columnas:** `lab_results.created_by` FK profiles, `created_at` server; `samples.dictaminado_por` FK profiles, `dictaminado_en` server; `created_by`/`dictaminado_por` solo RPC.
- **B6 p6:** se mantiene la definición vigente “existe `lab_results.dictamen is not null` en el diagnóstico”; no se acopla a `dictamen_manual` para no cambiar la matriz ni romper F1-12. El EF exige además `resultados_recibidos`.
- **B7 audit/idempotencia:** `audit_log(action='approve')` con sample/diagnóstico/dictamen_manual/params y hash encadenado; `api_idempotency` `EF-10.dictamen` en la misma tx; replay idéntico devuelve la respuesta original, payload distinto ⇒ `CONFLICT_STATE`.
- **B8 inmutabilidad:** `lab_results` append-only, corrección = muestra nueva; `samples.dictamen_*` inmutables tras dictamen; tests `190` cubren RLS, gate 2/3 vs 3/3, params, EMA, append-only/42501, tres dictámenes, p6, audit/idempotencia.
- **B9 EF/UI:** EF-10 es la única vía de escritura (RPC service_role); la UI no inserta en `lab_results`/`samples`; `informe_document_id` opcional validado.



### D11 — Cierres EF-10/propagación
- **Propagación CUS-02:** se añade `lab_results.id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE` (forward-only) y FK `quality_parameters.lab_result_id → lab_results.id`; la RPC, en la misma tx, hace upsert en `quality_parameters` del **balance vigente** del diagnóstico (mayor `version`) para cada `param_code` con `valor`, `unidad`, `dictamen` y `lab_result_id`. Si no hay balance, no falla (solo no propaga).
- **Parámetros:** se exige el conjunto **exacto** de `params_solicitados` (todos, sin duplicados ni extras).
- **Norma/EMA:** `NOM-001`, `NOM-002`, `NOM-003` exigen `acreditacion_ema=true`; `condiciones_particulares`/`proceso` no. Incumple ⇒ 422 `VALIDATION_LAB_NO_ACREDITADO`.
- **Ruta/catálogo EF-10:** `POST /functions/v1/ef-10-dictamen/samples/{sample_id}/dictamen` (alias `/samples/{id}/dictamen`); catálogo auth `EF-10.dictamen` (coordinador/equipo). Respuesta `{sample_id,estado,dictamen_manual,dictamenes:[{param_code,dictamen}]}`.
- **Errores:** `GATE_CUSTODIA` 409 (P0001), `VALIDATION_PARAM_NO_SOLICITADO`/`VALIDATION_LAB_NO_ACREDITADO`/`VALIDATION_RESULTADOS` 422, `CONFLICT_STATE` 409, 401/403, 500 saneado.
- **Idempotencia/evento:** `EF-10.dictamen` con hash de request; replay idéntico devuelve original; post-commit `lab_results` best-effort.
- **p6:** se mantiene “existe `lab_results.dictamen is not null`”; la propagación no altera la matriz.

## Evidencia
`docs/01` §4.7, `docs/02` `lab_results`, `docs/04` EF-10, `docs/05` CUS-01…04, `main@15fb80f`.
