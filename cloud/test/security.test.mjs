// Security and compliance (roadmap item 30): encryption at rest, signed render links, viewers cannot write, the audit
// chain (and tampering found), GDPR export and deletion, and data that another key cannot read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createServer } from '../server.mjs';
import { openDB } from '../db.mjs';

const KEY = 'a'.repeat(64);

async function boot(db, extra = {}) {
  const server = await createServer({ db, devLinks: true, dataKey: KEY, workerToken: 'w', paymentsDev: true, ...extra });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, token) => {
    const r = await fetch(base + p, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let d = null; try { d = await r.json(); } catch { /* no body */ }
    return { status: r.status, data: d };
  };
  const signIn = async (email) => { const a = await call('POST', '/api/auth/request', { email }); return (await call('POST', '/api/auth/verify', { token: a.data.devToken })).data; };
  return { server, base, call, signIn };
}

test('security: at rest, signed links, viewers, audit chain, GDPR', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'profin-sec-'));
  const db = await openDB({ dataDir: dir });
  const { server, base, call, signIn } = await boot(db);
  try {
    const ana = await signIn('ana@example.com'), co = ana.companies[0].id;
    assert.equal((await call('GET', '/health')).data.encryption, true);

    // at rest: no plaintext in the database or the file store; the API gives it back
    const p = await call('POST', '/api/projects', { company: co, name: 'K', data: { secret: 'Client: Mira Krasniqi' } }, ana.session);
    const raw = await db.q.get('SELECT data FROM project_versions WHERE project_id = ?', p.data.id);
    assert.ok(raw.data.startsWith('enc1:') && !raw.data.includes('Mira'));
    assert.equal((await call('GET', `/api/projects/${p.data.id}`, null, ana.session)).data.data.secret, 'Client: Mira Krasniqi');
    await fetch(`${base}/api/assets/A1?company=${co}`, { method: 'PUT', headers: { Authorization: `Bearer ${ana.session}`, 'Content-Type': 'application/octet-stream' }, body: Buffer.from('photo of Mira') });
    const onDisk = await db.files.get(co, 'A1');
    assert.equal(onDisk.subarray(0, 4).toString(), 'PFE1');
    assert.ok(!onDisk.includes('Mira'));
    const back = await fetch(`${base}/api/assets/A1?company=${co}`, { headers: { Authorization: `Bearer ${ana.session}` } });
    assert.equal(Buffer.from(await back.arrayBuffer()).toString(), 'photo of Mira');

    // the audit log: quote, choice, approval, payment — chained; a changed entry breaks the chain
    const portal = await call('POST', '/api/portals', { company: co, project: p.data.id, meta: { client: 'Mira', quote: { total: 1000, lines: [{}] }, options: [{ id: 'finish', title: 'Finish', default: 'a', choices: [{ id: 'a', label: 'A', delta: 0 }, { id: 'b', label: 'B', delta: 50 }] }] } }, ana.session);
    const tk = portal.data.token;
    await call('POST', `/api/portals/${tk}/choose`, { option: 'finish', choice: 'b' });
    await call('POST', `/api/portals/${tk}/approve`, { name: 'Mira K', signature: `data:image/png;base64,${'A'.repeat(300)}`, accept: true });
    await call('POST', `/api/portals/${tk}/deposit`, {});
    let au = (await call('GET', `/api/companies/${co}/audit`, null, ana.session)).data;
    assert.deepEqual(au.entries.map((e) => e.action), ['quote.sent', 'quote.choice', 'quote.approved', 'deposit.paid']);
    assert.equal(au.intact, true);
    assert.equal(au.entries[2].detail.total, 1050);
    assert.equal(au.entries[2].detail.signature.length, 64);
    await db.q.run('UPDATE audit SET detail = ? WHERE company_id = ? AND n = 3', JSON.stringify({ total: 1 }), co);
    au = (await call('GET', `/api/companies/${co}/audit`, null, ana.session)).data;
    assert.equal(au.intact, false);
    assert.equal(au.broken, 3);

    // a viewer cannot write anything
    const eve = await signIn('eve@example.com');
    await call('POST', `/api/companies/${co}/members`, { email: 'eve@example.com', role: 'viewer' }, ana.session);
    const writes = [
      ['PUT', `/api/projects/${p.data.id}`, { baseVersion: 1, data: {} }], ['DELETE', `/api/projects/${p.data.id}`],
      ['POST', '/api/portals', { company: co, meta: {} }], ['POST', `/api/projects/${p.data.id}/orders`, { data: { parts: [{ barcode: 'x', route: [] }] } }],
      ['POST', '/api/stations', { company: co, station: 'cut' }], ['POST', '/api/renders', { company: co, data: { instances: [] }, scenes: [{ p: [0, 0, 0], t: [0, 0, 0] }] }],
      ['POST', '/api/market', { company: co, kind: 'unit', title: 'X units', licence: 'free', data: {} }], ['POST', `/api/projects/${p.data.id}/comments`, { target: 'I', text: 'x' }],
      ['POST', '/api/assistant', { company: co, prompt: 'x' }], ['POST', '/api/shares', { company: co, name: 'x', meta: {} }], ['GET', `/api/companies/${co}/audit`],
    ];
    for (const [m, u, body] of writes) assert.equal((await call(m, u, body, eve.session)).status, 403, `${m} ${u}`);

    // signed render links: no session needed while valid; a changed signature or no signature is refused
    const job = await call('POST', '/api/renders', { company: co, data: { instances: [] }, scenes: [{ name: 'V', p: [0, 0, 0], t: [1, 1, 1] }] }, ana.session);
    const w = (m, u, raw2) => fetch(base + u, { method: m, headers: { Authorization: 'Bearer w' }, body: raw2 });
    await w('POST', '/api/worker/claim');
    await w('PUT', `/api/worker/jobs/${job.data.id}/files/01-V.png`, Buffer.from('png bytes'));
    const link = (await call('GET', `/api/renders/${job.data.id}`, null, ana.session)).data.links['01-V.png'];
    const got = await fetch(base + link);
    assert.equal(got.status, 200);
    assert.equal(Buffer.from(await got.arrayBuffer()).toString(), 'png bytes');
    assert.equal((await fetch(base + link.replace(/sig=./, 'sig=~'))).status, 401);
    assert.equal((await fetch(`${base}/api/renders/${job.data.id}/files/01-V.png`)).status, 401);

    // GDPR: export, then delete — an owner with members hands over first
    const ex = (await call('GET', '/api/me/export', null, ana.session)).data;
    assert.equal(ex.user.email, 'ana@example.com');
    assert.equal(ex.projects[0].data.secret, 'Client: Mira Krasniqi');
    assert.equal((await call('DELETE', '/api/me', { confirm: 'wrong' }, ana.session)).status, 400);
    assert.equal((await call('DELETE', '/api/me', { confirm: 'ana@example.com' }, ana.session)).status, 409);
    assert.equal((await call('DELETE', '/api/me', { confirm: 'eve@example.com' }, eve.session)).data.deleted, true);
    assert.equal((await call('DELETE', '/api/me', { confirm: 'ana@example.com' }, ana.session)).data.deleted, true);
    assert.equal((await call('GET', '/api/me', null, ana.session)).status, 401);
    assert.equal(await db.q.get('SELECT id FROM projects WHERE id = ?', p.data.id), null);
    assert.equal(await db.files.get(co, 'A1'), null);
    assert.equal(await db.q.get('SELECT id FROM users WHERE email = ?', 'ana@example.com'), null);
  } finally { await server.closeAll(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('security: data sealed under one key cannot be read with another', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'profin-sec2-'));
  let pid;
  {
    const { server, call, signIn } = await boot(await openDB({ dataDir: dir }));
    const z = await signIn('zed@example.com');
    pid = (await call('POST', '/api/projects', { company: z.companies[0].id, name: 'Z', data: { a: 1 } }, z.session)).data.id;
    await server.closeAll();
  }
  const db = await openDB({ dataDir: dir });
  const { server, call, signIn } = await boot(db, { dataKey: 'b'.repeat(64) });
  try {
    const raw = await db.q.get('SELECT data FROM project_versions WHERE project_id = ?', pid);
    assert.ok(raw.data.startsWith('enc1:'));
    // reading it through the API with the wrong key fails (GCM authentication), it is never returned garbled
    const z = await signIn('zed@example.com');
    const r = await call('GET', `/api/projects/${pid}`, null, z.session);
    assert.equal(r.status, 500);
  } finally { await server.closeAll(); fs.rmSync(dir, { recursive: true, force: true }); }
});
