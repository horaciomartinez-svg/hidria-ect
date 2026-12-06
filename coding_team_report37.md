# HIDRIA — Informe de cierre del ciclo U1–U4

**Estado:** **U4 implementada, CI verde; pendiente validación del supervisor y squash.**
**Rama:** `feat/U4-tdr-reporte-cierre` · **Base:** `main@5b215a2` (U1–U3 mergeadas)
**Migraciones:** **60** (`20261206030000_u4_tdr_report_cierre.sql`) · **BD=repo=60**
**Restricciones:** sin datos reales, `NOM151_ENABLED=false`, gates G0–G3 intactos, matriz 10/10 intacta, `docs/02` sin tocar.

## 1. Resumen ejecutivo del ciclo

| Fase | Entregable | Estado |
|---|---|---|
| U1 | Modelo IVOH por áreas: 44 preguntas, factores, rúbricas y permisos (migración 57) | Mergeada |
| U2 | EF-06 v2: `save-answer`, `factor-detail`, `validate-r4` modo áreas y gate R4 (migración 58) | Mergeada |
| U3 | M8 por áreas, checklist R4 y tema institucional (migración 59) | Mergeada |
| U4 | TdR: ficha de acción priorizada, checklist de aceptación, catálogo de fuentes, gate EF-07 y cierre (migración 60) | Este PR |

El ciclo cierra con M8 sobre 44 preguntas, R4 con acta inmutable, M9 con emisión condicionada a la matriz 10/10 **más** los 13 criterios de aceptación de los TdR, y la PWA con identidad institucional sin logotipos.

## 2. Cambios U4

| Archivo | Cambio |
|---|---|
| `supabase/migrations/20261206030000_u4_tdr_report_cierre.sql` | Migración 60: ficha de acción, aceptación, fuentes, tope de note y gate |
| `supabase/tests/283_u4_tdr.sql` | 13 aserciones pgTAP (catálogo, RLS, gate, note, ficha, inmutabilidad post-emisión) |
| `supabase/functions/_shared/report_handler.ts` | EF-07 bloquea con `criterios_pendientes` |
| `supabase/functions/_shared/db.ts` | `fetchAcceptancePending` |
| `supabase/functions/_shared/tests/report_handler_test.ts` | Prueba EF-07 del checklist incompleto |
| `supabase/functions/_shared/ivoh_v2.ts` | Retiro del alias `/score` |
| `supabase/tests/150_f1_10_ivoh.sql` | Retirada (flujo legacy cubierto por 280/281/282) |
| `app/src/features/report/{types,api}.ts` | Tipos/contexto/marcado de aceptación |
| `app/src/routes/reporte/ReportDetailPage.tsx` | Checklist TdR y bloqueo de emisión |
| `app/src/features/plan/{api,gantt}.ts`, `app/src/routes/plan/PlanDetailPage.tsx` | Prioridad, indicador, meta y responsable_rol |
| `app/src/features/report/acceptance.test.ts` | 2 pruebas Vitest del checklist |
| `app/src/features/plan/{api,gantt}.ts` | Editor de ficha priorizada (prioridad/indicador/meta/rol) |
| `tests/e2e/reporte.spec.ts` | E2E de checklist incompleto |
| `hidria_coding_team/decisions/ADR-023…025` | ADR de IVOH, aceptación/ficha e identidad |
| `docs/05`, `docs/07` | Conteos y BD=60 |

## 3. Migración 60

### 3.1 Ficha de acción (TdR §12.2)
`action_plan_items` añade `prioridad` (`alta|media|baja`, default `media`), `indicador`, `meta` y `responsable_rol` (rol, sin PII). `v_action_plan_gantt` las expone; no se modifican fechas, hitos, `depende_de` ni el guard de dependencias.

### 3.2 Checklist de aceptación (TdR §2.5)
- `report_acceptance_items`: catálogo de 13 criterios (`check_code`, `label`, `orden`), lectura autenticada.
- `report_acceptance_checks`: marcas por diagnóstico (`diagnostic_id`, `check_code`, `label`, `checked_by`, `checked_at`, `note ≤ 500`), PK compuesta y trigger de auditoría en INSERT/UPDATE.
- RLS por tenant; sólo coordinador/equipo marca; empresa/observador no.
- `fn_reporte_emitible` = matriz 10/10 **AND** 13/13 criterios. La matriz existente no se modifica.

### 3.3 Fuentes oficiales (TdR §5.8)
`reference_sources`: 13 fuentes (INEGI, CONAGUA, SEMARNAT, IMSS, Secretaría de Economía, Gobierno de Tamaulipas), sólo lectura; SELECT limitado a roles de equipo; **sin SELECT para empresa**.

### 3.4 Endurecimiento
`ivoh_r4_checks.note` ≤ 500 (constraint idempotente); se conserva el candado post-R4 de la migración 59.

## 4. EF-07 y UI

- EF-07 comprueba la matriz y `fetchAcceptancePending`; si falta algo devuelve **409** `GATE_REPORTE_INCOMPLETO` con `faltantes` + `criterios_pendientes`.
- M9 muestra el checklist de aceptación, su estado (`n/13`) y deshabilita **Emitir** mientras esté incompleto; el botón de marcado es exclusivo de coordinador.
- M9/Gantt muestra prioridad, indicador/meta y rol responsable.
- Se retiró el alias `/score` de EF-06; la suite 150 se retiró y el flujo legacy queda cubierto por 280/281/282. M13 y `fn_m13_dashboard` no se tocaron.

## 5. Pruebas

| Suite | Resultado local |
|---|---|
| pgTAP `283_u4_tdr.sql` | **13/13** |
| Deno (`_shared` + EFs) | **352/352** |
| Vitest app | **38/38** |
| Playwright M9 | **10/10** (incluye checklist incompleto y fuentes) |
| Playwright M8 | **6/6** (U3) |
| CI | **8/8** en `e51a72a` (runs `47714922287`/`47714926165`) |

## 6. ADR

- **ADR-023:** IVOH por áreas, enmienda a ADR-015 (captura por pregunta, cálculo server-side).
- **ADR-024:** checklist de aceptación TdR y ficha de acción priorizada.
- **ADR-025:** identidad visual institucional, tokens, Montserrat local, AA y sin logotipos.

## 7. Desviaciones y justificaciones

1. **Catálogo separado del marcado.** `report_acceptance_items` contiene los 13 criterios TdR y `report_acceptance_checks` las marcas por diagnóstico; separar evita duplicar el texto normativo por fila y permite RLS/UNIQUE correctos. El gate sigue exigiendo 13/13.
2. **Migración 60 autorizada por el supervisor** para culminar U4; se mantiene forward-only/idempotente y BD=repo=60.
3. **Suite 150 retirada.** El flujo legacy `/score` se eliminó; 280/281/282 cubren captura, cálculo y R4 por áreas.
4. **Aceptación como condición adicional.** La matriz 10/10 no se editó; el gate nuevo es un AND en `fn_reporte_emitible` y EF-07.
5. **Fuentes sin descarga.** El catálogo enlaza portales oficiales; no almacena datos ni ejecuta scraping.
6. **Sin migración de datos**: los planes existentes quedan con `prioridad='media'` y campos nuevos nulos; UI muestra `—`.

## 8. Riesgos residuales

| Riesgo | Impacto | Tratamiento |
|---|---|---|
| Marcar 13 criterios es manual | Puede quedar incompleto | UI muestra `n/13`, EF-07 bloquea con lista |
| `note` libre PII-capaz | Privacidad | Tope 500, RLS por tenant, sin datos reales |
| Fuentes cambian de URL | Enlace obsoleto | Catálogo editable por migración; fecha de consulta en reporte |
| Montserrat sólo Regular | Jerarquía visual | Bold sintetizado; sustituir familia completa |
| `/score` legacy retirado | Clientes pre-U3 fallan | Decisión U4; UI ya usaba `/areas` desde U3 |
| Aceptación no sustituye revisión | Calidad | Sigue siendo checklist de aceptación, no auditoría |

## 9. Gate G-U4

| Criterio transversal | Estado |
|---|---|
| IVOH por áreas / 44 preguntas / rúbricas | Cumplido (U1–U3) |
| R4 gate + acta inmutable + checks | Cumplido |
| TdR §2.5 checklist | Cumplido |
| TdR §12.2 ficha priorizada | Cumplido |
| TdR §5.8 fuentes | Cumplido |
| EF-07 bloqueo 409 con pendientes | Cumplido |
| Matriz 10/10 intacta | Cumplido |
| Tema institucional sin logos / AA | Cumplido |
| BD=repo=60 / docs/02 intacto | Cumplido |
| Sin datos reales/PII/secretos; 0 filas | Cumplido |
| CI 6/6 | Sí: `47714922287`/`47714926165`; 8/8 total |

**Dictamen:** U4 lista para revisión y CI; no se inicia trabajo nuevo. El ciclo U1–U4 queda cerrado funcionalmente con este PR.
