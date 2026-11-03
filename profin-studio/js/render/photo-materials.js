// Photographic materials: CC0 texture sets (colour, normal, roughness) from Poly Haven, fetched on demand and
// swapped into the viewer's materials, so the viewport and PROFIN Render show real wood, stone, concrete, tiles
// and fabric instead of generated noise. The catalogue colour is kept: the photo is tinted so that its average
// matches the finish (oak stays oak, walnut stays walnut).
//
// Nothing here is required: without internet (or with the option off) the procedural textures stay.
//   requestPhoto(material, { tex, color, darken, roughness })   called by the viewer for every textured material
//   setEnabled(on) · settings.on                                 Materials pane toggle (stored in this browser)
//   photoReady(ms)                                               the render studio waits for pending sets
//   onPhotoApplied(fn)                                           the viewer redraws when a set lands

import * as THREE from 'three';

const API = 'https://api.polyhaven.com';
const KEY = 'profin-photo', CAT_KEY = 'profin-photo-catalog', CAT_TTL = 7 * 24 * 3600 * 1000;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
export const settings = { on: true, res: '1k', ...store.get(KEY, {}) };

// Which Poly Haven sets stand in for each procedural texture type; candidates first, then any asset with the tags.
const SETS = {
  wood: { light: ['oak_veneer_01', 'wood_table_001', 'fine_grained_wood', 'wood_planks_grey'], dark: ['dark_wood', 'walnut_wood_veneer', 'wood_table_001', 'oak_veneer_01'], tags: ['veneer', 'wood'] },
  parquet: { any: ['wood_floor_deck', 'laminate_floor_02', 'wood_floor_worn', 'wood_floor_001', 'wooden_planks_02', 'wood_floor'], tags: ['parquet', 'wood floor', 'planks'] },
  marble: { any: ['marble_01', 'white_marble_03', 'marble_0008', 'marble_0014', 'marble_0012'], tags: ['marble'] },
  granite: { light: ['terrazzo_floor', 'granite_tile', 'granite_01'], dark: ['black_granite', 'granite_tile', 'granite_01'], tags: ['granite', 'terrazzo'] },
  concrete: { any: ['concrete_floor_worn_001', 'polished_concrete', 'concrete_wall_008', 'concrete_floor_02', 'concrete_wall_001'], tags: ['concrete'] },
  tiles: { any: ['kitchen_tiles', 'white_tiles', 'square_floor_tiles', 'bathroom_tiles_01', 'tiles_0059'], tags: ['tiles', 'tile'] },
  fabric: { any: ['fabric_pattern_07', 'fabric_01', 'grey_fabric', 'fabric_leather_02', 'fabric_pattern_05'], tags: ['fabric', 'cloth'] },
  brushed: { any: ['brushed_metal', 'metal_plate_02', 'metal_plate', 'blue_metal_plate'], tags: ['brushed', 'metal'] },
};
const lum = (hex) => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };

// ---------------------------------------------------------------- Poly Haven catalogue (cached a week)
let catalogP = null, offline = false;
function catalog() {
  if (catalogP) return catalogP;
  const cached = store.get(CAT_KEY, null);
  if (cached && Date.now() - cached.t < CAT_TTL) return (catalogP = Promise.resolve(cached.data));
  catalogP = fetch(`${API}/assets?t=textures`).then(async (r) => {
    if (!r.ok) throw new Error(`Poly Haven: HTTP ${r.status}`);
    const all = await r.json(), data = {};
    for (const [id, a] of Object.entries(all)) data[id] = { t: [...(a.categories || []), ...(a.tags || [])].map((x) => String(x).toLowerCase()), d: a.dimensions || null, n: a.download_count || 0 };
    store.set(CAT_KEY, { t: Date.now(), data });
    return data;
  }).catch((e) => { offline = true; console.info('Photographic materials unavailable (offline?):', e.message); return null; });
  return catalogP;
}
async function pickAsset(tex, dark) {
  const cat = await catalog();
  if (!cat) return null;
  const S = SETS[tex];
  if (!S) return null;
  for (const id of (dark ? S.dark : S.light) || S.any || []) if (cat[id]) return id;
  const hits = Object.entries(cat).filter(([, a]) => S.tags.some((t) => a.t.some((x) => x.includes(t)))).sort((a, b) => b[1].n - a[1].n);
  return hits[0]?.[0] || null;
}
const filesCache = new Map();
function files(id) {
  if (!filesCache.has(id)) filesCache.set(id, fetch(`${API}/files/${id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return filesCache.get(id);
}
const url = (f, keys, res) => { for (const k of keys) { const u = f?.[k]?.[res]?.jpg?.url || f?.[k]?.[res]?.png?.url; if (u) return u; } return null; };

// ---------------------------------------------------------------- texture sets
const loader = new THREE.TextureLoader();
loader.setCrossOrigin('anonymous');
const loadTex = (u, srgb) => new Promise((resolve) => { if (!u) return resolve(null); loader.load(u, (t) => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; resolve(t); }, undefined, () => resolve(null)); });
const sets = new Map(); // `${tex}|${dark}` → Promise<set | null>
function set(tex, dark) {
  const k = `${tex}|${dark ? 1 : 0}`;
  if (sets.has(k)) return sets.get(k);
  const p = (async () => {
    const id = await pickAsset(tex, dark);
    if (!id) return null;
    const f = await files(id);
    if (!f) return null;
    const res = settings.res || '1k';
    const [map, normal, rough] = await Promise.all([loadTex(url(f, ['Diffuse', 'diff', 'Color'], res), true), loadTex(url(f, ['nor_gl'], res), false), loadTex(url(f, ['arm', 'Rough', 'rough'], res), false)]);
    if (!map) return null;
    const cat = await catalog();
    let mm = cat?.[id]?.d?.[0] || 1000;
    if (mm <= 50) mm *= 1000; // metres
    for (const t of [map, normal, rough]) if (t) t.repeat.set(1000 / mm, 1000 / mm);
    // average colour of the photo (linear), for tinting towards the catalogue colour
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const g = c.getContext('2d'); g.drawImage(map.image, 0, 0, 16, 16);
    const d = g.getImageData(0, 0, 16, 16).data; let r = 0, gg = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
    const avg = new THREE.Color(r / d.length * 4 / 255, gg / d.length * 4 / 255, b / d.length * 4 / 255).convertSRGBToLinear();
    return { id, map, normal, rough, avg, mm };
  })().catch((e) => { console.warn('Photographic material failed:', tex, e); return null; });
  sets.set(k, p);
  return p;
}

// ---------------------------------------------------------------- materials
const materials = new Map(); // material → { tex, color, darken, roughness }
const listeners = new Set();
let pending = 0, waiters = [];
export function onPhotoApplied(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export const photoReady = (ms = 6000) => (pending ? new Promise((r) => { waiters.push(r); setTimeout(r, ms); }) : Promise.resolve());
const done = () => { pending--; if (pending <= 0) { pending = 0; const w = waiters; waiters = []; w.forEach((r) => r()); } };

function apply(m, S, o) {
  if (!m.userData.orig) m.userData.orig = { map: m.map, normalMap: m.normalMap, normalScale: m.normalScale?.clone(), roughnessMap: m.roughnessMap, roughness: m.roughness, color: m.color.clone() };
  const target = new THREE.Color(o.color).convertSRGBToLinear();
  const tint = new THREE.Color(Math.min(3, Math.max(0.25, target.r / Math.max(S.avg.r, 0.02))), Math.min(3, Math.max(0.25, target.g / Math.max(S.avg.g, 0.02))), Math.min(3, Math.max(0.25, target.b / Math.max(S.avg.b, 0.02))));
  m.map = S.map;
  if (S.normal) { m.normalMap = S.normal; m.normalScale?.set(1, 1); }
  if (S.rough) { m.roughnessMap = S.rough; m.roughness = Math.min(1, (o.roughness ?? 0.6) / 0.5); } // the map averages ~0.5: keep the catalogue roughness
  m.color.copy(tint).multiplyScalar(o.darken ?? 1);
  m.userData.photo = S.id;
  m.needsUpdate = true;
}
function restore(m) {
  const o = m.userData.orig;
  if (!o) return;
  m.map = o.map; m.normalMap = o.normalMap; if (o.normalScale && m.normalScale) m.normalScale.copy(o.normalScale);
  m.roughnessMap = o.roughnessMap; m.roughness = o.roughness; m.color.copy(o.color);
  delete m.userData.photo; delete m.userData.orig;
  m.needsUpdate = true;
}
/** The viewer calls this for every textured material it creates; the photo set lands when it has loaded. */
export function requestPhoto(m, o) {
  if (!SETS[o.tex] || typeof document === 'undefined') return;
  materials.set(m, o);
  if (!settings.on || offline) return;
  pending++;
  set(o.tex, lum(o.color) < 0.3).then((S) => { if (S && settings.on && materials.has(m)) { apply(m, S, o); for (const fn of listeners) fn(m); } }).finally(done);
}
export function setEnabled(on) {
  settings.on = !!on;
  store.set(KEY, { on: settings.on, res: settings.res });
  if (!on) { for (const m of materials.keys()) restore(m); for (const fn of listeners) fn(null); return; }
  for (const [m, o] of materials) if (!m.userData.photo) { pending++; set(o.tex, lum(o.color) < 0.3).then((S) => { if (S && settings.on) { apply(m, S, o); for (const fn of listeners) fn(m); } }).finally(done); }
}
export const isOffline = () => offline;
