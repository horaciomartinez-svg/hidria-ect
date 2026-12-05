import { test, expect, type Page, type Route } from '@playwright/test';
import { AUTH_STORAGE_KEY, ORG_ID, sessionFor } from './support/session';

const DIAG = 'd5000000-0000-4000-8000-000000000001';
const COORD = {
  sub: 'c5000000-0000-4000-8000-000000000001',
  email: 'coord@example.invalid',
  organization_id: ORG_ID,
  tenant_id: ORG_ID,
  global_role: 'coordinador_srhds',
};
const EQUIPO = { ...COORD, sub: 'c5000000-0000-4000-8000-000000000002', global_role: 'equipo' };

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'authorization,apikey,content-type,prefer,accept,idempotency-key',
};

function json(route: Route, status: number, body: unknown) {
  return route.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });
}

function diagnostic(overrides: Record<string, unknown> = {}) {
  return {
    id: DIAG,
    folio: 'MDOHI-2026-001',
    company_id: 'b5000000-0000-4000-8000-000000000001',
    fase_actual: 2,
    estado: 'activo',
    proximo_hito: 'R1 · 2026-12-10',
    semaforo_atraso: 'verde',
    semaforo_estado: 'riesgo_atraso',
    ...overrides,
  };
}

async function seedSession(page: Page, claims: Record<string, unknown>) {
  await page.addInitScript(
    ({ key, value }) => window.localStorage.setItem(key, value),
    { key: AUTH_STORAGE_KEY, value: JSON.stringify(sessionFor(claims)) },
  );
}

async function mockDiagnostics(page: Page, options: { role?: string; history?: Array<Record<string, unknown>> } = {}) {
  const history = options.history ?? [];
  await page.route('**test.invalid/**', (route) =>
    route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: CORS }) : route.fallback(),
  );
  await page.route('**/auth/v1/**', (route) => json(route, 200, {}));
  await page.route('**/rest/v1/profiles**', (route) => json(route, 200, { user_id: COORD.sub, full_name: 'Coord' }));
  await page.route('**/rest/v1/project_members**', (route) =>
    json(route, 200, { role: options.role ?? 'coordinador', diagnostic_id: DIAG }),
  );
  await page.route('**/rest/v1/v_diagnostic_atraso**', (route) => {
    const url = route.request().url();
    if (url.includes(`id=eq.${DIAG}`)) return json(route, 200, diagnostic());
    return json(route, 200, [diagnostic()]);
  });
  await page.route('**/rest/v1/milestone_reprogramming**', (route) => json(route, 200, history));
  await page.route('**/functions/v1/ef-12-reprogram-milestone/**', (route) =>
    json(route, 200, {
      hito: 'R1',
      fecha_nueva: '2026-12-20',
      semaforo_atraso: 'amarillo',
      semaforo_estado: 'en_tiempo',
      reprogramaciones: 1,
    }),
  );
}

test.describe('M2 — Diagnósticos y semáforo (F2-04)', () => {
  test('lista muestra semáforo calculado y enlace al plan', async ({ page }) => {
    await mockDiagnostics(page);
    await seedSession(page, COORD);
    await page.goto('/diagnosticos');
    await expect(page.getByTestId('diagnosticos-page')).toBeVisible();
    await expect(page.getByTestId('semaforo-badge')).toHaveText('Riesgo de atraso');
    await page.getByTestId('diagnostico-open').click();
    await expect(page.getByTestId('diagnostico-detail-page')).toBeVisible();
    await expect(page.getByTestId('reprogram-form')).toBeVisible();
  });

  test('reprograma hito con justificación y muestra historial/aviso', async ({ page }) => {
    await mockDiagnostics(page);
    await seedSession(page, COORD);
    await page.goto(`/diagnosticos/${DIAG}`);
    await page.getByTestId('reprogram-nueva').fill('2026-12-20');
    await page.getByTestId('reprogram-justificacion').fill('Reprogramación por causa de la empresa con justificación suficiente.');
    await page.getByTestId('reprogram-submit').click();
    await expect(page.getByTestId('reprogram-notice')).toContainText('R1 reprogramado');
    await expect(page.getByTestId('reprogram-notice')).toContainText('en_tiempo');
  });

  test('equipo: sin formulario de reprogramación', async ({ page }) => {
    await mockDiagnostics(page, { role: 'equipo' });
    await seedSession(page, EQUIPO);
    await page.goto(`/diagnosticos/${DIAG}`);
    await expect(page.getByTestId('reprogram-readonly')).toBeVisible();
    await expect(page.getByTestId('reprogram-form')).toHaveCount(0);
  });

  test('offline: reprogramación deshabilitada y sin cola', async ({ page }) => {
    await mockDiagnostics(page);
    await seedSession(page, COORD);
    await page.goto(`/diagnosticos/${DIAG}`);
    await page.context().setOffline(true);
    await expect(page.getByTestId('reprogram-offline')).toBeVisible();
    await expect(page.getByTestId('reprogram-submit')).toBeDisabled();
  });
});
