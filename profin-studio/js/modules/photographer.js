// Photographer: camera work that makes renders sell.
//   • Shift lens (two-point perspective) lives in the viewer (viewer.levelCamera / setLensShift) and in PROFIN Render
//     (setCamera({ shift })); render views keep verticals vertical by default (RenderStudio.settings.straight).
//   • "Find best views": proposes 4–6 shots from the room and the units — corner wide shot showing two runs,
//     straight-on elevation of the main run, island (or side run) three-quarter view, a detail close-up (sink & tap,
//     open shelf or hob) with gentle depth of field, and an over-the-shoulder doorway view. Every shot stands inside
//     the room (clear of walls and tall furniture), checks its line of sight with ray casts, and is composed with a
//     level camera, a lens shift, the rule of thirds and the worktop line kept off the centre of the frame.
//   • Thumbnails are WebGL frames of the exact same camera; picked shots become scenes (with their lens) and can be
//     batch-rendered with PROFIN Render. Rendered images are kept for the presentation sheet (presentation.js).
//
// Units: model space (mm, X width, Y depth, Z up). A scene stores world points (viewer: x, z, −y) like cameraState().

import * as THREE from 'three';
import { register, REGISTRY } from '../core/registry.js';

const DEG = Math.PI / 180;
export const ASPECT = 16 / 9;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------- lens maths (full-frame equivalent, 36 mm long side)
/** Vertical field of view (°) of a full-frame-equivalent focal length at an image aspect (36 mm on the long side). */
export function focalToFov(mm, aspect = ASPECT) {
  const tanV = aspect >= 1 ? 18 / mm / aspect : 18 / mm;
  return (2 * Math.atan(tanV)) / DEG;
}
export function fovToFocal(fov, aspect = ASPECT) {
  const t = Math.tan((fov * DEG) / 2);
  return aspect >= 1 ? 18 / (t * aspect) : 18 / t;
}
/** Defaults for photo views: 26 mm, eye 1.35 m (detail and doorway shots use their own). */
export const PHOTO = { focal: 26, minFocal: 20, eye: 1350, maxShift: 0.5 };

/** Model point [x, y, z] → world (viewer root is rotated −90° about X). */
export const toWorld = (p) => [p[0], p[2], -p[1]];
export const toModel = (w) => [w[0], -w[2], w[1]];

// ---------------------------------------------------------------- room & units analysis (plain data, Node-testable)
/**
 * Plain data for the planner from the app: walls, openings, items with model-space bounds.
 * items: { id, kind, code, type, family, label, rot, min, max }
 */
export function sceneData(app) {
  const M = app.model, V = app.viewer;
  const items = [];
  for (const inst of M.instances.values()) {
    if (inst.hidden) continue;
    const d = M.definitions.get(inst.defId);
    const b = V.selectionBounds([inst.id]);
    if (!d || !b) continue;
    items.push({ id: inst.id, kind: d.kind, code: d.code || '', type: d.spec?.type || '', family: d.spec?.family || '', label: d.spec?.label || d.label || '', zones: d.spec?.zones, rot: inst.rot || 0, min: b.min, max: b.max });
  }
  const R = M.room;
  return {
    walls: (R.walls || []).map((w) => ({ id: w.id, a: w.a, b: w.b, t: w.t || 100, h: w.h || R.height || 2600 })),
    openings: (R.openings || []).map((o) => ({ ...o })),
    height: R.height || Math.max(2400, ...(R.walls || []).map((w) => w.h || 0)),
    items,
  };
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const len = (a) => Math.hypot(a[0], a[1]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
const rotv = (v, deg) => { const c = Math.cos(deg * DEG), s = Math.sin(deg * DEG); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c]; };
function segDist(p, a, b) {
  const ab = sub(b, a), t = clamp(dot(sub(p, a), ab) / (dot(ab, ab) || 1), 0, 1);
  return len(sub(p, [a[0] + ab[0] * t, a[1] + ab[1] * t]));
}
/** Inside the walls (even–odd over wall centre lines) and at least `margin` clear of every wall face. */
export function insideRoom(D, p, margin = 250) {
  if (!D.walls.length) return true;
  let inside = false;
  for (const w of D.walls) {
    const [x1, y1] = w.a, [x2, y2] = w.b;
    if ((y1 > p[1]) !== (y2 > p[1]) && p[0] < ((x2 - x1) * (p[1] - y1)) / (y2 - y1 || 1e-9) + x1) inside = !inside;
  }
  if (!inside) return false;
  return D.walls.every((w) => segDist(p, w.a, w.b) >= w.t / 2 + margin);
}
const STAND_OVER = new Set(['chair', 'stool']);
const IGNORE_FAMILIES = new Set(['rug', 'pendant', 'socket', 'products', 'fruit', 'vase']);
/** The camera may not stand inside furniture it could not stand over (anything higher than eye − 350 mm). */
export function standable(D, p, eye) {
  return D.items.every((it) => {
    if (IGNORE_FAMILIES.has(it.family) || it.kind === 'worktop' && it.max[2] < eye - 350) return true;
    if (it.min[2] > eye + 100 || (it.max[2] < eye - 350 && STAND_OVER.has(it.family))) return true; // a tripod may stand over a chair, never on a unit or a table
    const m = it.kind === 'cabinet' || it.kind === 'worktop' ? 450 : 150; // stand back from the counters
    return !(p[0] > it.min[0] - m && p[0] < it.max[0] + m && p[1] > it.min[1] - m && p[1] < it.max[1] + m);
  });
}
export const validCamera = (D, p, eye, margin = 250) => insideRoom(D, p, margin) && standable(D, p, eye);

/**
 * Kitchen runs: floor-standing cabinets grouped by rotation and line, split at gaps.
 * run: { rot, u (along), n (front normal), ids, min, max, a0, a1 (extent along u), front, back (along n), len,
 *        top (highest unit over the run, incl. wall units / hood), island }
 */
export function runsOf(D) {
  const cabs = D.items.filter((i) => (i.kind === 'cabinet' || (i.kind === 'panel' && /fill/i.test(i.code + i.label))) && i.min[2] < 250);
  const groups = new Map();
  for (const c of cabs) {
    const rot = ((Math.round(c.rot) % 360) + 360) % 360;
    const u = rotv([1, 0], rot), n = rotv([0, -1], rot);
    const ctr = [(c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2];
    const key = `${rot}|${Math.round(dot(ctr, n) / 400)}`;
    if (!groups.has(key)) groups.set(key, { rot, u, n, list: [] });
    groups.get(key).list.push({ c, s: dot(ctr, u) });
  }
  const runs = [];
  for (const g of groups.values()) {
    g.list.sort((a, b) => a.s - b.s);
    let cur = null;
    const flush = () => { if (cur) runs.push(cur); cur = null; };
    for (const { c } of g.list) {
      const corners = [[c.min[0], c.min[1]], [c.max[0], c.min[1]], [c.min[0], c.max[1]], [c.max[0], c.max[1]]];
      const a0 = Math.min(...corners.map((q) => dot(q, g.u))), a1 = Math.max(...corners.map((q) => dot(q, g.u)));
      if (cur && a0 - cur.a1 > 300) flush();
      if (!cur) cur = { rot: g.rot, u: g.u, n: g.n, ids: [], cabs: [], min: [...c.min], max: [...c.max], a0, a1 };
      cur.ids.push(c.id); cur.cabs.push(c);
      for (let k = 0; k < 3; k++) { cur.min[k] = Math.min(cur.min[k], c.min[k]); cur.max[k] = Math.max(cur.max[k], c.max[k]); }
      cur.a0 = Math.min(cur.a0, a0); cur.a1 = Math.max(cur.a1, a1);
    }
    flush();
  }
  for (const r of runs) {
    const corners = [[r.min[0], r.min[1]], [r.max[0], r.min[1]], [r.min[0], r.max[1]], [r.max[0], r.max[1]]];
    r.front = Math.max(...corners.map((q) => dot(q, r.n)));
    r.back = Math.min(...corners.map((q) => dot(q, r.n)));
    r.len = r.a1 - r.a0;
    r.mid = (r.a0 + r.a1) / 2;
    const backMid = at(r, r.mid, r.back);
    r.island = r.cabs.some((c) => c.type === 'island') || (D.walls.length > 0 && Math.min(...D.walls.map((w) => segDist(backMid, w.a, w.b))) > 450);
    // highest thing standing over the run (wall units, hood, tall units), up to the ceiling
    let top = r.max[2];
    for (const it of D.items) {
      if (it.family === 'pendant') continue;
      if (it.max[0] > r.min[0] - 50 && it.min[0] < r.max[0] + 50 && it.max[1] > r.min[1] - 50 && it.min[1] < r.max[1] + 50) top = Math.max(top, it.max[2]);
    }
    r.top = Math.min(top, D.height);
    r.worktop = Math.max(...D.items.filter((it) => it.kind === 'worktop' && it.max[0] > r.min[0] && it.min[0] < r.max[0] && it.max[1] > r.min[1] && it.min[1] < r.max[1]).map((it) => it.max[2]), r.max[2] < 1200 ? r.max[2] : 900);
  }
  return runs.sort((a, b) => b.len - a.len);
}
/** Plan point of a run at `s` along u and `d` along n. */
function at(r, s, d) { return [r.u[0] * s + r.n[0] * d, r.u[1] * s + r.n[1] * d]; }
function lineX(p1, d1, p2, d2) {
  const den = d1[0] * d2[1] - d1[1] * d2[0];
  if (Math.abs(den) < 1e-6) return null;
  const t = ((p2[0] - p1[0]) * d2[1] - (p2[1] - p1[1]) * d2[0]) / den;
  return [p1[0] + d1[0] * t, p1[1] + d1[1] * t];
}

// ---------------------------------------------------------------- framing
/**
 * Compose a shot from camera plan position P at eye height `eye`, looking roughly along `dir`, so that the subject
 * points `pts` ([x, y, z]) fit. The camera stays level; vertical framing is a lens shift. The focal length starts at
 * `focal` and only gets wider (≥ minFocal) when the subject does not fit. `anchor` = { p: [x, y, z], hx } puts that
 * point on a vertical third (hx = ±1/3). `worktop` (mm) is kept off the centre line (lower third when there's room).
 * Returns { fov, focal, shift, dir, dist, fits } or null (subject behind the camera).
 */
export function frameShot(P, eye, dir, pts, { aspect = ASPECT, focal = PHOTO.focal, minFocal = PHOTO.minFocal, anchor = null, worktop = null, maxShift = PHOTO.maxShift, margin = 1.05, fixYaw = false } = {}) {
  let f = focal, best = null, compromise = false;
  for (let iter = 0; iter < 12; iter++) {
    const tanH = 18 / f; // horizontal half-angle tangent (36 mm long side)
    const tanV = tanH / aspect;
    // yaw: centre the subject's angular span, or put the anchor on its third
    const ang = pts.map((p) => Math.atan2(p[1] - P[1], p[0] - P[0]));
    const a0 = Math.atan2(dir[1], dir[0]);
    const rel = ang.map((a) => Math.atan2(Math.sin(a - a0), Math.cos(a - a0)));
    if (rel.some((r) => Math.abs(r) > 80 * DEG)) return null;
    let yaw = fixYaw ? a0 : a0 + (Math.min(...rel) + Math.max(...rel)) / 2;
    if (anchor && !fixYaw) {
      const aa = Math.atan2(anchor.p[1] - P[1], anchor.p[0] - P[0]);
      // plan angles grow counter-clockwise = to the left on screen: screen x = −tan(aa − yaw) / tanH = hx (> 0: right)
      yaw = aa + Math.atan(anchor.hx * tanH);
    }
    const d = [Math.cos(yaw), Math.sin(yaw)], r = [d[1], -d[0]]; // right-hand vector (plan, Y depth → looking along d)
    const us = [], vs = [], zs = [];
    for (const p of pts) {
      const q = sub(p, P), zc = dot(q, d);
      if (zc < 100) return null;
      us.push(dot(q, r) / zc); vs.push((p[2] - eye) / zc); zs.push(zc);
    }
    const needH = Math.max(...us.map(Math.abs)) * margin;
    const vmin = Math.min(...vs), vmax = Math.max(...vs);
    const needV = ((vmax - vmin) / 2) * margin;
    let s = ((vmin + vmax) / 2) / (2 * tanV);
    const fitsV = needV <= tanV && Math.abs(s) <= maxShift;
    const fitsH = needH <= tanH;
    zs.sort((a, b) => a - b);
    const dist = zs[zs.length >> 1];
    if (worktop != null) {
      // keep the worktop line off the centre: aim for the lower third, within the slack the subject leaves
      const vw = (worktop - eye) / dist;
      const slack = Math.max(0, tanV - needV);
      const sLo = ((vmin + vmax) / 2 - slack) / (2 * tanV), sHi = ((vmin + vmax) / 2 + slack) / (2 * tanV);
      const ndc = (sh) => vw / tanV - 2 * sh;
      if (Math.abs(ndc(s)) < 0.22) s = clamp((vw / tanV + 1 / 3) / 2, sLo, sHi); // ndc = −1/3 → the lower third
    }
    s = clamp(s, -maxShift, maxShift);
    best = { fov: (2 * Math.atan(tanV)) / DEG, focal: f, shift: s, dir: d, dist, fits: fitsH && fitsV, anchored: !!anchor };
    if (best.fits) break;
    if (f <= minFocal) { if (focal - minFocal > 2 && !compromise) { compromise = true; f = minFocal + 2; continue; } break; } // cannot fit: crop a little at a less extreme lens
    if (compromise) break;
    f = Math.max(minFocal, f - 2);
  }
  if (!best.fits && anchor) return frameShot(P, eye, dir, pts, { aspect, focal, minFocal, anchor: null, worktop, maxShift, margin, fixYaw });
  return best;
}

/** Scene record (world points, like viewer.cameraState()) for a framed shot. */
export function shotScene(name, P, eye, F, extra = {}) {
  const tanV = Math.tan((F.fov * DEG) / 2);
  const zt = eye + 2 * F.shift * tanV * F.dist; // target height that gives this shift on a level camera
  const T = [P[0] + F.dir[0] * F.dist, P[1] + F.dir[1] * F.dist, zt];
  return { name, p: toWorld([P[0], P[1], eye]), t: toWorld(T), ortho: false, fov: Math.round(F.fov * 100) / 100, straight: true, dof: 0, focus: 0, focal: Math.round(F.focal), photo: true, ...extra };
}

// ---------------------------------------------------------------- line of sight (instance boxes + walls; fast, pure)
const LOS_IGNORE = new Set(['rug', 'socket', 'products', 'fruit', 'vase']);
/** Ray (origin o, direction d, both [x, y, z]) against an axis-aligned box: entry distance or Infinity. */
function boxHit(o, d, mn, mx) {
  let t0 = 0, t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-12) { if (o[k] < mn[k] || o[k] > mx[k]) return Infinity; continue; }
    let a = (mn[k] - o[k]) / d[k], b = (mx[k] - o[k]) / d[k];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return Infinity;
  }
  return t0;
}
/** Plan distance along a ray to the first wall it crosses (walls as full-height segments). */
function wallHit(D, o, d, zEnd) {
  let best = Infinity;
  const hl = Math.hypot(d[0], d[1]);
  if (hl < 1e-9) return best;
  for (const w of D.walls) {
    const e = sub(w.b, w.a), den = d[0] * e[1] - d[1] * e[0];
    if (Math.abs(den) < 1e-9) continue;
    const q = sub(w.a, o), t = (q[0] * e[1] - q[1] * e[0]) / den, u = (q[0] * d[1] - q[1] * d[0]) / den;
    if (t > 1 && u >= 0 && u <= 1 && o[2] + d[2] * t < (w.h || D.height)) best = Math.min(best, t);
  }
  return best;
}
/** First thing a ray meets within `far`: { t, item } (item null = a wall) or null. */
function firstHit(D, o, d, far, skip = null) {
  let t = wallHit(D, o, d), item = null;
  for (const it of D.items) {
    if (LOS_IGNORE.has(it.family) || skip?.has(it.id)) continue;
    const h = boxHit(o, d, it.min, it.max);
    if (h < t) { t = h; item = it; }
  }
  return t < far ? { t, item } : null;
}
/** Camera frame of a scene record in model space: { o, f (forward), r (right), up, tanV, tanH, shift }. */
export function shotFrame(scene, aspect = ASPECT) {
  const o = toModel(scene.p), T = toModel(scene.t);
  const f = norm([T[0] - o[0], T[1] - o[1]]), tanV = Math.tan(((scene.fov || 40) * DEG) / 2);
  const hl = Math.hypot(T[0] - o[0], T[1] - o[1]);
  const shift = clamp(((T[2] - o[2]) / (hl || 1)) / (2 * tanV), -PHOTO.maxShift, PHOTO.maxShift);
  return { o, f: [f[0], f[1], 0], r: [f[1], -f[0], 0], up: [0, 0, 1], tanV, tanH: tanV * aspect, shift, dist: hl };
}
/**
 * Line of sight of a shot without the GPU: visible fraction of its subject points (instance boxes and walls block,
 * boxes that contain the point do not), and foreground clutter = share of a 9 × 5 ray grid over the frame that hits
 * furniture other than the subject in front of it (closer than 0.8 × the subject distance).
 */
export function lineOfSight(D, shot, aspect = ASPECT) {
  const F = shotFrame(shot.scene, aspect), o = F.o, ids = new Set(shot.ids);
  let ok = 0, all = 0;
  for (const p of shot.subject) {
    const w = p[2] <= 150 ? 0.3 : 1; // the plinth line may hide behind chairs; worktop and upper units matter
    all += w;
    const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]], L = Math.hypot(...d), u = d.map((x) => x / L);
    const inside = new Set(D.items.filter((it) => p.every((v, k) => v >= it.min[k] - 30 && v <= it.max[k] + 30)).map((it) => it.id));
    const h = firstHit(D, o, u, L - 150, new Set([...ids, ...inside]));
    if (!h) ok += w;
  }
  let bad = 0, n = 0;
  for (let i = 0; i < 9; i++) for (let j = 0; j < 5; j++) {
    const x = -0.9 + (i * 1.8) / 8, y = -0.9 + (j * 1.8) / 4 + 2 * F.shift;
    const d = [0, 1, 2].map((k) => F.f[k] + x * F.tanH * F.r[k] + y * F.tanV * F.up[k]), L = Math.hypot(...d);
    const h = firstHit(D, o, d.map((v) => v / L), F.dist * 0.8, ids);
    n++;
    if (h?.item && !(h.item.kind === 'worktop')) bad++;
  }
  return { vis: all ? ok / all : 1, clutter: bad / n };
}

/** Screen side (−1 left, +1 right) of plan point p for a camera at P looking along d. */
export function screenSide(P, d, p) { const q = sub(p, P); return Math.sign(dot(q, [d[1], -d[0]])) || 1; }

// ---------------------------------------------------------------- the shot list
/** Highest unit standing over the run around `s` (wall units, hood, tall units; pendants excluded). */
function topAt(D, r, s, w = 200) {
  let top = r.worktop;
  for (const it of D.items) {
    if (it.family === 'pendant' || it.family === 'products') continue;
    const cs = [[it.min[0], it.min[1]], [it.max[0], it.max[1]], [it.min[0], it.max[1]], [it.max[0], it.min[1]]];
    const a = cs.map((q) => dot(q, r.u)), d = cs.map((q) => dot(q, r.n));
    if (Math.max(...a) < s - w || Math.min(...a) > s + w || Math.max(...d) < r.back - 50 || Math.min(...d) > r.front + 50) continue;
    top = Math.max(top, it.max[2]);
  }
  return Math.min(top, D.height);
}
/** Subject points along a run at fractions k: the plinth line on the front plane and the top of what stands there. */
const sampleRun = (D, r, k = [0.08, 0.5, 0.92], z0 = 100) => k.flatMap((t) => {
  const s = r.a0 + t * r.len, top = topAt(D, r, s);
  const pts = [[...at(r, s, r.front), z0], [...at(r, s, r.front - 30), r.worktop - 40]];
  if (top > r.worktop + 50) pts.push([...at(r, s, (r.front + r.back) / 2), top]);
  return pts;
});
const NAMES = {
  corner: 'Corner wide shot', elevation: 'Main run elevation', island: 'Island three-quarter', three: 'Three-quarter view',
  detail: 'Detail', doorway: 'Doorway view', reverse: 'Wide shot from the window side',
};

/**
 * Candidate shots for the room: [{ key, name, scene, subject: [[x, y, z]…], ids, score }]. Each shot type tries its
 * camera positions in order of preference; `see(shot) → 0..1` (visible fraction of the subject, ray casts in the
 * app) rejects blocked views. 4–6 shots come back, best first.
 */
export function proposeShots(D, { aspect = ASPECT, see = (shot) => lineOfSight(D, shot, aspect), max = 6 } = {}) {
  const runs = runsOf(D), out = [];
  if (!runs.length) return out;
  const E = PHOTO.eye;
  const tryShot = (key, name, cands) => {
    let best = null;
    for (const [ci, c] of cands.entries()) {
      if (!c || !validCamera(D, c.P, c.eye)) continue;
      const F = frameShot(c.P, c.eye, c.dir, c.pts, { aspect, ...c.frame });
      if (!F || (!F.fits && c.needFit)) continue;
      const shot = { key, name, scene: shotScene(name, c.P, c.eye, F, c.extra), subject: c.pts, ids: c.ids || [], fits: F.fits, focal: F.focal };
      shot.scene.shot = key;
      if (c.focusOn) {
        const w = toWorld(c.focusOn), p = shot.scene.p;
        shot.scene.focus = Math.round(Math.hypot(w[0] - p[0], w[1] - p[1], w[2] - p[2]));
      }
      // see(shot) → { vis, clutter }: visible fraction of the subject, foreground clutter in the frame
      const r = see ? see(shot) : { vis: 1, clutter: 0 };
      const vis = typeof r === 'number' ? r : r.vis, clutter = typeof r === 'number' ? 0 : r.clutter || 0;
      if (vis < (c.minVis ?? 0.6) || clutter > (c.maxClutter ?? 1)) continue;
      shot.vis = vis; shot.clutter = clutter;
      // a little foreground (a table edge, a chair back) gives depth; more is clutter. Earlier candidates are preferred.
      shot.score = vis * (F.fits ? 1 : 0.8) - 0.8 * Math.max(0, clutter - (c.clutterOK ?? 0.2)) - Math.max(0, (c.frame?.focal || 26) - F.focal) * 0.005 - ci * 0.0015;
      if (!best || shot.score > best.score) best = shot;
      if (vis > 0.95 && clutter < 0.04 && F.fits) break; // good enough: the preferred position
    }
    if (best) out.push(best);
    return best;
  };
  const main = runs[0];
  const wallRuns = runs.filter((r) => !r.island);
  const bounds = D.walls.length ? {
    min: [Math.min(...D.walls.flatMap((w) => [w.a[0], w.b[0]])), Math.min(...D.walls.flatMap((w) => [w.a[1], w.b[1]]))],
    max: [Math.max(...D.walls.flatMap((w) => [w.a[0], w.b[0]])), Math.max(...D.walls.flatMap((w) => [w.a[1], w.b[1]]))],
  } : { min: [main.min[0] - 3000, main.min[1] - 3000], max: [main.max[0] + 3000, main.max[1] + 3000] };
  const roomC = [(bounds.min[0] + bounds.max[0]) / 2, (bounds.min[1] + bounds.max[1]) / 2];

  // 1. corner wide shot: two wall runs meeting at a corner, seen from the far side of the room
  const pair = (() => {
    for (let i = 0; i < wallRuns.length; i++) for (let j = i + 1; j < wallRuns.length; j++) if (Math.abs(dot(wallRuns[i].u, wallRuns[j].u)) < 0.3) return [wallRuns[i], wallRuns[j]];
    return null;
  })();
  if (pair) {
    const [A, B] = pair;
    const corner = lineX(at(A, 0, A.back), A.u, at(B, 0, B.back), B.u);
    if (corner) {
      // the run ends near the corner: subject = the corner + 75 % of each run from the corner
      const part = (r) => {
        const sC = dot(corner, r.u), far = Math.abs(sC - r.a0) > Math.abs(sC - r.a1) ? r.a0 : r.a1;
        return [0.3, 0.6].flatMap((k) => sampleRun(D, r, [(sC + (far - sC) * k - r.a0) / r.len]));
      };
      const pts = [[...corner, 100], [...corner, Math.max(topAt(D, A, dot(corner, A.u)), topAt(D, B, dot(corner, B.u)))], ...part(A), ...part(B)];
      const away = norm(sub(roomC, corner));
      const diag = len(sub(bounds.max, bounds.min));
      const cands = [];
      for (const k of [0.92, 0.85, 0.78, 0.7, 0.62]) for (const side of [0, 12, -12, 24, -24]) {
        const v = rotv(away, side), P = [corner[0] + v[0] * diag * k, corner[1] + v[1] * diag * k];
        // the longer run gets the larger part of the frame: the corner sits off-centre, towards the shorter run
        const longer = A.len >= B.len ? A : B, dir = norm(sub(corner, P));
        const hx = -screenSide(P, dir, at(longer, longer.mid, longer.front)) / 6;
        cands.push({ P, eye: E, dir, pts, ids: [...A.ids, ...B.ids], clutterOK: 0.35, frame: { focal: 24, minFocal: 20, worktop: Math.max(A.worktop, B.worktop), anchor: { p: [...corner, 0], hx } } });
      }
      tryShot('corner', NAMES.corner, cands);
    }
  }

  // 2. straight-on elevation of the main run (one-point perspective, centred, worktop below the centre)
  {
    const r = main, cands = [];
    const pts = sampleRun(D, r, [0.06, 0.3, 0.5, 0.7, 0.94]);
    for (const dist of [4200, 3600, 3200, 2900, 2600, 2300, 2000, 1800]) for (const off of [0, 300, -300, 600, -600]) {
      const P = at(r, r.mid + off, r.front + dist);
      cands.push({ P, eye: 1300, dir: [-r.n[0], -r.n[1]], pts, ids: r.ids, frame: { focal: 26, minFocal: 20, worktop: r.worktop, fixYaw: true } });
    }
    // straight on: the camera looks along −n (no yaw); the framer centres the span, which for an on-axis camera is −n
    tryShot('elevation', NAMES.elevation, cands);
  }

  // 3. island three-quarter (or the second run when there is no island)
  {
    // the island, else the other runs (side run first, the main run last); a run whose every angle is cluttered
    // (a dining table in the way) gives way to the next one
    const isl = runs.find((r) => r.island);
    const order = isl ? [isl] : [...runs.slice(1), main];
    for (const r of order) {
      const pts = sampleRun(D, r, [0, 0.5, 1]).concat(isl ? sampleRun(D, { ...r, front: r.back }, [0, 1]) : []);
      const cands = [];
      for (const dist of [3200, 2800, 2400, 2100, 1800, 1550, 1300]) for (const ang of [40, -40, 30, -30, 50, -50, 60, -60, 70, -70]) {
        const v = rotv(r.n, ang), c = at(r, r.mid, (r.front + r.back) / 2);
        const P = [c[0] + v[0] * dist, c[1] + v[1] * dist];
        cands.push({ P, eye: E, dir: norm(sub(c, P)), pts, ids: r.ids, maxClutter: 0.3, frame: { focal: 26, minFocal: 22, worktop: r.worktop } });
      }
      if (tryShot(isl ? 'island' : 'three', isl ? NAMES.island : NAMES.three, cands)) break;
    }
  }

  // 4. detail close-up: sink & tap, else an open shelf, else the hob — gentle depth of field on the detail
  {
    const tap = D.items.find((i) => i.family === 'tap'), sink = D.items.find((i) => i.family === 'sink' || /^SINK/.test(i.code));
    const open = D.items.find((i) => i.kind === 'cabinet' && Array.isArray(i.zones) && i.zones.length === 0);
    const hob = D.items.find((i) => i.family === 'hob');
    const subj = tap || sink ? { a: tap || sink, b: sink || tap, label: 'sink & tap' } : open ? { a: open, b: open, label: 'open shelf' } : hob ? { a: hob, b: hob, label: 'hob' } : null;
    if (subj) {
      const mid = (it) => [(it.min[0] + it.max[0]) / 2, (it.min[1] + it.max[1]) / 2];
      const host = runs.find((r) => { const m = mid(subj.a); return m[0] >= r.min[0] - 50 && m[0] <= r.max[0] + 50 && m[1] >= r.min[1] - 50 && m[1] <= r.max[1] + 50; }) || main;
      const focusP = subj.label === 'sink & tap' && tap ? [...mid(tap), (tap.min[2] + tap.max[2]) / 2 + 40] : [...mid(subj.a), (subj.a.min[2] + subj.a.max[2]) / 2];
      const wt = host.worktop;
      const b = subj.b;
      const pts = [[b.min[0], b.min[1], wt], [b.max[0], b.max[1], wt], [b.min[0], b.max[1], wt], [b.max[0], b.min[1], wt], [...mid(subj.a), subj.a.max[2] + 60]];
      const cands = [];
      for (const ang of [35, -35, 25, -25, 45, -45]) for (const dist of [1150, 1300, 1000, 1500]) {
        const v = rotv(host.n, ang), P = [focusP[0] + v[0] * dist, focusP[1] + v[1] * dist], dir = norm(sub(focusP, P));
        // rule of thirds: the detail on the third away from the rest of the subject (the sink fills the middle)
        const hx = -screenSide(P, dir, mid(subj.b)) / 3;
        cands.push({ P, eye: wt + 380, dir, pts, ids: [subj.a.id, subj.b.id], focusOn: focusP, minVis: 0.6,
          frame: { focal: 45, minFocal: 32, worktop: wt, anchor: { p: focusP, hx }, margin: 1.15 }, extra: { dof: 9 } });
      }
      tryShot('detail', `${NAMES.detail}: ${subj.label}`, cands);
    }
  }

  // 5. over-the-shoulder doorway view: standing just inside the door, looking into the kitchen
  {
    const door = D.openings.find((o) => o.type === 'door' || o.type === 'passage' || /door|passage/i.test(o.type));
    const w = door && D.walls.find((x) => x.id === door.wall);
    if (w) {
      const u = norm(sub(w.b, w.a)), c = [w.a[0] + u[0] * (door.at + door.w / 2), w.a[1] + u[1] * (door.at + door.w / 2)];
      let nIn = [-u[1], u[0]];
      if (!insideRoom(D, [c[0] + nIn[0] * 600, c[1] + nIn[1] * 600], 0)) nIn = [u[1], -u[0]];
      const look = runs.slice(0, 2).map((r) => at(r, r.mid, r.front));
      const tgt = look.reduce((a, p) => [a[0] + p[0] / look.length, a[1] + p[1] / look.length], [0, 0]);
      const pts = runs.slice(0, 2).flatMap((r) => sampleRun(D, r, [0.2, 0.5, 0.8]));
      const cands = [];
      for (const inset of [w.t / 2 + 280, w.t / 2 + 450, w.t / 2 + 650]) for (const sh of [0.22, -0.22, 0]) {
        const P = [c[0] + nIn[0] * inset + u[0] * door.w * sh, c[1] + nIn[1] * inset + u[1] * door.w * sh];
        cands.push({ P, eye: 1550, dir: norm(sub(tgt, P)), pts, ids: runs.slice(0, 2).flatMap((r) => r.ids), frame: { focal: 24, minFocal: 20, worktop: main.worktop }, minVis: 0.5, clutterOK: 0.35 });
      }
      tryShot('doorway', NAMES.doorway, cands);
    }
  }

  // 6. extra wide shot from the far end when fewer than 4 shots came out (straight runs, no door …)
  if (out.length < 4) {
    const r = main, c = at(r, r.mid, r.front), cands = [];
    for (const k of [0.8, 0.7, 0.6]) for (const ang of [25, -25, 15, -15]) {
      const v = rotv(r.n, ang), dist = (len(sub(bounds.max, bounds.min)) * k) / 1.6;
      const P = [c[0] + v[0] * dist, c[1] + v[1] * dist];
      cands.push({ P, eye: E, dir: norm(sub(c, P)), pts: sampleRun(D, r), ids: r.ids, frame: { focal: 24, minFocal: 20, worktop: r.worktop, anchor: { p: [...c, r.worktop], hx: ang > 0 ? 1 / 6 : -1 / 6 } } });
    }
    tryShot('reverse', NAMES.reverse, cands);
  }
  return out.slice(0, max);
}

// ---------------------------------------------------------------- app side: line of sight, thumbnails, scenes
/** The level, shifted camera of a scene (as PROFIN Render and the thumbnails use it). */
export function sceneCamera(app, s, aspect = ASPECT) {
  const V = app.viewer, cam = new THREE.PerspectiveCamera(s.fov || V.persp.fov, aspect, 20, 200000);
  cam.position.fromArray(s.p);
  const tgt = new THREE.Vector3().fromArray(s.t);
  cam.lookAt(tgt);
  if (s.straight !== false) V.levelCamera(cam, tgt);
  else if (s.shift) V.setLensShift(cam, s.shift[0] || 0, s.shift[1] || 0);
  cam.updateMatrixWorld(true);
  return cam;
}
/**
 * WebGL frame of a scene (its own lens and shift; straighten on unless the scene says otherwise) as a PNG/JPEG data
 * URL at w × h — the same projection PROFIN Render uses for that scene.
 */
export function glShot(app, s, w = 384, h = 216, type = 'image/jpeg') {
  const V = app.viewer, R = V.renderer;
  const cam = sceneCamera(app, s, w / h);
  const keep = { cam: V.camera, size: R.getSize(new THREE.Vector2()), ratio: R.getPixelRatio(), helpers: V.helpers.visible, gizmo: V.gizmo.visible, labels: V.labelEl?.style.display };
  try {
    V.camera = cam;
    V.updateCutaway(false);
    V.helpers.visible = false; V.gizmo.visible = false;
    R.setPixelRatio(1);
    R.setSize(w, h, false);
    R.render(V.scene, cam);
    return R.domElement.toDataURL(type, 0.9);
  } finally {
    V.camera = keep.cam;
    R.setPixelRatio(keep.ratio);
    R.setSize(keep.size.x, keep.size.y, false);
    V.helpers.visible = keep.helpers; V.gizmo.visible = keep.gizmo;
    V.updateCutaway(!!V.renderHook);
    if (!V.renderHook) R.render(V.scene, V.camera);
  }
}

/** Session store of rendered images by scene name (presentation sheet, comparison). Not saved with the project. */
export const RENDERS = (REGISTRY.photoRenders ||= new Map());

/** Find best views: [{ …shot, thumb }] for the current room. */
export function findBestViews(app, { thumbs = true, aspect = ASPECT } = {}) {
  const D = sceneData(app);
  const shots = proposeShots(D, { aspect });
  if (thumbs) for (const s of shots) s.thumb = glShot(app, s.scene, 384, Math.round(384 / aspect));
  return shots;
}

/** Add picked shots as scenes (one undo step). Same-name scenes are replaced. Returns the scene objects. */
export function addShotScenes(app, shots) {
  const M = app.model;
  const scenes = shots.map((s) => JSON.parse(JSON.stringify(s.scene)));
  M.op('Add photo views', () => {
    for (const sc of scenes) {
      const i = M.scenes.findIndex((x) => x.name === sc.name);
      if (i >= 0) M.scenes.splice(i, 1, sc); else M.scenes.push(sc);
    }
  });
  return scenes;
}

/** Start PROFIN Render (if needed) with a fixed output so framing matches the shots, wait for it to be running. */
export async function ensureStudio(app, { output = null } = {}) {
  const S = app.studio;
  if (!S.active) {
    // a fixed output keeps the shots' 16:9 framing (the viewport may have any shape)
    if (output) S.settings.output = output; else if (S.settings.output === 'viewport') S.settings.output = 'hd';
    if (app.startRender) await app.startRender(); else await S.start();
  } else if (output && S.settings.output !== output) await S.set({ output });
  return S.active;
}

/**
 * Batch-render scenes with the render studio; resolves with [{ name, url }] (also kept in RENDERS).
 * `download`: also save each PNG like "Render all scenes" does.
 */
export function renderScenes(app, scenes, { download = false } = {}) {
  const S = app.studio;
  return new Promise((resolve, reject) => {
    if (!S.active) return reject(new Error('Start the render first.'));
    const images = [];
    const fn = (t) => { if (t === 'batchDone' || t === 'stop') { S.listeners.delete(fn); resolve(images); } };
    S.on(fn);
    S.renderBatch(scenes, (name, url) => {
      images.push({ name, url });
      RENDERS.set(name, url);
      if (download) app.downloadURL?.(`profin-${String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`, url);
    });
  });
}

// ---------------------------------------------------------------- UI
function bestViewsDialog(app) {
  let shots = [];
  try { shots = findBestViews(app); } catch (e) { console.error(e); }
  if (!shots.length) return app.toast('No kitchen runs found — the photographer needs units in a room.');
  const picked = new Set(shots.map((_, i) => i));
  const body = app.modal('Best views', `<p class="hint">Proposed camera positions: level camera with straight verticals, a sensible lens, composed on thirds. Pick the ones to keep — they become scenes you can batch-render.</p>
    <div class="photo-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px">${shots.map((s, i) => `<label class="photo-card" style="display:block;border:1px solid var(--line,#ccd);border-radius:6px;padding:6px;cursor:pointer">
      <img src="${s.thumb}" style="width:100%;display:block;border-radius:4px"/><div style="display:flex;gap:6px;align-items:center;margin-top:4px"><input type="checkbox" data-shot="${i}" checked/><b>${esc(s.name)}</b></div>
      <div class="t2" style="font-size:11px;opacity:.75">${s.focal} mm · ${Math.round(toModel(s.scene.p)[2])} mm eye${s.scene.dof ? ' · depth of field' : ''}</div></label>`).join('')}</div>`, {
    actions: '<button class="btn" data-photo="scenes">Add as scenes</button><button class="btn primary" data-photo="render">Add & render</button>',
  });
  body.onchange = (e) => { const i = e.target.dataset?.shot; if (i !== undefined) { if (e.target.checked) picked.add(+i); else picked.delete(+i); } };
  const act = async (kind) => {
    const list = shots.filter((_, i) => picked.has(i));
    if (!list.length) return app.toast('Pick at least one view.');
    const scenes = addShotScenes(app, list);
    app.closeModal();
    app.ui?.showTab?.('scenes');
    if (kind !== 'render') return app.toast(`${scenes.length} views saved as scenes.`);
    if (!(await ensureStudio(app))) return;
    app.toast(`Rendering ${scenes.length} views one after another…`);
    const imgs = await renderScenes(app, scenes, { download: true });
    app.toast(`${imgs.length} views rendered.`);
  };
  document.querySelectorAll('[data-photo]').forEach((b) => { b.onclick = () => act(b.dataset.photo); });
}

register.command('best-views', bestViewsDialog, { menu: 'tools', label: 'Find best views…', group: 'Presentation', desc: 'The photographer proposes 4–6 shots (corner, elevation, three-quarter, detail, doorway)' });
register.command('straighten-verticals', (app) => {
  const S = app.studio;
  S.set({ straight: !(S.settings.straight !== false) });
  app.toast(S.settings.straight ? 'Straight verticals on (two-point perspective).' : 'Straight verticals off (the camera tilts).');
}, { menu: 'tools', label: 'Straighten verticals (render)', group: 'Presentation', desc: 'Keep vertical lines vertical in renders: level camera + lens shift' });

/** Render panel section: lens, straighten verticals, best views (rendered by panels.js through REGISTRY.renderPanel). */
(REGISTRY.renderPanel ||= []).push((ui, S, h) => {
  const st = S.settings, focal = Math.round(fovToFocal(S.cam?.fov || 40, S.cam?.aspect || ASPECT));
  return ui.sec('r-photo', 'Camera', `<div class="fields">${h.chk('data-rchk="straight"', 'Straighten verticals (two-point perspective)', st.straight !== false)}
    <label class="f span"><span>Lens: <b id="ph-focal">${focal} mm</b></span><input type="range" data-photo-lens min="16" max="85" step="1" value="${focal}"/></label></div>
    <div class="btn-row"><button class="btn" data-photo-act="best">📷 Find best views</button><button class="btn" data-photo-act="options">🎨 Show me options</button><button class="btn" data-photo-act="sheet">🗂 Presentation sheet</button></div>`);
});
(REGISTRY.onStart ||= []).push((app) => {
  if (typeof document === 'undefined') return;
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t.matches?.('[data-photo-lens]')) return;
    const S = app.studio, mm = Number(t.value);
    const lab = document.getElementById('ph-focal'); if (lab) lab.textContent = `${mm} mm`;
    if (S.active && S.cam) S.set({ fov: focalToFov(mm, S.cam.aspect || ASPECT) });
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-photo-act]');
    if (!b) return;
    const f = { best: 'best-views', options: 'finish-options', sheet: 'presentation-sheet' }[b.dataset.photoAct];
    REGISTRY.commands[f]?.(app); // directly: these work while rendering
  });
});

register.sq({
  'Find best views…': 'Gjej pamjet më të mira…', 'Best views': 'Pamjet më të mira', 'Camera': 'Kamera', 'Presentation': 'Prezantimi',
  'Straighten verticals (two-point perspective)': 'Drejto vertikalet (perspektivë me dy pika)', 'Straighten verticals (render)': 'Drejto vertikalet (render)',
  'Keep vertical lines vertical in renders: level camera + lens shift': 'Vijat vertikale mbeten vertikale në render: kamerë horizontale + zhvendosje e objektivit',
  '📷 Find best views': '📷 Gjej pamjet më të mira', '🎨 Show me options': '🎨 Më trego opsione', '🗂 Presentation sheet': '🗂 Fleta e prezantimit',
  'Add as scenes': 'Shto si skena', 'Add & render': 'Shto & bëj render', 'Corner wide shot': 'Pamje e gjerë nga këndi', 'Main run elevation': 'Pamje ballore e rreshtit kryesor',
  'Island three-quarter': 'Ishulli në tre të katërtat', 'Three-quarter view': 'Pamje tre të katërtat', 'Doorway view': 'Pamje nga dera', 'Wide shot from the window side': 'Pamje e gjerë nga ana e dritares',
  'Detail: sink & tap': 'Detaj: lavapjata & çezma', 'Detail: open shelf': 'Detaj: rafti i hapur', 'Detail: hob': 'Detaj: sipërfaqja e gatimit',
  'Pick at least one view.': 'Zgjidh të paktën një pamje.', 'No kitchen runs found — the photographer needs units in a room.': 'Nuk u gjetën rreshta kuzhine — fotografi ka nevojë për elemente në një dhomë.',
  'The photographer proposes 4–6 shots (corner, elevation, three-quarter, detail, doorway)': 'Fotografi propozon 4–6 pamje (kënd, ballore, tre të katërtat, detaj, derë)',
  'Proposed camera positions: level camera with straight verticals, a sensible lens, composed on thirds. Pick the ones to keep — they become scenes you can batch-render.': 'Pozicione të propozuara të kamerës: kamerë horizontale me vertikale të drejta, objektiv i përshtatshëm, kompozim në të tretat. Zgjidh ato që do të mbash — bëhen skena që mund t\'i bësh render njëherësh.',
  'depth of field': 'thellësi fushe', 'mm eye': 'mm sy',
});
