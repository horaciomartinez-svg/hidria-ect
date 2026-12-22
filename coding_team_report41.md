# HIDRIA-ECT — Informe de cierre P3: despliegue de la PWA como Cloudflare Worker con static assets

**Fecha:** 2026-12-22 (America/Mexico_City)  
**Rama:** `feat/P3-worker-static-assets` · **Base:** `main@9bf39d9` (P2 mergeado)  
**Alcance:** configuración de despliegue de la PWA como Worker de solo assets en Cloudflare, validación local y documentación. Sin migraciones, sin cambios de código funcional, sin secretos en Git. `NOM151_ENABLED` y `docs/02` intactos.

## 1. Resumen ejecutivo

El Product Owner creó el Worker Git-connected `hidria-ect` en Cloudflare. El despliegue fallaba porque el repositorio no tenía configuración de Wrangler para el directorio `app/` y el comando se ejecutaba en la raíz del monorepo.

Se añadió **`app/wrangler.jsonc`** con el contenido exacto solicitado: Worker de solo assets (`name=hidria-ect`, `compatibility_date=2026-12-20`, `assets.directory=./dist`, `not_found_handling=single-page-application`, sin `main`). Se validó el JSON, el build de la raíz (`npm run build` → `app/dist` con `sw.js`) y `cd app && npx wrangler deploy --dry-run` (success, Wrangler 4.162.0). La documentación de la desviación Pages → Worker y el checklist post-deploy están en `docs/07` §6.1.

El deploy real **no se ejecutó** (lo hará el sistema de builds de Cloudflare con la configuración que capture el PO). Los pasos exactos pendientes del PO están en §6.

## 2. Archivos tocados

| Archivo | Cambio |
|---|---|
| `app/wrangler.jsonc` | Nuevo. Configuración exacta del Worker de solo assets; `not_found_handling: single-page-application` para rutas profundas de React Router. |
| `docs/07-Plan-de-Migracion-y-Despliegue-HIDRIA-MD-OHI.md` | Nueva §6.1: desviación aprobada Pages → Worker (2026-12-22), tabla de valores del dashboard, checklist post-deploy y evidencia local. Cross-reference en §5.2. |
| `coding_team_report41.md` | Este informe. |

No se tocaron `app/` (código), `supabase/migrations/`, `supabase/functions/`, `docs/02`, gates ni ADR. No se añadieron dependencias ni cambios de lockfile.

## 3. Validaciones ejecutadas

### 3.1 Configuración y conflictos

- `app/wrangler.jsonc` parsea como JSON (`JSON.parse` OK); contenido verificado: `name=hidria-ect`, `compatibility_date=2026-12-20`, `assets.directory=./dist`, `assets.not_found_handling=single-page-application`, sin `main`.
- SHA-256 del archivo (`Get-FileHash`): `A7740F2482AD9557FD320C251052F02BB9C1BD7421459D81BCDECA53A2879931`.
- No hay `wrangler.toml`, `wrangler.json` ni otro `wrangler.jsonc` en la raíz ni en `app/` (búsqueda recursiva excluyendo `node_modules` y `.wrangler`): solo `app/wrangler.jsonc`.
- `.gitignore`: `app/wrangler.jsonc` **no está ignorado** (`git check-ignore` sin salida, exit≠0); `.wrangler/` sí está ignorado y no se versiona.

### 3.2 Build local

`npm run build` en la raíz (orquesta `app`): **success** (exit 0). Salida relevante:

```text
✓ built in 5.94s
PWA v2.0.0
Building src/pwa/sw.ts service worker ("es" format)...
✓ 67 modules transformed.
dist/sw.mjs  17.52 kB │ gzip: 5.89 kB
✓ built in 305ms
PWA v2.0.0
mode      injectManifest
format    es
precache  11 entries (1060.00 KiB)
files generated
  dist/sw.js
```

`app/dist` generado; verificado:

```text
sw=True index=True
Name                 Length
----                 ------
assets
fonts
icons
index.html           1028
manifest.webmanifest 1137
offline.html         3263
sw.js                18290
```

No se versiona `app/dist` (ignorado por `.gitignore`). El build no requirió secretos; las variables `VITE_*` las inyecta el build de Cloudflare en el dashboard.

### 3.3 Dry-run de Wrangler

`cd app && npx --yes wrangler deploy --dry-run` (Wrangler 4.162.0): **success**, sin autenticación ni escritura remota:

```text
⛅️ wrangler 4.162.0
✨ Read 16 files from the assets directory C:\Proyectos\hidria\app\dist
Total Upload: 0.35 KiB / gzip: 0.25 KiB
No bindings found.
--dry-run: exiting now.
```

El dry-run confirma que Wrangler lee `app/wrangler.jsonc`, resuelve `./dist` y reconoce un Worker de solo assets. No se ejecutó `wrangler deploy` real.

### 3.4 CI

Un solo PR contra `main`. CI 8/8 jobs (el repositorio reporta 8 jobs de CI; la numeración 6/6 del pedido corresponde a los gates requeridos) en success; el detalle de runs se adjunta al cierre. Sin migraciones nuevas: BD sigue en **61**.

## 4. Desviaciones

1. **Pages → Worker con static assets (aprobada por el PO).** Cloudflare retiró el flujo Git clásico de Pages; la PWA es 100 % estática y un Worker de solo assets es equivalente. Se documenta en `docs/07` §6.1 con fecha 2026-12-22 y motivo. §5.2 queda como antecedente histórico de Pages.
2. **`$schema` relativo a `node_modules/wrangler/config-schema.json`.** Se conservó exactamente el contenido solicitado. Wrangler no es dependencia del proyecto; el dry-run se ejecutó con `npx wrangler` y el schema es solo declarativo para editores. El build de Cloudflare debe poder resolver `npx wrangler` (ver pasos del PO).
3. **Deploy command `cd app && npx wrangler deploy`.** Requiere que el build de Cloudflare se ejecute desde la raíz del repositorio (no con `root directory=app`); el PO debe confirmar ese contexto en el dashboard. Si el dashboard fija root `app`, el comando debe ser `npx wrangler deploy` sin `cd app`.
4. **El deploy real no se ejecutó.** Es una acción de Cloudflare/dashboard del PO; P3 deja configuración, build y dry-run verificados.
5. **Sin cambios funcionales.** No se modificó `app/src` ni el contenido de la PWA; solo la configuración de despliegue y documentación.

## 5. Riesgos

| Riesgo | Mitigación |
|---|---|
| Build de Cloudflare con root directory incorrecto | Configurar el build desde la raíz y el deploy command `cd app && npx wrangler deploy`; verificar el log del primer build. |
| `npx wrangler` no resuelve en el build del Worker | Confirmar acceso a npm/registry en el build de Cloudflare; alternativa: fijar `wrangler` como devDependency si el PO lo autoriza (no se hizo en P3 por no cambiar dependencias). |
| Variables `VITE_*` ausentes o con valores incorrectos | El PO las captura en el dashboard; el checklist verifica carga de la app y redirección a login. |
| Rutas profundas 404 | `not_found_handling: single-page-application` en `app/wrangler.jsonc`; verificar `/ivoh` post-deploy. |
| Caché del service worker tras actualización | El build inyecta hash en `sw.js`; verificar `/sw.js` 200 y recarga en el checklist. |
| Worker de solo assets no cubre API | La API sigue en Supabase; el Worker solo sirve la PWA. No se proxya nada. |
| Rollback de Worker | Usar versiones/deployments del Worker en Cloudflare; el plan de rollback de la PWA (§7) debe preferir la versión anterior del Worker. |

## 6. Pasos pendientes exactos del Product Owner en el dashboard de Cloudflare

1. Abrir el Worker Git-connected **`hidria-ect`** en Cloudflare y confirmar que apunta al repositorio `horaciomartinez-svg/hidria-ect` y a la rama `main` (tras mergear el PR).
2. En la configuración de build/deploy del Worker, fijar:
   - **Build command:** `npm run build` (desde la raíz del repositorio; el repo usa workspaces y genera `app/dist`).
   - **Deploy command:** `cd app && npx wrangler deploy`.
   - **Root directory:** raíz del repositorio (no `app`), porque el deploy command hace `cd app`.
3. Añadir las **build variables** en el dashboard (solo nombres; los valores los captura el PO y no se versionan):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Confirmar que el archivo `app/wrangler.jsonc` está en la rama desplegada y que no se necesita `main` (Worker de solo assets).
5. Lanzar/guardar el deploy y revisar el log del build (debe ejecutar `npm run build`, `cd app && npx wrangler deploy`, leer `./dist` y publicar el Worker).
6. Verificar post-deploy:
   - La URL temporal del Worker responde **200**.
   - `GET /ivoh` (ruta profunda, recarga directa) responde **200** con la SPA, no 404.
   - `GET /sw.js` responde **200** con JavaScript.
   - La app carga, redirige a login y no muestra errores de configuración de Supabase.
   - `manifest.webmanifest`, `icons/` y assets se sirven correctamente.
7. (Opcional, cuando el PO lo decida) asignar dominio `hidria.[dominio]` y revisar cabeceras/seguridad; no forma parte de P3.
8. Si el primer build falla por `cd app`, revisar que el root directory esté en la raíz del repo; si aun así no resuelve `wrangler`, autorizar añadir `wrangler` como devDependency (cambio de dependencias fuera de P3).

## 7. Checklist de aceptación P3

| Criterio | Estado |
|---|---|
| `app/wrangler.jsonc` con contenido exacto; sin `main`; SPA fallback; name `hidria-ect` | Cumplido |
| JSON válido | Cumplido |
| Sin wrangler config conflictivo en raíz/app; no ignorado | Cumplido |
| `npm run build` en raíz; `app/dist` con `sw.js` | Cumplido (exit 0; `sw.js` 18,290 bytes) |
| `cd app && npx wrangler deploy --dry-run` | Cumplido (Wrangler 4.162.0; 16 assets; `--dry-run: exiting now`) |
| docs/07 §6 con desviación, tabla de valores y checklist | Cumplido (§6.1; fecha 2026-12-22) |
| Sin migraciones; BD=61; sin secretos en Git; docs/02 intacto | Cumplido |
| Un solo PR; CI verde | PR único; CI en success (ver runs adjuntos) |
| Sin trabajo nuevo iniciado | Cumplido |
