import { isSupabaseConfigured } from '../../lib/config';
import { supabase } from '../../lib/supabase';

export interface M13Cap01Row {
  municipio: string;
  sector: string;
  diagnosticos: number;
  reportados: number;
  dias_cierre_prom: number | null;
  ivoh_prom: number | null;
  brecha_prom: number | null;
}

export interface M13Dashboard {
  ok: boolean;
  k: number;
  generado_en: string;
  diagnosticos_totales: number;
  diagnosticos_reportados: number;
  cap01: M13Cap01Row[];
  cap02: {
    suprimido: boolean;
    caudal_evaluado_lps?: number;
    volumen_reuso_m3_anio?: number;
    brecha_bhe_pct?: number | null;
    ivoh_verde?: number;
    ivoh_amarillo?: number;
    ivoh_rojo?: number;
  };
  cap03: {
    suprimido: boolean;
    parametros_conformes?: number;
    parametros_no_conformes?: number;
    parametros_no_aplica?: number;
    tasa_conformidad_pct?: number | null;
    alternativas_r4_validadas?: number;
  };
  cap04: {
    suprimido?: boolean;
    quiz_aprobados?: number;
    insignias_ob3_emitidas?: number;
    constancias_nom151?: number;
    registros_auditables_sign?: number;
  };
}

export class M13ApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'M13ApiError';
  }
}

export async function fetchM13Dashboard(minK = 3): Promise<M13Dashboard> {
  if (!isSupabaseConfigured || !supabase) {
    throw new M13ApiError('La configuración de Supabase está incompleta.');
  }
  const { data, error } = await supabase.rpc('fn_m13_dashboard', { p_min_k: minK });
  if (error) throw new M13ApiError(error.message);
  const payload = data as M13Dashboard | null;
  if (!payload || payload.ok !== true) {
    throw new M13ApiError('El tablero institucional no está disponible para tu rol.');
  }
  return payload;
}

function csvCell(value: string): string {
  const text = String(value);
  const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${guarded.replace(/"/g, '""')}"`;
}

export function dashboardAsCsv(dashboard: M13Dashboard): string {
  const lines = [
    ['cap', 'municipio', 'sector', 'indicador', 'valor'].map(csvCell).join(','),
  ];
  for (const row of dashboard.cap01) {
    lines.push(['CAP-01', row.municipio, row.sector, 'diagnosticos', String(row.diagnosticos)].map(csvCell).join(','));
    lines.push(['CAP-01', row.municipio, row.sector, 'reportados', String(row.reportados)].map(csvCell).join(','));
  }
  const cap02 = dashboard.cap02;
  if (!cap02.suprimido) {
    for (const [key, value] of Object.entries(cap02)) {
      if (key === 'suprimido' || value === undefined) continue;
      lines.push(['CAP-02', '', '', key, String(value)].map(csvCell).join(','));
    }
  }
  const cap03 = dashboard.cap03;
  if (!cap03.suprimido) {
    for (const [key, value] of Object.entries(cap03)) {
      if (key === 'suprimido' || value === undefined) continue;
      lines.push(['CAP-03', '', '', key, String(value)].map(csvCell).join(','));
    }
  }
  const cap04 = dashboard.cap04;
  if (!cap04.suprimido) {
    for (const [key, value] of Object.entries(cap04)) {
      if (key === 'suprimido' || value === undefined) continue;
      lines.push(['CAP-04', '', '', key, String(value)].map(csvCell).join(','));
    }
  }
  return lines.join('\n');
}
