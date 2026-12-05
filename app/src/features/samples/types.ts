/**
 * M7 mínimo — muestras y cadena de custodia (3 transferencias), ADR-018.
 *
 * La UI crea muestra/transferencias por INSERT directo bajo RLS; folio, org, estado, `ts` y
 * auditoría son server-side. No hay EF en F1-13; las firmas son nombre escrito (sin NOM-151).
 */

export const PUNTOS = ['descarga_final', 'corriente_interna'] as const;
export type Punto = (typeof PUNTOS)[number];
export const PUNTO_LABEL: Record<Punto, string> = {
  descarga_final: 'Descarga final',
  corriente_interna: 'Corriente interna',
};

export const TIPOS = ['simple', 'compuesta'] as const;
export type TipoMuestra = (typeof TIPOS)[number];
export const TIPO_LABEL: Record<TipoMuestra, string> = {
  simple: 'Simple',
  compuesta: 'Compuesta',
};

export const ESTADOS = [
  'planificada',
  'colectada',
  'enviada',
  'en_analisis',
  'resultados_recibidos',
  'descartada',
] as const;
export type SampleEstado = (typeof ESTADOS)[number];
export const ESTADO_LABEL: Record<SampleEstado, string> = {
  planificada: 'Planificada',
  colectada: 'Colectada',
  enviada: 'Enviada',
  en_analisis: 'En análisis',
  resultados_recibidos: 'Resultados recibidos',
  descartada: 'Descartada',
};

export const ETAPAS = ['muestreo', 'entrega', 'recepcion'] as const;
export type Etapa = (typeof ETAPAS)[number];
export const ETAPA_LABEL: Record<Etapa, string> = {
  muestreo: 'Muestreo (generador/campo)',
  entrega: 'Entrega (transportista)',
  recepcion: 'Recepción (laboratorio)',
};

export interface QualityParameter {
  code: string;
  nombre: string;
  grupo: string;
  unidad_default: string | null;
}

export type DictamenGlobal = 'cumple' | 'parcial' | 'no_cumple';
export const DICTAMEN_GLOBAL_LABEL: Record<DictamenGlobal, string> = {
  cumple: 'Cumple',
  parcial: 'Parcial',
  no_cumple: 'No cumple',
};

export interface LabResult {
  sample_id: string;
  param_code: string;
  valor: string;
  unidad: string;
  metodo: string | null;
  informe_document_id: string | null;
  dictamen: boolean | null;
  dictamen_estado: 'cumple' | 'fuera_de_norma' | 'no_aplica' | null;
  limite_aplicable: string | number | null;
  norma_ref: string | null;
  created_by: string | null;
  created_at: string;
}

export interface LabResultInput {
  param_code: string;
  valor: string;
  unidad: string;
  metodo: string | null;
}

export interface Sample {
  id: string;
  organization_id: string;
  diagnostic_id: string;
  codigo: string;
  punto: Punto;
  tipo_muestra: TipoMuestra;
  n_simples: number | null;
  colecta_ts: string;
  caudal_momentaneo: string | null;
  preservacion: string | null;
  params_solicitados: string[];
  norma_ref: string | null;
  laboratorio: string | null;
  acreditacion_ema: boolean;
  estado: SampleEstado;
  dictamen_manual: DictamenGlobal | null;
  dictaminado_en: string | null;
  dictaminado_por: string | null;
  created_at: string;
}

export interface CustodyTransfer {
  sample_id: string;
  secuencia: number;
  etapa: Etapa;
  person_name: string;
  person_role: string;
  person_org: string;
  ts: string;
  firma: string;
  temperatura_recepcion: string | null;
  integridad_recipiente: boolean | null;
  observaciones: string | null;
  recorded_by: string | null;
}

export interface SampleDiagnostic {
  id: string;
  folio: string | null;
  company_name: string | null;
  fase_actual: number;
  diagnosticRole: 'coordinador' | 'equipo' | 'empresa' | 'organismo_operador' | 'observador' | null;
}

export interface SampleListRow extends SampleDiagnostic {
  samples: Array<Sample & { transferCount: number; maxSequence: number }>;
}

export interface SampleCreateInput {
  punto: Punto;
  tipo_muestra: TipoMuestra;
  n_simples: number | null;
  caudal_momentaneo: string | null;
  preservacion: string | null;
  params_solicitados: string[];
  norma_ref: string | null;
  laboratorio: string | null;
  acreditacion_ema: boolean;
}

export interface TransferInput {
  temperatura_recepcion: string | null;
  integridad_recipiente: boolean;
}

export function canWrite(role: SampleDiagnostic['diagnosticRole']): boolean {
  return role === 'coordinador' || role === 'equipo';
}

export function roleLabel(role: SampleDiagnostic['diagnosticRole']): string {
  if (role === 'coordinador') return 'Coordinación SRHDS';
  if (role === 'equipo') return 'Equipo técnico';
  if (role === 'empresa') return 'Empresa';
  if (role === 'organismo_operador') return 'Organismo operador';
  if (role === 'observador') return 'Observador';
  return 'Sin membresía';
}

export function progress(transfers: CustodyTransfer[]): number {
  return Math.min(3, transfers.length);
}

export function nextSequence(transfers: CustodyTransfer[]): 1 | 2 | 3 | null {
  const used = new Set(transfers.map((transfer) => transfer.secuencia));
  for (const sequence of [1, 2, 3] as const) {
    if (!used.has(sequence)) return sequence;
  }
  return null;
}

export function etapaForSequence(sequence: 1 | 2 | 3): Etapa {
  return ETAPAS[sequence - 1];
}

export function isComplete(transfers: CustodyTransfer[]): boolean {
  return (
    transfers.length === 3 &&
    [1, 2, 3].every((sequence) => transfers.some((transfer) => transfer.secuencia === sequence))
  );
}

export const LAB_CAPTURE_ESTADOS: SampleEstado[] = ['colectada', 'enviada', 'en_analisis'];
export const EMA_NORMAS = ['NOM-001', 'NOM-002', 'NOM-003'];

export function isDictaminated(sample: Pick<Sample, 'dictamen_manual' | 'estado'>): boolean {
  return sample.dictamen_manual !== null || sample.estado === 'resultados_recibidos';
}

export function requiresEmaWarning(sample: Pick<Sample, 'norma_ref' | 'acreditacion_ema'>): boolean {
  return Boolean(
    sample.norma_ref && EMA_NORMAS.includes(sample.norma_ref) && !sample.acreditacion_ema,
  );
}

export function canCaptureLab(
  sample: Pick<Sample, 'dictamen_manual' | 'estado'>,
  transfers: CustodyTransfer[],
  role: SampleDiagnostic['diagnosticRole'],
): boolean {
  return (
    canWrite(role) &&
    isComplete(transfers) &&
    !isDictaminated(sample) &&
    LAB_CAPTURE_ESTADOS.includes(sample.estado)
  );
}

export function validateLabResults(
  params: string[],
  results: Record<string, LabResultInput>,
): string | null {
  if (params.length === 0) return 'La muestra no tiene parámetros solicitados.';
  for (const code of params) {
    const row = results[code];
    if (!row) return `Falta el resultado de ${code}.`;
    if (row.valor.trim() === '' || !Number.isFinite(Number(row.valor))) {
      return `El valor de ${code} debe ser numérico.`;
    }
    if (row.unidad.trim() === '') return `La unidad de ${code} es obligatoria.`;
  }
  return null;
}

export function validateSampleInput(input: SampleCreateInput): string | null {
  if (!input.punto) return 'Selecciona el punto de muestreo.';
  if (!input.tipo_muestra) return 'Selecciona el tipo de muestra.';
  if (input.tipo_muestra === 'compuesta' && (!input.n_simples || input.n_simples < 1)) {
    return 'Una muestra compuesta requiere número de simples (> 0).';
  }
  if (input.params_solicitados.length === 0) return 'Selecciona al menos un parámetro solicitado.';
  if (input.caudal_momentaneo !== null && input.caudal_momentaneo.trim() !== '') {
    const value = Number(input.caudal_momentaneo);
    if (!Number.isFinite(value) || value < 0) return 'El caudal debe ser un número ≥ 0.';
  }
  return null;
}

export function validateTransferInput(sequence: 1 | 2 | 3, input: TransferInput): string | null {
  if (sequence === 3) {
    if (input.temperatura_recepcion === null || input.temperatura_recepcion.trim() === '') {
      return 'La temperatura de recepción es obligatoria.';
    }
    const value = Number(input.temperatura_recepcion);
    if (!Number.isFinite(value)) return 'La temperatura debe ser numérica.';
  }
  return null;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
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
