# F1-12a — UI M9 Reporte (dev-frontend-pwa)

| Campo | Valor |
|---|---|
| **Tarea** | `task-189` — F1-12a (UI M9, Reporte + EF-07 + fotos p10) |
| **Agente** | `dev-frontend-pwa` (04) |
| **Rama** | `feature/F1-12a-reporte-ui` |
| **Base** | `main` = `bf6fe6f`; ADR-017 `f2492f7` |
| **Alcance** | `/reporte` + `/reporte/:diagnosticId`: matriz 10/10, R5, fotos p10, emitir EF-07, descarga 900 s, NOM-151, errores/faltantes, a11y/offline, E2E UI-level |
| **Conclusión** | **VERDE local** — `lint` 0 · `typecheck` 0 · `build` 0 · E2E **86 passed + 6 skipped** (8 casos M9); CI 7/7 en el PR |

---

## 1. Resumen

- **Rutas M9:** `/reporte` (diagnósticos visibles por RLS con fase/estado y “reporte emitido”/pendiente)
  y `/reporte/:diagnosticId` (matriz, R5, fotos, emisión y descarga). M9 sale de placeholders.
- **Matriz 10/10:** se lee de **`fn_completeness`** (RPC authenticated) con `orden/nombre/verificado_en/ok`
  y `reporte_emitible`; se muestran checks, badge `10/10` o `N/10`, lista de requisitos faltantes y
  estado R5. La UI **no calcula el gate** ni el AND de requisitos.
- **Fotos p10 (captura mínima):** sección de registro fotográfico con contador `N/8`, fotos existentes
  (folio/entry/descripción) y alta para coord/equipo: selección de ficha V1/V2/V3 + archivo + descripción;
  el documento se sube por **EF-08** y se inserta `photo_log` bajo RLS (`document_id` obligatorio, folio
  server-side). Se enlaza a `/bitacora` si no hay fichas V.
- **Emisión EF-07:** botón sólo para **coordinador** y sólo si `reporte_emitible`/R5 lo permiten; llama
  `POST /functions/v1/ef-07-report/diagnostics/{id}/emit-report`. Muestra `GATE_REPORTE_INCOMPLETO` con
  `details.faltantes` (array de nombres), `GATE_FICHA`, `CONFLICT_STATE`, 403/409/422 con alertas
  accesibles; el servidor sigue siendo la autoridad.
- **Descarga y read-only:** tras emitir se muestra folio `-R1`, fecha y enlace a la **URL prefirmada
  GET 900 s** (sin bytes ni `r2_key` en cliente). Al recargar en estado `reportado`, el coordinador
  obtiene una URL fresca por `GET /ef-07-report/diagnostics/{id}/report`; no se re-emite. Estado
  reportado/botón deshabilitado y leyenda **«Referencia NOM-151 en proceso»**.
- **R5:** se muestran las fichas `logbook_entries` clave R5 (estado) con enlace a `/bitacora`; la
  autoridad de cierre es EF-07.
- **Roles/estados:** emisión sólo coordinador; fotos coord/equipo; empresa/observador lectura (sin
  emisión/fotos); carga/vacío/error/403/offline/config.
- **A11y:** tabla con `caption`/headers, labels, `aria-live` para emisión/fotos, mensajes saneados y
  nomenclatura SDFI/SRHDS/UCI.

## 2. Contrato y coordinación

- **ADR-017** (`f2492f7`, base `bf6fe6f`): D1–D11 — matriz desde `fn_completeness`, emisión única
  `-R1`, PDF/R2 server-side, NOM-151 leyenda, descarga GET 900 s, R5 (≥1 cerrada), foto_log p10
  (captura mínima F1-12), re-prefirmado GET.
- **`dev-edge-functions` (F1-12b, PR #83 draft, head `a4b7eb2`):** rutas
  `ef-07-report/diagnostics/{id}/emit-report` y `GET …/report`; respuesta
  `{diagnostic_id, reporte:{document_id,folio,url_prefirmada_15min,emitido_en}, matriz}`; URL 900 s;
  idempotente sin regenerar PDF; `details.faltantes` array; sólo coordinador.
- **DB/guard (F1-12c/#187):** `photo_log`/guard documento↔diagnóstico/tenant/registered, `documents.folio`,
  RLS y gate; pendiente de merge. La UI/E2E los mockean hasta entonces.
- **Sin `supabase/**`/`docs/**`** en este PR; SW/manifest intactos.

## 3. Archivos

- `app/src/features/report/types.ts` — matriz/reporte/fotos, helpers de gate (solo lectura), fechas,
  leyenda NOM y saneado.
- `app/src/features/report/api.ts` — diagnóstico, RPC `fn_completeness`, bitácora/R5/fotos, EF-07
  emitir/descargar y EF-08 para p10.
- `app/src/features/report/hooks.ts` — listado/detalle con estados/reintento.
- `app/src/routes/reporte/ReportListPage.tsx` — selector y estado de reporte.
- `app/src/routes/reporte/ReportDetailPage.tsx` — matriz, faltantes, R5, fotos p10, emisión/descarga.
- `app/src/router.tsx` — rutas `/reporte` y `/reporte/:diagnosticId`; M9 fuera de placeholders.
- `tests/e2e/reporte.spec.ts` — 8 casos UI-level.
- Este reporte.

## 4. E2E (UI-level)

`tests/e2e/reporte.spec.ts` — Supabase ficticio (diagnóstico, RPC `fn_completeness`, bitácora,
`photo_log`), EF-07 y EF-08 mockeados:

| # | Caso | Resultado |
|---|---|---|
| 1 | matriz 9/10: faltante y Emitir deshabilitado | OK |
| 2 | 10/10: emitir EF-07, folio `-R1` y descarga | OK |
| 3 | reportado: GET re-prefirma URL al recargar, no re-emite | OK |
| 4 | `GATE_REPORTE_INCOMPLETO` en emisión + faltantes | OK |
| 5 | equipo: sin botón de emisión | OK |
| 6 | foto p10: EF-08 + `photo_log` y contador | OK |
| 7 | observador: sin emisión/fotos | OK |
| 8 | vacío y offline | OK |

**No cubierto por este E2E:** RLS/RPC/EF-07/EF-08 reales (pgTAP/Deno F1-12b/c), gate p10/PDF/R2 reales
y E2E real local (requiere F1-12b/c). El job local del CI sólo ejecuta `empresas.local.spec.ts`; M9 real
se documenta como **no aplicable** en esta entrega.

## 5. Evidencia (local, Chrome)

```
npm run lint       → eslint src ..................................... EXIT 0
npm run typecheck  → tsc --noEmit && tsc -p tsconfig.sw.json --noEmit  EXIT 0
npm run build      → … vite build ................................... EXIT 0
                     PWA v2.0.0 · injectManifest · precache 11 entries (785.43 KiB)
npm run test:e2e   → 86 passed + 6 skipped (11 shell + 14 M1 + 2 guard + 7 M3 + 8 M4 + 8 M5 + 9 M6 + 10 M8 + 9 M10 + 8 M9) EXIT 0
```

## 6. Pendientes / coordinación

1. **F1-12b (EF-07, PR #83 draft) y F1-12c (#187 DB/guard/gate):** aún no en `main`; la UI muestra
   errores controlados y el E2E los mockea. Al mergear, validar el flujo real si se amplía el job local.
2. **Descarga read-only:** la UI usa `GET …/report` (sólo coordinador) para URL fresca; empresa/observador
   ven estado reportado sin enlace (ADR D11 restringe la descarga a coordinación). Si el contrato cambia
   a lectura para miembros, ajustar.
3. **p10:** la captura mínima de fotos está implementada; el guard DB (#187) debe exigir documento del
   mismo diagnóstico/tenant/`registered` y folio server-side. La UI no simula 10/10 si la matriz da false.
4. **Spec/seguridad/QA** sobre el PR (CI 7/7): sin `supabase/**`/`docs/**`, sin datos reales; la UI no
   escribe `diagnostics`/`documents` ni calcula el gate; NOM-151 sólo leyenda (EF-13 fuera).
5. **Diferido documentado:** versionado/re-emisión fuera de F1-12; sanitize/notificación/rate limit
   follow-ups ADR D8; captura offline (Dexie/F2); E2E real local.

*Reporte de `dev-frontend-pwa` para F1-12a (task-189).*
