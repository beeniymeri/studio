// Openings in walls:
//   • placement measured from the left end, the right end or the centre of the wall — left and right as
//     seen from inside the room (the wall start is on the viewer's left) — to the opening's near edge
//     or to its centre. The choice is kept on the opening, and right / centre placements keep their
//     distance when the wall gets longer or shorter.
//   • fitting a model into a window or door opening: a unit, a group or a My library item is turned so
//     its proportions match the opening (log aspect ratio), resized to width × height (and to the wall
//     thickness if asked), mirrored / turned to the other side if asked, and stood bottom-centre in the
//     opening; the drawn frame can be hidden. "Fit again" repeats it after the opening changed.

import { register, REGISTRY } from '../core/registry.js';
import { wallFrame } from '../core/room.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const r1 = (v) => Math.round(v * 10) / 10;
const DEG = Math.PI / 180;
let CAT = null;
const catalog = async () => (CAT ||= await import('../core/catalog.js'));

export const ANCHORS = { left: 'From the left end', right: 'From the right end', centre: 'From the wall centre' };
export const MEASURES = { edge: 'to its near edge', centre: 'to its centre' };
/** The distance shown for an opening on a wall of length L (centre: + = to the right of the middle). */
export function openingDistance(o, L, anchor = o.anchor || 'left', measure = o.measure || 'edge') {
  if (anchor === 'centre') return o.at + o.w / 2 - L / 2;
  if (anchor === 'right') return measure === 'centre' ? L - (o.at + o.w / 2) : L - o.at - o.w;
  return measure === 'centre' ? o.at + o.w / 2 : o.at;
}
/** `at` (distance of the left edge from the wall start) for a distance measured the given way. */
export function atFrom(dist, w, L, anchor = 'left', measure = 'edge') {
  if (anchor === 'centre') return L / 2 + dist - w / 2;
  if (anchor === 'right') return measure === 'centre' ? L - dist - w / 2 : L - dist - w;
  return measure === 'centre' ? dist - w / 2 : dist;
}
/** Keep right / centre placements when the wall length changes from L0 to L1. */
export function reanchor(o, L0, L1) {
  const d = L1 - L0;
  if (Math.abs(d) < 0.01) return false;
  if (o.anchor === 'right') o.at = r1(o.at + d);
  else if (o.anchor === 'centre') o.at = r1(o.at + d / 2);
  else return false;
  return true;
}

const wallOf = (room, o) => room.walls.find((x) => x.id === o.wall);
REGISTRY.openingTools = {
  /** Inspector fields for the opening's position. */
  html(o, L) {
    const a = o.anchor || 'left', m = o.measure || 'edge', opt = (v, l, c) => `<option value="${v}" ${v === c ? 'selected' : ''}>${esc(l)}</option>`;
    return `<label class="f"><span>Measured</span><select data-open="anchor">${Object.entries(ANCHORS).map(([k, l]) => opt(k, l, a)).join('')}</select></label>
      ${a === 'centre' ? '' : `<label class="f"><span>To the opening's</span><select data-open="measure">${opt('edge', 'near edge', m)}${opt('centre', 'centre', m)}</select></label>`}
      <label class="f"><span>${a === 'centre' ? 'Offset from the centre (+ right)' : 'Distance'}</span><input type="number" data-open="dist" value="${Math.round(openingDistance(o, L))}"/></label>
      <div class="f"><span>&nbsp;</span><button class="btn" data-act="opening-centre">Centre on the wall</button></div>
      <p class="hint span">Left and right as seen from inside the room. Right and centre placements keep their distance when the wall length changes.</p>`;
  },
  buttons: (o) => `<button class="btn" data-act="opening-fit">Fit a model…</button>${o.model ? '<button class="btn" data-act="opening-refit">Fit again</button>' : ''}`,
  /** Handle a changed field; returns true when it was a position field. */
  set(o, field, val, room) {
    const w = wallOf(room, o), L = w ? wallFrame(w).L : 0;
    if (field === 'anchor' || field === 'measure') { o[field] = val; return true; }
    if (field === 'dist') { o.at = r1(atFrom(Number(val) || 0, o.w, L, o.anchor || 'left', o.measure || 'edge')); return true; }
    if (field === 'w') { const keep = openingDistance(o, L); o.w = Number(val) || o.w; o.at = r1(atFrom(keep, o.w, L, o.anchor || 'left', o.measure || 'edge')); return true; }
    return false;
  },
};
register.command('opening-centre', (app) => {
  const M = app.model, it = M.selectedRoomItem();
  if (it?.kind !== 'opening') return app.toast('Select a window or door first.');
  const w = wallOf(M.room, it.item);
  M.op('Centre opening', () => M.updateRoom(() => { Object.assign(it.item, { anchor: 'centre', at: r1((wallFrame(w).L - it.item.w) / 2) }); }));
});

// keep right / centre placements when a wall is lengthened or shortened
(REGISTRY.onStart ||= []).push((app) => {
  const M = app.model, lens = new Map();
  const remember = () => { lens.clear(); for (const w of M.room.walls || []) lens.set(w.id, wallFrame(w).L); };
  remember();
  M.on((type) => {
    if (type === 'reset') return remember();
    if (type !== 'op') return;
    let changed = false;
    for (const w of M.room.walls || []) {
      const L0 = lens.get(w.id), L1 = wallFrame(w).L;
      if (L0 != null && Math.abs(L1 - L0) > 0.01) for (const o of (M.room.openings || []).filter((x) => x.wall === w.id)) changed = reanchor(o, L0, L1) || changed;
    }
    remember();
    if (changed) M.updateRoom(() => {}); // part of the same undo step (the op's snapshot is taken before it)
  });
});

// ---------------------------------------------------------------- fit a model into an opening
/**
 * Plan for fitting a model with local bounding box `bb` into opening `o` on wall `w`:
 * { turn (0 | 90), size [along x, along y, height] in the model's own axes, rot, target, depth }.
 */
export function fitPlan(o, w, bb, { fitDepth = false, reverse = false } = {}) {
  const f = wallFrame(w), sx = bb.max[0] - bb.min[0], sy = bb.max[1] - bb.min[1], t = w.t || 100;
  const score = (along, across) => Math.abs(Math.log(Math.max(1, along) / o.w)) + (fitDepth ? Math.abs(Math.log(Math.max(1, across) / t)) : 0) + Math.abs(Math.log(Math.max(1, along) / Math.max(1, across)) - Math.log(o.w / t)) * 0.25;
  const turn = score(sy, sx) < score(sx, sy) - 1e-9 ? 90 : 0;
  const along = o.w, across = fitDepth ? t : turn ? sx : sy;
  const size = turn ? [across, along, o.h] : [along, across, o.h];
  const rot = ((f.angle + turn + (reverse ? 180 : 0)) % 360 + 360) % 360;
  const target = [w.a[0] + f.u[0] * (o.at + o.w / 2) + f.n[0] * (t / 2), w.a[1] + f.u[1] * (o.at + o.w / 2) + f.n[1] * (t / 2), o.sill || 0];
  return { turn, size, rot, target };
}
/** Instance position that puts the bottom-centre of bbox `bb` (rotated by rot) on `target`. */
export function bottomCentre(bb, rot, target) {
  const cx = (bb.min[0] + bb.max[0]) / 2, cy = (bb.min[1] + bb.max[1]) / 2, c = Math.cos(rot * DEG), s = Math.sin(rot * DEG);
  return [r1(target[0] - (cx * c - cy * s)), r1(target[1] - (cx * s + cy * c)), r1(target[2] - bb.min[2])];
}
/** Mirror a definition left ↔ right (doors change hand; group parts swap sides). */
function mirrorDef(M, def, buildDef) {
  const s = def.spec;
  if (def.kind === 'cabinet') { if (s.hingeSide) s.hingeSide = s.hingeSide === 'left' ? 'right' : 'left'; return; }
  if (def.kind !== 'group') return;
  const lookup = (id) => M.definitions.get(id), boxes = s.children.map((ch) => { const lb = buildDef(lookup(ch.defId), lookup).bbox, c = Math.cos(ch.rot * DEG), sn = Math.sin(ch.rot * DEG); const xs = [lb.min[0], lb.max[0]].flatMap((x) => [lb.min[1], lb.max[1]].map((y) => ch.pos[0] + x * c - y * sn)); return [Math.min(...xs), Math.max(...xs)]; });
  const g0 = Math.min(...boxes.map((b) => b[0])), g1 = Math.max(...boxes.map((b) => b[1]));
  s.children.forEach((ch, i) => { ch.pos = [r1(ch.pos[0] + (g0 + g1 - boxes[i][1]) - boxes[i][0]), ch.pos[1], ch.pos[2]]; });
}

async function fitInto(app, o, instId, opts) {
  const { buildDef } = await catalog(), M = app.model, w = wallOf(M.room, o);
  const inst = M.instances.get(instId), def0 = inst && M.definitions.get(inst.defId);
  if (!w || !def0) return app.toast('Nothing to fit.');
  const lookup = (id) => M.definitions.get(id);
  const plan = fitPlan(o, w, buildDef(def0, lookup).bbox, opts);
  const warn = [];
  let groupSize = null;
  M.op('Fit model into opening', () => {
    let def = def0;
    if (M.usageOf(def.id) > 1) def = M.makeUnique(instId);
    if (opts.mirror) M.updateDefinition(def.id, (d) => mirrorDef(M, d, buildDef));
    const [X, Y, Z] = plan.size;
    if (def.kind === 'cabinet') M.updateDefinition(def.id, (d) => { d.spec.w = Math.round(X); d.spec.d = Math.round(Y); d.spec.h = Math.round(Z - (d.spec.plinth || 0)); });
    else if (def.kind === 'panel') M.updateDefinition(def.id, (d) => { d.spec.w = Math.round(X); d.spec.d = Math.round(Y); d.spec.h = Math.round(Z); });
    else if (def.kind === 'group') groupSize = [X, Y, Z];
    else warn.push('this kind of item keeps its own size');
    M.updateInstance(instId, (i) => { i.rot = plan.rot; });
    M.updateRoom(() => { Object.assign(o, { model: instId, frame: opts.hideFrame ? false : o.frame, fit: { fitDepth: !!opts.fitDepth, reverse: !!opts.reverse, mirror: false, hideFrame: !!opts.hideFrame } }); if (!opts.hideFrame) delete o.frame; });
  });
  if (groupSize) {
    try { const se = await import('./structure-editor.js'); const r = await se.resizeGroupInstance(app, instId, groupSize, {}); warn.push(...r.warnings); } catch (e) { warn.push(e.message); }
  }
  const def = M.definitions.get(M.instances.get(instId).defId), bb = buildDef(def, lookup).bbox;
  M.op('Fit model into opening', () => M.updateInstance(instId, (i) => { i.pos = bottomCentre(bb, plan.rot, plan.target); }));
  M.select([instId]);
  app.toast(`Fitted into the ${o.type === 'door' ? 'door' : 'opening'}: ${Math.round(bb.max[0] - bb.min[0])} × ${Math.round(bb.max[1] - bb.min[1])} × ${Math.round(bb.max[2] - bb.min[2])} mm${warn.length ? ` · ${warn.slice(0, 2).join(' · ')}` : ''}.`);
}
function placeLibraryCopy(app, L) {
  const M = app.model, uid = (p) => `${p}${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`, map = new Map(L.defs.map((d) => [d.id, uid('D')]));
  const defs = L.defs.map((d) => { const c = JSON.parse(JSON.stringify(d)); c.id = map.get(d.id); if (c.kind === 'group') c.spec.children = c.spec.children.map((ch) => ({ ...ch, defId: map.get(ch.defId) })); return c; });
  return M.op('Library item', () => { for (const d of defs.slice(1)) M.definitions.set(d.id, d); const root = M.addDefinition({ ...defs[0], id: undefined, name: M.uniqueName(defs[0].name || L.name) }); return M.addInstance(root.id, [0, 0, 0], 0).id; });
}
register.command('opening-fit', (app) => {
  const M = app.model, it = M.selectedRoomItem();
  if (it?.kind !== 'opening') return app.toast('Select a window or door opening first.');
  const o = it.item, items = [...M.instances.values()].map((i) => ({ i, d: M.definitions.get(i.defId) })).filter(({ d }) => d && ['group', 'cabinet', 'panel', 'accessory'].includes(d.kind));
  const opts = { fitDepth: true, reverse: false, mirror: false, hideFrame: true, ...(o.fit || {}) };
  const body = app.modal(`Fit a model into the ${o.type === 'door' ? 'door' : 'window'}`, `<p class="hint">The model is turned to match the opening's proportions, resized to ${Math.round(o.w)} × ${Math.round(o.h)} mm and stood bottom-centre in the opening. Groups resize with Smart resize (boards keep their thickness).</p>
    <div class="fields one"><label class="f"><span>Model</span><select data-fit-src>${items.map(({ i, d }) => `<option value="i:${i.id}" ${o.model === i.id ? 'selected' : ''}>${esc(i.name || d.label || d.name)} · ${esc(d.kind)}</option>`).join('')}${(app.library || []).map((L, k) => `<option value="l:${k}">My library · ${esc(L.name)}</option>`).join('')}</select></label></div>
    <div class="fields"><label class="check"><input type="checkbox" data-fit="fitDepth" ${opts.fitDepth ? 'checked' : ''}/> Depth = the wall thickness</label>
      <label class="check"><input type="checkbox" data-fit="reverse" ${opts.reverse ? 'checked' : ''}/> Face the other side of the wall</label>
      <label class="check"><input type="checkbox" data-fit="mirror"/> Mirror (left ↔ right)</label>
      <label class="check"><input type="checkbox" data-fit="hideFrame" ${opts.hideFrame ? 'checked' : ''}/> Hide the drawn frame</label></div>`, { narrow: true, actions: '<button class="btn primary" data-fit-go>Fit</button>' });
  body.onchange = (e) => { const k = e.target.dataset.fit; if (k) opts[k] = e.target.checked; };
  if (!items.length && !(app.library || []).length) body.querySelector('[data-fit-src]').outerHTML = '<p class="empty">Place a unit or a group (or save one to My library) first.</p>';
  document.querySelector('[data-fit-go]').onclick = () => {
    const v = body.querySelector('[data-fit-src]')?.value;
    if (!v) return;
    app.closeModal();
    const id = v.startsWith('l:') ? placeLibraryCopy(app, app.library[Number(v.slice(2))]) : v.slice(2);
    fitInto(app, o, id, opts);
  };
});
register.command('opening-refit', (app) => {
  const M = app.model, it = M.selectedRoomItem(), o = it?.item;
  if (it?.kind !== 'opening' || !o.model || !M.instances.has(o.model)) return app.toast('No model is fitted in this opening.');
  fitInto(app, o, o.model, { ...(o.fit || {}), mirror: false });
});

register.sq({
  'From the left end': 'Nga skaji i majtë', 'From the right end': 'Nga skaji i djathtë', 'From the wall centre': 'Nga qendra e murit', Measured: 'Matur', "To the opening's": 'Deri te hapja', 'near edge': 'skaji i afërt', centre: 'qendra',
  'Offset from the centre (+ right)': 'Zhvendosja nga qendra (+ djathtas)', Distance: 'Distanca', 'Centre on the wall': 'Në qendër të murit',
  'Left and right as seen from inside the room. Right and centre placements keep their distance when the wall length changes.': 'Majtas dhe djathtas siç shihen nga brenda dhomës. Vendosjet nga e djathta dhe nga qendra e mbajnë distancën kur ndryshon gjatësia e murit.',
  'Fit a model…': 'Përshtat një model…', 'Fit again': 'Përshtate përsëri', Fit: 'Përshtat', 'Fit a model into the door': 'Përshtat një model në derë', 'Fit a model into the window': 'Përshtat një model në dritare',
  'Depth = the wall thickness': 'Thellësia = trashësia e murit', 'Face the other side of the wall': 'Ktheje nga ana tjetër e murit', 'Mirror (left ↔ right)': 'Pasqyro (majtas ↔ djathtas)', 'Hide the drawn frame': 'Fshih kornizën e vizatuar',
  'Select a window or door opening first.': 'Zgjidh fillimisht një dritare ose derë.', 'No model is fitted in this opening.': 'Asnjë model nuk është përshtatur në këtë hapje.', 'Select a window or door first.': 'Zgjidh fillimisht një dritare ose derë.',
});
