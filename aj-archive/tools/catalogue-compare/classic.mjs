// Classic series generator: old designs that PROFIN builds with the same parts once the old front layout is
// typed in, but that have no ready-made catalogue entry. Every old size of each such design becomes one entry,
// checked part by part against its old template, and written to profin-studio/js/data/classic-series.js.
// Handleless colour variants collapse into one entry per size (the channel finish is a setting).
import { C, fs, grouped, diff, designs, items, COMPAT, settings, oldZones } from './lib.mjs';

const { defaultSpec, DEFAULT_PROFILE } = await import('file:///C:/Users/Acer/Desktop/claude/profin-studio/js/core/cabinet.js');
const OUTFILE = 'C:/Users/Acer/Desktop/claude/profin-studio/js/data/classic-series.js';
const clone = (o) => JSON.parse(JSON.stringify(o));

/** PROFIN spec for one old template, starting from a PROFIN template definition. */
function specFor(def, m) {
  const set = settings(m), spec = { ...clone(def.spec), ...set, gaps: { ...def.spec.gaps, ...(set.gaps || {}) }, zones: oldZones(m.spec) };
  // glass doors: the frame width the old template cut (board frames, stile width)
  const stile = m.parts.find((p) => p.role === 'GlassFrameStile');
  const fw = stile && [stile.L, stile.W, stile.T].map(Number).sort((x, y) => y - x)[1]; // stile: length × width × thickness, in any order
  if (fw) spec.zones = spec.zones.map((z) => (z.kind === 'glass' ? { ...z, glassW: fw } : z));
  if (m.gola) spec.handleless = { ...(spec.handleless || {}), on: true, profile: DEFAULT_PROFILE, ...(['tall', 'wardrobe'].includes(spec.type) ? { vertical: true } : {}) };
  else if (spec.handleless?.on) spec.handleless = { ...spec.handleless, on: false };
  return spec;
}
/** Spec variants to try: some old handleless tall glass series had no channel on the glass doors (full-width
 * doors, no handle), others a vertical channel — each size keeps whichever matches its old template. */
function variants(def, m) {
  const s = specFor(def, m), out = [s];
  if (m.gola && ['tall', 'wardrobe'].includes(s.type) && s.zones.length && s.zones.every((z) => z.kind === 'glass')) out.push({ ...clone(s), handleless: { ...s.handleless, on: false }, handle: { ...s.handle, code: 'none' } });
  return out;
}
const check = (def, spec, m) => { const r = C.buildDef({ ...def, spec }); return diff(grouped(m.parts), grouped(r.parts)); };
const verdict = (d) => (!d.qty.length && !d.size.length ? 'same' : !d.qty.length ? 'sizes differ' : 'different');

// ---- the designs: ready-made template does not match, old layout typed in does
const targets = [];
for (const D of designs.values()) {
  const rep = [...D.members].sort((a, b) => Math.abs(a.w - 600) - Math.abs(b.w - 600) || Math.abs(a.h - 720) - Math.abs(b.h - 720))[0];
  const pool = items.filter(({ def }) => !COMPAT[rep.type] || COMPAT[rep.type].includes(def.spec.type));
  let bestA = null, bestB = null;
  for (const { it, def } of pool) {
    const a = { ...clone(def.spec), ...settings(rep) };
    if (rep.gola) a.handleless = { ...(a.handleless || {}), on: true }; else if (a.handleless?.on) a.handleless = { ...a.handleless, on: false };
    let dA, dB;
    try { dA = check(def, a, rep); dB = check(def, specFor(def, rep), rep); } catch { continue; }
    if (!bestA || dA.score < bestA.d.score) bestA = { it, def, d: dA };
    if (!bestB || dB.score < bestB.d.score) bestB = { it, def, d: dB };
  }
  if (bestA?.d.qty.length && bestB && !bestB.d.qty.length) targets.push({ D, rep, def: bestB.def, from: bestB.it.code });
}

// ---- names (English, with an Albanian twin)
const TYPE = { base: ['Base unit', 'Element bazë'], drawers: ['Drawer unit', 'Element me sirtarë'], island: ['Island unit', 'Element ishulli'], tall: ['Tall unit', 'Kolonë'], wall: ['Wall unit', 'Element muri'], wardrobe: ['Wardrobe', 'Dollap'] };
const n = (k, one, many, sqOne, sqMany) => (k === 1 ? [one, sqOne] : [`${k} ${many}`, `${k} ${sqMany}`]);
function layoutName(zones) {
  const c = { drawer: 0, door: 0, glass: 0, open: 0 };
  for (const z of zones) c[z.kind] = (c[z.kind] || 0) + (z.kind === 'drawer' ? 1 : z.n || 1);
  const parts = [];
  if (c.drawer) parts.push(n(c.drawer, '1 drawer', 'drawers', '1 sirtar', 'sirtarë'));
  if (c.glass) parts.push(n(c.glass, '1 glass door', 'glass doors', '1 derë xhami', 'dyer xhami'));
  if (c.door) parts.push(n(c.door, '1 door', 'doors', '1 derë', 'dyer'));
  if (!parts.length) parts.push(['open', 'e hapur']);
  return [parts.map((p) => p[0]).join(' + '), parts.map((p) => p[1]).join(' + ')];
}
const SHORT = { base: 'B', drawers: 'D', island: 'I', tall: 'T', wall: 'W', wardrobe: 'R' };
const codeOf = (spec, zones, hl) => {
  const c = { drawer: 0, door: 0, glass: 0 };
  for (const z of zones) c[z.kind] = (c[z.kind] || 0) + (z.kind === 'drawer' ? 1 : z.n || 1);
  const lay = `${c.drawer ? c.drawer + 'F' : ''}${c.glass ? c.glass + 'G' : ''}${c.door ? c.door + 'D' : ''}` || 'OP';
  return `CS-${SHORT[spec.type] || 'X'}${hl ? 'H' : ''}-${spec.w}-${spec.h}${spec.d !== defaultSpec(spec.type).d ? '-' + spec.d : ''}-${lay}`;
};
/** Only what differs from defaultSpec(type) is stored. */
function overrides(spec) {
  const base = defaultSpec(spec.type), o = {};
  for (const [k, v] of Object.entries(spec)) if (k !== 'type' && JSON.stringify(v) !== JSON.stringify(base[k])) o[k] = v;
  return o;
}

// ---- every old size
const rows = [], seen = new Set(), tally = { same: 0, 'sizes differ': 0, different: 0 }, notes = [];
for (const T of targets) {
  for (const m of [...T.D.members].sort((a, b) => a.w - b.w || a.h - b.h || a.d - b.d)) {
    const { spec, d } = variants(T.def, m).map((sp) => ({ spec: sp, d: check(T.def, sp, m) })).sort((a, b) => a.d.score - b.d.score)[0], v = verdict(d);
    const code = codeOf(spec, spec.zones, m.gola);
    if (seen.has(code)) continue; // handleless colours: one entry per size
    seen.add(code);
    tally[v]++;
    if (v !== 'same') notes.push(`${code} (${m.code}): ${[...d.qty, ...d.size].join('; ')}`);
    const [ten, tsq] = TYPE[spec.type] || [spec.type, spec.type], [len, lsq] = layoutName(spec.zones);
    const dims = `${spec.w}×${spec.h}${spec.d !== defaultSpec(spec.type).d ? '×' + spec.d : ''}`;
    rows.push([code, `${ten} ${dims} · ${len}${m.gola ? ' · handleless' : ''}`, `${tsq} ${dims} · ${lsq}${m.gola ? ' · pa doreza' : ''}`, spec.type, overrides(spec)]);
  }
}
const head = `// Classic series: cabinet designs of the old suite that the PROFIN catalogue had no ready-made entry for,
// one entry per old size, each checked part by part against its old template
// (aj-archive/tools/catalogue-compare/classic.mjs writes this file; do not edit it by hand).
// [code, English name, Albanian name, cabinet type, overrides of defaultSpec(type)]
`;
fs.writeFileSync(OUTFILE, `${head}export const CLASSIC = [\n${rows.map((r) => '  ' + JSON.stringify(r)).join(',\n')},\n];\n`);
console.log(`designs ${targets.length}: ${targets.map((t) => `${t.rep.code}→${t.from}`).join(', ')}`);
console.log(`entries ${rows.length} · same parts ${tally.same} · sizes differ ${tally['sizes differ']} · different ${tally.different}`);
const why = {};
for (const t of notes) for (const g of new Set(t.split(': ').slice(1).join(': ').split('; ').map((x) => x.split(':')[0]))) why[g] = (why[g] || 0) + 1;
console.log('entries with size differences, by part group:', JSON.stringify(why));
if (process.env.SHOW) console.log(notes.filter((t) => t.includes(process.env.SHOW)).join(String.fromCharCode(10)));
