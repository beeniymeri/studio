// Side panels and inspector.

import { CATALOG, CATEGORY_ORDER, BOARDS_CATALOG, FAMILIES, PARAM_FAMILIES, buildDef, describeDef, variantCount, accessoryName } from '../core/catalog.js';
import { syncViewButtons, setInspectorContext } from './shell.js';
import { TYPES, LEG_STYLES, PROFILES } from '../core/cabinet.js';
import { FINISHES, STYLES, materialName, paletteGroups, boardsIn, allBoards } from '../core/materials.js';
import { HANDLES, HINGES, RUNNERS, LIFTS } from '../data/hardware.js';
import { OPENING_TYPES, wallFrame } from '../core/room.js';
import { TAGS } from '../core/model.js';
import { REGISTRY } from '../core/registry.js';
import { QUALITY, LIGHTING, OUTPUT, ENGINES, BEAMS } from '../view/render.js';
import { cabinetThumb, defThumb, swatchCSS } from './thumbs.js';
import { onSwatchesReady } from '../core/textures.js';
import * as photo from '../render/photo-materials.js';
import * as renderUI from '../render/ui.js';
import { vlist } from './vlist.js';

const THUMBS = new WeakMap(); // catalogue thumbnails, drawn when a row first shows
const thumbOf = (e) => e.thumb ?? (THUMBS.get(e.spec) || (THUMBS.set(e.spec, cabinetThumb(e.spec, 38)), THUMBS.get(e.spec)));

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = (s) => document.querySelector(s);
const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(label)}</option>`;
const num = (attr, label, val, extra = '') => `<label class="f"><span>${label}</span><input type="number" ${attr} value="${val ?? ''}" ${extra}/></label>`;
const sel = (attr, label, cur, options, cls = '') => `<label class="f ${cls}"><span>${label}</span><select ${attr}>${options.map(([v, l]) => opt(v, l, cur)).join('')}</select></label>`;
const selectField = (...a) => sel(...a); // alias: renderInspector has a local `sel` (the selection)
const chk = (attr, label, cur) => `<label class="check"><input type="checkbox" ${attr} ${cur ? 'checked' : ''}/> ${label}</label>`;
const S = (p) => `data-bind="spec.${p}"`;
const mats = (...groups) => boardsIn(...groups).map((b) => [b.code, b.name]);
const EDGES = [['-', 'None'], ['0.4 mm', '0.4 mm'], ['1 mm', '1 mm'], ['2 mm', '2 mm ABS']];
const METALS = Object.entries(FINISHES).filter(([, f]) => f.group === 'Metals').map(([k, f]) => [k, f.name]);
const ZONE_KINDS = [['door', 'Door'], ['drawer', 'Drawer'], ['glass', 'Glass door'], ['flap', 'Lift-up'], ['appliance', 'Appliance']];

function setPath(o, path, v) { const ks = path.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] ??= {}), o)[last] = v; }

export class UI {
  constructor(app) {
    this.app = app;
    this.model = app.model;
    this.viewer = app.viewer;
    this.cat = 'Base units';
    this.query = '';
    this.open = new Set(['transform', 'dims', 'fronts', 'variant', 'r-engine', 'r-recipes', 'r-light', 'r-quality', 'room']);
    document.querySelectorAll('.tabs').forEach((tabs) => tabs.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      tabs.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      tabs.parentElement.querySelectorAll('.pane').forEach((p) => p.classList.toggle('on', p.dataset.pane === b.dataset.tab));
    }));
    this.bindCatalog();
    this.bindInspector();
    $('#out-search').addEventListener('input', () => this.renderOutliner());
    this.renderQuickSwap();
    this.renderCatalog();
    this.renderMaterials();
    this.renderAll();
    onSwatchesReady(() => { this.renderMaterials(); if (this.model.selection.size) this.renderInspector(); }); // texture thumbnails arrive after start-up
  }
  renderAll() { this.renderOutliner(); this.renderDefs(); this.renderTags(); this.renderScenes(); this.renderMaterials(); this.renderInspector(); this.renderQuickSwap(); }
  showTab(name) { document.querySelector(`.tabs [data-tab="${name}"]`)?.click(); }

  // ---------------------------------------------------------------- Add library
  bindCatalog() {
    $('#cat-search').addEventListener('input', (e) => { this.query = e.target.value.trim().toLowerCase(); this.renderCatalog(); });
    $('#cat-groups').addEventListener('click', (e) => {
      if (e.target.closest('[data-catpick]')) return this.toggleCategoryPicker();
      const c = e.target.closest('[data-cat]');
      if (c) { this.cat = c.dataset.cat; this.query = ''; $('#cat-search').value = ''; this.closeCategoryPicker(); this.renderCatalog(); }
    });
    $('#cat-groups').addEventListener('input', (e) => { if (e.target.dataset.cpq !== undefined) this.filterCategoryPicker(e.target.value); });
    $('#cat-groups').addEventListener('keydown', (e) => {
      if (e.target.dataset.cpq === undefined) return;
      if (e.key === 'Escape') { e.stopPropagation(); this.closeCategoryPicker(); $('#cat-search').focus(); }
      if (e.key === 'Enter') { const b = [...this._cp.querySelectorAll('.cp-list button')].find((x) => x.style.display !== 'none'); if (b) b.click(); }
    });
    document.addEventListener('pointerdown', (e) => { if (this._cp && !e.target.closest('.cat-popover, [data-catpick]')) this.closeCategoryPicker(); }, true);
    $('#cat-list').addEventListener('click', (e) => {
      if (this._dragged) { this._dragged = false; return; } // a drag that started here already placed (or cancelled)
      const fav = e.target.closest('[data-fav]');
      if (fav) { REGISTRY.catalogView?.toggleFav(fav.dataset.fav); return this.renderCatalog(); }
      const it = e.target.closest('[data-kind]');
      if (!it) return;
      const { kind, key } = it.dataset;
      if (kind === 'lib-del') return this.app.removeLibrary(Number(key));
      const ent = (this._entries || this.entries()).find((x) => x.kind === kind && x.key === key);
      if (ent) this.placeEntry(ent);
    });
    // drag an item out of the library and drop it in the scene (mouse only: a touch drag scrolls the list)
    let drag = null;
    $('#cat-list').addEventListener('pointerdown', (e) => {
      const it = e.target.closest('[data-kind]');
      if (!it || e.button !== 0 || e.pointerType !== 'mouse' || e.target.closest('button')) return;
      drag = { x: e.clientX, y: e.clientY, kind: it.dataset.kind, key: it.dataset.key, started: false };
    });
    window.addEventListener('pointermove', (e) => {
      if (!drag || drag.started || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
      drag.started = true;
      const ent = (this._entries || this.entries()).find((x) => x.kind === drag.kind && x.key === drag.key);
      if (!ent || drag.kind === 'lib-del') { drag = null; return; }
      this.placeEntry(ent);
      if (this.viewer.placing) { this.viewer.placing.viaDrag = true; this._dragged = true; }
    });
    window.addEventListener('pointerup', (e) => {
      if (!drag) return;
      const d = drag; drag = null;
      if (!d.started) return;
      if (e.target !== this.viewer.renderer.domElement && this.viewer.placing?.viaDrag) this.viewer.cancelPlacement(); // dropped outside the scene
      setTimeout(() => { this._dragged = false; }, 0);
    });
  }
  /** Start placing a library entry (also used by the command palette). */
  placeEntry(ent) {
    const { kind, key } = ent, lv = REGISTRY.catalogView;
    if (lv) { lv.touch(ent); if (lv.isVirtual(this.cat) && !this.query) setTimeout(() => this.renderCatalog(), 0); }
    if (kind === 'cab') this.app.placeCatalog(CATALOG.find((c) => c.code === key));
    if (kind === 'board') this.app.placePanel(BOARDS_CATALOG.find((b) => b.code === key));
    if (kind === 'acc') this.app.placeAccessory(key, 0);
    if (kind === 'opening') this.app.placeOpening(key);
    if (kind === 'lib') this.app.placeLibrary(Number(key));
    if (REGISTRY.placeEntry?.[kind]) REGISTRY.placeEntry[kind](this.app, key); // module entries (real props…)
  }
  /** Category picker: a searchable popover with every category, grouped (built-in, series, classic, mine). */
  toggleCategoryPicker() { this._cp ? this.closeCategoryPicker() : this.openCategoryPicker(); }
  closeCategoryPicker() { this._cp?.remove(); this._cp = null; }
  openCategoryPicker() {
    const btn = $('[data-catpick]');
    if (!btn) return;
    const all = this._entries || this.entries(), lv = REGISTRY.catalogView;
    const count = (c) => all.filter((e) => e.cat === c).length;
    const cats = CATEGORY_ORDER.filter((c) => count(c));
    const groups = [['Shortcuts', lv?.chips() || []], ['Kitchen & furniture', cats.filter((c) => !REGISTRY.categories.includes(c))], ['Series', cats.filter((c) => REGISTRY.categories.includes(c) && !c.startsWith('Classic'))], ['Classic series', cats.filter((c) => c.startsWith('Classic'))], ['Mine', this.app.library.length ? ['My library'] : []]].filter(([, l]) => l.length);
    const pop = document.createElement('div');
    pop.className = 'cat-popover';
    pop.innerHTML = `<input class="search" data-cpq placeholder="Find a category…" autocomplete="off"/><div class="cp-list">${groups.map(([g, list]) => `<div class="dd-head">${esc(g)}</div>${list.map((c) => `<button data-cat="${esc(c)}" class="${c === this.cat ? 'on' : ''}"><span>${esc(c)}</span>${lv?.isVirtual(c) ? '' : `<span class="n">${count(c)}</span>`}</button>`).join('')}`).join('')}</div>`;
    const r = btn.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(innerWidth - 308, r.left))}px`;
    pop.style.top = `${r.bottom + 6}px`;
    pop.style.maxHeight = `${Math.min(520, innerHeight - r.bottom - 20)}px`;
    $('#cat-groups').appendChild(pop);
    this._cp = pop;
    pop.querySelector('input').focus();
    pop.querySelector('.on')?.scrollIntoView({ block: 'center' });
  }
  filterCategoryPicker(q) {
    q = q.trim().toLowerCase();
    const list = this._cp?.querySelector('.cp-list');
    if (!list) return;
    list.querySelectorAll('button').forEach((b) => { b.style.display = !q || b.textContent.toLowerCase().includes(q) ? '' : 'none'; });
    list.querySelectorAll('.dd-head').forEach((h) => { let n = h.nextElementSibling, any = false; while (n && !n.classList.contains('dd-head')) { if (n.style.display !== 'none') any = true; n = n.nextElementSibling; } h.style.display = any ? '' : 'none'; });
  }
  entries() {
    const out = [];
    for (const c of CATALOG) out.push({ cat: c.category, kind: 'cab', key: c.code, title: c.name, sub: c.code, meta: `${c.w}×${c.h}×${c.d}`, thumb: null, spec: c.spec, w: c.w, h: c.h, d: c.d });
    for (const b of BOARDS_CATALOG) out.push({ cat: 'Boards & panels', kind: 'board', key: b.code, title: b.name, sub: 'Free board · resizable', meta: '', thumb: '▮', w: b.spec.w, h: b.spec.h, d: b.spec.d });
    for (const [k, f] of Object.entries(FAMILIES)) out.push({ cat: f.group, kind: 'acc', key: k, title: f.label, sub: `${variantCount(k)} variants · Quick swap`, meta: '', thumb: f.icon });
    for (const [k, o] of Object.entries(OPENING_TYPES)) out.push({ cat: 'Room', kind: 'opening', key: k, title: o.label, sub: `${o.w}×${o.h} · click on a wall`, meta: '', thumb: k === 'door' ? '🚪' : '🪟' });
    this.app.library.forEach((l, i) => {
      let bb = null;
      try { bb = buildDef(l.defs[0], (id) => l.defs.find((d) => d.id === id)).bbox; } catch { /* old entry */ }
      const dims = bb ? { w: Math.round(bb.max[0] - bb.min[0]), d: Math.round(bb.max[1] - bb.min[1]), h: Math.round(bb.max[2] - bb.min[2]) } : {};
      out.push({ cat: 'My library', kind: 'lib', key: String(i), title: l.name, sub: `${l.defs.length} definitions`, meta: '', thumb: '⭐', del: true, ...dims });
    });
    return out;
  }
  renderCatalog() {
    const all = (this._entries = this.entries());
    const lv = REGISTRY.catalogView; // optional: favourites / recent / size filters (js/modules/library-tools.js)
    // pinned chips (favourites, recent, the first built-in categories) + a picker for every category
    const pinned = [...(lv?.chips() || []), ...CATEGORY_ORDER.slice(0, 4).filter((c) => all.some((e) => e.cat === c))];
    const picked = !this.query && !pinned.includes(this.cat);
    $('#cat-groups').innerHTML = `<button class="chip picker ${picked ? 'on' : ''}" data-catpick title="All categories">${esc(picked ? this.cat : 'All categories')} <svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>`
      + pinned.map((c) => `<button class="chip ${c === this.cat && !this.query ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
    const q = this.query;
    const found = lv ? lv.filter(all, { cat: this.cat, query: q }) : all.filter((e) => (q ? `${e.title} ${e.sub} ${e.cat}`.toLowerCase().includes(q) : e.cat === this.cat));
    if (lv) {
      let tb = $('#cat-tools');
      if (!tb) { tb = document.createElement('div'); tb.id = 'cat-tools'; $('#cat-groups').after(tb); }
      tb.innerHTML = lv.toolbar(found.length);
      lv.bindToolbar(tb, () => this.renderCatalog());
    }
    // every match is listed; only the rows in view are in the DOM (virtual list)
    const L = $('#cat-list');
    if (L._vl && (L._vl.items !== found)) L._vl.kb = null;
    vlist(L, found, (e, vi) => `<div class="item" data-vi="${vi}" data-kind="${e.kind}" data-key="${esc(e.key)}" title="Click, then click in the scene to place">
      <div class="thumb">${thumbOf(e)}</div><div><div class="t1">${esc(e.title)}</div><div class="t2">${esc(e.sub)}${e.meta ? ` <span class="dims">${esc(e.meta)}</span>` : ''}</div></div>
      <div class="meta">${lv ? lv.decorate(e) : ''}${e.del ? `<button class="icon-btn" data-kind="lib-del" data-key="${e.key}" title="Remove from library">✕</button>` : ''}</div></div>`, { empty: `<div class="empty">${esc(lv ? lv.empty(q ? '' : this.cat) : 'Nothing found.')}</div>` });
  }

  // ---------------------------------------------------------------- materials & styles
  renderMaterials() {
    $('#styles').innerHTML = STYLES.map((s) => `<button class="style-card" data-style="${s.id}"><div class="sw">${[s.front, s.worktop, s.body, s.floor].map((k) => `<span style="background:${swatchCSS(k)}"></span>`).join('')}</div><b>${esc(s.name)}</b></button>`).join('');
    $('#styles').onclick = (e) => { const b = e.target.closest('[data-style]'); if (b) this.app.applyStyle(b.dataset.style); };
    const mv = REGISTRY.materialView; // optional: folders, bulk import, editing (js/modules/material-manager.js)
    let html = `<label class="check photo-toggle" title="Real wood, stone, concrete, tiles and fabric from Poly Haven (CC0), downloaded when a finish is used. Needs internet."><input type="checkbox" data-photo ${photo.settings.on ? 'checked' : ''}/> Photographic textures <span class="hint-inline">Poly Haven, CC0</span></label>`;
    html += mv ? mv.html(this) : `<button class="btn" data-import style="width:100%;margin-bottom:6px">+ Import your own texture (photo)…</button>`;
    for (const [group, items] of paletteGroups()) {
      if (mv && group === 'My materials') continue;
      const del = group === 'My materials' ? `<div class="list" style="margin:4px 0">${items.map((m) => `<div class="out-item item" style="padding:3px 6px"><span class="t2"><span class="swatch" style="background:${swatchCSS(m.key)}"></span>${esc(m.name)} · ${esc(m.group)} · ${m.mm} mm</span><button class="icon-btn" data-delmat="${m.key}" title="Remove">✕</button></div>`).join('')}</div>` : '';
      html += `<div class="pal-group"><span>${esc(group)}</span>${del}<div class="pal">${items.map((m) => `<button data-paint="${m.key}" title="${esc(m.name)}" style="background:${swatchCSS(m.key)}" class="${this.viewer.paintKey === m.key ? 'on' : ''}"></button>`).join('')}</div></div>`;
    }
    $('#palette').innerHTML = html;
    $('#palette').onchange = (e) => { if (e.target.dataset.photo !== undefined) { photo.setEnabled(e.target.checked); this.app.toast(e.target.checked ? 'Photographic textures on: they download as finishes are used.' : 'Photographic textures off.'); return; } mv?.change(e, this); };
    $('#palette').onclick = (e) => {
      if (mv?.click(e, this)) return;
      if (e.target.closest('[data-import]')) return this.app.importTexture();
      const d = e.target.closest('[data-delmat]');
      if (d) return this.app.removeMaterial(d.dataset.delmat);
      const b = e.target.closest('[data-paint]');
      if (b) { this.app.setPaint(b.dataset.paint); this.renderMaterials(); }
    };
  }

  // ---------------------------------------------------------------- outliner, definitions, tags, scenes
  renderOutliner() {
    const q = $('#out-search').value.trim().toLowerCase();
    const rows = [...this.model.instances.values()].map((i) => ({ i, d: this.model.definitions.get(i.defId) }))
      .filter(({ i, d }) => !q || `${d?.name} ${i.name} ${d?.label}`.toLowerCase().includes(q))
      .sort((a, b) => a.i.pos[2] - b.i.pos[2] || a.i.pos[0] - b.i.pos[0]);
    const el = $('#outliner');
    vlist(el, rows, ({ i, d }, vi) => `<div class="item out-item ${this.model.selection.has(i.id) ? 'on' : ''}" data-vi="${vi}" data-inst="${i.id}">
      <div><div class="t1">${esc(i.name || d?.label || d?.name)}</div><div class="t2">${esc(d?.name)} · ${esc(describeDef(d))}</div></div>
      <div class="row-actions"><button class="icon-btn" data-act="hide" title="Show/hide">${i.hidden ? '◌' : '◉'}</button><button class="icon-btn" data-act="lock" title="Lock">${i.locked ? '🔒' : '🔓'}</button></div></div>`, { rowH: 44, empty: '<div class="empty">The model is empty.</div>' });
    el.onclick = (e) => {
      const row = e.target.closest('[data-inst]');
      if (!row) return;
      const id = row.dataset.inst, act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'hide') return this.model.op('Show/hide', () => this.model.updateInstance(id, (i) => { i.hidden = !i.hidden; }));
      if (act === 'lock') return this.model.op('Lock', () => this.model.updateInstance(id, (i) => { i.locked = !i.locked; }));
      this.model.select([id], e.shiftKey || e.ctrlKey ? 'toggle' : 'replace');
    };
  }
  renderDefs() {
    const el = $('#defs');
    el.innerHTML = [...this.model.definitions.values()].map((d) => `<div class="item" data-def="${d.id}" title="Select all its instances">
      <div class="thumb">${defThumb(d, 36)}</div><div><div class="t1">${esc(d.name)}</div><div class="t2">${esc(describeDef(d))}</div></div><div class="meta">${this.model.usageOf(d.id)}×</div></div>`).join('') || '<div class="empty">No definitions.</div>';
    el.onclick = (e) => { const r = e.target.closest('[data-def]'); if (r) this.model.select(this.model.instancesOf(r.dataset.def).map((i) => i.id)); };
  }
  renderTags() {
    const all = [...TAGS, ...Object.keys(this.model.tags).filter((t) => !TAGS.includes(t))]; // the core layers, then the modules' (Dimensions, Services, Staging…)
    $('#tags').innerHTML = all.map((t) => `<label class="check" style="padding:3px 0"><input type="checkbox" data-tag="${esc(t)}" ${this.model.tags[t] !== false ? 'checked' : ''}/> ${esc(t)}</label>`).join('')
      + REGISTRY.tagsPanel.map((f) => { try { return f(this.app); } catch (e) { console.warn(e); return ''; } }).join('');
    $('#tags').onchange = (e) => { const t = e.target.dataset.tag; if (t) this.model.op('Tag ' + t, () => { this.model.tags[t] = e.target.checked; }); };
  }
  renderScenes() {
    const el = $('#scenes');
    el.innerHTML = this.model.scenes.map((s, i) => `<div class="item scene-item" data-scene="${i}"><div class="thumb scene-thumb">${s.thumb ? `<img src="${s.thumb}" alt=""/>` : '<svg viewBox="0 0 24 24"><use href="#i-scenes"/></svg>'}</div><div><div class="t1">${esc(s.name)}</div><div class="t2">${s.ortho ? 'Parallel' : 'Perspective'} view</div></div>
      <div class="row-actions">${REGISTRY.scenes.row.map((f) => { try { return f(s, i); } catch { return ''; } }).join('')}<button class="icon-btn" data-act="render" title="Render this view">✨</button><button class="icon-btn" data-act="rename" title="Rename">✎</button><button class="icon-btn" data-act="del" title="Delete">✕</button></div></div>`).join('') || '<div class="empty">No scenes yet.</div>';
    el.onclick = (e) => {
      const row = e.target.closest('[data-scene]');
      if (!row) return;
      const i = Number(row.dataset.scene), act = e.target.closest('[data-act]')?.dataset.act, s = this.model.scenes[i];
      if (act === 'del') return this.model.op('Delete scene', () => this.model.scenes.splice(i, 1));
      if (act === 'rename') { const n = prompt('Scene name', s.name); if (n) this.model.op('Rename scene', () => { s.name = n; }); return; }
      if (act && REGISTRY.scenes.acts[act]) return REGISTRY.scenes.acts[act](this.app, s, i);
      for (const f of REGISTRY.scenes.apply) { try { f(this.app, s); } catch (err) { console.warn(err); } }
      this.viewer.applyCameraState(s);
      if (act === 'render') setTimeout(() => this.app.cmd('render'), 450);
    };
  }

  /** Quick-swap strip at the bottom of the viewport. It follows the selection: parameter swaps for units,
   *  variants for an accessory, and "Quick add" accessory chips when nothing is selected. */
  renderQuickSwap() {
    const el = $('#quickswap'), bar = $('#swapbar'), title = bar.querySelector('.cb-title');
    const sel = this.model.selected(), defs = sel.map((i) => this.model.definitions.get(i.defId)).filter(Boolean);
    const cabs = defs.filter((d) => d.kind === 'cabinet'), acc = sel.length === 1 && defs[0]?.kind === 'accessory' ? defs[0] : null;
    const params = cabs.length ? Object.entries(PARAM_FAMILIES).map(([k, f]) => `<button class="cc param" data-cc="${k}" title="${esc(f.label)}: next variant on the selected units"><span>${f.icon}</span>${esc(f.label)}</button>`).join('') + '<span class="cc-sep"></span>' : '';
    const fams = Object.entries(FAMILIES);
    if (acc) fams.sort(([a], [b]) => (a === acc.spec.family ? -1 : b === acc.spec.family ? 1 : 0));
    const accs = fams.map(([k, f]) => { const on = acc?.spec.family === k; return `<button class="cc ${on ? 'on' : ''}" data-cc="${k}" title="${on ? `${esc(f.label)}: next variant (${acc.spec.variant + 1}/${variantCount(k)})` : `${esc(f.label)}: ${acc ? 'swap for this' : 'place one'}`}"><span>${f.icon}</span>${esc(f.label)} <span class="n">${on ? `${acc.spec.variant + 1}/${variantCount(k)}` : variantCount(k)}</span></button>`; }).join('');
    el.innerHTML = params + accs;
    const what = cabs.length ? (cabs.length === 1 && sel.length === 1 ? cabs[0].label || cabs[0].name : `${cabs.length} units`) : acc ? acc.label : '';
    title.innerHTML = what ? `Quick swap<b>${esc(what)}</b>` : 'Quick add';
    bar.classList.toggle('empty', false);
    el.onclick = (e) => { const b = e.target.closest('[data-cc]'); if (b) this.app.quickSwap(b.dataset.cc); };
  }

  // ---------------------------------------------------------------- inspector
  bindInspector() {
    const root = $('#inspector');
    root.addEventListener('toggle', (e) => { const d = e.target.closest?.('details[data-sec]'); if (d) d.open ? this.open.add(d.dataset.sec) : this.open.delete(d.dataset.sec); }, true);
    root.addEventListener('change', (e) => this.onChange(e));
    root.addEventListener('input', (e) => { if (e.target.dataset.live) this.onChange(e, true); });
    root.addEventListener('click', (e) => this.onClick(e));
  }
  sec(id, title, body) { return `<details class="sec" data-sec="${id}" ${this.open.has(id) ? 'open' : ''}><summary>${title}</summary>${body}</details>`; }

  renderInspector() {
    const root = $('#inspector'), bar = $('#insp-title');
    const titled = (t, html) => { if (bar) bar.textContent = t; root.innerHTML = html; };
    syncViewButtons(this.app);
    setInspectorContext(this.app, this.app.studio.active || !!this.viewer.editCtx || !!this.model.selectedRoomItem() || this.model.selection.size > 0);
    if (this.app.studio.active) return titled('Render', this.renderPanel());
    if (this.viewer.editCtx) return titled('Edit parts', this.partInspector(this.viewer.editCtx));
    const roomItem = this.model.selectedRoomItem();
    if (roomItem && !this.model.selected().length) return titled('Room', roomItem.kind === 'wall' ? this.wallInspector(roomItem.item) : this.openingInspector(roomItem.item));
    const sel = this.model.selected();
    if (!sel.length) return titled('Scene', this.emptyInspector());
    if (sel.length > 1) return titled(`${sel.length} selected`, this.multiInspector(sel));
    if (bar) bar.textContent = 'Selection';
    const inst = sel[0], def = this.model.definitions.get(inst.defId);
    const n = this.model.usageOf(def.id);
    let html = `<div class="insp-head"><div class="thumb">${defThumb(def, 50)}</div><div>
      <h3>${esc(def.label || def.name)}</h3><p>${esc(def.name)} · ${esc(describeDef(def))}</p>
      <span class="badge ${n > 1 ? 'warn' : ''}" title="Editing the definition changes every copy">${n} cop${n > 1 ? 'ies — edits change all' : 'y'}</span>
      ${n > 1 ? `<div style="margin-top:6px"><button class="btn" data-act="make-unique">Make unique</button></div>` : ''}</div></div>`;
    html += this.sec('transform', 'Position', `<div class="fields">
      <label class="f span"><span>Name</span><input data-ib="name" value="${esc(inst.name)}" placeholder="(optional)"/></label>
      ${num('data-ib="pos.0"', 'X (red)', inst.pos[0])}${num('data-ib="pos.1"', 'Y (green)', inst.pos[1])}
      ${num('data-ib="pos.2"', 'Height Z', inst.pos[2])}${num('data-ib="rot" step="90"', 'Rotation °', inst.rot)}
      ${chk('data-ib="hidden"', 'Hidden', inst.hidden)}${chk('data-ib="locked"', 'Locked', inst.locked)}</div>`);
    html += this.controller();
    if (def.kind === 'cabinet') html += this.cabinetSections(def);
    else if (def.kind === 'worktop') html += this.worktopSections(def);
    else if (def.kind === 'panel') html += this.panelSections(def);
    else if (def.kind === 'group') html += this.groupSections(def);
    else if (FAMILIES[def.spec?.family]) html += this.accessorySections(def);
    // module sections for other kinds: entries with kinds: ['group' | 'panel' | 'worktop' | 'accessory' | …]
    if (def.kind !== 'cabinet') for (const sec of REGISTRY.inspector) if (sec.kinds?.includes(def.kind) && sec.applies(def.spec, def)) html += this.sec(sec.id, sec.title, sec.html(def.spec, { num, sel: selectField, chk, opt, esc, S, mats, def, inst, model: this.model }));
    html += `<div class="btn-row" style="margin-top:8px"><button class="btn" data-act="duplicate">Duplicate</button><button class="btn danger" data-act="delete">Delete</button>${def.kind === 'cabinet' ? '<button class="btn" data-act="edit">Edit parts</button>' : ''}</div>`;
    root.innerHTML = html;
  }

  emptyInspector() {
    const ic = (id) => `<svg viewBox="0 0 24 24"><use href="#${id}"/></svg>`;
    return `<div class="empty"><div class="empty-icon">${ic('i-select')}</div><b>Nothing selected</b>Click an item in the 3D view, or add one from the library.</div>
    <div class="quick-actions">
      <button class="btn" data-act="wizard">${ic('i-chef')}Kitchen wizard</button>
      <button class="btn" data-act="tool-wall">${ic('i-wall')}Draw walls</button>
      <button class="btn" data-act="add-window">${ic('i-window')}Add window</button>
      <button class="btn gold" data-act="render">${ic('i-render')}Render</button>
    </div>
    ${this.sec('room', 'Room', this.roomFields())}
    ${REGISTRY.inspector.filter((x) => x.kinds?.includes('scene') && x.applies(null, null)).map((x) => this.sec(x.id, x.title, x.html(null, { num, chk, opt, esc, mats, model: this.model }))).join('')}
    ${this.sec('keys', 'Shortcuts', `<div class="shortcuts">
      <kbd>Space</kbd>Select <kbd>M</kbd>Move <kbd>Q</kbd>Rotate <kbd>B</kbd>Paint <kbd>L</kbd>Walls <kbd>T</kbd>Measure<br>
      <kbd>R</kbd>Rotate while placing · Render <kbd>Alt</kbd>+click place many<br>
      <kbd>O</kbd>Open/close doors <kbd>W</kbd>Worktop <kbd>G</kbd>Group<br>
      <kbd>Arrows</kbd>Nudge <kbd>PgUp/PgDn</kbd>Up/down <kbd>1–6</kbd>Views<br>
      <kbd>Double-click</kbd>Edit parts <kbd>Esc</kbd>Cancel<br>
      Left drag orbit · right drag pan · wheel zoom</div>`)}`;
  }
  roomFields() {
    const R = this.model.room;
    return `<div class="fields">
      ${num('data-room="height"', 'Ceiling height', R.height)}${num('data-wallt', 'New wall thickness', this.viewer.wallT)}
      ${sel('data-room="floorMat"', 'Floor', R.floorMat, Object.entries(FINISHES).filter(([, f]) => f.group === 'Floors').map(([k, f]) => [k, f.name]), 'span')}
      ${sel('data-room="wallMat"', 'Walls', R.wallMat, Object.entries(FINISHES).filter(([, f]) => f.group === 'Walls').map(([k, f]) => [k, f.name]), 'span')}
      ${chk('data-room="showWalls"', 'Show walls', R.showWalls !== false)}${chk('data-room="ceiling"', 'Ceiling in renders', R.ceiling !== false)}
    </div><div class="btn-row"><button class="btn" data-act="new-room">New rectangular room…</button></div>`;
  }

  multiInspector(sel) {
    const cabs = sel.filter((i) => this.model.definitions.get(i.defId)?.kind === 'cabinet');
    return `<div class="insp-head"><div><h3>${sel.length} items selected</h3><p>${cabs.length} units</p></div></div>
    ${this.controller()}
    ${this.sec('align', 'Align (to the first selected)', `<div class="pad">${[['left', 'Left'], ['right', 'Right'], ['front', 'Front'], ['back', 'Back'], ['bottom', 'Bottom'], ['top', 'Top'], ['cx', 'Centre X'], ['cy', 'Centre Y']].map(([k, l]) => `<button class="btn" data-align="${k}">${l}</button>`).join('')}</div>
    <div class="btn-row"><button class="btn" data-act="sequence">Line up side by side →</button></div>`)}
    <div class="btn-row"><button class="btn primary" data-act="worktop" ${cabs.length ? '' : 'disabled'}>Worktop over selection</button><button class="btn" data-act="group">Make group</button><button class="btn" data-act="duplicate">Duplicate</button><button class="btn danger" data-act="delete">Delete</button></div>
    ${REGISTRY.inspector.filter((x) => x.kinds?.includes('multi') && x.applies(null, null, sel)).map((x) => this.sec(x.id, x.title, x.html(null, { num, chk, opt, esc, S, mats, selection: sel, model: this.model }))).join('')}`;
  }

  controller() {
    return this.sec('controller', 'Move & arrange', `<div class="fields"><label class="f"><span>Step (mm)</span><input type="number" id="ctrl-step" value="${this.app.ctrl.step}"/></label><label class="f"><span>Gap for copies</span><input type="number" id="ctrl-gap" value="${this.app.ctrl.gap}"/></label></div>
      <div class="pad"><button class="btn" data-move="-1,0,0">−X</button><button class="btn" data-move="1,0,0">+X</button><button class="btn" data-move="0,-1,0">−Y</button><button class="btn" data-move="0,1,0">+Y</button>
      <button class="btn" data-move="0,0,-1">−Z</button><button class="btn" data-move="0,0,1">+Z</button><button class="btn" data-rot="-90">⟲ 90°</button><button class="btn" data-rot="90">⟳ 90°</button></div>
      <div class="btn-row"><button class="btn" data-act="snap" title="Butt against the nearest neighbour">🧲 Snap</button><button class="btn" data-chain="left">⇤ Copy</button><button class="btn" data-chain="right">Copy ⇥</button><button class="btn" data-chain="up">Copy ⤒</button><button class="btn" data-act="toggle-open">Open/close</button></div>`);
  }

  cabinetSections(def) {
    const s = def.spec, data = buildDef(def);
    let h = this.sec('dims', 'Size', `<div class="fields">
      ${sel(S('type'), 'Type', s.type, [...Object.entries(TYPES), ...Object.entries(REGISTRY.cabinetTypes)].map(([k, t]) => [k, t.label]), 'span')}
      ${num(S('w'), 'Width', s.w, 'min="100" step="10"')}${num(S('h'), 'Height', s.h, 'min="100" step="10"')}
      ${num(S('d'), 'Depth', s.d, 'min="100" step="10"')}${num(S('plinth'), 'Legs / plinth', s.plinth, 'min="0" step="10"')}</div>
      <p class="hint">Tip: type <code>W,H,D</code> in Measurements (bottom right).</p>`);
    h += this.sec('style', 'Look', `<div class="fields">
      ${sel(S('mat.front'), 'Fronts', s.mat.front, mats('Fronts', 'Carcass'), 'span')}
      ${sel(S('mat.body'), 'Carcass', s.mat.body, mats('Carcass'), 'span')}
      ${sel(S('handle.code'), 'Handle', s.handle.code, [['none', 'No handle'], ...HANDLES.map((x) => [x.code, x.name])])}
      ${sel(S('handle.finish'), 'Handle finish', s.handle.finish, [...METALS, ['FRONT', 'Same as fronts']])}
      ${chk(S('handleless.on'), 'Handleless (channel)', s.handleless.on)}
      ${sel(S('handleless.profile'), 'Channel', s.handleless.profile, PROFILES.map((p, i) => [i, p.name]))}
      ${sel(S('legStyle'), 'Legs', s.legStyle, LEG_STYLES.map((l, i) => [i, l.name]), 'span')}
      ${s.type === 'wall' ? chk(S('led'), 'LED strip underneath', s.led) : ''}</div>`);
    const zones = (s.zones || []).map((z, i) => `<div class="zone"><select data-zone="${i}" data-zf="kind">${ZONE_KINDS.map(([k, l]) => opt(k, l, z.kind)).join('')}</select>
      <input type="number" data-zone="${i}" data-zf="n" value="${z.n || 1}" min="1" max="4" title="Fronts side by side"/>
      <input type="number" data-zone="${i}" data-zf="h" value="${z.h ?? ''}" placeholder="auto" title="Front height (empty = share the rest)"/>
      <button class="icon-btn" data-zone-del="${i}" title="Remove">✕</button></div>
      ${z.kind === 'appliance' ? `<div class="zone"><select data-zone="${i}" data-zf="app">${opt('oven', 'Oven', z.app)}${opt('micro', 'Microwave', z.app)}</select></div>` : ''}`).join('');
    h += this.sec('fronts', 'Fronts (bottom → top)', `<div class="zone" style="font-size:11px;color:var(--muted)"><span>Kind</span><span>Count</span><span>Height</span><span></span></div>
      ${zones || '<p class="hint">No fronts — open shelving.</p>'}
      <div class="btn-row"><button class="btn" data-zone-add="door">+ Door</button><button class="btn" data-zone-add="drawer">+ Drawer</button><button class="btn" data-zone-add="appliance">+ Appliance</button></div>
      <div class="fields">${sel(S('hingeSide'), 'Single door opens', s.hingeSide, [['left', 'Hinged left'], ['right', 'Hinged right']])}
      ${num(S('gaps.between'), 'Gap between fronts', s.gaps.between, 'step="0.5"')}${num(S('gaps.side'), 'Side gap', s.gaps.side, 'step="0.5"')}${num(S('gaps.top'), 'Top gap', s.gaps.top, 'step="0.5"')}
      ${s.type === 'cornerL' ? num(S('arm2'), 'Second arm length', s.arm2) + sel(S('side'), 'Corner side', s.side, [['right', 'Right corner'], ['left', 'Left corner']]) : ''}
      ${s.type === 'corner' ? num(S('blindWidth'), 'Blind part', s.blindWidth) + sel(S('blindSide'), 'Blind side', s.blindSide, [['right', 'Right'], ['left', 'Left']]) : ''}</div>`);
    h += this.sec('construct', 'Construction', `<div class="fields">
      ${num(S('t'), 'Board thickness', s.t)}${num(S('ft'), 'Front thickness', s.ft)}${num(S('bt'), 'Back thickness', s.bt)}${num(S('railDepth'), 'Rail depth', s.railDepth)}
      ${sel(S('bottomMode'), 'Bottom', s.bottomMode, [['under', 'Under the sides'], ['between', 'Between the sides']])}
      ${sel(S('topMode'), 'Top', s.topMode, [['rails', 'Two rails'], ['full', 'Full top']])}
      ${sel(S('topPlace'), 'Top position', s.topPlace, [['between', 'Between the sides'], ['over', 'Over the sides']])}
      ${sel(S('backMode'), 'Back panel', s.backMode, [['surface', 'Nailed on'], ['groove', 'In a groove']])}
      ${num(S('shelves'), 'Shelves', s.shelves, 'min="0" max="20"')}${num(S('dividers'), 'Dividers', s.dividers, 'min="0" max="6"')}
      ${chk(S('kickboard'), 'Kickboard', s.kickboard)}${chk(S('rail'), 'Hanging rail', s.rail)}
      ${chk(S('endLeft'), 'End panel left', s.endLeft)}${chk(S('endRight'), 'End panel right', s.endRight)}
      ${sel(S('mat.back'), 'Back material', s.mat.back, mats('Backs'))}${sel(S('mat.kick'), 'Kickboard', s.mat.kick, mats('Carcass', 'Fronts'))}
      ${sel(S('edges.body'), 'Carcass edging', s.edges.body, EDGES)}${sel(S('edges.front'), 'Front edging', s.edges.front, EDGES)}</div>`);
    h += this.sec('hardware', 'Hardware', `<div class="fields one">
      ${sel(S('hinge'), 'Hinges', s.hinge, HINGES.map((x) => [x.code, x.name]))}${sel(S('runner'), 'Drawer runners', s.runner, RUNNERS.map((x) => [x.code, x.name]))}${sel(S('lift'), 'Lift-up fitting', s.lift, LIFTS.map((x) => [x.code, x.name]))}</div>`);
    // sections added by feature modules (fields use data-bind="spec.path" like the built-in ones)
    for (const sec of REGISTRY.inspector) if ((!sec.kinds || sec.kinds.includes('cabinet')) && sec.applies(s, def)) h += this.sec(sec.id, sec.title, sec.html(s, { num, sel, chk, opt, esc, S, mats, def, inst: this.model.selected()[0], model: this.model }));
    const nP = data.parts.reduce((a, p) => a + p.qty, 0);
    h += this.sec('parts', `Parts (${nP}) · hardware (${data.hardware.length})`, `<table class="grid" style="font-size:11px"><tbody>
      ${data.parts.map((p) => `<tr><td>${esc(p.name)}</td><td class="num">${p.L}×${p.W}×${p.T}</td><td class="num">${p.qty}</td></tr>`).join('')}</tbody></table>
      <ul style="padding-left:16px;font-size:11.5px">${data.hardware.map((x) => `<li>${x.qty} ${esc(x.unit)} — ${esc(x.name)}</li>`).join('')}</ul>`);
    if (data.notes?.length) h += `<ul class="note-list">${data.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>`;
    return h;
  }
  worktopSections(def) {
    const s = def.spec;
    return this.sec('dims', 'Worktop', `<div class="fields">${num(S('w'), 'Length', Math.round(s.w))}${num(S('d'), 'Depth', Math.round(s.d))}${num(S('t'), 'Thickness', s.t)}${num(S('splash'), 'Upstand height', s.splash || 0)}
      ${sel(S('mat'), 'Material', s.mat, mats('Worktops', 'Carcass', 'Fronts'), 'span')}</div>`);
  }
  panelSections(def) {
    const s = def.spec;
    return this.sec('dims', 'Board', `<div class="fields">${num(S('w'), 'Width (X)', s.w)}${num(S('d'), 'Depth (Y)', s.d)}${num(S('h'), 'Height (Z)', s.h)}
      ${sel(S('edge'), 'Edging', s.edge, EDGES)}${sel(S('mat'), 'Material', s.mat, allBoards().map((b) => [b.code, `${b.name} (${b.group})`]), 'span')}
      <label class="f span"><span>Part name</span><input ${S('label')} value="${esc(s.label)}"/></label></div>
      <p class="hint">Boards appear in the cut list. Combine several and press <b>G</b> to make a piece of furniture.</p>`);
  }
  groupSections(def) {
    return this.sec('dims', 'Group', `<p class="hint">${def.spec.children.length} items inside. Groups move, copy and appear in reports as one piece.</p>
      <div class="btn-row"><button class="btn" data-act="explode">Explode</button><button class="btn" data-act="save-library">⭐ Save to My library</button></div>
      <div class="fields one"><label class="f"><span>Group name</span><input data-db="label" value="${esc(def.label)}"/></label></div>`);
  }
  accessorySections(def) {
    const s = def.spec, f = FAMILIES[s.family], n = variantCount(s.family);
    return this.sec('variant', `${f.icon} ${esc(f.label)}`, `<div class="fields one"><label class="f"><span>Variant</span><select data-variant>${Array.from({ length: n }, (_, i) => opt(i, `${i + 1}. ${accessoryName({ family: s.family, variant: i })}`, s.variant)).join('')}</select></label></div>
      <div class="btn-row"><button class="btn" data-variant-step="-1">◀ Previous</button><button class="btn primary" data-variant-step="1">Next ▶</button></div>`);
  }
  partInspector(ctx) {
    const inst = this.model.instances.get(ctx.id), def = this.model.definitions.get(inst.defId), p = ctx.part;
    let h = `<div class="insp-head"><div class="thumb">${defThumb(def, 50)}</div><div><h3>Editing ${esc(def.name)}</h3><p>Click a part to inspect it. Esc to finish.</p></div></div>`;
    if (!p) return h + '<div class="empty">No part selected.</div>';
    const size = p.size ? p.size.map((v) => Math.round(v * 10) / 10).join(' × ') : `Ø${(p.r || 0) * 2}`;
    h += `<dl class="kv"><dt>Part</dt><dd>${esc(p.label)}</dd><dt>Code</dt><dd>${esc(p.code)}</dd><dt>Size</dt><dd>${size} mm</dd><dt>Material</dt><dd>${esc(materialName(p.mat))}</dd></dl>`;
    if (def.kind === 'cabinet' && (p.t === 'box' || p.t === 'prism') && p.code) {
      const o = def.spec.overrides?.[p.code] || {}, cur = o.mat, at = `data-ovr="${esc(p.code)}"`;
      h += `<div class="fields one"><label class="f"><span>Material for this part only</span><select data-override="${esc(p.code)}"><option value="">— as the unit —</option>${allBoards().map((b) => opt(b.code, `${b.name} (${b.group})`, cur)).join('')}</select></label></div>`;
      // per-part size trims and edge banding (spec.overrides[code] = { mat, dx, dy, dz, edges })
      const E = (k) => `<label class="f"><span>Edge ${k}</span><select ${at} data-ovf="edges.${k}">${opt('', 'As the unit', o.edges?.[k] ?? '')}${EDGES.map(([v, l]) => opt(v, l, o.edges?.[k])).join('')}</select></label>`;
      h += `<div class="fields">${['dx', 'dy', 'dz'].map((k, i) => num(`${at} data-ovf="${k}" step="0.5" placeholder="0"`, `Trim ${'XYZ'[i]} (mm)`, o[k] ?? '')).join('')}<span></span>${['L1', 'L2', 'W1', 'W2'].map(E).join('')}</div>
        <p class="hint">Trims lengthen (+) or shorten (−) this part; edges override the unit's banding (L = long sides, W = short sides).</p>`;
      // cut size override (the part is scaled to it), grain direction and a note for the cut list (cabinet.js scaleToCut / cutList)
      h += `<div class="fields">${[['L', 'Cut length'], ['W', 'Cut width'], ['T', 'Thickness']].map(([k, l]) => num(`${at} data-ovf="${k}" step="0.5" min="0" placeholder="auto"`, l, o[k] ?? '')).join('')}
        <label class="f"><span>Grain</span><select ${at} data-ovf="grain">${[['', 'As the material'], ['length', 'Along the length'], ['width', 'Across (width)'], ['none', 'No grain']].map(([v, l]) => opt(v, l, o.grain ?? '')).join('')}</select></label>
        <label class="f span"><span>Note in the cut list</span><input ${at} data-ovf="note" value="${esc(o.note || '')}"/></label></div>`;
    }
    return h;
  }
  wallInspector(w) {
    const f = wallFrame(w);
    const ops = this.model.room.openings.filter((o) => o.wall === w.id);
    return `<div class="insp-head"><div class="thumb">🧱</div><div><h3>Wall</h3><p>${Math.round(f.L)} mm long · ${ops.length} opening${ops.length === 1 ? '' : 's'}</p></div></div>
    ${this.sec('room', 'Wall', `<div class="fields">${num('data-wall="len"', 'Length', Math.round(f.L))}${num('data-wall="t"', 'Thickness', w.t)}${num('data-wall="h"', 'Height', w.h)}
      ${sel('data-wall="mat"', 'Finish', w.mat || this.model.room.wallMat, Object.entries(FINISHES).filter(([, x]) => x.group === 'Walls').map(([k, x]) => [k, x.name]), 'span')}
      ${num('data-wall="a.0"', 'Start X', w.a[0])}${num('data-wall="a.1"', 'Start Y', w.a[1])}${num('data-wall="b.0"', 'End X', w.b[0])}${num('data-wall="b.1"', 'End Y', w.b[1])}</div>
      <div class="btn-row"><button class="btn" data-act="wall-flip">Flip side</button><button class="btn" data-act="add-window">+ Window</button><button class="btn" data-act="add-door">+ Door</button><button class="btn danger" data-act="wall-delete">Delete wall</button></div>`)}`;
  }
  openingInspector(o) {
    const OT = REGISTRY.openingTools, ow = this.model.room.walls.find((x) => x.id === o.wall); // placement fields from js/modules/openings.js
    return `<div class="insp-head"><div class="thumb">${o.type === 'door' ? '🚪' : '🪟'}</div><div><h3>${esc(OPENING_TYPES[o.type]?.label || o.type)}</h3><p>In a wall</p></div></div>
    ${this.sec('room', 'Opening', `<div class="fields">${sel('data-open="type"', 'Type', o.type, Object.entries(OPENING_TYPES).map(([k, x]) => [k, x.label]), 'span')}
      ${num('data-open="w"', 'Width', o.w)}${num('data-open="h"', 'Height', o.h)}${num('data-open="sill"', 'Sill height', o.sill)}${OT && ow ? OT.html(o, wallFrame(ow).L) : num('data-open="at"', 'From wall start', Math.round(o.at))}</div>
      <div class="btn-row">${OT ? OT.buttons(o) : ''}<button class="btn danger" data-act="opening-delete">Delete</button></div>`)}`;
  }

  // ---------------------------------------------------------------- render panel
  /** Sun & sky controls of the render panel: HDRI rotation, or sun direction / date & time, haze and clouds. */
  skyFields(st, range) {
    const L = LIGHTING[st.lighting] || LIGHTING.day;
    if (L.hdri) return range('envRot', 'Sky rotation °', 0, 360, 5);
    if (L.sky === 'studio') return range('sunAz', 'Sun direction °', 0, 360, 5);
    const rangeD = (key, label, min, max, step, def) => range(key, label, min, max, step, false, st[key] ?? def);
    if (L.fixedSun) return range('sunAz', 'Sun direction °', 0, 360, 5);
    const mode = st.sunMode === 'time' ? 'time' : 'manual';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const sun = mode === 'time'
      ? `<label class="f"><span>Month</span><select data-rsel="month">${months.map((m, i) => opt(i + 1, m, st.month ?? 6)).join('')}</select></label>${rangeD('hour', 'Time of day (h)', 5, 21, 0.25, 15)}${rangeD('latitude', 'Latitude °', -60, 70, 1, 42)}${rangeD('north', 'North direction °', 0, 359, 5, 0)}`
      : range('sunAz', 'Sun direction °', 0, 360, 5) + range('sunEl', 'Sun height °', 3, 85, 1);
    return `<label class="f span"><span>Sun position</span><select data-rsel="sunMode">${[['manual', 'Direction & height'], ['time', 'Date & time']].map(([k, l]) => opt(k, l, mode)).join('')}</select></label>${sun}
      ${rangeD('turbidity', 'Haze', 2, 8, 0.5, L.turbidity ?? 3)}${rangeD('clouds', 'Clouds', 0, 1, 0.05, L.overcast ?? 0)}`;
  }

  renderPanel() {
    const st = this.app.studio.settings;
    const seg = (key, list) => `<div class="seg">${Object.entries(list).filter(([, v]) => !v.hidden).map(([k, v]) => `<button class="btn ${st[key] === k ? 'on' : ''}" data-rset="${key}" data-val="${k}">${esc(v.label)}</button>`).join('')}</div>`;
    const range = (key, label, min, max, step, live, v = st[key]) => `<label class="f span"><span>${label}: <b id="rv-${key}">${v}</b></span><input type="range" data-rrange="${key}" ${live ? 'data-live="1"' : ''} min="${min}" max="${max}" step="${step}" value="${v}"/></label>`;
    const S = this.app.studio, noGpu = S.profinSupported === false;
    const engines = `<div class="seg">${Object.entries(ENGINES).map(([k, v]) => `<button class="btn ${(S.engine || st.engine) === k ? 'on' : ''}" data-rset="engine" data-val="${k}" ${k === 'profin' && noGpu ? 'disabled title="PROFIN Render needs WebGPU (a recent Chrome or Edge)."' : ''}>${esc(v.label)}</button>`).join('')}</div>`;
    return `<div class="insp-head"><div class="thumb">✨</div><div><h3>Photoreal render</h3><p>Path-traced lighting · orbit freely, it refines when you stop</p></div></div>
      ${this.sec('r-engine', 'Engine', engines)}
      ${(REGISTRY.renderPanelTop || []).map((f) => { try { return f(this, S); } catch (e) { console.warn(e); return ''; } }).join('')}
      ${this.sec('r-light', 'Lighting', `${seg('lighting', LIGHTING)}<div class="fields">${this.skyFields(st, range)}${range('exposure', 'Exposure', 0.3, 3, 0.05, true)}${range('interior', 'Interior lights', 0, 2, 0.1)}
        ${chk('data-rchk="led"', 'Under-cabinet LEDs', st.led)}${chk('data-rchk="pendants"', 'Pendant lights', st.pendants)}${chk('data-rchk="ceiling"', 'Ceiling lights', st.ceiling)}
        <label class="f"><span>Ceiling light type</span><select data-rsel="ceilingType">${[['spots', 'Recessed downlights'], ['panels', 'Soft panels']].map(([k, l]) => opt(k, l, st.ceilingType)).join('')}</select></label>
        ${st.ceilingType === 'spots' ? `<label class="f"><span>Downlight beam</span><select data-rsel="beam">${Object.entries(BEAMS).map(([k, l]) => opt(k, l, st.beam || 'medium')).join('')}</select></label>` : ''}</div>`)}
      ${this.sec('r-quality', 'Quality & output', `${seg('quality', QUALITY)}<div class="fields">
        <label class="f span"><span>Output size</span><select data-rsel="output">${Object.entries(OUTPUT).map(([k, o]) => opt(k, o.label, st.output)).join('')}</select></label>
        ${st.output === 'viewport' ? range('scale', 'Resolution ×', 0.5, 2, 0.25) : ''}${chk('data-rchk="denoise"', 'Denoiser', st.denoise)}</div>`)}
      ${renderUI.lightMixSection(this, S)}
      ${renderUI.lookSection(this, S)}
      ${(REGISTRY.renderPanel || []).map((f) => { try { return f(this, S, { chk, range, opt }); } catch (e) { console.warn(e); return ''; } }).join('')}
      <div class="btn-row" style="margin-top:10px"><button class="btn gold" data-act="render-save">Save image</button><button class="btn" data-act="render-batch" ${this.model.scenes.length ? '' : 'disabled title="Save scenes first"'}>Render all scenes (${this.model.scenes.length})</button>${renderUI.elementsButton(S)}<button class="btn" data-act="render-exit">Exit render</button></div>`;
  }

  // ---------------------------------------------------------------- events
  current() { const inst = this.model.selected()[0]; return inst ? { inst, def: this.model.definitions.get(inst.defId) } : {}; }
  /** Module inspector actions: elements with data-mact="name" (+ data-marg) call REGISTRY.inspector[].actions[name](spec, arg, value). */
  moduleAct(def, name, arg, val) {
    const sec = REGISTRY.inspector.find((x) => x.actions?.[name]);
    if (sec && def) this.app.editDef(def.id, sec.title, (s) => sec.actions[name](s, arg, val));
  }
  onChange(e, live = false) {
    const t = e.target, A = this.app, M = this.model;
    if (t.id === 'ctrl-step') { A.ctrl.step = Number(t.value) || 10; return; }
    if (t.id === 'ctrl-gap') { A.ctrl.gap = Number(t.value) || 0; return; }
    const val = t.type === 'checkbox' ? t.checked : t.type === 'number' || t.type === 'range' ? (t.value === '' ? null : Number(t.value)) : t.value;
    if ((t.dataset.lm || t.dataset.look) && renderUI.onRenderInput(this, t, live)) return; // LightMix, camera & look (js/render/ui.js)
    if (t.dataset.rrange) { $(`#rv-${t.dataset.rrange}`).textContent = val; if (!live || t.dataset.rrange === 'exposure') A.studio.set({ [t.dataset.rrange]: val }); return; }
    if (t.dataset.rchk) return A.studio.set({ [t.dataset.rchk]: val });
    if (t.dataset.rsel) { A.studio.set({ [t.dataset.rsel]: val }); return this.renderInspector(); }
    if (t.dataset.wallt !== undefined) { this.viewer.wallT = val || 100; return; }
    if (t.dataset.room) return M.op('Room', () => M.updateRoom((r) => { r[t.dataset.room] = val; if (t.dataset.room === 'height') r.walls.forEach((w) => { w.h = val; }); }));
    if (t.dataset.wall) return A.editWall(t.dataset.wall, val);
    if (t.dataset.open) return M.op('Edit opening', () => M.updateRoom(() => { const o = M.selectedRoomItem().item; if (REGISTRY.openingTools?.set(o, t.dataset.open, val, M.room)) return; o[t.dataset.open] = t.dataset.open === 'type' ? val : val || 0; }));
    if (t.dataset.override !== undefined) {
      const d = M.definitions.get(M.instances.get(this.viewer.editCtx.id).defId), code = t.dataset.override;
      return A.editDef(d.id, 'Part material', (s) => { s.overrides ||= {}; const o = { ...s.overrides[code] }; if (val) o.mat = val; else delete o.mat; if (Object.keys(o).length) s.overrides[code] = o; else delete s.overrides[code]; });
    }
    if (t.dataset.ovf) {
      const d = M.definitions.get(M.instances.get(this.viewer.editCtx.id).defId), code = t.dataset.ovr, f = t.dataset.ovf;
      return A.editDef(d.id, 'Part edit', (s) => {
        s.overrides ||= {};
        const o = (s.overrides[code] ||= {});
        if (f.startsWith('edges.')) { o.edges ||= {}; if (val) o.edges[f.slice(6)] = val; else delete o.edges[f.slice(6)]; if (!Object.keys(o.edges).length) delete o.edges; } else if (val) o[f] = val; else delete o[f];
        if (!Object.keys(o).length) delete s.overrides[code];
      });
    }
    const { inst, def } = this.current();
    if (!inst) return;
    if (t.dataset.ib) { const p = t.dataset.ib; return M.op('Position', () => M.updateInstance(inst.id, (i) => setPath(i, p, p === 'rot' ? ((val % 360) + 360) % 360 : val))); }
    if (t.dataset.db) return M.op('Rename', () => M.updateDefinition(def.id, (d) => { d[t.dataset.db] = val; if (t.dataset.db === 'label') d.name = M.uniqueName(val); }));
    if (t.dataset.variant !== undefined) return A.setVariant(inst.id, Number(val));
    if (t.dataset.mact) return this.moduleAct(def, t.dataset.mact, t.dataset.marg, val);
    if (t.dataset.zone !== undefined) {
      const i = Number(t.dataset.zone), f = t.dataset.zf;
      return A.editDef(def.id, 'Fronts', (s) => {
        const z = s.zones[i];
        if (f === 'h') z.h = val || null;
        else if (f === 'n') z.n = Math.max(1, Math.min(4, val || 1));
        else if (f === 'kind') { z.kind = val; if (val === 'appliance') Object.assign(z, { app: 'oven', h: z.h || 595, n: 1 }); }
        else z[f] = val;
      });
    }
    const b = t.dataset.bind;
    if (b?.startsWith('spec.')) {
      const path = b.slice(5);
      const v = ['handleless.profile', 'legStyle'].includes(path) ? Number(val) : val;
      A.editDef(def.id, 'Edit ' + path.split('.')[0], (s) => {
        setPath(s, path, v);
        if (path === 'type') { s.plinth = (TYPES[v] || REGISTRY.cabinetTypes[v])?.floor ? s.plinth || 100 : 0; if (v === 'wall' && s.d > 400) s.d = 320; if (v !== 'wall' && s.d < 400) s.d = 560; }
        if (path === 'handle.code' && v !== 'none' && s.handleless) s.handleless.on = false;
      });
    }
  }
  onClick(e) {
    const t = e.target.closest('button');
    if (!t) return;
    const A = this.app;
    const { inst, def } = this.current();
    if ((t.dataset.mood || t.dataset.lookp || t.dataset.act === 'render-elements') && renderUI.onRenderClick(this, t)) return;
    if (t.dataset.rset) {
      const P = t.dataset.rset === 'lighting' ? LIGHTING[t.dataset.val] : null; // a preset brings its own exposure, sun height, haze and clouds
      A.studio.set({ [t.dataset.rset]: t.dataset.val, ...(P ? { exposure: P.exposure, turbidity: undefined, clouds: undefined, ...(P.sunEl > 0 && !P.fixedSun ? { sunEl: P.sunEl } : {}) } : {}) });
      this.renderInspector();
      return;
    }
    if (t.dataset.move) return A.nudge(t.dataset.move.split(',').map(Number));
    if (t.dataset.rot) return A.rotateSelected(Number(t.dataset.rot));
    if (t.dataset.chain) return A.chainCopy(t.dataset.chain);
    if (t.dataset.align) return A.align(t.dataset.align);
    if (t.dataset.variantStep && inst) return A.setVariant(inst.id, def.spec.variant + Number(t.dataset.variantStep));
    if (t.dataset.zoneDel !== undefined) return A.editDef(def.id, 'Remove front', (s) => { s.zones.splice(Number(t.dataset.zoneDel), 1); });
    if (t.dataset.zoneAdd) { const k = t.dataset.zoneAdd; return A.editDef(def.id, 'Add front', (s) => { s.zones.push(k === 'appliance' ? { kind: 'appliance', app: 'oven', n: 1, h: 595 } : { kind: k, n: 1, h: k === 'drawer' ? 180 : null }); }); }
    if (t.dataset.mact && def) return this.moduleAct(def, t.dataset.mact, t.dataset.marg);
    const act = t.dataset.act;
    if (!act) return;
    if (act === 'edit' && inst) return this.viewer.enterEdit(inst.id);
    if (act === 'tool-wall') return this.viewer.setTool('wall');
    if (act === 'add-window') return A.placeOpening('window');
    if (act === 'add-door') return A.placeOpening('door');
    A.cmd(act);
  }
}
