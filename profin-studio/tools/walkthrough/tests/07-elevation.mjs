// Roadmap item 5: elevation editing in the plan pane.
export const name = 'Item 5 · elevation editing';

const at = (t, p) => t.app((p) => { const P = app.plan, r = P.svg.getBoundingClientRect(); return [r.left + (p[0] / P.sc - P.view.x) * P.k, r.top + (-p[1] / P.sc - P.view.y) * P.k]; }, p);
async function drag(t, from, to, steps = 8) {
  await t.page.mouse.move(from[0], from[1]);
  await t.page.mouse.down();
  for (let k = 1; k <= steps; k++) await t.page.mouse.move(from[0] + ((to[0] - from[0]) * k) / steps, from[1] + ((to[1] - from[1]) * k) / steps);
  await t.page.mouse.up();
}

export default async function (t) {
  await t.kitchen({ layout: 'I', width: 3600, depth: 3000, height: 2600, wallUnits: true, wallH: 720 });
  await t.app(() => { if (!app.plan.open) app.cmd('toggle-plan'); });
  await t.app(() => new Promise((r) => setTimeout(r, 300)));

  // ---- the wall letter opens that wall's elevation
  const letter = await t.app(() => { const g = document.querySelector('#plan .pl-letter[data-elev]'); const r = g.getBoundingClientRect(); return { id: g.dataset.elev, p: [r.left + r.width / 2, r.top + r.height / 2] }; });
  await t.page.mouse.click(letter.p[0], letter.p[1]);
  await t.app(() => new Promise((r) => setTimeout(r, 200)));
  const mode = await t.app(() => ({ mode: app.plan.mode, tabs: [...document.querySelectorAll('.plan-tabs button')].map((b) => b.textContent), on: document.querySelector('.plan-tabs .on')?.textContent }));
  t.check(mode.mode === letter.id && mode.on === 'A', `clicking wall A's letter shows its elevation (tabs ${mode.tabs})`);

  // ---- drag the wall-unit line up 100 mm: every wall unit on the wall rises, one step
  const before = await t.app(() => {
    const M = app.model, E = app.plan.elevInfo();
    const wall = E.units.filter((u) => u.band === 'wall');
    return { ids: wall.map((u) => u.id), z: wall.map((u) => M.instances.get(u.id).pos[2]), z0: Math.min(...wall.map((u) => u.z0)), s1: Math.max(...wall.map((u) => u.s1)), steps: M.undoStack.length };
  });
  t.check(before.ids.length >= 2, `wall A has ${before.ids.length} wall units`);
  const g0 = await at(t, [before.s1 - 150, before.z0]), g1 = await at(t, [before.s1 - 150, before.z0 + 100]); // on the blue line
  await drag(t, g0, g1);
  const lifted = await t.app((ids) => ({ z: ids.map((id) => app.model.instances.get(id).pos[2]), steps: app.model.undoStack.length, last: app.model.lastOp()?.name, obj: ids.map((id) => app.viewer.objects.get(id).position.z) }), before.ids);
  const dz = lifted.z.map((z, i) => z - before.z[i]);
  t.check(dz.every((d) => d === dz[0]) && dz[0] >= 90 && dz[0] <= 110, `dragging one line lifts all of them together (${dz.join(', ')} mm)`);
  t.check(lifted.steps === before.steps + 1 && lifted.last === 'Lift wall units', 'in one undo step');
  t.check(lifted.obj.every((z, i) => z === lifted.z[i]), 'the 3D view follows');
  await t.app(() => app.model.undo());
  t.check((await t.app((ids) => ids.map((id) => app.model.instances.get(id).pos[2]), before.ids)).every((z, i) => z === before.z[i]), 'one undo puts them back');

  // ---- the splashback line sets the upstand of the worktops on this wall
  const wt = await t.app(() => { const E = app.plan.elevInfo(); return E.worktops.length ? { s1: Math.max(...E.worktops.map((x) => x.s1)), top: Math.max(...E.worktops.map((x) => x.top)), defs: E.worktops.map((x) => x.defId) } : null; });
  t.check(wt, 'wall A has a worktop');
  if (wt) {
    const a = await at(t, [wt.s1 - 400, wt.top]), b = await at(t, [wt.s1 - 400, wt.top + 120]);
    await drag(t, a, b);
    const sp = await t.app((defs) => ({ s: defs.map((id) => app.model.definitions.get(id).spec.splash), last: app.model.lastOp()?.name }), wt.defs);
    t.check(sp.s.every((v) => v >= 100 && v <= 140) && sp.last === 'Splashback', `dragging the orange line sets a splashback (${sp.s} mm)`);
  }

  // ---- widen a base unit by 100 mm: the units to its right move along, the run stays tight
  const wid = await t.app(() => {
    const M = app.model, E = app.plan.elevInfo();
    const floor = E.units.filter((u) => u.band === 'floor').sort((a, b) => a.s0 - b.s0);
    const u = floor[1];
    const right = floor.filter((x) => x.s0 >= u.s1 - 1);
    return { id: u.id, s1: u.s1, z: (u.z0 + u.z1) / 2, w: u.def.spec.w, right: right.map((x) => ({ id: x.id, pos: M.instances.get(x.id).pos.slice() })), shared: M.usageOf(u.def.id) };
  });
  const w0 = await at(t, [wid.s1, wid.z]), w1 = await at(t, [wid.s1 + 100, wid.z]);
  await drag(t, w0, w1);
  const after = await t.app(({ id, right }) => {
    const M = app.model, i = M.instances.get(id), d = M.definitions.get(i.defId);
    return { w: d.spec.w, moved: right.map((r) => M.instances.get(r.id).pos[0] - r.pos[0]), last: M.lastOp()?.name };
  }, wid);
  t.check(after.w === wid.w + 100, `dragging a grip widens the unit (${wid.w} → ${after.w} mm)`);
  t.check(after.moved.length && after.moved.every((d) => Math.abs(d - 100) < 0.2), `its neighbours to the right move 100 mm, so the run stays tight (${after.moved.length} units)`);
  t.check(after.last === 'Resize', 'one Resize step');

  // ---- back to the plan
  await t.app(() => document.querySelector('.plan-tabs [data-mode=""]').click());
  t.check(await t.app(() => app.plan.mode === null && document.querySelectorAll('#plan .pu').length > 5), 'the Plan tab returns to the plan');
}
