// PROFIN printable production reports (stand-alone A4 HTML pages, printed with the browser — PDF via "Save
// as PDF"): machine setup sheet, production requirements, summary cut list, material report, CNC operations
// and the nesting report (KPIs, parts pages of 28 lines, one page per sheet with the cutting order).
// Pure string builders over a job (machining.js) and a nesting export (modules/nesting.js nestingExport).

import { holesOf, isEdgeFace, toolById, atcSlot, machineUnit, OP_TYPES, PROCESS_GROUPS, fixedSpindles, panelGroups } from './machining.js';
import { effectiveOps, isIdentity } from './process.js';
import { simPlan, simTimeline, fmtTime } from './simulator.js';
import { cutListData, summaryRows, requirements, VERIFY_NOTE } from './exports.js';
import { panelSVG } from './reports.js';
import { appearance, materialName } from '../core/materials.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n, d = 0) => Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
const SKIP = new Set(['Glass', 'Worktop']);
const banded = (e) => e && e !== '-' && e !== 'none';
const table = (head, rows, cls = '') => `<table class="${cls}"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${head.length}">—</td></tr>`}</tbody></table>`;
const tr = (cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;

/** Stand-alone printable page: A4 (portrait or landscape), PROFIN header, project, date. */
export function printPage(title, project, body, { landscape = false, note = '' } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} — ${esc(project)}</title>
<style>@page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:10mm}*{box-sizing:border-box}body{font:11px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1d1d1f;background:#fff;margin:0;padding:12px}
header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #1d1d1f;padding-bottom:6px;margin-bottom:10px}header h1{font-size:17px;margin:0}header .m{text-align:right;color:#555}
h2{font-size:13px;margin:14px 0 6px}table{border-collapse:collapse;width:100%;margin:4px 0 10px}th,td{border:1px solid #c9c9c9;padding:3px 5px;text-align:left;vertical-align:top}th{background:#f1f1f1;font-weight:600}
td.n,th.n{text-align:right}.kpi{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 10px}.kpi div{border:1px solid #c9c9c9;border-radius:6px;padding:5px 10px;min-width:100px}.kpi b{display:block;font-size:15px}
.page{page-break-after:always;break-after:page}.page:last-child{page-break-after:auto}.hint{color:#666}.mono{font-family:ui-monospace,Consolas,monospace}svg{max-width:100%}
.noprint{margin:0 0 10px}@media print{.noprint{display:none}body{padding:0}}</style></head><body>
<div class="noprint"><button onclick="print()">Print / save as PDF</button></div>
<header><div><h1>${esc(title)}</h1><div>${esc(project)}</div></div><div class="m">PROFIN Studio<br>${new Date().toISOString().slice(0, 16).replace('T', ' ')}</div></header>
${body}${note ? `<p class="hint">${esc(note)}</p>` : ''}</body></html>`;
}

// ------------------------------------------------------------------ machine setup sheet
/**
 * Machine setup sheet for a CNC job: machine and controller, zero point and coordinate transform, the drill
 * bank and tool-changer occupation (tools the job needs, missing tools), process-group order, boards, and
 * one line per machined panel with its setups (top / turned over / edge station) and estimated time.
 */
export function setupSheetHTML(job, { process = null } = {}) {
  const m = job.machine, c = process?.coordinate || {}, groups = panelGroups(job).filter((g) => !SKIP.has(g.panel.role) && g.panel.ops.length);
  const need = new Map();
  for (const g of groups) for (const o of effectiveOps(g.panel, process)) {
    const k = o.tool, e = need.get(k) || need.set(k, { tool: k, n: 0, units: new Set(), faces: new Set() }).get(k);
    e.n += (o.kind === 'DRILL' ? holesOf(o).length : 1) * g.units.length; e.units.add(machineUnit(o, m)); e.faces.add(o.face);
  }
  const fixed = fixedSpindles(m), atc = (m.head?.atc || []).filter((a) => a[2] !== false);
  let total = 0;
  const rows = groups.map((g) => {
    const P = g.panel, ops = effectiveOps(P, process), top = ops.filter((o) => o.face === 'TOP').length, bot = ops.filter((o) => o.face === 'BOTTOM').length, edge = ops.filter((o) => isEdgeFace(o.face)).length;
    const t = simTimeline(P, simPlan(P, m, { process, optimize: true }), m, { process });
    total += t.total * g.units.length;
    const tools = [...new Set(ops.map((o) => atcSlot(o.tool, m) || o.tool))].join(' ');
    return tr([g.units.map((u) => `P${u.pos}`).join(','), esc(g.unit.name), `<span class="mono">${esc(P.code)}</span> ${esc(P.name)}`, `${P.L} × ${P.W} × ${P.T}`, g.units.length, `${top}${bot ? ` / ${bot} <b>turn over</b>` : ''}`, edge ? `${edge} <b>edge station</b>` : '—', esc(tools), fmtTime(t.total)]);
  });
  const z = isIdentity(c) || !c.applyToExports ? 'X0 Y0 = lower-left corner of the panel top face, Z0 = top surface (panel-local)' : `origin ${c.origin}, rotation ${c.rotation || 0}°, mirror X ${c.mirrorX ? 'on' : 'off'} / Y ${c.mirrorY ? 'on' : 'off'}, axes ${c.system || 'X+Y+'} (applied to G-code)`;
  let h = `<div class="kpi"><div><b>${esc(m.maker)}</b>${esc(m.family)}</div><div><b>${esc(m.controller)}</b>controller · ${esc(m.verification)}</div><div><b>${groups.reduce((a, g) => a + g.units.length, 0)}</b>machined panels</div><div><b>${need.size}</b>tools</div><div><b>${fmtTime(total)}</b>machine time (estimate)</div></div>`;
  h += `<h2>Zero point and coordinates</h2><p>${esc(z)}. Process profile: ${esc(process?.status || 'defaults')}. Faces on this machine: ${esc(m.faces.join(', ') || 'none (cut list only)')}.</p>`;
  h += `<h2>Drill bank (fixed spindles)</h2>${table(['Spindle', 'Bank', 'Offset mm', 'Tool', 'Ø', 'Role'], fixed.map((s) => tr([esc(s.id), esc(s.bank), `<span class="n">${s.offset}</span>`, esc(s.tool), s.dia, esc(s.role)])))}`;
  h += `<h2>Tool changer</h2>${table(['Slot', 'Tool', 'Name', 'Ø', 'Used by this job'], atc.map(([slot, id]) => { const t = toolById(id), u = need.get(id); return tr([esc(slot), `<span class="mono">${esc(id)}</span>`, esc(t?.name || ''), t?.dia ?? '', u ? `${fmt(u.n)} × (${[...u.faces].join(', ')})` : '—']); }))}`;
  const missing = [...need.values()].filter((e) => !atcSlot(e.tool, m) && ![...e.units].every((x) => /FIXED/.test(x)));
  h += `<h2>Tools the job needs</h2>${table(['Tool', 'Name', 'Holes / cuts', 'Machine unit', 'Loaded'], [...need.values()].map((e) => tr([`<span class="mono">${esc(e.tool)}</span>`, esc(toolById(e.tool)?.name || ''), `<span class="n">${fmt(e.n)}</span>`, esc([...e.units].join(', ').replace(/_/g, ' ').toLowerCase()), atcSlot(e.tool, m) || ([...e.units].every((x) => /FIXED/.test(x)) ? 'drill bank' : '<b>load it</b>')])))}`;
  if (missing.length) h += `<p><b>Load before starting:</b> ${missing.map((e) => esc(e.tool)).join(', ')}</p>`;
  h += `<h2>Process order</h2>${table(['Order', 'Process group', 'On', 'Tool', 'Feeds from'], PROCESS_GROUPS.map((g) => { const v = process?.groups?.[g.id] || {}; return tr([v.order ?? g.order, esc(g.label), v.enabled === false ? 'off' : 'on', esc(v.toolMode === 'MANUAL' ? v.tool : 'AUTO'), esc(v.feedMode || 'TOOL_RECIPE')]); }))}`;
  const mats = new Map();
  for (const g of groups) { const k = `${g.panel.mat}|${g.panel.T}`; const e = mats.get(k) || mats.set(k, { mat: g.panel.mat, T: g.panel.T, n: 0 }).get(k); e.n += g.units.length; }
  h += `<h2>Boards on the machine</h2>${table(['Material', 'Thickness', 'Panels'], [...mats.values()].map((e) => tr([esc(materialName(e.mat)), `${e.T} mm`, e.n])))}`;
  h += `<h2>Panels and setups</h2>${table(['Pos.', 'Unit', 'Panel', 'L × W × T', 'Qty', 'Top / bottom ops', 'Edge ops', 'Tools', 'Time each'], rows)}`;
  h += '<p>Checked by ________ &nbsp; Zero set ________ &nbsp; Test piece OK ________</p>';
  const ex = groups.find((g) => g.panel.ops.length);
  if (ex) h += `<h2>First panel</h2>${panelSVG(ex.panel, { w: 520, h: 260 })}`;
  return printPage('CNC machine setup sheet', job.project, h, { note: VERIFY_NOTE });
}

// ------------------------------------------------------------------ requirements / summary / material / CNC ops
export function requirementsHTML(job, nest = null) {
  const R = requirements(job, nest);
  let h = `<div class="kpi"><div><b>${fmt(R.totals.panel_pieces)}</b>panels</div><div><b>${fmt(R.totals.panel_net_area_m2, 2)} m²</b>board (net)</div><div><b>${fmt(R.totals.edge_m, 1)} m</b>edge banding</div><div><b>${fmt(R.totals.profile_m, 1)} m</b>handleless profile</div><div><b>${fmt(R.totals.hinges)}</b>hinges</div><div><b>${fmt(R.totals.handles)}</b>handles</div><div><b>${fmt(R.totals.runners)}</b>runners</div>${R.stock.length ? `<div><b>${R.totals.sheets}</b>sheets</div>` : ''}</div>`;
  h += `<h2>Panels</h2>${table(['Material', 'Decor', 'Code', 'Thickness', 'Pieces', 'Net m²'], R.panels.map((p) => tr([esc(p.material), esc(p.decor), `<span class="mono">${esc(p.code)}</span>`, `${p.T} mm`, p.pieces, fmt(p.area, 3)])))}`;
  h += `<h2>Edge banding</h2>${table(['Band', 'Decor', 'Metres', '+10 %'], R.edges.map((e) => tr([esc(e.band), esc(e.decor), fmt(e.metres, 2), fmt(e.metres * 1.1, 1)])))}`;
  h += `<h2>Hardware</h2>${table(['Code', 'Item', 'Qty', 'Unit'], R.hardware.map((x) => tr([`<span class="mono">${esc(x.code)}</span>`, esc(x.name), fmt(x.qty, x.unit === 'm' ? 2 : 0), esc(x.unit)])))}`;
  if (R.profiles.length) h += `<h2>Handleless profiles</h2>${table(['Code', 'Profile', 'Metres'], R.profiles.map((g) => tr([esc(g.code), esc(g.name), fmt(g.qty, 2)])))}`;
  if (R.stock.length) h += `<h2>Sheets (from the sheet layout)</h2>${table(['Group', 'Thickness', 'Format', 'Sheets', 'Net m²', 'Stock m²', 'Yield', 'Waste'], R.stock.map((s) => tr([esc(s.group), `${s.thickness_mm} mm`, `${s.sheet_w_mm} × ${s.sheet_h_mm}`, s.sheets, fmt(s.net_area_m2, 2), fmt(s.stock_area_m2, 2), `${s.yield_pct} %`, `${s.waste_pct} %`])))}`;
  return printPage('Production requirements', job.project, h);
}
export function summaryCutListHTML(job) {
  const rows = summaryRows(job), e = (v) => (banded(v) ? esc(v) : '');
  return printPage('Summary cut list', job.project, `<p class="hint">Identical parts of all units merged (size, board, grain, edges, machining). ${rows.length} lines, ${rows.reduce((a, g) => a + g.qty, 0)} pieces.</p>
    ${table(['#', 'L', 'W', 'T', 'Qty', 'Part / roles', 'Material', 'Grain', 'Top', 'Bottom', 'Left', 'Right', 'Positions'], rows.map((g, i) => tr([i + 1, g.L, g.W, g.T, `<b>${g.qty}</b>`, esc(g.label), esc(g.machineMat || g.decor), esc(g.grain), e(g.edges.L2), e(g.edges.L1), e(g.edges.W1), e(g.edges.W2), esc(g.positions.join(' '))])))}`, { landscape: true });
}
export function materialReportHTML(job) {
  const R = requirements(job), sw = (c) => `<span style="display:inline-block;width:14px;height:14px;border:1px solid #999;background:${esc(c || '#ddd')};vertical-align:-3px"></span>`;
  return printPage('Material report', job.project, table(['', 'Material', 'Decor', 'Code', 'Board class', 'Colour', 'Thickness', 'Pieces', 'm²'], R.panels.map((p) => tr([sw(p.color), esc(p.material), esc(p.decor), `<span class="mono">${esc(p.code)}</span>`, esc(p.cls || ''), esc(p.color), `${p.T} mm`, p.pieces, fmt(p.area, 3)]))));
}
export function cncOpsReportHTML(job) {
  const rows = cutListData(job).filter((r) => r.kind === 'PANEL' && r.nestable);
  const types = (r) => { const by = new Map(); for (const o of r.ops) by.set(o.type, (by.get(o.type) || 0) + (o.kind === 'DRILL' ? o.count || 1 : 1)); return [...by].map(([t, n]) => `${esc(OP_TYPES[t]?.label || t)} ×${n}`).join(', ') || '—'; };
  const e = (r) => ['L1', 'L2', 'W1', 'W2'].filter((k) => banded(r.edges[k])).join(' ') || '—';
  return printPage('CNC operations', job.project, table(['Pos.', 'Unit', 'Code', 'Part', 'L × W × T', 'Qty', 'Edges', 'Operations'], rows.map((r) => tr([r.pos, esc(r.unit), `<span class="mono">${esc(r.code)}</span>`, esc(r.name), `${r.L} × ${r.W} × ${r.T}`, r.qty, e(r), types(r)]))), { landscape: true, note: VERIFY_NOTE });
}

// ------------------------------------------------------------------ nesting report
/** Nesting report from the nesting export: KPI + optimiser page, parts pages (28 lines), one page per sheet. */
export function nestingReportHTML(nx, { project = nx.project } = {}) {
  const T = nx.totals, O = nx.optimization;
  let h = `<section class="page"><div class="kpi"><div><b>${T.sheets}</b>sheets</div><div><b>${T.pieces}</b>pieces</div><div><b>${T.yield_pct} %</b>yield</div><div><b>${T.waste_pct} %</b>waste</div><div><b>${fmt(T.cut_length_m, 1)} m</b>saw cuts</div><div><b>${fmt(T.used_area_m2, 2)} / ${fmt(T.stock_area_m2, 2)} m²</b>used / stock</div>${T.overflow ? `<div><b>${T.overflow}</b>too big for the sheet</div>` : ''}</div>
    <h2>Optimiser</h2>${table(['Level', 'Objective', 'Strip direction', 'Strip order', 'Layouts compared', 'Kerf', 'Trim L / R / T / B', 'Rotation', 'Grain'], [tr([esc(O.level), esc(O.objective), esc(O.preferred), esc(O.strip_mode), fmt(O.candidates), `${nx.kerf} mm`, `${nx.trim.left} / ${nx.trim.right} / ${nx.trim.top} / ${nx.trim.bottom}`, O.rotate ? 'allowed' : 'off', O.grain_lock ? 'respected' : 'ignored'])])}
    <h2>Stock</h2>${table(['Group', 'Thickness', 'Format', 'Source', 'Sheets', 'Net m²', 'Stock m²', 'Yield', 'Waste', 'Saw cuts m'], nx.stock.map((s) => tr([esc(s.group), `${s.thickness_mm} mm`, `${s.sheet_w_mm} × ${s.sheet_h_mm}`, esc(s.stock_source), s.sheets, fmt(s.net_area_m2, 2), fmt(s.stock_area_m2, 2), `${s.yield_pct} %`, `${s.waste_pct} %`, fmt(s.cut_length_m, 1)])))}
    ${nx.overflow?.length ? `<p><b>Does not fit on a sheet:</b> ${nx.overflow.map((p) => `${esc(p.name)} ${p.L}×${p.W} (${esc(p.group)})`).join(', ')}</p>` : ''}</section>`;
  const parts = nx.placements;
  for (let i = 0; i < parts.length; i += 28) {
    h += `<section class="page"><h2>Parts ${i + 1}–${Math.min(parts.length, i + 28)} of ${parts.length}</h2>${table(['Group', 'Sheet', '#', 'Part', 'Unit', 'L × W', 'X', 'Y', 'Turned', 'Edges T/B/L/R'], parts.slice(i, i + 28).map((p) => tr([esc(p.group), p.sheet, p.cut_order, `${esc(p.label)}${p.grain_override ? ' *' : ''}`, esc(p.cabinet), `${p.length} × ${p.width}`, Math.round(p.x), Math.round(p.y), p.rot ? 'R90' : '', [p.edge.top, p.edge.bottom, p.edge.left, p.edge.right].map((v) => esc(v || '—')).join(' / ')])))}<p class="hint">* grain direction set by hand · R90 = turned on the sheet</p></section>`;
  }
  const sheets = new Map();
  for (const p of parts) { const k = `${p.group_key}|${p.sheet}`; (sheets.get(k) || sheets.set(k, { p0: p, items: [] }).get(k)).items.push(p); }
  for (const { p0, items } of sheets.values()) {
    const W = p0.sheetW, H = p0.sheetH, sc = Math.min(920 / W, 520 / H), col = appearance(p0.mat)?.color || '#e8dcc8';
    const edge = (p, side) => { const on = p.edge[side]; if (!on) return ''; const [x1, y1, x2, y2] = side === 'top' ? [p.x, p.y, p.x + p.w, p.y] : side === 'bottom' ? [p.x, p.y + p.h, p.x + p.w, p.y + p.h] : side === 'left' ? [p.x, p.y, p.x, p.y + p.h] : [p.x + p.w, p.y, p.x + p.w, p.y + p.h]; return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#c2410c" stroke-width="${Math.max(6, 3 / sc)}"/>`; };
    const fs = Math.max(30, Math.round(W / 45));
    const svg = `<svg viewBox="0 0 ${W} ${H}" width="${Math.round(W * sc)}" height="${Math.round(H * sc)}"><rect x="0" y="0" width="${W}" height="${H}" fill="#f6f3ee" stroke="#777" stroke-width="4"/>
      <rect x="${nx.trim.left}" y="${nx.trim.top}" width="${W - nx.trim.left - nx.trim.right}" height="${H - nx.trim.top - nx.trim.bottom}" fill="none" stroke="#aaa" stroke-width="3" stroke-dasharray="20 14"/>
      ${items.map((p) => `<g><rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="${esc(col)}" fill-opacity=".55" stroke="#222" stroke-width="5"/>${['top', 'bottom', 'left', 'right'].map((s) => edge(p, s)).join('')}
        ${p.w > fs * 3 && p.h > fs * 1.5 ? `<text x="${p.x + p.w / 2}" y="${p.y + p.h / 2}" font-size="${fs}" text-anchor="middle" dominant-baseline="middle">${p.cut_order} · ${Math.round(p.length)}×${Math.round(p.width)}${p.rot ? ' R90' : ''}${p.grain_override ? ' *' : ''}</text>` : p.w > fs && p.h > fs ? `<text x="${p.x + p.w / 2}" y="${p.y + p.h / 2}" font-size="${fs}" text-anchor="middle" dominant-baseline="middle">${p.cut_order}</text>` : ''}</g>`).join('')}</svg>`;
    h += `<section class="page"><h2>${esc(p0.group)} ${p0.thickness} mm — sheet ${p0.sheet} · ${W} × ${H} · ${esc(p0.stock_source)}</h2>${svg}
      ${table(['#', 'Part', 'Unit', 'L × W', 'X', 'Y', 'Turned'], items.map((p) => tr([p.cut_order, `${esc(p.label)}${p.grain_override ? ' *' : ''}`, esc(p.cabinet), `${p.length} × ${p.width}`, Math.round(p.x), Math.round(p.y), p.rot ? 'R90' : ''])))}</section>`;
  }
  return printPage('Sheet layout (nesting)', project, h, { landscape: true });
}
