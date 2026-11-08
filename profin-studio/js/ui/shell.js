// Application shell: grouped Tools menu, command palette (Ctrl K), collapsible and resizable side panels,
// view controls, tooltips with shortcuts, stacked toasts, the empty-scene card and the keyboard-shortcut sheet.
// Everything here is presentation; the commands it runs are the ones in main.js and the feature modules.

import { REGISTRY } from '../core/registry.js';
import { STYLES, paletteGroups } from '../core/materials.js';
import { defThumb, swatchCSS } from './thumbs.js';
import { installContextMenu } from './contextmenu.js';
import { installViewCube } from './viewcube.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const icon = (id) => `<svg viewBox="0 0 24 24"><use href="#${id}"/></svg>`;

/** Module commands without a group are filed by their command prefix. */
const GROUP_BY_PREFIX = { plan: 'Room', profile: 'Modelling', mat: 'Materials', joint: 'Production', ms: 'Modelling', an: 'Modelling', sec: 'Modelling' };
const GROUP_ORDER = ['Kitchen', 'Room', 'Design', 'Modelling', 'Materials', 'Presentation', 'Production', 'Project', 'View', 'Tools'];
const GROUP_ICONS = { Kitchen: 'i-chef', Room: 'i-room', Design: 'i-board', Modelling: 'i-cube', Materials: 'i-materials', Presentation: 'i-scenes', Production: 'i-reports', Project: 'i-folder', View: 'i-eye', Tools: 'i-settings' };

const groupOf = (e) => e.group || GROUP_BY_PREFIX[e.cmd.split('-')[0]] || 'Tools';

/** Tools menu: module commands grouped under headings, three columns, with their descriptions. */
export function buildToolsMenu(app) {
  const dd = $('#tools-menu');
  if (!dd) return;
  const entries = REGISTRY.menu.filter((e) => !e.menu || e.menu === 'tools');
  if (!entries.length) { dd.innerHTML = '<button disabled>No tools yet</button>'; return; }
  const groups = [...new Set([...GROUP_ORDER, ...entries.map(groupOf)])].filter((g) => entries.some((e) => groupOf(e) === g));
  const cols = [[], [], [], []], load = [0, 0, 0, 0];
  for (const g of groups) { // balance the three columns by entry count
    const n = entries.filter((e) => groupOf(e) === g).length + 1.2;
    const i = load.indexOf(Math.min(...load));
    cols[i].push(g); load[i] += n;
  }
  const col = (names) => `<div class="mega-col">${names.map((g) => `<div class="dd-head">${icon(GROUP_ICONS[g] || 'i-settings')}${esc(g)}</div>${entries.filter((e) => groupOf(e) === g).map((e) => `<button data-cmd="${esc(e.cmd)}" ${e.desc ? `title="${esc(e.desc)}"` : ''}>${esc(e.label)}</button>`).join('')}`).join('')}</div>`;
  dd.innerHTML = `<div class="mega-grid">${cols.map(col).join('')}</div>
    <div class="mega-foot"><span>${entries.length} tools from feature modules · press <kbd>Ctrl K</kbd> to search them all</span>${REGISTRY.commands.launcher ? '<button class="btn sm" data-cmd="launcher">All tools…</button>' : ''}</div>`;
}

// ---------------------------------------------------------------- panels
const PANEL_KEY = 'profin-panels';
function applyPanels(app) {
  const st = app.panels;
  const root = $('#app');
  root.classList.toggle('left-collapsed', !!st.leftCollapsed);
  root.classList.toggle('insp-pinned', !!st.inspectorPinned);
  root.classList.toggle('insp-open', !!st.inspectorPinned || !!app._inspCtx);
  $$('.rail-cmd[data-cmd="toggle-right"]').forEach((b) => b.classList.toggle('on', !!st.inspectorPinned));
  document.documentElement.style.setProperty('--left-w', `${st.leftW}px`);
  document.documentElement.style.setProperty('--right-w', `${st.rightW}px`);
  store.set(PANEL_KEY, st);
  app.viewer?.onResize?.();
  window.dispatchEvent(new Event('resize'));
}
function bindResizer(app, id, key, sign) {
  const el = $(id);
  if (!el) return;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    el.classList.add('active');
    const x0 = e.clientX, w0 = app.panels[key];
    const move = (ev) => { app.panels[key] = Math.max(220, Math.min(560, w0 + sign * (ev.clientX - x0))); applyPanels(app); };
    const up = () => { el.classList.remove('active'); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  });
  el.addEventListener('dblclick', () => { app.panels[key] = key === 'leftW' ? 312 : 328; applyPanels(app); });
}

// ---------------------------------------------------------------- tooltips
function bindTooltips() {
  const tip = $('#tip');
  if (!tip) return;
  let timer = null, cur = null;
  const show = (el) => {
    const text = el.dataset.tip || el.getAttribute('title');
    if (!text) return;
    if (el.hasAttribute('title')) { el.dataset.tip = text; el.removeAttribute('title'); } // keep ours, drop the native one
    cur = el;
    tip.innerHTML = `${esc(el.dataset.tip)}${el.dataset.key ? `<kbd>${esc(el.dataset.key)}</kbd>` : ''}`;
    const r = el.getBoundingClientRect(), below = r.bottom + 8, w = tip.offsetWidth || 120;
    tip.style.left = `${Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2))}px`;
    tip.style.top = `${below + 40 > innerHeight ? r.top - tip.offsetHeight - 8 : below}px`;
    tip.classList.add('show');
  };
  const hide = () => { clearTimeout(timer); tip.classList.remove('show'); cur = null; };
  document.addEventListener('pointerover', (e) => {
    const el = e.target.closest?.('#topbar [title], #topbar [data-tip], #tools [title], #tools [data-tip], .viewctl [title], .viewctl [data-tip], .tabs [title], .tabs [data-tip], .insp-bar [title], .insp-bar [data-tip], #swapbar .cc[title], #swapbar .cc[data-tip], #statusbar [title], #statusbar [data-tip]');
    if (!el || el === cur) return;
    hide();
    clearTimeout(timer);
    timer = setTimeout(() => show(el), 350);
  });
  document.addEventListener('pointerout', (e) => { if (cur && !cur.contains(e.relatedTarget)) hide(); else if (!cur) clearTimeout(timer); });
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('keydown', hide, true);
}

// ---------------------------------------------------------------- toasts
const TOAST_ICON = { info: 'i-info', ok: 'i-check', warn: 'i-warn' };
export function toast(msg, kind = 'info', opts = {}) {
  const box = $('#toasts');
  if (!box) return;
  const t = document.createElement('div');
  t.className = `toast ${kind}`;
  t.innerHTML = `${icon(TOAST_ICON[kind] || 'i-info')}<span></span>`;
  t.querySelector('span').textContent = msg;
  if (opts.action) { // one button in the toast (e.g. "Apply to 4 siblings"); clicking it runs the action and closes the toast
    const b = document.createElement('button');
    b.className = 'btn sm toast-act';
    b.textContent = opts.action.label;
    b.addEventListener('click', (e) => { e.stopPropagation(); go(); opts.action.run(); });
    t.appendChild(b);
  }
  box.appendChild(t);
  while (box.children.length > 4) box.firstElementChild.remove();
  requestAnimationFrame(() => t.classList.add('show'));
  const go = () => { t.classList.remove('show'); setTimeout(() => t.remove(), 220); };
  const ms = Math.min(opts.action ? 9000 : 7000, (opts.action ? 5000 : 2600) + msg.length * 28);
  let h = setTimeout(go, ms);
  t.addEventListener('pointerenter', () => clearTimeout(h));
  t.addEventListener('pointerleave', () => { h = setTimeout(go, 1200); });
  t.addEventListener('click', go);
}

// ---------------------------------------------------------------- empty-scene card & status
function emptyCard(app) {
  let el = $('#empty-scene');
  const empty = !app.model.instances.size && !app.model.room.walls.length;
  if (!empty) { el?.remove(); return; }
  if (el) return;
  el = document.createElement('div');
  el.id = 'empty-scene';
  el.className = 'empty-scene';
  el.innerHTML = `<div><h3>Start your project</h3><p>Generate a complete kitchen in seconds, draw a room, or build furniture board by board.</p>
    <div class="btn-row"><button class="btn primary" data-cmd="wizard">${icon('i-chef')} New kitchen</button><button class="btn" data-cmd="new-room">${icon('i-room')} Empty room</button><button class="btn" data-tool="wall">${icon('i-wall')} Draw walls</button><button class="btn" data-cmd="open">${icon('i-folder')} Open…</button></div></div>`;
  $('#viewport').appendChild(el);
}

/** Refresh the parts of the shell that follow the model: project title, counts, empty-scene card. */
export function refreshShell(app) {
  const M = app.model;
  const title = $('#project-title b');
  if (title) title.textContent = app.projectName();
  const meta = $('#status-meta');
  if (meta) {
    const defs = M.definitions, n = M.instances.size;
    let units = 0;
    for (const i of M.instances.values()) if (defs.get(i.defId)?.kind === 'cabinet') units++;
    const sel = M.selection.size;
    meta.innerHTML = n ? `<span><b>${units}</b> units</span><span><b>${n}</b> items</span>${sel ? `<span><b>${sel}</b> selected</span>` : ''}` : '';
  }
  emptyCard(app);
}
/** The inspector card shows itself while there is something to inspect (selection, wall, render, part edit) or when pinned. */
export function setInspectorContext(app, has) {
  if (app._inspCtx === !!has) return;
  app._inspCtx = !!has;
  $('#app').classList.toggle('insp-open', !!app.panels?.inspectorPinned || app._inspCtx);
}
export function savedFlash() {
  const d = $('#save-dot');
  if (!d) return;
  d.classList.add('flash');
  clearTimeout(d._t);
  d._t = setTimeout(() => d.classList.remove('flash'), 1400);
}
export function syncViewButtons(app) {
  const v = app.viewer.lastView || 'iso';
  $$('.viewctl [data-view]').forEach((b) => { const on = b.dataset.view === v; b.classList.toggle('on', on && !b.closest('.dropdown')); b.classList.toggle('checked', on && !!b.closest('.dropdown')); });
}

// ---------------------------------------------------------------- keyboard shortcut sheet
const SHORTCUTS = [
  ['Tools', [['Space', 'Select'], ['M', 'Move'], ['Q', 'Rotate'], ['B', 'Paint'], ['D', 'Board'], ['P', 'Push/Pull'], ['L', 'Walls'], ['T', 'Measure']]],
  ['Model', [['O', 'Open / close doors'], ['W', 'Worktop over selection'], ['G', 'Make group'], ['R', 'Rotate while placing'], ['Alt+click', 'Place several copies'], ['Double-click', 'Edit the parts of a unit'], ['Arrows', 'Nudge the selection'], ['PgUp / PgDn', 'Nudge up / down'], ['Shift+arrows', 'Nudge ×10'], ['Del', 'Delete']]],
  ['View', [['1–6', '3D, plan, front, right, back, left'], ['Shift Z', 'Zoom to fit'], ['Shift P', 'Plan beside 3D'], ['F', 'Zoom to selection'], ['Shift (held)', 'Keep the inference showing'], ['V', 'Walk through (W A S D, drag to look)'], ['[', 'Library panel'], [']', 'Inspector panel'], ['Left drag', 'Orbit'], ['Right drag', 'Pan'], ['Wheel', 'Zoom'], ['Ctrl+drag', 'Box select (Shift adds)'], ['Right-click', 'Context menu']]],
  ['Project', [['Ctrl K', 'Search tools, units, materials'], ['Ctrl S', 'Save project'], ['Ctrl Z / Y', 'Undo / redo'], ['Ctrl C / V', 'Copy / paste'], ['Ctrl D', 'Duplicate'], ['Ctrl A', 'Select all'], ['R', 'Render'], ['Esc', 'Cancel · exit render · deselect'], ['?', 'This sheet']]],
];
export function showShortcuts(app) {
  app.modal('Keyboard shortcuts', `<div class="sk-grid" style="margin-top:12px">${SHORTCUTS.map(([g, rows]) => `<div><h4>${esc(g)}</h4>${rows.map(([k, l]) => `<div class="sk-row"><span>${esc(l)}</span><kbd>${esc(k)}</kbd></div>`).join('')}</div>`).join('')}</div>
    <p class="hint" style="margin-top:14px">Type a size in <b>Measurements</b> (bottom right) while drawing walls or boards, or with one item selected: <code>600,720,560</code> + Enter.</p>`, { narrow: true });
}

// ---------------------------------------------------------------- command palette
const TOOL_ICONS = { select: 'i-select', move: 'i-move', rotate: 'i-rotate', paint: 'i-paint', board: 'i-board', push: 'i-push', wall: 'i-wall', tape: 'i-tape' };
function paletteItems(app) {
  const items = [];
  for (const b of $$('#tools [data-tool]')) items.push({ type: 'Tools', title: b.dataset.tip || b.title || b.textContent.trim(), key: b.dataset.key, icon: icon(TOOL_ICONS[b.dataset.tool] || 'i-select'), run: () => app.viewer.setTool(b.dataset.tool) });
  const seen = new Set();
  for (const m of $$('.appmenu section[data-mpane]')) {
    const menu = { file: 'File', edit: 'Edit', view: 'View' }[m.dataset.mpane];
    if (!menu) continue;
    for (const b of m.querySelectorAll('[data-cmd]')) {
      if (seen.has(b.dataset.cmd)) continue;
      seen.add(b.dataset.cmd);
      items.push({ type: menu, title: b.childNodes[0].textContent.trim(), key: b.querySelector('kbd')?.textContent, icon: icon(menu === 'View' ? 'i-eye' : menu === 'File' ? 'i-folder' : 'i-settings'), cmd: b.dataset.cmd });
    }
  }
  for (const e of REGISTRY.menu) if (!seen.has(e.cmd)) { seen.add(e.cmd); items.push({ type: groupOf(e), title: e.label.replace(/…$/, ''), sub: e.desc || '', icon: icon(GROUP_ICONS[groupOf(e)] || 'i-settings'), cmd: e.cmd }); }
  for (const s of STYLES) items.push({ type: 'Styles', title: s.name, sub: 'Apply this style to the whole kitchen', icon: `<span class="swatch" style="width:18px;height:18px;margin:0;background:${swatchCSS(s.front)}"></span>`, run: () => app.applyStyle(s.id) });
  for (const [group, list] of paletteGroups()) for (const m of list) items.push({ type: 'Materials', title: m.name, sub: `${group} · paint`, icon: `<span class="swatch" style="width:18px;height:18px;margin:0;background:${swatchCSS(m.key)}"></span>`, run: () => { app.setPaint(m.key); app.ui.showTab('materials'); app.ui.renderMaterials(); } });
  app.model.scenes.forEach((s) => items.push({ type: 'Scenes', title: s.name, sub: 'Go to this saved view', icon: icon('i-scenes'), run: () => app.viewer.applyCameraState(s) }));
  return items;
}
function catalogItems(app, q) {
  const out = [];
  if (q.length < 2) return out;
  for (const e of app.ui._entries || app.ui.entries()) {
    if (!`${e.title} ${e.sub} ${e.cat}`.toLowerCase().includes(q)) continue;
    out.push({ type: 'Add to the scene', title: e.title, sub: `${e.cat}${e.meta ? ` · ${e.meta}` : ''}`, icon: e.thumb ?? (e.spec ? defThumb({ kind: 'cabinet', spec: e.spec }, 26) : '◻'), run: () => app.ui.placeEntry(e) });
    if (out.length >= 14) break;
  }
  return out;
}
const score = (it, q) => {
  const t = it.title.toLowerCase(), words = t.split(/[\s·,/]+/);
  if (t === q) return 0;
  if (t.startsWith(q)) return 1;
  if (words.some((w) => w.startsWith(q))) return 2;
  if (t.includes(q)) return 3;
  if ((it.sub || '').toLowerCase().includes(q) || it.type.toLowerCase().includes(q)) return 4;
  return -1;
};
export function openPalette(app) {
  const host = $('#cmdk');
  if (!host || host.classList.contains('open')) return;
  const base = paletteItems(app);
  let rows = [], sel = 0;
  host.innerHTML = `<div class="pal-card"><div class="pal-input">${icon('i-search')}<input placeholder="Search tools, units, materials, commands…" autocomplete="off" spellcheck="false"/><kbd>Esc</kbd></div><div class="pal-list"></div>
    <div class="pal-foot"><span><kbd>↑</kbd><kbd>↓</kbd> choose</span><span><kbd>Enter</kbd> run</span><span><kbd>Esc</kbd> close</span></div></div>`;
  host.classList.add('open');
  const input = host.querySelector('input'), list = host.querySelector('.pal-list');
  const close = () => { host.classList.remove('open'); host.innerHTML = ''; document.removeEventListener('keydown', onKey, true); };
  const render = () => {
    const q = input.value.trim().toLowerCase();
    let found;
    if (!q) found = [...base.filter((i) => i.type === 'Tools'), ...base.filter((i) => ['File', 'Edit'].includes(i.type)).slice(0, 8)];
    else found = [...base.map((i) => ({ i, s: score(i, q) })).filter((x) => x.s >= 0).sort((a, b) => a.s - b.s).map((x) => x.i), ...catalogItems(app, q), ...(REGISTRY.paletteSources || []).flatMap((fn) => { try { return fn(app, q) || []; } catch { return []; } })].slice(0, 48); // modules add results (help, recipes)
    rows = found;
    sel = Math.min(sel, Math.max(0, rows.length - 1));
    let last = '';
    list.innerHTML = rows.map((r, i) => `${r.type !== last ? `<div class="pal-head">${esc((last = r.type))}</div>` : ''}<div class="pal-row ${i === sel ? 'on' : ''}" data-i="${i}"><div class="ic">${r.icon}</div><div><b>${esc(r.title)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</div>${r.key ? `<kbd>${esc(r.key)}</kbd>` : `<span class="tag">${esc(r.type)}</span>`}</div>`).join('') || '<div class="empty">Nothing found.</div>';
    list.querySelector('.pal-row.on')?.scrollIntoView({ block: 'nearest' });
  };
  const run = (i) => { const r = rows[i]; if (!r) return; close(); if (r.cmd) app.cmd(r.cmd); else r.run(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(rows.length - 1, sel + 1); render(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); render(); }
    if (e.key === 'Enter') { e.preventDefault(); run(sel); }
  };
  document.addEventListener('keydown', onKey, true);
  input.addEventListener('input', () => { sel = 0; render(); });
  list.addEventListener('click', (e) => { const r = e.target.closest('[data-i]'); if (r) run(Number(r.dataset.i)); });
  list.addEventListener('pointermove', (e) => { const r = e.target.closest('[data-i]'); if (r && Number(r.dataset.i) !== sel) { sel = Number(r.dataset.i); list.querySelectorAll('.pal-row').forEach((x) => x.classList.toggle('on', x === r)); } });
  host.addEventListener('click', (e) => { if (e.target === host) close(); });
  render();
  input.focus();
}

// ---------------------------------------------------------------- install
export function installShell(app) {
  app.panels = { leftW: 330, rightW: 324, leftCollapsed: true, inspectorPinned: false, ...store.get(PANEL_KEY, {}) };
  if (innerWidth < 860) { app.panels.leftCollapsed = true; app.panels.inspectorPinned = false; }
  applyPanels(app);
  bindResizer(app, '#left-resizer', 'leftW', 1);
  bindResizer(app, '#right-resizer', 'rightW', -1);
  bindTooltips();
  REGISTRY.commands['toggle-left'] ||= (A) => { A.panels.leftCollapsed = !A.panels.leftCollapsed; applyPanels(A); };
  REGISTRY.commands['toggle-right'] ||= (A) => { A.panels.inspectorPinned = !A.panels.inspectorPinned; applyPanels(A); };
  REGISTRY.commands.shortcuts ||= (A) => showShortcuts(A);
  REGISTRY.commands.palette ||= (A) => openPalette(A);
  REGISTRY.commands['project-title'] ||= (A) => { if (REGISTRY.commands['project-info']) return A.cmd('project-info'); const n = prompt('Project name', A.projectName()); if (n) { A.model.meta = { ...A.model.meta, name: n }; refreshShell(A); A.autosave(); } };
  $('#palette-btn')?.addEventListener('click', () => openPalette(app));
  $('#project-title')?.addEventListener('click', () => app.cmd('project-title'));
  // the rail: a tab opens its panel; the active tab closes it again
  let wasOpenTab = false;
  $('#left .tabs')?.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-tab]'); wasOpenTab = !!b && b.classList.contains('on') && !app.panels.leftCollapsed; });
  $('#left .tabs')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    app.panels.leftCollapsed = wasOpenTab;
    applyPanels(app);
  });
  // app menu tabs (File / Edit / View / Tools)
  $('.appmenu')?.addEventListener('click', (e) => {
    const t = e.target.closest('[data-mtab]');
    if (!t) return;
    e.stopPropagation();
    $$('.appmenu [data-mtab]').forEach((x) => x.classList.toggle('on', x === t));
    $$('.appmenu [data-mpane]').forEach((x) => x.classList.toggle('on', x.dataset.mpane === t.dataset.mtab));
  });
  // close any open menu with Escape or a click elsewhere (main.js handles clicks inside menus)
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $$('.menu.open').forEach((m) => m.classList.remove('open')); });
  buildToolsMenu(app);
  installContextMenu(app);
  installViewCube(app);
  app.viewer.on((type, on) => { if (type === 'walk') { $('#walk-btn')?.classList.toggle('on', !!on); $('#app').classList.toggle('walking', !!on); if (!on) app.statusForSelection(); } });
  refreshShell(app);
  syncViewButtons(app);
}
