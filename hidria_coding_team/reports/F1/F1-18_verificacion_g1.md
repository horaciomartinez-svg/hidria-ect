# F1-18 — Verificación de Gate G1 (pre-merge documental)

**Base:** `main@231ecc0`; **PR documental:** F1-18; **BD=repo=50**; 0 PRs abiertos al iniciar.
**Fecha:** 2026-11-29. Sin datos reales ni secretos.

## Invariantes

| Invariante | Resultado | Evidencia |
|---|---|---|
| `docs/02` byte-idéntico a migración base | ✅ SHA-256 `2A7B6F88…85442CB5` en ambos | `docs/02…sql` vs `supabase/migrations/20261031000000_base_hidria_mdohi.sql` |
| BD = repo = 50 | ✅ 50 migraciones en repo y 50 aplicadas | `supabase_migrations.schema_migrations`; `supabase/migrations/` |
| Sin migraciones nuevas | ✅ diff docs/tablero/traza únicamente | `git diff --stat` |
| Sin secretos/datos reales | ✅ docs y reportes con datos sintéticos | revisión de diff |
| 6 checks required intactos | ✅ ruleset sin cambios | GitHub ruleset |

## Documentos sincronizados

- `docs/01`: estados de bitácora (`en_revision`/`cierre_tardio`), `reporte_emitible` en funciones, RLS `lab_results` SELECT-only + RPC, tablas `api_idempotency`/`report_emissions`, Realtime M-05.
- `docs/04`: EF-15 ruta `/rest/v1/rpc`, idempotencia `api_idempotency`, JWKS ES256/RS256 en §2.1, Realtime privado/observador, EF-15 en resumen, §9 `fn_completeness`.
- `docs/05`: CUS/LAB/ALT/EF-08/RT-03/RT-04 y estado de suites.
- `docs/07` §3: staging real (`https://hidria-staging.pages.dev`, 11 EF, JWKS, BD=50, R2), rollback y estado G1.
- `qa/trazabilidad.md`: actualización F1-18 con conteos y mapeo de IDs.
- `tasks/BACKLOG.md` + `tasks/F1/*`: F1-00…F1-18 `hecha` (F1-08 movida a F2-06), G1 VERDE-OPERATIVO, inventario P2 y E2/E4.

## Suites (evidencia)

pgTAP 25 archivos/818 aserciones; Deno 285; Vitest 9; Playwright 117+6; staging F1-16 JWKS/EF-08/R2/EF-07 10/10; F1-17 RT-01/02/03.

## Dictamen pre-merge

**G1 = VERDE-OPERATIVO** con **E2/E4** y Ola P2 explícitas. El hash final de `main` y el estado post-merge se registran en `coding_team_report22.md` y el checkpoint G1.
