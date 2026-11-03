// Offer import feed: offer lines from outside the model — pasted text, CSV / TSV files or a JSON
// feed ({ items:[{ name, path, code, qty, price, size:[x,y,z] | bbox:{w,h,d} }] }).
//   • Columns are mapped to fields (guessed from the header in English / Albanian / German).
//   • Axis mapping: which file axis is width / depth / height (e.g. a SketchUp export has W = Y,
//     D = X) and the unit of the sizes (mm, cm, m, inch).
//   • Every row is matched against the PROFIN catalogue with a confidence score (exact code, sizes,
//     name words; a bare code substring scores low). High scores are pre-confirmed, the rest wait
//     for a manual confirm; the match can be changed per row.
//   • Confirmed rows become offer extra lines (price from the file, else estimated from the Quote
//     rates of the matched unit) — or the matched units are placed in the model instead.
// The parsing / matching part is pure (Node-testable).

import { register } from '../core/registry.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v) => { const n = parseFloat(String(v ?? '').trim().replace(/\s/g, '').replace(/,(?=\d{1,2}$)/, '.').replace(/,/g, '')); return isFinite(n) ? n : NaN; };
const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

// ---------------------------------------------------------------- parsing
/** Split text into rows of cells; the delimiter (tab ; , |) is detected from the first lines. */
export function parseTable(text) {
  const src = String(text || '').replace(/^﻿/, '');
  const lines = src.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { rows: [], delim: ',' };
  const cand = ['\t', ';', ',', '|'], sample = lines.slice(0, 8);
  const score = (d) => { const c = sample.map((l) => splitLine(l, d).length); return c[0] > 1 && c.every((n) => n === c[0]) ? c[0] * 10 : Math.min(...c); };
  const delim = cand.reduce((b, d) => (score(d) > score(b) ? d : b), cand[0]);
  return { rows: lines.map((l) => splitLine(l, delim).map((c) => c.trim())), delim };
}
function splitLine(line, d) {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === d) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}
/** Rows from a JSON feed (array or { items }). Keys become columns. */
export function parseJSONFeed(text) {
  const j = JSON.parse(text);
  const arr = Array.isArray(j) ? j : j.items || j.lines || j.parts || j.components || [];
  const flat = arr.map((o) => {
    const r = { ...o };
    const sz = o.size || o.dims || o.dimensions;
    if (Array.isArray(sz)) [r.x, r.y, r.z] = sz;
    const bb = o.bbox || o.bounds;
    if (bb) { if (bb.w != null) Object.assign(r, { x: bb.w, y: bb.d, z: bb.h }); else if (bb.min && bb.max) [r.x, r.y, r.z] = [0, 1, 2].map((k) => bb.max[k] - bb.min[k]); }
    if (!r.name && r.path) r.name = String(r.path).split(/[\\/]/).pop().replace(/\.[a-z0-9]+$/i, '');
    for (const k of ['size', 'dims', 'dimensions', 'bbox', 'bounds']) delete r[k];
    return r;
  });
  const keys = [...new Set(flat.flatMap((o) => Object.keys(o).filter((k) => typeof o[k] !== 'object')))];
  return { rows: [keys, ...flat.map((o) => keys.map((k) => (o[k] == null ? '' : String(o[k]))))], delim: 'json' };
}

export const FIELDS = [['name', 'Description'], ['code', 'Code'], ['qty', 'Quantity'], ['unit', 'Unit'], ['price', 'Price'], ['cost', 'Cost'], ['a1', 'Size 1'], ['a2', 'Size 2'], ['a3', 'Size 3']];
const SYN = {
  name: /^(name|description|desc|item|title|product|pershkrimi|përshkrimi|emri|pozicioni|bezeichnung|artikel|benennung|component|definition)$/i,
  code: /^(code|sku|ref|reference|article|art\.?\s*nr\.?|kodi|kod|artikelnummer|nr|model)$/i,
  qty: /^(qty|quantity|count|pcs|sasia|sasi|copë|cope|menge|anzahl|stk)$/i,
  unit: /^(unit|uom|njesia|njësia|einheit)$/i,
  price: /^(price|unit price|rate|amount|cmimi|çmimi|preis|einzelpreis|vk)$/i,
  cost: /^(cost|purchase|kosto|einkauf|ek)$/i,
  a1: /^(width|w|x|gjeresia|gjerësia|breite|b|length x|lenx)$/i,
  a2: /^(depth|d|y|thellesia|thellësia|tiefe|t)$/i,
  a3: /^(height|h|z|lartesia|lartësia|höhe|hoehe)$/i,
};
/** Does the first row look like a header (mostly non-numeric cells)? */
export const hasHeader = (rows) => rows.length > 1 && rows[0].filter((c) => c && isNaN(num(c))).length >= Math.max(1, Math.ceil(rows[0].length / 2));
/** Guess column → field from the header (or from the data when there is none). */
export function guessMapping(rows) {
  const head = hasHeader(rows) ? rows[0] : null, map = {};
  if (head) head.forEach((h, i) => { for (const [f, re] of Object.entries(SYN)) if (map[f] == null && re.test(String(h).trim())) { map[f] = i; break; } });
  if (map.name == null) {
    const body = rows.slice(head ? 1 : 0, 12), n = rows[0]?.length || 0;
    const text = [...Array(n).keys()].filter((i) => body.some((r) => r[i] && isNaN(num(r[i]))));
    map.name = text.find((i) => !Object.values(map).includes(i)) ?? 0;
  }
  return map;
}

// axis presets: which mapped size column is the width / depth / height
export const AXES = {
  whd: { label: 'Size 1 = width, 2 = depth, 3 = height', w: 'a1', d: 'a2', h: 'a3' },
  whd2: { label: 'Size 1 = width, 2 = height, 3 = depth', w: 'a1', d: 'a3', h: 'a2' },
  su: { label: 'SketchUp export: X = depth, Y = width, Z = height', w: 'a2', d: 'a1', h: 'a3' },
  hwd: { label: 'Size 1 = height, 2 = width, 3 = depth', w: 'a2', d: 'a3', h: 'a1' },
};
export const SIZE_UNITS = { mm: 1, cm: 10, m: 1000, in: 25.4 };

/** Feed rows → { name, code, qty, unit, price, cost, w, d, h } (sizes in mm). */
export function rowsFrom(table, map, { axis = 'whd', unit = 'mm', header = hasHeader(table) } = {}) {
  const A = AXES[axis] || AXES.whd, k = SIZE_UNITS[unit] || 1;
  const cell = (r, f) => (map[f] == null || map[f] === '' ? '' : r[Number(map[f])] ?? '');
  const sz = (r, f) => { const v = num(cell(r, f)); return isFinite(v) && v > 0 ? Math.round(v * k * 10) / 10 : null; };
  return table.slice(header ? 1 : 0).map((r) => {
    const q = num(cell(r, 'qty')), p = num(cell(r, 'price')), c = num(cell(r, 'cost'));
    return { name: String(cell(r, 'name')).trim(), code: String(cell(r, 'code')).trim(), qty: isFinite(q) && q > 0 ? q : 1, unit: String(cell(r, 'unit')).trim() || 'pcs', price: isFinite(p) ? p : null, cost: isFinite(c) ? c : null, w: sz(r, A.w), d: sz(r, A.d), h: sz(r, A.h) };
  }).filter((r) => r.name || r.code);
}

// ---------------------------------------------------------------- catalogue match
const WORDS = { bazë: 'base', baze: 'base', poshtë: 'base', muri: 'wall', murit: 'wall', sirtar: 'drawers', sirtarë: 'drawers', sirtare: 'drawers', drawer: 'drawers', kolonë: 'tall', kolone: 'tall', tall: 'tall', larder: 'tall', pantry: 'tall', derë: 'door', dere: 'door', dyer: 'door', doors: 'door', lavaman: 'sink', këndor: 'corner', kendor: 'corner', ishull: 'island', garderobë: 'wardrobe', garderobe: 'wardrobe', furrë: 'oven', furre: 'oven', unterschrank: 'base', hängeschrank: 'wall', hochschrank: 'tall', schublade: 'drawers', spüle: 'sink', tür: 'door' };
const tokens = (s) => new Set(String(s || '').toLowerCase().replace(/[×x*]/g, ' ').split(/[^a-z0-9ëçäöü]+/).filter((t) => t.length > 1 || /\d/.test(t)).map((t) => WORDS[t] || t));
const normCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function jaccard(a, b) { if (!a.size || !b.size) return 0; let n = 0; for (const t of a) if (b.has(t)) n++; return n / (a.size + b.size - n); }
/**
 * Score one feed row against catalogue items [{ code, name, w, h, d, category }].
 * Returns the best candidates [{ item, score, why }] (score 0…1, best first).
 */
export function matchRow(row, catalog, top = 3) {
  const rc = normCode(row.code), rt = tokens(`${row.name} ${row.code}`), hasDims = row.w || row.h || row.d;
  const out = [];
  for (const it of catalog) {
    const ic = normCode(it.code);
    let score = 0, why = '';
    if (rc && ic === rc) { score = row.code.toUpperCase() === it.code.toUpperCase() ? 1 : 0.95; why = 'code'; }
    else {
      const ds = hasDims ? Math.exp(-(['w', 'h', 'd'].reduce((a, k) => a + (row[k] ? Math.abs(row[k] - it[k]) : 120), 0)) / 160) : 0;
      const ns = jaccard(rt, tokens(`${it.name} ${it.category}`));
      score = hasDims ? 0.6 * ds + 0.4 * ns : 0.75 * ns;
      why = hasDims ? `sizes ${Math.round(ds * 100)} % · words ${Math.round(ns * 100)} %` : `words ${Math.round(ns * 100)} %`;
      // the old rule (code contained in the other code) is weak evidence on its own
      if (rc.length >= 3 && ic.length >= 3 && (ic.includes(rc) || rc.includes(ic))) { score = Math.max(score, Math.min(0.55, score + 0.15)); why += ' · code part'; }
    }
    if (score > 0.05) out.push({ item: it, score: Math.round(score * 1000) / 1000, why });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, top);
}
export const confidence = (s) => (s >= 0.85 ? 'high' : s >= 0.6 ? 'medium' : 'low');

// ---------------------------------------------------------------- dialog
let CAT = null, REP = null;
const loadDeps = async () => { CAT ||= await import('../core/catalog.js'); REP ||= await import('../ui/reports.js'); };
/** Estimated price of a catalogue unit from the Quote rates (materials + labour, without VAT). */
function estimate(item, rates) {
  const def = CAT.fromCatalog(item), id = 'X';
  const fake = { instances: new Map([['I', { id: 'I', defId: id, pos: [0, 0, 0], rot: 0 }]]), definitions: new Map([[id, { ...def, id }]]), room: {} };
  const Q = REP.quote(fake, rates);
  return round2(Q.materials + Q.labour);
}

async function importDialog(app) {
  await loadDeps();
  const st = { text: '', table: null, map: {}, axis: 'whd', unit: 'mm', header: true, rows: [], picks: [], mode: 'lines' };
  const catalog = CAT.CATALOG.map((c) => ({ code: c.code, name: c.name, w: c.w, h: c.h, d: c.d, category: c.category, ref: c }));
  const parse = () => {
    const t = st.text.trim();
    st.table = !t ? null : /^[[{]/.test(t) ? (() => { try { return parseJSONFeed(t); } catch (e) { app.toast(`JSON: ${e.message}`); return null; } })() : parseTable(t);
    if (st.table) { st.header = st.table.delim === 'json' || hasHeader(st.table.rows); st.map = guessMapping(st.table.rows); if (st.table.delim === 'json') st.header = true; }
    match();
  };
  const match = () => {
    st.rows = st.table ? rowsFrom(st.table.rows, st.map, { axis: st.axis, unit: st.unit, header: st.header }) : [];
    st.picks = st.rows.map((r) => {
      const cands = matchRow(r, catalog);
      const best = cands[0];
      return { cands, sel: best && best.score >= 0.6 ? 0 : -1, ok: !!best && best.score >= 0.85 };
    });
  };
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`;
  const cols = () => (st.table?.rows[0] || []).map((h, i) => [i, st.header ? `${i + 1}: ${h}` : `Column ${i + 1}`]);
  const colour = { high: '#0c9163', medium: '#b7791f', low: '#c62828' };
  const html = () => {
    let h = `<div class="fields one"><label class="f"><span>Paste lines (CSV / TSV / JSON feed) or choose a file</span><textarea data-oi-text rows="5" style="width:100%;font:12px var(--mono)" placeholder="Description;Code;Qty;Width;Depth;Height;Price">${esc(st.text)}</textarea></label></div>
      <div class="btn-row"><button class="btn" data-oi-file>Choose file…</button><button class="btn" data-oi-parse>Read lines</button></div>`;
    if (!st.table) return h + '<p class="hint">Rows need at least a description or a code. Sizes and prices are optional; matched units get a price from the Quote rates.</p>';
    h += `<div class="wiz-section">Columns</div><div class="fields">${FIELDS.map(([f, l]) => `<label class="f"><span>${l}</span><select data-oi-map="${f}">${opt('', '—', st.map[f] ?? '')}${cols().map(([i, n]) => opt(i, n, st.map[f] ?? '')).join('')}</select></label>`).join('')}
      <label class="f"><span>Axes</span><select data-oi-axis>${Object.entries(AXES).map(([k, a]) => opt(k, a.label, st.axis)).join('')}</select></label>
      <label class="f"><span>Size unit</span><select data-oi-unit>${Object.keys(SIZE_UNITS).map((k) => opt(k, k, st.unit)).join('')}</select></label>
      <label class="check"><input type="checkbox" data-oi-header ${st.header ? 'checked' : ''}/> First row is a header</label></div>`;
    const nOk = st.picks.filter((p) => p.ok).length;
    h += `<div class="wiz-section">Catalogue match — ${st.rows.length} rows, ${nOk} confirmed</div>
      <table class="grid"><thead><tr><th>✓</th><th>Row</th><th class="num">Qty</th><th class="num">W×D×H</th><th>PROFIN match</th><th class="num">Confidence</th><th class="num">Price</th></tr></thead><tbody>
      ${st.rows.map((r, i) => {
        const p = st.picks[i], c = p.cands[p.sel], conf = c ? confidence(c.score) : 'low';
        return `<tr><td><input type="checkbox" data-oi-ok="${i}" ${p.ok ? 'checked' : ''}/></td><td>${esc(r.name || r.code)}${r.code && r.name ? ` <span class="hint">${esc(r.code)}</span>` : ''}</td><td class="num">${r.qty}</td>
          <td class="num">${[r.w, r.d, r.h].map((v) => (v == null ? '–' : Math.round(v))).join('×')}</td>
          <td><select data-oi-pick="${i}">${opt(-1, '— no match (free line) —', p.sel)}${p.cands.map((k, j) => opt(j, `${k.item.code} · ${k.item.name}`, p.sel)).join('')}</select>${c ? `<br><span class="hint">${esc(c.why)}</span>` : ''}</td>
          <td class="num" style="color:${c ? colour[conf] : 'var(--muted)'}">${c ? `${Math.round(c.score * 100)} % ${conf}` : '—'}</td><td class="num">${r.price != null ? r.price : c ? `≈ ${estimate(c.item.ref, app.rates || {})}` : '—'}</td></tr>`;
      }).join('')}</tbody></table>
      <p class="hint">High confidence (≥ 85 %) is ticked for you; check medium and low matches before you tick them. A bare code fragment never counts as a sure match.</p>
      <div class="fields"><label class="f span"><span>Add the confirmed rows</span><select data-oi-mode>${opt('lines', 'as offer lines (price from the file or the Quote rates)', st.mode)}${opt('units', 'as units in the model (priced through the Quote)', st.mode)}</select></label></div>`;
    return h;
  };
  const body = app.modal('Import offer lines', html(), { narrow: true, actions: '<button class="btn primary" data-oi-go>Add confirmed rows</button>' });
  const redraw = () => { body.innerHTML = html(); };
  body.oninput = (e) => { if (e.target.dataset.oiText !== undefined) st.text = e.target.value; };
  body.onchange = (e) => {
    const t = e.target, d = t.dataset;
    if (d.oiMap) { st.map[d.oiMap] = t.value === '' ? null : Number(t.value); match(); return redraw(); }
    if (d.oiAxis !== undefined) { st.axis = t.value; match(); return redraw(); }
    if (d.oiUnit !== undefined) { st.unit = t.value; match(); return redraw(); }
    if (d.oiHeader !== undefined) { st.header = t.checked; match(); return redraw(); }
    if (d.oiPick !== undefined) { const p = st.picks[Number(d.oiPick)]; p.sel = Number(t.value); p.ok = p.sel >= 0 && p.cands[p.sel].score >= 0.85 ? true : p.ok; return redraw(); }
    if (d.oiOk !== undefined) { st.picks[Number(d.oiOk)].ok = t.checked; return; }
    if (d.oiMode !== undefined) st.mode = t.value;
  };
  body.onclick = (e) => {
    if (e.target.closest('[data-oi-parse]')) { parse(); return redraw(); }
    if (e.target.closest('[data-oi-file]')) {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.csv,.tsv,.txt,.json,text/csv,application/json';
      inp.onchange = async () => { const f = inp.files[0]; if (!f) return; st.text = await f.text(); parse(); redraw(); };
      inp.click();
    }
  };
  document.querySelector('[data-oi-go]').onclick = () => {
    const chosen = st.rows.map((r, i) => ({ r, p: st.picks[i] })).filter(({ p }) => p.ok);
    if (!chosen.length) return app.toast('Tick the rows to add first.');
    const M = app.model, rates = app.rates || {};
    if (st.mode === 'units') {
      const units = chosen.filter(({ p }) => p.sel >= 0);
      if (!units.length) return app.toast('No ticked row has a catalogue match.');
      let x = 0;
      const ids = M.op('Import units', () => units.flatMap(({ r, p }) => {
        const it = p.cands[p.sel].item.ref, out = [];
        for (let k = 0; k < Math.min(50, Math.round(r.qty) || 1); k++) {
          const proto = CAT.fromCatalog(it);
          for (const [key, v] of [['w', r.w], ['h', r.h], ['d', r.d]]) if (v > 0 && Math.abs(v - proto.spec[key]) > 0.5) proto.spec[key] = v;
          out.push(app.addPlaced(proto, [x, -1500, CAT.placementOf(proto).place === 'wall' ? CAT.placementOf(proto).mountZ : 0], 0).id);
          x += proto.spec.w;
        }
        return out;
      }));
      M.select(ids);
      app.closeModal();
      return app.toast(`${ids.length} units placed in a row in front of the room — move them into place; they are priced in the Quote.`);
    }
    const lines = chosen.map(({ r, p }) => {
      const c = p.sel >= 0 ? p.cands[p.sel].item : null;
      const name = r.name || c?.name || r.code;
      return { name: c && !r.name ? `${c.name} (${c.code})` : name, qty: r.qty, unit: r.unit, price: r.price != null ? r.price : c ? estimate(c.ref, rates) : 0, cost: r.cost, discount: 0, src: c ? c.code : '' };
    });
    M.op('Import offer lines', () => M.updateRoom((room) => {
      room.project ||= {};
      room.project.offer ||= {};
      room.project.offer.extras = [...(room.project.offer.extras || []), ...lines];
    }));
    app.closeModal();
    app.toast(`${lines.length} lines added to the offer.`);
    app.openReports?.('offer');
  };
}
register.command('offer-import', (app) => importDialog(app).catch((e) => { console.error(e); app.toast(`Import failed: ${e.message}`); }), { menu: 'tools', label: 'Import offer lines…', group: 'Project', desc: 'Paste or load CSV / JSON lines, map columns and axes, match them to the catalogue' });

register.sq({
  'Import offer lines': 'Importo pozicionet e ofertës', 'Import offer lines…': 'Importo pozicionet e ofertës…', 'Paste lines (CSV / TSV / JSON feed) or choose a file': 'Ngjit rreshtat (CSV / TSV / JSON) ose zgjidh një skedar',
  'Choose file…': 'Zgjidh skedarin…', 'Read lines': 'Lexo rreshtat', Columns: 'Kolonat', Description: 'Përshkrimi', Code: 'Kodi', Quantity: 'Sasia', Unit: 'Njësia', Price: 'Çmimi', Cost: 'Kosto',
  'Size 1': 'Përmasa 1', 'Size 2': 'Përmasa 2', 'Size 3': 'Përmasa 3', Axes: 'Boshtet', 'Size unit': 'Njësia e përmasave', 'First row is a header': 'Rreshti i parë është kokë',
  'PROFIN match': 'Përputhja PROFIN', Confidence: 'Siguria', 'Add confirmed rows': 'Shto rreshtat e konfirmuar', 'Add the confirmed rows': 'Shto rreshtat e konfirmuar',
  '— no match (free line) —': '— pa përputhje (pozicion i lirë) —', 'as offer lines (price from the file or the Quote rates)': 'si pozicione oferte (çmimi nga skedari ose tarifat e preventivit)',
  'as units in the model (priced through the Quote)': 'si elemente në model (çmimi përmes preventivit)', 'Tick the rows to add first.': 'Shëno fillimisht rreshtat për t’i shtuar.',
  'Size 1 = width, 2 = depth, 3 = height': 'Përmasa 1 = gjerësi, 2 = thellësi, 3 = lartësi', 'Size 1 = width, 2 = height, 3 = depth': 'Përmasa 1 = gjerësi, 2 = lartësi, 3 = thellësi',
  'SketchUp export: X = depth, Y = width, Z = height': 'Eksport SketchUp: X = thellësi, Y = gjerësi, Z = lartësi', 'Size 1 = height, 2 = width, 3 = depth': 'Përmasa 1 = lartësi, 2 = gjerësi, 3 = thellësi',
  'High confidence (≥ 85 %) is ticked for you; check medium and low matches before you tick them. A bare code fragment never counts as a sure match.': 'Siguria e lartë (≥ 85 %) shënohet vetë; kontrollo përputhjet mesatare dhe të ulëta para se t’i shënosh. Një pjesë kodi vetëm nuk llogaritet kurrë si përputhje e sigurt.',
  'Rows need at least a description or a code. Sizes and prices are optional; matched units get a price from the Quote rates.': 'Rreshtat duhet të kenë të paktën përshkrim ose kod. Përmasat dhe çmimet janë opsionale; elementet e përputhura marrin çmim nga tarifat e preventivit.',
  'Paste or load CSV / JSON lines, map columns and axes, match them to the catalogue': 'Ngjit ose ngarko rreshta CSV / JSON, cakto kolonat dhe boshtet, përputhi me katalogun',
});
