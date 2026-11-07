// Roadmap item 4: editable plan view beside the 3D view.
export const name = 'Item 4 · editable plan and split screen';

/** Screen pixel of a model point in the plan pane. */
const at = (t, p) => t.app((p) => {
  const P = app.plan, r = P.svg.getBoundingClientRect();
  return [r.left + (p[0] / P.sc - P.view.x) * P.k, r.top + (-p[1] / P.sc - P.view.y) * P.k];
}, p);

async function drag(t, from, to, steps = 8) {
  await t.page.mouse.move(from[0], from[1]);
  await t.page.mouse.down();
  for (let k = 1; k <= steps; k++) await t.page.mouse.move(from[0] + ((to[0] - from[0]) * k) / steps, from[1] + ((to[1] - from[1]) * k) / steps);
  await t.page.mouse.up();
}

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3000, height: 2600 });
  await t.page.keyboard.press('Shift+P');
  await t.app(() => new Promise((r) => setTimeout(r, 400)));
  const open = await t.app(() => ({ open: app.plan.open, units: document.querySelectorAll('#plan .pu').length, walls: document.querySelectorAll('#plan .pw').length, vw: app.viewer.container.getBoundingClientRect().left, pw: document.querySelector('#plan').getBoundingClientRect().width }));
  t.check(open.open && open.units > 5 && open.walls === 4, `Shift P opens the plan with units and walls (${open.units} units, ${open.walls} walls)`);
  t.check(Math.abs(open.vw - open.pw) < 2, `the 3D view moves aside to make room (${Math.round(open.vw)} px)`);

  // ---- select and drag a unit in the plan
  const unit = await t.app(() => {
    const i = [...app.model.instances.values()].find((x) => app.model.definitions.get(x.defId).code === 'B600-2D');
    const bb = app.viewer.objects.get(i.id).userData.bbox;
    return { id: i.id, pos: i.pos.slice(), mid: [i.pos[0] + (bb.min[0] + bb.max[0]) / 2, i.pos[1] + bb.min[1] + 80] }; // near its front edge
  });
  const p0 = await at(t, unit.mid);
  await t.page.mouse.click(p0[0], p0[1]);
  t.check(await t.app((id) => app.model.selection.has(id) && document.querySelector(`#plan [data-id="${id}"]`).classList.contains('sel'), unit.id), 'a click in the plan selects the unit (highlighted in the plan)');
  const steps0 = await t.app(() => app.model.undoStack.length);
  // drag it 400 mm down the room (away from the wall)
  const p1 = await at(t, [unit.mid[0], unit.mid[1] - 400]);
  await drag(t, p0, p1);
  const moved = await t.app((id) => ({ pos: app.model.instances.get(id).pos.slice(), obj: app.viewer.objects.get(id).position.toArray(), steps: app.model.undoStack.length, last: app.model.lastOp()?.name }), unit.id);
  t.check(Math.abs(moved.pos[1] - (unit.pos[1] - 400)) <= 20 && Math.abs(moved.pos[0] - unit.pos[0]) <= 20, `the unit moved about 400 mm in the model (${moved.pos.map(Math.round)})`);
  t.check(moved.obj[0] === moved.pos[0] && moved.obj[1] === moved.pos[1], 'the 3D view shows it at the same place');
  t.check(moved.steps === steps0 + 1 && moved.last === 'Move', 'one Move step');
  await t.app(() => app.model.undo());

  // ---- move a wall sideways: the joined walls stretch, units against it follow, openings stay
  const wallB = await t.app(() => {
    const M = app.model;
    const w = M.room.walls.find((x) => x.a[0] === 3600 && x.b[0] === 3600); // right wall
    const against = [...M.instances.values()].filter((i) => { const b = app.viewer.instanceBounds(i.id); return b && b.max[0] > 3500 && M.definitions.get(i.defId).kind === 'cabinet'; }).map((i) => ({ id: i.id, pos: i.pos.slice() }));
    const ops = M.room.openings.map((o) => ({ id: o.id, at: o.at, wall: o.wall }));
    return { id: w.id, a: w.a.slice(), b: w.b.slice(), against, ops };
  });
  t.check(wallB.against.length > 0, `units stand against the right wall (${wallB.against.length})`);
  const wm = await at(t, [3600 + 50, (wallB.a[1] + wallB.b[1]) / 2]);
  const wm2 = await at(t, [3600 + 50 + 300, (wallB.a[1] + wallB.b[1]) / 2]);
  await drag(t, wm, wm2);
  const after = await t.app(({ id, against }) => {
    const M = app.model, w = M.wall(id);
    return { a: w.a, b: w.b, back: M.room.walls.find((x) => x.b[0] === w.a[0] && x.b[1] === w.a[1])?.b, units: against.map((u) => M.instances.get(u.id).pos), last: M.lastOp()?.name, ops: M.room.openings.map((o) => ({ id: o.id, at: o.at })) };
  }, wallB);
  const dx = after.a[0] - wallB.a[0];
  t.check(dx >= 280 && dx <= 320 && after.a[0] === after.b[0], `the wall moved sideways ${dx} mm and stayed straight`);
  t.check(after.back && after.back[0] === after.a[0], 'the wall joined to it stretched to meet it');
  t.check(after.units.every((p, i) => Math.abs(p[0] - (wallB.against[i].pos[0] + dx)) < 0.2 && p[1] === wallB.against[i].pos[1]), 'units against it moved with it');
  t.check(after.ops.every((o, i) => o.at === wallB.ops[i].at), 'openings kept their places');
  t.check(after.last === 'Move wall', 'one Move wall step');
  const viewW = await t.app((id) => { const o = app.viewer.wallObjs.get(id); return o ? o.length : 0; }, wallB.id);
  t.check(viewW > 0, 'the 3D view rebuilt the wall');
  await t.app(() => app.model.undo());

  // ---- stretch a wall from its end handle
  const end = await t.app(() => { const w = app.model.room.walls.find((x) => x.a[0] === 3600 && x.b[0] === 3600); return { id: w.id, b: w.b.slice() }; });
  const e0 = await at(t, end.b), e1 = await at(t, [end.b[0], end.b[1] - 500]);
  await drag(t, e0, e1);
  const st = await t.app((id) => { const w = app.model.wall(id); return { b: w.b, L: Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), last: app.model.lastOp()?.name }; }, end.id);
  t.check(Math.abs(st.b[1] - (end.b[1] - 500)) <= 30 && st.b[0] === end.b[0], `dragging the end handle stretches the wall to ${Math.round(st.L)} mm, square`);
  t.check(st.last === 'Stretch wall', 'one Stretch wall step');
  await t.app(() => app.model.undo());

  // ---- double-click a wall to add a window
  const nOps = await t.app(() => app.model.room.openings.length);
  const wl = await at(t, [-50, -1500]); // inside the left wall's thickness
  await t.page.mouse.dblclick(wl[0], wl[1]);
  const win = await t.app(() => { const o = app.model.room.openings.at(-1); return { n: app.model.room.openings.length, type: o.type, sel: app.model.selection.has(o.id) }; });
  t.check(win.n === nOps + 1 && win.type === 'window' && win.sel, 'a double-click on a wall adds a window and selects it');

  // ---- 3D selection shows in the plan; the printed plan has no live markup
  const sync = await t.app(async (id) => { app.model.select([id]); await new Promise((r) => requestAnimationFrame(r)); return document.querySelector(`#plan [data-id="${id}"]`).classList.contains('sel'); }, unit.id);
  t.check(sync, 'selecting in 3D highlights the unit in the plan');
  const printed = await t.app(async () => { const { buildDrawings } = await import('./js/ui/drawings.js'); const s = buildDrawings(app.model, 'T')[0].svg; return { plan: /Floor plan/.test(s), tagged: /data-id=/.test(s) }; });
  t.check(printed.plan && !printed.tagged, 'the printed floor plan is the same drawing without the live markup');

  // ---- with Walk on, a click in the plan puts the walker there
  await t.app(() => { app.model.clearSelection(); app.cmd('walk'); });
  const wp = await at(t, [1800, -1500]);
  await t.page.mouse.click(wp[0], wp[1]);
  const cam = await t.app(() => { const p = app.viewer.root.worldToLocal(app.viewer.camera.position.clone()); return [p.x, p.y, p.z].map(Math.round); });
  t.check(Math.abs(cam[0] - 1800) < 2 && Math.abs(cam[1] + 1500) < 2 && Math.abs(cam[2] - 1600) < 2, `the walker stands where the plan was clicked, at eye height (${cam})`);
  await t.app(() => app.cmd('walk'));

  // ---- close
  await t.app(() => app.cmd('toggle-plan'));
  t.check(await t.app(() => !app.plan.open && app.viewer.container.getBoundingClientRect().left === 0), 'closing gives the 3D view the whole window again');
}
