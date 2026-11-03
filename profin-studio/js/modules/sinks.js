// Sink library: parametric sinks in categories (stainless inset, granite composite, ceramic,
// undermount) with top-view thumbnails, a library browser with search, and a dimension editor
// (width / depth with keep-ratio scaling, percentage scale, reset, cut-out inset).
// A sink is a definition of kind 'sink': { model, w, d, mat, keep, cut }. Its origin is the middle
// of the front edge, so resizing keeps it centred on the unit and the front line fixed.
// When a sink is placed it turns to face the front of the nearest base unit (≤ 1800 mm, scored by
// horizontal distance + 0.2 × height difference); R during placement still rotates it by hand.
// The worktop cut-out follows automatically (Worktop PRO), inset by `cut` from the rim.

import { register, REGISTRY } from '../core/registry.js';
import { FINISHES, materialName } from '../core/materials.js';
import { bounds } from '../core/cabinet.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v) || 0));
const DEG = Math.PI / 180;

const NEW_FINISHES = {
  'S-GRANITE-W': { group: 'Sinks', name: 'White granite composite', color: '#E9E7E2', metalness: 0, roughness: 0.55, tex: 'granite' },
  'S-GRANITE-G': { group: 'Sinks', name: 'Grey granite composite', color: '#7C7B78', metalness: 0, roughness: 0.55, tex: 'granite' },
  'S-GRANITE-B': { group: 'Sinks', name: 'Beige granite composite', color: '#CBBFA9', metalness: 0, roughness: 0.55, tex: 'granite' },
  'S-BLACKSTEEL': { group: 'Sinks', name: 'Black stainless', color: '#2C2D30', metalness: 0.9, roughness: 0.35, tex: 'brushed' },
  'S-GOLD': { group: 'Sinks', name: 'Brushed gold stainless', color: '#C9A866', metalness: 1, roughness: 0.3, tex: 'brushed' },
};
for (const [k, v] of Object.entries(NEW_FINISHES)) FINISHES[k] ||= v;
export const SINK_MATS = ['S-STEEL', 'S-BLACKSTEEL', 'S-GOLD', 'S-GRANITE', 'S-GRANITE-W', 'S-GRANITE-G', 'S-GRANITE-B', 'S-CERAMIC'];

// bowls: [centre x (0…1 of the width), width share]; drainer: 'left' | 'right'; round: round bowl
export const SINK_CATS = ['Stainless inset', 'Granite composite', 'Ceramic', 'Undermount'];
export const SINK_MODELS = [
  { id: 'SI1', cat: 'Stainless inset', name: 'Single bowl', w: 500, d: 500, mat: 'S-STEEL', bowls: [[0.5, 0.8]] },
  { id: 'SI2', cat: 'Stainless inset', name: 'Bowl + drainer right', w: 860, d: 500, mat: 'S-STEEL', bowls: [[0.29, 0.5]], drainer: 'right' },
  { id: 'SI3', cat: 'Stainless inset', name: 'Bowl + drainer left', w: 860, d: 500, mat: 'S-STEEL', bowls: [[0.71, 0.5]], drainer: 'left' },
  { id: 'SI4', cat: 'Stainless inset', name: '1½ bowl + drainer', w: 1000, d: 500, mat: 'S-STEEL', bowls: [[0.22, 0.36], [0.52, 0.2]], drainer: 'right' },
  { id: 'SI5', cat: 'Stainless inset', name: 'Double bowl', w: 800, d: 500, mat: 'S-STEEL', bowls: [[0.27, 0.44], [0.73, 0.44]] },
  { id: 'SI6', cat: 'Stainless inset', name: 'Round bowl', w: 480, d: 480, mat: 'S-STEEL', bowls: [[0.5, 0.8]], round: true },
  { id: 'SI7', cat: 'Stainless inset', name: 'Large single bowl 80', w: 780, d: 510, mat: 'S-STEEL', bowls: [[0.5, 0.86]] },
  { id: 'GC1', cat: 'Granite composite', name: 'Single bowl', w: 580, d: 500, mat: 'S-GRANITE', bowls: [[0.5, 0.8]] },
  { id: 'GC2', cat: 'Granite composite', name: 'Bowl + drainer', w: 1000, d: 500, mat: 'S-GRANITE', bowls: [[0.3, 0.46]], drainer: 'right' },
  { id: 'GC3', cat: 'Granite composite', name: 'Double bowl', w: 860, d: 500, mat: 'S-GRANITE', bowls: [[0.27, 0.44], [0.73, 0.44]] },
  { id: 'GC4', cat: 'Granite composite', name: '1½ bowl', w: 780, d: 500, mat: 'S-GRANITE-W', bowls: [[0.36, 0.58], [0.82, 0.26]] },
  { id: 'GC5', cat: 'Granite composite', name: 'Compact 45', w: 450, d: 500, mat: 'S-GRANITE-G', bowls: [[0.5, 0.78]] },
  { id: 'CE1', cat: 'Ceramic', name: 'Single bowl', w: 600, d: 500, mat: 'S-CERAMIC', bowls: [[0.5, 0.8]] },
  { id: 'CE2', cat: 'Ceramic', name: 'Bowl + drainer', w: 1000, d: 500, mat: 'S-CERAMIC', bowls: [[0.3, 0.46]], drainer: 'right' },
  { id: 'CE3', cat: 'Ceramic', name: 'Double bowl', w: 900, d: 500, mat: 'S-CERAMIC', bowls: [[0.27, 0.44], [0.73, 0.44]] },
  { id: 'UM1', cat: 'Undermount', name: 'Single bowl', w: 540, d: 440, mat: 'S-STEEL', bowls: [[0.5, 0.92]], under: true },
  { id: 'UM2', cat: 'Undermount', name: 'Double bowl', w: 760, d: 440, mat: 'S-STEEL', bowls: [[0.26, 0.47], [0.74, 0.47]], under: true },
  { id: 'UM3', cat: 'Undermount', name: 'Large single bowl', w: 740, d: 440, mat: 'S-BLACKSTEEL', bowls: [[0.5, 0.94]], under: true },
  { id: 'UM4', cat: 'Undermount', name: 'Granite single bowl', w: 560, d: 460, mat: 'S-GRANITE', bowls: [[0.5, 0.92]], under: true },
];
const MODEL = new Map(SINK_MODELS.map((m) => [m.id, m]));
export const modelOf = (spec) => MODEL.get(spec?.model) || SINK_MODELS[0];
export const sinkName = (spec) => { const m = modelOf(spec); return `${m.cat === 'Undermount' ? 'Undermount' : m.cat} sink · ${m.name}`; };
/** Default cut-out inset from the rim: inset sinks rest on a 20 mm rim; undermount sinks show the bowl edge. */
export const defaultCut = (m, spec = m) => (m.under ? Math.round(Math.min(spec.w, spec.d) * 0.04) : 20);
export function sinkSpec(id, over = {}) { const m = MODEL.get(id) || SINK_MODELS[0]; return { model: m.id, w: m.w, d: m.d, mat: m.mat, keep: true, cut: defaultCut(m), ...over }; }
export const sinkDef = (id, over) => { const spec = sinkSpec(id, over); return { kind: 'sink', code: `SINKP-${SINK_MODELS.findIndex((m) => m.id === spec.model) + 1}`, name: modelOf(spec).name, label: sinkName(spec), spec }; };

/** Bowl rectangles in local plan coordinates (x from −W/2, y from the front edge). */
export function bowlsOf(spec) {
  const m = modelOf(spec), W = spec.w, Dd = spec.d, my = Math.min(70, Dd * 0.12);
  const out = m.bowls.map(([cx, fw]) => { const bw = Math.max(60, W * fw - (m.under ? 0 : 30)), bd = Math.max(60, Dd - (m.under ? 2 * Math.min(20, Dd * 0.04) : 2 * my)); return { x: -W / 2 + W * cx - bw / 2, y: (Dd - bd) / 2, w: bw, d: bd, round: !!m.round }; });
  return out;
}
export function buildSink(spec) {
  const m = modelOf(spec), W = clamp(spec.w, 250, 1600), Dd = clamp(spec.d, 250, 900), S = { ...spec, w: W, d: Dd }, mat = spec.mat || m.mat;
  const P = (t, o) => ({ t, tag: 'Accessories', role: 'Accessory', ...o });
  const rimT = m.under ? 1 : 2, prims = [P('box', { code: 'SINK-RIM', label: 'Sink rim', min: [-W / 2, 0, 0], size: [W, Dd, rimT], mat })];
  const inner = mat.startsWith('S-STEEL') || mat === 'S-BLACKSTEEL' || mat === 'S-GOLD' ? 'S-DRAIN' : mat;
  bowlsOf(S).forEach((b, i) => {
    if (b.round) prims.push(P('cyl', { code: `SINK-BOWL-${i + 1}`, label: 'Bowl', c: [b.x + b.w / 2, b.y + b.d / 2, rimT], r: Math.min(b.w, b.d) / 2, len: 0.6, axis: 'z', mat: inner, darken: 0.6 }));
    else prims.push(P('box', { code: `SINK-BOWL-${i + 1}`, label: 'Bowl', min: [b.x, b.y, rimT], size: [b.w, b.d, 0.6], mat: inner, darken: 0.6 }));
    prims.push(P('cyl', { code: `SINK-WASTE-${i + 1}`, label: 'Waste', c: [b.x + b.w / 2, b.y + b.d * 0.62, rimT + 0.7], r: Math.min(22, b.w / 6), len: 0.6, axis: 'z', mat: 'M-CHROME' }));
  });
  if (m.drainer) {
    const used = bowlsOf(S), x0 = m.drainer === 'right' ? Math.max(...used.map((b) => b.x + b.w)) + 30 : -W / 2 + 30, x1 = m.drainer === 'right' ? W / 2 - 30 : Math.min(...used.map((b) => b.x)) - 30;
    const n = Math.max(3, Math.round((Dd - 120) / 48));
    if (x1 - x0 > 40) for (let i = 0; i < n; i++) prims.push(P('box', { code: `SINK-RIB-${i + 1}`, label: 'Drainer', min: [x0, 60 + i * ((Dd - 120) / n), rimT], size: [x1 - x0, 10, 1.2], mat, darken: 0.85 }));
  }
  const idx = SINK_MODELS.indexOf(m) + 1;
  return { prims, movers: [], parts: [], hardware: [{ code: `SINKP-${idx}`, name: `${sinkName(S)} ${Math.round(W)}×${Math.round(Dd)} · ${materialName(mat)}`, qty: 1, unit: 'pcs' }], bbox: bounds(prims), name: sinkName(S) };
}
/**
 * The worktop cut-out the sink model itself provides, in its local plan frame (x from −W/2, y from the
 * front edge): inset sinks — the outline under the rim (footprint minus the model's rim flange, with its
 * corner radius; round sinks a circle); undermount sinks — each bowl's own outline. With cutMode
 * 'inset' (or a model without an outline) it returns null and the footprint inset by `cut` is used.
 */
const RIM = { 'Stainless inset': [18, 12], 'Granite composite': [30, 25], Ceramic: [35, 30] };
export function sinkCutouts(spec) {
  if (spec.cutMode === 'inset') return null;
  const m = modelOf(spec), W = clamp(spec.w, 250, 1600), Dd = clamp(spec.d, 250, 900);
  if (m.under) return bowlsOf({ ...spec, w: W, d: Dd }).map((b) => ({ x: b.x, y: b.y, w: b.w, d: b.d, r: b.round ? Math.min(b.w, b.d) / 2 : Math.round(Math.min(b.w, b.d) * 0.12) }));
  const [rim, r] = RIM[m.cat] || [20, 10], k = Math.min(W / m.w, Dd / m.d);
  const f = Math.max(8, Math.round(rim * Math.min(1.5, Math.max(0.6, k)))), w = W - 2 * f, d = Dd - 2 * f;
  if (w < 60 || d < 60) return null;
  return [{ x: -W / 2 + f, y: f, w, d, r: m.round ? Math.min(w, d) / 2 : r }];
}
register.defKind('sink', { build: (def) => buildSink(def.spec), describe: (def) => `${sinkName(def.spec)} ${Math.round(def.spec.w)}×${Math.round(def.spec.d)}`, placement: () => ({ place: 'surface' }), cutouts: (def) => sinkCutouts(def.spec) });

// ---------------------------------------------------------------- thumbnails (top view)
const FILL = { 'S-STEEL': ['#cfd3d7', '#9ea4aa'], 'S-BLACKSTEEL': ['#45474b', '#25262a'], 'S-GOLD': ['#d9bf86', '#a88a4c'], 'S-GRANITE': ['#3a3a3d', '#1f1f21'], 'S-GRANITE-W': ['#efede8', '#c9c6bf'], 'S-GRANITE-G': ['#8a8986', '#656462'], 'S-GRANITE-B': ['#d6cbb6', '#ad9f86'], 'S-CERAMIC': ['#fafaf8', '#d7d9db'] };
export function sinkThumb(spec, size = 120) {
  const m = modelOf(spec), W = spec.w, Dd = spec.d, k = (size - 8) / Math.max(W, Dd), [rim, bowl] = FILL[spec.mat || m.mat] || FILL['S-STEEL'];
  const X = (x) => (4 + (x + W / 2) * k + ((Math.max(W, Dd) - W) * k) / 2).toFixed(1), Y = (y) => (4 + (Dd - y) * k + ((Math.max(W, Dd) - Dd) * k) / 2).toFixed(1);
  let s = `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg"><rect x="${X(-W / 2)}" y="${Y(Dd)}" width="${(W * k).toFixed(1)}" height="${(Dd * k).toFixed(1)}" rx="${m.under ? 2 : 6}" fill="${rim}" stroke="#5f6670" stroke-width="0.8" ${m.under ? 'stroke-dasharray="3 2"' : ''}/>`;
  for (const b of bowlsOf(spec)) {
    s += b.round ? `<circle cx="${X(b.x + b.w / 2)}" cy="${Y(b.y + b.d / 2)}" r="${((Math.min(b.w, b.d) / 2) * k).toFixed(1)}" fill="${bowl}" stroke="#4a5058" stroke-width="0.6"/>` : `<rect x="${X(b.x)}" y="${Y(b.y + b.d)}" width="${(b.w * k).toFixed(1)}" height="${(b.d * k).toFixed(1)}" rx="${(Math.min(b.w, b.d) * k * 0.12).toFixed(1)}" fill="${bowl}" stroke="#4a5058" stroke-width="0.6"/>`;
    s += `<circle cx="${X(b.x + b.w / 2)}" cy="${Y(b.y + b.d * 0.62)}" r="${Math.max(1.5, 20 * k).toFixed(1)}" fill="#e6e8ea" stroke="#777" stroke-width="0.5"/>`;
  }
  if (m.drainer) { const B = bowlsOf(spec), x0 = m.drainer === 'right' ? Math.max(...B.map((b) => b.x + b.w)) + 30 : -W / 2 + 30, x1 = m.drainer === 'right' ? W / 2 - 30 : Math.min(...B.map((b) => b.x)) - 30; for (let y = 80; y < Dd - 60; y += 48) s += `<line x1="${X(x0)}" x2="${X(x1)}" y1="${Y(y)}" y2="${Y(y)}" stroke="${bowl}" stroke-width="1.4"/>`; }
  return s + '</svg>';
}

// ---------------------------------------------------------------- dimension editor (inspector)
const ACT = {
  snkModel: (s, a, v) => { const m = MODEL.get(v); if (!m) return; Object.assign(s, { model: m.id, w: m.w, d: m.d, mat: m.mat, cut: defaultCut(m) }); },
  snkW: (s, a, v) => { const w = clamp(v, 250, 1600); if (!w) return; if (s.keep !== false) s.d = Math.round(clamp((s.d * w) / s.w, 250, 900)); s.w = Math.round(w); },
  snkD: (s, a, v) => { const d = clamp(v, 250, 900); if (!d) return; if (s.keep !== false) s.w = Math.round(clamp((s.w * d) / s.d, 250, 1600)); s.d = Math.round(d); },
  snkKeep: (s, a, v) => { s.keep = !!v; },
  snkScale: (s, a, v) => { const k = clamp(v, 50, 200) / 100; if (!k) return; const m = modelOf(s); s.w = Math.round(clamp(m.w * k, 250, 1600)); s.d = Math.round(clamp(m.d * k, 250, 900)); },
  snkReset: (s) => { const m = modelOf(s); s.w = m.w; s.d = m.d; s.cut = defaultCut(m); },
  snkMat: (s, a, v) => { if (SINK_MATS.includes(v)) s.mat = v; },
  snkCut: (s, a, v) => { s.cut = clamp(v, 0, 80); },
  snkCutMode: (s, a, v) => { s.cutMode = v === 'inset' ? 'inset' : 'model'; },
};
register.inspector({
  id: 'sink-dims', title: 'Sink', kinds: ['sink'], applies: () => true, actions: ACT,
  html(s, { opt }) {
    const m = modelOf(s), pctNow = Math.round((s.w / m.w) * 100);
    const inp = (act, label, v, extra = '') => `<label class="f"><span>${label}</span><input type="number" data-mact="${act}" value="${v}" ${extra}/></label>`;
    return `<div class="snk-thumb" style="text-align:center">${sinkThumb(s, 110)}</div>
      <div class="fields"><label class="f span"><span>Model</span><select data-mact="snkModel">${SINK_CATS.map((c) => `<optgroup label="${esc(c)}">${SINK_MODELS.filter((x) => x.cat === c).map((x) => opt(x.id, `${x.name} ${x.w}×${x.d}`, s.model)).join('')}</optgroup>`).join('')}</select></label>
      ${inp('snkW', 'Width', s.w, 'min="250" max="1600" step="10"')}${inp('snkD', 'Depth', s.d, 'min="250" max="900" step="10"')}
      <label class="check"><input type="checkbox" data-mact="snkKeep" ${s.keep !== false ? 'checked' : ''}/> Keep the ratio</label>
      ${inp('snkScale', 'Scale % of the model size', pctNow, 'min="50" max="200" step="5"')}
      <label class="f"><span>Finish</span><select data-mact="snkMat">${SINK_MATS.map((k) => opt(k, materialName(k), s.mat)).join('')}</select></label>
      <label class="f span"><span>Worktop cut-out</span><select data-mact="snkCutMode">${opt('model', m.under ? 'The bowl outline of this sink' : 'The outline under this sink’s rim', s.cutMode || 'model')}${opt('inset', 'The rim inset by a margin', s.cutMode)}</select></label>
      ${s.cutMode === 'inset' ? inp('snkCut', 'Cut-out inset from the rim', s.cut ?? defaultCut(m), 'min="0" max="80"') : `<p class="hint span">${(sinkCutouts(s) || []).map((c) => `${Math.round(c.w)} × ${Math.round(c.d)}${c.r ? ` R${Math.round(c.r)}` : ''}`).join(' + ')} mm</p>`}</div>
      <div class="btn-row"><button class="btn" data-mact="snkReset">Reset to the model size</button><button class="btn" data-act="sink-library">Sink library…</button></div>
      <p class="hint">Model size ${m.w}×${m.d} mm. Resizing keeps the sink centred on its front edge; the worktop cut-out follows.</p>`;
  },
});

// ---------------------------------------------------------------- library browser
let UI = { cat: '', q: '' };
function library(app) {
  const render = () => {
    const q = UI.q.toLowerCase(), list = SINK_MODELS.filter((m) => (!UI.cat || m.cat === UI.cat) && (!q || `${m.cat} ${m.name} ${m.w} ${m.d} ${materialName(m.mat)}`.toLowerCase().includes(q)));
    return `<div class="fields one"><label class="f"><span>Search</span><input data-snk-q value="${esc(UI.q)}" placeholder="e.g. drainer, granite, 860"/></label></div>
      <div class="chips"><button class="chip ${UI.cat ? '' : 'on'}" data-snk-cat="">All (${SINK_MODELS.length})</button>${SINK_CATS.map((c) => `<button class="chip ${UI.cat === c ? 'on' : ''}" data-snk-cat="${esc(c)}">${esc(c)} (${SINK_MODELS.filter((m) => m.cat === c).length})</button>`).join('')}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px">${list.map((m) => `<button class="card" data-snk-place="${m.id}" style="padding:8px;text-align:center">${sinkThumb(sinkSpec(m.id), 110)}<br><b style="font-size:12px">${esc(m.name)}</b><br><span class="hint">${esc(m.cat)} · ${m.w}×${m.d} · ${esc(materialName(m.mat))}</span></button>`).join('') || '<p class="empty">Nothing found.</p>'}</div>
      <p class="hint">Click a sink, then click on a worktop to place it. It turns to the nearest unit front by itself (R turns it while placing). Change its size in the inspector.</p>`;
  };
  const body = app.modal('Sink library', render(), { narrow: true });
  body.oninput = (e) => { if (e.target.dataset.snkQ === undefined) return; UI.q = e.target.value; body.innerHTML = render(); const i = body.querySelector('[data-snk-q]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); };
  body.onclick = (e) => {
    const c = e.target.closest('[data-snk-cat]');
    if (c) { UI.cat = c.dataset.snkCat; body.innerHTML = render(); return; }
    const p = e.target.closest('[data-snk-place]');
    if (p) { app.closeModal(); app.viewer.startPlacement(app.defFor(sinkDef(p.dataset.snkPlace))); app.toast('Click on a worktop to place the sink.'); }
  };
}
register.command('sink-library', library, { menu: 'tools', label: 'Sink library…', group: 'Kitchen', desc: 'Sinks by type with previews; resize with keep-ratio in the inspector' });

// ---------------------------------------------------------------- auto orientation on placement
/**
 * Rotation that makes a sink/hob face the nearest base-unit front. units: [{ pos, rot, w, top }];
 * at: the sink centre [x, y, z]. Returns { rot, unit } or null (nothing within 1800 mm).
 */
export function nearestFront(at, units) {
  let best = null;
  for (const u of units) {
    const c = Math.cos(u.rot * DEG), s = Math.sin(u.rot * DEG), fx = u.pos[0] + c * u.w / 2, fy = u.pos[1] + s * u.w / 2;
    const score = Math.hypot(at[0] - fx, at[1] - fy) + 0.2 * Math.abs(at[2] - u.top);
    if (score <= 1800 && (!best || score < best.score)) best = { rot: u.rot, unit: u, score };
  }
  return best;
}
const ORIENT = new Set(['sink60', 'sink80', 'hob']);
(REGISTRY.onStart ||= []).push((app) => {
  const M = app.model, V = app.viewer;
  M.on((type, d) => {
    if (type !== 'instance' || !d?.added || !V?.placing || V.placing.rot) return;
    const inst = M.instances.get(d.id), def = inst && M.definitions.get(inst.defId);
    if (!def || V.placing.def?.id !== def.id || !(def.kind === 'sink' || (def.kind === 'accessory' && ORIENT.has(def.spec.family)))) return;
    let bb;
    try { bb = V.instanceBounds(inst.id); } catch { return; }
    const at = [(bb.min[0] + bb.max[0]) / 2, (bb.min[1] + bb.max[1]) / 2, bb.min[2]];
    const units = [];
    for (const u of M.instances.values()) {
      const ud = M.definitions.get(u.defId);
      if (ud?.kind !== 'cabinet' || ['wall', 'tall', 'wardrobe'].includes(ud.spec.type) || ud.spec.mountZ != null) continue;
      let ub; try { ub = V.instanceBounds(u.id); } catch { continue; }
      units.push({ pos: u.pos, rot: u.rot, w: ud.spec.w, top: ub.max[2] });
    }
    const f = nearestFront(at, units);
    if (!f || Math.abs(((f.rot - inst.rot) % 360 + 360) % 360) < 0.1) return;
    // turn about the sink's own centre
    const cx = at[0], cy = at[1], dx = inst.pos[0] - cx, dy = inst.pos[1] - cy, a = (f.rot - inst.rot) * DEG, c = Math.cos(a), s = Math.sin(a);
    M.updateInstance(inst.id, (i) => { i.pos = [Math.round((cx + dx * c - dy * s) * 10) / 10, Math.round((cy + dx * s + dy * c) * 10) / 10, i.pos[2]]; i.rot = ((f.rot % 360) + 360) % 360; });
  });
});

if (typeof document !== 'undefined') {
  const st = document.createElement('style');
  st.textContent = '.snk-thumb svg { max-width: 110px; } .card svg { display: inline-block; }';
  document.head.appendChild(st);
}

register.sq({
  'Sink library': 'Biblioteka e lavamanëve', 'Sink library…': 'Biblioteka e lavamanëve…', Sink: 'Lavamani', Model: 'Modeli', 'Keep the ratio': 'Ruaj raportin', 'Scale % of the model size': 'Shkalla % e përmasës së modelit',
  Finish: 'Përfundimi', 'Cut-out inset from the rim': 'Futja e prerjes nga buza', 'Reset to the model size': 'Rikthe përmasën e modelit',
  'Stainless inset': 'Inoks i vendosur sipër', 'Granite composite': 'Kompozit graniti', Ceramic: 'Qeramikë', Undermount: 'Nën pllakë', 'Single bowl': 'Një govatë',
  'Bowl + drainer right': 'Govatë + kullues djathtas', 'Bowl + drainer left': 'Govatë + kullues majtas', '1½ bowl + drainer': '1½ govatë + kullues', 'Double bowl': 'Dy govata', 'Round bowl': 'Govatë e rrumbullakët',
  'Large single bowl 80': 'Govatë e madhe 80', 'Bowl + drainer': 'Govatë + kullues', '1½ bowl': '1½ govatë', 'Compact 45': 'Kompakt 45', 'Large single bowl': 'Govatë e madhe', 'Granite single bowl': 'Govatë graniti',
  'White granite composite': 'Kompozit graniti i bardhë', 'Grey granite composite': 'Kompozit graniti gri', 'Beige granite composite': 'Kompozit graniti bezhë', 'Black stainless': 'Inoks i zi', 'Brushed gold stainless': 'Inoks ari i lëmuar',
  'Click on a worktop to place the sink.': 'Kliko mbi pllakën e punës për të vendosur lavamanin.', 'Sinks by type with previews; resize with keep-ratio in the inspector': 'Lavamanë sipas llojit me pamje; ndrysho përmasat me raport të ruajtur te inspektori',
  'Click a sink, then click on a worktop to place it. It turns to the nearest unit front by itself (R turns it while placing). Change its size in the inspector.': 'Kliko një lavaman, pastaj kliko mbi pllakën e punës për ta vendosur. Kthehet vetë nga fronti i elementit më të afërt (R e rrotullon gjatë vendosjes). Ndrysho përmasat te inspektori.',
  'Resizing keeps the sink centred on its front edge; the worktop cut-out follows.': 'Ndryshimi i përmasave e mban lavamanin në qendër të buzës së përparme; prerja në pllakë e ndjek.',
  'Worktop cut-out': 'Prerja në pllakë', 'The bowl outline of this sink': 'Kontura e govatës së këtij lavamani', 'The outline under this sink’s rim': 'Kontura nën buzën e këtij lavamani', 'The rim inset by a margin': 'Buza e futur me një kufi',
});
