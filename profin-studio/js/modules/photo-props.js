// Real props: CC0 3D models from Poly Haven (plants, vases, bowls, stools, kitchen things) in the Add library,
// category "Real props". A click or drag fetches the glTF (1k textures) and imports it through model-import.js,
// so it lives in the project like any imported model and renders with its own photographic materials.
// Tools ▸ Presentation ▸ "Real plants, vases and bowls…" swaps the simple decor pieces for real ones in place.
// Needs internet the first time; the asset list is cached for a week.

import { REGISTRY, register } from '../core/registry.js';
import { importModelFiles, tx } from './model-import.js';

const API = 'https://api.polyhaven.com', THUMB = 'https://cdn.polyhaven.com/asset_img/thumbs/';
const CAT = 'Real props', CAT_KEY = 'profin-props-catalog', CAT_TTL = 7 * 24 * 3600 * 1000;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};

// Candidate asset ids first, then any model carrying the tags. `place` is where it lands; `for` names the simple
// accessory family it can replace.
export const PROPS = [
  { key: 'plant-large', name: 'Potted plant, large', ids: ['potted_plant_04', 'potted_plant_02', 'potted_plant_01'], tags: ['plant'], place: 'floor', for: 'plant' },
  { key: 'plant-small', name: 'Potted plant, small', ids: ['potted_plant_01', 'potted_plant_02'], tags: ['plant'], place: 'surface' },
  { key: 'fern', name: 'Fern', ids: ['fern', 'boston_fern'], tags: ['fern'], place: 'floor' },
  { key: 'vase', name: 'Ceramic vase', ids: ['ceramic_vase_01', 'ceramic_vase_02', 'ceramic_vase_03'], tags: ['vase'], place: 'surface', for: 'vase' },
  { key: 'bowl', name: 'Wooden bowl', ids: ['wooden_bowl', 'wooden_bowl_01', 'bowl'], tags: ['bowl'], place: 'surface', for: 'fruit' },
  { key: 'stool', name: 'Stool', ids: ['bar_stool', 'wooden_stool', 'stool'], tags: ['stool'], place: 'floor' },
  { key: 'kettle', name: 'Kettle or teapot', ids: ['kettle', 'teapot', 'tea_set_01'], tags: ['kettle', 'teapot'], place: 'surface' },
  { key: 'cup', name: 'Cup', ids: ['coffee_cup', 'ceramic_mug', 'mug'], tags: ['cup', 'mug'], place: 'surface' },
  { key: 'bottle', name: 'Bottle', ids: ['wine_bottle', 'glass_bottle', 'bottle'], tags: ['bottle'], place: 'surface' },
  { key: 'board', name: 'Chopping board', ids: ['chopping_board', 'cutting_board', 'wooden_board'], tags: ['chopping', 'cutting board'], place: 'surface' },
  { key: 'basket', name: 'Basket', ids: ['wicker_basket', 'basket'], tags: ['basket'], place: 'surface' },
  { key: 'books', name: 'Books', ids: ['book_stack', 'books', 'book'], tags: ['book'], place: 'surface' },
  { key: 'bread', name: 'Bread', ids: ['bread', 'baguette'], tags: ['bread'], place: 'surface' },
  { key: 'jar', name: 'Jar', ids: ['glass_jar', 'honey_jar', 'jar'], tags: ['jar'], place: 'surface' },
];

let catalogP = null, resolved = new Map(); // prop key → asset id | null
function catalog() {
  if (catalogP) return catalogP;
  const cached = store.get(CAT_KEY, null);
  if (cached && Date.now() - cached.t < CAT_TTL) return (catalogP = Promise.resolve(cached.data));
  catalogP = fetch(`${API}/assets?t=models`).then(async (r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const all = await r.json(), data = {};
    for (const [id, a] of Object.entries(all)) data[id] = { t: [...(a.categories || []), ...(a.tags || []), String(a.name || '')].map((x) => String(x).toLowerCase()), n: a.download_count || 0 };
    store.set(CAT_KEY, { t: Date.now(), data });
    return data;
  }).catch((e) => { console.info('Real props unavailable (offline?):', e.message); return null; });
  return catalogP;
}
async function resolveAll() {
  const cat = await catalog();
  for (const P of PROPS) {
    let id = null;
    if (cat) {
      id = P.ids.find((x) => cat[x]) || null;
      if (!id) { const hits = Object.entries(cat).filter(([, a]) => P.tags.some((t) => a.t.some((x) => x.includes(t)))).sort((a, b) => b[1].n - a[1].n); id = hits[0]?.[0] || null; }
    }
    resolved.set(P.key, id);
  }
  return cat;
}
const assetOf = (P) => resolved.get(P.key) ?? P.ids[0];
const thumbOf = (id) => `${THUMB}${encodeURIComponent(id)}.png?width=128&height=128`;

/** Fetch a Poly Haven glTF (1k) and its files as File objects for model-import.js. */
async function filesOf(id) {
  const r = await fetch(`${API}/files/${id}`);
  if (!r.ok) throw new Error(`${id}: HTTP ${r.status}`);
  const f = await r.json();
  const g = f.gltf?.['1k']?.gltf || f.gltf?.['2k']?.gltf || Object.values(f.gltf || {})[0]?.gltf;
  if (!g?.url) throw new Error(`${id}: no glTF`);
  const main = await fetch(g.url);
  if (!main.ok) throw new Error(`${id}: ${main.status}`);
  const glb = /\.glb(\?|$)/i.test(g.url);
  const out = [glb ? new File([await main.arrayBuffer()], `${id}.glb`, { type: 'model/gltf-binary' }) : new File([await main.text()], `${id}.gltf`, { type: 'model/gltf+json' })];
  const inc = Object.entries(g.include || {});
  await Promise.all(inc.map(async ([rel, meta]) => {
    try { const x = await fetch(meta.url); if (x.ok) out.push(new File([await x.blob()], rel.split('/').pop())); } catch { /* a missing texture only loses detail */ }
  }));
  return out;
}

/** Load a prop's definition (or reuse the project's) and optionally start placing it. */
export async function loadProp(app, key, { place = true } = {}) {
  const P = PROPS.find((x) => x.key === key), M = app.model;
  if (!P) return null;
  await resolveAll();
  const id = assetOf(P);
  const have = [...M.definitions.values()].find((d) => d.kind === 'model' && d.spec?.prop === id);
  if (have) { if (place) app.viewer.startPlacement(have); return have; }
  const h = app.busy?.begin?.(tx('Loading {name}…', { name: P.name }));
  let files;
  try { files = await filesOf(id); h?.end(true); } catch (e) { h?.end(false); app.toast(tx('Could not load {name}.', { name: P.name })); console.error(e); return null; }
  const def = await importModelFiles(app, files, { unit: 'm', place: false, library: false, reuse: true });
  if (!def) return null;
  Object.assign(def, { label: P.name, name: M.uniqueName(P.name) });
  Object.assign(def.spec, { prop: id, place: P.place, look: 'original', tag: 'Accessories', source: `Poly Haven · ${id} · CC0` });
  if (place) { app.viewer.startPlacement(def); app.toast(tx('{name}: click to place it — R turns it.', { name: P.name })); }
  return def;
}

/** Replace the simple plants, vases and fruit bowls (accessories and staging stand-ins) with real props in place. */
async function upgradeProps(app) {
  const M = app.model;
  const map = Object.fromEntries(PROPS.filter((P) => P.for).map((P) => [P.for, P.key]));
  const todo = [];
  for (const inst of M.instances.values()) {
    const d = M.definitions.get(inst.defId);
    const fam = d?.kind === 'accessory' ? d.spec?.family : d?.kind === 'staged' && /plant/.test(d.spec?.item || '') ? 'plant' : null;
    if (fam && map[fam]) todo.push({ inst, key: map[fam] });
  }
  if (!todo.length) return app.toast(tx('No simple plants, vases or fruit bowls to replace.'));
  const defs = {};
  for (const key of new Set(todo.map((t) => t.key))) { const d = await loadProp(app, key, { place: false }); if (d) defs[key] = d; }
  if (!Object.keys(defs).length) return;
  let n = 0;
  M.op(tx('Real props'), () => {
    for (const { inst, key } of todo) {
      const d = defs[key];
      if (!d) continue;
      if (!M.definitions.has(d.id)) M.definitions.set(d.id, d);
      M.addInstance(d.id, [...inst.pos], inst.rot);
      M.removeInstance(inst.id);
      n++;
    }
  });
  app.toast(tx('{n} pieces replaced with real props.', { n }), 'ok');
}

register.category(CAT);
register.command('props-real', upgradeProps, { menu: 'tools', label: 'Real plants, vases and bowls…', group: 'Presentation', desc: 'Replace the simple decor with CC0 3D models from Poly Haven (needs internet)' });
(REGISTRY.placeEntry ||= {}).prop = (app, key) => loadProp(app, key);

const entries = () => PROPS.map((P) => ({ cat: CAT, kind: 'prop', key: P.key, title: tx(P.name), sub: P.place === 'floor' ? tx('On the floor · Poly Haven, CC0') : tx('On a worktop or table · Poly Haven, CC0'), meta: '', thumb: `<img src="${thumbOf(assetOf(P))}" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover" onerror="this.replaceWith(document.createTextNode('🪴'))"/>` }));

(REGISTRY.onStart ||= []).push((app) => {
  if (typeof document === 'undefined') return;
  const ui = app.ui, base = ui.entries.bind(ui);
  ui.entries = () => [...base(), ...entries()];
  ui.renderCatalog?.();
  resolveAll().then(() => ui.renderCatalog?.()); // thumbnails of the assets that actually exist
});

register.sq({
  'Real props': 'Objekte reale', 'Potted plant, large': 'Bimë në vazo, e madhe', 'Potted plant, small': 'Bimë në vazo, e vogël', 'Fern': 'Fier', 'Ceramic vase': 'Vazo qeramike', 'Wooden bowl': 'Tas druri', 'Stool': 'Stol',
  'Kettle or teapot': 'Çajnik', 'Cup': 'Filxhan', 'Bottle': 'Shishe', 'Chopping board': 'Dërrasë prerjeje', 'Basket': 'Shportë', 'Books': 'Libra', 'Bread': 'Bukë', 'Jar': 'Kavanoz',
  'On the floor · Poly Haven, CC0': 'Në dysheme · Poly Haven, CC0', 'On a worktop or table · Poly Haven, CC0': 'Mbi pllakë pune ose tavolinë · Poly Haven, CC0',
  '{name}: click to place it — R turns it.': '{name}: kliko për ta vendosur — R e rrotullon.', 'Real plants, vases and bowls…': 'Bimë, vazo dhe tasa realë…',
  'Replace the simple decor with CC0 3D models from Poly Haven (needs internet)': 'Zëvendëso dekorin e thjeshtë me modele 3D CC0 nga Poly Haven (kërkon internet)',
  'No simple plants, vases or fruit bowls to replace.': 'Nuk ka bimë, vazo apo tasa të thjeshtë për t’u zëvendësuar.', 'Real props': 'Objekte reale', '{n} pieces replaced with real props.': '{n} copë u zëvendësuan me objekte reale.',
});
