# Reporte Integral de Programación y Cierre de Ingeniería HIDRIA



**Plataforma del Ecosistema de Circularidad Tecnológica — HIDRIA**  

**Programa «Empresas Hídricamente Responsables» · Metodología MD-OHI**  

**SDFI – SRHDS · Gobierno del Estado de Tamaulipas · UCI**



| Ficha del documento | Valor |

|---|---|

| Versión | 1.0 |

| Fecha de corte | 2026-12-06 |

| Repositorio | `horaciomartinez-svg/hidria-ect` |

| Línea base técnica congelada | `3687c5b` (2026-12-05) |

| `main` documental al corte | `975ddea` (solo documentación posterior) |

| Base de datos | Supabase Postgres `zucalshlfcxejpukshxl` |

| Migraciones | **BD = repo = 56** |

| Estado de PRs | **0 previos; #134 en revisión** |

| `docs/02` SHA-256 | `2A7B6F8888040990B109F580F6BE50F7F03BF7D9FF7B2299D7BD50BC85442CB5` |

| Snapshot pre-piloto | `C:\Proyectos\hidria_backups\snapshot_pre_piloto_2026-12-05.sql` · 862,335 bytes · SHA-256 `83C1FBE106EE6DF651E44E2C1F3A3BF73EFF20924BF27B81491D7DBE89A000DF` |

| Alcance | Fases 0, 1, 2, 3, Ola P2, limpieza pre-producción y cierre documental |



> **Nota de auditoría sobre la línea base.** La orden de cierre cita `main@3687c5b` como base técnica. Ese commit corresponde al cierre de Fase 3/Gate G3 y a la migración 56. Después se fusionaron únicamente tres PR documentales (#131, #132 y #133) para la Guía del Usuario; el `main` actual es `975ddea`. No hubo cambios de código funcional, migraciones ni BD en esos PR. Este reporte usa `3687c5b` como **baseline técnico** y `975ddea` como **HEAD documental**.



---



## 1. Resumen ejecutivo y estado final del sistema



### 1.1 Visión y modelo de operación



HIDRIA es la plataforma digital del **Programa «Empresas Hídricamente Responsables»** de la **Secretaría de Recursos Hidráulicos para el Desarrollo Social de Tamaulipas (SRHDS)**, operada por la **Subsecretaría de Desarrollo y Fomento Industrial** y apoyada por la **UCI (Unidades de Circularidad Industrial)**. Su metodología rectora es la **MD-OHI — Metodología de Diagnóstico para la Optimización Hídrica Industrial**, diseñada para ejecutarse en **seis semanas naturales**, con **tres visitas de campo (V1, V2, V3)** y **cinco reuniones con la empresa (R1–R5)**.



**Nota de nomenclatura:** «SDFI – SRHDS» es la denominación programática usada en la orden de cierre; la portada institucional vigente de la Guía del Usuario usa **SRHDS** y **Subsecretaría de Desarrollo y Fomento Industrial**. Ambas identifican a la misma entidad responsable.

El modelo de ejecución es de **Triple Hélice**: SRHDS, empresa, universidad y CIT trabajan con contrapartes designadas, un solo expediente por planta y tres productos verificables: **Balance Hídrico Enriquecido (BHE)**, **Calificación IVOH** y **Reporte con Plan de Acción**.



### 1.2 Estado final



| Dimensión | Estado final |

|---|---|

| Código y esquema | `main` técnico `3687c5b`; 56 migraciones; 13 Edge Functions; PWA M1–M13 |

| Base remota | Limpia: `auth.users=0`, `diagnostics=0`, `audit_log=0`, `companies=0`; catálogos preservados |

| R2 | `hidria-docs=0`, `hidria-reports=0` objetos |

| Gates | G0 **AMARILLO-OPERATIVO**; G1 **VERDE-OPERATIVO**; G2 **VERDE**; G3 **VERDE** |

| Pruebas | pgTAP **31 archivos / 914 aserciones**; Deno **336/336**; Vitest **29/29**; Playwright: 22 archivos / **156 pruebas enumeradas** |

| CI | **6 checks requeridos** verdes; jobs auxiliares de alcance y E2E real no requerido |

| Seguridad | RLS en **51/51** tablas públicas; **120 políticas**; **71 triggers** en `public`; 9 de inmutabilidad |

| Documentación | `docs/01`–`docs/08`, ADR-000…ADR-022, `qa/trazabilidad.md`, 140 archivos de reporte en `hidria_coding_team/reports/` (4 `coding_team_report*.md`) |

| Despliegue | Piloto **no iniciado**; pendiente E2/E4, WAF/B10, PSC real y acta legal |



### 1.3 Gates



| Gate | Dictamen | Evidencia principal | Condición |

|---|---|---|---|

| **G0 — Validación** | AMARILLO-OPERATIVO | `hidria_coding_team/reports/F0/00-supervisor_estado.md`, PR #2/#3 | E1/E3 resueltas; E2/E4 abiertas y autorizadas como excepciones |

| **G1 — MVP núcleo** | VERDE-OPERATIVO | `hidria_coding_team/reports/F1/F1-18_verificacion_g1.md`, PR #105 | E2/E4 y Ola P2 explícitas |

| **G2 — Plataforma completa** | VERDE | `hidria_coding_team/reports/F2/F2-05_impl.md` | 0 PRs, CI 7/7, BD=repo=54, `docs/02` intacto |

| **G3 — Piloto / cierre técnico** | VERDE | `hidria_coding_team/reports/F3/F3-03_impl.md` | 0 PRs, CI 7/7, BD=repo=56, sin datos reales |



### 1.4 Hallazgos ejecutivos de auditoría



1. **La ingeniería está cerrada y congelada**: no hay migraciones posteriores a la 56 ni cambios funcionales después de G3; los PR #131–#133 son exclusivamente documentales (guía del usuario).

2. **La base está limpia y respaldada**: el snapshot pre-piloto existe fuera de Git; la base remota tiene cero filas transaccionales y cero objetos R2.

3. **El piloto no es un “go” automático**: requiere E2 (proyecto/buckets de Piloto), E4 (acta legal NOM), zona Cloudflare/WAF y PSC real RFC 3161/ASN.1.

4. **Hay deriva documental menor**: `docs/05` conserva conteos históricos (285 Deno / 9 Vitest) y `docs/07` una línea con BD=55; este reporte fija los valores auditados (336/29/56). Ver §7.4.

5. **No se implementó envelope encryption/Vault**: el diseño usa R2 privado con URLs SigV4 y cifrado del proveedor; la columna `dek_id` existe, pero no hay KMS/Vault de aplicación. Se documenta como brecha P2, no como capacidad existente.

6. **EF-13 no está desplegada** en el proyecto remoto: responde 404; el flag `NOM151_ENABLED=false` está configurado. El piloto debe desplegarla y validar el PSC real.



---



## 2. Arquitectura técnica implementada



### 2.1 Stack definitivo



| Capa | Tecnología / versión | Uso |

|---|---|---|

| Frontend | React 18.3, TypeScript 5.6, Vite 5.4, Tailwind 3.4 | PWA M1–M13, tema institucional AA |

| Estado/offline | Dexie 4.4 + IndexedDB, Workbox 7.4 | Cola local, LWW por campo, precache PWA |

| Cliente de datos | `@supabase/supabase-js` 2.45, React Router 7.18 | Auth, PostgREST, RPC, Realtime |

| Backend | Supabase Postgres 17.11, RLS, JWT ES256/JWKS, Realtime | Multi-tenant, claims, políticas, canales privados |

| Edge Functions | Deno 2.9.6, 13 funciones EF-01…EF-13 | Contratos de negocio y gates |

| Storage | Cloudflare R2 `hidria-docs`/`hidria-reports`, SigV4 | Evidencia, PDF y constancias; buckets privados |

| Perímetro | Cloudflare Pages, WAF/rate-limit (B10) | Staging/piloto; WAF pendiente de zona |

| Pruebas | pgTAP, Deno Test, Vitest, Playwright 1.55 | SQL, EF, UI y E2E |

| CI/CD | GitHub Actions, ruleset de 6 checks | Guardas, cliente, Deno, pgTAP, E2E, seguridad |



### 2.2 Topología



```text

Navegador PWA (React 18 + Dexie)

  │  JWT ES256 + claims (organization_id, tenant_id, global_role)

  ▼

Supabase Auth ── custom_access_token_hook ──► Postgres (RLS 51 tablas)

  │                                              │

  ├── PostgREST / RPC ◄─────────────────────────┤

  ├── Realtime canales privados                 │

  └── Edge Functions Deno ──► RPC service_role ─┘

        │

        ├── Cloudflare R2 (docs/reports, SigV4, 0 objetos en pre-piloto)

        └── PSC NOM-151 (EF-13, flag=false, no desplegada)

```



### 2.3 Índice de decisiones de arquitectura



| ADR | Decisión |

|---|---|

| ADR-000 | Plantilla de decisiones |

| ADR-001 | Stack y enforcement técnico |

| ADR-002 | Estructura del monorepo |

| ADR-003 | Plan de fases operativo |

| ADR-004 | Excepciones de Fase 0 |

| ADR-005 | Claims, grants y correcciones |

| ADR-006 | Realtime y consistencias |

| ADR-007 | Seed sintético |

| ADR-008 | Criterio PWA/CDP |

| ADR-009 | Excepción de migración de comentario |

| ADR-010 | Candado de UPDATE de `diagnostics` |

| ADR-011 | Alcance de invitado |

| ADR-012 | EF-08 presign, membresía y TTL 300 s |

| ADR-013 | RPC transaccionales EF-01/EF-12 |

| ADR-014 | BHE y EF-05 |

| ADR-015 | IVOH, semáforo y EF-06 |

| ADR-016 | Bitácora, firmas, 24 h y EF-02 |

| ADR-017 | Reporte, folio -R1 y EF-07 |

| ADR-018 | Muestras y custodia |

| ADR-019 | Laboratorio y dictamen |

| ADR-020 | Alternativas R4 |

| ADR-021 | Cliente Realtime |

| ADR-022 | Límites normativos NOM |



### 2.4 Reglas metodológicas duras implementadas



| Regla | Implementación | Evidencia |

|---|---|---|

| Brecha BHE ≤ 10 % | Cálculo server-side, validación R3, gate F5 | EF-05, `v_bhe_summary`, suites BHE |

| IVOH 0–10 con semáforo | 6 factores, rúbrica, RPC y gate R4 | EF-06, `v_ivoh_score` |

| Matriz 10/10 | `fn_completeness` / `fn_reporte_emitible`; emisión EF-07 bloqueada | EF-07, M9 |

| Custodia 3 firmas | 3 transferencias firmadas por muestra; dictamen EF-10 bloqueado sin ellas | M7, `custody_transfers` |

| Bitácora ≤ 24 h | Temporizador, guardas de cierre y estados tardíos | M10, EF-02 |

| Folios server-side | `diagnostics.folio`, `report_emissions.folio -R1` | Migraciones 01/12, RPC |

| Anonimización k ≥ 3 | `v_m13_cap_indicators` + `fn_m13_dashboard` con supresión | Migración 56, pgTAP 270 |

| Offline seguro | Cola idempotente CAT; emisión/reprogramación/NOM-151 nunca encoladas | P2-03, E2E/offline |



### 2.5 Objetos de base de datos auditados



| Objeto | Conteo actual |

|---|---:|

| Migraciones aplicadas | 56 |

| Tablas `public` | 51 |

| Tablas `public` con RLS | 51 |

| Políticas RLS | 120 |

| Vistas `public` | 14 |

| Triggers habilitados en `public` | 71 |

| Triggers de inmutabilidad | 9 |

| `cat_items` | 47 |

| `course_modules` | 8 |

| `normative_limits` | 20 |

| `quiz_questions` | 14 |

| `auth.users` | 0 |

| `diagnostics` | 0 |



---



## 3. Cronología completa de desarrollo



### 3.1 Fases



| Fase | Periodo | Alcance | BD al cierre | Gate |

|---|---|---|---:|---|

| F0 — Validación | 2026-11-07 | Fundación, MCP, esquema, RLS, CI, Cloudflare, equipo | 3 | G0 AMARILLO-OPERATIVO |

| F1 — MVP núcleo | 2026-11-07 → 2026-11-29 | M1–M12, EF-01…EF-12, RLS, Realtime, seguridad | 50 | G1 VERDE-OPERATIVO |

| Ola P2 | 2026-11-29 | Hardening JWKS/cabeceras/R2, Vitest/CI, offline-first | 50 | P2 cerrada |

| F2 — Plataforma completa | 2026-12-05 | F2-01…F2-05: NOM/EF-10, M7, EF-11, EF-12, Gantt M9 | 54 | G2 VERDE |

| F3 — Piloto | 2026-12-05 | F3-01 EF-07, F3-02 EF-13, F3-03 M13 | 56 | G3 VERDE |

| Cierre documental | 2026-12-05 → 2026-12-06 | Guía del Usuario y este reporte | 56 | — |



### 3.2 Tabla maestra de tareas



| ID | Entregable | PRs / commits | BD | Dictamen |

|---|---|---|---:|---|

| F0-01 | MCP GitHub y alcance del token | #1 `f6b99ce`; `4ab8d20` | 0 | VERDE |

| F0-02 | MCP Supabase, proyecto y 3 migraciones | #1 `4ab8d20` | 3 | VERDE |

| F0-03 | `.env`, `.gitignore`, secret scanning | #1 `4ab8d20` | 3 | VERDE |

| F0-04 | Esquema, RLS, vistas, seeds | #1 `4ab8d20` | 3 | VERDE |

| F0-05 | Banco de preguntas protegido | #1 `4ab8d20` | 3 | VERDE |

| F0-06 | Protección de `main` y ruleset | #2 `1da64d0`; #3 `8008a64` | 3 | VERDE (E1) |

| F0-07 | CI mínima en verde | #1 `1da64d0` | 3 | VERDE |

| F0-08 | Monorepo y `.env.example` | #1 `4ab8d20` | 3 | VERDE |

| F0-09 | Cloudflare R2 y Pages | #1 `4ab8d20` | 3 | VERDE (staging 200) |

| F0-10 | Auth hook y claims | #3 `8008a64`; #9 `f83569a` | 3 | VERDE (E3) |

| F0-11 | Equipo, TEAM.md y backlog | #1 `1da64d0` | 3 | VERDE |

| **F0-12** | **Gate G0** | #2/#3 `1da64d0`/`8008a64` | 3 | **AMARILLO-OPERATIVO** |

| F1-00 | Migraciones correctivas, grants y enforcement | #4 `b4fbc83`, #6, #19, #26 | 50 | VERDE |

| F1-01 | Auth, claims y guardas EF | #7 `e21a665`, #8 `424ca01`, #10/#11/#15/#18/#32/#42 | 50 | VERDE |

| F1-02 | Shell PWA, router M1–M13, PWA instalable | #12 `6c1372b`, #21 `7cc84a2`, #22 `cc32fde` | 50 | VERDE (F1-02b incluida) |

| F1-03 | M1 Empresas y E2E real M1 | #35 `2a639a3`, #36, #43, #50, #52 | 50 | VERDE |

| F1-04 | M2/M11, EF-01 y EF-12 | #44 `10eae7e`, #45 `5514ec3`, #46/#47 | 50 | VERDE |

| F1-05 | M3 documentos y EF-08 | #40 `4f66816`, #49 `5aa0baf`, #51/#53 | 50 | VERDE |

| F1-06 | M3 checklist y EF-03 | #54 `92ff011`, #55 `2535950`, #56 `9546708`, #57 | 50 | VERDE |

| F1-07 | M4 CAT y EF-04, seed A1-v1 | #58 `4d229bc`, #59 `2052eda`, #60/#61 | 50 | VERDE |

| F1-08 | M5 IIH, EF-09 import XLSX | #62 `b22e3b2`, #63, #64 `7ad315b`, #65 `43263ba` | 50 | VERDE; M5 se movió a F2-06 pero quedó implementado |

| F1-09 | M6 BHE, EF-05 y gate F5 | #66–#70, cierre `7f89c7a` | 50 | VERDE |

| F1-10 | M8 IVOH, EF-06 y gate R4 | #71–#75, cierre `46ab984` | 50 | VERDE |

| F1-11 | M10 Bitácora, EF-02, firmas y 24 h | #76–#80, cierre `2efa8cf` | 50 | VERDE |

| F1-12 | M9 Reporte, EF-07, PDF y R2 | #81–#85, cierre `8020343` | 50 | VERDE |

| F1-13 | M7 muestras y custodia 3/3 | #86–#89, cierre `f07c7d7` | 50 | VERDE |

| F1-14 | Laboratorio y dictamen EF-10 | #90–#94, cierre `14629f3` | 50 | VERDE |

| F1-15 | Alternativas R4 y RPC de alternativas | #95–#98, cierre `7064237` | 50 | VERDE |

| F1-16 | JWKS/ES256 en Edge Functions | #99 `473df7e` | 50 | VERDE |

| F1-17 | Realtime cliente, canales privados y notificaciones | #100–#104, cierre `59623b2` | 50 | VERDE |

| F1-18 | Sincronización documental y Gate G1 | #105 `053a1c5` | 50 | **VERDE-OPERATIVO** |

| P2-01 | Hardening JWKS, cabeceras EF, higiene R2 | #106 `5555efe`, #107 `ee5fa18` | 50 | VERDE |

| P2-02 | Vitest/CI, paths-ignore y recorrido E2E UI | #108 `f2edc8e`, #113, #115 | 50 | VERDE |

| P2-03 | Offline-first Dexie, cola idempotente y LWW | #117 `76000c5` | 50 | VERDE |

| F2-01 | EF-10 NOM y cierre de custodia | #118 `0324acd`, #119 `77ea0cc` | 51 | VERDE |

| F2-02 | M7 completo: informe R2 y timeline | #120 `840aea5` | 51 | VERDE |

| F2-03 | EF-11 Aula MD-OHI y Open Badges 3.0 | #121 `0b01646`, #122 `5a8f051` | 52 | VERDE |

| F2-04 | EF-12 semáforo de atraso y reprogramación | #123 `7fd093e`, #124 `d22514d` | 53 | VERDE |

| F2-05 | M9 Gantt, consolidado y export | #125 `de56e3f`, #126 `a29cf82` | 54 | VERDE |

| F2-06 | M5 IIH (absorbida por F1-08) | #62–#65 | 50 | VERDE; no generó migración propia |

| F3-01 | EF-07 reporte ejecutivo completo | #127 `8eaf932` | 54 | VERDE |

| F3-02 | EF-13 NOM-151 con flag y constancia | #128 `9c900da` | 55 | VERDE |

| F3-03 | M13 tablero agregado CAP-01…04 | #129 `9c77c0c`, #130 `3687c5b` | 56 | VERDE / Gate G3 |

| Cierre | Guía del Usuario v1.0 | #131 `559dd72`, #132 `314d5a4`, #133 `975ddea` | 56 | VERDE documental |



> **Hallazgo de backlog:** `BACKLOG.md` aún marca F1-02b como pendiente y no tiene fila de estado para F2-06 (aunque este reporte la reconstruye en §3.2). El código y los merges demuestran que la PWA instalable se completó en #21/#22 y que M5 quedó implementado dentro de F1-08. Se recomienda corregir el tablero en el próximo mantenimiento documental; no afecta la línea base.



### 3.3 Hitos de migración



| Hito | Migración | BD | Contenido |

|---|---|---:|---|

| Base | `20261031000000_base_hidria_mdohi.sql` | 1 | Esquema base, RLS inicial, 44 tablas, vistas |

| Catálogos | `20261031001000_seed_catalogos.sql` | 2 | Catálogos maestros |

| Privacidad | `20261108000000_privacy_addendum.sql` | 3 | Addendum ARCO/privacidad |

| F1-00 | `20261108010000` … `20261108010800` | 15 | Idempotencia, auditoría, folio, BHE, Realtime, grants |

| F1-01a | `20261108020000` … `20261108020030` | 19 | Claims, helpers, roles, invitados |

| F1-03 | `20261108060000_f1_03_companies.sql` | 27 | Empresas y ownership |

| F1-04 | `20261108070000_f1_04_ef01_ef12.sql` | 28 | EF-01/EF-12, gates, reprogramación |

| F1-05…F1-15 | `20261108080000` … `20261201000000` | 50 | Documentos, checklist, CAT, IIH, BHE, IVOH, bitácora, reporte, custodia, laboratorio, alternativas |

| F2-01 | `20261205000000_f2_01_normative_lab.sql` | 51 | Límites NOM y dictamen |

| F2-03 | `20261205010000_f2_03_aula_badges.sql` | 52 | Aula, quiz y OB3 |

| F2-04 | `20261205020000_f2_04_semaforo_atraso.sql` | 53 | Semáforo y reprogramación |

| F2-05 | `20261205030000_f2_05_gantt.sql` | 54 | Gantt, línea base, avance |

| F3-02 | `20261205040000_f3_02_nom151.sql` | 55 | Constancia NOM-151, RPC, idempotencia |

| F3-03 | `20261205050000_f3_03_m13.sql` | 56 | CAP-01…04 y k-anonimato |





---



## 4. Inventario funcional M1–M13 y EF-01–EF-13



### 4.1 Módulos de interfaz



| Módulo | Ruta | Tablas / vistas principales | Regla o candado |

|---|---|---|---|

| M1 | `/empresas` | `companies`, `organizations` | RLS por organización; alta y edición con folio server-side |

| M2 | `/diagnosticos` | `diagnostics`, `v_diagnostic_atraso` | EF-01; gates de fase; semáforo y reprogramación EF-12 |

| M3 | `/checklist` | `document_checklist_items`, `documents` | EF-08 (presign/register) + EF-03 (TD-2) |

| M4 | `/cat` | `cat_items`, `cat_responses`, `quiz_*` | EF-04; borrador por respuesta; gate R2 |

| M5 | `/iih` | `iih_assets`, `iih_asset_types` | EF-09 import XLSX; V1, RLS |

| M6 | `/bhe` | `water_balances`, `balance_flows`, `v_bhe_*` | EF-05; brecha ≤ 10 %; gate R3/F5 |

| M7 | `/muestras` | `samples`, `custody_transfers`, `lab_results` | EF-10; 3 firmas por muestra; cadena de custodia |

| M8 | `/ivoh` | `ivoh_evaluations`, `v_ivoh_score` | EF-06; 6 factores; gate R4; semáforo |

| M9 | `/reporte` | `report_emissions`, `documents`, `signatures`, `v_action_plan_gantt` | EF-07/EF-13; matriz 10/10; folio -R1 |

| M10 | `/bitacora` | `logbook_entries` + agenda/hallazgos/acuerdos/evidencias | EF-02; cierre ≤ 24 h; inmutabilidad |

| M11 | `/kanban` | `diagnostics`, `v_diagnostic_completeness` | EF-01 + Realtime; tablero por fases |

| M12 | `/aula` | `quiz_questions`, `quiz_attempts`, `open_badges` | EF-11; examen server-side; OB3 ES256 |

| M13 | `/informes` (`/indicadores`, `/tablero-estatal`) | `v_m13_cap_indicators`, `fn_m13_dashboard` | k ≥ 3; sin PII/IDs; solo roles institucionales |



### 4.2 Edge Functions



| EF | Función | Contrato / acción | Persistencia / candado |

|---|---|---|---|

| EF-01 | `advance-phase` | Transición de fase con gates TD-1 | `diagnostics.fase_actual`, `audit_log`, `api_idempotency` |

| EF-02 | `logbook` | Crear/cerrar bitácora, firmas, 24 h | `logbook_entries`, triggers de inmutabilidad |

| EF-03 | `checklist` | Transición documental TD-2 | `document_checklist_items`, `audit_log` |

| EF-04 | `cat` | Guardar/submit/validate-r2 | `cat_responses`, gate R2 |

| EF-05 | `balances` | Captura/validación R3 | `water_balances`, `balance_flows` |

| EF-06 | `ivoh` | Score y validate-r4 | `ivoh_evaluations`, `v_ivoh_score` |

| EF-07 | `report` | Emitir/descargar reporte | PDF, R2, SHA-256, `report_emissions`, `-R1` |

| EF-08 | `documents` | Presign (TTL 300 s) y register | R2 SigV4, `documents`, hash, exposición NDA |

| EF-09 | `import` | Importación XLSX IIH/BHE | `iih_assets`, parser seguro |

| EF-10 | `dictamen` | Dictamen de laboratorio NOM | `lab_results`, 3 custodias |

| EF-11 | `aula` | Examen y Open Badges 3.0 | `quiz_*`, `open_badges`, ES256 |

| EF-12 | `reprogram-milestone` | Reprogramación y semáforo | `milestone_reprogramming`, `fn_semaforo_atraso` |

| EF-13 | `nom151` | Constancia NOM-151 bajo flag | `signatures`, R2, RPC `fn_register_nom151` |



**Despliegue observado:** el repo contiene 13 EF; el staging de F1-16 reportaba **11 ACTIVE** (EF-01…EF-10, EF-12). EF-11 y EF-13 requieren despliegue/validación en E2. EF-13 respondió **404** en la verificación pre-piloto y el flag se dejó en `false`.



### 4.3 Matriz offline



| Capacidad | Estado real | Candado |

|---|---|---|

| Consulta de vistas | Cache/lectura cuando el Service Worker lo permite | No sustituye RLS |

| CAT | Requiere conexión para abrir/cargar banco; la cola sólo cubre fallo de red con formulario cargado | No hay banco offline ni gates offline |

| BHE/IIH y formularios de campo | Requieren conexión | Dexie offline completo es P2/F2, no F1 |

| Emisión EF-07 | Nunca offline | Botón deshabilitado |

| Reprogramación EF-12 | Nunca offline | Aviso explícito |

| NOM-151 EF-13 | Nunca offline | `NOM151_ENABLED=false` |

| CAT queue | Cola idempotente + LWW por campo | Sincroniza al volver la red; no valida gates offline |



### 4.4 Modelo de datos y folios



- **Diagnóstico**: `diagnostics.folio` server-side; fases 1–6; gates TD-1…TD-6.

- **Reporte**: `report_emissions.folio = <folio>-R<revision>`; una emisión por revisión; PDF en R2; SHA-256; `documents` con `exposure_level='restringido_nda'`.

- **Constancia NOM-151**: `signatures` con `constancia_r2_key`, `constancia_sha256`, `stamped_at`, token hasheado y firmante genérico (sin PII); una constancia por documento.

- **M13**: vista `v_m13_cap_indicators` con RLS invoker y RPC `fn_m13_dashboard`; el RPC aplica k y suprime CAP-02/03/04 cuando no hay contribuyentes suficientes.



---



## 5. Seguridad, privacidad y cumplimiento



### 5.1 Controles implementados



| Control | Implementación | Evidencia |

|---|---|---|

| Multi-tenant | JWT ES256/JWKS, custom claims `organization_id`, `tenant_id`, `global_role`; helpers fail-closed | `_shared/auth.ts`, migraciones 02/03 |

| RLS | 51/51 tablas públicas con RLS; 120 políticas | consulta `pg_tables`/`pg_policies`, pre-piloto |

| Inmutabilidad | 9 triggers de auditoría/bitácora/IVOH/logbook | `audit_hash`, `logbook_immutable`, etc. |

| Folios | Trigger server-side; no aceptados del cliente | migración 0101 |

| Documentos | Buckets privados; presign SigV4 TTL 300 s; HEAD/hash/tamaño | EF-08, `r2.ts` |

| Banco de preguntas | `quiz_questions` sin SELECT para `authenticated`; sólo `service_role` | auditoría de grants |

| OB3 | Open Badges 3.0 firmadas ES256/JWKS; una emisión por aprobación | EF-11 |

| NOM-151 | EF-13 con flag; constancia R2, SHA-256, RPC atómica; PII mínima | EF-13, migración 55 |

| ARCO | `docs/06`, `privacy_requests`, addendum de privacidad | migración 0000 |

| M13 | k ≥ 3 por empresas; sin razón social/RFC/IDs/coordenadas; CAP-02 sin fanout | migración 56, pgTAP 270 |

| Secretos | Guardas de CI, `.env` fuera de Git, sin service_role/R2 en cliente | job Guardas, revisiones |



### 5.2 Hallazgos de seguridad corregidos durante el programa



| Hallazgo | Corrección | Evidencia |

|---|---|---|

| IDOR en `fn_semaforo_atraso` DEFINER | Paso a `SECURITY INVOKER` + RLS y prueba cross-tenant | F2-04, PR #123 |

| CSV/formula injection en exports | `csvCell` neutraliza `= + - @`, tab/CR en plan y reporte | F2-05/F3-02, PR #125 |

| `depende_de` cross-tenant | Trigger `action_plan_dependency_guard` mismo plan/self | F2-05 |

| Flag NOM-151 apagado tocaba BD | 503 antes de auth/BD/R2/PSC | F3-02, PR #128 |

| Provider PSC forzable por body | Provider server-side; mock sólo con `NOM151_ALLOW_MOCK=true` | F3-02 |

| SSRF por redirect PSC | `redirect:"error"` + allowlist + validación | F3-02 |

| PII en firmante/token | Firmante genérico, token hasheado, sin email | F3-02 |

| Constancia huérfana | Key única, cleanup en `throw` y `ok:false`, reserva idempotente | F3-02 |

| `quiz_questions` expuesto | SELECT sólo service_role | F0/F1 |

| Historial M13 con PII | Agregados, k≥3, sin identificadores | F3-03 |



### 5.3 Brechas y riesgos residuales



| Riesgo | Estado | Mitigación / siguiente paso |

|---|---|---|

| Envelope encryption / Vault | **No implementado**; columna `dek_id` preparada, sin KMS de aplicación | Definir en E2 si el nivel NDA lo exige; R2 privado y SigV4 hoy |

| PSC real RFC 3161/ASN.1 | Mock determinista; sin proveedor real | E2/E4: contrato, allowlist, validación de constancia |

| WAF/rate-limit | Runbook B10; sin zona Cloudflare activa | `CLOUDFLARE_ZONE` + reglas WAF |

| DNS rebinding/topes PSC | P2 | Endurecer allowlist y límites de bytes |

| Datos reales | Prohibidos hasta E4 | Acta institucional y proyecto Piloto |

| k por celda/labs validados | P2 | Refinar supresión y datos de contribuyentes |

| Auditoría `sign` por EF | P2 | Separar EF-02/07/13 en métricas |

| EF-13 desplegada | No (404) | Desplegar en E2 y activar sólo tras PSC/legal |



---



## 6. Balance de calidad y evidencia de pruebas



### 6.1 Suites finales



| Suite | Resultado auditado | Evidencia |

|---|---:|---|

| pgTAP | **31 archivos / 914 aserciones** | `supabase/tests/010…270`; CI pgTAP 7/7 |

| Deno | **336/336** | `supabase/functions/**/tests`; CI Deno |

| Vitest | **29/29** | 6 archivos; CI Cliente |

| Playwright | **156 pruebas enumeradas / 22 archivos** | `npx playwright test --list`; CI E2E Playwright |

| CI required | **6/6** | Guardas, Cliente, Edge Functions, pgTAP, E2E Playwright, Seguridad |

| CI auxiliar | Alcance de cambios + E2E real M1 no requerido | workflow `ci.yml` |



**Nota de auditoría:** `docs/05` conserva una tabla histórica con **285 Deno / 9 Vitest / 117+6 Playwright**. Los valores vigentes al cierre G3 son **336/29/156 enumeradas**; la tabla de `docs/05` debe actualizarse en el próximo mantenimiento documental. No hay una métrica de cobertura porcentual instrumentada; no se declara cobertura no medida.



### 6.2 Trazabilidad de pruebas por fase



| Fase | Evidencia QA |

|---|---|

| F0 | pgTAP inicial, CI mínima, ruleset |

| F1 | 25 archivos/818 aserciones al G1; Deno 285; Vitest 9; Playwright 117+6; staging JWKS/EF-08/R2/EF-07 10/10; Realtime RT-01/02/03 |

| P2 | Vitest en CI, paths-ignore, E2E UI, hardening JWKS/R2 |

| F2 | pgTAP 29/886 en G2; Deno 323; Vitest 28; E2E plan/reporte; NOM/EF-12/M7/EF-11 |

| F3 | pgTAP 31/914; Deno 336; Vitest 29; E2E M13; EF-07/EF-13/M13 |



### 6.3 Defectos representativos corregidos



1. **F1**: grants DML excesivos, RLS de invitado, claims precedence, folio/UPDATE lock.

2. **F1**: HMAC vs ES256/JWKS, unsigned badge, JWKS 404, compensación R2.

3. **F2**: IDOR de semáforo, CSV injection, FK cross-tenant, fanout CAP-02, `v_lab_total` sin asignar.

4. **F3**: flag NOM-151 antes de BD, provider forzable, SSRF, PII, constancia huérfana, reserva/release idempotente.

5. **Documental**: paginación de guía, capturas completas, CAT offline exacto, 11 pt mínimo.



### 6.4 CI/CD



- Workflow `.github/workflows/ci.yml`: jobs `scope`, `guardas`, `cliente`, `functions`, `pgtap`, `e2e`, `seguridad`.

- **6 checks requeridos** del ruleset: `Guardas de repositorio`, `Cliente (lint + typecheck + build)`, `Edge Functions (Deno)`, `pgTAP (Supabase local)`, `E2E Playwright`, `Seguridad (dependencias y bundle)`.

- `E2E real M1 (Supabase local)` es auxiliar/no requerido.

- Guardas: secretos, `.env`, migraciones, nomenclatura, alcance documental.

- Evidencia de runs: G2 `47570040059`; G3 `47595135318`; guía #133 `47606351837`/`47606359050`.



---



## 7. Preparación para producción/piloto y roadmap pendiente



### 7.1 Snapshot y limpieza certificada



| Elemento | Resultado |

|---|---|

| Snapshot | `C:\Proyectos\hidria_backups\snapshot_pre_piloto_2026-12-05.sql`; 862,335 bytes; SHA-256 `83C1FBE106EE6DF651E44E2C1F3A3BF73EFF20924BF27B81491D7DBE89A000DF` |

| Contenido | 56/56 migraciones; 79 tablas creadas en el dump; estado actual 51 tablas públicas + 14 vistas; catálogos 47/8/20/14 |

| Limpieza DB | `auth.users=0`, `organizations=0`, `profiles=0`, `diagnostics=0`, `documents=0`, `samples=0`, `lab_results=0`, `report_emissions=0`, `signatures=0`, `open_badges=0`, `audit_log=0`, `api_idempotency=0` |

| Catálogos | `schema_migrations=56`, `cat_items=47`, `course_modules=8`, `normative_limits=20`, `quiz_questions=14` |

| RLS/triggers | 51/51 tablas con RLS; 9/9 triggers de inmutabilidad en `O` |

| R2 | `hidria-docs` 4→0; `hidria-reports` 1→0 |

| Secrets | `NOM151_ENABLED=false`; `NOM151_ALLOW_MOCK` ausente; auth hook activo |



### 7.2 Estado de despliegue



| Entorno | Estado |

|---|---|

| Local/CI | Supabase sintético local, pgTAP/Deno/Vitest/Playwright; sin datos reales |

| Staging `hidria-staging.pages.dev` | Verificado en G1 (HTTP 200); 11 EF activas entonces; EF-11/EF-13 pendientes de despliegue |

| Remoto `zucalshlfcxejpukshxl` | Limpio, 56 migraciones, 0 datos transaccionales, 0 objetos R2; **no es aún Piloto** |

| Piloto E2 | **No iniciado**; requiere proyecto/buckets dedicados y zona WAF |

| Legal E4 | **Pendiente** acta de validación NOM |



### 7.3 Prerrequisitos para el Piloto (en cancha del Product Owner)



| # | Prerrequisito | Estado |

|---|---|---|

| 1 | Proyecto Supabase dedicado E2 y buckets R2 de producción | Pendiente |

| 2 | Zona DNS `CLOUDFLARE_ZONE` para WAF/rate-limit B10 | Pendiente |

| 3 | Acta Institucional E4 de validación legal NOM | Pendiente |

| 4 | Contrato y credenciales del PSC real RFC 3161/ASN.1 | Pendiente |

| 5 | Despliegue de EF-11/EF-13 y activación controlada del flag NOM-151 | Pendiente |

| 6 | Alta de las 3 industrias ancla y sus contrapartes | Pendiente |

| 7 | Validación de R2 real, backup/restore y rollback | Pendiente |



### 7.4 Deuda técnica y documental conocida



| Ítem | Impacto | Recomendación |

|---|---|---|

| `docs/05` con 285 Deno/9 Vitest/117+6 | Deriva documental | Actualizar a 336/29/156 |

| `docs/07` con una línea “BD=repo=55” | Deriva documental | Actualizar a 56 |

| `BACKLOG` F1-02b pendiente y F2-06 sin fila | Deriva de tablero | Corregir estados |

| Envelope encryption/Vault | Brecha de diseño | Evaluar en E2; no declarar implementado |

| PSC/RFC3161/ASN.1 real | Brecha funcional | E2/E4 |

| WAF/rate-limit | Brecha de perímetro | Cloudflare Zone + B10 |

| DNS rebinding/topes PSC | P2 | Endurecer allowlist |

| k por celda/labs validados | P2 | Refinar M13 |

| Auditoría `sign` por EF | P2 | Separar métricas |

| `nom151_version` en auditoría | P2 | Añadir a audit/UI |



### 7.5 Dictamen de cierre



**La ingeniería HIDRIA está cerrada técnicamente (Gate G3 VERDE) y el entorno está limpio y respaldado.** No existe autorización para iniciar el Piloto con datos reales: la decisión queda condicionada a **E2 + E4 + Cloudflare/WAF + PSC real**. Hasta entonces, la base remota debe permanecer en **0 filas transaccionales** y el flag `NOM151_ENABLED` en **false**.



---



## Anexo A — Historial de merges (PR #1–#133)

> Relación de commits squash de first-parent. Los PR #30, #109–#112, #114 y #116 no dejaron un commit de merge/squash en `main` (se cerraron sin squash o se integraron por commits directos); su detalle vive en el historial de GitHub, no como fila de este anexo.



| PR | Fecha | Squash | Título |

|---:|---|---|---|

| #1 | 2026-11-07 | `f6b99ce` | Merge PR #1 — corrección de referencias forward del esquema base |

| #2 | 2026-11-07 | `1da64d0` | F0 — fundación del equipo autónomo, monorepo, evidencia y CI mínima |

| #3 | 2026-11-07 | `8008a64` | docs(f0): cierre post-merge de Fase 0 (G0, ADR aprobados y reporte final) |

| #4 | 2026-11-07 | `b4fbc83` | feat(f1-00): migraciones correctivas, grants DML y enforcement |

| #5 | 2026-11-07 | `afffb6c` | docs(f0): E1 resuelta (ruleset), B1 de ADR-005 y evidencia de revisión del PR #4 |

| #6 | 2026-11-07 | `6b95be0` | docs(f1-00): cierre documental, evidencia de revisiones y ruleset aplicado |

| #7 | 2026-11-07 | `e21a665` | feat(f1-01a): helpers de claims, seed sintético y RLS de auth |

| #8 | 2026-11-07 | `424ca01` | feat(f1-01b): auth EF — middleware `_shared/auth.ts`, guardas de rol y 401 AUTH_INVALID |

| #9 | 2026-11-07 | `f83569a` | docs(f0): E3 resuelta (hook activo verificado) y evidencia del ciclo F1-01 |

| #10 | 2026-11-07 | `87eea8a` | docs(f1-01): cierre de F1-01 y evidencia final de revisiones PR #7/#8 |

| #11 | 2026-11-07 | `20b6c50` | docs(f1-01b): corregir H-14 (claims precedence) y head final del reporte |

| #12 | 2026-11-08 | `6c1372b` | feat(f1-02): shell PWA — router M1–M13, sesión por claims y tema institucional |

| #13 | 2026-11-08 | `24ae10d` | ci(F1-19): job Deno para `supabase/functions/_shared` (task-44) |

| #14 | 2026-11-08 | `1ba8d25` | ci(task-13): job pgTAP con Supabase local (start + db reset + test db) |

| #15 | 2026-11-08 | `7ca0639` | fix(f1-01a): comentario migración 0030 (42601) + paréntesis suite 060 |

| #16 | 2026-11-08 | `7ae0401` | docs(f1-02): cierre de F1-02a, ADR-008 y evidencia de PR #12 |

| #17 | 2026-11-08 | `8d133a4` | docs(adr-009): correcciones de trazabilidad y decisión híbrida M5/M7 en main |

| #18 | 2026-11-08 | `1688ba5` | fix(f1-01): usar mensajes exactos en throws_ok de suite 040 |

| #19 | 2026-11-08 | `8e4e258` | fix(f1-00): RES-1 diagnostics + hardening estado inicial/folio (task-18) |

| #20 | 2026-11-08 | `4765986` | docs(F1-19): cierre de evidencia pgTAP (merge 1ba8d25, run 42512258890, 113/113) (task-13) |

| #21 | 2026-11-08 | `7cc84a2` | feat(f1-02b) A/2: PWA instalable — manifest, iconos, offline y service worker |

| #22 | 2026-11-12 | `cc32fde` | feat(f1-02b) B/2: aviso de versión, instalación PWA y evidencia CDP (10/10) |

| #23 | 2026-11-08 | `cf7faa5` | ci(task-49): job E2E Playwright + suite versionada (QA) y @playwright/test 1.55.0 |

| #24 | 2026-11-08 | `a74a9cb` | docs(qa): cierre de evidencia PR #19/#21/#23 y trazabilidad H-15 |

| #25 | 2026-11-08 | `cc812fc` | docs(F1-19): cierre de evidencia E2E (runs 42514177112/42514381567, merge cf7faa5) |

| #26 | 2026-11-08 | `057ad79` | feat(f1-00): candado de UPDATE de diagnostics y folio inmutable (task-59) |

| #27 | 2026-11-08 | `572b683` | docs(task-59): evidencia final de PR #26 y trazabilidad 133/133 |

| #28 | 2026-11-08 | `4166690` | docs(f1): alinear ADR-010 y tests de gates restantes (task-66) |

| #29 | 2026-11-12 | `13caf3b` | ci(task-50): audit de producción, escaneo de bundle y test del guard build-time |

| #31 | 2026-11-08 | `a6cc7e6` | docs(task-66): evidencia final de PR #28 y trazabilidad 139 |

| #32 | 2026-11-12 | `a0db8a1` | fix(f1-01a): alcance de invitado, VETO-1/2/3/4 y M2(a) (task-35) |

| #33 | 2026-11-12 | `82d77ad` | docs(adr-003): nota de supersesión híbrida M5/M7 (B1 de #22) |

| #34 | 2026-11-12 | `7c78eee` | ci(task-50): follow-ups SEC-PR29-01/03 — allowlist estricta y fixtures versionados |

| #35 | 2026-11-12 | `2a639a3` | feat(f1-03b): UI M1 Empresas — lista, alta, detalle y edición con PostgREST+RLS y E2E |

| #36 | 2026-11-12 | `077d4f3` | feat(f1-03a): companies ownership, contraparte y create-read (task-80) |

| #37 | 2026-11-12 | `1734198` | docs(f1-39): contrato EF-08 presign (membresía, TTL 300/900, register 501) |

| #38 | 2026-11-12 | `40785b4` | ci(task-87): extender Deno CI a supabase/functions/** (EF reales) |

| #39 | 2026-11-12 | `e2a6ce9` | docs(ci): cerrar SEC-PR29-02 — ruleset con 6 checks required |

| #40 | 2026-11-12 | `4f66816` | feat(ef-08): presign con membresía de diagnóstico y respuesta mínima (Q-08/task-39) |

| #41 | 2026-11-12 | `05950d4` | docs(f1-39): TTL presign 300 s maximo duro (sin tope 900) |

| #42 | 2026-11-12 | `4c48a73` | docs(f1): acta de #36/#40 y correcciones ADR-011/F1-01a |

| #43 | 2026-11-14 | `8ac587f` | ci(F1-03c): job E2E real M1 contra Supabase local (task-82) |

| #44 | 2026-11-14 | `10eae7e` | feat(f1-04): RPC EF-01/EF-12, gates e historial de reprogramación (task-94) |

| #45 | 2026-11-14 | `5514ec3` | feat(ef-01,ef-12): advance-phase y reprogram-milestone con gates TD-1 y RPC service_role (task-95) |

| #46 | 2026-11-14 | `c7b29db` | docs(f1-04): RPC EF-01/EF-12, milestone_reprogramming y ADR-013 |

| #47 | 2026-11-14 | `4605871` | docs(f1-04): catálogo de errores GATE_FICHA/VALIDATION_PHASE_TRANSICION/NOT_FOUND |

| #48 | 2026-11-14 | `226d885` | docs(f1): ADR-012 aceptado y roles de EF-08 register |

| #49 | 2026-11-14 | `5aa0baf` | feat(f1-05): register atómico documents+audit con EF-08 (task-86) |

| #50 | 2026-11-14 | `ecfd17b` | feat(f1-03c-followups): edición de empresa propia (rol empresa) y fixes de a11y (task-99) |

| #51 | 2026-11-14 | `524e931` | docs(f1-05): contrato EF-08 register (RPC atomica, HEAD R2, sha256 declarado) |

| #52 | 2026-11-14 | `737ef09` | docs(f1-03c): m1 — base 226d885 y CI 7/7 del squash ecfd17b (task-99) |

| #53 | 2026-11-14 | `e495c8f` | docs(f1-05): EF-08 register ya no responde 501 en tabla resumen |

| #54 | 2026-11-14 | `92ff011` | feat(f1-06c): TD-2, roles y auditoría DB del checklist (task-115) |

| #55 | 2026-11-14 | `2535950` | feat(ef-03): transición de checklist con TD-2 e idempotencia (task-114) |

| #56 | 2026-11-14 | `9546708` | feat(f1-06a): UI M3 checklist documental con TD-2 y EF-08/EF-03 (task-113) |

| #57 | 2026-11-14 | `5cdfd4e` | docs(f1-06): EF-03 TD-2, ficha R1 y coord-only validado_r1 |

| #58 | 2026-11-14 | `4d229bc` | feat(f1-07c): seed CAT A1-v1, RLS, RPC EF-04 y auditoría (task-127) |

| #59 | 2026-11-14 | `2052eda` | feat(ef-04): CAT submit y validate-r2 con banco A1-v1 y gate R2 (task-126) |

| #60 | 2026-11-14 | `d9f63df` | docs(f1-07): EF-04 RPC atomica, completitud A1-v1 y errores |

| #61 | 2026-11-14 | `4c3ee22` | feat(f1-07a): UI M4 CAT con banco A1-v1, borrador y EF-04 (task-125) |

| #62 | 2026-11-14 | `b22e3b2` | feat(f1-08c): IIH guard, auditoría e import XLSX EF-09 (task-136) |

| #63 | 2026-11-14 | `6a54a1a` | docs(f1-08): EF-09 JSON con document_id, plantilla IIH y XLS-03/04 |

| #64 | 2026-11-14 | `7ad315b` | feat(ef-09): importación XLSX del IIH con parser seguro y RPC (task-135) |

| #65 | 2026-11-14 | `43263ba` | feat(f1-08a): UI M5 IIH con inventario, alta/edición RLS e import XLS EF-09 (task-134) |

| #66 | 2026-11-14 | `3af51ae` | docs(f1-09): ADR-014 BHE, EF-05 y EF-09 kind='bhe' |

| #67 | 2026-11-14 | `d648e8f` | feat(f1-09): BHE capture/guards/RPC y gate F5 (task-142) |

| #68 | 2026-11-14 | `838cf82` | feat(f1-09): EF-05 validate-r3 y EF-09 kind='bhe' (task-143) |

| #69 | 2026-11-14 | `7f89c7a` | feat(f1-09a): UI M6 BHE con captura 12 meses, brecha solo lectura, validar R3 e import (task-144) |

| #70 | 2026-11-14 | `46f7ce7` | docs(f1-09): contrato EF-05 y EF-09 kind=bhe finales |

| #71 | 2026-11-15 | `079ed95` | docs(f1-10): ADR-015 IVOH, semáforo y EF-06 |

| #72 | 2026-11-15 | `ee9d580` | feat(f1-10): IVOH semáforo, RPC y gate F6 (task-157) |

| #73 | 2026-11-15 | `7774f54` | feat(f1-10): EF-06 IVOH score y validate-r4 (task-158) |

| #74 | 2026-11-15 | `46ab984` | feat(f1-10a): UI M8 IVOH con captura 6 factores, autosave EF-06, R4 y radial (task-159) |

| #75 | 2026-11-15 | `e6ab1c8` | docs(f1-10): contrato EF-06/IVOH final y reporte de cierre |

| #76 | 2026-11-21 | `9d4ae51` | docs(f1-11): ADR-016 bitácora, firmas, 24 h y EF-02 |

| #77 | 2026-11-21 | `5588b6e` | feat(f1-11): Bitácora estados/guards/RPC EF-02 (task-172) |

| #78 | 2026-11-21 | `d9305b3` | feat(f1-11): EF-02 bitacora submit-review/sign/close (task-173) |

| #79 | 2026-11-21 | `2efa8cf` | feat(f1-11a): UI M10 Bitácora con 8 fichas, firmas, agenda, evidencia y cierre EF-02 (task-174) |

| #80 | 2026-11-21 | `bf6fe6f` | docs(f1-11): contrato EF-02 final y reporte de cierre |

| #81 | 2026-11-28 | `6dd6a0f` | docs(f1-12): ADR-017 reporte de diagnóstico, folio -R1 y EF-07 |

| #82 | 2026-11-28 | `02504c2` | feat(f1-12): Reporte DB/RPC EF-07 (task-187) |

| #83 | 2026-11-28 | `9a03e83` | feat(f1-12): EF-07 reporte emit-report/GET, PDF y R2 (task-188) |

| #84 | 2026-11-28 | `8020343` | feat(f1-12a): UI M9 Reporte con matriz 10/10, fotos p10, emisión y descarga EF-07 (task-189) |

| #85 | 2026-11-28 | `7729fea` | docs(f1-12): contrato EF-07 final y reporte de cierre |

| #86 | 2026-11-28 | `8e8348b` | docs(f1-13): ADR-018 muestras y custodia mínima |

| #87 | 2026-11-28 | `901141a` | feat(f1-13): M7 muestras y custodia DB/RLS (task-203) |

| #88 | 2026-11-28 | `f07c7d7` | feat(f1-13a): UI M7 muestras y cadena de custodia 3/3 (task-204) |

| #89 | 2026-11-28 | `15fb80f` | docs(f1-13): contrato muestras/custodia, CUS y cierre |

| #90 | 2026-11-28 | `19c4c36` | docs(f1-14): ADR-019 laboratorio/dictamen manual |

| #91 | 2026-11-28 | `cae79f3` | feat(f1-14): laboratorio/dictamen DB/RLS/RPC (task-214) |

| #92 | 2026-11-28 | `d431291` | feat(f1-14): EF-10 dictamen de laboratorio (task-215) |

| #93 | 2026-11-28 | `14629f3` | feat(f1-14a): sección Laboratorio y dictamen EF-10 en muestra (task-216) |

| #94 | 2026-11-28 | `d4d832a` | docs(f1-14): contrato EF-10/laboratorio y cierre |

| #95 | 2026-11-28 | `e7bfb2f` | docs(f1-15): ADR-020 alternativas R4 |

| #96 | 2026-11-28 | `989dea2` | feat(f1-15): alternativas R4 DB/RLS/RPC (task-229) |

| #97 | 2026-11-28 | `7064237` | feat(f1-15a): UI alternativas y validación R4 (task-230) |

| #98 | 2026-11-28 | `2e0f32c` | docs(f1-15): contrato alternativas/R4 y cierre |

| #99 | 2026-11-28 | `473df7e` | fix(f1-16): verificación JWT JWKS para Edge Functions |

| #100 | 2026-11-29 | `b22d017` | docs(f1-17): ADR-021 cliente Realtime |

| #101 | 2026-11-29 | `b311c1a` | test(f1-17): pgTAP Realtime M-05 (task-243) |

| #102 | 2026-11-29 | `c8ad67b` | feat(f1-17a): cliente Realtime, notificaciones y refresco de vistas (task-244) |

| #103 | 2026-11-29 | `59623b2` | fix(f1-17): broadcast a canales privados con private:true |

| #104 | 2026-11-29 | `231ecc0` | docs(f1-17): contrato Realtime y cierre |

| #105 | 2026-11-29 | `053a1c5` | docs(f1-18): sincronización documental final y cierre G1 |

| #106 | 2026-11-29 | `5555efe` | feat(p2-01): endurecimiento JWKS, cabeceras EF e higiene R2 |

| #107 | 2026-11-29 | `ee5fa18` | docs(p2-01): runbook de perimetro, WAF y rate limit |

| #108 | 2026-11-29 | `f2edc8e` | feat(p2-02): Vitest en CI, paths-ignore documental y recorrido E2E UI |

| #113 | 2026-11-29 | `a0d2443` | fix(p2-02): docs-only stdout para scope |

| #115 | 2026-11-29 | `8c15461` | fix(p2-02): jobs pesados corren y omiten pasos en docs-only (check success) |

| #117 | 2026-11-29 | `76000c5` | feat(p2-03): offline-first Dexie, cola idempotente, LWW y gates |

| #118 | 2026-12-05 | `0324acd` | feat(f2-01): dictamen automático NOM y cierre de custodia |

| #119 | 2026-12-05 | `77ea0cc` | docs(f2-01): BD 51, suites 840 y tablero |

| #120 | 2026-12-05 | `840aea5` | feat(f2-02): M7 completo con informe R2 y timeline |

| #121 | 2026-12-05 | `0b01646` | feat(f2-03): EF-11 Aula MD-OHI y Open Badges 3.0 |

| #122 | 2026-12-05 | `5a8f051` | docs(f2-03): cierre BD 52 y suites 860 |

| #123 | 2026-12-05 | `7fd093e` | feat(f2-04): EF-12 semáforo de atraso y reprogramación M2 |

| #124 | 2026-12-05 | `d22514d` | docs(f2-04): cierre BD 53 y tablero |

| #125 | 2026-12-05 | `de56e3f` | feat(f2-05): Gantt M9, reporte consolidado y export |

| #126 | 2026-12-05 | `a29cf82` | docs(f2-05): cierre BD 54 y tablero G2 |

| #127 | 2026-12-05 | `8eaf932` | feat(f3-01): EF-07 reporte ejecutivo completo |

| #128 | 2026-12-05 | `9c900da` | feat(f3-02): EF-13 NOM-151 con flag y constancia |

| #129 | 2026-12-05 | `9c77c0c` | feat(f3-03): M13 tablero agregado CAP-01..04 |

| #130 | 2026-12-05 | `3687c5b` | docs(f3-03): cierre BD 56 y tablero G3 |

| #131 | 2026-12-05 | `559dd72` | docs(guia): Guía del Usuario HIDRIA v1.0 con capturas |

| #132 | 2026-12-05 | `314d5a4` | docs(guia): tamaño carta 8.5×11 |

| #133 | 2026-12-05 | `975ddea` | docs(guia): identidad SRHDS, cronograma MD-OHI y 11 pt |



---



## Anexo B — Índice de evidencia



| Evidencia | Ruta |

|---|---|

| Cierre F2-05/G2 | `hidria_coding_team/reports/F2/F2-05_impl.md` |

| Cierre F3-03/G3 | `hidria_coding_team/reports/F3/F3-03_impl.md` |

| Limpieza pre-piloto | Documento operativo `PILOTO_CLEAN_READY.md` fuera de Git; cifras reproducidas en §7.1 y Anexo C |

| Gate G1 | `hidria_coding_team/reports/F1/F1-18_verificacion_g1.md` |

| Gate G0 | `hidria_coding_team/reports/F0/00-supervisor_estado.md`; `hidria_coding_team/tasks/F0/F0-12_gate_g0.md` |

| Backlog | `hidria_coding_team/tasks/BACKLOG.md` |

| Trazabilidad | `qa/trazabilidad.md`; `docs/05` |

| Pruebas pgTAP | `supabase/tests/*.sql` |

| Pruebas Deno | `supabase/functions/**/tests/*_test.ts` |

| Pruebas UI/E2E | `app/src/**/*.test.ts`; `tests/e2e/*.spec.ts` |

| ADR | `hidria_coding_team/decisions/ADR-000…022` |

| Migraciones | `supabase/migrations/*.sql` (56) |

| Guía del Usuario | `docs/guia_usuario/HIDRIA_Guia_Usuario_v1.0.docx` |

| Snapshot | fuera de Git: `C:\Proyectos\hidria_backups\snapshot_pre_piloto_2026-12-05.sql` |



## Anexo C — Consultas crudas y criterios de auditoría

Las siguientes consultas se ejecutaron el **2026-12-06** contra `zucalshlfcxejpukshxl` (rol `postgres`, SSL) y R2 con `list_objects_v2`:

| Consulta / operación | Resultado |
|---|---|
| `select count(*) from supabase_migrations.schema_migrations` | 56 |
| `select count(*) from pg_tables where schemaname='public'` | 51 |
| `select count(*) from pg_tables where schemaname='public' and rowsecurity` | 51 |
| `select count(*) from pg_policies where schemaname='public'` | 120 |
| `select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and t.tgenabled='O' and n.nspname='public'` | 71 |
| `select count(*) from pg_views where schemaname='public'` | 14 |
| `select count(*) from public.quiz_questions` | 14 |
| `select has_table_privilege('authenticated','public.quiz_questions','SELECT')` | `false` |
| `select has_table_privilege('service_role','public.quiz_questions','SELECT')` | `true` |
| `list_objects_v2(Bucket='hidria-docs')` | 0 objetos |
| `list_objects_v2(Bucket='hidria-reports')` | 0 objetos |
| `auth.users`, `diagnostics`, `audit_log` | 0 / 0 / 0 |

## Anexo D — Criterios de auditoría aplicados



1. Los datos de esta auditoría provienen de `origin/main`, `supabase_migrations.schema_migrations`, consultas de catálogo de Postgres, archivos de `hidria_coding_team/reports/` y `qa/`, y del snapshot pre-piloto.

2. No se usaron datos reales ni PII; las cifras de tablas corresponden a la base limpia posterior a la limpieza controlada.

3. Las cifras de pruebas se contrastaron entre `docs/05`, `qa/trazabilidad.md`, informes de cierre y el listado actual de Playwright; las discrepancias se declaran en §1.4 y §6.1.

4. Este documento no crea migraciones, no modifica código funcional, no altera `docs/02` y no inserta datos en la base remota.

5. Nomenclatura oficial: **SDFI – SRHDS**, **UCI**. «SDFI» es la sigla programática usada en la orden de cierre; la denominación institucional vigente es **SRHDS · Subsecretaría de Desarrollo y Fomento Industrial**. No se emplean denominaciones antiguas.

