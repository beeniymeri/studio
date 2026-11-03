// Radius units: curved pieces built from segmented boxes (no new primitive, no core changes).
//   radiusUnit   end unit with one rounded front corner — either a curved front (front, top, bottom
//                and shelves follow the radius; the side stops 4 mm after the curve) or a bent side
//                with a square door ("fixed" variant, optional return)
//   radiusShelf  quarter-round open shelf unit for the end of a run (optionally an inner radius)
//   radiusPanel  bent end panel: side, quarter arc and a return along the front
//   radiusFront  flat panel / door with rounded corners (max radius = half the shorter side)
// The cut list reports curved parts with their radius and developed (unrolled) length.

import { register } from '../core/registry.js';
import { defaultSpec } from '../core/cabinet.js';

const DEG = Math.PI / 180;
const r1 = (v) => Math.round(v * 10) / 10;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const NO_EDGE = { L1: '-', L2: '-', W1: '-', W2: '-' };

// ---------------------------------------------------------------- segment helpers
/** Filled sector (plan) from wedge boxes: centre (cx, cy), radius r, angles a0→a1 (deg), z0..z1. */
function sector(out, code, label, role, cx, cy, r, a0, a1, z0, z1, n, mat, extra = {}) {
  if (r <= 1 || z1 - z0 <= 0.1) return;
  const d = (a1 - a0) / n, half = Math.abs(d) * DEG / 2, sg = Math.sign(d) || 1;
  const c = 2 * r * Math.sin(half) + 0.6, l = r * Math.cos(half);
  const B = (k, rot, y0, x0, len) => out.push({ t: 'box', code: `${code}-${k + 1}`, label, role, tag: 'Cabinets', pos: [cx, cy, z0], rotZ: rot, min: [x0, y0, 0], size: [len, c, z1 - z0], mat, seg: true, ...extra });
  for (let k = 0; k < n; k++) {
    const am = a0 + (k + 0.5) * d;
    // the two outer wedges lie along the straight edges, the inner ones start where they fit inside
    // the sector — so nothing pokes out past the straight edges near the centre
    if (k === 0) B(k, a0, sg > 0 ? 0 : -c, 0, r);
    else if (k === n - 1) B(k, a1, sg > 0 ? -c : 0, 0, r);
    else { const phi = Math.min(Math.abs(am - a0), Math.abs(a1 - am)) * DEG, rs = Math.min(l - 1, c / 2 / Math.sin(phi)); B(k, am, -c / 2, rs, l - rs); }
  }
}
/** Curved band (plan) between radii r0 < r1 from tangential boxes. */
function band(out, code, label, role, cx, cy, ra, rb, a0, a1, z0, z1, n, mat, extra = {}) {
  if (rb - ra <= 0.1 || z1 - z0 <= 0.1) return;
  const d = (a1 - a0) / n, half = Math.abs(d) * DEG / 2, rm = (ra + rb) / 2, len = 2 * rb * Math.tan(half) + 0.4;
  for (let k = 0; k < n; k++) {
    const am = (a0 + (k + 0.5) * d) * DEG;
    out.push({ t: 'box', code: `${code}-${k + 1}`, label, role, tag: 'Cabinets', pos: [cx + rm * Math.cos(am), cy + rm * Math.sin(am), z0], rotZ: am / DEG + 90, min: [-len / 2, -(rb - ra) / 2, 0], size: [len, rb - ra, z1 - z0], mat, seg: true, ...extra });
  }
}
/** Mirror prims across x = W/2 (left-hand versions). */
function mirror(prims, W) {
  for (const p of prims) {
    if (p.t === 'box' && p.pos) {
      p.pos = [W - p.pos[0], p.pos[1], p.pos[2]];
      p.rotZ = 180 - (p.rotZ || 0);
      p.min = [p.min[0], -(p.min[1] + p.size[1]), p.min[2]];
    } else if (p.t === 'box') p.min = [W - p.min[0] - p.size[0], p.min[1], p.min[2]];
    else if (p.c) p.c = [W - p.c[0], p.c[1], p.c[2]];
  }
  return prims;
}
const part = (code, name, role, L, Wd, T, qty, mat, edges = NO_EDGE) => ({ code, name, role, L: r1(Math.max(L, Wd)), W: r1(Math.min(L, Wd)), T: r1(T), qty, mat, edges, codes: [code] });

function legs(prims, hw, S, pts, kit) {
  const z0 = S.plinth || 0;
  if (z0 <= 0) return;
  const leg = kit.LEG_STYLES[(S.legStyle || 0) % kit.LEG_STYLES.length];
  pts.forEach(([x, y], i) => prims.push(leg.shape === 'box'
    ? { t: 'box', code: `LEG-${i + 1}`, label: leg.name, role: 'Leg', tag: 'Hardware', min: [x - leg.d / 2, y - leg.d / 2, 0], size: [leg.d, leg.d, z0], mat: leg.finish }
    : { t: leg.shape === 'cone' ? 'cone' : 'cyl', code: `LEG-${i + 1}`, label: leg.name, role: 'Leg', tag: 'Hardware', c: [x, y, 0], r: leg.shape === 'cone' ? leg.d / 3.2 : leg.d / 2, r2: leg.d / 2, len: z0, axis: 'z', mat: leg.finish }));
  hw.push({ code: leg.code, name: `${leg.name} ${z0} mm`, qty: pts.length, unit: 'pcs' });
}
const finish = (prims, parts, hardware, notes, kit) => ({ prims, movers: [], parts, hardware, bbox: kit.bounds(prims), notes });
const hingeQty = (h) => (h > 1600 ? 4 : h > 900 ? 3 : 2);

/** Straight 45° corner cut (no bending / radius routing): the triangle between the two straight parts, as one turned board. */
function chamfer(out, code, label, role, C, R, za, zb, mat) {
  if (R <= 1 || zb - za <= 0.1) return;
  out.push({ t: 'box', code, label, role, tag: 'Cabinets', pos: [C[0], C[1] - R, za], rotZ: 45, min: [0, 0, 0], size: [R * Math.SQRT2, R / Math.SQRT2, zb - za], mat, seg: true });
}
/** Which parts follow the radius. Curved front: full / frontTb / front. Bent side: side / sideTb / sideTbShelves. */
export function radiusPackage(S) {
  const fixed = S.rmode === 'fixed', p = S.pkg;
  if (fixed) return { tb: p !== 'side', shelves: !p || p === 'sideTbShelves' };
  return { tb: p !== 'front', shelves: !p || p === 'full' };
}

// ---------------------------------------------------------------- radius end unit
function buildUnit(S, kit) {
  const W = S.w, H = S.h, D = S.d, t = S.t, ft = S.ft, z0 = S.plinth || 0, n = clamp(Math.round(S.seg || 24), 6, 48);
  const fixed = S.rmode === 'fixed', pk = radiusPackage(S), rails = S.topMode === 'rails';
  const r = clamp(S.radius ?? 250, ft + 2 + 40, Math.min(W - 2 * t - 20, D - 40));
  const yF0 = -(ft + 2), C = [W - r, yF0 + r];
  const prims = [], hardware = [], notes = [];
  let frontPart = null, sidePart = null;
  const kickParts = [];
  const box = (code, label, role, a, b, mat, extra = {}) => { const size = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; if (size.every((v) => v > 0.1)) prims.push({ t: 'box', code, label, role, tag: 'Cabinets', min: a, size, mat: S.overrides?.[code]?.mat || mat, ...extra }); };
  const body = S.mat.body, front = S.mat.front, fz0 = z0 + (S.gaps?.bottom ?? 2), fz1 = z0 + H - (S.gaps?.top ?? 2), xs = S.gaps?.side ?? 2;
  // carcass
  box('SIDE-L', 'Left side', 'SideLeft', [0, 0, z0], [t, D, z0 + H], body);
  box('BACK', 'Back panel', 'Back', [0, D, z0], [W, D + S.bt, z0 + H], S.mat.back);
  const rc = fixed ? r - t : C[1]; // radius of the carcass boards around the corner
  const plan = (code, label, role, za, zb, inset, curved) => {
    box(`${code}-A`, label, role, [t, inset, za], [C[0], D, zb], body, { seg: true });
    box(`${code}-B`, label, role, [C[0], C[1], za], [W - t, D, zb], body, { seg: true });
    if (curved) sector(prims, `${code}-R`, label, role, C[0], C[1], rc - inset, -90, 0, za, zb, n, body);
    else chamfer(prims, `${code}-R`, label, role, C, rc - inset, za, zb, body);
  };
  plan('BOTTOM', pk.tb ? 'Bottom (radius)' : 'Bottom (corner cut 45°)', 'Bottom', z0, z0 + t, 0, pk.tb);
  // top: a full radius top, or rails (RAD-04) — the front rail bends concentric with the corner, the rear rail stays straight
  const rd = clamp(S.railDepth || 100, 40, D / 2);
  let railNote = null;
  if (!rails) plan('TOP', pk.tb ? 'Top (radius)' : 'Top (corner cut 45°)', 'Top', z0 + H - t, z0 + H, 0, pk.tb);
  else {
    const ro = rc, ri = Math.max(rc - rd, 0.5);
    box('RAIL-F-A', 'Front rail (bent)', 'Rail', [t, C[1] - rc, z0 + H - t], [C[0], C[1] - rc + rd, z0 + H], body, { seg: true });
    if (ri > 0.5) band(prims, 'RAIL-F-R', 'Front rail (bent)', 'Rail', C[0], C[1], ri, ro, -90, 0, z0 + H - t, z0 + H, n, body);
    else sector(prims, 'RAIL-F-R', 'Front rail (bent)', 'Rail', C[0], C[1], ro, -90, 0, z0 + H - t, z0 + H, n, body);
    box('RAIL-B', 'Rear rail', 'Rail', [t, D - rd, z0 + H - t], [W - t, D, z0 + H], body);
    if (ri <= 0.5) railNote = `Front rail deeper than the corner radius (${Math.round(rd)} ≥ R${Math.round(rc)}) — it becomes a quarter disc; use a shallower rail or a larger radius.`;
    const rm = (ri + ro) / 2, dev = C[0] - t + (Math.PI * rm) / 2;
    notes.push(`Front rail bent R${Math.round(ro)} / R${Math.round(ri)}: developed ${Math.round(dev)} mm (straight ${Math.round(C[0] - t)} + arc ${Math.round((Math.PI * rm) / 2)}); the rear rail stays straight.`);
  }
  const ns = Math.max(0, Math.round(S.shelves || 0));
  for (let i = 1; i <= ns; i++) { const z = z0 + t + ((H - 2 * t) * i) / (ns + 1); plan(`SHELF-${i}`, pk.shelves ? 'Shelf (radius)' : 'Shelf (corner cut 45°)', 'Shelf', z - t / 2, z + t / 2, 20, pk.shelves); }
  const arcOuter = (Math.PI * r) / 2;
  if (!fixed) {
    // right side stops 4 mm behind the end of the curve
    box('SIDE-R', 'Right side', 'SideRight', [W - t, C[1] + 4, z0], [W, D, z0 + H], body);
    box('FRONT-S', 'Curved front', 'Front', [xs, yF0, fz0], [C[0], -2, fz1], front, { seg: true });
    band(prims, 'FRONT-R', 'Curved front', 'Front', C[0], C[1], r - ft, r, -90, 0, fz0, fz1, n, front);
    const dev = C[0] - xs + arcOuter;
    hardware.push({ code: S.hinge, name: 'Hinge (curved door)', qty: hingeQty(fz1 - fz0), unit: 'pcs' });
    notes.push(`Curved front: developed ${Math.round(dev)} mm = straight ${Math.round(C[0] - xs)} + arc ${Math.round(arcOuter)} (outer R${Math.round(r)}, inner R${Math.round(r - ft)}).`);
    notes.push('Right side trimmed: 4 mm gap after the end of the curve.');
    frontPart = part('FRONT-R', `Curved front R${Math.round(r)} · developed`, 'Front', dev, fz1 - fz0, ft, 1, front, { L1: S.edges.front, L2: S.edges.front, W1: S.edges.front, W2: S.edges.front });
  } else {
    // bent side: straight along the depth, a quarter arc, then an optional return in the front plane
    const ret = clamp(S.ret || 0, 0, C[0] - xs - 100);
    box('SIDE-R', 'Bent side', 'SideRight', [W - t, C[1], z0], [W, D, z0 + H], front, { seg: true });
    band(prims, 'SIDE-R-ARC', 'Bent side', 'SideRight', C[0], C[1], r - t, r, -90, 0, z0, z0 + H, n, front);
    if (ret > 0) box('SIDE-R-RET', 'Bent side', 'SideRight', [C[0] - ret, yF0, z0], [C[0], yF0 + t, z0 + H], front, { seg: true });
    box('DOOR', 'Door', 'Front', [xs, yF0, fz0], [C[0] - ret - 3, -2, fz1], front);
    const dev = D - C[1] + arcOuter + ret;
    hardware.push({ code: S.hinge, name: 'Hinge', qty: hingeQty(fz1 - fz0), unit: 'pcs' });
    notes.push(`Bent side: developed ${Math.round(dev)} mm (straight ${Math.round(D - C[1])} + arc ${Math.round(arcOuter)} + return ${Math.round(ret)}), R${Math.round(r)}; square door.`);
    sidePart = part('SIDE-R', `Bent side R${Math.round(r)} · developed`, 'SideRight', dev, H, t, 1, front, { L1: S.edges.body, L2: S.edges.body, W1: '-', W2: '-' });
  }
  // kickboard: bent along the curve, or straight boards with a 45° corner piece (no bending), or none
  const km = S.kickMode === 'chamfer' || S.kickMode === 'none' ? S.kickMode : 'curved';
  if (z0 > 0 && S.kickboard !== false && km !== 'none') {
    const kr0 = rc - 66, kr1 = rc - 50;
    box('KICK', 'Kickboard', 'Kick', [0, 50, 0], [C[0], 66, z0 - 3], S.mat.kick, { thickness: 16, seg: true });
    if (km === 'curved') {
      if (kr0 > 5) band(prims, 'KICK-R', 'Kickboard', 'Kick', C[0], C[1], kr0, kr1, -90, 0, 0, z0 - 3, Math.max(6, n / 2), S.mat.kick);
      kickParts.push(part('KICK-R', `Curved kickboard R${Math.round(kr1)} · developed`, 'Kick', C[0] + (Math.PI * kr1) / 2, z0 - 3, 16, 1, S.mat.kick));
    } else if (kr0 > 5) {
      const kr = kr0 + 8, dl = kr * Math.SQRT2;
      prims.push({ t: 'box', code: 'KICK-D', label: 'Kickboard corner piece', role: 'Kick', tag: 'Cabinets', pos: [C[0], C[1] - kr, 0], rotZ: 45, min: [0, -8, 0], size: [dl, 16, z0 - 3], mat: S.mat.kick, seg: true });
      box('KICK-S', 'Kickboard return', 'Kick', [C[0] + kr - 8, C[1], 0], [C[0] + kr + 8, D - 60, z0 - 3], S.mat.kick, { thickness: 16, seg: true });
      kickParts.push(part('KICK', 'Kickboard front', 'Kick', C[0], z0 - 3, 16, 1, S.mat.kick));
      kickParts.push(part('KICK-D', 'Kickboard corner piece · both ends mitred 22.5°', 'Kick', dl, z0 - 3, 16, 1, S.mat.kick));
      kickParts.push(part('KICK-S', 'Kickboard return along the side', 'Kick', D - 60 - C[1], z0 - 3, 16, 1, S.mat.kick));
      notes.push('Kickboard: straight front, a 45° corner piece and a return along the side — no bending.');
    }
  }
  const a45 = -45 * DEG;
  legs(prims, hardware, S, [[60, 60], [60, D - 60], [C[0] + (rc - 60) * Math.cos(a45), C[1] + (rc - 60) * Math.sin(a45)], [W - 60, D - 60]], kit);
  const parts = kit.cutList(prims.filter((p) => !p.seg), S);
  const bandE = { L1: S.edges.body, L2: '-', W1: '-', W2: '-' };
  const cutTxt = (curved, rr) => (curved ? `radius R${Math.round(rr)}` : 'corner cut 45°');
  if (!rails) parts.push(part('TOP-R', `Top · ${cutTxt(pk.tb, rc)}`, 'Top', W - 2 * t, D, t, 1, body, bandE));
  else parts.push(part('RAIL-F-R', `Front rail · bent R${Math.round(rc)} / R${Math.round(Math.max(rc - rd, 0.5))} · developed`, 'Rail', C[0] - t + (Math.PI * (rc - rd / 2)) / 2, rd, t, 1, body, bandE));
  parts.push(part('BOTTOM-R', `Bottom · ${cutTxt(pk.tb, rc)}`, 'Bottom', W - 2 * t, D, t, 1, body, bandE));
  if (ns) parts.push(part('SHELF-R', `Shelf · ${cutTxt(pk.shelves, rc - 20)}`, 'Shelf', W - 2 * t, D - 20, t, ns, body, bandE));
  for (const p of [frontPart, sidePart, ...kickParts]) if (p) parts.push(p);
  const curvedEdges = (pk.tb ? (rails ? 1 : 2) : 0) + (pk.shelves ? ns : 0) + (rails ? 1 : 0);
  if (curvedEdges) hardware.push({ code: 'EB-CURVE', name: 'Edge banding on curved edges', qty: r1(((Math.PI * rc) / 2 / 1000) * curvedEdges), unit: 'm' });
  if (!pk.tb || (ns && !pk.shelves)) notes.push(`Radius parts: ${[fixed ? 'bent side' : 'curved front', pk.tb && (rails ? 'bottom' : 'top/bottom'), pk.shelves && ns && 'shelves'].filter(Boolean).join(', ')}; the other corner parts are cut straight at 45°.`);
  if (railNote) notes.push(railNote);
  if (S.corner === 'left') mirror(prims, W);
  return finish(prims, parts, hardware, notes, kit);
}

// ---------------------------------------------------------------- quarter-round open shelf
function buildShelf(S, kit) {
  const R = S.w, H = S.h, t = S.t, z0 = S.plinth || 0, n = clamp(Math.round(S.seg || 24), 6, 48);
  const D = R, rin = clamp(S.rin || 0, 0, R - 80);
  const prims = [], hardware = [], notes = [];
  const body = S.mat.body;
  // uprights: one along the wall (back), one against the neighbouring unit (left)
  prims.push({ t: 'box', code: 'BACK', label: 'Back upright', role: 'Divider', tag: 'Cabinets', min: [0, D - t, z0], size: [R, t, H], mat: body });
  if (S.sideUpright !== false) prims.push({ t: 'box', code: 'SIDE-L', label: 'Side upright', role: 'SideLeft', tag: 'Cabinets', min: [0, 0, z0], size: [t, R - t, H], mat: body });
  const ns = Math.max(0, Math.round(S.shelves || 0)) + 2;
  for (let i = 0; i < ns; i++) {
    const z = i === 0 ? z0 : i === ns - 1 ? z0 + H - t : z0 + ((H - t) * i) / (ns - 1);
    if (rin > 0) band(prims, `SHELF-${i + 1}`, 'Quarter-round shelf', 'Shelf', 0, D, rin, R, -90, 0, z, z + t, n, body);
    else sector(prims, `SHELF-${i + 1}`, 'Quarter-round shelf', 'Shelf', 0, D, R, -90, 0, z, z + t, n, body);
  }
  if (z0 > 0 && S.kickboard !== false && R > 120) {
    band(prims, 'KICK', 'Kickboard', 'Kick', 0, D, R - 66, R - 50, -90, 0, 0, z0 - 3, Math.max(6, n / 2), S.mat.kick);
    legs(prims, hardware, S, [[60, D - 60], [R * 0.55, D - R * 0.55], [R - 60, D - 60]], kit);
  }
  const parts = kit.cutList(prims.filter((p) => !p.seg), S);
  const arc = (Math.PI * R) / 2;
  parts.push(part('SHELF-Q', `Quarter-round shelf R${Math.round(R)}${rin ? ` / inner R${Math.round(rin)}` : ''} · arc ${Math.round(arc)}`, 'Shelf', R, R, t, ns, body, { L1: S.edges.body, L2: '-', W1: '-', W2: '-' }));
  if (z0 > 0 && R > 120) parts.push(part('KICK-Q', `Curved kickboard R${Math.round(R - 50)} · developed`, 'Kick', (Math.PI * (R - 50)) / 2, z0 - 3, 16, 1, S.mat.kick));
  hardware.push({ code: 'EB-CURVE', name: 'Edge banding on curved edges', qty: r1((arc / 1000) * ns * (rin ? 2 : 1)), unit: 'm' });
  hardware.push({ code: 'SH-PIN', name: 'Shelf connector', qty: 4 * (ns - 2), unit: 'pcs' });
  notes.push(`${ns} quarter-round shelves R${Math.round(R)}: curved edge ${Math.round(arc)} mm each.`);
  if (S.corner === 'left') mirror(prims, R);
  return finish(prims, parts, hardware, notes, kit);
}

// ---------------------------------------------------------------- bent end panel
function buildPanel(S, kit) {
  const W = S.w, H = S.h, D = S.d, t = S.t, z0 = S.plinth || 0, n = clamp(Math.round(S.seg || 24), 6, 48);
  const r = clamp(S.radius ?? 150, t + 10, Math.min(W, D) - 1);
  const ret = W - r, C = [W - r, r], mat = S.mat.front;
  const prims = [];
  prims.push({ t: 'box', code: 'SIDE', label: 'Curved end panel', role: 'EndPanel', tag: 'Cabinets', min: [W - t, r, 0], size: [t, D - r, z0 + H], mat, seg: true });
  band(prims, 'ARC', 'Curved end panel', 'EndPanel', C[0], C[1], r - t, r, -90, 0, 0, z0 + H, n, mat);
  if (ret > 0.5) prims.push({ t: 'box', code: 'RET', label: 'Curved end panel', role: 'EndPanel', tag: 'Cabinets', min: [0, 0, 0], size: [ret, t, z0 + H], mat, seg: true });
  const dev = D - r + (Math.PI * r) / 2 + ret;
  const parts = [part('END-R', `Curved end panel R${Math.round(r)} · developed`, 'EndPanel', dev, z0 + H, t, 1, mat, { L1: S.edges.front, L2: S.edges.front, W1: S.edges.front, W2: S.edges.front })];
  if (S.corner === 'left') mirror(prims, W);
  return finish(prims, parts, [], [`Developed ${Math.round(dev)} mm = side ${Math.round(D - r)} + arc ${Math.round((Math.PI * r) / 2)} + return ${Math.round(ret)}.`], kit);
}

// ---------------------------------------------------------------- rounded-corner panel
/** Wedge boxes of a sector in the panel plane (x, z): rotZ 90 turns local x into the panel normal. */
function planeSector(out, code, cx, cz, r, b0, b1, t, n, mat) {
  const d = (b1 - b0) / n, half = Math.abs(d) * DEG / 2, c = 2 * r * Math.sin(half) + 0.6, l = r * Math.cos(half);
  for (let k = 0; k < n; k++) {
    const b = b0 + (k + 0.5) * d;
    out.push({ t: 'box', code: `${code}-${k + 1}`, label: 'Panel', role: 'Front', tag: 'Cabinets', pos: [cx, 0, cz], rotZ: 90, rotX: 90 - b, min: [0, -c / 2, 0], size: [t, c, l], mat, seg: true });
  }
}
function buildFront(S, kit) {
  const W = S.w, H = S.h, t = S.ft || S.t, z0 = S.plinth || 0, n = clamp(Math.round(S.seg || 24), 6, 48);
  const set = new Set(S.corners === 'all' ? ['tl', 'tr', 'bl', 'br'] : S.corners === 'top' ? ['tl', 'tr'] : S.corners === 'bottom' ? ['bl', 'br'] : [S.corners || 'tr']);
  const r = clamp(S.radius ?? 100, 1, Math.min(W, H) / 2);
  const prims = [], mat = S.mat.front;
  const B = (code, x0, za, x1, zb) => { if (x1 - x0 > 0.1 && zb - za > 0.1) prims.push({ t: 'box', code, label: 'Panel', role: 'Front', tag: 'Cabinets', min: [x0, 0, z0 + za], size: [x1 - x0, t, zb - za], mat, seg: true }); };
  B('MID', r, 0, W - r, H);
  B('LEFT', 0, set.has('bl') ? r : 0, r, set.has('tl') ? H - r : H);
  B('RIGHT', W - r, set.has('br') ? r : 0, W, set.has('tr') ? H - r : H);
  const C = { tr: [W - r, H - r, 0, 90], tl: [r, H - r, 90, 180], bl: [r, r, 180, 270], br: [W - r, r, 270, 360] };
  for (const k of set) { const [cx, cz, b0, b1] = C[k]; planeSector(prims, `R-${k.toUpperCase()}`, cx, z0 + cz, r, b0, b1, t, n, mat); }
  const corners = [...set].map((k) => ({ tl: 'top left', tr: 'top right', bl: 'bottom left', br: 'bottom right' })[k]).join(', ');
  const eb = (2 * (W + H) - set.size * (2 * r - (Math.PI * r) / 2)) / 1000;
  const parts = [part('PANEL-R', `Panel with R${Math.round(r)} corners (${corners})`, 'Front', W, H, t, 1, mat, { L1: S.edges.front, L2: S.edges.front, W1: S.edges.front, W2: S.edges.front })];
  return finish(prims, parts, [{ code: 'EB-CURVE', name: 'Edge banding incl. radius corners', qty: r1(eb), unit: 'm' }], [`${set.size} corner${set.size > 1 ? 's' : ''} R${Math.round(r)} (max ${Math.round(Math.min(W, H) / 2)}).`], kit);
}

// ---------------------------------------------------------------- registration
register.cabinetType('radiusUnit', { label: 'Radius end unit', floor: true, build: buildUnit });
register.cabinetType('radiusShelf', { label: 'Quarter-round open shelf', floor: true, build: buildShelf });
register.cabinetType('radiusPanel', { label: 'Curved end panel', floor: false, build: buildPanel });
register.cabinetType('radiusFront', { label: 'Rounded-corner panel', floor: false, build: buildFront });

const item = (code, name, type, over) => { const spec = defaultSpec(type, { topMode: 'full', zones: [], ...over }); return { code, category: 'Radius units', name, type, spec, w: spec.w, h: spec.h, d: spec.d }; };
const items = [];
for (const side of ['right', 'left']) {
  const S = side === 'right' ? 'R' : 'L', sl = side === 'right' ? 'right' : 'left';
  for (const [w, r] of [[300, 250], [450, 300], [600, 300]]) items.push(item(`RE${w}-R${r}-${S}`, `Radius end unit ${w} · R${r} · ${sl}`, 'radiusUnit', { w, radius: r, corner: side, rmode: 'curved', shelves: 1, seg: 24 }));
  items.push(item(`REF450-R200-${S}`, `Radius end unit 450 · bent side R200 · ${sl}`, 'radiusUnit', { w: 450, radius: 200, corner: side, rmode: 'fixed', ret: 0, shelves: 1, seg: 24 }));
  items.push(item(`RW300-R250-${S}`, `Radius wall unit 300×720 · R250 · ${sl}`, 'radiusUnit', { w: 300, h: 720, d: 320, plinth: 0, mountZ: 1450, radius: 250, corner: side, rmode: 'curved', shelves: 2, seg: 24 }));
  items.push(item(`RT400-R300-${S}`, `Radius tall unit 400×2100 · R300 · ${sl}`, 'radiusUnit', { w: 400, h: 2100, d: 560, radius: 300, corner: side, rmode: 'curved', shelves: 4, seg: 24 }));
  for (const R of [300, 400]) items.push(item(`RS${R}-${S}`, `Quarter-round open shelf R${R} · ${sl}`, 'radiusShelf', { w: R, d: R, h: 720, radius: R, corner: side, shelves: 1, seg: 24 }));
  items.push(item(`RSW300-${S}`, `Quarter-round wall shelf R300×720 · ${sl}`, 'radiusShelf', { w: 300, d: 300, h: 720, plinth: 0, mountZ: 1450, radius: 300, corner: side, shelves: 2, seg: 24 }));
  items.push(item(`RP560-R150-${S}`, `Curved end panel 560 · R150 · ${sl}`, 'radiusPanel', { w: 200, d: 580, h: 820, t: 18, plinth: 0, radius: 150, corner: side, seg: 24 }));
}
items.push(item('RF600-R100', 'Rounded-corner panel 600×720 · R100', 'radiusFront', { w: 600, h: 720, d: 18, plinth: 0, radius: 100, corners: 'tr', seg: 24 }));
items.push(item('RF450-R50A', 'Rounded panel 450×720 · R50 all corners', 'radiusFront', { w: 450, h: 720, d: 18, plinth: 0, radius: 50, corners: 'all', seg: 12 }));
register.category('Radius units');
register.catalog(items);

const RADIUS_TYPES = new Set(['radiusUnit', 'radiusShelf', 'radiusPanel', 'radiusFront']);
register.inspector({
  id: 'radius',
  title: 'Radius',
  applies: (s) => RADIUS_TYPES.has(s.type),
  html(s, h) {
    const sideSel = s.type !== 'radiusFront' ? h.sel(h.S('corner'), 'Rounded side', s.corner || 'right', [['right', 'Right'], ['left', 'Left']]) : h.sel(h.S('corners'), 'Rounded corners', s.corners || 'tr', [['tr', 'Top right'], ['tl', 'Top left'], ['br', 'Bottom right'], ['bl', 'Bottom left'], ['top', 'Both top'], ['bottom', 'Both bottom'], ['all', 'All four']]);
    return `<div class="fields">
      ${s.type !== 'radiusShelf' ? h.num(h.S('radius'), 'Radius', s.radius ?? 250, 'min="10" step="10"') : h.num(h.S('rin'), 'Inner radius', s.rin || 0, 'min="0" step="10"')}
      ${sideSel}
      ${s.type === 'radiusUnit' ? h.sel(h.S('rmode'), 'Variant', s.rmode || 'curved', [['curved', 'Curved front'], ['fixed', 'Bent side, square door']]) : ''}
      ${s.type === 'radiusUnit' && s.rmode === 'fixed' ? h.num(h.S('ret'), 'Side return', s.ret || 0, 'min="0" step="10"') : ''}
      ${s.type === 'radiusUnit' ? h.sel(h.S('pkg'), 'Parts that follow the radius', s.pkg || (s.rmode === 'fixed' ? 'sideTbShelves' : 'full'), s.rmode === 'fixed' ? [['side', 'Bent side only'], ['sideTb', 'Bent side + top/bottom'], ['sideTbShelves', 'Bent side + top/bottom + shelves']] : [['full', 'Front + top/bottom + shelves'], ['frontTb', 'Front + top/bottom'], ['front', 'Curved front only']], 'span')
        + h.sel(h.S('topMode'), 'Top', s.topMode || 'full', [['full', 'Full top'], ['rails', 'Two rails (front rail bent)']]) + (s.topMode === 'rails' ? h.num(h.S('railDepth'), 'Rail depth', s.railDepth || 100, 'min="40" step="10"') : '')
        + h.sel(h.S('kickMode'), 'Kickboard', s.kickMode || 'curved', [['curved', 'Bent along the curve'], ['chamfer', 'Straight with a 45° corner piece'], ['none', 'None']]) : ''}
      ${h.num(h.S('seg'), 'Segments per 90°', s.seg || 24, 'min="6" max="48"')}</div>
      <p class="hint">Curved parts are listed with their radius and developed length in the cut list.</p>`;
  },
});

register.sq({
  'Radius units': 'Elemente me radius', 'Radius end unit': 'Element fundor me radius', 'Quarter-round open shelf': 'Raft i hapur çerek-rrethi', 'Curved end panel': 'Panel fundor i lakuar', 'Rounded-corner panel': 'Panel me qoshe të rrumbullakëta',
  'Radius': 'Rrezja', 'Inner radius': 'Rrezja e brendshme', 'Rounded side': 'Ana e rrumbullakët', 'Rounded corners': 'Qoshet e rrumbullakëta', 'Variant': 'Varianti', 'Curved front': 'Front i lakuar', 'Bent side, square door': 'Anësore e lakuar, derë e drejtë',
  'Side return': 'Kthimi i anësores', 'Segments per 90°': 'Segmente për 90°', 'Top right': 'Lart djathtas', 'Top left': 'Lart majtas', 'Bottom right': 'Poshtë djathtas', 'Bottom left': 'Poshtë majtas', 'Both top': 'Të dyja lart', 'Both bottom': 'Të dyja poshtë', 'All four': 'Të katërta',
  'Curved parts are listed with their radius and developed length in the cut list.': 'Pjesët e lakuara shfaqen në listën e prerjes me rrezen dhe gjatësinë e shpalosur.',
  'Parts that follow the radius': 'Pjesët që ndjekin rrezen', 'Bent side only': 'Vetëm anësorja e lakuar', 'Bent side + top/bottom': 'Anësorja e lakuar + kapaku/fundi', 'Bent side + top/bottom + shelves': 'Anësorja e lakuar + kapaku/fundi + raftet',
  'Front + top/bottom + shelves': 'Fronti + kapaku/fundi + raftet', 'Front + top/bottom': 'Fronti + kapaku/fundi', 'Curved front only': 'Vetëm fronti i lakuar', 'Full top': 'Kapak i plotë', 'Two rails (front rail bent)': 'Dy traversa (traversa e përparme e lakuar)',
  'Rail depth': 'Thellësia e traversës', Kickboard: 'Coklla', 'Bent along the curve': 'E lakuar sipas harkut', 'Straight with a 45° corner piece': 'E drejtë me një pjesë qosheje 45°', None: 'Asnjë',
  'Front rail (bent)': 'Traversa e përparme (e lakuar)', 'Rear rail': 'Traversa e pasme', 'Kickboard corner piece': 'Pjesa e qoshes së cokllës', 'Kickboard return': 'Kthimi i cokllës',
  'Bottom (corner cut 45°)': 'Fundi (qoshe e prerë 45°)', 'Top (corner cut 45°)': 'Kapaku (qoshe e prerë 45°)', 'Shelf (corner cut 45°)': 'Rafti (qoshe e prerë 45°)',
});
