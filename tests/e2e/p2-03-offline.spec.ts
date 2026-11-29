import { test, expect, type Page } from '@playwright/test';
import { AUTH_STORAGE_KEY, CLAIMS_EQUIPO, sessionFor } from './support/session';

/**
 * P2-03 — UI offline-first: cola Dexie, estado de conexión y gates no encolables.
 * La lógica de cola/LWW se cubre con Vitest; aquí se valida la superficie de UI.
 */

async function seedSession(page: Page) {
  await page.addInitScript(
    ({ key, value }) => {
      window.localStorage.setItem(key, value);
    },
    { key: AUTH_STORAGE_KEY, value: JSON.stringify(sessionFor(CLAIMS_EQUIPO)) },
  );
}

test.beforeEach(async ({ page }) => {
  await page.route('**test.invalid/**', (route) => route.abort());
  await page.route('**/auth/v1/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
  await page.route('**/rest/v1/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'content-range': '0-0/0' },
      body: '[]',
    }),
  );
  await seedSession(page);
});

test.describe('P2-03 — offline-first', () => {
  test('sin conexión: cola/estado visibles, sync deshabilitado y gates bloqueados', async ({
    page,
  }) => {
    await page.goto('/sincronizacion');
    await expect(page.getByRole('heading', { name: 'Estado de sincronización' }))
      .toBeVisible();
    await expect(page.getByTestId('offline-lww-status')).toHaveText(
      'LWW por campo activo',
    );
    await expect(page.getByTestId('offline-queue-count')).toContainText(
      'Sin operaciones pendientes',
    );
    const sync = page.getByTestId('offline-sync-now');
    await expect(sync).toBeDisabled();

    await page.context().setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await expect(page.getByText('Sin conexión').first()).toBeVisible();
    await expect(sync).toBeDisabled();
    // Los gates no encolables siguen enumerados en la UI offline.
    await expect(page.getByText('EF-01 diagnostics/advance-phase')).toBeVisible();
    await expect(page.getByText('EF-07 diagnostics/emit-report')).toBeVisible();
    await expect(page.getByText('EF-10 samples/dictamen')).toBeVisible();
    await page.context().setOffline(false);
  });
});
