// View cube: a small CSS 3D cube that turns with the camera; click a face to look from that side.
// World is Y-up here (the model's Z-up root is rotated), so TOP = +Y, FRONT = +Z, RIGHT = +X.

import * as THREE from 'three';

const FACES = [
  ['front', 'Front', 'translateZ(var(--h))'], ['back', 'Back', 'rotateY(180deg) translateZ(var(--h))'],
  ['right', 'Right', 'rotateY(90deg) translateZ(var(--h))'], ['left', 'Left', 'rotateY(-90deg) translateZ(var(--h))'],
  ['top', 'Top', 'rotateX(90deg) translateZ(var(--h))'], ['bottom', '', 'rotateX(-90deg) translateZ(var(--h))'],
];
const KEYS = { front: '3', right: '4', back: '5', left: '6', top: '2' };

export function installViewCube(app) {
  const host = document.querySelector('#viewcube');
  if (!host) return;
  host.innerHTML = `<div class="cube">${FACES.map(([v, label, tf]) => `<button class="cube-face ${v}" style="transform:${tf}" ${label ? `data-cmd="view-${v}" data-view="${v}" title="${label}" data-key="${KEYS[v]}"` : 'tabindex="-1"'}>${label}</button>`).join('')}</div>`;
  const cube = host.firstElementChild;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  let last = '';
  const update = () => {
    const cam = app.viewer.camera;
    q.copy(cam.quaternion).invert();
    m.makeRotationFromQuaternion(q);
    const e = m.elements, out = new Array(16);
    for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) {
      const k = col * 4 + row;
      out[k] = (row === 1) !== (col === 1) ? -e[k] : e[k]; // CSS y points down: conjugate by diag(1, -1, 1)
    }
    const css = `matrix3d(${out.map((v) => v.toFixed(4)).join(',')})`;
    if (css !== last) { cube.style.transform = css; last = css; }
  };
  app.viewer.on((type) => { if (type === 'draw' || type === 'resize') update(); });
  update();
}
