# HIDRIA — Informe Fase U1: Calificación IVOH por áreas (modelo de datos)

**Estado:** **U1 implementada, validada y CI verde; pendiente validación del supervisor y squash.**
**Rama:** `feat/U1-ivoh-areas` · **Base:** `main@622391e` (baseline técnico `3687c5b`, Gate G3 VERDE)
**Migración:** `20261206000000_u1_ivoh_areas.sql` — **repo = BD = 57 migraciones**
**BD remota:** **57 migraciones** (migración 57 aplicada y registrada); 0 filas transaccionales; 0 respuestas IVOH.
**Restricciones respetadas:** sin datos reales, sin cambios a `NOM151_ENABLED`, sin tocar ADR-001…022 ni gates, sin modificar `docs/02`, sin cambios de `app/` ni `supabase/functions/`.

## 1. Resumen ejecutivo

La Fase U1 incorpora el **modelo de datos de la Nueva Herramienta de Calificación IVOH** sin alterar el cálculo histórico ni los gates existentes. Se creó el banco protegido `ivoh_questions` con **44 preguntas transcritas literalmente** de la hoja «Calificación por Áreas» del Excel oficial, distribuidas en seis factores (F1=7, F2=8, F3=7, F4=8, F5=8, F6=6), y la tabla `ivoh_answers` con respuestas por diagnóstico/pregunta, evidencia obligatoria, puntaje 0–10 y restricción única.

Se añadió la vista `v_ivoh_factor_detail`, que calcula por factor: preguntas totales, calificadas, puntos obtenidos, puntos máximos y calificación con **redondeo único a un decimal**. La vista devuelve `NULL` mientras la captura sea parcial, para no promediar sobre preguntas faltantes. La vista histórica `v_ivoh_score` se renombró a `v_ivoh_score_legacy` y se dejó una vista de compatibilidad temporal `v_ivoh_score` para no romper M13 ni informes históricos.

La suite pgTAP nueva, `280_u1_ivoh_areas.sql`, contiene **55 aserciones** y pasó **55/55** en ejecución transaccional contra el esquema remoto (sin persistir cambios). Incluye el ejemplo oficial F1 (7+6+5+7+7+6+4 = 42/70 = 6.0), captura parcial, RLS cross-tenant, grants del banco y restricciones.

## 2. Cambios y archivos tocados

| Archivo | Cambio |
|---|---|
| `supabase/migrations/20261206000000_u1_ivoh_areas.sql` | Migración 57: tablas, seed, RLS, vistas y compatibilidad |
| `supabase/tests/280_u1_ivoh_areas.sql` | Suite pgTAP U1, 55 aserciones |
| `coding_team_report34.md` | Este informe de cierre |

No se modificó `docs/02-supabase_schema_hidria_mdohi.sql`, ni `app/`, ni `supabase/functions/`, ni `NOM151_ENABLED`, ni migraciones 01–56.

### 2.1 Objetos creados

| Objeto | Tipo | Detalle |
|---|---|---|
| `ivoh_questions` | tabla | 44 filas; `code` único; `factor` F1–F6; `orden` único por factor; texto y 4 rúbricas; `version='v1'`; `activo` |
| `ivoh_answers` | tabla | `UNIQUE(diagnostic_id, question_id)`; `score numeric(3,1) CHECK 0–10`; `evidence text NOT NULL`; auditoría created/updated |
| `v_ivoh_questions` | vista | Lectura del banco sin exponer la tabla; catálogo público sin PII |
| `ivoh_area_factors` | tabla | Catálogo oficial de 6 factores/área (nombre, peso, preguntas esperadas); independiente de `ivoh_factors` v1 |
| `v_ivoh_factor_detail` | vista | n/m, puntos, máximos, calificación por factor con `ROUND(...,1)`; `NULL` en parcial |
| `v_ivoh_score_legacy` | vista | Renombre de la vista histórica de captura por factor |
| `v_ivoh_score` | vista | Compatibilidad con M13/informes; definición histórica con `index_version_id` |

Además: 4 índices (factor/orden, factor, diagnostic, question), 6 políticas RLS (1 banco + 4 respuestas + 1 catálogo), 3 triggers (`updated_at`, autoría y candado post-R4), grants explícitos.

## 3. Seed oficial y regla de cálculo

### 3.1 Distribución

| Factor | Preguntas | Puntos máximos | Peso |
|---|---:|---:|---:|
| F1 — Medición, datos y balance hídrico | 7 | 70 | 15 % |
| F2 — Intensidad y eficiencia del uso del agua | 8 | 80 | 20 % |
| F3 — Cumplimiento normativo y gestión regulatoria | 7 | 70 | 20 % |
| F4 — Potencial de circularidad y reúso | 8 | 80 | 20 % |
| F5 — Infraestructura y estado de los activos hídricos | 8 | 80 | 15 % |
| F6 — Gobernanza, capacidades y compromiso organizacional | 6 | 60 | 10 % |
| **Total** | **44** | **440** | **100 %** |

### 3.2 Cálculo

```
Calificación de factor = ROUND( Σ puntajes del factor ÷ puntos máximos del factor × 10 ; 1 )
IVOH = 0.15·F1 + 0.20·F2 + 0.20·F3 + 0.20·F4 + 0.15·F5 + 0.10·F6
```

Reglas implementadas en la vista:
- Puntos máximos = `preguntas_totales × 10`.
- `calificacion` sólo se calcula si `preguntas_calificadas = preguntas_totales`; si falta una, es `NULL`.
- `completo = false` y `calificacion = NULL` en captura parcial; no se promedia.
- Un solo `ROUND(...,1)` al final del factor; no se redondean puntajes individuales.

### 3.3 Ejemplo oficial en la suite

F1: 7 + 6 + 5 + 7 + 7 + 6 + 4 = **42/70 → 6.0**. La suite lo verifica en `preguntas_totales=7`, `preguntas_calificadas=7`, `puntos_obtenidos=42`, `puntos_maximos=70`, `calificacion=6.0`.

## 4. Pruebas y evidencia

### 4.1 pgTAP

| Concepto | Resultado |
|---|---|
| Archivo | `supabase/tests/280_u1_ivoh_areas.sql` |
| Plan | 55 aserciones |
| Ejecución | **55/55 OK** |
| Entorno | Transacción contra `zucalshlfcxejpukshxl` con migración 57 y fixtures sintéticas; **ROLLBACK** al final |
| Datos persistentes | 0 filas; 56 migraciones y `auth.users=0` verificados después del rollback |

Cobertura de la suite:
1. Seed 44/44 y distribución por factor.
2. Códigos P1.1–P6.6, orden único, textos/rúbricas no nulos, transcripción P1.1.
3. Grants: `authenticated` sin SELECT en `ivoh_questions`; `service_role` con SELECT; vista accesible.
4. RLS: tenant A ve sus 7 respuestas y no las de B; B no puede insertar en A.
5. UNIQUE de respuestas; score >10 y <0 rechazados; evidencia NULL y vacía rechazadas.
6. Autoría: `created_by/updated_by` forzados a `auth.uid()`; spoof ignorado, incluso al cambiar `created_by` en UPDATE.
7. Claves `diagnostic_id`/`question_id` inmutables; rol `empresa` no puede calificar (42501); respuestas bloqueadas tras R4 en INSERT/UPDATE/DELETE.
8. Cálculo F1 42/70 = 6.0; seis factores; peso F1=0.15; F2 máximos 80.
9. Captura parcial 6/7: calificación NULL, `completo=false`.
10. Checksum de 44 textos + 4 rúbricas; catálogo de 6 factores; paridad de columnas legacy/compat; compatibilidad y aislamiento por tenant.

### 4.2 Idempotencia

La migración se aplicó **dos veces dentro de una transacción** y terminó sin error: `CREATE TABLE IF NOT EXISTS`, seed `ON CONFLICT (code) DO UPDATE`, `CREATE OR REPLACE VIEW`, `DROP POLICY IF EXISTS` y el bloque condicional de renombre. Resultado: 44 preguntas y `v_ivoh_score_legacy` presentes; sin cambios persistentes tras el `ROLLBACK`.

### 4.3 CI

**CI 6/6 requeridos (8/8 incluyendo jobs auxiliares)** en los runs `47691536607` (PR) y `47691532252` (push), sobre head `44298ecf4d5c9f8278a8ce878773187270293439`. pgTAP incluye 32 archivos/969 aserciones, con U1 55/55.

## 5. Desviaciones respecto de la instrucción y justificación

1. **Factor del Excel vs. nomenclatura del modelo.** La hoja oficial rotula los bloques como P1–P6 y los códigos P1.1–P6.6; el modelo de datos exige F1–F6. Se transcribió el contenido sin cambios y se mapeó **P1→F1 … P6→F6** para cumplir el CHECK de factor. No se alteró ningún texto, rúbrica ni orden.
2. **Catálogo `ivoh_area_factors`.** Se añadió una tabla de catálogo con nombres/pesos oficiales de la nueva calificación para no modificar `ivoh_factors` v1 (inmutable) ni los diagnósticos históricos; la vista de detalle usa este catálogo. No sustituye el índice v1, que sigue disponible para M13.
3. **Vista adicional `v_ivoh_questions`.** La instrucción exige `ivoh_questions` sin SELECT para `authenticated`, pero la UI/EF y la propia vista de detalle necesitan el texto de las preguntas. Se creó una vista de catálogo sin datos sensibles, con el mismo patrón que `v_quiz_questions`; la tabla sigue sin SELECT para `authenticated`.
4. **Compatibilidad `v_ivoh_score`.** Además de renombrar a `_legacy`, se dejó `v_ivoh_score` con la definición histórica (incluye `index_version_id`) para que `fn_m13_dashboard`, la suite 150 y las consultas históricas sigan funcionando. U2 podrá reemplazarla por el cálculo por áreas.
5. **Índices y triggers.** Se añadieron por rendimiento y consistencia; no cambian el contrato solicitado.
6. **La suite usa la versión de índice v1 real (`...A1`) y el catálogo `ivoh_area_factors`.** La base remota limpia no conserva `ivoh_index_versions`; el test inserta la versión v1 (`...A1`) si no existe y usa el catálogo oficial dentro de la transacción, con `ROLLBACK`. En CI, la versión v1 ya viene del seed base.
7. **La migración 57 se aplicó de forma persistente en la base remota** al cierre de este informe, con registro en `schema_migrations` y verificación de 0 respuestas/0 datos transaccionales.

## 6. Riesgos detectados

| Riesgo | Impacto | Tratamiento |
|---|---|---|
| RLS por organización del diagnóstico + rol de diagnóstico | El JWT sin `tenant_id` no supera `is_tenant_member`; el rol `empresa` sólo lee | El hook vigente emite claims; la suite usa `organization_id` + `tenant_id`; U2 mantiene el contrato |
| `v_ivoh_score` de compatibilidad | Puede confundirse con el nuevo cálculo por áreas | Comentario en vista + reporte; U2 la sustituye; retirar en migración 59 si el PO confirma |
| Preguntas en tabla protegida | La UI no puede leer la tabla directamente | Usar `v_ivoh_questions` o EF-06 v2 (U2) |
| Textos largos y rúbricas | Captura/UI pesada | U3 diseña acordeón por factor; el modelo ya separa los 4 niveles |
| `v_ivoh_factor_detail` con diagnóstico sin respuestas | Seis filas con `calificacion NULL` | Esperado; U2 gate exige 44/44 |
| Migración 57 sobre base remota limpia | Cambia el esquema, no datos | Aplicar tras CI, en transacción con registro en `schema_migrations`; no inserta filas de negocio |
| Falta de `UNIQUE` global de `orden` | El orden es único por factor, no global | Correcto para la UI por factor; el `code` sí es único global |

## 7. Preparación para U2

U1 deja listo para U2:

- Banco de 44 preguntas con `code`, `factor`, `orden`, `texto` y cuatro rúbricas; la EF-06 v2 puede resolver `save-answer` por `code`.
- `ivoh_answers` con UNIQUE, CHECK 0–10 y evidencia obligatoria; el upsert idempotente de EF-06 puede apoyarse en la restricción.
- `v_ivoh_factor_detail` con n/m, puntos, máximos y calificación; `factor-detail` de EF-06 puede leerla directamente.
- Regla de no promediar parciales ya expresada en SQL (`calificacion NULL` si n<m); U2 debe endurecer el gate R4 con 44/44 + evidencia.
- `v_ivoh_score_legacy` y `v_ivoh_score` permiten que M13 siga funcionando mientras U2 cambia la fuente del puntaje.
- Tests base reutilizables: fixtures de dos tenants, ejemplo F1=6.0, RLS y grants.

**Hallazgos de seguridad corregidos:** `created_by/updated_by` se fuerzan con trigger `before insert/update` a `auth.uid()` y tienen `default auth.uid()`; las claves diagnostic/question son inmutables; `created_by` no cambia en UPDATE; `empresa` sólo lee; evidencia vacía rechazada; respuestas bloqueadas tras R4 en alta, cambio y baja. **Pendiente para U2 (no iniciado):** reescribir EF-06 (`save-answer`, `factor-detail`, `validate-r4`), candado de `ivoh_evaluations` (ADR-010), snapshot inmutable del acta R4 y pruebas Deno. No se avanzó a U2.

## 8. Verificación pre-merge (a completar)

| Verificación | Resultado |
|---|---|
| Repo = 57 migraciones | Sí (`supabase/migrations/` 57) |
| BD remota = 57 | Sí: 57 migraciones; `ivoh_answers=0`, `diagnostics=0`, `auth.users=0` |
| `docs/02` intacto | Sí; SHA-256 `2A7B6F8888040990B109F580F6BE50F7F03BF7D9FF7B2299D7BD50BC85442CB5` |
| Sin datos reales | Sí; `auth.users=0`, `diagnostics=0` tras rollback |
| Sin secretos/PII | Sí; fixtures sintéticas `example.invalid` |
| CI 6/6 requeridos | Sí: runs `47691536607`/`47691532252`; 8/8 incluyendo auxiliares |

**Dictamen:** U1 técnicamente cerrada, CI verde y BD=repo=57; lista para validación del supervisor. No se inicia U2 hasta validación.
