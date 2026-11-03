// Profiles along a path ("Follow Me", like SketchUp's tool): a 2D section swept along a horizontal path with
// mitred corners. New definition kind 'profile' (contract in docs/FREE_DESIGN.md, Team S, S4).
//   • a library of 12 built-in sections (cornices, light pelmet, plinth, skirting, worktop edge, J/C handle
//     rails, glass bead, quarter round, LED channel) and "draw your own" in the 2D shape editor
//   • paths: clicked on the floor / a plane (pick-tool.js), or made from the top / bottom edges of selected
//     units (cornice, pelmet, plinth). Those keep a reference to the units and are refitted after every change
//     (Refit button as well); the edges against walls and neighbouring units are left out automatically
//   • paintable; cut list rows per piece (mitres, long-point length) and a "Profiles" report in linear metres
// The viewer draws 'sweep' prims through a small wrapper on viewer.primObject (no viewer.js change).

import { register, REGISTRY } from '../core/registry.js';
import { BOARDS, FINISHES, materialName } from '../core/materials.js';
import { tessellate, orient, bboxOf, loopArea, TARGETS, openShapeEditor, rectLoop } from './shape-editor.js';
import { pickPolygon } from './pick-tool.js';

const HAS_DOM = typeof document !== 'undefined';
const r1 = (v) => Math.round(v * 10) / 10;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const app = () => globalThis.app;
const Q = 0.41421356; // bulge of a quarter circle

// =================================================================== library
// Sections in (s, t) mm: s = outwards (to the right of the path), t = up. Loops with bulges (shape-editor format).
// `edge`: which unit edge it follows by default, `ds`/`dz`: default offsets, `mat`: default material ('front' = the units' front).
export const PROFILE_LIBRARY = [
  { id: 'cornice-classic', name: 'Cornice · classic', edge: 'top', mat: 'front',
    loop: [[-25, 0, 0], [3, 0, 0], [3, 8, Q], [23, 28, -Q], [48, 53, 0], [62, 53, 0], [62, 80, 0], [-25, 80, 0]] },
  { id: 'cornice-step', name: 'Cornice · modern step', edge: 'top', mat: 'front',
    loop: [[-25, 0, 0], [10, 0, 0], [10, 25, 0], [25, 25, 0], [25, 50, 0], [40, 50, 0], [40, 70, 0], [-25, 70, 0]] },
  { id: 'cornice-cove', name: 'Cornice · cove', edge: 'top', mat: 'front',
    loop: [[-25, 0, 0], [2, 0, -Q], [52, 50, 0], [58, 50, 0], [58, 62, 0], [-25, 62, 0]] },
  { id: 'pelmet-light', name: 'Light pelmet', edge: 'bottom', mat: 'front',
    loop: [[-80, -16, 0], [-18, -16, 0], [-18, -50, 0], [0, -50, 0], [0, 0, 0], [-80, 0, 0]] },
  { id: 'plinth', name: 'Plinth / kick', edge: 'bottom', mat: 'kick', ds: -50, carcass: true, height: 97,
    make: (h = 97) => [[-16, 0, 0], [0, 0, 0], [0, h, 0], [-16, h, 0]] },
  { id: 'skirting', name: 'Skirting', edge: 'bottom', mat: 'F-WHITE',
    loop: [[0, 0, 0], [15, 0, 0], [15, 72, Q], [7, 80, 0], [0, 80, 0]] },
  { id: 'worktop-edge', name: 'Worktop edge · bullnose', edge: 'top', mat: 'W-OAK',
    loop: [[0, 0, 0], [6, 0, 0.5], [6, 40, 0], [0, 40, 0]] },
  { id: 'handle-j', name: 'Handle rail · J-profile', edge: 'top', mat: 'M-ALU', ds: 0, dz: -45,
    loop: [[0, 0, 0], [2, 0, 0], [2, 43, 0], [16, 43, 0], [16, 33, 0], [18, 33, 0], [18, 45, 0], [0, 45, 0]] },
  { id: 'handle-c', name: 'Handle rail · C-profile', edge: 'top', mat: 'M-ALU', ds: -27, dz: -60,
    loop: [[0, 0, 0], [25, 0, 0], [25, 2, 0], [2, 2, 0], [2, 38, 0], [25, 38, 0], [25, 40, 0], [0, 40, 0]] },
  { id: 'glass-bead', name: 'Glass bead', edge: 'top', mat: 'C-OAK',
    loop: [[0, 0, 0], [10, 0, 0], [10, 4, 0], [4, 10, 0], [0, 10, 0]] },
  { id: 'quarter-round', name: 'Quarter round', edge: 'bottom', mat: 'C-OAK',
    loop: [[0, 0, 0], [18, 0, Q], [0, 18, 0]] },
  { id: 'led-channel', name: 'LED channel', edge: 'bottom', mat: 'M-ALU', ds: -40,
    loop: [[0, 0, 0], [0, -7, 0], [1.5, -7, 0], [1.5, -1.5, 0], [14.5, -1.5, 0], [14.5, -7, 0], [16, -7, 0], [16, 0, 0]] },
];
const LIB = Object.fromEntries(PROFILE_LIBRARY.map((p) => [p.id, p]));
/** Section loop of a spec (custom, library, or plinth height), counter-clockwise. */
export function sectionLoop(spec) {
  if (spec.profile === 'custom' && Array.isArray(spec.custom) && spec.custom.length >= 2) return orient(spec.custom, true);
  const L = LIB[spec.profile] || LIB['cornice-classic'];
  return orient(L.make ? L.make(spec.height || L.height) : L.loop, true);
}
/** Tessellated section, mirrored when flipped. */
export function sectionPoints(spec) {
  let P = tessellate(sectionLoop(spec), 0.08).map((p) => [r1(p[0] * 10) / 10, r1(p[1] * 10) / 10]);
  if (spec.flip) P = P.map(([s, t]) => [-s, t]).reverse();
  return P;
}

// =================================================================== sweep geometry (pure)

const unit2 = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
/** Paths of a spec: [{ pts, closed }] (def-local XY). */
export const pathsOf = (spec) => (Array.isArray(spec.paths) ? spec.paths : spec.path ? [{ pts: spec.path, closed: !!spec.closed }] : []).filter((p) => p.pts?.length >= 2);

/** Build the sweep: one prim per path segment + a cut-list row per piece. */
export function buildProfile(def) {
  const spec = def.spec, sec = sectionPoints(spec), z = Number(spec.z) || 0;
  const label = spec.label || LIB[spec.profile]?.name || (LIB[spec.base] ? `${LIB[spec.base].name} (custom)` : 'Custom profile'), mat = spec.mat || 'F-WHITE';
  const sb = bboxOf(sec), prims = [], parts = [];
  let k = 0;
  for (const path of pathsOf(spec)) {
    const P = dropDup(path.pts), n = P.length, closed = !!path.closed && n >= 3;
    if (n < 2) continue;
    const segs = closed ? n : n - 1;
    const dir = [], right = [];
    for (let i = 0; i < segs; i++) { const a = P[i], b = P[(i + 1) % n], u = unit2([b[0] - a[0], b[1] - a[1]]); dir.push(u); right.push([u[1], -u[0]]); }
    const mitre = P.map((_, j) => {
      const prev = closed ? (j - 1 + segs) % segs : j - 1, next = j < segs ? j : -1;
      if (prev < 0 || (!closed && j === 0)) return { m: right[0], a: 0 };
      if (next < 0 || (!closed && j === n - 1)) return { m: right[segs - 1], a: 0 };
      const r0 = right[prev], r2 = right[next], dot = r0[0] * r2[0] + r0[1] * r2[1], k2 = Math.max(1 + dot, 0.08);
      const turn = Math.atan2(dir[prev][0] * dir[next][1] - dir[prev][1] * dir[next][0], dir[prev][0] * dir[next][0] + dir[prev][1] * dir[next][1]);
      return { m: [(r0[0] + r2[0]) / k2, (r0[1] + r2[1]) / k2], a: Math.abs((turn * 90) / Math.PI) };
    });
    let u0 = 0;
    for (let i = 0; i < segs; i++) {
      const j0 = i, j1 = (i + 1) % n, A = P[j0], B = P[j1], m0 = mitre[j0].m, m1 = mitre[j1].m;
      const ring = (Q0, m) => sec.map(([s, t]) => [r1(Q0[0] + m[0] * s), r1(Q0[1] + m[1] * s), r1(z + t)]);
      const R0 = ring(A, m0), R1 = ring(B, m1), all = [...R0, ...R1];
      const mn = [0, 1, 2].map((q) => Math.min(...all.map((p) => p[q]))), mx = [0, 1, 2].map((q) => Math.max(...all.map((p) => p[q])));
      const segLen = Math.hypot(B[0] - A[0], B[1] - A[1]);
      k++;
      prims.push({ t: 'sweep', code: `PR-${k}`, label, role: 'Profile', tag: 'Cabinets', mat, rings: [R0, R1], sec, dir: dir[i], u0: r1(u0), len: r1(segLen),
        capStart: !closed && i === 0, capEnd: !closed && i === segs - 1, hull3: all, min: mn, size: mn.map((v, q) => Math.max(0.5, mx[q] - v)) });
      // cut length = long point (largest distance any section point travels along this piece)
      const lens = R0.map((p, q) => (R1[q][0] - p[0]) * dir[i][0] + (R1[q][1] - p[1]) * dir[i][1]);
      const Lmax = Math.max(...lens), a0 = r1(mitre[j0].a), a1 = r1(mitre[j1].a);
      parts.push({ code: `PR-${k}`, name: `${label}${a0 || a1 ? ` · mitre ${a0}°/${a1}°` : ''}`, role: 'Profile', L: Math.round(Lmax), W: r1(sb.x1 - sb.x0), T: r1(sb.y1 - sb.y0), qty: 1, mat,
        edges: { L1: '-', L2: '-', W1: '-', W2: '-' }, codes: [`PR-${k}`], linear: true, mitre: [a0, a1], profile: spec.profile, metres: Math.round(Lmax) / 1000 });
      u0 += segLen;
    }
  }
  const all = prims.flatMap((p) => p.hull3);
  const bbox = all.length ? { min: [0, 1, 2].map((q) => Math.min(...all.map((p) => p[q]))), max: [0, 1, 2].map((q) => Math.max(...all.map((p) => p[q]))) } : { min: [0, 0, 0], max: [1, 1, 1] };
  return { prims, movers: [], parts, hardware: [], bbox, metres: parts.reduce((a, p) => a + p.metres, 0) };
}
function dropDup(pts) { const out = []; for (const p of pts) { const q = out.at(-1); if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.5) out.push([p[0], p[1]]); } return out; }

register.defKind('profile', {
  build: (def) => buildProfile(def),
  describe: (def) => { const r = buildProfile(def); return `${r.prims[0]?.label || def.label || 'Profile'} · ${r.metres.toFixed(2)} m`; },
  placement: () => ({ place: 'floor' }),
});

// =================================================================== paths from units

const rad = (d) => (d * Math.PI) / 180;
/** World footprint rectangles of instances (cabinets: carcass + fronts, or carcass only). */
function footprints(M, lookupData, ids, carcass) {
  const out = [];
  for (const id of ids) {
    const inst = M.instances.get(id), def = inst && M.definitions.get(inst.defId);
    if (!def) continue;
    const data = lookupData(def), b = data.bbox, s = def.spec;
    let x0 = b.min[0], x1 = b.max[0], y0 = b.min[1], y1 = b.max[1];
    if (def.kind === 'cabinet' && s.w && s.d && s.type !== 'cornerL') { x0 = 0; x1 = s.w; y1 = s.d; y0 = carcass ? 0 : -((s.ft ?? 18) + 2); }
    const c = Math.cos(rad(inst.rot)), sn = Math.sin(rad(inst.rot)), T = ([x, y]) => [inst.pos[0] + x * c - y * sn, inst.pos[1] + x * sn + y * c];
    out.push({ id, rot: inst.rot, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(T), z0: inst.pos[2] + b.min[2], z1: inst.pos[2] + b.max[2], def });
  }
  return out;
}
const cluster = (vals, tol = 3) => { const s = [...vals].sort((a, b) => a - b), out = []; for (const v of s) if (!out.length || v - out.at(-1) > tol) out.push(v); return out; };
const snapTo = (v, list) => list.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b), list[0]);
/** Boundary loops (counter-clockwise) of a union of rectangles that share one rotation (mod 90°). */
/** Gaps narrower than 2 × gap mm between units are bridged (grow, union, shrink back). */
export function unionLoops(rects, rot = 0, gap = 25) {
  const c = Math.cos(rad(-rot)), s = Math.sin(rad(-rot)), toL = ([x, y]) => [x * c - y * s, x * s + y * c];
  const back = ([x, y]) => [x * Math.cos(rad(rot)) - y * Math.sin(rad(rot)), x * Math.sin(rad(rot)) + y * Math.cos(rad(rot))];
  const boxes = rects.map((r) => { const p = r.map(toL); return [Math.min(...p.map((q) => q[0])) - gap, Math.min(...p.map((q) => q[1])) - gap, Math.max(...p.map((q) => q[0])) + gap, Math.max(...p.map((q) => q[1])) + gap]; });
  const xs = cluster(boxes.flatMap((b) => [b[0], b[2]])), ys = cluster(boxes.flatMap((b) => [b[1], b[3]]));
  const B = boxes.map((b) => [snapTo(b[0], xs), snapTo(b[1], ys), snapTo(b[2], xs), snapTo(b[3], ys)]);
  const nx = xs.length - 1, ny = ys.length - 1, cov = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && B.some((b) => { const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2; return cx > b[0] && cx < b[2] && cy > b[1] && cy < b[3]; });
  const edges = new Map(), key = (p) => `${p[0]},${p[1]}`;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    if (!cov(i, j)) continue;
    const X0 = xs[i], X1 = xs[i + 1], Y0 = ys[j], Y1 = ys[j + 1];
    if (!cov(i, j - 1)) edges.set(key([X0, Y0]), [X1, Y0]);
    if (!cov(i + 1, j)) edges.set(key([X1, Y0]), [X1, Y1]);
    if (!cov(i, j + 1)) edges.set(key([X1, Y1]), [X0, Y1]);
    if (!cov(i - 1, j)) edges.set(key([X0, Y1]), [X0, Y0]);
  }
  const loops = [];
  while (edges.size) {
    const [k0, first] = edges.entries().next().value;
    const start = k0.split(',').map(Number), loop = [start];
    edges.delete(k0);
    let cur = first, guard = 0;
    while (key(cur) !== k0 && guard++ < 10000) { loop.push(cur); const nx2 = edges.get(key(cur)); edges.delete(key(cur)); if (!nx2) break; cur = nx2; }
    // merge collinear points
    const L = loop.filter((p, i) => { const a = loop[(i - 1 + loop.length) % loop.length], b = loop[(i + 1) % loop.length]; return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 1e-6; });
    if (L.length >= 3 && loopArea(L.map((p) => [...p, 0])) > 0) loops.push((gap ? offsetPath(L, -gap, true) : L).map(back));
  }
  return loops;
}
/** Is the edge a → b hidden (against a wall, or against a unit outside the set at this height)? */
function hiddenEdge(M, a, b, z, others) {
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], u = unit2([b[0] - a[0], b[1] - a[1]]), out = [u[1], -u[0]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (const w of M.room?.walls || []) {
    const wu = unit2([w.b[0] - w.a[0], w.b[1] - w.a[1]]), wl = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    if (Math.abs(wu[0] * u[1] - wu[1] * u[0]) > 0.035) continue; // not parallel
    const rx = mid[0] - w.a[0], ry = mid[1] - w.a[1], along = rx * wu[0] + ry * wu[1], off = Math.abs(rx * -wu[1] + ry * wu[0]);
    if (off <= (w.t || 100) / 2 + 35 && along > -L / 2 && along < wl + L / 2) return true;
  }
  const probe = [mid[0] + out[0] * 25, mid[1] + out[1] * 25];
  for (const f of others) if (z >= f.z0 - 5 && z <= f.z1 + 5 && inPoly(probe, f.pts)) return true;
  return false;
}
const inPoly = (p, P) => { let s = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) s = !s; } return s; };
/** World paths along the exposed top / bottom edges of a set of units: { paths: [{ pts, closed }], z, mat }. */
export function pathsFromUnits(M, lookupData, ids, edge = 'top', opts = {}) {
  const lib = LIB[opts.profile] || {}, carcass = !!lib.carcass;
  const F = footprints(M, lookupData, ids, carcass);
  if (!F.length) return null;
  const z = edge === 'top' ? Math.max(...F.map((f) => f.z1)) : Math.min(...F.map((f) => f.z0));
  const set = new Set(ids);
  const others = footprints(M, lookupData, [...M.instances.keys()].filter((id) => !set.has(id) && ['cabinet', 'panel', 'group'].includes(M.definitions.get(M.instances.get(id)?.defId)?.kind)), false);
  const paths = [];
  const groups = new Map();
  for (const f of F) { const k = ((Math.round(f.rot) % 90) + 90) % 90; (groups.get(k) || groups.set(k, []).get(k)).push(f); }
  for (const [rot, fs] of groups) for (const loop of unionLoops(fs.map((f) => f.pts), rot)) {
    const n = loop.length, hid = loop.map((a, i) => hiddenEdge(M, a, loop[(i + 1) % n], edge === 'top' ? z - 5 : z + 5, others));
    if (!hid.some(Boolean)) { paths.push({ pts: loop.map((p) => [r1(p[0]), r1(p[1])]), closed: true }); continue; }
    // open chains of visible edges, starting after a hidden one
    const s0 = hid.findIndex((h, i) => h && !hid[(i + 1) % n]);
    let cur = null;
    for (let k = 1; k <= n; k++) {
      const i = (s0 + k) % n;
      if (hid[i]) { if (cur) { paths.push({ pts: cur, closed: false }); cur = null; } continue; }
      const a = loop[i], b = loop[(i + 1) % n];
      if (!cur) cur = [[r1(a[0]), r1(a[1])]];
      cur.push([r1(b[0]), r1(b[1])]);
    }
    if (cur) paths.push({ pts: cur, closed: false });
  }
  // drop tiny returns (gaps of a few cm between a unit and a wall)
  const plen = (p) => p.pts.reduce((a, q, i) => (i ? a + Math.hypot(q[0] - p.pts[i - 1][0], q[1] - p.pts[i - 1][1]) : 0), 0);
  for (let i = paths.length - 1; i >= 0; i--) if (!paths[i].closed && plen(paths[i]) < 120) paths.splice(i, 1);
  const units = F.map((f) => f.def).filter((d) => d.kind === 'cabinet');
  const front = units[0]?.spec.mat?.front, kick = units[0]?.spec.mat?.kick || front;
  const plinthH = units.length ? Math.min(...units.map((d) => d.spec.plinth || 0)) : 0;
  return { paths, z, front, kick, plinthH };
}

// =================================================================== creating, refitting

let buildDefFn = null; // catalog.buildDef, loaded at start (modules may not import catalog.js statically)
const dataOf = (M) => (def) => buildDefFn(def, (id) => M.definitions.get(id));
/** World → def-local paths for an instance at pos (rot 0). */
const localise = (paths, pos) => paths.map((p) => ({ pts: p.pts.map(([x, y]) => [r1(x - pos[0]), r1(y - pos[1])]), closed: p.closed }));
/** Resolved spec values from the units it follows (or null). */
function fitFollow(M, spec, inst) {
  const f = spec.follow;
  if (!f?.ids?.length || !buildDefFn) return null;
  const ids = f.ids.filter((id) => M.instances.has(id));
  if (!ids.length) return null;
  const r = pathsFromUnits(M, dataOf(M), ids, f.edge || 'top', { profile: spec.profile });
  if (!r || !r.paths.length) return null;
  const lib = LIB[spec.profile] || {}, [ds, dz] = f.offset || [lib.ds || 0, lib.dz || 0];
  const paths = ds ? r.paths.map((p) => ({ ...p, pts: offsetPath(p.pts, ds, p.closed) })) : r.paths;
  return { ids, paths: localise(paths, inst.pos), z: r1(r.z + dz - inst.pos[2]), height: spec.profile === 'plinth' && r.plinthH > 10 && !f.fixedHeight ? r1(r.plinthH - 3) : spec.height };
}
/** Offset an open/closed polyline sideways (right = +), mitred. */
export function offsetPath(pts, d, closed) {
  const n = pts.length, segs = closed ? n : n - 1, R = [];
  for (let i = 0; i < segs; i++) { const a = pts[i], b = pts[(i + 1) % n], u = unit2([b[0] - a[0], b[1] - a[1]]); R.push([u[1], -u[0]]); }
  return pts.map((p, j) => {
    let m;
    if (!closed && j === 0) m = R[0]; else if (!closed && j === n - 1) m = R[segs - 1];
    else { const r0 = R[(j - 1 + segs) % segs], r2 = R[j % segs], k = Math.max(1 + r0[0] * r2[0] + r0[1] * r2[1], 0.08); m = [(r0[0] + r2[0]) / k, (r0[1] + r2[1]) / k]; }
    return [r1(p[0] + m[0] * d), r1(p[1] + m[1] * d)];
  });
}
/** Create a profile from the selected units. */
export function profileFromSelection(A, profile, edgeOverride) {
  const M = A.model, sel = M.selected().filter((i) => ['cabinet', 'panel', 'group'].includes(M.definitions.get(i.defId)?.kind));
  if (!sel.length) return A.toast('Select the units first (Shift+click), then choose the profile.');
  if (!buildDefFn) { import('../core/catalog.js').then((C) => { buildDefFn = C.buildDef; profileFromSelection(A, profile, edgeOverride); }); return; }
  const lib = LIB[profile] || LIB['cornice-classic'], edge = edgeOverride || lib.edge || 'top';
  const r = pathsFromUnits(M, dataOf(M), sel.map((i) => i.id), edge, { profile });
  if (!r?.paths.length) return A.toast('No free edge found along these units (they are boxed in by walls or other units).');
  const mat = lib.mat === 'front' ? r.front || 'F-WHITE' : lib.mat === 'kick' ? r.kick || 'C-WHITE' : lib.mat;
  let instId = null;
  M.op(`Add ${lib.name.toLowerCase()}`, () => {
    const pos = [r1(r.paths[0].pts[0][0]), r1(r.paths[0].pts[0][1]), 0];
    const spec = { profile: lib.id, paths: [], z: 0, mat, follow: { ids: sel.map((i) => i.id), edge, offset: [lib.ds || 0, lib.dz || 0] } };
    const def = M.addDefinition({ kind: 'profile', code: 'PROFILE', name: M.uniqueName(lib.name.replace(/ · .*/, '')), label: lib.name, spec });
    const inst = M.addInstance(def.id, pos, 0);
    const f = fitFollow(M, spec, inst);
    if (f) { spec.paths = f.paths; spec.z = f.z; if (f.height) spec.height = f.height; }
    if (lib.id === 'plinth') for (const i of sel) { const d = M.definitions.get(i.defId); if (d?.kind === 'cabinet' && d.spec.kickboard) M.updateDefinition(d.id, (dd) => { dd.spec.kickboard = false; }); }
    instId = inst.id;
  });
  if (instId) M.select([instId]);
  const m = buildProfile(M.definitions.get(M.instances.get(instId).defId)).metres;
  A.toast(`${lib.name}: ${m.toFixed(2)} m along ${sel.length} unit${sel.length > 1 ? 's' : ''}. It follows them when they move.${lib.id === 'plinth' ? ' The units’ own kickboards were switched off.' : ''}`);
}
/** Create a profile along a path clicked on the floor / a surface. */
export function profileByPicking(A, profile = 'skirting', closed = false) {
  const lib = LIB[profile] || LIB.skirting;
  pickPolygon(A, {
    title: `${lib.name}: click the path`, min: 2, closed: false, plane: 'surface',
    onDone(pts, z, closedOnFirst) {
      const M = A.model;
      let id = null;
      M.op(`Add ${lib.name.toLowerCase()}`, () => {
        const pos = [pts[0][0], pts[0][1], z];
        // the section goes to the room side: away from the nearest wall
        const a = pts[0], b = pts[1], u = unit2([b[0] - a[0], b[1] - a[1]]), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const wallDist = (p) => Math.min(Infinity, ...(M.room?.walls || []).map((w) => { const d = [w.b[0] - w.a[0], w.b[1] - w.a[1]], L2 = d[0] * d[0] + d[1] * d[1] || 1, t = Math.max(0, Math.min(1, ((p[0] - w.a[0]) * d[0] + (p[1] - w.a[1]) * d[1]) / L2)); return Math.hypot(p[0] - w.a[0] - d[0] * t, p[1] - w.a[1] - d[1] * t); }));
        const flip = wallDist([mid[0] + u[1] * 30, mid[1] - u[0] * 30]) < wallDist([mid[0] - u[1] * 30, mid[1] + u[0] * 30]);
        const def = M.addDefinition({ kind: 'profile', code: 'PROFILE', name: M.uniqueName(lib.name.replace(/ · .*/, '')), label: lib.name, spec: { profile: lib.id, paths: [{ pts: pts.map(([x, y]) => [r1(x - pos[0]), r1(y - pos[1])]), closed: closed || closedOnFirst }], z: 0, flip, mat: ['front', 'kick'].includes(lib.mat) ? 'F-WHITE' : lib.mat } });
        id = M.addInstance(def.id, pos, 0).id;
      });
      M.select([id]);
      A.toast(`${lib.name} added. Flip it in the inspector if it sits on the wrong side.`);
    },
  });
}
function refitAll(A, onlyId = null) {
  const M = A.model;
  let n = 0;
  for (const def of M.definitions.values()) {
    if (def.kind !== 'profile' || !def.spec.follow || (onlyId && def.id !== onlyId)) continue;
    const inst = M.instancesOf(def.id)[0];
    if (!inst) continue;
    const f = fitFollow(M, def.spec, inst);
    if (!f) continue;
    const cur = JSON.stringify([def.spec.paths, def.spec.z, def.spec.height, def.spec.follow.ids]), nxt = JSON.stringify([f.paths, f.z, f.height ?? def.spec.height, f.ids]);
    if (cur === nxt) continue;
    // no undo step of its own: the change belongs to the edit that moved the units (undo restores both)
    M.updateDefinition(def.id, (d) => { d.spec.paths = f.paths; d.spec.z = f.z; if (f.height != null) d.spec.height = f.height; d.spec.follow.ids = f.ids; });
    n++;
  }
  return n;
}

// =================================================================== viewer: 'sweep' prims

function installViewer(A, THREE) {
  const V = A.viewer;
  if (!V || V._sweep) return;
  V._sweep = true;
  const orig = V.primObject.bind(V);
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  V.primObject = function (p, spec) {
    if (p.t !== 'sweep') return orig(p, spec);
    const geom = this.geo(`sw${hash(JSON.stringify([p.rings, p.capStart, p.capEnd, p.u0]))}`, () => sweepGeometry(THREE, p));
    const holder = new THREE.Group(), mesh = new THREE.Mesh(geom, this.material(p.mat, p.darken || 1, p.tex));
    mesh.castShadow = !!this.style.shadows; mesh.receiveShadow = true; mesh.userData.prim = p;
    holder.add(mesh);
    if (this.style.edges) {
      const lines = new THREE.LineSegments(this.geo('e' + geom.uuid, () => new THREE.EdgesGeometry(geom, 35)), this.edgeMat());
      lines.userData.edge = true; lines.raycast = () => {};
      holder.add(lines);
    }
    holder.userData.tag = p.tag;
    return holder;
  };
  // existing profiles were built before the wrapper: rebuild them
  for (const d of A.model.definitions.values()) if (d.kind === 'profile') { V.templates?.delete?.(d.id); V.rebuildDefinition(d.id); }
}
/** Mesh of one mitred piece: quads between the two section rings, smooth across gentle bends, caps at open ends. */
export function sweepGeometry(THREE, p) {
  const [R0, R1] = p.rings, sec = p.sec, n = sec.length, dir = p.dir, right = [dir[1], -dir[0]];
  const pos = [], nor = [], uv = [];
  const en = []; // outward normal of section edge k (counter-clockwise section → right-hand normal)
  for (let k = 0; k < n; k++) { const a = sec[k], b = sec[(k + 1) % n], e = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(e[0], e[1]) || 1; en.push([e[1] / l, -e[0] / l]); }
  const vn = (k, e) => { // normal at section vertex k for edge e (k = e or e + 1)
    const other = k === e ? (e - 1 + n) % n : (e + 1) % n, a = en[e], b = en[other];
    const c = a[0] * b[0] + a[1] * b[1];
    const m = c > Math.cos((40 * Math.PI) / 180) ? unit2([a[0] + b[0], a[1] + b[1]]) : a;
    return [right[0] * m[0], right[1] * m[0], m[1]];
  };
  let vAcc = 0;
  const tri = (a, b, c, na, nb, nc, ua, ub, uc, want) => {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    if (cr[0] * want[0] + cr[1] * want[1] + cr[2] * want[2] < 0) { [b, c] = [c, b]; [nb, nc] = [nc, nb]; [ub, uc] = [uc, ub]; }
    pos.push(...a, ...b, ...c); nor.push(...na, ...nb, ...nc); uv.push(...ua, ...ub, ...uc);
  };
  const u0 = p.u0 / 1000, u1 = (p.u0 + p.len) / 1000;
  for (let e = 0; e < n; e++) {
    const k1 = (e + 1) % n, l = Math.hypot(sec[k1][0] - sec[e][0], sec[k1][1] - sec[e][1]);
    const na = vn(e, e), nb = vn(k1, e), want = [right[0] * en[e][0], right[1] * en[e][0], en[e][1]];
    const v0 = vAcc / 1000, v1 = (vAcc + l) / 1000;
    tri(R0[e], R1[e], R1[k1], na, na, nb, [u0, v0], [u1, v0], [u1, v1], want);
    tri(R0[e], R1[k1], R0[k1], na, nb, nb, [u0, v0], [u1, v1], [u0, v1], want);
    vAcc += l;
  }
  const caps = [];
  if (p.capStart) caps.push([R0, [-dir[0], -dir[1], 0]]);
  if (p.capEnd) caps.push([R1, [dir[0], dir[1], 0]]);
  if (caps.length) {
    const idx = THREE.ShapeUtils.triangulateShape(sec.map(([s, t]) => new THREE.Vector2(s, t)), []);
    for (const [R, nn] of caps) for (const [a, b, c] of idx) tri(R[a], R[b], R[c], nn, nn, nn, [sec[a][0] / 1000, sec[a][1] / 1000], [sec[b][0] / 1000, sec[b][1] / 1000], [sec[c][0] / 1000, sec[c][1] / 1000], nn);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

// =================================================================== 2D editor target: custom section

TARGETS.profile = {
  title: (d) => `Profile section · ${d.label || d.name}`,
  loops(d) { const L = sectionLoop(d.spec), P = tessellate(L, 0.2), b = bboxOf(P); return { outline: L, holes: [], U: b.x1, V: b.y1 }; },
  edit(d, label, fn) {
    let err = [];
    app().editDef(d.id, label, (s) => {
      const tmp = { outline: sectionLoop(s).map((v) => [...v]) };
      err = fn(tmp) || [];
      if (!err.length && tmp.outline?.length >= 2) { if (s.profile !== 'custom') s.base = s.profile; s.custom = tmp.outline.map((v) => [r1(v[0] * 10) / 10, r1(v[1] * 10) / 10, Math.round((v[2] || 0) * 1e4) / 1e4]); s.profile = 'custom'; if (s.label === LIB[s.base]?.name) s.label = 'Custom profile'; }
    });
    return err;
  },
  holes: false,
  axisLabel: () => ['s (outwards from the path)', 't (up)'],
  reset(d) { app().editDef(d.id, 'Library section', (s) => { s.profile = s.base || 'cornice-classic'; delete s.custom; }); },
  foot(d) {
    const s = d.spec, b = bboxOf(sectionPoints(s));
    return `<div class="sx-foot"><span>Section ${r1(b.x1 - b.x0)} × ${r1(b.y1 - b.y0)} mm · the path runs through 0,0</span><span class="btn-row"><button class="btn" data-sxa="undo">↶ Undo</button><button class="btn" data-sxa="redo">↷ Redo</button>${s.profile === 'custom' ? '<button class="btn danger" data-sxa="reset">Back to the library section</button>' : ''}</span></div>`;
  },
};

// =================================================================== UI: commands, inspector, report, paint

const selProfile = () => { const A = app(), i = A?.model?.selected?.()[0], d = i && A.model.definitions.get(i.defId); return d?.kind === 'profile' ? d : null; };
const MAT_OPTS = () => [...BOARDS.filter((b) => ['Fronts', 'Carcass', 'Worktops'].includes(b.group)).map((b) => [b.code, `${b.name} (${b.group})`]), ...Object.entries(FINISHES).filter(([, f]) => f.group === 'Metals').map(([k, f]) => [k, `${f.name} (metal)`])];

register.command('profile-cornice', (A) => profileFromSelection(A, 'cornice-classic'), { menu: 'tools', label: 'Cornice along selected units' });
register.command('profile-pelmet', (A) => profileFromSelection(A, 'pelmet-light'), { menu: 'tools', label: 'Light pelmet under selected units' });
register.command('profile-plinth', (A) => profileFromSelection(A, 'plinth'), { menu: 'tools', label: 'Plinth along selected units' });
register.command('profile-pick', (A) => profileByPicking(A, 'skirting'), { menu: 'tools', label: 'Profile along a path (Follow Me)…' });
register.command('profile-edit', (A) => { const d = selProfile(); if (!d) return A.toast('Select a profile first.'); openShapeEditor(A, d, 'profile'); });
register.command('profile-new', (A) => {
  const opt = PROFILE_LIBRARY.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
  const body = A.modal('Profile along a path', `<div class="fields one"><label class="f"><span>Profile</span><select id="pf-kind">${opt}</select></label></div>
    <p class="hint">Along selected units: the free top or bottom edges (walls and neighbours are left out), and it follows the units when they move. Or click a path on the floor or any surface.</p>
    <div class="btn-row"><button class="btn primary" data-pf="units">Along the selected units</button><button class="btn" data-pf="pick">Click a path…</button></div>`, { narrow: true });
  body.onclick = (e) => {
    const b = e.target.closest('[data-pf]'); if (!b) return;
    const k = body.querySelector('#pf-kind').value;
    A.closeModal();
    if (b.dataset.pf === 'units') profileFromSelection(A, k); else profileByPicking(A, k);
  };
}, { menu: 'tools', label: 'Profiles & mouldings…' });

register.inspector({
  id: 'profile', title: 'Profile', kinds: ['profile'], applies: () => true,
  html(s, h) {
    const r = buildProfile({ spec: s }), f = s.follow;
    const libOpts = [...PROFILE_LIBRARY.map((p) => [p.id, p.name]), ...(s.profile === 'custom' ? [['custom', 'Custom section']] : [])];
    const sb = bboxOf(sectionPoints(s));
    return `<div class="fields">${h.sel('data-mact="profSet"', 'Section', s.profile, libOpts, 'span')}
      ${h.sel(h.S('mat'), 'Material', s.mat, MAT_OPTS(), 'span')}
      ${s.profile === 'plinth' ? h.num(h.S('height'), 'Plinth height', s.height ?? 97) : ''}
      ${f ? `${h.num('data-mact="profOff" data-marg="0"', 'Offset out (mm)', f.offset?.[0] ?? 0)}${h.num('data-mact="profOff" data-marg="1"', 'Offset up (mm)', f.offset?.[1] ?? 0)}` : h.num(h.S('z'), 'Height (mm)', s.z || 0)}
      ${h.chk(h.S('flip'), 'Flip to the other side', s.flip)}</div>
      <p class="hint">${r.metres.toFixed(2)} m · ${r.parts.length} piece${r.parts.length === 1 ? '' : 's'} · section ${r1(sb.x1 - sb.x0)} × ${r1(sb.y1 - sb.y0)} mm${f ? ` · follows ${f.ids.length} unit${f.ids.length === 1 ? '' : 's'} (${f.edge === 'bottom' ? 'bottom' : 'top'} edge)` : ''}</p>
      <div class="btn-row"><button class="btn" data-act="profile-edit">Draw your own section…</button>${f ? '<button class="btn" data-mact="profRefit">Refit</button><button class="btn" data-mact="profUnfollow">Stop following</button>' : ''}</div>`;
  },
  actions: {
    profSet(s, _a, v) { if (v === 'custom') return; s.profile = v; delete s.custom; s.label = LIB[v]?.name || s.label; if (v === 'plinth') s.height ||= 97; },
    profOff(s, i, v) { s.follow.offset ||= [0, 0]; s.follow.offset[Number(i)] = Number(v) || 0; refitSpec(s); },
    profRefit(s) { refitSpec(s); },
    profUnfollow(s) { delete s.follow; },
  },
});
/** Refit one spec in place (inside an undo step). */
function refitSpec(s) {
  const A = app(), M = A.model, def = [...M.definitions.values()].find((d) => d.spec === s), inst = def && M.instancesOf(def.id)[0];
  if (!inst) return;
  const f = fitFollow(M, s, inst);
  if (!f) return A.toast('The units it followed are gone.');
  s.paths = f.paths; s.z = f.z; if (f.height != null) s.height = f.height; s.follow.ids = f.ids;
}

register.reportTab({
  id: 'mouldings', label: 'Mouldings',
  html(model) {
    const rows = new Map();
    const walk = (def, mult) => {
      if (!def) return;
      if (def.kind === 'group') { for (const c of def.spec.children) walk(model.definitions.get(c.defId), mult); return; }
      if (def.kind !== 'profile') return;
      const r = buildProfile(def), k = `${def.spec.label || def.spec.profile}|${def.spec.mat}`;
      const e = rows.get(k) || rows.set(k, { name: r.prims[0]?.label || def.label || 'Profile', mat: def.spec.mat, m: 0, pcs: 0, mitres: 0 }).get(k);
      e.m += r.metres * mult; e.pcs += r.parts.length * mult; e.mitres += r.parts.reduce((a, p) => a + p.mitre.filter((x) => x > 0).length, 0) * mult;
    };
    for (const inst of model.instances.values()) walk(model.definitions.get(inst.defId), 1);
    if (!rows.size) return '<p class="empty">No profiles yet. Tools ▸ Profiles & mouldings…</p>';
    const list = [...rows.values()];
    return `<table class="grid"><thead><tr><th>Profile</th><th>Material</th><th class="num">Pieces</th><th class="num">Mitre cuts</th><th class="num">Metres</th><th class="num">+10 %</th></tr></thead><tbody>
      ${list.map((e) => `<tr><td>${esc(e.name)}</td><td>${esc(materialName(e.mat))}</td><td class="num">${e.pcs}</td><td class="num">${e.mitres}</td><td class="num">${e.m.toFixed(2)}</td><td class="num">${(e.m * 1.1).toFixed(2)}</td></tr>`).join('')}
      <tr class="total"><td colspan="4">Total</td><td class="num">${list.reduce((a, e) => a + e.m, 0).toFixed(2)}</td><td class="num">${(list.reduce((a, e) => a + e.m, 0) * 1.1).toFixed(2)}</td></tr></tbody></table>
      <p class="hint">Cut lengths per piece (long point, with mitres) are in the cut list.</p>`;
  },
});

REGISTRY.onStart.push((A) => {
  import('../core/catalog.js').then((C) => { buildDefFn = C.buildDef; refitAll(A); }).catch((e) => console.error('profiles: catalog', e));
  import('three').then((T) => installViewer(A, T)).catch((e) => console.error('profiles: three', e));
  // follow the units: refit after every change (no extra undo step)
  A.model.on((type, data) => { if (type === 'op' && buildDefFn && !/^Add (cornice|light pelmet|plinth)/i.test(data?.name || '')) refitAll(A); });
  // paint: profiles take boards and metal finishes
  const paint = A.paint.bind(A);
  A.paint = function (o) {
    const inst = o?.id && this.model.instances.get(o.id), def = inst && this.model.definitions.get(inst.defId);
    if (def?.kind !== 'profile') return paint(o);
    if (!o.key) return this.toast('Pick a material in the Materials tab first.');
    this.editDef(def.id, 'Paint', (s) => { s.mat = o.key; });
  };
});

register.sq({
  'Cornice · classic': 'Korniza · klasike', 'Cornice · modern step': 'Korniza · me shkallë', 'Cornice · cove': 'Korniza · e lugët', 'Light pelmet': 'Shirit ndriçimi (pelmet)',
  'Plinth / kick': 'Bazament / plint', Skirting: 'Plint muri', 'Worktop edge · bullnose': 'Buzë e pllakës · e rrumbullakët', 'Handle rail · J-profile': 'Profil dorezë · J',
  'Handle rail · C-profile': 'Profil dorezë · C', 'Glass bead': 'Listelë xhami', 'Quarter round': 'Çerek rrethi', 'LED channel': 'Kanal LED', 'Custom section': 'Prerje e vetë',
  Profile: 'Profili', Section: 'Prerja', Material: 'Materiali', 'Plinth height': 'Lartësia e bazamentit', 'Offset out (mm)': 'Zhvendosja jashtë (mm)', 'Offset up (mm)': 'Zhvendosja lart (mm)',
  'Height (mm)': 'Lartësia (mm)', 'Flip to the other side': 'Ktheje në anën tjetër', 'Draw your own section…': 'Vizato prerjen tënde…', Refit: 'Ripërshtat', 'Stop following': 'Mos ndiq më',
  'Cornice along selected units': 'Kornizë përgjatë elementeve të zgjedhura', 'Light pelmet under selected units': 'Shirit ndriçimi nën elementet e zgjedhura',
  'Plinth along selected units': 'Bazament përgjatë elementeve të zgjedhura', 'Profile along a path (Follow Me)…': 'Profil përgjatë një rruge (Ndiq mua)…', 'Profiles & mouldings…': 'Profile & korniza…',
  'Profile along a path': 'Profil përgjatë një rruge', 'Along the selected units': 'Përgjatë elementeve të zgjedhura', 'Click a path…': 'Kliko një rrugë…', Mouldings: 'Kornizat & profilet',
  'Select the units first (Shift+click), then choose the profile.': 'Zgjidh fillimisht elementet (Shift+klik), pastaj zgjidh profilin.',
  'No free edge found along these units (they are boxed in by walls or other units).': 'Nuk u gjet asnjë brinjë e lirë përgjatë këtyre elementeve (janë të rrethuara nga mure ose elemente të tjera).',
  'Select a profile first.': 'Zgjidh fillimisht një profil.', 'The units it followed are gone.': 'Elementet që ndiqte nuk janë më.',
  'Cut lengths per piece (long point, with mitres) are in the cut list.': 'Gjatësitë e prerjes për copë (pika e gjatë, me kënde) janë në listën e prerjes.',
  'Back to the library section': 'Kthehu te prerja e bibliotekës', 'No profiles yet. Tools ▸ Profiles & mouldings…': 'Ende pa profile. Mjetet ▸ Profile & korniza…',
  'Along selected units: the free top or bottom edges (walls and neighbours are left out), and it follows the units when they move. Or click a path on the floor or any surface.': 'Përgjatë elementeve të zgjedhura: brinjët e lira sipër ose poshtë (muret dhe fqinjët lihen jashtë), dhe i ndjek elementet kur lëvizin. Ose kliko një rrugë në dysheme ose në çdo sipërfaqe.',
  Pieces: 'Copë', 'Mitre cuts': 'Prerje këndore', Metres: 'Metra', Total: 'Gjithsej',
});

void rectLoop; void HAS_DOM;
