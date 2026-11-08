// Live pricing. One price book (stored with the company) prices the whole model: boards per m² by material group,
// edge banding per metre, hardware per category or per code, labour as a % of materials plus a fixed amount per unit
// type, a margin and VAT. priceOf(model, book) is what the status pill, the inspector, the Quote report and the
// offers all use, so they always agree.
//
// Quantities (board areas, edge metres, hardware counts) are memoised per definition (id + spec), so after an edit
// only the changed definition is measured again; prices are then plain arithmetic.
//
// The old flat "rates" object ({ Carcass, Fronts, …, edging, hinge, …, labour, vat, currency }) stays as an alias
// view of the book: ratesFromBook / bookFromRates convert both ways.

import { buildDef } from './catalog.js';
import { board, materialName } from './materials.js';

export const BOARD_GROUPS = ['Carcass', 'Fronts', 'Backs', 'Worktops', 'Glass'];
export const HW_KEYS = ['hinge', 'runner', 'lift', 'handle', 'leg', 'led', 'profile', 'other'];
export const UNIT_TYPES = ['base', 'drawers', 'sink', 'wall', 'tall', 'corner', 'other'];
export const BOOK_DEFAULT = {
  currency: '€',
  boards: { Carcass: 22, Fronts: 55, Backs: 6, Worktops: 260, Glass: 70 }, // per m², by material group
  edging: 1.2, // per metre
  hardware: { hinge: 4.5, runner: 22, lift: 85, handle: 7, leg: 1.2, led: 14, profile: 18, other: 2 }, // per piece (LED, channel: per m)
  codes: {}, // price per hardware code (js/data/hardware.js codes); overrides its category
  decors: {}, // price per m² by material code (supplier decor lists, js/modules/suppliers.js); overrides its group
  labour: 25, // % of materials
  unitLabour: { base: 0, drawers: 0, sink: 0, wall: 0, tall: 0, corner: 0, other: 0 }, // fixed labour per unit, by type
  margin: 0, // % on materials + labour
  vat: 18,
};
const HW_NAMES = { hinge: 'Hinges', runner: 'Drawer runners (pairs)', lift: 'Lift-up fittings', handle: 'Handles', leg: 'Legs & clips', led: 'LED strip (m)', profile: 'Handleless channel (m)', other: 'Small hardware' };
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clone = (o) => JSON.parse(JSON.stringify(o));

/** A complete book: defaults filled in under whatever is stored. */
export function fullBook(b = {}) {
  return {
    ...BOOK_DEFAULT, ...b,
    boards: { ...BOOK_DEFAULT.boards, ...(b.boards || {}) },
    hardware: { ...BOOK_DEFAULT.hardware, ...(b.hardware || {}) },
    codes: { ...(b.codes || {}) },
    decors: { ...(b.decors || {}) },
    unitLabour: { ...BOOK_DEFAULT.unitLabour, ...(b.unitLabour || {}) },
  };
}
/** The old flat rates (Quote tab keys) as a view of the book. */
export function ratesFromBook(b) {
  b = fullBook(b);
  const r = { currency: b.currency, ...b.boards, edging: b.edging, ...b.hardware, labour: b.labour, vat: b.vat, margin: b.margin };
  Object.defineProperty(r, 'book', { value: b, enumerable: false }); // the full book rides along (per-code and per-unit prices)
  return r;
}
/** Read old flat rates into a book (unknown capitalised keys are extra board groups). */
export function bookFromRates(r = {}, base = BOOK_DEFAULT) {
  const b = fullBook(clone(base));
  for (const [k, v] of Object.entries(r)) {
    if (k === 'currency') b.currency = v || b.currency;
    else if (k === 'edging' || k === 'labour' || k === 'vat' || k === 'margin') b[k] = num(v);
    else if (HW_KEYS.includes(k)) b.hardware[k] = num(v);
    else if (/^[A-Z]/.test(k)) b.boards[k] = num(v);
  }
  return b;
}
/** Set one Quote-tab key (an alias) on a book. */
export function setBookRate(b, key, value) {
  const v = key === 'currency' ? value : num(value);
  if (['currency', 'edging', 'labour', 'vat', 'margin'].includes(key)) b[key] = v;
  else if (HW_KEYS.includes(key)) b.hardware[key] = v;
  else if (key.startsWith('unit:')) b.unitLabour[key.slice(5)] = v;
  else if (key.startsWith('code:')) { if (value === '' || value == null) delete b.codes[key.slice(5)]; else b.codes[key.slice(5)] = v; }
  else if (key.startsWith('decor:')) { b.decors ||= {}; if (value === '' || value == null) delete b.decors[key.slice(6)]; else b.decors[key.slice(6)] = v; }
  else b.boards[key] = v;
  return b;
}

// ---------------------------------------------------------------- storage (company price book)
const COMPANY_KEY = 'profin-company', RATES_KEY = 'profin-rates';
const read = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };
/** The company's price book; first time: built from the old Quote rates. */
export function loadBook() {
  const c = read(COMPANY_KEY, {});
  return c.pricebook ? fullBook(c.pricebook) : bookFromRates(read(RATES_KEY, {}));
}
export function saveBook(b) {
  const c = read(COMPANY_KEY, {});
  c.pricebook = fullBook(b);
  write(COMPANY_KEY, c);
  write(RATES_KEY, ratesFromBook(b)); // older code paths still read these
}
/** The book this project is priced with: the snapshot taken when its offer was sent, else the company's. */
export function bookFor(model, companyBook) {
  const locked = model.room?.project?.pricebook;
  return locked ? fullBook(locked) : companyBook;
}

// ---------------------------------------------------------------- quantities (memoised per definition)
const memo = new Map();
/** Hardware category of a code (null = priced elsewhere, e.g. appliances). */
export const hwKey = (code) => (code.startsWith('HG-') && code !== 'HG-PLATE' ? 'hinge' : code.startsWith('RN-') ? 'runner' : code.startsWith('LF-') ? 'lift' : code.startsWith('PH-') ? 'handle' : code.startsWith('LG-') || code === 'KB-CLIP' ? 'leg' : code.startsWith('LED') ? 'led' : code.startsWith('GP-') ? 'profile' : code.startsWith('AP-') || /^[A-Z0-9]+-\d+$/.test(code) ? null : 'other');
const unitType = (def) => {
  const pc = def.spec?.rules?.priceClass; // a custom unit's price class (js/modules/unit-builder.js)
  if (pc && UNIT_TYPES.includes(pc)) return pc;
  const t = def.spec?.type || '';
  if (/corner/i.test(t) || t === 'cornerL' || t === 'blind') return 'corner';
  if (['tall', 'wardrobe', 'wardrobeX', 'fridge', 'larder'].includes(t) || (def.spec?.h || 0) >= 1400) return 'tall';
  if (t === 'wall' || def.spec?.mountZ != null) return 'wall';
  if (t === 'drawers') return 'drawers';
  if (t === 'sink') return 'sink';
  if (t === 'base' || t === 'island') return 'base';
  return 'other';
};
/**
 * What one definition consumes: board areas by material and thickness, edge metres by type, hardware by code, units by
 * type. Groups sum their children. Same rules as the cut list (js/ui/reports.js collect).
 */
export function quantities(def, lookup) {
  if (!def || def.staging) return EMPTY;
  if (def.kind === 'group') {
    const out = blank();
    for (const ch of def.spec.children) add(out, quantities(lookup(ch.defId), lookup), 1);
    return out;
  }
  // boards in jointed free-design pieces depend on their neighbours (js/modules/joinery.js): not memoised
  const key = ['cabinet', 'worktop', 'accessory'].includes(def.kind) ? def.id + '|' + def.kind + '|' + JSON.stringify(def.spec) : null;
  let q = key && memo.get(key);
  if (q) return q;
  q = blank();
  const data = buildDef(def, lookup);
  for (const p of data.parts || []) {
    if (!p.linear) {
      const k = `${p.mat}|${p.T}`;
      const m = q.mats.get(k) || { mat: p.mat, T: p.T, area: 0 };
      m.area += (p.L * p.W * p.qty) / 1e6;
      q.mats.set(k, m);
    }
    const e = (type, len) => { if (type && type !== '-') q.edges.set(type, (q.edges.get(type) || 0) + (len * p.qty) / 1000); };
    if (p.edgeLen) for (const [type, len] of Object.entries(p.edgeLen)) e(type, len);
    else if (p.edges) { e(p.edges.L1, p.L); e(p.edges.L2, p.L); e(p.edges.W1, p.W); e(p.edges.W2, p.W); }
  }
  for (const h of data.hardware || []) {
    const x = q.hw.get(h.code) || { code: h.code, name: h.name, unit: h.unit, qty: 0 };
    x.qty += h.qty;
    q.hw.set(h.code, x);
  }
  if (def.kind !== 'accessory') { q.units = 1; q.types.set(unitType(def), 1); }
  if (key) { memo.set(key, q); if (memo.size > 3000) memo.delete(memo.keys().next().value); }
  return q;
}
const EMPTY = { mats: new Map(), edges: new Map(), hw: new Map(), units: 0, types: new Map() };
function blank() { return { mats: new Map(), edges: new Map(), hw: new Map(), units: 0, types: new Map() }; }
function add(out, q, mult) {
  for (const [k, m] of q.mats) { const o = out.mats.get(k) || { mat: m.mat, T: m.T, area: 0 }; o.area += m.area * mult; out.mats.set(k, o); }
  for (const [k, v] of q.edges) out.edges.set(k, (out.edges.get(k) || 0) + v * mult);
  for (const [k, h] of q.hw) { const o = out.hw.get(k) || { ...h, qty: 0 }; o.qty += h.qty * mult; out.hw.set(k, o); }
  out.units += q.units * mult;
  for (const [k, v] of q.types) out.types.set(k, (out.types.get(k) || 0) + v * mult);
}

// ---------------------------------------------------------------- prices
/** Price lines and totals for quantities `q` with book `b` (the Quote report's lines). */
function priceQ(q, b) {
  const lines = [];
  for (const m of [...q.mats.values()].sort((x, y) => materialName(x.mat).localeCompare(materialName(y.mat)) || x.T - y.T)) {
    const group = board(m.mat)?.group || 'Other';
    const own = b.decors?.[m.mat];
    const rate = own ?? b.boards[group] ?? b.boards.Carcass;
    lines.push({ item: `${materialName(m.mat)} ${m.T} mm`, qty: m.area, unit: 'm²', rate, rateKey: own != null ? `decor:${m.mat}` : group, kind: own != null ? 'decor' : 'board' });
  }
  let edgeM = 0;
  for (const [type, v] of q.edges) if (type !== 'Polished') edgeM += v;
  if (edgeM) lines.push({ item: 'Edge banding', qty: edgeM, unit: 'm', rate: b.edging, rateKey: 'edging', kind: 'edge' });
  const cat = new Map();
  for (const h of q.hw.values()) {
    if (b.codes[h.code] != null) { lines.push({ item: h.name || h.code, qty: h.qty, unit: h.unit || 'pcs', rate: b.codes[h.code], rateKey: `code:${h.code}`, kind: 'code', code: h.code }); continue; }
    const k = hwKey(h.code);
    if (k) cat.set(k, (cat.get(k) || 0) + h.qty);
  }
  for (const k of HW_KEYS) if (cat.has(k)) lines.push({ item: HW_NAMES[k], qty: cat.get(k), unit: ['led', 'profile'].includes(k) ? 'm' : 'pcs', rate: b.hardware[k], rateKey: k, kind: 'hw' });
  const materials = lines.reduce((a, l) => a + l.qty * l.rate, 0);
  let unitLabour = 0;
  for (const [t, n] of q.types) unitLabour += n * num(b.unitLabour[t]);
  const labour = (materials * num(b.labour)) / 100 + unitLabour;
  const margin = ((materials + labour) * num(b.margin)) / 100;
  const net = materials + labour + margin;
  const vat = (net * num(b.vat)) / 100;
  return { lines, materials, labour, unitLabour, margin, net, vat, total: net + vat, units: q.units, types: q.types, currency: b.currency };
}

/** The whole model priced with book `b` (every instance, groups flattened, staging decor left out). */
export function priceOf(model, b) {
  b = fullBook(b);
  const lookup = (id) => model.definitions.get(id);
  const q = blank();
  for (const inst of model.instances.values()) { const d = lookup(inst.defId); if (d) add(q, quantities(d, lookup), 1); }
  return priceQ(q, b);
}
/** One placed item priced alone (its labour share included): the inspector's figure and breakdown. */
export function instancePrice(model, id, b) {
  const inst = model.instances.get(id), d = inst && model.definitions.get(inst.defId);
  if (!d) return null;
  return priceQ(quantities(d, (x) => model.definitions.get(x)), fullBook(b));
}
