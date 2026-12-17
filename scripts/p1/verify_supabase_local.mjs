/**
 * P1 — Validación de plataforma sobre Supabase local (Auth, PostgREST/RLS, Storage, Realtime).
 *
 * Uso:
 *   node scripts/p1/verify_supabase_local.mjs setup    (hook desactivado; crea usuarios y perfiles)
 *   node scripts/p1/verify_supabase_local.mjs verify   (hook activado; valida JWT/RLS/Storage/Realtime y limpia)
 *
 * Variables: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
 * Fixtures 100% sintéticas (*.example.invalid); no debe ejecutarse contra el proyecto remoto.
 */
import assert from 'node:assert/strict';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const API = (process.env.SUPABASE_URL ?? '').replace(/\/$/, '');
const ANON = process.env.SUPABASE_ANON_KEY ?? '';
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const STATE = '/tmp/p1-state.json';
const PASSWORD = 'P1-Sintetica-2026!';
const BUCKET = 'p1-validation';

if (!API || !ANON || !SERVICE) {
  throw new Error('Faltan SUPABASE_URL, SUPABASE_ANON_KEY o SUPABASE_SERVICE_ROLE_KEY.');
}
if (API.includes('supabase.co')) {
  throw new Error('Este script es SOLO para Supabase local; no ejecutar contra el remoto.');
}

async function request(path, { method = 'GET', token = ANON, body, headers = {} } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      apikey: ANON,
      authorization: `Bearer ${token}`,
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

function assertStatus(res, expected, label) {
  assert.ok(expected.includes(res.status), `${label}: status ${res.status} (esperado ${expected.join('/')}) · ${JSON.stringify(res.data).slice(0, 300)}`);
  return res.data;
}

async function signup(email) {
  const res = await request('/auth/v1/signup', {
    method: 'POST',
    token: ANON,
    body: { email, password: PASSWORD },
  });
  assertStatus(res, [200], `signup ${email}`);
  assert.ok(res.data?.user?.id, `signup ${email}: sin user.id`);
  return { id: res.data.user.id, email };
}

async function signIn(email) {
  const res = await request('/auth/v1/token?grant_type=password', {
    method: 'POST',
    token: ANON,
    body: { email, password: PASSWORD },
  });
  assertStatus(res, [200], `sign-in ${email}`);
  return res.data.access_token;
}

function claimsOf(jwt) {
  return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'));
}

async function setup() {
  const orgA = randomUUID();
  const orgB = randomUUID();
  const a = await signup('p1-equipo-a@example.invalid');
  const b = await signup('p1-equipo-b@example.invalid');
  for (const [name, id, type] of [['P1 Tenant A', orgA, 'srhds'], ['P1 Tenant B', orgB, 'empresa']]) {
    assertStatus(await request('/rest/v1/organizations', {
      method: 'POST', token: SERVICE,
      headers: { prefer: 'return=representation' },
      body: { id, name, org_type: type },
    }), [201], `insert org ${name}`);
  }
  for (const [user, org, label] of [[a, orgA, 'A'], [b, orgB, 'B']]) {
    assertStatus(await request('/rest/v1/profiles', {
      method: 'POST', token: SERVICE,
      headers: { prefer: 'return=representation' },
      body: { user_id: user.id, organization_id: org, full_name: `P1 Equipo ${label}`, email: user.email, global_role: 'equipo' },
    }), [201], `insert profile ${label}`);
  }
  await writeFile(STATE, JSON.stringify({ orgA, orgB, a, b }), 'utf8');
  console.log(JSON.stringify({ step: 'setup', signup: 'ok', users: [a.id, b.id], profiles: 'ok', orgs: [orgA, orgB] }));
}

async function verify() {
  const state = JSON.parse(await readFile(STATE, 'utf8'));
  const { orgA, orgB, a, b } = state;
  const jwtA = await signIn(a.email);
  const jwtB = await signIn(b.email);
  const claimsA = claimsOf(jwtA);
  const claimsB = claimsOf(jwtB);
  assert.equal(claimsA.organization_id, orgA, 'claim organization_id A');
  assert.equal(claimsA.tenant_id, orgA, 'claim tenant_id A');
  assert.equal(claimsA.global_role, 'equipo', 'claim global_role A');
  assert.equal(claimsB.organization_id, orgB, 'claim organization_id B');
  assert.equal(claimsB.tenant_id, orgB, 'claim tenant_id B');
  console.log(JSON.stringify({ step: 'auth', jwt_claims: 'ok', user_a: a.id, user_b: b.id }));

  // PostgREST + RLS: cada usuario ve solo su organización.
  const orgsA = assertStatus(await request('/rest/v1/organizations?select=id', { token: jwtA }), [200], 'RLS orgs A');
  const orgsB = assertStatus(await request('/rest/v1/organizations?select=id', { token: jwtB }), [200], 'RLS orgs B');
  assert.deepEqual(orgsA.map((x) => x.id), [orgA], 'A solo ve su tenant');
  assert.deepEqual(orgsB.map((x) => x.id), [orgB], 'B solo ve su tenant');
  console.log(JSON.stringify({ step: 'postgrest_rls', tenant_isolation: 'ok', a_sees: orgsA.length, b_sees: orgsB.length }));

  // Storage privado: crear bucket, subir objeto sintético, presign de lectura y eliminar.
  let storageOk = false;
  try {
    const create = await request('/storage/v1/bucket', {
      method: 'POST', token: SERVICE,
      body: { name: BUCKET, public: false, file_size_limit: 1024 * 1024, allowed_mime_types: ['text/plain'] },
    });
    assertStatus(create, [200, 201], 'storage create bucket');
    const upload = await request(`/storage/v1/object/${BUCKET}/p1.txt`, {
      method: 'POST', token: SERVICE,
      headers: { 'content-type': 'text/plain', 'x-upsert': 'true' },
      body: 'HIDRIA P1 synthetic storage probe',
    });
    assertStatus(upload, [200, 201], 'storage upload');
    const sign = await request(`/storage/v1/object/sign/${BUCKET}/p1.txt`, {
      method: 'POST', token: SERVICE, body: { expiresIn: 60 },
    });
    assertStatus(sign, [200], 'storage sign');
    assert.ok(sign.data?.signedURL, 'storage sign sin signedURL');
    const signedUrl = sign.data.signedURL.startsWith('http') ? sign.data.signedURL : `${API}/storage/v1${sign.data.signedURL}`;
    const fetched = await fetch(signedUrl);
    assert.equal(fetched.status, 200, 'storage GET firmado');
    assert.equal(await fetched.text(), 'HIDRIA P1 synthetic storage probe');
    storageOk = true;
    console.log(JSON.stringify({ step: 'storage', private_bucket: 'ok', presign_get: 'ok', object: 'p1.txt' }));
  } finally {
    await request(`/storage/v1/object/${BUCKET}/p1.txt`, { method: 'DELETE', token: SERVICE });
    await request(`/storage/v1/bucket/${BUCKET}`, { method: 'DELETE', token: SERVICE });
  }

  // Realtime: canal privado user:{id} con JWT; join + broadcast de prueba.
  const WS = globalThis.WebSocket;
  assert.ok(WS, 'WebSocket global no disponible en Node');
  const wsUrl = API.replace(/^http/, 'ws') + `/realtime/v1/websocket?apikey=${encodeURIComponent(ANON)}&vsn=1.0.0`;
  const realtime = await new Promise((resolve, reject) => {
    const events = [];
    let joined = false;
    let broadcast = false;
    const ws = new WS(wsUrl);
    const timer = setTimeout(() => { try { ws.close(); } catch {} reject(new Error('Realtime timeout: no join/broadcast')); }, 15000);
    const finish = () => { clearTimeout(timer); try { ws.close(); } catch {} resolve({ joined, broadcast }); };
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({
        topic: `realtime:user:${a.id}`, event: 'phx_join', ref: '1', join_ref: '1',
        payload: { config: { broadcast: { ack: true, self: true }, presence: { key: '' }, postgres_changes: [], private: true }, access_token: jwtA },
      }));
    });
    ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(String(ev.data)); } catch { return; }
      events.push(msg.event);
      if (msg.event === 'phx_reply' && msg.ref === '1') {
        assert.equal(msg.payload?.status, 'ok', `Realtime join rechazado: ${JSON.stringify(msg.payload)}`);
        joined = true;
        ws.send(JSON.stringify({
          topic: `realtime:user:${a.id}`, event: 'broadcast', ref: '2',
          payload: { type: 'broadcast', event: 'p1_ping', payload: { source: 'p1-verify' } },
        }));
      }
      if (msg.event === 'phx_reply' && msg.ref === '2') {
        assert.equal(msg.payload?.status, 'ok', `Realtime broadcast rechazado: ${JSON.stringify(msg.payload)}`);
        broadcast = true;
        finish();
      }
      if (msg.event === 'broadcast') {
        broadcast = true;
        finish();
      }
    });
    ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Realtime WebSocket error')); });
  });
  assert.ok(realtime.joined, 'Realtime join no confirmado');
  console.log(JSON.stringify({ step: 'realtime', private_channel: 'user:' + a.id, join: 'ok', broadcast: realtime.broadcast ? 'ok' : 'sin_eco' }));

  // Limpieza total de fixtures sintéticas.
  for (const user of [a, b]) {
    assertStatus(await request(`/auth/v1/admin/users/${user.id}`, { method: 'DELETE', token: SERVICE }), [200], `delete user ${user.email}`);
  }
  for (const org of [orgA, orgB]) {
    assertStatus(await request(`/rest/v1/organizations?id=eq.${org}`, { method: 'DELETE', token: SERVICE }), [200, 204], `delete org ${org}`);
  }
  const remaining = {
    users: assertStatus(await request('/auth/v1/admin/users', { token: SERVICE }), [200], 'list users'),
    orgs: assertStatus(await request('/rest/v1/organizations?select=id', { token: SERVICE }), [200], 'list orgs'),
    profiles: assertStatus(await request('/rest/v1/profiles?select=user_id', { token: SERVICE }), [200], 'list profiles'),
  };
  const userCount = Array.isArray(remaining.users) ? remaining.users.length : (remaining.users?.users?.length ?? 0);
  assert.equal(userCount, 0, 'quedaron auth.users');
  assert.equal(remaining.orgs.length, 0, 'quedaron organizations');
  assert.equal(remaining.profiles.length, 0, 'quedaron profiles');
  await rm(STATE, { force: true });
  console.log(JSON.stringify({ step: 'cleanup', auth_users: userCount, organizations: 0, profiles: 0, storage: 'deleted', state: 'removed', storage_ok: storageOk }));
}

if (process.argv[2] === 'setup') await setup();
else if (process.argv[2] === 'verify') await verify();
else throw new Error('Uso: setup | verify');
