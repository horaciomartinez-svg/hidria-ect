import { test, expect, type Page, type Route } from '@playwright/test';
import { AUTH_STORAGE_KEY, ORG_ID, sessionFor } from './support/session';

/**
 * HIDRIA — E2E UI-level de M9 Alternativas/R4 (F1-15a / task-230).
 *
 * Mockea PostgREST (diagnóstico, alternatives, BHE, bitácora) y la RPC
 * `fn_validate_alternatives_r4`. RLS/RPC/auditoría reales se cubren en pgTAP (F1-15b/c).
 */

const DIAG = 'c1000000-0000-4000-8000-000000000001';
const ALT = 'a7000000-0000-4000-8000-000000000001';
const COMPANY = 'Aceros del Golfo, S.A. de C.V.';

const CLAIMS_COORD = {
  sub: 'a1000000-0000-4000-8000-000000000001',
  email: 'e2e.coord@example.invalid',
  organization_id: ORG_ID,
  tenant_id: ORG_ID,
  global_role: 'coordinador_srhds',
};
const CLAIMS_EQUIPO = {
  sub: 'a1000000-0000-4000-8000-000000000002',
  email: 'e2e.equipo@example.invalid',
  organization_id: ORG_ID,
  tenant_id: ORG_ID,
  global_role: 'equipo',
};
const CLAIMS_OBSERVADOR = {
  sub: 'a1000000-0000-4000-8000-000000000004',
  email: 'e2e.observador@example.invalid',
  organization_id: ORG_ID,
  tenant_id: ORG_ID,
  global_role: 'observador',
};

function altFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: ALT,
    diagnostic_id: DIAG,
    jerarquia: 1,
    descripcion: 'Reducir fugas en bomba 2',
    factores_mejora: ['F1', 'F2'],
    ahorro_m3_anio: '1200.00',
    ahorro_financiero: '48000.00',
    capex: '15000.00',
    opex: '2000.00',
    retorno_simple: '0.31',
    prioridad: 'alta',
    verificado_v3: true,
    validado_r4: false,
    validado_por: null,
    validado_en: null,
    created_at: '2026-11-29T10:00:00Z',
    ...overrides,
  };
}

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers': 'authorization,apikey,content-type,prefer,accept',
};

function json(route: Route, status: number, body: unknown) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  });
}

async function corsPreflight(page: Page) {
  await page.route('**test.invalid/**', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS_HEADERS })
      : route.fallback(),
  );
}

async function seedSession(page: Page, claims: Record<string, unknown>) {
  await page.addInitScript(
    ({ key, value }) => {
      window.localStorage.setItem(key, value);
    },
    { key: AUTH_STORAGE_KEY, value: JSON.stringify(sessionFor(claims)) },
  );
}

interface MockState {
  role: string;
  alternatives: Array<Record<string, unknown>>;
  bheEstado: string | null;
  ficha: { id: string; folio: string; estado: string } | null;
  rpcError?: { status: number; body: unknown };
  createCalls: Array<Record<string, unknown>>;
  updateCalls: Array<Record<string, unknown>>;
  deleteCalls: number;
  rpcCalls: Array<Record<string, unknown>>;
}

async function mockAlternatives(
  page: Page,
  overrides: Partial<MockState> = {},
): Promise<MockState> {
  const state: MockState = {
    role: 'coordinador',
    alternatives: [altFixture()],
    bheEstado: 'validado_r3',
    ficha: { id: 'f2000000-0000-4000-8000-000000000004', folio: 'BIT-R4-01', estado: 'cerrada' },
    createCalls: [],
    updateCalls: [],
    deleteCalls: 0,
    rpcCalls: [],
    ...overrides,
  };

  await page.route('**test.invalid/**', (route) => route.abort());
  await page.route('**/auth/v1/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
  await page.route('**/rest/v1/profiles**', (route) => route.abort());
  await page.route('**/rest/v1/organizations**', (route) => route.abort());
  await page.route('**/rest/v1/project_members**', (route) =>
    json(route, 200, [{ diagnostic_id: DIAG, role: state.role, user_id: 'x' }]),
  );
  await page.route('**/rest/v1/diagnostics**', (route) => {
    const body = {
      id: DIAG,
      folio: 'MDOHI-2026-0001',
      fase_actual: 4,
      estado: 'activo',
      companies: { razon_social: COMPANY },
    };
    if (route.request().url().includes('id=eq.')) return json(route, 200, body);
    return json(route, 200, [body]);
  });
  await page.route('**/rest/v1/water_balances**', (route) =>
    json(route, 200, state.bheEstado ? { estado: state.bheEstado, version: 1 } : null),
  );
  await page.route('**/rest/v1/logbook_entries**', (route) => json(route, 200, state.ficha));
  await page.route('**/rest/v1/alternatives**', async (route) => {
    const request = route.request();
    if (request.method() === 'GET') return json(route, 200, state.alternatives);
    const body = request.postData() ? JSON.parse(request.postData() ?? '{}') : {};
    if (request.method() === 'POST') {
      state.createCalls.push(body);
      const created = altFixture({ ...body, id: 'a7000000-0000-4000-8000-000000000099' });
      state.alternatives = [...state.alternatives, created];
      return json(route, 201, created);
    }
    if (request.method() === 'PATCH') {
      state.updateCalls.push(body);
      state.alternatives = state.alternatives.map((row) =>
        row.id === ALT ? { ...row, ...body } : row,
      );
      return json(route, 200, state.alternatives);
    }
    if (request.method() === 'DELETE') {
      state.deleteCalls += 1;
      state.alternatives = state.alternatives.filter((row) => row.id !== ALT);
      return json(route, 204, null);
    }
    return json(route, 405, {});
  });
  await page.route('**/rest/v1/rpc/fn_validate_alternatives_r4**', async (route) => {
    const body = JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>;
    state.rpcCalls.push(body);
    if (state.rpcError) return json(route, state.rpcError.status, state.rpcError.body);
    state.alternatives = state.alternatives.map((row) => ({
      ...row,
      validado_r4: true,
      validado_por: CLAIMS_COORD.sub,
      validado_en: '2026-11-29T12:00:00Z',
    }));
    return json(route, 200, {
      ok: true,
      replayed: false,
      data: {
        diagnostic_id: DIAG,
        validadas: state.alternatives.length,
        validado_en: '2026-11-29T12:00:00Z',
      },
    });
  });

  await corsPreflight(page);
  return state;
}

async function fillForm(page: Page, description = 'Reciclar agua de enjuague') {
  await page.getByTestId('alternative-descripcion').fill(description);
  await page.getByTestId('alternative-factor-F1').check();
  await page.getByTestId('alternative-verificado').check();
}

test.describe('M9 — Alternativas y validación R4', () => {
  test('lista y alta: payload de borrador sin campos de validación', async ({ page }) => {
    const state = await mockAlternatives(page, { alternatives: [] });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/alternativas/${DIAG}`);

    await expect(page.getByTestId('alternatives-detail-page')).toBeVisible();
    await expect(page.getByTestId('alternatives-empty')).toBeVisible();
    await page.getByTestId('alternative-new').click();
    await fillForm(page);
    await page.getByTestId('alternative-jerarquia').selectOption('3');
    await page.getByTestId('alternative-prioridad').selectOption('media');
    await page.getByTestId('alternative-submit').click();

    await expect(page.getByTestId('alternatives-notice')).toContainText('Alternativa agregada');
    expect(state.createCalls).toHaveLength(1);
    expect(state.createCalls[0]).toMatchObject({
      diagnostic_id: DIAG,
      jerarquia: 3,
      descripcion: 'Reciclar agua de enjuague',
      prioridad: 'media',
      verificado_v3: true,
    });
    expect(state.createCalls[0]).not.toHaveProperty('validado_r4');
    expect(state.createCalls[0]).not.toHaveProperty('validado_por');
    expect(state.createCalls[0]).not.toHaveProperty('validado_en');
  });

  test('edición y eliminación en borrador con confirmación', async ({ page }) => {
    const state = await mockAlternatives(page);
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/alternativas/${DIAG}`);

    await page.getByTestId(`alternative-edit-${ALT}`).click();
    await page.getByTestId('alternative-descripcion').fill('Reducir fugas en bomba 3');
    await page.getByTestId('alternative-submit').click();
    await expect(page.getByTestId('alternatives-notice')).toContainText('actualizada');
    expect(state.updateCalls[0]).toMatchObject({ descripcion: 'Reducir fugas en bomba 3' });

    await page.getByTestId(`alternative-delete-${ALT}`).click();
    await expect(page.getByTestId('alternatives-delete-confirm')).toBeVisible();
    await page.getByTestId('alternatives-delete-confirm-button').click();
    await expect(page.getByTestId('alternatives-notice')).toContainText('eliminada');
    expect(state.deleteCalls).toBe(1);
  });

  test('coordinador valida R4: RPC/idempotencia y read-only', async ({ page }) => {
    const state = await mockAlternatives(page);
    await seedSession(page, CLAIMS_COORD);
    await page.goto(`/alternativas/${DIAG}`);

    await expect(page.getByTestId('alternatives-validate')).toBeVisible();
    await page.getByTestId('alternatives-validate').click();
    await expect(page.getByTestId('alternatives-notice')).toContainText('validada en R4');
    expect(state.rpcCalls).toHaveLength(1);
    expect(state.rpcCalls[0]).toMatchObject({
      p_diagnostic_id: DIAG,
      p_request_hash: null,
    });
    expect(typeof state.rpcCalls[0].p_idempotency_key).toBe('string');
    await expect(page.getByTestId('alternatives-portfolio-state')).toHaveText('Validada R4');
    await expect(page.getByTestId('alternatives-validated-meta')).toContainText('solo lectura');
    await expect(page.getByTestId('alternative-new')).toHaveCount(0);
    await expect(page.getByTestId('alternatives-validate')).toHaveCount(0);
  });

  test('gates informativos y error canónico GATE_BHE_R3', async ({ page }) => {
    const state = await mockAlternatives(page, {
      bheEstado: 'validado_r2',
      rpcError: {
        status: 409,
        body: { code: 'GATE_BHE_R3', message: 'El BHE debe estar validado en R3.' },
      },
    });
    await seedSession(page, CLAIMS_COORD);
    await page.goto(`/alternativas/${DIAG}`);

    await expect(page.getByTestId('alternatives-gates')).toContainText('validado_r2');
    await page.getByTestId('alternatives-validate').click();
    await expect(page.getByTestId('alternatives-error')).toContainText('GATE_BHE_R3');
    await expect(page.getByTestId('alternatives-error')).toContainText('BHE');
    expect(state.rpcCalls).toHaveLength(1);
  });

  test('errores 403 y 422 canónicos de la RPC', async ({ page }) => {
    const state = await mockAlternatives(page, {
      rpcError: {
        status: 403,
        body: { code: 'FORBIDDEN_ROLE', message: 'Sólo coordinación puede validar R4.' },
      },
    });
    await seedSession(page, CLAIMS_COORD);
    await page.goto(`/alternativas/${DIAG}`);

    await page.getByTestId('alternatives-validate').click();
    await expect(page.getByTestId('alternatives-error')).toContainText('FORBIDDEN_ROLE');
    await expect(page.getByTestId('alternatives-error')).toContainText('Sólo coordinación');

    state.rpcError = {
      status: 422,
      body: { code: 'VALIDATION_ALTERNATIVAS', message: 'Hay alternativas incompletas.' },
    };
    await page.getByTestId('alternatives-validate').click();
    await expect(page.getByTestId('alternatives-error')).toContainText('VALIDATION_ALTERNATIVAS');
    await expect(page.getByTestId('alternatives-error')).toContainText('incompletas');
  });

  test('equipo captura pero no valida', async ({ page }) => {
    await mockAlternatives(page, { role: 'equipo' });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/alternativas/${DIAG}`);

    await expect(page.getByTestId('alternative-new')).toBeVisible();
    await expect(page.getByTestId('alternatives-validate')).toHaveCount(0);
  });

  test('observador: solo lectura sin CRUD ni validación', async ({ page }) => {
    await mockAlternatives(page, { role: 'observador' });
    await seedSession(page, CLAIMS_OBSERVADOR);
    await page.goto(`/alternativas/${DIAG}`);

    await expect(page.getByTestId('alternative-new')).toHaveCount(0);
    await expect(page.getByTestId('alternatives-validate')).toHaveCount(0);
    await expect(page.getByTestId('alternatives-readonly-role')).toBeVisible();
    await expect(page.getByTestId('alternatives-table')).toBeVisible();
  });

  test('cartera validada: read-only con validador/fecha', async ({ page }) => {
    await mockAlternatives(page, {
      alternatives: [
        altFixture({
          validado_r4: true,
          validado_por: CLAIMS_COORD.sub,
          validado_en: '2026-11-29T12:00:00Z',
        }),
      ],
    });
    await seedSession(page, CLAIMS_COORD);
    await page.goto(`/alternativas/${DIAG}`);

    await expect(page.getByTestId('alternatives-portfolio-state')).toHaveText('Validada R4');
    await expect(page.getByTestId('alternatives-validated-meta')).toContainText(CLAIMS_COORD.sub);
    await expect(page.getByTestId('alternative-new')).toHaveCount(0);
    await expect(page.getByTestId('alternatives-validate')).toHaveCount(0);
  });

  test('validación local de descripción/factores/verificado', async ({ page }) => {
    await mockAlternatives(page, { alternatives: [] });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/alternativas/${DIAG}`);
    await page.getByTestId('alternative-new').click();
    await page.getByTestId('alternative-submit').click();
    await expect(page.getByTestId('alternative-form-error')).toContainText('descripción');

    await page.getByTestId('alternative-descripcion').fill('Reciclar');
    await page.getByTestId('alternative-submit').click();
    await expect(page.getByTestId('alternative-form-error')).toContainText('factor');

    await page.getByTestId('alternative-factor-F1').check();
    await page.getByTestId('alternative-submit').click();
    await expect(page.getByTestId('alternative-form-error')).toContainText('verificada');
  });

  test('estados vacío y offline', async ({ page }) => {
    await mockAlternatives(page, { alternatives: [] });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto('/alternativas');
    await expect(page.getByTestId('alternatives-list-page')).toBeVisible();

    await page.context().setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await expect(page.locator('[data-alternatives-state="offline"]').first()).toBeVisible();
    await page.context().setOffline(false);
  });
});
