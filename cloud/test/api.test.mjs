// API tests: node --no-warnings=ExperimentalWarning --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server.mjs';

async function start() {
  const server = await createServer({ dataDir: ':memory:', devLinks: true, appUrl: 'http://app.test/' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, token, raw) => {
    const r = await fetch(base + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(raw ? { 'Content-Type': 'application/octet-stream' } : body ? { 'Content-Type': 'application/json' } : {}) }, body: raw || (body ? JSON.stringify(body) : undefined) });
    const text = method === 'HEAD' ? '' : await r.text();
    let data = null; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data };
  };
  const signIn = async (email) => {
    const a = await call('POST', '/api/auth/request', { email });
    assert.equal(a.status, 200);
    assert.match(a.data.devLink, /^http:\/\/app\.test\/#cloud-login=/);
    const v = await call('POST', '/api/auth/verify', { token: a.data.devToken });
    assert.equal(v.status, 200);
    return v.data;
  };
  return { server, call, signIn };
}

test('magic-link sign-in creates a user with a company of their own', async () => {
  const { server, call, signIn } = await start();
  const s = await signIn('ana@example.com');
  assert.equal(s.user.email, 'ana@example.com');
  assert.equal(s.companies.length, 1);
  assert.equal(s.companies[0].role, 'owner');
  const me = await call('GET', '/api/me', null, s.session);
  assert.equal(me.data.user.email, 'ana@example.com');
  assert.equal((await call('GET', '/api/me')).status, 401);
  // a link works once
  const a = await call('POST', '/api/auth/request', { email: 'ben@example.com' });
  assert.equal((await call('POST', '/api/auth/verify', { token: a.data.devToken })).status, 200);
  assert.equal((await call('POST', '/api/auth/verify', { token: a.data.devToken })).status, 400);
  await server.closeAll();
});

test('projects: create, open, save with versions, conflict on a stale save', async () => {
  const { server, call, signIn } = await start();
  const s = await signIn('ana@example.com'), c = s.companies[0].id;
  const p = await call('POST', '/api/projects', { company: c, name: 'Kitchen', data: { app: 'PROFIN Studio', instances: [] } }, s.session);
  assert.equal(p.data.version, 1);
  const list = await call('GET', `/api/projects?company=${c}`, null, s.session);
  assert.equal(list.data.length, 1);
  const s2 = await call('PUT', `/api/projects/${p.data.id}`, { baseVersion: 1, data: { app: 'PROFIN Studio', instances: [1] } }, s.session);
  assert.equal(s2.data.version, 2);
  // a second editor still on version 1 gets a conflict, not an overwrite
  const stale = await call('PUT', `/api/projects/${p.data.id}`, { baseVersion: 1, data: { instances: ['mine'] } }, s.session);
  assert.equal(stale.status, 409);
  assert.equal(stale.data.version, 2);
  const open = await call('GET', `/api/projects/${p.data.id}`, null, s.session);
  assert.deepEqual(open.data.data.instances, [1]);
  const vs = await call('GET', `/api/projects/${p.data.id}/versions`, null, s.session);
  assert.deepEqual(vs.data.map((v) => v.version), [2, 1]);
  const v1 = await call('GET', `/api/projects/${p.data.id}/versions/1`, null, s.session);
  assert.deepEqual(v1.data.data.instances, []);
  await server.closeAll();
});

test('roles: outsiders see nothing, viewers read, designers write', async () => {
  const { server, call, signIn } = await start();
  const ana = await signIn('ana@example.com'), c = ana.companies[0].id;
  const p = await call('POST', '/api/projects', { company: c, name: 'K', data: { a: 1 } }, ana.session);
  const eve = await signIn('eve@example.com');
  assert.equal((await call('GET', `/api/projects/${p.data.id}`, null, eve.session)).status, 404);
  assert.equal((await call('POST', `/api/companies/${c}/members`, { email: 'eve@example.com', role: 'viewer' }, eve.session)).status, 404);
  assert.equal((await call('POST', `/api/companies/${c}/members`, { email: 'eve@example.com', role: 'viewer' }, ana.session)).status, 200);
  assert.equal((await call('GET', `/api/projects/${p.data.id}`, null, eve.session)).status, 200);
  assert.equal((await call('PUT', `/api/projects/${p.data.id}`, { baseVersion: 1, data: { a: 2 } }, eve.session)).status, 403);
  await call('POST', `/api/companies/${c}/members`, { email: 'eve@example.com', role: 'designer' }, ana.session);
  assert.equal((await call('PUT', `/api/projects/${p.data.id}`, { baseVersion: 1, data: { a: 2 } }, eve.session)).status, 200);
  await server.closeAll();
});

test('assets: upload once, read back, existence check', async () => {
  const { server, call, signIn } = await start();
  const s = await signIn('ana@example.com'), c = s.companies[0].id;
  const bytes = Buffer.from('mesh-bytes-123');
  assert.equal((await call('HEAD', `/api/assets/A1?company=${c}`, null, s.session)).status, 404);
  assert.equal((await call('PUT', `/api/assets/A1?company=${c}`, null, s.session, bytes)).status, 200);
  assert.equal((await call('HEAD', `/api/assets/A1?company=${c}`, null, s.session)).status, 200);
  const r = await fetch(`http://127.0.0.1:${server.address().port}/api/assets/A1?company=${c}`, { headers: { Authorization: `Bearer ${s.session}` } });
  assert.equal(Buffer.from(await r.arrayBuffer()).toString(), 'mesh-bytes-123');
  await server.closeAll();
});

test('phone scans: a slot takes one photo with its key, the desktop picks it up', async () => {
  const { server, call, signIn } = await start();
  const s = await signIn('ana@example.com'), c = s.companies[0].id;
  const slot = await call('POST', '/api/scans', { company: c }, s.session);
  assert.equal(slot.status, 200);
  assert.equal((await call('GET', `/api/scans/${slot.data.id}`, null, s.session)).data.waiting, true);
  const base = `http://127.0.0.1:${server.address().port}`;
  const put = (key, type = 'image/jpeg') => fetch(`${base}/api/scans/${slot.data.id}?key=${key}`, { method: 'PUT', headers: { 'Content-Type': type }, body: Buffer.from('jpeg-bytes') });
  assert.equal((await put('wrong')).status, 404);
  assert.equal((await put(slot.data.key, 'text/plain')).status, 415);
  assert.equal((await put(slot.data.key)).status, 200);
  assert.equal((await put(slot.data.key)).status, 409);
  const r = await fetch(`${base}/api/scans/${slot.data.id}`, { headers: { Authorization: `Bearer ${s.session}` } });
  assert.equal(r.headers.get('content-type'), 'image/jpeg');
  assert.equal(Buffer.from(await r.arrayBuffer()).toString(), 'jpeg-bytes');
  const eve = await signIn('eve@example.com');
  assert.equal((await call('GET', `/api/scans/${slot.data.id}`, null, eve.session)).status, 404);
  await server.closeAll();
});

test('shares: public read-only link with files, revocable', async () => {
  const { server, call, signIn } = await start();
  const s = await signIn('ana@example.com'), c = s.companies[0].id, base = `http://127.0.0.1:${server.address().port}`;
  const sh = await call('POST', '/api/shares', { company: c, name: 'Kitchen', meta: { hotspots: [{ p: [0, 1, 0], title: 'Base 600' }], files: ['model.glb'] } }, s.session);
  assert.equal(sh.status, 200);
  assert.equal((await call('PUT', `/api/shares/${sh.data.token}/files/model.glb`, null, s.session, Buffer.from('glTF-bytes'))).status, 200);
  const pub = await call('GET', `/api/shares/${sh.data.token}`); // no session
  assert.equal(pub.data.meta.hotspots[0].title, 'Base 600');
  const f = await fetch(`${base}/api/shares/${sh.data.token}/files/model.glb`);
  assert.equal(f.headers.get('content-type'), 'model/gltf-binary');
  assert.equal(Buffer.from(await f.arrayBuffer()).toString(), 'glTF-bytes');
  const eve = await signIn('eve@example.com');
  assert.equal((await call('DELETE', `/api/shares/${sh.data.token}`, null, eve.session)).status, 404);
  assert.equal((await call('DELETE', `/api/shares/${sh.data.token}`, null, s.session)).status, 200);
  assert.equal((await call('GET', `/api/shares/${sh.data.token}`)).status, 404);
  await server.closeAll();
});

test('client portal: choices, approval with a signature, deposit, Stripe webhook, timeline', async () => {
  const server = await createServer({ dataDir: ':memory:', devLinks: true, paymentsDev: true, stripeWebhookSecret: 'whsec_test' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, token, headers = {}) => { const r = await fetch(base + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: typeof body === 'string' ? body : body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json().catch(() => null) }; };
  const a = await call('POST', '/api/auth/request', { email: 'ana@example.com' });
  const s = (await call('POST', '/api/auth/verify', { token: a.data.devToken })).data, c = s.companies[0].id;
  const pr = await call('POST', '/api/projects', { company: c, name: 'Kitchen', data: { a: 1 } }, s.session);
  const meta = { name: 'Kitchen', client: 'Mira', quote: { total: 10000, currency: '€' }, depositPct: 30,
    options: [{ id: 'finish', title: 'Finish', default: 'oak', choices: [{ id: 'oak', label: 'Oak', delta: 0 }, { id: 'navy', label: 'Navy & brass', delta: 800 }] }] };
  const p = await call('POST', '/api/portals', { company: c, project: pr.data.id, meta }, s.session);
  const t = p.data.token;
  const pub = await call('GET', `/api/portals/${t}`);
  assert.equal(pub.data.total, 10000);
  assert.equal(pub.data.deposit, 3000);
  const ch = await call('POST', `/api/portals/${t}/choose`, { option: 'finish', choice: 'navy' });
  assert.equal(ch.data.total, 10800);
  assert.equal((await call('POST', `/api/portals/${t}/choose`, { option: 'finish', choice: 'gold' })).status, 400);
  assert.equal((await call('POST', `/api/portals/${t}/deposit`)).status, 409); // approve first
  assert.equal((await call('POST', `/api/portals/${t}/approve`, { name: 'Mira K', accept: true })).status, 400); // no signature
  const sig = 'data:image/png;base64,' + 'A'.repeat(400);
  const ap = await call('POST', `/api/portals/${t}/approve`, { name: 'Mira K', signature: sig, accept: true });
  assert.equal(ap.data.approval.total, 10800);
  assert.equal((await call('POST', `/api/portals/${t}/approve`, { name: 'Mira K', signature: sig, accept: true })).status, 409);
  assert.equal((await call('POST', `/api/portals/${t}/choose`, { option: 'finish', choice: 'oak' })).status, 409); // locked after approval
  const dep = await call('POST', `/api/portals/${t}/deposit`);
  assert.equal(dep.data.paid, true);
  assert.equal((await call('GET', `/api/portals/${t}`)).data.payment.status, 'paid');
  // a signed Stripe webhook marks a payment; a forged one is refused
  const body = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_test_1', client_reference_id: t } } }), ts = Math.floor(Date.now() / 1000);
  const v1 = (await import('crypto')).createHmac('sha256', 'whsec_test').update(`${ts}.${body}`).digest('hex');
  assert.equal((await call('POST', '/api/stripe/webhook', body, null, { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${ts},v1=${'0'.repeat(64)}` })).status, 400);
  assert.equal((await call('POST', '/api/stripe/webhook', body, null, { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${ts},v1=${v1}` })).status, 200);
  const tl = await call('GET', `/api/projects/${pr.data.id}/timeline`, null, s.session);
  const kinds = tl.data.map((e) => e.kind);
  for (const k of ['portal', 'viewed', 'choice', 'approved', 'paid']) assert.ok(kinds.includes(k), `timeline has ${k}`);
  const admin = await call('GET', `/api/portals/${t}/admin`, null, s.session);
  assert.equal(admin.data.approval.signature, sig);
  assert.equal((await call('GET', `/api/portals/${t}/admin`)).status, 401);
  await server.closeAll();
});
