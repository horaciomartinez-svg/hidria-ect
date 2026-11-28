# ADR-018 — F1-13: M7 mínimo — muestras y 3 transferencias de custodia

**Estado:** aceptado (Lead, 2026-11-28) — base `main@7729fea` (BD=41).
**Ámbito:** F1-13 (p4_custodia). No incluye EF-10 (dictamen/lab, F1-14).

## Contexto

`docs/02` ya define `samples` y `custody_transfers`; `v_diagnostic_completeness.p4_custodia` exige 3 transferencias firmadas; `trg_custody_gate` bloquea dictamen sin 3. Faltan: folio de muestra server-side, secuencia obligatoria 1→2→3, inmutabilidad, RLS de escritura por rol, auditoría y UI de captura.

## Decisiones

### D1 — Muestra
- `samples` existente; alta por `coordinador|equipo` del diagnóstico (RLS), tenant/membresía fail-closed.
- `codigo` se genera server-side si el cliente lo omite: `M-{diagnostics.folio}-{nn}` (consecutivo por diagnóstico vía trigger); nunca se acepta folio del cliente. `codigo` inmutable.
- Campos: `punto` (`descarga_final|corriente_interna`), `tipo_muestra` (`simple|compuesta`), `n_simples` si compuesta, `colecta_ts` (server `now()` al crear), `caudal_momentaneo`, `preservacion`, `params_solicitados` ⊆ `quality_parameters_catalog`, `norma_ref`, `laboratorio`, `acreditacion_ema`, `estado` inicial `planificada`.
- `organization_id`/`diagnostic_id` server-side desde el diagnóstico (trigger/RPC); no spoofeable.

### D2 — Tres transferencias secuenciales
- Exactamente **3** filas por muestra, `secuencia` 1,2,3 y `etapa` fija: 1 `muestreo` (generador/campo), 2 `entrega` (transportista), 3 `recepcion` (laboratorio).
- INSERT autenticado solo permite la **siguiente** secuencia sin huecos; 2 antes de 1 / 3 antes de 2 / duplicados ⇒ **409 `CONFLICT_STATE`/`42501`**; secuencia 4 bloqueada por CHECK.
- `firma` obligatoria no vacía (nombre/cargo/institución del firmante); `ts` y `colecta_ts` server-side (`now()`), no se acepta retrofecha del cliente. Recepción exige `temperatura_recepcion` e `integridad_recipiente` (default true).
- Al insertar secuencia 1: `samples.estado='colectada'`; secuencia 3: `samples.estado='enviada'`. No se adelanta `en_analisis` (EF-10/F1-14).

### D3 — Inmutabilidad y auditoría
- `custody_transfers` **append-only**: INSERT permitido; UPDATE/DELETE ⇒ **42501** para `authenticated`; correcciones = muestra nueva (no editar cadena).
- Trigger `trg_custody_audit` escribe `audit_log(action='custody')` con `sample_id`, `secuencia`, `etapa`, firmante y hash encadenado; `samples` alta también auditada (`action='insert'`).
- `samples` UPDATE solo coord/equipo y solo campos no folio; no DELETE si tiene transferencias/resultados.

### D4 — RLS
- SELECT muestras/transferencias: `is_diagnostic_member`.
- INSERT muestras: coord/equipo + membresía.
- INSERT transferencias: coord/equipo + membresía + muestra del diagnóstico; UPDATE/DELETE sin policy (42501).
- Cross-tenant/sin membresía: 0 filas/42501. `service_role` para fixtures/EF futura.

### D5 — p4_custodia
- `v_diagnostic_completeness.p4_custodia` = existe al menos una muestra del diagnóstico con **3** transferencias firmadas, secuencias exactas `{1,2,3}` y etapas `muestreo|entrega|recepcion`. Sin muestras/2 transferencias/firmas vacías ⇒ `false`.
- `fn_completeness`/`fn_reporte_emitible` se reutilizan sin cambios de contrato (solo vista).

### D6 — Backend
- **No se crea EF en F1-13**: la regla cabe en RLS + triggers (docs/04 regla de oro). EF-10 queda para F1-14.
- Migración forward-only; `docs/02` intacto; folios/auditoría server-side.

### D7 — UI M7
- `/muestras` (o pestaña del diagnóstico): listado de muestras con folio/estado/progreso 0–3; alta mínima (punto/tipo/parámetros/laboratorio/norma); detalle con stepper de 3 transferencias, formulario de firmante, bloqueo hasta completar la anterior, read-only al 3/3.
- Offline: borrador local; las firmas/transferencias **requieren conexión** (gate); mensajes `CONFLICT_STATE`/`GATE_CUSTODIA`/403; a11y; roles coord/equipo escritura, resto lectura.
- Sin escritura directa de folio/secuencia/estado/tenant; sin `service_role` ni R2.

### D8 — Pruebas
- pgTAP `180`: folio de muestra, RLS tenant/roles, secuencia 1→2→3 (rechazos), inmutabilidad UPDATE/DELETE, p4 false con 2 / true con 3 firmadas, auditoría, `trg_custody_gate` sigue bloqueando dictamen.
- E2E M7: alta + 3 transferencias + estados bloqueados/read-only.
- Sin EF Deno (no aplica); CI 7/7.

## Evidencia
`docs/01` §4.3/§4.4, `docs/02` tablas/vista, `docs/04` EF-10/TD-5, `docs/05` CUS-01…04, `main@7729fea`.
