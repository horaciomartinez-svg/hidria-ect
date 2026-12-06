# ADR-024 — Checklist de aceptación TdR y ficha de acción priorizada

**Estado:** aceptado (Lead) — base `main@5b215a2`, cierre U4.
**Aplica a:** `report_acceptance_items`, `report_acceptance_checks`, `reference_sources`, `action_plan_items`, `v_action_plan_gantt`, EF-07, M9 y M2.

## Contexto

Los TdR del Reporte MD-OHI §2.5 definen 13 criterios de aceptación; §12.2 exige que cada acción del Plan tenga prioridad, indicador, meta y responsable por rol. La matriz 10/10 existente sigue siendo el gate duro y **no se sustituye**.

## Decisión

1. **Catálogo de aceptación** `report_acceptance_items`: 13 `check_code`/`label`/`orden`, lectura autenticada. Es la fuente de la lista TdR §2.5.
2. **Marcas por diagnóstico** `report_acceptance_checks`: PK `(diagnostic_id, check_code)`, `label`, `checked_by` forzado, `checked_at`, `note` ≤ 500. RLS por tenant; sólo coordinador/equipo marca; trigger de auditoría en INSERT/UPDATE.
3. **Gate adicional:** `fn_reporte_emitible` = matriz 10/10 **AND** 13/13 criterios. EF-07 devuelve 409 `GATE_REPORTE_INCOMPLETO` con `criterios_pendientes`; no altera las 10 filas ni sus reglas. La UI deshabilita «Emitir» mientras falte un criterio.
4. **Ficha de acción:** `action_plan_items` añade `prioridad` (`alta|media|baja`), `indicador`, `meta` y `responsable_rol` (rol, sin PII). `v_action_plan_gantt` las expone sin tocar la lógica de fechas, hitos ni `depende_de`; el guard existente sigue vigente.
5. **Fuentes oficiales** `reference_sources`: catálogo de sólo lectura TdR §5.8 (INEGI, CONAGUA, SEMARNAT, IMSS, Secretaría de Economía, Gobierno de Tamaulipas). SELECT para roles de equipo; **sin SELECT para empresa**; sin datos dinámicos ni rastreo.
6. **Sin editor de documentos:** la plataforma sólo verifica y registra aceptación; no genera ni edita el reporte fuera de EF-07.

## Consecuencias

- Migración 60 (BD=repo=60); la matriz 10/10 permanece intacta.
- El reporte no puede emitirse sin la aceptación explícita de los 13 criterios.
- El catálogo de fuentes se expone en M9 y queda disponible para el aparato de referencias del reporte, sin incorporar contenido propietario ni scraping.
