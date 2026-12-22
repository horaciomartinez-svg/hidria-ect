# HIDRIA — Plan de Migración y Despliegue

## Documento v1.1 — Ecosistema de Circularidad Tecnológica (ECT) · Metodología MD-OHI

---

# 0. Control del documento

| Campo | Valor |
|---|---|
| Documento | HIDRIA — Plan de migración y despliegue (ítem 6 del roadmap) |
| Versión | 1.1 |
| Fecha | 2026-12-22 |
| Dependencias | `Arquitectura HIDRIA-ECT con MD-OHI v2.0.md` (§9 arquitectura técnica, §10 roadmap); `02-supabase_schema_hidria_mdohi.sql`; `03-seed_catalogos.sql`; addendum de privacidad (§12 del doc `06`); `04-Contratos-API-y-Tablas-de-Decision-HIDRIA-MD-OHI.md` (EF-01…EF-13); `05-Plan-de-Pruebas-HIDRIA-MD-OHI.md` (entornos, criterios de salida, CAP); `09-Runbook-de-Operacion-HIDRIA-ECT.md` (runbook operativo de producción); `app/wrangler.jsonc` (Worker de static assets) |
| Stack | Cliente **React 18 + TS + Vite como PWA** · núcleo **Supabase** (Postgres + RLS + Edge Functions + Realtime + Auth) · perímetro **Cloudflare** (DNS, CDN, WAF, Worker de static assets, R2) |
| Audiencia | Equipo de agentes de IA / desarrollo / administración TI de la SDFI-SRHDS |
| Alcance | Entornos, secuencia de despliegue por fases del roadmap, orden y estrategia de migraciones, runbooks de despliegue, CI/CD, respaldos y DR, runbook de operación de producción, rollback, monitoreo, costos y criterios de salida |

---

## Índice del documento

- 0. Control del documento
- 1. Principios rectores
- 2. Arquitectura de entornos
- 3. Secuencia de despliegue por fases (alineada al roadmap §10)
- 4. Migraciones y seeds
- 5. Runbooks de despliegue (5.1–5.9)
- 6. Respaldo, recuperación y continuidad (6.1 Worker de static assets)
- 7. Runbook de Operación (producción piloto) — resumen; runbook completo en `docs/09`; rollback en 7.1
- 8. Checklists operativos
- 9. Monitoreo y alertas
- 10. Costos de referencia
- 11. Responsables y ventanas de despliegue

# 1. Principios rectores

1. **Migraciones forward-only e idempotentes.** El DDL (`02`) y los seeds (`03`) están escritos con `if not exists` / `drop policy if exists`: nunca se edita una migración ya aplicada; ante un error se escribe la migración correctiva siguiente. No hay migraciones destructivas en el camino al piloto.
2. **El plan de pruebas es la puerta.** Ninguna fase pasa a producción sin cumplir los criterios de salida del nivel correspondiente del doc `05` (gates metodológicos = bloqueo de release).
3. **Datos reales solo en `piloto`.** Local y staging operan con datos sintéticos; los datos del Programa heredan la clasificación `restringido_nda` (doc `06` §3).
4. **Despliegues reproducibles.** Todo lo que se ejecuta a mano una vez se convierte en script o pipeline; el estado deseado vive en el repo, no en la memoria del operador.

---

# 2. Arquitectura de entornos

| Entorno | Supabase | Cloudflare | Cliente PWA | Datos | Propósito |
|---|---|---|---|---|---|
| `local` | Supabase CLI (docker) | — (emulador R2 opcional MinIO) | `npm run dev` | Seed + fixtures sintéticos | Desarrollo, pruebas pgTAP/unitarias en cada cambio |
| `staging` | Proyecto Supabase dedicado | Cuenta CF de staging: Pages `staging.hidria`, R2 bucket `hidria-staging` | Build de rama `develop` | Dataset sintético 30 empresas / 60 diagnósticos | Contratos API, E2E, offline, rendimiento (PER) |
| `piloto` | Proyecto Supabase del Programa | Cuenta CF de la SDFI: Pages `hidria`, R2 `hidria-reports` / `hidria-docs` | Build de rama `main` | Datos reales del Programa Piloto | Aceptación con equipo SDFI/UCI (CAP-01…04) |
| `producción` (fase 4) | Mismo proyecto que piloto, escalado | Igual, con multi-equipo | Igual | Padrón estatal completo | Escalamiento estatal |

**Aislamiento entre entornos:** un proyecto Supabase por entorno (nunca compartir base entre staging y piloto); secretos distintos por entorno (§5.4); el cliente obtiene la configuración por variables de entorno en build time (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) — la clave `service_role` **jamás** se empaqueta en el cliente.

**Ramas:** `main` (producción/piloto) ← `develop` (staging) ← ramas de función. Las migraciones SQL viven en `supabase/migrations/` con prefijo de fecha; los seeds en `supabase/seed.sql` (contenido de `03`) y el addendum de privacidad como migración fechada posterior.

---

# 3. Secuencia de despliegue por fases (alineada al roadmap §10)

## Fase 0 — Fundación (previo al MVP)

| # | Actividad | Evidencia de salida |
|---|---|---|
| 0.1 | Proyecto Supabase `piloto` `zucalshlfcxejpukshxl` (us-east-1) usado como **dev/staging sintético** mientras no exista staging dedicado (ADR-004 E2) | Proyecto activo; datos solo sintéticos (`.invalid`) |
| 0.2 | Crear cuenta/zone Cloudflare de la SDFI; DNS base `hidria.[dominio]` | Zone activa |
| 0.3 | Repo con estructura: `/supabase/migrations`, `/supabase/functions`, `/app` (cliente React), `/docs` (este paquete) | Repo inicializado, CI mínima (lint + build cliente) |
| 0.4 | Aplicar migración base `02` + seeds `03` en staging | pgTAP suite base en verde |
| 0.5 | Auth hook `custom_access_token_hook` activo (claims `organization_id`, `tenant_id`, `global_role`) | JWT ES256 con claims verificado en staging |
| 0.6 | Migración de contenido: **plantillas oficiales → catálogos** (CAT A1-v1 con las 47 preguntas desde el Instructivo Anexo A; `logbook_templates` V1–R5 con agendas; rúbricas y pesos IVOH v1.0; `completeness_items`; banco de preguntas del aula administrado por `service_role`) | Seeds verificados contra documentos oficiales; acta de validación con la Coordinación |
| 0.7 | Buckets R2: `hidria-reports`, `hidria-docs` (versionado), políticas de ciclo de vida | Buckets creados, credenciales en Vault (§9) |

## Fase 1 — MVP MD-OHI (4–6 meses estimados)

| # | Actividad | Evidencia de salida |
|---|---|---|
| 1.1 | Desplegar EF del MVP: **EF-01, EF-02, EF-03, EF-04, EF-07, EF-08, EF-11** (gates de fase, bitácora, checklist, CAT, reporte, documentos R2, aula). Nota: EF-07 se despliega aquí en su versión esencial (PDF + folio `-R1` + gate 10/10) porque el piloto lo exige como criterio de salida (CAP-02); las capacidades avanzadas de M9 quedan para Fase 3 | Suites de contrato API en verde (API-00…04) |
| 1.2 | Cliente PWA: módulos M1, M2, M3, M4, M10, M11, M12 (los del prototipo ya verificado) | E2E-01…02, 05…10 en verde |
| 1.3 | Realtime: canales privados `diagnostic:{id}`, `org:{id}`, `user:{id}` (`private:true` + `setAuth`) | RT-01/02/03 en verde (staging F1-17) |
| 1.4 | Sincronización offline (Dexie + cola + LWW por campos) | OFF-01…04 en verde |
| 1.5 | Publicar PWA en Cloudflare Pages (`staging`, luego `piloto`) con HTTPS + CDN + headers de seguridad | Lighthouse PWA ≥ 90; headers verificados |
| 1.6 | Desplegar **addendum de privacidad** (buzón ARCO) y aviso de privacidad aprobado | PRIV-01…04 en verde; aviso publicado en login/perfil |

### Estado real de staging (2026-11-29) y producción (2026-12-18)

| Elemento | Estado |
|---|---|
| Repo/BD | `main` con BD=repo=**61**; 0 PRs abiertos |
| PWA | `https://hidria-staging.pages.dev` (HTTP 200, HTTPS, manifest/SW) |
| Supabase | `zucalshlfcxejpukshxl` — **PRODUCCIÓN DEL PILOTO** desde 2026-12-17 (antes dev/staging sintético); **61 migraciones**, 0 filas transaccionales |
| Edge Functions | **13 ACTIVE** (EF-01…EF-13); EF-11 v3 (`verify_jwt=true`, pendiente `BADGE_SIGNING_*`), EF-13 v6 (`verify_jwt=false`, fail-closed 503 con `NOM151_ENABLED=false`); EF-13 pendiente PSC real |
| Auth | JWT **ES256 vía JWKS**; runtimes JWKS-only en producción (seam local explícito con `SUPABASE_JWKS` estático para CI local); cache 300 s/timeout 5 s/SSRF; HMAC solo respaldo |
| R2 | `hidria-docs`/`hidria-reports` privados; solo URL prefirmada; versionado/lifecycle por confirmar P2 |
| Evidencia | F1-16 EF-08/EF-07 10/10; F1-17 RT-01/02/03; P2 run `50427084313` (EF-11/EF-13 local) |
| Gate G1 | **VERDE-OPERATIVO** con E2/E4 y Ola P2 explícitas |

## Fase 2 — Piloto con 3 industrias ancla

| # | Actividad | Evidencia de salida |
|---|---|---|
| 2.1 | EF restantes del diagnóstico técnico: **EF-05 (BHE/R3), EF-06 (IVOH), EF-09 (XLSX), EF-10 (custodia), EF-12 (reprogramación)** | BHE/IVOH/CUS suites en verde |
| 2.2 | Módulos M5 IIH, M6 BHE (importador Excel), M7 muestreo/custodia en cliente | E2E-03, 04, 11 en verde |
| 2.3 | Corté de datos reales: alta de las 3 empresas ancla y arranque de los 3 diagnósticos de 6 semanas | Tarjetas en Kanban fase 1; bitácoras foliadas |
| 2.4 | Corrección en caliente durante el piloto (regla del roadmap): defects críticos se atienden en ≤ 48 h | Log de incidentes del piloto |
| 2.5 | **Criterio de salida del piloto** (arquitectura §11): CAP-01…04 | Tres diagnósticos archivados con evidencia; sesión de aceptación firmada |

## Fase 3 — Módulos avanzados

EF-13 (firma NOM-151 vía PSC, con doble en pruebas), M8 IVOH completo con radial comparativo, M9 en su versión avanzada (Plan de Acción en Gantt integrado al reporte), M13 tableros estatales y marcos ODS/ISO **solo con datos agregados/anonimizados** (vistas filtradas; DPIA previa obligatoria, doc `06` §11.3).

## Fase 4 — Escalamiento estatal

Multi-equipo de diagnóstico (roles por cohorte), cohortes del aula, reevaluaciones anuales masivas; revisión de límites de plan Supabase y materialización de vistas si PER-02 lo exige (decisión documentada, doc `05`).

---

# 4. Orden y estrategia de migraciones

```
supabase/migrations/
├── 20261031000000_base_hidria_mdohi.sql        ← contenido de 02-supabase_schema_hidria_mdohi.sql
├── 20261031001000_seed_catalogos.sql           ← contenido de 03-seed_catalogos.sql (idempotente)
└── 20261108000000_privacy_addendum.sql         ← §12 del doc 06 (privacy_requests + secuencia + trigger)
```

- **Aplicación:** `supabase db push` (CLI) o pegado en SQL Editor para ejecución manual puntual; el pipeline aplica automáticamente en staging con cada merge a `develop` y en piloto con cada release a `main`.
- **Idempotencia:** los tres archivos pueden reaplicarse sin error en una base **donde ya fueron aplicados** (la operación `create or replace` / `if not exists` lo permite); el addendum incluye `create sequence if not exists` y `drop trigger if exists`. La aplicación **limpia desde cero** se validará en CI con pgTAP (job de Fase 1, docs/05 §7) sobre una base vacía.
- **Corrección 2026-11-08 (bug real detectado en primera aplicación):** la migración base original creaba tres funciones `language sql` (`my_diagnostic_role`, `is_diagnostic_member`, `is_logbook_entry_member`) **antes** de las tablas que referencian; PostgreSQL valida el cuerpo de las funciones SQL al crearlas (`42P01`), por lo que la migración abortaba en un proyecto limpio. Fix publicado: esas funciones se crean ahora en la sección 4b, **después** de las tablas (`supabase/migrations/20261031000000_base_hidria_mdohi.sql` y `docs/02` actualizados; mismo contenido, mismo orden de aplicación).
- **Correcciones:** nunca se edita un archivo aplicado; se agrega migración nueva (ej. la corrección del banco de preguntas `v_quiz_questions` ya incorporada en el archivo base publicado el 2026-11-08).

### Migración desde la plataforma ECT v1.0

El rediseño v2.0 sustituye los formularios genéricos F-01…F-06 por las apps MD-OHI (arquitectura §2). Estrategia: los expedientes históricos de la v1.0 se **congelan como archivos** (PDF/ZIP) y se cargan a R2 como documentos `doc_type='otro'`, `exposure_level` según su clasificación, vinculados a la empresa correspondiente; **no** se migra a tablas del modelo MD-OHI (los instrumentos no son equivalentes). La v1.0 queda en solo-lectura hasta confirmar la migración, luego se retira. Acta de cierre firmada por la Coordinación.

---

# 5. Runbooks de despliegue

## 5.1 Edge Functions

```bash
# por función, en CI con secrets del entorno
supabase functions deploy <ef-name> --project-ref <ref>
supabase secrets set R2_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... R2_SECRET=... PSC_API_KEY=... --project-ref <ref>
```

- Una función = un archivo en `supabase/functions/<nombre>/index.ts` (Deno); contratos conforme al doc `04`.
- Verificación post-despliegue: suite de contrato del doc `05` (API-00…04) contra el entorno.
- EF-13 se despliega con feature flag `NOM151_ENABLED=false` hasta la fase 3 (responde 501, comportamiento esperado RPT-04).

## 5.2 Cliente PWA (Cloudflare Pages)

> **P3 (2026-12-22):** el despliegue vigente es Cloudflare Worker con static assets; ver **§6.1**. Esta sección conserva el procedimiento histórico de Pages.

```bash
cd app
npm ci && npm run build            # dist/ con service worker + manifest
# Pages: build command "npm run build", output "dist", env vars VITE_*
```

- Dominio `hidria.[dominio]` vía Cloudflare DNS (proxy activado: CDN + WAF).
- Headers obligatorios: `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Content-Security-Policy` (allowlist: Supabase, R2, fonts), `Permissions-Policy` (sin tracking).
- Versionado del service worker: el build inyecta hash; la actualización fuerza recarga de caché del shell sin tocar la cola Dexie del usuario.

## 5.3 Configuración Cloudflare

| Componente | Configuración |
|---|---|
| DNS | `hidria.[dominio]` → Pages (proxied); `api` no expone nada (las EF van por `<ref>.supabase.co`) |
| WAF | Reglas: bloqueo de rutas inexistentes, rate limiting por IP en `/functions/v1/*` (refuerzo del 429 del doc `04` §8), geobloqueo opcional fuera de MX/US |
| R2 | Buckets `hidria-docs` (versionado, lifecycle a archive 90 días) y `hidria-reports`; CORS: solo origen del PWA, métodos `PUT/GET` prefirmados; **sin dominio público de bucket** (acceso solo por URL prefirmada) |
| Pages | Build de `main` (piloto) y `develop` (staging); preview por rama |

## 5.4 Secretos y claves (doc `06` §8)

| Secreto | Dónde vive | Rotación |
|---|---|---|
| `service_role` key | Supabase Vault / CI secrets; solo server-side (EF y pipelines) | Trimestral y por incidente |
| Claves R2 | `supabase secrets` (las consumen EF-07/EF-08) | Trimestral |
| JWT secret / Auth | Administración Supabase | Por incidente |
| Claves PSC (fase 3) | Vault | Anual o por contrato |
| Anon key | Embebida en el cliente (pública por diseño; la seguridad es RLS) | — |

## 5.5 CI/CD

| Disparador | Pipeline | Puertas |
|---|---|---|
| Push a rama | Lint + build cliente + pgTAP en local CLI | Fallo = bloquea merge |
| Merge a `develop` | Migraciones en staging + deploy EF + build Pages staging + contratos API + unitarias | Verde → disponible en staging |
| Nightly | E2E completo (Playwright) contra staging | Reporte en repo |
| Release a `main` (tag `vX.Y.Z`) | Mismas etapas contra piloto + tag de migración aplicada + backup previo (§7.1) | Verde + checklist §8 → disponible para el equipo |
| Semanal | k6 (PER) en staging | Regresión > 20 % abre incidente |

---


## 5.6 Activación del perímetro (staging/piloto)

Parametrizado por entorno (`ENV=staging|piloto`); **sin `CLOUDFLARE_ZONE` no se activan DNS/WAF/headers** y se opera en `*.pages.dev`.

1. Variables (sin valores en repo): `${SUPABASE_PROJECT_REF_${ENV}}`, `${PAGES_PROJECT}`, `${PAGES_HOST}`, `${R2_ACCOUNT_ID}`, `${R2_BUCKET_*}`; secretos en Supabase secrets/Vault o CI secrets.
2. Supabase: migraciones **55 forward-only**, seeds sintéticos (staging) o autorizados (piloto solo tras E2+E4), auth hook/JWKS y 11 EF; smoke de EF-08/EF-07.
3. R2: buckets privados por entorno, CORS solo origen PWA, versionado/lifecycle; sin dominio público.
4. Cloudflare (cuando exista zone): Pages proxied, WAF managed en modo `log` → `block`, reglas de rutas sensibles y rate limit per-IP **solo** si `API_HOST` está proxied; Transform Rule HSTS/CSP/Referrer/Permissions.
5. Verificación: `curl -I` de headers, preflight CORS, 401 sin token, EF-08 presign/PUT/register, EF-07 `-R1`; rollback por regla y redeploy de versión previa.
6. **E2/E4:** sin proyecto dedicado ni acta, staging sigue siendo sintético y el piloto no se habilita.

## 5.7 `api_rate_limit` (100 req/min por usuario)

- Contrato: **100 req/min por usuario autenticado** (ADR-006; `docs/04` §8). `docs/05` API-04 se alinea a 100.
- Diseño: middleware en `_shared` con tabla/RPC de contadores por `user_id` y ventana de 60 s; respuesta 429 `RATE_LIMIT` con `Retry-After`; feature flag para activarlo cuando exista el entorno dedicado; pruebas Deno/pgTAP.
- WAF per-IP **no sustituye** el límite por usuario y no cubre el tráfico directo a `<ref>.supabase.co`; solo es refuerzo del host proxied.
- Rate limit per-IP solo confía en header de proxy si el peer está en `TRUSTED_PROXIES`; nunca `X-Forwarded-For`/`CF-Connecting-IP` crudo; retención/redacción de IP.

## 5.8 Reconciliación de objetos R2 huérfanos (P2-01/B3)

Job **dry-run** (no borra) y runbook operativo; nunca toca objetos `registered`/referenciados.

1. Listar objetos del bucket (R2/S3 API, credenciales solo server-side):
   `aws s3api list-objects-v2 --bucket hidria-reports --prefix "org/" --output json` (y `hidria-docs`).
2. Exportar referencias vivas: `documents.r2_key`, `report_emissions.document_id`, `logbook_evidence.document_id`, `photo_log.document_id`, `diagnostics.reporte_document_id` (service_role).
3. Transformar a `{objects:[{key,lastModified,sizeBytes}],referencedKeys:[...]}` y ejecutar:
   `deno run --allow-env supabase/functions/scripts/r2_reconcile.ts < input.json`
4. Revisar `candidates` (solo layout `org/{org}/diag/{diag}/{uuid}.ext`, >24 h y sin referencias). El job **no borra**.
5. Borrado operativo **solo** tras revisión humana y auditoría `r2_delete` con hash de key; nunca de objetos referenciados. Repetir dry-run tras la limpieza.
6. EF-08/evidencias: mismo criterio; si una operación falla tras el `PUT`, no se compensa automáticamente (B7) y el objeto queda como candidato para este job.


## 5.9 Declaración de producción del piloto (P0 — 2026-12-17)

### 5.9.1 Declaración

| Campo | Valor |
|---|---|
| Fecha de declaración | **2026-12-17** |
| Proyecto Supabase | **`zucalshlfcxejpukshxl`** (us-east-1, PostgreSQL 17) |
| Estado declarado | **PRODUCCIÓN DEL PILOTO** |
| Línea base vigente | **Migración 61** (`20261217000000_p1_responsable_rol_check.sql`); BD=repo=61 (m60 conservada como histórica) |
| Filas transaccionales | **0** (auth.users, diagnostics, documents, IVOH, aceptación, emisiones, muestras, laboratorio, auditoría) |
| Catálogos | IVOH 44/6, aceptación 13, límites 20, CAT 47, aula 8, quiz 14 |
| RLS | **58/58 tablas públicas** con RLS; 135 políticas |
| R2 | `hidria-docs` = 0 objetos; `hidria-reports` = 0 objetos |
| NOM-151 | `NOM151_ENABLED=false`; EF-13 desplegada y fail-closed (503) hasta PSC real |
| Edge Functions | **13 activas**; EF-11 v3 (Aula/OB3, `verify_jwt=true`), EF-13 v6 (NOM-151, `verify_jwt=false`); pendientes de secretos `BADGE_SIGNING_*` y PSC |
| Evidencia | `hidria_coding_team/reports/P0_verificacion_produccion.md`; `P1_restauracion_supabase_local.md`; `P2_despliegue_ef11_ef13.md` |

El proyecto `zucalshlfcxejpukshxl` **deja de usarse como dev/staging sintético** y queda declarado como **producción del piloto**. El proyecto fue encontrado `INACTIVE` al inicio de la verificación y se restauró operativamente a `ACTIVE_HEALTHY` para poder verificar y respaldar; no se cargaron datos ni se aplicaron migraciones.

**Regla de gobierno (obligatoria):**

> «el proyecto remoto es solo producción; desarrollo y pruebas en Supabase local de CI; ningún dato sintético se carga en el remoto; toda migración estructural posterior al inicio del piloto requiere autorización explícita del Product Owner».

No hay proyecto E2/staging dedicado: las pruebas de desarrollo se ejecutan en Supabase local del CI (con fixtures sintéticos) y el remoto se reserva para datos del piloto. Cualquier prueba manual contra el remoto debe ser de solo lectura y coordinada con la Coordinación.

### 5.9.2 Snapshot, rollback y restauración

| Dato | Valor |
|---|---|
| Snapshot vigente | `C:\Proyectos\hidria_backups\snapshot_produccion_base_m61_20261217.sql` |
| Manifiesto | `C:\Proyectos\hidria_backups\snapshot_produccion_base_m61_20261217.manifest.json` |
| Tamaño | **676,256 bytes** |
| SHA-256 | **`8290b1523b206f2c5d5cad84d8df2f67508b99cbee9a5e598fddbaaaa34bf2b2`** |
| Contenido | 61 migraciones (DDL) + 16 tablas de catálogo (datos); 58 tablas públicas; `auth.users=0`; incluye `action_plan_items_responsable_rol_check` (m61) |
| Fuera de Git | Sí; no debe versionarse. Copia reproducible como asset del release `snapshot-m61-20261217` (fuera del árbol Git) |
| Histórico m60 | `snapshot_produccion_base_m60_20261217.sql` · 675,290 bytes · SHA-256 `ff39f1971c9bb4504a72fd29843b5c73f54c5032365ec557f0308de542553c15` (P0; no usar como rollback vigente) |

**Método:** snapshot lógico: DDL idempotente de las 61 migraciones versionadas + datos de las tablas públicas extraídos del remoto por Management API SQL. **Limitación:** la red del host de ejecución bloquea 5432/6543, por lo que no se usó `pg_dump` nativo; los esquemas de plataforma (`auth`, `storage`, `realtime`, extensiones) los provee Supabase y no se incluyen en el archivo.

**Prueba de restauración oficial (2026-12-17, P1):** workflow `P1 Restore (Supabase local oficial)` (run `50144116626`, Ubuntu 24.04, Supabase CLI 3.0.0): `supabase start` → `supabase db reset` (61 migraciones) → base pública limpia → snapshot m61 → 0 errores. Resultado: 58 tablas, 58 RLS, 61 migraciones, catálogos 44/6/13/20/47/8/14, 0 filas transaccionales, `action_plan_items_responsable_rol_check=1`. Se validó la plataforma: Auth signup + login con `custom_access_token_hook` (claims `organization_id`/`tenant_id`/`global_role`), PostgREST con RLS por tenant (A ve solo A; B ve solo B), Storage privado con presign de lectura de un objeto sintético, y suscripción a canal Realtime privado `user:{id}`. Limpieza: `auth.users=0`, `organizations=0`, `profiles=0`, objeto/bucket eliminados. Evidencia: `hidria_coding_team/reports/P1_restauracion_supabase_local.md`.

**Procedimiento de rollback (resumen):** (1) declarar incidente y ventana; (2) detener escrituras del piloto; (3) restaurar el snapshot en un proyecto/base limpia con los esquemas de plataforma (o PITR si está contratado); (4) verificar conteos, RLS, catálogos y 0 filas no esperadas; (5) re-apuntar configuración si cambia el proyecto; (6) registrar decisión. El snapshot es el punto de rollback de la línea base m60; no sustituye los backups automáticos/PITR de Supabase.

### 5.9.3 Runbooks: activación futura de NOM-151 y rotación de claves

#### 5.9.3.1 Activación futura de NOM-151 (checklist; NO ejecutada en P2)

**Estado:** EF-13 está desplegada y activa técnicamente, pero funcionalmente **apagada** por `NOM151_ENABLED=false`; responde **503 FEATURE_DISABLED** antes de auth/BD/R2/PSC (contrato F3-02). No se ejecutó ninguna activación.

**Checklist de activación (solo con autorización escrita del Product Owner):**

1. **Contrato PSC real:** proveedor de certificación NOM-151 contratado y contrato/credenciales de firma de tiempo disponibles; definir `PSC_PROVIDER` real, endpoint `PSC_BASE_URL` y allowlist `PSC_ALLOWED_HOSTS`.
2. **Credenciales como secretos:** cargar en Supabase (`supabase secrets set`) solo los nombres acordados (`PSC_API_KEY`, `PSC_BASE_URL`, `PSC_ALLOWED_HOSTS`, `PSC_PROVIDER`); nunca en Git, PWA, capturas ni reportes. `NOM151_ALLOW_MOCK` **no existe y no debe añadirse** en producción.
3. **Allowlist y contrato:** revisar `PSC_ALLOWED_HOSTS` y el contrato de respuesta (`constancia_valid`, `folio`, `stamped_at`, `token`, `constancia_xml`); confirmar que EF-13 solo firma reportes emitidos por coordinador y que el hash de constancia se persiste.
4. **Flag:** cambiar `NOM151_ENABLED=true` únicamente tras completar 1–3; el cambio de secreto aplica sin redeploy según Supabase, pero se verifica con una sonda autenticada.
5. **Constancia de prueba validada:** en la ventana autorizada, firmar un reporte de prueba permitido, verificar 200, constancia R2, `signatures`, `folio_nom151` y auditoría; revisar que no haya PII en firmante/token; ejecutar replay idempotente. Si falla, volver a `false` y documentar.

**Prohibiciones:** no activar con `NOM151_ALLOW_MOCK=true` en remoto; no crear datos sintéticos; no rotar claves de PSC sin el procedimiento §5.9.3.2; no iniciar PSC/WAF sin instrucción del PO.

#### 5.9.3.2 Rotación de claves (runbook; NO ejecutada en P0)

No se rotó ninguna clave en P0. La rotación se ejecuta al arranque del piloto **solo con autorización explícita del Product Owner** y ventana coordinada.

**Condiciones previas:** autorización escrita del PO; snapshot reciente verificado; ventana de mantenimiento; responsable de comunicaciones; acceso a Supabase, Cloudflare Pages y secretos de GitHub; plan de reversa.

**A. `anon key` (clave pública embebida en la PWA):**

1. Confirmar que el snapshot y el backup del proyecto están disponibles; anunciar ventana.
2. Rotar la clave/JWT en la consola oficial de Supabase (Project Settings → API/JWT) o por el procedimiento administrativo vigente. En este proyecto las claves son JWT legacy: rotar el JWT secret invalida `anon` y `service_role` y todas las sesiones; coordinar con el piloto.
3. Actualizar `VITE_SUPABASE_ANON_KEY` en el entorno de build de Cloudflare Pages y `SUPABASE_ANON_KEY` en GitHub Actions/secretos de CI; actualizar `.env` local (nunca en Git).
4. Redesplegar la PWA (Pages) y verificar login, RLS, CORS, Service Worker y que el rol empresa no vea catálogos restringidos.
5. Confirmar el alta de un usuario de prueba controlado o el flujo de login institucional; no cargar datos sintéticos al remoto.

**B. `service_role` key (solo servidor):**

1. Confirmar autorización del PO y ventana; respaldar/verificar snapshot.
2. Rotar la clave en Supabase; actualizar secretos de Supabase Edge Functions, CI y cualquier operador autorizado. **Nunca** exponerla en la PWA ni en logs.
3. Redesplegar las Edge Functions y verificar EF-01/EF-06/EF-07/EF-08/EF-12 con llamadas autenticadas; confirmar 401 sin token y 403 por rol.
4. Verificar que `service_role` no aparezca en el bundle de la PWA (`grep` sobre `dist/` y guardas de CI) y que el remoto siga con 0 filas no esperadas.
5. Revocar la clave anterior, monitorear logs y cerrar el registro de rotación.

**C. Registro de cierre:** fecha/hora, responsable, alcance (anon/service_role/JWT), sistemas actualizados, verificaciones y rollback. No guardar valores de claves en este documento.

### 5.9.4 Higiene de secretos e inventario

- `.env` no está trackeado; `.env.example` contiene placeholders; el escaneo de patrones de secreto en archivos trackeados dio **0 coincidencias**; `docs/02` conserva SHA-256 `2A7B6F8888040990B109F580F6BE50F7F03BF7D9FF7B2299D7BD50BC85442CB5`.
- **Variables locales/CI (17, nombres):** `GITHUB_TOKEN`, `GITHUB_REPO`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_JWT_SECRET`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_DOCS`, `R2_BUCKET_REPORTS`, `NOM151_ENABLED`.
- **Secretos remotos Supabase (14, nombres):** `HIDRIA_JWT_SECRET`, `NOM151_ENABLED`, `R2_ACCESS_KEY_ID`, `R2_ACCOUNT_ID`, `R2_BUCKET_DOCS`, `R2_BUCKET_REPORTS`, `R2_SECRET_ACCESS_KEY`, `SUPABASE_ANON_KEY`, `SUPABASE_DB_URL`, `SUPABASE_JWKS`, `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_SECRET_KEYS`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`.
- **Secretos remotos pendientes (no añadidos en P2):** EF-11 `BADGE_SIGNING_PRIVATE_KEY`, `BADGE_SIGNING_PUBLIC_KEY` (opcionales `BADGE_SIGNING_KID`, `BADGE_ISSUER`); EF-13 `PSC_PROVIDER`, `PSC_BASE_URL`, `PSC_ALLOWED_HOSTS`, `PSC_API_KEY` (solo para activación futura). `NOM151_ALLOW_MOCK` no existe ni debe añadirse.
- Los valores viven en `.env` local/CI y en el gestor de secretos; no se versionan ni se imprimen. Los fixtures sintéticos de CI están excluidos de la guarda de secretos.

### 5.9.5 Decisión de plan gratuito y continuidad

**Decisión del Product Owner (2026-12-17):** el proyecto `zucalshlfcxejpukshxl` permanece en el **plan gratuito de Supabase** como producción del piloto. Se acepta el riesgo de **pausa por inactividad** del proyecto.

**Mitigación acordada:**

1. **Actividad programada semanal** en el proyecto (consulta/health autenticada o tarea supervisada de bajo impacto) para evitar la pausa por inactividad; no se cargan datos sintéticos ni se modifica el esquema.
2. **Monitoreo del estado del proyecto** y alerta al equipo UCI/Coordinación; el estado se consulta por Management API. La restauración del proyecto ya fue probada en P0 (proyecto `INACTIVE` → `ACTIVE_HEALTHY`).
3. **Revisión de plan como hito previo a escalar el piloto**: antes de ampliar el número de empresas o el padrón estatal, el PO revisa el plan contratado, backups/PITR, límites de conexión y la necesidad de un proyecto/staging dedicado.

**Referencia:** acta de decisión del Product Owner; ver también `hidria_coding_team/reports/P0_verificacion_produccion.md` (restauración) y `P1_restauracion_supabase_local.md` (restauración oficial).

### 5.9.6 Estado de despliegue EF-11/EF-13 (P2 — 2026-12-18)

- **13/13 Edge Functions desplegadas.** EF-11 `ef-11-aula` **v3** y EF-13 `ef-13-nom151` **v6**, desplegadas desde `feat/P2-ef11-ef13`; EF-13 con `verify_jwt=false` para que el fail-closed 503 ocurra antes de auth; el resto de EF mantienen `verify_jwt=true` (EF-01/EF-02/EF-03/EF-04/EF-05/EF-06/EF-07/EF-08/EF-09/EF-10/EF-12).
- **Sondas remotas (sin JWT, 2026-12-18):** `GET /functions/v1/ef-11-aula` → **401** `UNAUTHORIZED_NO_AUTH_HEADER`; `POST /functions/v1/ef-13-nom151/reports/{uuid}/sign-nom151` → **503** `FEATURE_DISABLED` (la ruta base `GET /functions/v1/ef-13-nom151` responde 404 de router, no es la sonda de contrato); `GET /functions/v1/ef-01-advance-phase` → **401**. Ninguna escribió datos.
- **Flag remoto:** `NOM151_ENABLED=false` verificado por digest SHA-256; `NOM151_ALLOW_MOCK` ausente. No se añadieron secretos.
- **Secretos faltantes para EF-11 (pendientes de autorización del PO):** `BADGE_SIGNING_PRIVATE_KEY`, `BADGE_SIGNING_PUBLIC_KEY`; opcionales `BADGE_SIGNING_KID` (default `k1`) y `BADGE_ISSUER` (default `https://hidria-staging.pages.dev`). Sin esas claves EF-11 autentica pero no puede firmar OB3; no se inventaron valores.
- **Secretos faltantes para activación EF-13:** `PSC_PROVIDER`, `PSC_BASE_URL`, `PSC_ALLOWED_HOSTS`, `PSC_API_KEY` (ver §5.9.3.1); `NOM151_ALLOW_MOCK` no se añade.
- **Validación local oficial:** run `50427084313` (workflow `P2 EF-11/EF-13`) en Supabase local: EF-11 examen 10 preguntas, calificación 100, OB3 ES256 verificada contra JWKS, una sola emisión; EF-13 503 con flag off y mock local con constancia, replay idempotente, compensación ok:false y sin PII; limpieza de fixtures (0 organizaciones/perfiles/documentos/firmas/intentos/insignias/sesiones; `audit_log` local inmutable y stack efímero destruido). El flag local se apagó al terminar; el remoto no se tocó.
- **Evidencia:** `hidria_coding_team/reports/P2_despliegue_ef11_ef13.md`; reporte de cierre `coding_team_report40.md`.

## Estado de migraciones (F3-03)

- **BD=repo=61**; migraciones 57 (U1 banco IVOH), 58 (U2 EF-06 v2/gate R4), 59 (U3 candado checks R4), 60 (U4 aceptación TdR/ficha de acción/fuentes) y 61 (P1 restricción responsable_rol) forward-only; `docs/02` intacto.

---

# 6. Respaldo, recuperación y continuidad

| Elemento | Estrategia | RPO | RTO |
|---|---|---|---|
| Postgres (piloto) | Backups diarios automáticos de Supabase + **PITR** (point-in-time recovery, retención recomendada 7 días mínimo, 14 en fase 4) | ≤ 24 h (PITR: minutos) | ≤ 24 h |
| R2 (documentos) | Versionado de objetos + replicación a bucket secundario (o `s3 sync` programado a proveedor alterno) | ≤ 24 h | ≤ 48 h |
| Configuración | Repo como fuente de verdad + export de definiciones | — | ≤ 4 h |
| Ejercicios | **Simulacro de restauración trimestral** (cargar backup en proyecto efímero y correr pgTAP + 3 E2E críticos) | — | Constancia archivada |

Escenario pérdida de región Supabase: recrear proyecto en región alterna, restaurar backup + replicar R2, actualizar `VITE_SUPABASE_URL` y redesplegar Pages (dominio propio del cliente facilita el cambio sin tocar DNS de usuarios si se usa dominio propio para API vía gateway; en MVP basta con re-apuntar el proyecto).

### 6.1 Despliegue de la PWA en Cloudflare Worker con static assets (P3 — 2026-12-22)

**Desviación aprobada.** El despliegue de producción de la PWA deja de ser Cloudflare Pages clásico y pasa a un **Worker Git-connected de solo assets** llamado `hidria-ect`. Motivo: Cloudflare retiró el flujo Git clásico de Pages; la PWA es 100 % estática (build Vite + service worker + manifest) y un Worker de solo assets es funcionalmente equivalente. Decisión del Product Owner registrada el **2026-12-22**. El plan original de Pages (§5.2) queda como antecedente histórico; este apartado es el procedimiento vigente.

**Configuración en el repositorio.** `app/wrangler.jsonc` (sin campo `main`, para Worker de solo assets):

```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "hidria-ect",
  "compatibility_date": "2026-12-20",
  "assets": {
    "directory": "./dist",
    "not_found_handling": "single-page-application"
  }
}
```

- `name` idéntico al Worker creado por el PO en el dashboard: `hidria-ect`.
- `assets.directory` relativo a `app/`: `./dist` (salida de `npm run build`).
- `not_found_handling: single-page-application` es obligatorio para que las rutas profundas de React Router (p. ej. `/ivoh`) no devuelvan 404 al recargar.
- `"main"` ausente: Worker de solo assets, sin script.
- No hay `wrangler.toml`/`wrangler.json` en la raíz ni en `app/` que compitan; `.wrangler/` está ignorado por Git y `app/wrangler.jsonc` no está excluido.

**Valores que configura el Product Owner en el dashboard de Cloudflare (solo nombres; los valores se capturan en el dashboard):**

| Campo | Valor |
|---|---|
| Worker Git-connected | `hidria-ect` |
| Deploy command | `cd app && npx wrangler deploy` |
| Build command | `npm run build` (desde la raíz del repo; orquesta el workspace y genera `app/dist`) |
| Build variable | `VITE_SUPABASE_URL` |
| Build variable | `VITE_SUPABASE_ANON_KEY` |
| Archivo de configuración | `app/wrangler.jsonc` (versionado) |

Los valores de `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` los carga el PO como build variables del dashboard; **no se versionan en Git**. No se requieren secretos de Worker para este despliegue estático.

**Checklist de verificación post-deploy:**

1. La URL temporal del Worker (`*.workers.dev` u otra asignada por Cloudflare) responde **200** y sirve `index.html`.
2. **Ruta profunda `/ivoh`** (recarga directa) responde **200** con el shell de la SPA, no 404; idem para otras rutas de React Router.
3. **Service worker servido:** `GET /sw.js` responde **200** con JavaScript; el registro de PWA no falla en consola.
4. **La app carga y redirige a login** con las build variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`; no aparecen errores de configuración de Supabase en consola.
5. `manifest.webmanifest` y los assets de `app/dist` se sirven correctamente; no hay rutas de API confundidas con fallback SPA.

**Evidencia local P3:** `app/wrangler.jsonc` válido (JSON parse OK); `npm run build` en la raíz success y `app/dist` con `index.html`, `sw.js`, `manifest.webmanifest`, `offline.html`; `cd app && npx wrangler deploy --dry-run` success (Wrangler 4.162.0: leyó 16 archivos de assets; sin bindings; salida `--dry-run: exiting now`). Ver `coding_team_report41.md`.

---

# 7. Runbook de Operación (producción piloto)

> **Runbook completo:** [`docs/09-Runbook-de-Operacion-HIDRIA-ECT.md`](./09-Runbook-de-Operacion-HIDRIA-ECT.md). Esta sección es el **resumen de una página** y el punto de entrada desde el plan; el procedimiento operativo detallado, ejecutable paso a paso, se mantiene en `docs/09`. El rollback se conserva en **§7.1**.

**Decisión editorial R1 (2026-12-22):** el runbook operativo se separó a `docs/09` porque reúne diez procedimientos con comandos, checklists y rutas de dashboard; mantenerlo dentro de este plan (que ya documenta fases, migraciones, respaldo y rollback) dificultaría su mantenimiento y lectura. Este plan conserva el resumen y la navegación.

**Resumen operativo:**

- **Arquitectura:** navegador → Cloudflare (DNS + WAF + CDN) → Worker `hidria-ect` (static assets de `app/dist` desde Git) → Supabase `zucalshlfcxejpukshxl` (Auth/Postgres/Storage/EF). Producción en **`https://app.hidriaect.com`**; respaldo **`https://hidria-ect.horacio-martinez.workers.dev`**; el apex `hidriaect.com` queda reservado para la página institucional y **no** se conecta al Worker.
- **Despliegue:** build variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (públicas/anon; **jamás** `service_role`); Build command `npm run build`; Deploy command `cd app && npx wrangler deploy` desde la raíz del monorepo; `app/wrangler.jsonc` con `not_found_handling: single-page-application`.
- **Post-deploy:** `/` 200; `/ivoh` 200 (fallback SPA); `/sw.js` 200 `text/javascript`; login real redirige al panel; consola sin errores de Supabase.
- **Dominio/SSL:** Workers & Pages → `hidria-ect` → Domains → Add Domain → `app`; SSL/TLS **Full (strict)**; Edge Certificates; nunca conectar el apex.
- **Perímetro:** Bot Fight Mode ON; regla custom `HIDRIA - Bloqueo probes y rutas administrativas` (Block; probes y `TRACE`); rate limit `HIDRIA - Rate limit general app` (100 req/10 s, Block 10 s). El campo Host no existe en rate limiting; usar expression builder visual. Verificar `/.env` y `/wp-login.php` → 403 y eventos en Security → Analytics.
- **Supabase:** `custom_access_token_hook` **ENABLED** apuntando a `public.custom_access_token_hook`; no desactivar (sin él el login falla por claims). Site URL `https://app.hidriaect.com`; redirects del dominio y de workers.dev. Alta operativa por invitación; bootstrap del primer administrador y SQL de `organizations`/`profiles` en `docs/09` §6.3. Rate limits de Auth por defecto.
- **Respaldo:** línea base **m61**; snapshot `C:\Proyectos\hidria_backups\snapshot_produccion_base_m61_20261217.sql` (676,256 bytes; SHA-256 `8290b1523b206f2c5d5cad84d8df2f67508b99cbee9a5e598fddbaaaa34bf2b2`). Restauración con workflow **`P1 Restore (Supabase local oficial)`** (release asset `snapshot-m61-20261217`). Frecuencia: **antes de cada migración en producción y semanal**.
- **Plan FREE:** riesgo de pausa por inactividad; mitigación con actividad semanal + monitoreo; reactivación documentada (incluida la restauración ya probada en P0); revisión de plan como hito previo a escalar el piloto.
- **Seguridad:** prohibición absoluta de `service_role` en frontend/build; rotación de claves según **§5.9.3.2**; `PSC_*` son placeholders pendientes de contrato; `NOM151_ALLOW_MOCK` no se añade en producción.
- **Monitoreo:** Security → Analytics (WAF/eventos), Supabase Logs (Auth/Postgres/API/EF), estado del proyecto para pausa, certificados y respaldos. Destinos de alerta y responsables de guardia: **pendientes de confirmación PO**.

**Diagnóstico rápido:** login con “claims inválidos” → revisar hook, perfil y organización; `/ivoh` 404 → revisar `app/wrangler.jsonc` y redeploy; 403 legítimo → revisar regla WAF/evento antes de desactivar; proyecto `INACTIVE` → reactivar y verificar; EF-13 503 → comportamiento esperado con `NOM151_ENABLED=false`; EF-11 sin OB3 → faltan `BADGE_SIGNING_*` (pendiente PO).

## 7.1 Rollback

1. **Migraciones:** forward-only; el rollback es *restore* del backup previo al release (§6) más una migración correctiva si el daño es de datos. Por eso **todo release a `main` exige backup verificado** (automático en pipeline).
2. **Edge Functions:** redeploy del tag anterior (`supabase functions deploy` desde el commit previo); las EF son stateless.
3. **Cliente (Worker de static assets):** usar las versiones/deployments del Worker en Cloudflare; rollback = promover la versión anterior. Pages queda como antecedente histórico (§5.2) y no es el despliegue vigente.
4. **Feature flags:** EF-13 y M13 viajan detrás de flags; desactivar no requiere redeploy.
5. **Corte de datos del piloto (Fase 2.3):** reversible durante la primera semana (diagnósticos aún en fase 1); pasado ese punto, los ajustes se hacen como reprogramación documentada (EF-12), nunca borrando capturas.

---

# 8. Checklists operativos

**Pre-release (obligatorio, en el pipeline como issue template):**
□ Migraciones aplicadas en staging y pgTAP verde □ Contratos API verdes □ E2E nightly sin fallos en 3 corridas □ Backup automático del piloto verificado (último < 24 h) □ Secrets del entorno presentes □ Feature flags en el estado planeado □ Aviso de ventana de despliegue al equipo (≤ 30 min de interrupción acordada).

**Día de despliegue:** □ Ejecutar pipeline de release □ Verificar health checks (§9) □ Confirmar folio vivo: crear empresa de prueba y checklist layout en staging □ E2E-01 (flujo crítico) en verde contra piloto □ Anunciar al equipo.

**Post-release (48 h):** □ Monitoreo de errores sin alertas nuevas □ Tiempo de respuesta dentro de umbral (doc `05` PER) □ Primeras bitácoras/fichas reales correctas □ Cerrar versión y actualizar registro de cambios del paquete.

---

# 9. Monitoreo y alertas

| Señal | Herramienta | Umbral de alerta |
|---|---|---|
| Errores 5xx en EF | Logs Supabase + query `audit_log` | > 5/min o cualquier `EXT_PSC` |
| Latencia p95 de vistas (PER-02) | Supabase observability / k6 programado | > 300 ms sostenido 15 min |
| Fallos de sincronización offline | Telemetría del cliente (opt-in, agregada) | Colas con > 50 reintentos |
| Cadena de auditoría | Job diario: verificar `prev_hash→hash` íntegro | Cualquier ruptura = incidente crítico |
| Certificados/DNS | Cloudflare (automático) | — |
| Vencimientos ARCO | Job diario sobre `privacy_requests.vence_en` | Vence en 48 h sin respuesta → escalamiento |
| Disponibilidad del PWA | Uptime check cada 5 min a `hidria.[dominio]` | Caída > 2 min → alerta |

---

# 10. Costos de referencia

Estimación base de la arquitectura v2.0 §9: **~USD 50–70/mes** en el escenario inicial (~300 usuarios), a verificar contra precios vigentes al momento del despliegue. Componentes: Supabase (plan Pro con PITR), Cloudflare (Pages + R2: almacenamiento ~USD 0.015/GB-mes, **egress $0** — motivo de la elección de R2), dominio, PSC NOM-151 (por sello, fase 3). Revisar precios vigentes antes de Fase 1 y documentar la decisión en este archivo.

---

# 11. Responsables y ventanas de despliegue

| Rol | Responsabilidad |
|---|---|
| Coordinación SDFI | Autoriza releases a piloto; firma checklists y actas de aceptación |
| Oficial de protección de datos | Vigila buzón ARCO, vulneraciones y DPIA (doc `06`) antes de activar módulos nuevos |
| UCI (equipo técnico) | Ejecuta pipelines, runbooks, simulacros de restauración; soporte en caliente durante el piloto |
| Proveedores (Supabase/Cloudflare/PSC) | SLAs contractuales (doc `06` §7–8) |

Ventanas: despliegues a piloto en horario hábil acordado (martes/jueves, ≤ 30 min), nunca durante visitas V1–V3 de diagnósticos activos salvo hotfix crítico.

---

*Fin del plan. La ejecución real de cada runbook queda registrada (quién, cuándo, evidencia) en el registro de despliegues del repo; este documento se actualiza cuando cambie el stack o los proveedores.*

