// Shaped boards: a Board (def.kind 'panel') can carry a free outline with arcs and cut-outs.
//   spec.outline = closed polyline with bulges, spec.holes = cut-outs, both in board-face mm
//   (frame + contract in docs/FREE_DESIGN.md, Team S). Boards without an outline build exactly as before.
// This file has three parts:
//   1. pure geometry (Node-safe): bulge arcs, tessellation, lengths, fillet / chamfer / offset, notch presets
//   2. the shaped-board build used by catalog.js (REGISTRY.shapedPanel): prism prim + cut-list row
//   3. the 2D shape editor (browser only): opens on the board's face in a large dialog, like the wardrobe
//      editor; tools line, arc (3-point, tangent), circle, rectangle, rounded corner, chamfer, offset,
//      cut-out; notch presets; snaps to vertices, midpoints, edges and the grid; typed values ("150", "r40").
// Every change is one undo step through app.editDef.

import { register, REGISTRY } from '../core/registry.js';

const HAS_DOM = typeof document !== 'undefined';
const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const app = () => globalThis.app;

// =================================================================== 1. geometry

/** Arc centre, radius, start angle and signed sweep of the segment a → b with bulge `bulge`. */
export function arcCenter(a, b, bulge) {
  const dx = b[0] - a[0], dy = b[1] - a[1], c = Math.hypot(dx, dy) || 1e-9;
  const k = (c / 2) * ((1 - bulge * bulge) / (2 * bulge));
  const cx = (a[0] + b[0]) / 2 - (dy / c) * k, cy = (a[1] + b[1]) / 2 + (dx / c) * k;
  const r = (c * (1 + bulge * bulge)) / (4 * Math.abs(bulge));
  return { c: [cx, cy], r, a0: Math.atan2(a[1] - cy, a[0] - cx), sweep: 4 * Math.atan(bulge) };
}
/** Length of the segment a → b (bulge a[2]). */
export function segLength(a, b) {
  const g = a[2] || 0, c = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (Math.abs(g) < 1e-9) return c;
  const { r, sweep } = arcCenter(a, b, g);
  return Math.abs(r * sweep);
}
export const loopLength = (L) => L.reduce((s, v, i) => s + segLength(v, L[(i + 1) % L.length]), 0);
/** Points of one segment without its end point. tol = max chord error (mm). */
export function segPoints(a, b, tol = 0.1) {
  const g = a[2] || 0;
  if (Math.abs(g) < 1e-9) return [[a[0], a[1]]];
  const { c, r, a0, sweep } = arcCenter(a, b, g);
  const step = Math.max(0.02, 2 * Math.acos(clamp(1 - tol / Math.max(r, tol), -1, 1)));
  const n = clamp(Math.ceil(Math.abs(sweep) / step), 2, 256), out = [];
  for (let i = 0; i < n; i++) { const t = a0 + (sweep * i) / n; out.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]); }
  return out;
}
/** Closed loop → polygon points [[x, y]…] (arcs tessellated). */
export function tessellate(L, tol = 0.1) {
  const out = [];
  L.forEach((v, i) => out.push(...segPoints(v, L[(i + 1) % L.length], tol)));
  return out;
}
const polyArea = (P) => P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
/** Signed area (counter-clockwise > 0), arcs included. */
export const loopArea = (L) => polyArea(tessellate(L, 0.05));
/** Reverse a loop's direction (bulges move to the previous vertex and flip sign). */
export function reverseLoop(L) {
  const n = L.length;
  return L.map((_, k) => { const i = n - 1 - k, prev = L[(i - 1 + n) % n]; return [L[i][0], L[i][1], -(prev[2] || 0)]; });
}
export const orient = (L, ccw = true) => ((loopArea(L) > 0) === ccw ? L : reverseLoop(L));
export const bboxOf = (P) => { const xs = P.map((p) => p[0]), ys = P.map((p) => p[1]); return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; };
export function pointInPoly(p, P) {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
/** Point on the segment a → b at parameter t (0..1), arcs included. */
export function segPointAt(a, b, t) {
  const g = a[2] || 0;
  if (Math.abs(g) < 1e-9) return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const { c, r, a0, sweep } = arcCenter(a, b, g), q = a0 + sweep * t;
  return [c[0] + r * Math.cos(q), c[1] + r * Math.sin(q)];
}
/** Nearest point on a segment: { p, t, d }. */
export function nearestOnSeg(a, b, p) {
  const g = a[2] || 0;
  if (Math.abs(g) < 1e-9) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-9;
    const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2, 0, 1), q = [a[0] + dx * t, a[1] + dy * t];
    return { p: q, t, d: Math.hypot(p[0] - q[0], p[1] - q[1]) };
  }
  const { c, r, a0, sweep } = arcCenter(a, b, g);
  let ang = Math.atan2(p[1] - c[1], p[0] - c[0]) - a0;
  const s = Math.sign(sweep);
  ang = ((ang * s) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
  let t = ang / Math.abs(sweep);
  if (t > 1) t = ang - Math.abs(sweep) < 2 * Math.PI - ang ? 1 : 0;
  const q = segPointAt(a, b, t);
  return { p: q, t, d: Math.hypot(p[0] - q[0], p[1] - q[1]) };
}
/** Bulge of the arc a → b passing through m (3-point arc); 0 when the three points are in line. */
export function bulgeThrough(a, b, m) {
  const ax = a[0], ay = a[1], bx = b[0], by = b[1], mx = m[0], my = m[1];
  const D = 2 * (ax * (by - my) + bx * (my - ay) + mx * (ay - by));
  if (Math.abs(D) < 1e-9 || Math.hypot(bx - ax, by - ay) < 1e-6) return 0;
  const A2 = ax * ax + ay * ay, B2 = bx * bx + by * by, M2 = mx * mx + my * my;
  const ox = (A2 * (by - my) + B2 * (my - ay) + M2 * (ay - by)) / D, oy = (A2 * (mx - bx) + B2 * (ax - mx) + M2 * (bx - ax)) / D;
  const TAU = 2 * Math.PI, ang = (x, y) => Math.atan2(y - oy, x - ox), md = (v) => ((v % TAU) + TAU) % TAU;
  const aa = ang(ax, ay), sb = md(ang(bx, by) - aa), sm = md(ang(mx, my) - aa);
  return Math.tan((sm < sb ? sb : -(TAU - sb)) / 4);
}
/** Bulge for an arc of radius r on the chord a → b (minor arc), bulging to the side of `side` (+1 left / −1 right). */
export function bulgeForRadius(a, b, r, side = 1) {
  const c = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (r < c / 2) r = c / 2;
  const sag = r - Math.sqrt(r * r - (c * c) / 4);
  return -side * (sag / (c / 2));
}
/** Bulge of a tangent arc leaving a in direction `dir`, ending at b. */
export function tangentBulge(a, dir, b) {
  const cx = b[0] - a[0], cy = b[1] - a[1];
  const phi = Math.atan2(dir[0] * cy - dir[1] * cx, dir[0] * cx + dir[1] * cy);
  return Math.tan(phi / 2);
}
/** Unit tangent at the end of segment a → b. */
export function endTangent(a, b) {
  const g = a[2] || 0, dx = b[0] - a[0], dy = b[1] - a[1], c = Math.hypot(dx, dy) || 1;
  const th = 2 * Math.atan(g); // tangent turns by θ/2 at each end relative to the chord
  const ang = Math.atan2(dy, dx) + th;
  void c;
  return [Math.cos(ang), Math.sin(ang)];
}
const unit = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
const cross2 = (a, b) => a[0] * b[1] - a[1] * b[0];

/** Round the corner at vertex i (both neighbouring segments straight). Returns a new loop or an error string. */
export function filletAt(L, i, R) {
  const n = L.length, A = L[(i - 1 + n) % n], P = L[i], B = L[(i + 1) % n];
  if (Math.abs(A[2] || 0) > 1e-9 || Math.abs(P[2] || 0) > 1e-9) return 'Only corners between two straight edges can be rounded.';
  const uA = unit([A[0] - P[0], A[1] - P[1]]), uB = unit([B[0] - P[0], B[1] - P[1]]);
  const phi = Math.acos(clamp(uA[0] * uB[0] + uA[1] * uB[1], -1, 1));
  if (phi < 0.01 || phi > Math.PI - 0.01) return 'This point is not a corner.';
  const d = R / Math.tan(phi / 2);
  const la = Math.hypot(A[0] - P[0], A[1] - P[1]), lb = Math.hypot(B[0] - P[0], B[1] - P[1]);
  if (d > la + 0.01 || d > lb + 0.01) return `Radius too big for this corner (max ${Math.floor(Math.min(la, lb) * Math.tan(phi / 2))} mm).`;
  const T1 = [P[0] + uA[0] * d, P[1] + uA[1] * d], T2 = [P[0] + uB[0] * d, P[1] + uB[1] * d];
  const turn = Math.sign(cross2([-uA[0], -uA[1]], uB)); // left turn = counter-clockwise arc
  const bulge = turn * Math.tan((Math.PI - phi) / 4);
  const out = L.map((v) => [...v]);
  out.splice(i, 1, [r3(T1[0]), r3(T1[1]), r3(bulge)], [r3(T2[0]), r3(T2[1]), 0]); // a tangent point on a neighbour merges in dedupe
  return dedupe(out);
}
/** Chamfer the corner at vertex i by distance c along both edges. */
export function chamferAt(L, i, c) {
  const n = L.length, A = L[(i - 1 + n) % n], P = L[i], B = L[(i + 1) % n];
  if (Math.abs(A[2] || 0) > 1e-9 || Math.abs(P[2] || 0) > 1e-9) return 'Only corners between two straight edges can be chamfered.';
  const la = Math.hypot(A[0] - P[0], A[1] - P[1]), lb = Math.hypot(B[0] - P[0], B[1] - P[1]);
  if (c > la + 0.01 || c > lb + 0.01) return `Chamfer too big for this corner (max ${Math.floor(Math.min(la, lb))} mm).`;
  const uA = unit([A[0] - P[0], A[1] - P[1]]), uB = unit([B[0] - P[0], B[1] - P[1]]);
  const out = L.map((v) => [...v]);
  out.splice(i, 1, [r3(P[0] + uA[0] * c), r3(P[1] + uA[1] * c), 0], [r3(P[0] + uB[0] * c), r3(P[1] + uB[1] * c), 0]);
  return dedupe(out);
}
/** Remove repeated points (keeps the bulge of the later one). */
export function dedupe(L) {
  const out = [];
  for (const v of L) { const p = out.at(-1); if (p && Math.hypot(p[0] - v[0], p[1] - v[1]) < 0.05) { p[2] = v[2] || 0; continue; } out.push([...v]); }
  while (out.length > 2 && Math.hypot(out[0][0] - out.at(-1)[0], out[0][1] - out.at(-1)[1]) < 0.05) out.pop();
  return out;
}
/** Offset a loop by d mm (outwards > 0 for a counter-clockwise loop). Arcs stay arcs. */
export function offsetLoop(L, d) {
  const ccw = loopArea(L) > 0, s = ccw ? 1 : -1, n = L.length;
  // offset each segment: right-hand normal is outwards for a counter-clockwise loop
  const segs = L.map((a, i) => {
    const b = L[(i + 1) % n], g = a[2] || 0;
    if (Math.abs(g) < 1e-9) {
      const u = unit([b[0] - a[0], b[1] - a[1]]), nr = [u[1] * s * d, -u[0] * s * d];
      return { line: true, a: [a[0] + nr[0], a[1] + nr[1]], b: [b[0] + nr[0], b[1] + nr[1]], g: 0 };
    }
    const A = arcCenter(a, b, g), dir = Math.sign(A.sweep), R = A.r + (dir > 0 ? s * d : -s * d);
    if (R <= 0.05) return { line: true, a: [...A.c], b: [...A.c], g: 0, dead: true };
    const pa = [A.c[0] + R * Math.cos(A.a0), A.c[1] + R * Math.sin(A.a0)], pb = [A.c[0] + R * Math.cos(A.a0 + A.sweep), A.c[1] + R * Math.sin(A.a0 + A.sweep)];
    return { line: false, a: pa, b: pb, g };
  });
  const out = [];
  for (let i = 0; i < n; i++) {
    const S = segs[i], P = segs[(i - 1 + n) % n];
    let start = S.a;
    if (Math.hypot(P.b[0] - S.a[0], P.b[1] - S.a[1]) > 0.01) {
      if (P.line && S.line) {
        const x = lineX(P.a, P.b, S.a, S.b);
        if (x) start = x; else out.push([r3(P.b[0]), r3(P.b[1]), 0]);
      } else out.push([r3(P.b[0]), r3(P.b[1]), 0]); // joint after an arc: short straight bridge
    }
    out.push([r3(start[0]), r3(start[1]), S.g]);
  }
  // line-line joins moved the start of a line: its end is the next start, handled by the next vertex
  return dedupe(out);
}
function lineX(a, b, c, e) {
  const d1 = [b[0] - a[0], b[1] - a[1]], d2 = [e[0] - c[0], e[1] - c[1]], den = cross2(d1, d2);
  if (Math.abs(den) < 1e-9) return null;
  const t = cross2([c[0] - a[0], c[1] - a[1]], d2) / den;
  return [a[0] + d1[0] * t, a[1] + d1[1] * t];
}
export const rectLoop = (x0, y0, x1, y1, r = 0) => {
  const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)], [c, e] = [Math.min(y0, y1), Math.max(y0, y1)];
  let L = [[a, c, 0], [b, c, 0], [b, e, 0], [a, e, 0]];
  r = Math.min(r, (b - a) / 2 - 0.01, (e - c) / 2 - 0.01);
  if (r > 0.5) for (let i = 3; i >= 0; i--) { const f = filletAt(L, i, r); if (typeof f !== 'string') L = f; }
  return L;
};
export const circleLoop = (cx, cy, r) => [[r3(cx - r), r3(cy), 1], [r3(cx + r), r3(cy), 1]];
/** Slot (rounded both ends) centred at c, length w along x, height h. */
export const slotLoop = (cx, cy, w, h) => { const r = h / 2, x0 = cx - w / 2 + r, x1 = cx + w / 2 - r; return [[r3(x0), r3(cy - r), 0], [r3(x1), r3(cy - r), 1], [r3(x1), r3(cy + r), 0], [r3(x0), r3(cy + r), 1]]; };

/**
 * Notch into the straight segment i of a counter-clockwise outline, centred at `at` mm from its start:
 * kind 'rect' (w × d, inner radius r) or 'u' (pipe: w wide, d deep, round bottom).
 */
export function notchOnEdge(L, i, at, w, d, kind = 'rect', r = 0) {
  const n = L.length, A = L[i], B = L[(i + 1) % n];
  if (Math.abs(A[2] || 0) > 1e-9) return 'Notches go on straight edges.';
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (w > len - 2) return `The edge is only ${Math.round(len)} mm long.`;
  at = clamp(at, w / 2 + 1, len - w / 2 - 1);
  const u = unit([B[0] - A[0], B[1] - A[1]]), nin = [-u[1], u[0]]; // interior is on the left of a counter-clockwise loop
  const P = (s, t) => [r3(A[0] + u[0] * s + nin[0] * t), r3(A[1] + u[1] * s + nin[1] * t)];
  const s0 = at - w / 2, s1 = at + w / 2;
  let pts;
  if (kind === 'u') {
    const dd = Math.max(d - w / 2, 0);
    pts = [[...P(s0, 0), 0], [...P(s0, dd), -1], [...P(s1, dd), 0], [...P(s1, 0), 0]];
  } else pts = [[...P(s0, 0), 0], [...P(s0, d), 0], [...P(s1, d), 0], [...P(s1, 0), 0]];
  const out = L.map((v) => [...v]);
  out.splice(i + 1, 0, ...pts);
  out[i][2] = 0;
  let res = dedupe(out);
  if (kind === 'rect' && r > 0.5) {
    for (const p of [P(s1, d), P(s0, d)]) { const k = res.findIndex((v) => Math.hypot(v[0] - p[0], v[1] - p[1]) < 0.05); if (k >= 0) { const f = filletAt(res, k, Math.min(r, w / 2 - 0.1, d - 0.1)); if (typeof f !== 'string') res = f; } }
  }
  return res;
}
/** Rectangular notch a × b (a along the incoming edge, b along the outgoing edge) at corner vertex i. */
export function cornerNotch(L, i, a, b, r = 0) {
  const n = L.length, A = L[(i - 1 + n) % n], P = L[i], B = L[(i + 1) % n];
  if (Math.abs(A[2] || 0) > 1e-9 || Math.abs(P[2] || 0) > 1e-9) return 'Corner notches go on corners between two straight edges.';
  const la = Math.hypot(A[0] - P[0], A[1] - P[1]), lb = Math.hypot(B[0] - P[0], B[1] - P[1]);
  if (a >= la - 1 || b >= lb - 1) return 'The notch is bigger than the board here.';
  const uIn = unit([P[0] - A[0], P[1] - A[1]]), uOut = unit([B[0] - P[0], B[1] - P[1]]);
  const Q1 = [P[0] - uIn[0] * a, P[1] - uIn[1] * a], Q2 = [Q1[0] + uOut[0] * b, Q1[1] + uOut[1] * b], Q3 = [P[0] + uOut[0] * b, P[1] + uOut[1] * b];
  let out = L.map((v) => [...v]);
  out.splice(i, 1, [r3(Q1[0]), r3(Q1[1]), 0], [r3(Q2[0]), r3(Q2[1]), 0], [r3(Q3[0]), r3(Q3[1]), 0]);
  out = dedupe(out);
  if (r > 0.5) { const k = out.findIndex((v) => Math.hypot(v[0] - Q2[0], v[1] - Q2[1]) < 0.05); const f = k >= 0 && filletAt(out, k, Math.min(r, a - 0.1, b - 0.1)); if (f && typeof f !== 'string') out = f; }
  return out;
}

// =================================================================== 2. shaped-board build

const AX = { x: 0, y: 1, z: 2 };
/** Face frame of a board: thickness axis, face size [U, V] and thickness T (docs/FREE_DESIGN.md S2). */
export function faceFrame(spec) {
  const w = Number(spec.w) || 600, d = Number(spec.d) || 18, h = Number(spec.h) || 720;
  const axis = spec.outlineAxis || (w <= d && w <= h ? 'x' : d <= h ? 'y' : 'z');
  if (axis === 'x') return { axis, U: d, V: h, T: w };
  if (axis === 'y') return { axis, U: w, V: h, T: d };
  return { axis, U: w, V: d, T: h };
}
const scaleLoop = (L, sx, sy) => {
  if (Math.abs(sx - 1) < 1e-6 && Math.abs(sy - 1) < 1e-6) return L.map((v) => [v[0], v[1], v[2] || 0]);
  if (Math.abs(sx - sy) < 1e-6) return L.map((v) => [r3(v[0] * sx), r3(v[1] * sy), v[2] || 0]);
  return tessellate(L, 0.05).map((p) => [r3(p[0] * sx), r3(p[1] * sy), 0]); // stretched arcs become fine polylines
};
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };

/** The effective shape of a board (scaled to the current size), or null for a plain board. */
export function panelShape(spec) {
  if (!Array.isArray(spec?.outline) || spec.outline.length < 2) return null;
  const F = faceFrame(spec), [U0, V0] = spec.outlineSize || [F.U, F.V];
  const sx = F.U / (U0 || F.U), sy = F.V / (V0 || F.V);
  const scaled = scaleLoop(spec.outline, sx, sy);
  const keepSegs = scaled.length === spec.outline.length;
  let outline = scaled, edgeProfiles = keepSegs ? spec.edgeProfiles || null : null, edgeBand = keepSegs ? spec.edgeBand || null : null;
  if (loopArea(outline) < 0) { // keep per-segment data aligned when reversing
    outline = reverseLoop(outline);
    const rev = (a) => (a ? a.slice(0, outline.length).reverse().map((_, k, arr) => arr[(k + 1) % arr.length]) : a);
    edgeProfiles = rev(edgeProfiles); edgeBand = rev(edgeBand);
  }
  const holes = (spec.holes || []).filter((h) => Array.isArray(h) && h.length >= 2).map((h) => orient(scaleLoop(h, sx, sy), false));
  return { axis: F.axis, U: F.U, V: F.V, T: F.T, lAxis: F.U >= F.V ? 'u' : 'v', outline, holes, edgeProfiles, edgeBand };
}
/** Map face (u, v, depth along thickness) to def-local XYZ. */
export const faceTo3 = (axis, u, v, t) => (axis === 'x' ? [t, u, v] : axis === 'y' ? [u, t, v] : [u, v, t]);

/** Build a shaped board: one prism prim + a cut-list row (contract S3). */
export function buildShapedPanel(spec, kit = {}) {
  const S = panelShape(spec);
  const { mat = 'C-WHITE', edge = '1 mm', label = 'Panel' } = spec;
  const outer = tessellate(S.outline, 0.08).map((p) => [r1(p[0] * 10) / 10, r1(p[1] * 10) / 10]);
  const holes = S.holes.map((h) => tessellate(h, 0.08).map((p) => [r1(p[0] * 10) / 10, r1(p[1] * 10) / 10]));
  const bb = bboxOf(outer), T = S.T, ax = S.axis;
  const base = { code: 'PANEL', label, role: 'Panel', tag: 'Cabinets', mat, shaped: true };
  let prim;
  if (ax === 'z') prim = { ...base, t: 'prism', axis: 'z', pts: outer, holes: holes.length ? holes : undefined, z: 0, depth: T, uv: [0.001, 0.001], min: [bb.x0, bb.y0, 0], size: [bb.x1 - bb.x0, bb.y1 - bb.y0, T] };
  else if (ax === 'y') prim = { ...base, t: 'prism', pts: outer, holes: holes.length ? holes : undefined, y: 0, depth: T, uv: [0.001, 0.001], min: [bb.x0, 0, bb.y0], size: [bb.x1 - bb.x0, T, bb.y1 - bb.y0] };
  else prim = { ...base, t: 'prism', pts: outer, holes: holes.length ? holes : undefined, y: -T, depth: T, pos: [0, 0, 0], rotZ: 90, uv: [0.001, 0.001], min: [bb.x0, -T, bb.y0], size: [bb.x1 - bb.x0, T, bb.y1 - bb.y0] };
  // drawing hooks (S5): the visible face loops and the full point cloud
  const face = ax === 'z' ? T : 0;
  prim.loops3 = [outer, ...holes].map((P) => P.map(([u, v]) => faceTo3(ax, u, v, face)));
  const lo = faceTo3(ax, bb.x0, bb.y0, 0), hi = faceTo3(ax, bb.x1, bb.y1, T);
  const bbox = { min: [0, 1, 2].map((k) => Math.min(lo[k], hi[k])), max: [0, 1, 2].map((k) => Math.max(lo[k], hi[k])) };
  const prims = [prim];
  // J-handle edges: a dark groove strip along that edge on the visible face (look only; CNC reads edgeProfiles)
  (S.edgeProfiles || []).forEach((pf, i) => {
    if (pf !== 'jhandle') return;
    const a = S.outline[i], b = S.outline[(i + 1) % S.outline.length];
    if (Math.abs(a[2] || 0) > 1e-9) return;
    const u = unit([b[0] - a[0], b[1] - a[1]]), nin = [-u[1], u[0]], g = 12;
    const q = [[a[0], a[1]], [b[0], b[1]], [b[0] + nin[0] * g, b[1] + nin[1] * g], [a[0] + nin[0] * g, a[1] + nin[1] * g]].map((p) => [r1(p[0]), r1(p[1])]);
    const gb = bboxOf(q), dep = Math.min(T, 1.2);
    const gp = { code: `JH-${i + 1}`, label: 'J-handle groove', role: 'Groove', tag: 'Cabinets', mat: 'P-BLACK', t: 'prism', pts: q };
    if (ax === 'z') Object.assign(gp, { axis: 'z', z: T - dep + 0.3, depth: dep, min: [gb.x0, gb.y0, T - dep], size: [gb.x1 - gb.x0, gb.y1 - gb.y0, dep] });
    else if (ax === 'y') Object.assign(gp, { y: -0.3, depth: dep, min: [gb.x0, -0.3, gb.y0], size: [gb.x1 - gb.x0, dep, gb.y1 - gb.y0] });
    else Object.assign(gp, { y: -dep + 0.3 - T + T, depth: dep, pos: [0, 0, 0], rotZ: 90, min: [gb.x0, -dep, gb.y0], size: [gb.x1 - gb.x0, dep, gb.y1 - gb.y0] });
    prims.push(gp);
  });
  // cut-list row: bounding size, real banding length
  const U = bb.x1 - bb.x0, V = bb.y1 - bb.y0, L = r1(Math.max(U, V)), W = r1(Math.min(U, V));
  const edgeLen = {};
  S.outline.forEach((a, i) => {
    const type = S.edgeBand?.[i] ?? edge;
    if (!type || type === '-' || type === 'none') return;
    edgeLen[type] = r1((edgeLen[type] || 0) + segLength(a, S.outline[(i + 1) % S.outline.length]));
  });
  const key = hashStr(JSON.stringify([S.outline, S.holes, S.edgeBand, S.edgeProfiles]));
  const band = Object.keys(edgeLen);
  const part = {
    code: 'PANEL', name: `${label} · shaped`, role: 'Panel', L, W, T: r1(T), qty: 1, mat, codes: ['PANEL'], shaped: true,
    edges: { L1: band.length ? `${band.join(' + ')} outline` : '-', L2: '-', W1: '-', W2: '-', shape: key },
    edgeLen, shape: S,
  };
  void kit;
  return { prims, movers: [], parts: [part], hardware: [], bbox };
}
REGISTRY.shapedPanel = buildShapedPanel;

// ------------------------------------------------------------------- spec edits

/** Make sure the spec has an outline in the current face size (bakes any resize into the loops). */
export function ensureShape(s) {
  const F = faceFrame(s);
  if (!Array.isArray(s.outline) || s.outline.length < 2) {
    s.outlineAxis = F.axis; s.outlineSize = [F.U, F.V]; s.outline = rectLoop(0, 0, F.U, F.V); delete s.holes; delete s.edgeProfiles; delete s.edgeBand;
    return s;
  }
  s.outlineAxis ||= F.axis;
  const S = panelShape(s);
  if (!s.outlineSize || Math.abs(s.outlineSize[0] - F.U) > 0.01 || Math.abs(s.outlineSize[1] - F.V) > 0.01 || loopArea(s.outline) < 0) {
    s.outline = S.outline; s.holes = S.holes; if (S.edgeProfiles) s.edgeProfiles = S.edgeProfiles; else delete s.edgeProfiles; if (S.edgeBand) s.edgeBand = S.edgeBand; else delete s.edgeBand;
    s.outlineSize = [F.U, F.V];
  }
  if (!s.holes?.length) delete s.holes;
  return s;
}
/** After the outline changed: keep the board's w/d/h = outline bounds (the outline may grow past the old size). */
export function fitToOutline(s) {
  const P = tessellate(s.outline, 0.1), bb = bboxOf(P), F = faceFrame(s);
  if (bb.x0 < -0.05 || bb.y0 < -0.05) { // shift so the min corner stays the origin
    const dx = bb.x0 < -0.05 ? r3(-bb.x0) : 0, dy = bb.y0 < -0.05 ? r3(-bb.y0) : 0, mv = (L) => L.map((v) => [r3(v[0] + dx), r3(v[1] + dy), v[2] || 0]);
    s.outline = mv(s.outline); if (s.holes) s.holes = s.holes.map(mv);
    s._shift = [dx, dy];
  }
  const P2 = tessellate(s.outline, 0.1), b2 = bboxOf(P2), U = r1(Math.max(b2.x1, 1)), V = r1(Math.max(b2.y1, 1));
  if (F.axis === 'x') { s.d = U; s.h = V; } else if (F.axis === 'y') { s.w = U; s.h = V; } else { s.w = U; s.d = V; }
  s.outlineSize = [U, V];
  // drop per-segment data that no longer lines up
  for (const k of ['edgeProfiles', 'edgeBand']) if (s[k] && s[k].length !== s.outline.length) s[k] = s.outline.map((_, i) => s[k][i] ?? null);
  return s;
}
/** Round (or chamfer) the two front corners of a board in one go (front = v = 0 edge for horizontal boards, u = 0 for uprights). */
export function roundCorners(s, r, which = 'front', chamfer = false) {
  ensureShape(s);
  const F = faceFrame(s), L = s.outline, bb = bboxOf(L);
  const want = (v) => {
    if (which === 'all') return true;
    if (F.axis === 'z') return which === 'front' ? Math.abs(v[1] - bb.y0) < 0.5 : Math.abs(v[1] - bb.y1) < 0.5;
    if (F.axis === 'x') return which === 'front' ? Math.abs(v[0] - bb.x0) < 0.5 : Math.abs(v[0] - bb.x1) < 0.5;
    return which === 'front' ? Math.abs(v[1] - bb.y1) < 0.5 : Math.abs(v[1] - bb.y0) < 0.5; // facing boards: "front" = top corners
  };
  const targets = L.filter((v) => want(v)).map((v) => [v[0], v[1]]);
  let out = L, err = null;
  for (const t of targets) {
    const i = out.findIndex((v) => Math.hypot(v[0] - t[0], v[1] - t[1]) < 0.05);
    if (i < 0) continue;
    const f = chamfer ? chamferAt(out, i, r) : filletAt(out, i, r);
    if (typeof f === 'string') err = f; else out = f;
  }
  s.outline = out;
  return err ? [err] : [];
}

// =================================================================== 3. the 2D editor (browser)

const PROFILE_KINDS = [['', 'Square'], ['r2', 'Round R2'], ['r3', 'Round R3'], ['chamfer', 'Chamfer'], ['jhandle', 'J-handle']];
const EDGE_TYPES = [['', 'As the board'], ['-', 'No banding'], ['0.4 mm', '0.4 mm'], ['1 mm', '1 mm'], ['2 mm', '2 mm']];
const TOOLS = [
  ['select', '↖', 'Select / drag'], ['line', '╱', 'Line'], ['arc3', '◠', 'Arc (3 points)'], ['arct', '⌒', 'Tangent arc'], ['circle', '◯', 'Circle'], ['rect', '▭', 'Rectangle'],
  ['fillet', '◜', 'Rounded corner'], ['chamfer', '◸', 'Chamfer'], ['offset', '⧈', 'Offset'], ['hole', '⊚', 'Cut-out / hole'],
];
const PRESETS = [['corner', 'Corner notch'], ['pipe', 'Pipe cut-out'], ['cable', 'Cable hole'], ['grip', 'Handle grip']];
const ED = {
  defId: null, mode: 'panel', tool: 'select', chain: [], tmp: null, hover: null, snap: null, sel: null, drag: null, msg: '',
  P: { r: 20, c: 10, off: 10, holeD: 35, notchW: 100, notchD: 60, notchR: 0, pipeW: 80, pipeD: 120, cableD: 60, gripW: 150, gripD: 35, gripR: 10, grid: 10, rectR: 0, asHole: false },
};
let PREVIEW = null; // transient loops while dragging: { outline, holes }

/** Editing target: a board, or (from profiles.js) a profile definition's custom section. */
export const TARGETS = {
  panel: {
    title: (d) => `Shape · ${d.label || d.name}`,
    loops(d) { const S = panelShape(d.spec); if (S) return { outline: S.outline, holes: S.holes, U: S.U, V: S.V, edgeProfiles: S.edgeProfiles, edgeBand: S.edgeBand }; const F = faceFrame(d.spec); return { outline: rectLoop(0, 0, F.U, F.V), holes: [], U: F.U, V: F.V }; },
    edit(d, label, fn) {
      const M = app().model;
      let err = [];
      M.op(label, () => {
        let shift = null, axis = 'z';
        M.updateDefinition(d.id, (dd) => { const s = dd.spec; ensureShape(s); err = fn(s) || []; if (!err.length) { fitToOutline(s); shift = s._shift; delete s._shift; axis = faceFrame(s).axis; } });
        if (shift) for (const inst of M.instancesOf(d.id)) M.updateInstance(inst.id, (i) => { // the outline grew past the origin: keep the board where it was
          const l = faceTo3(axis, -shift[0], -shift[1], 0), c = Math.cos((i.rot * Math.PI) / 180), sn = Math.sin((i.rot * Math.PI) / 180);
          i.pos = [r1(i.pos[0] + l[0] * c - l[1] * sn), r1(i.pos[1] + l[0] * sn + l[1] * c), r1(i.pos[2] + l[2])];
        });
      });
      return err;
    },
    holes: true,
    axisLabel(d) { const a = faceFrame(d.spec).axis; return a === 'z' ? ['X (width)', 'Y (depth) · front at the bottom'] : a === 'y' ? ['X (width)', 'Z (height)'] : ['Y (depth) · front on the left', 'Z (height)']; },
  },
};
const target = () => TARGETS[ED.mode];
const curDef = () => (ED.defId ? app()?.model.definitions.get(ED.defId) : null);

function loopsNow(d) { return PREVIEW || target().loops(d); }
function allLoops(Lp) { return [['o', Lp.outline], ...Lp.holes.map((h, k) => [k, h])]; }

/** Editor drawing. */
export function shapeSVG(d, interactive = true, loops = null, mode = ED.mode) {
  const Lp = loops || loopsNow(d), T = TARGETS[mode];
  const P = tessellate(Lp.outline, 0.2), bb = bboxOf([...P, [0, 0], [Lp.U, Lp.V]]);
  const W = bb.x1 - bb.x0, H = bb.y1 - bb.y0, M = Math.max(W, H), fz = clamp(M / 45, 6, 60);
  const pad = 3.4 * fz, Y = (v) => bb.y1 - v + bb.y0; // flip: v up
  const pt = (p) => `${r1(p[0])},${r1(Y(p[1]))}`;
  const pathOf = (L) => { const pts = tessellate(L, Math.max(0.05, M / 8000)); return `M${pts.map(pt).join('L')}Z`; };
  let g = '';
  // grid
  if (interactive) {
    const step = ED.P.grid >= 1 ? Math.max(ED.P.grid, 10 ** Math.floor(Math.log10(M / 12))) : 50;
    let gl = '';
    for (let x = Math.floor(bb.x0 / step) * step; x <= bb.x1 + 0.01; x += step) gl += `M${r1(x)} ${r1(Y(bb.y1))}V${r1(Y(bb.y0))}`;
    for (let y = Math.floor(bb.y0 / step) * step; y <= bb.y1 + 0.01; y += step) gl += `M${r1(bb.x0)} ${r1(Y(y))}H${r1(bb.x1)}`;
    g += `<path d="${gl}" stroke="#e3e6ea" stroke-width="${r1(fz * 0.05)}" fill="none"/>`;
  }
  // board
  g += `<path d="${pathOf(Lp.outline)}${Lp.holes.map((h) => pathOf(h).replace(/^M/, ' M')).join('')}" fill="#c9cdd3" fill-rule="evenodd" stroke="#3b4048" stroke-width="${r1(fz * 0.1)}"/>`;
  // segments (hit + highlight), edge profile marks
  const segs = [];
  for (const [lk, L] of allLoops(Lp)) L.forEach((a, i) => {
    const b = L[(i + 1) % L.length], pts = [...segPoints(a, b, Math.max(0.05, M / 6000)), [b[0], b[1]]];
    const on = ED.sel?.kind === 's' && ED.sel.loop === lk && ED.sel.i === i;
    const pf = lk === 'o' ? Lp.edgeProfiles?.[i] : null, eb = lk === 'o' ? Lp.edgeBand?.[i] : null;
    const col = on ? '#e8590c' : pf ? '#075da8' : eb === '-' ? '#9aa1ab' : 'transparent';
    segs.push(`<polyline class="sx-seg" data-l="${lk}" data-i="${i}" points="${pts.map(pt).join(' ')}" fill="none" stroke="${col}" stroke-width="${r1(fz * (on ? 0.35 : 0.25))}" ${interactive ? '' : 'pointer-events="none"'}/>`);
    if (interactive) segs.push(`<polyline class="sx-hit" data-l="${lk}" data-i="${i}" points="${pts.map(pt).join(' ')}" fill="none" stroke="transparent" stroke-width="${r1(fz * 1.1)}"/>`);
  });
  g += segs.join('');
  // chain in progress + rubber band
  if (interactive && (ED.chain.length || ED.tmp)) {
    const ch = ED.chain.map((v) => [...v]);
    const tmp = ED.tmp;
    let pts = [];
    ch.forEach((v, i) => { const nx = ch[i + 1] || (tmp?.end ? [...tmp.end, 0] : null); if (nx) pts.push(...segPoints(v, nx, 0.5)); else pts.push([v[0], v[1]]); });
    if (tmp?.end) pts.push(tmp.end);
    if (tmp?.shape) pts = tmp.shape;
    if (pts.length > 1) g += `<polyline points="${pts.map(pt).join(' ')}" fill="${tmp?.shape ? 'rgba(232,89,12,0.12)' : 'none'}" stroke="#e8590c" stroke-width="${r1(fz * 0.18)}" stroke-dasharray="${tmp?.shape ? 'none' : `${r1(fz * 0.5)} ${r1(fz * 0.25)}`}"/>`;
    for (const v of ch) g += `<circle cx="${r1(v[0])}" cy="${r1(Y(v[1]))}" r="${r1(fz * 0.3)}" fill="#fff" stroke="#e8590c" stroke-width="${r1(fz * 0.1)}"/>`;
  }
  // vertices + arc/mid handles (select tool)
  if (interactive) for (const [lk, L] of allLoops(Lp)) L.forEach((a, i) => {
    const on = ED.sel?.kind === 'v' && ED.sel.loop === lk && ED.sel.i === i;
    g += `<rect class="sx-v" data-l="${lk}" data-i="${i}" x="${r1(a[0] - fz * 0.35)}" y="${r1(Y(a[1]) - fz * 0.35)}" width="${r1(fz * 0.7)}" height="${r1(fz * 0.7)}" fill="${on ? '#e8590c' : '#fff'}" stroke="#3b4048" stroke-width="${r1(fz * 0.08)}"/>`;
    if (ED.tool === 'select') { const m = segPointAt(a, L[(i + 1) % L.length], 0.5); g += `<circle class="sx-m" data-l="${lk}" data-i="${i}" cx="${r1(m[0])}" cy="${r1(Y(m[1]))}" r="${r1(fz * 0.28)}" fill="#075da8" fill-opacity="0.55"/>`; }
  });
  // snap marker + live text
  if (interactive && ED.snap) {
    const s = ED.snap.p, c = { v: '#087b57', m: '#075da8', e: '#c07812', g: '#7a8089', c: '#087b57', o: '#7a8089' }[ED.snap.k] || '#7a8089';
    g += `<circle cx="${r1(s[0])}" cy="${r1(Y(s[1]))}" r="${r1(fz * 0.45)}" fill="none" stroke="${c}" stroke-width="${r1(fz * 0.14)}"/><text x="${r1(s[0] + (s[0] > (bb.x0 + bb.x1) / 2 ? -fz * 0.7 : fz * 0.7))}" y="${r1(Y(s[1]) - fz * 0.6)}" font-size="${r1(fz * 0.8)}" fill="${c}"${s[0] > (bb.x0 + bb.x1) / 2 ? ' text-anchor="end"' : ''}>${esc(SNAPNAME[ED.snap.k] || '')}</text>`; // label points inwards so it never leaves the sheet
  }
  // overall dims
  const dim = (x0, x1, y, txt) => `<path d="M${r1(x0)} ${r1(y)}H${r1(x1)}M${r1(x0)} ${r1(y - fz * 0.35)}v${r1(fz * 0.7)}M${r1(x1)} ${r1(y - fz * 0.35)}v${r1(fz * 0.7)}" stroke="#3b4048" stroke-width="${r1(fz * 0.06)}" fill="none"/><text x="${r1((x0 + x1) / 2)}" y="${r1(y + fz * 1.2)}" font-size="${r1(fz * 0.9)}" text-anchor="middle" fill="#3b4048">${txt}</text>`;
  const ob = bboxOf(P);
  g += dim(ob.x0, ob.x1, Y(ob.y0) + fz * 1.2, Math.round(ob.x1 - ob.x0));
  const vx = ob.x0 - fz * 1.4;
  g += `<path d="M${r1(vx)} ${r1(Y(ob.y0))}V${r1(Y(ob.y1))}" stroke="#3b4048" stroke-width="${r1(fz * 0.06)}"/><text x="${r1(vx - fz * 0.5)}" y="${r1(Y((ob.y0 + ob.y1) / 2))}" font-size="${r1(fz * 0.9)}" text-anchor="middle" fill="#3b4048" transform="rotate(-90 ${r1(vx - fz * 0.5)} ${r1(Y((ob.y0 + ob.y1) / 2))})">${Math.round(ob.y1 - ob.y0)}</text>`;
  if (interactive && T.axisLabel) { const [ua, va] = T.axisLabel(d); g += `<text x="${r1(bb.x1)}" y="${r1(Y(bb.y0) + fz * 3.6)}" font-size="${r1(fz * 0.7)}" text-anchor="end" fill="#7a8089">→ ${esc(ua)} · ↑ ${esc(va)}</text>`; }
  if (interactive) g += `<text class="sx-live" x="${r1(bb.x0)}" y="${r1(Y(bb.y1) - fz * 1.2)}" font-size="${r1(fz * 0.9)}" fill="#e8590c">${esc(ED.msg || '')}</text>`;
  const vb = [bb.x0 - pad, bb.y0 - pad * 0.8, W + 2 * pad, H + pad * 2].map(r1).join(' ');
  return `<svg class="sx-svg${interactive ? ' big' : ''}" viewBox="${vb}" data-y0="${r1(bb.y0)}" data-y1="${r1(bb.y1)}" data-fz="${r1(fz)}" xmlns="http://www.w3.org/2000/svg">${g}</svg>`;
}
const SNAPNAME = { v: 'Endpoint', m: 'Midpoint', e: 'On edge', g: 'Grid', c: 'Centre', o: 'Square' };

function toolbarHTML() {
  const P = ED.P, n = (k, l, step = 1) => `<label class="sx-f"><span>${esc(l)}</span><input type="number" step="${step}" data-sxp="${k}" value="${P[k]}"/></label>`;
  const tools = TOOLS.filter(([k]) => target().holes || !['hole', 'circle'].includes(k));
  let h = `<div class="sx-bar">${tools.map(([k, ic, l]) => `<button class="btn sx-tool ${ED.tool === k ? 'primary' : ''}" data-sxt="${k}" title="${esc(l)}"><span>${ic}</span> <span>${esc(l)}</span></button>`).join('')}</div>`;
  if (target().holes) h += `<div class="sx-bar"><span class="sx-lab">Presets:</span>${PRESETS.map(([k, l]) => `<button class="btn sx-tool ${ED.tool === 'preset:' + k ? 'primary' : ''}" data-sxt="preset:${k}">${esc(l)}</button>`).join('')}</div>`;
  const opts = {
    fillet: n('r', 'Radius'), chamfer: n('c', 'Chamfer'), offset: `${n('off', 'Distance (+ out)')}<label class="sx-f chk"><input type="checkbox" data-sxp="asHole" ${P.asHole ? 'checked' : ''}/><span>Keep the original (adds a cut-out)</span></label>`,
    hole: n('holeD', 'Diameter'), rect: n('rectR', 'Corner radius'), 'preset:corner': `${n('notchW', 'Width')}${n('notchD', 'Depth')}${n('notchR', 'Inner radius')}`,
    'preset:pipe': `${n('pipeW', 'Width')}${n('pipeD', 'Depth')}`, 'preset:cable': n('cableD', 'Diameter'), 'preset:grip': `${n('gripW', 'Width')}${n('gripD', 'Depth')}${n('gripR', 'Radius')}`,
  }[ED.tool] || '';
  h += `<div class="sx-bar">${opts}${n('grid', 'Grid')}<label class="sx-f vcb"><span>Value</span><input class="sx-vcb" placeholder="150 · 150,40 · r40" title="Type a length, dx,dy, or r + radius, then Enter"/></label></div>`;
  return h;
}
const HINTS = {
  select: 'Drag a corner to move it, drag a blue dot to bend that edge into an arc. Click an edge or corner for options.',
  line: 'Click points; click the first point to close. Inside the board it becomes a cut-out, otherwise the new outline. Type 150 (length) or 150,40.',
  arc3: 'Click the start, the end, then a point on the arc (or type r + radius).',
  arct: 'Continues tangent from the last edge: click the end point. Start with a line.',
  circle: 'Click the centre, then the radius (or type it). Inside the board: a round hole.',
  rect: 'Click two corners or type width,height. Inside the board: a cut-out.',
  fillet: 'Click a corner to round it. Type r40 to change the radius.',
  chamfer: 'Click a corner to chamfer it.',
  offset: 'Click an edge of the outline or a cut-out: it moves by the distance (+ outwards).',
  hole: 'Click to place a round hole.',
  'preset:corner': 'Click a corner for a rectangular notch.', 'preset:pipe': 'Click an edge where the pipe comes in.',
  'preset:cable': 'Click to place a cable hole.', 'preset:grip': 'Click an edge for a finger grip.',
};
function selHTML(d) {
  if (!ED.sel) return `<p class="hint">${esc(HINTS[ED.tool] || '')}</p>`;
  const Lp = loopsNow(d), L = ED.sel.loop === 'o' ? Lp.outline : Lp.holes[ED.sel.loop];
  if (!L) return '';
  const i = ED.sel.i, a = L[i], b = L[(i + 1) % L.length], opt = (v, l, c) => `<option value="${esc(v)}" ${String(v) === String(c ?? '') ? 'selected' : ''}>${esc(l)}</option>`;
  if (ED.sel.kind === 'v') {
    return `<div class="sx-sel"><b>Corner</b> <span>${r1(a[0])}, ${r1(a[1])}</span>
      <div class="btn-row"><button class="btn" data-sxa="fillet">Round r${ED.P.r}</button><button class="btn" data-sxa="chamfer">Chamfer ${ED.P.c}</button>${target().holes ? `<button class="btn" data-sxa="cnotch">Corner notch</button>` : ''}<button class="btn danger" data-sxa="vdel">Delete point</button></div></div>`;
  }
  const len = segLength(a, b), arc = Math.abs(a[2] || 0) > 1e-9, R = arc ? arcCenter(a, b, a[2]).r : 0;
  let h = `<div class="sx-sel"><b>${ED.sel.loop === 'o' ? 'Edge' : 'Cut-out edge'}</b> <span>${Math.round(len)} mm${arc ? ` · arc r${Math.round(R)}` : ''}</span>
    <div class="btn-row">${arc ? '<button class="btn" data-sxa="straight">Make straight</button>' : '<button class="btn" data-sxa="bend">Bend (arc)</button>'}<button class="btn" data-sxa="split">Add point</button>${ED.sel.loop !== 'o' ? '<button class="btn danger" data-sxa="hdel">Remove cut-out</button>' : ''}</div>`;
  if (ED.sel.loop === 'o' && target().holes) {
    h += `<div class="sx-bar"><label class="sx-f"><span>Edge profile</span><select data-sxe="edgeProfiles">${PROFILE_KINDS.map(([v, l]) => opt(v, l, Lp.edgeProfiles?.[i] || '')).join('')}</select></label>
      <label class="sx-f"><span>Edge banding</span><select data-sxe="edgeBand">${EDGE_TYPES.map(([v, l]) => opt(v, l, Lp.edgeBand?.[i] || '')).join('')}</select></label>
      <button class="btn" data-sxa="edge-all">Same on all edges</button></div>`;
  }
  return h + '</div>';
}
function footHTML(d) {
  const T = target();
  if (ED.mode !== 'panel') return T.foot?.(d) || '';
  const S = panelShape(d.spec), F = faceFrame(d.spec);
  const per = S ? Math.round(loopLength(S.outline)) : Math.round(2 * (F.U + F.V));
  return `<div class="sx-foot"><span>${S ? `${S.holes.length} cut-out${S.holes.length === 1 ? '' : 's'} · outline ${per} mm` : 'Plain rectangle'}</span>
    <span class="btn-row"><button class="btn" data-sxa="undo">↶ Undo</button><button class="btn" data-sxa="redo">↷ Redo</button>${S ? '<button class="btn danger" data-sxa="reset">Back to a plain rectangle</button>' : ''}</span></div>`;
}
function renderEditor() {
  const host = HAS_DOM && document.querySelector('#modal-body .sx-host'), d = curDef();
  if (!host || document.querySelector('#modal')?.classList.contains('hidden') || !d) { if (!host) { ED.defId = null; ED.chain = []; ED.tmp = null; } return; }
  const focus = document.activeElement?.classList?.contains('sx-vcb');
  host.innerHTML = `${toolbarHTML()}<div class="sx-draw">${shapeSVG(d, true)}</div>${selHTML(d)}${footHTML(d)}`;
  if (focus) host.querySelector('.sx-vcb')?.focus();
}
function redrawSVG() {
  const box = HAS_DOM && document.querySelector('#modal-body .sx-host .sx-draw'), d = curDef();
  if (box && d) box.innerHTML = shapeSVG(d, true);
}
/** Open the editor for a definition (`mode` = 'panel' or a target registered by another module). */
export function openShapeEditor(A, def, mode = 'panel') {
  ED.defId = def.id; ED.mode = mode; ED.tool = 'select'; ED.chain = []; ED.tmp = null; ED.sel = null; ED.msg = ''; PREVIEW = null;
  A.modal(TARGETS[mode].title(def), '<div class="sx-host"></div>');
  renderEditor();
}

// ------------------------------------------------------------------- editing operations

function commit(label, fn) {
  const d = curDef();
  if (!d) return;
  const err = target().edit(d, label, fn);
  if (err?.length) app().toast(err.join(' '));
  PREVIEW = null;
  renderEditor();
}
const getLoop = (s, lk) => (lk === 'o' ? s.outline : s.holes?.[lk]);
const setLoop = (s, lk, L) => { if (lk === 'o') s.outline = L; else s.holes[lk] = L; };
function addClosed(L, label = 'Draw shape') {
  const d = curDef(); if (!d) return;
  const Lp = target().loops(d), outerP = tessellate(Lp.outline, 0.5), P = tessellate(L, 0.5);
  const inside = target().holes && P.every((p) => pointInPoly(p, outerP));
  if (Math.abs(loopArea(L)) < 1) return app().toast('The shape is too small.');
  if (inside || ED.P.asHole && target().holes) commit(label === 'Draw shape' ? 'Add cut-out' : label, (s) => { s.holes = [...(s.holes || []), orient(L, false)]; });
  else commit('New outline', (s) => {
    const old = target().holes ? (s.holes || []) : [];
    s.outline = orient(L, true);
    const NP = tessellate(s.outline, 0.5);
    s.holes = old.filter((h) => tessellate(h, 0.5).every((p) => pointInPoly(p, NP)));
    delete s.edgeProfiles; delete s.edgeBand;
  });
}
function closeChain() {
  const L = ED.chain.map((v) => [r3(v[0]), r3(v[1]), r3(v[2] || 0)]);
  ED.chain = []; ED.tmp = null;
  if (L.length < 2 || (L.length === 2 && !L[0][2] && !L[1][2])) return renderEditor();
  addClosed(dedupe(L));
}
/** Click / snapped point p for the current tool. */
function toolClick(p, hit) {
  const d = curDef(), Lp = loopsNow(d), P = ED.P, t = ED.tool;
  if (t === 'line' || t === 'arc3' || t === 'arct') {
    const ch = ED.chain;
    if (ch.length >= 2 && Math.hypot(p[0] - ch[0][0], p[1] - ch[0][1]) < 0.5) { // close
      if (t === 'arct' && ch.length) { const prev = ch.at(-2), last = ch.at(-1); ch.at(-1)[2] = tangentBulge(last, prev ? endTangent(prev, last) : [1, 0], p); }
      else if (t === 'arc3' && ED.tmp?.stage === 2) ch.at(-1)[2] = ED.tmp.bulge || 0;
      return closeChain();
    }
    if (!ch.length) { ch.push([p[0], p[1], 0]); ED.tmp = t === 'arc3' ? { stage: 1 } : null; return redrawSVG(); }
    if (t === 'line') { ch.push([p[0], p[1], 0]); return redrawSVG(); }
    if (t === 'arct') {
      const last = ch.at(-1), prev = ch.at(-2);
      last[2] = r3(tangentBulge(last, prev ? endTangent(prev, last) : [1, 0], p));
      ch.push([p[0], p[1], 0]); ED.tmp = null; return redrawSVG();
    }
    // arc3: stage 1 = end chosen next, stage 2 = point on arc
    if (!ED.tmp || ED.tmp.stage === 1) { ED.tmp = { stage: 2, endPt: p, bulge: 0 }; return redrawSVG(); }
    ch.at(-1)[2] = r3(ED.tmp.bulge || 0); ch.push([ED.tmp.endPt[0], ED.tmp.endPt[1], 0]); ED.tmp = { stage: 1 };
    if (Math.hypot(ch.at(-1)[0] - ch[0][0], ch.at(-1)[1] - ch[0][1]) < 0.5) { ch.pop(); return closeChain(); }
    return redrawSVG();
  }
  if (t === 'circle') {
    if (!ED.tmp?.c) { ED.tmp = { c: p }; return redrawSVG(); }
    const r = Math.hypot(p[0] - ED.tmp.c[0], p[1] - ED.tmp.c[1]); const c = ED.tmp.c; ED.tmp = null;
    if (r < 0.5) return redrawSVG();
    return addClosed(circleLoop(c[0], c[1], r), 'Add round hole');
  }
  if (t === 'rect') {
    if (!ED.tmp?.a) { ED.tmp = { a: p }; return redrawSVG(); }
    const a = ED.tmp.a; ED.tmp = null;
    if (Math.abs(p[0] - a[0]) < 1 || Math.abs(p[1] - a[1]) < 1) return redrawSVG();
    return addClosed(rectLoop(a[0], a[1], p[0], p[1], P.rectR), 'Add cut-out');
  }
  if (t === 'hole' || t === 'preset:cable') return addClosed(circleLoop(p[0], p[1], (t === 'hole' ? P.holeD : P.cableD) / 2), t === 'hole' ? 'Add round hole' : 'Cable hole');
  if (t === 'fillet' || t === 'chamfer' || t === 'preset:corner') {
    const v = nearestVertex(Lp, p, true);
    if (!v) return app().toast('Click on a corner.');
    const label = { fillet: 'Round corner', chamfer: 'Chamfer corner', 'preset:corner': 'Corner notch' }[t];
    return commit(label, (s) => {
      const L = getLoop(s, v.loop);
      const f = t === 'fillet' ? filletAt(L, v.i, P.r) : t === 'chamfer' ? chamferAt(L, v.i, P.c) : cornerNotch(L, v.i, P.notchW, P.notchD, P.notchR);
      if (typeof f === 'string') return [f];
      setLoop(s, v.loop, f);
      if (v.loop === 'o') { delete s.edgeProfiles; delete s.edgeBand; }
    });
  }
  if (t === 'offset') {
    const sg = hit || nearestSeg(Lp, p);
    if (!sg) return app().toast('Click an edge of the outline or a cut-out.');
    return commit('Offset', (s) => {
      const L = getLoop(s, sg.loop), dist = sg.loop === 'o' ? P.off : -P.off; // holes are clockwise: + still grows the board
      const o = offsetLoop(orient(L, true), sg.loop === 'o' ? P.off : -P.off);
      if (o.length < 2 || Math.abs(loopArea(o)) < 1) return ['The offset shape vanished — use a smaller distance.'];
      void dist;
      if (P.asHole) { if (sg.loop !== 'o' || P.off >= 0) return ['Keep the original works inwards on the outline: use a negative distance.']; s.holes = [...(s.holes || []), orient(o, false)]; return; }
      setLoop(s, sg.loop, sg.loop === 'o' ? orient(o, true) : orient(o, false));
      if (sg.loop === 'o') { delete s.edgeProfiles; delete s.edgeBand; }
    });
  }
  if (t === 'preset:pipe' || t === 'preset:grip') {
    const sg = hit?.loop === 'o' ? hit : nearestSeg({ outline: Lp.outline, holes: [] }, p);
    if (!sg || sg.loop !== 'o') return app().toast('Click an edge of the outline.');
    return commit(t === 'preset:pipe' ? 'Pipe cut-out' : 'Handle grip', (s) => {
      const L = s.outline, a = L[sg.i], at = Math.hypot(sg.p[0] - a[0], sg.p[1] - a[1]);
      const f = t === 'preset:pipe' ? notchOnEdge(L, sg.i, at, P.pipeW, P.pipeD, 'u') : notchOnEdge(L, sg.i, at, P.gripW, P.gripD, 'rect', P.gripR);
      if (typeof f === 'string') return [f];
      s.outline = f; delete s.edgeProfiles; delete s.edgeBand;
    });
  }
}
function nearestVertex(Lp, p, cornersOnly = false) {
  let best = null;
  for (const [lk, L] of allLoops(Lp)) L.forEach((v, i) => { const dd = Math.hypot(v[0] - p[0], v[1] - p[1]); if (dd < (best?.d ?? Infinity)) best = { loop: lk, i, d: dd }; });
  void cornersOnly;
  return best && best.d < snapTol() * 1.5 ? best : null;
}
function nearestSeg(Lp, p) {
  let best = null;
  for (const [lk, L] of allLoops(Lp)) L.forEach((a, i) => { const q = nearestOnSeg(a, L[(i + 1) % L.length], p); if (q.d < (best?.d ?? Infinity)) best = { loop: lk, i, d: q.d, p: q.p, t: q.t }; });
  return best && best.d < snapTol() * 2 ? best : null;
}
let TOL = 5;
const snapTol = () => TOL;
/** Snap a raw point: vertices, midpoints, centres, edges, square to the last point, grid. */
function snapPoint(raw, { skip } = {}) {
  const d = curDef(), Lp = loopsNow(d), tol = snapTol();
  let best = null;
  const tryP = (p, k, pri) => { const dd = Math.hypot(p[0] - raw[0], p[1] - raw[1]); if (dd < tol && (!best || dd - pri < best.dd - best.pri)) best = { p: [r1(p[0]), r1(p[1])], k, dd, pri }; };
  for (const [lk, L] of allLoops(Lp)) L.forEach((v, i) => {
    if (skip && skip.loop === lk && (skip.i === i)) return;
    tryP(v, 'v', tol * 0.6);
    const nx = L[(i + 1) % L.length];
    if (!(skip && skip.loop === lk && (skip.i === (i + 1) % L.length))) tryP(segPointAt(v, nx, 0.5), 'm', tol * 0.5);
    if (Math.abs(v[2] || 0) > 1e-9) tryP(arcCenter(v, nx, v[2]).c, 'c', tol * 0.4);
  });
  for (const v of ED.chain) tryP(v, 'v', tol * 0.6);
  if (best) return best;
  for (const [lk, L] of allLoops(Lp)) L.forEach((a, i) => { if (skip && skip.loop === lk && (skip.i === i || skip.i === (i + 1) % L.length)) return; const q = nearestOnSeg(a, L[(i + 1) % L.length], raw); if (q.d < tol * 0.7 && (!best || q.d < best.dd)) best = { p: [r1(q.p[0]), r1(q.p[1])], k: 'e', dd: q.d, pri: 0 }; });
  if (best) return best;
  const last = ED.chain.at(-1) || ED.tmp?.a || ED.tmp?.c;
  const G = ED.P.grid > 0 ? ED.P.grid : 1, gp = [Math.round(raw[0] / G) * G, Math.round(raw[1] / G) * G];
  if (last) {
    const dx = raw[0] - last[0], dy = raw[1] - last[1];
    if (Math.abs(dy) < tol * 0.6 && Math.abs(dx) > tol) return { p: [gp[0], r1(last[1])], k: 'o', dd: 0 };
    if (Math.abs(dx) < tol * 0.6 && Math.abs(dy) > tol) return { p: [r1(last[0]), gp[1]], k: 'o', dd: 0 };
  }
  return { p: gp, k: 'g', dd: 0 };
}
/** Rubber band for the current tool at point p. */
function updateTmp(p) {
  const t = ED.tool, ch = ED.chain;
  ED.msg = '';
  if ((t === 'line' || t === 'arct' || t === 'arc3') && ch.length) {
    const last = ch.at(-1);
    if (t === 'line') { ED.tmp = { end: p }; ED.msg = `${Math.round(Math.hypot(p[0] - last[0], p[1] - last[1]))} mm`; }
    else if (t === 'arct') { const prev = ch.at(-2), b = tangentBulge(last, prev ? endTangent(prev, last) : [1, 0], p); const save = last[2]; last[2] = b; ED.tmp = { shape: [...ch.slice(0, -1).flatMap((v, i) => segPoints(v, ch[i + 1], 0.5)), ...segPoints(last, p, 0.3), p] }; last[2] = save; ED.msg = Math.abs(b) > 1e-6 ? `r${Math.round(arcCenter(last, p, b).r)}` : ''; }
    else if (ED.tmp?.stage === 2) { const b = bulgeThrough(last, ED.tmp.endPt, p); ED.tmp.bulge = b; const save = last[2]; last[2] = b; ED.tmp.shape = [...ch.slice(0, -1).flatMap((v, i) => segPoints(v, ch[i + 1], 0.5)), ...segPoints(last, ED.tmp.endPt, 0.3), ED.tmp.endPt]; last[2] = save; ED.msg = Math.abs(b) > 1e-6 ? `r${Math.round(arcCenter(last, ED.tmp.endPt, b).r)}` : ''; }
    else { ED.tmp = { stage: 1, end: p }; ED.msg = `${Math.round(Math.hypot(p[0] - last[0], p[1] - last[1]))} mm`; }
  } else if (t === 'circle' && ED.tmp?.c) { const r = Math.hypot(p[0] - ED.tmp.c[0], p[1] - ED.tmp.c[1]); ED.tmp.shape = r > 0.5 ? [...tessellate(circleLoop(ED.tmp.c[0], ED.tmp.c[1], r), 0.5), [ED.tmp.c[0] - r, ED.tmp.c[1]]] : null; ED.msg = `r${Math.round(r)}`; }
  else if (t === 'rect' && ED.tmp?.a) { const a = ED.tmp.a; ED.tmp.shape = [[a[0], a[1]], [p[0], a[1]], [p[0], p[1]], [a[0], p[1]], [a[0], a[1]]]; ED.msg = `${Math.round(Math.abs(p[0] - a[0]))} × ${Math.round(Math.abs(p[1] - a[1]))}`; }
  else if (t === 'hole' || t === 'preset:cable') { const r = (t === 'hole' ? ED.P.holeD : ED.P.cableD) / 2; ED.tmp = { shape: [...tessellate(circleLoop(p[0], p[1], r), 0.5), [p[0] - r, p[1]]] }; }
}
/** Typed value (Measurements box style). */
function typed(str) {
  const s = String(str || '').trim().toLowerCase();
  if (!s) return;
  const P = ED.P, m = s.match(/^r\s*(-?\d+(?:\.\d+)?)$/), c = s.match(/^c\s*(\d+(?:\.\d+)?)$/), xy = s.match(/^(-?\d+(?:\.\d+)?)\s*[,;x×]\s*(-?\d+(?:\.\d+)?)$/), num = s.match(/^(-?\d+(?:\.\d+)?)$/);
  const d = curDef(), Lp = loopsNow(d), t = ED.tool;
  if (m) {
    const r = Math.abs(Number(m[1]));
    if (ED.sel?.kind === 'v') { P.r = r; return selAct('fillet'); }
    if (ED.sel?.kind === 's') {
      const L = ED.sel.loop === 'o' ? Lp.outline : Lp.holes[ED.sel.loop], a = L[ED.sel.i], b = L[(ED.sel.i + 1) % L.length];
      const side = Math.abs(a[2] || 0) > 1e-9 ? -Math.sign(a[2]) : (ED.sel.loop === 'o' ? -1 : 1);
      const lk = ED.sel.loop, i = ED.sel.i;
      return commit('Edge radius', (sp) => { const LL = getLoop(sp, lk); LL[i][2] = r3(bulgeForRadius(LL[i], LL[(i + 1) % LL.length], r, side)); });
    }
    if (t === 'circle' && ED.tmp?.c) { const cc = ED.tmp.c; ED.tmp = null; return addClosed(circleLoop(cc[0], cc[1], r), 'Add round hole'); }
    if (t === 'arc3' && ED.tmp?.stage === 2 && ED.chain.length) { const last = ED.chain.at(-1), e = ED.tmp.endPt; const side = ED.tmp.bulge ? -Math.sign(ED.tmp.bulge) : 1; ED.tmp.bulge = bulgeForRadius(last, e, r, side); return toolClick(e); }
    if (t === 'hole') P.holeD = 2 * r; else if (t === 'preset:cable') P.cableD = 2 * r; else if (t === 'rect') P.rectR = r; else P.r = r;
    return renderEditor();
  }
  if (c) { P.c = Number(c[1]); if (ED.sel?.kind === 'v') return selAct('chamfer'); return renderEditor(); }
  const last = ED.chain.at(-1);
  if (xy) {
    const dx = Number(xy[1]), dy = Number(xy[2]);
    if (t === 'rect' && ED.tmp?.a) { const a = ED.tmp.a, h = ED.hover || [a[0] + 1, a[1] + 1]; return toolClick([a[0] + Math.sign(h[0] - a[0] || 1) * Math.abs(dx), a[1] + Math.sign(h[1] - a[1] || 1) * Math.abs(dy)]); }
    if (last) return toolClick([last[0] + dx, last[1] + dy]);
    if (t === 'preset:corner') { P.notchW = dx; P.notchD = dy; return renderEditor(); }
    if (t === 'preset:pipe') { P.pipeW = dx; P.pipeD = dy; return renderEditor(); }
    if (t === 'preset:grip') { P.gripW = dx; P.gripD = dy; return renderEditor(); }
    return toolClick([dx, dy]); // absolute start point
  }
  if (num) {
    const v = Number(num[1]);
    if ((t === 'line' || t === 'arc3') && last) {
      const h = ED.hover || [last[0] + 1, last[1]], u = unit([h[0] - last[0], h[1] - last[1]]);
      return toolClick([r1(last[0] + u[0] * v), r1(last[1] + u[1] * v)]);
    }
    if (t === 'circle' && ED.tmp?.c) { const cc = ED.tmp.c; ED.tmp = null; return addClosed(circleLoop(cc[0], cc[1], v), 'Add round hole'); }
    if (t === 'fillet') P.r = v; else if (t === 'chamfer') P.c = v; else if (t === 'offset') P.off = v; else if (t === 'hole') P.holeD = v; else if (t === 'preset:cable') P.cableD = v;
    else if (ED.sel?.kind === 's') { // set the edge length (moves its end point along the edge)
      const L = ED.sel.loop === 'o' ? Lp.outline : Lp.holes[ED.sel.loop], i = ED.sel.i, a = L[i], b = L[(i + 1) % L.length], lk = ED.sel.loop;
      if (Math.abs(a[2] || 0) > 1e-9) return app().toast('Type r + radius for an arc edge.');
      const u = unit([b[0] - a[0], b[1] - a[1]]);
      return commit('Edge length', (sp) => { const LL = getLoop(sp, lk), j = (i + 1) % LL.length; LL[j][0] = r3(a[0] + u[0] * v); LL[j][1] = r3(a[1] + u[1] * v); });
    }
    return renderEditor();
  }
  app().toast('Type a length (150), dx,dy (150,40) or a radius (r40).');
}
function selAct(a) {
  const d = curDef(); if (!d) return;
  const Lp = loopsNow(d), sel = ED.sel, P = ED.P;
  if (a === 'undo') { app().model.undo(); PREVIEW = null; return renderEditor(); }
  if (a === 'redo') { app().model.redo(); PREVIEW = null; return renderEditor(); }
  if (a === 'reset') { ED.sel = null; if (ED.mode === 'panel') { app().editDef(d.id, 'Plain rectangle', (s) => { for (const k of ['outline', 'holes', 'edgeProfiles', 'edgeBand', 'outlineSize', 'outlineAxis']) delete s[k]; }); return renderEditor(); } return target().reset?.(d); }
  if (!sel) return;
  const lk = sel.loop, i = sel.i;
  if (a === 'fillet' || a === 'chamfer' || a === 'cnotch') return commit(a === 'fillet' ? 'Round corner' : a === 'chamfer' ? 'Chamfer corner' : 'Corner notch', (s) => {
    const L = getLoop(s, lk), f = a === 'fillet' ? filletAt(L, i, P.r) : a === 'chamfer' ? chamferAt(L, i, P.c) : cornerNotch(L, i, P.notchW, P.notchD, P.notchR);
    if (typeof f === 'string') return [f];
    setLoop(s, lk, f); ED.sel = null; if (lk === 'o') { delete s.edgeProfiles; delete s.edgeBand; }
  });
  if (a === 'vdel') return commit('Delete point', (s) => { const L = getLoop(s, lk); if (L.length <= 3) return ['A shape needs at least three points.']; L.splice(i, 1); ED.sel = null; if (lk === 'o') { delete s.edgeProfiles; delete s.edgeBand; } });
  if (a === 'hdel') return commit('Remove cut-out', (s) => { s.holes.splice(lk, 1); ED.sel = null; });
  if (a === 'straight') return commit('Straight edge', (s) => { getLoop(s, lk)[i][2] = 0; });
  if (a === 'bend') return commit('Bend edge', (s) => { const L = getLoop(s, lk); L[i][2] = lk === 'o' ? -0.15 : 0.15; });
  if (a === 'split') return commit('Add point', (s) => {
    const L = getLoop(s, lk), A0 = L[i], B0 = L[(i + 1) % L.length], m = segPointAt(A0, B0, 0.5), g = A0[2] || 0, half = Math.tan(Math.atan(g) / 2);
    L[i][2] = r3(half); L.splice(i + 1, 0, [r3(m[0]), r3(m[1]), r3(half)]);
    if (lk === 'o') for (const k of ['edgeProfiles', 'edgeBand']) if (s[k]) s[k].splice(i + 1, 0, s[k][i] ?? null);
  });
  if (a === 'edge-all') return commit('Edges', (s) => {
    for (const k of ['edgeProfiles', 'edgeBand']) { const v = Lp[k]?.[i] ?? null; s[k] = s.outline.map(() => v); if (s[k].every((x) => !x)) delete s[k]; }
  });
  void Lp;
}

// ------------------------------------------------------------------- inspector, commands

const selPanel = () => { const A = app(), i = A?.model?.selected?.()[0], d = i && A.model.definitions.get(i.defId); return d?.kind === 'panel' ? d : null; };
register.command('shape-edit', (A) => {
  const d = selPanel();
  if (!d) return A.toast('Select a board first (Board tool D, or Boards & panels).');
  openShapeEditor(A, d, 'panel');
});
register.inspector({
  id: 'shape', title: 'Shape', kinds: ['panel'], applies: () => true,
  html(s, h) {
    const S = panelShape(s), d = h.def;
    const prev = d ? `<div class="sx-mini">${shapeSVG(d, false, TARGETS.panel.loops(d), 'panel')}</div>` : '';
    return `${prev}<p class="hint">${S ? `Shaped board · ${S.holes.length} cut-out${S.holes.length === 1 ? '' : 's'}. Push/Pull changes its thickness.` : 'Give this board any outline: curves, rounded corners, notches and cut-outs.'}</p>
      <div class="btn-row"><button class="btn primary" data-act="shape-edit">Edit shape…</button>${S ? '<button class="btn" data-mact="shapeReset">Plain rectangle</button>' : ''}</div>
      <div class="sx-quick"><input type="number" class="sx-qr" value="${ED.P.r}" min="1" title="Radius (mm)"/><button class="btn" data-mact="shapeRound" data-marg="front">Round front corners</button><button class="btn" data-mact="shapeRound" data-marg="all">Round all corners</button></div>`;
  },
  actions: {
    shapeReset(s) { for (const k of ['outline', 'holes', 'edgeProfiles', 'edgeBand', 'outlineSize', 'outlineAxis']) delete s[k]; },
    shapeRound(s, which) {
      const r = Number(HAS_DOM && document.querySelector('.sx-qr')?.value) || ED.P.r;
      ED.P.r = r;
      const err = roundCorners(s, r, which);
      fitToOutline(s);
      if (err.length) setTimeout(() => app()?.toast(err.join(' ')), 0);
    },
  },
});

// Push/Pull on a shaped board: only the thickness (the outline stays as drawn).
REGISTRY.onStart.push((A) => {
  const V = A.viewer;
  if (!V?.startPush || V._sxPush) return;
  V._sxPush = true;
  const orig = V.startPush.bind(V);
  V.startPush = function (e) {
    orig(e);
    const P = this.push;
    if (!P) return;
    const def = this.lookup(P.defId);
    if (def?.kind !== 'panel' || !def.spec.outline) return;
    if (P.axis !== AX[faceFrame(def.spec).axis]) {
      this.push = null; this.controls.enabled = true;
      A.toast('This board is shaped: Push/Pull changes its thickness only. Use Edit shape… for the outline.');
    }
  };
  A.model.on((type) => { if (ED.defId && (type === 'op' || type === 'reset')) { if (!curDef()) { ED.defId = null; return; } if (!ED.drag) renderEditor(); } });
});

// ------------------------------------------------------------------- pointer handling (browser only)

if (HAS_DOM) {
  const toMM = (svg, e) => {
    const m = svg.getScreenCTM()?.inverse(); if (!m) return null;
    const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(m);
    const y0 = Number(svg.dataset.y0), y1 = Number(svg.dataset.y1);
    TOL = 9 * Math.abs(m.a || 1);
    return [q.x, y1 - q.y + y0];
  };
  document.addEventListener('pointerdown', (e) => {
    const svg = e.target.closest?.('.sx-svg.big');
    if (!svg || e.button !== 0 || !curDef()) return;
    e.preventDefault();
    const raw = toMM(svg, e); if (!raw) return;
    const el = e.target, lk0 = el.dataset?.l, lk = lk0 === undefined ? null : lk0 === 'o' ? 'o' : Number(lk0), i = Number(el.dataset?.i);
    if (ED.tool === 'select') {
      if (el.classList.contains('sx-v')) { ED.sel = { kind: 'v', loop: lk, i }; ED.drag = { kind: 'v', loop: lk, i, svg, moved: false }; return; }
      if (el.classList.contains('sx-m')) { ED.sel = { kind: 's', loop: lk, i }; ED.drag = { kind: 'm', loop: lk, i, svg, moved: false }; return; }
      if (el.classList.contains('sx-hit') || el.classList.contains('sx-seg')) { ED.sel = { kind: 's', loop: lk, i }; return renderEditor(); }
      ED.sel = null; return renderEditor();
    }
    const sp = snapPoint(raw);
    const hit = el.classList?.contains('sx-hit') ? (() => { const Lp = loopsNow(curDef()), L = lk === 'o' ? Lp.outline : Lp.holes[lk]; const q = nearestOnSeg(L[i], L[(i + 1) % L.length], raw); return { loop: lk, i, p: q.p, t: q.t }; })() : null;
    toolClick(sp.p, hit);
  });
  document.addEventListener('pointermove', (e) => {
    const svg = ED.drag?.svg || e.target.closest?.('.sx-svg.big');
    if (!svg || !curDef()) return;
    const raw = toMM(svg, e); if (!raw) return;
    if (ED.drag) {
      const g = ED.drag, d = curDef(), base = target().loops(d), Lp = { ...base, outline: base.outline.map((v) => [...v]), holes: base.holes.map((h) => h.map((v) => [...v])) };
      const L = g.loop === 'o' ? Lp.outline : Lp.holes[g.loop];
      if (g.kind === 'v') { const sp = e.shiftKey ? { p: raw.map(r1), k: null } : snapPoint(raw, { skip: { loop: g.loop, i: g.i } }); L[g.i][0] = sp.p[0]; L[g.i][1] = sp.p[1]; ED.snap = sp.k ? sp : null; ED.msg = `${r1(sp.p[0])}, ${r1(sp.p[1])}`; }
      else { const a = L[g.i], b = L[(g.i + 1) % L.length]; const pp = e.shiftKey ? raw : snapPoint(raw, { skip: { loop: g.loop, i: g.i } }).p; const bl = bulgeThrough(a, b, pp); if (Math.abs(bl) < 8) a[2] = r3(bl); ED.msg = Math.abs(a[2]) > 1e-6 ? `r${Math.round(arcCenter(a, b, a[2]).r)}` : 'straight'; }
      g.moved = true; g.loops = Lp; PREVIEW = Lp;
      return redrawSVG();
    }
    if (ED.tool === 'select') return;
    const sp = e.shiftKey ? { p: raw.map(r1), k: null } : snapPoint(raw);
    ED.hover = sp.p; ED.snap = sp.k && sp.k !== 'g' ? sp : null;
    updateTmp(sp.p);
    redrawSVG();
  });
  document.addEventListener('pointerup', () => {
    const g = ED.drag;
    if (!g) return;
    ED.drag = null; ED.snap = null; ED.msg = '';
    if (!g.moved || !g.loops) { PREVIEW = null; return renderEditor(); }
    const Lp = g.loops;
    commit(g.kind === 'v' ? 'Move point' : 'Bend edge', (s) => { s.outline = Lp.outline.map((v) => [r3(v[0]), r3(v[1]), r3(v[2] || 0)]); if (target().holes) s.holes = Lp.holes.map((h) => h.map((v) => [r3(v[0]), r3(v[1]), r3(v[2] || 0)])); if (!s.holes?.length) delete s.holes; });
  });
  document.addEventListener('dblclick', (e) => { if (e.target.closest?.('.sx-svg.big') && ED.chain.length >= 2) { e.preventDefault(); closeChain(); } });
  document.addEventListener('click', (e) => {
    const t = e.target.closest?.('.sx-host [data-sxt]');
    if (t) {
      const draw = (k) => ['line', 'arc3', 'arct'].includes(k), keep = draw(ED.tool) && draw(t.dataset.sxt); // line → arc keeps the open chain
      ED.tool = t.dataset.sxt; if (!keep) ED.chain = []; ED.tmp = keep && ED.tool === 'arc3' ? { stage: 1 } : null; ED.sel = null; ED.msg = ''; return renderEditor();
    }
    const a = e.target.closest?.('.sx-host [data-sxa]');
    if (a) return selAct(a.dataset.sxa);
  });
  document.addEventListener('change', (e) => {
    const p = e.target.closest?.('.sx-host [data-sxp]');
    if (p) { ED.P[p.dataset.sxp] = p.type === 'checkbox' ? p.checked : Number(p.value) || 0; return renderEditor(); }
    const q = e.target.closest?.('.sx-host [data-sxe]');
    if (q && ED.sel?.kind === 's' && ED.sel.loop === 'o') {
      const k = q.dataset.sxe, v = q.value || null, i = ED.sel.i;
      commit(k === 'edgeProfiles' ? 'Edge profile' : 'Edge banding', (s) => { s[k] = s.outline.map((_, j) => (j === i ? v : s[k]?.[j] ?? null)); if (s[k].every((x) => !x)) delete s[k]; });
    }
  });
  document.addEventListener('keydown', (e) => {
    if (!ED.defId || !document.querySelector('#modal-body .sx-host') || document.querySelector('#modal')?.classList.contains('hidden')) return;
    const inVcb = e.target?.classList?.contains('sx-vcb');
    if (inVcb && e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); const v = e.target.value; e.target.value = ''; return typed(v); }
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName) && !inVcb) return;
    if (e.key === 'Escape' && (ED.chain.length || ED.tmp || ED.sel)) { e.preventDefault(); e.stopImmediatePropagation(); ED.chain = []; ED.tmp = null; ED.sel = null; ED.msg = ''; return renderEditor(); }
    if (e.key === 'Enter' && ED.chain.length >= 2) { e.preventDefault(); e.stopImmediatePropagation(); return closeChain(); }
    if ((e.key === 'Backspace') && ED.chain.length && !inVcb) { e.preventDefault(); e.stopImmediatePropagation(); ED.chain.pop(); return redrawSVG(); }
    if (e.key === 'Delete' && ED.sel && !inVcb) { e.preventDefault(); e.stopImmediatePropagation(); return selAct(ED.sel.kind === 'v' ? 'vdel' : ED.sel.loop !== 'o' ? 'hdel' : 'straight'); }
    // typing digits / r goes to the value box, like the Measurements box
    if (!inVcb && /^[0-9rc.,-]$/i.test(e.key) && !e.ctrlKey && !e.metaKey) { const box = document.querySelector('#modal-body .sx-vcb'); if (box) { box.focus(); } }
    if (!e.ctrlKey && !e.metaKey && e.key !== 'Escape') e.stopPropagation(); // no app shortcuts (Delete, views, tools) while the editor is open
  }, true);
  const st = document.createElement('style');
  st.textContent = `.sx-svg { width: 100%; background: #fbfbfc; border: 1px solid var(--line, #ddd); border-radius: 6px; user-select: none; touch-action: none; font-family: var(--mono, monospace); display: block; }
    .sx-svg.big { height: min(62vh, 640px); cursor: crosshair; } .sx-mini .sx-svg { max-height: 180px; }
    .sx-svg .sx-v { cursor: move; } .sx-svg .sx-m { cursor: grab; } .sx-svg .sx-hit { cursor: pointer; }
    .sx-bar { display: flex; flex-wrap: wrap; gap: 4px; align-items: flex-end; margin: 4px 0; font-size: 12px; } .sx-bar .btn { padding: 3px 7px; }
    .sx-lab { color: var(--mute, #7a8089); margin-right: 4px; align-self: center; } .sx-f { display: flex; flex-direction: column; font-size: 11px; color: var(--mute, #7a8089); }
    .sx-f input, .sx-f select { width: 92px; } .sx-f.vcb input { width: 150px; font-family: var(--mono, monospace); } .sx-f.chk { flex-direction: row; gap: 4px; align-items: center; }
    .sx-sel { font-size: 12px; margin-top: 6px; } .sx-foot { display: flex; justify-content: space-between; align-items: center; font-size: 12px; margin-top: 6px; color: var(--mute, #7a8089); }
    .sx-quick { display: flex; gap: 4px; margin-top: 6px; } .sx-quick input { width: 56px; }`;
  document.head.appendChild(st);
}

register.sq({
  Shape: 'Forma', 'Edit shape…': 'Ndrysho formën…', 'Plain rectangle': 'Drejtkëndësh i thjeshtë', 'Round front corners': 'Rrumbullako qoshet e përparme', 'Round all corners': 'Rrumbullako të gjitha qoshet',
  'Give this board any outline: curves, rounded corners, notches and cut-outs.': 'Jepi kësaj pllake çdo formë: harqe, qoshe të rrumbullakëta, prerje dhe vrima.',
  'Select / drag': 'Zgjidh / tërhiq', Line: 'Vijë', 'Arc (3 points)': 'Hark (3 pika)', 'Tangent arc': 'Hark tangjent', Circle: 'Rreth', Rectangle: 'Drejtkëndësh',
  'Rounded corner': 'Qoshe e rrumbullakët', Chamfer: 'Pjerrësim', Offset: 'Zhvendosje paralele', 'Cut-out / hole': 'Prerje / vrimë', 'Presets:': 'Gati:',
  'Corner notch': 'Prerje në qoshe', 'Pipe cut-out': 'Prerje për tub', 'Cable hole': 'Vrimë kabllosh', 'Handle grip': 'Kapëse dore',
  Radius: 'Rrezja', 'Distance (+ out)': 'Largësia (+ jashtë)', 'Keep the original (adds a cut-out)': 'Mbaj origjinalin (shton një prerje)', Diameter: 'Diametri',
  'Corner radius': 'Rrezja e qoshes', Width: 'Gjerësia', Depth: 'Thellësia', 'Inner radius': 'Rrezja e brendshme', Grid: 'Rrjeta', Value: 'Vlera',
  Corner: 'Qoshe', Edge: 'Brinjë', 'Cut-out edge': 'Brinjë e prerjes', 'Delete point': 'Fshi pikën', 'Make straight': 'Bëje të drejtë', 'Bend (arc)': 'Përkule (hark)', 'Add point': 'Shto pikë',
  'Remove cut-out': 'Hiq prerjen', 'Edge profile': 'Profili i brinjës', 'Edge banding': 'Kantimi', 'Same on all edges': 'Njësoj në të gjitha brinjët',
  Square: 'Katror', 'Round R2': 'I rrumbullakët R2', 'Round R3': 'I rrumbullakët R3', 'J-handle': 'Dorezë J', 'As the board': 'Si pllaka', 'No banding': 'Pa kantim',
  '↶ Undo': '↶ Zhbëj', '↷ Redo': '↷ Ribëj', 'Back to a plain rectangle': 'Kthehu në drejtkëndësh', Endpoint: 'Fund', Midpoint: 'Mes', 'On edge': 'Në brinjë', Centre: 'Qendër',
  'This board is shaped: Push/Pull changes its thickness only. Use Edit shape… for the outline.': 'Kjo pllakë ka formë: Shty/Tërhiq ndryshon vetëm trashësinë. Përdor Ndrysho formën… për konturin.',
  'Select a board first (Board tool D, or Boards & panels).': 'Zgjidh fillimisht një pllakë (mjeti Pllakë D, ose Pllaka & panele).',
  'Type a length (150), dx,dy (150,40) or a radius (r40).': 'Shkruaj një gjatësi (150), dx,dy (150,40) ose një rreze (r40).',
  'Click on a corner.': 'Kliko mbi një qoshe.', 'Click an edge of the outline or a cut-out.': 'Kliko një brinjë të konturit ose të një prerjeje.', 'Click an edge of the outline.': 'Kliko një brinjë të konturit.',
  'The shape is too small.': 'Forma është shumë e vogël.', 'Only corners between two straight edges can be rounded.': 'Vetëm qoshet midis dy brinjëve të drejta mund të rrumbullakohen.',
  'Notches go on straight edges.': 'Prerjet bëhen në brinjë të drejta.', 'A shape needs at least three points.': 'Një formë ka nevojë për të paktën tre pika.',
  [HINTS.select]: 'Tërhiq një qoshe për ta lëvizur, tërhiq një pikë blu për ta përkulur brinjën në hark. Kliko një brinjë ose qoshe për opsione.',
  [HINTS.line]: 'Kliko pikat; kliko pikën e parë për ta mbyllur. Brenda pllakës bëhet prerje, përndryshe konturi i ri. Shkruaj 150 (gjatësia) ose 150,40.',
  [HINTS.arc3]: 'Kliko fillimin, fundin, pastaj një pikë në hark (ose shkruaj r + rrezen).',
  [HINTS.arct]: 'Vazhdon tangjent nga brinja e fundit: kliko pikën e fundit. Fillo me një vijë.',
  [HINTS.circle]: 'Kliko qendrën, pastaj rrezen (ose shkruaje). Brenda pllakës: vrimë e rrumbullakët.',
  [HINTS.rect]: 'Kliko dy qoshe ose shkruaj gjerësi,lartësi. Brenda pllakës: prerje.',
  [HINTS.fillet]: 'Kliko një qoshe për ta rrumbullakuar. Shkruaj r40 për të ndryshuar rrezen.', [HINTS.chamfer]: 'Kliko një qoshe për ta pjerrësuar.',
  [HINTS.offset]: 'Kliko një brinjë të konturit ose të një prerjeje: lëviz sipas largësisë (+ jashtë).', [HINTS.hole]: 'Kliko për të vendosur një vrimë të rrumbullakët.',
  [HINTS['preset:corner']]: 'Kliko një qoshe për një prerje drejtkëndore.', [HINTS['preset:pipe']]: 'Kliko brinjën ku hyn tubi.',
  [HINTS['preset:cable']]: 'Kliko për të vendosur një vrimë kabllosh.', [HINTS['preset:grip']]: 'Kliko një brinjë për një kapëse gishtash.',
});
