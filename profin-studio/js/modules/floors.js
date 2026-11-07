// Floor Studio: parametric floor patterns (planks, tiles, herringbone, chevron, Versailles…) laid
// true-to-scale and aligned to the room, a room-shaped floor clipped to the walls, skirting boards
// along the walls with gaps at doors, and a floor quantities report (m², pieces, boxes, waste, cost).
//
// Data lives on the room: room.floorPattern (pattern + costing) and room.skirting.
// The pattern is a procedural texture ('pat:' type, drawn by js/core/textures.js through
// REGISTRY.textures) whose uv matrix pins it to the room for every floor box.

import { register, REGISTRY } from '../core/registry.js';
import { ROOM_HOOKS, wallFrame } from '../core/room.js';
import { FINISHES, appearance, materialName, boardsIn, paletteGroups } from '../core/materials.js';
import { pickPolygon } from './pick-tool.js';
import * as FP from './floor-pattern.js';
import { FLOOR_CATS, FLOOR_PRESETS, SIZE_PRESETS, customPresets, savePreset, deletePreset, exportPresets, importPresets, presetById, presetValues } from './floor-presets.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n, d = 0) => Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
const DEG = Math.PI / 180;

// ---------------------------------------------------------------- extra floor finishes
const NEW_FINISHES = {
  'R-FLOOR-NATOAK': { group: 'Floors', name: 'Natural oak planks', color: '#C9A273', metalness: 0, roughness: 0.5, tex: 'parquet' },
  'R-FLOOR-ASH': { group: 'Floors', name: 'White-washed ash', color: '#DCD1BE', metalness: 0, roughness: 0.5, tex: 'parquet' },
  'R-FLOOR-GREYOAK': { group: 'Floors', name: 'Grey oak', color: '#9E968B', metalness: 0, roughness: 0.5, tex: 'parquet' },
  'R-FLOOR-WALNUT': { group: 'Floors', name: 'Walnut planks', color: '#6E4B31', metalness: 0, roughness: 0.45, tex: 'parquet' },
  'R-FLOOR-MARBLE': { group: 'Floors', name: 'White marble', color: '#ECEAE5', metalness: 0, roughness: 0.18, tex: 'marble' },
  'R-FLOOR-BMARBLE': { group: 'Floors', name: 'Black marble', color: '#2E2E31', metalness: 0, roughness: 0.18, tex: 'marble' },
  'R-FLOOR-TRAV': { group: 'Floors', name: 'Travertine', color: '#D6C6A8', metalness: 0, roughness: 0.45, tex: 'concrete' },
  'R-FLOOR-SLATE': { group: 'Floors', name: 'Anthracite stone', color: '#505255', metalness: 0, roughness: 0.5, tex: 'concrete' },
  'R-FLOOR-TERRA': { group: 'Floors', name: 'Terracotta tiles', color: '#B5684A', metalness: 0, roughness: 0.6, tex: 'tiles' },
  'R-FLOOR-WHITE': { group: 'Floors', name: 'White porcelain', color: '#EFEEEA', metalness: 0, roughness: 0.25, tex: 'tiles' },
};
for (const [k, v] of Object.entries(NEW_FINISHES)) FINISHES[k] ||= v;

export const GROUT = { '': 'Automatic', '#F2F2EE': 'White', '#CDCDCA': 'Light grey', '#969694': 'Grey', '#525456': 'Dark grey', '#232323': 'Black', '#C4B599': 'Beige', '#705743': 'Brown' };
export const FLOOR_DEFAULT = { on: true, pattern: 'straight', L: 1200, W: 190, g: 0.5, jointColor: '', angle: 45, rot: 0, align: true, origin: 'wall', ox: 0, oy: 0, expansion: 10, minEdge: 150, waste: 0, perBox: 2.2, price: 0, priceUnit: 'm2', labour: 0 };
export const SKIRT_DEFAULT = { on: true, profile: 'flat', h: 80, t: 16, mat: 'F-WHITE', doorGaps: true, stock: 2400, waste: 10, price: 0, side: 'a', off: 0, rise: 0 };
const PRESETS = {
  straight: { L: 1200, W: 190, g: 0.5 }, stagger50: { L: 1200, W: 190, g: 0.5 }, stagger33: { L: 1380, W: 193, g: 0.5 }, stack: { L: 1200, W: 200, g: 0.5 },
  grid: { L: 600, W: 600, g: 2 }, brick: { L: 600, W: 300, g: 2 }, diagonal: { L: 600, W: 600, g: 2 },
  herringbone: { L: 600, W: 100, g: 0.5 }, double: { L: 600, W: 90, g: 0.5 }, chevron: { L: 600, W: 120, g: 0.5, angle: 45 }, versailles: { L: 1000, W: 70, g: 1 },
  stagger25: { L: 1200, W: 190, g: 0.5 }, bookmatch: { L: 1200, W: 190, g: 0.5 }, ashlar: { L: 600, W: 300, g: 2 }, diag30: { L: 600, W: 600, g: 2 }, diag60: { L: 600, W: 600, g: 2 }, checker: { L: 600, W: 600, g: 2 },
  mosaic: { L: 50, W: 50, g: 2 }, random: { L: 600, W: 300, g: 2 }, quarter: { L: 600, W: 600, g: 1 }, hexagon: { L: 300, W: 300, g: 2 }, modular: { L: 600, W: 400, g: 2 }, basket: { L: 450, W: 150, g: 0.5 }, windmill: { L: 400, W: 200, g: 2 },
};
export const PROFILES = { flat: 'Flat', bevel: 'Bevelled top', round: 'Rounded top', stepped: 'Stepped', classic: 'Classic moulded', flat120: 'Flat tall', bullnose: 'Bullnose', ogee: 'Ogee', shadow: 'Shadow gap', alu: 'Aluminium profile', tile: 'Tile skirting', stone: 'Stone skirting' };
/** Polygon profiles: [depth from the wall, height] as fractions of thickness × height, and their usual size. */
export const PROFILE_SHAPES = {
  flat120: { h: 120, t: 18, pts: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  bullnose: { h: 100, t: 20, pts: [[0, 0], [1, 0], [1, 0.58], [0.98, 0.7], [0.92, 0.82], [0.82, 0.92], [0.7, 0.98], [0.58, 1], [0, 1]] },
  ogee: { h: 120, t: 22, pts: [[0, 0], [1, 0], [1, 0.52], [0.94, 0.6], [0.82, 0.68], [0.76, 0.76], [0.82, 0.84], [0.96, 0.91], [0.88, 0.97], [0.72, 1], [0, 1]] },
  shadow: { h: 100, t: 18, pts: [[0, 0], [1, 0], [1, 0.68], [0.68, 0.68], [0.68, 0.82], [0.94, 0.82], [0.94, 1], [0, 1]] },
  alu: { h: 60, t: 12, pts: [[0, 0], [1, 0], [1, 0.88], [0.82, 1], [0, 1]], mat: 'M-ALU' },
  tile: { h: 80, t: 10, pts: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  stone: { h: 100, t: 20, pts: [[0, 0], [1, 0], [1, 0.84], [0.92, 0.94], [0.8, 1], [0, 1]] },
};
const PROFILE_SIZES = { flat: [80, 16], bevel: [100, 18], round: [90, 18], stepped: [100, 20], classic: [140, 24] };
const SKIRT_MATS = () => [['floor', 'Same as the floor'], ['F-WHITE', 'White MDF'], ['R-PAINT-WHITE', 'Painted like the walls'], ...boardsIn('Fronts').filter((b) => b.code !== 'F-WHITE').map((b) => [b.code, b.name]), ['M-ALU', 'Aluminium'], ['M-STEEL', 'Stainless steel']];

// ---------------------------------------------------------------- room polygon
/** Closed loop of walls (room-side faces) with the largest area: { pts, walls } or null. */
export function roomPolygon(room) {
  const walls = room.walls || [];
  const near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 3; // template rooms start a wall 2 mm along at inside corners
  const seen = new Set();
  let best = null;
  for (const start of walls) {
    if (seen.has(start)) continue;
    const loop = [start];
    let cur = start;
    for (let k = 0; k < walls.length; k++) {
      const nx = walls.find((w) => w !== cur && near(w.a, cur.b));
      if (!nx || nx === start || loop.includes(nx)) { if (nx === start && loop.length >= 3) { loop.closed = true; } break; }
      loop.push(nx); cur = nx;
    }
    loop.forEach((w) => seen.add(w));
    if (!loop.closed) continue;
    const pts = loop.map((w) => [w.a[0], w.a[1]]);
    const area = Math.abs(FP.polyArea(pts));
    if (!best || area > best.area) best = { pts, walls: loop, area };
  }
  return best;
}

function wallsBBox(room) {
  const ps = (room.walls || []).flatMap((w) => [w.a, w.b]);
  if (!ps.length) return { min: [-1000, -4000], max: [5000, 0] };
  return { min: [Math.min(...ps.map((p) => p[0])), Math.min(...ps.map((p) => p[1]))], max: [Math.max(...ps.map((p) => p[0])), Math.max(...ps.map((p) => p[1]))] };
}

/** Pattern placement for a room: { origin, rot (total, deg), spec } */
export function placement(room, fp = room.floorPattern) {
  const walls = room.walls || [];
  const longest = walls.reduce((b, w) => (!b || wallFrame(w).L > wallFrame(b).L ? w : b), null);
  return placementCore(longest ? [longest.a, longest.b] : null, wallsBBox(room), fp);
}
/** Placement from a reference edge [a, b] (or none) and a bounding box. */
function placementCore(edge, bb, fp) {
  const spec = FP.normSpec(fp);
  const wallRot = fp.align !== false && edge ? (Math.atan2(edge[1][1] - edge[0][1], edge[1][0] - edge[0][0]) * 180) / Math.PI : 0;
  const rot = (Number(fp.rot) || 0) + wallRot + FP.baseAngle(spec);
  const base = fp.origin === 'center' || !edge ? [(bb.min[0] + bb.max[0]) / 2, (bb.min[1] + bb.max[1]) / 2] : [edge[0][0], edge[0][1]];
  const originFor = (ox, oy) => { const c = Math.cos(rot * DEG), s = Math.sin(rot * DEG); return [base[0] + ox * c - oy * s, base[1] + ox * s + oy * c]; };
  return { origin: originFor(Number(fp.ox) || 0, Number(fp.oy) || 0), originFor, rot, spec };
}

function lookFor(room) {
  const a = appearance(room.floorMat);
  return { base: a.color || '#C29A6B', look: FP.lookOf(a.tex) };
}

// ---------------------------------------------------------------- texture provider ('pat:' types)
const parsed = new Map();
const parse = (type) => {
  let o = parsed.get(type);
  if (!o) { o = JSON.parse(type.slice(4)); parsed.set(type, o); if (parsed.size > 400) parsed.delete(parsed.keys().next().value); }
  return o;
};
REGISTRY.textures ||= {};
REGISTRY.textures.pat = {
  normalStrength: 0.9,
  image(type) {
    const { i } = parse(type);
    const sz = FP.imageSize(i), img = { ...i };
    return { key: JSON.stringify(i), width: sz.width, height: sz.height, pixel: (x, y) => FP.shade(img, ((x + 0.5) / sz.width) * sz.Px, (1 - (y + 0.5) / sz.height) * sz.Py) };
  },
  matrix: (type) => parse(type).m,
};

function texKey(room, prim) {
  const P = placement(room);
  const { base, look } = lookFor(room);
  const i = FP.imageSpec(P.spec, base, look);
  const m = FP.uvMatrix(prim.min, prim.size, P.origin, P.rot, FP.period(P.spec)).map((v) => Math.round(v * 1e9) / 1e9);
  return 'pat:' + JSON.stringify({ i, m });
}

// ---------------------------------------------------------------- floor & skirting prims
// ---------------------------------------------------------------- floor areas (room + free areas with holes)
const bboxOf = (pts) => ({ min: [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1]))], max: [Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))] });
const longestEdge = (pts) => pts.reduce((b, p, i) => { const q = pts[(i + 1) % pts.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); return !b || L > b.L ? { a: p, b: q, L } : b; }, null);
/**
 * Every floor area of the room: the closed room outline (holes = room.floorHoles) and the free areas
 * drawn by hand (room.floorZones: { id, name, pts, holes, mat, fp }). Each has its own pattern.
 */
export function floorAreas(room) {
  const out = [], poly = roomPolygon(room);
  if (poly) out.push({ id: 'room', name: 'Whole room', pts: poly.pts, holes: room.floorHoles || [], fp: { ...FLOOR_DEFAULT, ...(room.floorPattern || {}) }, mat: room.floorMat, room: true, perimeter: poly.walls.reduce((a, w) => a + wallFrame(w).L, 0) });
  for (const z of room.floorZones || []) if (z.pts?.length > 2) out.push({ id: z.id, name: z.name || 'Floor area', pts: z.pts, holes: z.holes || [], fp: { ...FLOOR_DEFAULT, on: false, ...(z.fp || {}) }, mat: z.mat || room.floorMat, zone: z, perimeter: z.pts.reduce((a, p, i) => { const q = z.pts[(i + 1) % z.pts.length]; return a + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0) });
  return out;
}
/** Pattern placement for a free area: along its longest edge, from that edge's start (or the centre). */
export function areaPlacement(room, area, fp = area.fp) {
  if (area.room) return placement(room, fp);
  const e = longestEdge(area.pts), bb = bboxOf(area.pts);
  return placementCore(e ? [e.a, e.b] : null, bb, fp);
}
/** Texture matrix for a flat prism floor whose uv = model mm × 0.001 (no box seed). */
export function planarMatrix(origin, rotDeg, [Px, Py]) {
  const th = rotDeg * DEG, co = Math.cos(th), si = Math.sin(th);
  return [(1000 * co) / Px, (1000 * si) / Px, -(co * origin[0] + si * origin[1]) / Px, (-1000 * si) / Py, (1000 * co) / Py, -(-si * origin[0] + co * origin[1]) / Py, 0, 0, 1].map((v) => Math.round(v * 1e9) / 1e9);
}
function planarTexKey(room, area) {
  const P = areaPlacement(room, area), a = appearance(area.mat), i = FP.imageSpec(P.spec, a.color || '#C29A6B', FP.lookOf(a.tex));
  return 'pat:' + JSON.stringify({ i, m: planarMatrix(P.origin, P.rot, FP.period(P.spec)) });
}

export const PIECE_LIMIT = 5000, PREVIEW_LIMIT = 1200;
const hashN = (n) => { let h = Math.imul(n ^ 0x9e3779b9, 2654435761); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
/**
 * Real pieces of an area (one prism per plank / tile, clipped to the outline minus the holes) in the
 * piece's own frame, so a photo texture spans exactly one piece. Returns { pieces, proxy, count };
 * above `limit` pieces it gives up (proxy) and the floor falls back to the pattern texture.
 */
export function realPieces(room, area, { limit = PIECE_LIMIT, thick = 8 } = {}) {
  const P = areaPlacement(room, area), s = P.spec, g = s.g, th = P.rot * DEG, co = Math.cos(th), si = Math.sin(th);
  const Q = area.pts.map((p) => FP.toPattern(p, P.origin, P.rot)), HQ = (area.holes || []).map((h) => h.map((p) => FP.toPattern(p, P.origin, P.rot)));
  const mn = [Math.min(...Q.map((p) => p[0])), Math.min(...Q.map((p) => p[1]))], mx = [Math.max(...Q.map((p) => p[0])), Math.max(...Q.map((p) => p[1]))];
  const a = appearance(area.mat), photo = !!a.image, pieces = [];
  let n = 0;
  for (const pc of FP.piecesIn(s, mn, mx)) {
    const xs = pc.poly.map((p) => p[0]), ys = pc.poly.map((p) => p[1]);
    if (Math.max(...xs) < mn[0] || Math.min(...xs) > mx[0] || Math.max(...ys) < mn[1] || Math.min(...ys) > mx[1]) continue;
    const cell = g > 0 ? FP.insetPoly(pc.poly, g / 2) : pc.poly, inter = FP.clipConvex(Q, cell);
    if (inter.length < 3 || Math.abs(FP.polyArea(inter)) < 1) continue;
    const parts = HQ.length ? FP.polyMinus(inter, HQ) : [inter];
    if (!parts.length) continue;
    if (++n > limit) return { pieces: [], proxy: true, count: n };
    const fu = pc.frame[0], f1 = pc.frame[1], fv = [-fu[1], fu[0]], dot = (p, f) => (p[0] - pc.origin[0]) * f[0] + (p[1] - pc.origin[1]) * f[1];
    const o = cell.reduce((b, p) => (dot(p, fu) + dot(p, f1) < dot(b, fu) + dot(b, f1) ? p : b), cell[0]);
    const loc = (q) => [Math.round(((q[0] - o[0]) * fu[0] + (q[1] - o[1]) * fu[1]) * 10) / 10, Math.round(((q[0] - o[0]) * fv[0] + (q[1] - o[1]) * fv[1]) * 10) / 10];
    const cl = cell.map(loc), len = Math.max(1, Math.max(...cl.map((p) => p[0])) - Math.min(...cl.map((p) => p[0]))), wid = Math.max(1, Math.max(...cl.map((p) => p[1])) - Math.min(...cl.map((p) => p[1])));
    const W0 = [P.origin[0] + co * o[0] - si * o[1], P.origin[1] + si * o[0] + co * o[1]], ang = Math.atan2(si * fu[0] + co * fu[1], co * fu[0] - si * fu[1]) / DEG;
    const tone = Math.round((0.86 + 0.04 * Math.floor(hashN(n * 31 + 7) * 5)) * 100) / 100;
    const full = parts.length === 1 && Math.abs(FP.polyArea(parts[0])) / Math.abs(FP.polyArea(cell)) >= 0.9995;
    for (const part of parts) pieces.push({ t: 'prism', axis: 'z', code: `FP${n}${parts.length > 1 ? `-${pieces.length}` : ''}`, label: full ? 'Floor piece' : 'Floor piece (cut)', role: 'Floor', tag: 'Room', pts: part.map(loc), z: -thick, depth: thick, pos: [Math.round(W0[0] * 10) / 10, Math.round(W0[1] * 10) / 10, 0], rotZ: Math.round(ang * 1e4) / 1e4, mat: area.mat, darken: tone, uv: photo ? [(a.mm || 600) / (1000 * len), (a.mm || 600) / (1000 * wid)] : [0.001, 0.001] });
  }
  return { pieces, proxy: false, count: n };
}
const lastProxy = new Map(); // area id → piece count when real pieces fell back to the texture

ROOM_HOOKS.floor = (room, floor) => {
  const areas = floorAreas(room), main = areas.find((a) => a.room), pat = room.floorPattern?.on ? room.floorPattern : null;
  if (!main && !pat && !areas.length) return null;
  const out = [];
  lastProxy.clear();
  const real = (A) => A.fp.on && A.fp.build === 'pieces' ? (() => { const r = realPieces(room, A, { thick: Math.max(2, Number(A.fp.thick) || 8) }); if (r.proxy) lastProxy.set(A.id, r.count); return r.proxy ? null : r; })() : null;
  if (main) {
    const R = real(main), T = R ? Math.max(2, Number(main.fp.thick) || 8) : 0, base = R ? { mat: main.fp.jointColor || '#9a9894' } : {};
    // plain rim around and under the walls, 1 mm lower, then the room-shaped floor on top
    out.push({ ...floor, code: 'FLOOR-RIM', label: 'Floor', min: [floor.min[0], floor.min[1], -21], size: [floor.size[0], floor.size[1], 20] });
    if (main.holes.length && !R) {
      const bb = bboxOf(main.pts);
      const p = { ...floor, t: 'prism', axis: 'z', code: 'FLOOR-1', pts: main.pts, holes: main.holes, z: -20, depth: 20, uv: [0.001, 0.001], min: [bb.min[0], bb.min[1], -20], size: [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], 20] };
      if (pat) p.tex = planarTexKey(room, main);
      out.push(p);
    } else {
      FP.rectCover(main.pts).forEach((r, k) => {
        const x0 = Math.round(r[0]), y0 = Math.round(r[1]), x1 = Math.round(r[2]), y1 = Math.round(r[3]);
        if (x1 - x0 >= 1 && y1 - y0 >= 1) out.push({ ...floor, ...base, code: `FLOOR-${k + 1}`, min: [x0, y0, -20], size: [x1 - x0, y1 - y0, 20 - T] });
      });
      if (pat && !R) for (const p of out) if (p.code !== 'FLOOR-RIM') p.tex = texKey(room, p);
    }
    if (R) out.push(...R.pieces);
  } else out.push(floor);
  if (!main && pat && out[0] === floor) floor.tex = texKey(room, floor);
  // free areas: a slab 1 mm above the room floor, with its own finish and pattern
  for (const A of areas.filter((x) => x.zone)) {
    const bb = bboxOf(A.pts), R = real(A), T = R ? Math.max(2, Number(A.fp.thick) || 8) : 0;
    const p = { t: 'prism', axis: 'z', code: `FZONE-${A.id}`, label: A.name, role: 'Floor', tag: 'Room', pts: A.pts, holes: A.holes.length ? A.holes : undefined, z: -20, depth: 21 - T, uv: [0.001, 0.001], mat: R ? A.fp.jointColor || '#9a9894' : A.mat, min: [bb.min[0], bb.min[1], -20], size: [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], 21 - T], zoneId: A.id };
    if (A.fp.on && !R) p.tex = planarTexKey(room, A);
    out.push(p);
    if (R) out.push(...R.pieces.map((q) => ({ ...q, z: 1 - T, code: `${A.id}-${q.code}`, zoneId: A.id })));
  }
  return out;
};
/** Areas whose real pieces fell back to the pattern texture at the last build: [[id, count]]. */
export const proxyAreas = () => [...lastProxy.entries()];
// L / U rooms: the ceiling follows the closed room outline too (not the walls' bounding box)
ROOM_HOOKS.ceiling = (room, ceil) => {
  const poly = roomPolygon(room);
  if (!poly) return null;
  const out = [];
  FP.rectCover(poly.pts).forEach((r, k) => {
    const x0 = Math.round(r[0]), y0 = Math.round(r[1]), x1 = Math.round(r[2]), y1 = Math.round(r[3]);
    if (x1 - x0 >= 1 && y1 - y0 >= 1) out.push({ ...ceil, code: `CEILING-${k + 1}`, min: [x0, y0, ceil.min[2]], size: [x1 - x0, y1 - y0, ceil.size[2]] });
  });
  return out.length ? out : null;
};

const next = (walls, w) => walls.find((o) => o !== w && Math.hypot(o.a[0] - w.b[0], o.a[1] - w.b[1]) < 1);
const prev = (walls, w) => walls.find((o) => o !== w && Math.hypot(o.b[0] - w.a[0], o.b[1] - w.a[1]) < 1);
const cross = (f, g) => f.u[0] * g.u[1] - f.u[1] * g.u[0];

/**
 * Skirting runs: [{ wall?, path?, a, u, n, ang, s0, s1, len, flip, base }] along every wall (side A = the
 * room face, side B = the other face of the wall) with door gaps removed and outside corners closed,
 * plus the free skirting paths drawn with the path tool (profile on the left of travel for A, right for B).
 */
export function skirtingRuns(room, sk = room.skirting) {
  const walls = room.walls || [], out = [], B = sk.side === 'b', T = (sk.t || 16) + (sk.off || 0);
  for (const w of walls) {
    const f = wallFrame(w), nw = next(walls, w), pw = prev(walls, w);
    let s0 = 0, s1 = f.L;
    if (!B) {
      if (nw && cross(f, wallFrame(nw)) > 1e-6) s1 += T; // outside corner (room turns left): close the corner
      if (pw && cross(wallFrame(pw), f) > 1e-6) s0 -= T;
    } else {
      const c1 = nw ? cross(f, wallFrame(nw)) : 0, c0 = pw ? cross(wallFrame(pw), f) : 0; // the outer face is longer at the room's inside corners
      if (c1 < -1e-6) s1 += w.t + T; else if (c1 > 1e-6) s1 -= nw.t;
      if (c0 < -1e-6) s0 -= w.t + T; else if (c0 > 1e-6) s0 += pw.t;
    }
    let iv = [[s0, s1]];
    if (sk.doorGaps !== false) for (const o of (room.openings || []).filter((x) => x.wall === w.id && (x.sill || 0) < sk.h + (sk.rise || 0))) {
      const a = o.at, b = o.at + o.w;
      iv = iv.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q]] : [[p, Math.min(q, a)], [Math.max(p, b), q]].filter(([x, y]) => y - x > 1)));
    }
    // spans kept free (behind the units the kitchen wizard stood against this wall): sk.skip = [{ wall, a, b }]
    if (!B) for (const k of (sk.skip || []).filter((x) => x.wall === w.id)) iv = iv.flatMap(([p, q]) => (k.b <= p || k.a >= q ? [[p, q]] : [[p, Math.min(q, k.a)], [Math.max(p, k.b), q]].filter(([x, y]) => y - x > 1)));
    for (const [a, b] of iv) out.push({ wall: w, a: w.a, u: f.u, n: f.n, ang: f.angle, s0: a, s1: b, len: b - a, flip: B, base: B ? w.t : 0 });
  }
  for (const P of room.skirtPaths || []) {
    const pts = P.pts || [], n = pts.length, segs = P.closed ? n : n - 1;
    const dir = (i) => { const p = pts[i % n], q = pts[(i + 1) % n], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / L, (q[1] - p[1]) / L, L]; };
    for (let i = 0; i < segs; i++) {
      const [ux, uy, L] = dir(i), turn = (j) => { const d0 = dir(j), d1 = dir(j + 1); return d0[0] * d1[1] - d0[1] * d1[0]; };
      const sideSign = B ? 1 : -1; // profile on the left (A) closes corners where the path turns right
      let s0 = 0, s1 = L;
      if (i < segs - 1 || P.closed) { if (turn(i) * sideSign > 1e-6) s1 += T; }
      if (i > 0 || P.closed) { if (turn(i - 1 + n) * sideSign > 1e-6) s0 -= T; }
      out.push({ path: P, a: pts[i], u: [ux, uy], n: [-uy, ux], ang: (Math.atan2(uy, ux) * 180) / Math.PI, s0, s1, len: s1 - s0, flip: !B, base: 0 });
    }
  }
  return out;
}

function skirtingPrims(room) {
  const sk = room.skirting;
  if (!sk?.on) return [];
  const S = { ...SKIRT_DEFAULT, ...sk }, H = Math.max(10, S.h), T = Math.max(4, S.t), off = Number(S.off) || 0, rise = Number(S.rise) || 0;
  const shape = PROFILE_SHAPES[S.profile], mat = S.mat === 'floor' ? room.floorMat : S.mat === 'profile' ? shape?.mat || 'M-ALU' : S.mat;
  const prims = [];
  for (const [k, run] of skirtingRuns(room, S).entries()) {
    const len = run.len, s0 = run.s0, id = run.wall?.id || `SP${room.skirtPaths.indexOf(run.path) + 1}`, code = (c) => `${id}-SK${Math.round(s0)}-${k}-${c}`;
    // y is measured off the reference face, negative = towards the skirting side; side B / paths mirror it
    const Y = (y) => (run.flip ? run.base - (y - off) : y - off);
    const at = (s, y, z) => [run.a[0] + run.u[0] * s + run.n[0] * Y(y), run.a[1] + run.u[1] * s + run.n[1] * Y(y), z + rise];
    const base = { tag: 'Room', role: 'Skirting', label: 'Skirting', wallId: run.wall && !run.flip ? run.wall.id : undefined, // side B stays visible when the wall is cut away
      mat, pos: [run.a[0], run.a[1], 0], rotZ: run.ang };
    if (shape) { // polygon profile extruded along the run (local x = away from the wall, y = along the run)
      const pts = shape.pts.map(([t, z]) => [Math.round(t * T * 10) / 10, Math.round(z * H * 10) / 10]), p0 = at(run.flip ? s0 + len : s0, 0, 0);
      prims.push({ ...base, t: 'prism', code: code('P'), pts, y: 0, depth: len, pos: p0, rotZ: run.flip ? run.ang + 90 : run.ang - 90, min: [0, 0, 0], size: [T, len, H] });
      continue;
    }
    const B = (c, y0, y1, z0, z1) => { const a = Y(y0), b = Y(y1); prims.push({ ...base, t: 'box', code: code(c), min: [s0, Math.min(a, b), z0 + rise], size: [len, Math.abs(b - a), z1 - z0] }); };
    const roundAt = (c, y, z, r) => { const m = at(s0 + len / 2, y, z); const { pos, ...rest } = base; prims.push({ ...rest, t: 'cyl', code: code(c), c: [m[0] - len / 2, m[1], m[2]], r, len, axis: 'x', segments: 16 }); };
    const p = S.profile;
    if (p === 'bevel') {
      const c = Math.min(T / 2, H / 3), s = c * Math.SQRT2;
      B('A', -T, 0, 0, H - c); B('B', -(T - c), 0, H - c, H);
      prims.push({ ...base, t: 'box', code: code('C'), pos: at(s0, -(T - c), H - c), rotX: run.flip ? -45 : 45, min: [0, -s / 2, -s / 2], size: [len, s, s] });
    } else if (p === 'round') {
      const r = Math.min(T * 0.75, H / 3);
      B('A', -T, 0, 0, H - r); B('B', -(T - r), 0, H - r, H); roundAt('R', -(T - r), H - r, r);
    } else if (p === 'stepped') {
      B('A', -T, 0, 0, H * 0.6); B('B', -T * 0.65, 0, H * 0.6, H);
    } else if (p === 'classic') {
      B('A', -T, 0, 0, H * 0.45); B('B', -T * 0.8, 0, H * 0.45, H * 0.75); B('C', -T * 0.55, 0, H * 0.75, H - T * 0.2); roundAt('R', -T * 0.35, H - T * 0.2, T * 0.2);
    } else B('A', -T, 0, 0, H);
  }
  return prims;
}
ROOM_HOOKS.extras.push(skirtingPrims);

/** Skirting quantities. */
export function skirtingStats(room) {
  const sk = { ...SKIRT_DEFAULT, ...(room.skirting || {}) };
  const runs = skirtingRuns(room, sk);
  const total = runs.reduce((a, r) => a + r.len, 0);
  const walls = room.walls || [];
  let inner = 0, outer = 0;
  for (const w of walls) { const nw = next(walls, w); if (!nw) continue; const c = cross(wallFrame(w), wallFrame(nw)); if (c < -1e-6) inner++; else if (c > 1e-6) outer++; }
  if (sk.side === 'b') [inner, outer] = [outer, inner];
  for (const P of room.skirtPaths || []) { const n = P.pts.length; inner += Math.max(0, (P.closed ? n : n - 2)); }
  const gaps = sk.doorGaps !== false ? (room.openings || []).filter((o) => (o.sill || 0) < sk.h + (sk.rise || 0)).length : 0;
  const ends = gaps * 2 + (room.skirtPaths || []).filter((P) => !P.closed).length * 2;
  const bars = Math.ceil((total * (1 + (sk.waste || 0) / 100)) / Math.max(500, sk.stock || 2400) - 1e-9);
  return { runs, total, inner, outer, ends, bars, cost: (total / 1000) * (sk.price || 0), sk, paths: (room.skirtPaths || []).length };
}

/** Floor quantities for one floor area (see floorAreas). */
export function areaStats(room, area, fp = area.fp) {
  const f = { ...FLOOR_DEFAULT, ...fp }, P = areaPlacement(room, area, f);
  return { area, P, fp: f, ...FP.layoutStats(area.pts, P.spec, { origin: P.origin, rot: P.rot, expansion: f.expansion, manualWaste: f.waste, perBox: f.perBox, price: f.price, priceUnit: f.priceUnit, labour: f.labour, minEdge: f.minEdge, holes: area.holes }), perimeter: area.perimeter };
}
/** Floor quantities for the current room (null without a closed room). */
export function floorStats(room) {
  const poly = roomPolygon(room);
  if (!poly) return null;
  const main = floorAreas(room).find((a) => a.room);
  return { poly, ...areaStats(room, main, { ...FLOOR_DEFAULT, ...(room.floorPattern || {}) }) };
}
/** Quantities of the free floor areas: [{ area, …stats }]. */
export const zoneStats = (room) => floorAreas(room).filter((a) => a.zone).map((a) => areaStats(room, a));

// ---------------------------------------------------------------- preview (plan of the room, true pattern)
export function previewCanvas(room, fp, sizePx = 440, area = null) {
  const A = area || floorAreas(room).find((a) => a.room);
  const pts = A?.pts || (() => { const b = wallsBBox(room); return [[b.min[0], b.min[1]], [b.max[0], b.min[1]], [b.max[0], b.max[1]], [b.min[0], b.max[1]]]; })();
  const holes = A?.holes || [];
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const mn = [Math.min(...xs), Math.min(...ys)], mx = [Math.max(...xs), Math.max(...ys)];
  const sc = Math.min((sizePx - 20) / (mx[0] - mn[0] || 1), (sizePx * 0.72 - 20) / (mx[1] - mn[1] || 1));
  const W = Math.round((mx[0] - mn[0]) * sc + 20), H = Math.round((mx[1] - mn[1]) * sc + 20);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'), img = g.createImageData(W, H);
  const room2 = { ...room, floorPattern: fp };
  const A2 = A ? { ...A, fp } : { id: 'room', room: true, pts, holes: [], fp };
  const P = areaPlacement(room2, A2, fp), a = appearance(A?.zone ? A.mat : room.floorMat), ispec = FP.imageSpec(P.spec, a.color || '#C29A6B', FP.lookOf(a.tex));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const wx = mn[0] + (x + 0.5 - 10) / sc, wy = mx[1] - (y + 0.5 - 10) / sc;
    const i = (y * W + x) * 4;
    if (!FP.pointInPoly([wx, wy], pts) || holes.some((h) => FP.pointInPoly([wx, wy], h))) { img.data[i + 3] = 0; continue; }
    const q = FP.toPattern([wx, wy], P.origin, P.rot), col = FP.shade(ispec, q[0], q[1]);
    img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const X = (p) => (p[0] - mn[0]) * sc + 10, Y = (p) => (mx[1] - p[1]) * sc + 10;
  const loop = (l) => { g.beginPath(); l.forEach((p, k) => (k ? g.lineTo(X(p), Y(p)) : g.moveTo(X(p), Y(p)))); g.closePath(); g.stroke(); };
  // real pieces: outlines of the first PREVIEW_LIMIT pieces
  if (fp.build === 'pieces' && A) {
    const R = realPieces(room2, A2, { limit: PREVIEW_LIMIT });
    g.strokeStyle = 'rgba(30,30,30,.55)'; g.lineWidth = 0.8;
    for (const pc of R.pieces) { const co = Math.cos(pc.rotZ * DEG), si = Math.sin(pc.rotZ * DEG); loop(pc.pts.map(([u, v]) => [pc.pos[0] + u * co - v * si, pc.pos[1] + u * si + v * co])); }
    if (R.proxy) { g.fillStyle = '#d9480f'; g.font = '12px sans-serif'; g.fillText(`Preview shows the first ${PREVIEW_LIMIT} pieces`, 12, H - 8); }
  }
  g.strokeStyle = '#333'; g.lineWidth = 2;
  loop(pts);
  for (const h of holes) loop(h);
  // origin marker and plank direction
  const ox = X(P.origin), oy = Y(P.origin), ang = P.rot * DEG;
  g.strokeStyle = '#d9480f'; g.fillStyle = '#d9480f'; g.lineWidth = 2;
  g.beginPath(); g.arc(ox, oy, 4, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + Math.cos(ang) * 40, oy - Math.sin(ang) * 40); g.stroke();
  return c;
}

// ---------------------------------------------------------------- dialog
const num = (k, label, v, extra = '') => `<label class="f"><span>${label}</span><input type="number" data-fp="${k}" value="${v ?? ''}" ${extra}/></label>`;
const numS = (k, label, v, extra = '') => `<label class="f"><span>${label}</span><input type="number" data-sk="${k}" value="${v ?? ''}" ${extra}/></label>`;
const opt = (v, l, cur) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`;
const sizeLabels = (p) => (p === 'versailles' ? ['Panel size', 'Strip width'] : p === 'quarter' ? ['Square size', 'Square size'] : p === 'hexagon' ? ['Hexagon width', 'Hexagon width'] : FP.PATTERNS[p]?.tile ? ['Tile length', 'Tile width'] : ['Plank length', 'Plank width']);

function statsHTML(room, area, fp, sk, mat) {
  const r2 = { ...room, skirting: sk }, ss = skirtingStats(r2), cur = fp.priceUnit === 'box' ? '€/box' : fp.priceUnit === 'piece' ? '€/piece' : '€/m²';
  if (!area) return `<p class="hint">Close the walls into a room, or draw a floor area, to get floor quantities (the pattern still shows on the floor).</p>`;
  const st = areaStats(area.room ? { ...r2, floorPattern: fp } : r2, { ...area, mat }, fp);
  return `<div class="stats">
    <div class="stat"><b>${fmt(st.net, 2)} m²</b><span>Net floor area${area.holes.length ? ` (${area.holes.length} hole${area.holes.length > 1 ? 's' : ''} out)` : ''}</span></div>
    <div class="stat"><b>${st.full} + ${st.cut}</b><span>Full + cut pieces</span></div>
    <div class="stat"><b>${fmt(st.waste, 1)} %</b><span>Waste${st.waste > st.autoWaste + 0.01 ? ' (manual)' : ''}</span></div>
    <div class="stat"><b>${fmt(st.required, 2)} m²</b><span>To order${st.boxes ? ` · ${st.boxes} boxes` : ''}</span></div>
    <div class="stat"><b>${fmt(ss.total / 1000, 2)} m</b><span>Skirting · ${ss.bars} lengths</span></div>
    <div class="stat"><b>€ ${fmt(st.total + ss.cost, 2)}</b><span>Floor ${cur} + labour + skirting</span></div></div>
    ${st.minEdgeWarn ? `<p class="hint" style="color:var(--danger)">Smallest cut piece is ${st.minCut} mm — below the ${fp.minEdge} mm minimum. Try another start offset.</p>` : ''}
    ${st.proxy ? '<p class="hint" style="color:var(--danger)">Very many pieces — the waste is the typical value for this pattern.</p>' : ''}
    ${fp.build === 'pieces' && st.touched > PIECE_LIMIT ? `<p class="hint" style="color:var(--danger)">${st.touched} pieces — more than ${PIECE_LIMIT}, so the 3D view shows the pattern texture instead of real pieces (the quantities stay exact).</p>` : ''}`;
}

/** Preset options grouped by category (own presets first). */
function presetOptions(cur) {
  const mine = customPresets(), groups = [['My presets', mine], ...FLOOR_CATS.map((c) => [c, FLOOR_PRESETS.filter((p) => p.cat === c)])].filter(([, l]) => l.length);
  return groups.map(([c, l]) => `<optgroup label="${esc(c)}">${l.map((p) => opt(p.id, `${p.name}${p.price ? ` · ${p.price} €/m²` : ''}`, cur)).join('')}</optgroup>`).join('');
}
const newId = (p) => `${p}${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
/** Draw a free floor area, a hole, or a skirting path with the pick tool, then reopen Floor Studio. */
function drawFor(app, what, work) {
  const M = app.model, again = () => floorStudio(app, work);
  app.closeModal();
  const titles = { area: 'Floor area: click the corners', area4: 'Floor area: click 4 corners', hole: 'Hole: click its corners inside the area', path: 'Skirting path: click along the wall' };
  pickPolygon(app, {
    title: titles[what], min: what === 'path' ? 2 : 3, max: what === 'area4' ? 4 : Infinity, closed: what !== 'path', plane: 0,
    onCancel: again,
    onDone: (pts, z, closed) => {
      if (what !== 'path' && !FP.isSimple(pts)) { app.toast('The outline crosses itself — draw it again.'); return again(); }
      if (what === 'hole') {
        const A = floorAreas(M.room).find((a) => a.id === work.areaId);
        if (!A || !pts.every((p) => FP.pointInPoly(p, A.pts))) { app.toast('A hole must lie inside the floor area.'); return again(); }
        M.op('Floor hole', () => M.updateRoom((r) => { if (A.room) (r.floorHoles ||= []).push(pts); else r.floorZones.find((x) => x.id === A.id).holes.push(pts); }));
      } else if (what === 'path') {
        M.op('Skirting path', () => M.updateRoom((r) => { (r.skirtPaths ||= []).push({ id: newId('SP'), pts, closed: !!closed }); r.skirting = { ...SKIRT_DEFAULT, ...work.sk, on: true }; }));
        work.sk.on = true;
      } else {
        const id = newId('FZ'), n = (M.room.floorZones || []).length + 1;
        M.op('Floor area', () => M.updateRoom((r) => { (r.floorZones ||= []).push({ id, name: `Floor area ${n}`, pts: FP.polyArea(pts) < 0 ? pts.reverse() : pts, holes: [], mat: work.mat || r.floorMat, fp: { ...FLOOR_DEFAULT, on: false } }); }));
        app._fsArea = id;
        return floorStudio(app);
      }
      again();
    },
  });
}
function floorStudio(app, work) {
  const M = app.model, room = M.room;
  const areas = floorAreas(room), areaId = work?.areaId ?? app._fsArea ?? 'room';
  const area = areas.find((a) => a.id === areaId) || areas[0] || null, zone = area?.zone;
  const fp = work?.fp || { ...FLOOR_DEFAULT, ...((zone ? zone.fp : room.floorPattern) || {}), on: true };
  const sk = work?.sk || { ...SKIRT_DEFAULT, ...(room.skirting || {}) };
  if (!work && !room.skirting) sk.on = !!roomPolygon(room);
  let mat = work?.mat || (zone ? area.mat : room.floorMat);
  const W = () => ({ areaId: area?.id, fp, sk, mat });
  const reopen = (m = mat) => { mat = m; floorStudio(app, W()); };
  const floors = Object.entries(FINISHES).filter(([, f]) => f.group === 'Floors');
  const photos = (paletteGroups().get('My materials') || []).filter((m) => appearance(m.key).image).map((m) => [m.key, `${m.name} (photo)`]); // your own photo materials
  const [lL, lW] = sizeLabels(fp.pattern);
  const paths = (room.skirtPaths || []).length;
  const body = app.modal('Floor Studio', `<div class="fs-wrap" style="display:grid;grid-template-columns:minmax(300px,1fr) minmax(320px,460px);gap:16px">
    <div>
      <div class="fields">
        <label class="f span"><span>Floor area</span><select data-fs-area>${areas.map((a) => opt(a.id, a.room ? 'Whole room' : a.name, area?.id)).join('') || '<option value="">Room floor</option>'}</select></label>
        <div class="f span"><div class="btn-row" style="padding:0"><button class="btn" data-fs-draw="area">Draw a floor area…</button><button class="btn" data-fs-draw="area4">4-point area…</button>${area ? '<button class="btn" data-fs-draw="hole">Cut a hole…</button>' : ''}${area?.holes.length ? `<button class="btn" data-fs-noholes>Remove holes (${area.holes.length})</button>` : ''}${zone ? '<button class="btn danger" data-fs-zdel>Delete this area</button>' : ''}</div></div>
        <label class="f span"><span>Preset</span><select data-fs-preset><option value="">— choose a floor preset —</option>${presetOptions(fp.preset)}</select></label>
        <div class="f span"><div class="btn-row" style="padding:0"><button class="btn" data-fs-save>Save as preset…</button>${presetById(fp.preset)?.cat === 'My presets' ? '<button class="btn" data-fs-del>Delete preset</button>' : ''}<button class="btn" data-fs-export>Export my presets</button><button class="btn" data-fs-import>Import presets…</button></div></div>
        <label class="f span"><span>Floor finish</span><select data-room-mat>${[...floors.map(([k, f]) => [k, f.name]), ...photos].map(([k, l]) => opt(k, l, mat)).join('')}</select></label>
        <label class="f span"><span>Pattern</span><select data-fp="pattern">${Object.entries(FP.PATTERNS).map(([k, p]) => opt(k, p.label, fp.pattern)).join('')}</select></label>
        ${num('L', lL, fp.L, 'min="20" step="10"')}${['quarter', 'hexagon'].includes(fp.pattern) ? '' : num('W', lW, fp.W, 'min="10" step="5"')}
        <label class="f"><span>Size preset</span><select data-fs-size><option value="">${fp.L}×${fp.W}</option>${(SIZE_PRESETS[fp.pattern] || []).map(([a, b]) => opt(`${a}x${b}`, `${a}×${b}`, '')).join('')}</select></label>
        ${num('g', 'Joint / grout (mm)', fp.g, 'min="0" step="0.5"')}
        <label class="f"><span>Joint colour</span><select data-fp="jointColor">${Object.entries(GROUT).map(([k, l]) => opt(k, l, fp.jointColor)).join('')}</select></label>
        ${fp.pattern === 'chevron' ? num('angle', 'Chevron angle °', fp.angle, 'min="20" max="70" step="5"') : ''}
        ${num('rot', 'Rotation °', fp.rot, 'step="5"')}
        <div class="f"><span>Quick angle</span><div class="btn-row" style="padding:0">${[0, 45, 90, -45].map((a) => `<button class="btn" data-rot="${a}">${a}°</button>`).join('')}</div></div>
        <label class="check"><input type="checkbox" data-fp="align" ${fp.align !== false ? 'checked' : ''}/> ${zone ? 'Along the longest edge' : 'Along the longest wall'}</label>
        <label class="f"><span>Start from</span><select data-fp="origin">${opt('wall', zone ? 'Start of the longest edge' : 'Start of the longest wall', fp.origin)}${opt('center', zone ? 'Centre of the area' : 'Room centre', fp.origin)}</select></label>
        ${num('ox', 'Start offset along (mm)', fp.ox, 'step="10"')}${num('oy', 'Start offset across (mm)', fp.oy, 'step="10"')}
        ${num('expansion', 'Expansion gap at walls', fp.expansion, 'min="0" step="1"')}${num('minEdge', 'Smallest cut allowed', fp.minEdge, 'min="0" step="10"')}
        <label class="f"><span>Floor in 3D</span><select data-fp="build">${opt('texture', 'Pattern texture (fast)', fp.build || 'texture')}${opt('pieces', 'Real pieces (one texture per piece)', fp.build)}</select></label>
        ${fp.build === 'pieces' ? num('thick', 'Piece thickness', fp.thick ?? 8, 'min="2" max="40" step="1"') : ''}
      </div>
      <div class="wiz-section">Costing</div>
      <div class="fields">
        ${num('waste', 'Extra waste % (minimum)', fp.waste, 'min="0" step="1"')}${num('perBox', 'm² per box', fp.perBox, 'min="0" step="0.01"')}
        ${num('price', 'Price', fp.price, 'min="0" step="0.5"')}
        <label class="f"><span>Price per</span><select data-fp="priceUnit">${opt('m2', 'm²', fp.priceUnit)}${opt('box', 'Box', fp.priceUnit)}${opt('piece', 'Piece', fp.priceUnit)}</select></label>
        ${num('labour', 'Laying €/m²', fp.labour, 'min="0" step="0.5"')}
      </div>
      <div class="wiz-section">Skirting</div>
      <div class="fields">
        <label class="check"><input type="checkbox" data-sk="on" ${sk.on ? 'checked' : ''}/> Skirting boards</label>
        <label class="check"><input type="checkbox" data-sk="doorGaps" ${sk.doorGaps !== false ? 'checked' : ''}/> Leave gaps at doors</label>
        <label class="f"><span>Profile</span><select data-sk="profile">${Object.entries(PROFILES).map(([k, l]) => opt(k, l, sk.profile)).join('')}</select></label>
        <label class="f"><span>Material</span><select data-sk="mat">${SKIRT_MATS().map(([k, l]) => opt(k, l, sk.mat)).join('')}</select></label>
        ${numS('h', 'Height', sk.h, 'min="10" step="5"')}${numS('t', 'Thickness', sk.t, 'min="4" step="1"')}
        <label class="f"><span>Wall side</span><select data-sk="side">${opt('a', 'Side A — the room face', sk.side)}${opt('b', 'Side B — the other face', sk.side)}</select></label>
        ${numS('off', 'Gap from the wall', sk.off ?? 0, 'min="0" step="1"')}${numS('rise', 'Raised above the floor', sk.rise ?? 0, 'min="0" step="1"')}
        ${numS('stock', 'Stock length', sk.stock, 'min="500" step="100"')}${numS('waste', 'Skirting waste %', sk.waste, 'min="0"')}
        ${numS('price', 'Skirting €/m', sk.price, 'min="0" step="0.5"')}
        <div class="f span"><div class="btn-row" style="padding:0"><button class="btn" data-fs-draw="path">Draw a skirting path…</button>${paths ? `<button class="btn" data-fs-nopaths>Remove paths (${paths})</button>` : ''}</div></div>
      </div>
    </div>
    <div>
      <div id="fs-preview" style="background:var(--panel-2);border-radius:10px;padding:8px;text-align:center;min-height:200px"></div>
      <p class="hint">Plan view, true scale. The dot is the pattern start, the line the plank direction.</p>
      <div id="fs-stats"></div>
      <div class="btn-row"><button class="btn" data-optimize>Optimise start</button></div><div id="fs-opt"></div>
    </div></div>`, {
    actions: `<button class="btn" data-fs-off>Plain floor</button><button class="btn primary" data-fs-apply>Apply to ${zone ? 'this area' : 'the room'}</button>`,
  });
  const refresh = () => {
    const r2 = { ...room, floorMat: zone ? room.floorMat : mat }, A = area ? { ...area, mat, fp } : null;
    const pv = body.querySelector('#fs-preview');
    pv.innerHTML = '';
    try { const c = previewCanvas(zone ? r2 : { ...r2, floorPattern: fp }, fp, 440, A); c.style.maxWidth = '100%'; pv.appendChild(c); } catch (e) { pv.textContent = e.message; }
    body.querySelector('#fs-stats').innerHTML = statsHTML(r2, A, fp, sk, mat);
  };
  let tm;
  const later = () => { clearTimeout(tm); tm = setTimeout(refresh, 180); };
  body.oninput = (e) => {
    const t = e.target;
    const v = t.type === 'checkbox' ? t.checked : t.type === 'number' ? Number(t.value) : t.value;
    if (t.dataset.fp) {
      fp[t.dataset.fp] = v;
      if (t.dataset.fp === 'pattern') { Object.assign(fp, PRESETS[v] || {}); return reopen(); }
      if (t.dataset.fp === 'build') return reopen();
    } else if (t.dataset.sk) {
      sk[t.dataset.sk] = v;
      if (t.dataset.sk === 'profile') { const [h, th] = PROFILE_SHAPES[v] ? [PROFILE_SHAPES[v].h, PROFILE_SHAPES[v].t] : PROFILE_SIZES[v] || [sk.h, sk.t]; Object.assign(sk, { h, t: th }, v === 'alu' ? { mat: 'M-ALU' } : {}); return reopen(); }
    } else if (t.dataset.roomMat !== undefined) mat = v;
    else if (t.dataset.fsArea !== undefined) { app._fsArea = v; return floorStudio(app); }
    else if (t.dataset.fsPreset !== undefined) { const p = presetById(v); if (!p) return; Object.assign(fp, presetValues(p), { preset: p.id }); return reopen(p.finish); }
    else if (t.dataset.fsSize !== undefined) { if (!v) return; [fp.L, fp.W] = v.split('x').map(Number); return reopen(); }
    later();
  };
  body.onclick = (e) => {
    const r = e.target.closest('[data-rot]');
    if (r) { fp.rot = Number(r.dataset.rot); body.querySelector('[data-fp="rot"]').value = fp.rot; return later(); }
    const dr = e.target.closest('[data-fs-draw]');
    if (dr) return drawFor(app, dr.dataset.fsDraw, W());
    if (e.target.closest('[data-fs-noholes]')) { M.op('Remove floor holes', () => M.updateRoom((rr) => { if (zone) rr.floorZones.find((x) => x.id === zone.id).holes = []; else rr.floorHoles = []; })); return floorStudio(app, W()); }
    if (e.target.closest('[data-fs-zdel]')) { M.op('Delete floor area', () => M.updateRoom((rr) => { rr.floorZones = rr.floorZones.filter((x) => x.id !== zone.id); })); app._fsArea = 'room'; return floorStudio(app); }
    if (e.target.closest('[data-fs-nopaths]')) { M.op('Remove skirting paths', () => M.updateRoom((rr) => { rr.skirtPaths = []; })); return floorStudio(app, W()); }
    if (e.target.closest('[data-optimize]')) {
      if (!area) return app.toast('Close the walls into a room first.');
      const P = areaPlacement(zone ? room : { ...room, floorPattern: fp }, area, fp);
      const res = FP.optimizeStart(area.pts, P.spec, { rot: P.rot, ox: fp.ox, oy: fp.oy, expansion: fp.expansion, originFor: P.originFor, holes: area.holes });
      body.querySelector('#fs-opt').innerHTML = `<table class="grid"><thead><tr><th>Option</th><th class="num">Start along</th><th class="num">Across</th><th class="num">Waste %</th><th class="num">Smallest cut</th><th></th></tr></thead><tbody>
        ${res.map((o, i) => `<tr><td>${'ABC'[i]}</td><td class="num">${o.ox}</td><td class="num">${o.oy}</td><td class="num">${fmt(o.waste, 1)}</td><td class="num">${o.minCut}</td><td><button class="btn" data-use="${o.ox},${o.oy}">Use</button></td></tr>`).join('')}</tbody></table>`;
      return;
    }
    if (e.target.closest('[data-fs-save]')) { const name = prompt('Preset name', presetById(fp.preset)?.name || `${materialName(mat)} ${fp.L}×${fp.W}`); if (!name) return; const p = savePreset(name, fp, mat); fp.preset = p.id; app.toast(`Preset “${p.name}” saved in this browser.`); return reopen(); }
    if (e.target.closest('[data-fs-del]')) { deletePreset(fp.preset); delete fp.preset; return reopen(); }
    if (e.target.closest('[data-fs-export]')) { if (!customPresets().length) return app.toast('No presets of your own yet — Save as preset first.'); return app.download('profin-floor-presets.json', new Blob([exportPresets()], { type: 'application/json' })); }
    if (e.target.closest('[data-fs-import]')) {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = async () => { try { const n = importPresets(await inp.files[0].text()); app.toast(`${n} presets imported.`); reopen(); } catch (err) { app.toast(`Could not import: ${err.message}`); } };
      return inp.click();
    }
    const u = e.target.closest('[data-use]');
    if (u) { [fp.ox, fp.oy] = u.dataset.use.split(',').map(Number); body.querySelector('[data-fp="ox"]').value = fp.ox; body.querySelector('[data-fp="oy"]').value = fp.oy; return refresh(); }
  };
  const stamp = (r, f) => { const A = floorAreas(r).find((x) => x.id === (area?.id || 'room')); if (!A) return; const st = areaStats(r, A, f); f.stats = { net: st.net, waste: st.waste, pieces: st.pieces, boxes: st.boxes, total: st.total, at: new Date().toISOString() }; };
  document.querySelector('[data-fs-apply]').onclick = () => {
    M.op('Floor Studio', () => M.updateRoom((r) => {
      r.skirting = { ...sk };
      if (zone) { const z = r.floorZones.find((x) => x.id === zone.id); z.mat = mat; z.fp = { ...fp, on: true }; stamp(r, z.fp); }
      else { r.floorMat = mat; r.floorPattern = { ...fp, on: true }; stamp(r, r.floorPattern); }
    }));
    app.closeModal();
    const px = proxyAreas();
    app.toast(px.length ? `Floor applied — ${px[0][1]}+ pieces, so the 3D view shows the pattern texture (Reports › Floor has the quantities).` : 'Floor pattern applied — Reports › Floor lists the quantities.');
  };
  document.querySelector('[data-fs-off]').onclick = () => {
    M.op('Plain floor', () => M.updateRoom((r) => {
      r.skirting = { ...sk };
      if (zone) { const z = r.floorZones.find((x) => x.id === zone.id); z.mat = mat; z.fp = { ...fp, on: false }; }
      else { r.floorMat = mat; r.floorPattern = { ...fp, on: false }; }
    }));
    app.closeModal();
  };
  setTimeout(refresh, 20);
}

register.command('floor-studio', (app) => floorStudio(app), { menu: 'tools', label: 'Floor Studio…', group: 'Room', desc: 'Floor patterns, skirting and floor quantities' });

// ---------------------------------------------------------------- report tab
register.reportTab({
  id: 'floor',
  label: 'Floor',
  html(model) {
    const room = model.room;
    const st = floorStats(room), zs = zoneStats(room);
    if (!st && zs.length) return zonesHTML(room, zs);
    if (!st) return '<p class="empty">No closed room yet — draw the walls as a closed loop (or use New rectangular room) to get floor quantities.</p>';
    const fp = st.fp, ss = skirtingStats(room), on = room.floorPattern?.on;
    const unit = fp.priceUnit === 'box' ? 'box' : fp.priceUnit === 'piece' ? 'piece' : 'm²';
    return `<div class="stats">
      <div class="stat"><b>${fmt(st.net, 2)} m²</b><span>Net floor area${fp.expansion ? ` (−${fp.expansion} mm expansion gap)` : ''}</span></div>
      <div class="stat"><b>${fmt(st.perimeter / 1000, 2)} m</b><span>Room perimeter</span></div>
      <div class="stat"><b>${st.touched}</b><span>Pieces laid (${st.full} full, ${st.cut} cut)</span></div>
      <div class="stat"><b>${fmt(st.waste, 1)} %</b><span>Waste (layout ${fmt(st.autoWaste, 1)} %)</span></div>
      <div class="stat"><b>${fmt(st.required, 2)} m²</b><span>Required${st.boxes ? ` · ${st.boxes} boxes = ${fmt(st.purchased, 2)} m²` : ''}</span></div></div>
      <table class="grid"><tbody>
      <tr><td>Finish</td><td>${esc(materialName(room.floorMat))}${on ? '' : ' (plain — no pattern laid)'}</td></tr>
      <tr><td>Pattern</td><td>${esc(FP.PATTERNS[st.P.spec.pattern].label)} · ${st.P.spec.L} × ${st.P.spec.W} mm · joint ${st.P.spec.g} mm · ${fmt(((st.P.rot % 360) + 360) % 360, 1)}°</td></tr>
      <tr><td>Piece area</td><td>${fmt(st.unit, 4)} m² · ≈ ${fmt(st.pieces)} pieces to order</td></tr>
      <tr><td>Smallest cut</td><td>${st.minCut ?? '—'} mm${st.minEdgeWarn ? ` <b style="color:var(--danger)">below the ${fp.minEdge} mm minimum</b>` : ''}</td></tr>
      <tr><td>Material</td><td>€ ${fmt(st.material, 2)} (${fmt(fp.price, 2)} per ${unit})</td></tr>
      <tr><td>Laying</td><td>€ ${fmt(st.labour, 2)} (${fmt(fp.labour, 2)} €/m²)</td></tr>
      <tr class="total"><td>Floor total</td><td>€ ${fmt(st.total, 2)}</td></tr></tbody></table>
      <h4>Cut pieces</h4><table class="grid"><thead><tr><th>Size (mm)</th><th class="num">Qty</th></tr></thead><tbody>
      ${st.cutList.slice(0, 40).map(([k, n]) => `<tr><td>${k}</td><td class="num">${n}</td></tr>`).join('') || '<tr><td colspan="2">No cut pieces</td></tr>'}</tbody></table>
      ${room.floorHoles?.length ? `<p class="hint">${room.floorHoles.length} hole${room.floorHoles.length > 1 ? 's' : ''} left out of the room floor.</p>` : ''}${zonesHTML(room, zs)}
      <h4>Skirting${room.skirting?.on ? '' : ' (not fitted)'}</h4><table class="grid"><thead><tr><th>Wall</th><th class="num">Length (mm)</th></tr></thead><tbody>
      ${ss.runs.map((r) => `<tr><td>${r.wall ? esc(String.fromCharCode(65 + (room.walls.indexOf(r.wall) % 26))) + (ss.sk.side === 'b' ? ' (side B)' : '') : `Path ${room.skirtPaths.indexOf(r.path) + 1}`}</td><td class="num">${Math.round(r.len)}</td></tr>`).join('')}
      <tr class="total"><td>Total ${esc(PROFILES[ss.sk.profile] || '')} ${ss.sk.h}×${ss.sk.t} · ${esc(materialName(ss.sk.mat === 'floor' ? room.floorMat : ss.sk.mat))}</td><td class="num">${fmt(ss.total / 1000, 2)} m</td></tr>
      <tr><td>Stock lengths of ${ss.sk.stock} mm (+${ss.sk.waste} %)</td><td class="num">${ss.bars}</td></tr>
      <tr><td>Inside / outside corners · end caps at doors</td><td class="num">${ss.inner} / ${ss.outer} · ${ss.ends}</td></tr>
      <tr><td>Skirting cost</td><td class="num">€ ${fmt(ss.cost, 2)}</td></tr></tbody></table>
      <div class="btn-row fl-noprint"><button class="btn" data-cmd-reg="floor-studio">Open Floor Studio…</button><button class="btn" data-cmd-reg="floor-report">Download HTML report</button></div>`;
  },
});
/** Free floor areas in the report: one row per area. */
function zonesHTML(room, zs) {
  if (!zs.length) return '';
  const tot = zs.reduce((a, z) => a + z.total, 0);
  return `<h4>Free floor areas</h4><table class="grid"><thead><tr><th>Area</th><th>Finish · pattern</th><th class="num">Net m²</th><th class="num">Pieces</th><th class="num">Waste %</th><th class="num">To order m²</th><th class="num">€</th></tr></thead><tbody>
    ${zs.map((z) => `<tr><td>${esc(z.area.name)}${z.area.holes.length ? ` (${z.area.holes.length} hole${z.area.holes.length > 1 ? 's' : ''})` : ''}</td><td>${esc(materialName(z.area.mat))} · ${z.fp.on ? `${esc(FP.PATTERNS[z.P.spec.pattern].label)} ${z.P.spec.L}×${z.P.spec.W}` : 'plain'}</td><td class="num">${fmt(z.net, 2)}</td><td class="num">${z.full} + ${z.cut}</td><td class="num">${fmt(z.waste, 1)}</td><td class="num">${fmt(z.required, 2)}${z.boxes ? ` · ${z.boxes} boxes` : ''}</td><td class="num">${fmt(z.total, 2)}</td></tr>`).join('')}
    <tr class="total"><td colspan="6">Free areas total</td><td class="num">${fmt(tot, 2)}</td></tr></tbody></table>`;
}
// stand-alone HTML floor report: plan image, quantities, cut pieces, skirting, cost
register.command('floor-report', (app) => {
  const M = app.model, tab = REGISTRY.reportTabs.find((t) => t.id === 'floor');
  if (!floorStats(M.room) && !zoneStats(M.room).length) return app.toast('Close the walls into a room first.');
  let img = '';
  try { img = previewCanvas(M.room, { ...FLOOR_DEFAULT, ...(M.room.floorPattern || {}) }, 720).toDataURL('image/png'); } catch { /* no canvas */ }
  const body = tab.html(M).replace(/<div class="btn-row fl-noprint">[\s\S]*?<\/div>/, '');
  const title = REGISTRY.projectTitle?.(M) || 'Floor';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Floor report · ${esc(title)}</title><style>body{font:11pt/1.4 system-ui,sans-serif;color:#1d2733;margin:16mm}h1{font-size:18pt;margin:0 0 4px}h4{margin:14px 0 4px;text-transform:uppercase;font-size:9pt;color:#555}
    table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #dde3ea;padding:4px 6px;text-align:left}.num{text-align:right}tr.total td{font-weight:700}.stats{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0}.stat{border:1px solid #ccd;border-radius:6px;padding:6px 10px}.stat b{display:block;font-size:13pt}.stat span{font-size:9pt;color:#667}img{max-width:100%;border:1px solid #ccd;border-radius:4px}</style></head>
    <body><h1>Floor report</h1><p>${esc(title)} · ${new Date().toISOString().slice(0, 10)}</p>${img ? `<img src="${img}" alt="Floor plan">` : ''}${body}</body></html>`;
  app.download('floor-report.html', new Blob([html], { type: 'text/html' }));
});

register.sq({
  'Floor Studio': 'Studio e dyshemesë', 'Floor Studio…': 'Studio e dyshemesë…', 'Floor finish': 'Përfundimi i dyshemesë', 'Pattern': 'Modeli i shtrimit',
  'Plank length': 'Gjatësia e dërrasës', 'Plank width': 'Gjerësia e dërrasës', 'Tile length': 'Gjatësia e pllakës', 'Tile width': 'Gjerësia e pllakës', 'Panel size': 'Madhësia e panelit', 'Strip width': 'Gjerësia e shiritit',
  'Joint / grout (mm)': 'Fuga (mm)', 'Joint colour': 'Ngjyra e fugës', 'Chevron angle °': 'Këndi i shevronit °', 'Rotation °': 'Rrotullimi °', 'Quick angle': 'Kënd i shpejtë',
  'Along the longest wall': 'Përgjatë murit më të gjatë', 'Start from': 'Fillo nga', 'Start of the longest wall': 'Fillimi i murit më të gjatë', 'Room centre': 'Qendra e dhomës',
  'Start offset along (mm)': 'Zhvendosja e fillimit për së gjati (mm)', 'Start offset across (mm)': 'Zhvendosja e fillimit për së gjeri (mm)', 'Expansion gap at walls': 'Hapësira e zgjerimit te muret', 'Smallest cut allowed': 'Prerja më e vogël e lejuar',
  'Costing': 'Kostoja', 'Extra waste % (minimum)': 'Humbje shtesë % (minimumi)', 'm² per box': 'm² për kuti', 'Price': 'Çmimi', 'Price per': 'Çmimi për', 'Box': 'Kuti', 'Piece': 'Copë', 'Laying €/m²': 'Shtrimi €/m²',
  'Skirting': 'Llajsnet', 'Skirting boards': 'Llajsne', 'Leave gaps at doors': 'Lër hapësirë te dyert', 'Profile': 'Profili', 'Material': 'Materiali', 'Height': 'Lartësia', 'Thickness': 'Trashësia',
  'Stock length': 'Gjatësia e shufrës', 'Skirting waste %': 'Humbja e llajsneve %', 'Skirting €/m': 'Llajsnet €/m', 'Optimise start': 'Optimizo fillimin', 'Plain floor': 'Dysheme e thjeshtë', 'Apply to the room': 'Zbato në dhomë',
  'Plan view, true scale. The dot is the pattern start, the line the plank direction.': 'Pamje nga lart, në shkallë reale. Pika është fillimi i modelit, vija drejtimi i dërrasave.',
  'Net floor area': 'Sipërfaqja neto e dyshemesë', 'Full + cut pieces': 'Copë të plota + të prera', 'Room perimeter': 'Perimetri i dhomës', 'Cut pieces': 'Copët e prera', 'Floor total': 'Totali i dyshemesë',
  'Finish': 'Përfundimi', 'Piece area': 'Sipërfaqja e copës', 'Smallest cut': 'Prerja më e vogël', 'Laying': 'Shtrimi', 'Skirting cost': 'Kostoja e llajsneve', 'Open Floor Studio…': 'Hap Studion e dyshemesë…',
  'Flat': 'E sheshtë', 'Bevelled top': 'Majë e pjerrët', 'Rounded top': 'Majë e rrumbullakët', 'Stepped': 'Me shkallë', 'Classic moulded': 'Klasike me profil',
  'Automatic': 'Automatike', 'White': 'E bardhë', 'Light grey': 'Gri e çelët', 'Grey': 'Gri', 'Dark grey': 'Gri e errët', 'Black': 'E zezë', 'Beige': 'Bezhë', 'Brown': 'Kafe',
  'Same as the floor': 'Si dyshemeja', 'White MDF': 'MDF e bardhë', 'Painted like the walls': 'E lyer si muret', 'Aluminium': 'Alumin', 'Stainless steel': 'Inoks',
  'Planks · random joints': 'Dërrasa · fuga të rastësishme', 'Planks · ½ offset': 'Dërrasa · zhvendosje ½', 'Planks · ⅓ offset': 'Dërrasa · zhvendosje ⅓', 'Planks · aligned': 'Dërrasa · të radhitura',
  'Tiles · grid': 'Pllaka · rrjetë', 'Tiles · brick bond': 'Pllaka · si tulla', 'Tiles · diagonal 45°': 'Pllaka · diagonale 45°', 'Herringbone': 'Thumbë peshku', 'Double herringbone': 'Thumbë peshku e dyfishtë', 'Chevron': 'Shevron', 'Versailles panels': 'Panele Versailles',
  'Natural oak planks': 'Dërrasa lisi natyral', 'White-washed ash': 'Frashër i zbardhur', 'Grey oak': 'Lis gri', 'Walnut planks': 'Dërrasa arre', 'White marble': 'Mermer i bardhë', 'Black marble': 'Mermer i zi', 'Travertine': 'Travertin', 'Anthracite stone': 'Gur antracit', 'Terracotta tiles': 'Pllaka terrakote', 'White porcelain': 'Porcelan i bardhë',
  'Floor': 'Dyshemeja',
});

register.sq({
  'Download HTML report': 'Shkarko raportin HTML', 'Floor report': 'Raporti i dyshemesë', 'Close the walls into a room first.': 'Mbyll fillimisht muret në një dhomë.',
  Preset: 'Modeli i gatshëm', '— choose a floor preset —': '— zgjidh një dysheme të gatshme —', 'Save as preset…': 'Ruaj si model…', 'Delete preset': 'Fshi modelin', 'Export my presets': 'Eksporto modelet e mia',
  'Import presets…': 'Importo modele…', 'Size preset': 'Përmasa të gatshme', 'My presets': 'Modelet e mia', 'Preset name': 'Emri i modelit', 'No presets of your own yet — Save as preset first.': 'Ende pa modele të tuat — ruaj fillimisht si model.',
  Laminate: 'Laminat', Parquet: 'Parket', Herringbone: 'Kurriz peshku', Chevron: 'Shevron', 'Vinyl (SPC / LVT)': 'Vinil (SPC / LVT)', 'Porcelain tiles': 'Pllaka porcelani', 'Natural stone': 'Gur natyral', Marble: 'Mermer', Mosaic: 'Mozaik', 'Carpet tiles': 'Pllaka tapeti', Outdoor: 'Jashtë',
  'Smoked oak': 'Lis i tymosur', 'Honey oak': 'Lis mjaltë', 'Beige stone tiles': 'Pllaka guri bezhë', 'Cement-look tiles': 'Pllaka si çimento', 'Grey carpet tiles': 'Pllaka tapeti gri', 'Beige carpet tiles': 'Pllaka tapeti bezhë', 'Teak decking': 'Dërrasa tik', 'Concrete pavers': 'Kubëza betoni', 'White mosaic': 'Mozaik i bardhë', 'Blue mosaic': 'Mozaik blu',
});

// ---------------------------------------------------------------- opening overlap check (ARC-03)
/** Openings that overlap on the same wall: [[a, b], …] (1 mm tolerance). */
export function openingOverlaps(room) {
  const out = [];
  for (const w of room.walls || []) {
    const ops = (room.openings || []).filter((o) => o.wall === w.id).sort((a, b) => a.at - b.at);
    for (let i = 0; i < ops.length; i++) for (let j = i + 1; j < ops.length; j++) {
      const a = ops[i], b = ops[j];
      if (b.at < a.at + a.w - 1 && Math.min(a.sill + a.h, b.sill + b.h) - Math.max(a.sill, b.sill) > 1) out.push([a, b]);
    }
  }
  return out;
}
(REGISTRY.onStart ||= []).push((app) => {
  let last = '';
  app.model.on((type) => {
    if (type !== 'op') return;
    const ov = openingOverlaps(app.model.room), sig = ov.map(([a, b]) => `${a.id}|${b.id}`).join(',');
    if (sig && sig !== last) app.toast(`${ov.length} window/door${ov.length > 1 ? 's overlap' : ' overlaps'} another on the same wall — move ${ov.length > 1 ? 'them' : 'it'} apart.`);
    last = sig;
  });
});

register.sq({
  'Floor area': 'Sipërfaqja e dyshemesë', 'Whole room': 'Gjithë dhoma', 'Draw a floor area…': 'Vizato një sipërfaqe dyshemeje…', '4-point area…': 'Sipërfaqe me 4 pika…', 'Cut a hole…': 'Prit një vrimë…', 'Delete this area': 'Fshi këtë sipërfaqe',
  'Floor in 3D': 'Dyshemeja në 3D', 'Pattern texture (fast)': 'Teksturë e modelit (e shpejtë)', 'Real pieces (one texture per piece)': 'Copë reale (një teksturë për copë)', 'Piece thickness': 'Trashësia e copës',
  'Along the longest edge': 'Përgjatë skajit më të gjatë', 'Start of the longest edge': 'Fillimi i skajit më të gjatë', 'Centre of the area': 'Qendra e sipërfaqes', 'Apply to this area': 'Zbato në këtë sipërfaqe',
  'Wall side': 'Ana e murit', 'Side A — the room face': 'Ana A — faqja e dhomës', 'Side B — the other face': 'Ana B — faqja tjetër', 'Gap from the wall': 'Largësia nga muri', 'Raised above the floor': 'Ngritur nga dyshemeja', 'Draw a skirting path…': 'Vizato një rrugë llajsne…',
  'Free floor areas': 'Sipërfaqe të lira dyshemeje', 'Free areas total': 'Totali i sipërfaqeve të lira', Area: 'Sipërfaqja', 'Finish · pattern': 'Përfundimi · modeli', 'Net m²': 'Neto m²', Pieces: 'Copë', 'Waste %': 'Humbja %', 'To order m²': 'Për porosi m²', plain: 'e thjeshtë',
  'Square size': 'Madhësia e katrorit', 'Hexagon width': 'Gjerësia e gjashtëkëndëshit', 'Flat tall': 'E sheshtë e lartë', Bullnose: 'E rrumbullakët', Ogee: 'Profil S', 'Shadow gap': 'Me fugë hije', 'Aluminium profile': 'Profil alumini', 'Tile skirting': 'Llajsne pllake', 'Stone skirting': 'Llajsne guri',
  'Planks · ¼ offset': 'Dërrasa · zhvendosje ¼', 'Planks · book-matched': 'Dërrasa · të pasqyruara', 'Tiles · ⅓ offset (ashlar)': 'Pllaka · zhvendosje ⅓', 'Tiles · diagonal 30°': 'Pllaka · diagonale 30°', 'Tiles · diagonal 60°': 'Pllaka · diagonale 60°', 'Tiles · checkerboard': 'Pllaka · shah',
  'Mosaic grid': 'Mozaik rrjetë', 'Tiles · random': 'Pllaka · të rastësishme', 'Squares · quarter turn': 'Katrorë · rrotullim çerek', Hexagons: 'Gjashtëkëndësha', 'Modular (4 sizes)': 'Modular (4 përmasa)', 'Basket weave': 'Thurje shporte', 'Windmill / pinwheel': 'Mulli ere',
  'Floor area: click the corners': 'Sipërfaqja: kliko qoshet', 'Floor area: click 4 corners': 'Sipërfaqja: kliko 4 qoshe', 'Hole: click its corners inside the area': 'Vrima: kliko qoshet brenda sipërfaqes', 'Skirting path: click along the wall': 'Rruga e llajsnes: kliko përgjatë murit',
  'The outline crosses itself — draw it again.': 'Kontura kryqëzohet — vizatoje përsëri.', 'A hole must lie inside the floor area.': 'Vrima duhet të jetë brenda sipërfaqes.', 'Very many pieces — the waste is the typical value for this pattern.': 'Shumë copë — humbja është vlera tipike për këtë model.',
  'Close the walls into a room, or draw a floor area, to get floor quantities (the pattern still shows on the floor).': 'Mbyll muret në një dhomë ose vizato një sipërfaqe për të marrë sasitë (modeli shfaqet gjithsesi në dysheme).',
  'Floor piece': 'Copë dyshemeje', 'Floor piece (cut)': 'Copë dyshemeje (e prerë)', 'At least 3 points are needed.': 'Duhen të paktën 3 pika.', 'At least 2 points are needed.': 'Duhen të paktën 2 pika.',
});
