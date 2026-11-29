/**
 * M9 mínimo — cartera de alternativas y validación R4 (F1-15a), ADR-020.
 *
 * CRUD por PostgREST bajo RLS (coord/equipo en borrador); la validación R4 es una RPC
 * authenticated sólo para coordinador. La UI no escribe `validado_*` ni calcula p9/gates.
 */

export const JERARQUIAS = [1, 2, 3, 4, 5] as const;
export type Jerarquia = (typeof JERARQUIAS)[number];
export const JERARQUIA_LABEL: Record<Jerarquia, string> = {
  1: 'Reducir',
  2: 'Reutilizar',
  3: 'Reciclar',
  4: 'Recuperar',
  5: 'Repensar',
};

export const FACTORES = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6'] as const;
export type Factor = (typeof FACTORES)[number];

export const PRIORIDADES = ['alta', 'media', 'baja'] as const;
export type Prioridad = (typeof PRIORIDADES)[number];
export const PRIORIDAD_LABEL: Record<Prioridad, string> = {
  alta: 'Alta',
  media: 'Media',
  baja: 'Baja',
};

export interface Alternative {
  id: string;
  diagnostic_id: string;
  jerarquia: Jerarquia;
  descripcion: string;
  factores_mejora: string[];
  ahorro_m3_anio: string | null;
  ahorro_financiero: string | null;
  capex: string | null;
  opex: string | null;
  retorno_simple: string | null;
  prioridad: Prioridad;
  verificado_v3: boolean;
  validado_r4: boolean;
  validado_por: string | null;
  validado_en: string | null;
  created_at: string;
}

export interface AlternativeInput {
  jerarquia: Jerarquia;
  descripcion: string;
  factores_mejora: Factor[];
  ahorro_m3_anio: string | null;
  ahorro_financiero: string | null;
  capex: string | null;
  opex: string | null;
  retorno_simple: string | null;
  prioridad: Prioridad;
  verificado_v3: boolean;
}

export interface AlternativeDiagnostic {
  id: string;
  folio: string | null;
  company_name: string | null;
  fase_actual: number;
  estado: string;
  diagnosticRole: 'coordinador' | 'equipo' | 'empresa' | 'organismo_operador' | 'observador' | null;
}

export interface GateInfo {
  bheEstado: string | null;
  fichaR4: { id: string; folio: string; estado: string } | null;
}

export interface AlternativesContext {
  diagnostic: AlternativeDiagnostic;
  alternatives: Alternative[];
  gates: GateInfo;
}

export function canEdit(
  role: AlternativeDiagnostic['diagnosticRole'],
  alternatives: Alternative[],
): boolean {
  return (
    (role === 'coordinador' || role === 'equipo') &&
    !alternatives.some((alternative) => alternative.validado_r4)
  );
}

export function canValidate(role: AlternativeDiagnostic['diagnosticRole']): boolean {
  return role === 'coordinador';
}

export function isPortfolioValidated(alternatives: Alternative[]): boolean {
  return alternatives.length > 0 && alternatives.every((alternative) => alternative.validado_r4);
}

export function allVerified(alternatives: Alternative[]): boolean {
  return alternatives.length > 0 && alternatives.every((alternative) => alternative.verificado_v3);
}

export function roleLabel(role: AlternativeDiagnostic['diagnosticRole']): string {
  if (role === 'coordinador') return 'Coordinación SRHDS';
  if (role === 'equipo') return 'Equipo técnico';
  if (role === 'empresa') return 'Empresa';
  if (role === 'organismo_operador') return 'Organismo operador';
  if (role === 'observador') return 'Observador';
  return 'Sin membresía';
}

export function emptyAlternative(): AlternativeInput {
  return {
    jerarquia: 1,
    descripcion: '',
    factores_mejora: [],
    ahorro_m3_anio: null,
    ahorro_financiero: null,
    capex: null,
    opex: null,
    retorno_simple: null,
    prioridad: 'media',
    verificado_v3: false,
  };
}

export function alternativeToInput(row: Alternative): AlternativeInput {
  return {
    jerarquia: row.jerarquia,
    descripcion: row.descripcion,
    factores_mejora: (row.factores_mejora ?? []).filter((factor): factor is Factor =>
      (FACTORES as readonly string[]).includes(factor),
    ),
    ahorro_m3_anio: row.ahorro_m3_anio,
    ahorro_financiero: row.ahorro_financiero,
    capex: row.capex,
    opex: row.opex,
    retorno_simple: row.retorno_simple,
    prioridad: row.prioridad,
    verificado_v3: row.verificado_v3,
  };
}

function numericOrNull(value: string | null, label: string): string | null {
  if (value === null || value.trim() === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return `__ERROR__${label}`;
  return null;
}

export function validateAlternative(input: AlternativeInput): string | null {
  if (!input.descripcion.trim()) return 'La descripción es obligatoria.';
  if (input.factores_mejora.length === 0) return 'Selecciona al menos un factor de mejora (F1–F6).';
  if (!input.verificado_v3) return 'Debes marcar la alternativa como verificada V3.';
  for (const [value, label] of [
    [input.ahorro_m3_anio, 'ahorro m³/año'],
    [input.ahorro_financiero, 'ahorro financiero'],
    [input.capex, 'CAPEX'],
    [input.opex, 'OPEX'],
    [input.retorno_simple, 'retorno simple'],
  ] as const) {
    const error = numericOrNull(value, label);
    if (error) return `El ${label} debe ser un número ≥ 0.`;
  }
  return null;
}

export function sanitizeText(value: unknown, maxLength = 1000): string {
  const raw = typeof value === 'string' ? value : String(value ?? '');
  return raw
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .slice(0, maxLength);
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
