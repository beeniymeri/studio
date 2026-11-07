// Project & offer, wall layout and the tools launcher.
//   • Project / client / offer data saved with the project (room.project), company details kept in
//     this browser; yearly numbering PRJ-yyyy-nnnnn, OF-yyyy-nnnn and payment slips FP-yyyy-nnnn.
//   • Offer: lines derived from the model (furniture, floor, skirting, wall decor, worktop
//     machining, transport, installation) plus extra / imported lines; line and global discounts,
//     VAT, payments ledger and balance; A4 print in English / Albanian / German with 3 themes.
//   • Internal costing: markup on cost for the model lines, cost per extra line, gross margin —
//     shown in the app only, never on customer documents.
//   • Versions: every issued offer is an immutable snapshot (≤ 30) — print, compare, restore.
//   • Quick offer: one click from the Quote / Offer tab (numbers, date, version, print).
//   • Wall layout: what stands in front of one wall — used and free lengths, gaps, collisions,
//     clearances, align / distribute along the wall, filler suggestions and an elevation.
//   • Launcher: every tool in one searchable panel.

import { register, REGISTRY } from '../core/registry.js';
import { wallFrame, projectOnWall } from '../core/room.js';
import { materialName } from '../core/materials.js';
import { floorStats, skirtingStats } from './floors.js';
import { buildDecor } from './decor.js';
import { recordOffer } from './offer-register.js';
import { labels, ledger, snapshot, addVersion, fromSnapshot, compare, restoreOffer, PRINT_LANGS, PRINT_THEMES, PAYMENT_KINDS } from './offer-tools.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v) || 0));
const money = (v, c = '€') => `${c} ${Number(v || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (v) => `${Number(v || 0).toLocaleString('en-GB', { maximumFractionDigits: 1 })} %`;
const num = (v) => { const n = parseFloat(String(v ?? '').trim().replace(',', '.')); return isFinite(n) ? n : 0; };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (iso, n) => { const d = new Date(iso || today()); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const wallLetter = (room, w) => String.fromCharCode(65 + (room.walls.indexOf(w) % 26));
const clone = (o) => JSON.parse(JSON.stringify(o));

let REP = null; // reports (quote) — loaded at start, it imports the catalog
(REGISTRY.onStart ||= []).push(() => { import('../ui/reports.js').then((m) => { REP = m; }).catch(() => {}); });
/** For Node tests: hand over the reports module (quote / collect). */
export const setReports = (m) => { REP = m; };
REGISTRY.projectTitle = (model) => projectTitle(model);

// ---------------------------------------------------------------- numbering & data
/** Next number for a prefix this year (yearly maximum + 1); `commit` stores it. */
export function nextNumber(prefix, digits, commit = false) {
  const y = new Date().getFullYear(), seq = store.get('profin-seq', {});
  const n = (seq[prefix]?.[y] || 0) + 1;
  if (commit) { seq[prefix] = { ...seq[prefix], [y]: n }; store.set('profin-seq', seq); }
  return `${prefix}-${y}-${String(n).padStart(digits, '0')}`;
}
export function noteNumber(code) {
  const m = /^([A-Z]+)-(\d{4})-(\d+)$/.exec(code || '');
  if (!m) return;
  const seq = store.get('profin-seq', {}), y = Number(m[2]), n = Number(m[3]);
  if ((seq[m[1]]?.[y] || 0) < n) { seq[m[1]] = { ...seq[m[1]], [y]: n }; store.set('profin-seq', seq); }
}
export const COMPANY_DEFAULT = { name: 'My company', address: '', phone: '', email: '', currency: '€', logo: '', terms: 'Prices include delivery. Production starts after the advance payment.' };
const company = () => ({ ...COMPANY_DEFAULT, ...store.get('profin-company', {}) });
export const STATUSES = ['In progress', 'Quoting', 'Approved', 'Production', 'Installation', 'Finished', 'Archived'];
export const OFFER_STATUSES = ['Draft', 'Sent', 'Accepted', 'Rejected'];
const PRICE_DEFAULT = { decor: 0, cutout: 0, joint: 0, transport: 0, install: 0 };

export function projectOf(model) {
  const p = model.room.project || {};
  const date = p.offer?.date || today();
  return {
    code: '', name: '', location: '', status: 'In progress', notes: '', ...p,
    client: { name: '', company: '', phone: '', email: '', address: '', ...p.client },
    offer: { number: '', date, validUntil: addDays(date, 15), status: 'Draft', discount: 0, vat: null, advance: 0, markup: 0, notes: '', lang: 'en', theme: 'navy', extras: [], ...p.offer, prices: { ...PRICE_DEFAULT, ...p.offer?.prices } },
    versions: p.versions || [], payments: p.payments || [],
  };
}
/** One-line title for drawings and prints. */
export function projectTitle(model) {
  const p = projectOf(model);
  return [p.code, p.name || (p.client.name ? `${p.client.name} kitchen` : ''), p.client.name && p.name ? p.client.name : ''].filter(Boolean).join(' · ') || 'Kitchen project';
}

// ---------------------------------------------------------------- offer lines
/**
 * Offer lines derived from the model + extra lines, priced as the original offer tool did.
 * Furniture lines: the Quote rates are the cost; the price adds the offer's markup on cost.
 * Extra lines carry an optional own cost. Internal: cost, profit, markupPct (profit ÷ cost) and
 * marginPct (profit ÷ net after discount) — never printed.
 */
export function offerLines(model, rates = {}, lang) {
  const P = projectOf(model), O = P.offer, lab = labels(lang || O.lang), lines = [], mk = 1 + clamp(O.markup, 0, 1000) / 100;
  // furniture lines: the Quote rates are the cost, the price adds the markup; other model lines are priced directly
  const add = (name, qty, unit, price, cost = null) => { if (qty > 0 && price > 0) lines.push({ name, qty: round2(qty), unit, price: round2(cost != null ? cost * mk : price), cost: cost != null ? round2(cost) : null, discount: 0, auto: true }); };
  if (REP) {
    const Q = REP.quote(model, rates), { units } = REP.collect(model);
    add(lab.furniture(units), 1, 'set', Q.materials, Q.materials);
    add(lab.labour, 1, 'set', Q.labour, Q.labour);
  }
  if (model.room.floorPattern?.on) {
    const st = floorStats(model.room);
    if (st) {
      add(lab.floor(materialName(model.room.floorMat), `${st.P.spec.L}×${st.P.spec.W}`, Math.round(st.waste)), st.fp.priceUnit === 'box' ? st.boxes : st.fp.priceUnit === 'piece' ? Math.ceil(st.purchased / st.unit) : st.purchased, st.fp.priceUnit === 'box' ? 'box' : st.fp.priceUnit === 'piece' ? 'pcs' : 'm²', st.fp.price);
      add(lab.laying, st.net, 'm²', st.fp.labour);
    }
  }
  if (model.room.skirting?.on) { const ss = skirtingStats(model.room); add(lab.skirting(`${ss.sk.h}×${ss.sk.t}`), ss.total / 1000, 'm', ss.sk.price); }
  for (const inst of model.instances.values()) {
    const d = model.definitions.get(inst.defId);
    if (d?.kind !== 'walldecor') continue;
    const m = buildDecor(d.spec).metrics;
    add(`${d.label}: ${Math.round(d.spec.w)}×${Math.round(d.spec.h)} mm, ${materialName(d.spec.mat)}`, m.net * (1 + Number(d.spec.waste ?? 10) / 100), 'm²', O.prices.decor);
  }
  let cuts = 0, joints = 0;
  for (const inst of model.instances.values()) {
    const d = model.definitions.get(inst.defId);
    if (d?.kind !== 'worktop') continue;
    cuts += (d.spec.cutouts || []).length + (d.spec.notches || []).length;
    joints += Object.values(d.spec.joints || {}).filter((j) => j.role === 'host').length;
  }
  add(lab.cutouts, cuts, 'pcs', O.prices.cutout);
  add(lab.joints, joints, 'pcs', O.prices.joint);
  add(lab.transport, 1, 'set', O.prices.transport);
  add(lab.install, 1, 'set', O.prices.install);
  for (const x of O.extras || []) lines.push({ name: x.name, qty: num(x.qty), unit: x.unit || 'pcs', price: num(x.price), cost: x.cost === '' || x.cost == null ? null : num(x.cost), discount: clamp(x.discount, 0, 100), auto: false });
  for (const l of lines) l.total = round2(l.qty * l.price * (1 - l.discount / 100));
  const subtotal = round2(lines.reduce((a, l) => a + l.total, 0));
  const gd = clamp(O.discount, 0, 100), discountAmt = round2((subtotal * gd) / 100), discounted = round2(subtotal - discountAmt);
  const vatPct = clamp(O.vat ?? rates.vat ?? 0, 0, 100), vat = round2((discounted * vatPct) / 100), total = round2(discounted + vat);
  const known = lines.filter((l) => l.cost != null), cost = round2(known.reduce((a, l) => a + l.qty * l.cost, 0)), profit = round2(discounted - cost);
  const lg = ledger(O, total, P.payments, lab);
  return {
    P, lines, subtotal, gd, discountAmt, discounted, vatPct, vat, total, advance: lg.paid, balance: lg.balance, ledger: lg,
    cost, profit, costLines: known.length, markupPct: cost ? round2((profit / cost) * 100) : 0, marginPct: discounted ? round2((profit / discounted) * 100) : 0,
  };
}

/** The customer table (no cost columns, ever). */
function offerTable(R, cur, lab = labels('en')) {
  const u = (x) => lab.units[x] || x;
  return `<table class="grid"><thead><tr><th>#</th><th>${lab.Description}</th><th class="num">${lab.Qty}</th><th>${lab.Unit}</th><th class="num">${lab.Price}</th><th class="num">${lab.Disc}</th><th class="num">${lab.Total}</th></tr></thead><tbody>
    ${R.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}</td><td class="num">${l.qty}</td><td>${esc(u(l.unit))}</td><td class="num">${money(l.price, cur)}</td><td class="num">${l.discount || ''}</td><td class="num">${money(l.total, cur)}</td></tr>`).join('') || '<tr><td colspan="7">No priced lines yet — set prices in the Quote tab, Floor Studio, or add extra lines.</td></tr>'}
    <tr class="total"><td colspan="6">${lab.Subtotal}</td><td class="num">${money(R.subtotal, cur)}</td></tr>
    <tr><td colspan="6">${lab.Global} ${R.gd} %</td><td class="num">− ${money(R.discountAmt, cur)}</td></tr>
    <tr><td colspan="6">${lab.Net}</td><td class="num">${money(R.discounted, cur)}</td></tr>
    <tr><td colspan="6">${lab.VAT} ${R.vatPct} %</td><td class="num">${money(R.vat, cur)}</td></tr>
    <tr class="total"><td colspan="6">${lab.Total}</td><td class="num">${money(R.total, cur)}</td></tr>
    <tr><td colspan="6">${lab.Advance}</td><td class="num">${money(R.advance, cur)}</td></tr>
    <tr class="total"><td colspan="6">${lab.Balance}</td><td class="num">${money(R.balance, cur)}</td></tr></tbody></table>`;
}
function ledgerTable(lg, cur, lab) {
  return `<table class="grid"><thead><tr><th>${lab.Date}</th><th>${lab.Description}</th><th>No.</th><th class="num">${lab.Debit}</th><th class="num">${lab.Credit}</th><th class="num">${lab.Running}</th></tr></thead><tbody>
    ${lg.rows.map((r) => `<tr><td>${esc(r.date)}</td><td>${esc(r.text)}</td><td>${esc(r.no)}</td><td class="num">${r.debit ? money(r.debit, cur) : ''}</td><td class="num">${r.credit ? money(r.credit, cur) : ''}</td><td class="num">${money(r.balance, cur)}</td></tr>`).join('')}</tbody></table>`;
}
/** Internal costing (app only). OF-04: markup is on cost, margin is profit ÷ net — two different figures. */
function internalHTML(R, cur) {
  return `<details class="sec" open><summary>Internal — costs and margin (never printed)</summary>
    <table class="grid"><thead><tr><th>#</th><th>Description</th><th class="num">Qty</th><th class="num">Cost / unit</th><th class="num">Cost</th><th class="num">Price / unit</th><th class="num">Markup on cost</th></tr></thead><tbody>
    ${R.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.name)}</td><td class="num">${l.qty}</td><td class="num">${l.cost == null ? '—' : money(l.cost, cur)}</td><td class="num">${l.cost == null ? '—' : money(l.qty * l.cost, cur)}</td><td class="num">${money(l.price, cur)}</td><td class="num">${l.cost ? pct(((l.price * (1 - l.discount / 100)) / l.cost - 1) * 100) : '—'}</td></tr>`).join('')}</tbody></table>
    <div class="stats" style="margin-top:6px"><div class="stat"><b>${money(R.cost, cur)}</b><span>Cost (${R.costLines} of ${R.lines.length} lines known)</span></div><div class="stat"><b>${money(R.discounted, cur)}</b><span>Net after discount</span></div>
      <div class="stat"><b>${money(R.profit, cur)}</b><span>Profit</span></div><div class="stat"><b>${pct(R.markupPct)}</b><span>Markup on cost (profit ÷ cost)</span></div><div class="stat"><b>${pct(R.marginPct)}</b><span>Gross margin (profit ÷ net)</span></div></div></details>`;
}
function versionsHTML(P, R, cur) {
  const vs = [...P.versions].reverse();
  return `<h4>Offer versions (${P.versions.length}/30)</h4><table class="grid"><thead><tr><th>Version</th><th>Number</th><th>Offer date</th><th>Issued</th><th>Status</th><th>Note</th><th class="num">Total</th><th></th></tr></thead><tbody>
    ${vs.map((v) => `<tr><td>v${v.v}</td><td>${esc(v.number)}</td><td>${esc(v.date)}</td><td>${esc(String(v.at).slice(0, 16).replace('T', ' '))}</td><td>${esc(v.status)}</td><td>${esc(v.note)}</td><td class="num">${money(v.totals.total, cur)}${v.totals.total !== R.total ? ` <span class="hint">(now ${money(R.total, cur)})</span>` : ''}</td>
      <td style="white-space:nowrap"><button class="btn" data-ofv="print" data-v="${v.v}">Print</button><button class="btn" data-ofv="compare" data-v="${v.v}">Compare</button><button class="btn" data-ofv="restore" data-v="${v.v}">Restore</button></td></tr>`).join('') || '<tr><td colspan="8">No versions yet — “Issue version” keeps a copy of the offer as it is now.</td></tr>'}</tbody></table>`;
}

register.reportTab({
  id: 'offer',
  label: 'Offer',
  html(model, ctx) {
    const R = offerLines(model, ctx.rates), P = R.P, C = company(), cur = ctx.rates.currency || C.currency;
    return `<div class="stats"><div class="stat"><b>${esc(P.offer.number || '—')}</b><span>Offer · ${esc(P.offer.date)} · valid until ${esc(P.offer.validUntil)}</span></div>
      <div class="stat"><b>${esc(P.client.name || '—')}</b><span>Client${P.client.phone ? ` · ${esc(P.client.phone)}` : ''}</span></div>
      <div class="stat"><b>${esc(P.code || '—')}</b><span>${esc(P.name || 'Project')} · ${esc(P.status)}</span></div>
      <div class="stat"><b>${money(R.total, cur)}</b><span>Total incl. VAT · balance ${money(R.balance, cur)}</span></div></div>
      ${offerTable(R, cur)}
      <div class="btn-row"><button class="btn primary" data-cmd-reg="quick-offer">Quick offer</button><button class="btn" data-cmd-reg="project-info">Project, client & offer…</button><button class="btn" data-cmd-reg="offer-version">Issue version</button><button class="btn" data-cmd-reg="offer-import">Import lines…</button><button class="btn" data-cmd-reg="offer-print">Print offer / PDF</button><button class="btn" data-cmd-reg="offer-register">Offer register…</button></div>
      ${R.ledger.rows.length > 1 ? `<h4>Account statement</h4>${ledgerTable(R.ledger, cur, labels('en'))}` : ''}
      ${internalHTML(R, cur)}
      ${versionsHTML(P, R, cur)}
      <p class="hint">Furniture prices come from the Quote tab rates (treated as cost; the offer adds its markup); floor and skirting prices from Floor Studio; decor, cut-out, joint, transport and installation prices, payments and extra lines in “Project, client & offer”.</p>`;
  },
});

// ---------------------------------------------------------------- versions
function saveProject(app, label, P) { app.model.op(label, () => app.model.updateRoom((r) => { r.project = clone(P); })); }
function issueVersion(app, note = '') {
  const M = app.model, R = offerLines(M, app.rates || {}), P = R.P;
  if (!P.offer.number) { P.offer.number = nextNumber('OF', 4); noteNumber(P.offer.number); }
  if (!P.code) { P.code = nextNumber('PRJ', 5); noteNumber(P.code); }
  const snap = snapshot(offerLines({ ...M, room: { ...M.room, project: P } }, app.rates || {}), { note });
  P.versions = addVersion(P.versions, snap);
  if (!P.pricebook && app.book) P.pricebook = clone(app.book); // price lock: later price-book changes leave this offer alone (js/core/pricing.js)
  saveProject(app, 'Issue offer version', P);
  recordOffer(app, P, P.versions.at(-1)).catch(() => {});
  return P.versions.at(-1);
}
function versionAction(app, act, v) {
  const M = app.model, P = projectOf(M), snap = P.versions.find((x) => x.v === v), cur = app.rates?.currency || company().currency;
  if (!snap) return;
  if (act === 'print') return printOffer(app, fromSnapshot(snap));
  if (act === 'compare') {
    const now = offerLines(M, app.rates || {}), C = compare(snap, now);
    app.modal(`Compare v${snap.v} with the current offer`, `<table class="grid"><thead><tr><th>Description</th><th class="num">v${snap.v}</th><th class="num">Now</th><th class="num">Difference</th></tr></thead><tbody>
      ${C.rows.map((r) => `<tr style="${r.state === 'same' ? 'color:var(--muted)' : ''}"><td>${esc(r.name)}${r.state === 'added' ? ' <b>(new)</b>' : r.state === 'removed' ? ' <b>(removed)</b>' : ''}</td><td class="num">${r.a ? `${r.a.qty} × ${money(r.a.price, cur)} = ${money(r.a.total, cur)}` : '—'}</td><td class="num">${r.b ? `${r.b.qty} × ${money(r.b.price, cur)} = ${money(r.b.total, cur)}` : '—'}</td><td class="num">${r.diff ? money(r.diff, cur) : ''}</td></tr>`).join('')}
      ${C.totals.map((t) => `<tr class="total"><td>${{ subtotal: 'Subtotal', discountAmt: 'Global discount', discounted: 'Net after discount', vat: 'VAT', total: 'Total' }[t.key]}</td><td class="num">${money(t.a, cur)}</td><td class="num">${money(t.b, cur)}</td><td class="num">${t.diff ? money(t.diff, cur) : ''}</td></tr>`).join('')}</tbody></table>`, { narrow: true, actions: '<button class="btn" data-ofv-back>Back to the offer</button>' });
    document.querySelector('[data-ofv-back]').onclick = () => app.openReports('offer');
    return;
  }
  if (act === 'restore') {
    if (!confirm(`Restore the terms and extra lines of v${snap.v}? The current offer is kept as a new version first.`)) return;
    const R = offerLines(M, app.rates || {});
    const versions = addVersion(P.versions, snapshot(R, { note: `Before restoring v${snap.v}` }));
    const NP = restoreOffer(P, snap);
    NP.versions = versions;
    saveProject(app, `Restore offer v${snap.v}`, NP);
    app.toast(`Offer terms of v${snap.v} restored — the previous state is v${versions.at(-1).v}.`);
    app.openReports?.('offer');
  }
}
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-ofv]');
    if (b && b.closest('#modal-body') && globalThis.app) versionAction(globalThis.app, b.dataset.ofv, Number(b.dataset.v));
  });
}

// ---------------------------------------------------------------- project dialog
function projectDialog(app) {
  const M = app.model, P = projectOf(M), C = company();
  const before = offerLines(M, app.rates || {});
  if (!P.code) P.code = nextNumber('PRJ', 5);
  if (!P.offer.number) P.offer.number = nextNumber('OF', 4);
  if (P.offer.vat == null) P.offer.vat = app.rates?.vat ?? 0;
  const f = (path, label, val, type = 'text', extra = '') => `<label class="f"><span>${label}</span><input type="${type}" data-p="${path}" value="${esc(val ?? '')}" ${extra}/></label>`;
  const s = (path, label, val, list) => `<label class="f"><span>${label}</span><select data-p="${path}">${list.map((v) => (Array.isArray(v) ? v : [v, v])).map(([v, l]) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  const nn = 'step="any"';
  const extras = () => (P.offer.extras || []).map((x, i) => `<div class="fields" style="grid-template-columns:3fr 1fr 1fr 1fr 1fr 1fr auto;align-items:end">${f(`offer.extras.${i}.name`, 'Description', x.name)}${f(`offer.extras.${i}.qty`, 'Qty', x.qty, 'number', nn)}${f(`offer.extras.${i}.unit`, 'Unit', x.unit)}${f(`offer.extras.${i}.price`, 'Price', x.price, 'number', nn)}${f(`offer.extras.${i}.cost`, 'Cost (internal)', x.cost ?? '', 'number', nn)}${f(`offer.extras.${i}.discount`, 'Disc. %', x.discount, 'number', 'min="0" max="100"')}<button class="icon-btn" data-del-extra="${i}" title="Remove">✕</button></div>`).join('');
  const payments = () => P.payments.map((p, i) => `<div class="fields" style="grid-template-columns:1.2fr 1fr 1fr 2fr 1fr auto;align-items:end">${f(`payments.${i}.date`, 'Date', p.date, 'date')}${s(`payments.${i}.kind`, 'Type', p.kind, PAYMENT_KINDS.map((k) => [k, { advance: 'Advance', payment: 'Payment', refund: 'Refund' }[k]]))}${f(`payments.${i}.amount`, 'Amount', p.amount, 'number', 'min="0" step="any"')}${f(`payments.${i}.note`, 'Note', p.note)}<div class="f"><span>Slip</span><b>${esc(p.no || 'on save')}</b></div><span>${p.no ? `<button class="icon-btn" data-slip="${i}" title="Print the payment slip">🧾</button>` : ''}<button class="icon-btn" data-del-pay="${i}" title="Remove">✕</button></span></div>`).join('');
  const html = () => `<div class="wiz-section">Project</div><div class="fields">
      ${f('code', 'Project number', P.code)}${f('name', 'Project name', P.name)}${f('location', 'Location / address', P.location)}${s('status', 'Status', P.status, STATUSES)}</div>
    <div class="wiz-section">Client</div><div class="fields">
      ${f('client.name', 'Client name', P.client.name)}${f('client.company', 'Company', P.client.company)}${f('client.phone', 'Phone', P.client.phone)}${f('client.email', 'E-mail', P.client.email, 'email')}
      <label class="f span"><span>Address</span><input data-p="client.address" value="${esc(P.client.address)}"/></label></div>
    <div class="wiz-section">Offer</div><div class="fields">
      ${f('offer.number', 'Offer number', P.offer.number)}${s('offer.status', 'Offer status', P.offer.status, OFFER_STATUSES)}${f('offer.date', 'Date', P.offer.date, 'date')}${f('offer.validUntil', 'Valid until', P.offer.validUntil, 'date')}
      ${f('offer.discount', 'Global discount %', P.offer.discount, 'number', 'min="0" max="100" step="any"')}${f('offer.vat', 'VAT %', P.offer.vat, 'number', 'min="0" max="100" step="any"')}
      ${f('offer.advance', 'Advance / deposit', P.offer.advance, 'number', 'min="0" step="any"')}${f('offer.markup', 'Markup on cost % (furniture, internal)', P.offer.markup, 'number', 'min="0" step="any"')}
      ${f('offer.prices.decor', 'Wall decor price per m²', P.offer.prices.decor, 'number', 'min="0" step="any"')}
      ${f('offer.prices.cutout', 'Price per worktop cut-out', P.offer.prices.cutout, 'number', 'min="0" step="any"')}${f('offer.prices.joint', 'Price per worktop joint', P.offer.prices.joint, 'number', 'min="0" step="any"')}
      ${f('offer.prices.transport', 'Transport', P.offer.prices.transport, 'number', 'min="0" step="any"')}${f('offer.prices.install', 'Installation', P.offer.prices.install, 'number', 'min="0" step="any"')}
      ${s('offer.lang', 'Print language', P.offer.lang, Object.entries(PRINT_LANGS))}${s('offer.theme', 'Print theme', P.offer.theme, Object.entries(PRINT_THEMES).map(([k, t]) => [k, t.label]))}
      <label class="f span"><span>Notes / terms on this offer</span><textarea data-p="offer.notes" rows="2" style="width:100%">${esc(P.offer.notes)}</textarea></label></div>
    <div class="wiz-section">Extra lines</div><div id="pj-extras">${extras()}</div><div class="btn-row"><button class="btn" data-add-extra>+ Line</button></div>
    <div class="wiz-section">Payments</div><div id="pj-pay">${payments()}</div><div class="btn-row"><button class="btn" data-add-pay>+ Payment</button></div>
    <div class="wiz-section">Company (this browser)</div><div class="fields">
      ${f('co.name', 'Company name', C.name)}${f('co.phone', 'Phone', C.phone)}${f('co.email', 'E-mail', C.email)}${f('co.currency', 'Currency', C.currency)}
      <label class="f span"><span>Address</span><input data-p="co.address" value="${esc(C.address)}"/></label>
      <label class="f span"><span>Standard terms</span><textarea data-p="co.terms" rows="2" style="width:100%">${esc(C.terms)}</textarea></label>
      <div class="f"><span>Logo</span><button class="btn" data-logo>${C.logo ? 'Change logo…' : 'Choose logo…'}</button></div></div>`;
  const body = app.modal('Project, client & offer', html(), { narrow: true, actions: '<button class="btn primary" data-pj-save>Save</button>' });
  const set = (path, v) => {
    const ks = path.split('.');
    if (ks[0] === 'co') { C[ks[1]] = v; return; }
    let o = P;
    for (const k of ks.slice(0, -1)) o = o[k] ??= {};
    o[ks.at(-1)] = v;
  };
  body.oninput = (e) => { const t = e.target; if (t.dataset.p) set(t.dataset.p, t.type === 'number' ? (t.value === '' && /\.cost$/.test(t.dataset.p) ? '' : num(t.value)) : t.value); if (t.dataset.p === 'offer.date') { P.offer.validUntil = addDays(t.value, 15); body.querySelector('[data-p="offer.validUntil"]').value = P.offer.validUntil; } };
  body.onclick = (e) => {
    if (e.target.closest('[data-add-extra]')) { (P.offer.extras ||= []).push({ name: '', qty: 1, unit: 'pcs', price: 0, discount: 0 }); body.querySelector('#pj-extras').innerHTML = extras(); return; }
    const d = e.target.closest('[data-del-extra]');
    if (d) { P.offer.extras.splice(Number(d.dataset.delExtra), 1); body.querySelector('#pj-extras').innerHTML = extras(); return; }
    if (e.target.closest('[data-add-pay]')) { P.payments.push({ date: today(), kind: P.payments.length ? 'payment' : 'advance', amount: 0, note: '' }); body.querySelector('#pj-pay').innerHTML = payments(); return; }
    const dp = e.target.closest('[data-del-pay]');
    if (dp) { P.payments.splice(Number(dp.dataset.delPay), 1); body.querySelector('#pj-pay').innerHTML = payments(); return; }
    const sl = e.target.closest('[data-slip]');
    if (sl) return printSlip(app, Number(sl.dataset.slip));
    if (e.target.closest('[data-logo]')) {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = () => { const fr = new FileReader(); fr.onload = () => { C.logo = fr.result; app.toast('Logo loaded — Save to keep it.'); }; if (inp.files[0]) fr.readAsDataURL(inp.files[0]); };
      inp.click();
    }
  };
  document.querySelector('[data-pj-save]').onclick = () => {
    P.offer.extras = (P.offer.extras || []).filter((x) => x.name || num(x.price));
    P.payments = P.payments.filter((p) => num(p.amount) > 0).map((p) => (p.no ? p : { ...p, no: nextNumber('FP', 4, true) }));
    noteNumber(P.code); noteNumber(P.offer.number);
    store.set('profin-company', C);
    // an issued offer is archived before it is edited (versions are immutable snapshots)
    const last = P.versions.at(-1);
    if (last && (last.totals.total !== before.total || JSON.stringify(last.P.offer) !== JSON.stringify(snapshot(before).P.offer))) P.versions = addVersion(P.versions, snapshot(before, { note: 'Before edit' }));
    saveProject(app, 'Project info', P);
    app.closeModal();
    app.openReports?.('offer');
  };
}

// ---------------------------------------------------------------- printing
const printCSS = (th) => `@page { size: A4; margin: 12mm; } * { box-sizing: border-box; } body { font: 10.5pt/1.4 system-ui, sans-serif; color: #1d2733; margin: 0; }
    header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid ${th.main}; padding-bottom: 8px; margin-bottom: 12px; }
    h1 { font-size: 20pt; letter-spacing: 2px; margin: 0; color: ${th.main}; } .co b { font-size: 12pt; } .muted { color: #667; font-size: 9pt; }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 12px; } .box { border: 1px solid #c9d2dc; border-radius: 6px; padding: 8px 10px; background: ${th.soft}40; }
    .box h3, h3.sec { margin: 0 0 4px; font-size: 9pt; text-transform: uppercase; color: ${th.main}; letter-spacing: 1px; } h3.sec { margin-top: 14px; }
    table { width: 100%; border-collapse: collapse; } th, td { padding: 5px 6px; border-bottom: 1px solid #dde3ea; text-align: left; vertical-align: top; }
    th { background: ${th.main}; color: #fff; font-weight: 600; font-size: 9pt; } .num { text-align: right; white-space: nowrap; } tr.total td { font-weight: 700; border-top: 1.5px solid ${th.main}; }
    .design { margin: 12px 0; text-align: center; } .design img { max-width: 100%; max-height: 80mm; border: 1px solid #ccd; border-radius: 4px; }
    .sign { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 28px; } .sign div { border-top: 1px solid #333; padding-top: 4px; font-size: 9pt; }
    .amount { font-size: 18pt; font-weight: 700; color: ${th.main}; } img.logo { max-height: 18mm; max-width: 50mm; } @media print { .noprint { display: none; } }`;
function openPrint(app, title, lang, css, body) {
  const w = window.open('', '_blank');
  if (!w) { app.toast('Allow pop-ups to print.'); return null; }
  w.document.write(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${css}</style></head><body>${body}</body></html>`);
  w.document.close();
  setTimeout(() => { try { w.focus(); w.print(); } catch { /* user can print */ } }, 400);
  return w;
}
const coHead = (C) => `<div class="co">${C.logo ? `<img class="logo" src="${C.logo}"><br>` : ''}<b>${esc(C.name)}</b><br><span class="muted">${esc(C.address)}${C.phone ? ` · ${esc(C.phone)}` : ''}${C.email ? ` · ${esc(C.email)}` : ''}</span></div>`;

/** A4 offer. `R0`: a computed offer or a version (fromSnapshot) — default: the current offer. */
function printOffer(app, R0 = null) {
  const M = app.model, R = R0 || offerLines(M, app.rates || {}), P = R.P, C = company(), cur = app.rates?.currency || C.currency;
  const lang = P.offer.lang || 'en', lab = labels(lang), th = PRINT_THEMES[P.offer.theme] || PRINT_THEMES.navy;
  let img = '';
  try { img = app.viewer.screenshot(); } catch { /* no image */ }
  const ver = R.version || '';
  openPrint(app, P.offer.number || lab.OFFER, lang, printCSS(th), `
    <header>${coHead(C)}
      <div style="text-align:right"><h1>${lab.OFFER}</h1><div><b>${esc(P.offer.number)}</b>${ver ? ` · ${lab.Version} ${ver}` : ''}</div><div class="muted">${lab.Date} ${esc(P.offer.date)} · ${lab.valid} ${esc(P.offer.validUntil)}</div></div></header>
    <div class="two"><div class="box"><h3>${lab.Client}</h3><b>${esc(P.client.name || '—')}</b>${P.client.company ? `<br>${esc(P.client.company)}` : ''}${P.client.address ? `<br>${esc(P.client.address)}` : ''}${P.client.phone ? `<br>${esc(P.client.phone)}` : ''}${P.client.email ? `<br>${esc(P.client.email)}` : ''}</div>
      <div class="box"><h3>${lab.Project}</h3><b>${esc(P.name || lab.Kitchen)}</b><br>${esc(P.code)}${P.location ? `<br>${esc(P.location)}` : ''}</div></div>
    ${offerTable(R, cur, lab)}
    ${R.ledger && R.ledger.rows.length > 2 ? `<h3 class="sec">${lab.Ledger}</h3>${ledgerTable(R.ledger, cur, lab)}` : ''}
    ${img && !R0 ? `<div class="design"><img src="${img}"></div>` : ''}
    ${P.offer.notes || C.terms ? `<div class="box" style="margin-top:12px"><h3>${lab.Notes}</h3>${esc(P.offer.notes)}${P.offer.notes && C.terms ? '<br>' : ''}${esc(C.terms)}</div>` : ''}
    <div class="sign"><div>${lab.For} ${esc(C.name)}</div><div>${lab.ClientSign}: ${esc(P.client.name)}</div></div>
    <p class="noprint" style="text-align:center;margin-top:16px"><button onclick="print()">${lab.Print}</button></p>`);
}
/** Payment slip (receipt) for payment `i` of the project. */
function printSlip(app, i) {
  const M = app.model, R = offerLines(M, app.rates || {}), P = R.P, p = P.payments[i], C = company(), cur = app.rates?.currency || C.currency;
  if (!p) return;
  const lang = P.offer.lang || 'en', lab = labels(lang), th = PRINT_THEMES[P.offer.theme] || PRINT_THEMES.navy;
  const upTo = ledger(P.offer, R.total, P.payments.filter((q, k) => (q.date || '') < (p.date || '') || ((q.date || '') === (p.date || '') && k <= i)), lab);
  openPrint(app, p.no || lab.SLIP, lang, printCSS(th).replace('size: A4', 'size: A5 landscape'), `
    <header>${coHead(C)}<div style="text-align:right"><h1>${lab.SLIP}</h1><div><b>${esc(p.no || '')}</b></div><div class="muted">${lab.Date} ${esc(p.date)}</div></div></header>
    <div class="two"><div class="box"><h3>${lab.Received}</h3><b>${esc(P.client.name || '—')}</b>${P.client.address ? `<br>${esc(P.client.address)}` : ''}</div>
      <div class="box"><h3>${lab.Amount}</h3><div class="amount">${money(p.amount, cur)}</div>${lab[p.kind] || lab.payment}${p.note ? ` — ${esc(p.note)}` : ''}</div></div>
    <table><tbody><tr><td>${lab.ForOffer}</td><td>${esc(P.offer.number)} · ${esc(P.name || lab.Kitchen)} ${esc(P.code)}</td></tr>
      <tr><td>${lab.OfferTotal}</td><td class="num">${money(R.total, cur)}</td></tr><tr><td>${lab.Paid}</td><td class="num">${money(upTo.paid, cur)}</td></tr>
      <tr class="total"><td>${lab.Balance}</td><td class="num">${money(upTo.balance, cur)}</td></tr></tbody></table>
    <div class="sign"><div>${lab.Signature} · ${esc(C.name)}</div><div>${lab.Signature} · ${esc(P.client.name)}</div></div>
    <p class="noprint" style="text-align:center;margin-top:16px"><button onclick="print()">${lab.Print}</button></p>`);
}

/** UI-20: one click from the quote — numbers, today's date, VAT, a version, print. */
function quickOffer(app) {
  const M = app.model, P = projectOf(M);
  if (!P.code) { P.code = nextNumber('PRJ', 5); noteNumber(P.code); }
  if (!P.offer.number) { P.offer.number = nextNumber('OF', 4); noteNumber(P.offer.number); }
  if (P.offer.vat == null) P.offer.vat = app.rates?.vat ?? 0;
  P.offer.date = today(); P.offer.validUntil = addDays(P.offer.date, 15);
  if (P.offer.status === 'Draft') P.offer.status = 'Sent';
  saveProject(app, 'Quick offer', P);
  const R = offerLines(M, app.rates || {});
  if (!R.lines.length) return app.toast('Nothing priced yet — set the Quote rates first.');
  const v = issueVersion(app, 'Quick offer');
  app.toast(`Offer ${P.offer.number} · v${v.v} · ${money(R.total, app.rates?.currency || company().currency)}`);
  printOffer(app);
  app.openReports?.('offer');
}

register.command('project-info', projectDialog, { menu: 'tools', label: 'Project, client & offer…', group: 'Project', desc: 'Project number, client, offer terms, discount, VAT, payments' });
register.command('offer-print', (app) => printOffer(app), { menu: 'tools', label: 'Print offer…', group: 'Project', desc: 'A4 offer with design image, totals and signatures (English / Albanian / German)' });
register.command('quick-offer', quickOffer, { menu: 'tools', label: 'Quick offer', group: 'Project', desc: 'Number, date, version and print in one click from the current quote' });
register.command('offer-version', (app) => { const v = issueVersion(app); app.toast(`Offer version v${v.v} kept.`); app.openReports?.('offer'); });

// ---------------------------------------------------------------- wall layout
const STD_WIDTHS = [150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000, 1200];
const WL_DEFAULT = { scan: 1200, gap: 0, minFiller: 30 };
const isStructural = (d) => d?.kind === 'opening';

/** Items in front of a wall, projected on it: { id, name, u0, u1, v0, v1, n0, n1 } (mm). */
export function wallItems(app, w, scan) {
  const M = app.model, V = app.viewer, f = wallFrame(w), out = [];
  for (const inst of M.instances.values()) {
    const d = M.definitions.get(inst.defId);
    if (!d || inst.hidden || isStructural(d)) continue;
    const b = V.instanceBounds(inst.id);
    const cs = [[b.min[0], b.min[1]], [b.max[0], b.min[1]], [b.max[0], b.max[1]], [b.min[0], b.max[1]]].map((p) => projectOnWall(w, p));
    const u0 = Math.min(...cs.map((c) => c.s)), u1 = Math.max(...cs.map((c) => c.s)), n0 = Math.min(...cs.map((c) => c.off)), n1 = Math.max(...cs.map((c) => c.off));
    if (u1 < -2 || u0 > f.L + 2 || n0 > 50 || n1 < -scan) continue;
    if (Math.abs(f.u[0]) > 0.01 && Math.abs(f.u[1]) > 0.01 && (() => { const r = (((inst.rot - f.angle) % 90) + 90) % 90; return Math.min(r, 90 - r) > 1; })()) continue; // only items parallel to a slanted wall
    out.push({ id: inst.id, name: inst.name || d.label || d.name, kind: d.kind, u0, u1, v0: b.min[2], v1: b.max[2], n0, n1, cu0: Math.max(0, u0), cu1: Math.min(f.L, u1), out: u0 < -1 || u1 > f.L + 1 });
  }
  return out.sort((a, b) => a.u0 - b.u0);
}
/** Free gaps along the wall among `items` (merged intervals). */
export function gapsOf(items, L, minFiller) {
  const iv = items.map((i) => [i.cu0, i.cu1]).sort((a, b) => a[0] - b[0]), merged = [];
  for (const [a, b] of iv) { const m = merged.at(-1); if (m && a <= m[1] + 0.5) m[1] = Math.max(m[1], b); else merged.push([a, b]); }
  const gaps = [];
  let cur = 0;
  for (const [a, b] of merged) { if (a - cur > 0.5) gaps.push({ x: cur, w: a - cur }); cur = Math.max(cur, b); }
  if (L - cur > 0.5) gaps.push({ x: cur, w: L - cur });
  for (const g of gaps) g.warn = g.w > 0 && g.w < minFiller;
  const used = merged.reduce((a, [p, q]) => a + q - p, 0);
  return { gaps, used, free: L - used };
}
/** Standard widths that fill a gap: an exact single (±1 mm) or a pair (±10 mm), at most three. */
export function fillerSuggestions(gap) {
  const out = [];
  for (const a of [...STD_WIDTHS].reverse()) {
    if (out.length >= 3) break;
    if (Math.abs(a - gap) <= 1) { out.push([a]); continue; }
    if (a < gap) { const rest = gap - a, b = STD_WIDTHS.reduce((p, q) => (Math.abs(q - rest) < Math.abs(p - rest) ? q : p)); if (Math.abs(a + b - gap) <= 10 && b <= a && !out.some((o) => o.join() === [a, b].join())) out.push([a, b]); }
  }
  return out;
}

function wallLayout(app, wallId) {
  const M = app.model, room = M.room;
  if (!room.walls?.length) return app.toast('Draw walls first.');
  const st = { ...WL_DEFAULT, ...store.get('profin-wall-layout', {}) };
  const selWall = M.selectedRoomItem()?.kind === 'wall' ? M.selectedRoomItem().item : null;
  let w = room.walls.find((x) => x.id === (wallId || app._wlWall)) || selWall || room.walls[0];
  const sel = new Set(M.selected().map((i) => i.id));
  const render = () => {
    const f = wallFrame(w), H = w.h || room.height;
    const all = wallItems(app, w, st.scan), mine = all.filter((i) => sel.has(i.id));
    // band rule: with a selection, only items at the same height count for gaps
    const band = mine.length ? all.filter((i) => mine.some((m) => i.v0 < m.v1 - 1 && i.v1 > m.v0 + 1)) : all;
    const G = gapsOf(band, f.L, st.minFiller);
    const coll = [];
    for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) {
      const p = all[a], q = all[b];
      if (Math.min(p.u1, q.u1) - Math.max(p.u0, q.u0) > 1 && Math.min(p.v1, q.v1) - Math.max(p.v0, q.v0) > 1 && Math.min(p.n1, q.n1) - Math.max(p.n0, q.n0) > 1) coll.push([p, q]);
    }
    let clear = '';
    if (mine.length === 1) {
      const m = mine[0], vOver = all.filter((i) => i !== m && i.v0 < m.v1 - 1 && i.v1 > m.v0 + 1), uOver = all.filter((i) => i !== m && i.u0 < m.u1 - 1 && i.u1 > m.u0 + 1);
      const left = m.u0 - Math.max(0, ...vOver.filter((i) => i.u1 <= m.u0 + 1).map((i) => i.u1)), right = Math.min(f.L, ...vOver.filter((i) => i.u0 >= m.u1 - 1).map((i) => i.u0)) - m.u1;
      const below = m.v0 - Math.max(0, ...uOver.filter((i) => i.v1 <= m.v0 + 1).map((i) => i.v1)), above = Math.min(H, ...uOver.filter((i) => i.v0 >= m.v1 - 1).map((i) => i.v0)) - m.v1;
      clear = `<p class="hint">Clearances of <b>${esc(m.name)}</b>: left ${Math.round(left)} · right ${Math.round(right)} · below ${Math.round(below)} · above ${Math.round(above)} mm.</p>`;
    }
    const sc = Math.min(560 / f.L, 260 / H), X = (u) => (u * sc).toFixed(1), Y = (v) => ((H - v) * sc).toFixed(1);
    let svg = `<rect x="0" y="0" width="${X(f.L)}" height="${(H * sc).toFixed(1)}" fill="#f6f4ef" stroke="#555"/>`;
    for (const o of (room.openings || []).filter((q) => q.wall === w.id)) svg += `<rect x="${X(o.at)}" y="${Y(o.sill + o.h)}" width="${X(o.w)}" height="${(o.h * sc).toFixed(1)}" fill="#d6e8f2" stroke="#789"/>`;
    for (const g of G.gaps) svg += `<rect x="${X(g.x)}" y="${Y(mine.length ? Math.max(...mine.map((m) => m.v1)) : 900)}" width="${X(g.w)}" height="${((mine.length ? Math.max(...mine.map((m) => m.v1)) - Math.min(...mine.map((m) => m.v0)) : 900) * sc).toFixed(1)}" fill="${g.warn ? '#f2c94c' : '#2fa36b'}" fill-opacity="0.18"/><text x="${X(g.x + g.w / 2)}" y="${Y(-60)}" font-size="9" text-anchor="middle" fill="${g.warn ? '#b7791f' : '#0c9163'}">${Math.round(g.w)}</text>`;
    for (const i of all) svg += `<rect x="${X(i.u0)}" y="${Y(i.v1)}" width="${X(i.u1 - i.u0)}" height="${((i.v1 - i.v0) * sc).toFixed(1)}" fill="${sel.has(i.id) ? '#e57e22' : coll.some(([p, q]) => p === i || q === i) ? '#e05252' : '#8fa3b8'}" fill-opacity="0.55" stroke="#334" stroke-width="0.6"><title>${esc(i.name)}</title></rect>`;
    return `<div class="fields">
        <label class="f"><span>Wall</span><select data-wl-wall>${room.walls.map((x) => `<option value="${x.id}" ${x === w ? 'selected' : ''}>Wall ${wallLetter(room, x)} · ${Math.round(wallFrame(x).L)} mm</option>`).join('')}</select></label>
        <label class="f"><span>Scan depth</span><input type="number" data-wl="scan" value="${st.scan}" min="50"/></label>
        <label class="f"><span>Snap gap</span><input type="number" data-wl="gap" value="${st.gap}" min="0"/></label>
        <label class="f"><span>Smallest filler</span><input type="number" data-wl="minFiller" value="${st.minFiller}" min="0"/></label></div>
      <svg viewBox="-6 -6 ${(f.L * sc + 12).toFixed(0)} ${(H * sc + 24).toFixed(0)}" style="width:100%;max-height:320px;background:var(--panel-2);border-radius:8px">${svg}</svg>
      <div class="stats" style="margin-top:8px"><div class="stat"><b>${Math.round(f.L)} mm</b><span>Wall length</span></div><div class="stat"><b>${Math.round(G.used)} mm</b><span>Used${mine.length ? ' (this height)' : ''}</span></div>
        <div class="stat"><b>${Math.round(G.free)} mm</b><span>Free</span></div><div class="stat"><b>${all.length}</b><span>Items on the wall</span></div>
        <div class="stat"><b style="color:${coll.length ? 'var(--danger)' : 'inherit'}">${coll.length}</b><span>Overlaps${all.some((i) => i.out) ? ' · some stick out past the wall' : ''}</span></div></div>
      ${clear}
      <div class="btn-row">${[['left', 'Align left'], ['center', 'Centre'], ['right', 'Align right'], ['floor', 'To the floor'], ['ceiling', 'To the ceiling'], ['after', 'After the last'], ['distribute', 'Distribute evenly']].map(([k, l]) => `<button class="btn" data-wl-move="${k}" ${mine.length ? '' : 'disabled'}>${l}</button>`).join('')}</div>
      <table class="grid"><thead><tr><th>Free gap</th><th class="num">From the start</th><th class="num">Width</th><th>Fill with</th><th></th></tr></thead><tbody>
      ${G.gaps.map((g, k) => `<tr><td>${k + 1}${g.warn ? ' ⚠' : ''}</td><td class="num">${Math.round(g.x)}</td><td class="num">${Math.round(g.w)}</td><td>${fillerSuggestions(Math.round(g.w)).map((s) => s.join(' + ')).join(' · ') || (g.w < 150 ? 'filler panel' : '—')}</td><td>${g.w <= 150 && g.w >= 10 && mine.length ? `<button class="btn" data-wl-fill="${k}">Filler ${Math.round(g.w)}</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5">No free space.</td></tr>'}</tbody></table>
      <label class="check"><input type="checkbox" data-wl-live ${LIVE.on ? 'checked' : ''}/> Live dimensions in the 3D view (this wall, on the side the camera looks from)</label>
      <p class="hint">Select the units to move first (in the 3D view or the outliner). With a selection, gaps are measured at its height only (base units and wall units separately).</p>`;
  };
  const body = app.modal('Wall layout', render(), { narrow: true });
  const redraw = () => { body.innerHTML = render(); };
  body.onchange = (e) => {
    const t = e.target;
    if (t.dataset.wlLive !== undefined) return setLive(app, t.checked, w.id);
    if (t.dataset.wlWall !== undefined) { w = room.walls.find((x) => x.id === t.value); app._wlWall = w.id; if (LIVE.on) setLive(app, true, w.id); return redraw(); }
    if (t.dataset.wl) { st[t.dataset.wl] = Number(t.value) || 0; store.set('profin-wall-layout', st); return redraw(); }
  };
  body.onclick = (e) => {
    const b = e.target.closest('[data-wl-move]'), fl = e.target.closest('[data-wl-fill]');
    if (!b && !fl) return;
    const f = wallFrame(w), H = w.h || room.height, all = wallItems(app, w, st.scan), mine = all.filter((i) => sel.has(i.id)), others = all.filter((i) => !sel.has(i.id));
    if (!mine.length) return;
    if (fl) {
      const band = all.filter((i) => mine.some((m) => i.v0 < m.v1 - 1 && i.v1 > m.v0 + 1));
      const g = gapsOf(band, f.L, st.minFiller).gaps[Number(fl.dataset.wlFill)];
      if (!g) return;
      const v0 = Math.min(...mine.map((m) => m.v0)), v1 = Math.max(...mine.map((m) => m.v1)), front = Math.min(...mine.map((m) => m.n0));
      const pos = [w.a[0] + f.u[0] * g.x + f.n[0] * front, w.a[1] + f.u[1] * g.x + f.n[1] * front, v0].map((v) => Math.round(v * 10) / 10);
      const id = M.op('Filler', () => { const def = M.addDefinition({ kind: 'panel', code: 'FILLER', name: M.uniqueName('Filler'), label: 'Filler', spec: { w: Math.round(g.w), d: 18, h: Math.round(v1 - v0), mat: 'F-WHITE', edge: '1 mm', label: 'Filler' } }); return M.addInstance(def.id, pos, ((f.angle % 360) + 360) % 360).id; });
      app.toast(`Filler ${Math.round(g.w)} mm added.`);
      M.select([id, ...sel]);
      return redraw();
    }
    const k = b.dataset.wlMove, gap = st.gap, du = new Map(), dv = new Map();
    const u0 = Math.min(...mine.map((m) => m.u0)), u1 = Math.max(...mine.map((m) => m.u1)), v0 = Math.min(...mine.map((m) => m.v0)), v1 = Math.max(...mine.map((m) => m.v1));
    if (k === 'left') mine.forEach((m) => du.set(m.id, gap - u0));
    if (k === 'right') mine.forEach((m) => du.set(m.id, f.L - gap - u1));
    if (k === 'center') mine.forEach((m) => du.set(m.id, f.L / 2 - (u0 + u1) / 2));
    if (k === 'floor') mine.forEach((m) => dv.set(m.id, -v0));
    if (k === 'ceiling') mine.forEach((m) => dv.set(m.id, H - v1));
    if (k === 'after') { const band = others.filter((i) => i.v0 < v1 - 1 && i.v1 > v0 + 1); const target = band.length ? Math.min(Math.max(...band.map((i) => i.u1)) + gap, f.L) : gap; mine.forEach((m) => du.set(m.id, target - u0)); }
    if (k === 'distribute') {
      if (mine.length < 2) return app.toast('Select two or more items to distribute.');
      const sorted = [...mine].sort((a, b2) => a.u0 - b2.u0), sum = sorted.reduce((a, m) => a + m.u1 - m.u0, 0), g = (f.L - sum) / (sorted.length - 1);
      if (g < 0) return app.toast('The selected items are wider than the wall.');
      let x = 0;
      for (const m of sorted) { du.set(m.id, x - m.u0); x += m.u1 - m.u0 + g; }
    }
    M.op('Wall layout', () => {
      for (const m of mine) {
        const a = du.get(m.id) || 0, z = dv.get(m.id) || 0;
        if (Math.abs(a) < 1e-6 && Math.abs(z) < 1e-6) continue;
        M.updateInstance(m.id, (i) => { i.pos = [Math.round((i.pos[0] + f.u[0] * a) * 10) / 10, Math.round((i.pos[1] + f.u[1] * a) * 10) / 10, Math.round((i.pos[2] + z) * 10) / 10]; });
      }
    });
    redraw();
  };
}
register.command('wall-layout', (app) => wallLayout(app), { menu: 'tools', label: 'Wall layout…', group: 'Room', desc: 'Free space, gaps, overlaps, align and distribute along a wall, filler suggestions' });

// ---------------------------------------------------------------- live wall dimensions in the 3D view
// A dimension chain along one wall drawn over the viewport: items (blue), free gaps (green, amber
// below the smallest filler), overlaps (red) and the wall length — on the face the camera looks at.
// It follows the camera every frame and recomputes only when the model or the selection changes.
const LIVE = { on: false, wall: null, svg: null, raf: 0, data: null, dirty: true, off: null };
const LIVE_COL = { item: '#2f6fdf', gap: '#0c9163', warn: '#b7791f', over: '#e05252', wall: '#33414f' };
export function liveData(app) {
  const M = app.model, w = M.room.walls.find((x) => x.id === LIVE.wall) || M.room.walls[0];
  if (!w) return null;
  const st = { ...WL_DEFAULT, ...store.get('profin-wall-layout', {}) }, f = wallFrame(w), H = w.h || M.room.height;
  const all = wallItems(app, w, st.scan), sel = new Set(M.selected().map((i) => i.id)), mine = all.filter((i) => sel.has(i.id));
  const band = mine.length ? all.filter((i) => mine.some((m) => i.v0 < m.v1 - 1 && i.v1 > m.v0 + 1)) : all;
  const G = gapsOf(band, f.L, st.minFiller);
  const segs = [...G.gaps.map((g) => ({ a: g.x, b: g.x + g.w, kind: g.warn ? 'warn' : 'gap' })), ...band.map((i) => ({ a: i.cu0, b: i.cu1, kind: 'item' }))].sort((p, q) => p.a - q.a);
  const over = [];
  for (let a = 0; a < band.length; a++) for (let b = a + 1; b < band.length; b++) { const p = band[a], q = band[b], u0 = Math.max(p.u0, q.u0), u1 = Math.min(p.u1, q.u1); if (u1 - u0 > 1 && Math.min(p.v1, q.v1) - Math.max(p.v0, q.v0) > 1 && Math.min(p.n1, q.n1) - Math.max(p.n0, q.n0) > 1) over.push({ a: u0, b: u1, kind: 'over' }); }
  return { w, f, H, segs, over, z: band.length ? Math.min(H - 60, Math.max(...band.map((i) => i.v1)) + 70) : Math.min(900, H - 60), depth: all.length ? Math.max(0, -Math.min(...all.map((i) => i.n0))) : 0 };
}
function liveDraw(app) {
  if (!LIVE.on) return;
  const V = app.viewer;
  if (LIVE.dirty) { try { LIVE.data = liveData(app); } catch { LIVE.data = null; } LIVE.dirty = false; }
  const D = LIVE.data;
  let h = '';
  if (D && !V.renderHook && V.camera) {
    const { w, f } = D, cam = V.root.worldToLocal(V.camera.position.clone());
    const outside = (cam.x - w.a[0]) * f.n[0] + (cam.y - w.a[1]) * f.n[1] > 0, off = outside ? (w.t || 100) + 30 : -(D.depth + 40);
    const v = V.camera.position.clone(), P = (s, z) => V.project(v.set(w.a[0] + f.u[0] * s + f.n[0] * off, w.a[1] + f.u[1] * s + f.n[1] * off, z));
    const dim = (a, b, z, col, txt) => {
      const p = P(a, z), q = P(b, z);
      if (!p || !q || Math.hypot(q[0] - p[0], q[1] - p[1]) < 4) return;
      const t0 = P(a, z - 45), t1 = P(a, z + 45), t2 = P(b, z - 45), t3 = P(b, z + 45);
      h += `<line x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}" stroke="${col}" stroke-width="1.6"/>`;
      if (t0 && t1) h += `<line x1="${t0[0]}" y1="${t0[1]}" x2="${t1[0]}" y2="${t1[1]}" stroke="${col}" stroke-width="1.4"/>`;
      if (t2 && t3) h += `<line x1="${t2[0]}" y1="${t2[1]}" x2="${t3[0]}" y2="${t3[1]}" stroke="${col}" stroke-width="1.4"/>`;
      h += `<text x="${(p[0] + q[0]) / 2}" y="${(p[1] + q[1]) / 2 - 6}" font-size="11.5" font-weight="600" text-anchor="middle" fill="${col}" stroke="#fff" stroke-width="3" paint-order="stroke">${txt}</text>`;
    };
    for (const s of D.segs) dim(s.a, s.b, D.z, LIVE_COL[s.kind], Math.round(s.b - s.a));
    for (const s of D.over) dim(s.a, s.b, D.z + 110, LIVE_COL.over, `overlap ${Math.round(s.b - s.a)}`);
    dim(0, D.f.L, D.H - 40, LIVE_COL.wall, `Wall ${wallLetter(app.model.room, w)} · ${Math.round(D.f.L)}`);
  }
  LIVE.svg.innerHTML = h;
  LIVE.raf = requestAnimationFrame(() => liveDraw(app));
}
/** Switch the live dimensions on (for a wall) or off. */
export function setLive(app, on, wallId) {
  const V = app.viewer;
  if (wallId) LIVE.wall = wallId;
  if (!on || !V?.container) {
    LIVE.on = false; cancelAnimationFrame(LIVE.raf); LIVE.svg?.remove(); LIVE.svg = null; LIVE.off?.(); LIVE.off = null;
    return;
  }
  LIVE.dirty = true;
  if (LIVE.on) return;
  LIVE.on = true;
  LIVE.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  LIVE.svg.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4');
  V.container.appendChild(LIVE.svg);
  LIVE.off = app.model.on(() => { LIVE.dirty = true; });
  liveDraw(app);
}
register.command('wall-live-dims', (app) => {
  if (!app.model.room.walls?.length) return app.toast('Draw walls first.');
  const selWall = app.model.selectedRoomItem()?.kind === 'wall' ? app.model.selectedRoomItem().item.id : null;
  setLive(app, !LIVE.on || (selWall && selWall !== LIVE.wall), selWall || app._wlWall || LIVE.wall);
  app.toast(LIVE.on ? 'Live wall dimensions on — select a wall (or Tools › Wall layout) to change the wall.' : 'Live wall dimensions off.');
}, { menu: 'tools', label: 'Live wall dimensions', group: 'Room', desc: 'Gaps, items and overlaps along a wall, drawn live in the 3D view' });

// ---------------------------------------------------------------- launcher
const BUILT_IN = [
  ['Kitchen', 'wizard', 'New kitchen wizard', 'A complete kitchen from a few choices'], ['Kitchen', 'worktop', 'Worktop over selection', 'Straight worktop over the selected base units (W)'],
  ['Room', 'new-room', 'New rectangular room', 'Walls, floor and ceiling'], ['Design', 'add-scene', 'Save view as scene', 'Keep the camera for renders and drawings'],
  ['Design', 'render', 'Photoreal render', 'Path-traced image of the current view'], ['Production', 'reports', 'Reports, cut list & quote', 'Cut list, hardware, sheets, quote and module reports'],
  ['Production', 'drawings', 'Drawings: plan & elevations', 'Dimensioned A4 sheets for printing or PDF'], ['Project', 'save', 'Save project', 'Download the project file'],
];
// Module families in the classic launcher order (cabinets, floor, decor, worktops, arranging, sinks,
// walls & openings, wall layout, project & offer, more furniture), then the rest.
export const MODULE_ORDER = [
  ['Cabinets', ['core-kitchen', 'cabinet-tools', 'catalog-series', 'front-styles', 'door-tools', 'drawer-editor', 'column-editor', 'quick-edit', 'corners', 'radius', 'arc-detect', 'structure-editor', 'library-tools', 'material-manager', 'exploded', 'shop-drawings']],
  ['Floor Studio', ['floors', 'floor-presets']], ['Wall decor', ['decor']], ['Worktops', ['worktop-pro', 'core-worktop']], ['Arrange & align', ['arrange']], ['Sinks', ['sinks']],
  ['Walls & openings', ['core-room', 'room-templates', 'openings']], ['Wall layout', ['wall-layout']], ['Project & offer', ['project', 'offer-tools', 'offer-register', 'offer-import', 'legacy-import', 'core-project']],
  ['More furniture & production', ['wardrobe', 'wardrobe-masters', 'stairs', 'nesting', 'nest-manual', 'production', 'core-production']],
];
const familyOf = (a) => (a.cmd === 'wall-layout' || a.cmd === 'wall-live-dims' ? 'Wall layout' : MODULE_ORDER.find(([, mods]) => mods.includes(a.module))?.[0] || 'Tools & settings');
const BUILT_IN_MODULE = { wizard: 'core-kitchen', worktop: 'core-worktop', 'new-room': 'core-room', 'add-scene': 'core-kitchen', render: 'core-kitchen', reports: 'core-production', drawings: 'core-production', save: 'core-project' };
const MODULE_TITLES = { floors: 'Floor Studio', 'floor-presets': 'Floor presets', decor: 'Wall decor', 'worktop-pro': 'Worktop PRO', arrange: 'Arrange & align', sinks: 'Sink library', 'room-templates': 'Room templates', openings: 'Openings', project: 'Project & offer', suite: 'Activity bar & icons', nesting: 'Sheet layout', 'library-tools': 'Library tools', 'structure-editor': 'Smart resize' };
function launcher(app) {
  const acts = [...BUILT_IN.map(([group, cmd, label, desc]) => ({ group, cmd, label, desc, module: BUILT_IN_MODULE[cmd] })), ...REGISTRY.menu.map((m) => ({ group: m.group || 'Tools', cmd: m.cmd, label: m.label.replace(/…$/, ''), desc: m.desc || '', module: m.module }))];
  const view = store.get('profin-launcher-view', 'module');
  const key = (a) => (view === 'module' ? familyOf(a) : a.group);
  const order = view === 'module' ? [...MODULE_ORDER.map(([t]) => t), 'Tools & settings'] : ['Kitchen', 'Room', 'Design', 'Production', 'Project', 'Tools'];
  const groups = [...new Set([...order, ...acts.map(key)])].filter((g) => acts.some((a) => key(a) === g));
  const status = REGISTRY.moduleStatus || [], failed = REGISTRY.failedModules || [];
  let q = '', grp = '', showStatus = !!failed.length;
  const statusHTML = () => `<table class="grid" style="font-size:11.5px"><thead><tr><th>Module</th><th>Status</th><th class="num">Tools</th></tr></thead><tbody>${status.map((s) => `<tr><td>${esc(MODULE_TITLES[s.name] || s.name)}</td><td>${s.ok ? '<span style="color:var(--ok, #0c9163)">✓ loaded</span>' : `<b style="color:var(--danger)">✗ not loaded</b> <span class="hint">${esc(s.error || '')}</span>`}</td><td class="num">${acts.filter((a) => a.module === s.name).length || ''}</td></tr>`).join('') || '<tr><td colspan="3">No module information.</td></tr>'}</tbody></table>`;
  const render = () => {
    const list = acts.filter((a) => (!grp || key(a) === grp) && (!q || `${a.label} ${a.desc} ${key(a)}`.toLowerCase().includes(q)));
    return `<div class="fields one"><label class="f"><span>Search</span><input data-l-q value="${esc(q)}" placeholder="Type to find a tool…"/></label></div>
      <div class="chips"><button class="chip ${grp ? '' : 'on'}" data-l-g="">All (${acts.length})</button>${groups.map((g) => `<button class="chip ${g === grp ? 'on' : ''}" data-l-g="${esc(g)}">${esc(g)} (${acts.filter((a) => key(a) === g).length})</button>`).join('')}</div>
      <div class="btn-row" style="padding:0;margin:4px 0"><button class="btn ${view === 'module' ? 'on' : ''}" data-l-view="module">By module</button><button class="btn ${view === 'area' ? 'on' : ''}" data-l-view="area">By area</button>
        <button class="btn" data-l-status style="margin-left:auto">${failed.length ? `⚠ ${failed.length} module${failed.length > 1 ? 's' : ''} not loaded` : `✓ ${status.length} modules loaded`}</button></div>
      ${showStatus ? statusHTML() : ''}
      ${groups.filter((g) => list.some((a) => key(a) === g)).map((g) => `<div class="wiz-section">${esc(g)}</div><div class="cards" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px">${list.filter((a) => key(a) === g).map((a) => `<button class="card" data-l-run="${esc(a.cmd)}" style="text-align:left;padding:10px"><b>${esc(a.label)}</b><br><span class="hint">${esc(a.desc)}</span></button>`).join('')}</div>`).join('') || '<p class="empty">Nothing found.</p>'}
      ${failed.length ? `<p class="hint" style="color:var(--danger)">Not loaded: ${failed.map((f) => esc(MODULE_TITLES[f] || f)).join(', ')} — their tools are missing; everything else works.</p>` : ''}
      <p class="hint">${list.length} tools</p>`;
  };
  const body = app.modal('All tools', render(), { narrow: true });
  body.oninput = (e) => { if (e.target.dataset.lQ !== undefined) { q = e.target.value.trim().toLowerCase(); body.innerHTML = render(); const i = body.querySelector('[data-l-q]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); } };
  body.onclick = (e) => {
    const vw = e.target.closest('[data-l-view]');
    if (vw) { store.set('profin-launcher-view', vw.dataset.lView); return launcher(app); }
    if (e.target.closest('[data-l-status]')) { showStatus = !showStatus; body.innerHTML = render(); return; }
    const g = e.target.closest('[data-l-g]');
    if (g) { grp = g.dataset.lG; body.innerHTML = render(); return; }
    const r = e.target.closest('[data-l-run]');
    if (r) { app.closeModal(); app.cmd(r.dataset.lRun); }
  };
}
register.command('launcher', launcher, { menu: 'tools', label: 'All tools…', group: 'Tools', desc: 'Search every tool' });
register.command('module-status', (app) => {
  const st = REGISTRY.moduleStatus || [];
  app.modal('Module status', `<table class="grid"><thead><tr><th>Module</th><th>Status</th></tr></thead><tbody>${st.map((s) => `<tr><td>${esc(MODULE_TITLES[s.name] || s.name)} <span class="hint">${esc(s.name)}</span></td><td>${s.ok ? '✓ loaded' : `<b style="color:var(--danger)">✗ ${esc(s.error || 'not loaded')}</b>`}</td></tr>`).join('')}</tbody></table>`, { narrow: true });
}, { menu: 'tools', label: 'Module status…', group: 'Tools', desc: 'Which feature modules loaded (one failing module never stops the others)' });

register.sq({
  'Offer': 'Oferta', 'Project, client & offer': 'Projekti, klienti & oferta', 'Project, client & offer…': 'Projekti, klienti & oferta…', 'Print offer…': 'Printo ofertën…', 'Print offer / PDF': 'Printo ofertën / PDF',
  'Project': 'Projekti', 'Client': 'Klienti', 'Project number': 'Numri i projektit', 'Project name': 'Emri i projektit', 'Location / address': 'Vendndodhja / adresa', 'Status': 'Statusi', 'Client name': 'Emri i klientit', 'Company': 'Kompania', 'Phone': 'Telefoni', 'E-mail': 'E-mail', 'Address': 'Adresa',
  'Offer number': 'Numri i ofertës', 'Offer status': 'Statusi i ofertës', 'Date': 'Data', 'Valid until': 'E vlefshme deri', 'Global discount %': 'Zbritja globale %', 'VAT %': 'TVSH %', 'Advance / deposit': 'Avansi', 'Wall decor price per m²': 'Çmimi i dekorit për m²',
  'Price per worktop cut-out': 'Çmimi për prerje në pllakë', 'Price per worktop joint': 'Çmimi për bashkim pllake', 'Notes / terms on this offer': 'Shënime / kushte të ofertës', 'Extra lines': 'Pozicione shtesë', '+ Line': '+ Pozicion',
  'Company (this browser)': 'Kompania (ky shfletues)', 'Company name': 'Emri i kompanisë', 'Currency': 'Monedha', 'Standard terms': 'Kushtet standarde', 'Logo': 'Logoja', 'Choose logo…': 'Zgjidh logon…', 'Change logo…': 'Ndrysho logon…', 'Save': 'Ruaj',
  'Description': 'Përshkrimi', 'Qty': 'Sasia', 'Unit': 'Njësia', 'Disc. %': 'Zbr. %', 'Total': 'Totali', 'Subtotal': 'Nëntotali', 'Balance due': 'Mbetja për pagesë', 'Advance': 'Avansi', 'Advance paid': 'Avansi i paguar',
  'In progress': 'Në punë', 'Quoting': 'Ofertim', 'Approved': 'Aprovuar', 'Production': 'Prodhim', 'Installation': 'Montim', 'Finished': 'Përfunduar', 'Archived': 'Arkivuar', 'Draft': 'Draft', 'Sent': 'Dërguar', 'Accepted': 'Pranuar', 'Rejected': 'Refuzuar',
  'Wall layout': 'Rregullimi i murit', 'Wall layout…': 'Rregullimi i murit…', 'Scan depth': 'Thellësia e kërkimit', 'Snap gap': 'Hapësira e ngjitjes', 'Smallest filler': 'Mbushësi më i vogël', 'Wall length': 'Gjatësia e murit', 'Used': 'E zënë', 'Free': 'E lirë', 'Items on the wall': 'Elemente në mur', 'Overlaps': 'Mbivendosje',
  'Align left': 'Rreshto majtas', 'Centre': 'Në qendër', 'Align right': 'Rreshto djathtas', 'To the floor': 'Te dyshemeja', 'To the ceiling': 'Te tavani', 'After the last': 'Pas të fundit', 'Distribute evenly': 'Shpërndaj njësoj',
  'Free gap': 'Hapësirë e lirë', 'From the start': 'Nga fillimi', 'Fill with': 'Mbush me', 'No free space.': 'Nuk ka hapësirë të lirë.', 'All tools': 'Të gjitha mjetet', 'All tools…': 'Të gjitha mjetet…', 'Search': 'Kërko', 'Nothing found.': 'Nuk u gjet asgjë.',
  'Live wall dimensions': 'Përmasat e murit në kohë reale', 'Gaps, items and overlaps along a wall, drawn live in the 3D view': 'Hapësirat, elementet dhe mbivendosjet përgjatë murit, të vizatuara në pamjen 3D',
  'Live dimensions in the 3D view (this wall, on the side the camera looks from)': 'Përmasat në pamjen 3D (ky mur, nga ana ku shikon kamera)', 'By module': 'Sipas modulit', 'By area': 'Sipas fushës',
  'Module status': 'Statusi i moduleve', 'Module status…': 'Statusi i moduleve…', Module: 'Moduli', Tools: 'Mjetet', 'Which feature modules loaded (one failing module never stops the others)': 'Cilat module u ngarkuan (një modul që dështon nuk i ndal të tjerët)',
  Cabinets: 'Elementet', 'Floor Studio': 'Studio e dyshemesë', 'Arrange & align': 'Rregullo & rreshto', Sinks: 'Lavamanët', 'Walls & openings': 'Muret & hapjet', 'Project & offer': 'Projekti & oferta', 'More furniture & production': 'Mobilie të tjera & prodhimi', 'Tools & settings': 'Mjete & cilësime',
  'Select the units to move first (in the 3D view or the outliner). With a selection, gaps are measured at its height only (base units and wall units separately).': 'Zgjidh fillimisht elementet për t’i lëvizur (në pamjen 3D ose në listë). Me zgjedhje, hapësirat maten vetëm në lartësinë e saj (elementet e poshtme dhe të sipërme veç e veç).',
});
register.sq({
  'Quick offer': 'Ofertë e shpejtë', 'Issue version': 'Lësho version', 'Import lines…': 'Importo pozicione…', 'Account statement': 'Pasqyra e llogarisë', 'Net after discount': 'Neto pas zbritjes',
  'Internal — costs and margin (never printed)': 'E brendshme — kostot dhe marzha (nuk printohet kurrë)', 'Cost / unit': 'Kosto / njësi', Cost: 'Kosto', 'Price / unit': 'Çmimi / njësi', 'Markup on cost': 'Ngarkesa mbi koston',
  Profit: 'Fitimi', 'Markup on cost (profit ÷ cost)': 'Ngarkesa mbi koston (fitimi ÷ kosto)', 'Gross margin (profit ÷ net)': 'Marzha bruto (fitimi ÷ neto)',
  Version: 'Versioni', Number: 'Numri', 'Offer date': 'Data e ofertës', Issued: 'Lëshuar', Note: 'Shënim', Print: 'Printo', Compare: 'Krahaso', Restore: 'Rikthe', 'Back to the offer': 'Kthehu te oferta', Now: 'Tani', Difference: 'Diferenca',
  'No versions yet — “Issue version” keeps a copy of the offer as it is now.': 'Ende pa versione — “Lësho version” ruan një kopje të ofertës siç është tani.',
  'Markup on cost % (furniture, internal)': 'Ngarkesa mbi koston % (pozicionet e modelit, e brendshme)', Transport: 'Transporti', Installation: 'Instalimi', 'Print language': 'Gjuha e printimit', 'Print theme': 'Tema e printimit',
  'Cost (internal)': 'Kosto (e brendshme)', Payments: 'Pagesat', '+ Payment': '+ Pagesë', Type: 'Lloji', Amount: 'Shuma', Slip: 'Fletëpagesa', 'on save': 'pas ruajtjes', 'Print the payment slip': 'Printo fletëpagesën',
  Payment: 'Pagesë', Refund: 'Kthim', 'Print offer…': 'Printo ofertën…', 'Allow pop-ups to print.': 'Lejo dritaret pop-up për të printuar.',
  'Number, date, version and print in one click from the current quote': 'Numri, data, versioni dhe printimi me një klik nga preventivi aktual',
  'Project number, client, offer terms, discount, VAT, payments': 'Numri i projektit, klienti, kushtet e ofertës, zbritja, TVSH, pagesat',
});
