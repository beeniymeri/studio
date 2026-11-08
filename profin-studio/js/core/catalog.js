// PROFIN catalog: parametric templates for kitchens and furniture, plus the definition dispatcher.

import { defaultSpec, build as buildCabinet, TYPES, LEG_STYLES, PROFILES, DEFAULT_PROFILE, FRONT_STYLES, bounds } from './cabinet.js';
import { FAMILIES, buildAccessory, buildWorktop, buildPanel, accessoryName, variantCount } from './accessories.js';
import { OPENING_TYPES } from './room.js';
import { HANDLES } from '../data/hardware.js';
import { BOARDS } from './materials.js';
import { REGISTRY } from './registry.js';
import { STANDARDS, standard, activeStandard, applyStandard } from './standards.js';
import '../modules/index.js'; // feature modules register catalog items, unit types and kinds

const D = (n, h = null, extra = {}) => ({ kind: 'door', n, h, ...extra });
const F = (h = null, n = 1) => ({ kind: 'drawer', n, h });
const drawers = (n) => (n === 2 ? [F(), F()] : n === 3 ? [F(283), F(283), F()] : n === 4 ? [F(), F(), F(), F()] : [F()]);
const leaves = (w) => (w <= 500 ? 1 : 2);

function item(code, category, name, type, over = {}) {
  const spec = defaultSpec(type, over);
  return { code, category, name, type, spec, w: spec.w, h: spec.h, d: spec.d };
}

const BASE_CATEGORIES = ['Base units', 'Drawer units', 'Sink & cooking', 'Corner units', 'Islands', 'Wall units', 'Tall units', 'Wardrobes', 'Living & bedroom', 'Bathroom', 'Boards & panels', 'Appliances', 'Kitchen', 'Lighting', 'Furniture', 'Decor', 'Room'];
export const CATEGORY_ORDER = [...BASE_CATEGORIES, ...REGISTRY.categories.filter((c) => !BASE_CATEGORIES.includes(c))];

export function buildCatalog() {
  const out = [];
  const W = [300, 400, 450, 500, 600, 700, 800, 900, 1000, 1200];
  for (const w of W) out.push(item(`B${w}-${leaves(w)}D`, 'Base units', `Base ${w} · ${leaves(w)} door${leaves(w) > 1 ? 's' : ''}`, 'base', { w, zones: [D(leaves(w))] }));
  for (const w of [150, 200]) out.push(item(`B${w}-PO`, 'Base units', `Pull-out ${w} (bottles/oil)`, 'drawers', { w, shelves: 0, zones: [F()] }));
  for (const w of [300, 400, 450, 500, 600, 800, 900, 1000, 1200]) for (const n of [2, 3, 4]) {
    if (w < 400 && n === 4) continue;
    out.push(item(`D${w}-${n}`, 'Drawer units', `Drawers ${w} · ${n} drawers`, 'drawers', { w, shelves: 0, zones: drawers(n) }));
  }
  for (const w of [450, 600, 800, 900, 1000, 1200]) out.push(item(`S${w}`, 'Sink & cooking', `Sink unit ${w}`, 'sink', { w, shelves: 0, zones: [D(leaves(w))] }));
  out.push(item('OV600', 'Sink & cooking', 'Oven housing 600 + drawer', 'oven', { w: 600, shelves: 0, zones: [F(), { kind: 'appliance', app: 'oven', n: 1, h: 595 }] }));
  out.push(item('HB800-3', 'Sink & cooking', 'Hob unit 800 · 3 drawers', 'drawers', { w: 800, shelves: 0, zones: drawers(3) }));
  out.push(item('DW600', 'Sink & cooking', 'Dishwasher front 600', 'base', { w: 600, shelves: 0, bottomMode: 'under', zones: [D(1, null, { inner: 'dishwasher' })] }));
  for (const w of [900, 1000, 1100, 1200]) for (const side of ['R', 'L']) {
    out.push(item(`CB${w}-${side}`, 'Corner units', `Blind corner ${w} · blind ${side === 'R' ? 'right' : 'left'}`, 'corner', { w, d: 560, blindWidth: w - 470, blindSide: side === 'R' ? 'right' : 'left', zones: [D(1)], hingeSide: side === 'R' ? 'left' : 'right' }));
  }
  for (const w of [900, 1000, 1100]) for (const side of ['R', 'L']) {
    out.push(item(`CL${w}-${side}`, 'Corner units', `L-corner ${w}×${w} · folding doors · ${side === 'R' ? 'right' : 'left'}`, 'cornerL', { w, arm2: w, d: 560, side: side === 'R' ? 'right' : 'left', shelves: 1, zones: [] }));
  }
  for (const w of [600, 800, 900, 1200]) out.push(item(`I${w}`, 'Islands', `Island unit ${w}`, 'island', { w, d: 600, zones: [D(leaves(w))] }));
  for (const w of [600, 900, 1200]) out.push(item(`ID${w}-3`, 'Islands', `Island drawers ${w}`, 'island', { w, d: 600, shelves: 0, zones: drawers(3) }));
  for (const h of [360, 576, 720, 900]) for (const w of [300, 400, 450, 500, 600, 800, 900, 1000, 1200]) {
    if (h === 360 && w < 400) continue;
    out.push(item(`W${w}-${h}`, 'Wall units', `Wall ${w}×${h} · ${leaves(w)} door${leaves(w) > 1 ? 's' : ''}`, 'wall', { w, h, shelves: h >= 720 ? 2 : h >= 576 ? 1 : 0, zones: [D(leaves(w))] }));
  }
  for (const [w, h] of [[600, 360], [800, 360], [900, 360], [600, 450], [900, 450], [1200, 450]]) out.push(item(`WL${w}-${h}`, 'Wall units', `Lift-up ${w}×${h}`, 'wall', { w, h, shelves: 0, zones: [{ kind: 'flap', n: 1, h: null }] }));
  for (const w of [400, 600, 800, 900]) out.push(item(`WG${w}-720`, 'Wall units', `Glass display ${w}×720`, 'wall', { w, shelves: 2, zones: [{ kind: 'glass', n: leaves(w), h: null }] }));
  for (const w of [600, 800, 900]) out.push(item(`WO${w}-360`, 'Wall units', `Open wall shelf ${w}×360`, 'wall', { w, h: 360, zones: [], shelves: 1 }));
  for (const h of [2000, 2100, 2200]) for (const w of [300, 400, 450, 500, 600]) out.push(item(`T${w}-${h}`, 'Tall units', `Tall larder ${w}×${h}`, 'tall', { w, h, zones: [D(leaves(w)), D(leaves(w), Math.round(h * 0.33))] }));
  out.push(item('TO600', 'Tall units', 'Oven tower 600 · oven', 'tall', { w: 600, h: 2100, zones: [F(), F(), { kind: 'appliance', app: 'oven', n: 1, h: 595 }, D(1)] }));
  out.push(item('TOM600', 'Tall units', 'Oven tower 600 · oven + microwave', 'tall', { w: 600, h: 2100, zones: [D(1, 700), { kind: 'appliance', app: 'oven', n: 1, h: 595 }, { kind: 'appliance', app: 'micro', n: 1, h: 380 }, D(1)] }));
  out.push(item('TF600', 'Tall units', 'Fridge housing 600×2100', 'tall', { w: 600, h: 2100, shelves: 0, zones: [D(1, 1150, { shelves: 0, inner: 'fridge' }), D(1, null, { shelves: 0, inner: 'fridge' })] }));

  // furniture
  for (const h of [2000, 2200, 2400]) for (const w of [500, 600, 800, 1000, 1200]) out.push(item(`WR${w}-${h}`, 'Wardrobes', `Wardrobe ${w}×${h}`, 'wardrobe', { w, h, shelves: 2, zones: [D(w <= 600 ? 1 : 2)] }));
  for (const w of [800, 1000]) out.push(item(`WRD${w}-2200`, 'Wardrobes', `Wardrobe ${w}×2200 with drawers`, 'wardrobe', { w, h: 2200, rail: true, shelves: 0, zones: [F(200), F(200), D(2)] }));
  const furn = (o) => ({ topMode: 'full', topPlace: 'over', bottomMode: 'between', kickboard: false, ...o });
  for (const w of [800, 1000]) for (const h of [1800, 2000]) out.push(item(`BK${w}-${h}`, 'Living & bedroom', `Bookcase ${w}×${h}`, 'open', furn({ w, h, d: 320, plinth: 60, shelves: 4, kickboard: true })));
  for (const w of [1200, 1600, 1800, 2000]) out.push(item(`TV${w}`, 'Living & bedroom', `TV unit ${w}`, 'base', furn({ w, h: 450, d: 420, plinth: 120, legStyle: 4, shelves: 0, zones: [{ kind: 'flap', n: Math.round(w / 600), h: null }], handle: { code: 'PH-F80', finish: 'M-BLACK', orient: 'auto', inset: 30 } })));
  for (const w of [800, 1000, 1200]) out.push(item(`DS${w}-4`, 'Living & bedroom', `Chest of drawers ${w}`, 'drawers', furn({ w, h: 800, d: 450, plinth: 150, legStyle: 3, shelves: 0, zones: drawers(4), handle: { code: 'PH-K30', finish: 'M-BRASS', orient: 'auto', inset: 40 } })));
  for (const w of [450, 550]) out.push(item(`NS${w}`, 'Living & bedroom', `Nightstand ${w}`, 'drawers', furn({ w, h: 400, d: 400, plinth: 150, legStyle: 3, shelves: 0, zones: drawers(2), handle: { code: 'PH-K24', finish: 'M-BRASS', orient: 'auto', inset: 40 } })));
  for (const w of [1600, 2000]) out.push(item(`SB${w}`, 'Living & bedroom', `Sideboard ${w}`, 'base', furn({ w, h: 750, d: 450, plinth: 150, legStyle: 1, zones: [D(Math.round(w / 500))], shelves: 1 })));
  for (const w of [800, 1000]) out.push(item(`SH${w}`, 'Living & bedroom', `Shoe cabinet ${w} · tip-out`, 'base', furn({ w, h: 1000, d: 300, plinth: 0, shelves: 0, zones: [{ kind: 'flap', n: 1, h: null }, { kind: 'flap', n: 1, h: null }] })));
  for (const w of [800, 1000]) out.push(item(`OF${w}`, 'Living & bedroom', `Office cabinet ${w}`, 'base', furn({ w, h: 1200, d: 450, shelves: 2, zones: [D(2)] })));
  for (const w of [600, 800, 1000, 1200]) out.push(item(`V${w}`, 'Bathroom', `Wall-hung vanity ${w}`, 'drawers', furn({ w, h: 500, d: 460, plinth: 0, mountZ: 350, shelves: 0, zones: drawers(2), mat: { ...defaultSpec('base').mat, front: 'F-OAK' } })));
  for (const w of [400, 600]) out.push(item(`VT${w}`, 'Bathroom', `Bathroom tall unit ${w}`, 'tall', { w, h: 1800, d: 300, plinth: 0, mountZ: 150, zones: [D(1)], shelves: 4 }));
  return out;
}

export const CATALOG = [...buildCatalog(), ...REGISTRY.catalog];

export const BOARDS_CATALOG = [
  { code: 'P-SIDE', name: 'Upright panel 720 × 560', spec: { w: 18, d: 560, h: 720, mat: 'C-WHITE', label: 'Upright panel' } },
  { code: 'P-SHELF', name: 'Shelf board 800 × 300', spec: { w: 800, d: 300, h: 18, mat: 'C-OAK', label: 'Shelf board' } },
  { code: 'P-TOP', name: 'Top board 1200 × 600', spec: { w: 1200, d: 600, h: 18, mat: 'C-WHITE', label: 'Top board' } },
  { code: 'P-FILL', name: 'Filler 50 × 720', spec: { w: 50, d: 18, h: 720, mat: 'F-WHITE', label: 'Filler' } },
  { code: 'P-BACK', name: 'Wall panel 1200 × 600', spec: { w: 1200, d: 12, h: 600, mat: 'W-QUARTZ', label: 'Splashback panel' } },
];

// ---------------------------------------------------------------- definitions

export const fromCatalog = (it) => {
  const spec = JSON.parse(JSON.stringify(it.spec));
  // the catalogue is built with the generic profile: a room with another standard gets its heights and gaps (item 38)
  if (activeStandard() !== 'GEN' && !spec.std) { applyStandard(spec, STANDARDS.GEN, standard()); spec.std = activeStandard(); }
  return { kind: 'cabinet', code: it.code, name: it.code, label: it.name, category: it.category, spec };
};
export const accessoryDef = (family, variant) => ({ kind: 'accessory', code: `${family.toUpperCase()}-${variant + 1}`, name: `${FAMILIES[family].label} ${variant + 1}`, label: accessoryName({ family, variant }), spec: { family, variant } });
export const panelDef = (b) => ({ kind: 'panel', code: b.code, name: b.code, label: b.name, spec: { ...b.spec } });
export const openingDef = (type) => ({ kind: 'opening', code: type.toUpperCase(), name: OPENING_TYPES[type].label, label: OPENING_TYPES[type].label, spec: { type, ...OPENING_TYPES[type] } });

const cache = new Map(), CACHE_MAX = 2000; // built definitions by kind + spec (large projects need room)
/**
 * Geometry recipe for a definition. Groups need `lookup(defId)` to reach their children;
 * their prims are not flattened (the viewer instantiates child templates) but parts/hardware/bbox are.
 */
export function buildDef(def, lookup) {
  if (def.kind === 'group') return buildGroup(def, lookup);
  // free-design joinery (js/modules/joinery.js): a board inside a jointed piece gets its real cut size, visible edges and joint hardware
  if (def.kind === 'panel' && REGISTRY.boardHook) { const r = REGISTRY.boardHook(def, lookup, buildDef); if (r) return r; }
  const ext = REGISTRY.defKinds[def.kind];
  if (ext) return ext.build(def, lookup);
  const key = def.kind + JSON.stringify(def.spec);
  let r = cache.get(key);
  if (!r) {
    if (def.kind === 'cabinet') r = buildCabinet(def.spec);
    else if (def.kind === 'worktop') r = buildWorktop(def.spec);
    else if (def.kind === 'panel') r = def.spec.outline && REGISTRY.shapedPanel ? REGISTRY.shapedPanel(def.spec) : buildPanel(def.spec); // shaped boards: js/modules/shape-editor.js
    else if (def.kind === 'opening') r = openingPreview(def.spec);
    else r = buildAccessory(def.spec);
    cache.set(key, r);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  }
  return r;
}
/** Fill the build cache with results built in the engine worker (js/core/engine-pool.js): [{ key, r }]; returns how many were new. */
export function primeCache(entries) {
  let n = 0;
  for (const { key, r } of entries) if (!cache.has(key)) { cache.set(key, r); n++; }
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return n;
}

function buildGroup(def, lookup) {
  const parts = [], hardware = [];
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const ch of def.spec.children) {
    const cd = lookup?.(ch.defId);
    if (!cd) continue;
    const r = buildDef(cd, lookup);
    for (const p of r.parts) parts.push({ ...p });
    for (const h of r.hardware) { const ex = hardware.find((x) => x.code === h.code && x.name === h.name); if (ex) ex.qty += h.qty; else hardware.push({ ...h }); }
    const c = Math.cos((ch.rot * Math.PI) / 180), s = Math.sin((ch.rot * Math.PI) / 180);
    for (const x of [r.bbox.min[0], r.bbox.max[0]]) for (const y of [r.bbox.min[1], r.bbox.max[1]]) {
      const wx = ch.pos[0] + x * c - y * s, wy = ch.pos[1] + x * s + y * c;
      mn[0] = Math.min(mn[0], wx); mx[0] = Math.max(mx[0], wx); mn[1] = Math.min(mn[1], wy); mx[1] = Math.max(mx[1], wy);
    }
    mn[2] = Math.min(mn[2], ch.pos[2] + r.bbox.min[2]); mx[2] = Math.max(mx[2], ch.pos[2] + r.bbox.max[2]);
  }
  return { prims: [], movers: [], parts, hardware, bbox: mn[0] === Infinity ? { min: [0, 0, 0], max: [1, 1, 1] } : { min: mn, max: mx }, group: true };
}

function openingPreview(spec) {
  const prims = [{ t: 'box', code: 'OPENING', label: spec.label, role: 'Opening', tag: 'Room', min: [0, 0, spec.sill], size: [spec.w, 100, spec.h], mat: spec.type === 'door' ? 'R-DOOR' : 'G-FROST' }];
  return { prims, movers: [], parts: [], hardware: [], bbox: bounds(prims) };
}

export function placementOf(def) {
  if (REGISTRY.defKinds[def.kind]?.placement) return REGISTRY.defKinds[def.kind].placement(def);
  if (def.kind === 'cabinet') {
    if (def.spec.mountZ != null) return { place: 'wall', mountZ: def.spec.mountZ };
    return def.spec.type === 'wall' ? { place: 'wall', mountZ: 1450 } : { place: 'floor' };
  }
  if (def.kind === 'opening') return { place: 'opening' };
  if (def.kind !== 'accessory') return { place: 'floor' };
  const f = FAMILIES[def.spec.family];
  return { place: f.place, mountZ: f.mountZ };
}

export function describeDef(def) {
  if (!def) return '';
  if (REGISTRY.defKinds[def.kind]?.describe) return REGISTRY.defKinds[def.kind].describe(def);
  if (def.kind === 'cabinet') return `${TYPES[def.spec.type]?.label || REGISTRY.cabinetTypes[def.spec.type]?.label || def.spec.type} ${def.spec.w}×${def.spec.h}×${def.spec.d}`;
  if (def.kind === 'worktop') return `Worktop ${Math.round(def.spec.w)}×${Math.round(def.spec.d)}×${def.spec.t}`;
  if (def.kind === 'panel') return `${def.spec.label} ${def.spec.w}×${def.spec.d}×${def.spec.h}${def.spec.outline ? ' · shaped' : ''}`;
  if (def.kind === 'group') return `Group · ${def.spec.children.length} items`;
  if (def.kind === 'opening') return def.label;
  return accessoryName(def.spec);
}

// ---------------------------------------------------------------- one-click variant families
const BASE_LAYOUTS = [['1 door', () => [D(1)]], ['2 doors', () => [D(2)]], ['2 drawers', () => drawers(2)], ['3 drawers', () => drawers(3)], ['4 drawers', () => drawers(4)], ['Drawer + doors', () => [D(2), F(140)]], ['Open', () => []]];
const WALL_LAYOUTS = [['1 door', () => [D(1)]], ['2 doors', () => [D(2)]], ['Lift-up', () => [{ kind: 'flap', n: 1, h: null }]], ['Glass 1', () => [{ kind: 'glass', n: 1, h: null }]], ['Glass 2', () => [{ kind: 'glass', n: 2, h: null }]], ['Open', () => []]];
const TALL_LAYOUTS = [['2 doors', () => [D(1), D(1, 700)]], ['Oven + microwave', () => [D(1, 700), { kind: 'appliance', app: 'oven', n: 1, h: 595 }, { kind: 'appliance', app: 'micro', n: 1, h: 380 }, D(1)]], ['Oven + drawers', () => [F(), F(), { kind: 'appliance', app: 'oven', n: 1, h: 595 }, D(1)]], ['Full-height door', () => [D(1)]], ['4 doors', () => [D(2), D(2, 700)]]];
const FRONT_DECORS = BOARDS.filter((b) => b.group === 'Fronts').map((b) => b.code);
const FINISH_LIST = ['M-STEEL', 'M-BLACK', 'M-CHROME', 'M-BRASS', 'M-BRONZE', 'M-ALU', 'M-COPPER'];

export const PARAM_FAMILIES = {
  handle: {
    label: 'Handle', icon: '🔩',
    count: () => HANDLES.length + 1,
    current: (s) => { const i = HANDLES.findIndex((h) => h.code === s.handle.code); return i < 0 ? HANDLES.length : i; },
    apply: (s, i) => { s.handle.code = i >= HANDLES.length ? 'none' : HANDLES[i].code; if (s.handle.code !== 'none') s.handleless.on = false; },
    name: (i) => (i >= HANDLES.length ? 'No handle' : HANDLES[i].name),
  },
  finish: {
    label: 'Metal finish', icon: '✨',
    count: () => FINISH_LIST.length,
    current: (s) => Math.max(0, FINISH_LIST.indexOf(s.handle.finish)),
    apply: (s, i) => { s.handle.finish = FINISH_LIST[i]; },
    name: (i) => FINISH_LIST[i],
  },
  legs: { label: 'Legs', icon: '🦵', count: () => LEG_STYLES.length, current: (s) => s.legStyle || 0, apply: (s, i) => { s.legStyle = i; }, name: (i) => LEG_STYLES[i].name },
  layout: {
    label: 'Front layout', icon: '🗄️',
    lists: (s) => (s.type === 'wall' ? WALL_LAYOUTS : s.type === 'tall' || s.type === 'wardrobe' ? TALL_LAYOUTS : BASE_LAYOUTS),
    count(s) { return this.lists(s).length; },
    current(s) { const j = JSON.stringify(s.zones); return this.lists(s).findIndex(([, f]) => JSON.stringify(f()) === j); },
    apply(s, i) { s.zones = this.lists(s)[i][1](); if (s.type !== 'wall') s.shelves = s.zones.some((z) => z.kind === 'drawer') ? 0 : Math.max(1, s.shelves); },
    name(i, s) { return this.lists(s)[i][0]; },
  },
  front: { label: 'Front colour', icon: '🎨', count: () => FRONT_DECORS.length, current: (s) => FRONT_DECORS.indexOf(s.mat.front), apply: (s, i) => { s.mat.front = FRONT_DECORS[i]; }, name: (i) => BOARDS.find((b) => b.code === FRONT_DECORS[i]).name },
  handleless: {
    label: 'Handleless', icon: '➖',
    // step 1 is the default channel, then the other profiles in list order
    order: () => [DEFAULT_PROFILE, ...PROFILES.map((_, k) => k).filter((k) => k !== DEFAULT_PROFILE)],
    count: () => PROFILES.length + 1,
    current(s) { return s.handleless.on ? 1 + this.order().indexOf(s.handleless.profile || 0) : 0; },
    apply(s, i) { s.handleless.on = i > 0; if (i > 0) s.handleless.profile = this.order()[i - 1]; },
    name(i) { return i ? PROFILES[this.order()[i - 1]].name : 'With handles'; },
  },
  frontStyle: {
    label: 'Front style', icon: '🚪',
    count: () => FRONT_STYLES.length,
    current: (s) => Math.max(0, FRONT_STYLES.findIndex((f) => f.id === (s.frontStyle || 'slab'))),
    apply: (s, i) => { s.frontStyle = FRONT_STYLES[i].id; delete s.frontParams; },
    name: (i) => FRONT_STYLES[i].name,
  },
};

export { FAMILIES, variantCount, accessoryName };
