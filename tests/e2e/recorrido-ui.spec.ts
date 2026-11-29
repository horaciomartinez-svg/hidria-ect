import { test, expect, type Page } from '@playwright/test';
import { AUTH_STORAGE_KEY, CLAIMS_EQUIPO, sessionFor } from './support/session';

/**
 * P2-02 — recorrido E2E de la UI de módulos (M1, M3–M11).
 *
 * Sin Supabase real: las llamadas REST se abortan y cada vista debe mostrar un estado
 * explícito (offline/error/empty) sin romper el shell ni la navegación. Complementa las
 * suites por módulo y el smoke de shell; no sustituye los flujos con datos reales.
 */

const MODULES = [
  { path: '/empresas', selector: '[data-empresa-state]' },
  { path: '/checklist', selector: '[data-checklist-state]' },
  { path: '/cat', selector: '[data-cat-state]' },
  { path: '/iih', selector: '[data-iih-state]' },
  { path: '/bhe', selector: '[data-bhe-state]' },
  { path: '/ivoh', selector: '[data-ivoh-state]' },
  { path: '/bitacora', selector: '[data-logbook-state]' },
  { path: '/muestras', selector: '[data-sample-state]' },
  { path: '/alternativas', selector: '[data-alternatives-state]' },
  { path: '/reporte', selector: '[data-report-state]' },
] as const;

async function seedSession(page: Page) {
  await page.addInitScript(
    ({ key, value }) => {
      window.localStorage.setItem(key, value);
    },
    { key: AUTH_STORAGE_KEY, value: JSON.stringify(sessionFor(CLAIMS_EQUIPO)) },
  );
}

test.describe('P2-02 — recorrido UI de módulos', () => {
  test.beforeEach(async ({ page }) => {
    // El proyecto Supabase es ficticio: respuestas vacías deterministas (sin red real).
    await page.route('**test.invalid/**', (route) => route.abort());
    await page.route('**/auth/v1/**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
    );
    await page.route('**/rest/v1/**', (route) => {
      if (route.request().method() === 'HEAD') {
        return route.fulfill({
          status: 200,
          headers: { 'content-range': '0-0/0' },
          body: '',
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'content-range': '0-0/0' },
        body: '[]',
      });
    });
    await seedSession(page);
  });

  test('shell y diez módulos montan su estado sin red', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('navigation', { name: 'Módulos de la plataforma' }))
      .toBeVisible();

    for (const module of MODULES) {
      await page.goto(module.path);
      await expect(page.locator(module.selector).first()).toBeVisible();
      // El shell y la navegación siguen presentes en cada módulo.
      await expect(page.getByRole('navigation', { name: 'Módulos de la plataforma' }))
        .toBeVisible();
    }
  });


});
