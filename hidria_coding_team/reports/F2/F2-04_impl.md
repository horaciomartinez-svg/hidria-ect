# F2-04 — Implementación: EF-12 reprogramación de hitos y semáforo de atraso

**Base:** `main@5a8f051`; rama `feat/F2-04-ef12`. **BD=53** (migración `20261205020000`); `docs/02` intacto.

## 1. Base de datos (migración 53)

- **`fn_semaforo_atraso(diagnostic_id)`**: calcula server-side `en_tiempo` / `riesgo_atraso` / `atrasado` desde `proximo_hito` (fecha): >7 días, ≤7 días, fecha pasada; fallback al color persistido si no hay fecha.
- **`v_diagnostic_atraso`** (`security_invoker=true`): diagnósticos bajo RLS + `semaforo_estado`; SELECT authenticated/service_role.
- EF-12 añade `semaforo_estado` a la respuesta consultando la función; conserva `semaforo_atraso` (color) y su semántica de conteo (1 empresa ⇒ amarillo, ≥2 ⇒ rojo).

## 2. EF-12

- Contrato existente verificado: solo `coordinador` del diagnóstico (equipo/observador ⇒ 403), justificación ≥20, fechas coherentes/dentro de 6 semanas, hito con ficha cerrada, idempotencia/audit, 409/422 canónicos.
- Respuesta ampliada con `semaforo_estado`; emite `kanban_refresh`.
- No se encola offline; UI deshabilita.

## 3. UI M2 (`/diagnosticos`)

- Lista de diagnósticos con **semáforo de atraso** calculado y enlace al plan.
- Detalle: próximo hito, semáforo, **historial de reprogramaciones** y formulario (hito, fechas, causa, justificación) solo para coordinador; aviso explícito offline.
- Ruta real sustituye el placeholder de M2; `/diagnosticos/:diagnosticId`.

## 4. Pruebas

| Suite | Resultado |
|---|---|
| pgTAP | **28 archivos / 874 aserciones**; `240` **14/14** (atraso/riesgo/en_tiempo, vista RLS, RPC, historial, audit, rol) |
| Deno | **323/323** (EF-12 reprogramación, validaciones, rol, replay; semáforo) |
| Vitest | 26/26 |
| Playwright | `diagnosticos` **4/4** (semáforo, reprogramación, rol, offline) |
| Lint/typecheck/build | 0 |

## 5. Pendientes

- Rotación/roles “Gestor de Plan” se mapean al rol de diagnóstico `coordinador`; no se añaden roles nuevos (ADR/roles congelados).
- Semáforo depende de que `proximo_hito` esté fechado; si no, usa el color persistido.
- Aplicar migración en staging (BD=53) tras el merge y actualizar docs 52→53.
