// Classic series generator: old designs that PROFIN builds with the same parts once the old front layout is
// typed in, but that have no ready-made catalogue entry. Every old size of each such design becomes one entry,
// checked part by part against its old template, and written to profin-studio/js/data/classic-series.json (read at run time by js/modules/classic-series.js).
// Handleless colour variants collapse into one entry per size (the channel finish is a setting).
import { C, fs, grouped, diff, designs, items, COMPAT, settings, oldZones } from './lib.mjs';

const { defaultSpec, DEFAULT_PROFILE, frontLayout } = await import('file:///C:/Users/Acer/Desktop/claude/profin-studio/js/core/cabinet.js');
const OUTFILE = 'C:/Users/Acer/Desktop/claude/profin-studio/js/data/classic-series.json'; // read at run time by profin-studio/js/modules/classic-series.js
const clone = (o) => JSON.parse(JSON.stringify(o));

/** PROFIN spec for one old template, starting from a PROFIN template definition. */
function specFor(def, m) {
  const set = settings(m), spec = { ...clone(def.spec), ...set, gaps: { ...def.spec.gaps, ...(set.gaps || {}) }, zones: oldZones(m.spec) };
  // glass doors: the frame width the old template cut (board frames, stile width)
  const stile = m.parts.find((p) => p.role === 'GlassFrameStile');
  const fw = stile && [stile.L, stile.W, stile.T].map(Number).sort((x, y) => y - x)[1]; // stile: length × width × thickness, in any order
  if (fw) spec.zones = spec.zones.map((z) => (z.kind === 'glass' ? { ...z, glassW: fw } : z));
  // with more than one row, a glass row is as tall as its old frame (the stile length)
  const fh = stile && Math.max(stile.L, stile.W, stile.T);
  if (fh && spec.zones.length > 1) spec.zones = spec.zones.map((z) => (z.kind === 'glass' && !z.h ? { ...z, h: fh } : z));
  if (m.gola) spec.handleless = { ...(spec.handleless || {}), on: true, profile: DEFAULT_PROFILE, ...(['tall', 'wardrobe'].includes(spec.type) ? { vertical: true } : {}) };
  else if (spec.handleless?.on) spec.handleless = { ...spec.handleless, on: false };
  return withFittings(spec, m);
}
/** Fittings the old template listed as hardware (the old larder pull-out → PROFIN's tall pull-out fitting). */
function withFittings(spec, m) {
  const disp = (m.hw || []).find((h) => /DISPENSA/i.test(h.code));
  if (disp) spec.mechanisms = [...(spec.mechanisms || []).filter((x) => x.code !== 'MX-KESS-DISP'), { code: 'MX-KESS-DISP', qty: disp.quantity || 1 }];
  return spec;
}
/** The old construction: no fixed shelves between rows, except the appliance supports, which sit at the joint
 * the old appliance data gives (floor offset, niche height, support top / bottom) at the depth of the old support
 * board; no adjustable shelves where the old unit had none; with a divider, the old shelf count shared by the
 * sections (the old files ran full-width shelves through the divider, which cannot be built). */
function oldBuild(spec, m) {
  const s = clone(spec), o = m.spec || {};
  if (s.zones.length > 1) {
    const rows = frontLayout(s).rows, sup = [], boards = m.parts.filter((p) => /^ApplianceSupport/.test(p.role));
    let k = 0;
    for (const a of o.appliances || []) for (const top of [false, true]) {
      if (!(top ? a.support_top : a.support_bottom)) continue;
      const b = boards[k++], d = b && [b.L, b.W, b.T].map(Number).sort((x, y) => y - x)[1];
      sup.push({ z: (s.plinth || 0) + (a.floor_offset_mm || 0) + (top ? a.niche_height_mm || 0 : 0), d });
    }
    s.zones = s.zones.map((z, i) => {
      if (!i) return z;
      const joint = (rows[i - 1].z1 + rows[i].z0) / 2, hit = sup.find((q) => Math.abs(q.z - joint) < 45);
      return { ...z, fix: hit?.d ? { d: hit.d } : hit ? undefined : false };
    });
  }
  if (o.shelf_count === 0) s.zones = s.zones.map((z) => (z.kind === 'door' || z.kind === 'glass' ? { ...z, shelves: 0 } : z));
  if (o.divider_count > 0 && o.shelf_count > 0) s.shelves = Math.max(1, Math.round(o.shelf_count / (o.divider_count + 1)));
  return s;
}
/** Spec variants to try: some old handleless tall glass series had no channel on the glass doors (full-width
 * doors, no handle), others a vertical channel — each size keeps whichever matches its old template. */
function variants(def, m) {
  const s = specFor(def, m), out = [s];
  if (m.gola && ['tall', 'wardrobe'].includes(s.type) && s.zones.length && s.zones.every((z) => z.kind === 'glass')) out.push({ ...clone(s), handleless: { ...s.handleless, on: false }, handle: { ...s.handle, code: 'none' } });
  // handleless units with several rows: some old series had a mid channel between every row
  if (m.gola && s.zones.length > 1) out.push(...out.map((v) => ({ ...clone(v), handleless: { ...v.handleless, everyRow: true } })));
  return [...out, ...out.map((v) => oldBuild(v, m))];
}
const check = (def, spec, m) => { const r = C.buildDef({ ...def, spec }); return diff(grouped(m.parts), grouped(r.parts)); };
const verdict = (d) => (!d.qty.length && !d.size.length ? 'same' : !d.qty.length ? 'sizes differ' : 'different');

// ---- the designs: ready-made template does not match, old layout typed in does
const targets = [], sized = [];
for (const D of designs.values()) {
  const rep = [...D.members].sort((a, b) => Math.abs(a.w - 600) - Math.abs(b.w - 600) || Math.abs(a.h - 720) - Math.abs(b.h - 720))[0];
  // the series' own entries (from the last run) are not templates to compare with
  const pool = items.filter(({ it, def }) => !it.code.startsWith('CS-') && (!COMPAT[rep.type] || COMPAT[rep.type].includes(def.spec.type)));
  let bestA = null, bestB = null;
  for (const { it, def } of pool) {
    const a = { ...clone(def.spec), ...settings(rep) };
    if (rep.gola) a.handleless = { ...(a.handleless || {}), on: true }; else if (a.handleless?.on) a.handleless = { ...a.handleless, on: false };
    let dA, dB;
    try { dA = check(def, a, rep); dB = variants(def, rep).map((v) => check(def, v, rep)).sort((x, y) => x.score - y.score)[0]; } catch { continue; }
    if (!bestA || dA.score < bestA.d.score) bestA = { it, def, d: dA };
    if (!bestB || dB.score < bestB.d.score) bestB = { it, def, d: dB };
  }
  if (bestA?.d.qty.length && bestB && !bestB.d.qty.length) targets.push({ D, rep, def: bestB.def, from: bestB.it.code });
  // designs a ready-made template already matches: every other old size of them (standard versions only —
  // handleless, colour and handle-model copies are settings of the same unit)
  else if (bestA && !bestA.d.qty.length && !rep.gola) sized.push({ D, rep, def: bestA.def, from: bestA.it.code });
}

// ---- names (English, with an Albanian twin)
// named after the old unit type: [English, Albanian, code letters]
const KIND = {
  'Korpus bazë': ['Base unit', 'Element bazë', 'B'], 'Korpus muri': ['Wall unit', 'Element muri', 'W'], 'Korpus me sirtarë': ['Drawer unit', 'Element me sirtarë', 'D'],
  'Korpus ishulli': ['Island unit', 'Element ishulli', 'I'], 'Korpus i lartë': ['Tall unit', 'Kolonë', 'T'], 'Dollap garderobe': ['Wardrobe', 'Dollap rrobash', 'R'],
  'Frigorifer inkaso': ['Fridge housing', 'Kolonë frigoriferi', 'FR'], 'Korpus furre': ['Oven housing', 'Kolonë furre', 'OV'], 'Korpus mikrovale': ['Microwave housing', 'Kolonë mikrovale', 'MW'],
  'Furrë + mikrovalë': ['Oven + microwave housing', 'Kolonë furre + mikrovale', 'OM'], 'Korpus lavamani': ['Sink unit', 'Element lavamani', 'S'],
  Pantry: ['Larder unit', 'Kolonë qilari', 'L'], 'Rafte të hapura': ['Open shelf unit', 'Element me rafte të hapura', 'O'], 'Korpus banjo': ['Bathroom unit', 'Element banjoje', 'BA'],
  'Korpus TV / komodë': ['TV / sideboard unit', 'Element TV / komodë', 'TV'], 'Korpus këpucësh': ['Shoe cabinet', 'Këpucore', 'SH'], 'Korpus lavanderie': ['Laundry unit', 'Element lavanderie', 'LA'],
  'Korpus zyre': ['Office unit', 'Element zyre', 'OF'], 'Vitrinë kuzhine': ['Kitchen display unit', 'Vitrinë kuzhine', 'VK'], 'Dollap dhome gjumi': ['Bedroom wardrobe', 'Dollap dhome gjumi', 'BR'],
  'Korpus muri AVENTOS': ['Lift-up wall unit', 'Element muri ngritës', 'WL'], 'Korpus muri AVENTOS HF — dy fronte': ['Lift-up wall unit, two fronts', 'Element muri ngritës, dy fronte', 'WF'],
};
const TYPE = { base: KIND['Korpus bazë'], drawers: KIND['Korpus me sirtarë'], island: KIND['Korpus ishulli'], tall: KIND['Korpus i lartë'], wall: KIND['Korpus muri'], wardrobe: KIND['Dollap garderobe'] };
const APPN = { oven: ['oven niche', 'vend për furrë', 'O'], micro: ['microwave niche', 'vend për mikrovalë', 'M'], coffee: ['coffee machine niche', 'vend për makinë kafeje', 'C'], warmer: ['warming drawer niche', 'vend për ngrohëse', 'H'], steam: ['steam oven niche', 'vend për furrë me avull', 'S'] };
const n = (k, one, many, sqOne, sqMany) => (k === 1 ? [one, sqOne] : [`${k} ${many}`, `${k} ${sqMany}`]);
/** The rows top → bottom, neighbouring rows of the same kind merged: [{ kind, n, h, app }]. */
function runs(zones) {
  const out = [];
  for (const z of [...zones].reverse()) {
    const k = z.n || 1, last = out.at(-1);
    if (last && last.kind === z.kind && z.kind !== 'appliance') last.n += k; else out.push({ kind: z.kind, n: k, h: z.h, app: z.app });
  }
  return out;
}
const RUN = {
  drawer: (k) => n(k, '1 drawer', 'drawers', '1 sirtar', 'sirtarë'), glass: (k) => n(k, '1 glass door', 'glass doors', '1 derë xhami', 'dyer xhami'),
  door: (k) => n(k, '1 door', 'doors', '1 derë', 'dyer'), open: () => ['open shelf', 'raft i hapur'],
};
/** "2 glass doors + 2 doors": the rows from the top down. */
function layoutName(zones) {
  const parts = runs(zones).map((r) => {
    if (r.kind === 'appliance') { const a = APPN[r.app] || APPN.oven; return [`${a[0]} ${Math.round(r.h)}`, `${a[1]} ${Math.round(r.h)}`]; }
    return (RUN[r.kind] || RUN.door)(r.n);
  });
  if (!parts.length) parts.push(['open', 'e hapur']);
  return [parts.map((p) => p[0]).join(' + '), parts.map((p) => p[1]).join(' + ')];
}
const codeOf = (kind, spec, zones, hl) => {
  const L = { drawer: 'F', glass: 'G', door: 'D', open: 'O' };
  const lay = runs(zones).map((r) => (r.kind === 'appliance' ? (APPN[r.app] || APPN.oven)[2] + Math.round(r.h) : `${r.n}${L[r.kind] || 'D'}`)).join('') || 'OP';
  return `CS-${kind[2]}${hl}-${spec.w}-${spec.h}${spec.d !== defaultSpec(spec.type).d ? '-' + spec.d : ''}-${lay}`;
};
/** Only what differs from defaultSpec(type) is stored. */
function overrides(spec) {
  const base = defaultSpec(spec.type), o = {};
  for (const [k, v] of Object.entries(spec)) if (k !== 'type' && JSON.stringify(v) !== JSON.stringify(base[k])) o[k] = v;
  return o;
}

// ---- catalogue family of an old template, from its old category: [English, Albanian]
const FAMILIES = [
  [/XHAM/, 'Glass units', 'Njësi me xham'], [/AVENTOS/, 'Lift-up units', 'Njësi ngritëse'], [/KUZHINA PRO/, 'Functional kitchen', 'Kuzhinë funksionale'],
  [/KËND|Këndore/, 'Corners', 'Kënde'], [/garderoba|dhome gjumi/, 'Wardrobes', 'Dollapë rrobash'], [/banjo/, 'Bathroom', 'Banjo'], [/TV/, 'TV & sideboards', 'TV & komoda'],
  [/këpucë/, 'Shoe cabinets', 'Këpucore'], [/lavanderi/, 'Laundry', 'Lavanderi'], [/zyrë/, 'Office', 'Zyrë'], [/Frigorifer|Furrë|Mikrovalë/, 'Appliance housings', 'Strehë pajisjesh'],
  [/Sirtarë/, 'Drawer units', 'Element me sirtarë'], [/Lavaman/, 'Sink units', 'Element lavamani'], [/Ishull/, 'Islands', 'Ishuj'], [/Të hapura/, 'Open shelving', 'Rafte të hapura'],
  [/kolona|Kolona/, 'Tall units', 'Kolona'], [/muri|Muri/, 'Wall units', 'Element muri'], [/baza|Bazë/, 'Base units', 'Element bazë'],
];
const familyOf = (cat) => (FAMILIES.find(([rx]) => rx.test(cat)) || [null, 'Other', 'Të tjera']).slice(1);

// units already in the catalogue (same parts and hardware) are not repeated
const sig = (def) => { const r = C.buildDef(def); return JSON.stringify([r.parts.map((p) => [p.role, p.L, p.W, p.T, p.qty]), r.hardware.map((h) => [h.code, h.qty])]); };
const existing = new Set(items.filter(({ it }) => !it.code.startsWith('CS-')).map(({ def }) => sig(def)));

// ---- every old size
const rows = [], seen = new Map(), groups = new Map(), finals = [], tally = { same: 0, 'sizes differ': 0, different: 0 }, notes = [], clash = [];
let inCatalogue = 0;
const sortM = (D) => [...D.members].sort((a, b) => a.w - b.w || a.h - b.h || a.d - b.d);
for (const T of [...targets.map((t) => ({ ...t, sizes: false })), ...sized.map((t) => ({ ...t, sizes: true }))]) {
  for (const m of sortM(T.D)) {
    if (T.sizes && m.gola) continue;
    // a ready-made design: its template at the old size and settings, or with the old front layout typed in
    const tries = [...(T.sizes ? [(() => { const a = { ...clone(T.def.spec), ...settings(m), gaps: { ...T.def.spec.gaps, ...(settings(m).gaps || {}) } }; if (a.handleless?.on) a.handleless = { ...a.handleless, on: false }; return withFittings(a, m); })()] : []), ...variants(T.def, m)];
    const { spec, d } = tries.map((sp) => ({ spec: sp, d: check(T.def, sp, m) })).sort((a, b) => a.d.score - b.d.score)[0], v = verdict(d);
    if (T.sizes && existing.has(sig({ ...T.def, spec }))) { inCatalogue++; continue; }
    // handleless: H = channel, HV = with the vertical channel (tall units), HP = no channel, push to open
    const tag = !m.gola ? '' : !spec.handleless?.on ? 'HP' : spec.handleless.vertical && ['tall', 'wardrobe'].includes(spec.type) ? 'HV' : 'H';
    const HLN = { '': ['', ''], H: [' · handleless', ' · pa doreza'], HV: [' · handleless, vertical channel', ' · pa doreza, kanal vertikal'], HP: [' · handleless, push to open', ' · pa doreza, hapje me shtypje'] }[tag];
    const kind = KIND[m.type] || TYPE[spec.type] || [spec.type, spec.type, 'X'], code = codeOf(kind, spec, spec.zones, tag);
    // handleless colours and handle-model series give the same unit at the same size: one entry
    const same = JSON.stringify({ ...overrides(spec), handle: undefined });
    const g = groups.get(code) || groups.set(code, []).get(code);
    if (g.some((x) => x.same === same)) continue;
    const [ten, tsq] = kind, [len, lsq] = layoutName(spec.zones), fam = familyOf(m.cat);
    const dims = `${spec.w}×${spec.h}${spec.d !== defaultSpec(spec.type).d ? '×' + spec.d : ''}`;
    g.push({ same, spec, m, d, v, en: `${ten} ${dims} · ${len}`, sq: `${tsq} ${dims} · ${lsq}`, HLN, fam });
  }
}
// different units that would share a code (same type, size and layout): each says what is different
const shelvesN = (n) => (n ? [n === 1 ? '1 shelf' : `${n} shelves`, n === 1 ? '1 raft' : `${n} rafte`, `S${n}`] : ['no shelves', 'pa rafte', 'S0']);
const DESCRIBE = {
  shelves: (s) => shelvesN(s.shelves ?? 0),
  plinth: (s) => (s.plinth > 0 ? [`legs ${s.plinth}`, `këmbë ${s.plinth}`, `P${s.plinth}`] : ['no legs', 'pa këmbë', 'P0']),
  mechanisms: (s) => ((s.mechanisms || []).some((x) => /DISP|CARGO|PULL/i.test(x.code)) ? ['larder pull-out', 'qilar tërheqës', 'X'] : (s.mechanisms || []).length ? ['with fittings', 'me mekanizma', 'X'] : ['', '', '']),
  dividers: (s) => (s.dividers ? [`${s.dividers} divider${s.dividers > 1 ? 's' : ''}`, `${s.dividers} ndarëse`, `V${s.dividers}`] : ['no divider', 'pa ndarëse', 'V0']),
  t: (s) => [`${s.t} mm board`, `pllakë ${s.t} mm`, `T${s.t}`], ft: (s) => [`${s.ft} mm fronts`, `fronte ${s.ft} mm`, `F${s.ft}`],
  topMode: (s) => (s.topMode === 'rails' ? ['top rails', 'traversa sipër', 'TR'] : ['full top', 'tavan i plotë', 'TF']),
  bottomMode: (s) => (s.bottomMode === 'under' ? ['bottom under the sides', 'fundi poshtë anëve', 'BU'] : ['bottom between the sides', 'fundi ndërmjet anëve', 'BB']),
};
const stamp = (x, k) => (DESCRIBE[k] ? DESCRIBE[k](x.spec) : null);
for (const [code, g] of groups) {
  if (g.length === 1) { const x = g[0]; finals.push({ ...x, code, en: x.en + x.HLN[0], sq: x.sq + x.HLN[1] }); continue; }
  const ov = g.map((x) => ({ ...overrides(x.spec), handle: undefined }));
  const keys = [...new Set(ov.flatMap((o) => Object.keys(o)))].filter((k) => new Set(ov.map((o) => JSON.stringify(o[k] ?? defaultSpec(g[0].spec.type)[k]))).size > 1);
  const known = keys.filter((k) => DESCRIBE[k]);
  g.forEach((x, i) => {
    const parts = known.map((k) => stamp(x, k)).filter((p) => p && p[0]);
    // nothing describable left (row heights, gaps …): number the variants
    const sameDesc = g.filter((y) => known.map((k) => JSON.stringify(stamp(y, k))).join() === known.map((k) => JSON.stringify(stamp(x, k))).join());
    const letter = sameDesc.length > 1 ? String.fromCharCode(65 + sameDesc.indexOf(x)) : '';
    if (letter) parts.push([`variant ${letter}`, `varianti ${letter}`, letter]);
    finals.push({ ...x, code: `${code}-${parts.map((p) => p[2]).join('') || letter}`, en: `${x.en} · ${parts.map((p) => p[0]).join(', ')}${x.HLN[0]}`, sq: `${x.sq} · ${parts.map((p) => p[1]).join(', ')}${x.HLN[1]}` });
  });
}
for (const x of finals) {
  if (seen.has(x.code)) { clash.push(`${x.code}: ${seen.get(x.code)} / ${x.m.code}`); continue; }
  seen.set(x.code, x.m.code);
  tally[x.v]++;
  if (x.v !== 'same') notes.push(`${x.code} (${x.m.code}): ${[...x.d.qty, ...x.d.size].join('; ')}`);
  rows.push([x.code, x.en, x.sq, x.spec.type, overrides(x.spec), x.fam[0], x.fam[1]]);
}
// families in the old catalogue's order (base, wall, tall … corners), sizes ascending inside each
const famIdx = (f) => { const i = FAMILIES.findIndex((x) => x[1] === f); return i < 0 ? 99 : ['Base units', 'Drawer units', 'Sink units', 'Islands', 'Wall units', 'Glass units', 'Lift-up units', 'Tall units', 'Appliance housings', 'Functional kitchen', 'Open shelving', 'Wardrobes', 'Bathroom', 'TV & sideboards', 'Shoe cabinets', 'Laundry', 'Office', 'Corners'].indexOf(f); };
rows.sort((a, b) => famIdx(a[5]) - famIdx(b[5]));
if (clash.length) { console.log(`CODE CLASHES ${clash.length} (nothing written):`); console.log(clash.slice(0, 30).join(String.fromCharCode(10))); process.exit(1); }
const head = `// Classic series: cabinet designs of the old suite that the PROFIN catalogue had no ready-made entry for,
// one entry per old size, each checked part by part against its old template
// (aj-archive/tools/catalogue-compare/classic.mjs writes this file; do not edit it by hand).
// [code, English name, Albanian name, cabinet type, overrides of defaultSpec(type), family, family in Albanian]
`;
fs.writeFileSync(OUTFILE, '[\n' + rows.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n'); // JSON: fetched lazily, not parsed as a module at start-up
console.log(`designs ${targets.length}: ${targets.map((t) => `${t.rep.code}→${t.from}`).join(', ')}`);
console.log(`sized designs ${sized.length} · skipped as already in the catalogue ${inCatalogue}`);
console.log(`entries ${rows.length} · same parts ${tally.same} · sizes differ ${tally['sizes differ']} · different ${tally.different}`);
const why = {};
for (const t of notes) for (const g of new Set(t.split(': ').slice(1).join(': ').split('; ').map((x) => x.split(':')[0]))) why[g] = (why[g] || 0) + 1;
console.log('entries with size differences, by part group:', JSON.stringify(why));
fs.writeFileSync(new URL('./classic-notes.txt', import.meta.url), notes.join(String.fromCharCode(10)) + String.fromCharCode(10)); // every entry that is not identical, with its differences
