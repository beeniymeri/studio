// Import of project files from the previous SketchUp plugin (project file V5: { format, project,
// cabinets:[…], offers:[…] }). Each stored unit is mapped to a PROFIN parametric unit as closely as
// possible: type from the template code family, fronts from the code (doors / drawers / flaps /
// glass / open), size from the stored width × height × depth, materials from the stored decors,
// handles, legs / plinth, handleless channel, position and rotation from the 4×4 transformation
// (inches → mm). Project / client data and offers come along (latest offer = current offer, older
// ones become offer versions). Everything that could not be carried over is listed in a report.
//
// The converter (convertLegacy) is pure and Node-testable; the old codes are kept only inside the
// definition (`importedFrom`) and never shown.

import { register, REGISTRY } from '../core/registry.js';
import { defaultSpec, TYPES, DEFAULT_PROFILE } from '../core/cabinet.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const n0 = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r1 = (v) => Math.round(v * 10) / 10;
const json = (v, d = {}) => { if (v && typeof v === 'object') return v; try { const o = JSON.parse(String(v || '')); return o && typeof o === 'object' ? o : d; } catch { return d; } };
const IN = 25.4;

export const isLegacyProject = (j) => !!j && typeof j === 'object' && /^AJ_CABINET_/.test(String(j.format || '')) && Array.isArray(j.cabinets);

// ---------------------------------------------------------------- code → type & fronts
const D = (n, h = null, extra = {}) => ({ kind: 'door', n: Math.max(1, Math.min(4, n)), h, ...extra });
const F = (h = null) => ({ kind: 'drawer', n: 1, h });
const drawers = (n) => (n === 2 ? [F(), F()] : n === 3 ? [F(283), F(283), F()] : n === 4 ? [F(), F(), F(), F()] : Array.from({ length: Math.max(1, Math.min(6, n)) }, () => F()));
const leaves = (w) => (w <= 500 ? 1 : 2);
const FAMILY = {
  BZ: 'base', IB: 'base', IC: 'base', IS: 'base', IL: 'base', IO: 'base', IV: 'base', OPN: 'open', ISL: 'island', SNK: 'sink', OV: 'oven', DR: 'drawers',
  MR: 'wall', IW: 'wall', AV: 'wall', WALL: 'wall', KL: 'tall', IT: 'tall', FR: 'tall', MW: 'tall', OM: 'tall', IG: 'wardrobe', WR: 'wardrobe', CRN: 'corner', CORNER: 'corner',
};
/** Read a template code: { type, fronts (zones or null), shelves?, flags, handle, guessed }. */
export function parseCode(code, dims = {}) {
  let c = String(code || '').toUpperCase().trim(), handle = null;
  const hm = /^HDL-(H\d{2})-(.+)$/.exec(c);
  if (hm) { handle = hm[1]; c = hm[2]; }
  const toks = c.split('-').filter(Boolean), pre = toks[0] || '', rest = toks.slice(1), has = (t) => rest.includes(t);
  const w = n0(dims.w), h = n0(dims.h), d = n0(dims.d);
  const bySize = () => (d > 0 && d < 420 ? 'wall' : h >= 1500 ? 'tall' : 'base');
  let type = FAMILY[pre], guessed = !type && !['KPRO', 'GL', 'AJ'].includes(pre);
  const flags = { pre };
  if (pre === 'KPRO' || pre === 'GL' || pre === 'AJ' || !type) type = bySize();
  if (pre === 'WALL') flags.wallCorner = has('CORNER');
  if (pre === 'CORNER' || pre === 'CRN') { if (has('L') || has('FOLD') || pre === 'CRN') type = 'cornerL'; if (h >= 1500) type = 'tall'; }
  if (pre === 'FR') flags.app = 'fridge';
  if (pre === 'OM' || pre === 'MW') flags.app = 'oven-micro';
  if (pre === 'OV' && has('TALL')) { type = 'tall'; flags.app = 'oven'; }
  if (pre === 'KPRO' && has('BOTTLE')) { type = 'drawers'; flags.pullout = true; }
  flags.side = has('L') && !has('R') ? 'left' : has('R') ? 'right' : null;
  // fronts
  let fronts = null, shelves;
  const t = rest.join('-');
  const mix = /(\d)DR\+?(\d)D\b/.exec(t);
  const dr = /(?:^|-)(\d)(?:DR|F)(?:-|$)/.exec(t), dd = /(?:^|-)(\d)D(?:-|$)/.exec(t);
  const glass = pre === 'GL' || has('WF') || has('GLASS') || has('XH');
  if (mix) fronts = [D(Number(mix[2]) > 1 ? 2 : leaves(w)), ...Array.from({ length: Number(mix[1]) }, () => F(140))];
  else if (has('HAPUR') || pre === 'OPN') { fronts = []; shelves = 2; }
  else if (has('LIFT') || pre === 'AV' || ['HF', 'HS', 'HL', 'HK', 'HKS', 'HKXS', 'HKI'].some(has)) fronts = has('HF') ? [{ kind: 'flap', n: 1, h: null }, { kind: 'flap', n: 1, h: null }] : [{ kind: 'flap', n: 1, h: null }];
  else if (has('CARGO') || flags.pullout) fronts = [F()];
  else if (dr) fronts = drawers(Number(dr[1]));
  else if (dd) {
    const n = Number(dd[1]);
    if (type === 'tall' || type === 'wardrobe') fronts = n >= 3 ? [D(2), D(2, Math.round(h * 0.33))] : n === 2 && w <= 500 ? [D(1), D(1, Math.round(h * 0.33))] : [D(n)];
    else fronts = [D(n)];
  }
  if (glass && fronts?.length) fronts = fronts.map((z) => (z.kind === 'door' ? { kind: 'glass', n: z.n, h: z.h } : z));
  else if (glass && !fronts) fronts = [{ kind: 'glass', n: leaves(w), h: null }];
  return { type, fronts, shelves, flags, handle, guessed };
}

// ---------------------------------------------------------------- materials, handles
const BODY = [[/antra|graf|graph|anth/, 'C-ANTH'], [/hrast|oak|lis\b|eiche/, 'C-OAK'], [/arr[ae]|walnut|noce|nuss/, 'C-WALNUT'], [/gri|grey|gray|hiri|grau/, 'C-GREY'], [/zez|\bzi\b|black|schwarz/, 'C-ANTH'], [/bardh|white|wei/, 'C-WHITE']];
const FRONT = [[/fenix|anti.?finger/, 'F-FENIX'], [/tym|smok/, 'F-SMOKED'], [/hrast|oak|lis\b|eiche/, 'F-OAK'], [/arr[ae]|walnut|noce|nuss/, 'F-WALNUT'], [/shk[eë]lq|gloss|lak|lacq|hochgl/, 'F-GLOSS'], [/kashm|cashm|bezh|beige|kaschm/, 'F-CASH'], [/sage|jeshil|green|gr[uü]n/, 'F-SAGE'], [/ulli|olive/, 'F-OLIVE'], [/navy|blu|blau/, 'F-NAVY'], [/terrac|tjegull/, 'F-TERRA'], [/antra|graf|graph|anth/, 'F-FENIX'], [/gri|grey|gray|hiri|grau/, 'F-GREY'], [/zez|\bzi\b|black|schwarz/, 'F-BLACK'], [/bardh|white|wei/, 'F-WHITE']];
const BACK = [[/antra|zez|\bzi\b|black|graf|anth|gri|grey/, 'B-ANTH'], [/./, 'B-WHITE']];
function mapDecor(table, ...texts) {
  const s = texts.filter(Boolean).join(' ').toLowerCase();
  if (!s.trim()) return { code: null, sure: true };
  for (const [re, code] of table) if (re.test(s)) return { code, sure: true };
  return { code: null, sure: false, text: texts.filter(Boolean).join(' ') };
}
const HANDLE_MAP = {
  H01: 'PH-B64', H02: 'PH-B96', H03: 'PH-B128', H04: 'PH-B160', H05: 'PH-B192', H06: 'PH-B224', H07: 'PH-B288', H08: 'PH-B352', H09: 'PH-B416', H10: 'PH-B480',
  H11: 'PH-S64', H12: 'PH-S96', H13: 'PH-S128', H14: 'PH-S160', H15: 'PH-S192', H16: 'PH-S224', H17: 'PH-S256', H18: 'PH-S288',
  H19: 'PH-T64', H20: 'PH-T64', H21: 'PH-T96', H22: 'PH-T128', H23: 'PH-T160', H24: 'PH-T256',
  H25: 'PH-K20', H26: 'PH-K24', H27: 'PH-K28', H28: 'PH-K30', H29: 'PH-K32', H30: 'PH-K36', H31: 'PH-Q20', H32: 'PH-Q25', H33: 'PH-Q30', H34: 'PH-Q35',
  H35: 'PH-C64', H36: 'PH-C64', H37: 'PH-C96', H38: 'PH-C128', H39: 'PH-C160', H40: 'PH-E100', H41: 'PH-E150', H42: 'PH-E200', H43: 'PH-E300', H44: 'PH-E450',
  H45: 'PH-A96', H46: 'PH-A96', H47: 'PH-A128', H48: 'PH-R96', H49: 'PH-F40', H50: 'PH-F80',
};
const FINISH = [[/inox|steel|çelik|celik|stainless|edelst/, 'M-STEEL'], [/chrom|krom/, 'M-CHROME'], [/black|zez|\bzi\b|schwarz|nero/, 'M-BLACK'], [/brass|gold|ari|messing|ottone/, 'M-BRASS'], [/bronz/, 'M-BRONZE'], [/copper|bakër|baker|kupfer/, 'M-COPPER'], [/alu/, 'M-ALU']];
const finishOf = (s) => { const t = String(s || '').toLowerCase(); for (const [re, k] of FINISH) if (re.test(t)) return k; return null; };

// ---------------------------------------------------------------- transformation
/** SketchUp Transformation#to_a (column-major, inches) → { pos (mm), rot (deg), mirrored, scaled }. */
export function fromTransform(tr) {
  if (!Array.isArray(tr) || tr.length !== 16 || tr.some((v) => !Number.isFinite(Number(v)))) return { pos: [0, 0, 0], rot: 0, xaxis: [1, 0], mirrored: false, scaled: false, missing: true };
  const m = tr.map(Number), w = m[15] || 1;
  const X = [m[0], m[1], m[2]], Y = [m[4], m[5], m[6]], Z = [m[8], m[9], m[10]];
  const len = (v) => Math.hypot(...v), det = X[0] * (Y[1] * Z[2] - Y[2] * Z[1]) - X[1] * (Y[0] * Z[2] - Y[2] * Z[0]) + X[2] * (Y[0] * Z[1] - Y[1] * Z[0]);
  const rot = (((Math.atan2(X[1], X[0]) * 180) / Math.PI) % 360 + 360) % 360;
  // a mirrored copy is rebuilt unmirrored on the same footprint: X becomes Y × Z (see convertLegacy)
  const X0 = det < 0 ? [Y[1] * Z[2] - Y[2] * Z[1], Y[2] * Z[0] - Y[0] * Z[2], Y[0] * Z[1] - Y[1] * Z[0]] : X, l0 = Math.hypot(X0[0], X0[1]) || 1;
  const rot0 = det < 0 ? (((Math.atan2(X0[1], X0[0]) * 180) / Math.PI) % 360 + 360) % 360 : rot;
  return { pos: [r1((m[12] / w) * IN), r1((m[13] / w) * IN), r1((m[14] / w) * IN)], rot: (Math.round(rot0 * 10) / 10) % 360, xaxis: [X0[0] / l0, X0[1] / l0], mirrored: det < 0, scaled: [X, Y, Z].some((v) => Math.abs(len(v) - 1) > 0.002), tilted: Math.abs(X[2]) > 0.01 || Math.abs(Y[2]) > 0.01 };
}

// ---------------------------------------------------------------- converter
const UNIT = { copë: 'pcs', cope: 'pcs', copa: 'pcs', pcs: 'pcs', set: 'set', m: 'm', m2: 'm²', 'm²': 'm²', ml: 'm', kg: 'kg' };
const NOT_CARRIED = [
  ['part_overrides_json', 'part edits'], ['hardware_config_json', 'hardware set-up'], ['role_texture_materials_json', 'texture assignments'],
];

/**
 * Convert a V5 project file. `catalog` = PROFIN CATALOG items (for the closest template).
 * Returns { items:[{ def, pos, rot }], project, report:[{ n, level: 'ok'|'approx'|'skip', text, notes[] }], stats }.
 */
export function convertLegacy(data, catalog = []) {
  const items = [], report = [];
  (data.cabinets || []).forEach((c, idx) => {
    const n = idx + 1, notes = [];
    const dims = { w: n0(c.width), h: n0(c.height), d: n0(c.depth) };
    const T = fromTransform(c.transformation);
    const where = `${Math.round(dims.w)}×${Math.round(dims.h)}×${Math.round(dims.d)} at x ${Math.round(T.pos[0])}, y ${Math.round(T.pos[1])}`;
    if (!(dims.w >= 50 && dims.h >= 50 && dims.d >= 50) || dims.w > 6000 || dims.h > 4000 || dims.d > 3000) { report.push({ n, level: 'skip', text: `Unit ${n}: size ${where} is not usable — not imported.`, notes }); return; }
    const P = parseCode(c.code, dims);
    if (P.guessed) notes.push('type guessed from the size');
    // closest PROFIN template of that type (appliance housings by their appliance)
    const want = P.flags.app === 'fridge' ? 'TF600' : P.flags.app === 'oven-micro' ? 'TOM600' : P.flags.app === 'oven' ? 'TO600' : null;
    const pool = catalog.filter((it) => (want ? it.code === want : it.type === P.type && !it.code.startsWith('K')));
    const dist = (it) => Math.abs(it.w - dims.w) + Math.abs(it.h - dims.h) + Math.abs(it.d - dims.d) * 0.5;
    let tpl = pool.reduce((b, it) => (!b || dist(it) < dist(b) ? it : b), null);
    if (tpl && !want && dist(tpl) > 700) tpl = null; // nothing close: start from the plain type
    const spec = tpl ? clone(tpl.spec) : defaultSpec(TYPES[P.type] ? P.type : 'base');
    const exact = !!tpl && dist(tpl) < 1 && (!P.fronts || JSON.stringify(P.fronts) === JSON.stringify(tpl.spec.zones));
    spec.w = Math.round(dims.w); spec.h = Math.round(dims.h); spec.d = Math.round(P.type === 'cornerL' ? Math.min(dims.d, 600) : dims.d);
    if (P.type === 'cornerL') { spec.arm2 = Math.round(dims.d); spec.d = tpl?.spec.d || 560; spec.side = P.flags.side || 'right'; }
    if (P.type === 'corner') { spec.blindWidth = Math.max(100, spec.w - 470); spec.blindSide = P.flags.side || 'right'; spec.hingeSide = spec.blindSide === 'right' ? 'left' : 'right'; }
    if (P.fronts) { spec.zones = P.fronts; if (P.fronts.some((z) => z.kind === 'drawer') && spec.type !== 'wall') spec.shelves = 0; }
    if (P.shelves != null) spec.shelves = P.shelves;
    if (P.flags.wallCorner) notes.push('wall corner layout simplified to a straight wall unit');
    if (P.type === 'corner' || P.type === 'cornerL') notes.push('corner layout: check the blind side / arms');
    // materials
    const RM = json(c.role_materials_json);
    const body = mapDecor(BODY, RM.body?.decor, c.decor, RM.body?.material, c.material), front = mapDecor(FRONT, RM.front?.decor), back = mapDecor(BACK, RM.back?.decor), kick = mapDecor(BODY, RM.plinth?.decor);
    spec.mat ||= {};
    if (body.code) spec.mat.body = body.code; else if (!body.sure) notes.push(`body decor “${body.text}” not recognised → ${spec.mat.body}`);
    if (front.code) spec.mat.front = front.code; else if (!front.sure) notes.push(`front decor “${front.text}” not recognised → ${spec.mat.front}`);
    if (back.code) spec.mat.back = back.code;
    if (kick.code) spec.mat.kick = kick.code;
    if (n0(RM.body?.thickness) >= 6 && n0(RM.body?.thickness) <= 60) spec.t = n0(RM.body.thickness);
    if (n0(RM.front?.thickness) >= 6 && n0(RM.front?.thickness) <= 60) spec.ft = n0(RM.front.thickness);
    if (n0(RM.back?.thickness) >= 2 && n0(RM.back?.thickness) <= 25) spec.bt = n0(RM.back.thickness);
    // handles / handleless
    const gola = c.source === 'gola' || c.gola_enabled === true;
    if (gola) { spec.handleless = { ...(spec.handleless || {}), on: true, profile: DEFAULT_PROFILE, finish: finishOf(c.profile_finish_code || c.profile_finish) || spec.handleless?.finish || 'M-ALU' }; spec.handle = { ...spec.handle, code: 'none' }; if (c.gola_profile_system || c.gola_placement) notes.push('handleless channel set to the PROFIN default profile'); }
    else if (c.handle_enabled || P.handle) {
      const hc = String(c.handle_model_code || P.handle || '').toUpperCase(), code = HANDLE_MAP[hc];
      spec.handle = { ...spec.handle, code: code || spec.handle?.code || 'PH-B160', finish: finishOf(c.handle_finish_code) || spec.handle?.finish || 'M-STEEL', orient: 'auto' };
      if (!code) notes.push('handle model not recognised → standard bar handle');
      if (n0(c.handle_rotation_deg)) notes.push('handle rotation not carried over');
    }
    // legs / plinth: the old origin is the underside of the carcass (legs below it)
    const floorType = (TYPES[spec.type]?.floor ?? true) && spec.type !== 'wall';
    const legs = Math.max(n0(c.leg_height_mm), c.plinth_enabled ? n0(c.plinth_height_mm) : 0, n0(c.plinth_height_mm));
    const z = T.pos[2];
    spec.plinth = floorType ? Math.round(legs > 0 ? legs : z > 20 && z < 400 ? z : 0) : 0;
    if (floorType && c.plinth_enabled === false && n0(c.leg_height_mm) > 0) spec.kickboard = false;
    if (floorType && c.plinth_enabled) spec.kickboard = true;
    // what cannot be carried over
    for (const [k, label] of NOT_CARRIED) { const o = json(c[k]); const cnt = Object.keys(o).length; if (cnt) notes.push(`${cnt} ${label} not carried over`); }
    if (c.filler_side && c.filler_side !== 'none') notes.push(`filler (${c.filler_side}, ${Math.round(n0(c.filler_thickness_mm) || 18)} mm) not carried over — add a filler panel`);
    if (T.missing) notes.push('no position stored — placed at the origin');
    if (T.mirrored) { notes.push('mirrored unit — imported unmirrored, hinge side swapped'); spec.hingeSide = spec.hingeSide === 'left' ? 'right' : 'left'; }
    if (T.scaled) notes.push('scaled copy — the stored size was used');
    if (T.tilted) notes.push('tilted placement — set upright');
    const pos = T.mirrored ? [r1(T.pos[0] - spec.w * T.xaxis[0]), r1(T.pos[1] - spec.w * T.xaxis[1]), r1(z - spec.plinth)] : [T.pos[0], T.pos[1], r1(z - spec.plinth)];
    const label = exact ? tpl.name : `${TYPES[spec.type]?.label || 'Unit'} ${spec.w}×${spec.h}×${spec.d}`;
    const code = exact ? tpl.code : `${tpl ? tpl.code.replace(/^([A-Z]+).*$/, '$1') : 'U'}${spec.w}-IMP`;
    items.push({ def: { kind: 'cabinet', code, name: code, label, category: tpl?.category || 'Imported', importedFrom: String(c.code || ''), spec }, pos, rot: T.rot });
    report.push({ n, level: notes.length || !exact ? 'approx' : 'ok', text: `Unit ${n}: ${where} → ${label}${tpl ? ` (from ${tpl.code})` : ''}`, notes });
  });
  // project & offers
  const pd = data.project || {};
  const project = {
    name: String(pd.name || ''), code: '', notes: [pd.order_no ? `Order no. ${pd.order_no}` : '', pd.id ? `Previous id ${pd.id}` : '', pd.created_at ? `Created ${pd.created_at}` : ''].filter(Boolean).join(' · '),
    client: { name: String(pd.client || '') },
  };
  const offers = (Array.isArray(data.offers) ? data.offers : []).filter((o) => o && typeof o === 'object').sort((a, b) => String(a.updated_at || '').localeCompare(String(b.updated_at || '')));
  const offerOf = (o) => ({
    number: String(o.number || ''), date: String(o.updated_at || '').slice(0, 10) || undefined, status: 'Sent', discount: n0(o.discount), vat: o.vat == null ? null : n0(o.vat), notes: String(o.notes || ''),
    prices: { transport: n0(o.transport), install: n0(o.installation) },
    extras: (o.items || []).map((it) => ({ name: String(it.name || it.code || 'Item'), qty: n0(it.qty) || 1, unit: UNIT[String(it.unit || '').toLowerCase()] || String(it.unit || 'pcs'), price: n0(it.price), discount: 0 })).filter((x) => x.name),
  });
  const totalsOf = (o) => {
    const sub = (o.items || []).reduce((a, it) => a + n0(it.qty) * n0(it.price), 0), disc = (sub * n0(o.discount)) / 100, base = sub - disc + n0(o.transport) + n0(o.installation), vat = (base * n0(o.vat)) / 100;
    const r = (v) => Math.round(v * 100) / 100;
    return { subtotal: r(sub), gd: n0(o.discount), discountAmt: r(disc), discounted: r(base), vatPct: n0(o.vat), vat: r(vat), total: r(base + vat), advance: 0, balance: r(base + vat), cost: null };
  };
  if (offers.length) {
    const cur = offers.at(-1);
    project.offer = offerOf(cur);
    if (!project.client.name && cur.client) project.client.name = String(cur.client);
    project.versions = offers.slice(0, -1).slice(-30).map((o, i) => {
      const ob = offerOf(o);
      return { v: i + 1, at: String(o.updated_at || '').replace(' ', 'T') || new Date().toISOString(), note: 'Imported', number: ob.number, date: ob.date || '', status: 'Sent',
        P: { ...clone(project), offer: ob, client: { name: String(o.client || project.client.name || '') } }, lines: ob.extras.map((x) => ({ ...x, total: Math.round(x.qty * x.price * 100) / 100, cost: null })), totals: totalsOf(o) };
    });
  }
  const stats = { units: (data.cabinets || []).length, ok: report.filter((r) => r.level === 'ok').length, approx: report.filter((r) => r.level === 'approx').length, skipped: report.filter((r) => r.level === 'skip').length, offers: offers.length };
  return { items, project, report, stats };
}

// ---------------------------------------------------------------- app
async function importLegacy(app, data, fileName = '') {
  const CAT = await import('../core/catalog.js');
  const R = convertLegacy(data, CAT.CATALOG);
  const M = app.model;
  const replace = !M.instances.size || confirm('Replace the current project with the imported one? (Cancel adds the imported units to the current project.)');
  M.op('Import previous project', () => {
    if (replace) { M.definitions.clear(); M.instances.clear(); M.selection.clear(); M.room.project = {}; }
    for (const it of R.items) app.addPlaced(it.def, it.pos, it.rot);
    M.updateRoom((r) => {
      const p = r.project || {};
      r.project = replace || !p.name ? { ...p, ...R.project, client: { ...p.client, ...R.project.client } } : { ...p, notes: [p.notes, R.project.notes].filter(Boolean).join(' · ') };
    });
    M.emit('reset');
  });
  setTimeout(() => app.viewer?.zoomExtents?.(), 60);
  showReport(app, R, fileName);
  return R;
}
function reportText(R, fileName) {
  const L = [`Import report${fileName ? ` — ${fileName}` : ''}`, `${R.stats.units} units: ${R.stats.ok} exact, ${R.stats.approx} approximated, ${R.stats.skipped} not imported · ${R.stats.offers} offers`, ''];
  for (const r of R.report) { L.push(`${r.level === 'ok' ? '✓' : r.level === 'skip' ? '✗' : '~'} ${r.text}`); for (const n of r.notes) L.push(`    – ${n}`); }
  return L.join('\n');
}
function showReport(app, R, fileName) {
  const icon = { ok: '✓', approx: '~', skip: '✗' }, col = { ok: '#0c9163', approx: '#b7791f', skip: '#c62828' };
  app.modal('Import report', `<div class="stats"><div class="stat"><b>${R.stats.units}</b><span>Units in the file</span></div><div class="stat"><b>${R.stats.ok}</b><span>Mapped exactly</span></div>
    <div class="stat"><b>${R.stats.approx}</b><span>Approximated</span></div><div class="stat"><b style="color:${R.stats.skipped ? 'var(--danger)' : 'inherit'}">${R.stats.skipped}</b><span>Not imported</span></div><div class="stat"><b>${R.stats.offers}</b><span>Offers</span></div></div>
    <table class="grid"><tbody>${R.report.map((r) => `<tr><td style="color:${col[r.level]};font-weight:700">${icon[r.level]}</td><td>${esc(r.text)}${r.notes.length ? `<ul style="margin:2px 0 0 16px;padding:0">${r.notes.map((x) => `<li class="hint" style="margin:0">${esc(x)}</li>`).join('')}</ul>` : ''}</td></tr>`).join('') || '<tr><td>No units in the file.</td></tr>'}</tbody></table>
    <p class="hint">Units are rebuilt as PROFIN parametric units — check fronts, corners and materials, then edit them as usual. The latest offer is the current offer; older offers are kept as offer versions.</p>`, { narrow: true, actions: '<button class="btn" data-li-txt>Download report</button>' });
  document.querySelector('[data-li-txt]').onclick = () => app.download('import-report.txt', new Blob([reportText(R, fileName)], { type: 'text/plain' }));
}
export { reportText };

function pickFile(app) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = async () => {
    const f = inp.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!isLegacyProject(data)) return app.toast('This is not a V5 project file of the previous plugin.');
      await (app.busy ? app.busy('Importing the project…', () => importLegacy(app, data, f.name)) : importLegacy(app, data, f.name));
    } catch (e) { console.error(e); alert(`Could not import: ${e.message}`); }
  };
  inp.click();
}
register.command('import-legacy', pickFile, { menu: 'tools', label: 'Import previous-plugin project (V5)…', group: 'Project', desc: 'Old SketchUp project files: units, materials, positions, project and offers, with an import report' });
// File › Open hands such files over too (main.js asks REGISTRY.importers)
(REGISTRY.importers ||= []).push({ accepts: isLegacyProject, load: (app, data, name) => (app.busy ? app.busy('Importing the project…', () => importLegacy(app, data, name)) : importLegacy(app, data, name)) });

register.sq({
  'Import report': 'Raporti i importit', 'Download report': 'Shkarko raportin', 'Units in the file': 'Elemente në skedar', 'Mapped exactly': 'Të përkthyera saktë', Approximated: 'Të përafruara', 'Not imported': 'Të paimportuara', Offers: 'Oferta',
  'Import previous-plugin project (V5)…': 'Importo projekt nga shtojca e mëparshme (V5)…', 'Importing the project…': 'Po importohet projekti…', 'No units in the file.': 'Nuk ka elemente në skedar.',
  'Old SketchUp project files: units, materials, positions, project and offers, with an import report': 'Skedarë të vjetër projekti SketchUp: elemente, materiale, pozicione, projekt dhe oferta, me raport importi',
  'Units are rebuilt as PROFIN parametric units — check fronts, corners and materials, then edit them as usual. The latest offer is the current offer; older offers are kept as offer versions.': 'Elementet rindërtohen si elemente parametrike PROFIN — kontrollo frontet, qoshet dhe materialet, pastaj ndryshoji si zakonisht. Oferta e fundit është oferta aktuale; ofertat e vjetra ruhen si versione.',
  'This is not a V5 project file of the previous plugin.': 'Ky nuk është skedar projekti V5 i shtojcës së mëparshme.',
});
