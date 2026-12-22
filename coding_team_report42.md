# HIDRIA-ECT — Informe de cierre R1: Runbook de Operación y documentación del perímetro

**Fecha:** 2026-12-22 (America/Mexico_City)  
**Rama:** `feat/R1-runbook-operacion` · **Base:** `main@46bfbd5` (P3 mergeado) · **PR:** #144  
**Alcance:** documentación operativa de producción del piloto; sin cambios en migraciones, `app/`, `supabase/functions/`, gates ni ADR. Sin secretos reales. `docs/02` intacto.

## 1. Resumen ejecutivo

Se elaboró el **Runbook de Operación de HIDRIA-ECT** para la producción del piloto: arquitectura, despliegue del Worker con static assets, checklist post-deploy, dominio/SSL, perímetro WAF, operación de Supabase (hook de Auth, URLs, alta de usuarios y bootstrap del administrador), respaldo/restauración con la línea base m61, mitigación del plan FREE, seguridad operativa y monitoreo.

**Opción elegida:** el runbook completo vive en **`docs/09-Runbook-de-Operacion-HIDRIA-ECT.md`**; **`docs/07` §7** es ahora el **resumen de una página** y punto de entrada, con enlace a `docs/09`. El rollback que antes era §7 se conserva como **§7.1**; no se renumeraron las secciones §8–§11.

**Resultado:** el runbook cubre los 10 contenidos obligatorios, está escrito para ejecutarse sin conocimiento tácito, marca como **pendientes de confirmación PO** los datos que no están en el repositorio ni en la instrucción R1 y no contiene secretos. Se actualizó la cabecera/índice de `docs/07` (v1.1, 2026-12-22), se reubicaron 5.9.5/5.9.6/Estado de migraciones para que el documento sea coherente y se verificaron los enlaces internos de los documentos nuevos. CI en success: run `51152008996` (8/8 jobs).

## 2. Opción elegida y justificación (§7 vs docs/09)

Se eligió **`docs/09` + resumen en `docs/07` §7**:

- El contenido obligatorio reúne 10 procedimientos con comandos, rutas de dashboard, SQL de bootstrap, checklists, verificación de WAF y restauración; integrarlo completo en `docs/07` (que ya tiene ~43 KB y cubre plan, migraciones, respaldo, rollback y decisiones) volvería el documento largo y difícil de mantener.
- `docs/07` queda como documento rector (estrategia, línea base, resumen y navegación); `docs/09` es el manual operativo de consulta diaria. La instrucción R1 permite expresamente esta opción.
- `docs/07` §7 conserva una página de resumen con los valores críticos, enlaces y diagnóstico rápido; el rollback existente se mantiene en §7.1 para no romper la referencia operativa de rollback.

## 3. Archivos tocados

| Archivo | Cambio |
|---|---|
| `docs/09-Runbook-de-Operacion-HIDRIA-ECT.md` | **Nuevo.** Runbook completo (secciones 0–13). |
| `docs/07-Plan-de-Migracion-y-Despliegue-HIDRIA-MD-OHI.md` | Cabecera a v1.1 (2026-12-22), índice, stack Worker, dependencia docs/09; §7 convertido en resumen del runbook con enlace a docs/09; rollback a §7.1; nota Worker; reubicación de 5.9.5/5.9.6/Estado de migraciones; actualización de referencia interna de backup/rollback. |
| `coding_team_report42.md` | Este informe. |

No se modificaron migraciones, `app/`, `supabase/functions/`, `docs/02`, gates ni ADR. Sin secretos reales.

## 4. Secciones documentadas (checklist de contenido obligatorio)

| # | Contenido obligatorio | Dónde quedó |
|---|---|---|
| 1 | Arquitectura de producción (diagrama ASCII; navegador → Cloudflare → Worker → Supabase; apex, app y workers.dev) | `docs/09` §1; resumen `docs/07` §7 |
| 2 | Procedimiento de despliegue de la app (build vars, commands, advertencia monorepo, root, wrangler.jsonc) | `docs/09` §2; resumen `docs/07` §7 y §6.1 |
| 3 | Post-deploy checklist (`/` 200, `/ivoh` 200, `/sw.js` text/javascript, login, consola) | `docs/09` §3; resumen `docs/07` §7 |
| 4 | Dominio y SSL (Add Domain, Full strict, Edge Certificates, no apex) | `docs/09` §4; resumen `docs/07` §7 |
| 5 | Perímetro WAF (Bot Fight Mode, regla probes, rate limit, nota Host, verificación 403/eventos) | `docs/09` §5; resumen `docs/07` §7 |
| 6 | Supabase producción (hook ENABLED, URLs, invitación, bootstrap primer admin con CTE, rate limits) | `docs/09` §6; resumen `docs/07` §7 |
| 7 | Respaldo y restauración (m61, path, tamaño, SHA, workflow P1, frecuencia) | `docs/09` §7; resumen `docs/07` §7 |
| 8 | Mitigación plan FREE (pausa, actividad semanal + monitoreo, reactivación, revisión de plan) | `docs/09` §8; resumen `docs/07` §7 |
| 9 | Seguridad operativa (service_role prohibida, rotación §5.9.3, PSC_* placeholders) | `docs/09` §9; resumen `docs/07` §7 |
| 10 | Monitoreo (Security Analytics, Supabase Logs, estado del proyecto) | `docs/09` §10; resumen `docs/07` §7 |
| — | Diagnóstico rápido, pendientes PO, enlaces y control de cambios | `docs/09` §11–§13 |

## 5. Verificación de enlaces internos

Se ejecutó una comprobación automática de todos los enlaces relativos Markdown en `docs/09-Runbook-de-Operacion-HIDRIA-ECT.md` y en los enlaces nuevos de `docs/07`/este informe contra archivos existentes del repositorio. Resultado: **0 enlaces relativos rotos** (ver detalle en §8 de este informe, tras la última ejecución).

Enlaces clave verificados:

- `docs/07` ↔ `docs/09` (resumen y enlace al runbook completo).
- `docs/09` → `docs/04`, `docs/05`, `docs/06`, `docs/07`, `app/wrangler.jsonc`.
- `docs/09` → `P0`, `P1`, `P2`, `P3` y `coding_team_report42.md`.
- `docs/09` → workflows `p1-restore.yml` y `p2-ef11-13.yml`.
- `docs/09` → ADR-005, ADR-006, ADR-012.
- `docs/07` §7 → `docs/09`; `docs/07` §7.1 se conserva como rollback.

Los valores externos al repo (snapshot en `C:\Proyectos\hidria_backups`, release asset de GitHub, dashboard de Cloudflare/Supabase) no son enlaces Markdown y se documentan como rutas/ubicaciones. El release asset `snapshot-m61-20261217` y el workflow `p1-restore.yml` existían al cierre de P2/P1; si se elimina el release, la restauración local falla y debe regenerarse/verificarse (riesgo documentado).

## 6. Autoevaluación del gate (¿ejecutable sin conocimiento tácito?)

| Procedimiento | Pasos comprobados en el runbook | Resultado |
|---|---|---|
| Desplegar la app (nueva persona) | Precondiciones, valores de build, commands exactos, root directory, contenido de `app/wrangler.jsonc`, pasos del dashboard, rollback y checklist §3 | **Ejecutable.** Incluye la advertencia del monorepo y el fallo típico si se ejecuta Wrangler en la raíz; las variables se obtienen en Supabase y se cargan en el dashboard; no hay secretos en el repo. |
| Verificar el perímetro | Reglas exactas, ruta Bot Fight Mode, expression builder, prohibición de Host en rate limiting, sondas `/.env`/`/wp-login.php`, consulta de eventos en Security → Analytics, cambio controlado | **Ejecutable.** Distingue 403 de WAF y eventos; no pide carga contra producción; advierte que `workers.dev` no está cubierto por la zona. |
| Restaurar desde snapshot | Path, tamaño, SHA-256, asset, workflow `P1 Restore`, comando `gh workflow run`, pasos esperados, conteos y artefacto, criterios de fallo, diferencia entre verificación local y recuperación real | **Ejecutable.** Los conteos esperados (58 tablas/RLS, 61 migraciones, catálogos, 0 filas) están escritos; la recuperación real queda marcada como autorización PO/simulacro pendiente. |
| Operar Supabase (primer admin) | Ruta Add user auto-confirmado, CTE SQL con placeholders, pre/post checks, login, diagnóstico de claims, invitación y alta de perfiles | **Ejecutable** para bootstrap; la ruta exacta de invitación desde la app está marcada **pendiente de confirmación PO** porque el repo no contiene esa pantalla. |
| Reactivar plan FREE | Detección, procedimiento dashboard/API (endpoint P0), verificación, restauración si hay pérdida, registro | **Ejecutable** con el token en el gestor de secretos; no se imprime ni versiona. |

**Límite de la autoevaluación:** R1 es documentación; no se ejecutaron despliegues, cambios de WAF ni pruebas de producción. Las afirmaciones de estado (WAF configurado/verificado, hook activo, dominio production) provienen de la instrucción R1 y de la evidencia P0–P3 del repo; lo no confirmado se marcó como pendiente PO y no se presentó como hecho.

## 7. Desviaciones y decisiones

1. **Runbook en `docs/09`:** autorizado por la instrucción R1; `docs/07` §7 es resumen de una página + enlace. Rollback se conserva en §7.1 (no se renumeró §8–§11).
2. **Invitación desde la app:** la instrucción indica que el alta operativa se hace por invitación desde la app; en la revisión R1 no se localizó una pantalla de invitación en `app/src`. El runbook documenta la vía administrativa ejecutable (Authentication → Users → Invite/Add user) y marca la ruta exacta de UI como **pendiente de confirmación PO**; no se inventó un flujo.
3. **Detalles no presentes en repo/instrucción:** destinos de alerta, guardia, fecha de revisión de plan, respaldo/versionado R2, callback extra de Auth, estado del dominio y actividad semanal exacta se marcan como **pendiente de confirmación PO**. No se inventaron valores.
4. **Limpieza documental:** se reubicaron 5.9.5/5.9.6/Estado de migraciones (estaban después de “Fin del plan” por ediciones P2) para que la secuencia sea legible; se actualizó la referencia interna de “backup previo (§7)” a §7.1 y la de secretos a §5.4. Sin cambios de contenido funcional.
5. **`workers.dev`:** se documenta como respaldo y se advierte que no pasa por el WAF de la zona; no se afirma que esté protegido. La política definitiva de exposición queda pendiente PO.
6. **Sin verificación productiva nueva:** no se ejecutaron sondas WAF/dominio/Auth en R1 para no tocar producción; se documenta el estado informado y los pasos para verificarlo.

## 8. Verificación de enlaces (salida)

Se ejecutó un chequeo con Python que extrae enlaces Markdown relativos de `docs/09-Runbook-de-Operacion-HIDRIA-ECT.md` (y los nuevos enlaces de `docs/07`/este informe) y comprueba la existencia del archivo destino resolviendo respecto al archivo fuente:

```text
links_checked 17
broken 0
RESULTADO: 0 enlaces relativos rotos
```

Destinos verificados en `docs/09` (todos existentes):

- `07-Plan-de-Migracion-y-Despliegue-HIDRIA-MD-OHI.md` (dos enlaces), `04-Contratos-API-y-Tablas-de-Decision-HIDRIA-MD-OHI.md`, `05-Plan-de-Pruebas-HIDRIA-MD-OHI.md`, `06-Gobernanza-y-Privacidad-HIDRIA-MD-OHI.md`.
- `../hidria_coding_team/reports/P0_verificacion_produccion.md`, `P1_restauracion_supabase_local.md`, `P2_despliegue_ef11_ef13.md`; `../coding_team_report41.md`; `../coding_team_report42.md`.
- `../.github/workflows/p1-restore.yml`, `../.github/workflows/p2-ef11-13.yml`; `../app/wrangler.jsonc`.
- `../hidria_coding_team/decisions/ADR-005-claims-grants-y-correcciones.md`, `ADR-006-realtime-y-consistencias.md`, `ADR-012-ef08-presign-membresia-ttl.md`.
- `docs/07` → `./09-Runbook-de-Operacion-HIDRIA-ECT.md`.

Los enlaces a archivos externos al repo no se comprueban como archivos locales; el release asset y el snapshot se documentan con su ruta/etiqueta y deben existir en la operación real.

## 9. Riesgos residuales

| Riesgo | Mitigación documentada |
|---|---|
| `workers.dev` no cubierto por WAF de zona | Usar solo como respaldo; no publicitar como URL principal; confirmar política PO. |
| Invitación desde app no localizada en repo | Documentar la vía Auth Admin y confirmar ruta con PO; no inventar UI. |
| Hook de Auth desactivado por error | Procedimiento §6.1 y diagnóstico; el runbook prohíbe desactivarlo. |
| Dominio/certificado no verificado en R1 | Checklist §3/§4; confirmar estado en dashboard antes de declarar listo. |
| Pausa plan FREE | Actividad semanal + monitoreo + reactivación §8; revisión de plan antes de escalar. |
| Snapshot fuera de Git / asset de release | Mantener copia local + release; verificar SHA; restaurar antes de migrar; riesgo de pérdida del release. |
| R2 no incluido en snapshot | Documentado; versionado/lifecycle y respaldo R2 pendientes PO. |
| PSC/certificación y claves EF-11 pendientes | Placeholders y dependencias PO; no inventar secretos. |
| Alertas/guardia sin definir | Pendiente PO; registro manual semanal como evidencia mínima. |
| Deriva del runbook | Control de cambios §13; actualizar en cada cambio de dominio/WAF/Auth/Worker/línea base. |

## 10. Pasos pendientes del Product Owner

1. Confirmar la pantalla/flujo de **invitación desde la app** y responsable de invitar.
2. Definir destinos de **alertas**, guardia y umbrales.
3. Fijar día/hora/responsable de **actividad semanal** y de snapshots semanales.
4. Fijar fecha de **revisión de plan** previa a escalar.
5. Contrato **PSC** y secretos `PSC_*`; activación controlada de `NOM151_ENABLED` (hoy false).
6. Claves OB3 de EF-11 (`BADGE_SIGNING_PRIVATE_KEY`, `BADGE_SIGNING_PUBLIC_KEY`).
7. **R2:** versionado/lifecycle y respaldo; no está en el snapshot.
8. Confirmar `app.hidriaect.com` activo, certificado y política de exposición de `workers.dev`.
9. Ruta de callback/redirect adicional si la requiere invitación/recuperación.

## 11. Gate R1

| Criterio | Estado |
|---|---|
| Runbook con los 10 contenidos obligatorios | Cumplido (`docs/09` §1–§10; resumen `docs/07` §7) |
| Arquitectura ASCII con apex/app/workers.dev | Cumplido |
| Procedimiento de despliegue con advertencia monorepo y wrangler | Cumplido |
| Checklist post-deploy medible | Cumplido |
| Dominio/SSL y WAF con nota Host | Cumplido |
| Supabase hook, URLs, invitación, bootstrap con CTE | Cumplido; invitación UI pendiente PO |
| m61/snapshot/SHA/restore/frecuencia | Cumplido |
| Plan FREE mitigación y reactivación | Cumplido |
| Seguridad y monitoreo | Cumplido |
| Sin secretos/migraciones/cambios funcionales; docs/02 intacto | Cumplido |
| Cabecera/índice docs/07 actualizados | Cumplido (v1.1; índice; §7/§7.1) |
| Enlaces internos verificados | Cumplido (0 rotos) |
| Un solo PR; CI | PR #144; CI en success: run `51152008996` (8/8 jobs) |
| BD=61; sin migraciones/cambios funcionales; docs/02 intacto | Cumplido (`docs/02` SHA-256 `2A7B6F8888040990B109F580F6BE50F7F03BF7D9FF7B2299D7BD50BC85442CB5`) |
