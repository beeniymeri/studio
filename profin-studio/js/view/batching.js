// Instanced drawing for identical units (roadmap item 26). Units placed from the same definition share one template;
// with BATCH_MIN or more of them on screen, each mesh of the template is drawn once as an InstancedMesh for all of
// them instead of once per unit, and each of its edge lines as one merged LineSegments.
//
// The per-unit clones stay in the scene for everything else — picking, selection, the gizmo, open/close, exploded
// view, exports and the path tracer (which collects plain meshes and skips InstancedMesh) — they only move to layer
// HIDDEN_LAYER, which the viewport camera does not draw and the viewer's raycaster still sees. A unit that is selected,
// opening/closing, exploded or being edited leaves its batch and draws itself again.

import * as THREE from 'three';

export const BATCH_MIN = 2;
export const HIDDEN_LAYER = 1;

export class Batcher {
  constructor(viewer) {
    this.v = viewer;
    this.group = new THREE.Group();
    this.group.name = 'batches';
    this.group.userData.helper = true; // never exported
    viewer.root.add(this.group);
    this.batched = new Set(); // instance ids drawn through a batch
    this.enabled = true;
    this.suspended = false;
    this.timer = 0;
    this.stats = { batches: 0, units: 0, meshes: 0 };
  }

  /** Rebuild soon (changes come in bursts: one op touches many units). */
  schedule(ms = 120) { clearTimeout(this.timer); this.timer = setTimeout(() => this.rebuild(), ms); }

  /** Draw every unit by itself again (renders that collect the scene their own way, editing, switching off). */
  clear() {
    for (const m of this.group.children) { m.dispose?.(); if (m.userData.merged) m.geometry.dispose(); }
    this.group.clear();
    for (const id of this.batched) { const o = this.v.objects.get(id); if (o) setLayer(o, 0); }
    this.batched.clear();
    this.stats = { batches: 0, units: 0, meshes: 0 };
    this.v.needsRender = true;
  }
  suspend(on) { this.suspended = on; if (on) { clearTimeout(this.timer); this.clear(); } else this.schedule(0); }
  setEnabled(on) { this.enabled = on; if (on) this.schedule(0); else this.clear(); }

  /** Which units may be drawn through a batch now. */
  eligible(id, o) {
    const V = this.v, M = V.model, inst = M.instances.get(id);
    if (!inst || inst.hidden || !o.visible) return false;
    if (M.selection.has(id)) return false;
    if (V.editCtx || V.explode?.k || V.explode?.to) return false;
    if (o.userData.openT && o.userData.openT !== 0) return false;
    if (V.anim.some((a) => a.o === o)) return false;
    return true;
  }

  rebuild() {
    clearTimeout(this.timer);
    this.clear();
    if (!this.enabled || this.suspended) return;
    const V = this.v;
    // units by template
    const byKey = new Map();
    for (const [id, o] of V.objects) {
      if (!this.eligible(id, o)) continue;
      const key = `${o.userData.defId}|${o.userData.tkey}`;
      (byKey.get(key) || byKey.set(key, []).get(key)).push([id, o]);
    }
    V.root.updateMatrixWorld(true);
    const toRoot = new THREE.Matrix4().copy(V.root.matrixWorld).invert();
    const m = new THREE.Matrix4();
    let meshes = 0, batches = 0;
    for (const list of byKey.values()) {
      if (list.length < BATCH_MIN) continue;
      // the meshes of each clone, in the same order (clones of one template have the same tree)
      const parts = list.map(([, o]) => { const out = []; o.traverse((c) => { if (c.isMesh && !c.isInstancedMesh && !c.userData.helper) out.push(c); }); return out; });
      const n = parts[0].length;
      if (!n || parts.some((p) => p.length !== n)) continue;
      for (let j = 0; j < n; j++) {
        const src = parts[0][j];
        const vis = parts.map((p) => p[j]).filter((c) => V.visibleChain(c));
        if (!vis.length) continue;
        const im = new THREE.InstancedMesh(src.geometry, src.material, vis.length);
        vis.forEach((c, k) => { m.multiplyMatrices(toRoot, c.matrixWorld); im.setMatrixAt(k, m); });
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = src.castShadow; im.receiveShadow = src.receiveShadow; im.renderOrder = src.renderOrder;
        im.computeBoundingSphere(); // around every instance, so a group off screen is skipped
        im.raycast = () => {}; // picking goes to the clones
        im.userData.helper = true;
        this.group.add(im);
        meshes++;
      }
      // edge lines: no instanced lines in three.js, so each template line becomes one merged LineSegments per group
      const lines = list.map(([, o]) => { const out = []; o.traverse((c) => { if (c.isLineSegments && !c.userData.helper) out.push(c); }); return out; });
      const nl = lines[0].length;
      if (nl && lines.every((l) => l.length === nl)) {
        for (let j = 0; j < nl; j++) {
          const src = lines[0][j], vis = lines.map((l) => l[j]).filter((c) => V.visibleChain(c));
          const P = src.geometry.attributes.position, idx = src.geometry.index;
          if (!vis.length || !P) continue;
          const verts = idx ? idx.count : P.count, out = new Float32Array(verts * 3 * vis.length), v = new THREE.Vector3();
          vis.forEach((c, k) => {
            m.multiplyMatrices(toRoot, c.matrixWorld);
            for (let i = 0; i < verts; i++) { v.fromBufferAttribute(P, idx ? idx.getX(i) : i).applyMatrix4(m); out.set([v.x, v.y, v.z], (k * verts + i) * 3); }
          });
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.BufferAttribute(out, 3));
          const ls = new THREE.LineSegments(g, src.material);
          g.computeBoundingSphere();
          ls.raycast = () => {}; ls.userData.helper = true; ls.userData.merged = true; ls.renderOrder = src.renderOrder;
          this.group.add(ls);
          meshes++;
        }
      }
      for (const [id, o] of list) { setLayer(o, HIDDEN_LAYER); this.batched.add(id); }
      batches++;
    }
    this.stats = { batches, units: this.batched.size, meshes };
    V.needsRender = true;
  }
}

/** Level of detail: light viewport geometry ↔ its full geometry (kept here, not in userData: clones copy userData as JSON). */
const FULL_OF = new WeakMap(), LITE_OF = new WeakMap();
export function registerLOD(lite, full) { FULL_OF.set(lite, full); LITE_OF.set(full, lite); }
/**
 * Full detail for renders: meshes drawn with a light geometry (registerLOD, js/modules/model-import.js) get their
 * full geometry while `full` is true, and the light one again afterwards. Returns how many were swapped.
 */
export function renderDetail(V, full) {
  let n = 0;
  V.content.traverse((o) => { if (!o.isMesh) return; const g = full ? FULL_OF.get(o.geometry) : LITE_OF.get(o.geometry); if (g) { o.geometry = g; n++; } });
  V.needsRender = true;
  return n;
}

/** Put a unit's meshes and edge lines on a layer (helpers — selection and hover boxes — stay drawn). */
function setLayer(o, layer) {
  o.traverse((c) => { if ((c.isMesh || c.isLineSegments) && !c.userData.helper) c.layers.set(layer); });
}
