import { test, expect, type Page, type Route } from '@playwright/test';
import { AUTH_STORAGE_KEY, ORG_ID, sessionFor } from './support/session';

/**
 * HIDRIA — E2E UI-level de M9 Reporte (F1-12a / task-189).
 *
 * Mockea PostgREST (diagnóstico, RPC fn_completeness, bitácora/fotos), EF-07 (emitir/descargar)
 * y EF-08 (fotos), con fixtures sintéticas. RLS/RPC/EF reales se cubren en F1-12b/c.
 */

const DIAG = 'c1000000-0000-4000-8000-000000000001';
const COMPANY = 'Aceros del Golfo, S.A. de C.V.';
const COMPANY_ID = 'b1000000-0000-4000-8000-000000000001';
const DOC_ID = 'd9000000-0000-4000-8000-000000000001';
const PDF_URL = 'https://r2.test.invalid/download/reporte.pdf';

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

const COMPLETENESS_NAMES = [
  'Documentación básica',
  'CAT',
  'IIH',
  'Cadena de custodia',
  'BHE',
  'Laboratorio',
  'Bitácoras',
  'IVOH',
  'Cartera de alternativas',
  'Registro fotográfico',
];

function matrix(complete: boolean) {
  return COMPLETENESS_NAMES.map((nombre, index) => ({
    orden: index + 1,
    nombre,
    verificado_en: index < 7 ? 'R1..V2' : 'R4/R5',
    ok: complete || index !== 8,
    reporte_emitible: complete,
  }));
}

const V_ENTRIES = [
  { id: 'e3000000-0000-4000-8000-000000000001', clave: 'V1', folio: 'BIT-V1-01', estado: 'cerrada' },
  { id: 'e3000000-0000-4000-8000-000000000002', clave: 'V2', folio: 'BIT-V2-01', estado: 'cerrada' },
];
const R5_ENTRY = {
  id: 'e3000000-0000-4000-8000-000000000003',
  clave: 'R5',
  folio: 'BIT-R5-01',
  estado: 'cerrada',
};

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
  complete: boolean;
  estado: string;
  r5Closed: boolean;
  photos: Array<Record<string, unknown>>;
  efCalls: Array<{ action: string; body?: unknown }>;
  emitStatus?: number;
  emitBody?: unknown;
  reportStatus?: number;
  reportBody?: unknown;
  photoPosts: Array<Record<string, unknown>>;
  nom151Enabled?: boolean;
  acceptanceComplete?: boolean;
}

function diagnosticBody(state: MockState) {
  return {
    id: DIAG,
    folio: 'MDOHI-2026-0001',
    fase_actual: 6,
    estado: state.estado,
    reporte_document_id: state.estado === 'reportado' ? DOC_ID : null,
    companies: { razon_social: COMPANY },
  };
}

async function mockReport(page: Page, overrides: Partial<MockState> = {}): Promise<MockState> {
  const state: MockState = {
    role: 'coordinador',
    complete: false,
    estado: 'activo',
    r5Closed: true,
    photos: [],
    efCalls: [],
    photoPosts: [],
    acceptanceComplete: true,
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
    if (route.request().url().includes('id=eq.')) return json(route, 200, diagnosticBody(state));
    return json(route, 200, [diagnosticBody(state)]);
  });
  const acceptanceItems = [
    'Portada y firmas','Objeto y alcance','Resumen ejecutivo','Antecedentes','Análisis sectorial',
    'Metodología','Balance hídrico','Laboratorio','Cumplimiento normativo','Evaluación IVOH',
    'Conclusiones','Plan de Acción','Anexos',
  ].map((label, index) => ({ check_code: `acc_${index + 1}`, label, orden: index + 1 }));
  await page.route('**/rest/v1/reference_sources**', (route) =>
    json(route, 200, [{ id: 1, fuente: 'SCIAN', dependencia: 'INEGI', url: 'https://www.inegi.org.mx', seccion_tdr: '5.8', uso_recomendado: 'Clasificar actividad' }]),
  );
  await page.route('**/rest/v1/report_acceptance_items**', (route) => json(route, 200, acceptanceItems));
  await page.route('**/rest/v1/report_acceptance_checks**', (route) =>
    json(route, 200, state.acceptanceComplete
      ? acceptanceItems.map((item) => ({ check_code: item.check_code, label: item.label, checked_by: 'u', checked_at: '2026-02-10T00:00:00Z', note: null }))
      : acceptanceItems.slice(0, 12).map((item) => ({ check_code: item.check_code, label: item.label, checked_by: 'u', checked_at: '2026-02-10T00:00:00Z', note: null }))),
  );
  await page.route('**/rest/v1/rpc/fn_completeness**', (route) => json(route, 200, matrix(state.complete)));
  await page.route('**/rest/v1/logbook_entries**', (route) =>
    json(route, 200, [...V_ENTRIES, { ...R5_ENTRY, estado: state.r5Closed ? 'cerrada' : 'abierta' }]),
  );
  await page.route('**/rest/v1/report_emissions**', (route) => json(route, 200, [{
    id: 'ee000000-0000-4000-8000-000000000001',
    revision: 1,
    folio: 'MDOHI-2026-001-R1',
    document_id: null,
    emitido_en: '2026-11-28T18:00:00Z',
  }]));
  await page.route('**/rest/v1/signatures**', (route) => json(route, 200, []));
  await page.route('**/functions/v1/ef-13-nom151/reports/**', (route) =>
    state.nom151Enabled
      ? json(route, 200, {
        document_id: DOC_ID,
        folio: 'NOM151-MOCK-TEST',
        provider: 'mock',
        stamped_at: '2026-12-05T18:00:00Z',
        constancia: { sha256: 'c'.repeat(64) },
        replayed: false,
      })
      : json(route, 503, {
        error: { code: 'FEATURE_DISABLED', message: 'Firma NOM-151 pendiente de activación institucional.' },
      }));
  await page.route('**/rest/v1/photo_log**', async (route) => {
    const request = route.request();
    if (request.method() === 'GET') return json(route, 200, state.photos);
    const body = JSON.parse(request.postData() ?? '{}') as Record<string, unknown>;
    state.photoPosts.push(body);
    const created = {
      id: state.photos.length + 1,
      entry_id: body.entry_id,
      folio: `V1-${String(state.photos.length + 1).padStart(2, '0')}`,
      document_id: DOC_ID,
      asset_folio: null,
      descripcion: body.descripcion ?? null,
    };
    state.photos = [...state.photos, created];
    return json(route, 201, created);
  });

  await page.route('**/functions/v1/ef-07-report/diagnostics/**', async (route) => {
    const request = route.request();
    const url = request.url();
    if (request.method() === 'GET') {
      state.efCalls.push({ action: 'report' });
      if (state.reportStatus && state.reportStatus >= 400) {
        return json(route, state.reportStatus, state.reportBody ?? {});
      }
      return json(route, 200, {
        diagnostic_id: DIAG,
        reporte: {
          document_id: DOC_ID,
          folio: 'MDOHI-2026-0001-R1',
          url_prefirmada_15min: PDF_URL,
          emitido_en: '2026-11-28T18:00:00Z',
        },
      });
    }
    state.efCalls.push({ action: 'emit' });
    if (state.emitStatus && state.emitStatus >= 400) {
      return json(route, state.emitStatus, state.emitBody ?? {});
    }
    state.estado = 'reportado';
    state.complete = true;
    return json(route, 200, {
      diagnostic_id: DIAG,
      reporte: {
        document_id: DOC_ID,
        folio: 'MDOHI-2026-0001-R1',
        url_prefirmada_15min: PDF_URL,
        emitido_en: '2026-11-28T18:00:00Z',
      },
      matriz: matrix(true),
    });
  });

  await page.route('**/functions/v1/ef-08-documents/presign**', (route) =>
    json(route, 200, {
      upload_url: `https://r2.test.invalid/put/${DOC_ID}`,
      document_id: DOC_ID,
      expira_en_seg: 300,
      metodo: 'PUT',
    }),
  );
  await page.route('https://r2.test.invalid/**', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS_HEADERS })
      : route.fulfill({
          status: route.request().url().includes('/download/') ? 200 : 200,
          headers: CORS_HEADERS,
          body: 'ok',
        }),
  );
  await page.route('**/functions/v1/ef-08-documents/register**', (route) =>
    json(route, 200, { document_id: DOC_ID, sha256: 'a'.repeat(64) }),
  );

  await corsPreflight(page);
  return state;
}

function photoFile() {
  return {
    name: 'foto.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from('foto-sintetica'),
  };
}

test.describe('M9 — Reporte', () => {
  test('matriz 9/10: faltantes y Emitir deshabilitado para coordinador', async ({ page }) => {
    await mockReport(page, { complete: false });
    await seedSession(page, CLAIMS_COORD);
    await page.goto(`/reporte/${DIAG}`);

    await expect(page.getByTestId('report-detail-page')).toBeVisible();
    await expect(page.getByTestId('report-matrix')).toBeVisible();
    await expect(page.getByTestId('report-emitible-badge')).toHaveText('9/10');
    await expect(page.getByTestId('report-missing')).toContainText('Cartera de alternativas');
    await expect(page.getByTestId('report-emit')).toBeDisabled();
    await expect(page.getByTestId('report-nom-legend')).toContainText('NOM-151');
    await expect(page.getByTestId('report-consolidado')).toBeVisible();
    await expect(page.getByTestId('report-history')).toContainText('MDOHI-2026-001-R1');
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('report-export-csv').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('reporte-consolidado');
  });

  test('10/10: emitir EF-07, folio -R1 y descarga', async ({ page }) => {
    const state = await mockReport(page, { complete: true, r5Closed: true });
    await seedSession(page, CLAIMS_COORD);
    await page.goto(`/reporte/${DIAG}`);

    await expect(page.getByTestId('report-emitible-badge')).toHaveText('10/10');
    await expect(page.getByTestId('report-emit')).toBeEnabled();
    await page.getByTestId('report-emit').click();
    await expect(page.getByTestId('report-notice')).toContainText('MDOHI-2026-0001-R1');
    expect(state.efCalls.some((call) => call.action === 'emit')).toBe(true);
    await expect(page.getByTestId('report-download')).toBeVisible();
    await expect(page.getByTestId('report-download-link')).toHaveAttribute('href', PDF_URL);
    await expect(page.getByTestId('report-download-link')).toContainText('Descargar PDF');
  });

  test('reportado: GET re-prefirma URL al recargar y no re-emite', async ({ page }) => {
    const state = await mockReport(page, { complete: true, estado: 'reportado' });
    await seedSession(page, CLAIMS_COORD);
    await page.goto(`/reporte/${DIAG}`);

    await expect(page.getByTestId('report-download')).toBeVisible();
    await expect(page.getByTestId('report-download-link')).toHaveAttribute('href', PDF_URL);
    expect(state.efCalls.some((call) => call.action === 'report')).toBe(true);
    await expect(page.getByTestId('report-emit')).toBeDisabled();
  });


  test('checklist de aceptación incompleto: Emitir deshabilitado', async ({ page }) => {
    await mockReport(page, { complete: true, acceptanceComplete: false });
    await seedSession(page, CLAIMS_COORD);
    await page.goto(`/reporte/${DIAG}`);

    await expect(page.getByTestId('report-acceptance')).toBeVisible();
    await expect(page.getByTestId('report-acceptance')).toContainText('12/13');
    await expect(page.getByTestId('report-emit')).toBeDisabled();
    await expect(page.getByTestId('report-acceptance-acc_13')).toHaveText('Marcar');
  });

  test('GATE_REPORTE_INCOMPLETO en emisión: lista de faltantes y sin cambio de estado', async ({ page }) => {
    const state = await mockReport(page, {
      complete: true,
      emitStatus: 409,
      emitBody: {
        error: {
          code: 'GATE_REPORTE_INCOMPLETO',
          message: 'La matriz no está completa.',
          details: { faltantes: ['Cartera de alternativas'] },
        },
      },
    });
    await seedSession(page, CLAIMS_COORD);
    await page.goto(`/reporte/${DIAG}`);

    await page.getByTestId('report-emit').click();
    await expect(page.getByTestId('report-error')).toBeVisible();
    await expect(page.getByTestId('report-error')).toContainText('matriz no está completa');
    await expect(page.getByTestId('report-error-missing')).toContainText('Cartera de alternativas');
    await expect(page.getByTestId('report-download')).toHaveCount(0);
    expect(state.efCalls.some((call) => call.action === 'emit')).toBe(true);
  });

  test('equipo: sin botón de emisión', async ({ page }) => {
    await mockReport(page, { complete: true });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/reporte/${DIAG}`);

    await expect(page.getByTestId('report-emit')).toHaveCount(0);
    await expect(page.getByTestId('report-matrix')).toBeVisible();
  });

  test('fotos p10: subir 1 foto vía EF-08 y registrar en photo_log', async ({ page }) => {
    const state = await mockReport(page, { complete: false });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/reporte/${DIAG}`);

    await expect(page.getByTestId('report-photo-count')).toHaveText('0/8');
    await page.getByTestId('report-photo-entry').selectOption(V_ENTRIES[0].id);
    await page.getByTestId('report-photo-file').setInputFiles(photoFile());
    await expect(page.getByTestId('report-notice')).toContainText('Foto registrada');
    expect(state.photoPosts[0]).toMatchObject({ entry_id: V_ENTRIES[0].id, document_id: DOC_ID });
    await expect(page.getByTestId('report-photo-count')).toHaveText('1/8');
  });

  test('observador: sin emisión ni carga de fotos', async ({ page }) => {
    await mockReport(page, { complete: true, role: 'observador' });
    await seedSession(page, CLAIMS_OBSERVADOR);
    await page.goto(`/reporte/${DIAG}`);

    await expect(page.getByTestId('report-emit')).toHaveCount(0);
    await expect(page.getByTestId('report-photo-file')).toHaveCount(0);
    await expect(page.getByTestId('report-matrix')).toBeVisible();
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
    await seedSession(page, CLAIMS_COORD);
    await page.goto('/reporte');

    await expect(page.getByText('Sin diagnósticos visibles')).toBeVisible();
    await page.context().setOffline(true);
    await expect(page.locator('[data-report-state="offline"]')).toBeVisible();
    await page.context().setOffline(false);
  });

  test('NOM-151 habilitado: solicita constancia y muestra folio', async ({ page }) => {
    await mockReport(page, {
      complete: true,
      estado: 'reportado',
      nom151Enabled: true,
    });
    await seedSession(page, CLAIMS_COORD);
    await page.goto(`/reporte/${DIAG}`);
    await expect(page.getByTestId('report-detail-page')).toBeVisible();
    await expect(page.getByTestId('report-nom151-request')).toBeEnabled();
    await page.getByTestId('report-nom151-request').click();
    await expect(page.getByTestId('report-nom151-notice')).toContainText('NOM151-MOCK-TEST');
  });

});
