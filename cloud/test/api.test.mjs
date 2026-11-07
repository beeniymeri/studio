// API tests: node --no-warnings=ExperimentalWarning --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server.mjs';

async function start() {
  const server = await createServer({ dataDir: ':memory:', devLinks: true, appUrl: 'http://app.test/', workerToken: 'wk-secret' });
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

test('production: an order, station links, scans, progress in the project and the portal', async () => {
  const { server, call, signIn } = await start();
  const s = await signIn('ana@example.com'), co = s.companies[0].id;
  const p = await call('POST', '/api/projects', { company: co, name: 'Kitchen K', data: { v: 1 } }, s.session);
  const parts = [
    { barcode: 'PF-1-C01', unit: 1, code: 'S1', name: 'Side', role: 'Side', route: ['cut', 'edge', 'drill', 'assembly'] },
    { barcode: 'PF-1-C02', unit: 1, code: 'S2', name: 'Side', role: 'Side', route: ['cut', 'edge', 'drill', 'assembly'] },
    { barcode: 'PF-1-C03', unit: 1, code: 'B', name: 'Back', role: 'Back', route: ['cut', 'assembly'] },
  ];
  assert.equal((await call('POST', `/api/projects/${p.data.id}/orders`, { name: 'K', data: { parts: [{ unit: 1 }] } }, s.session)).status, 400);
  const o = await call('POST', `/api/projects/${p.data.id}/orders`, { name: 'Kitchen K', data: { units: [{ pos: 1, name: 'B600' }], parts } }, s.session);
  assert.equal(o.status, 200);
  const cut = (await call('POST', '/api/stations', { company: co, station: 'cut' }, s.session)).data.token;
  const asm = (await call('POST', '/api/stations', { company: co, station: 'assembly', name: 'Bench 2' }, s.session)).data.token;
  assert.equal((await call('POST', '/api/stations', { company: co, station: 'paint' }, s.session)).status, 400);
  // the tablet: no account
  const home = await call('GET', `/api/station/${cut}`);
  assert.equal(home.data.orders.length, 1);
  assert.equal(home.data.orders[0].progress.text, '0 of 3 parts cut');
  const sc = await call('POST', `/api/station/${cut}/scan`, { barcode: 'pf-1-c03' });
  assert.equal(sc.data.part.code, 'B');
  assert.equal(sc.data.here, true);
  assert.equal(sc.data.next, 'cut');
  assert.equal((await call('POST', `/api/station/${cut}/scan`, { barcode: 'NOPE' })).status, 404);
  for (const b of ['PF-1-C01', 'PF-1-C03']) await call('POST', `/api/station/${cut}/done`, { order: o.data.id, barcode: b });
  let list = await call('GET', `/api/projects/${p.data.id}/orders`, null, s.session);
  assert.equal(list.data[0].progress.text, '2 of 3 parts cut');
  // marking twice counts once; undo takes it back
  await call('POST', `/api/station/${cut}/done`, { order: o.data.id, barcode: 'PF-1-C01' });
  await call('POST', `/api/station/${cut}/done`, { order: o.data.id, barcode: 'PF-1-C02' });
  list = await call('GET', `/api/projects/${p.data.id}/orders`, null, s.session);
  assert.equal(list.data[0].progress.stage, 'edge');
  assert.equal(list.data[0].progress.text, '0 of 2 parts edged');
  // the back skips edging and drilling: assembly takes it, a side at assembly is told what is still missing
  const back = await call('POST', `/api/station/${asm}/scan`, { barcode: 'PF-1-C03' });
  assert.deepEqual(back.data.before, []);
  const side = await call('POST', `/api/station/${asm}/scan`, { barcode: 'PF-1-C01' });
  assert.deepEqual(side.data.before, ['edge', 'drill']);
  assert.equal((await call('POST', `/api/station/${cut}/done`, { order: o.data.id, barcode: 'NOPE' })).status, 404);
  // the timeline has the milestone, the portal shows the stage
  const tl = await call('GET', `/api/projects/${p.data.id}/timeline`, null, s.session);
  assert.ok(tl.data.some((e) => e.text === 'Cutting finished: all 3 parts cut'));
  const portal = await call('POST', '/api/portals', { company: co, project: p.data.id, meta: { client: 'Mira', quote: { total: 1000, lines: [] } } }, s.session);
  const pub = await call('GET', `/api/portals/${portal.data.token}`);
  assert.equal(pub.data.production.label, 'Edge banding');
  // a closed station link stops working
  await call('DELETE', `/api/stations/${cut}`, null, s.session);
  assert.equal((await call('GET', `/api/station/${cut}`)).status, 404);
  await server.closeAll();
});

test('live editing: hello, ops numbered and relayed, presence, comments, viewers read only', async () => {
  const { server, call, signIn } = await start();
  const ana = await signIn('ana@example.com'), c = ana.companies[0].id;
  const ben = await signIn('ben@example.com'), eve = await signIn('eve@example.com');
  await call('POST', `/api/companies/${c}/members`, { email: 'ben@example.com', role: 'designer' }, ana.session);
  await call('POST', `/api/companies/${c}/members`, { email: 'eve@example.com', role: 'viewer' }, ana.session);
  const p = await call('POST', '/api/projects', { company: c, name: 'K', data: { a: 1 } }, ana.session);
  const url = `ws://127.0.0.1:${server.address().port}/api/live`;
  const connect = (session, project = p.data.id) => new Promise((resolve, reject) => {
    const ws = new WebSocket(url), inbox = [], waiters = [];
    ws.next = (type) => new Promise((r) => { const i = inbox.findIndex((m) => m.type === type); if (i >= 0) r(inbox.splice(i, 1)[0]); else waiters.push([type, r]); });
    ws.onmessage = (e) => { const m = JSON.parse(e.data), w = waiters.findIndex(([t]) => t === m.type); if (w >= 0) waiters.splice(w, 1)[0][1](m); else inbox.push(m); };
    ws.onopen = () => { ws.send(JSON.stringify({ type: 'hello', session, project })); resolve(ws); };
    ws.onerror = reject;
  });
  const a = await connect(ana.session);
  const wa = await a.next('welcome');
  assert.equal(wa.peers.length, 0);
  assert.equal(wa.you.edit, true);
  const b = await connect(ben.session);
  const wb = await b.next('welcome');
  assert.equal(wb.peers[0].name, 'ana');
  assert.equal((await a.next('join')).peer.name, 'ben');
  // an op from Ben: numbered, relayed to Ana, acknowledged to Ben
  const patch = { insts: { I1: { id: 'I1', defId: 'D1', pos: [100, 0, 0] } } };
  b.send(JSON.stringify({ type: 'op', ref: 7, name: 'Move', patch }));
  const op = await a.next('op'), ack = await b.next('ack');
  assert.deepEqual(op.patch, patch);
  assert.equal(op.from, wb.you.id);
  assert.equal(ack.ref, 7);
  assert.equal(ack.serial, op.serial);
  // presence
  a.send(JSON.stringify({ type: 'presence', at: [1, 2, 3], sel: ['I1'] }));
  const pr = await b.next('presence');
  assert.deepEqual(pr.at, [1, 2, 3]);
  // a viewer watches but cannot edit
  const e = await connect(eve.session);
  assert.equal((await e.next('welcome')).you.edit, false);
  e.send(JSON.stringify({ type: 'op', ref: 1, name: 'X', patch }));
  assert.match((await e.next('error')).error, /Viewers/);
  // comments pinned to an instance reach everyone live
  const cm = await call('POST', `/api/projects/${p.data.id}/comments`, { target: 'I1', text: 'Move this 50 mm left?' }, ana.session);
  assert.equal(cm.status, 200);
  assert.equal((await b.next('comment')).comment.text, 'Move this 50 mm left?');
  const reply = await call('POST', `/api/projects/${p.data.id}/comments`, { target: 'I1', text: 'Done', parent: cm.data.id }, ben.session);
  await call('PUT', `/api/comments/${cm.data.id}`, { resolved: true }, ana.session);
  const list = await call('GET', `/api/projects/${p.data.id}/comments`, null, eve.session);
  assert.equal(list.data.length, 2);
  assert.ok(list.data.every((x) => x.resolved));
  assert.equal(list.data[1].parent, cm.data.id);
  assert.equal((await call('POST', `/api/projects/${p.data.id}/comments`, { target: 'I1', text: 'x' }, eve.session)).status, 403);
  void reply;
  // leaving
  b.close();
  assert.equal((await a.next('leave')).id, wb.you.id);
  // a bad session is refused
  const x = await connect('nope');
  assert.match((await x.next('error')).error, /Session/);
  a.close(); e.close();
  await server.closeAll();
});

test('render farm: a job is priced, claimed by a worker, rendered, downloaded; cancel and stale jobs', async () => {
  const { server, call, signIn } = await start();
  const s = await signIn('ana@example.com'), co = s.companies[0].id;
  const p = await call('POST', '/api/projects', { company: co, name: 'K', data: { v: 1 } }, s.session);
  const data = { instances: [], definitions: [], room: {} }, view = { name: 'Front', p: [0, -3000, 1500], t: [0, 0, 900] };
  assert.equal((await call('POST', '/api/renders', { company: co, data, scenes: [] }, s.session)).status, 400);
  const j = await call('POST', '/api/renders', { company: co, project: p.data.id, name: 'K', data, settings: { quality: 'high', output: 'hd' }, scenes: [view, { ...view, name: 'Side' }] }, s.session);
  assert.equal(j.status, 200);
  assert.equal(j.data.price, 1.55); // 2 × 0.15 × 2.07 MP × 2.5
  // workers need the token
  const w = (method, path, body, raw) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { Authorization: 'Bearer wk-secret', 'X-Worker': 'gpu-1', ...(raw ? {} : { 'Content-Type': 'application/json' }) }, body: raw || (body ? JSON.stringify(body) : undefined) }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => null) }));
  assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/api/worker/claim`, { method: 'POST', headers: { Authorization: 'Bearer nope' } })).status, 401);
  const c = await w('POST', '/api/worker/claim');
  assert.equal(c.data.job.id, j.data.id);
  assert.deepEqual(c.data.job.data, data);
  assert.equal(c.data.job.scenes.length, 2);
  assert.equal((await w('POST', '/api/worker/claim')).data.job, null); // nothing else queued
  assert.equal((await w('POST', `/api/worker/jobs/${j.data.id}/progress`, { progress: 0.5, note: 'view 1 of 2' })).data.cancel, false);
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  assert.equal((await w('PUT', `/api/worker/jobs/${j.data.id}/files/01-Front.png`, null, png)).status, 200);
  assert.equal((await w('POST', `/api/worker/jobs/${j.data.id}/done`, {})).data.status, 'done');
  const got = await call('GET', `/api/renders/${j.data.id}`, null, s.session);
  assert.equal(got.data.status, 'done');
  assert.deepEqual(got.data.files, ['01-Front.png']);
  const file = await fetch(`http://127.0.0.1:${server.address().port}/api/renders/${j.data.id}/files/01-Front.png`, { headers: { Authorization: `Bearer ${s.session}` } });
  assert.equal(file.headers.get('content-type'), 'image/png');
  assert.equal(Buffer.from(await file.arrayBuffer()).toString('hex'), '89504e470d0a1a0a');
  // cancel: queued at once, running at the next progress report
  const k = await call('POST', '/api/renders', { company: co, data, scenes: [view] }, s.session);
  assert.equal((await call('DELETE', `/api/renders/${k.data.id}`, null, s.session)).data.status, 'cancelled');
  const r = await call('POST', '/api/renders', { company: co, data, scenes: [view] }, s.session);
  await w('POST', '/api/worker/claim');
  await call('DELETE', `/api/renders/${r.data.id}`, null, s.session);
  assert.equal((await w('POST', `/api/worker/jobs/${r.data.id}/progress`, { progress: 0.1 })).data.cancel, true);
  assert.equal((await w('POST', `/api/worker/jobs/${r.data.id}/done`, {})).data.status, 'cancelled');
  // the timeline
  const tl = await call('GET', `/api/projects/${p.data.id}/timeline`, null, s.session);
  assert.ok(tl.data.some((e) => /Cloud render sent: 2 views, High/.test(e.text)) && tl.data.some((e) => e.text === 'Cloud render finished: 1 image'));
  await server.closeAll();
});

test('marketplace: publish, search, install, paid checkout (development), reviews, versions, withdraw', async () => {
  const server = await createServer({ dataDir: ':memory:', devLinks: true, paymentsDev: true });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, token) => { const r = await fetch(base + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); let d = null; try { d = await r.json(); } catch { /* no body */ } return { status: r.status, data: d }; };
  const signIn = async (email) => { const a = await call('POST', '/api/auth/request', { email }); return (await call('POST', '/api/auth/verify', { token: a.data.devToken })).data; };
  const pub = await signIn('studio@example.com'), buy = await signIn('maker@example.com');
  const P = pub.companies[0].id, B = buy.companies[0].id;
  assert.equal((await call('POST', '/api/market', { company: P, kind: 'unit', title: 'Corner carousel', licence: 'nope', data: {} }, pub.session)).status, 400);
  const free = await call('POST', '/api/market', { company: P, kind: 'unit', title: 'Corner carousel 900', description: 'A blind corner with a carousel', tags: 'corner, carousel', licence: 'free', data: { defs: [{ id: 'D1' }] } }, pub.session);
  const paid = await call('POST', '/api/market', { company: P, kind: 'kitchen', title: 'Scandi L kitchen', licence: 'paid', price: 19, data: { project: { instances: [] } } }, pub.session);
  assert.equal(paid.status, 200);
  // search (no account needed)
  assert.deepEqual((await call('GET', '/api/market?q=carousel')).data.map((x) => x.title), ['Corner carousel 900']);
  assert.equal((await call('GET', '/api/market?kind=kitchen')).data[0].price, 19);
  // install: free at once; paid after checkout
  const inst = await call('POST', `/api/market/${free.data.id}/install`, { company: B }, buy.session);
  assert.deepEqual(inst.data.data, { defs: [{ id: 'D1' }] });
  assert.equal((await call('POST', `/api/market/${paid.data.id}/install`, { company: B }, buy.session)).status, 402);
  assert.equal((await call('POST', `/api/market/${paid.data.id}/checkout`, { company: B }, buy.session)).data.dev, true);
  assert.equal((await call('POST', `/api/market/${paid.data.id}/install`, { company: B }, buy.session)).status, 200);
  // reviews: installers only, not the publisher
  assert.equal((await call('POST', `/api/market/${free.data.id}/reviews`, { stars: 5 }, pub.session)).status, 403);
  const rv = await call('POST', `/api/market/${free.data.id}/reviews`, { stars: 4, text: 'Fits our blind corners' }, buy.session);
  assert.equal(rv.data.rating, 4);
  await call('POST', `/api/market/${free.data.id}/reviews`, { stars: 5, text: 'Even better in v2' }, buy.session); // a second review replaces the first
  const det = await call('GET', `/api/market/${free.data.id}`);
  assert.equal(det.data.rating, 5); assert.equal(det.data.reviews, 1); assert.equal(det.data.reviewList[0].text, 'Even better in v2');
  // a new version: the buyer sees the update, installs it
  assert.equal((await call('PUT', `/api/market/${free.data.id}`, { data: { defs: [{ id: 'D2' }] }, notes: 'Soft-close shelves' }, pub.session)).data.version, 2);
  let mine = (await call('GET', `/api/market-owned?company=${B}`, null, buy.session)).data;
  assert.equal(mine.find((x) => x.id === free.data.id).update, true);
  assert.deepEqual((await call('POST', `/api/market/${free.data.id}/install`, { company: B }, buy.session)).data.data, { defs: [{ id: 'D2' }] });
  mine = (await call('GET', `/api/market-owned?company=${B}`, null, buy.session)).data;
  assert.equal(mine.find((x) => x.id === free.data.id).update, false);
  // withdrawn: gone from the market, kept by those who have it
  await call('DELETE', `/api/market/${free.data.id}`, null, pub.session);
  assert.equal((await call('GET', '/api/market?q=carousel')).data.length, 0);
  assert.equal((await call('POST', `/api/market/${free.data.id}/install`, { company: B }, buy.session)).status, 200);
  await server.closeAll();
});

test('assistant: a plan from the model hook; not set up → 501; empty prompt → 400', async () => {
  const { server, call, signIn } = await start();
  const s = await signIn('ana@example.com'), co = s.companies[0].id;
  assert.equal((await call('POST', '/api/assistant', { company: co, prompt: '' }, s.session)).status, 400);
  const r = await call('POST', '/api/assistant', { company: co, prompt: 'oak fronts', context: { units: [] } }, s.session);
  assert.ok([501, 502].includes(r.status)); // no SDK or no credentials here: says it is not set up
  await server.closeAll();
  const srv = await createServer({ dataDir: ':memory:', devLinks: true, assistant: async (prompt, ctx, { schema }) => ({ summary: `${prompt} (${ctx.units.length})`, actions: [{ op: 'set_style', ids: [], style: 'nordic', why: schema.required.join(',') }] }) });
  await new Promise((res) => srv.listen(0, res));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const a = await fetch(`${base}/api/auth/request`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'ben@example.com' }) }).then((x) => x.json());
  const v = await fetch(`${base}/api/auth/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: a.devToken }) }).then((x) => x.json());
  const p = await fetch(`${base}/api/assistant`, { method: 'POST', headers: { Authorization: `Bearer ${v.session}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ company: v.companies[0].id, prompt: 'Nordic please', context: { units: [1, 2] } }) }).then((x) => x.json());
  assert.equal(p.summary, 'Nordic please (2)');
  assert.equal(p.actions[0].why, 'summary,actions');
  await srv.closeAll();
});

test('telemetry: anonymous events stored as counts, unknown kinds dropped, summary behind the admin token', async () => {
  const server = await createServer({ dataDir: ':memory:', telemetryAdminToken: 'tok-123' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (body) => fetch(`${base}/api/telemetry`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, data: await r.json() }));
  assert.equal((await post({ install: 'x', events: [] })).status, 400);
  const r = await post({ install: 'install-abc123', events: [{ kind: 'command', name: 'drawings' }, { kind: 'command', name: 'drawings' }, { kind: 'milestone', name: 'first kitchen', value: 42 }, { kind: 'project', name: 'secret' }, { kind: 'command', name: '<script>' }] });
  assert.equal(r.data.stored, 4); // the unknown kind is dropped; the name is cleaned
  assert.equal((await fetch(`${base}/api/telemetry/summary`)).status, 401);
  const s = await (await fetch(`${base}/api/telemetry/summary`, { headers: { 'X-Admin-Token': 'tok-123' } })).json();
  assert.equal(s.installs, 1);
  assert.equal(s.events.find((e) => e.name === 'drawings').count, 2);
  assert.equal(s.events.find((e) => e.name === 'first kitchen').avg, 42);
  assert.ok(!s.events.some((e) => /secret|</.test(e.name)));
  await server.closeAll();
});

test('certification: questions without answers, graded on the server for the set given, certificate verifiable', async () => {
  const { server, call, signIn } = await start();
  const s = await signIn('ana@example.com');
  assert.equal((await call('GET', '/api/quiz')).status, 401);
  const qz = (await call('GET', '/api/quiz', null, s.session)).data;
  assert.equal(qz.questions.length, 15);
  assert.ok(qz.questions.every((x) => !('a' in x) && !('why' in x)));
  const bank = JSON.parse((await import('fs')).readFileSync(new URL('../quiz.json', import.meta.url), 'utf8'));
  const right = Object.fromEntries(qz.questions.map((x) => [x.id, bank.questions.find((b) => b.id === x.id).a]));
  // answering other questions than the ones given does not count
  const other = bank.questions.find((b) => !right[b.id] && right[b.id] !== 0);
  assert.equal((await call('POST', '/api/quiz/grade', { ticket: qz.ticket, answers: { [other.id]: other.a } }, s.session)).status, 400);
  assert.equal((await call('POST', '/api/quiz/grade', { ticket: 'x.y.z', answers: right }, s.session)).status, 400);
  // 11 of 15 right: not passed
  const ids = Object.keys(right), fail4 = { ...right }; for (const k of ids.slice(0, 4)) fail4[k] = (right[k] + 1) % 4;
  const g1 = (await call('POST', '/api/quiz/grade', { ticket: qz.ticket, answers: fail4, name: 'Ana K' }, s.session)).data;
  assert.equal(g1.score, 11); assert.equal(g1.passed, false); assert.equal(g1.certificate, null);
  assert.ok(g1.results.every((r) => typeof r.why === 'string'));
  const g2 = (await call('POST', '/api/quiz/grade', { ticket: qz.ticket, answers: right, name: 'Ana K' }, s.session)).data;
  assert.equal(g2.passed, true); assert.equal(g2.score, 15);
  const v = await call('GET', `/api/certificates/${g2.certificate.code}`);
  assert.equal(v.data.name, 'Ana K'); assert.equal(v.data.score, 15);
  assert.equal((await call('GET', '/api/certificates/ABCDEF123456')).status, 404);
  await server.closeAll();
});
