// PROFIN production exports — pure string writers (testable in Node).
//   DXF (R12 ASCII) per panel or combined · operations CSV · CNC job JSON · ISO G-code with tool changes
//   Saw / optimiser cut lists in COMPATIBLE-STYLE layouts (Cut Rite PTX-style, Biesse-style OSI XML,
//   HOLZ-HER-style CSV, SCM-style CSV) + boards and barcode maps.
// None of these outputs is certified for any machine: always verify with your machine's post-processor
// or import software before production.

import { materialName, board, appearance } from '../core/materials.js';
import { panelIdentity } from '../modules/nesting.js';
import { panelOutline, holesOf, isEdgeFace, toolById, atcSlot, machineUnit, groupOrder, panelGroups, TOOLS, OP_TYPES, validatePanel, processGroup, machineById, polygonPocketPaths, insetPolygon } from './machining.js';
import { effectiveOps, opFeeds, machineXY, isIdentity, processQueue, QUEUE_HEADER, strategyOf } from './process.js';
import { productionMaterial } from './prodmat.js';
import { sha256, zipStore } from './barcode.js';
import { postFor, renderJob, GENERIC_POST } from './posts.js';

export const VERIFY_NOTE = 'Compatible-style output — verify with your machine\'s post-processor / import software before production.';
const n1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const n3 = (v) => (+v).toFixed(3);
const ascii = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, '?');
export const safeName = (s, max = 60) => ascii(s).replace(/[^A-Za-z0-9_.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, max) || 'part';
const layer = (s) => ascii(s).toUpperCase().replace(/[^A-Z0-9_\-.]/g, '_').slice(0, 80);
const posLabel = (units) => units.map((u) => `P${String(u.pos).padStart(2, '0')}`).join('+').slice(0, 40);
const EXCLUDED = new Set(['Glass', 'Worktop']);

// ------------------------------------------------------------------ DXF (R12 ASCII, mm)
class Dxf {
  constructor() { this.e = []; }
  pair(c, v) { this.e.push(String(c), String(v)); }
  line(ly, x1, y1, x2, y2) { this.pair(0, 'LINE'); this.pair(8, ly); this.pair(10, n3(x1)); this.pair(20, n3(y1)); this.pair(30, 0); this.pair(11, n3(x2)); this.pair(21, n3(y2)); this.pair(31, 0); }
  circle(ly, x, y, r) { this.pair(0, 'CIRCLE'); this.pair(8, ly); this.pair(10, n3(x)); this.pair(20, n3(y)); this.pair(30, 0); this.pair(40, n3(r)); }
  text(ly, x, y, h, s) { this.pair(0, 'TEXT'); this.pair(8, ly); this.pair(10, n3(x)); this.pair(20, n3(y)); this.pair(30, 0); this.pair(40, n3(h)); this.pair(1, ascii(s)); }
  poly(ly, pts, ox = 0, oy = 0) { pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; this.line(ly, p[0] + ox, p[1] + oy, q[0] + ox, q[1] + oy); }); }
  rect(ly, x, y, w, h) { this.poly(ly, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]); }
  toString() {
    return ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC',
      '0', 'SECTION', '2', 'ENTITIES', ...this.e, '0', 'ENDSEC', '0', 'EOF', ''].join('\r\n');
  }
}

/** Draw one panel (TOP/BOTTOM ops on the main sheet, edge-face ops as separate L×T / W×T sheets below). */
function drawPanel(D, P, { ox = 0, oy = 0, label = '' } = {}) {
  for (const lp of panelOutline(P)) D.poly('PANEL_OUTLINE', lp, ox, oy);
  for (const op of P.ops) {
    if (isEdgeFace(op.face)) continue;
    if (op.kind === 'DRILL') {
      const ly = layer(`${op.type}_D${n1(op.dia)}_Z${n1(op.through ? P.T : op.depth)}_${op.face}`);
      for (const [x, y] of holesOf(op)) D.circle(ly, x + ox, y + oy, op.dia / 2);
    } else if (op.kind === 'LINE') {
      const ly = layer(`${op.type}_W${n1(op.width)}_Z${n1(op.depth)}_${op.face}`);
      const ex = op.axis === 'X' ? op.x + op.length : op.x, ey = op.axis === 'Y' ? op.y + op.length : op.y;
      D.line(ly, op.x + ox, op.y + oy, ex + ox, ey + oy);
    } else if (op.kind === 'RECT' && op.type !== 'GOLA_NOTCH') {
      D.poly(layer(`${op.type}_Z${n1(op.depth)}_${op.face}`), [[op.x, op.y], [op.x + op.w, op.y], [op.x + op.w, op.y + op.h], [op.x, op.y + op.h]], ox, oy);
    } else if (op.kind === 'PATH' && op.points?.length > 1) {
      const ly = layer(`${op.type}_${strategyOf(op)}_W${n1(op.width || 0)}_Z${n1(op.depth)}_${op.face}`), pts = op.points;
      for (let i = 0; i < pts.length - (op.closed ? 0 : 1); i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; D.line(ly, a[0] + ox, a[1] + oy, b[0] + ox, b[1] + oy); }
      if (op.island) D.poly(`${ly}_ISLAND`, op.island, ox, oy);
    }
  }
  if (label) D.text('INFO', ox + 10, oy + 10, Math.max(6, Math.min(24, P.W * 0.05)), label);
  // edge faces
  let cy = oy - 40;
  for (const face of ['FRONT', 'BACK', 'LEFT', 'RIGHT']) {
    const ops = P.ops.filter((o) => o.face === face);
    if (!ops.length) continue;
    const span = face === 'LEFT' || face === 'RIGHT' ? P.W : P.L;
    cy -= P.T;
    D.poly(`PANEL_${face}_OUTLINE`, [[0, 0], [span, 0], [span, P.T], [0, P.T]], ox, cy);
    D.text('INFO', ox, cy + P.T + 4, 6, `FACE ${face}`);
    for (const op of ops) {
      // edge slot (biscuit): a line along the edge at its thickness position
      if (op.kind === 'LINE') { D.line(layer(`${op.type}_${face}_W${n1(op.width)}_Z${n1(op.depth)}`), op.x + ox, op.y + cy, op.x + op.length + ox, op.y + cy); continue; }
      for (const [x, y] of holesOf(op)) D.circle(layer(`${op.type}_${face}_Z${n1(op.depth)}`), x + ox, y + cy, op.dia / 2);
    }
    cy -= 30;
  }
  return oy - cy;
}

const panelLabel = (g) => `${posLabel(g.units)} ${g.panel.code} ${g.panel.L}x${g.panel.W}x${g.panel.T} Q${g.units.length}`;

/** One DXF per unique machined panel: [{ name, text }]. */
export function dxfPerPanel(job) {
  return panelGroups(job).filter((g) => !EXCLUDED.has(g.panel.role)).map((g) => {
    const D = new Dxf();
    drawPanel(D, g.panel, { label: panelLabel(g) });
    return { name: `${safeName(posLabel(g.units))}_${safeName(g.unit.name, 30)}_${safeName(g.panel.code, 30)}${g.units.length > 1 ? `_x${g.units.length}` : ''}.dxf`, text: D.toString(), group: g };
  });
}

/** One DXF per face that carries operations (`<stem>_FACE_<FACE>.dxf`) + FACE_DXF_MAP.csv. */
export function faceDxfs(job) {
  const files = [], map = [['BARCODE', 'PART_ID', 'PART_CODE', 'FACE', 'OPERATIONS', 'DXF_FILE']];
  for (const g of panelGroups(job)) {
    const P = g.panel;
    if (EXCLUDED.has(P.role)) continue;
    const id = g.unit.ids[P.code] || {}, stem = `${safeName(posLabel(g.units))}_${safeName(g.unit.name, 30)}_${safeName(P.code, 30)}`;
    for (const face of ['TOP', 'BOTTOM', 'LEFT', 'RIGHT', 'FRONT', 'BACK']) {
      const ops = P.ops.filter((o) => o.face === face);
      if (!ops.length) continue;
      const D = new Dxf(), edge = isEdgeFace(face), [w, h] = edge ? [face === 'LEFT' || face === 'RIGHT' ? P.W : P.L, P.T] : [P.L, P.W];
      if (edge) D.poly(`PANEL_${face}_OUTLINE`, [[0, 0], [w, 0], [w, h], [0, h]]); else for (const lp of panelOutline(P)) D.poly(`PANEL_${face}_OUTLINE`, lp);
      for (const op of ops) {
        if (op.kind === 'DRILL') for (const [x, y] of holesOf(op)) D.circle(layer(`${op.type}_${face}_D${n1(op.dia)}_Z${n1(op.through ? P.T : op.depth)}`), x, y, op.dia / 2);
        else if (op.kind === 'LINE') D.line(layer(`${op.type}_${face}_W${n1(op.width)}_Z${n1(op.depth)}`), op.x, op.y, op.axis === 'X' ? op.x + op.length : op.x, op.axis === 'Y' ? op.y + op.length : op.y);
        else if (op.kind === 'RECT' && op.type !== 'GOLA_NOTCH') D.poly(layer(`${op.type}_${face}_Z${n1(op.depth)}`), [[op.x, op.y], [op.x + op.w, op.y], [op.x + op.w, op.y + op.h], [op.x, op.y + op.h]]);
        else if (op.kind === 'PATH' && op.points?.length > 1) { const ly = layer(`${op.type}_${face}_W${n1(op.width || 0)}_Z${n1(op.depth)}`); op.points.forEach((a, i) => { if (i < op.points.length - 1 || op.closed) { const b = op.points[(i + 1) % op.points.length]; D.line(ly, a[0], a[1], b[0], b[1]); } }); }
      }
      D.text('INFO', 2, h + 6, 6, `${P.code} FACE ${face}`);
      const name = `${stem}_FACE_${face}.dxf`;
      files.push({ name, text: D.toString() });
      map.push([id.barcode, id.partId, P.code, face, ops.length, name]);
    }
  }
  return { files, map: csvRows(map) };
}

/** All panels on one drawing, side by side with a 250 mm gap (sheets of edge faces below each panel). */
export function dxfCombined(job) {
  const D = new Dxf();
  let x = 0;
  for (const g of panelGroups(job)) {
    if (EXCLUDED.has(g.panel.role)) continue;
    drawPanel(D, g.panel, { ox: x, label: panelLabel(g) });
    D.text('INFO', x, g.panel.W + 20, 18, `${g.unit.label} - ${g.panel.name}`);
    x += g.panel.L + 250;
  }
  return D.toString();
}

// ------------------------------------------------------------------ CSV helpers
const csvRows = (rows, sep = ',') => rows.map((r) => r.map((v) => { const s = String(v ?? ''); return s.includes(sep) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(sep)).join('\r\n') + '\r\n';
const BOM = '﻿';

/** Operation CSV — 30 columns, one row per operation of every physical panel. */
export const OPS_CSV_HEADER = ['PART_ID', 'PART_CODE', 'BARCODE', 'OPERATION_ID', 'FEATURE_ID', 'CONNECTION_ID', 'CONNECTION_GROUP', 'CONNECTION_ROLE', 'RECIPE_ID', 'HARDWARE_CODE', 'TYPE', 'FACE', 'X_MM', 'Y_MM', 'DEPTH_MM', 'START_DEPTH_MM', 'DIAMETER_MM', 'WIDTH_MM', 'HEIGHT_MM', 'LENGTH_MM', 'COUNT', 'PITCH_MM', 'AXIS', 'TOOL_ID', 'MACHINE_TOOL_ID', 'TOOL_STRATEGY', 'FRONT_MODEL_CODE', 'FRONT_FEATURE', 'CLOSED', 'PATH_POINTS'];
export function opsCSV(job) {
  const rows = [OPS_CSV_HEADER];
  for (const u of job.units) for (const P of u.panels) {
    const id = u.ids[P.code] || {};
    for (const op of P.ops) rows.push([id.partId, `P${u.pos}-${P.code}`, id.barcode, op.id, op.feature || (op.link ? `FT-${op.link.slice(3, 13)}` : ''), op.link || '', op.link ? `CG-${op.link.slice(3, 11)}` : '', op.role || '', op.recipe || '', op.handle || '', op.type, op.face,
      op.x, op.y, op.depth, op.startDepth || 0, op.dia ?? '', op.width ?? op.w ?? '', op.h ?? '', op.length ?? '', op.count ?? '', op.pitch ?? '', op.axis ?? '', op.tool, atcSlot(op.tool, job.machine) || op.tool, strategyOf(op), op.style || '', op.style ? op.type : '', op.kind === 'PATH' ? (op.closed ? 1 : 0) : '', op.points?.length || 0]);
  }
  return csvRows(rows);
}

// ------------------------------------------------------------------ cut-list rows (saw formats)
/** One row per cut-list line per unit (identical panels in a unit grouped), excluding glass and worktops. */
export function cutRows(job) {
  const rows = [];
  for (const u of job.units) for (const part of u.data.parts) {
    if (EXCLUDED.has(part.role)) continue;
    const id = u.ids[(part.codes || [part.code])[0]] || {};
    const pm = productionMaterial(job, part), b = board(pm.mat);
    rows.push({ pos: u.pos, unit: u.name, unitLabel: u.label, code: part.code, name: part.name, role: part.role, L: part.L, W: part.W, T: pm.T, qty: part.qty, mat: pm.mat, matName: pm.matName, decor: pm.decor, machineMat: pm.machineMat, sourceMat: pm.sourceMat, real: pm.real, edges: part.edges || {}, grain: b?.grain ? 1 : 0, sheetL: b?.sheetL || 2800, sheetW: b?.sheetW || 2070, base: id.base, codes: part.codes || [part.code], identity: panelIdentity(pm.mat, pm.T, pm) });
  }
  return rows;
}
const banded = (e) => e && e !== '-' && e !== 'none';
// one material per physical board (same decor / finish / thickness, or the same machine material in REAL mode)
const matKey = (r) => r.identity || `${r.mat}|${r.T}`;
function materials(rows) {
  const m = new Map();
  for (const r of rows) { const k = matKey(r); const e = m.get(k) || m.set(k, { identity: r.identity, mat: r.mat, matName: r.matName, decor: r.decor, machineMat: r.machineMat, T: r.T, grain: r.grain, sheetL: r.sheetL, sheetW: r.sheetW, pieces: 0, area: 0 }).get(k); e.pieces += r.qty; e.area += (r.L * r.W * r.qty) / 1e6; }
  return [...m.values()];
}
const code = (s, max = 50) => ascii(s).toUpperCase().replace(/[^A-Z0-9_\-.]/g, '_').slice(0, max);

/** Cut Rite PTX-style cut list (HEADER 1.06 / JOBS / PARTS_REQ / BOARDS / MATERIALS, CRLF). */
export function ptxCutList(job, { kerf = 4.4, trim = 10, customer = '' } = {}) {
  const rows = cutRows(job), mats = materials(rows);
  const d = new Date(), dd = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  const mIdx = (r) => mats.findIndex((m) => matKey(m) === matKey(r)) + 1;
  const mcode = (m, i) => `${code(`${m.mat}_T${m.T}`, 44)}_${String(i).padStart(2, '0')}`;
  const lines = [
    ['HEADER', '1.06', ascii(job.project).slice(0, 25), 0, 0, 1],
    ['JOBS', 1, code(job.project, 20), ascii(job.project).slice(0, 40), dd, dd, ascii(customer), 0, '', '', 0, '0.0'],
    ...rows.map((r, i) => ['PARTS_REQ', 1, i + 1, code(`P${r.pos}-${r.code}`), mIdx(r), n1(r.L), n1(r.W), r.qty, 0, 0, r.grain, r.qty, 0, 0, 0]),
    ...mats.map((m, i) => ['BOARDS', 1, i + 1, code(`${m.mat}_${m.sheetL}X${m.sheetW}`), i + 1, m.sheetL, m.sheetW, 99999, 0, '0.0', 0, 'PROFIN', '', m.grain, 0, '', '']),
    ...mats.map((m, i) => ['MATERIALS', 1, i + 1, mcode(m, i + 1), ascii(m.matName).slice(0, 40), m.T, 1, kerf, kerf, trim, '0.0', trim, '0.0', '0.0', trim, '0.0', 4, 1, 1, 0, '', m.grain, '', '0.0']),
  ];
  return lines.map((l) => l.map((v) => String(v).replace(/,/g, ' ')).join(',')).join('\r\n') + '\r\n';
}

const xa = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
/** Biesse-style OSI cut list XML (a cut list for the optimiser — not an executable machine program). */
export function biesseCutListXML(job, { kerf = 4.4, trim = 10 } = {}) {
  const rows = cutRows(job), mats = materials(rows);
  const mi = (r) => mats.findIndex((m) => matKey(m) === matKey(r)) + 1;
  const ec = (e) => `${banded(e.L1) ? 1 : ''}${banded(e.L2) ? 2 : ''}${banded(e.W1) ? 3 : ''}${banded(e.W2) ? 4 : ''}`;
  const out = ['<?xml version="1.0" encoding="UTF-8"?>', `<!-- PROFIN Studio: Biesse-style OSI cut list. ${xa(VERIFY_NOTE)} Not an executable program. -->`,
    '<BiesseCutList Version="3.0" Interface="OSI" Mode="CUTLIST" Units="mm">',
    `  <Project Name="${xa(job.project)}" Date="${job.generatedAt.slice(0, 10)}" Source="PROFIN Studio"/>`,
    `  <Parameters Kerf="${kerf}" Trim="${trim}"/>`, '  <Boards>',
    ...mats.map((m, i) => `    <Board id="${i + 1}" Code="${xa(code(`${m.mat}_${m.sheetL}X${m.sheetW}`))}" L="${m.sheetL}" W="${m.sheetW}" Thickness="${m.T}" MatNo="${i + 1}" MatCode="${xa(code(m.mat))}" MatDesc="${xa(m.matName)}"/>`),
    '  </Boards>', '  <Pieces>',
    ...rows.map((r, i) => {
      const e = r.edges;
      return `    <Piece N="${i + 1}" id="${i + 1}" PartNo="${xa(code(`P${r.pos}-${r.code}`))}" IDesc="${xa(r.name)}" L="${n1(r.L)}" W="${n1(r.W)}" Thickness="${r.T}" Q="${r.qty}" MinQ="${r.qty}" MatNo="${mi(r)}" MatCode="${xa(code(r.mat))}" MatDesc="${xa(r.matName)}" Grain="${r.grain}" CabCode="${xa(r.unit)}" Desc1="${xa(r.unitLabel)}" Desc2="P${r.pos}" DrillCode="${xa(r.base || '')}" EdgingCode="${ec(e)}" MatEdgeUp="${xa(banded(e.L1) ? e.L1 : '')}" MatEdgeLo="${xa(banded(e.L2) ? e.L2 : '')}" MatEdgeL="${xa(banded(e.W1) ? e.W1 : '')}" MatEdgeR="${xa(banded(e.W2) ? e.W2 : '')}" TypEdgeUp="${banded(e.L1) ? 1 : 0}" TypEdgeLo="${banded(e.L2) ? 1 : 0}" TypEdgeL="${banded(e.W1) ? 1 : 0}" TypEdgeR="${banded(e.W2) ? 1 : 0}"/>`;
    }),
    '  </Pieces>', '</BiesseCutList>', ''];
  return out.join('\r\n');
}

/** HOLZ-HER-style optimiser CSV (ARTICLE;DESCRIPTION;LENGTH;WIDTH;QTY;MATERIAL;THICKNESS;GRAIN). */
export const holzherCSV = (job) => BOM + csvRows([['ARTICLE', 'DESCRIPTION', 'LENGTH', 'WIDTH', 'QTY', 'MATERIAL', 'THICKNESS', 'GRAIN'],
  ...cutRows(job).map((r) => [code(`P${r.pos}-${r.code}`), ascii(r.name), n1(r.L), n1(r.W), r.qty, ascii(r.matName), r.T, r.grain])], ';');
/** SCM-style optimiser CSV (PART_CODE;LENGTH;WIDTH;QTY;MATERIAL;THICKNESS;GRAIN;PART_NAME). */
export const scmCSV = (job) => BOM + csvRows([['PART_CODE', 'LENGTH', 'WIDTH', 'QTY', 'MATERIAL', 'THICKNESS', 'GRAIN', 'PART_NAME'],
  ...cutRows(job).map((r) => [code(`P${r.pos}-${r.code}`), n1(r.L), n1(r.W), r.qty, ascii(r.matName), r.T, r.grain, ascii(r.name)])], ';');
/** Boards summary for the saw. */
export const boardsCSV = (job, { kerf = 4.4, trim = 10 } = {}) => BOM + csvRows([['MATERIAL', 'DECOR', 'THICKNESS', 'SHEET_LENGTH', 'SHEET_WIDTH', 'KERF', 'TRIM', 'PIECES', 'NET_AREA_M2', 'MACHINE_MATERIAL'],
  ...materials(cutRows(job)).map((m) => [m.mat, m.decor || m.matName, m.T, m.sheetL, m.sheetW, kerf, trim, m.pieces, m.area.toFixed(3), m.machineMat || ''])], ';');
/** One line per physical panel copy. */
export function barcodeMapCSV(job) {
  const rows = [['BARCODE_ID', 'BARCODE_PREFIX', 'POSITION', 'CABINET', 'PART_CODE', 'PART_NAME', 'COPY', 'QTY', 'MATERIAL', 'DECOR', 'LENGTH_MM', 'WIDTH_MM', 'THICKNESS_MM', 'PART_ID', 'OPERATIONS', 'MACHINE_MATERIAL']];
  for (const u of job.units) for (const P of u.panels) {
    if (EXCLUDED.has(P.role)) continue;
    const id = u.ids[P.code] || {};
    const pm = productionMaterial(job, P);
    rows.push([id.barcode, id.base, u.pos, u.name, P.code, P.name, id.copy, id.qty, pm.mat, pm.decor, P.L, P.W, pm.T, id.partId, P.ops.length, pm.machineMat]);
  }
  return BOM + csvRows(rows, ';');
}


// ------------------------------------------------------------------ production lists (cut list data, BOM, summary, requirements, nesting)
const bandT = (b) => (banded(b) ? parseFloat(String(b).replace(',', '.')) || '' : '');
const edgeM = (r) => ((banded(r.edges.L1) ? r.L : 0) + (banded(r.edges.L2) ? r.L : 0) + (banded(r.edges.W1) ? r.W : 0) + (banded(r.edges.W2) ? r.W : 0)) * r.qty / 1000;
const isProfile = (role) => /Gola|Profile/i.test(role || '');
const opsSig = (ops = []) => [...ops.reduce((m, o) => m.set(o.type, (m.get(o.type) || 0) + (o.kind === 'DRILL' ? o.count || 1 : 1)), new Map())].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join(';');

/**
 * Cut-list data: every panel line of every unit (1-based position) with its production material, edges and
 * the CNC operations of that panel merged in, followed by the unit's hardware lines (not nestable).
 */
export function cutListData(job) {
  const rows = [];
  for (const u of job.units) {
    for (const part of u.data.parts) {
      const codes = part.codes || [part.code], id = u.ids[codes[0]] || {}, P0 = u.panels.find((p) => p.code === codes[0]);
      const pm = productionMaterial(job, part), b = board(pm.mat);
      const r = { kind: 'PANEL', pos: u.pos, unit: u.name, unitLabel: u.label, base: id.base || '', code: part.code, name: part.name, role: part.role, L: part.L, W: part.W, T: pm.T, qty: part.qty, mat: pm.mat, decor: pm.decor, machineMat: pm.machineMat, color: appearance(pm.mat)?.color || '', edges: part.edges || {}, grain: part.grain || (b?.grain ? 'length' : ''), changed: !!u.spec?.overrides?.[part.code], nestable: !EXCLUDED.has(part.role) && !isProfile(part.role), ops: P0?.ops || [], note: part.note || '', identity: panelIdentity(pm.mat, pm.T, pm), prodClass: pm.prodClass || '' };
      r.edgeM = edgeM(r);
      rows.push(r);
    }
    for (const h of u.data.hardware || []) rows.push({ kind: 'HARDWARE', pos: u.pos, unit: u.name, unitLabel: u.label, base: '', code: h.code, name: h.name, role: 'Hardware', L: '', W: '', T: '', qty: h.qty, qtyUnit: h.unit, mat: '', decor: '', machineMat: '', color: '', edges: {}, grain: '', changed: false, nestable: false, ops: [], edgeM: 0 });
  }
  return rows;
}
const edgeCols = (r) => [banded(r.edges.L2) ? r.edges.L2 : '', banded(r.edges.L1) ? r.edges.L1 : '', banded(r.edges.W1) ? r.edges.W1 : '', banded(r.edges.W2) ? r.edges.W2 : ''];
const edgeMat = (r) => (['L1', 'L2', 'W1', 'W2'].some((k) => banded(r.edges[k])) ? r.decor : '');
const edgeThk = (r) => bandT(['L1', 'L2', 'W1', 'W2'].map((k) => r.edges[k]).find(banded));

/** Cut list CSV: all lines incl. hardware, with barcode prefix, edges, grain, changed flag and the CNC operations. */
export const CUTLIST_HEADER = ['Pos', 'Unit', 'Barcode prefix', 'Code', 'Part', 'Role', 'Length', 'Width', 'Thickness', 'Qty', 'Material', 'Decor', 'Material code', 'Colour', 'Edge top', 'Edge bottom', 'Edge left', 'Edge right', 'Edge material', 'Edge thickness', 'Edge m', 'Grain', 'Changed', 'CNC operations'];
export const cutListCSV = (job) => BOM + csvRows([CUTLIST_HEADER, ...cutListData(job).map((r) => [r.pos, r.unit, r.base, r.code, r.name, r.role, r.L, r.W, r.T, r.qtyUnit ? `${r.qty}` : r.qty, r.kind === 'PANEL' ? r.machineMat || r.decor : '', r.decor, r.mat, r.color, ...edgeCols(r), edgeMat(r), edgeThk(r), r.edgeM ? r.edgeM.toFixed(2) : '', r.grain, r.changed ? 'YES' : '', opsSig(r.ops)])]);

/** BOM CSV: panels and profiles grouped by type, material, decor, material code, colour and thickness. */
export function bomCSV(job) {
  const m = new Map();
  for (const r of cutListData(job)) {
    if (r.kind !== 'PANEL') continue;
    const type = isProfile(r.role) ? 'PROFILE' : 'PANEL', k = [type, r.identity].join('|');
    const e = m.get(k) || m.set(k, { type, mat: r.machineMat || r.decor, decor: r.decor, code: r.mat, color: r.color, T: r.T, pieces: 0, area: 0, len: 0, edge: 0 }).get(k);
    e.pieces += r.qty; e.edge += r.edgeM;
    if (type === 'PROFILE') e.len += (r.L * r.qty) / 1000; else e.area += (r.L * r.W * r.qty) / 1e6;
  }
  for (const u of job.units) for (const h of u.data.hardware || []) if (h.unit === 'm' && /^GP-/.test(h.code)) {
    const k = `PROFILE|${h.code}`, e = m.get(k) || m.set(k, { type: 'PROFILE', mat: h.name, decor: '', code: h.code, color: '', T: '', pieces: 0, area: 0, len: 0, edge: 0 }).get(k);
    e.len += h.qty;
  }
  return BOM + csvRows([['Type', 'Material', 'Decor', 'Material code', 'Colour', 'Thickness mm', 'Pieces', 'Area m2', 'Profile length m', 'Edge banding m'],
    ...[...m.values()].map((e) => [e.type, e.mat, e.decor, e.code, e.color, e.T, e.pieces || '', e.area ? e.area.toFixed(3) : '', e.len ? e.len.toFixed(2) : '', e.edge ? e.edge.toFixed(2) : ''])]);
}

/** Summary cut list: identical parts merged (size, material, grain, edges, operations) across all units. */
export function summaryRows(job) {
  const m = new Map();
  for (const r of cutListData(job)) {
    if (r.kind !== 'PANEL' || !r.nestable) continue;
    const e4 = edgeCols(r), k = [n1(r.L), n1(r.W), n1(r.T), r.identity, r.mat, String(r.grain).toLowerCase(), ...e4, edgeMat(r), edgeThk(r), opsSig(r.ops)].join('|');
    const g = m.get(k) || m.set(k, { ...r, qty: 0, names: new Set(), roles: new Set(), positions: new Set(), codes: new Set() }).get(k);
    g.qty += r.qty; g.names.add(r.name); g.roles.add(r.role); g.positions.add(`P${r.pos}`); g.codes.add(r.code);
  }
  const label = (g) => {
    if (g.roles.has('SideLeft') && g.roles.has('SideRight') && g.roles.size === 2) return 'Left / right side';
    const n = [...g.names];
    return n.length <= 3 ? n.join(' / ') : `${n.slice(0, 3).join(' / ')} +${n.length - 3} more`;
  };
  return [...m.values()].sort((a, b) => String(a.mat).localeCompare(String(b.mat)) || String(a.decor).localeCompare(String(b.decor)) || a.T - b.T || b.L - a.L || b.W - a.W)
    .map((g) => ({ ...g, label: label(g), positions: [...g.positions], codes: [...g.codes], roles: [...g.roles] }));
}
export const summaryCSV = (job) => BOM + csvRows([['#', 'Length mm', 'Width mm', 'Thickness mm', 'Qty', 'Part / roles', 'Material', 'Decor', 'Material code', 'Grain', 'Edge top', 'Edge bottom', 'Edge left', 'Edge right', 'Positions', 'Codes'],
  ...summaryRows(job).map((g, i) => [i + 1, g.L, g.W, g.T, g.qty, g.label, g.machineMat || g.decor, g.decor, g.mat, g.grain, ...edgeCols(g), g.positions.join(' '), g.codes.join(' ')])]);

/**
 * Production requirements: panels per physical board (pieces, net m²), edge banding per band and decor (m),
 * hardware (qty), handleless profiles (m) and — with a nesting export — the sheets to buy per group.
 */
export function requirements(job, nest = null) {
  const panels = new Map(), edges = new Map(), hardware = new Map(), profiles = new Map();
  for (const r of cutListData(job)) {
    if (r.kind === 'HARDWARE') {
      const prof = r.qtyUnit === 'm' && /^GP-/.test(r.code), map = prof ? profiles : hardware;
      const e = map.get(r.code) || map.set(r.code, { code: r.code, name: r.name, qty: 0, unit: r.qtyUnit || 'pcs' }).get(r.code);
      e.qty = Math.round((e.qty + r.qty) * 100) / 100;
      continue;
    }
    if (EXCLUDED.has(r.role)) continue;
    const p = panels.get(r.identity) || panels.set(r.identity, { material: r.machineMat || r.decor, decor: r.decor, code: r.mat, color: r.color, T: r.T, cls: r.prodClass, pieces: 0, area: 0 }).get(r.identity);
    p.pieces += r.qty; p.area += (r.L * r.W * r.qty) / 1e6;
    for (const k of ['L1', 'L2', 'W1', 'W2']) if (banded(r.edges[k])) {
      const ek = `${r.edges[k]}|${r.decor}`, e = edges.get(ek) || edges.set(ek, { band: r.edges[k], decor: r.decor, T: bandT(r.edges[k]), metres: 0 }).get(ek);
      e.metres += ((k[0] === 'L' ? r.L : r.W) * r.qty) / 1000;
    }
  }
  const hw = [...hardware.values()], cnt = (re) => hw.filter((h) => re.test(h.code)).reduce((a, h) => a + h.qty, 0);
  const P = [...panels.values()], E = [...edges.values()], G = [...profiles.values()];
  return {
    panels: P, edges: E, hardware: hw, profiles: G, stock: nest?.stock || [],
    totals: { panel_pieces: P.reduce((a, p) => a + p.pieces, 0), panel_net_area_m2: P.reduce((a, p) => a + p.area, 0), edge_m: E.reduce((a, e) => a + e.metres, 0), profile_m: G.reduce((a, g) => a + g.qty, 0),
      hinges: cnt(/^HG-(?!PLATE|FOLD)/), handles: cnt(/^PH-/), runners: cnt(/^RN-(?!SPACER)/), legs: cnt(/^LG-/), mechanisms: cnt(/^LF-/), sheets: (nest?.stock || []).reduce((a, s) => a + s.sheets, 0) },
  };
}
export function requirementsCSV(job, nest = null) {
  const R = requirements(job, nest), f = (v, d = 2) => (+v).toFixed(d);
  return BOM + csvRows([['SECTION', 'ROLE / CATEGORY', 'CODE', 'NAME / MATERIAL', 'DECOR', 'THICKNESS_MM', 'QTY', 'UNIT', 'VALUE'],
    ...R.panels.map((p) => ['PANELS', 'Board', p.code, p.material, p.decor, p.T, p.pieces, 'pcs', `${f(p.area, 3)} m2`]),
    ...R.edges.map((e) => ['EDGE_BANDING', 'Edge band', e.band, e.band, e.decor, e.T, f(e.metres), 'm', `${f(e.metres * 1.1)} m incl. 10 %`]),
    ...R.hardware.map((h) => ['HARDWARE', 'Hardware', h.code, h.name, '', '', h.qty, h.unit, '']),
    ...R.profiles.map((g) => ['PROFILES', 'Handleless profile', g.code, g.name, '', '', f(g.qty), 'm', '']),
    ...R.stock.map((s) => ['NESTING_STOCK', 'Sheets', s.material, s.group, s.decor, s.thickness_mm, s.sheets, `sheets ${s.sheet_w_mm}x${s.sheet_h_mm}`, `net ${f(s.net_area_m2, 3)} / stock ${f(s.stock_area_m2, 3)} m2, yield ${s.yield_pct} %, waste ${s.waste_pct} %`]),
    ['TOTALS', 'Panels', '', '', '', '', R.totals.panel_pieces, 'pcs', `${f(R.totals.panel_net_area_m2, 3)} m2`], ['TOTALS', 'Edge banding', '', '', '', '', f(R.totals.edge_m), 'm', ''],
    ['TOTALS', 'Hinges / handles / runners / legs / mechanisms', '', '', '', '', `${R.totals.hinges} / ${R.totals.handles} / ${R.totals.runners} / ${R.totals.legs} / ${R.totals.mechanisms}`, 'pcs', ''],
    ...(R.stock.length ? [['TOTALS', 'Sheets', '', '', '', '', R.totals.sheets, 'sheets', '']] : [])]);
}

/** Nesting CSV: one line per placed piece, straight from the nesting export. */
export const NESTING_HEADER = ['Project ID', 'Unit / pos.', 'Group', 'Sheet', 'Cut order', 'Part', 'Copy', 'X mm', 'Y mm', 'Length mm', 'Width mm', 'Turned (YES/NO)', 'Rotation deg', 'Grain set by hand', 'Material', 'Decor', 'Machine material', 'Colour', 'Thickness', 'Edge top', 'Edge bottom', 'Edge left', 'Edge right', 'Algorithm', 'Strategy', 'Order', 'Sheet L mm', 'Sheet W mm', 'Stock source', 'Kerf mm', 'Trim left', 'Trim right', 'Trim top', 'Trim bottom', 'Optimisation level', 'Objective', 'Preferred direction'];
export const nestingCSV = (nx) => BOM + csvRows([NESTING_HEADER, ...nx.placements.map((p) => [p.project_id, p.cabinet, p.group, p.sheet, p.cut_order, p.label, p.copy, p.x, p.y, p.w, p.h, p.rot ? 'YES' : 'NO', p.rotation_deg, p.grain_override ? 'YES' : 'NO', p.mat, p.decor, p.machine_material, p.color, p.thickness, p.edge.top, p.edge.bottom, p.edge.left, p.edge.right, p.algorithm, p.strategy, p.order, p.sheetW, p.sheetH, p.stock_source, p.kerf, p.trim_left, p.trim_right, p.trim_top, p.trim_bottom, p.optimization_level, p.objective, p.preferred_direction])]);

/** Nesting layout DXF: sheets side by side (250 mm gap) on SHEET, pieces on PART, texts on INFO; LF line ends. */
export function nestingDXF(nx) {
  const e = [], P = (c, v) => e.push(String(c), String(v));
  const line = (ly, x1, y1, x2, y2) => { P(0, 'LINE'); P(8, ly); P(10, n3(x1)); P(20, n3(y1)); P(30, '0.000'); P(11, n3(x2)); P(21, n3(y2)); P(31, '0.000'); };
  const box = (ly, x, y, w, h) => { line(ly, x, y, x + w, y); line(ly, x + w, y, x + w, y + h); line(ly, x + w, y + h, x, y + h); line(ly, x, y + h, x, y); };
  const text = (x, y, h, s) => { P(0, 'TEXT'); P(8, 'INFO'); P(10, n3(x)); P(20, n3(y)); P(30, '0.000'); P(40, n3(h)); P(1, ascii(s)); };
  const sheets = new Map();
  for (const p of nx.placements) { const k = `${p.group_key}|${p.sheet}`; (sheets.get(k) || sheets.set(k, { p0: p, items: [] }).get(k)).items.push(p); }
  let ox = 0;
  for (const { p0, items } of sheets.values()) {
    const W = p0.sheetW, H = p0.sheetH;
    box('SHEET', ox, 0, W, H);
    P(0, 'TEXT'); P(8, 'SHEET'); P(10, n3(ox)); P(20, n3(H + 35)); P(30, '0.000'); P(40, n3(24)); P(1, ascii(`${p0.group} ${p0.thickness} mm | Sheet ${p0.sheet} | ${W}x${H} | ${p0.stock_source}`));
    for (const p of items) {
      const y = H - p.y - p.h; // sheet y runs down on screen, up in the DXF
      box('PART', ox + p.x, y, p.w, p.h);
      text(ox + p.x + 8, y + Math.max(p.h * 0.45, 18), Math.max(18, Math.min(38, p.h * 0.08)), `${p.cut_order} ${p.label} ${Math.round(p.length)}x${Math.round(p.width)}${p.rot ? ' R90' : ''}`);
    }
    ox += W + 250;
  }
  return ['0', 'SECTION', '2', 'HEADER', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...e, '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
}

/**
 * Part outline DXFs for saws / nesting software. Batch (no header): one file per physical copy
 * `0001_<code>_01.dxf`, LWPOLYLINE on PANEL + "<code> <L>x<W>". Machine parts: $INSUNITS (4 mm / 1 inch,
 * values ÷ 25.4), label with Q<n>, one file per line or exploded per copy.
 */
export function partDxfs(job, { variant = 'batch', units = 'mm', explode = true } = {}) {
  const k = units === 'inch' ? 1 / 25.4 : 1, out = [];
  let n = 0;
  const f = (v) => (v * k).toFixed(3);
  for (const r of cutRows(job)) {
    const copies = variant === 'batch' || explode ? r.qty : 1;
    for (let c = 1; c <= copies; c++) {
      n++;
      const label = variant === 'batch' ? `${r.code} ${n1(r.L)}x${n1(r.W)}` : `${r.code} ${n1(r.L)}x${n1(r.W)} Q${variant === 'batch' || explode ? 1 : r.qty}`;
      const e = ['0', 'LWPOLYLINE', '8', 'PANEL', '90', '4', '70', '1', ...[[0, 0], [r.L, 0], [r.L, r.W], [0, r.W]].flatMap(([x, y]) => ['10', f(x), '20', f(y)]),
        '0', 'TEXT', '8', 'INFO', '10', f(10), '20', f(10), '30', '0.000', '40', f(8), '1', ascii(`P${r.pos} ${label}`)];
      const head = variant === 'batch' ? [] : ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', units === 'inch' ? '1' : '4', '0', 'ENDSEC'];
      out.push({ name: `${String(n).padStart(4, '0')}_${safeName(`P${r.pos}-${r.code}`, 40)}_${String(c).padStart(2, '0')}.dxf`, text: [...head, '0', 'SECTION', '2', 'ENTITIES', ...e, '0', 'ENDSEC', '0', 'EOF', ''].join('\r\n') });
    }
  }
  return out;
}
// ------------------------------------------------------------------ CNC job JSON
export function jobJSON(job) {
  const used = new Set();
  const parts = [];
  for (const u of job.units) for (const P of u.panels) {
    if (EXCLUDED.has(P.role)) continue;
    const id = u.ids[P.code] || {};
    for (const op of P.ops) used.add(op.tool);
    parts.push({
      position: u.pos, cabinet: u.name, cabinet_label: u.label, part_id: id.partId, part_code: P.code, name: P.name, role: P.role,
      barcode_prefix: id.base, piece_barcodes: [id.barcode], copy: id.copy, copies_in_unit: id.qty,
      dimensions_mm: [P.L, P.W, P.T], material: P.mat, material_name: materialName(P.mat), production_material: (({ mat, T, machineMat, real }) => ({ material: mat, thickness: T, machine_material: machineMat, real }))(productionMaterial(job, P)), edge: P.edges, grain: board(P.mat)?.grain ? 'length' : '',
      outline: panelOutline(P), notes: P.notes,
      operations: P.ops.map((op) => ({ ...op, machine_tool_id: atcSlot(op.tool, job.machine) || op.tool, machine_unit: machineUnit(op, job.machine), process_group: op.group })),
    });
  }
  return JSON.stringify({
    format: 'PROFIN_CNC_JOB_V1', schema: 'PROFIN-CNC/1.0', generator: 'PROFIN Studio', generated_at: job.generatedAt, project: job.project,
    notice: VERIFY_NOTE,
    coordinates: 'Panel-local mm: X along length, Y along width, origin lower-left of the TOP face; edge ops: x along the edge, y in the thickness.',
    machine: { id: job.machine.id, maker: job.machine.maker, family: job.machine.family, controller: job.machine.controller, verification: job.machine.verification, faces: job.machine.faces },
    options: job.opts,
    units: job.units.map((u) => ({ position: u.pos, name: u.name, label: u.label, size_mm: u.size, panels: u.panels.length, warnings: u.warnings })),
    tools: TOOLS.filter((t) => used.has(t.id)).map((t) => ({ ...t, machine_tool_id: atcSlot(t.id, job.machine) })),
    operation_types: Object.fromEntries([...new Set(parts.flatMap((p) => p.operations.map((o) => o.type)))].map((k) => [k, OP_TYPES[k]])),
    parts,
    summary: { parts: parts.length, operations: parts.reduce((a, p) => a + p.operations.length, 0) },
  }, null, 1);
}

// ------------------------------------------------------------------ ISO G-code (generic, with tool changes)
/**
 * One program per panel. Setup 1 = TOP face up, setup 2 = panel turned over about its length axis
 * (Y mirrored: y' = W − y). Edge-face ops are listed but not output (they need a horizontal unit).
 * Zero: X0 Y0 = lower-left panel corner, Z0 = top surface of the panel.
 * `process` (process.js profile): disabled groups left out, group order / tool override / feeds /
 * allowance / Z offset / step-down applied; with `coordinate.applyToExports` the machine coordinate
 * transform (origin corner, mirrors, rotation, axis signs) is applied to every X/Y word.
 */
export function panelGcode(P, { machine, title = '', safeZ = 20, clearZ = 5, process = null } = {}) {
  const gc = machine?.gcode || { ext: 'nc', toolChange: 'M6' };
  const coord = process?.coordinate || {}, xform = !!(process && coord.applyToExports && !isIdentity(coord));
  const out = [], c = (s) => out.push(`(${ascii(String(s).replace(/Ø/g, 'D')).toUpperCase().replace(/[()]/g, '')})`);
  out.push('%');
  c('PROFIN ISO G-code - compatible-style, verify with your machine post-processor before production');
  c(`Part ${title || P.code} ${P.L}x${P.W}x${P.T} mm`);
  c(xform ? `Zero per machine profile: origin ${coord.origin}, rotation ${coord.rotation || 0}, mirror X ${coord.mirrorX ? 'on' : 'off'} Y ${coord.mirrorY ? 'on' : 'off'}, ${coord.system || 'X+Y+'}` : 'Zero X0 Y0 lower-left panel corner, Z0 top surface of the panel');
  out.push('G21 G90 G17 G40 G80', `G0 Z${n3(safeZ)}`);
  let cur = null, mirror = false;
  const XY = (x, y) => { const yy = mirror ? P.W - y : y; const [a, b] = xform ? machineXY(x, yy, P, coord) : [x, yy]; return `X${n3(a)} Y${n3(b)}`; };
  const change = (op) => {
    if (cur === op.tool) return;
    const t = toolById(op.tool) || { id: op.tool, name: op.tool, no: 99 };
    const slot = atcSlot(op.tool, machine), f = opFeeds(op, P, process);
    const no = slot ? +slot.replace(/\D/g, '') : t.no;
    out.push(`G0 Z${n3(safeZ)}`, 'M5');
    c(`Tool change ${slot || `T${no}`} ${t.id} ${t.name}${slot ? '' : ' - not in the machine tool table, check'}`);
    if (gc.toolChange === 'manual') out.push(`M0 (LOAD T${no} ${ascii(t.id)})`); else out.push(`T${no} M6`);
    out.push(`S${f.rpm} M3`);
    cur = op.tool;
  };
  const passes = (op, f) => {
    const z0 = op.startDepth || 0, z1 = op.through ? P.T + 0.3 : op.depth, step = Math.max(0.5, f.step || 3), zs = [];
    for (let z = z0 + step; z < z1 - 1e-6; z += step) zs.push(z);
    zs.push(z1);
    const zo = +(op.proc?.zOffset || 0);
    return zs.map((z) => -(z) + zo);
  };
  /** Closed loop at the given depths (rectangles / polygons), climbing in order. */
  const loop = (pts, zs, f) => {
    out.push(`G0 ${XY(pts[0][0], pts[0][1])}`, `G0 Z${n3(clearZ)}`);
    for (const z of zs) { out.push(`G1 Z${n3(z)} F${f.plunge}`); for (const p of [...pts.slice(1), pts[0]]) out.push(`G1 ${XY(p[0], p[1])} F${f.feed}`); }
    out.push(`G0 Z${n3(clearZ)}`);
  };
  const ringsOf = (x0, y0, x1, y1, d, stopAt = Infinity) => {
    const r = d / 2, rings = [], step = 0.8 * d, maxI = Math.min((x1 - x0) / 2, (y1 - y0) / 2);
    for (let i = r; i <= Math.min(maxI, stopAt) + 1e-6; i += step) rings.push([[x0 + i, y0 + i], [x1 - i, y0 + i], [x1 - i, y1 - i], [x0 + i, y1 - i]]);
    if (stopAt !== Infinity && stopAt > r && (!rings.length || Math.abs(rings[rings.length - 1][0][0] - (x0 + stopAt)) > 0.01)) rings.push([[x0 + stopAt, y0 + stopAt], [x1 - stopAt, y0 + stopAt], [x1 - stopAt, y1 - stopAt], [x0 + stopAt, y1 - stopAt]]);
    return rings;
  };
  const bbox = (pts) => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
  const emit = (ops) => {
    for (const op of ops) {
      change(op);
      const t = toolById(op.tool) || { dia: 6 }, f = opFeeds(op, P, process), d = t.dia || op.width || 6;
      c(`${op.id} ${op.type} ${op.face}${op.link ? ` ${op.link}` : ''} ${strategyOf(op)}${op.manual ? ' MANUAL' : ''}`);
      if (op.kind === 'DRILL') {
        const z = -(op.through ? P.T + 0.3 : op.depth) + +(op.proc?.zOffset || 0);
        for (const [x, y] of holesOf(op)) out.push(`G0 ${XY(x, y)}`, `G0 Z${n3(clearZ)}`, `G1 Z${n3(z)} F${f.plunge}`, `G0 Z${n3(clearZ)}`);
        out.push(`G0 Z${n3(safeZ)}`);
      } else if (op.kind === 'LINE') {
        const w = op.width;
        const nOff = d >= w - 0.01 ? 1 : Math.ceil((w - d) / (0.8 * d)) + 1;
        const offs = nOff === 1 ? [0] : Array.from({ length: nOff }, (_, i) => -(w - d) / 2 + (i * (w - d)) / (nOff - 1));
        for (const z of passes(op, f)) {
          offs.forEach((o, i) => {
            const fwd = i % 2 === 0;
            const a = op.axis === 'X' ? [op.x, op.y + o] : [op.x + o, op.y], b = op.axis === 'X' ? [op.x + op.length, op.y + o] : [op.x + o, op.y + op.length];
            const [s, e] = fwd ? [a, b] : [b, a];
            if (i === 0) out.push(`G0 ${XY(s[0], s[1])}`, `G0 Z${n3(clearZ)}`);
            else out.push(`G1 ${XY(s[0], s[1])} F${f.feed}`);
            out.push(`G1 Z${n3(z)} F${f.plunge}`, `G1 ${XY(e[0], e[1])} F${f.feed}`);
          });
          out.push(`G0 Z${n3(clearZ)}`);
        }
        out.push(`G0 Z${n3(safeZ)}`);
      } else if (op.kind === 'RECT' && op.type !== 'GOLA_NOTCH') {
        const zs = passes(op, f), rect = [op.x, op.y, op.x + op.w, op.y + op.h];
        const rings = op.type === 'CUTOUT' ? ringsOf(...rect, d).slice(0, 1) : ringsOf(...rect, d).reverse();
        for (const z of zs) for (const rg of rings) loop(rg, [z], f);
        out.push(`G0 Z${n3(safeZ)}`);
      } else if (op.kind === 'PATH' && op.points?.length > 1) {
        const zs = passes(op, f);
        if (/POCKET/.test(op.strategy || '') && op.closed && op.shaped) {
          for (const z of zs) for (const pl of polygonPocketPaths(op.points, d)) { out.push(`G0 ${XY(pl[0][0], pl[0][1])}`, `G0 Z${n3(clearZ)}`, `G1 Z${n3(z)} F${f.plunge}`); for (const p of pl.slice(1)) out.push(`G1 ${XY(p[0], p[1])} F${f.feed}`); out.push(`G0 Z${n3(clearZ)}`); }
        } else if (/POCKET/.test(op.strategy || '') && op.closed) {
          const bb = bbox(op.points), isl = op.island ? bbox(op.island) : null;
          const rings = ringsOf(...bb, d, isl ? Math.max(d / 2, isl[0] - bb[0] - d / 2) : Infinity);
          for (const z of zs) for (const rg of (isl ? rings : rings.reverse())) loop(rg, [z], f);
        } else if (op.closed && op.type === 'SHAPE_CUTOUT') loop(insetPolygon(op.points, d / 2), zs, f); // through cut-out: tool centre inside the hole
        else if (op.closed) loop(op.points, zs, f);
        else {
          out.push(`G0 ${XY(op.points[0][0], op.points[0][1])}`, `G0 Z${n3(clearZ)}`);
          zs.forEach((z, k) => { const pts = k % 2 ? [...op.points].reverse() : op.points; out.push(`G1 Z${n3(z)} F${f.plunge}`); for (const p of pts.slice(1)) out.push(`G1 ${XY(p[0], p[1])} F${f.feed}`); });
          out.push(`G0 Z${n3(clearZ)}`);
        }
        out.push(`G0 Z${n3(safeZ)}`);
      }
    }
  };
  const runnable = (o) => ['DRILL', 'LINE', 'RECT', 'PATH'].includes(o.kind) && o.type !== 'GOLA_NOTCH';
  const top = effectiveOps(P, process, { faces: ['TOP'] }).filter(runnable), bottom = effectiveOps(P, process, { faces: ['BOTTOM'] }).filter(runnable);
  const edge = effectiveOps(P, process).filter((o) => isEdgeFace(o.face));
  const notched = ((P.notches || []).length > 0 || P.shape?.length > 2) && process?.groups?.EXTERNAL_CUTTING?.enabled !== false;
  c('Setup 1 - TOP face up');
  emit(top);
  if (notched) {
    // outer contour (tool radius offset, rectilinear outline), last so the part stays held
    const op = { tool: 'COMPRESSION_6', group: 'EXTERNAL_CUTTING', kind: 'CONTOUR', proc: process?.groups?.EXTERNAL_CUTTING };
    const t = toolById(op.tool), r = t.dia / 2, f = opFeeds(op, P, process);
    change(op);
    c(P.shape ? 'Outer contour - machined outline from the design' : 'Outer contour - outline with handleless notches');
    const lp = panelOutline(P)[0];
    const pts = lp.map((p, i) => {
      const a = lp[(i - 1 + lp.length) % lp.length], b = lp[(i + 1) % lp.length];
      const n1v = [p[1] - a[1], -(p[0] - a[0])], n2v = [b[1] - p[1], -(b[0] - p[0])];
      const nn = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
      const [u, v] = [nn(n1v), nn(n2v)];
      return [p[0] + r * (u[0] + v[0]), p[1] + r * (u[1] + v[1])];
    });
    const step = 6, nZ = Math.ceil((P.T + 0.3) / step);
    loop(pts, Array.from({ length: nZ }, (_, k) => -Math.min(P.T + 0.3, (k + 1) * step)), f);
    out.push(`G0 Z${n3(safeZ)}`);
  }
  if (bottom.length) {
    out.push(`G0 Z${n3(safeZ)}`, 'M5');
    c('Setup 2 - turn the panel over about its length axis, Y is mirrored, same zero corner');
    out.push('M0');
    cur = null; mirror = true;
    emit(bottom);
    mirror = false;
  }
  if (edge.length) {
    c(`Not output: ${edge.length} edge-face operation(s) need a horizontal drilling unit or aggregate`);
    for (const op of edge) c(`  ${op.type} ${op.face} x${op.x} y${op.y} D${op.dia} Z${op.depth}${op.count > 1 ? ` x${op.count}` : ''}`);
  }
  const off = P.ops.length - effectiveOps(P, process).length;
  if (off > 0) c(`${off} operation(s) left out - process group switched off in the machine profile`);
  out.push(`G0 Z${n3(safeZ)}`, 'M5', 'G0 X0 Y0', 'M30', '%', '');
  return out.join('\r\n');
}

/**
 * G-code for every unique machined panel: [{ name, text }], rendered through `post` (posts.js; default: the post
 * chosen for the machine). A family post brings its own zero corner, so the process profile's coordinate transform
 * is left out. The reference programs the post was rendered from are kept on the result as `.reference`.
 */
export function gcodePerPanel(job, machine = job.machine, process = null, post = postFor(machine)) {
  const family = post && post.id !== GENERIC_POST.id;
  const pr = family && process ? { ...process, coordinate: { ...(process.coordinate || {}), applyToExports: false } } : process;
  const ext = (family && post.ext) || machine.gcode?.ext || 'nc';
  const ref = panelGroups(job).filter((g) => !EXCLUDED.has(g.panel.role) && g.panel.ops.some((o) => !isEdgeFace(o.face)))
    .map((g) => {
      const title = `${posLabel(g.units)} ${g.unit.name} ${g.panel.code} ${g.panel.name} Q${g.units.length}`;
      return { name: `${safeName(posLabel(g.units))}_${safeName(g.unit.name, 30)}_${safeName(g.panel.code, 30)}${g.units.length > 1 ? `_x${g.units.length}` : ''}.${ext}`, text: panelGcode(g.panel, { machine, process: pr, title }), L: g.panel.L, W: g.panel.W, T: g.panel.T, title, panel: g.panel };
    });
  const files = family ? renderJob(ref, post, { project: job.project }) : ref.map(({ name, text }) => ({ name, text }));
  return Object.assign(files, { reference: ref, post: post || GENERIC_POST });
}

// ------------------------------------------------------------------ process queue CSV
export const queueCSV = (job, profile) => csvRows([QUEUE_HEADER, ...processQueue(job, profile, machineUnit)]);

// ------------------------------------------------------------------ test piece (machine onboarding)
/** 300 × 200 × 18 test panel: hole row, groove, pocket and an edge bore — to check zero, axes and depths. */
export function testPiece() {
  const P = { code: 'TEST-300X200X18', name: 'PROFIN machine test piece', role: 'Test', mat: 'C-WHITE', L: 300, W: 200, T: 18, edges: {}, notches: [], notes: [], ua: 0, va: 1, ta: 2, min: [0, 0, 0], max: [300, 200, 18] };
  const mk = (o) => { const d = OP_TYPES[o.type]; const op = { kind: d.kind, label: d.label, family: d.family, source: 'TEST_PIECE', ...o }; op.group = processGroup(op); return op; };
  P.ops = [
    mk({ id: 'OP-TEST-DRILL', type: 'DRILL_PATTERN', face: 'TOP', x: 30, y: 30, dia: 5, depth: 5, count: 4, pitch: 32, axis: 'X', tool: 'DRILL_5' }),
    mk({ id: 'OP-TEST-MARK', type: 'DRILL', face: 'TOP', x: 270, y: 170, dia: 8, depth: 3, count: 1, pitch: 0, axis: 'X', tool: 'DRILL_8', note: 'Orientation mark: upper-right corner' }),
    mk({ id: 'OP-TEST-GROOVE', type: 'GROOVE', face: 'TOP', x: 80, y: 25, axis: 'Y', length: 140, width: 4, depth: 3, tool: 'ENDMILL_4' }),
    mk({ id: 'OP-TEST-POCKET', type: 'POCKET', face: 'TOP', x: 210, y: 120, w: 35, h: 25, depth: 2, tool: 'ENDMILL_6' }),
    mk({ id: 'OP-TEST-EDGE', type: 'HORIZONTAL_DRILL', face: 'FRONT', x: 150, y: 9, dia: 8, depth: 20, count: 1, pitch: 0, axis: 'X', tool: 'H_DRILL_8' }),
  ];
  validatePanel(P);
  return P;
}
export function testPackage(machine = machineById('generic_router'), process = null) {
  const P = testPiece(), D = new Dxf();
  drawPanel(D, P, { label: 'PROFIN TEST 300x200x18 - verify on your machine' });
  const job = { project: 'Test piece', machine, units: [{ pos: 1, name: 'TEST', label: 'Test piece', panels: [P], ids: { [P.code]: { barcode: 'PF-TEST-C01', base: 'PF-TEST', partId: 'PRT-TEST', copy: 1, qty: 1 } } }], opts: {}, generatedAt: new Date().toISOString() };
  const files = [
    { name: 'README_TEST_ONLY.txt', text: ['PROFIN machine test piece - 300 x 200 x 18 mm, white chipboard offcut.', '', 'Expected result (panel-local, X along 300, Y along 200, origin lower-left of the top face):', '- 4 holes D5 x 5 deep at X 30/62/94/126, Y 30', '- 1 mark hole D8 x 3 deep at X 270 Y 170 (upper-right corner)', '- groove 4 mm wide x 3 deep at X 80 from Y 25 to Y 165', '- pocket 35 x 25 x 2 deep with its lower-left corner at X 210 Y 120', '- edge bore D8 x 20 on the front edge (Y = 0) at X 150, mid-thickness', '', 'Measure the result and compare. Not certified for any machine: verify on your machine before production.', ''].join('\r\n') },
    { name: 'TEST_PANEL.dxf', text: D.toString() },
    { name: 'TEST_PANEL_operations.csv', text: opsCSV(job) },
    { name: 'TEST_PANEL.profin-cnc.json', text: jobJSON(job) },
  ];
  if (machine.gcode) files.push({ name: `TEST_PANEL.${machine.gcode.ext}`, text: panelGcode(P, { machine, process, title: 'TEST 300x200x18' }) });
  return files;
}

// ------------------------------------------------------------------ job package (one ZIP with manifest)
/** Whole CNC job as one ZIP: per-panel DXF, face DXFs + map, G-code (when the machine has a dialect), JSON, CSVs, manifest + SHA-256. */
export function jobPackage(job, { process = null, extra = [] } = {}) {
  const stampDir = `PROFIN_CNC_${safeName(job.project, 28)}_${job.generatedAt.slice(0, 19).replace(/[-:T]/g, '')}`;
  const files = [];
  const add = (name, text) => files.push({ name, text });
  for (const f of dxfPerPanel(job)) add(`DXF/${f.name}`, f.text);
  const fd = faceDxfs(job);
  for (const f of fd.files) add(`FACE_DXF/${f.name}`, f.text);
  add('FACE_DXF_MAP.csv', fd.map);
  const post = postFor(job.machine);
  if (job.machine.gcode || post.id !== GENERIC_POST.id) for (const f of gcodePerPanel(job, job.machine, process, post)) add(`GCODE/${f.name}`, f.text);
  add('CNC_JOB.profin-cnc.json', jobJSON(job));
  add('CNC_OPERATIONS.csv', opsCSV(job));
  add('BARCODE_CNC_MAP.csv', barcodeMapCSV(job));
  add('MATERIALS_BOARDS.csv', boardsCSV(job));
  if (process) { add('PROCESS_QUEUE.csv', queueCSV(job, process)); add('MACHINE_PROCESS_PROFILE.json', JSON.stringify(process, null, 1)); }
  for (const f of extra) add(f.name, f.text);
  add('README_MACHINE_TRANSFER.txt', [`PROFIN CNC job package - ${job.project}`, `Machine profile: ${job.machine.maker} - ${job.machine.family} (${job.machine.verification})`, '', VERIFY_NOTE, 'Native programs (CIX, MPR, PGM, HOP, TPA ...) are never generated: import the DXF / CSV in your machine software.', ...(job.machine.gcode || post.id !== GENERIC_POST.id ? [`ISO programs in GCODE/ follow the post "${post.name}" (${post.status}): check it with the test piece before production.`] : []), 'Coordinates: panel-local mm, X along length, Y along width, origin lower-left of the TOP face.', ''].join('\r\n'));
  const manifest = { format: 'PROFIN_CNC_PACKAGE_V1', project: job.project, generated_at: job.generatedAt, machine: job.machine.id, notice: VERIFY_NOTE, files: files.map((f) => ({ name: f.name, bytes: new TextEncoder().encode(f.text).length, sha256: sha256(f.text) })) };
  const mtext = JSON.stringify(manifest, null, 1);
  add('CNC_JOB_MANIFEST.json', mtext);
  add('MANIFEST_SHA256.txt', `${sha256(mtext)}  CNC_JOB_MANIFEST.json\r\n${manifest.files.map((f) => `${f.sha256}  ${f.name}`).join('\r\n')}\r\n`);
  return { name: `${stampDir}.zip`, bytes: zipStore(files.map((f) => ({ name: `${stampDir}/${f.name}`, text: f.text }))), files, manifest };
}
