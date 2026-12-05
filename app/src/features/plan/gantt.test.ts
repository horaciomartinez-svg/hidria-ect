import { describe, expect, it } from 'vitest';
import { buildGantt, planAsCsv, type GanttItem } from './gantt';

const ITEM: GanttItem = {
  id: 'i1',
  accion: 'Acción 1',
  responsable: 'Equipo',
  estado: 'en_curso',
  orden: 1,
  hito: 'R1',
  dependencia_tipo: 'FS',
  depende_de: null,
  linea_base_inicio: '2026-01-01',
  linea_base_fin: '2026-01-10',
  fecha_inicio_actual: '2026-01-05',
  fecha_fin_actual: '2026-01-14',
  fecha_reprogramada: '2026-01-05',
};

describe('buildGantt', () => {
  it('calcula timeline, posiciones base/actual y reprogramación', () => {
    const chart = buildGantt([
      ITEM,
      { ...ITEM, id: 'i2', accion: 'Acción 2', orden: 2, depende_de: 'i1' },
    ]);
    expect(chart.start).toBe('2026-01-01');
    expect(chart.end).toBe('2026-01-14');
    expect(chart.days).toBe(14);
    expect(chart.rows[0].baseLeft).toBe(0);
    expect(chart.rows[0].currentLeft).toBeGreaterThan(0);
    expect(chart.rows[0].reprogrammed).toBe(true);
    expect(chart.rows[1].dependsOn).toBe('i1');
    expect(chart.rows[1].dependency).toBe('FS');
  });

  it('vacío ⇒ chart vacío y CSV con encabezado', () => {
    expect(buildGantt([]).rows).toEqual([]);
    expect(planAsCsv([])).toContain('accion,responsable,hito');
    expect(planAsCsv([ITEM])).toContain('"Acción 1"');
    const unsafe = planAsCsv([{ ...ITEM, accion: '=SUM(A1)', responsable: '+cmd' }]);
    expect(unsafe).toContain('"\'=SUM(A1)"');
    const guarded = planAsCsv([{ ...ITEM, accion: '=SUM(A1)', responsable: '+cmd' }]);
    expect(guarded).toBeTruthy();
  });
});
