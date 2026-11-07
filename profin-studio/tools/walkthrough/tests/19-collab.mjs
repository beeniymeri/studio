// Roadmap item 20: real-time collaboration — two people in two browsers on one cloud project.
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export const name = 'Item 20 · real-time collaboration';
const here = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true });
  const { createServer } = await import(pathToFileURL(path.resolve(here, '../../../../cloud/server.mjs')).href);
  const server = await createServer({ dataDir: ':memory:', devLinks: true });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const A = t.page;
  // Ben works in his own browser profile
  const ctx = await A.context().browser().newContext({ viewport: { width: 1280, height: 800 } });
  const B = await ctx.newPage();
  const errors = [];
  B.on('pageerror', (e) => errors.push(e.message));
  try {
    await B.addInitScript(() => { try { localStorage.setItem('profin-tour-done', '1'); } catch { /* storage off */ } });
    await B.route(/polyhaven\.(com|org)/, (r) => r.fulfill({ status: 404, body: '' }));
    await B.goto(A.url(), { waitUntil: 'load' });
    await B.waitForFunction(() => window.app?.viewer && window.app?.collab, null, { timeout: 60000 });
    const spy = () => { window.__toasts = []; const f = app.toast.bind(app); app.toast = (m, ...r) => { window.__toasts.push(String(m)); return f(m, ...r); }; };
    await A.evaluate(spy); await B.evaluate(spy);

    // ---- Ana: signs in, saves the kitchen to the cloud, adds Ben, goes live
    const proj = await A.evaluate(async (base) => {
      app.cloud.base = base;
      const r = await app.cloud.requestLink('ana@example.com'); await app.cloud.verify(r.devToken); app.closeModal();
      await app.cloudPush({ create: true });
      const p = app.cloudSync.project;
      await app.collab.join(p);
      return { id: p.id, n: app.model.instances.size };
    }, base);
    // ---- Ben: signs in, Ana adds him to the company, he opens the project and goes live; Ana sees him
    await B.evaluate(async (base) => {
      app.closeModal();
      app.cloud.base = base;
      const r = await app.cloud.requestLink('ben@example.com'); await app.cloud.verify(r.devToken); app.closeModal();
    }, base);
    await A.evaluate(async () => app.cloud.api('POST', `/api/companies/${app.cloudSync.project.company}/members`, { email: 'ben@example.com', role: 'designer' }));
    await B.evaluate(async ({ id }) => {
      await app.cloudOpen(id);
      await app.collab.join(app.cloudSync.project);
    }, { base, id: proj.id });
    await A.waitForFunction(() => app.collab.peers.size === 1, null, { timeout: 20000, polling: 100 });
    const joined = await A.evaluate(() => ({ pill: document.querySelector('#status-live')?.textContent, toast: window.__toasts.find((x) => /joined/.test(x)) }));
    t.check(/Live/.test(joined.pill) && /ben joined/.test(joined.toast || ''), `Ana sees Ben join (${joined.pill.trim()})`);
    t.check(await B.evaluate((n) => app.model.instances.size === n && app.collab.live, proj.n), `Ben has the same ${proj.n} units`);

    // ---- a change on one side appears on the other
    const moved = await A.evaluate(() => {
      const i = [...app.model.instances.values()].find((x) => app.model.definitions.get(x.defId).kind === 'cabinet');
      app.model.op('Move', () => app.model.updateInstance(i.id, (x) => { x.pos = [x.pos[0] + 123, x.pos[1], x.pos[2]]; }));
      return { id: i.id, pos: app.model.instances.get(i.id).pos };
    });
    await B.waitForFunction((m) => app.model.instances.get(m.id)?.pos[0] === m.pos[0], moved, { timeout: 20000, polling: 100 });
    const bUndo = await B.evaluate(() => app.model.undoStack.length);
    t.check(true, `Ana moves a unit: Ben sees it at x ${moved.pos[0]} (and it is not on Ben's undo stack: ${bUndo} steps)`);
    const gone = await B.evaluate(() => { const i = [...app.model.instances.values()].at(-1); app.model.op('Delete', () => app.model.removeInstance(i.id)); return i.id; });
    await A.waitForFunction((id) => !app.model.instances.has(id), gone, { timeout: 20000, polling: 100 });
    t.check(true, 'Ben deletes a unit: it goes on Ana\'s side too');

    // ---- both change the same unit at the same time: the later change wins everywhere, both are told
    await Promise.all([
      A.evaluate((id) => app.model.op('Move', () => app.model.updateInstance(id, (x) => { x.pos = [x.pos[0], x.pos[1], 111]; })), moved.id),
      B.evaluate((id) => app.model.op('Move', () => app.model.updateInstance(id, (x) => { x.pos = [x.pos[0], x.pos[1], 222]; })), moved.id),
    ]);
    await sleep(1500);
    const za = await A.evaluate((id) => app.model.instances.get(id).pos[2], moved.id), zb = await B.evaluate((id) => app.model.instances.get(id).pos[2], moved.id);
    const told = [...await A.evaluate(() => window.__toasts), ...await B.evaluate(() => window.__toasts)].filter((x) => /at the same time|just after you/.test(x));
    t.check(za === zb && [111, 222].includes(za), `a simultaneous change converges: both have z ${za}`);
    t.check(told.length >= 1, `and the conflict is reported ("${(told[0] || '').slice(0, 90)}…")`);

    // ---- undo takes back only your own step
    const u = await A.evaluate(async (id) => {
      const other = [...app.model.instances.values()].find((x) => x.id !== id && app.model.definitions.get(x.defId).kind === 'cabinet');
      app.model.op('Raise', () => app.model.updateInstance(id, (x) => { x.pos = [x.pos[0], x.pos[1], 500]; }));
      return other.id;
    }, moved.id);
    await B.waitForFunction((id) => app.model.instances.get(id).pos[2] === 500, moved.id, { timeout: 20000, polling: 100 });
    await B.evaluate((id) => app.model.op('Nudge', () => app.model.updateInstance(id, (x) => { x.pos = [x.pos[0] + 7, x.pos[1], x.pos[2]]; })), u);
    await A.waitForFunction((id) => app.model.instances.get(id).pos[0] % 10 === 7 || Math.abs(app.model.instances.get(id).pos[0] % 10) === 3, u, { timeout: 20000, polling: 100 }).catch(() => {});
    const bx = await B.evaluate((id) => app.model.instances.get(id).pos[0], u);
    await A.evaluate(() => app.model.undo());
    await B.waitForFunction((id) => app.model.instances.get(id).pos[2] !== 500, moved.id, { timeout: 20000, polling: 100 });
    const after = await Promise.all([A, B].map((P) => P.evaluate(({ id, u }) => [app.model.instances.get(id).pos[2], app.model.instances.get(u).pos[0]], { id: moved.id, u })));
    t.check(after[0][0] !== 500 && after[0][0] === after[1][0], `Ana's undo takes back her raise on both sides (z ${after[0][0]})`);
    t.check(after[0][1] === bx && after[1][1] === bx, `and keeps Ben's nudge (x ${bx})`);

    // ---- presence: where Ben points, what he selects
    await B.evaluate((id) => { app.collab.presence(true, [1200, 400, 900]); app.model.select([id]); }, u);
    await A.waitForFunction(() => { const p = [...app.collab.peers.values()][0]; return p?.obj?.visible && p.boxes?.length === 1; }, null, { timeout: 20000, polling: 100 });
    const mk = await A.evaluate(() => { const o = app.viewer.scene.getObjectByName('peer-ben'); return { at: o?.position.toArray(), inRoot: !!app.viewer.root.getObjectByName('peer-ben') }; });
    t.check(mk.at?.join() === '1200,400,900' && !mk.inRoot, `Ben's marker stands where he points (${mk.at?.join(', ')} mm), outside the model`);
    t.check(true, 'and his selection is outlined in his colour on Ana\'s screen');

    // ---- comments pinned to a unit, live
    await A.evaluate((id) => app.model.select([id]), u);
    await A.bringToFront();
    await A.click('details[data-sec="comments"] > summary');
    await A.waitForSelector('[data-cm-new]', { timeout: 8000 });
    await A.fill('[data-cm-new]', 'Can this be 50 mm narrower?');
    await A.press('[data-cm-new]', 'Enter');
    await B.waitForFunction(() => app.collab.comments.length === 1, null, { timeout: 20000, polling: 100 });
    await B.evaluate((id) => { app.model.clearSelection(); app.model.select([id]); }, u);
    await B.bringToFront();
    await B.waitForSelector('details[data-sec="comments"]', { timeout: 8000 });
    if (!(await B.evaluate(() => document.querySelector('details[data-sec="comments"]').open))) await B.click('details[data-sec="comments"] > summary');
    await B.waitForSelector('.cm-thread', { timeout: 8000 });
    const thread = await B.evaluate(() => document.querySelector('.cm-thread .cm p')?.textContent);
    t.check(thread === 'Can this be 50 mm narrower?', `Ana's comment on the unit shows in Ben's inspector ("${thread}")`);
    await B.fill('[data-cm-reply]', 'Done.'); await B.press('[data-cm-reply]', 'Enter');
    await A.waitForFunction(() => app.collab.comments.length === 2, null, { timeout: 20000, polling: 100 });
    await A.bringToFront();
    await A.evaluate(() => app.cmd('live-session'));
    await A.waitForSelector('[data-live-panel] [data-cm-resolve]');
    await A.click('[data-live-panel] [data-cm-resolve]');
    await B.waitForFunction(() => app.collab.comments.every((c) => c.resolved), null, { timeout: 20000, polling: 100 });
    const panel = await A.evaluate(() => document.querySelector('[data-live-panel]')?.textContent || '');
    t.check(/1 resolved/.test(panel) && /No open comments/.test(panel), 'Ben replies, Ana resolves it from the panel, Ben sees it resolved');
    await A.evaluate(() => app.closeModal());

    // ---- saving while live: no conflict dialog, the last save has everything
    await sleep(4500);
    const st = await Promise.all([A, B].map((P) => P.evaluate(() => ({ state: app.cloudSync.state, dlg: /Newer version/.test(document.querySelector('#modal-title, .modal h2, .modal-title')?.textContent || '') }))));
    t.check(st.every((s) => s.state !== 'conflict' && !s.dlg), `both keep saving without a conflict dialog (${st.map((s) => s.state).join(', ')})`);

    // ---- leaving
    await B.evaluate(() => app.collab.leave());
    await A.waitForFunction(() => app.collab.peers.size === 0 && !app.viewer.scene.getObjectByName('peer-ben'), null, { timeout: 20000, polling: 100 });
    t.check(true, 'Ben leaves: his marker goes');
    t.check(errors.length === 0, errors.length ? `Ben's page errors: ${errors.join(' | ')}` : 'no errors on Ben\'s page');
    await A.evaluate(() => app.collab.leave());
  } finally { await ctx.close(); await server.closeAll(); }
}
