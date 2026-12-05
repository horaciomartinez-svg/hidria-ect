# F2-01 — Implementación: dictamen automatizado NOM-001/002/003

**Base:** `main@76000c5`; rama `feat/F2-01-lab`. BD pasa a **51** (migración justificada por ADR-022); `docs/02` intacto.

## 1. Base de datos (migración `20261205000000_f2_01_normative_lab.sql`)

- Tabla **`normative_limits`** (`norma_ref`, `param_code`, `limite_min/max`, `unidad`, `condicion`, `fuente`), RLS SELECT authenticated, escritura service_role.
- Semilla MVP de referencia: NOM-001 (pH, temp, SST, DBO5, DQO, GYA, CF, HH), NOM-002 (pH, SST, DBO5, DQO, GYA), NOM-003 (pH, SST, DBO5, DQO, GYA, CF, HH). `fuente` declara referencia MVP y obligación de validación (E4).
- `lab_results` +`dictamen_estado`, `limite_aplicable`, `norma_ref`.
- `fn_register_lab_results` v3: conserva gate de **3 transferencias firmadas** (distintas, firma hex-64, recepción), EMA, params exactos, append-only, idempotencia/auditoría; calcula por parámetro `cumple/fuera_de_norma/no_aplica`, límite y norma; global `cumple/parcial/no_cumple`.

## 2. EF-10

- El cliente ya **no decide** el dictamen; `dictamen` es opcional solo por compatibilidad si no hay límite normativo.
- Respuesta `dictamenes` incluye `estado`, `limite_aplicable`, `norma_ref`.
- Conserva JWKS, cabeceras de seguridad, idempotencia y post-commit (`lab_results`, notificación).

## 3. UI M7

- Se elimina el selector manual de dictamen; la columna muestra “Automático (NOM)” durante captura y, tras el servidor, `Cumple/Fuera de norma/No aplica`.
- Acción deshabilitada offline; se mantiene el bloqueo por custodia <3/3 y EMA.

## 4. Pruebas

| Suite | Resultado |
|---|---|
| pgTAP `220` (NOM/custodia/RLS) | 19/19 |
| pgTAP `190` (regresión F1-14) | 35/35 |
| Deno `lab_actions` | 8/8; suite completa **307** |
| Vitest | 26/26 |
| Playwright `laboratorio` | 9/9; build/lint/typecheck verdes |

## 5. Pendientes

- Validar los umbrales semilla contra el texto vigente de cada NOM y condiciones particulares del organismo operador **antes del piloto (E4)**.
- Aplicar la migración en staging y actualizar `BD=repo=51` en docs/07/backlog tras el merge.
- `docs/02` no se modifica (base congelada F0).
