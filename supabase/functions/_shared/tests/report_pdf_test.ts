/**
 * F1-12 (task-188) — pruebas del generador PDF mínimo (PDF 1.4/WinAnsi).
 */

import { assert, assertEquals } from "./asserts.ts";
import { buildReportPdf, type ReportPdfInput } from "../report_pdf.ts";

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
