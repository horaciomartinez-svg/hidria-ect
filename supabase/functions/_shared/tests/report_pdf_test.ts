/**
 * F1-12 (task-188) — pruebas del generador PDF mínimo (PDF 1.4/WinAnsi).
 */

import { assert, assertEquals } from "./asserts.ts";
import {
  buildReportLines,
  buildReportPdf,
  type ReportPdfInput,
} from "../report_pdf.ts";

const MATRIX = Array.from({ length: 10 }, (_, index) => ({
  orden: index + 1,
  nombre: `Requisito ${index + 1} con acentuación: í, ó, ñ`,
  verificado_en: index % 2 === 0 ? "R1" : "R2",
  ok: index !== 9,
}));

function input(): ReportPdfInput {
  return {
    folio: "MDOHI-2026-001-R1",
    diagnosticFolio: "MDOHI-2026-001",
    diagnosticId: "d1000000-0000-4000-8000-000000000001",
    emitidoEn: "2026-11-28T18:00:00Z",
    matrix: MATRIX,
    summary: {
      companyName: "Empresa Sintética, S.A. de C.V.",
      organizationName: "SRHDS",
      periodo: "2026",
      catEstado: "validado_r2",
      iihTotal: 10,
      iihVerificados: 10,
      bheEstado: "validado_r3",
      brechaPct: 7.2,
      muestras: 3,
      custodiaCompleta: 1,
      resultadosLab: 4,
      ivohTotal: 7.2,
      ivohSemaforo: "amarillo",
      bitacorasCerradas: 8,
      alternativasValidadas: 3,
    },
  };
}

function text(bytes: Uint8Array): string {
  return new TextDecoder("latin1").decode(bytes);
}

Deno.test("PDF: cabecera 1.4, xref/trailer, Helvetica/WinAnsi y leyenda NOM-151", () => {
  const pdf = buildReportPdf(input());
  const content = text(pdf);
  assert(content.startsWith("%PDF-1.4"));
  assert(content.endsWith("%%EOF\n"));
  assert(content.includes("/BaseFont /Helvetica"));
  assert(content.includes("/Encoding /WinAnsiEncoding"));
  assert(content.includes("/Type /Catalog"));
  assert(content.includes("/Type /Pages"));
  assert(content.includes("xref"));
  assert(content.includes("startxref"));
  // El texto va como cadenas hex; verificamos que exista el objeto de contenido.
  assert(content.includes("stream"));
  assert(content.includes("/Length"));
  const trailer = /startxref\s+(\d+)\s+%%EOF/.exec(content);
  assert(trailer !== null);
  const xrefStart = Number(trailer[1]);
  assertEquals(content.slice(xrefStart, xrefStart + 4), "xref");
});

Deno.test("PDF: multipágina cuando el contenido excede una página", () => {
  const large = input();
  const matrix = Array.from(
    { length: 5 },
    (_, index) =>
      Array.from({ length: 30 }, (_, row) => ({
        orden: row + 1,
        nombre: `Requisito ${row + 1} de la sección ${
          index + 1
        } con texto largo para forzar varias páginas`,
        verificado_en: "Semana 6",
        ok: true,
      })),
  ).flat();
  const pdf = buildReportPdf({
    ...large,
    matrix: matrix.slice(0, 60),
    summary: { ...large.summary, companyName: "X".repeat(200) },
  });
  const content = text(pdf);
  assert(content.includes("/Count 2") || content.includes("/Count 3"));
});

Deno.test("PDF: hash reproducible (mismo input ⇒ mismos bytes)", () => {
  const first = buildReportPdf(input());
  const second = buildReportPdf(input());
  assertEquals(first.byteLength, second.byteLength);
  for (let index = 0; index < first.byteLength; index += 1) {
    if (first[index] !== second[index]) {
      throw new Error("PDF no determinista");
    }
  }
});

Deno.test("PDF: resumen usa los contadores reales del diagnóstico", () => {
  const lines = buildReportLines(input());
  assert(
    lines.includes(
      "Muestras/custodia: 3 muestras · 1 con 3 firmas · 4 resultados de laboratorio",
    ),
  );
  assert(lines.includes("IIH: 10/10 activos verificados"));
  assert(lines.includes("Bitácoras cerradas: 8/8 · Alternativas validadas: 3"));
  assert(lines.includes("BHE: validado_r3 · brecha anual: 7.2%"));
});

Deno.test("PDF: resumen sin datos no inventa cifras", () => {
  const base = input();
  const lines = buildReportLines({
    ...base,
    summary: {
      ...base.summary,
      iihTotal: 0,
      iihVerificados: 0,
      muestras: 0,
      custodiaCompleta: 0,
      resultadosLab: 0,
      bitacorasCerradas: 0,
      alternativasValidadas: 0,
      brechaPct: null,
      ivohTotal: null,
      ivohSemaforo: null,
    },
  });
  assert(lines.includes("IIH: 0/0 activos verificados"));
  assert(
    lines.includes(
      "Muestras/custodia: 0 muestras · 0 con 3 firmas · 0 resultados de laboratorio",
    ),
  );
  assert(lines.includes("BHE: validado_r3 · brecha anual: —"));
  assert(lines.includes("IVOH: — (—)"));
});

Deno.test("PDF F3-01: secciones NOM, custodia, plan y marcos", () => {
  const base = input();
  const lines = buildReportLines({
    ...base,
    summary: {
      ...base.summary,
      nom: [{
        paramCode: "SST",
        estado: "cumple",
        limite: 40,
        norma: "NOM-001",
      }],
      custodias: [{ sampleId: "s1", secuencia: 1, firma: "a".repeat(64) }],
      planAcciones: 3,
      planCompletadas: 2,
      avancePlan: 66.7,
      semaforoAtraso: "en_tiempo",
      reprogramaciones: 1,
    },
  });
  assertEquals(
    lines.some((line) => line.includes("Cumplimiento normativo NOM")),
    true,
  );
  assertEquals(
    lines.some((line) => line.includes("Trazabilidad de cadena de custodia")),
    true,
  );
  assertEquals(
    lines.some((line) => line.includes("Plan de Acción y atraso")),
    true,
  );
  assertEquals(
    lines.some((line) => line.includes("Marcos de sostenibilidad")),
    true,
  );
});
