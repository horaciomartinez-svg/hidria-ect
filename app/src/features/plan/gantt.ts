export interface GanttItem {
  id: string;
  accion: string;
  responsable: string;
  estado: 'pendiente' | 'en_curso' | 'completada' | 'cancelada';
  orden: number;
  hito: string | null;
  dependencia_tipo: 'FS' | 'SS';
  depende_de: string | null;
  linea_base_inicio: string;
  linea_base_fin: string;
  fecha_inicio_actual: string;
  fecha_fin_actual: string;
  fecha_reprogramada: string | null;
  prioridad?: 'alta' | 'media' | 'baja' | null;
  indicador?: string | null;
  meta?: string | null;
  responsable_rol?: string | null;
}

export interface GanttRow {
  id: string;
  accion: string;
  responsable: string;
  estado: GanttItem['estado'];
  hito: string | null;
  dependsOn: string | null;
  dependency: 'FS' | 'SS' | null;
  baseLeft: number;
  baseWidth: number;
  currentLeft: number;
  currentWidth: number;
  reprogrammed: boolean;
}

export interface GanttChart {
  start: string;
  end: string;
  days: number;
  rows: GanttRow[];
}

const DAY = 86_400_000;

function toDate(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

function daysBetween(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / DAY);
}

function pct(value: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, (value / total) * 100));
}

/** Motor puro del Gantt: línea base/actual, posiciones y dependencias. */
export function buildGantt(items: GanttItem[]): GanttChart {
  if (items.length === 0) {
    return { start: '', end: '', days: 0, rows: [] };
  }
  const dates = items.flatMap((item) => [
    toDate(item.linea_base_inicio),
    toDate(item.linea_base_fin),
    toDate(item.fecha_inicio_actual),
    toDate(item.fecha_fin_actual),
  ]);
  const start = new Date(Math.min(...dates.map((date) => date.getTime())));
  const end = new Date(Math.max(...dates.map((date) => date.getTime())));
  const total = Math.max(1, daysBetween(start, end) + 1);
  const rows = [...items]
    .sort((a, b) => a.orden - b.orden)
    .map((item) => {
      const baseStart = toDate(item.linea_base_inicio);
      const baseEnd = toDate(item.linea_base_fin);
      const currentStart = toDate(item.fecha_inicio_actual);
      const currentEnd = toDate(item.fecha_fin_actual);
      return {
        id: item.id,
        accion: item.accion,
        responsable: item.responsable,
        estado: item.estado,
        hito: item.hito,
        dependsOn: item.depende_de,
        dependency: item.depende_de ? item.dependencia_tipo : null,
        baseLeft: pct(daysBetween(start, baseStart), total),
        baseWidth: pct(daysBetween(baseStart, baseEnd) + 1, total),
        currentLeft: pct(daysBetween(start, currentStart), total),
        currentWidth: pct(daysBetween(currentStart, currentEnd) + 1, total),
        reprogrammed: item.fecha_reprogramada !== null,
      };
    });
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
    days: total,
    rows,
  };
}

/** Neutraliza inyección de fórmulas CSV (Excel/Sheets) en celdas de usuario. */
function csvCell(value: string): string {
  const text = String(value);
  const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${guarded.replace(/"/g, '""')}"`;
}

/** CSV/JSON exportable del plan (sin HTML ni datos de otros tenants). */
export function planAsCsv(items: GanttItem[]): string {
  const header = 'accion,responsable,hito,estado,inicio_base,fin_base,inicio_actual,fin_actual,dependencia';
  const rows = items.map((item) => [
    item.accion,
    item.responsable,
    item.hito ?? '',
    item.estado,
    item.linea_base_inicio,
    item.linea_base_fin,
    item.fecha_inicio_actual,
    item.fecha_fin_actual,
    item.depende_de ? `${item.dependencia_tipo}:${item.depende_de}` : '',
  ].map((value) => csvCell(String(value))).join(','));
  return [header, ...rows].join('\n');
}
