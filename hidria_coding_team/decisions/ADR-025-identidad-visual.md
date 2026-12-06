# ADR-025 — Identidad visual institucional de la PWA

**Estado:** aceptado (Lead) — base `main@5b215a2`, U3.
**Aplica a:** `app/tailwind.config.js`, `app/src/index.css`, componentes M1–M13.

## Contexto

La actualización exige alinear la PWA con la identidad del Programa «Empresas Hídricamente Responsables» sin incorporar logotipos del Gobierno ni alterar PDF/Aula.

## Decisión

1. **Tokens oficiales:** crimson `#A62337` (títulos/acentos), gold `#D5AB7C` (bordes/separadores), ink `#333333` (cuerpo), black-title `#1A1A1A` (H2), gray-note `#595959` (metadatos), beige `#F5EFEA` (filas destacadas), blue-alt `#1A5599` (subtítulos internos).
2. **Tipografía:** Montserrat incrustada localmente para títulos (`app/public/fonts`) y Calibri/Segoe UI/system-ui para cuerpo. Sin descarga de fuentes en runtime ni Google Fonts.
3. **Semáforo separado:** rojo `#C0392B`, ámbar `#D68910`, verde `#1E8449`, gris para sin dato. Es un indicador; nunca el único portador del estado (siempre hay etiqueta textual). El ámbar no se usa como texto AA sobre blanco.
4. **Contraste AA:** crimson/ink/black-title/gray-note/blue-alt ≥ 4.5:1 sobre blanco; gold sólo como elemento no textual. Vitest verifica los ratios.
5. **Sin logotipos:** no se incorporan escudos, logotipos ni marcas del Gobierno en la PWA; sólo los iconos PWA existentes. No se alteran PDF EF-07 ni Aula M12.
6. **Alcance:** el tema es global y tokenizado; los componentes legacy que usan `hidria-*` se remapean a los tokens oficiales para no romper M1–M13.

## Consecuencias

- El frontend queda con una identidad consistente y sin dependencia de red para la fuente.
- La fuente local disponible es sólo Regular; los bold se sintetizan hasta contar con la familia completa (riesgo visual, no funcional).
- Cualquier ajuste futuro de color se hace en tokens, no en componentes.
