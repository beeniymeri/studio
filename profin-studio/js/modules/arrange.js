// Component controller extras:
//   • Parallelize — turn units parallel to a reference unit (the first selected) or to the nearest
//     wall, about their own centre (size and handedness unchanged); "Back to the wall" also slides
//     them against the wall face.
//   • Align centre Z (the missing 9th align mode).
//   • Chain copies to the front, the back and downwards, and AUTO (the first free side: right,
//     left, then up), with the gap from "Move & arrange".

import { register, REGISTRY } from '../core/registry.js';
import { wallFrame, projectOnWall } from '../core/room.js';

const DEG = Math.PI / 180;
const r1 = (v) => Math.round(v * 10) / 10;
const norm = (a) => (((a % 360) + 360) % 360);
let CAT = null;
(REGISTRY.onStart ||= []).push(() => { import('../core/catalog.js').then((m) => { CAT = m; }).catch(() => {}); });

// ---------------------------------------------------------------- pure helpers
const rotV = ([x, y], deg) => { const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG); return [x * c - y * s, x * s + y * c]; };
/** New position for turning an instance to `rot` about the plan centre of its local bbox. */
export function turnAbout(inst, bbox, rot) {
  const cl = [(bbox.min[0] + bbox.max[0]) / 2, (bbox.min[1] + bbox.max[1]) / 2];
  const a = rotV(cl, inst.rot), b = rotV(cl, rot), c = [inst.pos[0] + a[0], inst.pos[1] + a[1]];
  return [r1(c[0] - b[0]), r1(c[1] - b[1]), inst.pos[2]];
}
/** World plan corners of a local bbox placed at pos/rot. */
export const corners = (pos, rot, bb) => [[bb.min[0], bb.min[1]], [bb.max[0], bb.min[1]], [bb.max[0], bb.max[1]], [bb.min[0], bb.max[1]]].map((p) => { const q = rotV(p, rot); return [pos[0] + q[0], pos[1] + q[1]]; });
/** Nearest wall to a plan point (distance to the room-face segment). */
export function nearestWall(walls, p) {
  let best = null;
  for (const w of walls || []) {
    const f = wallFrame(w), q = projectOnWall(w, p), s = Math.max(0, Math.min(f.L, q.s));
    const d = Math.hypot(p[0] - (w.a[0] + f.u[0] * s), p[1] - (w.a[1] + f.u[1] * s));
    if (!best || d < best.d) best = { w, d, f };
  }
  return best;
}
/** Distance to slide an item (corners) so its back touches the wall face (along the wall normal). */
export function backOffset(w, cs) { return -Math.max(...cs.map((p) => projectOnWall(w, p).off)); }
const overlaps = (a, b) => a.min[0] < b.max[0] - 1 && b.min[0] < a.max[0] - 1 && a.min[1] < b.max[1] - 1 && b.min[1] < a.max[1] - 1 && a.min[2] < b.max[2] - 1 && b.min[2] < a.max[2] - 1;
const aabb = (pos, rot, bb) => { const cs = corners(pos, rot, bb); return { min: [Math.min(...cs.map((c) => c[0])), Math.min(...cs.map((c) => c[1])), pos[2] + bb.min[2]], max: [Math.max(...cs.map((c) => c[0])), Math.max(...cs.map((c) => c[1])), pos[2] + bb.max[2]] }; };
/** Offset of a chain copy in world mm: local right / left / front / back / up / down. */
export function chainOffset(dir, rot, bb, gap) {
  const w = bb.max[0] - bb.min[0], d = bb.max[1] - bb.min[1], h = bb.max[2] - bb.min[2];
  const loc = { right: [w + gap, 0], left: [-(w + gap), 0], front: [0, -(d + gap)], back: [0, d + gap] }[dir];
  if (loc) { const q = rotV(loc, rot); return [q[0], q[1], 0]; }
  return [0, 0, dir === 'down' ? -(h + gap) : h + gap];
}

// ---------------------------------------------------------------- commands
const bboxOf = (app, inst) => (CAT ? CAT.buildDef(app.model.definitions.get(inst.defId), (id) => app.model.definitions.get(id)).bbox : null);
function parallel(app, toWall = false) {
  const M = app.model, sel = app.movable?.() || M.selected();
  if (!sel.length || !CAT) return app.toast('Select the units to turn first.');
  const walls = M.room.walls || [];
  const useRef = sel.length > 1 && !toWall;
  if (!useRef && !walls.length) return app.toast('No walls in the room — select two units to turn one parallel to the other.');
  const ref = useRef ? sel[0] : null;
  let n = 0;
  M.op(toWall ? 'Back to the wall' : 'Parallelize', () => {
    for (const inst of useRef ? sel.slice(1) : sel) {
      const bb = bboxOf(app, inst);
      let rot = ref?.rot, w = null;
      if (!useRef) {
        const c = corners(inst.pos, inst.rot, bb), mid = [c.reduce((a, p) => a + p[0], 0) / 4, c.reduce((a, p) => a + p[1], 0) / 4];
        const nw = nearestWall(walls, mid);
        if (!nw) continue;
        w = nw.w; rot = norm(nw.f.angle);
      }
      const pos = turnAbout(inst, bb, rot);
      let fin = pos;
      if (toWall && w) { const off = backOffset(w, corners(pos, rot, bb)), f = wallFrame(w); fin = [r1(pos[0] + f.n[0] * off), r1(pos[1] + f.n[1] * off), pos[2]]; }
      if (Math.abs(norm(rot) - norm(inst.rot)) < 0.05 && Math.hypot(fin[0] - inst.pos[0], fin[1] - inst.pos[1]) < 0.05) continue;
      M.updateInstance(inst.id, (i) => { i.pos = fin; i.rot = norm(Math.round(rot * 10) / 10); });
      n++;
    }
  });
  app.toast(n ? `${n} item${n > 1 ? 's' : ''} ${toWall ? 'set against the wall' : useRef ? 'turned parallel to the first selected' : 'turned parallel to the nearest wall'}.` : 'Already parallel.');
}
function alignCZ(app) {
  const M = app.model, sel = app.movable?.() || M.selected(), V = app.viewer;
  if (sel.length < 2) return app.toast('Select two or more items — the first is the reference.');
  const ref = V.instanceBounds(sel[0].id), cz = (ref.min[2] + ref.max[2]) / 2;
  M.op('Align centre Z', () => sel.slice(1).forEach((it) => { const b = V.instanceBounds(it.id), d = cz - (b.min[2] + b.max[2]) / 2; M.updateInstance(it.id, (i) => { i.pos[2] = r1(i.pos[2] + d); }); }));
}
function chain(app, dir) {
  const M = app.model, sel = M.selected();
  if (sel.length !== 1 || !CAT) return app.toast('Select one item.');
  const src = sel[0], bb = bboxOf(app, src), gap = app.ctrl?.gap || 0;
  let d = dir;
  if (dir === 'auto') {
    const others = [...M.instances.values()].filter((i) => i.id !== src.id && !i.hidden).map((i) => aabb(i.pos, i.rot, bboxOf(app, i)));
    d = ['right', 'left', 'up'].find((k) => { const o = chainOffset(k, src.rot, bb, gap), box = aabb(src.pos.map((v, j) => v + o[j]), src.rot, bb); return !others.some((x) => overlaps(box, x)); }) || 'right';
  }
  const off = chainOffset(d, src.rot, bb, gap);
  const id = M.op('Copy', () => M.addInstance(src.defId, src.pos.map((v, k) => r1(v + off[k])), src.rot).id);
  M.select([id]);
  if (dir === 'auto') app.toast(`Copied to the ${d === 'up' ? 'top' : d}.`);
}
register.command('ctl-parallel', (app) => parallel(app, false));
register.command('ctl-to-wall', (app) => parallel(app, true));
register.command('ctl-align-cz', alignCZ);
for (const d of ['front', 'back', 'down', 'auto']) register.command(`ctl-chain-${d}`, (app) => chain(app, d));

const BTN = (act, label, title = '') => `<button class="btn" data-act="${act}" title="${title}">${label}</button>`;
const single = () => `<div class="btn-row">${BTN('ctl-parallel', '∥ Parallel to the wall', 'Turn parallel to the nearest wall, about its own centre')}${BTN('ctl-to-wall', '⇥ Back to the wall', 'Parallel to the nearest wall and slid against it')}</div>
  <div class="btn-row">${BTN('ctl-chain-front', 'Copy ⇩ front')}${BTN('ctl-chain-back', 'Copy ⇧ back')}${BTN('ctl-chain-down', 'Copy ⤓ down')}${BTN('ctl-chain-auto', 'Copy · auto', 'First free side: right, left, then on top')}</div>`;
register.inspector({ id: 'arrange-x', title: 'Arrange more', kinds: ['cabinet', 'accessory', 'panel', 'worktop', 'group', 'sink', 'walldecor'], applies: () => true, html: single });
register.inspector({
  id: 'arrange-multi', title: 'Arrange more', kinds: ['multi'], applies: (s, d, sel) => sel?.length > 1,
  html: () => `<div class="btn-row">${BTN('ctl-parallel', '∥ Parallel to the first', 'Turn the others parallel to the first selected, each about its own centre')}${BTN('ctl-to-wall', '⇥ All back to the wall')}${BTN('ctl-align-cz', 'Centre Z', 'Align the vertical centres to the first selected')}</div>`,
});

register.sq({
  'Arrange more': 'Rregullim i mëtejshëm', '∥ Parallel to the wall': '∥ Paralel me murin', '⇥ Back to the wall': '⇥ Mbështet te muri', 'Copy ⇩ front': 'Kopjo ⇩ përpara', 'Copy ⇧ back': 'Kopjo ⇧ prapa', 'Copy ⤓ down': 'Kopjo ⤓ poshtë', 'Copy · auto': 'Kopjo · automatik',
  '∥ Parallel to the first': '∥ Paralel me të parin', '⇥ All back to the wall': '⇥ Të gjitha te muri', 'Centre Z': 'Qendra Z', 'Select the units to turn first.': 'Zgjidh fillimisht elementet për t’i rrotulluar.',
  'Already parallel.': 'Tashmë paralel.', 'Select one item.': 'Zgjidh një element.', 'Select two or more items — the first is the reference.': 'Zgjidh dy ose më shumë elemente — i pari është referenca.',
  'No walls in the room — select two units to turn one parallel to the other.': 'Nuk ka mure — zgjidh dy elemente për ta kthyer njërin paralel me tjetrin.',
});
