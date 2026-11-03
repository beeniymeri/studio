// 2D wardrobe editor (wardrobeX): the interior as an SVG drawing in the inspector or a large dialog.
//   • drag dividers sideways and fixed / loose shelves up and down (1 mm; Shift = 32 mm steps);
//     the neighbours give or take the difference, nothing goes under 150 mm (sections) / 100 mm (zones)
//   • dimension chains — overall width / height, section clear widths (blue), zone clear heights
//     (green), shelf clear gaps (orange): click a value to type a new size
//   • click a zone to edit it: kind, count, height, add a divider, split into 2–10 parts (equal or
//     typed sizes that must add up to the space ±1.5 mm), copy / paste / clear, remove; click a
//     divider or fixed shelf to remove it (the two neighbours merge)
// Every change is one undo step through app.editDef; the spec stays the single source.

import { register, REGISTRY } from '../core/registry.js';
import {
  wardrobeLayout, shelfLevels, eachSection, findZone, findSection, getAt, ensureSections, addDivider, removeDivider, splitZone,
  parseCSV, fitFixed, ZONE_KINDS, MIN_SECTION, MIN_ZONE, SIZE_TOL, DEFAULT_SECTIONS,
} from './wardrobe.js';

const TYPE = 'wardrobeX';
const r1 = (v) => Math.round(v * 10) / 10;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KIND = Object.fromEntries(ZONE_KINDS);
const C = { sec: '#075da8', zone: '#087b57', gap: '#c07812', board: '#c9cdd3', line: '#3b4048', sel: '#e8590c' };
let SEL = null;           // { def, kind: 'zone'|'div'|'fs'|'shelf', path, i }
let CLIP = null;          // copied zone contents
let BIG = null;           // def id shown in the large editor dialog
const app = () => globalThis.app;

// ------------------------------------------------------------------ drawing

/** The editor drawing (SVG string). `big` = dialog size. */
export function editorSVG(S, sel = null, big = false) {
  const L = wardrobeLayout(S), { W, t, z0, H } = L, top = z0 + H;
  const fz = clamp(Math.max(W, top) / (big ? 55 : 38), 16, 90), Y = (z) => top - z;
  const padL = 3.6 * fz, padT = 3.2 * fz, padR = 1.2 * fz, padB = 2.6 * fz;
  const isSel = (k, p, i) => sel && sel.kind === k && sel.path === p && (i == null || sel.i === i);
  const rect = (x, z, w, h, attrs = '') => `<rect x="${r1(x)}" y="${r1(Y(z + h))}" width="${r1(Math.max(w, 0.5))}" height="${r1(Math.max(h, 0.5))}" ${attrs}/>`;
  const text = (x, y, s, attrs = '') => `<text x="${r1(x)}" y="${r1(y)}" font-size="${r1(fz)}" ${attrs}>${esc(s)}</text>`;
  const chain = (data, x, y, v, color, anchor = 'middle') => `<text class="wx-chain" ${data} x="${r1(x)}" y="${r1(y)}" font-size="${r1(fz * 0.9)}" fill="${color}" text-anchor="${anchor}">${Math.round(v)} ✎</text>`;
  const hdim = (x0, x1, y, color) => `<path d="M${r1(x0)} ${r1(y)}H${r1(x1)}M${r1(x0)} ${r1(y - fz * 0.35)}v${r1(fz * 0.7)}M${r1(x1)} ${r1(y - fz * 0.35)}v${r1(fz * 0.7)}" stroke="${color}" stroke-width="${r1(fz * 0.06)}" fill="none"/>`;
  const vdim = (x, z0_, z1_, color) => `<path d="M${r1(x)} ${r1(Y(z0_))}V${r1(Y(z1_))}M${r1(x - fz * 0.3)} ${r1(Y(z0_))}h${r1(fz * 0.6)}M${r1(x - fz * 0.3)} ${r1(Y(z1_))}h${r1(fz * 0.6)}" stroke="${color}" stroke-width="${r1(fz * 0.06)}" fill="none"/>`;
  let g = '';
  // carcass
  g += rect(0, z0, t, H, `fill="${C.board}"`) + rect(W - t, z0, t, H, `fill="${C.board}"`) + rect(t, z0, W - 2 * t, t, `fill="${C.board}"`) + rect(t, top - t, W - 2 * t, t, `fill="${C.board}"`);
  if (L.tbH) g += rect(t, L.zTb, W - 2 * t, t, `fill="${C.board}"`);
  if (z0 > 0) g += rect(0, 0, W, z0, 'fill="#e9ebee"');
  // zones (hit areas + contents), fixed shelves, dividers
  const zoneHits = [], boards = [], chains = [];
  const drawList = (list, listPath, depth) => {
    list.forEach((s, k) => {
      if (k < list.length - 1) {
        const nb = list[k + 1], lo = -(s.cw - MIN_SECTION), hi = nb.cw - MIN_SECTION;
        boards.push(rect(s.b, s.za, t, s.zb - s.za, `class="wx-drag wx-v" data-wxd="div" data-path="${listPath}" data-i="${k}" data-lo="${r1(lo)}" data-hi="${r1(hi)}" data-v="${r1(s.cw)}" fill="${isSel('div', listPath, k) ? C.sel : '#9aa1ab'}"`));
      }
      // section width chain: top level above the carcass, nested ones inside along the top of their zone
      const cy = depth === 1 ? -1.3 * fz : Y(s.zb) + 1.3 * fz;
      chains.push(hdim(s.a, s.b, depth === 1 ? -0.6 * fz : Y(s.zb) + 0.35 * fz, C.sec) + chain(`data-wxc="sw" data-path="${listPath}" data-i="${k}" data-v="${r1(s.cw)}"`, (s.a + s.b) / 2, cy, s.cw, C.sec));
      s.zones.forEach((z, j) => {
        if (j > 0) {
          const zp = s.zones[j - 1], lo = -(zp.h - MIN_ZONE), hi = z.h - MIN_ZONE;
          boards.push(rect(s.a, z.za - t, s.cw, t, `class="wx-drag wx-h" data-wxd="fs" data-path="${s.path}" data-i="${j}" data-lo="${r1(lo)}" data-hi="${r1(hi)}" data-v="${r1(zp.h)}" fill="${isSel('fs', s.path, j) ? C.sel : '#9aa1ab'}"`));
        }
        if (z.kind === 'split') { drawList(z.sub, `${z.path}.sections`, depth + 1); if (!z.sub.length) zoneHits.push(rect(s.a, z.za, s.cw, z.h, `class="wx-zone" data-wxz="${z.path}" fill="transparent"`)); return; }
        const on = isSel('zone', z.path);
        zoneHits.push(rect(s.a, z.za, s.cw, z.h, `class="wx-zone" data-wxz="${z.path}" fill="${on ? 'rgba(232,89,12,0.10)' : 'transparent'}" stroke="${on ? C.sel : 'none'}" stroke-width="${r1(fz * 0.12)}"`));
        g += contents(z, s);
        // zone clear height (green) at the left inside edge
        chains.push(vdim(s.a + 0.45 * fz, z.za, z.zb, C.zone) + chain(`data-wxc="zh" data-path="${z.path}" data-v="${r1(z.h)}"`, s.a + 0.75 * fz, Y((z.za + z.zb) / 2) + fz * 0.35, z.h, C.zone, 'start'));
        if (z.kind !== 'shelves') return;
        const lv = shelfLevels(z, t);
        lv.forEach((zz, i) => {
          const lo = (i ? lv[i - 1] + t : z.za) - zz, hi = (i < lv.length - 1 ? lv[i + 1] - t : z.zb - t) - zz;
          boards.push(rect(s.a + 2, zz, s.cw - 4, t, `class="wx-drag wx-h" data-wxd="shelf" data-path="${z.path}" data-i="${i}" data-lo="${r1(lo)}" data-hi="${r1(hi)}" data-v="${r1(zz - z.za)}" fill="${isSel('shelf', z.path, i) ? C.sel : '#b5bbc4'}"`));
        });
        // shelf clear gaps (orange) at the right inside edge
        let zc = z.za;
        [...lv, z.zb].forEach((zz, gi) => {
          if (zz - zc > fz * 1.2) chains.push(vdim(s.b - 0.45 * fz, zc, zz, C.gap) + chain(`data-wxc="gap" data-path="${z.path}" data-i="${gi}" data-v="${r1(zz - zc)}"`, s.b - 0.75 * fz, Y((zc + zz) / 2) + fz * 0.35, zz - zc, C.gap, 'end'));
          zc = zz + t;
        });
      });
    });
  };
  const contents = (z, s) => {
    const { a, b, cw } = s, mid = (a + b) / 2;
    let q = '';
    if (z.kind === 'hangLong' || z.kind === 'hangShort') q += `<line x1="${r1(a + 10)}" x2="${r1(b - 10)}" y1="${r1(Y(z.zb - 60))}" y2="${r1(Y(z.zb - 60))}" stroke="${C.line}" stroke-width="${r1(fz * 0.25)}"/>`;
    else if (z.kind === 'drawers') {
      const n = clamp(Math.round(Number(z.n) || 3), 1, 12), fh = (z.h - 4 - 3 * (n - 1)) / n;
      for (let i = 0; i < n; i++) q += rect(a + 6, z.za + 2 + i * (fh + 3), cw - 12, fh, `fill="#f3f4f6" stroke="${C.line}" stroke-width="${r1(fz * 0.05)}"`);
    } else if (z.kind === 'shoes') {
      const n = clamp(Math.round(Number(z.n) || Math.floor(z.h / 170)), 1, 12), p = z.h / n;
      for (let i = 0; i < n; i++) q += `<line x1="${r1(a + 6)}" x2="${r1(b - 6)}" y1="${r1(Y(z.za + 30 + i * p))}" y2="${r1(Y(z.za + 30 + i * p + 60))}" stroke="${C.line}" stroke-width="${r1(fz * 0.12)}"/>`;
    } else if (z.kind === 'trousers') q += rect(a + 10, z.zb - 110, cw - 20, 40, `fill="none" stroke="${C.line}" stroke-width="${r1(fz * 0.08)}"`);
    if (z.h > fz * 2.4 && cw > fz * 4) q += text(mid, Y((z.za + z.zb) / 2) - fz * 0.2, KIND[z.kind] || z.kind, `text-anchor="middle" fill="#7a8089" pointer-events="none"`);
    return q;
  };
  drawList(L.secs, 'sections', 1);
  // overall chains
  chains.push(hdim(0, W, top + 1.1 * fz, C.line) + chain('data-wxc="W"', W / 2, top + 2.3 * fz, L.Wtot, C.line));
  chains.push(vdim(-2.2 * fz, z0, top, C.line) + `<text class="wx-chain" data-wxc="H" x="${r1(-2.6 * fz)}" y="${r1(Y((z0 + top) / 2))}" font-size="${r1(fz * 0.9)}" fill="${C.line}" text-anchor="middle" transform="rotate(-90 ${r1(-2.6 * fz)} ${r1(Y((z0 + top) / 2))})">${Math.round(L.Htot)} ✎</text>`);
  if (z0 > 0) chains.push(vdim(-1.1 * fz, 0, z0, '#7a8089') + text(-1.4 * fz, Y(z0 / 2) + fz * 0.3, Math.round(z0), `text-anchor="end" font-size="${r1(fz * 0.75)}" fill="#7a8089"`));
  const vb = [-padL, -padT, W + padL + padR, top + padT + padB].map(r1).join(' ');
  return `<svg class="wx-svg${big ? ' big' : ''}" viewBox="${vb}" data-fz="${r1(fz)}" xmlns="http://www.w3.org/2000/svg">${g}${zoneHits.join('')}${boards.join('')}${chains.join('')}<text class="wx-live" x="${r1(W / 2)}" y="${r1(-2.4 * fz)}" font-size="${r1(fz)}" text-anchor="middle" fill="${C.sel}"></text></svg>`;
}

/** Tools for the selected element. */
function toolsHTML(S) {
  if (!SEL) return '<p class="hint">Click a zone, divider or shelf to edit it. Drag dividers and shelves; click a ✎ size to type it.</p>';
  const L = wardrobeLayout(S), opt = (v, l, c) => `<option value="${esc(v)}" ${String(v) === String(c) ? 'selected' : ''}>${esc(l)}</option>`;
  if (SEL.kind === 'zone') {
    const f = findZone(L.secs, SEL.path);
    if (!f) return '';
    const z = f.zone, src = getAt(S, SEL.path) || {};
    return `<div class="wx-tools"><b>Zone ${esc(z.id.replace(/-/g, '.'))}</b> · ${Math.round(f.sec.cw)} × ${Math.round(z.h)} mm
      <div class="zone"><select data-mact="wZoneKind" data-marg="${SEL.path}">${ZONE_KINDS.map(([k, l]) => opt(k, l, z.kind)).join('')}</select>
        <input type="number" data-bind="spec.${SEL.path}.n" value="${src.n ?? ''}" placeholder="auto" title="Count"/>
        <input type="number" data-bind="spec.${SEL.path}.h" value="${src.h ?? ''}" placeholder="${Math.round(z.h)}" title="Clear height (empty = share the rest)"/><span></span></div>
      <div class="btn-row"><button class="btn" data-wxa="divider">Add divider</button><button class="btn" data-wxa="copy">Copy</button><button class="btn" data-wxa="paste" ${CLIP ? '' : 'disabled'}>Paste</button><button class="btn" data-wxa="clear">Clear</button><button class="btn danger" data-wxa="zdel">Remove</button></div>
      <div class="zone"><select class="wx-axis"><option value="v">Split side by side</option><option value="h">Split one above the other</option></select>
        <input type="number" class="wx-n" value="2" min="2" max="10" title="Number of parts"/><input class="wx-sizes" placeholder="equal" title="Clear sizes, comma separated (empty = equal)"/><button class="btn" data-wxa="split">Split</button></div>
      <p class="hint">Typed sizes must add up to the space minus the boards between them (±${SIZE_TOL} mm).</p></div>`;
  }
  const what = { div: 'Divider', fs: 'Fixed shelf', shelf: 'Shelf' }[SEL.kind];
  return `<div class="wx-tools"><b>${what}</b><div class="btn-row"><button class="btn danger" data-wxa="del">Remove ${what.toLowerCase()}</button><button class="btn" data-wxa="desel">Done</button></div>
    <p class="hint">${SEL.kind === 'shelf' ? 'Drag it, or click an orange gap to type the clear distance.' : 'Drag it; the neighbours share the difference. Removing it merges the two neighbours (the lower / left contents stay).'}</p></div>`;
}

// ------------------------------------------------------------------ edits

const selDef = () => { const A = app(), i = A?.model?.selected?.()[0], d = i && A.model.definitions.get(i.defId); return d?.kind === 'cabinet' && d.spec.type === TYPE ? d : null; };
const defFor = (el) => { const id = el?.closest?.('[data-wxdef]')?.dataset.wxdef; return (id && app()?.model.definitions.get(id)) || selDef(); };
function edit(def, label, fn) {
  let err = [];
  app().editDef(def.id, label, (s) => { ensureSections(s); err = fn(s) || []; });
  if (err.length) app().toast(err.join(' '));
}
/** Move a board by `d` mm (already clamped). */
export function commitDrag(def, kind, path, i, d) {
  edit(def, kind === 'div' ? 'Move divider' : 'Move shelf', (s) => {
    const L = wardrobeLayout(s);
    if (kind === 'div') {
      const list = getAt(s, path), node = path === 'sections' ? L.secs : findZone(L.secs, path.replace(/\.sections$/, ''))?.zone.sub;
      if (!list || !node) return;
      list[i].w = r1(node[i].cw + d); list[i + 1].w = r1(node[i + 1].cw - d);
    } else if (kind === 'fs') {
      const node = findSection(L.secs, path), zs = getAt(s, path)?.zones;
      if (!node || !zs) return;
      const lo = node.zones[i - 1], up = node.zones[i];
      zs[lo.idx].h = r1(lo.h + d); zs[up.idx].h = r1(up.h - d);
      for (const q of [lo, up]) if (Array.isArray(zs[q.idx].at)) delete zs[q.idx].at; // loose shelves re-spread in the new height
    } else {
      const f = findZone(L.secs, path), z = getAt(s, path);
      if (!f || !z) return;
      const lv = shelfLevels(f.zone, L.t).map((v) => v - f.zone.za);
      lv[i] += d;
      z.at = lv.map(r1); z.n = lv.length;
    }
  });
}
/** Type a new size for a chain value. */
export function chainEdit(def, kind, path, i, cur) {
  const label = { W: 'Overall width', H: 'Overall height', sw: 'Clear width', zh: 'Clear height', gap: 'Clear gap' }[kind];
  const v = Number(String(prompt(`${label} (mm)`, Math.round(cur)) ?? '').replace(',', '.'));
  if (!Number.isFinite(v) || v <= 0 || Math.abs(v - cur) < 0.05) return;
  edit(def, `Edit ${label.toLowerCase()}`, (s) => {
    const L = wardrobeLayout(s), t = L.t;
    if (kind === 'W' || kind === 'H') {
      if (kind === 'W' && (v < 400 || v > 6000)) return ['Width must be 400–6000 mm.'];
      if (kind === 'H' && (v < 700 || v > 4000)) return ['Height must be 700–4000 mm.'];
      // every fixed size scales with the inside (like stretching the drawing)
      const k = kind === 'W' ? (v - (L.Wtot - L.W) - 2 * t) / (L.W - 2 * t) : (v - (L.Htot - L.H) - 2 * t - L.tbH - (L.tbH ? t : 0)) / (L.zm1 - L.zm0);
      const walk = (list) => { for (const q of list || []) { if (kind === 'W' && q.w > 0) q.w = r1(q.w * k); for (const z of q.zones || []) { if (kind === 'H' && z.h > 0) { z.h = r1(z.h * k); if (Array.isArray(z.at)) z.at = z.at.map((x) => r1(x * k)); } if (z.kind === 'split') walk(z.sections); } } };
      walk(s.sections);
      s[kind === 'W' ? 'w' : 'h'] = v;
      fitFixed(s);
      return;
    }
    if (kind === 'sw') {
      const list = getAt(s, path), node = path === 'sections' ? L.secs : findZone(L.secs, path.replace(/\.sections$/, ''))?.zone.sub;
      if (!list || !node) return;
      if (v < MIN_SECTION) return [`A section must be at least ${MIN_SECTION} mm.`];
      const flex = list.some((q, k) => k !== i && !(q.w > 0));
      if (!flex) { const nb = i < list.length - 1 ? i + 1 : i - 1, nw = node[nb].cw - (v - node[i].cw); if (nb < 0) return ['The only section takes the whole width — change the overall width.']; if (nw < MIN_SECTION) return [`The neighbour would be ${Math.round(nw)} mm (min ${MIN_SECTION}).`]; list[nb].w = r1(nw); }
      else {
        const avail = node.reduce((a, q) => a + q.cw, 0), others = node.reduce((a, q, k) => a + (k !== i && list[k].w > 0 ? q.cw : 0), 0), nflex = list.filter((q, k) => k !== i && !(q.w > 0)).length;
        if (v + others + nflex * MIN_SECTION > avail + SIZE_TOL) return [`At most ${Math.floor(avail - others - nflex * MIN_SECTION)} mm here.`];
      }
      list[i].w = r1(v);
    } else if (kind === 'zh') {
      const f = findZone(L.secs, path);
      if (!f) return;
      if (v < MIN_ZONE) return [`A zone must be at least ${MIN_ZONE} mm.`];
      const zs = getAt(s, f.sec.path).zones, j = f.zone.j, flex = f.sec.zones.some((q, k) => k !== j && !(zs[q.idx].h > 0));
      if (!flex) { const nb = j < f.sec.zones.length - 1 ? j + 1 : j - 1; if (nb < 0) return ['The only zone takes the whole height.']; const o = f.sec.zones[nb], nh = o.h - (v - f.zone.h); if (nh < MIN_ZONE) return [`The neighbouring zone would be ${Math.round(nh)} mm (min ${MIN_ZONE}).`]; zs[o.idx].h = r1(nh); }
      zs[f.zone.idx].h = r1(v);
    } else if (kind === 'gap') {
      const f = findZone(L.secs, path), z = getAt(s, path);
      if (!f || !z) return;
      const lv = shelfLevels(f.zone, t).map((x) => x - f.zone.za), n = lv.length, h = f.zone.h;
      if (i < n) { const start = i ? lv[i - 1] + t : 0, lim = (i < n - 1 ? lv[i + 1] : h) - t; if (start + v > lim + 0.01) return [`At most ${Math.round(lim - start)} mm here.`]; lv[i] = r1(start + v); }
      else { const nv = h - v - t, lim = n > 1 ? lv[n - 2] + t : 0; if (nv < lim - 0.01) return [`At most ${Math.round(h - t - lim)} mm here.`]; lv[n - 1] = r1(nv); }
      z.at = lv.map(r1); z.n = n;
    }
  });
}
export function toolAct(def, a, host) {
  if (a === 'desel') { SEL = null; return refresh(); }
  if (!SEL) return;
  const p = SEL.path;
  if (a === 'copy') { const z = getAt(def.spec.sections?.length ? def.spec : { sections: DEFAULT_SECTIONS }, p); CLIP = z ? JSON.parse(JSON.stringify({ ...z, h: undefined })) : null; app().toast(CLIP ? 'Zone contents copied.' : 'Nothing to copy.'); return refresh(); }
  if (a === 'paste' && CLIP) return edit(def, 'Paste zone', (s) => { const z = getAt(s, p); if (!z) return; const h = z.h; for (const k of Object.keys(z)) delete z[k]; Object.assign(z, JSON.parse(JSON.stringify(CLIP)), { h }); });
  if (a === 'clear') return edit(def, 'Clear zone', (s) => { const z = getAt(s, p); if (z) { const h = z.h; for (const k of Object.keys(z)) delete z[k]; Object.assign(z, { kind: 'open', h }); } });
  if (a === 'divider') return edit(def, 'Add divider', (s) => (addDivider(s, p) ? [] : ['This zone is too narrow for a divider (two parts of at least 150 mm).']));
  if (a === 'split') {
    const axis = host.querySelector('.wx-axis')?.value || 'v', n = Number(host.querySelector('.wx-n')?.value) || 2, csv = parseCSV(host.querySelector('.wx-sizes')?.value);
    return edit(def, 'Split zone', (s) => splitZone(s, p, axis, n, csv.length ? csv : null));
  }
  if (a === 'zdel') { SEL = null; return edit(def, 'Remove zone', (s) => { const q = p.split('.'), j = Number(q.pop()), zs = getAt(s, q.join('.')); if (zs?.length > 1) zs.splice(j, 1); else return ['A section needs at least one zone.']; }); }
  if (a === 'del') {
    const { kind, i } = SEL;
    SEL = null;
    if (kind === 'div') return edit(def, 'Remove divider', (s) => (removeDivider(s, p, i) ? [] : ['Nothing to remove.']));
    if (kind === 'fs') return edit(def, 'Remove fixed shelf', (s) => {
      const L = wardrobeLayout(s), node = findSection(L.secs, p), zs = getAt(s, p)?.zones;
      if (!node || !zs) return;
      const lo = node.zones[i - 1], up = node.zones[i];
      zs[lo.idx].h = zs[lo.idx].h > 0 && zs[up.idx].h > 0 ? r1(lo.h + L.t + up.h) : null;
      delete zs[lo.idx].at;
      zs.splice(up.idx, 1);
    });
    return edit(def, 'Remove shelf', (s) => {
      const L = wardrobeLayout(s), f = findZone(L.secs, p), z = getAt(s, p);
      if (!f || !z) return;
      const lv = shelfLevels(f.zone, L.t).map((x) => r1(x - f.zone.za));
      lv.splice(i, 1);
      z.n = lv.length; if (lv.length) z.at = lv; else delete z.at;
    });
  }
}

// ------------------------------------------------------------------ inspector + dialog

const refresh = () => { app()?.ui?.renderInspector?.(); renderBig(); };
function renderBig() {
  if (!BIG || typeof document === 'undefined') return;
  const host = document.querySelector('#modal-body .wx-host');
  const d = app()?.model.definitions.get(BIG);
  if (!host || document.querySelector('#modal')?.classList.contains('hidden') || !d) { BIG = null; return; }
  host.innerHTML = editorSVG(d.spec, SEL?.def === d.id ? SEL : null, true) + toolsHTML(d.spec);
}
register.command('war-editor-big', (A) => {
  const d = selDef();
  if (!d) return A.toast('Select a wardrobe system first.');
  BIG = d.id;
  A.modal(`Wardrobe editor · ${d.label || d.name || ''}`, `<div class="wx-host" data-wxdef="${d.id}"></div>`);
  renderBig();
});
register.inspector({
  id: 'wardrobe-editor', title: 'Wardrobe editor (2D)', applies: (s) => s.type === TYPE,
  html(s) {
    const d = selDef();
    if (SEL && d && SEL.def !== d.id) SEL = null;
    return `<div class="wx-host" ${d ? `data-wxdef="${d.id}"` : ''}>${editorSVG(s, SEL)}${toolsHTML(s)}</div>
      <div class="btn-row"><button class="btn" data-act="war-editor-big">Open large editor…</button></div>`;
  },
});

// ------------------------------------------------------------------ pointer handling (browser only)

if (typeof document !== 'undefined') {
  let drag = null;
  const toMM = (svg, e) => { const m = svg.getScreenCTM()?.inverse(); if (!m) return null; const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const q = p.matrixTransform(m); return [q.x, q.y]; };
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest?.('.wx-svg [data-wxd], .wx-svg [data-wxz]');
    if (!el || e.button !== 0) return;
    const svg = el.ownerSVGElement, def = defFor(svg);
    if (!def) return;
    e.preventDefault();
    if (el.dataset.wxz) { SEL = { def: def.id, kind: 'zone', path: el.dataset.wxz }; return refresh(); }
    const p = toMM(svg, e);
    if (!p) return;
    drag = { el, svg, def, kind: el.dataset.wxd, path: el.dataset.path, i: Number(el.dataset.i), lo: Number(el.dataset.lo), hi: Number(el.dataset.hi), v: Number(el.dataset.v), p0: p, d: 0, moved: false };
    el.setPointerCapture?.(e.pointerId);
  });
  document.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = toMM(drag.svg, e);
    if (!p) return;
    const raw = drag.kind === 'div' ? p[0] - drag.p0[0] : drag.p0[1] - p[1];   // svg y grows downwards
    let d = clamp(raw, drag.lo, drag.hi);
    d = e.shiftKey ? Math.round((drag.v + d) / 32) * 32 - drag.v : Math.round(d);
    d = clamp(d, Math.ceil(drag.lo), Math.floor(drag.hi));
    if (Math.abs(raw) > 0.5) drag.moved = true;
    drag.d = d;
    drag.el.setAttribute('transform', drag.kind === 'div' ? `translate(${d} 0)` : `translate(0 ${-d})`);
    const live = drag.svg.querySelector('.wx-live');
    if (live) live.textContent = drag.kind === 'div' ? `left ${Math.round(drag.v + d)} mm` : drag.kind === 'fs' ? `zone below ${Math.round(drag.v + d)} mm` : `${Math.round(drag.v + d)} mm above the zone floor`;
  });
  const end = () => {
    if (!drag) return;
    const g = drag;
    drag = null;
    SEL = { def: g.def.id, kind: g.kind, path: g.path, i: g.i };
    if (g.moved && g.d) commitDrag(g.def, g.kind, g.path, g.i, g.d); else refresh();
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', () => { if (drag) { drag.el.removeAttribute('transform'); drag = null; } });
  document.addEventListener('click', (e) => {
    const c = e.target.closest?.('.wx-svg [data-wxc]');
    if (c) { const def = defFor(c.ownerSVGElement); if (def) chainEdit(def, c.dataset.wxc, c.dataset.path, Number(c.dataset.i), Number(c.dataset.v ?? (c.dataset.wxc === 'W' ? wardrobeLayout(def.spec).Wtot : wardrobeLayout(def.spec).Htot))); return; }
    const b = e.target.closest?.('.wx-host [data-wxa]');
    if (b) { const def = defFor(b); if (def) toolAct(def, b.dataset.wxa, b.closest('.wx-host')); }
  });
  const st = document.createElement('style');
  st.textContent = `.wx-svg { width: 100%; max-height: 460px; background: #fbfbfc; border: 1px solid var(--line, #ddd); border-radius: 6px; user-select: none; touch-action: none; font-family: var(--mono, monospace); }
    .wx-svg.big { max-height: 70vh; } .wx-svg .wx-drag.wx-v { cursor: ew-resize; } .wx-svg .wx-drag.wx-h { cursor: ns-resize; } .wx-svg .wx-drag:hover { fill: #e8590c; }
    .wx-svg .wx-zone { cursor: pointer; } .wx-svg .wx-chain { cursor: pointer; font-weight: 600; } .wx-svg .wx-chain:hover { text-decoration: underline; }
    .wx-tools { margin-top: 6px; font-size: 12px; } .wx-tools .zone input.wx-sizes { min-width: 0; }`;
  document.head.appendChild(st);
}
REGISTRY.onStart.push((A) => A.model.on(() => renderBig()));

register.sq({
  'Wardrobe editor (2D)': 'Redaktori i gardërobës (2D)', 'Open large editor…': 'Hap redaktorin e madh…', 'Add divider': 'Shto ndarëse', Copy: 'Kopjo', Paste: 'Ngjit', Clear: 'Pastro', Remove: 'Hiq',
  'Split side by side': 'Ndaje krah për krah', 'Split one above the other': 'Ndaje njëra mbi tjetrën', Split: 'Ndaje', 'Number of parts': 'Numri i pjesëve', equal: 'të barabarta',
  'Clear sizes, comma separated (empty = equal)': 'Përmasat e lira, të ndara me presje (bosh = të barabarta)', Done: 'Mbaro', Count: 'Numri',
  'Click a zone, divider or shelf to edit it. Drag dividers and shelves; click a ✎ size to type it.': 'Kliko një zonë, ndarëse ose raft për ta ndryshuar. Tërhiq ndarëset dhe raftet; kliko një përmasë ✎ për ta shkruar.',
  'Drag it, or click an orange gap to type the clear distance.': 'Tërhiqe, ose kliko një hapësirë portokalli për të shkruar largësinë e lirë.',
  'Drag it; the neighbours share the difference. Removing it merges the two neighbours (the lower / left contents stay).': 'Tërhiqe; fqinjët ndajnë diferencën. Heqja i bashkon dy fqinjët (mbetet përmbajtja e poshtme / e majtë).',
  'Remove divider': 'Hiq ndarësen', 'Remove fixed shelf': 'Hiq raftin fiks', 'Remove shelf': 'Hiq raftin', 'Zone contents copied.': 'Përmbajtja e zonës u kopjua.', 'Nothing to copy.': 'Asgjë për të kopjuar.',
  'Overall width (mm)': 'Gjerësia e përgjithshme (mm)', 'Overall height (mm)': 'Lartësia e përgjithshme (mm)', 'Clear width (mm)': 'Gjerësia e lirë (mm)', 'Clear height (mm)': 'Lartësia e lirë (mm)', 'Clear gap (mm)': 'Hapësira e lirë (mm)',
  'A section needs at least one zone.': 'Një seksion ka nevojë për të paktën një zonë.', 'This zone is too narrow for a divider (two parts of at least 150 mm).': 'Kjo zonë është shumë e ngushtë për një ndarëse (dy pjesë të paktën 150 mm).',
});
