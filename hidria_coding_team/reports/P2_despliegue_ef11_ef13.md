# HIDRIA-ECT — P2 · Despliegue EF-11 (Aula/OB3) y EF-13 (NOM-151)

**Fecha:** 2026-12-18 (America/Mexico_City)  
**Rama:** `feat/P2-ef11-ef13` · **Base:** `main@aad321e` (P1 mergeado)  
**Proyecto:** `zucalshlfcxejpukshxl` — PRODUCCIÓN DEL PILOTO  
**Workflow local:** `P2 EF-11/EF-13 (Supabase local)` · run final `50427084313` — **success**  
**CI del head:** run `50427084293` — **success** (8 jobs de CI; P2 Restore extra)  
**Línea base:** m61; snapshot m61 (676,256 bytes; SHA-256 `8290b152…bf2b2`) reutilizado como release asset.

## 1. Despliegue remoto

Desplegadas con Supabase CLI 3.0.0 (`functions deploy --use-api`), sin tocar secretos ni datos:

| Función | Versión | `verify_jwt` | Estado | Nota |
|---|---:|---|---|---|
| `ef-11-aula` | **v3** | `true` | ACTIVE | Patrón de las 11 EF activas; GET sin JWT → 401 del gateway. Requiere secretos `BADGE_SIGNING_PRIVATE_KEY` / `BADGE_SIGNING_PUBLIC_KEY` para emitir OB3; **faltan** en remoto. |
| `ef-13-nom151` | **v6** | **`false`** | ACTIVE | Necesario para que el fail-closed 503 ocurra antes de auth. `NOM151_ENABLED=false`. |

Las otras 11 EF permanecen sin cambios (v8, `verify_jwt=true`). EF-01/EF-02/EF-03/EF-04/EF-05/EF-06/EF-07/EF-08/EF-09/EF-10/EF-12.

### 1.1 Sondas remotas (sin JWT, sin escritura, 2026-12-18)

| Sonda | Resultado |
|---|---|
| `GET /functions/v1/ef-11-aula` | **401** `{"code":"UNAUTHORIZED_NO_AUTH_HEADER","message":"Missing authorization header"}` |
| `POST /functions/v1/ef-13-nom151/reports/{uuid}/sign-nom151` | **503** `{"error":{"code":"FEATURE_DISABLED","message":"Firma NOM-151 pendiente de activación institucional."}}` |
| `GET /functions/v1/ef-13-nom151` (ruta base) | 404 `Ruta no disponible.` — ruta de router, no la sonda de contrato |
| `GET /functions/v1/ef-01-advance-phase` (control) | **401** `UNAUTHORIZED_NO_AUTH_HEADER` |

La sonda EF-13 se ejecutó sobre la ruta real `POST /reports/{document_id}/sign-nom151` (la ruta base GET no existe en el contrato). Es 503 sin JWT, por lo que el flag se evalúa antes de auth/BD/R2/PSC; no se llamó a R2 ni a PSC.

### 1.2 Secretos verificados (nombres, sin valores)

Remotos presentes (14): `HIDRIA_JWT_SECRET`, `NOM151_ENABLED`, `R2_ACCESS_KEY_ID`, `R2_ACCOUNT_ID`, `R2_BUCKET_DOCS`, `R2_BUCKET_REPORTS`, `R2_SECRET_ACCESS_KEY`, `SUPABASE_ANON_KEY`, `SUPABASE_DB_URL`, `SUPABASE_JWKS`, `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_SECRET_KEYS`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`.

- `NOM151_ENABLED=false` confirmado por digest SHA-256 (sin imprimir valor).
- `NOM151_ALLOW_MOCK`: **ausente** y no se añadió.
- **Faltantes EF-11:** `BADGE_SIGNING_PRIVATE_KEY`, `BADGE_SIGNING_PUBLIC_KEY`. Opcionales: `BADGE_SIGNING_KID` (default `k1`), `BADGE_ISSUER` (default `https://hidria-staging.pages.dev`). Sin autorización del PO no se inventaron valores; EF-11 queda desplegada y autenticada, pero no puede firmar OB3 hasta cargarlas.
- **Faltantes EF-13 (activación futura):** `PSC_PROVIDER`, `PSC_BASE_URL`, `PSC_ALLOWED_HOSTS`, `PSC_API_KEY`. No se añadieron; `NOM151_ALLOW_MOCK` no se añade en remoto.

No se crearon usuarios, organizaciones, intentos, documentos ni objetos en el remoto durante P2. La verificación funcional se hizo solo en Supabase local.

## 2. Validación funcional local oficial

Workflow `.github/workflows/p2-ef11-13.yml` en `ubuntu-24.04` con Docker, Supabase CLI 3.0.0, snapshot m61. Run `50427084313` success. Artefacto `p2-ef11-13-evidence` (id `17284786061`).

### 2.1 Salida (sin secretos)

```json
{"step":"setup","auth_users":2,...,"bucket":"hidria-reports",...}
{"step":"jwt_alg","alg":"ES256","typ":"JWT"}
{"step":"ef11_start","questions":10,"banco_crudo":403,"vista_sin_correcta":true,"session_questions":10}
{"step":"ef11_badge","score":100,"passed":true,"badge_id":"d9904721-78ea-4be1-86c3-fef6f4c545eb","folio":"HIDRIA-MDOHI-2026-49005c9192eb","jwks_auth":"anon","kid":"k1","proof_type":"DataIntegrityProof","cryptosuite":"ecdsa-jcs-2019","verified":true,"team_jwt_len":983}
{"step":"ef11_una_emision","insignias":1,"replay_badge":"d9904721-...","repeat_badge":"d9904721-...","replay_flag":null}
{"step":"ef11_empresa_intento_ajeno","status":403,"intentos_empresa":0}
{"step":"ef11_verify_folio","verified":true,"folio":"HIDRIA-MDOHI-2026-49005c9192eb","auth":"anon"}
{"step":"ef11_empresa","global_role":"empresa","banco_crudo":403,"start_status":200,"denegado_examen":false,"contrato_ef11":"autenticado (docs/04 EF-11; app ruta TODOS)"}
{"step":"ef13_flag_off","status":503,"code":"FEATURE_DISABLED","sin_jwt":true}
{"step":"ef13_mock_ok","provider":"mock","folio":"NOM151-MOCK-a1a6945c8dd7-1797644762693","signature_id":"d5cd9827-9b4d-4469-9681-656b3aeb6aa7"}
{"step":"ef13_constancia","signatures":1,"constancias":1,"sin_pii":true,"signer_name":"Firmante autorizado","signer_role":"coordinador"}
{"step":"ef13_replay","replayed":true,"signature_id":"d5cd9827-...","constancias":1}
{"step":"ef13_ok_false_cleanup","status":409,"constancias":1,"firma_unica":true,"reserva_liberada":true}
{"step":"ef13_sin_pii","firmante":"genérico","token_hash":true,"constancia_sin_pii":true}
{"step":"ef13_flag_off","status":503,"code":"FEATURE_DISABLED","sin_jwt":true}
{"step":"cleanup","counts":{"organizations":0,"profiles":0,"documents":0,"signatures":0,"quiz_attempts":0,"open_badges":0,"quiz_sessions":0,"diagnostics":0,"project_members":0,"audit_log":5,"api_idempotency":0},"storage_bucket":"deleted","state":"removed","audit_local":5}
```

### 2.2 EF-11 — Aula/OB3

- Examen de 10 preguntas; respuesta de `start` sin `correcta` (solo `id`, `pregunta`, `opciones`); banco crudo `quiz_questions` → **403** para el usuario; `v_quiz_questions` sin `correcta`.
- Intento calificado server-side con `score=100`, `passed=true`; respuestas mapeadas por la sesión/orden de opciones.
- Insignia OB3 firmada **ES256**; `proof` DataIntegrityProof, `kid=k1`, verificación de firma con WebCrypto usando el JWKS del emisor y `sha256` coincidente; JWKS consultado con la anon key; verificación pública por folio `verified=true`. Sujeto/evidence con hashes; sin email/nombre.
- **Una emisión por aprobación:** replay con la misma `Idempotency-Key` y reenvío del intento devuelven la misma insignia; `open_badges` = 1.
- **Rol empresa:** `start` = **200** porque el contrato EF-11 es `autenticado` (docs/04) y la ruta de la app es `TODOS`; no se modificó. Se verificó que no lee el banco crudo (403), que no puede reutilizar el intento de otro usuario (403 `FORBIDDEN_NOT_MEMBER`) y que no generó intentos propios (0). Si el PO requiere denegar el examen a `empresa`, es un cambio de contrato/EF fuera de P2; se documenta como desviación.
- La app flujo Aula y suite Deno existentes no se modificaron.

### 2.3 EF-13 — NOM-151

- **Flag false (local y remoto):** `POST /reports/{uuid}/sign-nom151` sin JWT → **503 FEATURE_DISABLED**, sin tocar auth/BD/R2/PSC.
- **Flag true + `NOM151_ALLOW_MOCK=true` + `PSC_PROVIDER=mock` solo en local:** constancia mock `NOM151-MOCK-…`, firma registrada en `signatures` (1), `folio_nom151` en `documents`, constancia XML en Storage local (1 objeto).
- **Idempotencia:** replay con la misma `Idempotency-Key` devuelve mismo `signature_id`/folio, `replayed=true`; no crea otra firma ni constancia.
- **Compensación ok:false:** segundo intento con otra `Idempotency-Key` sobre el mismo documento devuelve **409**; la constancia recién subida se elimina (queda 1), la firma sigue única y la reserva de idempotencia se libera.
- **Sin PII en firmante/token:** `signer_name` genérico (`Firmante autorizado`), `signer_role` `coordinador`, `signer_org` `SRHDS`; `timestamp_token` es hash SHA-256; constancia XML y respuestas sin email/nombre de los fixtures sintéticos.
- **Limpieza:** 0 organizaciones/perfiles/documentos/firmas/intentos/insignias/sesiones/diagnósticos/miembros/idempotencia; bucket y objetos eliminados. Quedan 5 filas en `audit_log` local (append-only, 3 tokens/flujo del intento; no se puede borrar por diseño) y la versión IVOH de prueba no vigente; el stack local se destruye con `supabase stop --no-backup`; nada persiste.
- **Flag local apagado:** `.env` local se restaura a `NOM151_ENABLED=false`, `NOM151_ALLOW_MOCK=false`, `PSC_PROVIDER=psc` y se vuelve a verificar 503 antes de destruir el stack. El remoto nunca se tocó.

## 3. Cambios de código y justificación (testabilidad local)

Sin cambios en `app/`, migraciones, gates, ADR ni `docs/02`. Se añadieron seams **locales explícitos**, sin efecto en producción:

1. `supabase/functions/_shared/ef_runtime.ts`: en producción (`SUPABASE_URL` https) sigue siendo **JWKS-only** contra `${SUPABASE_URL}/auth/v1/.well-known/jwks.json`. En local (`SUPABASE_URL` http) valida ES256/RS256 con `SUPABASE_JWKS` / `HIDRIA_LOCAL_JWKS_B64` inyectado, porque Supabase local sirve HTTP y `assertJwksUrl` rechaza el origen HTTP por seguridad. Mantiene la verificación de firma; no relaja el guard HTTPS en remoto.
2. `supabase/functions/_shared/r2.ts`: soporte opcional de `R2_ENDPOINT` (conservando el path en el URI firmado) y `R2_REGION` para validar localmente contra el S3 de Supabase local; en remoto no están definidos y R2 usa el endpoint por defecto. No cambia la firma de producción.
3. Workflow P2: bucket local `hidria-reports` admite `application/pdf` y `application/xml`; S3 local se consume vía gateway del host (`172.18.0.1:54321`) para que la firma SigV4 coincida con el host reenviado; el `curl` de control con SigV4 devolvió 200. Son fixtures/entorno de CI, no producto.

Estos cambios se desplegaron en remoto (EF-11 v3, EF-13 v6). En remoto no se define `SUPABASE_JWKS` como secreto de función más allá del inyectado por Supabase, ni `R2_ENDPOINT`/`R2_REGION`; el comportamiento productivo es el mismo.

## 4. Pruebas automáticas

- Deno: suites existentes de `aula_actions`, `aula_runtime`, `nom151`, `auth_jwks`, `r2` en verde en CI (job Edge Functions).
- pgTAP: sin migraciones nuevas; las 61 migraciones siguen en verde (job pgTAP).
- Workflow P2 local: run `50427084313` **success**.
- CI head `38c550a`: run `50427084293` **success** (los 8 jobs de CI; P2 Restore es el noveno check).

## 5. Desviaciones

1. **Sonda EF-13 base:** el prompt pedía `GET /functions/v1/ef-13-nom151`; el contrato real es `POST /reports/{document_id}/sign-nom151`, y la ruta base devuelve 404 de router. Se verificó la ruta de contrato con **503** sin JWT (fail-closed). No se modificó el router para fabricar un 503 en una ruta inexistente.
2. **EF-11 sin `BADGE_SIGNING_*`:** no se pueden emitir OB3 en remoto hasta que el PO autorice y cargue las dos claves. El despliegue y la sonda 401 quedan verificados; la emisión se validó localmente con claves ES256 efímeras. No se inventaron valores ni se copiaron de staging.
3. **Rol empresa:** EF-11 permite iniciar examen a cualquier usuario autenticado (docs/04 y ruta `TODOS`; la arquitectura incluye a empresas en el Aula). Se verificó la ausencia de acceso al banco y a intentos ajenos; no se añadió una denegación no autorizada.
4. **Seams locales:** JWKS estático local y endpoint R2 local; ver §3. Producción sin cambios de contrato.
5. **`audit_log` local:** 5 filas inmutables del flujo de prueba en el stack efímero; no se trasladan al remoto y el stack se destruye.
6. **Bucket local:** se admitió XML para la constancia mock; en R2 real el bucket de reportes debe aceptar `application/xml` para las constancias de activación futura; verificar antes de la activación PSC.

## 6. Riesgos residuales

| Riesgo | Mitigación |
|---|---|
| EF-11 desplegada sin claves de firma OB3 | Cargar `BADGE_SIGNING_PRIVATE_KEY`/`BADGE_SIGNING_PUBLIC_KEY` con autorización PO; probablemente reiniciar/verificar EF-11; probar una emisión real en ventana autorizada. |
| EF-13 sin PSC real | Flag false; solo mock local; checklist §5.9.3.1. |
| `NOM151_ENABLED` cambiado por error | Verificación por digest; runbook; no hay `NOM151_ALLOW_MOCK` remoto. |
| R2 real no acepta XML | Verificar política MIME del bucket antes de activar; R2 no se tocó en P2. |
| `empresa` puede tomar Aula | Decisión de producto; contrato actual la permite; si se requiere denegar, cambio de EF/contrato con autorización. |
| Seam local JWKS | Solo con `SUPABASE_URL` http; en remoto https usa JWKS URL y guard HTTPS; revisar en code review. |
| Auditoría local | Append-only; efímera; no remota. |

## 7. Preparación de la siguiente fase

- Para **encender EF-13** falta el contrato PSC real y sus secretos; el runbook está en docs/07 §5.9.3.1.
- Para **operar EF-11** faltan las claves de firma OB3; sin ellas el Aula no emite insignias.
- WAF/PSC/políticas perimetrales y rotación de claves: no iniciados; requieren instrucción del PO.
- Remoto sigue con 0 filas transaccionales y 0 objetos R2; `docs/02` intacto.
