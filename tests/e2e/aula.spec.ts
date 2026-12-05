import { test, expect, type Page, type Route } from '@playwright/test';
import { AUTH_STORAGE_KEY, ORG_ID, sessionFor } from './support/session';

const CLAIMS = {
  sub: 'a1000000-0000-4000-8000-000000000002',
  email: 'e2e.equipo@example.invalid',
  organization_id: ORG_ID,
  tenant_id: ORG_ID,
  global_role: 'equipo',
};

const SESSION_ID = 'e1000000-0000-4000-8000-000000000001';
const FOLIO = 'HIDRIA-MDOHI-2026-000007';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
  'access-control-allow-headers': 'authorization,apikey,content-type,prefer,accept,idempotency-key',
};

function json(route: Route, status: number, body: unknown) {
  return route.fulfill({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });
}

async function seedSession(page: Page) {
  await page.addInitScript(
    ({ key, value }) => window.localStorage.setItem(key, value),
    { key: AUTH_STORAGE_KEY, value: JSON.stringify(sessionFor(CLAIMS)) },
  );
}

async function mockAula(page: Page) {
  let submitted = false;
  await page.route('**test.invalid/**', (route) =>
    route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: CORS }) : route.fallback(),
  );
  await page.route('**/auth/v1/**', (route) => json(route, 200, {}));
  await page.route('**/rest/v1/profiles**', (route) => json(route, 200, { user_id: CLAIMS.sub, full_name: 'Equipo' }));
  await page.route('**/rest/v1/course_modules**', (route) => json(route, 200, [
    { orden: 1, titulo: 'Los tres productos del diagnóstico', materiales: ['manual_mdohi', 'proceso_atencion'] },
    { orden: 2, titulo: 'La ruta de 6 semanas', materiales: ['presentaciones_taller'] },
  ]));
  await page.route('**/rest/v1/open_badges**', (route) => json(route, 200, submitted ? [{
    id: 'b1000000-0000-4000-8000-000000000001',
    folio: FOLIO,
    achievement: 'Taller MD-OHI',
    sha256: 'a'.repeat(64),
    issued_at: '2026-12-05T18:00:00Z',
  }] : []));
  await page.route('**/functions/v1/ef-11-aula/quiz/start', (route) => json(route, 200, {
    session_id: SESSION_ID,
    expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
    total: 2,
    questions: [
      { id: 1, pregunta: '¿Duración estándar?', opciones: ['4 semanas', '6 semanas', '8 semanas', '12 semanas'] },
      { id: 2, pregunta: '¿Cuántas transferencias?', opciones: ['1', '2', '3', '4'] },
    ],
  }));
  await page.route('**/rest/v1/quiz_questions**', async (route) => {
    await route.fulfill({ status: 500, body: 'prohibido' });
  });
  await page.route('**/functions/v1/ef-11-aula/quiz/submit', async (route) => {
    submitted = true;
    const body = JSON.parse(route.request().postData() ?? '{}') as { session_id: string; answers: unknown[] };
    expect(body.session_id).toBe(SESSION_ID);
    expect(body.answers).toHaveLength(2);
    return json(route, 200, {
      attempt_id: 7,
      score: 100,
      passed: true,
      retroalimentacion: [
        { question_id: 1, correcta: 1, acerto: true, retroalimentacion: '6 semanas.' },
        { question_id: 2, correcta: 2, acerto: true, retroalimentacion: 'Tres firmas.' },
      ],
      badge: { id: 'b1000000-0000-4000-8000-000000000001', folio: FOLIO, sha256: 'a'.repeat(64), json_ld: {} },
    });
  });
  await page.route('**/functions/v1/ef-11-aula/quiz/credentials/**', (route) => json(route, 200, {
    verified: true,
    revoked_at: null,
    sha256: 'a'.repeat(64),
    issued_at: '2026-12-05T18:00:00Z',
    credential: { type: ['VerifiableCredential', 'OpenBadgeCredential'], id: `urn:${FOLIO}` },
  }));
}

test.describe('M12 — Aula MD-OHI (F2-03)', () => {
  test('módulos, examen barajado, calificación y badge OB3', async ({ page }) => {
    await mockAula(page);
    await seedSession(page);
    await page.goto('/aula');

    await expect(page.getByTestId('aula-page')).toBeVisible();
    await expect(page.getByTestId('aula-module-1')).toContainText('Los tres productos');
    await expect(page.getByTestId('aula-badges-empty')).toBeVisible();

    await page.getByTestId('aula-start').click();
    await expect(page.getByTestId('aula-exam')).toBeVisible();
    await expect(page.getByTestId('aula-progress')).toHaveText('0/2 respondidas');
    await page.getByTestId('aula-option-1-1').check();
    await page.getByTestId('aula-option-2-2').check();
    await expect(page.getByTestId('aula-progress')).toHaveText('2/2 respondidas');
    await page.getByTestId('aula-submit').click();

    await expect(page.getByTestId('aula-result-global')).toContainText('Aprobado · 100/100');
    await expect(page.getByTestId('aula-badge')).toContainText(FOLIO);
    await expect(page.getByTestId('aula-badge-row')).toBeVisible();
    await page.getByRole('link', { name: 'Verificar credencial' }).click();
    await expect(page.getByTestId('verify-status')).toHaveText('Credencial válida');
    await expect(page.getByTestId('verify-sha256')).toContainText('a'.repeat(64));
  });

  test('offline: examen deshabilitado sin persistir intento', async ({ page }) => {
    await mockAula(page);
    await seedSession(page);
    await page.goto('/aula');
    await page.context().setOffline(true);
    await expect(page.getByTestId('aula-offline')).toBeVisible();
    await expect(page.getByTestId('aula-start')).toBeDisabled();
  });

  test('el cliente no consulta quiz_questions/correcta', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/rest/v1/quiz_questions') || request.url().includes('correcta')) {
        requests.push(request.url());
      }
    });
    await mockAula(page);
    await seedSession(page);
    await page.goto('/aula');
    await page.getByTestId('aula-start').click();
    await expect(page.getByTestId('aula-exam')).toBeVisible();
    expect(requests).toHaveLength(0);
  });
});
