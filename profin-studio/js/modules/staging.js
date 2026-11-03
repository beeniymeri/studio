// Staging ▸ Style my kitchen: one click dresses a kitchen the way an interior stylist would before a photo shoot —
// a cooking corner by the hob, a coffee corner, books, fruit, herbs by the window, plants in free corners,
// stools at the island overhang, a pendant over the island or table, a runner and place settings on the table,
// a rug under it, framed art on a free wall and jars / plates / books on open shelves and in glass cabinets.
//
// Everything it adds is ordinary definitions + instances (kind 'staged', def.staging = true) on the "Staging" tag:
// copies of one item share one definition, the user can move or delete single items, it saves with the project,
// and each action (style, shuffle, restage, remove) is one undo step. Staged items never reach the cut list,
// quote, hardware, CNC, drawings or offers (def.staging is skipped there; they have no parts or hardware).
//
// The planner is pure (no DOM, no three.js): planStaging(model, buildDef, opts) → placements, auditStaging(…) → issues.
// State: model.room.staging = { preset, seed, keys: [slot keys placed] }; instance.stg = { k: slot key, p: pos, r: rot }.

import { register, REGISTRY } from '../core/registry.js';
import { TAGS, uid } from '../core/model.js';
import { wallFrame, buildRoom } from '../core/room.js';
import { ITEMS, buildStaged, sxGeometry, itemName } from './decor-items.js';
import { appearance } from '../core/materials.js';
import { getLang } from '../ui/i18n.js';

export const TAG = 'Staging';
if (!TAGS.includes(TAG)) TAGS.push(TAG);
const HAS_DOM = typeof document !== 'undefined';
const DEG = Math.PI / 180;
const r1 = (v) => Math.round(v * 10) / 10;
const tx = (en, sq) => (getLang() === 'sq' ? sq : en);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const PRESETS = {
  minimal: { label: 'Minimal', sq: 'Minimal', hint: '3–6 well-chosen pieces', icon: '◻️' },
  livedin: { label: 'Lived-in', sq: 'E jetuar', hint: 'Cooking and coffee corners, books, fruit, plants', icon: '🍋' },
  showroom: { label: 'Showroom', sq: 'Sallon ekspozite', hint: 'Tidy, aligned and symmetric', icon: '✨' },
};

// =================================================================== definition kind
const PLACE = { surface: 'surface', floor: 'floor', wall: 'wall', ceiling: 'ceiling', hang: 'surface' };
register.defKind('staged', {
  build: (def) => { const r = buildStaged(def.spec); return { prims: r.prims, movers: [], parts: [], hardware: [], bbox: r.bbox, name: r.name }; },
  describe: (def) => itemName(def.spec),
  placement: (def) => { const p = ITEMS[def.spec?.item]?.place; return p === 'wall' ? { place: 'wall', mountZ: 1250 } : { place: PLACE[p] || 'surface' }; },
  icon: (def) => ITEMS[def.spec?.item]?.icon || '🪴',
});

// =================================================================== 2D geometry
const rv = (rot, x, y) => { const c = Math.cos(rot * DEG), s = Math.sin(rot * DEG); return [x * c - y * s, x * s + y * c]; };
const toW = (pos, rot, x, y) => { const [a, b] = rv(rot, x, y); return [pos[0] + a, pos[1] + b]; };
const polyOf = (pos, rot, bb, g = 0) => [[bb.min[0] - g, bb.min[1] - g], [bb.max[0] + g, bb.min[1] - g], [bb.max[0] + g, bb.max[1] + g], [bb.min[0] - g, bb.max[1] + g]].map(([x, y]) => toW(pos, rot, x, y));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
function overlap2(A, B, eps = 0.5) {
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const p of A) { const d = dot(p, n); a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const p of B) { const d = dot(p, n); b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    if (a1 - eps <= b0 || b1 - eps <= a0) return false;
  }
  return true;
}
function inPoly(p, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1] || 1e-9) + a[0]) c = !c;
  }
  return c;
}
const rect = (O, u, v, s0, s1, t0, t1) => [[s0, t0], [s1, t0], [s1, t1], [s0, t1]].map(([s, t]) => [O[0] + u[0] * s + v[0] * t, O[1] + u[1] * s + v[1] * t]);
function rng(seed) { let s = (seed >>> 0) || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

// =================================================================== scene analysis
const FAM = { sink60: 'sink', sink80: 'sink', hob: 'hob', tap: 'tap', hood: 'hood', oven: 'appliance', micro: 'appliance', fridge: 'appliance', pendant: 'pendant', table: 'table', chair: 'chair', stool: 'stool', rug: 'rug', plant: 'plant', socket: 'socket', bar: 'bar', sofa: 'seat', bed: 'furniture', desk: 'furniture' };
function classify(def) {
  if (def.kind === 'worktop') return 'worktop';
  if (def.kind === 'staged') return 'staged';
  if (def.kind === 'sink') return 'sink';
  if (def.kind === 'cabinet') {
    const s = def.spec;
    if (s.type === 'wall' || s.mountZ != null) return 'wallunit';
    if (['tall', 'wardrobe', 'wardrobeX'].includes(s.type) || s.h >= 1400) return 'tall';
    return 'base';
  }
  if (def.kind === 'accessory') return FAM[def.spec.family] || 'decor';
  return 'other';
}
/** Simple decor accessories (wizard coffee machine, fruit bowl, vase, plant) that the staging stands in for while it is on. */
const STAND_IN = new Set(['products', 'fruit', 'vase', 'plant']);
export const isStandIn = (def) => def?.kind === 'accessory' && STAND_IN.has(def.spec?.family);
const isAppl = (def) => def.kind === 'cabinet' && (def.spec.zones || []).some((z) => z.kind === 'appliance' || z.inner);

/** Everything the stylist needs to know about the room: obstacles, keep-clear zones and surfaces. */
export function analyse(model, buildDef, { ignoreStaged = null } = {}) {
  const lookup = (id) => model.definitions.get(id);
  const E = [];
  const walk = (def, pos, rot, inst) => {
    if (!def) return;
    if (def.kind === 'group') {
      for (const ch of def.spec.children || []) { const [x, y] = rv(rot, ch.pos[0], ch.pos[1]); walk(lookup(ch.defId), [pos[0] + x, pos[1] + y, pos[2] + ch.pos[2]], rot + (ch.rot || 0), inst); }
      return;
    }
    let data;
    try { data = buildDef(def, lookup); } catch { return; }
    const bb = data?.bbox || { min: [0, 0, 0], max: [1, 1, 1] };
    E.push({ inst, def, data, pos, rot, bb, poly: polyOf(pos, rot, bb), z0: pos[2] + bb.min[2], z1: pos[2] + bb.max[2], cls: classify(def) });
  };
  for (const inst of model.instances.values()) {
    if (inst.hidden || inst.stgOff) continue;
    if (ignoreStaged && inst.stg && ignoreStaged(inst)) continue;
    if (ignoreStaged && isStandIn(lookup(inst.defId))) continue; // the simple decor pieces are replaced by the staging
    walk(lookup(inst.defId), inst.pos, inst.rot || 0, inst);
  }
  const room = model.room || {}, H = room.height || 2600;
  // room boxes (walls, window frames and boards, door frames) as obstacles
  const roomObs = [];
  try {
    for (const p of buildRoom(room).prims) {
      if (p.t !== 'box' || ['Floor', 'Ceiling'].includes(p.role)) continue;
      const pos = p.pos || [0, 0, 0], rot = p.rotZ || 0;
      roomObs.push({ cls: 'room', role: p.role, poly: polyOf(pos, rot, { min: p.min, max: p.min.map((v, i) => v + p.size[i]) }), z0: pos[2] + p.min[2], z1: pos[2] + p.min[2] + p.size[2] });
    }
  } catch { /* no room */ }
  const walls = (room.walls || []).map((w) => ({ w, f: wallFrame(w) }));
  const floorPoly = walls.length >= 3 ? walls.map(({ w }) => w.a) : null;

  // keep-clear zones: { poly, z0, z1, for: Set(kinds) , why }
  const Z = [];
  const zone = (e, gx0, gx1, gy0, gy1, z0, z1, kinds, why) => Z.push({ poly: [[e.bb.min[0] - gx0, e.bb.min[1] - gy0], [e.bb.max[0] + gx1, e.bb.min[1] - gy0], [e.bb.max[0] + gx1, e.bb.max[1] + gy1], [e.bb.min[0] - gx0, e.bb.max[1] + gy1]].map(([x, y]) => toW(e.pos, e.rot, x, y)), z0, z1, for: new Set(kinds), why, e });
  for (const e of E) {
    if (e.cls === 'sink') zone(e, 150, 150, 110, 260, e.z0 - 40, e.z0 + 900, ['surface'], 'sink');
    if (e.cls === 'tap') zone(e, 130, 130, 160, 120, e.z0 - 40, e.z0 + 900, ['surface'], 'tap');
    if (e.cls === 'hob') zone(e, 200, 200, 140, 300, e.z0 - 40, H, ['surface', 'hang'], 'hob');
    if (e.cls === 'hood') zone(e, 80, 80, 80, 0, 0, e.z1, ['surface'], 'hood');
    // fronts: appliances and the dishwasher need their door swing, every run keeps a walkway
    const front = (depth, kinds, why) => { const y0 = Math.min(0, e.bb.min[1]); Z.push({ poly: [[e.bb.min[0], y0 - depth], [e.bb.max[0], y0 - depth], [e.bb.max[0], y0], [e.bb.min[0], y0]].map(([x, y]) => toW(e.pos, e.rot, x, y)), z0: 0, z1: 2200, for: new Set(kinds), why, e }); };
    if (e.cls === 'base' || e.cls === 'tall') {
      const island = e.def.spec.type === 'island';
      if (isAppl(e.def)) { front(750, ['floor', 'stool', 'hang-dw'], 'appliance front'); front(450, ['rug'], 'appliance front'); }
      if (!island) front(900, ['floor', 'stool'], 'walkway');
      else front(800, ['floor'], 'walkway');
    }
    if (e.cls === 'appliance' && e.def.spec.family !== 'micro') { front(750, ['floor', 'stool'], 'appliance front'); front(450, ['rug'], 'appliance front'); }
    // worktop cut-outs: nothing stands over them
    if (e.cls === 'worktop') for (const c of e.def.spec.cutouts || []) Z.push({ poly: [[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.d], [c.x, c.y + c.d]].map(([x, y]) => toW(e.pos, e.rot, x, y)), z0: e.z1 - 40, z1: e.z1 + 600, for: new Set(['surface']), why: 'cut-out', e });
  }
  for (const o of room.openings || []) {
    const w = walls.find((x) => x.w.id === o.wall);
    if (!w || (o.type !== 'door' && o.type !== 'opening')) continue;
    const { u, n } = w.f, a = w.w.a, d = o.w + 120, inn = [-n[0], -n[1]];
    Z.push({ poly: rect(a, u, inn, o.at - 60, o.at + o.w + 60, 0, d), z0: 0, z1: o.h || 2100, for: new Set(['floor', 'stool', 'rug']), why: 'door swing' });
  }
  return { E, roomObs, walls, floorPoly, Z, H, room, lookup };
}

/** Surfaces: worktop runs (back to a wall), islands, tables and shelves inside open / glass cabinets. */
function surfaces(S) {
  const out = [], { E, walls } = S;
  const nearWall = (p) => walls.some(({ w, f }) => { const rx = p[0] - w.a[0], ry = p[1] - w.a[1], s = rx * f.u[0] + ry * f.u[1], off = rx * f.n[0] + ry * f.n[1]; return Math.abs(off) < 90 && s > -50 && s < f.L + 50; });
  const wallAt = (p) => walls.find(({ w, f }) => { const rx = p[0] - w.a[0], ry = p[1] - w.a[1], s = rx * f.u[0] + ry * f.u[1], off = rx * f.n[0] + ry * f.n[1]; return Math.abs(off) < 90 && s > -50 && s < f.L + 50; });
  for (const e of E) {
    if (e.cls !== 'worktop') continue;
    const sp = e.def.spec, w = sp.w || e.bb.max[0], d = sp.d || e.bb.max[1], t = sp.t || 30, top = e.pos[2] + t;
    const X = rv(e.rot, 1, 0), Y = rv(e.rot, 0, 1), P = (x, y) => toW(e.pos, e.rot, x, y);
    const backOn = nearWall(P(w / 2, d)), frontOn = nearWall(P(w / 2, 0));
    const backOff = (sp.splash > 0 ? sp.splashT || 12 : 0) + (sp.back > 0 ? sp.backT || 10 : 0) + 4;
    const outline = Array.isArray(sp.outline) && sp.outline.length > 2 ? sp.outline : null;
    // cabinets under this top: covered depth range (worktop local y), for overhang / seating
    let cy0 = Infinity, cy1 = -Infinity, cx0 = Infinity, cx1 = -Infinity;
    const wtPoly = e.poly;
    for (const c of E) {
      if (c.cls !== 'base' || c.z1 > top + 5 || !overlap2(c.poly, wtPoly, 20)) continue;
      for (const q of c.poly) { const r = [q[0] - e.pos[0], q[1] - e.pos[1]], lx = dot(r, X), ly = dot(r, Y); cy0 = Math.min(cy0, ly); cy1 = Math.max(cy1, ly); cx0 = Math.min(cx0, lx); cx1 = Math.max(cx1, lx); }
    }
    const base = { e, top, w, d, outline, X, Y, P };
    if (backOn || frontOn) {
      const flip = !backOn;
      const O = flip ? P(w, 0) : P(0, d), u = flip ? [-X[0], -X[1]] : X, v = flip ? Y : [-Y[0], -Y[1]];
      const wall = wallAt(flip ? P(w / 2, 0) : P(w / 2, d));
      const windows = [];
      if (wall) for (const o of S.room.openings || []) {
        if (o.wall !== wall.w.id || o.type === 'door') continue;
        const a = [wall.w.a[0] + wall.f.u[0] * o.at, wall.w.a[1] + wall.f.u[1] * o.at], b = [wall.w.a[0] + wall.f.u[0] * (o.at + o.w), wall.w.a[1] + wall.f.u[1] * (o.at + o.w)];
        const sa = dot([a[0] - O[0], a[1] - O[1]], u), sb = dot([b[0] - O[0], b[1] - O[1]], u);
        windows.push({ s0: Math.min(sa, sb), s1: Math.max(sa, sb), sill: o.sill || 0 });
      }
      out.push({ ...base, kind: 'run', O, u, v, L: w, D: d, backOff, windows, rot: Math.atan2(v[0], -v[1]) / DEG });
    } else {
      // island / peninsula: seating side = the long side with ≥ 200 mm of overhang
      const ovBack = cy1 === -Infinity ? 0 : d - cy1, ovFront = cy0 === Infinity ? 0 : cy0;
      const seat = ovBack >= 200 ? 'back' : ovFront >= 200 ? 'front' : null;
      out.push({ ...base, kind: 'island', O: P(0, 0), u: X, v: Y, L: w, D: d, backOff: 0, windows: [], rot: e.rot, seat, ovBack, ovFront, cx0: cx0 === Infinity ? 0 : cx0, cx1: cx1 === -Infinity ? w : cx1 });
    }
  }
  for (const e of E) {
    if (e.cls !== 'table') continue;
    const W = e.bb.max[0] - e.bb.min[0], D = e.bb.max[1] - e.bb.min[1], long = W >= D;
    const P = (x, y) => toW(e.pos, e.rot, e.bb.min[0] + x, e.bb.min[1] + y), X = rv(e.rot, 1, 0), Y = rv(e.rot, 0, 1);
    const O = long ? P(0, 0) : P(W, 0), u = long ? X : Y, v = long ? Y : [-X[0], -X[1]];
    out.push({ e, kind: 'table', O, u, v, L: long ? W : D, D: long ? D : W, top: e.z1, backOff: 0, windows: [], rot: Math.atan2(v[0], -v[1]) / DEG, round: e.def.spec.variant === 1 });
  }
  // shelves of open and glass cabinets (wall units, bookcases)
  for (const e of E) {
    if (e.def.kind !== 'cabinet') continue;
    const zones = e.def.spec.zones || [], open = !zones.length, glass = zones.some((z) => z.kind === 'glass');
    if (!open && !glass) continue;
    const boards = (e.data.prims || []).filter((p) => p.t === 'box' && ['Bottom', 'Shelf', 'FixedShelf', 'Top'].includes(p.role) && p.size[2] <= 40 && p.size[0] > 150);
    for (const b of boards) {
      if (b.role === 'Top' && e.cls !== 'base') continue;
      const ztop = b.min[2] + b.size[2];
      const above = boards.filter((q) => q !== b && q.min[2] >= ztop - 1).map((q) => q.min[2]);
      const clear = (above.length ? Math.min(...above) : e.bb.max[2]) - ztop;
      if (b.role === 'Top' && e.cls === 'base') continue; // under the worktop
      if (clear < 90) continue;
      const x0 = b.min[0], x1 = b.min[0] + b.size[0], y0 = Math.max(0, b.min[1]), y1 = b.min[1] + b.size[1];
      const O = toW(e.pos, e.rot, x0, y1), u = rv(e.rot, 1, 0), v = rv(e.rot, 0, -1);
      out.push({ e, kind: 'shelf', O, u, v, L: x1 - x0, D: y1 - y0, top: e.pos[2] + ztop, clear, backOff: 2, windows: [], rot: e.rot, glass });
    }
  }
  return out;
}

// =================================================================== placement engine
/** Placement record for item `spec` with its bbox centre at surface coordinates (s, t), turned by yaw. */
function onSurface(sf, spec, s, t, yaw = 0, dz = 0) {
  const b = buildStaged(spec).bbox, rot = sf.rot + yaw;
  const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
  const C = [sf.O[0] + sf.u[0] * s + sf.v[0] * t, sf.O[1] + sf.u[1] * s + sf.v[1] * t];
  const [ox, oy] = rv(rot, cx, cy);
  return { spec, pos: [r1(C[0] - ox), r1(C[1] - oy), r1(sf.top - b.min[2] + dz)], rot: r1(((rot % 360) + 360) % 360), sf };
}
const recBox = (rec, g = 0) => { const b = buildStaged(rec.spec).bbox; return { poly: polyOf(rec.pos, rec.rot, b, g), z0: rec.pos[2] + b.min[2], z1: rec.pos[2] + b.max[2], b }; };
/** Collision boxes (solid core + foliage) of a placement. */
const recBoxes = (rec, g = 0) => buildStaged(rec.spec).boxes.map((b) => ({ poly: polyOf(rec.pos, rec.rot, b, g), z0: rec.pos[2] + b.min[2], z1: rec.pos[2] + b.max[2] }));
const hits = (A, o, pad = 0) => A.some((b) => b.z0 < o.z1 - 1 && b.z1 + pad > o.z0 + 1 && overlap2(b.poly, o.poly));

class Stylist {
  constructor(model, buildDef, { preset = 'livedin', seed = 1, skip = [], keep = [] } = {}) {
    this.S = analyse(model, buildDef, { ignoreStaged: (inst) => !keep.includes(inst.id) });
    this.SF = surfaces(this.S);
    this.preset = PRESETS[preset] ? preset : 'livedin';
    this.R = rng(seed * 7919 + { minimal: 1, livedin: 2, showroom: 3 }[this.preset]);
    this.seed = seed;
    this.skip = new Set(skip);
    this.placed = [];
    this.log = [];
    this.pal = PALETTES[Math.floor(this.R() * PALETTES.length)];
    this.jitter = this.preset === 'showroom' ? 0 : this.preset === 'minimal' ? 4 : 9;
  }
  pick(item) {
    const p = this.pal[item];
    const n = ITEMS[item].variants.length;
    if (p == null) return Math.floor(this.R() * n);
    return Array.isArray(p) ? p[Math.floor(this.R() * p.length)] % n : p % n;
  }
  spec(item, extra = {}) { return { item, v: this.pick(item), ...extra }; }
  /** Is a placement free: inside its support, clear of obstacles, keep-clear zones and other staged items? */
  fits(rec, { kind = 'surface', host = null, clear = 6, skipCls = [], support = true, zpad = 25 } = {}) {
    const { poly, z0, z1 } = recBox(rec, clear), boxes = recBoxes(rec, clear), { S } = this;
    const sf = rec.sf;
    if (support && sf) {
      const raw = recBox(rec).poly, m = sf.kind === 'shelf' ? 3 : sf.kind === 'table' ? 30 : 22;
      for (const q of raw) {
        const r = [q[0] - sf.O[0], q[1] - sf.O[1]], s = dot(r, sf.u), t = dot(r, sf.v);
        if (s < m || s > sf.L - m || t < sf.backOff - 0.6 || t > sf.D - (sf.kind === 'shelf' ? 8 : m)) return this.no('edge');
        if (sf.outline) { const e = sf.e, l = [q[0] - e.pos[0], q[1] - e.pos[1]], lx = dot(l, sf.X), ly = dot(l, sf.Y); if (!inPoly([lx, ly], sf.outline)) return this.no('outline'); }
      }
      if (sf.kind === 'shelf' && z1 - z0 > sf.clear - 12) return this.no('shelf height');
    }
    if (kind === 'floor' || kind === 'stool' || kind === 'rug') {
      if (S.floorPoly) for (const q of poly) if (!inPoly(q, S.floorPoly)) return this.no('outside room');
    }
    const hostE = host || sf?.e;
    for (const o of S.E) {
      if (o === hostE) continue;
      if (skipCls.includes(o.cls)) continue;
      if ((kind === 'floor' || kind === 'stool') && o.cls === 'rug') continue;
      if (kind === 'rug' && ['table', 'chair', 'stool', 'rug', 'plant', 'decor', 'seat', 'pendant'].includes(o.cls)) { if (o.cls !== 'rug') continue; }
      if (sf?.kind === 'table' && o.cls === 'chair') continue;
      if (hits(boxes, o, o.cls === 'wallunit' || o.cls === 'hood' ? zpad : 0)) return this.no(o.def.label || o.def.name || o.cls);
    }
    for (const o of S.roomObs) if (hits(boxes, o)) return this.no(o.role);
    for (const zn of S.Z) {
      if (!zn.for.has(kind)) continue;
      if (hits(boxes, { ...zn, z0: zn.z0 - 1, z1: zn.z1 + 1 })) return this.no(zn.why + ' zone');
    }
    for (const p of this.placed) {
      if (kind === 'rug' || p.kind === 'rug') { if (kind === 'rug' && p.kind === 'rug' && overlap2(poly, p.poly)) return this.no('rug'); continue; }
      if (p.kind === 'runner' || rec.kind === 'runner') continue;
      if (p.boxes.some((q) => hits(boxes, q))) return this.no('staged ' + p.key);
    }
    return true;
  }
  no(why) { this.why = why; return false; }
  add(key, rec, kind = 'surface', opt = {}) {
    if (this.skip.has(key)) return null;
    if (!this.fits(rec, { kind, ...opt })) return null;
    const { poly, z0, z1 } = recBox(rec);
    const p = { key, spec: rec.spec, pos: rec.pos, rot: rec.rot, kind: opt.as || kind, poly, z0, z1, boxes: recBoxes(rec), sf: rec.sf };
    this.placed.push(p);
    return p;
  }
  /** Back-band free intervals of a run / shelf strip along s. */
  free(sf, depth = 200, h = 120) {
    const step = 20, out = [];
    let a = null;
    for (let s = 0; s <= sf.L - step; s += step) {
      const t0 = sf.backOff + 2, probe = { poly: rect(sf.O, sf.u, sf.v, s, s + step, t0, t0 + depth), z0: sf.top + 1, z1: sf.top + h };
      const blocked = this.S.E.some((o) => o !== sf.e && probe.z0 < o.z1 && probe.z1 > o.z0 && overlap2(probe.poly, o.poly))
        || this.S.Z.some((z) => z.for.has('surface') && probe.z0 < z.z1 && probe.z1 > z.z0 && overlap2(probe.poly, z.poly))
        || this.placed.some((p) => p.kind !== 'rug' && probe.z0 < p.z1 && probe.z1 > p.z0 && overlap2(probe.poly, p.poly));
      if (!blocked && a == null) a = s;
      if (blocked && a != null) { out.push([a, s]); a = null; }
    }
    if (a != null) out.push([a, sf.L]);
    return out;
  }
  /** s ranges of keep-clear zones of a kind ('hob', 'sink') on a strip. */
  zoneRanges(sf, why) {
    const out = [];
    for (const z of this.S.Z) {
      if (z.why !== why) continue;
      const band = rect(sf.O, sf.u, sf.v, 0, sf.L, 0, sf.D);
      if (!overlap2(band, z.poly)) continue;
      const ss = z.poly.map((q) => dot([q[0] - sf.O[0], q[1] - sf.O[1]], sf.u));
      out.push([Math.min(...ss), Math.max(...ss)]);
    }
    return out;
  }
  /** Lay a vignette along a strip from s0 in direction dir: tallest at the back, the rest stepping forward (a triangle). */
  vignette(sf, key, steps, s0, dir) {
    const out = [], R = this.R, gap0 = this.preset === 'showroom' ? 50 : 30;
    let cursor = s0;
    for (let k = 0; k < steps.length; k++) {
      const st = steps[k], b = buildStaged(st.spec).bbox, w = b.max[0] - b.min[0], d = b.max[1] - b.min[1];
      if (st.need && !st.need(sf)) continue;
      const yaw = st.yaw ?? (this.jitter ? (R() - 0.5) * 2 * this.jitter : 0);
      const back = ITEMS[st.spec.item].back;
      const tB = sf.backOff + 1.5 + d / 2;
      const tries = [];
      if (st.at === 'front' && out.length) {
        const pv = out[out.length - 1];
        for (const ds of [0, 30, -30, 60]) for (const dt of [12, 35]) tries.push([pv.sc + dir * (pv.w * 0.25 + ds), pv.tc + pv.d / 2 + d / 2 + dt]);
      } else {
        const gap = gap0 + (this.preset === 'showroom' ? 0 : Math.round(R() * 30));
        for (const ex of [0, 20, 45, 80, 130]) for (const dt of back ? [0] : [st.t || 0, (st.t || 0) + 30, (st.t || 0) + 70]) tries.push([cursor + dir * (gap + w / 2 + ex), tB + dt]);
      }
      let rec = null;
      for (const [s, t] of tries) {
        const r = onSurface(sf, st.spec, s, t, back ? 0 : yaw);
        if (back && !this.wallBehind(sf, s, w, r.pos[2] + b.max[2])) continue;
        const p = this.add(`${key}-${k}`, r, 'surface', { clear: 4 });
        if (p) { rec = { ...p, sc: s, tc: t, w, d }; break; }
      }
      if (!rec) { if (k === 0) return null; continue; }
      out.push(rec);
      if (st.at !== 'front') cursor = rec.sc + dir * (w / 2);
    }
    // odd numbers read as composed: drop the last extra piece of an even group
    if (out.length > 1 && out.length % 2 === 0) { const x = out.pop(); this.placed = this.placed.filter((p) => p.key !== x.key); }
    return out.length ? out : null;
  }
  wallBehind(sf, s, w, ztop) {
    if (sf.kind !== 'run') return true;
    return !sf.windows.some((o) => s + w / 2 > o.s0 - 20 && s - w / 2 < o.s1 + 20 && ztop > o.sill - 20);
  }
  /** Best start for a vignette on the runs, by context score (+ seeded noise for Shuffle). */
  placeOnRuns(key, steps, score, minW = 200) {
    const cands = [];
    for (const sf of this.SF.filter((x) => x.kind === 'run')) {
      const ivs = this.free(sf), hob = this.zoneRanges(sf, 'hob'), sink = this.zoneRanges(sf, 'sink');
      for (const [a, b] of ivs) {
        if (b - a < minW) continue;
        for (const [s0, dir] of [[a, 1], [b, -1]]) {
          const ctx = { sf, s0, dir, len: b - a, atEnd: s0 < 40 || s0 > sf.L - 40, distHob: Math.min(1e5, ...hob.map(([h0, h1]) => Math.min(Math.abs(s0 - h0), Math.abs(s0 - h1)))), distSink: Math.min(1e5, ...sink.map(([h0, h1]) => Math.min(Math.abs(s0 - h0), Math.abs(s0 - h1)))), win: sf.windows.some((o) => (dir > 0 ? s0 + 150 : s0 - 150) > o.s0 - 250 && (dir > 0 ? s0 + 150 : s0 - 150) < o.s1 + 250), hasHob: hob.length > 0 };
          const sc = score(ctx);
          if (sc > -1e8) cands.push({ ...ctx, sc: sc + this.R() * 260 });
        }
      }
    }
    cands.sort((x, y) => y.sc - x.sc);
    // try the best few starts, keep the fullest group (ties: the better context)
    let best = null;
    for (const c of cands.slice(0, 7)) {
      const keep = this.placed.length, r = this.vignette(c.sf, key, steps, c.s0, c.dir);
      if (r && (!best || r.length > best.r.length)) best = { r, recs: this.placed.slice(keep) };
      this.placed.length = keep;
      if (best && best.r.length >= steps.length - (steps.length % 2 ? 0 : 1)) break;
    }
    if (!best) return null;
    this.placed.push(...best.recs);
    return best.r;
  }

  // ---------------------------------------------------------------- tasks
  cooking(n) {
    const S = (i, x) => this.spec(i, x);
    const steps = [{ spec: S('boards') }, { spec: S('crock'), t: 10 }, { spec: { item: 'bottle', v: 0 }, at: 'front' }, { spec: { item: 'bottle', v: 1 }, t: 40 }, { spec: S('mill'), t: 30 }].slice(0, n);
    if (n === 3) steps[2] = { spec: S('mill'), at: 'front' };
    return this.placeOnRuns('cook', steps, (c) => (c.hasHob ? (c.distHob < 120 ? 900 : 300 - c.distHob / 4) : 200 - c.distSink / 5) + (c.distSink < 120 ? -200 : 0));
  }
  coffee(n) {
    const steps = [{ spec: this.spec('coffee') }, { spec: this.spec('jars'), t: 0 }, { spec: this.spec('herb'), t: 50 }].slice(0, n);
    return this.placeOnRuns('coffee', steps, (c) => (c.atEnd ? 500 : 0) + Math.min(c.distHob, 1500) / 4 + Math.min(c.distSink, 1500) / 5 - (c.win ? 200 : 0), 320);
  }
  breakfast() {
    const steps = [{ spec: this.spec('kettle') }, { spec: this.spec('toaster'), t: 20 }, { spec: { item: 'fruit', v: 3 }, t: 70 }];
    return this.placeOnRuns('breakfast', steps, (c) => Math.min(c.distSink, 1200) / 6 + (c.distSink < 700 ? 200 : 0) + (c.distHob < 400 ? -300 : 0), 300);
  }
  herbs(n) {
    const steps = [{ spec: { item: 'herb', v: 0 } }, { spec: { item: 'herb', v: 2 }, t: 20 }, { spec: { item: 'herb', v: 1 }, t: 50 }].slice(0, n);
    return this.placeOnRuns('herbs', steps, (c) => (c.win ? 900 : 0) - (c.distHob < 500 ? 300 : 0) + (c.distSink < 400 ? 150 : 0), 180);
  }
  books() {
    const steps = [{ spec: { item: 'cookstand', v: this.pick('cookstand') } }, { spec: { item: 'books', v: 0 }, t: 20 }, { spec: this.spec('smallplant'), t: 40 }];
    return this.placeOnRuns('books', steps, (c) => (c.atEnd ? 400 : 0) + (c.distHob < 1200 && c.distHob > 200 ? 300 : 0), 360);
  }
  wine() {
    const steps = [{ spec: { item: 'bottle', v: 2 } }, { spec: { item: 'bottle', v: 3 }, t: 10 }, { spec: { item: 'glasses', v: 1 }, t: 40 }];
    return this.placeOnRuns('wine', steps, (c) => (c.atEnd ? 300 : 0) + Math.min(c.distHob, 1500) / 5, 260);
  }
  /** Island top: a centred composition (fruit / vase / bread), clear of hobs, sinks and pendants. */
  island(n) {
    const out = [];
    for (const sf of this.SF.filter((x) => x.kind === 'island')) {
      const cx = sf.L / 2;
      const items = this.preset === 'showroom' ? [['vase', 0], ['candles', -1], ['candles', 1]] : this.preset === 'minimal' ? [[this.R() < 0.5 ? 'vase' : 'fruit', 0]] : [['vase', 0], ['fruit', 1], ['bread', -1]];
      const sym = this.preset === 'showroom';
      const vC = sym ? this.pick('candles') : null;
      items.slice(0, n).forEach(([item, side], k) => {
        const alt = { vase: ['fruit', 'candles', 'books'], fruit: ['bread'], bread: ['fruit', 'books'], candles: [] }[item] || [];
        for (const it of [item, ...(sym && side ? [] : alt)]) if (this.islandPiece(sf, it, side, k, sym, vC, cx, out)) return;
      });
    }
    return out;
  }
  islandPiece(sf, item, side, k, sym, vC, cx, out) {
        const spec = item === 'candles' && sym ? { item, v: vC } : item === 'books' ? { item, v: 0 } : this.spec(item);
        const offs = sym ? [side * sf.L * 0.28] : side ? [side * 330 + (this.R() - 0.5) * 80, side * 450, side * 220, side * 600] : [0, 190, -190, 380, -380];
        for (const ds of offs) for (const dt of sym ? [0] : [-60, 0, 60]) {
          const r = onSurface(sf, spec, cx + ds, sf.D * 0.45 + dt, sym ? 0 : (this.R() - 0.5) * 40);
          const p = this.add(`island-${k}`, r, 'surface', { clear: 6 });
          if (p) { out.push(p); return true; }
        }
    return false;
  }
  stools() {
    const out = [];
    for (const sf of this.SF.filter((x) => x.kind === 'island' && x.seat)) {
      const e = sf.e, side = sf.seat, has = this.S.E.some((o) => (o.cls === 'stool' || o.cls === 'chair') && overlap2(o.poly, rect(sf.O, sf.u, sf.v, 0, sf.L, side === 'back' ? sf.D - 200 : -500, side === 'back' ? sf.D + 500 : 200)));
      if (has) continue;
      const h = Math.max(450, Math.min(800, Math.round((sf.top - 270) / 10) * 10)), spec = { item: 'stool', v: this.pick('stool'), h };
      const n = Math.max(1, Math.floor((sf.L - 200) / 600)), pitch = sf.L / n;
      for (let k = 0; k < n; k++) {
        const s = pitch * (k + 0.5), t = side === 'back' ? sf.D + 40 : -40;
        const r = onSurface({ ...sf, top: 0 }, spec, s, t, 180);
        r.sf = null; r.pos[2] = 0;
        const p = this.add(`stool-${k}`, r, 'stool', { support: false, host: e });
        if (p) out.push(p);
      }
    }
    return out;
  }
  pendants() {
    const out = [], S = this.S;
    const lit = (poly) => S.E.some((o) => (o.cls === 'pendant' || (o.cls === 'staged' && o.def.spec.item === 'pendant')) && overlap2(o.poly, poly, -150));
    for (const sf of this.SF.filter((x) => x.kind === 'island' || x.kind === 'table')) {
      const area = rect(sf.O, sf.u, sf.v, -150, sf.L + 150, -150, sf.D + 150);
      if (lit(area)) continue;
      const v = this.pick('pendant'), shade = buildStaged({ item: 'pendant', v, drop: 800 }).bbox, sh = shade.max[2] - shade.min[2] - 800;
      const drop = Math.max(300, Math.round((S.H - sf.top - 760 - sh) / 10) * 10), spec = { item: 'pendant', v, drop };
      const n = sf.kind === 'table' ? (sf.L >= 1900 ? 3 : 1) : sf.L >= 1600 ? 3 : 1, pitch = sf.L / n;
      for (let k = 0; k < n; k++) {
        const r = onSurface({ ...sf, top: S.H }, spec, pitch * (k + 0.5), sf.D / 2, 0);
        r.pos[2] = S.H; r.sf = null;
        const p = this.add(`pendant-${sf.kind}-${k}`, r, 'ceiling', { support: false, skipCls: ['table', 'worktop'] });
        if (p) out.push(p);
      }
    }
    return out;
  }
  table(full) {
    const out = [];
    for (const sf of this.SF.filter((x) => x.kind === 'table')) {
      let lift = 0;
      if (full) { // linen runner along the long axis
        const spec = { item: 'runner', v: this.pick('runner'), L: Math.round(sf.L) };
        const C = [sf.O[0] + sf.v[0] * (sf.D / 2 - 190), sf.O[1] + sf.v[1] * (sf.D / 2 - 190)], rot = Math.atan2(sf.u[1], sf.u[0]) / DEG;
        const rec = { spec, pos: [r1(C[0]), r1(C[1]), r1(sf.top)], rot: r1(rot) };
        const { poly, z0, z1 } = recBox(rec);
        this.placed.push({ key: 'runner', ...rec, kind: 'runner', poly, z0, z1, boxes: recBoxes(rec) }); out.push(this.placed.at(-1));
        lift = 3;
      }
      if (this.preset !== 'minimal') {
        // place settings, one per chair facing the table
        const chairs = this.S.E.filter((o) => o.cls === 'chair' && overlap2(o.poly, rect(sf.O, sf.u, sf.v, -400, sf.L + 400, -700, sf.D + 700)));
        const seats = chairs.length ? chairs.map((c) => { const cc = c.poly.reduce((a, q) => [a[0] + q[0] / 4, a[1] + q[1] / 4], [0, 0]), r = [cc[0] - sf.O[0], cc[1] - sf.O[1]]; return { s: dot(r, sf.u), t: dot(r, sf.v) }; }) : [{ s: sf.L / 2, t: -1 }, { s: sf.L / 2, t: sf.D + 1 }];
        const vS = this.pick('setting');
        seats.forEach((q, k) => {
          const spec = { item: 'setting', v: vS }, b = buildStaged(spec).bbox, d = b.max[1] - b.min[1];
          let s = Math.max(260, Math.min(sf.L - 260, q.s)), t, yaw;
          if (q.t < sf.D / 2) { t = d / 2 + 32; yaw = 180; } else { t = sf.D - d / 2 - 32; yaw = 0; }
          if (q.s < 0 || q.s > sf.L) return; // a chair at the end of the table: no setting
          const p = this.add(`setting-${k}`, onSurface(sf, spec, s, t, yaw, lift), 'surface', { clear: 2 });
          if (p) out.push(p);
        });
      }
      // centrepiece after the settings: the tallest that still fits (vase → candles → fruit)
      const sym = this.preset === 'showroom', vC = this.pick('candles');
      const groups = this.preset === 'minimal' ? [[['vase', 0], ['fruit', 0], ['candles', 0]]] : sym ? [[['vase', 0], ['candles', 0]], [['candles', -1]], [['candles', 1]]] : [[['vase', 0], ['candles', 0], ['fruit', 0]], [['fruit', 1], ['bread', 1]], [['candles', -1], ['mill', -1]]];
      groups.forEach((alts, k) => {
        for (const [item, side] of alts) {
          const spec = item === 'candles' ? { item, v: sym || this.preset === 'minimal' ? vC : 1 } : item === 'fruit' && side ? { item, v: 3 } : this.spec(item);
          for (const ds of side ? [side * (sym ? sf.L * 0.25 : 320), side * 230, side * 430] : [0, 160, -160, 320, -320]) {
            const p = this.add(`table-${k}`, onSurface(sf, spec, sf.L / 2 + ds, sf.D / 2, sym ? 0 : (this.R() - 0.5) * 30, lift), 'surface');
            if (p) { out.push(p); return; }
          }
        }
      });
    }
    return out;
  }
  rug() {
    const out = [];
    for (const sf of this.SF.filter((x) => x.kind === 'table')) {
      if (this.S.E.some((o) => o.cls === 'rug' && overlap2(o.poly, sf.e.poly))) continue;
      const v = this.pick('rug');
      for (const m of [600, 500, 400, 300]) {
        const W = Math.round((sf.L + 2 * m) / 100) * 100, D = Math.round((sf.D + 2 * m) / 100) * 100;
        const spec = v === 2 ? { item: 'rug', v, W: Math.max(W, D) } : { item: 'rug', v, W, D };
        let p = null;
        // centred under the table; shifted a little (never uncovering the table) when a door swing or a front is in the way
        for (const [du, dv] of [[0, 0], [150, 0], [-150, 0], [0, 150], [0, -150], [m - 150, 0], [150 - m, 0], [0, m - 150], [0, 150 - m]]) {
          if (Math.abs(du) > m - 150 || Math.abs(dv) > m - 150) continue;
          const r = onSurface({ ...sf, top: 0 }, spec, sf.L / 2 + du, sf.D / 2 + dv, 0);
          r.pos[2] = 0; r.sf = null;
          p = this.add('rug', r, 'rug', { support: false, host: sf.e });
          if (p) break;
        }
        if (p) { out.push(p); break; }
      }
    }
    return out;
  }
  floorPlants(n) {
    const out = [], S = this.S;
    if (!S.walls.length) return out;
    const corners = [];
    S.walls.forEach(({ w, f }, i) => {
      const nx = S.walls[(i + 1) % S.walls.length];
      if (Math.hypot(nx.w.a[0] - w.b[0], nx.w.a[1] - w.b[1]) > 5) return;
      corners.push({ p: w.b, d1: [-f.n[0], -f.n[1]], d2: [-nx.f.n[0], -nx.f.n[1]], win: (S.room.openings || []).some((o) => (o.wall === w.id && o.at + o.w > f.L - 900) || (o.wall === nx.w.id && o.at < 900)), sc: 1000 });
    });
    // no free corner: along a wall, best near a corner or a window (never in a walkway: the zones decide)
    for (const { w, f } of S.walls) for (let s = 420; s < f.L - 420; s += 260) {
      const win = (S.room.openings || []).some((o) => o.wall === w.id && o.type !== 'door' && s > o.at - 500 && s < o.at + o.w + 500);
      corners.push({ p: [w.a[0] + f.u[0] * s, w.a[1] + f.u[1] * s], d1: [-f.n[0], -f.n[1]], d2: [0, 0], win, sc: 300 - Math.min(s, f.L - s) / 10 });
    }
    const order = corners.map((c) => ({ c, sc: c.sc + (c.win ? 300 : 0) + this.R() * 400 })).sort((a, b) => b.sc - a.sc);
    let k = 0;
    for (const { c } of order) {
      if (out.length >= n) break;
      const v0 = this.pick('floorplant');
      let done = false;
      for (const v of [v0, (v0 + 1) % 3, (v0 + 2) % 3]) for (const inset of [260, 330, 400, 480]) {
        if (done) break;
        const spec = { item: 'floorplant', v }, b = buildStaged(spec).bbox;
        const C = [c.p[0] + (c.d1[0] + c.d2[0]) * inset, c.p[1] + (c.d1[1] + c.d2[1]) * inset];
        const rot = this.R() * 360, cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2, [ox, oy] = rv(rot, cx, cy);
        // a big plant may tuck its leaves above low furniture: test the pot for collisions, the canopy against walls
        const p = this.add(`plant-${k}`, { spec, pos: [r1(C[0] - ox), r1(C[1] - oy), 0], rot: r1(rot) }, 'floor', { support: false, clear: 30 });
        if (p) { out.push(p); k++; done = true; }
      }
    }
    return out;
  }
  towel() {
    for (const e of this.S.E) {
      if (e.def.kind !== 'cabinet') continue;
      const h = (e.data.prims || []).find((p) => /^AP\d+-HANDLE$/.test(p.code || '') && p.c[2] < 1400 && p.c[2] > 600);
      if (!h) continue;
      const spec = { item: 'towel', v: this.pick('towel') }, x = h.c[0] + h.len / 2 - 150 + (this.R() - 0.5) * 60;
      const [px, py] = toW(e.pos, e.rot, x, h.c[1]);
      const rec = { spec, pos: [r1(px), r1(py), r1(e.pos[2] + h.c[2])], rot: e.rot };
      const p = this.add('towel', rec, 'hang', { support: false, host: e });
      if (p) return [p];
    }
    return [];
  }
  shelves() {
    const out = [];
    const sym = this.preset === 'showroom';
    let k = 0;
    for (const sf of this.SF.filter((x) => x.kind === 'shelf')) {
      const pool = ['plates', 'jars', 'glasses', 'books', 'smallplant', 'bottle'].map((item) => ({ item, v: item === 'books' ? (sf.clear > 270 ? 1 : 0) : item === 'bottle' ? 2 : this.pick(item) }))
        .filter((s) => { const b = buildStaged(s).bbox; return b.max[2] - b.min[2] < sf.clear - 14 && b.max[1] - b.min[1] < sf.D - 4; });
      if (!pool.length) continue;
      if (sym) {
        const spec = pool[(this.seed + k) % pool.length], b = buildStaged(spec).bbox, w = b.max[0] - b.min[0];
        const n = Math.max(1, Math.min(3, Math.floor(sf.L / (w + 60))));
        const m = n === 2 ? 1 : n;
        for (let i = 0; i < m; i++) { const p = this.add(`shelf-${k}-${i}`, onSurface(sf, spec, (sf.L * (i + 0.5)) / m, sf.backOff + 1 + (b.max[1] - b.min[1]) / 2, 0), 'surface', { clear: 3 }); if (p) out.push(p); }
      } else {
        const steps = [];
        for (let i = 0; i < 3; i++) steps.push({ spec: pool[Math.floor(this.R() * pool.length)], t: 0 });
        const r = this.vignette(sf, `shelf-${k}`, steps, 0, 1);
        if (r) out.push(...r);
      }
      k++;
    }
    return out;
  }
  /** Framed art on the freest wall (over the table when there is one): one piece, or a trio for Lived-in. */
  art(maxN) {
    const out = [], S = this.S;
    const spans = [];
    for (const { w, f } of S.walls) {
      const occ = [];
      for (const o of [...S.E, ...this.placed.map((p) => ({ ...p, cls: 'staged' }))]) {
        if (o.z1 < 1050 || o.z0 > 2050) continue;
        const pr = o.poly.map((q) => { const rx = q[0] - w.a[0], ry = q[1] - w.a[1]; return { s: rx * f.u[0] + ry * f.u[1], off: rx * f.n[0] + ry * f.n[1] }; });
        if (Math.max(...pr.map((q) => q.off)) < -650 || Math.min(...pr.map((q) => q.off)) > 60) continue;
        occ.push([Math.min(...pr.map((q) => q.s)) - 120, Math.max(...pr.map((q) => q.s)) + 120]);
      }
      for (const o of S.room.openings || []) if (o.wall === w.id) occ.push([o.at - 150, o.at + o.w + 150]);
      occ.sort((a, b) => a[0] - b[0]);
      let cur = 150;
      for (const [a, b] of occ) { if (a - cur > 560) spans.push({ w, f, s0: cur, s1: a }); cur = Math.max(cur, b); }
      if (f.L - 150 - cur > 560) spans.push({ w, f, s0: cur, s1: f.L - 150 });
    }
    if (!spans.length) return out;
    const table = this.SF.find((x) => x.kind === 'table');
    const scored = spans.map((sp) => {
      const mid = (sp.s0 + sp.s1) / 2, P = [sp.w.a[0] + sp.f.u[0] * mid, sp.w.a[1] + sp.f.u[1] * mid];
      const nearTable = table && Math.hypot(...[0, 1].map((i) => table.e.poly.reduce((a, q) => a + q[i] / 4, 0) - P[i])) < 2200;
      return { sp, sc: (sp.s1 - sp.s0) / 4 + (nearTable ? 800 : 0) + this.R() * 300 };
    }).sort((a, b) => b.sc - a.sc);
    const { sp } = scored[0], len = sp.s1 - sp.s0, mid = (sp.s0 + sp.s1) / 2;
    const trio = maxN >= 3 && len > 1800;
    const pr = Math.floor(this.R() * 4), set = trio ? [{ item: 'art', v: 2, p: (pr + 1) % 4 }, { item: 'art', v: this.pick('art') === 1 ? 0 : this.pick('art') }, { item: 'art', v: 2, p: (pr + 3) % 4 }] : [{ item: 'art', v: len > 1100 ? this.pick('art') : 2 }];
    const ws = set.map((s) => { const b = buildStaged(s).bbox; return b.max[0] - b.min[0]; }), gap = 90, total = ws.reduce((a, b) => a + b, 0) + gap * (set.length - 1);
    let s = mid - total / 2;
    set.forEach((spec, k) => {
      const b = buildStaged(spec).bbox, W = ws[k], Hh = b.max[2] - b.min[2], D = b.max[1] - b.min[1];
      const zc = 1520, z = zc - Hh / 2;
      const P = [sp.w.a[0] + sp.f.u[0] * s - sp.f.n[0] * (D + 1.5), sp.w.a[1] + sp.f.u[1] * s - sp.f.n[1] * (D + 1.5)];
      const p = this.add(`art-${k}`, { spec, pos: [r1(P[0]), r1(P[1]), r1(z)], rot: r1(sp.f.angle) }, 'wall', { support: false, clear: 0 });
      if (p) out.push(p);
      s += W + gap;
    });
    return out;
  }

  run() {
    const P = this.preset;
    const tasks = P === 'minimal'
      ? [() => this.stools(), () => this.pendants(), () => this.cooking(3), () => this.island(1), () => this.floorPlants(1), () => this.herbs(1), () => this.table(false), () => this.art(1)]
      : P === 'showroom'
        ? [() => this.stools(), () => this.pendants(), () => this.rug(), () => this.cooking(3), () => this.coffee(1), () => this.island(3), () => this.table(true), () => this.shelves(), () => this.floorPlants(2), () => this.art(1)]
        : [() => this.stools(), () => this.pendants(), () => this.rug(), () => this.cooking(5), () => this.coffee(3), () => this.breakfast(), () => this.herbs(3), () => this.books(), () => this.island(3), () => this.table(true), () => this.wine(), () => this.towel(), () => this.shelves(), () => this.floorPlants(2), () => this.art(3)];
    const decorCap = P === 'minimal' ? 6 : 999;
    for (const t of tasks) {
      const before = this.placed.length;
      try { t(); } catch (e) { this.log.push(String(e?.message || e)); }
      const decor = this.placed.filter((p) => !['stool', 'ceiling'].includes(p.kind));
      if (decor.length > decorCap) { const extra = new Set(decor.slice(decorCap).map((p) => p.key)); this.placed = this.placed.filter((p) => !extra.has(p.key)); }
      void before;
    }
    // showroom: mirror-symmetric floor plants only (else keep one)
    return this.placed.map((p) => ({ key: p.key, spec: p.spec, pos: p.pos, rot: p.rot }));
  }
}

// colour stories: one per seed, so a shuffle changes the whole look coherently
const PALETTES = [
  { name: 'warm', kettle: 2, coffee: 1, toaster: 1, boards: 0, knives: 0, crock: 0, mill: 0, herb: [0, 2], fruit: [0], bread: 0, jars: 0, plates: 0, glasses: [0, 1], candles: [0, 2], smallplant: 0, floorplant: [0, 1], art: [0, 3], vase: [0, 2], runner: 0, setting: 0, stool: 0, pendant: [0, 2], rug: 0, towel: 1, cookstand: 0, books: 0 },
  { name: 'dark', kettle: 1, coffee: 2, toaster: 0, boards: 1, knives: 1, crock: 2, mill: [1, 2], herb: [2, 1], fruit: [1, 0], bread: 1, jars: 2, plates: 1, glasses: [0, 1], candles: 1, smallplant: 2, floorplant: [2, 0], art: [1, 2], vase: [1], runner: 1, setting: 1, stool: 1, pendant: [1], rug: 1, towel: 0, cookstand: 1, books: 0 },
  { name: 'fresh', kettle: 0, coffee: 0, toaster: 2, boards: 0, knives: 0, crock: 1, mill: 0, herb: [1, 0], fruit: [2, 0], bread: 0, jars: 1, plates: 2, glasses: [0], candles: [0, 2], smallplant: 1, floorplant: [1, 0], art: [2, 3], vase: [0, 1], runner: 2, setting: 2, stool: 0, pendant: [0, 2], rug: 2, towel: 2, cookstand: 0, books: 0 },
];

/** Plan a staging: [{ key, spec, pos, rot }]. keep = ids of staged instances the user moved (they stay, as obstacles). */
export function planStaging(model, buildDef, opts = {}) {
  const st = new Stylist(model, buildDef, opts);
  const items = st.run();
  return { items, log: st.log, palette: st.pal.name };
}

/** Independent check of the staged items in a model: collisions, keep-clear zones, overhangs. → [{ id, item, issue }] */
const boxesOf = (e, g) => buildStaged(e.def.spec).boxes.map((b) => ({ poly: polyOf(e.pos, e.rot, b, g), z0: e.pos[2] + b.min[2], z1: e.pos[2] + b.max[2] }));
export function auditStaging(model, buildDef) {
  const S = analyse(model, buildDef), SF = surfaces(S), issues = [];
  const staged = S.E.filter((e) => e.cls === 'staged'), others = S.E.filter((e) => e.cls !== 'staged');
  const kindOf = (e) => ITEMS[e.def.spec.item]?.place;
  for (const a of staged) {
    const item = a.def.spec.item, place = kindOf(a), poly = polyOf(a.pos, a.rot, a.bb, 1), name = item, A = boxesOf(a, 1), A0 = boxesOf(a, 0);
    const z0 = a.z0, z1 = a.z1;
    // support: surface items must stand fully on a top (worktop, table, shelf) at their base height
    let host = null;
    if (place === 'surface' && item !== 'runner') {
      host = SF.find((sf) => Math.abs(sf.top - z0) < 6 && polyOf(a.pos, a.rot, a.bb).every((q) => { const r = [q[0] - sf.O[0], q[1] - sf.O[1]], s = dot(r, sf.u), t = dot(r, sf.v); return s > -0.5 && s < sf.L + 0.5 && t > -0.5 && t < sf.D + 0.5; }))
        || SF.find((sf) => sf.kind === 'table' && Math.abs(sf.top + 3 - z0) < 6);
      if (!host) issues.push({ id: a.inst.id, item: name, issue: 'not fully on a surface (overhang or floating)' });
    }
    const hostE = host?.e;
    for (const o of others) {
      if (o === hostE) continue;
      if (place === 'floor' && item === 'rug') { if (['base', 'tall', 'appliance', 'worktop', 'other'].includes(o.cls) && z0 < o.z1 && z1 > o.z0 && overlap2(poly, o.poly)) issues.push({ id: a.inst.id, item: name, issue: `rug under ${o.cls}` }); continue; }
      if (o.cls === 'rug') continue;
      if (host?.kind === 'table' && o.cls === 'chair') continue;
      if (item === 'towel' && o.def.kind === 'cabinet' && overlap2(poly, o.poly) && z0 < o.z1 && z1 > o.z0) { if (o.cls === 'tall' || o.cls === 'base') { const e = o; if (overlap2(poly, polyOf(e.pos, e.rot, { min: [e.bb.min[0], 0, 0], max: [e.bb.max[0], e.bb.max[1], 1] }))) issues.push({ id: a.inst.id, item: name, issue: 'towel inside a cabinet' }); } continue; }
      if (item === 'runner' && (o.cls === 'table' || o.cls === 'chair')) continue;
      if (item === 'stool' && o.cls === 'worktop') continue;
      if (hits(A, o)) issues.push({ id: a.inst.id, item: name, issue: `collides with ${o.def.label || o.def.name || o.cls}` });
    }
    for (const b of staged) {
      if (b === a || b.inst.id < a.inst.id) continue;
      if ([item, b.def.spec.item].some((x) => x === 'runner' || x === 'rug')) continue;
      if (boxesOf(b, 1).some((q) => hits(A, q))) issues.push({ id: a.inst.id, item: name, issue: `overlaps staged ${b.def.spec.item}` });
    }
    for (const o of S.roomObs) if (hits(A0, o)) issues.push({ id: a.inst.id, item: name, issue: `inside the ${o.role.toLowerCase()}` });
    const k = place === 'surface' ? 'surface' : place === 'floor' ? (item === 'stool' ? 'stool' : item === 'rug' ? 'rug' : 'floor') : place === 'hang' ? 'hang' : null;
    if (k && item !== 'runner') for (const zn of S.Z) if (zn.for.has(k) && hits(A0, zn)) issues.push({ id: a.inst.id, item: name, issue: `in the ${zn.why} zone` });
  }
  return issues;
}

// =================================================================== model operations
// one model event per action (like the wizard): many single add/remove events are slow with all the panels listening
const drop = (M, id) => { M.instances.delete(id); M.selection.delete(id); };
const stagedDefs = (M) => [...M.definitions.values()].filter((d) => d.staging);
function defFor(M, spec) {
  const key = JSON.stringify(spec);
  let d = [...M.definitions.values()].find((x) => x.kind === 'staged' && JSON.stringify(x.spec) === key);
  if (!d) {
    const it = ITEMS[spec.item];
    d = { id: uid('D'), kind: 'staged', staging: true, code: `STG-${spec.item.toUpperCase()}-${(spec.v || 0) + 1}`, name: M.uniqueName(it.label), label: it.label, spec };
    M.definitions.set(d.id, d);
  }
  return d;
}
const moved = (inst) => inst.stg && (Math.hypot(inst.pos[0] - inst.stg.p[0], inst.pos[1] - inst.stg.p[1], inst.pos[2] - inst.stg.p[2]) > 2 || Math.abs((inst.rot || 0) - inst.stg.r) > 0.5);
/** Write a plan into the model (inside an op): removes the previous unmoved staging first. */
export function applyPlan(M, plan, { preset, seed, keepMoved = false } = {}) {
  const prev = M.room.staging;
  for (const inst of [...M.instances.values()]) if (inst.stg && (!keepMoved || !moved(inst))) drop(M, inst.id);
  for (const it of plan.items) {
    const d = defFor(M, it.spec);
    const id = uid('I');
    M.instances.set(id, { id, defId: d.id, name: '', pos: [...it.pos], rot: it.rot, hidden: false, locked: false, open: false, stg: { k: it.key, p: [...it.pos], r: it.rot } });
  }
  const used = new Set([...M.instances.values()].map((i) => i.defId));
  for (const d of stagedDefs(M)) if (!used.has(d.id)) M.definitions.delete(d.id);
  for (const inst of M.instances.values()) if (isStandIn(M.definitions.get(inst.defId))) inst.stgOff = true;
  M.tags[TAG] = true;
  M.room.staging = { preset, seed, keys: plan.items.map((x) => x.key), removed: keepMoved ? prev?.removed || [] : [] };
  M.emit('reset');
}
export function removeAll(M) {
  for (const inst of [...M.instances.values()]) { const d = M.definitions.get(inst.defId); if (inst.stg || d?.staging) drop(M, inst.id); }
  for (const d of stagedDefs(M)) M.definitions.delete(d.id);
  for (const inst of M.instances.values()) delete inst.stgOff;
  delete M.room.staging;
  M.emit('reset');
}
export const stagedCount = (M) => [...M.instances.values()].filter((i) => M.definitions.get(i.defId)?.staging).length;

// =================================================================== app actions (browser)
let CAT = null;
const loadCat = async () => (CAT ||= await import('../core/catalog.js'));
export async function styleKitchen(app, preset = 'livedin', seed = null) {
  const M = app.model, C = await loadCat();
  if (!M.instances.size) { app.toast?.('Create a kitchen first (Kitchen wizard), then style it.'); return null; }
  const sd = seed ?? (Math.floor(Math.random() * 9000) + 1000);
  const plan = planStaging(M, C.buildDef, { preset, seed: sd });
  M.op(`Staging · ${PRESETS[preset].label}`, () => applyPlan(M, plan, { preset, seed: sd }));
  app.toast?.(tx(`${PRESETS[preset].label}: ${plan.items.length} items staged. Shuffle for another arrangement.`, `${PRESETS[preset].sq}: u stilizuan ${plan.items.length} sende. Përziej për një rregullim tjetër.`));
  await afterChange(app);
  return plan;
}
export async function restage(app) {
  const M = app.model, st = M.room.staging, C = await loadCat();
  if (!st) return styleKitchen(app, 'livedin');
  // keep what the user moved; don't bring back what the user deleted
  const live = new Set([...M.instances.values()].filter((i) => i.stg).map((i) => i.stg.k));
  const removed = [...new Set([...(st.removed || []), ...st.keys.filter((k) => !live.has(k))])];
  const keep = [...M.instances.values()].filter((i) => i.stg && moved(i));
  const plan = planStaging(M, C.buildDef, { preset: st.preset, seed: st.seed, skip: [...removed, ...keep.map((i) => i.stg.k)], keep: keep.map((i) => i.id) });
  M.op('Restage', () => { applyPlan(M, plan, { preset: st.preset, seed: st.seed, keepMoved: true }); M.room.staging.removed = removed; M.room.staging.keys = [...plan.items.map((x) => x.key), ...keep.map((i) => i.stg.k)]; });
  app.toast?.(tx(`Restaged: ${plan.items.length} items fitted to the layout${keep.length ? `, ${keep.length} moved by you kept` : ''}.`, `U ristilizua: ${plan.items.length} sende u përshtatën me planin${keep.length ? `, ${keep.length} të lëvizura nga ju u mbajtën` : ''}.`));
  await afterChange(app);
  return plan;
}
export async function unstage(app) {
  const M = app.model;
  if (!stagedCount(M) && !M.room.staging) return app.toast?.('There is no staging to remove.');
  M.op('Remove staging', () => removeAll(M));
  app.toast?.('Staging removed.');
  await afterChange(app);
}
/** While the photoreal render is open, rebuild its scene so the new decor shows up. */
async function afterChange(app) {
  const st = app.studio;
  if (st?.active) { try { await st.applySettings({ rebuildScene: true }); } catch (e) { console.warn('staging: render refresh failed', e); } }
  app.ui?.renderInspector?.();
}

function stagingDialog(app) {
  const M = app.model, st = M.room.staging;
  const n = stagedCount(M);
  const cards = Object.entries(PRESETS).map(([k, p]) => `<button class="layout-card ${st?.preset === k ? 'on' : ''}" data-stg-preset="${k}" style="padding:12px 10px;min-height:96px"><div style="font-size:26px">${p.icon}</div><b>${esc(p.label)}</b><div class="hint" style="font-size:11px;opacity:.75">${esc(p.hint)}</div></button>`).join('');
  const body = app.modal('Style my kitchen', `
    <p class="hint">One click adds life-like decor for photos and renders: it keeps the sink, hob, appliance fronts, door swings and walkways clear, groups pieces in threes against the splashback and never overhangs an edge. It is on the <b>Staging</b> tag and never reaches the cut list, quote or CNC.</p>
    <div class="layouts" style="grid-template-columns:repeat(3,1fr)">${cards}</div>
    <p class="hint" data-stg-status>${n ? tx(`${n} staged items · ${PRESETS[st?.preset]?.label || ''} · seed ${st?.seed ?? '—'}`, `${n} sende të stilizuara · ${PRESETS[st?.preset]?.sq || ''} · fara ${st?.seed ?? '—'}`) : 'No staging yet.'}</p>
    <div class="wiz-foot"><button class="btn danger" data-stg-act="remove" ${n ? '' : 'disabled'}>Remove staging</button><button class="btn" data-stg-act="restage" ${st ? '' : 'disabled'}>Restage</button><button class="btn" data-stg-act="shuffle" ${st ? '' : 'disabled'}>🔀 Shuffle</button><button class="btn primary" data-close>Done</button></div>`, { narrow: true });
  const refresh = () => { if (document.querySelector('#modal:not(.hidden) [data-stg-status]')) stagingDialog(app); };
  body.onclick = async (e) => {
    const p = e.target.closest('[data-stg-preset]'), a = e.target.closest('[data-stg-act]')?.dataset.stgAct;
    if (p) { await styleKitchen(app, p.dataset.stgPreset); refresh(); }
    if (a === 'shuffle') { await styleKitchen(app, M.room.staging?.preset || 'livedin'); refresh(); }
    if (a === 'restage') { await restage(app); refresh(); }
    if (a === 'remove') { await unstage(app); refresh(); }
    if (e.target.closest('[data-close]')) app.closeModal();
  };
}

// =================================================================== registry: commands, inspector, text
register.command('staging', (app) => stagingDialog(app), { menu: 'tools', label: 'Staging ▸ Style my kitchen…', group: 'Presentation' });
register.command('staging-livedin', (app) => styleKitchen(app, 'livedin'));
register.command('staging-shuffle', (app) => styleKitchen(app, app.model.room.staging?.preset || 'livedin'));
register.command('staging-restage', (app) => restage(app));
register.command('staging-remove', (app) => unstage(app));
register.inspector({
  id: 'staging', kinds: ['staged'], title: 'Staging',
  applies: () => true,
  html(spec, h) {
    const it = ITEMS[spec.item];
    if (!it) return '';
    return `<p class="hint">${it.icon} ${esc(it.label)} — part of the staging (tag “Staging”). Move or delete it like any accessory; it is not in the cut list, quote or CNC.</p>
      <div class="fields"><label class="f span"><span>Variant</span><select data-mact="stg-variant">${it.variants.map((v, i) => `<option value="${i}" ${(spec.v || 0) % it.variants.length === i ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label></div>
      <div class="btn-row"><button class="btn" data-stg-run="restage">Restage</button><button class="btn" data-stg-run="shuffle">🔀 Shuffle</button><button class="btn danger" data-stg-run="remove">Remove staging</button></div>`;
  },
  actions: { 'stg-variant': (s, _, v) => { s.v = Number(v) || 0; } },
});

const SQ = {
  'Staging': 'Stilimi', 'Staging ▸ Style my kitchen…': 'Stilimi ▸ Stilizo kuzhinën time…', 'Style my kitchen': 'Stilizo kuzhinën time',
  'Minimal': 'Minimal', 'Lived-in': 'E jetuar', 'Showroom': 'Sallon ekspozite',
  '3–6 well-chosen pieces': '3–6 copë të zgjedhura mirë', 'Cooking and coffee corners, books, fruit, plants': 'Kënd gatimi dhe kafeje, libra, fruta, bimë', 'Tidy, aligned and symmetric': 'I rregullt, i rreshtuar dhe simetrik',
  'Remove staging': 'Hiq stilimin', 'Restage': 'Ristilizo', '🔀 Shuffle': '🔀 Përziej', 'Shuffle': 'Përziej', 'Done': 'Gati', 'No staging yet.': 'Ende pa stilim.', 'Variant': 'Varianti',
  'Stage it': 'Stilizoje', '✨ Stage it': '✨ Stilizoje', 'Add styling': 'Shto stilim', 'None': 'Asnjë', 'Shuffle styling': 'Përziej stilimin',
  'One click adds life-like decor for photos and renders: it keeps the sink, hob, appliance fronts, door swings and walkways clear, groups pieces in threes against the splashback and never overhangs an edge. It is on the': 'Një klik shton dekor si në jetë për foto dhe rendere: lë të lira lavamanin, vatrën, pjesët e para të pajisjeve, hapjen e dyerve dhe kalimet, grupon sendet treshe pranë murit dhe kurrë nuk del nga buza. Është në etiketën',
  'tag and never reaches the cut list, quote or CNC.': 'dhe nuk shkon kurrë në listën e prerjeve, ofertë apo CNC.',
  'Create a kitchen first (Kitchen wizard), then style it.': 'Krijo fillimisht një kuzhinë (Magjistari i kuzhinës), pastaj stilizoje.',
  'There is no staging to remove.': 'Nuk ka stilim për të hequr.', 'Staging removed.': 'Stilimi u hoq.',
  'Add decor before rendering': 'Shto dekor para renderit', 'Staging (decor for the photo)': 'Stilimi (dekor për foton)',
  ...Object.fromEntries(Object.values(ITEMS).map((it) => [it.label, it.sq])),
};
register.sq(SQ);
// =================================================================== viewer: 'sx' prims, render panel button, wizard option
function installViewer(app, THREE) {
  const V = app.viewer;
  if (!V || V._sx) return;
  V._sx = true;
  const base = V.primObject;
  V.primObject = function (p, spec) {
    if (p?.t !== 'sx') return base.call(this, p, spec);
    const geom = this.geo(`sx${p.gk}`, () => {
      const d = sxGeometry(p), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(d.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(d.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(d.u, 2));
      g.setIndex(d.i);
      g.computeBoundingSphere();
      return g;
    });
    let mat = this.material(p.mat, p.darken || 1, p.tex);
    if (p.ds) mat = this.doubleSided(mat);
    const mesh = new THREE.Mesh(geom, mat), holder = new THREE.Group();
    const glass = !!appearance(p.mat).transmission;
    mesh.castShadow = !!this.style.shadows && !glass;
    mesh.receiveShadow = true;
    mesh.userData.prim = p;
    holder.add(mesh);
    holder.position.set(...(p.at || [0, 0, 0]));
    const r = p.rot || [0, 0, 0];
    holder.rotation.set(r[0] * DEG, r[1] * DEG, r[2] * DEG, 'ZYX');
    if (p.s) holder.scale.set(...p.s);
    holder.userData.tag = p.tag;
    return holder;
  };
  const sync = V.syncInstance;
  V.syncInstance = function (id, force) {
    const r = sync.call(this, id, force), inst = this.model.instances.get(id), o = this.objects.get(id);
    if (o && inst?.stgOff) o.visible = !inst.hidden && this.model.tags[TAG] === false;
    return r;
  };
  for (const d of app.model.definitions.values()) if (d.kind === 'staged') { V.templates?.delete?.(d.id); V.rebuildDefinition(d.id); }
  // other listeners may set visibility after the viewer: settle it once they are done
  const settle = () => { for (const inst of app.model.instances.values()) if (inst.stgOff) { const o = V.objects.get(inst.id); if (o) o.visible = !inst.hidden && app.model.tags[TAG] === false; } V.needsRender = true; };
  let queued = false;
  app.model.on((t) => { if (t === 'selection' || queued) return; queued = true; queueMicrotask(() => { queued = false; settle(); }); });
  settle();
  V.needsRender = true;
}

function renderPanelHook(app) {
  // a "Stage it" row at the top of the Render panel (the panel is rebuilt as HTML: add the row after each build)
  const root = document.querySelector('#inspector');
  if (!root) return;
  const put = () => {
    if (!app.studio?.active || root.querySelector('[data-stg-row]')) return;
    const head = root.querySelector('.insp-head');
    if (!head) return;
    const n = stagedCount(app.model), row = document.createElement('div');
    row.className = 'btn-row'; row.dataset.stgRow = '1'; row.style.margin = '6px 0 10px';
    row.title = 'Add decor before rendering';
    row.innerHTML = n ? `<button class="btn" data-stg-run="shuffle">🔀 Shuffle styling</button><button class="btn" data-stg-run="remove">Remove staging</button>` : `<button class="btn gold" data-stg-run="livedin">✨ Stage it</button><button class="btn" data-stg-run="dialog">Staging (decor for the photo)</button>`;
    head.after(row);
  };
  new MutationObserver(put).observe(root, { childList: true });
  put();
}

if (HAS_DOM) REGISTRY.onStart.push((app) => {
  import('three').then((THREE) => {
    installViewer(app, THREE);
  }).catch((e) => console.warn('staging: three.js not available', e));
  renderPanelHook(app);
  document.addEventListener('click', async (e) => {
    const b = e.target.closest?.('[data-stg-run]');
    if (!b) return;
    e.preventDefault();
    const a = b.dataset.stgRun;
    if (a === 'livedin') await styleKitchen(app, 'livedin');
    if (a === 'shuffle') await styleKitchen(app, app.model.room.staging?.preset || 'livedin');
    if (a === 'restage') await restage(app);
    if (a === 'remove') await unstage(app);
    if (a === 'dialog') stagingDialog(app);
    document.querySelector('[data-stg-row]')?.remove();
    if (app.studio?.active) app.ui?.renderInspector?.();
  });
  // start wizard: "Add styling" (o.staging = 0 none, 1 minimal, 2 lived-in, 3 showroom)
  const gen = app.generate?.bind(app);
  if (gen) app.generate = (o) => {
    const r = gen(o);
    const p = [null, 'minimal', 'livedin', 'showroom'][Number(o?.staging) || 0];
    if (p) setTimeout(() => styleKitchen(app, p), 60);
    return r;
  };
  if (app.model.tags[TAG] === undefined) app.model.tags[TAG] = true;
  app.STAGING = { styleKitchen, restage, unstage, planStaging, auditStaging, analyse, PRESETS, ITEMS };
});
export { Stylist as _Stylist, surfaces as _surfaces };
