// Stair line across a run of units (STR-02 / STR-06). Select several units standing side by side
// (any type, same direction) and give one stair line: low / high end height over the whole run, the
// high side and a clearance. Every unit is cut under the same continuous line:
//   • under-stairs units take the line as their own two stair points (native build);
//   • every other unit becomes "Cut under a stair line" (type stairCut): it is built exactly as before
//     and then each part is clipped — fronts / backs to trapezoids, tops and rails to sloped strips
//     (true thickness t·√(1+a²)), sides and dividers bevelled under the top, shelves and bottoms
//     shortened to where they fit, parts fully above the line removed. Cut rows carry shape, angle,
//     edge heights and the polygon, like the under-stairs unit.
// The original unit is kept in the spec: "Back to the original unit" restores it (and "Cut again"
// re-applies the same line), so nothing is ever lost.

import { register, REGISTRY } from '../core/registry.js';
import { build as coreBuild } from '../core/cabinet.js';
import { clipBelow, shapeOf, polyArea, r1, DEG } from './partkit.js';

const TYPE = 'stairCut';
const SKIP = /^(Hardware|Handle|Hinge|Runner|Leg|Profile|LED|HangingRail|Lamp|Appliance)/;
const Y_ROLES = new Set(['Front', 'Back', 'EndPanel', 'Frame', 'Glass', 'GlassFrame', 'Kick', 'DrawerEnd']);
const X_ROLES = new Set(['SideLeft', 'SideRight', 'Divider', 'DrawerSide']);
const TOPS = new Set(['Top', 'Rail']);
const BOARD = new Set(['SideLeft', 'SideRight', 'Bottom', 'Top', 'Rail', 'Back', 'Shelf', 'FixedShelf', 'Divider', 'Front', 'Kick', 'EndPanel', 'Frame', 'Glass', 'DrawerSide', 'DrawerEnd', 'DrawerBase']);
const norm = (pts) => { const mx = Math.min(...pts.map((q) => q[0])), mz = Math.min(...pts.map((q) => q[1])); return pts.map((q) => [r1(q[0] - mx), r1(q[1] - mz)]); };

/**
 * Clip a build result under the line z = a·x + b (unit-local mm). Returns a new result; `S` = the
 * spec the parts were built with (edges, thicknesses).
 */
export function clipUnderLine(res, a, b, S, kit) {
  const line = (x) => a * x + b, t = Number(S.t) || 18, tv = t * Math.sqrt(1 + a * a);
  const angle = Math.atan(Math.abs(a)) / DEG, angTxt = `${r1(angle)}° from horizontal / ${r1(90 - angle)}° from square`;
  const changed = new Set(), removed = new Set(), out = [], newBoxes = [], newRows = [];
  const hasTop = res.prims.some((p) => p.t === 'box' && TOPS.has(p.role) && !p.pos && p.min[2] + p.size[2] > Math.min(line(p.min[0]), line(p.min[0] + p.size[0])) + 0.01);
  const under = (x) => line(x) - (hasTop ? tv : 0);   // underside of a sloped top
  const lo = (x0, x1) => Math.min(line(x0), line(x1)), hi = (x0, x1) => Math.max(line(x0), line(x1));
  const drop = (p) => { if (p.code) removed.add(p.code); };
  const edgesOf = (p) => {
    const isFront = ['Front', 'EndPanel', 'Frame'].includes(p.role), band = ['Back', 'DrawerBase', 'Glass'].includes(p.role) ? null : isFront ? S.edges?.front : S.edges?.body;
    let e = !band ? { L1: '-', L2: '-', W1: '-', W2: '-' } : isFront ? { L1: band, L2: band, W1: band, W2: band } : { L1: band, L2: '-', W1: '-', W2: '-' };
    if (S.overrides?.[p.code]?.edges) e = { ...e, ...S.overrides[p.code].edges };
    return e;
  };
  const prism = (p, pts, y, depth, cut) => {
    pts = pts.filter((q, i) => i === 0 || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 0.05);
    if (pts.length < 3 || polyArea(pts) < 1) { drop(p); return; }
    const xs = pts.map((q) => q[0]), zs = pts.map((q) => q[1]);
    const min = [Math.min(...xs), y, Math.min(...zs)], size = [Math.max(...xs) - min[0], depth, Math.max(...zs) - min[2]];
    const { t: _t, size: _s, min: _m, pos: _p, ...rest } = p;
    out.push({ ...rest, t: 'prism', pts: pts.map((q) => [r1(q[0]), r1(q[1])]), y, depth, min, size });
    changed.add(p.code);
    if (BOARD.has(p.role) && !p.noCut) {
      const [L, W] = [cut.L, cut.W].sort((m, n) => n - m);
      newRows.push({ code: p.code, name: p.label, role: p.role, L: r1(L), W: r1(W), T: r1(cut.T), qty: 1, mat: p.mat, edges: edgesOf(p), shape: cut.shape, note: cut.note, angle: r1(angle), polygon: cut.polygon, codes: [p.code] });
    }
  };
  for (const p of res.prims) {
    if (p.t === 'box' && !p.pos) {
      const x0 = p.min[0], x1 = x0 + p.size[0], z0 = p.min[2], z1 = z0 + p.size[2];
      if (z1 <= lo(x0, x1) + 0.01) { out.push(p); continue; }
      if (z0 >= hi(x0, x1) - 0.01) { drop(p); continue; }
      if (SKIP.test(p.role || '')) { out.push(p); continue; }
      const ax = Y_ROLES.has(p.role) ? 1 : X_ROLES.has(p.role) ? 0 : ['Shelf', 'FixedShelf', 'Bottom', 'Top', 'Rail', 'DrawerBase'].includes(p.role) ? 2 : p.size.indexOf(Math.min(...p.size));
      if (ax === 1) {
        const pts = clipBelow([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], line), shape = shapeOf(pts), hL = Math.min(z1, line(x0)) - z0, hR = Math.min(z1, line(x1)) - z0;
        prism(p, pts, p.min[1], p.size[1], { L: x1 - x0, W: Math.max(hL, hR), T: p.size[1], shape, polygon: norm(pts), note: `${shape === 'TRIANGLE' ? 'Triangle' : shape === 'RECT' ? 'Rectangle' : 'Trapezoid'} cut under the stair: W ${r1(x1 - x0)}, H left ${r1(Math.max(0, hL))} / H right ${r1(Math.max(0, hR))} mm, ${angTxt}` });
      } else if (ax === 0) {
        const pts = clipBelow([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], under), hA = Math.min(z1, under(x0)) - z0, hB = Math.min(z1, under(x1)) - z0;
        prism(p, pts, p.min[1], p.size[1], { L: Math.max(hA, hB), W: p.size[1], T: x1 - x0, shape: 'RECT_BEVEL', note: `Top edge bevel ${angTxt}; heights ${r1(hA)} / ${r1(hB)} mm` });
      } else if (TOPS.has(p.role)) {
        // sloped strip: top face on min(line, z1), underside offset by the vertical board thickness
        const xc = Math.abs(a) > 1e-9 ? (z1 - b) / a : null, xsUp = [x0, ...(xc != null && xc > x0 + 0.5 && xc < x1 - 0.5 ? [xc] : []), x1];
        const up = xsUp.map((x) => [x, Math.min(line(x), z1)]), th = p.size[2];
        const dn = up.slice().reverse().map(([x, z]) => [x, z - (line(x) < z1 - 0.01 ? th * Math.sqrt(1 + a * a) : th)]);
        const len = up.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - up[i][0], q[1] - up[i][1]), 0);
        prism(p, [...up, ...dn], p.min[1], p.size[1], { L: len, W: p.size[1], T: th, shape: 'SLOPED_STRIP', note: `Sloped ${p.role === 'Rail' ? 'rail' : 'top'} ${r1(len)} mm along the face; ends cut vertical (${r1(angle)}° from square)` });
      } else {
        // shelf / bottom: keep the part of its length that stays under the (top's underside) line
        let s0 = x0, s1 = x1;
        if (Math.abs(a) < 1e-9) { if (under(x0) < z1) { drop(p); continue; } }
        else { const xz = (z1 + (hasTop ? tv : 0) - b) / a; if (a > 0) s0 = Math.max(x0, xz); else s1 = Math.min(x1, xz); }
        if (s1 - s0 < 20) { drop(p); continue; }
        const q = { ...p, min: [s0, p.min[1], p.min[2]], size: [s1 - s0, p.size[1], p.size[2]] };
        out.push(q); newBoxes.push(q); changed.add(p.code);
      }
    } else if (p.t === 'prism') {
      if (Math.max(...p.pts.map((q) => q[1] - line(q[0]))) <= 0.01) { out.push(p); continue; }
      const pts = clipBelow(p.pts, line);
      prism(p, pts, p.y, p.depth, { L: (p.cut?.L ?? Math.max(...pts.map((q) => q[0])) - Math.min(...pts.map((q) => q[0]))), W: Math.max(...pts.map((q) => q[1])) - Math.min(...pts.map((q) => q[1])), T: p.cut?.T ?? p.depth, shape: shapeOf(pts), polygon: norm(pts), note: `${p.cut?.note ? p.cut.note + '; ' : ''}cut under the stair, ${angTxt}` });
    } else {
      // rotated boxes and round parts: kept when their lowest point is under the line
      const c = p.c || p.pos || p.min || [0, 0, 0], zl = p.t === 'box' ? (p.pos?.[2] ?? 0) + p.min[2] : c[2];
      if (zl >= line(c[0]) - 0.01) drop(p); else out.push(p);
    }
  }
  // cut list: rows of changed / removed parts are replaced
  const gone = new Set([...changed, ...removed]);
  const parts = [];
  for (const row of res.parts) {
    const codes = row.codes || (row.code ? [row.code] : []);
    const keep = codes.filter((c) => !gone.has(c));
    if (codes.length && !keep.length) continue;
    if (keep.length < codes.length) parts.push({ ...row, codes: keep, qty: Math.max(1, row.qty - (codes.length - keep.length)) });
    else parts.push(row);
  }
  parts.push(...kit.cutList(newBoxes, S), ...newRows);
  const boxes = out.filter((p) => p.t !== 'prism'), prs = out.filter((p) => p.t === 'prism');
  const bb = boxes.length ? kit.bounds(boxes) : { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const p of prs) for (let i = 0; i < 3; i++) { bb.min[i] = Math.min(bb.min[i], p.min[i]); bb.max[i] = Math.max(bb.max[i], p.min[i] + p.size[i]); }
  const movers = res.movers.filter((m) => out.some((p) => p.mover === m.id));
  const notes = [...(res.notes || []), `Cut under a stair line: ${r1(angle)}° · ${changed.size} part${changed.size === 1 ? '' : 's'} cut, ${removed.size} removed (heights ${r1(line(0))} → ${r1(line(Number(S.w) || 0))} mm at the unit ends).`];
  if (angle < 0.1) notes.push('The stair line is flat (< 0.1°).');
  if (angle > 89) notes.push('The stair line is steeper than 89° — check the heights.');
  return { ...res, prims: out, movers, parts, bbox: bb, notes };
}

function buildCut(S, kit) {
  const c = S.stairCut || {}, base = c.baseType && c.baseType !== TYPE ? c.baseType : 'base';
  const inner = { ...S, type: base };
  delete inner.stairCut;
  const ext = REGISTRY.cabinetTypes[base];
  const res = ext ? ext.build(inner, kit) : coreBuild(inner);
  if (!Number.isFinite(c.a) || !Number.isFinite(c.b)) return { ...res, notes: [...(res.notes || []), 'No stair line yet — select the units and use "Stair line across the selection".'] };
  return clipUnderLine(res, c.a, c.b, inner, kit);
}
register.cabinetType(TYPE, { label: 'Cut under a stair line', floor: true, build: buildCut });

// ------------------------------------------------------------------ the run

/** Units of the selection in the frame of the first one: [{ inst, def, x0, x1 }], plus skipped names. */
async function runOf(app, sel) {
  const { buildDef } = await import('../core/catalog.js');
  const M = app.model, first = sel[0], r0 = ((first.rot || 0) % 360 + 360) % 360, c = Math.cos(-r0 * DEG), s = Math.sin(-r0 * DEG);
  const units = [], skipped = [];
  for (const inst of sel) {
    const def = M.definitions.get(inst.defId);
    const rr = ((inst.rot || 0) % 360 + 360) % 360;
    if (def?.kind !== 'cabinet') { skipped.push(def?.label || 'item'); continue; }
    if (Math.min(Math.abs(rr - r0), 360 - Math.abs(rr - r0)) > 0.5) { skipped.push(`${def.label || def.name} (turned differently)`); continue; }
    const dx = inst.pos[0] - first.pos[0], dy = inst.pos[1] - first.pos[1], ox = dx * c - dy * s;
    const bb = buildDef(def, M.definitions.get.bind(M.definitions)).bbox;
    units.push({ inst, def, ox, x0: ox + Math.min(0, bb.min[0]), x1: ox + Math.max(Number(def.spec.w) || 0, bb.max[0]), top: inst.pos[2] + bb.max[2] });
  }
  return { units, skipped };
}
/** Local line of one unit (z = a·x + b from its origin) on the run line through (X0, z0) – (X1, z1) world. */
const localLine = (u, X0, X1, zA, zB) => { const k = (zB - zA) / (X1 - X0); return { a: k, b: zA + k * (u.ox - X0) - u.inst.pos[2] }; };

function readForm() {
  const v = (id) => document.querySelector(id)?.value;
  return { lo: Number(v('#sr-lo')), hi: Number(v('#sr-hi')), side: v('#sr-side') || 'right', clr: Math.max(0, Number(v('#sr-clr')) || 0) };
}
export async function applyRun(app, sel, f) {
  const { units, skipped } = await runOf(app, sel);
  if (!units.length) return app.toast('Select the units that stand under the stair.');
  if (!(f.hi > 0) || !(f.lo >= 0) || f.hi <= f.lo) return app.toast('The high end must be higher than the low end.');
  const X0 = Math.min(...units.map((u) => u.x0)), X1 = Math.max(...units.map((u) => u.x1));
  if (X1 - X0 < 1) return app.toast('The units have no width.');
  const [zA, zB] = (f.side === 'left' ? [f.hi, f.lo] : [f.lo, f.hi]).map((z) => z - f.clr);
  const M = app.model;
  M.op('Stair line across the selection', () => {
    for (const u of units) {
      const def = M.makeUnique(u.inst.id) || u.def, { a, b } = localLine(u, X0, X1, zA, zB);
      M.updateDefinition(def.id, (d) => {
        const s = d.spec, run = { lo: f.lo, hi: f.hi, side: f.side, clearance: f.clr, units: units.length };
        if (s.type === 'stairs') {
          const W = Number(s.w) || 0;
          Object.assign(s, { slopeMode: 'points', clearance: f.clr, line: { x1: 0, z1: r1(b + f.clr), x2: W, z2: r1(a * W + b + f.clr) }, stairRun: run });
        } else if (s.type === TYPE) Object.assign(s.stairCut, { a, b, run });
        else { s.stairCut = { baseType: s.type, a, b, run }; s.type = TYPE; }
      });
    }
  });
  const ang = Math.atan(Math.abs(zB - zA) / (X1 - X0)) / DEG;
  app.toast(`Stair line ${r1(ang)}° over ${Math.round(X1 - X0)} mm applied to ${units.length} unit${units.length > 1 ? 's' : ''}${skipped.length ? ` · skipped: ${skipped.join(', ')}` : ''}.`);
}
register.command('stair-run', (app) => applyRun(app, app.model.selected(), readForm()));
register.command('stair-reset', (app) => {
  const M = app.model, sel = M.selected();
  let n = 0;
  M.op('Back to the original unit', () => {
    for (const i of sel) {
      const d = M.definitions.get(i.defId);
      if (d?.spec?.type !== TYPE) continue;
      M.updateDefinition(d.id, (x) => { const c = x.spec.stairCut || {}; x.spec.type = c.baseType || 'base'; x.spec.stairCutPrev = c; delete x.spec.stairCut; });
      n++;
    }
  });
  app.toast(n ? `${n} unit${n > 1 ? 's' : ''} back to the original (the stair line is remembered: "Cut again").` : 'No unit cut under a stair line is selected.');
});
register.command('stair-again', (app) => {
  const M = app.model;
  let n = 0;
  M.op('Cut under the stair line again', () => {
    for (const i of M.selected()) {
      const d = M.definitions.get(i.defId), p = d?.spec?.stairCutPrev;
      if (!p || d.spec.type === TYPE) continue;
      M.updateDefinition(d.id, (x) => { x.spec.stairCut = { ...p, baseType: x.spec.type }; x.spec.type = TYPE; delete x.spec.stairCutPrev; });
      n++;
    }
  });
  if (!n) app.toast('Nothing to cut again.');
});

const form = (sel, model) => {
  const tops = [], ws = [];
  for (const i of sel || []) { const d = model?.definitions.get(i.defId); if (d?.kind === 'cabinet') { tops.push((i.pos?.[2] || 0) + (Number(d.spec.h) || 0) + (Number(d.spec.plinth) || 0)); ws.push(Number(d.spec.w) || 0); } }
  const H = Math.round(Math.max(900, ...tops)), lo = Math.round(Math.min(500, Math.max(0.45 * H, 150)));
  const prev = (sel || []).map((i) => model?.definitions.get(i.defId)?.spec).map((s) => s?.stairCut?.run || s?.stairRun).find(Boolean);
  const n = (id, l, v) => `<label class="f"><span>${l}</span><input type="number" id="${id}" value="${v}"/></label>`;
  return `<div class="fields">${n('sr-lo', 'Low end height', prev?.lo ?? lo)}${n('sr-hi', 'High end height', prev?.hi ?? H)}
    <label class="f"><span>High side</span><select id="sr-side"><option value="right" ${prev?.side !== 'left' ? 'selected' : ''}>Right</option><option value="left" ${prev?.side === 'left' ? 'selected' : ''}>Left</option></select></label>${n('sr-clr', 'Clearance under the stair', prev?.clearance ?? 10)}</div>
    <p class="hint">Heights from the floor at the two ends of the selected run (${ws.length} unit${ws.length === 1 ? '' : 's'}, ${Math.round(ws.reduce((a, b) => a + b, 0))} mm). One continuous line cuts every unit; the original units are kept.</p>
    <div class="btn-row"><button class="btn primary" data-act="stair-run">Cut under the stair line</button></div>`;
};
register.inspector({
  id: 'stair-run-multi', title: 'Under a stair line', kinds: ['multi'],
  applies: (s, d, sel) => sel?.length > 1 && sel.some((i) => globalThis.app?.model.definitions.get(i.defId)?.kind === 'cabinet'),
  html: (s, h) => form(h.selection, h.model || globalThis.app?.model),
});
register.inspector({
  id: 'stair-run', title: 'Under a stair line', applies: (s) => s.type !== 'stairs',
  html(s) {
    const A = globalThis.app, sel = A?.model?.selected?.() || [];
    if (s.type === TYPE) {
      const c = s.stairCut || {}, ang = Math.atan(Math.abs(c.a || 0)) / DEG;
      return `<p class="hint">This ${REGISTRY.cabinetTypes[c.baseType]?.label || c.baseType || 'unit'} is cut under a stair line of ${r1(ang)}°${c.run ? ` (run ${c.run.lo} → ${c.run.hi} mm, high ${c.run.side === 'left' ? 'left' : 'right'}, clearance ${c.run.clearance})` : ''}. To change its interior, go back to the original, edit, then cut again.</p>
        ${form(sel, A?.model)}<div class="btn-row"><button class="btn" data-act="stair-reset">Back to the original unit</button></div>`;
    }
    return (s.stairCutPrev ? '<div class="btn-row"><button class="btn primary" data-act="stair-again">Cut again under the same line</button></div>' : '') + form(sel, A?.model);
  },
});

register.sq({
  'Cut under a stair line': 'Prerë nën linjën e shkallës', 'Under a stair line': 'Nën linjën e shkallës', 'Low end height': 'Lartësia e anës së ulët', 'High end height': 'Lartësia e anës së lartë',
  'High side': 'Ana e lartë', Right: 'Djathtas', Left: 'Majtas', 'Clearance under the stair': 'Hapësira nën shkallë', 'Cut under the stair line': 'Prije nën linjën e shkallës',
  'Back to the original unit': 'Kthehu te elementi origjinal', 'Cut again under the same line': 'Prije sërish nën të njëjtën linjë',
  'Select the units that stand under the stair.': 'Zgjidh elementet që qëndrojnë nën shkallë.', 'The high end must be higher than the low end.': 'Ana e lartë duhet të jetë më e lartë se ana e ulët.',
  'Nothing to cut again.': 'Asgjë për t’u prerë sërish.', 'No unit cut under a stair line is selected.': 'Nuk është zgjedhur asnjë element i prerë nën linjën e shkallës.',
});
