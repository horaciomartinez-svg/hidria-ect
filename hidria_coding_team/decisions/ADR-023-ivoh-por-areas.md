# ADR-023 — IVOH por áreas sobre EF-06 v2 (enmienda a ADR-015)

**Estado:** aceptado (Lead) — base `main@5b215a2`, cierre U1–U3.
**Aplica a:** `ivoh_questions`, `ivoh_answers`, `ivoh_r4_checks`, `v_ivoh_factor_detail`, `v_ivoh_score`, EF-06 v2 y UI M8.

## Contexto

ADR-015 definió el IVOH por seis factores con captura manual de un puntaje por factor. La Herramienta de Calificación IVOH MD-OHI exige 44 preguntas por área/factor, rúbrica de cuatro niveles, evidencia por pregunta y cálculo automático. U1–U3 incorporaron el modelo y la captura; este ADR registra la decisión y enmienda el punto de ADR-015 que permitía el puntaje manual por factor.

## Decisión

1. **Fuente única:** `ivoh_questions` (version `v1`) contiene las 44 preguntas y los cuatro descriptores de rúbrica; es de lectura server-side y no se expone al cliente autenticado. `ivoh_answers` guarda `score` 0–10 y `evidence` por pregunta.
2. **Captura:** EF-06 v2 `save-answer`; `factor-detail` devuelve la calificación calculada por factor; `validate-r4` con `mode:"areas"` valida 44/44 + evidencia + BHE R3 + ficha BIT-R4 + `ivoh_r4_checks` 5/5, y publica el snapshot de seis `ivoh_evaluations` con `r4_logbook_id`.
3. **Cálculo:** el cliente no calcula IVOH ni semáforo. `v_ivoh_factor_detail` y `v_ivoh_score` son la autoridad; IVOH nulo con captura parcial.
4. **R4 inmutable:** tras `validado_r4`, respuestas y checks quedan bloqueados (migraciones 59 y 60); la vista post-R4 conserva pregunta → rúbrica → evidencia.
5. **Compatibilidad:** U3 retiró de la UI el `/score` legacy por factor; U4 elimina el alias del servidor y la suite 150. La EF-06 conserva `validate-r4` para clientes pre-U3 mientras no se declare su retiro total.
6. **Enmienda a ADR-015:** donde ADR-015 hablaba de «captura manual por factor», se sustituye por captura por pregunta con evidencia y cálculo server-side. Los pesos, seis factores y semáforo se mantienen.

## Consecuencias

- Migraciones 57 (modelo), 58 (EF-06 v2), 59 (candado checks) y 60 (tope de note/aceptación).
- M8 deja de ser un formulario de seis puntajes y pasa a wizard de 44 preguntas.
- Los reportes deben declarar la versión del instrumento IVOH; la matriz 10/10 no se modifica.
