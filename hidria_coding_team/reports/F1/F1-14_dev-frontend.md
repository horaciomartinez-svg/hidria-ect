# F1-14a — UI M7 Laboratorio y dictamen (dev-frontend-pwa)

| Campo | Valor |
|---|---|
| **Tarea** | `task-216` — F1-14a (UI Laboratorio/dictamen en muestra) |
| **Agente** | `dev-frontend-pwa` (04) |
| **Rama** | `feature/F1-14a-laboratorio-ui` |
| **Base** | `main` = `15fb80f`; ADR-019 `2d4c995` |
| **Alcance** | Sección Laboratorio en `/muestras/:sampleId`: gate 3/3, formulario por todos los params solicitados, envío EF-10, errores, dictamen global/read-only, EMA, roles/a11y/offline, E2E |
| **Conclusión** | **VERDE local** — `lint` 0 · `typecheck` 0 · `build` 0 · E2E **105 passed + 6 skipped** (9 casos M7 Lab); CI 7/7 en el PR |

---

## 1. Resumen

- **Sección Laboratorio** integrada en `/muestras/:sampleId` (debajo de la cadena de custodia):
  - **Bloqueo si custodia <3/3:** mensaje, enlace al stepper y sin formulario.
  - **Formulario con 3/3:** una fila por **todos** los `params_solicitados` (sin duplicados/extras);
    `valor` numérico, `unidad` con default del catálogo, `metodo` opcional, `dictamen`
    cumple/no cumple. Validación local y envío por **EF-10** (`POST
    /functions/v1/ef-10-dictamen/samples/{id}/dictamen`); no se envía `informe_document_id` en F1-14.
  - **Errores canónicos:** `GATE_CUSTODIA` 409, `VALIDATION_PARAM_NO_SOLICITADO`,
    `VALIDATION_LAB_NO_ACREDITADO`, `VALIDATION_*` 422, `CONFLICT_STATE` 409, 403/401; alertas
    accesibles y refresco.
  - **Read-only tras dictamen:** se oculta el formulario si `samples.dictamen_manual` no es nulo o
    `estado='resultados_recibidos'`; se muestra el global `cumple|parcial|no_cumple` (desde
    `samples`/respuesta, sin recalcular) y las filas con valor/unidad/método/dictamen.
  - **EMA:** banner informativo si `norma_ref` oficial (NOM-001/002/003) y `acreditacion_ema=false`;
    la autoridad sigue siendo el 422 del servidor (no se pre-valida el gate).
- **Roles:** coordinador/equipo capturan; empresa/observador solo lectura (sin formulario).
- **Estados:** sólo `colectada|enviada|en_analisis` para capturar; si no, mensaje bloqueante. Tras
  dictamen `resultados_recibidos`.
- **Sin escritura directa:** la UI no inserta/actualiza `lab_results` ni `samples`; sólo lee por RLS y
  escribe por EF-10. `p6`/matriz se resuelven en DB/EF-07.
- **Offline:** sin formulario/persistencia; aviso de conexión. **A11y:** tabla con `caption`/headers,
  labels por campo, `aria-live` para avisos/errores, texto saneado.

## 2. Contrato y coordinación

- **ADR-019** (`2d4c995`, base `15fb80f`): D1–D10 — todos los params, `metodo` opcional, sin
  `informe_document_id` en UI, global persistido por RPC, read-only por dictamen/estado, gate 3/3,
  EMA server-side, p6 sin cambio.
- **EF-10 (PR #92 draft, head `c52ab26`, `dev-edge-functions`):** ruta/body/respuesta/errores
  confirmados (`ef-10-dictamen/samples/{id}/dictamen`, resultados con boolean, sin
  `dictaminado_*` en respuesta); catálogo `EF-10.dictamen` coordinador/equipo.
- **DB/RPC (#215):** `fn_register_lab_results` service_role-only, append-only, RLS select por
  membresía, propagación a `quality_parameters`; pendiente de merge; UI/E2E mockean hasta entonces.
- **Sin `supabase/**`/`docs/**`** en este PR; SW/manifest intactos.

## 3. Archivos

- `app/src/features/samples/types.ts` — `LabResult`/`LabResultInput`/`DictamenGlobal`, estados de
  captura, validaciones locales, EMA warning, `canCaptureLab`.
- `app/src/features/samples/api.ts` — `lab_results` SELECT por muestra, `emitLabDictamen` (EF-10) y
  mapeo de errores; `SAMPLE_COLUMNS` con `dictamen_manual/dictaminado_*`.
- `app/src/routes/muestras/LaboratorySection.tsx` — sección, gate, formulario, global/read-only,
  errores, EMA, a11y.
- `app/src/routes/muestras/SampleDetailPage.tsx` — integra la sección y recarga el contexto.
- `tests/e2e/laboratorio.spec.ts` — 9 casos UI-level.
- Este reporte.

## 4. E2E (UI-level)

`tests/e2e/laboratorio.spec.ts` — Supabase ficticio (muestra, transferencias, catálogo, lab_results) y
EF-10 mockeado:

| # | Caso | Resultado |
|---|---|---|
| 1 | custodia <3/3: bloqueo, enlace y sin formulario | OK |
| 2 | 3/3: formulario por todos los params, payload EF-10 y read-only | OK |
| 3 | global `cumple` y filas read-only | OK |
| 4 | banner EMA con norma oficial sin acreditación | OK |
| 5 | `GATE_CUSTODIA` y `VALIDATION_LAB_NO_ACREDITADO` | OK |
| 6 | `VALIDATION_PARAM_NO_SOLICITADO` y `CONFLICT_STATE` | OK |
| 7 | validación local de valor numérico | OK |
| 8 | observador: sin formulario | OK |
| 9 | offline: sin formulario/persistencia | OK |

**No cubierto por este E2E:** RPC/trigger/RLS/append-only/auditoría/p6 reales (pgTAP/Deno F1-14b/c),
EF-10 real y E2E real local; el job local ejecuta `empresas.local.spec.ts`; M7 real se documenta como
**no aplicable** en esta entrega.

## 5. Evidencia (local, Chrome)

```
npm run lint       → eslint src ..................................... EXIT 0
npm run typecheck  → tsc --noEmit && tsc -p tsconfig.sw.json --noEmit  EXIT 0
npm run build      → … vite build ................................... EXIT 0
                     PWA v2.0.0 · injectManifest · precache 11 entries
npm run test:e2e   → 105 passed + 6 skipped (11 shell + 14 M1 + 2 guard + 7 M3 + 8 M4 + 8 M5 + 9 M6 + 10 M8 + 9 M10 + 8 M9 + 10 M7 + 9 M7 Lab) EXIT 0
```

## 6. Pendientes / coordinación

1. **EF-10 (PR #92) y DB/RPC (#215):** aún no en `main`; UI/E2E mockean. Al mergear, validar el flujo
   real si se amplía el job local.
2. **Contrato:** confirmar catálogo `EF-10.dictamen` y ruta final; la UI ya usa la ruta de ADR/EF.
3. **Especificaciones/seguridad/QA** sobre el PR (CI 7/7): sin `supabase/**`/`docs/**`, sin datos
   reales; no escribe `lab_results`/`samples`; no expone `service_role`; NOM-151 fuera.
4. **Diferido documentado:** informe/PDF y automatización F2-01, laboratorios externos, NOM-151;
   offline durable (F2); p6/B6 sin cambio.

*Reporte de `dev-frontend-pwa` para F1-14a (task-216).*
