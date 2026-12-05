# F2-05 — Implementación: M9 completo (Plan de Acción Gantt y reporte consolidado)

**Base:** `main@d22514d`; rama `feat/F2-05-gantt`. **BD=54** (migración `20261205030000`); `docs/02` intacto.

## 1. Base de datos (migración 54)

- `action_plan_items` +`hito`, `dependencia_tipo` (`FS`/`SS`), `depende_de`, `linea_base_inicio`, `linea_base_fin`.
- **`v_action_plan_gantt`** (`security_invoker`, RLS): línea base, fechas actuales desplazadas por la **última reprogramación EF-12 del hito** (duración preservada), dependencias y estado.
- **`fn_avance_plan(diagnostic_id)`**: avance % = completadas / no canceladas, `SECURITY INVOKER` (RLS).

## 2. UI

- **`/plan` y `/plan/:diagnosticId`:** Gantt visual (barra base + actual, dependencias FS/SS), tabla accesible WCAG (caption/encabezados), avance real, semáforo F2-04 y enlace a reprogramación EF-12 (coordinador); export **CSV/JSON**; offline deshabilita export/reprogramación.
- **`/reporte/:diagnosticId`:** sección de **reporte consolidado por marco** (NOM-001/002/003, BHE/ISO 46001, IVOH, alternativas R4, ODS 6/9/12/17) con export CSV/JSON; PDF vía EF-07.
- Motor Gantt puro y testeado (`buildGantt`, `planAsCsv`).

## 3. Pruebas

| Suite | Resultado |
|---|---|
| pgTAP | **29 archivos / 886 aserciones**; `250` **12/12** (columnas, avance, base/EF-12, RLS vista/RPC) |
| Deno | **323/323** |
| Vitest | **28/28** (2 nuevas Gantt) |
| Playwright | `plan` 2/2 + `reporte` 8/8; export CSV y offline |
| Lint/typecheck/build | 0 |

## 4. Pendientes / límites

- Reporte consolidado agrega indicadores disponibles vía matriz; el PDF final sigue siendo EF-07.
- Dependencias FS/SS son visuales (no reprograman automáticamente al mover predecesoras); follow-up de motor de constraints.
- `proximo_hito` sigue texto (`F2-04`); Gantt usa fechas de acciones y reprogramaciones.
- Aplicar migración BD=54 en staging tras el merge.
