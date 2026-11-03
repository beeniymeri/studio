// Staging decor library: ~30 procedural, photo-grade props (kettle, coffee machine, chopping boards, herbs,
// bread, bottles, plates, books, plants, framed art, runner, stools, pendants …) used by js/modules/staging.js.
//
// Pure module (no three.js): geometry is generated here as plain arrays so node tests can count triangles,
// check normals and compute exact bounding boxes. The viewer draws the prims through a small wrapper on
// viewer.primObject (staging.js), sharing one BufferGeometry per geometry key between every copy.
//
// Prim  { t: 'sx', g: 'lathe'|'rbox'|'tube'|'leaf'|'sheet', gk, …geometry params,
//         at: [x,y,z], rot: [rx,ry,rz] (degrees, applied X then Y then Z), s: [sx,sy,sz], mat, tex?, ds? }
// Local frame of an item: x width, y depth (front y = 0, back y = depth: the side that goes to the wall),
// z up from the surface it stands on. Pendants hang from z = 0 down; the tea towel's origin is the handle axis.

import { FINISHES, PHYSICAL } from '../core/materials.js';
import { PRESETS } from '../render/material-presets.js';
import { REGISTRY } from '../core/registry.js';

const PI = Math.PI, DEG = PI / 180;
const r1 = (v) => Math.round(v * 100) / 100;

// =================================================================== materials (PROFIN Render presets included)
const MATS = {
  'SX-LINEN': ['Natural linen', '#CFC4B0', 0.92, 'fabric', 'fabric'],
  'SX-LINEN-W': ['White linen', '#ECE7DD', 0.92, 'fabric', 'fabric'],
  'SX-LINEN-S': ['Sage linen', '#97A08A', 0.92, 'fabric', 'fabric'],
  'SX-LINEN-R': ['Rust linen', '#A86446', 0.92, 'fabric', 'fabric'],
  'SX-LINEN-C': ['Charcoal linen', '#55534F', 0.92, 'fabric', 'fabric'],
  'SX-WOOL': ['Wool rug', '#D6CEBF', 0.97, 'fabric', 'fabric'],
  'SX-WOOL-G': ['Grey wool rug', '#8E8A82', 0.97, 'fabric', 'fabric'],
  'SX-JUTE': ['Jute', '#B39C76', 0.95, 'fabric', 'fabric'],
  'SX-RATTAN': ['Rattan', '#B48A57', 0.85, 'fabric', 'fabric'],
  'SX-STONE-W': ['Cream stoneware', '#E6DFD1', 0.5, null, 'sx-stoneware'],
  'SX-STONE-G': ['Grey stoneware', '#8D8B85', 0.55, null, 'sx-stoneware'],
  'SX-STONE-B': ['Charcoal stoneware', '#3A3936', 0.55, null, 'sx-stoneware'],
  'SX-STONE-S': ['Sage glaze', '#A3AF97', 0.45, null, 'sx-stoneware'],
  'SX-STONE-T': ['Speckled sand glaze', '#CDB898', 0.5, null, 'sx-stoneware'],
  'SX-TERRA': ['Terracotta', '#B46743', 0.85, null, 'sx-terracotta'],
  'SX-PORC': ['Porcelain', '#F3F1EC', 0.2, null, 'ceramic'],
  // woods share the library's oiled-wood colour, so they share one wood texture (each new colour costs a 1024 px texture);
  // the species is a tint per piece (WOOD_TINT)
  'SX-OAK': ['Oiled oak', '#A97C50', 0.6, 'wood', 'oiled-wood'],
  'SX-WALNUT': ['Oiled walnut', '#A97C50', 0.55, 'wood', 'oiled-wood'],
  'SX-OLIVE': ['Olive wood', '#A97C50', 0.55, 'wood', 'oiled-wood'],
  'SX-ACACIA': ['Acacia', '#A97C50', 0.55, 'wood', 'oiled-wood'],
  'SX-BEECH': ['Beech', '#A97C50', 0.6, 'wood', 'oiled-wood'],
  'SX-BREAD': ['Bread crust', '#B0743A', 0.8, null, 'sx-matte'],
  'SX-BREAD-D': ['Dark crust', '#7E4A22', 0.8, null, 'sx-matte'],
  'SX-FLOUR': ['Flour dusting', '#E9E1CF', 0.95, null, 'sx-matte'],
  'SX-LEMON': ['Lemon', '#E7C232', 0.42, null, 'sx-peel'],
  'SX-APPLE-R': ['Red apple', '#9E2327', 0.32, null, 'sx-peel'],
  'SX-APPLE-G': ['Green apple', '#9AB443', 0.35, null, 'sx-peel'],
  'SX-ORANGE': ['Orange', '#DE7624', 0.5, null, 'sx-peel'],
  'SX-LEAF': ['Leaf', '#3D6A33', 0.5, null, 'sx-leaf'],
  'SX-LEAF-L': ['Basil leaf', '#5E9238', 0.45, null, 'sx-leaf'],
  'SX-LEAF-D': ['Dark leaf', '#2C4E2A', 0.45, null, 'sx-leaf'],
  'SX-LEAF-O': ['Olive leaf', '#7D8F72', 0.6, null, 'sx-leaf'],
  'SX-LEAF-E': ['Eucalyptus', '#8EA394', 0.55, null, 'sx-leaf'],
  'SX-ROSEMARY': ['Rosemary', '#4B5F45', 0.6, null, 'sx-leaf'],
  'SX-STEM': ['Stem', '#5D6B37', 0.6, null, 'sx-matte'],
  'SX-BRANCH': ['Branch', '#4D3D30', 0.9, null, 'sx-matte'],
  'SX-SOIL': ['Potting soil', '#2F241C', 1, null, 'sx-matte'],
  'SX-GLASS-G': ['Green bottle glass', '#2D5A36', 0.02, null, 'glass-tinted', { transmission: 0.92, ior: 1.5 }],
  'SX-GLASS-A': ['Amber glass', '#9A5A1E', 0.02, null, 'glass-tinted', { transmission: 0.92, ior: 1.5 }],
  'SX-OIL': ['Olive oil', '#C49B2B', 0.02, null, 'glass-tinted', { transmission: 0.9, ior: 1.47 }],
  'SX-VINEGAR': ['Balsamic vinegar', '#3E140C', 0.02, null, 'glass-tinted', { transmission: 0.85, ior: 1.4 }],
  'SX-WINE': ['Red wine', '#4E0C16', 0.02, null, 'glass-tinted', { transmission: 0.85, ior: 1.36 }],
  'SX-CORK': ['Cork', '#B08458', 0.9, null, 'sx-matte'],
  'SX-WAX': ['Candle wax', '#F0EBE0', 0.55, null, 'sx-wax'],
  'SX-WICK': ['Wick', '#2A2420', 0.9, null, 'sx-matte'],
  'SX-PAPER': ['Paper pages', '#F1ECE0', 0.9, null, 'paint-matt'],
  'SX-BOOK-1': ['Navy cloth cover', '#2D4553', 0.8, null, 'paint-matt'],
  'SX-BOOK-2': ['Rust cover', '#A35538', 0.8, null, 'paint-matt'],
  'SX-BOOK-3': ['Sand cover', '#D6CBB3', 0.8, null, 'paint-matt'],
  'SX-BOOK-4': ['Green cover', '#3F5849', 0.8, null, 'paint-matt'],
  'SX-BOOK-5': ['Black cover', '#1F1F21', 0.7, null, 'paint-matt'],
  'SX-BOOK-6': ['Ochre cover', '#C49656', 0.8, null, 'paint-matt'],
  'SX-BOOK-7': ['Oxblood cover', '#7C3434', 0.8, null, 'paint-matt'],
  'SX-ENAMEL-C': ['Cream enamel', '#EAE3D0', 0.3, null, 'enamel'],
  'SX-ENAMEL-B': ['Black enamel', '#232323', 0.35, null, 'enamel'],
  'SX-ENAMEL-S': ['Sage enamel', '#A6B39E', 0.3, null, 'enamel'],
  'SX-MAT': ['Mount board', '#F4F1EA', 0.9, null, 'paint-matt'],
  'SX-RUBBER': ['Rubber', '#1C1C1C', 0.8, null, 'sx-matte'],
};
const NEW_PRESETS = {
  'sx-stoneware': { roughness: 0.48, specular: 0.9, clearcoat: 0.55, clearcoatRoughness: 0.28, diffuseRoughness: 0.12 },
  'sx-terracotta': { roughness: 0.88, specular: 0.45, clearcoat: 0, diffuseRoughness: 0.5 },
  'sx-leaf': { roughness: 0.45, specular: 0.6, clearcoat: 0.25, clearcoatRoughness: 0.3, diffuseRoughness: 0.1 },
  'sx-peel': { roughness: 0.4, specular: 0.7, clearcoat: 0.35, clearcoatRoughness: 0.32, diffuseRoughness: 0.1 },
  'sx-wax': { roughness: 0.5, specular: 0.6, diffuseRoughness: 0.25 },
  'sx-matte': { roughness: 0.85, specular: 0.5, diffuseRoughness: 0.4 },
};
for (const [k, v] of Object.entries(NEW_PRESETS)) PRESETS[k] ||= v;
for (const [k, [name, color, roughness, tex, phys, extra]] of Object.entries(MATS)) {
  FINISHES[k] ||= { group: 'Decor', name, color, metalness: 0, roughness, ...(tex ? { tex } : {}), ...(extra || {}) };
  if (phys) PHYSICAL[k] ||= phys;
}

// ---------------------------------------------------------------- procedural prints and stripes ('sxart:n', 'sxstripe:n')
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ART = [
  { bg: '#E9E0D0', c: ['#C2754F', '#D9B48A', '#6F7F6A', '#2F3B3A'], kind: 'arches' },
  { bg: '#EFEAE1', c: ['#2B2B2B', '#B9B2A6', '#C8803F', '#7B8C93'], kind: 'sun' },
  { bg: '#DCD5C7', c: ['#53675B', '#A7B19C', '#E4DCCB', '#8B5E45'], kind: 'hills' },
  { bg: '#F1EDE6', c: ['#1F2A33', '#C9C1B3', '#B5532F', '#E2D6BF'], kind: 'blocks' },
];
REGISTRY.textures ||= {};
REGISTRY.textures.sxart = {
  image(type) {
    const n = Number(type.split(':')[1]) || 0, A = ART[n % ART.length], N = 256, bg = hex(A.bg), C = A.c.map(hex);
    const grain = (x, y) => (((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1) + 1) % 1;
    return {
      key: `sxart|${n}`, width: N, height: N,
      pixel(x, y) {
        const u = x / N, v = 1 - y / N; // v up
        let c = bg;
        if (A.kind === 'arches') {
          for (let i = 0; i < 3; i++) {
            const cx = 0.5, base = 0.18 + i * 0.0, R = 0.34 - i * 0.1, d = Math.hypot(u - cx, (v - base - 0.25) * 1.0);
            const inArch = (v < base + 0.25 ? Math.abs(u - cx) < R : d < R) && v > base;
            if (inArch) c = C[i];
          }
          if (Math.hypot(u - 0.74, v - 0.8) < 0.07) c = C[3];
        } else if (A.kind === 'sun') {
          if (Math.hypot(u - 0.5, v - 0.56) < 0.22) c = C[2];
          if (v < 0.36) c = mix(C[1], C[0], sstep(0.2, 0.36, 0.36 - v + 0.2) * 0.4);
          if (v < 0.36 && Math.abs(v - 0.36 + Math.abs(u - 0.5) * 0.3) < 0.006) c = C[0];
        } else if (A.kind === 'hills') {
          const h1 = 0.42 + 0.08 * Math.sin(u * 5 + 1), h2 = 0.3 + 0.06 * Math.sin(u * 7 + 3), h3 = 0.18 + 0.05 * Math.sin(u * 4);
          if (v < h1) c = C[1]; if (v < h2) c = C[0]; if (v < h3) c = C[3];
          if (Math.hypot(u - 0.3, v - 0.72) < 0.09) c = C[2];
        } else {
          if (u > 0.14 && u < 0.56 && v > 0.12 && v < 0.62) c = C[1];
          if (u > 0.4 && u < 0.86 && v > 0.42 && v < 0.88) c = C[3];
          if (u > 0.22 && u < 0.36 && v > 0.5 && v < 0.78) c = C[2];
          if (Math.abs(u - 0.62) < 0.004 && v > 0.1 && v < 0.9) c = C[0];
        }
        const g = (grain(x, y) - 0.5) * 10; // paper grain
        return c.map((q) => q + g);
      },
    };
  },
  // the print's uv runs in metres (0 … w/1000): stretch one image over the whole print
  matrix: (type) => { const [, , w, h] = type.split(':').map(Number); return [1000 / (w || 1000), 0, 0, 0, 1000 / (h || 1000), 0, 0, 0, 1]; },
};
const STRIPES = [['#E6E0D3', '#2F4A66'], ['#ECE7DD', '#A3543A'], ['#D9D3C4', '#5E6B4E']];
REGISTRY.textures.sxstripe = {
  normalStrength: 0.6,
  image(type) {
    const n = Number(type.slice(9)) || 0, [a, b] = STRIPES[n % STRIPES.length].map(hex), N = 128;
    return {
      key: `sxstripe|${n}`, width: N, height: N,
      pixel(x, y) {
        const s = y % 64, weave = ((x + y) % 2) * 6 - 3 + ((x * 7 + y * 3) % 5) - 2;
        const on = (s >= 6 && s < 10) || (s >= 14 && s < 16);
        return (on ? b : a).map((q) => q + weave);
      },
    };
  },
  matrix: () => [3.2, 0, 0, 0, 3.2, 0, 0, 0, 1], // one 128 px tile per ~150 mm on a towel uv in metres × 0.5
};

// =================================================================== geometry generators (pure)
const GEO = new Map();
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Smooth vertex normals from faces (for leaves and sheets). */
function computeNormals(m, from = 0) {
  const nv = m.p.length / 3;
  for (let k = from * 3; k < nv * 3; k++) m.n[k] = 0;
  for (let t = 0; t < m.i.length; t += 3) {
    const [a, b, c] = [m.i[t], m.i[t + 1], m.i[t + 2]];
    if (a < from) continue;
    const P = (q) => [m.p[3 * q], m.p[3 * q + 1], m.p[3 * q + 2]];
    const f = cross(vsub(P(b), P(a)), vsub(P(c), P(a)));
    for (const q of [a, b, c]) { m.n[3 * q] += f[0]; m.n[3 * q + 1] += f[1]; m.n[3 * q + 2] += f[2]; }
  }
  for (let q = from; q < nv; q++) { const n = Math.hypot(m.n[3 * q], m.n[3 * q + 1], m.n[3 * q + 2]) > 1e-12 ? norm3([m.n[3 * q], m.n[3 * q + 1], m.n[3 * q + 2]]) : [0, 0, 1]; m.n[3 * q] = n[0]; m.n[3 * q + 1] = n[1]; m.n[3 * q + 2] = n[2]; }
}

/** Solid of revolution about Z from a profile [[r, z], …] (outer surface first; normals face away from the material). */
function latheGeo({ prof, seg = 32, crease = 42, arc = 360 }) {
  const m = { p: [], n: [], u: [], i: [] };
  const N = prof.length, segN = [];
  for (let k = 0; k < N - 1; k++) {
    const dr = prof[k + 1][0] - prof[k][0], dz = prof[k + 1][1] - prof[k][1], L = Math.hypot(dr, dz) || 1;
    segN.push([dz / L, -dr / L]);
  }
  const rMax = Math.max(...prof.map((q) => q[0]), 1), a1 = arc * DEG, uK = (a1 * rMax) / 1000;
  // flat pieces (boards, lids, seats, trays, round rugs): planar uv, so wood grain runs straight across instead of radially
  const zs = prof.map((q) => q[1]), planar = Math.max(...zs) - Math.min(...zs) < 0.6 * rMax;
  const rings = []; // per point: [inRing, outRing] (indices of the first vertex)
  let v = 0;
  const ring = (k, n) => {
    const base = m.p.length / 3, [r, z] = prof[k];
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * a1, c = Math.cos(a), s = Math.sin(a);
      m.p.push(r * c, r * s, z); m.n.push(n[0] * c, n[0] * s, n[1]); if (planar) m.u.push((r * c) / 1000, (r * s) / 1000); else m.u.push((j / seg) * uK, v / 1000);
    }
    return base;
  };
  for (let k = 0; k < N; k++) {
    if (k) v += Math.hypot(prof[k][0] - prof[k - 1][0], prof[k][1] - prof[k - 1][1]);
    const a = segN[k - 1], b = segN[k];
    if (!a) { const x = ring(k, b); rings.push([x, x]); continue; }
    if (!b) { const x = ring(k, a); rings.push([x, x]); continue; }
    const ang = Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) / DEG;
    if (ang > crease) rings.push([ring(k, a), ring(k, b)]);
    else { const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1, x = ring(k, [(a[0] + b[0]) / l, (a[1] + b[1]) / l]); rings.push([x, x]); }
  }
  for (let k = 0; k < N - 1; k++) {
    const A = rings[k][1], B = rings[k + 1][0], rA = prof[k][0] < 1e-6, rB = prof[k + 1][0] < 1e-6;
    if (rA && rB) continue;
    for (let j = 0; j < seg; j++) {
      const a0 = A + j, a1_ = A + j + 1, b0 = B + j, b1 = B + j + 1;
      if (!rA) m.i.push(a0, a1_, b0);
      if (!rB) m.i.push(a1_, b1, b0);
    }
  }
  return m;
}

/** Box with all edges rounded (radius r, m rows per quarter round), from (0,0,0) to size. */
function rboxGeo({ size, r = 2, m = 2 }) {
  const out = { p: [], n: [], u: [], i: [] };
  const h = size.map((x) => x / 2), rr = Math.max(0.01, Math.min(r, ...h.map((x) => x - 0.01)));
  const coords = (hh) => {
    const c = [];
    for (let k = m; k >= 1; k--) c.push(-(hh - rr) - rr * Math.tan((PI / 4) * (k / m)));
    c.push(-(hh - rr), hh - rr);
    for (let k = 1; k <= m; k++) c.push(hh - rr + rr * Math.tan((PI / 4) * (k / m)));
    return c;
  };
  const C = h.map(coords);
  const faces = [[2, 0, 1, 1], [2, 1, 0, -1], [0, 1, 2, 1], [0, 2, 1, -1], [1, 2, 0, 1], [1, 0, 2, -1]]; // [normal axis, a, b, sign]
  for (const [ax, a, b, sg] of faces) {
    const base = out.p.length / 3, A = C[a], B = C[b];
    for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) {
      const v = [0, 0, 0]; v[ax] = sg * h[ax]; v[a] = A[i]; v[b] = B[j];
      const inner = v.map((x, k) => Math.max(-(h[k] - rr), Math.min(h[k] - rr, x)));
      const d = norm3(vsub(v, inner)), q = inner.map((x, k) => x + d[k] * rr);
      out.p.push(q[0] + h[0], q[1] + h[1], q[2] + h[2]); out.n.push(...d); out.u.push((A[i] + h[a]) / 1000, (B[j] + h[b]) / 1000);
    }
    const nb = B.length;
    for (let i = 0; i < A.length - 1; i++) for (let j = 0; j < nb - 1; j++) {
      const p00 = base + i * nb + j, p10 = p00 + nb, p01 = p00 + 1, p11 = p10 + 1;
      // (a, b, normal) right-handed for sg > 0 when (a, b) = cyclic successors of ax
      const right = (a === (ax + 1) % 3) === sg > 0;
      if (right) out.i.push(p00, p10, p11, p00, p11, p01); else out.i.push(p00, p11, p10, p00, p01, p11);
    }
  }
  return out;
}

const catmull = (pts, sub = 4) => {
  if (pts.length < 3) return pts;
  const out = [];
  for (let k = 0; k < pts.length - 1; k++) {
    const p0 = pts[Math.max(0, k - 1)], p1 = pts[k], p2 = pts[k + 1], p3 = pts[Math.min(pts.length - 1, k + 2)];
    for (let s = 0; s < sub; s++) {
      const t = s / sub, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map((i) => 0.5 * (2 * p1[i] + (-p0[i] + p2[i]) * t + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 + (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3)));
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
};
/** Tube along a path (smoothed), radius r or [r0 … r1] interpolated, optional closed loop and end caps. */
function tubeGeo({ pts, r = 5, sides = 8, sub = 4, closed = false, caps = true }) {
  const m = { p: [], n: [], u: [], i: [] };
  let P = closed ? catmull([...pts, pts[0], pts[1]], sub).slice(0, -sub) : catmull(pts, sub);
  if (closed) P = P.slice(0, P.length - 1);
  const n = P.length, rad = (k) => (Array.isArray(r) ? r[0] + (r[1] - r[0]) * (k / Math.max(1, n - 1)) : r);
  const T = P.map((_, k) => norm3(vsub(P[closed ? (k + 1) % n : Math.min(n - 1, k + 1)], P[closed ? (k - 1 + n) % n : Math.max(0, k - 1)])));
  let N0 = Math.abs(T[0][2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  N0 = norm3(cross(cross(T[0], N0), T[0]));
  const Ns = [N0];
  for (let k = 1; k < n; k++) { const b = cross(T[k], Ns[k - 1]); Ns.push(norm3(cross(b, T[k]))); }
  let len = 0;
  for (let k = 0; k < n; k++) {
    if (k) len += Math.hypot(...vsub(P[k], P[k - 1]));
    const B = cross(T[k], Ns[k]);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * 2 * PI, c = Math.cos(a), s = Math.sin(a), d = [0, 1, 2].map((i) => Ns[k][i] * c + B[i] * s);
      m.p.push(...[0, 1, 2].map((i) => P[k][i] + d[i] * rad(k))); m.n.push(...d); m.u.push(j / sides * 0.02, len / 1000);
    }
  }
  const rows = closed ? n : n - 1;
  for (let k = 0; k < rows; k++) {
    const A = k * (sides + 1), Bi = ((k + 1) % n) * (sides + 1);
    for (let j = 0; j < sides; j++) m.i.push(A + j, A + j + 1, Bi + j, A + j + 1, Bi + j + 1, Bi + j);
  }
  if (caps && !closed) for (const [k, sg] of [[0, -1], [n - 1, 1]]) {
    const c = m.p.length / 3, t = T[k].map((x) => x * sg);
    m.p.push(...P[k]); m.n.push(...t); m.u.push(0, 0);
    const ring0 = m.p.length / 3, B = cross(T[k], Ns[k]);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * 2 * PI, d = [0, 1, 2].map((i) => Ns[k][i] * Math.cos(a) + B[i] * Math.sin(a));
      m.p.push(...[0, 1, 2].map((i) => P[k][i] + d[i] * rad(k))); m.n.push(...t); m.u.push(0, 0);
    }
    for (let j = 0; j < sides; j++) { const a = ring0 + j, b = ring0 + ((j + 1) % sides); if (sg > 0) m.i.push(c, a, b); else m.i.push(c, b, a); }
  }
  return m;
}

/** Leaf blade along +X (length L, width W), drooping by `droop` (fraction of L), V-folded by `fold`; shape 'lance'|'heart'|'round'|'needle'. */
function leafGeo({ L = 100, W = 40, droop = 0.15, fold = 0.25, nt = 6, ns = 2, shape = 'lance', twist = 0 }) {
  const m = { p: [], n: [], u: [], i: [] };
  const half = (t) => {
    if (shape === 'heart') return (W / 2) * Math.pow(Math.sin(PI * Math.min(1, t * 0.96 + 0.04)), 0.75) * (1 + 0.35 * Math.pow(1 - t, 5));
    if (shape === 'round') return (W / 2) * Math.pow(Math.sin(PI * t), 0.55);
    if (shape === 'needle') return (W / 2) * Math.pow(Math.sin(PI * Math.min(1, t * 0.9 + 0.1)), 0.4);
    return (W / 2) * Math.pow(Math.sin(PI * Math.pow(t, 0.8)), 0.9);
  };
  for (let a = 0; a <= nt; a++) {
    // never a zero width (tip and base): degenerate triangles give the path tracer NaN normals
    const t = a / nt, x = t * L, z0 = -droop * L * t * t, hw = Math.max(0.35, half(t)), tw = twist * t * DEG;
    for (let b = -ns; b <= ns; b++) {
      const s = b / ns, y = s * hw, z = z0 + fold * Math.abs(s) * hw * 0.5;
      m.p.push(x, y * Math.cos(tw) - (z - z0) * Math.sin(tw), z0 + y * Math.sin(tw) + (z - z0) * Math.cos(tw)); m.n.push(0, 0, 1); m.u.push(x / 1000, (y + W / 2) / 1000);
    }
  }
  const nb = 2 * ns + 1;
  for (let a = 0; a < nt; a++) for (let b = 0; b < nb - 1; b++) { const p = a * nb + b, q = p + nb; m.i.push(p, q, p + 1, p + 1, q, q + 1); }
  computeNormals(m);
  return m;
}

/** Thick draped sheet: cross-section path [[u, z], …] extruded `width` along v (axis 'x': v → x, u → y; 'y': u → x, v → y). */
function sheetGeo({ path, width, th = 3, nv = 8, axis = 'x', wave = 0, waveLen = 120, hangFrom = null, sub = 2 }) {
  const m = { p: [], n: [], u: [], i: [] };
  const P = catmull(path.map((q) => [q[0], q[1], 0]), sub).map((q) => [q[0], q[1]]);
  const K = P.length, N = P.map((_, k) => { const a = P[Math.max(0, k - 1)], b = P[Math.min(K - 1, k + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dz / l, -dx / l]; });
  const top = Math.max(...P.map((q) => q[1])), hang = (k) => (hangFrom == null ? 1 : sstep(0, 1, (hangFrom - P[k][1]) / 120));
  const map = (u, v, z) => (axis === 'x' ? [v, u, z] : [u, v, z]);
  const at = (k, j, side) => {
    const v = (j / nv) * width, d = wave * Math.sin((2 * PI * v) / waveLen + k * 0.15) * hang(k) + side * (th / 2);
    return map(P[k][0] + N[k][0] * d, v, P[k][1] + N[k][1] * d);
  };
  let arc = [0];
  for (let k = 1; k < K; k++) arc.push(arc[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]));
  const part = (fn, rowsA, rowsB, uvf, flip) => {
    const base = m.p.length / 3;
    for (let a = 0; a <= rowsA; a++) for (let b = 0; b <= rowsB; b++) { m.p.push(...fn(a, b)); m.n.push(0, 0, 1); m.u.push(...uvf(a, b)); }
    for (let a = 0; a < rowsA; a++) for (let b = 0; b < rowsB; b++) {
      const p = base + a * (rowsB + 1) + b, q = p + rowsB + 1;
      if (flip) m.i.push(p, p + 1, q, p + 1, q + 1, q); else m.i.push(p, q, p + 1, p + 1, q, q + 1);
    }
    computeNormals(m, base);
  };
  const flipBase = axis === 'x';
  part((k, j) => at(k, j, 1), K - 1, nv, (k, j) => [arc[k] / 1000, (j / nv) * width / 1000], !flipBase);
  part((k, j) => at(k, j, -1), K - 1, nv, (k, j) => [arc[k] / 1000, (j / nv) * width / 1000], flipBase);
  part((k, s) => at(k, 0, s ? -1 : 1), K - 1, 1, (k) => [arc[k] / 1000, 0], flipBase);
  part((k, s) => at(k, nv, s ? -1 : 1), K - 1, 1, (k) => [arc[k] / 1000, 0], !flipBase);
  part((j, s) => at(0, j, s ? -1 : 1), nv, 1, (j) => [0, j / nv * width / 1000], !flipBase);
  part((j, s) => at(K - 1, j, s ? -1 : 1), nv, 1, (j) => [0, j / nv * width / 1000], flipBase);
  return m;
}

const GENS = { lathe: latheGeo, rbox: rboxGeo, tube: tubeGeo, leaf: leafGeo, sheet: sheetGeo };
const GEO_KEYS = { lathe: ['prof', 'seg', 'crease', 'arc'], rbox: ['size', 'r', 'm'], tube: ['pts', 'r', 'sides', 'sub', 'closed', 'caps'], leaf: ['L', 'W', 'droop', 'fold', 'nt', 'ns', 'shape', 'twist'], sheet: ['path', 'width', 'th', 'nv', 'axis', 'wave', 'waveLen', 'hangFrom', 'sub'] };
/** Geometry of an 'sx' prim (cached by its geometry key). */
export function sxGeometry(p) {
  let g = GEO.get(p.gk);
  if (!g) {
    g = GENS[p.g](p);
    g.tris = g.i.length / 3;
    GEO.set(p.gk, g);
    if (GEO.size > 3000) GEO.delete(GEO.keys().next().value);
  }
  return g;
}
/** Local → item transform of an 'sx' prim: s, then rotate X, Y, Z (degrees), then translate. */
export function sxTransform(p, v) {
  const s = p.s || [1, 1, 1], [rx, ry, rz] = (p.rot || [0, 0, 0]).map((a) => a * DEG);
  let [x, y, z] = [v[0] * s[0], v[1] * s[1], v[2] * s[2]];
  [y, z] = [y * Math.cos(rx) - z * Math.sin(rx), y * Math.sin(rx) + z * Math.cos(rx)];
  [x, z] = [x * Math.cos(ry) + z * Math.sin(ry), -x * Math.sin(ry) + z * Math.cos(ry)];
  [x, y] = [x * Math.cos(rz) - y * Math.sin(rz), x * Math.sin(rz) + y * Math.cos(rz)];
  const a = p.at || [0, 0, 0];
  return [x + a[0], y + a[1], z + a[2]];
}
function primBox(p) {
  if (p.t !== 'sx') { // native prims used here: sphere (bulbs) and box
    if (p.t === 'sphere') return { min: p.c.map((v) => v - p.r), max: p.c.map((v) => v + p.r) };
    return { min: p.min, max: p.min.map((v, i) => v + p.size[i]) };
  }
  const g = sxGeometry(p), mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < g.p.length; k += 3) {
    const q = sxTransform(p, [g.p[k], g.p[k + 1], g.p[k + 2]]);
    for (let i = 0; i < 3; i++) { if (q[i] < mn[i]) mn[i] = q[i]; if (q[i] > mx[i]) mx[i] = q[i]; }
  }
  return { min: mn, max: mx };
}

// =================================================================== prim helpers
const SX = (g, geo, o = {}) => {
  const key = g + JSON.stringify(GEO_KEYS[g].map((k) => geo[k]));
  return { t: 'sx', g, ...geo, gk: g + hash(key), tag: 'Staging', role: 'Decor', mat: 'SX-STONE-W', ...o };
};
const lathe = (prof, o = {}) => SX('lathe', { prof: prof.map((q) => [r1(q[0]), r1(q[1])]), seg: o.seg || 32, crease: o.crease || 42, arc: o.arc || 360 }, o);
const rbox = (size, r, o = {}) => SX('rbox', { size: size.map(r1), r, m: o.m ?? 2 }, o);
const tube = (pts, r, o = {}) => SX('tube', { pts: pts.map((q) => q.map(r1)), r, sides: o.sides || 8, sub: o.sub ?? 4, closed: !!o.closed, caps: o.caps !== false }, o);
const leaf = (geo, o = {}) => SX('leaf', { L: 100, W: 40, droop: 0.15, fold: 0.25, nt: 6, ns: 2, shape: 'lance', twist: 0, ...geo }, { ds: true, ...o });
const sheet = (geo, o = {}) => SX('sheet', { th: 3, nv: 8, axis: 'x', wave: 0, waveLen: 120, hangFrom: null, sub: 2, ...geo }, o);
const bulb = (c, r) => ({ t: 'sphere', c, r, mat: 'L-WARM', tag: 'Staging', role: 'Lamp', label: 'Bulb' });

/** Rounded polyline corners: pts [[r, z, rad?]], default radius `rad`; n points per arc. */
function fil(pts, rad = 2, n = 2) {
  const out = [pts[0].slice(0, 2)];
  for (let k = 1; k < pts.length - 1; k++) {
    const R = pts[k][2] ?? rad, P = pts[k], A = pts[k - 1], B = pts[k + 1];
    if (!R) { out.push([P[0], P[1]]); continue; }
    const d1 = [A[0] - P[0], A[1] - P[1]], d2 = [B[0] - P[0], B[1] - P[1]], l1 = Math.hypot(...d1), l2 = Math.hypot(...d2);
    const u1 = [d1[0] / l1, d1[1] / l1], u2 = [d2[0] / l2, d2[1] / l2], cosA = u1[0] * u2[0] + u1[1] * u2[1], ang = Math.acos(Math.max(-1, Math.min(1, cosA)));
    if (ang > PI - 0.02 || ang < 0.02) { out.push([P[0], P[1]]); continue; }
    const t = Math.min(R / Math.tan(ang / 2), l1 * 0.45, l2 * 0.45), a = [P[0] + u1[0] * t, P[1] + u1[1] * t], b = [P[0] + u2[0] * t, P[1] + u2[1] * t];
    for (let i = 0; i <= n; i++) { // quadratic Bézier through the corner: smooth enough at these sizes
      const s = i / n, q = [(1 - s) ** 2 * a[0] + 2 * (1 - s) * s * P[0] + s * s * b[0], (1 - s) ** 2 * a[1] + 2 * (1 - s) * s * P[1] + s * s * b[1]];
      out.push(q);
    }
  }
  out.push(pts[pts.length - 1].slice(0, 2));
  return out;
}
/** Open vessel: outer [[r, z], …] from the foot to the rim, wall t, base thickness b → closed profile with rounded rim. */
function vessel(outer, t, b, rad = null) {
  // inner wall = the outer polyline offset inwards by t along its normals, cut at the inside bottom z = b
  const O = outer.map((q) => [q[0], q[1]]), K = O.length;
  const segN = (a, c) => { const dr = c[0] - a[0], dz = c[1] - a[1], L = Math.hypot(dr, dz) || 1; return [dz / L, -dr / L]; };
  const nrm = (k) => { const a = k > 0 ? segN(O[k - 1], O[k]) : null, c = k < K - 1 ? segN(O[k], O[k + 1]) : null, n = a && c ? [a[0] + c[0], a[1] + c[1]] : a || c, L = Math.hypot(n[0], n[1]) || 1; return [n[0] / L, n[1] / L]; };
  const I = O.map((q, k) => { const n = nrm(k); return [q[0] - t * n[0], q[1] - t * n[1]]; });
  I[K - 1] = [O[K - 1][0] - t, O[K - 1][1]];
  const rr = (k) => outer[k][2] ?? rad ?? 0, inner = [];
  for (let k = K - 1; k >= 0; k--) {
    if (I[k][1] >= b) { inner.push([Math.max(0.6, I[k][0]), I[k][1], k === K - 1 ? t * 0.48 : 0]); continue; }
    const p = I[k + 1], q = I[k], f = (p[1] - b) / (p[1] - q[1] || 1);
    inner.push([Math.max(0.6, p[0] + (q[0] - p[0]) * f), b, Math.min(6, t * 2)]);
    break;
  }
  const last = inner[inner.length - 1];
  if (last[1] > b + 0.01) inner.push([last[0], b, Math.min(6, t * 2)]);
  const pts = [[0, 0, 0], ...outer.map((q, k) => [q[0], q[1], k === K - 1 ? t * 0.48 : rr(k)]), ...inner, [0, b, 0]];
  return fil(pts, 2, 2);
}
const disc = (R, h, rad = 2, o = {}) => lathe(fil([[0, 0, 0], [R, 0, rad], [R, h, rad], [0, h, 0]], rad), o);
const ellipse = (R, Hh, n = 10, z0 = 0) => Array.from({ length: n + 1 }, (_, k) => { const a = (k / n) * PI; return [Math.max(0, Math.sin(a) * R), z0 + Hh / 2 - (Math.cos(a) * Hh) / 2]; });

function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

// =================================================================== the items
// Each item: { label, place, zones, variants: [labels], build(v, o) → prims }. Built centred or at the origin;
// normalise() moves surface/floor/wall items so their bounding box starts at (0, 0, 0).

function kettle(v) {
  const P = [];
  if (v === 2) { // cream enamel stove-top with a wooden grip over the lid
    const m = 'SX-ENAMEL-C';
    P.push(lathe(fil([[0, 0, 0], [78, 0, 8], [96, 50, 30], [94, 95, 25], [70, 150, 18], [52, 162, 3], [50, 168, 0], [36, 182, 10], [14, 186, 6], [0, 187, 0]], 6), { mat: m, seg: 32, label: 'Kettle body' }));
    P.push(lathe(fil([[0, 0, 0], [9, 0, 2], [11, 8, 3], [7, 18, 4], [10, 24, 3], [0, 27, 0]], 2), { mat: 'SX-WALNUT', at: [0, 0, 185], seg: 16, label: 'Lid knob' }));
    P.push(tube([[72, 0, 70], [104, 0, 96], [126, 0, 132], [140, 0, 150]], [15, 8], { mat: m, label: 'Spout' }));
    P.push(tube([[-58, 0, 158], [-50, 0, 228], [0, 0, 252], [50, 0, 228], [58, 0, 158]], 5, { mat: 'M-BLACK', label: 'Handle' }));
    P.push(tube([[-34, 0, 246], [0, 0, 256], [34, 0, 246]], 11, { mat: 'SX-WALNUT', sub: 6, label: 'Grip' }));
    return P;
  }
  const body = v === 1 ? 'SX-ENAMEL-B' : 'M-STEEL', trim = v === 1 ? 'M-BRASS' : 'P-BLACK';
  P.push(lathe(fil([[0, 0, 0], [96, 0, 4], [98, 16, 4], [0, 16, 0]], 3), { mat: 'P-BLACK', seg: 32, label: 'Base' }));
  const prof = v === 1
    ? [[0, 0, 0], [82, 0, 8], [86, 30, 20], [84, 120, 30], [62, 168, 14], [44, 176, 2], [44, 180, 0], [32, 190, 8], [10, 194, 4], [0, 194, 0]]
    : [[0, 0, 0], [84, 0, 6], [92, 40, 40], [88, 120, 40], [68, 176, 16], [54, 186, 3], [54, 190, 0], [40, 202, 10], [14, 208, 5], [0, 208, 0]];
  P.push(lathe(fil(prof, 6), { mat: body, at: [0, 0, 16], seg: 32, label: 'Kettle body' }));
  P.push(lathe(fil([[0, 0, 0], [12, 0, 2], [14, 6, 3], [9, 18, 3], [13, 24, 3], [0, 28, 0]], 2), { mat: trim, at: [0, 0, v === 1 ? 208 : 222], seg: 16, label: 'Lid knob' }));
  if (v === 1) P.push(tube([[70, 0, 40], [104, 0, 46], [124, 0, 96], [136, 0, 160], [150, 0, 186], [172, 0, 184]], [7, 4], { mat: body, sub: 5, label: 'Gooseneck spout' }));
  else P.push(tube([[70, 0, 120], [96, 0, 150], [112, 0, 176], [120, 0, 188]], [16, 9], { mat: body, label: 'Spout' }));
  P.push(tube([[-78, 0, 50], [-120, 0, 70], [-126, 0, 150], [-100, 0, 190], [-60, 0, 196]], 11, { mat: v === 1 ? 'SX-WALNUT' : 'P-BLACK', label: 'Handle' }));
  return P;
}

function coffee(v) {
  const body = v === 1 ? 'SX-ENAMEL-C' : v === 2 ? 'M-BLACK' : 'M-STEEL', P = [];
  P.push(rbox([250, 310, 330], 14, { mat: body, label: 'Espresso machine' }));
  P.push(rbox([236, 120, 30], 6, { mat: 'M-STEEL', at: [7, 4, 0], label: 'Drip tray' }));
  P.push(rbox([200, 90, 3], 1, { mat: 'M-CHROME', at: [25, 18, 30], m: 1, label: 'Tray grid' }));
  P.push(rbox([230, 260, 10], 3, { mat: 'M-CHROME', at: [10, 30, 330], m: 1, label: 'Cup warmer' }));
  P.push(lathe(fil([[0, 0, 0], [34, 0, 4], [34, 26, 4], [0, 26, 0]], 3), { mat: 'M-CHROME', at: [125, -18, 210], seg: 24, label: 'Group head' }));
  P.push(lathe(fil([[0, 0, 0], [30, 0, 3], [32, 22, 3], [0, 22, 0]], 2), { mat: 'M-CHROME', at: [125, -18, 186], seg: 24, label: 'Portafilter' }));
  P.push(tube([[125, -40, 196], [125, -120, 192], [125, -150, 186]], [9, 11], { mat: v === 1 ? 'SX-WALNUT' : 'P-BLACK', label: 'Portafilter handle' }));
  P.push(tube([[218, -4, 250], [222, -40, 230], [224, -50, 140], [222, -46, 110]], 4, { mat: 'M-CHROME', label: 'Steam wand' }));
  P.push(lathe(fil([[0, 0, 0], [28, 0, 3], [28, 10, 3], [0, 10, 0]], 2), { mat: 'M-CHROME', at: [125, 0, 280], rot: [90, 0, 0], seg: 24, label: 'Gauge' }));
  P.push(lathe([[0, 0], [22, 0], [22, 1], [0, 1]], { mat: 'SX-PORC', at: [125, -10.2, 280], rot: [90, 0, 0], seg: 24, label: 'Gauge dial' }));
  for (const x of [60, 190]) P.push(lathe(fil([[0, 0, 0], [12, 0, 2], [12, 16, 2], [0, 16, 0]], 2), { mat: 'M-CHROME', at: [x, 0, 260], rot: [90, 0, 0], seg: 12, label: 'Knob' }));
  // two espresso cups upside down on the warmer
  for (const x of [70, 150]) P.push(lathe(vessel([[22, 0, 3], [30, 12], [34, 44]], 3, 4), { mat: 'SX-PORC', at: [x, 140, 384], rot: [180, 0, 0], seg: 14, label: 'Espresso cup' }));
  return P;
}

function toaster(v) {
  const m = v === 1 ? 'SX-ENAMEL-C' : v === 2 ? 'SX-ENAMEL-S' : 'M-STEEL', P = [];
  P.push(rbox([290, 170, 195], 34, { mat: m, at: [0, 0, 8], label: 'Toaster' }));
  for (const y of [42, 98]) P.push(rbox([210, 30, 4], 3, { mat: 'P-BLACK', at: [40, y, 201], m: 1, label: 'Slot' }));
  P.push(rbox([18, 30, 14], 4, { mat: 'M-CHROME', at: [-8, 70, 150], m: 1, label: 'Lever' }));
  P.push(lathe(fil([[0, 0, 0], [14, 0, 2], [13, 10, 3], [0, 10, 0]], 2), { mat: 'M-CHROME', at: [290, 85, 70], rot: [0, 90, 0], seg: 16, label: 'Dial' }));
  for (const [x, y] of [[30, 20], [260, 20], [30, 150], [260, 150]]) P.push(lathe(fil([[0, 0, 0], [10, 0, 2], [10, 8, 0], [0, 8, 0]], 2), { mat: 'SX-RUBBER', at: [x, y, 0], seg: 12, label: 'Foot' }));
  return P;
}

function boards(v) {
  // chopping boards leaning against the splashback (the back of the item is y = depth)
  const P = [], lean = -12;
  const paddle = (x, w, h, mat, t, y0) => {
    P.push(rbox([w, t, h], 5, { mat, at: [x, y0, 0], rot: [lean, 0, 0], label: 'Chopping board' }));
    P.push(rbox([w * 0.3, t, 120], 5, { mat, at: [x + w * 0.35, y0 + Math.sin(-lean * DEG) * h, h * Math.cos(lean * DEG) - 6], rot: [lean, 0, 0], label: 'Board handle' }));
    P.push(tube([[x + w / 2 - 16, y0 + Math.sin(-lean * DEG) * (h + 92), (h + 92) * Math.cos(lean * DEG) - 6], [x + w / 2, y0 + Math.sin(-lean * DEG) * (h + 112) - 4, (h + 116) * Math.cos(lean * DEG)], [x + w / 2 + 16, y0 + Math.sin(-lean * DEG) * (h + 92), (h + 92) * Math.cos(lean * DEG) - 6]], 3, { mat: 'D-LEATHER', label: 'Leather loop' }));
  };
  if (v === 1) { paddle(0, 300, 380, 'SX-OAK', 22, 0); paddle(60, 260, 300, 'SX-WALNUT', 20, -22); }
  else {
    paddle(0, 320, 400, 'SX-OAK', 24, 0);
    P.push(lathe(fil([[0, 0, 0], [150, 0, 5], [150, 22, 5], [0, 22, 0]], 5), { mat: 'SX-OLIVE', at: [250, -20, 152], rot: [90 + lean, 0, 0], seg: 40, label: 'Round board' }));
  }
  return P;
}

function knifeBlock(v) {
  const m = v === 1 ? 'SX-WALNUT' : 'SX-BEECH', P = [];
  P.push(rbox([110, 150, 230], 10, { mat: m, at: [0, 30, 0], rot: [-18, 0, 0], label: 'Knife block' }));
  P.push(rbox([110, 170, 20], 6, { mat: m, at: [0, 0, 0], label: 'Block foot' }));
  const tip = (z, y) => [y - Math.sin(18 * DEG) * z, z * Math.cos(18 * DEG)];
  [[22, 0, 105], [45, 1, 95], [68, 0, 110], [88, 2, 80], [32, 2, 70]].forEach(([x, row, len], k) => {
    const [y, z] = tip(232, 70 + row * 30);
    P.push(tube([[x, y + 4, z - 6], [x, y - Math.sin(18 * DEG) * len, z + Math.cos(18 * DEG) * len]], [7.5, 8.5], { mat: k % 2 ? 'SX-WALNUT' : 'M-BLACK', sides: 8, sub: 1, label: 'Knife handle' }));
    P.push(tube([[x, y + 2, z - 4], [x, y, z + 2]], 9, { mat: 'M-STEEL', sides: 8, sub: 1, label: 'Bolster' }));
  });
  return P;
}

function crock(v) {
  const m = ['SX-STONE-W', 'SX-STONE-S', 'SX-STONE-B'][v % 3], P = [];
  P.push(lathe(vessel([[52, 0, 6], [60, 20, 20], [58, 150, 12], [62, 165, 0]], 6, 8), { mat: m, at: [0, 0, 0], seg: 32, label: 'Utensil jar' }));
  // wooden spoon
  P.push(tube([[-14, 6, 20], [-26, 10, 200], [-34, 12, 262]], [6, 5], { mat: 'SX-OLIVE', sides: 8, label: 'Wooden spoon' }));
  P.push(lathe(fil([[0, 0, 0], [22, 0, 6], [24, 18, 10], [12, 42, 8], [0, 48, 0]], 4), { mat: 'SX-OLIVE', at: [-35, 12, 258], s: [1, 0.35, 1], rot: [0, -6, 0], seg: 16, label: 'Spoon bowl' }));
  // spatula
  P.push(tube([[12, -8, 20], [22, -16, 220]], 6, { mat: 'SX-WALNUT', sides: 8, sub: 1, label: 'Spatula handle' }));
  P.push(rbox([56, 5, 84], 2, { mat: 'SX-WALNUT', at: [-4, -18, 212], rot: [0, -3, 0], m: 1, label: 'Spatula blade' }));
  // whisk
  P.push(tube([[24, 18, 20], [34, 26, 150]], 10, { mat: 'M-STEEL', sides: 10, sub: 1, label: 'Whisk handle' }));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * PI, c = Math.cos(a) * 26, s = Math.sin(a) * 26;
    P.push(tube([[34 + c * 0.2, 26 + s * 0.2, 148], [34 + c, 26 + s, 200], [34 + c * 0.6, 26 + s * 0.6, 238], [34, 26, 246], [34 - c * 0.6, 26 - s * 0.6, 238], [34 - c, 26 - s, 200], [34 - c * 0.2, 26 - s * 0.2, 148]], 1.1, { mat: 'M-STEEL', sides: 5, sub: 3, label: 'Whisk wire' }));
  }
  return P;
}

const BOOKS = ['SX-BOOK-1', 'SX-BOOK-2', 'SX-BOOK-3', 'SX-BOOK-4', 'SX-BOOK-5', 'SX-BOOK-6', 'SX-BOOK-7'];
function book(P, w, d, h, mat, at, r, label = 'Book') {
  P.push(rbox([w, d, h], 1.6, { mat, at, r, m: 1, label }));
  // page block: inset on the three open sides, flush with the spine side (x = 0)
  P.push(rbox([w - 4, d - 6, h - 6], 0.6, { mat: 'SX-PAPER', at: [at[0] + 4, at[1] + 3, at[2] + 3], r, m: 1, label: 'Pages' }));
}
function books(v) {
  const P = [], R = rng(31 + v * 7);
  if (v === 1) { // upright row with a bookend (shelves)
    let x = 0;
    for (let k = 0; k < 6; k++) {
      const w = 22 + Math.round(R() * 18), h = 200 + Math.round(R() * 70), d = 150 + Math.round(R() * 40);
      const m = BOOKS[(k * 3 + 1) % BOOKS.length];
      P.push(rbox([w, d, h], 1.6, { mat: m, at: [x, 0, 0], m: 1, label: 'Book' }));
      P.push(rbox([w - 6, d - 4, h - 6], 0.6, { mat: 'SX-PAPER', at: [x + 3, 4, 3], m: 1, label: 'Pages' }));
      x += w + 1;
    }
    P.push(rbox([12, 120, 140], 3, { mat: 'M-BRASS', at: [x + 2, 20, 0], label: 'Bookend' }));
    P.push(rbox([60, 120, 6], 2, { mat: 'M-BRASS', at: [x - 50, 20, 0], m: 1, label: 'Bookend' }));
    return P;
  }
  let z = 0;
  const n = v === 2 ? 2 : 3;
  for (let k = 0; k < n; k++) {
    const w = 250 - k * 22 - Math.round(R() * 10), d = 200 - k * 12, h = 24 + Math.round(R() * 14), m = BOOKS[(k * 2 + v) % BOOKS.length];
    // spines face the room (front): the page block opens towards the back
    P.push(rbox([w, d, h], 1.6, { mat: m, at: [0, 0, z], rot: [0, 0, (R() - 0.5) * 8], m: 1, label: 'Cookbook' }));
    P.push(rbox([w - 6, d - 4, h - 6], 0.6, { mat: 'SX-PAPER', at: [3, 4, z + 3], rot: [0, 0, (R() - 0.5) * 8], m: 1, label: 'Pages' }));
    z += h;
  }
  return P;
}

function cookStand(v) {
  const P = [], wood = v === 1 ? 'SX-WALNUT' : 'SX-OAK', tilt = -20;
  P.push(rbox([340, 14, 250], 3, { mat: wood, at: [0, 70, 30], rot: [tilt, 0, 0], label: 'Book stand' }));
  P.push(rbox([340, 40, 14], 3, { mat: wood, at: [0, 20, 20], label: 'Stand lip' }));
  P.push(rbox([340, 26, 14], 3, { mat: wood, at: [0, 20, 30], label: 'Stand ledge' }));
  P.push(rbox([30, 160, 14], 3, { mat: wood, at: [30, 50, 0], label: 'Stand foot' }));
  P.push(rbox([30, 160, 14], 3, { mat: wood, at: [280, 50, 0], label: 'Stand foot' }));
  P.push(rbox([18, 14, 200], 3, { mat: wood, at: [161, 150, 0], rot: [-28, 0, 0], label: 'Stand leg' }));
  // open cookbook: cover + two curved page blocks (gull-wing)
  const c = Math.cos(tilt * DEG), s = Math.sin(tilt * DEG);
  const bookAt = [10, 62 - 1, 46];
  P.push(rbox([320, 4, 236], 1, { mat: BOOKS[v % BOOKS.length], at: bookAt, rot: [tilt, 0, 0], m: 1, label: 'Cover' }));
  const path = (dir) => [[0, 0], [dir * 40, -8], [dir * 100, -12], [dir * 150, -9], [dir * 156, -4]];
  for (const dir of [-1, 1]) P.push(sheet({ path: path(dir).map(([x, y]) => [x, y]), width: 226, th: 10, nv: 2, axis: 'y', sub: 2 }, { mat: 'SX-PAPER', at: [bookAt[0] + 160, bookAt[1] + 2 * s - 0, bookAt[2] + 5 + 2 * c], rot: [90 + tilt, 0, 0], label: 'Pages' }));
  return P;
}

function bottle(v) {
  // 0 olive oil (tall, cork), 1 vinegar (round, glass stopper), 2 red wine (dark green, capsule, label), 3 white wine (amber)
  const P = [];
  if (v === 0) {
    const outer = [[29, 0, 3], [30, 4, 4], [30, 200, 30], [12, 238, 10], [11, 262, 2], [12, 266]];
    P.push(lathe(vessel(outer, 2.4, 5), { mat: 'G-CLEAR', seg: 24, crease: 50, label: 'Oil bottle' }));
    P.push(lathe(fil([[0, 5.5], [27.3, 5.5, 3], [27.3, 160, 0], [0, 160]], 2), { mat: 'SX-OIL', seg: 24, label: 'Olive oil' }));
    P.push(lathe(fil([[0, 0, 0], [9, 0, 1], [9.4, 20, 1], [12, 22, 2], [12, 34, 3], [0, 34, 0]], 2), { mat: 'SX-CORK', at: [0, 0, 248], seg: 16, label: 'Cork' }));
  } else if (v === 1) {
    const outer = [[30, 0, 4], [36, 10, 14], [40, 60, 24], [28, 130, 20], [10, 160, 6], [10, 176, 2], [11.5, 178]];
    P.push(lathe(vessel(outer, 2.4, 5), { mat: 'G-CLEAR', seg: 24, crease: 50, label: 'Vinegar bottle' }));
    P.push(lathe(fil([[0, 5.5], [33.3, 10, 6], [37.3, 60, 0], [33, 90, 0], [0, 90]], 3), { mat: 'SX-VINEGAR', seg: 24, label: 'Vinegar' }));
    P.push(lathe(fil([[0, 0, 0], [7.4, 0, 0], [7.4, 18, 1], [16, 26, 6], [10, 42, 6], [0, 44, 0]], 2), { mat: 'G-CLEAR', at: [0, 0, 160], seg: 16, label: 'Stopper' }));
  } else {
    const glass = v === 2 ? 'SX-GLASS-G' : 'SX-GLASS-A';
    const outer = [[36, 0, 4], [37, 6, 4], [37, 210, 40], [14, 262, 8], [13.5, 300, 2], [15, 304]];
    P.push(lathe(vessel(outer, 3, 8), { mat: glass, seg: 24, crease: 50, label: 'Wine bottle' }));
    P.push(lathe(fil([[0, 8.5], [33.6, 8.5, 3], [33.6, 220, 30], [18, 240, 0], [0, 240]], 4), { mat: v === 2 ? 'SX-WINE' : 'SX-OIL', seg: 24, label: 'Wine' }));
    P.push(lathe([[15.5, 0], [15.5, 44], [14, 46], [0, 46]], { mat: v === 2 ? 'SX-BOOK-7' : 'SX-BOOK-5', at: [0, 0, 262], seg: 24, label: 'Capsule' }));
    P.push(lathe([[37.6, 0], [37.6, 90]], { mat: 'SX-PAPER', at: [0, 0, 70], seg: 24, arc: 150, label: 'Label' }));
  }
  return P.map((p) => (p.mat === 'SX-PAPER' ? { ...p, rot: [0, 0, -75] } : p));
}

function mill(v) {
  const m = ['SX-OAK', 'SX-WALNUT', 'M-BLACK'][v % 3], P = [];
  P.push(lathe(fil([[0, 0, 0], [28, 0, 4], [30, 30, 30], [21, 90, 30], [25, 140, 14], [26, 150, 2], [0, 150, 0]], 4), { mat: m, seg: 28, label: 'Mill' }));
  P.push(lathe(fil([[0, 0, 0], [26, 0, 3], [25, 12, 6], [16, 26, 6], [0, 30, 0]], 3), { mat: m, at: [0, 0, 151], seg: 28, label: 'Mill top' }));
  P.push(lathe(fil([[0, 0, 0], [5, 0, 1], [5, 6, 1], [0, 6, 0]], 1), { mat: 'M-CHROME', at: [0, 0, 181], seg: 12, label: 'Finial' }));
  return P;
}

function pot(P, R, H, mat, z = 0) {
  P.push(lathe(vessel([[R * 0.72, 0, 4], [R * 0.94, H * 0.78, 2], [R, H * 0.8, 2], [R, H, 0]], 6, 8), { mat, at: [0, 0, z], seg: 28, label: 'Pot' }));
  P.push(lathe([[R - 6, H - 14], [0, H - 12]], { mat: 'SX-SOIL', at: [0, 0, z], seg: 28, label: 'Soil' }));
}
function herb(v) {
  const P = [], R = rng(17 + v * 5);
  if (v === 2) { // rosemary in a stoneware pot
    pot(P, 62, 110, 'SX-STONE-G');
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * 2 * PI + R(), rr = 12 + R() * 22, h = 130 + R() * 90, lean = 0.2 + R() * 0.25;
      const base = [Math.cos(a) * rr, Math.sin(a) * rr, 96], tip = [base[0] + Math.cos(a) * h * lean, base[1] + Math.sin(a) * h * lean, 96 + h];
      P.push(tube([base, [(base[0] + tip[0]) / 2, (base[1] + tip[1]) / 2, 96 + h * 0.55], tip], [2.2, 1.2], { mat: 'SX-BRANCH', sides: 5, sub: 2, label: 'Rosemary sprig' }));
      for (let n = 0; n < 12; n++) {
        const t = 0.25 + (n / 12) * 0.72, q = [base[0] + (tip[0] - base[0]) * t, base[1] + (tip[1] - base[1]) * t, base[2] + (tip[2] - base[2]) * t];
        P.push(leaf({ L: 22, W: 3, droop: 0.05, fold: 0, nt: 2, ns: 1, shape: 'needle' }, { mat: 'SX-ROSEMARY', at: q, rot: [0, -35 - R() * 25, (a / DEG) + (n % 2 ? 80 : -80) + R() * 30], label: 'Needle' }));
      }
    }
    return P;
  }
  // basil (v 0) in terracotta, v 1 in sage stoneware
  pot(P, 66, 120, v === 1 ? 'SX-STONE-S' : 'SX-TERRA');
  if (v === 0) P.push(lathe(fil([[0, 0, 0], [84, 0, 3], [86, 16, 3], [80, 16, 0], [0, 10, 0]], 2), { mat: 'SX-TERRA', at: [0, 0, -16], seg: 28, label: 'Saucer' }));
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * 2 * PI + R() * 0.6, rr = 8 + R() * 26, h = 90 + R() * 70;
    const base = [Math.cos(a) * rr, Math.sin(a) * rr, 104], tip = [base[0] + Math.cos(a) * 30, base[1] + Math.sin(a) * 30, 104 + h];
    P.push(tube([base, [(base[0] * 2 + tip[0]) / 3, (base[1] * 2 + tip[1]) / 3, 104 + h * 0.5], tip], 2.6, { mat: 'SX-STEM', sides: 5, sub: 2, label: 'Basil stem' }));
    for (let n = 0; n < 4; n++) {
      const t = 0.45 + n * 0.17, q = [base[0] + (tip[0] - base[0]) * t, base[1] + (tip[1] - base[1]) * t, base[2] + (tip[2] - base[2]) * t], sz = 1.15 - n * 0.18;
      P.push(leaf({ L: 58, W: 34, droop: 0.28, fold: 0.6, nt: 5, ns: 2, shape: 'round' }, { mat: 'SX-LEAF-L', at: q, s: [sz, sz, sz], rot: [0, -18 - R() * 14, (a / DEG) + (n % 2 ? 90 : -90) + (R() - 0.5) * 50], label: 'Basil leaf' }));
    }
  }
  return P;
}

function lemonProf(L = 84, R = 30) {
  const pts = [[0, -L / 2 - 6], [3.5, -L / 2 - 4]];
  for (let k = 1; k < 8; k++) { const a = (k / 8) * PI; pts.push([R * Math.pow(Math.sin(a), 0.85), -(L / 2) * Math.cos(a)]); }
  pts.push([3.5, L / 2 + 4], [0, L / 2 + 6]);
  return pts;
}
const appleProf = () => fil([[0, 7, 0], [14, 0, 6], [40, 30, 22], [30, 64, 12], [8, 67, 3], [0, 61, 0]], 6);
function fruitPiece(P, kind, at, rot, sc = 1) {
  if (kind === 'lemon') P.push(lathe(lemonProf(), { mat: 'SX-LEMON', at, rot: [rot[0], 90, rot[2]], s: [sc, sc, sc], seg: 14, crease: 70, label: 'Lemon' }));
  else if (kind === 'orange') P.push(lathe(ellipse(37, 70, 10), { mat: 'SX-ORANGE', at: [at[0], at[1], at[2] - 35 * sc], rot: rot, s: [sc, sc, sc], seg: 16, label: 'Orange' }));
  else {
    const base = [at[0], at[1], at[2] - 36 * sc];
    P.push(lathe(appleProf(), { mat: kind === 'green' ? 'SX-APPLE-G' : 'SX-APPLE-R', at: base, rot, s: [sc, sc, sc], seg: 14, label: 'Apple' }));
    P.push(tube([[0, 0, 58], [2, 1, 72], [5, 2, 79]], 1.6, { mat: 'SX-BRANCH', sides: 5, sub: 2, at: base, rot, s: [sc, sc, sc], label: 'Stem' }));
  }
}
function fruitBowl(v) {
  // 0 lemons in a cream bowl, 1 apples (red + green) in a grey bowl, 2 oranges in a sage bowl, 3 three loose lemons
  const P = [];
  if (v === 3) {
    fruitPiece(P, 'lemon', [0, 0, 30], [0, 0, 20]);
    fruitPiece(P, 'lemon', [70, 30, 30], [0, 0, -50]);
    fruitPiece(P, 'lemon', [30, 75, 29], [0, 0, 80], 0.96);
    P.push(leaf({ L: 70, W: 28, droop: 0.1, fold: 0.4, shape: 'lance' }, { mat: 'SX-LEAF', at: [10, 22, 58], rot: [0, 4, 30], label: 'Lemon leaf' }));
    return P;
  }
  const bowl = ['SX-STONE-W', 'SX-STONE-G', 'SX-STONE-S'][v];
  P.push(lathe(vessel([[60, 0, 6], [62, 8, 4], [118, 52, 30], [150, 82, 0]], 7, 10), { mat: bowl, seg: 32, label: 'Fruit bowl' }));
  const kind = ['lemon', 'apple', 'orange'][v], spots = [[0, 0, 52], [-58, -20, 60], [50, -34, 60], [-20, 58, 62], [46, 44, 64]];
  spots.forEach(([x, y, z], k) => fruitPiece(P, v === 1 && k % 2 ? 'green' : kind, [x, y, z + 6], [(k * 37) % 30 - 15, 0, k * 63], 1 - (k % 3) * 0.04));
  if (v === 0) P.push(leaf({ L: 80, W: 32, droop: 0.15, fold: 0.4 }, { mat: 'SX-LEAF', at: [-10, -6, 138], rot: [0, 8, 140], label: 'Lemon leaf' }));
  return P;
}

function bread(v) {
  const P = [];
  if (v === 1) { // baguettes on a long oak board with a knife
    P.push(rbox([520, 200, 22], 6, { mat: 'SX-OAK', label: 'Bread board' }));
    for (const [y, a] of [[64, 2], [136, -3]]) {
      P.push(lathe(fil([[0, 0, 0], [16, 4, 8], [28, 30, 30], [30, 200, 0], [28, 370, 30], [16, 396, 8], [0, 400, 0]], 8), { mat: 'SX-BREAD', at: [60, y, 46.5], rot: [0, 90, a], s: [0.85, 1.05, 1], seg: 16, label: 'Baguette' }));
      for (let k = 0; k < 5; k++) P.push(leaf({ L: 58, W: 11, droop: 0, fold: -0.4, nt: 3, ns: 1, shape: 'lance' }, { mat: 'SX-BREAD-D', at: [96 + k * 66, y + 6 + k * a * 1.2, 72.6], rot: [0, 2, 24 + a], label: 'Score' }));
    }
    P.push(rbox([200, 2, 26], 1, { mat: 'M-STEEL', at: [280, 22, 22], rot: [0, 0, -8], m: 1, label: 'Bread knife' }));
    P.push(tube([[300, 10, 35], [420, -5, 35]], 10, { mat: 'SX-WALNUT', sides: 8, sub: 1, label: 'Knife handle' }));
    return P;
  }
  P.push(lathe(fil([[0, 0, 0], [170, 0, 6], [170, 24, 6], [0, 24, 0]], 6), { mat: 'SX-WALNUT', seg: 40, label: 'Round board' }));
  P.push(tube([[160, 0, 12], [196, 0, 12], [230, 0, 12]], 11, { mat: 'SX-WALNUT', sides: 8, sub: 1, label: 'Board handle' }));
  const loaf = fil([[0, 0, 0], [86, 0, 20], [108, 30, 40], [104, 66, 40], [62, 108, 30], [0, 118, 0]], 14);
  P.push(lathe(loaf, { mat: 'SX-BREAD', at: [-14, 0, 24], seg: 32, label: 'Sourdough loaf' }));
  P.push(lathe(loaf.filter((q) => q[1] >= 84).map(([r, z]) => [r * 1.012, z + 0.7]), { mat: 'SX-FLOUR', at: [-14, 0, 24], seg: 32, label: 'Flour dusting' }));
  const hAt = (r) => { for (let k = loaf.length - 1; k > 0; k--) { const [r0, z0] = loaf[k], [r1_, z1] = loaf[k - 1]; if (r >= r0 && r <= r1_) return z0 + ((r - r0) / ((r1_ - r0) || 1)) * (z1 - z0); } return 0; };
  const score = [-58, -40, -20, 0, 20, 40, 58].map((x) => [x, hAt(Math.abs(x)) + 1.2]);
  for (const a of [0, 90]) P.push(sheet({ path: score, width: 12, th: 3, nv: 1, axis: 'y', sub: 2 }, { mat: 'SX-BREAD-D', at: [-14, -6, 24], rot: [0, 0, a], label: 'Scoring' }));
  return P;
}

function towel(v) {
  // origin: the oven handle axis; the towel hangs over it (front flap long, back flap short), x 0..W
  const W = 300, r = 12;
  const path = [[r + 1, -250], [r + 1, -120], [r, -20], [r * 0.7, r * 0.7], [0, r + 1], [-r * 0.7, r * 0.7], [-r - 2, -20], [-r - 6, -150], [-r - 8, -330], [-r - 5, -430]];
  return [sheet({ path, width: W, th: 3.5, nv: 10, axis: 'x', wave: 6, waveLen: 110, hangFrom: -30, sub: 3 }, { mat: ['SX-LINEN', 'SX-LINEN-W', 'SX-LINEN-S'][v % 3], tex: `sxstripe:${v % 3}`, label: 'Tea towel' })];
}

function jars(v) {
  const m = ['SX-STONE-W', 'SX-STONE-T', 'SX-STONE-B'][v % 3], P = [];
  [[0, 0, 62, 210], [128, 6, 54, 160], [236, 14, 46, 118]].forEach(([x, y, R, H]) => {
    P.push(lathe(fil([[0, 0, 0], [R - 4, 0, 0], [R, 6, 4], [R, H, 0], [0, H, 0]], 3), { mat: m, at: [x + R, y + R, 0], seg: 22, label: 'Storage jar' }));
    P.push(lathe(fil([[0, 0, 0], [R + 1, 0, 2], [R + 1, 16, 3], [13, 18, 0], [13, 26, 3], [0, 31, 0]], 2), { mat: v === 2 ? 'SX-WALNUT' : 'SX-OAK', at: [x + R, y + R, H - 2], seg: 22, label: 'Wooden lid' }));
  });
  return P;
}

const PLATE = fil([[0, 0, 0], [72, 0, 2], [106, 13, 10], [134, 19, 2], [134, 22, 1.5], [106, 17, 10], [0, 7, 0]], 3, 1);
function plates(v) {
  const m = ['SX-STONE-W', 'SX-STONE-G', 'SX-PORC'][v % 3], P = [];
  for (let k = 0; k < 3; k++) P.push(lathe(PLATE, { mat: m, at: [0, 0, k * 15.5], seg: 26, crease: 60, label: 'Plate' }));
  const bowl = vessel([[40, 0, 4], [74, 40, 26], [82, 62, 0]], 4.5, 6);
  for (let k = 0; k < 2; k++) P.push(lathe(bowl, { mat: k ? 'SX-STONE-S' : m, at: [8 - k * 6, -6 + k * 4, 52 + k * 33], seg: 24, label: 'Bowl' }));
  return P;
}

function glasses(v) {
  const P = [];
  if (v === 1) { // two wine glasses
    const prof = fil([[0, 0, 0], [36, 0, 1], [36, 2.5, 0], [4, 6, 4], [3.2, 80, 6], [40, 128, 40], [37, 196, 0.6], [35.6, 196, 0.6], [38.6, 128, 40], [0, 96, 0]], 2);
    for (const [x, y] of [[0, 0], [90, 26]]) P.push(lathe(prof, { mat: 'G-CLEAR', at: [x, y, 0], seg: 24, crease: 60, label: 'Wine glass' }));
    return P;
  }
  const prof = vessel([[30, 0, 3], [31, 4, 2], [38, 100, 0]], 2, 9, 1);
  [[0, 0, 1], [86, 10, 1], [40, 70, 0.9]].forEach(([x, y, s]) => P.push(lathe(prof, { mat: 'G-CLEAR', at: [x, y, 0], s: [s, s, s], seg: 24, crease: 60, label: 'Tumbler' })));
  return P;
}

function candles(v) {
  const P = [];
  if (v === 1) { // three tapers in brass holders
    [[0, 0, 300], [70, 24, 260], [140, 0, 220]].forEach(([x, y, h]) => {
      P.push(lathe(fil([[0, 0, 0], [34, 0, 3], [34, 6, 3], [12, 12, 6], [9, 40, 6], [14, 50, 2], [11, 58, 0], [0, 58, 0]], 3), { mat: 'M-BRASS', at: [x, y, 0], seg: 24, label: 'Candle holder' }));
      P.push(lathe(fil([[0, 0, 0], [10.5, 0, 0], [10, h - 30, 20], [3, h, 0], [0, h, 0]], 3), { mat: 'SX-WAX', at: [x, y, 52], seg: 16, label: 'Taper candle' }));
      P.push(tube([[x, y, 52 + h - 2], [x + 0.6, y, 52 + h + 9]], 0.8, { mat: 'SX-WICK', sides: 4, sub: 1, label: 'Wick' }));
    });
    return P;
  }
  P.push(lathe(fil([[0, 0, 0], [150, 0, 2], [150, 12, 3], [142, 12, 0], [0, 8, 0]], 2), { mat: v === 2 ? 'SX-OAK' : 'SX-STONE-T', seg: 40, label: 'Tray' }));
  [[-54, -20, 46, 150], [44, -30, 40, 110], [0, 52, 36, 80]].forEach(([x, y, R, h]) => {
    P.push(lathe(fil([[0, 0, 0], [R, 0, 2], [R, h, 4], [R - 5, h - 1, 0], [6, h - 6, 4], [0, h - 7, 0]], 3), { mat: 'SX-WAX', at: [x, y, 8], seg: 24, label: 'Pillar candle' }));
    P.push(tube([[x, y, 8 + h - 7], [x + 0.5, y, 8 + h + 5]], 1, { mat: 'SX-WICK', sides: 4, sub: 1, label: 'Wick' }));
  });
  return P;
}

function smallPlant(v) {
  const P = [], R = rng(91 + v);
  if (v === 1) { // snake plant
    pot(P, 68, 130, 'SX-STONE-W');
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * 2 * PI + R(), h = 240 + R() * 180;
      P.push(leaf({ L: h, W: 46 + R() * 18, droop: -0.02, fold: 0.5, nt: 6, ns: 2, shape: 'lance', twist: (R() - 0.5) * 50 }, { mat: k % 3 ? 'SX-LEAF-D' : 'SX-LEAF', at: [Math.cos(a) * 18, Math.sin(a) * 18, 112], rot: [0, -82 + R() * 12, a / DEG], label: 'Sword leaf' }));
    }
    return P;
  }
  // trailing pothos in a stoneware pot
  pot(P, 60, 110, ['SX-STONE-T', 'SX-STONE-B'][v === 2 ? 1 : 0]);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * 2 * PI + R() * 0.5, out = 60 + R() * 30, drop = k % 2 ? 140 + R() * 120 : -30 - R() * 40;
    const pts = [[Math.cos(a) * 15, Math.sin(a) * 15, 100], [Math.cos(a) * out, Math.sin(a) * out, 125], [Math.cos(a) * (out + 25), Math.sin(a) * (out + 25), 110 - drop * 0.4], [Math.cos(a) * (out + 35), Math.sin(a) * (out + 35), 100 - drop]];
    P.push(tube(pts, 1.8, { mat: 'SX-STEM', sides: 5, sub: 3, label: 'Vine' }));
    for (let n = 0; n < 4; n++) {
      const t = (n + 0.6) / 4, seg = Math.min(2, Math.floor(t * 3)), f = t * 3 - seg, q = [0, 1, 2].map((i) => pts[seg][i] + (pts[seg + 1][i] - pts[seg][i]) * f), sz = 0.8 + R() * 0.4;
      P.push(leaf({ L: 64, W: 46, droop: 0.2, fold: 0.35, nt: 5, ns: 2, shape: 'heart' }, { mat: n % 2 ? 'SX-LEAF' : 'SX-LEAF-D', at: q, s: [sz, sz, sz], rot: [0, -10 + R() * 40, a / DEG + (R() - 0.5) * 90], label: 'Pothos leaf' }));
    }
  }
  return P;
}

function floorPlant(v) {
  const P = [], R = rng(7 + v * 13);
  if (v === 1) { // olive tree in a stone pot
    P.push(lathe(vessel([[150, 0, 8], [180, 40, 20], [200, 380, 12], [205, 400, 0]], 12, 30), { mat: 'SX-STONE-G', seg: 28, label: 'Planter' }));
    P.push(lathe([[192, 380], [0, 382]], { mat: 'SX-SOIL', seg: 32, label: 'Soil' }));
    P.push(tube([[0, 0, 360], [20, 10, 700], [-10, 0, 1000], [10, 4, 1200]], [26, 14], { mat: 'SX-BRANCH', sides: 9, sub: 3, label: 'Trunk' }));
    for (let b = 0; b < 7; b++) {
      const a = (b / 7) * 2 * PI + R(), z0 = 950 + R() * 300, L = 220 + R() * 180, tip = [Math.cos(a) * L, Math.sin(a) * L, z0 + 120 + R() * 200];
      P.push(tube([[0, 0, z0], [tip[0] * 0.5, tip[1] * 0.5, z0 + 80], tip], [7, 2.5], { mat: 'SX-BRANCH', sides: 5, sub: 2, label: 'Branch' }));
      for (let n = 0; n < 18; n++) {
        const t = 0.25 + R() * 0.75, q = [tip[0] * t + (R() - 0.5) * 60, tip[1] * t + (R() - 0.5) * 60, z0 + (tip[2] - z0) * t + (R() - 0.5) * 70];
        P.push(leaf({ L: 64, W: 11, droop: 0.12, fold: 0.2, nt: 3, ns: 1, shape: 'lance' }, { mat: n % 3 ? 'SX-LEAF-O' : 'SX-LEAF', at: q, rot: [R() * 60 - 30, R() * 70 - 50, R() * 360], label: 'Olive leaf' }));
      }
    }
    return P;
  }
  // fiddle-leaf fig (0) or monstera (2) in a rattan basket
  P.push(lathe(vessel([[150, 0, 10], [190, 60, 30], [205, 340, 6], [210, 360, 0]], 10, 24), { mat: 'SX-RATTAN', seg: 28, label: 'Basket' }));
  P.push(lathe([[200, 340], [0, 342]], { mat: 'SX-SOIL', seg: 32, label: 'Soil' }));
  if (v === 2) {
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * 2 * PI + R() * 0.4, L = 450 + R() * 450, out = 0.35 + R() * 0.35;
      const tip = [Math.cos(a) * L * out, Math.sin(a) * L * out, 330 + L * (0.75 + R() * 0.2)];
      P.push(tube([[Math.cos(a) * 20, Math.sin(a) * 20, 330], [tip[0] * 0.4, tip[1] * 0.4, 330 + (tip[2] - 330) * 0.7], tip], [6, 4], { mat: 'SX-STEM', sides: 6, sub: 3, label: 'Petiole' }));
      const s = 0.8 + R() * 0.5;
      P.push(leaf({ L: 300, W: 250, droop: 0.32, fold: 0.18, nt: 7, ns: 3, shape: 'heart', twist: 10 }, { mat: k % 2 ? 'SX-LEAF-D' : 'SX-LEAF', at: tip, s: [s, s, s], rot: [(R() - 0.5) * 30, -25 - R() * 25, a / DEG], label: 'Monstera leaf' }));
    }
    return P;
  }
  P.push(tube([[0, 0, 330], [15, 8, 800], [-8, 2, 1250], [4, -6, 1550]], [18, 10], { mat: 'SX-BRANCH', sides: 8, sub: 3, label: 'Trunk' }));
  for (let k = 0; k < 30; k++) {
    const z = 700 + (k / 30) * 900 + R() * 60, a = k * 2.4 + R() * 0.5, s = 0.75 + R() * 0.45 - (k / 30) * 0.2, out = 30 + R() * 50;
    P.push(leaf({ L: 260, W: 170, droop: 0.22, fold: 0.3, nt: 6, ns: 2, shape: 'round', twist: 8 }, { mat: k % 3 === 0 ? 'SX-LEAF' : 'SX-LEAF-D', at: [Math.cos(a) * out, Math.sin(a) * out, z], s: [s, s, s], rot: [(R() - 0.5) * 30, -20 - R() * 40, a / DEG], label: 'Fiddle leaf' }));
  }
  return P;
}

function art(v, o = {}) {
  // framed print, its back on the wall (y = depth). v: 0 portrait oak, 1 landscape black, 2 portrait black small, 3 square oak
  const [W, H, frame, n0] = [[520, 700, 'SX-OAK', 0], [800, 560, 'M-BLACK', 1], [420, 560, 'M-BLACK', 2], [600, 600, 'SX-OAK', 3]][v % 4], n = o.p ?? n0;
  const b = 24, D = 30, P = [];
  P.push(rbox([W, D, b], 2, { mat: frame, at: [0, 0, 0], m: 1, label: 'Frame' }), rbox([W, D, b], 2, { mat: frame, at: [0, 0, H - b], m: 1, label: 'Frame' }));
  P.push(rbox([b, D, H - 2 * b], 2, { mat: frame, at: [0, 0, b], m: 1, label: 'Frame' }), rbox([b, D, H - 2 * b], 2, { mat: frame, at: [W - b, 0, b], m: 1, label: 'Frame' }));
  P.push({ t: 'box', min: [b, 10, b], size: [W - 2 * b, 3, H - 2 * b], mat: 'SX-MAT', tag: 'Staging', role: 'Decor', label: 'Mount' });
  const m = Math.min(W, H) * 0.14;
  const pw = Math.round(W - 2 * b - 2 * m), ph = Math.round(H - 2 * b - 2 * m);
  P.push(rbox([pw, 1, ph], 0.3, { mat: 'SX-MAT', tex: `sxart:${n}:${pw}:${ph}`, at: [b + m, 9, b + m], m: 1, label: 'Print' }));
  P.push({ t: 'box', min: [b, 13, b], size: [W - 2 * b, D - 13, H - 2 * b], mat: 'D-WOOD', tag: 'Staging', role: 'Decor', label: 'Backing' });
  return P;
}

function vaseBranches(v) {
  const P = [], R = rng(55 + v), m = ['SX-STONE-W', 'SX-STONE-B', 'SX-TERRA'][v % 3];
  P.push(lathe(vessel([[60, 0, 6], [92, 70, 50], [96, 130, 50], [46, 250, 30], [34, 300, 6], [40, 316, 0]], 6, 10), { mat: m, seg: 28, label: 'Vase' }));
  const leafMat = v === 1 ? 'SX-LEAF-E' : 'SX-LEAF-O';
  for (let b = 0; b < 5; b++) {
    const a = (b / 5) * 2 * PI + R() * 0.5, h = 380 + R() * 260, out = 130 + R() * 170;
    const pts = [[0, 0, 120], [Math.cos(a) * 20, Math.sin(a) * 20, 320], [Math.cos(a) * out * 0.6, Math.sin(a) * out * 0.6, 320 + h * 0.6], [Math.cos(a) * out, Math.sin(a) * out, 320 + h]];
    P.push(tube(pts, [4, 1.5], { mat: 'SX-BRANCH', sides: 5, sub: 3, label: 'Branch' }));
    for (let n = 0; n < 11; n++) {
      const t = 0.3 + (n / 11) * 0.7, seg = Math.min(2, Math.floor(t * 3)), f = t * 3 - seg, q = [0, 1, 2].map((i) => pts[seg][i] + (pts[seg + 1][i] - pts[seg][i]) * f);
      P.push(leaf(v === 1 ? { L: 36, W: 30, droop: 0.06, fold: 0.1, nt: 5, ns: 1, shape: 'round' } : { L: 56, W: 10, droop: 0.1, fold: 0.2, nt: 3, ns: 1, shape: 'lance' }, { mat: leafMat, at: q, rot: [R() * 40 - 20, -30 - R() * 50, a / DEG + (n % 2 ? 70 : -70)], label: v === 1 ? 'Eucalyptus leaf' : 'Olive leaf' }));
    }
  }
  return P;
}

function runner(v, o = {}) {
  // table runner along X over a table top of length L (hangs 180 mm over both ends); origin at the table top's left edge
  const L = o.L || 1600, W = 380, hang = 190;
  const path = [[-6, -hang], [-4, -40], [-1.5, -4], [8, 1.5], [L / 2, 1.6], [L - 8, 1.5], [L + 1.5, -4], [L + 4, -40], [L + 6, -hang]];
  return [sheet({ path, width: W, th: 2.4, nv: 6, axis: 'y', wave: 3, waveLen: 140, hangFrom: -20, sub: 2 }, { mat: ['SX-LINEN', 'SX-LINEN-C', 'SX-LINEN-S'][v % 3], label: 'Linen runner' })];
}

function setting(v) {
  // place setting for one seat: the diner sits at the front (y < 0); centred at x = 0
  const P = [], m = ['SX-STONE-W', 'SX-STONE-G', 'SX-PORC'][v % 3];
  P.push(lathe(fil([[0, 0, 0], [118, 0, 3], [138, 10, 10], [140, 16, 2], [126, 12, 10], [0, 6, 0]], 3), { mat: v === 2 ? 'SX-STONE-B' : 'SX-STONE-T', at: [0, 140, 0], seg: 32, crease: 60, label: 'Charger plate' }));
  P.push(lathe(PLATE, { mat: m, at: [0, 140, 6.5], s: [0.97, 0.97, 1], seg: 32, crease: 60, label: 'Dinner plate' }));
  P.push(rbox([130, 210, 6], 2.5, { mat: ['SX-LINEN-W', 'SX-LINEN', 'SX-LINEN-R'][v % 3], at: [-260, 40, 0], m: 1, label: 'Napkin' }));
  P.push(rbox([22, 190, 2.5], 1, { mat: v === 1 ? 'M-BRASS' : 'M-STEEL', at: [-200, 45, 6], m: 1, label: 'Fork' }));
  P.push(rbox([18, 210, 2.5], 1, { mat: v === 1 ? 'M-BRASS' : 'M-STEEL', at: [168, 40, 0], m: 1, label: 'Knife' }));
  P.push(lathe(vessel([[30, 0, 3], [31, 4, 2], [38, 100, 0]], 2, 9, 1), { mat: 'G-CLEAR', at: [196, 238, 0], seg: 24, crease: 60, label: 'Water glass' }));
  return P;
}

function stool(v, o = {}) {
  // counter / bar stool, seat height h; centred at (0, 0)
  const h = o.h || 650, P = [], R = 190, metal = ['M-BLACK', 'M-BRASS', 'M-BLACK'][v % 3], seat = ['SX-OAK', 'SX-WALNUT', 'D-LEATHER'][v % 3];
  if (v === 2) P.push(rbox([380, 360, 60], 22, { mat: seat, at: [-190, -180, h - 60], label: 'Upholstered seat' }), rbox([340, 60, 170], 24, { mat: seat, at: [-170, 150, h + 40], rot: [-8, 0, 0], label: 'Backrest' }));
  else P.push(lathe(fil([[0, 0, 0], [R - 22, 0, 6], [R, 14, 12], [R, 30, 12], [R - 30, 40, 30], [0, 34, 0]], 8), { mat: seat, at: [0, 0, h - 40], seg: 40, label: 'Seat' }));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * 2 * PI + PI / 4, c = Math.cos(a), s = Math.sin(a);
    P.push(tube([[c * 205, s * 205, 0], [c * 175, s * 175, h * 0.5], [c * 135, s * 135, h - 40]], 11, { mat: metal, sides: 10, sub: 3, label: 'Leg' }));
    P.push(lathe(fil([[0, 0, 0], [12, 0, 2], [12, 6, 0], [0, 6, 0]], 2), { mat: 'SX-RUBBER', at: [c * 205, s * 205, 0], seg: 12, label: 'Glide' }));
  }
  const ring = Array.from({ length: 8 }, (_, k) => { const a = (k / 8) * 2 * PI; return [Math.cos(a) * 172, Math.sin(a) * 172, h * 0.42]; });
  P.push(tube(ring, 8, { mat: metal, sides: 8, sub: 4, closed: true, label: 'Footrest' }));
  if (v !== 2) P.push(lathe([[0, 0], [132, 0], [132, 6], [0, 6]], { mat: metal, at: [0, 0, h - 46], seg: 32, label: 'Seat ring' }));
  return P;
}

function pendant(v, o = {}) {
  // hangs from the ceiling (z = 0) down by `drop`; centred at (0, 0)
  const drop = o.drop || 800, P = [];
  const z0 = -drop;
  P.push(lathe(fil([[0, -26, 0], [60, -24, 4], [60, 0, 3], [0, 0, 0]], 2), { mat: v === 1 ? 'M-BLACK' : 'M-BRASS', seg: 28, label: 'Canopy' }));
  P.push(tube([[0, 0, -24], [0, 0, z0 + 40]], 2.2, { mat: 'P-BLACK', sides: 6, sub: 1, label: 'Cable' }));
  if (v === 0) { // opal glass globe with a brass cap
    P.push(lathe(fil([[0, -40, 0], [26, -40, 3], [26, 0, 3], [0, 0, 0]], 2), { mat: 'M-BRASS', at: [0, 0, z0 + 40], seg: 24, label: 'Lamp holder' }));
    const out = [...ellipse(150, 290, 12, -290).filter((q) => q[1] < -16), [36, -14], [36, 0], [32, 0], [32, -14]];
    const inn = ellipse(146, 282, 12, -286).filter((q) => q[1] < -18).reverse();
    P.push(lathe([...out, ...inn], { mat: 'G-FROST', at: [0, 0, z0], seg: 30, crease: 60, label: 'Opal globe' }));
    P.push(bulb([0, 0, z0 - 140], 34));
  } else if (v === 1) { // black dome with brass inside
    P.push(lathe(fil([[172, -195, 0], [168, -188, 4], [120, -100, 30], [36, -20, 10], [30, 0, 4], [0, 0, 0]], 6), { mat: 'M-BLACK', at: [0, 0, z0 + 20], seg: 40, crease: 60, label: 'Dome shade' }));
    P.push(lathe(fil([[0, -22, 0], [32, -28, 10], [114, -104, 30], [164, -192, 4], [172, -195, 0]], 6), { mat: 'M-BRASS', at: [0, 0, z0 + 20], seg: 40, crease: 60, label: 'Shade inside' }));
    P.push(bulb([0, 0, z0 - 70], 36));
  } else { // linen drum
    P.push(lathe([[226, -220], [230, -220], [230, 0], [226, 0], [226, -220]], { mat: 'SX-LINEN-W', at: [0, 0, z0], seg: 48, crease: 60, label: 'Linen shade' }));
    P.push(lathe([[0, -30], [12, -30], [12, 0], [0, 0]], { mat: 'M-BRASS', at: [0, 0, z0 + 10], seg: 16, label: 'Lamp holder' }));
    P.push(tube([[-226, 0, z0 - 4], [226, 0, z0 - 4]], 2, { mat: 'M-BRASS', sides: 6, sub: 1, label: 'Spider' }), tube([[0, -226, z0 - 4], [0, 226, z0 - 4]], 2, { mat: 'M-BRASS', sides: 6, sub: 1, label: 'Spider' }));
    P.push(bulb([0, 0, z0 - 70], 34));
  }
  return P;
}

function rug(v, o = {}) {
  const W = o.W || 2000, D = o.D || 3000;
  if (v === 2) return [lathe(fil([[0, 0, 0], [W / 2, 0, 3], [W / 2, 9, 3], [0, 9, 0]], 3), { mat: 'SX-JUTE', seg: 64, label: 'Round jute rug' })];
  const m = v === 1 ? 'SX-WOOL-G' : 'SX-WOOL';
  return [rbox([W, D, 9], 4, { mat: m, m: 1, label: 'Rug' }), rbox([W - 120, D - 120, 1], 0.4, { mat: v === 1 ? 'SX-WOOL' : 'SX-WOOL-G', at: [60, 60, 8.6], m: 1, label: 'Rug border' }), rbox([W - 150, D - 150, 1.4], 0.4, { mat: m, at: [75, 75, 8.8], m: 1, label: 'Rug field' })];
}

// =================================================================== registry of items
// place: 'surface' | 'floor' | 'wall' | 'ceiling' | 'hang' (tea towel on an oven handle)
// zones: where the stylist uses it. h: nominal height (clearance under wall units is checked on the real box).
export const ITEMS = {
  kettle: { label: 'Kettle', sq: 'Çajnik', icon: '🫖', place: 'surface', zones: ['counter'], variants: ['Brushed steel', 'Matt black gooseneck', 'Cream enamel'], build: kettle },
  coffee: { label: 'Espresso machine', sq: 'Makinë espresso', icon: '☕', place: 'surface', zones: ['counter'], variants: ['Stainless', 'Cream', 'Black'], build: coffee },
  toaster: { label: 'Toaster', sq: 'Toster', icon: '🍞', place: 'surface', zones: ['counter'], variants: ['Stainless', 'Cream', 'Sage'], build: toaster },
  boards: { label: 'Chopping boards (leaning)', sq: 'Dërrasa prerjeje (të mbështetura)', icon: '🪵', place: 'surface', zones: ['counter'], back: true, variants: ['Oak paddle + olive round', 'Oak + walnut paddles'], build: boards },
  knives: { label: 'Knife block', sq: 'Mbajtëse thikash', icon: '🔪', place: 'surface', zones: ['counter'], variants: ['Beech', 'Walnut'], build: knifeBlock },
  crock: { label: 'Utensil jar', sq: 'Enë për lugë', icon: '🥄', place: 'surface', zones: ['counter'], variants: ['Cream', 'Sage', 'Charcoal'], build: crock },
  books: { label: 'Cookbooks', sq: 'Libra gatimi', icon: '📚', place: 'surface', zones: ['counter', 'shelf', 'table'], variants: ['Stack of three', 'Upright row', 'Stack of two'], build: books },
  cookstand: { label: 'Open cookbook on a stand', sq: 'Libër gatimi i hapur në mbajtëse', icon: '📖', place: 'surface', zones: ['counter'], back: true, variants: ['Oak stand', 'Walnut stand'], build: cookStand },
  bottle: { label: 'Bottle', sq: 'Shishe', icon: '🍾', place: 'surface', zones: ['counter', 'shelf'], variants: ['Olive oil', 'Vinegar', 'Red wine', 'White wine'], build: bottle },
  mill: { label: 'Salt / pepper mill', sq: 'Mulli kripe / piperi', icon: '🧂', place: 'surface', zones: ['counter', 'table'], variants: ['Oak', 'Walnut', 'Matt black'], build: mill },
  herb: { label: 'Herb pot', sq: 'Vazo me erëza', icon: '🌿', place: 'surface', zones: ['counter', 'shelf'], variants: ['Basil in terracotta', 'Basil in sage pot', 'Rosemary'], build: herb },
  fruit: { label: 'Fruit', sq: 'Fruta', icon: '🍋', place: 'surface', zones: ['counter', 'island', 'table'], variants: ['Lemons in a bowl', 'Apples in a bowl', 'Oranges in a bowl', 'Three loose lemons'], build: fruitBowl },
  bread: { label: 'Bread on a board', sq: 'Bukë në dërrasë', icon: '🥖', place: 'surface', zones: ['counter', 'island', 'table'], variants: ['Sourdough on walnut', 'Baguettes on oak'], build: bread },
  towel: { label: 'Tea towel', sq: 'Peshqir kuzhine', icon: '🧺', place: 'hang', zones: ['oven'], variants: ['Navy stripe', 'Rust stripe', 'Sage stripe'], build: towel },
  jars: { label: 'Storage jars with wooden lids', sq: 'Kavanoza me kapak druri', icon: '🫙', place: 'surface', zones: ['counter', 'shelf'], back: true, variants: ['Cream', 'Sand', 'Charcoal'], build: jars },
  plates: { label: 'Stacked plates and bowls', sq: 'Pjata dhe tasa të grumbulluara', icon: '🍽️', place: 'surface', zones: ['shelf', 'counter'], variants: ['Cream', 'Grey', 'Porcelain'], build: plates },
  glasses: { label: 'Glasses', sq: 'Gota', icon: '🥛', place: 'surface', zones: ['shelf', 'counter', 'table'], variants: ['Three tumblers', 'Two wine glasses'], build: glasses },
  candles: { label: 'Candles', sq: 'Qirinj', icon: '🕯️', place: 'surface', zones: ['table', 'island', 'shelf'], variants: ['Pillars on a stone tray', 'Brass tapers', 'Pillars on oak'], build: candles },
  smallplant: { label: 'Small plant', sq: 'Bimë e vogël', icon: '🪴', place: 'surface', zones: ['shelf', 'counter'], variants: ['Trailing pothos', 'Snake plant', 'Pothos, dark pot'], build: smallPlant },
  floorplant: { label: 'Floor plant', sq: 'Bimë dyshemeje', icon: '🌳', place: 'floor', zones: ['floor'], variants: ['Fiddle-leaf fig', 'Olive tree', 'Monstera'], build: floorPlant },
  art: { label: 'Framed art', sq: 'Pikturë me kornizë', icon: '🖼️', place: 'wall', zones: ['wall'], variants: ['Arches, oak frame', 'Sun, black frame', 'Hills, black frame', 'Blocks, oak frame'], build: art },
  vase: { label: 'Vase with branches', sq: 'Vazo me degë', icon: '🏺', place: 'surface', zones: ['table', 'island', 'counter'], variants: ['Olive branches, cream', 'Eucalyptus, charcoal', 'Olive branches, terracotta'], build: vaseBranches },
  runner: { label: 'Linen table runner', sq: 'Shtresë liri për tavolinë', icon: '🧶', place: 'surface', zones: ['table'], variants: ['Natural', 'Charcoal', 'Sage'], build: runner, raw: true },
  setting: { label: 'Place setting', sq: 'Takëm tavoline', icon: '🍴', place: 'surface', zones: ['table'], variants: ['Cream stoneware', 'Grey and brass', 'Porcelain on black'], build: setting },
  stool: { label: 'Bar stool', sq: 'Stol bari', icon: '🪑', place: 'floor', zones: ['island'], variants: ['Oak and black', 'Walnut and brass', 'Leather with back'], build: stool },
  pendant: { label: 'Pendant light', sq: 'Llambë e varur', icon: '💡', place: 'ceiling', zones: ['ceiling'], variants: ['Opal globe', 'Black dome', 'Linen drum'], build: pendant },
  rug: { label: 'Rug', sq: 'Qilim', icon: '🟫', place: 'floor', zones: ['floor'], variants: ['Wool, bordered', 'Grey wool', 'Round jute'], build: rug },
};

const WOOD_TINT = { 'SX-OAK': 1.16, 'SX-WALNUT': 0.62, 'SX-OLIVE': 1.1, 'SX-ACACIA': 0.88, 'SX-BEECH': 1.28 };
const builtCache = new Map();
const FOLIAGE = /leaf|branch|needle|sprig|stem|vine|petiole|trunk/i;
/** Prims + bounding box of a staged item (spec { item, v, …options }), normalised to its placement frame. */
export function buildStaged(spec) {
  const key = JSON.stringify(spec);
  let r = builtCache.get(key);
  if (r) return r;
  const it = ITEMS[spec.item] || ITEMS.vase, v = Math.max(0, Math.round(spec.v || 0)) % it.variants.length;
  let prims = it.build(v, spec);
  prims = prims.map((p, i) => ({ code: `${spec.item}-${i + 1}`, ...p, label: p.label || it.label, ...(WOOD_TINT[p.mat] ? { darken: r1((p.darken || 1) * WOOD_TINT[p.mat]) } : {}) }));
  let bb = boxOf(prims);
  // move to the placement frame: min corner at the origin (ceiling items: top at z = 0; hanging towel and runner as authored)
  if (it.place !== 'hang' && !it.raw) {
    const off = [-bb.min[0], -bb.min[1], it.place === 'ceiling' ? -bb.max[2] : -bb.min[2]];
    prims = prims.map((p) => shift(p, off));
    bb = boxOf(prims);
  }
  for (const p of prims) { const b = primBox(p); p.min = b.min.map(r1); p.size = b.max.map((x, i) => r1(x - b.min[i])); }
  const tris = prims.reduce((a, p) => a + (p.t === 'sx' ? sxGeometry(p).tris : p.t === 'sphere' ? 384 : 12), 0);
  // collision boxes: the solid core and, for plants and branches, the foliage above it (leaves may spread over low things)
  const leafy = prims.filter((p) => FOLIAGE.test(p.label || '')), core = prims.filter((p) => !FOLIAGE.test(p.label || ''));
  const R = (b) => ({ min: b.min.map(r1), max: b.max.map(r1) });
  const boxes = leafy.length && core.length ? [R(boxOf(core)), R(boxOf(leafy))] : [R(bb)];
  r = { prims, bbox: { min: bb.min.map(r1), max: bb.max.map(r1) }, boxes, tris, name: `${it.label} · ${it.variants[v]}` };
  builtCache.set(key, r);
  if (builtCache.size > 400) builtCache.delete(builtCache.keys().next().value);
  return r;
}
function shift(p, d) {
  if (p.t === 'sx') return { ...p, at: (p.at || [0, 0, 0]).map((x, i) => r1(x + d[i])) };
  if (p.t === 'sphere') return { ...p, c: p.c.map((x, i) => r1(x + d[i])) };
  return { ...p, min: p.min.map((x, i) => r1(x + d[i])) };
}
function boxOf(prims) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const p of prims) { const b = primBox(p); for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], b.min[i]); mx[i] = Math.max(mx[i], b.max[i]); } }
  return mn[0] === Infinity ? { min: [0, 0, 0], max: [1, 1, 1] } : { min: mn, max: mx };
}
export const itemName = (spec) => { const it = ITEMS[spec.item]; return it ? `${it.label} · ${it.variants[(spec.v || 0) % it.variants.length]}` : 'Decor'; };
