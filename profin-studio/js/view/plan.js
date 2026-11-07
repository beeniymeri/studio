// Editable plan view beside the 3D view (split screen). The drawing is the printed floor plan (planSVG in
// js/ui/drawings.js: walls, openings, footprints, door swings, width chains), shown live and editable:
//   click a unit to select it (Shift adds) · drag it to move (same magnetic snap as 3D) · drag a wall to move it
//   sideways · drag a wall end (round handle) to stretch it · double-click a wall to add a window · wheel zooms,
//   drag on empty paper pans · with Walk on, a click puts the walker there.
// Every edit is a model op, so the 3D view, undo and autosave follow through model events. Units standing against a
// wall move with it; openings keep their place. Toggle: View ▸ Plan beside 3D, or Shift+P.

import * as THREE from 'three';
import { planSVG, elevationSVG } from '../ui/drawings.js';
import { wallFrame } from '../core/room.js';
import { boxCorners } from './inference.js';

const NS = 'http://www.w3.org/2000/svg';
const OPEN_KEY = 'profin-plan-open', W_KEY = 'profin-plan-w';
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const DEG = Math.PI / 180;

export class PlanView {
  constructor(app) {
    this.app = app;
    this.model = app.model;
    this.viewer = app.viewer;
    this.open = false;
    this.view = null; // { x, y, w } in drawing units (the visible window); height follows the pane's aspect
    this.sc = 25; // model mm per drawing unit (chosen like the printed sheet's scale)
    this.drag = null;
    this.build();
    this.model.on((type) => {
      if (!this.open) return;
      if (type === 'selection') return this.decorate();
      if (type === 'reset' || !this.fitted) this.needFit = true; // a project was loaded or built: frame it
      this.schedule();
    });
    this.viewer.on((type) => { if (this.open && type === 'draw') this.scheduleOverlay(); });
    if (store.get(OPEN_KEY, false)) this.toggle(true);
  }

  // ---------------------------------------------------------------- DOM
  build() {
    const pane = (this.pane = document.createElement('section'));
    pane.id = 'plan';
    pane.className = 'plan-pane';
    pane.innerHTML = `<div class="plan-bar"><div class="plan-tabs"></div><span class="plan-hint">drag units and walls · double-click a wall for a window</span>
      <button class="icon-btn" data-plan="fit" title="Fit the plan (F with the pointer over it)"><svg viewBox="0 0 24 24"><path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6"/></svg></button>
      <button class="icon-btn" data-plan="close" title="Close the plan (Shift P)"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      <svg class="plan-svg" xmlns="${NS}"><g class="pl-content"></g><g class="pl-over"></g></svg>
      <div class="plan-divider" title="Drag to resize"></div>`;
    document.querySelector('#main').prepend(pane);
    this.svg = pane.querySelector('svg.plan-svg');
    this.content = pane.querySelector('.pl-content');
    this.over = pane.querySelector('.pl-over');
    pane.querySelector('[data-plan="fit"]').onclick = () => this.fit();
    this.tabs = pane.querySelector('.plan-tabs');
    this.hint = pane.querySelector('.plan-hint');
    this.tabs.onclick = (e) => { const b = e.target.closest('[data-mode]'); if (b) this.setMode(b.dataset.mode || null); };
    pane.querySelector('[data-plan="close"]').onclick = () => this.toggle(false);
    this.bindDivider(pane.querySelector('.plan-divider'));
    this.bindPointer();
    new ResizeObserver(() => { if (this.open) this.applyView(); }).observe(this.svg);
    const w = store.get(W_KEY, null);
    if (w) document.querySelector('#app').style.setProperty('--plan-w', `${w}px`);
  }
  toggle(on = !this.open) {
    this.open = on;
    store.set(OPEN_KEY, on);
    document.querySelector('#app').classList.toggle('plan-open', on);
    if (on) { this.render(); this.fit(); }
    this.app.syncChecks?.();
  }
  bindDivider(el) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const move = (ev) => {
        const w = Math.max(240, Math.min(window.innerWidth * 0.75, ev.clientX));
        document.querySelector('#app').style.setProperty('--plan-w', `${Math.round(w)}px`);
      };
      const up = () => {
        el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up);
        store.set(W_KEY, Math.round(this.pane.getBoundingClientRect().width));
      };
      el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
    });
  }

  // ---------------------------------------------------------------- drawing
  schedule() { if (this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; this.render(); if (this.needFit) this.fit(); }); }
  scheduleOverlay() { if (this.rafO) return; this.rafO = requestAnimationFrame(() => { this.rafO = 0; this.overlay(); }); }
  render() {
    if (!this.open) return;
    if (this.mode && !this.model.wall(this.mode)) this.mode = null;
    const r = this.mode ? elevationSVG(this.model, this.mode, { sc: this.sc }) : planSVG(this.model, { sc: this.sc, tag: true });
    if (!r) { this.mode = null; return this.render(); } // no unit left on that wall
    this.plan = r;
    this.content.innerHTML = r.inner;
    this.renderTabs();
    this.decorate();
  }
  /** Plan, or the elevation of one wall (only walls with units have one). */
  setMode(wallId) {
    if ((wallId || null) === (this.mode || null)) return;
    this.mode = wallId || null;
    this.hint.textContent = this.mode ? 'drag the blue line to lift the wall units · the orange line sets the splashback · drag a grip to change a width' : 'drag units and walls · double-click a wall for a window';
    this.render();
    this.fit();
  }
  renderTabs() {
    const walls = this.model.room.walls || [];
    const letters = walls.map((w, i) => ({ id: w.id, l: String.fromCharCode(65 + i) })).filter((x) => x.id === this.mode || elevationSVG(this.model, x.id, { sc: 1000 }));
    const html = `<button class="${this.mode ? '' : 'on'}" data-mode="">Plan</button>${letters.map((x) => `<button class="${x.id === this.mode ? 'on' : ''}" data-mode="${x.id}" title="Elevation of wall ${x.l}">${x.l}</button>`).join('')}`;
    if (this.tabs.innerHTML !== html) this.tabs.innerHTML = html;
  }
  /** Selection highlight and the overlay (wall handles, camera). */
  decorate() {
    const sel = this.model.selection;
    for (const g of this.content.querySelectorAll('[data-id],[data-wall],[data-opening]')) g.classList.toggle('sel', sel.has(g.dataset.id || g.dataset.wall || g.dataset.opening));
    this.overlay();
  }
  /**
   * Fit the room in the free part of the pane (right of the icon rail, under the bar, above the status pill), with
   * room for the dimension chains. The scale is chosen like a printed sheet's, for ~11 px text at this size.
   */
  fit() {
    if (!this.open) return;
    this.needFit = false;
    const b = (this.plan || planSVG(this.model, { sc: this.sc })).bounds;
    const r = this.svg.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const inset = { l: 70, t: 104, r: 16, b: 64 };
    const fw = Math.max(80, r.width - inset.l - inset.r), fh = Math.max(80, r.height - inset.t - inset.b);
    if (!b) { this.view = { x: -10, y: -10, w: r.width / 3 }; return this.applyView(); }
    this.fitted = true;
    // the chains and wall letters sit up to ~13 drawing units outside the walls, whatever the scale
    const W = b.max[0] - b.min[0], H = b.max[1] - b.min[1], PAD = 13, K = 4.5; // K: px per unit, ~10 px text
    const scales = [10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250, 300];
    const sc = scales.find((s) => W / s + 2 * PAD <= fw / K && H / s + 2 * PAD <= fh / K) || scales.at(-1);
    if (sc !== this.sc) { this.sc = sc; this.render(); }
    const k = Math.min(fw / (W / this.sc + 2 * PAD), fh / (H / this.sc + 2 * PAD)); // px per drawing unit
    const cx = (b.min[0] + b.max[0]) / 2 / this.sc, cy = -(b.min[1] + b.max[1]) / 2 / this.sc;
    // centre of the free area, in px from the svg's top-left
    const fx = inset.l + fw / 2, fy = inset.t + fh / 2;
    this.view = { x: cx - fx / k, y: cy - fy / k, w: r.width / k };
    this.applyView();
  }
  applyView() {
    if (!this.view) return this.fit();
    const r = this.svg.getBoundingClientRect();
    const h = this.view.w * ((r.height || 1) / (r.width || 1));
    this.svg.setAttribute('viewBox', `${this.view.x} ${this.view.y} ${this.view.w} ${h}`);
    this.k = (r.width || 1) / this.view.w; // screen px per drawing unit
    this.overlay();
  }
  /** Model mm ↔ screen. */
  toModel(e) {
    const r = this.svg.getBoundingClientRect();
    const u = this.view.x + (e.clientX - r.left) / this.k, v = this.view.y + (e.clientY - r.top) / this.k;
    return [u * this.sc, -v * this.sc];
  }
  P(p) { return [p[0] / this.sc, -p[1] / this.sc]; }

  overlay() {
    if (!this.open || !this.k) return;
    if (this.mode) return this.overlayElev();
    const px = 1 / this.k; // one screen pixel in drawing units
    let g = '';
    // wall end handles
    const seen = new Set();
    for (const w of this.model.room.walls) for (const q of [w.a, w.b]) {
      const key = `${Math.round(q[0])},${Math.round(q[1])}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const c = this.P(q);
      g += `<circle class="pl-handle" data-end="${key}" cx="${c[0]}" cy="${c[1]}" r="${5 * px}" stroke-width="${1.5 * px}"/>`;
    }
    // where the 3D camera stands and looks
    const V = this.viewer, root = V.root;
    const cam = root.worldToLocal(V.camera.position.clone()), tgt = root.worldToLocal(V.controls.target.clone());
    const dir = Math.atan2(tgt.y - cam.y, tgt.x - cam.x), half = ((V.camera.fov || 40) * DEG) / 2 * (V.container.clientWidth / Math.max(1, V.container.clientHeight));
    const c = this.P([cam.x, cam.y]), L = 46 * px;
    const a1 = [c[0] + Math.cos(dir - half) * L, c[1] - Math.sin(dir - half) * L], a2 = [c[0] + Math.cos(dir + half) * L, c[1] - Math.sin(dir + half) * L];
    g += `<path class="pl-cam" d="M${c[0]} ${c[1]}L${a1[0]} ${a1[1]}L${a2[0]} ${a2[1]}Z" stroke-width="${1.2 * px}"/><circle class="pl-camdot" cx="${c[0]}" cy="${c[1]}" r="${4 * px}"/>`;
    this.over.innerHTML = g;
  }

  // ---------------------------------------------------------------- interaction
  bindPointer() {
    const svg = this.svg;
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = svg.getBoundingClientRect(), f = Math.exp(e.deltaY * 0.0015);
      const ux = this.view.x + (e.clientX - r.left) / this.k, uy = this.view.y + (e.clientY - r.top) / this.k;
      this.view.w *= f;
      this.view.x = ux - (ux - this.view.x) * f;
      this.view.y = uy - (uy - this.view.y) * f;
      this.applyView();
    }, { passive: false });
    svg.addEventListener('pointerdown', (e) => this.down(e));
    svg.addEventListener('pointermove', (e) => this.move(e));
    svg.addEventListener('pointerup', (e) => this.up(e));
    svg.addEventListener('dblclick', (e) => this.double(e));
    svg.addEventListener('contextmenu', (e) => e.preventDefault());
    svg.addEventListener('pointerleave', () => this.hover(null));
    window.addEventListener('keydown', (e) => {
      if (!this.open || !this.pane.matches(':hover') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (e.key === 'f' || e.key === 'F') { e.stopImmediatePropagation(); this.fit(); }
    }, true);
  }
  /**
   * What is under the pointer: a wall-end handle, else the units whose footprint contains the point (smallest first,
   * so a hob wins over its unit and a wall unit over the base unit below; `ids` lists them all for click-cycling),
   * else an opening or a wall.
   */
  pick(e) {
    // by position: while the pointer is captured, events (and the double-click) target the svg itself
    const el = (document.elementFromPoint(e.clientX, e.clientY) || e.target).closest?.('[data-end],[data-opening],[data-wall],[data-elev],[data-band],[data-wid]');
    if (el?.dataset.elev) return { elev: el.dataset.elev };
    if (el?.dataset.band) return { band: el.dataset.band };
    if (el?.dataset.wid) return { wid: el.dataset.wid };
    if (this.mode) { const ids = this.elevUnitsAt(this.toModel(e)); return ids.length ? { id: ids[0], ids } : null; }
    if (el?.dataset.end) return { end: el.dataset.end };
    const at = this.toModel(e), ids = this.unitsAt(at);
    if (ids.length) return { id: ids[0], ids };
    if (el?.dataset.opening) return { opening: el.dataset.opening };
    if (el?.dataset.wall) return { wall: el.dataset.wall };
    return null;
  }
  unitsAt(p) {
    const found = new Map();
    for (const l of this.plan?.items || []) {
      if (!l.id) continue;
      const bb = l.data.bbox, c = boxCorners(bb, l.inst.pos, l.inst.rot).slice(0, 4);
      if (!inPoly(p, c)) continue;
      const area = (bb.max[0] - bb.min[0]) * (bb.max[1] - bb.min[1]);
      found.set(l.id, Math.min(found.get(l.id) ?? Infinity, area));
    }
    return [...found.entries()].sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  }
  hover(hit) {
    const id = hit?.id || null;
    if (id === this.hoverId) return;
    this.content.querySelector('.hov')?.classList.remove('hov');
    this.hoverId = id;
    if (id) this.content.querySelector(`[data-id="${CSS.escape(id)}"]`)?.classList.add('hov');
    this.viewer.hoverInstance?.(id);
  }
  down(e) {
    const M = this.model, V = this.viewer;
    this.svg.setPointerCapture(e.pointerId);
    const at = this.toModel(e);
    if (e.button !== 0) { this.drag = { pan: true, x: e.clientX, y: e.clientY, view: { ...this.view } }; return; }
    if (V.walk) { this.placeWalker(at); this.drag = null; return; }
    const hit = this.pick(e);
    if (hit?.elev) { this.drag = null; return this.setMode(hit.elev); }
    if (hit?.band) return this.startBand(hit.band, at);
    if (hit?.wid) return this.startWidth(hit.wid, at);
    if (this.mode && hit?.id) { M.select([hit.id]); this.drag = null; return; } // elevation: select (moving is done in the plan)
    if (hit?.end) return this.startEnd(hit.end, at);
    if (hit?.id) {
      // a unit already selected under the pointer keeps the selection (to drag it); a click without dragging then
      // steps to the next unit under the pointer (wall unit → base unit below, …)
      const already = hit.ids.find((id) => M.selection.has(id));
      const id = already || hit.id;
      const inst = M.instances.get(id);
      if (e.shiftKey) M.select([id], 'toggle');
      else if (!already) M.select([id]);
      const ids = [...M.selection].filter((x) => M.instances.get(x) && !M.instances.get(x).locked);
      if (!inst || inst.locked || !ids.length) { this.drag = null; return; }
      this.drag = { kind: 'units', at, ids, from: new Map(ids.map((x) => [x, [...M.instances.get(x).pos]])), moved: false, cycle: already && !e.shiftKey && hit.ids.length > 1 ? hit.ids[(hit.ids.indexOf(already) + 1) % hit.ids.length] : null };
      return;
    }
    if (hit?.opening) { M.select([hit.opening]); this.drag = null; return; }
    if (hit?.wall) {
      M.select([hit.wall]);
      const w = M.wall(hit.wall);
      this.drag = { kind: 'wall', at, wallId: hit.wall, n: wallFrame(w).n, before: JSON.parse(JSON.stringify(M.room)), moved: false };
      return;
    }
    this.drag = { pan: true, x: e.clientX, y: e.clientY, view: { ...this.view }, clear: true };
  }
  move(e) {
    const D = this.drag;
    if (!D) return this.hover(this.pick(e));
    if (D.pan) {
      const dx = (e.clientX - D.x) / this.k, dy = (e.clientY - D.y) / this.k;
      if (Math.abs(e.clientX - D.x) + Math.abs(e.clientY - D.y) > 3) D.panned = true;
      this.view.x = D.view.x - dx; this.view.y = D.view.y - dy;
      return this.applyView();
    }
    const at = this.toModel(e);
    const d = [at[0] - D.at[0], at[1] - D.at[1]];
    if (!D.moved && Math.hypot(d[0], d[1]) * this.k / this.sc < 3) return; // a click, not a drag yet
    D.moved = true;
    if (D.kind === 'units') return this.dragUnits(D, d);
    if (D.kind === 'wall') return this.dragWall(D, d);
    if (D.kind === 'end') return this.dragEnd(D, at);
    if (D.kind === 'band') return this.dragBand(D, d);
    if (D.kind === 'width') return this.dragWidth(D, d);
  }
  up(e) {
    const D = this.drag;
    this.drag = null;
    if (!D) return;
    if (D.pan) { if (D.clear && !D.panned) this.model.clearSelection(); return; }
    if (!D.moved) { if (D.cycle) this.model.select([D.cycle]); return; }
    if (D.kind === 'units') return this.commitUnits(D);
    if (D.kind === 'wall' || D.kind === 'end') return this.commitRoom(D, D.kind === 'wall' ? 'Move wall' : 'Stretch wall');
    if (D.kind === 'band') return this.commitBand(D);
    if (D.kind === 'width') return this.commitWidth(D);
  }

  // ---------------------------------------------------------------- elevation editing
  /** What stands on the elevation's wall: units { id, s0, s1, z0, z1, band, def }, worktops { id, s0, s1, top, splash, defId }. */
  elevInfo() {
    const M = this.model, V = this.viewer, w = M.wall(this.mode);
    if (!w) return null;
    const f = wallFrame(w), units = [], worktops = [];
    for (const l of this.plan?.mine || []) {
      const inst = M.instances.get(l.id);
      if (!inst || inst.defId !== l.def.id) continue; // groups are edited in the plan
      const bb = V.objects.get(inst.id)?.userData.bbox || l.data.bbox;
      const c = boxCorners(bb, inst.pos, inst.rot).slice(0, 4).map((p) => (p[0] - w.a[0]) * f.u[0] + (p[1] - w.a[1]) * f.u[1]);
      const s0 = Math.min(...c), s1 = Math.max(...c), z0 = inst.pos[2] + bb.min[2], z1 = inst.pos[2] + bb.max[2];
      if (l.def.kind === 'cabinet') units.push({ id: inst.id, s0, s1, z0, z1, def: l.def, band: l.def.spec.type === 'wall' || l.def.spec.mountZ != null ? 'wall' : 'floor' });
      if (l.def.kind === 'worktop') worktops.push({ id: inst.id, defId: l.def.id, s0, s1, top: inst.pos[2] + l.def.spec.t, splash: l.def.spec.splash || 0 });
    }
    return { w, f, units, worktops };
  }
  elevUnitsAt(p) {
    const E = this.elevInfo();
    if (!E) return [];
    return E.units.filter((u) => p[0] > u.s0 && p[0] < u.s1 && p[1] > u.z0 && p[1] < u.z1).sort((a, b) => (a.s1 - a.s0) * (a.z1 - a.z0) - (b.s1 - b.s0) * (b.z1 - b.z0)).map((u) => u.id);
  }
  overlayElev() {
    const E = this.elevInfo(), px = 1 / this.k, sc = this.sc, D = this.drag;
    if (!E) { this.over.innerHTML = ''; return; }
    const P = (s, z) => [s / sc, -z / sc];
    let g = '';
    const line = (s0, s1, z, cls, band) => {
      const a = P(s0, z), b = P(s1, z);
      return `<g class="${cls}" data-band="${band}"><line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke-width="${2 * px}"/><line class="hit" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke-width="${12 * px}"/><circle cx="${b[0] + 8 * px}" cy="${b[1]}" r="${5 * px}" stroke-width="${1.5 * px}"/></g>`;
    };
    const wallU = E.units.filter((u) => u.band === 'wall');
    if (wallU.length) {
      const dz = D?.kind === 'band' && D.band === 'wall' ? D.dz || 0 : 0;
      g += line(Math.min(...wallU.map((u) => u.s0)) - 80, Math.max(...wallU.map((u) => u.s1)) + 80, Math.min(...wallU.map((u) => u.z0)) + dz, 'pl-band', 'wall');
    }
    if (E.worktops.length) {
      const top = Math.max(...E.worktops.map((x) => x.top)), sp = D?.kind === 'band' && D.band === 'splash' ? D.splash ?? D.splash0 : Math.max(...E.worktops.map((x) => x.splash));
      g += line(Math.min(...E.worktops.map((x) => x.s0)), Math.max(...E.worktops.map((x) => x.s1)), top + sp, 'pl-splash', 'splash');
    }
    for (const u of E.units.filter((x) => this.model.selection.has(x.id))) { const a = P(u.s0, u.z1), b = P(u.s1, u.z0); g += `<rect class="pl-selrect" x="${a[0]}" y="${a[1]}" width="${b[0] - a[0]}" height="${b[1] - a[1]}" stroke-width="${2 * px}"/>`; }
    for (const u of E.units) {
      const s1 = u.s1 + (D?.kind === 'width' && D.id === u.id ? D.dw || 0 : 0), c = P(s1, (u.z0 + u.z1) / 2);
      g += `<rect class="pl-wgrip" data-wid="${u.id}" x="${c[0] - 3 * px}" y="${c[1] - 9 * px}" width="${6 * px}" height="${18 * px}" rx="${2 * px}" stroke-width="${1.2 * px}"/>`;
    }
    this.over.innerHTML = g;
  }
  startBand(band, at) {
    const E = this.elevInfo();
    if (!E) return;
    const ids = band === 'wall' ? E.units.filter((u) => u.band === 'wall').map((u) => u.id) : E.worktops.map((x) => x.id);
    const top = band === 'splash' ? Math.max(...E.worktops.map((x) => x.top)) : 0;
    this.drag = { kind: 'band', band, at, ids, from: new Map(ids.map((id) => [id, [...this.model.instances.get(id).pos]])), top, splash0: band === 'splash' ? Math.max(...E.worktops.map((x) => x.splash)) : 0, defs: [...new Set(E.worktops.map((x) => x.defId))], moved: false };
  }
  dragBand(D, d) {
    const V = this.viewer;
    if (D.band === 'wall') {
      D.dz = Math.round(d[1] / 10) * 10;
      for (const id of D.ids) { const o = V.objects.get(id), p0 = D.from.get(id); if (o) o.position.z = p0[2] + D.dz; }
      V.needsRender = true;
      this.app.status(`Wall units ${D.dz >= 0 ? '+' : ''}${D.dz} mm`);
    } else {
      D.splash = Math.max(0, Math.round((D.splash0 + d[1]) / 10) * 10);
      this.app.status(`Splashback ${D.splash} mm`);
    }
    this.overlayElev();
  }
  commitBand(D) {
    const M = this.model;
    if (D.band === 'wall') {
      if (!D.dz) return;
      M.op('Lift wall units', () => {
        if (M.room.wallBand) M.updateRoom((r) => { r.wallBand = { ...r.wallBand, bottom: r.wallBand.bottom + D.dz, top: r.wallBand.top + D.dz }; }); // the band moves with them
        for (const id of D.ids) M.updateInstance(id, (i) => { i.pos = [i.pos[0], i.pos[1], Math.round((D.from.get(id)[2] + D.dz) * 10) / 10]; });
      });
      this.app.toast(`${D.ids.length} wall unit${D.ids.length > 1 ? 's' : ''} ${D.dz > 0 ? 'raised' : 'lowered'} ${Math.abs(D.dz)} mm`);
    } else {
      if (D.splash === D.splash0) return;
      M.op('Splashback', () => { for (const id of D.defs) M.updateDefinition(id, (d) => { d.spec.splash = D.splash; }); });
    }
  }
  startWidth(id, at) {
    const E = this.elevInfo(), u = E?.units.find((x) => x.id === id);
    if (!u) return;
    this.model.select([id]);
    // neighbours to the right in the same band move with the new edge, so the run stays tight
    const right = E.units.filter((x) => x.band === u.band && x.id !== id && x.s0 >= u.s1 - 1).map((x) => x.id);
    this.drag = { kind: 'width', at, id, w0: u.def.spec.w, right, f: E.f, from: new Map([id, ...right].map((x) => [x, [...this.model.instances.get(x).pos]])), moved: false };
  }
  dragWidth(D, d) {
    const V = this.viewer, step = 10;
    const w = Math.max(150, Math.round((D.w0 + d[0]) / step) * step);
    D.dw = w - D.w0; D.w = w;
    for (const id of D.right) { const o = V.objects.get(id), p0 = D.from.get(id); if (o) o.position.set(p0[0] + D.f.u[0] * D.dw, p0[1] + D.f.u[1] * D.dw, p0[2]); }
    V.needsRender = true;
    this.app.status(`Width ${w} mm (${D.dw >= 0 ? '+' : ''}${D.dw})`);
    this.overlayElev();
  }
  commitWidth(D) {
    const M = this.model;
    if (!D.dw) return;
    M.op('Resize', () => {
      const def = M.usageOf(M.instances.get(D.id).defId) > 1 ? M.makeUnique(D.id) : M.definitions.get(M.instances.get(D.id).defId);
      M.updateDefinition(def.id, (d) => { d.spec.w = D.w; });
      for (const id of D.right) M.updateInstance(id, (i) => { const p0 = D.from.get(id); i.pos = [Math.round((p0[0] + D.f.u[0] * D.dw) * 10) / 10, Math.round((p0[1] + D.f.u[1] * D.dw) * 10) / 10, p0[2]]; });
    });
    this.app.toast(`Width ${D.w} mm${D.right.length ? ` · ${D.right.length} neighbour${D.right.length > 1 ? 's' : ''} moved along` : ''}`);
  }

  // units: live in both views (no model change until release), one Move step at the end
  dragUnits(D, d) {
    const M = this.model, V = this.viewer;
    const grid = V.snap.enabled ? V.snap.grid : 1;
    let dd = [Math.round(d[0] / grid) * grid, Math.round(d[1] / grid) * grid];
    if (D.ids.length === 1) { // the same magnetic snap as in 3D, against everything but itself
      const id = D.ids[0], inst = M.instances.get(id), bb = V.objects.get(id)?.userData.bbox;
      if (bb) {
        const p0 = D.from.get(id), want = [p0[0] + dd[0], p0[1] + dd[1], p0[2]];
        const got = V.snapToNeighbors(want, inst.rot, bb, false, new Set([id]));
        dd = [got[0] - p0[0], got[1] - p0[1]];
      }
    }
    D.d = dd;
    for (const id of D.ids) {
      const p0 = D.from.get(id), o = V.objects.get(id);
      if (o) o.position.set(p0[0] + dd[0], p0[1] + dd[1], p0[2]);
      const g = this.content.querySelector(`[data-id="${CSS.escape(id)}"]`);
      if (g) g.setAttribute('transform', `translate(${dd[0] / this.sc} ${-dd[1] / this.sc})`);
    }
    V.needsRender = true;
    this.app.status(`Move ${Math.round(dd[0])}, ${Math.round(dd[1])} mm`);
  }
  commitUnits(D) {
    const M = this.model, dd = D.d || [0, 0];
    if (!dd[0] && !dd[1]) { this.render(); this.viewer.rebuildAll(); return; }
    M.op('Move', () => { for (const id of D.ids) M.updateInstance(id, (i) => { const p0 = D.from.get(id); i.pos = [Math.round((p0[0] + dd[0]) * 10) / 10, Math.round((p0[1] + dd[1]) * 10) / 10, p0[2]]; }); });
  }

  // walls: move sideways (the walls joined to it stretch), or drag one end
  dragWall(D, d) {
    const k = Math.round((d[0] * D.n[0] + d[1] * D.n[1]) / 10) * 10;
    const room = JSON.parse(JSON.stringify(D.before));
    const w = room.walls.find((x) => x.id === D.wallId);
    const ends = [[...w.a], [...w.b]];
    for (const q of ends) moveEnd(room, q, [q[0] + D.n[0] * k, q[1] + D.n[1] * k]);
    D.room = room; D.offset = k;
    this.preview(room);
    this.app.status(`Wall moved ${k > 0 ? '+' : ''}${k} mm`);
  }
  startEnd(key, at) {
    const [x, y] = key.split(',').map(Number);
    this.drag = { kind: 'end', at, end: [x, y], before: JSON.parse(JSON.stringify(this.model.room)), moved: false };
  }
  dragEnd(D, at) {
    let p = [Math.round(at[0] / 10) * 10, Math.round(at[1] / 10) * 10];
    const room = JSON.parse(JSON.stringify(D.before));
    // square to the walls it joins (within 3°) and onto other wall ends (within 8 px)
    for (const w of room.walls) for (const [q, o] of [[w.a, w.b], [w.b, w.a]]) {
      if (Math.hypot(q[0] - D.end[0], q[1] - D.end[1]) > 1) continue;
      if (Math.abs(p[0] - o[0]) * 1 < Math.tan(3 * DEG) * Math.abs(p[1] - o[1])) p[0] = o[0];
      if (Math.abs(p[1] - o[1]) * 1 < Math.tan(3 * DEG) * Math.abs(p[0] - o[0])) p[1] = o[1];
    }
    for (const w of room.walls) for (const q of [w.a, w.b]) {
      if (Math.hypot(q[0] - D.end[0], q[1] - D.end[1]) < 1) continue;
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) * this.k / this.sc < 8) p = [...q];
    }
    moveEnd(room, D.end, p);
    D.room = room;
    this.preview(room);
    const w = room.walls.find((x) => [x.a, x.b].some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1));
    if (w) this.app.status(`Wall ${Math.round(wallFrame(w).L)} mm`);
  }
  /** Draw a room being edited (the model is untouched until release). */
  preview(room) {
    const M = this.model, keep = M.room;
    M.room = room;
    try { this.content.innerHTML = planSVG(M, { sc: this.sc, tag: true }).inner; } finally { M.room = keep; }
    this.decorate();
  }
  commitRoom(D, name) {
    if (!D.room) return;
    const M = this.model, before = D.before, after = D.room;
    const moves = followWalls(this.viewer, M, before, after);
    M.op(name, () => {
      M.updateRoom((r) => { r.walls = after.walls; r.openings = after.openings; });
      for (const m of moves) M.updateInstance(m.id, (i) => { i.pos = m.pos; i.rot = m.rot; });
    });
    if (moves.length) this.app.toast(`${moves.length} unit${moves.length > 1 ? 's' : ''} moved with the wall`);
  }

  double(e) {
    const hit = this.pick(e);
    if (!hit?.wall) return;
    const M = this.model, w = M.wall(hit.wall);
    const f = wallFrame(w), at = this.toModel(e);
    const s = (at[0] - w.a[0]) * f.u[0] + (at[1] - w.a[1]) * f.u[1];
    const W = Math.min(1000, Math.max(300, f.L - 200));
    const id = M.op('Add window', () => {
      const o = { id: `O${Date.now().toString(36)}`, wall: w.id, type: 'window', at: Math.max(0, Math.min(f.L - W, Math.round((s - W / 2) / 10) * 10)), w: W, h: 1050, sill: 1250 };
      M.updateRoom((r) => r.openings.push(o));
      return o.id;
    });
    M.select([id]);
    this.app.toast('Window added — change it to a door or resize it on the right.');
  }

  placeWalker(at) {
    const V = this.viewer, W = V.walk;
    const p = V.root.localToWorld(new THREE.Vector3(at[0], at[1], 1600));
    V.camera.position.copy(p);
    W.look?.();
    V.needsRender = true;
    this.overlay();
  }
}

function inPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** Move every wall end at `from` to `to` (walls joined there follow); openings keep their distance from the end that stayed. */
function moveEnd(room, from, to) {
  for (const w of room.walls) {
    const L0 = wallFrame(w).L;
    let moved = null;
    if (Math.hypot(w.a[0] - from[0], w.a[1] - from[1]) < 1) { w.a = [...to]; moved = 'a'; }
    if (Math.hypot(w.b[0] - from[0], w.b[1] - from[1]) < 1) { w.b = [...to]; moved = moved ? 'ab' : 'b'; }
    if (!moved) continue;
    const L1 = wallFrame(w).L;
    for (const o of room.openings) if (o.wall === w.id) {
      if (moved === 'a') o.at += L1 - L0;
      o.at = Math.max(0, Math.min(Math.max(0, L1 - o.w), Math.round(o.at)));
    }
  }
}

/**
 * Units standing against a wall that moved follow it rigidly: kept at the same distance from the wall end that moved
 * least, and turned with the wall. Returns [{ id, pos, rot }].
 */
export function followWalls(viewer, model, before, after) {
  const out = [], done = new Set();
  for (const w0 of before.walls) {
    const w1 = after.walls.find((x) => x.id === w0.id);
    if (!w1) continue;
    const da = Math.hypot(w1.a[0] - w0.a[0], w1.a[1] - w0.a[1]), db = Math.hypot(w1.b[0] - w0.b[0], w1.b[1] - w0.b[1]);
    const f0 = wallFrame(w0), f1 = wallFrame(w1);
    const turn = Math.atan2(f1.u[1], f1.u[0]) - Math.atan2(f0.u[1], f0.u[0]);
    const useA = da <= db, A0 = useA ? w0.a : w0.b, A1 = useA ? w1.a : w1.b;
    if (Math.max(da, db) < 0.5 || (Math.abs(turn) < 1e-9 && Math.hypot(A1[0] - A0[0], A1[1] - A0[1]) < 0.5)) continue;
    const c = Math.cos(turn), s = Math.sin(turn);
    for (const inst of model.instances.values()) {
      if (done.has(inst.id) || inst.locked) continue;
      const bb = viewer.objects.get(inst.id)?.userData.bbox;
      if (!bb || !againstWall(boxCorners(bb, inst.pos, inst.rot).slice(0, 4), w0, f0)) continue;
      const rx = inst.pos[0] - A0[0], ry = inst.pos[1] - A0[1];
      out.push({ id: inst.id, pos: [Math.round((A1[0] + rx * c - ry * s) * 10) / 10, Math.round((A1[1] + rx * s + ry * c) * 10) / 10, inst.pos[2]], rot: Math.round(((((inst.rot + turn / DEG) % 360) + 360) % 360) * 1000) / 1000 });
      done.add(inst.id);
    }
  }
  return out;
}
/** Two or more bottom corners within 40 mm of the wall's room face, inside its length. */
function againstWall(corners, w, f) {
  let n = 0;
  for (const q of corners) {
    const rx = q[0] - w.a[0], ry = q[1] - w.a[1];
    const along = rx * f.u[0] + ry * f.u[1], off = rx * f.n[0] + ry * f.n[1];
    if (along > -40 && along < f.L + 40 && off < 40 && off > -40) n++;
  }
  return n >= 2;
}
