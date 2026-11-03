// Wall Decor: parametric wall finishes placed on an area of a wall — acoustic slat panels,
// battens, fluted (reeded) panels, 3D relief tiles, boiserie frames and paint / wallpaper areas.
// Each is a definition of kind 'walldecor' built as real geometry, cut around windows and doors,
// with a quantities report (areas, elements and lengths, panels, felt, rolls, litres).
//
// Local frame: x along the wall (0..w), z up from the area's bottom edge (0..h), the wall face at
// y = 0 and the decor in front of it (y < 0) — so wall placement glues it to the wall.

import { register, REGISTRY } from '../core/registry.js';
import { wallFrame, projectOnWall } from '../core/room.js';
import { FINISHES, materialName, boardsIn, board, appearance } from '../core/materials.js';
import { bounds } from '../core/cabinet.js';
import * as FP from './floor-pattern.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n, d = 0) => Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
const r1 = (v) => Math.round(v * 10) / 10;

const NEW_FINISHES = {
  'D-FELT': { group: 'Decor', name: 'Black acoustic felt', color: '#232427', metalness: 0, roughness: 1, tex: 'fabric' },
  'D-FELT-GREY': { group: 'Decor', name: 'Grey acoustic felt', color: '#6C6E72', metalness: 0, roughness: 1, tex: 'fabric' },
  'R-WP-LINEN': { group: 'Walls', name: 'Linen wallpaper', color: '#D2C9B6', metalness: 0, roughness: 0.9, tex: 'fabric' },
  'R-WP-SAGE': { group: 'Walls', name: 'Sage textile wallpaper', color: '#9FAE97', metalness: 0, roughness: 0.9, tex: 'fabric' },
  'R-WP-NAVY': { group: 'Walls', name: 'Navy textile wallpaper', color: '#34405A', metalness: 0, roughness: 0.9, tex: 'fabric' },
  'R-PAINT-TERRA': { group: 'Walls', name: 'Terracotta paint', color: '#B87458', metalness: 0, roughness: 0.92 },
  'R-PAINT-OLIVE': { group: 'Walls', name: 'Olive paint', color: '#8A8B66', metalness: 0, roughness: 0.92 },
  'R-WP-RATTAN': { group: 'Walls', name: 'Rattan weave', color: '#C8A877', metalness: 0, roughness: 0.85, tex: 'fabric' },
  'R-WP-CANE': { group: 'Walls', name: 'Natural cane', color: '#D9C08E', metalness: 0, roughness: 0.85, tex: 'fabric' },
  'D-WPC-TEAK': { group: 'Decor', name: 'Teak composite (WPC)', color: '#8C5E3C', metalness: 0, roughness: 0.6, tex: 'wood' },
  'D-WPC-GREY': { group: 'Decor', name: 'Grey composite (WPC)', color: '#7E7B76', metalness: 0, roughness: 0.6, tex: 'wood' },
  'D-WPC-COAL': { group: 'Decor', name: 'Charcoal composite (WPC)', color: '#3B3A39', metalness: 0, roughness: 0.6, tex: 'wood' },
  'D-UPH-BEIGE': { group: 'Decor', name: 'Beige upholstery', color: '#CDBBA0', metalness: 0, roughness: 0.95, tex: 'fabric' },
  'D-UPH-GREY': { group: 'Decor', name: 'Grey upholstery', color: '#8B8984', metalness: 0, roughness: 0.95, tex: 'fabric' },
  'D-UPH-GREEN': { group: 'Decor', name: 'Forest green velvet', color: '#3F5B48', metalness: 0, roughness: 0.9, tex: 'fabric' },
  'D-MARBLE': { group: 'Decor', name: 'White marble slab', color: '#E6E4DF', metalness: 0, roughness: 0.2, tex: 'marble' },
  'D-MARBLE-B': { group: 'Decor', name: 'Black marble slab', color: '#2F2F33', metalness: 0, roughness: 0.2, tex: 'marble' },
  'D-TRAV': { group: 'Decor', name: 'Travertine slab', color: '#D2C3A6', metalness: 0, roughness: 0.5, tex: 'concrete' },
};
for (const [k, v] of Object.entries(NEW_FINISHES)) FINISHES[k] ||= v;

export const DECOR_TYPES = {
  slats: { label: 'Acoustic slat panel', icon: '▥', def: { sw: 27, sd: 20, gap: 13, backT: 9, back: 'D-FELT', orient: 'v', edge: 'center', mat: 'F-OAK', pw: 600, ph: 2400 } },
  battens: { label: 'Battens', icon: '┃', def: { sw: 40, sd: 20, gap: 60, backT: 0, back: '', orient: 'v', edge: 'center', mat: 'F-BLACK' } },
  fluted: { label: 'Fluted panel', icon: '◖', def: { fw: 30, prot: 15, backT: 12, orient: 'v', mat: 'F-WHITE', pw: 600, ph: 2800 } },
  panels3d: { label: '3D wall tiles', icon: '◩', def: { tw: 500, th: 500, gap: 0, d: 30, relief: 'pyramid', seed: 12345, mat: 'F-WHITE' } },
  boiserie: { label: 'Boiserie frames', icon: '▭', def: { cols: 0, dado: 900, margin: 80, bottom: 120, mw: 30, md: 15, railH: 60, railD: 22, mat: 'R-PAINT-WHITE' } },
  cover: { label: 'Paint / wallpaper area', icon: '▒', def: { mode: 'wallpaper', coats: 2, coverage: 10, rollW: 530, rollL: 10050, repeat: 0, mat: 'R-WP-LINEN' } },
  perforated: { label: 'Perforated acoustic panel', icon: '⁙', def: { pw: 600, ph: 2400, pd: 12, hd: 12, hp: 32, hm: 32, pgap: 2, back: 'D-FELT', backT: 0, mat: 'F-OAK' } },
};
const RELIEFS = { pyramid: 'Pyramids', checker: 'Checkerboard', wave: 'Waves', random: 'Random depth', flat: 'Flat slabs' };
/** Layouts: slats (straight, alternating depth, V / inverted V) and tiles (grid, brick, ⅓ offset, diamond). */
export const SLAT_PATTERNS = { straight: 'Straight', alternate: 'Alternating depth', chevron: 'V (chevron)', chevronInv: 'Inverted V' };
export const TILE_PATTERNS = { grid: 'Grid', brick: 'Brick (½ offset)', third: '⅓ offset', diamond: 'Diamond (45°)' };
const COMMON = { angle: 0, mL: 0, mR: 0, mT: 0, mB: 0, price: 0, waste: 10 };

// ---------------------------------------------------------------- geometry helpers
/** Rectangle minus holes → rectangles (x-slab decomposition). r = [x0, z0, x1, z1]. */
export function rectMinus(r, holes) {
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
/** An interval [p, q] along `axis` at the cross-range [c0, c1], minus holes → sub-intervals. */
function splitByHoles(p, q, c0, c1, holes, axis) {
  let iv = [[p, q]];
  for (const h of holes) {
    const [hp0, hp1, hc0, hc1] = axis === 'z' ? [h[1], h[3], h[0], h[2]] : [h[0], h[2], h[1], h[3]];
    if (hc1 <= c0 || hc0 >= c1) continue;
    iv = iv.flatMap(([a, b]) => (hp1 <= a || hp0 >= b ? [[a, b]] : [[a, hp0], [hp1, b]].filter(([x, y]) => y - x > 1)));
  }
  return iv;
}
const overlaps = (r, h) => r[0] < h[2] && r[2] > h[0] && r[1] < h[3] && r[3] > h[1];
const areaMinus = (r, holes) => rectMinus(r, holes).reduce((a, q) => a + (q[2] - q[0]) * (q[3] - q[1]), 0);
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
const rectPts = (h) => [[h[0], h[1]], [h[2], h[1]], [h[2], h[3]], [h[0], h[3]]];
const extentAlong = (pts, D) => { const t = pts.map((p) => p[0] * D[0] + p[1] * D[1]); return Math.max(...t) - Math.min(...t); };
/** Slats at a free angle θ (degrees from the wall's x axis) over rectangle r minus holes → pieces { pts, len, w, i }. */
export function angledSlats(r, holes, theta, sw, gap, edge) {
  const t = (theta * Math.PI) / 180, D = [Math.cos(t), Math.sin(t)], N = [-D[1], D[0]], cs = rectPts(r);
  const ns = cs.map((p) => p[0] * N[0] + p[1] * N[1]), ds = cs.map((p) => p[0] * D[0] + p[1] * D[1]), t0 = Math.min(...ds) - 1, t1 = Math.max(...ds) + 1;
  const at = (s, u) => [N[0] * s + D[0] * u, N[1] * s + D[1] * u], hp = holes.map(rectPts), out = [];
  slatLayout(Math.min(...ns), Math.max(...ns), sw, gap, edge).forEach(([a, b], i) => {
    const c = FP.clipConvex([at(a, t0), at(b, t0), at(b, t1), at(a, t1)], cs);
    if (c.length < 3 || Math.abs(FP.polyArea(c)) < 1) return;
    for (const piece of FP.polyMinus(c, hp)) if (Math.abs(FP.polyArea(piece)) > 4) out.push({ pts: piece, len: extentAlong(piece, D), w: b - a, i });
  });
  return out;
}
/** Tiles on a lattice turned by `angle` (grid / brick / ⅓ offset / diamond) over r minus holes → { pts, whole, i, j }. */
export function tileLayout(r, holes, tw, th, g, angle, pattern) {
  const t = ((angle + (pattern === 'diamond' ? 45 : 0)) * Math.PI) / 180, D = [Math.cos(t), Math.sin(t)], N = [-D[1], D[0]], cs = rectPts(r);
  const us = cs.map((p) => p[0] * D[0] + p[1] * D[1]), vs = cs.map((p) => p[0] * N[0] + p[1] * N[1]), at = (u, v) => [D[0] * u + N[0] * v, D[1] * u + N[1] * v];
  const o = [r[0] * D[0] + r[1] * D[1], r[0] * N[0] + r[1] * N[1]], px = tw + g, py = th + g, hp = holes.map(rectPts), out = [];
  for (let j = Math.floor((Math.min(...vs) - o[1]) / py) - 1; j <= Math.ceil((Math.max(...vs) - o[1]) / py); j++) {
    const off = pattern === 'brick' ? (((j % 2) + 2) % 2) * px / 2 : pattern === 'third' ? (((j % 3) + 3) % 3) * px / 3 : 0;
    for (let i = Math.floor((Math.min(...us) - o[0] + off) / px) - 1; i <= Math.ceil((Math.max(...us) - o[0] + off) / px); i++) {
      const u0 = o[0] + i * px - off, v0 = o[1] + j * py, tile = [at(u0, v0), at(u0 + tw, v0), at(u0 + tw, v0 + th), at(u0, v0 + th)];
      const c = FP.clipConvex(tile, cs);
      if (c.length < 3 || Math.abs(FP.polyArea(c)) < 25) continue;
      const pieces = FP.polyMinus(c, hp);
      for (const pc of pieces) if (Math.abs(FP.polyArea(pc)) > 25) out.push({ pts: pc, whole: pieces.length === 1 && Math.abs(FP.polyArea(pc)) >= tw * th * 0.9995, i, j, tile, D, N });
    }
  }
  return out;
}
const perfTexture = (mat, hole, ratio, size, pitch) => {
  const seed = ((size[0] * 7.13 + size[1] * 3.71 + size[2] * 1.37) % 1000) / 1000, k = 1000 / pitch;
  return 'perf:' + JSON.stringify({ c: appearance(mat).color || '#b08a5c', h: hole, r: Math.round(ratio * 1000) / 1000, m: [k, 0, -seed * k, 0, k, 0, 0, 0, 1].map((v) => Math.round(v * 1e9) / 1e9) });
};

/** Slat positions along a length (the original count / pitch / centring rule, with a real trim). */
export function slatLayout(U0, U1, sw, gap, edge) {
  const usable = U1 - U0, pitch = sw + gap;
  if (usable < 1 || sw < 1) return [];
  if (edge === 'trim') {
    const n = Math.max(1, Math.ceil((usable + gap) / pitch - 1e-9));
    return Array.from({ length: n }, (_, i) => [U0 + i * pitch, Math.min(U1, U0 + i * pitch + sw)]).filter(([a, b]) => b - a > 1);
  }
  const n = Math.max(1, Math.floor((usable + gap) / pitch + 1e-9));
  const pw = n * sw + (n - 1) * gap;
  const start = edge === 'center' ? U0 + (usable - pw) / 2 : U0;
  return Array.from({ length: n }, (_, i) => [start + i * pitch, start + i * pitch + sw]);
}

// ---------------------------------------------------------------- build
export function buildDecor(spec) {
  const T = DECOR_TYPES[spec.type] || DECOR_TYPES.slats;
  const S = { ...COMMON, ...T.def, ...spec };
  const W = Math.max(10, Number(S.w) || 1000), H = Math.max(10, Number(S.h) || 1000);
  const holes = (S.holes || []).filter((h) => h[2] > 0 && h[0] < W && h[3] > 0 && h[1] < H);
  const area = [0, 0, W, H];
  const prims = [], parts = [], hardware = [], els = [];
  const P = (o) => prims.push({ tag: 'Accessories', role: 'Decor', ...o });
  const PR = (code, label, pts, y0, depth, mat) => { const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]); P({ t: 'prism', code, label, pts: pts.map((p) => [r1(p[0]), r1(p[1])]), y: y0, depth, mat, min: [Math.min(...xs), y0, Math.min(...zs)], size: [Math.max(...xs) - Math.min(...xs), depth, Math.max(...zs) - Math.min(...zs)] }); };
  const inner = [Math.max(0, S.mL || 0), Math.max(0, S.mB || 0), W - Math.max(0, S.mR || 0), H - Math.max(0, S.mT || 0)];
  const B = (code, label, x0, y0, z0, x1, y1, z1, mat, extra = {}) => { if (x1 - x0 > 0.2 && y1 - y0 > 0.1 && z1 - z0 > 0.2) P({ t: 'box', code, label, min: [x0, y0, z0], size: [x1 - x0, y1 - y0, z1 - z0], mat, ...extra }); };
  const el = (name, L, Wd, Tk, mat) => { const k = `${name}|${r1(L)}|${r1(Wd)}|${r1(Tk)}|${mat}`; const e = els.find((x) => x.k === k); if (e) e.qty++; else els.push({ k, name, L: r1(L), W: r1(Wd), T: r1(Tk), mat, qty: 1 }); };
  const gross = (W * H) / 1e6, net = areaMinus(area, holes) / 1e6;
  const m = { gross, net, extra: [] };

  if (S.type === 'slats' || S.type === 'battens') {
    const backT = S.back ? Math.max(0, S.backT || 0) : 0, sd = Math.max(2, S.sd), sw = Math.max(2, S.sw);
    if (backT > 0) rectMinus(area, holes).forEach((r, i) => B(`BACK-${i + 1}`, S.type === 'slats' ? 'Acoustic felt' : 'Backing', r[0], -backT, r[1], r[2], 0, r[3], S.back));
    const vert = S.orient !== 'h', name = S.type === 'slats' ? 'Slat' : 'Batten', alt = S.pattern === 'alternate', depthOf = (i) => (alt && i % 2 ? Math.max(2, r1(sd * 0.6)) : sd);
    const ang = Number(S.angle) || 0, chev = S.pattern === 'chevron' || S.pattern === 'chevronInv';
    let n = 0;
    if (!chev && Math.abs(ang % 90) < 1e-6) { // straight runs: boxes (a multiple of 90° swaps the direction)
      const v2 = Math.round(ang / 90) % 2 ? !vert : vert;
      const runs = slatLayout(v2 ? inner[0] : inner[1], v2 ? inner[2] : inner[3], sw, Math.max(0, S.gap), S.edge);
      runs.forEach(([a, b], i) => {
        const segs = v2 ? splitByHoles(inner[1], inner[3], a, b, holes, 'z') : splitByHoles(inner[0], inner[2], a, b, holes, 'x'), dd = depthOf(i);
        for (const [p, q] of segs) {
          n++;
          if (v2) B(`SLAT-${n}`, name, a, -backT - dd, p, b, -backT, q, S.mat);
          else B(`SLAT-${n}`, name, p, -backT - dd, a, q, -backT, b, S.mat);
          el(name, q - p, b - a, dd, S.mat);
        }
      });
    } else { // free angle and V patterns: each slat is cut to the area and around the openings (prisms)
      const base = vert ? 90 : 0, a = chev && !ang ? 45 : ang, mid = (inner[0] + inner[2]) / 2;
      const halves = chev ? [[[inner[0], inner[1], mid, inner[3]], base + (S.pattern === 'chevron' ? a : -a)], [[mid, inner[1], inner[2], inner[3]], base - (S.pattern === 'chevron' ? a : -a)]] : [[inner, base + a]];
      for (const [r, th] of halves) for (const pc of angledSlats(r, holes, th, sw, Math.max(0, S.gap), S.edge)) {
        n++;
        const dd = depthOf(pc.i);
        PR(`SLAT-${n}`, name, pc.pts, -backT - dd, dd, S.mat);
        el(`${name} (cut at ${r1(((th % 180) + 180) % 180)}°)`, pc.len, pc.w, dd, S.mat);
      }
    }
    m.linear = els.reduce((s, e) => s + (e.L * e.qty) / 1000, 0);
    if (backT > 0) m.extra.push({ code: 'DEC-11', name: `${materialName(S.back)} backing ${backT} mm`, qty: Math.round(net * 100) / 100, unit: 'm²' });
    if (S.type === 'slats') m.extra.push({ code: 'DEC-12', name: `Ready-made slat panels ${S.pw}×${S.ph} (alternative)`, qty: Math.ceil(net / ((S.pw * S.ph) / 1e6) - 1e-9), unit: 'pcs' });
  } else if (S.type === 'fluted') {
    const r = Math.max(3, S.fw / 2), prot = Math.min(r, Math.max(1, S.prot)), backT = Math.max(3, S.backT, 2 * r - prot + 0.5); // reeds never poke into the wall
    rectMinus(area, holes).forEach((q, i) => B(`BACK-${i + 1}`, 'Fluted panel core', q[0], -backT, q[1], q[2], 0, q[3], S.mat));
    const yc = -backT - prot + r, vert = S.orient !== 'h';
    const L = vert ? W : H, n = Math.max(1, Math.ceil(L / (2 * r))), pitch = L / n;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const a = i * pitch, b = a + pitch, c = (a + b) / 2;
      for (const [p, q] of vert ? splitByHoles(0, H, a, b, holes, 'z') : splitByHoles(0, W, a, b, holes, 'x')) {
        k++;
        P({ t: 'cyl', code: `FLUTE-${k}`, label: 'Flute', c: vert ? [c, yc, p] : [p, yc, c], r: pitch / 2, len: q - p, axis: vert ? 'z' : 'x', segments: 20, mat: S.mat });
      }
    }
    m.linear = (n * (vert ? H : W)) / 1000;
    m.extra.push({ code: 'DEC-21', name: `Fluted panels ${S.pw}×${S.ph} · ${S.fw} mm flutes`, qty: Math.ceil(net / ((S.pw * S.ph) / 1e6) - 1e-9), unit: 'pcs' });
  } else if (S.type === 'panels3d') {
    const tw = Math.max(50, S.tw), th = Math.max(50, S.th), g = Math.max(0, S.gap), d = Math.max(2, S.d), R = rng(S.seed || 1);
    const depthAt = (i, j, rnd) => (S.relief === 'checker' ? ((i + j) % 2 ? d : d * 0.45) : S.relief === 'wave' ? d * (0.55 + 0.45 * Math.sin((i / 6) * 2 * Math.PI + j * 0.5)) : S.relief === 'random' ? d * (0.65 + rnd * 0.7) : S.relief === 'flat' ? d : d / 3);
    let full = 0, cut = 0, k = 0;
    const pat = TILE_PATTERNS[S.pattern] ? S.pattern : 'grid', ang = Number(S.angle) || 0;
    if (pat !== 'diamond' && Math.abs(ang) < 1e-6 && !S.mL && !S.mR && !S.mT && !S.mB && pat === 'grid') { // the plain grid: boxes, whole tiles only around openings
      for (let j = 0; j * (th + g) < H; j++) for (let i = 0; i * (tw + g) < W; i++) {
        const x0 = i * (tw + g), z0 = j * (th + g), x1 = Math.min(W, x0 + tw), z1 = Math.min(H, z0 + th);
        const rnd = R();
        if (x1 - x0 < 5 || z1 - z0 < 5 || holes.some((h) => overlaps([x0, z0, x1, z1], h))) continue;
        const whole = x1 - x0 >= tw - 0.1 && z1 - z0 >= th - 0.1;
        whole ? full++ : cut++;
        k++;
        const depth = depthAt(i, j, rnd);
        B(`TILE-${k}`, '3D tile', x0, -depth, z0, x1, 0, z1, S.mat);
        if (S.relief === 'pyramid') {
          for (const [f, dd] of [[0.18, (2 * d) / 3], [0.34, d]]) {
            const ix = (x1 - x0) * f, iz = (z1 - z0) * f;
            B(`TILE-${k}-${dd}`, '3D tile', x0 + ix, -dd, z0 + iz, x1 - ix, -d / 3, z1 - iz, S.mat);
          }
        }
      }
    } else { // pattern, free angle and margins: tiles cut to the area and around the openings
      for (const t of tileLayout(inner, holes, tw, th, g, ang, pat)) {
        const depth = depthAt(t.i, t.j, R());
        t.whole ? full++ : cut++;
        k++;
        PR(`TILE-${k}`, '3D tile', t.pts, -depth, depth, S.mat);
        if (S.relief === 'pyramid' && t.whole) for (const [f, dd] of [[0.18, (2 * d) / 3], [0.34, d]]) {
          const c = t.tile.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]);
          PR(`TILE-${k}-${dd}`, '3D tile', t.tile.map((p) => [c[0] + (p[0] - c[0]) * (1 - 2 * f), c[1] + (p[1] - c[1]) * (1 - 2 * f)]), -dd, dd - d / 3, S.mat);
        }
      }
    }
    m.full = full; m.cut = cut;
    m.extra.push({ code: 'DEC-31', name: `3D wall tiles ${tw}×${th}`, qty: full + cut, unit: 'pcs' });
    m.extra.push({ code: 'DEC-32', name: 'Tile adhesive (≈ 4 kg/m²)', qty: Math.ceil(net * 4), unit: 'kg' });
  } else if (S.type === 'boiserie') {
    const mg = Math.max(0, S.margin), mw = Math.max(5, S.mw), md = Math.max(3, S.md);
    const zones = [];
    const dado = S.dado > 0 && S.dado < H - 200 ? S.dado : 0;
    if (dado) {
      zones.push([Math.max(mg, S.bottom || 0), dado - mg]);
      zones.push([dado + S.railH + mg, H - mg]);
      for (const [p, q] of splitByHoles(0, W, dado, dado + S.railH, holes, 'x')) { B(`RAIL-${Math.round(p)}`, 'Dado rail', p, -S.railD, dado, q, 0, dado + S.railH, S.mat); el('Dado rail', q - p, S.railH, S.railD, S.mat); }
    } else zones.push([Math.max(mg, S.bottom || 0), H - mg]);
    const n = S.cols > 0 ? Math.round(S.cols) : Math.max(1, Math.round((W - mg) / (750 + mg)));
    const fw = (W - (n + 1) * mg) / n;
    let k = 0, frames = 0;
    if (fw > 2 * mw + 20) for (const [z0, z1] of zones) {
      if (z1 - z0 < 2 * mw + 20) continue;
      for (let i = 0; i < n; i++) {
        const x0 = mg + i * (fw + mg), x1 = x0 + fw;
        if (holes.some((h) => overlaps([x0, z0, x1, z1], h))) continue;
        k++; frames++;
        B(`FR${k}-B`, 'Moulding', x0, -md, z0, x1, 0, z0 + mw, S.mat); B(`FR${k}-T`, 'Moulding', x0, -md, z1 - mw, x1, 0, z1, S.mat);
        B(`FR${k}-L`, 'Moulding', x0, -md, z0 + mw, x0 + mw, 0, z1 - mw, S.mat); B(`FR${k}-R`, 'Moulding', x1 - mw, -md, z0 + mw, x1, 0, z1 - mw, S.mat);
        el('Moulding (mitred)', fw, mw, md, S.mat); el('Moulding (mitred)', fw, mw, md, S.mat);
        el('Moulding (mitred)', z1 - z0, mw, md, S.mat); el('Moulding (mitred)', z1 - z0, mw, md, S.mat);
      }
    }
    m.frames = frames;
    m.linear = els.reduce((s, e) => s + (e.L * e.qty) / 1000, 0);
    m.extra.push({ code: 'DEC-41', name: `Moulding ${mw}×${md}`, qty: Math.round(els.filter((e) => e.name.startsWith('Moulding')).reduce((s, e) => s + e.L * e.qty, 0) / 10) / 100, unit: 'm' });
    if (dado) m.extra.push({ code: 'DEC-42', name: `Dado rail ${S.railH}×${S.railD}`, qty: Math.round(els.filter((e) => e.name === 'Dado rail').reduce((s, e) => s + e.L * e.qty, 0) / 10) / 100, unit: 'm' });
    m.extra.push({ code: 'DEC-43', name: 'Mitred corners', qty: frames * 4, unit: 'pcs' });
  } else if (S.type === 'perforated') {
    const pw = Math.max(100, S.pw), ph = Math.max(100, S.ph), T = Math.max(4, S.pd), d = Math.max(2, Math.min(40, S.hd)), hp = Math.max(d + 2, S.hp), hm = Math.max(0, S.hm), pg = Math.max(0, S.pgap);
    const backT = S.back ? Math.max(0, S.backT || 0) : 0, hole = S.back ? appearance(S.back).color : '#141414';
    if (backT > 0) rectMinus(area, holes).forEach((r, i) => B(`BACK-${i + 1}`, 'Acoustic felt', r[0], -backT, r[1], r[2], 0, r[3], S.back));
    let full = 0, cut = 0, k = 0, nh = 0;
    for (let z0 = inner[1]; z0 < inner[3] - 1; z0 += ph + pg) for (let x0 = inner[0]; x0 < inner[2] - 1; x0 += pw + pg) {
      const pr = [x0, z0, Math.min(inner[2], x0 + pw), Math.min(inner[3], z0 + ph)], qs = rectMinus(pr, holes);
      for (const q of qs) {
        if (q[2] - q[0] < 20 || q[3] - q[1] < 20) continue;
        const whole = qs.length === 1 && q[2] - q[0] >= pw - 0.1 && q[3] - q[1] >= ph - 0.1;
        whole ? full++ : cut++;
        k++;
        B(`PERF-${k}`, 'Perforated panel', q[0], -backT - T, q[1], q[2], -backT, q[3], S.mat);
        el('Perforated panel', q[3] - q[1], q[2] - q[0], T, S.mat);
        const nx = Math.floor((q[2] - q[0] - 2 * hm) / hp), nz = Math.floor((q[3] - q[1] - 2 * hm) / hp);
        if (nx > 0 && nz > 0) {
          const size = [nx * hp, 0.4, nz * hp];
          P({ t: 'box', code: `PERF-${k}-F`, label: 'Perforation', min: [q[0] + (q[2] - q[0] - size[0]) / 2, -backT - T - 0.4, q[1] + (q[3] - q[1] - size[2]) / 2], size, mat: S.mat, tex: perfTexture(S.mat, hole, d / hp, size, hp) });
          nh += nx * nz;
        }
      }
    }
    m.full = full; m.cut = cut; m.holes = nh; m.open = (Math.PI * d * d) / 4 / (hp * hp) * 100;
    m.extra.push({ code: 'DEC-61', name: `Perforated panels ${pw}×${ph}×${T} · Ø${d} @ ${hp} mm (${r1(m.open)} % open)`, qty: full + cut, unit: 'pcs' });
    m.extra.push({ code: 'DEC-62', name: `Drilling Ø${d} mm`, qty: nh, unit: 'holes' });
    if (backT > 0) m.extra.push({ code: 'DEC-63', name: `${materialName(S.back)} backing ${backT} mm`, qty: Math.round(net * 100) / 100, unit: 'm²' });
  } else {
    rectMinus(area, holes).forEach((q, i) => B(`COVER-${i + 1}`, S.mode === 'paint' ? 'Paint' : 'Wallpaper', q[0], -0.8, q[1], q[2], 0, q[3], S.mat));
    if (S.mode === 'paint') {
      m.extra.push({ code: 'DEC-51', name: `${materialName(S.mat)} · ${S.coats} coats`, qty: Math.ceil(((net * S.coats) / Math.max(1, S.coverage)) * 10) / 10, unit: 'L' });
    } else {
      const strips = Math.ceil(W / Math.max(100, S.rollW) - 1e-9);
      const perRoll = Math.max(1, Math.floor(S.rollL / (H + (S.repeat || 0) + 50)));
      m.strips = strips;
      m.extra.push({ code: 'DEC-52', name: `${materialName(S.mat)} rolls ${S.rollW / 1000}×${S.rollL / 1000} m`, qty: Math.ceil(strips / perRoll - 1e-9), unit: 'rolls' });
      m.extra.push({ code: 'DEC-53', name: 'Wallpaper paste (1 pack / 5 rolls)', qty: Math.ceil(Math.ceil(strips / perRoll - 1e-9) / 5), unit: 'pcs' });
    }
  }
  // cut list: board elements become parts; everything else is listed as supplies
  for (const e of els) {
    if (board(e.mat)) parts.push({ code: e.name.toUpperCase().replace(/[^A-Z]+/g, '-'), name: e.name, role: 'Decor', L: Math.max(e.L, e.W), W: Math.min(e.L, e.W), T: e.T, qty: e.qty, mat: e.mat, edges: { L1: '-', L2: '-', W1: '-', W2: '-' }, codes: [] });
  }
  for (const x of m.extra) if (x.qty > 0) hardware.push({ code: x.code, name: x.name, qty: x.qty, unit: x.unit });
  m.elements = els;
  if (!prims.length) prims.push({ t: 'box', code: 'AREA', label: 'Decor area', role: 'Decor', tag: 'Accessories', min: [0, -1, 0], size: [W, 1, H], mat: 'R-PAINT-WHITE' });
  m.price = Number(S.price) || 0; m.waste = Number(S.waste ?? 10); m.order = m.net * (1 + m.waste / 100); m.cost = m.order * m.price;
  return { prims, movers: [], parts, hardware, bbox: bounds(prims.map((p) => (p.t === 'prism' ? { t: 'box', min: p.min, size: p.size } : p))), metrics: m, name: T.label };
}

register.defKind('walldecor', {
  build: (def) => buildDecor(def.spec),
  describe: (def) => `${DECOR_TYPES[def.spec.type]?.label || 'Wall decor'} ${Math.round(def.spec.w)}×${Math.round(def.spec.h)}`,
  placement: (def) => ({ place: 'wall', mountZ: def.spec.z0 ?? 0 }),
  icon: (def) => DECOR_TYPES[def.spec.type]?.icon || '▥',
});

register.inspector({
  id: 'decor',
  kinds: ['walldecor'],
  title: 'Wall decor',
  applies: () => true,
  html(spec, h) {
    const s = { ...DECOR_TYPES[spec.type]?.def, ...spec }, S = (p) => `data-bind="spec.${p}"`;
    const f = (k, l, extra = '') => h.num(S(k), l, s[k], extra);
    const dir = () => h.sel(S('orient'), 'Direction', s.orient, [['v', 'Vertical'], ['h', 'Horizontal']]);
    let x = `<p class="hint">${DECOR_TYPES[s.type]?.icon || ''} ${esc(DECOR_TYPES[s.type]?.label || 'Wall decor')}</p><div class="fields">${f('w', 'Width')}${f('h', 'Height')}`;
    if (s.type === 'slats' || s.type === 'battens') x += `${f('sw', 'Slat width')}${f('sd', 'Slat depth')}${f('gap', 'Gap')}${h.sel(S('edge'), 'Ends', s.edge, [['center', 'Centred'], ['full', 'From the left'], ['trim', 'Fill — trim the last']])}${dir()}${h.sel(S('pattern'), 'Layout', s.pattern || 'straight', Object.entries(SLAT_PATTERNS))}${f('angle', 'Angle °')}`;
    if (s.type === 'fluted') x += `${f('fw', 'Flute width')}${f('prot', 'Flute depth')}${dir()}`;
    if (s.type === 'panels3d') x += `${f('tw', 'Tile width')}${f('th', 'Tile height')}${f('d', 'Relief depth')}${h.sel(S('relief'), 'Relief', s.relief, Object.entries(RELIEFS))}${h.sel(S('pattern'), 'Layout', s.pattern || 'grid', Object.entries(TILE_PATTERNS))}${f('angle', 'Angle °')}`;
    if (s.type === 'perforated') x += `${f('pw', 'Panel width')}${f('ph', 'Panel height')}${f('pd', 'Panel thickness')}${f('hd', 'Hole Ø')}${f('hp', 'Hole pitch')}${f('hm', 'Plain edge')}`;
    if (['slats', 'battens', 'panels3d', 'perforated'].includes(s.type)) x += `${f('mL', 'Margin left')}${f('mR', 'Margin right')}${f('mB', 'Margin bottom')}${f('mT', 'Margin top')}`;
    x += f('price', 'Price €/m²');
    if (s.type === 'boiserie') x += `${f('cols', 'Columns (0 = auto)')}${f('dado', 'Dado height (0 = none)')}${f('margin', 'Margin')}${f('mw', 'Moulding width')}`;
    if (s.type === 'cover') x += `${h.sel(S('mode'), 'Finish type', s.mode, [['wallpaper', 'Wallpaper'], ['paint', 'Paint']])}${f('coats', 'Coats')}`;
    x += `${f('waste', 'Waste %')}${h.sel(S('mat'), 'Material', s.mat, decorMats(s.type), 'span')}</div>`;
    return x + '<div class="btn-row"><button class="btn" data-act="decor-refit">Cut around openings again</button><button class="btn" data-act="wall-decor">Wall Decor…</button></div>';
  },
});

function decorMats(type) {
  if (type === 'cover' || type === 'boiserie') return [...Object.entries(FINISHES).filter(([k, f]) => f.group === 'Walls' && !['R-CEILING', 'R-FRAME', 'R-DOOR'].includes(k)).map(([k, f]) => [k, f.name]), ...(type === 'boiserie' ? boardsIn('Fronts').map((b) => [b.code, b.name]) : [])];
  return [...boardsIn('Fronts').map((b) => [b.code, b.name]), ...['D-WOOD', 'D-WPC-TEAK', 'D-WPC-GREY', 'D-WPC-COAL', 'D-FELT', 'D-FELT-GREY', 'D-UPH-BEIGE', 'D-UPH-GREY', 'D-UPH-GREEN', 'D-FABRIC', 'D-LEATHER', 'D-MARBLE', 'D-MARBLE-B', 'D-TRAV'].filter((k) => FINISHES[k]).map((k) => [k, FINISHES[k].name])];
}

// ---------------------------------------------------------------- decor library: named presets in categories, with drawn thumbnails
export const DECOR_CATS = ['Wood slats', 'Fluted / ribbed', 'Acoustic slat panels', '3D wall panels', 'Acoustic geometric', 'Perforated acoustic', 'WPC composite', 'Rattan / cane', 'Upholstered', 'Stone / marble', 'Mixed'];
const cyc = (list, i) => list[i % list.length];
const WOODS = [['F-OAK', 'Oak'], ['F-WALNUT', 'Walnut'], ['F-SMOKED', 'Smoked oak'], ['F-BLACK', 'Black'], ['F-WHITE', 'White'], ['D-WOOD', 'Oiled wood']];
function makeLibrary() {
  const L = [], add = (cat, name, type, p) => L.push({ id: `DL${String(L.length + 1).padStart(3, '0')}`, cat, name, type, p });
  for (let i = 0; i < 30; i++) { const [m, n] = cyc(WOODS, i), sw = cyc([22, 26, 30, 34, 38, 42], i), sd = cyc([12, 14, 16, 18], i), gap = cyc([8, 11, 14, 17, 20], i); add('Wood slats', `${n} slats ${sw}×${sd} · gap ${gap}`, 'battens', { sw, sd, gap, mat: m, back: '', backT: 0, orient: 'v', edge: 'center' }); }
  for (let i = 0; i < 20; i++) { const [m, n] = cyc(WOODS, i + 2), fw = cyc([24, 30, 36, 40, 20], i), prot = Math.round(cyc([0.5, 0.4, 0.35], i) * fw); add('Fluted / ribbed', `${n} fluted ${fw} mm`, 'fluted', { fw, prot, backT: 12, mat: m, orient: i % 5 === 4 ? 'h' : 'v' }); }
  for (let i = 0; i < 15; i++) { const [m, n] = cyc(WOODS, i), back = cyc(['D-FELT', 'D-FELT-GREY'], i), sw = cyc([27, 27, 30, 35, 25], i), gap = cyc([13, 15, 12, 10], i); add('Acoustic slat panels', `${n} on ${back === 'D-FELT' ? 'black' : 'grey'} felt ${sw}/${gap}`, 'slats', { sw, sd: 20, gap, back, backT: 9, mat: m, pw: 600, ph: cyc([2400, 2700, 3000], i) }); }
  const REL = ['pyramid', 'wave', 'checker', 'random'];
  for (let i = 0; i < 20; i++) { const t = cyc([500, 600, 400, 300], i), r = cyc(REL, i); add('3D wall panels', `${RELIEFS[r]} ${t}×${t}`, 'panels3d', { tw: t, th: t, gap: 0, d: cyc([30, 40, 25, 20], i), relief: r, seed: 1000 + i, mat: cyc(['F-WHITE', 'F-GREY', 'F-CASH', 'F-BLACK', 'F-OAK'], i), pattern: i % 7 === 6 ? 'brick' : 'grid' }); }
  for (let i = 0; i < 15; i++) { const t = cyc([300, 400, 250], i), p = cyc(['grid', 'brick', 'diamond'], i); add('Acoustic geometric', `Felt tiles ${t} · ${TILE_PATTERNS[p].toLowerCase()}`, 'panels3d', { tw: t, th: t, gap: 4, d: cyc([20, 30, 40], i), relief: 'random', seed: 2000 + i, mat: cyc(['D-FELT-GREY', 'D-FELT', 'D-UPH-GREY', 'D-UPH-BEIGE', 'D-UPH-GREEN'], i), pattern: p }); }
  for (let i = 0; i < 10; i++) { const [m, n] = cyc(WOODS, i), hd = cyc([8, 10, 12, 6, 15], i), hp = cyc([16, 24, 32, 16, 32], i); add('Perforated acoustic', `${n} perforated Ø${hd} @ ${hp}`, 'perforated', { pw: 600, ph: 2400, pd: 12, hd, hp, hm: 32, pgap: 2, back: 'D-FELT', backT: 0, mat: m }); }
  for (let i = 0; i < 10; i++) { const m = cyc(['D-WPC-TEAK', 'D-WPC-GREY', 'D-WPC-COAL'], i), sw = cyc([40, 50, 60, 45], i), gap = cyc([10, 15, 20], i); add('WPC composite', `${FINISHES[m].name.split(' (')[0]} ${sw}×25 · gap ${gap}`, 'battens', { sw, sd: 25, gap, mat: m, back: '', backT: 0, orient: i % 4 === 3 ? 'h' : 'v', edge: 'center' }); }
  for (let i = 0; i < 10; i++) { const m = cyc(['R-WP-RATTAN', 'R-WP-CANE'], i); add('Rattan / cane', `${FINISHES[m].name} covering ${i + 1}`, 'cover', { mode: 'wallpaper', rollW: cyc([530, 700, 1000], i), rollL: 10050, repeat: cyc([0, 64, 32], i), mat: m }); }
  for (let i = 0; i < 10; i++) { const t = cyc([400, 500, 300, 600], i); add('Upholstered', `${FINISHES[cyc(['D-UPH-BEIGE', 'D-UPH-GREY', 'D-UPH-GREEN'], i)].name} ${t}×${t * (i % 2 ? 2 : 1)}`, 'panels3d', { tw: t, th: t * (i % 2 ? 2 : 1), gap: 3, d: 40, relief: 'random', seed: 3000 + i, mat: cyc(['D-UPH-BEIGE', 'D-UPH-GREY', 'D-UPH-GREEN'], i), pattern: i % 3 === 2 ? 'brick' : 'grid' }); }
  for (let i = 0; i < 10; i++) { const m = cyc(['D-MARBLE', 'D-MARBLE-B', 'D-TRAV'], i), [tw, th] = cyc([[1200, 2400], [600, 1200], [800, 1600], [1200, 2700]], i); add('Stone / marble', `${FINISHES[m].name} ${tw}×${th}`, 'panels3d', { tw, th, gap: 2, d: 20, relief: 'flat', seed: 4000 + i, mat: m, pattern: 'grid' }); }
  for (let i = 0; i < 10; i++) {
    const [m, n] = cyc(WOODS, i), pat = cyc(['alternate', 'chevron', 'chevronInv', 'straight'], i);
    add('Mixed', `${n} ${pat === 'straight' ? 'diagonal 45°' : SLAT_PATTERNS[pat].toLowerCase()} slats`, 'battens', { sw: cyc([30, 40, 25], i), sd: 20, gap: cyc([15, 20, 10], i), mat: m, back: '', backT: 0, orient: 'v', edge: 'center', pattern: pat, angle: pat === 'straight' ? 45 : 0 });
  }
  return L;
}
export const DECOR_LIBRARY = makeLibrary();
/** Small drawn preview of a library entry (front view of a 120 × 160 mm-scaled patch). */
export function decorThumb(e, size = 56) {
  const c = appearance(e.p.mat).color || '#b08a5c', dark = '#2c2c2e', s = size, q = (v) => v.toFixed(1);
  let g = `<rect width="${s}" height="${s}" fill="${e.p.back ? appearance(e.p.back).color : '#ece8e1'}"/>`;
  if (e.type === 'battens' || e.type === 'slats') {
    const k = s / 360, w = e.p.sw * k * 2, gap = e.p.gap * k * 2;
    if (e.p.pattern === 'chevron' || e.p.pattern === 'chevronInv' || e.p.angle) {
      for (let x = -s; x < 2 * s; x += w + gap) g += e.p.angle ? `<line x1="${q(x)}" y1="${s}" x2="${q(x + s)}" y2="0" stroke="${c}" stroke-width="${q(w)}"/>` : `<polyline points="${q(x)},${e.p.pattern === 'chevron' ? 0 : s} ${q(x + s / 2)},${e.p.pattern === 'chevron' ? s / 2 : s / 2} ${q(x)},${e.p.pattern === 'chevron' ? s : 0}" fill="none" stroke="${c}" stroke-width="${q(w)}"/>`;
    } else for (let x = gap / 2, i = 0; x < s; x += w + gap, i++) g += e.p.orient === 'h' ? `<rect x="0" y="${q(x)}" width="${s}" height="${q(w)}" fill="${c}"/>` : `<rect x="${q(x)}" y="0" width="${q(w)}" height="${s}" fill="${c}" ${e.p.pattern === 'alternate' && i % 2 ? 'opacity=".7"' : ''}/>`;
  } else if (e.type === 'fluted') {
    const w = Math.max(3, (e.p.fw / 360) * s * 2);
    g = `<rect width="${s}" height="${s}" fill="${c}"/>`;
    for (let x = 0; x < s; x += w) g += e.p.orient === 'h' ? `<rect x="0" y="${q(x)}" width="${s}" height="${q(w * 0.35)}" fill="${dark}" opacity=".18"/>` : `<rect x="${q(x)}" y="0" width="${q(w * 0.35)}" height="${s}" fill="${dark}" opacity=".18"/>`;
  } else if (e.type === 'panels3d') {
    const tw = Math.max(5, (e.p.tw / 1200) * s), th = Math.max(5, (e.p.th / 1200) * s), rot = e.p.pattern === 'diamond' ? ` transform="rotate(45 ${s / 2} ${s / 2})"` : '';
    g += `<g${rot}>`;
    const lo = rot ? -s / 2 : 0, hi = rot ? 1.5 * s : s;
    for (let y = lo, j = 0; y < hi; y += th, j++) for (let x = lo - (e.p.pattern === 'brick' && j % 2 ? tw / 2 : 0); x < hi; x += tw) g += `<rect x="${q(x + 0.5)}" y="${q(y + 0.5)}" width="${q(tw - 1)}" height="${q(th - 1)}" fill="${c}" stroke="${dark}" stroke-opacity=".25" stroke-width=".6"/>${e.p.relief === 'pyramid' ? `<path d="M${q(x + 0.5)},${q(y + 0.5)} L${q(x + tw / 2)},${q(y + th / 2)} L${q(x + tw - 0.5)},${q(y + 0.5)}" fill="none" stroke="${dark}" stroke-opacity=".3" stroke-width=".6"/>` : ''}`;
    g += '</g>';
  } else if (e.type === 'perforated') {
    g = `<rect width="${s}" height="${s}" fill="${c}"/>`;
    const st = Math.max(5, (e.p.hp / 120) * s), r = Math.max(0.8, (e.p.hd / e.p.hp) * st * 0.5);
    for (let y = st / 2; y < s; y += st) for (let x = st / 2; x < s; x += st) g += `<circle cx="${q(x)}" cy="${q(y)}" r="${q(r)}" fill="${dark}"/>`;
  } else {
    g = `<rect width="${s}" height="${s}" fill="${c}"/>`;
    for (let y = 0; y < s; y += 4) g += `<line x1="0" y1="${y}" x2="${s}" y2="${y + 2}" stroke="${dark}" stroke-opacity=".12"/>`;
  }
  return `<svg viewBox="0 0 ${s} ${s}" width="${s}" height="${s}" xmlns="http://www.w3.org/2000/svg" style="border-radius:6px">${g}</svg>`;
}
const libSub = (e) => (e.type === 'battens' || e.type === 'slats' ? `${e.p.sw} × ${e.p.sd} mm · gap ${e.p.gap} mm` : e.type === 'fluted' ? `${e.p.fw} mm flutes` : e.type === 'panels3d' ? `${e.p.tw} × ${e.p.th} × ${e.p.d} mm` : e.type === 'perforated' ? `${e.p.pw} × ${e.p.ph} × ${e.p.pd} mm` : `roll ${e.p.rollW} mm`);

// ---------------------------------------------------------------- perforation texture ('perf:' types): one hole per tile, true scale through the uv matrix
const perfParsed = new Map();
const perfParse = (type) => { let o = perfParsed.get(type); if (!o) { o = JSON.parse(type.slice(5)); perfParsed.set(type, o); if (perfParsed.size > 300) perfParsed.delete(perfParsed.keys().next().value); } return o; };
REGISTRY.textures ||= {};
REGISTRY.textures.perf = {
  normalStrength: 1.4,
  image(type) {
    const { c, h, r } = perfParse(type), N = 64, base = FP.hexRGB(c), hole = FP.hexRGB(h || '#141414'), R = (r * N) / 2;
    return { key: `perf|${c}|${h}|${r}`, width: N, height: N, pixel: (x, y) => { const d = Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) - R; if (d < -0.7) return hole; if (d > 0.7) return base; const f = (d + 0.7) / 1.4; return base.map((v, i) => v * f + hole[i] * (1 - f)); } };
  },
  matrix: (type) => perfParse(type).m,
};

// ---------------------------------------------------------------- placing on a wall
const wallLetter = (room, w) => String.fromCharCode(65 + (room.walls.indexOf(w) % 26));
/** Openings of a wall as holes in the decor's local frame (10 mm clearance). */
function holesFor(room, w, x0, z0, W, H) {
  return (room.openings || []).filter((o) => o.wall === w.id).map((o) => [o.at - x0 - 10, (o.sill || 0) - z0 - 10, o.at + o.w - x0 + 10, (o.sill || 0) + o.h - z0 + 10])
    .filter((h) => h[2] > 0 && h[0] < W && h[3] > 0 && h[1] < H).map((h) => h.map((v) => Math.round(v)));
}
/** Wall an instance is glued to (its back on the wall's room face, parallel). */
function wallOf(room, inst) {
  let best = null;
  for (const w of room.walls || []) {
    const f = wallFrame(w);
    const da = Math.abs((((inst.rot - f.angle) % 360) + 540) % 360 - 180);
    if (da > 1) continue;
    const pr = projectOnWall(w, inst.pos);
    if (Math.abs(pr.off) < 15 && pr.s > -50 && pr.s < f.L + 50 && (!best || Math.abs(pr.off) < Math.abs(best.pr.off))) best = { w, pr };
  }
  return best;
}

function decorDialog(app) {
  const M = app.model, room = M.room;
  if (!room.walls?.length) return app.toast('Draw walls first (or create a room) — decor is placed on a wall.');
  const sel = M.selected()[0], selDef = sel && M.definitions.get(sel.defId);
  const editing = selDef?.kind === 'walldecor' ? { inst: sel, def: selDef, on: wallOf(room, sel) } : null;
  const selWall = M.selectedRoomItem()?.kind === 'wall' ? M.selectedRoomItem().item : null;
  const w0 = editing?.on?.w || selWall || room.walls.reduce((b, w) => (wallFrame(w).L > wallFrame(b).L ? w : b));
  const skH = room.skirting?.on ? room.skirting.h || 80 : 0;
  const o = editing
    ? { wall: w0.id, x0: Math.round(editing.on?.pr.s ?? 0), z0: Math.round(editing.inst.pos[2]), avoid: true, ...COMMON, ...editing.def.spec }
    : { wall: w0.id, type: 'slats', x0: 0, z0: skH, w: Math.round(wallFrame(w0).L), h: Math.round((w0.h || room.height) - skH), avoid: true, ...COMMON, ...DECOR_TYPES.slats.def };
  const L = (decorDialog.lib ||= { cat: '', q: '', open: !editing });
  const render = () => {
    const T = DECOR_TYPES[o.type];
    const S = (k, l, extra = '') => `<label class="f"><span>${l}</span><input type="number" data-o="${k}" value="${o[k] ?? ''}" ${extra}/></label>`;
    const sl = (k, l, list) => `<label class="f"><span>${l}</span><select data-o="${k}">${list.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(o[k]) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
    let params = '';
    if (o.type === 'slats' || o.type === 'battens') params = `${S('sw', 'Slat width')}${S('sd', 'Slat depth')}${S('gap', 'Gap')}${sl('edge', 'Ends', [['center', 'Centred'], ['full', 'From the left'], ['trim', 'Fill — trim the last']])}${sl('orient', 'Direction', [['v', 'Vertical'], ['h', 'Horizontal']])}${sl('back', 'Backing', [['', 'None'], ['D-FELT', 'Black acoustic felt'], ['D-FELT-GREY', 'Grey acoustic felt'], ['R-PAINT-DARK', 'Charcoal paint'], ['F-BLACK', 'Black board']])}${S('backT', 'Backing thickness')}`;
    if (o.type === 'fluted') params = `${S('fw', 'Flute width')}${S('prot', 'Flute depth')}${S('backT', 'Core thickness')}${sl('orient', 'Direction', [['v', 'Vertical'], ['h', 'Horizontal']])}${S('pw', 'Panel width')}${S('ph', 'Panel height')}`;
    if (o.type === 'panels3d') params = `${S('tw', 'Tile width')}${S('th', 'Tile height')}${S('gap', 'Gap')}${S('d', 'Relief depth')}${sl('relief', 'Relief', Object.entries(RELIEFS))}${S('seed', 'Random seed')}`;
    if (o.type === 'boiserie') params = `${S('cols', 'Columns (0 = auto)')}${S('dado', 'Dado height (0 = none)')}${S('margin', 'Margin')}${S('bottom', 'Bottom margin')}${S('mw', 'Moulding width')}${S('md', 'Moulding depth')}${S('railH', 'Rail height')}${S('railD', 'Rail depth')}`;
    if (o.type === 'cover') params = `${sl('mode', 'Finish type', [['wallpaper', 'Wallpaper'], ['paint', 'Paint']])}${o.mode === 'paint' ? `${S('coats', 'Coats')}${S('coverage', 'Coverage m²/L')}` : `${S('rollW', 'Roll width')}${S('rollL', 'Roll length')}${S('repeat', 'Pattern repeat')}`}`;
    if (o.type === 'perforated') params = `${S('pw', 'Panel width')}${S('ph', 'Panel height')}${S('pd', 'Panel thickness')}${S('pgap', 'Joint between panels')}${S('hd', 'Hole Ø')}${S('hp', 'Hole pitch')}${S('hm', 'Plain edge')}${sl('back', 'Backing', [['', 'None'], ['D-FELT', 'Black acoustic felt'], ['D-FELT-GREY', 'Grey acoustic felt']])}${S('backT', 'Backing thickness')}`;
    if (o.type === 'slats' || o.type === 'battens') params += `${sl('pattern', 'Layout', Object.entries(SLAT_PATTERNS))}${S('angle', 'Angle °', 'step="5"')}<div class="f"><span>Quick angle</span><div class="btn-row" style="padding:0">${[0, 90, 45, -45, 30, -30].map((a) => `<button class="btn" data-angle="${a}">${a}°</button>`).join('')}</div></div>`;
    if (o.type === 'panels3d') params += `${sl('pattern', 'Layout', Object.entries(TILE_PATTERNS))}${S('angle', 'Angle °', 'step="5"')}`;
    if (['slats', 'battens', 'panels3d', 'perforated'].includes(o.type)) params += `${S('mL', 'Margin left')}${S('mR', 'Margin right')}${S('mB', 'Margin bottom')}${S('mT', 'Margin top')}`;
    params += `${S('waste', 'Waste %')}${S('price', 'Price €/m²')}`;
    const lib = DECOR_LIBRARY.filter((e) => (!L.cat || e.cat === L.cat) && (!L.q || `${e.name} ${e.cat} ${materialName(e.p.mat)}`.toLowerCase().includes(L.q.toLowerCase())));
    const library = `<details class="dl-lib" ${L.open ? 'open' : ''}><summary>Decor library · ${DECOR_LIBRARY.length} ready-made finishes</summary>
      <div class="fields one"><label class="f"><span>Search</span><input data-dl-q value="${esc(L.q)}" placeholder="e.g. oak, felt, perforated"/></label></div>
      <div class="chips"><button class="chip ${L.cat ? '' : 'on'}" data-dl-cat="">All</button>${DECOR_CATS.map((c) => `<button class="chip ${L.cat === c ? 'on' : ''}" data-dl-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      ${L.open ? `<div class="dl-grid">${lib.slice(0, 48).map((e) => `<button class="card dl-card" data-dl="${e.id}" title="${esc(e.cat)}">${decorThumb(e)}<span><b>${esc(e.name)}</b><br><span class="hint">${esc(libSub(e))}</span></span></button>`).join('') || '<p class="empty">Nothing found.</p>'}</div>${lib.length > 48 ? `<p class="hint">${lib.length - 48} more — pick a category or search.</p>` : ''}` : ''}</details>`;
    const r = buildDecor(spec());
    const f = wallFrame(room.walls.find((w) => w.id === o.wall) || w0);
    return `<div style="display:grid;grid-template-columns:minmax(300px,1fr) minmax(300px,440px);gap:16px"><div>
      <div class="chips">${Object.entries(DECOR_TYPES).map(([k, t]) => `<button class="chip ${k === o.type ? 'on' : ''}" data-type="${k}">${t.icon} ${esc(t.label)}</button>`).join('')}</div>
      <div class="fields">
        ${sl('wall', 'Wall', room.walls.map((w) => [w.id, `Wall ${wallLetter(room, w)} · ${Math.round(wallFrame(w).L)} mm`]))}
        <div class="f"><span>&nbsp;</span><button class="btn" data-whole>Whole wall</button></div>
        ${S('x0', 'From the wall start')}${S('w', 'Width')}${S('z0', 'From the floor')}${S('h', 'Height')}
        <label class="check"><input type="checkbox" data-o="avoid" ${o.avoid ? 'checked' : ''}/> Cut around windows and doors</label>
      </div>
      ${library}
      <div class="wiz-section">${esc(T.label)}</div>
      <div class="fields">${params}${sl('mat', 'Material', decorMats(o.type))}</div></div>
      <div><div style="background:var(--panel-2);border-radius:10px;padding:8px">${elevationSVG(room, o, r, f)}</div>${metricsHTML(r.metrics)}</div></div>`;
  };
  const spec = () => {
    const w = room.walls.find((x) => x.id === o.wall) || w0;
    const { wall, x0, z0, avoid, ...rest } = o;
    return { ...rest, w: Math.max(10, o.w), h: Math.max(10, o.h), z0, wallId: w.id, holes: avoid ? holesFor(room, w, x0, z0, o.w, o.h) : [] };
  };
  const body = app.modal(editing ? 'Wall Decor · edit' : 'Wall Decor', render(), { actions: `<button class="btn primary" data-decor-ok>${editing ? 'Update' : 'Place on the wall'}</button>` });
  const watch = () => body.querySelector('.dl-lib')?.addEventListener('toggle', (e) => { if (L.open === e.target.open) return; L.open = e.target.open; if (L.open) redraw(); });
  const redraw = () => { body.innerHTML = render(); watch(); };
  watch();
  body.oninput = (e) => {
    const t = e.target, k = t.dataset.o;
    if (t.dataset.dlQ !== undefined) { L.q = t.value; clearTimeout(body._q); body._q = setTimeout(() => { redraw(); const i = body.querySelector('[data-dl-q]'); i?.focus(); i?.setSelectionRange(i.value.length, i.value.length); }, 250); return; }
    if (!k) return;
    o[k] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Number(t.value) : t.value;
    if (t.tagName === 'SELECT' || t.type === 'checkbox') redraw();
    else { clearTimeout(body._t); body._t = setTimeout(() => { const f = document.activeElement?.dataset?.o; redraw(); if (f) { const el = body.querySelector(`[data-o="${f}"]`); el?.focus(); } }, 400); }
  };
  body.onclick = (e) => {
    const t = e.target.closest('[data-type]');
    if (t) { Object.assign(o, COMMON, DECOR_TYPES[t.dataset.type].def, { type: t.dataset.type, price: o.price, waste: o.waste }); return redraw(); }
    const c = e.target.closest('[data-dl-cat]');
    if (c) { L.cat = c.dataset.dlCat; L.open = true; return redraw(); }
    const d = e.target.closest('[data-dl]');
    if (d) { const ent = DECOR_LIBRARY.find((x) => x.id === d.dataset.dl); Object.assign(o, COMMON, DECOR_TYPES[ent.type].def, ent.p, { type: ent.type, preset: ent.id, price: o.price, waste: o.waste }); return redraw(); }
    const an = e.target.closest('[data-angle]');
    if (an) { o.angle = Number(an.dataset.angle); return redraw(); }
    if (e.target.closest('[data-whole]')) {
      const w = room.walls.find((x) => x.id === o.wall);
      Object.assign(o, { x0: 0, w: Math.round(wallFrame(w).L), z0: skH, h: Math.round((w.h || room.height) - skH) });
      return redraw();
    }
  };
  document.querySelector('[data-decor-ok]').onclick = () => {
    const w = room.walls.find((x) => x.id === o.wall), f = wallFrame(w), sp = spec();
    const pos = [Math.round((w.a[0] + f.u[0] * o.x0) * 10) / 10, Math.round((w.a[1] + f.u[1] * o.x0) * 10) / 10, o.z0];
    const id = M.op(editing ? 'Edit wall decor' : 'Wall decor', () => {
      if (editing) {
        M.updateDefinition(editing.def.id, (d) => { d.spec = sp; d.label = DECOR_TYPES[sp.type].label; });
        M.updateInstance(editing.inst.id, (i) => { i.pos = pos; i.rot = f.angle; });
        return editing.inst.id;
      }
      const def = M.addDefinition({ kind: 'walldecor', code: `DEC-${sp.type.toUpperCase()}`, name: M.uniqueName(DECOR_TYPES[sp.type].label), label: DECOR_TYPES[sp.type].label, spec: sp });
      return M.addInstance(def.id, pos, ((f.angle % 360) + 360) % 360).id;
    });
    M.select([id]);
    app.closeModal();
    app.toast(`${DECOR_TYPES[sp.type].label} ${Math.round(sp.w)} × ${Math.round(sp.h)} mm on wall ${wallLetter(room, w)}.`);
  };
}

function elevationSVG(room, o, r, f) {
  const w = room.walls.find((x) => x.id === o.wall);
  const L = f.L, H = w?.h || room.height, sc = Math.min(400 / L, 260 / H);
  const X = (x) => (x * sc).toFixed(1), Y = (z) => ((H - z) * sc).toFixed(1);
  let g = `<rect x="0" y="0" width="${X(L)}" height="${(H * sc).toFixed(1)}" fill="#f4f1ea" stroke="#555" stroke-width="1"/>`;
  for (const op of (room.openings || []).filter((q) => q.wall === o.wall)) g += `<rect x="${X(op.at)}" y="${Y(op.sill + op.h)}" width="${X(op.w)}" height="${(op.h * sc).toFixed(1)}" fill="#cfe3ee" stroke="#678"/>`;
  for (const p of r.prims) {
    if (p.t === 'prism') g += `<polygon points="${p.pts.map(([x, z]) => `${X(o.x0 + x)},${Y(o.z0 + z)}`).join(' ')}" fill="${p.label === 'Acoustic felt' ? '#3b3c40' : '#b48a5c'}" fill-opacity="0.9"/>`;
    else if (p.t === 'box') g += `<rect x="${X(o.x0 + p.min[0])}" y="${Y(o.z0 + p.min[2] + p.size[2])}" width="${Math.max(0.4, p.size[0] * sc).toFixed(1)}" height="${Math.max(0.4, p.size[2] * sc).toFixed(1)}" fill="${p.label === 'Acoustic felt' || p.label === 'Backing' ? '#3b3c40' : '#b48a5c'}" fill-opacity="${p.size[1] < 2 ? 0.55 : 0.9}"/>`;
    else if (p.t === 'cyl') g += p.axis === 'z' ? `<rect x="${X(o.x0 + p.c[0] - p.r)}" y="${Y(o.z0 + p.c[2] + p.len)}" width="${(2 * p.r * sc * 0.85).toFixed(1)}" height="${(p.len * sc).toFixed(1)}" fill="#c9b79c"/>` : `<rect x="${X(o.x0 + p.c[0])}" y="${Y(o.z0 + p.c[2] + p.r)}" width="${(p.len * sc).toFixed(1)}" height="${(2 * p.r * sc * 0.85).toFixed(1)}" fill="#c9b79c"/>`;
  }
  g += `<rect x="${X(o.x0)}" y="${Y(o.z0 + o.h)}" width="${X(o.w)}" height="${(o.h * sc).toFixed(1)}" fill="none" stroke="#d9480f" stroke-dasharray="4 3"/>`;
  return `<svg viewBox="-4 -4 ${(L * sc + 8).toFixed(0)} ${(H * sc + 8).toFixed(0)}" style="width:100%;max-height:300px">${g}</svg>`;
}

function metricsHTML(m) {
  return `<div class="stats" style="margin-top:10px"><div class="stat"><b>${fmt(m.gross, 2)} m²</b><span>Area</span></div><div class="stat"><b>${fmt(m.net, 2)} m²</b><span>Net of openings</span></div>
    ${m.linear ? `<div class="stat"><b>${fmt(m.linear, 2)} m</b><span>Linear metres</span></div>` : ''}${m.frames != null ? `<div class="stat"><b>${m.frames}</b><span>Frames</span></div>` : ''}${m.full != null ? `<div class="stat"><b>${m.full} + ${m.cut}</b><span>${m.holes != null ? 'Full + cut panels' : 'Full + cut tiles'}</span></div>` : ''}${m.holes != null ? `<div class="stat"><b>${fmt(m.holes)}</b><span>Holes · ${fmt(m.open, 1)} % open</span></div>` : ''}${m.price ? `<div class="stat"><b>€ ${fmt(m.cost, 2)}</b><span>${fmt(m.order, 2)} m² × ${fmt(m.price, 2)} €/m²</span></div>` : ''}</div>
    <table class="grid"><tbody>${m.elements.map((e) => `<tr><td>${esc(e.name)}</td><td class="num">${e.L} × ${e.W} × ${e.T}</td><td class="num">${e.qty}</td></tr>`).join('')}
    ${m.extra.map((x) => `<tr><td>${esc(x.name)}</td><td></td><td class="num">${fmt(x.qty, x.unit === 'pcs' || x.unit === 'rolls' ? 0 : 2)} ${esc(x.unit)}</td></tr>`).join('')}</tbody></table>`;
}

function refit(app) {
  const M = app.model, inst = M.selected()[0], def = inst && M.definitions.get(inst.defId);
  if (def?.kind !== 'walldecor') return app.toast('Select a wall decor item first.');
  const on = wallOf(M.room, inst);
  if (!on) return app.toast('This decor is not on a wall any more — move it onto a wall first.');
  M.op('Refit decor', () => M.updateDefinition(def.id, (d) => { d.spec.holes = holesFor(M.room, on.w, on.pr.s, inst.pos[2], d.spec.w, d.spec.h); d.spec.wallId = on.w.id; }));
  app.toast(`${def.spec.holes.length} opening${def.spec.holes.length === 1 ? '' : 's'} cut out.`);
}

/** All decor items in the model: [{ inst, def, r, wall }] */
function decorItems(model) {
  return [...model.instances.values()].map((inst) => ({ inst, def: model.definitions.get(inst.defId) })).filter((x) => x.def?.kind === 'walldecor')
    .map((x) => ({ ...x, r: buildDecor(x.def.spec), wall: wallOf(model.room, x.inst)?.w }));
}

function decorCSV(app) {
  const rows = [['Part', 'Length_mm', 'Width_mm', 'Depth_mm', 'Quantity', 'Material']];
  for (const { r } of decorItems(app.model)) {
    for (const e of r.metrics.elements) rows.push([e.name, e.L, e.W, e.T, e.qty, materialName(e.mat)]);
    for (const x of r.metrics.extra) rows.push([x.name, '', '', '', `${x.qty} ${x.unit}`, '']);
  }
  const csv = '﻿' + rows.map((r) => r.map((v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(';')).join('\r\n');
  app.download('wall-decor.csv', new Blob([csv], { type: 'text/csv' }));
}

if (typeof document !== 'undefined') {
  const st = document.createElement('style');
  st.textContent = `.dl-lib summary { cursor: pointer; font-weight: 600; margin: 8px 0 4px; }
    .dl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 6px; max-height: 270px; overflow: auto; margin: 6px 0; }
    .dl-card { display: flex; gap: 8px; align-items: center; text-align: left; padding: 6px; font-size: 11.5px; } .dl-card svg { flex: none; }`;
  document.head.appendChild(st);
}
register.command('wall-decor', decorDialog, { menu: 'tools', label: 'Wall Decor…', group: 'Room', desc: 'Slat panels, battens, fluted panels, 3D tiles, boiserie, wallpaper' });
register.command('decor-refit', refit);
register.command('decor-csv', decorCSV);
/** Stand-alone HTML cost report: quantity = net × (1 + waste %), total = quantity × price per m². */
export function decorReportHTML(model, title = 'Wall decor') {
  const items = decorItems(model);
  let sum = 0;
  const rows = items.map(({ def, r, wall }) => {
    const m = r.metrics; sum += m.cost;
    return `<tr><td>${esc(def.label)}${wall ? ` · wall ${wallLetter(model.room, wall)}` : ''}</td><td>${esc(materialName(def.spec.mat))}</td><td class="num">${fmt(m.gross, 2)}</td><td class="num">${fmt(m.net, 2)}</td><td class="num">${fmt(m.waste, 0)} %</td><td class="num">${fmt(m.order, 2)}</td><td class="num">${fmt(m.price, 2)}</td><td class="num">${fmt(m.cost, 2)}</td></tr>
      ${m.elements.map((e) => `<tr class="sub"><td colspan="2">${esc(e.name)} ${e.L} × ${e.W} × ${e.T} mm</td><td colspan="5"></td><td class="num">${e.qty} pcs</td></tr>`).join('')}${m.extra.map((x) => `<tr class="sub"><td colspan="2">${esc(x.name)}</td><td colspan="5"></td><td class="num">${fmt(x.qty, x.unit === 'pcs' || x.unit === 'rolls' || x.unit === 'holes' ? 0 : 2)} ${esc(x.unit)}</td></tr>`).join('')}`;
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Wall decor report · ${esc(title)}</title><style>body{font:11pt/1.4 system-ui,sans-serif;color:#1d2733;margin:16mm}h1{font-size:18pt;margin:0 0 4px}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #dde3ea;padding:4px 6px;text-align:left}.num{text-align:right}tr.sub td{color:#667;font-size:9.5pt;border-bottom:0}tr.total td{font-weight:700;border-top:2px solid #1d2733}</style></head>
    <body><h1>Wall decor report</h1><p>${esc(title)} · ${new Date().toISOString().slice(0, 10)}</p><table><thead><tr><th>Item</th><th>Material</th><th class="num">Area m²</th><th class="num">Net m²</th><th class="num">Waste</th><th class="num">Quantity m²</th><th class="num">€/m²</th><th class="num">Total €</th></tr></thead><tbody>${rows}<tr class="total"><td colspan="7">Total</td><td class="num">${fmt(sum, 2)}</td></tr></tbody></table></body></html>`;
}
register.command('decor-report', (app) => {
  if (!decorItems(app.model).length) return app.toast('No wall decor yet.');
  app.download('wall-decor-report.html', new Blob([decorReportHTML(app.model, REGISTRY.projectTitle?.(app.model) || 'Wall decor')], { type: 'text/html' }));
});

register.reportTab({
  id: 'decor',
  label: 'Wall decor',
  html(model) {
    const items = decorItems(model);
    if (!items.length) return '<p class="empty">No wall decor yet — Tools › Wall Decor… places slat panels, battens, fluted panels, 3D tiles, boiserie or wallpaper on a wall.</p>';
    let tot = 0, totNet = 0;
    const rows = items.map(({ def, r, wall }) => {
      const m = r.metrics, waste = Number(def.spec.waste ?? 10);
      tot += m.gross; totNet += m.net;
      return `<tr class="group"><td colspan="4">${esc(def.label)} · ${Math.round(def.spec.w)} × ${Math.round(def.spec.h)} mm${wall ? ` · wall ${wallLetter(model.room, wall)}` : ''} · ${esc(materialName(def.spec.mat))}</td></tr>
        <tr><td>Area / net of openings</td><td class="num">${fmt(m.gross, 2)} m²</td><td class="num">${fmt(m.net, 2)} m²</td><td class="num">order +${waste} %: ${fmt(m.net * (1 + waste / 100), 2)} m²</td></tr>
        ${m.elements.map((e) => `<tr><td>${esc(e.name)}</td><td class="num">${e.L} × ${e.W} × ${e.T}</td><td class="num">${e.qty} pcs</td><td>${esc(materialName(e.mat))}</td></tr>`).join('')}
        ${m.linear ? `<tr><td>Linear metres</td><td></td><td class="num">${fmt(m.linear, 2)} m</td><td class="num">+${waste} %: ${fmt(m.linear * (1 + waste / 100), 2)} m</td></tr>` : ''}
        ${m.price ? `<tr><td>Cost</td><td class="num">${fmt(m.price, 2)} €/m²</td><td></td><td class="num">€ ${fmt(m.cost, 2)}</td></tr>` : ''}
        ${m.extra.map((x) => `<tr><td>${esc(x.name)}</td><td></td><td class="num">${fmt(x.qty, x.unit === 'pcs' || x.unit === 'rolls' ? 0 : 2)} ${esc(x.unit)}</td><td></td></tr>`).join('')}`;
    }).join('');
    return `<div class="stats"><div class="stat"><b>${items.length}</b><span>Decor areas</span></div><div class="stat"><b>${fmt(tot, 2)} m²</b><span>Total area</span></div><div class="stat"><b>${fmt(totNet, 2)} m²</b><span>Net of openings</span></div></div>
      <table class="grid"><thead><tr><th>Item</th><th class="num">Size (mm)</th><th class="num">Quantity</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      <div class="btn-row"><button class="btn" data-cmd-reg="decor-csv">Download decor CSV</button><button class="btn" data-cmd-reg="decor-report">Download HTML cost report</button></div>`;
  },
});

register.sq({
  'Wall Decor': 'Dekori i murit', 'Wall Decor…': 'Dekori i murit…', 'Wall Decor · edit': 'Dekori i murit · ndrysho', 'Wall decor': 'Dekori i murit', 'Place on the wall': 'Vendose në mur', 'Update': 'Përditëso',
  'Acoustic slat panel': 'Panel akustik me listela', 'Battens': 'Listela', 'Fluted panel': 'Panel me kanale', '3D wall tiles': 'Pllaka 3D muri', 'Boiserie frames': 'Korniza boiserie', 'Paint / wallpaper area': 'Sipërfaqe me bojë / tapet',
  'Wall': 'Muri', 'Whole wall': 'Gjithë muri', 'From the wall start': 'Nga fillimi i murit', 'Width': 'Gjerësia', 'From the floor': 'Nga dyshemeja', 'Cut around windows and doors': 'Prit rreth dritareve dhe dyerve',
  'Slat width': 'Gjerësia e listelës', 'Slat depth': 'Thellësia e listelës', 'Gap': 'Hapësira', 'Ends': 'Skajet', 'Centred': 'Në qendër', 'From the left': 'Nga e majta', 'Fill — trim the last': 'Mbush — prit të fundit',
  'Direction': 'Drejtimi', 'Vertical': 'Vertikal', 'Horizontal': 'Horizontal', 'Backing': 'Mbështetja', 'None': 'Asnjë', 'Black acoustic felt': 'Filc akustik i zi', 'Grey acoustic felt': 'Filc akustik gri', 'Black board': 'Pllakë e zezë', 'Backing thickness': 'Trashësia e mbështetjes',
  'Flute width': 'Gjerësia e kanalit', 'Flute depth': 'Thellësia e kanalit', 'Core thickness': 'Trashësia e bërthamës', 'Panel width': 'Gjerësia e panelit', 'Panel height': 'Lartësia e panelit',
  'Tile height': 'Lartësia e pllakës', 'Relief depth': 'Thellësia e relievit', 'Relief': 'Relievi', 'Random seed': 'Fara e rastit', 'Pyramids': 'Piramida', 'Checkerboard': 'Shah', 'Waves': 'Valë', 'Random depth': 'Thellësi e rastësishme',
  'Columns (0 = auto)': 'Kolona (0 = auto)', 'Dado height (0 = none)': 'Lartësia e brezit (0 = pa)', 'Margin': 'Kufiri', 'Bottom margin': 'Kufiri poshtë', 'Moulding width': 'Gjerësia e profilit', 'Moulding depth': 'Thellësia e profilit', 'Rail height': 'Lartësia e brezit', 'Rail depth': 'Thellësia e brezit',
  'Finish type': 'Lloji i përfundimit', 'Wallpaper': 'Tapet', 'Paint': 'Bojë', 'Coats': 'Shtresa', 'Coverage m²/L': 'Mbulimi m²/L', 'Roll width': 'Gjerësia e rrotullës', 'Roll length': 'Gjatësia e rrotullës', 'Pattern repeat': 'Përsëritja e motivit',
  'Area': 'Sipërfaqja', 'Net of openings': 'Neto pa hapjet', 'Linear metres': 'Metra linearë', 'Frames': 'Korniza', 'Full + cut tiles': 'Pllaka të plota + të prera', 'Decor areas': 'Sipërfaqe dekori', 'Total area': 'Sipërfaqja totale',
  'Cut around openings again': 'Prit përsëri rreth hapjeve', 'Download decor CSV': 'Shkarko CSV e dekorit', 'Slat': 'Listelë', 'Batten': 'Listelë', 'Moulding (mitred)': 'Profil (me prerje 45°)', 'Dado rail': 'Brez muri',
  'Linen wallpaper': 'Tapet liri', 'Sage textile wallpaper': 'Tapet tekstili sherebelë', 'Navy textile wallpaper': 'Tapet tekstili blu', 'Terracotta paint': 'Bojë terrakote', 'Olive paint': 'Bojë ulliri',
});
register.sq({
  'Perforated acoustic panel': 'Panel akustik i shpuar', Straight: 'Drejt', 'Alternating depth': 'Thellësi e alternuar', 'V (chevron)': 'V (shevron)', 'Inverted V': 'V e përmbysur', Grid: 'Rrjetë', 'Brick (½ offset)': 'Tullë (zhvendosje ½)', '⅓ offset': 'Zhvendosje ⅓', 'Diamond (45°)': 'Diamant (45°)', 'Flat slabs': 'Pllaka të sheshta',
  Layout: 'Shtrirja', 'Angle °': 'Këndi °', 'Quick angle': 'Kënd i shpejtë', 'Margin left': 'Kufiri majtas', 'Margin right': 'Kufiri djathtas', 'Margin bottom': 'Kufiri poshtë', 'Margin top': 'Kufiri lart', 'Price €/m²': 'Çmimi €/m²', 'Waste %': 'Humbja %',
  'Panel thickness': 'Trashësia e panelit', 'Joint between panels': 'Fuga mes paneleve', 'Hole Ø': 'Vrima Ø', 'Hole pitch': 'Hapi i vrimave', 'Plain edge': 'Buzë pa vrima', 'Perforated panel': 'Panel i shpuar', Perforation: 'Shpimi', 'Full + cut panels': 'Panele të plota + të prera',
  'Wood slats': 'Listela druri', 'Fluted / ribbed': 'Me kanale / brinjë', 'Acoustic slat panels': 'Panele akustike me listela', '3D wall panels': 'Panele 3D muri', 'Acoustic geometric': 'Akustike gjeometrike', 'Perforated acoustic': 'Akustike të shpuara', 'WPC composite': 'Kompozit WPC',
  'Rattan / cane': 'Rattan / kallam', Upholstered: 'Të veshura', 'Stone / marble': 'Gur / mermer', Mixed: 'Të përziera', 'Download HTML cost report': 'Shkarko raportin HTML të kostos', 'Wall decor report': 'Raporti i dekorit të murit', Cost: 'Kostoja', Total: 'Totali',
  'Rattan weave': 'Thurje rattani', 'Natural cane': 'Kallam natyral', 'Teak composite (WPC)': 'Kompozit tik (WPC)', 'Grey composite (WPC)': 'Kompozit gri (WPC)', 'Charcoal composite (WPC)': 'Kompozit qymyr (WPC)', 'Beige upholstery': 'Veshje bezhë', 'Grey upholstery': 'Veshje gri',
  'Forest green velvet': 'Kadife jeshile', 'White marble slab': 'Pllakë mermeri e bardhë', 'Black marble slab': 'Pllakë mermeri e zezë', 'Travertine slab': 'Pllakë travertini', 'Joint between panels (mm)': 'Fuga mes paneleve (mm)', 'No wall decor yet.': 'Ende pa dekor muri.',
});
