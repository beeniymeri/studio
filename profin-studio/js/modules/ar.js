// AR on site: the shared kitchen at true scale in the client's room.
//   • USDZ for iPhone / iPad (AR Quick Look) and the GLB for Android (Scene Viewer), both from the same export as the
//     3D link (Viewer.exportWrap: metres, Y up). Shared links carry both, plus a 1 m test cube to check the scale on
//     site; viewer.html shows "View in your room" (true scale: no pinch-resizing) and "1 m test cube".
//   • Tools ▸ Presentation ▸ Export for AR (USDZ) saves the USDZ file directly.

import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { register } from '../core/registry.js';

/** USDZ bytes (Uint8Array) of an object; scenes must be in metres with Y up. */
export async function toUSDZ(obj) {
  const { USDZExporter } = await import('three/addons/exporters/USDZExporter.js');
  const ex = new USDZExporter();
  const out = ex.parseAsync ? await ex.parseAsync(obj, { quickLookCompatible: true, maxTextureSize: 512 }) : await new Promise((res, rej) => ex.parse(obj, res, rej, { quickLookCompatible: true, maxTextureSize: 512 })); // r165: parseAsync; older: parse → Promise
  return out instanceof Uint8Array ? out : new Uint8Array(out);
}
/** GLB bytes (ArrayBuffer) of an object. */
export function toGLB(obj) { return new Promise((res, rej) => new GLTFExporter().parse(obj, res, rej, { binary: true, onlyVisible: true })); }

/** The kitchen as USDZ (the same model as the 3D link). Meshes without a standard material are left out. */
export async function exportUSDZ(app) {
  const wrap = app.viewer.exportWrap();
  // USDZ takes physically based materials only: other meshes (labels, helpers) are dropped, glass stays. For a phone
  // the colour maps are enough: normal and roughness maps would triple the file (they are PNGs), so the AR copy of each
  // material keeps its colour map and plain roughness (the viewer's own materials are not touched)
  const copies = new Map();
  wrap.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.material?.isMeshStandardMaterial) { o.visible = false; return; }
    let m = copies.get(o.material);
    if (!m) { m = o.material.clone(); m.normalMap = null; m.roughnessMap = null; m.metalnessMap = null; m.aoMap = null; copies.set(o.material, m); }
    o.material = m;
  });
  return toUSDZ(wrap);
}

/** A 1 m cube with a 10 cm grid on its faces and a 1 m mark: placed in AR next to a tape measure, it proves the scale. */
export function testCube() {
  const c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 }), g = c.getContext('2d');
  g.fillStyle = '#f2f4f7'; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = '#2563eb'; g.lineWidth = 3;
  for (let i = 0; i <= 10; i++) { const p = 4 + i * 50.4; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 512); g.moveTo(0, p); g.lineTo(512, p); g.stroke(); }
  g.fillStyle = '#15181c'; g.font = '600 64px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('1 m', 256, 280);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
  mesh.position.y = 0.5; // standing on the floor
  mesh.name = 'Test cube 1 m';
  const root = new THREE.Group();
  root.add(mesh);
  root.updateMatrixWorld(true);
  return root;
}

/** Upload the AR files with a share (called by js/modules/panorama.js createShare). */
export async function uploadAR(app, token) {
  const C = app.cloud, files = [];
  const put = async (name, bytes, type) => { await C.api('PUT', `/api/shares/${token}/files/${name}`, undefined, { raw: bytes, type }); files.push(name); };
  try { await put('model.usdz', await exportUSDZ(app), 'model/vnd.usdz+zip'); } catch (e) { console.warn('USDZ export failed:', e); }
  const cube = testCube();
  await put('cube.glb', await toGLB(cube), 'model/gltf-binary');
  try { await put('cube.usdz', await toUSDZ(cube), 'model/vnd.usdz+zip'); } catch (e) { console.warn('USDZ cube failed:', e); }
  return files;
}

register.command('export-usdz', async (app) => {
  try {
    const bytes = await exportUSDZ(app);
    app.download('profin-kitchen.usdz', new Blob([bytes], { type: 'model/vnd.usdz+zip' }));
  } catch (e) { app.toast(`USDZ export failed: ${e.message}`, 'warn'); }
}, { menu: 'tools', label: 'Export for AR (USDZ)', group: 'Presentation', desc: 'The kitchen for iPhone / iPad AR Quick Look, at true scale' });
register.sq({ 'Export for AR (USDZ)': 'Eksporto për AR (USDZ)', 'The kitchen for iPhone / iPad AR Quick Look, at true scale': 'Kuzhina për AR Quick Look në iPhone / iPad, në shkallë reale' });
