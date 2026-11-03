// Section planes (team T, "free design" round): cut the 3D view along X / Y / Z or on a clicked face,
// drag the plane, keep several and switch the active one. Cut boards get a solid cap colour (their
// back faces are drawn flat in the cap colour, so a cut board reads as a filled section) and the inside
// of cabinets — shelves, backs, drawers — shows clearly.
//
// Stored in model.annotations as { id, type: 'section', name, n: [nx, ny, nz] (unit), d, active }: the
// plane n·p = d removes everything on the side n points to. At most one is active. Each saved scene
// remembers its section (scene.section = id | null). Viewport only: clipping planes on the materials
// of the content and the room; PROFIN Render does not clip, so sections are suspended while rendering
// and the render panel says so. No viewer.js changes.

import { REGISTRY, register } from '../core/registry.js';
import { uid } from '../core/model.js';
import { getLang } from '../ui/i18n.js';

const HAS_DOM = typeof document !== 'undefined';
const r1 = (v) => Math.round(v * 10) / 10;
const t = (s) => (getLang() === 'sq' ? REGISTRY.sq[s] ?? s : s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const CAP_COLOUR = '#3b4652';
const AXES = { x: [1, 0, 0], y: [0, -1, 0], z: [0, 0, 1] }; // default view: X from the right, Y from the front, Z from above

export const sectionsOf = (model) => (model.annotations || []).filter((x) => x.type === 'section');
export const activeSection = (model) => sectionsOf(model).find((x) => x.active) || null;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Polygon where the plane cuts the box (model coordinates), ordered around its centre. */
export function planeBoxPolygon(n, d, box) {
  const C = [];
  for (const z of [box.min[2], box.max[2]]) for (const y of [box.min[1], box.max[1]]) for (const x of [box.min[0], box.max[0]]) C.push([x, y, z]);
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const pts = [];
  for (const [i, j] of E) {
    const a = dot(n, C[i]) - d, b = dot(n, C[j]) - d;
    if ((a > 0) === (b > 0) && Math.abs(a) > 1e-6 && Math.abs(b) > 1e-6) continue;
    const k = Math.abs(a - b) < 1e-9 ? 0 : a / (a - b);
    pts.push(C[i].map((v, q) => v + (C[j][q] - v) * k));
  }
  if (pts.length < 3) return [];
  const c = [0, 1, 2].map((q) => pts.reduce((s, p) => s + p[q], 0) / pts.length);
  const u0 = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = [n[1] * u0[2] - n[2] * u0[1], n[2] * u0[0] - n[0] * u0[2], n[0] * u0[1] - n[1] * u0[0]];
  const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const ang = (p) => Math.atan2(dot(v, p.map((x, q) => x - c[q])), dot(u, p.map((x, q) => x - c[q])));
  const uniq = pts.filter((p, i) => pts.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 0.5) === i);
  return uniq.sort((a, b) => ang(a) - ang(b));
}

/** New section along an axis ('x' | 'y' | 'z') through point o, or with normal n through o. Inside a model.op. */
export function addSection(model, { axis = 'x', n = null, o = [0, 0, 0], name = null, activate = true } = {}) {
  const N = n || AXES[axis] || AXES.x, L = Math.hypot(...N) || 1, nn = N.map((v) => Math.round((v / L) * 1e6) / 1e6);
  if (activate) for (const s of sectionsOf(model)) s.active = false;
  const k = sectionsOf(model).length + 1;
  const it = { id: uid('X'), type: 'section', name: name || `${t('Section')} ${k}`, n: nn, d: r1(dot(nn, o)), active: !!activate };
  model.annotations.push(it);
  return it;
}

// ---------------------------------------------------------------- viewport
const ST = { app: null, THREE: null, plane: null, planes: [], cap: null, suspended: false, svg: null, sig: '', ver: 0, drag: null, panel: null };

function boundsAll(app) {
  const V = app.viewer, ids = [...app.model.instances.keys()];
  const b = V.selectionBounds(ids), rb = V.roomBounds && app.model.room.walls.length ? V.roomBounds : null;
  if (b && rb) return { min: b.min.map((v, i) => Math.min(v, rb.min[i])), max: b.max.map((v, i) => Math.max(v, rb.max[i])) };
  return b || rb || { min: [0, -3000, 0], max: [4000, 0, 2600] };
}
const isCapable = (m) => m && !m.transparent && !(m.transmission > 0) && m.side !== ST.THREE.DoubleSide && m.side !== ST.THREE.BackSide;

/** Apply the active section to the viewport (clipping on materials of the content and the room, caps). */
export function applySection() {
  const app = ST.app;
  if (!app || !ST.THREE) return;
  const V = app.viewer, sec = ST.suspended ? null : activeSection(app.model);
  V.renderer.localClippingEnabled = true;
  if (sec) {
    // keep n·p <= d (model) → THREE plane (−n, d), then into world space
    ST.plane.set(new ST.THREE.Vector3(-sec.n[0], -sec.n[1], -sec.n[2]), sec.d);
    V.root.updateMatrixWorld();
    ST.plane.applyMatrix4(V.root.matrixWorld);
  }
  const planes = sec ? ST.planes : null;
  for (const g of [V.content, V.roomGroup]) g.traverse((o) => {
    if (o.userData.sectionCap) return;
    if (o.isMesh || o.isLine || o.isLineSegments) {
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && m.clippingPlanes !== planes) { m.clippingPlanes = planes; m.clipShadows = true; }
    }
    if (!o.isMesh) return;
    const cap = o.children.find((c) => c.userData.sectionCap);
    if (sec && !cap && isCapable(o.material)) {
      const c = new ST.THREE.Mesh(o.geometry, ST.cap);
      c.userData = { sectionCap: true, helper: true };
      c.raycast = () => {};
      c.castShadow = false; c.receiveShadow = false;
      o.add(c);
    } else if (!sec && cap) o.remove(cap);
    else if (cap && cap.geometry !== o.geometry) cap.geometry = o.geometry;
  });
  if (V.fixedSize === undefined) V.needsRender = true;
  ST.ver++;
}
let queued = false;
const queueApply = () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; applySection(); }); };

/** Make `id` the active section (null = none). op: record an undo step. */
export function setActive(app, id, { op = true } = {}) {
  const M = app.model, run = () => { for (const s of sectionsOf(M)) s.active = s.id === id; };
  if (op) M.op(id ? 'Section on' : 'Section off', run);
  else { run(); applySection(); app.autosave?.(); app.ui?.renderAll?.(); }
  if (id) ST.last = id;
  renderPanel();
}

// ---------------------------------------------------------------- overlay: plane outline + drag grip
const proj = (V, p) => V.project(V.root.position.clone().set(p[0], p[1], p[2]));
function gripOf(app, sec) {
  const poly = planeBoxPolygon(sec.n, sec.d, boundsAll(app));
  if (!poly.length) return null;
  const c = [0, 1, 2].map((q) => poly.reduce((s, p) => s + p[q], 0) / poly.length);
  return { poly, c };
}
export function overlayMarkup(app) {
  const V = app.viewer, sec = activeSection(app.model);
  if (!sec || V.renderHook || app.studio?.active || ST.hideOutline) return '';
  const g = gripOf(app, sec);
  if (!g) return '';
  const pts = g.poly.map((p) => proj(V, p));
  if (pts.some((p) => !p)) return '';
  const c = proj(V, g.c), e = proj(V, g.c.map((v, i) => v + sec.n[i] * 250));
  let h = `<polygon points="${pts.map((p) => p.join(',')).join(' ')}" fill="rgba(224,116,42,.06)" stroke="#e0742a" stroke-width="1.4" stroke-dasharray="7 4"/>`;
  if (c && e) h += `<line x1="${c[0]}" y1="${c[1]}" x2="${e[0]}" y2="${e[1]}" stroke="#e0742a" stroke-width="2"/><circle cx="${e[0]}" cy="${e[1]}" r="3" fill="#e0742a"/>`;
  if (c) h += `<circle cx="${c[0]}" cy="${c[1]}" r="8" fill="#e0742a" stroke="#fff" stroke-width="2" data-sec-grip="${sec.id}" style="pointer-events:auto;cursor:grab"/><text x="${c[0] + 12}" y="${c[1] - 10}" font-size="12" font-weight="600" fill="#9a3412" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(sec.name)}</text>`;
  return h;
}
function draw(force = false) {
  const app = ST.app;
  if (!app || !ST.svg) return;
  const V = app.viewer, c = V.camera;
  const sig = `${c.matrixWorld.elements.map((v) => v.toFixed(2)).join(',')}|${c.projectionMatrix.elements[0].toFixed(5)}|${V.container.clientWidth}x${V.container.clientHeight}|${ST.ver}|${!!V.renderHook}`;
  if (!force && sig === ST.sig) return;
  ST.sig = sig;
  ST.svg.innerHTML = overlayMarkup(app);
}
const loop = () => { try { draw(); } catch (e) { console.warn(e); } requestAnimationFrame(loop); };

function startDrag(app, id, e) {
  const V = app.viewer, sec = sectionsOf(app.model).find((x) => x.id === id), g = sec && gripOf(app, sec);
  if (!g) return;
  const a = proj(V, g.c), b = proj(V, g.c.map((v, i) => v + sec.n[i] * 100));
  if (!a || !b) return;
  const box = V.container.getBoundingClientRect();
  ST.drag = { sec, d0: sec.d, dir: [b[0] - a[0], b[1] - a[1]], m0: [e.clientX - box.left, e.clientY - box.top] };
  V.controls.enabled = false;
}
export function dragTo(app, mx, my) {
  const D = ST.drag; if (!D) return;
  const L2 = D.dir[0] ** 2 + D.dir[1] ** 2 || 1, mm = (((mx - D.m0[0]) * D.dir[0] + (my - D.m0[1]) * D.dir[1]) / L2) * 100;
  const g = app.viewer.snap?.enabled ? app.viewer.snap.grid : 1;
  D.sec.d = r1(D.d0 + Math.round(mm / g) * g);
  applySection(); draw(true);
  app.status(`${D.sec.name}: ${t('offset')} ${Math.round(D.sec.d - D.d0) >= 0 ? '+' : ''}${Math.round(D.sec.d - D.d0)} mm`);
}
export function endDrag(app) {
  const D = ST.drag; ST.drag = null;
  app.viewer.controls.enabled = true;
  if (!D || D.sec.d === D.d0) return;
  const d1 = D.sec.d; D.sec.d = D.d0; // so the undo snapshot holds the old offset
  app.model.op('Move section', () => { D.sec.d = d1; });
  renderPanel();
}

// ---------------------------------------------------------------- floating panel
function renderPanel() {
  const app = ST.app, P = ST.panel;
  if (!app || !P || P.hidden) return;
  const list = sectionsOf(app.model), act = activeSection(app.model);
  P.innerHTML = `<div style="display:flex;align-items:center;gap:6px;margin-bottom:6px"><b style="flex:1">${t('Section planes')}</b><button class="btn" data-sp="close" title="${t('Close')}">✕</button></div>
    <div class="btn-row" style="margin:0 0 6px"><button class="btn" data-sp="add" data-ax="x">+ X</button><button class="btn" data-sp="add" data-ax="y">+ Y</button><button class="btn" data-sp="add" data-ax="z">+ Z</button><button class="btn" data-sp="face">${t('On a face…')}</button></div>
    ${list.map((s) => `<div style="display:flex;align-items:center;gap:4px;padding:2px 0"><label class="check" style="flex:1;min-width:0"><input type="radio" name="sp-act" data-sp="act" data-id="${s.id}" ${s.active ? 'checked' : ''}/> ${esc(s.name)}</label>
      <input type="number" data-sp="d" data-id="${s.id}" value="${Math.round(s.d)}" step="10" style="width:70px" title="${t('Offset along the normal (mm)')}"/>
      <button class="btn" data-sp="flip" data-id="${s.id}" title="${t('Look from the other side')}">⇄</button><button class="btn" data-sp="del" data-id="${s.id}" title="${t('Delete')}">✕</button></div>`).join('') || `<div class="hint">${t('No section planes yet.')}</div>`}
    ${list.length ? `<div class="btn-row" style="margin-top:6px"><button class="btn ${act ? '' : 'primary'}" data-sp="toggle">${act ? t('Sections off') : t('Sections on')}</button></div>` : ''}
    <p class="hint" style="margin:6px 0 0">${t('Drag the orange dot to move the cut. Each scene remembers its section.')}</p>`;
}
function openPanel(app) {
  const V = app.viewer;
  if (!ST.panel) {
    const P = document.createElement('div');
    P.className = 'sec-panel';
    P.setAttribute('style', 'position:absolute;right:10px;top:54px;z-index:7;width:290px;background:var(--panel,#fff);color:inherit;border:1px solid var(--line,#d0d5db);border-radius:10px;padding:10px;box-shadow:0 6px 24px rgba(0,0,0,.18);font-size:12px');
    V.container.append(P);
    P.addEventListener('pointerdown', (e) => e.stopPropagation());
    P.addEventListener('click', (e) => {
      const b = e.target.closest('[data-sp]'); if (!b) return;
      const a = b.dataset.sp, id = b.dataset.id, M = app.model;
      if (a === 'close') { P.hidden = true; return; }
      if (a === 'add') return newSection(app, b.dataset.ax);
      if (a === 'face') return pickFace(app);
      if (a === 'act') return setActive(app, id);
      if (a === 'toggle') return toggle(app);
      const s = sectionsOf(M).find((x) => x.id === id);
      if (!s) return;
      if (a === 'flip') M.op('Flip section', () => { s.n = s.n.map((v) => -v || 0); s.d = -s.d || 0; });
      if (a === 'del') M.op('Delete section', () => { M.annotations = M.annotations.filter((x) => x.id !== id); });
      renderPanel();
    });
    P.addEventListener('change', (e) => {
      const b = e.target.closest('[data-sp="d"]'); if (!b) return;
      const s = sectionsOf(app.model).find((x) => x.id === b.dataset.id);
      if (s && Number.isFinite(Number(b.value))) app.model.op('Move section', () => { s.d = r1(Number(b.value)); });
    });
    ST.panel = P;
  }
  ST.panel.hidden = false;
  renderPanel();
}
export function newSection(app, axis = 'x', where = null) {
  const V = app.viewer, sel = app.model.selected();
  const b = where ? null : sel.length ? V.selectionBounds(sel.map((i) => i.id)) : boundsAll(app);
  const o = where || b.min.map((v, i) => (v + b.max[i]) / 2);
  const it = app.model.op('Add section', () => addSection(app.model, { axis, o }));
  ST.last = it.id;
  renderPanel();
  return it;
}
export function toggle(app) {
  const act = activeSection(app.model), list = sectionsOf(app.model);
  if (!list.length) return newSection(app, 'x');
  if (act) { ST.last = act.id; return setActive(app, null); }
  return setActive(app, list.find((s) => s.id === ST.last)?.id || list.at(-1).id);
}
function pickFace(app) {
  const V = app.viewer, box = V.container, tip = document.createElement('div');
  tip.className = 'floating';
  tip.textContent = t('Click a face: the section is placed on it and cuts away what is in front · Esc to cancel');
  box.append(tip);
  let down = null;
  const stop = () => { tip.remove(); box.removeEventListener('pointerdown', onDown, true); box.removeEventListener('pointerup', onUp, true); window.removeEventListener('keydown', onKey, true); };
  function onDown(e) { down = { x: e.clientX, y: e.clientY }; }
  function onUp(e) {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) { down = null; return; }
    down = null; e.stopPropagation();
    V.setPointer(e);
    const hit = V.hits([V.content, V.roomGroup])[0];
    if (!hit) return;
    const { p, n } = V.toModel(hit);
    if (!n) return;
    stop();
    let N = [n.x, n.y, n.z];
    const i = N.map(Math.abs).indexOf(Math.max(...N.map(Math.abs)));
    if (Math.abs(N[i]) > 0.996) N = [0, 0, 0].map((_, k) => (k === i ? Math.sign(N[i]) : 0));
    const it = app.model.op('Add section', () => addSection(app.model, { n: N, o: [p.x, p.y, p.z] }));
    ST.last = it.id; renderPanel();
  }
  function onKey(e) { if (e.key === 'Escape') { e.stopImmediatePropagation(); stop(); } }
  box.addEventListener('pointerdown', onDown, true);
  box.addEventListener('pointerup', onUp, true);
  window.addEventListener('keydown', onKey, true);
}

// ---------------------------------------------------------------- render panel note
const NOTE = 'Section cuts are not shown in renders';
function renderNote(app) {
  const root = document.querySelector('#inspector');
  if (!root) return;
  const want = app.studio?.active && !!activeSection(app.model);
  const has = root.querySelector('.sec-render-note');
  if (want && !has) { const p = document.createElement('p'); p.className = 'hint sec-render-note'; p.style.cssText = 'margin:8px 0;padding:6px 8px;border-radius:6px;background:rgba(224,116,42,.12);color:#9a3412'; p.textContent = t(NOTE); root.prepend(p); }
  else if (!want && has) has.remove();
}

register.command('sec-panel', (app) => openPanel(app), { menu: 'tools', label: 'Section planes…', group: 'Modelling', desc: 'Cut the model along X, Y, Z or on a face to show the inside of units' });
register.command('sec-x', (app) => { newSection(app, 'x'); openPanel(app); });
register.command('sec-y', (app) => { newSection(app, 'y'); openPanel(app); });
register.command('sec-z', (app) => { newSection(app, 'z'); openPanel(app); });
register.command('sec-toggle', (app) => toggle(app), { menu: 'tools', label: 'Sections on / off', group: 'Modelling' });
register.inspector({
  id: 'sec-tools', title: 'Section', kinds: { includes: () => true }, applies: () => true,
  html: () => `<div class="btn-row"><button class="btn" data-act="sec-x" title="${t('Cut through the middle of the selection')}">✂ X</button><button class="btn" data-act="sec-y">✂ Y</button><button class="btn" data-act="sec-z">✂ Z</button><button class="btn" data-act="sec-toggle">${t('Sections on / off')}</button></div>`,
});
register.sq({
  Section: 'Prerje', 'Section planes': 'Rrafshet e prerjes', 'Section planes…': 'Rrafshet e prerjes…', 'Sections on / off': 'Prerjet ndez / fik', 'Sections on': 'Ndiz prerjet', 'Sections off': 'Fik prerjet',
  'Cut the model along X, Y, Z or on a face to show the inside of units': 'Prit modelin sipas X, Y, Z ose në një faqe për të treguar brendësinë e elementeve',
  'On a face…': 'Në një faqe…', 'Offset along the normal (mm)': 'Zhvendosja sipas normales (mm)', 'Look from the other side': 'Shiko nga ana tjetër', 'No section planes yet.': 'Ende nuk ka rrafshe prerjeje.',
  'Drag the orange dot to move the cut. Each scene remembers its section.': 'Tërhiq pikën portokalli për të lëvizur prerjen. Çdo skenë mban mend prerjen e vet.',
  'Click a face: the section is placed on it and cuts away what is in front · Esc to cancel': 'Kliko një faqe: prerja vendoset mbi të dhe heq çfarë është përpara · Esc për të anuluar',
  [NOTE]: 'Prerjet nuk shfaqen në render', 'Cut through the middle of the selection': 'Prit në mes të zgjedhjes', offset: 'zhvendosja', Close: 'Mbyll',
  'Add section': 'Shto prerje', 'Move section': 'Lëviz prerjen',
});

if (HAS_DOM) REGISTRY.onStart.push(async (app) => {
  ST.app = app;
  const THREE = (ST.THREE = await import('three'));
  ST.plane = new THREE.Plane(); ST.planes = [ST.plane];
  ST.cap = new THREE.MeshBasicMaterial({ color: CAP_COLOUR, side: THREE.BackSide, clippingPlanes: ST.planes });
  ST.cap.userData.sectionCap = true;
  const V = app.viewer;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4');
  V.container.append(svg);
  ST.svg = svg;
  svg.addEventListener('pointerdown', (e) => { const id = e.target.closest?.('[data-sec-grip]')?.dataset.secGrip; if (!id) return; e.stopPropagation(); e.preventDefault(); startDrag(app, id, e); });
  window.addEventListener('pointermove', (e) => { if (!ST.drag) return; const r = V.container.getBoundingClientRect(); dragTo(app, e.clientX - r.left, e.clientY - r.top); });
  window.addEventListener('pointerup', () => { if (ST.drag) endDrag(app); });
  app.model.on((type, data) => {
    if (type === 'selection') return;
    if (type === 'op' && data?.name === 'Save scene') { const s = app.model.scenes.at(-1); if (s) s.section = activeSection(app.model)?.id || null; }
    queueApply(); ST.ver++;
    if (type === 'op' || type === 'reset') renderPanel();
  });
  // styles rebuild materials and objects; scenes bring their section back
  const setStyle = V.setStyle.bind(V);
  V.setStyle = (patch) => { setStyle(patch); applySection(); };
  const applyCam = V.applyCameraState.bind(V);
  V.applyCameraState = (s) => { applyCam(s); if (s && 'section' in s && (s.section === null || sectionsOf(app.model).some((x) => x.id === s.section))) setActive(app, s.section, { op: false }); };
  // PROFIN Render does not clip: suspend while rendering, tell the user in the render panel
  const S = app.studio;
  if (S) {
    const start = S.start.bind(S);
    S.start = async (...a) => { ST.suspended = true; applySection(); try { return await start(...a); } finally { if (!S.active) { ST.suspended = false; applySection(); } renderNote(app); } };
    S.on?.((type) => { if (type === 'stop') { ST.suspended = false; applySection(); } setTimeout(() => renderNote(app), 0); });
    const ins = document.querySelector('#inspector');
    if (ins) new MutationObserver(() => renderNote(app)).observe(ins, { childList: true });
  }
  REGISTRY.annotationOverlayExtra = (a) => overlayMarkup(a);
  app.sections = { add: (axis, o) => newSection(app, axis, o), setActive: (id, o) => setActive(app, id, o), toggle: () => toggle(app), apply: applySection, panel: () => openPanel(app), draw: () => draw(true), list: () => sectionsOf(app.model), startDrag: (id, e) => startDrag(app, id, e), dragTo: (x, y) => dragTo(app, x, y), endDrag: () => endDrag(app), state: ST };
  applySection();
  loop();
});
