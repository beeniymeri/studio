// PROFIN Render — light compile (lighting phase).
// Three.js lights + scene environment (+ PROFIN markers set by RenderStudio) → light records, environment map with
// importance-sampling CDFs, the camera background, and the light-selection distribution.
//
// API used by compile.js (keep these names):
//   compileLights(scene, { scale, lightGroupOf }) → { data, count, groupsUsed, env, background, portals, stats }
//   env = { width, height, data: Uint16Array (RGBA half floats, row 0 = straight up), marginal, conditional,
//           intensity, rotation, average }        (average = mean radiance in render units; 0 = no environment)
//   background = { mode: 0 environment | 1 colour, color: [r, g, b] }   (colour in render units)
// Equirect convention: u = atan2(dir.z, dir.x) / 2π + 0.5, v = acos(dir.y) / π (v = 0 at +Y); lookups rotate the
// direction by −rotation about Y first.
//
// Units: PHOTOMETRIC_SCALE render units per cd/m² (radiance) and per lux (irradiance); a lumen is
// PHOTOMETRIC_SCALE render power units. Lights built by RenderStudio carry `userData.photometric`:
//   { lumens | lmPerM | candela, kelvin, ies (built-in key or LM-63 text), sphere: { center, radius } (mm, world) }
// Markers (plain Object3D in the scene, see RenderStudio.buildLights):
//   userData.profinSky    = { sunDir: [x, y, z], turbidity, overcast, groundAlbedo, radius }  physical sun + sky
//   userData.profinEnv    = { lux, sunLux, radius }   scales scene.environment (HDRI / studio) to `lux` horizontal
//   userData.profinPortal = { mesh, inside: Vector3 }  window glass mesh → portal light (when the mesh is visible)

import * as THREE from 'three';
import { skyModel, renderSkyMap, kelvinToRGB } from './sky.js';
import { iesTable, IES_VEC4 } from './ies.js';

export const LIGHT_VEC4 = 8;
export const LIGHT_FLOATS = LIGHT_VEC4 * 4;
export const GLOBAL_VEC4 = 2;
export const LIGHT_TYPE = { rect: 0, disk: 1, sphere: 2, spot: 3, point: 4, sun: 5, portal: 6 };
export const GROUPS = ['Sky & environment', 'Sun', 'Ceiling lights', 'LED strips', 'Pendants & lamps', 'Appliances & screens', 'Other emissive', 'Reserved'];
/** Render units per cd/m² and per lux (1 render unit = 10 000 lx). */
export const PHOTOMETRIC_SCALE = 1e-4;
/** Lamp colours are given relative to this white (K), like a camera set to a warm-neutral white balance. */
export const LAMP_WHITE_K = 4000;
const SUN_ANGULAR_RADIUS = 0.00465; // rad (the real sun: 0.267°)
const LEGACY_SUN_LUX = 36000; // lux per unit of a DirectionalLight's intensity when no marker says otherwise
// light selection: probability ∝ power, mixed with a uniform floor so that weak lights still get samples
const SELECT_UNIFORM = 0.15;
const PORTAL_SHARE = 0.75; // of the environment's selection probability, when window portals exist
const SUN_INTERIOR_FACTOR = 0.5; // sun through windows lights only a patch of the room

/** Default light group by light kind; RenderStudio tags its lights with userData.lightGroup. */
export function defaultLightGroup(l) {
  if (Number.isInteger(l.userData?.lightGroup)) return l.userData.lightGroup;
  if (l.isDirectionalLight) return 1;
  if (l.isSpotLight) return 2;
  return 4;
}

const visibleChain = (o) => { for (let c = o; c; c = c.parent) if (!c.visible) return false; return true; };
const lumOf = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const whiteRef = kelvinToRGB(LAMP_WHITE_K);
/** Lamp colour (luminance 1) of a colour temperature, relative to the lamp white point. */
export function lampColor(K) {
  const c = kelvinToRGB(K).map((v, i) => v / whiteRef[i]);
  const l = lumOf(c);
  return c.map((v) => v / l);
}
/** Effective solid angle of a spot cone with smoothstep falloff between cosOuter and cosInner. */
function coneSolidAngle(co, ci) {
  if (co <= -1) return 4 * Math.PI;
  let s = 0;
  const N = 256;
  for (let i = 0; i < N; i++) {
    const c = co + ((i + 0.5) / N) * (1 - co);
    const t = ci > co ? Math.min(1, Math.max(0, (c - co) / (ci - co))) : 1;
    s += t * t * (3 - 2 * t);
  }
  return 2 * Math.PI * (s / N) * (1 - co);
}

export function compileLights(scene, { scale = 0.001, lightGroupOf = defaultLightGroup } = {}) {
  const S = PHOTOMETRIC_SCALE;
  const recs = []; // { r: Float32Array, power, kind }
  const portals = [];
  const groupsUsed = new Set();
  const iesList = [];
  const iesIndex = (key) => {
    const t = iesTable(key);
    if (!t) return -1;
    let i = iesList.indexOf(t);
    if (i < 0) { i = iesList.length; iesList.push(t); }
    return i;
  };
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), tp = new THREE.Vector3();
  const ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3();
  scene.updateMatrixWorld(true);

  let skyM = null, envM = null;
  const portalMarks = [];
  scene.traverse((o) => {
    const u = o.userData;
    if (!u || o.isMesh) return;
    if (u.profinSky && visibleChain(o)) skyM = u.profinSky;
    if (u.profinEnv && visibleChain(o)) envM = u.profinEnv;
    if (u.profinPortal) portalMarks.push(u.profinPortal);
  });
  const radius = skyM?.radius || envM?.radius || 5; // scene radius (m) for the sun's / sky's selection power

  scene.traverse((l) => {
    if (!l.isLight || !visibleChain(l) || !(l.intensity > 0)) return;
    if (l.isDirectionalLight && skyM) return; // the physical sky brings its own sun
    const ph = l.userData.photometric;
    const g = lightGroupOf(l);
    const col = ph?.kelvin ? lampColor(ph.kelvin) : [l.color.r, l.color.g, l.color.b];
    const r = new Float32Array(LIGHT_FLOATS);
    r[1] = g; r[2] = -1; r[3] = 0;
    let power = 0;
    l.matrixWorld.decompose(p, q, s);
    const setRad = (k) => { r[16] = col[0] * k; r[17] = col[1] * k; r[18] = col[2] * k; };
    if (ph?.sphere) {
      // a lamp bulb: sphere emitter (hit by BSDF rays, so the bulb glows and is MIS-sampled)
      const c = ph.sphere.center, rad = Math.max(0.005, ph.sphere.radius * scale);
      const lm = (ph.lumens || 0) * (ph.dim ?? 1);
      r[0] = LIGHT_TYPE.sphere;
      r[4] = c.x * scale; r[5] = c.y * scale; r[6] = c.z * scale; r[7] = rad;
      const A = 4 * Math.PI * rad * rad;
      setRad((lm * S) / (Math.PI * A)); r[19] = A;
      r[20] = 0; r[21] = -1; r[22] = 0;
      power = lm * S;
    } else if (l.isRectAreaLight) {
      ax.set(1, 0, 0).applyQuaternion(q); ay.set(0, 1, 0).applyQuaternion(q); az.set(0, 0, -1).applyQuaternion(q);
      const hw = l.width * s.x * 0.5 * scale, hh = l.height * s.y * 0.5 * scale;
      const A = 4 * hw * hh;
      r[0] = LIGHT_TYPE.rect;
      r[4] = p.x * scale; r[5] = p.y * scale; r[6] = p.z * scale; r[7] = Math.max(hw, hh);
      r[8] = ax.x * hw; r[9] = ax.y * hw; r[10] = ax.z * hw;
      r[12] = ay.x * hh; r[13] = ay.y * hh; r[14] = ay.z * hh;
      let L;
      if (ph && (ph.lumens || ph.lmPerM)) {
        const lm = (ph.lumens || ph.lmPerM * 2 * Math.max(hw, hh)) * (ph.dim ?? 1);
        L = (lm * S) / (Math.PI * A); // Lambertian, one-sided
      } else L = l.intensity; // legacy: intensity = radiance in render units
      setRad(L); r[19] = A;
      r[20] = az.x; r[21] = az.y; r[22] = az.z;
      power = Math.PI * L * A * lumOf(col);
    } else if (l.isSpotLight || l.isPointLight) {
      const rad = Math.max(0, (l.radius || 0) * scale);
      r[4] = p.x * scale; r[5] = p.y * scale; r[6] = p.z * scale;
      if (l.isSpotLight) {
        l.target.getWorldPosition(tp);
        az.subVectors(tp, p).normalize();
        ax.set(Math.abs(az.x) > 0.9 ? 0 : 1, Math.abs(az.x) > 0.9 ? 1 : 0, 0).cross(az).normalize();
        ay.crossVectors(az, ax);
        if (ph?.uAxis) { ax.copy(ph.uAxis).addScaledVector(az, -ph.uAxis.dot(az)).normalize(); ay.crossVectors(az, ax); }
        r[11] = Math.cos(l.angle); r[15] = Math.cos(l.angle * (1 - (l.penumbra || 0)));
      } else { az.set(0, -1, 0); ax.set(1, 0, 0); ay.set(0, 0, 1); r[11] = -1; r[15] = -1; }
      r[8] = ax.x; r[9] = ax.y; r[10] = ax.z;
      r[12] = ay.x; r[13] = ay.y; r[14] = ay.z;
      r[20] = az.x; r[21] = az.y; r[22] = az.z;
      const ies = ph?.ies ? iesIndex(ph.ies) : -1;
      if (ies >= 0) {
        // photometric web on a small disk emitter (visible lens, MIS): row 4 = colour × lumens; I(ω) = row4 × table(ω)
        const lm = (ph.lumens || 600) * (ph.dim ?? 1);
        const dr = Math.max(rad, 0.02);
        r[0] = LIGHT_TYPE.disk; r[2] = ies; r[7] = dr; r[11] = -1; r[15] = -1;
        setRad(lm * S); r[19] = Math.PI * dr * dr;
        power = lm * S;
      } else {
        r[0] = l.isSpotLight ? LIGHT_TYPE.spot : LIGHT_TYPE.point;
        r[7] = rad;
        const omega = l.isSpotLight ? coneSolidAngle(r[11], r[15]) : 4 * Math.PI;
        let I; // candela × scale on the axis
        if (ph?.candela) I = ph.candela * (ph.dim ?? 1) * S;
        else if (ph?.lumens) I = (ph.lumens * (ph.dim ?? 1) * S) / omega;
        else I = l.intensity * S; // three.js: intensity in candela
        setRad(I); r[19] = Math.PI * rad * rad;
        power = I * omega * lumOf(col);
      }
    } else if (l.isDirectionalLight) {
      l.target.getWorldPosition(tp);
      az.subVectors(p, tp).normalize(); // towards the sun
      const E = l.intensity * (envM?.sunLux ? envM.sunLux / 2.2 : LEGACY_SUN_LUX) * S;
      pushSun(r, [az.x, az.y, az.z], [l.color.r, l.color.g, l.color.b], E, SUN_ANGULAR_RADIUS);
      power = -E; // resolved below (needs the portals)
    } else return; // hemisphere / ambient lights are not physical: ignored
    recs.push({ r, power, kind: r[0] });
    groupsUsed.add(g);
  });

  // ---- environment: physical sky, or the scene's environment map (scaled to the preset's illuminance)
  let env, background;
  const bg = scene.background;
  if (skyM) {
    const { env: e, model } = skyEnvironment(skyM);
    env = e;
    if (model.sun.illuminance > 0) {
      const r = new Float32Array(LIGHT_FLOATS);
      r[1] = 1; r[2] = -1;
      const E = model.sun.illuminance * S;
      pushSun(r, model.sun.dir, model.sun.color, E, model.sun.angularRadius);
      recs.push({ r, power: -E, kind: LIGHT_TYPE.sun });
      groupsUsed.add(1);
    }
    background = bg && bg.isColor ? { mode: 1, color: [bg.r, bg.g, bg.b].map((v) => v * env.average) } : { mode: 0, color: [0, 0, 0] };
  } else {
    env = mapEnvironment(scene, envM);
    const k = envM?.lux ? (envM.lux * S) / Math.PI : 1; // a white backdrop lit like the environment
    background = bg && bg.isColor ? { mode: 1, color: [bg.r * k, bg.g * k, bg.b * k] } : { mode: 0, color: [0, 0, 0] };
  }
  const envOn = env.average > 0;
  if (envOn) groupsUsed.add(0);

  // ---- window portals (only while their glass is visible, i.e. the wall is not cut away)
  const box = new THREE.Box3(), c = new THREE.Vector3(), e = new THREE.Vector3();
  const axes = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  if (envOn) for (const pm of portalMarks) {
    const m = pm.mesh;
    if (portals.length >= 64) break; // MAX_PORTALS in lights.wgsl
    if (!m?.geometry || !m.parent || !visibleChain(m)) continue;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    box.copy(m.geometry.boundingBox);
    box.getCenter(c); box.getSize(e).multiplyScalar(0.5);
    c.applyMatrix4(m.matrixWorld);
    m.matrixWorld.extractBasis(axes[0], axes[1], axes[2]);
    const ext = axes.map((a, i) => a.clone().multiplyScalar(e.getComponent(i) * scale));
    const order = [0, 1, 2].sort((a, b) => ext[a].length() - ext[b].length());
    const n = ext[order[0]].clone().normalize(), U = ext[order[1]], V = ext[order[2]];
    const A = 4 * U.length() * V.length();
    if (!(A > 1e-4)) continue;
    const pos = c.clone().multiplyScalar(scale);
    if (pm.inside) { const toIn = pm.inside.clone().multiplyScalar(scale).sub(pos); if (toIn.dot(n) < 0) n.negate(); }
    const r = new Float32Array(LIGHT_FLOATS);
    r[0] = LIGHT_TYPE.portal; r[1] = 0; r[2] = -1; r[3] = 0;
    r[4] = pos.x; r[5] = pos.y; r[6] = pos.z; r[7] = Math.max(U.length(), V.length());
    r[8] = U.x; r[9] = U.y; r[10] = U.z; r[12] = V.x; r[13] = V.y; r[14] = V.z;
    r[16] = 1; r[17] = 1; r[18] = 1; r[19] = A;
    r[20] = n.x; r[21] = n.y; r[22] = n.z;
    portals.push({ r, area: A, n });
  }

  // ---- selection powers: sun and sky through the windows when there are portals, else over the scene's disc
  const portalArea = portals.reduce((a, x) => a + x.area, 0);
  for (const x of recs) {
    if (x.power >= 0) continue;
    const E = -x.power, d = [x.r[20], x.r[21], x.r[22]];
    if (portals.length) x.power = E * SUN_INTERIOR_FACTOR * portals.reduce((a, pt) => a + pt.area * Math.max(0, -(d[0] * pt.n.x + d[1] * pt.n.y + d[2] * pt.n.z)), 0);
    else x.power = E * Math.PI * radius * radius;
  }
  const envPower = envOn ? Math.PI * env.average * (portals.length ? portalArea : Math.PI * radius * radius) : 0;
  const all = [...portals.map((pt) => ({ r: pt.r, power: envPower * PORTAL_SHARE * (pt.area / portalArea), kind: LIGHT_TYPE.portal })), ...recs];
  const envBase = envOn ? envPower * (portals.length ? 1 - PORTAL_SHARE : 1) : 0;
  const choices = all.length + (envOn ? 1 : 0);
  const total = all.reduce((a, x) => a + Math.max(0, x.power), 0) + envBase;
  const pmf = (pw) => (total > 0 ? (1 - SELECT_UNIFORM) * (Math.max(0, pw) / total) + SELECT_UNIFORM / choices : 1 / choices);
  let cdf = 0;
  for (const x of all) { x.r[24] = pmf(x.power); cdf += x.r[24]; x.r[25] = cdf; x.r[26] = x.power; }
  const envPmf = envOn ? pmf(envBase) : 0;
  const norm = cdf + envPmf;
  for (const x of all) { x.r[24] /= norm; x.r[25] /= norm; }
  if (!envOn && all.length) all[all.length - 1].r[25] = 1;

  const count = all.length;
  const iesBase = count * LIGHT_VEC4 + GLOBAL_VEC4;
  const data = new Float32Array(Math.max(1, (iesBase + iesList.length * IES_VEC4) * 4));
  all.forEach((x, i) => data.set(x.r, i * LIGHT_FLOATS));
  const G = count * LIGHT_FLOATS;
  data[G] = envPmf / (norm || 1); data[G + 1] = portals.length; data[G + 2] = iesBase; data[G + 3] = iesList.length;
  iesList.forEach((t, i) => data.set(t, (iesBase + i * IES_VEC4) * 4));
  return {
    data, count, groupsUsed, env, background, portals: portals.length,
    stats: { lights: count, portals: portals.length, ies: iesList.length, envPmf: data[G], selection: all.map((x) => +x.r[24].toFixed(4)) },
  };
}

function pushSun(r, dir, color, E, a) {
  const k = E / (Math.PI * Math.sin(a) ** 2); // irradiance → disk radiance
  r[0] = LIGHT_TYPE.sun;
  r[16] = color[0] * k; r[17] = color[1] * k; r[18] = color[2] * k; r[19] = 0;
  r[20] = dir[0]; r[21] = dir[1]; r[22] = dir[2]; r[23] = a;
}

// ---------------------------------------------------------------- half floats
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
export function toHalf(v) {
  f32[0] = v;
  const x = u32[0];
  const sign = (x >>> 16) & 0x8000, exp = (x >>> 23) & 0xff;
  let m = x & 0x7fffff;
  if (exp === 0xff) return sign | 0x7bff;
  const e = exp - 112; // rebias 127 → 15
  if (e >= 31) return sign | 0x7bff; // clamp to the largest half (no infinities in the map)
  if (e <= 0) {
    if (e < -10) return sign;
    m = (m | 0x800000) >> (1 - e);
    return sign | ((m + 0x1000) >> 13);
  }
  const h = ((e << 10) | (m >> 13)) + ((m >> 12) & 1); // round; a carry into the exponent is correct
  return sign | Math.min(h, 0x7bff);
}
export function fromHalf(h) {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
  if (e === 0) return s * m * 2 ** -24;
  if (e === 31) return m ? NaN : s * Infinity;
  return s * (1 + m / 1024) * 2 ** (e - 15);
}

// ---------------------------------------------------------------- environment maps
/** Marginal / conditional CDFs (rows weighted by sin θ), mean luminance and upper-hemisphere horizontal illuminance. */
function buildCDF(half, W, H) {
  const conditional = new Float32Array(W * H), marginal = new Float32Array(H);
  let total = 0, lumSum = 0, wSum = 0, Eh = 0;
  for (let y = 0; y < H; y++) {
    const th = (Math.PI * (y + 0.5)) / H, st = Math.sin(th), ct = Math.cos(th);
    let row = 0;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const L = 0.2126 * fromHalf(half[i]) + 0.7152 * fromHalf(half[i + 1]) + 0.0722 * fromHalf(half[i + 2]);
      row += L * st;
      conditional[y * W + x] = row;
    }
    for (let x = 0; x < W; x++) conditional[y * W + x] = row > 0 ? conditional[y * W + x] / row : (x + 1) / W;
    conditional[y * W + W - 1] = 1;
    lumSum += row; wSum += st * W;
    if (ct > 0) Eh += (row / W) * ct * (Math.PI / H) * 2 * Math.PI;
    total += row;
    marginal[y] = total;
  }
  for (let y = 0; y < H; y++) marginal[y] = total > 0 ? marginal[y] / total : (y + 1) / H;
  marginal[H - 1] = 1;
  return { marginal, conditional, mean: wSum ? lumSum / wSum : 0, Eh };
}

const envCache = new Map(); // key → env (so the engine keeps the uploaded texture when only lights change)
const cached = (key, make) => {
  if (envCache.has(key)) { const v = envCache.get(key); envCache.delete(key); envCache.set(key, v); return v; }
  const v = make();
  envCache.set(key, v);
  while (envCache.size > 6) envCache.delete(envCache.keys().next().value);
  return v;
};

function skyEnvironment(m) {
  const params = { sunDir: m.sunDir, turbidity: m.turbidity ?? 3, overcast: m.overcast ?? 0, groundAlbedo: m.groundAlbedo ?? 0.2 };
  const model = skyModel(params);
  const key = 'sky|' + JSON.stringify(params, (k, v) => (typeof v === 'number' ? +v.toFixed(5) : v));
  const env = cached(key, () => {
    const map = renderSkyMap(model, 512, 256);
    const W = map.width, H = map.height, norm = map.average > 0 ? 1 / map.average : 1;
    const half = new Uint16Array(W * H * 4);
    for (let i = 0, n = W * H; i < n; i++) {
      half[i * 4] = toHalf(map.data[i * 3] * norm); half[i * 4 + 1] = toHalf(map.data[i * 3 + 1] * norm);
      half[i * 4 + 2] = toHalf(map.data[i * 3 + 2] * norm); half[i * 4 + 3] = 0x3c00;
    }
    const cdf = buildCDF(half, W, H);
    const intensity = map.average * PHOTOMETRIC_SCALE;
    return { width: W, height: H, data: half, marginal: cdf.marginal, conditional: cdf.conditional, intensity, rotation: 0, average: cdf.mean * intensity, illuminance: model.globalIlluminance };
  });
  return { env, model };
}

function mapEnvironment(scene, envM) {
  const tex = scene.environment;
  const userIntensity = scene.environmentIntensity ?? 1;
  const rotation = scene.environmentRotation?.y || 0;
  const img = tex?.image;
  const usable = img?.data && img.width && img.height && tex.mapping === THREE.EquirectangularReflectionMapping;
  const key = `map|${usable ? tex.uuid + '|' + tex.version : 'grey'}`;
  const base = cached(key, () => {
    let W = 1, H = 1, half;
    if (usable) {
      W = img.width; H = img.height;
      const src = img.data, isHalf = src instanceof Uint16Array;
      const ch = src.length / (W * H);
      half = new Uint16Array(W * H * 4);
      const flip = !tex.flipY; // our row 0 is straight up
      for (let y = 0; y < H; y++) {
        const sy = flip ? H - 1 - y : y;
        for (let x = 0; x < W; x++) {
          const si = (sy * W + x) * ch, di = (y * W + x) * 4;
          for (let k = 0; k < 3; k++) {
            const v = k < ch ? src[si + k] : 0;
            half[di + k] = isHalf ? (v & 0x8000 ? 0 : v) : toHalf(Math.max(0, v));
          }
          half[di + 3] = 0x3c00;
        }
      }
    } else half = new Uint16Array([toHalf(0.5), toHalf(0.5), toHalf(0.5), 0x3c00]); // no usable map: uniform grey
    const cdf = buildCDF(half, W, H);
    return { width: W, height: H, data: half, marginal: cdf.marginal, conditional: cdf.conditional, mean: cdf.mean, Eh: cdf.Eh };
  });
  // scale: to the preset's horizontal illuminance (photometric), else the map's own values as render units
  const k = envM?.lux && base.Eh > 0 ? (envM.lux * PHOTOMETRIC_SCALE) / base.Eh : 1;
  const intensity = k * userIntensity;
  const key2 = `${key}|${intensity.toPrecision(6)}|${rotation.toFixed(5)}`;
  return cached(key2, () => ({ ...base, intensity, rotation, average: base.mean * intensity }));
}
