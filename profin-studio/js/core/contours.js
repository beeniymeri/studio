// 2D outlines for machined boards: shaped front corners and notched side panels.
// Pure helpers shared by the cabinet engine and the editors. Points are [u, v] in mm.

export const arcSegments = (r) => Math.min(18, Math.max(4, Math.ceil(r / 8)));
const clean = (pts) => pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.05);
const arc = (cx, cz, r, a0, a1) => {
  const n = arcSegments(r), out = [];
  for (let i = 0; i <= n; i++) { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; out.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]); }
  return out;
};

export const CORNER_KEYS = ['tl', 'tr', 'br', 'bl'];
/** Corner value limit for a w × h front. */
export const cornerLimit = (w, h) => Math.max(0, Math.min(w, h) / 2 - 0.1);
/** True when any corner is rounded or chamfered. */
export const shaped = (corners) => !!corners && CORNER_KEYS.some((k) => corners[k] && corners[k].m !== 'square' && Number(corners[k].v) > 0);

/**
 * Front outline in the XZ plane, TL → TR → BR → BL. corners = { tl|tr|br|bl: { m: 'round'|'chamfer'|'square', v } };
 * the value is clamped to min(w, h)/2 − 0.1, arcs get clamp(ceil(r/8), 4, 18) segments.
 */
export function frontPolygon(x0, x1, z0, z1, corners = {}) {
  const lim = cornerLimit(x1 - x0, z1 - z0);
  const C = { tl: [x0, z1, 1, -1, 180], tr: [x1, z1, -1, -1, 90], br: [x1, z0, -1, 1, 0], bl: [x0, z0, 1, 1, -90] };
  const pts = [];
  for (const k of CORNER_KEYS) {
    const [px, pz, sx, sz, a0] = C[k], c = corners[k] || {}, v = Math.min(Math.max(0, Number(c.v) || 0), lim);
    if (!v || c.m === 'square' || !c.m) { pts.push([px, pz]); continue; }
    const cx = px + sx * v, cz = pz + sz * v;
    if (c.m === 'chamfer') { const a = arc(cx, cz, v, a0, a0 - 90); pts.push(a[0], a.at(-1)); } else pts.push(...arc(cx, cz, v, a0, a0 - 90));
  }
  return clean(pts);
}

/** Short text for a corner set, e.g. "TL R50, TR R50" (empty when square). */
export function cornerText(corners = {}, w = 1e9, h = 1e9) {
  const lim = cornerLimit(w, h);
  return CORNER_KEYS.filter((k) => corners[k] && corners[k].m !== 'square' && Number(corners[k].v) > 0)
    .map((k) => `${k.toUpperCase()} ${corners[k].m === 'chamfer' ? 'C' : 'R'}${Math.round(Math.min(Number(corners[k].v), lim) * 10) / 10}`).join(', ');
}

/**
 * Side panel outline in the YZ plane (u = depth from the carcass front, v = height) with handleless notches cut
 * into the front edge. y0 = the panel's front edge, y1 = its back edge, z0..z1 its height.
 * notches = [{ z0, z1, depth (from the carcass front), r }]. Only real overlaps are merged (max depth / radius).
 * Returns { pts, cuts } where cuts are the notches actually machined (clamped, panel-relative depth).
 */
export function notchedSide(y0, y1, z0, z1, notches = []) {
  const list = notches.map((n) => ({ lo: Math.max(z0, n.z0), hi: Math.min(z1, n.z1), dep: Math.min(n.depth - y0, (y1 - y0) / 2), r: Number(n.r) || 0, kind: n.kind, code: n.code }))
    .filter((n) => n.hi - n.lo > 0.5 && n.dep > 0.5).sort((a, b) => b.hi - a.hi);
  const cuts = [];
  for (const n of list) {
    const p = cuts.at(-1);
    if (p && n.hi > p.lo + 0.01) { p.lo = Math.min(p.lo, n.lo); p.dep = Math.max(p.dep, n.dep); p.r = Math.max(p.r, n.r); } else cuts.push({ ...n });
  }
  const pts = [];
  const atTop = cuts[0] && cuts[0].hi >= z1 - 0.01;
  pts.push([atTop ? y0 + cuts[0].dep : y0, z1]);
  let bottomOpen = false;
  cuts.forEach((n, i) => {
    const r = Math.max(0, Math.min(n.r, n.dep / 2, (n.hi - n.lo) / 2)), d = y0 + n.dep;
    const top = i === 0 && atTop, bottom = n.lo <= z0 + 0.01;
    if (!top) { pts.push([y0, n.hi]); if (r > 0.2) pts.push(...arc(d - r, n.hi - r, r, 90, 0)); else pts.push([d, n.hi]); }
    if (bottom) { pts.push([d, z0]); bottomOpen = true; return; }
    if (r > 0.2) pts.push(...arc(d - r, n.lo + r, r, 0, -90)); else pts.push([d, n.lo]);
    pts.push([y0, n.lo]);
  });
  if (!bottomOpen) pts.push([y0, z0]);
  pts.push([y1, z0], [y1, z1]);
  return { pts: clean(pts).map((p) => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]), cuts: cuts.map((n) => ({ z0: n.lo, z1: n.hi, depth: Math.round(n.dep * 10) / 10, r: n.r, kind: n.kind, code: n.code })) };
}

// ------------------------------------------------------------------ CNC routed fronts

const cl = (v, a, b) => Math.min(b, Math.max(a, v));
const rr = (v) => Math.round(v * 10) / 10;
/** Left half of a shaped pocket outline, from the bottom centre to the top centre (x, z). */
function pocketHalf(shape, x0, x1, z0, z1, rise) {
  const a = (x1 - x0) / 2, cx = x0 + a, hgt = z1 - z0, rh = cl(rise * (x1 - x0), 5, hgt * 0.45), N = 14, pts = [];
  if (shape === 'archBoth') for (let i = 0; i <= N; i++) { const th = ((-90 - (90 * i) / N) * Math.PI) / 180; pts.push([cx + a * Math.cos(th), z0 + rh + rh * Math.sin(th)]); }
  else pts.push([cx, z0], [x0, z0]);
  const zs = z1 - rh;
  if (shape === 'cathedral') { // two arcs of radius 1.5 × half width meeting in a point, scaled to the rise
    const R = 1.5 * a, te = Math.acos((a - R) / R), k = rh / (R * Math.sin(te));
    for (let i = 0; i <= N; i++) { const th = Math.PI - ((Math.PI - te) * i) / N; pts.push([x0 + R + R * Math.cos(th), zs + R * Math.sin(th) * k]); }
  } else for (let i = 0; i <= N; i++) { const th = Math.PI - (Math.PI / 2) * (i / N); pts.push([cx + a * Math.cos(th), zs + rh * Math.sin(th)]); }
  return clean(pts);
}
const mirrorHalf = (pts, cx) => pts.map(([x, z]) => [2 * cx - x, z]).reverse();
/** Thin polygon around the segment p → q (an engraved line on the face). */
function stroke(p, q, w) {
  const dx = q[0] - p[0], dz = q[1] - p[1], L = Math.hypot(dx, dz) || 1, nx = ((-dz / L) * w) / 2, nz = ((dx / L) * w) / 2;
  return [[p[0] + nx, p[1] + nz], [q[0] + nx, q[1] + nz], [q[0] - nx, q[1] - nz], [p[0] - nx, p[1] - nz]];
}
/** Axis-aligned groove rectangles → face rectangles with their depth (greedy merge of a cell grid). */
function gridFaces(F, G) {
  const axis = (a, b, k0, k1) => [...new Set([a, b, ...G.flatMap((g) => [g[k0], g[k1]])].map(rr))].filter((v) => v >= rr(a) && v <= rr(b)).sort((p, q) => p - q);
  const xs = axis(F.x0, F.x1, 'x0', 'x1'), zs = axis(F.z0, F.z1, 'z0', 'z1');
  const out = [];
  let open = new Map();
  for (let j = 0; j < zs.length - 1; j++) {
    const cz = (zs[j] + zs[j + 1]) / 2, runs = [];
    for (let i = 0; i < xs.length - 1; i++) {
      const cx = (xs[i] + xs[i + 1]) / 2;
      const d = Math.max(0, ...G.filter((g) => cx > g.x0 && cx < g.x1 && cz > g.z0 && cz < g.z1).map((g) => g.d));
      const last = runs.at(-1);
      if (last && last.d === d) last.x1 = xs[i + 1]; else runs.push({ x0: xs[i], x1: xs[i + 1], d });
    }
    const next = new Map();
    for (const r of runs) {
      const k = `${r.x0}|${r.x1}|${r.d}`, o = open.get(k);
      if (o) { o.z1 = zs[j + 1]; next.set(k, o); } else { const n = { ...r, z0: zs[j], z1: zs[j + 1] }; out.push(n); next.set(k, n); }
    }
    open = next;
  }
  return out;
}

/**
 * Relief of a CNC model on a front x0..x1 × z0..z1 of thickness T.
 * Returns { mode: 'grid', dmax, faces: [{x0,x1,z0,z1,d}] } (d = depth below the face) or
 * { mode: 'shape', dmax, halves: [pts, pts] } (frame halves around a shaped pocket), plus
 * lines [{ pts, d }] (engraved strokes at surface depth d), ops (toolpaths for CAM) and a note.
 */
export function cncLayout(m, x0, x1, z0, z1, T) {
  const w = x1 - x0, h = z1 - z0, sh = cl(0.28 * T, 0.8, 4), dp = cl(0.48 * T, 1, 9), gd = (d) => cl(Number(d) || 1.5, 0.5, sh);
  const F = { x0, x1, z0, z1 }, G = [], lines = [], ops = [], txt = [];
  const pad = (r, p) => ({ x0: r.x0 + p, x1: r.x1 - p, z0: r.z0 + p, z1: r.z1 - p });
  const ok = (r) => r.x1 - r.x0 > 20 && r.z1 - r.z0 > 20;
  let inner = null;
  for (const [i, fw, d] of m.frames || []) {
    const a = pad(F, i), D = gd(d);
    if (!ok(pad(a, fw + 10))) continue;
    G.push({ x0: a.x0, x1: a.x0 + fw, z0: a.z0, z1: a.z1, d: D }, { x0: a.x1 - fw, x1: a.x1, z0: a.z0, z1: a.z1, d: D },
      { x0: a.x0 + fw, x1: a.x1 - fw, z0: a.z0, z1: a.z0 + fw, d: D }, { x0: a.x0 + fw, x1: a.x1 - fw, z0: a.z1 - fw, z1: a.z1, d: D });
    const ir = pad(a, fw);
    if (!inner || ir.x1 - ir.x0 < inner.x1 - inner.x0) inner = ir;
    ops.push({ type: 'FRONT_TOOLPATH', shape: 'RECT', offset: rr(i + fw / 2), width: rr(fw), depth: rr(D) });
    txt.push(`frame groove ${i}/${rr(fw)} × ${rr(D)}`);
  }
  const P = m.pocket;
  let pocket = null, pd = 0;
  if (P) {
    const b = cl(Number(P.border) || 60, 10, Math.min(w, h) / 2 - 25), r = pad(F, b);
    if (ok(r)) {
      pocket = { ...r, shape: P.shape || 'rect' };
      pd = cl(Number(P.depth) || 4, 1, dp);
      ops.push({ type: 'FRONT_POCKET', shape: pocket.shape, border: rr(b), depth: rr(pd), ...(P.rise ? { rise: P.rise } : {}) });
      txt.push(`${{ rect: '', archTop: 'arched ', archBoth: 'double-arched ', cathedral: 'cathedral ' }[pocket.shape] || ''}pocket ${rr(b)} × ${rr(pd)}`);
    }
  }
  const area = inner ? pad(inner, 12) : pad(F, Number.isFinite(m.margin) ? m.margin : 42);
  if (pocket?.shape === 'rect') G.push({ ...pocket, d: pd });
  if (!pocket && ok(area)) for (const [ax, ratio, sw, d] of m.splits || []) {
    const D = gd(d), rt = cl(Number(ratio) || 0.5, 0.08, 0.92);
    if (ax === 'v') { const x = area.x0 + rt * (area.x1 - area.x0); G.push({ x0: x - sw / 2, x1: x + sw / 2, z0: area.z0, z1: area.z1, d: D }); }
    else { const z = area.z0 + rt * (area.z1 - area.z0); G.push({ x0: area.x0, x1: area.x1, z0: z - sw / 2, z1: z + sw / 2, d: D }); }
    ops.push({ type: 'FRONT_TOOLPATH', shape: 'LINE', axis: ax === 'v' ? 'V' : 'H', ratio: rt, width: sw, depth: rr(D) });
    txt.push(`${ax === 'v' ? 'vertical' : 'horizontal'} split at ${Math.round(rt * 100)} %`);
  }
  for (const [kind, size, sw, d, onPanel, margin] of m.motifs || []) {
    const panel = onPanel && pocket, base = panel ? pd : 0, D = gd(d), flutes = /^flutes/.test(kind);
    const A = panel ? pad(pocket, 15) : inner ? pad(inner, 12) : Number.isFinite(margin) ? pad(F, margin) : flutes ? F : area;
    if (!ok(A)) continue;
    const cx = (A.x0 + A.x1) / 2, cz = (A.z0 + A.z1) / 2, seg = (p, q) => lines.push({ pts: stroke(p, q, sw), d: base });
    if (flutes) {
      const v = kind === 'flutesV', span = v ? A.x1 - A.x0 : A.z1 - A.z0, n = cl(Math.round(span / Math.max(10, Number(size) || 60)), 2, 80), p = span / n;
      for (let i = 1; i < n; i++) { const s = (v ? A.x0 : A.z0) + i * p; G.push(v ? { x0: s - sw / 2, x1: s + sw / 2, z0: A.z0, z1: A.z1, d: base + D } : { x0: A.x0, x1: A.x1, z0: s - sw / 2, z1: s + sw / 2, d: base + D }); }
      ops.push({ type: 'V_GROOVE', motif: kind, count: n - 1, pitch: rr(p), width: sw, depth: rr(D), onPanel: !!panel });
      txt.push(`${n - 1} ${v ? 'vertical' : 'horizontal'} grooves ${sw} × ${rr(D)}, pitch ${rr(p)}`);
      continue;
    }
    if (kind === 'diamond') { const q = [[cx, A.z1], [A.x1, cz], [cx, A.z0], [A.x0, cz]]; q.forEach((p, i) => seg(p, q[(i + 1) % 4])); txt.push('diamond'); }
    else if (kind === 'x') { seg([A.x0, A.z0], [A.x1, A.z1]); seg([A.x0, A.z1], [A.x1, A.z0]); txt.push('cross'); }
    else if (kind === 'diagPos' || kind === 'diagNeg') {
      const p = Math.max(20, Number(size) || 80), up = kind === 'diagPos';
      // 45° lines x = x0 + c ± (z − z0), clipped to the area
      for (let c = -(A.z1 - A.z0) + p / 2; c < A.x1 - A.x0; c += p) {
        const fx = (z) => A.x0 + c + (up ? z - A.z0 : A.z1 - z), pts = [];
        for (const z of [A.z0, A.z1]) { const x = fx(z); if (x >= A.x0 && x <= A.x1) pts.push([x, z]); }
        for (const x of [A.x0, A.x1]) { const z = up ? A.z0 + (x - A.x0 - c) : A.z1 - (x - A.x0 - c); if (z > A.z0 && z < A.z1) pts.push([x, z]); }
        if (pts.length >= 2) { pts.sort((a, b) => a[0] - b[0]); if (Math.hypot(pts.at(-1)[0] - pts[0][0], pts.at(-1)[1] - pts[0][1]) > 20) seg(pts[0], pts.at(-1)); }
      }
      txt.push(`diagonal lines, pitch ${p}`);
    } else if (kind === 'chevronUp' || kind === 'chevronDown') {
      const n = cl(Math.round(Number(size) || 5), 1, 20), s = Math.min((A.x1 - A.x0) * 0.3, (A.z1 - A.z0) / (n + 1)), up = kind === 'chevronUp';
      for (let k = 0; k < n; k++) { const z = A.z0 + ((A.z1 - A.z0 - s) * (k + 0.5)) / n, lo = up ? z : z + s, hi = up ? z + s : z; seg([A.x0, lo], [cx, hi]); seg([cx, hi], [A.x1, lo]); }
      txt.push(`${n} chevrons`);
    } else if (kind === 'fanTop') {
      const n = cl(Math.round(Number(size) || 7), 3, 15);
      for (let k = 0; k < n; k++) seg([cx, A.z0], [A.x0 + ((A.x1 - A.x0) * k) / (n - 1), A.z1]);
      txt.push(`fan of ${n} lines`);
    } else if (kind === 'archLine') {
      const r = pad(F, cl(Number(size) || 30, 8, Math.min(w, h) / 3)), half = pocketHalf(pocket?.shape === 'cathedral' ? 'cathedral' : 'archTop', r.x0, r.x1, r.z0, r.z1, P?.rise || 0.2);
      const loop = [...half, ...mirrorHalf(half, (r.x0 + r.x1) / 2).slice(1)];
      loop.forEach((p, i) => { const q = loop[(i + 1) % loop.length]; if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.5) lines.push({ pts: stroke(p, q, sw), d: 0 }); });
      txt.push('arch line');
    } else continue;
    ops.push({ type: 'V_GROOVE', motif: kind, width: sw, depth: rr(D), onPanel: !!panel });
  }
  const note = `CNC model ${m.id} ${m.name}: ${txt.join('; ') || 'plain'}`;
  if (pocket && pocket.shape !== 'rect') {
    const half = pocketHalf(pocket.shape, pocket.x0, pocket.x1, pocket.z0, pocket.z1, P.rise || 0.2), cx = (x0 + x1) / 2;
    const left = clean([[x0, z0], [cx, z0], ...half, [cx, z1], [x0, z1]]);
    return { mode: 'shape', dmax: pd, halves: [left, mirrorHalf(left, cx)], lines, ops, note };
  }
  const faces = gridFaces(F, G.map((g) => ({ x0: Math.max(x0, g.x0), x1: Math.min(x1, g.x1), z0: Math.max(z0, g.z0), z1: Math.min(z1, g.z1), d: g.d })).filter((g) => g.x1 - g.x0 > 0.2 && g.z1 - g.z0 > 0.2));
  return { mode: 'grid', dmax: Math.max(0, ...faces.map((f) => f.d)), faces, lines, ops, note };
}

// ------------------------------------------------------------------ handleless channel sections (thin wall)

/** Round the inner corners of an open polyline with radius r (arc points); ends stay sharp. */
function fillet(path, r) {
  if (!(r > 0.2)) return path;
  const out = [path[0]];
  for (let i = 1; i < path.length - 1; i++) {
    const [a, b, c] = [path[i - 1], path[i], path[i + 1]];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const u = [(a[0] - b[0]) / l1, (a[1] - b[1]) / l1], v = [(c[0] - b[0]) / l2, (c[1] - b[1]) / l2];
    const th = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1])));
    if (th < 0.05 || th > Math.PI - 0.05) { out.push(b); continue; }
    const rr = Math.min(r, (Math.min(l1, l2) * 0.49) * Math.tan(th / 2)), d = rr / Math.tan(th / 2);
    const p = [b[0] + u[0] * d, b[1] + u[1] * d], q = [b[0] + v[0] * d, b[1] + v[1] * d];
    const bis = [u[0] + v[0], u[1] + v[1]], bl = Math.hypot(...bis), cd = rr / Math.sin(th / 2);
    const cc = [b[0] + (bis[0] / bl) * cd, b[1] + (bis[1] / bl) * cd];
    const a0 = Math.atan2(p[1] - cc[1], p[0] - cc[0]); let a1 = Math.atan2(q[1] - cc[1], q[0] - cc[0]);
    while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI;
    while (a0 - a1 > Math.PI) a1 += 2 * Math.PI;
    const n = Math.max(3, Math.min(8, Math.ceil(rr / 1.5)));
    for (let k = 0; k <= n; k++) { const t = a0 + ((a1 - a0) * k) / n; out.push([cc[0] + rr * Math.cos(t), cc[1] + rr * Math.sin(t)]); }
  }
  out.push(path.at(-1));
  return clean(out);
}

/** Closed outline of a strip of width w along an open polyline (mitred offsets ± w/2). */
export function thinWall(path, w) {
  const h = w / 2, n = path.length, L = [], R = [];
  const nrm = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  for (let i = 0; i < n; i++) {
    const n1 = i > 0 ? nrm(path[i - 1], path[i]) : null, n2 = i < n - 1 ? nrm(path[i], path[i + 1]) : null;
    let m = n1 && n2 ? [n1[0] + n2[0], n1[1] + n2[1]] : n1 || n2;
    const ml = Math.hypot(...m) || 1; m = [m[0] / ml, m[1] / ml];
    const k = h / Math.max(0.3, m[0] * (n1 || n2)[0] + m[1] * (n1 || n2)[1]);
    L.push([path[i][0] + m[0] * k, path[i][1] + m[1] * k]); R.push([path[i][0] - m[0] * k, path[i][1] - m[1] * k]);
  }
  return clean([...L, ...R.reverse()]).map((q) => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]);
}

/**
 * Cross-section of a horizontal handleless channel as a thin-wall outline in (depth from the front plane, height)
 * — origin at the front-bottom of the channel envelope h × d. kind 'top' | 'mid', shape 'C' | 'L', inner radius r.
 * Top C: top flange, back web, lower lip 22 mm, retaining return at the front; mid C: returns at both ends;
 * top L: back web + lower flange with a front upstand; mid L: double L opening to the front.
 */
export function channelSection(kind, shape, h, d, r, wall = 1.5) {
  const a = wall / 2, y0 = Math.min(1, d / 4), ri = Math.max(0, Math.min(r, h / 2 - 0.8, d / 2 - 0.8));
  let path;
  if (shape === 'L') {
    const ret = kind === 'top' ? Math.max(6, Math.min(Math.round(d / 2), d - 2)) : Math.max(6, Math.min(Math.round(d / 2), h / 3));
    path = kind === 'top' ? [[d - a, h - a], [d - a, a], [y0, a], [y0, ret]] : [[y0, ret], [y0, a], [d - a, a], [d - a, h - a], [y0, h - a], [y0, h - ret]];
  } else if (kind === 'top') path = [[y0, h - 4], [y0, h - a], [d - a, h - a], [d - a, a], [Math.max(y0 + 2, d - 22), a]];
  else path = [[y0, h - 3], [y0, h - a], [d - a, h - a], [d - a, a], [y0, a], [y0, 3]];
  return thinWall(fillet(path, ri), wall);
}

/** Vertical channel (extruded along Z): U section in plan, opening to the front — x0..x1 across, y0 (front) .. y1 (back web). */
export function verticalSection(x0, x1, y0, y1, r = 5, wall = 1.5) {
  const a = wall / 2, ri = Math.max(0, Math.min(r, (x1 - x0) / 2 - 1, (y1 - y0) / 2 - 1));
  if (y1 - y0 < 3 * wall) return thinWall([[x0 + a, y1 - a], [x1 - a, y1 - a]], wall);   // flat strip when there is no depth
  return thinWall(fillet([[x0 + a, y0], [x0 + a, y1 - a], [x1 - a, y1 - a], [x1 - a, y0]], ri), wall);
}
