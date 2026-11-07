// 360° panoramas and shareable 3D links.
//   • Tools ▸ Presentation ▸ 360° panorama: six 90° views (cube faces) from where the camera stands, stitched into an
//     equirectangular JPG (2:1) — quick from the 3D view, or path-traced when the render studio is open (each face
//     renders to the quality set there). Opens in viewer.html; the JPG works in any 360° viewer.
//   • Tools ▸ Presentation ▸ Share a 3D link…: the model (GLB with its textures baked in, the room included) and the
//     last panorama go to the cloud as a public, read-only link: viewer.html lets the client orbit, walk, and tap the
//     units for their finish (and, if you choose, their price). Links can be revoked.
// Face and stitching maths are pure (Node-testable): cubeFaces(), equirectFromFaces().

import * as THREE from 'three';
import { register, REGISTRY } from '../core/registry.js';
import { materialName } from '../core/materials.js';
import { uploadAR } from './ar.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const PANO_KEY = 'profin-last-pano';

// ---------------------------------------------------------------- cube faces and the equirectangular stitch
const V = (x, y, z) => ({ x, y, z });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a, b) => V(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
/** The six faces (world space, Y up): forward F, up U and right R = F × U of a 90° camera. */
export function cubeFaces() {
  const list = [[V(1, 0, 0), V(0, 1, 0)], [V(-1, 0, 0), V(0, 1, 0)], [V(0, 0, 1), V(0, 1, 0)], [V(0, 0, -1), V(0, 1, 0)], [V(0, 1, 0), V(0, 0, 1)], [V(0, -1, 0), V(0, 0, -1)]];
  return list.map(([F, U], i) => ({ i, F, U, R: cross(F, U) }));
}
/**
 * Equirectangular W × H RGBA from six square faces [{ data (RGBA, rows top-down), n }] rendered with cubeFaces().
 * Three.js convention: u = atan2(z, x) / 2π + 0.5, v = asin(y) / π + 0.5, image row 0 = top (v = 1).
 */
export function equirectFromFaces(faces, W, H) {
  const F = cubeFaces(), out = new Uint8ClampedArray(W * H * 4);
  for (let py = 0; py < H; py++) {
    const th = (0.5 - (py + 0.5) / H) * Math.PI, ct = Math.cos(th), st = Math.sin(th);
    for (let px = 0; px < W; px++) {
      const ph = ((px + 0.5) / W - 0.5) * 2 * Math.PI, d = V(ct * Math.cos(ph), st, ct * Math.sin(ph));
      let best = 0, bd = -2;
      for (let k = 0; k < 6; k++) { const v = dot(d, F[k].F); if (v > bd) { bd = v; best = k; } }
      const f = F[best], img = faces[best], n = img.n;
      const x = dot(d, f.R) / bd, y = dot(d, f.U) / bd; // −1…1 on the face (90°: tan 45° = 1)
      const fx = Math.min(n - 1, Math.max(0, ((x + 1) / 2) * n - 0.5)), fy = Math.min(n - 1, Math.max(0, ((1 - y) / 2) * n - 0.5));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(n - 1, x0 + 1), y1 = Math.min(n - 1, y0 + 1), tx = fx - x0, ty = fy - y0;
      const o = 4 * (py * W + px), D = img.data;
      for (let c = 0; c < 4; c++) {
        const a = D[4 * (y0 * n + x0) + c] * (1 - tx) + D[4 * (y0 * n + x1) + c] * tx, b = D[4 * (y1 * n + x0) + c] * (1 - tx) + D[4 * (y1 * n + x1) + c] * tx;
        out[o + c] = a * (1 - ty) + b * ty;
      }
    }
  }
  return out;
}
/** A camera quaternion (three.js) looking along face f from `eye`. */
function faceQuaternion(f) {
  const m = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), new THREE.Vector3(f.F.x, f.F.y, f.F.z), new THREE.Vector3(f.U.x, f.U.y, f.U.z));
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

// ---------------------------------------------------------------- faces: from the 3D view, or path-traced
/** Six faces rendered by the viewport (WebGL), n × n each, from world position `eye`. */
export function viewportFaces(app, eye, n = 1024) {
  const Vw = app.viewer, r = Vw.renderer, cam = new THREE.PerspectiveCamera(90, 1, 20, 200000), rt = new THREE.WebGLRenderTarget(n, n, { colorSpace: THREE.SRGBColorSpace });
  const vis = [Vw.helpers.visible, Vw.gizmo.visible];
  Vw.helpers.visible = Vw.gizmo.visible = false;
  Vw.updateCutaway?.(true); // a panorama stands inside: every wall and the ceiling
  const out = [];
  try {
    for (const f of cubeFaces()) {
      cam.position.copy(eye); cam.quaternion.copy(faceQuaternion(f)); cam.updateMatrixWorld();
      r.setRenderTarget(rt); r.render(Vw.scene, cam);
      const buf = new Uint8Array(n * n * 4);
      r.readRenderTargetPixels(rt, 0, 0, n, n, buf);
      const data = new Uint8ClampedArray(n * n * 4); // WebGL rows are bottom-up
      for (let y = 0; y < n; y++) data.set(buf.subarray((n - 1 - y) * n * 4, (n - y) * n * 4), y * n * 4);
      out.push({ data, n });
    }
  } finally {
    r.setRenderTarget(null); rt.dispose();
    [Vw.helpers.visible, Vw.gizmo.visible] = vis;
    Vw.updateCutaway?.(false);
    Vw.needsRender = true;
  }
  return out;
}
/** Six faces path-traced by the open render studio (its engine, quality and look). */
async function renderedFaces(app, onFace) {
  const S = app.studio, Vw = app.viewer, cam = S?.cam;
  if (!S?.active || !cam) throw new Error('open the render studio first');
  const keep = { output: S.settings.output, q: cam.quaternion.clone(), fov: cam.fov, straight: Vw.straight, target: Vw.controls.target.clone() };
  const out = [];
  try {
    Vw.straight = false;
    S.settings.output = 'cube';
    S.applyOutput();
    for (const f of cubeFaces()) {
      cam.fov = 90; cam.aspect = 1; cam.quaternion.copy(faceQuaternion(f)); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      Vw.controls.enabled = false;
      // the face is finished when the studio says 'done'; if the render studio is closed meanwhile, give up cleanly
      const done = new Promise((res, rej) => {
        const fn = (t) => { if (t === 'done') { S.listeners.delete(fn); clearInterval(watch); res(); } };
        const watch = setInterval(() => { if (!S.active) { S.listeners.delete(fn); clearInterval(watch); rej(new Error('the render studio was closed')); } }, 500);
        S.on(fn);
      });
      if (S.engine === 'profin') S.syncCamera(true); else { S.pt.updateCamera(); S.pt.reset(); }
      S.done = false;
      await done;
      const url = await S.snapshot();
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const n = Math.min(img.width, img.height), c = Object.assign(document.createElement('canvas'), { width: n, height: n });
      c.getContext('2d').drawImage(img, 0, 0, n, n);
      out.push({ data: c.getContext('2d').getImageData(0, 0, n, n).data, n });
      onFace?.(out.length);
    }
  } finally {
    S.settings.output = keep.output;
    if (S.active) S.applyOutput();
    cam.fov = keep.fov; cam.quaternion.copy(keep.q); cam.updateProjectionMatrix();
    Vw.straight = keep.straight; Vw.controls.enabled = true; Vw.controls.target.copy(keep.target);
    if (S.active && S.engine === 'profin') S.syncCamera(true);
  }
  return out;
}
/** Make a panorama from the current camera: { blob, url (object URL), w, h }. */
export async function makePanorama(app, { rendered = !!app.studio?.active, size = 1024, onFace } = {}) {
  const eye = (app.studio?.active ? app.studio.cam : app.viewer.camera).position.clone();
  const faces = rendered ? await renderedFaces(app, onFace) : viewportFaces(app, eye, size);
  const n = faces[0].n, W = 4 * n, H = 2 * n;
  const rgba = equirectFromFaces(faces, W, H);
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  c.getContext('2d').putImageData(new ImageData(rgba, W, H), 0, 0);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
  app.lastPanorama = { blob, w: W, h: H, at: Date.now() };
  return { blob, url: URL.createObjectURL(blob), w: W, h: H };
}

async function panoramaCommand(app) {
  const busy = app.busy?.begin?.('Making the 360° panorama…');
  try {
    const rendered = !!app.studio?.active;
    if (rendered) app.toast('Rendering six views for the panorama: each one renders to the quality set in the render panel.');
    const p = await makePanorama(app, { rendered, onFace: (k) => app.status?.(`Panorama: view ${k} of 6 rendered`) });
    busy?.end?.(true);
    const body = app.modal('360° panorama', `<img class="pano-prev" src="${p.url}" alt=""/>
      <p class="hint">${p.w} × ${p.h} px, equirectangular: it works in viewer.html, on Facebook and in any 360° viewer.${rendered ? '' : ' Open the render studio first for a path-traced panorama.'}</p>
      <div class="btn-row"><button class="btn primary" data-pn="open">Look around</button><button class="btn" data-pn="save">Save JPG</button>${REGISTRY.commands['share-3d'] ? '<button class="btn" data-pn="share">Share a 3D link…</button>' : ''}</div>`, { narrow: true });
    body.onclick = (e) => {
      const a = e.target.closest('[data-pn]')?.dataset.pn;
      if (a === 'open') window.open(`viewer.html#pano=${encodeURIComponent(p.url)}`, '_blank');
      if (a === 'save') app.downloadURL('profin-panorama.jpg', p.url);
      if (a === 'share') app.cmd('share-3d');
    };
  } catch (e) { busy?.end?.(false); console.error(e); app.toast(`Panorama failed: ${e.message}`, 'warn'); }
}

// ---------------------------------------------------------------- share a 3D link (cloud)
/** Hotspots for the share viewer: each unit and appliance, at its top centre (glTF space: metres, Y up). */
export function hotspots(app, { prices = false } = {}) {
  const M = app.model, out = [];
  for (const inst of M.instances.values()) {
    const d = M.definitions.get(inst.defId);
    if (!d || inst.hidden || d.staging || !['cabinet', 'accessory', 'worktop'].includes(d.kind)) continue;
    if (d.kind === 'accessory' && !['hob', 'hood', 'oven', 'fridge', 'micro', 'sink60', 'sink80', 'tap'].includes(d.spec.family)) continue;
    const b = app.viewer.instanceBounds(inst.id);
    if (!b) continue;
    const p = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.max[2]];
    const finish = d.kind === 'cabinet' ? materialName(d.spec.mat?.front) : d.kind === 'worktop' ? materialName(d.spec.mat) : '';
    let price = null;
    if (prices && app.priceBook) { const Q = REGISTRY.instancePrice?.(M, inst.id, app.priceBook()); if (Q?.total) price = `${Q.currency} ${Math.round(Q.total).toLocaleString('en-GB')}`; }
    out.push({ p: [p[0] / 1000, p[2] / 1000 + 0.04, -p[1] / 1000], title: d.label || d.name, sub: [finish, price].filter(Boolean).join(' · ') });
  }
  return out;
}
async function shareCommand(app) {
  const C = app.cloud;
  if (!C?.signedIn) { app.toast('Sign in to the cloud to share a 3D link.'); return app.cmd('cloud-signin'); }
  const body = app.modal('Share a 3D link', `<p>A read-only link to this kitchen in 3D: your client can turn it, walk through it and tap the units for their finish. No account needed to open it.</p>
    <label class="check"><input type="checkbox" data-sh="prices"/> Show prices on the units (incl. VAT)</label>
    <label class="check"><input type="checkbox" data-sh="pano" ${app.lastPanorama ? 'checked' : 'disabled'}/> Include the last 360° panorama${app.lastPanorama ? '' : ' (make one first)'}</label>
    <div class="btn-row"><button class="btn primary" data-sh="go">Create the link</button></div><div data-sh-out></div>`, { narrow: true });
  body.onclick = async (e) => {
    if (!e.target.closest('[data-sh="go"]')) return;
    const out = body.querySelector('[data-sh-out]'), prices = body.querySelector('[data-sh="prices"]').checked, pano = body.querySelector('[data-sh="pano"]').checked;
    out.innerHTML = '<p class="hint">Exporting the model…</p>';
    try {
      const share = await createShare(app, { prices, pano });
      out.innerHTML = `<p>✓ Anyone with this link can look:</p><input class="sc-link" readonly value="${esc(share.link)}"/>
        <div class="btn-row"><button class="btn" data-sh="copy">Copy</button><a class="btn" href="${esc(share.link)}" target="_blank" rel="noopener">Open</a><button class="btn ghost" data-sh="revoke">Revoke</button></div>`;
      out.querySelector('[data-sh="copy"]').onclick = () => navigator.clipboard?.writeText(share.link).then(() => app.toast('Link copied.', 'ok'));
      out.querySelector('[data-sh="revoke"]').onclick = async () => { await C.api('DELETE', `/api/shares/${share.token}`); out.innerHTML = '<p class="hint">The link no longer works.</p>'; };
    } catch (err) { out.innerHTML = `<p class="warn">${esc(err.message)}</p>`; }
  };
}
/** Upload the model (and the panorama) as a share: { token, link }. */
export async function createShare(app, { prices = false, pano = false, ar = true } = {}) {
  const C = app.cloud;
  const glb = await app.viewer.exportGLB();
  const files = ['model.glb', ...(pano && app.lastPanorama ? ['pano.jpg'] : [])];
  const meta = { hotspots: hotspots(app, { prices }), files, prices };
  const s = await C.api('POST', '/api/shares', { company: app.cloudSync?.project?.company || C.user.companies[0].id, project: app.cloudSync?.project?.id || null, name: app.projectName(), meta });
  await C.api('PUT', `/api/shares/${s.token}/files/model.glb`, undefined, { raw: glb, type: 'model/gltf-binary' });
  if (files.includes('pano.jpg')) await C.api('PUT', `/api/shares/${s.token}/files/pano.jpg`, undefined, { raw: app.lastPanorama.blob, type: 'image/jpeg' });
  if (ar) { // AR on site (js/modules/ar.js): USDZ for iOS, the GLB for Android, and the 1 m test cube
    const extra = await uploadAR(app, s.token);
    files.push(...extra);
    await C.api('PUT', `/api/shares/${s.token}`, { meta: { ...meta, files } });
  }
  return { token: s.token, link: `${new URL('viewer.html', location.href).href}#share=${encodeURIComponent(s.token)}&api=${encodeURIComponent(C.base)}` };
}

register.command('panorama', panoramaCommand, { menu: 'tools', label: '360° panorama', group: 'Presentation', desc: 'Six views from the camera stitched into a 360° image (path-traced when the render studio is open)' });
register.command('share-3d', shareCommand, { menu: 'tools', label: 'Share a 3D link…', group: 'Presentation', desc: 'A read-only 3D link for the client: orbit, walk, finishes and prices on the units' });
(REGISTRY.onStart ||= []).push(async (app) => {
  try { REGISTRY.instancePrice = (await import('../core/pricing.js')).instancePrice; } catch { /* prices stay off */ }
  const css = document.createElement('style');
  css.textContent = '.pano-prev { width: 100%; border-radius: 8px; aspect-ratio: 2 / 1; object-fit: cover; background: #111; }';
  document.head.appendChild(css);
});
register.sq({
  '360° panorama': 'Panoramë 360°', 'Share a 3D link…': 'Ndaj një lidhje 3D…', 'Share a 3D link': 'Ndaj një lidhje 3D', 'Look around': 'Shiko përreth', 'Save JPG': 'Ruaj JPG',
  'Create the link': 'Krijo lidhjen', Copy: 'Kopjo', Revoke: 'Anulo', 'Show prices on the units (incl. VAT)': 'Shfaq çmimet mbi elementet (me TVSH)',
  'Six views from the camera stitched into a 360° image (path-traced when the render studio is open)': 'Gjashtë pamje nga kamera të bashkuara në një imazh 360° (me gjurmim rrezesh kur studio e renderit është e hapur)',
  'A read-only 3D link for the client: orbit, walk, finishes and prices on the units': 'Një lidhje 3D vetëm për lexim për klientin: rrotullim, ecje, përfundimet dhe çmimet mbi elementet',
});
