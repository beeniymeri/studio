// Manual nesting on the Sheet layout tab: drag pieces on a sheet with smart snap, turn them, park
// them, move them between sheets. Snap candidates are the trim lines, the edges of the neighbours
// and the kerf-offset edges; a two-axis snap is preferred. A drop that collides (kerf included)
// or leaves the usable area springs back. Totals update after every move. Saving freezes the
// edited sheets (room.nestManual); every other piece is optimised as before, and exports, labels
// and reports use the same layout. "Back to the optimiser" drops the hand edits.

import { register, REGISTRY } from '../core/registry.js';
import { setManualSource, sheetCutLength, loadNestSettings } from './nesting.js';
import { materialName } from '../core/materials.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const EPS = 0.01;
const trimOf = (o) => ({ left: +o.trimL || 0, right: +o.trimR || 0, top: +o.trimT || 0, bottom: +o.trimB || 0 });

// ---------------------------------------------------------------- geometry (pure)
/** Usable area of a sheet in sheet coordinates. */
export const areaOf = (SL, SW, o) => { const t = trimOf(o); return { x0: t.left, y0: t.top, x1: SL - t.right, y1: SW - t.bottom }; };
/** Does rectangle r collide with any of `others` (kerf between pieces)? */
export const collides = (r, others, K) => others.some((b) => b !== r && r.x < b.x + b.w + K - EPS && b.x < r.x + r.w + K - EPS && r.y < b.y + b.h + K - EPS && b.y < r.y + r.h + K - EPS);
export const inside = (r, A) => r.x >= A.x0 - EPS && r.y >= A.y0 - EPS && r.x + r.w <= A.x1 + EPS && r.y + r.h <= A.y1 + EPS;
/** Snap candidates along one axis for a piece of size `len`. */
function cands(axis, len, others, A, K) {
  const lo = axis === 'x' ? A.x0 : A.y0, hi = axis === 'x' ? A.x1 : A.y1, out = [lo, hi - len];
  for (const b of others) {
    const p = axis === 'x' ? b.x : b.y, q = p + (axis === 'x' ? b.w : b.h);
    out.push(q + K, p - K - len, p, q - len);
  }
  return out;
}
/**
 * Snap a dragged piece {x, y, w, h} near its free position. Two-axis snaps win: when only one axis
 * finds a candidate within `tol`, the other axis may reach twice as far.
 */
export function snap(r, others, A, K, tol = 25) {
  const pick = (axis, v, len, t) => { let best = null; for (const c of cands(axis, len, others, A, K)) { const d = Math.abs(c - v); if (d <= t && (!best || d < best.d)) best = { c, d }; } return best; };
  let sx = pick('x', r.x, r.w, tol), sy = pick('y', r.y, r.h, tol);
  if (sx && !sy) sy = pick('y', r.y, r.h, tol * 2);
  if (sy && !sx) sx = pick('x', r.x, r.w, tol * 2);
  return { ...r, x: sx ? sx.c : r.x, y: sy ? sy.c : r.y, snapped: (sx ? 1 : 0) + (sy ? 1 : 0) };
}
/** First free spot for a piece (top-left first), trying the turned piece when allowed. */
export function freeSpot(p, others, A, K, canRot = true) {
  for (const turned of canRot ? [false, true] : [false]) {
    const w = turned ? p.h : p.w, h = turned ? p.w : p.h;
    const xs = [...new Set(cands('x', w, others, A, K).map((v) => Math.round(v * 10) / 10))].sort((a, b) => a - b);
    const ys = [...new Set(cands('y', h, others, A, K).map((v) => Math.round(v * 10) / 10))].sort((a, b) => a - b);
    for (const y of ys) for (const x of xs) { const r = { x, y, w, h }; if (inside(r, A) && !collides(r, others, K)) return { ...r, turned }; }
  }
  return null;
}
export function sheetStats(items, SL, SW, o) {
  const t = trimOf(o), used = items.reduce((a, p) => a + p.w * p.h, 0);
  return { used, yield: used / (SL * SW), cut: sheetCutLength({ items, sheetW: SL, sheetH: SW }, t) };
}

// ---------------------------------------------------------------- editor
let REP = null, APP = null;
const groupFor = async (app, key) => {
  REP ||= await import('../ui/reports.js');
  const groups = REP.nest(REP.collect(app.model).parts);
  return groups.find((g) => `${g.mat}|${g.T}` === key);
};
async function openEditor(app, key, sheetIdx = 0) {
  const g = await groupFor(app, key);
  if (!g) return app.toast('This material is no longer in the cut list.');
  const o = loadNestSettings(), K = Math.max(0, +o.kerf || 0), A = areaOf(g.SL, g.SW, o);
  const sheets = g.sheets.filter((s) => s.source !== 'offcut').map((s) => ({ touched: s.source === 'manual', items: s.placed.map((p) => ({ uid: p.uid, name: p.name, unit: p.unit, L: p.L, W: p.W, pw: p.pw, ph: p.ph, x: p.x, y: p.y, w: p.w, h: p.h, rot: p.rot, canRot: p.canRot })) }));
  const cur = g.sheets.slice(0, sheetIdx).filter((s) => s.source !== 'offcut').length; // offcut sheets are not edited
  const st = { cur: Math.max(0, Math.min(cur, sheets.length - 1)), sel: null, parked: [], msg: '' };
  if (!sheets.length) return app.toast('No sheets to edit.');
  const S = () => sheets[st.cur];
  const scale = () => Math.min(900 / g.SL, 420 / g.SW);
  const pieceSVG = (p, i) => `<g data-mn-p="${i}" style="cursor:move"><rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" fill="${p.bad ? '#f4c7c3' : st.sel === i ? '#ffd8a8' : p.rot ? '#dfe7f2' : '#e8dcc8'}" stroke="${st.sel === i ? '#e57e22' : '#333'}" stroke-width="${st.sel === i ? 9 : 5}"/>
    ${p.w > 260 && p.h > 90 ? `<text x="${p.x + p.w / 2}" y="${p.y + p.h / 2}" font-size="${Math.max(36, Math.round(g.SL / 55))}" text-anchor="middle" dominant-baseline="middle" fill="#222" pointer-events="none">${esc(p.name.slice(0, 18))} ${Math.round(p.L)}×${Math.round(p.W)}</text>` : ''}<title>${esc(p.name)} ${p.L}×${p.W} (${esc(p.unit)})</title></g>`;
  const html = () => {
    const s = S(), sc = scale(), t = trimOf(o), stt = sheetStats(s.items, g.SL, g.SW, o);
    const all = sheets.reduce((a, x) => a + x.items.length, 0);
    return `<div class="chips">${sheets.map((x, i) => `<button class="chip ${i === st.cur ? 'on' : ''}" data-mn-sheet="${i}">Sheet ${i + 1}${x.touched ? ' ✋' : ''} · ${x.items.length}</button>`).join('')}<button class="chip" data-mn-add>+ Empty sheet</button></div>
      <svg id="mn-svg" viewBox="0 0 ${g.SL} ${g.SW}" width="${Math.round(g.SL * sc)}" height="${Math.round(g.SW * sc)}" style="max-width:100%;height:auto;background:#fff;border-radius:6px;touch-action:none">
        <rect x="0" y="0" width="${g.SL}" height="${g.SW}" fill="#f6f3ee" stroke="#999" stroke-width="4"/>
        <rect x="${t.left}" y="${t.top}" width="${g.SL - t.left - t.right}" height="${g.SW - t.top - t.bottom}" fill="none" stroke="#bbb" stroke-width="3" stroke-dasharray="20 14"/>
        ${s.items.map(pieceSVG).join('')}</svg>
      <div class="stats" style="margin-top:6px"><div class="stat"><b>${s.items.length}</b><span>Pieces on this sheet</span></div><div class="stat"><b>${(stt.yield * 100).toFixed(1)} %</b><span>Used</span></div>
        <div class="stat"><b>${(stt.cut / 1000).toFixed(1)} m</b><span>Saw cuts</span></div><div class="stat"><b>${all}</b><span>Placed (all sheets)</span></div><div class="stat"><b style="color:${st.parked.length ? 'var(--warn)' : 'inherit'}">${st.parked.length}</b><span>Parked</span></div></div>
      <div class="btn-row"><button class="btn" data-mn-rot ${st.sel == null ? 'disabled' : ''}>Turn 90° (R)</button><button class="btn" data-mn-park ${st.sel == null ? 'disabled' : ''}>Park (Del)</button>
        ${sheets.length > 1 ? `<label class="f" style="flex-direction:row;align-items:center;gap:4px"><span>Move to</span><select data-mn-move ${st.sel == null ? 'disabled' : ''}><option value="">sheet…</option>${sheets.map((_, i) => (i === st.cur ? '' : `<option value="${i}">Sheet ${i + 1}</option>`)).join('')}</select></label>` : ''}</div>
      ${st.parked.length ? `<h4>Parked — click to put on this sheet</h4><div class="chips">${st.parked.map((p, i) => `<button class="chip" data-mn-unpark="${i}">${esc(p.name)} ${p.L}×${p.W}</button>`).join('')}</div>` : ''}
      <p class="hint">${st.msg ? `<b>${esc(st.msg)}</b> · ` : ''}Drag to move — pieces snap to the trim lines, the neighbours and the kerf (${K} mm). A drop that overlaps springs back. Parked pieces that you leave are optimised onto other sheets.</p>`;
  };
  const body = app.modal(`Sheet layout by hand — ${materialName(g.mat)} ${g.T} mm`, html(), { actions: '<button class="btn" data-mn-cancel>Cancel</button><button class="btn primary" data-mn-save>Save layout</button>' });
  const redraw = () => { body.innerHTML = html(); bindSVG(); };
  const ptIn = (svg, e) => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };
  function bindSVG() {
    const svg = body.querySelector('#mn-svg');
    if (!svg) return;
    let drag = null;
    svg.onpointerdown = (e) => {
      const gEl = e.target.closest('[data-mn-p]');
      if (!gEl) { st.sel = null; return redraw(); }
      const i = Number(gEl.dataset.mnP), p = S().items[i], q = ptIn(svg, e);
      st.sel = i;
      drag = { i, dx: q.x - p.x, dy: q.y - p.y, x0: p.x, y0: p.y, el: gEl };
      svg.setPointerCapture(e.pointerId);
      svg.querySelectorAll('[data-mn-p] rect').forEach((r, k) => { r.setAttribute('stroke', k === i ? '#e57e22' : '#333'); });
    };
    svg.onpointermove = (e) => {
      if (!drag) return;
      const p = S().items[drag.i], q = ptIn(svg, e), others = S().items.filter((x) => x !== p);
      const r = snap({ x: q.x - drag.dx, y: q.y - drag.dy, w: p.w, h: p.h }, others, A, K, 12 / scale());
      p.x = r.x; p.y = r.y;
      p.bad = !inside(p, A) || collides(p, others, K);
      const rect = drag.el.querySelector('rect');
      rect.setAttribute('x', p.x); rect.setAttribute('y', p.y); rect.setAttribute('fill', p.bad ? '#f4c7c3' : r.snapped === 2 ? '#c9e8d6' : '#ffd8a8');
      const tx = drag.el.querySelector('text');
      if (tx) { tx.setAttribute('x', p.x + p.w / 2); tx.setAttribute('y', p.y + p.h / 2); }
    };
    svg.onpointerup = () => {
      if (!drag) return;
      const p = S().items[drag.i];
      if (p.bad) { p.x = drag.x0; p.y = drag.y0; p.bad = false; st.msg = 'That spot overlaps or leaves the sheet — the piece went back.'; }
      else if (Math.abs(p.x - drag.x0) > 0.05 || Math.abs(p.y - drag.y0) > 0.05) { S().touched = true; st.msg = ''; p.x = Math.round(p.x * 10) / 10; p.y = Math.round(p.y * 10) / 10; }
      drag = null;
      redraw();
    };
  }
  const turn = () => {
    const s = S(), p = s.items[st.sel];
    if (!p) return;
    if (!p.canRot) { st.msg = 'This piece keeps its grain direction — it cannot turn.'; return redraw(); }
    const r = { x: p.x, y: p.y, w: p.h, h: p.w }, others = s.items.filter((x) => x !== p);
    const ok = inside(r, A) && !collides(r, others, K) ? r : freeSpot({ w: p.h, h: p.w }, others, A, K, false);
    if (!ok) { st.msg = 'No room for the turned piece on this sheet.'; return redraw(); }
    Object.assign(p, { x: ok.x, y: ok.y, w: ok.w, h: ok.h, rot: !p.rot });
    s.touched = true; st.msg = ''; redraw();
  };
  const place = (p, s, msgFail) => {
    const others = s.items, f = freeSpot({ w: p.pw, h: p.ph }, others, A, K, p.canRot);
    if (!f) { st.msg = msgFail; return false; }
    s.items.push({ ...p, x: f.x, y: f.y, w: f.w, h: f.h, rot: f.turned, bad: false });
    s.touched = true;
    return true;
  };
  const park = () => { const s = S(), p = s.items[st.sel]; if (!p) return; s.items.splice(st.sel, 1); st.parked.push(p); s.touched = true; st.sel = null; st.msg = ''; redraw(); };
  body.onclick = (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.mnSheet !== undefined) { st.cur = Number(t.dataset.mnSheet); st.sel = null; st.msg = ''; return redraw(); }
    if (t.dataset.mnAdd !== undefined) { sheets.push({ touched: true, items: [] }); st.cur = sheets.length - 1; st.sel = null; return redraw(); }
    if (t.dataset.mnRot !== undefined) return turn();
    if (t.dataset.mnPark !== undefined) return park();
    if (t.dataset.mnUnpark !== undefined) { const i = Number(t.dataset.mnUnpark), p = st.parked[i]; if (place(p, S(), 'No free spot for this piece on this sheet.')) { st.parked.splice(i, 1); st.msg = ''; } return redraw(); }
  };
  body.onchange = (e) => {
    if (e.target.dataset.mnMove === undefined || e.target.value === '') return;
    const to = sheets[Number(e.target.value)], s = S(), p = s.items[st.sel];
    if (!p || !to) return;
    if (place(p, to, `No free spot on sheet ${Number(e.target.value) + 1}.`)) { s.items.splice(st.sel, 1); s.touched = true; st.sel = null; st.msg = `Moved to sheet ${Number(e.target.value) + 1}.`; }
    redraw();
  };
  const onKey = (e) => {
    if (!body.isConnected || !body.querySelector('#mn-svg') || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.key === 'r' || e.key === 'R') { e.preventDefault(); e.stopPropagation(); turn(); }
    if ((e.key === 'Delete' || e.key === 'Backspace') && st.sel != null) { e.preventDefault(); e.stopPropagation(); park(); }
  };
  window.addEventListener('keydown', onKey, true);
  const done = () => { window.removeEventListener('keydown', onKey, true); };
  document.querySelector('[data-mn-cancel]').onclick = () => { done(); app.openReports('nest'); };
  document.querySelector('[data-mn-save]').onclick = () => {
    done();
    const keep = sheets.filter((s) => s.touched && s.items.length).map((s) => ({ items: s.items.map((p) => ({ uid: p.uid, L: p.L, W: p.W, x: p.x, y: p.y, rot: !!p.rot })) }));
    app.model.op('Sheet layout by hand', () => app.model.updateRoom((r) => {
      r.nestManual = { ...(r.nestManual || {}) };
      if (keep.length) r.nestManual[key] = { SL: g.SL, SW: g.SW, sheets: keep }; else delete r.nestManual[key];
    }));
    app.toast(keep.length ? `${keep.length} sheet${keep.length > 1 ? 's' : ''} kept as laid out${st.parked.length ? ` · ${st.parked.length} parked pieces go to other sheets` : ''}.` : 'Nothing changed.');
    app.openReports('nest');
  };
  bindSVG();
}

function unfreeze(app, key) {
  if (!app.model.room.nestManual?.[key]) return app.openReports('nest');
  app.model.op('Sheet layout: back to the optimiser', () => app.model.updateRoom((r) => { r.nestManual = { ...r.nestManual }; delete r.nestManual[key]; }));
  app.openReports('nest');
}

(REGISTRY.onStart ||= []).push((app) => { APP = app; setManualSource(() => APP?.model?.room?.nestManual); });
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const A = globalThis.app;
    if (!A || !e.target.closest?.('#modal-body')) return;
    const ed = e.target.closest('[data-nest-edit]');
    if (ed) { openEditor(A, ed.dataset.nestEdit, Number(ed.dataset.sheet) || 0).catch((err) => { console.error(err); A.toast(err.message); }); return; }
    const un = e.target.closest('[data-nest-unfreeze]');
    if (un) unfreeze(A, un.dataset.nestUnfreeze);
  });
  const st = document.createElement('style');
  st.textContent = '.nest-edit { margin-top: 4px; padding: 2px 8px; font-size: 11px; } #mn-svg [data-mn-p]:hover rect { stroke: #e57e22; }';
  document.head.appendChild(st);
}

register.sq({
  'Sheet layout by hand': 'Prerja e pllakës me dorë', '+ Empty sheet': '+ Pllakë bosh', 'Pieces on this sheet': 'Pjesë në këtë pllakë', 'Placed (all sheets)': 'Të vendosura (të gjitha pllakat)', Parked: 'Mënjanë',
  'Turn 90° (R)': 'Rrotullo 90° (R)', 'Park (Del)': 'Lëre mënjanë (Del)', 'Move to': 'Zhvendos te', 'Parked — click to put on this sheet': 'Mënjanë — kliko për ta vendosur në këtë pllakë', 'Save layout': 'Ruaj prerjen', Cancel: 'Anulo',
  'That spot overlaps or leaves the sheet — the piece went back.': 'Ai vend mbivendoset ose del jashtë pllakës — pjesa u kthye.', 'This piece keeps its grain direction — it cannot turn.': 'Kjo pjesë ruan drejtimin e fibrës — nuk rrotullohet.',
  'No room for the turned piece on this sheet.': 'Nuk ka vend për pjesën e rrotulluar në këtë pllakë.', 'No free spot for this piece on this sheet.': 'Nuk ka vend të lirë për këtë pjesë në këtë pllakë.',
  'This material is no longer in the cut list.': 'Ky material nuk është më në listën e prerjes.', 'Nothing changed.': 'Asgjë nuk ndryshoi.',
});
