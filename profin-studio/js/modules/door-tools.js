// Door & front tools for built-in units:
//  · Front editor — every front of the unit is listed by code (DOR-01); a front can be resized from an
//    anchor, set into the carcass (inset), given round / chamfered corners (routed outline), switched off
//    (left out of the cut list and BOM) and reset; "apply corners + inset to all fronts" and "reset all".
//    Stored in spec.frontEdits[code] = { w, h, ax, az, ox, oz (shift), inset, corners: { tl|tr|br|bl: { m, v } }, off }.
//    Per-front hardware: spec.frontHw[code] = { open: left|right|fixed, hinge, count (0 = auto), top, bottom (hinge
//    offsets), runner (drawers) } — the hinge side, type and count of one door, the runner of one drawer.
//  · Door gaps — overlay or inset fronts, side gap for one-door and multi-door rows, gap between doors and
//    rows, top/bottom, measured result checked to 0.1 mm; project rule (apply to all units) and matching
//    of the side gaps between neighbouring units.
//  · Handle placement — position, custom length, rotation (0/90/180/270), orientation, edge offset.

import { register, REGISTRY } from '../core/registry.js';
import { frontList, frontLayout, gapRule, build, hingeCount } from '../core/cabinet.js';
import { HINGES, RUNNERS } from '../data/hardware.js';
import { CORNER_KEYS, cornerLimit } from '../core/contours.js';
import { FINISHES } from '../core/materials.js';

const builtIn = (s) => !REGISTRY.cabinetTypes[s.type] && s.type !== 'cornerL';
const toast = (m) => globalThis.app?.toast?.(m);
const r1 = (v) => Math.round(v * 10) / 10;
let cur = null;                         // front picked in the editor (code)
const quick = { m: 'round', v: 50 };    // corner preset mode / value

const CORNER_SETS = { top: ['tl', 'tr'], bottom: ['bl', 'br'], left: ['tl', 'bl'], right: ['tr', 'br'], all: CORNER_KEYS, none: CORNER_KEYS };
const tidy = (s, code) => {
  const e = s.frontEdits?.[code];
  if (!e) return;
  if (e.corners) { for (const k of CORNER_KEYS) if (!e.corners[k] || e.corners[k].m === 'square' || !(Number(e.corners[k].v) > 0)) delete e.corners[k]; if (!Object.keys(e.corners).length) delete e.corners; }
  for (const k of ['w', 'h', 'inset']) if (!(Number(e[k]) > 0)) delete e[k];
  if (!e.off) delete e.off;
  if (!e.w && !e.h) { delete e.ax; delete e.az; }
  if (!Object.keys(e).length) delete s.frontEdits[code];
  if (s.frontEdits && !Object.keys(s.frontEdits).length) delete s.frontEdits;
};
const edit = (s, code) => ((s.frontEdits ||= {})[code] ||= {});
const tidyHw = (s, code) => {
  if (s.frontHw?.[code] && !Object.keys(s.frontHw[code]).length) delete s.frontHw[code];
  if (s.frontHw && !Object.keys(s.frontHw).length) delete s.frontHw;
};
const pick = (s) => { const L = frontList(s); return L.find((f) => f.code === cur) || L[0]; };

const FE_ACT = {
  feSet: (s, k, v) => {
    const f = pick(s); if (!f) return;
    const e = edit(s, f.code);
    if (k === 'w' || k === 'h') { if (Number(v) > 20) e[k] = Math.round(Number(v) * 10) / 10; else delete e[k]; }
    else if (k === 'inset') e.inset = Math.max(0, Math.min(100, Number(v) || 0));
    else if (k === 'ox' || k === 'oz') { if (Number(v)) e[k] = Math.round(Number(v) * 10) / 10; else delete e[k]; }
    else e[k] = v;
    tidy(s, f.code);
  },
  feCorner: (s, a, v) => {
    const f = pick(s); if (!f) return;
    const [k, fld] = a.split('.'), e = edit(s, f.code), c = ((e.corners ||= {})[k] ||= { m: 'round', v: 0 });
    if (fld === 'm') c.m = v; else c.v = Math.max(0, Math.min(cornerLimit(f.w, f.h), Number(v) || 0));
    if (fld === 'm' && c.m !== 'square' && !(c.v > 0)) c.v = Math.min(50, cornerLimit(f.w, f.h));
    tidy(s, f.code);
  },
  feCornerSet: (s, set) => {
    const f = pick(s); if (!f) return;
    const e = edit(s, f.code);
    e.corners ||= {};
    for (const k of CORNER_SETS[set] || []) { if (set === 'none' || quick.m === 'square') delete e.corners[k]; else e.corners[k] = { m: quick.m, v: Math.min(Number(quick.v) || 50, cornerLimit(f.w, f.h)) }; }
    tidy(s, f.code);
  },
  feInset: (s, v) => { const f = pick(s); if (f) { edit(s, f.code).inset = Number(v) || 0; tidy(s, f.code); } },
  feOff: (s, code) => { const e = edit(s, code); e.off = !e.off; tidy(s, code); },
  feReset: (s) => { const f = pick(s); if (!f) return; if (s.frontEdits) { delete s.frontEdits[f.code]; if (!Object.keys(s.frontEdits).length) delete s.frontEdits; } if (s.frontHw) { delete s.frontHw[f.code]; tidyHw(s, f.code); } },
  feResetAll: (s) => { delete s.frontEdits; delete s.frontHw; },
  fhSet: (s, k, v) => {
    const f = pick(s); if (!f) return;
    const H = ((s.frontHw ||= {})[f.code] ||= {});
    if (['count', 'top', 'bottom'].includes(k)) { if (Number(v) > 0) H[k] = Math.min(k === 'count' ? 8 : 1000, Math.round(Number(v) * 10) / 10); else delete H[k]; }
    else if (v && v !== 'auto') H[k] = v; else delete H[k];
    tidyHw(s, f.code);
  },
  fhRow: (s) => {
    const f = pick(s); if (!f) return;
    const src = s.frontHw?.[f.code] || {};
    for (const o of frontList(s)) {
      if (o.code === f.code || o.kind !== f.kind || o.row !== f.row) continue;
      const { open, ...rest } = src;
      s.frontHw ||= {};
      s.frontHw[o.code] = { ...(s.frontHw[o.code]?.open ? { open: s.frontHw[o.code].open } : {}), ...JSON.parse(JSON.stringify(rest)) };
      tidyHw(s, o.code);
    }
  },
  feAll: (s) => {
    const f = pick(s); if (!f) return;
    const src = s.frontEdits?.[f.code] || {};
    for (const o of frontList(s)) {
      if (o.code === f.code) continue;
      const e = edit(s, o.code);
      if (src.corners) e.corners = JSON.parse(JSON.stringify(src.corners)); else delete e.corners;
      if (src.inset) e.inset = src.inset; else delete e.inset;
      tidy(s, o.code);
    }
  },
};

register.inspector({
  id: 'front-editor', title: 'Front editor', applies: (s) => builtIn(s) && frontList(s).length > 0, actions: FE_ACT,
  html(s, { opt, esc }) {
    const list = frontList(s), f = pick(s), e = s.frontEdits?.[f.code] || {};
    let h = '<div class="fe-list">';
    for (const o of list) {
      h += `<div class="fe-item ${o.code === f.code ? 'on' : ''}"><button class="fe-pick" data-fesel="${esc(o.code)}" title="Edit this front"><b>${esc(o.code)}</b> <span>${{ door: 'door', glass: 'glass door', flap: 'lift-up', drawer: 'drawer' }[o.kind]}</span> <span class="num">${o.w} × ${o.h} × ${o.T}</span>${o.off ? ' <i>off</i>' : o.edited ? ' <i>edited</i>' : ''}</button>
        <button class="icon-btn" data-mact="feOff" data-marg="${esc(o.code)}" title="${o.off ? 'Switch this front on' : 'Switch this front off (left out of the cut list)'}">${o.off ? '◌' : '◉'}</button></div>`;
    }
    h += '</div>';
    const c = e.corners || {}, cm = (k) => `<select data-mact="feCorner" data-marg="${k}.m">${[['square', 'square'], ['round', 'round'], ['chamfer', 'chamfer']].map(([v, l]) => opt(v, l, c[k]?.m || 'square')).join('')}</select><input type="number" data-mact="feCorner" data-marg="${k}.v" value="${c[k]?.v ?? ''}" min="0" step="1" placeholder="0"/>`;
    h += `<div class="fields"><label class="f"><span>Width</span><input type="number" data-mact="feSet" data-marg="w" value="${e.w ?? ''}" placeholder="${f.w0}" step="0.5"/></label>
      <label class="f"><span>Height</span><input type="number" data-mact="feSet" data-marg="h" value="${e.h ?? ''}" placeholder="${f.h0}" step="0.5"/></label>
      <label class="f"><span>Anchor X</span><select data-mact="feSet" data-marg="ax">${[['left', 'left'], ['center', 'centre'], ['right', 'right']].map(([v, l]) => opt(v, l, e.ax || 'left')).join('')}</select></label>
      <label class="f"><span>Anchor Z</span><select data-mact="feSet" data-marg="az">${[['bottom', 'bottom'], ['center', 'centre'], ['top', 'top']].map(([v, l]) => opt(v, l, e.az || 'bottom')).join('')}</select></label>
      <label class="f"><span>Shift X</span><input type="number" data-mact="feSet" data-marg="ox" value="${e.ox ?? ''}" placeholder="0" step="0.5"/></label>
      <label class="f"><span>Shift Z</span><input type="number" data-mact="feSet" data-marg="oz" value="${e.oz ?? ''}" placeholder="0" step="0.5"/></label>
      <label class="f"><span>Set into the carcass</span><input type="number" data-mact="feSet" data-marg="inset" value="${e.inset ?? ''}" min="0" max="100" placeholder="0"/></label>
      <span class="btn-row">${[0, 10, 20, 30].map((v) => `<button class="btn" data-mact="feInset" data-marg="${v}">${v}</button>`).join('')}</span></div>
      <div class="fe-corners"><span>TL</span>${cm('tl')}<span>TR</span>${cm('tr')}<span>BL</span>${cm('bl')}<span>BR</span>${cm('br')}</div>
      <div class="fe-quick"><select data-feq="m">${[['round', 'round'], ['chamfer', 'chamfer 45°'], ['square', 'square']].map(([v, l]) => opt(v, l, quick.m)).join('')}</select><input type="number" data-feq="v" value="${quick.v}" min="1" title="Radius / chamfer size"/>
        ${[['top', 'Top'], ['left', 'Left'], ['right', 'Right'], ['bottom', 'Bottom'], ['all', 'All'], ['none', 'None']].map(([k, l]) => `<button class="btn" data-mact="feCornerSet" data-marg="${k}">${l}</button>`).join('')}</div>
      <p class="hint">Corner size ≤ ${r1(cornerLimit(f.w, f.h))} mm for this front. Shaped fronts keep their rectangular blank in the cut list with the routed outline in the note.</p>
      ${hwBlock(s, f, opt)}
      <div class="btn-row"><button class="btn" data-mact="feAll">Corners + inset to all fronts</button><button class="btn" data-mact="feReset">Reset this front</button><button class="btn danger" data-mact="feResetAll">Reset all fronts</button></div>`;
    return h;
  },
});

/** Hardware of the picked front: hinge side / fixed, hinge type, count and offsets for doors; runner for drawers. */
function hwBlock(s, f, opt) {
  const H = s.frontHw?.[f.code] || {}, m = (k) => `data-mact="fhSet" data-marg="${k}"`;
  if (f.kind === 'drawer') {
    return `<div class="fields one"><label class="f"><span>Runner for this drawer</span><select ${m('runner')}>${opt('', 'As the unit', H.runner || '')}${RUNNERS.map((r) => opt(r.code, r.name, H.runner)).join('')}</select></label></div>`;
  }
  if (f.kind !== 'door' && f.kind !== 'glass') return '';
  const hg = HINGES.find((x) => x.code === (H.hinge || s.hinge)) || HINGES[0];
  return `<div class="fields"><label class="f"><span>Opening</span><select ${m('open')}>${[['auto', 'As the unit'], ['left', 'Hinged left'], ['right', 'Hinged right'], ['fixed', 'Fixed panel (no hinges)']].map(([v, l]) => opt(v, l, H.open || 'auto')).join('')}</select></label>
    <label class="f"><span>Hinges</span><input type="number" ${m('count')} value="${H.count ?? ''}" min="0" max="8" placeholder="auto ${hingeCount(f.h, s.hingeRule)}"/></label>
    <label class="f span"><span>Hinge for this door</span><select ${m('hinge')}>${opt('', 'As the unit', H.hinge || '')}${HINGES.map((x) => opt(x.code, x.name, H.hinge)).join('')}</select></label>
    <label class="f"><span>Top hinge offset</span><input type="number" ${m('top')} value="${H.top ?? ''}" min="0" placeholder="${hg.offset || 100}"/></label>
    <label class="f"><span>Bottom hinge offset</span><input type="number" ${m('bottom')} value="${H.bottom ?? ''}" min="0" placeholder="${hg.offset || 100}"/></label></div>
    <div class="btn-row"><button class="btn" data-mact="fhRow" title="Copy the hinge type, count and offsets to the other doors of this row">Hinges to the whole row</button></div>`;
}

// ------------------------------------------------------------------ door gaps

const GAP_PRESETS = {
  standard: { side: 2, top: 2, bottom: 2, between: 3 },
  tight: { side: 1.5, top: 1.5, bottom: 1.5, between: 2 },
  wide: { side: 3, top: 3, bottom: 3, between: 4 },
  classic: { side: 2, top: 3, bottom: 3, between: 3, single: 4, double: 4, leaf: 4 },
};
/** Measured gaps of a unit's fronts (from the built geometry) against the rule, to 0.1 mm. */
export function measureGaps(s) {
  const L = frontLayout(s), data = build(s), out = [];
  const fronts = data.prims.filter((p) => (p.role === 'Front' || p.role === 'Glass' || (p.role === 'Frame' && /-F[LR]$/.test(p.code))) && p.t === 'box');
  for (const row of L.rows) {
    if (row.kind === 'appliance') continue;
    const ps = fronts.filter((p) => p.min[2] < row.z1 - 1 && p.min[2] + p.size[2] > row.z0 + 1).sort((a, b) => a.min[0] - b.min[0]);
    if (!ps.length) continue;
    const got = { left: ps[0].min[0], right: s.w - (ps.at(-1).min[0] + ps.at(-1).size[0]) };
    const ok = Math.abs(got.left - row.x0) <= 0.1 && Math.abs(got.right - (s.w - row.x1)) <= 0.1;
    const own = (row.kind === 'door' || row.kind === 'glass') && s.handleless?.on && s.handleless.vertical || frontList(s).some((o) => o.row === row.idx && o.edited);
    out.push({ row: row.idx + 1, kind: row.kind, left: r1(got.left), right: r1(got.right), ok, own });
  }
  return out;
}
register.inspector({
  id: 'door-gaps', title: 'Door gaps & mounting', applies: builtIn,
  actions: { dgPreset: (s, k) => { const p = GAP_PRESETS[k]; if (p) s.gaps = { ...p, ...(s.gaps?.sideL != null ? { sideL: s.gaps.sideL } : {}), ...(s.gaps?.sideR != null ? { sideR: s.gaps.sideR } : {}) }; } },
  html(s, { num, sel, S }) {
    const G = gapRule(s), g = s.gaps || {};
    let h = `<div class="fields">${sel(S('frontMount'), 'Fronts', s.frontMount || 'overlay', [['overlay', 'Overlay (in front of the carcass)'], ['inset', 'Inset (inside the opening)']], 'span')}
      ${num(S('gaps.side'), 'Side gap', g.side ?? 2, 'step="0.5" min="0" max="30"')}${num(S('gaps.between'), 'Between rows', g.between ?? 3, 'step="0.5" min="0" max="30"')}
      ${num(S('gaps.single'), 'Side gap, one door', g.single ?? '', `step="0.5" min="0" max="30" placeholder="${G.side}"`)}${num(S('gaps.double'), 'Outer gap, door pair', g.double ?? '', `step="0.5" min="0" max="30" placeholder="${G.side}"`)}
      ${num(S('gaps.leaf'), 'Between doors', g.leaf ?? '', `step="0.5" min="0" max="30" placeholder="${G.between}"`)}${num(S('gaps.joint'), 'Joint to neighbours', g.joint ?? '', `step="0.5" min="0" max="30" placeholder="${G.between}"`)}
      ${num(S('gaps.top'), 'Top gap', g.top ?? 2, 'step="0.5" min="0" max="30"')}${num(S('gaps.bottom'), 'Bottom gap', g.bottom ?? 2, 'step="0.5" min="0" max="30"')}
      ${num(S('gaps.sideL'), 'Left side (override)', g.sideL ?? '', 'step="0.5" min="0" max="30" placeholder="rule"')}${num(S('gaps.sideR'), 'Right side (override)', g.sideR ?? '', 'step="0.5" min="0" max="30" placeholder="rule"')}</div>
      <div class="btn-row">${[['standard', 'Standard 2/3'], ['tight', 'Tight 1.5/2'], ['wide', 'Wide 3/4'], ['classic', 'Classic 4 mm doors']].map(([k, l]) => `<button class="btn" data-mact="dgPreset" data-marg="${k}">${l}</button>`).join('')}</div>`;
    const M = measureGaps(s);
    if (M.length) h += `<table class="grid" style="font-size:11px"><thead><tr><th>Row</th><th class="num">Left</th><th class="num">Right</th><th></th></tr></thead><tbody>${M.map((m) => `<tr><td>${m.row}</td><td class="num">${m.left}</td><td class="num">${m.right}</td><td>${m.ok ? '✓' : m.own ? '✎' : '⚠'}</td></tr>`).join('')}</tbody></table>`;
    if (G.clamped) h += '<p class="hint warn">Gaps are limited to 0–30 mm.</p>';
    h += `<p class="hint">Measured from the built fronts and checked against the rule to 0.1 mm. Gaps are 0–30 mm; every front stays at least 60 mm wide.</p>
      <div class="btn-row"><button class="btn" data-act="dg-apply-all" title="Copy this unit's gap rule and mounting to every unit">Apply to all units</button><button class="btn" data-act="dg-match" title="Set the side gaps so neighbouring units meet with the joint gap">Match neighbouring units</button><button class="btn" data-act="dg-unmatch">Clear neighbour gaps</button></div>`;
    return h;
  },
});

const selDef = (app) => { const i = app.model.selected()[0], d = i && app.model.definitions.get(i.defId); return d?.kind === 'cabinet' && builtIn(d.spec) ? d : null; };
const cabinets = (app) => [...app.model.definitions.values()].filter((d) => d.kind === 'cabinet' && builtIn(d.spec));
register.command('dg-apply-all', (app) => {
  const src = selDef(app);
  if (!src) return app.toast('Select the unit whose gap rule you want to use.');
  const { sideL, sideR, ...rule } = src.spec.gaps || {};
  let n = 0;
  app.model.op('Door gaps for all units', () => {
    for (const d of cabinets(app)) {
      if (d === src) continue;
      app.model.updateDefinition(d.id, (x) => { x.spec.gaps = { ...JSON.parse(JSON.stringify(rule)), ...(x.spec.gaps?.sideL != null ? { sideL: x.spec.gaps.sideL } : {}), ...(x.spec.gaps?.sideR != null ? { sideR: x.spec.gaps.sideR } : {}) }; if (src.spec.frontMount) x.spec.frontMount = src.spec.frontMount; else delete x.spec.frontMount; });
      n++;
    }
  });
  app.toast(`Gap rule applied to ${n} other unit type${n === 1 ? '' : 's'}.`);
});

/**
 * Units placed side by side (same rotation, end of one = start of the next within 5 mm, overlapping in height)
 * get side gaps of joint/2 on the touching sides, so the gap between their fronts equals the joint gap.
 * Shared definitions whose copies disagree are left alone and reported.
 */
export function neighbourPlan(model) {
  const items = [];
  for (const i of model.instances.values()) {
    const d = model.definitions.get(i.defId);
    if (d?.kind !== 'cabinet' || !builtIn(d.spec) || i.hidden) continue;
    const r = (i.rot * Math.PI) / 180, u = [Math.cos(r), Math.sin(r)], s = d.spec;
    items.push({ i, d, a: [i.pos[0], i.pos[1]], b: [i.pos[0] + u[0] * s.w, i.pos[1] + u[1] * s.w], z0: i.pos[2], z1: i.pos[2] + (s.plinth || 0) + s.h, rot: Math.round((((i.rot % 360) + 360) % 360)) });
  }
  const flags = new Map(items.map((x) => [x.i.id, { L: false, R: false }]));
  for (const A of items) for (const B of items) {
    if (A === B || A.rot !== B.rot) continue;
    if (Math.hypot(A.b[0] - B.a[0], A.b[1] - B.a[1]) > 5) continue;
    if (Math.min(A.z1, B.z1) - Math.max(A.z0, B.z0) < 100) continue;
    flags.get(A.i.id).R = true; flags.get(B.i.id).L = true;
  }
  const byDef = new Map();
  for (const x of items) { const f = flags.get(x.i.id), e = byDef.get(x.d.id) || { d: x.d, L: new Set(), R: new Set() }; e.L.add(f.L); e.R.add(f.R); byDef.set(x.d.id, e); }
  return [...byDef.values()].map((e) => ({ def: e.d, L: e.L.size === 1 ? [...e.L][0] : null, R: e.R.size === 1 ? [...e.R][0] : null }));
}
register.command('dg-match', (app) => {
  const plan = neighbourPlan(app.model);
  let n = 0, conflicts = 0;
  app.model.op('Match neighbouring fronts', () => {
    for (const p of plan) {
      if (p.L === null || p.R === null) conflicts++;
      if (p.L || p.R) n++;
      // only rebuild unit types whose side gaps change (each update rebuilds that type in 3D)
      const half = gapRule(p.def.spec).joint / 2, g0 = p.def.spec.gaps || {};
      const want = (f, cur) => (f === true ? half : f === false ? undefined : cur);
      if (want(p.L, g0.sideL) === g0.sideL && want(p.R, g0.sideR) === g0.sideR) continue;
      app.model.updateDefinition(p.def.id, (x) => {
        const g = (x.spec.gaps ||= {});
        if (p.L === true) g.sideL = half; else if (p.L === false) delete g.sideL;
        if (p.R === true) g.sideR = half; else if (p.R === false) delete g.sideR;
      });
    }
  });
  app.toast(`${n} unit type${n === 1 ? '' : 's'} matched to their neighbours${conflicts ? ` · ${conflicts} shared unit${conflicts === 1 ? '' : 's'} placed differently — use Make unique` : ''}.`);
});
register.command('dg-unmatch', (app) => app.model.op('Clear neighbour gaps', () => { for (const d of cabinets(app)) if (d.spec.gaps?.sideL != null || d.spec.gaps?.sideR != null) app.model.updateDefinition(d.id, (x) => { delete x.spec.gaps.sideL; delete x.spec.gaps.sideR; }); }));

// ------------------------------------------------------------------ handle placement

register.inspector({
  id: 'handle-place', title: 'Handle placement', applies: (s) => builtIn(s) && s.handle?.code && s.handle.code !== 'none' && !s.handleless?.on,
  html(s, { num, sel, S }) {
    const H = s.handle || {};
    const metals = Object.entries(FINISHES).filter(([, f]) => f.group === 'Metals').map(([k, f]) => [k, f.name]);
    return `<div class="fields">${sel(S('handle.pos'), 'Door handle position', H.pos || 'auto', [['auto', 'Opening edge'], ['left', 'Left'], ['right', 'Right'], ['center', 'Centre']])}
      ${sel(S('handle.finish'), 'Handle finish', H.finish || 'M-STEEL', [...metals, ['FRONT', 'Same as fronts']])}
      ${sel(S('handle.orient'), 'Orientation', H.orient || 'auto', [['auto', 'auto'], ['vertical', 'Vertical'], ['horizontal', 'Horizontal']])}
      ${sel(S('handle.rot'), 'Rotation', String(H.rot ?? 0), [['0', '0°'], ['90', '90°'], ['180', '180°'], ['270', '270°']])}
      ${num(S('handle.length'), 'Length', H.length || '', 'min="0" step="1" placeholder="model"')}${num(S('handle.inset'), 'Offset from the edge', H.inset ?? 40, 'min="0" max="2000" step="1"')}</div>
      <p class="hint">Length empty or 0 uses the model length; 90° / 270° turn the handle across. Drill spacing follows the length.</p>`;
  },
});

if (typeof document !== 'undefined') {
  // picking a front and the corner presets are view state, not edits (no undo step)
  document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-fesel]'); if (b) { cur = b.dataset.fesel; globalThis.app?.ui?.renderInspector(); } });
  document.addEventListener('change', (e) => { const t = e.target.closest?.('[data-feq]'); if (t) quick[t.dataset.feq] = t.dataset.feq === 'v' ? Number(t.value) || 50 : t.value; });
  const st = document.createElement('style');
  st.textContent = `.fe-list { display: flex; flex-direction: column; gap: 2px; margin-bottom: 6px; } .fe-item { display: flex; gap: 3px; align-items: center; }
    .fe-pick { flex: 1; text-align: left; font-size: 11px; padding: 3px 6px; border: 1px solid var(--line, #ddd); border-radius: 4px; background: none; color: inherit; cursor: pointer; }
    .fe-item.on .fe-pick { border-color: var(--accent); } .fe-pick span { color: var(--muted); } .fe-pick i { color: var(--accent); font-style: normal; }
    .fe-corners { display: grid; grid-template-columns: 22px 1fr 54px 22px 1fr 54px; gap: 3px; align-items: center; font-size: 11px; margin: 4px 0; }
    .fe-quick { display: flex; flex-wrap: wrap; gap: 3px; align-items: center; } .fe-quick input { width: 54px; } .fe-quick .btn { padding: 3px 6px; font-size: 11px; }`;
  document.head.appendChild(st);
}

register.sq({
  'Front editor': 'Redaktori i frontit', 'Edit this front': 'Ndrysho këtë front', 'Switch this front on': 'Aktivizo këtë front', 'Switch this front off (left out of the cut list)': 'Çaktivizo këtë front (del nga lista e prerjes)',
  door: 'derë', 'glass door': 'derë xhami', 'lift-up': 'ngritëse', drawer: 'sirtar', off: 'joaktiv', edited: 'ndryshuar', Width: 'Gjerësia', Height: 'Lartësia', 'Anchor X': 'Ankorimi X', 'Anchor Z': 'Ankorimi Z',
  left: 'majtas', centre: 'qendër', right: 'djathtas', bottom: 'poshtë', top: 'sipër', 'Set into the carcass': 'Fut në trup', square: 'katror', round: 'hark', chamfer: 'prerje', 'chamfer 45°': 'prerje 45°',
  'Radius / chamfer size': 'Rrezja / madhësia e prerjes', Top: 'Sipër', Left: 'Majtas', Right: 'Djathtas', Bottom: 'Poshtë', All: 'Të gjitha', None: 'Asnjë',
  'Corners + inset to all fronts': 'Këndet + futja te të gjitha frontet', 'Reset this front': 'Rikthe këtë front', 'Reset all fronts': 'Rikthe të gjitha frontet',
  'Door gaps & mounting': 'Fugat e dyerve & montimi', Fronts: 'Frontet', 'Overlay (in front of the carcass)': 'Mbivendosur (para trupit)', 'Inset (inside the opening)': 'Brenda hapjes',
  'Side gap': 'Fuga anësore', 'Between rows': 'Mes rreshtave', 'Side gap, one door': 'Fuga anësore, një derë', 'Outer gap, door pair': 'Fuga e jashtme, çift dyersh', 'Between doors': 'Mes dyerve',
  'Joint to neighbours': 'Fuga me fqinjët', 'Top gap': 'Fuga sipër', 'Bottom gap': 'Fuga poshtë', 'Left side (override)': 'Ana e majtë (e veçantë)', 'Right side (override)': 'Ana e djathtë (e veçantë)', rule: 'rregulli',
  'Standard 2/3': 'Standard 2/3', 'Tight 1.5/2': 'E ngushtë 1.5/2', 'Wide 3/4': 'E gjerë 3/4', 'Classic 4 mm doors': 'Klasike, dyer 4 mm', Row: 'Rreshti',
  'Gaps are limited to 0–30 mm.': 'Fugat kufizohen në 0–30 mm.', 'Apply to all units': 'Zbato te të gjithë elementet', 'Match neighbouring units': 'Përshtat me elementet fqinjë', 'Clear neighbour gaps': 'Hiq fugat e fqinjëve',
  "Copy this unit's gap rule and mounting to every unit": 'Kopjo rregullin e fugave dhe montimin te çdo element', 'Set the side gaps so neighbouring units meet with the joint gap': 'Vendos fugat anësore që elementet fqinjë të takohen me fugën e bashkimit',
  'Measured from the built fronts and checked against the rule to 0.1 mm. Gaps are 0–30 mm; every front stays at least 60 mm wide.': 'Matur nga frontet e ndërtuara dhe kontrolluar me rregullin në 0.1 mm. Fugat janë 0–30 mm; çdo front mbetet të paktën 60 mm i gjerë.',
  'Shift X': 'Zhvendos X', 'Shift Z': 'Zhvendos Z', 'Runner for this drawer': 'Shina për këtë sirtar', 'As the unit': 'Si elementi', Opening: 'Hapja', 'Hinged left': 'Mentesha majtas', 'Hinged right': 'Mentesha djathtas',
  'Fixed panel (no hinges)': 'Panel fiks (pa mentesha)', Hinges: 'Menteshat', auto: 'auto', 'Hinge for this door': 'Mentesha për këtë derë', 'Top hinge offset': 'Largësia e menteshës sipër', 'Bottom hinge offset': 'Largësia e menteshës poshtë',
  'Hinges to the whole row': 'Menteshat te i gjithë rreshti', 'Copy the hinge type, count and offsets to the other doors of this row': 'Kopjo llojin, numrin dhe largësitë e menteshave te dyert e tjera të rreshtit',
  'Handle placement': 'Vendosja e dorezës', 'Door handle position': 'Pozicioni i dorezës së derës', 'Opening edge': 'Ana e hapjes', Centre: 'Qendër', Orientation: 'Orientimi', Vertical: 'Vertikale', Horizontal: 'Horizontale',
  Rotation: 'Rrotullimi', 'Handle finish': 'Përfundimi i dorezës', 'Same as fronts': 'Si frontet', Length: 'Gjatësia', model: 'modeli', 'Offset from the edge': 'Largësia nga buza',
  'Length empty or 0 uses the model length; 90° / 270° turn the handle across. Drill spacing follows the length.': 'Gjatësia bosh ose 0 përdor gjatësinë e modelit; 90° / 270° e kthejnë dorezën tërthor. Distanca e vrimave ndjek gjatësinë.',
  'Select the unit whose gap rule you want to use.': 'Zgjidh elementin, rregullin e fugave të të cilit do ta përdorësh.',
});
