# F1-15a — UI M9 Alternativas y validación R4 (dev-frontend-pwa)

| Campo | Valor |
|---|---|
| **Tarea** | `task-230` — F1-15a (UI Alternativas/R4) |
| **Agente** | `dev-frontend-pwa` (04) |
| **Rama** | `feature/F1-15a-alternativas-ui` |
| **Base** | `main` = `d4d832a`; ADR-020 `ef37db1` |
| **Alcance** | `/alternativas` + `/alternativas/:diagnosticId`: lista, CRUD borrador, `verificado_v3`, retorno opcional, Validar R4 (RPC), gates informativos, read-only, errores, a11y/offline/E2E |
| **Conclusión** | **VERDE local** — `lint` 0 · `typecheck` 0 · `build` 0 · E2E **114 passed + 6 skipped** (9 casos M9 ALT); CI 7/7 en el PR |

---

## 1. Resumen

- **Rutas:** `/alternativas` (diagnósticos visibles por RLS) y `/alternativas/:diagnosticId` (cartera).
- **Lista/cartera:** jerarquía 1–5 (Reducir…Repensar), descripción, factores IVOH F1–F6, ahorro
  m³/año, ahorro financiero, CAPEX/OPEX, retorno simple, prioridad, `verificado_v3` y estado R4.
- **CRUD borrador:** alta/edición/eliminación por PostgREST bajo RLS para coord/equipo; DELETE con
  confirmación; payload sin `validado_r4/validado_por/validado_en` ni tenant; `verificado_v3`
  checkbox; `retorno_simple` opcional.
- **Validar R4:** botón sólo coordinador; llama `fn_validate_alternatives_r4` vía `supabase.rpc` con
  `p_idempotency_key` UUID y `p_request_hash=null`; muestra resultado/replay y refresca.
  Tras validar, la cartera es read-only y muestra `validado_por`/`validado_en`.
- **Gates informativos:** BHE R3, ficha BIT-R4 cerrada y “todas V3” se muestran como señales con
  enlaces a `/bhe/:diagnosticId` y `/bitacora`; la UI **no decide el gate**: la RPC devuelve
  `GATE_BHE_R3`/`GATE_FICHA`/`CONFLICT_STATE` 409, `VALIDATION_ALTERNATIVAS` 422, 403.
- **Roles:** coordinador valida; coord/equipo capturan; empresa/observador solo lectura.
- **Offline:** CRUD/validación deshabilitados; sin persistencia offline.
- **A11y:** tabla con `caption`/headers, labels por campo, `aria-live` para avisos/errores, texto
  saneado. `p9` sólo se muestra; DB/EF-07 es autoridad.

## 2. Contrato y coordinación

- **ADR-020** (`ef37db1`): CRUD RLS en borrador; validación RPC authenticated sólo coordinador;
  respuesta `{ok,replayed,data:{diagnostic_id,validadas:int,validado_en}}`; `p_request_hash=null`;
  DELETE en borrador; read-only con `validado_por/en`; gates en servidor; p9 DB.
- **DB/RPC (task-229):** migración/trigger/RLS + `fn_validate_alternatives_r4`; pendiente de merge; la
  UI/E2E los mockean hasta entonces.
- **Sin EF** en F1-15 (ADR D6); sin `supabase/**`/`docs/**` en este PR; SW/manifest intactos.

## 3. Archivos

- `app/src/features/alternatives/types.ts` — modelo, jerarquías/factores/prioridades, validaciones,
  roles, helpers de cartera y saneado.
- `app/src/features/alternatives/api.ts` — listado/contexto, CRUD PostgREST, gates informativos
  (BHE/ficha) y RPC de validación R4 con mapeo de errores.
- `app/src/features/alternatives/hooks.ts` — listado/detalle con estados/reintento.
- `app/src/routes/alternativas/AlternativesListPage.tsx` — selector de diagnóstico.
- `app/src/routes/alternativas/AlternativesDetailPage.tsx` — cartera, CRUD, gates, validación,
  read-only, confirmación de borrado.
- `app/src/router.tsx` — rutas `/alternativas` y `/alternativas/:diagnosticId`.
- `tests/e2e/alternativas.spec.ts` — 9 casos UI-level.
- Este reporte.

## 4. E2E (UI-level)

`tests/e2e/alternativas.spec.ts` — Supabase ficticio (diagnóstico, alternatives, BHE, bitácora) y RPC
mockeada:

| # | Caso | Resultado |
|---|---|---|
| 1 | lista/alta con payload de borrador sin campos de validación | OK |
| 2 | edición y eliminación en borrador con confirmación | OK |
| 3 | coordinador valida R4 (RPC/idempotencia) y read-only | OK |
| 4 | gates informativos y `GATE_BHE_R3` | OK |
| 5 | equipo captura pero no valida | OK |
| 6 | observador solo lectura | OK |
| 7 | cartera validada read-only con validador/fecha | OK |
| 8 | validación local descripción/factores/verificado | OK |
| 9 | vacío y offline | OK |

**No cubierto por este E2E:** RLS/trigger/RPC/auditoría/p9 reales (pgTAP F1-15b/c) y E2E real local;
el job local ejecuta `empresas.local.spec.ts`; M9 ALT real se documenta como **no aplicable** en esta
entrega.

## 5. Evidencia (local, Chrome)

```
npm run lint       → eslint src ..................................... EXIT 0
npm run typecheck  → tsc --noEmit && tsc -p tsconfig.sw.json --noEmit  EXIT 0
npm run build      → … vite build ................................... EXIT 0
                     PWA v2.0.0 · injectManifest · precache 11 entries
npm run test:e2e   → 114 passed + 6 skipped (11 shell + 14 M1 + 2 guard + 7 M3 + 8 M4 + 8 M5 + 9 M6 + 10 M8 + 9 M10 + 8 M9 + 10 M7 + 9 M7 Lab + 9 M9 ALT) EXIT 0
```

## 6. Pendientes / coordinación

1. **DB/RPC (task-229):** migración/RLS/trigger/`fn_validate_alternatives_r4` aún no en `main`; la UI
   muestra gates informativos y el E2E mockea. Al mergear, validar el flujo real.
2. **Contrato:** confirmar catálogo/firma RPC y shape final en pgTAP.
3. **Spec/seguridad/QA** sobre el PR (CI 7/7): sin `supabase/**`/`docs/**`, sin datos reales; la UI no
   escribe `validado_*`; no expone `service_role`; p9 sólo lectura.
4. **Diferido documentado:** reapertura/versiones de cartera, Plan de Acción/Gantt (F2-05), offline
   durable (F2), E2E real local.

*Reporte de `dev-frontend-pwa` para F1-15a (task-230).*
