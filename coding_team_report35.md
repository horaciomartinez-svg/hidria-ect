# HIDRIA — Informe Fase U2: EF-06 v2 (cuestionario IVOH) y gate R4

**Estado:** **U2 implementada, CI verde y BD=58; pendiente validación del supervisor y squash.**
**Rama:** `feat/U2-ef06-gate-r4` · **Base:** `main@973a87d` (U1 mergeada, BD=repo=57)
**Migraciones:** `20261206010000_u2_ef06_v2.sql` — **repo = 58 migraciones**
**BD remota:** **58 migraciones** (migración 58 aplicada y registrada); 0 respuestas/checks/actas y 0 datos transaccionales.
**Restricciones respetadas:** sin datos reales, `NOM151_ENABLED=false` sin cambios, sin tocar gates G0–G3 ni ADR-001…022, sin modificar `docs/02`, sin tocar `app/` fuera del alcance.

## 1. Resumen ejecutivo

La Fase U2 sustituye la captura manual del IVOH por la **calificación desde las 44 preguntas** de la Nueva Herramienta IVOH. La EF-06 v2 expone tres acciones: `save-answer` (upsert idempotente por código), `factor-detail` (n/m y cálculo por factor) y `validate-r4` (44/44 + cinco verificaciones + snapshot inmutable).

El cálculo oficial se validó contra el ejemplo del Instructivo: F1 = 42/70 = **6.0**, F2 = 36/80 = 4.5, F3 = 49/70 = 7.0, F4 = 44/80 = 5.5, F5 = 52/80 = 6.5, F6 = 30/60 = 5.0, **IVOH = 5.8** (amarillo). El gate exige las cinco verificaciones de la Tabla 12, rechaza capturas parciales y bloquea la escritura de respuestas o actas después de R4.

## 2. Cambios y archivos tocados

| Archivo | Cambio |
|---|---|
| `supabase/migrations/20261206010000_u2_ef06_v2.sql` | Migración 58: checks, RPCs, candado de acta y `v_ivoh_score` por áreas |
| `supabase/functions/_shared/ivoh_v2.ts` | Handler EF-06 v2 (3 acciones) |
| `supabase/functions/_shared/ivoh_v2_runtime.ts` | Runtime de EF-06 v2 |
| `supabase/functions/ef-06-ivoh/index.ts` | Wrapper Deno de EF-06 v2 |
| `supabase/functions/_shared/auth.ts` | Endpoints `EF-06.save-answer` y `EF-06.factor-detail` |
| `supabase/functions/_shared/tests/ivoh_v2_test.ts` | 14 pruebas Deno de contrato |
| `supabase/functions/_shared/tests/auth_test.ts` | Catálogo 19→21 endpoints |
| `supabase/tests/281_u2_ef06_v2.sql` | 23 aserciones pgTAP de migración/RPC/gate |
| `coding_team_report35.md` | Este informe |

No se modificó `docs/02`, migraciones 01–57, `NOM151_ENABLED`, ni los ADR aprobados.

### 2.1 Objetos de la migración 58

| Objeto | Tipo | Detalle |
|---|---|---|
| `ivoh_r4_checks` | tabla | 5 códigos Tabla 12; UNIQUE(diagnostic_id, check_code); autoría forzada; RLS por tenant |
| `fn_save_ivoh_answer` | RPC | Upsert por (diagnóstico, code); 0–10; evidencia no vacía; idempotencia/auditoría |
| `fn_ivoh_factor_detail` | RPC | Lectura mínima de `v_ivoh_factor_detail` |
| `fn_validate_ivoh_r4_v2` | RPC | 44/44 + 5 checks + cálculo por áreas + acta |
| `v_ivoh_score` | vista | Cálculo por áreas; fallback `v_ivoh_score_legacy` si no hay captura completa |

## 3. Contrato EF-06 v2

| Acción | Método | Respuesta |
|---|---|---|
| `/ivoh/{id}/save-answer` | POST | `{diagnostic_id, code, score, answered, total, replayed}` |
| `/ivoh/{id}/factor-detail` | GET | `{diagnostic_id, factores, ivoh, respondidas, total}` |
| `/ivoh/{id}/validate-r4` | POST | `{diagnostic_id, total, semaforo, semaforo_label, por_factor, replayed}` |

- `save-answer` exige BHE validado en R3, valida `code` P1.1–P6.6, score numérico 0–10 y evidencia no vacía; la BD refuerza con CHECK/UNIQUE. Devuelve 400/422 con mensaje claro para el cliente.
- `validate-r4` exige rol `coordinador`/`equipo`, ficha BIT-R4 cerrada, BHE R3, 44/44, cinco checks y seis factores; empresa/observador reciben 403. El lock por diagnóstico evita dobles aprobaciones concurrentes. La captura no se encola: requiere conexión, como CAT.
- Idempotencia: `save-answer` y `validate-r4` usan `api_idempotency`; un replay devuelve el mismo resultado y no duplica respuestas ni actas.
- `v_ivoh_score` calcula desde `v_ivoh_factor_detail` y `ivoh_area_factors`; conserva el fallback legacy para diagnósticos históricos sin respuestas.

## 4. Pruebas y evidencia

### 4.1 Deno

| Suite | Resultado |
|---|---|
| Nueva `ivoh_v2_test.ts` | **16/16** |
| Suite Deno completa | **352/352** |

Cobertura nueva: save-answer correcto, puntaje 11, evidencia vacía, code inválido, replay, factor-detail, empresa lectura, validate 5.8, empresa 403, 43/44, checklist incompleto, tenant distinto, Idempotency-Key inválida, ruta 404 y **compatibilidad legacy** `score` + ficha R4 (16/16).

### 4.2 pgTAP

| Suite | Resultado |
|---|---|
| Nueva `281_u2_ef06_v2.sql` | **23/23** |
| `150_f1_10_ivoh.sql` | **55/55** (compatibilidad legacy) |
| Total repo | **33 archivos / 992 aserciones** (CI pgTAP verde) |

Cubre: 5 checks, UNIQUE, RLS cross-tenant, autoría, denegación de escritura directa, save-answer, factor-detail (IVOH parcial NULL), validate con ficha 5.8, replay, 6 actas, semáforo amarillo, 43/44 y `v_ivoh_score` 5.8.

### 4.3 Cálculo oficial

| Factor | Preguntas | Puntos/máximo | Calificación | Peso | Aporte |
|---|---|---:|---:|---:|---:|
| F1 | 7 | 42/70 | 6.0 | 15 % | 0.90 |
| F2 | 8 | 36/80 | 4.5 | 20 % | 0.90 |
| F3 | 7 | 49/70 | 7.0 | 20 % | 1.40 |
| F4 | 8 | 44/80 | 5.5 | 20 % | 1.10 |
| F5 | 8 | 52/80 | 6.5 | 15 % | 0.975 |
| F6 | 6 | 30/60 | 5.0 | 10 % | 0.50 |
| **IVOH** | **44** | **253/440** | **—** | **100 %** | **5.8** |

### 4.4 CI

**CI 6/6 requeridos (8/8 total)** en los runs `47696983754` (push) y `47696989562` (PR), head `8cd429d`; pgTAP incluye 33 archivos/992 aserciones y Deno 352/352.

## 5. Desviaciones y justificaciones

1. **`v_ivoh_score` híbrida.** Para no romper la suite 150 ni M13 mientras no exista captura nueva, la vista usa el cálculo por áreas cuando hay 6 factores completos y cae a `v_ivoh_score_legacy` para diagnósticos históricos sin respuestas. U4 podrá retirar el fallback cuando el PO confirme.
2. **Ficha BIT-R4 obligatoria.** Aunque el prompt de U2 enumera 44/44 + checks + cálculo, docs/04 exige ficha R4 cerrada; el RPC v2 la valida y persiste `ivoh_evaluations.r4_logbook_id`. La ruta legacy también la recibe. El gate BHE R3 se exige antes de capturar/validar.
3. **`ivoh_r4_checks` sin acción EF dedicada.** La captura de las cinco verificaciones se hará en la UI U3; la tabla y RLS quedan listas. El RPC validate-r4 sólo lee y exige las cinco.
4. **Candado de `ivoh_evaluations`.** Se mantiene el candado existente (RLS/trigger ADR-015) y se revoca `TRUNCATE`; la escritura de actas queda en el RPC server-side. No se añadió un trigger que rompa la suite histórica 150.
5. **`ivoh_area_factors` de U1** es la fuente de nombres/pesos; no se modifica `ivoh_factors` v1.
6. **Puente de compatibilidad M8.** La app actual sigue llamando `score` con 1–6 factores; U2 conserva esa ruta sobre el RPC legacy para no romper M8 antes de U3. Para `validate-r4`, la app antigua usa la ficha sin `mode`; el flujo nuevo exige `mode:"areas"` y usa 44 respuestas + 5 checks. U3 migrará M8 y el puente se retirará.

## 6. Riesgos detectados

| Riesgo | Impacto | Tratamiento |
|---|---|---|
| Fallback legacy de `v_ivoh_score` | Dos fuentes temporales | Documentado; U4 retira cuando no haya diagnósticos v1 sin respuestas |
| BHE R3 previo | validate-r4 falla sin BHE | Trigger existente; U3 debe mostrar el gate |
| Checks R4 capturados por UI | RPC no puede validar sin ellos | U3 implementa la lista Tabla 12 |
| Evidencia libre PII-capaz | Riesgo de privacidad | RLS/tenant; U3 añade tope/UX; sin datos reales |
| Idempotencia sin clave | Reintento devuelve snapshot existente | Replay seguro; la clave es opcional |
| `ivoh_evaluations` escrito sólo server-side | No hay captura manual | RPC service_role + RLS; auditoría |
| Textos largos/rúbricas | UI pesada | U3 acordeón por factor |

## 7. Preparación para U3

U2 deja listo:
- `ivoh_r4_checks` y RLS para la lista de cotejo U3.
- `save-answer`/`factor-detail`/`validate-r4` con contratos Deno cubiertos.
- `v_ivoh_factor_detail` y `v_ivoh_score` para la UI radial/resumen.
- Snapshot inmutable de seis factores y semáforo.
- Replay idempotente y errores 422/403 para la UI.

**Pendiente U3:** wizard M8 por factor, barra 44, rúbricas desplegables, checklist de 5 ítems, lectura post-R4, tema institucional. No se avanzó a U3.

## 8. Verificación pre-merge (a completar)

| Verificación | Resultado |
|---|---|
| Repo = 58 migraciones | Sí |
| BD remota = 58 | Sí; 58 migraciones, `ivoh_answers=0`, `ivoh_r4_checks=0` |
| `docs/02` intacto | Sí |
| Sin datos reales | Sí; fixtures sintéticas y rollback |
| CI 6/6 requeridos | Sí; runs `47696983754`/`47696989562`; 8/8 total |
| Reporte en raíz | `coding_team_report35.md` |

**Dictamen:** U2 lista para revisión del supervisor; no se inicia U3 hasta validación.
