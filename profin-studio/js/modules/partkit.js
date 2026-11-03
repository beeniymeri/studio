// Shared building blocks for the P3 feature modules (wardrobe systems, under-stairs units, corner families).
// Not a module by itself: it registers nothing. It must not import js/core/catalog.js.
//
// Extra primitive used here: `prism` — a polygon in the XZ plane extruded along +Y:
//   { t: 'prism', pts: [[x, z], …], y, depth, min, size, cut? }
// `min`/`size` are its bounding box (for the inspector, drawings and snapping); `cut` carries the
// production blank { L, W, T, note, shape } because the generic cut list only reads boxes.

import { HINGES, RUNNERS, LIFTS } from '../data/hardware.js';
import { materialName } from '../core/materials.js';

export { HINGES, RUNNERS, LIFTS };
export const r1 = (v) => Math.round(v * 10) / 10;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const num = (v, d) => { const n = Number(v); return v === '' || v === null || v === undefined || !Number.isFinite(n) ? d : n; };
export const nameOf = (list, code) => list.find((x) => x.code === code)?.name || code;
export const hingesFor = (h) => (h <= 900 ? 2 : h <= 1600 ? 3 : h <= 2000 ? 4 : 5);
export const DEG = Math.PI / 180;

/**
 * Collects prims/movers/hardware for one unit and turns them into a build() result.
 * Applies per-part overrides: overrides[code] = { mat, dx, dy, dz, edges: { L1, L2, W1, W2 } }.
 */
export function maker(S, kit) {
  const prims = [], movers = [], hardware = [], notes = [];
  const ov = S.overrides || {};
  const trim = (code, max) => {
    const o = ov[code];
    return o && (o.dx || o.dy || o.dz) ? [max[0] + (Number(o.dx) || 0), max[1] + (Number(o.dy) || 0), max[2] + (Number(o.dz) || 0)] : max;
  };
  const K = {
    prims, movers, hardware, notes,
    box(code, label, role, min, max, mat, extra = {}) {
      max = trim(code, max);
      const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
      if (!size.every((s) => s > 0.01 && Number.isFinite(s)) || !min.every(Number.isFinite)) return null;
      const p = { t: 'box', code, label, role, min: [...min], size, mat: ov[code]?.mat || mat, tag: extra.tag || 'Cabinets', ...extra };
      kit.scaleToCut?.(p, ov[code], S);   // per-part L / W / T override
      prims.push(p);
      return p;
    },
    /** Polygon (XZ) extruded from y to y+depth. `cut` = { L, W, T, note, shape } for the cut list. */
    prism(code, label, role, pts, y, depth, mat, cut, extra = {}) {
      pts = pts.filter((q, i) => i === 0 || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 0.05);
      if (pts.length > 2 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 0.05) pts.pop();
      if (pts.length < 3 || !(depth > 0.01) || polyArea(pts) < 1) return null;
      const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
      const min = [Math.min(...xs), y, Math.min(...zs)], size = [Math.max(...xs) - min[0], depth, Math.max(...zs) - min[2]];
      const p = { t: 'prism', code, label, role, pts: pts.map((q) => [r1(q[0]), r1(q[1])]), y, depth, min, size, mat: ov[code]?.mat || mat, tag: extra.tag || 'Cabinets', cut, ...extra };
      prims.push(p);
      return p;
    },
    cyl(o) { prims.push({ role: 'Hardware', tag: 'Hardware', ...o, t: o.t || 'cyl' }); },
    hw(code, name, qty, unit = 'pcs') {
      if (!(qty > 0)) return;
      const ex = hardware.find((h) => h.code === code && h.name === name);
      if (ex) ex.qty = r1(ex.qty + qty); else hardware.push({ code, name, qty: r1(qty), unit });
    },
    note(s) { if (!notes.includes(s)) notes.push(s); },
    /** Legs on a grid under a rectangle (4/6/8… pattern, spacing ≤ 900 mm) + recessed kickboard. */
    legs(x0, x1, y0, y1, z0, kick = true, code = 'KICK') {
      if (z0 <= 0) return;
      const leg = kit.LEG_STYLES[(S.legStyle || 0) % kit.LEG_STYLES.length];
      const nx = Math.max(2, Math.ceil((x1 - x0 - 120) / 900) + 1);
      let n = 0;
      for (let i = 0; i < nx; i++) for (const y of [y0 + 60, y1 - 60]) {
        const x = x0 + 60 + ((x1 - x0 - 120) * i) / (nx - 1);
        n++;
        prims.push(leg.shape === 'box'
          ? { t: 'box', code: `LEG-${code}-${n}`, label: leg.name, role: 'Leg', tag: 'Hardware', min: [x - leg.d / 2, y - leg.d / 2, 0], size: [leg.d, leg.d, z0], mat: leg.finish }
          : { t: leg.shape === 'cone' ? 'cone' : 'cyl', code: `LEG-${code}-${n}`, label: leg.name, role: 'Leg', tag: 'Hardware', c: [x, y, 0], r: leg.shape === 'cone' ? leg.d / 3.2 : leg.d / 2, r2: leg.d / 2, len: z0, axis: 'z', mat: leg.finish });
      }
      K.hw(leg.code, `${leg.name} ${z0} mm`, n);
      if (kick && S.kickboard !== false) {
        K.box(code, 'Kickboard', 'Kick', [x0, y0 + 50, 0], [x1, y0 + 66, z0 - 3], S.mat.kick, { thickness: 16 });
        K.hw('KB-CLIP', 'Kickboard clip', n);
      }
    },
    /**
     * A handle on a front. `face` '-y' (front plane y = f) or '-x' (plane x = f); `u` runs along the
     * front (x for '-y', y for '-x'); `vertical` picks the orientation.
     */
    handle(mover, face, f, u, cz, vertical) {
      const h = kit.HANDLES.find((x) => x.code === S.handle?.code);
      if (!h || S.handleless?.on) return false;
      const fin = S.handle.finish === 'FRONT' ? S.mat.front : S.handle.finish || 'M-STEEL';
      const L = h.length || 128, d = Math.max(5, h.dia || 12), proj = h.projection || 30;
      const at = (du, dz, out) => (face === '-y' ? [u + du, f - out, cz + dz] : [f - out, u + du, cz + dz]);
      const P = (o) => prims.push({ role: 'Handle', label: h.name, tag: 'Hardware', mat: fin, mover, ...o });
      const outAx = face === '-y' ? '-y' : '-x', alongAx = face === '-y' ? 'x' : 'y';
      if (h.style === 'knob' || h.style === 'knobsq') {
        P({ t: 'cyl', c: at(0, 0, 0), r: d / 4, len: proj * 0.55, axis: outAx });
        P({ t: 'cyl', c: at(0, 0, proj * 0.55), r: d / 2, len: proj * 0.45, axis: outAx });
      } else if (['edge', 'tab', 'cup', 'recessed'].includes(h.style)) {
        const c = at(vertical ? 0 : -L / 2, vertical ? -L / 2 : 0, 6);
        const sz = vertical ? [face === '-y' ? 20 : 6, face === '-y' ? 6 : 20, L] : [face === '-y' ? L : 6, face === '-y' ? 6 : L, 20];
        if (face === '-y') P({ t: 'box', min: [c[0] - (vertical ? 10 : 0), c[1], c[2] - (vertical ? 0 : 10)], size: sz });
        else P({ t: 'box', min: [c[0], c[1] - (vertical ? 10 : 0), c[2] - (vertical ? 0 : 10)], size: sz });
      } else {
        const cc = h.cc || Math.max(32, L - 40);
        if (vertical) P({ t: 'cyl', c: at(0, -L / 2, proj - d / 2), r: d / 2, len: L, axis: 'z' });
        else P({ t: 'cyl', c: at(-L / 2, 0, proj - d / 2), r: d / 2, len: L, axis: alongAx });
        for (const s of [-cc / 2, cc / 2]) P({ t: 'cyl', c: vertical ? at(0, s, 0) : at(s, 0, 0), r: d * 0.4, len: proj - d / 2, axis: outAx });
      }
      K.hw(h.code, `${h.name} · ${S.handle.finish === 'FRONT' ? 'as fronts' : materialName(fin)}`, 1);
      return true;
    },
    /** Free extra panels (custom parts overlay): spec.extraParts = [{ preset|role, name, x, y, z, dx, dy, dz, mat }]. */
    extraParts(W, D, H, z0) {
      const t = S.t;
      (S.extraParts || []).forEach((c, i) => {
        if (!c || c.preset === 'none') return;
        const g = extraPreset(c.preset, W, D, H, t);
        const x = num(c.x, g.x), y = num(c.y, g.y), z = num(c.z, g.z), dx = num(c.dx, g.dx), dy = num(c.dy, g.dy), dz = num(c.dz, g.dz);
        const code = `XP-${String(i + 1).padStart(3, '0')}`;
        K.box(code, c.name || g.name, c.role || g.role, [x, y, z0 + z], [x + dx, y + dy, z0 + z + dz], c.mat || (g.role === 'Back' ? S.mat.back : g.role === 'Front' ? S.mat.front : S.mat.body), { thickness: Math.min(dx, dy, dz) });
      });
    },
    /** Fillers beside / above the unit (spec.filler, see cabinet.js fillers); yF0 = outer front plane. */
    fillers(W, H, z0, yF0, eL = 0, eR = 0) { return kit.fillers ? kit.fillers(S, K.box, { W, H, z0, yF0, eL, eR }) : 0; },
    finish(extraNotes = []) {
      const parts = kit.cutList(prims.filter((p) => p.t === 'box'), S);
      for (const p of prims) if (p.t === 'prism' && p.cut) parts.push(prismRow(p, S));
      for (const p of parts) if (!p.key) p.key = p.code;
      return { prims, movers, parts: groupRows(parts), hardware, bbox: bboxOf(prims, kit), notes: [...notes, ...extraNotes] };
    },
  };
  return K;
}

export const EXTRA_PRESETS = [
  ['shelf', 'Extra shelf'], ['divider', 'Centre divider'], ['side-l', 'Extra left side'], ['side-r', 'Extra right side'],
  ['back', 'Extra back'], ['filler-l', 'Blind filler left (100)'], ['filler-r', 'Blind filler right (100)'], ['panel', 'Free panel'],
];
function extraPreset(k, W, D, H, t) {
  switch (k) {
    case 'side-l': return { name: 'Extra left side', role: 'Divider', x: 0, y: 0, z: 0, dx: t, dy: D, dz: H };
    case 'side-r': return { name: 'Extra right side', role: 'Divider', x: W - t, y: 0, z: 0, dx: t, dy: D, dz: H };
    case 'divider': return { name: 'Centre divider', role: 'Divider', x: (W - t) / 2, y: 0, z: t, dx: t, dy: D, dz: H - 2 * t };
    case 'back': return { name: 'Extra back', role: 'Back', x: 0, y: D - t, z: 0, dx: W, dy: t, dz: H };
    case 'filler-l': return { name: 'Blind filler left', role: 'Front', x: 0, y: -t - 2, z: 0, dx: 100, dy: t, dz: H };
    case 'filler-r': return { name: 'Blind filler right', role: 'Front', x: W - 100, y: -t - 2, z: 0, dx: 100, dy: t, dz: H };
    case 'panel': return { name: 'Free panel', role: 'Shelf', x: t, y: 0, z: H / 3, dx: 300, dy: D, dz: t };
    default: return { name: 'Extra shelf', role: 'Shelf', x: t, y: 0, z: (H - t) / 2, dx: W - 2 * t, dy: D - 10, dz: t };
  }
}

export function polyArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(a) / 2;
}
/** Sutherland–Hodgman clip of a polygon (XZ) to the half-plane z ≤ line(x). */
export function clipBelow(pts, line) {
  const out = [];
  const inside = (p) => p[1] <= line(p[0]) + 1e-6;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], ia = inside(a), ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib) {
      const fa = a[1] - line(a[0]), fb = b[1] - line(b[0]), k = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
    }
  }
  return out;
}
export function shapeOf(pts) {
  if (pts.length === 3) return 'TRIANGLE';
  if (pts.length === 4) {
    const vertical = pts.filter((p, i) => Math.abs(p[0] - pts[(i + 1) % 4][0]) < 0.1).length;
    const horizontal = pts.filter((p, i) => Math.abs(p[1] - pts[(i + 1) % 4][1]) < 0.1).length;
    return vertical === 2 && horizontal === 2 ? 'RECT' : 'TRAPEZOID';
  }
  return 'POLYGON';
}

function prismRow(p, S) {
  const c = p.cut;
  const isFront = ['Front', 'EndPanel', 'Frame'].includes(p.role);
  const band = ['Back', 'DrawerBase', 'Glass'].includes(p.role) ? null : isFront ? S.edges.front : S.edges.body;
  let edges = !band ? { L1: '-', L2: '-', W1: '-', W2: '-' } : isFront ? { L1: band, L2: band, W1: band, W2: band } : { L1: band, L2: '-', W1: '-', W2: '-' };
  const eo = S.overrides?.[p.code]?.edges;
  if (eo) edges = { ...edges, ...eo };
  const [L, W] = [c.L, c.W].sort((a, b) => b - a);
  return { code: p.code, name: p.label, role: p.role, L: r1(L), W: r1(W), T: r1(c.T), qty: 1, mat: p.mat, edges, shape: c.shape, note: c.note, angle: c.angle, polygon: c.polygon };
}
function groupRows(rows) {
  const out = [];
  for (const p of rows) {
    if (p.codes) { out.push(p); continue; }
    const key = `${p.role}|${p.L}|${p.W}|${p.T}|${p.mat}|${JSON.stringify(p.edges)}|${p.note || ''}`;
    const g = out.find((x) => x.key === key);
    if (g) { g.qty++; g.codes.push(p.code); } else out.push({ ...p, key, codes: [p.code] });
  }
  return out;
}
function bboxOf(prims, kit) {
  const b = kit.bounds(prims.filter((p) => p.t !== 'prism'));
  const pr = prims.filter((p) => p.t === 'prism');
  if (!pr.length) return b;
  const has = prims.some((p) => p.t !== 'prism');
  const mn = has ? [...b.min] : [Infinity, Infinity, Infinity], mx = has ? [...b.max] : [-Infinity, -Infinity, -Infinity];
  for (const p of pr) for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], p.min[i]); mx[i] = Math.max(mx[i], p.min[i] + p.size[i]); }
  return { min: mn, max: mx };
}

/** Mirror a right-handed unit into its left-handed version (x → W − x). Supports boxes (unrotated), cylinders, prisms. */
export function mirrorX(prims, movers, W) {
  for (const p of prims) {
    if (p.t === 'box') {
      if (p.pos) { p.pos = [W - p.pos[0], p.pos[1], p.pos[2]]; p.min = [-p.min[0] - p.size[0], p.min[1], p.min[2]]; if (p.rotZ) p.rotZ = -p.rotZ; }
      else p.min = [W - p.min[0] - p.size[0], p.min[1], p.min[2]];
      if (p.contour && p.contour.axis !== 'x' && !p.pos) p.contour = { ...p.contour, pts: p.contour.pts.map((q) => [W - q[0], q[1]]).reverse() };
    } else if (p.t === 'prism') {
      p.pts = p.pts.map((q) => [W - q[0], q[1]]).reverse();
      p.min = [W - p.min[0] - p.size[0], p.min[1], p.min[2]];
    } else if (p.c) {
      const ax = p.axis || '';
      if (ax === 'x') p.c = [W - p.c[0] - p.len, p.c[1], p.c[2]];
      else if (ax === '-x') { p.c = [W - p.c[0], p.c[1], p.c[2]]; p.axis = 'x'; }
      else p.c = [W - p.c[0], p.c[1], p.c[2]];
    }
  }
  for (const m of movers) {
    if (m.pivot) m.pivot = [W - m.pivot[0], m.pivot[1], m.pivot[2]];
    if (m.type === 'door') m.angle = -m.angle;
    if (m.type === 'slide') m.dx = -m.dx;
  }
}
/** Shift every primitive and pivot by dx along X. */
export function shiftX(prims, movers, dx) {
  if (!dx) return;
  for (const p of prims) {
    if (p.t === 'box') {
      if (p.pos) p.pos = [p.pos[0] + dx, p.pos[1], p.pos[2]]; else p.min = [p.min[0] + dx, p.min[1], p.min[2]];
      if (p.contour && p.contour.axis !== 'x' && !p.pos) p.contour = { ...p.contour, pts: p.contour.pts.map((q) => [q[0] + dx, q[1]]) };
    }
    else if (p.t === 'prism') { p.pts = p.pts.map((q) => [q[0] + dx, q[1]]); p.min = [p.min[0] + dx, p.min[1], p.min[2]]; }
    else if (p.c) p.c = [p.c[0] + dx, p.c[1], p.c[2]];
  }
  for (const m of movers) if (m.pivot) m.pivot = [m.pivot[0] + dx, m.pivot[1], m.pivot[2]];
}
