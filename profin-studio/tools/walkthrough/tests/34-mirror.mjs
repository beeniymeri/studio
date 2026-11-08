// Roadmap item 33: mirror a run or the whole kitchen — an L kitchen mirrored left to right keeps every door opening the
// same way relative to the corner, stays against the walls, worktops follow, windows and doors move with it; one step.
export const name = 'Item 33 · mirror a run or the whole kitchen';

export default async function (t) {
  await t.kitchen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true });
  const P = t.page;
  const snap = () => t.app(() => {
    const M = app.model, V = app.viewer, DEG = Math.PI / 180;
    const corner = [...M.instances.values()].find((i) => /^CB/.test(M.definitions.get(i.defId).code || ''));
    const cb = V.selectionBounds([corner.id]), C = [Math.abs(cb.min[0]) < 5 ? 0 : 3600, 0]; // the corner of the L
    const items = {};
    for (const i of M.instances.values()) {
      const d = M.definitions.get(i.defId), b = V.selectionBounds([i.id]), s = d.spec || {};
      const single = d.kind === 'cabinet' && (s.zones || []).some((z) => z.kind === 'door' && (z.n || 1) === 1);
      let hingeNear = null;
      if (single) { // the hinge edge of the door nearer the corner than the free edge?
        const at = (x) => [i.pos[0] + x * Math.cos(i.rot * DEG), i.pos[1] + x * Math.sin(i.rot * DEG)];
        const h = at(s.hingeSide === 'right' ? s.w : 0), f = at(s.hingeSide === 'right' ? 0 : s.w);
        hingeNear = Math.hypot(h[0] - C[0], h[1] - C[1]) < Math.hypot(f[0] - C[0], f[1] - C[1]);
      }
      items[i.id] = { kind: d.kind, code: d.code, min: b.min.map(Math.round), max: b.max.map(Math.round), hingeNear, blind: s.blindSide };
    }
    return { C, items, steps: M.undoStack.length, openings: JSON.parse(JSON.stringify(M.room.openings)), walls: M.room.walls.map((w) => w.id) };
  });

  const A = await snap();
  await t.app(() => app.cmd('mirror-kitchen'));
  await P.waitForTimeout(500);
  const B = await snap();
  const ids = Object.keys(A.items);
  const reflected = ids.filter((id) => { const a = A.items[id], b = B.items[id]; return Math.abs(b.min[0] - (3600 - a.max[0])) <= 2 && Math.abs(b.max[0] - (3600 - a.min[0])) <= 2 && Math.abs(b.min[1] - a.min[1]) <= 2 && Math.abs(b.max[2] - a.max[2]) <= 2; });
  t.check(reflected.length === ids.length, `every item lands on its mirror image: ${reflected.length} of ${ids.length} (worktops refitted to the units, all against the walls)`);
  t.check(A.C[0] !== B.C[0], `the corner moves to the other side (x ${A.C[0]} → ${B.C[0]})`);
  const doors = ids.filter((id) => A.items[id].hingeNear !== null);
  t.check(doors.length >= 2 && doors.every((id) => A.items[id].hingeNear === B.items[id].hingeNear), `the ${doors.length} single doors open the same way relative to the corner as before (hinges swapped)`);
  const corner = ids.find((id) => /^CB/.test(A.items[id].code || ''));
  t.check(A.items[corner].blind !== B.items[corner].blind, `the corner unit's blind side swaps (${A.items[corner].blind} → ${B.items[corner].blind})`);
  const win = (o) => o.find((x) => x.type === 'window'), door = (o) => o.find((x) => x.type === 'door');
  t.check(win(B.openings).at === 3600 - win(A.openings).at - win(A.openings).w && door(B.openings).wall !== door(A.openings).wall, `the window and the door move with it (window at ${win(A.openings).at} → ${win(B.openings).at} mm; the door to the opposite wall)`);
  t.check(B.steps === A.steps + 1, 'the whole kitchen is mirrored in one undo step');

  // undo, then mirror only the back run: everything along that wall flips about the run's middle, the side run stays
  await t.app(() => app.model.undo());
  await P.waitForTimeout(300);
  const run = await t.app(async () => {
    const M = app.model, dw = [...M.instances.values()].find((i) => M.definitions.get(i.defId).code === 'DW600');
    M.select([dw.id]);
    await new Promise((r) => setTimeout(r, 150));
    const btn = !!document.querySelector('#inspector [data-act="mirror-run"]');
    const S = await import('./js/modules/mirror-scale.js');
    const res = await S.mirrorRun(app, dw.id);
    return { btn, ids: res?.ids || [] };
  });
  await P.waitForTimeout(300);
  const R = await snap();
  const moved = run.ids, side = ids.filter((id) => !moved.includes(id));
  t.check(run.btn && moved.length >= 8, `Inspector ▸ Run has "Mirror run"; it takes ${moved.length} items along the back wall`);
  t.check(side.every((id) => JSON.stringify(R.items[id].min) === JSON.stringify(A.items[id].min) && JSON.stringify(R.items[id].max) === JSON.stringify(A.items[id].max)), `the ${side.length} items on the other wall stay where they were`);
}
