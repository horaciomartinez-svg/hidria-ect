import { test, expect, type Page, type Route } from '@playwright/test';
import { AUTH_STORAGE_KEY, ORG_ID, sessionFor } from './support/session';

/**
 * HIDRIA — E2E UI-level de F1-17 Realtime (task-244).
 *
 * No se mockea WebSocket (decisión ADR-021): se verifica la UI de notificaciones,
 * el estado offline y que las vistas siguen funcionando aunque Realtime no conecte.
 * La verificación RT-01/02 real se hace por script de staging.
 */

const CLAIMS_EQUIPO = {
  sub: 'a1000000-0000-4000-8000-000000000002',
  email: 'e2e.equipo@example.invalid',
  organization_id: ORG_ID,
  tenant_id: ORG_ID,
  global_role: 'equipo',
};

const NOTIFICATIONS = [
  {
    id: 2,
    kind: 'hito',
    payload: { title: 'Fase 4 iniciada', body: 'El diagnóstico avanzó a fase 4.' },
    read_at: null,
    created_at: '2026-11-29T12:00:00Z',
  },
  {
    id: 1,
    kind: 'validacion',
    payload: { title: 'BHE validado R3', body: 'El balance hídrico fue validado.' },
    read_at: null,
    created_at: '2026-11-29T11:00:00Z',
  },
];

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'authorization,apikey,content-type,prefer',
  'access-control-expose-headers': 'content-range',
};

function json(route: Route, body: unknown) {
  return route.fulfill({
    status: 200,
    contentType: 'application/json',
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  });
}

async function seedSession(page: Page) {
  await page.addInitScript(
    ({ key, value }) => {
      window.localStorage.setItem(key, value);
    },
    { key: AUTH_STORAGE_KEY, value: JSON.stringify(sessionFor(CLAIMS_EQUIPO)) },
  );
}

async function mockBase(page: Page) {
  await page.route('**test.invalid/**', (route) => route.abort());
  await page.route('**/auth/v1/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', headers: CORS_HEADERS, body: '{}' }),
  );
  await page.route('**/rest/v1/profiles**', (route) =>
    json(route, { user_id: CLAIMS_EQUIPO.sub, full_name: 'Equipo E2E' }),
  );
  await page.route('**/rest/v1/organizations**', (route) => json(route, [{ id: ORG_ID, name: 'SRHDS' }]));
  await page.route('**/rest/v1/project_members**', (route) => json(route, []));
  await page.route('**/rest/v1/diagnostics**', (route) => json(route, []));
  await page.route('**/rest/v1/notifications**', (route) => {
    const method = route.request().method();
    if (method === 'HEAD') {
      return route.fulfill({
        status: 200,
        headers: { ...CORS_HEADERS, 'content-range': '0-1/2' },
        body: '',
      });
    }
    if (method === 'GET') {
      const prefer = route.request().headers()['prefer'] ?? '';
      if (prefer.includes('count=exact')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: { ...CORS_HEADERS, 'content-range': '0-1/2' },
          body: '[]',
        });
      }
      return json(route, NOTIFICATIONS);
    }
    return json(route, []);
  });
}

test.describe('F1-17 — Realtime UI', () => {
  test('indicador de notificaciones: contador y lista del titular', async ({ page }) => {
    await mockBase(page);
    await seedSession(page);
    await page.goto('/');

    await expect(page.getByTestId('notifications')).toBeVisible();
    await expect(page.getByTestId('notifications-unread')).toHaveText('2');
    await page.getByTestId('notifications-summary').click();
    await expect(page.getByTestId('notifications-panel')).toBeVisible();
    await expect(page.getByTestId('notification-2')).toContainText('Fase 4 iniciada');
    await expect(page.getByTestId('notification-1')).toContainText('BHE validado R3');
    await expect(page.getByTestId('notification-2')).toContainText('Hito');
  });

  test('offline: shell y notificaciones no rompen; sin suscripción real', async ({ page }) => {
    await mockBase(page);
    await seedSession(page);
    await page.goto('/');
    await expect(page.getByTestId('notifications')).toBeVisible();

    await page.context().setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));

    await expect(page.locator('[data-offline-banner="true"]')).toBeVisible();
    await expect(page.getByTestId('notifications')).toBeVisible();
    await page.context().setOffline(false);
  });
});
