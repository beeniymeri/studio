// PROFIN VRAY lighting, in the same physical units as PROFIN Render so the two engines can be compared:
//
//   sky      physical presets (day, overcast, golden hour, evening, night): PROFIN Render's sky model (sky.js) as a
//            2048×1024 HDR map with the sun as a real disc (0.267° radius) carrying its full illuminance, so the
//            path tracer importance-samples soft-edged sunlight instead of a point-like directional light;
//            studio: large soft boxes on a dark gradient, at the preset's lux; HDRIs: scaled to the preset's lux
//   lamps    lumens from each light's `userData.photometric` → radiance (area lights) or candela with inverse-square
//            falloff (spots), instead of the Classic engine's hand-tuned intensities
//   exposure auto, metered like PROFIN Render's display: trimmed mean of log2 luminance between the 10th and 90th
//            percentile, exposed to a key of 0.18
//
// Render units: 1 = VRAY_UNITS⁻¹ lx (50 000 lx), small enough that the sun disc fits half floats. Pixels follow
// three-gpu-pathtracer's equirect convention (row 0 = straight down, u = atan2(z, x) / 2π + 0.5); world Y up; mm.
import * as THREE from 'three';
import { skyModel, SUN_ANGULAR_RADIUS } from './sky.js';
import { lampColor } from './compile-lights.js';

export const VRAY_UNITS = 2e-5; // render units per lux (per cd/m² for radiance)
const W = 2048, H = 1024;
const MAX_SUN_RADIANCE = 30000; // half floats top out at 65 504: the disc widens slightly rather than overflow
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const cache = new Map();

/** Direction of texel (x, y) in the path tracer's equirect convention. */
function texelDir(x, y, out) {
  const theta = (1 - (y + 0.5) / H) * Math.PI, phi = ((x + 0.5) / W - 0.5) * 2 * Math.PI;
  const s = Math.sin(theta);
  return out.set(s * Math.cos(phi), Math.cos(theta), s * Math.sin(phi));
}

/** Horizontal (upward) illuminance of an RGBA equirect map (float or half float) in the path tracer's convention. */
export function horizontalIlluminance(data, w, h, flipY = false) {
  const read = data instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat : (v) => v;
  const ch = data.length / (w * h);
  let E = 0;
  for (let y = 0; y < h; y++) {
    const row = flipY ? h - 1 - y : y;
    const theta = (1 - (row + 0.5) / h) * Math.PI, cos = Math.cos(theta);
    if (cos <= 0) continue;
    const dOmega = (2 * Math.PI / w) * (Math.PI / h) * Math.sin(theta);
    for (let x = 0; x < w; x++) { const i = (y * w + x) * ch; E += lum(read(data[i]), read(data[i + 1]), read(data[i + 2])) * cos * dOmega; }
  }
  return E;
}

/** Adds a disc light of normal illuminance E around direction d, spread so the texels it covers carry exactly E. */
function addDisc(data, d, E, color, radius) {
  const r = Math.max(radius, 1.2 * Math.PI / H); // at least ~1 texel, so the disc is never missed
  const cosR = Math.cos(r), v = new THREE.Vector3(), hits = [];
  const yc = Math.round((1 - Math.acos(Math.max(-1, Math.min(1, d.y))) / Math.PI) * H - 0.5);
  const span = Math.ceil((r / Math.PI) * H) + 2;
  let omega = 0;
  for (let y = Math.max(0, yc - span); y <= Math.min(H - 1, yc + span); y++) {
    const dOmega = (2 * Math.PI / W) * (Math.PI / H) * Math.sin((1 - (y + 0.5) / H) * Math.PI);
    for (let x = 0; x < W; x++) {
      if (texelDir(x, y, v).dot(d) < cosR) continue;
      hits.push(y * W + x);
      omega += dOmega;
    }
  }
  if (!omega) return;
  const L = E / omega;
  for (const i of hits) for (let k = 0; k < 3; k++) data[i * 4 + k] += L * color[k];
}

function physicalSky({ sunDir, turbidity, overcast }) {
  const model = skyModel({ sunDir: sunDir.toArray(), turbidity, overcast, groundAlbedo: 0.2 });
  const data = new Float32Array(W * H * 4), v = new THREE.Vector3();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = model.radiance(...texelDir(x, y, v).toArray()), i = (y * W + x) * 4;
    data[i] = c[0] * VRAY_UNITS; data[i + 1] = c[1] * VRAY_UNITS; data[i + 2] = c[2] * VRAY_UNITS; data[i + 3] = 1;
  }
  if (model.sun.illuminance > 0) {
    const E = model.sun.illuminance * VRAY_UNITS;
    const radius = Math.max(SUN_ANGULAR_RADIUS, Math.sqrt(E / MAX_SUN_RADIANCE / Math.PI));
    addDisc(data, new THREE.Vector3(...model.sun.dir), E, model.sun.color, radius);
  }
  return data;
}

// Rectangular soft box on the sphere (azimuth from +X towards +Z, elevation above the horizon, sizes in degrees).
function softbox(data, { azimuth, elevation, width, height, intensity, color = [1, 1, 1], edge = 0.25 }) {
  const a = THREE.MathUtils.degToRad(azimuth), e = THREE.MathUtils.degToRad(elevation);
  const n = new THREE.Vector3(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a));
  const t = new THREE.Vector3(0, 1, 0).cross(n).normalize(), b = n.clone().cross(t);
  const hw = Math.tan(THREE.MathUtils.degToRad(width / 2)), hh = Math.tan(THREE.MathUtils.degToRad(height / 2));
  const v = new THREE.Vector3(), p = new THREE.Vector3();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = texelDir(x, y, v).dot(n);
    if (d <= 0) continue;
    p.copy(v).divideScalar(d);
    const k = THREE.MathUtils.smoothstep(1 - Math.abs(p.dot(t)) / hw, 0, edge) * THREE.MathUtils.smoothstep(1 - Math.abs(p.dot(b)) / hh, 0, edge);
    if (k <= 0) continue;
    const i = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) data[i + c] += intensity * color[c] * k;
  }
}

/** Studio soft boxes (the lighting of the Sage Kitchen test renders), scaled to `lux` of horizontal illuminance. */
function studioSky(lux) {
  const data = new Float32Array(W * H * 4), v = new THREE.Vector3();
  const top = [0.023, 0.023, 0.024], horizon = [0.011, 0.011, 0.011], ground = [0.004, 0.004, 0.004];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dy = texelDir(x, y, v).y, i = (y * W + x) * 4;
    const t = dy >= 0 ? Math.pow(dy, 0.6) : Math.pow(-dy, 0.4), to = dy >= 0 ? top : ground;
    for (let c = 0; c < 3; c++) data[i + c] = horizon[c] + (to[c] - horizon[c]) * t;
    data[i + 3] = 1;
  }
  softbox(data, { azimuth: -45, elevation: 35, width: 30, height: 22, intensity: 9 });                          // key
  softbox(data, { azimuth: 65, elevation: 15, width: 20, height: 34, intensity: 1.5, color: [0.93, 0.95, 1] });  // fill
  softbox(data, { azimuth: 170, elevation: 40, width: 40, height: 12, intensity: 4 });                          // rim
  softbox(data, { azimuth: 0, elevation: 85, width: 40, height: 40, intensity: 1 });                            // top
  const k = (lux * VRAY_UNITS) / horizontalIlluminance(data, W, H);
  for (let i = 0; i < data.length; i += 4) { data[i] *= k; data[i + 1] *= k; data[i + 2] *= k; }
  return data;
}

/**
 * HDR environment for PROFIN VRAY, or null for HDRI presets (they keep their photo; see hdriIntensity).
 * @param L       lighting preset (LIGHTING entry)
 * @param sunDir  world unit vector towards the sun
 * @param S       studio settings (turbidity / clouds overrides)
 * @param sunI    the viewer sun's intensity (studio: PROFIN Render turns it into sunLux / 2.2 lx per unit)
 */
export function vrayEnvironment(L, sunDir, S, sunI = 0) {
  if (L.hdri) return null;
  const studio = L.sky === 'studio';
  const lux = studio ? (L.lux || 2500) + sunI * ((L.sunLux || 0) / 2.2) * Math.max(0, sunDir.y) : 0;
  const params = studio ? { studio, lux } : { sunDir: sunDir.clone().normalize(), turbidity: S.turbidity ?? L.turbidity ?? 3, overcast: S.clouds ?? L.overcast ?? 0 };
  const key = JSON.stringify(params, (k, v) => (typeof v === 'number' ? +v.toFixed(4) : v));
  if (cache.has(key)) return cache.get(key);

  const data = studio ? studioSky(lux) : physicalSky(params);
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  tex.userData.vray = true;
  tex.dispose = () => {}; // cached: the viewer's setSky() disposes the previous environment, which would drop it
  cache.set(key, tex);
  while (cache.size > 4) { const [oldKey, old] = cache.entries().next().value; cache.delete(oldKey); THREE.Texture.prototype.dispose.call(old); }
  return tex;
}

/** environmentIntensity that brings an HDRI to the preset's horizontal illuminance (lux). */
export function hdriIntensity(tex, lux) {
  const img = tex?.image;
  if (!img?.data || !lux) return 1;
  const E = horizontalIlluminance(img.data, img.width, img.height, tex.flipY);
  return E > 0 ? (lux * VRAY_UNITS) / E : 1;
}

/**
 * Converts a studio light to physical units from its `userData.photometric` (lumens, lm/m, kelvin, dim), the same
 * data PROFIN Render reads. Lights without photometric data keep their values. Lengths are millimetres.
 */
export function physicalLight(l) {
  const ph = l.userData.photometric;
  if (!ph) return;
  const dim = ph.dim ?? 1;
  if (ph.kelvin) l.color.setRGB(...lampColor(ph.kelvin));
  if (l.isRectAreaLight) {
    // Lambertian one-sided emitter: radiance = lumens / (π × area)
    const A = Math.max(1e-6, (l.width * l.height) / 1e6);
    const lm = (ph.lumens || (ph.lmPerM || 0) * (Math.max(l.width, l.height) / 1000)) * dim;
    l.intensity = (lm * VRAY_UNITS) / (Math.PI * A);
  } else if (l.isSpotLight) {
    // lumens spread over the cone → candela; inverse-square falloff in millimetres (× 10⁶ per m²)
    const omega = 2 * Math.PI * (1 - Math.cos(l.angle));
    l.intensity = (((ph.lumens || 600) * dim) / omega) * VRAY_UNITS * 1e6;
    l.decay = 2;
    l.distance = 0;
  }
}

/**
 * Auto exposure like PROFIN Render's display: trimmed mean of log2 luminance (10th–90th percentile) of a float RGBA
 * image, exposed to `key`. Returns the exposure multiplier, or null for an empty image.
 */
export function meterExposure(pixels, key = 0.18, stride = 4) {
  const logs = [];
  for (let i = 0; i < pixels.length; i += 4 * stride) {
    const l = lum(pixels[i], pixels[i + 1], pixels[i + 2]);
    if (l > 1e-7 && Number.isFinite(l)) logs.push(Math.log2(l));
  }
  if (logs.length < 16) return null;
  logs.sort((a, b) => a - b);
  const lo = Math.floor(logs.length * 0.1), hi = Math.ceil(logs.length * 0.9);
  let s = 0;
  for (let i = lo; i < hi; i++) s += logs[i];
  return key / Math.pow(2, s / Math.max(1, hi - lo));
}
