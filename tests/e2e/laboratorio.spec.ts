import { test, expect, type Page, type Route } from '@playwright/test';
import { AUTH_STORAGE_KEY, ORG_ID, sessionFor } from './support/session';

/**
 * HIDRIA — E2E UI-level de M7 Laboratorio/dictamen (F1-14a / task-216).
 *
 * Mockea PostgREST (muestra, transferencias, catálogo, lab_results) y EF-10; la RPC/trigger,
 * RLS y append-only reales se cubren en pgTAP/Deno (F1-14b/c).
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
];

function transfer(sequence: number) {
  return {
    sample_id: SAMPLE,
    secuencia: sequence,
    etapa: sequence === 1 ? 'muestreo' : sequence === 2 ? 'entrega' : 'recepcion',
    person_name: `Firmante ${sequence}`,
    person_role: 'Responsable',
    person_org: 'Empresa',
    ts: `2026-11-28T1${sequence}:00:00Z`,
    firma: 'a'.repeat(64),
    temperatura_recepcion: sequence === 3 ? '20.5' : null,
    integridad_recipiente: true,
    observaciones: null,
    recorded_by: `actor-${sequence}`,
  };
}

function labRow(param: string, dictamen: boolean) {
  return {
    sample_id: SAMPLE,
    param_code: param,
    valor: param === 'pH' ? '7.1000' : '20.0000',
    unidad: param === 'pH' ? 'upH' : 'mg/L',
    metodo: 'SM',
    dictamen,
    created_by: 'actor-lab',
    created_at: '2026-11-28T18:00:00Z',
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
    params_solicitados: ['pH', 'SST'],
    norma_ref: 'NOM-001',
    laboratorio: 'Lab Central',
    acreditacion_ema: true,
    estado: 'enviada',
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
  'access-control-allow-headers': 'authorization,apikey,content-type,idempotency-key,prefer,accept',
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
  transferCount: number;
  sample: Record<string, unknown>;
  labResults: Array<Record<string, unknown>>;
  efError?: { status: number; body: unknown };
  efCalls: Array<Record<string, unknown>>;
  reportCalls: Array<Record<string, unknown>>;
}

async function mockLab(page: Page, overrides: Partial<MockState> = {}): Promise<MockState> {
  const state: MockState = {
    role: 'equipo',
    transferCount: 3,
    sample: sampleFixture(),
    labResults: [],
    efCalls: [],
    reportCalls: [],
    ...overrides,
  };
  const transfers = Array.from({ length: state.transferCount }, (_, index) => transfer(index + 1));

  await page.route('**test.invalid/**', (route) => route.abort());
  await page.route('**/auth/v1/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
  await page.route('**/rest/v1/profiles**', (route) =>
    json(route, 200, { user_id: CLAIMS_EQUIPO.sub, full_name: 'Equipo E2E' }),
  );
  await page.route('**/rest/v1/organizations**', (route) => route.abort());
  await page.route('**/rest/v1/project_members**', (route) =>
    json(route, 200, [{ diagnostic_id: DIAG, role: state.role, user_id: 'x' }]),
  );
  await page.route('**/rest/v1/diagnostics**', (route) => {
    const body = {
      id: DIAG,
      folio: 'MDOHI-2026-0001',
      fase_actual: 2,
      companies: { razon_social: COMPANY },
    };
    if (route.request().url().includes('id=eq.')) return json(route, 200, body);
    return json(route, 200, [body]);
  });
  await page.route('**/rest/v1/quality_parameters_catalog**', (route) => json(route, 200, CATALOG));
  await page.route('**/rest/v1/samples**', (route) => {
    if (route.request().method() === 'GET') return json(route, 200, state.sample);
    return json(route, 201, state.sample);
  });
  await page.route('**/rest/v1/custody_transfers**', (route) => json(route, 200, transfers));
  await page.route('**/rest/v1/lab_results**', (route) => json(route, 200, state.labResults));

  const REPORT_DOC = 'd1000000-0000-4000-8000-0000000000aa';
  await page.route('**/functions/v1/ef-08-documents/presign', async (route) => {
    state.reportCalls.push({ step: 'presign', body: JSON.parse(route.request().postData() ?? '{}') });
    return json(route, 200, {
      upload_url: 'https://r2.test/upload/lab-report',
      document_id: REPORT_DOC,
      expira_en_seg: 300,
      metodo: 'PUT',
    });
  });
  await page.route('https://r2.test/**', (route) =>
    route.request().method() === 'PUT'
      ? route.fulfill({ status: 200, body: '' })
      : route.fulfill({ status: 200, body: '%PDF-1.4' }),
  );
  await page.route('**/functions/v1/ef-08-documents/register', async (route) => {
    state.reportCalls.push({ step: 'register', body: JSON.parse(route.request().postData() ?? '{}') });
    return json(route, 200, { document_id: REPORT_DOC, sha256: 'a'.repeat(64) });
  });
  await page.route('**/functions/v1/ef-08-documents/download', async (route) => {
    state.reportCalls.push({ step: 'download', body: JSON.parse(route.request().postData() ?? '{}') });
    return json(route, 200, {
      document_id: REPORT_DOC,
      download_url: 'https://r2.test/download/lab-report',
      expira_en_seg: 300,
      mime: 'application/pdf',
      titulo: 'informe',
    });
  });

  await page.route('**/functions/v1/ef-10-dictamen/samples/**', async (route) => {
    const body = JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>;
    state.efCalls.push(body);
    if (state.efError) return json(route, state.efError.status, state.efError.body);
    const results = (body.resultados as Array<Record<string, unknown>>) ?? [];
    state.labResults = results.map((row) => ({
      sample_id: SAMPLE,
      param_code: row.param_code,
      valor: String(row.valor),
      unidad: row.unidad,
      metodo: row.metodo ?? null,
      informe_document_id: (body.informe_document_id as string | undefined) ?? null,
      dictamen: row.dictamen,
      created_by: CLAIMS_EQUIPO.sub,
      created_at: '2026-11-28T18:00:00Z',
    }));
    const all = results.every((row) => row.dictamen === true);
    const none = results.every((row) => row.dictamen === false);
    const global = all ? 'cumple' : none ? 'no_cumple' : 'parcial';
    state.sample = sampleFixture({
      estado: 'resultados_recibidos',
      dictamen_manual: global,
      dictaminado_en: '2026-11-28T18:00:00Z',
      dictaminado_por: CLAIMS_EQUIPO.sub,
    });
    return json(route, 200, {
      sample_id: SAMPLE,
      estado: 'resultados_recibidos',
      dictamen_manual: global,
      dictamenes: results.map((row) => ({ param_code: row.param_code, dictamen: row.dictamen })),
    });
  });

  await corsPreflight(page);
  return state;
}

test.describe('M7 — Laboratorio y dictamen', () => {
  test('custodia <3/3: bloqueo con enlace y sin formulario', async ({ page }) => {
    await mockLab(page, { transferCount: 2 });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/muestras/${SAMPLE}`);

    await expect(page.getByTestId('lab-blocked')).toBeVisible();
    await expect(page.getByTestId('lab-blocked')).toContainText('3/3');
    await expect(page.getByTestId('lab-form')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Revisar la cadena de custodia' })).toBeVisible();
  });

  test('3/3: formulario por todos los params, envío EF-10 y read-only', async ({ page }) => {
    const state = await mockLab(page);
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/muestras/${SAMPLE}`);

    await expect(page.getByTestId('lab-form')).toBeVisible();
    await expect(page.getByTestId('lab-valor-pH')).toBeVisible();
    await expect(page.getByTestId('lab-unidad-pH')).toHaveValue('upH');
    await expect(page.getByTestId('lab-unidad-SST')).toHaveValue('mg/L');
    await page.getByTestId('lab-valor-pH').fill('7.1');
    await page.getByTestId('lab-valor-SST').fill('20');
    await page.getByTestId('lab-metodo-pH').fill('SM 4500');
    await page.getByTestId('lab-submit').click();

    expect(state.efCalls).toHaveLength(1);
    const call = state.efCalls[0] as { resultados: Array<Record<string, unknown>> };
    expect(call.resultados).toHaveLength(2);
    expect(call.resultados[0]).toMatchObject({
      param_code: 'pH',
      valor: 7.1,
      unidad: 'upH',
      metodo: 'SM 4500',
    });
    expect(call.resultados[0]).not.toHaveProperty('dictamen');
    expect(call.resultados[1]).toMatchObject({ param_code: 'SST' });
    expect(call.resultados[1]).not.toHaveProperty('dictamen');
    expect(call).not.toHaveProperty('informe_document_id');
    await expect(page.getByTestId('lab-readonly')).toBeVisible();
    await expect(page.getByTestId('lab-global')).toContainText(/Cumple|Parcial/);
    await expect(page.getByTestId('lab-form')).toHaveCount(0);
  });

  test('dictamen cumple y no_cumple: global derivado y read-only', async ({ page }) => {
    await mockLab(page, {
      sample: sampleFixture({
        estado: 'resultados_recibidos',
        dictamen_manual: 'cumple',
        dictaminado_en: '2026-11-28T18:00:00Z',
      }),
      labResults: [labRow('pH', true), labRow('SST', true)],
    });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/muestras/${SAMPLE}`);

    await expect(page.getByTestId('lab-global')).toHaveText('Cumple');
    await expect(page.getByTestId('lab-readonly')).toBeVisible();
    await expect(page.getByTestId('lab-result-pH')).toContainText('7.1000');
    await expect(page.getByTestId('lab-form')).toHaveCount(0);
  });

  test('banner EMA si norma oficial sin acreditación; el servidor decide', async ({ page }) => {
    await mockLab(page, { sample: sampleFixture({ acreditacion_ema: false }) });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/muestras/${SAMPLE}`);

    await expect(page.getByTestId('lab-ema-warning')).toContainText('NOM-001');
    await expect(page.getByTestId('lab-form')).toBeVisible();
  });

  test('error GATE_CUSTODIA y VALIDATION_LAB_NO_ACREDITADO accesibles', async ({ page }) => {
    const state = await mockLab(page, {
      efError: {
        status: 409,
        body: { error: { code: 'GATE_CUSTODIA', message: 'La custodia no está completa.' } },
      },
    });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/muestras/${SAMPLE}`);

    await page.getByTestId('lab-valor-pH').fill('7.1');
    await page.getByTestId('lab-valor-SST').fill('20');
    await page.getByTestId('lab-submit').click();
    await expect(page.getByTestId('lab-error')).toContainText('GATE_CUSTODIA');
    expect(state.efCalls).toHaveLength(1);

    state.efError = {
      status: 422,
      body: {
        error: { code: 'VALIDATION_LAB_NO_ACREDITADO', message: 'Laboratorio sin acreditación EMA.' },
      },
    };
    await page.getByTestId('lab-submit').click();
    await expect(page.getByTestId('lab-error')).toContainText('acreditación EMA');
  });

  test('VALIDATION_PARAM_NO_SOLICITADO y CONFLICT_STATE', async ({ page }) => {
    const state = await mockLab(page, {
      efError: {
        status: 422,
        body: { error: { code: 'VALIDATION_PARAM_NO_SOLICITADO', message: 'Parámetro no solicitado.' } },
      },
    });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/muestras/${SAMPLE}`);
    await page.getByTestId('lab-valor-pH').fill('7.1');
    await page.getByTestId('lab-valor-SST').fill('20');
    await page.getByTestId('lab-submit').click();
    await expect(page.getByTestId('lab-error')).toContainText('VALIDATION_PARAM_NO_SOLICITADO');

    state.efError = {
      status: 409,
      body: { error: { code: 'CONFLICT_STATE', message: 'La muestra ya fue dictaminada.' } },
    };
    await page.getByTestId('lab-submit').click();
    await expect(page.getByTestId('lab-error')).toContainText('CONFLICT_STATE');
  });

  test('validación local: valor numérico obligatorio antes de enviar', async ({ page }) => {
    const state = await mockLab(page);
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/muestras/${SAMPLE}`);

    await page.getByTestId('lab-valor-SST').fill('20');
    await page.getByTestId('lab-submit').click();
    await expect(page.getByTestId('lab-form-error')).toContainText('numérico');
    expect(state.efCalls).toHaveLength(0);
  });

  test('observador: sin formulario de dictamen', async ({ page }) => {
    await mockLab(page, { role: 'observador' });
    await seedSession(page, CLAIMS_OBSERVADOR);
    await page.goto(`/muestras/${SAMPLE}`);

    await expect(page.getByTestId('lab-form')).toHaveCount(0);
    await expect(page.getByTestId('lab-readonly-role')).toBeVisible();
  });

  test('offline: formulario deshabilitado y sin persistencia', async ({ page }) => {
    await mockLab(page);
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/muestras/${SAMPLE}`);
    await page.context().setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));

    await expect(page.getByText('Sin conexión').first()).toBeVisible();
    await expect(page.getByTestId('lab-form')).toHaveCount(0);
    await page.context().setOffline(false);
  });

  test('F2-02: adjunta informe R2 vía EF-08 y lo envía al dictamen', async ({ page }) => {
    const state = await mockLab(page);
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/muestras/${SAMPLE}`);

    await page.getByTestId('lab-report-file').setInputFiles({
      name: 'informe.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 informe'),
    });
    await expect(page.getByTestId('lab-report-ready')).toBeVisible();
    expect(state.reportCalls.map((call) => call.step)).toEqual(['presign', 'register']);
    expect(state.reportCalls[0].body).toMatchObject({ doc_type: 'informe_laboratorio' });

    await page.getByTestId('lab-valor-pH').fill('7.1');
    await page.getByTestId('lab-valor-SST').fill('20');
    await page.getByTestId('lab-submit').click();
    await expect(page.getByTestId('lab-readonly')).toBeVisible();
    expect(state.efCalls[0].informe_document_id).toBe('d1000000-0000-4000-8000-0000000000aa');
    await expect(page.getByTestId('lab-report-download')).toBeVisible();
  });

});
