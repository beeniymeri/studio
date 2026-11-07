// Reports: summary, cut list, hardware, sheet nesting, quote. Everything is computed from the
// model (definition parts × copies, including copies nested inside groups).

import { buildDef } from '../core/catalog.js';
import { board, materialName } from '../core/materials.js';
import { swatchCSS } from './thumbs.js';
import { REGISTRY } from '../core/registry.js';
import { nestParts, loadNestSettings, renderNestTab } from '../modules/nesting.js';
import { priceOf, bookFromRates } from '../core/pricing.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n, d = 0) => Number(n).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });

export const DEFAULT_RATES = {
  currency: '€', Carcass: 22, Fronts: 55, Backs: 6, Worktops: 260, Glass: 70, edging: 1.2,
  hinge: 4.5, runner: 22, lift: 85, handle: 7, leg: 1.2, led: 14, profile: 18, other: 2, labour: 25, vat: 18,
};

export function collect(model) {
  const lookup = (id) => model.definitions.get(id);
  const parts = [], hardware = [];
  let units = 0;
  const addDef = (def, mult, owner) => {
    const data = buildDef(def, lookup);
    if (def.kind === 'group') { for (const ch of def.spec.children) { const cd = lookup(ch.defId); if (cd) addDef(cd, mult, owner); } return; }
    if (def.staging) return; // staging decor (js/modules/staging.js) is never furniture: no parts, hardware or units
    if (def.kind !== 'accessory') units += mult;
    for (const p of data.parts) {
      const key = `${p.role.replace(/Left|Right/, '')}|${p.L}|${p.W}|${p.T}|${p.mat}|${JSON.stringify(p.edges)}`;
      const ex = parts.find((x) => x.key === key);
      const name = p.name.replace(/\s\d+(\.\d+)?$/, '');
      if (ex) { ex.qty += p.qty * mult; if (!ex.units.includes(owner)) ex.units.push(owner); }
      else parts.push({ ...p, name, qty: p.qty * mult, key, units: [owner] });
    }
    for (const h of data.hardware) {
      const ex = hardware.find((x) => x.code === h.code && x.name === h.name);
      if (ex) ex.qty = Math.round((ex.qty + h.qty * mult) * 100) / 100; else hardware.push({ ...h, qty: h.qty * mult });
    }
  };
  for (const inst of model.instances.values()) { const d = lookup(inst.defId); if (d) addDef(d, 1, d.name); }
  parts.sort((a, b) => (a.mat + a.T).localeCompare(b.mat + b.T) || b.L - a.L);
  return { parts, hardware, units };
}

function summary(parts) {
  const mats = new Map(), edges = new Map();
  for (const p of parts) {
    if (p.linear) continue; // profiles (metres, Profiles tab), not board area
    const k = `${p.mat}|${p.T}`;
    const m = mats.get(k) || { mat: p.mat, T: p.T, area: 0, count: 0 };
    m.area += (p.L * p.W * p.qty) / 1e6;
    m.count += p.qty;
    mats.set(k, m);
    const add = (type, len) => { if (type && type !== '-') edges.set(type, (edges.get(type) || 0) + (len * p.qty) / 1000); };
    if (p.edgeLen) for (const [type, len] of Object.entries(p.edgeLen)) add(type, len); // shaped boards: real outline length
    else { add(p.edges.L1, p.L); add(p.edges.L2, p.L); add(p.edges.W1, p.W); add(p.edges.W2, p.W); }
  }
  for (const m of mats.values()) {
    const b = board(m.mat);
    const sheetA = ((b?.sheetL || 2800) * (b?.sheetW || 2070)) / 1e6;
    m.sheets = Math.ceil(m.area / (sheetA * 0.82));
    m.group = b?.group || 'Other';
  }
  return { mats: [...mats.values()], edges: [...edges.entries()] };
}

// Sheet nesting: the optimiser lives in js/modules/nesting.js (MaxRects / guillotine / panel saw,
// best-of search). Options default to the settings saved from the Sheet layout tab.
export function nest(parts, opts = {}) {
  const t = opts.trim, o = typeof t === 'number' ? { ...opts, trimL: t, trimR: t, trimT: t, trimB: t } : opts;
  return nestParts(parts, { ...loadNestSettings(), ...o });
}

/** The quote: the live price (js/core/pricing.js) with these rates; `rates.book` carries per-code and per-unit prices. */
export function quote(model, rates) {
  return priceOf(model, rates.book || bookFromRates(rates));
}

const csv = (rows) => '﻿' + rows.map((r) => r.map((v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(';')).join('\r\n');
export const cutListCSV = (parts) => csv([['No', 'Units', 'Part', 'Role', 'Length', 'Width', 'Thickness', 'Qty', 'Material', 'Edge L1', 'Edge L2', 'Edge W1', 'Edge W2'],
  ...parts.map((p, i) => [i + 1, p.units.join(', '), p.name, p.role, p.L, p.W, p.T, p.qty, materialName(p.mat), p.edges.L1, p.edges.L2, p.edges.W1, p.edges.W2])]);
export const bomCSV = (hw) => csv([['Code', 'Item', 'Qty', 'Unit'], ...hw.map((h) => [h.code, h.name, h.qty, h.unit])]);

export function renderReports(model, tab, rates) {
  const { parts, hardware, units } = collect(model);
  const S = summary(parts);
  const tabs = [['summary', 'Summary'], ['cut', 'Cut list'], ['hw', 'Hardware'], ['nest', 'Sheet layout'], ['quote', 'Quote'], ...REGISTRY.reportTabs.map((t) => [t.id, t.label])];
  let h = `<div class="rtabs">${tabs.map(([k, l]) => `<button data-rtab="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const sw = (m) => `<span class="swatch" style="background:${swatchCSS(m)}"></span>`;
  if (tab === 'summary') {
    const area = S.mats.reduce((a, m) => a + m.area, 0), edge = S.edges.reduce((a, [, v]) => a + v, 0);
    h += `<div class="stats"><div class="stat"><b>${units}</b><span>Units, worktops & boards</span></div><div class="stat"><b>${parts.reduce((a, p) => a + p.qty, 0)}</b><span>Panels to cut</span></div>
      <div class="stat"><b>${fmt(area, 2)} m²</b><span>Board area</span></div><div class="stat"><b>${fmt(edge, 1)} m</b><span>Edge banding</span></div><div class="stat"><b>${fmt(hardware.reduce((a, x) => a + (x.unit === 'm' ? 0 : x.qty), 0))}</b><span>Hardware pieces</span></div></div>
      <table class="grid"><thead><tr><th>Material</th><th>Thickness</th><th class="num">Panels</th><th class="num">m²</th><th class="num">Sheets (est.)</th></tr></thead><tbody>
      ${S.mats.map((m) => `<tr><td>${sw(m.mat)}${esc(materialName(m.mat))}</td><td>${m.T} mm</td><td class="num">${m.count}</td><td class="num">${fmt(m.area, 2)}</td><td class="num">${m.group === 'Worktops' ? '—' : m.sheets}</td></tr>`).join('')}</tbody></table>
      <h4>Edge banding</h4><table class="grid"><thead><tr><th>Type</th><th class="num">Metres</th><th class="num">+10 %</th></tr></thead><tbody>
      ${S.edges.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${fmt(v, 1)}</td><td class="num">${fmt(v * 1.1, 1)}</td></tr>`).join('') || '<tr><td colspan="3">—</td></tr>'}</tbody></table>`;
  }
  if (tab === 'cut') {
    let last = null, n = 0;
    h += `<table class="grid"><thead><tr><th>#</th><th>Part</th><th>Units</th><th class="num">L</th><th class="num">W</th><th class="num">T</th><th class="num">Qty</th><th>L1</th><th>L2</th><th>W1</th><th>W2</th></tr></thead><tbody>`;
    for (const p of parts) {
      if (`${p.mat}|${p.T}` !== last) { last = `${p.mat}|${p.T}`; h += `<tr class="group"><td colspan="11">${sw(p.mat)}${esc(materialName(p.mat))} · ${p.T} mm</td></tr>`; }
      h += `<tr><td>${++n}</td><td>${esc(p.name)}</td><td>${esc(p.units.join(', '))}</td><td class="num">${p.L}</td><td class="num">${p.W}</td><td class="num">${p.T}</td><td class="num">${p.qty}</td><td>${p.edges.L1}</td><td>${p.edges.L2}</td><td>${p.edges.W1}</td><td>${p.edges.W2}</td></tr>`;
    }
    h += '</tbody></table>' + (parts.length ? '' : '<p class="empty">No panels yet.</p>');
  }
  if (tab === 'hw') {
    h += `<table class="grid"><thead><tr><th>Code</th><th>Item</th><th class="num">Qty</th><th>Unit</th></tr></thead><tbody>
      ${hardware.map((x) => `<tr><td style="font-family:var(--mono)">${esc(x.code)}</td><td>${esc(x.name)}</td><td class="num">${fmt(x.qty, x.unit === 'm' ? 2 : 0)}</td><td>${esc(x.unit)}</td></tr>`).join('') || '<tr><td colspan="4">—</td></tr>'}</tbody></table>`;
  }
  if (tab === 'nest') h += renderNestTab(parts, { swatch: sw });
  const ext = REGISTRY.reportTabs.find((t) => t.id === tab);
  if (ext) h += ext.html(model, { collect, parts, hardware, rates, buildDef, lookup: (id) => model.definitions.get(id) });
  if (tab === 'quote') {
    const Q = quote(model, rates), c = rates.currency, locked = model.room.project?.pricebook;
    h += `${locked ? `<div class="note-bar"><b>🔒 Prices locked</b> — this project keeps the price book from when its offer was sent. Edits here change only this project. <button class="btn" data-cmd-reg="unlock-prices">Use today's prices</button></div>` : ''}
      <table class="grid"><thead><tr><th>Item</th><th class="num">Qty</th><th>Unit</th><th class="num">Rate (${esc(c)})</th><th class="num">Amount</th></tr></thead><tbody>
      ${Q.lines.map((l) => `<tr><td>${esc(l.item)}</td><td class="num">${fmt(l.qty, l.unit === 'pcs' ? 0 : 2)}</td><td>${l.unit}</td><td class="num"><input type="number" step="0.5" data-rate="${esc(l.rateKey)}" value="${l.rate}"/></td><td class="num">${fmt(l.qty * l.rate, 2)}</td></tr>`).join('')}
      <tr class="total"><td colspan="4">Materials & hardware</td><td class="num">${fmt(Q.materials, 2)}</td></tr>
      <tr><td colspan="3">Labour, assembly & installation${Q.unitLabour ? ` <span class="hint-inline">incl. ${fmt(Q.unitLabour, 2)} per-unit labour</span>` : ''}</td><td class="num"><input type="number" data-rate="labour" value="${rates.labour}"/> %</td><td class="num">${fmt(Q.labour, 2)}</td></tr>
      ${Q.margin || rates.margin ? `<tr><td colspan="3">Margin</td><td class="num"><input type="number" data-rate="margin" value="${rates.margin || 0}"/> %</td><td class="num">${fmt(Q.margin, 2)}</td></tr>` : ''}
      <tr><td colspan="3">VAT</td><td class="num"><input type="number" data-rate="vat" value="${rates.vat}"/> %</td><td class="num">${fmt(Q.vat, 2)}</td></tr>
      <tr class="total"><td colspan="4">Total</td><td class="num">${esc(c)} ${fmt(Q.total, 2)}</td></tr></tbody></table>
      <p class="hint">The same price shows live in the status bar and per unit in the inspector. Rates come from the company price book (Tools ▸ Price book… for per-code hardware, labour per unit type and margin). Appliances, sinks and decor are excluded (client-supplied).</p>
      <div class="btn-row">${REGISTRY.commands['price-book'] ? '<button class="btn" data-cmd-reg="price-book">Price book…</button>' : ''}${REGISTRY.commands['quick-offer'] ? '<button class="btn primary" data-cmd-reg="quick-offer">Quick offer from this quote</button><button class="btn" data-rtab="offer">Offer tab</button>' : ''}</div>`;
  }
  return h;
}
