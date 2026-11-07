// Import of manufacturers' 3D models (team I, "free design" round): glTF/GLB, OBJ (+MTL and textures
// dropped together), DAE (Collada), STL and FBX, read with the official three.js loaders of the loaded
// version. File menu, drag-and-drop onto the viewport and a "My models" place in the Add library.
//
// Data model (contract in docs/FREE_DESIGN.md, Team I):
//   - def.kind 'model': one definition per imported model, copies share it. The definition only holds a
//     small spec (units, up axis, part materials); the mesh data lives in the project ASSET STORE
//     (model.assets, saved with the project file, never in undo snapshots; autosaved to IndexedDB).
//   - asset { id, type: 'mesh', name, hash, tris, box, parts: [{ name, pos, nor, uv, idx, i32, color, … }] }
//     with base64 typed arrays in FILE coordinates.
//   - prims: one { t: 'mesh' } prim per part (drawn through a wrapper on viewer.primObject, no viewer.js
//     change) plus { t: 'box', proxy: true } boxes so plans/elevations show the model outline.
// The mesh is converted at build time: file units → mm, Y-up → Z-up, standing on the floor, its footprint
// starting at the origin like every other PROFIN item. Parts get the closest PROFIN material and can be
// repainted with the Paint tool.

import * as THREE from 'three';
import { REGISTRY, register } from '../core/registry.js';
import { BOARDS, FINISHES, BASE_COLOURS, appearance, materialName } from '../core/materials.js';
import { getLang } from '../ui/i18n.js';
import { uid } from '../core/model.js';
import { registerLOD } from '../view/batching.js';

const HAS_DOM = typeof document !== 'undefined';
const DEG = Math.PI / 180;
const r1 = (v) => Math.round(v * 10) / 10;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Translate a module string, with {placeholders}. */
export const tx = (s, vars = {}) => (getLang() === 'sq' ? REGISTRY.sq[s] ?? s : s).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
export const fmtLen = (mm) => (Math.abs(mm) < 1000 ? `${Math.round(mm)} mm` : `${(mm / 1000).toFixed(2)} m`);

export const UNIT_MM = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };
export const UNIT_NAMES = { mm: 'Millimetres', cm: 'Centimetres', m: 'Metres', in: 'Inches', ft: 'Feet' };
export const TRI_LIMIT = 300000; // warn and offer simplification above this
export const TRI_TARGET = 120000;
/** Level of detail (roadmap item 26): a model above LOD_MIN triangles is drawn in the viewport with about a quarter
 * of them (same clustering as on import); renders swap the full mesh back in (js/view/batching.js renderDetail). */
export const LOD_MIN = 30000;
const MODEL_EXT = ['glb', 'gltf', 'fbx', 'dae', 'obj', 'stl'];
export const ext = (name) => String(name || '').toLowerCase().split('.').pop();

// ================================================================ asset store helpers
export function b64(arr) {
  const u8 = arr instanceof Uint8Array ? arr : new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unb64(str, T = Uint8Array) {
  const s = atob(str), u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return T === Uint8Array ? u8 : new T(u8.buffer);
}
/** FNV-1a over typed arrays: same content → same asset (re-importing a file re-uses its definition). */
export function hashArrays(arrs) {
  let h = 0x811c9dc5;
  for (const a of arrs) {
    if (!a) continue;
    const u8 = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), step = Math.max(1, Math.floor(u8.length / 400000));
    for (let i = 0; i < u8.length; i += step) { h ^= u8[i]; h = Math.imul(h, 0x01000193) >>> 0; }
    h ^= u8.length; h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

// IndexedDB: autosaved assets ('assets') and the cross-project "My models" library ('models')
let dbp = null;
function db() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return (dbp ||= new Promise((res) => {
    try {
      const r = indexedDB.open('profin-assets', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('assets'); r.result.createObjectStore('models'); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch { res(null); }
  }));
}
async function idb(store, mode, fn) {
  const d = await db();
  if (!d) return null;
  return new Promise((res) => {
    try {
      const tx = d.transaction(store, mode), q = fn(tx.objectStore(store));
      tx.oncomplete = () => res(q?.result ?? null);
      tx.onerror = tx.onabort = () => res(null);
    } catch { res(null); }
  });
}
export const idbPut = (store, key, val) => idb(store, 'readwrite', (s) => s.put(val, key));
export const idbGet = (store, key) => idb(store, 'readonly', (s) => s.get(key));
export const idbDel = (store, key) => idb(store, 'readwrite', (s) => s.delete(key));
const idbAll = (store) => idb(store, 'readonly', (s) => s.getAll());

/** Add an asset to the project's store (and to the autosave database). */
export function putAsset(model, asset) {
  model.assets ||= new Map();
  asset.created ||= Date.now();
  model.assets.set(asset.id, asset);
  idbPut('assets', asset.id, asset);
  return asset;
}

let APP = null; // the running app (set on start); prims look their assets up here
const assetOf = (id) => APP?.model?.assets?.get(id) || null;

// ================================================================ materials: closest PROFIN look
function hexRGB(hex) { const n = parseInt(String(hex || '#cccccc').replace('#', '').slice(0, 6), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function lab(hex) {
  const lin = hexRGB(hex).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const X = (0.4124 * lin[0] + 0.3576 * lin[1] + 0.1805 * lin[2]) / 0.95047, Y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2], Z = (0.0193 * lin[0] + 0.1192 * lin[1] + 0.9505 * lin[2]) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
const dE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
let LOOKS = null;
function looks() {
  if (LOOKS) return LOOKS;
  const out = [];
  const add = (key, a, kind) => out.push({ key, kind, lab: lab(a.color), rough: a.roughness ?? 0.6, metal: a.metalness ?? 0, name: `${a.name || ''} ${key}`.toLowerCase(), tex: a.tex || '' });
  for (const b of [...BASE_COLOURS, ...BOARDS]) add(b.code, b, b.group === 'Glass' ? 'glass' : 'board');
  for (const [k, f] of Object.entries(FINISHES)) {
    if (['Walls', 'Floors', 'Lights'].includes(f.group) || ['A-ZONE', 'A-DISPLAY', 'S-DRAIN', 'D-SOIL'].includes(k)) continue;
    add(k, f, f.group === 'Metals' || (f.metalness ?? 0) > 0.5 ? 'metal' : 'finish');
  }
  return (LOOKS = out);
}
const KEYWORDS = [
  [/chrome|chrom/, 'M-CHROME'], [/brass|messing/, 'M-BRASS'], [/copper/, 'M-COPPER'], [/bronze/, 'M-BRONZE'], [/gold/, 'M-GOLD'],
  [/stainless|inox|steel|metal/, 'A-STEEL'], [/alu/, 'M-ALU'], [/walnut/, 'F-WALNUT'], [/oak|wood|timber|holz|dru/, 'D-WOOD'],
  [/leather|leder|lekur/, 'D-LEATHER'], [/fabric|cloth|textile|velvet|linen|stof|cushion|pillow/, 'D-FABRIC'], [/marble|marmor/, 'W-MARBLE'],
  [/granite/, 'W-GRANITE'], [/concrete|beton/, 'W-CONCRETE'], [/ceramic|porcelain|keram/, 'D-CERAMIC'], [/plastic|rubber|gasket/, 'P-BLACK'],
  [/frost/, 'G-FROST'], [/glass|glas|xham/, 'G-CLEAR'],
];
/**
 * Closest PROFIN material for an imported material: { color '#hex', rough, metal, opacity, transmission,
 * emissive, name }. Keywords in the material name win (chrome, oak, fabric…); otherwise the nearest library
 * colour of the same kind (metal / glass / other). A colour far from every library look keeps its own hex.
 */
export function closestLook(m) {
  const name = String(m.name || '').toLowerCase();
  const L = lab(m.color), metal = m.metal ?? 0, rough = m.rough ?? 0.6;
  const glass = (m.transmission ?? 0) > 0.3 || (m.opacity ?? 1) < 0.6;
  if (m.emissive) return 'L-WARM';
  for (const [re, key] of KEYWORDS) if (re.test(name)) {
    if (key.startsWith('G-') && !glass && L[0] < 35) return 'A-GLASS'; // opaque dark "glass": an appliance door / ceramic hob
    if (key.startsWith('G-') || key === 'D-FABRIC' || key === 'D-LEATHER' || key.startsWith('M-') || key === 'A-STEEL') {
      if (key === 'D-FABRIC' || key === 'D-LEATHER') { const own = appearance(key); if (dE(L, lab(own.color)) > 30) return toHex(m.color); }
      return key;
    }
    // wood/stone/ceramic: the nearest look of that family
    const fam = looks().filter((x) => (key === 'D-WOOD' ? x.tex === 'wood' : key === 'P-BLACK' ? x.key.startsWith('P-') : x.key === key || x.tex === appearance(key).tex));
    return best(fam, L, rough, 0)?.key || key;
  }
  const kind = glass ? 'glass' : metal > 0.5 ? 'metal' : null;
  const pool = looks().filter((x) => (kind ? x.kind === kind : x.kind !== 'glass' && x.kind !== 'metal'));
  const b = best(pool, L, rough, metal);
  if (!b) return toHex(m.color);
  if (!kind && dE(L, b.lab) > 22) return toHex(m.color); // nothing close: keep the colour itself
  return b.key;
}
function best(pool, L, rough, metal) {
  let bk = null, bs = Infinity;
  for (const x of pool) { const s = dE(L, x.lab) + 25 * Math.abs(rough - x.rough) + 40 * Math.abs(metal - x.metal); if (s < bs) { bs = s; bk = x; } }
  return bk;
}
const toHex = (c) => `#${String(c || '#cccccc').replace('#', '').slice(0, 6).toUpperCase().padStart(6, '0')}`;

// ================================================================ units & up axis
/**
 * Unit guess from the largest dimension D (file units). glTF/DAE declare metres; OBJ/STL/FBX are unitless.
 * Plausible furniture/decor sizes are 30 mm … 8 m. Returns { unit, ambiguous, cands }.
 */
export function guessUnits(fmt, D) {
  const ok = (u) => { const r = D * UNIT_MM[u]; return r >= 30 && r <= 8000; };
  const cands = ['mm', 'cm', 'm'].filter(ok);
  if (['glb', 'gltf', 'dae'].includes(fmt) && ok('m')) return { unit: 'm', ambiguous: false, cands: ['m'] };
  if (cands.length === 1) return { unit: cands[0], ambiguous: false, cands };
  const near = (u) => Math.abs(Math.log((D * UNIT_MM[u]) / 900));
  if (!cands.length) { const u = ['mm', 'cm', 'm'].sort((a, b) => near(a) - near(b))[0]; return { unit: u, ambiguous: true, cands: [u, ...['mm', 'cm', 'm'].filter((x) => x !== u)].slice(0, 2) }; }
  const prior = { stl: 'mm', fbx: 'cm' }[fmt];
  const unit = cands.includes(prior) ? prior : [...cands].sort((a, b) => near(a) - near(b))[0];
  return { unit, ambiguous: true, cands: [unit, ...cands.filter((u) => u !== unit)] };
}

/** File coordinates → definition-local mm: p' = off + R(up)·(S ⊙ p). */
export function modelFrame(spec) {
  const u = (UNIT_MM[spec.unit] || 1) * (spec.k || 1);
  const ks = spec.ks || [1, 1, 1];
  const [x0, y0, z0, x1, y1, z1] = spec.box;
  // Y-up (x, y, z) → Z-up (x, −z, y): a rotation of +90° about X
  const mn = spec.up === 'y' ? [x0, -z1, y0] : [x0, y0, z0], mx = spec.up === 'y' ? [x1, -z0, y1] : [x1, y1, z1];
  const s = [u * ks[0], u * ks[1], u * ks[2]];
  const size = [0, 1, 2].map((i) => (mx[i] - mn[i]) * s[i]);
  const mir = spec.mirror ? -1 : 1;
  const off = [mir < 0 ? mx[0] * s[0] : -mn[0] * s[0], -mn[1] * s[1], -mn[2] * s[2] - (spec.drop || 0)]; // drop: sits into the surface (sinks, hobs)
  return { s: [s[0] * mir, s[1], s[2]], off, size };
}
function localBox(spec, F, b) { // a file-coords box → local min/size
  const [x0, y0, z0, x1, y1, z1] = b;
  const mn = spec.up === 'y' ? [x0, -z1, y0] : [x0, y0, z0], mx = spec.up === 'y' ? [x1, -z0, y1] : [x1, y1, z1];
  const a = mn.map((v, i) => F.off[i] + v * F.s[i]), c = mx.map((v, i) => F.off[i] + v * F.s[i]);
  const min = [0, 1, 2].map((i) => Math.min(a[i], c[i]));
  return { min, size: [0, 1, 2].map((i) => Math.max(0.5, Math.abs(c[i] - a[i]))) };
}

// ================================================================ def kind 'model'
function buildModel(def) {
  const S = def.spec, F = modelFrame(S), tag = S.tag || 'Accessories';
  const prims = [];
  const proxyEach = S.parts.length <= 12;
  S.parts.forEach((p, i) => {
    const look = S.look === 'original' && !p.own;
    prims.push({ t: 'mesh', asset: S.asset, part: i, code: `M${i + 1}`, label: p.name || `Part ${i + 1}`, role: 'Model', tag, mat: p.mat, orig: look, s: F.s, off: F.off, up: S.up, glass: appearance(p.mat).transmission > 0 });
    if (proxyEach && p.box) prims.push({ t: 'box', proxy: true, code: `M${i + 1}-BOX`, label: p.name || `Part ${i + 1}`, role: 'Model', tag, ...localBox(S, F, p.box), mat: p.mat });
  });
  const dz = S.drop || 0;
  if (!proxyEach) prims.push({ t: 'box', proxy: true, code: 'MODEL-BOX', label: def.label, role: 'Model', tag, min: [0, 0, -dz], size: F.size, mat: S.parts[0]?.mat });
  return { prims, movers: [], parts: [], hardware: [{ code: 'MODEL', name: def.label || S.src || 'Model', qty: 1, unit: 'pcs' }], bbox: { min: [0, 0, -dz], max: [F.size[0], F.size[1], F.size[2] - dz] }, name: def.label };
}
register.defKind('model', {
  build: (def) => buildModel(def),
  describe: (def) => { const F = modelFrame(def.spec); return `${tx('Model')} ${F.size.map((v) => Math.round(v)).join('×')}${def.spec.tris ? ` · ${fmtTris(def.spec.tris)}` : ''}`; },
  placement: (def) => ({ place: def.spec.place || 'floor', mountZ: def.spec.mountZ ?? 1450 }),
  cutouts: (def) => (def.spec.cut ? [def.spec.cut] : null), // worktop cut-out of a sink / hob model (product-models.js)
  // team T hooks (js/modules/mirror-scale.js): scale per local axis, mirror about local X
  scale: (def, k) => { const s = JSON.parse(JSON.stringify(def.spec)); const ks = s.ks || [1, 1, 1]; s.ks = ks.map((v, i) => r1000(v * (s.up === 'y' ? [k[0], k[2], k[1]][i] : k[i]))); return s; },
  mirror: (def, axis) => (axis === 'x' ? { ...JSON.parse(JSON.stringify(def.spec)), mirror: !def.spec.mirror } : null),
});
const r1000 = (v) => Math.round(v * 1000) / 1000;
export const fmtTris = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : n >= 1000 ? `${Math.round(n / 1000)} k` : `${n}`) + ' ' + tx('triangles');

// ================================================================ decoded geometry (per asset, shared by every copy)
const DECODED = new Map();
function decoded(asset) {
  let d = DECODED.get(asset.id);
  if (d) return d;
  d = { parts: [], mGeo: new Map(), edges: new Map(), mats: new Map() };
  for (const p of asset.parts) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(unb64(p.pos, Float32Array), 3));
    if (p.nor) g.setAttribute('normal', new THREE.BufferAttribute(unb64(p.nor, Float32Array), 3));
    if (p.uv) g.setAttribute('uv', new THREE.BufferAttribute(unb64(p.uv, Float32Array), 2));
    if (p.idx) g.setIndex(new THREE.BufferAttribute(unb64(p.idx, p.i32 ? Uint32Array : Uint16Array), 1));
    if (!p.nor) g.computeVertexNormals();
    g.computeBoundingBox(); g.computeBoundingSphere();
    d.parts.push(g);
  }
  DECODED.set(asset.id, d);
  return d;
}
/** The light viewport copy of a heavy model's parts (null when the model is light enough). */
const LITE = new Map();
export function decodedLite(asset) {
  if (!(asset.tris > LOD_MIN)) return null;
  let d = LITE.get(asset.id);
  if (d) return d;
  const full = decoded(asset);
  const parts = full.parts.map((g) => ({ pos: g.attributes.position.array, nor: g.attributes.normal.array, uv: g.attributes.uv?.array || null, idx: g.index ? g.index.array : Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i) }));
  const lite = simplifyParts(parts, Math.max(LOD_MIN / 2, Math.round(asset.tris / 4)));
  d = { parts: [], mGeo: new Map(), edges: new Map(), mats: full.mats, tris: 0 };
  for (const p of lite) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(p.nor, 3));
    if (p.uv) g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2));
    g.setIndex(new THREE.BufferAttribute(p.idx, 1));
    g.computeBoundingBox(); g.computeBoundingSphere();
    d.parts.push(g); d.tris += p.idx.length / 3;
  }
  LITE.set(asset.id, d);
  return d;
}
/** Geometry with box-projected UVs in metres (PROFIN textures are at real scale); shares position/normal/index. */
function metreGeo(d, i, s, up) {
  const key = `${i}|${s.join(',')}|${up}`;
  let g = d.mGeo.get(key);
  if (g) return g;
  const src = d.parts[i], P = src.attributes.position, N = src.attributes.normal, n = P.count;
  const uv = new Float32Array(n * 2);
  for (let v = 0; v < n; v++) {
    let x = P.getX(v) * s[0], y = P.getY(v) * s[1], z = P.getZ(v) * s[2];
    let nx = N.getX(v), ny = N.getY(v), nz = N.getZ(v);
    if (up === 'y') { [y, z] = [-z, y]; [ny, nz] = [-nz, ny]; }
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    if (az >= ax && az >= ay) { uv[v * 2] = x / 1000; uv[v * 2 + 1] = y / 1000; } else if (ax >= ay) { uv[v * 2] = y / 1000; uv[v * 2 + 1] = z / 1000; } else { uv[v * 2] = x / 1000; uv[v * 2 + 1] = z / 1000; }
  }
  g = new THREE.BufferGeometry();
  g.setAttribute('position', P); g.setAttribute('normal', N); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (src.index) g.setIndex(src.index);
  g.boundingBox = src.boundingBox; g.boundingSphere = src.boundingSphere;
  d.mGeo.set(key, g);
  return g;
}
const TEX = new Map();
function partTexture(asset, i) {
  const p = asset.parts[i];
  if (!p.map || !HAS_DOM) return null;
  const k = `${asset.id}|${i}`;
  let t = TEX.get(k);
  if (!t) {
    t = new THREE.TextureLoader().load(p.map, () => { if (APP?.viewer) APP.viewer.needsRender = true; });
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.flipY = p.flipY !== false;
    if (p.mapXf) { t.offset.set(p.mapXf[0], p.mapXf[1]); t.repeat.set(p.mapXf[2], p.mapXf[3]); t.rotation = p.mapXf[4] || 0; }
    t.anisotropy = 8;
    TEX.set(k, t);
  }
  return t;
}
/** The model's own material (the "Original colours" look). */
function originalMaterial(V, asset, i) {
  const p = asset.parts[i], st = V.style;
  if (st.mode !== 'shaded') return V.material(toHex(p.color));
  const d = decoded(asset), k = `${i}|${st.textures}`;
  let m = d.mats.get(k);
  if (m) return m;
  const params = { color: new THREE.Color(toHex(p.color)), roughness: p.rough ?? 0.6, metalness: p.metal ?? 0 };
  if (st.textures) { const t = partTexture(asset, i); if (t) params.map = t; }
  if (p.emissive) { params.emissive = new THREE.Color(p.emissive); params.emissiveIntensity = 1; }
  m = (p.transmission ?? 0) > 0 ? new THREE.MeshPhysicalMaterial({ ...params, transmission: p.transmission, ior: 1.5, thickness: 0 }) : new THREE.MeshStandardMaterial(params);
  if ((p.opacity ?? 1) < 1 && !p.transmission) { m.transparent = true; m.opacity = p.opacity; m.depthWrite = p.opacity > 0.6; }
  if (p.ds) m.side = THREE.DoubleSide;
  m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 1;
  d.mats.set(k, m);
  return m;
}
function edgesOf(d, i) {
  let e = d.edges.get(i);
  if (e === undefined) {
    const g = d.parts[i], tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
    e = tris <= 40000 ? new THREE.EdgesGeometry(g, 40) : null;
    d.edges.set(i, e);
  }
  return e;
}
const placeholderGeo = HAS_DOM ? new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0.5) : null;
/** viewer.primObject for { t: 'mesh' } prims. */
function meshObject(V, p) {
  const holder = new THREE.Group();
  holder.userData.tag = p.tag;
  const asset = assetOf(p.asset);
  if (!asset) { // asset not loaded (yet): a grey box keeps the item visible and selectable
    const def = [...(APP?.model.definitions.values() || [])].find((x) => x.spec?.asset === p.asset);
    const size = def ? modelFrame(def.spec).size : [300, 300, 300];
    if (p.part === 0) {
      const m = new THREE.Mesh(placeholderGeo, V.material('#bbbbbb'));
      m.scale.set(...size); m.userData.prim = p; holder.add(m);
    }
    return holder;
  }
  const d = decoded(asset), src = asset.parts[p.part];
  if (!src) return holder;
  const full = p.orig ? d.parts[p.part] : metreGeo(d, p.part, p.s.map(Math.abs), p.up);
  const dl = decodedLite(asset), lite = dl && (p.orig ? dl.parts[p.part] : metreGeo(dl, p.part, p.s.map(Math.abs), p.up));
  const geo = lite || full;
  let mat = p.orig ? originalMaterial(V, asset, p.part) : V.material(p.mat);
  if (src.ds && !p.orig) mat = V.doubleSided(mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(...p.off);
  if (p.up === 'y') mesh.rotation.x = 90 * DEG;
  mesh.scale.set(...(p.orig ? p.s : p.s.map((v) => v / Math.abs(v)).map((sg, k) => sg * Math.abs(p.s[k]))));
  mesh.castShadow = V.style.shadows && !p.glass && !(src.opacity < 0.6);
  mesh.receiveShadow = true;
  mesh.userData.prim = p;
  if (lite) registerLOD(lite, full); // renders draw the full mesh (js/view/batching.js renderDetail)
  holder.add(mesh);
  if (V.style.edges && !p.glass) {
    const eg = edgesOf(dl || d, p.part);
    if (eg) {
      const l = new THREE.LineSegments(eg, V.edgeMat());
      l.position.copy(mesh.position); l.rotation.copy(mesh.rotation); l.scale.copy(mesh.scale);
      l.userData.edge = true; l.raycast = () => {};
      holder.add(l);
    }
  }
  return holder;
}
/** Extra prim types drawn by modules of team I: t → (viewer, prim, spec) → Object3D. plan-import.js adds 'underlay'. */
export const PRIM_TYPES = { mesh: meshObject };
function patchViewer(V) {
  if (V._miPatched) return;
  V._miPatched = true;
  const base = V.primObject;
  V.primObject = function (p, spec) {
    if (p?.proxy) return null; // outline boxes are for drawings only
    const f = p && PRIM_TYPES[p.t];
    if (f) return f(this, p, spec);
    return base.call(this, p, spec);
  };
}
/** Rebuild every instance of definitions that use one of `assetIds` (or all models/underlays). */
export function refreshAssets(app, assetIds = null) {
  const V = app.viewer, M = app.model;
  for (const d of M.definitions.values()) {
    const id = d.spec?.asset;
    if (!id || (assetIds && !assetIds.includes(id))) continue;
    V.templates.delete(d.id);
    V.rebuildDefinition(d.id);
    for (const g of M.definitions.values()) if (g.kind === 'group' && g.spec.children.some((c) => c.defId === d.id)) { V.templates.delete(g.id); V.rebuildDefinition(g.id); }
  }
  V.needsRender = true;
}

// ================================================================ reading files → Object3D
const LOADERS = {};
const addon = async (path) => (LOADERS[path] ||= await import(`three/addons/${path}`));
function fileMap(files) { // basename (lower case) → blob URL, for textures / .bin / .mtl referenced by the main file
  const m = new Map();
  for (const f of files) m.set(f.name.toLowerCase(), URL.createObjectURL(f));
  return m;
}
function manager(urls) {
  const mgr = new THREE.LoadingManager();
  let pending = 0, waiters = [];
  const s0 = mgr.itemStart, e0 = mgr.itemEnd, x0 = mgr.itemError;
  const fin = () => { if (pending <= 0) { const w = waiters; waiters = []; w.forEach((r) => r()); } };
  mgr.itemStart = (u) => { pending++; s0.call(mgr, u); };
  mgr.itemEnd = (u) => { pending--; e0.call(mgr, u); fin(); };
  mgr.itemError = (u) => { pending--; x0.call(mgr, u); fin(); };
  mgr.setURLModifier((url) => {
    if (/^(data|blob):/.test(url)) return url;
    const base = decodeURIComponent(url.split(/[\\/]/).pop().split('?')[0]).toLowerCase();
    return urls.get(base) || urls.get(base.replace(/\.[^.]+$/, '.png')) || url;
  });
  mgr.idle = (ms = 8000) => new Promise((r) => { if (pending <= 0) return r(); waiters.push(r); setTimeout(r, ms); });
  return mgr;
}
async function loadObject(main, files) {
  const fmt = ext(main.name), urls = fileMap(files), mgr = manager(urls);
  try {
    let root;
    if (fmt === 'glb' || fmt === 'gltf') {
      const { GLTFLoader } = await addon('loaders/GLTFLoader.js');
      const data = fmt === 'glb' ? await main.arrayBuffer() : await main.text();
      const gltf = await new Promise((res, rej) => new GLTFLoader(mgr).parse(data, '', res, rej));
      root = gltf.scene || gltf.scenes?.[0];
    } else if (fmt === 'obj') {
      const { OBJLoader } = await addon('loaders/OBJLoader.js');
      const text = await main.text();
      const loader = new OBJLoader(mgr);
      const lib = (text.match(/^mtllib\s+(.+)$/m)?.[1] || '').trim();
      const mtlFile = files.find((f) => f.name.toLowerCase() === lib.split(/[\\/]/).pop().toLowerCase()) || files.find((f) => ext(f.name) === 'mtl');
      if (mtlFile) {
        const { MTLLoader } = await addon('loaders/MTLLoader.js');
        const mats = new MTLLoader(mgr).parse(await mtlFile.text(), '');
        mats.preload();
        loader.setMaterials(mats);
      }
      root = loader.parse(text);
    } else if (fmt === 'dae') {
      const { ColladaLoader } = await addon('loaders/ColladaLoader.js');
      root = new ColladaLoader(mgr).parse(await main.text(), '')?.scene;
    } else if (fmt === 'fbx') {
      const { FBXLoader } = await addon('loaders/FBXLoader.js');
      root = new FBXLoader(mgr).parse(await main.arrayBuffer(), '');
    } else if (fmt === 'stl') {
      const { STLLoader } = await addon('loaders/STLLoader.js');
      const g = new STLLoader().parse(await main.arrayBuffer());
      const col = g.hasColors ? '#' + new THREE.Color(g.attributes.color.getX(0), g.attributes.color.getY(0), g.attributes.color.getZ(0)).getHexString() : '#c8c8c8';
      root = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: col, roughness: 0.5, name: main.name.replace(/\.[^.]+$/, '') }));
      root.userData.stl = true;
    } else throw new Error(tx('Unsupported file type.'));
    if (!root) throw new Error(tx('The file has no 3D content.'));
    await mgr.idle();
    return root;
  } finally { setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 30000); }
}

// ================================================================ Object3D → parts (one per material)
function materialProps(m) {
  const p = { name: m.name || '', color: '#' + (m.color ? m.color.getHexString() : 'cccccc'), opacity: m.transparent ? m.opacity ?? 1 : 1 };
  if (m.isMeshStandardMaterial) { p.rough = m.roughness ?? 0.6; p.metal = m.metalness ?? 0; }
  else if (m.shininess !== undefined) { p.rough = Math.max(0.05, Math.min(1, Math.sqrt(2 / (m.shininess + 2)) * 1.6)); p.metal = 0; }
  else { p.rough = 0.7; p.metal = 0; }
  if (m.isMeshPhysicalMaterial && m.transmission > 0) p.transmission = m.transmission;
  if (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) * (m.emissiveIntensity ?? 1) > 0.3) p.emissive = '#' + m.emissive.getHexString();
  if (m.side === THREE.DoubleSide) p.ds = true;
  return p;
}
function imageData(img, max) {
  const w0 = img?.width || img?.naturalWidth, h0 = img?.height || img?.naturalHeight;
  if (!w0 || !h0 || !HAS_DOM) return null;
  const k = Math.min(1, max / Math.max(w0, h0)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, c.width, c.height);
  return { c, g };
}
function textureInfo(m, p) {
  const t = m.map, img = t?.image;
  if (!img) return;
  try {
    const big = imageData(img, 1024), small = imageData(img, 8);
    if (!big) return;
    const alpha = m.transparent || m.alphaTest > 0;
    p.map = big.c.toDataURL(alpha ? 'image/png' : 'image/jpeg', 0.86);
    p.flipY = t.flipY !== false;
    if (t.offset.x || t.offset.y || t.repeat.x !== 1 || t.repeat.y !== 1 || t.rotation) p.mapXf = [t.offset.x, t.offset.y, t.repeat.x, t.repeat.y, t.rotation];
    const px = small.g.getImageData(0, 0, small.c.width, small.c.height).data;
    const avg = [0, 0, 0];
    for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) avg[k] += px[i + k];
    const n = px.length / 4, base = hexRGB(p.color);
    p.texColor = '#' + avg.map((v, k) => Math.round(Math.min(255, (v / n) * (base[k] / 255))).toString(16).padStart(2, '0')).join('');
  } catch { /* unreadable image */ }
}
/** Walk the loaded scene: meshes are baked to file coordinates and merged per material. */
export function extractParts(root) {
  root.updateMatrixWorld(true);
  const byMat = new Map();
  const nm = new THREE.Matrix3(), v = new THREE.Vector3(), mtx = new THREE.Matrix4();
  const addMesh = (o, world) => {
    const g = o.geometry, P = g?.attributes?.position;
    if (!P) return;
    const N = g.attributes.normal, U = g.attributes.uv, I = g.index;
    const total = I ? I.count : P.count;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const ranges = Array.isArray(o.material) && g.groups.length ? g.groups : [{ start: 0, count: total, materialIndex: 0 }];
    const flip = world.determinant() < 0;
    nm.getNormalMatrix(world);
    for (const r of ranges) {
      const m = mats[r.materialIndex] || mats[0] || { name: 'Default' };
      if (m.isLineBasicMaterial || m.isPointsMaterial) continue;
      let B = byMat.get(m);
      if (!B) byMat.set(m, (B = { m, pos: [], nor: [], uv: [], idx: [], hasN: true, hasUV: false, name: m.name || o.name || '' }));
      if (!N) B.hasN = false;
      if (U) B.hasUV = true;
      const remap = new Int32Array(P.count).fill(-1);
      const start = Math.max(0, r.start), end = Math.min(total, r.start + r.count);
      const tri = [0, 0, 0];
      for (let k = start; k + 2 < end; k += 3) {
        for (let c = 0; c < 3; c++) {
          const vi = I ? I.getX(k + c) : k + c;
          if (remap[vi] < 0) {
            remap[vi] = B.pos.length / 3;
            v.fromBufferAttribute(P, vi).applyMatrix4(world); B.pos.push(v.x, v.y, v.z);
            if (N) { v.fromBufferAttribute(N, vi).applyMatrix3(nm).normalize(); B.nor.push(v.x, v.y, v.z); } else B.nor.push(0, 0, 0);
            if (U) B.uv.push(U.getX(vi), U.getY(vi)); else B.uv.push(0, 0);
          }
          tri[c] = remap[vi];
        }
        if (flip) B.idx.push(tri[0], tri[2], tri[1]); else B.idx.push(tri[0], tri[1], tri[2]);
      }
    }
  };
  root.traverse((o) => {
    if (!o.isMesh || o.visible === false) return;
    if (o.isInstancedMesh) { for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, mtx); addMesh(o, mtx.clone().premultiply(o.matrixWorld)); } return; }
    addMesh(o, o.matrixWorld);
  });
  const parts = [];
  for (const B of byMat.values()) {
    if (!B.idx.length) continue;
    const part = { pos: new Float32Array(B.pos), nor: new Float32Array(B.nor), uv: B.hasUV ? new Float32Array(B.uv) : null, idx: new Uint32Array(B.idx), props: materialProps(B.m), name: B.name };
    if (!B.hasN || root.userData.stl) creaseNormals(part, 35);
    textureInfo(B.m, part.props);
    parts.push(part);
  }
  return parts;
}
/** Smooth normals across edges flatter than `angle`, hard edges elsewhere (STL and files without normals). */
export function creaseNormals(part, angle = 35) {
  const P = part.pos, I = part.idx, nT = I.length / 3, cos = Math.cos(angle * DEG);
  // weld positions so faces sharing a corner find each other
  const key = new Map(), weld = new Int32Array(P.length / 3);
  for (let i = 0; i < P.length / 3; i++) {
    const k = `${Math.round(P[i * 3] * 1e4)},${Math.round(P[i * 3 + 1] * 1e4)},${Math.round(P[i * 3 + 2] * 1e4)}`;
    let w = key.get(k); if (w === undefined) key.set(k, (w = key.size)); weld[i] = w;
  }
  const fn = new Float32Array(nT * 3), fa = new Float32Array(nT);
  for (let t = 0; t < nT; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1;
    fn[t * 3] = x / l; fn[t * 3 + 1] = y / l; fn[t * 3 + 2] = z / l; fa[t] = l;
  }
  const faces = Array.from({ length: key.size }, () => []);
  for (let t = 0; t < nT; t++) for (let c = 0; c < 3; c++) faces[weld[I[t * 3 + c]]].push(t);
  // one output vertex per (corner, smoothing set): corners with the same welded position and normal merge
  const pos = [], nor = [], uv = [], idx = new Uint32Array(I.length), out = new Map();
  for (let t = 0; t < nT; t++) for (let c = 0; c < 3; c++) {
    const vi = I[t * 3 + c], w = weld[vi];
    let x = 0, y = 0, z = 0;
    for (const f of faces[w]) if (fn[f * 3] * fn[t * 3] + fn[f * 3 + 1] * fn[t * 3 + 1] + fn[f * 3 + 2] * fn[t * 3 + 2] >= cos) { x += fn[f * 3] * fa[f]; y += fn[f * 3 + 1] * fa[f]; z += fn[f * 3 + 2] * fa[f]; }
    const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    const u0 = part.uv ? part.uv[vi * 2] : 0, u1 = part.uv ? part.uv[vi * 2 + 1] : 0;
    const k = `${w}|${Math.round(x * 100)},${Math.round(y * 100)},${Math.round(z * 100)}|${u0},${u1}`;
    let o = out.get(k);
    if (o === undefined) { o = pos.length / 3; out.set(k, o); pos.push(P[vi * 3], P[vi * 3 + 1], P[vi * 3 + 2]); nor.push(x, y, z); uv.push(u0, u1); }
    idx[t * 3 + c] = o;
  }
  part.pos = new Float32Array(pos); part.nor = new Float32Array(nor); part.uv = part.uv ? new Float32Array(uv) : null; part.idx = idx;
  return part;
}

// ================================================================ simplification (vertex clustering)
/**
 * Fast O(n) simplification: vertices are clustered on a grid (and by normal direction, so hard edges stay
 * hard); collapsed triangles are dropped. The cell size is searched so all parts together reach ≈ target.
 */
export function simplifyParts(parts, target = TRI_TARGET) {
  const total = parts.reduce((a, p) => a + p.idx.length / 3, 0);
  if (total <= target) return parts;
  const bb = boxOf(parts), diag = Math.hypot(bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2]) || 1;
  let lo = diag / 4000, hi = diag / 20, best = null;
  for (let it = 0; it < 9; it++) {
    const c = Math.sqrt(lo * hi), res = parts.map((p) => cluster(p, c)), n = res.reduce((a, p) => a + p.idx.length / 3, 0);
    if (n > target) lo = c; else { hi = c; best = res; }
    if (n <= target && n > target * 0.8) break;
  }
  return best || parts.map((p) => cluster(p, hi));
}
function cluster(p, c) {
  const P = p.pos, N = p.nor, n = P.length / 3, map = new Map(), id = new Int32Array(n);
  const acc = [], cnt = [];
  for (let i = 0; i < n; i++) {
    const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    const nb = ax >= ay && ax >= az ? (nx > 0 ? 0 : 1) : ay >= az ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5;
    const k = `${Math.floor(P[i * 3] / c)},${Math.floor(P[i * 3 + 1] / c)},${Math.floor(P[i * 3 + 2] / c)},${nb}`;
    let q = map.get(k);
    if (q === undefined) { q = map.size; map.set(k, q); acc.push([0, 0, 0, 0, 0, 0, p.uv ? p.uv[i * 2] : 0, p.uv ? p.uv[i * 2 + 1] : 0]); cnt.push(0); }
    const a = acc[q]; a[0] += P[i * 3]; a[1] += P[i * 3 + 1]; a[2] += P[i * 3 + 2]; a[3] += nx; a[4] += ny; a[5] += nz; cnt[q]++;
    id[i] = q;
  }
  const idx = [], I = p.idx, seen = new Set();
  for (let t = 0; t < I.length; t += 3) {
    const a = id[I[t]], b = id[I[t + 1]], d = id[I[t + 2]];
    if (a === b || b === d || a === d) continue;
    const k = a < b ? (a < d ? `${a},${b < d ? b : d},${b < d ? d : b}` : `${d},${a},${b}`) : b < d ? `${b},${a < d ? a : d},${a < d ? d : a}` : `${d},${b},${a}`;
    if (seen.has(k)) continue;
    seen.add(k);
    idx.push(a, b, d);
  }
  const m = acc.length, pos = new Float32Array(m * 3), nor = new Float32Array(m * 3), uv = p.uv ? new Float32Array(m * 2) : null;
  for (let q = 0; q < m; q++) {
    const a = acc[q], k = cnt[q], l = Math.hypot(a[3], a[4], a[5]) || 1;
    pos[q * 3] = a[0] / k; pos[q * 3 + 1] = a[1] / k; pos[q * 3 + 2] = a[2] / k;
    nor[q * 3] = a[3] / l; nor[q * 3 + 1] = a[4] / l; nor[q * 3 + 2] = a[5] / l;
    if (uv) { uv[q * 2] = a[6]; uv[q * 2 + 1] = a[7]; }
  }
  return { ...p, pos, nor, uv, idx: new Uint32Array(idx) };
}
export function boxOf(parts) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const p of parts) for (let i = 0; i < p.pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = p.pos[i + k]; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; }
  return b;
}

// ================================================================ parts → asset + definition
export function makeAsset(parts, name) {
  const out = parts.map((p) => {
    const nv = p.pos.length / 3, i32 = nv > 65535, box = boxOf([p]);
    const a = { name: p.name || p.props.name, pos: b64(p.pos), nor: b64(p.nor), uv: p.uv ? b64(p.uv) : null, idx: b64(i32 ? p.idx : Uint16Array.from(p.idx)), i32, tris: p.idx.length / 3, box, ...p.props };
    delete a.texColor;
    return a;
  });
  const tris = parts.reduce((s, p) => s + p.idx.length / 3, 0);
  return { id: uid('A'), type: 'mesh', name, hash: hashArrays(parts.flatMap((p) => [p.pos, p.idx])), tris, box: boxOf(parts), parts: out };
}
const APPLIANCE = /oven|fridge|refrig|freezer|dishwash|hob|cooktop|hood|extractor|microwave|washer|washing|dryer|coffee|appliance|range|cooker|furr|frigorifer|pjatalar/i;
const WALL_ITEMS = /hood|extractor|mirror|shelf|cabinet_wall|wall_|tv\b|painting|frame|clock/i;
export function makeDef(model, asset, parts, { src = '', fmt = '', unit = 'm', up = 'y' } = {}) {
  const base = String(src || asset.name || 'Model').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 40) || 'Model';
  const spec = {
    asset: asset.id, src, fmt, unit, up, k: 1, box: asset.box, look: 'profin', tris: asset.tris,
    tag: APPLIANCE.test(base) ? 'Appliances' : 'Accessories',
    parts: parts.map((p, i) => { const look = closestLook({ ...p.props, color: p.props.texColor || p.props.color }); return { name: p.name || p.props.name || `Part ${i + 1}`, mat: look, auto: look, box: asset.parts[i].box }; }),
  };
  const F = modelFrame(spec), maxD = Math.max(...F.size);
  spec.place = WALL_ITEMS.test(base) ? 'wall' : maxD < 450 && F.size[2] < 450 ? 'surface' : 'floor';
  return { id: uid('D'), kind: 'model', code: 'MODEL', name: model.uniqueName(base), label: base, spec };
}

// ================================================================ thumbnail (rendered off-screen)
export function modelThumb(V, def, size = 64) {
  try {
    const t = V.template(def), scene = new THREE.Scene(), wrap = new THREE.Group();
    wrap.rotation.x = -Math.PI / 2;
    wrap.add(t.group.clone());
    scene.add(wrap, new THREE.HemisphereLight('#ffffff', '#8a8f96', 2.2));
    const dl = new THREE.DirectionalLight('#ffffff', 2); dl.position.set(1, 2, 1.5); scene.add(dl);
    const bb = t.data.bbox, c = new THREE.Vector3((bb.min[0] + bb.max[0]) / 2, (bb.min[2] + bb.max[2]) / 2, -(bb.min[1] + bb.max[1]) / 2);
    const r = Math.hypot(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]) / 2 || 1;
    const cam = new THREE.PerspectiveCamera(30, 1, r / 100, r * 20);
    cam.position.copy(c).add(new THREE.Vector3(1, 0.8, 1.4).normalize().multiplyScalar(r / Math.sin(15 * DEG) * 1.05)); cam.lookAt(c);
    const rt = new THREE.WebGLRenderTarget(size * 2, size * 2, { samples: 4 }), R = V.renderer, prev = R.getRenderTarget(), cc = R.getClearColor(new THREE.Color()), ca = R.getClearAlpha();
    R.setRenderTarget(rt); R.setClearColor('#ffffff', 0); R.clear(); R.render(scene, cam);
    const px = new Uint8Array(size * size * 16); R.readRenderTargetPixels(rt, 0, 0, size * 2, size * 2, px);
    R.setRenderTarget(prev); R.setClearColor(cc, ca); rt.dispose();
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const g = cv.getContext('2d'), img = g.createImageData(size, size), enc = (v) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { // 2×2 downsample, flip Y, linear → sRGB
      const o = ((size - 1 - y) * size + x) * 4, acc = [0, 0, 0, 0];
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const s = ((y * 2 + dy) * size * 2 + x * 2 + dx) * 4; for (let k = 0; k < 4; k++) acc[k] += px[s + k] / 4; }
      for (let k = 0; k < 3; k++) img.data[o + k] = enc(acc[k] / 255 / Math.max(acc[3] / 255, 1e-3));
      img.data[o + 3] = acc[3];
    }
    g.putImageData(img, 0, 0);
    return cv.toDataURL('image/png');
  } catch (e) { console.warn('thumbnail', e); return null; }
}

// ================================================================ dialogs
/** Small modal with buttons; resolves with the clicked button's value (null when closed). */
export function ask(app, title, html, buttons) {
  return new Promise((resolve) => {
    const actions = buttons.map((b, i) => `<button class="btn ${i === 0 ? 'primary' : ''}" data-mi-ans="${i}">${esc(b.label)}</button>`).join('');
    app.modal(title, html, { narrow: true, actions });
    const box = document.querySelector('#modal');
    const read = () => { const o = {}; box.querySelectorAll('[data-mi-f]').forEach((el) => { o[el.dataset.miF] = el.type === 'checkbox' ? el.checked : el.value; }); return o; };
    const onClick = (e) => {
      const b = e.target.closest('[data-mi-ans]'), u = e.target.closest('[data-mi-unit]');
      if (u) { box.querySelectorAll('[data-mi-unit]').forEach((x) => x.classList.toggle('primary', x === u)); const f = box.querySelector('[data-mi-f="unit"]'); if (f) f.value = u.dataset.miUnit; return; }
      if (!b && e.target.id !== 'modal' && !e.target.closest('[data-close]')) return;
      box.removeEventListener('click', onClick, true);
      const v = b ? { ...buttons[Number(b.dataset.miAns)], fields: read() } : null;
      if (b) { e.stopPropagation(); app.closeModal(); }
      resolve(v);
    };
    box.addEventListener('click', onClick, true);
  });
}
async function askImport(app, { name, size, guess, tris }) {
  const D = Math.max(...size.slice(0, 2)), heavy = tris > TRI_LIMIT;
  const unitBtns = guess.cands.map((u) => `<button class="btn ${u === guess.unit ? 'primary' : ''}" data-mi-unit="${u}" style="flex:1;min-width:140px">${esc(tx(UNIT_NAMES[u]))}<br><small>${esc(tx('{w} wide', { w: fmtLen(D * UNIT_MM[u]) }))}</small></button>`).join('');
  let html = `<p><b>${esc(name)}</b></p>`;
  if (guess.ambiguous) html += `<p>${esc(tx('This model is {n} units wide. Which unit was it drawn in?', { n: r1(D) }))}</p><div class="btn-row" style="flex-wrap:wrap">${unitBtns}</div>`;
  html += `<label class="f" style="margin-top:8px"><span>${esc(tx('Units'))}</span><select data-mi-f="unit">${Object.keys(UNIT_MM).map((u) => `<option value="${u}" ${u === guess.unit ? 'selected' : ''}>${esc(tx(UNIT_NAMES[u]))} — ${esc(fmtLen(D * UNIT_MM[u]))}</option>`).join('')}</select></label>`;
  if (heavy) html += `<p style="margin-top:10px">${esc(tx('This model has {n}. Very detailed models slow down the view and renders.', { n: fmtTris(tris) }))}</p><label class="check"><input type="checkbox" data-mi-f="simplify" checked/> ${esc(tx('Simplify to about {n}', { n: fmtTris(TRI_TARGET) }))}</label>`;
  const r = await ask(app, tx('Import 3D model'), html, [{ label: tx('Place in the scene'), v: 'ok' }, { label: tx('Cancel'), v: null }]);
  if (!r?.v) return null;
  return { unit: r.fields.unit || guess.unit, simplify: heavy && !!r.fields.simplify };
}

// ================================================================ the import itself
/**
 * Import model files (the main file plus .mtl / .bin / textures). opts: { unit, simplify, place = true, ask }.
 * Returns the definition (placement starts unless place === false).
 */
export async function importModelFiles(app, files, opts = {}) {
  files = [...files];
  const main = MODEL_EXT.map((e) => files.find((f) => ext(f.name) === e)).find(Boolean);
  if (!main) return null;
  const M = app.model, V = app.viewer, fmt = ext(main.name);
  const h = app.busy?.begin?.(tx('Importing 3D model…'));
  let ok = false;
  try {
    const root = await loadObject(main, files);
    let parts = extractParts(root);
    if (!parts.length) throw new Error(tx('The file has no 3D content.'));
    const tris = parts.reduce((s, p) => s + p.idx.length / 3, 0);
    const hash = hashArrays(parts.flatMap((p) => [p.pos, p.idx]));
    const same = [...M.assets.values()].find((a) => a.hash === hash && [...M.definitions.values()].some((d) => d.spec?.asset === a.id));
    if (same && opts.reuse !== false) { // the same file again: another copy of the existing definition
      const d = [...M.definitions.values()].find((x) => x.spec?.asset === same.id);
      h?.end(true); ok = true;
      if (opts.place !== false) { V.startPlacement(d); app.toast(tx('{name} is already in the project — placing another copy.', { name: d.label })); }
      return d;
    }
    const box = boxOf(parts), up = fmt === 'stl' ? 'z' : 'y';
    const size = up === 'y' ? [box[3] - box[0], box[5] - box[2], box[4] - box[1]] : [box[3] - box[0], box[4] - box[1], box[5] - box[2]];
    const guess = guessUnits(fmt, Math.max(...size));
    h?.end(true); ok = true;
    let choice = { unit: opts.unit || guess.unit, simplify: opts.simplify ?? false };
    if (!opts.unit && (guess.ambiguous || tris > TRI_LIMIT || opts.ask)) choice = await askImport(app, { name: main.name, size, guess, tris });
    if (!choice) return null;
    if (choice.simplify) {
      const h2 = app.busy?.begin?.(tx('Simplifying…'));
      await new Promise((r) => setTimeout(r, 30));
      parts = simplifyParts(parts, TRI_TARGET);
      h2?.end(true);
    }
    const asset = makeAsset(parts, main.name);
    if (choice.simplify) asset.hash = hash; // a re-import of the same file finds the simplified copy
    putAsset(M, asset);
    const def = makeDef(M, asset, parts, { src: main.name, fmt, unit: choice.unit, up });
    if (choice.simplify) def.spec.simplified = tris;
    const thumb = HAS_DOM ? modelThumb(V, def) : null;
    if (thumb) asset.thumb = thumb;
    if (opts.library !== false) addToLibrary(def, asset);
    if (opts.place !== false) {
      V.startPlacement(def);
      const F = modelFrame(def.spec);
      app.toast(tx('{name}: {size} — click in the scene to place it.', { name: def.label, size: F.size.map((v) => fmtLen(v)).join(' × ') }));
    }
    app.ui?.renderCatalog?.();
    return def;
  } catch (e) {
    if (!ok) h?.end(false);
    console.error(e);
    app.toast(tx('Could not import the model: {msg}', { msg: e.message || e }));
    return null;
  }
}

// ================================================================ "My models" library (IndexedDB, across projects)
let LIB = []; // [{ id: hash, name, thumb, assetId, def }]
async function loadLibrary() { LIB = ((await idbAll('models')) || []).sort((a, b) => (b.added || 0) - (a.added || 0)); }
function addToLibrary(def, asset) {
  const e = { id: asset.hash, name: def.label, thumb: asset.thumb || null, assetId: asset.id, def: JSON.parse(JSON.stringify(def)), added: Date.now() };
  LIB = [e, ...LIB.filter((x) => x.id !== e.id)];
  idbPut('models', e.id, e);
}
async function placeFromLibrary(app, key) {
  const M = app.model, e = LIB.find((x) => x.id === key);
  if (!e) return;
  let asset = M.assets.get(e.assetId) || (await idbGet('assets', e.assetId));
  if (!asset) return app.toast(tx('This model is no longer stored in this browser. Import the file again.'));
  M.assets.set(asset.id, asset);
  const have = [...M.definitions.values()].find((d) => d.spec?.asset === asset.id);
  app.viewer.startPlacement(have || { ...JSON.parse(JSON.stringify(e.def)), id: uid('D'), name: M.uniqueName(e.def.label) });
}
function libraryEntries(app) {
  const M = app.model, out = [{ cat: 'My models', kind: 'umodel', key: '+import', title: tx('Import a 3D model…'), sub: 'glTF/GLB · OBJ · DAE · STL · FBX', meta: '', thumb: '<span>⤓</span>' }];
  const shown = new Set();
  const img = (src) => (src ? `<img src="${src}" alt="" style="width:100%;height:100%;object-fit:contain"/>` : '<span>📦</span>');
  for (const d of M.definitions.values()) {
    if (d.kind !== 'model' || d.spec.product) continue; // catalogue sinks & hobs are listed in their own category
    const a = M.assets.get(d.spec.asset), F = modelFrame(d.spec);
    shown.add(a?.hash);
    out.push({ cat: 'My models', kind: 'umodel', key: 'def:' + d.id, title: d.label, sub: `${tx('In this project')} · ${fmtTris(d.spec.tris || 0)}`, meta: F.size.map(Math.round).join('×'), thumb: img(a?.thumb), w: Math.round(F.size[0]), d: Math.round(F.size[1]), h: Math.round(F.size[2]) });
  }
  for (const e of LIB) {
    if (shown.has(e.id)) continue;
    const F = modelFrame(e.def.spec);
    out.push({ cat: 'My models', kind: 'umodel', key: e.id, title: e.name, sub: fmtTris(e.def.spec.tris || 0), meta: F.size.map(Math.round).join('×'), thumb: img(e.thumb), w: Math.round(F.size[0]), d: Math.round(F.size[1]), h: Math.round(F.size[2]) });
  }
  return out;
}
register.category('My models');

// ================================================================ OBJ export (selection or whole scene)
export function exportOBJ(app, { selection = true } = {}) {
  const V = app.viewer, M = app.model;
  V.scene.updateMatrixWorld(true);
  const ids = selection ? [...M.selection].filter((id) => V.objects.has(id)) : [];
  const roots = ids.length ? ids.map((id) => V.objects.get(id)) : [V.content, V.roomGroup];
  const obj = ['# PROFIN Studio OBJ export (metres, Y up)', 'mtllib profin-model.mtl'], mtl = ['# PROFIN Studio materials'];
  const names = new Map(), vis = (o) => { for (let c = o; c; c = c.parent) if (!c.visible) return false; return true; };
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  let vo = 1, tris = 0;
  const matName = (m) => {
    let n = names.get(m);
    if (n) return n;
    n = `${(m.userData?.matKey || m.name || 'material').replace(/[^\w-]+/g, '_')}_${names.size + 1}`;
    names.set(m, n);
    const c = m.userData?.matKey && m.map ? new THREE.Color(appearance(m.userData.matKey).color) : m.color || new THREE.Color('#cccccc'); // textured PROFIN looks: their base colour
    const kd = [c.r, c.g, c.b].map((x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055).toFixed(4)).join(' ');
    const rough = m.roughness ?? 0.7, metal = m.metalness ?? 0;
    mtl.push('', `newmtl ${n}`, `Kd ${kd}`, `Ka 0 0 0`, `Ks ${(0.04 + 0.6 * metal).toFixed(3)} ${(0.04 + 0.6 * metal).toFixed(3)} ${(0.04 + 0.6 * metal).toFixed(3)}`, `Ns ${Math.round((1 - rough) ** 2 * 900 + 4)}`, `d ${(m.transparent ? m.opacity : 1).toFixed(3)}`, 'illum 2');
    return n;
  };
  for (const r of roots) r.traverse((o) => {
    if (!o.isMesh || o.userData.helper || !vis(o) || !o.geometry?.attributes?.position) return;
    const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, I = g.index;
    const total = I ? I.count : P.count;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const ranges = Array.isArray(o.material) && g.groups.length ? g.groups : [{ start: 0, count: total, materialIndex: 0 }];
    obj.push(`o ${(o.userData.prim?.label || o.name || 'part').replace(/\s+/g, '_')}_${vo}`);
    nm.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).multiplyScalar(0.001); obj.push(`v ${v.x.toFixed(5)} ${v.y.toFixed(5)} ${v.z.toFixed(5)}`); }
    for (let i = 0; i < P.count; i++) { if (N) v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); else v.set(0, 1, 0); obj.push(`vn ${v.x.toFixed(4)} ${v.y.toFixed(4)} ${v.z.toFixed(4)}`); }
    for (let i = 0; i < P.count; i++) obj.push(U ? `vt ${U.getX(i).toFixed(5)} ${U.getY(i).toFixed(5)}` : 'vt 0 0');
    const flip = o.matrixWorld.determinant() < 0;
    for (const gr of ranges) {
      const m = mats[gr.materialIndex] || mats[0];
      if (!m || m.isLineBasicMaterial) continue;
      obj.push(`usemtl ${matName(m)}`);
      const end = Math.min(total, gr.start + gr.count);
      for (let k = gr.start; k + 2 < end; k += 3) {
        const a = (I ? I.getX(k) : k) + vo, b = (I ? I.getX(k + 1) : k + 1) + vo, c = (I ? I.getX(k + 2) : k + 2) + vo;
        obj.push(flip ? `f ${a}/${a}/${a} ${c}/${c}/${c} ${b}/${b}/${b}` : `f ${a}/${a}/${a} ${b}/${b}/${b} ${c}/${c}/${c}`);
        tris++;
      }
    }
    vo += P.count;
  });
  return { obj: obj.join('\n') + '\n', mtl: mtl.join('\n') + '\n', tris };
}

// ================================================================ inspector
const LOOK_GROUPS = () => { // painted materials offered in the part list
  const o = [['', tx('Auto (closest PROFIN look)')]];
  for (const b of [...BASE_COLOURS, ...BOARDS]) o.push([b.code, `${b.group} · ${b.name}`]);
  for (const [k, f] of Object.entries(FINISHES)) if (!['Walls', 'Floors'].includes(f.group)) o.push([k, `${f.group} · ${f.name}`]);
  return o;
};
register.inspector({
  id: 'model-import', title: 'Imported model', kinds: ['model'], applies: () => true,
  html: (s, { opt, esc: e, def }) => {
    const F = modelFrame(s), asset = assetOf(s.asset);
    const sel = (name, label, cur, options) => `<label class="f"><span>${e(tx(label))}</span><select data-mact="${name}">${options.map(([v, l]) => opt(v, tx(l), cur)).join('')}</select></label>`;
    const size = F.size.map((v, i) => `<label class="f"><span>${e(tx(['Width', 'Depth', 'Height'][i]))}</span><input type="number" data-mact="mi-size" data-marg="${i}" value="${Math.round(v)}"/></label>`).join('');
    const opts = LOOK_GROUPS();
    const parts = s.parts.map((p, i) => `<div class="zone" style="display:flex;gap:6px;align-items:center"><span style="width:14px;height:14px;border-radius:3px;border:1px solid #8884;flex:none;background:${e(appearance(p.mat).color)}"></span><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${e(p.name)}">${e(p.name)}</span><select data-mact="mi-part" data-marg="${i}" style="max-width:52%">${opts.map(([v, l]) => opt(v, v ? l : `${l}: ${materialName(p.auto)}`, p.own ? p.mat : '')).join('')}${p.own && !opts.some(([v]) => v === p.mat) ? opt(p.mat, materialName(p.mat), p.mat) : ''}</select></div>`).join('');
    return `<div class="fields">${size}
      ${sel('mi-unit', 'File units', s.unit, Object.keys(UNIT_MM).map((u) => [u, UNIT_NAMES[u]]))}
      ${sel('mi-up', 'Up axis', s.up, [['y', 'Y up (most files)'], ['z', 'Z up (CAD, STL)']])}
      ${sel('mi-look', 'Look', s.look, [['profin', 'PROFIN materials'], ['original', 'Original colours']])}
      ${sel('mi-place', 'Placement', s.place || 'floor', [['floor', 'On the floor'], ['surface', 'On a surface (worktop, table)'], ['wall', 'On the wall']])}
      ${sel('mi-tag', 'Tag', s.tag || 'Accessories', [['Appliances', 'Appliances'], ['Accessories', 'Accessories'], ['Lights', 'Lights'], ['Cabinets', 'Cabinets']])}</div>
      <p class="hint" style="margin:6px 0">${e(tx('Parts — use Paint (B) on a part, or pick a material:'))}</p>${parts}
      <p class="hint" style="margin-top:6px">${e(s.src || '')} · ${e(fmtTris(asset?.tris || s.tris || 0))}${s.simplified ? ` · ${e(tx('simplified from {n}', { n: fmtTris(s.simplified) }))}` : ''}</p>
      <div class="btn-row">${(asset?.tris || 0) > 20000 ? `<button class="btn" data-mact="mi-simplify">${e(tx('Simplify (half the triangles)'))}</button>` : ''}<button class="btn" data-mact="mi-reset">${e(tx('Reset materials'))}</button></div>`;
  },
  actions: {
    'mi-size': (s, i, val) => { if (!(val > 0)) return; const F = modelFrame(s); const k = val / F.size[Number(i)]; s.k = r1000((s.k || 1) * k); },
    'mi-unit': (s, _, v) => { if (UNIT_MM[v]) { s.unit = v; s.k = 1; delete s.ks; } },
    'mi-up': (s, _, v) => { s.up = v === 'z' ? 'z' : 'y'; },
    'mi-look': (s, _, v) => { s.look = v === 'original' ? 'original' : 'profin'; if (s.look === 'original') s.parts.forEach((p) => { delete p.own; p.mat = p.auto; }); },
    'mi-place': (s, _, v) => { s.place = v; },
    'mi-tag': (s, _, v) => { s.tag = v; },
    'mi-part': (s, i, v) => { const p = s.parts[Number(i)]; if (!p) return; if (v) { p.mat = v; p.own = true; } else { p.mat = p.auto; delete p.own; } },
    'mi-reset': (s) => { s.parts.forEach((p) => { p.mat = p.auto; delete p.own; }); },
    'mi-simplify': (s) => {
      const a = assetOf(s.asset);
      if (!a || !APP) return;
      const d = decoded(a);
      const parts = a.parts.map((p, i) => { const g = d.parts[i]; return { pos: g.attributes.position.array, nor: g.attributes.normal.array, uv: g.attributes.uv?.array || null, idx: g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: g.attributes.position.count }, (_, k) => k), props: { ...p, pos: undefined, nor: undefined, uv: undefined, idx: undefined }, name: p.name }; });
      const simp = simplifyParts(parts, Math.round(a.tris / 2));
      const na = makeAsset(simp.map((p) => ({ ...p, props: Object.fromEntries(Object.entries(p.props).filter(([k, v]) => v !== undefined && !['tris', 'box', 'i32', 'name'].includes(k))) })), a.name);
      na.thumb = a.thumb; na.hash = a.hash + 's';
      putAsset(APP.model, na);
      s.simplified ||= a.tris; s.asset = na.id; s.tris = na.tris; s.box = na.box;
      s.parts.forEach((p, i) => { p.box = na.parts[i]?.box || p.box; });
    },
  },
});

// ================================================================ start-up: viewer, paint, library, menus, drop
if (HAS_DOM) (REGISTRY.onStart ||= []).push((app) => {
  APP = app;
  const M = app.model, V = app.viewer;
  M.assets ||= new Map();
  patchViewer(V);
  refreshAssets(app); // templates built before this module started
  let store = M.assets;
  M.on((type) => { // a project was loaded (new store): keep its assets for the autosave, or fetch missing ones back
    if (type !== 'reset' || M.assets === store) return; // undo/redo keep the same store
    store = M.assets;
    for (const a of M.assets.values()) { a.created ||= Date.now(); idbPut('assets', a.id, a); }
    restoreAssets(app);
  });
  // assets of the autosaved project come back from IndexedDB, then the My models library
  restoreAssets(app).then(loadLibrary).then(() => { pruneStore(app); app.ui?.renderCatalog?.(); });

  // Paint tool on model parts: a click paints that part, Alt+click the whole model
  const basePaint = app.paint.bind(app);
  app.paint = (d) => {
    const inst = d?.id && M.instances.get(d.id), def = inst && M.definitions.get(inst.defId);
    if (def?.kind !== 'model') return basePaint(d);
    if (!d.key) return app.toast(tx('Pick a material in the Materials tab first.'));
    const i = d.prim?.part;
    app.editDef(def.id, tx('Paint'), (s) => { for (const [k, p] of s.parts.entries()) if (d.alt || i == null || k === i) { p.mat = d.key; p.own = true; } });
  };

  // Add library: "My models"
  const ui = app.ui, baseEntries = ui.entries.bind(ui);
  ui.entries = () => [...baseEntries(), ...libraryEntries(app)];
  ui.renderCatalog?.();
  document.querySelector('#cat-list')?.addEventListener('click', (e) => {
    const it = e.target.closest('[data-kind="umodel"]');
    if (!it) return;
    const k = it.dataset.key;
    if (k === '+import') return app.cmd('import-model');
    if (k.startsWith('def:')) { const d = M.definitions.get(k.slice(4)); if (d) V.startPlacement(d); return; }
    placeFromLibrary(app, k);
  });

  // File menu entries (next to Open/Save and the GLB export)
  const fileMenu = document.querySelector('#topbar [data-cmd="save"]')?.parentElement;
  if (fileMenu && !fileMenu.querySelector('[data-cmd="import-model"]')) {
    fileMenu.querySelector('[data-cmd="save"]').insertAdjacentHTML('afterend', `<hr /><button data-cmd="import-model">${esc(tx('Import 3D model (glTF, OBJ, DAE, STL)…'))}</button>`);
    fileMenu.querySelector('[data-cmd="export-glb"]')?.insertAdjacentHTML('afterend', `<button data-cmd="export-obj">${esc(tx('Export 3D model (.obj)'))}</button>`);
  }
  const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: '.glb,.gltf,.bin,.obj,.mtl,.dae,.stl,.fbx,.png,.jpg,.jpeg,.webp,.tga,.bmp', style: 'display:none' });
  input.addEventListener('change', async () => { const fs = [...input.files]; input.value = ''; if (fs.length) await importModelFiles(app, fs); });
  document.body.append(input);
  app.modelInput = input;

  // drag-and-drop onto the viewport (plan-import.js takes plans and lone images)
  const box = V.container;
  let hint = null;
  const show = (on) => {
    if (on && !hint) { hint = document.createElement('div'); hint.className = 'floating'; hint.setAttribute('style', 'position:absolute;inset:12px;border:2px dashed #0f6e6a;border-radius:12px;display:flex;align-items:center;justify-content:center;font-weight:600;color:#0f6e6a;background:rgba(15,110,106,.06);pointer-events:none;z-index:7'); hint.textContent = tx('Drop 3D models (glTF, OBJ + MTL + textures, DAE, STL) or a floor plan (DXF, image) here'); box.append(hint); }
    if (!on && hint) { hint.remove(); hint = null; }
  };
  box.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; show(true); } });
  box.addEventListener('dragleave', (e) => { if (!box.contains(e.relatedTarget)) show(false); });
  box.addEventListener('drop', (e) => {
    show(false);
    const fs = [...(e.dataTransfer?.files || [])];
    if (!fs.length) return;
    e.preventDefault();
    if (fs.some((f) => MODEL_EXT.includes(ext(f.name)))) importModelFiles(app, fs);
    else REGISTRY.planDrop?.(app, fs);
  });
});
/** Bring back assets the definitions use but the store lacks (autosaved project, library items) from IndexedDB. */
export async function restoreAssets(app) {
  const M = app.model;
  const missing = [...new Set([...M.definitions.values()].map((d) => d.spec?.asset).filter((id) => id && !M.assets.has(id)))];
  const got = [];
  for (const id of missing) { const a = await idbGet('assets', id); if (a) { M.assets.set(id, a); got.push(id); } }
  if (got.length) refreshAssets(app, got);
  return got;
}
/** Forget autosaved assets that neither the current project nor My models use any more. */
async function pruneStore(app) {
  const keep = new Set([...app.model.assets.keys(), ...LIB.map((e) => e.assetId)]);
  try { for (const l of app.library || []) for (const d of l.defs || []) if (d.spec?.asset) keep.add(d.spec.asset); } catch { /* old library */ }
  const old = Date.now() - 30 * 864e5; // other tabs may still use recent ones
  for (const a of (await idbAll('assets')) || []) if (a?.id && !keep.has(a.id) && (a.created || 0) < old) idbDel('assets', a.id);
}

register.command('import-model', (app) => app.modelInput?.click());
register.command('export-obj', (app) => {
  const all = !app.model.selection.size;
  const r = exportOBJ(app, { selection: !all });
  if (!r.tris) return app.toast(tx('Nothing to export.'));
  app.download('profin-model.obj', new Blob([r.obj], { type: 'text/plain' }));
  setTimeout(() => app.download('profin-model.mtl', new Blob([r.mtl], { type: 'text/plain' })), 300);
  app.toast(tx(all ? 'Exported the whole scene ({n}).' : 'Exported the selection ({n}).', { n: fmtTris(r.tris) }));
});

register.sq({
  Model: 'Model', triangles: 'trekëndësha', 'Unsupported file type.': 'Lloj skedari që nuk mbështetet.', 'The file has no 3D content.': 'Skedari nuk ka përmbajtje 3D.',
  Millimetres: 'Milimetra', Centimetres: 'Centimetra', Metres: 'Metra', Inches: 'Inç', Feet: 'Këmbë', '{w} wide': '{w} i gjerë',
  'This model is {n} units wide. Which unit was it drawn in?': 'Ky model është {n} njësi i gjerë. Në cilën njësi është vizatuar?',
  Units: 'Njësitë', 'This model has {n}. Very detailed models slow down the view and renders.': 'Ky model ka {n}. Modelet shumë të detajuara ngadalësojnë pamjen dhe renderin.',
  'Simplify to about {n}': 'Thjeshtëso në rreth {n}', 'Import 3D model': 'Importo model 3D', 'Place in the scene': 'Vendose në skenë', Cancel: 'Anulo',
  'Importing 3D model…': 'Duke importuar modelin 3D…', 'Simplifying…': 'Duke thjeshtësuar…',
  '{name} is already in the project — placing another copy.': '{name} është tashmë në projekt — po vendoset një kopje tjetër.',
  '{name}: {size} — click in the scene to place it.': '{name}: {size} — kliko në skenë për ta vendosur.',
  'Could not import the model: {msg}': 'Modeli nuk u importua: {msg}',
  'This model is no longer stored in this browser. Import the file again.': 'Ky model nuk ruhet më në këtë shfletues. Importo skedarin përsëri.',
  'Import a 3D model…': 'Importo një model 3D…', 'In this project': 'Në këtë projekt', 'My models': 'Modelet e mia',
  'Auto (closest PROFIN look)': 'Automatik (pamja më e afërt PROFIN)', 'Imported model': 'Model i importuar', Width: 'Gjerësia', Depth: 'Thellësia', Height: 'Lartësia',
  'File units': 'Njësitë e skedarit', 'Up axis': 'Boshti lart', 'Y up (most files)': 'Y lart (shumica e skedarëve)', 'Z up (CAD, STL)': 'Z lart (CAD, STL)',
  Look: 'Pamja', 'PROFIN materials': 'Materialet PROFIN', 'Original colours': 'Ngjyrat origjinale', Placement: 'Vendosja', 'On the floor': 'Në dysheme',
  'On a surface (worktop, table)': 'Mbi një sipërfaqe (pllakë pune, tavolinë)', 'On the wall': 'Në mur', Tag: 'Etiketa', Appliances: 'Pajisje', Accessories: 'Aksesorë', Lights: 'Dritat', Cabinets: 'Elementet',
  'Parts — use Paint (B) on a part, or pick a material:': 'Pjesët — përdor Ngjyros (B) mbi një pjesë, ose zgjidh një material:',
  'simplified from {n}': 'thjeshtësuar nga {n}', 'Simplify (half the triangles)': 'Thjeshtëso (gjysma e trekëndëshave)', 'Reset materials': 'Rivendos materialet',
  'Pick a material in the Materials tab first.': 'Zgjidh fillimisht një material te skeda Materialet.', Paint: 'Ngjyros',
  'Import 3D model (glTF, OBJ, DAE, STL)…': 'Importo model 3D (glTF, OBJ, DAE, STL)…', 'Export 3D model (.obj)': 'Eksporto modelin 3D (.obj)',
  'Drop 3D models (glTF, OBJ + MTL + textures, DAE, STL) or a floor plan (DXF, image) here': 'Lësho këtu modele 3D (glTF, OBJ + MTL + tekstura, DAE, STL) ose një plan (DXF, imazh)',
  'Nothing to export.': 'Nuk ka asgjë për të eksportuar.', 'Exported the whole scene ({n}).': 'U eksportua e gjithë skena ({n}).', 'Exported the selection ({n}).': 'U eksportua zgjedhja ({n}).',
});
