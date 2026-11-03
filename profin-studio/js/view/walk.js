// First-person walk: eye at 1.6 m, W A S D / arrows move, drag to look, Q / E up and down, wheel steps forward,
// Shift runs, Esc leaves. The orbit controls pause while walking; leaving keeps the camera where it is.

import * as THREE from 'three';

const EYE = 1600, SPEED = 1400, RUN = 2.4, LOOK = 0.0035;
const MOVE = { w: [0, 1], arrowup: [0, 1], s: [0, -1], arrowdown: [0, -1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };

export function startWalk(V) {
  if (V.walk) return V.walk;
  V.setProjection(false);
  const cam = V.camera, el = V.renderer.domElement;
  const prevFov = cam.fov;
  cam.fov = 62; cam.updateProjectionMatrix();
  const dir = V.controls.target.clone().sub(cam.position);
  const W = {
    yaw: Math.atan2(-dir.x, -dir.z), pitch: 0, keys: new Set(), drag: null, prevFov,
    forward() { return new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch)); },
    look() { const f = this.forward(); V.controls.target.copy(cam.position).add(f.multiplyScalar(2000)); cam.lookAt(V.controls.target); },
    update(dt) {
      const k = this.keys, run = k.has('shift') ? RUN : 1;
      let fx = 0, fz = 0, up = 0;
      for (const key of k) { const m = MOVE[key]; if (m) { fx += m[0]; fz += m[1]; } }
      if (k.has('q') || k.has('pagedown')) up -= 1;
      if (k.has('e') || k.has('pageup')) up += 1;
      if (this.step) { fz += this.step; this.step = 0; }
      if (fx || fz || up) {
        const f = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), r = new THREE.Vector3(f.z, 0, -f.x);
        cam.position.addScaledVector(f, fz * SPEED * run * dt).addScaledVector(r, fx * SPEED * run * dt);
        cam.position.y = Math.max(300, cam.position.y + up * SPEED * dt);
      }
      this.look();
    },
    stop() {
      el.removeEventListener('pointerdown', onDown, true); el.removeEventListener('pointermove', onMove, true); el.removeEventListener('pointerup', onUp, true);
      el.removeEventListener('wheel', onWheel, true); el.removeEventListener('contextmenu', stopEv, true); el.removeEventListener('click', stopEv, true); el.removeEventListener('dblclick', stopEv, true);
      window.removeEventListener('keydown', onKey, true); window.removeEventListener('keyup', onKeyUp, true);
      cam.fov = prevFov; cam.updateProjectionMatrix();
      V.controls.enabled = true;
      V.walk = null;
      V.needsRender = true;
      V.emit('walk', false);
    },
  };
  const stopEv = (e) => { e.stopImmediatePropagation(); };
  const onDown = (e) => { if (e.button !== 0) return; e.stopImmediatePropagation(); e.preventDefault(); W.drag = { x: e.clientX, y: e.clientY }; try { el.setPointerCapture(e.pointerId); } catch { /* unsupported */ } };
  const onMove = (e) => {
    if (!W.drag) return;
    e.stopImmediatePropagation();
    W.yaw -= (e.clientX - W.drag.x) * LOOK;
    W.pitch = Math.max(-1.3, Math.min(1.3, W.pitch - (e.clientY - W.drag.y) * LOOK));
    W.drag = { x: e.clientX, y: e.clientY };
    V.wake();
  };
  const onUp = (e) => { if (!W.drag) return; e.stopImmediatePropagation(); W.drag = null; try { el.releasePointerCapture(e.pointerId); } catch { /* not captured */ } };
  const onWheel = (e) => { e.stopImmediatePropagation(); e.preventDefault(); W.step = (W.step || 0) - Math.sign(e.deltaY) * 0.35; V.wake(); };
  const onKey = (e) => {
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') { e.stopImmediatePropagation(); e.preventDefault(); return W.stop(); }
    if (MOVE[k] || ['q', 'e', 'pageup', 'pagedown', 'shift'].includes(k)) { W.keys.add(k); e.stopImmediatePropagation(); e.preventDefault(); V.wake(100); }
  };
  const onKeyUp = (e) => { W.keys.delete(e.key.toLowerCase()); };
  el.addEventListener('pointerdown', onDown, true); el.addEventListener('pointermove', onMove, true); el.addEventListener('pointerup', onUp, true);
  el.addEventListener('wheel', onWheel, { capture: true, passive: false }); el.addEventListener('contextmenu', stopEv, true); el.addEventListener('click', stopEv, true); el.addEventListener('dblclick', stopEv, true);
  window.addEventListener('keydown', onKey, true); window.addEventListener('keyup', onKeyUp, true);
  V.controls.enabled = false;
  V.gizmo.detach?.();
  V.fly = null; // a camera flight in progress would keep overriding the position
  cam.position.y = EYE;
  W.look();
  V.walk = W;
  V.needsRender = true;
  V.emit('walk', true);
  return W;
}

export function stopWalk(V) { V.walk?.stop(); }
