// Shop drawings (pure SVG sheet builders over built units; the drawing set assembles them, see
// js/ui/drawings.js):
//   • unit shop drawing — fixed grid: header, front / section / top views with dimension chains,
//     exploded isometric with part numbers, one card per part (size, material, edges, Code-128
//     barcode), hardware list and notes; continuation sheets carry the remaining cards
//   • wardrobe sheets — facade + interior with zone contents and dimension chains (overall, section
//     clear widths, zone clear heights, shelf gaps), side section, zone and element tables
//   • radius sheet — plan, front, side, radius detail (incl. the 4 mm gap), development of the curved
//     part, segment / bending table and pre-production checks
//   • exploded isometric sheets — four units per sheet with a numbered legend
// A unit is { pos, def, data, name, qty } (data = buildDef result). Each builder returns
// [{ title, inner, scale }]; the caller numbers the sheets and wraps them with sheet().

import { register, REGISTRY } from '../core/registry.js';
import { TYPES } from '../core/cabinet.js';
import { materialName } from '../core/materials.js';
import { code128SVG, code128Bars, barcodeBase } from '../production/barcode.js';
import { wardrobeLayout, ZONE_KINDS } from './wardrobe.js';
import { explodeOffsets } from './exploded.js';
import {
  PAGE, UNIT_SCALES, esc, f1, trunc, banded, T, rectP, lineP, polyP, dim, table,
  viewShapes, shapeBounds, shapesSVG, isoShapes, fit, roleClass,
} from './drawkit.js';

const R = Math.round;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = (n, d = 0) => Number(n).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
export const typeLabel = (S) => REGISTRY.cabinetTypes[S?.type]?.label || TYPES[S?.type]?.label || 'Unit';
export const isWardrobe = (def) => def?.kind === 'cabinet' && def.spec?.type === 'wardrobeX';
export const RADIUS_TYPES = new Set(['radiusUnit', 'radiusShelf', 'radiusPanel', 'radiusFront']);
export const isRadius = (def) => def?.kind === 'cabinet' && RADIUS_TYPES.has(def.spec?.type);
const frame = (x, y, w, h, cap) => rectP(x, y, w, h, 'frame') + (cap ? T(x + 1.5, y + 3.4, cap, 2.2, 'start', 'font-weight="600"') : '');
function wrap(s, n) {
  const out = [];
  for (const para of String(s).split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/)) { if ((line + ' ' + w).trim().length > n && line) { out.push(line); line = w; } else line = (line + ' ' + w).trim(); }
    if (line) out.push(line);
  }
  return out;
}
export const applianceName = (label) => { const s = String(label || '').replace(/^Built-in\s+/i, '').replace(/\s*door$/i, ''); return s.charAt(0).toUpperCase() + s.slice(1); };
const isFrontish = (p) => p.tag === 'Fronts' || ['Front', 'Glass', 'GlassFrame', 'Handle'].includes(p.role);

// ---------------------------------------------------------------- view annotations
/** Door swing marks (apex on the hinge side) and appliance symbols for a front view. */
function frontMarks(shapes, movers, P) {
  const mv = new Map((movers || []).map((m) => [m.id, m]));
  let g = '';
  for (const s of shapes) {
    if (!s.pts) continue;
    const xs = s.pts.map((q) => q[0]), zs = s.pts.map((q) => q[1]);
    const u0 = Math.min(...xs), u1 = Math.max(...xs), v0 = Math.min(...zs), v1 = Math.max(...zs);
    const p = s.p, m = p.mover && mv.get(p.mover);
    if (p.role === 'Front' && m && (m.type === 'door' || m.type === 'flap') && !p.seg) {
      const tl = P([u0, v1]), br = P([u1, v0]), my = (tl[1] + br[1]) / 2;
      const left = m.type === 'door' && Math.abs(m.pivot[0] - u0) < Math.abs(m.pivot[0] - u1);
      const pts = m.type === 'flap' ? [[tl[0], br[1]], [(tl[0] + br[0]) / 2, tl[1]], [br[0], br[1]]] : left ? [[br[0], tl[1]], [tl[0], my], [br[0], br[1]]] : [[tl[0], tl[1]], [br[0], my], [tl[0], br[1]]];
      g += `<polyline points="${pts.map((q) => q.map(f1).join(',')).join(' ')}" class="sw"/>`;
    }
    if (p.role === 'Appliance' && /-DOOR$/.test(p.code || '') && u1 - u0 > 150 && v1 - v0 > 150) {
      const a = P([u0 + (u1 - u0) * 0.14, v1 - (v1 - v0) * 0.18]), b = P([u1 - (u1 - u0) * 0.14, v0 + (v1 - v0) * 0.14]);
      g += rectP(a[0], a[1], b[0] - a[0], b[1] - a[1], 'sym', 'rx="0.8"');
      g += T((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.7, applianceName(p.label), 1.7, 'middle', 'class="mute"');
    }
  }
  return g;
}
/** Chain of unique non-overlapping ranges. */
function ranges(list, minLen = 20) {
  const u = [...new Map(list.filter(([a, b]) => b - a >= minLen).map(([a, b]) => [`${R(a)}|${R(b)}`, [a, b]])).values()].sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const r of u) if (!out.length || r[0] >= out.at(-1)[1] - 1) out.push(r);
  return out;
}
const vr = (s) => { const v = s.pts ? s.pts.map((q) => q[1]) : [s.c[1] - s.r, s.c[1] + s.r]; return [Math.min(...v), Math.max(...v)]; };
const ur = (s) => { const u = s.pts ? s.pts.map((q) => q[0]) : [s.c[0] - s.r, s.c[0] + s.r]; return [Math.min(...u), Math.max(...u)]; };

/** Section plane for the side view: middle of the unit, moved off a divider / side standing there. */
function sectionX(prims, W) {
  let x = W / 2;
  for (let k = 0; k < 4; k++) {
    const hit = prims.find((p) => p.t === 'box' && !p.pos && /^(Divider|Side)/.test(p.role) && p.min[0] <= x && p.min[0] + p.size[0] >= x);
    if (!hit) break;
    x = hit.min[0] + hit.size[0] + Math.min(60, W * 0.1);
  }
  return Math.min(x, W - 1);
}

/** Front, section and top view of a unit at one common scale, each in its own frame. */
function unitViews(u, fr) {
  const prims = u.data.prims, S = u.def.spec || {};
  const W = S.w || 600, xc = sectionX(prims, W);
  const front = viewShapes(prims, 'front'), side = viewShapes(prims, 'side', { clipX: xc }), top = viewShapes(prims, 'top');
  const bF = shapeBounds(front), bS = shapeBounds(side), bT = shapeBounds(top);
  const av = { front: [fr.front[2] - 21, fr.front[3] - 21], side: [fr.side[2] - 14, fr.side[3] - 21], top: [fr.top[2] - 13, fr.top[3] - 18] };
  const vmin = Math.min(bF.v0, bS.v0), vmax = Math.max(bF.v1, bS.v1);
  const sc = UNIT_SCALES.find((s) => (bF.u1 - bF.u0) / s <= av.front[0] && (vmax - vmin) / s <= av.front[1] && (bS.u1 - bS.u0) / s <= av.side[0] && (bT.u1 - bT.u0) / s <= av.top[0] && (bT.v1 - bT.v0) / s <= av.top[1]) || UNIT_SCALES.at(-1);
  const map = (b, f, padL, padT, a, v0 = b.v0, v1 = b.v1) => {
    const ox = f[0] + padL + (a[0] - (b.u1 - b.u0) / sc) / 2, oy = f[1] + padT + (a[1] - (v1 - v0) / sc) / 2;
    return ([x, y]) => [ox + (x - b.u0) / sc, oy + (v1 - y) / sc];
  };
  const PF = map(bF, fr.front, 8, 10, av.front, vmin, vmax), PS = map(bS, fr.side, 3, 10, av.side, vmin, vmax), PT = map(bT, fr.top, 3, 8, av.top);
  let g = frame(...fr.front, 'Front view') + frame(...fr.side, `Section A–A (x = ${R(xc)})`) + frame(...fr.top, 'Top view');
  // front
  g += shapesSVG(front, PF) + frontMarks(front, u.data.movers, PF);
  const z0 = S.plinth || 0, H = S.h || bF.v1, D = S.d || bS.u1;
  g += dim(PF([0, bF.v0]), PF([W, bF.v0]), 4.5, `${R(W)}`, 2);
  if (bF.u0 < -1 || bF.u1 > W + 1) g += dim(PF([bF.u0, bF.v0]), PF([bF.u1, bF.v0]), 8.5, `${R(bF.u1 - bF.u0)}`, 2);
  const lv = [...new Set([bF.v0, z0, z0 + H, bF.v1].map(R))].sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1] > 10);
  for (let i = 1; i < lv.length; i++) g += dim(PF([bF.u1, lv[i - 1]]), PF([bF.u1, lv[i]]), 3.5, `${lv[i] - lv[i - 1]}`, 1.8);
  if (lv.length > 2) g += dim(PF([bF.u1, lv[0]]), PF([bF.u1, lv.at(-1)]), 8, `${lv.at(-1) - lv[0]}`, 1.8);
  const fronts = front.filter((s) => s.p.role === 'Front' && s.pts);
  for (const [a, b] of ranges(fronts.map(vr))) g += dim(PF([bF.u0, a]), PF([bF.u0, b]), -3, `${R(b - a)}`, 1.7, 'cb');
  const rows = new Map();
  for (const s of fronts) { const k = vr(s).map(R).join('|'); rows.set(k, [...(rows.get(k) || []), ur(s)]); }
  const row = [...rows.values()].sort((a, b) => b.length - a.length)[0];
  if (row && ranges(row).length > 1) for (const [a, b] of ranges(row)) g += dim(PF([a, bF.v1]), PF([b, bF.v1]), -3, `${R(b - a)}`, 1.7, 'cb');
  // section
  g += shapesSVG(side, PS);
  g += dim(PS([0, bS.v0]), PS([D, bS.v0]), 4.5, `${R(D)}`, 2);
  if (bS.u0 < -1 || bS.u1 > D + 1) g += dim(PS([bS.u0, bS.v0]), PS([bS.u1, bS.v0]), 8.5, `${R(bS.u1 - bS.u0)}`, 2);
  const boards = side.filter((s) => s.cut && /^(Bottom|Top|Shelf|FixedShelf|Rail)$/.test(s.p.role)).map(vr).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < boards.length; i++) { const a = boards[i - 1][1], b = boards[i][0]; if (b - a > 25) g += dim(PS([bS.u1, a]), PS([bS.u1, b]), 3, `${R(b - a)}`, 1.6, 'cg'); }
  // top
  g += shapesSVG(top, PT);
  g += dim(PT([0, bT.v0]), PT([W, bT.v0]), 4, `${R(W)}`, 2);
  g += dim(PT([bT.u1, bT.v0]), PT([bT.u1, bT.v1]), 4, `${R(bT.v1 - bT.v0)}`, 2);
  return { svg: g, sc };
}

/** Exploded isometric of a unit fitted into a box; numbers the first parts of `parts` (1-based). */
function explodedIso(u, x, y, w, h, parts = [], maxNo = 12) {
  const prims = u.data.prims, off = explodeOffsets(prims);
  const iso = isoShapes(prims, { off });
  const { P, sc } = fit(iso.bounds, x, y, w, h);
  let g = iso.svg(P, Math.min(0.12, 30 / sc));
  const byCode = new Map(iso.items.map((it) => [it.p.code, it]));
  parts.slice(0, maxNo).forEach((p, k) => {
    const it = (p.codes || [p.code]).map((c) => byCode.get(c)).find(Boolean);
    if (!it) return;
    const c = P(it.c);
    g += `<circle cx="${f1(c[0])}" cy="${f1(c[1])}" r="1.6" fill="#fff" stroke="#0f6e6a" stroke-width="0.22"/>${T(c[0], c[1] + 0.65, k + 1, 1.8, 'middle', 'class="lbl" font-weight="700"')}`;
  });
  return g;
}

// ---------------------------------------------------------------- panel cards
function edgeBox(p, x, y, w, h) {
  const L = Math.max(1, p.L), Wd = Math.max(1, p.W);
  let rw = w, rh = (w * Wd) / L;
  if (rh > h) { rh = h; rw = (h * L) / Wd; }
  const rx = x + (w - rw) / 2, ry = y + (h - rh) / 2, e = p.edges || {};
  let g = '';
  if (p.polygon?.length >= 3) {
    const xs = p.polygon.map((q) => q[0]), zs = p.polygon.map((q) => q[1]);
    const pw = Math.max(1, Math.max(...xs) - Math.min(...xs)), ph = Math.max(1, Math.max(...zs) - Math.min(...zs)), k = Math.min(w / pw, h / ph);
    const ox = x + (w - pw * k) / 2, oy = y + (h + ph * k) / 2;
    return polyP(p.polygon.map(([a, b]) => [ox + (a - Math.min(...xs)) * k, oy - (b - Math.min(...zs)) * k]), 'p', 'fill="#f7f4ee"');
  }
  g += rectP(rx, ry, rw, rh, 'p', 'fill="#f7f4ee" stroke="#999"');
  const E = (on, x1, y1, x2, y2) => (on ? lineP(x1, y1, x2, y2, '', 'stroke="#c2410c" stroke-width="0.7"') : '');
  g += E(banded(e.L1), rx, ry + rh, rx + rw, ry + rh) + E(banded(e.L2), rx, ry, rx + rw, ry) + E(banded(e.W1), rx, ry, rx, ry + rh) + E(banded(e.W2), rx + rw, ry, rx + rw, ry + rh);
  return g;
}
function card(x, y, w, h, p, k, code) {
  let g = rectP(x, y, w, h, 'thin');
  g += `<circle cx="${f1(x + 2.6)}" cy="${f1(y + 2.6)}" r="1.8" fill="#fff" stroke="#0f6e6a" stroke-width="0.22"/>${T(x + 2.6, y + 3.25, k, 1.8, 'middle', 'class="lbl" font-weight="700"')}`;
  g += T(x + 5.2, y + 3.4, trunc(p.name, Math.floor((w - 12) / 1.05)), 1.95, 'start', 'font-weight="600"');
  g += T(x + w - 1.2, y + 3.4, `×${p.qty}`, 2.1, 'end', 'font-weight="700"');
  g += T(x + 1.5, y + 6.4, trunc((p.codes || [p.code]).join(', '), Math.floor(w / 0.8)), 1.4, 'start', 'class="mute"');
  g += T(x + 1.5, y + 10, `${p.L} × ${p.W} × ${p.T}`, 2.7, 'start', 'font-weight="700"');
  g += T(x + 1.5, y + 13, trunc(materialName(p.mat), Math.floor(w / 0.85)), 1.55);
  g += edgeBox(p, x + 1.5, y + 14.4, 18, 8.6);
  const e = p.edges || {};
  ['L1', 'L2', 'W1', 'W2'].forEach((key, i) => { g += T(x + 21.5, y + 16 + i * 2.1, `${key} ${banded(e[key]) ? e[key] : '—'}`, 1.45, 'start', banded(e[key]) ? 'fill="#c2410c"' : 'class="mute"'); });
  if (p.angle) g += T(x + w - 1.2, y + 16, `∠ ${p.angle}°`, 1.45, 'end');
  const mods = code128Bars(code).width, bw = w - 4, bh = 3.6;
  g += `<g transform="translate(${f1(x + 2)} ${f1(y + h - 6.4)})">${code128SVG(code, { h: bh, m: bw / mods })}</g>`;
  g += T(x + w / 2, y + h - 1.1, code, 1.4, 'middle');
  return g;
}
const CARD = { cols: 6, w: 45.2, h: 32.4, gap: 1.16 };
function cards(list, x0, y0, rows, start, barcode) {
  let g = '';
  list.forEach((p, i) => {
    const r = Math.floor(i / CARD.cols), c = i % CARD.cols;
    if (r >= rows) return;
    g += card(x0 + c * (CARD.w + CARD.gap), y0 + r * (CARD.h + 1.6), CARD.w, CARD.h, p, start + i + 1, barcode(p));
  });
  return g;
}

// ---------------------------------------------------------------- unit shop drawing
export function shopSheets(u, { project = 'Project' } = {}) {
  const S = u.def.spec || {}, parts = u.data.parts || [];
  const barcode = (p) => barcodeBase(project, u.pos, u.name, p.code);
  const title = `Shop drawing · P${u.pos} ${trunc(u.name, 28)}`;
  const head = (cont) => {
    let g = T(12, 16, `P${u.pos} · ${u.name}${cont ? ' (continued)' : ''}`, 4, 'start', 'font-weight="700"');
    g += T(12, 19.6, `${typeLabel(S)} · ${R(S.w)} × ${R(S.h)} × ${R(S.d)} mm${S.plinth ? ` · plinth ${R(S.plinth)}` : ''}${S.mountZ != null ? ` · mounted at ${R(S.mountZ)}` : ''} · carcass ${materialName(S.mat?.body)} · fronts ${materialName(S.mat?.front)}`, 2, 'start', 'class="mute"');
    g += T(287, 16, `${parts.reduce((a, p) => a + p.qty, 0)} parts · ${u.qty > 1 ? `${u.qty}× in project` : '1× in project'}`, 2.4, 'end');
    return g;
  };
  const fr = { front: [10, 21, 84, 79], side: [96, 21, 56, 79], top: [154, 21, 58, 79], iso: [214, 21, 73, 79] };
  const V = unitViews(u, fr);
  let g = head(false) + V.svg + frame(...fr.iso, 'Exploded view') + explodedIso(u, fr.iso[0] + 2, fr.iso[1] + 6, fr.iso[2] - 4, fr.iso[3] - 8, parts);
  const first = 12;
  g += cards(parts.slice(0, first), 10, 102, 2, 0, barcode);
  // hardware + notes along the bottom (the title block sits on the right)
  const hw = u.data.hardware || [];
  g += frame(10, 172, 78, 28, 'Hardware');
  hw.slice(0, 6).forEach((h, i) => { g += T(11.5, 179 + i * 3.4, `${fmt(h.qty, h.qty % 1 ? 2 : 0)} ${h.unit || 'pcs'}`, 1.8) + T(23, 179 + i * 3.4, trunc(`${h.name} · ${h.code}`, 58), 1.8); });
  if (hw.length > 6) g += T(86.5, 198.6, `+${hw.length - 6} more in the hardware list`, 1.6, 'end', 'class="mute"');
  if (!hw.length) g += T(11.5, 179, 'No hardware.', 1.8, 'start', 'class="mute"');
  g += frame(90, 172, 75, 28, 'Notes');
  const notes = [...(u.data.notes || []), 'Part numbers match the exploded view; barcodes match the panel labels.'];
  wrap(notes.map((n) => `• ${n}`).join('\n'), 68).slice(0, 7).forEach((l, i) => { g += T(91.5, 179 + i * 3, l, 1.7); });
  const out = [{ title, inner: g, scale: V.sc }];
  // continuation sheets: 4 rows of cards
  for (let i = first; i < parts.length; i += 24) {
    out.push({ title: `${title} · parts ${i + 1}–${Math.min(parts.length, i + 24)}`, inner: head(true) + cards(parts.slice(i, i + 24), 10, 23, 4, i, barcode), scale: '—' });
  }
  return out;
}

// ---------------------------------------------------------------- wardrobe sheets (facade + interior, section, tables)
const ZONE_LABEL = Object.fromEntries(ZONE_KINDS);
function zoneText(z, prims, id) {
  const count = (re) => prims.filter((p) => re.test(p.code || '')).length;
  if (z.kind === 'shelves') { const n = count(new RegExp(`^SH-${id}-\\d+$`)); return `${n} shel${n === 1 ? 'f' : 'ves'}`; }
  if (z.kind === 'drawers') { const n = count(new RegExp(`^IDR-${id}-\\d+-F$`)); return `${n} inner drawer${n === 1 ? '' : 's'}`; }
  if (z.kind === 'shoes') { const n = count(new RegExp(`^SHOE-${id}-\\d+$`)); return `${n} shoe shel${n === 1 ? 'f' : 'ves'}`; }
  return ZONE_LABEL[z.kind] || z.kind;
}
export function wardrobeSheets(u, { project = 'Project' } = {}) {
  const S = u.def.spec, L = wardrobeLayout(S), prims = u.data.prims, movers = u.data.movers;
  const dx = L.inside ? L.fl : 0, { W, H, D, t, z0, secs } = L, top = z0 + H;
  const facade = viewShapes(prims, 'front');
  const interior = viewShapes(prims, 'front', { filter: (p) => !(isFrontish(p) && !/^IDR-/.test(p.code || '')) && !/^(TRACK|SLIDE)-/.test(p.code || '') });
  const b = shapeBounds(facade);
  const aw = 104, ah = 120;
  const sc = UNIT_SCALES.find((s) => (b.u1 - b.u0) / s <= aw && (b.v1 - b.v0) / s <= ah) || UNIT_SCALES.at(-1);
  const at = (x0) => { const ox = x0 + 13 + (aw - (b.u1 - b.u0) / sc) / 2, oy = 35 + (ah - (b.v1 - b.v0) / sc) / 2; return ([x, y]) => [ox + (x - b.u0) / sc, oy + (b.v1 - y) / sc]; };
  const PA = at(10), PB = at(150);
  let g = T(12, 16, `P${u.pos} · ${u.name}`, 4, 'start', 'font-weight="700"');
  g += T(12, 19.6, `Wardrobe ${R(L.Wtot + (L.inside ? 0 : L.fl + L.fr))} × ${R(z0 + (L.inside ? L.Htot : H + L.ftop))} × ${R(D)} mm · ${secs.length} section${secs.length > 1 ? 's' : ''} · ${{ hinged: 'hinged doors', sliding: 'sliding doors', glass: 'aluminium glass doors', none: 'open (no doors)' }[S.doorSystem] || 'hinged doors'} · clear depth ${R(D - L.bt)}`, 2, 'start', 'class="mute"');
  g += frame(10, 21, 135, 150, 'Facade — doors') + frame(147, 21, 140, 150, 'Interior — zones and clear sizes');
  // facade
  g += shapesSVG(facade, PA) + frontMarks(facade, movers, PA);
  const leafBox = new Map();
  for (const s of facade) if (s.pts && s.p.mover && /^(Front|Glass|GlassFrame)$/.test(s.p.role) && !/^IDR-/.test(s.p.code || '')) { const [a, c] = ur(s), [e, f] = vr(s), o = leafBox.get(s.p.mover); leafBox.set(s.p.mover, o ? [Math.min(o[0], a), Math.max(o[1], c), Math.min(o[2], e), Math.max(o[3], f)] : [a, c, e, f]); }
  const leaves = [...leafBox.values()];
  for (const [a, c] of ranges(leaves.map((q) => [q[0], q[1]]), 50)) g += dim(PA([a, b.v1]), PA([c, b.v1]), -3, `${R(c - a)}`, 1.7, 'cb');
  g += dim(PA([b.u0, b.v0]), PA([b.u1, b.v0]), 5, `${R(b.u1 - b.u0)}`, 2);
  const lev = [...new Set([b.v0, z0, L.zTb != null ? L.zTb + t / 2 : null, top, b.v1].filter((v) => v != null).map(R))].sort((p, q) => p - q).filter((v, i, a) => i === 0 || v - a[i - 1] > 10);
  for (let i = 1; i < lev.length; i++) g += dim(PA([b.u1, lev[i - 1]]), PA([b.u1, lev[i]]), 3.5, `${lev[i] - lev[i - 1]}`, 1.8);
  g += dim(PA([b.u1, lev[0]]), PA([b.u1, lev.at(-1)]), 8.5, `${lev.at(-1) - lev[0]}`, 2);
  for (const [a, c] of ranges(leaves.map((q) => [q[2], q[3]]), 50)) g += dim(PA([b.u0, a]), PA([b.u0, c]), -3, `${R(c - a)}`, 1.7, 'cb');
  // interior
  g += shapesSVG(interior, PB);
  g += dim(PB([dx, top]), PB([dx + W, top]), -9, `${R(W)}`, 2, 'cb');
  for (const s of secs) g += dim(PB([dx + s.a, top]), PB([dx + s.b, top]), -4, `${R(s.cw)}`, 1.8, 'cb');
  g += dim(PB([dx + t, b.v0]), PB([dx + W - t, b.v0]), 5, `clear ${R(W - 2 * t)}`, 1.8);
  const ilev = [...new Set([0, z0, L.zm0, L.zm1, L.zTb != null ? L.zTb + t : null, top - t, top].filter((v) => v != null).map(R))].sort((p, q) => p - q).filter((v, i, a) => i === 0 || v - a[i - 1] > 8);
  for (let i = 1; i < ilev.length; i++) g += dim(PB([dx + W, ilev[i - 1]]), PB([dx + W, ilev[i]]), 3.5, `${ilev[i] - ilev[i - 1]}`, 1.7);
  for (const s of secs) for (const z of s.zones) {
    const id = `${s.k + 1}-${z.j + 1}`;
    g += dim(PB([dx + s.a, z.za]), PB([dx + s.a, z.zb]), 2.4, `${R(z.h)}`, 1.6, 'cg');
    if (z.kind === 'shelves') {
      const sh = prims.filter((p) => new RegExp(`^SH-${id}-\\d+$`).test(p.code)).map((p) => [p.min[2], p.min[2] + p.size[2]]).sort((p, q) => p[0] - q[0]);
      let zc = z.za;
      for (const [a, c] of [...sh, [z.zb, z.zb]]) { if (a - zc > 30) g += dim(PB([dx + s.b, zc]), PB([dx + s.b, a]), -2.4, `${R(a - zc)}`, 1.5, 'co'); zc = c; }
    }
    const c = PB([dx + (s.a + s.b) / 2, (z.za + z.zb) / 2]), txt = zoneText(z, prims, id), sz = `${R(s.cw)} × ${R(z.h)}`;
    const tw = Math.max(txt.length, sz.length) * 0.95 + 2;
    if ((s.cw / sc) > 9 && z.h / sc > 6) g += `<rect x="${f1(c[0] - tw / 2)}" y="${f1(c[1] - 3)}" width="${f1(tw)}" height="5.6" rx="0.6" fill="#fff" fill-opacity="0.88" stroke="#087b57" stroke-width="0.1"/>${T(c[0], c[1] - 0.4, txt, 1.8, 'middle', 'font-weight="600"')}${T(c[0], c[1] + 2, sz, 1.6, 'middle', 'class="mute"')}`;
  }
  const out = [{ title: `Wardrobe · P${u.pos} ${trunc(u.name, 26)}`, inner: g, scale: sc }];

  // sheet 2: side section + tables
  const s0 = secs.reduce((a, s) => (s.zones.length > a.zones.length ? s : a), secs[0]);
  const xc = dx + (s0.a + s0.b) / 2, side = viewShapes(prims, 'side', { clipX: xc }), bs = shapeBounds(side);
  const ssc = UNIT_SCALES.find((s) => (bs.u1 - bs.u0) / s <= 64 && (bs.v1 - bs.v0) / s <= 132) || UNIT_SCALES.at(-1);
  const ox = 22 + (64 - (bs.u1 - bs.u0) / ssc) / 2, oy = 30 + (132 - (bs.v1 - bs.v0) / ssc) / 2;
  const PS = ([x, y]) => [ox + (x - bs.u0) / ssc, oy + (bs.v1 - y) / ssc];
  let h = T(12, 16, `P${u.pos} · ${u.name} — section, zones and elements`, 4, 'start', 'font-weight="700"');
  h += frame(10, 21, 92, 150, `Section through section ${s0.k + 1} · 1:${ssc}`) + shapesSVG(side, PS);
  h += dim(PS([0, bs.v0]), PS([D, bs.v0]), 5, `${R(D)}`, 2);
  h += dim(PS([bs.u1, z0]), PS([bs.u1, top]), 9, `${R(H)}`, 2);
  for (const z of s0.zones) h += dim(PS([bs.u1, z.za]), PS([bs.u1, z.zb]), 3.5, `${R(z.h)}`, 1.6, 'cg');
  const zrows = [];
  for (const s of secs) for (const z of s.zones) zrows.push([`${s.k + 1}.${z.j + 1}`, ZONE_LABEL[z.kind] || z.kind, zoneText(z, prims, `${s.k + 1}-${z.j + 1}`), R(dx + s.a), R(z.za), R(s.cw), R(z.h), R(D - L.bt)]);
  const ZC = [{ label: 'Zone', w: 12 }, { label: 'Kind', w: 34 }, { label: 'Contents', w: 40 }, { label: 'X', w: 14, align: 'r' }, { label: 'Z', w: 14, align: 'r' }, { label: 'Clear W', w: 18, align: 'r' }, { label: 'Clear H', w: 18, align: 'r' }, { label: 'Depth', w: 15, align: 'r' }];
  h += T(106, 25, 'Zones (clear sizes, X/Z from the unit origin)', 2.4, 'start', 'font-weight="600"');
  const zt = table(106, 27, ZC, zrows.slice(0, 22), { rowH: 4.2, size: 1.9 });
  h += zt.svg;
  if (zrows.length > 22) h += T(106, 29 + zt.h, `+${zrows.length - 22} more zones`, 1.7, 'start', 'class="mute"');
  const cnt = (re) => prims.filter((p) => re.test(p.code || '')).length;
  const els = [['Dividers', cnt(/^DIV-\d+$/)], ['Fixed shelves', cnt(/^FS-/) + cnt(/^TB-FLOOR$/)], ['Shelves', cnt(/^SH-/)], ['Hanging rails', cnt(/^RAIL-/)], ['Inner drawers', cnt(/^IDR-.*-F$/)], ['Shoe shelves', cnt(/^SHOE-[\d-]+$/)], ['Trouser pull-outs', cnt(/^TRS-.*-L$/)], ['Door leaves', cnt(/^(DOOR|TB-FRONT)-[\d-]+$/) + cnt(/^(DOOR|TB-FRONT)-[\d-]+-FL$/)], ['Sliding panels', cnt(/^SLIDE-\d+$/)], ['Fillers', cnt(/^FILL-/)]].filter(([, n]) => n);
  const ey = 31 + zt.h + (zrows.length > 22 ? 3 : 0);
  if (ey < 160) {
    h += T(106, ey, 'Elements', 2.4, 'start', 'font-weight="600"');
    h += table(106, ey + 2, [{ label: 'Element', w: 40 }, { label: 'Qty', w: 14, align: 'r' }], els.slice(0, Math.floor((168 - ey) / 4.2) - 1).map(([k, n]) => [k, n]), { rowH: 4.2, size: 1.9 }).svg;
    const notes = u.data.notes || [];
    if (notes.length) { h += T(164, ey, 'Checks', 2.4, 'start', 'font-weight="600"'); wrap(notes.map((n) => `• ${n}`).join('\n'), 64).slice(0, Math.floor((170 - ey) / 3)).forEach((l, i) => { h += T(164, ey + 4 + i * 3, l, 1.7); }); }
  }
  out.push({ title: `Wardrobe zones · P${u.pos} ${trunc(u.name, 22)}`, inner: h, scale: ssc });
  return out;
}

// ---------------------------------------------------------------- radius shop drawing
/** Radius geometry, mirroring js/modules/radius.js: radii, arc, and the development (straight | bend | return) of the bent part. */
export function radiusInfo(S) {
  const n = clamp(Math.round(S.seg || 24), 6, 48), t = S.t || 18, ft = S.ft || 18, W = S.w, D = S.d, H = S.h, z0 = S.plinth || 0;
  let r, ri, kind, segs = null, blankH = H;
  if (S.type === 'radiusUnit') {
    const fixed = S.rmode === 'fixed', xs = S.gaps?.side ?? 2, yF0 = -(ft + 2);
    r = clamp(S.radius ?? 250, ft + 2 + 40, Math.min(W - 2 * t - 20, D - 40));
    const C = [W - r, yF0 + r], arc = (Math.PI * r) / 2;
    ri = fixed ? r - t : r - ft;
    kind = fixed ? 'Bent side, square door' : 'Curved front';
    if (fixed) { const ret = clamp(S.ret || 0, 0, C[0] - xs - 100); segs = [['straight', D - C[1]], ['bend', arc], ['return', ret]]; }
    else { segs = [['straight', C[0] - xs], ['bend', arc]]; blankH = H - (S.gaps?.top ?? 2) - (S.gaps?.bottom ?? 2); }
  } else if (S.type === 'radiusShelf') { r = W; ri = clamp(S.rin || 0, 0, W - 80); kind = 'Quarter-round shelves'; }
  else if (S.type === 'radiusPanel') {
    r = clamp(S.radius ?? 150, t + 10, Math.min(W, D) - 1); ri = r - t; kind = 'Bent end panel';
    segs = [['straight', D - r], ['bend', (Math.PI * r) / 2], ['return', W - r]]; blankH = z0 + H;
  } else { r = clamp(S.radius ?? 100, 1, Math.min(W, H) / 2); ri = 0; kind = 'Rounded corners'; }
  const segA = 90 / n, dev = segs ? segs.reduce((a, [, l]) => a + l, 0) : null;
  return { n, r, ri, kind, dev, segs, blankH, t, ft, arc: (Math.PI * r) / 2, arcIn: (Math.PI * Math.max(ri, 0)) / 2, chord: Math.SQRT2 * r, segA, segChord: 2 * r * Math.sin((segA / 2) * Math.PI / 180), segArc: (Math.PI * r) / (2 * n) };
}
export function radiusSheets(u) {
  const S = u.def.spec, prims = u.data.prims, parts = u.data.parts || [], I = radiusInfo(S);
  const left = S.corner === 'left';
  let g = T(12, 16, `P${u.pos} · ${u.name} — radius shop drawing`, 4, 'start', 'font-weight="700"');
  g += T(12, 19.6, `${typeLabel(S)} · ${I.kind} · R${R(I.r)}${I.ri > 0 ? ` / inner R${R(I.ri)}` : ''} · ${I.n} segments per 90°${left ? ' · left-hand' : ''}`, 2, 'start', 'class="mute"');
  // 01 plan, 02 front, 03 side
  const views = [['01 Plan', 'top', [10, 21, 86, 74]], ['02 Front', 'front', [98, 21, 66, 74]], ['03 Side', 'side', [166, 21, 48, 74]]];
  const sh = views.map(([, v]) => viewShapes(prims, v, v === 'side' ? { clipX: S.w / 2 } : {}));
  const bs = sh.map(shapeBounds);
  const sc = UNIT_SCALES.find((s) => views.every(([, , f], i) => (bs[i].u1 - bs[i].u0) / s <= f[2] - 14 && (bs[i].v1 - bs[i].v0) / s <= f[3] - 16)) || UNIT_SCALES.at(-1);
  views.forEach(([cap, v], i) => {
    const f = views[i][2], b = bs[i];
    const ox = f[0] + 3 + (f[2] - 14 - (b.u1 - b.u0) / sc) / 2, oy = f[1] + 7 + (f[3] - 16 - (b.v1 - b.v0) / sc) / 2;
    const P = ([x, y]) => [ox + (x - b.u0) / sc, oy + (b.v1 - y) / sc];
    g += frame(...f, `${cap} · 1:${sc}`) + shapesSVG(sh[i], P) + (v === 'front' ? frontMarks(sh[i], u.data.movers, P) : '');
    g += dim(P([b.u0, b.v0]), P([b.u1, b.v0]), 4, `${R(b.u1 - b.u0)}`, 1.8);
    g += dim(P([b.u1, b.v0]), P([b.u1, b.v1]), 4, `${R(b.v1 - b.v0)}`, 1.8);
    if (v === 'top' && S.type !== 'radiusFront') {
      // radius leader from the centre of the curve
      const W = S.w, yF0 = S.type === 'radiusUnit' ? -(I.ft + 2) : 0;
      const C = S.type === 'radiusUnit' ? [W - I.r, yF0 + I.r] : S.type === 'radiusShelf' ? [0, S.w] : [W - I.r, I.r];
      const cx = left ? W - C[0] : C[0], dir = S.type === 'radiusShelf' ? (left ? -1 : 1) : (left ? -1 : 1);
      const a = -45 * Math.PI / 180, e = [cx + dir * I.r * Math.cos(a), C[1] + I.r * Math.sin(a)];
      const pc = P([cx, C[1]]), pe = P(e);
      g += `<circle cx="${f1(pc[0])}" cy="${f1(pc[1])}" r="0.5" fill="#c07812"/>${lineP(pc[0], pc[1], pe[0], pe[1], '', 'stroke="#c07812" stroke-width="0.18"')}${T((pc[0] + pe[0]) / 2 + 1, (pc[1] + pe[1]) / 2, `R${R(I.r)}`, 1.9, 'start', 'fill="#c07812" font-weight="600"')}`;
    }
  });
  // 04 detail — the radius at a larger scale (plus the 4 mm gap of the curved front)
  const df = [216, 21, 71, 74];
  g += frame(...df, '04 Detail A — radius');
  {
    const r = I.r, ri = Math.max(0, I.ri), ext = r * 1.25, k = Math.min((df[2] - 16) / ext, (df[3] - 18) / ext);
    const o = [df[0] + 6, df[1] + 8]; // arc centre at top-left, quarter towards bottom-right
    const A = (rad, deg) => [o[0] + rad * k * Math.cos(deg * Math.PI / 180), o[1] + rad * k * Math.sin(deg * Math.PI / 180)];
    const arc = (rad) => { const a = A(rad, 90), b = A(rad, 0); return `<path d="M${f1(a[0])} ${f1(a[1])} A${f1(rad * k)} ${f1(rad * k)} 0 0 0 ${f1(b[0])} ${f1(b[1])}" class="thin" stroke-width="0.3"/>`; };
    g += arc(r) + (ri > 0.5 ? arc(ri) : '');
    for (let s = 0; s <= I.n; s++) { const p1 = A(ri, (90 * s) / I.n), p2 = A(r, (90 * s) / I.n); g += lineP(p1[0], p1[1], p2[0], p2[1], 'cell'); }
    const c1 = A(r, 90), c2 = A(r, 0);
    g += lineP(c1[0], c1[1], c2[0], c2[1], 'sw') + T((c1[0] + c2[0]) / 2 + 1.5, (c1[1] + c2[1]) / 2 - 1, `chord ${R(I.chord)}`, 1.6, 'start', 'class="mute"');
    const e = A(r, 45);
    g += `<circle cx="${f1(o[0])}" cy="${f1(o[1])}" r="0.5" fill="#c07812"/>${lineP(o[0], o[1], e[0], e[1], '', 'stroke="#c07812" stroke-width="0.18"')}`;
    g += T(e[0] + 1, e[1] + 2.5, `R${R(r)}${ri > 0.5 ? ` / R${R(ri)}` : ''}`, 1.9, 'start', 'fill="#c07812" font-weight="600"');
    if (S.type === 'radiusUnit' && S.rmode !== 'fixed') {
      const end = A(r, 0), gap = Math.max(1.2, 4 * k);
      g += rectP(end[0] - (I.t * k), end[1] + gap, I.t * k, 12, 'cut');
      g += dim([end[0] - I.t * k, end[1]], [end[0] - I.t * k, end[1] + gap], -2, '4', 1.6, 'co');
      g += T(end[0] - I.t * k - 4, end[1] + gap + 8, 'side starts 4 mm after the curve', 1.5, 'end', 'class="mute"');
    }
  }
  // 05 development of the curved part
  const vf = [10, 97, 154, 73];
  g += frame(...vf, '05 Development — blank for bending');
  if (I.dev) {
    const Lr = I.dev, Hh = I.blankH, k = Math.min((vf[2] - 20) / Lr, (vf[3] - 26) / Hh);
    const x0 = vf[0] + 10, y0 = vf[1] + 9, w = Lr * k, h = Hh * k;
    g += rectP(x0, y0, w, h, 'pf');
    let xs = x0;
    for (const [name, len] of left ? [...I.segs].reverse() : I.segs) {
      if (len < 1) continue;
      if (name === 'bend') g += rectP(xs, y0, len * k, h, '', 'fill="#fde9d6" stroke="none"') + T(xs + (len * k) / 2, y0 + h / 2, 'bending zone', 1.8, 'middle', 'fill="#c07812"');
      g += dim([xs, y0 + h], [xs + len * k, y0 + h], 4, `${R(len)}`, 1.7, name === 'bend' ? 'co' : '');
      xs += len * k;
      if (xs < x0 + w - 0.5) g += lineP(xs, y0 - 1, xs, y0 + h + 1, 'sw');
    }
    g += rectP(x0, y0, w, h, 'thin', 'stroke-width="0.3"');
    g += dim([x0, y0 + h], [x0 + w, y0 + h], 9, `${R(Lr)} developed`, 2);
    g += dim([x0 + w, y0 + h], [x0 + w, y0], 4, `${R(Hh)}`, 2);
    g += T(x0, y0 - 2, `Blank ${R(Lr)} × ${R(Hh)} mm${I.t ? ` · thickness ${S.type === 'radiusUnit' && S.rmode !== 'fixed' ? I.ft : I.t}` : ''}`, 2.1, 'start', 'font-weight="600"');
  } else {
    const p = parts.find((q) => /radius|R\d/.test(q.name)) || parts[0];
    wrap(`${I.kind}: boards are cut to the plan contour (CNC). ${p ? `Main part: ${p.name} ${p.L} × ${p.W} × ${p.T}.` : ''} Edge length of the curve ${R(I.arc)} mm per board.`, 90).forEach((l, i) => { g += T(vf[0] + 4, vf[1] + 10 + i * 3.4, l, 2); });
  }
  // spec / segment table
  const rows = [['Outer radius', `R${R(I.r)}`], ['Inner radius', I.ri > 0.5 ? `R${R(I.ri)}` : '—'], ['Arc length (outer)', `${fmt(I.arc, 1)}`], ['Arc length (inner)', I.ri > 0.5 ? fmt(I.arcIn, 1) : '—'], ['Chord √2·R', fmt(I.chord, 1)],
    ['Segments per 90°', I.n], ['Segment angle', `${fmt(I.segA, 2)}°`], ['Segment chord (outer)', fmt(I.segChord, 1)], ['Segment arc (outer)', fmt(I.segArc, 1)]];
  if (I.dev) rows.push(['Developed length', fmt(I.dev, 1)]);
  g += T(166, 100.5, 'Radius & segments', 2.3, 'start', 'font-weight="600"');
  g += table(166, 102, [{ label: 'Value', w: 38 }, { label: 'mm', w: 22, align: 'r' }], rows, { rowH: 3.6, size: 1.75 }).svg;
  // pre-production checks
  const eb = (u.data.hardware || []).find((h) => h.code === 'EB-CURVE');
  const fixed = S.rmode === 'fixed';
  const checks = [
    `Confirm R${R(I.r)} and the unit position on site (template or wall survey).`,
    I.dev ? `Order the bending blank ${R(I.dev)} × ${R(I.blankH)} mm (flexible board or kerfed panel); grain along the length.` : 'Cut the curved boards on CNC from the plan contour; check the template.',
    S.type === 'radiusUnit' ? (fixed ? 'Square door: check the hinge side and the clearance at the bend.' : 'Check the 4 mm gap between the end of the curve and the side.') : 'Dry-fit the curved part against its neighbours before banding.',
    eb ? `Edge banding on curved edges: ${fmt(eb.qty, 2)} m — use flexible edge band.` : 'Curved edges: use flexible edge band.',
    'Hinges and fixings on curved parts: confirm positions with the supplier before drilling.',
  ];
  g += frame(228, 100, 59, 70, 'Checks before production');
  checks.forEach((c, i) => { wrap(`${i + 1}. ${c}`, 58).forEach((l, j) => { g += T(229.5, 107 + i * 12.4 + j * 2.7, l, 1.65); }); });
  // curved parts
  const curved = parts.filter((p) => /radius|R\d|developed|arc/i.test(p.name)).slice(0, 5);
  g += T(12, 175.5, 'Curved parts', 2.3, 'start', 'font-weight="600"');
  g += table(10, 177, [{ label: 'Code', w: 22 }, { label: 'Part', w: 72 }, { label: 'L × W × T', w: 34, align: 'r' }, { label: 'Qty', w: 10, align: 'r' }, { label: 'Material', w: 17 }],
    curved.map((p) => [p.code, p.name, `${p.L} × ${p.W} × ${p.T}`, p.qty, materialName(p.mat)]), { rowH: 3.7, size: 1.7 }).svg;
  return [{ title: `Radius · P${u.pos} ${trunc(u.name, 26)}`, inner: g, scale: sc }];
}

// ---------------------------------------------------------------- angle-cut sheets (sloped / polygon parts)
export const angledParts = (u) => (u.data.parts || []).filter((p) => (p.angle > 0.01 || p.polygon?.length >= 3) && p.shape !== 'SLOPED_STRIP');
/** One card per angled part: true outline with its edge lengths, angles from horizontal and from square, production note. */
export function angleSheets(u) {
  const list = angledParts(u), out = [];
  for (let i = 0; i < list.length; i += 6) {
    let g = T(12, 16, `P${u.pos} · ${u.name} — angle cuts`, 4, 'start', 'font-weight="700"') + T(12, 19.6, 'Outlines in the board plane (true size ratio) · lengths in mm · check the cut angle on the saw before cutting the series.', 2, 'start', 'class="mute"');
    list.slice(i, i + 6).forEach((p, k) => {
      const x = 10 + (k % 3) * 93, y = 22 + Math.floor(k / 3) * 75, w = 91, h = 73;
      g += frame(x, y, w, h) + T(x + 2, y + 4.4, trunc(p.name, 46), 2.3, 'start', 'font-weight="600"') + T(x + w - 2, y + 4.4, `×${p.qty}`, 2.4, 'end', 'font-weight="700"');
      g += T(x + 2, y + 8, `${p.code} · ${p.L} × ${p.W} × ${p.T} · ${materialName(p.mat)}`, 1.7, 'start', 'class="mute"');
      const pts = p.polygon?.length >= 3 ? p.polygon : [[0, 0], [p.L, 0], [p.L, p.W], [0, p.W]];
      const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]), x0 = Math.min(...xs), z0 = Math.min(...zs);
      const bw = Math.max(1, Math.max(...xs) - x0), bh = Math.max(1, Math.max(...zs) - z0), sc = Math.min((w - 24) / bw, (h - 34) / bh);
      const ox = x + 12 + (w - 24 - bw * sc) / 2, oy = y + 13 + (h - 34 + bh * sc) / 2;
      const P = ([a, b]) => [ox + (a - x0) * sc, oy - (b - z0) * sc];
      g += polyP(pts.map(P), 'pf', 'fill="#f7f4ee"');
      // length of every edge, written outside the outline (sloped edges in orange)
      const cx = pts.reduce((a, q) => a + q[0], 0) / pts.length, cz = pts.reduce((a, q) => a + q[1], 0) / pts.length;
      pts.forEach((q, j) => {
        const n = pts[(j + 1) % pts.length], len = Math.hypot(n[0] - q[0], n[1] - q[1]);
        if (len * sc < 4) return;
        const a = P(q), b = P(n), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], c = P([cx, cz]);
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
        const side = (mid[0] - c[0]) * nx + (mid[1] - c[1]) * ny >= 0 ? 1 : -1;
        g += dim(a, b, 3 * side, `${R(len * 10) / 10}`, 1.6, Math.abs(n[0] - q[0]) > 0.5 && Math.abs(n[1] - q[1]) > 0.5 ? 'co' : '');
      });
      const info = [p.shape ? `Shape: ${String(p.shape).toLowerCase().replace(/_/g, ' ')}` : '', p.angle ? `cut ${p.angle}° from horizontal / ${R((90 - p.angle) * 10) / 10}° from square` : '', p.note || ''].filter(Boolean).join(' · ');
      wrap(info, 72).slice(0, 4).forEach((l, j) => { g += T(x + 2, y + h - 11 + j * 2.8, l, 1.7); });
    });
    out.push({ title: `Angle cuts · P${u.pos} ${trunc(u.name, 24)}${list.length > 6 ? ` ${i / 6 + 1}` : ''}`, inner: g, scale: 'True shape, not to scale' });
  }
  return out;
}

// ---------------------------------------------------------------- exploded isometric sheets
export function explodedSheets(units) {
  const out = [];
  for (let i = 0; i < units.length; i += 4) {
    const grp = units.slice(i, i + 4);
    let g = T(12, 16, 'Exploded views', 4, 'start', 'font-weight="700"') + T(12, 19.6, 'Parts pulled apart by role — numbers match the legend and the shop-drawing cards.', 2, 'start', 'class="mute"');
    grp.forEach((u, k) => {
      const x = 10 + (k % 2) * 139, y = 22 + Math.floor(k / 2) * 76, w = 138, h = 75;
      const S = u.def.spec || {}, parts = u.data.parts || [];
      g += frame(x, y, w, h, `P${u.pos} · ${trunc(u.name, 40)}${S.w ? ` · ${R(S.w)}×${R(S.h)}×${R(S.d)}` : ''}`);
      const bottomRight = k === 3;
      g += explodedIso(u, x + 2, y + 6, 84, h - 8, parts);
      const legend = parts.slice(0, bottomRight ? 9 : 12);
      legend.forEach((p, j) => { g += T(x + 88, y + 9 + j * 3.3, `${j + 1}`, 1.8, 'end', 'class="lbl" font-weight="700"') + T(x + 89.5, y + 9 + j * 3.3, trunc(`${p.name} ${p.L}×${p.W} ×${p.qty}`, 30), 1.7); });
      if (parts.length > legend.length) g += T(x + 89.5, y + 9 + legend.length * 3.3, `+${parts.length - legend.length} more parts`, 1.6, 'start', 'class="mute"');
    });
    out.push({ title: `Exploded views ${Math.floor(i / 4) + 1}`, inner: g, scale: 'Not to scale' });
  }
  return out;
}

// ---------------------------------------------------------------- commands (sheets shown like the drawings)
export function showSheets(app, title, pages) {
  if (!pages.length) return app.toast('Nothing to draw yet — add some units first.');
  const body = app.modal(title, `<style id="dw-format"></style><div class="sheets">${pages.map((p, i) => `<div><div class="sheet-head"><span>${esc(p.title)}</span><button class="btn" data-svg="${i}">Download SVG</button></div>${p.svg}</div>`).join('')}</div>`, {
    actions: '<select id="dw-paper" class="btn" title="Paper size for printing"><option value="A4">A4 landscape</option><option value="A3">A3 landscape</option></select><button class="btn primary" id="dw-print">Print / Save as PDF</button>',
  });
  body.onclick = (e) => {
    const b = e.target.closest('[data-svg]');
    if (b) app.download(`profin-${pages[b.dataset.svg].title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`, new Blob([pages[b.dataset.svg].svg], { type: 'image/svg+xml' }));
  };
  const paper = document.querySelector('#dw-paper');
  paper.onchange = () => { document.querySelector('#dw-format').textContent = paper.value === 'A3' ? '@media print{@page{size:A3 landscape;margin:0}.sheet-page{width:420mm;height:297mm}}' : ''; };
  document.querySelector('#dw-print').onclick = () => window.print();
}
const sheetsCmd = (fn, title) => async (app) => {
  const D = await import('../ui/drawings.js');
  const ids = [...app.model.selection];
  showSheets(app, title, D[fn](app.model, app.projectName?.() || 'Project', { ids: ids.length ? ids : null }));
};
register.command('shop-drawings', sheetsCmd('buildShopDrawings', 'Shop drawings'), { menu: 'tools', label: 'Shop drawings (PDF)…', group: 'Production', desc: 'One sheet per unit: views, exploded view, part cards with barcodes, hardware' });
register.command('production-set', sheetsCmd('buildProductionSet', 'Production set'), { menu: 'tools', label: 'Production set (PDF)…', group: 'Production', desc: 'Cover, plan, elevations, shop drawings, cut list, hardware and edge banding in one document' });
REGISTRY.onStart.push(() => {
  if (typeof document === 'undefined') return;
  const anchor = document.querySelector('.menu .dropdown [data-cmd="drawings"]');
  if (!anchor || document.querySelector('.menu .dropdown [data-cmd="production-set"]')) return;
  anchor.insertAdjacentHTML('afterend', '<button data-cmd="shop-drawings">Shop drawings (PDF)</button><button data-cmd="production-set">Production set (PDF)</button>');
});

register.sq({
  'Shop drawings (PDF)…': 'Vizatime punëtorie (PDF)…', 'Shop drawings (PDF)': 'Vizatime punëtorie (PDF)', 'Production set (PDF)…': 'Dosja e prodhimit (PDF)…', 'Production set (PDF)': 'Dosja e prodhimit (PDF)',
  'Shop drawings': 'Vizatime punëtorie', 'Production set': 'Dosja e prodhimit', 'A4 landscape': 'A4 horizontale', 'A3 landscape': 'A3 horizontale', 'Paper size for printing': 'Madhësia e letrës për shtyp',
  'One sheet per unit: views, exploded view, part cards with barcodes, hardware': 'Një fletë për element: pamjet, pamja e shpërthyer, kartela pjesësh me barkod, aksesorët',
  'Cover, plan, elevations, shop drawings, cut list, hardware and edge banding in one document': 'Kopertina, plani, pamjet, vizatimet e punëtorisë, lista e prerjes, aksesorët dhe kantimi në një dokument',
  'Nothing to draw yet — add some units first.': 'Ende s’ka çfarë të vizatohet — shto disa elemente.',
  'Front view': 'Pamja ballore', 'Top view': 'Pamja nga lart', 'Exploded view': 'Pamje e shpërthyer', Hardware: 'Aksesorët', Notes: 'Shënime', 'Exploded views': 'Pamje të shpërthyera',
  'Facade — doors': 'Fasada — dyert', 'Interior — zones and clear sizes': 'Brendësia — zonat dhe masat e lira', Zones: 'Zonat', Elements: 'Elementet', Checks: 'Kontrollet',
  '04 Detail A — radius': '04 Detaji A — rrezja', '05 Development — blank for bending': '05 Shpalosja — pllaka për lakim', 'Radius & segments': 'Rrezja & segmentet',
  'Checks before production': 'Kontrollet para prodhimit', Cover: 'Kopertina', 'Unit index': 'Lista e elementeve', 'Production notes': 'Shënime prodhimi', Contents: 'Përmbajtja',
  'Assembly order (each unit)': 'Radha e montimit (çdo element)', 'Assembly order and the checks of every unit': 'Radha e montimit dhe kontrollet e çdo elementi', 'No edge banding in this project.': 'Ky projekt nuk ka kantim.',
  'Parts pulled apart by role — numbers match the legend and the shop-drawing cards.': 'Pjesët të ndara sipas rolit — numrat përputhen me legjendën dhe kartelat e vizatimit të punëtorisë.',
  'Part numbers match the exploded view; barcodes match the panel labels.': 'Numrat e pjesëve përputhen me pamjen e shpërthyer; barkodet përputhen me etiketat e paneleve.',
  'Outlines in the board plane (true size ratio) · lengths in mm · check the cut angle on the saw before cutting the series.': 'Konturet në rrafshin e pllakës (raport i vërtetë) · gjatësitë në mm · kontrollo këndin e prerjes në sharrë para serisë.',
  'Zones (clear sizes, X/Z from the unit origin)': 'Zonat (masa të lira, X/Z nga origjina e elementit)', 'side starts 4 mm after the curve': 'anësorja fillon 4 mm pas lakores', 'Curved parts': 'Pjesët e lakuara', 'bending zone': 'zona e lakimit', 'No hardware.': 'Pa aksesorë.',
});
