/**
 * HIDRIA — generador PDF 1.4 mínimo para el Reporte de Diagnóstico (EF-07).
 *
 * Tarea `task-188` (F1-12). Sin dependencias externas: una o más páginas A4 con
 * Helvetica/WinAnsi (acentos españoles), texto envuelto a 90 columnas, matriz
 * 10/10, resumen y leyenda NOM-151. El hash SHA-256 se calcula sobre estos bytes.
 */

export interface ReportMatrixRow {
  readonly orden: number;
  readonly nombre: string;
  readonly verificado_en: string;
  readonly ok: boolean;
}

export interface ReportSummary {
  readonly companyName: string;
  readonly organizationName: string;
  readonly periodo: string;
  readonly catEstado: string;
  readonly iihTotal: number;
  readonly iihVerificados: number;
  readonly bheEstado: string;
  readonly brechaPct: number | null;
  readonly muestras: number;
  readonly custodiaCompleta: number;
  readonly resultadosLab: number;
  readonly ivohTotal: number | null;
  readonly ivohSemaforo: string | null;
  readonly bitacorasCerradas: number;
  readonly alternativasValidadas: number;
  /** F3-01: secciones avanzadas (opcionales para compatibilidad). */
  readonly nom?: ReadonlyArray<{
    paramCode: string;
    estado: string;
    limite: number | null;
    norma: string | null;
  }>;
  readonly custodias?: ReadonlyArray<{
    sampleId: string;
    secuencia: number;
    firma: string;
  }>;
  readonly planAcciones?: number;
  readonly planCompletadas?: number;
  readonly avancePlan?: number;
  readonly semaforoAtraso?: string;
  readonly reprogramaciones?: number;
}

export interface ReportPdfInput {
  readonly folio: string;
  readonly diagnosticFolio: string;
  readonly diagnosticId: string;
  readonly emitidoEn: string;
  readonly matrix: readonly ReportMatrixRow[];
  readonly summary: ReportSummary;
}

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 40;
const LINE_HEIGHT = 14;
const FONT_SIZE = 10;
const MAX_LINES_PER_PAGE = 52;

/** Caracteres españoles → WinAnsi (CP1252) para que Helvetica los muestre. */
const WIN_ANSI: Record<string, number> = {
  "á": 0xe1,
  "é": 0xe9,
  "í": 0xed,
  "ó": 0xf3,
  "ú": 0xfa,
  "Á": 0xc1,
  "É": 0xc9,
  "Í": 0xcd,
  "Ó": 0xd3,
  "Ú": 0xda,
  "ñ": 0xf1,
  "Ñ": 0xd1,
  "ü": 0xfc,
  "Ü": 0xdc,
  "°": 0xb0,
  "«": 0xab,
  "»": 0xbb,
  "–": 0x96,
  "—": 0x97,
  "…": 0x85,
  "≥": 0xb3,
  "≤": 0xa3,
  "·": 0xb7,
};

function pdfString(text: string): Uint8Array {
  const bytes: number[] = [];
  for (const char of text) {
    if (char === "(" || char === ")" || char === "\\") {
      bytes.push(0x5c, char.charCodeAt(0));
    } else if (char.charCodeAt(0) < 128) {
      bytes.push(char.charCodeAt(0));
    } else {
      bytes.push(WIN_ANSI[char] ?? 0x3f);
    }
  }
  return new Uint8Array(bytes);
}

function ymd(iso: string): string {
  return iso.slice(0, 10);
}

/** Líneas de texto del PDF (expuestas para pruebas de contadores/formato). */
export function buildReportLines(input: ReportPdfInput): string[] {
  const summary = input.summary;
  const lines: string[] = [];
  const push = (text: string) => lines.push(text);
  push("HIDRIA — REPORTE DE DIAGNÓSTICO");
  push(`Folio: ${input.folio}`);
  push(`Diagnóstico: ${input.diagnosticFolio} (${input.diagnosticId})`);
  push(`Empresa: ${summary.companyName}`);
  push(`Organización: ${summary.organizationName}`);
  push(`Periodo: ${summary.periodo} · Emitido: ${ymd(input.emitidoEn)}`);
  push("");
  push("Matriz de completitud 10/10");
  for (const row of input.matrix) {
    push(
      `${row.orden}. [${
        row.ok ? "OK" : "PENDIENTE"
      }] ${row.nombre} (${row.verificado_en})`,
    );
  }
  push("");
  push("Resumen del diagnóstico");
  push(`CAT: ${summary.catEstado}`);
  push(
    `IIH: ${summary.iihVerificados}/${summary.iihTotal} activos verificados`,
  );
  push(
    `BHE: ${summary.bheEstado} · brecha anual: ${
      summary.brechaPct === null ? "—" : `${summary.brechaPct}%`
    }`,
  );
  push(
    `Muestras/custodia: ${summary.muestras} muestras · ${summary.custodiaCompleta} con 3 firmas · ${summary.resultadosLab} resultados de laboratorio`,
  );
  push(
    `IVOH: ${summary.ivohTotal === null ? "—" : summary.ivohTotal} (${
      summary.ivohSemaforo ?? "—"
    })`,
  );
  push(
    `Bitácoras cerradas: ${summary.bitacorasCerradas}/8 · Alternativas validadas: ${summary.alternativasValidadas}`,
  );
  push("");
  push("Cumplimiento normativo NOM-001/002/003");
  if ((summary.nom ?? []).length === 0) {
    push("Sin resultados de laboratorio con límite normativo.");
  } else {
    for (const row of (summary.nom ?? []).slice(0, 12)) {
      push(
        `${row.paramCode}: ${row.estado} · límite ${
          row.limite === null ? "—" : row.limite
        } · ${row.norma ?? "—"}`,
      );
    }
  }
  push("");
  push("Trazabilidad de cadena de custodia");
  push(
    `${
      (summary.custodias ?? []).length
    } firmas registradas; ${summary.custodiaCompleta} muestras con 3/3.`,
  );
  for (const row of (summary.custodias ?? []).slice(0, 8)) {
    push(
      `Muestra ${
        row.sampleId.slice(0, 8)
      }… · transferencia ${row.secuencia} · SHA-256 ${row.firma.slice(0, 12)}…`,
    );
  }
  push("");
  push("Plan de Acción y atraso");
  push(
    `Acciones: ${summary.planCompletadas ?? 0}/${
      summary.planAcciones ?? 0
    } completadas · avance ${summary.avancePlan ?? 0}%`,
  );
  push(
    `Semáforo de atraso: ${summary.semaforoAtraso ?? "—"} · reprogramaciones: ${
      summary.reprogramaciones ?? 0
    }`,
  );
  push("");
  push("Marcos de sostenibilidad");
  push(
    `ISO 46001: BHE ${summary.bheEstado} · ISO 14001/59020: IVOH ${
      summary.ivohTotal === null ? "—" : summary.ivohTotal
    } (${summary.ivohSemaforo ?? "—"})`,
  );
  push(
    `GRI 303/306: brecha ${
      summary.brechaPct === null ? "—" : `${summary.brechaPct}%`
    } · ODS 6/9/12/17: plan ${summary.avancePlan ?? 0}% (${
      summary.semaforoAtraso ?? "—"
    })`,
  );
  push("");
  push(
    "Leyenda: referencia NOM-151 en proceso. Este documento no constituye aún un documento firmado electrónicamente conforme a la NOM-151 (fase 3).",
  );
  push("");
  push(`Fin del reporte — ${input.folio}`);
  return lines;
}

/** Genera los bytes de un PDF 1.4 válido (Helvetica/WinAnsi, multipágina). */
export function buildReportPdf(input: ReportPdfInput): Uint8Array {
  const lines = buildReportLines(input);
  const pages: string[][] = [];
  for (let index = 0; index < lines.length; index += MAX_LINES_PER_PAGE) {
    pages.push(lines.slice(index, index + MAX_LINES_PER_PAGE));
  }
  if (pages.length === 0) pages.push([""]);

  const objects: Uint8Array[] = [];
  const addObject = (body: string) => {
    objects.push(new TextEncoder().encode(body));
    return objects.length; // object number 1-based
  };
  const addStreamObject = (content: Uint8Array) => {
    const prefix = new TextEncoder().encode(
      `<< /Length ${content.byteLength} >>\nstream\n`,
    );
    const suffix = new TextEncoder().encode("\nendstream");
    const body = new Uint8Array(
      prefix.byteLength + content.byteLength + suffix.byteLength,
    );
    body.set(prefix, 0);
    body.set(content, prefix.byteLength);
    body.set(suffix, prefix.byteLength + content.byteLength);
    objects.push(body);
    return objects.length;
  };
  const catalogId = addObject("<< /Type /Catalog /Pages 2 0 R >>");
  // El objeto de páginas se define abajo con IDs conocidos; reservamos 2.
  objects.push(new Uint8Array()); // placeholder id 2
  const fontId = addObject(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  );
  const pageIds: number[] = [];
  const contentIds: number[] = [];
  for (const pageLines of pages) {
    const content = buildContent(pageLines);
    contentIds.push(addStreamObject(content));
    pageIds.push(0); // placeholder; se define después
  }
  // Páginas: se añaden al final con referencias a font/contenido.
  for (let index = 0; index < pages.length; index += 1) {
    const pageId = addObject(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${
        contentIds[index]
      } 0 R >>`,
    );
    pageIds[index] = pageId;
  }
  const pagesContent = `<< /Type /Pages /Kids [${
    pageIds.map((id) => `${id} 0 R`).join(" ")
  }] /Count ${pageIds.length} >>`;
  objects[1] = new TextEncoder().encode(pagesContent);
  // catalogId debe ser 1; ya lo es. (Se conserva por claridad.)

  const chunks: Uint8Array[] = [];
  const append = (text: string) => chunks.push(new TextEncoder().encode(text));
  append("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const offsets: number[] = [0];
  let position = 0;
  for (const chunk of chunks) position += chunk.byteLength;
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(position);
    const header = `${index + 1} 0 obj\n`;
    const objectBytes = objects[index];
    const suffix = new TextEncoder().encode("\nendobj\n");
    chunks.push(new TextEncoder().encode(header), objectBytes, suffix);
    position += new TextEncoder().encode(header).byteLength +
      objectBytes.byteLength + suffix.byteLength;
  }
  const xrefStart = position;
  append(`xref\n0 ${objects.length + 1}\n`);
  append("0000000000 65535 f \n");
  for (let index = 1; index <= objects.length; index += 1) {
    append(`${String(offsets[index]).padStart(10, "0")} 00000 n \n`);
  }
  append(
    `trailer\n<< /Size ${
      objects.length + 1
    } /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`,
  );
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function buildContent(lines: readonly string[]): Uint8Array {
  const parts: string[] = [
    "BT",
    `/F1 ${FONT_SIZE} Tf`,
    `${MARGIN} ${PAGE_HEIGHT - MARGIN} Td`,
  ];
  for (let index = 0; index < lines.length; index += 1) {
    const escaped = pdfString(lines[index]);
    // Se interpolan los bytes WinAnsi directamente en el stream.
    parts.push(
      `<${
        Array.from(escaped).map((byte) => byte.toString(16).padStart(2, "0"))
          .join("")
      }> Tj`,
    );
    if (index < lines.length - 1) parts.push(`0 -${LINE_HEIGHT} Td`);
  }
  parts.push("ET");
  return new TextEncoder().encode(parts.join("\n"));
}
