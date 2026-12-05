import { test, expect, type Page, type Route } from '@playwright/test';
import { AUTH_STORAGE_KEY, ORG_ID, sessionFor } from './support/session';

const DIAG = 'd5000000-0000-4000-8000-000000000001';
const CLAIMS = {
  sub: 'c5000000-0000-4000-8000-000000000001',
  email: 'coord@example.invalid',
  organization_id: ORG_ID,
  tenant_id: ORG_ID,
  global_role: 'coordinador_srhds',
};

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'authorization,apikey,content-type,prefer,accept',
};

function json(route: Route, status: number, body: unknown) {
  return route.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });
}

const ITEMS = [
  {
    id: 'a1000000-0000-4000-8000-000000000001',
    accion: 'Instalar medidores',
    responsable: 'Empresa',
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
  },
  {
    id: 'a1000000-0000-4000-8000-000000000002',
    accion: 'Capacitar operadores',
    responsable: 'SRHDS',
    estado: 'pendiente',
    orden: 2,
    hito: 'R2',
    dependencia_tipo: 'SS',
    depende_de: 'a1000000-0000-4000-8000-000000000001',
    linea_base_inicio: '2026-01-08',
    linea_base_fin: '2026-01-18',
    fecha_inicio_actual: '2026-01-08',
    fecha_fin_actual: '2026-01-18',
    fecha_reprogramada: null,
  },
];

async function seedSession(page: Page) {
  await page.addInitScript(
    ({ key, value }) => window.localStorage.setItem(key, value),
    { key: AUTH_STORAGE_KEY, value: JSON.stringify(sessionFor(CLAIMS)) },
  );
}

async function mockPlan(page: Page) {
  await page.route('**test.invalid/**', (route) =>
    route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: CORS }) : route.fallback(),
  );
  await page.route('**/auth/v1/**', (route) => json(route, 200, {}));
  await page.route('**/rest/v1/profiles**', (route) => json(route, 200, { user_id: CLAIMS.sub, full_name: 'Coord' }));
  await page.route('**/rest/v1/project_members**', (route) => json(route, 200, { role: 'coordinador', diagnostic_id: DIAG }));
  await page.route('**/rest/v1/v_diagnostic_atraso**', (route) => json(route, 200, [{
    id: DIAG,
    folio: 'MDOHI-2026-001',
    company_id: 'b5000000-0000-4000-8000-000000000001',
    fase_actual: 2,
    estado: 'activo',
    proximo_hito: 'R1 · 2026-12-10',
    semaforo_atraso: 'amarillo',
    semaforo_estado: 'riesgo_atraso',
  }]));
  await page.route('**/rest/v1/v_action_plan_gantt**', (route) => json(route, 200, ITEMS));
  await page.route('**/rest/v1/rpc/fn_avance_plan**', (route) => json(route, 200, 50));
}

test.describe('M9 — Plan de Acción Gantt (F2-05)', () => {
  test('Gantt, tabla accesible, dependencias y exportación CSV', async ({ page }) => {
    await mockPlan(page);
    await seedSession(page);
    await page.goto('/plan');
    await expect(page.getByTestId('plan-list-page')).toBeVisible();
    await page.getByTestId('plan-open').click();

    await expect(page.getByTestId('plan-detail-page')).toBeVisible();
    await expect(page.getByTestId('plan-gantt')).toBeVisible();
    await expect(page.getByTestId('gantt-row-a1000000-0000-4000-8000-000000000001')).toBeVisible();
    await expect(page.getByTestId('plan-table-a1000000-0000-4000-8000-000000000002')).toContainText('SS ← Instalar medidores');
    await expect(page.getByTestId('plan-reprogram-link')).toHaveAttribute('href', `/diagnosticos/${DIAG}`);

    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('plan-export-csv').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('plan-');
  });

  test('offline: exportación deshabilitada sin cola', async ({ page }) => {
    await mockPlan(page);
    await seedSession(page);
    await page.goto(`/plan/${DIAG}`);
    await expect(page.getByTestId('plan-detail-page')).toBeVisible();
    await page.context().setOffline(true);
    await expect(page.getByTestId('plan-offline')).toBeVisible();
    await expect(page.getByTestId('plan-export-csv')).toBeDisabled();
    await expect(page.getByTestId('plan-export-json')).toBeDisabled();
  });
});
