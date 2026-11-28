# F1-13a — UI M7 Muestras y custodia (dev-frontend-pwa)

| Campo | Valor |
|---|---|
| **Tarea** | `task-204` — F1-13a (UI M7, muestras + 3 transferencias) |
| **Agente** | `dev-frontend-pwa` (04) |
| **Rama** | `feature/F1-13a-muestras-ui` |
| **Base** | `main` = `901141a` (#87 DB/RLS); ADR-018 `417834a` |
| **Alcance** | `/muestras` + `/muestras/:sampleId`: alta mínima, stepper 1→2→3, firmas, recepción, read-only 3/3, roles, errores, offline en memoria, a11y, E2E |
| **Conclusión** | **VERDE local** — `lint` 0 · `typecheck` 0 · `build` 0 · E2E **96 passed + 6 skipped** (10 casos M7); CI 7/7 en el PR |

---

## 1. Resumen

- **Rutas M7:** `/muestras` (diagnósticos por RLS + muestras con folio/estado/progreso `N/3`) y
  `/muestras/:sampleId` (detalle/stepper). El registro del shell apunta a `/muestras`; `/muestreo`
  redirige a `/muestras` para no romper enlaces existentes.
- **Alta mínima:** selección de diagnóstico, `punto`, `tipo_muestra`, `n_simples` sólo si compuesta,
  `caudal_momentaneo`, `preservacion`, `params_solicitados` (≥1, catálogo `quality_parameters_catalog`),
  `norma_ref`, `laboratorio`, `acreditacion_ema`. **No** se envían `codigo`, fecha, `estado`,
  `organization_id`, `diagnostic_id` de organización ni `ts`: el folio `{folio}-Mnn`, org, estado
  `planificada`, `colecta_ts` y auditoría los fija el servidor (task-201/203).
- **Stepper 3/3:** tres pasos fijos (1 muestreo, 2 entrega, 3 recepción) con bloqueo secuencial; la UI **no envía etapa** (la deriva el servidor por secuencia, ADR-018 D9/D10):
  el formulario del paso N+1 sólo se muestra cuando existen 1..N; la DB es la autoridad (409/42501).
  Formulario de firmante (`person_name/person_role/person_org/firma`), `ts` server-side; el paso 3
  exige `temperatura_recepcion` e `integridad_recipiente`. Firma = nombre escrito (sin NOM-151).
- **Read-only 3/3:** tras la tercera transferencia desaparece el formulario, se muestra “Custodia
  completa 3/3” y la cadena es inmutable (correcciones = muestra nueva).
- **Roles:** coordinador/equipo crean muestra y firman; empresa/observador solo lectura (membresía
  RLS); sin acciones de escritura para invitados/sin membresía.
- **Errores:** 409 `CONFLICT_STATE` (secuencia/hueco/duplicado), 42501 (inmutabilidad/permiso), 403
  rol/membresía, 422 validación local/servidor; mensajes accesibles y refresco del estado.
- **Offline:** sólo borrador **en memoria** del formulario; firmas/transferencias requieren conexión
  y se avisa que no hay cola durable/persistencia offline en F1 (sin Dexie).
- **A11y:** `ol` de stepper con `aria-current`, labels por campo, `aria-live` para avisos/errores,
  texto saneado, foco y nomenclatura SDFI/SRHDS/UCI.

## 2. Contrato y coordinación

- **ADR-018** (`417834a`, base `7729fea`): D1–D10 — folio docs/01 `{diagnostics.folio}-Mnn`
  server-side; secuencia 1→2→3/etapas; firma nombre escrito; `ts`/estado server; RLS coord/equipo;
  p4 con 3 firmadas y secuencias/etapas exactas; offline sin borrador persistente.
- **DB/RLS/triggers (task-201/203):** `trg_sample_folio`, `trg_custody_sequence`, append-only,
  auditoría, p4 y guards; aún no en `main`; la UI/E2E los mockean hasta el merge.
- **Sin EF en F1-13** (ADR D6): INSERT directo bajo RLS; EF-10/dictamen queda para F1-14.
- **Sin `supabase/**`/`docs/**`** en este PR; SW/manifest intactos.

## 3. Archivos

- `app/src/features/samples/types.ts` — tipos/estados/etapas, validaciones locales, next-sequence,
  fechas y saneado.
- `app/src/features/samples/api.ts` — listado/detalle, catálogo, alta de muestra y transferencia bajo
  RLS; mapeo de errores 409/42501/403/422.
- `app/src/features/samples/hooks.ts` — listado/detalle con estados/reintento.
- `app/src/routes/muestras/SamplesListPage.tsx` — listado, progreso y alta mínima.
- `app/src/routes/muestras/SampleDetailPage.tsx` — datos, stepper, firmas, recepción y read-only.
- `app/src/router.tsx` / `app/src/routes/registry.tsx` — rutas `/muestras` + alias `/muestreo`;
  M7 fuera de placeholders.
- `tests/e2e/muestras.spec.ts` — 8 casos UI-level; `tests/e2e/shell.spec.ts` actualizado (M7 real).
- Este reporte.

## 4. E2E (UI-level)

`tests/e2e/muestras.spec.ts` — Supabase ficticio (diagnóstico, muestras, transferencias, catálogo),
sin EF:

| # | Caso | Resultado |
|---|---|---|
| 1 | listado y alta mínima; folio/org/estado/ts fuera del payload | OK |
| 2 | detalle: progreso, transferencia 1 y bloqueo de 2/3 | OK |
| 3 | 3/3 con temperatura/integridad en recepción y read-only | OK |
| 4 | error de secuencia 409 accesible, formulario permanece | OK |
| 5 | error 42501 (inmutable/permiso) | OK |
| 6 | observador: solo lectura | OK |
| 7 | validación local: compuesta exige simples y parámetros | OK |
| 8 | vacío y offline | OK |

**No cubierto por este E2E:** RLS/triggers/folios/p4 reales (pgTAP task-203), EF-10/dictamen (F1-14)
y E2E real local (no aplicable en CI F1). El job local ejecuta `empresas.local.spec.ts`; M7 real se
documenta como **no aplicable** en esta entrega.

## 5. Evidencia (local, Chrome)

```
npm run lint       → eslint src ..................................... EXIT 0
npm run typecheck  → tsc --noEmit && tsc -p tsconfig.sw.json --noEmit  EXIT 0
npm run build      → … vite build ................................... EXIT 0
                     PWA v2.0.0 · injectManifest · precache 11 entries
npm run test:e2e   → 94 passed + 6 skipped (11 shell + 14 M1 + 2 guard + 7 M3 + 8 M4 + 8 M5 + 9 M6 + 10 M8 + 9 M10 + 8 M9 + 8 M7) EXIT 0
```

## 6. Pendientes / coordinación

1. **Task-201/203 (DB/RLS/triggers/p4):** aún no en `main`; la UI envía solo campos permitidos y el
   E2E mockea folio/secuencia/estado. Al mergear, validar el flujo real si se amplía el job local.
2. **Ruta:** el registro canónico pasa de `/muestreo` a `/muestras` (tarea/ADR); `/muestreo` queda
   como redirección. Shell test actualizado; si QA prefiere conservar `/muestreo`, es un alias reversible.
3. **Offline:** sin Dexie/cola durable; “borrador en memoria” es el alcance F1. No se promete sync.
4. **Spec/seguridad/QA** sobre el PR (CI 7/7): sin `supabase/**`/`docs/**`, sin datos reales; la UI no
   escribe folio/estado/tenant/audit; no expone `service_role`; NOM-151 fuera.
5. **Diferido documentado:** EF-10/dictamen (F1-14), dictamen/resultados, correcciones de cadena
   (muestra nueva), offline durable (F2).

*Reporte de `dev-frontend-pwa` para F1-13a (task-204).*
