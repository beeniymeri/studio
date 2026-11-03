// Offer register (this browser): every issued offer version is recorded with its number, client,
// project, date, total and status; the project itself (full project file + a small preview image)
// is kept in IndexedDB so it can be opened again from the list. Tabs: offers, projects, clients.
// The whole register can be exported / imported as a .json backup.

import { register } from '../core/registry.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (v, c = '€') => `${c} ${Number(v || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const LS = () => (typeof window !== 'undefined' ? window.localStorage : null);
const KEY = 'profin-offer-register';
const MAX = 1000;

export function loadRegister() { try { const v = JSON.parse(LS()?.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
const saveRegister = (l) => { try { LS()?.setItem(KEY, JSON.stringify(l.slice(-MAX))); } catch { /* storage full */ } };
/** Register entry for an offer version: { number, v, date, at, status, total, currency, project:{code,name}, client:{…} }. */
export function entryOf(P, snap, currency = '€') {
  return { number: snap.number || P.offer?.number || '', v: snap.v, date: snap.date || P.offer?.date || '', at: snap.at, status: snap.status || P.offer?.status || '', total: snap.totals?.total || 0, currency,
    project: { code: P.code || '', name: P.name || '' }, client: { name: P.client?.name || '', phone: P.client?.phone || '', email: P.client?.email || '', company: P.client?.company || '' } };
}
/** Add (or replace the same number + version). */
export function addEntry(list, e) { return [...list.filter((x) => !(x.number === e.number && x.v === e.v && x.project.code === e.project.code)), e]; }
/** Clients summed from the register: [{ name, phone, email, offers, total, last }]. */
export function clientsOf(list) {
  const m = new Map();
  for (const e of list) {
    const k = (e.client.name || '—').toLowerCase(), c = m.get(k) || { name: e.client.name || '—', phone: '', email: '', offers: new Set(), total: 0, last: '' };
    c.phone ||= e.client.phone; c.email ||= e.client.email;
    c.offers.add(e.number);
    if (e.at >= c.last) c.last = e.at;
    m.set(k, c);
  }
  // total of the latest version of each offer
  const latest = new Map();
  for (const e of list) { const k = `${e.project.code}|${e.number}`; if (!latest.has(k) || latest.get(k).v < e.v) latest.set(k, e); }
  for (const e of latest.values()) { const c = m.get((e.client.name || '—').toLowerCase()); if (c) c.total += e.total; }
  return [...m.values()].map((c) => ({ ...c, offers: c.offers.size })).sort((a, b) => b.last.localeCompare(a.last));
}

// ---------------------------------------------------------------- projects (IndexedDB)
const idb = () => new Promise((res, rej) => {
  if (typeof indexedDB === 'undefined') return rej(new Error('no IndexedDB'));
  const r = indexedDB.open('profin-studio', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('projects', { keyPath: 'code' }); };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const tx = async (mode, fn) => { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction('projects', mode), st = t.objectStore('projects'), r = fn(st); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error); }); };
export const putProject = (rec) => tx('readwrite', (st) => st.put(rec));
export const getProject = (code) => tx('readonly', (st) => st.get(code));
export const listProjects = async () => { const db = await idb(); return new Promise((res, rej) => { const r = db.transaction('projects').objectStore('projects').getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => rej(r.error); }); };
const delProject = (code) => tx('readwrite', (st) => st.delete(code));

function preview(app) {
  return new Promise((res) => {
    let url = '';
    try { url = app.viewer.screenshot(); } catch { return res(''); }
    if (typeof Image === 'undefined' || !url) return res('');
    const img = new Image();
    img.onload = () => { const w = 220, h = Math.round((img.height / img.width) * w) || 140, c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h); res(c.toDataURL('image/jpeg', 0.7)); };
    img.onerror = () => res('');
    img.src = url;
  });
}
/** Record an issued offer version and keep the project (called by project.js). */
export async function recordOffer(app, P, snap) {
  const cur = app.rates?.currency || '€';
  saveRegister(addEntry(loadRegister(), entryOf(P, snap, cur)));
  if (!P.code) return;
  try { await putProject({ code: P.code, name: P.name || '', client: P.client?.name || '', savedAt: new Date().toISOString(), preview: await preview(app), json: app.model.toJSON() }); } catch { /* no IndexedDB: the register still lists the offer */ }
}

// ---------------------------------------------------------------- dialog
async function registerDialog(app, tab = 'offers') {
  const list = loadRegister();
  let projects = [];
  try { projects = await listProjects(); } catch { /* none */ }
  let q = '';
  const render = () => {
    const ql = q.toLowerCase(), hit = (s) => !ql || s.toLowerCase().includes(ql);
    const tabs = [['offers', `Offers (${list.length})`], ['projects', `Projects (${projects.length})`], ['clients', 'Clients']];
    let h = `<div class="rtabs">${tabs.map(([k, l]) => `<button data-rg-tab="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="fields one"><label class="f"><span>Search</span><input data-rg-q value="${esc(q)}" placeholder="Number, client, project…"/></label></div>`;
    if (tab === 'offers') {
      const rows = [...list].reverse().filter((e) => hit(`${e.number} ${e.client.name} ${e.project.code} ${e.project.name} ${e.status}`));
      h += `<table class="grid"><thead><tr><th>Offer</th><th>Version</th><th>Date</th><th>Client</th><th>Project</th><th>Status</th><th class="num">Total</th><th></th></tr></thead><tbody>
        ${rows.map((e) => `<tr><td>${esc(e.number)}</td><td>v${e.v}</td><td>${esc(e.date)}</td><td>${esc(e.client.name)}</td><td>${esc(e.project.code)} ${esc(e.project.name)}</td><td>${esc(e.status)}</td><td class="num">${money(e.total, e.currency)}</td>
          <td>${projects.some((p) => p.code === e.project.code) ? `<button class="btn" data-rg-open="${esc(e.project.code)}">Open project</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8">No offers yet — offers are recorded when you issue a version or a quick offer.</td></tr>'}</tbody></table>`;
    }
    if (tab === 'projects') {
      const rows = [...projects].sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt))).filter((p) => hit(`${p.code} ${p.name} ${p.client}`));
      h += `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px">${rows.map((p) => `<div class="card" style="padding:8px">${p.preview ? `<img src="${p.preview}" style="width:100%;border-radius:4px"/>` : ''}<b>${esc(p.code)}</b> ${esc(p.name)}<br><span class="hint">${esc(p.client)} · ${esc(String(p.savedAt).slice(0, 16).replace('T', ' '))}</span>
        <div class="btn-row"><button class="btn primary" data-rg-open="${esc(p.code)}">Open</button><button class="btn" data-rg-del="${esc(p.code)}">Remove</button></div></div>`).join('') || '<p class="empty">No projects kept yet.</p>'}</div>`;
    }
    if (tab === 'clients') {
      const rows = clientsOf(list).filter((c) => hit(`${c.name} ${c.phone} ${c.email}`));
      h += `<table class="grid"><thead><tr><th>Client</th><th>Phone</th><th>E-mail</th><th class="num">Offers</th><th class="num">Offered (latest versions)</th><th>Last</th></tr></thead><tbody>
        ${rows.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.phone)}</td><td>${esc(c.email)}</td><td class="num">${c.offers}</td><td class="num">${money(c.total, list[0]?.currency)}</td><td>${esc(String(c.last).slice(0, 10))}</td></tr>`).join('') || '<tr><td colspan="6">No clients yet.</td></tr>'}</tbody></table>`;
    }
    return h + '<p class="hint">The register lives in this browser. Use “Back up” to keep a copy of the list and all kept projects in one file.</p>';
  };
  const body = app.modal('Offer register', render(), { actions: '<button class="btn" data-rg-backup>Back up…</button><button class="btn" data-rg-restore>Restore…</button>' });
  body.oninput = (e) => { if (e.target.dataset.rgQ === undefined) return; q = e.target.value; body.innerHTML = render(); const i = body.querySelector('[data-rg-q]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); };
  body.onclick = async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.rgTab) { tab = t.dataset.rgTab; body.innerHTML = render(); return; }
    if (t.dataset.rgOpen) {
      if (app.model.instances.size && !confirm('Open this project? Unsaved changes in the current one will be lost.')) return;
      const p = await getProject(t.dataset.rgOpen).catch(() => null);
      if (!p?.json) return app.toast('This project is not kept in this browser.');
      app.model.load(p.json); app.closeModal(); app.viewer.setView?.('iso'); app.toast(`Opened ${p.code}.`);
      return;
    }
    if (t.dataset.rgDel) { if (!confirm('Remove the kept copy of this project from this browser? Its offers stay in the register.')) return; await delProject(t.dataset.rgDel).catch(() => {}); projects = projects.filter((p) => p.code !== t.dataset.rgDel); body.innerHTML = render(); }
  };
  document.querySelector('[data-rg-backup]').onclick = async () => {
    let ps = [];
    try { ps = await listProjects(); } catch { /* none */ }
    app.download(`profin-register-${new Date().toISOString().slice(0, 10)}.json`, new Blob([JSON.stringify({ format: 'PROFIN_REGISTER', version: 1, offers: loadRegister(), projects: ps })], { type: 'application/json' }));
  };
  document.querySelector('[data-rg-restore]').onclick = () => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = async () => {
      try {
        const j = JSON.parse(await inp.files[0].text());
        if (j.format !== 'PROFIN_REGISTER') throw new Error('not a register backup');
        let l = loadRegister();
        for (const e of j.offers || []) if (e?.number != null && e.project && e.client) l = addEntry(l, e);
        saveRegister(l);
        let n = 0;
        for (const p of j.projects || []) if (p?.code && p.json?.definitions) { await putProject(p).catch(() => {}); n++; }
        app.toast(`Register restored: ${(j.offers || []).length} offers, ${n} projects.`);
        registerDialog(app, tab);
      } catch (err) { app.toast(`Could not restore: ${err.message}`); }
    };
    inp.click();
  };
}
register.command('offer-register', (app) => registerDialog(app), { menu: 'tools', label: 'Offer register…', group: 'Project', desc: 'Every issued offer, kept projects with previews and clients — in this browser' });

register.sq({
  'Offer register': 'Regjistri i ofertave', 'Offer register…': 'Regjistri i ofertave…', Offers: 'Ofertat', Projects: 'Projektet', Clients: 'Klientët', 'Open project': 'Hap projektin', Open: 'Hap', Remove: 'Hiq',
  'Back up…': 'Kopje rezervë…', 'Restore…': 'Rikthe…', 'No projects kept yet.': 'Ende pa projekte të ruajtura.', 'No clients yet.': 'Ende pa klientë.', 'Offered (latest versions)': 'Ofertuar (versionet e fundit)', Last: 'E fundit',
  'No offers yet — offers are recorded when you issue a version or a quick offer.': 'Ende pa oferta — ofertat regjistrohen kur lëshon një version ose ofertë të shpejtë.',
  'The register lives in this browser. Use “Back up” to keep a copy of the list and all kept projects in one file.': 'Regjistri ruhet në këtë shfletues. Përdor “Kopje rezervë” për të ruajtur listën dhe projektet në një skedar.',
  'Every issued offer, kept projects with previews and clients — in this browser': 'Çdo ofertë e lëshuar, projektet e ruajtura me pamje dhe klientët — në këtë shfletues',
  'This project is not kept in this browser.': 'Ky projekt nuk ruhet në këtë shfletues.',
});
