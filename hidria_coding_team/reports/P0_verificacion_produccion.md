# HIDRIA-ECT — P0 · Evidencia de verificación de producción y prueba de restauración

**Fecha:** 2026-12-17 (America/Mexico_City)  
**Proyecto Supabase:** `zucalshlfcxejpukshxl` (us-east-1), declarado **PRODUCCIÓN DEL PILOTO**  
**Línea base:** `main@534173e` (U1–U4 cerrado; BD=repo=60)  
**Alcance:** operación y documentación; sin migraciones nuevas, sin cambios en `app/` ni `supabase/functions/`, sin rotación de secretos.

> Nota de seguridad: este documento contiene nombres de variables y resultados de verificación; **no incluye valores de secretos, tokens, contraseñas ni cadenas de conexión**.

## 1. Estado del proyecto al inicio de la fase

La consulta de Management API del proyecto devolvió `status = INACTIVE` (proyecto pausado). Para poder verificar la línea base y obtener el snapshot se ejecutó la restauración operativa del proyecto mediante `POST /v1/projects/zucalshlfcxejpukshxl/restore` (2026-12-17, ~11:30 CST). El proyecto pasó a `ACTIVE_HEALTHY` y se mantuvo así al cierre de esta evidencia.

**Esto es un cambio operativo, no de esquema ni de datos:** no se cargaron datos, no se aplicaron migraciones y no se modificó configuración funcional. Debe quedar registrado para el Product Owner y el supervisor.

## 2. Verificación de línea base (solo lectura)

### 2.1 Migraciones

Consulta (Management API SQL, `read_only=true`):

```sql
select count(*) as n from supabase_migrations.schema_migrations;
```

Resultado: **60**.

Las últimas tres entradas son:

| version | name |
|---|---|
| 20261206010000 | u2_ef06_v2 |
| 20261206020000 | u3_r4_checks_lock |
| 20261206030000 | u4_tdr_report_cierre |

Observación: 43 entradas históricas usan marcas de tiempo distintas a los nombres de archivo del repo (fueron aplicadas con SQL Editor/CLI en fechas distintas), aunque el total es 60 y las migraciones U1–U4 coinciden. El conteo de tablas, RLS, políticas, índices, triggers y catálogos coincide con el repo; ver §2.4 y §4.2.

### 2.2 Tablas transaccionales

Consulta:

```sql
select 'auth_users' k, count(*) from auth.users
union all select 'diagnostics', count(*) from public.diagnostics
union all select 'documents', count(*) from public.documents
union all select 'ivoh_answers', count(*) from public.ivoh_answers
union all select 'ivoh_r4_checks', count(*) from public.ivoh_r4_checks
union all select 'report_acceptance_checks', count(*) from public.report_acceptance_checks
union all select 'report_emissions', count(*) from public.report_emissions
union all select 'samples', count(*) from public.samples
union all select 'lab_results', count(*) from public.lab_results
union all select 'audit_log', count(*) from public.audit_log;
```

Resultado: **0 filas en las 10 tablas** (`auth.users=0`, `diagnostics=0`, `documents=0`, `ivoh_answers=0`, `ivoh_r4_checks=0`, `report_acceptance_checks=0`, `report_emissions=0`, `samples=0`, `lab_results=0`, `audit_log=0`).

### 2.3 Catálogos

| Catálogo | Esperado | Verificado |
|---|---:|---:|
| `ivoh_questions` | 44 | **44** |
| `ivoh_area_factors` | 6 | **6** |
| `report_acceptance_items` | 13 | **13** |
| `normative_limits` | 20 | **20** |
| `cat_items` | 47 | **47** |
| `course_modules` | 8 | **8** |
| `quiz_questions` | 14 | **14** |

Otros catálogos no transaccionales verificados en el snapshot: `balance_flow_catalog=22`, `completeness_items=10`, `iih_asset_types=66`, `iih_stages=6`, `ivoh_rubrics=24`, `ivoh_semaforo=3`, `logbook_templates=8`, `quality_parameters_catalog=19`, `reference_sources=13`.

### 2.4 RLS y superficie de esquema

```sql
select count(*) from pg_tables where schemaname='public';                    -- 58
select count(*) from pg_tables where schemaname='public' and rowsecurity;    -- 58
select count(*) from pg_policies where schemaname='public';                  -- 135
select count(*) from pg_indexes where schemaname='public';                   -- 136
```

Resultado: **58/58 tablas públicas con RLS**, 135 políticas, 136 índices. Comparación con la restauración local: mismas 58 tablas, 58 RLS, 135 políticas, 136 índices, 79 triggers y 109 check constraints (ver §4.2).

**Hallazgo de deriva:** el remoto **no** tiene la restricción `action_plan_items_responsable_rol_check` (tope de 80 caracteres), presente en el archivo `20261206030000_u4_tdr_report_cierre.sql` del repo. La causa es que la columna ya existía cuando se añadió el `CHECK` al archivo y la migración se reaplicó con `add column if not exists` (no-op). No se corrigió en P0 porque implica un cambio de esquema no autorizado. El snapshot se ajustó para reflejar el remoto (se omite esa restricción). **Acción requerida:** el Product Owner/supervisor decide si se aplica la restricción mediante migración correctiva autorizada después de esta fase.

### 2.5 Buckets R2

Consulta con Cloudflare API (permiso de lectura, sin imprimir credenciales):

```text
GET /accounts/{account_id}/r2/buckets/hidria-docs/objects?per_page=5
GET /accounts/{account_id}/r2/buckets/hidria-reports/objects?per_page=5
```

Resultado: `success=true`, `result=[]` en ambos buckets → **0 objetos** en `hidria-docs` y **0** en `hidria-reports`. Los buckets existen y el token tiene lectura.

### 2.6 NOM-151 y Edge Functions

- Secreto `NOM151_ENABLED` del proyecto remoto: el API devuelve su digest SHA-256; se verificó que coincide con `sha256("false")` (sin imprimir el valor). Resultado: **NOM151_ENABLED=false**. El `.env` local también es `false`; no se modificó.
- `GET /functions/v1/ef-11-aula` → **404**.
- `GET /functions/v1/ef-13-nom151` → **404**.
- Control: `GET /functions/v1/ef-01-advance-phase` → **401** (función desplegada; confirma que el 404 de EF-11/13 no es un fallo de red).

## 3. Snapshot de producción

| Dato | Valor |
|---|---|
| Archivo | `C:\Proyectos\hidria_backups\snapshot_produccion_base_m60_20261217.sql` |
| Manifiesto | `C:\Proyectos\hidria_backups\snapshot_produccion_base_m60_20261217.manifest.json` |
| Tamaño | **675,290 bytes** |
| SHA-256 | **`ff39f1971c9bb4504a72fd29843b5c73f54c5032365ec557f0308de542553c15`** |
| Migraciones | 60 |
| Tablas públicas | 58 |
| Tablas con datos | 16 (catálogos; 0 filas transaccionales) |
| Fuera de Git | Sí (directorio `C:\Proyectos\hidria_backups`; no versionado) |

### 3.1 Método de construcción y limitación

La conexión directa a Postgres (puertos 5432/6543) está bloqueada por la red del entorno de ejecución; el host `db.<ref>.supabase.co` solo publica IPv6 y el pooler no responde. Por ello **no se pudo ejecutar `pg_dump` directo** en esta sesión. Se construyó un **snapshot lógico verificable** con dos secciones:

1. **Sección A — Esquema:** DDL idempotente de las 60 migraciones versionadas del repo, en orden. Se omitió únicamente `action_plan_items_responsable_rol_check` para reflejar el remoto (ver §2.4).
2. **Sección B — Datos:** `TRUNCATE` de las 58 tablas públicas y `auth.users`; extracción de las 16 tablas con datos vía Management API SQL y generación de `INSERT` con literales escapados; `setval` de columnas identidad; `OVERRIDING SYSTEM VALUE` para identidades `GENERATED ALWAYS`.

**No incluye** los esquemas de plataforma `auth`/`storage`/`realtime` ni funciones de extensiones (`pgtap`, `supabase_vault`); esos objetos los provee Supabase local/producción. `auth.users` está vacío (0) y no hay objetos R2. El snapshot debe restaurarse en una base con los esquemas de plataforma de Supabase; no es un dump físico de plataforma.

### 3.2 Evidencia de la prueba de restauración

**Entorno:** no hay Docker/WSL en el host. `npx supabase start` devolvió: `failed to inspect container health: docker: command not found (podman also not found)`. Por tanto no fue posible ejecutar el `supabase db reset` local solicitado. Se usó **PostgreSQL 19.0 local** (cluster efímero en `127.0.0.1:55432`) con un bootstrap compatible con Supabase:

- roles `anon`, `authenticated`, `service_role`, `supabase_admin`, `authenticator` y roles de plataforma;
- esquema `auth` con `auth.users`, `auth.uid()`, `auth.jwt()`, `auth.role()`;
- esquema `realtime` con `realtime.messages` y `realtime.topic()`;
- publicación `supabase_realtime`;
- extensiones `uuid-ossp` y `pgcrypto`.

**Procedimiento:** crear base `hidria_restore`; aplicar bootstrap; aplicar el snapshot completo con `psql -v ON_ERROR_STOP=0`; contar errores; comparar conteos.

**Resultado:** **0 errores**; restauración completa.

| Verificación | Remoto | Local restaurado | Coincide |
|---|---:|---:|---|
| Tablas públicas | 58 | 58 | Sí |
| Tablas con RLS | 58 | 58 | Sí |
| Políticas | 135 | 135 | Sí |
| Índices | 136 | 136 | Sí |
| Triggers | 79 | 79 | Sí |
| Check constraints | 109 | 109 | Sí |
| FKs / PK / UNIQUE | 96 / 58 / 26 | 96 / 58 / 26 | Sí |
| `ivoh_questions` | 44 | 44 | Sí |
| `ivoh_area_factors` | 6 | 6 | Sí |
| `report_acceptance_items` | 13 | 13 | Sí |
| `normative_limits` | 20 | 20 | Sí |
| `cat_items` | 47 | 47 | Sí |
| `course_modules` | 8 | 8 | Sí |
| `quiz_questions` | 14 | 14 | Sí |
| `diagnostics` / `audit_log` / `ivoh_answers` | 0 / 0 / 0 | 0 / 0 / 0 | Sí |
| `auth.users` | 0 | 0 | Sí |

> La cifra de `n` (NOT NULL) en PostgreSQL 19 es 397; PostgreSQL 17 (remoto) no las expone como `pg_constraint`. No es una diferencia de esquema de la app.

**Limitación de la prueba:** es una restauración en PostgreSQL 19 con bootstrap, no en el stack Supabase local oficial (no hay Docker/Podman). No valida Auth/PostgREST/Storage/Realtime ni `supabase db reset`; sí valida que el snapshot contiene DDL+datos suficientes para reconstruir el esquema público, RLS, catálogos y 0 filas transaccionales. Debe repetirse en un host con Docker antes del arranque del piloto.

## 4. Higiene de secretos

### 4.1 Controles ejecutados

| Control | Resultado |
|---|---|
| `.env` trackeado en Git | **No** (`git ls-files .env` vacío) |
| `.env.example` versionado y con placeholders | **Sí** |
| Patrones de secreto (JWT, GitHub PAT, sbp_, llaves privadas) en archivos trackeados | **0 coincidencias** (excluyendo `.env.example` y fixtures sintéticos de CI) |
| `docs/02` vs migración base | SHA-256 idéntico `2A7B6F8888040990B109F580F6BE50F7F03BF7D9FF7B2299D7BD50BC85442CB5` |
| Nomenclatura prohibida | Sin coincidencias |
| Artefactos de build versionados | No |
| Rotación de claves | **No ejecutada** en P0 |

No se imprimieron valores de secretos en este documento ni se escribieron en archivos del repo.

### 4.2 Inventario de nombres (sin valores)

**Variables locales/CI (`C:\Proyectos\hidria\.env`, 17):**  
`GITHUB_TOKEN`, `GITHUB_REPO`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_JWT_SECRET`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_DOCS`, `R2_BUCKET_REPORTS`, `NOM151_ENABLED`.

**Secretos remotos de Supabase (14):**  
`HIDRIA_JWT_SECRET`, `NOM151_ENABLED`, `R2_ACCESS_KEY_ID`, `R2_ACCOUNT_ID`, `R2_BUCKET_DOCS`, `R2_BUCKET_REPORTS`, `R2_SECRET_ACCESS_KEY`, `SUPABASE_ANON_KEY`, `SUPABASE_DB_URL`, `SUPABASE_JWKS`, `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_SECRET_KEYS`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`.

**Cloudflare (cuenta/API):** `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_ZONE`, `R2_*`. Los valores no se versionan; viven en `.env` local/CI y en el gestor de secretos del repositorio.

El runbook de rotación de `anon key` y `service_role` está en `docs/07` §5.9.3; **no se rotó ninguna clave en P0**.

## 5. Desviaciones y observaciones

1. Proyecto remoto estaba `INACTIVE`; se restauró a `ACTIVE_HEALTHY` para verificar y respaldar.
2. Sin acceso TCP a Postgres; snapshot lógico en lugar de `pg_dump` nativo.
3. Sin Docker/WSL; restauración en PostgreSQL 19 con bootstrap, no en Supabase local oficial.
4. Deriva de esquema: falta `action_plan_items_responsable_rol_check` en remoto; snapshot ajustado para reflejarlo; requiere decisión posterior.
5. Historial de migraciones: 43 versiones históricas no coinciden con los nombres de archivo del repo, aunque el conteo es 60 y la superficie de objetos coincide (salvo la restricción del punto 4).
6. El snapshot no incluye objetos R2 (0) ni datos de `auth` (0); ambos verificados vacíos.

## 6. Conclusión

La línea base de producción cumple los criterios de P0: **60 migraciones**, **0 filas transaccionales**, catálogos intactos (44/6/13/20/47/8/14), **58/58 tablas con RLS**, R2 vacío, `NOM151_ENABLED=false`, EF-11/EF-13 en 404. El snapshot está fuera de Git, con tamaño y SHA-256 registrados, y su restauración local reprodujo los conteos y objetos del remoto (0 errores). Las desviaciones quedan explicitadas para decisión del supervisor antes del arranque del piloto.
