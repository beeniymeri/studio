// PROFIN joinery for free-design pieces (team J): a group of Board-tool boards is a piece of furniture.
// Its joints are found from the geometry (js/production/joints.js), listed and highlighted in 3D in the
// joint editor, and changed per joint or for the whole piece. The choices live on the group definition
// (def.spec.joinery) — so they are in undo and saved with the project. The workshop defaults ("house
// settings") are kept in this browser, like the CNC settings.
//
// Reports: the board hook below gives every board inside a piece its real cut size, edge banding on its
// visible edges, grain, and the piece's joint hardware (dowels, cams, screws, pins), so the cut list,
// Hardware, Sheet layout and Quote tabs need no changes. The CNC job builds pieces in machining.js.
// Node-safe at import time (three.js is loaded only when the editor opens).

import { register, REGISTRY } from '../core/registry.js';
import { pieceModel, pieceBusy, rawBuild, setHouseSource, houseSettings, HOUSE_DEFAULTS, JOINT_TYPES, typesFor, HOUSE_TYPES, isPiece, directBoards, jointLabel } from '../production/joints.js';

const HAS_DOM = typeof document !== 'undefined';
const KEY = 'profin-joinery';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function loadHouse() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } }
function saveHouse(h) { try { localStorage.setItem(KEY, JSON.stringify(h)); } catch { /* storage unavailable */ } }
setHouseSource(loadHouse);

let APP = null, MODEL = null, parents = null;
const lookup = (id) => MODEL?.definitions.get(id);
/** The piece (group definition) a board definition belongs to — first group that holds it directly. */
function parentOf(defId) {
  if (!parents) {
    parents = new Map();
    for (const g of MODEL.definitions.values()) if (g.kind === 'group') for (const ch of g.spec?.children || []) if (!parents.has(ch.defId) && MODEL.definitions.get(ch.defId)?.kind === 'panel') parents.set(ch.defId, g);
  }
  return parents.get(defId) || null;
}

// ------------------------------------------------------------------ board hook (cut list, hardware, quote, nesting)
REGISTRY.boardHook = (def, lk, build) => {
  if (!MODEL || pieceBusy()) return null;
  const g = parentOf(def.id);
  if (!g || !isPiece(g, lookup)) return null;
  const pm = pieceModel(g, lookup, build);
  if (!pm) return null;
  const mine = pm.boards.filter((b) => b.defId === def.id);
  if (!mine.length) return null;
  const base = rawBuild(build)(def, lk);
  const part = pm.parts[pm.boards.indexOf(mine[0])];
  // the piece's hardware rides on its first board that is used once (else it is split over the copies)
  const uses = new Map();
  for (const b of pm.boards) uses.set(b.defId, (uses.get(b.defId) || 0) + 1);
  const carrier = pm.boards.find((b) => uses.get(b.defId) === 1) || pm.boards[0];
  const n = uses.get(carrier.defId);
  const hw = carrier.defId === def.id ? pm.hardware.map((h) => ({ ...h, qty: Math.round((h.qty / n) * 100) / 100 })) : [];
  const p0 = base.parts?.[0] || {};
  return { ...base, parts: [{ ...part, code: p0.code || 'PANEL', codes: p0.codes || ['PANEL'] }], hardware: [...(base.hardware || []), ...hw] };
};

// ------------------------------------------------------------------ state helpers
const stateOf = (def) => JSON.parse(JSON.stringify(def.spec.joinery || {}));
function setState(gid, label, fn) {
  MODEL.op(label, () => MODEL.updateDefinition(gid, (d) => {
    const s = d.spec.joinery ? JSON.parse(JSON.stringify(d.spec.joinery)) : {};
    fn(s);
    if (s.joints) for (const k of Object.keys(s.joints)) if (!Object.keys(s.joints[k]).length) delete s.joints[k];
    for (const k of ['joints', 'grain']) if (s[k] && !Object.keys(s[k]).length) delete s[k];
    if (s.adjustable && !s.adjustable.length) delete s.adjustable;
    if (Object.keys(s).length) d.spec.joinery = s; else delete d.spec.joinery;
  }));
}
const buildOf = () => REGISTRY._buildDef || null;
async function catalogBuild() { if (!REGISTRY._buildDef) REGISTRY._buildDef = (await import('../core/catalog.js')).buildDef; return REGISTRY._buildDef; }
function modelFor(def) { const b = buildOf(); return b && isPiece(def, lookup) ? pieceModel(def, lookup, b) : null; }
const COLORS = { dowel: '#2f6fd0', camdowel: '#c4452e', cam: '#c4452e', confirmat: '#d8902a', biscuit: '#3a9a52', housing: '#7a4cc2', groove: '#0f8a86', rebate: '#0f8a86', nails: '#7a7a7a', pins: '#b0306e', none: '#9a9a9a' };
const typeLabel = (t) => JOINT_TYPES[t]?.label || t;

// ------------------------------------------------------------------ 3D highlight
let THREE = null;
const HL = { group: null, sel: null };
function clearHighlight() {
  if (HL.group) { HL.group.parent?.remove(HL.group); HL.group.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); }
  HL.group = null;
}
function drawHighlight(inst, pm, sel = null) {
  const V = APP?.viewer;
  clearHighlight();
  if (!THREE || !V || !inst || !pm) return;
  const g = new THREE.Group();
  g.userData.helper = true;
  g.position.set(...inst.pos);
  g.rotation.z = ((inst.rot || 0) * Math.PI) / 180;
  const mat = (c, op) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthTest: false, depthWrite: false });
  const box = (min, max, c, op) => {
    const s = max.map((v, i) => Math.max(1, v - min[i]));
    const m = new THREE.Mesh(new THREE.BoxGeometry(...s), mat(c, op));
    m.position.set(...min.map((v, i) => v + s[i] / 2));
    m.renderOrder = 999;
    g.add(m);
  };
  for (const J of pm.joints) {
    if (J.kind === 'touch') continue;
    const on = !sel || sel === J.id, c = J.off ? '#9a9a9a' : COLORS[J.type] || '#333';
    const mn = [0, 0, 0], mx = [0, 0, 0];
    mn[J.k] = J.plane - 3; mx[J.k] = J.plane + 3; mn[J.ja] = J.j0; mx[J.ja] = J.j1; mn[J.A.ta] = J.t0; mx[J.A.ta] = J.t1;
    box(mn, mx, c, on ? (sel ? 0.75 : 0.45) : 0.08);
    if (J.off || (sel && !on)) continue;
    const f = J.fix, at = (s) => { const p = [0, 0, 0]; p[J.k] = J.plane; p[J.ja] = J.j0 + s; p[J.A.ta] = (J.t0 + J.t1) / 2; return p; };
    const dot = (s, col, r) => { const p = at(s); box(p.map((v) => v - r), p.map((v) => v + r), col, 0.95); };
    for (const s of f.cams) dot(s, '#c4452e', 9);
    for (const s of f.dowels) dot(s, '#2f6fd0', 6);
    for (const s of f.screws) dot(s, '#d8902a', 6);
    for (const s of f.biscuits) { const a = at(s - 28), b = at(s + 28); box(a.map((v, i) => Math.min(v, b[i]) - (i === J.ja ? 0 : 3)), a.map((v, i) => Math.max(v, b[i]) + (i === J.ja ? 0 : 3)), '#3a9a52', 0.95); }
  }
  V.root.add(g);
  HL.group = g;
  try { V.renderer.render(V.scene, V.camera); } catch { /* viewer not ready */ }
}

// ------------------------------------------------------------------ joint editor (floating panel over the 3D view)
const ED = { el: null, gid: null, instId: null, sel: null, off: null, showHouse: false };
function pieceInstance() {
  const s = MODEL.selected();
  if (s.length !== 1) return null;
  const d = MODEL.definitions.get(s[0].defId);
  return d && isPiece(d, lookup) ? s[0] : null;
}
export async function openJointEditor(app = APP, instId = null) {
  if (!HAS_DOM) return;
  await catalogBuild();
  const inst = instId ? MODEL.instances.get(instId) : pieceInstance();
  if (!inst) return app.toast?.('Select a piece first: a group of two or more boards (select boards, press G).');
  if (!THREE) { try { THREE = await import('three'); } catch { THREE = null; } }
  ED.instId = inst.id; ED.gid = inst.defId; ED.sel = null;
  if (!ED.el) {
    const el = document.createElement('div');
    el.className = 'floating joinery-panel';
    el.setAttribute('style', 'position:absolute;right:10px;top:10px;width:360px;max-height:calc(100% - 20px);overflow:auto;z-index:7;background:var(--panel,#fff);color:var(--ink,#222);border:1px solid var(--line,#ccc);border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.18);padding:10px 12px;font-size:12.5px');
    el.addEventListener('change', onEditorChange);
    el.addEventListener('click', onEditorClick);
    el.addEventListener('pointerover', (e) => { const r = e.target.closest('[data-jid]'); if (r && r.dataset.jid !== ED.hover) { ED.hover = r.dataset.jid; highlightNow(); } });
    el.addEventListener('pointerleave', () => { ED.hover = null; highlightNow(); });
    (app.viewer?.container || document.body).append(el);
    ED.el = el;
    ED.off = MODEL.on((type) => { if (['op', 'reset', 'definition', 'instance', 'selection'].includes(type)) queueRender(); });
    window.addEventListener('keydown', onKey, true);
  }
  renderEditor();
}
export function closeJointEditor() {
  if (!ED.el) return;
  ED.el.remove(); ED.el = null;
  ED.off?.(); ED.off = null;
  window.removeEventListener('keydown', onKey, true);
  clearHighlight();
  try { APP.viewer.renderer.render(APP.viewer.scene, APP.viewer.camera); } catch { /* ignore */ }
}
function onKey(e) { if (e.key === 'Escape' && ED.el && !['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName)) { e.stopImmediatePropagation(); closeJointEditor(); } }
let rq = 0;
function queueRender() { if (rq) return; rq = setTimeout(() => { rq = 0; if (ED.el) renderEditor(); }, 30); }
function highlightNow() { const inst = MODEL.instances.get(ED.instId), def = MODEL.definitions.get(ED.gid); drawHighlight(inst, def && modelFor(def), ED.hover || ED.sel); }

function renderEditor() {
  const inst = MODEL.instances.get(ED.instId);
  // follow the selection to another piece
  const pick = pieceInstance();
  if (pick && pick.id !== ED.instId) { ED.instId = pick.id; ED.gid = pick.defId; ED.sel = null; }
  const def = MODEL.definitions.get(ED.gid);
  if (!MODEL.instances.get(ED.instId) || !def || !isPiece(def, lookup)) return closeJointEditor();
  const pm = modelFor(def), st = def.spec.joinery || {}, house = houseSettings();
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
  const butt = pm.joints.filter((J) => J.kind === 'butt');
  const allType = st.type || '';
  let h = `<div style="display:flex;align-items:center;gap:6px;margin-bottom:6px"><b style="flex:1;font-size:14px">${esc(def.label || def.name)}</b><button class="btn" data-jact="close" title="Close (Esc)">✕</button></div>
    <div class="hint" style="margin-bottom:6px"><span>${pm.stats.joints}</span> <span>joints</span> · <span>${pm.boards.length}</span> <span>boards</span>${pm.stats.excluded ? ` · <span>${pm.stats.excluded}</span> <span>excluded</span>` : ''}</div>
    <label class="f" style="display:block;margin-bottom:8px"><span>All joints</span> <select data-jall>${opt('', `${typeLabel(house.type)} (house default)`, allType)}${HOUSE_TYPES.concat(['housing']).map((t) => opt(t, typeLabel(t), allType)).join('')}</select></label>`;
  h += '<h4 style="margin:8px 0 4px">Joints</h4><table class="grid" style="width:100%"><tbody>';
  for (const J of pm.joints) {
    if (J.kind === 'touch') continue;
    const types = typesFor(J.kind);
    const n = J.fix.cams.length + J.fix.dowels.length + J.fix.screws.length + J.fix.biscuits.length + J.fix.nails;
    h += `<tr data-jid="${esc(J.id)}" style="cursor:pointer;${ED.sel === J.id ? 'background:rgba(15,110,106,.12)' : ''}">
      <td><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${J.off ? '#9a9a9a' : COLORS[J.type]}"></span></td>
      <td style="${J.off ? 'opacity:.5;text-decoration:line-through' : ''}">${esc(jointLabel(J))}<div class="hint"><span>${Math.round(J.len)} mm</span>${n ? ` · <span>${n}</span> <span>${n === 1 ? 'fixing' : 'fixings'}</span>` : ''}${J.fix.notes.length ? ` · <span title="${esc(J.fix.notes.join('; '))}">⚠</span>` : ''}</div></td>
      <td>${types.length > 1 ? `<select data-jtype="${esc(J.id)}" ${J.off ? 'disabled' : ''}>${types.map((t) => opt(t, typeLabel(t), J.type)).join('')}</select>` : `<span>${esc(typeLabel(J.type))}</span>`}</td>
      <td><input type="checkbox" data-jon="${esc(J.id)}" ${J.off ? '' : 'checked'} title="Use this joint"/></td></tr>`;
  }
  h += '</tbody></table>';
  if (!butt.length && !pm.joints.some((J) => J.kind !== 'touch')) h += '<p class="hint">No boards touch edge-to-face yet. Draw boards so that their edges sit on other boards.</p>';
  // boards: adjustable shelves and grain
  const adj = new Set(st.adjustable || []);
  h += '<h4 style="margin:10px 0 4px">Boards</h4><table class="grid" style="width:100%"><tbody>';
  for (const b of pm.boards) {
    const shelf = b.ta === 2 && ['FixedShelf', 'Shelf'].includes(b.role);
    const grainy = REGISTRY._boardGrain?.(b.part.mat || b.spec.mat);
    const p = pm.parts[pm.boards.indexOf(b)];
    h += `<tr><td style="font-family:var(--mono)">${esc(b.code)}</td><td>${esc(b.name)}<div class="hint"><span>${p.L} × ${p.W} × ${p.T}</span></div></td>
      <td>${shelf ? `<label style="white-space:nowrap"><input type="checkbox" data-jadj="${esc(b.key)}" ${adj.has(b.key) ? 'checked' : ''}/> <span>Adjustable</span></label>` : ''}</td>
      <td>${grainy ? `<select data-jgrain="${esc(b.key)}" title="Grain">${opt('', 'Grain: as drawn', st.grain?.[b.key] || '')}${opt('length', 'Grain along the length', st.grain?.[b.key] || '')}${opt('width', 'Grain across', st.grain?.[b.key] || '')}</select>` : ''}</td></tr>`;
  }
  h += '</tbody></table>';
  h += `<h4 style="margin:10px 0 4px">Hardware</h4>${pm.hardware.length ? `<ul style="margin:0;padding-left:16px">${pm.hardware.map((x) => `<li><span>${esc(x.name)}</span> × ${x.qty}</li>`).join('')}</ul>` : '<p class="hint">No hardware.</p>'}`;
  // house settings
  h += `<div style="margin-top:10px"><button class="btn" data-jact="house">${ED.showHouse ? '▾' : '▸'} <span>House settings</span></button></div>`;
  if (ED.showHouse) {
    const num = (k, l, v) => `<label class="f"><span>${esc(l)}</span><input type="number" data-jhouse="${k}" value="${v}"/></label>`;
    h += `<div class="fields" style="margin-top:6px">
      <label class="f span"><span>Default joint</span><select data-jhouse="type">${HOUSE_TYPES.map((t) => opt(t, typeLabel(t), house.type)).join('')}</select></label>
      <label class="f span"><span>Fixed shelves</span><select data-jhouse="fixedShelf">${opt('same', 'Like the other joints', house.fixedShelf)}${opt('housing', 'Housing (dado)', house.fixedShelf)}</select></label>
      <label class="f span"><span>Back panels</span><select data-jhouse="panel">${opt('groove', 'In a groove', house.panel)}${opt('rebate', 'In a rebate', house.panel)}</select></label>
      ${num('edge', 'First fixing from the end (mm)', house.edge)}${num('pitch', 'Hole pitch (mm)', house.pitch)}${num('gaps.dowel', 'Dowels at most every (mm)', house.gaps.dowel)}${num('gaps.confirmat', 'Screws at most every (mm)', house.gaps.confirmat)}
      ${num('grooveDepth', 'Groove depth (mm)', house.grooveDepth)}${num('dadoDepth', 'Housing depth (mm)', house.dadoDepth)}</div>
      <p class="hint">House settings are the defaults for every piece that has no choice of its own. They are kept in this browser.</p>
      <div class="btn-row"><button class="btn" data-jact="house-reset">Back to the defaults</button></div>`;
  }
  h += '<p class="hint" style="margin-top:8px">Hover a joint to see it in 3D. Changes are saved with the project and can be undone.</p>';
  ED.el.innerHTML = h;
  highlightNow();
}
function onEditorClick(e) {
  const a = e.target.closest('[data-jact]');
  if (a) {
    if (a.dataset.jact === 'close') return closeJointEditor();
    if (a.dataset.jact === 'house') { ED.showHouse = !ED.showHouse; return renderEditor(); }
    if (a.dataset.jact === 'house-reset') { saveHouse(null); bumpHouse(); return; }
  }
  const row = e.target.closest('[data-jid]');
  if (row && !e.target.closest('select,input')) { ED.sel = ED.sel === row.dataset.jid ? null : row.dataset.jid; renderEditor(); }
}
function bumpHouse() {
  // house settings changed: everything that depends on them is recomputed (cut list, hardware, CNC)
  parents = null;
  MODEL.emit('reset');
  renderEditor();
}
function onEditorChange(e) {
  const t = e.target, gid = ED.gid;
  if (t.dataset.jall !== undefined) return setState(gid, 'Joints: all', (s) => { if (t.value) s.type = t.value; else delete s.type; if (s.joints) for (const k of Object.keys(s.joints)) delete s.joints[k].type; });
  if (t.dataset.jtype) return setState(gid, 'Joint type', (s) => { s.joints ||= {}; const j = (s.joints[t.dataset.jtype] ||= {}); j.type = t.value; });
  if (t.dataset.jon) return setState(gid, t.checked ? 'Use joint' : 'Exclude joint', (s) => { s.joints ||= {}; const j = (s.joints[t.dataset.jon] ||= {}); if (t.checked) delete j.off; else j.off = true; });
  if (t.dataset.jadj) return setState(gid, 'Adjustable shelf', (s) => { const a = new Set(s.adjustable || []); if (t.checked) a.add(t.dataset.jadj); else a.delete(t.dataset.jadj); s.adjustable = [...a]; });
  if (t.dataset.jgrain) return setState(gid, 'Grain', (s) => { s.grain ||= {}; if (t.value) s.grain[t.dataset.jgrain] = t.value; else delete s.grain[t.dataset.jgrain]; });
  if (t.dataset.jhouse) {
    const h = { ...HOUSE_DEFAULTS, ...(loadHouse() || {}) };
    h.gaps = { ...HOUSE_DEFAULTS.gaps, ...(h.gaps || {}) };
    const k = t.dataset.jhouse, v = t.type === 'number' ? Math.max(0, Number(t.value) || 0) : t.value;
    if (k.startsWith('gaps.')) h.gaps[k.slice(5)] = Math.max(32, v); else h[k] = v;
    saveHouse(h);
    bumpHouse();
  }
}

// ------------------------------------------------------------------ inspector, commands, start
register.inspector({
  id: 'joinery', title: 'Joints', kinds: ['group'],
  applies: (spec, def) => !!MODEL && !!def && isPiece(def, lookup),
  html: (spec, { def }) => {
    const pm = modelFor(def);
    if (!pm) return '<div class="btn-row"><button class="btn primary" data-joinery-open>Joints…</button></div>';
    const by = new Map();
    for (const J of pm.joints) if (J.kind !== 'touch' && !J.off) by.set(J.type, (by.get(J.type) || 0) + 1);
    return `<p class="hint"><span>${pm.stats.joints}</span> <span>joints</span>: ${[...by].map(([t, n]) => `<span>${n}</span> × <span>${esc(typeLabel(t))}</span>`).join(' · ') || '—'}</p>
      <p class="hint">${pm.hardware.map((x) => `<span>${esc(x.name)}</span> × ${x.qty}`).join(' · ') || ''}</p>
      <div class="btn-row"><button class="btn primary" data-joinery-open>Joints…</button></div>`;
  },
});
register.command('joint-editor', (app) => openJointEditor(app), { menu: 'tools', label: 'Joints of the selected piece…' });

REGISTRY.onStart.push(async (app) => {
  APP = app; MODEL = app.model;
  MODEL.on((type) => { if (type === 'definition' || type === 'reset' || type === 'op') parents = null; });
  await catalogBuild();
  const mats = await import('../core/materials.js');
  REGISTRY._boardGrain = (code) => !!mats.board(code)?.grain;
  if (HAS_DOM) document.addEventListener('click', (e) => { if (e.target.closest?.('[data-joinery-open]')) openJointEditor(app); });
  window.PROFIN_JOINERY = { open: openJointEditor, close: closeJointEditor, model: (gid) => modelFor(MODEL.definitions.get(gid)), house: houseSettings, saveHouse: (h) => { saveHouse(h); bumpHouse(); } };
});

register.sq({
  Joints: 'Lidhjet', 'Joints…': 'Lidhjet…', 'Joints of the selected piece…': 'Lidhjet e pjesës së zgjedhur…', joints: 'lidhje', boards: 'pllaka', excluded: 'të përjashtuara',
  'All joints': 'Të gjitha lidhjet', 'No hardware.': 'Pa aksesorë.', 'House settings': 'Cilësimet e punishtes', Adjustable: 'E rregullueshme',
  fixing: 'fiksim', fixings: 'fiksime', 'Default joint': 'Lidhja e parazgjedhur', 'Fixed shelves': 'Raftet fikse', 'Back panels': 'Shpinat', 'Like the other joints': 'Si lidhjet e tjera',
  'In a groove': 'Në kanal', 'In a rebate': 'Në falc', 'First fixing from the end (mm)': 'Fiksimi i parë nga skaji (mm)', 'Hole pitch (mm)': 'Hapi i vrimave (mm)',
  'Dowels at most every (mm)': 'Kunjat më së shumti çdo (mm)', 'Screws at most every (mm)': 'Vidat më së shumti çdo (mm)', 'Groove depth (mm)': 'Thellësia e kanalit (mm)', 'Housing depth (mm)': 'Thellësia e folesë (mm)',
  'House settings are the defaults for every piece that has no choice of its own. They are kept in this browser.': 'Cilësimet e punishtes janë parazgjedhjet për çdo pjesë që nuk ka zgjedhjen e vet. Ruhen në këtë shfletues.',
  'Back to the defaults': 'Kthehu te parazgjedhjet', 'Hover a joint to see it in 3D. Changes are saved with the project and can be undone.': 'Kalo mbi një lidhje për ta parë në 3D. Ndryshimet ruhen me projektin dhe mund të zhbëhen.',
  'No boards touch edge-to-face yet. Draw boards so that their edges sit on other boards.': 'Asnjë pllakë nuk prek ende me skaj në faqe. Vizato pllakat që skajet e tyre të mbështeten në pllaka të tjera.',
  'Select a piece first: a group of two or more boards (select boards, press G).': 'Zgjidh fillimisht një pjesë: një grup me dy ose më shumë pllaka (zgjidh pllakat, shtyp G).',
  Dowels: 'Kunja', 'Cam + dowel': 'Ekscentrik + kunj', 'Cam connectors': 'Lidhëse ekscentrike', 'Confirmat screws': 'Vida konfirmat', 'Biscuits (slots)': 'Biskota (kanale)', 'Housing (dado)': 'Fole (dado)',
  Groove: 'Kanal', Rebate: 'Falc', 'Screws / nails': 'Vida / gozhdë', 'Shelf pins': 'Kunja rafti', 'No fixing': 'Pa fiksim', 'Grain: as drawn': 'Fibra: si në vizatim', 'Grain along the length': 'Fibra sipas gjatësisë', 'Grain across': 'Fibra tërthor',
  'Use this joint': 'Përdor këtë lidhje', 'Close (Esc)': 'Mbyll (Esc)',
  'Dowels (house default)': 'Kunja (parazgjedhje e punishtes)', 'Cam + dowel (house default)': 'Ekscentrik + kunj (parazgjedhje e punishtes)', 'Confirmat screws (house default)': 'Vida konfirmat (parazgjedhje e punishtes)', 'Biscuits (slots) (house default)': 'Biskota (parazgjedhje e punishtes)',
  'Wooden dowel Ø8 × 35': 'Kunj druri Ø8 × 35', 'Cam connector Ø15 with bolt': 'Lidhëse ekscentrike Ø15 me bulon', 'Confirmat screw 7 × 50': 'Vidë konfirmat 7 × 50', 'Cover cap for confirmat': 'Kapak për konfirmat',
  'Biscuit (lamello) size 20': 'Biskotë (lamello) nr. 20', 'Back-panel screw 3.5 × 16': 'Vidë për shpinën 3.5 × 16', 'Shelf support pin': 'Kunj mbajtës rafti',
  'Shelf (adjustable)': 'Raft (i rregullueshëm)',
  'Biscuit slot': 'Kanal biskote', 'Shaped cut-out': 'Prerje e formësuar', 'Edge profile': 'Profili i skajit',
});
