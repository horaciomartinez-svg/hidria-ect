/**
 * M9 — Reporte de Diagnóstico (matriz 10/10, emisión EF-07, fotos p10), ADR-017.
 *
 * La UI no calcula el gate: matriz y `reporte_emitible` vienen de `fn_completeness`/EF-07.
 * La emisión y la URL prefirmada las resuelve EF-07; los bytes del PDF nunca pasan por cliente.
 */

export const REQUIRED_PHOTOS = 8;
export const PHOTO_ENTRY_KEYS = ['V1', 'V2', 'V3'] as const;

export interface CompletenessRow {
  orden: number;
  nombre: string;
  verificado_en: string;
  ok: boolean;
  reporte_emitible?: boolean;
}

export interface ReporteMeta {
  document_id: string;
  folio: string;
  url_prefirmada_15min: string;
  emitido_en: string;
  sha256?: string | null;
  size_bytes?: number | null;
}

export interface ReportMatrixResult {
  diagnostic_id: string;
  reporte: ReporteMeta | null;
  matriz: CompletenessRow[];
  faltantes: string[];
}

export interface ReportDiagnostic {
  id: string;
  folio: string | null;
  company_name: string | null;
  fase_actual: number;
  estado: string;
  reporte_document_id: string | null;
  diagnosticRole: 'coordinador' | 'equipo' | 'empresa' | 'organismo_operador' | 'observador' | null;
}

export interface PhotoRow {
  id: number;
  entry_id: string;
  folio: string;
  document_id: string | null;
  asset_folio: string | null;
  descripcion: string | null;
  entry_clave: string | null;
  entry_folio: string | null;
}

export interface LogbookEntryMin {
  id: string;
  clave: string;
  folio: string;
  estado: 'abierta' | 'en_revision' | 'cerrada';
}

export function canEmit(role: ReportDiagnostic['diagnosticRole']): boolean {
  return role === 'coordinador';
}

export function canUploadPhotos(role: ReportDiagnostic['diagnosticRole']): boolean {
  return role === 'coordinador' || role === 'equipo';
}

export function emitible(rows: CompletenessRow[]): boolean {
  return rows.some((row) => row.reporte_emitible === true);
}

export function missingNames(rows: CompletenessRow[]): string[] {
  return rows.filter((row) => !row.ok).map((row) => row.nombre);
}

export function clauseLabel(clave: string): string {
  return clave === 'R5' ? 'R5 · validación final' : clave;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value.length <= 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function sanitizeText(value: unknown, maxLength = 1000): string {
  const raw = typeof value === 'string' ? value : String(value ?? '');
  return raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .slice(0, maxLength);
}

export const NOM_LEGEND = 'Referencia NOM-151 en proceso';


export interface ReportAcceptanceItem {
  check_code: string;
  label: string;
  orden: number;
}

export interface ReportAcceptanceCheck {
  check_code: string;
  label: string;
  checked_by: string;
  checked_at: string;
  note: string | null;
}


/** U4: el checklist TdR §2.5 exige los 13 criterios; la matriz 10/10 se evalúa aparte. */
export function acceptanceComplete(
  items: ReportAcceptanceItem[],
  checks: ReportAcceptanceCheck[],
): boolean {
  return items.length > 0 &&
    items.every((item) => checks.some((check) => check.check_code === item.check_code));
}


export interface ReferenceSource {
  id: number;
  fuente: string;
  dependencia: string;
  url: string | null;
  seccion_tdr: string;
  uso_recomendado: string;
}
