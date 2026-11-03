// Worktop PRO: L/U worktops with mitre or butt joints at the corners, sink and hob cut-outs cut
// automatically under sinks and hobs that sit on a worktop, front edge profiles, upstands and full
// splashbacks, back notches — all as boxes around the openings (no CSG) — and a worktop report.
//
// Extra fields on a 'worktop' definition's spec (all optional, older worktops still build the same):
//   edge, edgeR · back, backT, backMat · autoCut · cutouts[{kind,x,y,w,d,r,auto,src}] (x from the
//   left end, y from the front edge) · notches[{x,w,d}] (from the back edge) · joints{left,right}
//   = {type:'mitre'|'butt', role:'host'|'guest', other: depth of the other leg}.

import { register, REGISTRY } from '../core/registry.js';
import { WORKTOP_EXT } from '../core/accessories.js';
import { board, boardsIn, materialName } from '../core/materials.js';
import { pickPolygon } from './pick-tool.js';
import { isSimple, polyArea, pointInPoly } from './floor-pattern.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n, d = 0) => Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
const DEG = Math.PI / 180;
const r1 = (v) => Math.round(v * 10) / 10;

export const EDGE_PROFILES = { square: 'Square (polished)', pencil: 'Pencil round R3', round: 'Rounded top edge', halfbull: 'Half bullnose', bullnose: 'Full bullnose', bevel: 'Bevel 45°' };
export const CUT_KINDS = { sink: 'Sink cut-out', hob: 'Hob cut-out', rect: 'Cut-out' };
const SINKS = new Set(['sink60', 'sink80']);
const AUTO = { sink: { margin: 20, r: 10 }, hob: { margin: 15, r: 3 } };
/** Board types with their usual thickness (and a matching PROFIN worktop where there is one). */
export const WT_PRESETS = {
  compact: { label: 'Compact laminate · 12 mm', t: 12, d: 600 },
  quartz: { label: 'Quartz · 20 mm', t: 20, d: 600, mat: 'W-QUARTZ' },
  granite: { label: 'Granite · 30 mm', t: 30, d: 600, mat: 'W-GRANITE' },
  board40: { label: 'Wood board · 40 mm', t: 40, d: 600, mat: 'W-OAK' },
  custom: { label: 'Custom · 38 mm', t: 38, d: 600 },
};
/** Limits for worktop sizes (mm): depth, thickness, edge radius. */
export const WT_LIMITS = { d: [50, 2000], t: [2, 150], r: [0, 75] };
const clampTo = (v, [a, b], def) => Math.max(a, Math.min(b, Number(v) || def));
/** Rounded rectangle as a polygon (corner arcs of `seg` steps). */
export function roundRect(x, y, w, d, r, seg = 8) {
  const R = Math.max(0, Math.min(r || 0, w / 2, d / 2));
  if (R < 0.5) return [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
  const out = [], cs = [[x + w - R, y + R, -90], [x + w - R, y + d - R, 0], [x + R, y + d - R, 90], [x + R, y + R, 180]];
  for (const [cx, cy, a0] of cs) for (let i = 0; i <= seg; i++) { const a = ((a0 + (90 * i) / seg) * Math.PI) / 180; out.push([Math.round((cx + R * Math.cos(a)) * 10) / 10, Math.round((cy + R * Math.sin(a)) * 10) / 10]); }
  return out;
}
/** A free slab (4-point worktop): outline scaled to w × d, cut-outs as holes, extruded upward. */
function buildFreeSlab(spec, { bounds }) {
  const w = Math.max(10, spec.w), d = clampTo(spec.d, WT_LIMITS.d, 600), t = clampTo(spec.t, WT_LIMITS.t, 30), mat = spec.mat || 'W-QUARTZ';
  const ox = spec.outline, bx = [Math.min(...ox.map((p) => p[0])), Math.max(...ox.map((p) => p[0]))], by = [Math.min(...ox.map((p) => p[1])), Math.max(...ox.map((p) => p[1]))];
  const sx = w / (bx[1] - bx[0] || 1), sy = d / (by[1] - by[0] || 1), pts = ox.map(([x, y]) => [r1((x - bx[0]) * sx), r1((y - by[0]) * sy)]);
  const cuts = (spec.cutouts || []).filter((c) => [[c.x, c.y], [c.x + c.w, c.y], [c.x + c.w, c.y + c.d], [c.x, c.y + c.d]].every((p) => pointInPoly(p, pts)));
  const holes = cuts.map((c) => roundRect(c.x, c.y, c.w, c.d, c.r));
  const prims = [{ t: 'prism', axis: 'z', code: 'WORKTOP', label: 'Worktop', role: 'Worktop', tag: 'Worktop', pts, holes: holes.length ? holes : undefined, z: 0, depth: t, uv: [0.001, 0.001], mat, min: [0, 0, 0], size: [w, d, t] }];
  const per = pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
  const hardware = [], nk = (k) => cuts.filter((c) => c.kind === k).length;
  if (nk('sink')) hardware.push({ code: 'WTC-1', name: 'Sink cut-out (with polished edges)', qty: nk('sink'), unit: 'pcs' });
  if (nk('hob')) hardware.push({ code: 'WTC-2', name: 'Hob cut-out', qty: nk('hob'), unit: 'pcs' });
  if (nk('rect')) hardware.push({ code: 'WTC-3', name: 'Other cut-out', qty: nk('rect'), unit: 'pcs' });
  hardware.push({ code: 'WTC-6', name: 'Free-shape outline cutting', qty: r1(per / 1000), unit: 'm' });
  const parts = [{ code: 'WORKTOP', name: `Worktop · free shape, ${pts.length} corners${cuts.length ? ` · ${cuts.length} cut-out${cuts.length > 1 ? 's' : ''}` : ''}`, role: 'Worktop', L: Math.round(w), W: Math.round(d), T: t, qty: 1, mat, edges: { L1: 'Polished', L2: '-', W1: '-', W2: '-' }, codes: ['WORKTOP'] }];
  const notes = [`Free slab ${Math.round(w)} × ${Math.round(d)} × ${t} mm, ${pts.length} corners, perimeter ${Math.round(per)} mm, area ${(Math.abs(polyArea(pts)) / 1e6).toFixed(3)} m².`, ...cuts.map((c) => `${CUT_KINDS[c.kind] || 'Cut-out'} ${Math.round(c.w)}×${Math.round(c.d)}${c.r ? ` R${c.r}` : ''} at ${Math.round(c.x)} / ${Math.round(c.y)}${c.auto ? ' (auto)' : ''}.`)];
  return { prims, movers: [], parts, hardware, bbox: bounds([{ t: 'box', min: [0, 0, 0], size: [w, d, t] }]), notes, profile: 'Free shape', cutouts: cuts, notches: [], outline: pts };
}

function rectMinus(r, holes) {
  const hs = holes.map((h) => [Math.max(r[0], h[0]), Math.max(r[1], h[1]), Math.min(r[2], h[2]), Math.min(r[3], h[3])]).filter((h) => h[2] - h[0] > 0.5 && h[3] - h[1] > 0.5);
  if (!hs.length) return [r];
  const xs = [...new Set([r[0], r[2], ...hs.flatMap((h) => [h[0], h[2]])])].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1], m = (a + b) / 2;
    let iv = [[r[1], r[3]]];
    for (const h of hs) if (h[0] < m && h[2] > m) iv = iv.flatMap(([p, q]) => (h[3] <= p || h[1] >= q ? [[p, q]] : [[p, h[1]], [h[3], q]].filter(([x, y]) => y - x > 0.5)));
    for (const [p, q] of iv) out.push([a, p, b, q]);
  }
  return out;
}
const minusX = (x0, x1, notches) => notches.reduce((iv, n) => iv.flatMap(([a, b]) => (n.x + n.w <= a || n.x >= b ? [[a, b]] : [[a, n.x], [n.x + n.w, b]].filter(([p, q]) => q - p > 1))), [[x0, x1]]);

/** Profile band at the front edge: { depth, prims, label }. */
function edgeProfile(spec, w, t) {
  const kind = EDGE_PROFILES[spec.edge] ? spec.edge : 'square', mat = spec.mat;
  const P = (o) => ({ tag: 'Worktop', role: 'Worktop', label: 'Worktop edge', mat, ...o });
  if (kind === 'square') return { depth: 0, prims: [], label: EDGE_PROFILES.square };
  if (kind === 'bevel') {
    const c = Math.max(1, Math.min(spec.edgeR || 5, t / 2)), s = c * Math.SQRT2;
    return { depth: c, label: `Bevel ${c} mm`, prims: [P({ t: 'box', code: 'EDGE-LOW', min: [0, 0, 0], size: [w, c, t - c] }), P({ t: 'box', code: 'EDGE-BEV', pos: [0, c, t - c], rotX: 45, min: [0, -s / 2, -s / 2], size: [w, s, s] })] };
  }
  if (kind === 'bullnose') { const R = t / 2; return { depth: R, label: `Full bullnose R${r1(R)}`, prims: [P({ t: 'cyl', code: 'EDGE-NOSE', c: [0, R, R], r: R, len: w, axis: 'x', segments: 24 })] }; }
  const R = Math.max(1, Math.min(kind === 'pencil' ? 3 : kind === 'halfbull' ? t / 2 : spec.edgeR || 10, t - 1));
  return { depth: R, label: kind === 'pencil' ? 'Pencil round R3' : `${kind === 'halfbull' ? 'Half bullnose' : 'Rounded top edge'} R${r1(R)}`, prims: [P({ t: 'box', code: 'EDGE-LOW', min: [0, 0, 0], size: [w, R, t - R] }), P({ t: 'cyl', code: 'EDGE-RND', c: [0, R, t - R], r: R, len: w, axis: 'x', segments: 20 })] };
}

/** Worktop geometry, cut list and machining list. */
export function buildWorktopPro(spec, kit) {
  const { bounds } = kit;
  if (spec.outline?.length > 2) return buildFreeSlab(spec, kit);
  const w = Math.max(10, spec.w), d = clampTo(spec.d, WT_LIMITS.d, 600), t = clampTo(spec.t, WT_LIMITS.t, 30), mat = spec.mat || 'W-QUARTZ', splash = spec.splash || 0, splashT = spec.splashT || 12;
  const prims = [], hardware = [], notes = [];
  const prof = edgeProfile({ ...spec, mat, edgeR: spec.edgeR == null ? spec.edgeR : clampTo(spec.edgeR, WT_LIMITS.r, 10) }, w, t);
  const notches = (spec.notches || []).map((n) => ({ x: Math.max(0, n.x), w: Math.max(1, n.w), d: Math.max(1, Math.min(d - prof.depth - 20, n.d)) }));
  const cuts = (spec.cutouts || []).map((c) => ({ ...c, x: Math.max(20, Math.min(w - 20 - c.w, c.x)), y: Math.max(prof.depth + 20, Math.min(d - 20 - c.d, c.y)) }));
  const holes = [...cuts.map((c) => [c.x, c.y, c.x + c.w, c.y + c.d]), ...notches.map((n) => [n.x, d - n.d, n.x + n.w, d])];
  rectMinus([0, prof.depth, w, d], holes).forEach((r, i) => prims.push({ t: 'box', code: i ? `WORKTOP-${i + 1}` : 'WORKTOP', label: 'Worktop', role: 'Worktop', tag: 'Worktop', min: [r[0], r[1], 0], size: [r[2] - r[0], r[3] - r[1], t], mat }));
  prims.push(...prof.prims);
  // rounded corners of the cut-outs: a few strips fill each corner outside the radius
  for (const c of cuts) {
    const R = Math.min(c.r || 0, c.w / 2, c.d / 2);
    if (R < 1) continue;
    const k = R <= 12 ? 3 : R <= 60 ? 6 : 12;
    for (const [sx, sy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) for (let i = 0; i < k; i++) {
      const a = (i * R) / k, b = ((i + 1) * R) / k, m = R - (a + b) / 2, f = R - Math.sqrt(Math.max(0, R * R - m * m));
      if (f < 0.2) continue;
      const x0 = sx ? c.x + c.w - b : c.x + a, y0 = sy ? c.y + c.d - f : c.y;
      prims.push({ t: 'box', code: `CUT-${c.kind}-${Math.round(c.x)}-${sx}${sy}${i}`, label: 'Worktop', role: 'Worktop', tag: 'Worktop', min: [x0, y0, 0], size: [b - a, f, t], mat });
    }
  }
  // upstand and splashback (interrupted by back notches)
  if (splash > 0) for (const [a, b] of minusX(0, w, notches)) prims.push({ t: 'box', code: a ? `SPLASH-${Math.round(a)}` : 'SPLASH', label: 'Upstand', role: 'Worktop', tag: 'Worktop', min: [a, d - splashT, t], size: [b - a, splashT, splash], mat });
  const backH = spec.back || 0, backT = spec.backT || 10, backMat = spec.backMat || mat;
  if (backH > 0) for (const [a, b] of minusX(0, w, notches)) prims.push({ t: 'box', code: `BACK-${Math.round(a)}`, label: 'Splashback', role: 'Worktop', tag: 'Worktop', min: [a, d - backT, t + (splash > 0 ? splash : 0)], size: [b - a, backT, backH], mat: backMat }); // above the upstand when there is one
  // joints: mitre seam drawn on the leg that keeps the corner square
  const J = spec.joints || {};
  let extraL = 0;
  for (const side of ['left', 'right']) {
    const j = J[side];
    if (!j) continue;
    if (j.role === 'guest' && j.type === 'mitre') extraL += j.other || 0;
    if (j.role === 'host' && j.type === 'mitre') {
      const o = j.other || d, x0 = side === 'right' ? w - o : o, dx = side === 'right' ? o : -o, L = Math.hypot(dx, d);
      prims.push({ t: 'box', code: `SEAM-${side}`, label: 'Mitre joint', role: 'Joint', tag: 'Worktop', pos: [x0, 0, t], rotZ: Math.atan2(d, dx) / DEG, min: [0, -0.6, 0], size: [L, 1.2, 0.4], mat: '#3c3c3c' });
    }
    if (j.role === 'host') {
      hardware.push({ code: 'WTC-5', name: `${j.type === 'mitre' ? 'Mitre' : 'Butt'} joint machining`, qty: 1, unit: 'pcs' });
      hardware.push({ code: 'WT-BOLT', name: 'Worktop joint bolt', qty: 3, unit: 'pcs' });
    }
  }
  // cut list
  const jtxt = ['left', 'right'].map((s) => (J[s] ? `${J[s].type} ${s}` : '')).filter(Boolean).join(', ');
  const parts = [{ code: 'WORKTOP', name: `Worktop${jtxt ? ` · ${jtxt}` : ''}${cuts.length ? ` · ${cuts.length} cut-out${cuts.length > 1 ? 's' : ''}` : ''}`, role: 'Worktop', L: Math.round(w + extraL), W: Math.round(d), T: t, qty: 1, mat, edges: { L1: 'Polished', L2: '-', W1: '-', W2: '-' }, codes: ['WORKTOP'] }];
  if (splash > 0) parts.push({ code: 'SPLASH', name: 'Upstand', role: 'Worktop', L: Math.round(w), W: splash, T: splashT, qty: 1, mat, edges: { L1: 'Polished', L2: '-', W1: '-', W2: '-' }, codes: ['SPLASH'] });
  if (backH > 0) parts.push({ code: 'BACKPANEL', name: 'Splashback', role: 'Worktop', L: Math.round(w), W: backH, T: backT, qty: 1, mat: backMat, edges: { L1: 'Polished', L2: '-', W1: '-', W2: '-' }, codes: ['BACKPANEL'] });
  const nk = (k) => cuts.filter((c) => c.kind === k).length;
  if (nk('sink')) hardware.push({ code: 'WTC-1', name: 'Sink cut-out (with polished edges)', qty: nk('sink'), unit: 'pcs' });
  if (nk('hob')) hardware.push({ code: 'WTC-2', name: 'Hob cut-out', qty: nk('hob'), unit: 'pcs' });
  if (nk('rect')) hardware.push({ code: 'WTC-3', name: 'Other cut-out', qty: nk('rect'), unit: 'pcs' });
  if (notches.length) hardware.push({ code: 'WTC-4', name: 'Back notch', qty: notches.length, unit: 'pcs' });
  if (prof.depth > 0) hardware.push({ code: 'WTC-7', name: `Front edge profile · ${prof.label}`, qty: r1(w / 1000), unit: 'm' });
  if (prof.depth > 0) notes.push(`Front edge: ${prof.label}.`);
  for (const c of cuts) notes.push(`${CUT_KINDS[c.kind] || 'Cut-out'} ${Math.round(c.w)}×${Math.round(c.d)}${c.r ? ` R${c.r}` : ''} at ${Math.round(c.x)} from the left, ${Math.round(c.y)} from the front${c.auto ? ' (auto)' : ''}.`);
  for (const n of notches) notes.push(`Back notch ${Math.round(n.w)}×${Math.round(n.d)} at ${Math.round(n.x)} from the left.`);
  return { prims, movers: [], parts, hardware, bbox: bounds(prims), notes, profile: prof.label, cutouts: cuts, notches };
}
WORKTOP_EXT.build = buildWorktopPro;

// ---------------------------------------------------------------- frames
const toLocal = (inst, p) => { const c = Math.cos(-inst.rot * DEG), s = Math.sin(-inst.rot * DEG), dx = p[0] - inst.pos[0], dy = p[1] - inst.pos[1]; return [dx * c - dy * s, dx * s + dy * c]; };
const toWorld = (inst, p) => { const c = Math.cos(inst.rot * DEG), s = Math.sin(inst.rot * DEG); return [inst.pos[0] + p[0] * c - p[1] * s, inst.pos[1] + p[0] * s + p[1] * c]; };

// ---------------------------------------------------------------- automatic sink & hob cut-outs
let CAT = null;
function autoCut(app) {
  if (!CAT || autoCut.busy) return;
  const M = app.model, lookup = (id) => M.definitions.get(id);
  const accs = [...M.instances.values()].map((i) => ({ i, d: lookup(i.defId) })).filter(({ d }) => d?.kind === 'sink' || (d?.kind === 'model' && d.spec.cutKind) || (d?.kind === 'accessory' && (SINKS.has(d.spec.family) || d.spec.family === 'hob'))); // 'sink' = sink library (sinks.js)
  const wantByDef = new Map();
  for (const wi of M.instances.values()) {
    const wd = lookup(wi.defId);
    if (wd?.kind !== 'worktop' || wd.spec.autoCut === false) continue;
    const top = wi.pos[2] + (wd.spec.t || 30), want = wantByDef.get(wd.id) || [];
    for (const { i, d } of accs) {
      if (Math.abs(i.pos[2] - top) > 8) continue;
      const bb = CAT.buildDef(d).bbox, kind = d.kind === 'model' ? d.spec.cutKind : d.kind === 'sink' || SINKS.has(d.spec.family) ? 'sink' : 'hob';
      const box = (r) => { const pts = [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]].map((p) => toLocal(wi, toWorld(i, p))); return { x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), y0: Math.min(...pts.map((p) => p[1])), y1: Math.max(...pts.map((p) => p[1])) }; };
      const B = box({ x0: bb.min[0], y0: bb.min[1], x1: bb.max[0], y1: bb.max[1] });
      const cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2;
      if (cx < 0 || cx > wd.spec.w || cy < 0 || cy > wd.spec.d) continue;
      // 1. the outline the sink itself provides (its rim / bowl outline), 2. the footprint inset by the margin (≤ 45 % of the size)
      const own = REGISTRY.defKinds[d.kind]?.cutouts?.(d);
      if (own?.length) { for (const c of own) { const q = box({ x0: c.x, y0: c.y, x1: c.x + c.w, y1: c.y + c.d }); want.push({ kind, x: Math.round(q.x0), y: Math.round(q.y0), w: Math.round(q.x1 - q.x0), d: Math.round(q.y1 - q.y0), r: Math.round(c.r || 0), auto: true, src: i.id, from: 'outline' }); } continue; }
      const m0 = d.kind === 'sink' && d.spec.cut != null ? Number(d.spec.cut) || 0 : AUTO[kind].margin, m = Math.min(m0, 0.45 * Math.min(B.x1 - B.x0, B.y1 - B.y0) / 2);
      want.push({ kind, x: Math.round(B.x0 + m), y: Math.round(B.y0 + m), w: Math.round(B.x1 - B.x0 - 2 * m), d: Math.round(B.y1 - B.y0 - 2 * m), r: AUTO[kind].r, auto: true, src: i.id });
    }
    wantByDef.set(wd.id, want);
  }
  autoCut.busy = true;
  try {
    for (const [id, want] of wantByDef) {
      const def = lookup(id), have = (def.spec.cutouts || []).filter((c) => c.auto);
      const key = (l) => JSON.stringify(l.map(({ kind, x, y, w, d, r, src }) => [kind, x, y, w, d, r, src]).sort());
      if (key(have) === key(want)) continue;
      M.updateDefinition(id, (dd) => { dd.spec.cutouts = [...(dd.spec.cutouts || []).filter((c) => !c.auto), ...want]; });
    }
  } finally { autoCut.busy = false; }
}
(REGISTRY.onStart ||= []).push((app) => {
  import('../core/catalog.js').then((m) => { CAT = m; autoCut(app); });
  app.model.on((type) => { if (type === 'op') autoCut(app); });
});

// ---------------------------------------------------------------- L / U worktops from units
const isBase = (d) => d?.kind === 'cabinet' && !['wall', 'tall', 'wardrobe', 'radiusPanel', 'radiusFront'].includes(d.spec.type) && d.spec.mountZ == null;

/** Group base units into straight runs: same rotation, same back line, gaps up to 650 mm bridged. */
function runsOf(cabs) {
  const byRot = new Map();
  for (const c of cabs) { const k = Math.round((((c.rot % 360) + 360) % 360) * 2) / 2; (byRot.get(k) || byRot.set(k, []).get(k)).push(c); }
  const runs = [];
  for (const [rot, list] of byRot) {
    const ref = { pos: [0, 0, 0], rot };
    const items = list.map((c) => { const [lx, ly] = toLocal(ref, c.pos); return { c, lx, ly, back: ly + c.spec.d }; }).sort((a, b) => a.back - b.back || a.lx - b.lx);
    const lines = [];
    for (const it of items) { const ln = lines.find((l) => Math.abs(l.back - it.back) < 60); ln ? ln.items.push(it) : lines.push({ back: it.back, items: [it] }); }
    for (const ln of lines) {
      ln.items.sort((a, b) => a.lx - b.lx);
      let cur = [ln.items[0]];
      for (const it of ln.items.slice(1)) {
        const last = cur.at(-1);
        if (it.lx - (last.lx + last.c.spec.w) > 650) { runs.push(cur.map((x) => x.c)); cur = []; }
        cur.push(it);
      }
      runs.push(cur.map((x) => x.c));
    }
  }
  return runs;
}

/** Resolve the corner between two perpendicular worktops (mutates the records). */
function joinCorner(A, B, opts) {
  const dRot = ((((B.rot - A.rot) % 360) + 360) % 360);
  if (Math.abs(dRot - 90) > 1 && Math.abs(dRot - 270) > 1) return false;
  const host = opts.through === 'shortest' ? (A.spec.w <= B.spec.w ? A : B) : A.spec.w >= B.spec.w ? A : B, guest = host === A ? B : A;
  const corners = (r) => [[0, 0], [r.spec.w, 0], [r.spec.w, r.spec.d], [0, r.spec.d]].map((p) => toWorld(r, p));
  const g = corners(guest).map((p) => toLocal(host, p));
  const gx0 = Math.min(...g.map((p) => p[0])), gx1 = Math.max(...g.map((p) => p[0])), gy0 = Math.min(...g.map((p) => p[1])), gy1 = Math.max(...g.map((p) => p[1]));
  // the guest must run towards the room from near the host's front edge, close to one of its ends
  if (gy1 < -60 - 650 || gy0 > host.spec.d || gy0 > 0) return false;
  const right = (gx0 + gx1) / 2 > host.spec.w / 2;
  if (right ? gx0 > host.spec.w + 100 || gx1 < host.spec.w - 1300 : gx1 < -100 || gx0 > 1300) return false;
  // host runs through to the guest's back edge
  if (right) host.spec.w = Math.round(gx1);
  else { const sh = gx0; host.pos = [...toWorld(host, [sh, 0]), host.pos[2]]; host.spec.w = Math.round(host.spec.w - sh); }
  // guest stops at the host's front edge
  const hc = toLocal(guest, toWorld(host, [host.spec.w / 2, host.spec.d / 2]));
  const xf = toLocal(guest, toWorld(host, [host.spec.w / 2, 0]))[0];
  const gRight = hc[0] > guest.spec.w / 2;
  if (gRight) guest.spec.w = Math.round(xf);
  else { guest.pos = [...toWorld(guest, [xf, 0]), guest.pos[2]]; guest.spec.w = Math.round(guest.spec.w - xf); }
  if (guest.spec.w < 100) return false;
  host.spec.joints = { ...host.spec.joints, [right ? 'right' : 'left']: { type: opts.joint, role: 'host', other: guest.spec.d } };
  guest.spec.joints = { ...guest.spec.joints, [gRight ? 'right' : 'left']: { type: opts.joint, role: 'guest', other: host.spec.d } };
  return true;
}

export const WT_DEFAULT = { preset: '', mat: '', t: 0, over: 20, back: 0, edge: 'square', edgeR: 10, splash: 0, backH: 0, backT: 10, backMat: '', joint: 'mitre', through: 'longest', autoCut: true, replace: true };

/** Floor-standing filler panels count for the worktop extent like the units beside them. */
const fillerAsUnit = (i, d) => ({ id: i.id, pos: [...toWorld(i, [0, 20]), i.pos[2]], rot: i.rot, spec: { w: d.spec.w, h: Math.max(100, d.spec.h - 100), d: 560, plinth: 100, ft: 18, bt: 4 } });

async function buildLU(app, opts = { ...WT_DEFAULT, ...app._wtOpts }) {
  const M = app.model, { worktopFor } = await import('../core/wizard.js');
  const pick = (list) => list.map((i) => ({ i, d: M.definitions.get(i.defId) }));
  let chosen = pick(M.selected());
  const all = !chosen.some(({ d }) => isBase(d));
  if (all) chosen = pick([...M.instances.values()]);
  const units = [
    ...chosen.filter(({ d }) => isBase(d)).map(({ i, d }) => ({ id: i.id, pos: i.pos, rot: i.rot, spec: d.spec })),
    ...chosen.filter(({ i, d }) => d?.kind === 'panel' && /filler/i.test(d.spec.label || d.label || '') && Math.abs(i.pos[2]) < 1 && d.spec.h >= 500 && d.spec.h <= 1100).map(({ i, d }) => fillerAsUnit(i, d)),
  ];
  if (!units.some((u) => u.spec.ft !== undefined && u.spec.type)) return app.toast('No base units found — add base units first.');
  const old = pick([...M.instances.values()]).filter(({ d }) => d?.kind === 'worktop');
  const mat = opts.mat || old[0]?.d.spec.mat || 'W-QUARTZ';
  const t = opts.t || (opts.mat ? board(mat)?.t : old[0]?.d.spec.t) || board(mat)?.t || 30;
  const recs = runsOf(units).map((run) => {
    const wt = worktopFor(run, { mat, over: opts.over, back: opts.back });
    const rec = { pos: wt.pos, rot: wt.rot, spec: { ...wt.spec, t, edge: opts.edge, edgeR: opts.edgeR, splash: opts.splash || 0, splashT: 12, back: opts.backH || 0, backT: opts.backT || 10, backMat: opts.backMat || '', autoCut: opts.autoCut !== false, joints: {}, cutouts: [], notches: [] } };
    // keep a deeper old worktop's depth (e.g. an island overhang for seating) and its manual cut-outs / notches
    for (const { i, d } of old) {
      if (Math.abs((((i.rot - rec.rot) % 360) + 360) % 360) > 1) continue;
      const c = toLocal(rec, toWorld(i, [d.spec.w / 2, d.spec.d / 2]));
      if (c[0] < 0 || c[0] > rec.spec.w || c[1] < 0 || c[1] > Math.max(rec.spec.d, d.spec.d)) continue;
      if (d.spec.d > rec.spec.d) rec.spec.d = d.spec.d;
      const dx = toLocal(rec, toWorld(i, [0, 0]))[0];
      rec.spec.notches.push(...(d.spec.notches || []).map((n) => ({ ...n, x: Math.round(n.x + dx) })));
      rec.spec.cutouts.push(...(d.spec.cutouts || []).filter((q) => !q.auto).map((q) => ({ ...q, x: Math.round(q.x + dx) })));
    }
    return rec;
  });
  let joints = 0;
  for (let i = 0; i < recs.length; i++) for (let j = i + 1; j < recs.length; j++) if (joinCorner(recs[i], recs[j], opts)) joints++;
  const within = (r, p, pad = 100) => { const l = toLocal(r, p); return l[0] > -pad && l[0] < r.spec.w + pad && l[1] > -pad && l[1] < r.spec.d + pad; };
  const ids = M.op('Worktop PRO', () => {
    if (opts.replace !== false) for (const { i, d } of old) {
      if (!recs.some((r) => within(r, toWorld(i, [d.spec.w / 2, d.spec.d / 2])))) continue;
      // sinks, hobs, taps… standing on the old top follow the new top
      const top = i.pos[2] + (d.spec.t || 30);
      for (const a of M.instances.values()) {
        const ad = M.definitions.get(a.defId);
        if (ad?.kind !== 'accessory' || Math.abs(a.pos[2] - top) > 3 || !within({ pos: i.pos, rot: i.rot, spec: d.spec }, a.pos, 5)) continue;
        const r = recs.find((q) => within(q, a.pos, 5));
        if (r) M.updateInstance(a.id, (x) => { x.pos[2] = Math.round((r.pos[2] + t) * 10) / 10; });
      }
      M.removeInstance(i.id);
    }
    return recs.map((r) => {
      const def = M.addDefinition({ kind: 'worktop', code: 'WT', name: M.uniqueName('Worktop'), label: 'Worktop', spec: r.spec });
      return M.addInstance(def.id, r.pos.map((v) => Math.round(v * 10) / 10), r.rot).id;
    });
  });
  M.select(ids);
  app.toast(`${ids.length} worktop${ids.length > 1 ? 's' : ''}${joints ? ` with ${joints} ${opts.joint} joint${joints > 1 ? 's' : ''}` : ''}${all ? ' over all base units' : ''}.`);
}

function applyToSelected(app, opts) {
  const M = app.model, defs = [...new Set(M.selected().map((i) => i.defId))].map((id) => M.definitions.get(id)).filter((d) => d?.kind === 'worktop');
  if (!defs.length) return app.toast('Select one or more worktops first.');
  M.op('Worktop PRO', () => defs.forEach((d) => M.updateDefinition(d.id, (x) => Object.assign(x.spec, { mat: opts.mat || x.spec.mat, t: opts.t || (opts.mat ? board(opts.mat)?.t : x.spec.t) || x.spec.t, edge: opts.edge, edgeR: opts.edgeR, splash: opts.splash || 0, back: opts.backH || 0, backT: opts.backT, backMat: opts.backMat || '', autoCut: opts.autoCut !== false }))));
  app.toast(`${defs.length} worktop${defs.length > 1 ? 's' : ''} updated.`);
}

function dialog(app) {
  const o = { ...WT_DEFAULT, ...app._wtOpts };
  const sel = (k, l, list) => `<label class="f"><span>${l}</span><select data-o="${k}">${list.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(o[k]) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  const num = (k, l, extra = '') => `<label class="f"><span>${l}</span><input type="number" data-o="${k}" value="${o[k] ?? ''}" ${extra}/></label>`;
  const nSel = app.model.selected().length;
  const body = app.modal('Worktop PRO', `<div class="fields">
      ${sel('preset', 'Board type', [['', '— keep —'], ...Object.entries(WT_PRESETS).map(([k, p]) => [k, p.label])])}
      ${sel('mat', 'Material', [['', 'Keep the current material'], ...boardsIn('Worktops').map((b) => [b.code, `${b.name} · ${b.t} mm`])])}${num('t', 'Thickness (0 = from material)', 'min="0" step="1"')}
      ${num('over', 'Front overhang', 'step="1"')}${num('back', 'Extra depth at the back', 'step="1"')}
      ${sel('edge', 'Front edge profile', Object.entries(EDGE_PROFILES))}${num('edgeR', 'Edge radius / bevel (mm)', 'min="1" step="1"')}
      ${num('splash', 'Upstand height (0 = none)', 'min="0" step="10"')}${num('backH', 'Splashback height (0 = none)', 'min="0" step="10"')}
      ${num('backT', 'Splashback thickness', 'min="4" step="1"')}${sel('backMat', 'Splashback material', [['', 'Same as the worktop'], ...boardsIn('Worktops', 'Glass', 'Fronts').map((b) => [b.code, b.name])])}
      ${sel('joint', 'Corner joint', [['mitre', 'Mitre (45°)'], ['butt', 'Butt joint']])}${sel('through', 'Leg that runs through', [['longest', 'The longer leg'], ['shortest', 'The shorter leg']])}
      <label class="check"><input type="checkbox" data-o="autoCut" ${o.autoCut ? 'checked' : ''}/> Cut out under sinks and hobs automatically</label>
      <label class="check"><input type="checkbox" data-o="replace" ${o.replace ? 'checked' : ''}/> Replace existing worktops on these units</label></div>
      <p class="hint">${nSel ? `${nSel} items selected — worktops are built over the selected base units (one per straight run, corners joined).` : 'Nothing selected — worktops are built over all base units.'} Sinks and hobs placed on a worktop get their cut-out automatically.</p>`, {
    narrow: true,
    actions: '<button class="btn" data-wt-free>Free slab (4 points)…</button><button class="btn" data-wt-apply>Apply to selected worktops</button><button class="btn primary" data-wt-build>Build worktops</button>',
  });
  body.oninput = (e) => {
    const t = e.target, k = t.dataset.o;
    if (!k) return;
    o[k] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Number(t.value) : t.value;
    if (k === 'preset' && WT_PRESETS[o.preset]) { const p = WT_PRESETS[o.preset]; o.t = p.t; if (p.mat) o.mat = p.mat; body.querySelector('[data-o="t"]').value = o.t; if (p.mat) body.querySelector('[data-o="mat"]').value = p.mat; }
    if (k === 't') o.t = o.t ? clampTo(o.t, WT_LIMITS.t, 30) : 0;
    if (k === 'edgeR') o.edgeR = clampTo(o.edgeR, WT_LIMITS.r, 10);
  };
  document.querySelector('[data-wt-free]').onclick = () => { app._wtOpts = o; app.closeModal(); freeSlab(app); };
  document.querySelector('[data-wt-build]').onclick = () => { app._wtOpts = o; app.closeModal(); buildLU(app, o); };
  document.querySelector('[data-wt-apply]').onclick = () => { app._wtOpts = o; app.closeModal(); applyToSelected(app, o); };
}

const selWorktop = (app) => { const i = app.model.selected()[0], d = i && app.model.definitions.get(i.defId); return d?.kind === 'worktop' ? d : null; };
const askNums = (msg, def) => { const v = prompt(msg, def); if (!v) return null; const n = v.split(/[;,x×\s]+/).filter(Boolean).map(Number); return n.some((x) => !isFinite(x)) ? null : n; };

register.command('worktop-pro', dialog, { menu: 'tools', label: 'Worktop PRO…', group: 'Kitchen', desc: 'L/U worktops, joints, cut-outs, edge profiles, splashbacks' });
register.command('worktop-lu', (app) => buildLU(app));
/** 4-point worktop: click the corners on the units (or the floor), the slab is extruded upward. */
function freeSlab(app) {
  const o = { ...WT_DEFAULT, ...app._wtOpts }, M = app.model;
  const mat = o.mat || [...M.definitions.values()].find((x) => x.kind === 'worktop')?.spec.mat || 'W-QUARTZ', t = clampTo(o.t || board(mat)?.t || 30, WT_LIMITS.t, 30);
  pickPolygon(app, {
    title: 'Free worktop: click its 4 corners', min: 3, max: 4, plane: 'surface',
    onDone: (pts, z) => {
      if (!isSimple(pts)) return app.toast('The 4 points do not make a valid slab (the outline crosses itself) — try again.');
      const a = pts[0], b = pts[1], ang = Math.atan2(b[1] - a[1], b[0] - a[0]), c = Math.cos(ang), s = Math.sin(ang);
      const loc = pts.map(([x, y]) => [(x - a[0]) * c + (y - a[1]) * s, -(x - a[0]) * s + (y - a[1]) * c]); // first edge = local x
      const mx = Math.min(...loc.map((p) => p[0])), my = Math.min(...loc.map((p) => p[1])), outline = loc.map(([x, y]) => [r1(x - mx), r1(y - my)]);
      const w = Math.max(...outline.map((p) => p[0])), d = Math.max(...outline.map((p) => p[1]));
      if (w < 50 || d < 50) return app.toast('The slab is too small.');
      const pos = [a[0] + c * mx - s * my, a[1] + s * mx + c * my], rot = (ang * 180) / Math.PI;
      const id = M.op('Free worktop', () => {
        const def = M.addDefinition({ kind: 'worktop', code: 'WT', name: M.uniqueName('Worktop'), label: 'Worktop', spec: { w: Math.round(w), d: Math.round(d), t, mat, outline, splash: 0, autoCut: true, cutouts: [], notches: [], joints: {} } });
        return M.addInstance(def.id, [r1(pos[0]), r1(pos[1]), r1(z)], ((Math.round(rot * 1000) / 1000) % 360 + 360) % 360).id;
      });
      M.select([id]);
      app.toast(`Free worktop ${Math.round(w)} × ${Math.round(d)} × ${t} mm (${pts.length} corners) — sinks placed on it get their cut-out.`);
    },
  });
}
register.command('worktop-free', freeSlab, { menu: 'tools', label: 'Free worktop slab (4 points)…', group: 'Kitchen', desc: 'Click the corners of any 3- or 4-cornered slab; it is extruded upward with the board thickness' });
register.command('wt-notch', (app) => {
  const d = selWorktop(app);
  if (!d) return app.toast('Select a worktop first.');
  const n = askNums('Back notch: distance from the left end, width, depth (mm)', '300, 120, 60');
  if (!n || n.length < 3) return;
  app.editDef(d.id, 'Back notch', (s) => { s.notches = [...(s.notches || []), { x: n[0], w: n[1], d: n[2] }]; });
});
register.command('wt-cutout', (app) => {
  const d = selWorktop(app);
  if (!d) return app.toast('Select a worktop first.');
  const n = askNums('Cut-out: from the left, from the front, width, depth, corner radius (mm)', '600, 70, 540, 480, 10');
  if (!n || n.length < 4) return;
  app.editDef(d.id, 'Cut-out', (s) => { s.cutouts = [...(s.cutouts || []), { kind: 'rect', x: n[0], y: n[1], w: n[2], d: n[3], r: n[4] || 0 }]; });
});
register.command('wt-clear', (app) => {
  const d = selWorktop(app);
  if (d) app.editDef(d.id, 'Clear cut-outs', (s) => { s.cutouts = (s.cutouts || []).filter((c) => c.auto); s.notches = []; });
});
// a free worktop drawn with the Board tool (two corners + thickness) becomes a real worktop slab
register.command('board-to-worktop', (app) => {
  const M = app.model, inst = M.selected()[0], d = inst && M.definitions.get(inst.defId);
  if (d?.kind !== 'panel') return app.toast('Select a board drawn with the Board tool (D) first.');
  const s = d.spec, b = board(s.mat), mat = b?.group === 'Worktops' ? s.mat : [...M.definitions.values()].find((x) => x.kind === 'worktop')?.spec.mat || 'W-QUARTZ';
  const t = s.h >= 10 && s.h <= 80 ? Math.round(s.h) : board(mat)?.t || 30;
  const id = M.op('Board → worktop', () => {
    const def = M.addDefinition({ kind: 'worktop', code: 'WT', name: M.uniqueName('Worktop'), label: 'Worktop', spec: { w: Math.round(s.w), d: Math.round(s.d), t, mat, splash: 0, autoCut: true, cutouts: [], notches: [], joints: {} } });
    const nid = M.addInstance(def.id, [...inst.pos], inst.rot).id;
    M.removeInstance(inst.id);
    return nid;
  });
  M.select([id]);
  app.toast(`Worktop ${Math.round(s.w)} × ${Math.round(s.d)} × ${t} mm — cut-outs, edges and upstands are in the inspector.`);
});
register.inspector({
  id: 'board-to-worktop', title: 'Worktop', kinds: ['panel'], applies: (s) => s.h <= 80 && Math.min(s.w, s.d) >= 200,
  html: () => '<div class="btn-row"><button class="btn" data-act="board-to-worktop" title="Draw the slab with the Board tool (two corners, then the thickness), then turn it into a worktop">Make it a worktop</button></div>',
});

register.inspector({
  id: 'worktop-pro',
  kinds: ['worktop'],
  title: 'Edges, cut-outs & joints',
  applies: () => true,
  actions: {
    wtPreset: (s, a, v) => { const p = WT_PRESETS[v]; if (!p) return; s.t = p.t; if (p.mat) s.mat = p.mat; },
    wtSquare: (s) => { delete s.outline; },
  },
  html(s, h) {
    const cuts = s.cutouts || [], J = s.joints || {};
    const pre = `<div class="fields"><label class="f span"><span>Board type</span><select data-mact="wtPreset"><option value="">${s.t} mm — choose a type…</option>${Object.entries(WT_PRESETS).map(([k, p]) => `<option value="${k}">${esc(p.label)}</option>`).join('')}</select></label></div>`;
    if (s.outline?.length > 2) return `${pre}<p class="hint">Free slab with ${s.outline.length} corners — width and depth stretch the outline. Sinks and hobs on it get their cut-out (${cuts.length}).</p><div class="btn-row"><button class="btn" data-mact="wtSquare">Make it rectangular</button></div>`;
    return `${pre}<div class="fields">
      ${h.sel(h.S('edge'), 'Front edge', s.edge || 'square', Object.entries(EDGE_PROFILES))}${h.num(h.S('edgeR'), 'Edge radius', s.edgeR || 10, 'min="1"')}
      ${h.num(h.S('back'), 'Splashback height', s.back || 0, 'min="0" step="10"')}${h.num(h.S('backT'), 'Splashback thickness', s.backT || 10, 'min="4"')}
      ${h.chk(h.S('autoCut'), 'Auto cut-outs for sinks & hobs', s.autoCut !== false)}</div>
      <table class="grid" style="font-size:11px"><tbody>
      ${cuts.map((c) => `<tr><td>${esc(CUT_KINDS[c.kind] || 'Cut-out')}${c.auto ? ' (auto)' : ''}</td><td class="num">${Math.round(c.w)}×${Math.round(c.d)}${c.r ? ` R${c.r}` : ''}</td><td class="num">@${Math.round(c.x)},${Math.round(c.y)}</td></tr>`).join('')}
      ${(s.notches || []).map((n) => `<tr><td>Back notch</td><td class="num">${Math.round(n.w)}×${Math.round(n.d)}</td><td class="num">@${Math.round(n.x)}</td></tr>`).join('')}
      ${['left', 'right'].filter((k) => J[k]).map((k) => `<tr><td>${esc(J[k].type === 'mitre' ? 'Mitre joint' : 'Butt joint')} · ${k}</td><td colspan="2">${J[k].role === 'host' ? 'runs through' : 'joins the other leg'}</td></tr>`).join('')}
      </tbody></table>
      <div class="btn-row"><button class="btn" data-act="wt-cutout">+ Cut-out</button><button class="btn" data-act="wt-notch">+ Back notch</button><button class="btn" data-act="wt-clear">Clear manual</button><button class="btn" data-act="worktop-pro">Worktop PRO…</button></div>`;
  },
});

register.reportTab({
  id: 'worktops',
  label: 'Worktops',
  html(model, ctx) {
    const list = [...model.instances.values()].map((i) => ({ i, d: model.definitions.get(i.defId) })).filter((x) => x.d?.kind === 'worktop');
    if (!list.length) return '<p class="empty">No worktops yet — select base units and press W, or use Tools › Worktop PRO….</p>';
    let area = 0, edgeM = 0;
    const counts = { sink: 0, hob: 0, rect: 0, notch: 0, joints: 0 };
    const rows = list.map(({ d }) => {
      const s = d.spec, r = ctx.buildDef(d), J = s.joints || {};
      area += (s.w * s.d) / 1e6; edgeM += s.w / 1000;
      for (const c of r.cutouts || []) counts[c.kind] = (counts[c.kind] || 0) + 1;
      counts.notch += (r.notches || []).length;
      counts.joints += ['left', 'right'].filter((k) => J[k]?.role === 'host').length;
      return `<tr class="group"><td colspan="3">${esc(d.name)} · ${Math.round(s.w)} × ${Math.round(s.d)} × ${s.t} mm · ${esc(materialName(s.mat))}</td></tr>
        <tr><td>Front edge</td><td colspan="2">${esc(r.profile || EDGE_PROFILES.square)}</td></tr>
        ${['left', 'right'].filter((k) => J[k]).map((k) => `<tr><td>${k === 'left' ? 'Left end' : 'Right end'}</td><td colspan="2">${J[k].type === 'mitre' ? 'Mitre joint 45°' : 'Butt joint'} — ${J[k].role === 'host' ? 'runs through the corner' : `butts the other leg (cut length +${Math.round(J[k].type === 'mitre' ? J[k].other : 0)} mm)`}</td></tr>`).join('')}
        ${(r.cutouts || []).map((c) => `<tr><td>${esc(CUT_KINDS[c.kind] || 'Cut-out')}${c.auto ? ' (auto)' : ''}</td><td class="num">${Math.round(c.w)} × ${Math.round(c.d)}${c.r ? ` · R${c.r}` : ''}</td><td>${Math.round(c.x)} from the left · ${Math.round(c.y)} from the front</td></tr>`).join('')}
        ${(r.notches || []).map((n) => `<tr><td>Back notch</td><td class="num">${Math.round(n.w)} × ${Math.round(n.d)}</td><td>${Math.round(n.x)} from the left end</td></tr>`).join('')}
        ${s.splash ? `<tr><td>Upstand</td><td class="num">${Math.round(s.w)} × ${s.splash} × ${s.splashT || 12}</td><td></td></tr>` : ''}
        ${s.back ? `<tr><td>Splashback</td><td class="num">${Math.round(s.w)} × ${s.back} × ${s.backT || 10}</td><td>${esc(materialName(s.backMat || s.mat))}</td></tr>` : ''}`;
    }).join('');
    return `<div class="stats"><div class="stat"><b>${list.length}</b><span>Worktop pieces</span></div><div class="stat"><b>${fmt(area, 2)} m²</b><span>Worktop area</span></div><div class="stat"><b>${fmt(edgeM, 2)} m</b><span>Front edge</span></div>
      <div class="stat"><b>${counts.sink} / ${counts.hob}</b><span>Sink / hob cut-outs</span></div><div class="stat"><b>${counts.joints}</b><span>Corner joints</span></div><div class="stat"><b>${counts.notch}</b><span>Back notches</span></div></div>
      <table class="grid"><tbody>${rows}</tbody></table>`;
  },
});

register.sq({
  'Worktop PRO': 'Pllaka e punës PRO', 'Keep the current material': 'Mbaj materialin aktual', 'Worktop PRO…': 'Pllaka e punës PRO…', 'Thickness (0 = from material)': 'Trashësia (0 = nga materiali)', 'Front overhang': 'Dalja përpara', 'Extra depth at the back': 'Thellësi shtesë prapa',
  'Front edge profile': 'Profili i skajit ballor', 'Edge radius / bevel (mm)': 'Rrezja / pjerrësia e skajit (mm)', 'Upstand height (0 = none)': 'Lartësia e ngritjes (0 = pa)', 'Splashback height (0 = none)': 'Lartësia e panelit mbrojtës (0 = pa)',
  'Splashback thickness': 'Trashësia e panelit mbrojtës', 'Splashback material': 'Materiali i panelit mbrojtës', 'Same as the worktop': 'Si pllaka e punës', 'Corner joint': 'Bashkimi në qoshe', 'Mitre (45°)': 'Me kënd (45°)', 'Butt joint': 'Bashkim i drejtë',
  'Leg that runs through': 'Krahu që kalon i plotë', 'The longer leg': 'Krahu më i gjatë', 'The shorter leg': 'Krahu më i shkurtër', 'Cut out under sinks and hobs automatically': 'Prit automatikisht nën lavamanë dhe pllaka gatimi',
  'Replace existing worktops on these units': 'Zëvendëso pllakat ekzistuese mbi këto elemente', 'Apply to selected worktops': 'Zbato te pllakat e zgjedhura', 'Build worktops': 'Krijo pllakat e punës',
  'Edges, cut-outs & joints': 'Skajet, prerjet & bashkimet', 'Front edge': 'Skaji ballor', 'Edge radius': 'Rrezja e skajit', 'Auto cut-outs for sinks & hobs': 'Prerje automatike për lavamanë & pllaka gatimi',
  '+ Cut-out': '+ Prerje', '+ Back notch': '+ Dhëmb prapa', 'Clear manual': 'Fshi manualet', 'Worktops': 'Pllakat e punës', 'Worktop pieces': 'Copë pllakash', 'Worktop area': 'Sipërfaqja e pllakave', 'Sink / hob cut-outs': 'Prerje lavamani / gatimi',
  'Corner joints': 'Bashkime në qoshe', 'Back notches': 'Dhëmbë prapa', 'Back notch': 'Dhëmb prapa', 'Sink cut-out': 'Prerje lavamani', 'Hob cut-out': 'Prerje pllake gatimi', 'Cut-out': 'Prerje', 'Upstand': 'Ngritja', 'Splashback': 'Paneli mbrojtës',
  'Square (polished)': 'Drejt (i lëmuar)', 'Pencil round R3': 'Rrumbullakim i lehtë R3', 'Rounded top edge': 'Skaj i sipërm i rrumbullakët', 'Half bullnose': 'Gjysmë i rrumbullakët', 'Full bullnose': 'Plotësisht i rrumbullakët', 'Bevel 45°': 'Pjerrësi 45°',
  'Left end': 'Skaji i majtë', 'Right end': 'Skaji i djathtë', 'Mitre joint 45°': 'Bashkim me kënd 45°',
});
register.sq({
  'Board type': 'Lloji i pllakës', '— keep —': '— mbaje —', 'Compact laminate · 12 mm': 'Laminat kompakt · 12 mm', 'Quartz · 20 mm': 'Kuarc · 20 mm', 'Granite · 30 mm': 'Granit · 30 mm', 'Wood board · 40 mm': 'Dërrasë druri · 40 mm', 'Custom · 38 mm': 'E personalizuar · 38 mm',
  'Free slab (4 points)…': 'Pllakë e lirë (4 pika)…', 'Free worktop slab (4 points)…': 'Pllakë pune e lirë (4 pika)…', 'Make it rectangular': 'Bëje drejtkëndëshe', 'Free worktop: click its 4 corners': 'Pllakë e lirë: kliko 4 qoshet e saj',
  'Click the corners of any 3- or 4-cornered slab; it is extruded upward with the board thickness': 'Kliko qoshet e një pllake me 3 ose 4 qoshe; ngrihet lart me trashësinë e pllakës',
  'The 4 points do not make a valid slab (the outline crosses itself) — try again.': '4 pikat nuk formojnë një pllakë të vlefshme (kontura kryqëzohet) — provo përsëri.', 'The slab is too small.': 'Pllaka është shumë e vogël.',
  'Make it a worktop': 'Bëje pllakë pune', 'Select a board drawn with the Board tool (D) first.': 'Zgjidh fillimisht një panel të vizatuar me mjetin Panel (D).',
  'Draw the slab with the Board tool (two corners, then the thickness), then turn it into a worktop': 'Vizato pllakën me mjetin Panel (dy qoshe, pastaj trashësinë), pastaj ktheje në pllakë pune',
});
