// Awkward rooms (roadmap item 35): a chimney breast, a column, a bay window or a sloped ceiling on one wall of the
// wizard's room. The wizard (js/core/wizard.js) fills its runs around them; this file holds the room side:
//   • wall segments get a `kind` ('wall' | 'chimney' | 'column' | 'bay' | 'sloped'); a sloped wall a `headroom` [h0, h1];
//   • blocks(): the stretches of a run that a chimney or column takes, floor to ceiling;
//   • hobSide(): the hob goes on the run opposite a chimney / column when there is one (never on the breast's wall);
//   • spliceFeature(): the walls with the breast (in) or the bay (out) and the openings moved onto the right segment;
//   • proposals(): three layouts for the room, each with a small plan picture, to choose from before generating.
// Feature: { kind, side: 'back'|'right'|'front'|'left', at (mm along the side from its start corner, like the wizard's
// runs: back from the left corner, right / left from the back corner, front from the right corner), w, d, headroom }.
import { rid, wallFrame } from './room.js';
import { register } from './registry.js';

export const FEATURES = { chimney: 'Chimney breast', column: 'Column', bay: 'Bay window', sloped: 'Sloped ceiling' };
export const OPPOSITE = { back: 'front', front: 'back', left: 'right', right: 'left' };
export const SIDE_INDEX = { back: 0, right: 1, front: 2, left: 3 }; // rectangleWalls order
const r1 = (v) => Math.round(v * 10) / 10;

/** A feature with defaults filled in, or null. */
export function feature(o) {
  const F = o?.feature;
  if (!F || !FEATURES[F.kind]) return null;
  const side = SIDE_INDEX[F.side] != null ? F.side : 'back';
  const dflt = { chimney: [1200, 400], column: [400, 400], bay: [1800, 600], sloped: [0, 0] }[F.kind];
  return { kind: F.kind, side, at: Math.max(0, Number(F.at) || 1000), w: Number(F.w) || dflt[0], d: Number(F.d) || dflt[1], headroom: F.headroom || [1400, Number(o.height) || 2600] };
}
/** Floor-to-ceiling blocks along a side (run coordinates), with `gap` mm kept clear on each side. */
export function blocks(F, side, gap = 0) {
  if (!F || F.side !== side || !['chimney', 'column'].includes(F.kind)) return [];
  return [[F.at - gap, F.at + F.w + gap]];
}
/** Wall-unit blocks along a side: chimney / column, the bay opening, and where a slope leaves too little headroom. */
export function wallBlocks(F, side, L, need) {
  if (!F || F.side !== side) return [];
  if (F.kind === 'chimney' || F.kind === 'column') return [[F.at, F.at + F.w]];
  if (F.kind === 'bay') return [[F.at - 100, F.at + F.w + 100]];
  if (F.kind === 'sloped') {
    const [h0, h1] = F.headroom, hAt = (s) => h0 + ((h1 - h0) * s) / L;
    if (hAt(0) >= need && hAt(L) >= need) return [];
    if (hAt(0) < need && hAt(L) < need) return [[0, L]];
    const s = ((need - h0) * L) / (h1 - h0); // where the headroom reaches `need`
    return h0 < need ? [[0, s]] : [[s, L]];
  }
  return [];
}
/** Free stretches of [s0, s1] around the blocks. */
export function freeSegments(s0, s1, bl) {
  let segs = [[s0, s1]];
  for (const [a, b] of bl) segs = segs.flatMap(([x, y]) => (b <= x || a >= y ? [[x, y]] : [[x, Math.min(y, a)], [Math.max(x, b), y]].filter(([p, q]) => q - p > 0)));
  return segs;
}
/** Which run gets the hob: opposite a chimney / column when the layout has that run, otherwise another run. */
export function hobSide(F, sides) {
  if (!F || !['chimney', 'column'].includes(F.kind)) return null;
  if (sides.includes(OPPOSITE[F.side])) return OPPOSITE[F.side];
  return sides.find((s) => s !== F.side) || F.side;
}

/** Walls with the feature built in (inside the generator, before skirting): returns the new walls array. */
export function spliceFeature(room, F, sideLen) {
  const i = SIDE_INDEX[F.side], w = room.walls[i];
  if (!w) return room.walls;
  if (F.kind === 'sloped') { w.kind = 'sloped'; w.headroom = [...F.headroom]; return room.walls; }
  const f = wallFrame(w), L = f.L;
  const t0 = F.side === 'left' ? L - (F.at + F.w) : F.at, t1 = t0 + F.w; // along the wall from a
  if (t0 <= 0 || t1 >= L) return room.walls;
  const out = F.kind === 'bay' ? 1 : -1, d = F.d * out; // the wall's n points out of the room
  const P = (t, k = 0) => [r1(w.a[0] + f.u[0] * t + f.n[0] * k), r1(w.a[1] + f.u[1] * t + f.n[1] * k)];
  const seg = (a, b, kind, id = rid('W')) => ({ ...w, id, a, b, kind });
  const first = seg(w.a, P(t0), 'wall', w.id), last = seg(P(t1), w.b, 'wall');
  const parts = [first, seg(P(t0), P(t0, d), F.kind), seg(P(t0, d), P(t1, d), F.kind), seg(P(t1, d), P(t1), F.kind), last];
  delete first.headroom; delete last.headroom;
  // openings of that wall: before the feature stay, after it move to the last segment; a window over a bay goes on its face
  for (const o of room.openings) {
    if (o.wall !== w.id) continue;
    if (o.at + o.w <= t0) continue;
    if (o.at >= t1) { o.wall = last.id; o.at = r1(o.at - t1); continue; }
    if (F.kind === 'bay' && o.type === 'window') { o.wall = parts[2].id; o.at = r1(Math.max(100, (F.w - o.w) / 2)); o.w = Math.min(o.w, F.w - 200); continue; }
    o.at = r1(Math.max(0, t0 - o.w - 50)); // a door or window behind a breast moves just before it
  }
  if (F.kind === 'bay' && !room.openings.some((o) => o.wall === parts[2].id)) room.openings.push({ id: rid('O'), wall: parts[2].id, type: 'window', at: 150, w: Math.max(600, F.w - 300), h: 1300, sill: 900 });
  const walls = [...room.walls];
  walls.splice(i, 1, ...parts);
  void sideLen;
  return walls;
}

// ---------------------------------------------------------------- proposals
const LAYOUT_ORDER = ['galley', 'U', 'L', 'Lisland', 'I', 'Iisland'];
/** Three layouts that suit the room's feature (the chosen one among them when it fits), best first. */
export function proposalLayouts(o, LAYOUTS) {
  const F = feature(o);
  if (!F) return [o.layout];
  const score = (k) => {
    const s = LAYOUTS[k].sides;
    if (F.kind === 'chimney' || F.kind === 'column') return (s.includes(OPPOSITE[F.side]) ? 4 : 0) + (s.length > 1 ? 1 : 0) + (k === o.layout ? 0.5 : 0);
    return (s.includes(F.side) ? 2 : 0) + (k === o.layout ? 1 : 0) + (s.length > 1 ? 0.5 : 0); // a bay / slope: a run under it
  };
  return LAYOUT_ORDER.filter((k) => LAYOUTS[k]).sort((a, b) => score(b) - score(a)).slice(0, 3);
}
/** A small plan of a generated kitchen: walls, floor units, worktops, the hob (red) and the sink (blue). */
export function planThumb(res, size = 150) {
  const xs = res.room.walls.flatMap((w) => [w.a[0], w.b[0]]), ys = res.room.walls.flatMap((w) => [w.a[1], w.b[1]]);
  const x0 = Math.min(...xs) - 150, x1 = Math.max(...xs) + 150, y0 = Math.min(...ys) - 150, y1 = Math.max(...ys) + 150;
  const k = size / Math.max(x1 - x0, y1 - y0), X = (x) => r1((x - x0) * k), Y = (y) => r1((y1 - y) * k);
  const rect = (pos, rot, w, d, cls) => {
    const a = (rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), pts = [[0, 0], [w, 0], [w, d], [0, d]].map(([lx, ly]) => [pos[0] + lx * c - ly * s, pos[1] + lx * s + ly * c]);
    return `<polygon class="${cls}" points="${pts.map(([x, y]) => `${X(x)},${Y(y)}`).join(' ')}"/>`;
  };
  let svg = '';
  for (const it of res.items) {
    const d = it.def, sp = d.spec || {};
    if (d.kind === 'cabinet' && it.pos[2] < 300) svg += rect(it.pos, it.rot, sp.w, sp.d, /^HB/.test(d.code) ? 'pt-hob' : /^S\d/.test(d.code) ? 'pt-sink' : 'pt-unit');
  }
  for (const w of res.room.walls) svg += `<line class="pt-wall${w.kind && w.kind !== 'wall' ? ` pt-${w.kind}` : ''}" x1="${X(w.a[0])}" y1="${Y(w.a[1])}" x2="${X(w.b[0])}" y2="${Y(w.b[1])}"/>`;
  return `<svg class="plan-thumb" viewBox="0 0 ${r1((x1 - x0) * k)} ${r1((y1 - y0) * k)}" width="${size}" height="${size}" role="img">${svg}</svg>`;
}

register.sq({
  'A chimney breast, column, bay window or sloped ceiling on one wall': 'Një oxhak, kolonë, dritare e dalë ose tavan i pjerrët në një mur', Galley: 'Dy rreshta paralelë',
  'Chimney breast': 'Oxhak', Column: 'Kolonë', 'Bay window': 'Dritare e dalë', 'Sloped ceiling': 'Tavan i pjerrët', 'Room feature': 'Veçori e dhomës', None: 'Asnjë',
  'On the wall': 'Në murin', Back: 'Prapa', Right: 'Djathtas', Left: 'Majtas', Front: 'Përpara', 'From the corner (mm)': 'Nga qoshja (mm)', 'Width (mm)': 'Gjerësia (mm)', 'Depth (mm)': 'Thellësia (mm)',
  'Lowest headroom (mm)': 'Lartësia më e ulët (mm)', 'Pick one of three proposals': 'Zgjidh një nga tre propozimet', 'Proposals': 'Propozimet', Recommended: 'E rekomanduar',
  'hob opposite the breast': 'vatra përballë oxhakut', 'hob on another wall': 'vatra në një mur tjetër', 'sink in the bay': 'lavamani në dritaren e dalë', 'no wall units under the slope': 'pa elemente të varura nën pjerrësi',
});
