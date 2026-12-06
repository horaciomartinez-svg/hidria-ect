# F3-03 — Implementación: M13 tablero agregado anonimizado CAP-01…04

**Base:** `main@9c900da`; rama `feat/F3-03-m13`. **BD=56** (`20261205050000`); `docs/02` intacto.

## 1. Base de datos (migración 56)

- **`v_m13_cap_indicators`** (`security_invoker`, RLS): agregado por municipio/sector con `count >= 3`; columnas `diagnosticos`, `reportados`, `dias_cierre_prom`, `ivoh_prom`, `brecha_prom`. Sin IDs, razón social, RFC ni coordenadas.
- **`fn_m13_dashboard(p_min_k=3)`** (`SECURITY DEFINER`): valida rol `coordinador_srhds`/`admin_institucional`/`observador_directivo`; CAP-01 cobertura, CAP-02 caudal/reúso/brecha/IVOH, CAP-03 conformidad NOM/alternativas R4, CAP-04 Aula/OB3/NOM-151/auditoría. `k` mínimo 3; grupos pequeños suprimidos.
- Sin tablas nuevas; no se exponen filas individuales.

## 2. Frontend M13

- `/informes` (alias `/indicadores`, `/tablero-estatal`): tarjetas CAP-01…04, tabla por corredor/sector, export CSV/JSON con **sanitización anti-fórmula**, aviso y export deshabilitado offline.

## 3. Pruebas

| Suite | Resultado |
|---|---|
| pgTAP | **31 archivos / 909 aserciones**; `270` **14/14** (rol, k, sin PII, conformidad, ACL) |
| Vitest | **29/29** (CSV M13 anti-fórmula) |
| Playwright | `indicadores` **2/2** (KPI/export/offline) |
| Deno | 336/336 (sin cambios) |
| Lint/typecheck/build | 0 |

## 4. Cierre

Con F3-03 se cierra técnicamente el plan de ingeniería (F1–F3). Quedan E2/E4 (piloto, PSC real, R2, WAF) fuera del alcance de código.
