// Material manager for imported textures (Materials tab → "My materials"): folders
// (create / rename / delete with in-use protection), moving materials between folders, bulk
// import of several photos or a whole folder at once, editing a material (name, use, scale,
// surface) and search/sort. Folder names live on the materials (model.materials[].folder, saved
// with the project); empty folders are remembered per browser. Hooked into panels.js through
// REGISTRY.materialView.
// Merged sources: the protected base colours (built in, cannot be deleted or renamed), this project's
// materials and "My library" — materials kept in this browser for every project (dedupe by name, use
// and picture; "Use in this project" copies one in, so the project file stays self-contained).

import { REGISTRY, register } from '../core/registry.js';
import { CUSTOM_GROUPS, BASE_COLOURS, LIBRARY, noteLibraryUse } from '../core/materials.js';
import { SUPPLIERS } from '../data/board-library.js';
const LS = () => (typeof window !== 'undefined' ? window.localStorage : null); // browser only (no Node warning)
// thumbs.js pulls in three.js: load it lazily so the module stays importable in Node
let swatchCSS = (k) => '#cccccc';
if (typeof window !== 'undefined') import('../ui/thumbs.js').then((m) => { swatchCSS = m.swatchCSS; }).catch(() => {});

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ALL = '__all__', NONE = '__none__', BASE = '__base__', LIB = '__lib__', SUP = '__sup__';
const FIXED = [ALL, NONE, BASE, LIB, SUP];
const RESERVED = ['base colours', 'my library', 'supplier boards'];
const LIBK = 'profin-mat-library';
export const library = () => { try { const v = JSON.parse(localStorage.getItem(LIBK) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const saveLibrary = (l) => { try { localStorage.setItem(LIBK, JSON.stringify(l)); return true; } catch { return false; } };
/** Same material? (name, use and picture) */
export const signature = (m) => { const s = String(m.image || m.color || ''); let h = 0; for (let i = 0; i < Math.min(s.length, 4000); i += 7) h = (h * 31 + s.charCodeAt(i)) | 0; return `${String(m.name).trim().toLowerCase()}|${m.group}|${s.length}|${h}`; };
/** Copy a project material into the browser library (dedupe). */
export function keepInLibrary(m) {
  const lib = library(), sig = signature(m);
  if (lib.some((x) => signature(x) === sig)) return 'exists';
  const { code, ...rest } = m;
  return saveLibrary([{ ...rest, code, savedAt: new Date().toISOString() }, ...lib].slice(0, 200)) ? 'ok' : 'full';
}
/** Copy a library material into the project (dedupe) → its project code. */
export function useFromLibrary(model, m) {
  const sig = signature(m), ex = model.materials.find((x) => signature(x) === sig);
  if (ex) return ex.code;
  const code = model.materials.some((x) => x.code === m.code) ? `U-${Date.now().toString(36)}L` : m.code;
  const { savedAt, ...rest } = m;
  model.materials.push({ ...rest, code });
  return code;
}
const store = {
  get(k, d) { try { const v = LS().getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { LS().setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const ui = store.get('profin-mat-ui', { folder: ALL, sort: 'name', q: '' });
let emptyFolders = store.get('profin-mat-folders', []);
const saveUI = () => store.set('profin-mat-ui', ui);
const saveFolders = () => store.set('profin-mat-folders', emptyFolders);

/** Folder names: those used by materials plus remembered empty ones. */
export function folders(materials) {
  const s = new Set(emptyFolders);
  for (const m of materials) if (m.folder) s.add(m.folder);
  return [...s].sort((a, b) => a.localeCompare(b));
}
/** Is this material code used anywhere in the model (any definition or the room)? */
export function inUse(model, code) {
  return JSON.stringify([...model.definitions.values()].map((d) => d.spec)).includes(code) || JSON.stringify(model.room).includes(code);
}
export function inFolder(materials, folder) {
  if (folder === ALL) return materials;
  if (folder === NONE) return materials.filter((m) => !m.folder);
  return materials.filter((m) => m.folder === folder);
}
const SORTS = { name: (a, b) => a.name.localeCompare(b.name), folder: (a, b) => (a.folder || '').localeCompare(b.folder || '') || a.name.localeCompare(b.name), group: (a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name), newest: (a, b) => b.code.localeCompare(a.code) };

/** Downscale a photo to ≤1024 px, JPEG data URL + average colour (same as the single import). */
export function readImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read failed'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('not an image'));
      img.onload = () => {
        const k = Math.min(1, 1024 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0, c.width, c.height);
        const px = g.getImageData(0, 0, c.width, c.height).data;
        let r = 0, gg = 0, b = 0, n = 0;
        for (let i = 0; i < px.length; i += 4 * 37) { r += px[i]; gg += px[i + 1]; b += px[i + 2]; n++; }
        const color = '#' + [r, gg, b].map((v) => Math.round(v / Math.max(1, n)).toString(16).padStart(2, '0')).join('');
        resolve({ image: c.toDataURL('image/jpeg', 0.85), color, name: file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function pickFiles({ multiple = true, directory = false } = {}) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = multiple;
    if (directory) { inp.webkitdirectory = true; inp.setAttribute('webkitdirectory', ''); }
    inp.onchange = () => resolve([...(inp.files || [])].filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|bmp|gif)$/i.test(f.name)));
    inp.click();
  });
}

const opt = (v, l, cur) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`;
const folderOptions = (list, cur, { none = 'Unsorted', create = false } = {}) => opt('', none, cur || '') + list.map((f) => opt(f, f, cur)).join('') + (create ? opt('__new__', '+ New folder…', '') : '');

async function bulkImport(app, { directory = false } = {}) {
  const files = await pickFiles({ multiple: true, directory });
  if (!files.length) return;
  if (files.length > 60) { app.toast(`Only the first 60 of ${files.length} images are imported.`); files.length = 60; }
  const dirName = directory ? (files[0].webkitRelativePath || '').split('/')[0] : '';
  const target = dirName || (!FIXED.includes(ui.folder) ? ui.folder : '');
  app.toast(`Reading ${files.length} image${files.length > 1 ? 's' : ''}…`);
  const imgs = [];
  for (const f of files) { try { imgs.push(await readImage(f)); } catch { /* skip unreadable files */ } }
  if (!imgs.length) return app.toast('No readable images.');
  const list = folders(app.model.materials);
  const body = app.modal(`Import ${imgs.length} textures`, `<div class="mm-grid">${imgs.map((m, i) => `<label class="mm-thumb"><img src="${m.image}"/><input data-bn="${i}" value="${esc(m.name)}"/></label>`).join('')}</div>
    <div class="wiz-fields" style="margin-top:12px">
      <label class="f"><span>Folder</span><input data-b="folder" list="mm-folders" value="${esc(target)}" placeholder="Unsorted"/><datalist id="mm-folders">${list.map((f) => `<option value="${esc(f)}"></option>`).join('')}</datalist></label>
      <label class="f"><span>Use as</span><select data-b="group">${CUSTOM_GROUPS.map((g) => opt(g, g, ui.group || 'Fronts')).join('')}</select></label>
      <label class="f"><span>The photo shows (mm across)</span><input type="number" data-b="mm" value="600" step="50" min="10"/></label>
      <label class="f"><span>Surface</span><select data-b="roughness"><option value="0.75">Matt</option><option value="0.45" selected>Satin</option><option value="0.12">Gloss</option></select></label>
      <label class="f"><span>Board thickness (mm)</span><input type="number" data-b="t" value="18" min="1"/></label></div>
    <div class="wiz-foot"><button class="btn" data-close>Cancel</button><button class="btn primary" data-bulk-save>Add ${imgs.length} materials</button></div>`, { narrow: true });
  body.onclick = (e) => {
    if (!e.target.closest('[data-bulk-save]')) return;
    const v = Object.fromEntries([...body.querySelectorAll('[data-b]')].map((i) => [i.dataset.b, i.value]));
    const names = [...body.querySelectorAll('[data-bn]')].map((i) => i.value.trim());
    const folder = v.folder.trim() || undefined, stamp = Date.now().toString(36);
    const mats = imgs.map((m, i) => ({ code: `U-${stamp}${i.toString(36)}`, name: names[i] || m.name || `Texture ${i + 1}`, group: v.group, mm: Number(v.mm) || 600, roughness: Number(v.roughness), t: Number(v.t) || 18, color: m.color, image: m.image, ...(folder ? { folder } : {}) }));
    ui.group = v.group; if (folder) ui.folder = folder; saveUI();
    app.closeModal();
    app.model.op(`Import ${mats.length} textures`, () => { app.model.materials.push(...mats); app.model.emit('reset'); });
    app.toast(`${mats.length} materials added${folder ? ` to "${folder}"` : ''}.`);
  };
}

function editMaterial(app, code) {
  const M = app.model, m = M.materials.find((x) => x.code === code);
  if (!m) return;
  const list = folders(M.materials);
  const body = app.modal('Edit material', `<div style="display:grid;grid-template-columns:160px 1fr;gap:16px;margin-top:14px;align-items:start">
      <div class="mm-big" style="background:${swatchCSS(code)}"></div>
      <div class="wiz-fields">
        <label class="f"><span>Name</span><input data-e="name" value="${esc(m.name)}"/></label>
        <label class="f"><span>Folder</span><select data-e="folder">${folderOptions(list, m.folder)}</select></label>
        <label class="f"><span>Use as</span><select data-e="group">${CUSTOM_GROUPS.map((g) => opt(g, g, m.group)).join('')}</select></label>
        <label class="f"><span>The photo shows (mm across)</span><input type="number" data-e="mm" value="${m.mm}" step="50" min="10"/></label>
        <div class="btn-row">${[0.5, 1, 1.5, 2].map((k) => `<button class="btn" data-scale="${k}" title="Texture scale">${k * 100} %</button>`).join('')}</div>
        <label class="f"><span>Surface</span><select data-e="roughness">${[[0.75, 'Matt'], [0.45, 'Satin'], [0.12, 'Gloss']].map(([v, l]) => opt(v, l, [0.75, 0.45, 0.12].reduce((a, b) => (Math.abs(b - m.roughness) < Math.abs(a - m.roughness) ? b : a)))).join('')}</select></label>
        <label class="f"><span>Board thickness (mm)</span><input type="number" data-e="t" value="${m.t || 18}" min="1"/></label>
      </div></div>
      <p class="hint">${inUse(M, code) ? 'In use in this project — changes show everywhere it is painted.' : 'Not used yet.'}</p>
      <div class="wiz-foot"><button class="btn" data-close>Cancel</button><button class="btn primary" data-edit-save>Save</button></div>`, { narrow: true });
  const base = m.mm;
  body.onclick = (e) => {
    const sc = e.target.closest('[data-scale]');
    if (sc) { body.querySelector('[data-e="mm"]').value = Math.round(base * Number(sc.dataset.scale)); return; }
    if (!e.target.closest('[data-edit-save]')) return;
    const v = Object.fromEntries([...body.querySelectorAll('[data-e]')].map((i) => [i.dataset.e, i.value]));
    app.closeModal();
    M.op('Edit material', () => {
      Object.assign(m, { name: v.name.trim() || m.name, group: v.group, mm: Math.max(10, Number(v.mm) || m.mm), roughness: Number(v.roughness), t: Number(v.t) || m.t || 18 });
      if (v.folder) m.folder = v.folder; else delete m.folder;
    });
    app.viewer.setStyle({}); // drop cached materials so the new scale/surface shows
  };
}

function deleteFolder(app, name) {
  const M = app.model, inside = M.materials.filter((m) => m.folder === name);
  if (!inside.length) { emptyFolders = emptyFolders.filter((f) => f !== name); saveFolders(); ui.folder = ALL; saveUI(); app.ui.renderMaterials(); return app.toast(`Folder "${name}" deleted.`); }
  const used = inside.filter((m) => inUse(M, m.code));
  const msg = used.length
    ? `Delete folder "${name}"?\n${inside.length - used.length} unused material(s) are removed. ${used.length} in use in this project are kept and moved to Unsorted.`
    : `Delete folder "${name}" and its ${inside.length} material(s)?`;
  if (!confirm(msg)) return;
  M.op('Delete material folder', () => {
    M.materials = M.materials.filter((m) => m.folder !== name || used.includes(m));
    for (const m of used) delete m.folder;
    M.emit('reset');
  });
  emptyFolders = emptyFolders.filter((f) => f !== name); saveFolders();
  ui.folder = ALL; saveUI();
  app.toast(used.length ? `Folder deleted · ${used.length} material(s) in use kept in Unsorted.` : 'Folder deleted.');
}

function renameFolder(app, name) {
  const n = (prompt('Folder name', name) || '').trim();
  if (!n || n === name) return;
  if (RESERVED.includes(n.toLowerCase())) return app.toast(`"${n}" is a built-in folder name.`);
  const M = app.model;
  emptyFolders = [...new Set(emptyFolders.map((f) => (f === name ? n : f)))]; saveFolders();
  if (M.materials.some((m) => m.folder === name)) M.op('Rename material folder', () => { for (const m of M.materials) if (m.folder === name) m.folder = n; });
  ui.folder = n; saveUI();
  app.ui.renderMaterials();
}

function newFolder(app) {
  const n = (prompt('New folder name', 'New folder') || '').trim();
  if (!n) return null;
  if (RESERVED.includes(n.toLowerCase())) { app.toast(`"${n}" is a built-in folder name.`); return null; }
  if (!folders(app.model.materials).includes(n)) { emptyFolders.push(n); saveFolders(); }
  ui.folder = n; saveUI();
  app.ui.renderMaterials();
  return n;
}

// ---------------------------------------------------------------- supplier boards (js/data/board-library.js)
const LIB_MAX = 240; // tiles drawn at once; search narrows the rest
function supplierView(U) {
  const sup = SUPPLIERS.some((s) => s.id === ui.sup) ? ui.sup : '', q = (ui.lq || '').toLowerCase();
  const kinds = [...new Set(SUPPLIERS.map((s) => s.kind))];
  const list = LIBRARY.filter((m) => (!sup || m.supplier === sup) && (!q || `${m.name} ${m.kind}`.toLowerCase().includes(q)));
  const chip = (v, l, n) => `<button class="chip ${sup === v ? 'on' : ''}" data-mm-sup="${esc(v)}">${esc(l)} <span class="n">${n}</span></button>`;
  const tile = (m) => `<button class="mm-lib ${U.viewer.paintKey === m.code ? 'on' : ''}" data-paint="${m.code}" title="${esc(m.name)} · ${esc(m.kind)} · ${m.t} mm">${m.thumb ? `<img loading="lazy" alt="" src="${m.thumb}"/>` : `<i style="background:${m.color}"></i>`}<span>${esc(m.decor)}</span></button>`;
  return `<div class="mm-sup">${kinds.map((k) => `<div class="mm-kind"><b>${esc(k)}</b>${SUPPLIERS.filter((s) => s.kind === k).map((s) => chip(s.id, s.name, s.items.length)).join('')}</div>`).join('')}
    <div class="mm-filter"><input class="search" data-mm-lq placeholder="Search decor code or name…" value="${esc(ui.lq || '')}"/>${sup ? '<button class="btn" data-mm-sup="">All suppliers</button>' : ''}</div>
    ${!sup && !q ? '<p class="hint">Pick a supplier or search a decor code. Click a decor, then click surfaces to paint it — or choose it in a unit’s material list once it is used.</p>'
      : `<div class="mm-libgrid">${list.slice(0, LIB_MAX).map(tile).join('') || '<p class="hint">No decor matches.</p>'}</div>${list.length > LIB_MAX ? `<p class="hint">${LIB_MAX} of ${list.length} shown — search to narrow.</p>` : ''}`}</div></div>`;
}

const view = {
  html(U) {
    const M = U.model, mats = M.materials, list = folders(mats);
    if (!FIXED.includes(ui.folder) && !list.includes(ui.folder)) ui.folder = ALL;
    const q = (ui.q || '').toLowerCase();
    const shown = inFolder(mats, ui.folder).filter((m) => !q || `${m.name} ${m.folder || ''} ${m.group}`.toLowerCase().includes(q)).sort(SORTS[ui.sort] || SORTS.name);
    const chip = (v, l, n) => `<button class="chip ${ui.folder === v ? 'on' : ''}" data-mm-folder="${esc(v)}">${esc(l)} <span class="n">${n}</span></button>`;
    const real = !FIXED.includes(ui.folder), lib = library();
    return `<div class="pal-group mm-box"><span>My materials</span>
      <div class="btn-row mm-actions"><button class="btn" data-mm="one" title="Import one photo">+ Photo…</button><button class="btn" data-mm="bulk" title="Import several photos at once">+ Several…</button><button class="btn" data-mm="dir" title="Import a whole folder of photos">+ Folder of photos…</button><button class="btn" data-mm="new">+ New folder</button></div>
      <div class="chips">${chip(SUP, '🏭 Supplier boards', LIBRARY.length)}${chip(BASE, '🔒 Base colours', BASE_COLOURS.length)}${chip(LIB, '★ My library', lib.length)}${chip(ALL, 'All', mats.length)}${chip(NONE, 'Unsorted', mats.filter((m) => !m.folder).length)}${list.map((f) => chip(f, `📁 ${f}`, mats.filter((m) => m.folder === f).length)).join('')}</div>
      ${real ? `<div class="btn-row"><button class="btn" data-mm="rename">Rename folder</button><button class="btn danger" data-mm="delfolder">Delete folder</button></div>` : ''}
      ${mats.length ? `<div class="mm-filter"><input class="search" data-mm-q placeholder="Search my materials…" value="${esc(ui.q || '')}"/><select data-mm-sort>${[['name', 'Name'], ['folder', 'Folder'], ['group', 'Use'], ['newest', 'Newest']].map(([v, l]) => opt(v, l, ui.sort)).join('')}</select></div>` : ''}
      ${ui.folder === SUP ? supplierView(U)
      : ui.folder === BASE ? `<div class="list mm-list">${BASE_COLOURS.map((m) => `<div class="out-item item mm-row mm-fixed ${U.viewer.paintKey === m.code ? 'on' : ''}"><button class="mm-sw" data-paint="${m.code}" title="Paint with it" style="background:${m.color}"></button><span class="t2"><b>${esc(m.name)}</b><br>Base colour · any board · built in</span><span title="Built in — cannot be deleted">🔒</span></div>`).join('')}</div></div>`
      : ui.folder === LIB ? `<div class="list mm-list">${lib.map((m, i) => `<div class="out-item item mm-row mm-fixed"><span class="mm-sw" style="background:${m.image ? `url(${m.image}) center/cover` : m.color}"></span><span class="t2"><b>${esc(m.name)}</b><br>${esc(m.group)} · ${m.mm} mm${mats.some((x) => signature(x) === signature(m)) ? ' · in this project' : ''}</span><span style="display:flex;gap:3px"><button class="btn" data-mm-use="${i}" title="Copy it into this project and paint with it">Use</button><button class="icon-btn" data-mm-unlib="${i}" title="Remove from my library">✕</button></span></div>`).join('') || '<p class="hint">Keep materials here with ★ — they are then available in every project in this browser.</p>'}</div></div>`
      : `<div class="list mm-list">${shown.map((m) => `<div class="out-item item mm-row ${U.viewer.paintKey === m.code ? 'on' : ''}"><button class="mm-sw" data-paint="${m.code}" title="Paint with it" style="background:${swatchCSS(m.code)}"></button>
        <span class="t2"><b>${esc(m.name)}</b><br>${esc(m.group)} · ${m.mm} mm${inUse(M, m.code) ? ' · in use' : ''}</span>
        <select data-mm-move="${m.code}" title="Move to folder">${folderOptions(list, m.folder, { create: true })}</select>
        <span style="display:flex"><button class="icon-btn" data-mm-keep="${m.code}" title="Keep in my library (every project)">★</button><button class="icon-btn" data-mm-edit="${m.code}" title="Edit">✎</button><button class="icon-btn" data-delmat="${m.code}" title="Remove">✕</button></span></div>`).join('')
        || `<p class="hint">${mats.length ? 'No materials here.' : 'Import photos of your own boards, worktops, tiles or floors.'}</p>`}</div></div>`}`;
  },
  click(e, U) {
    const lp = e.target.closest('[data-paint^="L-"]');
    if (lp) noteLibraryUse(lp.dataset.paint); // a supplier decor joins the material lists once picked
    const A = U.app, b = e.target.closest('[data-mm], [data-mm-folder], [data-mm-edit], [data-mm-keep], [data-mm-use], [data-mm-unlib], [data-mm-sup]');
    if (!b) return false;
    if (b.dataset.mmSup !== undefined) { ui.sup = b.dataset.mmSup; saveUI(); U.renderMaterials(); return true; }
    if (b.dataset.mmKeep) { const m = U.model.materials.find((x) => x.code === b.dataset.mmKeep), r = m && keepInLibrary(m); A.toast(r === 'ok' ? `“${m.name}” kept in my library.` : r === 'exists' ? 'Already in my library.' : 'Browser storage is full — remove some library materials first.'); U.renderMaterials(); return true; }
    if (b.dataset.mmUse) { const m = library()[Number(b.dataset.mmUse)]; if (!m) return true; let code; U.model.op('Use library material', () => { code = useFromLibrary(U.model, m); U.model.emit('reset'); }); A.setPaint?.(code); U.renderMaterials(); A.toast(`“${m.name}” is in this project — click surfaces to paint it.`); return true; }
    if (b.dataset.mmUnlib) { const l = library(), m = l[Number(b.dataset.mmUnlib)]; if (m && confirm(`Remove “${m.name}” from my library? Projects that use it keep their copy.`)) { saveLibrary(l.filter((x) => x !== m)); U.renderMaterials(); } return true; }
    if (b.dataset.mmFolder) { ui.folder = b.dataset.mmFolder; saveUI(); U.renderMaterials(); return true; }
    if (b.dataset.mmEdit) { editMaterial(A, b.dataset.mmEdit); return true; }
    const act = b.dataset.mm, cur = !FIXED.includes(ui.folder) ? ui.folder : '';
    if (act === 'one') pickFiles({ multiple: false }).then(async (f) => { if (!f[0]) return; const { showImportTexture } = await import('../ui/dialogs.js'); showImportTexture(A, f[0], cur ? { folder: cur } : {}); }); // dynamic: dialogs.js reaches catalog.js
    if (act === 'bulk') bulkImport(A);
    if (act === 'dir') bulkImport(A, { directory: true });
    if (act === 'new') newFolder(A);
    if (act === 'rename' && cur) renameFolder(A, cur);
    if (act === 'delfolder' && cur) deleteFolder(A, cur);
    return true;
  },
  change(e, U) {
    const t = e.target, A = U.app, M = U.model;
    if (t.dataset.mmLq !== undefined) { ui.lq = t.value.trim(); saveUI(); U.renderMaterials(); return; }
    if (t.dataset.mmQ !== undefined) { ui.q = t.value.trim(); saveUI(); U.renderMaterials(); return; }
    if (t.dataset.mmSort !== undefined) { ui.sort = t.value; saveUI(); U.renderMaterials(); return; }
    const code = t.dataset.mmMove;
    if (!code) return;
    let f = t.value;
    if (f === '__new__') { f = (prompt('New folder name', 'New folder') || '').trim(); if (!f) return U.renderMaterials(); }
    const m = M.materials.find((x) => x.code === code);
    if (!m) return;
    M.op('Move material', () => { if (f) m.folder = f; else delete m.folder; });
    A.toast(f ? `Moved to "${f}".` : 'Moved to Unsorted.');
  },
};
REGISTRY.materialView = view;

if (typeof document !== 'undefined') {
  const st = document.createElement('style');
  st.textContent = `.mm-box .btn-row { flex-wrap: wrap; } .mm-actions .btn { padding: 4px 8px; font-size: 11.5px; }
    .mm-box .chip .n { font: 10px var(--mono); opacity: .7; }
    .mm-filter { display: flex; gap: 4px; margin: 4px 0; } .mm-filter .search { padding: 5px 8px; } .mm-filter select { max-width: 90px; }
    .mm-row { grid-template-columns: 30px 1fr 86px auto; gap: 5px; padding: 3px 5px; cursor: default; } .mm-row.mm-fixed { grid-template-columns: 30px 1fr auto; } span.mm-sw { display: block; }
    .mm-row select { width: 86px; font-size: 11px; } .mm-sw { width: 28px; height: 28px; border-radius: 5px; border: 1px solid var(--line-2); cursor: pointer; }
    .mm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; max-height: 300px; overflow: auto; margin-top: 12px; }
    .mm-thumb { display: flex; flex-direction: column; gap: 3px; } .mm-thumb img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 6px; border: 1px solid var(--line); }
    .mm-thumb input { width: 100%; font-size: 11px; padding: 2px 4px; }
    .mm-sup .mm-kind { display: flex; flex-wrap: wrap; gap: 3px; align-items: center; margin: 3px 0; } .mm-sup .mm-kind b { font-size: 11px; width: 100%; opacity: .7; }
    .mm-libgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(62px, 1fr)); gap: 5px; max-height: 420px; overflow: auto; padding: 2px; }
    .mm-lib { display: flex; flex-direction: column; gap: 2px; padding: 2px; border: 1px solid var(--line); border-radius: 6px; background: none; cursor: pointer; min-width: 0; }
    .mm-lib.on { outline: 2px solid var(--accent, #0f6e6a); } .mm-lib img, .mm-lib i { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 4px; }
    .mm-lib span { font-size: 10px; line-height: 1.15; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .mm-big { width: 160px; height: 160px; border-radius: 8px; border: 1px solid var(--line); }`;
  document.head.appendChild(st);
}

register.sq({
  'Import one photo': 'Importo një foto', '+ Photo…': '+ Foto…', 'Import several photos at once': 'Importo disa foto njëherësh', '+ Several…': '+ Disa…',
  'Import a whole folder of photos': 'Importo një dosje me foto', '+ Folder of photos…': '+ Dosje me foto…', '+ New folder': '+ Dosje e re', All: 'Të gjitha', Unsorted: 'Pa dosje',
  'Rename folder': 'Riemërto dosjen', 'Delete folder': 'Fshi dosjen', 'Search my materials…': 'Kërko materialet e mia…', Name: 'Emri', Folder: 'Dosja', Use: 'Përdorimi', Newest: 'Më të rejat',
  'Paint with it': 'Ngjyros me të', 'Move to folder': 'Zhvendos në dosje', 'Edit': 'Ndrysho', 'Remove': 'Hiq', '+ New folder…': '+ Dosje e re…', 'No materials here.': 'Asnjë material këtu.',
  'Import photos of your own boards, worktops, tiles or floors.': 'Importo foto të pllakave, banakëve, pllakave të murit ose dyshemeve tuaja.',
  'Use as': 'Përdore si', '🔒 Base colours': '🔒 Ngjyrat bazë', '★ My library': '★ Biblioteka ime', 'Built in — cannot be deleted': 'E integruar — nuk fshihet', 'Copy it into this project and paint with it': 'Kopjoje në këtë projekt dhe ngjyros me të',
  'Remove from my library': 'Hiqe nga biblioteka ime', 'Keep in my library (every project)': 'Ruaje në bibliotekën time (çdo projekt)', 'Already in my library.': 'Është tashmë në bibliotekën time.',
  'Keep materials here with ★ — they are then available in every project in this browser.': 'Ruaj materiale këtu me ★ — pastaj janë në dispozicion në çdo projekt në këtë shfletues.', 'Browser storage is full — remove some library materials first.': 'Hapësira e shfletuesit është plot — hiq fillimisht disa materiale nga biblioteka.', 'The photo shows (mm across)': 'Fotoja tregon (mm gjerësi)', Surface: 'Sipërfaqja', Matt: 'Mat', Satin: 'Saten', Gloss: 'Me shkëlqim',
  'Board thickness (mm)': 'Trashësia e pllakës (mm)', Cancel: 'Anulo', Save: 'Ruaj', 'Edit material': 'Ndrysho materialin', 'Texture scale': 'Shkalla e teksturës',
  'In use in this project — changes show everywhere it is painted.': 'Në përdorim në këtë projekt — ndryshimet shfaqen kudo ku është ngjyrosur.', 'Not used yet.': 'Ende i papërdorur.',
});
register.sq({
  '🏭 Supplier boards': '🏭 Pllakat e furnitorëve', 'Search decor code or name…': 'Kërko kodin ose emrin e dekorit…', 'All suppliers': 'Të gjithë furnitorët',
  'Decor boards': 'Pllaka dekorative', 'Compact fronts': 'Fronte kompakte', 'Lacquer colours': 'Ngjyra llak', Worktops: 'Pllaka pune', 'Compact worktops': 'Pllaka pune kompakte', Floors: 'Dyshemetë',
  'No decor matches.': 'Asnjë dekor nuk përputhet.',
  'Pick a supplier or search a decor code. Click a decor, then click surfaces to paint it — or choose it in a unit’s material list once it is used.': 'Zgjidh një furnitor ose kërko kodin e dekorit. Kliko një dekor, pastaj kliko sipërfaqet për ta ngjyrosur — ose zgjidhe në listën e materialeve të një njësie pasi të jetë përdorur.',
});

// supplier decors a loaded project already uses join the material lists
(REGISTRY.onStart ||= []).push((app) => {
  const scan = () => { const s = JSON.stringify([[...app.model.definitions.values()].map((d) => d.spec), app.model.room]); noteLibraryUse(...new Set(s.match(/L-[a-z-]+-\d{3}/g) || [])); };
  scan();
  app.model.on((type) => { if (type === 'reset') scan(); });
});
