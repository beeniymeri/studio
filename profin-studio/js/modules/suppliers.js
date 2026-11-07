// Supplier integrations (roadmap item 15): Tools ▸ Materials ▸ Supplier catalogues…
//   • Import a price list, a decor list (Egger, Kronospan …) or a hardware catalogue (Blum, Hettich …) from CSV, TSV,
//     XLSX (SheetJS, loaded on demand) or a PROFIN catalogue JSON. Columns are mapped once in a dialog (guessed from
//     the header) and the mapping is remembered for files with the same columns.
//   • Apply: hardware and price lists set the price book's per-code prices; decor lists add the decors as project
//     materials, priced per m².
//   • Hardware 3D: a catalogue row may carry a glTF URL; hinges and runners with that code are drawn with the model
//     (also in exploded views).
//   • Check for updates: a catalogue with a URL is fetched again and the price changes are listed before applying.
// The parsing is js/core/supplier-import.js. Must not import js/core/catalog.js statically.
import * as THREE from 'three';
import { register, REGISTRY } from '../core/registry.js';
import * as SI from '../core/supplier-import.js';
import { HINGES, RUNNERS, MECHANISMS, HANDLES } from '../data/hardware.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'profin-suppliers', MAPS = 'profin-supplier-maps', MODELS = 'profin-hw-models';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
export const catalogues = () => read(KEY, []);
const saveCatalogues = (l) => write(KEY, l);
/** Every hardware code PROFIN knows (catalogue data) — prices for other codes are kept but don't apply. */
export const knownCodes = () => [...HINGES, ...RUNNERS, ...MECHANISMS, ...HANDLES].map((x) => x.code).concat(['HG-PLATE', 'LG-ADJ', 'KB-CLIP', 'SP-PIN', 'WL-HANGER', 'CAM-15', 'DW-8X35', 'LED-STRIP']);

/** Rows of cells from a file: CSV / TSV / text, XLSX (SheetJS on demand) or a catalogue JSON ({ catalogue }). */
export async function rowsOfFile(file) {
  const name = file.name.toLowerCase();
  if (/\.json$/.test(name)) return { catalogue: SI.readCatalogue(await file.text()) };
  if (/\.xlsx?$/.test(name)) {
    const XLSX = await import('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/xlsx.mjs');
    const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
    return { rows: XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' }).map((r) => r.map((c) => String(c ?? '').trim())) };
  }
  return { rows: SI.parseDelimited(await file.text()) };
}

/** Apply a catalogue: prices into the company book, decors into the project. Returns a summary. */
export function applyCatalogue(app, cat) {
  if (cat.kind === 'decors') {
    const { mats, prices } = SI.decorMaterials(cat.items, cat.supplier);
    const have = new Set(app.model.materials.map((m) => m.code));
    const fresh = mats.filter((m) => !have.has(m.code));
    app.model.op(`Decors from ${cat.supplier}`, () => { app.model.materials.push(...fresh); app.model.emit('reset'); });
    const book = { ...app.book, decors: { ...(app.book.decors || {}), ...prices } };
    app.setPriceBook?.(book);
    return `${fresh.length} decor${fresh.length === 1 ? '' : 's'} added (${mats.length - fresh.length} already there), ${Object.keys(prices).length} priced per m².`;
  }
  const r = SI.applyPrices(app.book, cat.items, knownCodes());
  app.setPriceBook?.(r.book);
  const models = read(MODELS, {});
  let m = 0;
  for (const it of cat.items) { const c = it.profin || it.code; if (it.model && knownCodes().includes(c)) { models[c] = new URL(it.model, cat.url || location.href).href; m++; } }
  if (m) { write(MODELS, models); loadModels(app); }
  return `${r.matched.length} PROFIN code${r.matched.length === 1 ? '' : 's'} priced${r.unknown.length ? `, ${r.unknown.length} without a PROFIN code kept for reference` : ''}${m ? `, ${m} 3D model${m === 1 ? '' : 's'}` : ''}.`;
}

// ---------------------------------------------------------------- hardware 3D models by code
const MODEL_CACHE = new Map(); // url → THREE.Object3D (scene of the glTF) | Promise
async function loadModels(app) {
  const models = read(MODELS, {}), urls = [...new Set(Object.values(models))].filter((u) => !MODEL_CACHE.has(u));
  if (!urls.length) return;
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  await Promise.all(urls.map((u) => new GLTFLoader().loadAsync(u).then((g) => MODEL_CACHE.set(u, g.scene)).catch((e) => { console.warn('Hardware model', u, e.message); MODEL_CACHE.set(u, null); })));
  const V = app.viewer;
  V.templates?.clear?.();
  V.rebuildAll?.(true);
}
const HIDE = new THREE.MeshBasicMaterial({ visible: false });
/** The viewer's object for a hardware prim, with the supplier's model fitted into the prim's box. */
function withModel(obj, url) {
  const src = MODEL_CACHE.get(url);
  let o = null;
  obj?.traverse?.((c) => { if (!o && c.isMesh) o = c; }); // the prim's mesh (the viewer may wrap it with its edge lines)
  if (!src || !o) return obj;
  obj.traverse((c) => { if (c.isLineSegments) c.visible = false; }); // the placeholder's edges go with it
  const m = src.clone(true);
  m.rotation.x = Math.PI / 2; m.scale.setScalar(1000); // glTF: metres, Y up → mm, Z up
  m.updateMatrixWorld(true);
  const mb = new THREE.Box3().setFromObject(m), ms = mb.getSize(new THREE.Vector3()), mc = mb.getCenter(new THREE.Vector3());
  o.geometry.computeBoundingBox();
  const pb = o.geometry.boundingBox, ps = pb.getSize(new THREE.Vector3()), pc = pb.getCenter(new THREE.Vector3());
  const k = Math.min(ps.x / (ms.x || 1), ps.y / (ms.y || 1), ps.z / (ms.z || 1)) || 1;
  const holder = new THREE.Group();
  m.position.sub(mc); holder.add(m);
  holder.scale.setScalar(k); holder.position.copy(pc);
  holder.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.userData.hwModel = true; c.raycast = () => {}; } });
  o.add(holder);
  o.material = HIDE; // the placeholder keeps its place (picking, explode) and the model shows instead
  o.userData.hwModel = url;
  return obj;
}

// ---------------------------------------------------------------- dialog
async function dialog(app) {
  const body = app.modal('Supplier catalogues', '', { narrow: false });
  const st = { step: 'list', rows: null, header: 0, kind: 'hardware', supplier: '', map: {}, file: '', out: '' };
  const draw = () => {
    const L = catalogues();
    if (st.step === 'map') {
      const H = st.rows[st.header] || [], sample = st.rows.slice(st.header + 1, st.header + 6);
      const r = SI.itemsFrom(st.rows, st.map, st.kind, { header: st.header });
      body.innerHTML = `<p><b>${esc(st.file)}</b> — ${st.rows.length - st.header - 1} rows. Choose which column holds each field (guessed from the header; remembered for files with the same columns).</p>
        <div class="fields">${SI.KINDS[st.kind].fields.map(([f, label, req]) => `<label class="f"><span>${esc(label)}${req ? ' *' : ''}</span><select data-sp-map="${f}"><option value="">—</option>${H.map((h, i) => `<option value="${i}" ${st.map[f] === i ? 'selected' : ''}>${esc(h || `Column ${i + 1}`)}</option>`).join('')}</select></label>`).join('')}</div>
        <div class="sp-preview"><table class="grid"><thead><tr>${H.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${sample.map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        <p class="${r.problems.length ? 'warn' : 'hint'}">${r.items.length} item${r.items.length === 1 ? '' : 's'} read${r.problems.length ? ` · ${r.problems.length} problem${r.problems.length === 1 ? '' : 's'}: ${esc(r.problems.slice(0, 3).join(' · '))}` : ''}</p>
        <div class="btn-row"><button class="btn primary" data-sp="save" ${r.items.length ? '' : 'disabled'}>Import ${r.items.length} items</button><button class="btn" data-sp="back">Back</button></div>`;
      return;
    }
    body.innerHTML = `<p>Price lists, decor lists and hardware catalogues from your suppliers: CSV, TSV, Excel (XLSX) or a PROFIN catalogue file (JSON, with a version and an update URL).</p>
      <div class="sp-list">${L.map((c, i) => `<div class="sp-item"><div><b>${esc(c.supplier)}</b> <span class="hint-inline">${esc(SI.KINDS[c.kind].label)} · ${c.items.length} items${c.version ? ` · version ${esc(c.version)}` : ''} · ${new Date(c.importedAt).toLocaleDateString('en-GB')}</span></div>
        <div class="btn-row"><button class="btn sm primary" data-sp-apply="${i}">Apply</button>${c.url ? `<button class="btn sm" data-sp-update="${i}">Check for updates</button>` : ''}<button class="btn sm" data-sp-rm="${i}">Remove</button></div></div>`).join('') || '<p class="hint">No supplier catalogues yet.</p>'}</div>
      <h4>Import</h4>
      <div class="fields"><label class="f"><span>Supplier</span><input data-sp="supplier" value="${esc(st.supplier)}" placeholder="e.g. Egger, Blum"/></label>
      <label class="f"><span>What it is</span><select data-sp="kind">${Object.entries(SI.KINDS).map(([k, v]) => `<option value="${k}" ${k === st.kind ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select></label>
      <label class="f"><span>File</span><input type="file" data-sp="file" accept=".csv,.tsv,.txt,.xlsx,.xls,.json"/></label></div>
      <div data-sp-out>${st.out}</div>`;
  };
  const save = (cat) => { const L = catalogues().filter((c) => !(c.supplier === cat.supplier && c.kind === cat.kind)); L.unshift(cat); if (!saveCatalogues(L)) app.toast('Browser storage is full: the catalogue was not kept.', 'warn'); };
  body.onchange = async (e) => {
    const t = e.target;
    if (t.dataset.sp === 'supplier') st.supplier = t.value.trim();
    else if (t.dataset.sp === 'kind') st.kind = t.value;
    else if (t.dataset.spMap) { st.map[t.dataset.spMap] = t.value === '' ? undefined : +t.value; draw(); }
    else if (t.dataset.sp === 'file' && t.files[0]) {
      const f = t.files[0];
      try {
        const r = await rowsOfFile(f);
        if (r.catalogue) { save({ ...r.catalogue, importedAt: Date.now() }); st.out = `<p class="ok">${esc(r.catalogue.supplier)}: ${r.catalogue.items.length} items imported (version ${esc(r.catalogue.version)}).</p>`; draw(); return; }
        st.rows = r.rows; st.file = f.name; st.header = SI.headerRow(r.rows); st.supplier ||= f.name.replace(/\.[^.]+$/, '').split(/[_ -]/)[0];
        const sig = SI.signature(r.rows[st.header] || []), remembered = read(MAPS, {})[`${st.kind}:${sig}`];
        st.map = remembered || SI.guessMapping(r.rows[st.header] || [], st.kind);
        st.remembered = !!remembered;
        st.step = 'map'; draw();
      } catch (err) { st.out = `<p class="warn">${esc(err.message)}</p>`; draw(); }
    }
  };
  body.onclick = async (e) => {
    const b = e.target.closest('[data-sp],[data-sp-apply],[data-sp-update],[data-sp-rm],[data-sp-take]');
    if (!b || b.tagName === 'INPUT' || b.tagName === 'SELECT') return;
    try {
      if (b.dataset.sp === 'back') { st.step = 'list'; draw(); }
      else if (b.dataset.sp === 'save') {
        const { items } = SI.itemsFrom(st.rows, st.map, st.kind, { header: st.header });
        const maps = read(MAPS, {}); maps[`${st.kind}:${SI.signature(st.rows[st.header])}`] = st.map; write(MAPS, maps);
        save({ supplier: st.supplier || 'Supplier', kind: st.kind, version: new Date().toISOString().slice(0, 10), url: null, items, importedAt: Date.now() });
        st.step = 'list'; st.out = `<p class="ok">${items.length} items from ${esc(st.file)} imported. Apply puts them to use.</p>`; draw();
      } else if (b.dataset.spApply) { const msg = applyCatalogue(app, catalogues()[+b.dataset.spApply]); st.out = `<p class="ok">${esc(msg)}</p>`; draw(); app.toast(msg); }
      else if (b.dataset.spRm) { const L = catalogues(); L.splice(+b.dataset.spRm, 1); saveCatalogues(L); draw(); }
      else if (b.dataset.spUpdate) {
        const i = +b.dataset.spUpdate, old = catalogues()[i];
        const fresh = SI.readCatalogue(await (await fetch(old.url, { cache: 'no-cache' })).text());
        if (fresh.version === old.version) { st.out = `<p class="hint">${esc(old.supplier)} is up to date (version ${esc(old.version)}).</p>`; return draw(); }
        const d = SI.diffItems(old.items, fresh.items);
        st.pending = { i, cat: { ...fresh, url: fresh.url || old.url, importedAt: Date.now() } };
        st.out = `<div class="sp-diff"><p><b>${esc(old.supplier)}</b>: version ${esc(old.version)} → ${esc(fresh.version)} · ${d.changed.length} price change${d.changed.length === 1 ? '' : 's'}, ${d.added.length} new, ${d.removed.length} gone.</p>
          <table class="grid"><thead><tr><th>Code</th><th>Item</th><th class="num">Was</th><th class="num">Now</th><th class="num">Change</th></tr></thead><tbody>${d.changed.slice(0, 30).map((c) => `<tr><td class="mono">${esc(c.code)}</td><td>${esc(c.name)}</td><td class="num">${c.from.toFixed(2)}</td><td class="num">${c.to.toFixed(2)}</td><td class="num">${c.pct == null ? '' : `${c.pct > 0 ? '+' : ''}${c.pct.toFixed(1)} %`}</td></tr>`).join('')}</tbody></table>
          <div class="btn-row"><button class="btn primary" data-sp-take>Take the new version</button></div></div>`;
        draw();
      } else if ('spTake' in b.dataset && st.pending) {
        const L = catalogues(); L[st.pending.i] = st.pending.cat; saveCatalogues(L);
        const msg = applyCatalogue(app, st.pending.cat); st.pending = null; st.out = `<p class="ok">Updated. ${esc(msg)}</p>`; draw();
      }
    } catch (err) { st.out = `<p class="warn">${esc(err.message)}</p>`; draw(); }
  };
  draw();
}

register.command('supplier-catalogues', dialog, { menu: 'tools', label: 'Supplier catalogues…', group: 'Materials', desc: 'Price lists, decor lists and hardware catalogues (CSV, XLSX): map columns once, apply, check for updates' });
register.sq({ 'Supplier catalogues…': 'Katalogët e furnitorëve…', 'Supplier catalogues': 'Katalogët e furnitorëve', 'Check for updates': 'Kontrollo për përditësime', Apply: 'Zbato', 'Take the new version': 'Merr versionin e ri', 'No supplier catalogues yet.': 'Ende pa katalogë furnitorësh.' });

(REGISTRY.onStart ||= []).push((app) => {
  const V = app.viewer, base = V.primObject;
  V.primObject = function (p, spec) {
    const o = base.call(this, p, spec), code = p?.hinge || p?.hw;
    if (!code) return o;
    const url = read(MODELS, {})[code];
    return url ? withModel(o, url) : o;
  };
  if (Object.keys(read(MODELS, {})).length) loadModels(app);
  const css = document.createElement('style');
  css.textContent = `.sp-item { border: 1px solid var(--line); border-radius: 8px; padding: 6px 8px; margin: 6px 0; display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .sp-preview { max-height: 180px; overflow: auto; margin: 6px 0; } .sp-preview td, .sp-preview th { white-space: nowrap; font-size: 12px; }`;
  document.head.appendChild(css);
});
