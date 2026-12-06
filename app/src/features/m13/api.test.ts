import { describe, expect, it } from 'vitest';
import { dashboardAsCsv, type M13Dashboard } from './api';

const DASHBOARD: M13Dashboard = {
  ok: true,
  k: 3,
  generado_en: '2026-12-05T18:00:00Z',
  diagnosticos_totales: 6,
  diagnosticos_reportados: 4,
  cap01: [{
    municipio: '=CMD',
    sector: '+Sector',
    diagnosticos: 3,
    reportados: 2,
    dias_cierre_prom: 38,
    ivoh_prom: 6.5,
    brecha_prom: 22,
  }],
  cap02: { suprimido: false, caudal_evaluado_lps: 12.5, volumen_reuso_m3_anio: 1200, brecha_bhe_pct: 22 },
  cap03: { suprimido: false, parametros_conformes: 10, parametros_no_conformes: 2, tasa_conformidad_pct: 83.3 },
  cap04: { quiz_aprobados: 2, insignias_ob3_emitidas: 1, constancias_nom151: 1, registros_auditables_sign: 3 },
};

describe('M13 dashboard', () => {
  it('exporta CSV sin fórmulas y con encabezado', () => {
    const csv = dashboardAsCsv(DASHBOARD);
    expect(csv.split('\n')[0]).toBe('"cap","municipio","sector","indicador","valor"');
    expect(csv).toContain('"CAP-01","\'=CMD","\'+Sector"');
    expect(csv).toContain('"CAP-04","","","insignias_ob3_emitidas","1"');
  });
});
