// Constraint-aware units: rules the model keeps after every change, inside the same undo step (model.op runs
// REGISTRY.constraints on what the op changed; see js/core/model.js).
//   1. Worktops follow their units: a worktop made over units (wizard, W) remembers them in spec.over; when any of
//      them moves or changes (width, depth, plinth, height) the worktop is fitted again — length, position and
//      height; a depth set by hand is kept, with the back staying against the wall.
//   2. Wall-unit band: room.wallBand = { bottom, top } (the wizard sets it). A wall unit moved or resized outside the
//      band is put back inside, and the status bar says why. A unit can leave the band (Inspector ▸ Rules), and
//      dragging the band line in an elevation moves the band itself (js/view/plan.js).
//   3. Tall units line up with the wall units' top line on the same wall: not corrected — the inspector shows a
//      warning with a one-click fix.
// Switches: room.rules = { worktops, band, tallLine } (all on unless false), Scene inspector ▸ Rules.

import { REGISTRY, register } from './registry.js';
import { buildDef } from './catalog.js';
import { worktopFor } from './wizard.js';
import { wallFrame } from './room.js';

const DEG = Math.PI / 180;
const R1 = (v) => Math.round(v * 10) / 10;
export const rulesOf = (room) => ({ worktops: true, band: true, tallLine: true, ...(room.rules || {}) });
/** Carcass bottom and top above the instance origin (the LED and shadow strips below a wall unit do not count). */
const heightOf = (model, def) => {
  if (def.kind === 'cabinet') { const z0 = def.spec.plinth || 0; return { z0, z1: z0 + def.spec.h }; }
  const b = buildDef(def, (id) => model.definitions.get(id)).bbox;
  return { z0: b.min[2], z1: b.max[2] };
};
export const isWallUnit = (def) => def?.kind === 'cabinet' && (def.spec.type === 'wall' || def.spec.mountZ != null);
export const isTallUnit = (def) => def?.kind === 'cabinet' && !isWallUnit(def) && (['tall', 'wardrobe', 'wardrobeX'].includes(def.spec.type) || def.spec.h >= 1400);

/** Instances touched by a change set: changed instances, or instances of changed definitions. */
function touched(model, ch) {
  const out = new Set(ch.insts);
  if (ch.defs.size) for (const i of model.instances.values()) if (ch.defs.has(i.defId)) out.add(i.id);
  return out;
}

// ---------------------------------------------------------------- 1. worktops follow their units
export function fitWorktop(model, wtInst) {
  const wd = model.definitions.get(wtInst.defId), s = wd.spec;
  const units = (s.over || []).map((id) => model.instances.get(id)).filter((i) => model.definitions.get(i?.defId)?.kind === 'cabinet');
  if (!units.length || new Set(units.map((i) => Math.round(i.rot))).size > 1) return null;
  const f = worktopFor(units.map((i) => ({ pos: i.pos, rot: i.rot, spec: model.definitions.get(i.defId).spec })), { mat: s.mat, over: s.overhang ?? 20, back: s.backGap ?? 0 });
  // a depth set by hand stays, with the worktop's back where the computed one is; extra length past the units at
  // either end (spec.extend, set when the worktop was made) stays too
  const [eL, eR] = s.extend || [0, 0];
  const d = s.dFixed ? s.d : f.spec.d, shift = f.spec.d - d, r = f.rot * DEG, U = [Math.cos(r), Math.sin(r)];
  const pos = [R1(f.pos[0] - Math.sin(r) * shift - U[0] * eL), R1(f.pos[1] + Math.cos(r) * shift - U[1] * eL), f.pos[2]];
  return { w: Math.round(f.spec.w + eL + eR), d, pos, rot: f.rot };
}
/** Remember how a new worktop differs from a plain fit over its units (extra length at the ends, a set depth). */
export function calibrateWorktop(model, wtInst) {
  const wd = model.definitions.get(wtInst.defId);
  if (!wd?.spec.over?.length) return;
  const keep = { extend: wd.spec.extend, dFixed: wd.spec.dFixed };
  wd.spec.extend = [0, 0]; wd.spec.dFixed = false;
  const f = fitWorktop(model, wtInst);
  if (!f) { Object.assign(wd.spec, keep); return; }
  const r = wtInst.rot * DEG, U = [Math.cos(r), Math.sin(r)];
  const l = Math.round((f.pos[0] - wtInst.pos[0]) * U[0] + (f.pos[1] - wtInst.pos[1]) * U[1]);
  wd.spec.extend = [l, Math.round(wd.spec.w - f.w - l)];
  wd.spec.dFixed = Math.abs(wd.spec.d - f.d) > 1;
}
function worktopsFollow(model, ch) {
  if (!rulesOf(model.room).worktops) return;
  const hit = ch.all ? null : touched(model, ch);
  for (const inst of model.instances.values()) {
    const d = model.definitions.get(inst.defId);
    if (d?.kind !== 'worktop' || !d.spec.over?.length) continue;
    if (hit && !d.spec.over.some((id) => hit.has(id))) continue;
    const f = fitWorktop(model, inst);
    if (!f) continue;
    const same = Math.abs(f.w - d.spec.w) < 0.5 && Math.abs(f.d - d.spec.d) < 0.5 && f.pos.every((v, k) => Math.abs(v - inst.pos[k]) < 0.05) && Math.abs(f.rot - inst.rot) < 0.01;
    if (same) continue;
    if (Math.abs(f.w - d.spec.w) >= 0.5 || Math.abs(f.d - d.spec.d) >= 0.5) model.updateDefinition(d.id, (x) => { x.spec.w = f.w; x.spec.d = f.d; });
    model.updateInstance(inst.id, (i) => { i.pos = f.pos; i.rot = f.rot; });
  }
}

// ---------------------------------------------------------------- 2. the wall-unit band
function wallBand(model, ch) {
  const B = model.room.wallBand;
  if (!B || !rulesOf(model.room).band) return;
  const hit = ch.all ? null : touched(model, ch);
  const notes = [];
  for (const inst of model.instances.values()) {
    if (hit && !hit.has(inst.id)) continue;
    const d = model.definitions.get(inst.defId);
    if (!isWallUnit(d) || inst.freeBand) continue;
    const { z0, z1 } = heightOf(model, d), H = z1 - z0;
    let z = inst.pos[2];
    const bottom = z + z0, top = z + z1;
    if (bottom < B.bottom - 0.5 || H > B.top - B.bottom + 0.5) { z = B.bottom - z0; notes.push(`Wall unit kept in the band: bottom at ${Math.round(B.bottom)} mm`); }
    else if (top > B.top + 0.5) { z = B.top - z1; notes.push(`Wall unit kept in the band: top at ${Math.round(B.top)} mm`); }
    if (Math.abs(z - inst.pos[2]) > 0.05) model.updateInstance(inst.id, (i) => { i.pos = [i.pos[0], i.pos[1], R1(z)]; });
  }
  if (notes.length) return [...new Set(notes)].map((n) => `${n} (Scene ▸ Rules)`);
}

// ---------------------------------------------------------------- 3. tall units and the wall-unit top line
/** For a tall unit: { top, line, diff } against the top of the wall units on the same wall, or null. */
export function tallLine(model, inst) {
  const d = model.definitions.get(inst?.defId);
  if (!isTallUnit(d) || !rulesOf(model.room).tallLine) return null;
  const w = wallOf(model, inst);
  if (!w) return null;
  const tops = [];
  for (const o of model.instances.values()) {
    const od = model.definitions.get(o.defId);
    if (!isWallUnit(od) || wallOf(model, o) !== w) continue;
    tops.push(o.pos[2] + heightOf(model, od).z1);
  }
  if (!tops.length) return null;
  const line = Math.max(...tops), top = inst.pos[2] + heightOf(model, d).z1;
  return Math.abs(top - line) > 2 ? { top: Math.round(top), line: Math.round(line), diff: Math.round(top - line) } : null;
}
/** The wall a unit stands with its back against (within 60 mm), or null. */
function wallOf(model, inst) {
  const d = model.definitions.get(inst.defId);
  const r = inst.rot * DEG, back = [inst.pos[0] - Math.sin(r) * (d.spec.d || 0), inst.pos[1] + Math.cos(r) * (d.spec.d || 0)];
  for (const w of model.room.walls || []) {
    const f = wallFrame(w), rx = back[0] - w.a[0], ry = back[1] - w.a[1];
    const along = rx * f.u[0] + ry * f.u[1], off = rx * f.n[0] + ry * f.n[1];
    if (Math.abs(off) < 60 && along > -10 && along < f.L + 10) return w;
  }
  return null;
}

REGISTRY.constraints.push(worktopsFollow, wallBand);

// ---------------------------------------------------------------- inspector: Rules (scene) and per unit
register.inspector({
  id: 'rules', title: 'Rules', kinds: ['scene'], applies: () => true,
  html: (spec, h) => {
    const room = h.model.room, R = rulesOf(room), B = room.wallBand;
    return `<div class="fields">
      <label class="check span"><input type="checkbox" data-rule="worktops" ${R.worktops ? 'checked' : ''}/> Worktops follow their units</label>
      <label class="check span"><input type="checkbox" data-rule="band" ${R.band && B ? 'checked' : ''}/> Keep wall units in a band</label>
      <label class="f"><span>Band bottom</span><input type="number" data-band="bottom" value="${B?.bottom ?? 1450}" step="10"/></label>
      <label class="f"><span>Band top</span><input type="number" data-band="top" value="${B?.top ?? 2170}" step="10"/></label>
      <label class="check span"><input type="checkbox" data-rule="tallLine" ${R.tallLine ? 'checked' : ''}/> Warn when tall units miss the wall units' top line</label>
    </div><p class="hint">Corrections are part of the same undo step; the status bar says what was kept and why.</p>`;
  },
});
register.inspector({
  id: 'unit-rules', title: 'Rules', kinds: ['cabinet'],
  applies: (spec, def) => !!def && (isWallUnit(def) || isTallUnit(def)),
  html: (spec, h) => {
    const M = h.model, inst = h.inst || M?.selected()[0], def = h.def;
    if (!M || !inst) return '';
    if (isWallUnit(def)) return `<label class="check"><input type="checkbox" data-unit-rule="freeBand" ${inst.freeBand ? 'checked' : ''}/> Free of the wall-unit band${M.room.wallBand ? ` (${M.room.wallBand.bottom}–${M.room.wallBand.top} mm)` : ''}</label>`;
    const t = tallLine(M, inst);
    return t ? `<div class="note-bar"><b>⚠ Top line</b> ${t.top} mm, the wall units' is ${t.line} mm (${t.diff > 0 ? '+' : ''}${t.diff}). <button class="btn" data-unit-rule="matchLine">Match the wall units</button></div>` : '<p class="hint">✓ Lines up with the wall units on this wall.</p>';
  },
});

/** Wire the Rules controls (called from main.js once the app runs). */
export function installRules(app) {
  const M = app.model, root = document.querySelector('#inspector');
  root?.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.rule) {
      const on = t.checked;
      M.op(on ? 'Rule on' : 'Rule off', () => M.updateRoom((r) => {
        r.rules = { ...rulesOf(r), [t.dataset.rule]: on };
        if (t.dataset.rule === 'band' && on && !r.wallBand) r.wallBand = { bottom: 1450, top: 2170 };
      }));
    } else if (t.dataset.band) {
      const v = Number(t.value);
      if (!Number.isFinite(v)) return;
      M.op('Wall-unit band', () => M.updateRoom((r) => { r.wallBand = { bottom: 1450, top: 2170, ...(r.wallBand || {}), [t.dataset.band]: v }; r.rules = { ...rulesOf(r), band: true }; }));
    } else if (t.dataset.unitRule === 'freeBand') {
      const inst = M.selected()[0];
      if (inst) M.op(t.checked ? 'Free of the band' : 'Back in the band', () => M.updateInstance(inst.id, (i) => { i.freeBand = t.checked; }));
    }
  });
  root?.addEventListener('click', (e) => {
    if (!e.target.closest('[data-unit-rule="matchLine"]')) return;
    const inst = M.selected()[0], t = tallLine(M, inst);
    if (!t) return;
    const d = M.definitions.get(inst.defId);
    M.op('Match the top line', () => {
      const def = M.usageOf(d.id) > 1 ? M.makeUnique(inst.id) : d;
      M.updateDefinition(def.id, (x) => { x.spec.h = Math.round(x.spec.h - t.diff); });
    });
  });
  M.on((type, data) => { if (type === 'op' && data?.notes?.length) setTimeout(() => app.status(data.notes.join(' · ')), 0); }); // after the selection status
}

register.sq({
  Rules: 'Rregullat', 'Worktops follow their units': 'Pllakat e punës ndjekin elementet e tyre', 'Keep wall units in a band': 'Mbaji elementet e murit në një brez',
  'Band bottom': 'Fundi i brezit', 'Band top': 'Maja e brezit', "Warn when tall units miss the wall units' top line": 'Paralajmëro kur elementet e larta nuk përputhen me vijën e sipërme të elementeve të murit',
  'Corrections are part of the same undo step; the status bar says what was kept and why.': 'Korrigjimet janë pjesë e të njëjtit hap zhbërjeje; shiriti i gjendjes tregon çfarë u ruajt dhe pse.',
  'Match the wall units': 'Përputhe me elementet e murit', '✓ Lines up with the wall units on this wall.': '✓ Përputhet me elementet e murit në këtë mur.',
});
