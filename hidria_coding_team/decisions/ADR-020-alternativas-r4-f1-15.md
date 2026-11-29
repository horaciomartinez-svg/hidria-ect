# ADR-020 — F1-15: M9 mínimo — cartera de alternativas validada R4

**Estado:** aceptado (Lead, 2026-11-29) — base `main@d4d832a` (BD=49).
**Ámbito:** F1-15 (p9_alternativas). No incluye Plan de Acción/Gantt (F2-05).

## Contexto

`alternatives` ya existe (jerarquía 1–5, descripción, `factores_mejora`, ahorros, capex/opex, prioridad, `verificado_v3`, `validado_r4`). `v_diagnostic_completeness.p9_alternativas` = existe alguna `validado_r4`. Faltan RLS de escritura, validación R4 formal/inmutable, auditoría, UI y p9 de cartera completa.

## Decisiones

### D1 — Modelo
- `alternatives` por diagnóstico: `jerarquia` 1–5 (Reducir…Repensar), `descripcion` no vacía, `factores_mejora` array de `F1..F6` (al menos 1), `ahorro_m3_anio` ≥0, `ahorro_financiero`, `capex` ≥0, `opex`, `retorno_simple` ≥0, `prioridad` alta/media/baja, `verificado_v3`.
- Forward-only: `validado_por uuid FK profiles`, `validado_en timestamptz`; `validado_r4` se mantiene.
- La cartera se valida **completa** en R4: `p9_alternativas` = existe ≥1 alternativa y **todas** las del diagnóstico tienen `validado_r4=true`.

### D2 — RLS y roles
- SELECT: miembros del diagnóstico (`is_diagnostic_member`).
- INSERT/UPDATE/DELETE: `coordinador|equipo` con membresía, solo mientras la cartera no esté validada; cross-tenant 0/42501.
- Validación R4: **coordinador o equipo** del diagnóstico (docs/04 EF-06 R4); ambos capturan y validan.
- `validado_r4/validado_por/validado_en` solo por RPC; UPDATE directo de validación ⇒ 42501.

### D3 — Validación R4 (RPC)
`fn_validate_alternatives_r4(p_diagnostic_id,p_idempotency_key,p_request_hash)` `SECURITY DEFINER`, ejecutable por `authenticated` (rol `coordinador|equipo` verificado por `auth.uid()`/`fn_diag_role`), `search_path=public,pg_temp`:
- Exige diagnóstico `activo`, fase ≥4, **BHE validado R3** (`GATE_BHE_R3` 409), ficha BIT-R4 cerrada (`GATE_FICHA`), ≥1 alternativa, todas con `jerarquia/descripcion/factores_mejora/prioridad` válidos y `verificado_v3=true`; sin validación previa (idempotencia/replay).
- Marca todas `validado_r4=true`, `validado_por=auth.uid()`, `validado_en=now()`; `audit_log(action='approve')`; `api_idempotency` atómica.
- Si ya validadas: replay idéntico devuelve resultado; payload/estado distinto ⇒ `CONFLICT_STATE` 409.
- Errores: `GATE_BHE_R3`/`GATE_FICHA`/`CONFLICT_STATE` 409, `VALIDATION_ALTERNATIVAS` 422, `FORBIDDEN_ROLE` 403.

### D4 — Inmutabilidad
- Alternativa con `validado_r4=true` no admite UPDATE/DELETE (42501); corrección = nueva cartera/alternativa futura (fuera F1-15) o reapertura F2.
- La validación es única; no se puede añadir alternativa tras validar (trigger/RLS).

### D5 — p9
- `v_diagnostic_completeness.p9_alternativas` = `count(*)>=1 AND bool_and(validado_r4)` para el diagnóstico. `fn_completeness` se reutiliza.
- Con p4/p6/p9 reales, el 10/10 es alcanzable en datos reales (p10 fotos ya F1-12).

### D6 — UI
- `/alternativas/:diagnosticId` (o sección en expediente M9): lista con jerarquía/descripción/impacto/prioridad/estado; alta/edición solo coord/equipo en borrador; botón **Validar R4** solo coord/equipo, bloqueado si falta BHE R3/ficha R4/alguna alternativa incompleta; read-only tras validar; sin cálculo de gate en cliente; offline deshabilitado para validación; a11y.
- Sin EF nueva (RLS + RPC; docs/04 no define EF de alternativas).

### D7 — Pruebas
- pgTAP `200`: RLS tenant/roles, CRUD borrador, validación solo coordinador, BHE/ficha gates, validación completa, inmutabilidad 42501, audit/idempotencia, p9 false con 0/borrador/parcial y true con todas validadas; 10/10 con p4+p6+p9.
- Deno no aplica (sin EF); E2E UI alta/validación/read-only/errores.
- CI 7/7; BD=repo 50; `docs/02` intacto.



### D8 — Cierres B1–B8 (DB/RPC)
- **RLS/CRUD:** SELECT membresía; INSERT/UPDATE/DELETE solo coord/equipo con membresía y **solo si** `diagnostics` no tiene cartera validada (ninguna `alternatives.validado_r4=true`); una vez validada, sin INSERT/UPDATE/DELETE (0/42501). DELETE de fila validada ⇒ 42501.
- **Campos de validación:** `validado_r4/validado_por/validado_en` solo los cambia la RPC; INSERT autenticado con `validado_r4=true` ⇒ 42501; UPDATE directo ⇒ 42501. Backfill forward-only: filas ya validadas conservan `validado_en=created_at`, `validado_por=null` (nullable); no se inventan actores.
- **RPC:** `fn_validate_alternatives_r4(p_diagnostic_id,p_idempotency_key,p_request_hash)` `SECURITY DEFINER`, ejecutable por `authenticated`, `search_path=public,pg_temp`; `FOR UPDATE` del diagnóstico; `fn_diag_role(auth.uid())` in (**coordinador, equipo**); estado `activo`, `fase_actual>=4`; **BHE vigente** = `water_balances` del diagnóstico con `estado='validado_r3'` de mayor `version`; **una** ficha `BIT-R4-*` cerrada; ≥1 alternativa; todas con `jerarquia 1..5`, `descripcion` no vacía, `factores_mejora` array ≥1 con códigos F1..F6, `prioridad` válida, `verificado_v3=true`; sin cartera validada previa; actualiza todas con `validado_r4=true/validado_por/auth.uid()/now()`; `audit_log('approve')` con ids/fecha; `api_idempotency` `EF-15.validate-r4` misma tx; errores `GATE_BHE_R3`/`GATE_FICHA`/`CONFLICT_STATE` 409, `VALIDATION_ALTERNATIVAS` 422, `FORBIDDEN_ROLE` 403.
- **p9:** `≥1 alternativa AND bool_and(validado_r4)`; actualizar la vista (y revalidar F1-12 RPT-02 que inserta una alternativa validada). La emisión 10/10 exige además p4/p6 reales.
- **Validaciones DB:** CHECK/trigger para jerarquía/descripción/factores/prioridad y no negativos (ya CHECK en columnas); la RPC valida `factores_mejora` contra `ivoh_factors` de la versión vigente; un factor desconocido ⇒ 422.
- **Tests 200:** RLS tenant/roles, CRUD borrador, bloqueo tras validar, validación solo coordinador, BHE/ficha, todas verificado_v3, inmutabilidad 42501, audit/idempotencia, p9 0/borrador/parcial/todas y 10/10 con p4+p6+p9.



### D9 — Contrato UI/RPC
- **RPC:** `fn_validate_alternatives_r4(p_diagnostic_id uuid, p_idempotency_key text, p_request_hash text default null)` invocable por `authenticated` vía PostgREST; devuelve `{ok:true,replayed:boolean,data:{diagnostic_id,validadas:int,validado_en}}` o `{ok:false,code,message,details?}`. UI genera `p_idempotency_key` UUID por intento; `p_request_hash` null en F1-15.
- **Gates UI:** no calcula BHE/ficha; muestra lista/estado y, si el botón falla, el 409 canónico (`GATE_BHE_R3`/`GATE_FICHA`) con enlaces a `/bhe/:diagnosticId` y `/bitacora` (ficha `R4` cerrada). Puede leer `water_balances`/`logbook_entries` solo para mostrar progreso informativo, sin decidir.
- **CRUD:** PostgREST directo bajo RLS (sin EF); DELETE permitido **solo en borrador** y con confirmación; `verificado_v3` lo marca coord/equipo en la UI; `retorno_simple` opcional capturado (no se calcula automáticamente); ahorros/capex/opex opcionales con ≥0.
- **Obligatorios:** `jerarquia`, `descripcion` no vacía, `factores_mejora` ≥1 de F1..F6, `prioridad`, `verificado_v3`; los demás opcionales.
- **Read-only:** si la cartera está validada (`todas validado_r4`), la UI oculta alta/edición/borrado y muestra `validado_por/en`; el servidor devuelve 42501 ante intentos.
- **Ficha R4:** una `logbook_entries.clave='R4'` cerrada del diagnóstico; el enlace lleva a esa ficha.
- **Roles:** coordinador/equipo validan y capturan; empresa/observador lectura; errores 409/422/403.
- **p9:** UI solo muestra; la matriz la resuelve DB/EF-07.

## Evidencia
`docs/01` §4.9, `docs/02` `alternatives`, `docs/04` TD-4/EF-06 R4, `docs/05` RPT-01/E2E-06, `main@d4d832a`.
