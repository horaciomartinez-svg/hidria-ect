# F3-02 — Implementación: EF-13 firma NOM-151 bajo feature flag

**Base:** `main@8eaf932`; rama `feat/F3-02-nom151`. **BD=55** (`20261205040000`); `docs/02` intacto.

## 1. Base de datos (migración 55)

- `signatures` + `constancia_r2_key`, `constancia_sha256`, `stamped_at`, `timestamp_token`, `nom151_version`; índice único parcial por documento con folio.
- **`fn_register_nom151`** service_role: valida documento reporte/tenant, inserta firma con constancia, actualiza `documents.folio_nom151`, `audit_log('sign')` e idempotencia `EF-13`; replay y segunda constancia 409.
- RLS de `signatures` existente (membresía de diagnóstico) para lectura.

## 2. EF-13

- **Flag `NOM151_ENABLED`** (default `false`): responde `503 FEATURE_DISABLED` sin R2/PSC/BD.
- Encendido: JWT/perfil/rol coordinador, descarga R2 y **verifica SHA-256 real**, PSC:
  - `mock` determinista (tests/sandbox) sin red;
  - `psc` HTTPS con `PSC_ALLOWED_HOSTS` + `PSC_BASE_URL` (SSRF) y RFC3161/constancia.
- Constancia XML a `org/{org}/diag/{diag}/nom151/{document_id}.xml`; hash SHA-256; RPC atómica; idempotencia.
- Sin PII/keys al cliente.

## 3. UI M9

- `/reporte/:id`: estado **«Firma NOM-151 pendiente de activación institucional»** o constancia emitida (folio, sellado, proveedor, SHA-256); acción solo con reporte emitido y online; bloqueo offline.

## 4. Pruebas

| Suite | Resultado |
|---|---|
| Deno | **336/336** (11 EF-13: flag off sin BD, provider server-side, hash, rol, SSRF/302, idempotencia atómica, release, compensación R2) |
| pgTAP | **30 archivos / 896 aserciones**; `260` **14/14** (RPC, constancia, audit, replay, RLS) |
| Vitest | 28/28 |
| Playwright | `reporte` 9/9 (flag off/on, offline) |
| Lint/typecheck/build | 0 |

## 5. Pendientes

- PSC real/sandbox institucional y E2/E4; token RFC3161/ASN.1 completo en proveedor real; UI M3 puede añadirse con documento de checklist cuando exista vínculo directo.
- Aplicar migración BD=55 en staging tras el merge.
