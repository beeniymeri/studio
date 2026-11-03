// Library tools for the Add tab: favourites (☆), recently used, usage counts, size filters in mm,
// sort options and a tokenised search (every word must match). Hooked into panels.js through
// REGISTRY.catalogView. State is per browser (localStorage 'profin-finder').
//
// Every item has one canonical id `<kind>:<key>` (library items: `lib:<name>`), used for
// favourites, recents and usage alike.

import { REGISTRY, register } from '../core/registry.js';
const LS = () => (typeof window !== 'undefined' ? window.localStorage : null); // browser only (no Node warning)

const KEY = 'profin-finder';
const VIRTUAL = ['Favourites', 'Recent', 'Most used'];
const DIMS = [['W', 'w', 'Width'], ['H', 'h', 'Height'], ['D', 'd', 'Depth']];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function load() {
  const d = { favs: [], recent: [], usage: {}, filt: {}, sort: 'default' };
  try { return { ...d, ...(JSON.parse(LS()?.getItem(KEY) || 'null') || {}) }; } catch { return d; }
}
let S = load();
const save = () => { try { LS()?.setItem(KEY, JSON.stringify(S)); } catch { /* storage unavailable */ } };

export const entryId = (e) => (e.kind === 'lib' ? `lib:${e.title}` : `${e.kind}:${e.key}`);
/** Search: lower-case words, all must occur (in any order) in the item's text. */
export function matches(e, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${e.title} ${e.sub} ${e.cat} ${e.key} ${e.w ?? ''}×${e.h ?? ''}×${e.d ?? ''} ${e.w ?? ''}x${e.h ?? ''}x${e.d ?? ''}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}
export function filterActive(f = S.filt) { return DIMS.some(([k]) => f[`min${k}`] > 0 || f[`max${k}`] > 0); }
/** Size filter in millimetres; items without a size (accessories, openings) drop out while it is active. */
export function passesSize(e, f = S.filt) {
  if (!filterActive(f)) return true;
  for (const [k, p] of DIMS) {
    const v = e[p];
    const lo = f[`min${k}`], hi = f[`max${k}`];
    if ((lo > 0 || hi > 0) && !(v > 0)) return false;
    if (lo > 0 && v < lo) return false;
    if (hi > 0 && v > hi) return false;
  }
  return true;
}

const SORTS = {
  name: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }),
  usage: (a, b) => (S.usage[entryId(b)] || 0) - (S.usage[entryId(a)] || 0) || SORTS.name(a, b),
  width: (a, b) => (a.w || 1e9) - (b.w || 1e9) || SORTS.name(a, b),
  width_desc: (a, b) => (b.w || 0) - (a.w || 0) || SORTS.name(a, b),
  height: (a, b) => (a.h || 1e9) - (b.h || 1e9) || SORTS.name(a, b),
  depth: (a, b) => (a.d || 1e9) - (b.d || 1e9) || SORTS.name(a, b),
};

const view = {
  chips: () => VIRTUAL,
  isVirtual: (cat) => VIRTUAL.includes(cat),
  /** The list to show for the current chip / search, filtered and sorted. */
  filter(all, { cat, query }) {
    let list;
    if (query) list = all.filter((e) => matches(e, query));
    else if (cat === 'Favourites') list = all.filter((e) => S.favs.includes(entryId(e)));
    else if (cat === 'Recent') { const pos = new Map(S.recent.map((id, i) => [id, i])); list = all.filter((e) => pos.has(entryId(e))).sort((a, b) => pos.get(entryId(a)) - pos.get(entryId(b))); }
    else if (cat === 'Most used') list = all.filter((e) => S.usage[entryId(e)] > 0).sort(SORTS.usage);
    else list = all.filter((e) => e.cat === cat);
    list = list.filter((e) => passesSize(e));
    if (SORTS[S.sort]) list = [...list].sort(SORTS[S.sort]);
    return list;
  },
  empty(cat) {
    if (cat === 'Favourites') return 'No favourites yet — click ☆ on any item.';
    if (cat === 'Recent') return 'Items you place appear here.';
    if (cat === 'Most used') return 'Nothing placed yet.';
    return filterActive() ? 'Nothing in this size range.' : 'Nothing found.';
  },
  decorate(e) {
    const id = entryId(e), fav = S.favs.includes(id), n = S.usage[id] || 0;
    return `<span class="lt-badges">${n ? `<span class="lt-use" title="Times used">${n}×</span>` : ''}<button class="icon-btn lt-fav ${fav ? 'on' : ''}" data-fav="${esc(id)}" title="${fav ? 'Remove from favourites' : 'Add to favourites'}">${fav ? '★' : '☆'}</button></span>`;
  },
  toggleFav(id) { S.favs = S.favs.includes(id) ? S.favs.filter((x) => x !== id) : [...S.favs, id]; save(); },
  /** Record that an item was picked for placing (usage count + most-recent list). */
  touch(e) {
    const id = entryId(e);
    S.usage[id] = (S.usage[id] || 0) + 1;
    S.recent = [id, ...S.recent.filter((x) => x !== id)].slice(0, 40);
    save();
  },
  toolbar(shown) {
    const f = S.filt, on = filterActive();
    const inp = (k) => `<input type="number" min="0" step="10" data-lt="${k}" value="${f[k] || ''}" placeholder="${k.startsWith('min') ? 'min' : 'max'}"/>`;
    return `<details class="lt-tools" ${on || S.open ? 'open' : ''}><summary>Size filter & sort${on ? ' · on' : ''}<span class="lt-count">${shown} shown</span></summary>
      <div class="lt-grid">${DIMS.map(([k, , label]) => `<span>${label} (mm)</span>${inp(`min${k}`)}${inp(`max${k}`)}`).join('')}
      <span>Sort</span><select data-lt="sort">${[['default', 'Catalogue order'], ['name', 'Name A–Z'], ['usage', 'Most used'], ['width', 'Width ↑'], ['width_desc', 'Width ↓'], ['height', 'Height ↑'], ['depth', 'Depth ↑']].map(([v, l]) => `<option value="${v}" ${S.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <button class="btn" data-lt-clear>Clear</button></div></details>`;
  },
  bindToolbar(el, rerender) {
    el.onchange = (e) => {
      const k = e.target.dataset.lt;
      if (!k) return;
      if (k === 'sort') S.sort = e.target.value; else S.filt[k] = Math.max(0, Number(e.target.value) || 0);
      save(); rerender();
    };
    el.onclick = (e) => { if (e.target.closest('[data-lt-clear]')) { S.filt = {}; S.sort = 'default'; save(); rerender(); } };
    el.ontoggle = null;
    el.querySelector('details')?.addEventListener('toggle', (e) => { S.open = e.target.open; save(); });
  },
  state: () => S,
  reset: () => { S = load(); },
};
REGISTRY.catalogView = view;

// ---------------------------------------------------------------- library bridge (.json)
// My library items ({ name, root, defs }) travel as { format: 'PROFIN_LIBRARY', version: 1, items }.
export function libraryFile(items) { return { format: 'PROFIN_LIBRARY', version: 1, exportedAt: new Date().toISOString(), items: JSON.parse(JSON.stringify(items)) }; }
const KNOWN = new Set(['cabinet', 'accessory', 'panel', 'worktop', 'group']);
/** Check and clean items from a library file → { items, skipped }. Names already in `have` get a suffix. */
export function readLibrary(src, have = []) {
  const j = typeof src === 'string' ? JSON.parse(src) : src;
  const arr = Array.isArray(j) ? j : j?.format === 'PROFIN_LIBRARY' ? j.items : j?.format === 'PROFIN_UNIT' ? [j] : null;
  if (!Array.isArray(arr)) throw new Error('not a PROFIN library file');
  const names = new Set(have.map((x) => x.name)), items = [], skipped = [];
  for (const it of arr) {
    const defs = Array.isArray(it?.defs) ? it.defs : [], ids = new Set(defs.map((d) => d?.id));
    const ok = it && typeof it.name === 'string' && defs.length && ids.has(it.root) && defs.every((d) => d && d.id && d.spec && (KNOWN.has(d.kind) || REGISTRY.defKinds[d.kind]))
      && defs.every((d) => d.kind !== 'group' || (Array.isArray(d.spec.children) && d.spec.children.every((c) => ids.has(c.defId))));
    if (!ok) { skipped.push(String(it?.name || '?')); continue; }
    let name = it.name.slice(0, 80), k = 2;
    while (names.has(name)) name = `${it.name.slice(0, 74)} (${k++})`;
    names.add(name);
    const ordered = [defs.find((d) => d.id === it.root), ...defs.filter((d) => d.id !== it.root)]; // placeLibrary places defs[0]
    items.push({ name, root: it.root, defs: JSON.parse(JSON.stringify(ordered)) });
  }
  return { items, skipped };
}
const saveLib = (app) => { try { LS()?.setItem('profin-library', JSON.stringify(app.library)); } catch { /* storage unavailable */ } app.ui?.renderCatalog?.(); };
register.command('library-export', (app) => {
  if (!app.library.length) return app.toast('My library is empty — select a unit and use “Save to My library” first.');
  const pick = new Set(app.library.map((_, i) => i));
  const body = app.modal('Export library items', `<div class="list">${app.library.map((L, i) => `<label class="check"><input type="checkbox" data-lx="${i}" checked/> ${esc(L.name)} <span class="hint">${L.defs.length} definition${L.defs.length > 1 ? 's' : ''}</span></label>`).join('')}</div>
    <p class="hint">The file can be imported in any PROFIN Studio (Tools › Import library items).</p>`, { narrow: true, actions: '<button class="btn primary" data-lx-go>Export</button>' });
  body.onchange = (e) => { const i = e.target.dataset.lx; if (i == null) return; if (e.target.checked) pick.add(Number(i)); else pick.delete(Number(i)); };
  document.querySelector('[data-lx-go]').onclick = () => {
    const items = app.library.filter((_, i) => pick.has(i));
    if (!items.length) return app.toast('Tick at least one item.');
    app.download('profin-library.json', new Blob([JSON.stringify(libraryFile(items), null, 1)], { type: 'application/json' }));
    app.closeModal();
  };
}, { menu: 'tools', label: 'Export library items…', group: 'Tools', desc: 'Save My library items to a .json file' });
register.command('library-import', (app) => {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = async () => {
    try {
      const r = readLibrary(await inp.files[0].text(), app.library);
      app.library.push(...r.items);
      saveLib(app);
      app.toast(`${r.items.length} item${r.items.length === 1 ? '' : 's'} added to My library${r.skipped.length ? ` · ${r.skipped.length} skipped (incomplete)` : ''}.`);
    } catch (e) { app.toast(`Could not import: ${e.message}`); }
  };
  inp.click();
}, { menu: 'tools', label: 'Import library items…', group: 'Tools', desc: 'Add units and groups from a library .json file to My library' });

// ---------------------------------------------------------------- file-based library: one .json file per saved unit, in a folder
// With the File System Access API (Chrome / Edge) PROFIN reads and writes a folder you choose and
// remembers it; elsewhere the files are opened with a file / folder picker and saved as downloads.
/** One saved unit or group as its own file. */
export const unitFile = (it) => ({ format: 'PROFIN_UNIT', version: 1, savedAt: new Date().toISOString(), name: it.name, root: it.root, defs: JSON.parse(JSON.stringify(it.defs)) });
export const unitFileName = (name) => `${String(name || 'unit').normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'unit'}.profin-unit.json`;
const FS_OK = () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
const idb = (mode, fn) => new Promise((res, rej) => {
  try {
    const rq = indexedDB.open('profin-library-folder', 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore('h');
    rq.onerror = () => rej(rq.error);
    rq.onsuccess = () => { const tx = rq.result.transaction('h', mode), r = fn(tx.objectStore('h')); tx.oncomplete = () => res(r?.result); tx.onerror = () => rej(tx.error); };
  } catch (e) { rej(e); }
});
const FOLDER = { handle: null };
async function folderHandle(ask) {
  if (!FOLDER.handle) FOLDER.handle = await idb('readonly', (s) => s.get('dir')).catch(() => null) || null;
  if (FOLDER.handle && (await FOLDER.handle.queryPermission?.({ mode: 'readwrite' })) !== 'granted' && ask) await FOLDER.handle.requestPermission?.({ mode: 'readwrite' });
  if (!FOLDER.handle && ask) { FOLDER.handle = await window.showDirectoryPicker({ id: 'profin-library', mode: 'readwrite' }); idb('readwrite', (s) => s.put(FOLDER.handle, 'dir')).catch(() => {}); }
  return FOLDER.handle;
}
/** Every unit in a set of files: [{ file, items, skipped, error }]. */
export function readFileSet(files, have = []) {
  const all = [...have];
  return files.map(({ name, text }) => {
    try { const r = readLibrary(text, all); all.push(...r.items); return { file: name, items: r.items, skipped: r.skipped }; } catch (e) { return { file: name, items: [], skipped: [], error: e.message }; }
  });
}
async function listFolder(dir) {
  const out = [];
  for await (const [name, h] of dir.entries()) if (h.kind === 'file' && /\.json$/i.test(name)) out.push({ name, text: await (await h.getFile()).text() });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
async function writeFolder(dir, items) {
  for (const it of items) { const fh = await dir.getFileHandle(unitFileName(it.name), { create: true }), w = await fh.createWritable(); await w.write(JSON.stringify(unitFile(it), null, 1)); await w.close(); }
}
function pickFiles(folder) {
  return new Promise((res) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.multiple = true; inp.accept = '.json,application/json';
    if (folder) inp.webkitdirectory = true;
    inp.onchange = async () => res(await Promise.all([...inp.files].filter((f) => /\.json$/i.test(f.name)).map(async (f) => ({ name: f.webkitRelativePath || f.name, text: await f.text() }))));
    inp.click();
  });
}
function folderDialog(app, found = null) {
  const fs = FS_OK(), name = FOLDER.handle?.name;
  const rows = found ? found.map((r, k) => `<tr><td>${esc(r.file)}</td><td>${r.error ? `<span style="color:var(--danger)">${esc(r.error)}</span>` : r.items.map((i) => esc(i.name)).join(', ') || '—'}</td><td>${r.items.length ? `<button class="btn" data-lf-add="${k}">Add</button>` : ''}</td></tr>`).join('') : '';
  const body = app.modal('Library folder', `<p class="hint">Saved units and groups as files — one <code>.profin-unit.json</code> per item — so a library can live in a shared folder, be copied to another computer or kept in version control.
      ${fs ? `${name ? `Folder: <b>${esc(name)}</b>.` : 'No folder chosen yet.'}` : 'This browser cannot open folders directly: files are opened with a picker and saved as downloads.'}</p>
    <div class="btn-row">${fs ? `<button class="btn" data-lf-choose>${name ? 'Change folder…' : 'Choose a folder…'}</button>${name ? '<button class="btn" data-lf-read>Read the folder</button>' : ''}` : '<button class="btn" data-lf-open-dir>Open a folder…</button><button class="btn" data-lf-open>Open files…</button>'}
      <button class="btn primary" data-lf-save ${app.library.length ? '' : 'disabled'}>Save My library ${fs && name ? 'to the folder' : 'as files'} (${app.library.length})</button></div>
    ${found ? `<table class="grid"><thead><tr><th>File</th><th>Items</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="3">No .json files found.</td></tr>'}</tbody></table>${found.some((r) => r.items.length) ? '<div class="btn-row"><button class="btn primary" data-lf-addall>Add all to My library</button></div>' : ''}` : ''}`, { narrow: true });
  const add = (list) => { const fresh = readLibrary({ format: 'PROFIN_LIBRARY', items: list.flatMap((r) => r.items) }, app.library).items; app.library.push(...fresh); saveLib(app); app.toast(`${fresh.length} item${fresh.length === 1 ? '' : 's'} added to My library.`); };
  const show = async (files) => folderDialog(app, readFileSet(files, app.library));
  body.onclick = async (e) => {
    try {
      if (e.target.closest('[data-lf-choose]')) { FOLDER.handle = null; await idb('readwrite', (s) => s.delete('dir')).catch(() => {}); const d = await folderHandle(true); return show(await listFolder(d)); }
      if (e.target.closest('[data-lf-read]')) return show(await listFolder(await folderHandle(true)));
      if (e.target.closest('[data-lf-open-dir]')) return show(await pickFiles(true));
      if (e.target.closest('[data-lf-open]')) return show(await pickFiles(false));
      if (e.target.closest('[data-lf-save]')) {
        if (fs) { const d = await folderHandle(true); await writeFolder(d, app.library); app.toast(`${app.library.length} file${app.library.length === 1 ? '' : 's'} saved in “${d.name}”.`); return show(await listFolder(d)); }
        app.library.forEach((it, k) => setTimeout(() => app.download(unitFileName(it.name), new Blob([JSON.stringify(unitFile(it), null, 1)], { type: 'application/json' })), k * 300));
        return app.toast(`${app.library.length} file${app.library.length === 1 ? '' : 's'} downloaded — keep them together in one folder.`);
      }
      const a = e.target.closest('[data-lf-add]');
      if (a) { add([found[Number(a.dataset.lfAdd)]]); a.disabled = true; return; }
      if (e.target.closest('[data-lf-addall]')) { add(found.filter((r) => r.items.length)); app.closeModal(); }
    } catch (err) { if (err?.name !== 'AbortError') app.toast(`Library folder: ${err.message}`); }
  };
}
register.command('library-folder', (app) => folderDialog(app), { menu: 'tools', label: 'Library folder…', group: 'Tools', desc: 'Read and save My library as one .json file per unit in a folder' });
register.command('library-save-file', async (app) => {
  const sel = app.model.selected();
  if (sel.length !== 1) return app.toast('Select one unit or group first.');
  const root = app.model.definitions.get(sel[0].defId), defs = [];
  const walk = (d) => { if (!d || defs.some((x) => x.id === d.id)) return; defs.push(JSON.parse(JSON.stringify(d))); if (d.kind === 'group') d.spec.children.forEach((c) => walk(app.model.definitions.get(c.defId))); };
  walk(root);
  const it = { name: root.label || root.name, root: root.id, defs };
  try {
    if (FS_OK()) { const d = await folderHandle(true); await writeFolder(d, [it]); return app.toast(`“${it.name}” saved as ${unitFileName(it.name)} in “${d.name}”.`); }
    app.download(unitFileName(it.name), new Blob([JSON.stringify(unitFile(it), null, 1)], { type: 'application/json' }));
  } catch (err) { if (err?.name !== 'AbortError') app.toast(`Could not save: ${err.message}`); }
}, { menu: 'tools', label: 'Save selection as a library file', group: 'Tools', desc: 'The selected unit or group as one .profin-unit.json file (in the library folder)' });

// "/" focuses the library search (when not typing somewhere else)
if (typeof window !== 'undefined') {
  const st = document.createElement('style');
  st.textContent = `.item:has(> .lt-badges) { grid-template-columns: 42px 1fr auto auto; }
    .lt-badges { display: inline-flex; align-items: center; gap: 2px; }
    .lt-use { font: 10px var(--mono); color: var(--muted); }
    .lt-fav { color: var(--muted); font-size: 14px; } .lt-fav.on { color: #d9a400; }
    .lt-tools { margin: 0 0 6px; font-size: 12px; } .lt-tools summary { cursor: pointer; color: var(--muted); display: flex; gap: 6px; }
    .lt-count { margin-left: auto; font: 11px var(--mono); }
    .lt-grid { display: grid; grid-template-columns: auto 1fr 1fr; gap: 4px 6px; align-items: center; margin-top: 6px; }
    .lt-grid input, .lt-grid select { width: 100%; min-width: 0; padding: 3px 5px; border: 1px solid var(--line-2); border-radius: 5px; background: var(--panel-2); color: var(--text); }
    .lt-grid select { grid-column: span 1; } .lt-grid .btn { padding: 3px 8px; }
    #cat-list .item.kb { outline: 2px solid var(--accent); outline-offset: -2px; background: var(--accent-soft); }`;
  document.head.appendChild(st);
  // arrow keys move through the list while typing in the search; Enter picks the highlighted item
  document.addEventListener('keydown', (e) => {
    if (e.target?.id !== 'cat-search' || !['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key)) return;
    const VL = document.querySelector('#cat-list')?._vl;
    if (VL?.virtual) { // long list: only part of it is in the DOM, so move by index
      const n = VL.items.length;
      if (e.key === 'Escape') { VL.kb = null; return VL.refresh(); }
      if (e.key === 'Enter') { if (VL.kb == null && n === 1) VL.kb = 0; if (VL.kb == null) return; e.preventDefault(); VL.scrollToIndex(VL.kb); document.querySelector(`#cat-list [data-vi="${VL.kb}"]`)?.click(); return; }
      e.preventDefault();
      VL.kb = e.key === 'ArrowDown' ? Math.min(n - 1, (VL.kb ?? -1) + 1) : Math.max(0, (VL.kb ?? 1) - 1);
      return VL.scrollToIndex(VL.kb);
    }
    const items = [...document.querySelectorAll('#cat-list .item')];
    if (!items.length) return;
    let i = items.findIndex((x) => x.classList.contains('kb'));
    if (e.key === 'Enter') { if (i < 0 && items.length === 1) i = 0; if (i >= 0) { e.preventDefault(); items[i].click(); } return; }
    if (e.key === 'Escape') { items.forEach((x) => x.classList.remove('kb')); return; }
    e.preventDefault();
    i = e.key === 'ArrowDown' ? Math.min(items.length - 1, i + 1) : Math.max(0, i - 1);
    items.forEach((x, k) => x.classList.toggle('kb', k === i));
    items[i].scrollIntoView({ block: 'nearest' });
  });
  window.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.shiftKey || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return; // Shift+/ is "?" (shortcut sheet)
    const s = document.querySelector('#cat-search');
    if (!s) return;
    e.preventDefault();
    document.querySelector('.tabs [data-tab="add"]')?.click();
    s.focus(); s.select();
  });
}

register.sq({
  Favourites: 'Të preferuarat', Recent: 'Të fundit', 'Most used': 'Më të përdorurat',
  'No favourites yet — click ☆ on any item.': 'Ende pa të preferuara — kliko ☆ te çdo element.', 'Items you place appear here.': 'Elementet që vendos shfaqen këtu.',
  'Nothing placed yet.': 'Ende asgjë e vendosur.', 'Nothing in this size range.': 'Asgjë në këto përmasa.', 'Times used': 'Herë të përdorura',
  'Add to favourites': 'Shto te të preferuarat', 'Remove from favourites': 'Hiq nga të preferuarat', 'Size filter & sort': 'Filtri i përmasave & renditja',
  'Width (mm)': 'Gjerësia (mm)', 'Height (mm)': 'Lartësia (mm)', 'Depth (mm)': 'Thellësia (mm)', Sort: 'Renditja', 'Catalogue order': 'Renditja e katalogut',
  'Export library items': 'Eksporto elementet e bibliotekës', 'Export library items…': 'Eksporto elementet e bibliotekës…', 'Import library items…': 'Importo elemente biblioteke…', Export: 'Eksporto', 'Tick at least one item.': 'Shëno të paktën një element.',
  'Save My library items to a .json file': 'Ruaj elementet e Bibliotekës sime në skedar .json', 'Add units and groups from a library .json file to My library': 'Shto elemente dhe grupe nga një skedar .json te Biblioteka ime',
  'My library is empty — select a unit and use “Save to My library” first.': 'Biblioteka ime është bosh — zgjidh një element dhe përdor “Ruaj te Biblioteka ime”.',
  'The file can be imported in any PROFIN Studio (Tools › Import library items).': 'Skedari mund të importohet në çdo PROFIN Studio (Mjetet › Importo elemente biblioteke).',
  'Library folder': 'Dosja e bibliotekës', 'Library folder…': 'Dosja e bibliotekës…', 'Choose a folder…': 'Zgjidh një dosje…', 'Change folder…': 'Ndrysho dosjen…', 'Read the folder': 'Lexo dosjen', 'Open a folder…': 'Hap një dosje…', 'Open files…': 'Hap skedarë…',
  'Add all to My library': 'Shtoji të gjitha te Biblioteka ime', Add: 'Shto', File: 'Skedari', Items: 'Elementet', 'No .json files found.': 'Nuk u gjetën skedarë .json.', 'No folder chosen yet.': 'Ende pa dosje të zgjedhur.',
  'This browser cannot open folders directly: files are opened with a picker and saved as downloads.': 'Ky shfletues nuk hap dosje drejtpërdrejt: skedarët hapen me zgjedhës dhe ruhen si shkarkime.',
  'Read and save My library as one .json file per unit in a folder': 'Lexo dhe ruaj Bibliotekën time si një skedar .json për çdo element në një dosje', 'Save selection as a library file': 'Ruaj zgjedhjen si skedar biblioteke',
  'The selected unit or group as one .profin-unit.json file (in the library folder)': 'Elementi ose grupi i zgjedhur si një skedar .profin-unit.json (në dosjen e bibliotekës)', 'Select one unit or group first.': 'Zgjidh fillimisht një element ose grup.',
  'Name A–Z': 'Emri A–Z', 'Width ↑': 'Gjerësia ↑', 'Width ↓': 'Gjerësia ↓', 'Height ↑': 'Lartësia ↑', 'Depth ↑': 'Thellësia ↑', Clear: 'Pastro', min: 'min', max: 'maks',
});
