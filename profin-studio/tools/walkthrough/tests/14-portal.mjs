// Roadmap item 21: client portal (options, approval with signature, deposit, timeline).
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export const name = 'Item 21 · client portal';
const here = path.dirname(fileURLToPath(import.meta.url));

export default async function (t) {
  await t.kitchen({ layout: 'I', width: 3600, depth: 3000, height: 2600, wallUnits: true });
  const { createServer } = await import(pathToFileURL(path.resolve(here, '../../../../cloud/server.mjs')).href);
  const server = await createServer({ dataDir: ':memory:', devLinks: true, paymentsDev: true });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`, browser = t.page.context().browser();
  try {
    // ---- the designer: a layout variant saved by name, then the portal with two finishes and that layout
    const made = await t.app(async (base) => {
      app.cloud.base = base;
      const r = await app.cloud.requestLink('ana@example.com');
      await app.cloud.verify(r.devToken);
      app.closeModal();
      const { saveVersion, listVersions } = await import('./js/ui/history.js');
      const M = app.model, last = [...M.instances.values()].find((i) => M.definitions.get(i.defId).code === 'B450-1D');
      M.op('Delete', () => M.removeInstance(last.id));
      await saveVersion(app, 'Shorter run');
      M.undo();
      const vid = (await listVersions()).find((v) => v.name === 'Shorter run').id;
      const { STYLES } = await import('./js/core/materials.js');
      const P = await import('./js/modules/portal.js');
      const before = M.instances.size;
      const p = await P.createPortal(app, { client: 'Mira K', depositPct: 30, styles: [STYLES[1].id, STYLES[4].id], versions: [vid] });
      return { ...p, kept: M.instances.size === before, styles: [STYLES[1].name, STYLES[4].name], project: app.cloudSync.project?.id };
    }, base);
    t.check(/portal\.html#t=/.test(made.link) && made.project, 'the portal is opened for the cloud project');
    t.check(made.kept, 'pricing the options leaves the design as it was');

    // ---- the client
    const c = await browser.newPage({ viewport: { width: 900, height: 1200 } });
    await c.goto(made.link);
    await c.waitForFunction(() => window.portal?.state, null, { timeout: 20000 });
    const first = await c.evaluate(() => {
      const S = window.portal.state;
      return { name: document.querySelector('#name').textContent, views: document.querySelectorAll('#views img').length, plan: !!document.querySelector('#plan img'), opts: S.meta.options.map((o) => `${o.title}: ${o.choices.map((x) => `${x.label} ${x.delta}`).join(' / ')}`), total: S.total, lines: S.meta.quote.lines.length };
    });
    t.check(first.views >= 1 && first.plan && first.lines > 0, `the client sees the views, the plan and the offer (${first.lines} lines)`);
    t.check(first.opts.length === 2, `and two option sets (${first.opts.join(' | ')})`);
    await c.waitForFunction(() => [...document.querySelectorAll('#views img, .choice img')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 15000 });
    t.check(true, 'all pictures load from the portal');
    // choose the second finish: the total follows
    const pick = await c.evaluate(() => { const o = window.portal.state.meta.options.find((x) => x.id === 'finish'); return o.choices.slice(1).sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta))[0]; });
    await c.click(`.choice[data-o="finish"][data-c="${pick.id}"]`);
    await c.waitForFunction((id) => window.portal.state.choices.finish === id, pick.id);
    const chosen = await c.evaluate(() => ({ total: window.portal.state.total, shown: document.querySelector('#total').textContent }));
    t.check(Math.abs(chosen.total - (first.total + pick.delta)) < 0.01, `choosing ${pick.label} changes the total by ${pick.delta} (${first.total} → ${chosen.total})`);
    // approve with a name and a signature
    await c.click('#go');
    t.check(/Sign in the box/.test(await c.textContent('#ap-msg')), 'approving without a signature asks for one');
    await c.fill('#who', 'Mira K');
    const box = await c.locator('#sig').boundingBox();
    await c.mouse.move(box.x + 30, box.y + 100); await c.mouse.down();
    for (let k = 0; k < 20; k++) await c.mouse.move(box.x + 30 + k * 12, box.y + 100 - Math.sin(k / 3) * 40);
    await c.mouse.up();
    await c.check('#accept');
    await c.click('#go');
    await c.waitForFunction(() => window.portal.state.approval, null, { timeout: 10000 });
    const ap = await c.evaluate(() => ({ banner: document.querySelector('.banner.ok')?.textContent, locked: [...document.querySelectorAll('.choice')].every((b) => b.disabled), total: window.portal.state.approval.total }));
    t.check(/Approved by Mira K/.test(ap.banner) && Math.abs(ap.total - chosen.total) < 0.01, `approved with the chosen total (${ap.total})`);
    t.check(ap.locked, 'the choices are locked once approved');
    await c.click('#pay');
    await c.waitForFunction(() => window.portal.state.payment?.status === 'paid', null, { timeout: 10000 });
    const paid = await c.evaluate(() => document.querySelectorAll('.banner.ok')[1]?.textContent || '');
    t.check(/Deposit .* paid .*development mode/.test(paid), `the deposit is marked paid (development mode: ${paid.match(/€ [\d,.]+/)?.[0]})`);
    if (process.env.SHOTS) await c.screenshot({ path: `${process.env.SHOTS}/portal.png`, fullPage: true });
    await c.close();

    // ---- the designer sees it all
    const back = await t.app(async (token) => {
      const A = await app.cloud.api('GET', `/api/portals/${token}/admin`);
      const tl = await app.cloud.api('GET', `/api/projects/${app.cloudSync.project.id}/timeline`);
      app.cmd('client-portal');
      for (let k = 0; k < 50 && !/Timeline/.test(document.querySelector('#modal-body')?.textContent || ''); k++) await new Promise((r) => setTimeout(r, 100)); // the dialog loads from the cloud first
      return { kinds: tl.map((e) => e.kind), sig: /^data:image\/png;base64,/.test(A.approval?.signature || ''), dlg: document.querySelector('#modal-body')?.textContent || '' };
    }, made.token);
    t.check(['portal', 'viewed', 'choice', 'approved', 'paid'].every((k) => back.kinds.includes(k)), `the project timeline has every step (${back.kinds.join(', ')})`);
    t.check(back.sig && /Approved and deposit paid/.test(back.dlg) && /Timeline/.test(back.dlg), 'the studio shows the approval, the signature and the timeline');
  } finally { await server.closeAll(); }
}
