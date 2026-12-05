# F2-03 — Implementación: Aula MD-OHI (EF-11 + M12 + Open Badges 3.0)

**Base:** `main@840aea5`; rama `feat/F2-03-aula`. **BD=52** (migración `20261205010000`); `docs/02` intacto.

## 1. Base de datos (migración 52)

- **`quiz_sessions`**: sesión server-side con semilla, `question_ids`, `option_orders` (mapeo del barajado), expiración 30 min, cierre.
- **`open_badges`**: insignia OB3 (`folio`, `json_ld`, `sha256`, `attempt_id`, `revoked_at`), RLS SELECT solo del titular; escritura `service_role`.
- **RPC `fn_submit_quiz`** (`SECURITY DEFINER`, `service_role`): lee `quiz_questions.correcta` server-side, mapea opciones barajadas, calcula score, `passed = score ≥ 80`, inserta intento, cierra sesión, emite OB3 con folio **aleatorio** `HIDRIA-MDOHI-<año>-<12 hex>`, la insignia se inserta **unsigned** (`signed_at NULL`) y **EF-11** la firma con **ES256** (ECDSA P-256, JSON canónico), persistiendo proof/hash/kid/`signed_at` y auditoría vía `fn_set_badge_signature`; la clave privada nunca va a la BD. Si la firma no se persiste, EF-11 **elimina la insignia unsigned** (compensación). `/quiz/issuer/jwks` publica la JWK ES256 para resolver `verificationMethod`. Sujeto **opaco**, feedback solo `{question_id, acerto}`.
- **Candado del banco:** `quiz_questions`/`correcta` siguen solo `service_role`; `authenticated` usa `v_quiz_questions` (sin `correcta`).
- Seed existente: 8 módulos y 16 reactivos metodológicos (docs/08); el MVP baraja 10 del banco. Sin datos reales.

## 2. EF-11 (`supabase/functions/ef-11-aula/`)

- `POST /quiz/start`: JWT + perfil vigente; 10 preguntas barajadas y opciones barajadas; devuelve `session_id`, `expires_at`, preguntas **sin `correcta`**.
- `POST /quiz/submit`: `session_id` + respuestas; `Idempotency-Key` opcional; califica vía RPC; devuelve score, feedback y badge.
- `GET /quiz/credentials/{folio}`: verificación **pública** OB3 con **verificación ES256**, re-cálculo SHA-256, rate-limit, sujeto opaco y sin `attempt_id`; `verified=false` si la firma/hash no coinciden o está revocada.
- JWKS, CORS, cabeceras de seguridad y errores canónicos.

## 3. UI M12 (`/aula`)

- Catálogo de 8 módulos/materiales; examen con temporizador 30 min, progreso y opciones barajadas; resultado con feedback y badge; vitrina de insignias; verificación pública `/verificar/:folio`.
- Offline: inicio/envío deshabilitados con aviso; no se persiste intento.
- El cliente nunca consulta `quiz_questions` ni recibe `correcta`.

## 4. Pruebas

| Suite | Resultado |
|---|---|
| Deno | **322/322** (`aula_actions` 11/11 + `aula_runtime` 2/2; suite completa) |
| pgTAP | `230` **19/19**; candado del banco, RLS, score 100/0, badge, replay, expirado/ajeno |
| Vitest | 26/26 |
| Playwright | `aula` 3/3 (flujo, offline, sin acceso a `quiz_questions`) |
| Lint/typecheck/build | 0 |

## 5. Aplicación en staging

Pendiente aplicar `20261205010000_f2_03_aula_badges` tras el merge (BD pasará a 52) y actualizar docs 51→52.

## 6. Limitaciones

- Seed actual: 16 reactivos (8 módulos) vs. banco canónico de 24 de docs/08; el examen usa 10 barajados. Completar banco y pool `module_orden=0` en F2/mantenimiento.
- `passed`/badge usan umbral 80 (TD-7); no hay límite de intentos en MVP.
- La verificación pública confía en `sha256` almacenado; no revalida firma criptográfica externa (OB3 con proof hash).
