# F3-01 — Implementación: EF-07 reporte ejecutivo completo

**Base:** `main@a29cf82`; rama `feat/F3-01-ef07`. **Sin migración** (BD=54); `docs/02` intacto.

## 1. Payload avanzado (server-side)

`fetchReportSummary` (EF-07, service_role) amplía el resumen con:
- **NOM-001/002/003:** por parámetro (`param_code`, `dictamen_estado`, límite, norma) desde `lab_results` acotado a muestras del diagnóstico.
- **Custodia M7:** firmas (`sample_id`, secuencia, SHA-256) y muestras 3/3.
- **Plan de Acción F2-05:** acciones totales/completadas, avance y semáforo de atraso/reprogramaciones (EF-12).
- Mantiene CAT/IIH/BHE/IVOH/bitácoras/alternativas y no expone datos fuera del tenant.

## 2. PDF (EF-07)

Secciones nuevas manteniendo PDF 1.4/WinAnsi y SHA-256 reproducible:
- Cumplimiento normativo NOM (hasta 12 parámetros).
- Trazabilidad de cadena de custodia con hashes truncados (hasta 8).
- Plan de Acción y atraso (acciones, avance, semáforo, reprogramaciones).
- Marcos de sostenibilidad (ISO 46001/14001/59020, GRI 303/306, ODS 6/9/12/17).
- Leyenda NOM-151 (`NOM151_ENABLED=false` hasta F3-02).

Se conserva: matriz 10/10, folio `-R1`, R2 `hidria-reports`, HEAD/rehash, `report_emissions`/audit/idempotencia, GET 900 s.

## 3. UI M9

- `/reporte/:id`: consolidado por marco, **historial de emisiones** (`report_emissions`, RLS) y descarga prefirmada.
- Export CSV/JSON ya existente; emisión offline bloqueada con aviso.

## 4. Pruebas

| Suite | Resultado |
|---|---|
| Deno | **325/325** (PDF avanzado + integración `fetchReportSummary` + handler/gate/idempotencia) |
| pgTAP | 29/886 sin cambios (EF-07 F1-12) |
| Vitest | 28/28 |
| Playwright | `reporte` 8/8 (historial incluido) + `plan` 2/2 |
| Lint/typecheck/build | 0 |

## 5. Pendientes

- NOM-151 real (F3-02), PDF con datos reales en E2, ampliar historial a descarga por revisión.
- Sin migración: el payload usa tablas/vistas existentes con RLS; BD=repo=54.
