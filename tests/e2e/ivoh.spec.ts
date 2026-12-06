import { test, expect, type Page, type Route } from '@playwright/test';
import { AUTH_STORAGE_KEY, ORG_ID, sessionFor } from './support/session';

/**
 * U3 — E2E de M8 por áreas: 44 preguntas, rúbrica, evidencia, checklist R4,
 * validación y vista inmutable post-R4. Sin red real (PostgREST/EF-06 mockeados).
 */

const DIAG = 'c1000000-0000-4000-8000-000000000001';
const VERSION = 'e1000000-0000-4000-8000-000000000001';
const COMPANY = 'Aceros del Golfo, S.A. de C.V.';
const COMPANY_ID = 'b1000000-0000-4000-8000-000000000001';
const FICHA = 'd4000000-0000-4000-8000-000000000001';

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

const FACTOR_META = [
  { factor_code: 'F1', nombre: 'Medición, datos y balance hídrico', peso: 0.15, preguntas_esperadas: 7 },
  { factor_code: 'F2', nombre: 'Intensidad y eficiencia del uso del agua', peso: 0.2, preguntas_esperadas: 8 },
  { factor_code: 'F3', nombre: 'Cumplimiento normativo y gestión regulatoria', peso: 0.2, preguntas_esperadas: 7 },
  { factor_code: 'F4', nombre: 'Potencial de circularidad y reúso', peso: 0.2, preguntas_esperadas: 8 },
  { factor_code: 'F5', nombre: 'Infraestructura y estado de los activos hídricos', peso: 0.15, preguntas_esperadas: 8 },
  { factor_code: 'F6', nombre: 'Gobernanza, capacidades y compromiso organizacional', peso: 0.1, preguntas_esperadas: 6 },
] as const;

const QUESTIONS = FACTOR_META.flatMap((factor) =>
  Array.from({ length: factor.preguntas_esperadas }, (_, index) => ({
    id: `q-${factor.factor_code}-${index + 1}`,
    code: `P${factor.factor_code.slice(1)}.${index + 1}`,
    factor: factor.factor_code,
    orden: index + 1,
    texto: `Pregunta sintética ${factor.factor_code}.${index + 1} para E2E`,
    rubrica_02: 'Incipiente: sin evidencia demostrable.',
    rubrica_35: 'Básico: práctica parcial.',
    rubrica_68: 'Consolidado: práctica documentada.',
    rubrica_910: 'Referente: práctica verificada y replicable.',
    version: 'v1',
    activo: true,
  })),
);

const CHECK_CODES = [
  'coherencia_puntaje_rubrica',
  'contradicciones_entre_preguntas',
  'coincidencia_traslado',
  'consistencia_ivoh_perfil',
  'datos_generales',
] as const;

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,PUT,OPTIONS',
  'access-control-allow-headers': 'authorization,apikey,content-type,idempotency-key,prefer,accept',
};

function json(route: Route, status: number, body: unknown) {
  return route.fulfill({ status, contentType: 'application/json', headers: CORS_HEADERS, body: JSON.stringify(body) });
}

async function seedSession(page: Page, claims: Record<string, unknown>) {
  await page.addInitScript(
    ({ key, value }) => window.localStorage.setItem(key, value),
    { key: AUTH_STORAGE_KEY, value: JSON.stringify(sessionFor(claims)) },
  );
}

interface Answer {
  diagnostic_id: string;
  question_id: string;
  score: number;
  evidence: string;
}

interface MockState {
  role: string;
  answers: Answer[];
  checks: Array<{ diagnostic_id: string; check_code: string; checked_by: string; checked_at: string; note: null }>;
  validated: boolean;
  bheReady: boolean;
  saveCalls: Array<Record<string, unknown>>;
  validateCalls: Array<Record<string, unknown>>;
}

function factorDetail(state: MockState) {
  return FACTOR_META.map((factor) => {
    const questions = QUESTIONS.filter((question) => question.factor === factor.factor_code);
    const rows = state.answers.filter((answer) => questions.some((question) => question.id === answer.question_id));
    const complete = rows.length === questions.length;
    const sum = rows.reduce((total, row) => total + Number(row.score), 0);
    return {
      factor_code: factor.factor_code,
      factor_nombre: factor.nombre,
      peso: factor.peso,
      preguntas_totales: questions.length,
      preguntas_calificadas: rows.length,
      puntos_obtenidos: sum,
      puntos_maximos: questions.length * 10,
      calificacion: complete ? Number((sum / questions.length).toFixed(1)) : null,
      completo: complete,
    };
  });
}

function scoreFixture() {
  return {
    diagnostic_id: DIAG,
    version_id: VERSION,
    ivoh: 5.8,
    semaforo: 'amarillo',
    semaforo_label: 'En desarrollo',
    por_factor: factorDetail({ answers: [], checks: [], role: 'equipo', validated: true, saveCalls: [], validateCalls: [] }).map((factor) => ({
      factor_code: factor.factor_code,
      peso: factor.peso,
      puntaje: factor.peso === 0.2 ? 4.5 : factor.peso === 0.15 ? 6 : 5,
      aportacion: 0,
    })),
    serie_factores: { F1: 6.0, F2: 4.5, F3: 7.0, F4: 5.5, F5: 6.5, F6: 5.0 },
  };
}

async function mockIvoh(page: Page, overrides: Partial<MockState> = {}): Promise<MockState> {
  const state: MockState = {
    role: 'equipo',
    answers: [],
    checks: [],
    validated: false,
    bheReady: true,
    saveCalls: [],
    validateCalls: [],
    ...overrides,
  };

  await page.route('**test.invalid/**', (route) => route.abort());
  await page.route('**/auth/v1/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.route('**/rest/v1/profiles**', (route) => route.abort());
  await page.route('**/rest/v1/organizations**', (route) => route.abort());
  await page.route('**/rest/v1/project_members**', (route) =>
    json(route, 200, [{ diagnostic_id: DIAG, role: state.role, user_id: 'x' }]),
  );
  await page.route('**/rest/v1/diagnostics**', (route) => {
    const body = {
      id: DIAG,
      folio: 'MDOHI-2026-0001',
      company_id: COMPANY_ID,
      fase_actual: 5,
      index_version_id: VERSION,
      ivoh_actual: state.validated ? 5.8 : null,
      companies: { razon_social: COMPANY },
    };
    return json(route, 200, route.request().url().includes('id=eq.') ? body : [body]);
  });
  await page.route('**/rest/v1/v_ivoh_questions**', (route) => json(route, 200, QUESTIONS));
  await page.route('**/rest/v1/ivoh_answers**', (route) =>
    json(route, 200, state.answers.map((answer) => ({ diagnostic_id: DIAG, ...answer }))),
  );
  await page.route('**/rest/v1/rpc/fn_mark_ivoh_check**', (route) => {
    const body = JSON.parse(route.request().postData() ?? '{}') as { p_check_code: string };
    if (!state.checks.some((check) => check.check_code === body.p_check_code)) {
      state.checks.push({
        diagnostic_id: DIAG,
        check_code: body.p_check_code,
        checked_by: CLAIMS_EQUIPO.sub,
        checked_at: new Date().toISOString(),
        note: null,
      });
    }
    return json(route, 200, { ok: true, data: { diagnostic_id: DIAG, check_code: body.p_check_code } });
  });
  await page.route('**/rest/v1/ivoh_r4_checks**', (route) => {
    if (route.request().method() === 'POST') {
      const body = JSON.parse(route.request().postData() ?? '{}') as { check_code: string };
      if (!state.checks.some((check) => check.check_code === body.check_code)) {
        state.checks.push({
          diagnostic_id: DIAG,
          check_code: body.check_code,
          checked_by: CLAIMS_EQUIPO.sub,
          checked_at: new Date().toISOString(),
          note: null,
        });
      }
      return route.fulfill({ status: 201, headers: CORS_HEADERS, body: '' });
    }
    return json(route, 200, state.checks);
  });
  await page.route('**/rest/v1/logbook_entries**', (route) =>
    json(route, 200, [{ id: FICHA, folio: 'BIT-R4-001', clave: 'R4', estado: 'cerrada', fecha: '2026-02-10' }]),
  );
  await page.route('**/rest/v1/water_balances**', (route) => json(route, 200, state.bheReady ? [{ id: 'bhe-1', estado: 'validado_r3' }] : []));
  await page.route('**/rest/v1/ivoh_area_factors**', (route) => json(route, 200, FACTOR_META));
  await page.route('**/rest/v1/ivoh_evaluations**', (route) =>
    json(route, 200, state.validated ? FACTOR_META.map((factor) => ({ factor_code: factor.factor_code, estado: 'validado_r4' })) : []),
  );
  await page.route('**/rest/v1/v_ivoh_score**', (route) =>
    state.validated ? json(route, 200, scoreFixture()) : route.fulfill({ status: 204, headers: CORS_HEADERS }),
  );
  await page.route('**/functions/v1/ef-06-ivoh/ivoh/**', async (route) => {
    const url = route.request().url();
    if (url.endsWith('/factor-detail')) {
      const factors = factorDetail(state);
      const complete = factors.every((factor) => factor.completo);
      return json(route, 200, {
        diagnostic_id: DIAG,
        factores: factors,
        ivoh: complete ? 5.8 : null,
        respondidas: state.answers.length,
        total: 44,
      });
    }
    if (url.endsWith('/save-answer')) {
      const body = JSON.parse(route.request().postData() ?? '{}') as { code: string; score: number; evidence: string };
      state.saveCalls.push(body);
      const question = QUESTIONS.find((item) => item.code === body.code);
      if (!question) return json(route, 422, { error: { code: 'VALIDATION_PARAMETRO_REQUERIDO', message: 'Código inválido.' } });
      state.answers = [
        ...state.answers.filter((answer) => answer.question_id !== question.id),
        { diagnostic_id: DIAG, question_id: question.id, score: body.score, evidence: body.evidence },
      ];
      return json(route, 200, { diagnostic_id: DIAG, code: body.code, answered: state.answers.length, total: 44, replayed: false });
    }
    if (url.endsWith('/score')) {
      return json(route, 404, { error: { code: 'NOT_FOUND', message: 'El puente legacy fue retirado de la UI U3.' } });
    }
    const body = JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>;
    state.validateCalls.push(body);
    if (state.answers.length !== 44) {
      return json(route, 422, { error: { code: 'VALIDATION_IVOH_INCOMPLETO', message: 'Se requieren 44/44.' } });
    }
    state.validated = true;
    return json(route, 200, { diagnostic_id: DIAG, total: 5.8, semaforo: 'amarillo', semaforo_label: 'En desarrollo', por_factor: [] });
  });
  await page.route('**test.invalid/**', (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: CORS_HEADERS })
      : route.fallback(),
  );
  return state;
}

test.describe('U3 — M8 IVOH por áreas', () => {
  test('wizard, rúbrica, 44 respuestas, 5 checks, R4 y post-R4 inmutable', async ({ page }) => {
    test.setTimeout(180_000);
    const state = await mockIvoh(page);
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/ivoh/${DIAG}`);

    await expect(page.getByTestId('ivoh-detail-page')).toBeVisible();
    await expect(page.getByTestId('ivoh-global-progress')).toHaveText('0/44 respuestas');
    await page.getByTestId('ivoh-question-P1.1').getByText('Ver rúbrica de cuatro niveles').click();
    await expect(page.getByTestId('ivoh-rubric-P1.1')).toContainText('Incipiente');
    await expect(page.getByTestId('ivoh-rubric-P1.1')).toContainText('Referente');

    let saved = 0;
    for (const factor of ['F1', 'F2', 'F3', 'F4', 'F5', 'F6']) {
      await page.getByTestId(`ivoh-tab-${factor}`).click();
      const questions = QUESTIONS.filter((question) => question.factor === factor);
      for (const question of questions) {
        await page.getByTestId(`ivoh-score-${question.code}`).selectOption('7.0');
        await page.getByTestId(`ivoh-evidence-${question.code}`).fill(`Evidencia ${question.code}`);
        await page.getByTestId(`ivoh-save-${question.code}`).click();
        saved += 1;
        await expect(page.getByTestId('ivoh-global-progress')).toHaveText(`${saved}/44 respuestas`, { timeout: 10_000 });
      }
    }

    for (const code of CHECK_CODES) {
      await page.getByTestId(`ivoh-check-${code}`).click();
      await expect(page.getByTestId(`ivoh-check-${code}`)).toHaveText('Verificada');
    }

    await page.getByTestId('ivoh-ficha').selectOption(FICHA);
    await expect(page.getByTestId('ivoh-validate-submit')).toBeEnabled();
    await page.getByTestId('ivoh-validate-submit').click();
    await expect(page.getByTestId('ivoh-post-r4')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('ivoh-total')).toHaveText('5.8');
    await expect(page.getByTestId('ivoh-semaforo')).toHaveText('En desarrollo');
    await expect(page.getByTestId('ivoh-radial')).toBeVisible();
    await expect(page.getByTestId('ivoh-validate-submit')).toHaveCount(0);
    await page.getByTestId('ivoh-tab-F1').click();
    await expect(page.getByTestId('ivoh-score-P1.1')).toBeDisabled();
    expect(state.saveCalls).toHaveLength(44);
    expect(state.validateCalls[0]).toMatchObject({ mode: 'areas', r4_logbook_id: FICHA });
  });

  test('43/44 bloquea validate-r4', async ({ page }) => {
    const answers = QUESTIONS.slice(0, 43).map((question) => ({
      diagnostic_id: DIAG,
      question_id: question.id,
      score: 7,
      evidence: `Evidencia ${question.code}`,
    }));
    await mockIvoh(page, {
      answers,
      checks: CHECK_CODES.map((code) => ({
        diagnostic_id: DIAG,
        check_code: code,
        checked_by: CLAIMS_EQUIPO.sub,
        checked_at: new Date().toISOString(),
        note: null,
      })),
    });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/ivoh/${DIAG}`);

    await expect(page.getByTestId('ivoh-global-progress')).toHaveText('43/44 respuestas');
    await expect(page.getByTestId('ivoh-validate-submit')).toBeDisabled();
    await expect(page.getByTestId('ivoh-validate-requirements')).toContainText('43/44');
  });

  test('evidencia vacía bloquea el guardado y no llama a EF-06', async ({ page }) => {
    const state = await mockIvoh(page);
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/ivoh/${DIAG}`);

    await page.getByTestId('ivoh-score-P1.1').selectOption('7.0');
    await expect(page.getByTestId('ivoh-save-P1.1')).toBeDisabled();
    await expect(page.getByTestId('ivoh-save-P1.1')).toContainText('Guardar');
    expect(state.saveCalls).toHaveLength(0);
  });

  test('post-R4 es solo lectura', async ({ page }) => {
    const answers = QUESTIONS.map((question) => ({
      diagnostic_id: DIAG,
      question_id: question.id,
      score: 7,
      evidence: `Evidencia ${question.code}`,
    }));
    await mockIvoh(page, {
      validated: true,
      answers,
      checks: CHECK_CODES.map((code) => ({
        diagnostic_id: DIAG,
        check_code: code,
        checked_by: CLAIMS_EQUIPO.sub,
        checked_at: new Date().toISOString(),
        note: null,
      })),
    });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/ivoh/${DIAG}`);

    await expect(page.getByTestId('ivoh-post-r4')).toBeVisible();
    await expect(page.getByTestId('ivoh-radial')).toBeVisible();
    await page.getByTestId('ivoh-tab-F1').click();
    await expect(page.getByTestId('ivoh-score-P1.1')).toBeDisabled();
    await expect(page.getByTestId('ivoh-readonly-P1.1')).toContainText('Evidencia P1.1');
  });


  test('sin BHE R3 bloquea captura y validación', async ({ page }) => {
    await mockIvoh(page, { bheReady: false });
    await seedSession(page, CLAIMS_EQUIPO);
    await page.goto(`/ivoh/${DIAG}`);

    await expect(page.getByTestId('ivoh-score-P1.1')).toBeDisabled();
    await expect(page.getByTestId('ivoh-save-P1.1')).toBeDisabled();
    await expect(page.getByTestId('ivoh-validate-submit')).toBeDisabled();
    await expect(page.getByText('La captura está bloqueada hasta que exista un BHE validado en R3.')).toBeVisible();
  });

  test('observador no captura ni valida', async ({ page }) => {
    await mockIvoh(page, { role: 'observador' });
    await seedSession(page, CLAIMS_OBSERVADOR);
    await page.goto(`/ivoh/${DIAG}`);

    await expect(page.getByTestId('ivoh-validate-submit')).toHaveCount(0);
    await expect(page.getByTestId('ivoh-score-P1.1')).toBeDisabled();
    await expect(page.getByTestId('ivoh-save-P1.1')).toHaveCount(0);
  });
});
