# HIDRIA — Informe Fase U3: M8 (cuestionario IVOH por áreas) e identidad visual

**Estado:** **U3 implementada, CI verde; pendiente validación del supervisor y squash.**
**Rama:** `feat/U3-m8-ivoh-areas-tema` · **Base:** `main@0891a77` (U2 mergeada, BD=repo=58)
**Migraciones:** `20261206020000_u3_r4_checks_lock.sql` — **BD=repo=59** (migración 59 autorizada por el supervisor para el candado B1)
**Restricciones respetadas:** sin datos reales, `NOM151_ENABLED=false`, sin tocar gates G0–G3 ni ADR-001…022, sin `docs/02`, sin logotipos del Gobierno en la PWA.

## 1. Resumen ejecutivo

M8 se reescribió como **cuestionario por áreas**: wizard F1→F6 sobre las 44 preguntas, rúbrica desplegable de cuatro niveles, captura conjunta de puntaje + evidencia, progreso global y por factor, calificación calculada por `factor-detail`, semáforo de texto y radial del IVOH.

Se incorporó el **checklist de coherencia R4** de cinco verificaciones de la Tabla 12; cada marca registra usuario y timestamp en `ivoh_r4_checks`. `validate-r4` sólo se habilita con 44/44 + cinco checks + ficha BIT-R4 cerrada; el servidor calcula el IVOH y la vista pasa a solo lectura inmutable.

El tema global de la PWA se alineó a la identidad institucional: crimson `A62337`, gold `D5AB7C`, ink `333333`, black-title `1A1A1A`, gray-note `595959`, beige `F5EFEA` y blue-alt `1A5599`; Montserrat incrustada para títulos y Calibri/Segoe UI para cuerpo. El semáforo quedó como extensión separada (rojo `C0392B`, ámbar `D68910`, verde `1E8449`, gris para sin dato) y no como único indicador.

## 2. Cambios y archivos tocados

| Archivo | Cambio |
|---|---|
| `app/src/routes/ivoh/IvohDetailPage.tsx` | Reescritura completa M8: wizard, rúbricas, captura, checklist, R4 y post-R4 |
| `supabase/migrations/20261206020000_u3_r4_checks_lock.sql` | Migración 59: trigger/policy post-R4 y RPC `fn_mark_ivoh_check` |
| `supabase/tests/282_u3_r4_checks_lock.sql` | 14 aserciones pgTAP del candado 59 |
| `docs/07-Plan-de-Migracion-y-Despliegue-HIDRIA-MD-OHI.md` | BD=repo=59 |
| `app/src/features/ivoh/api.ts` | Contexto por áreas, save-answer, factor-detail, checks, validate-r4; retiro del score legacy de la API UI |
| `app/src/features/ivoh/hooks.ts` | `useIvohAreasContext` |
| `app/src/features/ivoh/types.ts` | Tipos de preguntas/respuestas/checks/factor detail y helpers |
| `app/src/features/ivoh/ivohAreas.test.tsx` | 7 pruebas Vitest de componentes/lógica/contraste |
| `app/tailwind.config.js` | Tokens institucionales, semáforo separado, Montserrat/Calibri |
| `app/src/index.css` | `@font-face` Montserrat, foco crimson, títulos display |
| `app/public/fonts/Montserrat-Regular.ttf` | Weblog local |
| `tests/e2e/ivoh.spec.ts` | 5 E2E U3: flujo completo, 43/44, evidencia vacía, post-R4, observador |
| `coding_team_report36.md` | Este informe |

No se modificó `docs/02`, `NOM151_ENABLED`, ni los ADR aprobados. La migración 59 fue autorizada expresamente por el supervisor para cerrar B1.

## 3. Módulo M8

### 3.1 Flujo
1. Carga diagnóstico, 44 preguntas (`v_ivoh_questions`), respuestas, checks, ficha R4, BHE y `factor-detail`.
2. Gates visibles: BHE R3 y ficha BIT-R4. Si falta BHE, la captura se bloquea; si falta ficha, se bloquea la validación.
3. Wizard por factor con navegación libre y progreso `n/44`; cada pregunta permite puntaje 0–10 y evidencia obligatoria con tope 2,000 caracteres y aviso de no PII.
4. Rúbrica en `<details>` con los cuatro niveles oficiales; el puntaje y la evidencia se guardan juntos mediante `save-answer`.
5. Resumen por factor con calificación de `factor-detail`; semáforo de texto y radial post-R4.
6. Checklist R4 one-by-one; sin las cinco marcas el botón de validación queda deshabilitado.
7. `validate-r4` con `mode:"areas"` y ficha; al volver, la UI muestra el acta y bloquea edición.

### 3.2 Reglas
- La UI **no calcula** IVOH, factores ni semáforo; sólo muestra `factor-detail`/`v_ivoh_score`.
- La captura no se encola (requiere conexión, como CAT).
- Tras R4, los campos de puntaje/evidencia quedan deshabilitados y se conserva la traza pregunta → rúbrica → evidencia.
- Empresa/observador no capturan ni validan; coordinador/equipo sí.

## 4. Identidad visual

| Token | Valor | Uso |
|---|---|---|
| crimson | `#A62337` | títulos, navegación activa, acentos |
| gold | `#D5AB7C` | bordes, separadores, subtítulos no textuales |
| ink | `#333333` | cuerpo |
| black-title | `#1A1A1A` | H2 |
| gray-note | `#595959` | notas/metadatos |
| beige | `#F5EFEA` | primera columna/filas destacadas |
| blue-alt | `#1A5599` | subtítulos internos moderados |
| semaforo rojo/ámbar/verde | `#C0392B` / `#D68910` / `#1E8449` | sólo indicador de estado |

Montserrat se sirve localmente desde `app/public/fonts` (sin red) y Calibri/Segoe UI/system-ui para cuerpo. Contrastes AA verificados en tests: crimson/tinta/gris/blue-alt ≥ 4.5:1 sobre blanco; el ámbar se usa como fondo/borde/indicador, no como texto.

**Prohibición respetada:** no se incorporaron logotipos del Gobierno en la PWA; no se alteraron PDF EF-07 ni Aula M12.

## 5. Pruebas

### 5.1 pgTAP migración 59

| Suite | Resultado |
|---|---|
| `282_u3_r4_checks_lock.sql` | **14/14** |

Cubre RPC de marcado, autoría, tenant, y bloqueo post-R4 de INSERT/UPDATE/DELETE con 42501.

### 5.2 Vitest

| Suite | Resultado |
|---|---|
| `ivohAreas.test.tsx` (nueva) | **7/7** |
| Total app | **36/36** |
| pgTAP U3 | **14/14** |

Cubre: acordeón de cuatro niveles, captura conjunta, checklist 5/5, bloqueo post-R4, etiquetas de nivel y contraste AA de tokens.

### 5.3 Playwright

| Prueba | Resultado local |
|---|---|
| Wizard 44 respuestas + rúbrica + 5 checks + R4 + post-R4 | **PASS** |
| 43/44 bloquea validación | **PASS** |
| Evidencia vacía bloquea guardado | **PASS** |
| Post-R4 solo lectura | **PASS** |
| Observador no captura/valida | **PASS** |
| Sin BHE R3 bloquea captura/validación | **PASS** |
| Total | **6/6** |

### 5.4 CI

**CI 6/6 requeridos (8/8 total)** en los runs `47705159824` (PR) y `47705148761` (push), head `c4af5ee`; Playwright U3 y suites existentes verdes.

## 6. Desviaciones y justificaciones

1. **Migración 59 autorizada.** El modelo U1/U2 estaba listo, pero B1 exigía un candado server-side; el supervisor autorizó la migración 59 (trigger/policy + RPC auditada) y se actualizó `docs/07` a BD=59.
2. **`/score` retirado de la UI, no del backend.** M8 ya no llama al puente legacy; la EF conserva `/score` para no romper clientes viejos hasta U4/U3 completa. El flujo nuevo usa `save-answer` + `mode:"areas"`.
3. **Checks vía RPC auditada.** `fn_mark_ivoh_check` valida tenant/rol, fuerza autoría y registra auditoría; el trigger/policy 59 bloquea INSERT/UPDATE/DELETE si existe acta `validado_r4`.
4. **Ficha R4 como selector.** Se listan fichas `R4` cerradas del diagnóstico; no se inventa una ficha. Si no existe, la validación se explica y bloquea.
5. **Validación de evidencia también en cliente.** La UI bloquea el botón sin puntaje/evidencia, y la EF/BD vuelven a validar; no sustituye la autoridad server-side.
6. **Montserrat local regular.** Se incrusta el archivo disponible; los pesos bold se sintetizan. No se descarga la fuente en runtime.

## 7. Riesgos

| Riesgo | Impacto | Tratamiento |
|---|---|---|
| Carga de 44 preguntas en una sola vista por factor | UI extensa en móvil | Navegación por factor y acordeones; U4 puede paginar |
| Evidencia libre PII-capaz | Privacidad | Aviso UX, RLS y límite 2,000; sin datos reales |
| Ficha R4 ausente | No se puede validar | Mensaje visible; se cierra en M10 |
| Bridge `/score` backend | Dos caminos temporales | UI ya no lo usa; retirar cuando no haya clientes pre-U3 |
| Checks post-R4 editables | Integridad de auditoría | R4 bloquea respuestas; U4 puede congelar checks |
| Fuente local sólo regular | Jerarquía visual limitada | Bold sintetizado; sustituir por familia completa si el PO la entrega |

## 8. Preparación para U4

U3 deja listo:
- M8 completo sobre 44 preguntas y gate R4.
- Checklist R4 con autoría/timestamp.
- Tema global tokenizado y contraste AA probado.
- Evidencia E2E del flujo completo y de los bloqueos.
- Contratos `save-answer`/`factor-detail`/`validate-r4` integrados en la UI.

**Pendiente U4:** checklist de aceptación del Reporte, ficha de acción priorizada, catálogo de fuentes y demás alcance de los TdR. No se avanzó a U4.

## 9. Verificación pre-merge (a completar)

| Verificación | Resultado |
|---|---|
| BD = repo = 59 | Sí; migración 59 aplicada y registrada en remoto; 0 respuestas/checks/actas |
| `docs/07` | Actualizado a BD=59 |
| `docs/02` intacto | Sí |
| Sin datos reales/PII/secretos | Sí; 0 filas en `ivoh_answers`/`ivoh_r4_checks` |
| Vitest | 36/36 |
| Playwright U3 | 6/6 local |
| CI 6/6 | Sí: `47705159824`/`47705148761`; 8/8 total |
| Reporte en raíz | `coding_team_report36.md` |

**Dictamen:** U3 lista para revisión del supervisor; no se inicia U4 hasta validación.
