# HIDRIA-ECT — Runbook de Operación (producción piloto)

**Documento:** 09 · **Versión:** 1.2 · **Fecha:** 2026-12-23  
**Cambio v1.2:** §2.4 actualizado: decisión PO #10 ejecutada — preview builds deshabilitados desde el dashboard.  
**Entorno:** producción del piloto (SDFI · SRHDS · UCI)  
**Proyecto Supabase:** `zucalshlfcxejpukshxl` (us-east-1, PostgreSQL 17, plan FREE)  
**Aplicación:** `https://app.hidriaect.com` · **Respaldo:** `https://hidria-ect.horacio-martinez.workers.dev`  
**Línea base de datos:** migración **m61** (snapshot m61 del 2026-12-17)  
**Documento rector:** [`07-Plan-de-Migracion-y-Despliegue-HIDRIA-MD-OHI.md`](./07-Plan-de-Migracion-y-Despliegue-HIDRIA-MD-OHI.md) §7 (resumen y navegación).

> **Uso y seguridad.** Este runbook es el procedimiento operativo detallado; el plan `docs/07` conserva la estrategia, el resumen del runbook (§7), el rollback (§7.1) y la declaración de producción (§5.9). Todos los valores entre `<...>` son **placeholders** que captura el Product Owner (PO) o el operador autorizado en el dashboard o en el gestor de secretos. **Ningún token, contraseña, clave real ni correo real se pega en este documento, en Git, en capturas o en reportes.** Las ubicaciones se indican por nombre; los valores nunca se imprimen.

---

## 0. Convenciones y roles

- **PO:** Product Owner. Autoriza cambios de producción, activa flags, decide plan y aprueba accesos.
- **UCI:** equipo técnico de Universidades y Centros de Innovación. Ejecuta despliegues, monitoreo y restauración.
- **SDFI / SRHDS:** Coordinación institucional. Autoriza altas reales y valida el piloto.
- **Pendiente de confirmación PO:** dato no presente en el repositorio ni en la instrucción R1; se marca así y no se inventa.
- Los comandos se muestran para bash/Linux o GitHub Actions. En Windows/PowerShell usar `curl.exe` o la terminal equivalente; los resultados esperados no cambian.
- Las rutas de dashboard pueden variar ligeramente de nombre entre versiones de Cloudflare o Supabase; se indica el nombre visible usado en el piloto (`Workers & Pages`, `Security`, `Authentication`, etc.). Si una pantalla cambió, buscar por el nombre de la regla/sección indicado, no improvisar valores.

---

## 1. Arquitectura de producción

```text
                         [ Navegador / PWA ]
                                 │  HTTPS
                                 ▼
                 ┌──────────────────────────────────────┐
                 │ Cloudflare · zona hidriaect.com      │
                 │ DNS + CDN + TLS + WAF + rate limit   │
                 └──────────────────────────────────────┘
                    │                         │
   app.hidriaect.com│                         │hidriaect.com (apex)
                    ▼                         ▼
      ┌──────────────────────────┐   ┌────────────────────────────┐
      │ Worker hidria-ect        │   │ Página institucional       │
      │ static assets de app/dist│   │ (NO conectada al Worker)   │
      │ (Git main; wrangler.jsonc)│   └────────────────────────────┘
      │ SPA fallback (/ivoh, ...)│
      └──────────────────────────┘
                    │  VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY
                    │  (anon/public; nunca service_role)
                    ▼
   ┌──────────────────────────────────────────────────────────────┐
   │ Supabase · zucalshlfcxejpukshxl (us-east-1, plan FREE)        │
   │  Auth: ES256/JWKS + custom_access_token_hook (claims)         │
   │  Postgres + RLS · Storage (R2 documental) · 13 Edge Functions │
   └──────────────────────────────────────────────────────────────┘
        ▲
        │ respaldo de acceso a la app:
        │ https://hidria-ect.horacio-martinez.workers.dev
```

| Componente | Configuración / responsabilidad |
|---|---|
| Apex `hidriaect.com` | **Reservado para la página institucional**. No conectar al Worker ni usar como URL de la app. |
| `app.hidriaect.com` | URL de producción de la PWA; Worker `hidria-ect`; tráfico proxied por Cloudflare (WAF/CDN/TLS). |
| `hidria-ect.horacio-martinez.workers.dev` | URL temporal del Worker; **respaldo**. No es la URL principal; el tráfico por `workers.dev` no pasa por la zona/WAF de `hidriaect.com` y debe tratarse como superficie adicional a proteger. |
| Worker `hidria-ect` | Solo static assets de `app/dist`; sin `main`; `not_found_handling: single-page-application`; se despliega desde Git (`main`). |
| Supabase Auth | Login email+contraseña; JWT ES256; hook `public.custom_access_token_hook` aporta `organization_id`, `tenant_id` y `global_role`. |
| Supabase Postgres/RLS | 58 tablas públicas con RLS; línea base m61; datos reales del piloto. |
| Supabase Storage/R2 | Documentos y reportes privados; R2 no se incluye en el snapshot de Postgres. |
| Edge Functions | 13/13 desplegadas; EF-13 permanece fail-closed con `NOM151_ENABLED=false` hasta contrato PSC. |

**Frontera de confianza:** el navegador solo conoce la URL pública y la clave anon/public; la `service_role` y los secretos de EF viven exclusivamente en Supabase/gestor de secretos. El Worker no ejecuta lógica de negocio ni proxya la API.

---

## 2. Procedimiento de despliegue de la aplicación (Worker con static assets)

### 2.1 Precondiciones

- Acceso al repositorio `horaciomartinez-svg/hidria-ect` y a la rama `main`.
- Worker Git-connected **`hidria-ect`** creado por el PO en Cloudflare.
- Cuenta Cloudflare con el Worker y la zona `hidriaect.com`; el PO debe tener permisos de edición de build/deploy.
- Variables de build cargadas en el dashboard (no en Git): `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
- `app/wrangler.jsonc` presente en la rama a desplegar (ver §2.2).

### 2.2 Valores de build y deploy

| Campo | Valor |
|---|---|
| Build command | `npm run build` |
| Deploy command | `cd app && npx wrangler deploy` |
| Root directory | `/` (raíz del monorepo) |
| Archivo de configuración | `app/wrangler.jsonc` |
| Build variable | `VITE_SUPABASE_URL` (nombre; valor desde Supabase → Project Settings → API) |
| Build variable | `VITE_SUPABASE_ANON_KEY` (nombre; clave **anon/public**, nunca `service_role`) |

**Dónde obtener los valores (sin copiarlos a Git):** Supabase Dashboard del proyecto `zucalshlfcxejpukshxl` → **Project Settings → API** (o sección equivalente de API keys). Copiar la URL del proyecto y la clave pública **anon/public** en los campos de build variables del Worker. En dashboards recientes la clave pública puede rotularse como *publishable*; usar la clave pública, nunca la clave secreta/`service_role`. Los valores se pegan directamente en el dashboard de Cloudflare; no se versionan.

**Advertencia de monorepo:** el repositorio es monorepo y el Worker vive en `app/`. Ejecutar Wrangler desde la raíz (`npx wrangler deploy`) falla con el error de detección de aplicación (`application detection logic`). El comando correcto es **`cd app && npx wrangler deploy`**; el build sí se ejecuta desde la raíz (`npm run build`), porque orquesta los workspaces y genera `app/dist`.

`app/wrangler.jsonc` (contenido vigente, P3):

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

- **Sin `main`:** el Worker es de solo assets; la PWA es estática.
- `not_found_handling: single-page-application`: obligatorio para que `/ivoh` y demás rutas profundas de React Router no devuelvan 404 al recargar.
- `name` debe coincidir con el Worker `hidria-ect` del dashboard.
- No crear/editar un `wrangler.toml` o `wrangler.json` que compita con este archivo; `app/wrangler.jsonc` está versionado y no ignorado.

### 2.3 Pasos de despliegue (Git build del Worker)

1. Verificar que el commit a desplegar está en `main` y que se cumplen los gates de CI del repositorio.
2. En Cloudflare: **Workers & Pages → hidria-ect**. Confirmar que el Worker está conectado a `horaciomartinez-svg/hidria-ect` y a la rama `main`.
3. En la configuración de build/deploy, fijar: Root directory `/`; Build command `npm run build`; Deploy command `cd app && npx wrangler deploy`.
4. En **Settings → Build variables** (o la sección de variables de entorno del build) del Worker, cargar `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` con los valores del proyecto Supabase. No cargar `service_role`, `SUPABASE_SERVICE_ROLE_KEY`, ni claves de R2/PSC.
5. Disparar el deploy (trigger del repositorio o botón **Deploy** del Worker). Revisar el log: debe ejecutar `npm run build`, entrar a `app` y ejecutar `wrangler deploy`, leyendo `./dist` y publicando assets.
6. Aplicar el checklist de §3 y el checklist de WAF de §5.3. Si falla el build, corregir configuración del dashboard; no cambiar código de la PWA sin PR y autorización.
7. Registrar fecha, commit desplegado, responsable y resultado en el registro de despliegues. El Worker conserva versiones; para rollback ver `docs/07` §7.1.

**Validación local antes del PR (sin desplegar):** `npm run build` en la raíz; `cd app && npx wrangler deploy --dry-run`. El dry-run no requiere autenticación de Cloudflare y debe leer los assets de `app/dist` y terminar sin publicar (evidencia P3 en `coding_team_report41.md`). No usar el dry-run como sustituto del checklist post-deploy.

**Prohibición:** no ejecutar `wrangler deploy` desde la raíz, no añadir `service_role` a las build variables y no versionar `app/dist`, `.wrangler/` ni archivos `.env`.

### 2.4 Preview builds de Cloudflare en PRs (check externo, no bloqueante)

El check **`Workers Builds: hidria-ect`** lo publica la GitHub App de Cloudflare, **no un workflow de este repositorio**. Desde que el Worker quedó Git-connected (PR #143), Cloudflare crea un preview build por cada rama/PR distinto de `main`, aunque el PR sea documental o no modifique `app/`. Por eso el check apareció también en PRs como #143, #144, #145 y #146.

**Decisión PO #10 — EJECUTADA (2026-12-23).** El PO deshabilitó los preview builds de `hidria-ect` en el dashboard: **Workers & Pages → hidria-ect → Settings → Builds → Previews Base → «Builds for Preview branches» apagado**. El trigger de producción (rama `main`) quedó intacto. **Efecto esperado:** el check `Workers Builds: hidria-ect` ya no aparece en PRs nuevos y el build de producción de `main` no se afecta. Los checks de preview de PRs anteriores (#143–#146) permanecen como historial en `failure`; no se reinterpretan ni se vuelven a ejecutar.

**Por qué falló (contexto histórico).** `app/wrangler.jsonc` es un Worker de solo assets y no incluye un bloque `previews`. Mientras los previews estuvieron habilitados, en ramas no productivas Workers Builds ejecutaba `npx wrangler preview`; sin el bloque `previews`, ese comando fallaba con un error de configuración. El preview ignoraba además el root y los watch paths del Worker, así que también se disparaba en cambios solo documentales. No es un fallo de `npm run build`, del Worker de producción ni de la CI de GitHub Actions. El log del build no es accesible desde el repositorio con las credenciales de Wrangler disponibles; la conclusión se sostiene en la configuración versionada, en el historial de checks (#143–#146 con preview en `failure`) y en el comportamiento documentado de Workers Builds ([issue de Cloudflare](https://github.com/cloudflare/developer-platform/issues/75)).

**Qué no hacer.** No añadir el bloque `previews` ni modificar `app/wrangler.jsonc` en un PR documental: habilitaría despliegues de preview no autorizados y está fuera del alcance del Worker de solo assets. No ejecutar `wrangler preview` desde local.

**Cómo tratarlo.** Con la decisión #10, los PRs nuevos **no deben mostrar** el check `Workers Builds: hidria-ect`; si reaparece, revisar en el dashboard que «Builds for Preview branches» siga apagado y que no se hayan vuelto a habilitar los previews. En los PRs históricos el check puede ignorarse: no bloquea el merge y no forma parte de la CI del repositorio. La compuerta es la CI de GitHub Actions (8/8 jobs) y el despliegue de producción se valida con el build de `main` y los checklists §2.3 y §3. La lógica `docs-only` de `.github/workflows/ci.yml` y `scripts/ci/docs-only.sh` no puede omitir este check porque es externo a Actions.

**Para eliminar el ruido (decisión PO #10) — EJECUTADA:** el PO ya ejecutó la deshabilitación de preview builds en el dashboard el **2026-12-23** (Settings → Builds → Previews Base → «Builds for Preview branches» apagado). El trigger de producción de `main` permanece intacto; el build de producción no se ve afectado. Habilitar previews reales requeriría agregar el bloque `previews` en `app/wrangler.jsonc` en un PR separado y autorizado; no se realizó en este ciclo.

---

## 3. Checklist post-deploy

Ejecutar con el dominio de producción (`https://app.hidriaect.com`). Si el dominio aún no está activo, usar la URL temporal como respaldo y registrar que el dominio queda pendiente; no declarar producción completa sin el checklist sobre el dominio.

| # | Verificación | Comando / acción | Esperado |
|---|---|---|---|
| 1 | Raíz responde | `curl -sS -o /dev/null -w '%{http_code}\\n' https://app.hidriaect.com/` | `200` |
| 2 | Ruta profunda React Router | `curl -sS -o /dev/null -w '%{http_code}\\n' https://app.hidriaect.com/ivoh` | `200` (shell SPA, no 404) |
| 3 | Service worker | `curl -sS -o /dev/null -w '%{http_code} %{content_type}\\n' https://app.hidriaect.com/sw.js` | `200 text/javascript` (o `application/javascript`; verificar que sea JS y no HTML) |
| 4 | Manifest | `curl -sS -o /dev/null -w '%{http_code}\\n' https://app.hidriaect.com/manifest.webmanifest` | `200` |
| 5 | Login real | Abrir `https://app.hidriaect.com`, iniciar sesión con un usuario real autorizado y contraseña; observar redirección | Redirige al panel; no queda en login ni muestra “claims inválidos” |
| 6 | Consola del navegador | DevTools → Console/Network en login y panel | Sin errores de Supabase/configuración; sin 401/403 inesperados de Auth/PostgREST |
| 7 | Assets | Recargar con DevTools; comprobar JS/CSS/fonts/icons | 200; sin 404 de assets |
| 8 | WAF | Ver §5.3 (`/.env` y `/wp-login.php` → 403; evento en Security → Analytics) | 403 y evento de la regla |
| 9 | HTTPS | `curl -sSI https://app.hidriaect.com/` | Respuesta HTTPS válida; certificado emitido por Cloudflare para el dominio |
| 10 | Registro | Anotar commit, fecha, responsable, URL y resultado | Entrada en registro de despliegues |

**Fallos frecuentes:**

- `/ivoh` 404 → falta `not_found_handling` o no se desplegó el `app/wrangler.jsonc` correcto; corregir y redeploy.
- `/sw.js` devuelve HTML o 404 → el deploy no está sirviendo `app/dist`; revisar Deploy command/root directory y logs del build.
- Login con “claims inválidos” → revisar hook de Auth (§6.1) y que el usuario tenga `profiles` con `organization_id` y `global_role` válidos (§6.3/§6.4).
- 403 en rutas legítimas → revisar evento/regla WAF antes de desactivar; ver §5.
- Pantalla en blanco con errores de Supabase → faltan o son incorrectas las build variables `VITE_*`; no poner `service_role`.

---

## 4. Dominio y SSL

**Objetivo:** servir la PWA en `app.hidriaect.com` con TLS de Cloudflare, sin tocar el apex `hidriaect.com`.

1. Confirmar que la zona `hidriaect.com` está activa en Cloudflare y que el Worker `hidria-ect` ya responde por su URL temporal. El apex queda reservado para la página institucional: **no** agregar el apex al Worker.
2. En Cloudflare: **Workers & Pages → hidria-ect → Domains → Add Domain**.
3. Escribir el subdominio **`app`** (el dominio completo queda `app.hidriaect.com`) y confirmar. Cloudflare crea/valida el registro DNS proxied y emite el certificado; esperar a que el estado del dominio sea activo.
4. En **SSL/TLS → Overview**, seleccionar **Full (strict)**. No usar Flexible ni Full no estricto.
5. En **SSL/TLS → Edge Certificates**, verificar que el certificado cubra `app.hidriaect.com` y que la renovación automática esté activa. Registrar fecha de revisión y vencimiento; no se requiere instalar certificados manuales en el Worker.
6. Verificar DNS y respuesta:
   - `nslookup app.hidriaect.com` (o `dig +short app.hidriaect.com`) apunta a Cloudflare (proxy).
   - `curl -sS -o /dev/null -w '%{http_code}\\n' https://app.hidriaect.com/` → `200`.
   - El certificado presentado corresponde a `app.hidriaect.com` y no hay advertencias del navegador.
7. Repetir el checklist §3 sobre el dominio. No conectar el apex; si la página institucional requiere su propio host, se administra por separado y no debe apuntar al Worker.
8. **Retiro/rollback de dominio:** si el dominio debe retirarse, quitar el dominio del Worker y el registro DNS correspondiente solo con autorización; mantener la URL temporal como respaldo. No borrar la zona ni el apex institucional.

**Estado del dominio:** el dominio de producción es `app.hidriaect.com`; confirmar en el dashboard que el dominio está agregado y activo. Cualquier paso no completado se registra como **pendiente de confirmación PO**; no se documenta como hecho.

---

## 5. Perímetro WAF (configurado y verificado el 2026-12-22)

El perímetro se configuró en la zona `hidriaect.com`. Las reglas de zona aplican al tráfico proxied por Cloudflare (el dominio de la app). La URL `*.workers.dev` es un respaldo y **no** está cubierta por las reglas de la zona; no debe usarse como URL principal ni como excusa para omitir el WAF.

### 5.1 Reglas configuradas

| # | Regla | Configuración | Notas |
|---|---|---|---|
| 1 | **Bot Fight Mode** | **ON** | Cloudflare Dashboard → **Security → Settings** → Bot Fight Mode. |
| 2 | **HIDRIA - Bloqueo probes y rutas administrativas** | Acción **Block**; regla custom construida con **expression builder** | Condiciones **OR**: URI Path contains `.git` **OR** `.env` **OR** `.svn` **OR** `.htaccess` **OR** `.htpasswd` **OR** `wp-` **OR** `xmlrpc.php` **OR** `phpmyadmin`; **OR** Request Method equals `TRACE`. Usar el expression builder visual; no pegar una expresión cruda sin validarla. |
| 3 | **HIDRIA - Rate limit general app** | URI Path contains `/`; **100 requests / 10 seconds**; acción **Block**; duración **10 seconds** | Regla de rate limiting. **El campo Host no existe** en el builder de rate limiting ni como `http.request.host` (devuelve `unknown identifier`); usar siempre el **expression builder visual** y no intentar agregar Host. |

**Decisión de diseño:** la regla de rate limit es general para la app (URI Path contains `/`), porque el Worker es estático y la API de negocio vive en Supabase; no se intentó un rate limit por Host en esta capa. Si en el futuro se requiere un límite por host o por API, se diseña en otra capa (p. ej. Cloudflare API Shield/WAF o rate limit en Supabase/EF) con autorización y prueba; no se fuerza el campo Host inexistente.

### 5.2 Procedimiento de cambio (solo PO/UCI autorizados)

1. Registrar el motivo, la regla y la ventana; no cambiar reglas durante una ventana de uso del piloto sin autorización.
2. En **Security → WAF** (o la sección de reglas correspondiente) crear/editar la regla desde el **expression builder**; usar los nombres exactos de las reglas para localizarlas en eventos.
3. Revisar primero en modo de observación/simulación si la consola lo permite; si no, aplicar con ventana corta y monitorear eventos. No desactivar Bot Fight Mode ni la regla de probes sin autorización expresa.
4. Tras el cambio, verificar con las sondas de §5.3 y revisar Security → Analytics. Registrar el cambio y su motivo.

### 5.3 Verificación

Con el dominio de producción activo:

```bash
# Probes que deben quedar bloqueados por WAF (403)
curl -sS -o /dev/null -w 'probe /.env -> %{http_code}\\n' https://app.hidriaect.com/.env
curl -sS -o /dev/null -w 'probe /.git/config -> %{http_code}\\n' https://app.hidriaect.com/.git/config
curl -sS -o /dev/null -w 'probe /wp-login.php -> %{http_code}\\n' https://app.hidriaect.com/wp-login.php
```

Esperado: **403** en cada sonda. En **Security → Analytics / Events**, filtrar por la regla `HIDRIA - Bloqueo probes y rutas administrativas` y confirmar que los eventos corresponden a la regla (no solo a un 403 genérico). Verificar que la regla de rate limit aparece en la lista y que no hay 429 masivos inesperados; **no ejecutar pruebas de carga contra producción** para probar el límite. Si se hiciera una prueba controlada, debe ser autorizada y con ventana; no forma parte del runbook normal.

**Importante:** el WAF de zona no protege `*.workers.dev`. Si se comparte la URL temporal como respaldo, no publicarla como URL principal; cualquier exposición debe evaluarse como riesgo y mitigarse antes de compartirla. La disponibilidad de las reglas en `workers.dev` está pendiente de confirmación PO.

---

## 6. Supabase producción

**Proyecto:** `zucalshlfcxejpukshxl` (us-east-1, PostgreSQL 17, plan **FREE**).  
**Línea base:** m61; **13/13** Edge Functions desplegadas (EF-11 v3; EF-13 v6).  
**Regla:** el navegador solo usa la clave **anon/public**; la `service_role` nunca se expone, ni en build variables, ni en Git, ni en la PWA. El proyecto remoto es **solo producción**: no cargar datos sintéticos ni usuarios de prueba.

### 6.1 Auth hook (no desactivar)

El hook **Custom Access Token** debe permanecer **ENABLED** y apuntar a:

```text
public.custom_access_token_hook
```

Ruta típica: Supabase Dashboard → **Authentication → Hooks → Custom Access Token** (el nombre exacto de la pantalla puede variar). El hook lee `profiles` y añade al JWT los claims `organization_id`, `tenant_id` y `global_role`. **Sin él, el login falla con claims inválidos** (`AUTH_INVALID`/“claims inválidos”) aunque la contraseña sea correcta.

- No desactivar el hook para “probar” ni durante mantenimiento.
- No cambiar su función destino sin revisar la migración que la crea y los claims que espera la app.
- Si el login falla, revisar en este orden: estado del hook; existencia del perfil y su `organization_id`; que `profiles.global_role` sea un valor válido; que el usuario esté confirmado; que la contraseña sea correcta. No desactivar el hook como solución.
- Evidencia técnica del hook y claims: `hidria_coding_team/reports/P1_restauracion_supabase_local.md` y migraciones versionadas.

### 6.2 URL Configuration

Supabase Dashboard → **Authentication → URL Configuration**:

| Campo | Valor |
|---|---|
| Site URL | `https://app.hidriaect.com` |
| Redirect URL (dominio) | `https://app.hidriaect.com/**` |
| Redirect URL (respaldo) | `https://hidria-ect.horacio-martinez.workers.dev/**` |

Agregar además las URLs exactas que requiera el flujo de invitación/recuperación si no acepta el patrón `/**`; confirmar en el dashboard y no dejar `localhost` como Site URL de producción. La URL temporal se conserva como redirección de respaldo, no como Site URL. Cualquier ruta de callback adicional debe ser **pendiente de confirmación PO** si no está en esta lista.

### 6.3 Alta de usuarios: invitación operativa y bootstrap del primer administrador

**Invitación operativa (usuarios del piloto):** la instrucción del PO indica que el alta se hace por **invitación desde la aplicación**. El usuario invitado establece su contraseña y accede; debe existir un `profiles` con `organization_id` y `global_role` válidos antes de su primer acceso (si falta, el login falla cerrado por claims inválidos).

> **Verificación R1 (transparencia):** en este repositorio no se localizó una pantalla de invitación implementada en `app/src`; la invitación se gestiona desde Supabase Auth. La ruta exacta de invitación desde la UI queda **pendiente de confirmación PO**. Mientras se confirma, la vía administrativa ejecutable es **Authentication → Users → Invite user** (invitación por correo de Supabase Auth) o **Add user** con auto-confirmación para el bootstrap. No crear usuarios sintéticos en producción; no pegar contraseñas en este documento ni en el repo.

**Bootstrap del primer administrador (solo una vez, autorizado por PO):**

1. El PO autoriza el correo real del administrador y la organización inicial. No usar datos .invalid ni correos de prueba en producción.
2. En Supabase Dashboard → **Authentication → Users → Add user**. Capturar el correo real y una contraseña fuerte; activar **Auto Confirm User** (auto-confirmado). Crear el usuario y localizar su UUID en la lista (no hace falta copiarlo a Git).
3. En **SQL Editor** (rol administrativo, no el cliente), ejecutar el siguiente CTE sustituyendo los placeholders por los datos reales. El CTE inserta la organización y el perfil en una sola sentencia; el `auth.users` ya debe existir (paso 2).

```sql
-- Bootstrap del primer administrador institucional (ejecutar UNA vez, autorizado por PO).
-- Placeholders: <NOMBRE_ORGANIZACION>, <CORREO_ADMIN>, <NOMBRE_ADMIN>.
-- No ejecutar si el perfil del administrador ya existe; ver verificación previa.
with nueva_organizacion as (
  insert into public.organizations (name, org_type)
  values ('<NOMBRE_ORGANIZACION>', 'srhds')
  returning id
),
admin_auth as (
  select id, email
  from auth.users
  where email = '<CORREO_ADMIN>'
)
insert into public.profiles (
  user_id, organization_id, full_name, email, global_role
)
select
  a.id, o.id, '<NOMBRE_ADMIN>', a.email, 'admin_institucional'
from admin_auth a
cross join nueva_organizacion o
returning user_id, organization_id, global_role;
```

4. Verificar antes/después con SQL Editor:

```sql
-- Precheck: debe existir exactamente 1 usuario Auth con el correo y 0 perfiles para él.
select id, email, email_confirmed_at from auth.users where email = '<CORREO_ADMIN>';
select count(*) from public.profiles
 where user_id = (select id from auth.users where email = '<CORREO_ADMIN>');

-- Postcheck: perfil + organización + rol.
select p.user_id, p.email, p.full_name, p.global_role, o.name as organizacion, o.org_type
from public.profiles p
join public.organizations o on o.id = p.organization_id
where p.user_id = (select id from auth.users where email = '<CORREO_ADMIN>');
```

   El `returning` debe devolver una fila con `global_role = admin_institucional`. Si el precheck ya tiene perfil, **no** ejecutar el CTE (crearía una organización adicional): usar la actualización de perfil/organización existente con autorización y revisar antes. Si el usuario Auth no existe, el CTE inserta 0 filas en `profiles`; corregir el paso 2.

5. Iniciar sesión en `https://app.hidriaect.com` con el administrador. Debe redirigir al panel y no mostrar “claims inválidos”. Si falla, revisar §6.1 y las consultas de verificación; no desactivar el hook.
6. Registrar en el acta del PO: quién, cuándo, correo (referencia controlada; no pegar en el repo), organización creada y resultado. El primer administrador puede invitar/crear los siguientes usuarios según el procedimiento autorizado.

**Usuarios invitados / alta operativa:** tras la invitación (o alta autorizada), crear/actualizar su `profiles` con la organización correcta y el rol mínimo. Plantilla (ejecutar en SQL Editor, con placeholders; **no** versionar correos reales):

```sql
-- Alta de perfil para un usuario ya existente en auth.users (invitación aceptada/creada).
-- Placeholders: <CORREO_USUARIO>, <NOMBRE_USUARIO>, <UUID_ORGANIZACION>, <ROL_GLOBAL>.
insert into public.profiles (user_id, organization_id, full_name, email, global_role)
select u.id, '<UUID_ORGANIZACION>', '<NOMBRE_USUARIO>', u.email, '<ROL_GLOBAL>'
from auth.users u
where u.email = '<CORREO_USUARIO>'
on conflict (user_id) do update
  set organization_id = excluded.organization_id,
      full_name = excluded.full_name,
      email = excluded.email,
      global_role = excluded.global_role;
```

Roles globales válidos: `admin_institucional`, `coordinador_srhds`, `equipo`, `empresa`, `observador`, `invitado`. Asignar el mínimo necesario; `admin_institucional` solo para administración institucional. La organización debe existir; `<UUID_ORGANIZACION>` se obtiene de `select id, name from public.organizations;`. No crear organizaciones por accidente: verificar el UUID antes de ejecutar. La asignación a diagnósticos (`project_members`) es un paso adicional que se gestiona desde la aplicación/operación autorizada, no forma parte del alta base.

**Baja/suspensión:** Authentication → Users → seleccionar usuario → Delete/ban según el caso; el perfil está ligado a `auth.users`. No borrar usuarios con expedientes reales sin evaluar impacto y autorización; preferir suspensión/desactivación cuando aplique. Registrar la acción.

**Rate limits de Auth:** se mantienen los valores por defecto; no cambiarlos sin autorización del PO y sin prueba en local. No usar la consola para cargar usuarios masivos ni datos sintéticos.

### 6.4 Estado de EF y flags

- 13/13 Edge Functions desplegadas (referencia P2: `coding_team_report40.md`).
- **EF-13:** `NOM151_ENABLED=false`; responde 503 fail-closed antes de auth/BD/R2/PSC. No cambiar el flag sin contrato PSC y autorización; ver `docs/07` §5.9.3.1.
- **EF-11:** desplegada; pendientes `BADGE_SIGNING_PRIVATE_KEY` / `BADGE_SIGNING_PUBLIC_KEY` para emitir OB3. No inventar claves; el PO debe autorizarlas.
- `NOM151_ALLOW_MOCK` **no existe** en producción y no debe añadirse.
- Secretos remotos y faltantes: inventario en `docs/07` §5.9.4 y P2; usar solo nombres, nunca valores.

---

## 7. Respaldo y restauración

### 7.1 Línea base y snapshot vigente

| Dato | Valor |
|---|---|
| Línea base | **m61** (`20261217000000_p1_responsable_rol_check.sql`); BD=repo=61 |
| Snapshot | `C:\\Proyectos\\hidria_backups\\snapshot_produccion_base_m61_20261217.sql` |
| Tamaño | **676,256 bytes** |
| SHA-256 | **`8290b1523b206f2c5d5cad84d8df2f67508b99cbee9a5e598fddbaaaa34bf2b2`** |
| Manifiesto | `C:\\Proyectos\\hidria_backups\\snapshot_produccion_base_m61_20261217.manifest.json` |
| Asset reproducible | release `snapshot-m61-20261217` (fuera del árbol Git) |
| Histórico | m60: 675,290 bytes; SHA-256 `ff39f197…553c15` (no es el rollback vigente) |

**Contenido:** DDL de las 61 migraciones versionadas + datos de las 16 tablas de catálogo; `auth.users=0`; incluye `action_plan_items_responsable_rol_check`. **No incluye** plataforma (`auth`, `storage`, `realtime`, extensiones), R2 ni configuración de Cloudflare/Auth; Supabase local los provee. La restauración oficial se validó en P1 (ver `hidria_coding_team/reports/P1_restauracion_supabase_local.md`).

### 7.2 Frecuencia

- **Antes de cada migración estructural en producción:** snapshot nuevo verificado y registrado; sin snapshot no se ejecuta la migración.
- **Semanal:** snapshot de rutina en el día/hora que fije UCI (recomendado lunes); conservar al menos el anterior como histórico.
- **Después de cambios estructurales o de datos relevantes:** regenerar snapshot, calcular tamaño/SHA-256, actualizar manifiesto, `docs/07` §5.9.2 y release asset. No editar migraciones ya aplicadas; el snapshot refleja la línea base vigente.
- **R2:** no está incluido en el snapshot de Postgres; el versionado/lifecycle y respaldo de R2 están **pendientes de confirmación PO** (no asumir que existe copia). Documentar el estado antes de escalar.
- **Snapshot fuera de Git:** los valores pueden contener metadatos operativos; no versionar. La copia local y el asset del release son las referencias.

### 7.3 Restauración de verificación (workflow oficial)

Objetivo: comprobar que el snapshot m61 restaura la línea base en **Supabase local oficial** sin tocar producción. Es el procedimiento que debe ejecutar una persona nueva antes de confiar en el respaldo.

**Precondiciones:** GitHub CLI autenticado (`gh auth status`) o acceso a la UI de Actions del repo; Docker disponible en el runner de GitHub Actions; release asset `snapshot-m61-20261217` existente (o el tag del snapshot vigente); no se requieren secretos de producción.

1. Opción UI: GitHub → **Actions → P1 Restore (Supabase local oficial) → Run workflow**; rama `main`; input `snapshot_tag` = `snapshot-m61-20261217` (o el tag vigente); ejecutar.
2. Opción CLI:

```bash
gh workflow run p1-restore.yml --ref main -f snapshot_tag=snapshot-m61-20261217
gh run watch
```

3. El workflow debe: levantar Supabase local; aplicar `db reset` (61 migraciones); verificar idempotencia de m61; aplicar el snapshot (0 errores); validar conteos; validar Auth/JWT/claims, PostgREST/RLS por tenant, Storage privado y Realtime privado; limpiar y detener el stack.
4. Revisar el artefacto `p1-restore-evidence` del run (o el log): debe reportar `tables|58`, `rls|58`, `migrations|61`, catálogos `44/6/13/20/47/8/14`, `diagnostics=0`, `audit_log=0`, `responsable_rol_check=1`, y los pasos `auth`, `postgrest_rls`, `storage`, `realtime`, `cleanup` en `ok`.
5. Si el run falla: no tocar producción; revisar el log/artefacto, verificar el SHA del snapshot y la disponibilidad del release asset; corregir y repetir. No declarar un restore válido sin el artefacto y los conteos.
6. Registrar run ID, fecha, responsable y resultado en el registro de despliegues/operación.

**Nota de alcance:** este workflow es de verificación local; no restaura el proyecto remoto. Para una recuperación real de producción, el PO debe autorizar el procedimiento de restauración de Supabase (backup/PITR/soporte) y, si se requiere reconstruir, aplicar el snapshot a un proyecto limpio y reconfigurar Auth hook, URLs, secretos de EF, Worker/dominio y R2; esa reconstrucción completa está pendiente de un simulacro autorizado y de confirmación PO.

### 7.4 Si se requiere reconstruir desde el snapshot (pendiente de simulacro autorizado)

El snapshot no contiene plataforma ni configuración. Un proyecto nuevo requeriría, como mínimo: crear proyecto Supabase; aplicar migraciones/snapshot; activar el hook `custom_access_token_hook`; configurar Site URL/redirects; cargar secretos de EF (nombres en `docs/07` §5.9.4; faltantes `PSC_*`/`BADGE_SIGNING_*`); crear/restaurar buckets R2 y objetos (no incluidos); apuntar build variables/Worker y dominio; y repetir las validaciones de P1. Es un procedimiento de crisis que requiere autorización y ventana del PO; **no ejecutarlo como prueba rutinaria**.

---

## 8. Mitigación del plan FREE (decisión del PO)

**Riesgo aceptado:** el proyecto `zucalshlfcxejpukshxl` está en plan **FREE** de Supabase; puede **pausarse por inactividad**. El PO aceptó el riesgo el 2026-12-17 (`docs/07` §5.9.5).

**Mitigación acordada:**

1. **Actividad semanal programada.** UCI (o el PO) realiza cada semana una actividad real de bajo impacto que toque el proyecto (no basta abrir el dashboard): iniciar sesión y navegar en la app con un usuario real autorizado o, si no hay uso esa semana, ejecutar una consulta de solo lectura en SQL Editor (p. ej. `select count(*) from public.ivoh_questions;`). No insertar datos sintéticos, no modificar esquema. Registrar fecha, responsable y acción. Día/hora y responsable exactos: **pendiente de confirmación PO**; recomendado lunes en horario hábil.
2. **Monitoreo del estado.** Revisar periódicamente el estado del proyecto en Supabase (Dashboard y, si se automatiza, Management API `GET /v1/projects/zucalshlfcxejpukshxl` con el token en el gestor de secretos). Estado normal: `ACTIVE_HEALTHY`; alerta si `INACTIVE` o error. Frecuencia recomendada: semanal, y revisión adicional ante cualquier indisponibilidad. Destino de alertas/on-call: pendiente de confirmación PO.
3. **Reactivación si se pausa.** El P0 ya restauró un proyecto `INACTIVE` (2026-12-17) mediante `POST /v1/projects/zucalshlfcxejpukshxl/restore` y lo dejó `ACTIVE_HEALTHY`. Procedimiento:
   1. Confirmar el estado y la causa; avisar al PO/UCI.
   2. Con autorización, usar **Supabase Dashboard → Restore project** o, si se usa API, `POST https://api.supabase.com/v1/projects/zucalshlfcxejpukshxl/restore` con `Authorization: Bearer <SUPABASE_ACCESS_TOKEN>`; el token se obtiene del dashboard/gestor de secretos y **nunca** se guarda en el repo.
   3. Esperar el estado `ACTIVE_HEALTHY`; verificar Auth (login real/claims), PostgREST, EF y Worker; revisar logs. Si hubiera pérdida de datos, evaluar restaurar desde snapshot/backup conforme a §7.3/§7.4 con autorización.
   4. Registrar incidente, duración, causa y acciones; no cargar datos sintéticos. Si la pausa se repite o el uso crece, adelantar la revisión de plan.
4. **Revisión de plan como hito previo a escalar el piloto:** antes de ampliar empresas, usuarios o padrón estatal, el PO revisa plan, backups/PITR, límites de conexión, staging dedicado y costos; no escalar solo con la mitigación de actividad semanal.

---

## 9. Seguridad operativa

- **`service_role` prohibida en el frontend y en build variables.** La PWA solo usa `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (clave anon/public). Nunca cargar `service_role`, `SUPABASE_SERVICE_ROLE_KEY`, claves R2/PSC ni tokens de Management API en Cloudflare build vars, Git, capturas o documentación. El cliente ya tiene una guarda que falla cerrado si detecta una clave con rol `service_role`; no depender solo de ella.
- **Dónde viven los secretos:** Supabase Edge Function secrets (nombres inventariados en `docs/07` §5.9.4; incluye `HIDRIA_JWT_SECRET`, `SUPABASE_*`, `R2_*`, `NOM151_ENABLED`), Cloudflare build variables (solo `VITE_*`), GitHub Actions secrets del repo y `.env` local/CI (ignorado). Consultar valores solo en el dashboard/gestor autorizado; nunca pegarlos en este runbook.
- **Rotación de claves:** el procedimiento está en `docs/07` §5.9.3.2 (antes §5.9.3). Se ejecuta al arranque formal del piloto con autorización explícita del PO, ventana coordinada y plan de reversa; **no se ejecutó en R1**. Incluye `anon key`, `service_role` y actualización de secretos/CI/PWA; no improvisar rotaciones.
- **PSC/NOM-151:** `PSC_PROVIDER`, `PSC_BASE_URL`, `PSC_ALLOWED_HOSTS`, `PSC_API_KEY` son **placeholders** de activación futura; el contrato PSC real está pendiente. `NOM151_ENABLED=false`; `NOM151_ALLOW_MOCK` **no** se añade en producción. La activación sigue el checklist `docs/07` §5.9.3.1, con autorización del PO.
- **EF-11/OB3:** faltan `BADGE_SIGNING_PRIVATE_KEY` y `BADGE_SIGNING_PUBLIC_KEY` (opcionales `BADGE_SIGNING_KID`, `BADGE_ISSUER`) para emitir insignias reales; pendiente de autorización PO. No inventar ni copiar claves de staging.
- **Mínimo privilegio:** asignar `global_role` mínimo; no dar `admin_institucional` por defecto; las asignaciones a diagnósticos son independientes (`project_members`). Revisar altas/bajas en el registro de operación.
- **Higiene:** no pegar tokens/contraseñas en tickets, chats, capturas ni reportes; no versionar `.env`; no publicar la URL temporal como principal; no desactivar WAF/hook para “probar”; cambios de producción con autorización y registro.
- **Exposición de clave:** si se sospecha fuga de `service_role` o de un token de Management API, revocar/rotar de inmediato según el procedimiento autorizado, revisar logs/auditoría, notificar al PO y documentar el incidente; no esperar a la ventana de rotación planificada.

---

## 10. Monitoreo

| Qué revisar | Dónde | Frecuencia sugerida | Señal / acción |
|---|---|---|---|
| WAF: bloqueos 403, rate limit 429, Bot Fight Mode | Cloudflare → zona `hidriaect.com` → **Security → Analytics / Events**; filtrar por regla | Diaria durante el piloto; semanal en uso estable | Picos anómalos, 403 en rutas legítimas o 429 inesperados → revisar regla/evento; no desactivar sin autorización. |
| Disponibilidad de la PWA | `https://app.hidriaect.com/`, `/ivoh`, `/sw.js` (curl/uptime) y URL temporal como respaldo | Diaria/semanal según operación; el plan original propone uptime cada 5 min (proveedor pendiente PO) | Caída > 2 min o 404/5xx → revisar Worker/deploy/dominio; registrar incidente. |
| Worker/build | Cloudflare → Workers & Pages → `hidria-ect` → Deployments/Builds | En cada deploy y semanal | Build fallido, deploy sin assets o versión inesperada → revisar log/root/commands; rollback a versión anterior. |
| Auth/login | Supabase → Logs → Auth; y prueba de login real | Diaria/semanal | “claims inválidos”, errores de hook, fallos de login → §6.1/§6.3; no desactivar hook. |
| Postgres/API/EF | Supabase → Logs (Postgres, API, Edge Functions) | Diaria/semanal | 5xx, errores de EF, `EXT_PSC`, latencias; EF-13 debe dar 503 con flag off; EF-11 sin claves de firma no emite OB3. |
| Estado del proyecto / pausa FREE | Supabase Dashboard; opcional Management API `GET /v1/projects/zucalshlfcxejpukshxl` | Semanal + alerta | `INACTIVE` → §8 reactivación; `ACTIVE_HEALTHY` normal. |
| Respaldos/snapshot | `C:\Proyectos\hidria_backups` + release asset + manifiesto; workflow P1 Restore | Antes de migración y semanal | SHA/tamaño no coinciden, asset ausente o restore fallido → no migrar; regenerar/verificar; registrar. |
| Certificados/SSL | Cloudflare → SSL/TLS → Edge Certificates; `curl -I` | Mensual/semanal | Certificado por vencer, error TLS, dominio sin cobertura → revisar Edge Certificates/DNS. |
| R2/objetos | Supabase/Cloudflare R2 (según configuración vigente) | Semanal | Objetos inesperados o respaldo no verificado → escalar; R2 no incluido en snapshot; versionado/lifecycle pendientes PO. |
| Auditoría/incidentes | Supabase `audit_log`, registro de operación | Semanal | Ruptura de cadena, accesos raros o incidentes → escalar al PO. |

**Comandos rápidos de salud (sin datos sintéticos):**

```bash
curl -sS -o /dev/null -w 'app / -> %{http_code}\\n' https://app.hidriaect.com/
curl -sS -o /dev/null -w 'app /ivoh -> %{http_code}\\n' https://app.hidriaect.com/ivoh
curl -sS -o /dev/null -w 'sw.js -> %{http_code} %{content_type}\\n' https://app.hidriaect.com/sw.js
curl -sS -o /dev/null -w 'waf /.env -> %{http_code}\\n' https://app.hidriaect.com/.env
```

**Destinos de alerta, responsable de guardia y umbrales definitivos:** pendientes de confirmación PO. Mientras se definen, el registro manual de las revisiones semanales es la evidencia mínima; no inventar integraciones de alertas.

---

## 11. Diagnóstico rápido de incidentes

| Síntoma | Causa probable | Acción |
|---|---|---|
| Login muestra “claims inválidos” | Hook desactivado, perfil ausente, `global_role` inválido u organización inexistente | Verificar hook (§6.1), `profiles`/`organizations` (§6.3) y que el usuario esté confirmado; no desactivar el hook. |
| `/ivoh` 404 al recargar | `not_found_handling` ausente o deploy incorrecto | Revisar `app/wrangler.jsonc`, root/deploy command, redeploy y checklist §3. |
| `/sw.js` devuelve HTML/404 | El Worker no sirve `app/dist` | Revisar build/deploy, versión publicada y assets; redeploy. |
| PWA en blanco con errores de Supabase | `VITE_*` ausentes/incorrectas o clave service_role inyectada | Corregir build variables del Worker (solo anon/public), redeploy; revisar consola. |
| 403 en ruta legítima | Regla WAF/rate limit o probe match | Revisar Security → Analytics y expresión; no desactivar la regla sin autorización. |
| 429 masivo | Rate limit 100 req/10 s | Revisar eventos/tráfico; no hacer pruebas de carga en producción; ajustar solo con autorización. |
| EF-13 responde 503 | `NOM151_ENABLED=false` (comportamiento esperado) | No es incidente; activar solo con contrato PSC y checklist `docs/07` §5.9.3.1. |
| EF-11 no emite OB3 | Faltan `BADGE_SIGNING_*` en remoto | PO debe autorizar/cargar claves; no inventar; no usar mock en remoto. |
| Proyecto Supabase `INACTIVE` | Pausa por inactividad del plan FREE | §8: reactivar, verificar; si hay pérdida, evaluar restore §7.3/§7.4 con autorización. |
| Worker caído/versión mala | Deploy fallido o regresión de assets | Promover versión anterior del Worker (§7.1 de docs/07); revisar build logs. |
| WAF no bloquea en workers.dev | La regla de zona no cubre `workers.dev` | Tratarlo como superficie de respaldo; no usar como URL principal; confirmar política con PO. |

---

## 12. Pendientes de confirmación del Product Owner

1. Ruta exacta de la **invitación desde la aplicación** y responsable de emitir invitaciones (el repo no contiene pantalla de invitación; se documenta la vía Supabase Auth mientras se confirma).
2. **Destinos de alertas**, responsable de guardia y umbrales definitivos de monitoreo.
3. **Día/hora y responsable** de la actividad semanal del plan FREE y de los snapshots semanales.
4. Fecha de **revisión de plan** previa a escalar el piloto.
5. **Contrato PSC real** y secretos `PSC_*`; activación de `NOM151_ENABLED` (hoy false).
6. Claves de firma OB3 para EF-11 (`BADGE_SIGNING_PRIVATE_KEY`, `BADGE_SIGNING_PUBLIC_KEY`).
7. **Versionado/lifecycle y respaldo de R2**; el snapshot de Postgres no incluye R2.
8. Confirmación de que `app.hidriaect.com` está agregado y activo en Cloudflare, y política de exposición de la URL temporal `workers.dev`.
9. Ruta de callback/redirect adicional si la invitación o recuperación la requieren.
10. Preview builds de Cloudflare: **EJECUTADO 2026-12-23** — preview builds deshabilitados desde el dashboard (Settings → Builds → Previews Base → «Builds for Preview branches» apagado); el trigger de producción de `main` permanece intacto. Ver §2.4.

---

## 13. Enlaces y documentos de referencia

- [`07-Plan-de-Migracion-y-Despliegue-HIDRIA-MD-OHI.md`](./07-Plan-de-Migracion-y-Despliegue-HIDRIA-MD-OHI.md): plan, §5.9 producción, §6 respaldo, §6.1 Worker, §7 runbook (resumen), §7.1 rollback, §5.9.4 secretos y §5.9.3 runbooks NOM-151/rotación.
- [`04-Contratos-API-y-Tablas-de-Decision-HIDRIA-MD-OHI.md`](./04-Contratos-API-y-Tablas-de-Decision-HIDRIA-MD-OHI.md): contratos EF y reglas de autorización.
- [`05-Plan-de-Pruebas-HIDRIA-MD-OHI.md`](./05-Plan-de-Pruebas-HIDRIA-MD-OHI.md): niveles de prueba y CAP.
- [`06-Gobernanza-y-Privacidad-HIDRIA-MD-OHI.md`](./06-Gobernanza-y-Privacidad-HIDRIA-MD-OHI.md): privacidad, ARCO y obligaciones.
- [P0 — verificación de producción](../hidria_coding_team/reports/P0_verificacion_produccion.md): restauración `INACTIVE → ACTIVE_HEALTHY`, snapshot m60/m61.
- [P1 — restauración oficial](../hidria_coding_team/reports/P1_restauracion_supabase_local.md): workflow oficial, Auth/JWT/RLS/Storage/Realtime.
- [P2 — despliegue EF-11/EF-13](../hidria_coding_team/reports/P2_despliegue_ef11_ef13.md): 13/13 EF, sondas, flag y secretos pendientes.
- [P3 — Worker static assets](../coding_team_report41.md): `app/wrangler.jsonc`, build y dry-run.
- [Workflow P1 Restore](../.github/workflows/p1-restore.yml) y [Workflow P2 EF-11/EF-13](../.github/workflows/p2-ef11-13.yml).
- [`app/wrangler.jsonc`](../app/wrangler.jsonc).
- ADR de referencia: [ADR-005 claims/grants](../hidria_coding_team/decisions/ADR-005-claims-grants-y-correcciones.md), [ADR-006 realtime/consistencias](../hidria_coding_team/decisions/ADR-006-realtime-y-consistencias.md), [ADR-012 presign/membresía](../hidria_coding_team/decisions/ADR-012-ef08-presign-membresia-ttl.md).
- Reporte de cierre R1: [`coding_team_report42.md`](../coding_team_report42.md).

**Control de cambios:** actualizar este runbook ante cambios de dominio, WAF, Auth, plan, secretos, Worker o línea base; registrar fecha, responsable y PR. No editar procedimientos sin verificar el cambio en el entorno correspondiente.

*Fin del runbook de operación.*
