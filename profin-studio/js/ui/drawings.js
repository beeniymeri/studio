// 2D technical drawings: a dimensioned floor plan, an elevation of every wall that has units and of
// every free-standing run (island / peninsula), wardrobe and radius sheets and exploded views.
// Also the per-unit shop drawings and the bound "Production set" (cover, plan + elevations, unit
// index, shop drawings, cut list, hardware, edge banding, notes). Output is A4-landscape SVG sheets
// (units = paper millimetres) for printing / saving as PDF. Sheet builders: js/modules/drawkit.js,
// js/modules/shop-drawings.js.

import { buildDef } from '../core/catalog.js';
import { wallFrame, projectOnWall } from '../core/room.js';
import { materialName } from '../core/materials.js';
import { BRAND } from '../config.js';
import { collect } from './reports.js';
import { edgeSummary } from '../production/reports.js';
import { PAGE, SCALES, DEG, esc, f1, trunc, pickScale, dim, sheet, primCorners, roleClass, T, rectP, lineP, table, isoShapes, isoPoint, fit, hull } from '../modules/drawkit.js';
import { REGISTRY } from '../core/registry.js';
import { shopSheets, wardrobeSheets, radiusSheets, angleSheets, explodedSheets, isWardrobe, isRadius, typeLabel, applianceName } from '../modules/shop-drawings.js';

const R = Math.round;
const fmt = (n, d = 0) => Number(n).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });

// ---------------------------------------------------------------- geometry helpers
function instanceFrame(inst) {
  const c = Math.cos(inst.rot * DEG), s = Math.sin(inst.rot * DEG);
  return (p) => [inst.pos[0] + p[0] * c - p[1] * s, inst.pos[1] + p[0] * s + p[1] * c, inst.pos[2] + p[2]];
}

/** Flatten an instance (and groups) into { inst-like frame, def } leaves. */
function leaves(model) {
  const lookup = (id) => model.definitions.get(id);
  const out = [];
  const walk = (def, pos, rot, id) => {
    if (!def || def.staging) return; // staging decor is not drawn on production sheets
    if (def.kind === 'group') {
      const c = Math.cos(rot * DEG), s = Math.sin(rot * DEG);
      for (const ch of def.spec.children) walk(lookup(ch.defId), [pos[0] + ch.pos[0] * c - ch.pos[1] * s, pos[1] + ch.pos[0] * s + ch.pos[1] * c, pos[2] + ch.pos[2]], rot + ch.rot, id);
      return;
    }
    out.push({ def, inst: { pos, rot: ((rot % 360) + 360) % 360 }, data: buildDef(def, lookup), id }); // id: the placed instance (groups flattened)
  };
  for (const i of model.instances.values()) if (!i.hidden) walk(lookup(i.defId), i.pos, i.rot, i.id);
  return out;
}
const isFloorUnit = (l) => l.def.kind === 'cabinet' && l.def.spec.type !== 'wall' && !l.def.spec.mountZ;
const isWallUnit = (l) => l.def.kind === 'cabinet' && (l.def.spec.type === 'wall' || l.def.spec.mountZ != null);
const isTall = (s) => ['tall', 'wardrobe', 'wardrobeX'].includes(s.type) || s.h >= 1400;

/**
 * Production units in the same order (positions P1, P2…) as the CNC job and the panel labels:
 * every leaf with parts, groups flattened, hidden ones included. `ids` marks the selected instances.
 */
export function unitsOf(model, ids = null) {
  const lookup = (id) => model.definitions.get(id);
  const want = ids ? new Set(ids) : null, units = [];
  for (const inst of model.instances.values()) {
    const visit = (def) => {
      if (!def) return;
      if (def.kind === 'group') { for (const ch of def.spec?.children || []) visit(lookup(ch.defId)); return; }
      const data = buildDef(def, lookup);
      if (!data?.parts?.length) return;
      units.push({ pos: units.length + 1, def, data, name: def.name || def.code || def.kind, inst, sel: !want || want.has(inst.id) });
    };
    visit(lookup(inst.defId));
  }
  for (const u of units) u.qty = units.filter((x) => x.def.id === u.def.id).length;
  return units;
}

// ---------------------------------------------------------------- plan
/** Plan symbols for kitchen accessories (hob, sink, tap, appliances); null = plain outline. */
function accessorySymbol(l, T3, P) {
  const f = l.def.spec?.family || '', b = l.data.bbox;
  const x0 = b.min[0], x1 = b.max[0], y0 = b.min[1], y1 = b.max[1], w = x1 - x0, d = y1 - y0;
  const Q = (x, y) => P(T3([x, y, 0]));
  const circle = (x, y, r, cls = 'sym') => { const c = Q(x, y), e = Q(x + r, y); return `<circle cx="${f1(c[0])}" cy="${f1(c[1])}" r="${f1(Math.hypot(e[0] - c[0], e[1] - c[1]))}" class="${cls}"/>`; };
  const quad = (a, c, cls = 'sym') => `<polygon points="${[[a[0], a[1]], [c[0], a[1]], [c[0], c[1]], [a[0], c[1]]].map(([x, y]) => Q(x, y).map(f1).join(',')).join(' ')}" class="${cls}"/>`;
  if (f === 'hob') return quad([x0, y0], [x1, y1], 'p') + [[0.28, 0.3], [0.72, 0.3], [0.28, 0.7], [0.72, 0.7]].map(([u, v], i) => circle(x0 + u * w, y0 + v * d, Math.min(w, d) * (i % 3 ? 0.13 : 0.17))).join('');
  if (f.startsWith('sink')) return quad([x0, y0], [x1, y1], 'p') + quad([x0 + w * 0.08, y0 + d * 0.12], [x0 + w * 0.6, y1 - d * 0.12]) + circle(x0 + w * 0.34, y0 + d * 0.5, Math.min(w, d) * 0.06) + [0.68, 0.76, 0.84].map((u) => { const a = Q(x0 + w * u, y0 + d * 0.2), c = Q(x0 + w * u, y1 - d * 0.2); return `<line x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(c[0])}" y2="${f1(c[1])}" class="sym"/>`; }).join('');
  if (f === 'tap') return circle((x0 + x1) / 2, (y0 + y1) / 2, Math.max(w, d) / 2);
  if (['fridge', 'oven', 'micro'].includes(f)) {
    const c = P(T3([(x0 + x1) / 2, (y0 + y1) / 2, 0]));
    return quad([x0, y0], [x1, y1], 'app') + T(c[0], c[1] + 0.8, { fridge: 'Fridge', oven: 'Oven', micro: 'Micro' }[f], 2, 'middle', 'class="mute"');
  }
  return null;
}
/** Swing arcs of the doors of a tall unit (90° open towards the room). */
function planSwings(l, T3, P) {
  let g = '';
  for (const m of l.data.movers || []) {
    if (m.type !== 'door') continue;
    const ps = l.data.prims.filter((p) => p.mover === m.id && /^(Front|GlassFrame|Glass)$/.test(p.role) && p.t === 'box');
    if (!ps.length) continue;
    const x0 = Math.min(...ps.map((p) => p.min[0])), x1 = Math.max(...ps.map((p) => p.min[0] + p.size[0])), yF = Math.min(...ps.map((p) => p.min[1]));
    const hx = Math.abs(m.pivot[0] - x0) < Math.abs(m.pivot[0] - x1) ? x0 : x1, fx = hx === x0 ? x1 : x0, wl = x1 - x0;
    const h = P(T3([hx, yF, 0])), o = P(T3([hx, yF - wl, 0])), c = P(T3([fx, yF, 0]));
    let da = Math.atan2(c[1] - h[1], c[0] - h[0]) - Math.atan2(o[1] - h[1], o[0] - h[0]);
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da <= -Math.PI) da += 2 * Math.PI;
    const r = Math.hypot(o[0] - h[0], o[1] - h[1]);
    g += `<line x1="${f1(h[0])}" y1="${f1(h[1])}" x2="${f1(o[0])}" y2="${f1(o[1])}" class="thin"/><path d="M${f1(o[0])} ${f1(o[1])} A${f1(r)} ${f1(r)} 0 0 ${da > 0 ? 1 : 0} ${f1(c[0])} ${f1(c[1])}" class="sw"/>`;
  }
  return g;
}

// Shaped boards / profile pieces (docs/FREE_DESIGN.md S5): the real outline when that face looks at the viewer.
const loopArea2 = (ps) => Math.abs(ps.reduce((s, a, i) => { const b = ps[(i + 1) % ps.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
const loopsPath = (loops, P, cls) => `<path d="${loops.map((L) => `M${L.map((q) => P(q).map(f1).join(',')).join('L')}Z`).join(' ')}" class="${cls}" fill-rule="evenodd"/>`;
/** Projected face loops (2D) of a prim if they cover most of its projected box, else null. `pr(q3) → [u, v]`. */
function faceLoops(p, pr) {
  if (!p.loops3) return null;
  const loops = p.loops3.map((L) => L.map(pr)), box = hull(primCorners(p).map(pr));
  return loopArea2(loops[0]) > 0.3 * Math.max(loopArea2(box), 1e-6) ? loops : null;
}
function planShape(p, T3, P, cls) {
  const pr = (q) => { const r = T3(q); return [r[0], r[1]]; };
  const loops = faceLoops(p, pr);
  if (loops) return loopsPath(loops, P, cls);
  return `<polygon points="${hull((p.hull3 || primCorners(p)).map(pr)).map((q) => P(q).map(f1).join(',')).join(' ')}" class="${cls}"/>`;
}

function planSheet(model, items) {
  const walls = model.room.walls;
  const pts = [];
  for (const w of walls) { const f = wallFrame(w); pts.push(w.a, w.b, [w.a[0] + f.n[0] * w.t, w.a[1] + f.n[1] * w.t], [w.b[0] + f.n[0] * w.t, w.b[1] + f.n[1] * w.t]); }
  for (const l of items) { const T3 = instanceFrame(l.inst); const b = l.data.bbox; for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) pts.push(T3([x, y, 0])); }
  if (!pts.length) return null;
  const mnx = Math.min(...pts.map((p) => p[0])), mxx = Math.max(...pts.map((p) => p[0])), mny = Math.min(...pts.map((p) => p[1])), mxy = Math.max(...pts.map((p) => p[1]));
  const pad = 1100; // room for dimensions
  const availW = PAGE.w - 2 * PAGE.m - 6, availH = PAGE.h - 2 * PAGE.m - PAGE.title - 6;
  const sc = pickScale(mxx - mnx + 2 * pad, mxy - mny + 2 * pad, availW, availH);
  const ox = PAGE.m + 3 + (availW - (mxx - mnx) / sc) / 2, oy = PAGE.m + 3 + (availH - (mxy - mny) / sc) / 2;
  const P = (p) => [ox + (p[0] - mnx) / sc, oy + (mxy - p[1]) / sc];
  return { title: 'Floor plan', inner: planBody(model, items, P, sc), scale: sc };
}

/**
 * The floor plan's drawing: walls with openings, unit footprints with door swings and symbols, chains of unit widths
 * and the annotation layer. `P` maps model mm to drawing units, `sc` = model mm per drawing unit. With `tag`, units are
 * wrapped in <g data-id>, walls in <g data-wall> and openings in <g data-opening> so a live plan can pick them.
 */
function planBody(model, items, P, sc, { tag: tagged = false } = {}) {
  const walls = model.room.walls;
  const poly = (ps, cls) => `<polygon points="${ps.map((p) => P(p).map(f1).join(',')).join(' ')}" class="${cls}"/>`;
  let g = '';

  // walls with openings
  walls.forEach((w, wi) => {
    if (tagged) g += `<g class="pw" data-wall="${esc(w.id)}">`;
    const f = wallFrame(w);
    const at = (s, o) => [w.a[0] + f.u[0] * s + f.n[0] * o, w.a[1] + f.u[1] * s + f.n[1] * o];
    const ops = model.room.openings.filter((o) => o.wall === w.id).sort((a, b) => a.at - b.at);
    const ext = walls.some((o) => o !== w && Math.hypot(o.a[0] - w.b[0], o.a[1] - w.b[1]) < 1) ? w.t : 0;
    let s = 0;
    for (const o of ops) { g += poly([at(s, 0), at(o.at, 0), at(o.at, w.t), at(s, w.t)], 'wall'); s = o.at + o.w;
      if (tagged) g += `<g class="po" data-opening="${esc(o.id)}">${poly([at(o.at, 0), at(o.at + o.w, 0), at(o.at + o.w, w.t), at(o.at, w.t)], 'hit')}`;
      if (o.type === 'door') {
        const hinge = P(at(o.at, 0)), r = o.w / sc, open = P(at(o.at, -o.w)), end = P(at(o.at + o.w, 0));
        g += `<line x1="${f1(hinge[0])}" y1="${f1(hinge[1])}" x2="${f1(open[0])}" y2="${f1(open[1])}" class="thin"/><path d="M${f1(open[0])} ${f1(open[1])} A${f1(r)} ${f1(r)} 0 0 ${f.angle >= -1 && f.angle < 179 ? 1 : 0} ${f1(end[0])} ${f1(end[1])}" class="sw"/>`;
      } else {
        g += poly([at(o.at, w.t * 0.35), at(o.at + o.w, w.t * 0.35), at(o.at + o.w, w.t * 0.65), at(o.at, w.t * 0.65)], 'open');
      }
      if (tagged) g += '</g>';
    }
    g += poly([at(s, 0), at(f.L + ext, 0), at(f.L + ext, w.t), at(s, w.t)], 'wall');
    // wall letter + overall dimension outside
    const letter = String.fromCharCode(65 + wi);
    const tag = P(at(f.L / 2, w.t + 10 * sc)); // 10 mm outside the wall on paper
    const letterSVG = `<circle cx="${f1(tag[0])}" cy="${f1(tag[1])}" r="2.6" fill="#fff" stroke="#0f6e6a" stroke-width="0.3"/><text x="${f1(tag[0])}" y="${f1(tag[1] + 1.1)}" font-size="3" text-anchor="middle" class="lbl" font-weight="700">${letter}</text>`;
    g += tagged ? `<g class="pl-letter" data-elev="${esc(w.id)}">${letterSVG}</g>` : letterSVG;
    const pa = P(w.a), pb = P(w.b);
    g += dim(pa, pb, -(w.t / sc + 4), `${Math.round(f.L)}`);
    if (tagged) g += '</g>';
  });

  // units: tall/base first, then worktops, then wall units (dashed), then accessories
  const order = (l) => (l.def.kind === 'worktop' ? 2 : isWallUnit(l) ? 3 : l.def.kind === 'cabinet' || l.def.kind === 'panel' ? 1 : 4);
  for (const l of [...items].sort((a, b) => order(a) - order(b))) {
    const before = g.length;
    unit(l);
    if (tagged && l.id) g = `${g.slice(0, before)}<g class="pu" data-id="${esc(l.id)}">${g.slice(before)}</g>`;
  }
  function unit(l) {
    const T3 = instanceFrame(l.inst), b = l.data.bbox;
    const k = order(l);
    if (l.def.kind === 'cabinet') {
      const s = l.def.spec;
      if (s.type === 'cornerL') {
        // L-shaped footprint: draw both bottom boards
        for (const b of l.data.prims.filter((p) => p.role === 'Bottom')) g += poly([[b.min[0], b.min[1]], [b.min[0] + b.size[0], b.min[1]], [b.min[0] + b.size[0], b.min[1] + b.size[1]], [b.min[0], b.min[1] + b.size[1]]].map((p) => T3([p[0], p[1], 0])), 'base');
        return;
      }
      const carc = [[0, 0], [s.w, 0], [s.w, s.d], [0, s.d]].map((p) => T3([p[0], p[1], 0]));
      g += poly(carc, k === 3 ? 'wallu' : 'base');
      if (k !== 3) {
        const fr = [[0, -(s.ft + 2)], [s.w, -(s.ft + 2)], [s.w, -2], [0, -2]].map((p) => T3([p[0], p[1], 0]));
        g += poly(fr, 'top');
        if (isTall(s)) g += planSwings(l, T3, P);
        const c = P(T3([s.w / 2, s.d / 2, 0]));
        g += `<text x="${f1(c[0])}" y="${f1(c[1] + 0.8)}" font-size="${Math.min(2.2, (s.w / sc) / 5)}" text-anchor="middle">${esc(l.def.name)}</text>`;
      }
    } else {
      const sym = l.def.kind === 'accessory' ? accessorySymbol(l, T3, P) : null;
      if (sym) { g += sym; return; }
      const shp = l.data.prims.filter((p) => p.loops3 || p.hull3); // shaped boards and profiles (docs/FREE_DESIGN.md S5)
      if (shp.length) { g += shp.map((p) => planShape(p, T3, P, k === 2 ? 'top' : l.def.kind === 'panel' ? 'base' : 'acc')).join(''); return; }
      const ps = [[b.min[0], b.min[1]], [b.max[0], b.min[1]], [b.max[0], b.max[1]], [b.min[0], b.max[1]]].map((p) => T3([p[0], p[1], 0]));
      g += poly(ps, k === 2 ? 'top' : l.def.kind === 'panel' ? 'base' : 'acc');
    }
  }

  // unit chains along each wall, just in front of the runs
  walls.forEach((w) => {
    const f = wallFrame(w);
    const runs = items.filter((l) => isFloorUnit(l) && facing(l, w)).map((l) => span(l, w)).sort((a, b) => a[0] - b[0]);
    if (!runs.length) return;
    const depth = Math.max(...items.filter((l) => isFloorUnit(l) && facing(l, w)).map((l) => l.def.spec.d + 30));
    const at = (s) => [w.a[0] + f.u[0] * s - f.n[0] * depth, w.a[1] + f.u[1] * s - f.n[1] * depth];
    for (const [s0, s1] of runs) g += dim(P(at(s0)), P(at(s1)), 3.5, `${Math.round(s1 - s0)}`, 1.9);
  });
  // free-standing runs: chain in front + a view marker
  islandWalls(model, items).forEach((w) => {
    const f = wallFrame(w), mine = items.filter((l) => isFloorUnit(l) && facingLoose(l, w));
    if (!mine.length) return;
    const depth = Math.max(...mine.map((l) => l.def.spec.d + 30));
    const at = (s) => [w.a[0] + f.u[0] * s - f.n[0] * depth, w.a[1] + f.u[1] * s - f.n[1] * depth];
    for (const [s0, s1] of mine.map((l) => span(l, w)).sort((a, b) => a[0] - b[0])) g += dim(P(at(s0)), P(at(s1)), 3.5, `${Math.round(s1 - s0)}`, 1.9);
    const tag = P([w.a[0] + f.u[0] * f.L / 2 - f.n[0] * (depth + 9 * sc), w.a[1] + f.u[1] * f.L / 2 - f.n[1] * (depth + 9 * sc)]);
    g += `<circle cx="${f1(tag[0])}" cy="${f1(tag[1])}" r="2.6" fill="#fff" stroke="#0f6e6a" stroke-width="0.3"/><text x="${f1(tag[0])}" y="${f1(tag[1] + 1.1)}" font-size="2.6" text-anchor="middle" class="lbl" font-weight="700">${esc(w.letter)}</text>`;
  });
  g += REGISTRY.sheetAnnotations?.plan?.(model, { P, sc, dim }) || ''; // dimensions drawn in the 3D view (js/modules/annotations.js)
  return g;
}

/**
 * The plan for an on-screen, editable view (js/view/plan.js): drawing units are `sc` model mm, Y up the screen.
 * Returns { inner, bounds: { min: [x, y], max: [x, y] } (model mm), sc, P }.
 */
export function planSVG(model, { sc = 20, tag = true } = {}) {
  const items = leaves(model);
  const P = (p) => [p[0] / sc, -p[1] / sc];
  const pts = [];
  for (const w of model.room.walls) { const f = wallFrame(w); pts.push(w.a, w.b, [w.a[0] + f.n[0] * w.t, w.a[1] + f.n[1] * w.t], [w.b[0] + f.n[0] * w.t, w.b[1] + f.n[1] * w.t]); }
  for (const l of items) { const T3 = instanceFrame(l.inst); const b = l.data.bbox; for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) pts.push(T3([x, y, 0])); }
  const bounds = pts.length ? { min: [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1]))], max: [Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))] } : null;
  return { inner: planBody(model, items, P, sc, { tag }), bounds, sc, P, items };
}


/** Is the unit standing with its back against this wall? */
function facing(l, w) {
  const f = wallFrame(w);
  const r = l.inst.rot * DEG;
  const back = [-Math.sin(r), Math.cos(r)]; // local +Y in world
  if (back[0] * f.n[0] + back[1] * f.n[1] < 0.95) return false;
  const T3 = instanceFrame(l.inst), b = l.data.bbox;
  const mid = T3([(b.min[0] + b.max[0]) / 2, b.max[1], 0]);
  const { off, s } = projectOnWall(w, mid);
  return off > -260 && off < 60 && s > -100 && s < f.L + 100;
}
/** Extent along the wall of a unit's carcass. */
function span(l, w) {
  const T3 = instanceFrame(l.inst), sp = l.def.spec;
  const a = projectOnWall(w, T3([0, sp.d, 0])).s, b = projectOnWall(w, T3([sp.w, sp.d, 0])).s;
  return [Math.min(a, b), Math.max(a, b)];
}
function facingLoose(l, w, maxOff = 260) {
  const f = wallFrame(w);
  const r = l.inst.rot * DEG;
  const back = [-Math.sin(r), Math.cos(r)];
  if (back[0] * f.n[0] + back[1] * f.n[1] < 0.95) return false;
  const T3 = instanceFrame(l.inst), b = l.data.bbox;
  const mid = T3([(b.min[0] + b.max[0]) / 2, b.max[1], 0]);
  const { off, s } = projectOnWall(w, mid);
  return off > -maxOff && off < 60 && s > -100 && s < f.L + 100;
}

/**
 * Islands and peninsulas: floor units whose back is against no wall, grouped into straight runs
 * (same rotation, same back line, gaps < 400 mm). Each run gets a virtual wall along its back.
 */
function islandWalls(model, items) {
  const walls = model.room.walls;
  const free = items.filter((l) => isFloorUnit(l) && !walls.some((w) => facingLoose(l, w)));
  const groups = new Map();
  for (const l of free) {
    const rot = ((Math.round(l.inst.rot) % 360) + 360) % 360, a = rot * DEG, u = [Math.cos(a), Math.sin(a)], n = [-Math.sin(a), Math.cos(a)];
    const T3 = instanceFrame(l.inst), sp = l.def.spec;
    const p0 = T3([0, sp.d, 0]), p1 = T3([sp.w, sp.d, 0]);
    const off = ((p0[0] + p1[0]) / 2) * n[0] + ((p0[1] + p1[1]) / 2) * n[1];
    const s0 = p0[0] * u[0] + p0[1] * u[1], s1 = p1[0] * u[0] + p1[1] * u[1];
    const key = `${rot}|${Math.round(off / 200)}`;
    groups.set(key, [...(groups.get(key) || []), { l, u, n, off, s0: Math.min(s0, s1), s1: Math.max(s0, s1) }]);
  }
  const out = [];
  for (const g of groups.values()) {
    g.sort((a, b) => a.s0 - b.s0);
    let run = [];
    const flush = () => {
      if (!run.length) return;
      const { u, n } = run[0], off = Math.max(...run.map((r) => r.off)), sa = Math.min(...run.map((r) => r.s0)) - 300, sb = Math.max(...run.map((r) => r.s1)) + 300;
      const top = Math.max(...run.map((r) => r.l.inst.pos[2] + r.l.data.bbox.max[2]), 900);
      out.push({ id: null, virtual: true, t: 0, h: R(top + 150), a: [u[0] * sa + n[0] * off, u[1] * sa + n[1] * off], b: [u[0] * sb + n[0] * off, u[1] * sb + n[1] * off] });
      run = [];
    };
    for (const r of g) { if (run.length && r.s0 - Math.max(...run.map((q) => q.s1)) > 400) flush(); run.push(r); }
    flush();
  }
  out.forEach((w, i) => { w.letter = `I${i + 1}`; });
  return out;
}

// ---------------------------------------------------------------- elevations
/** The items an elevation of wall `w` shows, and its height (null when no unit stands there). */
function elevationItems(model, items, w) {
  const mine = items.filter((l) => {
    if (l.def.kind === 'cabinet' || l.def.kind === 'panel' || l.def.kind === 'worktop') return facingLoose(l, w);
    if (l.def.kind === 'accessory') return facingLoose(l, w, 900);
    if (l.def.kind === 'profile') return true; // profile pieces are picked per wall below (hull3)
    return false;
  });
  if (!mine.some((l) => l.def.kind === 'cabinet')) return null;
  const H = w.virtual ? Math.max(w.h, ...mine.filter((l) => l.def.kind !== 'accessory').map((l) => R(l.inst.pos[2] + l.data.bbox.max[2] + 100))) : w.h || model.room.height;
  return { mine, H };
}

function elevationSheet(model, items, w, letter) {
  const f = wallFrame(w);
  const E = elevationItems(model, items, w);
  if (!E) return null;
  const { mine, H } = E;
  const pad = 900;
  const availW = PAGE.w - 2 * PAGE.m - 6, availH = PAGE.h - 2 * PAGE.m - PAGE.title - 6;
  const sc = pickScale(f.L + 2 * pad, H + 2 * pad * 0.8, availW, availH);
  const ox = PAGE.m + 3 + (availW - f.L / sc) / 2, oy = PAGE.m + 3 + (availH - H / sc) / 2;
  const P = (s, z) => [ox + s / sc, oy + (H - z) / sc];
  const g = elevationBody(model, mine, w, f, H, P, sc);
  return { title: w.virtual ? `Elevation · free-standing run ${letter}` : `Elevation · wall ${letter}`, label: w.virtual ? `Elevation ${letter} (island / peninsula)` : `Elevation ${letter}`, inner: g, scale: sc };
}


/** The elevation drawing of wall `w`: P(s, z) maps along-the-wall and height (mm) to drawing units, `sc` = mm per unit. */
function elevationBody(model, mine, w, f, H, P, sc) {
  const rect = (s0, s1, z0, z1, cls) => { const a = P(s0, z1), b = P(s1, z0); return `<rect x="${f1(a[0])}" y="${f1(a[1])}" width="${f1(b[0] - a[0])}" height="${f1(b[1] - a[1])}" class="${cls}"/>`; };
  let g = '';
  // wall outline, floor and ceiling (a free-standing run has only the floor line)
  if (!w.virtual) g += rect(0, f.L, 0, H, 'thin');
  g += `<line x1="${f1(P(-300, 0)[0])}" y1="${f1(P(0, 0)[1])}" x2="${f1(P(f.L + 300, 0)[0])}" y2="${f1(P(0, 0)[1])}" stroke="#111" stroke-width="0.5"/>`;
  for (const o of w.virtual ? [] : model.room.openings.filter((o) => o.wall === w.id)) {
    g += rect(o.at, o.at + o.w, o.sill, o.sill + o.h, o.type === 'door' ? 'p' : 'open');
    if (o.type !== 'door') { const a = P(o.at, o.sill), b = P(o.at + o.w, o.sill + o.h); g += `<line x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(b[0])}" y2="${f1(b[1])}" class="sw"/><line x1="${f1(a[0])}" y1="${f1(b[1])}" x2="${f1(b[0])}" y2="${f1(a[1])}" class="sw"/>`; }
  }
  // projected primitives, far (near the wall) → near
  const prims = [];
  for (const l of mine) {
    const T3 = instanceFrame(l.inst);
    const movers = new Map((l.data.movers || []).map((m) => [m.id, m]));
    for (const p of l.data.prims) {
      if (p.role === 'LED' || p.role === 'Lamp') continue;
      const cs = (p.hull3 || primCorners(p)).map(T3);
      if (!cs.length) continue;
      const pr = cs.map((q) => { const r = projectOnWall(w, q); return [r.s, q[2], -r.off]; });
      if (p.hull3 && Math.min(...pr.map((q) => q[2])) > 1000) continue; // a profile piece along another wall
      const s0 = Math.min(...pr.map((q) => q[0])), s1 = Math.max(...pr.map((q) => q[0])), z0 = Math.min(...pr.map((q) => q[1])), z1 = Math.max(...pr.map((q) => q[1]));
      const near = Math.max(...pr.map((q) => q[2]));
      if (s1 < -1 || s0 > f.L + 1 || s1 - s0 < 0.5 || z1 - z0 < 0.5) continue;
      const m = p.mover && movers.get(p.mover);
      let swing = null;
      if (m?.type === 'door' && p.role === 'Front') {
        const hingeLocal = T3([m.pivot[0], m.pivot[1] || 0, 0]);
        const hs = projectOnWall(w, hingeLocal).s;
        swing = Math.abs(hs - s0) < Math.abs(hs - s1) ? 'left' : 'right';
      } else if (m?.type === 'flap' && p.role === 'Front') swing = 'top';
      const appl = p.role === 'Appliance' && /-DOOR$/.test(p.code || '') ? applianceName(p.label) : null;
      const loops = faceLoops(p, (q) => [projectOnWall(w, T3(q)).s, T3(q)[2]]); // shaped board seen face-on
      prims.push({ s0, s1, z0, z1, near, cls: p.role === 'Panel' ? 'pf' : roleClass(p.role), swing, appl, loops });
    }
    // free-standing appliances and hoods carry a name
    if (l.def.kind === 'accessory' && ['fridge', 'oven', 'micro', 'hood'].includes(l.def.spec?.family)) {
      const b = l.data.bbox, ss = [b.min[0], b.max[0]].flatMap((x) => [b.min[1], b.max[1]].map((y) => projectOnWall(w, T3([x, y, 0])).s));
      prims.push({ s0: Math.min(...ss), s1: Math.max(...ss), z0: l.inst.pos[2] + b.min[2], z1: l.inst.pos[2] + b.max[2], near: 1e6, cls: null, label: { fridge: 'Fridge', oven: 'Oven', micro: 'Microwave', hood: 'Hood' }[l.def.spec.family] });
    }
  }
  prims.sort((a, b) => a.near - b.near);
  for (const q of prims) {
    if (q.label) { const c = P((q.s0 + q.s1) / 2, (q.z0 + q.z1) / 2); g += `<text x="${f1(c[0])}" y="${f1(c[1])}" font-size="2" text-anchor="middle" class="mute">${esc(q.label)}</text>`; continue; }
    g += q.loops ? loopsPath(q.loops, (u) => P(u[0], u[1]), q.cls) : rect(q.s0, q.s1, q.z0, q.z1, q.cls);
    if (q.swing) {
      const tl = P(q.s0, q.z1), br = P(q.s1, q.z0);
      const pts = q.swing === 'left' ? [[br[0], tl[1]], [tl[0], (tl[1] + br[1]) / 2], [br[0], br[1]]]
        : q.swing === 'right' ? [[tl[0], tl[1]], [br[0], (tl[1] + br[1]) / 2], [tl[0], br[1]]]
          : [[tl[0], br[1]], [(tl[0] + br[0]) / 2, tl[1]], [br[0], br[1]]];
      g += `<polyline points="${pts.map((p) => p.map(f1).join(',')).join(' ')}" class="sw"/>`;
    }
    if (q.appl && (q.s1 - q.s0) / sc > 6) {
      const ds = (q.s1 - q.s0) * 0.14, dz = (q.z1 - q.z0) * 0.16;
      g += rect(q.s0 + ds, q.s1 - ds, q.z0 + dz, q.z1 - dz, 'sym');
      const c = P((q.s0 + q.s1) / 2, (q.z0 + q.z1) / 2);
      g += `<text x="${f1(c[0])}" y="${f1(c[1] + 0.6)}" font-size="1.6" text-anchor="middle" class="mute">${esc(q.appl)}</text>`;
    }
  }
  // unit codes
  for (const l of mine.filter((x) => x.def.kind === 'cabinet')) {
    const [s0, s1] = span(l, w);
    const z = l.inst.pos[2] + (l.def.spec.plinth || 0) + l.def.spec.h;
    const c = P((s0 + s1) / 2, z);
    g += `<text x="${f1(c[0])}" y="${f1(c[1] - 1)}" font-size="1.9" text-anchor="middle" class="lbl">${esc(l.def.name)}</text>`;
  }
  // width chains: floor units below, wall units above
  const chain = (list, z, off) => {
    const sp = list.map((l) => span(l, w)).sort((a, b) => a[0] - b[0]);
    for (const [a, b] of sp) g += dim(P(a, z), P(b, z), off, `${Math.round(b - a)}`, 1.9);
  };
  // positive offsets go down / right on paper: floor chains below the floor line, wall chains above the ceiling
  chain(mine.filter(isFloorUnit), 0, 4);
  chain(mine.filter(isWallUnit), H, -4);
  if (w.virtual) {
    const sp = mine.filter((l) => l.def.kind === 'cabinet').map((l) => span(l, w));
    const a = Math.min(...sp.map((q) => q[0])), b = Math.max(...sp.map((q) => q[1]));
    g += dim(P(a, 0), P(b, 0), 11, `${Math.round(b - a)}`);
  } else g += dim(P(0, 0), P(f.L, 0), 11, `${Math.round(f.L)}`);
  // height chain on the right
  const levels = new Set([0, H]);
  for (const l of mine) {
    if (l.def.kind === 'cabinet') { const z0 = l.inst.pos[2]; levels.add(z0); if (l.def.spec.plinth) levels.add(z0 + l.def.spec.plinth); levels.add(z0 + (l.def.spec.plinth || 0) + l.def.spec.h); }
    if (l.def.kind === 'worktop') levels.add(l.inst.pos[2] + l.def.spec.t);
  }
  const lv = [...levels].map((v) => Math.round(v)).sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1] > 15);
  const xr = w.virtual ? Math.max(...mine.filter((l) => l.def.kind === 'cabinet').map((l) => span(l, w)[1])) : f.L;
  for (let i = 1; i < lv.length; i++) g += dim(P(xr, lv[i - 1]), P(xr, lv[i]), 6, `${lv[i] - lv[i - 1]}`, 1.9);
  g += dim(P(xr, 0), P(xr, H), 13, `${Math.round(H)}`);
  g += REGISTRY.sheetAnnotations?.elevation?.(model, { w, L: f.L, proj: (p) => projectOnWall(w, p), P, dim }) || ''; // 3D-view dimensions parallel to this wall
  return g;
}

/**
 * The elevation of one wall for an on-screen, editable view (js/view/plan.js): drawing units are `sc` mm, height up
 * the screen. Returns { inner, bounds: { min: [s, z], max: [s, z] }, sc, H, L, mine } or null when no unit stands there.
 */
export function elevationSVG(model, wallId, { sc = 20 } = {}) {
  const w = model.room.walls.find((x) => x.id === wallId);
  if (!w) return null;
  const items = leaves(model), f = wallFrame(w), E = elevationItems(model, items, w);
  if (!E) return null;
  const P = (s, z) => [s / sc, -z / sc];
  return { inner: elevationBody(model, E.mine, w, f, E.H, P, sc), bounds: { min: [0, 0], max: [f.L, E.H] }, sc, H: E.H, L: f.L, mine: E.mine, wall: w };
}

// ---------------------------------------------------------------- sets
/** Number the sheets and wrap them in the page frame. */
function finish(list, project) {
  return list.map((s, i) => ({ title: s.label || s.title, svg: sheet(s.inner, s.title, s.scale, i + 1, list.length, project) }));
}
function roomSheets(model, items) {
  const out = [];
  const plan = planSheet(model, items);
  if (plan) out.push(plan);
  model.room.walls.forEach((w, i) => { const s = elevationSheet(model, items, w, String.fromCharCode(65 + i)); if (s) out.push(s); });
  for (const w of islandWalls(model, items)) { const s = elevationSheet(model, items, w, w.letter); if (s) out.push(s); }
  return out;
}
const distinct = (units) => [...new Map(units.map((u) => [u.def.id, u])).values()];

/** The drawing set: plan, elevations (walls and free-standing runs), wardrobe and radius sheets, exploded views. */
export function buildDrawings(model, project = 'Kitchen project') {
  const items = leaves(model);
  const list = roomSheets(model, items);
  if (!list.length) return [];
  const units = unitsOf(model).filter((u) => u.def.kind === 'cabinet' && !u.inst.hidden);
  for (const u of units) if (isWardrobe(u.def)) list.push(...wardrobeSheets(u, { project }));
  for (const u of distinct(units)) if (isRadius(u.def)) list.push(...radiusSheets(u, { project }));
  list.push(...explodedSheets(distinct(units)));
  for (const f of REGISTRY.drawingSheets || []) { try { list.push(...(f(model, items) || [])); } catch (e) { console.warn('Drawing sheet failed:', e); } } // e.g. the installer sheet (js/modules/services.js)
  return finish(list, project);
}

/** Shop drawings for the selected units (`ids` = instance ids) or all of them. */
export function buildShopDrawings(model, project = 'Kitchen project', { ids = null } = {}) {
  const list = [];
  for (const u of unitsOf(model, ids)) {
    if (!u.sel || u.def.kind !== 'cabinet') continue;
    list.push(...shopSheets(u, { project }), ...angleSheets(u));
    if (isRadius(u.def)) list.push(...radiusSheets(u, { project }));
    if (isWardrobe(u.def)) list.push(...wardrobeSheets(u, { project }));
  }
  return finish(list, project);
}

// ---------------------------------------------------------------- production set
const head = (title, sub) => T(12, 16, title, 4, 'start', 'font-weight="700"') + (sub ? T(12, 19.8, sub, 2, 'start', 'class="mute"') : '');
function paged(rows, per, make) {
  const out = [];
  for (let i = 0; i < Math.max(1, rows.length); i += per) out.push(make(rows.slice(i, i + per), i, Math.floor(i / per) + 1, Math.max(1, Math.ceil(rows.length / per))));
  return out;
}
function coverSheet(model, project, totals, index, items) {
  const p = model.room.project || {}, c = p.client || {};
  let g = T(20, 34, BRAND.product, 8, 'start', 'font-weight="700"') + T(20, 44, 'Production set', 6, 'start', 'class="lbl" font-weight="600"');
  g += T(20, 54, trunc(project, 60), 3.6, 'start', 'font-weight="600"');
  const info = [['Project no.', p.code], ['Project', p.name], ['Location', p.location], ['Status', p.status], ['Client', [c.name, c.company].filter(Boolean).join(' · ')], ['Phone', c.phone], ['E-mail', c.email], ['Address', c.address], ['Date', new Date().toLocaleDateString('en-GB')]].filter(([, v]) => v);
  info.forEach(([k, v], i) => { g += T(20, 61 + i * 4.2, k, 2.3, 'start', 'class="mute"') + T(46, 61 + i * 4.2, trunc(v, 52), 2.4); });
  const ty = 61 + info.length * 4.2;
  g += table(20, ty, [{ label: 'Totals', w: 60 }, { label: '', w: 40, align: 'r' }], totals, { rowH: 4, size: 2 }).svg;
  // the whole project in 3D (isometric)
  g += rectP(150, 22, 137, 108, 'frame');
  const prims = [], maps = [];
  for (const l of items) { if (l.def.kind === 'opening') continue; const T3 = instanceFrame(l.inst); for (const q of l.data.prims) { prims.push(q); maps.push(T3); } }
  if (prims.length) {
    const iso = isoShapes(prims, { maps });
    const walls = model.room.walls.map((w) => [isoPoint([...w.a, 0]), isoPoint([...w.b, 0])]);
    const b = { ...iso.bounds };
    for (const [a, e] of walls) for (const q of [a, e]) { b.u0 = Math.min(b.u0, q[0]); b.u1 = Math.max(b.u1, q[0]); b.v0 = Math.min(b.v0, q[1]); b.v1 = Math.max(b.v1, q[1]); }
    const { P, sc } = fit(b, 153, 25, 131, 102);
    for (const [a, e] of walls) { const x = P(a), y = P(e); g += lineP(x[0], x[1], y[0], y[1], '', 'stroke="#888" stroke-width="0.35"'); }
    g += iso.svg(P, Math.min(0.1, 25 / sc));
  }
  // sheet index
  g += T(20, 137, 'Contents', 2.6, 'start', 'font-weight="600"');
  const cols = 4, per = 11;
  index.slice(0, cols * per).forEach((t, i) => { const x = 20 + Math.floor(i / per) * 67, y = 141.5 + (i % per) * 2.95; g += T(x, y, i + 1, 1.8, 'end', 'class="mute"') + T(x + 1.5, y, trunc(t, 40), 1.8); });
  if (index.length > cols * per) g += T(287 - 2, 172, `+${index.length - cols * per} more sheets`, 1.8, 'end', 'class="mute"');
  return { title: 'Production set · cover', label: 'Cover', inner: g, scale: '—' };
}

/** One printable document: cover, plan + elevations, wardrobes, unit index, shop drawings, exploded views, cut list, hardware, edge banding, notes. */
export function buildProductionSet(model, project = 'Kitchen project') {
  const items = leaves(model);
  const units = unitsOf(model).filter((u) => u.def.kind === 'cabinet');
  const { parts, hardware } = collect(model);
  const room = roomSheets(model, items);
  const wardrobes = units.filter((u) => isWardrobe(u.def)).flatMap((u) => wardrobeSheets(u, { project }));
  const shop = [], firstSheet = new Map();
  const nIndex = Math.max(1, Math.ceil(units.length / 34));
  let at = 1 + room.length + wardrobes.length + nIndex;
  for (const u of units) {
    firstSheet.set(u.pos, at + shop.length + 1);
    shop.push(...shopSheets(u, { project }), ...angleSheets(u));
    if (isRadius(u.def)) shop.push(...radiusSheets(u, { project }));
  }
  const IC = [{ label: 'Pos', w: 12 }, { label: 'Unit', w: 76 }, { label: 'Type', w: 46 }, { label: 'W', w: 16, align: 'r' }, { label: 'H', w: 16, align: 'r' }, { label: 'D', w: 16, align: 'r' }, { label: 'Carcass', w: 34 }, { label: 'Fronts', w: 34 }, { label: 'Parts', w: 12, align: 'r' }, { label: 'Sheet', w: 15, align: 'r' }];
  const index = paged(units, 34, (rows, i, n, of) => ({ title: `Unit index${of > 1 ? ` ${n}/${of}` : ''}`, scale: '—', inner: head('Unit index', `${units.length} units · positions match the panel labels and the CNC job`) + table(10, 24, IC, rows.map((u) => { const S = u.def.spec; return [`P${u.pos}`, u.name, typeLabel(S), R(S.w), R(S.h), R(S.d), materialName(S.mat?.body), materialName(S.mat?.front), u.data.parts.reduce((a, p) => a + p.qty, 0), firstSheet.get(u.pos)]; }), { rowH: 4.2, size: 1.9 }).svg }));
  const exploded = explodedSheets(distinct(units));
  const CC = [{ label: 'No', w: 9, align: 'r' }, { label: 'Part', w: 52 }, { label: 'Units', w: 40 }, { label: 'L', w: 15, align: 'r' }, { label: 'W', w: 15, align: 'r' }, { label: 'T', w: 10, align: 'r' }, { label: 'Qty', w: 10, align: 'r' }, { label: 'Material', w: 50 }, { label: 'L1', w: 19 }, { label: 'L2', w: 19 }, { label: 'W1', w: 19 }, { label: 'W2', w: 19 }];
  const area = parts.reduce((a, p) => a + (p.L * p.W * p.qty) / 1e6, 0), pcs = parts.reduce((a, p) => a + p.qty, 0);
  const cut = paged(parts, 28, (rows, i, n, of) => ({ title: `Cut list ${n}/${of}`, scale: '—', inner: head(`Cut list ${n}/${of}`, `${parts.length} different parts · ${pcs} pieces · ${fmt(area, 2)} m² of board`) + table(10, 24, CC, rows.map((p, k) => [i + k + 1, p.name, (p.units || []).join(', '), p.L, p.W, p.T, p.qty, materialName(p.mat), ...['L1', 'L2', 'W1', 'W2'].map((e) => (p.edges?.[e] && p.edges[e] !== '-' ? p.edges[e] : '—'))]), { rowH: 5, size: 2 }).svg }));
  const HC = [{ label: 'No', w: 10, align: 'r' }, { label: 'Code', w: 40 }, { label: 'Item', w: 170 }, { label: 'Qty', w: 25, align: 'r' }, { label: 'Unit', w: 32 }];
  const hw = paged(hardware, 35, (rows, i, n, of) => ({ title: `Hardware ${n}/${of}`, scale: '—', inner: head(`Hardware ${n}/${of}`, `${hardware.length} items`) + table(10, 24, HC, rows.map((h, k) => [i + k + 1, h.code, h.name, fmt(h.qty, h.qty % 1 ? 2 : 0), h.unit || 'pcs']), { rowH: 4.1, size: 1.9 }).svg }));
  const ES = edgeSummary(parts), em = ES.reduce((a, e) => a + e.metres, 0);
  const EC = [{ label: 'Band', w: 40 }, { label: 'Colour / decor (matches the board)', w: 120 }, { label: 'Metres', w: 30, align: 'r' }, { label: '+10 %', w: 30, align: 'r' }, { label: 'Parts', w: 57, align: 'r' }];
  const edges = paged(ES, 38, (rows, i, n, of) => ({ title: `Edge banding ${n}/${of}`, scale: '—', inner: head(`Edge banding ${n}/${of}`, `${fmt(em, 1)} m in total · order ${fmt(em * 1.1, 1)} m (+10 %)`) + (rows.length ? table(10, 24, EC, rows.map((e) => [e.band, materialName(e.mat), fmt(e.metres, 2), fmt(e.metres * 1.1, 1), e.parts.length]), { rowH: 3.8, size: 1.9 }).svg : T(12, 30, 'No edge banding in this project.', 2.4)) }));
  const ASSEMBLY = ['Check every part against the cut list and the labels.', 'Bottom and both sides.', 'Top and rails.', 'Dividers, fixed shelves and appliance supports.', 'Back panel.', 'Legs and plinth.', 'Loose shelves (4 supports each).', 'Drawers.', 'Fronts and glass; adjust hinges and runners.', 'Profiles, fillers and end panels.'];
  const lines = [['h', 'Assembly order (each unit)'], ...ASSEMBLY.map((a, i) => ['t', `${i + 1}. ${a}`]), ['t', '']];
  for (const u of units) if (u.data.notes?.length) { lines.push(['h', `P${u.pos} · ${u.name}`]); for (const n of u.data.notes) lines.push(['t', `• ${n}`]); }
  const notes = paged(lines, 44, (rows, i, n, of) => ({ title: `Production notes${of > 1 ? ` ${n}/${of}` : ''}`, scale: '—', inner: head('Production notes', 'Assembly order and the checks of every unit') + rows.map(([k, s], j) => T(12, 27 + j * 3.3, trunc(s, 170), k === 'h' ? 2.2 : 1.95, 'start', k === 'h' ? 'font-weight="700"' : '')).join('') }));
  const body = [...room, ...wardrobes, ...index, ...shop, ...exploded, ...cut, ...hw, ...edges, ...notes];
  const totals = [['Units', units.length], ['Parts (pieces)', pcs], ['Board area', `${fmt(area, 2)} m²`], ['Edge banding', `${fmt(em, 1)} m`], ['Hardware lines', hardware.length], ['Sheets in this set', body.length + 1]];
  const cover = coverSheet(model, project, totals, ['Cover', ...body.map((s) => s.label || s.title)], items);
  return finish([cover, ...body], project);
}
