// Version history (automatic snapshots in IndexedDB, restorable) and the undo-step list.
//   - A version is saved automatically a few minutes after the first change since the last one, and on request
//     (File ▸ Save a version…). The newest 40 are kept. Restoring saves a "Before restore" version first.
//   - Edit ▸ Undo history… lists the recent steps; pick one to undo back to it.

import { REGISTRY } from '../core/registry.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const DB = 'profin-versions', STORE = 'versions', KEEP = 40, AUTO_MS = 3 * 60 * 1000;

function open() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { const s = r.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true }); s.createIndex('t', 't'); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => resolve(null);
  });
}
const tx = (db, mode, fn) => new Promise((resolve, reject) => { const t = db.transaction(STORE, mode); const req = fn(t.objectStore(STORE)); t.oncomplete = () => resolve(req?.result); t.onerror = () => reject(t.error); });

export async function listVersions() {
  const db = await open();
  if (!db) return [];
  const all = (await tx(db, 'readonly', (s) => s.getAll())) || [];
  return all.sort((a, b) => b.t - a.t).map(({ json, ...v }) => v); // without the payload
}
export async function saveVersion(app, name = '', auto = false) {
  const db = await open();
  if (!db) return null;
  const M = app.model;
  const json = JSON.stringify(M.toJSON({ assets: false }));
  const v = { t: Date.now(), name, auto, items: M.instances.size, units: [...M.instances.values()].filter((i) => M.definitions.get(i.defId)?.kind === 'cabinet').length, project: app.projectName(), bytes: json.length, json };
  await tx(db, 'readwrite', (s) => s.add(v));
  const all = (await tx(db, 'readonly', (s) => s.getAll())) || [];
  const extra = all.sort((a, b) => b.t - a.t).slice(KEEP);
  for (const e of extra) await tx(db, 'readwrite', (s) => s.delete(e.id));
  return v;
}
export async function getVersion(id) { const db = await open(); return db && tx(db, 'readonly', (s) => s.get(id)); }
async function deleteVersion(id) { const db = await open(); if (db) await tx(db, 'readwrite', (s) => s.delete(id)); }

const when = (t) => { const d = new Date(t), now = Date.now(), m = Math.round((now - t) / 60000); if (m < 1) return 'just now'; if (m < 60) return `${m} min ago`; if (m < 24 * 60 && new Date().getDate() === d.getDate()) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); return d.toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
const kb = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

export async function openVersions(app) {
  const list = await listVersions();
  const rows = list.map((v) => `<div class="item out-item ver-row" data-id="${v.id}"><div><div class="t1">${esc(v.name || (v.auto ? 'Automatic' : 'Saved version'))} <span class="muted">· ${esc(when(v.t))}</span></div><div class="t2">${esc(v.project)} · ${v.units} units · ${v.items} items · ${kb(v.bytes)}</div></div>
    <div class="row-actions"><button class="btn sm" data-restore="${v.id}">Restore</button><button class="icon-btn" data-del="${v.id}" title="Delete">✕</button></div></div>`).join('');
  const body = app.modal('Version history', `<p class="hint" style="margin-top:12px">Versions are saved in this browser automatically a few minutes after you change something, and whenever you save one yourself. Restoring keeps a "Before restore" version.</p>
    <div class="btn-row"><button class="btn primary" data-save-ver>Save a version now…</button><button class="btn" data-cmd="save">Download the project file</button></div>
    <div class="list ver-list">${rows || '<div class="empty"><b>No versions yet</b>They appear here as you work.</div>'}</div>`, { narrow: true });
  body.onclick = async (e) => {
    if (e.target.closest('[data-save-ver]')) { const name = prompt('Name for this version', ''); if (name === null) return; await saveVersion(app, name.trim()); return openVersions(app); }
    const d = e.target.closest('[data-del]');
    if (d) { await deleteVersion(Number(d.dataset.del)); return openVersions(app); }
    const r = e.target.closest('[data-restore]');
    if (r) {
      const v = await getVersion(Number(r.dataset.restore));
      if (!v) return;
      if (!confirm(`Restore the version from ${when(v.t)}? The current state is kept as "Before restore".`)) return;
      await saveVersion(app, 'Before restore');
      app.closeModal();
      app.model.load(JSON.parse(v.json));
      app.viewer.setView('iso');
      app.autosave();
      app.toast(`Version from ${when(v.t)} restored.`, 'ok');
    }
  };
}

export function openUndoHistory(app) {
  const M = app.model, steps = M.undoStack.slice().reverse(), redo = M.redoStack.slice().reverse();
  const row = (s, i, kind) => `<button class="hist-row ${kind}" data-n="${i + 1}" data-kind="${kind}"><span class="n">${kind === 'undo' ? '−' : '+'}${i + 1}</span><span>${esc(s.name)}</span></button>`;
  const body = app.modal('Undo history', `<p class="hint" style="margin-top:12px">Click a step to undo back to it (or redo forward to it). Each step is one change: a move, a swap, a resize…</p>
    ${redo.length ? `<h4>Redo</h4><div class="hist-list">${redo.map((s, i) => row(s, i, 'redo')).reverse().join('')}</div>` : ''}
    <h4>Done so far (newest first)</h4><div class="hist-list">${steps.map((s, i) => row(s, i, 'undo')).join('') || '<div class="empty">Nothing to undo.</div>'}</div>`, { narrow: true });
  body.onclick = (e) => {
    const b = e.target.closest('[data-n]');
    if (!b) return;
    const n = Number(b.dataset.n), fn = b.dataset.kind === 'undo' ? () => M.undo() : () => M.redo();
    app.closeModal();
    for (let i = 0; i < n; i++) fn();
    app.toast(`${b.dataset.kind === 'undo' ? 'Undone' : 'Redone'} ${n} step${n > 1 ? 's' : ''}.`, 'ok');
  };
}

export function installHistory(app) {
  let dirtySince = 0, timer = 0;
  const tick = async () => { timer = 0; if (!dirtySince) return; dirtySince = 0; try { await saveVersion(app, '', true); } catch (e) { console.warn('Version save failed', e); } };
  app.model.on((type) => {
    if (type !== 'op') return;
    if (!dirtySince) dirtySince = Date.now();
    if (!timer) timer = setTimeout(tick, AUTO_MS);
  });
  window.addEventListener('pagehide', () => { if (dirtySince) saveVersion(app, '', true); });
  REGISTRY.commands.versions ||= (A) => openVersions(A);
  REGISTRY.commands['save-version'] ||= async (A) => { const name = prompt('Name for this version', ''); if (name === null) return; await saveVersion(A, name.trim()); A.toast('Version saved.', 'ok'); };
  REGISTRY.commands['undo-history'] ||= (A) => openUndoHistory(A);
}
