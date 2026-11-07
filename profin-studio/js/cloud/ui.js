// Cloud projects in the studio (server: ../../cloud/server.mjs, client: ./cloud.js).
//   • File ▸ Sign in to the cloud…: e-mail → sign-in link (the link opens the studio with #cloud-login=…; the
//     development server shows the link right away). Your account and sign-out are in the same dialog.
//   • File ▸ Cloud projects…: your companies' projects — open one, save this project there, see and open versions.
//   • File ▸ Save to the cloud: saves the project now (the first time it creates the cloud project).
//   • Offline first: the browser copy (autosave) stays the working copy. A project opened from or saved to the cloud
//     is synced after every change (2.5 s after the last one). Offline, changes wait and go out when the
//     connection is back. Every save names the version it builds on; if someone saved in between, you choose:
//     load theirs, keep yours as a copy, or overwrite. The save dot shows the state (synced / saving / offline /
//     conflict).
//   • After the first sign-in: "Upload this browser's projects" (the open project and the versions saved by name).

import { Cloud, CloudError } from './cloud.js';
import { register, REGISTRY } from '../core/registry.js';
import { listVersions, getVersion } from '../ui/history.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const BIND = 'profin-cloud-project';
const ls = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } },
  set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const when = (t) => new Date(t).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const SYNC_MS = 2500, RETRY_MS = 15000;

export function installCloud(app) {
  const C = (app.cloud = new Cloud());
  const S = (app.cloudSync = { project: ls.get(BIND), state: 'local', dirty: false, timer: 0, uploaded: new Set(), busy: false });
  const M = app.model;

  // ---------------------------------------------------------------- state on the save dot
  const dot = () => document.querySelector('#save-dot');
  const TITLES = {
    local: 'Changes are saved in this browser automatically',
    synced: () => `Saved to the cloud · ${S.project?.name || ''} · version ${S.project?.version}`,
    pending: 'Saving to the cloud…',
    offline: 'Offline: changes are kept in this browser and go to the cloud when the connection is back',
    conflict: 'Someone saved a newer version in the cloud: choose what to keep',
    error: (m) => `Cloud: ${m}`,
  };
  const setState = (state, msg) => {
    S.state = state;
    const d = dot();
    if (!d) return;
    d.classList.remove('sync-synced', 'sync-pending', 'sync-offline', 'sync-conflict', 'sync-error');
    if (state !== 'local') d.classList.add(`sync-${state}`);
    const t = TITLES[state];
    d.title = typeof t === 'function' ? t(msg) : t;
  };
  app.cloudState = () => S.state;
  const bind = (p) => { S.project = p ? { id: p.id, version: p.version, name: p.name, company: p.company } : null; ls.set(BIND, S.project); S.uploaded = new Set(); setState(p ? 'synced' : 'local'); };

  // ---------------------------------------------------------------- data out and in
  const assetIds = () => Object.keys(M.assetsJSON().assets || {});
  async function pushAssets(company) {
    const all = M.assetsJSON().assets || {};
    for (const [id, a] of Object.entries(all)) {
      if (S.uploaded.has(id)) continue;
      if (!(await C.hasAsset(company, id))) await C.putAsset(company, id, a);
      S.uploaded.add(id);
    }
  }
  async function pullAssets(company, data) {
    const ids = new Set();
    for (const d of data.definitions || []) if (d.spec?.asset) ids.add(d.spec.asset);
    for (const m of data.materials || []) for (const a of [m.asset, m.maps?.normal, m.maps?.rough]) if (a) ids.add(a);
    const out = {};
    for (const id of ids) { try { out[id] = await C.getAsset(company, id); } catch (e) { console.warn('Cloud asset missing:', id, e.message); } }
    return out;
  }
  async function openProject(id, version = null) {
    const p = await C.open(id);
    const data = version ? (await C.version(id, version)).data : p.data;
    data.assets = await pullAssets(p.company, data);
    S.loading = true;
    try { M.load(data); } finally { S.loading = false; }
    app.autosave();
    setTimeout(() => app.viewer.setView?.('iso'), 60);
    bind(version ? null : p);
    app.toast(version ? `Version ${version} of ${p.name} opened (not linked: save it to keep it)` : `${p.name} opened from the cloud (version ${p.version})`);
    return p;
  }
  app.cloudOpen = openProject;

  /** Save now: create the cloud project the first time, then push the changes since the last save. */
  async function push({ create = false, company = null, name = null } = {}) {
    if (!C.signedIn) throw new CloudError(401, { error: 'Sign in first' });
    if (S.busy) { S.dirty = true; return; }
    S.busy = true; S.dirty = false;
    clearTimeout(S.timer);
    setState('pending');
    try {
      if (!S.project || create) {
        const comp = company || C.user.companies?.[0]?.id;
        await pushAssets(comp);
        const r = await C.create(comp, name || app.projectName(), M.toJSON({ assets: false }));
        bind({ id: r.id, version: r.version, name: name || app.projectName(), company: comp });
      } else {
        await pushAssets(S.project.company);
        const r = await C.save(S.project.id, S.project.version, M.toJSON({ assets: false }), S.project.name);
        S.project.version = r.version; ls.set(BIND, S.project);
      }
      setState('synced');
    } catch (e) {
      if (e instanceof CloudError && e.status === 409 && app.collab?.live) { // live editing: everyone has the same model, so save on top
        S.project.version = e.body?.version ?? S.project.version; ls.set(BIND, S.project); S.dirty = true; setState('pending');
        return;
      }
      if (e instanceof CloudError && e.status === 409) { setState('conflict'); conflictDialog(e.body); }
      else if (e instanceof CloudError && e.status === 401) { setState('error', 'sign in again'); app.toast('Cloud: your session ended. Sign in again to keep syncing.', 'warn'); }
      else if (e instanceof CloudError) setState('error', e.message);
      else { setState('offline'); S.dirty = true; S.timer = setTimeout(() => sync(), RETRY_MS); } // unreachable: try again later
      throw e;
    } finally { S.busy = false; }
    if (S.dirty) schedule();
  }
  const sync = () => push().catch(() => {});
  const schedule = () => { if (!S.project || !C.signedIn) return; S.dirty = true; setState(S.state === 'offline' ? 'offline' : 'pending'); clearTimeout(S.timer); S.timer = setTimeout(sync, SYNC_MS); };
  app.cloudPush = push;

  // someone else's live change is saved by them, not here (js/modules/collab.js)
  M.on((type) => { if (type === 'selection' || S.loading || S.state === 'conflict' || M.applyingRemote) return; if (S.project) schedule(); });
  window.addEventListener('online', () => { if (S.project && (S.dirty || S.state === 'offline')) sync(); });
  // a new project in the studio is not the cloud project any more
  for (const k of ['generate', 'newRoom']) { const f = app[k].bind(app); app[k] = (...a) => { if (S.project) { bind(null); app.toast('New project: Save to the cloud to keep it there.'); } return f(...a); }; }
  const clear = M.clear.bind(M);
  M.clear = () => { if (S.project && !S.loading) bind(null); return clear(); };

  // ---------------------------------------------------------------- dialogs
  function conflictDialog(info) {
    const body = app.modal('Newer version in the cloud', `<p>${esc(info?.updated_by || 'Someone')} saved version ${info?.version} of <b>${esc(S.project?.name)}</b>${info?.updated_at ? ` on ${when(info.updated_at)}` : ''}, after the version your changes build on.</p>
      <div class="btn-row"><button class="btn primary" data-cf="theirs">Load their version</button><button class="btn" data-cf="copy">Keep mine as a copy</button><button class="btn danger" data-cf="mine">Overwrite with mine</button></div>
      <p class="hint">Nothing is lost: every saved version stays in the cloud (Cloud projects ▸ Versions).</p>`, { narrow: true });
    body.onclick = async (e) => {
      const b = e.target.closest('[data-cf]');
      if (!b) return;
      app.closeModal();
      try {
        if (b.dataset.cf === 'theirs') await openProject(S.project.id);
        if (b.dataset.cf === 'copy') { const name = `${S.project.name} (my copy)`, comp = S.project.company; await push({ create: true, company: comp, name }); app.toast(`Saved as ${name}`); }
        if (b.dataset.cf === 'mine') { S.project.version = info.version; await push(); app.toast('Your version is now the newest.'); }
      } catch (err) { if (!(err instanceof CloudError && err.status === 409)) app.toast(`Cloud: ${err.message}`, 'warn'); }
    };
  }

  function signInDialog() {
    if (C.signedIn) return accountDialog();
    const body = app.modal('Sign in to the cloud', `<p class="hint">Projects in the cloud open on any computer and can be shared with your team. Your work also stays in this browser.</p>
      <div class="fields"><label class="f span"><span>E-mail</span><input id="cl-email" type="email" autocomplete="email" placeholder="you@company.com"/></label>
      <label class="f span"><span>Cloud server</span><input id="cl-url" value="${esc(C.base)}" placeholder="https://cloud.example.com"/></label></div>
      <div class="btn-row"><button class="btn primary" id="cl-send">Send me a sign-in link</button></div><div id="cl-out"></div>`, { narrow: true });
    body.querySelector('#cl-send').onclick = async () => {
      const out = body.querySelector('#cl-out');
      C.base = body.querySelector('#cl-url').value;
      try {
        const r = await C.requestLink(body.querySelector('#cl-email').value);
        out.innerHTML = r.devLink
          ? `<p>Development server: the link is not e-mailed. <button class="btn" id="cl-dev">Open the sign-in link</button></p>`
          : '<p>✓ Check your e-mail and open the link within 15 minutes.</p>';
        const dev = out.querySelector('#cl-dev');
        if (dev) dev.onclick = () => finishSignIn(r.devToken);
      } catch (e) { out.innerHTML = `<p class="warn">${esc(e instanceof CloudError ? e.message : `Can't reach ${C.base || 'the cloud server'}.`)}</p>`; }
    };
  }
  async function finishSignIn(token) {
    try {
      const u = await C.verify(token);
      app.closeModal();
      app.toast(`Signed in as ${u.email}`, 'ok');
      const k = `profin-cloud-uploaded-${u.id}`;
      if (!ls.get(k) && M.instances.size) offerUpload(k);
    } catch (e) { app.toast(`Sign-in failed: ${e.message}`, 'warn'); }
  }
  function accountDialog() {
    const u = C.user;
    const body = app.modal('Cloud account', `<p>Signed in as <b>${esc(u.email)}</b> on ${esc(C.base)}.</p>
      <table class="grid"><thead><tr><th>Company</th><th>Role</th></tr></thead><tbody>${(u.companies || []).map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.role)}</td></tr>`).join('')}</tbody></table>
      ${S.project ? `<p class="hint">This project is linked to <b>${esc(S.project.name)}</b> (version ${S.project.version}).</p>` : ''}
      <div class="btn-row"><button class="btn" data-acc="projects">Cloud projects…</button><button class="btn" data-acc="upload">Upload this browser's projects</button><button class="btn danger" data-acc="out">Sign out</button></div>`, { narrow: true });
    body.onclick = async (e) => {
      const a = e.target.closest('[data-acc]')?.dataset.acc;
      if (a === 'projects') projectsDialog();
      if (a === 'upload') uploadLocal();
      if (a === 'out') { await C.signOut(); bind(null); app.closeModal(); app.toast('Signed out of the cloud.'); }
    };
  }
  async function projectsDialog(company = null) {
    if (!C.signedIn) return signInDialog();
    let u = C.user;
    try { u = await C.refresh(); } catch (e) { if (!(e instanceof CloudError)) return app.toast("Can't reach the cloud: you are offline.", 'warn'); }
    const comp = company || S.project?.company || u.companies?.[0]?.id;
    let list = [];
    try { list = await C.list(comp); } catch (e) { return app.toast(`Cloud: ${e.message}`, 'warn'); }
    const body = app.modal('Cloud projects', `
      ${(u.companies || []).length > 1 ? `<label class="f"><span>Company</span><select id="cl-comp">${u.companies.map((c) => `<option value="${esc(c.id)}" ${c.id === comp ? 'selected' : ''}>${esc(c.name)} (${esc(c.role)})</option>`).join('')}</select></label>` : ''}
      <table class="grid cloud-list"><thead><tr><th>Project</th><th class="num">Version</th><th>Saved</th><th></th></tr></thead><tbody>
      ${list.map((p) => `<tr class="${S.project?.id === p.id ? 'on' : ''}"><td>${esc(p.name)}</td><td class="num">${p.version}</td><td>${when(p.updated_at)} · ${esc(p.updated_by)}</td>
        <td><button class="btn" data-cp-open="${esc(p.id)}">Open</button><button class="btn ghost" data-cp-vers="${esc(p.id)}">Versions</button><button class="btn ghost" data-cp-del="${esc(p.id)}" title="Remove from the list">✕</button></td></tr>`).join('') || '<tr><td colspan="4">No projects yet.</td></tr>'}</tbody></table>
      <div class="btn-row"><button class="btn primary" data-cp-save>${S.project && S.project.company === comp ? 'Save now' : 'Save this project here'}</button></div><div id="cl-vers"></div>`);
    body.querySelector('#cl-comp')?.addEventListener('change', (e) => projectsDialog(e.target.value));
    body.onclick = async (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      try {
        if (t.dataset.cpOpen) { app.closeModal(); await openProject(t.dataset.cpOpen); }
        else if (t.dataset.cpVers) {
          const vs = await C.versions(t.dataset.cpVers);
          body.querySelector('#cl-vers').innerHTML = `<h4>Versions</h4><table class="grid"><tbody>${vs.map((v) => `<tr><td class="num">${v.version}</td><td>${when(v.created_at)} · ${esc(v.created_by)}</td><td class="num">${Math.round(v.bytes / 1024)} KB</td><td><button class="btn" data-cp-ver="${v.version}" data-pid="${esc(t.dataset.cpVers)}">Open</button></td></tr>`).join('')}</tbody></table>`;
        } else if (t.dataset.cpVer) { app.closeModal(); await openProject(t.dataset.pid, Number(t.dataset.cpVer)); }
        else if (t.dataset.cpDel) { if (confirm('Remove this project from the cloud list? Its versions are kept on the server.')) { await C.remove(t.dataset.cpDel); if (S.project?.id === t.dataset.cpDel) bind(null); projectsDialog(comp); } }
        else if ('cpSave' in t.dataset) { await push(S.project && S.project.company === comp ? {} : { create: true, company: comp }); app.toast(`Saved to the cloud · version ${S.project.version}`, 'ok'); projectsDialog(comp); }
      } catch (err) { if (!(err instanceof CloudError && err.status === 409)) app.toast(`Cloud: ${err.message}`, 'warn'); }
    };
  }
  function offerUpload(key) {
    const body = app.modal("Upload this browser's projects?", `<p>Copy the project open in this browser, and the versions you saved by name, to the cloud? They stay in this browser too.</p>
      <div class="btn-row"><button class="btn primary" data-up="yes">Upload</button><button class="btn" data-up="no">Not now</button></div>`, { narrow: true });
    body.onclick = async (e) => {
      const a = e.target.closest('[data-up]')?.dataset.up;
      if (!a) return;
      ls.set(key, true);
      app.closeModal();
      if (a === 'yes') uploadLocal();
    };
  }
  /** The open project (linked from then on) and the versions saved by name in this browser, each as a cloud project. */
  async function uploadLocal() {
    if (!C.signedIn) return signInDialog();
    const comp = C.user.companies?.[0]?.id;
    let n = 0;
    try {
      if (M.instances.size && !S.project) { await push({ create: true, company: comp }); n++; }
      for (const v of (await listVersions()).filter((x) => !x.auto && x.name)) {
        const full = await getVersion(v.id);
        if (!full?.json) continue;
        await C.create(comp, `${v.project || 'Project'} · ${v.name}`, JSON.parse(full.json));
        n++;
      }
      app.toast(n ? `${n} project${n > 1 ? 's' : ''} uploaded to the cloud.` : 'Nothing to upload.', n ? 'ok' : 'info');
    } catch (e) { app.toast(`Upload failed: ${e.message}`, 'warn'); }
  }

  register.command('cloud-signin', signInDialog, { menu: 'file', label: 'Sign in to the cloud…', group: 'Cloud', desc: 'Cloud projects open on any computer and can be shared with your team' });
  register.command('cloud-projects', () => projectsDialog(), { menu: 'file', label: 'Cloud projects…', group: 'Cloud', desc: 'Open, save and see the versions of your cloud projects' });
  register.command('cloud-save', () => push(S.project ? {} : { create: true }).then(() => app.toast(`Saved to the cloud · version ${S.project.version}`, 'ok')).catch((e) => { if (e.status === 401) signInDialog(); else if (!(e instanceof CloudError && e.status === 409)) app.toast(`Cloud: ${e.message}`, 'warn'); }), { menu: 'file', label: 'Save to the cloud', group: 'Cloud' });
  register.command('cloud-upload', uploadLocal);
  (REGISTRY.startCards ||= []).push({ go: 'cloud', icon: 'i-folder', title: 'Cloud projects', text: 'Open a project from your team’s cloud.', show: () => C.signedIn, run: () => projectsDialog() });

  // the sign-in link lands here: #cloud-login=<token>
  const m = /cloud-login=([A-Za-z0-9_-]+)/.exec(location.hash);
  if (m) { history.replaceState(null, '', location.pathname + location.search); finishSignIn(m[1]); }
  setState(S.project ? 'synced' : 'local');
  if (S.project && C.signedIn) C.refresh().catch(() => {}); // check the session is still alive
}

register.sq({
  'Sign in to the cloud…': 'Hyr në cloud…', 'Cloud projects…': 'Projektet në cloud…', 'Save to the cloud': 'Ruaj në cloud', 'Cloud projects': 'Projektet në cloud', Cloud: 'Cloud',
  'Sign in to the cloud': 'Hyr në cloud', 'Send me a sign-in link': 'Më dërgo një lidhje hyrjeje', 'Cloud server': 'Serveri cloud', 'E-mail': 'E-mail', 'Open the sign-in link': 'Hap lidhjen e hyrjes',
  'Cloud account': 'Llogaria cloud', 'Sign out': 'Dil', "Upload this browser's projects": 'Ngarko projektet e këtij shfletuesi', "Upload this browser's projects?": 'Të ngarkohen projektet e këtij shfletuesi?',
  Upload: 'Ngarko', 'Not now': 'Jo tani', Open: 'Hap', Versions: 'Versionet', 'Save this project here': 'Ruaje këtë projekt këtu', 'Save now': 'Ruaj tani', 'No projects yet.': 'Ende pa projekte.',
  'Newer version in the cloud': 'Version më i ri në cloud', 'Load their version': 'Ngarko versionin e tyre', 'Keep mine as a copy': 'Mbaje timin si kopje', 'Overwrite with mine': 'Mbishkruaje me timin',
  'Saving to the cloud…': 'Po ruhet në cloud…', 'Offline: changes are kept in this browser and go to the cloud when the connection is back': 'Pa lidhje: ndryshimet ruhen në këtë shfletues dhe dërgohen në cloud kur lidhja kthehet',
  'Someone saved a newer version in the cloud: choose what to keep': 'Dikush ruajti një version më të ri në cloud: zgjidh çfarë të mbash',
  'Open a project from your team’s cloud.': 'Hap një projekt nga cloud-i i ekipit tënd.',
  'Projects in the cloud open on any computer and can be shared with your team. Your work also stays in this browser.': 'Projektet në cloud hapen në çdo kompjuter dhe mund të ndahen me ekipin tënd. Puna jote mbetet edhe në këtë shfletues.',
});
