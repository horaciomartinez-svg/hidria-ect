# ADR-022 — Límites normativos de referencia y dictamen automático EF-10 (F2-01)

**Estado:** aceptado (Lead) — base `main@76000c5`.
**Aplica a:** `EF-10` (dictamen de laboratorio), `lab_results`, `quality_parameters`, UI M7.

## Contexto

F1-14 permitía que el cliente enviara `dictamen` por parámetro (captura manual). F2-01 exige
cálculo determinista server-side contra **NOM-001-SEMARNAT-2021**, **NOM-002-SEMARNAT-1996**
y **NOM-003-SEMARNAT-1997**, con trazabilidad y bloqueo duro sin cadena de custodia 3/3.

## Decisiones

1. **Tabla `normative_limits`** (migración forward-only `20261205000000`):
   `norma_ref`, `param_code`, `limite_min`, `limite_max`, `unidad`, `condicion`, `fuente`.
   Lectura para `authenticated`; escritura solo `service_role`. Es dato de referencia, no
   autoridad legal.
2. **Dictamen calculado en la RPC** `fn_register_lab_results`: por cada parámetro,
   `cumple` si está dentro de `[limite_min, limite_max]`; `fuera_de_norma` si no; `no_aplica`
   si no hay límite para esa norma. Se persiste en `lab_results.dictamen_estado`,
   `limite_aplicable` y `norma_ref`.
3. **Sin dictamen de cliente en NOM:** para `norma_ref` NOM-001/002/003 el dictamen es 100%
   server-side; si falta el límite aplicable ⇒ `no_aplica` (nunca `cumple` por el cliente).
   El `dictamen` boolean del cliente solo se conserva como compatibilidad F1-14 cuando la
   muestra no tiene norma oficial. El cliente **no puede** fijar `dictamen_estado` ni editar
   `lab_results` (RLS/trigger).
4. **Unidad y condición:** el límite se selecciona por `norma_ref + param_code + condicion`
   (`cuerpo_receptor`/`alcantarillado`/`reuso`); la unidad del resultado debe coincidir con la
   del límite o se rechaza (`VALIDATION_RESULTADOS`).
5. **Valores semilla del MVP:** límites de referencia por norma para SST, DBO5, DQO, GYA, pH,
   temperatura, CF y HH; `fuente`, `version_norma`, `dof_fecha` y `revisado_legal=false` indican referencia MVP. **Deben validarse
   contra el texto vigente y las condiciones particulares del organismo operador antes del
   piloto (E4).** La tabla es editable por migración para corregir umbrales sin tocar código.
6. **Cierre de custodia:** la RPC conserva el gate duro de 3 transferencias firmadas distintas,
   secuencia 1–3, firma hex-64, recepción con temperatura/integridad; sin ello devuelve
   `GATE_CUSTODIA`. `samples.estado='resultados_recibidos'` y el dictamen global se actualizan
   en la misma transacción con `audit_log` e idempotencia.
7. **UI:** captura valor/unidad/método; el dictamen y el desglose normativo se muestran desde
   el servidor; acciones de dictamen deshabilitadas offline (`TEAM.md §5`).

## Consecuencias

- `BD=repo` pasa a 51; `docs/02` no se modifica (sigue siendo la base congelada).
- El dictamen deja de depender de la decisión del capturista; el laboratorio sigue siendo
  responsable de la validez analítica y de la acreditación EMA.
- Los umbrales son configurables y auditables; cambios normativos se aplican por migración.
