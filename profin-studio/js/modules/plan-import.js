// Floor-plan import (team I, "free design" round): a client's DXF drawing (LINE, LWPOLYLINE / POLYLINE with
// bulges, ARC, CIRCLE, ELLIPSE, SPLINE, INSERT of blocks, layers, $INSUNITS), a PNG/JPG image or a PDF page
// shown as an UNDERLAY on the floor at real scale. Layer toggles and opacity; it moves/rotates like any
// item, and scales through "Calibrate" (click two points, type the real distance).
// "Make walls from plan": click along the plan lines (points snap to the drawing), and walls are created
// with the existing wall model (js/core/room.js); wall thickness comes from the parallel line of the
// drawing, and door swings (arcs) and window blocks/layers become openings.
//
// def.kind 'underlay' (contract in docs/FREE_DESIGN.md, Team I): spec { asset, scale, opacity, off: [layer],
// w, h } with the drawing itself in the project asset store (model.assets), never in undo snapshots.
// DWG is a closed binary format: the user is asked to save it as DXF.

import * as THREE from 'three';
import { REGISTRY, register } from '../core/registry.js';
import { uid } from '../core/model.js';
import { rid, wallFrame, projectOnWall, OPENING_TYPES } from '../core/room.js';
import { PRIM_TYPES, putAsset, tx, ask, fmtLen, b64, unb64, ext } from './model-import.js';

const HAS_DOM = typeof document !== 'undefined';
const DEG = Math.PI / 180;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let APP = null;
const assetOf = (id) => APP?.model?.assets?.get(id) || null;

// ================================================================ DXF
export const INSUNITS_MM = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 7: 1e6, 8: 25.4e-6, 9: 0.0254, 10: 914.4, 14: 100 };
const ACI = ['#000000', '#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#000000', '#808080', '#c0c0c0'];
export function aciColor(n) {
  n = Math.abs(n | 0);
  if (n < 10) return ACI[n] || '#000000';
  if (n >= 250) return ['#333333', '#505050', '#696969', '#828282', '#bebebe', '#ffffff'][n - 250];
  const hue = Math.floor((n - 10) / 10) * 15, v = [1, 1, 0.8, 0.8, 0.6, 0.6, 0.5, 0.5, 0.3, 0.3][(n - 10) % 10], s = (n % 2) ? 0.5 : 1;
  const c = new Array(3).fill(0).map((_, i) => { const k = (i === 0 ? 5 : i === 1 ? 3 : 1) + hue / 60; const x = k % 6; return v - v * s * Math.max(0, Math.min(x, 4 - x, 1)); });
  return '#' + c.map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}
const WIN_RE = /win|glaz|fenst|dritar|okno|vetr|ventan|fen[eê]tre/i;

/**
 * Parse an ASCII DXF. Returns { unitMM, unitGuessed, layers: [{ name, color, on, segs: number[] (x1,y1,x2,y2 …, mm) }],
 * arcs: [[cx, cy, r, x0, y0, x1, y1]] (mm, door-swing candidates), win: number[] (window segments), bounds }.
 */
export function parseDXF(text) {
  if (/^AutoCAD Binary DXF/.test(text.slice(0, 30))) throw new Error(tx('This is a binary DXF. Save it again as an ASCII DXF.'));
  const L = text.split(/\r\n|\r|\n/), P = [];
  for (let i = 0; i + 1 < L.length; i += 2) { const c = parseInt(L[i], 10); if (Number.isNaN(c)) { i--; continue; } P.push([c, L[i + 1].trim()]); }
  if (!P.some(([c, v]) => c === 0 && v === 'SECTION')) throw new Error(tx('This file is not a DXF drawing.'));
  let ins = 0;
  const layerTab = new Map(), blocks = new Map(), entities = [];
  // entity reader: [type, codes[]] items; POLYLINE gets its VERTEX list
  const readEntities = (i, stop) => {
    const out = [];
    while (i < P.length && !(P[i][0] === 0 && stop.includes(P[i][1]))) {
      if (P[i][0] !== 0) { i++; continue; }
      const type = P[i][1], codes = [];
      i++;
      while (i < P.length && P[i][0] !== 0) codes.push(P[i++]);
      const e = { type, codes };
      if (type === 'POLYLINE') {
        e.verts = [];
        while (i < P.length && P[i][0] === 0 && P[i][1] === 'VERTEX') { const vc = []; i++; while (i < P.length && P[i][0] !== 0) vc.push(P[i++]); e.verts.push(vc); }
        if (P[i]?.[1] === 'SEQEND') { i++; while (i < P.length && P[i][0] !== 0) i++; }
      }
      out.push(e);
    }
    return { out, i };
  };
  for (let i = 0; i < P.length; i++) {
    if (!(P[i][0] === 0 && P[i][1] === 'SECTION')) continue;
    const name = P[i + 1]?.[1];
    i += 2;
    if (name === 'HEADER') {
      for (; i < P.length && !(P[i][0] === 0 && P[i][1] === 'ENDSEC'); i++) if (P[i][0] === 9 && P[i][1] === '$INSUNITS') ins = parseInt(P[i + 1]?.[1], 10) || 0;
    } else if (name === 'TABLES') {
      for (; i < P.length && !(P[i][0] === 0 && P[i][1] === 'ENDSEC'); i++) {
        if (!(P[i][0] === 0 && P[i][1] === 'LAYER')) continue;
        const l = { name: '0', color: 7, flags: 0 };
        for (i++; i < P.length && P[i][0] !== 0; i++) { const [c, v] = P[i]; if (c === 2) l.name = v; else if (c === 62) l.color = parseInt(v, 10); else if (c === 70) l.flags = parseInt(v, 10); }
        i--;
        layerTab.set(l.name, l);
      }
    } else if (name === 'BLOCKS') {
      while (i < P.length && !(P[i][0] === 0 && P[i][1] === 'ENDSEC')) {
        if (P[i][0] === 0 && P[i][1] === 'BLOCK') {
          const b = { name: '', base: [0, 0] };
          for (i++; i < P.length && P[i][0] !== 0; i++) { const [c, v] = P[i]; if (c === 2) b.name = v; else if (c === 10) b.base[0] = +v; else if (c === 20) b.base[1] = +v; }
          const r = readEntities(i, ['ENDBLK', 'ENDSEC']);
          b.ents = r.out; i = r.i;
          blocks.set(b.name, b);
          if (P[i]?.[1] === 'ENDBLK') i++;
        } else i++;
      }
    } else if (name === 'ENTITIES') {
      const r = readEntities(i, ['ENDSEC']);
      entities.push(...r.out); i = r.i;
    }
  }

  const layers = new Map(), arcs = [], win = [];
  const lay = (n) => { let l = layers.get(n); if (!l) { const t = layerTab.get(n); layers.set(n, (l = { name: n, color: aciColor(t?.color ?? 7), on: !(t && (t.color < 0 || t.flags & 1)), segs: [] })); } return l; };
  // affine 2D transform [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f
  const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const I = [1, 0, 0, 1, 0, 0];
  let total = 0;
  const emit = (ent, m, layerName, isWin, depth) => {
    const g = (c, d = 0) => { const x = ent.codes.find((q) => q[0] === c); return x ? +x[1] : d; };
    const s = (c, d = '') => ent.codes.find((q) => q[0] === c)?.[1] ?? d;
    let ln = s(8, '0');
    if (ln === '0' && layerName) ln = layerName;
    const Lr = lay(ln), w = isWin || WIN_RE.test(ln);
    const ocs = g(230, 1) < 0 ? [-1, 0, 0, 1, 0, 0] : I; // extrusion (0, 0, −1): mirrored X
    if (Math.abs(g(230, 1)) < 0.99 && ['ARC', 'CIRCLE', 'LWPOLYLINE'].includes(ent.type)) return;
    const seg = (p, q) => { if (total > 3e6) return; Lr.segs.push(p[0], p[1], q[0], q[1]); total++; if (w) win.push(p[0], p[1], q[0], q[1]); };
    const poly = (pts) => { for (let k = 1; k < pts.length; k++) seg(pts[k - 1], pts[k]); };
    const arcPts = (mm, cx, cy, r, a0, a1, door = true) => { // CCW from a0 to a1 (degrees), in OCS, then transformed
      while (a1 <= a0) a1 += 360;
      const n = Math.max(2, Math.ceil((a1 - a0) / 6)), pts = [];
      for (let k = 0; k <= n; k++) { const a = (a0 + ((a1 - a0) * k) / n) * DEG; pts.push(ap(mm, cx + r * Math.cos(a), cy + r * Math.sin(a))); }
      poly(pts);
      if (door && a1 - a0 < 359) { const c = ap(mm, cx, cy), sc = Math.sqrt(Math.abs(mm[0] * mm[3] - mm[1] * mm[2])); arcs.push([c[0], c[1], r * sc, ...pts[0], ...pts[pts.length - 1]]); }
    };
    const bulgePts = (mm, verts, closed) => { // [[x, y, bulge]]
      const out = [], n = verts.length;
      for (let k = 0; k < (closed ? n : n - 1); k++) {
        const [x0, y0, b] = verts[k], [x1, y1] = verts[(k + 1) % n];
        if (!b) { out.push([[x0, y0], [x1, y1]]); continue; }
        const dx = x1 - x0, dy = y1 - y0, c = Math.hypot(dx, dy);
        if (c < 1e-9) continue;
        const th = 4 * Math.atan(b), d = (c * (1 - b * b)) / (4 * b), cx = (x0 + x1) / 2 - (dy / c) * d, cy = (y0 + y1) / 2 + (dx / c) * d, r = Math.hypot(x0 - cx, y0 - cy);
        const a0 = Math.atan2(y0 - cy, x0 - cx) / DEG;
        if (th > 0) arcPts(mm, cx, cy, r, a0, a0 + th / DEG); else arcPts(mm, cx, cy, r, a0 + th / DEG, a0);
      }
      for (const [p, q] of out) seg(ap(mm, ...p), ap(mm, ...q));
    };
    const t = ent.type;
    if (t === 'LINE') seg(ap(m, g(10), g(20)), ap(m, g(11), g(21)));
    else if (t === 'LWPOLYLINE') {
      const verts = [];
      for (const [c, v] of ent.codes) { if (c === 10) verts.push([+v, 0, 0]); else if (c === 20 && verts.length) verts.at(-1)[1] = +v; else if (c === 42 && verts.length) verts.at(-1)[2] = +v; }
      bulgePts(mul(m, ocs), verts, (g(70) & 1) === 1);
    } else if (t === 'POLYLINE') {
      const fl = g(70);
      if (fl & 16) return; // polygon mesh
      const verts = [];
      for (const vc of ent.verts) {
        const vf = +(vc.find((q) => q[0] === 70)?.[1] || 0);
        if (vf & 128 && !(vf & 64)) continue; // polyface face records
        const gv = (c) => +(vc.find((q) => q[0] === c)?.[1] || 0);
        verts.push([gv(10), gv(20), gv(42)]);
      }
      bulgePts(mul(m, fl & 8 ? I : ocs), verts, (fl & 1) === 1);
    } else if (t === 'ARC') arcPts(mul(m, ocs), g(10), g(20), g(40), g(50), g(51));
    else if (t === 'CIRCLE') arcPts(mul(m, ocs), g(10), g(20), g(40), 0, 360, false);
    else if (t === 'ELLIPSE') {
      const cx = g(10), cy = g(20), mx = g(11), my = g(21), ra = g(40, 1);
      let p0 = g(41, 0), p1 = g(42, Math.PI * 2);
      while (p1 <= p0) p1 += Math.PI * 2;
      const mn = g(230, 1) < 0 ? -1 : 1, n = Math.max(8, Math.ceil(((p1 - p0) / DEG) / 6)), pts = [];
      for (let k = 0; k <= n; k++) { const a = p0 + ((p1 - p0) * k) / n, c = Math.cos(a), sn = Math.sin(a) * mn; pts.push(ap(m, cx + mx * c - my * ra * sn, cy + my * c + mx * ra * sn)); }
      poly(pts);
    } else if (t === 'SPLINE') {
      const fit = [], ctl = [];
      for (const [c, v] of ent.codes) { if (c === 11) fit.push([+v, 0]); else if (c === 21 && fit.length) fit.at(-1)[1] = +v; else if (c === 10) ctl.push([+v, 0]); else if (c === 20 && ctl.length) ctl.at(-1)[1] = +v; }
      const pts = (fit.length > 1 ? fit : ctl).map((q) => ap(m, q[0], q[1]));
      if (g(70) & 1 && pts.length) pts.push(pts[0]);
      poly(pts);
    } else if (t === 'SOLID' || t === 'TRACE' || t === '3DFACE') {
      const q = [[g(10), g(20)], [g(11), g(21)], [g(13, g(12)), g(23, g(22))], [g(12), g(22)]].map((p) => ap(m, ...p));
      poly([...q, q[0]]);
    } else if (t === 'INSERT' && depth < 8) {
      const b = blocks.get(s(2));
      if (!b) return;
      const sx = g(41, 1), sy = g(42, 1), rot = g(50) * DEG, nc = Math.max(1, g(70, 1)), nr = Math.max(1, g(71, 1)), dc = g(44), dr = g(45);
      const blockWin = w || WIN_RE.test(b.name);
      for (let ci = 0; ci < nc; ci++) for (let ri = 0; ri < nr; ri++) {
        const c = Math.cos(rot), sn = Math.sin(rot);
        const T = [c * sx, sn * sx, -sn * sy, c * sy, g(10) + c * ci * dc - sn * ri * dr, g(20) + sn * ci * dc + c * ri * dr];
        const B = [1, 0, 0, 1, -b.base[0], -b.base[1]];
        const mm = mul(mul(m, mul(ocs, T)), B);
        for (const e of b.ents) emit(e, mm, ln, blockWin, depth + 1);
      }
    }
  };
  for (const e of entities) emit(e, I, null, false, 0);

  // units
  let bx = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of layers.values()) for (let k = 0; k < l.segs.length; k += 2) { const x = l.segs[k], y = l.segs[k + 1]; if (x < bx[0]) bx[0] = x; if (y < bx[1]) bx[1] = y; if (x > bx[2]) bx[2] = x; if (y > bx[3]) bx[3] = y; }
  if (bx[0] === Infinity) throw new Error(tx('No lines found in the drawing.'));
  const E = Math.max(bx[2] - bx[0], bx[3] - bx[1]);
  let unitMM = INSUNITS_MM[ins], unitGuessed = false;
  if (!unitMM) { unitGuessed = true; unitMM = E >= 2500 ? 1 : E >= 250 ? 10 : 1000; }
  // to mm, with the drawing's top-left corner at the origin (x right, y up as in the plan)
  const ox = bx[0], oy = bx[3], k = unitMM;
  const tr = (arr) => { for (let j = 0; j < arr.length; j += 2) { arr[j] = (arr[j] - ox) * k; arr[j + 1] = (arr[j + 1] - oy) * k; } return arr; };
  for (const l of layers.values()) tr(l.segs);
  tr(win);
  for (const a of arcs) { a[0] = (a[0] - ox) * k; a[1] = (a[1] - oy) * k; a[2] *= k; for (const j of [3, 5]) { a[j] = (a[j] - ox) * k; a[j + 1] = (a[j + 1] - oy) * k; } }
  return { unitMM, unitGuessed, insunits: ins, layers: [...layers.values()].filter((l) => l.segs.length), arcs, win, bounds: [0, -(bx[3] - bx[1]) * k, (bx[2] - bx[0]) * k, 0], origin: [ox, oy] };
}

// ================================================================ PDF (vector page or embedded scan)
async function inflate(bytes) {
  const ds = new DecompressionStream('deflate');
  const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
  return new Uint8Array(buf);
}
const latin = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return s; };
/** Read the line work of a PDF page (paths of the content streams) or, for a scanned page, its JPEG image. */
export async function parsePDF(buf) {
  const u8 = new Uint8Array(buf), s = latin(u8);
  const segs = [];
  let jpeg = null;
  const re = /<<((?:[^<>]|<<(?:[^<>]|<<[^<>]*>>)*>>)*)>>\s*stream\r?\n/g;
  let m;
  while ((m = re.exec(s))) {
    const dict = m[1], start = m.index + m[0].length;
    const len = +(dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/)?.[1] || 0);
    let end = len ? start + len : s.indexOf('endstream', start);
    if (end < start) continue;
    const raw = u8.subarray(start, end);
    if (/\/Subtype\s*\/Image/.test(dict)) { if (/DCTDecode/.test(dict) && (!jpeg || raw.length > jpeg.length)) jpeg = raw; continue; }
    if (/\/FontFile|\/Length1|\/Type\s*\/(XRef|ObjStm|Metadata)|\/Subtype\s*\/(Type1C|CIDFontType0C|OpenType|XML)/.test(dict)) continue;
    let data = raw;
    if (/FlateDecode/.test(dict)) { try { data = await inflate(raw); } catch { continue; } } else if (/\/Filter/.test(dict)) continue;
    contentPaths(latin(data), segs);
    if (segs.length > 2e6) break;
  }
  return { segs, jpeg };
}
function contentPaths(src, out) {
  const tok = src.match(/\/[^\s/<>[\]()]+|\(([^()\\]|\\.)*\)|<[0-9a-fA-F\s]*>|[-+]?\d*\.?\d+|[A-Za-z'"*]+|\[|\]/g) || [];
  let st = [], ctm = [1, 0, 0, 1, 0, 0], stack = [], path = [], cur = null, start = null;
  const ap = (x, y) => [ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]];
  const n = (k) => +st[st.length - k];
  for (const t of tok) {
    if (/^[-+]?\d*\.?\d+$/.test(t)) { st.push(t); continue; }
    switch (t) {
      case 'q': stack.push(ctm.slice()); break;
      case 'Q': ctm = stack.pop() || ctm; break;
      case 'cm': { const a = [n(6), n(5), n(4), n(3), n(2), n(1)]; ctm = [a[0] * ctm[0] + a[1] * ctm[2], a[0] * ctm[1] + a[1] * ctm[3], a[2] * ctm[0] + a[3] * ctm[2], a[2] * ctm[1] + a[3] * ctm[3], a[4] * ctm[0] + a[5] * ctm[2] + ctm[4], a[4] * ctm[1] + a[5] * ctm[3] + ctm[5]]; break; }
      case 'm': cur = start = ap(n(2), n(1)); break;
      case 'l': { const p = ap(n(2), n(1)); if (cur) path.push(cur, p); cur = p; break; }
      case 'c': case 'v': case 'y': {
        const k = t === 'c' ? 6 : 4, v = st.slice(-k).map(Number);
        const c1 = t === 'v' ? null : ap(v[0], v[1]), c2 = t === 'c' ? ap(v[2], v[3]) : t === 'v' ? ap(v[0], v[1]) : ap(v[2], v[3]), e = ap(v[k - 2], v[k - 1]);
        const a = cur || e, p1 = c1 || a, p2 = t === 'y' ? e : c2;
        let prev = a;
        for (let i = 1; i <= 6; i++) { const u = i / 6, w = 1 - u, q = [w * w * w * a[0] + 3 * w * w * u * p1[0] + 3 * w * u * u * p2[0] + u * u * u * e[0], w * w * w * a[1] + 3 * w * w * u * p1[1] + 3 * w * u * u * p2[1] + u * u * u * e[1]]; path.push(prev, q); prev = q; }
        cur = e; break;
      }
      case 're': { const x = n(4), y = n(3), w = n(2), h = n(1), q = [ap(x, y), ap(x + w, y), ap(x + w, y + h), ap(x, y + h)]; for (let i = 0; i < 4; i++) path.push(q[i], q[(i + 1) % 4]); cur = start = q[0]; break; }
      case 'h': if (cur && start) path.push(cur, start); cur = start; break;
      case 'S': case 's': case 'f': case 'F': case 'f*': case 'B': case 'B*': case 'b': case 'b*':
        if (t === 's' || t === 'b' || t === 'b*') { if (cur && start) path.push(cur, start); }
        for (let i = 0; i + 1 < path.length; i += 2) out.push(path[i][0], path[i][1], path[i + 1][0], path[i + 1][1]);
        path = []; break;
      case 'n': path = []; break;
      case 'BT': break;
      default: break;
    }
    st = [];
  }
}

// ================================================================ plan asset + definition 'underlay'
export function planAsset(name, parsed) {
  return {
    id: uid('A'), type: 'plan', name, unitMM: parsed.unitMM, unitGuessed: parsed.unitGuessed, bounds: parsed.bounds,
    layers: parsed.layers.map((l) => ({ name: l.name, color: l.color, on: l.on, n: l.segs.length / 4, segs: b64(new Float32Array(l.segs)) })),
    arcs: parsed.arcs.map((a) => a.map((v) => Math.round(v * 10) / 10)), win: b64(new Float32Array(parsed.win || [])),
  };
}
export function underlayDef(model, asset, label) {
  const b = asset.bounds || [0, -asset.h, asset.w, 0];
  return { id: uid('D'), kind: 'underlay', code: 'PLAN', name: model.uniqueName(label), label, spec: { asset: asset.id, scale: 1, opacity: asset.type === 'image' ? 0.6 : 0.85, off: (asset.layers || []).filter((l) => !l.on).map((l) => l.name), w: b[2] - b[0], h: b[3] - b[1] } };
}
register.defKind('underlay', {
  build: (def) => {
    const S = def.spec, s = S.scale || 1;
    return { prims: [{ t: 'underlay', asset: S.asset, scale: s, opacity: S.opacity ?? 0.85, off: S.off || [], tag: 'Room', role: 'Plan', code: 'PLAN', label: def.label }], movers: [], parts: [], hardware: [], bbox: { min: [0, -S.h * s, 0], max: [S.w * s, 0, 1] } };
  },
  describe: (def) => `${tx('Floor plan')} ${fmtLen(def.spec.w * def.spec.scale)} × ${fmtLen(def.spec.h * def.spec.scale)}`,
  placement: () => ({ place: 'floor' }),
  scale: (def, k) => ({ ...JSON.parse(JSON.stringify(def.spec)), scale: Math.round(def.spec.scale * k[0] * 1e6) / 1e6 }),
  mirror: () => null,
});

// decoded segments per asset/layer
const SEGS = new Map();
function layerSegs(a, i) { const k = `${a.id}|${i}`; let s = SEGS.get(k); if (!s) SEGS.set(k, (s = unb64(a.layers[i].segs, Float32Array))); return s; }
const GEO = new Map(), LMAT = new Map();
function underlayObject(V, p) {
  const holder = new THREE.Group();
  holder.userData.tag = p.tag; holder.userData.helper = true;
  const a = assetOf(p.asset);
  if (!a) return holder;
  const mark = (o) => { o.userData.helper = true; o.raycast = () => {}; o.renderOrder = 1; holder.add(o); };
  if (a.type === 'image') {
    let t = GEO.get(a.id);
    if (!t) { t = new THREE.TextureLoader().load(a.data, () => { V.needsRender = true; }); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; GEO.set(a.id, t); }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0.5, -0.5, 0), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: p.opacity, depthWrite: false, toneMapped: false }));
    m.scale.set(a.w * p.scale, a.h * p.scale, 1); m.position.z = 2;
    mark(m);
    return holder;
  }
  a.layers.forEach((l, i) => {
    if (p.off.includes(l.name)) return;
    const k = `${a.id}|${i}`;
    let g = GEO.get(k);
    if (!g) {
      const s = layerSegs(a, i), pos = new Float32Array((s.length / 2) * 3);
      for (let j = 0, o = 0; j < s.length; j += 2, o += 3) { pos[o] = s[j]; pos[o + 1] = s[j + 1]; }
      g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.computeBoundingSphere();
      GEO.set(k, g);
    }
    const col = /^#(000000|ffffff)$/i.test(l.color) ? '#2b2f33' : l.color, mk = `${col}|${p.opacity}`;
    let m = LMAT.get(mk);
    if (!m) { const c = new THREE.Color(col).lerp(new THREE.Color('#1b1d20'), 0.25); m = new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: p.opacity, depthWrite: false }); LMAT.set(mk, m); }
    const ls = new THREE.LineSegments(g, m);
    ls.scale.set(p.scale, p.scale, 1); ls.position.z = 3;
    mark(ls);
  });
  return holder;
}
PRIM_TYPES.underlay = underlayObject;

// ================================================================ plan ↔ model coordinates, snapping
const toWorld = (inst, s, x, y) => { const c = Math.cos(inst.rot * DEG), sn = Math.sin(inst.rot * DEG); return [inst.pos[0] + (x * c - y * sn) * s, inst.pos[1] + (x * sn + y * c) * s]; };
const toLocal = (inst, s, X, Y) => { const c = Math.cos(inst.rot * DEG), sn = Math.sin(inst.rot * DEG), dx = (X - inst.pos[0]) / s, dy = (Y - inst.pos[1]) / s; return [dx * c + dy * sn, -dx * sn + dy * c]; };
/** World segments of the visible layers of an underlay instance, with a grid index for snapping. */
export function worldSegments(model, inst) {
  const def = model.definitions.get(inst.defId), a = model.assets.get(def?.spec.asset);
  if (!a || a.type !== 'plan') return { segs: new Float32Array(0), win: new Float32Array(0), arcs: [] };
  const s = def.spec.scale || 1, out = [];
  a.layers.forEach((l, i) => { if (def.spec.off?.includes(l.name)) return; const L = layerSegs(a, i); for (let j = 0; j < L.length; j += 4) out.push(...toWorld(inst, s, L[j], L[j + 1]), ...toWorld(inst, s, L[j + 2], L[j + 3])); });
  const W = a.win ? unb64(a.win, Float32Array) : [], win = [];
  for (let j = 0; j + 3 < W.length; j += 4) win.push(...toWorld(inst, s, W[j], W[j + 1]), ...toWorld(inst, s, W[j + 2], W[j + 3]));
  const arcs = (a.arcs || []).map((q) => [...toWorld(inst, s, q[0], q[1]), q[2] * s, ...toWorld(inst, s, q[3], q[4]), ...toWorld(inst, s, q[5], q[6])]);
  return { segs: new Float32Array(out), win: new Float32Array(win), arcs };
}
export function snapIndex(segs, cell = 500) {
  const grid = new Map(), key = (i, j) => i * 100003 + j;
  for (let k = 0; k < segs.length; k += 4) {
    const x0 = Math.min(segs[k], segs[k + 2]), x1 = Math.max(segs[k], segs[k + 2]), y0 = Math.min(segs[k + 1], segs[k + 3]), y1 = Math.max(segs[k + 1], segs[k + 3]);
    if ((x1 - x0) / cell * ((y1 - y0) / cell) > 400) continue; // huge diagonal: skipped for snapping
    for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) for (let j = Math.floor(y0 / cell); j <= Math.floor(y1 / cell); j++) { const kk = key(i, j); let l = grid.get(kk); if (!l) grid.set(kk, (l = [])); l.push(k); }
  }
  return {
    /** Nearest plan end point within tol, else the nearest point on a line, else null. */
    snap(x, y, tol) {
      const cand = new Set();
      for (let i = Math.floor((x - tol) / cell); i <= Math.floor((x + tol) / cell); i++) for (let j = Math.floor((y - tol) / cell); j <= Math.floor((y + tol) / cell); j++) for (const k of grid.get(key(i, j)) || []) cand.add(k);
      let best = null, bd = tol * 1.25, line = null, ld = tol;
      for (const k of cand) {
        for (const o of [0, 2]) { const d = Math.hypot(segs[k + o] - x, segs[k + o + 1] - y); if (d < bd) { bd = d; best = [segs[k + o], segs[k + o + 1]]; } }
        const ax = segs[k], ay = segs[k + 1], dx = segs[k + 2] - ax, dy = segs[k + 3] - ay, L2 = dx * dx + dy * dy;
        if (L2 < 1e-6) continue;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2)), px = ax + t * dx, py = ay + t * dy, d = Math.hypot(px - x, py - y);
        if (d < ld) { ld = d; line = [px, py]; }
      }
      return best ? { p: best, kind: 'end' } : line ? { p: line, kind: 'line' } : null;
    },
  };
}

// ================================================================ walls from a traced outline
/**
 * pts: clicked points (model mm) along one face of the walls; closed: outline closed on the first point.
 * segs: plan segments (model mm). Each traced line looks for the parallel plan line (40…600 mm away): that
 * distance is the wall thickness and decides on which side the wall body lies. The wall model needs the
 * room-side face as a→b with the thickness on its left (js/core/room.js), so a closed outline is made
 * clockwise and lines traced along the outer face are moved onto the inner one. Returns [{ a, b, t }].
 */
export function wallsFromTrace(pts, closed, segs, tDefault = 100) {
  let P = pts.map((p) => [p[0], p[1]]);
  if (closed && P.length > 2 && Math.hypot(P[0][0] - P.at(-1)[0], P[0][1] - P.at(-1)[1]) < 1) P.pop();
  if (P.length < 2) return [];
  const area = (Q) => Q.reduce((s, q, i) => { const r = Q[(i + 1) % Q.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0) / 2;
  if (closed && area(P) > 0) P.reverse(); // clockwise (Y up): the left side is outside
  const edges = (Q) => { const out = []; const n = closed ? Q.length : Q.length - 1; for (let i = 0; i < n; i++) out.push([Q[i], Q[(i + 1) % Q.length]]); return out; };
  const partner = ([a, b]) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1) return { side: 0, d: 0 };
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-u[1], u[0]];
    const cover = new Map(); // signed offset (5 mm steps) → covered length: the wall's other face covers the most
    for (let k = 0; k < segs.length; k += 4) {
      const p = [segs[k], segs[k + 1]], q = [segs[k + 2], segs[k + 3]], sl = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (sl < 50) continue;
      const cr = ((q[0] - p[0]) * u[1] - (q[1] - p[1]) * u[0]) / sl;
      if (Math.abs(cr) > Math.sin(3 * DEG)) continue;
      const s0 = (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], s1 = (q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1];
      const ov = Math.min(L, Math.max(s0, s1)) - Math.max(0, Math.min(s0, s1));
      if (ov < 0.25 * Math.min(L, sl)) continue;
      const d = ((p[0] + q[0]) / 2 - a[0]) * n[0] + ((p[1] + q[1]) / 2 - a[1]) * n[1];
      if (Math.abs(d) < 40 || Math.abs(d) > 600) continue;
      const key = Math.round(d / 5) * 5;
      cover.set(key, (cover.get(key) || 0) + ov);
    }
    let best = null;
    for (const [d, ov] of cover) if (ov >= 0.3 * L && (!best || ov > best.ov + 1 || (Math.abs(ov - best.ov) <= 1 && Math.abs(d) < Math.abs(best.d)))) best = { d, ov };
    return best ? { side: Math.sign(best.d), d: Math.abs(best.d) } : { side: 0, d: 0 };
  };
  let E = edges(P), info = E.map(partner);
  if (!closed && info.filter((x) => x.side < 0).length > info.filter((x) => x.side > 0).length) { P.reverse(); E = edges(P); info = E.map(partner); }
  // each edge as a line (point + direction), moved to the room-side face where needed
  const lines = E.map(([a, b], i) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-u[1], u[0]];
    const f = info[i], shift = f.side < 0 ? -f.d : 0, t = f.side ? f.d : tDefault;
    return { p: [a[0] + n[0] * shift, a[1] + n[1] * shift], q: [b[0] + n[0] * shift, b[1] + n[1] * shift], u, t: Math.max(20, Math.round(t / 5) * 5) };
  });
  const meet = (A, B) => { // intersection of two lines, or B's start when (nearly) parallel
    const den = A.u[0] * B.u[1] - A.u[1] * B.u[0];
    if (Math.abs(den) < 1e-6) return B.p;
    const t = ((B.p[0] - A.p[0]) * B.u[1] - (B.p[1] - A.p[1]) * B.u[0]) / den;
    return [A.p[0] + A.u[0] * t, A.p[1] + A.u[1] * t];
  };
  const n = lines.length, corners = [];
  for (let i = 0; i < n; i++) corners.push(closed ? meet(lines[(i + n - 1) % n], lines[i]) : i === 0 ? lines[0].p : meet(lines[i - 1], lines[i]));
  const rd = (p) => [Math.round(p[0]), Math.round(p[1])];
  return lines.map((l, i) => ({ a: rd(corners[i]), b: rd(closed ? corners[(i + 1) % n] : i === n - 1 ? l.q : corners[i + 1]), t: l.t })).filter((w) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) > 20);
}

/** Doors from swing arcs and windows from window layers/blocks, on the given walls. Returns openings. */
export function openingsFromPlan(walls, arcs, win) {
  const out = [];
  const near = (w, s0, s1) => out.some((o) => o.wall === w.id && o.at < s1 && o.at + o.w > s0);
  for (const a of arcs) {
    const [cx, cy, r, x0, y0, x1, y1] = a;
    if (r < 550 || r > 1300) continue;
    const ang = Math.abs((Math.atan2(y1 - cy, x1 - cx) - Math.atan2(y0 - cy, x0 - cx)) / DEG) % 360, sweep = Math.min(ang, 360 - ang);
    if (Math.abs(sweep - 90) > 15) continue;
    let bestW = null;
    for (const w of walls) {
      const f = projectOnWall(w, [cx, cy]);
      if (f.s < -60 || f.s > f.L + 60 || f.off < -80 || f.off > w.t + 80) continue;
      const e = [[x0, y0], [x1, y1]].map((p) => projectOnWall(w, p)).sort((p, q) => Math.abs(p.off - w.t / 2) - Math.abs(q.off - w.t / 2))[0];
      if (Math.abs(e.off - w.t / 2) > w.t / 2 + 80) continue;
      const s0 = Math.max(0, Math.min(f.s, e.s)), s1 = Math.min(f.L, Math.max(f.s, e.s));
      if (s1 - s0 < 400) continue;
      if (!bestW || Math.abs(f.off) < bestW.d) bestW = { w, s0, s1, d: Math.abs(f.off) };
    }
    if (bestW && !near(bestW.w, bestW.s0, bestW.s1)) { const D = OPENING_TYPES.door; out.push({ id: rid('O'), wall: bestW.w.id, type: 'door', at: Math.round(bestW.s0), w: Math.round((bestW.s1 - bestW.s0) / 10) * 10, h: D.h, sill: D.sill }); }
  }
  for (const w of walls) {
    const iv = [];
    for (let k = 0; k + 3 < win.length; k += 4) {
      const p = projectOnWall(w, [win[k], win[k + 1]]), q = projectOnWall(w, [win[k + 2], win[k + 3]]);
      if ([p, q].some((e) => e.off < -60 || e.off > w.t + 60 || e.s < -20 || e.s > e.L + 20)) continue;
      iv.push([Math.max(0, Math.min(p.s, q.s)), Math.min(p.L, Math.max(p.s, q.s))]);
    }
    iv.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const v of iv) { const l = merged.at(-1); if (l && v[0] <= l[1] + 60) l[1] = Math.max(l[1], v[1]); else merged.push([...v]); }
    for (const [s0, s1] of merged) if (s1 - s0 >= 300 && !near(w, s0, s1)) { const W = OPENING_TYPES.window; out.push({ id: rid('O'), wall: w.id, type: 'window', at: Math.round(s0), w: Math.round((s1 - s0) / 10) * 10, h: W.h, sill: W.sill }); }
  }
  return out;
}

// ================================================================ interactive tools (pick-tool.js pattern: capture listeners + SVG overlay)
function planTool(app, o) {
  const V = app.viewer, box = V?.container;
  if (!HAS_DOM || !box) return () => {};
  const pts = [];
  let hover = null, down = null, raf = 0, done = false, vec = null;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5');
  const tip = document.createElement('div');
  tip.className = 'floating';
  tip.setAttribute('style', 'position:absolute;left:50%;top:10px;transform:translateX(-50%);z-index:6;pointer-events:none');
  box.append(svg, tip);
  const scr = (p) => (vec ? V.project(vec.clone().set(p[0], p[1], 3)) : null);
  const mmPerPx = (p) => { const a = scr(p), b = scr([p[0] + 100, p[1]]); return a && b ? 100 / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1) : 20; };
  const point = (e) => {
    V.setPointer(e);
    const v = V.groundPoint(0);
    if (!v) return null;
    vec ||= v.clone();
    const raw = [v.x, v.y], sn = !e.shiftKey && o.snap?.(raw[0], raw[1], 12 * mmPerPx(raw));
    if (sn) return { p: sn.p, kind: sn.kind };
    let p = [Math.round(raw[0]), Math.round(raw[1])];
    const last = pts.at(-1);
    if (last && !e.shiftKey) { const dx = p[0] - last[0], dy = p[1] - last[1], a = Math.atan2(dy, dx) / DEG, k = Math.round(a / 90) * 90; if (Math.abs(a - k) < 5) { const L = Math.hypot(dx, dy); p = [last[0] + Math.cos(k * DEG) * L, last[1] + Math.sin(k * DEG) * L]; } }
    return { p, kind: 'free' };
  };
  const nearFirst = (e) => { if (!o.closable || pts.length < 3) return false; const s = scr(pts[0]), r = box.getBoundingClientRect(); return s && Math.hypot(e.clientX - r.left - s[0], e.clientY - r.top - s[1]) < 12; };
  const draw = () => {
    if (done) return;
    const all = hover ? [...pts, hover.p] : pts, sp = all.map(scr).filter(Boolean);
    let h = '';
    if (sp.length > 1) h += `<polyline points="${sp.map((s) => s.join(',')).join(' ')}" fill="none" stroke="#d9480f" stroke-width="3" stroke-linejoin="round"/>`;
    for (const s of sp) h += `<circle cx="${s[0]}" cy="${s[1]}" r="4" fill="#fff" stroke="#d9480f" stroke-width="2"/>`;
    if (hover) { const s = scr(hover.p); if (s) h += hover.kind === 'end' ? `<rect x="${s[0] - 6}" y="${s[1] - 6}" width="12" height="12" fill="none" stroke="#0f6e6a" stroke-width="2"/>` : hover.kind === 'line' ? `<path d="M${s[0] - 6} ${s[1] - 6}L${s[0] + 6} ${s[1] + 6}M${s[0] + 6} ${s[1] - 6}L${s[0] - 6} ${s[1] + 6}" stroke="#0f6e6a" stroke-width="2"/>` : ''; }
    if (pts.length && hover) { const a = scr(pts.at(-1)), b = scr(hover.p), L = Math.hypot(hover.p[0] - pts.at(-1)[0], hover.p[1] - pts.at(-1)[1]); if (a && b && L > 1) h += `<text x="${(a[0] + b[0]) / 2}" y="${(a[1] + b[1]) / 2 - 8}" font-size="12" font-weight="600" text-anchor="middle" fill="#d9480f" stroke="#fff" stroke-width="3" paint-order="stroke">${Math.round(L)} mm</text>`; }
    svg.innerHTML = h;
    tip.textContent = `${o.title} · ${tx('square = end point, × = on a line · Shift = free')} · ${o.max ? '' : tx('Enter or double-click to finish · ')}Esc ${tx('cancel')}`;
    raf = requestAnimationFrame(draw);
  };
  const stop = () => {
    done = true; cancelAnimationFrame(raf); svg.remove(); tip.remove();
    box.removeEventListener('pointerdown', onDown, true); box.removeEventListener('pointermove', onMove, true);
    box.removeEventListener('pointerup', onUp, true); box.removeEventListener('dblclick', onDbl, true); window.removeEventListener('keydown', onKey, true);
    if (app._planTool === cancel) app._planTool = null;
  };
  const finish = (closed = false) => { if (pts.length < (o.min || 2)) return; stop(); o.onDone(pts.map((p) => [...p]), closed); };
  function onDown(e) { down = { x: e.clientX, y: e.clientY, b: e.button }; }
  function onMove(e) { hover = point(e); }
  function onUp(e) {
    if (!down || down.b !== 0 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) { down = null; return; }
    down = null; e.stopPropagation();
    if (nearFirst(e)) return finish(true);
    const m = point(e);
    if (!m) return;
    if (pts.length && Math.hypot(m.p[0] - pts.at(-1)[0], m.p[1] - pts.at(-1)[1]) < 1) return;
    pts.push(m.p);
    if (o.max && pts.length >= o.max) finish();
  }
  function onDbl(e) { e.stopPropagation(); e.preventDefault(); finish(); }
  function onKey(e) {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); stop(); o.onCancel?.(); }
    else if (e.key === 'Backspace' || e.key === 'Delete') { e.stopImmediatePropagation(); e.preventDefault(); pts.pop(); }
    else if (e.key === 'Enter') { e.stopImmediatePropagation(); e.preventDefault(); finish(); }
  }
  box.addEventListener('pointerdown', onDown, true); box.addEventListener('pointermove', onMove, true);
  box.addEventListener('pointerup', onUp, true); box.addEventListener('dblclick', onDbl, true); window.addEventListener('keydown', onKey, true);
  raf = requestAnimationFrame(draw);
  const cancel = () => { if (!done) { stop(); o.onCancel?.(); } };
  app._planTool?.();
  app._planTool = cancel;
  return cancel;
}
const underlays = (M) => [...M.instances.values()].filter((i) => M.definitions.get(i.defId)?.kind === 'underlay');
function currentUnderlay(app) {
  const M = app.model, sel = M.selected().find((i) => M.definitions.get(i.defId)?.kind === 'underlay');
  return sel || underlays(M).at(-1) || null;
}
function snapperFor(app, inst) {
  let idx = null, key = '';
  return (x, y, tol) => {
    const M = app.model, i = M.instances.get(inst.id) || inst, d = M.definitions.get(i.defId);
    const k = `${i.pos}|${i.rot}|${d?.spec.scale}|${d?.spec.off}|${M.assets.has(d?.spec.asset)}`; // plan moved, rescaled or (re)loaded
    if (!idx || k !== key) { idx = snapIndex(worldSegments(M, i).segs); key = k; }
    for (const w of M.room.walls) for (const q of [w.a, w.b]) if (Math.hypot(q[0] - x, q[1] - y) < tol) return { p: [...q], kind: 'end' };
    return idx.snap(x, y, tol);
  };
}

/** Scale the underlay so the distance p1–p2 (model mm, on the plan) becomes `real` mm; p1 stays where it is. */
export function calibrate(app, instId, p1, p2, real) {
  const M = app.model, inst = M.instances.get(instId), def = M.definitions.get(inst?.defId);
  const d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  if (!def || !(d > 0) || !(real > 0)) return false;
  const s0 = def.spec.scale || 1, s1 = s0 * (real / d), l1 = toLocal(inst, s0, p1[0], p1[1]);
  M.op(tx('Calibrate plan'), () => {
    M.updateDefinition(def.id, (x) => { x.spec.scale = Math.round(s1 * 1e6) / 1e6; });
    const w = toWorld({ ...inst, pos: [0, 0, 0] }, s1, l1[0], l1[1]);
    M.updateInstance(inst.id, (i) => { i.pos = [Math.round((p1[0] - w[0]) * 10) / 10, Math.round((p1[1] - w[1]) * 10) / 10, i.pos[2]]; });
  });
  return true;
}
export function startCalibrate(app, inst = currentUnderlay(app)) {
  if (!inst) return app.toast(tx('Import a floor plan first (File menu).'));
  app.viewer.setView?.('top');
  planTool(app, {
    title: tx('Calibrate: click two points of a known distance'), max: 2, min: 2, snap: snapperFor(app, inst),
    onDone: async (pts) => {
      const d = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
      const r = await ask(app, tx('Calibrate plan'), `<p>${esc(tx('The two points are {d} apart on the plan now. What is the real distance?', { d: fmtLen(d) }))}</p><label class="f"><span>${esc(tx('Real distance (mm)'))}</span><input type="number" data-mi-f="real" value="${Math.round(d)}" autofocus/></label>`, [{ label: tx('Apply'), v: 1 }, { label: tx('Cancel'), v: 0 }]);
      const real = Number(r?.fields?.real);
      if (r?.v && real > 0 && calibrate(app, inst.id, pts[0], pts[1], real)) app.toast(tx('Plan scaled: {d} is now {r}.', { d: fmtLen(d), r: fmtLen(real) }));
    },
  });
}
/** Create walls (and doors/windows) from a traced outline. */
export function makeWalls(app, inst, pts, closed) {
  const M = app.model, { segs, arcs, win } = worldSegments(M, M.instances.get(inst.id) || inst);
  const ws = wallsFromTrace(pts, closed, segs, app.viewer.wallT || 100);
  if (!ws.length) return [];
  let made = [];
  M.op(tx('Walls from plan'), () => M.updateRoom((r) => {
    made = ws.map((w) => ({ id: rid('W'), a: w.a, b: w.b, t: w.t, h: r.height }));
    r.walls.push(...made);
    r.openings.push(...openingsFromPlan(made, arcs, win));
  }));
  return made;
}
export function startMakeWalls(app, inst = currentUnderlay(app)) {
  if (!inst) return app.toast(tx('Import a floor plan first (File menu).'));
  app.viewer.setView?.('top');
  planTool(app, {
    title: tx('Walls from plan: click along one face of the walls'), closable: true, min: 2, snap: snapperFor(app, inst),
    onDone: (pts, closed) => {
      const before = M_openings(app);
      app._lastTrace = { pts, closed }; // the clicked points (kept for support / tests)
      const made = makeWalls(app, inst, pts, closed);
      app.toast(tx('{n} walls and {o} openings made from the plan.', { n: made.length, o: M_openings(app) - before }));
    },
  });
}
const M_openings = (app) => app.model.room.openings.length;

// ================================================================ import
async function imageAsset(name, src) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(tx('The image could not be read.'))); i.src = src; });
  const k = Math.min(1, 4096 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const data = c.toDataURL('image/jpeg', 0.9), W = 10000; // until calibrated: 10 m wide
  return { id: uid('A'), type: 'image', name, data, px: [c.width, c.height], w: W, h: (W * c.height) / c.width, bounds: [0, -(W * c.height) / c.width, W, 0] };
}
const readURL = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
function addUnderlay(app, asset, label) {
  const M = app.model;
  putAsset(M, asset);
  const def = underlayDef(M, asset, label);
  const inst = M.op(tx('Import floor plan'), () => { M.definitions.set(def.id, def); return M.addInstance(def.id, [0, 0, 0], 0); });
  M.select([inst.id]);
  app.viewer.setView?.('top');
  return { def, inst };
}
/** Import a plan file: DXF, PNG/JPG/WebP image or PDF page. DWG gets an explanation. opts: { calibrate = true }. */
export async function importPlanFiles(app, files, opts = {}) {
  const f = [...files].find((x) => ['dxf', 'dwg', 'png', 'jpg', 'jpeg', 'webp', 'pdf', 'bmp', 'gif'].includes(ext(x.name)));
  if (!f) return null;
  const e = ext(f.name), label = f.name.replace(/\.[^.]+$/, '');
  if (e === 'dwg') {
    await ask(app, tx('DWG drawings'), `<p>${esc(tx('DWG is a closed format that only the program it comes from can read reliably.'))}</p><p>${esc(tx('In your drawing program choose Save As (or Export) → DXF, any version, and import the DXF here. A PDF or an image of the plan works too.'))}</p>`, [{ label: tx('OK'), v: 1 }]);
    return null;
  }
  const h = app.busy?.begin?.(tx('Reading the floor plan…'));
  try {
    let res, scaled = true;
    if (e === 'dxf') {
      const parsed = parseDXF(await f.text());
      const asset = planAsset(f.name, parsed);
      res = addUnderlay(app, asset, label);
      h?.end(true);
      app.toast(parsed.unitGuessed ? tx('Plan imported. The drawing has no units, so {u} were assumed — use Calibrate if the size is wrong.', { u: { 1: tx('millimetres'), 10: tx('centimetres'), 1000: tx('metres') }[parsed.unitMM] }) : tx('Plan imported at real scale ({w} × {h}).', { w: fmtLen(res.def.spec.w), h: fmtLen(res.def.spec.h) }));
    } else if (e === 'pdf') {
      const { segs, jpeg } = await parsePDF(await f.arrayBuffer());
      if (segs.length >= 80) {
        const parsed = { unitMM: 25.4 / 72, unitGuessed: true, layers: [{ name: 'PDF', color: '#2b2f33', on: true, segs }], arcs: [], win: [] };
        let bx = [Infinity, Infinity, -Infinity, -Infinity];
        for (let k = 0; k < segs.length; k += 2) { bx = [Math.min(bx[0], segs[k]), Math.min(bx[1], segs[k + 1]), Math.max(bx[2], segs[k]), Math.max(bx[3], segs[k + 1])]; }
        const u = parsed.unitMM * 50; // paper points → mm at a 1:50 guess, then calibrate
        for (let k = 0; k < segs.length; k += 2) { segs[k] = (segs[k] - bx[0]) * u; segs[k + 1] = (segs[k + 1] - bx[3]) * u; }
        parsed.bounds = [0, -(bx[3] - bx[1]) * u, (bx[2] - bx[0]) * u, 0];
        res = addUnderlay(app, planAsset(f.name, parsed), label);
      } else if (jpeg) {
        res = addUnderlay(app, await imageAsset(f.name, URL.createObjectURL(new Blob([jpeg], { type: 'image/jpeg' }))), label);
      } else throw new Error(tx('No drawing found in this PDF. Export the page as an image (PNG/JPG) and import that.'));
      scaled = false;
      h?.end(true);
    } else {
      res = addUnderlay(app, await imageAsset(f.name, await readURL(f)), label);
      scaled = false;
      h?.end(true);
    }
    if (!scaled) { app.toast(tx('Now calibrate: click two points of a known distance, then type it.')); if (opts.calibrate !== false) startCalibrate(app, res.inst); }
    return res;
  } catch (err) {
    h?.end(false);
    console.error(err);
    app.toast(tx('Could not import the plan: {msg}', { msg: err.message || err }));
    return null;
  }
}

// ================================================================ inspector
register.inspector({
  id: 'plan-underlay', title: 'Floor plan', kinds: ['underlay'], applies: () => true,
  html: (s, { esc: e }) => {
    const a = assetOf(s.asset);
    const layers = (a?.layers || []).map((l) => `<label class="check" style="padding:2px 0"><input type="checkbox" data-mact="pl-layer" data-marg="${e(l.name)}" ${s.off?.includes(l.name) ? '' : 'checked'}/> <span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${e(l.color)};border:1px solid #8886"></span> ${e(l.name)} <small class="hint">${l.n}</small></label>`).join('');
    return `<div class="fields">
      <label class="f span"><span>${e(tx('Opacity'))} ${Math.round((s.opacity ?? 0.85) * 100)} %</span><input type="range" min="0.1" max="1" step="0.05" data-mact="pl-opacity" value="${s.opacity ?? 0.85}"/></label>
      <label class="f"><span>${e(tx('Scale'))}</span><input type="number" step="0.01" data-mact="pl-scale" value="${Math.round((s.scale || 1) * 10000) / 10000}"/></label>
      <label class="f"><span>${e(tx('Size'))}</span><input disabled value="${e(`${fmtLen(s.w * s.scale)} × ${fmtLen(s.h * s.scale)}`)}"/></label></div>
      <div class="btn-row"><button class="btn" data-pl="calibrate">📏 ${e(tx('Calibrate'))}</button><button class="btn primary" data-pl="walls">🧱 ${e(tx('Make walls from plan'))}</button></div>
      ${layers ? `<p class="hint" style="margin:8px 0 4px">${e(tx('Layers'))}</p><div style="max-height:220px;overflow:auto">${layers}</div>` : ''}
      <p class="hint" style="margin-top:6px">${e(tx('Move and rotate the plan like any item. It is not drawn in renders.'))}</p>`;
  },
  actions: {
    'pl-layer': (s, name, on) => { s.off = (s.off || []).filter((n) => n !== name); if (!on) s.off.push(name); },
    'pl-opacity': (s, _, v) => { if (v > 0) s.opacity = Math.min(1, v); },
    'pl-scale': (s, _, v) => { if (v > 0) s.scale = v; },
  },
});

// ================================================================ start-up
if (HAS_DOM) (REGISTRY.onStart ||= []).push((app) => {
  APP = app;
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.dxf,.dwg,.png,.jpg,.jpeg,.webp,.pdf', style: 'display:none' });
  input.addEventListener('change', async () => { const fs = [...input.files]; input.value = ''; if (fs.length) await importPlanFiles(app, fs); });
  document.body.append(input);
  app.planInput = input;
  REGISTRY.planDrop = (a, fs) => importPlanFiles(a, fs);
  const anchor = document.querySelector('#topbar [data-cmd="import-model"]') || document.querySelector('#topbar [data-cmd="save"]');
  if (anchor && !document.querySelector('#topbar [data-cmd="import-plan"]')) anchor.insertAdjacentHTML('afterend', `<button data-cmd="import-plan">${esc(tx('Import floor plan (DXF, image, PDF)…'))}</button>`);
  document.querySelector('#inspector')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pl]');
    if (!b) return;
    const inst = currentUnderlay(app);
    if (b.dataset.pl === 'calibrate') startCalibrate(app, inst); else startMakeWalls(app, inst);
  }, true);
});
register.command('import-plan', (app) => app.planInput?.click());
register.command('plan-calibrate', (app) => startCalibrate(app), { menu: 'tools', label: 'Floor plan: calibrate' });
register.command('plan-walls', (app) => startMakeWalls(app), { menu: 'tools', label: 'Floor plan: make walls' });

register.sq({
  'This is a binary DXF. Save it again as an ASCII DXF.': 'Ky është DXF binar. Ruaje përsëri si DXF ASCII.', 'This file is not a DXF drawing.': 'Ky skedar nuk është vizatim DXF.',
  'No lines found in the drawing.': 'Nuk u gjetën vija në vizatim.', 'Floor plan': 'Plani i dyshemesë', 'Calibrate plan': 'Kalibro planin',
  'Import a floor plan first (File menu).': 'Importo fillimisht një plan (menyja Skedari).', 'Calibrate: click two points of a known distance': 'Kalibro: kliko dy pika me largësi të njohur',
  'The two points are {d} apart on the plan now. What is the real distance?': 'Dy pikat tani janë {d} larg në plan. Sa është largësia e vërtetë?',
  'Real distance (mm)': 'Largësia e vërtetë (mm)', Apply: 'Zbato', Cancel: 'Anulo', 'Plan scaled: {d} is now {r}.': 'Plani u shkallëzua: {d} tani është {r}.',
  'Walls from plan': 'Mure nga plani', 'Walls from plan: click along one face of the walls': 'Mure nga plani: kliko përgjatë njërës faqe të mureve',
  '{n} walls and {o} openings made from the plan.': 'U krijuan {n} mure dhe {o} hapje nga plani.', 'The image could not be read.': 'Imazhi nuk u lexua.',
  'Import floor plan': 'Importo planin', 'DWG drawings': 'Vizatimet DWG', OK: 'OK',
  'DWG is a closed format that only the program it comes from can read reliably.': 'DWG është format i mbyllur që mund ta lexojë saktë vetëm programi nga vjen.',
  'In your drawing program choose Save As (or Export) → DXF, any version, and import the DXF here. A PDF or an image of the plan works too.': 'Në programin tënd të vizatimit zgjidh Ruaj si (ose Eksporto) → DXF, çdo version, dhe importo DXF-në këtu. Funksionon edhe një PDF ose imazh i planit.',
  'Reading the floor plan…': 'Duke lexuar planin…', millimetres: 'milimetra', centimetres: 'centimetra', metres: 'metra',
  'Plan imported. The drawing has no units, so {u} were assumed — use Calibrate if the size is wrong.': 'Plani u importua. Vizatimi nuk ka njësi, ndaj u morën {u} — përdor Kalibro nëse përmasa është gabim.',
  'Plan imported at real scale ({w} × {h}).': 'Plani u importua në shkallë reale ({w} × {h}).',
  'No drawing found in this PDF. Export the page as an image (PNG/JPG) and import that.': 'Nuk u gjet vizatim në këtë PDF. Eksporto faqen si imazh (PNG/JPG) dhe importoje atë.',
  'Now calibrate: click two points of a known distance, then type it.': 'Tani kalibro: kliko dy pika me largësi të njohur, pastaj shkruaje.',
  'Could not import the plan: {msg}': 'Plani nuk u importua: {msg}', Opacity: 'Tejdukshmëria', Scale: 'Shkalla', Size: 'Përmasa', Calibrate: 'Kalibro',
  'Make walls from plan': 'Krijo mure nga plani', Layers: 'Shtresat', 'Move and rotate the plan like any item. It is not drawn in renders.': 'Lëviz dhe rrotullo planin si çdo element. Nuk shfaqet në render.',
  'Import floor plan (DXF, image, PDF)…': 'Importo planin (DXF, imazh, PDF)…', 'Floor plan: calibrate': 'Plani: kalibro', 'Floor plan: make walls': 'Plani: krijo mure',
  'square = end point, × = on a line · Shift = free': 'katror = pikë fundore, × = mbi vijë · Shift = lirshëm', 'Enter or double-click to finish · ': 'Enter ose klik i dyfishtë për të përfunduar · ', cancel: 'anulo',
});
