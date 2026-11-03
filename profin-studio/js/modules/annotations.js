// Dimensions, leader labels and free text in the 3D view (team T, "free design" round).
//
// Stored in model.annotations (undo / save with the project); section planes share that array (type
// 'section', js/modules/sections.js). Points picked on a unit / board / group are attached to that
// instance (local coordinates), so the annotation follows when it is moved, rotated or mirrored.
// Drawn as an SVG overlay through viewer.project() — no viewer.js changes (pick-tool.js pattern).
// All annotations sit on the "Dimensions" tag. Horizontal dimensions also print on the floor plan and
// dimensions parallel to a wall on its elevation (REGISTRY.sheetAnnotations, used by js/ui/drawings.js).
//
// Item formats (all mm, model axes):
//   anchor  = { p: [x, y, z], inst?: instanceId, lp?: [x, y, z] (instance-local) }
//   { id, type: 'dim',   a: anchor, b: anchor, off: [x, y, z], frame?: instanceId (off is local to it), text? }
//   { id, type: 'label', a: anchor, off: [x, y, z], frame?, text }
//   { id, type: 'text',  a: anchor, text, size? }

import { REGISTRY, register } from '../core/registry.js';
import { TAGS, uid } from '../core/model.js';
import { getLang } from '../ui/i18n.js';

const HAS_DOM = typeof document !== 'undefined';
const DEG = Math.PI / 180;
const r1 = (v) => Math.round(v * 10) / 10;
const t = (s) => (getLang() === 'sq' ? REGISTRY.sq[s] ?? s : s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const TAG = 'Dimensions';
if (!TAGS.includes(TAG)) TAGS.push(TAG);

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a) || 1; return mul(a, 1 / l); };

// ---------------------------------------------------------------- frames & anchors
const toWorld = (pl, p) => { const c = Math.cos(pl.rot * DEG), s = Math.sin(pl.rot * DEG); return [pl.pos[0] + p[0] * c - p[1] * s, pl.pos[1] + p[0] * s + p[1] * c, pl.pos[2] + p[2]]; };
const toLocal = (pl, p) => { const c = Math.cos(pl.rot * DEG), s = Math.sin(pl.rot * DEG), dx = p[0] - pl.pos[0], dy = p[1] - pl.pos[1]; return [dx * c + dy * s, -dx * s + dy * c, p[2] - pl.pos[2]]; };
const dirWorld = (pl, v) => { const c = Math.cos(pl.rot * DEG), s = Math.sin(pl.rot * DEG); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]]; };
const dirLocal = (pl, v) => { const c = Math.cos(pl.rot * DEG), s = Math.sin(pl.rot * DEG); return [v[0] * c + v[1] * s, -v[0] * s + v[1] * c, v[2]]; };
/** Anchor at world point p, attached to instance `inst` when given. */
export function anchor(model, p, inst = null) {
  const i = inst && model.instances.get(inst);
  return i ? { p: p.map(r1), inst, lp: toLocal(i, p).map(r1) } : { p: p.map(r1) };
}
export function anchorWorld(model, A) {
  const i = A?.inst && model.instances.get(A.inst);
  return i && A.lp ? toWorld(i, A.lp) : A?.p || [0, 0, 0];
}
/** Offset vector of an item in world axes. */
export function offWorld(model, it) {
  const f = it.frame && model.instances.get(it.frame);
  return f ? dirWorld(f, it.off || [0, 0, 0]) : it.off || [0, 0, 0];
}
const anchorsOf = (it) => [it.a, it.b].filter(Boolean);
/**
 * After an instance was transformed in place (mirror): keep its annotations on the same physical spot.
 * old = { pos, rot } before; map(worldPoint) → new world point. Call inside the same model.op.
 */
export function retargetAnchors(model, instId, old, map) {
  const inst = model.instances.get(instId);
  if (!inst) return;
  for (const it of model.annotations || []) {
    if (it.type === 'section') continue;
    let touched = false;
    const a0 = it.a ? (it.a.inst === instId && it.a.lp ? toWorld(old, it.a.lp) : anchorWorld(model, it.a)) : null;
    for (const A of anchorsOf(it)) {
      if (A.inst !== instId || !A.lp) continue;
      const w = map(toWorld(old, A.lp));
      A.p = w.map(r1); A.lp = toLocal(inst, w).map(r1); touched = true;
    }
    if (touched && it.off && a0) {
      const offW = it.frame === instId ? dirWorld(old, it.off) : it.frame ? offWorld(model, it) : it.off;
      const nOff = sub(map(add(a0, offW)), map(a0));
      it.off = (it.frame === instId ? dirLocal(inst, nOff) : it.frame ? dirLocal(model.instances.get(it.frame), nOff) : nOff).map(r1);
    }
  }
}
/** Keep the stored world points current and detach anchors whose instance is gone (runs after every op / undo). */
export function refreshAnchors(model) {
  // like SketchUp: an annotation whose every anchored point sat on now-erased units goes with them
  // (undo brings both back, since annotations are part of the undo snapshot)
  if (model.annotations?.length) model.annotations = model.annotations.filter((it) => {
    if (it.type === 'section') return true;
    const anchored = anchorsOf(it).filter((A) => A.inst);
    return !anchored.length || anchored.some((A) => model.instances.has(A.inst));
  });
  for (const it of model.annotations || []) {
    if (it.type === 'section') continue;
    for (const A of anchorsOf(it)) {
      if (!A.inst) continue;
      const i = model.instances.get(A.inst);
      if (i && A.lp) A.p = toWorld(i, A.lp).map(r1);
      else { delete A.inst; delete A.lp; }
    }
    if (it.frame && !model.instances.has(it.frame)) { delete it.frame; } // off stays as it was last seen in world axes? (local value kept: harmless for rot 0)
  }
}

// ---------------------------------------------------------------- creation helpers (inside model.op)
export function addDim(model, a, b, off, frame = null) {
  const it = { id: uid('A'), type: 'dim', a, b, off: off.map(r1), tag: TAG };
  if (frame) it.frame = frame;
  model.annotations.push(it);
  return it;
}
/** Width, height and depth dimensions of an instance, attached to it (quick "dimension this"). */
export function dimsForInstance(model, inst, bbox, gap = 150) {
  const { min: n, max: x } = bbox, A = (p) => ({ p: toWorld(inst, p).map(r1), inst: inst.id, lp: p.map(r1) });
  const out = [];
  if (x[0] - n[0] > 1) out.push(addDim(model, A([n[0], n[1], x[2]]), A([x[0], n[1], x[2]]), [0, 0, gap], inst.id));
  if (x[2] - n[2] > 1) out.push(addDim(model, A([n[0], n[1], n[2]]), A([n[0], n[1], x[2]]), [-gap, 0, 0], inst.id));
  if (x[1] - n[1] > 1) out.push(addDim(model, A([x[0], n[1], x[2]]), A([x[0], x[1], x[2]]), [0, 0, gap], inst.id));
  return out;
}

// ---------------------------------------------------------------- 2D sheets (plan / elevations)
/** Paper offset of a dimension for drawkit's dim(): signed distance of P(a + off) from the line P(a)P(b). */
function paperOff(pa, pb, po) {
  const dx = pb[0] - pa[0], dy = pb[1] - pa[1], L = Math.hypot(dx, dy) || 1;
  return ((po[0] - pa[0]) * -dy + (po[1] - pa[1]) * dx) / L;
}
REGISTRY.sheetAnnotations = {
  /** Floor plan: horizontal dimensions. P(world [x, y]) → paper. */
  plan(model, { P, dim }) {
    if (model.tags?.[TAG] === false) return '';
    let g = '';
    for (const it of model.annotations || []) {
      if (it.type !== 'dim') continue;
      const a = anchorWorld(model, it.a), b = anchorWorld(model, it.b), o = offWorld(model, it);
      if (Math.abs(a[2] - b[2]) > 1 || Math.hypot(b[0] - a[0], b[1] - a[1]) < 1) continue; // horizontal measurements (a vertical offset gets a standard paper offset)
      const pa = P(a), pb = P(b);
      const po = paperOff(pa, pb, P(add(a, [o[0], o[1], 0])));
      if (Math.abs(po) < 1 && it.a?.inst && it.a.inst === it.b?.inst) continue; // a unit's own size measured upwards: the plan already dimensions units
      g += dim(pa, pb, Math.abs(po) < 1 ? 3 : po, it.text || `${Math.round(len(sub(b, a)))}`, 1.9, 'annot');
    }
    return g;
  },
  /** Elevation of wall w: dimensions parallel to the wall, in front of it. proj(p) → { s, off }, P(s, z) → paper. */
  elevation(model, { w, L, proj, P, dim }) {
    if (model.tags?.[TAG] === false) return '';
    let g = '';
    // a point on a unit counts only when that unit stands with its back to this wall
    const faces = (A) => { const i = A?.inst && model.instances.get(A.inst); if (!i) return true; const r = (i.rot * Math.PI) / 180, p = [i.pos[0], i.pos[1], 0]; return proj([p[0] - Math.sin(r) * 100, p[1] + Math.cos(r) * 100, 0]).off - proj(p).off > 95; };
    for (const it of model.annotations || []) {
      if (it.type !== 'dim') continue;
      const a = anchorWorld(model, it.a), b = anchorWorld(model, it.b), o = offWorld(model, it);
      const pa = proj(a), pb = proj(b), po = proj(add(a, o));
      if (Math.abs(pa.off - pb.off) > 2 || !faces(it.a) || !faces(it.b)) continue; // not parallel to this wall (an offset towards the wall gets a standard paper offset)
      if (pa.off < -1500 || pa.off > 100 || Math.max(pa.s, pb.s) < -100 || Math.min(pa.s, pb.s) > L + 100) continue;
      const qa = P(pa.s, a[2]), qb = P(pb.s, b[2]);
      if (Math.hypot(qb[0] - qa[0], qb[1] - qa[1]) < 0.3) continue;
      const q = paperOff(qa, qb, P(po.s, a[2] + o[2]));
      if (Math.abs(q) < 1 && it.a?.inst && it.a.inst === it.b?.inst) continue;
      g += dim(qa, qb, Math.abs(q) < 1 ? -3 : q, it.text || `${Math.round(len(sub(b, a)))}`, 1.9, 'annot');
    }
    return g;
  },
};

// ---------------------------------------------------------------- overlay (3D view)
const ST = { app: null, svg: null, sel: null, sig: '', ver: 0, raf: 0, tool: null, bar: null };
const COL = { line: '#c2410c', sel: '#1f6feb', text: '#7c2d12' };

function vec(V, p) { return V.root.position.clone().set(p[0], p[1], p[2]); }
const proj = (V, p) => V.project(vec(V, p));

function dimSVG(V, M, it, colour, tmp = false) {
  const a = anchorWorld(M, it.a), b = anchorWorld(M, it.b), o = offWorld(M, it);
  const L = len(sub(b, a));
  if (L < 0.5) return '';
  const A = proj(V, a), B = proj(V, b), A2 = proj(V, add(a, o)), B2 = proj(V, add(b, o));
  if (!A || !B || !A2 || !B2) return '';
  // extension lines overshoot the dimension line a little
  const ou = len(o) > 0.5 ? unit(o) : [0, 0, 0], A3 = proj(V, add(add(a, o), mul(ou, 40))), B3 = proj(V, add(add(b, o), mul(ou, 40)));
  let h = '';
  if (len(o) > 0.5) h += `<line x1="${A[0]}" y1="${A[1]}" x2="${(A3 || A2)[0]}" y2="${(A3 || A2)[1]}" stroke="${colour}" stroke-width="0.8" opacity=".8"/><line x1="${B[0]}" y1="${B[1]}" x2="${(B3 || B2)[0]}" y2="${(B3 || B2)[1]}" stroke="${colour}" stroke-width="0.8" opacity=".8"/>`;
  h += `<line x1="${A2[0]}" y1="${A2[1]}" x2="${B2[0]}" y2="${B2[1]}" stroke="${colour}" stroke-width="1.3"/>`;
  const dx = B2[0] - A2[0], dy = B2[1] - A2[1], sl = Math.hypot(dx, dy) || 1, ux = dx / sl, uy = dy / sl;
  const arrow = (P, s) => `<polygon points="${P[0]},${P[1]} ${P[0] + s * (ux * 9 - uy * 3)},${P[1] + s * (uy * 9 + ux * 3)} ${P[0] + s * (ux * 9 + uy * 3)},${P[1] + s * (uy * 9 - ux * 3)}" fill="${colour}"/>`;
  if (sl > 22) h += arrow(A2, 1) + arrow(B2, -1);
  let ang = Math.atan2(dy, dx) / DEG;
  if (ang > 90 || ang < -90) ang += 180;
  const mx = (A2[0] + B2[0]) / 2, my = (A2[1] + B2[1]) / 2, txt = it.text || `${Math.round(L)}`;
  h += `<text x="${mx}" y="${my - 5}" transform="rotate(${ang} ${mx} ${my})" font-size="12" font-weight="600" text-anchor="middle" fill="${colour === COL.line ? COL.text : colour}" stroke="#fff" stroke-width="3.2" paint-order="stroke" ${tmp ? '' : `data-an="${it.id}" style="pointer-events:auto;cursor:pointer"`}>${esc(txt)}</text>`;
  return h;
}
function labelSVG(V, M, it, colour) {
  const a = anchorWorld(M, it.a), A = proj(V, a);
  if (!A) return '';
  if (it.type === 'text') return `<text x="${A[0]}" y="${A[1]}" font-size="${it.size || 15}" font-weight="600" fill="${colour === COL.line ? '#1b1d20' : colour}" stroke="#fff" stroke-width="3.5" paint-order="stroke" text-anchor="middle" data-an="${it.id}" style="pointer-events:auto;cursor:pointer">${esc(it.text)}</text>`;
  const E = proj(V, add(a, offWorld(M, it))) || A;
  const right = E[0] >= A[0], lines = String(it.text || '').split('\n');
  let h = `<circle cx="${A[0]}" cy="${A[1]}" r="3" fill="${colour}"/><polyline points="${A[0]},${A[1]} ${E[0]},${E[1]} ${E[0] + (right ? 14 : -14)},${E[1]}" fill="none" stroke="${colour}" stroke-width="1.2"/>`;
  h += `<text x="${E[0] + (right ? 18 : -18)}" y="${E[1] + 4}" font-size="12.5" font-weight="600" text-anchor="${right ? 'start' : 'end'}" fill="#1b1d20" stroke="#fff" stroke-width="3.2" paint-order="stroke" data-an="${it.id}" style="pointer-events:auto;cursor:pointer">${lines.map((l, i) => `<tspan x="${E[0] + (right ? 18 : -18)}" dy="${i ? 15 : 0}">${esc(l)}</tspan>`).join('')}</text>`;
  return h;
}
/** SVG markup of every annotation (plus `extra` markup from a running tool). */
export function overlayMarkup(app, extra = '') {
  const V = app.viewer, M = app.model;
  if (V.renderHook || app.studio?.active) return '';
  let h = '';
  if (M.tags?.[TAG] !== false) for (const it of M.annotations || []) {
    const col = it.id === ST.sel ? COL.sel : COL.line;
    if (it.type === 'dim') h += dimSVG(V, M, it, col);
    else if (it.type === 'label' || it.type === 'text') h += labelSVG(V, M, it, col);
  }
  return h + extra;
}
/** Redraw now (also called every animation frame when something changed). */
export function drawOverlay(force = false) {
  const app = ST.app;
  if (!app || !ST.svg) return;
  const V = app.viewer, c = V.camera;
  const sig = `${c.matrixWorld.elements.map((v) => v.toFixed(2)).join(',')}|${c.projectionMatrix.elements[0].toFixed(5)}|${V.container.clientWidth}x${V.container.clientHeight}|${ST.ver}|${ST.sel}|${!!V.renderHook}|${ST.tool?.ver || 0}`;
  if (!force && sig === ST.sig) return;
  ST.sig = sig;
  ST.svg.innerHTML = overlayMarkup(app, ST.tool?.markup?.() || '');
}
const loop = () => { try { drawOverlay(); } catch (e) { console.warn(e); } ST.raf = requestAnimationFrame(loop); };

/** PNG data URL of the 3D view with the annotation overlay on top (for "Save view with dimensions"). */
export async function annotatedImage(app) {
  const V = app.viewer, url = V.screenshot(), W = V.renderer.domElement.width, H = V.renderer.domElement.height;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const load = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
  g.drawImage(await load(url), 0, 0, W, H);
  const cw = V.container.clientWidth, ch = V.container.clientHeight;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${cw} ${ch}" font-family="Segoe UI, Arial, sans-serif">${overlayMarkup(app, REGISTRY.annotationOverlayExtra?.(app) || '')}</svg>`;
  g.drawImage(await load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`), 0, 0, W, H);
  return cv.toDataURL('image/png');
}

// ---------------------------------------------------------------- snapping & picking
/** Mouse ray in model coordinates: { o, d }. */
function modelRay(V) {
  const r = V.raycaster.ray, o = V.root.worldToLocal(r.origin.clone()), e = V.root.worldToLocal(r.origin.clone().add(r.direction));
  return { o: [o.x, o.y, o.z], d: unit([e.x - o.x, e.y - o.y, e.z - o.z]) };
}
/** Closest point on the line P + s·u to the ray. */
function lineRayPoint(P, u, ray) {
  const w = sub(P, ray.o), a = dot(u, u), b = dot(u, ray.d), c = dot(ray.d, ray.d), d = dot(u, w), e = dot(ray.d, w), den = a * c - b * b;
  if (Math.abs(den) < 1e-9) return null;
  return add(P, mul(u, (b * e - c * d) / den));
}
function segmentsOf(V, hit) {
  const holder = hit.object.parent, out = [];
  const lines = holder?.children.find((c) => c.userData.edge && c.geometry?.attributes?.position);
  const toM = (o, x, y, z) => { const v = o.localToWorld(V.root.position.clone().set(x, y, z)); V.root.worldToLocal(v); return [v.x, v.y, v.z]; };
  if (lines) {
    const pa = lines.geometry.attributes.position;
    for (let i = 0; i + 1 < pa.count && i < 4000; i += 2) out.push([toM(lines, pa.getX(i), pa.getY(i), pa.getZ(i)), toM(lines, pa.getX(i + 1), pa.getY(i + 1), pa.getZ(i + 1))]);
  } else {
    const g = hit.object.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const { min: n, max: x } = g.boundingBox, C = [];
    for (const zz of [n.z, x.z]) for (const yy of [n.y, x.y]) for (const xx of [n.x, x.x]) C.push(toM(hit.object, xx, yy, zz));
    for (const [i, j] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) out.push([C[i], C[j]]);
  }
  return out;
}
/**
 * Snapped point under the mouse event: { p, kind: 'vertex'|'mid'|'edge'|'face'|'ground'|'axis', inst }.
 * from = previous point → on-axis inference (X red, Y green, Z blue).
 */
export function snapPoint(app, e, from = null) {
  const V = app.viewer, box = V.container.getBoundingClientRect(), m = [e.clientX - box.left, e.clientY - box.top];
  V.setPointer(e);
  const hit = V.hits([V.content, V.roomGroup])[0];
  const ray = modelRay(V);
  let best = null;
  const consider = (p, kind, tol, inst) => { const s = proj(V, p); if (!s) return; const d = Math.hypot(s[0] - m[0], s[1] - m[1]); if (d <= tol && (!best || d + (best.kind === kind ? 0 : 0) < best.d)) best = { p, kind, d, inst }; };
  let base = null;
  if (hit) {
    const inst = V.instanceOf(hit.object), hp = V.root.worldToLocal(hit.point.clone());
    base = { p: [hp.x, hp.y, hp.z], kind: 'face', inst, d: 99 };
    const segs = segmentsOf(V, hit);
    for (const [a, b] of segs) { consider(a, 'vertex', 10, inst); consider(b, 'vertex', 10, inst); }
    if (!best) for (const [a, b] of segs) consider(mul(add(a, b), 0.5), 'mid', 8, inst);
    if (!best) for (const [a, b] of segs) {
      const u = sub(b, a), L = len(u); if (L < 1) continue;
      const q = lineRayPoint(a, unit(u), ray); if (!q) continue;
      const s = Math.max(0, Math.min(L, dot(sub(q, a), unit(u))));
      consider(add(a, mul(unit(u), s)), 'edge', 6, inst);
    }
  } else {
    const g = V.groundPoint(0);
    if (g) base = { p: [g.x, g.y, 0], kind: 'ground', inst: null, d: 99 };
  }
  let out = best || base;
  if (from && (!out || out.kind !== 'vertex')) { // on-axis from the previous point
    let ax = null;
    for (const [i, u] of [[0, [1, 0, 0]], [1, [0, 1, 0]], [2, [0, 0, 1]]]) {
      const q = lineRayPoint(from, u, ray); if (!q) continue;
      const s = proj(V, q); if (!s) continue;
      const d = Math.hypot(s[0] - m[0], s[1] - m[1]);
      if (d < 9 && (!ax || d < ax.d)) ax = { p: q, kind: 'axis', axis: i, d, inst: out?.inst || null };
    }
    if (ax) out = ax;
  }
  if (!out) return null;
  const g = V.snap?.enabled && (out.kind === 'face' || out.kind === 'ground' || out.kind === 'axis') ? 1 : 0;
  return { ...out, p: out.p.map((v) => (g ? Math.round(v) : r1(v))) };
}
const instAnchorId = (app, inst) => (inst && app.model.instances.has(inst) ? inst : null);

/** Offset vector for a dimension a→b from the mouse: in the plane through the line facing the camera, snapped to axes. */
function offsetFrom(app, e, a, b) {
  const V = app.viewer;
  V.setPointer(e);
  const ray = modelRay(V), u = unit(sub(b, a));
  let n = sub(ray.d, mul(u, dot(ray.d, u)));
  if (len(n) < 1e-6) return [0, 0, 0];
  n = unit(n);
  const den = dot(ray.d, n);
  if (Math.abs(den) < 1e-9) return [0, 0, 0];
  const hit = add(ray.o, mul(ray.d, dot(sub(a, ray.o), n) / den));
  let off = sub(sub(hit, a), mul(u, dot(sub(hit, a), u)));
  const L = len(off);
  if (L < 1) return [0, 0, 0];
  for (const ax of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
    if (Math.abs(dot(ax, u)) > 0.05) continue;
    const c = dot(unit(off), ax);
    if (Math.abs(c) > Math.cos(15 * DEG)) { off = mul(ax, Math.sign(c) * L); break; }
  }
  const g = V.snap?.enabled ? 10 : 1;
  return mul(unit(off), Math.max(g, Math.round(L / g) * g));
}

// ---------------------------------------------------------------- tools
const SNAP_COL = { vertex: '#16a34a', mid: '#0891b2', edge: '#dc2626', face: '#1f6feb', ground: '#64748b', axis: '#e0742a' };
const AXIS_COL = ['#d22', '#1a1', '#22d'];
const SNAP_NAME = { vertex: 'Endpoint', mid: 'Midpoint', edge: 'On edge', face: 'On face', ground: 'On the floor', axis: 'On axis' };

function startTool(app, kind) {
  const V = app.viewer, box = V?.container;
  if (!HAS_DOM || !box) return null;
  ST.tool?.stop();
  V.setTool('select');
  if (app.model.tags[TAG] === false) app.model.op(`Tag ${TAG}`, () => { app.model.tags[TAG] = true; });
  const tip = document.createElement('div');
  tip.className = 'floating';
  box.append(tip);
  const S = { pts: [], hover: null, off: null, ver: 1, done: false };
  let down = null;
  const say = () => {
    const step = kind === 'dim' ? [t('Dimension: click the first point'), t('click the second point'), t('move out and click to place the dimension')][S.pts.length] : kind === 'label' ? [t('Label: click the point to point at'), t('click where the text goes')][S.pts.length] : t('Text: click where the text goes');
    tip.textContent = `${step}${S.hover ? ` · ${t(SNAP_NAME[S.hover.kind])}` : ''} · Esc ${t('to finish')}`;
  };
  const markup = () => {
    let h = '';
    const H = S.hover;
    if (kind === 'dim' && S.pts.length === 2 && S.off) h += dimSVG(V, app.model, { a: { p: S.pts[0].p }, b: { p: S.pts[1].p }, off: S.off }, COL.sel, true);
    else if (kind === 'dim' && S.pts.length === 1 && H) {
      const a = proj(V, S.pts[0].p), b = proj(V, H.p);
      if (a && b) h += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${H.kind === 'axis' ? AXIS_COL[H.axis] : COL.sel}" stroke-width="1.6" stroke-dasharray="${H.kind === 'axis' ? '' : '5 3'}"/><text x="${(a[0] + b[0]) / 2}" y="${(a[1] + b[1]) / 2 - 8}" font-size="12" font-weight="600" text-anchor="middle" fill="${COL.sel}" stroke="#fff" stroke-width="3" paint-order="stroke">${Math.round(len(sub(H.p, S.pts[0].p)))} mm</text>`;
    } else if (kind === 'label' && S.pts.length === 1 && H) {
      const a = proj(V, S.pts[0].p), b = proj(V, H.p);
      if (a && b) h += `<circle cx="${a[0]}" cy="${a[1]}" r="3" fill="${COL.sel}"/><line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${COL.sel}" stroke-width="1.2"/>`;
    }
    for (const p of S.pts) { const s = proj(V, p.p); if (s) h += `<circle cx="${s[0]}" cy="${s[1]}" r="4" fill="#fff" stroke="${COL.sel}" stroke-width="2"/>`; }
    if (H && !(kind === 'dim' && S.pts.length === 2)) {
      const s = proj(V, H.p), c = SNAP_COL[H.kind];
      if (s) h += H.kind === 'vertex' ? `<rect x="${s[0] - 5}" y="${s[1] - 5}" width="10" height="10" fill="none" stroke="${c}" stroke-width="2.2"/>` : H.kind === 'mid' ? `<polygon points="${s[0]},${s[1] - 6} ${s[0] + 6},${s[1] + 5} ${s[0] - 6},${s[1] + 5}" fill="none" stroke="${c}" stroke-width="2.2"/>` : `<circle cx="${s[0]}" cy="${s[1]}" r="4.5" fill="${c}" stroke="#fff" stroke-width="1.5"/>`;
    }
    return h;
  };
  const finish = (it) => { S.pts = []; S.off = null; S.ver++; say(); if (it) { ST.sel = it.id; showBar(); } };
  const commitAt = (e) => {
    const M = app.model;
    if (kind === 'dim') {
      if (S.pts.length < 2) { const p = snapPoint(app, e, S.pts[0]?.p); if (!p) return; if (S.pts.length === 1 && len(sub(p.p, S.pts[0].p)) < 1) return; S.pts.push(p); if (S.pts.length === 2) S.off = offsetFrom(app, e, S.pts[0].p, S.pts[1].p); return; }
      const [a, b] = S.pts, off = offsetFrom(app, e, a.p, b.p);
      const ia = instAnchorId(app, a.inst), ib = instAnchorId(app, b.inst), frame = ia && ia === ib ? ia : null;
      const it = M.op('Add dimension', () => addDim(M, anchor(M, a.p, ia), anchor(M, b.p, ib), frame ? dirLocal(M.instances.get(frame), off) : off, frame));
      return finish(it);
    }
    if (kind === 'label') {
      if (!S.pts.length) { const p = snapPoint(app, e); if (p) S.pts.push(p); return; }
      const a = S.pts[0], p = snapPoint(app, e, a.p) || a, ia = instAnchorId(app, a.inst), inst = ia && M.instances.get(ia);
      const def = inst && M.definitions.get(inst.defId);
      let off = sub(p.p, a.p);
      if (len(off) < 50) off = [150, 0, 250];
      const text = def ? def.label || def.name : t('Note');
      const it = M.op('Add label', () => { const x = { id: uid('A'), type: 'label', a: anchor(M, a.p, ia), off: (ia ? dirLocal(inst, off) : off).map(r1), text, tag: TAG }; if (ia) x.frame = ia; M.annotations.push(x); return x; });
      finish(it); return editText(app, it.id);
    }
    const p = snapPoint(app, e);
    if (!p) return;
    const ia = instAnchorId(app, p.inst);
    const it = M.op('Add text', () => { const x = { id: uid('A'), type: 'text', a: anchor(M, p.p, ia), text: t('Text'), tag: TAG }; M.annotations.push(x); return x; });
    finish(it); editText(app, it.id);
  };
  function onDown(e) { down = { x: e.clientX, y: e.clientY, b: e.button }; }
  function onMove(e) {
    if (e.target.closest?.('[data-an]')) return;
    if (kind === 'dim' && S.pts.length === 2) S.off = offsetFrom(app, e, S.pts[0].p, S.pts[1].p);
    else S.hover = snapPoint(app, e, S.pts.at(-1)?.p);
    S.ver++; say();
    if (kind === 'dim' && S.pts.length === 1 && S.hover) app.status(`${t('Distance')}: ${Math.round(len(sub(S.hover.p, S.pts[0].p)))} mm`, Math.round(len(sub(S.hover.p, S.pts[0].p))));
  }
  function onUp(e) {
    if (!down || down.b !== 0 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) { down = null; return; }
    down = null; e.stopPropagation();
    commitAt(e); S.ver++; drawOverlay(true);
  }
  function onKey(e) {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); if (S.pts.length) { S.pts = []; S.off = null; S.ver++; say(); } else stop(); }
    else if (e.key === 'Backspace' && S.pts.length) { e.stopImmediatePropagation(); e.preventDefault(); S.pts.pop(); S.off = null; S.ver++; }
  }
  function stop() {
    S.done = true; tip.remove();
    box.removeEventListener('pointerdown', onDown, true); box.removeEventListener('pointermove', onMove, true); box.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('keydown', onKey, true);
    if (ST.tool === api) ST.tool = null;
    drawOverlay(true); app.status('Ready.');
  }
  box.addEventListener('pointerdown', onDown, true);
  box.addEventListener('pointermove', onMove, true);
  box.addEventListener('pointerup', onUp, true);
  window.addEventListener('keydown', onKey, true);
  const api = { kind, stop, markup, state: S, get ver() { return S.ver; }, click: (e) => { commitAt(e); S.ver++; drawOverlay(true); }, move: onMove };
  ST.tool = api;
  say();
  return api;
}

// ---------------------------------------------------------------- selection bar, editing, deleting
function showBar() {
  const app = ST.app, V = app.viewer;
  ST.bar?.remove(); ST.bar = null;
  const it = (app.model.annotations || []).find((x) => x.id === ST.sel);
  if (!it) { ST.sel = null; return; }
  const b = document.createElement('div');
  b.className = 'floating bottom';
  b.innerHTML = `${t(it.type === 'dim' ? 'Dimension' : it.type === 'label' ? 'Label' : 'Text')} <button data-an-act="edit">${t('Edit text')}</button>${it.type === 'dim' && it.text ? `<button data-an-act="reset">${t('Measured value')}</button>` : ''}<button data-an-act="del">${t('Delete')}</button><button data-an-act="close">✕</button>`;
  b.onclick = (e) => {
    const a = e.target.closest('[data-an-act]')?.dataset.anAct;
    if (a === 'edit') editText(app, it.id);
    if (a === 'reset') app.model.op('Edit dimension', () => { delete it.text; });
    if (a === 'del') deleteAnnotation(app, it.id);
    if (a === 'close') { ST.sel = null; b.remove(); ST.bar = null; }
  };
  V.container.append(b);
  ST.bar = b;
}
export function deleteAnnotation(app, id) {
  const M = app.model, i = M.annotations.findIndex((x) => x.id === id);
  if (i < 0) return;
  M.op('Delete annotation', () => M.annotations.splice(i, 1));
  if (ST.sel === id) { ST.sel = null; ST.bar?.remove(); ST.bar = null; }
}
export function setText(app, id, text) {
  const it = app.model.annotations.find((x) => x.id === id);
  if (!it) return;
  app.model.op('Edit text', () => { if (it.type === 'dim' && !String(text).trim()) delete it.text; else it.text = String(text); });
}
function editText(app, id) {
  const it = app.model.annotations.find((x) => x.id === id);
  if (!it) return;
  const body = app.modal(t(it.type === 'dim' ? 'Dimension text' : 'Text'), `<div class="fields" style="margin-top:12px"><label class="f span"><span>${t(it.type === 'dim' ? 'Text (empty = measured value)' : 'Text')}</span><textarea data-an-text rows="${it.type === 'label' ? 3 : 1}" style="width:100%">${esc(it.text || '')}</textarea></label></div>
    <div class="wiz-foot"><button class="btn" data-close>${t('Cancel')}</button><button class="btn primary" data-an-ok>OK</button></div>`, { narrow: true });
  const ta = body.querySelector('[data-an-text]');
  setTimeout(() => { ta?.focus(); ta?.select(); }, 30);
  body.onclick = (e) => { if (e.target.closest('[data-an-ok]')) { setText(app, id, ta.value); app.closeModal(); } };
}
export function selectAnnotation(id) { ST.sel = id; showBar(); drawOverlay(true); }

// ---------------------------------------------------------------- commands
async function dimSelection(app) {
  const sel = app.model.selected();
  if (!sel.length) return app.toast(t('Select a unit or board to dimension.'));
  const { buildDef } = await import('../core/catalog.js');
  const M = app.model, lookup = (id) => M.definitions.get(id);
  M.op('Dimension', () => { for (const inst of sel) dimsForInstance(M, inst, buildDef(lookup(inst.defId), lookup).bbox); });
  if (M.tags[TAG] === false) M.op(`Tag ${TAG}`, () => { M.tags[TAG] = true; });
  app.toast(t('Width, height and depth added — they follow the item when it moves.'));
}
register.command('an-dim', (app) => startTool(app, 'dim'), { menu: 'tools', label: 'Dimension tool', group: 'Modelling', desc: 'Click two points (snaps to corners, midpoints, edges and axes), then place the dimension' });
register.command('an-dim-sel', (app) => dimSelection(app), { menu: 'tools', label: 'Dimension selection', group: 'Modelling', desc: 'Width, height and depth dimensions on the selected units or boards' });
register.command('an-label', (app) => startTool(app, 'label'), { menu: 'tools', label: 'Label with leader', group: 'Modelling', desc: 'A text with an arrow pointing at a unit or part' });
register.command('an-text', (app) => startTool(app, 'text'), { menu: 'tools', label: 'Text', group: 'Modelling', desc: 'Free text in the 3D view' });
register.command('an-toggle', (app) => app.model.op(`Tag ${TAG}`, () => { app.model.tags[TAG] = app.model.tags[TAG] === false; }), { menu: 'tools', label: 'Show / hide dimensions', group: 'Modelling' });
register.command('an-clear', (app) => { const n = app.model.annotations.filter((x) => x.type !== 'section').length; if (!n) return app.toast(t('No dimensions or texts yet.')); app.model.op('Delete annotations', () => { app.model.annotations = app.model.annotations.filter((x) => x.type === 'section'); }); }, { menu: 'tools', label: 'Delete all dimensions and texts', group: 'Modelling' });
register.command('an-save-image', async (app) => app.downloadURL('profin-view-dimensions.png', await annotatedImage(app)), { menu: 'tools', label: 'Save view with dimensions (.png)', group: 'Modelling' });
register.inspector({
  id: 'an-dims', title: 'Dimensions', kinds: { includes: () => true }, applies: () => true,
  html: () => `<div class="btn-row"><button class="btn" data-act="an-dim-sel">📏 ${t('Dimension it')}</button><button class="btn" data-act="an-dim">${t('Dimension tool')}</button><button class="btn" data-act="an-label">${t('Label')}</button></div>`,
});

register.sq({
  Dimensions: 'Përmasat', 'Dimension tool': 'Mjeti i përmasave', 'Dimension selection': 'Përmaso zgjedhjen', 'Label with leader': 'Etiketë me shigjetë', Text: 'Tekst', Label: 'Etiketë', Dimension: 'Përmasë',
  'Show / hide dimensions': 'Shfaq / fshih përmasat', 'Delete all dimensions and texts': 'Fshi të gjitha përmasat dhe tekstet', 'Save view with dimensions (.png)': 'Ruaj pamjen me përmasa (.png)',
  'Click two points (snaps to corners, midpoints, edges and axes), then place the dimension': 'Kliko dy pika (kapet te këndet, mesi, skajet dhe boshtet), pastaj vendos përmasën',
  'Width, height and depth dimensions on the selected units or boards': 'Përmasat e gjerësisë, lartësisë dhe thellësisë në elementet ose pllakat e zgjedhura',
  'A text with an arrow pointing at a unit or part': 'Një tekst me shigjetë drejt një elementi ose pjese', 'Free text in the 3D view': 'Tekst i lirë në pamjen 3D',
  'Dimension: click the first point': 'Përmasë: kliko pikën e parë', 'click the second point': 'kliko pikën e dytë', 'move out and click to place the dimension': 'largohu dhe kliko për të vendosur përmasën',
  'Label: click the point to point at': 'Etiketë: kliko pikën ku tregon', 'click where the text goes': 'kliko ku shkon teksti', 'Text: click where the text goes': 'Tekst: kliko ku shkon teksti', 'to finish': 'për të mbaruar',
  Endpoint: 'Pikë fundore', Midpoint: 'Mesi', 'On edge': 'Në skaj', 'On face': 'Në faqe', 'On the floor': 'Në dysheme', 'On axis': 'Në bosht', Distance: 'Largësia',
  'Edit text': 'Ndrysho tekstin', 'Measured value': 'Vlera e matur', 'Dimension text': 'Teksti i përmasës', 'Text (empty = measured value)': 'Teksti (bosh = vlera e matur)', Cancel: 'Anulo', Note: 'Shënim',
  'Select a unit or board to dimension.': 'Zgjidh një element ose pllakë për ta përmasuar.', 'Width, height and depth added — they follow the item when it moves.': 'U shtuan gjerësia, lartësia dhe thellësia — ato ndjekin elementin kur lëviz.',
  'No dimensions or texts yet.': 'Ende nuk ka përmasa ose tekste.', 'Dimension it': 'Përmasoje', 'Delete annotation': 'Fshi shënimin',
});

// ---------------------------------------------------------------- start-up
if (HAS_DOM) REGISTRY.onStart.push((app) => {
  ST.app = app;
  const V = app.viewer;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4;font-family:inherit');
  svg.classList.add('annot-layer');
  V.container.append(svg);
  ST.svg = svg;
  if (app.model.tags[TAG] === undefined) app.model.tags[TAG] = true;
  svg.addEventListener('pointerdown', (e) => {
    const id = e.target.closest?.('[data-an]')?.dataset.an;
    if (!id) return;
    e.stopPropagation(); e.preventDefault();
    selectAnnotation(id);
  });
  svg.addEventListener('dblclick', (e) => { const id = e.target.closest?.('[data-an]')?.dataset.an; if (id) { e.stopPropagation(); editText(app, id); } });
  V.renderer.domElement.addEventListener('pointerdown', () => { if (ST.sel && !ST.tool) { ST.sel = null; ST.bar?.remove(); ST.bar = null; } });
  window.addEventListener('keydown', (e) => {
    if (!ST.sel || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.stopImmediatePropagation(); e.preventDefault(); deleteAnnotation(app, ST.sel); }
    else if (e.key === 'Escape') { ST.sel = null; ST.bar?.remove(); ST.bar = null; }
  }, true);
  app.model.on((type) => {
    if (type === 'op' || type === 'reset') { refreshAnchors(app.model); if (ST.sel && !app.model.annotations.some((x) => x.id === ST.sel)) { ST.sel = null; ST.bar?.remove(); ST.bar = null; } }
    if (type !== 'selection') ST.ver++;
  });
  app.annotations = { startTool: (k) => startTool(app, k), dimSelection: () => dimSelection(app), draw: () => drawOverlay(true), image: () => annotatedImage(app), snapPoint: (e, from) => snapPoint(app, e, from), select: selectAnnotation, remove: (id) => deleteAnnotation(app, id), setText: (id, s) => setText(app, id, s), tool: () => ST.tool, svg };
  loop();
});
