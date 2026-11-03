// Under-stairs unit: a carcass whose top follows the stair line. The line comes from the two end
// heights (low/high side) or from two points measured on the stair (minus a clearance). Every panel
// is clipped to it: a sloped top strip with vertical ends, sides and dividers bevelled along the
// underside, a trapezoid back and trapezoid doors. "Step" mode builds stepped tops with risers.
// Each angled part carries its production data (shape, angle, edge heights, polygon) in the cut list.

import { register } from '../core/registry.js';
import { defaultSpec } from '../core/cabinet.js';
import { maker, clamp, num, nameOf, hingesFor, clipBelow, shapeOf, polyArea, r1, HINGES, DEG } from './partkit.js';

const TYPE = 'stairs';

/** Unit heights at x = 0 and x = W (carcass, above the plinth), the slope and its angle. */
export function stairLine(S) {
  const W = clamp(num(S.w, 1800), 300, 6000), t = clamp(num(S.t, 18), 6, 40), z0 = Math.max(0, num(S.plinth, 0));
  let h0, h1;
  if (S.slopeMode === 'points' && S.line) {
    const { x1, z1, x2, z2 } = S.line, c = Math.max(0, num(S.clearance, 10));
    if (Math.abs(num(x2, 0) - num(x1, 0)) >= 0.5) {
      const a = (num(z2, 0) - num(z1, 0)) / (num(x2, 0) - num(x1, 0));
      const at = (x) => num(z1, 0) + a * (x - num(x1, 0)) - c - z0;
      h0 = at(0); h1 = at(W);
    }
  }
  if (h0 === undefined) {
    const hi = num(S.h, 2000), lo = num(S.hLow, 600);
    [h0, h1] = S.highSide === 'left' ? [hi, lo] : [lo, hi];
  }
  const hmax = Math.max(h0, h1);
  const lo = clamp(Math.min(h0, h1), 4 * t, Math.max(4 * t, hmax - 3 * t));
  if (h0 < h1) h0 = lo; else h1 = lo;
  const a = (h1 - h0) / W;
  return { W, t, z0, h0, h1, a, angle: Math.atan(Math.abs(a)) / DEG, run: W, rise: Math.abs(h1 - h0), slopeLen: Math.hypot(W, h1 - h0), top: (x) => z0 + h0 + a * x };
}

function buildStairs(S, kit) {
  const K = maker(S, kit);
  const Ln = stairLine(S);
  const { W, t, z0, a, angle, top } = Ln;
  const D = clamp(num(S.d, 600), 200, 1200), bt = clamp(num(S.bt, 8), 3, 18), ft = num(S.ft, 18);
  const g = S.gaps || { side: 2, top: 2, bottom: 2, between: 3 };
  const M = S.mat, step = S.mode === 'step';
  const yF0 = -(ft + 2), yF1 = -2;
  const highRight = Ln.h1 >= Ln.h0;
  if (angle < 0.1) K.note('The slope is flat (< 0.1°) — a normal unit would do.');
  if (angle > 89) K.note('The slope is steeper than 89° — check the heights.');
  const tv = t * Math.sqrt(1 + a * a);           // vertical thickness of the sloped top (true thickness = t)
  const u = (x) => top(x) - tv;                  // underside of the top
  const angTxt = `${r1(angle)}° from horizontal / ${r1(90 - angle)}° from square`;

  // ---- divisions: compartments follow the doors (slope) or the steps
  const nSteps = clamp(Math.round(num(S.steps, 4)), 2, 10);
  const nDoors = step ? nSteps : clamp(Math.round(num(S.doorsN, 3)), 1, 8);
  const split = step || S.split !== 'none';
  const joints = split ? Array.from({ length: nDoors - 1 }, (_, i) => ((i + 1) * W) / nDoors) : [];
  const stepH = (i) => Ln.h0 + (Ln.h1 - Ln.h0) * ((i + 0.5) / nSteps);   // step top (above the plinth)

  // ---- carcass
  K.box('BOTTOM', 'Bottom', 'Bottom', [t, 0, z0], [W - t, D, z0 + t], M.body);
  const bevelPanel = (code, label, role, xa, xb, zTopA, zTopB) => {
    const pts = [[xa, z0], [xb, z0], [xb, zTopB], [xa, zTopA]];
    const hA = zTopA - z0, hB = zTopB - z0;
    return K.prism(code, label, role, pts, 0, D, M.body, {
      L: Math.max(hA, hB), W: D, T: xb - xa, shape: Math.abs(hA - hB) < 0.2 ? 'RECT' : 'RECT_BEVEL', angle: r1(angle),
      note: Math.abs(hA - hB) < 0.2 ? '' : `Top edge bevel ${angTxt}; heights ${r1(hA)} / ${r1(hB)} mm`,
    });
  };
  if (!step) {
    bevelPanel('SIDE-L', 'Left side', 'SideLeft', 0, t, u(0), u(t));
    bevelPanel('SIDE-R', 'Right side', 'SideRight', W - t, W, u(W - t), u(W));
    joints.forEach((x, i) => bevelPanel(`DIV-${i + 1}`, `Divider ${i + 1}`, 'Divider', x - t / 2, x + t / 2, u(x - t / 2), u(x + t / 2)));
    // sloped top strip, ends cut vertical
    const pts = [[0, u(0)], [W, u(W)], [W, top(W)], [0, top(0)]];
    K.prism('TOP-SLOPE', 'Sloped top', 'Top', pts, 0, D, M.body, {
      L: Ln.slopeLen, W: D, T: t, shape: 'SLOPED_STRIP', angle: r1(angle),
      note: `Sloped top ${r1(Ln.slopeLen)} mm along the face; both ends cut vertical (${r1(angle)}° from square)`,
    });
    // trapezoid back behind the carcass
    const bp = [[0, z0], [W, z0], [W, top(W)], [0, top(0)]];
    K.prism('BACK-TRAP', 'Back panel (trapezoid)', 'Back', bp, D, bt, M.back, {
      L: W, W: Math.max(top(0), top(W)) - z0, T: bt, shape: 'TRAPEZOID', angle: r1(angle), polygon: norm(bp),
      note: `Trapezoid: H left ${r1(top(0) - z0)} / H right ${r1(top(W) - z0)} mm, sloped edge ${r1(Ln.slopeLen)} mm, ${angTxt}`,
    });
  } else {
    // stepped: horizontal step tops, risers between steps (under the higher top), lower tops butt the riser
    const hs = Array.from({ length: nSteps }, (_, i) => stepH(i));
    K.box('SIDE-L', 'Left side', 'SideLeft', [0, 0, z0], [t, D, z0 + hs[0] - t], M.body);
    K.box('SIDE-R', 'Right side', 'SideRight', [W - t, 0, z0], [W, D, z0 + hs[nSteps - 1] - t], M.body);
    const xs = [0, ...joints, W];
    for (let i = 0; i < nSteps; i++) {
      const xl = i === 0 ? 0 : hs[i] > hs[i - 1] ? xs[i] - t / 2 : xs[i] + t / 2;
      const xr = i === nSteps - 1 ? W : hs[i] > hs[i + 1] ? xs[i + 1] + t / 2 : xs[i + 1] - t / 2;
      K.box(`STEP-TOP-${i + 1}`, `Step top ${i + 1}`, 'Top', [xl, 0, z0 + hs[i] - t], [xr, D, z0 + hs[i]], M.body);
      if (i < nSteps - 1) {
        const x = xs[i + 1];
        K.box(`RISER-${i + 1}`, `Step riser ${i + 1}`, 'Divider', [x - t / 2, 0, z0 + t], [x + t / 2, D, z0 + Math.max(hs[i], hs[i + 1]) - t], M.body);
      }
    }
    const bp = [[0, z0], [W, z0]];
    for (let i = nSteps - 1; i >= 0; i--) { bp.push([xs[i + 1], z0 + hs[i]]); bp.push([xs[i], z0 + hs[i]]); }
    K.prism('BACK-STEP', 'Back panel (stepped)', 'Back', bp, D, bt, M.back, {
      L: W, W: Math.max(...hs), T: bt, shape: 'POLYGON', polygon: norm(bp), note: `Stepped outline: ${nSteps} steps of ${r1(W / nSteps)} mm, heights ${hs.map((v) => Math.round(v)).join(' / ')} mm`,
    });
    K.note(`Stepped top: ${nSteps} steps of ${r1(W / nSteps)} mm.`);
  }
  K.legs(0, W, 0, D, z0, true);

  // ---- shelves per compartment, always below the compartment's lowest underside
  const xs = [0, ...joints, W];
  let pins = 0;
  for (let c = 0; c < xs.length - 1; c++) {
    const xa = xs[c] + (c === 0 ? t : t / 2), xb = xs[c + 1] - (c === xs.length - 2 ? t : t / 2);
    if (!split && c > 0) break;
    const ceil = step ? z0 + stepH(c) - t : Math.min(u(xa), u(xb));
    const n = clamp(Math.round(num(S.shelves, 1)), 0, 8), clear = ceil - (z0 + t);
    const sp = (clear - n * t) / (n + 1);
    if (n && sp < 150) continue;
    for (let i = 0; i < n; i++) {
      const z = z0 + t + (i + 1) * sp + i * t;
      K.box(`SHELF-${c + 1}-${i + 1}`, `Shelf ${c + 1}.${i + 1}`, 'Shelf', [xa + 0.5, 0, z], [xb - 0.5, D - 10, z + t], M.body);
      pins += 4;
    }
  }
  if (pins) K.hw('SP-PIN', 'Shelf support pin', pins);

  // ---- doors: trapezoids under the slope (rectangles per step), hinged on their higher edge
  let hinges = 0;
  const seg = W / nDoors;
  for (let i = 0; i < nDoors; i++) {
    const x0 = i === 0 ? g.side : i * seg + g.between / 2, x1 = i === nDoors - 1 ? W - g.side : (i + 1) * seg - g.between / 2;
    const zb = z0 + g.bottom, code = `DOOR-${i + 1}`, mId = `M${code}`;
    let pts;
    if (step) {
      const zt = z0 + stepH(i) - g.top;
      pts = [[x0, zb], [x1, zb], [x1, zt], [x0, zt]];
      K.box(code, `Door ${i + 1}`, 'Front', [x0, yF0, zb], [x1, yF1, zt], M.front, { tag: 'Fronts', mover: mId });
    } else {
      pts = clipBelow([[x0, zb], [x1, zb], [x1, z0 + 1e5], [x0, z0 + 1e5]], (x) => top(x) - g.top);
      if (polyArea(pts) < 1) continue;
      const hL = top(x0) - g.top - zb, hR = top(x1) - g.top - zb;
      if (Math.min(hL, hR) < 100) K.note(`Door ${i + 1}: low edge only ${Math.max(0, Math.round(Math.min(hL, hR)))} mm — consider fewer doors or a fixed panel.`);
      K.prism(code, `Door ${i + 1}`, 'Front', pts, yF0, ft, M.front, {
        L: x1 - x0, W: Math.max(hL, hR), T: ft, shape: shapeOf(pts), angle: r1(angle), polygon: norm(pts),
        note: `${shapeOf(pts) === 'TRIANGLE' ? 'Triangle' : 'Trapezoid'} door: W ${r1(x1 - x0)}, H left ${r1(Math.max(0, hL))} / H right ${r1(Math.max(0, hR))} mm, sloped edge ${r1((x1 - x0) * Math.sqrt(1 + a * a))} mm, ${angTxt}`,
      }, { tag: 'Fronts', mover: mId });
    }
    const zs = pts.map((q) => q[1]);
    const left = !highRight; // hinge on the higher edge
    const hingeH = (left ? top(x0) : top(x1)) - g.top - zb;
    K.movers.push({ id: mId, type: 'door', pivot: [left ? x0 : x1, yF0, 0], angle: left ? -100 : 100 });
    hinges += hingesFor(step ? Math.max(...zs) - zb : hingeH);
    const free = left ? x1 : x0, freeH = (step ? Math.max(...zs) : top(free) - g.top) - zb;
    const off = S.handle?.inset ?? 40;
    if (freeH > 160) K.handle(mId, '-y', yF0, left ? x1 - off : x0 + off, Math.min(zb + freeH * 0.55, Math.max(zb + 100, 1050)), true);
  }
  if (hinges) { K.hw(S.hinge, `Hinge · ${nameOf(HINGES, S.hinge)}`, hinges); K.hw('HG-PLATE', 'Hinge mounting plate', hinges); }
  K.extraParts(W, D, Math.max(Ln.h0, Ln.h1), z0);
  return K.finish([`Under-stairs: slope ${r1(angle)}° · run ${r1(Ln.run)} · rise ${r1(Ln.rise)} · heights ${r1(Ln.h0)} → ${r1(Ln.h1)} mm. Angled parts carry their cut angle in the cut list.`]);
}
const norm = (pts) => { const mx = Math.min(...pts.map((q) => q[0])), mz = Math.min(...pts.map((q) => q[1])); return pts.map((q) => [r1(q[0] - mx), r1(q[1] - mz)]); };

register.cabinetType(TYPE, { label: 'Under-stairs unit', floor: true, build: buildStairs });

// ------------------------------------------------------------------ catalog
const SQN = {};
const items = [];
const add = (code, en, sq, over) => {
  const spec = defaultSpec(TYPE, { d: 600, plinth: 80, shelves: 1, zones: [], slopeMode: 'heights', line: { x1: 0, z1: 800, x2: 1800, z2: 2200 }, clearance: 10, split: 'doors', mode: 'slope', extraParts: [], ...over });
  items.push({ code, category: 'Under-stairs units', name: en, type: TYPE, spec, w: spec.w, h: spec.h, d: spec.d });
  SQN[en] = sq;
};
for (const [w, n, lo, hi] of [[1200, 2, 700, 1700], [1800, 3, 600, 2000], [2400, 4, 500, 2200], [3000, 5, 450, 2300]]) for (const side of ['right', 'left']) {
  const s = side === 'right' ? 'R' : 'L', en = side === 'right' ? 'high right' : 'high left', sq = side === 'right' ? 'lart djathtas' : 'lart majtas';
  add(`STR${w}-${s}`, `Under-stairs ${w} · sloped · ${n} doors · ${en}`, `Nën shkallë ${w} · i pjerrët · ${n} dyer · ${sq}`, { w, h: hi, hLow: lo, highSide: side, doorsN: n });
}
for (const [w, n] of [[1800, 3], [2400, 4]]) for (const side of ['right', 'left']) {
  const s = side === 'right' ? 'R' : 'L', en = side === 'right' ? 'high right' : 'high left', sq = side === 'right' ? 'lart djathtas' : 'lart majtas';
  add(`STP${w}-${s}`, `Under-stairs ${w} · ${n} steps · ${en}`, `Nën shkallë ${w} · ${n} shkallë · ${sq}`, { w, h: 2000, hLow: 600, highSide: side, mode: 'step', steps: n });
}
register.catalog(items);
register.category('Under-stairs units');

// ------------------------------------------------------------------ inspector
register.inspector({
  id: 'stairs', title: 'Stair line', applies: (s) => s.type === TYPE,
  html(s, { num: N, sel, esc, S }) {
    const L = stairLine(s);
    const pts = s.slopeMode === 'points';
    return `<div class="fields">
      ${sel(S('mode'), 'Top', s.mode, [['slope', 'Sloped (follows the stair)'], ['step', 'Stepped']], 'span')}
      ${sel(S('slopeMode'), 'Slope from', s.slopeMode, [['heights', 'End heights'], ['points', 'Two points on the stair']], 'span')}
      ${pts ? `${N(S('line.x1'), 'Point 1 X', s.line?.x1)}${N(S('line.z1'), 'Point 1 height', s.line?.z1)}${N(S('line.x2'), 'Point 2 X', s.line?.x2)}${N(S('line.z2'), 'Point 2 height', s.line?.z2)}${N(S('clearance'), 'Clearance under the stair', s.clearance)}`
        : `${N(S('hLow'), 'Low end height', s.hLow)}${sel(S('highSide'), 'High side', s.highSide, [['right', 'Right'], ['left', 'Left']])}`}
      ${s.mode === 'step' ? N(S('steps'), 'Steps', s.steps, 'min="2" max="10"') : N(S('doorsN'), 'Doors', s.doorsN, 'min="1" max="8"') + sel(S('split'), 'Dividers', s.split, [['doors', 'At every door joint'], ['none', 'None']])}
      ${N(S('shelves'), 'Shelves per compartment', s.shelves, 'min="0" max="8"')}</div>
      <p class="hint">Slope ${r1(L.angle)}° · rise ${Math.round(L.rise)} over ${Math.round(L.run)} mm · sloped top ${Math.round(L.slopeLen)} mm · heights ${Math.round(L.h0)} → ${Math.round(L.h1)} mm (above legs). Height = the high end.</p>`;
  },
});
register.sq({
  ...SQN, 'Under-stairs units': 'Elemente nën shkallë', 'Under-stairs unit': 'Element nën shkallë', 'Stair line': 'Linja e shkallës',
  Top: 'Sipër', 'Sloped (follows the stair)': 'I pjerrët (ndjek shkallën)', Stepped: 'Me shkallë', 'Slope from': 'Pjerrësia nga', 'End heights': 'Lartësitë në skaje',
  'Two points on the stair': 'Dy pika në shkallë', 'Point 1 X': 'Pika 1 X', 'Point 1 height': 'Pika 1 lartësia', 'Point 2 X': 'Pika 2 X', 'Point 2 height': 'Pika 2 lartësia',
  'Clearance under the stair': 'Hapësira nën shkallë', 'Low end height': 'Lartësia e anës së ulët', 'High side': 'Ana e lartë', Steps: 'Shkallët', Dividers: 'Ndarjet',
  'At every door joint': 'Te çdo bashkim dyersh', None: 'Asnjë', 'Shelves per compartment': 'Rafte për ndarje', 'Sloped top': 'Kapaku i pjerrët',
  'Back panel (trapezoid)': 'Shpina (trapez)', 'Back panel (stepped)': 'Shpina (me shkallë)', 'Step top': 'Kapaku i shkallës', 'Step riser': 'Ndarësja e shkallës',
});
