// Appliance awareness: what each appliance needs, and planning checks that read the model like a kitchen fitter.
//   • APPLIANCES: size (from the model), door swing, ventilation and services (socket, water) per family.
//   • Rules — pure functions over the model and a geometry helper, each returning [{ rule, severity, text, ids, fix? }]:
//       hob to a side wall or tall unit ≥ 300 mm · hob to extractor 650–750 mm (and centred) · dishwasher next to the
//       sink · fridge door clearance in front · an oven at eye level only inside a tall unit.
//   • Shown as a badge in the status bar ("2 checks": click steps through them and selects the items), an inspector
//     section "Checks" on the items involved (with the quick fix where it is mechanical: move the extractor to
//     700 mm, centre it, move the hob away from the wall) and a "Checks" report tab.

import { register, REGISTRY } from '../core/registry.js';
import { wallFrame } from '../core/room.js';
import { boxCorners } from '../view/inference.js';

let APP = null, CAT = null;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const R1 = (v) => Math.round(v * 10) / 10;
const DEG = Math.PI / 180;

/** What an appliance needs, per family (size comes from the model: w, h, d of its box). */
export const APPLIANCES = {
  hob: { label: 'Hob', needs: ['socket'], ventilation: { top: 650 }, swing: null },
  hood: { label: 'Extractor', needs: ['socket'], ventilation: { top: 0 }, swing: null },
  oven: { label: 'Oven', needs: ['socket'], ventilation: { back: 20 }, swing: 'down' },
  micro: { label: 'Microwave', needs: ['socket'], ventilation: { top: 50 }, swing: 'side' },
  fridge: { label: 'Fridge', needs: ['socket'], ventilation: { top: 50, back: 25 }, swing: 'side' },
  sink60: { label: 'Sink', needs: ['water'], swing: null }, sink80: { label: 'Sink', needs: ['water'], swing: null },
  dishwasher: { label: 'Dishwasher', needs: ['water', 'socket'], ventilation: {}, swing: 'down' },
};
/** { family, label, w, h, d, swing, ventilation, needs } of an appliance instance, or null. */
export function applianceOf(model, inst, bbox) {
  const d = model.definitions.get(inst?.defId);
  if (!d) return null;
  const fam = d.kind === 'accessory' ? d.spec.family : isDishwasher(d) ? 'dishwasher' : isFridgeHousing(d) ? 'fridge' : null;
  const A = APPLIANCES[fam];
  if (!A || !bbox) return null;
  return { family: fam, ...A, w: R1(bbox.max[0] - bbox.min[0]), h: R1(bbox.max[2] - bbox.min[2]), d: R1(bbox.max[1] - bbox.min[1]) };
}
const isDishwasher = (d) => d?.kind === 'cabinet' && (d.spec.zones || []).some((z) => z.inner === 'dishwasher');
const isFridgeHousing = (d) => d?.kind === 'cabinet' && (d.spec.zones || []).some((z) => z.inner === 'fridge');
const isSinkUnit = (d) => (d?.kind === 'cabinet' && d.spec.type === 'sink') || (d?.kind === 'accessory' && /^sink/.test(d.spec.family));
const isTall = (d) => d?.kind === 'cabinet' && (['tall', 'wardrobe'].includes(d.spec.type) || (d.spec.h >= 1400 && d.spec.type !== 'wall'));
const fam = (d) => (d?.kind === 'accessory' ? d.spec.family : null);

// ---------------------------------------------------------------- geometry
/** Geometry of the placed items: { list: [{ id, def, inst, bb, foot (4 plan corners), z0, z1, U }] }. */
export function geometry(model, bboxOf) {
  const list = [];
  for (const inst of model.instances.values()) {
    const def = model.definitions.get(inst.defId);
    if (!def || inst.hidden || def.staging) continue;
    const bb = bboxOf(inst);
    if (!bb) continue;
    const c = boxCorners(bb, inst.pos, inst.rot);
    list.push({ id: inst.id, def, inst, bb, foot: c.slice(0, 4).map((p) => [p[0], p[1]]), z0: inst.pos[2] + bb.min[2], z1: inst.pos[2] + bb.max[2], U: [Math.cos(inst.rot * DEG), Math.sin(inst.rot * DEG)] });
  }
  return { list, byId: new Map(list.map((g) => [g.id, g])) };
}
const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
const edges = (poly) => poly.map((p, i) => [p, poly[(i + 1) % poly.length]]);
const inPoly = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
/** Smallest plan distance between two footprints (0 when they overlap). */
export function footDist(A, B) {
  if (A.some((p) => inPoly(p, B)) || B.some((p) => inPoly(p, A))) return 0;
  let m = Infinity;
  for (const p of A) for (const [a, b] of edges(B)) m = Math.min(m, segDist(p, a, b));
  for (const p of B) for (const [a, b] of edges(A)) m = Math.min(m, segDist(p, a, b));
  return m;
}
const centre = (foot) => [foot.reduce((s, p) => s + p[0], 0) / foot.length, foot.reduce((s, p) => s + p[1], 0) / foot.length];

// ---------------------------------------------------------------- rules (pure: model + geometry → findings)
export const RULES = {
  /** Hob: at least 300 mm from a side wall or a tall unit beside it. */
  hobSide(model, G) {
    const out = [];
    for (const h of G.list.filter((g) => fam(g.def) === 'hob')) {
      let worst = null;
      for (const w of model.room.walls || []) {
        const f = wallFrame(w);
        if (Math.abs(f.u[0] * h.U[0] + f.u[1] * h.U[1]) > 0.3) continue; // the wall behind the hob runs along it
        const d = Math.min(...h.foot.map((p) => segDist(p, w.a, w.b)));
        const side = Math.sign((((w.a[0] + w.b[0]) / 2 - centre(h.foot)[0]) * h.U[0]) + (((w.a[1] + w.b[1]) / 2 - centre(h.foot)[1]) * h.U[1])) || 1;
        if (d < 300 && (!worst || d < worst.d)) worst = { d, side, what: 'wall', ids: [h.id] };
      }
      for (const t of G.list.filter((g) => isTall(g.def))) {
        const d = footDist(h.foot, t.foot);
        const tc = centre(t.foot), hc = centre(h.foot), side = Math.sign((tc[0] - hc[0]) * h.U[0] + (tc[1] - hc[1]) * h.U[1]) || 1;
        if (d < 300 && (!worst || d < worst.d)) worst = { d, side, what: 'tall unit', ids: [h.id, t.id] };
      }
      if (worst) {
        const move = R1(300 - worst.d);
        out.push({ rule: 'hobSide', severity: 'warn', ids: worst.ids, text: `Hob ${Math.round(worst.d)} mm from a ${worst.what}: keep at least 300 mm for pans and heat.`,
          fix: { label: `Move the hob ${Math.round(move)} mm away`, run: (M) => M.updateInstance(h.id, (i) => { i.pos = [R1(i.pos[0] - h.U[0] * worst.side * move), R1(i.pos[1] - h.U[1] * worst.side * move), i.pos[2]]; }) } });
      }
    }
    return out;
  },
  /** Extractor 650–750 mm above the hob and centred over it; a hob without one is noted. */
  hobHood(model, G) {
    const out = [];
    const hoods = G.list.filter((g) => fam(g.def) === 'hood');
    for (const h of G.list.filter((g) => fam(g.def) === 'hob')) {
      const hc = centre(h.foot);
      const over = hoods.filter((x) => footDist(h.foot, x.foot) < 1 || Math.hypot(centre(x.foot)[0] - hc[0], centre(x.foot)[1] - hc[1]) < 400).sort((a, b) => a.z0 - b.z0)[0];
      if (!over) { out.push({ rule: 'hobHood', severity: 'info', ids: [h.id], text: 'No extractor above this hob.' }); continue; }
      const gap = over.z0 - h.z1;
      if (gap < 650 || gap > 750) {
        const dz = R1(700 - gap);
        out.push({ rule: 'hobHood', severity: 'warn', ids: [h.id, over.id], text: `Extractor ${Math.round(gap)} mm above the hob: fit it 650–750 mm above (${gap < 650 ? 'too low: fire risk' : 'too high: it draws poorly'}).`,
          fix: { label: 'Move extractor to 700 mm', run: (M) => M.updateInstance(over.id, (i) => { i.pos = [i.pos[0], i.pos[1], R1(i.pos[2] + dz)]; }) } });
      }
      const oc = centre(over.foot), off = (oc[0] - hc[0]) * h.U[0] + (oc[1] - hc[1]) * h.U[1];
      if (Math.abs(off) > 40) out.push({ rule: 'hobHood', severity: 'info', ids: [h.id, over.id], text: `Extractor ${Math.round(Math.abs(off))} mm off the hob's centre.`,
        fix: { label: 'Centre the extractor over the hob', run: (M) => M.updateInstance(over.id, (i) => { i.pos = [R1(i.pos[0] - h.U[0] * off), R1(i.pos[1] - h.U[1] * off), i.pos[2]]; }) } });
    }
    return out;
  },
  /** Dishwasher next to the sink (water and drain): at most one narrow unit between them. */
  dishwasherSink(model, G) {
    const out = [];
    const sinks = G.list.filter((g) => isSinkUnit(g.def));
    for (const dw of G.list.filter((g) => isDishwasher(g.def))) {
      if (!sinks.length) { out.push({ rule: 'dishwasherSink', severity: 'warn', ids: [dw.id], text: 'Dishwasher without a sink in the kitchen.' }); continue; }
      const near = Math.min(...sinks.map((s) => footDist(dw.foot, s.foot)));
      if (near > 320) out.push({ rule: 'dishwasherSink', severity: 'warn', ids: [dw.id, ...sinks.map((s) => s.id).slice(0, 1)], text: `Dishwasher ${Math.round(near)} mm from the sink: put it next to the sink for the water and drain.` });
    }
    return out;
  },
  /** Fridge doors need their own width free in front (a freestanding fridge or a fridge housing). */
  fridgeDoor(model, G) {
    const out = [];
    for (const f of G.list.filter((g) => fam(g.def) === 'fridge' || isFridgeHousing(g.def))) {
      const r = f.inst.rot * DEG, V = [-Math.sin(r), Math.cos(r)]; // local +y (back); the door opens to −y
      const w = f.bb.max[0] - f.bb.min[0], doorW = fam(f.def) === 'fridge' && w > 800 ? w / 2 : w;
      // the swing zone in front of the doors, inset 10 mm at the sides and starting 25 mm out (neighbouring fronts stay out)
      const U = f.U, o = f.foot[0], A = (u, t) => [o[0] + U[0] * u - V[0] * t, o[1] + U[1] * u - V[1] * t];
      const zone = [A(10, 25), A(w - 10, 25), A(w - 10, doorW), A(10, doorW)];
      const hit = G.list.filter((g) => g.id !== f.id && g.z0 < f.z1 && g.z1 > 100 && !['socket', 'pendant', 'rug', 'hood'].includes(fam(g.def)) && footDist(zone, g.foot) === 0);
      if (hit.length) out.push({ rule: 'fridgeDoor', severity: 'warn', ids: [f.id, ...hit.map((g) => g.id)], text: `The fridge door needs ${Math.round(doorW)} mm free in front: ${hit.length} item${hit.length > 1 ? 's' : ''} in the way.` });
      for (const w of model.room.walls || []) {
        const fw = wallFrame(w);
        if (Math.abs(fw.u[0] * Math.cos(r) + fw.u[1] * Math.sin(r)) > 0.3) continue;
        const d = Math.min(...f.foot.map((p) => segDist(p, w.a, w.b)));
        if (d < 50) { out.push({ rule: 'fridgeDoor', severity: 'info', ids: [f.id], text: `Fridge ${Math.round(d)} mm from a side wall: a door hinged on that side opens only to 90°, so drawers may not come out.` }); break; }
      }
    }
    return out;
  },
  /** An oven at eye level belongs inside a tall unit. */
  ovenHeight(model, G) {
    const out = [];
    const talls = G.list.filter((g) => isTall(g.def));
    for (const o of G.list.filter((g) => fam(g.def) === 'oven' && g.z0 > 600)) {
      if (talls.some((t) => footDist(o.foot, t.foot) === 0)) continue;
      out.push({ rule: 'ovenHeight', severity: 'warn', ids: [o.id], text: `Oven at ${Math.round(o.z0)} mm: an oven at eye level must sit in a tall unit (oven tower).` });
    }
    return out;
  },
};

/** Every finding for the model (rules can be added by other modules: REGISTRY.applianceRules). */
export function checksOf(model, bboxOf) {
  const G = geometry(model, bboxOf), out = [];
  for (const [k, fn] of Object.entries({ ...RULES, ...(REGISTRY.applianceRules || {}) })) {
    try { out.push(...fn(model, G)); } catch (e) { console.error(`Check ${k} failed:`, e); }
  }
  return out.sort((a, b) => (a.severity === 'warn' ? 0 : 1) - (b.severity === 'warn' ? 0 : 1));
}
const bboxFor = (app) => (inst) => app.viewer.objects.get(inst.id)?.userData.bbox || (CAT ? CAT.buildDef(app.model.definitions.get(inst.defId), (id) => app.model.definitions.get(id)).bbox : null);

// ---------------------------------------------------------------- interface
const state = { list: [], k: -1 };
function update(app) {
  state.list = checksOf(app.model, bboxFor(app));
  const n = state.list.filter((c) => c.severity === 'warn').length, pill = document.querySelector('#status-checks');
  if (pill) {
    pill.hidden = !state.list.length;
    pill.className = `status-checks ${n ? 'warn' : 'info'}`;
    pill.textContent = n ? `⚠ ${n} check${n > 1 ? 's' : ''}` : `${state.list.length} note${state.list.length > 1 ? 's' : ''}`;
    pill.title = state.list.map((c) => `${c.severity === 'warn' ? '⚠' : 'ℹ'} ${c.text}`).join('\n') + '\nClick: select the items, one check after another.';
  }
  app.checks = state.list;
}
function runFix(app, c) {
  if (!c?.fix) return;
  app.model.op(c.fix.label, () => c.fix.run(app.model));
  app.toast(`${c.fix.label} — done.`);
}
function checksHTML(list, withFix = true) {
  if (!list.length) return '<p class="hint">✓ No checks.</p>';
  return `<ul class="check-list">${list.map((c, k) => `<li class="${c.severity}"><span>${c.severity === 'warn' ? '⚠' : 'ℹ'} ${esc(c.text)}</span>${withFix && c.fix ? `<button class="btn" data-check-fix="${k}">${esc(c.fix.label)}</button>` : ''}<button class="btn ghost" data-check-sel="${k}">Show</button></li>`).join('')}</ul>`;
}

register.inspector({
  id: 'checks', title: 'Checks', kinds: ['accessory', 'cabinet'],
  applies: (spec, def) => !!APP && !!def && (APPLIANCES[def.spec?.family] || isDishwasher(def) || isFridgeHousing(def) || isTall(def) || isSinkUnit(def)),
  html: (spec, h) => {
    const inst = h.inst || APP.model.selected()[0];
    const mine = state.list.filter((c) => c.ids.includes(inst?.id));
    APP._inspChecks = mine;
    return checksHTML(mine).replace(/data-check-(fix|sel)="(\d+)"/g, 'data-insp-check-$1="$2"');
  },
});
register.reportTab({
  id: 'checks', label: 'Checks',
  html: () => (APP ? `<p class="hint">Planning checks: clearances, extractor height, dishwasher by the sink, fridge doors, oven height. Fixes run as one undo step each.</p>${checksHTML(state.list)}` : ''),
});

(REGISTRY.onStart ||= []).push((app) => {
  APP = app;
  import('../core/catalog.js').then((m) => { CAT = m; update(app); }).catch(() => {});
  const pill = document.createElement('button');
  pill.id = 'status-checks';
  pill.hidden = true;
  (document.querySelector('#status-price') || document.querySelector('#status-meta'))?.after(pill);
  pill.onclick = () => {
    if (!state.list.length) return;
    state.k = (state.k + 1) % state.list.length;
    const c = state.list[state.k];
    app.model.select(c.ids.filter((id) => app.model.instances.has(id)));
    app.status(`${state.k + 1}/${state.list.length} · ${c.text}`);
  };
  let t = 0;
  app.model.on((type) => { if (type === 'selection') return; clearTimeout(t); t = setTimeout(() => { update(app); if (app.model.selection.size) app.ui?.renderInspector(); }, 120); });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-check-fix],[data-check-sel],[data-insp-check-fix],[data-insp-check-sel]');
    if (!b) return;
    const insp = 'inspCheckFix' in b.dataset || 'inspCheckSel' in b.dataset;
    const list = insp ? app._inspChecks || [] : state.list;
    const c = list[Number(b.dataset.checkFix ?? b.dataset.checkSel ?? b.dataset.inspCheckFix ?? b.dataset.inspCheckSel)];
    if (!c) return;
    if (b.dataset.checkFix != null || b.dataset.inspCheckFix != null) { runFix(app, c); if (!insp) setTimeout(() => app.openReports?.('checks'), 200); }
    else app.model.select(c.ids.filter((id) => app.model.instances.has(id)));
  });
  update(app);
  const css = document.createElement('style');
  css.textContent = `
    .status-checks { border: 0; font: 600 11.5px var(--mono); padding: 3px 9px; border-radius: 999px; cursor: pointer; white-space: nowrap; }
    .status-checks.warn { background: var(--warn-soft); color: var(--warn); }
    .status-checks.info { background: var(--panel-2); color: var(--muted); }
    .check-list { list-style: none; margin: 0; padding: 0; }
    .check-list li { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 6px 0; border-bottom: 1px solid var(--line); font-size: 12px; }
    .check-list li span { flex: 1 1 200px; }
    .check-list li.warn span { color: var(--warn); }`;
  document.head.appendChild(css);
});

register.sq({
  Checks: 'Kontrollet', Show: 'Shfaq', '✓ No checks.': '✓ Asnjë kontroll.', 'No extractor above this hob.': 'Asnjë aspirator mbi këtë pllakë gatimi.',
  'Move extractor to 700 mm': 'Lëvize aspiratorin në 700 mm', 'Centre the extractor over the hob': 'Qendërzo aspiratorin mbi pllakën e gatimit',
  'Dishwasher without a sink in the kitchen.': 'Pjatalarëse pa lavapjatë në kuzhinë.',
  'Planning checks: clearances, extractor height, dishwasher by the sink, fridge doors, oven height. Fixes run as one undo step each.': 'Kontrollet e planifikimit: hapësirat, lartësia e aspiratorit, pjatalarësja pranë lavapjatës, dyert e frigoriferit, lartësia e furrës. Çdo rregullim është një hap zhbërjeje.',
});
