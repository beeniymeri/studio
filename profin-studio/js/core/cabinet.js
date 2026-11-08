// PROFIN parametric cabinet engine.
//
// A cabinet definition stores only a `spec`. build(spec) returns:
//   prims    — 3D primitives in local mm (X width, Y depth towards the wall, Z up; origin = front-left at floor)
//   movers   — doors / drawers / lift-ups that animate open
//   parts    — cut list lines (grouped identical panels)
//   hardware — bill of materials
//   bbox     — local bounds (for snapping)
//
// A board box may carry `contour: { axis, pts }` — its machined outline (axis 'x': polygon in YZ extruded
// through X, e.g. a notched side; axis 'y': polygon in XZ extruded through Y, e.g. a shaped front). The
// box itself stays the production blank, so cut lists, machining and drawings keep working on it.

import { HANDLES, HINGES, RUNNERS, LIFTS, MECHANISMS, runnerLength } from '../data/hardware.js';
import { FRONT_STYLES, frontStyle, frontParams, cncModel } from '../data/fronts.js';
import { frontPolygon, cornerText, shaped, notchedSide, cncLayout, channelSection, verticalSection } from './contours.js';
import { materialName } from './materials.js';
import { REGISTRY } from './registry.js';
import { standard, BASE_TYPES } from './standards.js';

export const TYPES = {
  base: { label: 'Base unit', floor: true },
  drawers: { label: 'Drawer unit', floor: true },
  sink: { label: 'Sink unit', floor: true },
  oven: { label: 'Oven housing (base)', floor: true },
  corner: { label: 'Blind corner unit', floor: true },
  cornerL: { label: 'L-corner unit (folding doors)', floor: true },
  open: { label: 'Open shelving', floor: true },
  island: { label: 'Island unit', floor: true },
  wall: { label: 'Wall unit', floor: false },
  tall: { label: 'Tall unit', floor: true },
  wardrobe: { label: 'Wardrobe', floor: true },
};

export const LEG_STYLES = [
  { code: 'LG-ADJ', name: 'Adjustable plinth leg', finish: 'P-BLACK', shape: 'cyl', d: 30 },
  { code: 'LG-CHROME', name: 'Chrome leg Ø40', finish: 'M-CHROME', shape: 'cyl', d: 40 },
  { code: 'LG-SQUARE', name: 'Square aluminium leg', finish: 'M-ALU', shape: 'box', d: 35 },
  { code: 'LG-TAPER', name: 'Tapered oak leg', finish: 'D-WOOD', shape: 'cone', d: 45 },
  { code: 'LG-BLACK', name: 'Slim black metal leg', finish: 'M-BLACK', shape: 'cyl', d: 25 },
  { code: 'LG-BRASS', name: 'Brass leg', finish: 'M-BRASS', shape: 'cyl', d: 28 },
];

// Handleless channel families. gap = visible gap above the top front, mid = gap at a mid channel,
// h × d = top-channel section (= machining notch), hm × dm = mid-channel section, r = inner radius, shape C or L,
// wall = wall thickness of the extruded aluminium section (default 1.5). Fridge housings can carry the vertical
// channel outside the carcass side (FRIDGE_VCH: width × depth of that external profile).
// Optional: vw = default vertical channel width; onWall = top channel on wall units too (handleless.wallTop overrides);
// vTop: false = no top channel on tall units / wardrobes that have the vertical channel.
export const FRIDGE_VCH = { w: 48.3, d: 36.5 };
export const PROFILES = [
  { code: 'GP-TOP', name: 'Handleless top channel', gap: 30, mid: 36, h: 57, d: 24, hm: 73, dm: 26, r: 5, shape: 'C' },
  { code: 'GP-MID', name: 'Handleless mid channel', gap: 36, mid: 36, h: 73, d: 26, hm: 73, dm: 26, r: 5, shape: 'C' },
  { code: 'GP-J', name: 'Integrated J-pull', gap: 20, mid: 36, h: 52, d: 23, hm: 66, dm: 25, r: 4, shape: 'L' },
  { code: 'GP-FLAT', name: 'Flat channel 57/60', gap: 30, mid: 30, h: 57, d: 19.6, hm: 60, dm: 24.3, r: 4, shape: 'C' },
  { code: 'GP-SLIM', name: 'Slim channel 45/60', gap: 26, mid: 30, h: 45, d: 20, hm: 60, dm: 22, r: 4, shape: 'C' },
  { code: 'GP-DEEP', name: 'Deep channel 57/73', gap: 32, mid: 36, h: 57.6, d: 27, hm: 73, dm: 30, r: 5, shape: 'C' },
  { code: 'GP-SOFT', name: 'Soft-radius channel', gap: 30, mid: 36, h: 60, d: 24.3, hm: 73, dm: 26, r: 6, shape: 'C' },
  { code: 'GP-SQUARE', name: 'Square-edge channel', gap: 28, mid: 34, h: 50, d: 22, hm: 68, dm: 24, r: 2, shape: 'C' },
  { code: 'GP-ROUND', name: 'Round channel', gap: 30, mid: 36, h: 58, d: 25, hm: 72, dm: 27, r: 10, shape: 'C' },
  { code: 'GP-MINI', name: 'Mini channel', gap: 22, mid: 26, h: 40, d: 18, hm: 52, dm: 20, r: 3, shape: 'C', wall: 1.4 },
  { code: 'GP-WIDE', name: 'Wide channel', gap: 36, mid: 40, h: 65, d: 26, hm: 80, dm: 28, r: 6, shape: 'C', wall: 1.8 },
  { code: 'GP-L', name: 'L-profile classic', gap: 30, mid: 36, h: 57, d: 25, hm: 73, dm: 26, r: 2, shape: 'L' },
  { code: 'GP-LSLIM', name: 'L-profile slim', gap: 26, mid: 30, h: 45, d: 20, hm: 60, dm: 22, r: 2, shape: 'L' },
  { code: 'GP-LDEEP', name: 'L-profile deep', gap: 32, mid: 40, h: 60, d: 28, hm: 80, dm: 30, r: 2, shape: 'L' },
  // the front stops under the whole profile (57.6 top / 70.2 mid, 24.5 deep; vertical 30): the old suite's handleless geometry
  { code: 'GP-FULL', name: 'Full channel 57.6 / 70.2 (front under the profile)', gap: 57.6, mid: 70.2, h: 57.6, d: 24.5, hm: 70.2, dm: 24.5, r: 2, shape: 'L', vw: 30, onWall: true, vTop: false },
];
/** Channel profile new handleless units get (saved units keep the profile number they were made with). */
export const DEFAULT_PROFILE = PROFILES.findIndex((p) => p.code === 'GP-FULL');
export { FRONT_STYLES };

export function defaultSpec(type = 'base', over = {}) {
  const wall = type === 'wall';
  const tall = type === 'tall' || type === 'wardrobe';
  const std = standard(); // the room's standards profile (js/core/standards.js): carcass height, plinth, gaps
  const spec = {
    type,
    w: 600,
    h: wall ? 720 : tall ? 2100 : BASE_TYPES.has(type) ? std.baseH : 720,
    d: wall ? 320 : type === 'wardrobe' ? 580 : 560,
    t: 18, ft: 18, bt: 4,
    bottomMode: wall || tall ? 'between' : 'under',
    topMode: ['base', 'drawers', 'sink', 'oven', 'corner'].includes(type) ? 'rails' : 'full',
    topPlace: 'between',
    railDepth: 100,
    backMode: 'surface',
    grooveInset: 10, grooveDepth: 8,
    shelves: type === 'open' ? 2 : type === 'sink' ? 0 : 1,
    dividers: 0,
    plinth: (TYPES[type]?.floor ?? REGISTRY.cabinetTypes[type]?.floor) ? std.plinth : 0,
    kickboard: true,
    legStyle: 0,
    zones: type === 'open' ? [] : [{ kind: 'door', n: 1, h: null }],   // bottom → top
    gaps: { ...std.gaps },
    hingeSide: 'left',
    handleless: { on: false, profile: DEFAULT_PROFILE, finish: 'M-ALU' },
    frontStyle: 'slab',
    handle: { code: 'PH-B160', finish: 'M-STEEL', orient: 'auto', inset: 40 },
    hinge: HINGES[0].code,
    runner: RUNNERS[0].code,
    lift: LIFTS[0].code,
    mat: { body: 'C-WHITE', front: 'F-WHITE', back: 'B-WHITE', kick: 'C-ANTH', glass: 'G-CLEAR', drawer: 'C-DRAWER' },
    edges: { body: '1 mm', front: '1 mm' },
    endLeft: false, endRight: false,
    blindWidth: 0, blindSide: 'right',
    rail: type === 'wardrobe',
    led: false,
    overrides: {},
    ...over,
  };
  return spec;
}

const r1 = (v) => Math.round(v * 10) / 10;
const numOr = (v, d) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Number(v));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Smallest front height the layout gives an AUTO row. */
export const MIN_FRONT = 60;
/** Drawer box side heights per height class (wooden boxes / metal systems). */
export const BOX_HEIGHTS = { wood: { low: 80, mid: 120, high: 160, tall: 200, deep: 250 }, metal: { low: 70, mid: 90, high: 130, tall: 180, deep: 240 } };

/**
 * Door-gap rule of a unit, clamped to 0…30 mm: side/top/bottom/between (rows) plus `single` (side gap of
 * one-door rows), `double` (outer gap of multi-door rows), `leaf` (between doors in a row), optional
 * `sideL`/`sideR` overrides (set by "match neighbours") and `joint` (gap wanted between neighbouring units).
 */
export function gapRule(S) {
  const G = S.gaps || {}, raw = [];
  const c = (v, d) => { const n = numOr(v, d); raw.push(n); return clamp(n, 0, 30); };
  const side = c(G.side, 2), between = c(G.between, 3);
  const opt = (v) => (v === undefined || v === null || v === '' ? null : c(v, side));
  return { side, top: c(G.top, 2), bottom: c(G.bottom, 2), between, leaf: c(G.leaf, between), single: c(G.single, side), double: c(G.double, side),
    sideL: opt(G.sideL), sideR: opt(G.sideR), joint: c(G.joint, between), clamped: raw.some((v) => v < 0 || v > 30) };
}

/** Is the unit's drawer system a metal box (sides are hardware, only the bottom is cut)? */
export function metalDrawers(S) {
  const m = S.drawerBox?.mode, sys = RUNNERS.find((r) => r.code === S.runner);
  return m === 'metal' || (m !== 'wood' && /metal box|system/.test(sys?.kind || ''));
}
/** Drawer box side height for a front of height fh and a height class ('auto' | low | mid | high | tall | deep). */
export function boxHeight(metal, cls, fh) {
  const T = BOX_HEIGHTS[metal ? 'metal' : 'wood'];
  if (!cls || cls === 'auto' || !T[cls]) {
    if (!metal) return Math.max(70, Math.min(fh - 50, 220));
    return Object.values(T).filter((v) => v <= fh - 35).pop() || T.low;
  }
  return Math.max(50, Math.min(T[cls], fh - 24));
}

/**
 * Hinges per door by door height: standard rule ≤ 900 → 2, ≤ 1600 → 3, ≤ 2000 → 4, else 5; the unit's
 * `hingeRule: 'classic'` uses ≤ 900 / 1500 / 2200 instead.
 */
export function hingeCount(h, rule) {
  const [a, b, c] = rule === 'classic' ? [900, 1500, 2200] : [900, 1600, 2000];
  return h <= a ? 2 : h <= b ? 3 : h <= c ? 4 : 5;
}
/** Hinge heights on a door za..zb: one in the middle, two at the offsets, more spaced evenly between them. */
export function hingeZ(za, zb, count, offB = 100, offT = 100) {
  if (count <= 1) return [(za + zb) / 2];
  const a = za + offB, b = zb - offT;
  return Array.from({ length: count }, (_, i) => a + ((b - a) * i) / (count - 1));
}
/**
 * Fillers beside / above a unit — spec.filler = { l, r, top (mm), t (thickness, default the front thickness),
 * ret (return depth behind the strip, 0 = none), floor (down to the floor), mat }. Strips sit in the front plane
 * outside the carcass, beyond end panels / an external channel profile (eL / eR); they go to the cut list (FILL-…).
 */
export function fillers(S, box, { W, H, z0, yF0, eL = 0, eR = 0 }) {
  const F = S.filler;
  if (!F) return 0;
  const fl = Math.max(0, numOr(F.l, 0)), fr = Math.max(0, numOr(F.r, 0)), ft = Math.max(0, numOr(F.top, 0));
  if (!fl && !fr && !ft) return 0;
  const T = clamp(numOr(F.t, S.ft || 18), 3, 40), ret = clamp(numOr(F.ret, 0), 0, 800), za = F.floor ? 0 : z0, zb = z0 + H, mat = F.mat || S.mat.front;
  const y1 = yF0 + T, xL = -eL - fl, xR = W + eR + fr, ex = { thickness: T, tag: 'Fronts' };
  if (fl) { box('FILL-L', 'Filler left', 'EndPanel', [xL, yF0, za], [-eL, y1, zb], mat, ex); if (ret) box('FILL-LR', 'Filler left return', 'EndPanel', [xL, y1, za], [xL + T, y1 + ret, zb], mat, ex); }
  if (fr) { box('FILL-R', 'Filler right', 'EndPanel', [W + eR, yF0, za], [xR, y1, zb], mat, ex); if (ret) box('FILL-RR', 'Filler right return', 'EndPanel', [xR - T, y1, za], [xR, y1 + ret, zb], mat, ex); }
  if (ft) box('FILL-T', 'Filler top', 'EndPanel', [xL, yF0, zb], [xR, y1, zb + ft], mat, ex);
  return (fl ? 1 : 0) + (fr ? 1 : 0) + (ft ? 1 : 0);
}

/**
 * Front stack layout shared by build() and the editors. Rows bottom → top with z0/z1/x0/x1, the handleless
 * channel plan (`notches`: one machining notch per channel, anchored to the carcass top or centred on its
 * visible gap — independent of the board thickness), AUTO share and overflow (mm that do not fit).
 */
export function frontLayout(S) {
  const W = S.w, H = S.h, t = S.t, z0 = S.plinth || 0;
  const g = gapRule(S), HL = S.handleless || {};
  const hl = !!HL.on, inset = S.frontMount === 'inset' && !hl;
  const prof = PROFILES[HL.profile || 0] || PROFILES[0];
  const zones = S.zones || [];
  const blind = S.type === 'corner' ? Math.max(0, Math.min(S.blindWidth || 0, W - 200)) : 0, blindLeft = S.blindSide === 'left';
  const vert = hl && !!HL.vertical && ['tall', 'wardrobe'].includes(S.type);
  const topCh = hl && (S.type !== 'wall' || !!(HL.wallTop ?? prof.onWall)) && !(vert && prof.vTop === false) && zones.at(-1)?.ch !== false;
  const gTop = clamp(numOr(HL.gapTop, prof.gap), 0, 80), gMid = clamp(numOr(HL.gapMid, prof.mid ?? 36), 1, 100);
  const ins = inset ? t : 0;
  const fz0 = z0 + ins + g.bottom, fz1 = z0 + H - ins - g.top - (topCh ? gTop : 0);
  const midCh = (a, b) => hl && (a.ch ?? (HL.everyRow || a.kind === 'drawer' || b.kind === 'drawer'));
  const fixedBetween = (a, b) => b.kind !== 'drawer' || a.kind !== 'drawer';
  const rowGap = (a, b) => (midCh(a, b) ? gMid : inset && fixedBetween(a, b) ? 2 * g.between + t : g.between);
  let fixed = 0, flex = 0, rowsGap = 0;
  zones.forEach((z, i) => { if (z.h) fixed += z.h; else flex++; if (i) rowsGap += rowGap(zones[i - 1], z); });
  const avail = fz1 - fz0 - rowsGap;
  const flexH = flex ? Math.max(MIN_FRONT, (avail - fixed) / flex) : 0;
  let zc = fz0;
  const rows = zones.map((zn, i) => {
    const chBelow = i > 0 && midCh(zones[i - 1], zn);
    if (i) zc += rowGap(zones[i - 1], zn);
    const h = zn.h || flexH, n = Math.max(1, zn.n || 1), outer = n > 1 ? g.double : g.single;
    const gL = g.sideL ?? outer, gR = g.sideR ?? outer;
    const x0 = ins + gL + (blind && blindLeft ? blind + g.between : 0), x1 = W - ins - gR - (blind && !blindLeft ? blind + g.between : 0);
    const row = { ...zn, z0: zc, z1: zc + h, h, idx: i, n, x0, x1, gL, gR, leaf: g.leaf, chBelow, auto: !zn.h };
    const sp = leafSpans(row);
    row.spans = sp.spans; if (sp.err) row.widthErr = sp.err;
    zc += h;
    return row;
  });
  const notches = [];
  if (hl) {
    const cap = S.d / 3;
    if (topCh) notches.push({ kind: 'top', code: 'CH-TOP', z0: z0 + H - prof.h, z1: z0 + H, depth: Math.min(prof.d, cap), r: prof.r, profile: prof.code });
    rows.forEach((r, i) => {
      if (!r.chBelow) return;
      const c = (rows[i - 1].z1 + r.z0) / 2, hm = prof.hm || prof.h;
      notches.push({ kind: 'mid', code: `CH-${i}`, z0: c - hm / 2, z1: c + hm / 2, depth: Math.min(prof.dm || prof.d, cap), r: prof.r, profile: prof.code });
    });
  }
  return { rows, g, hl, inset, prof, topCh, gTop, gMid, fz0, fz1, avail, rowsGap, fixed, flex, flexH, blind, blindLeft, notches,
    overflow: r1(Math.max(0, fixed + flex * MIN_FRONT - avail)), free: flex ? 0 : r1(Math.max(0, avail - fixed)) };
}

/**
 * Leaf widths of a row of n fronts side by side: equal, or from `row.widths` (list or "300, 297" text) — the
 * last leaf absorbs the remainder; fewer values than leaves share the rest. A list that does not fit is
 * ignored (equal split) and reported in `err`.
 */
export function leafSpans(row) {
  const n = Math.max(1, row.n || 1), avail = row.x1 - row.x0 - (n - 1) * row.leaf;
  const list = (Array.isArray(row.widths) ? row.widths : String(row.widths ?? '').split(/[;,\s]+/)).map(Number).filter((v) => v > 0).slice(0, n);
  let ws = Array(n).fill(avail / n), err = '';
  if (list.length && n > 1) {
    const all = list.length === n, given = all ? list.slice(0, -1) : list, sum = given.reduce((a, b) => a + b, 0), rest = n - given.length;
    if ((all && list.reduce((a, b) => a + b, 0) > avail + 0.5) || sum > avail - rest * MIN_FRONT + 0.5) err = `Row ${(row.idx ?? 0) + 1}: the door widths need ${r1(all ? sum + list.at(-1) : sum + rest * MIN_FRONT)} mm but only ${r1(avail)} mm are free — equal doors used.`;
    else ws = [...given, ...Array(rest).fill((avail - sum) / rest)];
  }
  let x = row.x0;
  return { spans: ws.map((w) => { const s = [x, x + w]; x += w + row.leaf; return s; }), err };
}

/** Resize a front from its anchor: edit = { w, h, ax: left|center|right, az: bottom|center|top, ox, oz (shift) }. */
export function resizeFront(e, x0, x1, z0, z1) {
  const w = numOr(e?.w, 0) > 20 ? Number(e.w) : x1 - x0, h = numOr(e?.h, 0) > 20 ? Number(e.h) : z1 - z0;
  const nx0 = (e?.ax === 'right' ? x1 - w : e?.ax === 'center' ? (x0 + x1 - w) / 2 : x0) + numOr(e?.ox, 0);
  const nz0 = (e?.az === 'top' ? z1 - h : e?.az === 'center' ? (z0 + z1 - h) / 2 : z0) + numOr(e?.oz, 0);
  return [nx0, nx0 + w, nz0, nz0 + h];
}

/**
 * Every front of a built-in unit with its code (DOR-01 discovery): doors DOOR-r-k, drawer fronts DF-n,
 * lift-ups; nominal and edited size, thickness, row and state. Appliance rows have no front.
 */
export function frontList(S) {
  if (S.type === 'cornerL' || REGISTRY.cabinetTypes[S.type]) return [];
  const L = frontLayout(S), out = [], E = S.frontEdits || {};
  let dn = 0;
  for (const row of L.rows) {
    if (row.kind === 'appliance' || !['door', 'glass', 'flap', 'drawer'].includes(row.kind)) continue;
    for (let k = 0; k < row.n; k++) {
      const [x0, x1] = row.spans[k], lw = x1 - x0, code = row.kind === 'drawer' ? `DF-${++dn}` : `DOOR-${row.idx + 1}-${k + 1}`;
      const e = E[code], [a, b, c, d] = resizeFront(e, x0, x1, row.z0, row.z1);
      out.push({ code, kind: row.kind, row: row.idx, k, n: row.n, x0: r1(a), x1: r1(b), z0: r1(c), z1: r1(d), w: r1(b - a), h: r1(d - c), w0: r1(lw), h0: r1(row.h), T: S.ft, edited: !!e && Object.keys(e).length > 0, off: !!e?.off });
    }
  }
  return out;
}

const XP_PRESETS = {
  'side-l': (W, D, H, t) => ({ name: 'Extra left side', role: 'Divider', x: 0, y: 0, z: 0, dx: t, dy: D, dz: H }),
  'side-r': (W, D, H, t) => ({ name: 'Extra right side', role: 'Divider', x: W - t, y: 0, z: 0, dx: t, dy: D, dz: H }),
  divider: (W, D, H, t) => ({ name: 'Centre divider', role: 'Divider', x: (W - t) / 2, y: 0, z: t, dx: t, dy: D, dz: H - 2 * t }),
  back: (W, D, H, t) => ({ name: 'Extra back', role: 'Back', x: 0, y: D - t, z: 0, dx: W, dy: t, dz: H }),
  'filler-l': (W, D, H, t) => ({ name: 'Blind filler left', role: 'Front', x: 0, y: -t - 2, z: 0, dx: 100, dy: t, dz: H }),
  'filler-r': (W, D, H, t) => ({ name: 'Blind filler right', role: 'Front', x: W - 100, y: -t - 2, z: 0, dx: 100, dy: t, dz: H }),
  panel: (W, D, H, t) => ({ name: 'Free panel', role: 'Shelf', x: t, y: 0, z: H / 3, dx: 300, dy: D, dz: t }),
  shelf: (W, D, H, t) => ({ name: 'Extra shelf', role: 'Shelf', x: t, y: 0, z: (H - t) / 2, dx: W - 2 * t, dy: D - 10, dz: t }),
};

export function build(S) {
  if (S.type === 'cornerL') return buildCornerL(S);
  const ext = REGISTRY.cabinetTypes[S.type];
  if (ext) return ext.build(S, { cutList, bounds, LEG_STYLES, HANDLES, defaultSpec, PROFILES, scaleToCut, fillers });
  const prims = [], movers = [], hardware = [], extra = [];
  const W = S.w, H = S.h, D = S.d, t = S.t;
  const z0 = S.plinth || 0;
  const ov = S.overrides || {};

  const box = (code, label, role, min, max, mat, extra = {}) => {
    const o = ov[code]; if (o && (o.dx || o.dy || o.dz)) max = [max[0] + (+o.dx || 0), max[1] + (+o.dy || 0), max[2] + (+o.dz || 0)]; // per-part size trim
    const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    if (size.some((s) => s <= 0.01)) return null;
    const p = { t: 'box', code, label, role, min, size, mat: ov[code]?.mat || mat, tag: extra.tag || 'Cabinets', ...extra };
    scaleToCut(p, o, S);
    prims.push(p);
    return p;
  };
  const hw = (code, name, qty, unit = 'pcs') => {
    if (qty <= 0) return;
    const ex = hardware.find((h) => h.code === code && h.name === name);
    if (ex) ex.qty = r1(ex.qty + qty); else hardware.push({ code, name, qty, unit });
  };

  const L = frontLayout(S), rows = L.rows, gap = L.g, hl = L.hl, prof = L.prof, inset = L.inset, notches = L.notches;
  const HL = S.handleless || {};
  const notchOn = hl && HL.notch !== false;
  const clearY = (za, zb) => Math.max(0, ...notches.filter((n) => n.z0 < zb - 0.01 && n.z1 > za + 0.01).map((n) => n.depth));
  const ty = notches.find((n) => n.kind === 'top')?.depth || 0;   // top/rails set back out of the top notch
  const yIn = inset ? S.ft + 2 : 0;                               // interior set back behind inset fronts

  const bottomUnder = S.bottomMode === 'under';
  const topFull = S.topMode === 'full';
  const topOver = topFull && S.topPlace === 'over';
  const groove = S.backMode === 'groove';
  const innerD = groove ? D - S.grooveInset - S.bt : D;

  // ---- vertical handleless channel (tall units / wardrobes): width, side, side recess, depth/lateral inset
  const vOn = hl && !!HL.vertical && ['tall', 'wardrobe'].includes(S.type);
  const V = { on: vOn, w: vOn ? clamp(numOr(HL.vWidth, prof.vw ?? prof.gap), 12, 150) : 0, side: HL.vSide || 'auto', recess: vOn ? clamp(numOr(HL.vRecess, 0), 0, 60) : 0, lat: vOn ? clamp(numOr(HL.vLateral, 0), 0, 60) : 0, frontW: vOn ? numOr(HL.vFrontW, 0) : 0 };
  V.inset = vOn ? clamp(numOr(HL.vInset, V.recess), 0, 100) : 0;
  const vRight = V.side === 'right' || (V.side !== 'left' && S.hingeSide !== 'right');   // one-door rows: channel on the opening edge
  const vSingle = vOn && rows.some((r) => (r.kind === 'door' || r.kind === 'glass') && r.n === 1);
  // fridge housings: the profile sits outside the carcass side (mount 'outside'; 'auto' = outside when the unit holds a fridge)
  V.ext = vSingle && (HL.vMount === 'outside' || (HL.vMount !== 'inside' && rows.some((r) => r.inner === 'fridge')));
  const recessL = vSingle && !V.ext && V.recess && !vRight ? V.recess : 0, recessR = vSingle && !V.ext && V.recess && vRight ? V.recess : 0;
  const extL = V.ext && !vRight ? FRIDGE_VCH.w : 0, extR = V.ext && vRight ? FRIDGE_VCH.w : 0;   // outer edge of an external profile

  // ---- carcass
  const sZa = z0 + (bottomUnder ? t : 0), sZb = z0 + H - (topOver ? t : 0);
  const side = (code, label, role, xa, xb, ys) => {
    const p = box(code, label, role, [xa, ys, sZa], [xb, D, sZb], S.mat.body);
    if (!p) return;
    const set = ys ? `front edge set back ${r1(ys)} mm for the vertical channel` : '';
    const nc = notchOn ? notchedSide(p.min[1], p.min[1] + p.size[1], p.min[2], p.min[2] + p.size[2], notches) : { cuts: [] };
    if (!nc.cuts.length) { if (set) p.cut = { note: `CNC: ${set}` }; return; }
    p.contour = { axis: 'x', pts: nc.pts };
    p.notches = nc.cuts;
    p.cut = { note: `CNC: handleless notch${nc.cuts.length > 1 ? 'es' : ''} ${nc.cuts.map((c) => `${r1(c.z1 - c.z0)} × ${c.depth}${c.r ? ` R${c.r}` : ''} at ${r1(c.z0 - p.min[2])}`).join('; ')}${set ? `; ${set}` : ''}`,
      ops: nc.cuts.map((c) => ({ type: 'NOTCH', kind: c.kind, from: r1(c.z0 - p.min[2]), height: r1(c.z1 - c.z0), depth: c.depth, radius: c.r })) };
  };
  side('SIDE-L', 'Left side', 'SideLeft', 0, t, recessL);
  side('SIDE-R', 'Right side', 'SideRight', W - t, W, recessR);
  box('BOTTOM', 'Bottom', 'Bottom', bottomUnder ? [0, 0, z0] : [t, 0, z0], bottomUnder ? [W, D, z0 + t] : [W - t, D, z0 + t], S.mat.body);
  if (topFull) box('TOP', 'Top', 'Top', topOver ? [0, ty, z0 + H - t] : [t, ty, z0 + H - t], topOver ? [W, D, z0 + H] : [W - t, D, z0 + H], S.mat.body, ty ? { cut: { note: `Set back ${r1(ty)} mm behind the handleless channel` } } : {});
  else {
    const rd = Math.min(S.railDepth, D / 2);
    box('RAIL-F', 'Front rail', 'Rail', [t, ty, z0 + H - t], [W - t, ty + rd, z0 + H], S.mat.body);
    box('RAIL-B', 'Back rail', 'Rail', [t, D - rd, z0 + H - t], [W - t, D, z0 + H], S.mat.body);
  }
  if (groove) {
    const g = Math.min(S.grooveDepth, t - 2);
    box('BACK', 'Back panel', 'Back', [t - g, innerD, z0 + t - g], [W - t + g, innerD + S.bt, z0 + H - t + g], S.mat.back);
  } else if (S.type === 'island') {
    box('BACK', 'Decor back panel', 'Back', [0, D, z0], [W, D + t, z0 + H], S.mat.front, { thickness: t });
  } else {
    box('BACK', 'Back panel', 'Back', [0, D, z0], [W, D + S.bt, z0 + H], S.mat.back);
  }

  // ---- end panels
  const yF1 = inset ? S.ft : -2, yF0 = inset ? 0 : -(S.ft + 2);
  const endBack = D + (groove ? 0 : S.bt);
  // an external vertical channel profile on that side pushes the end panel / filler out to the profile's outer edge
  if (S.endLeft) box('END-L', 'End panel left', 'EndPanel', [-S.ft - extL, Math.min(yF0, -(S.ft + 2)), 0], [-extL, endBack, z0 + H], S.mat.front);
  if (S.endRight) box('END-R', 'End panel right', 'EndPanel', [W + extR, Math.min(yF0, -(S.ft + 2)), 0], [W + extR + S.ft, endBack, z0 + H], S.mat.front);
  fillers(S, box, { W, H, z0, yF0: Math.min(yF0, -(S.ft + 2)), eL: extL + (S.endLeft ? S.ft : 0), eR: extR + (S.endRight ? S.ft : 0), notes: extra });

  // ---- extra parts (custom parts overlay): spec.extraParts = [{ preset, name, x, y, z, dx, dy, dz, mat }]
  (S.extraParts || []).forEach((c, i) => {
    if (!c || c.preset === 'none') return;
    const g = (XP_PRESETS[c.preset] || XP_PRESETS.shelf)(W, D, H, t);
    const x = numOr(c.x, g.x), y = numOr(c.y, g.y), z = numOr(c.z, g.z), dx = numOr(c.dx, g.dx), dy = numOr(c.dy, g.dy), dz = numOr(c.dz, g.dz);
    const role = c.role || g.role;
    box(`XP-${String(i + 1).padStart(3, '0')}`, c.name || g.name, role, [x, y, z0 + z], [x + dx, y + dy, z0 + z + dz], c.mat || (role === 'Back' ? S.mat.back : role === 'Front' ? S.mat.front : S.mat.body), { thickness: Math.min(dx, dy, dz) });
  });

  // ---- legs & kickboard
  if (z0 > 0) {
    const leg = LEG_STYLES[(S.legStyle || 0) % LEG_STYLES.length];
    // 4 legs, 6 when wider than 1000 mm (or the unit's leg count 4/6/8); margins 10 % of W (45…90) and 12 % of D (55…90)
    const nx = [4, 6, 8].includes(Number(S.legCount)) ? Number(S.legCount) / 2 : W > 1000 ? 3 : 2;
    const mx = clamp(0.1 * W, 45, 90), my = clamp(0.12 * D, 55, 90);
    const xs = Array.from({ length: nx }, (_, i) => mx + ((W - 2 * mx) * i) / (nx - 1));
    if (z0 > 300) extra.push(`Legs are made up to 300 mm high — this plinth is ${r1(z0)} mm.`);
    let n = 0;
    for (const x of xs) for (const y of [my, D - my]) {
      n++;
      prims.push(leg.shape === 'box'
        ? { t: 'box', code: `LEG-${n}`, label: leg.name, role: 'Leg', tag: 'Hardware', min: [x - leg.d / 2, y - leg.d / 2, 0], size: [leg.d, leg.d, z0], mat: leg.finish }
        : { t: leg.shape === 'cone' ? 'cone' : 'cyl', code: `LEG-${n}`, label: leg.name, role: 'Leg', tag: 'Hardware', c: [x, y, 0], r: leg.shape === 'cone' ? leg.d / 3.2 : leg.d / 2, r2: leg.d / 2, len: z0, axis: 'z', mat: leg.finish });
    }
    hw(leg.code, `${leg.name} ${z0} mm`, n);
    if (S.kickboard) {
      // setback from the carcass front (default 50), thickness 3…40 (default 16), height up to the leg height (default leg − 3)
      const kb = clamp(numOr(S.kickSetback, 50), -60, D / 2), kt = clamp(numOr(S.kickT, 16), 3, 40), kh = clamp(numOr(S.kickH, z0 - 3), 10, z0);
      box('KICK', 'Kickboard', 'Kick', [0, kb, 0], [W, kb + kt, kh], S.mat.kick, { thickness: kt });
      hw('KB-CLIP', 'Kickboard clip', n);
    }
  }

  // ---- blind panel (blind corner units)
  if (L.blind) {
    const bx = L.blindLeft ? [gap.side, gap.side + L.blind] : [W - gap.side - L.blind, W - gap.side];
    box('BLIND', 'Blind panel', 'Front', [bx[0], yF0, L.fz0], [bx[1], yF1, L.fz1], S.mat.front, { tag: 'Fronts' });
  }

  // ---- handleless channels: one profile per notch; the notch plan also machines the sides and sets parts back
  const pf = HL.finish === 'FRONT' ? S.mat.front : HL.finish || 'M-ALU';
  const pfName = HL.finish === 'FRONT' ? 'as fronts' : materialName(pf);
  if (hl) {
    const xa = notchOn ? 0 : t, xb = notchOn ? W : W - t;
    let len = 0;
    // one extruded thin-wall section per channel (the box is its envelope h × d × width, as the notch)
    for (const n of notches) {
      const pd = n.depth, sec = channelSection(n.kind === 'top' ? 'top' : 'mid', prof.shape, n.z1 - n.z0, pd, prof.r, prof.wall || 1.5);
      box(n.code + '-W', prof.name, 'Profile', [xa, 0, n.z0], [xb, pd, n.z1], pf, { tag: 'Hardware', section: n.kind === 'top' ? `${prof.shape}-top` : `${prof.shape}-mid`, contour: { axis: 'x', pts: sec.map(([y, z]) => [y, r1(n.z0 + z)]) } });
      len += W;
    }
    if (len) hw(prof.code, `${prof.name} (${pfName})`, r1(len / 1000), 'm');
  }

  // ---- interior
  const iz0 = z0 + t, iz1 = z0 + H - t, ix0 = t, ix1 = W - t;
  const nDiv = Math.max(0, S.dividers | 0);
  const cw = (ix1 - ix0 - nDiv * t) / (nDiv + 1);
  const comps = [];
  for (let k = 0; k <= nDiv; k++) comps.push([ix0 + k * (cw + t), ix0 + k * (cw + t) + cw]);
  if (!rows.some((r) => r.kind === 'drawer')) {
    const dy = yIn + clearY(iz0, iz1);
    for (let k = 0; k < nDiv; k++) box(`DIV-${k + 1}`, `Divider ${k + 1}`, 'Divider', [comps[k][1], dy, iz0], [comps[k][1] + t, innerD, iz1], S.mat.body);
  }
  let shelfN = 0, pins = 0;
  const shelves = (count, za, zb) => {
    count = clamp(Math.round(numOr(count, 0)), 0, 20);   // 0…20 adjustable shelves, equal pitch, 1 mm side clearance, 10 mm back clearance
    if (count <= 0 || zb - za < 120) return;
    const sp = (zb - za - count * t) / (count + 1);
    for (const [a, b] of comps) for (let k = 0; k < count; k++) {
      const z = za + (k + 1) * sp + k * t;
      shelfN++;
      box(`SHELF-${shelfN}`, `Shelf ${shelfN}`, 'Shelf', [a + 0.5, yIn + clearY(z, z + t), z], [b - 0.5, innerD - 10, z + t], S.mat.body);
      pins += 4;
    }
  };
  const fixedShelf = (z, label) => box(`FIX-${Math.round(z)}`, label, 'FixedShelf', [ix0, yIn + clearY(z, z + t), z], [ix1, innerD, z + t], S.mat.body);
  const sys = RUNNERS.find((r) => r.code === S.runner), metal = metalDrawers(S), DB = S.drawerBox || {};
  const runnerName = (code = S.runner) => `Drawer runners (pair) · ${nameOf(RUNNERS, code)} · NL ${runnerLength(innerD - yIn, RUNNERS.find((r) => r.code === code) || sys)}`;

  if (!rows.length) shelves(S.shelves, iz0, iz1);
  else if (rows.length === 1) {
    if (rows[0].kind === 'door' || rows[0].kind === 'glass') {
      if (S.type === 'wardrobe') {
        const zf = iz1 - 330;
        fixedShelf(zf, 'Hat shelf');
        if (S.rail) {
          prims.push({ t: 'cyl', code: 'RAIL', label: 'Hanging rail', role: 'Rail', tag: 'Hardware', c: [ix0, innerD / 2, zf - 60], r: 12.5, len: ix1 - ix0, axis: 'x', mat: 'M-CHROME' });
          hw('WR-RAIL', 'Oval hanging rail', r1((ix1 - ix0) / 1000), 'm');
          hw('WR-RAIL-SUP', 'Rail support', 2);
        }
        shelves(S.shelves, innerStack(rows[0], iz0, zf - 1100), zf - 1100);
      } else shelves(S.shelves, innerStack(rows[0], iz0, iz1), iz1);
    }
  } else {
    // zone.fix on the upper row of a joint: false = no fixed shelf there; { d } = a front-aligned shelf d deep
    // (appliance supports). With no fixed shelf at any joint, the unit's shelves spread over the whole interior.
    const fixedBelow = (i) => i > 0 && i < rows.length && rows[i].fix !== false && (rows[i].kind !== 'drawer' || rows[i - 1].kind !== 'drawer');
    const fsZ = (i) => (inset ? rows[i].z0 - gap.between - t : rows[i].z0 - t - 1);
    const open = rows.every((r, i) => i === 0 || r.fix === false) && !rows.some((r) => r.kind === 'drawer' || r.kind === 'appliance' || r.inner);
    if (open) shelves(S.shelves, iz0, iz1);
    rows.forEach((row, i) => {
      if (fixedBelow(i)) {
        const fd = row.fix?.d;
        if (fd > 0) { const z = fsZ(i), y0 = yIn + clearY(z, z + t); box(`FIX-${Math.round(z)}`, `Support ${i}`, 'FixedShelf', [ix0, y0, z], [ix1, Math.min(innerD, y0 + fd), z + t], S.mat.body); }
        else fixedShelf(fsZ(i), `Fixed shelf ${i}`);
      }
      const za = i === 0 ? iz0 : fixedBelow(i) ? fsZ(i) + t : row.z0 - 1;
      const zb = i === rows.length - 1 ? iz1 : fixedBelow(i + 1) ? fsZ(i + 1) : rows[i + 1].z0 - 1;
      if ((row.kind === 'door' || row.kind === 'glass') && !row.inner && !open) {
        const zs = innerStack(row, za, zb);
        const hh = row.innerDrawers ? zb - zs : row.z1 - row.z0;
        if (row.shelves !== 0) shelves(row.shelves ?? (hh > 500 ? Math.max(1, Math.round(hh / 380) - 1) : 0), zs, zb);
      }
    });
  }
  if (pins) hw('SP-PIN', 'Shelf support pin', pins);

  /** Inner drawers behind a door (row.innerDrawers, front height row.innerH); returns the height above them. */
  function innerStack(row, za, zb) {
    const nI = clamp(Math.round(numOr(row.innerDrawers, 0)), 0, 8);
    if (!nI) return za;
    const hI = clamp(numOr(row.innerH, 140), 60, 400), yf = yIn + 24;
    let zc = Math.max(za, iz0) + 2, made = 0;
    for (let k = 0; k < nI; k++) {
      if (zc + hI > zb - 2) break;
      const id = `MI${row.idx}-${k}`, lab = `Inner drawer ${row.idx + 1}.${k + 1}`;
      box(`IDF-${row.idx + 1}-${k + 1}`, `${lab} front`, 'DrawerEnd', [t + 2, yf, zc], [W - t - 2, yf + t, zc + hI], S.mat.body, { mover: id, thickness: t });
      drawerBox(`I${row.idx + 1}-${k + 1}`, lab, id, t + 22, W - t - 22, zc, zc + hI, yf + t, row.box);
      movers.push({ id, type: 'drawer', dy: -Math.min(innerD * 0.7, 400) });
      hw(S.runner, runnerName(), 1, 'pair');
      hw('RN-SPACER', 'Runner spacer pair (clears the hinges)', 1, 'pair');
      zc += hI + 3; made++;
    }
    if (made < nI) extra.push(`Row ${row.idx + 1}: only ${made} of ${nI} inner drawers fit behind the door.`);
    return zc;
  }
  /**
   * Drawer box between the carcass limits ia..ib for a front za..zb: wooden box (sides, back, inner front,
   * base in the cut list) or metal system (sides/back are hardware, only the base is cut), plus runner rails.
   */
  function drawerBox(n, lab, mId, ia, ib, za, zb, y0, cls) {
    const fh = zb - za, bh = boxHeight(metal, cls || DB.height, fh), nl = runnerLength(innerD - yIn, sys);
    let bx0, bx1, bz0, yb, by1;
    if (!metal) {
      const bt = 16;
      bx0 = ia + 13; bx1 = ib - 13; bz0 = Math.max(iz0 + 5, za + 15);
      for (const nc of notches) if (nc.z0 < bz0 + 1 && nc.z1 > bz0) bz0 = nc.z1 + 2;   // box base above a mid channel
      yb = y0 + clearY(bz0, bz0 + bh); by1 = innerD - 15;
      box(`DR${n}-SL`, `${lab} side`, 'DrawerSide', [bx0, yb, bz0], [bx0 + bt, by1, bz0 + bh], S.mat.drawer, { mover: mId, thickness: bt });
      box(`DR${n}-SR`, `${lab} side`, 'DrawerSide', [bx1 - bt, yb, bz0], [bx1, by1, bz0 + bh], S.mat.drawer, { mover: mId, thickness: bt });
      box(`DR${n}-B`, `${lab} back`, 'DrawerEnd', [bx0 + bt, by1 - bt, bz0 + 14], [bx1 - bt, by1, bz0 + bh], S.mat.drawer, { mover: mId, thickness: bt });
      box(`DR${n}-F`, `${lab} inner front`, 'DrawerEnd', [bx0 + bt, yb, bz0 + 14], [bx1 - bt, yb + bt, bz0 + bh], S.mat.drawer, { mover: mId, thickness: bt });
      box(`DR${n}-BT`, `${lab} base`, 'DrawerBase', [bx0 + bt, yb + bt, bz0 + 10], [bx1 - bt, by1 - bt, bz0 + 14], S.mat.back, { mover: mId, thickness: 4 });
    } else {
      const bw = Math.max(60, ib - ia - numOr(DB.widthDed, sys?.sideClear ?? 42)), fin = DB.finish || 'M-ALU', mt = 13;
      bz0 = clamp(za + 22, iz0 + 5, Math.max(iz0 + 5, zb - 24)); yb = y0 + Math.max(2, clearY(bz0, bz0 + bh));
      const bd = Math.max(100, Math.min(nl - numOr(DB.depthDed, sys?.depthDed ?? 20), innerD - yb - 10));
      bx0 = (ia + ib) / 2 - bw / 2; bx1 = bx0 + bw; by1 = yb + bd;
      const mx = { mover: mId, tag: 'Hardware' };
      box(`DR${n}-ML`, `${lab} side (metal)`, 'DrawerMetal', [bx0 - mt, yb, bz0], [bx0, by1, bz0 + bh], fin, mx);
      box(`DR${n}-MR`, `${lab} side (metal)`, 'DrawerMetal', [bx1, yb, bz0], [bx1 + mt, by1, bz0 + bh], fin, mx);
      box(`DR${n}-MB`, `${lab} back (metal)`, 'DrawerMetal', [bx0, by1 - 12, bz0 + 16], [bx1, by1, bz0 + Math.min(bh, 110)], fin, mx);
      box(`DR${n}-BT`, `${lab} base`, 'DrawerBase', [bx0, yb, bz0], [bx1, by1 - 12, bz0 + 16], S.mat.drawer, { mover: mId, thickness: 16 });
    }
    // runner rails on the carcass sides (visual placeholder, the runner itself is in the BOM)
    const rl = Math.min(nl, innerD - yb - 2), ry = bz0 + 4;
    if (ia <= t + 25 && rl > 50) box(`DR${n}-RL`, 'Drawer runner', 'Runner', [ia, yb, ry], [ia + 12, yb + rl, ry + 18], 'M-STEEL', { tag: 'Hardware', noCut: true, hw: sys?.code || S.runner });
    if (ib >= W - t - 25 && rl > 50) box(`DR${n}-RR`, 'Drawer runner', 'Runner', [ib - 12, yb, ry], [ib, yb + rl, ry + 18], 'M-STEEL', { tag: 'Hardware', noCut: true, hw: sys?.code || S.runner });
    return bh;
  }

  // ---- fronts
  const handle = HANDLES.find((h) => h.code === S.handle?.code);
  const withHandles = !hl && handle;
  const fst = frontStyle(S.frontStyle), fp = frontParams(S);
  const FE = S.frontEdits || {};
  let hinges = 0, handles = 0, drawers = 0, doors = 0, vLen = 0, frameless = 0, offN = 0, shapedN = 0, fixedN = 0;
  const hingeBy = new Map(), FH = S.frontHw || {};
  // vertical channel: one extruded U section per door row (between the doors of a pair, at the opening edge of one door,
  // or — fridge housings — outside the carcass side, FRIDGE_VCH)
  const vProfile = (row, cx, ext = false) => {
    const xa = ext ? (vRight ? W : -FRIDGE_VCH.w) : cx - V.w / 2, xb = ext ? xa + FRIDGE_VCH.w : cx + V.w / 2;
    const ya = ext ? yF0 : -S.ft, yb = ext ? yF0 + FRIDGE_VCH.d : Math.max(V.inset, 0);
    box(`CHV-${row.idx}-W`, `${prof.name} (vertical)`, 'Profile', [xa, ya, row.z0], [xb, yb, row.z1], pf, { tag: 'Hardware', section: ext ? 'U-fridge' : 'U', contour: { axis: 'z', pts: verticalSection(xa, xb, ya, yb, prof.r, prof.wall || 1.5) } });
    vLen += row.z1 - row.z0;
  };
  /** Machining data on the board(s) of front mover mId that hold the points: op(local points [[x, z]] from the part's bottom-left seen from the room). */
  const frontOp = (mId, pts, op) => {
    const by = new Map();
    for (const q of pts) {
      const p = prims.find((b) => b.mover === mId && b.t === 'box' && BOARD_ROLES.has(b.role) && !b.noCut && q[0] >= b.min[0] - 0.01 && q[0] <= b.min[0] + b.size[0] + 0.01 && q[1] >= b.min[2] - 0.01 && q[1] <= b.min[2] + b.size[2] + 0.01);
      if (p) (by.get(p) || by.set(p, []).get(p)).push([r1(q[0] - p.min[0]), r1(q[1] - p.min[2])]);
    }
    for (const [p, loc] of by) p.cut = { ...(p.cut || {}), ops: [...(p.cut?.ops || []), op(loc)] };
  };
  /** Lift fitting placeholders on the inner faces of the sides (visual only; the fitting is in the BOM). */
  const liftArms = (lf, idx, zb) => {
    const mw = 42, md = clamp(0.28 * D, 75, 125), mh = clamp(0.22 * H, 90, 190);
    const za = lf?.fronts === 2 ? z0 + Math.min(Math.max(0.56 * H, 160), H - mh - 35) : Math.max(iz0 + 2, zb - mh - 35);
    for (const [x, c] of [[t + 10, 'L'], [W - t - 10 - mw, 'R']]) box(`LIFT-${idx + 1}-${c}`, `${lf?.name || 'Lift fitting'} (placeholder)`, 'Hardware', [x, yIn + 20, za], [x + mw, yIn + 20 + md, Math.min(za + mh, iz1)], 'M-STEEL', { tag: 'Hardware', noCut: true });
  };

  rows.forEach((row) => {
    const n = row.n, minW = Math.min(...row.spans.map(([a, b]) => b - a));
    if (row.kind === 'appliance') return applianceZone(row, row.x0, row.x1);
    if (minW < 60) extra.push(`Row ${row.idx + 1}: fronts are only ${r1(minW)} mm wide — reduce the gaps or the number of fronts.`);
    if (row.widthErr) extra.push(row.widthErr);
    const isDoor = row.kind === 'door' || row.kind === 'glass';
    for (let k = 0; k < n; k++) {
      let [x0, x1] = row.spans[k];
      const lx0 = x0, lx1 = x1, mId = `M${row.idx}-${k}`, kind = row.kind;
      // hinge side: per-front setting → vertical channel → pair split → unit hinge side
      let hingeLeft = n === 1 ? S.hingeSide !== 'right' : k < n / 2;
      // vertical handleless channel at the opening edge (one door) or between a pair of doors
      if (V.on && isDoor && n <= 2) {
        if (n === 1) {
          hingeLeft = vRight;
          if (V.ext) { if (V.frontW > 20) { if (vRight) x1 = Math.min(x1, x0 + V.frontW); else x0 = Math.max(x0, x1 - V.frontW); } vProfile(row, 0, true); }
          else {
            if (vRight) { x1 -= V.w; if (V.frontW > 20) x1 = Math.min(x1, x0 + V.frontW); } else { x0 += V.w; if (V.frontW > 20) x0 = Math.max(x0, x1 - V.frontW); }
            vProfile(row, vRight ? row.x1 - V.w / 2 - V.lat : row.x0 + V.w / 2 + V.lat);
          }
        } else {
          if (k === 0) x1 -= V.w / 2; else x0 += V.w / 2;
          if (k === 1) vProfile(row, (row.x0 + row.x1) / 2);
        }
      }
      const code = kind === 'drawer' ? `DF-${drawers + 1}` : `DOOR-${row.idx + 1}-${k + 1}`;
      const fe = FE[code], fhw = FH[code] || {};
      if (fhw.open === 'left') hingeLeft = true; else if (fhw.open === 'right') hingeLeft = false;
      let fz0 = row.z0, fz1 = row.z1;
      if (fe) [x0, x1, fz0, fz1] = resizeFront(fe, x0, x1, fz0, fz1);
      const ins = clamp(numOr(fe?.inset, 0), 0, 100), fy0 = yF0 + ins;
      const off = !!fe?.off;
      if (off) offN++;
      const frow = { ...row, z0: fz0, z1: fz1 };
      let lip = false, grip = true;
      if (kind === 'drawer') {
        drawers++;
        if (!off) lip = front(code, `Drawer front ${drawers}`, x0, x1, fz0, fz1, mId, kind, fe);
        drawerBox(drawers, `Drawer ${drawers}`, mId, Math.max(t, lx0 - gap.side), Math.min(W - t, lx1 + gap.side), row.z0, row.z1, yIn, row.box);
        movers.push({ id: mId, type: 'drawer', dy: -Math.min(innerD * 0.8, 450) });
        // pull-out fittings that bring their own runners set `runner: false` on the zone; a front may pick its own runner
        if (row.runner !== false) hw(fhw.runner || S.runner, runnerName(fhw.runner || S.runner), 1, 'pair');
      } else if (kind === 'door' || kind === 'glass' || kind === 'flap') {
        if (off) continue;
        doors++;
        const label = kind === 'flap' ? `Lift-up front ${doors}` : `Door ${row.idx + 1}.${k + 1}`;
        const glassy = kind === 'glass' || (kind === 'door' && fst.kind === 'glass');
        if (glassy) glassDoor(code, label, x0, x1, frow, mId, ins);
        else lip = front(code, label, x0, x1, fz0, fz1, mId, kind, fe);
        if (kind === 'flap') {
          const lc = row.lift || S.lift, lf = MECHANISMS.find((m) => m.code === lc), up = rows[row.idx + 1], dn = rows[row.idx - 1];
          // bi-fold pair: the lower front hangs from the upper one (knee on the inner faces) and folds with it
          const lower = lf?.fronts === 2 && row.fold === 'lower' && up?.kind === 'flap' && up.fold === 'upper' && !FE[`DOOR-${up.idx + 1}-1`]?.off;
          const upper = lf?.fronts === 2 && row.fold === 'upper' && dn?.kind === 'flap' && dn.fold === 'lower' && !FE[`DOOR-${dn.idx + 1}-1`]?.off;
          if (lower) {
            const yk = fy0 + S.ft, zk = up.z0, xs = W >= 700 ? [0.18, 0.5, 0.82] : [0.28, 0.72];
            movers.push({ id: mId, type: 'flap', follow: `M${up.idx}-0`, fold: true, pivot: [0, yk, zk], angle: 180 });
            xs.forEach((f, i) => box(`HF-LINK-${row.idx + 1}-${i + 1}`, 'Bi-fold front link (placeholder)', 'Hardware', [x0 + f * (x1 - x0) - 12, yk, zk - 22], [x0 + f * (x1 - x0) + 12, yk + 10, zk + 22], 'M-STEEL', { tag: 'Hardware', noCut: true, mover: mId }));
          } else movers.push({ id: mId, type: 'flap', pivot: [0, fy0, fz1], angle: upper ? -90 : -95 });
          if (upper) grip = false;   // the pair is opened from the lower front
          // a two-front (bi-fold) fitting is counted once, on the upper front
          if (!(row.fold === 'lower' && lf?.fronts === 2)) { hw(lc, nameOf(MECHANISMS, lc), 1, 'set'); liftArms(lf, row.idx, fz1); }
        } else if (fhw.open === 'fixed') { fixedN++; grip = false; }   // fixed panel: no hinges, no swing
        else {
          movers.push({ id: mId, type: 'door', pivot: [hingeLeft ? x0 : x1, fy0, 0], angle: hingeLeft ? -100 : 100 });
          const fh = fz1 - fz0, hc = numOr(fhw.count, 0) > 0 ? clamp(Math.round(fhw.count), 1, 8) : hingeCount(fh, S.hingeRule);
          const HG = HINGES.find((x) => x.code === (fhw.hinge || S.hinge)) || HINGES.find((x) => x.code === S.hinge) || HINGES[0];
          const offB = numOr(fhw.bottom, HG.offset || 100), offT = numOr(fhw.top, HG.offset || 100);
          hinges += hc; hingeBy.set(HG.code, (hingeBy.get(HG.code) || 0) + hc);
          const zs = hingeZ(fz0, fz1, hc, offB, offT), r = Math.max((HG.cup || 35) / 2, 17.5), cx = (hingeLeft ? x0 : x1) + (hingeLeft ? 1 : -1) * (r + (HG.edge ?? 4.5));
          if (kind === 'door' && fst.kind !== 'glass') hingeParts(hingeLeft ? x0 : x1, hingeLeft ? 1 : -1, zs, fy0 + S.ft, mId, HG);
          frontOp(mId, zs.map((z) => [cx, z]), (holes) => ({ type: 'HINGE_SYSTEM', hinge: HG.code, side: hingeLeft ? 'left' : 'right', count: hc, top: offT, bottom: offB, dia: HG.cup || 35, edge: HG.edge ?? 4.5, depth: Math.min(HG.cupDepth || 12.5, S.ft - 2), face: 'inner', holes }));
        }
      } else continue;
      if (row.inner && k === 0) {
        const dish = row.inner === 'dishwasher';
        const label = dish ? 'Integrated dishwasher' : 'Integrated fridge';
        prims.push({ t: 'box', code: `INNER-${row.idx}`, label, role: 'Appliance', tag: 'Appliances', min: [t + 2, 4, Math.max(iz0, row.z0) + 4], size: [W - 2 * t - 4, innerD - 30, Math.min(row.z1 - row.z0, iz1 - row.z0) - 8], mat: dish ? 'A-STEEL' : 'A-WHITE' });
        if (row.idx === 0) hw(dish ? 'AP-DISH' : 'AP-FRIDGE', `${label} (appliance)`, 1);
      }
      if (withHandles && grip && !off && !lip && !(V.on && isDoor)) { handles++; addHandle(frow, kind, x0, x1, mId, n, k, fy0, hingeLeft); }
    }
  });
  if (vLen) hw(prof.code + '-V', `${prof.name}, vertical (${pfName})`, r1(vLen / 1000), 'm');
  if (hinges) { for (const [c, q] of hingeBy) hw(c, `Hinge · ${nameOf(HINGES, c)}`, q); hw('HG-PLATE', 'Hinge mounting plate', hinges); }
  if (handles) hw(handle.code, `${handle.name} · ${S.handle.finish === 'FRONT' ? 'as fronts' : materialName(S.handle.finish)}`, handles);
  if (S.type === 'wall') hw('WL-HANGER', 'Wall cabinet hanger (pair)', 1, 'pair');
  for (const m of S.mechanisms || []) if (m?.code) hw(m.code, m.name || nameOf(MECHANISMS, m.code), m.qty || 1, m.unit || MECHANISMS.find((x) => x.code === m.code)?.unit || 'set');

  /** Hinge placeholders on one door at heights zs: cups in the door, arms and mounting plates on the side. */
  function hingeParts(xe, dir, zs, yi, mId, HG) {
    const r = Math.max((HG.cup || 35) / 2, 17.5);
    const cx = xe + dir * (r + (HG.edge ?? 4.5)), dep = Math.min(HG.cupDepth || 12.5, S.ft - 2);
    const side = dir > 0 ? xe < t + 40 : xe > W - t - 40;   // a hinge edge that meets a carcass side
    zs.forEach((z, i) => {
      const id = `HG-${mId}-${i + 1}`, H = { role: 'Hinge', tag: 'Hardware', mat: 'M-STEEL' };
      prims.push({ t: 'cyl', code: id, label: 'Hinge cup', ...H, hinge: HG.code, c: [cx, yi - dep, z], r, len: dep + 0.4, axis: 'y', mover: mId });
      if (!side) return;
      const px = dir > 0 ? t : W - t - 4;
      prims.push({ t: 'box', code: id + '-A', label: 'Hinge arm', ...H, mover: mId, min: [Math.min(cx, px + 2), yi + 0.4, z - 8], size: [Math.max(4, Math.abs(cx - px - 2)), yIn + 46 - yi, 16] });
      prims.push({ t: 'box', code: id + '-P', label: 'Hinge mounting plate', ...H, min: [px, yIn + 20, z - 12], size: [4, 40, 24] });
    });
  }

  /** One front leaf in the chosen style. Returns true when the front carries its own grip (J-pull). */
  function front(code, label, x0, x1, z0, z1, mover, kind, fe) {
    const ins = clamp(numOr(fe?.inset, 0), 0, 100), Y0 = yF0 + ins, Y1 = yF1 + ins;
    const ex = { tag: 'Fronts', mover }, ft = S.ft, w = x1 - x0, h = z1 - z0, mat = ov[code]?.mat || S.mat.front;
    const full = (note, ops) => ({ L: r1(Math.max(w, h)), W: r1(Math.min(w, h)), T: ft, note, ...(ops ? { ops } : {}) });
    const edNote = ins ? `set ${r1(ins)} mm into the carcass` : '';
    // shaped corners (front editor): a plain slab with a machined outline
    if (shaped(fe?.corners)) {
      shapedN++;
      const ct = cornerText(fe.corners, w, h);
      const p = box(code, label, 'Front', [x0, Y0, z0], [x1, Y1, z1], S.mat.front, { ...ex, cut: full(`CNC: front contour ${ct}${edNote ? `; ${edNote}` : ''}`, [{ type: 'FRONT_CONTOUR', inset: ins, corners: fe.corners }]) });
      if (p) p.contour = { axis: 'y', pts: frontPolygon(p.min[0], p.min[0] + p.size[0], p.min[2], p.min[2] + p.size[2], fe.corners) }; // follows any part trim
      return false;
    }
    const k = kind === 'drawer' && fp.drawers === 'slab' ? 'slab' : fst.kind;
    const maxD = Math.max(1, ft - 6), dep = (v) => Math.max(0.5, Math.min(Number(v) || 0, maxD));
    const slab = () => { box(code, label, 'Front', [x0, Y0, z0], [x1, Y1, z1], S.mat.front, edNote || (fe?.w || fe?.h) ? { ...ex, cut: full(edNote ? `Front editor: ${edNote}` : '') } : ex); return false; };
    let ri = 0;
    const rel = (a, b, c, d, dz, y = 0, extraP = {}) => box(`${code}-R${++ri}`, label, 'Frame', [a, Y0 + y, c], [b, Y0 + y + dz, d], mat, { ...ex, noCut: true, ...extraP });
    const back = (d, note, ops) => box(code, label, 'Front', [x0, Y0 + d, z0], [x1, Y1, z1], S.mat.front, { ...ex, cut: full(note, ops) });
    const ring = (i, wd, dz, y = 0) => {
      rel(x0 + i, x0 + i + wd, z0 + i, z1 - i, dz, y); rel(x1 - i - wd, x1 - i, z0 + i, z1 - i, dz, y);
      rel(x0 + i + wd, x1 - i - wd, z0 + i, z0 + i + wd, dz, y); rel(x0 + i + wd, x1 - i - wd, z1 - i - wd, z1 - i, dz, y);
    };
    const strips = (a, b, c, d, dz, y = 0) => {
      const g = Math.max(1, Number(fp.groove) || 4), vg = fp.dir !== 'h', span = vg ? b - a : d - c;
      const nS = Math.min(60, Math.max(2, Math.round(span / Math.max(10, Number(fp.spacing) || 90)))), p = span / nS;
      for (let i = 0; i < nS; i++) {
        const s0 = (vg ? a : c) + i * p + (i ? g / 2 : 0), s1 = (vg ? a : c) + (i + 1) * p - (i < nS - 1 ? g / 2 : 0);
        if (vg) rel(s0, s1, c, d, dz, y); else rel(a, b, s0, s1, dz, y);
      }
      return `${nS - 1} ${vg ? 'vertical' : 'horizontal'} groove${nS === 2 ? '' : 's'} ${g} × ${r1(dz)} mm, pitch ${r1(p)} mm`;
    };
    const fw = Math.min(Number(fp.frame) || 70, w * 0.3, h * 0.3);
    if (k === 'slab' || k === 'glass' || w < 80 || h < 60) return slab();
    if (k === 'cnc') {
      const R = cncLayout(cncModel(fp.model), x0, x1, z0, z1, ft);
      if (!(R.dmax > 0.1) && !R.lines.length) return slab();
      const dmax = R.dmax;
      if (dmax > 0.1) back(dmax, `CNC: ${R.note}`, R.ops); else box(code, label, 'Front', [x0, Y0, z0], [x1, Y1, z1], S.mat.front, { ...ex, cut: full(`CNC: ${R.note}`, R.ops) });
      if (R.mode === 'shape') R.halves.forEach((pts) => { const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]); rel(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), dmax, 0, { contour: { axis: 'y', pts } }); });
      else for (const f of R.faces) if (f.d < dmax - 0.05) rel(f.x0, f.x1, f.z0, f.z1, dmax - f.d, f.d);
      for (const ln of R.lines) {
        const xs = ln.pts.map((q) => q[0]), zs = ln.pts.map((q) => q[1]);
        box(`${code}-G${++ri}`, label, 'Groove', [Math.min(...xs), Y0 + ln.d - 0.4, Math.min(...zs)], [Math.max(...xs), Y0 + ln.d - 0.1, Math.max(...zs)], mat, { ...ex, noCut: true, darken: 0.55, contour: { axis: 'y', pts: ln.pts } });
      }
      return false;
    }
    if (k === 'shaker' || k === 'raised') {
      if (fw < 15) return slab();
      const d = dep(fp.recess), b = Math.min(Number(fp.bevel) || 24, (Math.min(w, h) - 2 * fw) / 4);
      back(d, k === 'shaker' ? `CNC: shaker recess ${d} mm, frame ${r1(fw)} mm` : `CNC: raised panel, frame ${r1(fw)} mm, recess ${d} mm, bevel ${r1(b)} mm`);
      ring(0, fw, d);
      if (k === 'raised' && b > 4) {
        ring(fw + 4, b - 4, d * 0.45, d * 0.55);
        if (w - 2 * (fw + b) > 20 && h - 2 * (fw + b) > 20) rel(x0 + fw + b, x1 - fw - b, z0 + fw + b, z1 - fw - b, d * 0.8, d * 0.2);
      }
      return false;
    }
    if (k === 'line') {
      const g = Math.max(2, Number(fp.groove) || 6), d = dep(fp.grooveDepth);
      if (fw < 12 || w - 2 * (fw + g) < 20 || h - 2 * (fw + g) < 20) return slab();
      back(d, `CNC: routed frame line ${g} × ${d} mm at ${r1(fw)} mm from the edge`);
      ring(0, fw, d);
      rel(x0 + fw + g, x1 - fw - g, z0 + fw + g, z1 - fw - g, d);
      return false;
    }
    if (k === 'groove') {
      const d = dep(fp.grooveDepth), p = back(d, '');
      p.cut.note = `CNC: ${strips(x0, x1, z0, z1, d)}`;
      return false;
    }
    if (k === 'shakerGroove') {
      if (fw < 15) return slab();
      const d = dep(fp.recess), gd = Math.max(0.5, Math.min(Number(fp.grooveDepth) || 2, maxD - d));
      const p = back(d + gd, '');
      ring(0, fw, d + gd);
      p.cut.note = `CNC: shaker recess ${d} mm, frame ${r1(fw)} mm; panel ${strips(x0 + fw, x1 - fw, z0 + fw, z1 - fw, gd, d)}`;
      return false;
    }
    if (k === 'frame5') {
      if (fw < 30 || h < 2 * fw + 60) return slab();
      const pt = Math.max(4, Math.min(Number(fp.panelT) || 10, ft - 4)), no = { ...ex, noEdge: true };
      const rail = { ...no, cut: { note: 'Rail length excludes tenons' } };
      box(`${code}-SL`, `${label} stile`, 'Frame', [x0, Y0, z0], [x0 + fw, Y1, z1], mat, no);
      box(`${code}-SR`, `${label} stile`, 'Frame', [x1 - fw, Y0, z0], [x1, Y1, z1], mat, no);
      box(`${code}-RB`, `${label} rail`, 'Frame', [x0 + fw, Y0, z0], [x1 - fw, Y1, z0 + fw], mat, rail);
      box(`${code}-RT`, `${label} rail`, 'Frame', [x0 + fw, Y0, z1 - fw], [x1 - fw, Y1, z1], mat, rail);
      box(code, `${label} panel`, 'Front', [x0 + fw - 10, Y0 + 4, z0 + fw - 10], [x1 - fw + 10, Y0 + 4 + pt, z1 - fw + 10], S.mat.front, { ...no, thickness: pt, cut: { note: 'Panel includes 10 mm groove engagement per side' } });
      return false;
    }
    if (k === 'jpull') {
      const lp = Math.max(10, Math.min(Number(fp.lip) || 22, h * 0.3)), bottom = S.type === 'wall' && kind !== 'drawer';
      box(code, label, 'Front', [x0, Y0, bottom ? z0 + lp : z0], [x1, Y1, bottom ? z1 : z1 - lp], S.mat.front, { ...ex, cut: full(`CNC: J-pull finger lip ${r1(lp)} mm along the ${bottom ? 'bottom' : 'top'} edge`) });
      rel(x0, x1, bottom ? z0 : z1 - lp, bottom ? z0 + lp : z1, Math.max(5, ft * 0.4));
      return true;
    }
    return slab();
  }

  /** Glazed door: board frame (cut list), aluminium frame (hardware, metres) or frameless toughened glass. */
  function glassDoor(code, label, x0, x1, row, mover, ins = 0) {
    // the unit's own setting wins over the catalogue zone default
    const mode = S.frontParams?.glass || row.glass || fp.glass, z0 = row.z0, z1 = row.z1, Y0 = yF0 + ins, Y1 = yF1 + ins;
    const ex = { tag: 'Fronts', mover };
    if (mode === 'frameless') {
      box(code + '-GL', label + ' glass', 'Glass', [x0, Y0, z0], [x1, Y0 + 6, z1], S.mat.glass, { ...ex, thickness: 6, cut: { note: 'Toughened glass, polished edges, hinge cut-outs' } });
      frameless++;
      return;
    }
    const alu = mode === 'alu', fw = Math.min(S.frontParams?.glassW ?? row.glassW ?? fp.glassW, (x1 - x0) / 3, (z1 - z0) / 3);
    const fm = alu ? fp.glassFinish || 'M-BLACK' : S.mat.front, fx = alu ? { ...ex, noCut: true } : ex, yb = alu ? Y0 + Math.min(20, S.ft) : Y1;
    box(code + '-FL', label + ' frame', 'Frame', [x0, Y0, z0], [x0 + fw, yb, z1], fm, fx);
    box(code + '-FR', label + ' frame', 'Frame', [x1 - fw, Y0, z0], [x1, yb, z1], fm, fx);
    box(code + '-FB', label + ' frame', 'Frame', [x0 + fw, Y0, z0], [x1 - fw, yb, z0 + fw], fm, fx);
    box(code + '-FT', label + ' frame', 'Frame', [x0 + fw, Y0, z1 - fw], [x1 - fw, yb, z1], fm, fx);
    box(code + '-GL', label + ' glass', 'Glass', [x0 + fw - 8, Y0 + 7, z0 + fw - 8], [x1 - fw + 8, Y0 + 11, z1 - fw + 8], S.mat.glass, { ...ex, thickness: 4 });
    if (alu) hw('GF-ALU', `Aluminium glass-door frame ${r1(fw)} mm (${materialName(fm)})`, r1((2 * (x1 - x0 + z1 - z0)) / 1000), 'm');
  }

  // ---- shadow gap under wall units: a dark 2 mm reveal along the back of the bottom (reads as the contact shadow
  // where the unit meets the wall in renders; drawn only, never a part)
  if (S.shadowGap && S.type === 'wall') prims.push({ t: 'box', code: 'SHADOW', label: 'Shadow gap', role: 'Shadow', tag: 'Cabinets', min: [t, Math.max(60, S.d - 80), z0 - 2], size: [W - 2 * t, Math.min(78, S.d - 60), 2], mat: 'M-BLACK' });

  // ---- under-cabinet LED
  if (S.led && S.type === 'wall') {
    prims.push({ t: 'box', code: 'LED', label: 'LED strip', role: 'LED', tag: 'Lights', min: [t + 10, 30, z0 - 6], size: [W - 2 * t - 20, 12, 6], mat: 'L-WARM' });
    hw('LED-STRIP', 'LED strip 2700K', r1((W - 2 * t - 20) / 1000), 'm');
  }

  /**
   * Handle on one front. handle = { code, finish, orient auto|horizontal|vertical, inset (offset from the edge),
   * pos auto|left|right|center (door handles: auto = opening edge), length (0 = model length), rot 0|90|180|270 }.
   */
  function addHandle(row, kind, x0, x1, mId, n, k, yF = yF0, hingeLeft = null) {
    const h = handle, HS = S.handle;
    const finish = HS.finish === 'FRONT' ? S.mat.front : HS.finish || 'M-STEEL';
    const off = HS.inset ?? 40;
    const isDrawer = kind === 'drawer' || kind === 'flap';
    const horizontalStyle = ['edge', 'tab', 'cup', 'recessed'].includes(h.style);
    let orient = HS.orient;
    if (orient === 'auto' || !orient) orient = isDrawer || horizontalStyle ? 'horizontal' : 'vertical';
    const rot = ((Math.round(numOr(HS.rot, 0) / 90) * 90) % 360 + 360) % 360;
    if ((rot === 90 || rot === 270) && !horizontalStyle) orient = orient === 'vertical' ? 'horizontal' : 'vertical';
    const span = orient === 'vertical' ? row.z1 - row.z0 : x1 - x0;
    let L = numOr(HS.length, 0) > 0 ? clamp(Number(HS.length), 20, Math.max(20, span - 40)) : h.length;
    const d = Math.max(5, h.dia), proj = h.projection;
    // model handle longer than a narrow front: largest 32 mm hole spacing that fits, same overhang
    let fitCc = 0;
    if (!(numOr(HS.length, 0) > 0) && h.cc > 0 && L > span - 40) {
      fitCc = Math.max(32, Math.floor((span - 40 - (h.length - h.cc)) / 32) * 32);
      L = fitCc + (h.length - h.cc);
    }
    const left = hingeLeft ?? (n === 1 ? S.hingeSide !== 'right' : k < n / 2);
    const pos = HS.pos || 'auto';
    let cx, cz;
    if (isDrawer) {
      cx = pos === 'left' ? x0 + off + L / 2 : pos === 'right' ? x1 - off - L / 2 : (x0 + x1) / 2;
      cz = kind === 'flap' ? row.z0 + off + d : row.z1 - row.z0 < 220 ? (row.z0 + row.z1) / 2 : row.z1 - off - d;
    } else {
      const atRight = pos === 'right' || (pos === 'auto' && left);
      cx = pos === 'center' ? (x0 + x1) / 2 : atRight ? x1 - off : x0 + off;
      const half = orient === 'vertical' ? L / 2 : d;
      if (S.type === 'wall') cz = row.z0 + off + half;
      else if (S.type === 'tall' || S.type === 'wardrobe') cz = Math.min(Math.max(1050, row.z0 + off + half), row.z1 - off - half);
      else cz = row.z1 - off - half;
      if (orient === 'horizontal' && pos !== 'center') cx = atRight ? x1 - off - L / 2 : x0 + off + L / 2;
    }
    const P = (o) => prims.push({ role: 'Handle', label: h.name, tag: 'Hardware', mat: finish, mover: mId, ...o });
    const along = orient === 'vertical' ? 'z' : 'x';
    const barAt = (len, dia, y) => (along === 'z'
      ? P({ t: 'cyl', c: [cx, y, cz - len / 2], r: dia / 2, len, axis: 'z' })
      : P({ t: 'cyl', c: [cx - len / 2, y, cz], r: dia / 2, len, axis: 'x' }));
    const cc = fitCc || (numOr(HS.length, 0) > 0 && h.cc ? Math.max(16, h.cc + (L - h.length)) : h.cc);
    const post = (s, len, dia) => P({ t: 'cyl', c: [along === 'x' ? cx + s : cx, yF, along === 'z' ? cz + s : cz], r: dia / 2, len, axis: '-y' });
    switch (h.style) {
      case 'bar':
      case 'arch':
        barAt(L, d, yF - proj + d / 2);
        post(-cc / 2, proj - d / 2, d * (h.style === 'arch' ? 1 : 0.8));
        post(cc / 2, proj - d / 2, d * (h.style === 'arch' ? 1 : 0.8));
        break;
      case 'square': {
        const yb = yF - proj;
        P(along === 'z' ? { t: 'box', min: [cx - d / 2, yb, cz - L / 2], size: [d, d, L] } : { t: 'box', min: [cx - L / 2, yb, cz - d / 2], size: [L, d, d] });
        for (const s of [-cc / 2, cc / 2]) {
          const px = along === 'x' ? cx + s : cx, pz = along === 'z' ? cz + s : cz;
          P({ t: 'box', min: [px - d * 0.35, yb + d, pz - d * 0.35], size: [d * 0.7, proj - d, d * 0.7] });
        }
        break;
      }
      case 'tbar':
        barAt(L, d, yF - proj + d / 2);
        post(0, proj - d / 2, d * 0.8);
        break;
      case 'knob':
        P({ t: 'cyl', c: [cx, yF, cz], r: d / 4, len: proj * 0.55, axis: '-y' });
        P({ t: 'cyl', c: [cx, yF - proj * 0.55, cz], r: d / 2, len: proj * 0.45, axis: '-y' });
        break;
      case 'knobsq':
        P({ t: 'box', min: [cx - d / 2, yF - proj, cz - d / 2], size: [d, proj, d] });
        break;
      case 'cup':
        P(along === 'z' ? { t: 'box', min: [cx - 14, yF - proj, cz - L / 2], size: [28, proj, L] } : { t: 'box', min: [cx - L / 2, yF - proj, cz - 14], size: [L, proj, 28] });
        break;
      case 'edge':
      case 'tab': {
        const onBottom = S.type === 'wall' && !isDrawer;
        const edgeZ = onBottom ? row.z0 : row.z1;
        const ex = isDrawer ? cx : pos === 'center' ? cx : left ? x1 - off - L / 2 : x0 + off + L / 2;
        P({ t: 'box', min: [ex - L / 2, yF - proj, onBottom ? edgeZ - 1 : edgeZ - 2], size: [L, proj + S.ft, 3] });
        P({ t: 'box', min: [ex - L / 2, yF - proj, onBottom ? edgeZ - 1 : edgeZ - 22], size: [L, 2, 23] });
        break;
      }
      default:
        P(along === 'z' ? { t: 'box', min: [cx - 12, yF - 1.5, cz - L / 2], size: [24, 2, L], mat: 'M-BLACK' } : { t: 'box', min: [cx - L / 2, yF - 1.5, cz - 12], size: [L, 2, 24], mat: 'M-BLACK' });
    }
    // drilling data on the front part: HANDLE_DRILL (through from the outer face; edge pulls: screw pilots on the inner face)
    const base = { type: 'HANDLE_DRILL', handle: h.code, style: h.style, spacing: cc || 0 };
    if (h.style === 'recessed') {
      frontOp(mId, [[cx, cz]], ([[x, z]]) => ({ ...base, type: 'HANDLE_POCKET', face: 'outer', x, z, w: along === 'x' ? L + 2 : 26, h: along === 'x' ? 26 : L + 2, depth: Math.min(h.projection || 10, S.ft - 5) }));
    } else if (h.style === 'edge' || h.style === 'tab') {
      const onBottom = S.type === 'wall' && !isDrawer, ex = isDrawer || pos === 'center' ? cx : left ? x1 - off - L / 2 : x0 + off + L / 2, ez = onBottom ? row.z0 + 9 : row.z1 - 9;
      frontOp(mId, [-cc / 2, cc / 2].map((s) => [ex + s, ez]), (holes) => ({ ...base, face: 'inner', dia: 3, depth: Math.min(10, S.ft - 6), through: false, holes }));
    } else {
      const offs = cc > 0 && !['knob', 'knobsq', 'tbar'].includes(h.style) ? [-cc / 2, cc / 2] : [0];
      frontOp(mId, offs.map((s) => (along === 'x' ? [cx + s, cz] : [cx, cz + s])), (holes) => ({ ...base, face: 'outer', dia: 5, through: true, holes }));
    }
  }

  function applianceZone(row, x0, x1) {
    const app = row.app || 'oven';
    const zh = row.z1 - row.z0;
    const name = { micro: 'Built-in microwave', coffee: 'Built-in coffee machine', warmer: 'Warming drawer', steam: 'Built-in steam oven' }[app] || 'Built-in oven';
    const A = (code, label, o) => prims.push({ t: 'box', code: `AP${row.idx}-${code}`, label: `${name} ${label}`.trim(), role: 'Appliance', tag: 'Appliances', ...o });
    A('BODY', '', { min: [t + 3, 0, row.z0 + 2], size: [W - 2 * t - 6, innerD - 40, zh - 4], mat: 'A-INNER' });
    const strip = Math.min(90, zh * 0.18);
    A('PANEL', 'panel', { min: [x0, yF0, row.z1 - strip], size: [x1 - x0, yF1 - yF0, strip], mat: 'A-STEEL' });
    A('DISPLAY', 'display', { min: [x0 + (x1 - x0) * 0.4, yF0 - 0.5, row.z1 - strip * 0.7], size: [(x1 - x0) * 0.2, 0.5, strip * 0.4], mat: 'A-DISPLAY' });
    if (app === 'micro' || app === 'coffee') {
      A('DOOR', 'door', { min: [x0, yF0, row.z0], size: [(x1 - x0) * 0.72, yF1 - yF0, zh - strip], mat: 'A-GLASS' });
      A('CTRL', 'controls', { min: [x0 + (x1 - x0) * 0.72, yF0, row.z0], size: [(x1 - x0) * 0.28, yF1 - yF0, zh - strip], mat: 'A-STEEL' });
    } else {
      A('DOOR', 'door', { min: [x0, yF0, row.z0], size: [x1 - x0, yF1 - yF0, zh - strip], mat: 'A-GLASS' });
      prims.push({ t: 'cyl', code: `AP${row.idx}-HANDLE`, label: `${name} handle`, role: 'Appliance', tag: 'Appliances', c: [x0 + 60, yF0 - 28, row.z1 - strip - 30], r: 7, len: x1 - x0 - 120, axis: 'x', mat: 'A-STEEL' });
      for (const s of [70, x1 - x0 - 70]) prims.push({ t: 'cyl', code: `AP${row.idx}-POST`, label: name, role: 'Appliance', tag: 'Appliances', c: [x0 + s, yF0, row.z1 - strip - 30], r: 5, len: 24, axis: '-y', mat: 'A-STEEL' });
    }
    hw({ micro: 'AP-MICRO', coffee: 'AP-COFFEE', warmer: 'AP-WARMER', steam: 'AP-STEAM' }[app] || 'AP-OVEN', `${name} (appliance)`, 1);
  }

  if (frameless) extra.push('Frameless glass doors: use glass-door hinges and order toughened glass with hinge cut-outs.');
  if (fst.kind === 'jpull' && withHandles) extra.push('J-pull fronts have an integrated grip, so handles are left off.');
  if (V.on && withHandles) extra.push('Vertical channel doors open without handles.');
  if (V.recess && vSingle) extra.push(`The ${vRight ? 'right' : 'left'} side is ${r1(V.recess)} mm shallower at the front for the vertical channel.`);
  if (inset) extra.push('Inset fronts sit inside the carcass opening: use inset hinges and fit the interior behind the fronts.');
  if (S.frontMount === 'inset' && hl) extra.push('Inset fronts are not combined with handleless channels — the fronts stay overlay.');
  if (L.overflow > 0.5) extra.push(`The fronts do not fit: ${L.overflow} mm too tall for the unit height. Reduce a front height.`);
  if (gap.clamped) extra.push('Door gaps are limited to 0–30 mm.');
  if (offN) extra.push(`${offN} front${offN > 1 ? 's are' : ' is'} switched off and left out of the cut list.`);
  if (shapedN) extra.push('Shaped fronts: the outline is routed on the CNC from the listed blank.');
  if (metal && drawers) extra.push('Metal drawer system: only the drawer bases are in the cut list; sides and backs come with the system.');
  return { prims, movers, parts: cutList(prims, S), hardware, bbox: bounds(prims), notes: [...notes(S), ...extra] };
}

/** Thickness axis of a board box and its L / W axes (L ≥ W), as the cut list reads them. */
function cutAxes(p, S) {
  const isFront = ['Front', 'EndPanel', 'Frame'].includes(p.role);
  const nominal = p.thickness || (p.role === 'Back' ? S.bt : isFront ? S.ft : S.t);
  const ti = p.size.reduce((bi, v, i) => (Math.abs(v - nominal) < Math.abs(p.size[bi] - nominal) ? i : bi), 0);
  const [li, wi] = [0, 1, 2].filter((i) => i !== ti).sort((a, b) => p.size[b] - p.size[a]);
  return { ti, li, wi };
}
/**
 * Per-part size override (part override `L` / `W` / `T` > 0): the box is scaled from its min corner so its
 * cut length / width / thickness become the target, and a cut blank on the part follows.
 */
export function scaleToCut(p, o, S) {
  if (!o || !(o.L > 0 || o.W > 0 || o.T > 0) || p.t !== 'box') return p;
  const { ti, li, wi } = cutAxes(p, S), size = [...p.size];
  if (o.L > 0) size[li] = Number(o.L);
  if (o.W > 0) size[wi] = Number(o.W);
  if (o.T > 0) { size[ti] = Number(o.T); p.thickness = Number(o.T); }
  p.size = size;
  if (p.cut) p.cut = { ...p.cut, ...(o.L > 0 && p.cut.L ? { L: Number(o.L) } : {}), ...(o.W > 0 && p.cut.W ? { W: Number(o.W) } : {}), ...(o.T > 0 && p.cut.T ? { T: Number(o.T) } : {}) };
  p.scaled = true;
  return p;
}

/** Cut list from board primitives, identical panels grouped. Part overrides add `edges`, `grain`, a `note` and extra `ops`. */
export function cutList(prims, S) {
  const parts = [];
  for (const p of prims) {
    if (p.t !== 'box' || !BOARD_ROLES.has(p.role) || p.noCut) continue;
    const isFront = ['Front', 'EndPanel', 'Frame'].includes(p.role);
    const { ti } = cutAxes(p, S);
    const [L, Wd] = p.size.filter((_, i) => i !== ti).sort((a, b) => b - a);
    const band = p.noEdge || ['Back', 'DrawerBase', 'Glass'].includes(p.role) ? null : isFront ? S.edges.front : p.role.startsWith('Drawer') ? '0.4 mm' : S.edges.body;
    let edges = !band ? { L1: '-', L2: '-', W1: '-', W2: '-' } : isFront ? { L1: band, L2: band, W1: band, W2: band } : { L1: band, L2: '-', W1: '-', W2: '-' };
    const o = S.overrides?.[p.code];
    if (o?.edges) edges = { ...edges, ...o.edges }; // per-part edge banding
    const c = p.cut || {}, note = [c.note, o?.note].filter(Boolean).join('; ');
    parts.push({ code: p.code, name: p.label, role: p.role, L: r1(c.L ?? L), W: r1(c.W ?? Wd), T: r1(c.T ?? p.size[ti]), qty: 1, mat: p.mat, edges, ...(note ? { note } : {}), ...(o?.grain ? { grain: o.grain } : {}), ...(c.ops || o?.ops?.length ? { ops: [...(c.ops || []), ...(o?.ops || [])] } : {}) });
  }
  return groupParts(parts);
}
/**
 * Group identical rows (role, size, material, edges, note, grain). Rows whose machining `ops` differ (mirrored
 * handle holes) still group; the group then carries `opsByCode` { code: ops } for every member.
 */
export function groupParts(parts) {
  const grouped = [];
  for (const p of parts) {
    const key = `${p.role.replace(/Left|Right/, '')}|${p.L}|${p.W}|${p.T}|${p.mat}|${JSON.stringify(p.edges)}|${p.note || ''}${p.grain ? `|${p.grain}` : ''}`;
    const g = grouped.find((x) => x.key === key);
    if (!g) { grouped.push({ ...p, key, codes: [p.code] }); continue; }
    g.qty++; g.codes.push(p.code);
    if (g.opsByCode || JSON.stringify(g.ops || null) !== JSON.stringify(p.ops || null)) {
      g.opsByCode ||= Object.fromEntries(g.codes.slice(0, -1).map((c) => [c, g.ops || []]));
      g.opsByCode[p.code] = p.ops || [];
    }
  }
  return grouped;
}

/**
 * L-shaped corner unit with two folding doors. Built for the right-hand corner (second arm runs
 * along the right wall towards the room) and mirrored for the left. Arm A: x 0..w, y 0..d;
 * arm B: x w-d..w, y -(arm2-d)..0. Backs on y = d and x = w.
 */
function buildCornerL(S) {
  const prims = [], movers = [], hardware = [];
  const W = S.w, D = S.d, H = S.h, t = S.t, z0 = S.plinth || 0, L2 = S.arm2 || S.w;
  const yB = -(L2 - D);          // far end of arm B
  const xB = W - D;              // inner face line of arm B
  const ov = S.overrides || {};
  const box = (code, label, role, min, max, mat, extra = {}) => {
    const o = ov[code]; if (o && (o.dx || o.dy || o.dz)) max = [max[0] + (+o.dx || 0), max[1] + (+o.dy || 0), max[2] + (+o.dz || 0)]; // per-part size trim
    const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    if (size.some((v) => v <= 0.01)) return;
    prims.push(scaleToCut({ t: 'box', code, label, role, min, size, mat: ov[code]?.mat || mat, tag: extra.tag || 'Cabinets', ...extra }, o, S));
  };
  const hw = (code, name, qty, unit = 'pcs') => { const ex = hardware.find((h) => h.code === code); if (ex) ex.qty += qty; else hardware.push({ code, name, qty, unit }); };
  const za = z0 + t, zb = z0 + H - t;
  box('SIDE-L', 'Left side', 'SideLeft', [0, 0, za], [t, D, zb], S.mat.body);
  box('SIDE-B', 'End side', 'SideRight', [xB, yB, za], [W, yB + t, zb], S.mat.body);
  box('BOTTOM-A', 'Bottom A', 'Bottom', [0, 0, z0], [W, D, za], S.mat.body);
  box('BOTTOM-B', 'Bottom B', 'Bottom', [xB, yB, z0], [W, 0, za], S.mat.body);
  box('TOP-A', 'Top A', 'Top', [0, 0, zb], [W, D, z0 + H], S.mat.body);
  box('TOP-B', 'Top B', 'Top', [xB, yB, zb], [W, 0, z0 + H], S.mat.body);
  box('BACK-A', 'Back panel A', 'Back', [0, D, z0], [W + S.bt, D + S.bt, z0 + H], S.mat.back);
  box('BACK-B', 'Back panel B', 'Back', [W, yB, z0], [W + S.bt, D, z0 + H], S.mat.back);
  if (S.shelves > 0) {
    const zs = z0 + H / 2 - t / 2;
    box('SHELF-A', 'Shelf A', 'Shelf', [t + 0.5, 0, zs], [W - 0.5, D - 10, zs + t], S.mat.body);
    box('SHELF-B', 'Shelf B', 'Shelf', [xB, yB + t + 0.5, zs], [W - 10, 0, zs + t], S.mat.body);
    hw('SP-PIN', 'Shelf support pin', 8);
  }
  // legs + kickboards on both open faces
  if (z0 > 0) {
    const leg = LEG_STYLES[(S.legStyle || 0) % LEG_STYLES.length];
    const spots = [[60, 60], [60, D - 60], [W - 60, D - 60], [xB + 60, yB + 60], [W - 60, yB + 60]];
    spots.forEach(([x, y], i) => prims.push({ t: 'cyl', code: `LEG-${i + 1}`, label: leg.name, role: 'Leg', tag: 'Hardware', c: [x, y, 0], r: leg.d / 2, len: z0, axis: 'z', mat: leg.finish }));
    hw(leg.code, `${leg.name} ${z0} mm`, spots.length);
    if (S.kickboard) {
      box('KICK-A', 'Kickboard A', 'Kick', [0, 50, 0], [xB + 50, 66, z0 - 3], S.mat.kick, { thickness: 16 });
      box('KICK-B', 'Kickboard B', 'Kick', [xB + 50, yB, 0], [xB + 66, 50, z0 - 3], S.mat.kick, { thickness: 16 });
    }
  }
  // two doors meeting at the inner corner: A hinged on the left, B hinged at the far end of arm B
  const g = S.gaps, yF0 = -(S.ft + 2), yF1 = -2;
  const fz0 = z0 + g.bottom, fz1 = z0 + H - g.top;
  box('DOOR-A', 'Corner door A', 'Front', [g.side, yF0, fz0], [xB + yF0 - 1, yF1, fz1], S.mat.front, { tag: 'Fronts', mover: 'MA' });
  box('DOOR-B', 'Corner door B', 'Front', [xB + yF0, yB + g.side, fz0], [xB + yF1, yF1, fz1], S.mat.front, { tag: 'Fronts', mover: 'MB' });
  // door B is carried by door A (bi-fold hinge at the inner corner) and folds behind it as A opens
  movers.push({ id: 'MA', type: 'door', pivot: [g.side, yF0, 0], angle: -100 });
  movers.push({ id: 'MB', type: 'door', follow: 'MA', pivot: [xB + yF1, yF1, 0], angle: -90 });
  const fh = fz1 - fz0;
  hw(S.hinge, 'Hinge (corner doors)', 2 * (fh <= 900 ? 2 : 3));
  hw('HG-FOLD', 'Folding door connector hinge', 2);
  // handles near the inner corner
  const h = HANDLES.find((x) => x.code === S.handle?.code);
  if (h && !S.handleless?.on) {
    const L = h.style === 'knob' || h.style === 'knobsq' ? h.dia : h.length, d = Math.max(6, h.dia), proj = h.projection, cz = fz1 - (S.handle.inset ?? 40) - L / 2;
    const fin = S.handle.finish === 'FRONT' ? S.mat.front : S.handle.finish || 'M-STEEL';
    const P = (o, m) => prims.push({ role: 'Handle', label: h.name, tag: 'Hardware', mat: fin, mover: m, ...o });
    P({ t: 'cyl', c: [xB + yF0 - 45, yF0 - proj + d / 2, cz - L / 2], r: d / 2, len: L, axis: 'z' }, 'MA');
    P({ t: 'cyl', c: [xB + yF0 - 45, yF0, cz], r: d / 3, len: proj - d / 2, axis: '-y' }, 'MA');
    P({ t: 'cyl', c: [xB + yF0 - proj + d / 2, -45, cz - L / 2], r: d / 2, len: L, axis: 'z' }, 'MB');
    P({ t: 'cyl', c: [xB + yF0, -45, cz], r: d / 3, len: proj - d / 2, axis: '-x' }, 'MB');
    hw(h.code, `${h.name} · ${S.handle.finish === 'FRONT' ? 'as fronts' : materialName(fin)}`, 2);
  }
  if (S.side === 'left') mirrorX(prims, movers, W);
  return { prims, movers, parts: cutList(prims, S), hardware, bbox: bounds(prims), notes: ['L-corner: order the worktop as two pieces or one L-shaped piece.'] };
}

/** Mirror a right-handed unit into its left-handed version (x → W − x). */
function mirrorX(prims, movers, W) {
  for (const p of prims) {
    if (p.t === 'box') p.min = [W - p.min[0] - p.size[0], p.min[1], p.min[2]];
    else if (p.c) {
      const ax = p.axis || '';
      if (ax === 'x') { p.c = [W - p.c[0] - p.len, p.c[1], p.c[2]]; }
      else if (ax === '-x') { p.c = [W - p.c[0], p.c[1], p.c[2]]; p.axis = 'x'; }
      else p.c = [W - p.c[0], p.c[1], p.c[2]];
    }
    if (p.pts) p.pts = p.pts.map((q) => [W - q[0], q[1], q[2]]);
  }
  for (const m of movers) if (m.pivot) { m.pivot = [W - m.pivot[0], m.pivot[1], m.pivot[2]]; if (m.type === 'door') m.angle = -m.angle; }
}

const BOARD_ROLES = new Set(['SideLeft', 'SideRight', 'Bottom', 'Top', 'Rail', 'Back', 'Shelf', 'FixedShelf', 'Divider', 'Front', 'Kick', 'EndPanel', 'Frame', 'Glass', 'DrawerSide', 'DrawerEnd', 'DrawerBase']);
const nameOf = (list, code) => list.find((x) => x.code === code)?.name || code;

function notes(S) {
  const n = [];
  if (S.w > 600 && (S.zones || []).some((z) => (z.kind === 'door' || z.kind === 'glass') && (z.n || 1) === 1)) n.push('Single door wider than 600 mm — consider two doors.');
  if (S.w < 150) n.push('Very narrow unit — check that hinges and runners fit.');
  if (S.handleless?.on && S.handle?.code !== 'none') n.push('Handleless profile is on, so handles are hidden.');
  // fitting limits (mechanism presets carry min/max cabinet sizes where the manufacturer publishes them)
  const used = new Set((S.mechanisms || []).map((m) => m?.code).filter(Boolean));
  for (const z of S.zones || []) if (z.kind === 'flap') used.add(z.lift || S.lift);
  for (const c of used) {
    const m = MECHANISMS.find((x) => x.code === c);
    if (!m) continue;
    const chk = (v, lo, hi, what) => { if (lo && v < lo) n.push(`${m.name}: ${what} ${v} mm is below the ${lo} mm minimum.`); if (hi && v > hi) n.push(`${m.name}: ${what} ${v} mm is above the ${hi} mm maximum.`); };
    chk(S.w, m.minW, m.maxW, 'width'); chk(S.h, m.minH, m.maxH, 'height'); chk(S.d, m.minD, 0, 'depth');
    if (m.verify && S.mechanisms?.some((x) => x?.code === c)) n.push(`${m.name}: family preset — verify dimensions with the manufacturer.`);
  }
  return n;
}

/** Apply a primitive's rotX then rotZ (degrees) plus `pos` — same order as the viewer. */
export function rotPoint([x, y, z], p) {
  const ax = ((p.rotX || 0) * Math.PI) / 180, az = ((p.rotZ || 0) * Math.PI) / 180;
  const y1 = y * Math.cos(ax) - z * Math.sin(ax), z1 = y * Math.sin(ax) + z * Math.cos(ax);
  return [x * Math.cos(az) - y1 * Math.sin(az) + p.pos[0], x * Math.sin(az) + y1 * Math.cos(az) + p.pos[1], z1 + p.pos[2]];
}

export function bounds(prims) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  const add = (a, b) => { for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], a[i]); mx[i] = Math.max(mx[i], b[i]); } };
  for (const p of prims) {
    if (p.t === 'box' && p.pos) {
      const pts = [];
      for (const i of [0, 1]) for (const j of [0, 1]) for (const k of [0, 1]) pts.push(rotPoint([p.min[0] + i * p.size[0], p.min[1] + j * p.size[1], p.min[2] + k * p.size[2]], p));
      add([0, 1, 2].map((n) => Math.min(...pts.map((q) => q[n]))), [0, 1, 2].map((n) => Math.max(...pts.map((q) => q[n]))));
    } else if (p.t === 'box') add(p.min, [p.min[0] + p.size[0], p.min[1] + p.size[1], p.min[2] + p.size[2]]);
    else if (p.t === 'cyl' || p.t === 'cone') {
      const r = Math.max(p.r, p.r2 || 0), c = p.c;
      const i = { x: 0, y: 1, z: 2 }[p.axis.replace('-', '')], neg = p.axis.startsWith('-');
      const a = [c[0] - r, c[1] - r, c[2] - r], b = [c[0] + r, c[1] + r, c[2] + r];
      if (neg) { a[i] = c[i] - p.len; b[i] = c[i]; } else { a[i] = c[i]; b[i] = c[i] + p.len; }
      if (p.scaleY) { const cy = c[1]; a[1] = cy - (cy - a[1]) * p.scaleY; b[1] = cy + (b[1] - cy) * p.scaleY; }
      add(a, b);
    } else if (p.t === 'sphere') add(p.c.map((v) => v - p.r), p.c.map((v) => v + p.r));
    else if (p.t === 'tube') add([0, 1, 2].map((n) => Math.min(...p.pts.map((q) => q[n])) - p.r), [0, 1, 2].map((n) => Math.max(...p.pts.map((q) => q[n])) + p.r));
    else if (p.t === 'torus') { const e = p.R + p.r; add([p.c[0] - e, p.c[1] - e, p.c[2] - p.r], [p.c[0] + e, p.c[1] + e, p.c[2] + p.r]); }
  }
  if (mn[0] === Infinity) return { min: [0, 0, 0], max: [1, 1, 1] };
  return { min: mn, max: mx };
}
