import { test, expect, type Page } from '@playwright/test';
import { AUTH_STORAGE_KEY, ORG_ID, sessionFor } from './support/session';

const CLAIMS = {
  sub: 'af000000-0000-4000-8000-000000000001',
  email: 'directivo@example.invalid',
  organization_id: ORG_ID,
  tenant_id: ORG_ID,
  global_role: 'coordinador_srhds',
};

const DASHBOARD = {
  ok: true,
  k: 3,
  generado_en: '2026-12-05T18:00:00Z',
  diagnosticos_totales: 6,
  diagnosticos_reportados: 4,
  cap01: [{
    municipio: 'Victoria',
    sector: 'maquiladora',
    diagnosticos: 3,
    reportados: 2,
    dias_cierre_prom: 38,
    ivoh_prom: 6.5,
    brecha_prom: 22,
  }],
  cap02: {
    suprimido: false,
    caudal_evaluado_lps: 12.5,
    volumen_reuso_m3_anio: 1200,
    brecha_bhe_pct: 22,
    ivoh_verde: 2,
    ivoh_amarillo: 1,
    ivoh_rojo: 0,
  },
  cap03: {
    suprimido: false,
    parametros_conformes: 10,
    parametros_no_conformes: 2,
    parametros_no_aplica: 0,
    tasa_conformidad_pct: 83.3,
    alternativas_r4_validadas: 2,
  },
  cap04: {
    quiz_aprobados: 4,
    insignias_ob3_emitidas: 2,
    constancias_nom151: 1,
    registros_auditables_sign: 3,
  },
};

async function seed(page: Page) {
  await page.addInitScript(
    ({ key, value }) => window.localStorage.setItem(key, value),
    { key: AUTH_STORAGE_KEY, value: JSON.stringify(sessionFor(CLAIMS)) },
  );
  await page.route('**test.invalid/**', (route) => route.abort());
  await page.route('**/auth/v1/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.route('**/rest/v1/rpc/fn_m13_dashboard**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DASHBOARD) })
  );
}

test.describe('M13 — tablero agregado (F3-03)', () => {
  test('CAP-01…04, tabla y export CSV', async ({ page }) => {
    await seed(page);
    await page.goto('/informes');
    await expect(page.getByTestId('indicadores-page')).toBeVisible();
    await expect(page.getByTestId('cap01-total')).toHaveText('6');
    await expect(page.getByTestId('cap02-caudal')).toHaveText('12.5');
    await expect(page.getByTestId('cap03-conformidad')).toHaveText('83.3');
    await expect(page.getByTestId('cap04-badges')).toHaveText('2');
    await expect(page.getByTestId('cap01-row')).toContainText('Victoria');

    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('indicadores-export-csv').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('m13-indicadores');
  });

  test('offline: aviso y export deshabilitado', async ({ page }) => {
    await seed(page);
    await page.goto('/informes');
    await expect(page.getByTestId('indicadores-page')).toBeVisible();
    await page.context().setOffline(true);
    await expect(page.getByTestId('indicadores-offline')).toBeVisible();
    await expect(page.getByTestId('indicadores-export-csv')).toBeDisabled();
    await expect(page.getByTestId('indicadores-export-json')).toBeDisabled();
  });
});
