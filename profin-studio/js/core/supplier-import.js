// Supplier catalogues (roadmap item 15), the pure part (Node-testable): price lists, decor lists (Egger, Kronospan …)
// and hardware catalogues (Blum, Hettich …) read from CSV / TSV / XLSX rows. Columns are mapped to fields once —
// guessed from the header in English, German and Albanian — and the mapping is remembered per header signature.
// Rows become hardware prices by code, decor materials with a price per m², and diffs between two versions.

export const KINDS = {
  hardware: { label: 'Hardware catalogue', fields: [['code', 'Article code', true], ['name', 'Description'], ['price', 'Price', true], ['unit', 'Unit'], ['category', 'Category'], ['profin', 'PROFIN code'], ['model', '3D model (glTF URL)']] },
  decors: { label: 'Decor list', fields: [['code', 'Decor code', true], ['name', 'Decor name', true], ['price', 'Price per m²'], ['thickness', 'Thickness (mm)'], ['color', 'Colour (hex)'], ['group', 'Use (fronts, carcass, worktops)'], ['finish', 'Finish / structure']] },
  prices: { label: 'Price list', fields: [['code', 'Code', true], ['name', 'Description'], ['price', 'Price', true]] },
};
const ALIASES = {
  code: ['code', 'article', 'article code', 'article no', 'artikel', 'artikelnummer', 'artnr', 'art nr', 'item', 'item no', 'sku', 'kodi', 'kod', 'ref', 'reference', 'product code', 'decor', 'dekor', 'decor code', 'dekornummer', 'decor no'],
  name: ['name', 'description', 'bezeichnung', 'beschreibung', 'pershkrimi', 'emertimi', 'designation', 'decor name', 'dekorname', 'product', 'title'],
  price: ['price', 'preis', 'cmimi', 'unit price', 'list price', 'listenpreis', 'net', 'netto', 'net price', 'eur', 'price eur', 'price m2', 'preis m2', 'eur m2', 'cmimi m2'],
  unit: ['unit', 'einheit', 'njesia', 'uom', 'me'],
  category: ['category', 'kategorie', 'kategoria', 'group', 'gruppe', 'type', 'typ', 'family'],
  profin: ['profin', 'profin code', 'our code', 'internal code', 'kodi profin'],
  model: ['model', '3d', '3d model', 'gltf', 'glb', 'cad'],
  thickness: ['thickness', 'starke', 'staerke', 'dicke', 'trashesia', 'thk', 'mm'],
  color: ['color', 'colour', 'farbe', 'ngjyra', 'hex', 'rgb'],
  group: ['use', 'usage', 'verwendung', 'application', 'perdorimi'],
  finish: ['finish', 'structure', 'struktur', 'oberflache', 'surface', 'texture'],
};
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[€²]/g, (c) => (c === '€' ? 'eur' : '2')).replace(/[^a-z0-9]+/g, ' ').trim();

/** Rows of cells from CSV / TSV / semicolon text (quotes respected). */
export function parseDelimited(text) {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const sample = lines.slice(0, 5).join('\n');
  const d = ['\t', ';', ',', '|'].map((c) => [c, (sample.match(new RegExp(c === '|' ? '\\|' : c, 'g')) || []).length]).sort((a, b) => b[1] - a[1])[0][0];
  return lines.map((l) => {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (q) { if (c === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true; else if (c === d) { out.push(cur.trim()); cur = ''; } else cur += c;
    }
    out.push(cur.trim());
    return out;
  });
}
/** A price or size as written: "1.234,56", "1,234.56", "12,50", "€ 7.90" → number (NaN when it isn't one). */
export function parseNumber(v) {
  let s = String(v ?? '').replace(/[^\d,.\-]/g, '');
  if (!s) return NaN;
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (lc > ld) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : NaN;
}
/** Which row is the header: the first one with mostly text cells among the first 10. */
export function headerRow(rows) {
  for (let i = 0; i < Math.min(10, rows.length); i++) { const r = rows[i].filter((c) => c !== ''); if (r.length >= 2 && r.filter((c) => Number.isNaN(parseNumber(c)) || /[a-z]{3}/i.test(c)).length >= Math.ceil(r.length * 0.6)) return i; }
  return 0;
}
/** The header's fingerprint, to remember a mapping for files with the same columns. */
export const signature = (header) => header.map(norm).join('|');
/** Guess field → column index from the header. */
export function guessMapping(header, kind) {
  const map = {}, used = new Set(), H = header.map(norm);
  for (const [f] of KINDS[kind].fields) {
    const al = ALIASES[f] || [f];
    let at = H.findIndex((h, i) => !used.has(i) && al.includes(h));
    if (at < 0) at = H.findIndex((h, i) => !used.has(i) && al.some((a) => a.length > 2 && (h.startsWith(`${a} `) || h.endsWith(` ${a}`) || h.includes(` ${a} `))));
    if (at >= 0) { map[f] = at; used.add(at); }
  }
  return map;
}
/** Mapped rows → items, with the problems found (a required field empty, a price that isn't a number). */
export function itemsFrom(rows, map, kind, { header = headerRow(rows) } = {}) {
  const items = [], problems = [], req = KINDS[kind].fields.filter((f) => f[2]).map((f) => f[0]);
  for (const f of req) if (map[f] == null) problems.push(`No column chosen for "${KINDS[kind].fields.find((x) => x[0] === f)[1]}"`);
  if (problems.length) return { items, problems };
  rows.slice(header + 1).forEach((r, k) => {
    if (!r.some((c) => c !== '')) return;
    const it = {};
    for (const [f] of KINDS[kind].fields) if (map[f] != null) it[f] = String(r[map[f]] ?? '').trim();
    if (it.price != null) { const p = parseNumber(it.price); if (it.price !== '' && Number.isNaN(p)) { problems.push(`Row ${header + k + 2}: price "${it.price}" is not a number`); return; } it.price = Number.isNaN(p) ? null : p; }
    if (it.thickness != null) it.thickness = parseNumber(it.thickness) || null;
    if (req.some((f) => it[f] == null || it[f] === '')) { problems.push(`Row ${header + k + 2}: ${req.filter((f) => it[f] == null || it[f] === '').join(', ')} missing`); return; }
    items.push(it);
  });
  return { items, problems };
}

/** Hardware / price items onto a price book's codes: a row's PROFIN code (or its own code, when PROFIN knows it). */
export function applyPrices(book, items, knownCodes) {
  const codes = { ...(book.codes || {}) }, known = new Set(knownCodes), matched = [], unknown = [];
  for (const it of items) {
    if (it.price == null) continue;
    const c = it.profin && known.has(it.profin) ? it.profin : known.has(it.code) ? it.code : null;
    if (c) { codes[c] = it.price; matched.push(c); } else unknown.push(it.code);
  }
  return { book: { ...book, codes }, matched: [...new Set(matched)], unknown };
}
const GROUPS = { fronts: 'Fronts', front: 'Fronts', carcass: 'Carcass', korpus: 'Carcass', worktop: 'Worktops', worktops: 'Worktops', countertop: 'Worktops', arbeitsplatte: 'Worktops' };
const hexOk = (c) => (/^#?[0-9a-f]{6}$/i.test(c || '') ? (c.startsWith('#') ? c : `#${c}`) : null);
/** Decor items → project materials (code U-<supplier>-<decor>) and their prices per m². */
export function decorMaterials(items, supplier) {
  const sup = norm(supplier).replace(/ /g, '').slice(0, 12).toUpperCase() || 'SUP';
  const mats = [], prices = {};
  for (const it of items) {
    const code = `U-${sup}-${String(it.code).replace(/[^A-Za-z0-9]+/g, '').slice(0, 20)}`;
    const group = GROUPS[norm(it.group).split(' ')[0]] || 'Fronts';
    const wood = /oak|eiche|walnut|nuss|ash|esche|wood|holz|lisi|arre|ahorn|maple|pine|kiefer/i.test(`${it.name} ${it.finish || ''}`);
    mats.push({ code, group, name: `${supplier} ${it.code} ${it.name}`.trim(), decor: it.code, supplierName: supplier, color: hexOk(it.color) || (wood ? '#a57f57' : '#cfcac2'), t: it.thickness || (group === 'Worktops' ? 38 : 18), roughness: /gloss|hochglanz|lucid/i.test(it.finish || it.name) ? 0.1 : 0.55, grain: wood, sheetL: 2800, sheetW: 2070, supplier: sup });
    if (it.price != null) prices[code] = it.price;
  }
  return { mats, prices };
}
/** What changed between two versions of a catalogue: { added, removed, changed: [{ code, name, from, to, pct }] }. */
export function diffItems(before, after) {
  const A = new Map(before.map((x) => [x.code, x])), B = new Map(after.map((x) => [x.code, x]));
  const added = after.filter((x) => !A.has(x.code)), removed = before.filter((x) => !B.has(x.code)), changed = [];
  for (const [c, b] of B) { const a = A.get(c); if (a && a.price != null && b.price != null && Math.abs(a.price - b.price) > 1e-9) changed.push({ code: c, name: b.name || a.name || '', from: a.price, to: b.price, pct: a.price ? ((b.price - a.price) / a.price) * 100 : null }); }
  return { added, removed, changed };
}
/** A PROFIN catalogue file: { format: 'profin-catalogue', supplier, kind, version, url?, items: [...] }. */
export function readCatalogue(json) {
  const c = typeof json === 'string' ? JSON.parse(json) : json;
  if (c?.format !== 'profin-catalogue' || !KINDS[c.kind] || !Array.isArray(c.items)) throw new Error('Not a PROFIN catalogue (format, kind and items are needed).');
  const items = c.items.map((x) => ({ ...x, price: x.price == null ? null : parseNumber(x.price) })).filter((x) => x.code);
  return { supplier: String(c.supplier || 'Supplier'), kind: c.kind, version: String(c.version || ''), url: c.url || null, items };
}
