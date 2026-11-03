// Structure editor: smart resize of groups ("stretch zones").
//
// Resizing a group does not scale it. Per axis, the thickness of every board (and legs/plinth at
// the bottom) is a fixed interval; only the space between those intervals stretches. Each child is
// then mapped into the new box:
//   • boards keep their thickness axis and stretch along the others (shelves still meet the sides),
//   • cabinets and worktops are parametric: their spec sizes change and they rebuild,
//   • nested groups are resized the same way (recursively),
//   • hardware/accessories keep their size and their distance to the nearest edge.
// Shared definitions are made unique first. One undo step per resize.

import { REGISTRY, register } from '../core/registry.js';
const LS = () => (typeof window !== 'undefined' ? window.localStorage : null); // browser only (no Node warning)

const r1 = (v) => Math.round(v * 10) / 10;
let CAT = null; // core/catalog.js, loaded lazily (static import would be a cycle)
const catalog = async () => (CAT ||= await import('../core/catalog.js'));
if (typeof window !== 'undefined') setTimeout(() => { catalog().catch(() => {}); }, 0);

export const RESIZE_DEFAULTS = { anchor: 'min', panelT: 18, forceT: false, preserveHardware: true };

// ---------------------------------------------------------------- part roles (manual → kind → name rules)
export const ROLES = { auto: 'Automatic', free: 'Free (stretches on every axis)', side: 'Side', top: 'Top', bottom: 'Bottom', shelf: 'Shelf', back: 'Back panel', door: 'Door / front', drawer: 'Drawer front', panel: 'Board', plinth: 'Plinth', leg: 'Leg', hardware: 'Hardware (keeps its size)', appliance: 'Appliance (keeps its size)' };
const BOARD_ROLES = new Set(['side', 'top', 'bottom', 'shelf', 'back', 'door', 'drawer', 'panel', 'plinth']);
/** Name rules, first match wins: [regular expression (case-insensitive), role]. English, German and Albanian words. */
export const DEFAULT_RULES = [
  ['këmb|\\bleg|\\bfu(ss|ß)', 'leg'], ['mentesh|dorez|hinge|handle|scharnier|griff|blum|hettich', 'hardware'], ['furr|frigor|oven|fridge|backofen|kühl', 'appliance'],
  ['sokl|plinth|kick|sockel', 'plinth'], ['der[eë]|front|door|tür', 'door'], ['sirtar|drawer|schublade', 'drawer'], ['tavan|\\btop\\b|deckel|oberboden', 'top'],
  ['fund|bottom|unterboden', 'bottom'], ['raft|shelf|fachboden', 'shelf'], ['shpin|hdf|\\bback|rückwand', 'back'], ['an[eë]?sor|\\bside|faqe|seite', 'side'], ['panel|pllak|mdf|iver|travers|rail|board|platte', 'panel'],
];
const LSr = () => (typeof window !== 'undefined' ? window.localStorage : null);
export function loadRules() { try { const r = JSON.parse(LSr()?.getItem('profin-role-rules') || 'null'); return Array.isArray(r) ? r : DEFAULT_RULES; } catch { return DEFAULT_RULES; } }
const compiled = new Map();
const rx = (p) => { let r = compiled.get(p); if (r === undefined) { try { r = new RegExp(p, 'i'); } catch { r = null; } compiled.set(p, r); } return r; };
/** Role of one child: its manual role, else what its kind decides, else the first matching name rule. */
export function roleOf(ch, cd, rules = loadRules()) {
  if (ch?.role && ch.role !== 'auto' && ROLES[ch.role]) return { role: ch.role, by: 'manual' };
  if (!cd) return { role: 'free', by: 'kind' };
  if (cd.kind === 'cabinet' || cd.kind === 'worktop' || cd.kind === 'group') return { role: cd.kind, by: 'kind' };
  if (cd.kind === 'opening') return { role: 'hardware', by: 'kind' };
  const name = `${ch?.name || ''} ${cd.label || ''} ${cd.name || ''} ${cd.spec?.label || ''} ${cd.spec?.family || ''}`;
  for (const [p, role] of rules) {
    if (!rx(p)?.test(name) || !ROLES[role]) continue;
    if (cd.kind === 'accessory' && BOARD_ROLES.has(role) && role !== 'plinth') continue; // a hinge called "door hinge" stays hardware
    return { role, by: 'name' };
  }
  return { role: cd.kind === 'accessory' ? 'hardware' : cd.kind === 'panel' ? 'panel' : 'free', by: 'kind' };
}
/** How a role resizes: 'fixed' (keeps its size, moves), 'board' (keeps its thickness), 'free' or 'param' (spec sizes). */
const modeOf = (role) => (role === 'hardware' || role === 'appliance' || role === 'leg' ? 'fixed' : BOARD_ROLES.has(role) ? 'board' : role === 'free' ? 'free' : 'param');

const norm = (r) => ((r % 360) + 360) % 360;
const ortho = (r) => Math.abs(norm(r) % 90) < 0.01 || Math.abs(norm(r) % 90 - 90) < 0.01;
/** Box of a child (local bbox rotated by rot about the child origin, plus pos). */
export function childBox(ch, lb) {
  const c = Math.cos((ch.rot * Math.PI) / 180), s = Math.sin((ch.rot * Math.PI) / 180);
  const mn = [Infinity, Infinity, ch.pos[2] + lb.min[2]], mx = [-Infinity, -Infinity, ch.pos[2] + lb.max[2]];
  for (const x of [lb.min[0], lb.max[0]]) for (const y of [lb.min[1], lb.max[1]]) {
    const wx = ch.pos[0] + x * c - y * s, wy = ch.pos[1] + x * s + y * c;
    mn[0] = Math.min(mn[0], wx); mx[0] = Math.max(mx[0], wx); mn[1] = Math.min(mn[1], wy); mx[1] = Math.max(mx[1], wy);
  }
  return { min: mn, max: mx };
}
/** World axis (0 = X, 1 = Y) → local axis of a child rotated by a multiple of 90°. */
const localAxis = (rot, i) => (i === 2 ? 2 : Math.round(norm(rot) / 90) % 2 ? 1 - i : i);

/** Which axes of a child keep their size: board thickness, worktop thickness, accessories (all). */
export function fixedAxes(def, box, o = RESIZE_DEFAULTS, role = null) {
  const size = [0, 1, 2].map((i) => box.max[i] - box.min[i]), thin = size.indexOf(Math.min(...size));
  if (role) {
    const m = modeOf(role);
    if (m === 'fixed') return [true, true, true];
    if (m === 'free') return [false, false, false];
    if (m === 'board') { const f = [false, false, false]; f[thin] = true; if (role === 'plinth') f[2] = true; return f; }
  }
  if (def.kind === 'accessory' || def.kind === 'opening') return [true, true, true];
  if (def.kind === 'worktop') return [false, false, true];
  if (def.kind === 'panel') {
    const long = Math.max(...size);
    const fixed = [false, false, false];
    if (size[thin] <= Math.max(2.4 * o.panelT, 45) && long >= 3 * size[thin]) fixed[thin] = true;
    return fixed;
  }
  return [false, false, false]; // cabinets and groups resize on every axis
}

/**
 * 1-D stretch map from fixed intervals: inside the fixed intervals the slope is 1, the gaps between
 * them share the change in length. Falls back to plain proportional scaling when the new length is
 * shorter than all fixed intervals together.
 */
export function stretchMap(oMin, oMax, nMin, nMax, intervals) {
  const iv = intervals.map(([a, b]) => [Math.max(oMin, Math.min(a, b)), Math.min(oMax, Math.max(a, b))]).filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0]);
  const merged = [];
  for (const q of iv) { const last = merged[merged.length - 1]; if (last && q[0] <= last[1]) last[1] = Math.max(last[1], q[1]); else merged.push(q.slice()); }
  const fixed = merged.reduce((s, [a, b]) => s + b - a, 0), oldGap = oMax - oMin - fixed, newGap = nMax - nMin - fixed;
  const oL = oMax - oMin || 1;
  if (oldGap < 0.5 || newGap < 0) { const k = (nMax - nMin) / oL; return Object.assign((x) => nMin + (x - oMin) * k, { proportional: true, k }); }
  const k = newGap / oldGap;
  const f = (x) => {
    let out = nMin, cur = oMin;
    for (const [a, b] of merged) {
      if (x <= a) return out + (x - cur) * k;
      out += (a - cur) * k; cur = a;
      if (x <= b) return out + (x - cur);
      out += b - a; cur = b;
    }
    return out + (x - cur) * k;
  };
  return Object.assign(f, { proportional: false, k });
}

/**
 * Resize a group definition (in place, inside a model.op) to newSize [x, y, z] in its own frame.
 * ctx = { model, buildDef, lookup }. Returns warnings.
 */
export function resizeGroupDef(def, newSize, o, ctx, warnings = []) {
  const { model, buildDef, lookup } = ctx;
  const kids = def.spec.children.map((ch) => {
    const cd = lookup(ch.defId);
    if (!cd) return null;
    const lb = buildDef(cd, lookup).bbox, box = childBox(ch, lb), rr = roleOf(ch, cd, o.rules || loadRules());
    let mode, fixed;
    if (rr.by === 'manual' || (rr.by === 'name' && cd.kind === 'panel')) { mode = modeOf(rr.role); fixed = mode === 'param' ? fixedAxes(cd, box, o) : fixedAxes(cd, box, o, rr.role); }
    else { mode = cd.kind === 'accessory' || cd.kind === 'opening' ? 'fixed' : cd.kind === 'panel' ? 'board' : 'param'; fixed = fixedAxes(cd, box, o); }
    return { ch, cd, lb, box, role: rr.role, mode, fixed };
  }).filter(Boolean);
  if (!kids.length) return warnings;
  const G = { min: [0, 1, 2].map((i) => Math.min(...kids.map((k) => k.box.min[i]))), max: [0, 1, 2].map((i) => Math.max(...kids.map((k) => k.box.max[i]))) };
  const gs = [0, 1, 2].map((i) => G.max[i] - G.min[i]);
  const T = newSize.map((v, i) => (v > 0 ? v : gs[i]));
  const nMin = [0, 1, 2].map((i) => (o.anchor === 'center' ? (G.min[i] + G.max[i]) / 2 - T[i] / 2 : G.min[i]));
  const nMax = nMin.map((v, i) => v + T[i]);
  const tol = (i) => Math.max(1.8 * o.panelT, 12, 0.018 * gs[i]);
  const maps = [0, 1, 2].map((i) => {
    const iv = [];
    for (const k of kids) {
      if (k.mode === 'board' || k.mode === 'free' || k.cd.kind === 'worktop') { if (k.fixed[i]) iv.push([k.box.min[i], k.box.max[i]]); }
      else if (k.role === 'leg' && i === 2) iv.push([k.box.min[2], k.box.max[2]]); // legs keep their height
      else if (k.mode === 'fixed' && o.preserveHardware && i === 2 && k.box.min[2] - G.min[2] <= tol(2)) iv.push([k.box.min[2], k.box.max[2]]); // feet at the bottom
    }
    const f = stretchMap(G.min[i], G.max[i], nMin[i], nMax[i], iv);
    if (f.proportional && Math.abs(T[i] - gs[i]) > 0.5 && iv.length) warnings.push(`${'XYZ'[i]}: too small to keep every board thickness — scaled proportionally.`);
    return f;
  });
  for (const k of kids) {
    const { ch, cd, box } = k, size = [0, 1, 2].map((i) => box.max[i] - box.min[i]);
    const tMin = [0, 0, 0], tSize = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      if (k.mode === 'fixed') {
        tSize[i] = size[i];
        const dMin = box.min[i] - G.min[i], dMax = G.max[i] - box.max[i];
        if (o.preserveHardware && dMin <= tol(i) && dMin <= dMax) tMin[i] = nMin[i] + dMin;
        else if (o.preserveHardware && dMax <= tol(i)) tMin[i] = nMax[i] - dMax - size[i];
        else tMin[i] = maps[i]((box.min[i] + box.max[i]) / 2) - size[i] / 2;
      } else if (k.fixed[i]) { tSize[i] = size[i]; tMin[i] = maps[i](box.min[i]); }
      else { tMin[i] = maps[i](box.min[i]); tSize[i] = maps[i](box.max[i]) - tMin[i]; }
    }
    if (!ortho(ch.rot)) { // only translate parts at odd angles
      if (tSize.some((v, i) => Math.abs(v - size[i]) > 0.5)) warnings.push(`${cd.label || cd.name}: rotated ${r1(norm(ch.rot))}° — moved, not resized.`);
      ch.pos = ch.pos.map((p, i) => r1(p + tMin[i] - box.min[i]));
      continue;
    }
    const dWorld = tSize.map((v, i) => v - size[i]);
    const changed = k.mode !== 'fixed' && dWorld.some((d) => Math.abs(d) > 0.05);
    let target = cd;
    if (changed) {
      if (model.usageOf(cd.id) > 1) { // make unique before editing
        target = model.addDefinition({ ...JSON.parse(JSON.stringify(cd)), id: undefined, name: model.uniqueName(cd.name) });
        ch.defId = target.id;
      }
      const dl = [0, 0, 0];
      for (let i = 0; i < 3; i++) dl[localAxis(ch.rot, i)] = dWorld[i];
      const s = target.spec;
      if (target.kind === 'panel') { s.w = r1(Math.max(1, s.w + dl[0])); s.d = r1(Math.max(1, s.d + dl[1])); s.h = r1(Math.max(1, s.h + dl[2])); }
      else if (target.kind === 'worktop') { s.w = r1(Math.max(50, s.w + dl[0])); s.d = r1(Math.max(50, s.d + dl[1])); }
      else if (target.kind === 'cabinet') {
        const nw = s.w + dl[0], nd = s.d + dl[1], nh = s.h + dl[2];
        if (nw < 100 || nd < 100 || nh < 100) warnings.push(`${cd.label || cd.name}: limited to 100 mm minimum.`);
        s.w = Math.round(Math.max(100, nw)); s.d = Math.round(Math.max(100, nd)); s.h = Math.round(Math.max(100, nh));
      } else if (target.kind === 'group') {
        const lb = buildDef(target, lookup).bbox, ls = [0, 1, 2].map((i) => lb.max[i] - lb.min[i]);
        resizeGroupDef(target, ls.map((v, i) => v + dl[i]), { ...o, anchor: 'min' }, ctx, warnings);
      } else warnings.push(`${cd.label || cd.name}: fixed size — moved only.`);
    }
    const nb = childBox({ ...ch, pos: [0, 0, 0] }, buildDef(target, lookup).bbox);
    ch.pos = [r1(tMin[0] - nb.min[0]), r1(tMin[1] - nb.min[1]), r1(tMin[2] - nb.min[2])];
  }
  return warnings;
}

/** Resize a placed group instance to [w, d, h] mm. Returns { warnings } (throws on bad input). */
export async function resizeGroupInstance(app, instId, size, opts = {}) {
  const { buildDef } = await catalog();
  const M = app.model, o = { ...RESIZE_DEFAULTS, ...opts };
  let warnings = [];
  M.op('Resize group', () => {
    let def = M.definitions.get(M.instances.get(instId).defId);
    if (def.kind !== 'group') throw new Error('Select a group.');
    if (M.usageOf(def.id) > 1) def = M.makeUnique(instId);
    const lookup = (id) => M.definitions.get(id);
    warnings = resizeGroupDef(def, size, o, { model: M, buildDef, lookup });
    // verification pass: without warnings the group must now measure what was asked (±0.8 mm), else roll back
    if (!warnings.length) {
      const nb = buildDef(def, lookup).bbox;
      for (let i = 0; i < 3; i++) {
        const got = nb.max[i] - nb.min[i];
        if (size[i] > 0 && Math.abs(got - size[i]) > 0.8) throw new Error(`Resize check failed on ${'XYZ'[i]}: ${Math.round(got * 10) / 10} mm instead of ${size[i]} mm — nothing was changed.`);
      }
    }
    M.updateDefinition(def.id, () => {});
    M.emit('reset');
  });
  return { warnings };
}

// ---------------------------------------------------------------- UI: inspector section + Tools command
const val = (id) => Number(document.querySelector(id)?.value) || 0;
function sizeOf(def, M) {
  if (!CAT) return null;
  const bb = CAT.buildDef(def, (id) => M.definitions.get(id)).bbox;
  return [0, 1, 2].map((i) => Math.round(bb.max[i] - bb.min[i]));
}
const prefs = (() => { try { return { ...RESIZE_DEFAULTS, ...JSON.parse(LS().getItem('profin-resize') || '{}') }; } catch { return { ...RESIZE_DEFAULTS }; } })();
const savePrefs = () => { try { LS().setItem('profin-resize', JSON.stringify(prefs)); } catch { /* storage unavailable */ } };

function formHTML(sz, idp = 'se') {
  const o = (v, l, c) => `<option value="${v}" ${v === c ? 'selected' : ''}>${l}</option>`;
  return `<div class="fields">
    <label class="f"><span>Width X</span><input type="number" id="${idp}-w" value="${sz?.[0] ?? ''}" step="10" min="10"/></label>
    <label class="f"><span>Depth Y</span><input type="number" id="${idp}-d" value="${sz?.[1] ?? ''}" step="10" min="10"/></label>
    <label class="f"><span>Height Z</span><input type="number" id="${idp}-h" value="${sz?.[2] ?? ''}" step="10" min="10"/></label>
    <label class="f"><span>Fixed point</span><select id="${idp}-anchor">${o('min', 'Left / front / bottom', prefs.anchor)}${o('center', 'Centre', prefs.anchor)}</select></label>
    <label class="f"><span>Board thickness</span><input type="number" id="${idp}-t" value="${prefs.panelT}" step="1" min="3" max="60"/></label>
    <label class="check"><input type="checkbox" id="${idp}-hw" ${prefs.preserveHardware ? 'checked' : ''}/> Keep hardware at its edge</label></div>`;
}
async function runResize(app, idp) {
  const inst = app.model.selected()[0];
  if (!inst || app.model.definitions.get(inst.defId)?.kind !== 'group') return app.toast('Select a group (boards grouped with G).');
  Object.assign(prefs, { anchor: document.querySelector(`#${idp}-anchor`)?.value || 'min', panelT: val(`#${idp}-t`) || 18, preserveHardware: !!document.querySelector(`#${idp}-hw`)?.checked });
  savePrefs();
  const size = [val(`#${idp}-w`), val(`#${idp}-d`), val(`#${idp}-h`)];
  if (size.some((v) => v < 0)) return app.toast('Sizes must be positive (mm).');
  try {
    const { warnings } = await resizeGroupInstance(app, inst.id, size, prefs);
    app.model.select([inst.id]);
    app.toast(warnings.length ? `Resized · ${warnings.slice(0, 3).join(' · ')}` : `Resized to ${size.filter(Boolean).join(' × ')} mm — boards keep their thickness.`);
  } catch (e) { app.toast(e.message); }
}

register.inspector({
  id: 'se-resize', title: 'Smart resize', kinds: ['group'],
  applies: () => true,
  html: (spec, h) => `${formHTML(sizeOf(h.def, h.model))}
    <div class="btn-row"><button class="btn primary" data-act="se-resize-group">Resize group</button></div>
    <p class="hint">Board thickness, legs and hardware keep their size; the space between them stretches.</p>`,
});
register.inspector({
  id: 'se-roles', title: 'Part roles', kinds: ['group'],
  applies: (spec) => spec.children?.length > 0,
  html: (spec, h) => {
    const rules = loadRules(), kids = spec.children.slice(0, 80);
    return `<table class="grid" style="font-size:11px"><tbody>${kids.map((ch, i) => {
      const cd = h.model.definitions.get(ch.defId), auto = roleOf({ ...ch, role: 'auto' }, cd, rules);
      return `<tr><td>${esc(ch.name || cd?.label || cd?.name || '?')}</td><td><select data-bind="spec.children.${i}.role" style="max-width:150px">${Object.entries(ROLES).map(([k, l]) => `<option value="${k}" ${(ch.role || 'auto') === k ? 'selected' : ''}>${k === 'auto' ? `Auto · ${esc(ROLES[auto.role] || auto.role)}${auto.by === 'name' ? ' (name)' : ''}` : esc(l)}</option>`).join('')}</select></td></tr>`;
    }).join('')}</tbody></table>${spec.children.length > 80 ? `<p class="hint">First 80 of ${spec.children.length} parts.</p>` : ''}
    <div class="btn-row"><button class="btn" data-act="se-role-rules">Name rules…</button></div>
    <p class="hint">Smart resize uses the role: boards keep their thickness, legs and hardware keep their size, “Free” stretches.</p>`;
  },
});
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
register.command('se-role-rules', (app) => {
  const txt = loadRules().map(([p, r]) => `${p} = ${r}`).join('\n');
  const body = app.modal('Part role rules', `<p class="hint">One rule per line: <code>words or pattern = role</code>. The first rule whose pattern is found in a part's name decides its role (unless you picked a role by hand). Roles: ${Object.keys(ROLES).filter((k) => k !== 'auto').join(', ')}.</p>
    <textarea data-rr style="width:100%;min-height:260px;font:12px var(--mono)">${esc(txt)}</textarea>`, { narrow: true, actions: '<button class="btn" data-rr-reset>Default rules</button><button class="btn primary" data-rr-save>Save</button>' });
  document.querySelector('[data-rr-reset]').onclick = () => { body.querySelector('[data-rr]').value = DEFAULT_RULES.map(([p, r]) => `${p} = ${r}`).join('\n'); };
  document.querySelector('[data-rr-save]').onclick = () => {
    const rules = [], bad = [];
    for (const line of body.querySelector('[data-rr]').value.split('\n')) {
      const i = line.lastIndexOf('='); if (i < 0) { if (line.trim()) bad.push(line); continue; }
      const p = line.slice(0, i).trim(), r = line.slice(i + 1).trim().toLowerCase();
      if (!p || !ROLES[r] || !rx(p)) { bad.push(line); continue; }
      rules.push([p, r]);
    }
    if (bad.length) return app.toast(`Not understood: ${bad.slice(0, 2).join(' · ')}`);
    try { LSr()?.setItem('profin-role-rules', JSON.stringify(rules)); } catch { /* storage unavailable */ }
    app.closeModal(); app.ui?.renderInspector?.();
    app.toast(`${rules.length} role rules saved in this browser.`);
  };
}, { menu: 'tools', label: 'Part role rules…', group: 'Tools', desc: 'Name patterns that decide how parts of a group behave in Smart resize' });
register.command('se-resize-group', (app) => runResize(app, 'se'));
register.command('se-resize-dialog', async (app) => {
  const inst = app.model.selected()[0], def = inst && app.model.definitions.get(inst.defId);
  if (!def || def.kind !== 'group') return app.toast('Select a group first (Shift+click items, then G).');
  await catalog();
  const body = app.modal('Smart resize', `<p class="hint" style="margin-top:12px">${def.label || def.name}: board thickness, legs and hardware keep their size; the space between them stretches.</p>${formHTML(sizeOf(def, app.model), 'sed')}
    <div class="wiz-foot"><button class="btn" data-close>Cancel</button><button class="btn primary" data-sed-go>Resize</button></div>`, { narrow: true });
  body.onclick = async (e) => { if (!e.target.closest('[data-sed-go]')) return; await runResize(app, 'sed'); app.closeModal(); };
}, { menu: 'tools', label: 'Smart resize group…' });

register.sq({
  'Smart resize': 'Ndryshim i zgjuar i përmasave', 'Smart resize group…': 'Ndrysho përmasat e grupit…', 'Resize group': 'Ndrysho përmasat e grupit', Resize: 'Ndrysho përmasat',
  'Width X': 'Gjerësia X', 'Depth Y': 'Thellësia Y', 'Height Z': 'Lartësia Z', 'Fixed point': 'Pika fikse', 'Left / front / bottom': 'Majtas / përpara / poshtë', Centre: 'Qendra',
  'Board thickness': 'Trashësia e pllakës', 'Keep hardware at its edge': 'Mbaj pajisjet te skaji i tyre',
  'Board thickness, legs and hardware keep their size; the space between them stretches.': 'Trashësia e pllakave, këmbët dhe pajisjet mbajnë përmasat; hapësira mes tyre zgjatet.',
  'Part roles': 'Rolet e pjesëve', 'Name rules…': 'Rregullat e emrave…', 'Part role rules': 'Rregullat e roleve të pjesëve', 'Part role rules…': 'Rregullat e roleve të pjesëve…', 'Default rules': 'Rregullat fillestare',
  Automatic: 'Automatik', 'Free (stretches on every axis)': 'I lirë (zgjatet në çdo drejtim)', Side: 'Anësore', Top: 'Tavan', Bottom: 'Fund', Shelf: 'Raft', 'Back panel': 'Shpinë', 'Door / front': 'Derë / front',
  'Drawer front': 'Front sirtari', Board: 'Pllakë', Plinth: 'Sokël', Leg: 'Këmbë', 'Hardware (keeps its size)': 'Pajisje (mban përmasën)', 'Appliance (keeps its size)': 'Pajisje elektrike (mban përmasën)',
  'Smart resize uses the role: boards keep their thickness, legs and hardware keep their size, “Free” stretches.': 'Ndryshimi i zgjuar përdor rolin: pllakat mbajnë trashësinë, këmbët dhe pajisjet mbajnë përmasën, “I lirë” zgjatet.',
  'Name patterns that decide how parts of a group behave in Smart resize': 'Modele emrash që vendosin si sillen pjesët e një grupi te ndryshimi i zgjuar',
});
