// PROFIN panel labels: one label per physical panel copy with a Code-128B barcode (SVG), sizes,
// material, edge-banding diagram and the machining summary. Returns a complete printable HTML page.

import { materialName, board } from '../core/materials.js';
import { code128SVG } from './barcode.js';
import { OP_TYPES } from './machining.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const banded = (e) => e && e !== '-' && e !== 'none';

/** Edge diagram: the panel as a rectangle, banded edges drawn thick, grain arrow when the board has grain. */
export function edgeDiagram(edges = {}, grain = false, L = 2, W = 1) {
  const w = 120, h = Math.max(36, Math.min(70, (W / L) * 120)), x = 26, y = 12;
  const E = (on, x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${on ? '#c2410c' : '#9ca3af'}" stroke-width="${on ? 4 : 1}" ${on ? '' : 'stroke-dasharray="3 2"'}/>`;
  const T = (tx, ty, s, a = 'middle') => `<text x="${tx}" y="${ty}" font-size="8" text-anchor="${a}" fill="#333">${esc(s)}</text>`;
  return `<svg class="edges" viewBox="0 0 ${w + 52} ${h + 26}" width="${w + 52}" height="${h + 26}">
    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#f7f4ee" stroke="none"/>
    ${E(banded(edges.L1), x, y + h, x + w, y + h)}${E(banded(edges.L2), x, y, x + w, y)}${E(banded(edges.W1), x, y, x, y + h)}${E(banded(edges.W2), x + w, y, x + w, y + h)}
    ${T(x + w / 2, y + h + 11, `L1 ${banded(edges.L1) ? edges.L1 : '—'}`)}${T(x + w / 2, y - 3, `L2 ${banded(edges.L2) ? edges.L2 : '—'}`)}
    ${T(x - 3, y + h / 2 + 3, `W1`, 'end')}${T(x + w + 3, y + h / 2 + 3, `W2`, 'start')}
    ${grain ? `<path d="M${x + 20} ${y + h / 2} H${x + w - 20} M${x + w - 28} ${y + h / 2 - 5} L${x + w - 20} ${y + h / 2} L${x + w - 28} ${y + h / 2 + 5}" stroke="#7c5e42" stroke-width="1.5" fill="none"/>${T(x + w / 2, y + h / 2 - 5, 'grain')}` : ''}
  </svg>`;
}

export function opsSummary(P) {
  const by = new Map();
  for (const op of P.ops) by.set(op.type, (by.get(op.type) || 0) + (op.kind === 'DRILL' ? op.count || 1 : 1));
  return [...by].map(([t, n]) => `${OP_TYPES[t]?.label || t} ×${n}`).join(' · ');
}

/** All labels for a job (glass and worktops excluded). */
export function labelItems(job) {
  const items = [];
  for (const u of job.units) for (const P of u.panels) {
    if (P.role === 'Glass' || P.role === 'Worktop') continue;
    const id = u.ids[P.code];
    if (!id) continue;
    items.push({ u, P, id });
  }
  return items;
}

export function labelSheetHTML(job, { title = job.project, date = new Date() } = {}) {
  const items = labelItems(job);
  const card = ({ u, P, id }) => {
    const b = board(P.mat);
    return `<div class="lbl">
      <div class="top"><b>${esc(title)}</b><span>P${u.pos}-${esc(P.code)} · ${id.copy}/${id.qty}</span></div>
      <div class="name">${esc(P.name)}</div>
      <div class="dims">${P.L} × ${P.W} × ${P.T} mm</div>
      <div class="bc">${code128SVG(id.barcode, { h: 34, m: 1.2 })}<div class="bct">${esc(id.barcode)}</div></div>
      <div class="row"><div class="mat"><span class="chip" style="background:${esc(b?.color || '#ccc')}"></span>${esc(materialName(P.mat))}<br><small>${esc(P.mat)}${b?.grain ? ' · grain along length' : ''}</small></div>${edgeDiagram(P.edges, !!b?.grain, P.L, P.W)}</div>
      <div class="ops">${esc(opsSummary(P) || 'No machining')}</div>
      <div class="foot"><span>${esc(u.label)}</span><span>Pos. ${u.pos} · ${esc(u.name)} · ${esc(P.code)}</span></div>
    </div>`;
  };
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Panel labels</title>
<style>
  @page { size: A4; margin: 7mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 11px/1.3 system-ui, -apple-system, Segoe UI, sans-serif; color: #111; background: #fff; }
  header { display: flex; justify-content: space-between; padding: 6px 2px 10px; border-bottom: 1px solid #ddd; margin-bottom: 8px; }
  header button { font: inherit; padding: 4px 12px; }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4mm; }
  .lbl { border: 1px solid #333; border-radius: 2mm; padding: 2.5mm 3mm; break-inside: avoid; page-break-inside: avoid; min-height: 62mm; display: flex; flex-direction: column; gap: 1.2mm; }
  .top { display: flex; justify-content: space-between; font-size: 10px; }
  .name { font-size: 13px; font-weight: 600; }
  .dims { font-size: 18px; font-weight: 700; letter-spacing: .3px; }
  .bc svg { width: 100%; height: 34px; display: block; }
  .bct { font: 11px/1.2 ui-monospace, Consolas, monospace; text-align: center; letter-spacing: 1px; }
  .row { display: flex; justify-content: space-between; align-items: center; gap: 2mm; }
  .chip { display: inline-block; width: 10px; height: 10px; border: 1px solid #555; margin-right: 4px; vertical-align: -1px; }
  .mat small { color: #555; }
  .ops { font-size: 9.5px; color: #333; }
  .foot { margin-top: auto; display: flex; justify-content: space-between; font-size: 9px; color: #555; border-top: 1px dashed #bbb; padding-top: 1mm; }
  @media print { header { display: none; } }
</style></head><body>
<header><div><b>Panel labels</b> · ${esc(title)} · ${items.length} labels · ${date.toISOString().slice(0, 10)}</div><button onclick="print()">Print</button></header>
<div class="grid">${items.map(card).join('')}</div>
</body></html>`;
}
