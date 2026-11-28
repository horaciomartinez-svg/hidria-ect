# ADR-017 — F1-12: M9 Reporte de Diagnóstico + EF-07

**Estado:** aceptado (Lead, 2026-11-28) — base `main@bf6fe6f`.
**Ámbito:** F1-12 (M9 + EF-07). Decisiones vinculantes; no implementa código.

## Contexto

`completeness_items` (10 requisitos), `v_diagnostic_completeness`, `documents` (metadatos; bytes en R2), `diagnostics.estado`/`reporte_document_id`, `logbook_entries` (R5 cerrada) y `audit_log` existen. Faltan: `reporte_emitible`, folio de reporte persistido, PDF/R2, RPC atómica, EF-07, UI y gate.

## Decisiones

### D1 — Matriz 10/10 y gate
- Fuente: `v_diagnostic_completeness` (p1…p10). Se añade **`reporte_emitible`** = `p1 AND … AND p10` (incluye p7 bitácoras y p10 fotos).
- EF-07/RPC validan `reporte_emitible=true`; si falta, `GATE_REPORTE_INCOMPLETO` 409 con `details.faltantes` = nombres de `completeness_items` fallidos.
- Requisito adicional: **ficha `BIT-R5-*` cerrada** del diagnóstico (autoridad RPC/trigger; `GATE_FICHA` 409 si falta).
- Rol: **solo `coordinador`** del diagnóstico; `equipo`/empresa/observador ⇒ 403.

### D2 — Folio y persistencia
- Folio del reporte = **`{diagnostics.folio}-R1`** (server-side, inmutable). Se añade `documents.folio text unique` (nullable para documentos existentes) para persistirlo.
- `documents.doc_type='reporte'`, `exposure_level='restringido_nda'`, `title='Reporte de Diagnóstico'`, `mime='application/pdf'`, `size_bytes` real, `sha256` del PDF, `r2_key` server-side.
- `diagnostics.estado='reportado'` y `reporte_document_id` solo por RPC service_role; UN directo autenticado ⇒ 42501.
- Una emisión por diagnóstico: si ya `estado='reportado'`/`reporte_document_id` existe, EF-07 devuelve el reporte existente (idempotente) o `CONFLICT_STATE` si el payload contradice; re-emisión/versionado fuera de F1-12.

### D3 — PDF y R2
- PDF generado **server-side** en `_shared/report_pdf.ts` (PDF 1.4 mínimo, sin dependencias externas): portada con folio, diagnóstico/empresa/fechas, matriz 10/10, resumen CAT/IIH/BHE/custodia/IVOH/bitácoras/plan, leyenda **«referencia NOM-151 en proceso»**.
- Subida a R2 server-side con SigV4 (`R2_BUCKET_REPORTS` default `hidria-reports`; key `org/{org}/diag/{diag}/{document_id}.pdf`); los bytes nunca pasan por el cliente.
- URL de descarga prefirmada GET **900 s** en la respuesta; no se exponen credenciales/bucket/`r2_key`.
- Hash SHA-256 calculado sobre los bytes; el objeto se sube antes de la RPC; si la RPC falla, el objeto huérfano queda para limpieza (follow-up), nunca un documento sin objeto.

### D4 — RPC atómica
`fn_emit_report(p_user_id,p_diagnostic_id,p_document_id,p_r2_key,p_sha256,p_size_bytes,p_folio,p_idempotency_key,p_request_hash)` `SECURITY DEFINER service_role`-only, `search_path=public,pg_temp`, REVOKE public/anon/authenticated:
- valida rol coordinador, tenant/membresía, `estado='activo'`, matriz 10/10, R5 cerrada, folio `=diagnostics.folio||'-R1'`;
- INSERT `documents` (idempotente por `document_id`/`EF-07.emit-report`) + `UPDATE diagnostics SET estado='reportado', reporte_document_id` + `audit_log('sign')` + `api_idempotency` en una transacción;
- responde `{diagnostic_id, documento:{document_id,folio,emitido_en}, matriz:[{orden,nombre,ok}]}`;
- errores `GATE_REPORTE_INCOMPLETO` 409 (faltantes), `GATE_FICHA` 409, `FORBIDDEN_ROLE` 403, `CONFLICT_STATE` 409, `VALIDATION_*` 422, 500 saneado.

### D5 — EF-07
`POST /functions/v1/ef-07-report/diagnostics/{diagnostic_id}/emit-report` (alias `/diagnostics/{id}/emit-report`):
- auth/claims (`verifyProfile`,`nbf`,`p_user_id` JWT), coordinador, tenant/anti-enumeración;
- valida matriz/R5 contra PostgREST service_role, genera PDF, sube R2, llama RPC, prefirma GET 900 s;
- idempotencia `EF-07.emit-report`; post-commit `report_emitted` + notificación `firma` best-effort;
- sin `R2_*`/`service_role` en cliente; errores del catálogo; NOM-151 queda como leyenda (EF-13 fase 3, `NOT_IMPLEMENTED_PHASE` 501 si se intenta firmar).

### D6 — UI M9
- `/reporte` (diagnósticos reportables por RLS) y `/reporte/:diagnosticId`: matriz 10/10 con faltantes, R5/estado, botón **Emitir reporte** solo coordinador, descarga con URL prefirmada, leyenda NOM-151, estado `reportado` read-only; sin cálculos de gate en cliente.
- Errores `GATE_REPORTE_INCOMPLETO` con lista, 403/409/422; a11y/offline; E2E.

### D7 — Pruebas
- pgTAP `170`: RPT-01 (9/10 sin cartera ⇒ 409/faltante, sin PDF), RPT-02 (10/10+R5 ⇒ documents/folio/estado/audit), RPT-03 (equipo ⇒ 403), RPT-04 (EF-13 501 fuera), `reporte_emitible`, folio único, idempotencia/replay, 42501, ACL/RLS.
- Deno: PDF válido, R2 signed PUT/GET, handler roles/tenant/matriz/errores/idempotencia.
- E2E UI RPT.

### D8 — Follow-ups
`photo_log`/M10 ampliado, sanitize inputs, notificación solo reuniones, `created_by` UPDATE, endurecimientos y `api_rate_limit` **no bloquean F1-12**; se atienden después del cierre.

## Adenda 2026-11-28 — cierres B1–B8

### D9 — Reutilización, autoridad y foto_log
- **Reusar** `fn_completeness(uuid)` / `fn_reporte_emitible(uuid)` de F1-00; **no** duplicar la matriz ni añadir columnas a la vista. `details.faltantes` se construye desde `fn_completeness` (`orden`, `nombre`, `verificado_en`, `ok`).
- **Autoridad de campos:** el cliente nunca envía folio, `r2_key`, `sha256`, `size_bytes`, estado ni `document_id` final. EF-07 (servidor) genera PDF/hash/tamaño/document_id/r2_key y llama la RPC `service_role`; la RPC **deriva/valida**: folio `= diagnostics.folio||'-R1'`, `r2_key` con prefijo `org/{org}/diag/{diag}/`, SHA-256 hexadecimal 64 y tamaño >0; rechaza discrepancias (`VALIDATION_*`/`CONFLICT_STATE`).
- **R5 cerrada:** exigir **al menos una** `logbook_entries` de clave `R5` con `estado='cerrada'`; `p7_bitacoras`/`fn_reporte_emitible` cubren las 8 claves. Faltante ⇒ `GATE_FICHA`.
- **photo_log (p10):** F1-12 incluye **captura mínima de fotos**: UI permite a coord/equipo subir 8 fotos (documento vía EF-08) asociadas a fichas V1/V2/V3, `photo_log.document_id` obligatorio; folio server-side (`trg_photo_folio`); guard de documento↔diagnóstico/tenant/`registered`; RLS insert/select por rol coord/equipo. Sin esto el 10/10 es inalcanzable. `asset_folio`/geo son opcionales.
- **Emisión única/idempotente:** si `diagnostics.estado='reportado'` y `reporte_document_id` existe, EF-07 **no genera otro PDF**: devuelve el documento/folio existente y una **nueva URL GET 900 s** (prefirmada); si el cliente pide un payload distinto ⇒ `CONFLICT_STATE`. Re-emisión/versionado queda fuera de F1-12.
- **Huérfanos R2:** si la RPC falla tras subir el PDF, el objeto queda huérfano; se registra en logs y se reconcilia con job de limpieza (follow-up). Nunca se inserta `documents` sin objeto.
- **FK/estado:** `documents.folio` unique; `diagnostics.reporte_document_id` FK a `documents` (si no existe, añadir); `estado='reportado'` y `reporte_document_id` solo por RPC; UPDATE autenticado 42501; audit `sign`+idempotencia atómicos.
- **Respuesta EF-07:** `{diagnostic_id, reporte:{document_id,folio,url_prefirmada_15min,emitido_en}, matriz:[{orden,nombre,verificado_en,ok}], faltantes?}`; en gate fallido `details.faltantes` con nombres.

### D10 — Contrato EF/R2/PDF y p10
- **Catálogo auth:** añadir `EF-07.emit-report` con ruta `/diagnostics/{id}/emit-report` (alias permitido); la ruta `ef-07-report/diagnostics/{id}/emit-report` es la implementación. Catálogo y guard deben coincidir.
- **R2 helpers:** añadir `putObject` (PUT firmado con `signAwsV4Headers`, `Content-Type`, Content-Length; rechaza >25 MB) y `presignGetObject` (SigV4 query GET, TTL 900 s) en `_shared/r2.ts`. Bucket `R2_BUCKET_REPORTS` (default `hidria-reports`); key `org/{org}/diag/{diag}/{document_id}.pdf`; nunca se devuelve bucket/key.
- **PDF mínimo:** `%PDF-1.4`, una página A4, fuente Helvetica/WinAnsi (acentos con escape), secciones: portada (folio, diagnóstico, empresa, periodo), matriz 10/10 (orden/nombre/ok), resumen (CAT, IIH, BHE+brecha, custodia/lab, IVOH/semáforo, bitácoras, alternativas), leyenda «referencia NOM-151 en proceso», fecha de emisión. Texto envuelto a 90 columnas; si excede una página, segunda página de continuación. Hash SHA-256 de los bytes.
- **Fase/estado:** EF-07 exige `fase_actual=6` y `estado='activo'` (RPT-01 en fase 6); si ya `reportado`, modo lectura/idempotente.
- **Precedencia de errores:** 401 → 403 (rol/tenant) → `CONFLICT_STATE` (estado/fase) → `GATE_REPORTE_INCOMPLETO` (faltantes) → `GATE_FICHA` (R5) → `VALIDATION_*`/500.
- **Notificaciones:** post-commit `report_emitted` al topic del diagnóstico y notificación best-effort a miembros de la organización (contraparte); un fallo no revierte la emisión.
- **p10:** la captura mínima de `photo_log` forma parte de F1-12 (UI y guard DB); la tarea DB incluye RLS/guard de documento↔diagnóstico/tenant/`registered`, y la UI permite subir/asociar 8 fotos a fichas V1/V2/V3. Sin esto, `reporte_emitible` sigue siendo exigible y los tests usan fixtures completos.
- **R5:** al menos una `logbook_entries` `clave='R5'` cerrada; `p7_bitacoras`/`fn_reporte_emitible` cubren las 8 claves.

### D11 — Respuesta y re-prefirmado
- Respuesta de emisión: `{diagnostic_id, reporte:{document_id,folio,url_prefirmada_15min,emitido_en}, matriz:[{orden,nombre,verificado_en,ok}], faltantes?}` (compatible docs/04). `url_prefirmada_15min` es GET 900 s.
- `GET /functions/v1/ef-07-report/diagnostics/{diagnostic_id}/report`: solo coordinador, tenant/anti-enumeración; si `estado='reportado'` devuelve metadatos (`documents` folio/sha/size/created_at) + **URL GET fresca 900 s**; si no, `CONFLICT_STATE`. No genera PDF ni reemite.
- `details.faltantes` = array de strings con `nombre` de `fn_completeness` fallidos; se incluye también `GATE_FICHA` si falta R5.
- Catálogo auth: `EF-07.emit-report` y `EF-07.report` (GET) con coordinador; el guard reconoce ambas rutas. NOM-151 sigue fuera (leyenda/501).

## Evidencia
`docs/01` §4.2/§4.9, `docs/04` EF-07/TD-4, `docs/05` RPT-01…04, `docs/02` tablas/vistas, `main@bf6fe6f`.
