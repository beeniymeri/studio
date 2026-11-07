// Roadmap item 3: smart wall runs.
export const name = 'Item 3 · smart wall runs';

const settle = (t) => t.app(async () => {
  const V = app.viewer;
  let last = '';
  for (let k = 0; k < 30; k++) { await new Promise((r) => setTimeout(r, 120)); const now = V.camera.position.toArray().map(Math.round).join(); if (now === last && !V.fly) break; last = now; }
});
const screenOf = (t, p) => t.app((p) => { const V = app.viewer, P = V.proxy.position.constructor, r = V.renderer.domElement.getBoundingClientRect(), s = V.project(new P(...p)); return s && [r.left + s[0], r.top + s[1]]; }, p);

export default async function (t) {
  // an empty 4 m × 3 m room, looking at the back wall
  await t.app(async () => {
    await new Promise((r) => setTimeout(r, 400));
    app.closeModal();
    app.newRoom(4000, 3000, 2600, 100);
    const V = app.viewer, P = V.proxy.position.constructor;
    V.camera.position.copy(V.root.localToWorld(new P(2000, -5200, 2200)));
    V.controls.target.copy(V.root.localToWorld(new P(2000, 0, 600)));
    V.controls.update();
  });
  await settle(t);
  const defId = await t.app(async () => {
    const { CATALOG, fromCatalog } = await import('./js/core/catalog.js');
    return app.defFor(fromCatalog(CATALOG.find((c) => c.code === 'B600-2D'))).id ? null : null;
  });
  void defId;

  // ---- drop five base units on the back wall, a little off each time: they form a tight run
  for (let k = 0; k < 5; k++) {
    await t.app(async () => { const { CATALOG, fromCatalog } = await import('./js/core/catalog.js'); app.placeCatalog(CATALOG.find((c) => c.code === 'B600-2D')); });
    const x = 300 + k * 600 + 300 + (k % 2 ? 25 : -20); // the unit's centre, 20–25 mm off
    const p = await screenOf(t, [x, -2, 400]);
    await t.page.mouse.move(p[0] + 30, p[1] + 10);
    await t.page.mouse.move(p[0], p[1], { steps: 3 });
    await t.page.mouse.click(p[0], p[1]);
  }
  const run = await t.app(() => {
    const R = app.runsOf().find((r) => r.band === 'floor');
    return R && { n: R.items.length, mids: R.gaps.filter((g) => g.at === 'mid').length, s: R.items.map((i) => Math.round(i.s0)), glued: [...app.model.instances.values()].filter((i) => i.glued).length };
  });
  t.check(run && run.n === 5, `five units form one run (${run?.n})`);
  t.check(run && run.mids === 0 && run.s.every((s, i) => i === 0 || s === run.s[i - 1] + 600), `tight, without typing (starts ${run?.s})`);
  t.check(run?.glued === 5, 'each remembers the wall it was placed against');

  // ---- a sixth unit dropped half over the last one slides to the free spot, in the same undo step
  await t.app(async () => { const { CATALOG } = await import('./js/core/catalog.js'); app.placeCatalog(CATALOG.find((c) => c.code === 'B400-1D')); });
  const lastS = run.s.at(-1);
  const p6 = await screenOf(t, [lastS + 600 + 200 - 250, -2, 1100]); // on the wall above the run, so it overlaps the last unit by ~250 mm
  await t.page.mouse.move(p6[0] + 20, p6[1]);
  await t.page.mouse.move(p6[0], p6[1], { steps: 3 });
  const steps0 = await t.app(() => app.model.undoStack.length);
  await t.page.mouse.click(p6[0], p6[1]);
  const slid = await t.app((steps0) => {
    const R = app.runsOf().find((r) => r.band === 'floor');
    const toasts = [...document.querySelectorAll('.toast')].map((e) => e.textContent).join(' | ');
    return { n: R.items.length, over: R.items.some((a, i) => R.items.some((b, j) => i < j && Math.min(a.s1, b.s1) - Math.max(a.s0, b.s0) > 1)), steps: app.model.undoStack.length - steps0, toasts };
  }, steps0);
  t.check(slid.n === 6 && !slid.over, 'the overlapping unit slid to the free spot');
  t.check(slid.steps === 1, `placing and sliding are one undo step (${slid.steps})`);
  t.check(/Slid \d+ mm to the free spot · \d+ mm gap/.test(slid.toasts), `a toast says what gap is left (${slid.toasts.match(/Slid[^|]*/)?.[0]})`);

  // ---- Run section: plinth 120 for every unit, one step
  const sec = await t.app(async () => {
    const M = app.model, first = [...M.instances.values()].find((i) => M.definitions.get(i.defId).code === 'B600-2D');
    M.select([first.id]);
    await new Promise((r) => setTimeout(r, 50));
    const el = document.querySelector('#inspector [data-sec="run"]');
    const inp = el?.querySelector('[data-run="plinth"]');
    const steps0 = M.undoStack.length;
    if (inp) { inp.value = '120'; inp.dispatchEvent(new Event('change', { bubbles: true })); }
    const R = app.runsOf().find((r) => r.band === 'floor');
    const plinths = R.items.map((i) => M.definitions.get(M.instances.get(i.id).defId)).filter((d) => d.kind === 'cabinet').map((d) => d.spec.plinth);
    return { has: !!el, text: el?.querySelector('.hint')?.textContent, plinths, steps: M.undoStack.length - steps0, last: M.lastOp()?.name };
  });
  t.check(sec.has && /Wall A · floor units · 6 items/.test(sec.text || ''), `the inspector shows the run (${sec.text})`);
  t.check(sec.plinths.length === 6 && sec.plinths.every((p) => p === 120), `"Plinth 120" changes all of them (${sec.plinths})`);
  t.check(sec.steps === 1 && sec.last === 'Run: plinth', 'in one undo step');
  await t.app(() => app.model.undo());

  // ---- a 40 mm gap: its chip offers a filler, one click closes it
  const gap = await t.app(async () => {
    const M = app.model, R = app.runsOf().find((r) => r.band === 'floor');
    const lastId = R.items.at(-1).id;
    M.op('Move', () => M.updateInstance(lastId, (i) => { i.pos = [i.pos[0] + 40, i.pos[1], i.pos[2]]; }));
    M.select([R.items[0].id]);
    await new Promise((r) => setTimeout(r, 60));
    const chips = [...document.querySelectorAll('.gap-chip')].map((b) => b.textContent.trim());
    const chip = [...document.querySelectorAll('.gap-chip')].find((b) => /\+ 40$/.test(b.textContent.trim()));
    chip?.click();
    const opts = [...document.querySelectorAll('.gap-pop .gp-opt b')].map((b) => b.textContent);
    document.querySelector('.gap-pop .gp-opt')?.click();
    const R2 = app.runsOf().find((r) => r.band === 'floor');
    const filler = [...M.instances.values()].find((i) => M.definitions.get(i.defId).code === 'FILL-40');
    return { chips, opts, mids: R2.gaps.filter((g) => g.at === 'mid').length, filler: !!filler, last: M.lastOp()?.name, fz: filler && M.definitions.get(filler.defId).spec.h };
  });
  t.check(gap.chips.includes('+ 40'), `the gap gets a chip in the 3D view (${gap.chips})`);
  t.check(gap.opts[0] === 'Filler 40', `its popover offers a filler (${gap.opts})`);
  t.check(gap.filler && gap.mids === 0 && /Fill gap/.test(gap.last), `one click inserts it and closes the gap (${gap.fz} mm high)`);

  // ---- a wider gap is offered catalogue units; an empty corner, corner units
  const more = await t.app(async () => {
    const { gapOptions } = await import('./js/modules/runs.js');
    const R = app.runsOf().find((r) => r.band === 'floor');
    const mid = { a: 1000, b: 1600, w: 600, at: 'mid' };
    // free the end of the wall: remove units from the end until the corner gap is over 1 m
    const M = app.model;
    let R1 = R;
    while ((R1.gaps.find((g) => g.at === 'end')?.w || 0) < 1000) { const last = R1.items.at(-1); M.op('Delete', () => M.removeInstance(last.id)); R1 = app.runsOf().find((r) => r.band === 'floor'); }
    const end = R1.gaps.find((g) => g.at === 'end');
    return { mid: gapOptions(app, R, mid).map((o) => o.label), end: end && gapOptions(app, R1, end).map((o) => o.label), endW: end && Math.round(end.w) };
  });
  t.check(more.mid.some((l) => /600/.test(l)), `a 600 mm gap is offered 600 mm units of the series (${more.mid.slice(0, 2)})`);
  t.check(more.end?.some((l) => /corner/i.test(l)), `the free corner at the end of the wall offers corner units (${more.endW} mm: ${more.end?.filter((l) => /corner/i.test(l))})`);
}
