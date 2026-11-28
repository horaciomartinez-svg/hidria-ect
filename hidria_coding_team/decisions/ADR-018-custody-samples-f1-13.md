# ADR-018 — F1-13: M7 mínimo — muestras y 3 transferencias de custodia

**Estado:** aceptado (Lead, 2026-11-28) — base `main@7729fea` (BD=41).
**Ámbito:** F1-13 (p4_custodia). No incluye EF-10 (dictamen/lab, F1-14).

## Contexto

`docs/02` ya define `samples` y `custody_transfers`; `v_diagnostic_completeness.p4_custodia` exige 3 transferencias firmadas; `trg_custody_gate` bloquea dictamen sin 3. Faltan: folio de muestra server-side, secuencia obligatoria 1→2→3, inmutabilidad, RLS de escritura por rol, auditoría y UI de captura.

## Decisiones

### D1 — Muestra
- `samples` existente; alta por `coordinador|equipo` del diagnóstico (RLS), tenant/membresía fail-closed.
- `codigo` se genera server-side si el cliente lo omite: `{diagnostics.folio}-Mnn` (formato docs/01 §4.7; consecutivo por diagnóstico vía trigger); nunca se acepta folio del cliente. `codigo` inmutable.
- Campos: `punto` (`descarga_final|corriente_interna`), `tipo_muestra` (`simple|compuesta`), `n_simples` si compuesta, `colecta_ts` (server `now()` al crear), `caudal_momentaneo`, `preservacion`, `params_solicitados` ⊆ `quality_parameters_catalog`, `norma_ref`, `laboratorio`, `acreditacion_ema`, `estado` inicial `planificada`.
- `organization_id`/`diagnostic_id` server-side desde el diagnóstico (trigger/RPC); no spoofeable.

### D2 — Tres transferencias secuenciales
- Exactamente **3** filas por muestra, `secuencia` 1,2,3 y `etapa` fija: 1 `muestreo` (generador/campo), 2 `entrega` (transportista), 3 `recepcion` (laboratorio).
- INSERT autenticado solo permite la **siguiente** secuencia sin huecos; 2 antes de 1 / 3 antes de 2 / duplicados ⇒ **409 `CONFLICT_STATE`/`42501`**; secuencia 4 bloqueada por CHECK.
- `firma` obligatoria no vacía (nombre/cargo/institución del firmante); `ts` y `colecta_ts` server-side (`now()`), no se acepta retrofecha del cliente. Recepción exige `temperatura_recepcion` e `integridad_recipiente` (default true).
- Al insertar secuencia 1: `samples.estado='colectada'`; secuencia 3: `samples.estado='enviada'`. No se adelanta `en_analisis` (EF-10/F1-14).

### D3 — Inmutabilidad y auditoría
- `custody_transfers` **append-only**: INSERT permitido; UPDATE/DELETE ⇒ **42501** para `authenticated`; correcciones = muestra nueva (no editar cadena).
- Trigger `trg_custody_audit` escribe `audit_log(action='sign')` con meta `kind='custody'` con `sample_id`, `secuencia`, `etapa`, firmante, `recorded_by=auth.uid()` y hash encadenado (prev de `secuencia<new.secuencia`); `samples` alta auditada (`action='create'`).
- `samples` UPDATE solo coord/equipo y solo campos no folio; no DELETE si tiene transferencias/resultados.

### D4 — RLS
- SELECT muestras/transferencias: `is_diagnostic_member`.
- INSERT muestras: coord/equipo + membresía.
- INSERT transferencias: coord/equipo + membresía + muestra del diagnóstico; UPDATE/DELETE sin policy (42501).
- Cross-tenant/sin membresía: 0 filas/42501. `service_role` para fixtures/EF futura.

### D5 — p4_custodia
- `v_diagnostic_completeness.p4_custodia` = existe al menos una muestra del diagnóstico con **3** transferencias firmadas, secuencias exactas `{1,2,3}`, etapas `muestreo|entrega|recepcion` y recepción con `temperatura_recepcion` no nula e `integridad_recipiente=true`. Sin muestras/2 transferencias/firmas vacías ⇒ `false`.
- `fn_completeness`/`fn_reporte_emitible` se reutilizan sin cambios de contrato (solo vista).

### D6 — Backend
- **No se crea EF en F1-13**: la regla cabe en RLS + triggers (docs/04 regla de oro). EF-10 queda para F1-14.
- Migración forward-only; `docs/02` intacto; folios/auditoría server-side.

### D7 — UI M7
- `/muestras` (o pestaña del diagnóstico): listado de muestras con folio/estado/progreso 0–3; alta mínima (punto/tipo/parámetros/laboratorio/norma); detalle con stepper de 3 transferencias, formulario de firmante, bloqueo hasta completar la anterior, read-only al 3/3.
- Offline: borrador **en memoria** (sin persistencia offline en F1); las firmas/transferencias **requieren conexión** (gate); mensajes `CONFLICT_STATE`/`GATE_CUSTODIA`/403; a11y; roles coord/equipo escritura, resto lectura.
- Sin escritura directa de folio/secuencia/estado/tenant; sin `service_role` ni R2.

### D8 — Pruebas
- pgTAP `180`: folio de muestra, RLS tenant/roles, secuencia 1→2→3 (rechazos), inmutabilidad UPDATE/DELETE, p4 false con 2 / true con 3 firmadas, auditoría, `trg_custody_gate` sigue bloqueando dictamen.
- E2E M7: alta + 3 transferencias + estados bloqueados/read-only.
- Sin EF Deno (no aplica); CI 7/7.

## Adenda 2026-11-28 — cierres B1–B8

### D9 — Contrato DB/RLS final
- **B1 folio/tenant:** `trg_sample_folio` BEFORE INSERT; si `codigo` null/trim vacío o enviado por cliente, **sobrescribe** `{diagnostics.folio}-Mnn` con `pg_advisory_xact_lock(diag)` y consecutivo `count+1`; `organization_id`/`diagnostic_id` se fuerzan desde `diagnostics`; `colecta_ts := now()` y `estado='planificada'`; `codigo` inmutable en UPDATE. Los fixtures `postgres` pueden conservar código explícito (auth.uid null) para tests.
- **B2 RLS:** DROP `samples_write`/`*_for all`; `samples_ins`/`samples_upd` solo `coordinador|equipo` con membresía; `samples_del` sin policy (42501) y trigger bloquea DELETE con transferencias/resultados. `custody_transfers_ins` solo coord/equipo + membresía; DROP `custody_transfers_upd`; DELETE sin policy; trigger append-only ⇒ UPDATE/DELETE 42501.
- **B3 secuencia:** `trg_custody_sequence` BEFORE INSERT: `secuencia` debe ser `max+1` (1 inicial); etapa fija 1=`muestreo`,2=`entrega`,3=`recepcion`; firma no vacía; `ts := now()`; recepción exige `temperatura_recepcion` no nula e `integridad_recipiente` default true; secuencia 4 rechazada. Hueco/duplicado/etapa incorrecta ⇒ 42501/`CONFLICT_STATE`. `samples.estado` pasa a `colectada` (sec1) y `enviada` (sec3); sin saltos.
- **B4 p4:** `v_diagnostic_completeness.p4_custodia` = existe muestra del diagnóstico con exactamente 3 filas, `array_agg(secuencia)={1,2,3}`, etapas exactas, `firma` no vacía por fila y recepción con temperatura/integridad. “Al menos una muestra completa” (no todas).
- **B5/B6 muestra:** validar `punto`/`tipo_muestra` (CHECK existente), `n_simples` obligatorio si `compuesta` y null/0 si simple, `params_solicitados` array de `quality_parameters_catalog.code` (trigger o CHECK función), `caudal` ≥0; UPDATE solo coord/equipo y no `codigo`/org/diag/colecta_ts.
- **B7 audit:** triggers `trg_custody_audit` y `trg_sample_audit` (SECURITY DEFINER) escriben `audit_log` `action='sign'` (custodia, meta `kind`) / `'create'` (muestra) con sample_id, secuencia, etapa, firmante, rol y hash encadenado; sin exponer secretos; `trg_custody_gate` se conserva.
- **B8 precedencia:** 401 → 403 rol/membresía → 42501 inmutabilidad/append-only → 409 secuencia/estado → 422 validación (firma, params, temperatura, n_simples) → 500. Tests `180` cubren folio, tenant/roles, secuencias/huecos/duplicados, firma vacía, ts server, UPDATE/DELETE 42501, p4 2/3 vs 3/3, audit/hash y `trg_custody_gate`.

### D10 — Aclaraciones UI/spec
- **Folio:** formato de `docs/01` §4.7: **`{diagnostics.folio}-Mnn`** (p. ej. `MDOHI-2026-001-M01`), server-side, read-only. Sustituye el ejemplo `M-{folio}-{nn}` de D1 (mismo espíritu; manda docs/01).
- **Alta mínima UI:** `punto`, `tipo_muestra`, `n_simples` (solo compuesta), `caudal_momentaneo` opcional, `preservacion` opcional, `params_solicitados` (obligatorio, ≥1, ⊆ catálogo, lectura), `norma_ref`/`laboratorio`/`acreditacion_ema`. **No** se captura fecha ni `responsable` (no existen en `samples`); `colecta_ts`/`estado`/folio los fija el servidor y se muestran read-only.
- **Firma personal (SEC-PR87-01/B1):** cada transferencia la firma el **usuario autenticado en su sesión**. El trigger fuerza `recorded_by=person_user_id=auth.uid()` (FK `profiles`), deriva `person_name=profiles.full_name`, `person_role=project_members.role`, `person_org=organizations.name` y `firma=sha256(sample_id|secuencia|recorded_by|prev_hash|ts)` server-side; **ignora** nombre/rol/org/firma del cliente. `unique(sample_id,recorded_by)` exige **3 usuarios distintos** en las 3 etapas; el mismo usuario en una segunda etapa ⇒ 409/42501. `recorded_by` es **NOT NULL**; la rama service exige un actor explícito verificado (profile/miembro) y **no auto-selecciona**; `firma` es hash SHA-256 siempre y p4/gate exigen `recorded_by is not null` y `firma ~ '^[0-9a-f]{64}$'`. Externos sin cuenta se firman en F1-14/EF-10; no en F1-13. NOM-151 no es esta firma (leyenda). Obligatorios por paso: `person_name`, `person_role`, `person_org`, `firma`; paso 3 además `temperatura_recepcion` e `integridad_recipiente`. `ts` server, read-only.
- **Offline:** F1 no tiene Dexie/cola durable; la UI solo conserva **borrador en memoria** del alta y deshabilita firmas/transferencias sin conexión («requiere conexión»). No prometer persistencia offline.
- **Secuencia/errores:** el paso N+1 se habilita solo si existen 1..N; DB devuelve 409 `CONFLICT_STATE` para orden/hueco, 42501 para UPDATE/DELETE, 403 rol/membresía, 422 `VALIDATION_*` para firma vacía/temperatura/params; la UI mapea esos códigos y refresca.
- **Roles:** coord/equipo alta/firmas; empresa/observador solo lectura (membresía); invitado sin membresía 0 filas.
- **p4:** se resuelve en DB/vista; la UI muestra progreso N/3 y estado, sin calcular elegibilidad.

## Evidencia
`docs/01` §4.3/§4.4, `docs/02` tablas/vista, `docs/04` EF-10/TD-5, `docs/05` CUS-01…04, `main@7729fea`.
