import { test, expect, type Page, type Route } from '@playwright/test';
import { AUTH_STORAGE_KEY, ORG_ID, sessionFor } from './support/session';

/**
 * HIDRIA — E2E UI-level de M7 Muestras/Custodia (F1-13a / task-204).
 *
 * Mockea PostgREST (diagnóstico, muestras, transferencias, catálogo), sin EF: el INSERT directo
 * bajo RLS y los triggers de folio/secuencia son autoridad server-side (pgTAP #203).
 */

const DIAG = 'c1000000-0000-4000-8000-000000000001';
const SAMPLE = 'e4000000-0000-4000-8000-000000000001';
const COMPANY = 'Aceros del Golfo, S.A. de C.V.';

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

const CATALOG = [
  { code: 'pH', nombre: 'pH', grupo: 'basico', unidad_default: 'upH' },
  { code: 'SST', nombre: 'Sólidos suspendidos totales', grupo: 'basico', unidad_default: 'mg/L' },
  { code: 'DBO5', nombre: 'DBO5', grupo: 'basico', unidad_default: 'mg/L' },
];

function transfer(sequence: number, overrides: Record<string, unknown> = {}) {
  return {
    sample_id: SAMPLE,
    secuencia: sequence,
    etapa: sequence === 1 ? 'muestreo' : sequence === 2 ? 'entrega' : 'recepcion',
    person_name: `Firmante ${sequence}`,
    person_role: 'Responsable',
    person_org: 'Empresa',
    ts: `2026-11-28T1${sequence}:00:00Z`,
    firma: `Firma ${sequence}`,
    temperatura_recepcion: sequence === 3 ? '20.5' : null,
    integridad_recipiente: true,
    observaciones: null,
    recorded_by: `firmante-${sequence}`,
    ...overrides,
  };
}

function sampleFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: SAMPLE,
    organization_id: ORG_ID,
    diagnostic_id: DIAG,
    codigo: 'MDOHI-2026-0001-M01',
    punto: 'descarga_final',
    tipo_muestra: 'simple',
    n_simples: null,
    colecta_ts: '2026-11-28T15:00:00Z',
    caudal_momentaneo: '1.250',
    preservacion: 'Refrigerada',
    params_solicitados: ['pH'],
    norma_ref: 'NOM-001',
    laboratorio: 'Lab Central',
    acreditacion_ema: true,
    estado: 'planificada',
    dictamen_manual: null,
    dictaminado_en: null,
    dictaminado_por: null,
    created_at: '2026-11-28T15:00:00Z',
    ...overrides,
  };
}

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,PUT,OPTIONS',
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
  currentUserId: string;
  sample: Record<string, unknown> | null;
  transfers: Array<Record<string, unknown>>;
  transferError?: { status: number; body: unknown };
  createCalls: Array<Record<string, unknown>>;
  transferCalls: Array<Record<string, unknown>>;
}

function diagnosticBody() {
  return {
    id: DIAG,
    folio: 'MDOHI-2026-0001',
    fase_actual: 2,
    companies: { razon_social: COMPANY },
  };
}

async function mockSamples(page: Page, overrides: Partial<MockState> = {}): Promise<MockState> {
  const state: MockState = {
    role: 'equipo',
    currentUserId: CLAIMS_EQUIPO.sub,
    sample: sampleFixture(),
    transfers: [],
    createCalls: [],
    transferCalls: [],
    ...overrides,
  };
  if (state.sample && overrides.transfers === undefined) {
    const count = Number(state.sample.transferCount ?? 0);
    state.transfers = Array.from({ length: count }, (_, index) => transfer(index + 1));
  }

  await page.route('**test.invalid/**', (route) => route.abort());
  await page.route('**/auth/v1/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
  await page.route('**/rest/v1/profiles**', (route) =>
    json(route, 200, { user_id: state.currentUserId, full_name: 'Equipo E2E' }),
  );
  await page.route('**/rest/v1/organizations**', (route) => route.abort());
  await page.route('**/rest/v1/project_members**', (route) =>
    json(route, 200, [{ diagnostic_id: DIAG, role: state.role, user_id: 'x' }]),
  );
  await page.route('**/rest/v1/diagnostics**', (route) => {
    if (route.request().url().includes('id=eq.')) return json(route, 200, diagnosticBody());
    return json(route, 200, [diagnosticBody()]);
  });
  await page.route('**/rest/v1/quality_parameters_catalog**', (route) => json(route, 200, CATALOG));
  await page.route('**/rest/v1/samples**', async (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      if (!state.sample) return route.fulfill({ status: 204, headers: CORS_HEADERS });
      if (request.url().includes('id=eq.')) return json(route, 200, state.sample);
      return json(route, 200, [state.sample]);
    }
    const body = JSON.parse(request.postData() ?? '{}') as Record<string, unknown>;
    state.createCalls.push(body);
    state.sample = sampleFixture({ ...body, estado: 'planificada' });
    return json(route, 201, state.sample);
  });
  await page.route('**/rest/v1/lab_results**', (route) => json(route, 200, []));
  await page.route('**/rest/v1/custody_transfers**', async (route) => {
    const request = route.request();
    if (request.method() === 'GET') return json(route, 200, state.transfers);
    const body = JSON.parse(request.postData() ?? '{}') as Record<string, unknown>;
    state.transferCalls.push(body);
    if (state.transferError) return json(route, state.transferError.status, state.transferError.body);
    const sequence = Number(body.secuencia);
    const created = {
      sample_id: SAMPLE,
      secuencia: sequence,
      etapa: sequence === 1 ? 'muestreo' : sequence === 2 ? 'entrega' : 'recepcion',
      ts: `2026-11-28T16:0${sequence}:00Z`,
      temperatura_recepcion: body.temperatura_recepcion ?? null,
      integridad_recipiente: true,
      person_name: 'Equipo E2E',
      person_role: 'equipo',
      person_org: 'SRHDS',
      firma: 'a'.repeat(64),
      recorded_by: state.currentUserId,
      ...body,
    };
    state.transfers = [...state.transfers, created].sort(
      (a, b) => Number(a.secuencia) - Number(b.secuencia),
    );
    if (state.sample) {
      state.sample = {
        ...state.sample,
        estado: sequence === 1 ? 'colectada' : sequence === 3 ? 'enviada' : state.sample.estado,
      };
    }
    return json(route, 201, created);
  });

  await corsPreflight(page);
  return state;
}

test.describe('M7 — Muestras y custodia', () => {
  test('listado y alta mínima: folio server-side y sin campos de gate', async ({ page }) => {
    const state = await mockSamples(page, { sample: null });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto('/muestras');

    await expect(page.getByTestId('samples-list-page')).toBeVisible();
    await page.getByTestId('samples-new').click();
    await expect(page.getByTestId('sample-create-form')).toBeVisible();
    await page.getByTestId('sample-param-pH').check();
    await page.getByTestId('sample-punto').selectOption('corriente_interna');
    await page.getByTestId('sample-submit').click();

    await expect(page.getByTestId('samples-notice')).toBeVisible();
    expect(state.createCalls).toHaveLength(1);
    expect(state.createCalls[0]).toMatchObject({
      diagnostic_id: DIAG,
      punto: 'corriente_interna',
      tipo_muestra: 'simple',
      params_solicitados: ['pH'],
    });
    expect(state.createCalls[0]).not.toHaveProperty('codigo');
    expect(state.createCalls[0]).not.toHaveProperty('organization_id');
    expect(state.createCalls[0]).not.toHaveProperty('estado');
    expect(state.createCalls[0]).not.toHaveProperty('colecta_ts');
  });

  test('filtros por estado y punto de muestreo (F2-02)', async ({ page }) => {
    await mockSamples(page);
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto('/muestras');

    await expect(page.getByTestId('samples-filters')).toBeVisible();
    await expect(page.getByTestId('sample-row')).toHaveCount(1);
    await page.getByTestId('filter-estado').selectOption('descartada');
    await expect(page.getByTestId('sample-row')).toHaveCount(0);
    await expect(page.getByTestId('filter-count')).toHaveText('0 muestra(s)');
    await page.getByTestId('filter-clear').click();
    await expect(page.getByTestId('sample-row')).toHaveCount(1);
    await page.getByTestId('filter-punto').selectOption('corriente_interna');
    await expect(page.getByTestId('sample-row')).toHaveCount(0);
    await expect(page.getByTestId('filter-clear')).toBeEnabled();
  });

  test('detalle: progreso, transferencia 1 y bloqueo de la 2/3', async ({ page }) => {
    const state = await mockSamples(page);
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/muestras/${SAMPLE}`);

    await expect(page.getByTestId('sample-detail-page')).toBeVisible();
    await expect(page.getByText('MDOHI-2026-0001-M01')).toBeVisible();
    await expect(page.getByTestId('custody-progress')).toHaveText('0/3 transferencias');
    await expect(page.getByTestId('custody-step-2')).toContainText('Bloqueado');
    await expect(page.getByTestId('custody-step-3')).toContainText('Bloqueado');

    await expect(page.getByTestId('custody-signer')).toBeVisible();
    await expect(page.getByTestId('custody-form')).toContainText('Firma como');
    await page.getByTestId('custody-submit').click();

    await expect(page.getByTestId('custody-notice')).toContainText('Transferencia 1');
    expect(state.transferCalls[0]).toMatchObject({
      sample_id: SAMPLE,
      secuencia: 1,
      integridad_recipiente: true,
    });
    expect(state.transferCalls[0]).not.toHaveProperty('etapa');
    expect(state.transferCalls[0]).not.toHaveProperty('person_name');
    expect(state.transferCalls[0]).not.toHaveProperty('person_role');
    expect(state.transferCalls[0]).not.toHaveProperty('person_org');
    expect(state.transferCalls[0]).not.toHaveProperty('firma');
    expect(state.transferCalls[0]).not.toHaveProperty('ts');
    await expect(page.getByTestId('custody-progress')).toHaveText('1/3 transferencias');
    await expect(page.getByTestId('custody-step-2')).toContainText('Pendiente');
    await expect(page.getByTestId('custody-step-2')).toHaveAttribute('aria-current', 'step');
    await expect(page.getByTestId('custody-hash-1')).toContainText('aaaaaaaaaaaaaaaa');
    await expect(page.getByTestId('custody-signed-current')).toBeVisible();
    await expect(page.getByTestId('custody-already-signed')).toBeVisible();
    await expect(page.getByTestId('custody-form')).toHaveCount(0);
  });

  test('mismo usuario no puede firmar 2 etapas: badge y formulario bloqueado', async ({ page }) => {
    await mockSamples(page, {
      transfers: [transfer(1, { recorded_by: CLAIMS_EQUIPO.sub })],
    });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/muestras/${SAMPLE}`);

    await expect(page.getByTestId('custody-progress')).toHaveText('1/3 transferencias');
    await expect(page.getByTestId('custody-signed-current')).toContainText('Ya firmaste');
    await expect(page.getByTestId('custody-already-signed')).toContainText('otra persona');
    await expect(page.getByTestId('custody-form')).toHaveCount(0);
  });

  test('secuencia completa: 3/3 con 3 usuarios distintos y read-only', async ({ page }) => {
    const state = await mockSamples(page, {
      transfers: [
        transfer(1, { recorded_by: 'actor-1' }),
        transfer(2, { recorded_by: 'actor-2' }),
      ],
    });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/muestras/${SAMPLE}`);

    await expect(page.getByTestId('custody-progress')).toHaveText('2/3 transferencias');
    await expect(page.getByTestId('custody-temp')).toBeVisible();
    await page.getByTestId('custody-temp').fill('21.5');
    await page.getByTestId('custody-submit').click();

    await expect(page.getByTestId('custody-complete')).toBeVisible();
    await expect(page.getByTestId('custody-complete')).toContainText('3 usuarios distintos');
    expect(state.transferCalls[0]).toMatchObject({
      secuencia: 3,
      temperatura_recepcion: 21.5,
      integridad_recipiente: true,
    });
    expect(state.transferCalls[0]).not.toHaveProperty('etapa');
    await expect(page.getByTestId('custody-form')).toHaveCount(0);
    await expect(page.getByTestId('custody-progress')).toHaveText('3/3 transferencias');
  });

  test('error de secuencia 409: mensaje accesible y formulario permanece', async ({ page }) => {
    await mockSamples(page, {
      transferError: {
        status: 409,
        body: { code: '23505', message: 'duplicate key value violates unique constraint' },
      },
    });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/muestras/${SAMPLE}`);

    await page.getByTestId('custody-submit').click();

    await expect(page.getByTestId('custody-error')).toBeVisible();
    await expect(page.getByTestId('custody-error')).toContainText('secuencia');
    await expect(page.getByTestId('custody-form')).toBeVisible();
  });

  test('error 42501 por usuario repetido: mensaje canónico', async ({ page }) => {
    await mockSamples(page, {
      transferError: {
        status: 403,
        body: {
          code: '42501',
          message: 'Custodia: el usuario ya firmó una etapa.',
        },
      },
    });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/muestras/${SAMPLE}`);

    await page.getByTestId('custody-submit').click();

    await expect(page.getByTestId('custody-error')).toContainText('Ya firmaste una etapa');
    await expect(page.getByTestId('custody-error')).toContainText('42501');
  });

  test('error 42501 genérico: cadena inmutable/permiso denegado', async ({ page }) => {
    await mockSamples(page, {
      transferError: {
        status: 403,
        body: { code: '42501', message: 'permission denied for custody_transfers' },
      },
    });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/muestras/${SAMPLE}`);

    await page.getByTestId('custody-submit').click();

    await expect(page.getByTestId('custody-error')).toContainText('permiso');
    await expect(page.getByTestId('custody-error')).toContainText('42501');
  });

  test('observador: solo lectura (sin alta ni firmas)', async ({ page }) => {
    await mockSamples(page, { role: 'observador' });
    await seedSession(page, CLAIMS_OBSERVADOR);
    await page.goto(`/muestras/${SAMPLE}`);

    await expect(page.getByTestId('custody-form')).toHaveCount(0);
    await expect(page.getByTestId('custody-stepper')).toBeVisible();
    await expect(page.getByText('Sólo coordinación/equipo pueden registrar')).toBeVisible();
  });

  test('validación local: compuesta exige simples y parámetros', async ({ page }) => {
    await mockSamples(page, { sample: null });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto('/muestras');
    await page.getByTestId('samples-new').click();
    await page.getByTestId('sample-tipo').selectOption('compuesta');
    await page.getByTestId('sample-submit').click();

    await expect(page.getByTestId('sample-form-error')).toContainText('simples');
  });

  test('estados vacío y offline', async ({ page }) => {
    await page.route('**test.invalid/**', (route) => route.abort());
    await page.route('**/auth/v1/**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
    );
    await page.route('**/rest/v1/profiles**', (route) => route.abort());
    await page.route('**/rest/v1/organizations**', (route) => route.abort());
    await page.route('**/rest/v1/diagnostics**', (route) => json(route, 200, []));
    await page.route('**/rest/v1/project_members**', (route) => json(route, 200, []));
    await page.route('**/rest/v1/quality_parameters_catalog**', (route) => json(route, 200, CATALOG));
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto('/muestras');

    await expect(page.getByText('Sin diagnósticos visibles')).toBeVisible();
    await page.context().setOffline(true);
    await expect(page.locator('[data-sample-state="offline"]')).toBeVisible();
    await page.context().setOffline(false);
  });
});
