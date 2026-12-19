/**
 * P2 — Validación funcional local de EF-11 (Aula/OB3) y EF-13 (NOM-151).
 * SOLO contra Supabase local. Fixtures 100% sintéticas (*.example.invalid).
 *
 * Modos: setup | ef11 | ef13-off | ef13-mock | cleanup
 * Variables: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
 */
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, rm, writeFile } from 'node:fs/promises';

const API = (process.env.SUPABASE_URL ?? '').replace(/\/$/, '');
const ANON = process.env.SUPABASE_ANON_KEY ?? '';
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const STATE = '/tmp/p2-state.json';
const PASSWORD = 'P2-Sintetica-2026!';
const BUCKET = 'hidria-reports';

if (!API || !ANON || !SERVICE) throw new Error('Faltan SUPABASE_URL/ANON_KEY/SERVICE_ROLE_KEY.');
if (API.includes('supabase.co')) throw new Error('Script SOLO para Supabase local.');

const authHeaders = (token, service = false) => ({
  apikey: service ? SERVICE : ANON,
  ...(token ? { authorization: `Bearer ${token}` } : {}),
});

async function request(path, { method = 'GET', token = ANON, service = false, body, headers = {} } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...authHeaders(token, service),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data };
}

function expect(res, statuses, label) {
  assert.ok(statuses.includes(res.status), `${label}: ${res.status} · ${JSON.stringify(res.data).slice(0, 400)}`);
  return res.data;
}

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const b64urlDecode = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
function claimsOf(jwt) { return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8')); }

function canonicalJson(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return 'null';
}

async function serviceInsert(table, row, label) {
  const res = await request(`/rest/v1/${table}`, {
    method: 'POST', service: true, token: SERVICE,
    headers: { prefer: 'return=representation' }, body: row,
  });
  return expect(res, [201], `insert ${label ?? table}`)[0];
}
async function serviceGet(path, label) {
  return expect(await request(path, { service: true, token: SERVICE }), [200], label);
}
async function serviceDelete(path, label) {
  return expect(await request(path, { method: 'DELETE', service: true, token: SERVICE }), [200, 204], label);
}

async function login(email) {
  const res = await request('/auth/v1/token?grant_type=password', {
    method: 'POST', body: { email, password: PASSWORD },
  });
  expect(res, [200], `login ${email}`);
  return res.data.access_token;
}

async function createUser(email, fullName) {
  const res = await request('/auth/v1/admin/users', {
    method: 'POST', service: true, token: SERVICE,
    body: { email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: fullName } },
  });
  const user = expect(res, [200, 201], `create user ${email}`);
  assert.ok(user.id, `create user ${email}: sin id`);
  return user.id;
}

async function setup() {
  const orgId = randomUUID();
  const companyId = randomUUID();
  const diagnosticId = randomUUID();
  const documentId = randomUUID();
  const indexId = randomUUID();
  const equipoId = await createUser('p2-equipo@example.invalid', 'P2 Equipo');
  const empresaId = await createUser('p2-empresa@example.invalid', 'P2 Empresa');

  await serviceInsert('organizations', { id: orgId, name: 'P2 Organización Sintética', org_type: 'srhds' }, 'org');
  await serviceInsert('companies', {
    id: companyId, organization_id: orgId, razon_social: 'P2 Empresa Sintética S.A.', nombre_planta: 'Planta P2',
    giro: 'maquiladora', calle: 'Calle Sintética', colonia_parque: 'Parque', cp: '87000',
    municipio: 'Victoria', organismo_operador: 'COMAPA',
  }, 'company');
  await serviceInsert('ivoh_index_versions', { id: indexId, version: 1, vigente: false }, 'ivoh_index_versions');
  await serviceInsert('diagnostics', {
    id: diagnosticId, organization_id: orgId, company_id: companyId, tipo: 'inicial',
    estado: 'reportado', fecha_inicio: '2026-01-01', fecha_fin: '2026-02-10', index_version_id: indexId,
  }, 'diagnostic');
  await serviceInsert('profiles', {
    user_id: equipoId, organization_id: orgId, full_name: 'P2 Equipo', email: 'p2-equipo@example.invalid', global_role: 'equipo',
  }, 'profile equipo');
  await serviceInsert('profiles', {
    user_id: empresaId, organization_id: orgId, full_name: 'P2 Empresa', email: 'p2-empresa@example.invalid', global_role: 'empresa',
  }, 'profile empresa');
  await serviceInsert('project_members', {
    diagnostic_id: diagnosticId, user_id: equipoId, organization_id: orgId, role: 'coordinador',
  }, 'project_members');

  // Bucket privado + objeto de reporte sintético (para EF-13 mock local).
  const bucket = await request('/storage/v1/bucket', {
    method: 'POST', service: true, token: SERVICE,
    body: { name: BUCKET, public: false, file_size_limit: 5 * 1024 * 1024, allowed_mime_types: ['application/pdf', 'application/xml', 'text/xml'] },
  });
  expect(bucket, [200, 201], 'storage bucket');
  const pdf = '%PDF-1.4\n% HIDRIA P2 synthetic report (sin datos reales)\n%%EOF\n';
  const reportKey = `org/${orgId}/diag/${diagnosticId}/${documentId}.pdf`;
  const upload = await request(`/storage/v1/object/${BUCKET}/${reportKey}`, {
    method: 'POST', service: true, token: SERVICE,
    headers: { 'content-type': 'application/pdf', 'x-upsert': 'true' }, body: pdf,
  });
  expect(upload, [200, 201], 'storage report upload');

  await serviceInsert('documents', {
    id: documentId, organization_id: orgId, diagnostic_id: diagnosticId, company_id: companyId,
    doc_type: 'reporte', title: 'Reporte sintético P2', r2_key: reportKey, sha256: sha256(pdf),
    mime: 'application/pdf', size_bytes: Buffer.byteLength(pdf), exposure_level: 'restringido_nda',
    uploaded_by: equipoId, upload_status: 'registered',
  }, 'document');

  await writeFile(STATE, JSON.stringify({
    orgId, companyId, diagnosticId, documentId, documentFolio: 'P2-SINTETICO', indexId, equipoId, empresaId,
    equipoEmail: 'p2-equipo@example.invalid', empresaEmail: 'p2-empresa@example.invalid',
    reportKey, reportSha: sha256(pdf), pdf,
  }), 'utf8');
  console.log(JSON.stringify({ step: 'setup', auth_users: 2, org: orgId, diagnostic: diagnosticId, document: documentId, bucket: BUCKET, storage_object: reportKey }));
}

async function effectiveAnswers(jwt, start) {
  const bank = await serviceGet('/rest/v1/quiz_questions?select=id,correcta', 'bank');
  const session = await serviceGet(`/rest/v1/quiz_sessions?id=eq.${start.session_id}&select=option_orders,question_ids`, 'session');
  assert.equal(session.length, 1, 'sesión no encontrada en servidor');
  const orders = session[0].option_orders;
  const answers = start.questions.map((q) => {
    const question = bank.find((row) => Number(row.id) === Number(q.id));
    assert.ok(question, `pregunta ${q.id} no está en el banco`);
    const order = orders[String(q.id)];
    assert.ok(Array.isArray(order), `option_orders ausente para ${q.id}`);
    const opcion = order.indexOf(question.correcta);
    assert.ok(opcion >= 0 && opcion < q.opciones.length, `opción correcta no encontrada para ${q.id}`);
    return { question_id: q.id, opcion };
  });
  return answers;
}

async function verifyJwksAndBadge(jwks, badge, teamJwt) {
  const proof = badge.json_ld?.proof;
  assert.ok(proof && typeof proof.proofValue === 'string', 'badge sin proof.proofValue');
  assert.equal(proof.type, 'DataIntegrityProof');
  assert.equal(proof.proofPurpose, 'assertionMethod');
  assert.ok(/\/quiz\/issuer\/jwks#/.test(proof.verificationMethod), 'verificationMethod no resoluble');
  const kid = proof.verificationMethod.split('#').at(-1);
  const jwk = jwks.keys.find((key) => key.kid === kid);
  assert.ok(jwk, `JWKS sin kid ${kid}`);
  assert.equal(jwk.alg, 'ES256');
  assert.equal(jwk.kty, 'EC');
  assert.equal(jwk.crv, 'P-256');
  const unsigned = { ...badge.json_ld };
  delete unsigned.proof;
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const signature = b64urlDecode(proof.proofValue);
  const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, signature, new TextEncoder().encode(canonicalJson(unsigned)));
  assert.equal(valid, true, 'firma ES256 del OB3 inválida contra JWKS');
  assert.equal(sha256(canonicalJson(badge.json_ld)), badge.sha256, 'sha256 del OB3 no coincide');
  const credential = JSON.stringify(badge.json_ld);
  assert.ok(!credential.includes('p2-equipo@example.invalid'), 'OB3 expone email');
  assert.ok(!credential.includes('P2 Equipo'), 'OB3 expone nombre');
  return { kid, proof_type: proof.type, cryptosuite: proof.cryptosuite, verified: true, team_jwt_len: teamJwt.length };
}

async function ef11() {
  const state = JSON.parse(await readFile(STATE, 'utf8'));
  const teamJwt = await login(state.equipoEmail);
  const empresaJwt = await login(state.empresaEmail);
  const teamHeader = JSON.parse(Buffer.from(teamJwt.split('.')[0], 'base64url').toString('utf8'));
  const teamClaims = claimsOf(teamJwt);
  console.log(JSON.stringify({ step: 'jwt_alg', alg: teamHeader.alg, typ: teamHeader.typ ?? null }));
  const empresaClaims = claimsOf(empresaJwt);
  assert.equal(teamClaims.organization_id, state.orgId, 'claim organization_id equipo');
  assert.equal(teamClaims.global_role, 'equipo', 'claim global_role equipo');
  assert.equal(empresaClaims.global_role, 'empresa', 'claim global_role empresa');
  assert.equal(empresaClaims.organization_id, state.orgId, 'claim organization_id empresa');

  // El banco crudo no debe ser legible por un usuario autenticado.
  const rawBank = await request('/rest/v1/quiz_questions?select=*', { token: teamJwt });
  assert.ok([401, 403].includes(rawBank.status), `banco crudo accesible: ${rawBank.status}`);
  const view = await request('/rest/v1/v_quiz_questions?select=*', { token: teamJwt });
  const viewRows = expect(view, [200], 'v_quiz_questions');
  assert.ok(viewRows.every((row) => !('correcta' in row)), 'v_quiz_questions expone correcta');

  const startRes = await request('/functions/v1/ef-11-aula/quiz/start', { method: 'POST', token: teamJwt, body: {} });
  const start = expect(startRes, [200], 'EF-11 quiz/start');
  assert.equal(start.total, 10, 'total de preguntas');
  assert.equal(start.questions.length, 10, 'preguntas servidas');
  for (const q of start.questions) {
    assert.deepEqual(Object.keys(q).sort(), ['id', 'opciones', 'pregunta'], `pregunta ${q.id} expone campos extra`);
  }
  assert.ok(!JSON.stringify(start).includes('correcta'), 'respuesta de start expone correcta');
  console.log(JSON.stringify({ step: 'ef11_start', questions: start.questions.length, banco_crudo: rawBank.status, vista_sin_correcta: true, session_questions: 10 }));

  const answers = await effectiveAnswers(teamJwt, start);
  const idem = randomUUID();
  const firstRes = await request('/functions/v1/ef-11-aula/quiz/submit', {
    method: 'POST', token: teamJwt, headers: { 'idempotency-key': idem }, body: { session_id: start.session_id, answers },
  });
  const first = expect(firstRes, [200], 'EF-11 quiz/submit');
  assert.equal(first.passed, true, 'intento correcto no aprobó');
  assert.equal(first.score, 100, 'score server-side');
  assert.ok(first.badge?.id && first.badge?.folio, 'sin badge');
  assert.ok(first.badge.json_ld?.proof, 'badge sin proof');
  assert.equal(typeof first.badge.sha256, 'string');
  assert.equal(first.badge.sha256.length, 64);

  // Verificación del OB3 contra el JWKS público (con anon key; gateway de EF-11 usa verify_jwt).
  let jwksRes = await request('/functions/v1/ef-11-aula/quiz/issuer/jwks', { token: ANON, headers: { authorization: `Bearer ${ANON}` } });
  let jwksAuth = 'anon';
  if (jwksRes.status !== 200) {
    jwksRes = await request('/functions/v1/ef-11-aula/quiz/issuer/jwks', { token: teamJwt });
    jwksAuth = 'equipo';
  }
  const jwks = expect(jwksRes, [200], 'EF-11 JWKS');
  const verified = await verifyJwksAndBadge(jwks, first.badge, teamJwt);
  console.log(JSON.stringify({ step: 'ef11_badge', score: first.score, passed: first.passed, badge_id: first.badge.id, folio: first.badge.folio, jwks_auth: jwksAuth, ...verified }));

  // Una sola emisión: replay con la misma Idempotency-Key y luego reenvío del intento.
  const replayRes = await request('/functions/v1/ef-11-aula/quiz/submit', {
    method: 'POST', token: teamJwt, headers: { 'idempotency-key': idem }, body: { session_id: start.session_id, answers },
  });
  const replay = expect(replayRes, [200], 'EF-11 replay');
  assert.equal(replay.badge.id, first.badge.id, 'replay creó otra insignia');
  const repeatRes = await request('/functions/v1/ef-11-aula/quiz/submit', {
    method: 'POST', token: teamJwt, body: { session_id: start.session_id, answers },
  });
  const repeat = expect(repeatRes, [200], 'EF-11 reenvío');
  assert.equal(repeat.badge.id, first.badge.id, 'reenvío creó otra insignia');
  const badges = await serviceGet(`/rest/v1/open_badges?attempt_id=eq.${first.attempt_id}&select=id,signed_at,sha256,folio`, 'open_badges');
  assert.equal(badges.length, 1, 'más de una insignia para el intento');
  assert.ok(badges[0].signed_at, 'insignia sin signed_at');
  assert.equal(badges[0].id, first.badge.id);
  console.log(JSON.stringify({ step: 'ef11_una_emision', insignias: badges.length, replay_badge: replay.badge.id, repeat_badge: repeat.badge.id, replay_flag: replay.replayed ?? null }));

  // Rol empresa: no puede reutilizar el intento de otro usuario ni ver el banco.
  const empresaSubmitRes = await request('/functions/v1/ef-11-aula/quiz/submit', {
    method: 'POST', token: empresaJwt, body: { session_id: start.session_id, answers },
  });
  assert.equal(empresaSubmitRes.status, 403, `empresa reutilizó intento ajeno: ${empresaSubmitRes.status}`);
  const empresaAttempts = await serviceGet(`/rest/v1/quiz_attempts?user_id=eq.${state.empresaId}&select=id`, 'empresa attempts');
  assert.equal(empresaAttempts.length, 0, 'empresa generó intento ajeno');
  console.log(JSON.stringify({ step: 'ef11_empresa_intento_ajeno', status: empresaSubmitRes.status, intentos_empresa: empresaAttempts.length }));

  // Verificación pública por folio (con anon key si el gateway lo permite).
  let credRes = await request(`/functions/v1/ef-11-aula/quiz/credentials/${encodeURIComponent(first.badge.folio)}`, { token: ANON, headers: { authorization: `Bearer ${ANON}` } });
  let credAuth = 'anon';
  if (credRes.status !== 200) {
    credRes = await request(`/functions/v1/ef-11-aula/quiz/credentials/${encodeURIComponent(first.badge.folio)}`, { token: teamJwt });
    credAuth = 'equipo';
  }
  const cred = expect(credRes, [200], 'EF-11 credencial');
  assert.equal(cred.verified, true, 'credencial no verificada');
  assert.ok(!JSON.stringify(cred).includes('p2-equipo@example.invalid'), 'credencial expone email');
  assert.ok(!JSON.stringify(cred).includes('P2 Equipo'), 'credencial expone nombre');
  console.log(JSON.stringify({ step: 'ef11_verify_folio', verified: cred.verified, folio: first.badge.folio, auth: credAuth }));

  // Rol empresa: el contrato EF-11 es "autenticado"; se registra el comportamiento real.
  const empresaRaw = await request('/rest/v1/quiz_questions?select=*', { token: empresaJwt });
  assert.ok([401, 403].includes(empresaRaw.status), `empresa accede al banco crudo: ${empresaRaw.status}`);
  const empresaStartRes = await request('/functions/v1/ef-11-aula/quiz/start', { method: 'POST', token: empresaJwt, body: {} });
  const empresaStartStatus = empresaStartRes.status;
  assert.ok([200, 401, 403].includes(empresaStartStatus), `empresa start inesperado: ${empresaStartStatus}`);
  console.log(JSON.stringify({
    step: 'ef11_empresa', global_role: empresaClaims.global_role, banco_crudo: empresaRaw.status,
    start_status: empresaStartStatus, denegado_examen: [401, 403].includes(empresaStartStatus),
    contrato_ef11: empresaStartStatus === 200 ? 'autenticado (docs/04 EF-11; app ruta TODOS)' : 'restringido',
  }));
  await writeFile(STATE, JSON.stringify({ ...state, ef11BadgeId: first.badge.id, ef11AttemptId: first.attempt_id }), 'utf8');
}

async function ef13Off() {
  const state = JSON.parse(await readFile(STATE, 'utf8'));
  const res = await request(`/functions/v1/ef-13-nom151/reports/${state.documentId}/sign-nom151`, { method: 'POST', body: {}, token: null });
  assert.equal(res.status, 503, `EF-13 flag off esperado 503; recibido ${res.status}`);
  assert.equal(res.data?.error?.code, 'FEATURE_DISABLED', 'código no FEATURE_DISABLED');
  console.log(JSON.stringify({ step: 'ef13_flag_off', status: res.status, code: res.data.error.code, sin_jwt: true }));
}

async function storageList(prefix) {
  const res = await request(`/storage/v1/object/list/${BUCKET}`, {
    method: 'POST', service: true, token: SERVICE,
    body: { prefix, limit: 100, offset: 0, sortBy: { column: 'name', order: 'asc' } },
  });
  return expect(res, [200], 'storage list');
}

async function ef13Mock() {
  const state = JSON.parse(await readFile(STATE, 'utf8'));
  const jwt = await login(state.equipoEmail);
  const claims = claimsOf(jwt);
  assert.equal(claims.organization_id, state.orgId, 'claim EF-13');
  const url = `/functions/v1/ef-13-nom151/reports/${state.documentId}/sign-nom151`;
  const key1 = randomUUID();
  const firstRes = await request(url, { method: 'POST', token: jwt, headers: { 'idempotency-key': key1 }, body: {} });
  const first = expect(firstRes, [200], 'EF-13 firma mock');
  assert.equal(first.provider, 'mock');
  assert.match(first.folio, /^NOM151-MOCK-/);
  assert.ok(first.signature_id);
  assert.equal(first.replayed, false);
  console.log(JSON.stringify({ step: 'ef13_mock_ok', provider: first.provider, folio: first.folio, signature_id: first.signature_id }));

  const signatures = await serviceGet(`/rest/v1/signatures?document_id=eq.${state.documentId}&select=*`, 'signatures');
  assert.equal(signatures.length, 1, 'firma no registrada una vez');
  const sig = signatures[0];
  assert.equal(sig.signer_name, 'Firmante autorizado');
  assert.equal(sig.signer_role, 'coordinador');
  assert.equal(sig.signer_org, 'SRHDS');
  assert.match(sig.timestamp_token, /^[0-9a-f]{64}$/);
  assert.match(sig.constancia_sha256, /^[0-9a-f]{64}$/);
  const pii = [state.equipoEmail, state.empresaEmail, 'P2 Equipo', 'P2 Empresa'];
  const persisted = JSON.stringify(sig);
  for (const value of pii) assert.ok(!persisted.includes(value), `firma persiste PII: ${value}`);
  for (const value of pii) assert.ok(!JSON.stringify(first).includes(value), `respuesta expone PII: ${value}`);
  const docs = await serviceGet(`/rest/v1/documents?id=eq.${state.documentId}&select=folio_nom151,upload_status`, 'document folio');
  assert.equal(docs[0].folio_nom151, first.folio);
  assert.equal(docs[0].upload_status, 'registered');

  const prefix = `org/${state.orgId}/diag/${state.diagnosticId}/nom151/`;
  const objects1 = await storageList(prefix);
  assert.equal(objects1.length, 1, `constancias inesperadas: ${objects1.length}`);
  assert.equal(sig.constancia_r2_key.startsWith(prefix), true);
  const objRes = await fetch(`${API}/storage/v1/object/${BUCKET}/${sig.constancia_r2_key}`, { headers: authHeaders(SERVICE, true) });
  assert.equal(objRes.status, 200, 'no se descarga la constancia');
  const xml = await objRes.text();
  assert.ok(xml.includes('<ConstanciaNOM151'), 'constancia no es XML mock');
  for (const value of pii) assert.ok(!xml.includes(value), `constancia expone PII: ${value}`);
  console.log(JSON.stringify({ step: 'ef13_constancia', signatures: signatures.length, constancias: objects1.length, sin_pii: true, signer_name: sig.signer_name, signer_role: sig.signer_role }));

  // Replay idempotente: no repite firma, constancia ni auditoría.
  const replayRes = await request(url, { method: 'POST', token: jwt, headers: { 'idempotency-key': key1 }, body: {} });
  const replay = expect(replayRes, [200], 'EF-13 replay');
  assert.equal(replay.replayed, true, 'replay no marcado');
  assert.equal(replay.folio, first.folio);
  assert.equal(replay.signature_id, first.signature_id);
  assert.equal((await serviceGet(`/rest/v1/signatures?document_id=eq.${state.documentId}&select=id`, 'signatures replay')).length, 1);
  assert.equal((await storageList(prefix)).length, 1);
  console.log(JSON.stringify({ step: 'ef13_replay', replayed: replay.replayed, signature_id: replay.signature_id, constancias: 1 }));

  // ok:false de la RPC: segundo intento con otra Idempotency-Key sobre el mismo documento.
  // La constancia recién subida debe compensarse y la reserva liberarse.
  const key2 = randomUUID();
  const conflictRes = await request(url, { method: 'POST', token: jwt, headers: { 'idempotency-key': key2 }, body: {} });
  assert.equal(conflictRes.status, 409, `ok:false esperado 409; recibido ${conflictRes.status}`);
  const afterConflict = await storageList(prefix);
  assert.equal(afterConflict.length, 1, `constancia huérfana tras ok:false: ${afterConflict.length}`);
  const sigAfter = await serviceGet(`/rest/v1/signatures?document_id=eq.${state.documentId}&select=id`, 'signatures conflict');
  assert.equal(sigAfter.length, 1);
  const idemAfter = await serviceGet(`/rest/v1/api_idempotency?user_id=eq.${state.equipoId}&endpoint=eq.EF-13&key=eq.${key2}&select=key`, 'idempotencia key2');
  assert.equal(idemAfter.length, 0, 'reserva de idempotencia no liberada');
  console.log(JSON.stringify({ step: 'ef13_ok_false_cleanup', status: conflictRes.status, constancias: afterConflict.length, firma_unica: true, reserva_liberada: true }));

  // PII en token: el timestamp_token es hash; la constancia mock no contiene identidad.
  const tokenSource = 'mock-rfc3161';
  assert.ok(!JSON.stringify(sig).includes(tokenSource), 'token bruto persistido');
  console.log(JSON.stringify({ step: 'ef13_sin_pii', firmante: 'genérico', token_hash: true, constancia_sin_pii: true }));

  await writeFile(STATE, JSON.stringify({ ...state, ef13Folio: first.folio, ef13SignatureId: first.signature_id, ef13ConstanciaKey: sig.constancia_r2_key }), 'utf8');
}

async function cleanup() {
  const state = JSON.parse(await readFile(STATE, 'utf8'));
  const prefix = `org/${state.orgId}/diag/${state.diagnosticId}/nom151/`;
  const constancias = await storageList(prefix);
  for (const item of [...constancias, { name: null }]) {
    const key = item.name ? `${prefix}${item.name}` : (state.ef13ConstanciaKey ?? null);
    if (key) await request(`/storage/v1/object/${BUCKET}/${key}`, { method: 'DELETE', service: true, token: SERVICE });
  }
  await request(`/storage/v1/object/${BUCKET}/${state.reportKey}`, { method: 'DELETE', service: true, token: SERVICE });
  await request(`/storage/v1/bucket/${BUCKET}`, { method: 'DELETE', service: true, token: SERVICE });

  await serviceDelete(`/rest/v1/signatures?document_id=eq.${state.documentId}`, 'delete signatures');
  await serviceDelete(`/rest/v1/documents?id=eq.${state.documentId}`, 'delete document');
  await serviceDelete(`/rest/v1/api_idempotency?user_id=eq.${state.equipoId}`, 'delete idempotency');
  // project_members referencia profiles: debe borrarse antes de auth.users.
  await serviceDelete(`/rest/v1/project_members?diagnostic_id=eq.${state.diagnosticId}`, 'delete members');
  for (const userId of [state.equipoId, state.empresaId]) {
    const res = await request(`/auth/v1/admin/users/${userId}`, { method: 'DELETE', service: true, token: SERVICE });
    expect(res, [200, 204], `delete user ${userId}`);
  }
  await serviceDelete(`/rest/v1/diagnostics?id=eq.${state.diagnosticId}`, 'delete diagnostic');
  await serviceDelete(`/rest/v1/companies?id=eq.${state.companyId}`, 'delete company');
  await serviceDelete(`/rest/v1/organizations?id=eq.${state.orgId}`, 'delete org');
  await serviceDelete(`/rest/v1/ivoh_index_versions?id=eq.${state.indexId}`, 'delete index');

  const checks = {
    organizations: await serviceGet('/rest/v1/organizations?select=id', 'orgs'),
    profiles: await serviceGet('/rest/v1/profiles?select=user_id', 'profiles'),
    documents: await serviceGet('/rest/v1/documents?select=id', 'documents'),
    signatures: await serviceGet('/rest/v1/signatures?select=id', 'signatures'),
    quiz_attempts: await serviceGet('/rest/v1/quiz_attempts?select=id', 'attempts'),
    open_badges: await serviceGet('/rest/v1/open_badges?select=id', 'badges'),
    quiz_sessions: await serviceGet('/rest/v1/quiz_sessions?select=id', 'sessions'),
    diagnostics: await serviceGet('/rest/v1/diagnostics?select=id', 'diagnostics'),
    project_members: await serviceGet('/rest/v1/project_members?select=user_id', 'members'),
    audit_log: await serviceGet('/rest/v1/audit_log?select=id', 'audit'),
    api_idempotency: await serviceGet('/rest/v1/api_idempotency?select=key', 'idempotency'),
  };
  const counts = Object.fromEntries(Object.entries(checks).map(([k, v]) => [k, v.length]));
  for (const key of ['organizations', 'profiles', 'documents', 'signatures', 'quiz_attempts', 'open_badges', 'quiz_sessions', 'diagnostics', 'project_members', 'api_idempotency']) {
    assert.equal(counts[key], 0, `quedaron filas en ${key}: ${counts[key]}`);
  }
  const bucket = await request(`/storage/v1/bucket/${BUCKET}`, { service: true, token: SERVICE });
  assert.ok([400, 404].includes(bucket.status), `bucket sigue existiendo: ${bucket.status}`);
  await rm(STATE, { force: true });
  console.log(JSON.stringify({ step: 'cleanup', counts, storage_bucket: 'deleted', state: 'removed', audit_local: counts.audit_log }));
}

const mode = process.argv[2];
if (mode === 'setup') await setup();
else if (mode === 'ef11') await ef11();
else if (mode === 'ef13-off') await ef13Off();
else if (mode === 'ef13-mock') await ef13Mock();
else if (mode === 'cleanup') await cleanup();
else throw new Error('Uso: setup | ef11 | ef13-off | ef13-mock | cleanup');
