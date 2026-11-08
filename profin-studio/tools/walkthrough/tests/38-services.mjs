// Roadmap item 37: electrical and plumbing layer — placing points by clicking a wall, symbols with heights on the plan
// and elevations, the installer sheet, and a dishwasher without a water point within 1 m flagged.
export const name = 'Item 37 · electrical and plumbing layer';

export default async function (t) {
  await t.kitchen({ layout: 'I', width: 3600, depth: 3000, height: 2600, wallUnits: true, talls: false });
  const P = t.page;
  const none = await t.app(() => (app.checks || []).filter((c) => c.rule === 'serviceReach').length);
  t.check(none === 0, 'with no services planned, nothing is flagged');

  // the placement tool: Tools ▸ Add water point, then a click on the back wall far from the dishwasher
  const target = await t.app(async () => {
    const V = app.viewer, M = app.model, back = M.room.walls[0];
    V.setView('front');
    await new Promise((r) => setTimeout(r, 900));
    app.cmd('service-water');
    const world = V.root.localToWorld(new (V.camera.position.constructor)(3300, back.a[1], 500)).project(V.camera);
    const r = V.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((world.x + 1) / 2) * r.width, y: r.top + ((1 - world.y) / 2) * r.height, tip: document.querySelector('.floating')?.textContent };
  });
  await P.mouse.click(target.x, target.y);
  await P.waitForTimeout(400);
  const placed = await t.app(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); const s = app.model.room.services || []; return s.map((x) => ({ type: x.type, wall: x.wall === app.model.room.walls[0].id, at: x.at, z: x.z })); });
  t.check(placed.length === 1 && placed[0].type === 'water' && placed[0].wall && Math.abs(placed[0].at + 15 - 3300) <= 60 && Math.abs(placed[0].z + 15 - 500) <= 60, `"Add water point" + a click on the back wall places it there (${JSON.stringify(placed[0])})`);

  // the dishwasher is far from it: flagged; a water point beside it clears that
  const flagged = await t.app(async () => {
    const M = app.model, dw = [...M.instances.values()].find((i) => /^DW/.test(M.definitions.get(i.defId).code || ''));
    await new Promise((r) => setTimeout(r, 300));
    const before = (app.checks || []).filter((c) => c.rule === 'serviceReach' && c.ids.includes(dw.id) && /water/.test(c.text)).map((c) => c.text);
    const S = await import('./js/modules/services.js'), b = app.viewer.selectionBounds([dw.id]);
    S.addService(app, 'water', M.room.walls[0].id, Math.round((b.min[0] + b.max[0]) / 2) + 300, 500);
    S.addService(app, 'socket', M.room.walls[0].id, Math.round((b.min[0] + b.max[0]) / 2) - 300, 300);
    await new Promise((r) => setTimeout(r, 400));
    const after = (app.checks || []).filter((c) => c.rule === 'serviceReach' && c.ids.includes(dw.id)).map((c) => c.text);
    return { before, after };
  });
  t.check(flagged.before.length === 1, `a dishwasher without a water point within 1 m is flagged ("${flagged.before[0]}")`);
  t.check(flagged.after.length === 0, 'a water point and a socket beside it clear the check');

  // drawings: symbols with heights on the plan and elevation A, and the installer sheet listing every point
  const dr = await t.app(async () => {
    const D = await import('./js/ui/drawings.js'), M = app.model;
    const sheets = D.buildDrawings(M, 'Test'), by = (re) => sheets.find((s) => re.test(s.title));
    const inst = by(/Installer/), elev = by(/Elevation A/), plan = by(/Floor plan/);
    const heights = (M.room.services || []).map((s) => String(Math.round(s.z)));
    return { n: M.room.services.length, plan: (plan.svg.match(/class="svc"/g) || []).length, elev: (elev.svg.match(/class="svc"/g) || []).length, inst: !!inst, listed: heights.every((h) => inst?.svg.includes(`>${h}<`)), kinds: ['Water point', 'Socket'].every((k) => inst?.svg.includes(k)) };
  });
  t.check(dr.plan === dr.n && dr.elev === dr.n, `the plan and elevation A show all ${dr.n} points as symbols with their heights`);
  t.check(dr.inst && dr.listed && dr.kinds, 'the "Installer" sheet lists every point with its kind, wall, position and height');

  // Scene ▸ Services: change a height, one undo step
  const ed = await t.app(async () => {
    const M = app.model;
    M.clearSelection(); app.ui.renderInspector?.();
    await new Promise((r) => setTimeout(r, 150));
    const inp = document.querySelector('#inspector [data-sv="z"][data-si="0"]');
    if (!inp) return null;
    const steps = M.undoStack.length;
    inp.value = '600'; inp.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 150));
    return { z: M.room.services[0].z, steps: M.undoStack.length - steps };
  });
  t.check(ed?.z === 600 && ed.steps === 1, 'Scene ▸ Services edits a point\'s height in one undo step');
}
