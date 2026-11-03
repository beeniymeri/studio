// Corner families beyond the core blind corner and folding L-corner:
//   cornerBlindPro — blind corner with a corner post, optional 90° return post or a link strip,
//                    front layouts (door / drawer + door / 2 drawers + door / 3 drawers), base or wall.
//                    Zone equation: W = side gap + door + door↔post gap + post + blind.
//   cornerL2       — L-shaped corner, base or wall, two independent doors at 90° or a folding pair.
// Base corners use two top traverses; wall corners keep full tops and have no plinth.

import { register } from '../core/registry.js';
import { defaultSpec, DEFAULT_PROFILE } from '../core/cabinet.js';
import { maker, clamp, num, nameOf, hingesFor, mirrorX, r1, HINGES, RUNNERS } from './partkit.js';
import { channelSection, notchedSide } from '../core/contours.js';
import { materialName } from '../core/materials.js';

/** Corner pull-out / carousel presets (BOM row + width check only). */
export const CORNER_HW = [
  { code: 'none', name: 'No corner fitting', fits: 'all' },
  { code: 'CH-LM450', name: 'LeMans II pull-out, 450 front', fits: 'blind', minW: 820, minDoor: 440 },
  { code: 'CH-LM500', name: 'LeMans II pull-out, 500 front', fits: 'blind', minW: 920, minDoor: 490 },
  { code: 'CH-LM600', name: 'LeMans II pull-out, 600 front', fits: 'blind', minW: 965, minDoor: 590 },
  { code: 'CH-HALF900', name: 'Half carousel 900', fits: 'blind', minW: 900, minDoor: 400 },
  { code: 'CH-HALF1000', name: 'Half carousel 1000', fits: 'blind', minW: 1000, minDoor: 450 },
  { code: 'CH-ORTA450', name: 'Hettich corner pull-out 450', fits: 'blind', minW: 900, minDoor: 440 },
  { code: 'CH-MOVE500', name: 'Moving-corner pull-out 500', fits: 'blind', minW: 1000, minDoor: 490 },
  { code: 'CH-SALSO500', name: 'Swing-out corner pull-out 500', fits: 'blind', minW: 1000, minDoor: 490 },
  { code: 'CH-BLUM-SC', name: 'Blum SPACE CORNER drawer system', fits: 'blind', minW: 900, minDoor: 440 },
  { code: 'CH-CAR800', name: '3/4 carousel 800', fits: 'L', minW: 800 },
  { code: 'CH-CAR900', name: '3/4 carousel 900', fits: 'L', minW: 900 },
  { code: 'CH-REVO800', name: 'Revo 90° corner carousel 800', fits: 'L', minW: 800 },
  { code: 'CH-REVO900', name: 'Revo 90° corner carousel 900', fits: 'L', minW: 900 },
];
const LAYOUTS = { '1D': 'Door', '1F1D': 'Drawer + door', '2F1D': '2 drawers + door', '3F': '3 drawers' };

/** Blind-corner zone widths; door is derived and never below 50 mm. */
export function blindZones(S) {
  const W = num(S.w, 900), side = clamp(num(S.gaps?.side, 2), 0, 20), gap = clamp(num(S.postGap, 4), 0, 20);
  const post = Math.max(10, num(S.post, 70)), blind = Math.max(50, num(S.blind, 380));
  const door = W - side - gap - post - blind;
  return { W, side, gap, post, blind, door: Math.max(50, door), diff: r1(side + Math.max(50, door) + gap + post + blind - W) };
}

function frontRows(layout, fz0, fz1, between) {
  const H = fz1 - fz0;
  const spec = layout === '1F1D' ? [['door', null], ['drawer', 140]] : layout === '2F1D' ? [['door', null], ['drawer', 140], ['drawer', 140]] : layout === '3F' ? [['drawer', 283], ['drawer', 283], ['drawer', null]] : [['door', null]];
  const fixed = spec.reduce((a, [, h]) => a + (h || 0), 0), flex = spec.filter(([, h]) => !h).length;
  const fh = (H - fixed - between * (spec.length - 1)) / flex;
  let z = fz0;
  return spec.map(([kind, h], i) => { const r = { kind, z0: z, z1: z + (h || fh), i }; z = r.z1 + between; return r; });
}

function buildBlindPro(S, kit) {
  const K = maker(S, kit);
  const wall = S.installation === 'wall';
  const Z = blindZones(S);
  const { W, side, gap, post, blind, door } = Z;
  const H = num(S.h, 720), D = num(S.d, wall ? 320 : 560), t = num(S.t, 18), ft = num(S.ft, 18), bt = num(S.bt, 4);
  const z0 = wall ? 0 : Math.max(0, num(S.plinth, 0)), g = S.gaps, M = S.mat;
  const yF0 = -(ft + 2), yF1 = -2, fs = clamp(num(S.frontSetback, 0), -30, 60), yD0 = yF0 + fs, yD1 = yF1 + fs;
  // handleless (channel) variant: top channel across the unit, sides notched, the top traverse set back
  const prof = S.handleless?.on && !wall ? kit.PROFILES?.[S.handleless.profile || 0] : null;
  const notch = prof ? { kind: 'top', code: 'CH-TOP', z0: z0 + H - prof.h, z1: z0 + H, depth: Math.min(prof.d, D / 3), r: prof.r } : null;
  if (Z.diff) K.note(`Zone sizes do not add up: door clamped to 50 mm (W is ${Z.diff} mm short).`);
  // built with the blind part on the right; mirrored for a left blind
  const doorX0 = side, doorX1 = side + door, postX = doorX1 + gap, blindX = postX + post;
  // ---- carcass
  for (const [code, label, role, xa] of [['SIDE-L', 'Left side', 'SideLeft', 0], ['SIDE-R', 'Right side', 'SideRight', W - t]]) {
    const p = K.box(code, label, role, [xa, 0, z0 + t], [xa + t, D, z0 + H - (wall ? t : 0)], M.body);
    const nc = p && notch ? notchedSide(0, D, p.min[2], p.min[2] + p.size[2], [notch]) : null;
    if (nc?.cuts.length) {
      p.contour = { axis: 'x', pts: nc.pts }; p.notches = nc.cuts;
      const c0 = nc.cuts[0];
      p.cut = { note: `CNC: handleless notch ${r1(c0.z1 - c0.z0)} × ${c0.depth} R${notch.r} at the top`, ops: nc.cuts.map((c) => ({ type: 'NOTCH', kind: 'top', from: r1(c.z0 - p.min[2]), height: r1(c.z1 - c.z0), depth: c.depth, radius: c.r })) };
    }
  }
  K.box('BOTTOM', 'Bottom', 'Bottom', [0, 0, z0], [W, D, z0 + t], M.body);
  if (wall) K.box('TOP', 'Top', 'Top', [0, 0, z0 + H - t], [W, D, z0 + H], M.body);
  else {
    const td = clamp(num(S.railDepth, 100), 60, Math.min(D / 2 - 5, 160));
    const ty = notch ? notch.depth : 0;
    K.box('TRAV-F', 'Top traverse front', 'Rail', [t, ty, z0 + H - t], [W - t, ty + td, z0 + H], M.body);
    K.box('TRAV-B', 'Top traverse back', 'Rail', [t, D - td, z0 + H - t], [W - t, D, z0 + H], M.body);
  }
  K.box('BACK', 'Back panel', 'Back', [0, D, z0], [W, D + bt, z0 + H], M.back);
  if (!wall) K.legs(0, W, 0, D, z0, true);
  // ---- fronts zone
  const fz0 = z0 + g.bottom, fz1 = z0 + H - g.top - (prof ? num(S.handleless.gapTop, prof.gap) : 0);
  if (prof) {
    const pf = S.handleless.finish === 'FRONT' ? M.front : S.handleless.finish || 'M-ALU', sec = channelSection('top', prof.shape, prof.h, notch.depth, prof.r, prof.wall || 1.5);
    K.box('CH-TOP-W', prof.name, 'Profile', [0, 0, notch.z0], [W, notch.depth, notch.z1], pf, { tag: 'Hardware', section: `${prof.shape}-top`, contour: { axis: 'x', pts: sec.map(([y, z]) => [y, r1(notch.z0 + z)]) } });
    K.hw(prof.code, `${prof.name} (${S.handleless.finish === 'FRONT' ? 'as fronts' : materialName(pf)})`, r1(W / 1000), 'm');
  }
  K.box('POST', 'Corner post', 'Front', [postX, yF0, fz0], [blindX, yF1, fz1], M.front, { tag: 'Fronts' });
  K.box('BLIND', 'Blind panel', 'Front', [blindX, yF0 + num(S.blindOffset, 0), fz0], [W, yF1 + num(S.blindOffset, 0), fz1], M.body, { tag: 'Fronts' });
  if (S.post90?.on) {
    const th = clamp(num(S.post90.th, 18), 1, 60), len = clamp(num(S.post90.len, post), 10, Math.min(D + 50, 1000)), off = num(S.post90.offset, 0);
    K.box('POST-90', 'Corner post 90°', 'Front', [blindX - th, yF0 - off - len, fz0], [blindX, yF0 - off, fz1], M.front, { tag: 'Fronts', thickness: th });
    K.hw('CP-90', 'Corner post 90° connector', 2);
  }
  const rows = frontRows(S.layout, fz0, fz1, g.between);
  const hasDrawers = rows.some((r) => r.kind === 'drawer');
  const supX = blindX - t;               // runner support / link strip sits behind the post's blind-side edge
  if (hasDrawers) K.box('RUN-SUP', 'Runner support panel', 'Divider', [supX, 0, z0 + t], [blindX, D, z0 + H - t], M.body);
  else if (S.link?.on) {
    const lw = clamp(num(S.link.w, 120), 40, D), lt = clamp(num(S.link.t, 18), 6, 40);
    K.box('LINK', 'Link strip', 'Divider', [blindX - lt, 0, z0 + t], [blindX, lw, z0 + H - t], M.body, { thickness: lt });
  }
  if (hasDrawers && S.link?.on) K.note('With drawers the link strip becomes a full-depth runner support panel.');
  let hinges = 0, pins = 0;
  rows.forEach((r, i) => {
    if (i) K.box(`FIX-${i}`, `Fixed shelf ${i}`, 'FixedShelf', [t, 0, r.z0 - t - 1], [W - t, D, r.z0 - 1], M.body);
    const mId = `M${i}`;
    if (r.kind === 'door') {
      K.box(`DOOR-${i + 1}`, `Corner door ${i + 1}`, 'Front', [doorX0, yD0, r.z0], [doorX1, yD1, r.z1], M.front, { tag: 'Fronts', mover: mId });
      K.movers.push({ id: mId, type: 'door', pivot: [doorX0, yD0, 0], angle: -100 });
      hinges += hingesFor(r.z1 - r.z0);
      K.handle(mId, '-y', yD0, doorX1 - (S.handle?.inset ?? 40), wall ? r.z0 + 120 : r.z1 - 120, true);
      const za = i === 0 ? z0 + t : r.z0 - 1, zb = i === rows.length - 1 ? z0 + H - t : rows[i + 1].z0 - t - 1;
      const n = clamp(Math.round(num(S.shelves, 1)), 0, 12), sp = (zb - za - n * t) / (n + 1), sd = clamp(num(S.shelfDepth, D - 10), 80, D);
      if (n && sp > 100) for (let k = 0; k < n; k++) { const z = za + (k + 1) * sp + k * t; K.box(`SHELF-${i + 1}-${k + 1}`, `Shelf ${k + 1}`, 'Shelf', [t + 0.5, 0, z], [W - t - 0.5, sd, z + t], M.body); pins += 4; }
    } else {
      const c = `DR${i + 1}`, L = `Drawer ${i + 1}`;
      K.box(`DF-${i + 1}`, `Drawer front ${i + 1}`, 'Front', [doorX0, yD0, r.z0], [doorX1, yD1, r.z1], M.front, { tag: 'Fronts', mover: mId });
      const bx0 = t + 13, bx1 = supX - 13, st = 16, bz = Math.max(z0 + t + 5, r.z0 + 15), bh = Math.max(70, Math.min(r.z1 - r.z0 - 50, 220)), by1 = D - 15;
      K.box(`${c}-SL`, `${L} side`, 'DrawerSide', [bx0, 0, bz], [bx0 + st, by1, bz + bh], M.drawer, { mover: mId, thickness: st });
      K.box(`${c}-SR`, `${L} side`, 'DrawerSide', [bx1 - st, 0, bz], [bx1, by1, bz + bh], M.drawer, { mover: mId, thickness: st });
      K.box(`${c}-BT`, `${L} base`, 'DrawerBase', [bx0 + st, 0, bz], [bx1 - st, by1, bz + 8], M.back, { mover: mId, thickness: 8 });
      K.box(`${c}-F`, `${L} inner front`, 'DrawerEnd', [bx0 + st, 0, bz + 8], [bx1 - st, st, bz + bh], M.drawer, { mover: mId, thickness: st });
      K.box(`${c}-B`, `${L} back`, 'DrawerEnd', [bx0 + st, by1 - st, bz + 8], [bx1 - st, by1, bz + bh], M.drawer, { mover: mId, thickness: st });
      K.movers.push({ id: mId, type: 'drawer', dy: -Math.min(D * 0.8, 450) });
      K.hw(S.runner, `Drawer runners (pair) · ${nameOf(RUNNERS, S.runner)}`, 1, 'pair');
      K.handle(mId, '-y', yD0, (doorX0 + doorX1) / 2, r.z1 - r.z0 < 220 ? (r.z0 + r.z1) / 2 : r.z1 - 50, false);
    }
  });
  if (pins) K.hw('SP-PIN', 'Shelf support pin', pins);
  if (hinges) { K.hw(S.hinge, `Hinge · ${nameOf(HINGES, S.hinge)}`, hinges); K.hw('HG-PLATE', 'Hinge mounting plate', hinges); }
  if (wall) K.hw('WL-HANGER', 'Wall cabinet hanger (pair)', 1, 'pair');
  cornerHardware(K, S, 'blind', W, door);
  K.extraParts(W, D, H, z0);
  K.fillers(W, H, z0, yF0);
  if (S.blindSide === 'left') mirrorX(K.prims, K.movers, W);
  return K.finish([`Zones: ${side} + door ${r1(door)} + ${gap} + post ${post} + blind ${blind} = ${r1(side + door + gap + post + blind)} mm.`]);
}

function cornerHardware(K, S, fits, W, door) {
  const c = CORNER_HW.find((x) => x.code === S.cornerHw);
  if (!c || c.code === 'none') return;
  if (c.fits !== fits && c.fits !== 'all') K.note(`${c.name} is meant for ${c.fits === 'L' ? 'L-corners' : 'blind corners'}.`);
  if (c.minW && W < c.minW) K.note(`${c.name} needs a unit at least ${c.minW} mm wide (this one is ${Math.round(W)}).`);
  if (c.minDoor && door < c.minDoor) K.note(`${c.name} needs a door opening of ${c.minDoor} mm (this one is ${Math.round(door)}).`);
  K.hw(c.code, c.name, 1, 'set');
}

/** L-corner: arm A along X (0..w, depth d), arm B along the right wall (x w-d..w, y -(arm2-d)..0). */
function buildL2(S, kit) {
  const K = maker(S, kit);
  const wall = S.installation === 'wall';
  const W = num(S.w, 900), D = num(S.d, wall ? 330 : 560), H = num(S.h, 720), t = num(S.t, 18), ft = num(S.ft, 18), bt = num(S.bt, 4);
  const L2 = num(S.arm2, W), z0 = wall ? 0 : Math.max(0, num(S.plinth, 0)), g = S.gaps, M = S.mat;
  const yB = -(L2 - D), xB = W - D, yF0 = -(ft + 2), yF1 = -2;
  if (xB < 150 || -yB < 150) K.note('Arms are too short for the depth — the door openings are under 150 mm.');
  const za = z0 + t, zb = z0 + H - t;
  K.box('SIDE-L', 'Left side', 'SideLeft', [0, 0, za], [t, D, zb], M.body);
  K.box('SIDE-B', 'End side', 'SideRight', [xB, yB, za], [W, yB + t, zb], M.body);
  K.box('BOTTOM-A', 'Bottom A', 'Bottom', [0, 0, z0], [W, D, za], M.body);
  K.box('BOTTOM-B', 'Bottom B', 'Bottom', [xB, yB, z0], [W, 0, za], M.body);
  K.box('TOP-A', 'Top A', 'Top', [0, 0, zb], [W, D, z0 + H], M.body);
  K.box('TOP-B', 'Top B', 'Top', [xB, yB, zb], [W, 0, z0 + H], M.body);
  K.box('BACK-A', 'Back panel A', 'Back', [0, D, z0], [W + bt, D + bt, z0 + H], M.back);
  K.box('BACK-B', 'Back panel B', 'Back', [W, yB, z0], [W + bt, D, z0 + H], M.back);
  const n = clamp(Math.round(num(S.shelves, 1)), 0, 12), sd = clamp(num(S.shelfDepth, D - 10), 80, D);
  for (let i = 0; i < n; i++) {
    const zs = za + ((i + 1) * (zb - za - n * t)) / (n + 1) + i * t;
    K.box(`SHELF-A${i + 1}`, `Shelf A${i + 1}`, 'Shelf', [t + 0.5, 0, zs], [W - 0.5, sd, zs + t], M.body);
    K.box(`SHELF-B${i + 1}`, `Shelf B${i + 1}`, 'Shelf', [xB, yB + t + 0.5, zs], [xB + sd, 0, zs + t], M.body);
  }
  if (n) K.hw('SP-PIN', 'Shelf support pin', 8 * n);
  if (!wall && z0 > 0) {
    const leg = kit.LEG_STYLES[(S.legStyle || 0) % kit.LEG_STYLES.length];
    const spots = [[60, 60], [60, D - 60], [W - 60, D - 60], [xB + 60, yB + 60], [W - 60, yB + 60], [xB + 60, 60]];
    spots.forEach(([x, y], i) => K.prims.push({ t: 'cyl', code: `LEG-${i + 1}`, label: leg.name, role: 'Leg', tag: 'Hardware', c: [x, y, 0], r: leg.d / 2, len: z0, axis: 'z', mat: leg.finish }));
    K.hw(leg.code, `${leg.name} ${z0} mm`, spots.length);
    if (S.kickboard !== false) {
      K.box('KICK-A', 'Kickboard A', 'Kick', [0, 50, 0], [xB + 50, 66, z0 - 3], M.kick, { thickness: 16 });
      K.box('KICK-B', 'Kickboard B', 'Kick', [xB + 50, yB, 0], [xB + 66, 50, z0 - 3], M.kick, { thickness: 16 });
      K.hw('KB-CLIP', 'Kickboard clip', spots.length);
    }
  }
  const fz0 = z0 + g.bottom, fz1 = z0 + H - g.top, fh = fz1 - fz0;
  const fold = S.doors === 'fold';
  K.box('DOOR-A', 'Corner door A', 'Front', [g.side, yF0, fz0], [xB + yF0 - g.between, yF1, fz1], M.front, { tag: 'Fronts', mover: 'MA' });
  K.box('DOOR-B', 'Corner door B', 'Front', [xB + yF0, yB + g.side, fz0], [xB + yF1, yF1, fz1], M.front, { tag: 'Fronts', mover: 'MB' });
  K.movers.push({ id: 'MA', type: 'door', pivot: [g.side, yF0, 0], angle: -100 });
  // folding pair: door B is carried by door A (bi-fold hinge at the inner corner) and folds behind it
  K.movers.push(fold ? { id: 'MB', type: 'door', follow: 'MA', pivot: [xB + yF1, yF1, 0], angle: -90 } : { id: 'MB', type: 'door', pivot: [xB + yF0, yB + g.side, 0], angle: 100 });
  if (fold) {
    K.hw(S.hinge, `Hinge · ${nameOf(HINGES, S.hinge)}`, hingesFor(fh));
    K.hw('HG-BIFOLD', 'Bifold 180° corner hinge (door to door)', hingesFor(fh));
  } else {
    K.hw(S.hinge, `Hinge · ${nameOf(HINGES, S.hinge)}`, 2 * hingesFor(fh));
    if (!HINGES.some((h) => h.code === S.hinge && h.angle >= 155)) K.note('Two doors meeting at 90°: open door A before door B, or use 155° zero-protrusion hinges.');
  }
  K.hw('HG-PLATE', 'Hinge mounting plate', fold ? hingesFor(fh) : 2 * hingesFor(fh));
  const off = S.handle?.inset ?? 40, cz = wall ? fz0 + 120 : fz1 - 120;
  K.handle('MA', '-y', yF0, xB + yF0 - g.between - off, cz, true);
  K.handle('MB', '-x', xB + yF0, -off, cz, true);
  if (wall) K.hw('WL-HANGER', 'Wall cabinet hanger (pair)', 2, 'pair');
  cornerHardware(K, S, 'L', Math.min(W, L2), Math.min(xB, -yB));
  K.extraParts(W, D, H, z0);
  K.fillers(W, H, z0, yF0);
  if (S.side === 'left') mirrorX(K.prims, K.movers, W);
  return K.finish([wall ? 'Wall L-corner: hang both arms on rails; check the hanger positions.' : 'L-corner: order the worktop as two pieces or one L-shaped piece.']);
}

register.cabinetType('cornerBlindPro', { label: 'Blind corner PRO (post / link strip)', floor: true, build: buildBlindPro });
register.cabinetType('cornerL2', { label: 'L-corner (two doors / folding, base or wall)', floor: true, build: buildL2 });

// ------------------------------------------------------------------ catalog
const SQN = {};
const items = [];
const sideTxt = { R: ['blind right', 'e verbër djathtas'], L: ['blind left', 'e verbër majtas'] };
const lytSq = { '1D': 'derë', '1F1D': 'sirtar + derë', '2F1D': '2 sirtarë + derë', '3F': '3 sirtarë' };
const add = (code, cat, type, en, sq, over) => {
  const spec = defaultSpec(type, { zones: [], extraParts: [], ...over });
  items.push({ code, category: cat, name: en, type, spec, w: spec.w, h: spec.h, d: spec.d });
  SQN[en] = sq;
};
const blindBase = (w, s, lay, o = {}) => ({ w, d: 560, h: 720, blindSide: s === 'R' ? 'right' : 'left', blind: 380, post: 70, postGap: 4, layout: lay, installation: 'base', shelves: 1, cornerHw: 'none', post90: { on: false, len: 70, th: 18, offset: 0 }, link: { on: false, w: 120, t: 18 }, ...o });
for (const w of [900, 1000]) for (const s of ['R', 'L']) for (const lay of Object.keys(LAYOUTS)) {
  add(`CP${w}-${s}-${lay}`, 'Corner units', 'cornerBlindPro', `Blind corner ${w} · post 90° · ${LAYOUTS[lay].toLowerCase()} · ${sideTxt[s][0]}`, `Kënd i verbër ${w} · shtyllë 90° · ${lytSq[lay]} · ${sideTxt[s][1]}`,
    blindBase(w, s, lay, { post90: { on: true, len: 70, th: 18, offset: 0 }, shelves: lay === '3F' ? 0 : 1 }));
}
for (const w of [800, 900, 1000, 1100]) for (const s of ['R', 'L']) for (const lay of ['1D', '2F1D']) {
  add(`CK${w}-${s}-${lay}`, 'Corner units', 'cornerBlindPro', `Link corner ${w} · ${LAYOUTS[lay].toLowerCase()} · ${sideTxt[s][0]}`, `Kënd me lajsnë lidhëse ${w} · ${lytSq[lay]} · ${sideTxt[s][1]}`,
    blindBase(w, s, lay, { post: 50, blind: w <= 800 ? 340 : 380, link: { on: true, w: 120, t: 18 } }));
}
// handleless (channel) blind corners: top channel in anthracite or black, no handles
const HLC = (fin) => ({ handleless: { on: true, profile: DEFAULT_PROFILE, finish: fin }, handle: { code: 'none', finish: 'M-STEEL', orient: 'auto', inset: 40 } });
for (const w of [900, 1000]) for (const s of ['R', 'L']) for (const lay of ['1D', '2F1D']) for (const [fin, en, sqf] of [['M-ANTH', 'anthracite', 'antracit'], ['M-BLACK', 'black', 'i zi']]) {
  add(`CPH${w}-${s}-${lay}-${fin.slice(2, 4)}`, 'Corner units', 'cornerBlindPro', `Handleless blind corner ${w} · ${LAYOUTS[lay].toLowerCase()} · ${en} channel · ${sideTxt[s][0]}`, `Kënd i verbër pa doreza ${w} · ${lytSq[lay]} · kanal ${sqf} · ${sideTxt[s][1]}`,
    blindBase(w, s, lay, { post90: { on: true, len: 70, th: 18, offset: 0 }, ...HLC(fin) }));
}
for (const w of [800, 900]) for (const s of ['R', 'L']) {
  add(`WCB${w}-${s}`, 'Wall units', 'cornerBlindPro', `Wall blind corner ${w}×720 · ${sideTxt[s][0]}`, `Kënd i verbër muri ${w}×720 · ${sideTxt[s][1]}`,
    blindBase(w, s, '1D', { d: 320, installation: 'wall', plinth: 0, mountZ: 1450, blind: 330, post: 50, shelves: 2 }));
}
const sideL = { R: ['right', 'djathtas'], L: ['left', 'majtas'] };
for (const w of [805, 900, 1000]) for (const s of ['R', 'L']) {
  add(`CT${w}-${s}`, 'Corner units', 'cornerL2', `L-corner ${w}×${w} · two doors at 90° · ${sideL[s][0]}`, `Kënd L ${w}×${w} · dy dyer në 90° · ${sideL[s][1]}`,
    { w, arm2: w, d: 560, h: 720, side: sideL[s][0], doors: 'two', installation: 'base', shelves: 1, cornerHw: 'none' });
}
for (const w of [600, 650, 700, 800]) for (const s of ['R', 'L']) {
  const wallL = { w, arm2: w, d: 330, h: 720, side: sideL[s][0], installation: 'wall', plinth: 0, mountZ: 1450, shelves: 2, cornerHw: 'none' };
  add(`WCL${w}-${s}`, 'Wall units', 'cornerL2', `Wall L-corner ${w}×${w} · two doors · ${sideL[s][0]}`, `Kënd L muri ${w}×${w} · dy dyer · ${sideL[s][1]}`, { ...wallL, doors: 'two' });
  add(`WCF${w}-${s}`, 'Wall units', 'cornerL2', `Wall L-corner ${w}×${w} · folding doors · ${sideL[s][0]}`, `Kënd L muri ${w}×${w} · dyer palosëse · ${sideL[s][1]}`, { ...wallL, doors: 'fold' });
}
register.catalog(items);

// ------------------------------------------------------------------ inspector
const isCorner = (s) => s.type === 'cornerBlindPro' || s.type === 'cornerL2';
register.inspector({
  id: 'corner-pro', title: 'Corner', applies: isCorner,
  actions: {
    // door scope: keep blind/post/gaps, the total width follows the door
    cDoor: (s, a, v) => { const z = blindZones(s); if (v > 50) s.w = Math.round((z.side + v + z.gap + z.post + z.blind) * 10) / 10; },
    cInstall: (s, a, v) => {
      s.installation = v;
      if (v === 'wall') { s.plinth = 0; s.mountZ = 1450; if (s.d > 400) s.d = s.type === 'cornerL2' ? 330 : 320; }
      else { delete s.mountZ; s.plinth = s.plinth || 100; if (s.d < 400) s.d = 560; }
    },
  },
  html(s, { num: N, sel, chk, opt, esc, S }) {
    const inst = `<label class="f"><span>Mounting</span><select data-mact="cInstall">${opt('base', 'Base (floor)', s.installation)}${opt('wall', 'Wall', s.installation)}</select></label>`;
    const hwList = CORNER_HW.filter((c) => c.fits === 'all' || c.fits === (s.type === 'cornerL2' ? 'L' : 'blind'));
    const hw = sel(S('cornerHw'), 'Corner fitting', s.cornerHw || 'none', hwList.map((c) => [c.code, c.minW ? `${c.name} (min ${c.minW})` : c.name]), 'span');
    if (s.type === 'cornerL2') {
      return `<div class="fields">${inst}${sel(S('doors'), 'Fronts', s.doors, [['two', 'Two doors at 90°'], ['fold', 'Folding pair']])}
        ${N(S('arm2'), 'Second arm length', s.arm2)}${sel(S('side'), 'Corner side', s.side, [['right', 'Right corner'], ['left', 'Left corner']])}
        ${N(S('shelves'), 'Shelves', s.shelves, 'min="0" max="12"')}${N(S('shelfDepth'), 'Shelf depth', s.shelfDepth ?? '', `min="80" placeholder="${r1(s.d - 10)}"`)}${hw}</div>`;
    }
    const z = blindZones(s);
    const ok = Math.abs(z.diff) <= 1;
    return `<div class="fields">${inst}${sel(S('layout'), 'Front layout', s.layout, Object.entries(LAYOUTS))}
      ${sel(S('blindSide'), 'Blind side', s.blindSide, [['right', 'Right'], ['left', 'Left']])}
      <label class="f"><span>Door (W follows)</span><input type="number" data-mact="cDoor" value="${r1(z.door)}"/></label>
      ${N(S('blind'), 'Blind part (door adapts)', s.blind)}${N(S('post'), 'Post width', s.post)}${N(S('postGap'), 'Gap door ↔ post', s.postGap, 'step="0.5" min="0" max="20"')}
      ${chk(S('post90.on'), '90° return post', s.post90?.on)}${s.post90?.on ? N(S('post90.len'), 'Return post length', s.post90.len) + N(S('post90.offset'), 'Return post offset', s.post90.offset) : ''}
      ${chk(S('link.on'), 'Link strip', s.link?.on)}${s.link?.on ? N(S('link.w'), 'Link strip depth', s.link.w) : ''}
      ${N(S('gaps.side'), 'Front side gap', s.gaps?.side ?? 2, 'step="0.5" min="0" max="20"')}${N(S('frontSetback'), 'Front setback', s.frontSetback ?? '', 'step="0.5" min="-30" max="60" placeholder="0"')}${N(S('blindOffset'), 'Blind panel offset', s.blindOffset ?? '', 'step="0.5" placeholder="0"')}
      ${s.installation === 'wall' ? '' : N(S('railDepth'), 'Top traverse depth', s.railDepth, 'min="60" max="160"')}${N(S('shelves'), 'Shelves', s.shelves, 'min="0" max="12"')}${N(S('shelfDepth'), 'Shelf depth', s.shelfDepth ?? '', `min="80" placeholder="${r1(s.d - 10)}"`)}
      ${s.installation === 'wall' ? '' : chk(S('handleless.on'), 'Handleless (top channel)', s.handleless?.on)}${hw}</div>
      <p class="hint" style="color:${ok ? 'inherit' : '#c0392b'}">W ${r1(z.W)} = side ${z.side} + door ${r1(z.door)} + gap ${z.gap} + post ${z.post} + blind ${z.blind}${ok ? '' : ` (off by ${z.diff} mm)`}</p>`;
  },
});
register.sq({
  ...SQN,
  'Blind corner PRO (post / link strip)': 'Kënd i verbër PRO (shtyllë / lajsnë lidhëse)', 'L-corner (two doors / folding, base or wall)': 'Kënd L (dy dyer / palosëse, poshtë ose muri)',
  Corner: 'Këndi', Mounting: 'Montimi', 'Base (floor)': 'Poshtë (në dysheme)', Wall: 'Muri', Fronts: 'Frontet', 'Two doors at 90°': 'Dy dyer në 90°', 'Folding pair': 'Çift palosës',
  'Front layout': 'Renditja e fronteve', Door: 'Derë', 'Drawer + door': 'Sirtar + derë', '2 drawers + door': '2 sirtarë + derë', '3 drawers': '3 sirtarë',
  'Door (W follows)': 'Dera (W ndjek)', 'Blind part (door adapts)': 'Pjesa e verbër (dera përshtatet)', 'Post width': 'Gjerësia e shtyllës', 'Gap door ↔ post': 'Hapësira derë ↔ shtyllë',
  '90° return post': 'Shtyllë kthyese 90°', 'Return post length': 'Gjatësia e shtyllës kthyese', 'Return post offset': 'Zhvendosja e shtyllës kthyese', 'Link strip': 'Lajsnë lidhëse',
  'Link strip depth': 'Thellësia e lajsnës lidhëse', 'Top traverse depth': 'Thellësia e traversës sipër', 'Corner fitting': 'Mekanizmi i këndit', 'No corner fitting': 'Pa mekanizëm këndi',
  'Corner post': 'Shtylla e këndit', 'Blind panel': 'Paneli i verbër', 'Corner post 90°': 'Shtyllë këndi 90°', 'Runner support panel': 'Panel mbajtës për shina',
  'Top traverse front': 'Traversa sipër përpara', 'Top traverse back': 'Traversa sipër prapa', 'Corner door A': 'Dera e këndit A', 'Corner door B': 'Dera e këndit B',
  // part editor (size trims + edge banding per part)
  'As the unit': 'Si elementi', 'Trim X (mm)': 'Ndrysho X (mm)', 'Trim Y (mm)': 'Ndrysho Y (mm)', 'Trim Z (mm)': 'Ndrysho Z (mm)',
  'Edge L1': 'Kantim L1', 'Edge L2': 'Kantim L2', 'Edge W1': 'Kantim W1', 'Edge W2': 'Kantim W2',
  "Trims lengthen (+) or shorten (−) this part; edges override the unit's banding (L = long sides, W = short sides).": 'Ndryshimet e zgjatin (+) ose e shkurtojnë (−) këtë pjesë; kantimet zëvendësojnë kantimin e elementit (L = anët e gjata, W = anët e shkurtra).',
  'Shelf depth': 'Thellësia e raftit', 'Front side gap': 'Fuga anësore e frontit', 'Front setback': 'Tërheqja e frontit', 'Blind panel offset': 'Zhvendosja e panelit të verbër', 'Handleless (top channel)': 'Pa doreza (kanal sipër)',
  'Bottom A': 'Fundi A', 'Bottom B': 'Fundi B', 'Top A': 'Kapaku A', 'Top B': 'Kapaku B', 'Back panel A': 'Shpina A', 'Back panel B': 'Shpina B', 'End side': 'Anësorja fundore',
});
