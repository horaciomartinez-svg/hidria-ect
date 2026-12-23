import { test, expect, type Page, type Route } from '@playwright/test';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { AUTH_STORAGE_KEY, DIAGNOSTIC_ID, ORG_ID, sessionFor } from './support/session';

/**
 * Genera capturas sintéticas para la Guía del Usuario (F3-04 documental).
 * Sólo usa el Supabase ficticio `test.invalid` con respuestas mock; nunca toca
 * `zucalshlfcxejpukshxl` ni escribe datos remotos.
 */

const COMPANY_ID = 'b1000000-0000-4000-8000-000000000001';
const DOC_ID = 'd9000000-0000-4000-8000-000000000001';
const OUT = 'docs/guia_usuario/capturas';

const CLAIMS = {
  sub: 'a1000000-0000-4000-8000-000000000001',
  email: 'coordinacion@sintetico.invalid',
  organization_id: ORG_ID,
  tenant_id: ORG_ID,
  global_role: 'coordinador_srhds',
};

const DIAG = {
  id: DIAGNOSTIC_ID,
  organization_id: ORG_ID,
  folio: 'MDOHI-2026-001',
  company_id: COMPANY_ID,
  tipo: 'inicial',
  fecha_inicio: '2026-01-01',
  fecha_fin: '2026-02-12',
  fase_actual: 6,
  estado: 'activo',
  ivoh_actual: 7.4,
  index_version_id: 'e1000000-0000-4000-8000-000000000001',
  brecha_pct: 8.2,
  avance_pct: 72,
  proximo_hito: 'R1 · 2026-12-10',
  semaforo_atraso: 'amarillo',
  semaforo_estado: 'riesgo_atraso',
  cat_estado: 'validado_r2',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  companies: { razon_social: 'Empresa Demostración, S.A. de C.V.' },
};

const COMPANY = {
  id: COMPANY_ID,
  organization_id: ORG_ID,
  razon_social: 'Empresa Demostración, S.A. de C.V.',
  nombre_planta: 'Planta Norte',
  giro: 'maquiladora',
  municipio: 'Victoria',
  organismo_operador: 'COMAPA',
  empleados: 240,
  created_at: '2026-01-01T00:00:00Z',
};

const MATRIX = Array.from({ length: 10 }, (_, i) => ({
  orden: i + 1,
  nombre: [
    'Documentación básica', 'CAT', 'IIH', 'Cadena de custodia', 'BHE',
    'Laboratorio', 'Bitácoras', 'IVOH', 'Cartera de alternativas', 'Registro fotográfico',
  ][i],
  verificado_en: i < 7 ? 'R1..V2' : 'R4/R5',
  ok: true,
  reporte_emitible: true,
}));

function objectOrArray(route: Route, data: unknown[]) {
  const accept = route.request().headers()['accept'] ?? '';
  const body = accept.includes('pgrst.object') ? (data[0] ?? null) : data;
  return route.fulfill({
    status: 200,
    contentType: 'application/json',
    headers: { 'content-range': `0-${Math.max(0, data.length - 1)}/${data.length}` },
    body: JSON.stringify(body),
  });
}

async function mockInstitutional(page: Page) {
  await page.route('**test.invalid/**', (route) => route.abort());
  await page.route('**/auth/v1/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
  );
  await page.route('**/rest/v1/**', (route) => {
    const url = route.request().url();
    if (route.request().method() === 'HEAD') {
      return route.fulfill({ status: 200, headers: { 'content-range': '0-0/0' }, body: '' });
    }
    if (url.includes('/rpc/fn_completeness')) return objectOrArray(route, MATRIX);
    if (url.includes('/rpc/fn_m13_dashboard')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true, k: 3, generado_en: '2026-12-05T18:00:00Z',
          diagnosticos_totales: 12, diagnosticos_reportados: 9,
          cap01: [
            { municipio: 'Victoria', sector: 'maquiladora', diagnosticos: 5, reportados: 4, dias_cierre_prom: 38, ivoh_prom: 6.8, brecha_prom: 18 },
            { municipio: 'Reynosa', sector: 'manufacturera', diagnosticos: 4, reportados: 3, dias_cierre_prom: 42, ivoh_prom: 7.2, brecha_prom: 14 },
          ],
          cap02: { suprimido: false, caudal_evaluado_lps: 48.5, volumen_reuso_m3_anio: 12500, brecha_bhe_pct: 16, ivoh_verde: 4, ivoh_amarillo: 3, ivoh_rojo: 1 },
          cap03: { suprimido: false, parametros_conformes: 34, parametros_no_conformes: 4, parametros_no_aplica: 2, tasa_conformidad_pct: 89.5, alternativas_r4_validadas: 7 },
          cap04: { suprimido: false, quiz_aprobados: 8, insignias_ob3_emitidas: 5, constancias_nom151: 3, registros_auditables_sign: 9 },
        }),
      });
    }
    if (url.includes('/rpc/fn_avance_plan')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '66.7' });
    }
    if (url.includes('/rpc/')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    }
    if (url.includes('/rest/v1/profiles')) {
      return objectOrArray(route, [{ user_id: CLAIMS.sub, full_name: 'Coordinación SRHDS', email: CLAIMS.email, global_role: 'coordinador_srhds', organization_id: ORG_ID }]);
    }
    if (url.includes('/rest/v1/organizations')) {
      return objectOrArray(route, [{ id: ORG_ID, nombre: 'SDFI – SRHDS', org_type: 'srhds' }]);
    }
    if (url.includes('/rest/v1/project_members')) {
      return objectOrArray(route, [{ diagnostic_id: DIAGNOSTIC_ID, user_id: CLAIMS.sub, organization_id: ORG_ID, role: 'coordinador' }]);
    }
    if (url.includes('/rest/v1/course_modules')) {
      return objectOrArray(route, [
        { orden: 1, titulo: 'Fundamentos de la MD-OHI', materiales: [{ tipo: 'video', titulo: 'Introducción' }] },
        { orden: 2, titulo: 'Balance hídrico y IVOH', materiales: [{ tipo: 'pdf', titulo: 'Guía de captura' }] },
        { orden: 3, titulo: 'Plan de Acción y reporte', materiales: [{ tipo: 'pdf', titulo: 'Plantilla' }] },
      ]);
    }
    if (url.includes('/rest/v1/open_badges')) return objectOrArray(route, []);
    if (url.includes('/rest/v1/companies')) return objectOrArray(route, [COMPANY]);
    if (url.includes('/rest/v1/v_diagnostic_atraso')) return objectOrArray(route, [DIAG]);
    if (url.includes('/rest/v1/diagnostics')) return objectOrArray(route, [DIAG]);
    if (url.includes('/rest/v1/document_checklist_items')) {
      return objectOrArray(route, []);
    }
    if (url.includes('/rest/v1/report_emissions')) {
      return objectOrArray(route, [{ id: 'ee000000-0000-4000-8000-000000000001', revision: 1, folio: 'MDOHI-2026-001-R1', document_id: DOC_ID, emitido_en: '2026-12-05T18:00:00Z', matriz: MATRIX }]);
    }
    if (url.includes('/rest/v1/signatures')) return objectOrArray(route, []);
    if (url.includes('/rest/v1/v_action_plan_gantt')) {
      return objectOrArray(route, [
        { id: 'aa000000-0000-4000-8000-000000000001', accion: 'Instalar medidores de caudal', responsable: 'Empresa', estado: 'completada', orden: 1, hito: 'R1', dependencia_tipo: 'FS', depende_de: null, linea_base_inicio: '2026-01-01', linea_base_fin: '2026-01-10', fecha_inicio_actual: '2026-01-01', fecha_fin_actual: '2026-01-10', fecha_reprogramada: null },
        { id: 'aa000000-0000-4000-8000-000000000002', accion: 'Capacitar al equipo operativo', responsable: 'SRHDS', estado: 'en_curso', orden: 2, hito: 'R2', dependencia_tipo: 'SS', depende_de: 'aa000000-0000-4000-8000-000000000001', linea_base_inicio: '2026-01-08', linea_base_fin: '2026-01-20', fecha_inicio_actual: '2026-01-10', fecha_fin_actual: '2026-01-22', fecha_reprogramada: '2026-01-10' },
      ]);
    }
    return objectOrArray(route, []);
  });
}


const FACTOR_META = [
  { factor_code: 'F1', nombre: 'Medición, datos y balance hídrico', peso: 0.15 },
  { factor_code: 'F2', nombre: 'Intensidad y eficiencia del uso del agua', peso: 0.2 },
  { factor_code: 'F3', nombre: 'Cumplimiento normativo y gestión regulatoria', peso: 0.2 },
  { factor_code: 'F4', nombre: 'Potencial de circularidad y reúso', peso: 0.2 },
  { factor_code: 'F5', nombre: 'Infraestructura y estado de los activos', peso: 0.15 },
  { factor_code: 'F6', nombre: 'Gobernanza, capacidades y compromiso', peso: 0.1 },
] as const;

const IVOH_QUESTIONS = FACTOR_META.flatMap((factor, factorIndex) =>
  Array.from({ length: factorIndex === 1 || factorIndex === 3 || factorIndex === 4 ? 8 : factorIndex === 5 ? 6 : 7 }, (_, index) => ({
    id: `q-${factor.factor_code}-${index + 1}`,
    code: `P${factorIndex + 1}.${index + 1}`,
    factor: factor.factor_code,
    orden: index + 1,
    texto: `Pregunta ${factorIndex + 1}.${index + 1} sobre ${factor.nombre.toLowerCase()}.`,
    rubrica_02: 'Incipiente: sin práctica formalizada ni evidencia verificable.',
    rubrica_35: 'Básico: práctica parcial con evidencia incompleta.',
    rubrica_68: 'Consolidado: práctica documentada y verificada en campo.',
    rubrica_910: 'Referente: práctica medida, conciliada y replicable.',
    version: 'v1',
    activo: true,
  })),
);

const IVOH_ANSWERS = IVOH_QUESTIONS.slice(0, 9).map((question, index) => ({
  diagnostic_id: DIAGNOSTIC_ID,
  question_id: question.id,
  score: index < 3 ? 7 : 6,
  evidence: `DOC-${String(index + 1).padStart(3, '0')} · evidencia sintética`,
}));

const ACCEPTANCE_ITEMS = [
  'Portada y firmas', 'Objeto y alcance', 'Resumen ejecutivo', 'Antecedentes', 'Análisis sectorial',
  'Metodología', 'Balance hídrico', 'Laboratorio', 'Cumplimiento normativo', 'Evaluación IVOH',
  'Conclusiones', 'Plan de Acción', 'Anexos',
].map((label, index) => ({ check_code: `acc_${index + 1}`, label, orden: index + 1 }));

async function mockGuiaExtras(page: Page) {
  await page.route('**/rest/v1/v_ivoh_questions**', (route) => objectOrArray(route, IVOH_QUESTIONS));
  await page.route('**/rest/v1/ivoh_answers**', (route) => objectOrArray(route, IVOH_ANSWERS));
  await page.route('**/rest/v1/ivoh_r4_checks**', (route) => objectOrArray(route, []));
  await page.route('**/rest/v1/water_balances**', (route) => objectOrArray(route, [{ id: 'bhe-demo', estado: 'validado_r3' }]));
  await page.route('**/rest/v1/ivoh_area_factors**', (route) => objectOrArray(route, FACTOR_META));
  await page.route('**/rest/v1/ivoh_evaluations**', (route) => objectOrArray(route, []));
  await page.route('**/rest/v1/v_ivoh_score**', (route) => route.fulfill({ status: 204, body: '' }));
  await page.route('**/rest/v1/logbook_entries**', (route) => objectOrArray(route, [
    { id: 'r4-demo', clave: 'R4', folio: 'BIT-R4-001', estado: 'cerrada' },
    { id: 'v1-demo', clave: 'V1', folio: 'BIT-V1-001', estado: 'cerrada' },
  ]));
  await page.route('**/rest/v1/report_acceptance_items**', (route) => objectOrArray(route, ACCEPTANCE_ITEMS));
  await page.route('**/rest/v1/report_acceptance_checks**', (route) => objectOrArray(route, ACCEPTANCE_ITEMS.slice(0, 11).map((item) => ({ ...item, checked_by: CLAIMS.sub, checked_at: '2026-02-10T00:00:00Z', note: null }))));
  await page.route('**/rest/v1/reference_sources**', (route) => objectOrArray(route, [
    { id: 1, fuente: 'SCIAN', dependencia: 'INEGI', url: 'https://www.inegi.org.mx', seccion_tdr: '5.8', uso_recomendado: 'Clasificar la actividad' },
    { id: 2, fuente: 'SINA', dependencia: 'CONAGUA', url: 'https://sinav30.conagua.gob.mx', seccion_tdr: '5.8', uso_recomendado: 'Contexto hídrico' },
  ]));
  await page.route('**/functions/v1/ef-06-ivoh/**', (route) => {
    const factors = FACTOR_META.map((factor) => {
      const questions = IVOH_QUESTIONS.filter((question) => question.factor === factor.factor_code);
      const answers = IVOH_ANSWERS.filter((answer) => questions.some((question) => question.id === answer.question_id));
      const complete = answers.length === questions.length;
      return {
        factor_code: factor.factor_code,
        factor_nombre: factor.nombre,
        peso: factor.peso,
        preguntas_totales: questions.length,
        preguntas_calificadas: answers.length,
        puntos_obtenidos: answers.reduce((sum, answer) => sum + answer.score, 0),
        puntos_maximos: questions.length * 10,
        calificacion: complete ? 6.4 : null,
        completo: complete,
      };
    });
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ diagnostic_id: DIAGNOSTIC_ID, factores: factors, ivoh: null, respondidas: IVOH_ANSWERS.length, total: 44 }),
    });
  });
}

const SHOTS: Array<{ path: string; file: string; scrollTo?: string }> = [
  { path: '/', file: 'guia-01-dashboard.png' },
  { path: '/empresas/nueva', file: 'guia-02-empresa-form.png' },
  { path: '/diagnosticos', file: 'guia-03-diagnosticos.png' },
  { path: `/diagnosticos/${DIAGNOSTIC_ID}`, file: 'guia-04-diagnostico-detalle.png' },
  { path: '/checklist', file: 'guia-05-checklist.png' },
  { path: '/cat', file: 'guia-06-cat.png' },
  { path: '/iih', file: 'guia-07-iih.png' },
  { path: '/bhe', file: 'guia-08-bhe.png' },
  { path: '/ivoh', file: 'guia-09-ivoh-list.png' },
  { path: `/ivoh/${DIAGNOSTIC_ID}`, file: 'guia-10-ivoh-wizard.png' },
  { path: `/ivoh/${DIAGNOSTIC_ID}`, file: 'guia-11-ivoh-checklist.png', scrollTo: 'section[aria-labelledby="ivoh-checklist"]' },
  { path: '/bitacora', file: 'guia-12-bitacora.png' },
  { path: '/muestras', file: 'guia-13-muestras.png' },
  { path: `/reporte/${DIAGNOSTIC_ID}`, file: 'guia-14-reporte.png' },
  { path: `/reporte/${DIAGNOSTIC_ID}`, file: 'guia-15-reporte-aceptacion.png', scrollTo: '[data-testid="report-acceptance"]' },
  { path: `/plan/${DIAGNOSTIC_ID}`, file: 'guia-16-plan.png' },
  { path: `/plan/${DIAGNOSTIC_ID}`, file: 'guia-17-plan-editor.png', scrollTo: '[data-testid="plan-ficha-editor"]' },
  { path: '/aula', file: 'guia-18-aula.png' },
  { path: '/informes', file: 'guia-19-indicadores.png' },
];

const ALL_IVOH_ANSWERS = IVOH_QUESTIONS.map((question, index) => ({
  diagnostic_id: DIAGNOSTIC_ID,
  question_id: question.id,
  score: index % 3 === 0 ? 8 : index % 3 === 1 ? 6 : 5,
  evidence: `DOC-${String(index + 1).padStart(3, '0')} · evidencia sintética`,
}));

test.describe('Guía del Usuario — capturas sintéticas', () => {
  test('login', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/login');
    await page.waitForTimeout(1200);
    await page.evaluate(() => { document.documentElement.style.zoom = '1.5'; });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/guia-00-login.png`, fullPage: false });
  });

  for (const shot of SHOTS) {
    test(`captura ${shot.file}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await mockInstitutional(page);
      await mockGuiaExtras(page);
      await page.addInitScript(
        ({ key, value }) => window.localStorage.setItem(key, value),
        { key: AUTH_STORAGE_KEY, value: JSON.stringify(sessionFor(CLAIMS)) },
      );
      await page.goto(shot.path);
      await page.waitForTimeout(1400);
      if (shot.scrollTo) {
        await page.locator(shot.scrollTo).screenshot({ path: `${OUT}/${shot.file}` });
      } else {
        await page.screenshot({ path: `${OUT}/${shot.file}`, fullPage: false });
      }
    });
  }

  test('captura post-R4', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockInstitutional(page);
    await mockGuiaExtras(page);
    await page.route('**/rest/v1/ivoh_answers**', (route) => objectOrArray(route, ALL_IVOH_ANSWERS));
    await page.route('**/rest/v1/ivoh_r4_checks**', (route) => objectOrArray(route, [
      'coherencia_puntaje_rubrica', 'contradicciones_entre_preguntas', 'coincidencia_traslado',
      'consistencia_ivoh_perfil', 'datos_generales',
    ].map((code) => ({ diagnostic_id: DIAGNOSTIC_ID, check_code: code, checked_by: CLAIMS.sub, checked_at: '2026-02-10T00:00:00Z', note: null }))));
    await page.route('**/rest/v1/ivoh_evaluations**', (route) => objectOrArray(route, FACTOR_META.map((factor) => ({ factor_code: factor.factor_code, estado: 'validado_r4' }))));
    await page.route('**/rest/v1/v_ivoh_score**', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        diagnostic_id: DIAGNOSTIC_ID, version_id: 'v1', ivoh: 5.8, semaforo: 'amarillo', semaforo_label: 'En desarrollo',
        por_factor: [], serie_factores: { F1: 6, F2: 5, F3: 6, F4: 6, F5: 6, F6: 5 },
      }),
    }));
    await page.route('**/functions/v1/ef-06-ivoh/**', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ diagnostic_id: DIAGNOSTIC_ID, factores: [], ivoh: 5.8, respondidas: 44, total: 44 }),
    }));
    await page.addInitScript(
      ({ key, value }) => window.localStorage.setItem(key, value),
      { key: AUTH_STORAGE_KEY, value: JSON.stringify(sessionFor(CLAIMS)) },
    );
    await page.goto(`/ivoh/${DIAGNOSTIC_ID}`);
    await page.waitForTimeout(1600);
    await page.screenshot({ path: `${OUT}/guia-20-post-r4.png`, fullPage: false });
  });

  test('captura PWA instalación (guia-21)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockInstitutional(page);
    await page.addInitScript(
      ({ key, value }) => window.localStorage.setItem(key, value),
      { key: AUTH_STORAGE_KEY, value: JSON.stringify(sessionFor(CLAIMS)) },
    );
    await page.goto('/acerca');
    const section = page.locator('section[aria-labelledby="instalar-titulo"]');
    await expect(section).toBeVisible();

    // Simula el evento nativo de Chrome sin instalar nada; la app lo captura y
    // habilita el botón real «Instalar HIDRIA» (no se inyecta HTML).
    await page.evaluate(() => {
      const event = new Event('beforeinstallprompt', { cancelable: true });
      Object.defineProperty(event, 'prompt', { value: async () => undefined });
      Object.defineProperty(event, 'userChoice', {
        value: Promise.resolve({ outcome: 'accepted' }),
      });
      window.dispatchEvent(event);
    });

    await expect(page.locator('[data-install-state="available"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Instalar HIDRIA' })).toBeEnabled();
    await expect(section).toContainText('Preparar almacenamiento sin conexión');
    await section.screenshot({ path: `${OUT}/guia-21-pwa-install.png` });
  });

  test('captura PWA actualización (guia-22)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockInstitutional(page);
    await page.addInitScript(
      ({ key, value }) => window.localStorage.setItem(key, value),
      { key: AUTH_STORAGE_KEY, value: JSON.stringify(sessionFor(CLAIMS)) },
    );

    // Se intentó `page.route('**/sw.js')`, pero Playwright no intercepta el fetch del
    // Service Worker al comprobar actualización. Técnica estable: servidor estático
    // temporal sobre `app/dist` que sirve una copia de `sw.js` con bytes distintos;
    // la app sigue registrando y detectando el SW real (el banner lo renderiza la app).
    const distDir = resolve(process.cwd(), 'app/dist');
    const originalSw = readFileSync(resolve(distDir, 'sw.js'), 'utf8');
    let swBody = originalSw;
    const mime: Record<string, string> = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.mjs': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.webmanifest': 'application/manifest+json',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.ico': 'image/x-icon',
      '.woff2': 'font/woff2',
    };
    const server = createServer((request, response) => {
      const pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname);
      if (pathname === '/sw.js') {
        response.writeHead(200, {
          'content-type': 'application/javascript; charset=utf-8',
          'cache-control': 'no-store',
          'service-worker-allowed': '/',
        });
        response.end(swBody);
        return;
      }
      const filePath = resolve(distDir, `.${pathname}`);
      const isFile = existsSync(filePath) && pathname !== '/';
      const target = isFile ? filePath : resolve(distDir, 'index.html');
      response.writeHead(200, {
        'content-type': mime[extname(target)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
      });
      response.end(readFileSync(target));
    });
    await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      await page.goto(baseUrl);
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });

      swBody = `${originalSw}\n// e2e-guia-22 synthetic update ${Date.now()}\n`;
      await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready;
        await registration.update();
      });

      const banner = page.locator('[data-pwa-update="true"]');
      await expect(banner).toContainText('Hay una versión nueva de HIDRIA', { timeout: 15000 });
      await expect(banner).toContainText('Actualizar ahora');
      await expect(banner).toContainText('Después');
      await page.screenshot({ path: `${OUT}/guia-22-pwa-update.png`, fullPage: false });
      test.info().annotations.push({
        type: 'pwa-update-technique',
        description: 'proxy estático temporal sobre app/dist con /sw.js de bytes distintos + registration.update()',
      });
    } finally {
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    }
  });

  test('captura notificaciones abiertas (guia-23)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockInstitutional(page);
    const notifications = [
      {
        id: 3,
        kind: 'hito',
        payload: { title: 'Fase 4 iniciada', body: 'El diagnóstico avanzó a la fase de cartera y plan.' },
        read_at: null,
        created_at: '2026-12-18T15:30:00Z',
      },
      {
        id: 2,
        kind: 'validacion',
        payload: { title: 'BHE validado en R3', body: 'El balance hídrico quedó validado; el gate F5 está desbloqueado.' },
        read_at: null,
        created_at: '2026-12-18T12:10:00Z',
      },
      {
        id: 1,
        kind: 'firma',
        payload: { title: 'Reporte R1 emitido', body: 'El Reporte de Diagnóstico está listo para descarga.' },
        read_at: null,
        created_at: '2026-12-18T09:00:00Z',
      },
    ];
    await page.route('**/rest/v1/notifications**', (route) => {
      const method = route.request().method();
      const headers = {
        'access-control-allow-origin': '*',
        'access-control-expose-headers': 'content-range',
        'content-range': '0-2/3',
      };
      if (method === 'HEAD') {
        return route.fulfill({ status: 200, headers, body: '' });
      }
      if (method === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers,
          body: JSON.stringify(notifications),
        });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', headers, body: '[]' });
    });
    await page.addInitScript(
      ({ key, value }) => {
        window.localStorage.setItem(key, value);
        window.localStorage.setItem('hidria:pwa-offline-ready-ack', '1');
      },
      { key: AUTH_STORAGE_KEY, value: JSON.stringify(sessionFor(CLAIMS)) },
    );
    await page.goto('/');
    await expect(page.getByTestId('notifications')).toBeVisible();
    await expect(page.getByTestId('notifications-unread')).toHaveText('3');
    await page.getByTestId('notifications-summary').click();
    const panel = page.getByTestId('notifications-panel');
    await expect(panel).toBeVisible();
    await expect(page.getByTestId('notification-3')).toContainText('Fase 4 iniciada');
    await expect(page.getByTestId('notification-2')).toContainText('BHE validado en R3');
    await expect(page.getByTestId('notification-1')).toContainText('Reporte R1 emitido');
    await page.screenshot({ path: `${OUT}/guia-23-notificaciones.png`, fullPage: false });
  });
});
