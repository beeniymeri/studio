// Shared kit for PROFIN drawing sheets (pure string builders, no DOM): A4-landscape page frame with
// title block (units = paper mm), dimension lines, simple tables, orthographic part views of a unit
// and an isometric projector (optionally exploded). Used by js/ui/drawings.js and shop-drawings.js.

import { BRAND } from '../config.js';
import { rotPoint } from '../core/cabinet.js';

export const PAGE = { w: 297, h: 210, m: 10, title: 26 };
export const SCALES = [10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200];
export const UNIT_SCALES = [5, 10, 15, 20, 25, 30, 40, 50, 75, 100];
export const DEG = Math.PI / 180;
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const f1 = (v) => (Math.round(v * 100) / 100).toString();
export const trunc = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
export const banded = (e) => e && e !== '-' && e !== 'none';

export function pickScale(wMM, hMM, availW, availH, list = SCALES) {
  for (const s of list) if (wMM / s <= availW && hMM / s <= availH) return s;
  return list.at(-1);
}
/** Text at paper point (x, y). */
export const T = (x, y, s, size = 2.2, anchor = 'start', extra = '') => `<text x="${f1(x)}" y="${f1(y)}" font-size="${size}" text-anchor="${anchor}" ${extra}>${esc(s)}</text>`;
export const rectP = (x, y, w, h, cls = 'thin', extra = '') => `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" class="${cls}" ${extra}/>`;
export const lineP = (x1, y1, x2, y2, cls = 'thin', extra = '') => `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" class="${cls}" ${extra}/>`;
export const polyP = (pts, cls, extra = '') => `<polygon points="${pts.map((p) => `${f1(p[0])},${f1(p[1])}`).join(' ')}" class="${cls}" ${extra}/>`;

/** Linear dimension between paper points p1, p2, drawn offset by `off` (paper mm, signed, perpendicular). `cls` colours a chain (cg green, cb blue, co orange). */
export function dim(p1, p2, off, label, size = 2.2, cls = '') {
  const dx = p2[0] - p1[0], dy = p2[1] - p1[1], L = Math.hypot(dx, dy);
  if (L < 0.5) return '';
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  const a = [p1[0] + nx * off, p1[1] + ny * off], b = [p2[0] + nx * off, p2[1] + ny * off];
  const ext = (p, q) => `<line x1="${f1(p[0] + nx * Math.sign(off) * 0.8)}" y1="${f1(p[1] + ny * Math.sign(off) * 0.8)}" x2="${f1(q[0] + nx * Math.sign(off) * 1.5)}" y2="${f1(q[1] + ny * Math.sign(off) * 1.5)}" class="ext"/>`;
  const tick = (p) => `<line x1="${f1(p[0] - (ux + nx) * 1)}" y1="${f1(p[1] - (uy + ny) * 1)}" x2="${f1(p[0] + (ux + nx) * 1)}" y2="${f1(p[1] + (uy + ny) * 1)}" class="tick"/>`;
  let ang = Math.atan2(dy, dx) / DEG;
  if (ang > 90 || ang <= -90) ang += 180;
  // text sits 0.8 mm above the dimension line in its own (readable) rotation
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const tx = mid[0] + Math.sin(ang * DEG) * 0.8, ty = mid[1] - Math.cos(ang * DEG) * 0.8;
  return `<g${cls ? ` class="${cls}"` : ''}>${off ? ext(p1, a) + ext(p2, b) : ''}<line x1="${f1(a[0])}" y1="${f1(a[1])}" x2="${f1(b[0])}" y2="${f1(b[1])}" class="dim"/>${tick(a)}${tick(b)}
    <text x="${f1(tx)}" y="${f1(ty)}" font-size="${size}" text-anchor="middle" transform="rotate(${f1(ang)} ${f1(tx)} ${f1(ty)})">${esc(label)}</text></g>`;
}

/** A complete A4-landscape sheet: border, contents and the PROFIN title block. `scale` = number or text. */
export function sheet(inner, title, scale, n, total, project) {
  const { w, h, m, title: th } = PAGE;
  const date = new Date().toLocaleDateString('en-GB');
  const tb = `<g class="tb"><rect x="${w - m - 120}" y="${h - m - th}" width="120" height="${th}" fill="#fff"/>
    <line x1="${w - m - 120}" y1="${h - m - th + 9}" x2="${w - m}" y2="${h - m - th + 9}"/>
    <line x1="${w - m - 40}" y1="${h - m - th + 9}" x2="${w - m - 40}" y2="${h - m}"/>
    <text x="${w - m - 117}" y="${h - m - th + 6.5}" font-size="4.2" font-weight="700">${esc(BRAND.product)}</text>
    <text x="${w - m - 3}" y="${h - m - th + 6.5}" font-size="2.6" text-anchor="end">${esc(trunc(project, 48))}</text>
    <text x="${w - m - 117}" y="${h - m - th + 16}" font-size="3.6" font-weight="600">${esc(trunc(title, 44))}</text>
    <text x="${w - m - 117}" y="${h - m - 4}" font-size="2.4">All dimensions in mm · check on site before production</text>
    <text x="${w - m - 37}" y="${h - m - th + 14.5}" font-size="2.6">${typeof scale === 'number' ? `Scale 1:${scale}` : esc(scale || 'Not to scale')}</text>
    <text x="${w - m - 37}" y="${h - m - th + 19.5}" font-size="2.6">${date}</text>
    <text x="${w - m - 37}" y="${h - m - 3.5}" font-size="2.6">Sheet ${n} / ${total}</text></g>`;
  return `<svg class="sheet-page" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}mm" height="${h}mm" font-family="Inter, Arial, sans-serif">
    <style>.ext,.dim,.tick{stroke:#222;stroke-width:0.13;fill:none}.tick{stroke-width:0.3}.wall{fill:#cfcfcf;stroke:#111;stroke-width:0.35}
    .base{fill:#fff;stroke:#111;stroke-width:0.3}.top{fill:none;stroke:#111;stroke-width:0.2}.wallu{fill:none;stroke:#333;stroke-width:0.22;stroke-dasharray:1.6 0.9}
    .acc{fill:none;stroke:#777;stroke-width:0.15}.p{fill:#fff;stroke:#222;stroke-width:0.16}.pf{fill:#fff;stroke:#111;stroke-width:0.28}
    .sw{fill:none;stroke:#555;stroke-width:0.13;stroke-dasharray:1.2 0.8}.tb rect,.tb line{fill:none;stroke:#111;stroke-width:0.3}text{fill:#111}
    .lbl{fill:#0f6e6a}.open{fill:#eef6f8;stroke:#111;stroke-width:0.2}.thin{stroke:#111;stroke-width:0.18;fill:none}
    .hdl{fill:#333;stroke:#111;stroke-width:0.1}.app{fill:#eceef0;stroke:#333;stroke-width:0.2}.gl{fill:#e3f1f6;stroke:#246;stroke-width:0.14}
    .hw{fill:#bfc4c8;stroke:#333;stroke-width:0.12}.cut{fill:#d9dee3;stroke:#111;stroke-width:0.3}.sym{fill:none;stroke:#333;stroke-width:0.18}
    .frame{fill:none;stroke:#999;stroke-width:0.15}.hd{fill:#f1f4f6;stroke:#111;stroke-width:0.2}.cell{fill:none;stroke:#bbb;stroke-width:0.1}
    .zone{fill:#f6fbf8;stroke:#087b57;stroke-width:0.12;stroke-dasharray:0.8 0.6}.mute{fill:#666}
    .cg .ext,.cg .dim,.cg .tick{stroke:#087b57}.cg text{fill:#087b57}.cb .ext,.cb .dim,.cb .tick{stroke:#075da8}.cb text{fill:#075da8}
    .co .ext,.co .dim,.co .tick{stroke:#c07812}.co text{fill:#c07812}</style>
    <rect x="${PAGE.m / 2}" y="${PAGE.m / 2}" width="${w - PAGE.m}" height="${h - PAGE.m}" fill="none" stroke="#111" stroke-width="0.4"/>
    ${inner}${tb}</svg>`;
}

/** Simple table: cols [{ label, w, align? }], rows of cell strings. Returns { svg, h }. */
export function table(x, y, cols, rows, { rowH = 4.6, size = 2.1, head = true } = {}) {
  const W = cols.reduce((a, c) => a + c.w, 0);
  let g = '', yy = y;
  const cells = (vals, bold) => { let xx = x; vals.forEach((v, i) => { const c = cols[i], al = c.align === 'r' ? 'end' : c.align === 'c' ? 'middle' : 'start'; const tx = al === 'end' ? xx + c.w - 1 : al === 'middle' ? xx + c.w / 2 : xx + 1; g += T(tx, yy + rowH * 0.7, trunc(v, Math.max(3, Math.floor(c.w / (size * 0.52)))), size, al, bold ? 'font-weight="600"' : ''); xx += c.w; }); };
  if (head) { g += rectP(x, yy, W, rowH, 'hd'); cells(cols.map((c) => c.label), true); yy += rowH; }
  rows.forEach((r, k) => { if (k % 2) g += rectP(x, yy, W, rowH, 'cell', 'fill="#f7f8f9"'); cells(r); yy += rowH; });
  g += rectP(x, y, W, yy - y, 'thin');
  let xx = x;
  for (const c of cols.slice(0, -1)) { xx += c.w; g += lineP(xx, y, xx, yy, 'cell'); }
  return { svg: g, h: yy - y };
}

// ---------------------------------------------------------------- geometry
/** Corner points of a primitive in unit space (boxes exactly, round things by their bounds). */
export function primCorners(p) {
  let mn, mx;
  if (p.t === 'box' || p.t === 'prism') { mn = p.min; mx = [p.min[0] + p.size[0], p.min[1] + p.size[1], p.min[2] + p.size[2]]; }
  else if (p.t === 'cyl' || p.t === 'cone') {
    const r = Math.max(p.r, p.r2 || 0), i = { x: 0, y: 1, z: 2 }[p.axis.replace('-', '')], neg = p.axis.startsWith('-');
    mn = p.c.map((v) => v - r); mx = p.c.map((v) => v + r);
    if (neg) { mn[i] = p.c[i] - p.len; mx[i] = p.c[i]; } else { mn[i] = p.c[i]; mx[i] = p.c[i] + p.len; }
  } else if (p.t === 'sphere') { mn = p.c.map((v) => v - p.r); mx = p.c.map((v) => v + p.r); }
  else if (p.t === 'tube') { mn = [0, 1, 2].map((k) => Math.min(...p.pts.map((q) => q[k])) - p.r); mx = [0, 1, 2].map((k) => Math.max(...p.pts.map((q) => q[k])) + p.r); }
  else if (p.t === 'torus') { const e = p.R + p.r; mn = [p.c[0] - e, p.c[1] - e, p.c[2] - p.r]; mx = [p.c[0] + e, p.c[1] + e, p.c[2] + p.r]; }
  else return [];
  const pts = [];
  for (const i of [0, 1]) for (const j of [0, 1]) for (const k of [0, 1]) {
    const q = [i ? mx[0] : mn[0], j ? mx[1] : mn[1], k ? mx[2] : mn[2]];
    pts.push(p.pos ? rotPoint(q, p) : q);
  }
  return pts;
}
/** Convex hull (monotone chain) of 2D points. */
export function hull(pts) {
  const P = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (P.length < 3) return P;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of P) { while (lo.length >= 2 && cr(lo.at(-2), lo.at(-1), p) <= 1e-9) lo.pop(); lo.push(p); }
  for (const p of P.reverse()) { while (up.length >= 2 && cr(up.at(-2), up.at(-1), p) <= 1e-9) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
export const SKIP_ROLES = new Set(['LED', 'Lamp']);
/** Drawing class by role. */
export function roleClass(role) {
  if (['Front', 'Frame', 'Worktop', 'Panel', 'EndPanel'].includes(role)) return 'pf';
  if (role === 'Glass') return 'gl';
  if (role === 'Handle') return 'hdl';
  if (role === 'Appliance') return 'app';
  if (['Leg', 'Hardware', 'HangingRail', 'GlassFrame', 'Profile', 'Runner'].includes(role)) return 'hw';
  return 'p';
}

const VIEWS = {
  front: { uv: (q) => [q[0], q[2]], near: (q) => -q[1], axis: 'y' },
  top: { uv: (q) => [q[0], q[1]], near: (q) => q[2], axis: 'z' },
  side: { uv: (q) => [q[1], q[2]], near: (q) => q[0], axis: 'x' }, // seen from the right: front on the left
};
/**
 * Orthographic shapes of a unit's prims for one view, sorted far → near (draw in order).
 * Each: { pts } (polygon in view mm) or { c, r } (round part seen along its axis), plus near, p, i, cut.
 * `off[i]` shifts prim i (exploded); `clipX` keeps prims left of a section plane (cut = crosses it).
 */
export function viewShapes(prims, view, { off, clipX, filter } = {}) {
  const V = VIEWS[view], out = [];
  prims.forEach((p, i) => {
    if (SKIP_ROLES.has(p.role) || (filter && !filter(p))) return;
    const d = off?.[i] || [0, 0, 0];
    const cs = primCorners(p).map((q) => [q[0] + d[0], q[1] + d[1], q[2] + d[2]]);
    if (!cs.length) return;
    let cut = false;
    if (clipX != null) { const xs = cs.map((q) => q[0]); if (Math.min(...xs) > clipX) return; cut = Math.max(...xs) >= clipX; }
    const near = Math.max(...cs.map(V.near));
    let s;
    if ((p.t === 'cyl' || p.t === 'cone') && !p.pos && !p.rotZ && p.axis.replace('-', '') === V.axis) s = { c: V.uv(p.c.map((v, k) => v + d[k])), r: Math.max(p.r, p.r2 || 0) };
    else if (p.t === 'prism' && view === 'front' && !p.axis && !p.pos) s = { pts: p.pts.map(([x, z]) => [x + d[0], z + d[2]]) }; // flat (axis 'z') or rotated prisms: projected hull below
    else s = { pts: hull(cs.map(V.uv)) };
    out.push({ ...s, near, p, i, cut });
  });
  return out.sort((a, b) => a.near - b.near);
}
/** Bounds of shapes in view mm. */
export function shapeBounds(shapes) {
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const s of shapes) {
    const pts = s.pts || [[s.c[0] - s.r, s.c[1] - s.r], [s.c[0] + s.r, s.c[1] + s.r]];
    for (const [u, v] of pts) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  }
  return isFinite(u0) ? { u0, u1, v0, v1 } : { u0: 0, u1: 1, v0: 0, v1: 1 };
}
/** SVG of shapes through a paper mapping P([u, v]) → [x, y]; `cls(s)` picks the class. */
export function shapesSVG(shapes, P, cls = (s) => (s.cut ? 'cut' : roleClass(s.p.role))) {
  let g = '';
  for (const s of shapes) {
    if (s.c) { const c = P(s.c), e = P([s.c[0] + s.r, s.c[1]]); g += `<circle cx="${f1(c[0])}" cy="${f1(c[1])}" r="${f1(Math.max(0.15, Math.abs(e[0] - c[0])))}" class="${cls(s)}"/>`; }
    else if (s.pts.length >= 3) g += polyP(s.pts.map(P), cls(s));
  }
  return g;
}

// ---------------------------------------------------------------- isometric
const nrm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const ISO_D = nrm([0.55, -1, 0.62]);                     // towards the viewer (front-right, above) — same as the 3D "iso" view
const ISO_R = nrm([-ISO_D[1], ISO_D[0], 0]);
const ISO_U = nrm(cross(ISO_R, ISO_D.map((v) => -v)));
const FACES = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
const FILL = { Front: '#d7ece9', Frame: '#d7ece9', EndPanel: '#d7ece9', Glass: '#dcecf5', Back: '#ececec', Worktop: '#e8e0d0', Handle: '#555', Leg: '#777', Runner: '#9aa1a7', Hardware: '#9aa1a7', HangingRail: '#9aa1a7', Appliance: '#e2e4e6', GlassFrame: '#9aa1a7', Kick: '#c9cdd1' };
const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * k)); return `rgb(${c.join(',')})`; };
const LIGHT = nrm([0.3, -0.5, 0.8]);

/**
 * Isometric drawing of prims (unit or world space; `T(q)` — or `maps[i]` per prim — maps corners first).
 * Returns { items, bounds } where items are polygons in iso mm (x right, y up) sorted far → near, and `svg(P)` renders them.
 */
export const isoPoint = (q) => [dot(q, ISO_R), dot(q, ISO_U)];
export function isoShapes(prims, { off, T: map, maps } = {}) {
  const items = [];
  prims.forEach((p, i) => {
    if (SKIP_ROLES.has(p.role)) return;
    const d = off?.[i] || [0, 0, 0];
    let cs = primCorners(p);
    if (!cs.length) return;
    const mp = maps?.[i] || map;
    cs = cs.map((q) => { const r = [q[0] + d[0], q[1] + d[1], q[2] + d[2]]; return mp ? mp(r) : r; });
    const ctr = [0, 1, 2].map((k) => cs.reduce((a, q) => a + q[k], 0) / 8);
    const pr = (q) => [dot(q, ISO_R), dot(q, ISO_U)];
    const base = FILL[p.role] || '#ffffff';
    const polys = [];
    if (p.t === 'box' || p.t === 'prism') {
      for (const f of FACES) {
        const q = f.map((k) => cs[k]);
        let n = nrm(cross(q[1].map((v, k) => v - q[0][k]), q[3].map((v, k) => v - q[0][k])));
        const fc = [0, 1, 2].map((k) => (q[0][k] + q[2][k]) / 2);
        if (dot(n, fc.map((v, k) => v - ctr[k])) < 0) n = n.map((v) => -v);
        if (dot(n, ISO_D) <= 1e-6) continue;
        polys.push({ pts: q.map(pr), fill: shade(base, 0.72 + 0.28 * Math.max(0, dot(n, LIGHT))) });
      }
    } else polys.push({ pts: hull(cs.map(pr)), fill: shade(base, 0.85) });
    items.push({ polys, depth: dot(ctr, ISO_D), p, i, c: pr(ctr) });
  });
  items.sort((a, b) => a.depth - b.depth);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const it of items) for (const pl of it.polys) for (const [u, v] of pl.pts) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const bounds = isFinite(u0) ? { u0, u1, v0, v1 } : { u0: 0, u1: 1, v0: 0, v1: 1 };
  const svg = (P, sw = 0.1) => items.map((it) => it.polys.map((pl) => `<polygon points="${pl.pts.map((q) => P(q).map(f1).join(',')).join(' ')}" fill="${pl.fill}" stroke="#222" stroke-width="${sw}" stroke-linejoin="round"/>`).join('')).join('');
  return { items, bounds, svg };
}
/** Fit view bounds into a paper box (x, y, w, h); returns { P, sc } (sc = model mm per paper mm). */
export function fit(b, x, y, w, h, list) {
  const bw = Math.max(1, b.u1 - b.u0), bh = Math.max(1, b.v1 - b.v0);
  const sc = list ? pickScale(bw, bh, w, h, list) : Math.max(bw / w, bh / h);
  const ox = x + (w - bw / sc) / 2, oy = y + (h - bh / sc) / 2;
  return { sc, P: ([u, v]) => [ox + (u - b.u0) / sc, oy + (b.v1 - v) / sc] };
}
