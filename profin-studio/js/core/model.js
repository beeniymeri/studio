// Document model, SketchUp style:
//   definitions — the recipe, stored once (cabinet spec, accessory, worktop, panel, group of children)
//   instances   — placements of a definition with their own position/rotation
//   room        — walls, windows, doors, floor; scenes — saved camera views
// Every change runs inside model.op(name, fn), which snapshots for undo/redo.

import { defaultRoom } from './room.js';
import { REGISTRY } from './registry.js';

export const TAGS = ['Cabinets', 'Fronts', 'Hardware', 'Worktop', 'Appliances', 'Accessories', 'Lights', 'Room'];

let seq = 1;
export const uid = (p) => `${p}${(Date.now() % 1e8).toString(36)}${(seq++).toString(36)}`;
export const clone = (o) => JSON.parse(JSON.stringify(o));

export class Model {
  constructor() {
    this.definitions = new Map();
    this.instances = new Map();
    this.tags = Object.fromEntries(TAGS.map((t) => [t, true]));
    this.room = defaultRoom();
    this.scenes = [];
    this.materials = []; // user-imported textures, saved with the project
    this.annotations = []; // dimensions, labels, texts and section planes (js/modules/annotations.js, sections.js)
    this.assets = new Map(); // id → large data (imported meshes, plan drawings/images): saved with the project, never in undo snapshots (js/modules/model-import.js)
    this.selection = new Set();
    this.undoStack = [];
    this.redoStack = [];
    this.listeners = new Set();
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(type, data = {}) {
    const ch = this._changes; // inside an op: what changed, for the constraints (js/core/constraints.js)
    if (ch) {
      if (type === 'definition') ch.defs.add(data.id);
      else if (type === 'instance') ch.insts.add(data.id);
      else if (type === 'room') ch.room = true;
      else if (type === 'reset') ch.all = true;
    }
    for (const fn of this.listeners) fn(type, data);
  }
  /**
   * Run the constraints (REGISTRY.constraints: (model, changes) => note | note[] | void) on what this op changed, until
   * nothing more changes (at most 3 passes). They correct inside the same op, so a correction is part of the same undo
   * step. Notes (why something was corrected) come with the 'op' event.
   */
  applyConstraints() {
    const notes = [];
    for (let pass = 0; pass < 3; pass++) {
      const ch = this._changes;
      if (!ch.all && !ch.room && !ch.defs.size && !ch.insts.size) break;
      this._changes = { defs: new Set(), insts: new Set(), room: false, all: false };
      for (const c of REGISTRY.constraints || []) {
        try { const n = c(this, ch); if (n) notes.push(...[].concat(n)); } catch (e) { console.error('Constraint failed:', e); }
      }
    }
    return [...new Set(notes)];
  }

  // ---------- undo ----------
  snapshot() {
    return JSON.stringify({ d: [...this.definitions.values()], i: [...this.instances.values()], t: this.tags, r: this.room, s: this.scenes, m: this.materials, a: this.annotations });
  }
  restore(snap, cause = 'restore') {
    const s = JSON.parse(snap);
    this.definitions = new Map(s.d.map((d) => [d.id, d]));
    this.instances = new Map(s.i.map((i) => [i.id, i]));
    this.tags = s.t; this.room = s.r; this.scenes = s.s || []; this.materials = s.m || [];
    this.annotations = s.a || [];
    for (const id of [...this.selection]) if (!this.exists(id)) this.selection.delete(id);
    this.emit('reset', { cause });
  }
  /**
   * Run `fn` as one undo step. `opts.amend`: an undo entry (from lastOp()) that this change refines — when it is still
   * the newest step, the change joins it instead of adding a second step (typing an exact value after a drag).
   * `opts.remote`: a change made by someone else in a live session (js/modules/collab.js) — it adds no undo step, keeps
   * the redo stack, and the 'op' event says remote: true so it is not sent back out.
   */
  op(name, fn, opts = {}) {
    const before = this.snapshot();
    const amend = opts.amend && this.undoStack[this.undoStack.length - 1] === opts.amend ? opts.amend : null;
    let result, notes = [];
    const outer = !this._changes;
    if (outer) this._changes = { defs: new Set(), insts: new Set(), room: false, all: false };
    try {
      result = fn();
      if (outer && !opts.noConstraints) notes = this.applyConstraints();
    } catch (e) { if (outer) this._changes = null; this.restore(before); throw e; }
    if (outer) this._changes = null;
    if (opts.remote) { /* someone else's change: not on this user's undo stack */ } else if (amend) amend.name = name;
    else {
      this.undoStack.push({ name, snap: before });
      if (this.undoStack.length > 150) this.undoStack.shift();
    }
    if (!opts.remote) this.redoStack = [];
    this.emit('op', { name, notes, remote: !!opts.remote });
    return result;
  }
  /** The newest undo entry (or null): pass it as `amend` to op() to refine that step. */
  lastOp() { return this.undoStack[this.undoStack.length - 1] || null; }
  undo() { return this.step(this.undoStack, this.redoStack); }
  redo() { return this.step(this.redoStack, this.undoStack); }
  step(from, to) {
    const e = from.pop();
    if (!e) return null;
    to.push({ name: e.name, snap: this.snapshot() });
    this.restore(e.snap, from === this.undoStack ? 'undo' : 'redo');
    return e.name;
  }

  // ---------- definitions ----------
  addDefinition(def) {
    const d = { ...def, id: def.id || uid('D') };
    this.definitions.set(d.id, d);
    this.emit('definition', { id: d.id });
    return d;
  }
  updateDefinition(id, mutate) {
    const d = this.definitions.get(id);
    if (!d) return;
    mutate(d);
    this.emit('definition', { id });
    // groups containing this definition need to refresh too
    for (const g of this.definitions.values()) if (g.kind === 'group' && g.spec.children.some((c) => c.defId === id)) this.emit('definition', { id: g.id });
  }
  instancesOf(defId) { return [...this.instances.values()].filter((i) => i.defId === defId); }
  /** Count of placements including those nested inside groups. */
  usageOf(defId) {
    let n = this.instancesOf(defId).length;
    for (const g of this.definitions.values()) if (g.kind === 'group') {
      const inside = g.spec.children.filter((c) => c.defId === defId).length;
      if (inside) n += inside * this.usageOf(g.id);
    }
    return n;
  }
  uniqueName(base) {
    const names = new Set([...this.definitions.values()].map((d) => d.name));
    if (!names.has(base)) return base;
    let k = 1;
    while (names.has(`${base}#${k}`)) k++;
    return `${base}#${k}`;
  }
  makeUnique(instId) {
    const inst = this.instances.get(instId);
    const def = this.definitions.get(inst?.defId);
    if (!def || this.usageOf(def.id) < 2) return def;
    const copy = this.addDefinition({ ...clone(def), id: undefined, name: this.uniqueName(def.name) });
    inst.defId = copy.id;
    this.emit('instance', { id: instId });
    return copy;
  }
  purgeUnused() {
    const used = new Set([...this.instances.values()].map((i) => i.defId));
    let grew = true;
    while (grew) {
      grew = false;
      for (const d of this.definitions.values()) if (d.kind === 'group' && used.has(d.id)) for (const c of d.spec.children) if (!used.has(c.defId)) { used.add(c.defId); grew = true; }
    }
    let n = 0;
    for (const id of [...this.definitions.keys()]) if (!used.has(id)) { this.definitions.delete(id); n++; }
    if (n) this.emit('reset');
    return n;
  }

  // ---------- instances ----------
  addInstance(defId, pos = [0, 0, 0], rot = 0, extra = {}) {
    const inst = { id: uid('I'), defId, name: '', pos: [...pos], rot, hidden: false, locked: false, open: false, ...extra };
    this.instances.set(inst.id, inst);
    this.emit('instance', { id: inst.id, added: true });
    return inst;
  }
  updateInstance(id, mutate) {
    const i = this.instances.get(id);
    if (!i) return;
    mutate(i);
    this.emit('instance', { id });
  }
  removeInstance(id) {
    this.instances.delete(id);
    this.selection.delete(id);
    this.emit('instance', { id, removed: true });
  }

  /** Make Group: wrap instances into a new group definition (SketchUp: Make Component). */
  makeGroup(ids, name = 'Group') {
    const items = ids.map((id) => this.instances.get(id)).filter(Boolean);
    if (items.length < 2) return null;
    const ox = Math.min(...items.map((i) => i.pos[0])), oy = Math.min(...items.map((i) => i.pos[1])), oz = Math.min(...items.map((i) => i.pos[2]));
    const def = this.addDefinition({ kind: 'group', code: 'GROUP', name: this.uniqueName(name), label: name, spec: { children: items.map((i) => ({ defId: i.defId, pos: [i.pos[0] - ox, i.pos[1] - oy, i.pos[2] - oz], rot: i.rot })) } });
    for (const i of items) this.removeInstance(i.id);
    return this.addInstance(def.id, [ox, oy, oz], 0);
  }
  explode(id) {
    const g = this.instances.get(id);
    const def = this.definitions.get(g?.defId);
    if (!def || def.kind !== 'group') return [];
    const c = Math.cos((g.rot * Math.PI) / 180), s = Math.sin((g.rot * Math.PI) / 180);
    const out = def.spec.children.map((ch) => this.addInstance(ch.defId, [g.pos[0] + ch.pos[0] * c - ch.pos[1] * s, g.pos[1] + ch.pos[0] * s + ch.pos[1] * c, g.pos[2] + ch.pos[2]], (((ch.rot + g.rot) % 360) + 360) % 360).id);
    this.removeInstance(id);
    return out;
  }

  // ---------- room ----------
  wall(id) { return this.room.walls.find((w) => w.id === id); }
  opening(id) { return this.room.openings.find((o) => o.id === id); }
  updateRoom(mutate) { mutate(this.room); this.emit('room'); }
  removeWall(id) {
    this.room.walls = this.room.walls.filter((w) => w.id !== id);
    this.room.openings = this.room.openings.filter((o) => o.wall !== id);
    this.selection.delete(id);
    this.emit('room');
  }
  removeOpening(id) {
    this.room.openings = this.room.openings.filter((o) => o.id !== id);
    this.selection.delete(id);
    this.emit('room');
  }

  // ---------- selection ----------
  exists(id) { return this.instances.has(id) || !!this.wall(id) || !!this.opening(id); }
  select(ids, mode = 'replace') {
    if (mode === 'replace') this.selection.clear();
    for (const id of ids) {
      if (mode === 'toggle' && this.selection.has(id)) this.selection.delete(id);
      else this.selection.add(id);
    }
    this.emit('selection');
  }
  clearSelection() { if (this.selection.size) { this.selection.clear(); this.emit('selection'); } }
  selected() { return [...this.selection].map((id) => this.instances.get(id)).filter(Boolean); }
  selectedRoomItem() {
    for (const id of this.selection) { const w = this.wall(id); if (w) return { kind: 'wall', item: w }; const o = this.opening(id); if (o) return { kind: 'opening', item: o }; }
    return null;
  }

  // ---------- persistence ----------
  toJSON(opts = {}) {
    return { app: 'PROFIN Studio', version: 2, definitions: [...this.definitions.values()], instances: [...this.instances.values()], tags: this.tags, room: this.room, scenes: this.scenes, materials: this.materials, annotations: this.annotations, ...(opts.assets === false ? {} : this.assetsJSON()) };
  }
  /** Assets the definitions (def.spec.asset) and materials (material.asset) use, as { assets: { id: asset } }; nothing when there are none. */
  assetsJSON() {
    const out = {};
    for (const d of this.definitions.values()) { const id = d.spec?.asset; if (id && this.assets.has(id)) out[id] = this.assets.get(id); }
    for (const m of this.materials || []) for (const id of [m.asset, m.maps?.normal, m.maps?.rough]) if (id && this.assets.has(id)) out[id] = this.assets.get(id); // swatch pictures and their maps (js/modules/swatch.js)
    for (const w of this.room?.survey?.walls || []) if (w.photo && this.assets.has(w.photo)) out[w.photo] = this.assets.get(w.photo); // site survey photos (js/modules/survey.js)
    return Object.keys(out).length ? { assets: out } : {};
  }
  load(json) {
    this.definitions = new Map(json.definitions.map((d) => [d.id, d]));
    this.instances = new Map(json.instances.map((i) => [i.id, i]));
    this.tags = { ...Object.fromEntries(TAGS.map((t) => [t, true])), ...(json.tags || {}) };
    this.room = { ...defaultRoom(), ...(json.room?.walls ? json.room : {}) };
    this.scenes = json.scenes || [];
    this.materials = json.materials || [];
    this.annotations = json.annotations || [];
    this.assets = new Map(Object.entries(json.assets || {}));
    this.selection.clear();
    this.undoStack = []; this.redoStack = [];
    this.emit('reset', { cause: 'load' });
  }
  clear() {
    this.definitions.clear(); this.instances.clear(); this.selection.clear();
    this.room = defaultRoom(); this.scenes = []; this.materials = [];
    this.annotations = [];
    this.emit('reset');
  }
}
