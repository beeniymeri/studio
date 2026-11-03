// Sheet optimiser (nesting). Packs the cut list onto stock sheets per material + thickness.
//
// Engines: MaxRects (best short side / best area / best long side fit), Guillotine (least waste,
// four split rules) and a panel-saw strip packer. "Auto" runs a best-of search over piece
// orderings × engines (and the sheet turned 90° when nothing is grain-locked) and keeps the result
// with the best lexicographic score vector for the chosen objective.
//
// The engine part (nestPieces / nestParts) is pure: no DOM, testable in Node.
// Sheet coordinates: x runs along the sheet length (SL), y along the sheet width (SW).
// A piece's w is its length L, h its width W; rot = true means L runs across the sheet.

import { board, materialName, appearance } from '../core/materials.js';
import { register, REGISTRY } from '../core/registry.js';
import { productionMaterial, machineDB, DEFAULT_ALIAS_MACHINE } from '../production/prodmat.js';
const LS = () => (typeof window !== 'undefined' ? window.localStorage : null); // browser only (no Node warning)

// ---------------------------------------------------------------- settings
export const NEST_DEFAULTS = {
  kerf: 4, trimL: 10, trimR: 10, trimT: 10, trimB: 10,
  rotate: true, grainLock: true,
  algorithm: 'auto',          // auto | bssf | baf | blsf | guillotine | saw
  level: 'advanced',          // quick | standard | advanced | extreme
  objective: 'material',      // material | balanced | saw
  preferred: 'auto',          // auto | length | width (panel-saw strip direction; auto also tries the turned sheet)
  stripMode: 'wide_first',    // wide_first | narrow_first | wide_middle | narrow_middle
  minRemnant: 150,
  sheetSource: 'material',    // material | custom
  sheetL: 2800, sheetW: 2070,
  sheets: {},                 // sheet profiles: 'mat|T' / 'mat' / 'type:<board group>|T' / 'type:<board group>' → { L, W }
  offcuts: '', offcutGroup: '',
  skipWorktops: true,
};
const KEY = 'profin-nesting';
// Settings live in the project (room.nestSettings) once the app points us at it; this browser keeps the last
// used settings as the default for new projects.
let PROJECT = { get: () => null, set: null };
/** Where the project's optimiser settings are read / written (the app sets this at start). */
export function setSettingsSource(get, set) { PROJECT = { get: typeof get === 'function' ? get : () => null, set: typeof set === 'function' ? set : null }; cache.clear(); }
const merged = (s) => ({ ...NEST_DEFAULTS, ...(s || {}), sheets: { ...(s?.sheets || {}) } });
export function loadNestSettings() {
  try { const p = PROJECT.get(); if (p) return merged(p); } catch { /* fall back to the browser default */ }
  try { return merged(JSON.parse(LS()?.getItem(KEY) || 'null')); } catch { return merged(null); }
}
export function saveNestSettings(s) {
  try { LS()?.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
  if (PROJECT.set) try { PROJECT.set(JSON.parse(JSON.stringify(s))); } catch (e) { console.warn(e); }
}
// Production materials (room.production): REAL mode nests what is really cut; machine aliases name the groups.
let PRODUCTION = () => null;
export function setProductionSource(fn) { PRODUCTION = typeof fn === 'function' ? fn : () => null; cache.clear(); }

// ---------------------------------------------------------------- physical panel identity
const ROLE_WORDS = /\b(carcass|carcase|body|korpus|side|sides|left|right|bottom|top|shelf|shelves|back|backs|front|fronts|door|doors|drawer|drawers|plinth|kick|kickboard|filler|end|panel|part)\b/g;
/** Canonical material name: lower case, role words and the thickness stripped, so "Body oak 18 mm" and "Shelf oak" match. */
export function canonicalMaterial(name) {
  const s = String(name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\d+(?:[.,]\d+)?\s*mm\b/g, ' ').replace(/[_\-/]+/g, ' ');
  const out = s.replace(ROLE_WORDS, ' ').replace(/\s+/g, ' ').trim();
  return out || s.replace(/\s+/g, ' ').trim();
}
const hash = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(16); };
/**
 * Physical panel group key: `machine:<machine material>|T` for real production materials with a machine name,
 * else canonical material + finish (texture → colour → decor) + thickness (2 dp). Two codes that are the same
 * board (same decor, texture / colour and thickness) nest on the same sheets.
 */
export function panelIdentity(mat, T, { machineMat = '', real = false } = {}, boardFn = board) {
  const t = (+T || 0).toFixed(2);
  if (real && machineMat) return `machine:${machineMat.toLowerCase()}|${t}`;
  const b = boardFn(mat), ap = (b ? { ...b } : null) || appearance(mat) || {};
  const base = canonicalMaterial(b?.name || materialName(mat));
  const finish = ap.image ? `texture:${hash(String(ap.image))}` : ap.tex ? `texture:${ap.tex}|color:${String(ap.color || '').toLowerCase()}` : ap.color ? `color:${String(ap.color).toLowerCase()}` : `decor:${base}`;
  return `material:${base}|${finish}|${t}`;
}

// ---------------------------------------------------------------- helpers
const EPS = 0.001;
const trimOf = (o) => ({ left: +o.trimL || 0, right: +o.trimR || 0, top: +o.trimT || 0, bottom: +o.trimB || 0 });
const usableOf = (W, H, t) => ({ w: Math.max(0, W - t.left - t.right), h: Math.max(0, H - t.top - t.bottom) });

/** May this piece turn 90° on the sheet? Explicit grain blocks it when the grain lock is on. */
export function rotationAllowed(p, allowRot, grainLock) {
  if (!allowRot) return false;
  const g = p.grain || 'auto';
  if (g === 'locked') return false;
  if (grainLock && (g === 'length' || g === 'width')) return false;
  return true;
}

// The first free rectangle reaches one kerf beyond the usable area: the saw cut that follows a
// piece lies in the trim at the far edges, so a piece as long as the usable length still fits.
const startFree = (u, K) => [{ x: 0, y: 0, w: u.w + K, h: u.h + K }];

function splitFreeRects(free, used) {
  const out = [];
  for (const f of free) {
    if (used.x >= f.x + f.w || used.x + used.w <= f.x || used.y >= f.y + f.h || used.y + used.h <= f.y) { out.push(f); continue; }
    if (used.x > f.x) out.push({ x: f.x, y: f.y, w: used.x - f.x, h: f.h });
    if (used.x + used.w < f.x + f.w) out.push({ x: used.x + used.w, y: f.y, w: f.x + f.w - (used.x + used.w), h: f.h });
    if (used.y > f.y) out.push({ x: f.x, y: f.y, w: f.w, h: used.y - f.y });
    if (used.y + used.h < f.y + f.h) out.push({ x: f.x, y: used.y + used.h, w: f.w, h: f.y + f.h - (used.y + used.h) });
  }
  const r = out.filter((q) => q.w > 0.5 && q.h > 0.5);
  return r.filter((a, i) => !r.some((b, j) => j !== i && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h && (j < i || a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h)));
}

function bestPlacement(sheet, p, o, K, strategy) {
  let best = null;
  const rots = rotationAllowed(p, o.rotate, o.grainLock) ? [false, true] : [false];
  for (const f of sheet.free) for (const rot of rots) {
    const w = rot ? p.h : p.w, h = rot ? p.w : p.h, rw = w + K, rh = h + K;
    if (rw > f.w + EPS || rh > f.h + EPS) continue;
    const dw = f.w - rw, dh = f.h - rh;
    const score = strategy === 'baf' ? f.w * f.h - rw * rh : strategy === 'blsf' ? Math.max(dw, dh) * 1e5 + Math.min(dw, dh) : Math.min(dw, dh) * 1e5 + Math.max(dw, dh);
    if (!best || score < best.score) best = { x: f.x, y: f.y, w, h, rw, rh, rot, score };
  }
  return best;
}

const CMP = {
  area: (x, y) => y.w * y.h - x.w * x.h || Math.max(y.w, y.h) - Math.max(x.w, x.h),
  long: (x, y) => Math.max(y.w, y.h) - Math.max(x.w, x.h) || y.w * y.h - x.w * x.h,
  perimeter: (x, y) => y.w + y.h - (x.w + x.h) || y.w * y.h - x.w * x.h,
  width: (x, y) => y.w - x.w || y.h - x.h,
  height: (x, y) => y.h - x.h || y.w - x.w,
  short: (x, y) => Math.min(y.w, y.h) - Math.min(x.w, x.h) || y.w * y.h - x.w * x.h,
  aspect: (x, y) => Math.abs(y.w / y.h - 1) - Math.abs(x.w / x.h - 1) || y.w * y.h - x.w * x.h,
  same_width: (x, y) => Math.round(y.w / 10) - Math.round(x.w / 10) || y.h - x.h || y.w * y.h - x.w * x.h,
  same_height: (x, y) => Math.round(y.h / 10) - Math.round(x.h / 10) || y.w - x.w || y.w * y.h - x.w * x.h,
};
export function sortPieces(pieces, order) {
  const a = [...pieces];
  if (String(order).endsWith('_rev')) return a.sort(CMP[order.slice(0, -4)] || CMP.area).reverse();
  return a.sort(CMP[order] || CMP.area);
}
function seeded(pieces, seed) {
  const hash = (p, i) => { let h = (seed * 2654435761 + i * 97) >>> 0; const k = `${p.name}|${p.w}|${p.h}|${p.uid}`; for (let j = 0; j < k.length; j++) { h ^= k.charCodeAt(j); h = Math.imul(h, 16777619) >>> 0; } return h; };
  return pieces.map((p, i) => ({ p, k: hash(p, i) })).sort((a, b) => a.k - b.k).map((x) => x.p);
}
function stripSorted(pieces, mode, horizontal) {
  const dim = (p) => (horizontal ? p.h : p.w);
  const base = [...pieces].sort((a, b) => dim(b) - dim(a) || b.w * b.h - a.w * a.h);
  if (mode === 'narrow_first') return base.reverse();
  if (mode === 'wide_middle' || mode === 'narrow_middle') {
    const src = mode === 'wide_middle' ? base : [...base].reverse(), left = [], right = [];
    src.forEach((p, i) => (i % 2 ? right : left).push(p));
    return left.reverse().concat(right);
  }
  return base;
}
const newSheet = (u, K, W, H) => ({ free: startFree(u, K), items: [], sheetW: W, sheetH: H, source: 'standard' });

// ---------------------------------------------------------------- engines (pieces must be pre-sorted)
function packMaxRects(pieces, W, H, o, strategy) {
  const K = o.kerf, t = o.trim, u = usableOf(W, H, t), sheets = [], overflow = [];
  for (const p of pieces) {
    let sh = null, c = null;
    for (const s of sheets) { const q = bestPlacement(s, p, o, K, strategy); if (q && (!c || q.score < c.score)) { c = q; sh = s; } }
    if (!c) {
      const s = newSheet(u, K, W, H);
      c = bestPlacement(s, p, o, K, strategy);
      if (!c) { overflow.push(p); continue; }
      sheets.push(s); sh = s;
    }
    sh.items.push({ ...p, x: c.x + t.left, y: c.y + t.top, w: c.w, h: c.h, rot: c.rot });
    sh.free = splitFreeRects(sh.free, { x: c.x, y: c.y, w: c.rw, h: c.rh });
  }
  return { sheets, overflow };
}

function splitGuillotine(f, b, rule) {
  const dw = f.w - b.rw, dh = f.h - b.rh;
  const horizontal = [{ x: f.x + b.rw, y: f.y, w: dw, h: b.rh }, { x: f.x, y: f.y + b.rh, w: f.w, h: dh }];
  const vertical = [{ x: f.x + b.rw, y: f.y, w: dw, h: f.h }, { x: f.x, y: f.y + b.rh, w: b.rw, h: dh }];
  let hz;
  if (rule === 'long_axis') hz = dw > dh;
  else if (rule === 'min_area') hz = dw * b.rh + f.w * dh <= dw * f.h + b.rw * dh;
  else if (rule === 'max_area') hz = Math.max(dw * b.rh, f.w * dh) >= Math.max(dw * f.h, b.rw * dh);
  else hz = dw <= dh; // short_axis
  return (hz ? horizontal : vertical).filter((r) => r.w > 0.5 && r.h > 0.5);
}
function packGuillotine(pieces, W, H, o, rule = 'short_axis') {
  const K = o.kerf, t = o.trim, u = usableOf(W, H, t), sheets = [], overflow = [];
  for (const p of pieces) {
    const rots = rotationAllowed(p, o.rotate, o.grainLock) ? [false, true] : [false];
    const pick = (cands) => {
      let best = null;
      for (const [s, fi] of cands) for (const rot of rots) {
        const f = s.free[fi], w = rot ? p.h : p.w, h = rot ? p.w : p.h, rw = w + K, rh = h + K;
        if (rw > f.w + EPS || rh > f.h + EPS) continue;
        const ss = Math.min(f.w - rw, f.h - rh), ls = Math.max(f.w - rw, f.h - rh), score = (f.w * f.h - rw * rh) * 1e5 + ss * 100 + ls;
        if (!best || score < best.score) best = { s, fi, rot, w, h, rw, rh, x: f.x, y: f.y, score };
      }
      return best;
    };
    let best = pick(sheets.flatMap((s) => s.free.map((_, i) => [s, i])));
    if (!best) {
      const s = newSheet(u, K, W, H);
      best = pick([[s, 0]]);
      if (!best) { overflow.push(p); continue; }
      sheets.push(s);
    }
    const s = best.s, f = s.free.splice(best.fi, 1)[0];
    s.items.push({ ...p, x: best.x + t.left, y: best.y + t.top, w: best.w, h: best.h, rot: best.rot });
    s.free.push(...splitGuillotine(f, best, rule));
  }
  return { sheets, overflow };
}

function packPanelSaw(pieces, W, H, o, direction = 'length', stripMode = 'wide_first') {
  const K = o.kerf, t = o.trim, u = usableOf(W, H, t), uw = u.w, uh = u.h, hz = direction !== 'width', sheets = [], overflow = [];
  for (const p of stripSorted(pieces, stripMode, hz)) {
    const vs = rotationAllowed(p, o.rotate, o.grainLock) ? [{ w: p.w, h: p.h, rot: false }, { w: p.h, h: p.w, rot: true }] : [{ w: p.w, h: p.h, rot: false }];
    let ch = null, chS = null, chB = null;
    const trySheet = (sh) => {
      for (const v of vs) {
        for (const b of sh.bands) {
          const fits = hz ? v.h <= b.size + EPS && b.cursor + v.w <= uw + EPS : v.w <= b.size + EPS && b.cursor + v.h <= uh + EPS;
          if (!fits) continue;
          const cross = hz ? v.h : v.w, along = hz ? v.w : v.h;
          const score = (b.size - cross) * along + (hz ? uw - (b.cursor + v.w) : uh - (b.cursor + v.h)) * 0.001;
          if (!ch || score < ch.score) { ch = { ...v, score }; chS = sh; chB = b; }
        }
        const start = sh.bands.length ? sh.bands.reduce((a, b) => Math.max(a, b.start + b.size), 0) + K : 0;
        const fitsNew = hz ? v.w <= uw + EPS && start + v.h <= uh + EPS : v.h <= uh + EPS && start + v.w <= uw + EPS;
        if (fitsNew) { const score = hz ? (uw - v.w) * v.h : (uh - v.h) * v.w; if (!ch || score < ch.score) { ch = { ...v, score, newBand: true, start }; chS = sh; chB = null; } }
      }
    };
    for (const sh of sheets) trySheet(sh);
    if (!ch) { const sh = { items: [], bands: [], free: [], sheetW: W, sheetH: H, source: 'standard' }; trySheet(sh); if (!ch) { overflow.push(p); continue; } sheets.push(sh); }
    let band = chB;
    if (ch.newBand) { band = { start: ch.start, size: hz ? ch.h : ch.w, cursor: 0 }; chS.bands.push(band); }
    const x = hz ? band.cursor : band.start, y = hz ? band.start : band.cursor;
    chS.items.push({ ...p, x: x + t.left, y: y + t.top, w: ch.w, h: ch.h, rot: ch.rot });
    band.cursor += (hz ? ch.w : ch.h) + K;
  }
  for (const sh of sheets) {
    const free = [];
    if (hz) { let end = 0; for (const b of sh.bands) { end = Math.max(end, b.start + b.size); if (b.cursor < uw - 0.5) free.push({ x: b.cursor, y: b.start, w: uw - b.cursor + K, h: b.size }); } if (end + K < uh) free.push({ x: 0, y: end + K, w: uw + K, h: uh - end }); }
    else { let end = 0; for (const b of sh.bands) { end = Math.max(end, b.start + b.size); if (b.cursor < uh - 0.5) free.push({ x: b.start, y: b.cursor, w: b.size, h: uh - b.cursor + K }); } if (end + K < uw) free.push({ x: end + K, y: 0, w: uw - end, h: uh + K }); }
    sh.free = free.filter((r) => r.w > 0.5 && r.h > 0.5);
    delete sh.bands;
  }
  return { sheets, overflow };
}

// ---------------------------------------------------------------- scoring
function mergeIntervals(iv) {
  if (!iv.length) return 0;
  const a = iv.map(([p, q]) => [Math.min(p, q), Math.max(p, q)]).sort((x, y) => x[0] - y[0]);
  let total = 0, cur = a[0].slice();
  for (let i = 1; i < a.length; i++) { const q = a[i]; if (q[0] <= cur[1] + 0.5) cur[1] = Math.max(cur[1], q[1]); else { total += cur[1] - cur[0]; cur = q.slice(); } }
  return total + cur[1] - cur[0];
}
/** Saw-cut length estimate: piece edges not on the trim border, merged per cut line. */
export function sheetCutLength(sheet, t) {
  const v = new Map(), h = new Map(), add = (m, k, a, b) => { const kk = (Math.round(k * 10) / 10).toFixed(1); (m.get(kk) || m.set(kk, []).get(kk)).push([a, b]); };
  for (const p of sheet.items) {
    if (Math.abs(p.x - t.left) > 1) add(v, p.x, p.y, p.y + p.h);
    if (Math.abs(p.x + p.w - (sheet.sheetW - t.right)) > 1) add(v, p.x + p.w, p.y, p.y + p.h);
    if (Math.abs(p.y - t.top) > 1) add(h, p.y, p.x, p.x + p.w);
    if (Math.abs(p.y + p.h - (sheet.sheetH - t.bottom)) > 1) add(h, p.y + p.h, p.x, p.x + p.w);
  }
  let len = 0;
  v.forEach((a) => { len += mergeIntervals(a); });
  h.forEach((a) => { len += mergeIntervals(a); });
  return len;
}
/** Free rectangles clipped to the usable area (they may reach one kerf into the trim). */
const clipFree = (s, t) => { const u = usableOf(s.sheetW, s.sheetH, t); return (s.free || []).map((f) => ({ x: f.x, y: f.y, w: Math.min(f.x + f.w, u.w) - f.x, h: Math.min(f.y + f.h, u.h) - f.y })).filter((f) => f.w > 0.5 && f.h > 0.5); };

function scoreOf(r, objective, t) {
  let used = 0, area = 0, freeLargest = 0, fragments = 0, rotations = 0, cut = 0;
  for (const s of r.sheets) {
    const u = usableOf(s.sheetW, s.sheetH, t), fr = clipFree(s, t);
    used += s.items.reduce((a, p) => a + p.w * p.h, 0);
    area += u.w * u.h;
    freeLargest += Math.max(0, ...fr.map((f) => f.w * f.h));
    fragments += fr.length;
    rotations += s.items.filter((p) => p.rot).length;
    cut += sheetCutLength(s, t);
  }
  const waste = Math.max(0, area - used), ov = r.overflow.length, n = r.sheets.length;
  if (objective === 'saw') return [ov, n, cut, fragments, waste, rotations, -freeLargest];
  if (objective === 'balanced') return [ov, n, waste, cut, fragments, rotations, -freeLargest];
  return [ov, n, waste, -freeLargest, cut, fragments, rotations];
}
const better = (a, b) => { if (!b) return true; for (let i = 0; i < a.length; i++) { if (a[i] < b[i] - 1e-6) return true; if (a[i] > b[i] + 1e-6) return false; } return false; };

const LEVELS = {
  quick: { orders: ['area', 'long'], strategies: ['bssf'], splits: [] },
  standard: { orders: ['area', 'long', 'width', 'height'], strategies: ['bssf', 'baf'], splits: ['short_axis'] },
  advanced: { orders: ['area', 'long', 'perimeter', 'width', 'height', 'short', 'aspect', 'same_width', 'same_height'], strategies: ['bssf', 'baf', 'blsf'], splits: ['short_axis', 'long_axis', 'min_area', 'max_area'] },
  extreme: { orders: ['area', 'long', 'perimeter', 'width', 'height', 'short', 'aspect', 'same_width', 'same_height', 'area_rev', 'long_rev', 'width_rev', 'height_rev'], strategies: ['bssf', 'baf', 'blsf'], splits: ['short_axis', 'long_axis', 'min_area', 'max_area'] },
};
export const ALGO_LABEL = { bssf: 'MaxRects · best short side', baf: 'MaxRects · best area', blsf: 'MaxRects · best long side', guillotine: 'Guillotine', saw: 'Panel saw strips' };

/** Turn a result packed on the sheet turned 90° back into the original orientation. */
function unturn(r, W, H) {
  for (const s of r.sheets) {
    s.items = s.items.map((p) => ({ ...p, x: p.y, y: p.x, w: p.h, h: p.w, rot: !p.rot }));
    s.free = (s.free || []).map((f) => ({ x: f.y, y: f.x, w: f.h, h: f.w }));
    s.sheetW = W; s.sheetH = H;
  }
  return r;
}

/**
 * Pack pieces [{ w, h, grain?, ... }] onto sheets W × H.
 * Returns { sheets:[{ items:[{...piece, x, y, w, h, rot}], free, sheetW, sheetH, source }], overflow, algorithm, order, candidates, turned }.
 */
export function nestPieces(pieces, W, H, opts = {}) {
  const o = { ...NEST_DEFAULTS, ...opts };
  o.kerf = Math.max(0, +o.kerf || 0);
  o.trim = trimOf(o);
  const algo = o.algorithm;
  const run = (fn, label, order, extra = {}) => ({ ...fn(), algorithm: label, order, ...extra });
  if (algo === 'guillotine') return { ...run(() => packGuillotine(sortPieces(pieces, 'area'), W, H, o, 'short_axis'), ALGO_LABEL.guillotine, 'area'), candidates: 1 };
  if (algo === 'saw') return { ...run(() => packPanelSaw(pieces, W, H, o, o.preferred === 'width' ? 'width' : 'length', o.stripMode), ALGO_LABEL.saw, o.stripMode), candidates: 1 };
  if (algo !== 'auto') return { ...run(() => packMaxRects(sortPieces(pieces, 'area'), W, H, o, algo), ALGO_LABEL[algo] || 'MaxRects', 'area'), candidates: 1 };

  const L = LEVELS[o.level] || LEVELS.advanced;
  const free = pieces.every((p) => rotationAllowed(p, o.rotate, o.grainLock));
  const frames = [{ W, H, o, turned: false }];
  if (free && o.preferred === 'auto' && Math.abs(W - H) > 0.1) frames.push({ W: H, H: W, o: { ...o, trim: { left: o.trim.top, right: o.trim.bottom, top: o.trim.left, bottom: o.trim.right } }, turned: true });
  let best = null, bestScore = null, candidates = 0;
  const evaluate = (r, f) => {
    candidates++;
    const sc = scoreOf(r, o.objective, f.o.trim);
    if (better(sc, bestScore)) { best = { r, f }; bestScore = sc; }
  };
  for (const f of frames) {
    for (const order of L.orders) {
      const sorted = sortPieces(pieces, order);
      for (const st of L.strategies) evaluate({ ...packMaxRects(sorted, f.W, f.H, f.o, st), algorithm: ALGO_LABEL[st], order }, f);
      for (const rule of L.splits) evaluate({ ...packGuillotine(sorted, f.W, f.H, f.o, rule), algorithm: `${ALGO_LABEL.guillotine} · ${rule.replace('_', ' ')}`, order }, f);
    }
  }
  const f0 = frames[0];
  if (o.level === 'advanced' || o.level === 'extreme' || o.objective === 'saw') {
    const dirs = o.preferred === 'length' ? ['length'] : o.preferred === 'width' ? ['width'] : ['length', 'width'];
    const modes = o.level === 'extreme' ? ['wide_first', 'narrow_first', 'wide_middle', 'narrow_middle'] : [o.stripMode];
    for (const d of dirs) for (const m of modes) evaluate({ ...packPanelSaw(pieces, W, H, o, d, m), algorithm: `${ALGO_LABEL.saw} · ${d}`, order: m }, f0);
  }
  if (o.level === 'extreme') {
    for (let seed = 1; seed <= 18; seed++) {
      const rnd = seeded(pieces, seed);
      for (const st of L.strategies) evaluate({ ...packMaxRects(rnd, W, H, o, st), algorithm: `${ALGO_LABEL[st]} · multi-start`, order: `seed ${seed}` }, f0);
      if (seed <= 8) for (const rule of ['short_axis', 'min_area']) evaluate({ ...packGuillotine(rnd, W, H, o, rule), algorithm: `${ALGO_LABEL.guillotine} · multi-start`, order: `seed ${seed}` }, f0);
    }
  }
  const r = best.f.turned ? unturn(best.r, W, H) : best.r;
  return { ...r, candidates, turned: best.f.turned };
}

/** Parse "1200x800x2; 600x400" → [{w, h}, …] */
export function parseOffcuts(text) {
  const out = [];
  String(text || '').split(/[\n;,]+/).map((x) => x.trim()).filter(Boolean).forEach((line) => {
    const m = line.match(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)(?:\s*[x×*]\s*(\d+))?/i);
    if (!m) return;
    const q = Math.max(1, Math.min(50, parseInt(m[3] || '1', 10)));
    for (let i = 0; i < q; i++) out.push({ w: Math.max(+m[1], +m[2]), h: Math.min(+m[1], +m[2]) });
  });
  return out.filter((x) => x.w > 0 && x.h > 0);
}
function packOffcuts(pieces, offcuts, o) {
  const t = trimOf(o), K = Math.max(0, +o.kerf || 0), oo = { ...o, kerf: K, trim: t }, sheets = [];
  for (const oc of offcuts) { const u = usableOf(oc.w, oc.h, t); if (u.w > 1 && u.h > 1) sheets.push({ ...newSheet(u, K, oc.w, oc.h), source: 'offcut' }); }
  const remaining = [];
  for (const p of sortPieces(pieces, 'area')) {
    let c = null, sh = null;
    for (const s of sheets) { const q = bestPlacement(s, p, oo, K, 'bssf'); if (q && (!c || q.score < c.score)) { c = q; sh = s; } }
    if (!c) { remaining.push(p); continue; }
    sh.items.push({ ...p, x: c.x + t.left, y: c.y + t.top, w: c.w, h: c.h, rot: c.rot });
    sh.free = splitFreeRects(sh.free, { x: c.x, y: c.y, w: c.rw, h: c.rh });
  }
  return { sheets: sheets.filter((s) => s.items.length), remaining };
}

const GRAIN = { length: 'length', l: 'length', along: 'length', width: 'width', w: 'width', across: 'width', none: 'none', auto: 'auto', locked: 'locked', 'no-rotate': 'locked', norotate: 'locked' };

/**
 * Sheet size for a material, in this order: the machine's own sheet (the machine material list record the
 * alias points at) → saved profile (material + thickness → material → board type + thickness → board type →
 * custom size for all) → the material's own sheet → 2800 × 2070.
 */
export function sheetFor(mat, o, boardFn = board, { T, machineMat = '', machine = '' } = {}) {
  if (machineMat) {
    const rec = machineDB(machine || DEFAULT_ALIAS_MACHINE).materials.find((m) => m.name === machineMat && m.sheetL > 0 && m.sheetW > 0);
    if (rec) return { SL: +Math.max(rec.sheetL, rec.sheetW), SW: +Math.min(rec.sheetL, rec.sheetW), source: 'machine' };
  }
  const b = boardFn(mat), t = T != null ? String(+T) : null, grp = b?.group;
  for (const k of [t && `${mat}|${t}`, mat, grp && t && `type:${grp}|${t}`, grp && `type:${grp}`]) {
    const ov = k && o.sheets?.[k];
    if (ov?.L > 0 && ov?.W > 0) return { SL: +ov.L, SW: +ov.W, source: 'profile', profile: k };
  }
  if (o.sheetSource === 'custom' && o.sheetL > 0 && o.sheetW > 0) return { SL: +o.sheetL, SW: +o.sheetW, source: 'custom' };
  if (b?.sheetL > 0 && b?.sheetW > 0) return { SL: b.sheetL, SW: b.sheetW, source: 'material' };
  return { SL: 2800, SW: 2070, source: 'default' };
}

// ---------------------------------------------------------------- hand-edited sheets (UI-19)
// Sheets laid out by hand (js/modules/nest-manual.js) are kept as they are; every other piece of the
// group is optimised onto further sheets. Stored per group key 'mat|T': { SL, SW, sheets:[{ items:[{ uid, L, W, x, y, rot }] }] }.
let MANUAL = () => null;
/** Where hand-edited layouts come from (the app points this at model.room.nestManual). */
export function setManualSource(fn) { MANUAL = typeof fn === 'function' ? fn : () => null; cache.clear(); }
export const manualStore = () => MANUAL() || {};
/** Free rectangles (usable-area coordinates) left around placed items. */
export function freeAround(items, W, H, o) {
  const t = trimOf(o), K = Math.max(0, +o.kerf || 0), u = usableOf(W, H, t);
  let free = startFree(u, K);
  for (const p of items) free = splitFreeRects(free, { x: p.x - t.left, y: p.y - t.top, w: p.w + K, h: p.h + K });
  return free;
}
function manualFor(key, pieces, SL, SW, o) {
  const m = MANUAL()?.[key];
  if (!m?.sheets?.length) return null;
  if (m.SL !== SL || m.SW !== SW) return { stale: true };
  const byUid = new Map(pieces.map((p) => [p.uid, p])), used = new Set(), sheets = [];
  for (const s of m.sheets) {
    const items = [];
    for (const it of s.items || []) {
      const p = byUid.get(String(it.uid));
      if (!p || used.has(p.uid) || p.L !== it.L || p.W !== it.W) return { stale: true }; // the cut list changed: back to the optimiser
      used.add(p.uid);
      items.push({ ...p, x: +it.x || 0, y: +it.y || 0, w: it.rot ? p.h : p.w, h: it.rot ? p.w : p.h, rot: !!it.rot });
    }
    if (items.length) sheets.push({ items, free: freeAround(items, SL, SW, o), sheetW: SL, sheetH: SW, source: 'manual' });
  }
  return { sheets, used };
}

const cache = new Map();
/**
 * Nest a cut list (collect().parts). Pure: pass `boardFn` to override the material lookup.
 * Returns [{ mat, T, SL, SW, grain, sheets:[{ placed:[{x,y,w,h,name,unit,rot,order}], yield, ... }], overflow, stats }].
 */
export function nestParts(parts, opts = {}, boardFn = board) {
  const o = { ...NEST_DEFAULTS, ...opts };
  const prod = o.production !== undefined ? o.production : PRODUCTION();
  const aliasMachine = prod?.machine || DEFAULT_ALIAS_MACHINE, mdb = machineDB(aliasMachine);
  const sig = JSON.stringify([parts.map((p) => [p.role, p.L, p.W, p.T, p.mat, p.qty, p.grain, p.name, p.units?.[0]]), o, o.manual === false ? null : MANUAL(), prod, mdb]);
  if (boardFn === board && cache.has(sig)) return cache.get(sig);
  // groups = physical panel identity (production material when REAL, canonical decor / finish + thickness);
  // the group key stays 'mat|T' of the first material of the group (hand-edited layouts are stored under it)
  const groups = new Map(), info = new Map();
  for (const p of parts) {
    if (o.skipWorktops && p.role === 'Worktop') continue;
    if (/Gola|Profile/i.test(p.role || '')) continue;
    if (!(p.L > 0 && p.W > 0)) continue;
    const pm = prod ? productionMaterial({ production: prod }, p) : { mat: p.mat, T: p.T, machineMat: '', real: false, decor: materialName(p.mat) };
    const id = panelIdentity(pm.mat, pm.T, pm, boardFn);
    if (!info.has(id)) info.set(id, { key: `${pm.mat}|${pm.T}`, mat: pm.mat, T: pm.T, machineMat: pm.machineMat || '', decor: pm.decor || materialName(pm.mat), real: !!pm.real, mats: new Set() });
    info.get(id).mats.add(pm.mat);
    const k = info.get(id).key;
    const arr = groups.get(k) || groups.set(k, []).get(k);
    const b = boardFn(pm.mat);
    let g = GRAIN[String(p.grain || '').toLowerCase()] || (b?.grain ? 'length' : 'auto');
    for (let i = 0; i < p.qty; i++) {
      // grain across the part: pre-turn it so the grain still runs along the sheet length
      const across = g === 'width';
      arr.push({ uid: `${arr.length + 1}`, name: p.name, unit: p.units?.[0] || '', role: p.role, L: p.L, W: p.W, w: across ? p.W : p.L, h: across ? p.L : p.W, grain: across ? 'length' : g, grainSet: !!p.grain, code: p.code, edges: p.edges || null, srcMat: p.mat });
    }
  }
  const byKey = new Map([...info].map(([id, v]) => [v.key, { ...v, identity: id }]));
  const offcuts = parseOffcuts(o.offcuts);
  const out = [];
  for (const [key, pieces] of groups) {
    const gi = byKey.get(key), mat = gi.mat, T = Number(gi.T);
    const { SL, SW, source } = sheetFor(mat, o, boardFn, { T, machineMat: gi.machineMat, machine: aliasMachine });
    const grain = pieces.some((p) => !rotationAllowed(p, o.rotate, o.grainLock));
    const t = trimOf(o);
    let pre = [], rest = pieces;
    const man = o.manual === false ? null : manualFor(key, pieces, SL, SW, o), hand = man?.sheets || [];
    if (hand.length) rest = pieces.filter((p) => !man.used.has(p.uid));
    const useOff = offcuts.length && (o.offcutGroup ? o.offcutGroup === key : groups.size === 1);
    if (useOff) { const r = packOffcuts(rest, offcuts, o); pre = r.sheets; rest = r.remaining; }
    const r = rest.length ? nestPieces(rest, SL, SW, o) : { sheets: [], overflow: [], algorithm: 'Offcuts', order: '', candidates: 0 };
    const all = [...hand, ...pre, ...r.sheets];
    let used = 0, stock = 0, cut = 0;
    const sheets = all.map((s) => {
      const u = usableOf(s.sheetW, s.sheetH, t);
      const placedArea = s.items.reduce((a, p) => a + p.w * p.h, 0);
      const ordered = [...s.items].sort((a, b) => a.y - b.y || a.x - b.x);
      const placed = ordered.map((p, i) => ({ x: p.x, y: p.y, w: p.w, h: p.h, name: p.name, unit: p.unit, role: p.role, L: p.L, W: p.W, rot: !!p.rot, grain: p.grain, order: i + 1, uid: p.uid, pw: p.rot ? p.h : p.w, ph: p.rot ? p.w : p.h, canRot: rotationAllowed(p, o.rotate, o.grainLock), code: p.code, edges: p.edges, grainSet: p.grainSet, srcMat: p.srcMat }));
      const fr = clipFree(s, t).sort((a, b) => b.w * b.h - a.w * a.h);
      const rem = fr.find((f) => f.w >= o.minRemnant && f.h >= o.minRemnant) || null;
      const cl = sheetCutLength(s, t);
      used += placedArea; stock += u.w * u.h; cut += cl;
      return {
        placed, SL: s.sheetW, SW: s.sheetH, source: s.source || 'standard',
        yield: placedArea / (s.sheetW * s.sheetH), yieldUsable: u.w * u.h ? placedArea / (u.w * u.h) : 0,
        remnant: rem && { x: rem.x + t.left, y: rem.y + t.top, w: Math.round(rem.w), h: Math.round(rem.h) },
        cutLength: cl, wasteArea: u.w * u.h - placedArea,
      };
    });
    out.push({
      key, identity: gi.identity, mat, T, SL, SW, grain, sheetSource: source, sheets, manual: hand.length, manualStale: !!man?.stale,
      machineMat: gi.machineMat, decor: gi.decor, real: gi.real, materials: [...gi.mats], name: gi.machineMat || materialName(mat),
      overflow: r.overflow.map((p) => ({ name: p.name, unit: p.unit, L: p.L, W: p.W })),
      stats: {
        pieces: pieces.length, sheets: sheets.length, standard: r.sheets.length, offcuts: pre.length, manual: hand.length,
        usedArea: used, stockArea: stock, yield: stock ? used / stock : 0, waste: stock ? 1 - used / stock : 0,
        cutLength: cut, algorithm: r.algorithm, order: r.order, candidates: r.candidates, turned: !!r.turned,
      },
    });
  }
  if (boardFn === board) { cache.set(sig, out); if (cache.size > 24) cache.delete(cache.keys().next().value); }
  return out;
}

export function nestTotals(groups) {
  const T = { groups: groups.length, sheets: 0, pieces: 0, overflow: 0, used: 0, stock: 0, cut: 0, remnants: 0 };
  for (const g of groups) { T.sheets += g.sheets.length; T.pieces += g.stats.pieces; T.overflow += g.overflow.length; T.used += g.stats.usedArea; T.stock += g.stats.stockArea; T.cut += g.stats.cutLength; T.remnants += g.sheets.filter((s) => s.remnant).length; }
  T.yield = T.stock ? T.used / T.stock : 0;
  return T;
}

// ---------------------------------------------------------------- nesting export (the contract)
/**
 * The layout as one data object — every report and export that uses the sheets (nesting CSV / DXF, the
 * requirements, the printable nesting report, labels) takes it as input, so they all show the same layout:
 * { placements[], stock[], totals, optimization, trim, kerf, settings }. Placement edges are given in sheet
 * orientation (a turned piece maps top ← left, right ← top, bottom ← right, left ← bottom).
 */
let LAST = null;
export const lastNestingExport = () => LAST;
export function nestingExport(groups, o = loadNestSettings(), { project = '' } = {}) {
  const t = trimOf(o), r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;
  const band = (v) => (v && v !== '-' && v !== 'none' ? v : '');
  const placements = [], stock = [];
  let overrides = 0, candidates = 0;
  for (const g of groups) {
    const copies = new Map();
    candidates += g.stats.candidates || 0;
    g.sheets.forEach((s, si) => s.placed.forEach((p) => {
      const ck = `${p.unit}|${p.code || p.name}|${p.L}|${p.W}`, copy = (copies.get(ck) || 0) + 1;
      copies.set(ck, copy);
      const e = p.edges || {}, top = band(e.L2), bottom = band(e.L1), left = band(e.W1), right = band(e.W2);
      const edge = p.rot ? { top: left, right: top, bottom: right, left: bottom } : { top, bottom, left, right };
      if (p.grainSet) overrides++;
      placements.push({
        project_id: project, cabinet: p.unit, group: g.name, group_key: g.key, identity: g.identity, sheet: si + 1, cut_order: p.order, label: p.name, part_code: p.code || '', role: p.role, copy,
        x: r1(p.x), y: r1(p.y), w: r1(p.w), h: r1(p.h), length: p.L, width: p.W, rot: !!p.rot, rotation_deg: p.rot ? 90 : 0, grain_override: !!p.grainSet,
        mat: g.mat, source_material: p.srcMat || g.mat, decor: g.decor, machine_material: g.machineMat || '', color: appearance(g.mat)?.color || '', thickness: g.T, edge,
        algorithm: g.stats.algorithm || '', strategy: g.stats.order || '', order: p.order, sheetW: s.SL, sheetH: s.SW, stock_source: s.source === 'standard' ? g.sheetSource : s.source,
        kerf: +o.kerf || 0, trim_left: t.left, trim_right: t.right, trim_top: t.top, trim_bottom: t.bottom, optimization_level: o.level, objective: o.objective, preferred_direction: o.preferred,
      });
    }));
    const area = g.sheets.reduce((a, s) => a + s.SL * s.SW, 0);
    stock.push({ group: g.name, group_key: g.key, identity: g.identity, material: g.mat, decor: g.decor, machine_material: g.machineMat || '', thickness_mm: g.T, sheet_w_mm: g.SL, sheet_h_mm: g.SW, sheets: g.sheets.length,
      net_area_m2: r3(g.stats.usedArea / 1e6), stock_area_m2: r3(area / 1e6), yield_pct: area ? r1((g.stats.usedArea / area) * 100) : 0, waste_pct: area ? r1((1 - g.stats.usedArea / area) * 100) : 0, cut_length_m: r3(g.stats.cutLength / 1000), stock_source: g.sheetSource, overflow: g.overflow.length });
  }
  const T = nestTotals(groups), stockArea = stock.reduce((a, s) => a + s.stock_area_m2, 0);
  LAST = {
    format: 'PROFIN_NESTING_EXPORT_V1', generated_at: new Date().toISOString(), project, placements, stock,
    totals: { sheets: T.sheets, pieces: T.pieces, used_area_m2: r3(T.used / 1e6), stock_area_m2: r3(stockArea), yield_pct: stockArea ? r1((T.used / 1e6 / stockArea) * 100) : 0, waste_pct: stockArea ? r1((1 - T.used / 1e6 / stockArea) * 100) : 0, cut_length_m: r3(T.cut / 1000), overflow: T.overflow },
    optimization: { level: o.level, objective: o.objective, preferred: o.preferred, strip_mode: o.stripMode, algorithm: o.algorithm, candidates, use_offcuts: !!parseOffcuts(o.offcuts).length, manual_grain_override_count: overrides, rotate: !!o.rotate, grain_lock: !!o.grainLock },
    trim: t, kerf: +o.kerf || 0, settings: { sheetW: o.sheetL, sheetH: o.sheetW, sheetSource: o.sheetSource, minRemnant: o.minRemnant },
    overflow: groups.flatMap((g) => g.overflow.map((p) => ({ group: g.name, ...p }))),
  };
  return LAST;
}

// ---------------------------------------------------------------- report tab body
let settingsOpen = false; // keeps the settings panel open across re-renders
const escH = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f0 = (n, d = 0) => Number(n).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });

const SRC_LABEL = { machine: 'from the machine material list', profile: 'saved size', custom: 'custom size', material: 'from the material', default: 'default size' };
/** Sheet-size profile fields per board type (Carcass, Fronts, Backs …) used in the project. */
function typeSizes(groups, o, boardFn = board) {
  const types = [...new Set(groups.map((g) => boardFn(g.mat)?.group).filter(Boolean))];
  if (!types.length) return '';
  return `<div class="f span"><span>Sheet size per board type (L × W, empty = from the material)</span>${types.map((t) => { const v = o.sheets[`type:${t}`] || {}; return `<label style="display:inline-flex;gap:4px;align-items:center;margin-right:10px">${escH(t)} <input type="number" class="nest-sz" data-nest-sheet="type:${escH(t)}" data-dim="L" value="${v.L || ''}"/>×<input type="number" class="nest-sz" data-nest-sheet="type:${escH(t)}" data-dim="W" value="${v.W || ''}"/></label>`; }).join('')}</div>`;
}
/** HTML for the "Sheet layout" report tab. ctx: { swatch(mat) → html }. */
export function renderNestTab(parts, ctx = {}) {
  const o = loadNestSettings(), boardFn = board;
  const groups = nestParts(parts, o);
  const sw = ctx.swatch || (() => '');
  const T = nestTotals(groups);
  const opt = (v, l, cur) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${escH(l)}</option>`;
  const sel = (k, label, list) => `<label class="f"><span>${label}</span><select data-nest="${k}">${list.map(([v, l]) => opt(v, l, o[k])).join('')}</select></label>`;
  const nm = (k, label, extra = '') => `<label class="f"><span>${label}</span><input type="number" data-nest="${k}" value="${o[k]}" ${extra}/></label>`;
  const ck = (k, label) => `<label class="check"><input type="checkbox" data-nest="${k}" ${o[k] ? 'checked' : ''}/> ${label}</label>`;
  let h = `<details class="sec nest-settings" ${ctx.openSettings || settingsOpen ? 'open' : ''}><summary>Optimiser settings</summary><div class="fields nest-fields">
    ${sel('algorithm', 'Algorithm', [['auto', 'Auto (best of all)'], ['bssf', 'MaxRects · best short side'], ['baf', 'MaxRects · best area'], ['blsf', 'MaxRects · best long side'], ['guillotine', 'Guillotine'], ['saw', 'Panel saw strips']])}
    ${sel('level', 'Search level', [['quick', 'Quick'], ['standard', 'Standard'], ['advanced', 'Advanced'], ['extreme', 'Extreme (slow)']])}
    ${sel('objective', 'Objective', [['material', 'Fewest sheets / least waste'], ['balanced', 'Balanced'], ['saw', 'Shortest saw cuts']])}
    ${sel('preferred', 'Strip direction', [['auto', 'Auto'], ['length', 'Along the length'], ['width', 'Across the width']])}
    ${sel('stripMode', 'Strip order', [['wide_first', 'Wide strips first'], ['narrow_first', 'Narrow strips first'], ['wide_middle', 'Wide in the middle'], ['narrow_middle', 'Narrow in the middle']])}
    ${nm('kerf', 'Saw kerf (mm)', 'min="0" max="12" step="0.5"')}
    ${nm('trimL', 'Trim left (mm)', 'min="0" max="100"')}${nm('trimR', 'Trim right (mm)', 'min="0" max="100"')}${nm('trimT', 'Trim top (mm)', 'min="0" max="100"')}${nm('trimB', 'Trim bottom (mm)', 'min="0" max="100"')}
    ${nm('minRemnant', 'Useful offcut min. (mm)', 'min="20" step="10"')}
    ${sel('sheetSource', 'Sheet size', [['material', 'From the material'], ['custom', 'Custom for all']])}
    ${o.sheetSource === 'custom' ? nm('sheetL', 'Sheet length (mm)', 'min="300" step="10"') + nm('sheetW', 'Sheet width (mm)', 'min="300" step="10"') : ''}
    ${ck('rotate', 'Allow 90° rotation')}${ck('grainLock', 'Respect the grain')}${ck('skipWorktops', 'Leave worktops out')}
    <label class="f span"><span>Offcuts in stock (one per line: length×width×qty)</span><textarea data-nest="offcuts" rows="2" placeholder="1200x800x2">${escH(o.offcuts)}</textarea></label>
    ${groups.length > 1 ? `<label class="f span"><span>Use the offcuts for</span><select data-nest="offcutGroup">${opt('', '— none —', o.offcutGroup)}${groups.map((g) => opt(g.key, `${g.name} ${g.T} mm`, o.offcutGroup)).join('')}</select></label>` : ''}
    ${typeSizes(groups, o, boardFn)}</div><div class="btn-row"><button class="btn" data-nest-reset>Reset to defaults</button></div><p class="hint">Saved with the project. Sheet size order: the machine's material list → saved size (material, then board type) → custom size → the material's own sheet.</p></details>`;
  h += `<div class="stats"><div class="stat"><b>${T.sheets}</b><span>Sheets</span></div><div class="stat"><b>${T.pieces}</b><span>Pieces</span></div>
    <div class="stat"><b>${f0(T.yield * 100, 1)} %</b><span>Yield</span></div><div class="stat"><b>${f0((1 - T.yield) * 100, 1)} %</b><span>Waste</span></div>
    <div class="stat"><b>${f0(T.cut / 1000, 1)} m</b><span>Saw cuts</span></div><div class="stat"><b>${T.remnants}</b><span>Reusable offcuts</span></div>
    ${T.overflow ? `<div class="stat warn"><b>${T.overflow}</b><span>Too big for the sheet</span></div>` : ''}</div>`;
  if (!groups.length) return h + '<p class="empty">No panels to nest yet.</p>';
  for (const g of groups) {
    const key = g.key, S = g.stats, ov = o.sheets[g.mat];
    h += `<h4>${sw(g.mat)}${escH(g.name)}${g.machineMat ? ` <span class="hint">(${escH(g.decor)}${g.real ? ', real production material' : ''})</span>` : ''} ${g.T} mm — ${g.sheets.length} sheet${g.sheets.length === 1 ? '' : 's'} ${g.SL}×${g.SW}${g.grain ? ' · grain kept' : ''}</h4>
      ${g.materials.length > 1 ? `<p class="hint">Same board, nested together: ${g.materials.map((m) => escH(materialName(m))).join(' · ')}</p>` : ''}
      <p class="hint">${S.pieces} pieces · yield ${f0(S.yield * 100, 1)} % · waste ${f0(S.waste * 100, 1)} % · saw cuts ${f0(S.cutLength / 1000, 1)} m · ${escH(S.algorithm || '')}${S.candidates > 1 ? ` (best of ${S.candidates} layouts)` : ''}${S.offcuts ? ` · ${S.offcuts} offcut${S.offcuts > 1 ? 's' : ''} used` : ''}
      · sheet size (${escH(SRC_LABEL[g.sheetSource] || g.sheetSource)}) for this material <input type="number" class="nest-sz" data-nest-sheet="${escH(g.mat)}" data-dim="L" value="${ov?.L || ''}" placeholder="${g.SL}"/>×<input type="number" class="nest-sz" data-nest-sheet="${escH(g.mat)}" data-dim="W" value="${ov?.W || ''}" placeholder="${g.SW}"/></p>`;
    if (g.manual || g.manualStale) h += `<p class="hint">${g.manualStale ? 'The cut list or the sheet size changed — the hand-edited layout was dropped and the optimiser took over again.' : `${g.manual} sheet${g.manual > 1 ? 's' : ''} laid out by hand; the other pieces are optimised.`} <button class="btn" data-nest-unfreeze="${escH(key)}">Back to the optimiser</button></p>`;
    if (g.overflow.length) h += `<p class="hint" style="color:#b42318">Does not fit on a sheet: ${g.overflow.map((p) => `${escH(p.name)} ${p.L}×${p.W}`).join(', ')}</p>`;
    h += '<div class="sheet-wrap">';
    g.sheets.forEach((s, i) => {
      const sc = 300 / Math.max(s.SL, g.SL);
      const fs = Math.max(40, Math.round(s.SL / 40));
      h += `<div class="nest-sheet"><svg class="sheet" width="${Math.round(s.SL * sc)}" height="${Math.round(s.SW * sc)}" viewBox="0 0 ${s.SL} ${s.SW}">
        <rect x="0" y="0" width="${s.SL}" height="${s.SW}" fill="#f6f3ee" stroke="#999" stroke-width="4"/>
        <rect x="${o.trimL}" y="${o.trimT}" width="${s.SL - o.trimL - o.trimR}" height="${s.SW - o.trimT - o.trimB}" fill="none" stroke="#bbb" stroke-width="3" stroke-dasharray="20 14"/>
        ${s.remnant ? `<rect x="${s.remnant.x}" y="${s.remnant.y}" width="${s.remnant.w}" height="${s.remnant.h}" fill="#d9ead3" stroke="#6a9a5b" stroke-width="4" stroke-dasharray="16 10"><title>Reusable offcut ${s.remnant.w}×${s.remnant.h}</title></rect>` : ''}
        ${s.placed.map((p) => `<g><rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="${p.rot ? '#dfe7f2' : '#e8dcc8'}" stroke="#333" stroke-width="5"/><title>${p.order}. ${escH(p.name)} ${p.L}×${p.W}${p.rot ? ' (turned)' : ''} (${escH(p.unit)})</title>
          ${p.w > fs * 3 && p.h > fs * 1.4 ? `<text x="${p.x + p.w / 2}" y="${p.y + p.h / 2}" font-size="${fs}" text-anchor="middle" dominant-baseline="middle" fill="#222">${p.order} · ${Math.round(p.L)}×${Math.round(p.W)}</text>` : p.w > fs && p.h > fs ? `<text x="${p.x + p.w / 2}" y="${p.y + p.h / 2}" font-size="${fs}" text-anchor="middle" dominant-baseline="middle" fill="#222">${p.order}</text>` : ''}</g>`).join('')}</svg>
        <div class="sheet-cap">${s.source === 'offcut' ? `Offcut ${s.SL}×${s.SW}` : `Sheet ${i + 1}`}${s.source === 'manual' ? ' · ✋ by hand' : ''} · ${s.placed.length} parts · ${f0(s.yield * 100)} % used${s.remnant ? ` · offcut ${s.remnant.w}×${s.remnant.h}` : ''}</div>
        ${s.source !== 'offcut' ? `<button class="btn nest-edit" data-nest-edit="${escH(key)}" data-sheet="${i}" title="Move, turn and park pieces by hand on this sheet">✋ Edit by hand</button>` : ''}
        <details class="cut-order"><summary>Cutting order</summary><table class="grid" style="font-size:11px"><thead><tr><th>#</th><th>Part</th><th>Unit</th><th class="num">L×W</th><th class="num">X</th><th class="num">Y</th><th></th></tr></thead><tbody>
        ${s.placed.map((p) => `<tr><td>${p.order}</td><td>${escH(p.name)}</td><td>${escH(p.unit)}</td><td class="num">${p.L}×${p.W}</td><td class="num">${Math.round(p.x)}</td><td class="num">${Math.round(p.y)}</td><td>${p.rot ? '↻ 90°' : ''}</td></tr>`).join('')}</tbody></table></details></div>`;
    });
    h += '</div>';
  }
  return h;
}

// ---------------------------------------------------------------- settings events (Reports dialog)
if (typeof document !== 'undefined') {
  const st = document.createElement('style');
  st.textContent = `.nest-settings { margin-bottom: 10px; } .nest-fields { grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); }
    .nest-fields textarea { width: 100%; font: 12px var(--mono); }
    input.nest-sz { width: 64px; padding: 1px 4px; font-size: 11px; } .stat.warn b { color: #b42318; }
    .nest-sheet { max-width: 320px; } .cut-order summary { cursor: pointer; font-size: 11.5px; color: var(--muted); }
    @media print { .nest-settings { display: none; } .cut-order { display: block; } .cut-order[open] summary { display: none; } }`;
  document.head.appendChild(st);
  document.addEventListener('toggle', (e) => { if (e.target.classList?.contains('nest-settings')) settingsOpen = e.target.open; }, true);
  const rerender = () => { const A = globalThis.app; if (!A) return; const go = () => A.openReports('nest'); try { if (A.busy) A.busy('Optimising the sheets…', go).catch((e) => console.warn(e)); else go(); } catch (e) { console.warn(e); } };
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (!el?.closest?.('#modal-body')) return;
    const s = loadNestSettings();
    if (el.dataset.nest) {
      const k = el.dataset.nest;
      s[k] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Math.max(0, Number(el.value) || 0) : el.value;
      if (k === 'minRemnant') s[k] = Math.max(20, s[k]);
    } else if (el.dataset.nestSheet) {
      const m = el.dataset.nestSheet, cur = { ...(s.sheets[m] || {}) };
      cur[el.dataset.dim] = Number(el.value) || 0;
      if (cur.L > 0 && cur.W > 0) s.sheets[m] = cur; else if (!cur.L && !cur.W) delete s.sheets[m]; else { s.sheets[m] = cur; saveNestSettings(s); return; }
    } else return;
    saveNestSettings(s);
    rerender();
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest?.('[data-nest-reset]')) return;
    saveNestSettings({ ...NEST_DEFAULTS, sheets: {} });
    rerender();
  });
}

// the project keeps its optimiser settings; REAL production materials and machine names come from room.production
(REGISTRY.onStart ||= []).push((app) => {
  setSettingsSource(() => app.model?.room?.nestSettings || null, (s) => app.model.op('Sheet layout settings', () => app.model.updateRoom((r) => { r.nestSettings = s; })));
  setProductionSource(() => app.model?.room?.production || null);
});

register.sq({
  'Sheet size per board type (L × W, empty = from the material)': 'Formati i pllakës sipas llojit (G × Gj, bosh = nga materiali)', 'Same board, nested together:': 'E njëjta pllakë, optimizuar bashkë:',
  "Saved with the project. Sheet size order: the machine's material list → saved size (material, then board type) → custom size → the material's own sheet.":'Ruhet me projektin. Radha e formatit: lista e materialeve të makinës → formati i ruajtur (materiali, pastaj lloji) → formati i njëjtë → formati i materialit.',
  'from the machine material list': 'nga lista e materialeve të makinës', 'saved size': 'formati i ruajtur', 'custom size': 'formati i zgjedhur', 'from the material': 'nga materiali', 'default size': 'formati standard',
  'Optimiser settings': 'Cilësimet e optimizimit', 'Algorithm': 'Algoritmi', 'Auto (best of all)': 'Automatik (më i miri)', 'MaxRects · best short side': 'MaxRects · ana e shkurtër më e mirë',
  'MaxRects · best area': 'MaxRects · sipërfaqja më e mirë', 'MaxRects · best long side': 'MaxRects · ana e gjatë më e mirë', 'Guillotine': 'Gijotinë', 'Panel saw strips': 'Breza për sharrën e panelit',
  'Search level': 'Niveli i kërkimit', 'Quick': 'I shpejtë', 'Standard': 'Standard', 'Advanced': 'I avancuar', 'Extreme (slow)': 'Ekstrem (i ngadaltë)',
  'Objective': 'Objektivi', 'Fewest sheets / least waste': 'Më pak pllaka / më pak mbetje', 'Balanced': 'I balancuar', 'Shortest saw cuts': 'Prerjet më të shkurtra',
  'Strip direction': 'Drejtimi i brezave', 'Auto': 'Automatik', 'Along the length': 'Përgjatë gjatësisë', 'Across the width': 'Përgjatë gjerësisë',
  'Strip order': 'Renditja e brezave', 'Wide strips first': 'Brezat e gjerë së pari', 'Narrow strips first': 'Brezat e ngushtë së pari', 'Wide in the middle': 'Të gjerët në mes', 'Narrow in the middle': 'Të ngushtët në mes',
  'Saw kerf (mm)': 'Trashësia e sharrës (mm)', 'Trim left (mm)': 'Prerja anësore majtas (mm)', 'Trim right (mm)': 'Prerja anësore djathtas (mm)', 'Trim top (mm)': 'Prerja lart (mm)', 'Trim bottom (mm)': 'Prerja poshtë (mm)',
  'Useful offcut min. (mm)': 'Mbetja e dobishme min. (mm)', 'Sheet size': 'Formati i pllakës', 'From the material': 'Nga materiali', 'Custom for all': 'I njëjtë për të gjitha',
  'Sheet length (mm)': 'Gjatësia e pllakës (mm)', 'Sheet width (mm)': 'Gjerësia e pllakës (mm)', 'Allow 90° rotation': 'Lejo rrotullimin 90°', 'Respect the grain': 'Respekto drejtimin e fibrës',
  'Leave worktops out': 'Lëri jashtë pllakat e punës', 'Offcuts in stock (one per line: length×width×qty)': 'Mbetjet në stok (një për rresht: gjatësi×gjerësi×sasi)', 'Use the offcuts for': 'Përdor mbetjet për',
  '— none —': '— asnjë —', 'Reset to defaults': 'Rikthe parazgjedhjet', 'Sheets': 'Pllaka', 'Pieces': 'Pjesë', 'Yield': 'Rendimenti', 'Waste': 'Mbetje', 'Saw cuts': 'Prerje me sharrë',
  'Reusable offcuts': 'Mbetje të ripërdorshme', 'Too big for the sheet': 'Më të mëdha se pllaka', 'No panels to nest yet.': 'Ende pa panele për optimizim.', 'Cutting order': 'Radha e prerjes',
  'Part': 'Pjesa', 'Unit': 'Elementi', 'Optimising the sheets…': 'Po optimizohen pllakat…', '✋ Edit by hand': '✋ Ndrysho me dorë', 'Back to the optimiser': 'Kthehu te optimizuesi',
  'Move, turn and park pieces by hand on this sheet': 'Lëviz, rrotullo dhe lëri mënjanë pjesët me dorë në këtë pllakë',
});
