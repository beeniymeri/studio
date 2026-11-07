// Roadmap item 22: templates and marketplace — publish a unit, a style and a paid kitchen; another company finds,
// installs, buys (development payments), reviews and updates them.
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

export const name = 'Item 22 · templates and marketplace';
const here = path.dirname(fileURLToPath(import.meta.url));

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true });
  const { createServer } = await import(pathToFileURL(path.resolve(here, '../../../../cloud/server.mjs')).href);
  const server = await createServer({ dataDir: ':memory:', devLinks: true, paymentsDev: true });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`, P = t.page;
  const signIn = (email) => t.app(async ([base, email]) => { app.cloud.base = base; const r = await app.cloud.requestLink(email); await app.cloud.verify(r.devToken); app.closeModal(); }, [base, email]);
  try {
    // ---- the publisher: a unit (through the dialog), the style, the whole kitchen as a paid template
    await signIn('studio@example.com');
    const pubToken = await t.app(() => app.cloud.token);
    await t.app(() => { const M = app.model, i = [...M.instances.values()].find((x) => M.definitions.get(x.defId).kind === 'cabinet' && /drawer/i.test(M.definitions.get(x.defId).label || '')) || [...M.instances.values()].find((x) => M.definitions.get(x.defId).kind === 'cabinet'); M.select([i.id]); app.cmd('marketplace'); });
    await P.waitForSelector('[data-mk-tab="publish"]');
    await P.click('[data-mk-tab="publish"]');
    await P.fill('[data-mk="title"]', 'Three-drawer base, soft close');
    await P.fill('[data-mk="tags"]', 'drawers, base');
    await P.fill('[data-mk="desc"]', 'Our best-selling drawer unit');
    await P.click('[data-mk="publish"]');
    await P.waitForFunction(() => /Published/.test(document.querySelector('#modal-body .ok')?.textContent || ''), null, { polling: 100, timeout: 8000 });
    const more = await t.app(async () => {
      const MK = await import('./js/modules/marketplace.js'), C = app.cloud, company = C.user.companies[0].id;
      const st = MK.packItem(app, 'style'), k = MK.packItem(app, 'kitchen');
      await C.api('POST', '/api/market', { company, kind: 'style', title: 'Studio oak and white', licence: 'attribution', data: st.data, thumb: app.viewer.thumbnail(320, 180) });
      const kit = await C.api('POST', '/api/market', { company, kind: 'kitchen', title: 'L kitchen 3.6 m, ready to adapt', licence: 'paid', price: 12, tags: 'l-shape, template', data: k.data, thumb: app.viewer.thumbnail(320, 180) });
      return { style: st.data.style, kitchen: kit.id, units: app.model.instances.size };
    });
    t.check(more.style.front && more.style.body, `the project's style is packed from its units (${more.style.front} fronts, ${more.style.body} carcass)`);
    await t.app(() => app.closeModal());

    // ---- the buyer: a fresh project, search, install the unit
    await signIn('maker@example.com');
    await t.app(() => { app.model.clear(); app.cmd('marketplace'); });
    await P.waitForSelector('[data-mk="q"]');
    await P.fill('[data-mk="q"]', 'drawer');
    await P.waitForFunction(() => document.querySelectorAll('.mk-card').length === 1, null, { polling: 100, timeout: 5000 });
    const card = await P.textContent('.mk-card');
    t.check(/Three-drawer base/.test(card) && /Free/.test(card) && /no reviews/.test(card), `search finds the published unit ("${card.replace(/\s+/g, ' ').trim()}")`);
    await P.click('.mk-card');
    await P.click('[data-mk-install]');
    await P.waitForFunction(() => /My library/.test(document.querySelector('#modal-body .ok')?.textContent || ''), null, { polling: 100, timeout: 8000 });
    const lib = await t.app(() => { const e = app.library.find((x) => x.market); return { name: e?.name, defs: e?.defs.length, idx: app.library.indexOf(e) }; });
    t.check(lib.defs >= 1, `the unit is in My library ("${lib.name}")`);
    await t.app((i) => { app.closeModal(); app.placeLibrary(i); }, lib.idx);
    // a review after installing
    await t.app(() => app.cmd('marketplace'));
    await P.waitForSelector('.mk-card');
    await P.click('.mk-card:has-text("Three-drawer")');
    await P.selectOption('[data-mk="stars"]', '4');
    await P.fill('[data-mk="review"]', 'Runners line up with our drilling');
    await P.click('[data-mk-review]');
    await P.waitForFunction(() => /Runners line up/.test(document.querySelector('.mk-review')?.textContent || ''), null, { polling: 100, timeout: 5000 });
    t.check(true, 'a review with stars shows on the item');
    // the paid kitchen: buy (development), it opens as the project
    await P.click('[data-mk="back"]');
    await P.fill('[data-mk="q"]', 'L kitchen');
    await P.waitForFunction(() => document.querySelectorAll('.mk-card').length === 1 && /€ 12\.00/.test(document.querySelector('.mk-grid')?.textContent || ''), null, { polling: 100, timeout: 5000 });
    await P.click('.mk-card');
    P.once('dialog', (d) => d.accept());
    await P.click('[data-mk-buy]');
    await P.waitForFunction(() => /Bought \(development mode: no money moved\)/.test(document.querySelector('#modal-body .ok')?.textContent || ''), null, { polling: 100, timeout: 10000 });
    const opened = await t.app(() => app.model.instances.size);
    t.check(opened === more.units, `the bought kitchen opens as the project (${opened} units)`);
    // the style: installed, applied
    const sty = await t.app(async () => {
      const C = app.cloud, list = await C.api('GET', '/api/market?kind=style'), MK = await import('./js/modules/marketplace.js');
      const r = await C.api('POST', `/api/market/${list[0].id}/install`, { company: C.user.companies[0].id });
      MK.useItem(app, { id: list[0].id, kind: 'style', title: r.title, version: r.version }, r.data);
      const { STYLES } = await import('./js/core/materials.js');
      return { listed: STYLES.some((s) => s.id === `mk-${list[0].id}` && s.name === 'Studio oak and white'), id: `mk-${list[0].id}` };
    });
    t.check(sty.listed, 'an installed style joins the style list');

    // ---- the publisher ships version 2; the buyer sees the update and takes it
    await t.app(() => app.closeModal());
    await t.app(async ([base, token]) => {
      const mine = await (await fetch(`${base}/api/market?q=three-drawer`)).json(), e = app.library.find((x) => x.market);
      const data = { name: 'Three-drawer base v2', root: e.root, defs: e.defs.map((d) => (d.id === e.root ? { ...d, label: 'Three-drawer base v2' } : d)) };
      const r = await fetch(`${base}/api/market/${mine[0].id}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ data, notes: 'Taller bottom drawer' }) });
      return r.status;
    }, [base, pubToken]).then((st) => t.check(st === 200, 'the publisher ships version 2'));
    await t.app(() => app.cmd('marketplace'));
    await P.click('[data-mk-tab="mine"]');
    await P.waitForSelector('.mk-row');
    const rows = await P.textContent('.mk-list');
    t.check(/version 2 available/.test(rows), 'My items flags the newer version');
    await P.click('.mk-row:has-text("Three-drawer") [data-mk-install]');
    await P.waitForFunction(() => /updated to version 2/.test(document.querySelector('#modal-body .ok')?.textContent || ''), null, { polling: 100, timeout: 8000 });
    const upd = await t.app(() => app.library.filter((x) => x.market).map((x) => `${x.name}@${x.market.version}`));
    t.check(upd.length === 1 && /@2$/.test(upd[0]), `the update replaces the library entry (${upd.join(', ')})`);
    await t.app(() => app.closeModal());
  } finally { await server.closeAll(); }
}
