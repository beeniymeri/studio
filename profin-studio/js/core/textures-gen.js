// Pure pixel generators for the procedural textures (no DOM, no three.js), shared by the main thread
// (small previews and swatches) and js/core/textures-worker.js (full-size textures off the main thread).
// Every generator returns RGBA pixels (Uint8ClampedArray, size × size) of one tileable tile.

// ---------------------------------------------------------------- periodic value noise
export function makeNoise(seed) {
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

/** '#rgb' or '#rrggbb' → [r, g, b] in 0..255 (textures.js normalises any other colour notation first). */
export function hexRGB(hex) {
  let h = String(hex).trim().replace(/^#/, '');
  if (h.length === 3) h = h.replace(/(.)/g, '$1$1');
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

export function pixels(size, fn) {
  const d = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const [r, g, b] = fn(x / size, y / size, x, y);
    d[i] = clamp(r); d[i + 1] = clamp(g); d[i + 2] = clamp(b); d[i + 3] = 255;
  }
  return d;
}

// ---------------------------------------------------------------- generators (u, v in 0..1)
export const GEN = {
  // grain runs along v (vertical in the canvas)
  wood(color, seed, size) {
    const N = makeNoise(seed);
    const [r, g, b] = hexRGB(color);
    return pixels(size, (u, v) => {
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
    return pixels(size, (u, v) => {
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
    return pixels(size, (u, v) => {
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
    return pixels(size, (u, v) => {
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
    return pixels(size, (u, v) => {
      const k = 0.86 + 0.22 * N.fbm(u * 5, v * 5, 5, 5) - (N.noise(u * 400, v * 400, 400) > 0.93 ? 0.25 : 0);
      return [r * k, g * k, b * k];
    });
  },
  tiles(color, seed, size) {
    const N = makeNoise(seed);
    const [r, g, b] = hexRGB(color);
    const n = 2; // 2×2 tiles of 600 mm in 1200 mm
    return pixels(size, (u, v) => {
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
    return pixels(size, (u, v, x, y) => {
      const weave = ((x >> 1) + (y >> 1)) % 2 ? 0.94 : 1.04;
      const k = weave * (0.9 + 0.15 * N.fbm(u * 30, v * 30, 30));
      return [r * k, g * k, b * k];
    });
  },
  brushed(color, seed, size) {
    const N = makeNoise(seed);
    const [r, g, b] = hexRGB(color);
    return pixels(size, (u, v) => {
      const k = 0.93 + 0.12 * N.noise(u * 4, v * 600, 4, 600);
      return [r * k, g * k, b * k];
    });
  },
};

/** Full texture size per type (the viewport shows a 64 px preview until the worker delivers this). */
export const FULL_SIZE = (type) => (type === 'fabric' ? 256 : type === 'brushed' ? 512 : 1024);

// ---------------------------------------------------------------- normal maps (surface relief)
// Derived from the colour pixels' luminance with a Sobel filter, so grain, grout and seams catch the light.
export function normalPixels(d, w, h) {
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
  const out = new Uint8ClampedArray(w * h * 4);
  const L = (x, y) => lum[((y + h) % h) * w + ((x + w) % w)];
  const k = 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (L(x + 1, y - 1) + 2 * L(x + 1, y) + L(x + 1, y + 1)) - (L(x - 1, y - 1) + 2 * L(x - 1, y) + L(x - 1, y + 1));
    const dy = (L(x - 1, y + 1) + 2 * L(x, y + 1) + L(x + 1, y + 1)) - (L(x - 1, y - 1) + 2 * L(x, y - 1) + L(x + 1, y - 1));
    const nx = -dx * k, ny = dy * k, nz = 1;
    const n = Math.hypot(nx, ny, nz);
    const i = (y * w + x) * 4;
    out[i] = ((nx / n) * 0.5 + 0.5) * 255;
    out[i + 1] = ((ny / n) * 0.5 + 0.5) * 255;
    out[i + 2] = ((nz / n) * 0.5 + 0.5) * 255;
    out[i + 3] = 255;
  }
  return out;
}
