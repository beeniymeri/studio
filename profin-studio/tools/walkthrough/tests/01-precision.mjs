// Roadmap item 1: precision input while moving, rotating and push/pulling.
export const name = 'Item 1 · precision input (move, rotate, push/pull, axis lock)';

/** Screen pixel in the middle of the gizmo handle `axis` ('X', 'Y', 'Z', 'XY'…), found by hovering along lines from its centre. */
async function handlePixel(t, axis, dir) {
  return t.app(([axis, dir]) => {
    const V = app.viewer, el = V.renderer.domElement, r = el.getBoundingClientRect();
    V.gizmo.updateMatrixWorld(true);
    const c = V.project(V.proxy.position.clone());
    const at = (x, y) => { V.gizmo.pointerHover({ x: (x / r.width) * 2 - 1, y: -(y / r.height) * 2 + 1, button: 0 }); return V.gizmo.axis; };
    for (const [dx, dy] of dir ? [dir] : [[1, 0], [-1, 0], [0, -1], [0, 1], [0.7, -0.7], [-0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]]) {
      let first = -1, last = -1;
      for (let k = 2; k < 300; k += 1) {
        if (at(c[0] + dx * k, c[1] + dy * k) === axis) { if (first < 0) first = k; last = k; } else if (first >= 0) break;
      }
      if (first >= 0) { V.gizmo.axis = null; const k = (first + last) / 2; return [r.left + c[0] + dx * k, r.top + c[1] + dy * k]; }
    }
    V.gizmo.axis = null;
    return null;
  }, [axis, dir]);
}

async function drag(t, from, dx, dy) {
  await t.app(() => document.querySelectorAll('.toast').forEach((e) => e.remove())); // a toast over the handle would take the click
  await t.page.mouse.move(from[0], from[1]);
  await t.page.mouse.down();
  for (let k = 1; k <= 8; k++) await t.page.mouse.move(from[0] + (dx * k) / 8, from[1] + (dy * k) / 8);
  await t.page.mouse.up();
}

export default async function (t) {
  const items = await t.kitchen();
  const unit = items.find((i) => i.name.startsWith('D600'));
  t.check(unit, 'the wizard kitchen has a drawer unit');
  await t.app(async (id) => { app.viewer.setView('front'); await new Promise((r) => setTimeout(r, 900)); app.model.select([id]); app.viewer.setTool('move'); await new Promise((r) => setTimeout(r, 200)); }, unit.id);

  // --- move: drag the red arrow, type 600, Enter
  const px = await handlePixel(t, 'X', [1, 0]);
  t.check(px, 'found the X arrow of the move gizmo');
  const steps0 = await t.app(() => app.model.undoStack.length);
  await drag(t, px, 60, 0);
  const dragged = await t.app((id) => ({ pos: app.model.instances.get(id).pos, status: document.querySelector('#status').textContent, target: app.viewer.exactTarget() }), unit.id);
  t.check(dragged.pos[0] !== unit.pos[0], `the drag moved the unit (x ${unit.pos[0]} → ${dragged.pos[0]})`);
  t.check(/^Move X: -?\d+ mm/.test(dragged.status), `status names the axis: "${dragged.status}"`);
  t.check(dragged.target === 'move', 'Measurements is waiting for an exact distance');
  for (const k of '600') await t.page.keyboard.press(k);
  t.check(await t.app(() => document.activeElement.id === 'vcb' && document.querySelector('#vcb').value === '600'), 'typing went straight into Measurements');
  await t.page.keyboard.press('Enter');
  const moved = await t.app((id) => ({ pos: app.model.instances.get(id).pos, steps: app.model.undoStack.length, last: app.model.lastOp()?.name }), unit.id);
  t.check(Math.abs(moved.pos[0] - (unit.pos[0] + 600)) < 0.1, `typed 600 lands exactly (x ${moved.pos[0]}, expected ${unit.pos[0] + 600})`);
  t.check(moved.pos[1] === unit.pos[1] && moved.pos[2] === unit.pos[2], 'y and z unchanged');
  t.check(moved.steps === steps0 + 1 && moved.last === 'Move', `drag + typed value = one undo step (${moved.steps - steps0})`);
  await t.page.keyboard.press('7'); await t.page.keyboard.press('5'); await t.page.keyboard.press('Enter');
  const again = await t.app((id) => ({ pos: app.model.instances.get(id).pos, steps: app.model.undoStack.length }), unit.id);
  t.check(Math.abs(again.pos[0] - (unit.pos[0] + 75)) < 0.1 && again.steps === steps0 + 1, 'a second value re-applies from the start, still one step');
  await t.app(() => app.model.undo());
  t.check((await t.app((id) => app.model.instances.get(id).pos[0], unit.id)) === unit.pos[0], 'one undo restores the original position');

  // --- rotate: drag the ring, type 90
  await t.app(async (id) => { app.model.select([id]); app.viewer.setTool('rotate'); app.viewer.setView('iso'); await new Promise((r) => setTimeout(r, 900)); }, unit.id);
  const ring = await handlePixel(t, 'Z');
  t.check(ring, 'found the rotate ring');
  if (ring) {
    await drag(t, ring, 40, 0); // the ring turns with sideways mouse movement
    for (const k of '90') await t.page.keyboard.press(k);
    await t.page.keyboard.press('Enter');
    const rot = await t.app((id) => ({ rot: app.model.instances.get(id).rot, last: app.model.lastOp()?.name }), unit.id);
    t.check(rot.rot === 90 || rot.rot === 270, `typed 90° gives a square angle (${rot.rot})`);
    t.check(rot.last === 'Rotate', 'drag + typed angle = one Rotate step');
    if (rot.last === 'Rotate') await t.app(() => app.model.undo());
  }

  // --- axis lock during a drag (arrow keys while the mouse is held)
  await t.app(async (id) => { app.model.select([id]); app.viewer.setTool('move'); app.viewer.setView('iso'); await new Promise((r) => setTimeout(r, 900)); }, unit.id);
  const free = await handlePixel(t, 'XY') || await handlePixel(t, 'XYZ');
  t.check(free, 'found a free-move handle');
  if (free) {
    await t.page.mouse.move(free[0], free[1]);
    await t.page.mouse.down();
    await t.page.mouse.move(free[0] + 20, free[1] - 10);
    await t.page.keyboard.press('ArrowUp');
    const lock = await t.app(() => app.viewer.dragInfo?.lock);
    await t.page.mouse.move(free[0] + 20, free[1] - 60);
    for (const k of '250') await t.page.keyboard.press(k);
    await t.page.keyboard.press('Enter');
    await t.page.mouse.up();
    const z = await t.app((id) => ({ pos: app.model.instances.get(id).pos, last: app.model.lastOp()?.name }), unit.id);
    t.check(lock === 'Z', `↑ locks the drag to Z (${lock})`);
    t.check(z.pos[2] === unit.pos[2] + 250 && z.pos[0] === unit.pos[0] && z.pos[1] === unit.pos[1], `typed 250 while locked lifts it exactly 250 mm (${z.pos})`);
    if (z.last === 'Move') await t.app(() => app.model.undo());
  }

  // --- push/pull: grab the front, type the new depth
  const pushAt = await t.app(async (id) => {
    const V = app.viewer;
    app.model.select([id]); V.setTool('push'); V.setView('front');
    await new Promise((r) => setTimeout(r, 900));
    V.zoomTo([id]);
    await new Promise((r) => setTimeout(r, 900));
    const b = V.instanceBounds(id), P = V.proxy.position.constructor;
    const s = V.project(new P((b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2));
    const r = V.renderer.domElement.getBoundingClientRect();
    return [r.left + s[0], r.top + s[1]];
  }, unit.id);
  await drag(t, pushAt, 0, -40);
  for (const k of '450') await t.page.keyboard.press(k);
  await t.page.keyboard.press('Enter');
  const pushed = await t.app((id) => { const i = app.model.instances.get(id), d = app.model.definitions.get(i.defId); return { d: d.spec.d, pos: i.pos, last: app.model.lastOp()?.name }; }, unit.id);
  t.check(pushed.d === 450, `typed 450 sets the depth exactly (${pushed.d})`);
  t.check(Math.abs((pushed.pos[1] + 450) - (unit.pos[1] + 560)) < 0.1, 'the back of the unit stays against the wall');
  t.check(pushed.last === 'Push/Pull', 'one Push/Pull step');

  // --- view keys still work when nothing waits for a value
  await t.app(() => { app.model.clearSelection(); app.viewer.setTool('select'); });
  t.check(await t.app(() => app.viewer.exactTarget() === null), 'nothing waits for a value after the selection is cleared');
}
