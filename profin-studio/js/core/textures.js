// Procedural, tileable material textures (canvas) and an HDR equirectangular sky.
// Every texture covers a known physical size in mm, so geometry UVs in metres give true scale.
//
// Speed: the pixel generators live in textures-gen.js. A texture is created at once as a 64 px preview (a few
// milliseconds), and its full-size pixels (and normal map) are drawn by js/core/textures-worker.js off the main
// thread; when they arrive the texture's image is swapped and `onTexturesReady` listeners redraw. Palette swatches
// are drawn from a small tile and never touch the full-size textures. The render studio awaits `texturesReady()`.

import * as THREE from 'three';
import { REGISTRY } from './registry.js';
import { GEN, FULL_SIZE, normalPixels } from './textures-gen.js';

const PREVIEW = 64;
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
const hexOf = (color) => '#' + new THREE.Color(color).getHexString();

function canvasOf(px, w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').putImageData(new ImageData(px, w, h), 0, 0);
  return c;
}

// ---------------------------------------------------------------- background generation
const listeners = new Set();
/** Called whenever a full-size texture has replaced its preview (the viewer redraws). */
export function onTexturesReady(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const jobs = new Map(); // key → { resolve, tex, normal? }
let worker = null, workerFailed = false, nextId = 1, pending = 0, idleResolvers = [];
function getWorker() {
  if (worker || workerFailed) return worker;
  try {
    worker = new Worker(new URL('./textures-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => finish(data);
    worker.onerror = (e) => { console.warn('Texture worker failed; drawing textures on the main thread.', e.message || e); workerFailed = true; worker = null; for (const [key, j] of jobs) runSync(key, j); };
  } catch (e) { console.warn('No module worker; drawing textures on the main thread.', e); workerFailed = true; }
  return worker;
}
function runSync(key, j) {
  // fallback: one job per timeout so the page stays responsive between them
  setTimeout(() => {
    if (!jobs.has(key)) return;
    if (j.px) return finish({ id: j.id, w: j.w, h: j.h, normal: normalPixels(j.px, j.w, j.h) });
    const px = GEN[j.type](j.color, j.seed, j.size);
    finish({ id: j.id, size: j.size, px, normal: normalPixels(px, j.size, j.size) });
  }, 0);
}
// Finished results are applied one per animation frame: each swap uploads a large texture to the GPU, and
// spreading them keeps the viewport smooth while a scene's textures arrive.
const results = [];
let applying = false;
function finish(r) { results.push(r); if (!applying) { applying = true; requestAnimationFrame(applyOne); } }
function applyOne() {
  const r = results.shift();
  if (r) apply(r);
  if (results.length) requestAnimationFrame(applyOne); else applying = false;
}
function apply({ id, size, px, normal, w, h, error }) {
  const entry = [...jobs.entries()].find(([, j]) => j.id === id);
  if (!entry) return;
  const [key, j] = entry;
  jobs.delete(key);
  pending--;
  if (error) console.warn('Texture failed:', key, error);
  else if (px) { // colour texture + its normal map
    swapImage(j.tex, canvasOf(px, size));
    const nc = canvasOf(normal, size);
    const n = nCache.get(key);
    if (n) swapImage(n, nc); else nReady.set(key, nc);
    for (const fn of listeners) fn(key);
  } else { // normal map of a provided image
    swapImage(j.tex, canvasOf(normal, w, h));
    for (const fn of listeners) fn(key);
  }
  if (!pending) { for (const r of idleResolvers) r(); idleResolvers = []; }
}
/** The GPU copy was allocated at the preview's size: free it so the next draw uploads the new image whole. */
function swapImage(tex, canvas) { tex.dispose(); tex.image = canvas; tex.needsUpdate = true; }
function schedule(key, tex, type, color, seed) {
  const j = { id: nextId++, tex, type, color, seed, size: FULL_SIZE(type) };
  jobs.set(key, j);
  pending++;
  const wk = getWorker();
  if (wk) wk.postMessage({ id: j.id, type, color, seed, size: j.size });
  else runSync(key, j);
}
/** Normal map of an existing canvas (module-provided textures): a flat placeholder now, the relief from the worker. */
function scheduleNormal(key, tex, src) {
  const w = src.width, h = src.height;
  const px = new Uint8ClampedArray(src.getContext('2d').getImageData(0, 0, w, h).data);
  const j = { id: nextId++, tex, px, w, h };
  jobs.set(key, j);
  pending++;
  const wk = getWorker();
  if (wk) { wk.postMessage({ id: j.id, px, w, h }, [px.buffer]); j.px = null; }
  else runSync(key, j);
}
const flatNormal = () => canvasOf(new Uint8ClampedArray([128, 128, 255, 255, 128, 128, 255, 255, 128, 128, 255, 255, 128, 128, 255, 255]), 2);
/** Resolves once every full-size texture requested so far has been drawn. */
export const texturesReady = () => (pending ? new Promise((r) => idleResolvers.push(r)) : Promise.resolve());

// Physical size (mm) covered by one texture tile.
export const TEX_SIZE_MM = { wood: 1000, parquet: 1000, marble: 1600, granite: 600, concrete: 1500, tiles: 1200, fabric: 200, brushed: 400 };

// Parametric textures from feature modules: a type 'prefix:…' is drawn by REGISTRY.textures[prefix] =
// { image(type) → { key, width, height, pixel(x, y) → [r,g,b] }, matrix(type) → 3×3 uv matrix (row-major), normalStrength }.
// Textures that share an image share one canvas (and one GPU upload); each gets its own uv matrix.
const provider = (type) => (typeof type === 'string' && type.includes(':') ? REGISTRY.textures?.[type.slice(0, type.indexOf(':'))] : null);
const provCanvas = new Map();
function providedTexture(prov, type) {
  const img = prov.image(type);
  let base = provCanvas.get(img.key);
  if (!base) {
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'), data = g.createImageData(img.width, img.height), d = data.data;
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
      const [r, gg, b] = img.pixel(x, y), i = (y * img.width + x) * 4;
      d[i] = clamp(r); d[i + 1] = clamp(gg); d[i + 2] = clamp(b); d[i + 3] = 255;
    }
    g.putImageData(data, 0, 0);
    base = new THREE.CanvasTexture(c);
    base.colorSpace = THREE.SRGBColorSpace;
    base.wrapS = base.wrapT = THREE.RepeatWrapping;
    base.anisotropy = 8;
    provCanvas.set(img.key, base);
  }
  const t = base.clone();
  t.matrixAutoUpdate = false;
  t.matrix.set(...prov.matrix(type));
  return t;
}

const cache = new Map();
export function proceduralTexture(type, color, seed = 7) {
  const key = `${type}|${color}|${seed}`;
  let t = cache.get(key);
  if (t) return t;
  const prov = provider(type);
  if (prov) { t = providedTexture(prov, type); cache.set(key, t); return t; }
  if (!GEN[type]) throw new Error(`Unknown texture type: ${type}`);
  const hex = hexOf(color);
  t = new THREE.CanvasTexture(canvasOf(GEN[type](hex, seed, PREVIEW), PREVIEW)); // preview now, full size from the worker
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  const m = 1000 / TEX_SIZE_MM[type];
  t.repeat.set(m, m);
  t.userData.mm = TEX_SIZE_MM[type];
  cache.set(key, t);
  schedule(key, t, type, hex, seed);
  return t;
}

/** Data URL thumbnail for palettes (48 px, a third of the tile), drawn from a small tile.
 *  Swatches are drawn in idle time: the first call returns '' (callers fall back to the plain colour) and
 *  `onSwatchesReady` fires once the batch is done so the palette can redraw itself. */
const swatches = new Map(), swatchQueue = [], swatchListeners = new Set();
let swatchTimer = 0;
export function onSwatchesReady(fn) { swatchListeners.add(fn); return () => swatchListeners.delete(fn); }
function drawSwatch(type, color, seed) {
  const c = document.createElement('canvas');
  c.width = c.height = 48;
  if (provider(type)) {
    const img = proceduralTexture(type, color, seed).image;
    c.getContext('2d').drawImage(img, 0, 0, img.width / 3, img.height / 3, 0, 0, 48, 48);
  } else {
    const S = 144;
    c.getContext('2d').drawImage(canvasOf(GEN[type](hexOf(color), seed, S), S), 0, 0, S / 3, S / 3, 0, 0, 48, 48);
  }
  return c.toDataURL();
}
function drainSwatches(deadline) {
  const until = performance.now() + (deadline?.timeRemaining ? Math.max(4, deadline.timeRemaining()) : 12);
  while (swatchQueue.length && performance.now() < until) {
    const [key, type, color, seed] = swatchQueue.shift();
    if (!swatches.get(key)) { try { swatches.set(key, drawSwatch(type, color, seed)); } catch (e) { swatches.set(key, ''); console.warn('Swatch failed:', key, e); } }
  }
  swatchTimer = 0;
  if (swatchQueue.length) scheduleSwatches();
  else for (const fn of swatchListeners) fn();
}
function scheduleSwatches() {
  if (swatchTimer) return;
  swatchTimer = typeof requestIdleCallback === 'function' ? requestIdleCallback(drainSwatches, { timeout: 300 }) : setTimeout(drainSwatches, 16);
}
export function textureSwatch(type, color, seed = 7) {
  const key = `${type}|${color}|${seed}`;
  const url = swatches.get(key);
  if (url !== undefined) return url;
  swatches.set(key, '');
  swatchQueue.push([key, type, color, seed]);
  scheduleSwatches();
  return '';
}

// ---------------------------------------------------------------- HDR sky (equirectangular, world Y up)
export const SKY_PRESETS = {
  day: { zenith: [0.22, 0.42, 0.95], horizon: [0.78, 0.86, 1.0], ground: [0.32, 0.3, 0.27], glow: [1.0, 0.92, 0.8], strength: 1.0 },
  overcast: { zenith: [0.72, 0.75, 0.8], horizon: [0.9, 0.91, 0.93], ground: [0.35, 0.34, 0.33], glow: [0.4, 0.4, 0.4], strength: 1.0 },
  sunset: { zenith: [0.2, 0.25, 0.55], horizon: [1.0, 0.62, 0.36], ground: [0.25, 0.2, 0.18], glow: [1.0, 0.55, 0.25], strength: 0.75 },
  studio: { zenith: [1, 1, 1], horizon: [0.92, 0.92, 0.92], ground: [0.6, 0.6, 0.6], glow: [0, 0, 0], strength: 1.0 },
  night: { zenith: [0.01, 0.015, 0.04], horizon: [0.04, 0.05, 0.09], ground: [0.02, 0.02, 0.02], glow: [0.05, 0.06, 0.1], strength: 1.0 },
};

/** sunDir: normalised world vector pointing towards the sun. */
export function skyTexture(preset = 'day', sunDir = new THREE.Vector3(0.4, 0.6, 0.5), intensity = 1) {
  const P = SKY_PRESETS[preset] || SKY_PRESETS.day;
  const W = 512, H = 256;
  const data = new Float32Array(W * H * 4);
  const dir = new THREE.Vector3();
  for (let j = 0; j < H; j++) {
    const v = (j + 0.5) / H;
    const el = (v - 0.5) * Math.PI;
    for (let i = 0; i < W; i++) {
      const u = (i + 0.5) / W;
      const az = (u - 0.5) * 2 * Math.PI;
      dir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
      let c;
      if (dir.y >= 0) {
        const t = Math.pow(1 - dir.y, 3);
        c = [0, 1, 2].map((k) => P.zenith[k] * (1 - t) + P.horizon[k] * t);
      } else {
        const t = Math.min(1, -dir.y * 6);
        c = [0, 1, 2].map((k) => P.horizon[k] * (1 - t) + P.ground[k] * t);
      }
      const cos = Math.max(0, dir.dot(sunDir));
      const glow = Math.pow(cos, 8) * 0.9 + Math.pow(cos, 120) * 4;
      const k = (j * W + i) * 4;
      for (let n = 0; n < 3; n++) data[k + n] = (c[n] + P.glow[n] * glow) * P.strength * intensity;
      data[k + 3] = 1;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------- normal maps (surface relief)
// Derived from the colour texture's luminance with a Sobel filter (textures-gen.js), so grain, grout and seams
// catch the light in renders. Strength per texture type.
export const NORMAL_STRENGTH = new Proxy({ wood: 0.35, parquet: 0.7, tiles: 1.2, concrete: 0.5, granite: 0.06, marble: 0.08, fabric: 0.7, brushed: 0.25 }, {
  get: (o, k) => (k in o ? o[k] : provider(k)?.normalStrength),
});
const nCache = new Map(), nCanvas = new Map(), nReady = new Map();
export function proceduralNormal(type, color, seed = 7, srcImage = null) {
  const key = `${type}|${color}|${seed}`;
  let t = nCache.get(key);
  if (t) return t;
  const prov = provider(type);
  if (prov) {
    // one normal canvas per image; this texture only carries the uv matrix of its colour twin
    const ik = prov.image(type).key;
    let base = nCanvas.get(ik);
    if (!base) { base = proceduralNormal(`_n${ik}`, color, seed, proceduralTexture(type, color, seed).image); nCanvas.set(ik, base); }
    t = base.clone();
    t.matrixAutoUpdate = false;
    t.matrix.copy(proceduralTexture(type, color, seed).matrix);
    nCache.set(key, t);
    return t;
  }
  if (srcImage) { // relief of a provided image: large, so it is filtered in the worker
    t = new THREE.CanvasTexture(flatNormal());
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    nCache.set(key, t);
    scheduleNormal(key, t, srcImage);
    return t;
  }
  // full-size normal pixels arrive with the colour texture (worker); until then a flat relief
  const colour = proceduralTexture(type, color, seed);
  const ready = nReady.get(key);
  t = new THREE.CanvasTexture(ready || flatNormal());
  if (ready) nReady.delete(key);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.repeat.copy(colour.repeat);
  nCache.set(key, t);
  return t;
}

// ---------------------------------------------------------------- HDRI skies (CC0, Poly Haven)
export const HDRIS = {
  clear: { label: 'Clear sky', url: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/sunflowers_puresky_1k.hdr' },
  cloudy: { label: 'Partly cloudy', url: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloofendal_48d_partly_cloudy_puresky_1k.hdr' },
  dusk: { label: 'Dusk', url: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/qwantani_dusk_2_puresky_1k.hdr' },
  studio: { label: 'Photo studio', url: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/studio_small_08_1k.hdr' },
  warmstudio: { label: 'Warm studio', url: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/brown_photostudio_02_1k.hdr' },
};
const hdrCache = new Map();
export async function loadHDRI(id) {
  if (hdrCache.has(id)) return hdrCache.get(id);
  const { RGBELoader } = await import('three/addons/loaders/RGBELoader.js');
  const tex = await new RGBELoader().loadAsync(HDRIS[id].url);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  hdrCache.set(id, tex);
  return tex;
}
