// Old template designs vs PROFIN catalogue. For every old design (type + front layout + options, sizes and
// colours removed) the representative template is rebuilt with each compatible PROFIN template at the same
// outer size and the same construction settings; the part lists are compared group by group.
import fs from 'node:fs';
import path from 'node:path';

const DATA = 'C:/Users/Acer/Desktop/claude/aj-archive/source/modules/armendi_cabinet_studio_pro/aj_cabinet/data';
const OUT = path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const C = await import('file:///C:/Users/Acer/Desktop/claude/profin-studio/js/core/catalog.js');
const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));

// ---------------------------------------------------------------- part groups (both vocabularies)
const GROUP = {
  SideLeft: 'side', SideRight: 'side', CornerSideA: 'side', CornerSideB: 'side',
  Bottom: 'bottom', CornerBottomA: 'bottom', CornerBottomB: 'bottom',
  Top: 'top', Stretcher: 'top', Rail: 'top', CornerTopA: 'top', CornerTopB: 'top', CornerStretcherA: 'top', CornerStretcherB: 'top',
  Back: 'back', CornerBackA: 'back', CornerBackB: 'back',
  Shelf: 'shelf', FixedShelf: 'shelf', CornerShelfA: 'shelf', CornerShelfB: 'shelf', ApplianceSupportTop: 'shelf', ApplianceSupportBottom: 'shelf',
  Divider: 'divider', Front: 'front',
  DrawerSide: 'drawerbox', DrawerFrontBack: 'drawerbox', DrawerEnd: 'drawerbox', DrawerBottom: 'drawerbox', DrawerBase: 'drawerbox',
  GlassPane: 'glass', Glass: 'glass', GlassFrameStile: 'frame', GlassFrameRail: 'frame', Frame: 'frame',
  CornerBlindPanel: 'corner', CornerPost: 'corner', CornerReturnPanel: 'corner', EndPanelLeft: 'endpanel', EndPanelRight: 'endpanel', EndPanel: 'endpanel',
  Kick: 'kick', GolaProfile: 'hw', DrawerRunnerFixed: 'hw', DrawerRunnerMoving: 'hw', // aluminium profiles and runners: hardware in PROFIN
};
const LABEL = { side: 'sides', bottom: 'bottom', top: 'top / rails', back: 'back', shelf: 'shelves', divider: 'dividers', front: 'fronts', drawerbox: 'drawer boxes', glass: 'glass', frame: 'glass frames', corner: 'corner panels', endpanel: 'end panels', kick: 'kickboard' };
/** parts → { group: [[L, W, T] …] } with each part repeated by its quantity, sizes sorted large → small */
function grouped(parts) {
  const g = {};
  for (const p of parts) {
    const k = GROUP[p.role] || `other:${p.role}`;
    const dims = [p.L, p.W, p.T].map(Number).sort((a, b) => b - a).map((v) => Math.round(v * 10) / 10);
    for (let i = 0; i < (p.qty || 1); i++) (g[k] ||= []).push(dims);
  }
  for (const k in g) g[k].sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  return g;
}
const TOL = 2.5;
/** Difference between two grouped part lists. */
function diff(oldG, newG) {
  const out = { qty: [], size: [], extra: [], score: 0 };
  for (const k of new Set([...Object.keys(oldG), ...Object.keys(newG)])) {
    if (k === 'kick' || k === 'hw') continue; // PROFIN cuts a kickboard; the old suite put legs in the hardware list only
    const a = oldG[k] || [], b = newG[k] || [];
    if (k === 'drawerbox' && !a.length && b.length) { out.extra.push('drawer boxes'); continue; } // old: drawer system boxes were not cut parts
    if (a.length !== b.length) { out.qty.push(`${LABEL[k] || k}: old ${a.length}, PROFIN ${b.length}`); out.score += 10 * Math.abs(a.length - b.length); }
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) {
      const d = Math.max(Math.abs(a[i][0] - b[i][0]), Math.abs(a[i][1] - b[i][1]), Math.abs(a[i][2] - b[i][2]));
      if (d > TOL) { out.size.push(`${LABEL[k] || k}: ${a[i].join('×')} → ${b[i].join('×')}`); out.score += Math.min(4, 1 + d / 50); }
    }
  }
  return out;
}

// ---------------------------------------------------------------- old designs
const ZONE = { 'Derë': 'door', Sirtar: 'drawer', 'E hapur': 'open', 'Derë xhami': 'glass', 'Front HF poshtë': 'lift', 'Front HF sipër': 'lift' };
const std = rd(`${DATA}/catalog_index.json`).items, gola = rd(`${DATA}/gola_index.json`).items;
const tpl = new Map(); // code → { spec, parts:[{role,L,W,T,qty}] }
for (const x of std) {
  const t = rd(`${DATA}/templates/${x.file}`);
  tpl.set(x.code, { x, spec: t.spec, parts: (t.parts || []).map((p) => ({ role: p.role, L: p.length, W: p.width, T: p.thickness, qty: p.quantity || 1 })), hw: t.hardware || [] });
}
function zoneSig(spec) {
  const L = spec?.front_layout || {}, z = (L.zones || []).map((q) => ZONE[q.kind] || q.kind);
  return z.map((k) => (k === 'door' || k === 'glass' ? `${k}×${Math.max(1, L.door_count || 1)}` : k)).join('+') || 'none';
}
const series = (cat) => cat.replace(/^AJ-DOREZA — /, '').replace(/^GOLA — /, '').replace(/^GOLA-R \/ ALT — /, '');
function designKey(x, spec, golaOn) {
  const f = [spec?.aventos?.family && `aventos ${spec.aventos.family}`, spec?.corner?.layout && spec.corner.layout !== 'Standard drejtkëndor' && `corner ${spec.corner.layout}`,
    (spec?.appliances || []).length && `appliance ${(spec.appliances || []).map((a) => a.preset_code).join('/')}`,
    spec?.divider_count > 0 && 'dividers', spec?.glass_frame?.enabled && 'glass frame', /DOREZA/.test(x.category) && 'handle series', golaOn && 'handleless'].filter(Boolean);
  return `${series(x.category)} | ${x.type} | ${zoneSig(spec)}${f.length ? ' | ' + f.join(', ') : ''}`;
}
const designs = new Map();
const add = (key, m) => { const d = designs.get(key) || designs.set(key, { key, members: [] }).get(key); d.members.push(m); };
for (const [code, t] of tpl) add(designKey(t.x, t.spec, false), { code, w: t.x.w, h: t.x.h, d: t.x.d, spec: t.spec, parts: t.parts, gola: false, name: t.x.name, cat: t.x.category, type: t.x.type });
let golaNoSrc = 0;
for (const x of gola) {
  const t = rd(`${DATA}/gola/${x.file}`);
  let src = t.source_code, s = tpl.get(src);
  if (!s && src) { const g2 = gola.find((g) => g.code === src); if (g2) { src = rd(`${DATA}/gola/${g2.file}`).source_code; s = tpl.get(src); } }
  if (!s) { golaNoSrc++; continue; }
  const parts = (t.p || []).map((p) => { const [a, b, c] = p.s; return { role: p.r, L: a, W: b, T: c, qty: 1 }; });
  add(designKey({ ...x, category: x.category }, s.spec, true), { code: x.code, w: t.w, h: t.h, d: t.dp, spec: s.spec, parts, gola: true, name: x.name, cat: x.category, type: x.type, src });
}

// ---------------------------------------------------------------- PROFIN candidates
const COMPAT = {
  'Korpus bazë': ['base', 'island', 'sink', 'drawers', 'open'], 'Korpus muri': ['wall', 'open'], 'Korpus me sirtarë': ['drawers', 'base'], Pantry: ['tall'],
  'Korpus lavamani': ['sink', 'base'], 'Frigorifer inkaso': ['tall'], 'Korpus furre': ['oven', 'tall', 'base'], 'Korpus mikrovale': ['tall', 'wall', 'oven'],
  'Furrë + mikrovalë': ['tall', 'oven'], 'Korpus ishulli': ['island', 'base'], 'Rafte të hapura': ['open', 'wall', 'base'], 'Korpus këndor': ['corner', 'cornerL', 'cornerL2', 'cornerBlindPro'],
  'Korpus i lartë': ['tall'], 'Dollap garderobe': ['wardrobe', 'wardrobeX', 'tall'], 'Korpus banjo': ['base', 'wall', 'tall', 'drawers', 'sink'], 'Korpus TV / komodë': ['base', 'drawers', 'open'],
  'Korpus këpucësh': ['base', 'tall'], 'Korpus lavanderie': ['base', 'tall', 'wall'], 'Korpus zyre': ['base', 'tall', 'drawers', 'open'], 'Dollap dhome gjumi': ['wardrobe', 'wardrobeX', 'tall'],
  'Vitrinë kuzhine': ['tall', 'base', 'wall'], 'Korpus muri AVENTOS HF — dy fronte': ['wall'], 'Korpus muri AVENTOS': ['wall'], 'Korpus muri këndor L palosës': ['cornerL2', 'cornerL', 'corner'],
  'Korpus muri këndor': ['cornerBlindPro', 'corner', 'cornerL2'], 'Korpus poshtë këndor': ['corner', 'cornerL', 'cornerL2', 'cornerBlindPro'], 'Korpus muri këndor L': ['cornerL2', 'cornerL', 'corner'],
};
const items = C.CATALOG.map((it) => ({ it, def: C.fromCatalog(it) })).filter(({ def }) => def.kind === 'cabinet');
const BOTTOM = { 'Poshtë anëve': 'under', 'Ndërmjet anëve': 'between' }, TOP = { Traversa: 'rails', 'Tavan i plotë': 'full' };
function settings(m) {
  const s = m.spec || {}, L = s.front_layout || {};
  const o = { w: m.w, h: m.h, d: m.d };
  if (s.material_thickness_mm) o.t = s.material_thickness_mm;
  if (s.front_thickness_mm) o.ft = s.front_thickness_mm;
  if (s.back_thickness_mm) o.bt = s.back_thickness_mm;
  if (BOTTOM[s.bottom_mode]) o.bottomMode = BOTTOM[s.bottom_mode];
  if (TOP[s.top_mode]) o.topMode = TOP[s.top_mode];
  if (/^Pa tavan/.test(s.top_placement || '')) o.topMode = 'rails';
  if (s.shelf_count != null) o.shelves = s.shelf_count;
  if (s.divider_count != null) o.dividers = s.divider_count;
  if (s.leg_height_mm != null) o.plinth = s.leg_height_mm;
  if (L.side_gap_mm != null) o.gaps = { side: L.side_gap_mm, top: L.top_gap_mm, bottom: L.bottom_gap_mm, between: L.horizontal_gap_mm, leaf: L.vertical_gap_mm };
  return o;
}
/** Old front layout (top → bottom) as PROFIN zones (bottom → top). */
const APP = (s) => ((s.appliances || []).map((a) => a.preset_code || '').join(' ').match(/MICRO|MW/i) ? 'micro' : 'oven');
function oldZones(s) {
  const L = s?.front_layout || {}, z = L.zones || [];
  if (z.every((q) => q.kind === 'E hapur')) return [];
  return z.map((q) => { const k = ZONE[q.kind] || 'door', h = q.height_mm ?? null;
    if (k === 'door' || k === 'glass') return { kind: k, n: Math.max(1, L.door_count || 1), h };
    if (k === 'drawer') return { kind: 'drawer', n: 1, h };
    if (k === 'lift') return { kind: 'flap', n: 1, h };
    return { kind: 'appliance', app: APP(s), n: 1, h }; }).reverse();
}
function frontCount(parts) { return parts.filter((p) => p.role === 'Front').reduce((a, p) => a + (p.qty || 1), 0); }

// PROFILE=GP-FULL: handleless designs use that channel profile (tall units / wardrobes with the vertical channel)
const { PROFILES } = await import('file:///C:/Users/Acer/Desktop/claude/profin-studio/js/core/cabinet.js');
const PIDX = process.env.PROFILE ? PROFILES.findIndex((p) => p.code === process.env.PROFILE) : -1;
const HLOPT = (spec) => (PIDX < 0 ? {} : { profile: PIDX, ...(['tall', 'wardrobe'].includes(spec.type) ? { vertical: true } : {}) });
const results = [];
const t0 = Date.now();
for (const D of designs.values()) {
  const rep = [...D.members].sort((a, b) => Math.abs(a.w - 600) - Math.abs(b.w - 600) || Math.abs(a.h - 720) - Math.abs(b.h - 720))[0];
  const oldG = grouped(rep.parts), nf = frontCount(rep.parts);
  const types = COMPAT[rep.type] || null;
  const pool = items.filter(({ def }) => !types || types.includes(def.spec.type));
  const set = settings(rep);
  let best = null;
  for (const { it, def } of pool) {
    const spec = { ...JSON.parse(JSON.stringify(def.spec)), ...set, gaps: { ...def.spec.gaps, ...(set.gaps || {}) } };
    if (rep.gola) spec.handleless = { ...(spec.handleless || {}), on: true, ...HLOPT(spec) };
    else if (spec.handleless?.on) spec.handleless = { ...spec.handleless, on: false };
    let r;
    try { r = C.buildDef({ ...def, spec }); } catch { continue; }
    const dd = diff(oldG, grouped(r.parts));
    const pen = dd.score + (Math.abs(frontCount(r.parts) - nf) ? 0 : 0);
    if (!best || pen < best.pen) best = { pen, it, dd, parts: r.parts };
  }
  // pass B: the same templates with the old front layout typed in (can PROFIN build it?)
  let bestB = null;
  const zones = oldZones(rep.spec);
  for (const { it, def } of pool) {
    const spec = { ...JSON.parse(JSON.stringify(def.spec)), ...set, gaps: { ...def.spec.gaps, ...(set.gaps || {}) }, zones };
    if (rep.gola) spec.handleless = { ...(spec.handleless || {}), on: true, ...HLOPT(spec) }; else if (spec.handleless?.on) spec.handleless = { ...spec.handleless, on: false };
    let r; try { r = C.buildDef({ ...def, spec }); } catch { continue; }
    const dd = diff(oldG, grouped(r.parts));
    if (!bestB || dd.score < bestB.pen) bestB = { pen: dd.score, it, dd };
  }
  const verdict = (b) => (!b ? 'no candidate' : !b.dd.qty.length && !b.dd.size.length ? 'same' : !b.dd.qty.length ? 'sizes differ' : b.pen <= 20 ? 'close' : 'different');
  const v = !best ? 'no candidate' : !best.dd.qty.length && !best.dd.size.length ? 'same' : !best.dd.qty.length ? 'sizes differ' : best.pen <= 20 ? 'close' : 'different';
  results.push({ key: D.key, n: D.members.length, rep: rep.code, name: rep.name, size: `${rep.w}×${rep.h}×${rep.d}`, gola: rep.gola, profin: best?.it.code, profinName: best?.it.name, verdict: v, score: best ? Math.round(best.pen * 10) / 10 : null, qty: best?.dd.qty || [], sizes: best?.dd.size || [], extra: best?.dd.extra || [], b: bestB && { verdict: verdict(bestB), profin: bestB.it.code, score: Math.round(bestB.pen * 10) / 10, qty: bestB.dd.qty, sizes: bestB.dd.size } });
}
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
const by = results.reduce((a, r) => ((a[r.verdict] = (a[r.verdict] || 0) + 1), a), {});
const files = results.reduce((a, r) => ((a[r.verdict] = (a[r.verdict] || 0) + r.n), a), {});
console.log(`old templates ${std.length + gola.length} (handleless without a source: ${golaNoSrc}) → designs ${designs.size} · ${Math.round((Date.now() - t0) / 1000)} s`);
console.log('designs by verdict', JSON.stringify(by));
console.log('template files by verdict', JSON.stringify(files));
const byB = results.reduce((a, r) => ((a[r.b?.verdict] = (a[r.b?.verdict] || 0) + 1), a), {}), fB = results.reduce((a, r) => ((a[r.b?.verdict] = (a[r.b?.verdict] || 0) + r.n), a), {});
console.log('B designs', JSON.stringify(byB), 'files', JSON.stringify(fB));
