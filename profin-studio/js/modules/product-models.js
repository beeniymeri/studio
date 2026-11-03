// Manufacturers' sinks and hobs (js/data/product-models.js) in the Add library, category "Sinks & hobs".
// A click loads the Collada file and its textures through the model import (model-import.js), then
// fits the definition for the worktop:
//   spec.drop    — how far the model sits below the surface it is placed on (a sink's bowl, a hob's body),
//                  measured from the geometry: the lowest rim height along the four outer edges (sinks),
//                  the top less the glass (hobs);
//   spec.look    — hobs keep their own (printed) materials;
//   spec.cutKind — 'sink' | 'hob' and spec.cut { x, y, w, d, r } — the worktop cut-out in the model's
//                  local plan frame (the outline of everything below the surface), used by Worktop PRO.
// Models come back from the project file like any imported model; a second copy reuses the definition.

import { REGISTRY, register } from '../core/registry.js';
import { PRODUCT_MODELS } from '../data/product-models.js';
import { importModelFiles, modelFrame, unb64, tx } from './model-import.js';

const CAT = 'Sinks & hobs';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Model points in definition-local mm (before any drop). */
function localPoints(spec, asset, step = 3) {
  const F = modelFrame({ ...spec, drop: 0 }), out = [];
  for (const p of asset.parts) {
    const a = unb64(p.pos, Float32Array);
    for (let i = 0; i < a.length; i += 3 * step) {
      const v = spec.up === 'y' ? [a[i], -a[i + 2], a[i + 1]] : [a[i], a[i + 1], a[i + 2]];
      out.push([F.off[0] + v[0] * F.s[0], F.off[1] + v[1] * F.s[1], F.off[2] + v[2] * F.s[2]]);
    }
  }
  return { pts: out, size: F.size };
}

/** Drop below the surface and the worktop cut-out, from the geometry. */
export function fitToWorktop(spec, asset, kind) {
  let { pts, size } = localPoints(spec, asset);
  if (kind === 'hob' && size[1] < size[2] / 4) { // modelled standing up: lay it flat
    spec.up = spec.up === 'y' ? 'z' : 'y';
    ({ pts, size } = localPoints(spec, asset));
  }
  const [W, D, H] = size;
  let drop;
  if (kind === 'sink') {
    const e = Math.max(4, 0.03 * Math.min(W, D)), top = (f) => Math.max(-Infinity, ...pts.filter(f).map((p) => p[2]));
    const rims = [top((p) => p[0] < e), top((p) => p[0] > W - e), top((p) => p[1] < e), top((p) => p[1] > D - e)].filter(Number.isFinite);
    const rim = rims.length ? Math.min(...rims) : H;
    drop = Math.max(0, rim - Math.min(6, rim * 0.03)); // the rim rests on the worktop
  } else drop = Math.max(0, H - Math.min(6, H * 0.15)); // the glass stands just above the worktop
  const below = pts.filter((p) => p[2] < drop - 10);
  let cut = null;
  if (below.length > 4) {
    const xs = below.map((p) => p[0]), ys = below.map((p) => p[1]), m = 4;
    const x0 = Math.max(10, Math.min(...xs) - m), x1 = Math.min(W - 10, Math.max(...xs) + m), y0 = Math.max(10, Math.min(...ys) - m), y1 = Math.min(D - 10, Math.max(...ys) + m);
    if (x1 - x0 > 60 && y1 - y0 > 60) cut = { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), d: Math.round(y1 - y0), r: kind === 'sink' ? 10 : 0 };
  }
  Object.assign(spec, { drop: Math.round(drop * 10) / 10, place: 'surface', cutKind: kind, tag: kind === 'hob' ? 'Appliances' : 'Accessories' });
  if (kind === 'hob') spec.look = 'original'; // keep the printed cooking zones; sinks take PROFIN metals and stone
  if (cut) spec.cut = cut; else delete spec.cut;
  return spec;
}

async function filesOf(P) {
  const res = await fetch(P.file);
  if (!res.ok) throw new Error(`${P.file}: ${res.status}`);
  const text = await res.text(), base = P.file.replace(/[^/]+$/, '');
  const refs = [...new Set([...text.matchAll(/<init_from>([^<]+\.(?:jpe?g|png|bmp|gif|tif|tiff|webp))<\/init_from>/gi)].map((m) => m[1]))];
  const tex = await Promise.all(refs.map(async (r) => {
    const t = await fetch(base + r.split('/').map(encodeURIComponent).join('/'));
    return t.ok ? new File([await t.blob()], r.split('/').pop()) : null;
  }));
  return [new File([text], `${P.id}.dae`, { type: 'model/vnd.collada+xml' }), ...tex.filter(Boolean)];
}

const loaded = new Map(); // id → definition loaded this session but not placed yet (placing was cancelled)
/** Place a product model: the project's definition if it has one, else load and fit it. */
export async function placeProduct(app, id) {
  const P = PRODUCT_MODELS.find((x) => x.id === id), M = app.model;
  if (!P) return null;
  const have = [...M.definitions.values()].find((d) => d.kind === 'model' && d.spec?.product === id) || (M.assets.has(loaded.get(id)?.spec.asset) && loaded.get(id));
  if (have) { app.viewer.startPlacement(have); return have; }
  const h = app.busy?.begin?.(tx('Loading {name}…', { name: P.name }));
  let files;
  try { files = await filesOf(P); h?.end(true); } catch (e) { h?.end(false); app.toast(tx('Could not load {name}.', { name: P.name })); console.error(e); return null; }
  const def = await importModelFiles(app, files, { unit: 'm', place: false, library: false });
  if (!def) return null;
  fitToWorktop(def.spec, M.assets.get(def.spec.asset), P.kind);
  Object.assign(def, { label: P.name, name: M.uniqueName(P.name) });
  def.spec.product = id;
  loaded.set(id, def);
  app.viewer.startPlacement(def);
  app.toast(tx('{name}: click on the worktop to place it — R turns it.', { name: P.name }));
  return def;
}

const entries = () => PRODUCT_MODELS.map((P) => ({
  cat: CAT, kind: 'pmodel', key: P.id, title: tx(P.name), sub: P.kind === 'hob' ? tx('Hob · on the worktop') : tx('Sink · in the worktop'),
  meta: `${P.size[0]}×${P.size[1]}`, thumb: `<img src="${P.thumb}" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain"/>`, w: P.size[0], d: P.size[1], h: P.size[2],
}));
register.category(CAT);

(REGISTRY.onStart ||= []).push((app) => {
  if (typeof document === 'undefined') return;
  const ui = app.ui, baseEntries = ui.entries.bind(ui);
  ui.entries = () => [...baseEntries(), ...entries()];
  ui.renderCatalog?.();
  document.querySelector('#cat-list')?.addEventListener('click', (e) => {
    const it = e.target.closest('[data-kind="pmodel"]');
    if (it) placeProduct(app, it.dataset.key);
  });
});

register.sq({
  'Sinks & hobs': 'Lavamanë & pllaka zierje', 'Hob · on the worktop': 'Pllakë zierje · mbi pllakën e punës', 'Sink · in the worktop': 'Lavaman · në pllakën e punës',
  'Loading {name}…': 'Po ngarkohet {name}…', 'Could not load {name}.': '{name} nuk u ngarkua.', '{name}: click on the worktop to place it — R turns it.': '{name}: kliko mbi pllakën e punës për ta vendosur — R e rrotullon.',
  'Stainless sink with tap': 'Lavaman inoksi me rubinet', 'Black granite sink with drainer and tap': 'Lavaman graniti i zi me kullues dhe rubinet', 'Stainless sink with drainer and tap': 'Lavaman inoksi me kullues dhe rubinet',
  'Black sink with basket and tap': 'Lavaman i zi me shportë dhe rubinet', 'Square stainless sink with tap': 'Lavaman katror inoksi me rubinet', 'Black sink with drainer and pull-out tap': 'Lavaman i zi me kullues dhe rubinet me dush',
  'Black sink with tap': 'Lavaman i zi me rubinet', 'Black granite sink with tap': 'Lavaman graniti i zi me rubinet', 'Stainless sink with drainer': 'Lavaman inoksi me kullues', 'Round stainless sink': 'Lavaman i rrumbullakët inoksi',
  'Stainless sink': 'Lavaman inoksi', 'Stainless 1½-bowl sink': 'Lavaman inoksi me 1½ govatë', 'Black sink on a white base with tap': 'Lavaman i zi mbi bazë të bardhë me rubinet', 'Stainless sink with spring tap': 'Lavaman inoksi me rubinet me sustë',
  'Induction hob 60': 'Pllakë induksioni 60', 'Induction hob 58 with frame': 'Pllakë induksioni 58 me kornizë', 'Ceramic hob 58': 'Pllakë qeramike 58',
});
