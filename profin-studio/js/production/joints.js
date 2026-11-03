// PROFIN free-design joinery: pieces of furniture drawn with the Board tool (boards grouped into a piece)
// get the joints a cabinet maker would use, the hardware they need, edge banding on the real visible
// edges, grain for nesting and machining operations in the same op format as the cabinet pipeline.
//
// Pure module (no DOM): used by the CNC job (machining.js buildJob), by the reports through the board hook
// that js/modules/joinery.js installs, and by Node tests.
//
// Piece = a group definition with at least two DIRECT board children (kind 'panel'). Boards of nested
// groups belong to that nested group's own piece. Coordinates are group-local mm (SketchUp axes).
//
// Joint detection (from geometry only): board A's EDGE meets board B's FACE when A's end plane lies on
// B's face plane (±1 mm), A's thickness is supported by B (≥ half of it), and they overlap ≥ 20 mm along
// the joint line. Kinds: butt (both boards ≥ 11 mm), panel (thin A in a groove / rebate of B), nails (thick
// A against a thin back on the outside of the piece), pins (adjustable shelf on shelf pins), touch (contact,
// no fixing). The stored state lives on the group definition: def.spec.joinery (see docs/FREE_DESIGN.md).

import { board as boardMat } from '../core/materials.js';
import { OPKIT, CONNECTOR_RECIPES, worldToPanel, validatePanel, machineUnitData, insetPolygon } from './machining.js';
import { sha1 } from './barcode.js';

const r2 = (v) => Math.round(v * 100) / 100;
const TOL = 1.0, THIN = 10;

/** Workshop ("house") defaults. Spacing: first fixing `edge` mm from the joint end, then a multiple of
 *  `pitch` (System 32), at most `gaps[type]` apart. Depths in mm. */
export const HOUSE_DEFAULTS = {
  type: 'camdowel', fixedShelf: 'same', panel: 'groove', recipe: 'CAM15-B34',
  edge: 37, pitch: 32, gaps: { dowel: 128, confirmat: 256, cam: 600, biscuit: 200 },
  grooveDepth: 8, dadoDepth: 6, pinClear: 1, pinEdge: 37, nailGap: 150,
};
let HOUSE = () => null;
/** Where the workshop defaults come from: () → partial HOUSE_DEFAULTS or null (joinery.js reads localStorage). */
export function setHouseSource(fn) { HOUSE = typeof fn === 'function' ? fn : () => null; }
export function houseSettings() {
  let h = null;
  try { h = HOUSE(); } catch { h = null; }
  return { ...HOUSE_DEFAULTS, ...(h || {}), gaps: { ...HOUSE_DEFAULTS.gaps, ...(h?.gaps || {}) } };
}

/** Joint types: label, which kinds may use it, hardware per fixing. */
export const JOINT_TYPES = {
  dowel: { label: 'Dowels', kinds: ['butt'] },
  camdowel: { label: 'Cam + dowel', kinds: ['butt'] },
  cam: { label: 'Cam connectors', kinds: ['butt'] },
  confirmat: { label: 'Confirmat screws', kinds: ['butt'] },
  biscuit: { label: 'Biscuits (slots)', kinds: ['butt'] },
  housing: { label: 'Housing (dado)', kinds: ['butt'] },
  groove: { label: 'Groove', kinds: ['panel'] },
  rebate: { label: 'Rebate', kinds: ['panel'] },
  nails: { label: 'Screws / nails', kinds: ['nails', 'panel'] },
  pins: { label: 'Shelf pins', kinds: ['pins'] },
  none: { label: 'No fixing', kinds: ['butt', 'panel', 'nails', 'touch'] },
};
export const HOUSE_TYPES = ['dowel', 'camdowel', 'confirmat', 'biscuit'];
export const typesFor = (kind) => Object.keys(JOINT_TYPES).filter((t) => JOINT_TYPES[t].kinds.includes(kind));

export const HW_CODES = {
  dowel: ['DW-8X35', 'Wooden dowel Ø8 × 35'], cam: ['CN-CAM15', 'Cam connector Ø15 with bolt'], confirmat: ['CN-CONF7', 'Confirmat screw 7 × 50'],
  cap: ['CN-CAP7', 'Cover cap for confirmat'], biscuit: ['CN-BISC20', 'Biscuit (lamello) size 20'], nail: ['CN-SCREW35', 'Back-panel screw 3.5 × 16'], pin: ['SP-PIN', 'Shelf support pin'],
};

const ROLE_NAMES = { SideLeft: 'Left side', SideRight: 'Right side', Divider: 'Divider', Top: 'Top', Bottom: 'Bottom', FixedShelf: 'Shelf', Shelf: 'Shelf (adjustable)', Back: 'Back', Rail: 'Rail', Panel: 'Panel' };

// ------------------------------------------------------------------ shapes (team S contract, docs/FREE_DESIGN.md S1–S3)
/** Tessellated closed loop [[x, y]…] from a bulge loop [[x, y, b]…]. */
export function tessLoop(loop, step = Math.PI / 18) {
  const out = [];
  const n = loop?.length || 0;
  for (let i = 0; i < n; i++) {
    const a = loop[i], b = loop[(i + 1) % n], bu = +a[2] || 0;
    out.push([a[0], a[1]]);
    if (Math.abs(bu) < 1e-9) continue;
    const cx = b[0] - a[0], cy = b[1] - a[1], L = Math.hypot(cx, cy);
    if (L < 1e-9) continue;
    const nl = [-cy / L, cx / L], s = (bu * L) / 2, mid = [(a[0] + b[0]) / 2 - nl[0] * s, (a[1] + b[1]) / 2 - nl[1] * s];
    const r = (L * (1 + bu * bu)) / (4 * Math.abs(bu)), c = [mid[0] + nl[0] * r * Math.sign(bu), mid[1] + nl[1] * r * Math.sign(bu)];
    const a0 = Math.atan2(a[1] - c[1], a[0] - c[0]), th = 4 * Math.atan(bu), k = Math.max(2, Math.ceil(Math.abs(th) / step));
    for (let j = 1; j < k; j++) out.push([c[0] + r * Math.cos(a0 + (th * j) / k), c[1] + r * Math.sin(a0 + (th * j) / k)]);
  }
  return out.map(([x, y]) => [r2(x), r2(y)]);
}
const area = (lp) => lp.reduce((t, p, i) => { const q = lp[(i + 1) % lp.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
export function pointInPoly([x, y], lp) {
  let inside = false;
  for (let i = 0, j = lp.length - 1; i < lp.length; j = i++) {
    const [xi, yi] = lp[i], [xj, yj] = lp[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function distToPoly([x, y], lp) {
  let d = Infinity;
  for (let i = 0; i < lp.length; i++) {
    const a = lp[i], b = lp[(i + 1) % lp.length], vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / l2));
    d = Math.min(d, Math.hypot(x - a[0] - t * vx, y - a[1] - t * vy));
  }
  return d;
}
/** The board's shape in the S2 face frame: { axis, U, V, outline, holes, edgeProfiles } (tessellated) or null. */
export function boardShape(spec, part) {
  const sh = part?.shape;
  const src = sh?.outline?.length > 2 ? sh : spec?.outline?.length > 2 ? spec : null;
  if (!src) return null;
  const dims = { x: spec.w, y: spec.d, z: spec.h };
  const axis = sh?.axis || spec.outlineAxis || Object.entries(dims).sort((a, b) => a[1] - b[1])[0][0];
  const U = axis === 'x' ? spec.d : spec.w, V = axis === 'z' ? spec.d : spec.h;
  // part.shape loops are already scaled to the current size (S3); raw spec loops scale by outlineSize (S2)
  const [U0, V0] = sh ? [U, V] : spec.outlineSize || [U, V];
  const sc = (lp) => lp.map(([x, y, b]) => [(x * U) / (U0 || U), (y * V) / (V0 || V), b || 0]);
  const fix = (lp, ccw) => { const t = tessLoop(sc(lp)); return (area(t) > 0) === ccw ? t : t.reverse(); };
  return { axis, U, V, outline: fix(src.outline, true), holes: (src.holes || []).filter((h) => h?.length > 1).map((h) => fix(h, false)), edgeProfiles: src.edgeProfiles || null, raw: sc(src.outline) };
}
/** Face point (u, v) of a board in its own local box (board occupies [0, T] along the thickness axis). */
const faceToLocal = (axis, u, v, t = 0) => (axis === 'z' ? [u, v, t] : axis === 'y' ? [u, t, v] : [t, u, v]);

// ------------------------------------------------------------------ boards of a piece
const rotZ = ([x, y, z], deg, o = [0, 0, 0]) => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [o[0] + x * c - y * s, o[1] + x * s + y * c, o[2] + z]; };
const isQuarter = (deg) => Math.abs((((deg % 90) + 90) % 90)) < 1e-6 || Math.abs((((deg % 90) + 90) % 90) - 90) < 1e-6;

/** Direct board children of a group definition (index, child, definition). */
export function directBoards(def, lookup) {
  const out = [];
  (def?.spec?.children || []).forEach((ch, i) => { const cd = lookup(ch.defId); if (cd?.kind === 'panel') out.push({ i, ch, cd }); });
  return out;
}
/** Is this group a piece (≥ 2 direct boards, joinery not switched off)? */
export const isPiece = (def, lookup) => def?.kind === 'group' && def.spec?.joinery?.off !== true && directBoards(def, lookup).length >= 2;

function pieceBoards(def, lookup, build) {
  return directBoards(def, lookup).map(({ i, ch, cd }, n) => {
    const raw = build(cd, lookup) || {};
    const part = raw.parts?.[0] || {};
    const s = cd.spec || {}, size = [+s.w || 1, +s.d || 1, +s.h || 1], rot = +ch.rot || 0, pos = (ch.pos || [0, 0, 0]).slice();
    const quarter = isQuarter(rot);
    const pts = [];
    for (const a of [0, 1]) for (const b of [0, 1]) for (const c of [0, 1]) pts.push(rotZ([a * size[0], b * size[1], c * size[2]], rot, pos));
    const min = [0, 1, 2].map((k) => r2(Math.min(...pts.map((p) => p[k])))), max = [0, 1, 2].map((k) => r2(Math.max(...pts.map((p) => p[k]))));
    const sz = max.map((v, k) => v - min[k]);
    let ta = 0;
    for (let k = 1; k < 3; k++) if (sz[k] < sz[ta]) ta = k;
    return { key: String(i), idx: i, n, code: `B${n + 1}`, defId: cd.id, def: cd, spec: s, part, raw, size, rot, pos, quarter, min, max, ta, T: r2(sz[ta]), shape: boardShape(s, part) };
  });
}

/** Is a piece point on the board's real (shaped) face? Plain boards: always. */
function onShape(B, w) {
  if (!B.shape) return true;
  const l = rotZ([w[0] - B.pos[0], w[1] - B.pos[1], w[2] - B.pos[2]], -B.rot);
  const q = B.shape.axis === 'z' ? [l[0], l[1]] : B.shape.axis === 'y' ? [l[0], l[2]] : [l[1], l[2]];
  return pointInPoly(q, B.shape.outline) || distToPoly(q, B.shape.outline) < 1.5;
}
/** Board-local point → piece coordinates. */
const boardToPiece = (B, p) => rotZ(p, B.rot, B.pos);

// ------------------------------------------------------------------ detection
const ov = (a0, a1, b0, b1) => [Math.max(a0, b0), Math.min(a1, b1)];
/** Raw contacts: A's edge on B's face. */
export function detectContacts(boards) {
  const out = [];
  for (const A of boards) for (const B of boards) {
    if (A === B || !A.quarter || !B.quarter) continue;
    const k = B.ta;
    if (A.ta === k) continue;
    const gHi = B.min[k] - A.max[k], gLo = A.min[k] - B.max[k], hi = Math.abs(gHi) <= Math.abs(gLo), gap = hi ? gHi : gLo;
    if (Math.abs(gap) > TOL) continue;
    const ja = 3 - k - A.ta;
    const oT = ov(A.min[A.ta], A.max[A.ta], B.min[A.ta], B.max[A.ta]);
    let oJ = ov(A.min[ja], A.max[ja], B.min[ja], B.max[ja]);
    if (oT[1] - oT[0] < 0.5 * A.T - 0.01) continue;
    // a shaped A touches only where its outline really runs along that end
    if (A.shape) {
      const plane = hi ? A.max[k] : A.min[k];
      const pts = A.shape.outline.map(([u, v]) => boardToPiece(A, faceToLocal(A.shape.axis, u, v, A.T / 2))).filter((w) => Math.abs(w[k] - plane) < 0.6);
      if (pts.length < 2) continue;
      oJ = ov(oJ[0], oJ[1], Math.min(...pts.map((w) => w[ja])), Math.max(...pts.map((w) => w[ja])));
    }
    if (oJ[1] - oJ[0] < 20) continue;
    out.push({ id: `${A.key}>${B.key}`, A, B, k, ja, dir: hi ? 1 : -1, plane: hi ? B.min[k] : B.max[k], j0: r2(oJ[0]), j1: r2(oJ[1]), t0: r2(oT[0]), t1: r2(oT[1]), len: r2(oJ[1] - oJ[0]) });
  }
  return out;
}

/** Roles from position: horizontal boards top / bottom / shelves, uprights sides / dividers, thin backs. */
function assignRoles(boards, contacts, state) {
  const adj = new Set(state.adjustable || []);
  const hz = boards.filter((b) => b.ta === 2 && b.T > THIN), vt = boards.filter((b) => b.ta === 0 && b.T > THIN);
  const zTop = Math.max(...boards.map((b) => b.max[2])), zBot = Math.min(...hz.map((b) => b.min[2]));
  const xs = vt.map((b) => b.min[0]);
  for (const b of boards) {
    if (b.T <= THIN) b.role = b.ta === 1 ? 'Back' : 'Panel';
    else if (b.ta === 2) {
      const sup = contacts.some((c) => c.A === b && c.B.ta !== 2) || contacts.some((c) => c.B === b && c.A.ta !== 2 && c.A.T > THIN);
      if (Math.abs(b.max[2] - zTop) < 1) b.role = 'Top';
      else if (hz.length > 1 && Math.abs(b.min[2] - zBot) < 1 && !adj.has(b.key)) b.role = 'Bottom';
      else b.role = adj.has(b.key) && sup ? 'Shelf' : 'FixedShelf';
    } else if (b.ta === 0) b.role = vt.length > 1 && b.min[0] <= Math.min(...xs) + 0.5 ? 'SideLeft' : vt.length > 1 && b.min[0] >= Math.max(...xs) - 0.5 ? 'SideRight' : vt.length === 1 ? 'SideLeft' : 'Divider';
    else b.role = b.size[2] <= 250 || Math.min(b.max[0] - b.min[0], b.max[2] - b.min[2]) <= 250 ? 'Rail' : 'Panel';
    const lbl = String(b.spec.label || '').trim();
    b.name = (!lbl || lbl === 'Board' ? ROLE_NAMES[b.role] || 'Board' : lbl) + (b.part.shaped ? ' · shaped' : '');
  }
  // the same name twice (shelves, brackets): number them bottom-up, then left to right
  const byName = new Map();
  for (const b of boards) (byName.get(b.name) || byName.set(b.name, []).get(b.name)).push(b);
  for (const [nm, list] of byName) if (list.length > 1) list.sort((a, c) => a.min[2] - c.min[2] || a.min[0] - c.min[0] || a.min[1] - c.min[1]).forEach((b, i) => { b.name = nm.replace(/( · shaped)?$/, ` ${i + 1}$1`); });
}

/** Kind of a contact (see header) and its default type from the house settings. */
function classify(c, pieceBox, house) {
  const { A, B } = c;
  if (A.role === 'Shelf') return B.T > THIN && B.ta !== 2 ? { kind: 'pins', def: 'pins' } : { kind: 'touch', def: 'none' };
  if (A.T <= THIN && B.T > THIN) {
    const t = A.ta, flush = Math.abs(A.max[t] - B.max[t]) < 1 || Math.abs(A.min[t] - B.min[t]) < 1;
    return { kind: 'panel', def: flush ? 'rebate' : house.panel === 'rebate' ? 'rebate' : 'groove', flush };
  }
  if (B.T <= THIN && A.T > THIN) {
    // the thin board's far face on the outside of the piece = a back fixed onto the edges
    const far = c.dir > 0 ? B.max[c.k] : B.min[c.k], out = c.dir > 0 ? pieceBox.max[c.k] : pieceBox.min[c.k];
    return Math.abs(far - out) < 1 ? { kind: 'nails', def: 'nails' } : { kind: 'touch', def: 'none' };
  }
  if (A.T <= THIN) return { kind: 'touch', def: 'none' };
  return { kind: 'butt', def: A.role === 'FixedShelf' && house.fixedShelf === 'housing' ? 'housing' : house.type };
}

// ------------------------------------------------------------------ spacing
/** Fixing positions along a joint of length `span`: first `edge` from the start, System-32 steps, ≤ gap apart. */
export function spacing(span, { edge = 37, pitch = 32, gap = 128, min1 = 80 } = {}) {
  if (span < min1) return [r2(span / 2)];
  const e = Math.min(edge, span / 4), inner = span - 2 * e;
  const n = Math.max(2, Math.ceil(inner / gap - 1e-9) + 1);
  let step = inner / (n - 1);
  if (pitch > 0 && step >= pitch) step = Math.floor(step / pitch + 1e-9) * pitch;
  return Array.from({ length: n }, (_, i) => r2(e + i * step));
}

/** Fixings of one resolved joint: { cams: [s], dowels: [s], screws: [s], biscuits: [s], nails, note }. */
export function fixingsFor(J, house) {
  const span = J.len, o = { cams: [], dowels: [], screws: [], biscuits: [], nails: 0, notes: [] };
  const sp = (gap, extra = {}) => spacing(span, { edge: house.edge, pitch: house.pitch, gap, ...extra });
  const recipe = CONNECTOR_RECIPES.find((r) => r.id === house.recipe) || CONNECTOR_RECIPES[0];
  const hostDepth = J.A.max[J.k] - J.A.min[J.k];
  let t = J.type;
  if ((t === 'cam' || t === 'camdowel') && (hostDepth < recipe.b + 10 || J.A.T < 15 || span < 60)) { o.notes.push('too small for a cam connector — dowels instead'); t = 'dowel'; }
  if (t === 'dowel') o.dowels = sp(house.gaps.dowel);
  else if (t === 'cam' || t === 'camdowel') {
    o.cams = sp(house.gaps.cam, { min1: 150 });
    if (t === 'camdowel') for (const s of o.cams) { const d = r2(s + (s < span / 2 || o.cams.length === 1 ? 32 : -32)); if (d > 12 && d < span - 12) o.dowels.push(d); }
  } else if (t === 'confirmat') o.screws = sp(house.gaps.confirmat);
  else if (t === 'biscuit') o.biscuits = span < 90 ? [] : sp(house.gaps.biscuit, { edge: Math.max(50, house.edge), pitch: 0, min1: 160 });
  else if (t === 'nails') o.nails = Math.max(2, Math.ceil(span / house.nailGap) + 1);
  if (J.type === 'biscuit' && !o.biscuits.length) o.notes.push('joint too short for a biscuit');
  o.effType = t;
  return o;
}

// ------------------------------------------------------------------ the piece model (cached)
const cache = new Map();
const busy = new Set();
/** True while a piece is being computed (the board hook then returns the plain board). */
let rawDepth = 0;
export const pieceBusy = () => busy.size > 0 || rawDepth > 0;
/** `build` with the board hook off (plain board geometry and part row). */
export const rawBuild = (build) => (d, l) => { rawDepth++; try { return build(d, l); } finally { rawDepth--; } };

/**
 * Everything about one piece: boards (adjusted boxes, roles, names), joints (kind, type, fixings), the
 * board part rows for the cut list (real cut size, edges per visible edge, grain) and the hardware.
 * `build(def, lookup)` is the raw board builder. Returns null when the group is not a piece.
 */
export function pieceModel(def, lookup, build, house = houseSettings()) {
  if (!isPiece(def, lookup)) return null;
  const kids = directBoards(def, lookup);
  const key = JSON.stringify([def.id, def.spec, kids.map((k) => k.cd.spec), house]);
  const hit = cache.get(key);
  if (hit) return hit;
  busy.add(def.id);
  let pm;
  try { pm = computePiece(def, lookup, build, house); } finally { busy.delete(def.id); }
  cache.set(key, pm);
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return pm;
}

function computePiece(def, lookup, build, house) {
  const state = def.spec.joinery || {};
  const boards = pieceBoards(def, lookup, build);
  const pieceBox = { min: [0, 1, 2].map((k) => Math.min(...boards.map((b) => b.min[k]))), max: [0, 1, 2].map((k) => Math.max(...boards.map((b) => b.max[k]))) };
  let contacts = detectContacts(boards);
  assignRoles(boards, contacts, state);
  const overrides = state.joints || {};
  const joints = contacts.map((c) => {
    const cl = classify(c, pieceBox, house);
    const ov0 = overrides[c.id] || {};
    const pieceType = cl.kind === 'butt' && state.type && JOINT_TYPES[state.type] ? state.type : null;
    let type = ov0.type && typesFor(cl.kind).includes(ov0.type) ? ov0.type : pieceType || cl.def;
    if (!typesFor(cl.kind).includes(type)) type = cl.def;
    return { ...c, kind: cl.kind, flush: !!cl.flush, defType: cl.def, type, off: !!ov0.off };
  });
  // cut sizes: housings and grooves lengthen the board into its mate, adjustable shelves get end clearance
  const adjBox = new Map(boards.map((b) => [b, { min: b.min.slice(), max: b.max.slice() }]));
  for (const J of joints) {
    if (J.off || J.A.shape) continue;
    const e = J.type === 'housing' ? house.dadoDepth : J.type === 'groove' || J.type === 'rebate' ? house.grooveDepth - 1 : J.type === 'pins' ? -house.pinClear : 0;
    if (!e) continue;
    const bx = adjBox.get(J.A);
    if (J.dir > 0) bx.max[J.k] = r2(bx.max[J.k] + e); else bx.min[J.k] = r2(bx.min[J.k] - e);
    J.ext = e;
  }
  for (const b of boards) { const bx = adjBox.get(b); b.cmin = bx.min; b.cmax = bx.max; }
  for (const J of joints) J.fix = J.off ? { cams: [], dowels: [], screws: [], biscuits: [], nails: 0, notes: [], effType: 'none' } : fixingsFor(J, house);
  // shaped boards: fixings only where both boards really are (outline, not the bounding box)
  for (const J of joints) {
    if (J.off || (!J.A.shape && !J.B.shape)) continue;
    const at = (s) => { const p = [0, 0, 0]; p[J.k] = J.plane; p[J.ja] = J.j0 + s; p[J.A.ta] = (J.t0 + J.t1) / 2; return p; };
    let n = 0;
    for (const k of ['cams', 'dowels', 'screws', 'biscuits']) J.fix[k] = J.fix[k].filter((s) => (onShape(J.A, at(s)) && onShape(J.B, at(s)) ? true : (n++, false)));
    if (n) J.fix.notes.push(`${n} fixing(s) left out — outside the shaped outline`);
  }

  // hardware
  const hw = new Map();
  const add = (k, q) => { if (!q) return; const [code, name] = HW_CODES[k]; const h = hw.get(code) || hw.set(code, { code, name, qty: 0, unit: 'pcs' }).get(code); h.qty += q; };
  for (const J of joints) {
    if (J.off) continue;
    add('dowel', J.fix.dowels.length); add('cam', J.fix.cams.length); add('confirmat', J.fix.screws.length); add('cap', J.fix.screws.length); add('biscuit', J.fix.biscuits.length); add('nail', J.fix.nails);
    if (J.type === 'pins') add('pin', 2);
  }
  // part rows: real cut size, visible edges, grain
  const hasBack = boards.filter((b) => b.T <= THIN && b.ta === 1);
  const grainSet = state.grain || {};
  const parts = boards.map((b) => {
    const inPlane = [0, 1, 2].filter((k) => k !== b.ta);
    const csz = [0, 1, 2].map((k) => r2(b.cmax[k] - b.cmin[k]));
    const [ua, va] = csz[inPlane[0]] >= csz[inPlane[1]] ? inPlane : [inPlane[1], inPlane[0]];
    const L = csz[ua], W = csz[va];
    const band = b.spec.edge && b.spec.edge !== '-' ? b.spec.edge : '-';
    const hidden = (axis, side) => joints.some((J) => J.A === b && J.k === axis && J.dir === side)
      || (axis === 1 && side > 0 && hasBack.some((bk) => bk !== b && bk.min[1] >= b.max[1] - 30 && bk.min[1] <= b.max[1] + 30));
    const edgeOf = (axis, side) => (b.T <= THIN || hidden(axis, side) ? '-' : band);
    const edges = b.shape && b.part.shaped ? { ...(b.part.edges || {}) } : { L1: edgeOf(va, -1), L2: edgeOf(va, 1), W1: edgeOf(ua, -1), W2: edgeOf(ua, 1) };
    // shaped board (S3 edgeLen per edge type): straight outline segments that sit in a joint are not banded
    let edgeLen = b.part.edgeLen;
    if (b.shape && edgeLen) {
      edgeLen = { ...edgeLen };
      const raw = b.shape.raw, eb = b.part.shape?.edgeBand || b.spec.edgeBand || [];
      raw.forEach((p, i) => {
        const q = raw[(i + 1) % raw.length];
        if (Math.abs(+p[2] || 0) > 1e-9) return;
        const wp = boardToPiece(b, faceToLocal(b.shape.axis, p[0], p[1], 0)), wq = boardToPiece(b, faceToLocal(b.shape.axis, q[0], q[1], 0));
        const typ = eb[i] == null ? band : eb[i];
        if (!typ || typ === '-' || !(edgeLen[typ] > 0)) return;
        for (const ax of inPlane) for (const side of [-1, 1]) {
          const pl = side > 0 ? b.max[ax] : b.min[ax];
          if (Math.abs(wp[ax] - pl) < 0.6 && Math.abs(wq[ax] - pl) < 0.6 && hidden(ax, side)) edgeLen[typ] = r2(Math.max(0, edgeLen[typ] - Math.hypot(q[0] - p[0], q[1] - p[1])));
        }
      });
    }
    const sz0 = b.max.map((v, k) => v - b.min[k]), longAxis = sz0[inPlane[0]] >= sz0[inPlane[1]] ? inPlane[0] : inPlane[1];
    const gm = boardMat(b.part.mat || b.spec.mat);
    const g = grainSet[b.key] || (gm?.grain ? (longAxis === ua ? 'length' : 'width') : '');
    const notes = joints.filter((J) => J.A === b && J.ext).map((J) => `${J.ext > 0 ? '+' : ''}${J.ext} mm into ${J.B.name} (${JOINT_TYPES[J.type].label.toLowerCase()})`);
    const row = { ...b.part, code: b.code, codes: [b.code], name: b.name, role: b.role, L, W, T: b.T, qty: 1, edges, ...(edgeLen ? { edgeLen } : {}), ...(g ? { grain: g } : {}), note: [b.part.note, ...notes].filter(Boolean).join('; ') };
    b.cut = { ua, va, L, W };
    return row;
  });
  return {
    id: def.id, boards, joints, parts, hardware: [...hw.values()], house, box: pieceBox,
    stats: { joints: joints.filter((J) => !J.off && J.kind !== 'touch').length, excluded: joints.filter((J) => J.off).length },
  };
}

/** Joint summary text: "Shelf 1 → Side · 282 mm". */
export const jointLabel = (J) => `${J.A.name} → ${J.B.name}`;

// ------------------------------------------------------------------ machining
const OFF = { connector: 'off', backGroove: false, shelfPins: 'off', hinges: false, hingePlates: false, handleHoles: false, runnerHoles: false, gola: false, led: false, frontDecor: false, liftHoles: false };

/** Unit data (prims / parts / hardware in group coordinates) for the CNC job and the CNC workspace. */
export function pieceData(pm) {
  const prims = pm.boards.map((b) => (b.quarter
    ? { t: 'box', code: b.code, label: b.name, role: b.role, tag: 'Cabinets', min: b.cmin.slice(), size: b.cmax.map((v, k) => r2(v - b.cmin[k])), mat: b.part.mat || b.spec.mat }
    : { t: 'box', code: b.code, label: b.name, role: b.role, tag: 'Cabinets', min: [0, 0, 0], size: b.size.slice(), rotZ: b.rot, pos: b.pos.slice(), mat: b.part.mat || b.spec.mat }));
  return { prims, movers: [], parts: pm.parts, hardware: pm.hardware, bbox: pm.box, piece: true };
}

/** Line op on a panel face between two world points (groove, housing, rebate, face slot). */
function lineOp(P, type, wa, wb, o) {
  const a = worldToPanel(P, wa), b = worldToPanel(P, wb);
  const face = (a[2] + b[2]) / 2 > P.T / 2 ? 'TOP' : 'BOTTOM';
  const alongX = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
  const x0 = Math.max(0, Math.min(a[0], b[0])), x1 = Math.min(P.L, Math.max(a[0], b[0])), y0 = Math.max(0, Math.min(a[1], b[1])), y1 = Math.min(P.W, Math.max(a[1], b[1]));
  return OPKIT.newOp(P, type, alongX ? { face, x: x0, y: a[1], axis: 'X', length: r2(x1 - x0), ...o } : { face, x: a[0], y: y0, axis: 'Y', length: r2(y1 - y0), ...o });
}
/** Line op in a panel EDGE between two world points on that edge (biscuit slot): x = along the edge, y = in the thickness. */
function edgeLineOp(P, type, wa, wb, o) {
  const a = worldToPanel(P, wa), b = worldToPanel(P, wb);
  const c = [[Math.abs(a[0]), 'LEFT', 1], [Math.abs(a[0] - P.L), 'RIGHT', 1], [Math.abs(a[1]), 'FRONT', 0], [Math.abs(a[1] - P.W), 'BACK', 0]].sort((p, q) => p[0] - q[0])[0];
  if (c[0] > 2) return null;
  const i = c[2], span = i ? P.W : P.L, s0 = Math.max(0, Math.min(a[i], b[i])), s1 = Math.min(span, Math.max(a[i], b[i]));
  return OPKIT.newOp(P, type, { face: c[1], x: s0, y: r2(a[2]), axis: 'X', length: r2(s1 - s0), ...o });
}

/** Outline (panel-local) of a shaped board panel, and its holes / edge profiles as ops. */
function applyShape(P, B, toWorld) {
  const sh = B.shape;
  if (!sh) return;
  const loc = (lp) => lp.map(([u, v]) => { const l = worldToPanel(P, toWorld(faceToLocal(sh.axis, u, v, 0))); return [r2(l[0]), r2(l[1])]; });
  const outer = loc(sh.outline);
  if (outer.every(([x, y]) => x > -0.7 && y > -0.7 && x < P.L + 0.7 && y < P.W + 0.7)) P.shape = outer.map(([x, y]) => [Math.max(0, Math.min(P.L, x)), Math.max(0, Math.min(P.W, y))]);
  else P.notes.push('Shaped outline does not fit the board box — outer contour left rectangular.');
  sh.holes.forEach((h, i) => {
    const pts = loc(h);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    OPKIT.newOp(P, 'SHAPE_CUTOUT', { face: 'TOP', x: Math.min(...xs), y: Math.min(...ys), points: pts, closed: true, through: true, depth: P.T, width: 6, tool: 'COMPRESSION_6', strategy: 'INSIDE_CONTOUR', hole: i + 1, source: 'PROFIN_SHAPE' });
  });
  // edge profiles (round-over, chamfer, J-handle) along the outline segments that ask for one
  const prof = sh.edgeProfiles || [];
  const raw = sh.raw || [];
  prof.forEach((p, i) => {
    if (!p || p === 'square' || !raw[i]) return;
    const seg = tessLoop([raw[i], raw[(i + 1) % raw.length]].map((q, k) => (k ? [q[0], q[1], 0] : q))).slice(0, -1);
    const end = raw[(i + 1) % raw.length];
    const pts = loc([...seg, [end[0], end[1]]].map(([u, v]) => [u, v]));
    if (pts.length < 2) return;
    const tool = p === 'chamfer' ? 'VBIT_90' : p === 'jhandle' ? 'ENDMILL_8' : 'CUSTOM';
    OPKIT.newOp(P, p === 'jhandle' ? 'FRONT_TOOLPATH' : 'EDGE_PROFILE', { face: 'TOP', x: pts[0][0], y: pts[0][1], points: pts, closed: false, width: p === 'jhandle' ? 8 : 6, depth: p === 'r2' ? 2 : p === 'r3' ? 3 : p === 'chamfer' ? 2 : Math.min(15, P.T - 3), tool, strategy: p.toUpperCase(), profile: p, segment: i, status: 'VERIFY_CAM', source: 'PROFIN_SHAPE' });
  });
}

/** Panel-local outline of a shaped panel, for "is this fixing on the board?" checks. */
const onBoard = (P, w) => {
  if (!P.shape) return true;
  const l = worldToPanel(P, w), q = [l[0], l[1]];
  return pointInPoly(q, P.shape) || distToPoly(q, P.shape) < 1.5;
};

/**
 * Machining for one piece: the panels (same format as machineUnitData) with every joint's operations.
 * Returns { panels, warnings, stats }.
 */
export function machinePiece(pm) {
  const data = pieceData(pm);
  const mach = machineUnitData(data, {}, OFF);
  const byCode = new Map(mach.panels.map((P) => [P.code, P]));
  const house = pm.house, recipe = CONNECTOR_RECIPES.find((r) => r.id === house.recipe) || CONNECTOR_RECIPES[0];
  const C = pm.box.min.map((v, i) => (v + pm.box.max[i]) / 2);
  const warnings = [...mach.warnings];
  let nConn = 0;
  // shapes first, so fixing checks see the real outline
  for (const b of pm.boards) {
    const P = byCode.get(b.code);
    if (P && b.shape) applyShape(P, b, (p) => boardToPiece(b, p));
  }
  const pins = new Map();
  for (const J of pm.joints) {
    if (J.off || J.kind === 'touch') continue;
    const A = byCode.get(J.A.code), B = byCode.get(J.B.code);
    if (!A || !B || A.xf || B.xf) continue;
    const { k, ja, dir } = J, midT = (J.t0 + J.t1) / 2;
    const at = (s, along = 0) => { const p = [0, 0, 0]; p[k] = J.plane - dir * along; p[ja] = J.j0 + s; p[A.ta] = midT; return p; };
    const tag = `${J.A.code}|${J.B.code}|${k}|${dir}`;
    const link = (pfx, i) => `${pfx}-${sha1(`${tag}|${pfx}|${i}`).slice(0, 12).toUpperCase()}`;
    const meta = { joint: J.id, jointType: J.type, mate: B.code, source: 'PROFIN_JOINERY' };
    const ok = (s) => onBoard(A, at(s)) && onBoard(B, at(s));
    const dropped = [];
    const keep = (list) => list.filter((s) => (ok(s) ? true : (dropped.push(s), false)));
    const f = J.fix;
    // cams (housing on A's interior face, edge bore in A, bolt pilot in B)
    keep(f.cams).forEach((s, i) => {
      const lk = link('CN', i), camD = recipe.camThick && A.T >= recipe.camThick[0] ? recipe.camThick[1] : recipe.cam[1];
      const m = { ...meta, link: lk, recipe: recipe.id };
      OPKIT.edgeHoles(A, 'MINIFIX_EDGE', [at(s)], { ...m, dia: recipe.edge[0], depth: recipe.edge[1], role: 'EDGE_BORE' });
      const pc = at(s, recipe.b);
      pc[A.ta] = A.role === 'FixedShelf' && A.ta === 2 ? A.min[2] : Math.abs(A.min[A.ta] - C[A.ta]) < Math.abs(A.max[A.ta] - C[A.ta]) ? A.min[A.ta] : A.max[A.ta];
      OPKIT.faceHoles(A, 'MINIFIX_CAM', [pc], { ...m, dia: recipe.cam[0], depth: Math.min(camD, A.T - 3), role: 'CAM_HOUSING' });
      OPKIT.faceHoles(B, 'MINIFIX_PILOT', [at(s)], { ...m, mate: A.code, dia: recipe.pilot[0], depth: Math.min(recipe.pilot[1], B.T - 3), role: 'MATE_PILOT' });
      nConn++;
    });
    keep(f.dowels).forEach((s, i) => {
      const lk = link('DW', i);
      OPKIT.edgeHoles(A, 'DOWEL', [at(s)], { ...meta, link: lk, dia: 8, depth: 30, role: 'EDGE_BORE' });
      OPKIT.faceHoles(B, 'DOWEL_FACE', [at(s)], { ...meta, link: lk, mate: A.code, dia: 8, depth: Math.min(12, B.T - 6), role: 'MATE_HOLE' });
    });
    keep(f.screws).forEach((s, i) => {
      const lk = link('CF', i), outer = at(s); outer[k] = J.plane + dir * B.T;
      OPKIT.edgeHoles(A, 'CONFIRMAT', [at(s)], { ...meta, link: lk, dia: 5, depth: Math.min(50 - B.T + 3, (A.max[k] - A.min[k]) - 5), role: 'EDGE_BORE' });
      OPKIT.faceHoles(B, 'THROUGH_DRILL', [outer], { ...meta, link: lk, mate: A.code, dia: 7, depth: B.T, through: true, role: 'SCREW_HOLE', note: 'Confirmat clearance hole, drilled from the outside face; countersink 10 mm' });
    });
    keep(f.biscuits).forEach((s, i) => {
      const lk = link('BS', i), half = 30;
      edgeLineOp(A, 'BISCUIT', at(s - half), at(s + half), { ...meta, link: lk, width: 4, depth: 12, role: 'EDGE_SLOT', tool: 'SLOT_4' });
      lineOp(B, 'BISCUIT', at(s - half), at(s + half), { ...meta, link: lk, mate: A.code, width: 4, depth: Math.min(12, B.T - 6), role: 'FACE_SLOT', tool: 'ENDMILL_4' });
    });
    if (dropped.length) A.notes.push(`Joint with ${B.name}: ${dropped.length} fixing(s) left out — outside the shaped outline.`);
    for (const n of f.notes) A.notes.push(`Joint with ${B.name}: ${n}.`);
    // housings, grooves, rebates: from the lengthened board's overlap with its mate
    if (['housing', 'groove', 'rebate'].includes(J.type)) {
      const lo = Math.max(A.min[ja], B.min[ja]), hi = Math.min(A.max[ja], B.max[ja]);
      if (hi - lo < 1) continue;
      const pt = (j, t) => { const p = [0, 0, 0]; p[k] = J.plane; p[ja] = j; p[A.ta] = t; return p; };
      const depth = J.type === 'housing' ? house.dadoDepth : house.grooveDepth;
      if (depth >= B.T - 3) { warnings.push(`${J.A.name} → ${J.B.name}: ${depth} mm deep ${J.type} leaves less than 3 mm of ${B.code}.`); }
      if (J.type === 'rebate') {
        // open towards the flush side: from A's inner face to B's edge
        const t = A.ta, edgeHi = Math.abs(A.max[t] - B.max[t]) < 1, inner = edgeHi ? A.min[t] : A.max[t], bEdge = edgeHi ? B.max[t] : B.min[t];
        const c = (inner + bEdge) / 2, w = Math.abs(bEdge - inner);
        lineOp(B, 'RABBET', pt(lo, c), pt(hi, c), { ...meta, width: r2(w), depth, edgeOpen: true });
      } else {
        const w = J.type === 'housing' ? r2(A.T + 0.2) : r2(A.T);
        const op = lineOp(B, J.type === 'housing' ? 'DADO' : 'BACK_GROOVE', pt(lo, midT), pt(hi, midT), { ...meta, width: w, depth });
        if (op.type === 'BACK_GROOVE') {
          const alongX = op.axis === 'X', cross = alongX ? B.W : B.L, yc = alongX ? op.y : op.x, far = yc > cross / 2;
          Object.assign(op, { refEdge: `${alongX ? 'LONG' : 'SHORT'}_EDGE_${far ? 2 : 1}`, rearOffset: r2(far ? cross - yc : yc), endClearance: r2(Math.min(alongX ? op.x : op.y, (alongX ? B.L : B.W) - (alongX ? op.x : op.y) - op.length)) });
        }
      }
    }
    // shelf pins: rows on B's face for the adjustable shelf A (System 32, front and rear rail)
    if (J.type === 'pins' && A.ta === 2 && B.ta !== 2) {
      const S = J.A, d = J.len, y0 = J.j0 + Math.min(house.pinEdge, d / 4);
      const ys = d < 140 ? [J.j0 + d / 2] : [y0, y0 + 32 * Math.floor((d - 2 * Math.min(house.pinEdge, d / 4)) / 32)];
      // compartment: fixed horizontal boards meeting the same face of B below / above the shelf
      const same = pm.joints.filter((Q) => Q.B === J.B && Q.dir === dir && Q.A.ta === 2 && Q.type !== 'pins' && !Q.off);
      const below = Math.max(J.B.min[2], ...same.filter((Q) => Q.A.max[2] <= S.min[2] + 0.5).map((Q) => Q.A.max[2]));
      const above = Math.min(J.B.max[2], ...same.filter((Q) => Q.A.min[2] >= S.max[2] - 0.5).map((Q) => Q.A.min[2]));
      const kf = `${B.code}`, rec = pins.get(kf) || pins.set(kf, { B, anchor: S.min[2] - 3, holes: new Map() }).get(kf);
      const lo = below + 40, hi = above - 40;
      const zs = [];
      for (let z = rec.anchor + Math.ceil((lo - rec.anchor) / 32) * 32; z <= hi + 0.01; z += 32) if (z > B.min[2] + 9 && z < B.max[2] - 9) zs.push(r2(z));
      ys.forEach((y, ri) => zs.forEach((z) => {
        const kk = `${r2(y)}|${z}`, h = rec.holes.get(kk) || rec.holes.set(kk, { y: r2(y), z, rail: ri ? 'REAR' : ys.length > 1 ? 'FRONT' : 'CENTRE', faces: new Set() }).get(kk);
        h.faces.add(J.plane);
      }));
    }
  }
  // shelf-pin holes: one face → blind row, both faces at the same spot → through
  for (const { B, holes } of pins.values()) {
    const k = B.ta, rows = new Map();
    for (const h of holes.values()) {
      const through = h.faces.size > 1, plane = [...h.faces][0];
      const rk = `${h.rail}|${through ? 'T' : plane}`;
      (rows.get(rk) || rows.set(rk, { through, plane, rail: h.rail, pts: [] }).get(rk)).pts.push(h);
    }
    const pair = `S32-${sha1(`S32|${pm.id}|${B.code}`).slice(0, 10).toUpperCase()}`;
    for (const r of rows.values()) {
      const ja = 3 - k - 2;
      const world = r.pts.map((h) => { const p = [0, 0, 0]; p[k] = r.plane; p[ja] = h.y; p[2] = h.z; return p; });
      OPKIT.faceHoles(B, 'SYSTEM32', world, r.through ? { depth: B.T, through: true, rail: r.rail, pitch32: 32, ...(r.rail !== 'CENTRE' ? { pair } : {}), source: 'PROFIN_JOINERY', note: 'Through row serves both faces' } : { depth: Math.min(12, B.T - 6), rail: r.rail, pitch32: 32, ...(r.rail !== 'CENTRE' ? { pair } : {}), source: 'PROFIN_JOINERY' });
    }
  }
  for (const P of mach.panels) validatePanel(P);
  const odd = pm.boards.filter((b) => !b.quarter);
  if (odd.length) warnings.push(`${odd.length} board(s) turned at an angle — no automatic joints for them.`);
  return { panels: mach.panels, warnings, stats: { ...mach.stats, connectors: nConn, joints: pm.stats.joints } };
}

/** CNC data for one loose (ungrouped) shaped board: outline + holes on its single panel. */
export function shapeLoosePanel(P, def, part) {
  const sh = boardShape(def.spec || {}, part);
  if (!sh) return;
  applyShape(P, { shape: sh }, (p) => p);
  validatePanel(P);
}

export { insetPolygon };
