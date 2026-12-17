# HIDRIA-ECT — P1 · Evidencia de restauración en Supabase local oficial

**Fecha:** 2026-12-17 (America/Mexico_City)  
**Línea base:** migración **61** (`20261217000000_p1_responsable_rol_check.sql`)  
**Proyecto remoto:** `zucalshlfcxejpukshxl` — PRODUCCIÓN DEL PILOTO, plan gratuito  
**Workflow:** `.github/workflows/p1-restore.yml` — `P1 Restore (Supabase local oficial)`  
**Run final:** `50144116626` (pull_request, head `df405d7`) — **success**  
**Artefacto:** `p1-restore-evidence` (id `17158543247`), 3 archivos de log sin secretos.

> Los logs contienen únicamente UUID sintéticos, correos `*.example.invalid` y conteos; no valores de claves ni datos reales.

## 1. Procedimiento reproducible

El workflow se ejecuta en `ubuntu-24.04` con **Supabase CLI 3.0.0**, Node 22 y Docker del runner. Pasos:

1. `supabase init` y `supabase start` (stack local oficial: Postgres, Auth, PostgREST, Storage, Realtime, Kong).
2. `supabase db reset`: aplica las **61 migraciones** del repo y registra el historial en `supabase_migrations.schema_migrations`.
3. Aplica la migración 61 **dos veces** con `psql`: `constraint_count=1` (idempotencia).
4. Prepara una base pública limpia (`drop schema public cascade; create schema public; grant usage on schema public to anon, authenticated, service_role, supabase_auth_admin;`) para poder aplicar el snapshot —que ya contiene el DDL de las 61 migraciones— conservando el historial de 61. El `grant usage` restituye el privilegio de plataforma que Supabase tiene por defecto y que se pierde al recrear `public`; es parte del bootstrap del runner, no un cambio de producto.
5. Descarga el snapshot m61 desde el release asset `snapshot-m61-20261217` (fuera del árbol Git), verifica tamaño/**SHA-256** y lo aplica completo con `psql -v ON_ERROR_STOP=1`.
6. Verifica conteos y restricción m61.
7. **Auth (dos fases):**
   - Con el hook aún desactivado, `signup` de dos usuarios sintéticos `p1-equipo-a@example.invalid` / `p1-equipo-b@example.invalid` y creación de dos organizaciones y perfiles por `service_role` (fixtures sintéticas).
   - Se activa `[auth.hook.custom_access_token]` → `pg-functions://postgres/public/custom_access_token_hook`, se reinicia el stack (`supabase stop` / `supabase start`, los datos persisten) y se inicia sesión con ambos usuarios para obtener JWT con claims.
8. **Validación de plataforma** con `scripts/p1/verify_supabase_local.mjs verify`:
   - JWT: claims `organization_id`, `tenant_id`, `global_role` de cada perfil;
   - PostgREST + RLS: cada usuario ve solo su organización;
   - Storage: bucket privado, subida de `p1.txt`, URL firmada y lectura del objeto;
   - Realtime: suscripción a canal privado `user:{id}` con el JWT del usuario;
   - limpieza total.
9. `supabase stop --no-backup` y carga de artefacto.

## 2. Resultado de conteos y restricción

`p1-counts-final.log`:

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

- Snapshot aplicado con **0 errores** (`snapshot aplicado; errores=0`).
- SHA-256 verificado en el runner: `8290b1523b206f2c5d5cad84d8df2f67508b99cbee9a5e598fddbaaaa34bf2b2`; tamaño `676256` bytes.
- Migraciones registradas: **61**.
- Restricción `action_plan_items_responsable_rol_check`: **1**.

## 3. Resultado de plataforma

`p1-evidence-final.log`:

```json
{"step":"setup","signup":"ok","users":["14c21624-335c-415d-a0c8-93ae19ece669","dc9370d2-4f53-46d5-b4ef-3b0c2683f888"],"profiles":"ok","orgs":["ab672010-8d21-4811-aae9-5f9b2da4ffc1","3fb705c2-731c-4801-b322-ae3734f3626a"]}
{"step":"auth","jwt_claims":"ok","user_a":"14c21624-335c-415d-a0c8-93ae19ece669","user_b":"dc9370d2-4f53-46d5-b4ef-3b0c2683f888"}
{"step":"postgrest_rls","tenant_isolation":"ok","a_sees":1,"b_sees":1}
{"step":"storage","private_bucket":"ok","presign_get":"ok","object":"p1.txt"}
{"step":"realtime","private_channel":"user:14c21624-335c-415d-a0c8-93ae19ece669","join":"ok","modo":"suscripcion_privada_autenticada","broadcast":"omitido (politicas SELECT de recepcion)"}
{"step":"cleanup","auth_users":0,"organizations":0,"profiles":0,"storage":"deleted","state":"removed","storage_ok":true}
```

Interpretación:

- **Auth:** alta de usuarios y login comprobados; el hook `custom_access_token_hook` añadió los tres claims esperados, distintos por tenant. El diagnóstico directo de la función devolvió `{"claims":{"tenant_id":"ab67…","global_role":"equipo","organization_id":"ab67…"},…}`.
- **PostgREST/RLS:** con JWT A, `organizations` devolvió 1 fila (su tenant); con JWT B, 1 fila (el otro). Aislamiento cruzado verificado.
- **Storage:** bucket privado, objeto sintético, presign de lectura y descarga; objeto y bucket eliminados al final.
- **Realtime:** suscripción `phx_join` al canal privado `user:{user_id}` con el JWT del usuario: `status=ok`. **No se envió broadcast desde cliente** porque las políticas de `realtime.messages` del producto son `SELECT` de recepción; el envío lo realizan las Edge Functions con `service_role`. Validación de suscripción privada autenticada, que es el contrato del cliente.
- **Limpieza:** `auth.users=0`, `organizations=0`, `profiles=0`, Storage eliminado, estado temporal eliminado. El job se ejecuta en runner efímero y el stack local se destruye con `supabase stop --no-backup`.

`p1-diagnostico-final.log` confirma: `profiles=2`, `auth_users=2`, `orgs=2`, `hook_fn=1`, `hook_priv=1` antes de la validación; después de la limpieza los cuatro conteos de datos son 0.

## 4. Migración 61 en remoto (antes/después)

| Paso | Resultado |
|---|---|
| Antes | 60 migraciones; `action_plan_items_responsable_rol_check` = **0** |
| Aplicación m61 + registro | `version=20261217000000`, `name=p1_responsable_rol_check` |
| Después | 61 migraciones; restricción = **1** |
| Prueba de aceptación (transacción, rollback) | 80 caracteres y NULL aceptados (2 filas dentro de la transacción); 0 filas persistidas |
| Prueba de rechazo | 81 caracteres → `23514` (check violation) |
| Estado final | `organizations=0`, `diagnostics=0`, `action_plans=0`, `action_plan_items=0` |

Detalle de la prueba: se abrió una transacción con fixtures sintéticas, se insertó un plan y se probaron `responsable_rol` de 80, NULL y 81; la transacción se revirtió. La base remota quedó con 0 filas transaccionales.

## 5. Pruebas automáticas

- `supabase/tests/284_p1_responsable_rol_check.sql`: **13/13** aserciones (restricción, 80/NULL/81, idempotencia DDL, RLS, políticas, guard de dependencia, gate de emisión).
- Workflow `P1 Restore`: **success** en run `50144116626`, head `df405d7`.
- CI del head: 9 check-runs en success (8 jobs de CI + P1 Restore).

## 6. Reproducción

```text
# una vez creado el release asset snapshot-m61-20261217
gh workflow run p1-restore.yml --ref feat/P1-migracion-61-restore \
  -f snapshot_tag=snapshot-m61-20261217
# o abrir/actualizar el PR que toca .github/workflows/p1-restore.yml o scripts/p1/**
```

El asset del snapshot se conserva en el release `snapshot-m61-20261217` (fuera del árbol Git) para que el workflow sea reproducible. El snapshot local vigente es `C:\Proyectos\hidria_backups\snapshot_produccion_base_m61_20261217.sql` (676,256 bytes; SHA-256 `8290b1523b206f2c5d5cad84d8df2f67508b99cbee9a5e598fddbaaaa34bf2b2`). El m60 queda como histórico.
