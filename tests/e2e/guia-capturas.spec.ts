import { test, type Page, type Route } from '@playwright/test';
import { AUTH_STORAGE_KEY, DIAGNOSTIC_ID, ORG_ID, sessionFor } from './support/session';

/**
 * Genera capturas sintéticas para la Guía del Usuario (F3-04 documental).
 * Sólo usa el Supabase ficticio `test.invalid` con respuestas mock; nunca toca
 * `zucalshlfcxejpukshxl` ni escribe datos remotos.
 */

const COMPANY_ID = 'b1000000-0000-4000-8000-000000000001';
const DOC_ID = 'd9000000-0000-4000-8000-000000000001';
const OUT = 'docs/guia_usuario/capturas';

const CLAIMS = {
  sub: 'a1000000-0000-4000-8000-000000000001',
  email: 'coordinacion@sintetico.invalid',
  organization_id: ORG_ID,
  tenant_id: ORG_ID,
  global_role: 'coordinador_srhds',
};

const DIAG = {
  id: DIAGNOSTIC_ID,
  organization_id: ORG_ID,
  folio: 'MDOHI-2026-001',
  company_id: COMPANY_ID,
  tipo: 'inicial',
  fecha_inicio: '2026-01-01',
  fecha_fin: '2026-02-12',
  fase_actual: 6,
  estado: 'activo',
  ivoh_actual: 7.4,
  brecha_pct: 8.2,
  avance_pct: 72,
  proximo_hito: 'R1 · 2026-12-10',
  semaforo_atraso: 'amarillo',
  semaforo_estado: 'riesgo_atraso',
  cat_estado: 'validado_r2',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  companies: { razon_social: 'Empresa Demostración, S.A. de C.V.' },
};

const COMPANY = {
  id: COMPANY_ID,
  organization_id: ORG_ID,
  razon_social: 'Empresa Demostración, S.A. de C.V.',
  nombre_planta: 'Planta Norte',
  giro: 'maquiladora',
  municipio: 'Victoria',
  organismo_operador: 'COMAPA',
  empleados: 240,
  created_at: '2026-01-01T00:00:00Z',
};

const MATRIX = Array.from({ length: 10 }, (_, i) => ({
  orden: i + 1,
  nombre: [
    'Documentación básica', 'CAT', 'IIH', 'Cadena de custodia', 'BHE',
    'Laboratorio', 'Bitácoras', 'IVOH', 'Cartera de alternativas', 'Registro fotográfico',
  ][i],
  verificado_en: i < 7 ? 'R1..V2' : 'R4/R5',
  ok: i < 9,
  reporte_emitible: i < 9,
}));

function objectOrArray(route: Route, data: unknown[]) {
  const accept = route.request().headers()['accept'] ?? '';
  const body = accept.includes('pgrst.object') ? (data[0] ?? null) : data;
  return route.fulfill({
    status: 200,
    contentType: 'application/json',
    headers: { 'content-range': `0-${Math.max(0, data.length - 1)}/${data.length}` },
    body: JSON.stringify(body),
  });
}

async function mockInstitutional(page: Page) {
  await page.route('**test.invalid/**', (route) => route.abort());
  await page.route('**/auth/v1/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  );
  await page.route('**/rest/v1/**', (route) => {
    const url = route.request().url();
    if (route.request().method() === 'HEAD') {
      return route.fulfill({ status: 200, headers: { 'content-range': '0-0/0' }, body: '' });
    }
    if (url.includes('/rpc/fn_completeness')) return objectOrArray(route, MATRIX);
    if (url.includes('/rpc/fn_m13_dashboard')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true, k: 3, generado_en: '2026-12-05T18:00:00Z',
          diagnosticos_totales: 12, diagnosticos_reportados: 9,
          cap01: [
            { municipio: 'Victoria', sector: 'maquiladora', diagnosticos: 5, reportados: 4, dias_cierre_prom: 38, ivoh_prom: 6.8, brecha_prom: 18 },
            { municipio: 'Reynosa', sector: 'manufacturera', diagnosticos: 4, reportados: 3, dias_cierre_prom: 42, ivoh_prom: 7.2, brecha_prom: 14 },
          ],
          cap02: { suprimido: false, caudal_evaluado_lps: 48.5, volumen_reuso_m3_anio: 12500, brecha_bhe_pct: 16, ivoh_verde: 4, ivoh_amarillo: 3, ivoh_rojo: 1 },
          cap03: { suprimido: false, parametros_conformes: 34, parametros_no_conformes: 4, parametros_no_aplica: 2, tasa_conformidad_pct: 89.5, alternativas_r4_validadas: 7 },
          cap04: { suprimido: false, quiz_aprobados: 8, insignias_ob3_emitidas: 5, constancias_nom151: 3, registros_auditables_sign: 9 },
        }),
      });
    }
    if (url.includes('/rpc/fn_avance_plan')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '66.7' });
    }
    if (url.includes('/rpc/')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    }
    if (url.includes('/rest/v1/profiles')) {
      return objectOrArray(route, [{ user_id: CLAIMS.sub, full_name: 'Coordinación SRHDS', email: CLAIMS.email, global_role: 'coordinador_srhds', organization_id: ORG_ID }]);
    }
    if (url.includes('/rest/v1/organizations')) {
      return objectOrArray(route, [{ id: ORG_ID, nombre: 'SDFI – SRHDS', org_type: 'srhds' }]);
    }
    if (url.includes('/rest/v1/project_members')) {
      return objectOrArray(route, [{ diagnostic_id: DIAGNOSTIC_ID, user_id: CLAIMS.sub, organization_id: ORG_ID, role: 'coordinador' }]);
    }
    if (url.includes('/rest/v1/companies')) return objectOrArray(route, [COMPANY]);
    if (url.includes('/rest/v1/v_diagnostic_atraso')) return objectOrArray(route, [DIAG]);
    if (url.includes('/rest/v1/diagnostics')) return objectOrArray(route, [DIAG]);
    if (url.includes('/rest/v1/document_checklist_items')) {
      return objectOrArray(route, []);
    }
    if (url.includes('/rest/v1/report_emissions')) {
      return objectOrArray(route, [{ id: 'ee000000-0000-4000-8000-000000000001', revision: 1, folio: 'MDOHI-2026-001-R1', document_id: DOC_ID, emitido_en: '2026-12-05T18:00:00Z', matriz: MATRIX }]);
    }
    if (url.includes('/rest/v1/signatures')) return objectOrArray(route, []);
    if (url.includes('/rest/v1/v_action_plan_gantt')) {
      return objectOrArray(route, [
        { id: 'aa000000-0000-4000-8000-000000000001', accion: 'Instalar medidores de caudal', responsable: 'Empresa', estado: 'completada', orden: 1, hito: 'R1', dependencia_tipo: 'FS', depende_de: null, linea_base_inicio: '2026-01-01', linea_base_fin: '2026-01-10', fecha_inicio_actual: '2026-01-01', fecha_fin_actual: '2026-01-10', fecha_reprogramada: null },
        { id: 'aa000000-0000-4000-8000-000000000002', accion: 'Capacitar al equipo operativo', responsable: 'SRHDS', estado: 'en_curso', orden: 2, hito: 'R2', dependencia_tipo: 'SS', depende_de: 'aa000000-0000-4000-8000-000000000001', linea_base_inicio: '2026-01-08', linea_base_fin: '2026-01-20', fecha_inicio_actual: '2026-01-10', fecha_fin_actual: '2026-01-22', fecha_reprogramada: '2026-01-10' },
      ]);
    }
    return objectOrArray(route, []);
  });
}

const SHOTS: Array<{ path: string; file: string; selector?: string }> = [
  { path: '/', file: '01-dashboard.png', selector: 'nav' },
  { path: '/empresas/nueva', file: '02-empresa-form.png', selector: 'form' },
  { path: '/diagnosticos', file: '03-diagnosticos.png', selector: 'main' },
  { path: `/diagnosticos/${DIAGNOSTIC_ID}`, file: '04-diagnostico-detalle.png', selector: 'main' },
  { path: '/checklist', file: '05-checklist.png', selector: 'main' },
  { path: '/cat', file: '06-cat.png', selector: 'main' },
  { path: '/iih', file: '07-iih.png', selector: 'main' },
  { path: '/bhe', file: '08-bhe.png', selector: 'main' },
  { path: '/ivoh', file: '09-ivoh.png', selector: 'main' },
  { path: '/bitacora', file: '10-bitacora.png', selector: 'main' },
  { path: '/muestras', file: '11-muestras.png', selector: 'main' },
  { path: `/reporte/${DIAGNOSTIC_ID}`, file: '12-reporte.png', selector: 'main' },
  { path: `/plan/${DIAGNOSTIC_ID}`, file: '13-plan.png', selector: 'main' },
  { path: '/aula', file: '14-aula.png', selector: 'main' },
  { path: '/informes', file: '15-indicadores.png', selector: 'main' },
];

test.describe('Guía del Usuario — capturas sintéticas', () => {
  test('login', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/login');
    await page.waitForTimeout(1200);
    await page.evaluate(() => { document.documentElement.style.zoom = '1.5'; });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/zoom-00-login.png`, fullPage: false });
  });

  for (const shot of SHOTS) {
    test(`captura ${shot.file}`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await mockInstitutional(page);
      await page.addInitScript(
        ({ key, value }) => window.localStorage.setItem(key, value),
        { key: AUTH_STORAGE_KEY, value: JSON.stringify(sessionFor(CLAIMS)) },
      );
      await page.goto(shot.path);
      await page.waitForTimeout(1400);
      await page.evaluate(() => { document.documentElement.style.zoom = '1.5'; });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${OUT}/zoom-${shot.file}`, fullPage: false });
    });
  }
});
