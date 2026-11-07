// Roadmap item 19: accounts and cloud projects, against a real cloud server (../../../../cloud/server.mjs, in memory).
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export const name = 'Item 19 · accounts and cloud projects';
const here = path.dirname(fileURLToPath(import.meta.url));
const wait = (t, ms) => t.app((ms) => new Promise((r) => setTimeout(r, ms)), ms);
async function until(t, fn, arg, ms = 6000) {
  const t0 = Date.now();
  for (;;) { const v = await t.app(fn, arg); if (v || Date.now() - t0 > ms) return v; await new Promise((r) => setTimeout(r, 100)); }
}

export default async function (t) {
  const { createServer } = await import(pathToFileURL(path.resolve(here, '../../../../cloud/server.mjs')).href);
  const server = await createServer({ dataDir: ':memory:', devLinks: true, appUrl: t.page.url() });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await t.kitchen();
    await t.app((base) => { app.cloud.base = base; }, base);

    // ---- sign in through the dialog (development server: the link is shown instead of e-mailed)
    await t.app(() => app.cmd('cloud-signin'));
    await t.page.fill('#cl-email', 'ana@example.com');
    await t.page.click('#cl-send');
    await t.page.waitForSelector('#cl-dev', { timeout: 5000 });
    await t.page.click('#cl-dev');
    const signed = await until(t, () => app.cloud.signedIn && app.cloud.user.email);
    t.check(signed === 'ana@example.com', `signed in with a sign-in link (${signed})`);
    const offer = await until(t, () => /Upload this browser/.test(document.querySelector('#modal-title')?.textContent || ''));
    t.check(offer, 'the first sign-in offers to upload this browser\'s projects');
    await t.page.click('[data-up="no"]');

    // ---- save to the cloud, then every change syncs by itself
    await t.app(() => app.cmd('cloud-save'));
    const saved = await until(t, () => app.cloudSync.project?.version === 1 && app.cloudState() === 'synced' && app.cloudSync.project);
    t.check(saved, `the project is saved to the cloud (version ${saved?.version})`);
    const dotTitle = await t.app(() => document.querySelector('#save-dot').title);
    t.check(/Saved to the cloud .* version 1/.test(dotTitle), `the save dot says so ("${dotTitle}")`);
    await t.app(() => { const M = app.model, i = [...M.instances.values()][0]; M.op('Move', () => M.updateInstance(i.id, (x) => { x.pos = [x.pos[0], x.pos[1], x.pos[2] + 5]; })); });
    const pending = await t.app(() => app.cloudState());
    const v2 = await until(t, () => app.cloudSync.project?.version === 2 && app.cloudState() === 'synced');
    t.check(pending === 'pending' && v2, 'a change is synced a moment later (version 2)');
    const onServer = await t.app(async () => { const p = await app.cloud.open(app.cloudSync.project.id); return { v: p.version, n: p.data.instances.length, local: app.model.instances.size }; });
    t.check(onServer.v === 2 && onServer.n === onServer.local, `the server has the same project (${onServer.n} items)`);

    // ---- someone else saves in between: a conflict, and "Load their version"
    const theirs = await t.app(async () => {
      const C = app.cloud, P = app.cloudSync.project, p = await C.open(P.id);
      p.data.instances = p.data.instances.slice(0, 3); // another device keeps only three items
      await C.save(P.id, p.version, p.data, P.name);
      return 3;
    });
    await t.app(() => { const M = app.model, i = [...M.instances.values()][1]; M.op('Move', () => M.updateInstance(i.id, (x) => { x.pos = [x.pos[0] + 10, x.pos[1], x.pos[2]]; })); });
    const conflict = await until(t, () => app.cloudState() === 'conflict' && /Newer version/.test(document.querySelector('#modal-title')?.textContent || ''));
    t.check(conflict, 'a save that does not build on the newest version is a conflict, not an overwrite');
    await t.page.click('[data-cf="theirs"]');
    const loaded = await until(t, (n) => app.model.instances.size === n && app.cloudState() === 'synced' && app.cloudSync.project.version, theirs);
    t.check(loaded === 3, `"Load their version" opens version 3 with their ${theirs} items`);

    // ---- offline: changes wait, and go out when the connection is back
    await t.app(() => { app.cloud.base = 'http://127.0.0.1:9'; const M = app.model, i = [...M.instances.values()][0]; M.op('Move', () => M.updateInstance(i.id, (x) => { x.pos = [x.pos[0] + 10, x.pos[1], x.pos[2]]; })); });
    const off = await until(t, () => app.cloudState() === 'offline');
    t.check(off, 'without a connection the state is "offline" (the work stays in the browser)');
    await t.app((base) => { app.cloud.base = base; window.dispatchEvent(new Event('online')); }, base);
    const back = await until(t, () => app.cloudState() === 'synced' && app.cloudSync.project.version === 4);
    t.check(back, 'back online, the waiting change is saved (version 4)');

    // ---- a new project unlinks; Cloud projects ▸ Open brings the cloud one back
    await t.app(() => { app.newRoom(4000, 3000, 2600, 100); });
    t.check(await t.app(() => !app.cloudSync.project && app.cloudState() === 'local'), 'a new project is not the cloud project');
    await t.app(() => app.cmd('cloud-projects'));
    await t.page.waitForSelector('[data-cp-open]', { timeout: 5000 });
    const rows = await t.app(() => document.querySelectorAll('[data-cp-open]').length);
    await t.page.click('[data-cp-open]');
    const reopened = await until(t, () => app.cloudSync.project?.version === 4 && app.model.instances.size === 3 && app.cloudState() === 'synced');
    t.check(rows === 1 && reopened, 'Cloud projects ▸ Open loads it again, linked (version 4)');
    const vers = await t.app(async () => (await app.cloud.versions(app.cloudSync.project.id)).map((v) => v.version));
    t.check(vers.join() === '4,3,2,1', `every version is kept (${vers})`);

    // ---- "Upload this browser's projects": the versions saved by name become cloud projects
    const up = await t.app(async () => {
      const { saveVersion } = await import('./js/ui/history.js');
      await saveVersion(app, 'Before the client meeting');
      const comp = app.cloud.user.companies[0].id, before = (await app.cloud.list(comp)).length;
      app.cmd('cloud-upload');
      for (let k = 0; k < 40 && (await app.cloud.list(comp)).length === before; k++) await new Promise((r) => setTimeout(r, 100));
      const list = await app.cloud.list(comp);
      return { before, after: list.length, names: list.map((p) => p.name) };
    });
    t.check(up.after === up.before + 1 && up.names.some((n) => /Before the client meeting/.test(n)), `a named browser version is uploaded as a cloud project (${up.names.join(' | ')})`);
  } finally {
    await server.closeAll();
  }
}
