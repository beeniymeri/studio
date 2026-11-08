// Smart wall runs. Units standing against a wall form a run, one per height band (floor: base and tall units; wall:
// wall and tall units). The run knows its order along the wall and its gaps, and can be edited as one thing.
//   • Dropping a unit that partly overlaps a neighbour slides it to the nearest free spot, in the same undo step,
//     and says what gap is left.
//   • With a unit of a run selected, every gap of that run gets a chip in the 3D view; its popover offers a filler
//     (narrow gaps), catalogue units of that width in the neighbours' series, or, at an empty corner, a blind corner
//     or L-corner unit. One click inserts it.
//   • Inspector ▸ Run: wall, length used, gaps, and settings for every unit of the run in one undo step: plinth
//     height (worktops over the run follow), worktop depth, handle and front material. Definitions shared with units
//     outside the run are split off first, so nothing else changes.
// A unit belongs to a wall's run when it was glued to that wall while placing (inst.glued) or when its back stands
// within 40 mm of the wall.

import { register, REGISTRY } from '../core/registry.js';
import { wallFrame } from '../core/room.js';
import { boxCorners } from '../view/inference.js';
import { HANDLES } from '../data/hardware.js';
import { boardsIn } from '../core/materials.js';
import { stampFamilies } from '../core/families.js';

let CAT = null; // js/core/catalog.js, loaded at start (modules must not import it statically)
let APP = null;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const R1 = (v) => Math.round(v * 10) / 10;
const DEG = Math.PI / 180;
const FILLER_MAX = 60; // narrower gaps get a filler; wider ones a unit
const wallLetter = (room, w) => String.fromCharCode(65 + room.walls.indexOf(w));

// ---------------------------------------------------------------- analysis
/** Every run: [{ wall, band: 'floor'|'wall', items: [{ id, s0, s1, z0, z1, depth }], gaps: [{ a, b, w, at: 'start'|'end'|'mid' }], used, L }]. */
export function runsOf(app) {
  const M = app.model, V = app.viewer, out = [];
  for (const w of M.room.walls || []) {
    const f = wallFrame(w), bands = { floor: [], wall: [] };
    for (const inst of M.instances.values()) {
      const d = M.definitions.get(inst.defId);
      if (!d || inst.hidden || d.staging || !['cabinet', 'panel', 'group'].includes(d.kind)) continue;
      if (inst.glued && inst.glued !== w.id && !nearWall(app, inst, w, f)) continue;
      const bb = V.objects.get(inst.id)?.userData.bbox;
      if (!bb) continue;
      const c = boxCorners(bb, inst.pos, inst.rot).slice(0, 4).map((p) => along(w, f, p));
      const near = c.filter(([, off]) => Math.abs(off) < 40 && off > -40);
      // fillers stand in the plane of the fronts, not against the wall: a panel within a unit's depth counts too
      const filler = d.kind === 'panel' && c.every(([, off]) => off < 40 && off > -700) && Math.max(...c.map((q) => q[1])) - Math.min(...c.map((q) => q[1])) < 60;
      if (inst.glued !== w.id && near.length < 2 && !filler) continue;
      const s0 = Math.min(...c.map((q) => q[0])), s1 = Math.max(...c.map((q) => q[0]));
      if (s1 < -1 || s0 > f.L + 1) continue;
      const z0 = inst.pos[2] + bb.min[2], z1 = inst.pos[2] + bb.max[2];
      const it = { id: inst.id, s0: Math.max(0, s0), s1: Math.min(f.L, s1), z0, z1, depth: Math.max(...c.map((q) => -q[1])) };
      if (z0 < 300) bands.floor.push(it);
      if (z1 > 1500 && z0 < 2200) bands.wall.push(it); // wall units, and tall units in the wall band
    }
    for (const [band, items] of Object.entries(bands)) {
      if (!items.length || (band === 'wall' && items.every((i) => i.z0 < 300))) continue;
      items.sort((a, b) => a.s0 - b.s0);
      const gaps = [];
      let cur = 0, first = true;
      for (const it of items) {
        if (it.s0 - cur > 1) gaps.push({ a: R1(cur), b: R1(it.s0), w: R1(it.s0 - cur), at: first ? 'start' : 'mid' });
        cur = Math.max(cur, it.s1); first = false;
      }
      if (f.L - cur > 1) gaps.push({ a: R1(cur), b: R1(f.L), w: R1(f.L - cur), at: 'end' });
      const used = items.reduce((a, i) => a + (i.s1 - i.s0), 0);
      out.push({ wall: w, band, items, gaps, used, L: f.L });
    }
  }
  return out;
}
function along(w, f, p) { const rx = p[0] - w.a[0], ry = p[1] - w.a[1]; return [rx * f.u[0] + ry * f.u[1], rx * f.n[0] + ry * f.n[1]]; }
function nearWall(app, inst, w, f) {
  const bb = app.viewer.objects.get(inst.id)?.userData.bbox;
  return !!bb && boxCorners(bb, inst.pos, inst.rot).slice(0, 4).filter((p) => Math.abs(along(w, f, p)[1]) < 40).length >= 2;
}
/** The run (floor band first) that holds instance `id`. */
export function runOf(app, id, runs = runsOf(app)) {
  return runs.find((r) => r.band === 'floor' && r.items.some((i) => i.id === id)) || runs.find((r) => r.items.some((i) => i.id === id)) || null;
}

// ---------------------------------------------------------------- 1. slide a dropped unit off a partial overlap
function afterPlace(id) {
  const app = APP;
  if (!app) return;
  const M = app.model, runs = runsOf(app), run = runOf(app, id, runs);
  if (!run) return;
  const me = run.items.find((i) => i.id === id), others = run.items.filter((i) => i.id !== id);
  const w = me.s1 - me.s0;
  const over = others.filter((o) => Math.min(o.s1, me.s1) - Math.max(o.s0, me.s0) > 1);
  if (!over.length || over.some((o) => Math.min(o.s1, me.s1) - Math.max(o.s0, me.s0) >= w - 1)) return; // free, or dropped right on top
  const fits = (s) => s >= -0.5 && s + w <= run.L + 0.5 && !others.some((o) => Math.min(o.s1, s + w) - Math.max(o.s0, s) > 1);
  const cands = others.flatMap((o) => [o.s1, o.s0 - w]).filter(fits).sort((a, b) => Math.abs(a - me.s0) - Math.abs(b - me.s0));
  if (!cands.length) return app.toast('No free spot on this wall for that unit.');
  const s = cands[0], d = s - me.s0, f = wallFrame(run.wall);
  M.op(M.lastOp()?.name || 'Place', () => M.updateInstance(id, (i) => { i.pos = [R1(i.pos[0] + f.u[0] * d), R1(i.pos[1] + f.u[1] * d), i.pos[2]]; }), { amend: M.lastOp() });
  // the gap left on the far side
  const right = d > 0, next = right ? others.filter((o) => o.s0 >= s + w - 1).sort((a, b) => a.s0 - b.s0)[0] : others.filter((o) => o.s1 <= s + 1).sort((a, b) => b.s1 - a.s1)[0];
  const gap = right ? (next ? next.s0 : run.L) - (s + w) : s - (next ? next.s1 : 0);
  app.toast(`Slid ${Math.abs(Math.round(d))} mm to the free spot · ${Math.round(gap)} mm gap ${right ? 'to the right' : 'to the left'}`);
}

// ---------------------------------------------------------------- 2. gap chips and their popover
const chips = { el: null, run: null };
function gapPoint(app, run, g) {
  const f = wallFrame(run.wall), s = (g.a + g.b) / 2, w = run.wall;
  const depth = run.band === 'floor' ? 300 : 170, z = run.band === 'floor' ? 450 : 1800;
  return [w.a[0] + f.u[0] * s - f.n[0] * depth, w.a[1] + f.u[1] * s - f.n[1] * depth, z];
}
function showChips(app) {
  const M = app.model, sel = M.selected();
  chips.el?.remove(); chips.el = null; chips.run = null;
  if (sel.length !== 1 || app.studio?.active) return;
  const run = runOf(app, sel[0].id);
  if (!run) return;
  const gaps = run.gaps.filter((g) => g.at === 'mid' || g.w <= 1300); // open wall ends stay quiet
  if (!gaps.length) return;
  const box = document.createElement('div');
  box.className = 'gap-chips';
  box.innerHTML = gaps.map((g, k) => `<button class="gap-chip ${g.w < FILLER_MAX ? 'narrow' : ''}" data-gap="${k}" title="Fill this gap">+ ${Math.round(g.w)}</button>`).join('');
  app.viewer.container.appendChild(box);
  chips.el = box; chips.run = { ...run, gaps };
  box.onclick = (e) => { const b = e.target.closest('[data-gap]'); if (b) openGap(app, chips.run, chips.run.gaps[Number(b.dataset.gap)], b); };
  placeChips(app);
}
function placeChips(app) {
  if (!chips.el) return;
  const P = app.viewer.proxy.position.constructor;
  chips.el.querySelectorAll('[data-gap]').forEach((b) => {
    const p = app.viewer.project(new P(...gapPoint(app, chips.run, chips.run.gaps[Number(b.dataset.gap)])));
    b.style.display = p ? '' : 'none';
    if (p) b.style.transform = `translate(${p[0]}px, ${p[1]}px) translate(-50%, -50%)`;
  });
}

/** What can fill a gap: [{ label, sub, make: () => [{ def, pos, rot }] }]. */
export function gapOptions(app, run, g) {
  const M = app.model, f = wallFrame(run.wall), opts = [];
  const nb = nearestUnit(app, run, g);
  if (!nb) return opts;
  const ni = M.instances.get(nb.id), nd = M.definitions.get(ni.defId);
  const U = [Math.cos(ni.rot * DEG), Math.sin(ni.rot * DEG)], Vv = [-U[1], U[0]];
  const sOf = (inst) => along(run.wall, f, inst.pos)[0];
  // position of a unit whose local x starts at s along the wall, with its back where the neighbour's back is
  const at = (s, back) => {
    const ds = s - sOf(ni);
    const dy = (nd.kind === 'cabinet' ? nd.spec.d : 0) - back;
    return [R1(ni.pos[0] + U[0] * ds + Vv[0] * dy), R1(ni.pos[1] + U[1] * ds + Vv[1] * dy), ni.pos[2]];
  };
  const bb = app.viewer.objects.get(nb.id)?.userData.bbox;
  const H = bb ? R1(bb.max[2] - bb.min[2]) : 820;
  const W = Math.round(g.w);
  if (W <= 150 && CAT) opts.push({ label: `Filler ${W}`, sub: `${W} × ${H} mm, in the front plane`, make: () => [filler(nd, at, g.a, W, H, bb, ni)] });
  if (W >= 150 && nd.kind === 'cabinet' && CAT) {
    const same = (c) => c.type === nd.spec.type && c.category === nd.category;
    // custom units (js/modules/unit-builder.js) stretch to the gap when it is inside their width range and depths
    const stretch = (c) => Math.abs(c.w - W) > 1 && c.rules && W >= c.rules.minW && W <= c.rules.maxW && (!c.rules.depths?.length || c.rules.depths.includes(Math.round(nd.spec.d)));
    const exact = CAT.CATALOG.filter((c) => c.spec && Math.abs(c.w - W) <= 1 && (c.type === nd.spec.type || c.category === nd.category));
    exact.sort((a, b) => Number(same(b)) - Number(same(a)));
    const custom = CAT.CATALOG.filter((c) => c.spec && stretch(c) && Math.abs(c.h - nd.spec.h) <= 50).slice(0, 2);
    const list = [...exact.slice(0, 3), ...custom];
    for (const c of list) {
      opts.push({ label: c.name, sub: `${c.code}${stretch(c) ? ` · ${W} mm` : ''} · in the style of the run`, make: () => { const def = CAT.fromCatalog(c); if (stretch(c)) def.spec.w = W; styleLike(def.spec, nd.spec); return [{ def, pos: at(g.a, def.spec.d), rot: ni.rot }]; } });
    }
    if (!list.length) {
      // two standard widths that fill it
      const STD = [300, 400, 450, 500, 600, 800, 900, 1000, 1200];
      for (const a of STD) for (const b of STD) if (a >= b && a + b === W && opts.length < 3) {
        const ca = CAT.CATALOG.find((c) => c.w === a && same(c)), cb = CAT.CATALOG.find((c) => c.w === b && same(c));
        if (ca && cb) opts.push({ label: `${ca.name} + ${cb.name}`, sub: `${a} + ${b} mm`, make: () => [ca, cb].map((c, k) => { const def = CAT.fromCatalog(c); styleLike(def.spec, nd.spec); return { def, pos: at(g.a + (k ? a : 0), def.spec.d), rot: ni.rot }; }) });
      }
    }
  }
  // 3. corner: an empty corner between this run and the next wall's run
  if (g.at !== 'mid' && run.band === 'floor' && nd.kind === 'cabinet' && CAT) opts.push(...cornerOptions(app, run, g, nd, ni, at));
  return opts;
}
/** A filler strip of width W in the plane of the neighbour's fronts (cabinet: ft + 2 mm in front of the carcass). */
function filler(nd, at, s, W, H, bb, ni) {
  const front = nd.kind === 'cabinet' ? (nd.spec.ft || 18) + 2 : 0, depth = nd.kind === 'cabinet' ? nd.spec.d : 18;
  const mat = typeof nd.spec?.mat === 'string' ? nd.spec.mat : nd.spec?.mat?.front || 'F-WHITE';
  const p = at(s, depth + front);
  return { def: CAT.panelDef({ code: `FILL-${W}`, name: `Filler ${W}`, spec: { w: W, d: 18, h: H, mat, label: 'Filler' } }), pos: [p[0], p[1], R1(ni.pos[2] + (bb ? bb.min[2] : 0))], rot: ni.rot };
}
function nearestUnit(app, run, g) {
  const items = run.items.filter((i) => app.model.definitions.get(app.model.instances.get(i.id)?.defId)?.kind === 'cabinet');
  return items.sort((x, y) => Math.min(Math.abs(x.s1 - g.a), Math.abs(x.s0 - g.b)) - Math.min(Math.abs(y.s1 - g.a), Math.abs(y.s0 - g.b)))[0] || run.items[0];
}
/** Copy a run's look onto a new unit (materials, handle, handleless, front style, plinth, legs). */
function styleLike(spec, src) {
  for (const k of ['mat', 'handle', 'handleless', 'frontStyle', 'frontParams', 'plinth', 'legStyle', 'kickboard', 'edges', 'gaps']) if (src[k] !== undefined) spec[k] = JSON.parse(JSON.stringify(src[k]));
}
/** Blind corner and L-corner units for an empty corner at the end of a run, with the filler that completes it. */
function cornerOptions(app, run, g, nd, ni, at) {
  const out = [], walls = app.model.room.walls, f = wallFrame(run.wall);
  const end = g.at === 'end' ? run.wall.b : run.wall.a;
  const other = walls.find((x) => x !== run.wall && [x.a, x.b].some((q) => Math.hypot(q[0] - end[0], q[1] - end[1]) < 1));
  if (!other) return out;
  const fo = wallFrame(other), turn = f.u[0] * fo.u[1] - f.u[1] * fo.u[0];
  if (Math.abs(turn) < 0.9) return out; // only square corners
  // the corner unit's blind side is towards the corner
  const blind = g.at === 'end' ? 'right' : 'left';
  for (const w of [1000, 900, 1100, 1200]) {
    if (w > g.w + 0.5) continue;
    const c = CAT.CATALOG.find((x) => x.code === `CB${w}-${blind === 'right' ? 'R' : 'L'}`);
    if (!c) continue;
    const s = g.at === 'end' ? g.b - w : g.a, fill = Math.round(g.w - w);
    out.push({ label: `${c.name}`, sub: fill > 0 ? `+ filler ${fill} mm towards the run` : 'fits exactly', make: () => {
      const def = CAT.fromCatalog(c); styleLike(def.spec, nd.spec);
      const list = [{ def, pos: at(s, def.spec.d), rot: ni.rot }];
      if (fill > 0) list.push(filler(nd, at, g.at === 'end' ? g.a : g.a + w, fill, 820, null, ni));
      return list;
    } });
    break;
  }
  for (const w of [1000, 900]) {
    if (w > g.w + 0.5) continue;
    const c = CAT.CATALOG.find((x) => x.code === `CL${w}-${blind === 'right' ? 'R' : 'L'}`);
    if (!c) continue;
    const s = g.at === 'end' ? g.b - w : g.a;
    out.push({ label: c.name, sub: 'both arms in the corner', make: () => { const def = CAT.fromCatalog(c); styleLike(def.spec, nd.spec); return [{ def, pos: at(s, def.spec.d), rot: ni.rot }]; } });
    break;
  }
  return out;
}
function openGap(app, run, g, anchor) {
  document.querySelector('.gap-pop')?.remove();
  const opts = gapOptions(app, run, g);
  const pop = document.createElement('div');
  pop.className = 'gap-pop';
  pop.innerHTML = `<div class="gp-head"><b>Gap ${Math.round(g.w)} mm</b><button class="icon-btn" data-gp-close title="Close">✕</button></div>
    ${opts.length ? opts.map((o, k) => `<button class="gp-opt" data-gp="${k}"><b>${esc(o.label)}</b><span>${esc(o.sub)}</span></button>`).join('') : '<p class="hint">Nothing in the catalogue fits this gap.</p>'}`;
  app.viewer.container.appendChild(pop);
  const r = anchor.getBoundingClientRect(), c = app.viewer.container.getBoundingClientRect();
  pop.style.left = `${Math.min(c.width - 260, Math.max(8, r.left - c.left - 120))}px`;
  pop.style.top = `${Math.max(8, r.bottom - c.top + 6)}px`;
  pop.onclick = (e) => {
    if (e.target.closest('[data-gp-close]')) return pop.remove();
    const b = e.target.closest('[data-gp]');
    if (!b) return;
    insert(app, opts[Number(b.dataset.gp)]);
    pop.remove();
  };
}
function insert(app, opt) {
  const M = app.model, list = opt.make();
  stampFamilies(list.map((x) => x.def), [...M.definitions.values()]); // new units join the family of their type (item 31)
  const ids = M.op(`Fill gap: ${opt.label}`, () => list.map(({ def, pos, rot }) => {
    const d = app.defFor(def);
    if (!M.definitions.has(d.id)) M.definitions.set(d.id, d);
    return M.addInstance(d.id, pos, rot).id;
  }));
  M.select(ids.slice(0, 1));
  app.toast(`${opt.label} inserted.`);
}

// ---------------------------------------------------------------- 4. the Run inspector section
function runSection(app, inst) {
  const run = inst && runOf(app, inst.id);
  if (!run) return '';
  const M = app.model, cabs = run.items.map((i) => M.instances.get(i.id)).filter((i) => M.definitions.get(i.defId)?.kind === 'cabinet');
  const s0 = M.definitions.get(cabs[0]?.defId)?.spec || {};
  const wts = worktopsOver(app, run);
  const gaps = run.gaps.filter((g) => g.at === 'mid' || g.w <= 1300);
  const opt = (list, v) => list.map(([k, l]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
  return `<p class="hint">Wall ${wallLetter(M.room, run.wall)} · ${run.band === 'floor' ? 'floor units' : 'wall units'} · ${run.items.length} items · ${Math.round(run.used)} of ${Math.round(run.L)} mm used${gaps.length ? ` · gaps ${gaps.map((g) => Math.round(g.w)).join(', ')} mm` : ' · no gaps'}</p>
    <div class="fields">
      ${run.band === 'floor' ? `<label class="f"><span>Plinth height</span><input type="number" data-run="plinth" value="${s0.plinth ?? 100}" min="0" step="10"/></label>` : ''}
      ${wts.length ? `<label class="f"><span>Worktop depth</span><input type="number" data-run="wtd" value="${Math.round(M.definitions.get(wts[0].defId).spec.d)}" min="300" step="10"/></label>` : ''}
      <label class="f span"><span>Handle</span><select data-run="handle">${opt(HANDLES.map((h) => [h.code, h.name]), s0.handle?.code)}</select></label>
      <label class="f span"><span>Front material</span><select data-run="front">${opt(boardsIn('Fronts', 'Carcass').map((b) => [b.code, b.name]), s0.mat?.front)}</select></label>
    </div><p class="hint">Applies to all ${cabs.length} units of the run in one step.</p>
    <div class="btn-row"><button class="btn sm" data-act="mirror-run" title="Mirror everything along this wall about the middle of the run">Mirror run</button></div>`;
}
function worktopsOver(app, run) {
  if (run.band !== 'floor') return [];
  const M = app.model, f = wallFrame(run.wall), out = [];
  for (const inst of M.instances.values()) {
    const d = M.definitions.get(inst.defId);
    if (d?.kind !== 'worktop') continue;
    const bb = app.viewer.objects.get(inst.id)?.userData.bbox;
    if (!bb) continue;
    const c = boxCorners(bb, inst.pos, inst.rot).slice(0, 4).map((p) => along(run.wall, f, p));
    if (c.filter(([, off]) => Math.abs(off) < 40).length >= 2 && Math.max(...c.map((q) => q[0])) > Math.min(...run.items.map((i) => i.s0)) && Math.min(...c.map((q) => q[0])) < Math.max(...run.items.map((i) => i.s1))) out.push(inst);
  }
  return out;
}
/** Change every cabinet of the run (split shared definitions off first), in one step. */
export function editRun(app, id, key, value) {
  const M = app.model, run = runOf(app, id);
  if (!run) return;
  const insts = run.items.map((i) => M.instances.get(i.id)).filter(Boolean);
  const cabs = insts.filter((i) => M.definitions.get(i.defId)?.kind === 'cabinet');
  const label = { plinth: 'Run: plinth', wtd: 'Run: worktop depth', handle: 'Run: handle', front: 'Run: front material' }[key];
  M.op(label, () => {
    // definitions used outside the run get a copy for the run's units
    const inRun = new Set(cabs.map((i) => i.id));
    for (const defId of new Set(cabs.map((i) => i.defId))) {
      const outside = M.usageOf(defId) - cabs.filter((i) => i.defId === defId).length;
      if (outside <= 0) continue;
      const src = M.definitions.get(defId), copy = M.addDefinition({ ...JSON.parse(JSON.stringify(src)), id: undefined, name: M.uniqueName(src.name) });
      for (const i of cabs) if (i.defId === defId && inRun.has(i.id)) M.updateInstance(i.id, (x) => { x.defId = copy.id; });
    }
    const defs = new Set(cabs.map((i) => M.instances.get(i.id).defId));
    if (key === 'plinth') {
      const v = Math.max(0, Number(value) || 0), d0 = M.definitions.get([...defs][0]).spec.plinth ?? 100;
      for (const id2 of defs) M.updateDefinition(id2, (d) => { d.spec.plinth = v; });
      for (const wt of worktopsOver(app, run)) M.updateInstance(wt.id, (i) => { i.pos = [i.pos[0], i.pos[1], R1(i.pos[2] + v - d0)]; }); // worktops follow the new height
    }
    if (key === 'handle') for (const id2 of defs) M.updateDefinition(id2, (d) => { d.spec.handle = { ...(d.spec.handle || {}), code: value }; });
    if (key === 'front') for (const id2 of defs) M.updateDefinition(id2, (d) => { d.spec.mat = { ...d.spec.mat, front: value }; });
    if (key === 'wtd') for (const wt of worktopsOver(app, run)) M.updateDefinition(wt.defId, (d) => { d.spec.d = Math.max(300, Number(value) || d.spec.d); d.spec.dFixed = true; }); // kept when the worktop is fitted again
  });
  app.toast(`${label.replace('Run: ', '')} set for ${cabs.length} units.`);
}

// ---------------------------------------------------------------- wiring
REGISTRY.afterPlace.push(afterPlace);
register.inspector({ id: 'run', title: 'Run', kinds: ['cabinet'], applies: () => !!APP && !!runOf(APP, APP.model.selected()[0]?.id), html: (spec, h) => runSection(APP, h.inst || APP.model.selected()[0]) });
(REGISTRY.onStart ||= []).push((app) => {
  APP = app;
  import('../core/catalog.js').then((m) => { CAT = m; }).catch(() => {});
  app.runsOf = () => runsOf(app);
  app.model.on((type) => { if (type === 'selection' || type === 'op' || type === 'reset') setTimeout(() => showChips(app), 0); });
  app.viewer.on((type) => { if (type === 'draw') placeChips(app); });
  document.querySelector('#inspector')?.addEventListener('change', (e) => {
    const k = e.target.dataset?.run;
    if (!k) return;
    const sel = app.model.selected()[0];
    if (sel) editRun(app, sel.id, k, e.target.value);
  });
  const css = document.createElement('style');
  css.textContent = `
    .gap-chips { position: absolute; inset: 0; pointer-events: none; z-index: 4; }
    .gap-chip { position: absolute; left: 0; top: 0; pointer-events: auto; border: 0; border-radius: 999px; padding: 3px 9px; font: 600 11px var(--mono); color: #fff; background: #0c9163; box-shadow: 0 2px 8px rgba(0,0,0,.35); cursor: pointer; }
    .gap-chip.narrow { background: #b7791f; }
    .gap-chip:hover { filter: brightness(1.15); }
    .gap-pop { position: absolute; z-index: 6; width: 250px; padding: 8px; border-radius: var(--radius); background: var(--panel); border: 1px solid var(--line-2); box-shadow: var(--shadow-lg); color: var(--text); }
    .gap-pop .gp-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
    .gap-pop .gp-opt { display: flex; flex-direction: column; align-items: flex-start; width: 100%; text-align: left; gap: 1px; padding: 6px 8px; margin: 2px 0; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--panel-2); color: var(--text); cursor: pointer; }
    .gap-pop .gp-opt:hover { border-color: var(--accent); }
    .gap-pop .gp-opt span { font-size: 11px; color: var(--muted); }`;
  document.head.appendChild(css);
});

register.sq({
  Run: 'Rreshti', 'Plinth height': 'Lartësia e bazamentit', 'Worktop depth': 'Thellësia e pllakës së punës', 'Front material': 'Materiali i fronteve',
  'Fill this gap': 'Mbush këtë hapësirë', 'Nothing in the catalogue fits this gap.': 'Asgjë në katalog nuk e mbush këtë hapësirë.', 'No free spot on this wall for that unit.': 'Nuk ka vend të lirë në këtë mur për këtë element.',
  'both arms in the corner': 'të dy krahët në kënd', 'fits exactly': 'përshtatet saktë', 'in the front plane': 'në rrafshin e fronteve', 'in the style of the run': 'në stilin e rreshtit',
});
