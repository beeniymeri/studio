// Roadmap item 28: telemetry (opt-in, no project data) and crash recovery.
// Errors are simulated with dispatched ErrorEvent / PromiseRejectionEvent: the same handlers, without failing the run.
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export const name = 'Item 28 · telemetry and crash recovery';
const here = path.dirname(fileURLToPath(import.meta.url));

export default async function (t) {
  const { createServer } = await import(pathToFileURL(path.resolve(here, '../../../../cloud/server.mjs')).href);
  const server = await createServer({ dataDir: ':memory:', devLinks: true, telemetryAdminToken: 'admin-test' });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`, P = t.page;
  try {
    // ---- off by default: nothing is collected
    const off = await t.app(async (base) => {
      app.cloud.base = base;
      const T = await import('./js/modules/telemetry.js');
      app.cmd('zoom-ext');
      return { on: T.enabled(), queued: T.state.queue.length, sent: await T.flush(app) };
    }, base);
    t.check(!off.on && off.queued === 0 && off.sent === 0, 'off until the user switches it on: nothing is collected or sent');

    // ---- switched on in the dialog: commands, the first kitchen; sent; the payload has no project data
    await t.app(() => app.cmd('privacy'));
    await P.check('[data-tm-on]');
    const sent = await t.app(async () => {
      const T = await import('./js/modules/telemetry.js');
      app.closeModal();
      app.generate({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true });
      app.cmd('zoom-ext'); app.cmd('drawings'); app.closeModal();
      const q = JSON.stringify(T.state.queue);
      const n = await T.flush(app);
      return { n, kinds: [...new Set(T.state.queue.concat(JSON.parse(q)).map((e) => e.kind))], q, project: app.projectName(), unitIds: [...app.model.instances.keys()].slice(0, 3) };
    });
    t.check(sent.n >= 3 && sent.kinds.includes('command') && sent.kinds.includes('milestone'), `events are sent: ${sent.n} (${sent.kinds.join(', ')})`);
    t.check(!sent.unitIds.some((id) => sent.q.includes(id)) && !/definitions|instances|pos"/.test(sent.q), 'the events carry no project data (no ids, units or positions)');
    const sum = await (await fetch(`${base}/api/telemetry/summary?days=7`, { headers: { 'X-Admin-Token': 'admin-test' } })).json();
    const first = sum.events.find((e) => e.name === 'first kitchen');
    t.check(sum.installs === 1 && sum.events.some((e) => e.name === 'drawings') && first?.avg >= 0, `the summary counts them (${sum.events.length} kinds of event; first kitchen after ${first?.avg} s)`);
    t.check((await fetch(`${base}/api/telemetry/summary`)).status === 401, 'the summary needs the admin token');

    // ---- an error keeps the project as it was; the next start offers it back
    const crash = await t.app(async () => {
      window.dispatchEvent(new ErrorEvent('error', { message: 'Simulated failure', error: new Error('Simulated failure'), filename: location.href }));
      const rej = Promise.reject(new Error('second')); rej.catch(() => {});
      window.dispatchEvent(new PromiseRejectionEvent('unhandledrejection', { promise: rej, reason: new Error('Simulated rejection') }));
      const T = await import('./js/modules/telemetry.js'); await T.state.saving;
      const rec = JSON.parse(localStorage.getItem('profin-crash'));
      const units = app.model.instances.size;
      // after the error the work goes on and autosave keeps a smaller project
      app.model.op('Delete most', () => [...app.model.instances.keys()].slice(3).forEach((id) => app.model.removeInstance(id)));
      sessionStorage.setItem('walkthrough-keep', '1');
      return { after: app.model.instances.size, msg: rec?.message, count: rec?.count, kept: !!rec?.snapshot, recUnits: rec?.units, units };
    });
    t.check(crash.msg === 'Simulated failure' && crash.count === 2 && crash.kept && crash.recUnits === crash.units, `the error is kept with the project (${crash.recUnits} units; ${crash.count} errors this session)`);
    await P.waitForFunction(() => JSON.parse(localStorage.getItem('profin-studio-v1') || '{}').instances?.length === 3, null, { polling: 100, timeout: 10000 }); // autosave has the smaller project
    await P.reload({ waitUntil: 'load' });
    await P.waitForFunction(() => window.app?.viewer, null, { timeout: 60000 });
    await P.waitForSelector('[data-tm="recover"]', { timeout: 10000 });
    const offered = await P.evaluate(() => ({ title: document.querySelector('#modal-title').textContent, units: app.model.instances.size }));
    t.check(offered.title === 'Recover last session' && offered.units === 3, `the next start offers "Recover last session" (autosave has ${offered.units} units)`);
    await P.click('[data-tm="recover"]');
    await P.waitForFunction(() => app.model.lastOp()?.name === 'Recover last session', null, { polling: 100, timeout: 5000 });
    const back = await t.app(() => ({ units: app.model.instances.size, undo: app.model.lastOp()?.name, left: localStorage.getItem('profin-crash') }));
    t.check(back.units === crash.units && back.undo === 'Recover last session' && !back.left, `recovered: ${back.units} units, as one undo step; the report is cleared`);
    await t.app(() => { sessionStorage.removeItem('walkthrough-keep'); localStorage.removeItem('profin-telemetry'); });
  } finally { await server.closeAll(); }
}
