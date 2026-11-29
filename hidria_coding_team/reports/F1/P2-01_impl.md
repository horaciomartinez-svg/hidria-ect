# P2-01 — Implementación (JWKS, cabeceras EF, R2/PDF)

**Base:** `main@053a1c5` (BD=50). **Rama:** `feat/P2-01-hardening`. Sin secretos.

## A — JWKS / auth (`_shared/auth.ts`)

- Límite **64 KiB** antes de parsear: `Content-Length` y lectura por stream con corte; `content-type` JSON obligatorio; `kid`/`n`/`e`/número de claves acotados.
- Reloj inyectable (`now`), TTL con `lastSeen` monótono, `cache` acotada (32), single-flight y **negative cache 30 s con backoff** (máx. 5 min).
- `expectedOrigin` se compara por origen exacto (runtime lo pasa), HTTPS, sin userinfo, sin IP literal/privada, puerto 443, `redirect:"error"`, timeout 5 s; fail-closed 401.
- `authenticate`: `clockSkewSeconds` 0–120 y `maxTokenAgeSeconds` (≤24 h) validados; `iat` futuro/viejo rechazado; `exp/nbf` con reloj inyectable.
- Tests: `auth_jwks_test` 12 (incluye cap/chunked, reloj/skew/iat, negative cache).

## B — Cabeceras de seguridad

- `_shared/cors.ts`: `buildSecurityHeaders` (no-store, nosniff, no-referrer, permissions-policy, CSP, CORP, x-frame, HSTS solo HTTPS) combinado en `buildCorsHeaders`/preflight y `Vary: Origin` también en denegados.
- `advance_phase`/`reprogram_milestone` usan el helper central (antes CORS local).
- Tests: `security_headers_test` (5).

## C — R2 / PDF

- `_shared/r2.ts`: `deleteObject` SigV4, 2xx/404 idempotente, timeout 5 s, clave validada, error saneado; solo server-side.
- `report_handler`: compensación **solo pre-commit** si falla HEAD/rehash/RPC; `isDocumentReferenced` (documents/report_emissions) evita borrar objetos registrados; log `report_orphan` con hash de key; nunca tras commit.
- `db.ts`: `isDocumentReferenced`.
- `report_pdf.ts`: `buildReportLines` exportado; resumen con contadores reales; tests de contadores/ceros.
- Tests: `r2_delete_test` (4), `report_handler_test` +2, `report_pdf_test` +2.

## Verificación local

- `deno test supabase/functions` → **306 passed, 0 failed**.
- `deno lint`/`deno fmt --check`/`deno check` verdes.
- Sin migraciones; `docs/02` intacto; sin secretos en código/tests (credenciales sintéticas).

## Correcciones tras veto (#106)

- `deleteObject`: `scope` org/diag **obligatorio** en la firma, layout `org/{org}/diag/{diag}/{uuid}.ext` y allowlist de bucket; key ajena ⇒ error sin red. No se invoca desde EF-07.
- `isDocumentReferenced`: añade `logbook_evidence`, `photo_log` y `diagnostics.reporte_document_id`; EF-07 no borra automáticamente (B7) y los tests verifican 0 deletes.
- `expectedOrigin` obligatorio en el tipo; `iat` obligatorio para `maxTokenAge`; content-type JSON obligatorio en JWKS.
- `errorResponse` aplica las cabeceras de seguridad; `advance_phase`/`reprogram` usan el helper central.
- B8 reconciliación: `_shared/r2_reconcile.ts` + **job dry-run** `supabase/functions/scripts/r2_reconcile.ts` (input JSON, no borra) + tests; **runbook `docs/07` §5.8** (listar, exportar referencias, dry-run, revisión, audit hash, nunca registered). Cubre EF-07/EF-08/evidencias como candidatos.
- EF-08/09 no compensan (sin condición atómica); quedan cubiertos por el job/runbook B3, no por borrado automático.

## Pendiente

- PR/CI 7/7, reviews spec/seguridad/QA y squash; PR docs de perímetro (E2/api_rate_limit/WAF) separado.
