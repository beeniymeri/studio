// Right-click menu in the viewport: the actions that fit what is under the pointer (a unit, several units,
// a group, a wall, an opening, or empty space). Entries run app commands, so they match the menus and shortcuts.

import { REGISTRY } from '../core/registry.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = (s) => document.querySelector(s);

function itemsFor(app, pick) {
  const M = app.model, V = app.viewer, sel = M.selected(), room = M.selectedRoomItem();
  const defs = sel.map((i) => M.definitions.get(i.defId)).filter(Boolean);
  const cabs = defs.filter((d) => d.kind === 'cabinet' && !['wall', 'tall', 'wardrobe'].includes(d.spec.type));
  const one = sel.length === 1 ? defs[0] : null;
  const out = [];
  const add = (label, run, key, { disabled = false, check } = {}) => out.push({ label, run, key, disabled, check });
  const hr = () => out.push({ hr: true });
  if (sel.length) {
    const what = one ? one.label || one.name : `${sel.length} items`;
    out.push({ head: what });
    add('Duplicate', 'duplicate', 'Ctrl D');
    add('Copy', 'copy', 'Ctrl C');
    add('Delete', 'delete', 'Del');
    hr();
    if (one?.kind === 'cabinet') add('Edit parts', () => V.enterEdit(sel[0].id), 'Double-click');
    if (one && M.usageOf(one.id) > 1) add(`Make unique (${M.usageOf(one.id)} copies)`, 'make-unique');
    if (defs.some((d) => d.kind === 'cabinet')) add('Open / close doors', 'toggle-open', 'O');
    if (cabs.length) add('Worktop over selection', 'worktop', 'W');
    if (sel.length > 1) add('Make group', 'group', 'G');
    if (one?.kind === 'group') add('Explode group', 'explode');
    if (one) add('Save to My library', 'save-library');
    hr();
    add('Zoom to selection', 'zoom-sel', 'F');
    add('Hide', 'hide');
    if (REGISTRY.commands['ms-mirror']) add('Mirror / flip…', 'ms-mirror');
  } else if (room?.kind === 'wall') {
    out.push({ head: 'Wall' });
    add('Add window', () => app.placeOpening('window'));
    add('Add door', () => app.placeOpening('door'));
    add('Flip side', 'wall-flip');
    hr();
    add('Delete wall', 'wall-delete');
  } else if (room) {
    out.push({ head: 'Opening' });
    add('Delete', 'opening-delete');
  } else {
    if (app.clipboard?.length) add('Paste', 'paste', 'Ctrl V');
    add('Select all', 'select-all', 'Ctrl A');
    hr();
    add('Zoom to fit', 'zoom-ext', 'Shift Z');
    add(V.walk ? 'Leave the walk' : 'Walk through', 'walk', 'V');
    add('Hide walls facing me', 'toggle-cutaway', '', { check: V.cutaway });
    hr();
    add('Draw walls', () => V.setTool('wall'), 'L');
    add('New kitchen wizard…', 'wizard');
    if (M.instances.size && [...M.instances.values()].some((i) => i.hidden)) add('Show all', 'unhide');
  }
  return out;
}

export function installContextMenu(app) {
  const V = app.viewer, el = V.renderer.domElement;
  let menu = null, downAt = null;
  const close = () => { menu?.remove(); menu = null; };
  el.addEventListener('pointerdown', (e) => { if (e.button === 2) downAt = { x: e.clientX, y: e.clientY }; close(); });
  document.addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target)) close(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (app.studio.active || V.walk || V.editCtx) return;
    if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 6) return; // a right-drag pans
    if (V.placing) { V.cancelPlacement(); return; }
    V.setPointer(e);
    const pick = V.pickAny();
    const id = pick?.id || (pick?.roomId !== 'FLOOR' ? pick?.roomId : null);
    if (id && !app.model.selection.has(id)) app.model.select([id], 'replace');
    else if (!id) app.model.clearSelection();
    const items = itemsFor(app, pick);
    close();
    menu = document.createElement('div');
    menu.className = 'dropdown ctx-menu';
    menu.innerHTML = items.map((it, i) => it.hr ? '<hr/>' : it.head ? `<div class="dd-head">${esc(it.head)}</div>`
      : `<button data-i="${i}" ${it.disabled ? 'disabled' : ''} class="${it.check ? 'checked' : ''}" ${it.check !== undefined ? 'data-check="1"' : ''}>${esc(it.label)}${it.key ? `<kbd>${esc(it.key)}</kbd>` : ''}</button>`).join('');
    document.body.appendChild(menu);
    const w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = `${Math.min(e.clientX, innerWidth - w - 8)}px`;
    menu.style.top = `${Math.min(e.clientY, innerHeight - h - 8)}px`;
    menu.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-i]');
      if (!b) return;
      const it = items[Number(b.dataset.i)];
      close();
      if (typeof it.run === 'function') it.run(); else app.cmd(it.run);
    });
  });
  V.on((type) => { if (type === 'tool' || type === 'placing') close(); });
}
