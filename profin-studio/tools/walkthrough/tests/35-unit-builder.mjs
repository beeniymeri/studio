// Roadmap item 34: the custom unit builder — a 450 mm pull-out larder built in the dialog appears in Add (My units)
// and My library, places, and is priced in the quote with its parts; rules feed the run solver and the price class.
export const name = 'Item 34 · custom unit builder';

export default async function (t) {
  await t.kitchen({ layout: 'I', width: 3600, depth: 3000, height: 2600, wallUnits: true });
  const P = t.page;
  const change = (sel, value) => P.evaluate(({ sel, value }) => { const el = document.querySelector(sel); if (el.type === 'checkbox') el.checked = value; else el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); }, { sel, value });
  const settle = () => P.waitForTimeout(250);

  // open the builder: a live 3D picture and the inspector's own sections
  await t.app(() => { app.model.clearSelection(); app.cmd('unit-builder'); });
  await P.waitForFunction(() => /^data:image\/png/.test(document.querySelector('[data-ub-img]')?.src || ''), null, { polling: 100, timeout: 15000 });
  const open = await t.app(() => ({ secs: [...document.querySelectorAll('#modal-body [data-sec]')].map((s) => s.dataset.sec), img: document.querySelector('[data-ub-img]').src.length }));
  t.check(['dims', 'style', 'fronts', 'construct', 'hardware'].every((k) => open.secs.includes(k)) && !open.secs.includes('run') && open.img > 2000, `the builder opens with a 3D preview and the size, look, fronts, construction and hardware sections (${open.secs.length} sections)`);

  // a 450 mm pull-out larder: tall unit, one full-height pull-out front, four shelves
  await change('[data-ub-start]', 'tall'); await settle();
  await change('[data-bind="spec.w"]', '450'); await settle();
  const img0 = await t.app(() => document.querySelector('[data-ub-img]').src);
  while (await P.$('[data-zone-del]')) { await P.click('#modal-body [data-zone-del="0"]'); await settle(); }
  await P.click('#modal-body [data-zone-add="drawer"]'); await settle();
  await change('[data-zone="0"][data-zf="h"]', ''); await settle();
  await change('[data-bind="spec.shelves"]', '4'); await settle();
  await P.waitForFunction((src) => document.querySelector('[data-ub-img]').src !== src, img0, { polling: 100, timeout: 5000 }).catch(() => {});
  const built = await t.app(() => ({ spec: app.unitBuilder.spec, info: document.querySelector('[data-ub-info]').textContent, img: document.querySelector('[data-ub-img]').src }));
  t.check(built.spec.type === 'tall' && built.spec.w === 450 && built.spec.zones.length === 1 && built.spec.zones[0].kind === 'drawer' && built.spec.shelves === 4, `the dialog edits its own unit: tall, 450 wide, one pull-out front, 4 shelves (${built.info})`);
  t.check(built.img !== img0, 'the preview follows every change');

  // rules, then save
  await P.fill('[data-ub-name]', 'Pull-out larder'); await change('[data-ub-name]', 'Pull-out larder');
  await P.click('#modal-body [data-ub-tab="rules"]'); await settle();
  await change('[data-ub-rule="minW"]', '300'); await change('[data-ub-rule="maxW"]', '600'); await change('[data-ub-rule="priceClass"]', 'tall');
  await P.click('#modal-actions [data-ub="save"]');
  await P.waitForFunction(() => document.querySelector('#modal').classList.contains('hidden'), null, { timeout: 5000 });
  const saved = await t.app(async () => {
    const C = await import('./js/core/catalog.js');
    const it = C.CATALOG.find((c) => c.name === 'Pull-out larder');
    app.ui.cat = 'My units'; app.ui.query = ''; app.ui.renderCatalog();
    await new Promise((r) => setTimeout(r, 100));
    const listed = (document.querySelector('#cat-list')?.textContent || '').includes('Pull-out larder');
    return { it: it && { code: it.code, category: it.category, rules: it.rules, w: it.w }, listed, lib: app.library.some((l) => l.name === 'Pull-out larder'), stored: JSON.parse(localStorage.getItem('profin-custom-units') || '[]').length };
  });
  t.check(saved.it?.code === 'U450-PULL-OUT-LARDER' && saved.it.category === 'My units' && saved.listed && saved.lib && saved.stored === 1, `saved as ${saved.it?.code}: listed in Add ▸ My units and in My library`);
  t.check(saved.it?.rules.minW === 300 && saved.it.rules.maxW === 600 && saved.it.rules.priceClass === 'tall', 'its rules are kept: 300–600 mm wide, price class "Tall unit"');

  // placed, it is priced with its parts; the price class sets its fixed labour
  const priced = await t.app(async () => {
    const C = await import('./js/core/catalog.js'), PR = await import('./js/core/pricing.js');
    const it = C.CATALOG.find((c) => c.code === 'U450-PULL-OUT-LARDER');
    let id;
    app.model.op('Place larder', () => { id = app.addPlaced(C.fromCatalog(it), [5000, 0, 0], 0).id; });
    const book = { ...PR.BOOK_DEFAULT, unitLabour: { ...PR.BOOK_DEFAULT.unitLabour, tall: 40 } };
    const p = PR.instancePrice(app.model, id, book), d = app.model.definitions.get(app.model.instances.get(id).defId);
    const parts = C.buildDef(d).parts;
    const whole = PR.priceOf(app.model, book);
    return { total: p.total, unitLabour: p.unitLabour, lines: p.lines.length, parts: parts.reduce((a, q) => a + q.qty, 0), front: parts.some((q) => /front|drawer/i.test(q.name)), inQuote: whole.types.get('tall') >= 1 };
  });
  t.check(priced.total > 0 && priced.lines >= 2 && priced.parts >= 8 && priced.front && priced.inQuote, `placed, it is in the quote with its ${priced.parts} parts (${priced.lines} price lines, total ${priced.total.toFixed(2)})`);
  t.check(priced.unitLabour === 40, 'the price class "Tall unit" brings the tall units\' fixed labour from the price book');

  // the run solver stretches a custom unit into a gap inside its width range
  const gap = await t.app(async () => {
    const UB = await import('./js/modules/unit-builder.js'), R = await import('./js/modules/runs.js'), C = await import('./js/core/catalog.js');
    const M = app.model, base = C.CATALOG.find((c) => c.code === 'B450-1D');
    await UB.saveUnit(app, 'Wine rack', { ...JSON.parse(JSON.stringify(base.spec)), shelves: 6, zones: [] }, { minW: 300, maxW: 700, depths: '', priceClass: '' });
    // a base unit in the middle of the floor run, 300–700 wide and not 450 (so the rack has to stretch)
    const run0 = R.runsOf(app).find((r) => r.band === 'floor'), mid = run0.items.slice(1, -1).map((i) => M.instances.get(i.id)).find((i) => { const d = M.definitions.get(i.defId); return d.kind === 'cabinet' && /^(B|D)\d/.test(d.code) && d.spec.w >= 300 && d.spec.w <= 700 && d.spec.w !== 450; });
    const W = M.definitions.get(mid.defId).spec.w;
    M.op('Remove', () => M.removeInstance(mid.id));
    await new Promise((r) => setTimeout(r, 300));
    const run = R.runsOf(app).find((r) => r.band === 'floor' && r.gaps.some((g) => g.at === 'mid' && Math.abs(g.w - W) < 2));
    const g = run?.gaps.find((x) => x.at === 'mid' && Math.abs(x.w - W) < 2);
    const opts = run ? R.gapOptions(app, run, g) : [];
    const o = opts.find((x) => /Wine rack/.test(x.label));
    return { W, labels: opts.map((x) => x.label), w: o?.make()[0].def.spec.w };
  });
  t.check(gap.w === gap.W, `a ${gap.W} mm gap offers the custom "Wine rack" (450 mm, 300–700) stretched to fit (${gap.labels.join(' · ')})`);

  // kept in this browser: back after a reload
  await t.app(() => sessionStorage.setItem('walkthrough-keep', '1'));
  await P.reload({ waitUntil: 'load' });
  await P.waitForFunction(() => window.app?.viewer, null, { timeout: 60000 });
  await P.waitForTimeout(1500);
  const after = await t.app(async () => { const C = await import('./js/core/catalog.js'); sessionStorage.removeItem('walkthrough-keep'); return C.CATALOG.filter((c) => c.category === 'My units').map((c) => c.code); });
  t.check(after.includes('U450-PULL-OUT-LARDER') && after.length === 2, `after a reload the custom units are in the catalogue again (${after.join(', ')})`);
  await t.app(() => { localStorage.removeItem('profin-custom-units'); localStorage.removeItem('profin-library'); });
}
