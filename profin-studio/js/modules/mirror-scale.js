// Mirror / flip and Scale for the selection (team T, "free design" round).
//
// Mirror: across a vertical plane (left↔right, front↔back, or a clicked wall/face) or a horizontal
// plane (upside down, boards only), in place or as a copy. Instances only have a position and a Z
// rotation, so nothing is ever scaled by −1: every definition is mirrored about its own local X (or Z)
// and the instance gets a proper rotation. Cabinets flip *semantically* (hinge side, blind/corner
// side, end panels, handle position, per-front edits and wardrobe section order swap; drawer order is
// kept), boards / worktops / profiles / shaped boards / groups flip geometrically. Symmetric
// definitions stay shared, and mirrored definitions are reused when the same mirror already exists.
//
// Scale: groups through the smart resize (js/modules/structure-editor.js — board thickness, legs and
// hardware keep their size), cabinets / boards / worktops by resizing their spec (board thickness stays
// unless asked), accessories and other fixed-size items through a small 'xform' wrapper kind that scales
// their primitives (no stretched mesh matrices, so the cut list and the renderer see real sizes).
// Grips in the viewport or typed values in Measurements (1.5 · 1,2,1 · 1200,600,720mm).
//
// Hooks for other kinds (optional): REGISTRY.mirrorSpec[kind](def, 'x'|'z') or REGISTRY.defKinds[kind].mirror(def, axis)
// → mirrored spec (the same spec object = symmetric, null = cannot be mirrored, undefined = default);
// REGISTRY.defKinds[kind].scale(def, [kx, ky, kz]) → new spec. See docs/FREE_DESIGN.md (Team T).

import { REGISTRY, register } from '../core/registry.js';
import { getLang } from '../ui/i18n.js';
import { resizeGroupDef, RESIZE_DEFAULTS } from './structure-editor.js';
import { retargetAnchors } from './annotations.js';

const HAS_DOM = typeof document !== 'undefined';
const DEG = Math.PI / 180;
const r1 = (v) => Math.round(v * 10) / 10;
const norm = (r) => r1(((r % 360) + 360) % 360) % 360;
const clone = (o) => JSON.parse(JSON.stringify(o));
const t = (s) => (getLang() === 'sq' ? REGISTRY.sq[s] ?? s : s);
let CAT = null; // core/catalog.js, loaded lazily (a static import would be a cycle)
const catalog = async () => (CAT ||= await import('../core/catalog.js'));
catalog().catch(() => {}); // resolves once catalog.js has finished loading (no await: it imports this module)

// ---------------------------------------------------------------- semantic mirror of specs
const LR = { left: 'right', right: 'left' };
const CORNERS = { tl: 'tr', tr: 'tl', bl: 'br', br: 'bl' };
function swapKey(k) {
  if (LR[k]) return LR[k];
  if (k === 'sideL') return 'sideR';
  if (k === 'sideR') return 'sideL';
  let m = /^(.+)Left$/.exec(k); if (m) return `${m[1]}Right`;
  m = /^(.+)Right$/.exec(k); if (m) return `${m[1]}Left`;
  return k;
}
/** Deep copy with every left/right swapped: string values, keys (endLeft, sideL, joints.left…), corner codes, wardrobe section order. */
export function swapLR(v, key = '') {
  if (Array.isArray(v)) { const a = v.map((x) => swapLR(x)); return key === 'sections' ? a.reverse() : a; }
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[swapKey(k)] = swapLR(x, k);
    if (typeof o.ox === 'number' && typeof o.ax === 'string') o.ox = -o.ox; // front edit offset from its anchor edge
    return o;
  }
  if (typeof v === 'string') { if (LR[v]) return LR[v]; if (key === 'corners' && CORNERS[v]) return CORNERS[v]; }
  return v;
}
/** Part / front code of the mirrored unit: DOOR-row-k counts from the other side, -L ↔ -R. */
export function mirrorCode(k, zones) {
  const m = /^DOOR-(\d+)-(\d+)(.*)$/.exec(k);
  if (m) { const n = Math.max(1, Number(zones?.[Number(m[1]) - 1]?.n) || 1); return `DOOR-${m[1]}-${n + 1 - Number(m[2])}${m[3]}`; }
  return k.replace(/-([LR])(?=$|-)/, (_, s) => (s === 'L' ? '-R' : '-L'));
}
const remap = (map, zones) => (map && typeof map === 'object' && !Array.isArray(map) ? Object.fromEntries(Object.entries(map).map(([k, v]) => [mirrorCode(k, zones), v])) : map);
/** Cabinet handed the other way round (zones bottom → top stay as they are). */
export function mirrorCabinetSpec(S) {
  const s = swapLR(S);
  for (const k of ['frontEdits', 'frontHw', 'overrides']) if (s[k]) s[k] = remap(s[k], s.zones);
  return s;
}
/** Reflect a closed bulge loop [[x, y, b]…] across coordinate i (0 = u, 1 = v) of a face of size S; orientation is kept. */
export function mirrorLoop(loop, i, S) {
  const n = loop.length, m = loop.map(([x, y, b]) => { const p = [x, y]; p[i] = r1(S - p[i]); return [p[0], p[1], -(b || 0)]; });
  return m.map((_, j) => { const v = m[n - 1 - j], seg = m[(n - 2 - j + n) % n]; return [v[0], v[1], -seg[2] || 0]; });
}
const segRemap = (arr, n) => (Array.isArray(arr) ? arr.map((_, j) => arr[(n - 2 - j + n) % n] ?? null) : arr);
function mirrorPanelSpec(s, ax) {
  if (!Array.isArray(s.outline) || s.outline.length < 2) return s; // a plain box board is symmetric
  const A = s.outlineAxis || (() => { const d = { x: s.w, y: s.d, z: s.h }; return Object.keys(d).reduce((a, k) => (d[k] < d[a] ? k : a), 'x'); })();
  // face frame (u, v) per thickness axis (docs/FREE_DESIGN.md S2): which face axis is the mirrored model axis?
  const i = ax === 'x' ? (A === 'x' ? -1 : 0) : (A === 'z' ? -1 : 1);
  if (i < 0) return s;
  const size = s.outlineSize?.[i] ?? (A === 'z' ? [s.w, s.d] : A === 'y' ? [s.w, s.h] : [s.d, s.h])[i];
  const o = clone(s), n = s.outline.length;
  o.outline = mirrorLoop(s.outline, i, size);
  if (Array.isArray(s.holes)) o.holes = s.holes.map((h) => mirrorLoop(h, i, size));
  o.edgeProfiles = segRemap(s.edgeProfiles, n);
  o.edgeBand = segRemap(s.edgeBand, n);
  if (o.edgeProfiles === undefined) delete o.edgeProfiles;
  if (o.edgeBand === undefined) delete o.edgeBand;
  return o;
}
function mirrorWorktopSpec(s, ax) {
  if (ax === 'z') return s.splash > 0 || s.back > 0 ? null : s;
  const uneven = Array.isArray(s.extend) && (s.extend[0] || 0) !== (s.extend[1] || 0); // extra length past the units at each end (js/core/constraints.js)
  const plain = !s.outline && !(s.cutouts || []).length && !(s.notches || []).length && !s.joints?.left && !s.joints?.right && !uneven;
  if (plain) return s;
  const o = swapLR(s), w = s.w;
  if (uneven) o.extend = [s.extend[1], s.extend[0]];
  if (Array.isArray(o.cutouts)) o.cutouts = o.cutouts.map((c) => ({ ...c, x: r1(w - c.x - (c.w || 0)) }));
  if (Array.isArray(o.notches)) o.notches = o.notches.map((q) => ({ ...q, x: r1(w - q.x - (q.w || 0)) }));
  if (Array.isArray(o.outline)) o.outline = o.outline.map((p) => [r1(w - p[0]), ...p.slice(1)]).reverse();
  return o;
}
function mirrorProfileSpec(s, ax) {
  if (ax !== 'x' || !Array.isArray(s.path)) return null;
  const o = clone(s);
  o.path = s.path.map((p) => [r1(-p[0]), p[1]]).reverse(); // reversed, so the section stays on the outer side
  return o;
}
/**
 * Spec of `def` mirrored about its own local X (ax 'x') or Z (ax 'z') plane. The same spec object means
 * symmetric, null means it cannot be mirrored that way; `warn` collects notes.
 */
export function mirrorSpec(def, ax, warn = []) {
  const hook = REGISTRY.mirrorSpec?.[def.kind] || REGISTRY.defKinds[def.kind]?.mirror;
  if (hook) { const r = hook(def, ax); if (r !== undefined) return r; }
  const s = def.spec;
  switch (def.kind) {
    case 'cabinet': return ax === 'x' ? mirrorCabinetSpec(s) : null;
    case 'panel': return mirrorPanelSpec(s, ax);
    case 'worktop': return mirrorWorktopSpec(s, ax);
    case 'accessory': return ax === 'x' ? s : null;
    case 'opening': return null;
    case 'profile': return mirrorProfileSpec(s, ax);
    case 'xform': { const b = mirrorSpec({ ...s.base, id: '' }, ax, warn); return b === s.base.spec ? s : b === null ? null : { ...s, base: { ...s.base, spec: b } }; }
    default:
      if (ax === 'z') return null;
      warn.push(`${def.label || def.name}: ${t('moved, not flipped (no mirror support for this kind)')}`);
      return s;
  }
}

/** Does a built recipe look the same mirrored about the middle of its bbox (X)? Boxes, bars and knobs are compared. */
export function symmetricX(r) {
  const c2 = r.bbox.min[0] + r.bbox.max[0], items = [];
  for (const p of r.prims) {
    let b;
    if (p.t === 'box' && !p.pos && !p.contour) b = [p.min[0], p.min[0] + p.size[0], p.min[1], p.size[1], p.min[2], p.size[2]];
    else if ((p.t === 'cyl' || p.t === 'cone') && p.c) {
      if (p.axis === 'x' || p.axis === '-x') { const x0 = p.axis === 'x' ? p.c[0] : p.c[0] - p.len; b = [x0, x0 + p.len, p.c[1], p.c[2], p.r, p.len]; }
      else b = [p.c[0], p.c[0], p.c[1], p.c[2], p.r, p.len, p.axis];
    } else if (p.t === 'sphere') b = [p.c[0], p.c[0], p.c[1], p.c[2], p.r];
    else return false;
    items.push([p.role, b]);
  }
  const key = (role, b) => `${role}|${b.map((v) => (typeof v === 'number' ? Math.round(v + 1e-6) : v)).join(',')}`;
  const have = new Set(items.map(([role, b]) => key(role, b)));
  const sw = (role) => String(role).replace(/Left|Right/, (x) => (x === 'Left' ? 'Right' : 'Left'));
  return items.every(([role, b]) => { const m = [...b]; m[0] = c2 - b[1]; m[1] = c2 - b[0]; return have.has(key(sw(role), m)); });
}

// ---------------------------------------------------------------- definitions
const specKey = (d) => d.kind + JSON.stringify(d.spec);
function findOrAdd(ctx, def, spec, suffix) {
  const key = def.kind + JSON.stringify(spec);
  for (const d of ctx.model.definitions.values()) if (specKey(d) === key) return d;
  const base = String(def.label || def.name || '').replace(/ \((mirrored|scaled)\)$/, '');
  const label = String(def.label || '').endsWith(` (${suffix})`) ? base : `${base} (${suffix})`;
  return ctx.model.addDefinition({ ...clone(def), id: undefined, spec: clone(spec), label, name: ctx.model.uniqueName(String(def.name || def.code || 'Item').replace(/#\d+$/, '')) });
}
const axisI = (ax) => (ax === 'x' ? 0 : 2);
/** Mirror a definition (recursively for groups) about its local X / Z: { id, c } with c the local plane, or null. */
export function mirrorDefId(ctx, defId, ax) {
  const memo = (ctx.memo ||= new Map()), mk = `${defId}|${ax}`;
  if (memo.has(mk)) return memo.get(mk);
  const { lookup, buildDef } = ctx, def = lookup(defId);
  if (!def) return null;
  const i = axisI(ax);
  let res = null;
  if (def.kind === 'group') {
    const bb = buildDef(def, lookup).bbox, c = (bb.min[i] + bb.max[i]) / 2, children = [];
    for (const ch of def.spec.children) {
      const r = mirrorDefId(ctx, ch.defId, ax);
      if (!r) { ctx.why ||= lookup(ch.defId)?.label || lookup(ch.defId)?.name; memo.set(mk, null); return null; }
      const th = ch.rot * DEG;
      if (ax === 'x') children.push({ ...ch, defId: r.id, pos: [r1(2 * c - ch.pos[0] - 2 * r.c * Math.cos(th)), r1(ch.pos[1] + 2 * r.c * Math.sin(th)), ch.pos[2]], rot: norm(-ch.rot) });
      else children.push({ ...ch, defId: r.id, pos: [ch.pos[0], ch.pos[1], r1(2 * c - ch.pos[2] - 2 * r.c)] });
    }
    const spec = { ...def.spec, children };
    const same = JSON.stringify(spec) === JSON.stringify(def.spec);
    res = { id: same ? def.id : findOrAdd(ctx, def, spec, 'mirrored').id, c };
  } else {
    let spec = mirrorSpec(def, ax, ctx.warnings || []);
    if (spec && spec !== def.spec && def.kind === 'cabinet' && symmetricX(buildDef(def, lookup))) spec = def.spec; // e.g. a 2-door unit: keep it shared
    if (spec === null) { ctx.why ||= def.label || def.name; memo.set(mk, null); return null; }
    const same = spec === def.spec || JSON.stringify(spec) === JSON.stringify(def.spec);
    const nd = same ? def : findOrAdd(ctx, def, spec, 'mirrored');
    const b0 = buildDef(def, lookup).bbox, b1 = buildDef(nd, lookup).bbox;
    res = { id: nd.id, c: (b0.min[i] + b0.max[i] + b1.min[i] + b1.max[i]) / 4 };
  }
  memo.set(mk, res);
  return res;
}

// ---------------------------------------------------------------- instances
const xf = (inst) => { const c = Math.cos(inst.rot * DEG), s = Math.sin(inst.rot * DEG); return (p) => [inst.pos[0] + p[0] * c - p[1] * s, inst.pos[1] + p[0] * s + p[1] * c, inst.pos[2] + p[2]]; };
/** World box of an instance (local bbox rotated about Z). */
export function worldBox(inst, bb) {
  const T = xf(inst), mn = [Infinity, Infinity, inst.pos[2] + bb.min[2]], mx = [-Infinity, -Infinity, inst.pos[2] + bb.max[2]];
  for (const x of [bb.min[0], bb.max[0]]) for (const y of [bb.min[1], bb.max[1]]) { const q = T([x, y, 0]); mn[0] = Math.min(mn[0], q[0]); mx[0] = Math.max(mx[0], q[0]); mn[1] = Math.min(mn[1], q[1]); mx[1] = Math.max(mx[1], q[1]); }
  return { min: mn, max: mx };
}
/** Plane { n: [nx, ny, nz] (unit, horizontal or vertical), o: [x, y, z] }: the reflection of a point. */
export const reflect = (P, p) => { const d = (p[0] - P.o[0]) * P.n[0] + (p[1] - P.o[1]) * P.n[1] + (p[2] - P.o[2]) * P.n[2]; return [p[0] - 2 * d * P.n[0], p[1] - 2 * d * P.n[1], p[2] - 2 * d * P.n[2]]; };
/** New placement of `inst` (definition mirrored, local plane c) so that it equals the reflection of the old one in plane P. */
export function mirroredPlacement(inst, r, P) {
  const vertical = Math.abs(P.n[2]) > 0.5;
  if (vertical) return { pos: [inst.pos[0], inst.pos[1], r1(2 * P.o[2] - inst.pos[2] - 2 * r.c)], rot: inst.rot };
  const nx = P.n[0], ny = P.n[1], th = inst.rot * DEG, c = Math.cos(th), s = Math.sin(th);
  // L = (I − 2nnᵀ) · R(θ) · diag(−1, 1): a rotation; its angle is the new rotation
  const M = [[1 - 2 * nx * nx, -2 * nx * ny], [-2 * nx * ny, 1 - 2 * ny * ny]], RS = [[-c, -s], [-s, c]];
  const L00 = M[0][0] * RS[0][0] + M[0][1] * RS[1][0], L10 = M[1][0] * RS[0][0] + M[1][1] * RS[1][0];
  const q = reflect(P, [inst.pos[0] + 2 * r.c * c, inst.pos[1] + 2 * r.c * s, inst.pos[2]]);
  return { pos: q.map(r1), rot: norm(Math.atan2(L10, L00) / DEG) };
}
/** Normal of a mirror plane given by name. */
export const AXIS_N = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
/** Plane through the selection: where = 'center' | 'min' | 'max' (edge of the selection box along the axis). */
export function selectionPlane(box, axis, where = 'center') {
  const i = { x: 0, y: 1, z: 2 }[axis], o = box.min.map((v, k) => (v + box.max[k]) / 2);
  if (where === 'min') o[i] = box.min[i]; else if (where === 'max') o[i] = box.max[i];
  return { n: AXIS_N[axis], o };
}

/**
 * Mirror instances in plane P (inside a model.op). opts = { copy }. ctx = { model, buildDef, lookup }.
 * Returns { ids, warnings, failed } — failed names an item that cannot be mirrored that way (nothing changed then).
 */
export function mirrorInstances(ctx, ids, P, { copy = false } = {}) {
  const { model } = ctx, ax = Math.abs(P.n[2]) > 0.5 ? 'z' : 'x';
  ctx.warnings = ctx.warnings || [];
  const items = ids.map((id) => model.instances.get(id)).filter((i) => i && !i.locked);
  const plan = [];
  for (const inst of items) {
    const r = mirrorDefId(ctx, inst.defId, ax);
    if (!r) return { ids: [], warnings: ctx.warnings, failed: ctx.why || t('this item') };
    plan.push({ inst, r, place: mirroredPlacement(inst, r, P) });
  }
  const out = [];
  for (const { inst, r, place } of plan) {
    if (copy) { const n = model.addInstance(r.id, place.pos, place.rot, { name: inst.name || '', open: !!inst.open }); out.push(n.id); continue; }
    const old = { pos: [...inst.pos], rot: inst.rot };
    model.updateInstance(inst.id, (i) => { i.defId = r.id; i.pos = place.pos; i.rot = place.rot; });
    retargetAnchors(model, inst.id, old, (p) => reflect(P, p)); // dimensions / labels on it follow the flip
    out.push(inst.id);
  }
  return { ids: out, warnings: ctx.warnings, failed: null };
}

// ---------------------------------------------------------------- scale
const KNOWN_PRIMS = new Set(['box', 'cyl', 'cone', 'sphere', 'torus', 'tube', 'prism', 'sweep']);
const mean = (a, b) => (a + b) / 2;
/** Scale a built recipe by k = [kx, ky, kz] (> 0): primitives keep their type, sizes become real sizes. */
export function scaleBuild(r, k) {
  const K = (p) => p.map((v, i) => v * k[i % 3]), m3 = (k[0] + k[1] + k[2]) / 3;
  const prims = r.prims.map((p0) => {
    const p = clone(p0);
    if (p.t === 'box') {
      p.size = K(p.size); p.min = K(p.min);
      if (p.pos) p.pos = K(p.pos);
      if (p.contour?.pts) { const ax = p.contour.axis === 'x' ? [1, 2] : p.contour.axis === 'z' ? [0, 1] : [0, 2]; p.contour.pts = p.contour.pts.map((q) => [q[0] * k[ax[0]], q[1] * k[ax[1]]]); }
    } else if (p.t === 'cyl' || p.t === 'cone') {
      const a = { x: 0, y: 1, z: 2 }[String(p.axis).replace('-', '')] ?? 2, o = [0, 1, 2].filter((i) => i !== a);
      p.c = K(p.c); p.len *= k[a];
      const kr = mean(k[o[0]], k[o[1]]); p.r *= kr; if (p.r2 != null) p.r2 *= kr;
    } else if (p.t === 'sphere') { p.c = K(p.c); p.r *= m3; }
    else if (p.t === 'torus') { p.c = K(p.c); p.R *= mean(k[0], k[1]); p.r *= m3; }
    else if (p.t === 'tube') { p.pts = p.pts.map(K); p.r *= m3; }
    else if (p.t === 'prism') {
      const ax = p.axis === 'z' ? [0, 1, 2] : [0, 2, 1]; // polygon axes, extrusion axis
      p.pts = p.pts.map((q) => [q[0] * k[ax[0]], q[1] * k[ax[1]]]);
      if (p.holes) p.holes = p.holes.map((h) => h.map((q) => [q[0] * k[ax[0]], q[1] * k[ax[1]]]));
      p.depth *= k[ax[2]];
      if (p.axis === 'z') p.z = (p.z || 0) * k[2]; else p.y = (p.y || 0) * k[1];
      if (p.pos) p.pos = K(p.pos);
    } else if (p.t === 'sweep') {
      if (p.rings) p.rings = p.rings.map((ring) => ring.map(K));
      if (p.hull3) p.hull3 = p.hull3.map(K);
      if (p.min) p.min = K(p.min); if (p.size) p.size = K(p.size);
    }
    return p;
  });
  const movers = (r.movers || []).map((m) => ({ ...m, ...(m.pivot ? { pivot: K(m.pivot) } : {}), ...(m.dx != null ? { dx: m.dx * k[0] } : {}), ...(m.dy != null ? { dy: m.dy * k[1] } : {}) }));
  const bbox = { min: K(r.bbox.min), max: K(r.bbox.max) };
  const parts = (r.parts || []).map((q) => ({ ...q }));
  return { ...r, prims, movers, parts, hardware: r.hardware || [], bbox };
}
const scalable = (r) => r.prims.every((p) => KNOWN_PRIMS.has(p.t));

/** World axis i → local axis of an instance rotated by a multiple of 90° (other angles: nearest). */
const localAxis = (rot, i) => (i === 2 ? 2 : Math.round(norm(rot) / 90) % 2 ? 1 - i : i);
const toLocal = (rot, kw) => { const kl = [1, 1, 1]; for (let i = 0; i < 3; i++) kl[localAxis(rot, i)] = kw[i]; return kl; };

/**
 * Scale one instance by world factors kw about the world point A (stays fixed), inside a model.op.
 * opts.thickness: also scale board / worktop thickness. Returns a note or ''.
 */
export function scaleInstance(ctx, inst, kw, A, opts = {}) {
  const { model, buildDef, lookup } = ctx;
  let def = lookup(inst.defId);
  if (!def || inst.locked) return '';
  const b0 = worldBox(inst, buildDef(def, lookup).bbox), lb = buildDef(def, lookup).bbox;
  const kl = toLocal(inst.rot, kw), size = [0, 1, 2].map((i) => lb.max[i] - lb.min[i]), d = size.map((v, i) => v * kl[i] - v);
  let note = '';
  const own = () => { if (model.usageOf(def.id) > 1) def = model.makeUnique(inst.id); return def; };
  if (def.kind === 'cabinet') {
    own(); const s = def.spec;
    const nw = s.w + d[0], nd = s.d + d[1], nh = s.h + d[2];
    if (Math.min(nw, nd, nh) < 100) note = t('limited to 100 mm minimum');
    s.w = Math.round(Math.max(100, nw)); s.d = Math.round(Math.max(100, nd)); s.h = Math.round(Math.max(100, nh));
  } else if (def.kind === 'panel') {
    own(); const s = def.spec, dims = [s.w, s.d, s.h], thin = dims.indexOf(Math.min(...dims));
    if (!opts.thickness) d[thin] = 0;
    s.w = r1(Math.max(1, s.w + d[0])); s.d = r1(Math.max(1, s.d + d[1])); s.h = r1(Math.max(1, s.h + d[2]));
  } else if (def.kind === 'worktop') {
    own(); const s = def.spec;
    s.w = r1(Math.max(50, s.w + d[0])); s.d = r1(Math.max(50, s.d + d[1]));
    if (opts.thickness && d[2]) s.t = r1(Math.max(6, (s.t || 30) * kl[2]));
  } else if (def.kind === 'group') {
    own();
    const w = resizeGroupDef(def, size.map((v, i) => r1(v * kl[i])), { ...RESIZE_DEFAULTS, anchor: 'min', forceT: !!opts.thickness }, { model, buildDef, lookup });
    if (w.length) note = w.slice(0, 2).join(' · ');
    model.updateDefinition(def.id, () => {});
  } else if (REGISTRY.defKinds[def.kind]?.scale) {
    own(); const ns = REGISTRY.defKinds[def.kind].scale(def, kl);
    if (ns) def.spec = ns;
  } else {
    // fixed-size items (accessories, imported models…): an 'xform' wrapper scales their primitives
    const base = def.kind === 'xform' ? def.spec.base : { kind: def.kind, code: def.code, label: def.label, spec: def.spec };
    const k = def.kind === 'xform' ? def.spec.k.map((v, i) => v * kl[i]) : kl;
    if (!scalable(buildDef({ id: '', ...base }, lookup))) return `${def.label || def.name}: ${t('this kind cannot be scaled')}`;
    const nd = findOrAdd(ctx, { ...def, kind: 'xform' }, { base: clone(base), k: k.map((v) => Math.round(v * 10000) / 10000) }, 'scaled');
    model.updateInstance(inst.id, (i) => { i.defId = nd.id; });
    def = nd;
  }
  // keep A fixed: the new box min sits at A + (old min − A)·k
  const b1 = worldBox(inst, buildDef(def, lookup).bbox);
  const want = [0, 1, 2].map((i) => A[i] + (b0.min[i] - A[i]) * kw[i]);
  model.updateInstance(inst.id, (i) => { i.pos = i.pos.map((v, k) => r1(v + want[k] - b1.min[k])); });
  return note;
}

register.defKind('xform', {
  build(def, lookup) {
    if (!CAT) throw new Error('catalog not loaded yet');
    return scaleBuild(CAT.buildDef({ id: `${def.id}~`, ...def.spec.base }, lookup), def.spec.k);
  },
  describe(def) {
    const b = def.spec.base, k = def.spec.k;
    const inner = CAT ? CAT.describeDef({ id: '', ...b }) : b.label || b.kind;
    return `${inner} · ${t('scaled')} ${k.every((v) => Math.abs(v - k[0]) < 1e-4) ? `×${r1(k[0] * 100) / 100}` : k.map((v) => `×${Math.round(v * 100) / 100}`).join(' ')}`;
  },
  placement(def) { return CAT ? CAT.placementOf({ id: '', ...def.spec.base }) : { place: 'floor' }; },
  mirror(def, ax) { const b = mirrorSpec({ ...def.spec.base, id: '' }, ax); return b === def.spec.base.spec ? def.spec : b === null ? null : { ...def.spec, base: { ...def.spec.base, spec: b } }; },
});

// ---------------------------------------------------------------- app commands
const ctxOf = (app) => ({ model: app.model, buildDef: CAT.buildDef, lookup: (id) => app.model.definitions.get(id), warnings: [] });
const prefs = { copy: false, where: 'center', axis: 'x', thickness: false };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('profin-mirror') || '{}')); } catch { /* storage unavailable */ }
const savePrefs = () => { try { localStorage.setItem('profin-mirror', JSON.stringify(prefs)); } catch { /* storage unavailable */ } };

/** Mirror the selection: axis 'x' | 'y' | 'z' or a plane { n, o }; where 'center' | 'min' | 'max'. */
export async function mirrorSelection(app, { axis = 'x', where = 'center', copy = false, plane = null } = {}) {
  await catalog();
  const M = app.model, sel = M.selected().filter((i) => !i.locked);
  if (!sel.length) { app.toast(t('Select what you want to mirror first.')); return null; }
  const box = app.viewer.selectionBounds(sel.map((i) => i.id));
  // everything selected (Select all): flip about the middle of the room, so units stay against its walls
  const all = [...M.instances.values()].filter((i) => !i.locked && !i.hidden).every((i) => M.selection.has(i.id));
  const P = plane || (where === 'center' && axis !== 'z' && all && M.room.walls?.length ? roomPlane(M.room, axis) : selectionPlane(box, axis, where));
  const ctx = ctxOf(app);
  let res = null;
  try {
    M.op(copy ? 'Mirror copy' : 'Mirror', () => {
      res = mirrorInstances(ctx, sel.map((i) => i.id), P, { copy });
      if (res.failed) throw Object.assign(new Error('cannot'), { failed: res.failed });
    });
  } catch (e) {
    if (e.failed) { app.toast(`${e.failed}: ${t(Math.abs(P.n[2]) > 0.5 ? 'cannot be turned upside down — only boards and groups of boards can.' : 'cannot be mirrored.')}`); return null; }
    throw e;
  }
  M.select(res.ids);
  const flips = res.ids.length;
  app.toast(`${copy ? t('Mirrored copy') : t('Mirrored')} · ${flips} ${t(flips === 1 ? 'item' : 'items')}${res.warnings.length ? ` · ${res.warnings.slice(0, 2).join(' · ')}` : ''}`);
  return res;
}

// ---------------------------------------------------------------- mirror a run, or the whole kitchen (roadmap item 33)
/** The walls' bounding box. */
export function roomBox(room) {
  const xs = room.walls.flatMap((w) => [w.a[0], w.b[0]]), ys = room.walls.flatMap((w) => [w.a[1], w.b[1]]);
  return { min: [Math.min(...xs), Math.min(...ys), 0], max: [Math.max(...xs), Math.max(...ys), room.height || 2600] };
}
/** Vertical plane through the middle of the room: axis 'x' = left ↔ right, 'y' = front ↔ back. */
export const roomPlane = (room, axis = 'x') => selectionPlane(roomBox(room), axis, 'center');
const near2 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 3;
/** Where each wall lands when the room is reflected in P: wallId → { id, reversed } — null when the room is not symmetric. */
export function wallMap(room, P) {
  const out = {};
  for (const w of room.walls) {
    const a = reflect(P, [...w.a, 0]), b = reflect(P, [...w.b, 0]);
    const m = room.walls.find((x) => (near2(x.a, b) && near2(x.b, a)) || (near2(x.a, a) && near2(x.b, b)));
    if (!m) return null;
    out[w.id] = { id: m.id, reversed: near2(m.a, b) };
  }
  return out;
}
/** Windows and doors reflected onto the matching walls (inside an op). */
function mirrorOpenings(room, P, map) {
  for (const o of room.openings || []) {
    const w = room.walls.find((x) => x.id === o.wall), m = map[o.wall];
    if (!w || !m) continue;
    const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    o.wall = m.id;
    if (m.reversed) o.at = r1(L - o.at - o.w);
    for (const k of ['hinge', 'hand', 'swing', 'side']) if (LR[o[k]]) o[k] = LR[o[k]];
  }
}
/** Mirror instance ids in plane P as one step; `also(model)` runs inside the same op. */
async function mirrorIds(app, ids, P, label, also) {
  await catalog();
  const M = app.model, ctx = ctxOf(app);
  let res = null;
  try {
    M.op(label, () => {
      res = mirrorInstances(ctx, ids, P, {});
      if (res.failed) throw Object.assign(new Error('cannot'), { failed: res.failed });
      also?.(M);
    });
  } catch (e) {
    if (e.failed) { app.toast(`${e.failed}: ${t('cannot be mirrored.')}`); return null; }
    throw e;
  }
  return res;
}

/** The whole kitchen left ↔ right (axis 'x') or front ↔ back ('y') about the middle of the room; a symmetric room
 *  also gets its windows and doors mirrored (opts.openings, default on), so the plan is the mirrored flat's. */
export async function mirrorKitchen(app, { axis = 'x', openings = true } = {}) {
  const M = app.model;
  if (!M.room.walls?.length) { app.toast(t('Draw or create a room first.')); return null; }
  const ids = [...M.instances.values()].filter((i) => !i.locked).map((i) => i.id);
  if (!ids.length) { app.toast(t('There is nothing to mirror.')); return null; }
  const P = roomPlane(M.room, axis), map = wallMap(M.room, P);
  const res = await mirrorIds(app, ids, P, t('Mirror kitchen'), (model) => { if (openings && map) model.updateRoom((r) => mirrorOpenings(r, P, map)); });
  if (!res) return null;
  M.select(res.ids);
  app.toast(`${t('Kitchen mirrored')} · ${res.ids.length} ${t('items')}${map ? (openings && M.room.openings?.length ? ` · ${t('windows and doors too')}` : '') : ` · ${t('the room is not symmetric: check the units at the walls')}`}${res.warnings.length ? ` · ${res.warnings.slice(0, 2).join(' · ')}` : ''}`);
  return { ...res, symmetric: !!map };
}

/** Everything along the wall of the selected unit's run (both heights, worktops, appliances, hood) mirrored about the
 *  middle of the run, as one step. */
export async function mirrorRun(app, id = app.model.selected()[0]?.id) {
  const M = app.model, R = await import('./runs.js');
  const run = id && R.runOf(app, id);
  if (!run) { app.toast(t('Select a unit standing in a run along a wall first.')); return null; }
  const w = run.wall, runs = R.runsOf(app).filter((r) => r.wall === w);
  const s0 = Math.min(...runs.flatMap((r) => r.items.map((i) => i.s0))), s1 = Math.max(...runs.flatMap((r) => r.items.map((i) => i.s1)));
  const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], L = Math.hypot(dx, dy) || 1, u = [dx / L, dy / L], n = [-u[1], u[0]];
  const ids = [];
  for (const inst of M.instances.values()) {
    if (inst.locked || inst.hidden) continue;
    const b = app.viewer.selectionBounds([inst.id]);
    if (!b || !Number.isFinite(b.min[0])) continue;
    const c = [(b.min[0] + b.max[0]) / 2 - w.a[0], (b.min[1] + b.max[1]) / 2 - w.a[1]];
    const s = c[0] * u[0] + c[1] * u[1], off = c[0] * n[0] + c[1] * n[1];
    if (off < 40 && off > -800 && s > s0 - 1 && s < s1 + 1) ids.push(inst.id);
  }
  const mid = (s0 + s1) / 2, P = { n: [u[0], u[1], 0], o: [w.a[0] + u[0] * mid, w.a[1] + u[1] * mid, 0] };
  const res = await mirrorIds(app, ids, P, t('Mirror run'));
  if (!res) return null;
  M.select(res.ids);
  app.toast(`${t('Run mirrored')} · ${res.ids.length} ${t('items')}${res.warnings.length ? ` · ${res.warnings.slice(0, 2).join(' · ')}` : ''}`);
  return res;
}

/** Scale the selection by world factors k about the anchor fraction f of the selection box (0 = min, 1 = max). */
export async function scaleSelection(app, k, { f = [0, 0, 0], thickness = prefs.thickness } = {}) {
  await catalog();
  const M = app.model, sel = M.selected().filter((i) => !i.locked);
  if (!sel.length) { app.toast(t('Select what you want to scale first.')); return null; }
  if (k.some((v) => !(v > 0.01) || v > 100)) { app.toast(t('Scale factors must be between 0.01 and 100.')); return null; }
  const box = app.viewer.selectionBounds(sel.map((i) => i.id));
  const A = [0, 1, 2].map((i) => box.min[i] + (box.max[i] - box.min[i]) * f[i]);
  const ctx = ctxOf(app), notes = [];
  M.op('Scale', () => { for (const inst of sel) { const n = scaleInstance(ctx, inst, k, A, { thickness }); if (n) notes.push(n); } });
  M.select(sel.map((i) => i.id));
  const nb = app.viewer.selectionBounds(sel.map((i) => i.id));
  app.toast(`${t('Scaled')} → ${nb.max.map((v, i) => Math.round(v - nb.min[i])).join(' × ')} mm${notes.length ? ` · ${notes.slice(0, 2).join(' · ')}` : ''}`);
  return { notes };
}

/** Parse Measurements input for scaling: "1.5", "1,2,1" (factors) or "1200,600,720mm" (sizes). */
export function parseScale(text, size, axis = null) {
  const mm = /mm/i.test(text);
  const v = text.replace(/mm/gi, '').split(/[;,x×\s]+/).filter(Boolean).map(Number);
  if (!v.length || v.some((x) => !(x > 0))) return null;
  if (mm) {
    if (v.length === 1) { const i = axis ?? 0, k = v[0] / (size[i] || 1); return axis == null ? [k, k, k] : [0, 1, 2].map((j) => (j === i ? k : 1)); }
    return [0, 1, 2].map((i) => (v[i] ? v[i] / (size[i] || 1) : 1));
  }
  if (v.length === 1) return axis == null ? [v[0], v[0], v[0]] : [0, 1, 2].map((j) => (j === axis ? v[0] : 1));
  return [0, 1, 2].map((i) => v[i] || 1);
}

// ---------------------------------------------------------------- scale tool (grips)
let tool = null;
export function scaleTool(app) {
  const V = app.viewer, box = V?.container;
  if (!HAS_DOM || !box) return null;
  tool?.stop();
  if (!app.model.selected().length) { app.toast(t('Select what you want to scale first.')); return null; }
  V.setTool('select');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5');
  const tip = document.createElement('div');
  tip.className = 'floating';
  box.append(svg, tip);
  const st = { drag: null, k: null, axis: null, raf: 0, done: false };
  const vec = () => V.root.position.clone(); // a THREE.Vector3 to project through (no THREE import needed)
  const P = (p) => V.project(vec().set(p[0], p[1], p[2]));
  const B = () => { const ids = app.model.selected().map((i) => i.id); return ids.length ? V.selectionBounds(ids) : null; };
  const grips = (b) => {
    const out = [], c = b.min.map((v, i) => (v + b.max[i]) / 2);
    for (let i = 0; i < 3; i++) for (const s of [0, 1]) { const p = [...c]; p[i] = s ? b.max[i] : b.min[i]; out.push({ face: i, side: s, p }); }
    for (const sx of [0, 1]) for (const sy of [0, 1]) for (const sz of [0, 1]) out.push({ corner: [sx, sy, sz], p: [sx ? b.max[0] : b.min[0], sy ? b.max[1] : b.min[1], sz ? b.max[2] : b.min[2]] });
    return out;
  };
  const boxLines = (b, cls) => {
    const C = []; for (const z of [b.min[2], b.max[2]]) for (const [x, y] of [[b.min[0], b.min[1]], [b.max[0], b.min[1]], [b.max[0], b.max[1]], [b.min[0], b.max[1]]]) C.push(P([x, y, z]));
    const E = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    return E.map(([a, e]) => (C[a] && C[e] ? `<line x1="${C[a][0]}" y1="${C[a][1]}" x2="${C[e][0]}" y2="${C[e][1]}" class="${cls}"/>` : '')).join('');
  };
  const scaled = (b, k, f) => { const A = b.min.map((v, i) => v + (b.max[i] - v) * f[i]); return { min: b.min.map((v, i) => A[i] + (v - A[i]) * k[i]), max: b.max.map((v, i) => A[i] + (v - A[i]) * k[i]) }; };
  const draw = () => {
    if (st.done) return;
    const b = B();
    if (!b) { svg.innerHTML = ''; return; }
    let h = '<style>.sg{stroke:#0f6e6a;stroke-width:1;stroke-dasharray:4 3}.sn{stroke:#e0742a;stroke-width:1.6}</style>' + boxLines(b, 'sg');
    for (const g of grips(b)) { const s = P(g.p); if (s) h += g.corner ? `<rect x="${s[0] - 4}" y="${s[1] - 4}" width="8" height="8" fill="#fff" stroke="#0f6e6a" stroke-width="1.5"/>` : `<circle cx="${s[0]}" cy="${s[1]}" r="5" fill="#0f6e6a" stroke="#fff" stroke-width="1.5"/>`; }
    if (st.drag && st.k) {
      const nb = scaled(b, st.k, st.drag.f);
      h += boxLines(nb, 'sn');
      const s = P(nb.max);
      if (s) h += `<text x="${s[0] + 8}" y="${s[1] - 8}" font-size="12" font-weight="600" fill="#e0742a" stroke="#fff" stroke-width="3" paint-order="stroke">${nb.max.map((v, i) => Math.round(v - nb.min[i])).join(' × ')} mm${st.drag.corner ? ` · ×${Math.round(st.k[0] * 100) / 100}` : ''}</text>`;
    }
    svg.innerHTML = h;
    tip.textContent = t('Scale: drag a grip (corner = uniform) · or type 1.5 · 1,2,1 · 1200,600,720mm in Measurements + Enter · Esc to finish');
  };
  const loop = () => { draw(); st.raf = requestAnimationFrame(loop); };
  const local = (e) => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function onDown(e) {
    if (e.button !== 0) return;
    const b = B(); if (!b) return;
    const m = local(e);
    let best = null, bd = 10;
    for (const g of grips(b)) { const s = P(g.p); if (!s) continue; const dd = Math.hypot(s[0] - m[0], s[1] - m[1]); if (dd < bd) { bd = dd; best = g; } }
    if (!best) return;
    e.stopPropagation(); e.preventDefault();
    const size = b.max.map((v, i) => v - b.min[i]);
    if (best.corner) {
      const f = best.corner.map((s) => 1 - s), opp = P(b.min.map((v, i) => (f[i] ? b.max[i] : v))), gs = P(best.p);
      st.drag = { corner: true, f, opp, d0: Math.hypot(gs[0] - opp[0], gs[1] - opp[1]) || 1 };
    } else {
      const i = best.face, f = [0, 0, 0]; f[i] = best.side ? 0 : 1;
      const a = P(best.p), q = [...best.p]; q[i] += best.side ? 100 : -100; const e2 = P(q);
      st.drag = { face: i, f, a, dir: e2 && a ? [e2[0] - a[0], e2[1] - a[1]] : [1, 0], m0: m, size };
    }
    st.axis = best.corner ? null : best.face;
    st.k = [1, 1, 1];
  }
  function onMove(e) {
    if (!st.drag) return;
    e.stopPropagation();
    const m = local(e), D = st.drag;
    if (D.corner) { const k = Math.max(0.05, Math.round((Math.hypot(m[0] - D.opp[0], m[1] - D.opp[1]) / D.d0) * 100) / 100); st.k = [k, k, k]; }
    else {
      const L2 = D.dir[0] ** 2 + D.dir[1] ** 2 || 1, mmv = (((m[0] - D.m0[0]) * D.dir[0] + (m[1] - D.m0[1]) * D.dir[1]) / L2) * 100;
      const g = V.snap?.enabled ? V.snap.grid : 1, ns = Math.max(10, Math.round((D.size[D.face] + mmv) / g) * g), k = [1, 1, 1];
      k[D.face] = ns / (D.size[D.face] || 1); st.k = k;
    }
    app.status(`${t('Scale')} ${st.k.map((v) => `×${Math.round(v * 100) / 100}`).join(' ')}`, st.k[st.axis ?? 0]);
    draw();
  }
  async function onUp(e) {
    if (!st.drag) return;
    e.stopPropagation();
    const D = st.drag, k = st.k;
    st.drag = null; st.k = null;
    if (k && k.some((v) => Math.abs(v - 1) > 1e-3)) await scaleSelection(app, k, { f: D.f });
    draw();
  }
  function onKey(e) {
    if (e.key === 'Escape' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) { e.stopImmediatePropagation(); e.preventDefault(); stop(); app.status('Ready.'); return; }
    if (e.key === 'Enter' && e.target?.id === 'vcb') {
      const b = B(); if (!b) return;
      const k = parseScale(e.target.value, b.max.map((v, i) => v - b.min[i]), st.axis);
      e.stopImmediatePropagation(); e.preventDefault(); e.target.blur();
      if (!k) return app.toast(t('Type a factor (1.5), factors (1,2,1) or sizes (1200,600,720mm).'));
      scaleSelection(app, k).then(draw);
    }
  }
  function stop() {
    st.done = true; cancelAnimationFrame(st.raf); svg.remove(); tip.remove();
    box.removeEventListener('pointerdown', onDown, true); window.removeEventListener('pointermove', onMove, true); window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('keydown', onKey, true);
    if (tool === api) tool = null;
  }
  box.addEventListener('pointerdown', onDown, true);
  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('keydown', onKey, true);
  const api = { stop, draw, state: st, grips: () => { const b = B(); return b ? grips(b).map((g) => ({ ...g, s: P(g.p) })) : []; } };
  tool = api;
  loop();
  app.status(t('Scale: drag a grip or type a factor in Measurements.'), '');
  return api;
}

/** Pick a face in the viewport and use its plane as the mirror (vertical faces → plan mirror, horizontal → upside down). */
function pickMirrorPlane(app, opts) {
  const V = app.viewer, box = V.container;
  const tip = document.createElement('div');
  tip.className = 'floating';
  tip.textContent = t('Click a face or wall to mirror across it · Esc to cancel');
  box.append(tip);
  let down = null;
  const stop = () => { tip.remove(); box.removeEventListener('pointerdown', onDown, true); box.removeEventListener('pointerup', onUp, true); window.removeEventListener('keydown', onKey, true); };
  function onDown(e) { down = { x: e.clientX, y: e.clientY }; }
  function onUp(e) {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) { down = null; return; }
    down = null; e.stopPropagation();
    V.setPointer(e);
    const hit = V.hits([V.content, V.roomGroup])[0];
    if (!hit) return;
    const { p, n } = V.toModel(hit);
    if (!n) return;
    stop();
    const vertical = Math.abs(n.z) > 0.7, L = Math.hypot(n.x, n.y) || 1;
    const plane = vertical ? { n: [0, 0, 1], o: [p.x, p.y, p.z] } : { n: [n.x / L, n.y / L, 0], o: [p.x, p.y, p.z] };
    // snap an almost-axis normal onto the axis
    if (!vertical) for (const i of [0, 1]) if (Math.abs(plane.n[i]) > 0.996) { plane.n = i ? [0, Math.sign(plane.n[1]), 0] : [Math.sign(plane.n[0]), 0, 0]; }
    mirrorSelection(app, { ...opts, plane });
  }
  function onKey(e) { if (e.key === 'Escape') { e.stopImmediatePropagation(); stop(); } }
  box.addEventListener('pointerdown', onDown, true);
  box.addEventListener('pointerup', onUp, true);
  window.addEventListener('keydown', onKey, true);
}

function mirrorDialog(app) {
  if (!app.model.selected().length) return app.toast(t('Select what you want to mirror first.'));
  const o = (v, l, c) => `<option value="${v}" ${v === c ? 'selected' : ''}>${l}</option>`;
  const body = app.modal(t('Mirror / flip'), `<p class="hint" style="margin-top:12px">${t('Cabinets flip their handing (hinges, corner side, end panels, handles); boards and groups mirror geometrically.')}</p>
    <div class="fields">
      <label class="f"><span>${t('Mirror plane')}</span><select data-ms="where">${o('center', t('Through the middle (flip in place)'), prefs.where)}${o('max', t('At the right / back / top edge'), prefs.where)}${o('min', t('At the left / front / bottom edge'), prefs.where)}</select></label>
      <label class="check"><input type="checkbox" data-ms="copy" ${prefs.copy ? 'checked' : ''}/> ${t('Make a mirrored copy')}</label>
    </div>
    <div class="btn-row"><button class="btn primary" data-ms-axis="x">⇆ ${t('Left ↔ right')}</button><button class="btn" data-ms-axis="y">⇅ ${t('Front ↔ back')}</button><button class="btn" data-ms-axis="z">${t('Upside down')}</button><button class="btn" data-ms-pick>${t('Pick a face…')}</button></div>`, { narrow: true });
  body.onclick = (e) => {
    const a = e.target.closest('[data-ms-axis]'), pk = e.target.closest('[data-ms-pick]');
    if (!a && !pk) return;
    prefs.where = body.querySelector('[data-ms="where"]').value; prefs.copy = body.querySelector('[data-ms="copy"]').checked; savePrefs();
    app.closeModal();
    if (pk) return pickMirrorPlane(app, { copy: prefs.copy });
    prefs.axis = a.dataset.msAxis; savePrefs();
    mirrorSelection(app, { axis: prefs.axis, where: prefs.where, copy: prefs.copy });
  };
}

register.command('ms-mirror', (app) => mirrorDialog(app), { menu: 'tools', label: 'Mirror / flip…', group: 'Modelling', desc: 'Mirror the selection across a plane, in place or as a copy; cabinets swap their handing' });
register.command('mirror-kitchen', (app) => mirrorKitchen(app, { axis: 'x' }), { menu: 'tools', label: 'Mirror the whole kitchen', group: 'Modelling', desc: 'Left ↔ right about the middle of the room: units swap their handing, worktops follow; a symmetric room gets its windows and doors mirrored too' });
register.command('mirror-run', (app) => mirrorRun(app), { menu: 'tools', label: 'Mirror run', group: 'Modelling', desc: 'Mirror everything along the wall of the selected unit about the middle of its run' });
register.command('ms-flip-x', (app) => mirrorSelection(app, { axis: 'x', where: 'center' }));
register.command('ms-flip-y', (app) => mirrorSelection(app, { axis: 'y', where: 'center' }));
register.command('ms-mirror-copy-x', (app) => mirrorSelection(app, { axis: 'x', where: 'max', copy: true }));
register.command('ms-scale', (app) => scaleTool(app), { menu: 'tools', label: 'Scale…', group: 'Modelling', desc: 'Scale groups, boards, units and accessories by grips or typed factors / sizes' });
register.command('ms-scale-thick', (app) => { prefs.thickness = !prefs.thickness; savePrefs(); app.toast(t(prefs.thickness ? 'Scale changes board thickness too.' : 'Scale keeps board thickness.')); app.ui?.renderInspector?.(); });

register.inspector({
  id: 'ms-tools', title: 'Mirror & scale', kinds: { includes: () => true },
  applies: () => true,
  html: () => `<div class="btn-row"><button class="btn" data-act="ms-flip-x" title="Flip left ↔ right in place">⇆ ${t('Flip')}</button><button class="btn" data-act="ms-mirror-copy-x" title="Mirrored copy to the right">⇆ ${t('Mirror copy')}</button><button class="btn" data-act="ms-mirror">${t('Mirror…')}</button><button class="btn" data-act="ms-scale">⤡ ${t('Scale…')}</button></div>
    <label class="check"><input type="checkbox" ${prefs.thickness ? 'checked' : ''} onclick="window.app?.cmd('ms-scale-thick')"/> ${t('Scale board thickness too')}</label>`,
});

register.sq({
  'Mirror the whole kitchen': 'Pasqyro gjithë kuzhinën', 'Mirror run': 'Pasqyro rreshtin', 'Mirror kitchen': 'Pasqyro kuzhinën', 'Kitchen mirrored': 'Kuzhina u pasqyrua', 'Run mirrored': 'Rreshti u pasqyrua',
  'windows and doors too': 'edhe dritaret dhe dyert', 'the room is not symmetric: check the units at the walls': 'dhoma nuk është simetrike: kontrollo elementet te muret',
  'Draw or create a room first.': 'Vizato ose krijo fillimisht një dhomë.', 'There is nothing to mirror.': 'Nuk ka asgjë për të pasqyruar.',
  'Select a unit standing in a run along a wall first.': 'Zgjidh fillimisht një element që qëndron në një rresht përgjatë murit.',
  'Left ↔ right about the middle of the room: units swap their handing, worktops follow; a symmetric room gets its windows and doors mirrored too': 'Majtas ↔ djathtas rreth mesit të dhomës: elementet ndërrojnë anën, pllakat e punës ndjekin; në një dhomë simetrike pasqyrohen edhe dritaret dhe dyert',
  'Mirror everything along the wall of the selected unit about the middle of its run': 'Pasqyro gjithçka përgjatë murit të elementit të zgjedhur rreth mesit të rreshtit',
  'Mirror / flip…': 'Pasqyro / kthe…', 'Mirror / flip': 'Pasqyro / kthe', 'Scale…': 'Shkallëzo…', Scale: 'Shkallëzo', 'Mirror & scale': 'Pasqyrim & shkallëzim',
  Flip: 'Kthe', 'Mirror copy': 'Kopje e pasqyruar', 'Mirror…': 'Pasqyro…', 'Scale board thickness too': 'Shkallëzo edhe trashësinë e pllakës',
  'Mirror the selection across a plane, in place or as a copy; cabinets swap their handing': 'Pasqyro zgjedhjen përmes një rrafshi, në vend ose si kopje; elementet ndërrojnë anën e hapjes',
  'Scale groups, boards, units and accessories by grips or typed factors / sizes': 'Shkallëzo grupe, pllaka, elemente dhe aksesorë me doreza ose me faktorë / përmasa të shkruara',
  'Cabinets flip their handing (hinges, corner side, end panels, handles); boards and groups mirror geometrically.': 'Elementet ndërrojnë anën (menteshat, anën e këndit, panelet fundore, dorezat); pllakat dhe grupet pasqyrohen gjeometrikisht.',
  'Mirror plane': 'Rrafshi i pasqyrimit', 'Through the middle (flip in place)': 'Në mes (kthe në vend)', 'At the right / back / top edge': 'Te skaji djathtas / prapa / lart', 'At the left / front / bottom edge': 'Te skaji majtas / përpara / poshtë',
  'Make a mirrored copy': 'Bëj një kopje të pasqyruar', 'Left ↔ right': 'Majtas ↔ djathtas', 'Front ↔ back': 'Përpara ↔ prapa', 'Upside down': 'Përmbys', 'Pick a face…': 'Zgjidh një faqe…',
  'Click a face or wall to mirror across it · Esc to cancel': 'Kliko një faqe ose mur për të pasqyruar përmes tij · Esc për të anuluar',
  'Select what you want to mirror first.': 'Zgjidh fillimisht atë që do të pasqyrosh.', 'Select what you want to scale first.': 'Zgjidh fillimisht atë që do të shkallëzosh.',
  'Mirrored copy': 'Kopje e pasqyruar', Mirrored: 'U pasqyrua', item: 'element', items: 'elemente', Scaled: 'U shkallëzua', scaled: 'i shkallëzuar',
  'cannot be turned upside down — only boards and groups of boards can.': 'nuk mund të përmbyset — vetëm pllakat dhe grupet e pllakave.', 'cannot be mirrored.': 'nuk mund të pasqyrohet.',
  'moved, not flipped (no mirror support for this kind)': 'u zhvendos, nuk u pasqyrua (ky lloj nuk mbështet pasqyrimin)', 'this item': 'ky element',
  'limited to 100 mm minimum': 'kufizuar në minimumi 100 mm', 'this kind cannot be scaled': 'ky lloj nuk mund të shkallëzohet',
  'Scale factors must be between 0.01 and 100.': 'Faktorët e shkallëzimit duhet të jenë mes 0.01 dhe 100.',
  'Scale: drag a grip (corner = uniform) · or type 1.5 · 1,2,1 · 1200,600,720mm in Measurements + Enter · Esc to finish': 'Shkallëzim: tërhiq një dorezë (këndi = njëtrajtshëm) · ose shkruaj 1.5 · 1,2,1 · 1200,600,720mm te Matjet + Enter · Esc për të mbaruar',
  'Scale: drag a grip or type a factor in Measurements.': 'Shkallëzim: tërhiq një dorezë ose shkruaj një faktor te Matjet.',
  'Type a factor (1.5), factors (1,2,1) or sizes (1200,600,720mm).': 'Shkruaj një faktor (1.5), faktorë (1,2,1) ose përmasa (1200,600,720mm).',
  'Scale changes board thickness too.': 'Shkallëzimi ndryshon edhe trashësinë e pllakës.', 'Scale keeps board thickness.': 'Shkallëzimi mban trashësinë e pllakës.',
});

if (HAS_DOM) REGISTRY.onStart.push((app) => { app.mirrorScale = { mirrorSelection: (o) => mirrorSelection(app, o), scaleSelection: (k, o) => scaleSelection(app, k, o), scaleTool: () => scaleTool(app) }; });
