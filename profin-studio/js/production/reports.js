// PROFIN production report tabs (HTML strings): machining, assembly, packing, work order, purchasing,
// edge banding and handleless-profile bar optimisation. Pure functions over a job (see machining.js).

import { materialName, board } from '../core/materials.js';
import { panelOutline, holesOf, isEdgeFace, OP_TYPES, PROCESS_GROUPS, machineUnit, atcSlot, opCount, CONNECTOR_RECIPES } from './machining.js';
import { sha1 } from './barcode.js';
import { VERIFY_NOTE } from './exports.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n, d = 0) => Number(n).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
const banded = (e) => e && e !== '-' && e !== 'none';
const btn = (cmd, label, primary) => `<button class="btn${primary ? ' primary' : ''}" data-cmd-reg="${cmd}">${label}</button>`;
const toolbar = (...b) => `<div class="prod-bar" style="display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 10px">${b.join('')}</div>`;
const COLORS = { HINGE: '#2f9e55', CONNECTOR: '#8b5cf6', SYSTEM32: '#2563eb', HARDWARE: '#0891b2', DRILLING: '#2563eb', GROOVE: '#b7791f', CONTOUR: '#0e7490', POCKET: '#b7791f', FRONT: '#be185d', EDGE: '#be185d', MACHINING: '#555' };
const colorOf = (op) => COLORS[OP_TYPES[op.type]?.family] || '#2563eb';
const SKIP = new Set(['Glass', 'Worktop']);

// ------------------------------------------------------------------ panel drawing
/** Small SVG of a panel (TOP view, Y up): outline, holes (BOTTOM-face holes dashed), grooves, edge bores, banding. */
export function panelSVG(P, { w = 250, h = 150 } = {}) {
  const s = Math.min(w / P.L, h / P.W), pad = 10, W = P.L * s + 2 * pad, H = P.W * s + 2 * pad;
  const X = (x) => pad + x * s, Y = (y) => pad + (P.W - y) * s;
  const loops = panelOutline(P).map((lp) => `M${lp.map((p) => `${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join(' L')} Z`).join(' ');
  let g = `<path d="${loops}" fill="#efe6d6" stroke="#333" stroke-width="1" fill-rule="evenodd"/>`;
  const E = (on, x1, y1, x2, y2) => (on ? `<line x1="${X(x1)}" y1="${Y(y1)}" x2="${X(x2)}" y2="${Y(y2)}" stroke="#ea580c" stroke-width="2.5" opacity=".75"/>` : '');
  const e = P.edges || {};
  g += E(banded(e.L1), 0, 0, P.L, 0) + E(banded(e.L2), 0, P.W, P.L, P.W) + E(banded(e.W1), 0, 0, 0, P.W) + E(banded(e.W2), P.L, 0, P.L, P.W);
  for (const op of P.ops) {
    const col = colorOf(op), tip = esc(`${OP_TYPES[op.type]?.label || op.type} · ${op.face} · ${op.x},${op.y}${op.dia ? ` Ø${op.dia}` : ''} Z${op.depth}`);
    if (op.kind === 'DRILL' && !isEdgeFace(op.face)) {
      const r = Math.max(1.3, (op.dia / 2) * s).toFixed(1), st = op.face === 'BOTTOM' ? 'stroke-dasharray="2 1.5" fill="none"' : `fill="${col}" fill-opacity=".35"`;
      g += `<g stroke="${col}" stroke-width=".9" ${st}><title>${tip}</title>${holesOf(op).map(([x, y]) => `<circle cx="${X(x).toFixed(1)}" cy="${Y(y).toFixed(1)}" r="${r}"/>`).join('')}</g>`;
    } else if (op.kind === 'DRILL') {
      g += `<g fill="${col}"><title>${tip}</title>${holesOf(op).map(([a]) => {
        const [cx, cy] = op.face === 'LEFT' ? [X(0) - 3, Y(a)] : op.face === 'RIGHT' ? [X(P.L) + 3, Y(a)] : op.face === 'FRONT' ? [X(a), Y(0) + 3] : [X(a), Y(P.W) - 3];
        return `<rect x="${(cx - 2.5).toFixed(1)}" y="${(cy - 2.5).toFixed(1)}" width="5" height="5"/>`;
      }).join('')}</g>`;
    } else if (op.kind === 'LINE') {
      const [x0, y0, x1, y1] = op.axis === 'X' ? [op.x, op.y - op.width / 2, op.x + op.length, op.y + op.width / 2] : [op.x - op.width / 2, op.y, op.x + op.width / 2, op.y + op.length];
      g += `<rect x="${X(x0).toFixed(1)}" y="${Y(y1).toFixed(1)}" width="${Math.max(1, (x1 - x0) * s).toFixed(1)}" height="${Math.max(1, (y1 - y0) * s).toFixed(1)}" fill="${col}" fill-opacity=".45"${op.face === 'BOTTOM' ? ' stroke-dasharray="2 1.5" stroke="' + col + '"' : ''}><title>${tip}</title></rect>`;
    } else if (op.kind === 'RECT' && op.type !== 'GOLA_NOTCH') {
      g += `<rect x="${X(op.x).toFixed(1)}" y="${Y(op.y + op.h).toFixed(1)}" width="${Math.max(1, op.w * s).toFixed(1)}" height="${Math.max(1, op.h * s).toFixed(1)}" fill="${col}" fill-opacity=".3" stroke="${col}" stroke-width=".8"${op.face === 'BOTTOM' ? ' stroke-dasharray="2 1.5"' : ''}><title>${tip}</title></rect>`;
    } else if (op.kind === 'PATH' && op.points?.length > 1) {
      g += `<polyline points="${[...op.points, ...(op.closed ? [op.points[0]] : [])].map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ')}" fill="none" stroke="${col}" stroke-width="1.2"${op.face === 'BOTTOM' ? ' stroke-dasharray="3 2"' : ''}><title>${tip}</title></polyline>`;
    }
  }
  return `<svg class="panel-svg" width="${W.toFixed(0)}" height="${H.toFixed(0)}" viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}">${g}</svg>`;
}

const legend = `<div class="hint" style="display:flex;flex-wrap:wrap;gap:12px;margin:4px 0 8px">${[['Hinges', COLORS.HINGE], ['Connectors', COLORS.CONNECTOR], ['Shelf pins / drilling', COLORS.SYSTEM32], ['Runners & handles', COLORS.HARDWARE], ['Grooves', COLORS.GROOVE], ['Edge banding', '#ea580c']]
  .map(([l, c]) => `<span><span style="display:inline-block;width:10px;height:10px;background:${c};margin-right:4px;vertical-align:-1px"></span>${l}</span>`).join('')}<span>Dashed = bottom face · squares on the border = edge bores</span></div>`;

// ------------------------------------------------------------------ Machining
/** Machining tab. Big projects are paged by unit type (`page`, `per` groups per page) — the unit list stays complete. */
export function machiningTab(job, { page = 0, per = 3 } = {}) {
  const oc = opCount(job);
  const panels = job.units.flatMap((u) => u.panels.filter((p) => !SKIP.has(p.role)));
  const machined = panels.filter((p) => p.ops.length);
  const errors = panels.flatMap((p) => p.ops.filter((o) => o.errors?.length).map((o) => `${p.code}: ${o.type} — ${o.errors.join(', ')}`));
  const m = job.machine;
  const edgeOps = panels.reduce((a, p) => a + p.ops.filter((o) => isEdgeFace(o.face)).length, 0);
  const recipe = CONNECTOR_RECIPES.find((r) => r.id === job.opts.recipe) || CONNECTOR_RECIPES[0];
  let h = toolbar(btn('cnc-workspace', 'CNC workspace…', true), btn('cnc-dxf', 'Export DXF'), btn('cnc-gcode', 'Export G-code'), btn('cnc-json', 'Export CNC job (JSON)'), btn('cnc-machine', 'Machine formats…'), btn('cnc-labels', 'Print labels'), btn('cnc-settings', 'CNC settings…'));
  h += `<div class="stats"><div class="stat"><b>${job.units.length}</b><span>Units</span></div><div class="stat"><b>${machined.length}</b><span>Machined panels</span></div>
    <div class="stat"><b>${fmt(oc.total)}</b><span>Holes & cuts</span></div><div class="stat"><b>${fmt(oc.by.MINIFIX_CAM || 0)}</b><span>Cam connectors</span></div><div class="stat"><b>${fmt(oc.by.HINGE_CUP || 0)}</b><span>Hinge cups</span></div></div>`;
  h += `<p class="hint">Machine: <b>${esc(m.maker)} — ${esc(m.family)}</b> (${esc(m.controller)}, ${m.faces.length || 'no'} faces, ${esc(m.verification)}). Connectors: ${esc(job.opts.connector === 'both' ? 'cam + dowel' : job.opts.connector)} · ${esc(recipe.label)}. ${esc(VERIFY_NOTE)}</p>`;
  if (m.faces.length === 2 && edgeOps) h += `<p class="hint">⚠ ${edgeOps} edge-bore operations need a horizontal drilling unit — this machine profile has top/bottom faces only.</p>`;
  const warns = [...new Set(job.units.flatMap((u) => u.warnings.map((w) => `P${u.pos} ${u.name}: ${w}`)))];
  if (warns.length || errors.length) h += `<div class="hint" style="border-left:3px solid #d97706;padding-left:8px">${[...errors.map((e) => `✗ ${esc(e)}`), ...warns.map((w) => `⚠ ${esc(w)}`)].join('<br>')}</div>`;
  h += legend;
  if (!panels.length) return h + '<p class="empty">No panels yet.</p>';
  const MU = { ATC_ROUTER: 'ATC', ATC_HINGE: 'ATC', ATC_DRILL: 'ATC', FIXED_DRILL_HEAD: 'drill head', FIXED_HORIZONTAL_HEAD: 'horiz. head', ATC_OR_HORIZONTAL_AGGREGATE: 'aggregate' };
  const byDef = new Map();
  for (const u of job.units) (byDef.get(u.defId) || byDef.set(u.defId, []).get(u.defId)).push(u);
  const groups = [...byDef.values()].filter((us) => us[0].panels.some((p) => !SKIP.has(p.role)));
  const pages = Math.max(1, Math.ceil(groups.length / per)), pg = Math.max(0, Math.min(pages - 1, page | 0));
  h += `<table class="grid"><thead><tr><th>Pos.</th><th>Unit</th><th class="num">Panels</th><th class="num">Operations</th><th>Manual edits</th><th>Page</th></tr></thead><tbody>${groups.map((us, i) => { const u = us[0], l = u.panels.filter((p) => !SKIP.has(p.role)); return `<tr${Math.floor(i / per) === pg ? ' style="font-weight:600"' : ''}><td>${us.map((x) => `P${x.pos}`).join(', ')}</td><td>${esc(u.name)} — ${esc(u.label)}</td><td class="num">${l.length}</td><td class="num">${l.reduce((a, p) => a + p.ops.length, 0)}</td><td>${u.edits ? `${u.edits.count} (rev ${u.edits.rev})${u.edits.stale.length ? ` ⚠ ${u.edits.stale.length} stale` : ''}` : '—'}</td><td>${Math.floor(i / per) + 1}</td></tr>`; }).join('')}</tbody></table>`;
  if (pages > 1) h += toolbar(btn('cnc-tab-prev', '◀ Previous units'), `<span class="hint" style="align-self:center">Page ${pg + 1} / ${pages}</span>`, btn('cnc-tab-next', 'Next units ▶'));
  groups.slice(pg * per, pg * per + per).forEach((us, i) => {
    const u = us[0];
    const list = u.panels.filter((p) => !SKIP.has(p.role));
    const n = list.reduce((a, p) => a + p.ops.length, 0);
    h += `<details ${i < 1 ? 'open' : ''} style="margin:8px 0"><summary><b>${us.map((x) => `P${x.pos}`).join(', ')} · ${esc(u.name)}</b> — ${esc(u.label)} · ${list.length} panels · ${n} operations${us.length > 1 ? ` · ×${us.length}` : ''}</summary>`;
    for (const P of list) {
      const id = u.ids[P.code] || {};
      h += `<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start;margin:8px 0;padding:6px 0;border-top:1px solid rgba(128,128,128,.25)">
        <div>${panelSVG(P)}<div class="hint">${esc(P.code)} · ${esc(P.name)}<br>${P.L} × ${P.W} × ${P.T} · ${esc(materialName(P.mat))}<br><span style="font-family:var(--mono)">${esc(id.barcode || '')}</span></div></div>`;
      if (!P.ops.length) h += `<div class="hint">${P.notes.map(esc).join('<br>') || 'No machining.'}</div>`;
      else {
        const rows = new Map();
        for (const o of P.ops) {
          const k = [o.type, o.face, o.dia ?? o.width ?? `${o.w}×${o.h}`, o.through ? 'thru' : o.depth, o.tool].join('|');
          const r = rows.get(k) || rows.set(k, { o, n: 0, pos: [], err: [] }).get(k);
          if (o.kind === 'DRILL') for (const [x, y] of holesOf(o)) { r.n++; if (r.pos.length < 5) r.pos.push(`${x},${y}`); else r.more = (r.more || 0) + 1; }
          else { r.n++; r.pos.push(o.kind === 'LINE' ? `${o.x},${o.y} → ${o.axis} ${o.length}` : o.kind === 'PATH' ? `${o.x},${o.y} path ${o.points?.length || 0} pts` : `${o.x},${o.y} ${o.w}×${o.h}`); }
          if (o.manual || o.edited) r.manual = true;
          if (o.errors?.length) r.err.push(...o.errors);
        }
        h += `<table class="grid" style="flex:1;min-width:420px"><thead><tr><th>Operation</th><th>Face</th><th class="num">Ø / W</th><th class="num">Depth</th><th class="num">n</th><th>Positions (x,y)</th><th>Tool</th><th>Unit</th></tr></thead><tbody>
          ${[...rows.values()].map(({ o, n, pos, err }) => `<tr${err.length ? ' style="color:#b91c1c"' : ''}><td><b style="color:${colorOf(o)}">■</b> ${esc(OP_TYPES[o.type]?.label || o.type)}${err.length ? ` ✗ ${esc(err[0])}` : ''}</td><td>${o.face}</td>
            <td class="num">${o.dia ?? o.width ?? `${o.w}×${o.h}`}</td><td class="num">${o.through ? 'thru' : o.depth}</td><td class="num">${n}</td><td>${esc(pos.slice(0, 4).join('  '))}${n > Math.min(4, pos.length) ? ` … +${n - Math.min(4, pos.length)}` : ''}${o.kind === 'DRILL' && o.count > 1 && rows.size ? ` (pitch ${o.pitch})` : ''}</td>
            <td>${esc(atcSlot(o.tool, m) || '')} ${esc(o.tool)}</td><td>${MU[machineUnit(o, m)] || ''}</td></tr>`).join('')}</tbody></table>`;
        if (P.notes.length) h += `<div class="hint" style="width:100%">${P.notes.map(esc).join('<br>')}</div>`;
      }
      h += '</div>';
    }
    h += '</details>';
  });
  return h;
}

// ------------------------------------------------------------------ Assembly
const STEPS = [
  ['Check every part: codes, sizes, edge banding and visible faces against the labels', null, 'Before assembly; compare the labels with the cut list.'],
  ['Join the bottom and the sides', ['Bottom', 'SideLeft', 'SideRight'], 'Insert cam housings and dowels first; keep the carcass square (check the diagonals).'],
  ['Fit the top / rails', ['Top', 'Rail'], 'Tighten the cam connectors a quarter turn at a time.'],
  ['Fit dividers and fixed shelves', ['Divider', 'FixedShelf'], 'Keep appliance openings clear.'],
  ['Fit the back panel', ['Back'], 'Slide into the grooves or nail/screw on, after checking the diagonals.'],
  ['Fit legs and kickboard clips', ['Kick'], 'Final levelling happens on site.'],
  ['Place the adjustable shelves', ['Shelf'], '4 shelf supports per shelf.'],
  ['Assemble drawers and runners', ['DrawerSide', 'DrawerEnd', 'DrawerBase'], 'Follow the runner manufacturer’s instructions.'],
  ['Hang the fronts, fit hinges and handles', ['Front', 'Frame', 'Glass'], 'Adjust the gaps, opening and level.'],
  ['Fit handleless profiles, fillers and end panels', ['Profile', 'EndPanel'], ''],
];
export function connectorPlan(P) { return 2 * Math.max(2, Math.ceil(Math.max(P.L, P.W) / 250)); }

export function assemblyTab(job) {
  let h = toolbar(btn('cnc-labels', 'Print labels') + btn('assembly-booklet', 'Assembly booklet (A4)') + btn('assembly-summary', 'Assembly overview (wall page)'));
  if (!job.units.length) return h + '<p class="empty">No units yet.</p>';
  for (const u of job.units) {
    const roles = new Map();
    for (const p of u.data.parts) { const r = p.role; (roles.get(r) || roles.set(r, []).get(r)).push(p); }
    const cams = u.panels.reduce((a, P) => a + P.ops.filter((o) => o.type === 'MINIFIX_CAM').reduce((s, o) => s + (o.count || 1), 0), 0);
    const dowels = u.panels.reduce((a, P) => a + P.ops.filter((o) => o.type === 'DOWEL').reduce((s, o) => s + (o.count || 1), 0), 0);
    h += `<h4>P${u.pos} · ${esc(u.name)} — ${esc(u.label)}${u.size ? ` · ${u.size.join(' × ')} mm` : ''}</h4>
      <table class="grid"><thead><tr><th>Code</th><th>Part</th><th class="num">L × W × T</th><th>Material</th><th class="num">Qty</th></tr></thead><tbody>
      ${u.data.parts.map((p) => `<tr><td style="font-family:var(--mono)">${esc(p.code)}</td><td>${esc(p.name)}</td><td class="num">${p.L} × ${p.W} × ${p.T}</td><td>${esc(materialName(p.mat))}</td><td class="num">${p.qty}</td></tr>`).join('')}</tbody></table>`;
    const hw = [...u.data.hardware.map((x) => [x.name, x.qty, x.unit]), ...(u.piece ? [] : [...(cams ? [['Cam connector (housing + bolt)', cams, 'pcs']] : []), ...(dowels ? [['Wooden dowel Ø8 × 35', dowels, 'pcs']] : [])])];
    if (hw.length) h += `<p class="hint"><b>Hardware:</b> ${hw.map(([n, q, un]) => `${esc(n)} × ${fmt(q, un === 'm' ? 2 : 0)}${un === 'm' ? ' m' : ''}`).join(' · ')}</p>`;
    if (!cams && !dowels) {
      const plan = u.data.parts.filter((p) => ['Bottom', 'Top', 'Rail', 'Divider', 'FixedShelf'].includes(p.role)).reduce((a, p) => a + connectorPlan(p) * p.qty, 0);
      if (plan) h += `<p class="hint">Connector plan (estimate): ${plan} connectors.</p>`;
    }
    let n = 0;
    h += '<ol style="margin:4px 0 14px 18px;padding:0">';
    for (const [title, rs, note] of STEPS) {
      const parts = rs ? rs.flatMap((r) => roles.get(r) || []) : u.data.parts;
      const extra = title.startsWith('Fit legs') && u.data.hardware.some((x) => /^LG-/.test(x.code));
      if (!parts.length && !extra) continue;
      n++;
      h += `<li style="margin:3px 0"><b>${esc(title)}</b>${rs ? ` — ${parts.map((p) => `${esc(p.name)}${p.qty > 1 ? ` ×${p.qty}` : ''}`).join(', ') || 'legs'}` : ''}${note ? `<br><span class="hint">${esc(note)}</span>` : ''}</li>`;
    }
    h += '</ol>';
  }
  return h;
}

// ------------------------------------------------------------------ Packing
const DENSITY = [['mdf', 750], ['hdf', 850], ['plywood', 650], ['glass', 2500], ['alumin', 2700]];
export function partWeight(r) {
  const b = board(r.mat), name = `${materialName(r.mat)} ${b?.group || ''}`.toLowerCase();
  let d = 680;
  for (const [k, v] of DENSITY) if (name.includes(k)) d = v;
  if (b?.group === 'Glass') d = 2500;
  return (r.L * r.W * r.T / 1e9) * d * (r.qty || 1);
}
const packCat = (role) => (role === 'Front' || role === 'Frame' ? 'Fronts' : role === 'Back' ? 'Back panels' : role === 'Glass' ? 'Glass' : role === 'Profile' ? 'Profiles' : 'Carcass');
export function packages(job) {
  const pid = sha1(job.project).slice(0, 6).toUpperCase();
  const out = [];
  for (const u of job.units) {
    const cats = new Map();
    for (const p of u.data.parts) { if (p.role === 'Worktop') continue; const c = packCat(p.role); (cats.get(c) || cats.set(c, []).get(c)).push(p); }
    const hw = u.data.hardware.filter((x) => !/^AP-/.test(x.code));
    let k = 0;
    for (const [cat, items] of cats) {
      const maxL = Math.max(...items.map((r) => Math.max(r.L, r.W))), maxW = Math.max(...items.map((r) => Math.min(r.L, r.W)));
      const qty = items.reduce((a, r) => a + r.qty, 0), stack = items.reduce((a, r) => a + r.T * r.qty, 0);
      const net = items.reduce((a, r) => a + partWeight(r), 0);
      out.push({ id: `PKG-${pid}-P${u.pos}-${++k}`, unit: u, cat, items, size: [maxL + 40, maxW + 40, stack + 20 + Math.max(qty - 1, 0) * 2], net, gross: net * 1.06 + 0.4 });
    }
    if (hw.length) out.push({ id: `PKG-${pid}-P${u.pos}-${++k}`, unit: u, cat: 'Hardware', hardware: hw, items: [], size: null, net: 0, gross: 0 });
  }
  return out;
}
export function packingTab(job) {
  const pk = packages(job);
  if (!pk.length) return '<p class="empty">No units yet.</p>';
  const tot = pk.reduce((a, p) => a + p.gross, 0);
  let h = `<div class="stats"><div class="stat"><b>${pk.length}</b><span>Packages</span></div><div class="stat"><b>${fmt(tot, 1)} kg</b><span>Gross weight (est.)</span></div></div>
    <p class="hint">Packages split by carcass, back panels, fronts, glass, profiles and hardware. Weights use typical board densities (MDF 750, HDF 850, plywood 650, glass 2500, aluminium 2700, other boards 680 kg/m³) plus 6 % + 0.4 kg packaging — weigh and measure before shipping.</p>`;
  for (const p of pk) {
    h += `<h4>${esc(p.id)} — ${esc(p.cat)} <span class="hint">· P${p.unit.pos} ${esc(p.unit.name)}${p.size ? ` · ${p.size.map((v) => fmt(v)).join(' × ')} mm · net ~${fmt(p.net, 1)} kg · gross ~${fmt(p.gross, 1)} kg` : ''}</span></h4>`;
    if (p.hardware) h += `<p class="hint">${p.hardware.map((x) => `${esc(x.name)} × ${fmt(x.qty, x.unit === 'm' ? 2 : 0)}${x.unit === 'm' ? ' m' : ''}`).join(' · ')}</p>`;
    else h += `<table class="grid"><thead><tr><th>Code</th><th>Part</th><th class="num">Size</th><th>Material</th><th class="num">Qty</th><th class="num">~kg</th></tr></thead><tbody>
      ${p.items.map((r) => `<tr><td style="font-family:var(--mono)">${esc(r.code)}</td><td>${esc(r.name)}</td><td class="num">${r.L} × ${r.W} × ${r.T}</td><td>${esc(materialName(r.mat))}</td><td class="num">${r.qty}</td><td class="num">${fmt(partWeight(r), 1)}</td></tr>`).join('')}</tbody></table>`;
    h += '<p class="hint">☐ quantity ☐ surfaces ☐ edges ☐ labels ☐ hardware ☐ photo</p>';
  }
  return h;
}

// ------------------------------------------------------------------ Work order
export function workOrderTab(job, ctx) {
  const no = `WO-${sha1(`${job.project}|${job.units.map((u) => u.name).join(',')}`).slice(0, 8).toUpperCase()}`;
  const mats = new Map();
  for (const p of ctx.parts) { if (p.role === 'Worktop') continue; const k = `${p.mat}|${p.T}`; const m = mats.get(k) || mats.set(k, { mat: p.mat, T: p.T, n: 0, a: 0 }).get(k); m.n += p.qty; m.a += (p.L * p.W * p.qty) / 1e6; }
  const groups = new Map();
  for (const u of job.units) for (const P of u.panels) for (const o of P.ops) groups.set(o.group, (groups.get(o.group) || 0) + (o.kind === 'DRILL' ? o.count || 1 : 1));
  const unitsMU = new Map();
  for (const u of job.units) for (const P of u.panels) for (const o of P.ops) { const k = machineUnit(o, job.machine); unitsMU.set(k, (unitsMU.get(k) || 0) + 1); }
  let h = toolbar(btn('cnc-labels', 'Print labels'), btn('cnc-machine', 'Machine formats…'));
  h += `<table class="grid"><tbody><tr><td><b>Work order</b></td><td style="font-family:var(--mono)">${no}</td><td><b>Date</b></td><td>${new Date().toISOString().slice(0, 10)}</td></tr>
    <tr><td><b>Project</b></td><td>${esc(job.project)}</td><td><b>Machine</b></td><td>${esc(job.machine.maker)} — ${esc(job.machine.family)}</td></tr></tbody></table>`;
  h += `<h4>Units</h4><table class="grid"><thead><tr><th>Pos.</th><th>Unit</th><th>Description</th><th class="num">W × H × D</th><th class="num">Panels</th><th class="num">CNC ops</th><th>Cut</th><th>Edge</th><th>CNC</th><th>Assembly</th><th>Pack</th><th>QC</th></tr></thead><tbody>
    ${job.units.map((u) => `<tr><td>${u.pos}</td><td style="font-family:var(--mono)">${esc(u.name)}</td><td>${esc(u.label)}</td><td class="num">${u.size ? u.size.join(' × ') : '—'}</td><td class="num">${u.data.parts.reduce((a, p) => a + p.qty, 0)}</td><td class="num">${u.panels.reduce((a, p) => a + p.ops.length, 0)}</td>${'<td>☐</td>'.repeat(6)}</tr>`).join('')}</tbody></table>`;
  h += `<h4>Boards</h4><table class="grid"><thead><tr><th>Material</th><th class="num">T</th><th class="num">Panels</th><th class="num">m²</th><th class="num">Sheets (est.)</th></tr></thead><tbody>
    ${[...mats.values()].map((m) => { const b = board(m.mat); const sa = ((b?.sheetL || 2800) * (b?.sheetW || 2070)) / 1e6; return `<tr><td>${esc(materialName(m.mat))}</td><td class="num">${m.T}</td><td class="num">${m.n}</td><td class="num">${fmt(m.a, 2)}</td><td class="num">${Math.ceil(m.a / (sa * 0.82))}</td></tr>`; }).join('')}</tbody></table>`;
  h += `<h4>CNC by process</h4><table class="grid"><thead><tr><th>Process</th><th class="num">Holes / cuts</th></tr></thead><tbody>
    ${PROCESS_GROUPS.filter((g) => groups.get(g.id)).map((g) => `<tr><td>${esc(g.label)}</td><td class="num">${fmt(groups.get(g.id))}</td></tr>`).join('') || '<tr><td colspan="2">—</td></tr>'}</tbody></table>`;
  h += `<p class="hint">Machine units: ${[...unitsMU].map(([k, v]) => `${esc(k.replace(/_/g, ' ').toLowerCase())} ${v}`).join(' · ') || '—'}</p>`;
  h += '<p class="hint">Sign-off: Cutting ________ Edge banding ________ CNC ________ Assembly ________ Packing ________ QC ________</p>';
  return h;
}

// ------------------------------------------------------------------ Purchasing
const CATS = [
  ['Hinges', (c) => /^HG-/.test(c) && c !== 'HG-PLATE', 'hinge'], ['Hinge plates', (c) => c === 'HG-PLATE', 'other'], ['Drawer runners', (c) => /^RN-/.test(c), 'runner'],
  ['Lift & mechanisms', (c) => /^(LF-|MC-|MX-)/.test(c), 'lift'], ['Handles', (c) => /^PH-/.test(c), 'handle'], ['Legs & clips', (c) => /^LG-/.test(c) || c === 'KB-CLIP', 'leg'],
  ['Handleless profiles', (c) => /^GP-/.test(c), 'profile'], ['Lighting', (c) => /^LED/.test(c), 'led'], ['Connectors & small parts', (c) => /^(SP-|CN-|DW-)/.test(c), 'other'],
  ['Appliances (client-supplied)', (c) => /^AP-/.test(c), null], ['Other', () => true, 'other'],
];
export function purchaseList(job, hardware) {
  const list = hardware.map((x) => ({ ...x }));
  const add = (code, name, qty) => { if (qty > 0) { const ex = list.find((x) => x.code === code); if (ex) ex.qty += qty; else list.push({ code, name, qty, unit: 'pcs' }); } };
  let cams = 0, dowels = 0;
  // free-design pieces already list their connectors in the hardware (joints.js), so only units count from ops
  for (const u of job.units) if (!u.piece) for (const P of u.panels) for (const o of P.ops) { if (o.type === 'MINIFIX_CAM') cams += o.count || 1; if (o.type === 'DOWEL') dowels += o.count || 1; }
  const recipe = CONNECTOR_RECIPES.find((r) => r.id === job.opts.recipe) || CONNECTOR_RECIPES[0];
  add('CN-CAM15', `Cam connector with bolt — ${recipe.label}`, cams);
  add('DW-8X35', 'Wooden dowel Ø8 × 35', dowels);
  for (const x of list) {
    const small = /^(SP-|CN-|DW-|KB-CLIP|HG-PLATE)/.test(x.code);
    x.order = x.unit === 'm' ? Math.ceil(x.qty * 1.05 * 10) / 10 : small ? Math.ceil(x.qty * 1.05) + 2 : Math.ceil(x.qty);
    x.cat = CATS.find(([, f]) => f(x.code));
  }
  return list;
}
export function purchaseTab(job, ctx) {
  const list = purchaseList(job, ctx.hardware);
  if (!list.length) return '<p class="empty">No hardware yet.</p>';
  const r = ctx.rates || {}, cur = r.currency || '€';
  let total = 0, h = '<p class="hint">Hardware from every unit plus the connectors the machining needs. Small parts get 5 % + 2 spares; prices use the Quote rates where one applies.</p>';
  h += `<table class="grid"><thead><tr><th>Code</th><th>Item</th><th class="num">Needed</th><th class="num">Order</th><th>Unit</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead><tbody>`;
  for (const [cat] of CATS) {
    const rows = list.filter((x) => x.cat[0] === cat);
    if (!rows.length) continue;
    h += `<tr class="group"><td colspan="7">${esc(cat)}</td></tr>`;
    for (const x of rows) {
      const rate = x.cat[2] ? r[x.cat[2]] : null, amt = rate != null ? rate * x.order : null;
      if (amt) total += amt;
      h += `<tr><td style="font-family:var(--mono)">${esc(x.code)}</td><td>${esc(x.name)}</td><td class="num">${fmt(x.qty, x.unit === 'm' ? 2 : 0)}</td><td class="num"><b>${fmt(x.order, x.unit === 'm' ? 1 : 0)}</b></td><td>${esc(x.unit)}</td><td class="num">${rate != null ? fmt(rate, 2) : '—'}</td><td class="num">${amt != null ? fmt(amt, 2) : '—'}</td></tr>`;
    }
  }
  h += `<tr class="total"><td colspan="6">Estimated hardware total</td><td class="num">${esc(cur)} ${fmt(total, 2)}</td></tr></tbody></table>`;
  return h;
}

// ------------------------------------------------------------------ Edge banding
export function edgeSummary(parts) {
  const m = new Map();
  for (const p of parts) {
    const e = p.edges || {};
    for (const [k, len] of [['L1', p.L], ['L2', p.L], ['W1', p.W], ['W2', p.W]]) {
      if (!banded(e[k])) continue;
      const key = `${e[k]}|${p.mat}`;
      const g = m.get(key) || m.set(key, { band: e[k], mat: p.mat, metres: 0, parts: [] }).get(key);
      g.metres += (len * p.qty) / 1000;
      if (!g.parts.includes(p)) g.parts.push(p);
    }
  }
  return [...m.values()].sort((a, b) => b.metres - a.metres);
}
export function edgeTab(ctx) {
  const S = edgeSummary(ctx.parts);
  if (!S.length) return '<p class="empty">No edge banding in this project.</p>';
  const tot = S.reduce((a, g) => a + g.metres, 0);
  let h = `<div class="stats"><div class="stat"><b>${fmt(tot, 1)} m</b><span>Edge banding</span></div><div class="stat"><b>${fmt(tot * 1.1, 1)} m</b><span>Order (+10 %)</span></div></div>
    <table class="grid"><thead><tr><th>Band</th><th>Colour / decor (matches the board)</th><th class="num">Metres</th><th class="num">+10 %</th></tr></thead><tbody>
    ${S.map((g) => `<tr><td>${esc(g.band)}</td><td>${esc(materialName(g.mat))}</td><td class="num">${fmt(g.metres, 2)}</td><td class="num">${fmt(g.metres * 1.1, 1)}</td></tr>`).join('')}</tbody></table>`;
  for (const g of S) {
    h += `<h4>${esc(g.band)} · ${esc(materialName(g.mat))}</h4><table class="grid"><thead><tr><th>Part</th><th>Units</th><th class="num">L × W</th><th class="num">Qty</th><th>Banded edges</th><th class="num">m</th></tr></thead><tbody>
      ${g.parts.map((p) => { const ks = ['L1', 'L2', 'W1', 'W2'].filter((k) => p.edges[k] === g.band); const mm = ks.reduce((a, k) => a + (k[0] === 'L' ? p.L : p.W), 0) * p.qty / 1000; return `<tr><td>${esc(p.name)}</td><td>${esc((p.units || []).join(', '))}</td><td class="num">${p.L} × ${p.W}</td><td class="num">${p.qty}</td><td>${ks.join(' ')}</td><td class="num">${fmt(mm, 2)}</td></tr>`; }).join('')}</tbody></table>`;
  }
  return h;
}

// ------------------------------------------------------------------ Handleless profile bars (first-fit decreasing)
export const BAR_STOCK = { horizontal: [2350, 3900], vertical: [2350, 2550] };
/** First-fit decreasing; kerf only between cuts; a new bar takes the shortest stock length that fits the cut. */
export function optimiseBars(cuts, { kerf = 3, candidates = BAR_STOCK.horizontal } = {}) {
  const cand = [...candidates].sort((a, b) => a - b);
  const bars = [];
  for (const cut of [...cuts].sort((a, b) => b - a)) {
    const need = (b) => cut + (b.cuts.length ? kerf : 0);
    let bar = bars.find((b) => b.remaining >= need(b));
    if (!bar) { const stock = cand.find((l) => l >= cut) || cand[cand.length - 1] || cut; bar = { stock, cuts: [], remaining: stock, over: cut > stock }; bars.push(bar); }
    bar.remaining -= need(bar);
    bar.cuts.push(cut);
  }
  for (const b of bars) { b.used = b.stock - b.remaining; b.waste = (Math.max(0, b.remaining) / b.stock) * 100; }
  return bars;
}
export function profilePieces(job) {
  const groups = new Map();
  for (const u of job.units) {
    const prof = (u.data.prims || []).filter((p) => p.role === 'Profile' && p.t === 'box');
    const byBase = new Map();
    for (const p of prof) { const k = p.code.replace(/-[A-Z]$/, ''); (byBase.get(k) || byBase.set(k, []).get(k)).push(p); }
    for (const list of byBase.values()) {
      const web = list.find((p) => /-W$/.test(p.code)) || list.reduce((a, p) => (Math.max(...p.size) > Math.max(...a.size) ? p : a));
      const len = Math.round(Math.max(...web.size));
      const vertical = web.size[2] === Math.max(...web.size);
      const key = `${web.label}|${web.mat}|${vertical ? 'V' : 'H'}`;
      const g = groups.get(key) || groups.set(key, { name: web.label, mat: web.mat, vertical, cuts: [] }).get(key);
      g.cuts.push(len);
    }
  }
  return [...groups.values()];
}
export function profilesTab(job, { kerf = 3 } = {}) {
  const groups = profilePieces(job);
  if (!groups.length) return '<p class="empty">No handleless profiles in this project.</p>';
  let h = `<p class="hint">First-fit decreasing, ${kerf} mm saw kerf between cuts. Stock lengths: horizontal ${BAR_STOCK.horizontal.join(' / ')} mm, vertical ${BAR_STOCK.vertical.join(' / ')} mm — edit to your supplier's bars.</p>`;
  for (const g of groups) {
    const bars = optimiseBars(g.cuts, { kerf, candidates: g.vertical ? BAR_STOCK.vertical : BAR_STOCK.horizontal });
    const used = bars.reduce((a, b) => a + b.stock, 0), net = g.cuts.reduce((a, c) => a + c, 0);
    h += `<h4>${esc(g.name)} · ${esc(materialName(g.mat))}${g.vertical ? ' · vertical' : ''} — ${bars.length} bar${bars.length > 1 ? 's' : ''}, ${g.cuts.length} cuts, ${fmt(net / 1000, 2)} m net / ${fmt(used / 1000, 2)} m stock (${fmt((1 - net / used) * 100, 1)} % waste)</h4>
      <table class="grid"><thead><tr><th>Bar</th><th class="num">Length</th><th>Cuts (mm)</th><th class="num">Used</th><th class="num">Off-cut</th><th class="num">Waste</th><th>Layout</th></tr></thead><tbody>`;
    bars.forEach((b, i) => {
      let x = 0;
      const s = 220 / b.stock;
      const rects = b.cuts.map((c, k) => { const r = `<rect x="${(x * s).toFixed(1)}" y="2" width="${Math.max(1, c * s).toFixed(1)}" height="12" fill="${k % 2 ? '#94a3b8' : '#64748b'}"><title>${c} mm</title></rect>`; x += c + kerf; return r; }).join('');
      h += `<tr><td>${i + 1}</td><td class="num">${b.stock}</td><td>${b.cuts.join(' + ')}${b.over ? ' ⚠ longer than stock — joint needed' : ''}</td><td class="num">${fmt(b.used)}</td><td class="num">${fmt(Math.max(0, b.remaining))}</td><td class="num">${fmt(b.waste, 1)} %</td>
        <td><svg width="222" height="16" viewBox="0 0 222 16"><rect x="0" y="2" width="220" height="12" fill="none" stroke="#999"/>${rects}</svg></td></tr>`;
    });
    h += '</tbody></table>';
  }
  return h;
}
