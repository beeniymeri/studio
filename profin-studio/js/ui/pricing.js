// Live pricing in the interface (numbers from js/core/pricing.js):
//   • the status pill shows the project total, updated after every change (click: the Quote report)
//   • the inspector's "Price" section shows the selected item's price with a breakdown popover
//   • Tools ▸ Price book… edits the company price book: boards per m² by group, edging, hardware per category and per
//     code, labour % and per unit type, margin, VAT, currency
//   • price lock: once an offer is sent, the project keeps a snapshot of the book (js/modules/project.js), so later
//     price changes do not alter it; "Use today's prices" removes the lock.

import { register } from '../core/registry.js';
import { priceOf, instancePrice, bookFor, saveBook, setBookRate, fullBook, quantities, hwKey, BOARD_GROUPS, HW_KEYS, UNIT_TYPES } from '../core/pricing.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (v, c) => `${c} ${Number(v || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const money0 = (v, c) => `${c} ${Math.round(v || 0).toLocaleString('en-GB')}`;
const HW_LABELS = { hinge: 'Hinge', runner: 'Drawer runner (pair)', lift: 'Lift-up fitting', handle: 'Handle', leg: 'Leg / clip', led: 'LED strip (m)', profile: 'Handleless channel (m)', other: 'Small hardware' };
const TYPE_LABELS = { base: 'Base unit', drawers: 'Drawer unit', sink: 'Sink unit', wall: 'Wall unit', tall: 'Tall unit', corner: 'Corner unit', other: 'Other unit' };

export function installPricing(app) {
  const M = app.model;
  const bar = document.querySelector('#statusbar'), meta = document.querySelector('#status-meta');
  const pill = document.createElement('button');
  pill.id = 'status-price';
  pill.className = 'status-price';
  pill.title = 'Live price — click for the quote';
  meta?.after(pill);
  if (!meta) bar?.append(pill);
  pill.onclick = () => app.openReports('quote');

  app.book = app.book || fullBook();
  /** The book this project is priced with (its locked snapshot, or the company's). */
  app.priceBook = () => bookFor(M, app.book);
  let t = 0;
  const update = () => {
    t = 0;
    if (!M.instances.size) { pill.hidden = true; return; }
    const t0 = performance.now();
    const Q = priceOf(M, app.priceBook()), c = Q.currency, locked = !!M.room.project?.pricebook;
    app.livePriceMs = performance.now() - t0; // what a change costs the price (the walkthrough checks it)
    pill.hidden = false;
    pill.innerHTML = `${locked ? '<span class="lock" title="Prices locked by the sent offer">🔒</span>' : ''}<b>${esc(money0(Q.total, c))}</b>`;
    pill.title = `Live price incl. VAT — materials ${money(Q.materials, c)} · labour ${money(Q.labour, c)}${Q.margin ? ` · margin ${money(Q.margin, c)}` : ''} · VAT ${money(Q.vat, c)}${locked ? ' · prices locked by the sent offer' : ''}. Click for the quote.`;
    app.livePrice = Q;
  };
  app.refreshPrice = () => { clearTimeout(t); update(); };
  /** Replace the company price book (supplier catalogues, js/modules/suppliers.js); a project with locked prices keeps them. */
  app.setPriceBook = (b) => { app.book = fullBook(b); saveBook(app.book); app.refreshPrice(); };
  M.on((type) => { if (type === 'selection') return; clearTimeout(t); t = setTimeout(update, 30); });
  update();

  /** Change one rate (a Quote-tab key, 'unit:type' or 'code:CODE'): in the project's locked book, or the company's. */
  app.setRate = (key, value) => {
    if (M.room.project?.pricebook) M.op('Edit locked prices', () => M.updateRoom((r) => { r.project = { ...r.project, pricebook: setBookRate(fullBook(r.project.pricebook), key, value) }; }));
    else { setBookRate(app.book, key, value); saveBook(app.book); }
    app.refreshPrice();
  };

  register.command('unlock-prices', () => {
    if (!M.room.project?.pricebook) return;
    M.op("Use today's prices", () => M.updateRoom((r) => { const p = { ...r.project }; delete p.pricebook; r.project = p; }));
    app.refreshPrice();
    app.toast("This project now uses today's price book.");
    if (!document.querySelector('#modal').classList.contains('hidden')) app.openReports('quote');
  });
  register.command('price-book', () => priceBookDialog(app), { menu: 'tools', label: 'Price book…', group: 'Project', desc: 'Board prices per m², edging, hardware per code, labour per unit type, margin and VAT' });

  // inspector: the selected item's price, with its breakdown in a popover
  register.inspector({
    id: 'price', title: 'Price', kinds: ['cabinet', 'worktop', 'panel', 'group', 'accessory'],
    applies: () => true,
    html: (spec, h) => priceSection(app, h.inst || M.selected()[0]),
  });
}

function priceSection(app, inst) {
  if (!inst) return '';
  const Q = instancePrice(app.model, inst.id, app.priceBook());
  if (!Q) return '';
  const c = Q.currency;
  if (!Q.total) return '<p class="hint">Not priced: appliances, sinks and decor are client-supplied.</p>';
  const rows = Q.lines.map((l) => `<tr><td>${esc(l.item)}</td><td class="num">${l.unit === 'pcs' ? Math.round(l.qty) : l.qty.toFixed(2)} ${esc(l.unit)}</td><td class="num">${esc(money(l.qty * l.rate, c))}</td></tr>`).join('');
  const pid = `price-pop-${inst.id}`;
  return `<div class="price-line"><div><b class="price-big">${esc(money(Q.net, c))}</b><span>excl. VAT · ${esc(money(Q.total, c))} incl.</span></div>
    <button class="btn" popovertarget="${pid}">Breakdown</button></div>
    <div id="${pid}" popover class="price-pop"><h4>Price breakdown</h4><table class="grid"><tbody>${rows}
      <tr class="total"><td colspan="2">Materials & hardware</td><td class="num">${esc(money(Q.materials, c))}</td></tr>
      <tr><td colspan="2">Labour${Q.unitLabour ? ` (incl. ${esc(money(Q.unitLabour, c))} per unit)` : ''}</td><td class="num">${esc(money(Q.labour, c))}</td></tr>
      ${Q.margin ? `<tr><td colspan="2">Margin</td><td class="num">${esc(money(Q.margin, c))}</td></tr>` : ''}
      <tr><td colspan="2">VAT</td><td class="num">${esc(money(Q.vat, c))}</td></tr>
      <tr class="total"><td colspan="2">Total</td><td class="num">${esc(money(Q.total, c))}</td></tr></tbody></table>
      <p class="hint">Same rates as the Quote report${app.model.room.project?.pricebook ? ' (locked by the sent offer)' : ''}.</p></div>`;
}

function priceBookDialog(app) {
  const M = app.model, locked = !!M.room.project?.pricebook, b = app.priceBook();
  const f = (key, label, value, extra = '') => `<label class="f"><span>${esc(label)}</span><input type="number" step="any" data-pb="${esc(key)}" value="${value ?? ''}" ${extra}/></label>`;
  // hardware codes used in this project, so a price can be set per code
  const lookup = (id) => M.definitions.get(id), used = new Map();
  for (const inst of M.instances.values()) { const d = lookup(inst.defId); if (!d) continue; for (const h of quantities(d, lookup).hw.values()) { const u = used.get(h.code) || { ...h, qty: 0 }; u.qty += h.qty; used.set(h.code, u); } }
  const codes = [...used.values()].filter((h) => hwKey(h.code)).sort((x, y) => x.code.localeCompare(y.code));
  const body = app.modal('Price book', `
    ${locked ? `<div class="note-bar"><b>🔒 This project's prices are locked</b> by its sent offer: changes here apply to this project only. <button class="btn" data-pb-unlock>Use today's prices</button></div>` : '<p class="hint">The company price book: every project not yet sent is priced with it. Changes show at once in the status bar.</p>'}
    <h4>Boards (per m²) and edging</h4>
    <div class="fields">${BOARD_GROUPS.map((g) => f(g, g, b.boards[g])).join('')}${Object.keys(b.boards).filter((g) => !BOARD_GROUPS.includes(g)).map((g) => f(g, g, b.boards[g])).join('')}${f('edging', 'Edge banding (per m)', b.edging)}
      <label class="f"><span>Currency</span><input data-pb="currency" value="${esc(b.currency)}"/></label></div>
    <h4>Hardware (per piece)</h4>
    <div class="fields">${HW_KEYS.map((k) => f(k, HW_LABELS[k], b.hardware[k])).join('')}</div>
    ${codes.length ? `<h4>Per code <span class="hint-inline">overrides the category; leave empty to use it</span></h4>
    <table class="grid"><thead><tr><th>Code</th><th>Item</th><th class="num">In project</th><th class="num">Price</th></tr></thead><tbody>
    ${codes.map((h) => `<tr><td>${esc(h.code)}</td><td>${esc(h.name)}</td><td class="num">${Math.round(h.qty * 100) / 100}</td><td class="num"><input type="number" step="any" data-pb="code:${esc(h.code)}" value="${b.codes[h.code] ?? ''}" placeholder="${b.hardware[hwKey(h.code)] ?? ''}"/></td></tr>`).join('')}</tbody></table>` : ''}
    <h4>Labour, margin, VAT</h4>
    <div class="fields">${f('labour', 'Labour (% of materials)', b.labour)}${f('margin', 'Margin (%)', b.margin)}${f('vat', 'VAT (%)', b.vat)}</div>
    <h4>Labour per unit <span class="hint-inline">added to the % above</span></h4>
    <div class="fields">${UNIT_TYPES.map((k) => f(`unit:${k}`, TYPE_LABELS[k], b.unitLabour[k])).join('')}</div>
    <div class="stats" style="margin-top:10px"><div class="stat"><b id="pb-total"></b><span>This project, incl. VAT</span></div></div>`, { actions: '<button class="btn" data-pb-quote>Open the quote</button>' });
  const total = () => { const Q = priceOf(M, app.priceBook()); body.querySelector('#pb-total').textContent = money(Q.total, Q.currency); };
  total();
  body.onchange = (e) => {
    const k = e.target.dataset.pb;
    if (!k) return;
    app.setRate(k, k === 'currency' ? e.target.value : e.target.value === '' && (k.startsWith('code:') || k.startsWith('decor:')) ? '' : e.target.value);
    total();
  };
  body.onclick = (e) => { if (e.target.closest('[data-pb-unlock]')) { app.cmd('unlock-prices'); priceBookDialog(app); } };
  document.querySelector('[data-pb-quote]').onclick = () => app.openReports('quote');
}
