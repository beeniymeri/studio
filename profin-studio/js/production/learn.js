// PROFIN learning lab — learn machine output from the user's OWN sample files, never invent native formats.
//   1. Post-processor lab (per machine): samples with a role, byte-exact copy + SHA-256, format guess,
//      markers, known-value hits, static/variable line learning across ≥ 2 samples, reference-folder
//      import (filename → role), coverage and the status ladder
//      DRAFT → SAMPLE_PARSED → STRUCTURE_VERIFIED (automatic) → CAM_VERIFIED → MACHINE_TESTED (operator).
//      ISO / G-code samples additionally teach a dialect (header, footer, tool-change block, number format,
//      line numbers, comment style) that re-writes PROFIN's G-code in the machine's own style.
//   2. Saw templates (cut lists): CSV/TXT header mapping (multilingual aliases, constant columns),
//      XML record cloning (repeated-record scoring), HOLZ-HER HHA strict replay, NCR replay with native
//      scale, CUT 85 package (HHA + NCR + Error.txt); originals kept with SHA-256.
// Every generated file says "verify on your machine": nothing here is machine-tested by PROFIN.

import { sha256 } from './barcode.js';

export const VERIFY_LEARNED = 'Generated from your own sample file — verify on your machine before production.';
export const SAMPLE_ROLES = ['VERTICAL_DRILL', 'HORIZONTAL_DRILL', 'HINGE', 'GROOVE', 'POCKET', 'CONTOUR', 'TOOL_CHANGE', 'SECOND_SETUP', 'EMPTY_PART', 'POSTPROCESSOR_FILE'];
export const LADDER = ['DRAFT', 'SAMPLE_PARSED', 'STRUCTURE_VERIFIED', 'CAM_VERIFIED', 'MACHINE_TESTED'];
export const ALLOWED_EXT = ['.mpr', '.mprx', '.mprxe', '.cix', '.bpp', '.hop', '.pgm', '.pgmx', '.tpa', '.nc', '.cnc', '.tap', '.gcode', '.ngc', '.mpf', '.spf', '.xml', '.csv', '.tsv', '.txt', '.ini', '.cfg', '.conf', '.json', '.dxf', '.pp', '.post', '.hha', '.ncr', '.hhm'];
export const LIMITS = { files: 500, bytes: 100 * 1024 * 1024, storeBytes: 256 * 1024 };
const MARKERS = ['X', 'Y', 'Z', 'U', 'V', 'W', 'DIA', 'DIAMETER', 'DEPTH', 'TOOL', 'T=', 'F=', 'S=', 'G0', 'G1', 'G2', 'G3', 'M03', 'M3', 'M05', 'M5', 'M06', 'M6', 'MPR', 'CIX', 'BPP', 'HOP', 'PGM', 'PGMX'];
const extOf = (n) => (String(n).match(/\.[^./\\]+$/)?.[0] || '').toLowerCase();

// ------------------------------------------------------------------ bytes / text
export const toBytes = (x) => (x instanceof Uint8Array ? x : typeof x === 'string' ? new TextEncoder().encode(x) : new Uint8Array(x));
export function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); }
export function unb64(s) { const t = atob(s), out = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out; }
/** Decode text: BOM, UTF-8, then Windows-1252 when UTF-8 does not fit. */
export function decodeText(bytes) {
  bytes = toBytes(bytes);
  const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf, body = bom ? bytes.subarray(3) : bytes;
  let text = new TextDecoder('utf-8').decode(body), enc = 'UTF-8';
  if (text.includes('�')) { try { text = new TextDecoder('windows-1252').decode(body); enc = 'WINDOWS-1252'; } catch { /* keep UTF-8 */ } }
  return { text, bom, encoding: enc, eol: /\r\n/.test(text) ? 'CRLF' : 'LF' };
}

// ------------------------------------------------------------------ 1. sample analysis
export function classifyRole(name) {
  const n = String(name).toLowerCase();
  if (/edge|horizont|quer|seitenbohr|side.?drill/.test(n)) return 'HORIZONTAL_DRILL';
  if (/hinge|band|topf|cup|bagll|mentesh|scharnier|cerniera/.test(n)) return 'HINGE';
  if (/groove|slot|nute|kanal|falz|rainure|scanal/.test(n)) return 'GROOVE';
  if (/pocket|tasche|xhep|poche|tasca/.test(n)) return 'POCKET';
  if (/contour|profile|outline|cutout|kontur|profil/.test(n)) return 'CONTOUR';
  if (/tool.?change|atc|wechsel|magazin|cambio/.test(n)) return 'TOOL_CHANGE';
  if (/setup2|flip|bottom|seite2|second|underside/.test(n)) return 'SECOND_SETUP';
  if (/empty|blank|header|footer|leer|vuoto/.test(n)) return 'EMPTY_PART';
  if (/drill|bore|hole|bohr|vrim|foro|percage/.test(n)) return 'VERTICAL_DRILL';
  return 'POSTPROCESSOR_FILE';
}
export function guessFormat(name, text, binary) {
  const e = extOf(name);
  if (binary) return 'BINARY';
  if (/^\.mpr/.test(e)) return 'WOODWOP_MPR';
  if (e === '.cix') return 'BIESSE_CIX';
  if (e === '.bpp') return 'BIESSE_BPP';
  if (e === '.hop') return 'NC_HOPS';
  if (/^\.pgm/.test(e)) return 'SCM_MAESTRO';
  if (e === '.tpa') return 'TPA';
  if (e === '.hha' || isHHA(text)) return 'HOLZHER_HHA';
  if (e === '.ncr' || isNCR(text)) return 'HOLZHER_NCR';
  if (['.nc', '.cnc', '.tap', '.gcode', '.ngc', '.mpf', '.spf'].includes(e) || /^\s*(%|O\d+|N\d+\s+G|G[0-3]\b|G2[01]\b)/m.test(text)) return 'ISO_GCODE';
  if (e === '.xml' || /^\s*<\?xml|^\s*<[A-Za-z]/.test(text)) return 'XML';
  if (e === '.dxf' || /^\s*0\s*\r?\n\s*SECTION/.test(text)) return 'DXF';
  if (['.csv', '.tsv'].includes(e) || /[;\t,|]/.test(text.split(/\r?\n/)[0] || '')) return 'DELIMITED_TEXT';
  return 'TEXT';
}
const numVariants = (v) => { const n = parseFloat(String(v).replace(',', '.')); if (!isFinite(n)) return [String(v)]; return [...new Set([String(v), n.toFixed(1), n.toFixed(2), n.toFixed(3), String(Math.round(n)), n.toFixed(1).replace('.', ','), n.toFixed(3).replace('.', ',')])]; };
/** Analysis of one sample file (bytes): fingerprint, format guess, markers, known-value hits. */
export function analyzeSample(name, bytes, known = {}) {
  bytes = toBytes(bytes);
  const binary = bytes.subarray(0, 65536).includes(0);
  const d = binary ? { text: '', bom: false, encoding: 'BINARY' } : decodeText(bytes), text = d.text, lines = binary ? [] : text.split(/\r?\n/);
  const up = text.toUpperCase();
  const hits = {};
  for (const [k, v] of Object.entries(known || {})) {
    if (v === '' || v == null) continue;
    const vs = numVariants(v), found = [];
    lines.forEach((l, i) => { if (found.length < 20 && vs.some((x) => new RegExp(`(^|[^0-9.,])${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^0-9]|$)`).test(l))) found.push(i + 1); });
    hits[k] = found;
  }
  return { extension: extOf(name), size: bytes.length, sha256: sha256(bytes), binary, encoding: d.encoding, bom: d.bom, format_guess: guessFormat(name, text, binary), line_count: lines.length, line_ending: /\r\n/.test(text) ? 'CRLF' : 'LF', markers: MARKERS.filter((m) => new RegExp(`(^|[^A-Z])${m.replace('=', '\\=')}`).test(up)), known_value_hits: hits };
}

// ------------------------------------------------------------------ lab storage (per machine, this browser)
const LAB_KEY = 'profin-cnc-lab';
const readLab = () => { try { return JSON.parse(localStorage.getItem(LAB_KEY) || '{}'); } catch { return {}; } };
const writeLab = (all) => { try { localStorage.setItem(LAB_KEY, JSON.stringify(all)); return true; } catch { return false; } };
export const emptyLab = (machine) => ({ schema: 'PROFIN-CNC-LAB/1', machine, status: 'DRAFT', generatorReady: false, samples: [], learning: null, coverage: null, refPacks: [], note: '', updated: '' });
export const loadLab = (machine) => ({ ...emptyLab(machine), ...(readLab()[machine] || {}) });
export function saveLab(lab) {
  const all = readLab();
  lab.updated = new Date().toISOString();
  all[lab.machine] = lab;
  if (writeLab(all)) return { ok: true };
  // storage full: keep the analysis, drop stored originals (oldest first) and say so
  for (const s of lab.samples) if (s.b64) { delete s.b64; s.stored = false; if (writeLab({ ...all, [lab.machine]: lab })) return { ok: true, trimmed: true }; }
  return { ok: false };
}
/** Add one sample (bytes) to a lab. Text samples up to 256 kB keep a byte-exact copy (base64). */
export function addSample(lab, name, bytes, { role, known, source = 'file', pack = '' } = {}) {
  bytes = toBytes(bytes);
  if (bytes.length > LIMITS.bytes) throw new Error(`${name}: larger than 100 MB`);
  const analysis = analyzeSample(name, bytes, known);
  if (lab.samples.some((s) => s.analysis.sha256 === analysis.sha256)) return null;
  const s = { id: `SMP-${analysis.sha256.slice(0, 10).toUpperCase()}`, role: role || classifyRole(name), name, source, pack, imported_at: new Date().toISOString(), known: known || {}, analysis, stored: bytes.length <= LIMITS.storeBytes, ...(bytes.length <= LIMITS.storeBytes ? { b64: b64(bytes) } : {}) };
  lab.samples.push(s);
  return s;
}
/** Reference folder import: [{ name (relative path), bytes }] → allow-listed, ≤ 500 files, role from the name. */
export function importReferenceFolder(lab, files) {
  const pack = `REF-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}-${sha256(files.map((f) => f.name).join('|')).slice(0, 6).toUpperCase()}`;
  const ok = [], skipped = [];
  let total = 0;
  for (const f of files) {
    if (ok.length >= LIMITS.files) { skipped.push([f.name, 'over 500 files']); continue; }
    if (!ALLOWED_EXT.includes(extOf(f.name))) { skipped.push([f.name, 'file type not used']); continue; }
    total += f.bytes.length;
    if (total > LIMITS.bytes) { skipped.push([f.name, 'over 100 MB in total']); continue; }
    const s = addSample(lab, f.name.split(/[\\/]/).pop(), f.bytes, { role: classifyRole(f.name), source: 'reference-folder', pack });
    if (s) ok.push(s); else skipped.push([f.name, 'duplicate']);
  }
  lab.refPacks.push({ id: pack, files: ok.length, skipped: skipped.length, imported_at: new Date().toISOString() });
  return { pack, imported: ok.length, skipped };
}
export const sampleText = (s) => (s.b64 ? decodeText(unb64(s.b64)).text : '');

/** Coverage + static/variable lines per (role, extension) + ladder status (automatic part). */
export function relearn(lab, machine) {
  const required = ['VERTICAL_DRILL', 'HINGE', 'GROOVE', 'TOOL_CHANGE'];
  if (machine?.faces?.length === 6) required.push('HORIZONTAL_DRILL');
  if (machine?.type === 'ROUTER') required.push('CONTOUR');
  const covered = [...new Set(lab.samples.filter((s) => !s.analysis.binary).map((s) => s.role))];
  const missing = required.filter((r) => !covered.includes(r));
  const groups = new Map();
  for (const s of lab.samples) { const k = `${s.role}|${s.analysis.extension}`; (groups.get(k) || groups.set(k, []).get(k)).push(s); }
  const learning = [...groups.values()].map((list) => {
    const texts = list.map(sampleText).filter(Boolean).map((t) => t.split(/\r?\n/));
    const g = { role: list[0].role, extension: list[0].analysis.extension, samples: list.length, format: list[0].analysis.format_guess, static_lines: [], variable_lines: [], unknown: [] };
    if (texts.length < 2) { g.unknown.push('Needs at least 2 text samples of this role to tell fixed lines from variable ones.'); return g; }
    const n = Math.max(...texts.map((t) => t.length));
    for (let i = 0; i < n; i++) { const v = texts.map((t) => t[i] ?? null); if (v.every((x) => x === v[0])) g.static_lines.push(i + 1); else g.variable_lines.push(i + 1); }
    return g;
  });
  lab.coverage = { required, covered, missing, ready: !missing.length };
  lab.learning = { generated_at: new Date().toISOString(), sample_count: lab.samples.length, groups: learning };
  const parsed = lab.samples.some((s) => !s.analysis.binary);
  const auto = !lab.samples.length ? 'DRAFT' : !parsed ? 'DRAFT' : lab.coverage.ready && learning.some((g) => g.samples >= 2 && !g.unknown.length) ? 'STRUCTURE_VERIFIED' : 'SAMPLE_PARSED';
  if (LADDER.indexOf(lab.status) < 3 || !lab.coverage.ready) lab.status = auto;   // operator steps fall back if coverage is lost
  lab.generatorReady = lab.status === 'MACHINE_TESTED';
  lab.dialect = learnDialect(lab);
  return lab;
}
/** Operator promotion (CAM_VERIFIED / MACHINE_TESTED) — only with full coverage and an automatic STRUCTURE_VERIFIED. */
export function promote(lab, status) {
  const i = LADDER.indexOf(status);
  if (i < 0) return { ok: false, error: 'unknown status' };
  if (i <= 2) { lab.status = status; lab.generatorReady = false; return { ok: true }; }
  if (!lab.coverage?.ready) return { ok: false, error: `Missing sample roles: ${(lab.coverage?.missing || []).join(', ') || 'run Learn first'}.` };
  if (LADDER.indexOf(lab.status) < 2) return { ok: false, error: 'The structure has to be verified first (2+ samples per role).' };
  lab.status = status;
  lab.generatorReady = status === 'MACHINE_TESTED';
  return { ok: true };
}

// ------------------------------------------------------------------ ISO dialect from G-code samples
/** Learn header / footer / tool-change block / number format / line numbers / comments from ISO samples. */
export function learnDialect(lab) {
  const iso = lab.samples.filter((s) => s.analysis.format_guess === 'ISO_GCODE').map((s) => ({ s, lines: sampleText(s).split(/\r?\n/) })).filter((x) => x.lines.length > 2);
  if (!iso.length) return null;
  const { lines } = iso.find((x) => x.s.role === 'TOOL_CHANGE') || iso[0];
  const motion = (l) => /(^|\s|N\d+\s*)G0?[0-3](\D|$)/.test(l.replace(/\(.*?\)|;.*/g, '')) && /[XYZ]-?\d/.test(l);
  const first = lines.findIndex(motion), last = lines.length - 1 - [...lines].reverse().findIndex(motion);
  const num = lines.join('\n').match(/[XYZ]-?\d+\.(\d+)/g) || [];
  const decimals = num.length ? Math.round(num.reduce((a, t) => a + t.split('.')[1].length, 0) / num.length) : 3;
  const nums = lines.map((l) => +(l.match(/^N(\d+)/)?.[1] || NaN)).filter((v) => isFinite(v));
  const tcIdx = lines.findIndex((l) => /T\d+/.test(l) && /M0?6/.test(l));
  const tcLine = tcIdx >= 0 ? lines[tcIdx] : lines.find((l) => /T\d+/.test(l)) || '';
  return {
    header: lines.slice(0, Math.max(0, first)).filter((l) => !/[XY]-?\d|T\d+|S\d+\s*M0?3|M0?6\b/.test(l)).map((l) => l.replace(/^N\d+\s*/, '')),
    footer: last >= 0 ? lines.slice(last + 1).filter((l) => l.trim()).map((l) => l.replace(/^N\d+\s*/, '')) : [],
    toolChange: tcLine ? tcLine.replace(/^N\d+\s*/, '').replace(/T(\d+)/, 'T{T}') : 'T{T} M6',
    spindle: (lines.find((l) => /S\d+\s*M0?3/.test(l)) || 'S{S} M3').replace(/^N\d+\s*/, '').replace(/S\d+/, 'S{S}'),
    decimals, padG: /\bG0[0-3]\b/.test(lines.join('\n')), lineNumbers: nums.length > lines.length / 3 ? { start: nums[0], step: nums.length > 1 ? Math.max(1, nums[1] - nums[0]) : 10 } : null,
    comments: lines.some((l) => /^\s*;/.test(l)) && !lines.some((l) => /\(.*\)/.test(l)) ? 'semicolon' : 'paren',
    eol: /\r\n/.test(sampleText(iso[0].s)) ? '\r\n' : '\n', source: iso.map((x) => x.s.name),
  };
}
/** Re-write a PROFIN ISO program in the learned dialect (motion and tool data unchanged). */
export function applyDialect(gcode, D) {
  if (!D) return gcode;
  const src = gcode.split(/\r?\n/).filter((l) => l !== '%' && l !== '');
  const body = [];
  for (let l of src) {
    if (/^G21 G90 G17/.test(l) || /^M30/.test(l)) continue;
    const tc = l.match(/^T(\d+) M6$/);
    if (tc) { body.push(D.toolChange.replace('{T}', tc[1])); continue; }
    const sp = l.match(/^S(\d+) M3$/);
    if (sp) { body.push(D.spindle.replace('{S}', sp[1])); continue; }
    if (l.startsWith('(')) { body.push(D.comments === 'semicolon' ? `; ${l.slice(1, -1)}` : l); continue; }
    l = l.replace(/([XYZIJ])(-?\d+\.\d+)/g, (m, a, v) => `${a}${(+v).toFixed(D.decimals)}`);
    if (D.padG) l = l.replace(/\bG([0-3])\b/g, 'G0$1');
    body.push(l);
  }
  const lines = [...(D.header.length ? D.header : ['G21 G90 G17']), `${D.comments === 'semicolon' ? '; ' : '('}${VERIFY_LEARNED.toUpperCase().replace(/[^ -~]/g, '-')}${D.comments === 'semicolon' ? '' : ')'}`, ...body, ...(D.footer.length ? D.footer : ['M30'])];
  const out = D.lineNumbers ? lines.map((l, i) => (/^[%(;]/.test(l) || !l.trim() ? l : `N${D.lineNumbers.start + i * D.lineNumbers.step} ${l}`)) : lines;
  return out.join(D.eol) + D.eol;
}

// ------------------------------------------------------------------ 2. saw templates: header mapping
const ALIASES = {
  code: ['code', 'part_code', 'partno', 'part_no', 'article', 'artikull', 'artikel', 'artikelnr', 'item', 'item_code', 'piece_code', 'piece', 'kodi'],
  name: ['name', 'part_name', 'description', 'desc', 'idesc', 'partdesc', 'part_desc', 'pershkrim', 'pjesa', 'bezeichnung', 'designation', 'descrizione'],
  length: ['length', 'len', 'l', 'gjatesia', 'gjatesi', 'laenge', 'lange', 'lange_mm', 'longueur', 'lunghezza'],
  width: ['width', 'wid', 'w', 'gjeresia', 'gjeresi', 'breite', 'largeur', 'larghezza'],
  thickness: ['thickness', 'thick', 't', 'trashesia', 'trashesi', 'staerke', 'starke', 'dicke', 'spessore', 'epaisseur'],
  qty: ['qty', 'quantity', 'q', 'minq', 'minimum_qty', 'sasia', 'menge', 'anzahl', 'quantita', 'nombre', 'pieces', 'pcs', 'stk'],
  material: ['material', 'mat', 'material_code', 'materialcode', 'matcode', 'mat_code', 'board', 'panel', 'boardcode', 'board_code', 'materiali', 'werkstoff', 'materiale', 'matiere'],
  decor: ['decor', 'color', 'colour', 'ngjyra', 'dekori', 'finish', 'matdesc', 'mat_desc', 'material_desc', 'material_description', 'dekor', 'farbe'],
  grain: ['grain', 'grain_direction', 'fiber', 'fibre', 'fibra', 'maserung', 'venatura', 'fil'],
  rotate_allowed: ['rotate', 'rotate_allowed', 'rotation', 'rotatable', 'drehen'],
  cabinet: ['cabinet', 'carcass', 'korpus', 'korpusi', 'furniture', 'moebel', 'mobile'],
  position: ['position', 'pos', 'poz'],
  barcode_id: ['barcode', 'barcode_id', 'bar_code', 'part_barcode', 'piece_barcode', 'barkod', 'id_barcode', 'etikett'],
  edge_top: ['edge_top', 'top_edge', 'abs_top', 'matedgeup', 'mat_edge_up', 'edgingup', 'edging_up', 'kante_oben'],
  edge_bottom: ['edge_bottom', 'bottom_edge', 'abs_bottom', 'matedgelo', 'mat_edge_lo', 'edginglo', 'edging_lo', 'kante_unten'],
  edge_left: ['edge_left', 'left_edge', 'abs_left', 'matedgel', 'mat_edge_l', 'edgingleft', 'edging_left', 'kante_links'],
  edge_right: ['edge_right', 'right_edge', 'abs_right', 'matedger', 'mat_edge_r', 'edgingright', 'edging_right', 'kante_rechts'],
};
/** Header / attribute name → PROFIN field (EN / SQ / DE / FR / IT aliases), or null. */
export function headerKey(h) {
  const s = String(h ?? '').toLowerCase().trim().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  for (const [k, list] of Object.entries(ALIASES)) if (list.includes(s)) return k;
  if (/(^|_)len(gth)?($|_)/.test(s)) return 'length';
  if (/(^|_)wid(th)?($|_)/.test(s)) return 'width';
  if (/qty|quant|menge|sasia|count/.test(s)) return 'qty';
  if (/thick|stark|staerk|spess|epais|trash/.test(s)) return 'thickness';
  if (s.includes('material')) return 'material';
  if (s.includes('code') || s.includes('article')) return 'code';
  if (s.includes('name') || s.includes('desc')) return 'name';
  return null;
}
/** Cut-list row (exports.js cutRows) → field values. */
export function rowValues(r) {
  const e = r.edges || {}, band = (v) => (v && v !== '-' && v !== 'none' ? v : '');
  return { code: `P${r.pos}-${r.code}`, name: r.name, length: r.L, width: r.W, thickness: r.T, qty: r.qty, material: r.matName || r.mat, decor: r.decor || r.matName || '', grain: r.grain ? 1 : 0, rotate_allowed: r.grain ? 'NO' : 'YES', cabinet: r.unit, position: r.pos, barcode_id: r.base || '', edge_top: band(e.L2), edge_bottom: band(e.L1), edge_left: band(e.W1), edge_right: band(e.W2) };
}
/** Format a number like a sample token (same decimal separator and precision). */
export function numLike(sample, v) {
  const src = String(sample ?? ''), sep = src.includes(',') && !src.includes('.') ? ',' : '.', frac = (src.match(/[.,](\d+)$/)?.[1] || '').length;
  const out = (+v).toFixed(frac);
  return sep === ',' ? out.replace('.', ',') : out;
}
const isNum = (s) => /^-?\d+(?:[.,]\d+)?$/.test(String(s).trim());

/** Learn a delimited (CSV / TSV / TXT) cut-list sample: delimiter, header mapping, constant columns. */
export function learnDelimited(text, name = 'sample.csv') {
  const bom = text.startsWith('﻿'), body = bom ? text.slice(1) : text, eol = /\r\n/.test(body) ? '\r\n' : '\n';
  const lines = body.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error('The sample needs a header line and at least one part line.');
  const cand = ['\t', ';', ',', '|'], delimiter = cand.map((d) => [d, lines[0].split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const split = (l) => { const out = []; let cur = '', q = false; for (let i = 0; i < l.length; i++) { const c = l[i]; if (c === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (c === delimiter && !q) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; };
  const headers = split(lines[0]).map((h) => h.trim()), rows = lines.slice(1).map(split);
  const mapping = Object.fromEntries(headers.map((h) => [h, headerKey(h)]));
  const used = new Set();
  for (const h of headers) { if (mapping[h] && used.has(mapping[h])) mapping[h] = null; else if (mapping[h]) used.add(mapping[h]); }
  if (!used.has('length') || !used.has('width')) throw new Error('Could not find the length and width columns in the sample header.');
  const constants = {}, formats = {};
  headers.forEach((h, i) => {
    const vals = rows.map((r) => r[i] ?? '');
    if (!mapping[h] && vals.length && vals.every((v) => v === vals[0])) constants[h] = vals[0];
    formats[h] = vals.find((v) => isNum(v)) ?? '';
  });
  return { type: 'csv', name, extension: extOf(name) || '.csv', delimiter, headers, mapping, constants, formats, eol, bom, quoteAll: /^"/.test(lines[1]), unknown: headers.filter((h) => !mapping[h] && !(h in constants)), learned_at: new Date().toISOString(), status: 'LEARNED_VERIFY_ON_MACHINE' };
}
export function writeDelimited(conv, rows) {
  const q = (s) => { s = String(s ?? ''); return conv.quoteAll || s.includes(conv.delimiter) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const out = [conv.headers.map(q).join(conv.delimiter)];
  for (const r of rows) {
    const v = rowValues(r);
    out.push(conv.headers.map((h) => { const k = conv.mapping[h]; if (k) { const x = v[k]; return q(typeof x === 'number' && conv.formats?.[h] ? numLike(conv.formats[h], x) : x); } return q(conv.constants[h] ?? ''); }).join(conv.delimiter));
  }
  return (conv.bom ? '﻿' : '') + out.join(conv.eol) + conv.eol;
}

// ------------------------------------------------------------------ XML sample learning (record cloning)
/** Minimal XML element tree with source offsets (no external parser — works in the browser and Node). */
export function parseXML(s) {
  const root = { tag: '#root', children: [], start: 0, end: s.length, parent: null };
  let cur = root;
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  let m;
  while ((m = re.exec(s))) {
    if (!m[2]) continue;
    if (m[1]) { if (cur.tag === m[2]) { cur.innerEnd = m.index; cur.end = m.index + m[0].length; cur = cur.parent || root; } continue; }
    const node = { tag: m[2], attrStart: m.index + 1 + m[2].length, attrStr: m[3], start: m.index, openEnd: m.index + m[0].length, children: [], parent: cur };
    node.attrs = [...m[3].matchAll(/([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g)].map((a) => ({ name: a[1], value: a[3] ?? a[4], vStart: node.attrStart + a.index + a[0].indexOf(a[2]) + 1, vEnd: node.attrStart + a.index + a[0].indexOf(a[2]) + a[2].length - 1 }));
    cur.children.push(node);
    if (m[4]) { node.end = node.openEnd; node.innerEnd = node.openEnd; node.self = true; } else cur = node;
  }
  return root;
}
const walk = (n, f) => { f(n); for (const c of n.children) walk(c, f); };
/** Mappable fields of a record element: its attributes and leaf children's text / attributes. */
function recordFields(s, rec) {
  const out = [];
  const visit = (n, path) => {
    for (const a of n.attrs || []) { const k = headerKey(a.name); if (k) out.push({ kind: 'attr', path, name: a.name, key: k, sample: a.value }); }
    if (n !== rec && !n.children.length && !n.self) { const k = headerKey(n.tag); if (k) out.push({ kind: 'text', path, name: n.tag, key: k, sample: s.slice(n.openEnd, n.innerEnd).trim() }); }
    n.children.forEach((c) => visit(c, [...path, c.tag]));
  };
  visit(rec, []);
  const seen = new Set();
  return out.filter((f) => (seen.has(f.key) ? false : seen.add(f.key)));
}
/** Learn an XML cut-list sample: pick the repeated part record by score, map its fields. */
export function learnXML(text, name = 'sample.xml') {
  const root = parseXML(text), cands = [];
  walk(root, (n) => {
    if (n === root) return;
    const sib = n.parent.children.filter((c) => c.tag === n.tag);
    if (sib[0] !== n) return;
    const f = recordFields(text, n), keys = new Set(f.map((x) => x.key));
    let score = f.length * 20 + sib.length * 8 + (sib.length > 1 ? 60 : 0);
    if (/piece|part|panel|item|article|teil/i.test(n.tag)) score += 140;
    if (/cut/i.test(n.tag)) score += 45;
    if (/worklist|job|parts|pieces|cutlist|list/i.test(n.parent.tag)) score += 55;
    if (/board|sheet|stock|rawpanel|platte/i.test(n.tag)) score -= 45;
    if (keys.has('length') && keys.has('width')) score += 30;
    cands.push({ n, f, score, count: sib.length });
  });
  const best = cands.sort((a, b) => b.score - a.score)[0];
  if (!best || !best.f.some((x) => x.key === 'length') || !best.f.some((x) => x.key === 'width')) throw new Error('No repeated part record with length and width was found in the XML sample.');
  const path = []; for (let p = best.n.parent; p && p.tag !== '#root'; p = p.parent) path.unshift(p.tag);
  return { type: 'xml', name, extension: extOf(name) || '.xml', recordTag: best.n.tag, parentPath: path, mappings: best.f.map(({ kind, path: pth, name: nm, key, sample }) => ({ kind, path: pth, name: nm, key, sample })), context: contextFields(text, root, best.n), repeat: best.count, learned_at: new Date().toISOString(), status: 'LEARNED_VERIFY_ON_MACHINE' };
}
/**
 * Context values outside the part records — board / sheet / stock elements (material, decor, thickness,
 * sheet length / width) and the job / project name — located by their element path (tag + index among
 * same-tag siblings), so the writer can rewrite them from the first part line.
 */
function contextFields(s, root, rec) {
  const out = [], seen = new Set();
  const inRecords = (n) => { for (let p = n; p; p = p.parent) if (p.parent === rec.parent && p.tag === rec.tag) return true; return false; };
  const pathOf = (n) => { const a = []; for (let p = n; p && p.tag !== '#root'; p = p.parent) a.unshift([p.tag, p.parent.children.filter((c) => c.tag === p.tag).indexOf(p)]); return a; };
  const ctx = (n) => { for (let p = n; p && p.tag !== '#root'; p = p.parent) { if (/board|sheet|stock|rawpanel|platte|material/i.test(p.tag)) return 'board'; if (/job|project|order|auftrag|batch|header/i.test(p.tag)) return 'job'; } return null; };
  const keyFor = (kind, raw) => {
    const k = headerKey(raw);
    if (kind === 'board') return k === 'length' ? 'sheet_length' : k === 'width' ? 'sheet_width' : ['material', 'decor', 'thickness'].includes(k) ? k : null;
    if (kind === 'job') return k === 'name' || k === 'code' || /^(job|jobname|project|projectname|order)$/i.test(String(raw)) ? 'job' : null;
    return null;
  };
  walk(root, (n) => {
    if (n === root || inRecords(n)) return;
    const kind = ctx(n);
    if (!kind) return;
    for (const a of n.attrs || []) { const key = keyFor(kind, a.name); if (key && !seen.has(`${kind}|${key}`)) { seen.add(`${kind}|${key}`); out.push({ kind: 'attr', ctx: kind, path: pathOf(n), name: a.name, key, sample: a.value }); } }
    if (!n.children.length && !n.self) { const key = keyFor(kind, n.tag); if (key && !seen.has(`${kind}|${key}`)) { seen.add(`${kind}|${key}`); out.push({ kind: 'text', ctx: kind, path: pathOf(n), name: n.tag, key, sample: s.slice(n.openEnd, n.innerEnd).trim() }); } }
  });
  return out;
}
/** Writer: clone the first sample record once per row, replacing only the mapped values. */
export function writeXML(conv, templateText, rows, { jobName = '' } = {}) {
  const root = parseXML(templateText);
  let parent = root;
  for (const t of conv.parentPath) parent = parent.children.find((c) => c.tag === t) || parent;
  const recs = parent.children.filter((c) => c.tag === conv.recordTag);
  if (!recs.length) throw new Error('The learned record is not in the template any more.');
  const first = recs[0], src = templateText.slice(first.start, first.end);
  const sep = recs[1] ? templateText.slice(first.end, recs[1].start) : '\n';
  const xa = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  const clones = rows.map((r) => {
    const v = rowValues(r), rec = parseXML(src).children[0], spans = [];
    for (const mp of conv.mappings) {
      let n = rec; for (const t of mp.path) n = n?.children.find((c) => c.tag === t);
      if (!n) continue;
      const val = typeof v[mp.key] === 'number' && isNum(mp.sample) ? numLike(mp.sample, v[mp.key]) : v[mp.key];
      if (mp.kind === 'attr') { const a = n.attrs.find((x) => x.name === mp.name); if (a) spans.push([a.vStart, a.vEnd, xa(val)]); }
      else if (!n.self) spans.push([n.openEnd, n.innerEnd, xa(val)]);
    }
    let out = src;
    for (const [a, b, t] of spans.sort((x, y) => y[0] - x[0])) out = out.slice(0, a) + t + out.slice(b);
    return out;
  });
  const last = recs[recs.length - 1];
  // context (board / job) values from the first part line, in the parts of the template around the records
  let head = templateText.slice(0, first.start), tail = templateText.slice(last.end);
  const r0 = rows[0] ? { ...rowValues(rows[0]), sheet_length: rows[0].sheetL, sheet_width: rows[0].sheetW, job: jobName } : null;
  const hs = [], ts = [];
  for (const mp of r0 ? conv.context || [] : []) {
    let n = root;
    for (const [tag, i] of mp.path) n = n?.children.filter((c) => c.tag === tag)[i];
    if (!n || r0[mp.key] === undefined || r0[mp.key] === '') continue;
    const val = typeof r0[mp.key] === 'number' && isNum(mp.sample) ? numLike(mp.sample, r0[mp.key]) : r0[mp.key];
    const span = mp.kind === 'attr' ? (() => { const a = n.attrs.find((x) => x.name === mp.name); return a && [a.vStart, a.vEnd]; })() : !n.self && [n.openEnd, n.innerEnd];
    if (!span) continue;
    if (span[1] <= first.start) hs.push([span[0], span[1], xa(val)]);
    else if (span[0] >= last.end) ts.push([span[0] - last.end, span[1] - last.end, xa(val)]);
  }
  for (const [a, b, t] of hs.sort((x, y) => y[0] - x[0])) head = head.slice(0, a) + t + head.slice(b);
  for (const [a, b, t] of ts.sort((x, y) => y[0] - x[0])) tail = tail.slice(0, a) + t + tail.slice(b);
  return head + clones.join(sep) + tail;
}

// ------------------------------------------------------------------ HOLZ-HER HHA strict replay
const hhaTok = (l) => String(l).match(/"[^"]*"|\S+/g) || [];
const hhaQ = (v) => `"${String(v).replace(/"/g, '\\"')}"`;
export const isHHA = (text) => /^"HHOS\s+VS[^"]+"\s+\d+/i.test(String(text).replace(/^﻿/, '').split(/\r?\n/, 1)[0].trim());
const maskOfLine = (l) => ['v', 'h', 'l', 'r'].map((k) => { const m = String(l).match(new RegExp(`${k}"([^"]*)"`)); return m && m[1] ? '1' : '0'; }).join('');
const maskOfRow = (r) => { const e = r.edges || {}, on = (v) => !!v && !/^(0|none|-+|no)$/i.test(String(v)); return [on(e.L2), on(e.L1), on(e.W1), on(e.W2)].map((b) => (b ? '1' : '0')).join(''); };
function replaceToken(line, idx, rep) {
  const spans = []; const re = /"[^"]*"|\S+/g; let m;
  while ((m = re.exec(line))) spans.push([m.index, m.index + m[0].length]);
  if (idx < 0 || idx >= spans.length) return line;
  return line.slice(0, spans[idx][0]) + rep + line.slice(spans[idx][1]);
}
/** HHA from a learned sample: header/setup kept, E-records regenerated per row (edge-mask template), M-records cloned. */
export function writeHHA(templateText, rows, jobName = 'PROFIN job') {
  const bom = templateText.startsWith('﻿'), txt = bom ? templateText.slice(1) : templateText;
  if (!isHHA(txt)) throw new Error('The HHA sample is not a recognised HHOS file.');
  const eol = txt.includes('\r\n') ? '\r\n' : '\n', trailing = /\r?\n$/.test(txt);
  const lines = txt.split(/\r\n|\n/);
  if (trailing && lines[lines.length - 1] === '') lines.pop();
  const isE = (l) => /^E\S*\s/.test(l), E = lines.filter(isE);
  if (!E.length) throw new Error('The HHA template has no E-record (part line).');
  const fe = lines.findIndex(isE), le = lines.length - 1 - [...lines].reverse().findIndex(isE);
  const Mt = lines.filter((l) => /^M"/.test(l)), before = lines.slice(0, fe), after = lines.slice(le + 1).filter((l) => !/^M"/.test(l));
  const si = after.findIndex((l) => /^SO/.test(l)), pre = si < 0 ? after : after.slice(0, si), setup = si < 0 ? [] : after.slice(si);
  const byMask = {}; for (const t of E) byMask[maskOfLine(t)] ||= t;
  const parts = rows.map((r, i) => {
    const mask = maskOfRow(r);
    const tpl = byMask[mask] || E.reduce((b, c) => { const d = (x) => [...maskOfLine(x)].filter((ch, j) => ch !== mask[j]).length; return d(c) < d(b) ? c : b; }, E[0]);
    const tk = hhaTok(tpl), qty = Math.max(1, r.qty | 0), mat = r.matName || r.mat || 'Material', rep = {};
    if (tk.length > 41) rep[41] = hhaQ(jobName);
    if (tk.length > 11) rep[11] = numLike(tk[11], r.W);
    if (tk.length > 10) rep[10] = numLike(tk[10], r.L);
    if (tk.length > 8) rep[8] = numLike(tk[8], r.W);
    if (tk.length > 7) rep[7] = numLike(tk[7], r.L);
    if (tk.length > 6) rep[6] = String(qty);
    if (tk.length > 5) rep[5] = hhaQ(mat);
    if (tk.length > 2) rep[2] = hhaQ(`P${r.pos}-${r.code}`);
    if (tk.length > 23 && /^-?\d+$/.test(tk[23]) && /^-?\d+$/.test(tk[6]) && +tk[23] === +tk[6]) rep[23] = String(qty);
    let out = tpl;
    for (const k of Object.keys(rep).map(Number).sort((a, b) => b - a)) out = replaceToken(out, k, rep[k]);
    return out.replace(/^E\S*/, `E${i + 1}`);
  });
  const mats = [...new Set(rows.map((r) => r.matName || r.mat).filter(Boolean))];
  const mLines = Mt.length ? mats.map((m) => Mt[0].replace(/^M"[^"]*"/, `M${hhaQ(m)}`)) : [];
  const out = [...before, ...parts, ...pre, ...mLines, ...setup].join(eol) + (trailing ? eol : '');
  // strict validation: same wrapper, same token schema, sequential E ids
  const oe = out.split(/\r?\n/).filter((l) => /^E\d+\s/.test(l)), counts = new Set(E.map((l) => hhaTok(l).length));
  if (oe.length !== rows.length) throw new Error('HHA replay: E-record count differs from the cut list.');
  if (!oe.every((l) => counts.has(hhaTok(l).length))) throw new Error('HHA replay: E-record token layout differs from the sample.');
  if (!oe.every((l, i) => l.startsWith(`E${i + 1} `))) throw new Error('HHA replay: E ids are not sequential.');
  if (out.split(/\r?\n/)[0] !== before[0]) throw new Error('HHA replay: the HHOS header changed.');
  return (bom ? '﻿' : '') + out;
}

// ------------------------------------------------------------------ NCR replay
export function isNCR(text) {
  const ls = String(text).replace(/^﻿/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return !!ls.length && ls[0].startsWith('V100 ') && ls.some((l) => l.startsWith('M1 ')) && ls.some((l) => /^I\d*\s/.test(l)) && ls.some((l) => l.startsWith('E'));
}
const fieldNum = (l, f) => { const m = String(l).match(new RegExp(`(?:^|\\s)${f}(-?\\d+)`)); return m ? +m[1] : null; };
const repNum = (l, f, v, pad) => (new RegExp(`\\b${f}-?\\d+`).test(l) ? l.replace(new RegExp(`\\b${f}-?\\d+`), `${f}${pad ? String(v).padStart(pad, '0') : v}`) : l);
const nat = (v, scale) => { const n = Math.round(+v * scale); if (n < 0 || n > 999999999) throw new Error(`NCR dimension out of range: ${v}`); return n; };
export function learnNCR(text, name = 'sample.ncr') {
  const bom = text.startsWith('﻿'), lines = text.replace(/^﻿/, '').split(/\r?\n/);
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  if (!isNCR(text)) throw new Error('The NCR sample does not have the V100 / M1 / I / E layout.');
  const I = lines.filter((l) => /^I\d*\s/.test(l)), m1 = lines.find((l) => l.startsWith('M1 '));
  const sheetL = fieldNum(m1, 'L'), sheetB = fieldNum(m1, 'B'), scale = sheetL && sheetL < 10000 ? 1 : 10;
  const S = I.map((l) => fieldNum(l, 'S')), s = I.map((l) => fieldNum(l, 's')), o = I.map((l) => fieldNum(l, 'o'));
  return {
    type: 'ncr', name, extension: '.ncr', bom, scale, sheetL, sheetB, iCount: I.length,
    upperSDynamic: S.some((v, i) => v > 0 && (s[i] === v || o[i] === v)),
    sampleParts: I.map((l) => ({ L: fieldNum(l, 'L'), B: fieldNum(l, 'B'), S: fieldNum(l, 'S'), s: fieldNum(l, 's'), o: fieldNum(l, 'o') })),
    hasLayout: lines.some((l) => /^(A0|K0) /.test(l)), learned_at: new Date().toISOString(), status: 'LEARNED_VERIFY_ON_MACHINE',
  };
}
/** NCR from the learned template: header kept (date, job, sheet size), I-records per row, A0/K0 only for the identical cut list. */
export function writeNCR(conv, templateText, rows, { jobName = 'PROFIN job', sheetL = 0, sheetW = 0, date = new Date() } = {}) {
  const lines = templateText.replace(/^﻿/, '').split(/\r?\n/);
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  const fi = lines.findIndex((l) => /^I\d*\s/.test(l));
  if (fi < 0) throw new Error('The NCR template has no I-record.');
  let fe = -1; for (let i = lines.length - 1; i >= 0; i--) if (lines[i] === 'E' || lines[i] === 'e') { fe = i; break; }
  const footerIdx = fe < 0 ? lines.length : fe;
  let footer = lines.slice(footerIdx);
  if (!footer.includes('E')) footer = ['e', 'E'];
  const scale = conv.scale || 10, dd = `${String(date.getDate()).padStart(2, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${date.getFullYear()}`;
  const header = lines.slice(0, fi).map((l) => {
    if (l.startsWith('V100 ')) l = l.replace(/(o")([^"]*)(")/, `$1${dd}$3`);
    if (l.startsWith('SA"')) l = l.replace(/^SA"[^"]*"/, `SA"${String(jobName).replace(/"/g, '').slice(0, 80)}"`);
    if (l.startsWith('M1 ')) { l = repNum(l, 'L', nat(sheetL > 0 ? sheetL : conv.sheetL / scale, scale)); l = repNum(l, 'B', nat(sheetW > 0 ? sheetW : conv.sheetB / scale, scale)); }
    return l;
  });
  const protos = lines.filter((l) => /^I\d*\s/.test(l)), out = [...header];
  rows.forEach((r, i) => {
    const q = Math.max(1, r.qty | 0), L = nat(r.L, scale), W = nat(r.W, scale);
    let l = protos[i % protos.length].replace(/^I\d+/, `I${i + 1}`).replace(/\bZ"[^"]*"/, `Z"${i + 1}"`);
    l = repNum(l, 'X', i + 1);
    if (conv.upperSDynamic) l = repNum(l, 'S', q, 5);
    l = repNum(repNum(repNum(l, 's', q), 'o', q), 'C', q);
    l = repNum(repNum(repNum(repNum(l, 'L', L), 'B', W), 'H', L), 'W', W);
    out.push(l);
  });
  if (conv.hasLayout) {
    const same = conv.sampleParts.length === rows.length && rows.every((r, i) => { const sp = conv.sampleParts[i]; const sq = sp.s || sp.o || 0; return sp.L === nat(r.L, scale) && sp.B === nat(r.W, scale) && (!sq || sq === Math.max(1, r.qty | 0)); });
    if (!same) throw new Error('The NCR template carries an optimised A0/K0 layout that only fits its original cut list. Generate the HHA instead and let the saw software optimise it.');
    const ls = lines.findIndex((l) => /^(A0|K0) /.test(l));
    if (ls >= 0) out.push(...lines.slice(ls, footerIdx));
  }
  out.push(...footer);
  return (conv.bom ? '﻿' : '') + out.join('\r\n');
}

// ------------------------------------------------------------------ template packages (per machine)
const TPL_KEY = 'profin-cnc-templates';
const readT = () => { try { return JSON.parse(localStorage.getItem(TPL_KEY) || '{}'); } catch { return {}; } };
export const TEMPLATE_LADDER = ['UNVERIFIED', 'TEMPLATE_MATCHED', 'STRUCTURE_VERIFIED', 'MACHINE_TESTED'];
export const loadTemplates = (machine) => ({ machine, files: [], status: 'UNVERIFIED', ...(readT()[machine] || {}) });
export function saveTemplates(pkg) { const all = readT(); all[pkg.machine] = { ...pkg, updated: new Date().toISOString() }; try { localStorage.setItem(TPL_KEY, JSON.stringify(all)); return true; } catch { return false; } }
/** Store a template original byte-for-byte (base64 + SHA-256) and learn what it can generate. */
export function addTemplate(pkg, name, bytes) {
  bytes = toBytes(bytes);
  const an = analyzeSample(name, bytes), { text } = an.binary ? { text: '' } : decodeText(bytes);
  let conv = null, error = '';
  try {
    if (an.format_guess === 'HOLZHER_HHA') conv = { type: 'hha', name, extension: '.hha', eCount: text.split(/\r?\n/).filter((l) => /^E\S*\s/.test(l)).length, status: 'LEARNED_VERIFY_ON_MACHINE' };
    else if (an.format_guess === 'HOLZHER_NCR') conv = learnNCR(text, name);
    else if (an.format_guess === 'XML') conv = learnXML(text, name);
    else if (an.format_guess === 'DELIMITED_TEXT') conv = learnDelimited(text, name);
  } catch (e) { error = e.message; }
  pkg.files = pkg.files.filter((f) => f.name !== name);
  pkg.files.push({ name, size: bytes.length, sha256: an.sha256, format: an.format_guess, b64: b64(bytes), conv, error, saved_at: new Date().toISOString(), read_only_original: true });
  const rec = pkg.files.filter((f) => f.conv).length;
  if (pkg.status !== 'MACHINE_TESTED') pkg.status = rec >= 2 ? 'STRUCTURE_VERIFIED' : rec ? 'TEMPLATE_MATCHED' : 'UNVERIFIED';
  return pkg.files[pkg.files.length - 1];
}
/** Verify stored originals are unchanged (SHA-256). */
export const verifyTemplates = (pkg) => pkg.files.map((f) => ({ name: f.name, ok: sha256(unb64(f.b64)) === f.sha256 }));
const tplText = (f) => decodeText(unb64(f.b64)).text;
/**
 * Files generated from the stored templates for a cut list. Only generatable formats are emitted (learned
 * CSV / XML, HHA, NCR); static or binary originals are never copied into the output.
 * CUT 85: HHA + NCR + Error.txt (copy of the template Error.txt or an empty UTF-8 BOM file).
 */
export function generateFromTemplates(pkg, rows, { jobName = 'PROFIN job', sheetL = 0, sheetW = 0 } = {}) {
  const out = [], errors = [];
  const stem = String(jobName).replace(/[^A-Za-z0-9_.-]+/g, '_').slice(0, 40) || 'job';
  for (const f of pkg.files) {
    if (!f.conv) continue;
    try {
      if (f.conv.type === 'hha') out.push({ name: `${stem}.HHA`, text: writeHHA(tplText(f), rows, jobName) });
      if (f.conv.type === 'ncr') {
        const byMat = new Map(); for (const r of rows) { const k = r.matName || r.mat; (byMat.get(k) || byMat.set(k, []).get(k)).push(r); }
        for (const [mat, rs] of byMat) out.push({ name: `${String(mat).replace(/[^A-Za-z0-9_.-]+/g, '_').slice(0, 40) || 'material'}.ncr`, text: writeNCR(f.conv, tplText(f), rs, { jobName, sheetL, sheetW }) });
      }
      if (f.conv.type === 'xml') out.push({ name: `${stem}${f.conv.extension}`, text: writeXML(f.conv, tplText(f), rows, { jobName }) });
      if (f.conv.type === 'csv') out.push({ name: `${stem}${f.conv.extension}`, text: writeDelimited(f.conv, rows) });
    } catch (e) { errors.push(`${f.name}: ${e.message}`); }
  }
  const hasCut85 = out.some((f) => /\.HHA$/.test(f.name));
  if (hasCut85) {
    const err = pkg.files.find((f) => /^error\.txt$/i.test(f.name));
    out.push({ name: 'Error.txt', text: err ? tplText(err) : '﻿' });
  }
  if (out.length) out.push({ name: 'README_VERIFY.txt', text: `${VERIFY_LEARNED}\r\nTemplates: ${pkg.files.map((f) => `${f.name} (sha256 ${f.sha256.slice(0, 16)}…)`).join(', ')}\r\nStatus: ${pkg.status}\r\n` });
  return { files: out, errors };
}
