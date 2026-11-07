// Inference engine (SketchUp style): while placing, moving or drawing walls, a corner of what moves clicks onto the
// endpoints, midpoints and face centres of neighbours and walls, or lines up with their edges extended. A coloured dot
// and a label show what was found ("Endpoint", "Midpoint", "On face", "On red axis"…).
//
// Everything is in model millimetres (SketchUp axes, Z up). The viewer calls:
//   inference.snapBox(corners, axes)   → { shift: [dx,dy,dz], hit } — shift that puts one of `corners` on a neighbour
//   inference.snapPoint(p, from)       → { p, hit } — a single point (wall drawing)
//   inference.show(hit) / hide()       — the on-screen cue
// The candidate index is rebuilt lazily after model changes (invalidate()).

import * as THREE from 'three';
import { wallFrame } from '../core/room.js';

const DEG = Math.PI / 180;
export const INFER_COLORS = { endpoint: '#18b45b', midpoint: '#12b8cf', face: '#d63ad6', x: '#e5484d', y: '#2fbf71', z: '#3b82f6', edge: '#f59e0b' };
const LABELS = { endpoint: 'Endpoint', midpoint: 'Midpoint', face: 'On face', x: 'On red axis', y: 'On green axis', z: 'On blue axis', edge: 'On edge extension' };
const KEY = 'profin-inference';

export function inferenceEnabled() { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } }
export function setInferenceEnabled(on) { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* storage unavailable */ } }

/** Oriented box corners (bottom 4 then top 4) of a local bbox placed at pos with rotation rot (degrees, about Z). */
export function boxCorners(bb, pos, rot) {
  const c = Math.cos(rot * DEG), s = Math.sin(rot * DEG);
  const out = [];
  for (const z of [bb.min[2], bb.max[2]]) for (const [x, y] of [[bb.min[0], bb.min[1]], [bb.max[0], bb.min[1]], [bb.max[0], bb.max[1]], [bb.min[0], bb.max[1]]]) {
    out.push([pos[0] + x * c - y * s, pos[1] + x * s + y * c, pos[2] + z]);
  }
  return out;
}

/** The points of a box that inference matches, kind by kind: 8 corners, 8 edge midpoints, 6 face centres. */
export function boxPoints(c) {
  const out = c.map((p) => ({ p, kind: 'endpoint' }));
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    out.push({ p: mid(c[i], c[j]), kind: 'midpoint' }, { p: mid(c[i + 4], c[j + 4]), kind: 'midpoint' });
    out.push({ p: mid(mid(c[i], c[j]), mid(c[i + 4], c[j + 4])), kind: 'face' }); // side face centre
  }
  out.push({ p: mid(c[4], c[6]), kind: 'face' }, { p: mid(c[0], c[2]), kind: 'face' }); // top and bottom
  return out;
}

export class Inference {
  constructor(viewer) {
    this.v = viewer;
    this.index = null;
    this.enabled = inferenceEnabled();
    this.tol = 12; // px
    this.locked = null; // Shift held: { hit, ... }
    this.cue = new THREE.Group();
    this.cue.visible = false;
    this.cue.renderOrder = 30;
    const ring = document.createElement('canvas');
    ring.width = ring.height = 64;
    const g = ring.getContext('2d');
    g.lineWidth = 9; g.strokeStyle = '#fff'; g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath(); g.arc(32, 32, 24, 0, Math.PI * 2); g.fill(); g.stroke();
    this.dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(ring), depthTest: false, transparent: true, sizeAttenuation: false }));
    this.dot.scale.set(0.022, 0.022, 1);
    this.dot.renderOrder = 31;
    this.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]), new THREE.LineDashedMaterial({ color: '#fff', dashSize: 30, gapSize: 20, depthTest: false, transparent: true }));
    this.line.renderOrder = 30;
    this.line.frustumCulled = false;
    this.cue.add(this.dot, this.line);
    viewer.helpers.add(this.cue);
    this.label = viewer.makeLabel('dim-label infer');
  }
  invalidate() { this.index = null; }

  /** Candidate points: oriented corners, edge midpoints and face centres of visible instances, and wall ends. */
  build(exclude) {
    const V = this.v, M = V.model;
    const pts = [], lines = [];
    for (const inst of M.instances.values()) {
      if (inst.hidden || exclude.has(inst.id)) continue;
      const o = V.objects.get(inst.id);
      if (o && !V.visibleChain(o)) continue;
      const def = V.lookup(inst.defId);
      if (!def) continue;
      const bb = o?.userData.bbox;
      if (!bb) continue;
      const c = boxCorners(bb, inst.pos, inst.rot);
      for (const q of boxPoints(c)) pts.push({ ...q, id: inst.id });
      for (let i = 0; i < 4; i++) lines.push({ p: c[i], d: norm(sub(c[(i + 1) % 4], c[i])), id: inst.id }); // bottom edges, extended
    }
    for (const w of M.room.walls) {
      const f = wallFrame(w);
      const inner = (q) => [q[0] + f.n[0] * w.t, q[1] + f.n[1] * w.t];
      for (const q of [w.a, w.b, inner(w.a), inner(w.b)]) pts.push({ p: [q[0], q[1], 0], kind: 'endpoint', wall: w.id });
      pts.push({ p: [...mid2(w.a, w.b), 0], kind: 'midpoint', wall: w.id }, { p: [...mid2(inner(w.a), inner(w.b)), 0], kind: 'midpoint', wall: w.id });
      lines.push({ p: [w.a[0], w.a[1], 0], d: [f.u[0], f.u[1], 0], wall: w.id });
    }
    this.index = { pts, lines, key: [...exclude].sort().join(',') };
    return this.index;
  }
  candidates(exclude = new Set()) {
    const key = [...exclude].sort().join(',');
    if (!this.index || this.index.key !== key) this.build(exclude);
    return this.index;
  }

  screen(p) { return this.v.project(new THREE.Vector3(p[0], p[1], p[2])); }
  /** Millimetres one screen pixel spans at model point p (no foreshortening): caps how far a snap may pull. */
  mmPerPx(p) {
    const V = this.v, cam = V.camera, h = V.container.clientHeight || 1;
    if (cam.isOrthographicCamera) return (cam.top - cam.bottom) / cam.zoom / h;
    const w = V.root.localToWorld(new THREE.Vector3(p[0], p[1], p[2]));
    return (2 * cam.position.distanceTo(w) * Math.tan((cam.fov * DEG) / 2)) / h;
  }

  /** Moving points of one or more boxes (8 corners each): corners, edge midpoints and face centres, in a fixed order. */
  moving(corners) {
    const out = [];
    for (let b = 0; b + 8 <= corners.length; b += 8) out.push(...boxPoints(corners.slice(b, b + 8)));
    return out;
  }
  /**
   * Snap moving boxes. `corners` are their corners (8 per box) at the proposed position; `axes` the components that may
   * change ([0,1] for placing on the floor, [0] for a drag along X…). A corner matches neighbours' corners, an edge
   * midpoint their midpoints and a face centre their face centres (so a hood centres over a hob), by screen distance
   * after taking the candidate's coordinates on the free axes only (so it can line up with a point above or below).
   */
  snapBox(corners, axes, exclude) {
    if (!this.enabled) return null;
    const { pts, lines } = this.candidates(exclude);
    const mv = this.moving(corners);
    const sc = mv.map((m) => this.screen(m.p));
    // a snap may not pull further than the tolerance spans across the screen at this depth (oblique views
    // foreshorten depth, so a few pixels there can be half a metre)
    const cap = this.tol * 1.5 * this.mmPerPx(mid(corners[0], corners[6]));
    let best = null;
    const free = [0, 1, 2].map((k) => axes.includes(k));
    for (const q of pts) {
      for (let i = 0; i < mv.length; i++) {
        if (mv[i].kind !== q.kind) continue;
        const c = mv[i].p, s0 = sc[i];
        if (!s0) continue;
        const t = c.map((v, k) => (free[k] ? q.p[k] : v));
        const s1 = this.screen(t);
        if (!s1) continue;
        const exact = Math.hypot(t[0] - q.p[0], t[1] - q.p[1], t[2] - q.p[2]) < 1;
        const d = Math.hypot(s1[0] - s0[0], s1[1] - s0[1]) + (exact ? 0 : 4); // a real 3D match beats lining up
        if (d > this.tol || (best && d >= best.d) || Math.hypot(t[0] - c[0], t[1] - c[1], t[2] - c[2]) > cap) continue;
        best = { d, shift: t.map((v, k) => v - c[k]), hit: { kind: q.kind, at: t, from: exact ? null : q.p, id: q.id, wall: q.wall, aligned: !exact, corner: i } };
      }
    }
    // a point match beats a line match; corners in the floor plane may also slide onto a neighbour's edge, extended
    if (!best && free[0] && free[1]) {
      for (const L of lines) {
        for (let i = 0; i < mv.length; i++) {
          if (i % 22 > 3) continue; // bottom corners of each box
          const c = mv[i].p, s0 = sc[i];
          if (!s0) continue;
          const rel = sub(c, L.p), along = rel[0] * L.d[0] + rel[1] * L.d[1];
          const foot = [L.p[0] + L.d[0] * along, L.p[1] + L.d[1] * along, c[2]];
          const s1 = this.screen(foot);
          if (!s1) continue;
          const d = Math.hypot(s1[0] - s0[0], s1[1] - s0[1]);
          const pull = Math.hypot(foot[0] - c[0], foot[1] - c[1]);
          if (d > this.tol || (best && d >= best.d) || pull > cap) continue; // already on a line counts (d = 0): it keeps others away
          const kind = Math.abs(L.d[1]) < 1e-3 ? 'x' : Math.abs(L.d[0]) < 1e-3 ? 'y' : 'edge';
          best = { d, shift: sub(foot, c), hit: { kind, at: foot, from: [L.p[0], L.p[1], c[2]], id: L.id, wall: L.wall, line: true, corner: i, lineP: L.p, lineD: L.d } };
        }
      }
    }
    return best;
  }

  /** Snap a single floor point (wall drawing): wall ends and midpoints, else lining up with them along X or Y. */
  snapPoint(p, exclude = new Set()) {
    if (!this.enabled) return null;
    const { pts } = this.candidates(exclude);
    const s0 = this.screen(p);
    if (!s0) return null;
    let best = null;
    for (const q of pts) {
      if (!q.wall && q.kind !== 'endpoint') continue;
      const t = [q.p[0], q.p[1], p[2]];
      const s1 = this.screen(t);
      if (!s1) continue;
      const d = Math.hypot(s1[0] - s0[0], s1[1] - s0[1]);
      if (d <= this.tol && (!best || d < best.d)) best = { d, p: t, hit: { kind: q.kind, at: t, id: q.id, wall: q.wall } };
    }
    if (best) return best;
    for (const q of pts) {
      if (!q.wall) continue;
      for (const k of [0, 1]) { // same X or same Y as a wall end: a dashed line to it
        const t = [...p]; t[k] = q.p[k];
        const s1 = this.screen(t);
        if (!s1) continue;
        const d = Math.hypot(s1[0] - s0[0], s1[1] - s0[1]);
        if (d <= this.tol * 0.75 && (!best || d < best.d)) best = { d, p: t, hit: { kind: k === 0 ? 'y' : 'x', at: t, from: [q.p[0], q.p[1], p[2]], wall: q.wall, line: true } };
      }
    }
    return best;
  }

  /**
   * Shift held: keep the inference that was showing. A point pins the same corner to it; an edge line lets the corner
   * slide along that line only. Returns the shift for `corners`, or null when nothing is locked.
   */
  lockedShift(corners) {
    const L = this.locked;
    const mv = L && L.corner != null ? this.moving(corners)[L.corner] : null;
    if (!mv) return null;
    const c = mv.p;
    if (L.lineD) {
      const rel = sub(c, L.lineP), along = rel[0] * L.lineD[0] + rel[1] * L.lineD[1];
      const foot = [L.lineP[0] + L.lineD[0] * along, L.lineP[1] + L.lineD[1] * along, c[2]];
      return { shift: sub(foot, c), hit: { ...L, at: foot } };
    }
    return { shift: sub(L.at, c), hit: L };
  }
  lock(on) { this.locked = on && this.hit ? { ...this.hit } : null; if (this.hit) this.show(this.hit); }

  show(hit) {
    if (!hit) return this.hide();
    const col = INFER_COLORS[hit.kind] || '#fff';
    this.dot.material.color.set(col);
    this.dot.position.set(...hit.at);
    if (hit.from) {
      const a = this.line.geometry.attributes.position;
      a.setXYZ(0, ...hit.from); a.setXYZ(1, ...hit.at); a.needsUpdate = true;
      this.line.geometry.computeBoundingSphere();
      this.line.computeLineDistances();
      this.line.material.color.set(col);
      this.line.visible = true;
    } else this.line.visible = false;
    this.cue.visible = true;
    this.hit = hit;
    const s = this.screen(hit.at);
    let text = LABELS[hit.kind] || '';
    if (hit.aligned) text = `${text} (in line)`;
    if (this.locked) text += ' · locked';
    if (s) {
      this.label.textContent = text;
      this.label.style.background = col;
      this.label.style.display = 'block';
      this.label.style.transform = `translate(${s[0] + 12}px, ${s[1] + 12}px)`;
    } else this.label.style.display = 'none';
    this.v.needsRender = true;
  }
  hide() {
    if (!this.cue.visible && !this.hit) return;
    this.cue.visible = false;
    this.hit = null;
    this.label.style.display = 'none';
    this.v.needsRender = true;
  }
  /** Keep the label next to the dot while the camera moves. */
  updateLabel() {
    if (!this.hit) return;
    const s = this.screen(this.hit.at);
    if (s) this.label.style.transform = `translate(${s[0] + 12}px, ${s[1] + 12}px)`;
  }
}

function mid(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; }
function mid2(a, b) { return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], (a[2] || 0) - (b[2] || 0)]; }
function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }
