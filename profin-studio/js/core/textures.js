// Procedural, tileable material textures (canvas) and an HDR equirectangular sky.
// Every texture covers a known physical size in mm, so geometry UVs in metres give true scale.

import * as THREE from 'three';
import { REGISTRY } from './registry.js';

// ---------------------------------------------------------------- periodic value noise
function makeNoise(seed) {
  let s = seed >>> 0 || 1;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const perm = new Float32Array(4096);
  for (let i = 0; i < perm.length; i++) perm[i] = rnd();
  const lattice = (i, j, p, q) => perm[((((i % p) + p) % p) * 61 + (((j % q) + q) % q) * 7) & 4095];
  // value noise on a torus of period p × q (in lattice cells) → tileable
  const noise = (x, y, p, q = p) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = lattice(xi, yi, p, q), b = lattice(xi + 1, yi, p, q), c = lattice(xi, yi + 1, p, q), d = lattice(xi + 1, yi + 1, p, q);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm = (x, y, p, oct = 4, q = p) => {
    let sum = 0, amp = 0.5, f = 1;
    for (let o = 0; o < oct; o++) { sum += amp * noise(x * f, y * f, p * f, q * f); amp *= 0.5; f *= 2; }
    return sum;
  };
  return { rnd, noise, fbm };
}

const hexRGB = (hex) => { const c = new THREE.Color(hex); return [c.r * 255, c.g * 255, c.b * 255]; };
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

function canvasFrom(size, fn) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const [r, gg, b] = fn(x / size, y / size, x, y);
    d[i] = clamp(r); d[i + 1] = clamp(gg); d[i + 2] = clamp(b); d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// ---------------------------------------------------------------- generators (u, v in 0..1)
const GEN = {
  // grain runs along v (vertical in the canvas)
  wood(color, seed, size) {
    const N = makeNoise(seed);
    const [r, g, b] = hexRGB(color);
    return canvasFrom(size, (u, v) => {
      const warp = N.fbm(u * 8, v * 2, 8, 4, 2) * 1.6 + N.fbm(u * 2, v * 1, 2, 4, 1) * 0.8;
      const ring = (u * 22 + warp * 3.2) % 1;
      const line = Math.pow(Math.abs(Math.sin(ring * Math.PI)), 6);
      const fleck = N.noise(u * 300, v * 24, 300, 24) > 0.82 ? 0.06 : 0;
      // averages ~1.0 so the material keeps its nominal colour
      const k = 1.06 + 0.18 * (N.fbm(u * 4, v * 1, 4, 4, 1) - 0.5) - 0.16 * line - fleck;
      return [r * k, g * k, b * k * 0.98];
    });
  },
  parquet(color, seed, size) {
    const N = makeNoise(seed);
    const [r, g, b] = hexRGB(color);
    const planks = 6; // 6 planks across 1000 mm ≈ 166 mm wide, 1000 mm long, staggered
    return canvasFrom(size, (u, v) => {
      const pi = Math.floor(u * planks);
      const off = (pi % 2) * 0.5 + (pi % 3) * 0.17;
      const pv = (v + off) % 1;
      const pu = u * planks - pi;
      const seam = pu < 0.012 || pu > 0.988 || pv < 0.004 ? 0.55 : 1;
      const tone = 0.9 + 0.22 * N.noise(pi * 3.7, Math.floor(v + off) * 5.1 + 0.5, 64);
      const ring = (pu * 5 + N.fbm(pu * 3 + pi, pv * 2, 16) * 2.5) % 1;
      const line = Math.pow(Math.abs(Math.sin(ring * Math.PI)), 5);
      const k = tone * (1.06 - 0.14 * line) * seam;
      return [r * k, g * k, b * k];
    });
  },
  marble(color, seed, size) {
    const N = makeNoise(seed);
    const [r, g, b] = hexRGB(color);
    return canvasFrom(size, (u, v) => {
      const t = N.fbm(u * 3, v * 3, 3, 6);
      const vein = Math.abs(Math.sin((u * 2 + v * 2 + t * 4.5) * Math.PI));
      const fine = Math.abs(Math.sin((u * 6 - v * 4 + N.fbm(u * 6, v * 6, 6, 5) * 7) * Math.PI));
      const k = 1 - 0.42 * Math.pow(1 - vein, 14) - 0.14 * Math.pow(1 - fine, 22) - 0.04 * t;
      return [r * k, g * k, b * k + (1 - k) * 18];
    });
  },
  granite(color, seed, size) {
    const N = makeNoise(seed);
    const [r, g, b] = hexRGB(color);
    return canvasFrom(size, (u, v) => {
      const n = N.noise(u * 260, v * 260, 260), m = N.noise(u * 90, v * 90, 90);
      let k = 0.9 + 0.2 * N.fbm(u * 8, v * 8, 8);
      if (n > 0.8) k += 1.4 * (n - 0.8) * 5;
      if (m < 0.12) k *= 0.6;
      return [r * k + (n > 0.9 ? 40 : 0), g * k + (n > 0.9 ? 40 : 0), b * k + (n > 0.9 ? 44 : 0)];
    });
  },
  concrete(color, seed, size) {
    const N = makeNoise(seed);
    const [r, g, b] = hexRGB(color);
    return canvasFrom(size, (u, v) => {
      const k = 0.86 + 0.22 * N.fbm(u * 5, v * 5, 5, 5) - (N.noise(u * 400, v * 400, 400) > 0.93 ? 0.25 : 0);
      return [r * k, g * k, b * k];
    });
  },
  tiles(color, seed, size) {
    const N = makeNoise(seed);
    const [r, g, b] = hexRGB(color);
    const n = 2; // 2×2 tiles of 600 mm in 1200 mm
    return canvasFrom(size, (u, v) => {
      const tu = u * n, tv = v * n;
      const fu = tu % 1, fv = tv % 1;
      const grout = fu < 0.004 || fu > 0.996 || fv < 0.004 || fv > 0.996;
      if (grout) return [r * 0.72, g * 0.72, b * 0.72];
      const k = 0.94 + 0.08 * N.noise(Math.floor(tu) * 3 + 1, Math.floor(tv) * 3 + 1, 16) + 0.05 * N.fbm(u * 10, v * 10, 10);
      return [r * k, g * k, b * k];
    });
  },
  fabric(color, seed, size) {
    const N = makeNoise(seed);
    const [r, g, b] = hexRGB(color);
    return canvasFrom(size, (u, v, x, y) => {
      const weave = ((x >> 1) + (y >> 1)) % 2 ? 0.94 : 1.04;
      const k = weave * (0.9 + 0.15 * N.fbm(u * 30, v * 30, 30));
      return [r * k, g * k, b * k];
    });
  },
  brushed(color, seed, size) {
    const N = makeNoise(seed);
    const [r, g, b] = hexRGB(color);
    return canvasFrom(size, (u, v) => {
      const k = 0.93 + 0.12 * N.noise(u * 4, v * 600, 4, 600);
      return [r * k, g * k, b * k];
    });
  },
};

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
  const size = type === 'fabric' ? 256 : type === 'brushed' ? 512 : 1024;
  const canvas = GEN[type](color, seed, size);
  t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  const m = 1000 / TEX_SIZE_MM[type];
  t.repeat.set(m, m);
  t.userData.mm = TEX_SIZE_MM[type];
  cache.set(key, t);
  return t;
}

/** Data URL thumbnail for palettes. */
export function textureSwatch(type, color, seed = 7) {
  const t = proceduralTexture(type, color, seed);
  const c = document.createElement('canvas');
  c.width = c.height = 48;
  c.getContext('2d').drawImage(t.image, 0, 0, t.image.width / 3, t.image.height / 3, 0, 0, 48, 48);
  return c.toDataURL();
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
// Derived from the colour texture's luminance with a Sobel filter, so grain, grout and seams
// catch the light in renders. Strength per texture type.
export const NORMAL_STRENGTH = new Proxy({ wood: 0.35, parquet: 0.7, tiles: 1.2, concrete: 0.5, granite: 0.06, marble: 0.08, fabric: 0.7, brushed: 0.25 }, {
  get: (o, k) => (k in o ? o[k] : provider(k)?.normalStrength),
});
const nCache = new Map(), nCanvas = new Map();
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
  const src = srcImage || proceduralTexture(type, color, seed).image;
  const w = src.width, h = src.height;
  const lum = new Float32Array(w * h);
  const d = src.getContext('2d').getImageData(0, 0, w, h).data;
  for (let i = 0; i < w * h; i++) lum[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  const L = (x, y) => lum[((y + h) % h) * w + ((x + w) % w)];
  const k = 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (L(x + 1, y - 1) + 2 * L(x + 1, y) + L(x + 1, y + 1)) - (L(x - 1, y - 1) + 2 * L(x - 1, y) + L(x - 1, y + 1));
    const dy = (L(x - 1, y + 1) + 2 * L(x, y + 1) + L(x + 1, y + 1)) - (L(x - 1, y - 1) + 2 * L(x, y - 1) + L(x + 1, y - 1));
    let nx = -dx * k, ny = dy * k, nz = 1;
    const n = Math.hypot(nx, ny, nz);
    const i = (y * w + x) * 4;
    img.data[i] = ((nx / n) * 0.5 + 0.5) * 255;
    img.data[i + 1] = ((ny / n) * 0.5 + 0.5) * 255;
    img.data[i + 2] = ((nz / n) * 0.5 + 0.5) * 255;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (!srcImage) t.repeat.copy(proceduralTexture(type, color, seed).repeat);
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
