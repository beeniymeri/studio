// PROFIN CNC simulator: machining plan per panel (cycles on the fixed drill bank, horizontal head or tool
// changer, gang drilling when the row pitch matches the bank), a timed state machine
// (tool change → head select → move → cut → retract … → home), a 2D playback view, a simple 3D
// (projected) panel view and a playback controller. Times are ESTIMATES from starter feeds.

import { holesOf, isEdgeFace, toolById, atcSlot, panelOutline, OP_TYPES, polygonPocketPaths, fixedSpindles } from './machining.js';
import { effectiveOps, opFeeds } from './process.js';

export const SIM_TIMES = { atcChange: 8, headSelect: 1.2, flip: 25, rapidXY: 40000, rapidZ: 15000, clearZ: 5, safeZ: 20, home: [0, 0] };
const SRC_RANK = { BORING_HEAD: 0, HORIZONTAL_HEAD: 1, ATC: 2 };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const plen = (pts, closed) => pts.reduce((s, p, i) => (i || closed ? s + dist(pts[(i - 1 + pts.length) % pts.length], p) : s), 0);

/** Display point of an op location: face ops as is, edge ops on the panel border. */
export function edgePoint(P, face, along) {
  return face === 'LEFT' ? [0, along] : face === 'RIGHT' ? [P.L, along] : face === 'FRONT' ? [along, 0] : face === 'BACK' ? [along, P.W] : null;
}
const rectRings = (x0, y0, x1, y1, d, stop = Infinity) => {
  const out = [], r = d / 2, maxI = Math.min((x1 - x0) / 2, (y1 - y0) / 2);
  for (let i = r; i <= Math.min(maxI, stop) + 1e-6; i += 0.8 * d) out.push([[x0 + i, y0 + i], [x1 - i, y0 + i], [x1 - i, y1 - i], [x0 + i, y1 - i], [x0 + i, y0 + i]]);
  return out.length ? out : [[[x0 + (x1 - x0) / 2, y0 + (y1 - y0) / 2]]];
};
const bb = (pts) => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];

/** Fixed spindle(s) for a drill op: same Ø (±0.26) on the matching bank. */
function fixedSlots(op, machine) {
  const fx = fixedSpindles(machine);
  if (isEdgeFace(op.face)) {
    const bank = op.face === 'LEFT' || op.face === 'RIGHT' ? 'H_X' : 'H_Y';
    return fx.filter((s) => (s.bank === bank || s.bank === 'H_SINGLE') && Math.abs(s.dia - op.dia) <= 0.26);
  }
  const bank = op.axis === 'Y' ? 'V_Y' : 'V_X';
  const row = fx.filter((s) => s.bank === bank && Math.abs(s.dia - op.dia) <= 0.26);
  return row.length ? row : fx.filter((s) => (s.bank.startsWith('V_')) && Math.abs(s.dia - op.dia) <= 0.26);
}

/**
 * Cycles of one panel: [{ op, face, source, tool, slot, holes, gang, path, cut, depth, label }].
 * `optimize` sorts by source (boring head, horizontal head, tool changer) → tool → face.
 */
export function simPlan(P, machine, { process = null, optimize = false } = {}) {
  const cycles = [];
  effectiveOps(P, process).forEach((op, idx) => {
    const base = { op, idx, face: op.face, tool: op.tool, depth: op.through ? P.T : op.depth, label: OP_TYPES[op.type]?.label || op.type };
    if (op.kind === 'DRILL') {
      const pts = holesOf(op), slots = op.type === 'HINGE_CUP' && machine?.head?.rules?.hingeSource !== 'FIXED' ? [] : fixedSlots(op, machine);
      if (slots.length) {
        const edge = isEdgeFace(op.face), offs = slots.map((s) => s.offset).sort((a, b) => a - b);
        let g = 1;
        if (!edge && op.count > 1 && offs.length > 1) {
          const step = +machine?.head?.rules?.pitch || 32, k = Math.round((op.pitch || 0) / step);
          if (k >= 1 && Math.abs(op.pitch - k * step) <= 0.35) g = Math.max(1, Math.floor((offs.length - 1) / k) + 1);
        }
        for (let i = 0; i < pts.length; i += g) cycles.push({ ...base, source: edge ? 'HORIZONTAL_HEAD' : 'BORING_HEAD', slot: slots.map((s) => s.id).slice(0, Math.min(g, pts.length - i)).join('+'), holes: pts.slice(i, i + g), gang: Math.min(g, pts.length - i) });
      } else for (const p of pts) cycles.push({ ...base, source: 'ATC', slot: atcSlot(op.tool, machine) || 'manual', holes: [p], gang: 1 });
      return;
    }
    const t = toolById(op.tool) || { dia: 6 }, d = t.dia || op.width || 6;
    let paths = [];
    if (op.kind === 'LINE' && isEdgeFace(op.face)) paths = [[edgePoint(P, op.face, op.x), edgePoint(P, op.face, op.x + op.length)]]; // edge slot, seen on the border
    else if (op.kind === 'LINE') paths = [[[op.x, op.y], op.axis === 'X' ? [op.x + op.length, op.y] : [op.x, op.y + op.length]]];
    else if (op.kind === 'RECT' && op.type !== 'GOLA_NOTCH') paths = rectRings(op.x, op.y, op.x + op.w, op.y + op.h, d).reverse();
    else if (op.kind === 'RECT') paths = [panelOutline(P)[0].concat([panelOutline(P)[0][0]])];
    else if (op.kind === 'PATH' && op.points?.length > 1) {
      if (/POCKET/.test(op.strategy || '') && op.closed && op.shaped) paths = polygonPocketPaths(op.points, d);
      else if (/POCKET/.test(op.strategy || '') && op.closed) { const b = bb(op.points), isl = op.island ? bb(op.island) : null; paths = rectRings(...b, d, isl ? isl[0] - b[0] - d / 2 : Infinity); if (!isl) paths.reverse(); }
      else paths = [op.closed ? [...op.points, op.points[0]] : op.points];
    } else if (op.kind === 'CONTOUR') paths = [[[0, 0], [P.L, 0], [P.L, P.W], [0, P.W], [0, 0]]];
    if (!paths.length) return;
    cycles.push({ ...base, source: 'ATC', slot: atcSlot(op.tool, machine) || 'manual', paths, gang: 1 });
  });
  if (optimize) cycles.sort((a, b) => (a.face === 'BOTTOM') - (b.face === 'BOTTOM') || SRC_RANK[a.source] - SRC_RANK[b.source] || String(a.tool).localeCompare(String(b.tool)) || String(a.face).localeCompare(String(b.face)) || a.idx - b.idx);
  else cycles.sort((a, b) => (a.face === 'BOTTOM') - (b.face === 'BOTTOM'));
  return cycles;
}

/** Timed segments for a plan: [{ kind, t0, dur, ci, from, to, path?, label }], total seconds. */
export function simTimeline(P, plan, machine, { process = null } = {}) {
  const S = SIM_TIMES, seg = [];
  let t = 0, pos = S.home.slice(), tool = null, src = null, face = 'TOP';
  const push = (kind, dur, o = {}) => { seg.push({ kind, t0: t, dur: Math.max(0.05, dur), ...o }); t += Math.max(0.05, dur); };
  const xyTime = (a, b) => (dist(a, b) / S.rapidXY) * 60 + 0.15;
  const zTime = (dz) => (Math.abs(dz) / S.rapidZ) * 60;
  plan.forEach((c, ci) => {
    if (c.face === 'BOTTOM' && face !== 'BOTTOM') { push('SETUP', S.flip, { ci, label: 'Turn the panel over (setup 2)' }); face = 'BOTTOM'; }
    if (c.source === 'ATC' && tool !== c.tool) { push('TOOL_CHANGE', machine?.gcode?.toolChange === 'manual' ? 30 : S.atcChange, { ci, label: `Tool change → ${c.tool}${c.slot ? ` (${c.slot})` : ''}` }); tool = c.tool; }
    if (c.source !== 'ATC' && (src !== c.source || tool !== c.tool)) { push('HEAD_SELECT', S.headSelect, { ci, label: `${c.source === 'BORING_HEAD' ? 'Drill head' : 'Horizontal head'} — spindles ${c.slot}` }); tool = c.tool; }
    src = c.source;
    const f = opFeeds(c.op, P, process), feed = Math.max(1, f.feed) / 60, plunge = Math.max(1, f.plunge) / 60;
    const start = c.holes ? (isEdgeFace(c.face) ? edgePoint(P, c.face, c.holes[0][0]) : c.holes[0]) : c.paths[0][0];
    push('MOVE', xyTime(pos, start) + zTime(S.safeZ - S.clearZ), { ci, from: pos, to: start, label: 'Positioning' });
    pos = start;
    if (c.holes) {
      const depth = c.depth + S.clearZ;
      push('CUT', depth / plunge, { ci, from: start, to: start, label: c.gang > 1 ? `${c.gang} holes at once` : 'Drilling' });
      push('RETRACT', zTime(depth + S.safeZ), { ci, from: start, to: start, label: 'Retract' });
    } else {
      const passes = Math.max(1, Math.ceil(((c.depth || 1) - (c.op.startDepth || 0)) / Math.max(0.5, f.step || 3)));
      const len = c.paths.reduce((a, p) => a + plen(p, false), 0) * passes;
      const flat = c.paths.flat();
      push('CUT', len / feed + (passes * c.paths.length * (c.depth / passes + S.clearZ)) / plunge, { ci, from: start, to: flat[flat.length - 1], path: flat, label: `${passes} pass${passes > 1 ? 'es' : ''}` });
      pos = flat[flat.length - 1];
      push('RETRACT', zTime(c.depth + S.safeZ), { ci, from: pos, to: pos, label: 'Retract' });
    }
  });
  push('HOME', xyTime(pos, S.home), { ci: plan.length - 1, from: pos, to: S.home.slice(), label: 'Head home' });
  return { segments: seg, total: t, cycles: plan.length, toolChanges: seg.filter((s) => s.kind === 'TOOL_CHANGE').length };
}

/** State at time t: { seg, si, ci, k (0…1 in the segment), head [x,y], done (cycle index < done are finished) }. */
export function simState(tl, t) {
  const S = tl.segments;
  if (!S.length) return { si: -1, ci: -1, k: 1, head: [0, 0], done: 0, t: 0 };
  t = Math.max(0, Math.min(tl.total, t));
  let si = S.findIndex((s) => t < s.t0 + s.dur);
  if (si < 0) si = S.length - 1;
  const s = S[si], k = Math.min(1, (t - s.t0) / s.dur);
  let head = s.to || s.from || [0, 0];
  if (s.from && s.to && s.kind === 'MOVE') head = [s.from[0] + (s.to[0] - s.from[0]) * k, s.from[1] + (s.to[1] - s.from[1]) * k];
  if (s.kind === 'CUT' && s.path?.length > 1) head = along(s.path, k);
  const finished = (ci) => S.some((x, i) => x.ci === ci && x.kind === 'RETRACT' && i < si) || (s.ci === ci && s.kind === 'RETRACT');
  let done = 0;
  while (done < tl.cycles && finished(done)) done++;
  return { si, seg: s, ci: s.ci, k, head, done, t };
}
function along(pts, k) {
  const L = plen(pts, false) * k;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) { const d = dist(pts[i - 1], pts[i]); if (acc + d >= L) { const f = d ? (L - acc) / d : 0; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]; } acc += d; }
  return pts[pts.length - 1];
}
const partial = (pts, k) => { const L = plen(pts, false) * k, out = [pts[0]]; let acc = 0; for (let i = 1; i < pts.length; i++) { const d = dist(pts[i - 1], pts[i]); if (acc + d >= L) { out.push(along(pts, k)); break; } out.push(pts[i]); acc += d; } return out; };

export const fmtTime = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${s.toFixed(1)} s`);

/** Estimated machine time for a whole job: { total, panels: [{ code, unit, copies, seconds }] }. */
export function jobTime(groups, machine, process) {
  let total = 0;
  const panels = groups.map((g) => {
    const tl = simTimeline(g.panel, simPlan(g.panel, machine, { process, optimize: true }), machine, { process });
    total += tl.total * g.units.length;
    return { code: g.panel.code, unit: g.unit.name, copies: g.units.length, seconds: tl.total, toolChanges: tl.toolChanges };
  });
  return { total, panels };
}

// ------------------------------------------------------------------ views
const COL = { HINGE: '#2f9e55', CONNECTOR: '#8b5cf6', SYSTEM32: '#2563eb', HARDWARE: '#0891b2', DRILLING: '#2563eb', GROOVE: '#b7791f', CONTOUR: '#0e7490', POCKET: '#b7791f', FRONT: '#be185d', EDGE: '#be185d', MACHINING: '#555' };
const colorOf = (op) => COL[OP_TYPES[op.type]?.family] || '#2563eb';

/** 2D playback frame (TOP view, Y up). Finished cycles solid, current cycle red, head marker. */
export function simSVG(P, plan, state, { w = 720, h = 420 } = {}) {
  const pad = 30, s = Math.min((w - 2 * pad) / P.L, (h - 2 * pad) / P.W), X = (x) => pad + x * s, Y = (y) => h - pad - y * s;
  const loops = panelOutline(P).map((lp) => `M${lp.map((p) => `${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join(' L')} Z`).join(' ');
  let g = `<path d="${loops}" fill="#efe6d6" stroke="#333" stroke-width="1.2" fill-rule="evenodd"/>`;
  plan.forEach((c, ci) => {
    const done = ci < state.done, cur = ci === state.ci, col = cur ? '#f06d78' : colorOf(c.op), op = done || cur ? 1 : 0.28;
    if (c.holes) {
      for (const hp of c.holes) {
        const p = isEdgeFace(c.face) ? edgePoint(P, c.face, hp[0]) : hp;
        const r = Math.max(1.6, ((c.op.dia || 5) / 2) * s);
        g += isEdgeFace(c.face) ? `<rect x="${(X(p[0]) - 3).toFixed(1)}" y="${(Y(p[1]) - 3).toFixed(1)}" width="6" height="6" fill="${col}" opacity="${op}"/>`
          : `<circle cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="${r.toFixed(1)}" fill="${done ? col : 'none'}" stroke="${col}" stroke-width="${cur ? 2 : 1}" opacity="${op}"${c.face === 'BOTTOM' ? ' stroke-dasharray="3 2"' : ''}/>`;
      }
    } else {
      const wd = Math.max(1.5, ((toolById(c.tool)?.dia || c.op.width || 4) * s));
      const pts = cur && state.seg?.kind === 'CUT' ? partial(c.paths.flat(), state.k) : done ? c.paths.flat() : c.paths.flat();
      g += `<polyline points="${c.paths.flat().map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ')}" fill="none" stroke="${colorOf(c.op)}" stroke-width="1" opacity=".3"/>`;
      if (done || cur) g += `<polyline points="${pts.map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ')}" fill="none" stroke="${col}" stroke-width="${wd.toFixed(1)}" stroke-linejoin="round" stroke-linecap="round" opacity="${done ? 0.55 : 0.85}"/>`;
    }
  });
  if (state.head) {
    const hx = X(state.head[0]), hy = Y(state.head[1]), cutting = state.seg?.kind === 'CUT';
    g += `<g stroke="${cutting ? '#f06d78' : '#111'}" stroke-width="1.5" fill="none"><circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="9"/><path d="M${(hx - 14).toFixed(1)} ${hy.toFixed(1)} H${(hx + 14).toFixed(1)} M${hx.toFixed(1)} ${(hy - 14).toFixed(1)} V${(hy + 14).toFixed(1)}"/></g>`;
  }
  g += `<text x="${pad}" y="${h - 8}" font-size="11" fill="#555">X → ${P.L} mm · Y ↑ ${P.W} mm · origin lower-left of the top face · dashed = bottom face</text>`;
  return `<svg class="sim-svg" viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px;background:#fff;border:1px solid rgba(128,128,128,.3);border-radius:8px">${g}</svg>`;
}

/**
 * Projected 3D panel: extruded outline (notches included), top-face holes as ellipses, edge bores as
 * horizontal tunnels from the edge into the board, grooves / pockets / paths on the top face. With a
 * simulator `plan` + `state`, finished cycles are solid, the running cycle grows (tunnel length, path drawn
 * up to the head) and the head is shown; without them every operation is drawn.
 */
export function panel3DSVG(P, { yaw = -0.72, pitch = 0.5, w = 720, h = 420, done = null, plan = null, state = null } = {}) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const prj = ([x, y, z]) => { x -= P.L / 2; y -= P.W / 2; z -= P.T / 2; const xr = x * cy - y * sy, yr = x * sy + y * cy; return [xr, yr * sp + z * cp, yr * cp - z * sp]; };
  const lp = panelOutline(P)[0], top = lp.map(([x, y]) => prj([x, y, P.T])), bot = lp.map(([x, y]) => prj([x, y, 0]));
  const all = [...top, ...bot], b = bb(all), sc = Math.min((w - 60) / (b[2] - b[0] || 1), (h - 60) / (b[3] - b[1] || 1));
  const S = ([x, y]) => [w / 2 + (x - (b[0] + b[2]) / 2) * sc, h / 2 - (y - (b[1] + b[3]) / 2) * sc];
  const XY = (p) => S(prj(p)).map((v) => v.toFixed(1));
  const poly = (pts, fill, extra = '') => `<polygon points="${pts.map((p) => S(p).map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="${fill}" stroke="#333" stroke-width=".8" ${extra}/>`;
  const sides = lp.map((p, i) => { const j = (i + 1) % lp.length; return { pts: [bot[i], bot[j], top[j], top[i]], z: (bot[i][2] + bot[j][2]) / 2, n: i }; }).sort((a, b2) => b2.z - a.z);
  let g = '';
  for (const sd of sides) g += poly(sd.pts, '#d9cdb8');
  g += poly(top, '#efe6d6', 'fill-opacity=".92"');
  const ell = (x, y, z, r, col, o) => { const c = S(prj([x, y, z])), rx = r * sc, ry = r * sc * Math.abs(cp); return `<ellipse cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" rx="${Math.max(1.2, rx).toFixed(1)}" ry="${Math.max(0.8, ry).toFixed(1)}" fill="${col}" opacity="${o}"/>`; };
  const inward = { LEFT: [1, 0], RIGHT: [-1, 0], FRONT: [0, 1], BACK: [0, -1] };
  const cycles = plan || P.ops.map((op) => ({ op, face: op.face, holes: op.kind === 'DRILL' ? holesOf(op) : null, paths: null }));
  cycles.forEach((c, ci) => {
    const op = c.op, cur = !!state && ci === state.ci, fin = state ? ci < state.done : !done || done.has(op.id);
    const k = cur ? (state.seg?.kind === 'CUT' ? state.k : state.seg?.kind === 'RETRACT' ? 1 : 0) : 1;
    const col = cur ? '#f06d78' : colorOf(op), o = fin || cur ? 0.95 : 0.32;
    if (op.kind === 'DRILL' && c.face === 'TOP') for (const [x, y] of c.holes || holesOf(op)) g += ell(x, y, P.T, (op.dia || 5) / 2, cur ? col : '#2b2b2b', (fin || cur ? 0.85 : 0.3) * (cur && !k ? 0.5 : 1));
    else if (op.kind === 'DRILL' && isEdgeFace(c.face)) {
      // horizontal tunnel: from the edge into the board, as deep as the bore (grows while it is drilled)
      const [dx, dy] = inward[c.face], len = (op.depth || 10) * (fin || !state ? 1 : k), wd = Math.max(2, (op.dia || 8) * sc * 0.75);
      for (const [a, t] of c.holes || holesOf(op)) {
        const p0 = edgePoint(P, c.face, a), p1 = [p0[0] + dx * len, p0[1] + dy * len];
        const A = XY([p0[0], p0[1], t]), B = XY([p1[0], p1[1], t]);
        if (len > 0.05) g += `<line x1="${A[0]}" y1="${A[1]}" x2="${B[0]}" y2="${B[1]}" stroke="${col}" stroke-width="${wd.toFixed(1)}" stroke-linecap="round" opacity="${Math.min(0.85, o)}"/>`;
        g += `<circle cx="${A[0]}" cy="${A[1]}" r="${Math.max(1.5, ((op.dia || 8) / 2) * sc * 0.6).toFixed(1)}" fill="#2b2b2b" stroke="${col}" opacity="${o}"/>`;
      }
    } else if (c.face === 'TOP' && op.kind !== 'DRILL') {
      const paths = c.paths || [op.kind === 'LINE' ? [[op.x, op.y], op.axis === 'X' ? [op.x + op.length, op.y] : [op.x, op.y + op.length]] : op.kind === 'RECT' ? [[op.x, op.y], [op.x + op.w, op.y], [op.x + op.w, op.y + op.h], [op.x, op.y + op.h], [op.x, op.y]] : op.points ? (op.closed ? [...op.points, op.points[0]] : op.points) : null].filter(Boolean);
      const flat = paths.flat();
      if (flat.length < 2) return;
      const line = (pts, wdt, op2, colr) => `<polyline points="${pts.map(([x, y]) => XY([x, y, P.T]).join(',')).join(' ')}" fill="none" stroke="${colr}" stroke-width="${wdt.toFixed(1)}" stroke-linejoin="round" stroke-linecap="round" opacity="${op2}"/>`;
      const wdt = Math.max(1.2, (toolById(op.tool)?.dia || op.width || 3) * sc * 0.8);
      g += line(flat, 1, fin ? 0.5 : 0.28, colorOf(op));
      if (fin && !cur) g += line(flat, wdt, 0.55, col);
      if (cur && k > 0) g += line(partial(flat, k), wdt, 0.9, col);
    }
  });
  if (state?.head && plan?.length) {
    // spindle: from above the panel down to the cutting point (edge work at mid-thickness)
    const c = plan[state.ci], edge = c && isEdgeFace(c.face), zc = edge ? (c.holes?.[0]?.[1] ?? P.T / 2) : state.seg?.kind === 'CUT' ? P.T : P.T + 8;
    const A = XY([state.head[0], state.head[1], zc + 60]), B = XY([state.head[0], state.head[1], zc]);
    g += `<g stroke="${state.seg?.kind === 'CUT' ? '#f06d78' : '#111'}" stroke-width="2" fill="none"><line x1="${A[0]}" y1="${A[1]}" x2="${B[0]}" y2="${B[1]}"/><circle cx="${B[0]}" cy="${B[1]}" r="4"/></g>`;
  }
  g += `<text x="10" y="${h - 8}" font-size="11" fill="#555">${esc(P.code)} · ${P.L} × ${P.W} × ${P.T} mm · top face and edges shown (bottom-face work is hidden) · drag to turn, double-click to reset</text>`;
  return `<svg class="sim-3d" viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px;background:#fff;border:1px solid rgba(128,128,128,.3);border-radius:8px;touch-action:none">${g}</svg>`;
}

// ------------------------------------------------------------------ playback controller (DOM)
const SPEEDS = [1, 4, 16, 64];
/** Mount a simulator for panel P into `el`. Returns { destroy, plan, timeline }. */
export function mountSimulator(el, P, machine, { process = null, labels = (s) => s } = {}) {
  const T = labels;
  let optimize = true, plan, tl, t = 0, playing = false, speed = 16, last = 0, raf = 0, view = '2d', yaw = -0.72, pitch = 0.5;
  const rebuild = () => { plan = simPlan(P, machine, { process, optimize }); tl = simTimeline(P, plan, machine, { process }); t = Math.min(t, tl.total); };
  rebuild();
  el.innerHTML = `<div class="sim-bar" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0 8px">
    <button class="btn primary" data-sim="play">▶ ${T('Play')}</button><button class="btn" data-sim="pause">❚❚ ${T('Pause')}</button><button class="btn" data-sim="stop">■ ${T('Stop')}</button>
    <button class="btn" data-sim="prev">◀ ${T('Step')}</button><button class="btn" data-sim="next">${T('Step')} ▶</button>
    <label>${T('Speed')} <select data-sim="speed">${SPEEDS.map((v) => `<option value="${v}" ${v === speed ? 'selected' : ''}>${v}×</option>`).join('')}</select></label>
    <label><input type="checkbox" data-sim="opt" checked/> ${T('Optimise tool order')}</label>
    <label>${T('View')} <select data-sim="view"><option value="2d">2D</option><option value="3d">3D</option></select></label></div>
    <input type="range" data-sim="time" min="0" max="1000" value="0" style="width:100%"/>
    <div data-sim="hud" class="hint" style="font-family:var(--mono);min-height:2.6em;margin:4px 0"></div><div data-sim="view-el"></div>`;
  const $ = (k) => el.querySelector(`[data-sim="${k}"]`);
  const draw = () => {
    const st = simState(tl, t), c = plan[st.ci], s = st.seg;
    if (view === '2d') $('view-el').innerHTML = simSVG(P, plan, st);
    else $('view-el').innerHTML = panel3DSVG(P, { yaw, pitch, plan, state: st });
    $('time').value = tl.total ? Math.round((t / tl.total) * 1000) : 0;
    const holesTotal = plan.reduce((a, x) => a + (x.holes?.length || 0), 0), holesDone = plan.slice(0, st.done).reduce((a, x) => a + (x.holes?.length || 0), 0);
    $('hud').innerHTML = !plan.length ? esc(T('No machining on this panel.')) : `${esc(s?.kind || '')} · ${esc(s?.label || '')}${c ? ` · ${esc(c.label)} ${esc(c.face)} · ${esc(c.tool)} ${esc(c.slot || '')}${c.gang > 1 ? ` · ${c.gang} ${esc(T('holes at once'))}` : ''}` : ''}<br>${T('Cycle')} ${Math.min(st.done + 1, plan.length)}/${plan.length} · ${T('Holes')} ${holesDone}/${holesTotal} · ${fmtTime(t)} / ${fmtTime(tl.total)} · ${tl.toolChanges} ${T('tool changes')}`;
  };
  const tick = (now) => {
    if (!playing) return;
    const dt = last ? (now - last) / 1000 : 0;
    last = now;
    t += dt * speed;
    if (t >= tl.total) { t = tl.total; playing = false; }
    draw();
    if (playing) raf = (globalThis.requestAnimationFrame || ((f) => setTimeout(() => f(Date.now()), 33)))(tick);
  };
  const stepTo = (dir) => {
    const st = simState(tl, t), ci = Math.max(0, Math.min(plan.length - 1, st.ci + dir));
    const seg = tl.segments.find((x) => x.ci === ci && x.kind === 'RETRACT');
    t = seg ? seg.t0 + seg.dur : t;
    playing = false; draw();
  };
  el.onclick = (e) => {
    const k = e.target.closest('[data-sim]')?.dataset.sim;
    if (k === 'play') { if (t >= tl.total) t = 0; playing = true; last = 0; raf = (globalThis.requestAnimationFrame || ((f) => setTimeout(() => f(Date.now()), 33)))(tick); }
    if (k === 'pause') { playing = false; draw(); }
    if (k === 'stop') { playing = false; t = 0; draw(); }
    if (k === 'prev') stepTo(-1);
    if (k === 'next') stepTo(1);
  };
  el.oninput = (e) => {
    const k = e.target.dataset.sim;
    if (k === 'time') { t = (+e.target.value / 1000) * tl.total; draw(); }
    if (k === 'speed') speed = +e.target.value || 16;
    if (k === 'opt') { optimize = e.target.checked; rebuild(); draw(); }
    if (k === 'view') { view = e.target.value; draw(); }
  };
  let drag = null;
  el.onpointerdown = (e) => { if (view === '3d' && e.target.closest('svg')) drag = [e.clientX, e.clientY, yaw, pitch]; };
  el.onpointermove = (e) => { if (!drag) return; yaw = drag[2] + (e.clientX - drag[0]) * 0.009; pitch = Math.max(0.05, Math.min(1.45, drag[3] + (e.clientY - drag[1]) * 0.009)); draw(); };
  el.onpointerup = () => { drag = null; };
  el.ondblclick = () => { if (view === '3d') { yaw = -0.72; pitch = 0.5; draw(); } };
  draw();
  return { destroy: () => { playing = false; if (raf && globalThis.cancelAnimationFrame) cancelAnimationFrame(raf); el.innerHTML = ''; }, get plan() { return plan; }, get timeline() { return tl; } };
}
