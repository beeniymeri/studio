// Roadmap item 2: inference engine (corner to corner at any angle, wall ends, edge lines, Shift lock, toggle).
export const name = 'Item 2 · inference engine';

export default async function (t) {
  await t.kitchen();
  // ---- a straight run: a unit put back into its gap lands flush, the cue confirms the corner
  const gap = await t.app(async () => {
    const M = app.model, V = app.viewer;
    const inst = [...M.instances.values()].find((i) => M.definitions.get(i.defId).code === 'B450-1D');
    const was = inst.pos.slice(), def = M.definitions.get(inst.defId);
    M.op('Remove', () => M.removeInstance(inst.id));
    V.setView('iso');
    let last = '';
    for (let k = 0; k < 30; k++) { await new Promise((r) => setTimeout(r, 150)); const now = V.camera.position.toArray().map(Math.round).join(); if (now === last && !V.fly) break; last = now; }
    V.startPlacement(def);
    const P = V.proxy.position.constructor, r = V.renderer.domElement.getBoundingClientRect();
    const s = V.project(new P(was[0] + 225 + 18, was[1] + 280 - 25, 0)); // the gap's centre, a little off
    return { was, px: [r.left + s[0], r.top + s[1]] };
  });
  await t.page.mouse.move(gap.px[0] - 15, gap.px[1] + 10);
  await t.page.mouse.move(gap.px[0], gap.px[1], { steps: 3 });
  const g = await t.app(() => ({ pos: app.viewer.placing.pos.slice(), kind: app.viewer.inference.hit?.kind }));
  t.check(g.pos[0] === gap.was[0] && g.pos[1] === gap.was[1], `a unit dropped into a gap of a straight run lands flush (${g.pos.slice(0, 2)} vs ${gap.was.slice(0, 2)})`);
  t.check(g.kind === 'endpoint', `the cue confirms the corner (${g.kind})`);
  await t.app(() => app.viewer.cancelPlacement());

  // a clean floor with one unit turned 30°, seen from above
  const setup = await t.app(async () => {
    const M = app.model, V = app.viewer;
    const base = [...M.definitions.values()].find((d) => d.code === 'D600-3');
    M.op('Test setup', () => { for (const i of [...M.instances.values()]) M.removeInstance(i.id); });
    const first = M.op('Place', () => M.addInstance(base.id, [1200, -1800, 0], 30).id);
    M.clearSelection();
    V.setView('top');
    let last = '';
    for (let k = 0; k < 30; k++) { // until the camera has finished flying
      await new Promise((r) => setTimeout(r, 150));
      const now = V.camera.position.toArray().map(Math.round).join();
      if (now === last && !V.fly) break;
      last = now;
    }
    return { first, defId: base.id };
  });

  // ---- place a second unit, also at 30°, with its corner a little off the first one's free corner
  const near = await t.app(async ({ defId, first }) => {
    const M = app.model, V = app.viewer, def = M.definitions.get(defId);
    V.startPlacement(def, { rot: 30 });
    const bb = V.objects.get(first).userData.bbox;
    const c = Math.cos(30 * Math.PI / 180), s = Math.sin(30 * Math.PI / 180);
    const w = (x, y, p) => [p[0] + x * c - y * s, p[1] + x * s + y * c];
    const target = w(bb.max[0], bb.min[1], [1200, -1800]); // first unit's right-front corner
    // the ghost's left-front corner should land there: pos = target - rot(bb.min) ; pointer ground point = pos + rot(centre)
    const lx = bb.min[0], ly = bb.min[1], cx = (bb.min[0] + bb.max[0]) / 2, cy = (bb.min[1] + bb.max[1]) / 2;
    const pos = [target[0] - (lx * c - ly * s) + 23, target[1] - (lx * s + ly * c) - 17]; // ~29 mm off
    const g = [pos[0] + cx * c - cy * s, pos[1] + cx * s + cy * c];
    const P = V.proxy.position.constructor;
    const sc = V.project(new P(g[0], g[1], 0)), r = V.renderer.domElement.getBoundingClientRect();
    const a = V.project(new P(target[0], target[1], 0)), b = V.project(new P(target[0] + 23, target[1] - 17, 0));
    return { px: [r.left + sc[0], r.top + sc[1]], target, offPx: Math.hypot(a[0] - b[0], a[1] - b[1]) };
  }, setup);
  t.check(near.offPx > 2 && near.offPx < 12, `the pointer leaves the corner ${near.offPx.toFixed(1)} px off (inside the 12 px tolerance)`);
  await t.page.mouse.move(near.px[0] - 30, near.px[1] - 30);
  await t.page.mouse.move(near.px[0], near.px[1], { steps: 4 });
  const cue = await t.app(() => ({ visible: app.viewer.inference.cue.visible, kind: app.viewer.inference.hit?.kind, label: document.querySelector('.dim-label.infer')?.textContent }));
  t.check(cue.visible && cue.kind === 'endpoint', `the cue shows an endpoint (${cue.kind}, "${cue.label}")`);
  t.check(/^Endpoint/.test(cue.label || ''), 'the label reads "Endpoint"');
  await t.page.mouse.click(near.px[0], near.px[1]);
  const placed = await t.app(({ first }) => {
    const M = app.model, V = app.viewer;
    const id = [...M.instances.keys()].find((k) => k !== first);
    const i = M.instances.get(id), bb = V.objects.get(id).userData.bbox;
    const c = Math.cos(i.rot * Math.PI / 180), s = Math.sin(i.rot * Math.PI / 180);
    return { id, rot: i.rot, corner: [i.pos[0] + bb.min[0] * c - bb.min[1] * s, i.pos[1] + bb.min[0] * s + bb.min[1] * c] };
  }, setup);
  const err = Math.hypot(placed.corner[0] - near.target[0], placed.corner[1] - near.target[1]);
  t.check(placed.rot === 30, 'the new unit kept its 30° angle');
  t.check(err < 0.2, `its corner sits on the neighbour's corner (off by ${err.toFixed(2)} mm)`);
  t.check(await t.app(() => !app.viewer.inference.cue.visible), 'the cue disappears after placing');

  // ---- move drag: a corner of the selection clicks onto a neighbour while dragging the XY handle
  const drag = await t.app(({ first, second }) => {
    const M = app.model, V = app.viewer;
    M.op('Move away', () => M.updateInstance(second, (i) => { i.pos = [i.pos[0] + 400, i.pos[1] + 300, 0]; }));
    M.select([second]); V.setTool('move');
    const before = M.instances.get(second).pos.slice();
    V.gizmo.axis = 'XY'; V.gizmo.dragging = true;
    V.proxy.position.x -= 400 - 6; V.proxy.position.y -= 300 + 5; // back to ~8 mm from the corner
    V.onGizmoChange();
    const hit = V.inference.hit?.kind;
    V.gizmo.dragging = false; V.gizmo.axis = null;
    const i = M.instances.get(second), bb = V.objects.get(second).userData.bbox;
    const c = Math.cos(i.rot * Math.PI / 180), s = Math.sin(i.rot * Math.PI / 180);
    return { hit, before, corner: [i.pos[0] + bb.min[0] * c - bb.min[1] * s, i.pos[1] + bb.min[0] * s + bb.min[1] * c], last: M.lastOp()?.name, cueAfter: V.inference.cue.visible };
  }, { first: setup.first, second: placed.id });
  const err2 = Math.hypot(drag.corner[0] - near.target[0], drag.corner[1] - near.target[1]);
  t.check(drag.hit === 'endpoint', `the move drag finds the endpoint (${drag.hit})`);
  t.check(err2 < 0.2 && drag.last === 'Move', `the dragged corner lands exactly on it (off by ${err2.toFixed(2)} mm)`);
  t.check(!drag.cueAfter, 'the cue hides when the drag ends');

  // ---- Shift lock while placing: the unit stays pinned while the pointer wanders off
  await t.app(({ defId }) => { app.model.clearSelection(); app.viewer.setTool('select'); app.viewer.startPlacement(app.model.definitions.get(defId), { rot: 30 }); }, setup);
  await t.page.mouse.move(near.px[0] + 40, near.px[1] + 40);
  await t.page.mouse.move(near.px[0], near.px[1], { steps: 3 });
  const pinned = await t.app(() => app.viewer.placing.pos.slice());
  await t.page.keyboard.down('Shift');
  await t.page.mouse.move(near.px[0] + 25, near.px[1] - 20, { steps: 3 });
  const held = await t.app(() => ({ pos: app.viewer.placing.pos.slice(), label: document.querySelector('.dim-label.infer')?.textContent }));
  await t.page.keyboard.up('Shift');
  await t.page.mouse.move(near.px[0] + 60, near.px[1] - 60, { steps: 3 });
  const free = await t.app(() => app.viewer.placing.pos.slice());
  t.check(Math.hypot(held.pos[0] - pinned[0], held.pos[1] - pinned[1]) < 0.01, 'Shift keeps the unit on the inference while the pointer moves');
  t.check(/locked/.test(held.label || ''), `the label says it is locked ("${held.label}")`);
  t.check(Math.hypot(free[0] - pinned[0], free[1] - pinned[1]) > 50, 'releasing Shift lets it follow the pointer again');
  await t.app(() => app.viewer.cancelPlacement());

  // ---- walls: a new wall starts exactly on the end of an existing one
  const wallStart = await t.app(async () => {
    const M = app.model, V = app.viewer;
    V.setTool('wall');
    const w = M.room.walls[0];
    const P = V.proxy.position.constructor, r = V.renderer.domElement.getBoundingClientRect();
    const a = V.project(new P(w.a[0], w.a[1], 0)), b = V.project(new P(w.a[0] + 180, w.a[1] - 180, 0));
    // a point 7 px away from the wall end, diagonally
    const k = 7 / Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { end: w.a, px: [r.left + a[0] + (b[0] - a[0]) * k, r.top + a[1] + (b[1] - a[1]) * k], far: Math.hypot(b[0] - a[0], b[1] - a[1]) * k / 7 * 180 * 7 / Math.hypot(b[0] - a[0], b[1] - a[1]) };
  });
  await t.page.mouse.move(wallStart.px[0] + 20, wallStart.px[1] + 20);
  await t.page.mouse.move(wallStart.px[0], wallStart.px[1], { steps: 3 });
  const wcue = await t.app(() => app.viewer.inference.hit?.kind);
  await t.page.mouse.click(wallStart.px[0], wallStart.px[1]);
  const first = await t.app(() => app.viewer.wallDraw?.pts[0]);
  t.check(wcue === 'endpoint', `hovering near a wall end shows the endpoint cue (${wcue})`);
  t.check(first && first[0] === wallStart.end[0] && first[1] === wallStart.end[1], `the wall starts exactly on the end (${first} vs ${wallStart.end})`);
  await t.app(() => { app.viewer.endWall(); app.viewer.setTool('select'); });

  // ---- the Display toggle turns it off and on, and is remembered
  const off = await t.app(() => { app.cmd('toggle-inference'); return { on: app.viewer.inference.enabled, saved: localStorage.getItem('profin-inference'), checked: document.querySelector('[data-check="inference"]').classList.contains('checked') }; });
  t.check(!off.on && off.saved === '0' && !off.checked, 'View ▸ Inference switches it off and remembers it');
  await t.app(({ defId }) => app.viewer.startPlacement(app.model.definitions.get(defId), { rot: 30 }), setup);
  await t.page.mouse.move(near.px[0], near.px[1], { steps: 2 });
  t.check(await t.app(() => !app.viewer.inference.cue.visible), 'no cue while it is off');
  await t.app(() => { app.viewer.cancelPlacement(); app.cmd('toggle-inference'); });
  t.check(await t.app(() => app.viewer.inference.enabled && localStorage.getItem('profin-inference') === '1'), 'switched back on');
}
