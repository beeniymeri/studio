// Wardrobe system: a full-height carcass split into vertical sections by dividers. Each section holds
// a stack of interior zones (bottom → top) separated by fixed shelves: hanging rails, shelves, inner
// drawers with their own fronts, shoe shelves, trouser pull-outs, open niches — or a "split" zone that
// divides again into its own sections (any depth up to 4 levels). Fronts are hinged doors (per section
// or evenly spread), aluminium-framed glass doors, 2–4 sliding panels on top/bottom tracks, or none.
// Optional top box, fillers (outside / inside / flush with the carcass), legs or round feet, recessed
// kickboard or a plinth front flush with the doors. Material roles: see MAT_ROLES.

import { register } from '../core/registry.js';
import { defaultSpec } from '../core/cabinet.js';
import { maker, clamp, num, nameOf, hingesFor, shiftX, r1, HINGES, RUNNERS, LIFTS, EXTRA_PRESETS } from './partkit.js';

const TYPE = 'wardrobeX';
const MAX_DEPTH = 4;
export const MIN_SECTION = 150, MIN_ZONE = 100, SIZE_TOL = 1.5;

export const ZONE_KINDS = [
  ['shelves', 'Shelves'], ['hangLong', 'Long hanging'], ['hangShort', 'Short hanging'], ['drawers', 'Inner drawers'],
  ['shoes', 'Shoe shelves'], ['trousers', 'Trouser pull-out'], ['open', 'Open niche'], ['split', 'Split into sections'],
];
const KIND_SET = new Set(ZONE_KINDS.map(([k]) => k));

/** Material roles of a wardrobe: key, label, fallback key (empty key → fallback). */
export const MAT_ROLES = [
  ['body', 'Carcass (all panels)', null], ['sideL', 'Left side', 'body'], ['sideR', 'Right side', 'body'], ['bottom', 'Bottom', 'body'], ['top', 'Top', 'body'],
  ['back', 'Back panel', null], ['shelf', 'Shelves', 'body'], ['divider', 'Dividers', 'body'], ['filler', 'Fillers', 'front'],
  ['drawerSide', 'Drawer sides', 'drawer'], ['drawerBack', 'Drawer backs & inner fronts', 'drawer'], ['drawerBottom', 'Drawer bottoms', 'back'], ['drawer', 'Drawer boxes', null],
  ['drawerFront', 'Inner drawer fronts', 'front'], ['front', 'Doors & flaps', null], ['kick', 'Kickboard', null], ['plinth', 'Plinth front', 'kick'],
  ['glass', 'Glass', null], ['frame', 'Glass door frames', null],
];
const FALLBACK = Object.fromEntries(MAT_ROLES.map(([k, , f]) => [k, f]));
/** Material of a role: own key, else its fallback chain. */
export function roleMat(M, key) { for (let k = key, i = 0; k && i < 5; k = FALLBACK[k], i++) if (M?.[k]) return M[k]; return M?.body; }

/** Ready-made section interiors (bottom → top; h = clear height, null = share the rest). */
export const SECTION_PRESETS = {
  shelves: { label: 'Shelves', zones: [{ kind: 'shelves', n: 5, h: null }] },
  long: { label: 'Long hanging + top shelf', zones: [{ kind: 'hangLong', h: null }, { kind: 'open', h: 330 }] },
  double: { label: 'Double hanging', zones: [{ kind: 'hangShort', h: 1000 }, { kind: 'hangShort', h: null }, { kind: 'open', h: 300 }] },
  drawersHang: { label: 'Drawers + hanging', zones: [{ kind: 'drawers', n: 4, h: 720 }, { kind: 'hangShort', h: null }, { kind: 'open', h: 300 }] },
  drawersShelves: { label: 'Drawers + shelves', zones: [{ kind: 'drawers', n: 4, h: 720 }, { kind: 'shelves', n: 4, h: null }] },
  linen: { label: 'Linen shelves', zones: [{ kind: 'shelves', n: 8, h: null }] },
  shoes: { label: 'Shoes + shelves', zones: [{ kind: 'shoes', n: 5, h: 900 }, { kind: 'shelves', n: 3, h: null }] },
  trousers: { label: 'Trousers + shelves', zones: [{ kind: 'trousers', h: 900 }, { kind: 'shelves', n: 3, h: null }] },
  open: { label: 'Open niche', zones: [{ kind: 'open', h: null }] },
};
export const sectionOf = (preset, w = null) => ({ w, zones: JSON.parse(JSON.stringify((SECTION_PRESETS[preset] || SECTION_PRESETS.shelves).zones)) });
export const DEFAULT_SECTIONS = [sectionOf('long'), sectionOf('shelves')];

// ------------------------------------------------------------------ layout (pure; shared by build, inspector and editor)

/** Clear sizes: fixed ones as given, the rest shared; each ≥ min. `warn` collects size problems. */
function splitWidths(list, total, min = MIN_SECTION, warn, what) {
  const n = list.length;
  let fixed = 0, flex = 0;
  for (const w of list) { if (w > 0) fixed += w; else flex++; }
  let k = 1;
  if (fixed > 0 && fixed + flex * min > total) { k = Math.max(0, total - flex * min) / fixed; warn?.push(`${what}: the fixed sizes (${r1(fixed)} mm) do not fit in ${r1(total)} mm — scaled down.`); }
  else if (!flex && Math.abs(fixed - total) > SIZE_TOL) warn?.push(`${what}: the sizes add up to ${r1(fixed)} mm but the space is ${r1(total)} mm (±${SIZE_TOL}) — the last one takes the difference.`);
  const fw = flex ? (total - fixed * k) / flex : 0;
  const out = list.map((w) => (w > 0 ? w * k : fw));
  if (!flex) out[n - 1] += total - out.reduce((a, b) => a + b, 0); // last one absorbs the remainder
  return out;
}

/** Check typed / imported sizes against the space: [] = ok, else messages. `avail` = space minus boards between. */
export function checkSizes(list, avail, min, what = 'Sizes') {
  const v = list.map(Number), err = [];
  if (!v.length || v.some((x) => !Number.isFinite(x))) return [`${what}: enter numbers separated by commas.`];
  const sum = v.reduce((a, b) => a + b, 0);
  if (Math.abs(sum - avail) > SIZE_TOL) err.push(`${what} add up to ${r1(sum)} mm; they must add up to ${r1(avail)} mm (±${SIZE_TOL}).`);
  if (v.some((x) => x < min)) err.push(`${what}: each one must be at least ${min} mm.`);
  return err;
}
export const parseCSV = (s) => String(s ?? '').split(/[,;\s]+/).filter(Boolean).map(Number);

/** Sections of one list (vertical split) between x0..x1, zones za..zb; recursive through split zones. */
function layoutList(list, x0, x1, za, zb, t, pre, path, depth, warn) {
  const n = list.length, avail = x1 - x0 - (n - 1) * t;
  const widths = splitWidths(list.map((s) => num(s?.w, 0)), avail, MIN_SECTION, warn, pre ? `Zone ${pre.replace(/-/g, '.')}` : 'Section widths');
  let x = x0;
  return list.map((s, k) => {
    s ||= sectionOf('shelves');
    const a = x, b = x + widths[k];
    x = b + t;
    const id = pre ? `${pre}.${k + 1}` : `${k + 1}`;
    const zonesIn = (Array.isArray(s.zones) ? s.zones : []).map((z, idx) => (z && KIND_SET.has(z.kind) ? { ...z, idx } : null)).filter(Boolean);
    const zones = zoneStack(zonesIn, za, zb, t, warn, id);
    for (const z of zones) {
      z.id = `${id}-${z.j + 1}`;
      z.path = `${path}.${k}.zones.${z.idx}`;
      if (z.kind === 'split') z.sub = depth < MAX_DEPTH && Array.isArray(z.sections) && z.sections.length ? layoutList(z.sections, a, b, z.za, z.zb, t, z.id, `${z.path}.sections`, depth + 1, warn) : [];
    }
    return { k, a, b, cw: b - a, src: s, id, label: id.replace(/-/g, '.'), path: `${path}.${k}`, listPath: path, zones, depth, za, zb };
  });
}

export function wardrobeLayout(S) {
  const W = clamp(num(S.w, 1800), 400, 6000), H = clamp(num(S.h, 2400), 700, 4000), D = clamp(num(S.d, 600), 300, 1200), t = clamp(num(S.t, 18), 8, 40);
  const fl = Math.max(0, num(S.fillers?.l, 0)), fr = Math.max(0, num(S.fillers?.r, 0)), ftop = Math.max(0, num(S.fillers?.t, 0));
  const fmode = ['inside', 'flushCarcass'].includes(S.fillers?.mode) ? S.fillers.mode : 'outside', inside = fmode !== 'outside';
  const Wc = inside ? Math.max(400, W - fl - fr) : W, Hc = inside ? Math.max(700, H - ftop) : H;
  const bt = clamp(num(S.bt, 8), 3, 18);
  const tbH = S.topBox?.on ? clamp(num(S.topBox.h, 400), 200, Hc / 2) : 0;
  const z0 = Math.max(0, num(S.plinth, 0));
  const secsIn = (Array.isArray(S.sections) && S.sections.length ? S.sections : DEFAULT_SECTIONS).slice(0, 10).map((s) => s || sectionOf('shelves'));
  const zm0 = z0 + t, zTb = tbH ? z0 + Hc - t - tbH - t : null, zm1 = tbH ? zTb : z0 + Hc - t;
  const warn = [];
  const secs = layoutList(secsIn, t, Wc - t, zm0, zm1, t, '', 'sections', 1, warn);
  return { W: Wc, H: Hc, D, t, bt, z0, tbH, zTb, zm0, zm1, secs, fl, fr, ftop, inside, fmode, Wtot: W, Htot: H, warn };
}

/** Interior zones of one section: clear heights, fixed shelves of thickness t between them. */
function zoneStack(zones, z0, z1, t, warn, id) {
  const n = zones.length;
  if (!n) return [];
  const total = z1 - z0 - (n - 1) * t;
  const hs = splitWidths(zones.map((z) => num(z.h, 0)), total, MIN_ZONE, warn, `Section ${id.replace(/-/g, '.')} zone heights`);
  let zc = z0;
  return zones.map((z, j) => { const r = { ...z, j, za: zc, zb: zc + hs[j], h: hs[j] }; zc += hs[j] + t; return r; });
}

/** Visit every section (any depth), parents first. */
export function eachSection(secs, fn) { for (const s of secs) { fn(s); for (const z of s.zones) if (z.sub) eachSection(z.sub, fn); } }
/** Loose shelf heights (bottom faces, absolute z) of a shelves zone: explicit `at` list if it fits, else even. */
export function shelfLevels(z, t) {
  const n = clamp(Math.round(num(z.n, Math.max(0, Math.round(z.h / 340) - 1))), 0, 24);
  const at = Array.isArray(z.at) && z.at.length === n ? z.at.map(Number) : null;
  if (at && at.every((v, i) => Number.isFinite(v) && v >= 0 && v + t <= z.h + 0.01 && (i === 0 || v >= at[i - 1] + t - 0.01))) return at.map((v) => z.za + v);
  const sp = (z.h - n * t) / (n + 1);
  return Array.from({ length: n }, (_, i) => z.za + (i + 1) * sp + i * t);
}

// ------------------------------------------------------------------ spec paths and structural edits (inspector + 2D editor)

export const getAt = (o, path) => String(path).split('.').reduce((a, k) => (a == null ? a : a[k]), o);
/** Make the default layout explicit so it can be edited. */
export function ensureSections(s) { if (!Array.isArray(s.sections) || !s.sections.length) s.sections = JSON.parse(JSON.stringify(DEFAULT_SECTIONS)); return s.sections; }
const clone = (v) => JSON.parse(JSON.stringify(v));

/** Remove the divider after item i of the section list at `listPath`: the two sections merge (the left contents stay). */
export function removeDivider(s, listPath, i) {
  ensureSections(s);
  const list = getAt(s, listPath);
  if (!Array.isArray(list) || i < 0 || i >= list.length - 1) return false;
  const a = list[i], b = list[i + 1], t = clamp(num(s.t, 18), 8, 40);
  a.w = a.w > 0 && b.w > 0 ? r1(a.w + t + b.w) : null;
  list.splice(i + 1, 1);
  if (list.length === 1 && listPath !== 'sections') {
    // the split zone has no divider left: it becomes a normal zone again
    const zPath = listPath.replace(/\.sections$/, ''), zp = zPath.split('.'), zi = Number(zp.pop()), zones = getAt(s, zp.join('.')), z = zones[zi];
    const inner = list[0].zones || [];
    if (inner.length <= 1) zones[zi] = { ...(inner[0] || { kind: 'open' }), h: z.h ?? null };
    else { const flex = z.h == null; zones.splice(zi, 1, ...inner.map((q, k) => ({ ...q, h: flex && k === inner.length - 1 ? null : q.h }))); }
  }
  return true;
}

/**
 * Put a divider into a zone (WAR-02): a section with one zone splits into two sections; any other
 * zone turns into a split zone of two sections. `x` = clear width of the left part (empty = half).
 */
export function addDivider(s, zonePath, x = null) {
  ensureSections(s);
  const p = zonePath.split('.'), zi = Number(p.pop()); p.pop();
  const secPath = p.join('.'), si = Number(p.pop()), listPath = p.join('.');
  const list = getAt(s, listPath), sec = list?.[si], z = sec?.zones?.[zi];
  if (!z) return false;
  const L = wardrobeLayout(s), node = findSection(L.secs, secPath), t = L.t;
  const cw = node ? node.cw : 600, left = x > 0 ? clamp(x, MIN_SECTION, cw - t - MIN_SECTION) : null;
  if (cw - t < 2 * MIN_SECTION) return false;
  if (sec.zones.length === 1) {
    const lw = left || (cw - t) / 2, onlyFlex = !(sec.w > 0) && list.filter((q) => !(q?.w > 0)).length === 1;
    sec.w = r1(lw);
    list.splice(si + 1, 0, { w: onlyFlex ? null : r1(cw - t - lw), zones: clone(sec.zones) });
    return true;
  }
  if (z.kind === 'split') return false;
  const inner = { ...clone(z), h: null };
  delete inner.sections;
  sec.zones[zi] = { kind: 'split', h: z.h ?? null, sections: [{ w: left ? r1(left) : null, zones: [inner] }, { w: null, zones: [clone(inner)] }] };
  return true;
}
/** After scaling: lists whose sizes are all fixed get their last size corrected so they fill the space exactly. */
export function fitFixed(s) {
  for (let d = 1; d <= MAX_DEPTH; d++) {
    const L = wardrobeLayout(s), t = L.t;
    const fixW = (path, span) => {
      const list = getAt(s, path);
      if (!Array.isArray(list) || !list.length || !list.every((q) => q?.w > 0)) return;
      const av = span - (list.length - 1) * t, sum = list.reduce((a, q) => a + Number(q.w), 0), last = list.at(-1);
      if (Math.abs(sum - av) > 0.05 && av - (sum - last.w) >= MIN_SECTION) last.w = r1(av - (sum - last.w));
    };
    if (d === 1) fixW('sections', L.W - 2 * t);
    eachSection(L.secs, (q) => {
      if (q.depth === d - 1) for (const z of q.zones) if (z.kind === 'split' && z.sub.length) fixW(`${z.path}.sections`, q.cw);
      if (q.depth !== d) return;
      const zs = getAt(s, q.path)?.zones;
      if (!zs || !q.zones.length || !q.zones.every((z) => zs[z.idx].h > 0)) return;
      const av = q.zb - q.za - (q.zones.length - 1) * t, sum = q.zones.reduce((a, z) => a + Number(zs[z.idx].h), 0), last = zs[q.zones.at(-1).idx];
      if (Math.abs(sum - av) > 0.05 && av - (sum - last.h) >= MIN_ZONE) last.h = r1(av - (sum - last.h));
    });
  }
}
export function findSection(secs, path) { let f = null; eachSection(secs, (q) => { if (q.path === path) f = q; }); return f; }
export function findZone(secs, path) { let f = null; eachSection(secs, (q) => { for (const z of q.zones) if (z.path === path) f = { sec: q, zone: z }; }); return f; }

/** Split a zone into n parts: axis 'v' (sections side by side) or 'h' (zones stacked); sizes = CSV clear sizes or null (equal). */
export function splitZone(s, zonePath, axis, n, sizes = null) {
  ensureSections(s);
  const L = wardrobeLayout(s), f = findZone(L.secs, zonePath);
  if (!f) return ['Zone not found.'];
  n = clamp(Math.round(n), 2, 10);
  const t = L.t, span = axis === 'v' ? f.sec.cw : f.zone.h, avail = span - (n - 1) * t, min = axis === 'v' ? MIN_SECTION : MIN_ZONE;
  let list = null;
  if (sizes && sizes.length) {
    if (sizes.length !== n) return [`Enter ${n} sizes (got ${sizes.length}).`];
    const err = checkSizes(sizes, avail, min, axis === 'v' ? 'Widths' : 'Heights');
    if (err.length) return err;
    list = sizes.map((v) => r1(v));
  } else if (avail / n < min) return [`${n} parts would be ${r1(avail / n)} mm — the minimum is ${min} mm.`];
  const p = zonePath.split('.'), zi = Number(p.pop()), zones = getAt(s, p.join('.')), z = zones[zi];
  if (axis === 'v' && z.kind === 'split') return ['This zone is already split — select one of its parts.'];
  const inner = { ...clone(z), h: null };
  delete inner.sections;
  if (axis === 'v') zones[zi] = { kind: 'split', h: z.h ?? null, sections: Array.from({ length: n }, (_, k) => ({ w: list ? list[k] : null, zones: [clone(inner)] })) };
  else {
    const flex = z.h == null;
    zones.splice(zi, 1, ...Array.from({ length: n }, (_, k) => ({ ...clone(inner), h: list ? list[k] : flex ? null : r1(avail / n) })));
  }
  return [];
}

/** Set all sizes of one list from CSV (WAR-03): section widths of a section list, or zone heights of a section. */
export function setSizes(s, path, kind, csv) {
  ensureSections(s);
  const L = wardrobeLayout(s), v = parseCSV(csv), t = L.t;
  if (kind === 'w') {
    const list = getAt(s, path);
    let span;
    if (path === 'sections') span = L.W - 2 * t;
    else { const f = findZone(L.secs, path.replace(/\.sections$/, '')); span = f ? f.sec.cw : 0; }
    if (v.length !== list.length) return [`Enter ${list.length} widths (got ${v.length}).`];
    const err = checkSizes(v, span - (list.length - 1) * t, MIN_SECTION, 'Widths');
    if (err.length) return err;
    list.forEach((q, k) => { q.w = r1(v[k]); });
  } else {
    const sec = getAt(s, path), node = findSection(L.secs, path);
    if (!sec || !node) return ['Section not found.'];
    const zs = sec.zones || [];
    if (v.length !== node.zones.length) return [`Enter ${node.zones.length} heights (got ${v.length}).`];
    const err = checkSizes(v, node.zb - node.za - (node.zones.length - 1) * t, MIN_ZONE, 'Heights');
    if (err.length) return err;
    node.zones.forEach((z, k) => { zs[z.idx].h = r1(v[k]); });
  }
  return [];
}

// ------------------------------------------------------------------ build

function buildWardrobe(S, kit) {
  const K = maker(S, kit);
  const L = wardrobeLayout(S);
  const { W, H, D, t, bt, z0, tbH, zTb, secs } = L;
  if (W !== num(S.w, W) && !L.inside) K.note('Width clamped to 400–6000 mm.');
  if (H !== num(S.h, H) && !L.inside) K.note('Height clamped to 700–4000 mm.');
  for (const w of L.warn) K.note(w);
  const ft = num(S.ft, 18), gap = S.gaps || { side: 2, top: 2, bottom: 2, between: 3 };
  const sys = ['hinged', 'sliding', 'glass', 'none'].includes(S.doorSystem) ? S.doorSystem : 'hinged';
  const hinged = sys === 'hinged' || sys === 'glass';
  const innerD = D - bt;
  const fs = clamp(num(S.frontSetback, 20), 0, 0.35 * D);      // shelves stand back from the front edge
  const bc = clamp(num(S.backClear, 8), 0, 0.25 * D);           // and clear of the back
  const sc = clamp(num(S.shelfClear, 1), 0, 12);                // side clearance of loose shelves
  const M = S.mat, R = (k) => roleMat(M, k), shelfMat = R('shelf'), divMat = R('divider');
  const yF0 = -(ft + 2), yF1 = -2;

  // ---- carcass: sides full height, bottom/top between the sides, back fitted between them
  K.box('SIDE-L', 'Left side', 'SideLeft', [0, 0, z0], [t, D, z0 + H], R('sideL'));
  K.box('SIDE-R', 'Right side', 'SideRight', [W - t, 0, z0], [W, D, z0 + H], R('sideR'));
  K.box('BOTTOM', 'Bottom', 'Bottom', [t, 0, z0], [W - t, D, z0 + t], R('bottom'));
  K.box('TOP', 'Top', 'Top', [t, 0, z0 + H - t], [W - t, D, z0 + H], R('top'));
  K.box('BACK', 'Back panel', 'Back', [t, D - bt, z0 + t], [W - t, D, z0 + H - t], M.back, { thickness: bt });
  if (tbH) {
    K.box('TB-FLOOR', 'Top box floor', 'FixedShelf', [t, 0, zTb], [W - t, innerD, zTb + t], M.body);
  }
  secs.forEach((s, k) => {
    if (k < secs.length - 1) {
      K.box(`DIV-${k + 1}`, `Divider ${k + 1}`, 'Divider', [s.b, 0, L.zm0], [s.b + t, innerD, L.zm1], divMat);
      if (tbH) K.box(`TB-DIV-${k + 1}`, `Top box divider ${k + 1}`, 'Divider', [s.b, 0, zTb + t], [s.b + t, innerD, z0 + H - t], divMat);
    }
  });
  const base = { ...S.feet }, kickMode = ['recessed', 'flush', 'none'].includes(S.kickMode) ? S.kickMode : S.kickboard === false ? 'none' : 'recessed';
  if (z0 > 0 && base.on) feet(K, S, W, D, z0, base, kickMode === 'recessed');
  else K.legs(0, W, 0, D, z0, kickMode === 'recessed');

  // ---- interiors (recursive: split zones carry their own sections)
  const cnt = { pins: 0, railLen: 0, rails: 0 };
  const walk = (list) => {
    for (const s of list) {
      s.zones.forEach((z, j) => {
        if (j > 0) K.box(`FS-${s.id}-${j}`, `Fixed shelf ${s.label}.${j}`, 'FixedShelf', [s.a, 0, z.za - t], [s.b, innerD, z.za], shelfMat);
        if (z.kind === 'split') {
          z.sub.forEach((q, m) => { if (m < z.sub.length - 1) K.box(`DIV-${z.id}.${m + 1}`, `Divider ${z.id.replace(/-/g, '.')}.${m + 1}`, 'Divider', [q.b, 0, z.za], [q.b + t, innerD, z.zb], divMat); });
          walk(z.sub);
        } else zoneContents(K, S, s, z, { t, innerD, fs, bc, sc, D, hinged, ft, shelfMat, cnt });
      });
    }
  };
  walk(secs);
  if (cnt.pins) K.hw('SP-PIN', 'Shelf support pin', cnt.pins);
  if (cnt.rails) { K.hw('WR-RAIL', 'Oval hanging rail', r1(cnt.railLen / 1000), 'm'); K.hw('WR-RAIL-SUP', 'Rail support', cnt.rails * 2); }

  // ---- fronts
  const fz0 = z0 + gap.bottom, fz1 = z0 + H - gap.top;
  const zSplit = tbH ? zTb + t / 2 : null;
  const mainTop = tbH ? zSplit - gap.between / 2 : fz1;
  const spans = secs.map((s, k) => {
    const xa = k === 0 ? 0 : secs[k - 1].b + t / 2, xb = k === secs.length - 1 ? W : s.b + t / 2;
    return [xa + (k === 0 ? gap.side : gap.between / 2), xb - (k === secs.length - 1 ? gap.side : gap.between / 2), s];
  });
  let hinges = 0;
  const hingedLeaf = (code, label, x0, x1, za, zb, left, glass, handleZ) => {
    const mId = 'M' + code;
    if (glass) glassDoor(K, S, code, label, x0, x1, za, zb, mId);
    else K.box(code, label, 'Front', [x0, yF0, za], [x1, yF1, zb], M.front, { tag: 'Fronts', mover: mId });
    K.movers.push({ id: mId, type: 'door', pivot: [left ? x0 : x1, yF0, 0], angle: left ? -100 : 100 });
    hinges += hingesFor(zb - za);
    if (x1 - x0 > 650) K.note(`${label}: leaf wider than 650 mm — use more doors.`);
    const off = S.handle?.inset ?? 40;
    K.handle(mId, '-y', yF0, left ? x1 - off : x0 + off, handleZ ?? clamp(1050, za + 200, zb - 200), true);
  };
  if (hinged) {
    const glass = sys === 'glass';
    if (S.doorMode === 'even') {
      const n = clamp(Math.round(num(S.doorN, 2)), 1, 12);   // 1 door stays 1 door
      const dw = (W - 2 * gap.side - gap.between * (n - 1)) / n;
      for (let i = 0; i < n; i++) {
        const x0 = gap.side + i * (dw + gap.between);
        const left = n === 1 ? S.hingeSide !== 'right' : i === n - 1 && n % 2 ? false : i % 2 === 0;
        hingedLeaf(`DOOR-${i + 1}`, `Door ${i + 1}`, x0, x0 + dw, fz0, mainTop, left, glass);
      }
    } else {
      for (const [x0, x1, s] of spans) {
        const auto = x1 - x0 > 650 ? 2 : 1;
        const nd = clamp(Math.round(num(s.src.doors, auto)), 0, 4);
        const lw = (x1 - x0 - (nd - 1) * gap.between) / nd;
        for (let i = 0; i < nd; i++) {
          const a = x0 + i * (lw + gap.between);
          const left = nd === 1 ? (s.src.hinge || (s.k < secs.length / 2 ? 'left' : 'right')) !== 'right' : i < nd / 2;
          hingedLeaf(`DOOR-${s.k + 1}-${i + 1}`, `Door ${s.k + 1}.${i + 1}`, a, a + lw, fz0, mainTop, left, glass);
        }
      }
    }
  } else if (sys === 'sliding') slidingDoors(K, S, { W, z0, H: tbH ? mainTop + gap.between / 2 - z0 : H, ft, gap });
  // top box fronts, one per section: flaps or small hinged doors
  if (tbH && sys !== 'none') {
    for (const [x0, x1, s] of spans) {
      const code = `TB-FRONT-${s.k + 1}`, za = zSplit + gap.between / 2;
      if (S.topBox.front === 'door') {
        const nd = x1 - x0 > 650 ? 2 : 1, lw = (x1 - x0 - (nd - 1) * gap.between) / nd;
        for (let i = 0; i < nd; i++) hingedLeaf(`${code}-${i + 1}`, `Top box door ${s.k + 1}.${i + 1}`, x0 + i * (lw + gap.between), x0 + i * (lw + gap.between) + lw, za, fz1, nd === 1 ? s.k < secs.length / 2 : i === 0, false, (za + fz1) / 2);
      } else {
        const mId = 'M' + code;
        K.box(code, `Top box flap ${s.k + 1}`, 'Front', [x0, yF0, za], [x1, yF1, fz1], M.front, { tag: 'Fronts', mover: mId });
        K.movers.push({ id: mId, type: 'flap', pivot: [0, yF0, fz1], angle: -95 });
        K.hw(S.lift, nameOf(LIFTS, S.lift), 1, 'set');
        K.handle(mId, '-y', yF0, (x0 + x1) / 2, za + 40, false);
      }
    }
  }
  if (hinges) { K.hw(S.hinge, `Hinge · ${nameOf(HINGES, S.hinge)}`, hinges); K.hw('HG-PLATE', 'Hinge mounting plate', hinges); }

  // ---- plinth front flush with the doors (WAR-13)
  const yOut = sys === 'sliding' ? -(2 * ft + 12) : yF0;
  if (z0 > 0 && kickMode === 'flush') K.box('PLINTH-F', 'Plinth front', 'Kick', [0, yOut, 0], [W, yOut + ft, z0], R('plinth'), { thickness: ft });

  // ---- fillers: outside the carcass, inside the overall size (flush with the fronts) or flush with the carcass front
  const fl = L.fl, fr = L.fr, ftop = L.ftop, FM = R('filler');
  const fy = (L.fmode === 'flushCarcass' ? 0 : yOut) + num(S.fillers?.inset, 0), fdep = Math.max(1, num(S.fillers?.depth, 0) > 0 ? num(S.fillers.depth, 0) : ft);
  const extra = [];
  K.extraParts(W, D, H, z0);
  if (L.inside) {
    shiftX(K.prims, K.movers, fl);
    if (fl) K.box('FILL-L', 'Filler left', 'EndPanel', [0, fy, 0], [fl, fy + fdep, z0 + H], FM);
    if (fr) K.box('FILL-R', 'Filler right', 'EndPanel', [fl + W, fy, 0], [fl + W + fr, fy + fdep, z0 + H], FM);
    if (ftop) K.box('FILL-T', 'Filler top', 'EndPanel', [0, fy, z0 + H], [fl + W + fr, fy + fdep, z0 + H + ftop], FM);
  } else {
    if (fl) K.box('FILL-L', 'Filler left', 'EndPanel', [-fl, fy, 0], [0, fy + fdep, z0 + H], FM);
    if (fr) K.box('FILL-R', 'Filler right', 'EndPanel', [W, fy, 0], [W + fr, fy + fdep, z0 + H], FM);
    if (ftop) K.box('FILL-T', 'Filler top', 'EndPanel', [-fl, fy, z0 + H], [W + fr, fy + fdep, z0 + H + ftop], FM);
  }
  if (fl || fr || ftop) extra.push(`Fillers ${{ outside: 'outside', inside: 'inside', flushCarcass: 'flush with the carcass front' }[L.fmode]} the carcass: overall ${Math.round(L.inside ? L.Wtot : W + fl + fr)} × ${Math.round((L.inside ? L.Htot : H + ftop) + z0)} mm.`);
  eachSection(secs, (s) => { if (s.cw < 300 && s.zones.some((z) => z.kind.startsWith('hang'))) K.note(`Section ${s.label} is only ${Math.round(s.cw)} mm wide for hanging.`); });
  return K.finish(extra);
}

/** Round adjustable feet: Ø, inset from the edges (≥ Ø), 4 / 6 / 8 feet (+ front/back middles, + side middles). */
function feet(K, S, W, D, z0, f, kick) {
  const d = clamp(num(f.d, 50), 25, 100), ins = Math.max(clamp(num(f.inset, 70), 0, 250), d), n = [4, 6, 8].includes(Number(f.n)) ? Number(f.n) : 4;
  if (W < 2 * ins + d || D < 2 * ins + d) { K.note(`Feet: inset ${ins} mm + Ø${d} do not fit under ${Math.round(W)} × ${Math.round(D)} mm — feet left out.`); return; }
  const xs = [ins, W - ins - d], ys = [ins, D - ins - d], pts = [];
  for (const x of xs) for (const y of ys) pts.push([x, y]);
  if (n >= 6) for (const y of ys) pts.push([(W - d) / 2, y]);
  if (n >= 8) for (const x of xs) pts.push([x, (D - d) / 2]);
  pts.forEach(([x, y], i) => K.cyl({ code: `FOOT-${i + 1}`, label: 'Adjustable foot', role: 'Leg', c: [x + d / 2, y + d / 2, 0], r: d / 2, len: z0, axis: 'z', mat: f.mat || 'P-BLACK' }));
  K.hw('WR-FOOT', `Adjustable foot Ø${d} × ${z0} mm`, pts.length);
  if (kick) { K.box('KICK', 'Kickboard', 'Kick', [0, 50, 0], [W, 66, z0 - 3], S.mat.kick, { thickness: 16 }); K.hw('KB-CLIP', 'Kickboard clip', pts.length); }
}

/** Contents of one leaf zone. */
function zoneContents(K, S, s, z, o) {
  const { a, b, cw, label: lab } = s, id = z.id, { t, innerD, fs, bc, sc, D, shelfMat, cnt } = o;
  const zl = id.replace(/-/g, '.');
  if (z.kind === 'shelves') {
    const lv = shelfLevels(z, t), n = lv.length;
    const sp = (z.h - n * t) / (n + 1);
    if (n && sp < 60 && !z.at) K.note(`Section ${lab}: shelves closer than 60 mm — fewer shelves recommended.`);
    lv.forEach((zz, i) => {
      K.box(`SH-${id}-${i + 1}`, `Shelf ${zl}.${i + 1}`, 'Shelf', [a + sc, fs, zz], [b - sc, innerD - bc, zz + t], shelfMat);
      cnt.pins += 4;
    });
  } else if (z.kind === 'hangLong' || z.kind === 'hangShort') {
    const need = z.kind === 'hangLong' ? 1300 : 850;
    if (z.h < need) K.note(`Section ${lab}: ${z.kind === 'hangLong' ? 'long' : 'short'} hanging needs ≥ ${need} mm clear height (has ${Math.round(z.h)}).`);
    if (D < 520) K.note('Depth under 520 mm is tight for clothes on hangers.');
    K.cyl({ code: `RAIL-${id}`, label: 'Hanging rail', role: 'HangingRail', c: [a, Math.min(innerD / 2, 300), z.zb - 60], r: 12.5, len: cw, axis: 'x', mat: 'M-CHROME' });
    cnt.railLen += cw; cnt.rails++;
  } else if (z.kind === 'drawers') innerDrawers(K, S, s, z, o);
  else if (z.kind === 'shoes') {
    const n = clamp(Math.round(num(z.n, Math.floor(z.h / 170))), 1, 12), pitch = z.h / n, sd = Math.min(innerD - fs - 10, 360);
    for (let i = 0; i < n; i++) {
      const zf = z.za + 30 + i * pitch;
      K.box(`SHOE-${id}-${i + 1}`, `Shoe shelf ${lab}.${i + 1}`, 'Shelf', [a + sc, 0, 0], [b - sc, sd, t], shelfMat, { pos: [0, fs, zf], rotX: 15 });
      K.cyl({ code: `SHOE-${id}-${i + 1}-R`, label: 'Shoe stop rail', c: [a + sc + 4, fs + 12, zf + t + 28], r: 5, len: cw - 2 * sc - 8, axis: 'x', mat: 'M-CHROME' });
    }
    K.hw('WR-SHOE-RAIL', 'Shoe shelf stop rail', r1((n * (cw - 8)) / 1000), 'm');
    K.hw('WR-SHOE-BRK', 'Inclined shoe shelf bracket (pair)', n, 'pair');
  } else if (z.kind === 'trousers') {
    if (z.h < 650) K.note(`Section ${lab}: trouser pull-out needs ≥ 650 mm clear height.`);
    const dd = Math.max(250, Math.min(innerD - fs - 20, 500)), zt = z.zb - 70, mId = `MT-${id}`;
    K.box(`TRS-${id}-L`, 'Trouser pull-out frame', 'Hardware', [a + 4, fs, zt], [a + 20, fs + dd, zt + 40], 'M-ALU', { tag: 'Hardware', mover: mId });
    K.box(`TRS-${id}-R`, 'Trouser pull-out frame', 'Hardware', [b - 20, fs, zt], [b - 4, fs + dd, zt + 40], 'M-ALU', { tag: 'Hardware', mover: mId });
    const nr = Math.max(3, Math.floor((dd - 40) / 45));
    for (let i = 0; i < nr; i++) K.cyl({ code: `TRS-${id}-${i + 1}`, label: 'Trouser rod', mover: mId, c: [a + 20, fs + 30 + i * ((dd - 60) / (nr - 1)), zt + 20], r: 5, len: cw - 40, axis: 'x', mat: 'M-CHROME' });
    K.movers.push({ id: mId, type: 'drawer', dy: -Math.min(dd * 0.85, 450) });
    K.hw('WR-TROUSER', `Trouser pull-out ${Math.round(cw)}×${Math.round(dd)}`, 1, 'set');
  }
}

/** Inner drawers: own fronts inside the carcass, optional packers so the fronts clear the door hinges. */
function innerDrawers(K, S, s, z, { t, innerD, bc, hinged, ft }) {
  const { a, b, label: lab } = s, id = z.id;
  const n = clamp(Math.round(num(z.n, 3)), 1, 12), g = clamp(num(S.drawerGap, 3), 0, 20);
  const usePk = hinged && S.packers !== false, pt = usePk ? clamp(num(S.packerT, 36), 6, 60) : 0;
  const fi = clamp(num(S.drawerInset, hinged ? 25 : 5), 0, innerD - 150);
  const runner = 12.5, st = 16, bkt = 16, bot = 8, sideH = clamp(num(S.drawerSideH, 120), 50, 500);
  const xa = a + pt, xb = b - pt;
  if (xb - xa < 200) { K.note(`Section ${lab}: too narrow for drawers.`); return; }
  if (xb - xa > 1000) K.note(`Section ${lab}: drawers wider than 1000 mm need a heavy-duty runner.`);
  const by0 = fi + ft + 2;
  const room = innerD - bc - by0;
  const runL = [600, 550, 500, 450, 400, 350, 300, 270, 250].find((x) => x <= room) || 250;
  const bd = Math.max(120, Math.min(runL - 10, room));
  const M = S.mat, R = (k) => roleMat(M, k);
  if (usePk) {
    const pd = Math.min(innerD, by0 + bd + 20);
    K.box(`PK-${id}-L`, `Drawer packer ${lab}L`, 'Divider', [a, 0, z.za], [a + pt, pd, z.zb], M.body, { thickness: pt });
    K.box(`PK-${id}-R`, `Drawer packer ${lab}R`, 'Divider', [b - pt, 0, z.za], [b, pd, z.zb], M.body, { thickness: pt });
  }
  // heights: custom list only if the count matches and it fits; otherwise equal
  const avail = z.h - 4;
  const list = String(z.hs || '').split(/[,; ]+/).map(Number).filter((v) => v > 20);
  const hs = list.length === n && list.reduce((p, q) => p + q, 0) + g * (n - 1) <= avail + 1 ? list : Array(n).fill(Math.max((avail - g * (n - 1)) / n, 60));
  let zc = z.za + 2;
  const fm = z.frontMat || R('drawerFront'), sm = R('drawerSide'), em = R('drawerBack'), bm = R('drawerBottom');
  hs.forEach((fh, d) => {
    const mId = `MZ-${id}-${d + 1}`, L = `Inner drawer ${lab}.${d + 1}`, c = `IDR-${id}-${d + 1}`;
    K.box(`${c}-F`, `${L} front`, 'Front', [xa + 2, fi, zc], [xb - 2, fi + ft, zc + fh], fm, { tag: 'Fronts', mover: mId });
    const bx0 = xa + runner, bx1 = xb - runner, bz = zc + 12, bh = Math.max(Math.min(sideH, fh - 24), 50);
    K.box(`${c}-SL`, `${L} side`, 'DrawerSide', [bx0, by0, bz], [bx0 + st, by0 + bd, bz + bh], sm, { mover: mId, thickness: st });
    K.box(`${c}-SR`, `${L} side`, 'DrawerSide', [bx1 - st, by0, bz], [bx1, by0 + bd, bz + bh], sm, { mover: mId, thickness: st });
    K.box(`${c}-BT`, `${L} base`, 'DrawerBase', [bx0 + st, by0, bz], [bx1 - st, by0 + bd, bz + bot], bm, { mover: mId, thickness: bot });
    K.box(`${c}-IF`, `${L} inner front`, 'DrawerEnd', [bx0 + st, by0, bz + bot], [bx1 - st, by0 + bkt, bz + bh], em, { mover: mId, thickness: bkt });
    K.box(`${c}-BK`, `${L} back`, 'DrawerEnd', [bx0 + st, by0 + bd - bkt, bz + bot], [bx1 - st, by0 + bd, bz + bh], em, { mover: mId, thickness: bkt });
    K.movers.push({ id: mId, type: 'drawer', dy: -Math.min(bd * 0.85, 450) });
    K.hw(S.runner, `Drawer runners ${runL} mm (pair) · ${nameOf(RUNNERS, S.runner)}`, 1, 'pair');
    zc += fh + g;
  });
}

/** Aluminium-framed glass door: 50 × 22 stiles/rails + 4 mm pane in the middle of the profile. */
function glassDoor(K, S, code, label, x0, x1, za, zb, mId) {
  const fw = 50, fd = 22, y0 = -(fd + 2), y1 = -2, fm = S.mat.frame || 'M-ALU';
  if (x1 - x0 <= 2 * fw + 5 || zb - za <= 2 * fw + 20) { K.note(`${label}: too small for a framed glass door (min ${2 * fw + 5} × ${2 * fw + 20} mm).`); return; }
  const P = { tag: 'Fronts', mover: mId };
  K.box(`${code}-FL`, `${label} frame stile`, 'GlassFrame', [x0, y0, za], [x0 + fw, y1, zb], fm, P);
  K.box(`${code}-FR`, `${label} frame stile`, 'GlassFrame', [x1 - fw, y0, za], [x1, y1, zb], fm, P);
  K.box(`${code}-FB`, `${label} frame rail`, 'GlassFrame', [x0 + fw, y0, za], [x1 - fw, y1, za + fw], fm, P);
  K.box(`${code}-FT`, `${label} frame rail`, 'GlassFrame', [x0 + fw, y0, zb - fw], [x1 - fw, y1, zb], fm, P);
  K.box(`${code}-GL`, `${label} glass`, 'Glass', [x0 + fw - 8, y0 + fd / 2 - 2, za + fw - 8], [x1 - fw + 8, y0 + fd / 2 + 2, zb - fw + 8], S.mat.glass, { ...P, thickness: 4 });
  K.hw('AL-FRAME-50', 'Aluminium door profile 50 × 22', r1((2 * (x1 - x0) + 2 * (zb - za)) / 1000), 'm');
  K.hw('AL-FRAME-CNR', 'Frame corner connector', 4);
}

/** 2–4 sliding panels on two lanes, overlapping by `slideOverlap`; front-lane panels slide over their left neighbour. */
function slidingDoors(K, S, { W, z0, H, ft, gap }) {
  const n = clamp(Math.round(num(S.slideN, 2)), 2, 4), ov = clamp(num(S.slideOverlap, 30), 0, 100);
  const tH = 15, tB = 12, depth = 2 * ft + 12;
  K.box('TRACK-T', 'Top sliding track', 'Hardware', [0, -depth, z0 + H - tH], [W, 0, z0 + H], 'M-ALU', { tag: 'Hardware' });
  K.box('TRACK-B', 'Bottom sliding track', 'Hardware', [0, -depth, z0], [W, 0, z0 + tB], 'M-ALU', { tag: 'Hardware' });
  const open = W - 2 * gap.side, lw = (open + (n - 1) * ov) / n;
  const za = z0 + tB + gap.bottom, zb = z0 + H - tH - gap.top;
  for (let i = 0; i < n; i++) {
    const lane = i % 2, y0 = lane ? -(2 * ft + 8) : -(ft + 3), x0 = gap.side + i * (lw - ov);
    const mId = `MS-${i + 1}`;
    K.box(`SLIDE-${i + 1}`, `Sliding door ${i + 1}`, 'Front', [x0, y0, za], [x0 + lw, y0 + ft, zb], S.mat.front, { tag: 'Fronts', mover: mId });
    // recessed flush pull near the leading edge
    const px = lane ? x0 + 30 : x0 + lw - 50;
    K.box(`SLIDE-${i + 1}-PULL`, 'Flush pull', 'Handle', [px, y0 - 1, (za + zb) / 2 - 90], [px + 20, y0 + 1, (za + zb) / 2 + 90], S.handle?.finish === 'FRONT' ? S.mat.front : S.handle?.finish || 'M-ALU', { tag: 'Hardware', mover: mId }); // "Same as fronts" = the front material
    K.movers.push({ id: mId, type: 'slide', dx: lane ? -(lw - ov) : 0 });
  }
  if (lw > 1200) K.note(`Sliding panels are ${Math.round(lw)} mm wide — consider ${n + 1} panels.`);
  if (zb - za > 2600) K.note('Sliding panels taller than 2600 mm need a heavy-duty track.');
  K.hw('SD-TRACK-T', 'Sliding door top track (2 lanes)', r1(W / 1000), 'm');
  K.hw('SD-TRACK-B', 'Sliding door bottom track (2 lanes)', r1(W / 1000), 'm');
  K.hw('SD-ROLLER', 'Sliding door roller set (top guide + bottom rollers)', n, 'set');
  K.hw('SD-PULL', 'Flush pull for sliding door', n);
  K.hw('SD-STOP', 'Sliding door soft-close / stopper', n);
}

register.cabinetType(TYPE, { label: 'Wardrobe system (sections)', floor: true, build: buildWardrobe });

// ------------------------------------------------------------------ catalog

const MAT = () => ({ ...defaultSpec('wardrobe').mat, frame: 'M-ALU' });
const base = (o) => ({
  w: 1800, h: 2400, d: 600, t: 18, bt: 8, plinth: 80, kickboard: true, zones: [], shelves: 0, rail: false,
  doorSystem: 'hinged', doorMode: 'sections', doorN: 3, slideN: 2, slideOverlap: 30,
  topBox: { on: false, h: 400, front: 'flap' }, packers: true, packerT: 36, drawerSideH: 120, drawerGap: 3,
  frontSetback: 20, backClear: 8, shelfClear: 1, fillers: { l: 0, r: 0, t: 0, mode: 'outside' },
  handle: { code: 'PH-B320', finish: 'M-STEEL', orient: 'vertical', inset: 40 }, mat: MAT(), extraParts: [], ...o,
});
const SQN = {};
const items = [];
const add = (code, en, sq, over) => { const spec = defaultSpec(TYPE, base(over)); items.push({ code, category: 'Wardrobes', name: en, type: TYPE, spec, w: spec.w, h: spec.h, d: spec.d }); SQN[en] = sq; };
const secs = (...p) => p.map((k) => sectionOf(k));

for (const [w, s] of [[1000, ['long', 'shelves']], [1500, ['long', 'drawersShelves', 'double']], [1800, ['long', 'drawersShelves', 'double']], [2400, ['long', 'shelves', 'drawersHang', 'double']], [3000, ['long', 'double', 'drawersShelves', 'shoes', 'long']]]) {
  add(`WXH${w}-${s.length}`, `Wardrobe system ${w} · ${s.length} sections · hinged`, `Sistem gardërobe ${w} · ${s.length} seksione · me menteshë`, { w, sections: secs(...s) });
}
for (const [w, n, s] of [[1600, 2, ['long', 'drawersShelves']], [2000, 2, ['long', 'drawersShelves']], [2400, 3, ['long', 'drawersShelves', 'double']], [3000, 3, ['long', 'shoes', 'drawersHang']], [3600, 4, ['long', 'double', 'drawersShelves', 'trousers']]]) {
  add(`WXS${w}-${n}`, `Sliding wardrobe ${w} · ${n} panels`, `Gardërobë rrëshqitëse ${w} · ${n} panele`, { w, doorSystem: 'sliding', slideN: n, packers: false, handle: { code: 'none', finish: 'M-ALU', orient: 'vertical', inset: 40 }, sections: secs(...s) });
}
add('WXG1200-2', 'Glass wardrobe 1200 · aluminium frames', 'Gardërobë me xham 1200 · korniza alumini', { w: 1200, doorSystem: 'glass', mat: { ...MAT(), glass: 'G-SMOKE' }, sections: secs('long', 'linen') });
add('WXT2400-3', 'Wardrobe system 2400 · 3 sections · top box', 'Sistem gardërobe 2400 · 3 seksione · kuti sipër', { w: 2400, h: 2700, topBox: { on: true, h: 400, front: 'flap' }, sections: secs('long', 'drawersShelves', 'double') });
add('WXE2000-4', 'Wardrobe 2000 · 4 even doors', 'Gardërobë 2000 · 4 dyer të barabarta', { w: 2000, doorMode: 'even', doorN: 4, sections: secs('long', 'drawersShelves') });
add('WXO1200-2', 'Open walk-in wardrobe 1200', 'Gardërobë e hapur 1200', { w: 1200, doorSystem: 'none', sections: secs('double', 'shoes') });
register.catalog(items);
register.category('Wardrobes');

// ------------------------------------------------------------------ inspector

const toast = (m) => { globalThis.app?.toast?.(m); return m; };
const refuse = (err) => { if (err.length) toast(err.join(' ')); return !err.length; };
const ACT = {
  wInit: (s) => { s.sections = JSON.parse(JSON.stringify(DEFAULT_SECTIONS)); },
  wSecAdd: (s) => { s.sections ||= []; s.sections.push(sectionOf('shelves')); },
  wSecDel: (s, i) => { if (s.sections?.length > 1) s.sections.splice(Number(i), 1); },
  wSecDup: (s, i) => { s.sections.splice(Number(i) + 1, 0, JSON.parse(JSON.stringify(s.sections[Number(i)]))); },
  wSecPreset: (s, i, v) => { if (SECTION_PRESETS[v]) s.sections[Number(i)].zones = sectionOf(v).zones; },
  wZoneAdd: (s, i) => { const z = (s.sections[Number(i)].zones ||= []); z.push({ kind: 'shelves', n: 2, h: 400 }); },
  wZoneDel: (s, a) => { const [i, j] = a.split(',').map(Number); s.sections[i].zones.splice(j, 1); },
  wZoneUp: (s, a) => { const [i, j] = a.split(',').map(Number), z = s.sections[i].zones; if (j > 0) [z[j - 1], z[j]] = [z[j], z[j - 1]]; },
  wZoneKind: (s, path, v) => {
    const z = getAt(s, path);
    if (!z || !KIND_SET.has(v) || z.kind === v) return;
    if (v === 'split') { if (!addDivider(s, path)) toast('This zone is too narrow to split (two parts of at least 150 mm).'); return; }
    z.kind = v; delete z.sections; delete z.at;
  },
  wSizesW: (s, path, v) => { refuse(setSizes(s, path, 'w', v)); },
  wSizesH: (s, path, v) => { refuse(setSizes(s, path, 'h', v)); },
  wKick: (s, a, v) => { s.kickMode = v; s.kickboard = v === 'recessed'; },
  wMatCopy: (s) => { for (const k of ['sideL', 'sideR', 'bottom', 'top', 'shelf', 'divider']) s.mat[k] = s.mat.body; },
  wMatAuto: (s) => { for (const [k, , f] of MAT_ROLES) if (f) delete s.mat[k]; },
};
/** CSV of the current clear sizes (for the size fields). */
const csv = (list) => list.map((v) => r1(v)).join(', ');
register.inspector({
  id: 'wardrobe-x', title: 'Wardrobe sections & zones', applies: (s) => s.type === TYPE, actions: ACT,
  html(s, { num: N, sel, chk, opt, esc, S, mats }) {
    const L = wardrobeLayout(s);
    const raw = Array.isArray(s.sections) && s.sections.length ? s.sections : null;
    const km = ['recessed', 'flush', 'none'].includes(s.kickMode) ? s.kickMode : s.kickboard === false ? 'none' : 'recessed';
    let h = `<div class="fields">
      ${sel(S('doorSystem'), 'Doors', s.doorSystem, [['hinged', 'Hinged doors'], ['sliding', 'Sliding doors'], ['glass', 'Glass doors (aluminium frame)'], ['none', 'No doors (open)']], 'span')}
      ${s.doorSystem === 'sliding' ? sel(S('slideN'), 'Sliding panels', s.slideN, [[2, '2 panels'], [3, '3 panels'], [4, '4 panels']]) + N(S('slideOverlap'), 'Panel overlap', s.slideOverlap, 'min="0" max="100"')
        : s.doorSystem === 'none' ? '' : sel(S('doorMode'), 'Door layout', s.doorMode, [['sections', 'Per section'], ['even', 'Evenly spread']]) + (s.doorMode === 'even' ? N(S('doorN'), 'Number of doors', s.doorN, 'min="1" max="12"') : '')}
      ${chk(S('topBox.on'), 'Top box', s.topBox?.on)}${s.topBox?.on ? N(S('topBox.h'), 'Top box height', s.topBox.h) + sel(S('topBox.front'), 'Top box fronts', s.topBox.front, [['flap', 'Lift-up flaps'], ['door', 'Hinged doors']]) : ''}
      ${chk(S('packers'), 'Drawer packers (clear the hinges)', s.packers !== false)}${N(S('drawerInset'), 'Drawer front set-back', s.drawerInset ?? '', 'placeholder="auto"')}
      ${N(S('fillers.l'), 'Filler left', s.fillers?.l ?? 0)}${N(S('fillers.r'), 'Filler right', s.fillers?.r ?? 0)}${N(S('fillers.t'), 'Filler top', s.fillers?.t ?? 0)}
      ${sel(S('fillers.mode'), 'Fillers', s.fillers?.mode || 'outside', [['outside', 'Outside the size'], ['inside', 'Inside the size, flush with the fronts'], ['flushCarcass', 'Inside the size, flush with the carcass']])}
      ${N(S('fillers.inset'), 'Filler set-back (Y)', s.fillers?.inset ?? 0, 'title="Moves the fillers back from the fronts / carcass front"')}${N(S('fillers.depth'), 'Filler depth', s.fillers?.depth ?? '', 'placeholder="board"')}
      <label class="f"><span>Plinth</span><select data-mact="wKick">${[['recessed', 'Recessed kickboard'], ['flush', 'Plinth front flush with the doors'], ['none', 'None']].map(([v, l]) => opt(v, l, km)).join('')}</select></label>
      ${chk(S('feet.on'), 'Round feet (instead of legs)', s.feet?.on)}${s.feet?.on ? N(S('feet.d'), 'Foot Ø', s.feet.d ?? 50, 'min="25" max="100"') + N(S('feet.inset'), 'Foot inset', s.feet.inset ?? 70, 'min="0" max="250"') + sel(S('feet.n'), 'Feet', s.feet.n ?? 4, [[4, '4 feet'], [6, '6 feet'], [8, '8 feet']]) : ''}
      ${sel(S('mat.shelf'), 'Shelves', s.mat.shelf || s.mat.body, mats('Carcass'))}${s.doorSystem === 'glass' ? sel(S('mat.glass'), 'Glass', s.mat.glass, mats('Glass')) : sel(S('mat.drawerFront'), 'Inner drawer fronts', s.mat.drawerFront || s.mat.front, mats('Fronts', 'Carcass'))}
      </div>`;
    h += `<p class="hint">Clear inside width ${Math.round(L.W - 2 * L.t)} mm · height ${Math.round(L.zm1 - L.zm0)} mm · depth ${Math.round(L.D - L.bt)} mm. Widths and heights are clear sizes; empty = share the rest.</p>`;
    if (L.warn.length) h += `<ul class="note-list">${L.warn.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`;
    if (!raw) return h + `<p class="hint">${L.secs.length} sections (default layout).</p><div class="btn-row"><button class="btn" data-mact="wInit">Edit sections…</button></div>`;
    h += `<div class="fields one"><label class="f"><span>Section widths (clear, comma separated · must add up to ${r1(L.W - 2 * L.t - (L.secs.length - 1) * L.t)} ±${SIZE_TOL})</span><input data-mact="wSizesW" data-marg="sections" value="${csv(L.secs.map((q) => q.cw))}"/></label></div>`;
    L.secs.forEach((sec, i) => {
      const src = raw[i];
      h += `<div class="zone" style="margin-top:8px"><b style="font-size:12px">Section ${i + 1}</b>
        <select data-bind="spec.sections.${i}.doors" title="Doors on this section">${[['', 'auto'], ['0', '0'], ['1', '1'], ['2', '2'], ['3', '3']].map(([v, l]) => opt(v, l, src?.doors ?? '')).join('')}</select>
        <input type="number" data-bind="spec.sections.${i}.w" value="${src?.w ?? ''}" placeholder="${Math.round(sec.cw)}" title="Clear width (empty = share the rest)"/>
        <span><button class="icon-btn" data-mact="wSecDup" data-marg="${i}" title="Duplicate section">⧉</button><button class="icon-btn" data-mact="wSecDel" data-marg="${i}" title="Remove section">✕</button></span></div>
        <div class="zone"><select data-mact="wSecPreset" data-marg="${i}" title="Replace the interior with a ready-made one"><option value="">Interior preset…</option>${Object.entries(SECTION_PRESETS).map(([k, p]) => opt(k, p.label, '')).join('')}</select>
        <select data-bind="spec.sections.${i}.hinge" title="Single door opens">${opt('', 'auto', src?.hinge || '')}${opt('left', 'Hinged left', src?.hinge)}${opt('right', 'Hinged right', src?.hinge)}</select>
        <span class="hint" style="margin:0">${Math.round(sec.cw)} mm</span><span></span></div>`;
      sec.zones.slice().reverse().forEach((z) => {
        const j = z.idx, p = `spec.sections.${i}.zones.${j}`;
        const zsrc = src?.zones?.[j] || z;
        h += `<div class="zone"><select data-mact="wZoneKind" data-marg="${z.path}">${ZONE_KINDS.map(([k, l]) => opt(k, l, z.kind)).join('')}</select>
          ${z.kind === 'split' ? `<span class="hint" style="margin:0">${z.sub.length} sections inside</span>` : `<input type="number" data-bind="${p}.n" value="${zsrc.n ?? ''}" placeholder="${['shelves', 'drawers', 'shoes'].includes(z.kind) ? 'auto' : '–'}" min="0" max="24" title="Count (shelves, drawers, shoe shelves)"/>`}
          <input type="number" data-bind="${p}.h" value="${zsrc.h ?? ''}" placeholder="${Math.round(z.h)}" title="Clear height (empty = share the rest)"/>
          <span><button class="icon-btn" data-mact="wZoneUp" data-marg="${i},${j}" title="Move down">↓</button><button class="icon-btn" data-mact="wZoneDel" data-marg="${i},${j}" title="Remove zone">✕</button></span></div>
          ${z.kind === 'drawers' ? `<div class="zone"><span class="hint" style="margin:0">Fronts</span><select data-bind="${p}.frontMat" title="Material of these drawer fronts">${opt('', 'As the unit', zsrc.frontMat || '')}${mats('Fronts', 'Carcass').map(([c, l]) => opt(c, l, zsrc.frontMat || '')).join('')}</select><span></span><span></span></div>` : ''}`;
      });
      h += `<div class="btn-row"><button class="btn" data-mact="wZoneAdd" data-marg="${i}">+ Zone</button></div>
        <div class="fields one"><label class="f"><span>Zone heights bottom → top (clear, must add up to ${r1(sec.zb - sec.za - (sec.zones.length - 1) * L.t)} ±${SIZE_TOL})</span><input data-mact="wSizesH" data-marg="${sec.path}" value="${csv(sec.zones.map((z) => z.h))}"/></label></div>`;
    });
    h += `<div class="btn-row"><button class="btn" data-mact="wSecAdd">+ Section</button></div><p class="hint">Zones are listed top → bottom; fixed shelves separate them. "Split into sections" divides a zone again — edit those parts in the 2D editor.</p>`;
    return h;
  },
});
register.inspector({
  id: 'wardrobe-mats', title: 'Wardrobe materials', applies: (s) => s.type === TYPE,
  html(s, { opt, esc, mats }) {
    const list = mats('Carcass', 'Fronts', 'Backs', 'Glass');
    const rows = MAT_ROLES.map(([k, l, f]) => `<label class="f"><span>${l}</span><select data-bind="spec.mat.${k}">${f ? opt('', `Auto (${esc(MAT_ROLES.find(([q]) => q === f)?.[1] || f)})`, s.mat[k] || '') : ''}${(k === 'frame' ? [['M-ALU', 'Natural aluminium'], ['M-BLACK', 'Matt black metal'], ['M-BRASS', 'Brushed brass']] : list).map(([c, n]) => opt(c, n, s.mat[k] || '')).join('')}</select></label>`).join('');
    return `<div class="fields">${rows}</div><div class="btn-row"><button class="btn" data-mact="wMatCopy">Copy the carcass to all panels</button><button class="btn" data-mact="wMatAuto">Clear — back to auto</button></div>
      <p class="hint">An empty role uses the material in brackets. Drawer fronts can also be set per drawer zone; single parts can be repainted in part editing.</p>`;
  },
});

// shared "extra parts" editor for every cabinet built by the P3 modules
register.inspector({
  id: 'extra-parts', title: 'Extra parts', applies: (s) => ['wardrobeX', 'stairs', 'cornerBlindPro', 'cornerL2'].includes(s.type),
  actions: {
    xpAdd: (s, a, v) => { if (!v) return; (s.extraParts ||= []).push({ preset: v }); },
    xpDel: (s, i) => { s.extraParts.splice(Number(i), 1); },
  },
  html(s, { opt, esc }) {
    const rows = (s.extraParts || []).map((c, i) => {
      const f = (k, ph) => `<input type="number" data-bind="spec.extraParts.${i}.${k}" value="${c[k] ?? ''}" placeholder="${ph}" title="${k} (empty = preset)"/>`;
      return `<div class="zone"><input data-bind="spec.extraParts.${i}.name" value="${esc(c.name || '')}" placeholder="${esc(EXTRA_PRESETS.find(([k]) => k === c.preset)?.[1] || 'Part')}"/>${f('x', 'x')}${f('z', 'z')}<button class="icon-btn" data-mact="xpDel" data-marg="${i}" title="Remove">✕</button></div>
        <div class="zone"><span class="hint" style="margin:0">XP-${String(i + 1).padStart(3, '0')} size</span>${f('dx', 'dx')}${f('dz', 'dz')}${f('dy', 'dy')}</div>`;
    }).join('');
    return `${rows || '<p class="hint">Add free panels to this unit; they go to the cut list as XP-001…</p>'}
      <div class="fields one"><label class="f"><span>Add part</span><select data-mact="xpAdd"><option value="">Choose…</option>${EXTRA_PRESETS.map(([k, l]) => opt(k, l, '')).join('')}</select></label></div>`;
  },
});

register.sq({
  ...SQN,
  'Wardrobe system (sections)': 'Sistem gardërobe (seksione)', 'Wardrobe sections & zones': 'Seksionet & zonat e gardërobës', 'Extra parts': 'Pjesë shtesë',
  Shelves: 'Rafte', 'Long hanging': 'Varëse e gjatë', 'Short hanging': 'Varëse e shkurtër', 'Inner drawers': 'Sirtarë të brendshëm', 'Shoe shelves': 'Rafte këpucësh',
  'Trouser pull-out': 'Mbajtëse pantallonash', 'Open niche': 'Kamare e hapur', 'Long hanging + top shelf': 'Varëse e gjatë + raft sipër', 'Double hanging': 'Varëse e dyfishtë',
  'Drawers + hanging': 'Sirtarë + varëse', 'Drawers + shelves': 'Sirtarë + rafte', 'Linen shelves': 'Rafte për çarçafë', 'Shoes + shelves': 'Këpucë + rafte', 'Trousers + shelves': 'Pantallona + rafte',
  Doors: 'Dyert', 'Hinged doors': 'Dyer me menteshë', 'Sliding doors': 'Dyer rrëshqitëse', 'Glass doors (aluminium frame)': 'Dyer xhami (kornizë alumini)', 'No doors (open)': 'Pa dyer (e hapur)',
  'Sliding panels': 'Panele rrëshqitëse', '2 panels': '2 panele', '3 panels': '3 panele', '4 panels': '4 panele', 'Panel overlap': 'Mbivendosja e paneleve',
  'Door layout': 'Renditja e dyerve', 'Per section': 'Për seksion', 'Evenly spread': 'Të barabarta', 'Number of doors': 'Numri i dyerve',
  'Top box': 'Kuti sipër', 'Top box height': 'Lartësia e kutisë sipër', 'Top box fronts': 'Frontet e kutisë sipër', 'Lift-up flaps': 'Kapakë ngritës',
  'Drawer packers (clear the hinges)': 'Panele mbushëse për sirtarë (larg menteshave)', 'Drawer front set-back': 'Futja e frontit të sirtarit',
  'Filler left': 'Llajsne majtas', 'Filler right': 'Llajsne djathtas', 'Filler top': 'Llajsne sipër', Fillers: 'Llajsnet', 'Outside the size': 'Jashtë përmasës', 'Inside the size': 'Brenda përmasës',
  'Shelves & dividers': 'Raftet & ndarjet', 'Inner drawer fronts': 'Frontet e sirtarëve të brendshëm', Glass: 'Xhami',
  'Edit sections…': 'Ndrysho seksionet…', 'Interior preset…': 'Brendësi e gatshme…', 'Single door opens': 'Dera e vetme hapet', '+ Zone': '+ Zonë', '+ Section': '+ Seksion',
  'Zones are listed top → bottom; fixed shelves separate them.': 'Zonat renditen nga lart poshtë; raftet fikse i ndajnë.',
  'Duplicate section': 'Dyfisho seksionin', 'Remove section': 'Hiq seksionin', 'Remove zone': 'Hiq zonën', 'Move down': 'Lëviz poshtë', 'Doors on this section': 'Dyert e këtij seksioni',
  'Replace the interior with a ready-made one': 'Zëvendëso brendësinë me një të gatshme', 'Clear width (empty = share the rest)': 'Gjerësia e lirë (bosh = ndaje pjesën tjetër)',
  'Clear height (empty = share the rest)': 'Lartësia e lirë (bosh = ndaje pjesën tjetër)', 'Count (shelves, drawers, shoe shelves)': 'Numri (rafte, sirtarë, rafte këpucësh)',
  'Add part': 'Shto pjesë', 'Choose…': 'Zgjidh…', 'Extra shelf': 'Raft shtesë', 'Centre divider': 'Ndarëse në mes', 'Extra left side': 'Anësore shtesë majtas', 'Extra right side': 'Anësore shtesë djathtas',
  'Extra back': 'Shpinë shtesë', 'Blind filler left (100)': 'Llajsne e verbër majtas (100)', 'Blind filler right (100)': 'Llajsne e verbër djathtas (100)', 'Free panel': 'Panel i lirë',
  'Add free panels to this unit; they go to the cut list as XP-001…': 'Shto panele të lira në këtë element; shkojnë në listën e prerjes si XP-001…',
  'Hanging rail': 'Shufër varëse', 'Fixed shelf': 'Raft fiks', 'Top box floor': 'Fundi i kutisë sipër', 'Drawer packer': 'Panel mbushës sirtari', 'Shoe shelf': 'Raft këpucësh',
  'Shoe stop rail': 'Shufër ndalese këpucësh', 'Trouser pull-out frame': 'Kornizë pantallonash', 'Trouser rod': 'Shufër pantallonash', 'Top sliding track': 'Shina e sipërme rrëshqitëse',
  'Bottom sliding track': 'Shina e poshtme rrëshqitëse', 'Flush pull': 'Dorezë e futur',
  'Split into sections': 'Ndaje në seksione', 'Wardrobe materials': 'Materialet e gardërobës', 'Carcass (all panels)': 'Korpusi (të gjitha panelet)', 'Left side': 'Anësorja majtas', 'Right side': 'Anësorja djathtas',
  Bottom: 'Fundi', 'Back panel': 'Shpina', 'Dividers': 'Ndarëset', 'Drawer sides': 'Anësoret e sirtarëve', 'Drawer backs & inner fronts': 'Shpinat & frontet e brendshme të sirtarëve', 'Drawer bottoms': 'Fundet e sirtarëve',
  'Drawer boxes': 'Kutitë e sirtarëve', 'Doors & flaps': 'Dyert & kapakët', Kickboard: 'Coklla', 'Plinth front': 'Coklla përpara', 'Glass door frames': 'Kornizat e dyerve me xham',
  'Copy the carcass to all panels': 'Kopjo korpusin te të gjitha panelet', 'Clear — back to auto': 'Pastro — kthehu në automatik', 'As the unit': 'Si elementi', Fronts: 'Frontet', 'Material of these drawer fronts': 'Materiali i fronteve të këtyre sirtarëve',
  'An empty role uses the material in brackets. Drawer fronts can also be set per drawer zone; single parts can be repainted in part editing.': 'Një rol bosh përdor materialin në kllapa. Frontet e sirtarëve mund të caktohen edhe për çdo zonë sirtarësh; pjesët e veçanta ringjyrosen te ndryshimi i pjesëve.',
  'Inside the size, flush with the fronts': 'Brenda përmasës, në një rrafsh me frontet', 'Inside the size, flush with the carcass': 'Brenda përmasës, në një rrafsh me korpusin', 'Filler set-back (Y)': 'Futja e llajsnës (Y)', 'Filler depth': 'Thellësia e llajsnës',
  'Moves the fillers back from the fronts / carcass front': 'I fut llajsnet pas fronteve / ballit të korpusit', Plinth: 'Coklla', 'Recessed kickboard': 'Cokël e futur', 'Plinth front flush with the doors': 'Cokël në një rrafsh me dyert', None: 'Asnjë',
  'Round feet (instead of legs)': 'Këmbë të rrumbullakëta (në vend të këmbëve)', 'Foot Ø': 'Ø e këmbës', 'Foot inset': 'Futja e këmbëve', Feet: 'Këmbët', '4 feet': '4 këmbë', '6 feet': '6 këmbë', '8 feet': '8 këmbë', 'Adjustable foot': 'Këmbë e rregullueshme',
  'Zones are listed top → bottom; fixed shelves separate them. "Split into sections" divides a zone again — edit those parts in the 2D editor.': 'Zonat renditen nga lart poshtë; raftet fikse i ndajnë. "Ndaje në seksione" e ndan sërish një zonë — ndryshoji ato pjesë te redaktori 2D.',
  'This zone is too narrow to split (two parts of at least 150 mm).': 'Kjo zonë është shumë e ngushtë për t’u ndarë (dy pjesë të paktën 150 mm).',
});

// ------------------------------------------------------------------ drafts (WAR-19)
// Named wardrobe drafts kept in this browser and exchangeable as .json files
// ({ format: 'PROFIN_WARDROBE_DRAFT', version: 1, name, savedAt, spec }). Limits: ≤ 5 MB,
// ≤ 3000 elements (sections + zones + extra parts), ≤ 200 zones, sizes 200…6000 mm.
const DRAFT_KEY = 'profin-wardrobe-drafts';
const LSW = () => (typeof window !== 'undefined' ? window.localStorage : null);
export function loadDrafts() { try { const v = JSON.parse(LSW()?.getItem(DRAFT_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
const saveDrafts = (l) => { try { LSW()?.setItem(DRAFT_KEY, JSON.stringify(l)); return true; } catch { return false; } };
/** Problems with a draft spec (empty list = valid). */
export function validateDraft(spec) {
  const err = [];
  if (!spec || typeof spec !== 'object') return ['not a wardrobe'];
  const size = JSON.stringify(spec).length, secs = Array.isArray(spec.sections) ? spec.sections : [];
  let zones = 0, nsec = 0, badKind = false;
  const walk = (list, d) => { for (const s of list) { nsec++; for (const z of Array.isArray(s?.zones) ? s.zones : []) { zones++; if (!KIND_SET.has(z?.kind)) badKind = true; if (z?.kind === 'split' && Array.isArray(z.sections) && d < MAX_DEPTH) walk(z.sections, d + 1); } } };
  walk(secs, 1);
  const elements = nsec + zones + (spec.extraParts || []).length;
  if (size > 5 * 1024 * 1024) err.push('larger than 5 MB');
  if (elements > 3000) err.push(`${elements} elements (max 3000)`);
  if (zones > 200) err.push(`${zones} zones (max 200)`);
  for (const k of ['w', 'h', 'd']) if (!(Number(spec[k]) >= 200 && Number(spec[k]) <= 6000)) err.push(`${k} must be 200…6000 mm`);
  if (badKind) err.push('unknown zone kind');
  return err;
}
export function draftFile(name, spec) { return { format: 'PROFIN_WARDROBE_DRAFT', version: 1, name, savedAt: new Date().toISOString(), spec: JSON.parse(JSON.stringify(spec)) }; }
/** Read a draft file (object or JSON text) → { name, spec } or throws. */
export function readDraft(src) {
  const j = typeof src === 'string' ? JSON.parse(src) : src;
  if (j?.format !== 'PROFIN_WARDROBE_DRAFT' || !j.spec) throw new Error('not a wardrobe draft file');
  const err = validateDraft(j.spec);
  if (err.length) throw new Error(err.join(', '));
  return { name: String(j.name || 'Draft').slice(0, 80), spec: { ...j.spec, type: TYPE } };
}
const selWardrobe = (app) => { const i = app.model.selected()[0], d = i && app.model.definitions.get(i.defId); return d?.kind === 'cabinet' && d.spec.type === TYPE ? d : null; };
register.command('war-draft-save', (app) => {
  const d = selWardrobe(app);
  if (!d) return app.toast('Select a wardrobe system first.');
  const err = validateDraft(d.spec);
  if (err.length) return app.toast(`Cannot save: ${err.join(', ')}`);
  const name = prompt('Draft name', d.label || 'Wardrobe draft');
  if (!name) return;
  const list = loadDrafts().filter((x) => x.name !== name);
  list.unshift(draftFile(name, d.spec));
  if (!saveDrafts(list.slice(0, 60))) return app.toast('Browser storage is full — export the draft as a file instead.');
  app.toast(`Draft “${name}” saved in this browser.`);
  app.ui?.renderInspector?.();
});
register.command('war-draft-export', (app) => {
  const d = selWardrobe(app);
  if (!d) return app.toast('Select a wardrobe system first.');
  const name = d.label || 'wardrobe';
  app.download(`${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.wardrobe.json`, new Blob([JSON.stringify(draftFile(name, d.spec), null, 1)], { type: 'application/json' }));
});
register.command('war-draft-import', (app) => {
  const d = selWardrobe(app);
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = async () => {
    try {
      const f = inp.files[0], r = readDraft(await f.text());
      const list = loadDrafts().filter((x) => x.name !== r.name);
      list.unshift(draftFile(r.name, r.spec));
      saveDrafts(list.slice(0, 60));
      if (d) app.editDef(d.id, 'Load wardrobe draft', (s) => { for (const k of Object.keys(s)) delete s[k]; Object.assign(s, JSON.parse(JSON.stringify(r.spec))); });
      app.toast(`Draft “${r.name}” imported${d ? ' and applied' : ''}.`);
    } catch (e) { app.toast(`Could not import: ${e.message}`); }
  };
  inp.click();
});
register.command('war-draft-delete', (app) => {
  const name = document.querySelector('#war-draft-sel')?.value;
  if (!name) return app.toast('Choose a draft in the list first.');
  if (!confirm(`Delete the draft “${name}”?`)) return;
  saveDrafts(loadDrafts().filter((x) => x.name !== name));
  app.ui?.renderInspector?.();
});
register.inspector({
  id: 'wardrobe-drafts', title: 'Wardrobe drafts', applies: (s) => s.type === TYPE,
  actions: {
    wDraftLoad: (s, a, v) => { const d = loadDrafts().find((x) => x.name === v); if (!d || validateDraft(d.spec).length) return; for (const k of Object.keys(s)) delete s[k]; Object.assign(s, JSON.parse(JSON.stringify(d.spec)), { type: TYPE }); },
  },
  html(s, { opt, esc }) {
    const list = loadDrafts();
    return `<div class="fields one"><label class="f"><span>Load a draft (replaces this wardrobe)</span><select id="war-draft-sel" data-mact="wDraftLoad"><option value="">${list.length ? 'Choose…' : 'No drafts yet'}</option>${list.map((d) => opt(d.name, `${d.name} · ${Math.round(d.spec.w)}×${Math.round(d.spec.h)} · ${String(d.savedAt).slice(0, 10)}`, '')).join('')}</select></label></div>
      <div class="btn-row"><button class="btn" data-act="war-draft-save">Save as draft…</button><button class="btn" data-act="war-draft-export">Export .json</button><button class="btn" data-act="war-draft-import">Import .json…</button>${list.length ? '<button class="btn" data-act="war-draft-delete">Delete…</button>' : ''}</div>
      <p class="hint">Drafts keep the whole wardrobe (size, sections, zones, doors, materials). They are stored in this browser; export them to share.</p>`;
  },
});
register.sq({
  'Wardrobe drafts': 'Draftet e gardërobës', 'Load a draft (replaces this wardrobe)': 'Ngarko një draft (zëvendëson këtë gardërobë)', 'No drafts yet': 'Ende pa drafte', 'Save as draft…': 'Ruaj si draft…', 'Export .json': 'Eksporto .json', 'Import .json…': 'Importo .json…', 'Delete…': 'Fshi…',
  'Draft name': 'Emri i draftit', 'Select a wardrobe system first.': 'Zgjidh fillimisht një sistem gardërobe.', 'Choose a draft in the list first.': 'Zgjidh fillimisht një draft në listë.',
  'Browser storage is full — export the draft as a file instead.': 'Hapësira e shfletuesit është plot — eksporto draftin si skedar.',
  'Drafts keep the whole wardrobe (size, sections, zones, doors, materials). They are stored in this browser; export them to share.': 'Draftet ruajnë gjithë gardërobën (përmasat, seksionet, zonat, dyert, materialet). Ruhen në këtë shfletues; eksportoji për t’i ndarë.',
});
