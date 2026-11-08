// Roadmap item 35: awkward rooms — a chimney breast generates without overlap and with the hob opposite the breast;
// three proposals with plan pictures in the wizard; a column, a bay window and a sloped ceiling are handled too.
export const name = 'Item 35 · awkward-room solvers';

/** Boxes of every unit (cabinet / panel / worktop), the walls with a kind, and the hob's box. */
const scan = () => {
  const M = app.model, V = app.viewer, out = { units: [], walls: M.room.walls.map((w) => ({ id: w.id, kind: w.kind || 'wall', a: w.a, b: w.b, headroom: w.headroom })), openings: M.room.openings.map((o) => ({ ...o })), hob: null, sink: null };
  for (const i of M.instances.values()) {
    const d = M.definitions.get(i.defId), b = V.selectionBounds([i.id]);
    const box = { code: d.code || d.kind, kind: d.kind, min: b.min.map(Math.round), max: b.max.map(Math.round) };
    if (['cabinet', 'panel', 'worktop'].includes(d.kind)) out.units.push(box);
    if (d.kind === 'accessory' && d.spec.family === 'hob') out.hob = box;
    if (d.kind === 'cabinet' && /^S\d/.test(d.code)) out.sink = box;
  }
  return out;
};
const overlap = (a, b, tol = 3) => [0, 1, 2].every((k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > tol);

export default async function (t) {
  await t.kitchen({ layout: 'I', width: 3600, depth: 3000, height: 2600 });
  const P = t.page;

  // the wizard: a chimney breast on the back wall → three proposals, each with a plan picture
  const cards = await t.app(async () => {
    app.cmd('wizard');
    await new Promise((r) => setTimeout(r, 300));
    const b = document.querySelector('#modal-body'), set = (sel, v) => { b.querySelector(sel).value = v; };
    set('[data-o="width"]', '3600'); set('[data-o="depth"]', '3000'); set('[data-o="talls"]', '0'); if (b.querySelector('[data-o="realProps"]')) set('[data-o="realProps"]', '0'); // no downloads in the test
    set('[data-f="kind"]', 'chimney'); set('[data-f="side"]', 'back'); set('[data-f="at"]', '1400'); set('[data-f="w"]', '1200'); set('[data-f="d"]', '400');
    b.querySelector('[data-generate]').click();
    await new Promise((r) => setTimeout(r, 400));
    return [...b.querySelectorAll('[data-proposal]')].map((c) => ({ layout: c.dataset.proposal, text: c.textContent.trim(), svg: c.querySelectorAll('svg polygon, svg line').length }));
  });
  t.check(cards.length === 3 && cards.every((c) => c.svg > 6) && /opposite/.test(cards[0].text), `three proposals with plan pictures; the first: ${cards[0]?.text}`);
  await P.click(`#modal-body [data-proposal="${cards[0].layout}"]`);
  await P.waitForTimeout(800);
  const A = await t.app(scan);
  const breast = A.walls.filter((w) => w.kind === 'chimney');
  const bx = { min: [Math.min(...breast.flatMap((w) => [w.a[0], w.b[0]])), Math.min(...breast.flatMap((w) => [w.a[1], w.b[1]])), 0], max: [Math.max(...breast.flatMap((w) => [w.a[0], w.b[0]])), 0, 2600] };
  t.check(breast.length === 3 && bx.max[0] - bx.min[0] === 1200 && bx.max[1] - bx.min[1] === 400, `the back wall has the breast built in: three "chimney" segments, ${bx.max[0] - bx.min[0]} × ${bx.max[1] - bx.min[1]} mm`);
  const intoBreast = A.units.filter((u) => overlap(u, bx));
  const pairs = [];
  for (let i = 0; i < A.units.length; i++) for (let j = i + 1; j < A.units.length; j++) { const a = A.units[i], b = A.units[j]; if (a.kind !== 'worktop' && b.kind !== 'worktop' && overlap(a, b, 5)) pairs.push(`${a.code}/${b.code}`); }
  t.check(!intoBreast.length && !pairs.length, `no unit stands in the breast and none overlap (${A.units.length} units${intoBreast.length ? `; in the breast: ${intoBreast.map((u) => u.code)}` : ''}${pairs.length ? `; overlaps: ${pairs.slice(0, 3)}` : ''})`);
  const hc = A.hob && (A.hob.min[0] + A.hob.max[0]) / 2;
  t.check(A.hob && A.hob.min[1] < -2000 && hc > bx.min[0] && hc < bx.max[0], `the hob is opposite the breast (on the front run, centre x ${Math.round(hc)} within ${bx.min[0]}–${bx.max[0]})`);

  const gen = (o) => t.app(async (o) => { app.closeModal(); app.generate(o); await new Promise((r) => setTimeout(r, 700)); }, o);

  // a column on the right wall of an L
  await gen({ layout: 'L', width: 3600, depth: 3200, height: 2600, wallUnits: true, wallH: 720, feature: { kind: 'column', side: 'right', at: 1600, w: 400, d: 350 } });
  const C = await t.app(scan);
  const col = C.walls.filter((w) => w.kind === 'column'), cx = { min: [Math.min(...col.flatMap((w) => [w.a[0], w.b[0]])), Math.min(...col.flatMap((w) => [w.a[1], w.b[1]])), 0], max: [Math.max(...col.flatMap((w) => [w.a[0], w.b[0]])), Math.max(...col.flatMap((w) => [w.a[1], w.b[1]])), 2600] };
  t.check(col.length === 3 && !C.units.some((u) => overlap(u, cx)), `a column on the right wall: units go around it (${C.units.length} units, none in the column)`);

  // a bay window on the back wall: the sink sits in it, under its window, with no wall units across it
  await gen({ layout: 'I', width: 4000, depth: 3000, height: 2600, wallUnits: true, wallH: 720, talls: false, feature: { kind: 'bay', side: 'back', at: 1100, w: 1800, d: 600 } });
  const B = await t.app(scan);
  const bay = B.walls.filter((w) => w.kind === 'bay'), face = bay.find((w) => w.a[1] === w.b[1]);
  const sinkC = B.sink && (B.sink.min[0] + B.sink.max[0]) / 2;
  const wallOver = B.units.filter((u) => u.kind === 'cabinet' && u.min[2] > 1000 && u.max[0] > 1100 && u.min[0] < 2900);
  const win = B.openings.find((o) => o.type === 'window');
  t.check(bay.length === 3 && face && face.a[1] > 0 && win?.wall === face.id, `a bay window: three "bay" segments outside the back wall, a window in its face`);
  t.check(Math.abs(sinkC - 2000) <= 50 && !wallOver.length, `the sink is centred in the bay (x ${Math.round(sinkC)}) and no wall units hang across it`);

  // a sloped ceiling over the back wall: wall units only where there is headroom for them
  await gen({ layout: 'I', width: 3600, depth: 3000, height: 2600, wallUnits: true, wallH: 720, talls: true, feature: { kind: 'sloped', side: 'back', headroom: [1400, 2600] } });
  const S = await t.app(scan);
  const slopedWall = S.walls.find((w) => w.kind === 'sloped');
  const need = 1450 + 720 + 50, sAt = ((need - 1400) * 3600) / 1200; // where the headroom reaches the top of the wall units
  const low = S.units.filter((u) => u.kind === 'cabinet' && u.max[2] > 1500 && u.min[0] < sAt - 5);
  t.check(slopedWall?.headroom?.[0] === 1400 && !low.length && S.units.some((u) => u.kind === 'cabinet' && u.min[2] > 1000), `under a slope (headroom 1400 → 2600 mm) wall and tall units start only past ${Math.round(sAt)} mm`);
}
