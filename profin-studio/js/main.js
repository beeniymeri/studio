import { BRAND } from './config.js';
import { Model, uid, clone } from './core/model.js';
import { Viewer } from './view/viewer.js';
import { RenderStudio } from './view/render.js';
import { UI } from './ui/panels.js';
import { renderReports, cutListCSV, bomCSV, collect, DEFAULT_RATES } from './ui/reports.js';
import { showStart, showWizard, showNewRoom, showImportTexture } from './ui/dialogs.js';
import { buildDrawings } from './ui/drawings.js';
import { REGISTRY } from './core/registry.js';
import { startI18n, getLang, setLang } from './ui/i18n.js';
import { PARAM_FAMILIES, FAMILIES, fromCatalog, accessoryDef, panelDef, openingDef, buildDef, variantCount } from './core/catalog.js';
import { generateKitchen, worktopFor, applyStyle } from './core/wizard.js';
import { rectangleWalls, wallFrame } from './core/room.js';
import { STYLES, board, FINISHES, setCustomSource, materialName } from './core/materials.js';
import { installShell, buildToolsMenu, toast as shellToast, refreshShell, savedFlash, syncViewButtons } from './ui/shell.js';
import { startWalk, stopWalk } from './view/walk.js';
import { installHistory } from './ui/history.js';
import { startTour, tourDone } from './ui/tour.js';
import { setInferenceEnabled } from './view/inference.js';
import { PlanView } from './view/plan.js';
import { installCloud } from './cloud/ui.js';
import { loadBook, bookFor, ratesFromBook } from './core/pricing.js';
import { installPricing } from './ui/pricing.js';
import { installRules, calibrateWorktop } from './core/constraints.js';

const $ = (s) => document.querySelector(s);
const DEG = Math.PI / 180;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};

class App {
  constructor() {
    document.title = BRAND.product;
    $('#brand-name').textContent = BRAND.product;
    $('#brand-tag').textContent = BRAND.tagline;
    $('#brand-logo').textContent = BRAND.name[0];

    this.model = new Model();
    setCustomSource(() => this.model.materials);
    this.viewer = new Viewer($('#viewport'), this.model);
    this.studio = new RenderStudio(this.viewer);
    this.ctrl = { step: 10, gap: 0 };
    this.lastSwap = {};
    this.library = store.get('profin-library', []);
    this.book = loadBook(); // company price book (js/core/pricing.js); this.rates is its flat alias view
    this.ui = new UI(this);
    this.bindMenus();
    this.bindKeys();
    this.bindVCB();
    this.bindRender();
    installPricing(this); // live price in the status bar and inspector, price book, price lock (before the shell builds the Tools menu)
    installRules(this); // constraint switches and per-unit rules in the inspector; notes in the status bar
    installCloud(this); // cloud projects: sign-in, open/save, sync with conflict detection (js/cloud/)
    installShell(this);
    installHistory(this);
    this.plan = new PlanView(this); // editable plan beside the 3D view (View ▸ Plan beside 3D, Shift P)
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Offline support unavailable:', e.message)); // installable, works offline after the first visit

    this.model.on((type) => {
      if (type === 'selection') { this.ui.renderOutliner(); this.ui.renderInspector(); this.ui.renderQuickSwap(); this.statusForSelection(); refreshShell(this); return; }
      this.ui.renderAll();
      refreshShell(this);
      if (this.viewer.tool === 'select' && !this.viewer.placing && !this.studio.active) this.statusForSelection();
      this.autosave();
    });
    this.viewer.on((type, d) => {
      if (type === 'editContext') { this.ui.renderInspector(); this.contextHint(d); }
      if (type === 'placing') this.placingHint(d);
      if (type === 'tool') this.syncTools();
      if (type === 'paint') this.paint(d);
      if (type === 'openGroup') this.toast('This is a group. Use Explode (inspector) to edit its parts.');
      if (type === 'measure') this.status(`Distance: ${Math.round(d.length)} mm${d.snapped ? ' (snapped to a corner)' : ''}`, d.length);
      if (type === 'wallDraw') this.status(d ? `Walls: click the next point · type a length + Enter · double-click or Esc to finish${d.length ? ` · ${Math.round(d.length)} mm` : ''}` : 'Ready.', d?.length || '');
      if (type === 'board') this.status(!d ? 'Ready.' : d.stage === 'rect' ? `Board: click the opposite corner · or type width,depth + Enter${d.w ? ` · ${Math.round(d.w)} × ${Math.round(d.d)} mm` : ''}` : `Board: move up/down for the height, click to finish · or type the height + Enter${d.h ? ` · ${Math.round(d.h)} mm` : ''}`);
      if (type === 'boardDone') this.addBoard(d);
      if (type === 'push') this.status(`Push/Pull: ${d.key} = ${Math.round(d.value)} mm (${d.delta > 0 ? '+' : ''}${Math.round(d.delta)}) — type the size, Enter`, d.value);
      if (type === 'dragging') this.dragStatus(d);
    });

    const saved = store.get(BRAND.storageKey, null);
    this.hasSaved = !!saved?.instances?.length || !!saved?.room?.walls?.length;
    if (this.hasSaved) { this.model.load(saved); setTimeout(() => this.viewer.setView('iso'), 60); }
    else setTimeout(() => showStart(this), 100);
    this.syncTools();
    this.syncChecks();
    for (const fn of REGISTRY.onStart || []) { try { fn(this); } catch (e) { console.error('Module start-up failed:', e); } } // feature modules that need the running app
  }

  /** The Quote-tab rates (aliases of the project's price book: locked snapshot or company book). */
  get rates() { return ratesFromBook(bookFor(this.model, this.book)); }

  // ---------------------------------------------------------------- feedback & modal
  status(msg, vcb) {
    $('#status').textContent = msg;
    if (vcb !== undefined && document.activeElement !== $('#vcb')) $('#vcb').value = typeof vcb === 'number' ? Math.round(vcb) : vcb;
  }
  /** Live readout while the move/rotate gizmo is dragged; the Measurements box holds the value, ready to be typed over. */
  dragStatus(d) {
    if (this.viewer.tool === 'rotate') return this.status(`Rotate: ${d.angle.toFixed(1)}° — type an angle, Enter`, Math.abs(Math.round(d.angle * 10) / 10));
    const ax = d.axis || 'XYZ';
    const len = /^[XYZ]$/.test(ax) ? d.delta.getComponent('XYZ'.indexOf(ax)) : d.delta.length();
    this.status(`Move ${ax}${d.locked ? ' (locked)' : ''}: ${Math.round(len)} mm — type a distance, Enter`, Math.abs(Math.round(len)));
  }
  toast(msg, kind, opts) { shellToast(msg, kind || (/first|select (one|two|some|base)|nothing|could not|no neighbour|exit the render|in use|fixed/i.test(msg) ? 'warn' : /saved|created|applied|added|finished|done|undone|redone|copied|removed|opened/i.test(msg) ? 'ok' : 'info'), opts); }
  modal(title, html, { narrow = false, actions = '' } = {}) {
    $('#modal-title').textContent = title;
    $('#modal-actions').innerHTML = actions;
    $('#modal-body').innerHTML = html;
    $('.modal-card').classList.toggle('narrow', narrow);
    $('#modal').classList.remove('hidden');
    return $('#modal-body');
  }
  closeModal() { $('#modal').classList.add('hidden'); $('#modal-body').onclick = null; $('#modal-body').oninput = null; }
  statusForSelection() {
    const sel = this.model.selected();
    const room = this.model.selectedRoomItem();
    if (!sel.length && room) return this.status(room.kind === 'wall' ? 'Wall selected — edit it on the right, or Delete to remove.' : 'Opening selected.', room.kind === 'wall' ? Math.round(wallFrame(room.item).L) : '');
    if (!sel.length) return this.status('Ready. Click to select · drag to orbit · double-click a unit to edit its parts.', '');
    if (sel.length === 1) {
      const d = this.model.definitions.get(sel[0].defId);
      const vcb = d.kind === 'cabinet' ? `${d.spec.w},${d.spec.h},${d.spec.d}` : d.kind === 'panel' ? `${d.spec.w},${d.spec.d},${d.spec.h}` : d.kind === 'worktop' ? `${d.spec.w},${d.spec.d}` : '';
      this.status(`${d.label || d.name} — M move · Q rotate · O open · type a size in Measurements`, vcb);
    } else this.status(`${sel.length} items selected — G to group, W for a worktop.`, '');
  }
  placingHint(d) {
    const el = $('#placing-hint');
    if (!d) return el.classList.add('hidden');
    el.textContent = d.def.kind === 'opening' ? `Click on a wall to add the ${d.def.label.toLowerCase()} · Esc to cancel` : `Placing ${d.def.label || d.def.name}: click to place · R rotate · Alt+click place several · Esc cancel`;
    el.classList.remove('hidden');
  }
  contextHint(ctx) {
    const el = $('#context-hint');
    if (!ctx) return el.classList.add('hidden');
    const d = this.model.definitions.get(this.model.instances.get(ctx.id).defId);
    el.innerHTML = `Editing parts of <b>${d.name}</b> — changes apply to every copy <button id="exit-ctx">Done (Esc)</button>`;
    el.classList.remove('hidden');
    $('#exit-ctx').onclick = () => this.viewer.exitEdit();
  }

  // ---------------------------------------------------------------- placing
  /** Reuse an identical definition already in the model (like SketchUp reusing a loaded component). */
  defFor(proto) {
    for (const d of this.model.definitions.values()) if (d.kind === proto.kind && d.code === proto.code && JSON.stringify(d.spec) === JSON.stringify(proto.spec)) return d;
    return { ...proto, name: this.model.uniqueName(proto.name), id: uid('D') };
  }
  placeCatalog(item) { if (item) this.viewer.startPlacement(this.defFor(fromCatalog(item))); }
  placePanel(b) { this.viewer.startPlacement(this.defFor(panelDef(b))); }
  placeAccessory(family, variant = 0) { this.viewer.startPlacement(this.defFor(accessoryDef(family, variant)), { onPlace: (id) => { this.lastSwap[family] = id; } }); }
  placeOpening(type) {
    if (!this.model.room.walls.length) return this.toast('Draw some walls first (Walls tool) or create a room.');
    this.viewer.startPlacement(openingDef(type));
  }
  addPlaced(proto, pos, rot = 0) {
    const def = this.defFor(proto);
    if (!this.model.definitions.has(def.id)) this.model.definitions.set(def.id, def);
    return this.model.addInstance(def.id, pos, rot);
  }

  // ---------------------------------------------------------------- Quick swap
  quickSwap(key) {
    const M = this.model, sel = M.selected();
    if (PARAM_FAMILIES[key]) {
      const fam = PARAM_FAMILIES[key];
      const defs = [...new Set(sel.map((i) => i.defId))].map((id) => M.definitions.get(id)).filter((d) => d?.kind === 'cabinet');
      if (!defs.length) return this.toast(`Select one or more units first, then click "${fam.label}".`);
      let label = '';
      M.op(`Swap ${fam.label.toLowerCase()}`, () => defs.forEach((d) => M.updateDefinition(d.id, (def) => {
        const n = fam.count(def.spec);
        const next = (fam.current(def.spec) + 1 + n) % n;
        fam.apply(def.spec, next);
        label = fam.name(next, def.spec);
      })));
      const copies = defs.reduce((a, d) => a + M.usageOf(d.id), 0);
      return this.toast(`${fam.label}: ${label}${copies > sel.length ? ` (on ${copies} copies)` : ''}`);
    }
    const cur = sel.length === 1 ? sel[0] : null;
    const curDef = cur && M.definitions.get(cur.defId);
    if (cur && curDef.kind === 'accessory') return this.setVariant(cur.id, curDef.spec.family === key ? curDef.spec.variant + 1 : 0, key);
    this.placeAccessory(key, 0);
    this.toast(`${FAMILIES[key].label}: click to place. Click the button again with it selected to try the next variant.`);
  }
  setVariant(instId, variant, family) {
    const M = this.model, inst = M.instances.get(instId), def = M.definitions.get(inst.defId);
    const fam = family || def.spec.family, n = variantCount(fam), v = ((variant % n) + n) % n;
    const nd = this.defFor(accessoryDef(fam, v));
    M.op(`Swap ${FAMILIES[fam].label.toLowerCase()}`, () => { if (!M.definitions.has(nd.id)) M.definitions.set(nd.id, nd); M.updateInstance(instId, (i) => { i.defId = nd.id; }); });
    this.lastSwap[fam] = instId;
    M.select([instId]);
    this.toast(`${FAMILIES[fam].label} ${v + 1}/${n}: ${nd.label}`);
  }

  // ---------------------------------------------------------------- editing
  editDef(defId, label, fn) { this.model.op(label, () => this.model.updateDefinition(defId, (d) => fn(d.spec, d))); }
  editWall(path, val) {
    const M = this.model, w = M.selectedRoomItem()?.item;
    if (!w) return;
    M.op('Edit wall', () => M.updateRoom(() => {
      if (path === 'len') { const f = wallFrame(w); w.b = [Math.round(w.a[0] + f.u[0] * val), Math.round(w.a[1] + f.u[1] * val)]; }
      else if (path.includes('.')) { const [p, i] = path.split('.'); w[p][Number(i)] = val; }
      else w[path] = val;
    }));
  }
  movable() { return this.model.selected().filter((i) => !i.locked); }
  nudge([x, y, z], step = this.ctrl.step) {
    const sel = this.movable();
    if (sel.length) this.model.op('Move', () => sel.forEach((s) => this.model.updateInstance(s.id, (i) => { i.pos[0] += x * step; i.pos[1] += y * step; i.pos[2] += z * step; })));
  }
  rotateSelected(deg) {
    const sel = this.movable();
    if (!sel.length) return;
    const b = this.viewer.selectionBounds(sel.map((i) => i.id));
    const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2, c = Math.cos(deg * DEG), s = Math.sin(deg * DEG);
    this.model.op('Rotate', () => sel.forEach((it) => this.model.updateInstance(it.id, (i) => {
      const dx = i.pos[0] - cx, dy = i.pos[1] - cy;
      i.pos[0] = Math.round((cx + dx * c - dy * s) * 10) / 10; i.pos[1] = Math.round((cy + dx * s + dy * c) * 10) / 10;
      i.rot = (((i.rot + deg) % 360) + 360) % 360;
    })));
  }
  snapSelected() {
    const sel = this.movable();
    if (sel.length !== 1) return this.toast('Select one item to snap.');
    const V = this.viewer, me = V.instanceBounds(sel[0].id);
    const myKind = this.model.definitions.get(sel[0].defId).kind;
    let best = null;
    for (const [id, other] of this.model.instances) {
      if (id === sel[0].id) continue;
      if (myKind !== 'accessory' && this.model.definitions.get(other.defId).kind === 'accessory') continue;
      const o = V.instanceBounds(id);
      if (!(me.min[2] < o.max[2] - 1 && me.max[2] > o.min[2] + 1)) continue;
      const cands = [];
      if (me.min[1] < o.max[1] && me.max[1] > o.min[1]) cands.push([0, o.max[0] - me.min[0]], [0, o.min[0] - me.max[0]]);
      if (me.min[0] < o.max[0] && me.max[0] > o.min[0]) cands.push([1, o.max[1] - me.min[1]], [1, o.min[1] - me.max[1]]);
      for (const [ax, d] of cands) if (!best || Math.abs(d) < Math.abs(best.d)) best = { ax, d, o };
    }
    if (!best) return this.toast('No neighbour found to snap to.');
    this.model.op('Snap', () => this.model.updateInstance(sel[0].id, (i) => {
      i.pos[best.ax] += best.d;
      const other = 1 - best.ax, dBack = best.o.max[other] - V.instanceBounds(sel[0].id).max[other];
      if (Math.abs(dBack) < 150) i.pos[other] += dBack;
    }));
  }
  chainCopy(dir) {
    const sel = this.model.selected();
    if (sel.length !== 1) return this.toast('Select one item.');
    const src = sel[0], bb = buildDef(this.model.definitions.get(src.defId), this.viewer.lookup).bbox;
    const w = bb.max[0] - bb.min[0], h = bb.max[2] - bb.min[2], g = this.ctrl.gap, c = Math.cos(src.rot * DEG), s = Math.sin(src.rot * DEG);
    const off = dir === 'right' ? [(w + g) * c, (w + g) * s, 0] : dir === 'left' ? [-(w + g) * c, -(w + g) * s, 0] : [0, 0, h + g];
    const id = this.model.op('Copy', () => this.model.addInstance(src.defId, src.pos.map((v, k) => Math.round((v + off[k]) * 10) / 10), src.rot).id);
    this.model.select([id]);
  }
  align(mode) {
    const sel = this.movable();
    if (sel.length < 2) return;
    const V = this.viewer, ref = V.instanceBounds(sel[0].id);
    this.model.op('Align', () => sel.slice(1).forEach((it) => {
      const b = V.instanceBounds(it.id), d = [0, 0, 0];
      ({ left: () => (d[0] = ref.min[0] - b.min[0]), right: () => (d[0] = ref.max[0] - b.max[0]), front: () => (d[1] = ref.min[1] - b.min[1]), back: () => (d[1] = ref.max[1] - b.max[1]),
        bottom: () => (d[2] = ref.min[2] - b.min[2]), top: () => (d[2] = ref.max[2] - b.max[2]), cx: () => (d[0] = (ref.min[0] + ref.max[0] - b.min[0] - b.max[0]) / 2), cy: () => (d[1] = (ref.min[1] + ref.max[1] - b.min[1] - b.max[1]) / 2) })[mode]();
      this.model.updateInstance(it.id, (i) => { for (let k = 0; k < 3; k++) i.pos[k] += d[k]; });
    }));
  }
  arrangeSequence() {
    const sel = this.movable();
    if (sel.length < 2) return;
    const V = this.viewer, sorted = sel.map((i) => ({ i, b: V.instanceBounds(i.id) })).sort((a, b) => a.b.min[0] - b.b.min[0]);
    this.model.op('Line up', () => {
      let x = sorted[0].b.max[0] + this.ctrl.gap;
      const backY = sorted[0].b.max[1];
      for (const { i, b } of sorted.slice(1)) { this.model.updateInstance(i.id, (it) => { it.pos[0] += x - b.min[0]; it.pos[1] += backY - b.max[1]; }); x += b.max[0] - b.min[0] + this.ctrl.gap; }
    });
  }
  worktop() {
    const cabs = this.model.selected().filter((i) => { const d = this.model.definitions.get(i.defId); return d.kind === 'cabinet' && !['wall', 'tall', 'wardrobe'].includes(d.spec.type); });
    if (!cabs.length) return this.toast('Select base units (Shift+click) and press W for a worktop.');
    if (new Set(cabs.map((i) => Math.round(i.rot))).size > 1 && REGISTRY.commands['worktop-lu']) return REGISTRY.commands['worktop-lu'](this); // L/U runs
    const existing = [...this.model.definitions.values()].find((d) => d.kind === 'worktop');
    const wt = worktopFor(cabs.map((i) => ({ pos: i.pos, rot: i.rot, spec: this.model.definitions.get(i.defId).spec })), { mat: existing?.spec.mat || 'W-QUARTZ' });
    wt.spec.over = cabs.map((i) => i.id); // it follows these units (js/core/constraints.js)
    const id = this.model.op('Worktop', () => {
      const def = this.model.addDefinition({ kind: 'worktop', code: 'WT', name: this.model.uniqueName('Worktop'), label: 'Worktop', spec: wt.spec });
      return this.model.addInstance(def.id, wt.pos, wt.rot).id;
    });
    this.model.select([id]);
    this.toast(`Worktop ${wt.spec.w} × ${wt.spec.d} mm created.`);
  }

  // ---------------------------------------------------------------- materials, styles, paint
  applyStyle(id) {
    const style = STYLES.find((s) => s.id === id);
    const M = this.model;
    M.op(`Style: ${style.name}`, () => {
      for (const d of M.definitions.values()) {
        if (d.kind === 'cabinet') applyStyle(d.spec, style);
        if (d.kind === 'panel' && d.spec.label === 'Filler') d.spec.mat = style.front;
        if (d.kind === 'worktop') { d.spec.mat = style.worktop; d.spec.t = board(style.worktop)?.t || d.spec.t; }
      }
      M.updateRoom((r) => { r.floorMat = style.floor; r.wallMat = style.walls; r.walls.forEach((w) => { delete w.mat; }); });
      M.emit('reset');
    });
    this.toast(`Style applied: ${style.name}`);
  }
  setPaint(key) {
    this.viewer.setTool('paint', { key });
    const name = materialName(key);
    this.status(`Paint: ${name} — click a front, carcass, worktop, wall or floor. Alt+click paints only that part.`);
  }
  /** Map a painted surface to the right field: fronts → front material, carcass → body, etc. */
  paint({ id, prim, roomId, key, alt }) {
    const M = this.model;
    if (!key) return this.toast('Pick a material in the Materials tab first.');
    const u = this.model.materials.find((x) => x.code === key);
    const f = FINISHES[key] || (u && ['Walls', 'Floors'].includes(u.group) ? u : null), b = board(key);
    if (roomId) {
      if (!f || !['Walls', 'Floors'].includes(f.group)) return this.toast('Walls and floors take paints or floor finishes.');
      return M.op('Paint', () => M.updateRoom((r) => {
        if (roomId === 'FLOOR' || f.group === 'Floors') r.floorMat = key;
        else { const w = M.wall(roomId) || M.wall(M.opening(roomId)?.wall); if (w) w.mat = key; }
      }));
    }
    if (!id) return;
    const def = M.definitions.get(M.instances.get(id).defId);
    if (def.kind === 'worktop' || def.kind === 'panel') { if (b) this.editDef(def.id, 'Paint', (s) => { s.mat = key; }); return; }
    if (def.kind !== 'cabinet' || !prim) return this.toast('Accessories have fixed finishes — use Quick swap for variants.');
    const role = prim.role;
    if (f && f.group === 'Metals') {
      if (role === 'Handle') return this.editDef(def.id, 'Paint handles', (s) => { s.handle.finish = key; });
      if (role === 'Profile') return this.editDef(def.id, 'Paint channel', (s) => { s.handleless.finish = key; });
      if (role === 'Leg') return this.toast('Change legs with Quick swap → Legs.');
      return this.toast('Metal finishes go on handles and handleless channels.');
    }
    if (!b) return this.toast('Choose a board material for units.');
    if (alt && prim.code) return this.editDef(def.id, 'Paint part', (s) => { s.overrides ||= {}; s.overrides[prim.code] = { ...s.overrides[prim.code], mat: key }; });
    const field = b.group === 'Glass' ? 'glass' : ['Front', 'Frame', 'EndPanel'].includes(role) ? 'front' : role === 'Back' ? 'back' : role === 'Kick' ? 'kick' : role === 'Glass' ? 'glass' : 'body';
    this.editDef(def.id, 'Paint', (s) => { s.mat[field] = key; });
  }

  // ---------------------------------------------------------------- generate / room / groups / library
  generate(o) {
    const r = generateKitchen(o);
    const M = this.model;
    M.op('Kitchen wizard', () => {
      M.definitions.clear(); M.instances.clear(); M.selection.clear();
      M.annotations = []; // dimensions, labels and section planes belonged to the old units
      M.room = { ...M.room, ...r.room };
      const idOf = new Map(); // wizard record → instance id (worktops remember the units under them)
      for (const it of r.items) {
        const def = this.defFor(it.def);
        if (!M.definitions.has(def.id)) M.definitions.set(def.id, def);
        const id = uid('I');
        idOf.set(it, id);
        M.instances.set(id, { id, defId: def.id, name: '', pos: it.pos.map((v) => Math.round(v * 10) / 10), rot: it.rot, hidden: false, locked: false, open: false });
      }
      for (const w of r.worktops) {
        if (w.over) w.spec.over = w.over.map((rec) => idOf.get(rec)).filter(Boolean); // js/core/constraints.js: the worktop follows them
        const def = M.addDefinition({ kind: 'worktop', code: 'WT', name: M.uniqueName('Worktop'), label: 'Worktop', spec: w.spec });
        const id = uid('I');
        M.instances.set(id, { id, defId: def.id, name: '', pos: w.pos, rot: w.rot, hidden: false, locked: false, open: false });
        calibrateWorktop(M, M.instances.get(id)); // its extra length past the units (fillers, ends) is kept when it is fitted again
      }
      M.emit('reset');
    });
    this.viewer.lastView = 'iso';
    setTimeout(() => this.viewer.setView('iso'), 50);
    this.toast(`Kitchen created: ${r.items.length + r.worktops.length} items. Click anything to change it — or press Render.`);
    if (!tourDone()) setTimeout(() => startTour(this), 900); // first kitchen: a quick look around the interface
    // real-life look: the simple plant, vases and fruit bowl become real CC0 models (Poly Haven) when online
    if (o.realProps && REGISTRY.commands['props-real'] && navigator.onLine !== false) setTimeout(() => { try { REGISTRY.commands['props-real'](this); } catch (e) { console.warn('Real props:', e.message); } }, 1200);
  }
  newRoom(w, d, h, t) {
    this.model.op('New room', () => this.model.updateRoom((r) => { r.walls = rectangleWalls(w, d, h, t, undefined); r.openings = []; r.height = h; }));
    this.viewer.setView('iso');
  }
  importTexture() {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.onchange = () => { if (inp.files[0]) showImportTexture(this, inp.files[0]); };
    inp.click();
  }
  addMaterial(mat) {
    this.model.op('Import texture', () => { this.model.materials.push(mat); this.model.emit('reset'); });
    this.setPaint(mat.code);
    this.toast(`"${mat.name}" added — click surfaces to paint it.`);
  }
  removeMaterial(code) {
    const used = JSON.stringify([...this.model.definitions.values()].map((d) => d.spec)).includes(code) || JSON.stringify(this.model.room).includes(code);
    if (used) return this.toast('This material is in use — repaint those surfaces first.');
    this.model.op('Remove material', () => { this.model.materials = this.model.materials.filter((m) => m.code !== code); this.model.emit('reset'); });
  }
  /** A board drawn with the Board tool becomes its own definition (it appears in the cut list). */
  addBoard(bx) {
    const pk = this.viewer.paintKey;
    const mat = board(pk) ? pk : 'C-WHITE';
    const id = this.model.op('Draw board', () => {
      const def = this.model.addDefinition({ kind: 'panel', code: 'BOARD', name: this.model.uniqueName('Board'), label: 'Board', spec: { w: Math.round(bx.w), d: Math.round(bx.d), h: Math.round(bx.h), mat, edge: '1 mm', label: 'Board' } });
      return this.model.addInstance(def.id, bx.pos.map((v) => Math.round(v)), 0).id;
    });
    this.model.select([id]);
    this.toast(`Board ${Math.round(bx.w)} × ${Math.round(bx.d)} × ${Math.round(bx.h)} mm added. Draw the next one, or Esc.`);
  }
  groupSelected() {
    const ids = this.model.selected().map((i) => i.id);
    if (ids.length < 2) return this.toast('Select two or more items to group (Shift+click).');
    const name = prompt('Group name', 'Group') || 'Group';
    const inst = this.model.op('Make group', () => this.model.makeGroup(ids, name));
    this.model.select([inst.id]);
  }
  explodeSelected() {
    const s = this.model.selected()[0];
    if (!s || this.model.definitions.get(s.defId).kind !== 'group') return this.toast('Select a group to explode.');
    const ids = this.model.op('Explode', () => this.model.explode(s.id));
    this.model.select(ids);
  }
  saveToLibrary() {
    const sel = this.model.selected();
    if (sel.length !== 1) return this.toast('Select one unit or group to save to My library.');
    const root = this.model.definitions.get(sel[0].defId);
    const defs = [];
    const walk = (d) => { if (defs.some((x) => x.id === d.id)) return; defs.push(clone(d)); if (d.kind === 'group') d.spec.children.forEach((c) => walk(this.model.definitions.get(c.defId))); };
    walk(root);
    const name = prompt('Name in My library', root.label || root.name);
    if (!name) return;
    this.library.push({ name, root: root.id, defs });
    store.set('profin-library', this.library);
    this.ui.renderCatalog();
    this.toast(`Saved "${name}" to My library (Add tab).`);
  }
  placeLibrary(i) {
    const L = this.library[i];
    if (!L) return;
    // fresh ids so a library item can be placed many times independently
    const map = new Map(L.defs.map((d) => [d.id, uid('D')]));
    const defs = L.defs.map((d) => ({ ...clone(d), id: map.get(d.id), spec: d.kind === 'group' ? { ...d.spec, children: d.spec.children.map((c) => ({ ...c, defId: map.get(c.defId) })) } : clone(d.spec) }));
    for (const d of defs.slice(1)) if (!this.model.definitions.has(d.id)) this.model.definitions.set(d.id, d);
    this.viewer.startPlacement(defs[0]);
  }
  removeLibrary(i) { this.library.splice(i, 1); store.set('profin-library', this.library); this.ui.renderCatalog(); }

  // ---------------------------------------------------------------- render
  bindRender() {
    const S = this.studio;
    S.on((type, d) => {
      const bar = $('#render-bar');
      if (type === 'start') { bar.classList.remove('hidden'); this.ui.renderInspector(); $('#placing-hint').classList.add('hidden'); }
      if (type === 'stop') { bar.classList.add('hidden'); this.ui.renderInspector(); }
      if (type === 'status') $('#rb-text').textContent = d.text;
      if (type === 'progress') {
        $('#rb-fill').style.width = `${Math.min(100, (d.samples / d.target) * 100)}%`;
        $('#rb-text').textContent = d.compiling ? 'Compiling shaders…' : `${d.batch ? `Scene ${d.batch.at}/${d.batch.of} · ` : ''}${d.samples} / ${d.target} samples · ${d.seconds.toFixed(0)} s${d.active < 1 ? ` · ${Math.max(1, Math.round(d.active * 100))} % still sampling` : ''}`;
      }
      if (type === 'batchDone') this.toast(`All ${d.count} scenes rendered and downloaded.`);
      if (type === 'done') { $('#rb-text').textContent = `Done · ${d.samples} samples in ${d.seconds.toFixed(0)} s`; this.toast('Render finished — Save image to download it.'); }
    });
  }
  async startRender() {
    if (this.studio.active) return;
    if (!this.model.instances.size && !this.model.room.walls.length) return this.toast('Nothing to render yet — start with the Kitchen wizard.');
    try {
      await this.studio.start();
      this.status('Rendering — orbit, pan and zoom freely; the image refines when you stop. Esc to exit.');
    } catch (err) {
      console.error(err);
      this.studio.active && this.studio.stop();
      alert('The renderer could not start: ' + err.message);
    }
  }

  // ---------------------------------------------------------------- commands
  cmd(name) {
    const M = this.model, V = this.viewer, sel = M.selected();
    const C = {
      start: () => showStart(this),
      wizard: () => showWizard(this),
      'new-room': () => showNewRoom(this),
      new: () => { if (!M.instances.size || confirm('Start a new blank project? Unsaved changes will be lost.')) { M.clear(); this.autosave(); V.setView('iso'); } },
      open: () => $('#file-open').click(),
      save: () => this.download('profin-project.json', new Blob([JSON.stringify(M.toJSON(), null, 1)], { type: 'application/json' })),
      'export-glb': async () => { this.toast('Exporting…'); this.download('profin-model.glb', new Blob([await V.exportGLB()], { type: 'model/gltf-binary' })); },
      screenshot: () => this.downloadURL('profin-view.png', V.screenshot()),
      reports: () => this.openReports(),
      drawings: () => this.openDrawings(),
      undo: () => this.toast(M.undo() ? 'Undone' : 'Nothing to undo'),
      redo: () => this.toast(M.redo() ? 'Redone' : 'Nothing to redo'),
      copy: () => { if (sel.length) { this.clipboard = sel.map((i) => clone(i)); this.toast(`${sel.length} copied`); } },
      paste: () => { if (!this.clipboard) return; const ids = M.op('Paste', () => this.clipboard.filter((c) => M.definitions.has(c.defId)).map((c) => M.addInstance(c.defId, [c.pos[0] + 200, c.pos[1] - 200, c.pos[2]], c.rot).id)); M.select(ids); },
      duplicate: () => { if (!sel.length) return; const b = V.selectionBounds(); const ids = M.op('Duplicate', () => sel.map((c) => M.addInstance(c.defId, [c.pos[0] + b.max[0] - b.min[0], c.pos[1], c.pos[2]], c.rot).id)); M.select(ids); },
      delete: () => {
        const room = M.selectedRoomItem();
        if (sel.length) M.op('Delete', () => sel.forEach((i) => M.removeInstance(i.id)));
        else if (room) M.op('Delete', () => (room.kind === 'wall' ? M.removeWall(room.item.id) : M.removeOpening(room.item.id)));
      },
      'select-all': () => M.select([...M.instances.keys()]),
      group: () => this.groupSelected(),
      explode: () => this.explodeSelected(),
      'make-unique': () => { if (sel.length === 1) { M.op('Make unique', () => M.makeUnique(sel[0].id)); this.toast('This copy now has its own definition.'); } },
      'save-library': () => this.saveToLibrary(),
      hide: () => sel.length && M.op('Hide', () => sel.forEach((i) => M.updateInstance(i.id, (x) => { x.hidden = true; }))),
      unhide: () => M.op('Show all', () => [...M.instances.values()].forEach((i) => M.updateInstance(i.id, (x) => { x.hidden = false; }))),
      purge: () => { const n = M.purgeUnused(); this.toast(n ? `${n} unused definitions removed` : 'Nothing to purge'); },
      'toggle-open': () => { const t = sel.length ? sel : [...M.instances.values()]; const open = !t.some((i) => i.open); M.op(open ? 'Open' : 'Close', () => t.forEach((i) => M.updateInstance(i.id, (x) => { x.open = open; }))); },
      worktop: () => this.worktop(),
      snap: () => this.snapSelected(),
      sequence: () => this.arrangeSequence(),
      'wall-flip': () => { const w = M.selectedRoomItem()?.item; if (w) M.op('Flip wall', () => M.updateRoom(() => { [w.a, w.b] = [w.b, w.a]; })); },
      'wall-delete': () => { const w = M.selectedRoomItem()?.item; if (w) M.op('Delete wall', () => M.removeWall(w.id)); },
      'opening-delete': () => { const o = M.selectedRoomItem()?.item; if (o) M.op('Delete opening', () => M.removeOpening(o.id)); },
      'add-scene': () => { let thumb = ''; try { thumb = V.thumbnail(); } catch { /* no thumbnail */ } M.op('Save scene', () => { const sc = { name: `Scene ${M.scenes.length + 1}`, ...V.cameraState(), thumb }; for (const f of REGISTRY.scenes.save) f(this, sc); M.scenes.push(sc); }); this.ui.showTab('scenes'); this.toast('View saved as a scene.'); },
      tour: () => startTour(this),
      render: () => this.startRender(),
      'render-exit': () => { this.studio.stop(); this.status('Ready.'); },
      'render-save': async () => this.downloadURL(`profin-render-${Date.now()}.png`, await this.studio.snapshot()),
      'render-batch': () => {
        if (!M.scenes.length) return this.toast('Save some scenes first (Scenes tab).');
        this.studio.renderBatch(M.scenes, (name, url) => this.downloadURL(`profin-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`, url));
        this.toast(`Rendering ${M.scenes.length} scenes one after another — each image downloads when it finishes.`);
      },
      'render-focus': () => { this.focusPick = true; this.toast('Click the point you want in sharp focus.'); },
      'zoom-ext': () => V.zoomExtents(),
      'zoom-sel': () => V.zoomTo(),
      walk: () => {
        if (V.walk) { stopWalk(V); this.status('Ready.'); return; }
        if (V.placing) V.cancelPlacement();
        V.setTool('select');
        startWalk(V);
        this.status('Walk: W A S D or arrows move · drag to look · Q / E up and down · Shift runs · Esc leaves');
        this.toast('Walking at eye height. Drag to look around, W A S D to move, Esc to leave.');
      },
      'toggle-ortho': () => { V.setProjection(V.camera !== V.ortho); this.syncChecks(); },
      'toggle-cutaway': () => { V.cutaway = !V.cutaway; this.syncChecks(); },
      'style-shaded': () => { V.setStyle({ mode: 'shaded' }); this.syncChecks(); },
      'style-xray': () => { V.setStyle({ mode: V.style.mode === 'xray' ? 'shaded' : 'xray' }); this.syncChecks(); },
      'style-mono': () => { V.setStyle({ mode: V.style.mode === 'mono' ? 'shaded' : 'mono' }); this.syncChecks(); },
      'toggle-textures': () => { V.setStyle({ textures: !V.style.textures }); this.syncChecks(); },
      'toggle-edges': () => { V.setStyle({ edges: !V.style.edges }); this.syncChecks(); },
      'toggle-shadows': () => { V.setStyle({ shadows: !V.style.shadows }); this.syncChecks(); },
      'toggle-grid': () => { V.grid.visible = !V.grid.visible; this.syncChecks(); },
      'toggle-axes': () => { V.axes.visible = !V.axes.visible; this.syncChecks(); },
      'toggle-plan': () => this.plan.toggle(),
      'toggle-inference': () => { V.inference.enabled = !V.inference.enabled; setInferenceEnabled(V.inference.enabled); if (!V.inference.enabled) V.inference.hide(); this.syncChecks(); this.toast(V.inference.enabled ? 'Inference on: corners click onto endpoints, midpoints and edge lines.' : 'Inference off: only the magnetic snap.'); },
    };
    for (const v of ['iso', 'top', 'front', 'right', 'back', 'left']) C[`view-${v}`] = () => { V.lastView = v; V.setView(v); syncViewButtons(this); };
    for (const [k, fn] of Object.entries(REGISTRY.commands)) C[k] ||= () => fn(this);
    if (this.studio.active && !['render-exit', 'live-light', 'render-save', 'render-focus', 'render-batch', 'add-scene', 'save', 'reports', 'drawings', 'screenshot', 'toggle-left', 'toggle-right', 'shortcuts', 'palette', 'project-title', 'project-info'].includes(name) && !name.startsWith('view-') && name !== 'zoom-ext') {
      return this.toast('Exit the render first to edit the model.');
    }
    (C[name] || (() => console.warn('unknown command', name)))();
  }

  /** Menu entries contributed by feature modules go into the Tools menu, grouped (js/ui/shell.js). */
  buildModuleMenu() { buildToolsMenu(this); }
  bindMenus() {
    this.buildModuleMenu();
    document.addEventListener('click', (e) => {
      const m = e.target.closest('.menu');
      document.querySelectorAll('.menu.open').forEach((x) => { if (x !== m) x.classList.remove('open'); });
      if (m && e.target.closest('.menu > button')) m.classList.toggle('open');
      const c = e.target.closest('[data-cmd]');
      if (c && !e.target.closest('#inspector')) { this.cmd(c.dataset.cmd); m?.classList.remove('open'); }
      const t = e.target.closest('[data-tool]');
      if (t) {
        if (this.studio.active) return this.toast('Exit the render first.');
        this.viewer.setTool(t.dataset.tool);
        if (t.dataset.tool === 'paint') { this.ui.showTab('materials'); if (!this.viewer.paintKey) this.toast('Pick a material, then click surfaces.'); }
        if (t.dataset.tool === 'board') this.status('Board: click a corner on the floor or on top of something.');
        if (t.dataset.tool === 'push') this.status('Push/Pull: drag a face of a board, worktop or unit to resize it.');
        if (t.dataset.tool === 'wall') this.status('Walls: click to start, click each corner, type a length + Enter for exact walls, double-click to finish.');
      }
    });
    // clicks in the viewport while rendering: focus picking
    this.viewer.renderer.domElement.addEventListener('click', (e) => {
      if (this.studio.active && this.focusPick) { this.focusPick = false; const d = this.studio.focusAt(e); if (d) this.toast(`Focus set at ${(d / 1000).toFixed(2)} m`); }
    });
    $('#file-open').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const json = JSON.parse(await f.text());
        const imp = (REGISTRY.importers || []).find((x) => x.accepts(json)); // other project formats (modules)
        if (imp) { e.target.value = ''; return void (await imp.load(this, json, f.name)); }
        if (!json.definitions || !json.instances) throw new Error('Not a PROFIN Studio project.');
        this.model.load(json);
        this.viewer.setView('iso');
        this.toast(`Opened ${f.name}`);
      } catch (err) { alert('Could not open: ' + err.message); }
      e.target.value = '';
    });
    $('#lang-btn').textContent = getLang().toUpperCase();
    $('#lang-btn').addEventListener('click', () => setLang(getLang() === 'sq' ? 'en' : 'sq'));
    $('#theme-btn').addEventListener('click', () => {
      const r = document.documentElement;
      r.dataset.theme = r.dataset.theme === 'dark' ? 'light' : 'dark';
      store.set('profin-theme', r.dataset.theme);
      this.viewer.setTheme(r.dataset.theme === 'dark');
    });
    const th = store.get('profin-theme', 'dark'); // the studio is dark by default
    document.documentElement.dataset.theme = th;
    this.viewer.setTheme(th === 'dark');
    $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) this.closeModal(); });
  }
  syncTools() { document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === this.viewer.tool)); }
  syncChecks() {
    const V = this.viewer;
    const st = { ortho: V.camera === V.ortho, cutaway: V.cutaway, shaded: V.style.mode === 'shaded', xray: V.style.mode === 'xray', mono: V.style.mode === 'mono', textures: V.style.textures, edges: V.style.edges, shadows: V.style.shadows, grid: V.grid.visible, axes: V.axes.visible, inference: V.inference.enabled, plan: !!this.plan?.open };
    document.querySelectorAll('[data-check]').forEach((b) => b.classList.toggle('checked', !!st[b.dataset.check]));
  }

  bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if ((e.key === ' ' || e.key === 'Enter') && e.target.closest?.('button, a[href], summary, [role="button"], [role="tab"], [role="option"], [role="menuitem"]')) return; // keyboard users press the focused control
      const k = e.key, ctrl = e.ctrlKey || e.metaKey, V = this.viewer;
      const kl = k.toLowerCase();
      if (ctrl) {
        const map = { z: e.shiftKey ? 'redo' : 'undo', y: 'redo', c: 'copy', v: 'paste', d: 'duplicate', a: 'select-all', s: 'save', k: 'palette' };
        if (map[kl]) { e.preventDefault(); this.cmd(map[kl]); }
        return;
      }
      if (k === '[') return this.cmd('toggle-left');
      if (k === ']') return this.cmd('toggle-right');
      if (k === '?' || (k === '/' && e.shiftKey)) return this.cmd('shortcuts');
      if (k === 'Escape') {
        if (!$('#modal').classList.contains('hidden')) return this.closeModal();
        if (this.studio.active) return this.cmd('render-exit');
        if (V.walk) return this.cmd('walk');
        if (V.placing) return V.cancelPlacement();
        if (V.wallDraw) return V.endWall();
        if (V.board) return V.endBoard();
        if (V.tape) return V.endTape();
        if (V.editCtx) return V.exitEdit();
        if (V.tool !== 'select') return V.setTool('select');
        V.clearMeasures();
        return this.model.clearSelection();
      }
      if (this.studio.active) return;
      // precision input: right after (or during) a move, rotate or push/pull, typing goes straight to Measurements
      if (/^[0-9.,-]$/.test(k) && !e.altKey && V.exactTarget()) {
        e.preventDefault();
        const box = $('#vcb');
        box.value = k;
        box.focus();
        box.setSelectionRange(1, 1);
        return;
      }
      // arrow keys while dragging the move gizmo lock the axis: → X (red), ← Y (green), ↑ Z (blue), ↓ unlock
      const locks = { ArrowRight: 'X', ArrowLeft: 'Y', ArrowUp: 'Z', ArrowDown: null };
      if (k in locks && V.dragInfo?.active) { e.preventDefault(); V.setDragLock(locks[k]); return; }
      if (V.placing && kl === 'r') return V.rotatePlacement(e.shiftKey ? -90 : 90);
      if (kl === 'p' && e.shiftKey) { e.preventDefault(); return this.cmd('toggle-plan'); }
      if (k === 'Delete' || k === 'Backspace') return this.cmd('delete');
      const tools = { ' ': 'select', m: 'move', q: 'rotate', t: 'tape', b: 'paint', l: 'wall', d: 'board', p: 'push' };
      if (tools[kl] !== undefined) { e.preventDefault(); return V.setTool(tools[kl]); }
      const cmds = { o: 'toggle-open', w: 'worktop', g: 'group', r: 'render', f: 'zoom-sel', v: 'walk' };
      if (cmds[kl] && !e.shiftKey) return this.cmd(cmds[kl]);
      if (k === 'Z' && e.shiftKey) return this.cmd('zoom-ext');
      if ('123456'.includes(k) && k.length === 1) return this.cmd('view-' + ['iso', 'top', 'front', 'right', 'back', 'left'][Number(k) - 1]);
      const arrows = { ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], ArrowUp: [0, 1, 0], ArrowDown: [0, -1, 0], PageUp: [0, 0, 1], PageDown: [0, 0, -1] };
      if (arrows[k] && this.model.selection.size) { e.preventDefault(); this.nudge(arrows[k], e.shiftKey ? this.ctrl.step * 10 : this.ctrl.step); }
    });
  }

  /** Measurements box: exact wall length while drawing, or W,H,D for the selected item. */
  bindVCB() {
    const el = $('#vcb');
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const vals = el.value.split(/[;,x×\s]+/).filter(Boolean).map(Number);
      el.blur();
      if (this.exactValue(vals)) return;
      if (vals.some((v) => !isFinite(v) || v <= 0) || !vals.length) return this.toast('Type numbers in mm, e.g. 600,720,560');
      if (this.viewer.tool === 'wall' && this.viewer.wallDraw) { this.viewer.wallLength(vals[0]); return; }
      if (this.viewer.tool === 'board' && this.viewer.board) { this.viewer.boardValues(vals); return; }
      const sel = this.model.selected();
      const room = this.model.selectedRoomItem();
      if (!sel.length && room?.kind === 'wall') return this.editWall('len', vals[0]);
      if (sel.length !== 1) return this.toast('Select one unit, board or worktop, then type its size.');
      const def = this.model.definitions.get(sel[0].defId);
      const keys = { cabinet: ['w', 'h', 'd'], panel: ['w', 'd', 'h'], worktop: ['w', 'd', 't'] }[def.kind];
      if (!keys) return this.toast('This item has a fixed size — try its variants instead.');
      this.editDef(def.id, 'Resize', (s) => vals.slice(0, 3).forEach((v, i) => { s[keys[i]] = v; }));
      this.toast(`${def.name} → ${vals.join(' × ')} mm`);
    });
  }

  /**
   * Exact value after (or during) a gizmo drag or a push/pull: a distance along the drag (or dx,dy,dz), an angle, or the
   * pushed face's size. It joins the drag's undo step. Returns false when nothing is waiting for a value.
   */
  exactValue(vals) {
    const V = this.viewer, what = V.exactTarget();
    if (!what) return false;
    if (!vals.length || vals.some((v) => !isFinite(v))) { this.toast('Type a number in mm (or an angle in degrees for Rotate).'); return true; }
    if (what === 'move') {
      const vec = V.applyExactMove(vals.length === 3 ? vals : vals[0]);
      if (vec) this.toast(vals.length === 3 ? `Moved ${vals.map(Math.round).join(', ')} mm` : `Moved ${Math.round(vals[0])} mm along ${V.dragInfo.lock || (/^[XYZ]$/.test(V.dragInfo.axis) ? V.dragInfo.axis : 'the drag')}`);
    } else if (what === 'rotate') {
      const a = V.applyExactRotate(vals[0]);
      if (a !== false) this.toast(`Rotated ${Math.round(a * 10) / 10}°`);
    } else {
      if (vals[0] <= 0) { this.toast('Type the new size in mm, e.g. 600'); return true; }
      const r = V.applyExactPush(vals[0]);
      if (r) this.status(`Push/Pull: ${r.key} = ${Math.round(r.value)} mm (${r.delta > 0 ? '+' : ''}${Math.round(r.delta)}) — type the size, Enter`, r.value);
    }
    return true;
  }

  openReports(tab = 'summary') {
    const body = this.modal('Reports', renderReports(this.model, tab, this.rates), {
      actions: '<button class="btn" id="csv-cut">Cut list CSV</button><button class="btn" id="csv-bom">Hardware CSV</button><button class="btn" id="rep-print">Print</button>',
    });
    body.onclick = (e) => {
      const b = e.target.closest('[data-rtab]');
      if (b) return this.openReports(b.dataset.rtab);
      const c = e.target.closest('[data-cmd-reg]');
      if (c) this.cmd(c.dataset.cmdReg);
    };
    body.onchange = (e) => {
      const r = e.target.dataset.rate;
      if (!r) return;
      this.setRate(r, e.target.value);
      this.openReports('quote');
    };
    $('#csv-cut').onclick = () => this.download('cut-list.csv', new Blob([cutListCSV(collect(this.model).parts)], { type: 'text/csv' }));
    $('#csv-bom').onclick = () => this.download('hardware.csv', new Blob([bomCSV(collect(this.model).hardware)], { type: 'text/csv' }));
    $('#rep-print').onclick = () => window.print();
  }
  openDrawings() {
    const pages = buildDrawings(this.model, this.projectName());
    if (!pages.length) return this.toast('Add walls and units first — drawings need a room with units.');
    const body = this.modal('Drawings', `<div class="sheets">${pages.map((p, i) => `<div><div class="sheet-head"><span>${p.title}</span><button class="btn" data-svg="${i}">Download SVG</button></div>${p.svg}</div>`).join('')}</div>`, {
      actions: '<button class="btn primary" id="dw-print">Print / Save as PDF</button>',
    });
    body.onclick = (e) => {
      const b = e.target.closest('[data-svg]');
      if (b) this.download(`profin-${pages[b.dataset.svg].title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`, new Blob([pages[b.dataset.svg].svg], { type: 'image/svg+xml' }));
    };
    document.querySelector('#dw-print').onclick = () => window.print();
  }
  projectName() { return REGISTRY.projectTitle?.(this.model) || this.model.meta?.name || 'Kitchen project'; }
  download(name, blob) { const url = URL.createObjectURL(blob); this.downloadURL(name, url); setTimeout(() => URL.revokeObjectURL(url), 2000); }
  downloadURL(name, url) { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); }
  autosave() { clearTimeout(this._save); this._save = setTimeout(() => { store.set(BRAND.storageKey, this.model.toJSON({ assets: false })); savedFlash(); }, 400); } // big assets autosave to IndexedDB (js/modules/model-import.js)
}

startI18n();
window.app = new App();
