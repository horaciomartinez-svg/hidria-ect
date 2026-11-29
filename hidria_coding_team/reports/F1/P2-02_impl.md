# P2-02 — Implementación CI/calidad

**Base:** `main@5555efe`; rama `feat/P2-02-ci-quality`. Sin migraciones; `docs/02` intacto.

## 1. Vitest en CI

- Job **`Cliente (lint + typecheck + build)`** conserva su nombre y añade el paso
  `Unit tests (Vitest)` → `npm run test:unit` (9/9 local; workspace `app`, jsdom).
- Alias raíz `npm test` para ejecución manual.

## 2. Optimización para PRs documentales

- Nuevo job **`Alcance de cambios`** (`dorny/paths-filter@v3`) con filtro `code`:
  cualquier archivo que no sea `*.md`/`hidria_coding_team/**`.
- `pgTAP`, `E2E Playwright` y `E2E real M1` usan `needs: scope` +
  `if: needs.scope.outputs.code == 'true'`: en PRs exclusivamente documentales se omiten
  contenedores pesados.
- **`Guardas de repositorio`** y **`Cliente`** siempre corren; los 6 nombres required no
  cambian. Las guardas siguen validando secretos, `.env`, migraciones y `docs/02`.

## 3. E2E UI ampliado

- Nueva `tests/e2e/recorrido-ui.spec.ts`: sesión sintética, respuestas REST vacías
  deterministas y recorrido de **10 módulos** (M1, M3–M11) verificando estado explícito y
  shell en cada ruta; incluye M7 muestras y M9 reporte/alternativas.
- Realtime UI sigue cubierto por `realtime.spec.ts` (indicador/lista/offline); no se mockea
  WebSocket (ADR-021); RT-01/02 reales por script de staging.
- `qa/trazabilidad.md`: UI-MOD-01, CI-UNIT-01, CI-DOCS-01, CI-SEC-01.

## Verificación local

- `npm run test:unit` → **9/9**.
- `npx playwright test ... recorrido-ui.spec.ts` → **1 passed**.
- YAML de CI parseado; sin secretos.

## Pendiente

PR/CI 7/7, reviews spec/seguridad/QA y squash; luego report24/checkpoint P2-02.
