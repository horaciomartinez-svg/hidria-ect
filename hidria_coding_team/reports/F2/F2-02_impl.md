# F2-02 — Implementación: M7 completo (muestreo y custodia)

**Base:** `main@77ea0cc`; rama `feat/F2-02-m7`. **Sin migración** (BD=51); `docs/02` intacto.

## 1. Frontend M7

- **Listado `/muestras`:** filtros por **estado** y **punto de muestreo**, contador de muestras y “Limpiar filtros” (`data-testid` `samples-filters`, `filter-estado`, `filter-punto`, `filter-count`, `filter-clear`).
- **Detalle/custodia:** línea de tiempo de las 3 etapas (muestreo → entrega → recepción) con firmante/rol/org/fecha y **hash SHA-256 visible** (truncado + completo en `title`, `custody-hash-*` / `custody-history-hash-*`); estado de firmas y temperatura/integridad de recepción.
- **Informe de laboratorio (EF-08):** adjunto PDF/imagen con flujo presign → PUT directo a R2 → register; SHA-256 calculado en navegador; el `informe_document_id` se envía a EF-10 y se muestra en modo lectura con descarga **GET prefirmada** (`lab-report-*`).
- **Dictamen NOM consolidado:** se mantiene el desglose por parámetro (`cumple/fuera_de_norma/no_aplica`, límite y norma) de F2-01.
- **Offline:** firmas de custodia, dictamen y adjunto deshabilitados con aviso; sin cola durable para firmas.

## 2. EF-08 (solo lectura/prefirma)

- Nueva ruta `POST /documents/download`: JWT + miembro `coordinador|equipo|empresa` + tenant fail-closed; `presignGetObject` TTL 300; respuesta `{document_id, download_url, expira_en_seg, mime, titulo}`; **nunca** `r2_key`/credenciales.
- `DocumentsDeps.fetchDocument` implementado en runtime (`documents?id=eq...` con `service_role`).

## 3. Pruebas

| Suite | Resultado |
|---|---|
| Deno | **308/308** (`presign` download + tenant/rol) |
| Vitest | 26/26 |
| Playwright | M7 filtros/hash + informe R2; laboratorio 10/10; muestras 11/11 |
| Lint/typecheck/build | 0 |

## 4. Pendientes

- Validación legal NOM/E4 y multi-condición (backlog F2-01).
- Descarga R2 real en staging/piloto (E2) y prueba con archivo real sintético.
- Firma NOM-151 sigue fuera de alcance (notas de custodia actuales).
