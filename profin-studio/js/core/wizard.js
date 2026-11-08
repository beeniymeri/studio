// Kitchen wizard: generates a complete kitchen (room, units, worktops, appliances, lights, decor)
// from a handful of choices. Also home of the style and worktop helpers shared with the app.

import { CATALOG, fromCatalog, accessoryDef, panelDef } from './catalog.js';
import { rectangleWalls, rid, wallFrame } from './room.js';
import { STYLES, board } from './materials.js';
import { stampFamilies } from './families.js';
import { feature, blocks, wallBlocks, freeSegments, hobSide, spliceFeature } from './awkward.js';
import { STANDARDS, standard, activeStandard, setActiveStandard } from './standards.js';

export const LAYOUTS = {
  I: { label: 'Straight', sides: ['back'] },
  L: { label: 'L-shape', sides: ['back', 'right'] },
  U: { label: 'U-shape', sides: ['left', 'back', 'right'] },
  galley: { label: 'Galley', sides: ['back', 'front'] },
  Iisland: { label: 'Straight + island', sides: ['back'], island: true },
  Lisland: { label: 'L-shape + island', sides: ['back', 'right'], island: true },
};

const byCode = (code) => CATALOG.find((c) => c.code === code);
const depthOf = (spec) => spec.d + (spec.backMode === 'groove' ? 0 : spec.type === 'island' ? spec.t : spec.bt);

export function applyStyle(spec, style) {
  if (!style) return spec;
  spec.mat.front = spec.type === 'wall' && spec.zones?.some((z) => z.kind === 'glass') ? style.body : style.front;
  spec.mat.body = style.body;
  spec.mat.drawer = style.body === 'C-ANTH' ? 'C-ANTH' : 'C-DRAWER';
  spec.handle.code = style.handle;
  spec.handle.finish = style.finish;
  spec.handleless = { ...spec.handleless, on: !!style.gola, finish: style.finish === 'M-BLACK' ? 'M-BLACK' : 'M-ALU' };
  return spec;
}

/** Fill a length with standard unit widths (largest first); the remainder becomes a filler. */
export function fillWidths(L, widths = [600, 500, 450, 400, 300]) {
  const out = [];
  let left = Math.round(L);
  while (left >= widths.at(-1)) {
    const w = widths.find((x) => x <= left);
    out.push(w);
    left -= w;
  }
  if (left >= 20) out.push(left);
  return out;
}

/** Worktop over cabinets that share one rotation: returns { spec, pos, rot }. */
export function worktopFor(cabs, { mat = 'W-QUARTZ', over = 20, back = 0 } = {}) {
  const rot = cabs[0].rot;
  const c = Math.cos((-rot * Math.PI) / 180), s = Math.sin((-rot * Math.PI) / 180);
  const mn = [Infinity, Infinity], mx = [-Infinity, -Infinity];
  let top = 0;
  for (const i of cabs) {
    const sp = i.spec;
    top = Math.max(top, i.pos[2] + (sp.plinth || 0) + sp.h);
    const cr = Math.cos((i.rot * Math.PI) / 180), sr = Math.sin((i.rot * Math.PI) / 180);
    for (const x of [0, sp.w]) for (const y of [-(sp.ft + 2), depthOf(sp)]) {
      const wx = i.pos[0] + x * cr - y * sr, wy = i.pos[1] + x * sr + y * cr;
      const lx = wx * c - wy * s, ly = wx * s + wy * c;
      mn[0] = Math.min(mn[0], lx); mx[0] = Math.max(mx[0], lx); mn[1] = Math.min(mn[1], ly); mx[1] = Math.max(mx[1], ly);
    }
  }
  const lx = mn[0], ly = mn[1] - over;
  const cr = Math.cos((rot * Math.PI) / 180), sr = Math.sin((rot * Math.PI) / 180);
  const t = board(mat)?.t || 30;
  return { spec: { w: Math.round(mx[0] - mn[0]), d: Math.round(mx[1] - mn[1] + over + back), t, mat, splash: 0 }, pos: [lx * cr - ly * sr, lx * sr + ly * cr, top].map((v) => Math.round(v * 10) / 10), rot };
}

/** A complete kitchen for the wizard's choices; `o.standard` picks the standards profile (js/core/standards.js). */
export function generateKitchen(o) {
  const prev = activeStandard(), code = STANDARDS[o.standard] ? o.standard : prev;
  setActiveStandard(code); // units are made with that profile's heights and gaps
  try { const r = kitchenFor(o, standard(code)); r.room.standard = code; return r; } finally { setActiveStandard(prev); }
}
function kitchenFor(o, STD) {
  const W = +o.width || 3600, Dp = +o.depth || 3000, H = +o.height || 2600;
  const style = STYLES.find((s) => s.id === o.style) || STYLES[0];
  const layout = LAYOUTS[o.layout] || LAYOUTS.I;
  const walls = rectangleWalls(W, Dp, H, 100, style.walls);
  const [backW, , frontW, leftW] = walls;
  const room = { walls, openings: [], floorMat: style.floor, wallMat: style.walls, height: H, ceiling: true, showWalls: true };
  const items = [], worktops = [];
  const wtMat = style.worktop;
  const wtT = board(wtMat)?.t || 30;
  const baseTop = STD.plinth + STD.baseH, top = baseTop + wtT; // 820 + worktop with the generic profile
  const wallZ = STD.wallBottom, wallH = o.wallH || 720;
  const has = (side) => layout.sides.includes(side);

  const cab = (code, over = {}) => {
    const it = byCode(code);
    const d = fromCatalog(it);
    Object.assign(d.spec, over);
    applyStyle(d.spec, style);
    if (d.spec.type === 'wall') { d.spec.led = true; d.spec.shadowGap = true; } // real-life look: LED and the shadow reveal
    return d;
  };
  const filler = (w, h) => panelDef({ code: `FILL-${w}`, name: `Filler ${w}`, spec: { w, d: 18, h, mat: style.front, label: 'Filler' } });
  // place along a side; s = distance along the run from its start corner
  // (back: from the left corner · right/left: from the back corners · front: from the right corner)
  const frames = {
    back: { rot: 0, at: (s, back) => [s, -back] },
    right: { rot: 270, at: (s, back) => [W - back, -s] },
    front: { rot: 180, at: (s, back) => [W - s, -Dp + back] },
    left: { rot: 90, at: (s, back, w) => [back, -(s + w)] },
  };
  const put = (side, s, def, z = 0, run) => {
    const f = frames[side];
    // fillers sit in the front plane of the run: base units are 564 deep, wall units 324, fronts 20 in front
    const back = def.kind === 'cabinet' ? depthOf(def.spec) : z > 0 ? 344 : 584;
    const [x, y] = f.at(s, back, def.spec.w);
    const rec = { def, pos: [x, y, z], rot: f.rot, side, s };
    items.push(rec);
    run?.push(rec);
    return rec;
  };
  const placeRun = (side, s0, s1, codes, z, run) => {
    let s = s0;
    for (const c of codes) {
      if (typeof c === 'number') {
        // filler strip in the front plane; base fillers count for the worktop extent
        const rec = put(side, s, filler(c, z ? wallH : baseTop), z, null);
        if (!z && run) run.push({ pos: [...frames[side].at(s, 564, c), 0], rot: rec.rot, def: { spec: { w: c, h: STD.baseH, d: 560, plinth: STD.plinth, ft: 18, bt: 4 } } });
        s += c;
        continue;
      }
      const d = cab(c);
      put(side, s, d, z, run);
      s += d.spec.w;
    }
    return s;
  };
  const baseCodes = (L) => fillWidths(L).map((w) => (w >= 300 && [300, 400, 450, 500, 600].includes(w) ? (w >= 400 ? `D${w}-3` : `B${w}-1D`) : w));
  const altBase = (L, i) => fillWidths(L).map((w, k) => ([300, 400, 450, 500, 600].includes(w) ? ((k + i) % 2 ? `D${w}-3` : `B${w}-${w <= 500 ? 1 : 2}D`) : w));
  const wallCodes = (L) => fillWidths(L, [600, 500, 450, 400, 300]).map((w) => ([300, 400, 450, 500, 600].includes(w) ? `W${w}-${wallH}` : w));

  const sideLen = { back: W, front: W, left: Dp, right: Dp };
  const CORNER = 1000, DEPTH = 604;
  const runs = {};
  // awkward rooms (item 35, js/core/awkward.js): a chimney breast, column, bay or slope on one wall
  const FT = feature({ ...o, height: H }), hobPref = hobSide(FT, layout.sides), needWall = wallZ + wallH + 50;
  const lowSlope = (side) => FT?.kind === 'sloped' && FT.side === side && Math.min(...FT.headroom) < 2250; // no tall units there
  const generic = (side) => !!FT && FT.side === side && (blocks(FT, side).length > 0 || FT.kind === 'bay');
  /** Floor units of a run around the feature: one worktop per free stretch; the sink / hob go where asked. */
  const fillAround = (side, s0, s1, run, { sinkS = null, sinkW = 600, hob = false, first = [], last = [] } = {}) => {
    const segs = freeSegments(s0, s1, blocks(FT, side)).filter(([a, b]) => b - a >= 150);
    let hobS = null;
    segs.forEach(([a, b], i) => {
      const seg = i === 0 ? [...first] : [];
      let s = a;
      if (sinkS != null && sinkS >= a && sinkS + sinkW <= b) {
        placeRun(side, s, sinkS, altBase(sinkS - s, 0), 0, seg); put(side, sinkS, cab(`S${sinkW}`), 0, seg); s = sinkS + sinkW;
      } else if (hob && hobS == null && b - a >= 800) {
        hobS = a + Math.round((b - a - 800) / 2 / 50) * 50;
        placeRun(side, s, hobS, altBase(hobS - s, 1), 0, seg); put(side, hobS, cab('HB800-3'), 0, seg); s = hobS + 800;
      }
      placeRun(side, s, b, altBase(b - s, i), 0, seg);
      if (i === segs.length - 1) for (const f of last) f(seg);
      for (const r of seg) if (!run.includes(r)) run.push(r);
      if (seg.some((r) => r.side)) worktops.push({ ...worktopFor(seg.map((r) => ({ pos: r.pos, rot: r.rot, spec: r.def.spec })), { mat: wtMat }), over: seg.filter((r) => r.side) });
    });
    return hobS;
  };
  /** Wall units along [a, b] around blocks. */
  const wallRun = (side, a, b, bl) => { for (const [x, y] of freeSegments(a, b, bl)) if (y - x >= 300) placeRun(side, x, y, wallCodes(y - x), wallZ); };

  // ---- back run (always present)
  {
    const run = (runs.back = []);
    let s0 = has('left') ? CORNER : 0;
    const s1 = W;
    if (has('left')) { const d = cab('CB1000-L'); put('back', 0, d, 0, run); }
    // tall units at the start (or at the end of the right run for U)
    if (!has('left') && o.talls && !lowSlope('back') && !blocks(FT, 'back').some(([a]) => a < s0 + 1200)) {
      for (const code of ['TF600', 'TOM600']) { const d = cab(code); put('back', s0, d, 0, null); s0 += 600; }
    }
    const rightCorner = has('right') ? CORNER : 0;
    if (generic('back')) {
      // around a chimney / column, or a sink centred in a bay; the hob goes opposite (another run) when there is one
      const segs = freeSegments(s0, s1 - rightCorner, blocks(FT, 'back')).filter(([a, b]) => b - a >= 150);
      let sinkW = 600, sinkS = null;
      if (FT.kind === 'bay') { sinkW = FT.w >= 1400 ? 800 : 600; sinkS = Math.round((FT.at + FT.w / 2 - sinkW / 2) / 10) * 10; }
      else {
        const big = segs.reduce((m, sg) => (sg[1] - sg[0] > m[1] - m[0] ? sg : m), segs[0] || [0, 0]);
        if (big[1] - big[0] >= 600) { sinkW = big[1] - big[0] >= 2000 ? 800 : 600; sinkS = big[0] + Math.round((big[1] - big[0] - sinkW) / 2 / 50) * 50; }
      }
      const first = run.splice(0); // the left corner unit belongs to the first stretch's worktop
      const lastFns = has('right') ? [(seg) => put('back', s1 - CORNER, cab('CB1000-R'), 0, seg)] : [];
      const hobS = fillAround('back', s0, s1 - rightCorner, run, { sinkS, sinkW, hob: hobPref === 'back' || (!hobPref && layout.sides.length === 1), first, last: lastFns });
      const winW = 1000;
      if (sinkS != null) {
        if (FT.kind !== 'bay') room.openings.push({ id: rid('O'), wall: backW.id, type: 'window', at: sinkS + sinkW / 2 - winW / 2, w: winW, h: 1050, sill: 1250 });
        items.push({ def: accessoryDef(sinkW === 800 ? 'sink80' : 'sink60', style.worktop === 'W-GRANITE' ? 3 : 1), pos: [sinkS, -552, top], rot: 0 });
        items.push({ def: accessoryDef('tap', ['M-BRASS', 'M-BRONZE'].includes(style.finish) ? 4 : style.finish === 'M-BLACK' ? 1 : 0), pos: [sinkS + sinkW / 2, -45, top], rot: 0 });
      }
      if (hobS != null) {
        items.push({ def: accessoryDef('hob', 1), pos: [hobS + 10, -562, top], rot: 0 });
        items.push({ def: accessoryDef('hood', style.finish === 'M-BLACK' ? 5 : 2), pos: [hobS, -500, 1600], rot: 0 });
      }
      if (o.wallUnits) {
        const bl = [...wallBlocks(FT, 'back', W, needWall)];
        if (sinkS != null && FT.kind !== 'bay') bl.push([sinkS + sinkW / 2 - winW / 2 - 150, sinkS + sinkW / 2 + winW / 2 + 150]);
        if (hobS != null) bl.push([hobS, hobS + 800]);
        wallRun('back', has('left') ? 0 : s0 > 0 ? s0 : 0, W, bl);
      }
      items.push({ def: accessoryDef('products', 0), pos: [(segs[0]?.[0] ?? s0) + 80, -430, top], rot: 0 });
    } else {
    const usable = s1 - rightCorner - s0;
    const sinkW = usable >= 2600 ? 800 : 600;
    const hobOnBack = (!hobPref || hobPref === 'back') && usable >= sinkW + 800 + 1200;
    const sinkS = s0 + Math.round((usable * (hobOnBack ? 0.38 : 0.5) - sinkW / 2) / 50) * 50;
    const hobS = hobOnBack ? Math.min(s1 - rightCorner - 800 - 300, sinkS + sinkW + 600) : null;
    // segments: [s0, sinkS) dishwasher+fill · sink · [.., hobS) fill · hob · [.., end) fill
    const leftLen = sinkS - s0;
    if (leftLen >= 600) { placeRun('back', s0, sinkS - 600, altBase(leftLen - 600, 0), 0, run); put('back', sinkS - 600, cab('DW600'), 0, run); }
    else placeRun('back', s0, sinkS, altBase(leftLen, 0), 0, run);
    put('back', sinkS, cab(`S${sinkW}`), 0, run);
    let s = sinkS + sinkW;
    if (hobOnBack) {
      placeRun('back', s, hobS, altBase(hobS - s, 1), 0, run);
      put('back', hobS, cab('HB800-3'), 0, run);
      s = hobS + 800;
    }
    placeRun('back', s, s1 - rightCorner, altBase(s1 - rightCorner - s, 0), 0, run);
    if (has('right')) put('back', s1 - CORNER, cab('CB1000-R'), 0, run);
    worktops.push({ ...worktopFor(run.map((r) => ({ pos: r.pos, rot: r.rot, spec: r.def.spec })), { mat: wtMat }), over: run.filter((r) => r.side) });

    // window above the sink, sink + tap accessories
    const winW = 1000;
    room.openings.push({ id: rid('O'), wall: backW.id, type: 'window', at: sinkS + sinkW / 2 - winW / 2, w: winW, h: 1050, sill: 1250 });
    items.push({ def: accessoryDef(sinkW === 800 ? 'sink80' : 'sink60', style.worktop === 'W-GRANITE' ? 3 : 1), pos: [sinkS, -552, top], rot: 0 });
    items.push({ def: accessoryDef('tap', ['M-BRASS', 'M-BRONZE'].includes(style.finish) ? 4 : style.finish === 'M-BLACK' ? 1 : 0), pos: [sinkS + sinkW / 2, -45, top], rot: 0 });
    let hobX = null;
    if (hobOnBack) {
      hobX = hobS;
      items.push({ def: accessoryDef('hob', 1), pos: [hobS + 10, -562, top], rot: 0 });
      items.push({ def: accessoryDef('hood', style.finish === 'M-BLACK' ? 5 : 2), pos: [hobS, -500, 1600], rot: 0 });
    }
    // wall units: skip the window zone and the hood zone
    if (o.wallUnits) {
      const ws0 = has('left') ? 0 : o.talls ? 1200 : 0;
      const bl = [[sinkS + sinkW / 2 - winW / 2 - 150, sinkS + sinkW / 2 + winW / 2 + 150], ...wallBlocks(FT, 'back', W, needWall)];
      if (hobX != null) bl.push([hobX, hobX + 800]);
      wallRun('back', ws0, W, bl);
    }
    items.push({ def: accessoryDef('products', 0), pos: [s0 + 80, -430, top], rot: 0 });
    }
  }

  // ---- side runs
  for (const side of ['right', 'left', 'front']) {
    if (!has(side)) continue;
    const run = (runs[side] = []);
    const L = sideLen[side];
    let s = side === 'front' ? 0 : DEPTH;           // start after the back run's depth (corner)
    let end = L - (side === 'front' ? 0 : 900);       // keep a passage at the room front
    const talls = side === 'right' && has('left') && o.talls && !lowSlope('right');
    if (talls) { end -= 1200; }
    const hobBack = runs.back.some((r) => r.def.code === 'HB800-3');
    const hobHere = hobPref ? side === hobPref && !hobBack : !hobBack && side !== 'left';
    if (generic(side)) {
      // around a chimney / column on this wall (the hob is never on the breast's wall when another run can take it)
      const hs = fillAround(side, s, end, run, { hob: hobHere });
      if (hs != null) {
        const rec = run.find((r) => r.def.code === 'HB800-3'), a = (rec.rot * Math.PI) / 180;
        const local = (lx, ly) => [rec.pos[0] + lx * Math.cos(a) - ly * Math.sin(a), rec.pos[1] + lx * Math.sin(a) + ly * Math.cos(a)];
        const hob = local(10, 2), hood = local(-50, 64);
        items.push({ def: accessoryDef('hob', 1), pos: [hob[0], hob[1], top], rot: rec.rot });
        items.push({ def: accessoryDef('hood', 1), pos: [hood[0], hood[1], 1600], rot: rec.rot });
      }
      if (talls) { let ts = end; for (const code of ['TOM600', 'TF600']) { put('right', ts, cab(code), 0, null); ts += 600; } }
      if (o.wallUnits && side !== 'front') {
        const bl = [...wallBlocks(FT, side, L, needWall)];
        if (hs != null) bl.push([hs, hs + 800]);
        wallRun(side, 324, end, bl);
      }
      continue;
    }
    if (hobHere && end - s >= 800) {
      // opposite a chimney / column: the hob faces the breast (back and front count from opposite corners)
      const opp = FT && hobPref === side && blocks(FT, FT.side).length ? (['back', 'front'].includes(side) ? sideLen[side] - (FT.at + FT.w / 2) : FT.at + FT.w / 2) : null;
      const hs = opp != null ? Math.min(end - 800, Math.max(s, Math.round((opp - 400) / 50) * 50)) : s + Math.round((end - s - 800) / 2 / 50) * 50;
      placeRun(side, s, hs, altBase(hs - s, 1), 0, run);
      const rec = put(side, hs, cab('HB800-3'), 0, run);
      // hob and hood positions in the hob unit's own frame
      const a = (rec.rot * Math.PI) / 180;
      const local = (lx, ly) => [rec.pos[0] + lx * Math.cos(a) - ly * Math.sin(a), rec.pos[1] + lx * Math.sin(a) + ly * Math.cos(a)];
      const hob = local(10, 2), hood = local(-50, 64); // the 900 mm hood centred over the 780 mm hob
      items.push({ def: accessoryDef('hob', 1), pos: [hob[0], hob[1], top], rot: rec.rot });
      items.push({ def: accessoryDef('hood', 1), pos: [hood[0], hood[1], 1600], rot: rec.rot });
      s = hs + 800;
    }
    placeRun(side, s, end, altBase(end - s, 0), 0, run);
    if (talls) { let ts = end; for (const code of ['TOM600', 'TF600']) { put('right', ts, cab(code), 0, null); ts += 600; } }
    if (run.length) worktops.push({ ...worktopFor(run.map((r) => ({ pos: r.pos, rot: r.rot, spec: r.def.spec })), { mat: wtMat }), over: run.filter((r) => r.side) });
    if (o.wallUnits && side !== 'front') {
      // wall units start after the back wall units' depth and skip the hood zone
      const hob = run.find((r) => r.def.code === 'HB800-3');
      const sHob = hob ? (side === 'right' ? -hob.pos[1] : -hob.pos[1] - 800) : null;
      const bl = [...wallBlocks(FT, side, L, needWall)];
      if (sHob != null) bl.push([sHob, sHob + 800]);
      wallRun(side, 324, end, bl);
    }
  }

  // ---- island
  if (layout.island) {
    const len = Math.min(2400, Math.max(1200, Math.floor((W - 1800) / 600) * 600));
    const x0 = Math.round((W - len) / 2 / 10) * 10;
    const frontY = -DEPTH - 1100;
    const run = [];
    const codes = len >= 2400 ? ['ID600-3', 'I1200', 'ID600-3'] : len >= 1800 ? ['ID600-3', 'I1200'] : ['I1200'];
    let x = x0 + len;
    for (const c of codes) {
      const d = cab(c);
      const rec = { def: d, pos: [x, frontY - 20, 0], rot: 180 };
      items.push(rec); run.push(rec);
      x -= d.spec.w;
    }
    const wt = worktopFor(run.map((r) => ({ pos: r.pos, rot: r.rot, spec: r.def.spec })), { mat: wtMat, over: 20, back: 300 });
    worktops.push(wt);
    const seatY = frontY - 20 - 618 - 300;
    for (let i = 0; i < Math.round(len / 650); i++) items.push({ def: accessoryDef('stool', ['M-BRASS', 'M-BRONZE'].includes(style.finish) ? 4 : style.finish === 'M-BLACK' ? 2 : 0), pos: [x0 + 120 + i * 650, seatY - 300, 0], rot: 0 });
    const cy = frontY - 20 - (618 + 300) / 2 + 10;
    for (let i = 0; i < 3; i++) items.push({ def: accessoryDef('pendant', style.finish === 'M-BRASS' ? 1 : 0), pos: [x0 + len / 2 - 150 + (i - 1) * 750, cy - 150, H], rot: 0 });
    items.push({ def: accessoryDef('fruit', 3), pos: [x0 + len / 2 - 150, cy - 150, top], rot: 0 });
  } else {
    // dining table instead of an island when there is room
    if (Dp >= 3200 && !has('front')) {
      const tx = W / 2 - 800, ty = -Dp + 700;
      items.push({ def: accessoryDef('table', 0), pos: [tx, ty, 0], rot: 0 });
      for (const [dx, dy, r] of [[250, -350, 0], [900, -350, 0], [450, 1250, 180], [1100, 1250, 180]]) items.push({ def: accessoryDef('chair', 0), pos: [tx + dx, ty + dy, 0], rot: r });
      items.push({ def: accessoryDef('pendant', 3), pos: [tx + 200, ty + 425, H], rot: 0 });
    }
  }

  // ---- door & decor
  room.openings.push({ id: rid('O'), wall: has('left') ? frontW.id : leftW.id, type: 'door', at: has('left') ? W / 2 - 450 : 200, w: 900, h: 2100, sill: 0 });
  items.push({ def: accessoryDef('plant', 0), pos: [W - 520, -Dp + 300, 0], rot: 0 });

  // ---- real-life finish: rounded worktop edges, sockets above the worktop, skirting along the free walls
  for (const wt of worktops) wt.spec.edge ||= 'pencil';
  if (o.sockets !== false) items.push(...sockets(runs, frames, room, top, has));
  if (FT) room.walls = spliceFeature(room, FT, sideLen); // the breast / bay in the walls, openings moved onto their segment
  if (o.skirting !== false) room.skirting = { on: true, profile: 'flat', h: 80, t: 16, mat: 'F-WHITE', doorGaps: true, skip: skirtSkips(room.walls, items) };
  if (o.wallUnits) room.wallBand = { bottom: wallZ, top: wallZ + wallH }; // wall units stay in this band (js/core/constraints.js)
  stampFamilies(items.map((it) => it.def)); // units of one type share a family: edit one, apply to its siblings (item 31)
  return { room, items, worktops };
}

/**
 * Double sockets 220 mm above the worktop, about every 1200 mm along each run, kept clear of the hob, the sink, tall
 * units and windows. Sides are measured like the runs (s from the run's start corner).
 */
function sockets(runs, frames, room, top, has) {
  const out = [], SW = 160;
  for (const [side, run] of Object.entries(runs)) {
    const base = run.filter((r) => r.side === side && r.pos[2] === 0 && r.def.kind === 'cabinet');
    if (!base.length) continue;
    const S0 = Math.min(...base.map((r) => r.s)), S1 = Math.max(...base.map((r) => r.s + r.def.spec.w));
    const blocked = [];
    for (const r of base) {
      const c = r.def.code || '';
      if (/^HB/.test(c)) blocked.push([r.s - 150, r.s + r.def.spec.w + 150]); // hob: no sockets behind it
      if (/^S\d/.test(c)) blocked.push([r.s - 50, r.s + r.def.spec.w + 50]); // sink and tap
      if (/^CB/.test(c)) blocked.push([r.s, r.s + r.def.spec.w]); // corner unit: the other run's worktop meets it
    }
    const wall = room.walls[{ back: 0, right: 1, front: 2, left: 3 }[side]];
    for (const o of room.openings.filter((x) => x.wall === wall?.id)) {
      const a = side === 'left' ? Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]) - o.at - o.w : o.at;
      blocked.push([a - 100, a + o.w + 100]);
    }
    const free = (s) => !blocked.some(([a, b]) => s + SW > a && s < b);
    for (let s = S0 + 300; s + SW <= S1 - 200; s += 1200) {
      let p = s;
      while (!free(p) && p + SW <= S1 - 200) p += 50;
      if (p + SW > S1 - 200 || !free(p)) continue;
      const f = frames[side], [x, y] = f.at(p, 0, SW);
      out.push({ def: accessoryDef('socket', 1), pos: [Math.round(x), Math.round(y), top + 220], rot: f.rot });
    }
  }
  return out;
}

/** Spans of each wall with a floor unit or filler standing against it (skirting is left out there). */
function skirtSkips(walls, items) {
  const out = [];
  for (const w of walls) {
    const f = wallFrame(w), spans = [];
    for (const it of items) {
      const sp = it.def.spec || {};
      if (it.pos[2] !== 0 || !['cabinet', 'panel'].includes(it.def.kind) || !sp.w || !sp.d) continue;
      const c = Math.cos((it.rot * Math.PI) / 180), s = Math.sin((it.rot * Math.PI) / 180);
      const pts = [[0, 0], [sp.w, 0], [sp.w, sp.d], [0, sp.d]].map(([x, y]) => [it.pos[0] + x * c - y * s, it.pos[1] + x * s + y * c]);
      const pr = pts.map((p) => [(p[0] - w.a[0]) * f.u[0] + (p[1] - w.a[1]) * f.u[1], (p[0] - w.a[0]) * f.n[0] + (p[1] - w.a[1]) * f.n[1]]);
      const near = pr.filter(([al, off]) => Math.abs(off) < 40 && al > -40 && al < f.L + 40);
      if (near.length < 2) continue;
      spans.push([Math.max(0, Math.min(...pr.map((q) => q[0]))), Math.min(f.L, Math.max(...pr.map((q) => q[0])))]);
    }
    spans.sort((a, b) => a[0] - b[0]);
    for (const [a, b] of spans) {
      const last = out.at(-1);
      if (last && last.wall === w.id && a <= last.b + 60) last.b = Math.max(last.b, b); // close small gaps between units
      else out.push({ wall: w.id, a: Math.round(a), b: Math.round(b) });
    }
  }
  return out;
}
