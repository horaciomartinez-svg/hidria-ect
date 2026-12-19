# HIDRIA-ECT — Informe de cierre Fase P2: despliegue de EF-11 (Aula/OB3) y EF-13 (NOM-151)

**Fecha:** 2026-12-18 (America/Mexico_City)  
**Rama:** `feat/P2-ef11-ef13` · **Base:** `main@aad321e` (P1 mergeado)  
**Alcance:** despliegue de EF-11/EF-13 en producción, verificación por sondas, validación funcional en Supabase local oficial, documentación y evidencia. Sin cambios en `app/`, migraciones, gates ni ADR-001…025. Sin datos reales. `NOM151_ENABLED=false` intacto. `NOM151_ALLOW_MOCK` no existe en remoto ni se añadió.

## 1. Resumen ejecutivo

El proyecto `zucalshlfcxejpukshxl` pasa de **11** a **13/13 Edge Functions desplegadas**:

- **EF-11 `ef-11-aula` v3**, `verify_jwt=true`, ACTIVE; responde **401** sin JWT.
- **EF-13 `ef-13-nom151` v6**, `verify_jwt=false`, ACTIVE; con `NOM151_ENABLED=false` responde **503 FEATURE_DISABLED** antes de auth/BD/R2/PSC (no 404).
- **Control EF-01:** 401 sin JWT, sin cambios.

La validación funcional completa se ejecutó **solo en Supabase local oficial** (workflow `P2 EF-11/EF-13`, run `50427084313`, success): examen de 10 preguntas sin exponer el banco, intento y calificación server-side, OB3 ES256 verificada contra JWKS, una sola emisión; EF-13 503 con flag off y, con flag true + mock solo en local, constancia, replay idempotente, compensación ok:false y sin PII. El flag local se apagó al terminar; el remoto no se tocó.

El remoto conserva **0 filas transaccionales**, **0 objetos R2**, BD=repo=**61** y `docs/02` intacto. EF-11 queda desplegada pero **no puede emitir OB3** hasta que el PO autorice `BADGE_SIGNING_PRIVATE_KEY` y `BADGE_SIGNING_PUBLIC_KEY` (faltantes, no inventadas). EF-13 queda técnicamente activa y funcionalmente apagada hasta el PSC real.

## 2. Evidencia de despliegue

### 2.1 Funciones

| Función | Versión | `verify_jwt` | Estado | Nota |
|---|---:|---|---|---|
| `ef-11-aula` | **v3** | `true` | ACTIVE | 401 sin JWT (gateway), patrón de las 11 EF activas |
| `ef-13-nom151` | **v6** | **`false`** | ACTIVE | 503 sin JWT por flag; fail-closed antes de auth |
| `ef-01-advance-phase` | v8 | `true` | ACTIVE | control; 401 |

Otras 10 EF (EF-02…EF-10, EF-12) permanecen v8 y sin cambios. **Total 13/13 ACTIVE.**

### 2.2 Sondas remotas (sin JWT, sin escritura, 2026-12-18)

| Sonda | Antes (P0/P1) | Después P2 |
|---|---|---|
| `GET /functions/v1/ef-11-aula` | **404** | **401** `{"code":"UNAUTHORIZED_NO_AUTH_HEADER","message":"Missing authorization header"}` |
| `POST /functions/v1/ef-13-nom151/reports/{uuid}/sign-nom151` | **404** | **503** `{"error":{"code":"FEATURE_DISABLED","message":"Firma NOM-151 pendiente de activación institucional."}}` |
| `GET /functions/v1/ef-01-advance-phase` | 401 | **401** `UNAUTHORIZED_NO_AUTH_HEADER` |

Nota de contrato: `GET /functions/v1/ef-13-nom151` (ruta base) devuelve 404 de router; la sonda de contrato es `POST /reports/{document_id}/sign-nom151`, que devuelve 503 sin JWT. No se modificó el router para forzar un 503 en una ruta inexistente.

### 2.3 Flag y secretos (nombres, sin valores)

- `NOM151_ENABLED=false` confirmado por **digest SHA-256**; no se imprimió el valor.
- `NOM151_ALLOW_MOCK`: **ausente**; no se añadió.
- Secretos remotos presentes (14): `HIDRIA_JWT_SECRET`, `NOM151_ENABLED`, `R2_ACCESS_KEY_ID`, `R2_ACCOUNT_ID`, `R2_BUCKET_DOCS`, `R2_BUCKET_REPORTS`, `R2_SECRET_ACCESS_KEY`, `SUPABASE_ANON_KEY`, `SUPABASE_DB_URL`, `SUPABASE_JWKS`, `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_SECRET_KEYS`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`.
- **Faltan para EF-11:** `BADGE_SIGNING_PRIVATE_KEY`, `BADGE_SIGNING_PUBLIC_KEY` (opcionales `BADGE_SIGNING_KID`, `BADGE_ISSUER`). Se documentan para autorización del PO; no se crearon valores ni se copiaron de staging.
- **Faltan para activación futura EF-13:** `PSC_PROVIDER`, `PSC_BASE_URL`, `PSC_ALLOWED_HOSTS`, `PSC_API_KEY`. No se añadieron.

No se creó ningún usuario, organización, intento, documento u objeto en el remoto.

## 3. Validación funcional en Supabase local oficial

Workflow `.github/workflows/p2-ef11-13.yml` (Ubuntu 24.04, Docker, Supabase CLI 3.0.0, Node 22, snapshot m61). **Run `50427084313` success**. Artefacto `p2-ef11-13-evidence` id `17284786061`. Evidencia completa: `hidria_coding_team/reports/P2_despliegue_ef11_ef13.md`.

### 3.1 EF-11 (Aula/OB3)

- Auth local ES256; hook de claims; usuario `equipo`.
- `quiz/start`: 10 preguntas, campos solo `id/pregunta/opciones`; sin `correcta`; banco crudo `quiz_questions` → **403**; `v_quiz_questions` sin `correcta`.
- `quiz/submit`: respuestas correctas mapeadas por la sesión server-side; **score 100, passed=true**.
- OB3: `proof` DataIntegrityProof (`ecdsa-jcs-2019`), `kid=k1`, firma **ES256** verificada con WebCrypto contra el JWKS del emisor (`jwks_auth: anon`), `sha256` coincidente; verificación pública por folio `verified=true`; sin email/nombre en la credencial.
- Una emisión: replay con la misma `Idempotency-Key` y reenvío devuelven la misma insignia; `open_badges=1`.
- **Empresa:** banco crudo 403; intento ajeno 403 `FORBIDDEN_NOT_MEMBER`; 0 intentos propios; `start` **200** porque EF-11 es `autenticado` (docs/04) y la ruta de la app es `TODOS`. Si el PO exige denegar el examen a `empresa`, es un cambio de contrato/EF fuera de P2; se documenta como desviación (la arquitectura incluye a empresas en el Aula).

### 3.2 EF-13 (NOM-151)

- Flag false (local y remoto): `POST /reports/{uuid}/sign-nom151` sin JWT → **503 FEATURE_DISABLED**, sin tocar auth/BD/R2/PSC.
- Flag true + `NOM151_ALLOW_MOCK=true` + `PSC_PROVIDER=mock` **solo en local**: constancia mock, firma en `signatures` (1), `folio_nom151` en `documents`, objeto XML en Storage local (1).
- Replay idempotente: mismo `signature_id`/folio, `replayed=true`, sin nueva firma ni constancia.
- `ok:false` de la RPC con nueva `Idempotency-Key`: **409**, constancia recién subida compensada (queda 1), firma única, reserva liberada.
- Sin PII: `signer_name` genérico, `signer_role=coordinador`, `signer_org=SRHDS`, `timestamp_token` hash SHA-256; XML/respuestas sin email/nombre.
- Limpieza: 0 organizaciones/perfiles/documentos/firmas/intentos/insignias/sesiones/diagnósticos/miembros/idempotencia; bucket/objetos eliminados; `audit_log` local=5 (append-only) y stack efímero destruido. Flag local restaurado a false y 503 reverificado; remoto nunca se tocó.

### 3.3 Línea base y restauración

Snapshot m61 reutilizado del release asset `snapshot-m61-20261217` (SHA-256 `8290b152…bf2b2`); `supabase db reset` registró 61 migraciones y el snapshot se aplicó con 0 errores. 58 tablas, 61 migraciones, catálogos sin cambios, 0 filas transaccionales.

## 4. Cambios y justificación

- `.github/workflows/p2-ef11-13.yml` y `scripts/p2/verify_ef11_ef13_local.mjs`: validación local reproducible.
- `supabase/functions/_shared/ef_runtime.ts`: seam **local** de JWKS estático (`SUPABASE_JWKS`/`HIDRIA_LOCAL_JWKS_B64`) cuando `SUPABASE_URL` es HTTP; en producción HTTPS sigue JWKS-only contra la URL y `assertJwksUrl` (no se relaja el guard).
- `supabase/functions/_shared/r2.ts`: soporte opcional `R2_ENDPOINT`/`R2_REGION` para S3 local, firmando el path completo del endpoint; sin esas variables el comportamiento R2 es el de producción.
- `docs/07` §5.9.3.1: checklist de activación futura de NOM-151; §5.9.6: estado de despliegue P2; inventario de secretos actualizado.
- `hidria_coding_team/reports/P2_despliegue_ef11_ef13.md`.

Sin cambios en `app/`, migraciones, gates ni ADR. `docs/02` conserva SHA-256 `2A7B6F8888040990B109F580F6BE50F7F03BF7D9FF7B2299D7BD50BC85442CB5`.

## 5. Desviaciones

1. **Sonda base EF-13:** el prompt indicaba `GET /functions/v1/ef-13-nom151`; el contrato real es `POST /reports/{document_id}/sign-nom151` y la ruta base es 404 de router. Se verificó la ruta de contrato con **503** sin JWT. No se modificó el router.
2. **EF-11 sin claves OB3:** no se pudieron hacer emisiones reales en remoto; se validó localmente con claves ES256 efímeras. Faltan `BADGE_SIGNING_PRIVATE_KEY` y `BADGE_SIGNING_PUBLIC_KEY`; el PO debe autorizarlas. No se inventaron valores.
3. **Rol empresa:** `start`=200 por contrato `autenticado` y ruta `TODOS`; se verificó que no accede al banco ni a intentos ajenos. La denegación literal del examen a `empresa` no está implementada y requeriría decisión/cambio de contrato.
4. **Seams locales:** JWKS estático local y endpoint R2 local; son pruebas, no contrato productivo. En remoto no se define `R2_ENDPOINT`/`R2_REGION`; el JWKS productivo sigue por HTTPS.
5. **Auditoría local:** 5 filas append-only en el stack efímero; no se trasladan al remoto.
6. **Bucket local:** admite XML además de PDF para la constancia; verificar la política MIME de `hidria-reports` en R2 antes de activar PSC (R2 no se tocó en P2).

## 6. Riesgos residuales

| Riesgo | Mitigación |
|---|---|
| EF-11 desplegada sin claves OB3 | Cargar `BADGE_SIGNING_*` con autorización PO y probar emisión en ventana autorizada. |
| EF-13 sin PSC real | Flag false; checklist §5.9.3.1; no hay mock remoto. |
| Cambio accidental de flag | Digest de verificación; runbook; `NOM151_ALLOW_MOCK` ausente. |
| Bucket R2 real y XML | Revisar MIME permitido antes de activar; no se tocó R2. |
| `empresa` puede tomar Aula | Decisión de producto; contrato actual lo permite; si se requiere denegar, cambio de EF/contrato. |
| Seam local JWKS | Solo con `SUPABASE_URL` HTTP; en remoto HTTPS; revisar en code review. |
| `audit_log` local | Append-only; efímero; no remoto. |

## 7. Preparación de la siguiente fase

- **EF-13:** obtener contrato PSC real, cargar secretos, revisar allowlist y activar con el checklist docs/07 §5.9.3.1; `NOM151_ALLOW_MOCK` no se usa en remoto.
- **EF-11:** cargar claves de firma OB3 y verificar una emisión real en ventana autorizada.
- **WAF/PSC/rotación:** no iniciados; requieren instrucción del PO.
- Remoto: 0 filas transaccionales, 0 objetos R2, 61 migraciones, `docs/02` intacto.

## 8. Gate P2

| Criterio | Estado |
|---|---|
| EF-11/EF-13 compilan y suite Deno en verde | Cumplido (CI) |
| Ambas desplegadas; 13/13 ACTIVE; versión/head registrados | Cumplido (EF-11 v3; EF-13 v6) |
| Secretos requeridos verificados (nombres) y faltantes documentados | Cumplido (`BADGE_SIGNING_*`; PSC futuros) |
| Sondas remotas: EF-11 401; EF-13 503; EF-01 401 | Cumplido; ruta de contrato EF-13 documentada |
| Flag remoto false por digest; `NOM151_ALLOW_MOCK` ausente | Cumplido |
| Validación local EF-11 (banco, intento, calificación, OB3/JWKS, una emisión) | Cumplido |
| Validación local EF-13 (503, mock, idempotencia, compensación, sin PII) | Cumplido |
| pgTAP/Deno en verde | Cumplido |
| docs/07 estado + runbook de activación + fecha | Cumplido |
| Sin secretos/PII; 0 filas transaccionales remotas; docs/02 intacto | Cumplido |
| CI 6/6 verde | 8/8 jobs de CI + P2 Restore en success (run `50427084293`) |
