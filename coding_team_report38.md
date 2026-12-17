# HIDRIA-ECT — Informe de cierre Fase P0: re-basificación como producción (pre-piloto)

**Fecha:** 2026-12-17 · **Rama:** `docs/p0-produccion-linea-base` · **Base:** `main@3082c33` (incluye guía v1.1; línea base funcional U1–U4 en `534173e`)
**Alcance:** operación y documentación. Sin migraciones nuevas, sin cambios en `app/` ni `supabase/functions/`, sin rotación de secretos.
**Proyecto:** `zucalshlfcxejpukshxl` — **PRODUCCIÓN DEL PILOTO**.

## 1. Resumen ejecutivo

P0 verificó la línea base del proyecto remoto y la declaró producción del piloto. La base tiene **60 migraciones**, **0 filas transaccionales**, catálogos intactos, **58/58 tablas con RLS** y R2 vacío. Se generó un snapshot de la línea base **fuera de Git**, con tamaño y SHA-256 registrados, y se probó su restauración local con **0 errores** y conteos coincidentes.

Dos hallazgos relevantes:

1. **El proyecto estaba `INACTIVE`** al iniciar. Se restauró operativamente a `ACTIVE_HEALTHY` para verificar y respaldar; no se cargaron datos ni se aplicaron migraciones.
2. **Deriva de esquema:** el remoto no tiene `action_plan_items_responsable_rol_check` (tope de 80 caracteres) aunque el archivo de migración 60 del repo sí lo incluye. El snapshot reproduce el remoto; no se corrigió en P0 porque sería un cambio de esquema no autorizado.

La restauración se hizo en **PostgreSQL 19 local con bootstrap compatible con Supabase**, porque el host no tiene Docker/Podman y `supabase start` falla (`docker: command not found`). Queda pendiente repetirla en Supabase local oficial antes del arranque.

## 2. Verificación de línea base (consultas y resultados)

Todas las consultas se ejecutaron por Management API SQL (`read_only=true`) contra `zucalshlfcxejpukshxl`; el detalle está en `hidria_coding_team/reports/P0_verificacion_produccion.md`.

### 2.1 Migraciones

```sql
select count(*) from supabase_migrations.schema_migrations;
```

**60**. Últimas: `u2_ef06_v2` (20261206010000), `u3_r4_checks_lock` (20261206020000), `u4_tdr_report_cierre` (20261206030000). 43 entradas históricas usan versiones distintas a los nombres de archivo del repo (aplicadas con SQL Editor/CLI); el total y la superficie de objetos coinciden, salvo la restricción del §2.4.

### 2.2 Filas transaccionales

| Tabla | Resultado |
|---|---:|
| `auth.users` | **0** |
| `diagnostics` | **0** |
| `documents` | **0** |
| `ivoh_answers` | **0** |
| `ivoh_r4_checks` | **0** |
| `report_acceptance_checks` | **0** |
| `report_emissions` | **0** |
| `samples` | **0** |
| `lab_results` | **0** |
| `audit_log` | **0** |

### 2.3 Catálogos

| Catálogo | Resultado |
|---|---:|
| `ivoh_questions` | **44** |
| `ivoh_area_factors` | **6** |
| `report_acceptance_items` | **13** |
| `normative_limits` | **20** |
| `cat_items` | **47** |
| `course_modules` | **8** |
| `quiz_questions` | **14** |

### 2.4 RLS y esquema

- 58 tablas públicas; **58 con RLS**; 135 políticas; 136 índices.
- **Hallazgo:** falta `action_plan_items_responsable_rol_check` en remoto. Causa: la columna ya existía al añadir el CHECK al archivo m60 y `add column if not exists` no lo aplicó. Decisión pendiente del PO/supervisor.
- Comparación con restauración local: 58 tablas, 58 RLS, 135 políticas, 136 índices, 79 triggers, 109 checks, 96 FKs, 58 PK, 26 UNIQUE.

### 2.5 Servicios externos

| Verificación | Resultado |
|---|---|
| R2 `hidria-docs` | **0 objetos** (`success=true`, `result=[]`) |
| R2 `hidria-reports` | **0 objetos** |
| `NOM151_ENABLED` remoto | **false** (digest SHA-256 coincide con `false`; valor no impreso) |
| `GET ef-11-aula` | **404** |
| `GET ef-13-nom151` | **404** |
| Control `GET ef-01-advance-phase` | **401** (desplegada; el 404 no es fallo de red) |

## 3. Snapshot de producción

| Dato | Valor |
|---|---|
| Ruta | `C:\Proyectos\hidria_backups\snapshot_produccion_base_m60_20261217.sql` |
| Tamaño | **675,290 bytes** |
| SHA-256 | **`ff39f1971c9bb4504a72fd29843b5c73f54c5032365ec557f0308de542553c15`** |
| Manifiesto | `snapshot_produccion_base_m60_20261217.manifest.json` |
| Fuera de Git | Sí |

**Composición:** 60 migraciones versionadas (DDL idempotente) + datos de las 16 tablas públicas con filas (catálogos), `TRUNCATE` de las 58 tablas y `auth.users`, `INSERT` con `OVERRIDING SYSTEM VALUE` para identidades, `setval` de secuencias. `auth.users=0`; R2 vacío.

**Limitación de método:** los puertos 5432/6543 están bloqueados por la red de ejecución y `db.<ref>.supabase.co` solo publica IPv6; no se pudo ejecutar `pg_dump` nativo. El snapshot es **lógico** y no incluye los esquemas de plataforma (`auth`, `storage`, `realtime`, extensiones), que provee Supabase. Se ajustó la ausencia remota de `action_plan_items_responsable_rol_check` para que el snapshot reproduzca el estado real.

## 4. Prueba de restauración

**Entorno:** PostgreSQL 19.0 local, cluster efímero `127.0.0.1:55432`, bootstrap de roles `anon/authenticated/service_role/supabase_admin/...`, esquema `auth` (`auth.users`, `auth.uid/jwt/role`), esquema `realtime` (`realtime.messages`, `realtime.topic`, publicación `supabase_realtime`), extensiones `uuid-ossp` y `pgcrypto`.

**Procedimiento:** crear base `hidria_restore` → bootstrap → aplicar el snapshot completo → contar errores → comparar.

**Resultado:** **0 errores**. Conteos coincidentes con el remoto:

| Verificación | Remoto | Local |
|---|---:|---:|
| Tablas / RLS / políticas / índices | 58 / 58 / 135 / 136 | 58 / 58 / 135 / 136 |
| Triggers / checks | 79 / 109 | 79 / 109 |
| Catálogos 44/6/13/20/47/8/14 | Sí | Sí |
| Filas transaccionales | **0** | **0** |
| `auth.users` | **0** | **0** |
| `auth`/`realtime` bootstrap | plataforma | bootstrap equivalente |

**Desviación obligada:** no se ejecutó `supabase db reset`/Supabase local oficial porque el host no tiene Docker/WSL (`npx supabase start` → `docker: command not found (podman also not found)`). La prueba valida DDL, RLS, catálogos y datos; no valida Auth/PostgREST/Storage/Realtime ni `supabase db reset`. **Debe repetirse en un host con Docker antes del arranque del piloto.**

## 5. Cambios documentales

| Archivo | Cambio |
|---|---|
| `docs/07-Plan-de-Migracion-y-Despliegue-HIDRIA-MD-OHI.md` | Nueva §5.9: declaración de producción, snapshot/rollback, runbook de rotación, higiene de secretos; estado de staging/producción actualizado |
| `hidria_coding_team/reports/P0_verificacion_produccion.md` | Evidencia completa: consultas, resultados, método, restauración, inventario de nombres, desviaciones |
| `coding_team_report38.md` | Este informe |
| Snapshot y manifiesto | En `C:\Proyectos\hidria_backups\` (fuera de Git) |

No se modificó `app/`, `supabase/functions/`, migraciones, pruebas, `docs/02`, `NOM151_ENABLED` ni ADR-001…025. No se rotaron claves.

## 6. Secretos (sin valores)

- `.env` **no** está trackeado; `.env.example` usa placeholders.
- Escaneo de patrones de secreto en archivos trackeados: **0 coincidencias** (mismos criterios de `scripts/ci/guardas.sh`).
- `docs/02` conserva SHA-256 `2A7B6F8888040990B109F580F6BE50F7F03BF7D9FF7B2299D7BD50BC85442CB5`.
- Inventario de nombres: 17 variables locales/CI y 14 secretos remotos de Supabase (listados en §5.9.4 de `docs/07` y en la evidencia P0). **Ningún valor fue impreso ni versionado.**
- Runbook de rotación de `anon key` y `service_role` en `docs/07` §5.9.3; **no ejecutado en P0**.

## 7. Desviaciones y justificaciones

1. **Proyecto `INACTIVE` → restaurado.** Cambio operativo necesario para verificar y respaldar; no de esquema/datos. Debe quedar en el acta del PO.
2. **Snapshot lógico, no `pg_dump`.** Bloqueo de puertos 5432/6543 y ausencia de IPv4 directo; alternativa reconstruida con DDL versionado + datos remotos, verificada por restauración.
3. **Restauración en PostgreSQL 19 con bootstrap, no Supabase local.** Sin Docker/WSL; se documenta la limitación y la acción pendiente.
4. **Deriva de `responsable_rol`.** El remoto no tiene el CHECK que sí está en el repo; no se cambió el esquema; el snapshot refleja el remoto. Requiere migración correctiva autorizada si el PO la considera necesaria.
5. **Historial de migraciones legado.** 43 versiones no coinciden con los filenames del repo; 60 aplicadas y superficie de objetos equivalente.

## 8. Riesgos residuales

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Snapshot lógico no incluye plataforma | Restauración requiere Supabase/plataforma | Repetir en Supabase local/proyecto limpio con Docker; mantener backups/PITR |
| Sin prueba en Supabase local oficial | No se validó PostgREST/Auth/Storage | Acción previa al arranque |
| Proyecto fue restaurado tras pausa | Estado operativo del piloto | Verificación de salud y acta del PO; monitorear |
| Deriva CHECK `responsable_rol` | Tope no aplicado en BD remota | Decisión PO; migración correctiva autorizada |
| Rotación de claves pendiente | Claves actuales de larga vida | Runbook §5.9.3 al arranque con autorización |
| R2 sin objetos de respaldo | Documentos del piloto | Versionado/lifecycle y respaldo R2 según docs/07 §6 |
| Secretos en `.env` local | Exposición del host | `.env` fuera de Git; higiene y rotación |

## 9. Preparación de la siguiente fase técnica del pre-piloto

P0 deja:
- Proyecto declarado producción y verificado en línea base m60.
- Snapshot con SHA-256 y prueba de restauración documentada.
- Regla de gobierno y runbook de rotación en docs/07.
- Inventario de nombres de secretos sin valores.
- Hallazgos abiertos: deriva del CHECK, prueba en Supabase local oficial, rotación de claves y próximas fases WAF/PSC/EF-11/13.

**No se inicia WAF, PSC ni EF-11/EF-13** sin instrucción nueva.

## 10. Gate P0

| Criterio | Estado |
|---|---|
| 60 migraciones verificadas | Cumplido |
| 0 filas transaccionales | Cumplido |
| Catálogos 44/6/13/20/47/8/14 | Cumplido |
| R2 0 objetos | Cumplido |
| NOM151_ENABLED=false | Cumplido (digest) |
| EF-11/13 404 | Cumplido |
| Snapshot fuera de Git con tamaño/SHA-256 | Cumplido |
| Prueba de restauración | Cumplida en PostgreSQL 19 con bootstrap; pendiente Supabase local oficial |
| docs/07 §5.9 | Cumplido |
| Sin secretos/PII; docs/02 intacto | Cumplido |
| CI | **8/8** en `2a1a4de` (runs `50123628851`/`50123619659`) |
