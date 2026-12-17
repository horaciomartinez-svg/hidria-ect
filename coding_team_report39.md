# HIDRIA-ECT — Informe de cierre Fase P1: migración 61 y restauración en Supabase local oficial

**Fecha:** 2026-12-17 (America/Mexico_City)  
**Rama:** `feat/P1-migracion-61-restore` · **Base:** `main@3216532` (P0 mergeado)  
**Alcance:** migración correctiva 61, snapshot m61, validación en Supabase local oficial, documentación y evidencia. Sin cambios en `app/`, `supabase/functions/`, gates ni ADR-001…025. Sin datos reales. `NOM151_ENABLED=false` sin cambios.

## 1. Resumen ejecutivo

Se corrigió la deriva de P0 con la **migración 61**: `action_plan_items_responsable_rol_check` quedó aplicada en el proyecto remoto (`BD=61`). Se regeneró el snapshot de producción **m61** (676,256 bytes; SHA-256 `8290b152…bf2b2`) y se validó la restauración en **Supabase local oficial** mediante el workflow `P1 Restore (Supabase local oficial)` en un runner Ubuntu 24.04 con Docker y Supabase CLI 3.0.0.

La restauración **oficial** pasó: **0 errores**, 58 tablas, 58 RLS, 61 migraciones, catálogos 44/6/13/20/47/8/14, 0 filas transaccionales, restricción m61 presente. Se validó la plataforma, no solo el DDL: Auth (signup/login + JWT con `organization_id`/`tenant_id`/`global_role`), PostgREST con RLS por tenant, Storage privado con presign de lectura y suscripción a canal Realtime privado; limpieza total al cerrar.

## 2. Migración 61

Archivo: `supabase/migrations/20261217000000_p1_responsable_rol_check.sql` (forward-only; no edita m60).

```sql
alter table public.action_plan_items
  drop constraint if exists action_plan_items_responsable_rol_check;
alter table public.action_plan_items
  add constraint action_plan_items_responsable_rol_check
  check (responsable_rol is null or char_length(responsable_rol) <= 80);
```

| Verificación remota | Antes | Después |
|---|---:|---:|
| Migraciones | 60 | **61** |
| `action_plan_items_responsable_rol_check` | 0 | **1** |
| Restricción en `pg_get_constraintdef` | — | `char_length(responsable_rol) <= 80` |
| `organizations` / `diagnostics` / `action_plans` / `action_plan_items` | 0 | **0** |

Pruebas de comportamiento remotas (transacción con rollback, fixtures sintéticas):

- `responsable_rol` de **80** caracteres y **NULL**: aceptados (2 filas dentro de la transacción; 0 persistidas).
- `responsable_rol` de **81** caracteres: rechazado con **23514** (`check constraint "action_plan_items_responsable_rol_check"`).
- Historia registrada: `version=20261217000000`, `name=p1_responsable_rol_check`.
- Post-prueba: `diagnostics=0`, `action_plan_items=0`, `organizations=0`, `action_plans=0`.

**pgTAP 284** (`supabase/tests/284_p1_responsable_rol_check.sql`): **13/13** aserciones (restricción única, definición, 80/NULL/81, idempotencia, RLS, 3 políticas, guard de `depende_de`, gate de emisión).

## 3. Snapshot m61

| Dato | Valor |
|---|---|
| Ruta | `C:\Proyectos\hidria_backups\snapshot_produccion_base_m61_20261217.sql` |
| Manifiesto | `C:\Proyectos\hidria_backups\snapshot_produccion_base_m61_20261217.manifest.json` |
| Tamaño | **676,256 bytes** |
| SHA-256 | **`8290b1523b206f2c5d5cad84d8df2f67508b99cbee9a5e598fddbaaaa34bf2b2`** |
| Contenido | 61 migraciones (DDL) + 16 tablas de catálogo (datos); 58 tablas públicas; `auth.users=0`; incluye restricción m61 |
| Fuera de Git | Sí; copia reproducible como asset del release `snapshot-m61-20261217` |
| Histórico | m60: 675,290 bytes, SHA-256 `ff39f197…553c15` (conservado en docs/07; no es el rollback vigente) |

Método: mismo snapshot lógico validado en P0 (DDL de migraciones versionadas + datos públicos extraídos por Management API SQL). El SHA fue verificado en el runner al descargar el asset (`8290b152…bf2b2`, 676256 bytes) y el snapshot se aplicó con **0 errores**.

## 4. Restauración en Supabase local oficial

**Workflow:** `.github/workflows/p1-restore.yml` · **Run:** `50144116626` · **Head:** `df405d7` · **Resultado:** success  
**Runner:** `ubuntu-24.04`, Supabase CLI 3.0.0, Docker del runner.  
**Artefacto:** `p1-restore-evidence` (id `17158543247`), logs sin secretos.

Procedimiento: `supabase start` → `supabase db reset` (61 migraciones) → aplicar m61 dos veces (`constraint_count=1`) → base pública limpia con `grant usage` de bootstrap → aplicar snapshot m61 (0 errores) → verificación de conteos → Auth setup con hook desactivado (signup de dos usuarios sintéticos + organizaciones/perfiles) → activar `custom_access_token_hook`, reiniciar stack → validar Auth/PostgREST/Storage/Realtime → limpieza → `supabase stop --no-backup`.

### 4.1 Conteos

```text
tables|58
rls|58
migrations|61
ivoh_questions|44
ivoh_area_factors|6
report_acceptance_items|13
normative_limits|20
cat_items|47
course_modules|8
quiz_questions|14
diagnostics|0
audit_log|0
responsable_rol_check|1
```

### 4.2 Plataforma

| Prueba | Resultado |
|---|---|
| Auth signup | **ok** (dos usuarios `*.example.invalid`) |
| Auth login + JWT claims | `organization_id`, `tenant_id`, `global_role` correctos y distintos por tenant |
| PostgREST + RLS por tenant | A ve **1** organización (la suya); B ve **1** (la suya) |
| Storage privado | bucket privado, upload `p1.txt`, presign GET y lectura: **ok**; objeto y bucket eliminados |
| Realtime privado | `phx_join` al canal `user:{id}` con JWT: **ok** |
| Limpieza | `auth.users=0`, `organizations=0`, `profiles=0`, Storage eliminado, estado temporal eliminado |

**Realtime:** la validación es de suscripción privada autenticada. No se envió broadcast desde cliente porque las políticas de `realtime.messages` son `SELECT` de recepción; los envíos son de las Edge Functions con `service_role`. No se modificó esa política.

**Bootstrap del runner:** tras recrear `public` para aplicar el snapshot se otorgó `usage` a `anon`, `authenticated`, `service_role` y `supabase_auth_admin`; sin ese grant el hook de Auth no podía ejecutarse. Es bootstrap del entorno de prueba, no un cambio de producto ni de migración.

## 5. Documentación y cambios

| Archivo | Cambio |
|---|---|
| `supabase/migrations/20261217000000_p1_responsable_rol_check.sql` | Migración 61 correctiva |
| `supabase/tests/284_p1_responsable_rol_check.sql` | pgTAP 13/13 |
| `.github/workflows/p1-restore.yml` | Validación oficial reproducible en runner con Docker |
| `scripts/p1/verify_supabase_local.mjs` | Validación Auth/JWT, RLS, Storage, Realtime y limpieza |
| `docs/07-…` | Línea base m61, snapshot m61, evidencia oficial; decisión de plan gratuito y mitigación; m60 como histórico |
| `hidria_coding_team/reports/P1_restauracion_supabase_local.md` | Evidencia reproducible y salida de logs |
| `coding_team_report39.md` | Este informe |

`docs/07` §5.9.5 registra la decisión del Product Owner de permanecer en **plan gratuito**, el riesgo de pausa por inactividad aceptado, la mitigación (actividad programada semanal + monitoreo con restauración ya probada) y la revisión de plan como **hito previo a escalar el piloto**.

No se modificó `app/`, `supabase/functions/`, `docs/02`, ni ADR-001…025. `NOM151_ENABLED` no cambió.

## 6. Desviaciones y justificaciones

1. **Snapshot lógico, no `pg_dump`:** el host de ejecución bloquea 5432/6543; se usa DDL versionado + datos remotos. El snapshot no incluye esquemas de plataforma; los provee Supabase. La restauración oficial lo valida.
2. **Snapshot como release asset:** para que el workflow de GitHub Actions sea reproducible sin versionar el snapshot en Git; se conserva en el release `snapshot-m61-20261217`. El archivo local está en `C:\Proyectos\hidria_backups`.
3. **Auth en dos fases:** el hook `custom_access_token_hook` exige perfil; el signup inicial se hace con hook desactivado, se crean perfiles y se reinicia con el hook activo. El login final devuelve los claims. No se alteró la función ni la política.
4. **Realtime solo suscripción:** no hay política `INSERT` para broadcast de cliente; el contrato del producto es recepción y los envíos son server-side. Se valida join privado autenticado.
5. **Bootstrap `grant usage`:** necesario al recrear `public` en el runner; no es cambio de producto.
6. **P1 inició con el host sin Docker:** se usó el runner oficial de GitHub Actions, como preveía el prompt.

## 7. Riesgos residuales

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Plan gratuito: pausa por inactividad | indisponibilidad del piloto | actividad programada semanal + monitoreo + restauración probada; revisión de plan antes de escalar |
| Sin staging dedicado | pruebas contra producción no permitidas | desarrollo en Supabase local de CI; remoto solo producción |
| Snapshot lógico sin plataforma | restauración requiere stack Supabase | procedimiento documentado y probado en Supabase local; backups/PITR a revisar |
| Realtime sin broadcast cliente | no se validó envío cliente | por diseño; envíos server-side; política no modificada |
| Rotación de claves pendiente | claves de larga vida | runbook docs/07 §5.9.3; autorización PO al arranque |
| Release asset del snapshot | visibilidad según repo | repo privado; asset fuera del árbol Git; no contiene datos transaccionales |
| WAF/PSC/EF-11/13 pendientes | controles perimetrales y firma | siguiente fase técnica; no iniciada |

## 8. Preparación de la siguiente fase

P1 deja la línea base en **m61**, con snapshot m61 verificado, restauración oficial reproducible y plataforma validada. Para WAF/PSC/EF-11/EF-13 quedan pendientes: activar NOM-151 solo con decisión institucional, desplegar EF-11/13 (hoy 404), configurar WAF/PSC en Cloudflare, revisar plan de Supabase antes de escalar y ejecutar la rotación de claves autorizada.

**No se inició trabajo de WAF, PSC ni EF-11/EF-13.**

## 9. Gate P1

| Criterio | Estado |
|---|---|
| Migración 61 aplicada y registrada (BD=61) | Cumplido |
| Restricción remota; 80/NULL aceptados; 81 rechazado | Cumplido |
| pgTAP 284 ≥8 (13/13) | Cumplido |
| Snapshot m61 fuera de Git con tamaño/SHA-256 | Cumplido |
| Restauración en Supabase local oficial | Cumplido (run `50144116626`) |
| Auth/JWT claims, RLS tenant, Storage privado, Realtime privado | Cumplido |
| Limpieza total de fixtures | Cumplido |
| docs/07 m61 + plan gratuito | Cumplido |
| `docs/02` intacto; sin secretos/PII; 0 filas remotas | Cumplido |
| CI 6/6 (más P1 Restore) | Ver runs adjuntos; CI del head en success |
