// Roadmap item 36: ceilings, bulkheads and cornices — a bulkhead over the wall units with downlights inside it, which
// the renderer's light builder uses; edited from Scene ▸ Ceiling; a lowered ceiling zone.
export const name = 'Item 36 · ceilings, bulkheads and cornices';

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true, wallH: 720 });
  const P = t.page;

  const made = await t.app(async () => {
    const M = app.model, steps = M.undoStack.length;
    app.cmd('bulkhead-over-wall-units');
    await new Promise((r) => setTimeout(r, 300));
    const b = M.room.bulkheads?.[0], meshes = {};
    app.viewer.roomGroup.traverse((o) => { const r = o.isMesh && o.userData.prim?.role; if (r) meshes[r] = (meshes[r] || 0) + 1; });
    const wallUnits = [...M.instances.values()].filter((i) => { const d = M.definitions.get(i.defId); return d.kind === 'cabinet' && i.pos[2] > 1000; }).map((i) => app.viewer.selectionBounds([i.id]));
    const wall = M.room.walls.find((w) => w.id === b.wall);
    const under = wallUnits.filter((bb) => Math.abs(bb.max[2] - b.height) < 2 && (wall.a[1] === wall.b[1] ? bb.max[1] > -b.depth - 5 && bb.max[1] < 5 : true)).length;
    return { b, meshes, under, top: M.room.wallBand?.top, steps: M.undoStack.length - steps };
  });
  t.check(made.b && made.b.height === made.top && made.under >= 3 && made.steps === 1, `"Bulkhead over the wall units": its underside at ${made.b?.height} mm sits on ${made.under} wall units (one undo step)`);
  t.check(made.meshes.Bulkhead === 1 && made.meshes.Cornice === 1 && made.meshes.Downlight >= 5, `drawn in 3D with a cornice and ${made.meshes.Downlight} downlights in its underside`);

  // the renderer's lights: the downlights come from the bulkhead; the ceiling grid leaves it out
  const lights = await t.app(async () => {
    const S = app.studio, M = app.model, b = M.room.bulkheads[0], w = M.room.walls.find((x) => x.id === b.wall);
    const keep = S.lights;
    S.lights = new (app.viewer.root.constructor)();
    const was = { ceiling: S.settings.ceiling, interior: S.settings.interior }; Object.assign(S.settings, { ceiling: true, interior: 1 }); // ceiling lights on
    try { S.buildLights(); } finally { Object.assign(S.settings, was); }
    const own = [], grid = [];
    S.lights.traverse((l) => { if (l.isSpotLight) (l.userData.recessed ? own : grid).push(app.viewer.root.worldToLocal(l.position.clone()).toArray().map(Math.round)); });
    S.lights = keep;
    const inside = (p) => p[2] < b.height + 1 && p[2] > b.height - 20 && (w.a[1] === w.b[1] ? p[1] > -b.depth && p[1] < 0 : true);
    return { own: own.length, inBulkhead: own.filter(inside).length, gridInside: grid.filter((p) => p[1] > -b.depth && p[1] < 0).length, grid: grid.length };
  });
  t.check(lights.own >= 5 && lights.inBulkhead === lights.own && !lights.gridInside, `the render gets ${lights.own} recessed downlights inside the bulkhead (and ${lights.grid} ceiling lights elsewhere)`);

  // Scene ▸ Ceiling: deeper, then undo
  const edit = await t.app(async () => {
    const M = app.model;
    M.clearSelection(); app.ui.renderInspector?.();
    await new Promise((r) => setTimeout(r, 150));
    const inp = document.querySelector('#inspector [data-bh="depth"][data-bi="0"]');
    if (!inp) return { found: false };
    inp.value = '450'; inp.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 150));
    const after = M.room.bulkheads[0].depth;
    M.undo();
    return { found: true, after, undone: M.room.bulkheads[0].depth };
  });
  t.check(edit.found && edit.after === 450 && edit.undone === 360, 'Scene ▸ Ceiling edits it (depth 360 → 450, undone in one step)');

  // a lowered ceiling over the middle of the room; saved with the project
  const zone = await t.app(async () => {
    const B = await import('./js/modules/bulkheads.js'), M = app.model;
    const z = B.addZone(app, { x0: 1200, y0: -2200, x1: 2400, y1: -1200, h: 2400 });
    await new Promise((r) => setTimeout(r, 200));
    let mesh = 0; app.viewer.roomGroup.traverse((o) => { if (o.isMesh && o.userData.prim?.code === `CZ-${z.id}`) mesh++; });
    const json = M.toJSON();
    return { mesh, saved: json.room.bulkheads?.length === 1 && json.room.ceilingZones?.length === 1 };
  });
  t.check(zone.mesh === 1 && zone.saved, 'a lowered ceiling zone is drawn, and bulkheads and zones are saved with the project');
  void P;
}
